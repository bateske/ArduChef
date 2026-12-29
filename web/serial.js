// Runtime CDC protocol in src/usb.h. Bootloader access lives in cart.js.
import { MAX_SAVE, parseRecipe, recipeText } from './codec.js';

const encoder = new TextEncoder();

function checksum(text) {
  // Same as avr-libc _crc16_update on the printable ASCII payload.
  let crc = 0xffff;
  for (let i = 0; i < text.length; ++i) {
    crc ^= text.charCodeAt(i);
    for (let j = 0; j < 8; ++j) crc = (crc >>> 1) ^ ((crc & 1) ? 0xa001 : 0);
  }
  return crc;
}

function validateIndex(i, count) {
  if (!Number.isInteger(i) || i < 0 || i >= count) throw new RangeError('Recipe index out of range.');
}

// One command in flight, one NUL-terminated response. Reject unexpected bytes
// rather than risking that a stale acknowledgement verifies the next write.
async function receive(reader, maxBytes) {
  const frame = new Uint8Array(maxBytes);
  let n = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) throw new Error('Arduboy disconnected.');
    for (let i = 0; i < value.length; ++i) {
      const c = value[i];
      if (c === 0) {
        if (i + 1 !== value.length) throw new Error('Unexpected extra USB data.');
        return String.fromCharCode(...frame.subarray(0,n));
      }
      if (n === maxBytes || (c !== 10 && (c < 32 || c > 126))) {
        throw new Error('Invalid ArduChef USB response.');
      }
      frame[n++] = c;
    }
  }
}

export async function connectDevice({serial = globalThis.navigator?.serial, timeoutMs = 6000, port:permittedPort} = {}) {
  if (!serial) throw new Error('Web Serial needs a compatible browser on localhost or HTTPS.');
  // All five builds use the Leonardo application VID/PID in tools/build.mjs.
  const port = permittedPort || await serial.requestPort({filters:[{usbVendorId:0x2341,usbProductId:0x8036}]});
  await port.open({baudRate:115200, bufferSize:16384});
  let reader, writer, closing, queue = Promise.resolve();

  function close() {
    return closing ??= (async () => {
      await Promise.allSettled([reader?.cancel(), writer?.abort()]);
      reader?.releaseLock();
      writer?.releaseLock();
      await port.close();
    })();
  }

  function transact(operation) {
    const job = queue.then(async () => {
      if (closing) throw new Error('USB connection closed. Reconnect to ArduChef.');
      try { return await operation(); }
      catch (error) {
        // An interrupted write has unknown status. Never retry automatically.
        await close().catch(() => {});
        throw error;
      }
    });
    queue = job.catch(() => {});
    return job;
  }

  async function command(frame, maxBytes) {
    const io = async () => {
      await writer.write(encoder.encode(frame));
      const reply = await receive(reader, maxBytes);
      if (reply === 'E') throw new Error('ArduChef rejected the USB command.');
      return reply;
    };
    let timer;
    const deadline = new Promise((_,reject) => {
      timer = setTimeout(() => reject(new Error('USB timed out. Open USB sync on Arduboy and reconnect.')), timeoutMs);
    });
    try { return await Promise.race([io(), deadline]); }
    finally { clearTimeout(timer); }
  }

  async function data(op,i) {
    const reply = await command(op + i + '\n', 1 + (op === 'G' ? MAX_SAVE : 8191));
    if (reply[0] !== 'D') throw new Error('Unexpected USB data response.');
    return reply.slice(1);
  }

  let slots, count;
  try {
    await port.setSignals({dataTerminalReady:true});
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    const hello = await command('?\n', 15);
    const match = /^AC1 ([1-9]\d{0,4}) (0|[1-9]\d{0,4})$/.exec(hello);
    if (!match || +match[1] > 65535 || +match[2] > 65535) {
      throw new Error('Select the Arduboy running ArduChef on its USB sync screen.');
    }
    slots = +match[1];
    count = +match[2];
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }

  return {
    slots, count, close, port,
    async get(i) {
      validateIndex(i, slots);
      return transact(async () => {
        const text = await data('G',i);
        return text ? parseRecipe(text) : null;
      });
    },
    async read(i) {
      validateIndex(i, count);
      return transact(async () => parseRecipe(await data('R',i)));
    },
    async put(i, recipe) {
      validateIndex(i, slots);
      const text = recipe === null ? '' : recipeText(recipe, true);
      const frame = 'W' + i + ',' + text.length + ',' + checksum(text) + '\n' + text;
      return transact(async () => {
        if (await command(frame, 2) !== 'OK') throw new Error('No USB write acknowledgement.');
        if (await data('G',i) !== text) throw new Error('USB readback differs. Reconnect and check the slot.');
        return text ? parseRecipe(text) : null;
      });
    }
  };
}
