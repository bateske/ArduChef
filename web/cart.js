// The file and device paths share one validator and one fixed-size patch.
// See docs/CART.md for the Cathy3K protocol and Arduboy Webtools references.
import { inspectBook } from './codec.js'

const PAGE = 256, BLOCK = 65536, CHIP = 256 * BLOCK
const be = (bytes, i) => (bytes[i] << 8) | bytes[i + 1]
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])
const magic = (bytes, i, text) => {
  for (let n = 0; n < text.length; n++) if (bytes[i + n] !== text.charCodeAt(n)) return false
  return true
}

function check(ok, reason) {
  if (!ok) throw new Error(reason)
}

// Traverse actual slot boundaries. Never search arbitrary game data for a marker.
export function cartLayout(cart) {
  check(cart instanceof Uint8Array && cart.length <= CHIP && cart.length % PAGE === 0, 'Invalid FX cart size.')
  const pages = cart.length / PAGE
  let page = 0, prev = 0xffff, found
  while (page < pages) {
    const slot = page * PAGE
    const h = cart.subarray(slot, slot + PAGE)
    if (h.every(x => x === 0xff)) break // erased end marker, may be followed by dev data
    const bad = 'Invalid FX slot at page ' + page + '.'
    const next = be(h, 10), end = page + be(h, 12)
    check(magic(h, 0, 'ARDUBOY') && be(h, 8) === prev && end >= page + 5 && end <= pages, bad)
    // Some tools use 0xffff instead of pointing at the erased page in the last slot.
    check(next === end || (next === 0xffff && (end === pages ||
      cart.subarray(end * PAGE, (end + 1) * PAGE).every(x => x === 0xff))), bad)
    const program = be(h, 15), data = be(h, 17), save = be(h, 19), size = be(h, 21)
    const codeEnd = page + 5 + Math.ceil(h[14] / 2)
    const present = n => n !== 0xffff && n !== 0
    if (h[14]) check(program === page + 5 && codeEnd <= end, bad)
    if (present(save)) check(save >= codeEnd && save < end && save % 16 === 0, bad)
    if (present(data)) {
      const limit = present(save) ? save : end
      check(data >= codeEnd && data < limit && (!present(size) || data + size <= limit), bad)
      const offset = data * PAGE, capacity = size * PAGE
      if (magic(cart, offset, 'ARDUCHEF')) {
        check(!found, 'Multiple ArduChef slots. Open a cart with just one copy.')
        check(h[14] && present(size) && present(save) && data === codeEnd, bad)
        const code = program * PAGE
        for (const [pos, value] of [[code + 20, data], [code + 24, save]]) {
          check(be(cart, pos) === 0x1895 && be(cart, pos + 2) === value, 'FX vectors disagree with slot header.')
        }
        const book = cart.subarray(offset, offset + capacity)
        const meta = inspectBook(book)
        const saveBytes = (end - save) * PAGE
        check(meta.capacity === capacity && meta.saveBytes === saveBytes && saveBytes % 4096 === 0,
          'ArduChef book and save allocation do not match the slot.')
        found = { data: book, offset, capacity, saveOffset: save * PAGE, saveBytes, slot, code }
      }
    }
    prev = page
    page = end
  }
  return {book: found, last: prev, end: page}
}

export function inspectCart(cart) {
  const {book} = cartLayout(cart)
  check(book, 'No ArduChef book in this FX cart.')
  return book
}

export async function patchCart(cart, library) {
  const { offset, capacity, saveBytes, slot, code } = inspectCart(cart)
  const book = inspectBook(library)
  check(library.length === capacity && book.capacity === capacity && book.saveBytes === saveBytes,
    'The new book must fit the original data and save allocation exactly.')
  const out = new Uint8Array(cart)
  out.set(library, offset)
  // Webtools hashes the vector-patched program and padded data together.
  const hash = await crypto.subtle.digest('SHA-256', out.subarray(code, offset + capacity))
  out.set(new Uint8Array(hash), slot + 25)
  return out
}

async function timed(operation) {
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Arduboy stopped responding. Check the USB cable and open the bootloader again.')), 15000)
  })
  try { return await Promise.race([operation, deadline]) }
  finally { clearTimeout(timer) }
}

// Shared AVR109 transport. Request an existing bootloader port. A 1200-baud
// reset would disconnect the running app merely to identify the device.
export async function openBootloader(serial = globalThis.navigator?.serial) {
  check(serial, 'Web Serial needs a compatible browser on localhost or HTTPS.')
  const filters = [
    [0x2341, 0x0036], [0x2341, 0x0037], [0x2341, 0x003c], [0x2341, 0x0237],
    [0x2a03, 0x0036], [0x2a03, 0x0037], [0x1b4f, 0x9205], [0x239a, 0x000e]
  ].map(([usbVendorId, usbProductId]) => ({ usbVendorId, usbProductId }))
  const port = await serial.requestPort({ filters })
  await port.open({ baudRate: 57600, bufferSize: 2 * BLOCK })
  let reader, writer, synced = true, locked = false, closing
  function close() {
    return closing ??= (async () => {
      try {
        // Never inject more bytes into a possibly incomplete block write.
        if (locked && synced) await unlock()
      } finally {
        if (!synced) await Promise.allSettled([reader?.cancel(), writer?.abort()])
        reader?.releaseLock()
        writer?.releaseLock()
        await port.close()
      }
    })()
  }
  async function receive(size) {
    const result = new Uint8Array(size)
    for (let at = 0; at < size;) {
      const { value, done } = await reader.read()
      check(!done && value?.length && at + value.length <= size, 'Invalid Arduboy bootloader response.')
      result.set(value, at)
      at += value.length
    }
    return result
  }
  async function exchange(cmd, size = 1, payload) {
    check(synced, 'The USB transfer was interrupted. Reconnect and start again.')
    synced = false
    await timed(writer.write(Uint8Array.from(cmd)))
    if (payload) await timed(writer.write(payload))
    const bytes = await timed(receive(size))
    check(size !== 1 || bytes[0] === 13, 'Arduboy did not acknowledge the command.')
    synced = true
    return bytes
  }
  async function unlock() {
    if (locked) await exchange([0x78, 0x40])
    locked = false
  }
  try {
    reader = port.readable.getReader()
    writer = port.writable.getWriter()
    const led = value => exchange([0x78, value])
    return {exchange, close, unlock, async lock() { await led(0xc1); locked = true }, led}
  } catch (e) {
    await close().catch(() => {})
    throw e
  }
}

export async function identifyBootloader({exchange}) {
  const name = String.fromCharCode(...await exchange([0x53], 7))
  check(['ARDUBOY', 'CATERIN'].includes(name), 'Choose the Arduboy bootloader port.')
  const version = String.fromCharCode(...await exchange([0x56], 2))
  check(/^\d\d$/.test(version), 'Unrecognized Arduboy bootloader version.')
  return {name, version}
}

export async function fxProtocol(session) {
  const {exchange, led} = session
  const {name, version} = await identifyBootloader(session)
  check(name === 'ARDUBOY' && Number(version) >= 13, 'Open the games menu on an FX, FX-C or Mini with Cathy3K 1.3 or later.')
  const id = await exchange([0x6a], 3)
  check(id[2] === 24 && id[0] !== 0xff && id[0] !== 0 && same(id, await exchange([0x6a], 3)),
    'Expected a stable 16 MiB FX chip. Check the connection or choose Original for a classic Arduboy.')
  await session.lock()
  const address = block => exchange([0x41, block, 0]) // A, big-endian page
  return {
    id,
    async read(block) {
      await address(block)
      return exchange([0x67, 0, 0, 0x43], BLOCK) // g, zero length means 64 KiB, C
    },
    async write(block, bytes) {
      check(bytes.length === BLOCK, 'Incomplete FX block.')
      await led(0xc2)
      await address(block)
      await exchange([0x42, 0, 0, 0x43], 1, bytes) // B, C
      await led(0xc1)
    }
  }
}

async function withCart(task) {
  const session = await openBootloader()
  try { return await task(await fxProtocol(session)) }
  finally { await session.close() }
}

export function readCart(progress = () => {}) {
  return withCart(fx => readChip(fx, progress))
}

export async function readChip(fx, progress) {
  const cart = new Uint8Array(CHIP)
  for (let block = 0; block < CHIP / BLOCK; block++) {
    cart.set(await fx.read(block), block * BLOCK)
    progress((block + 1) * BLOCK / CHIP, 'Reading FX cart')
  }
  return cart
}

// Invoke only from the user's explicit write action. Require a full backup.
export async function writeCart(snapshot, library, progress = () => {}) {
  check(snapshot?.length === CHIP, 'Read and back up the entire 16 MiB cart first.')
  const before = new Uint8Array(snapshot), replacement = new Uint8Array(library)
  return withCart(async fx => {
    const after = await patchCart(before, replacement)
    return verifyAndWrite(fx, before, after, progress)
  })
}

export async function verifyAndWrite(fx, before, after, progress) {
  check(before.length === CHIP && after.length === CHIP, 'An FX write needs a complete backup and image.')
  const changed = []
  const blockOf = (bytes, n) => bytes.subarray(n * BLOCK, (n + 1) * BLOCK)
  for (let n = 0; n < CHIP / BLOCK; n++) {
    const old = blockOf(before, n)
    check(same(await fx.read(n), old), 'FX contents changed. Read the cart again. Nothing written.')
    if (!same(old, blockOf(after, n))) changed.push(n)
    progress((n + 1) * BLOCK / CHIP / 2, 'Checking backup')
  }
  // Data first, directory/header last. Flash cannot update a partial erase block.
  for (const [i, n] of changed.reverse().entries()) {
    const expected = blockOf(after, n)
    await fx.write(n, expected)
    check(same(await fx.read(n), expected), 'FX verification failed at block ' + n + '. Keep your backup.')
    progress(0.5 + (i + 1) / changed.length / 2, 'Writing and verifying')
  }
  progress(1, changed.length ? 'FX cart verified' : 'No changes')
  return after
}
