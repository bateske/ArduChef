import test from 'node:test';
import assert from 'node:assert/strict';
import {connectDevice} from '../web/serial.js';

const tea = {title:'Tea',ingredients:['1 tea bag','1 cup water'],steps:['Steep.']};
const body = 'Tea\n1 tea bag\n1 cup water\n\nSteep.';
const encode = new TextEncoder();

// A fake SerialPort backed by real Web Streams. Each pair is a full request
// and the expected raw response including the firmware's terminating NUL.
function mock(pairs) {
  let incoming;
  const port = {
    closed:0, requests:[],
    readable:new ReadableStream({start(ctrl) { incoming = ctrl; }}),
    writable:new WritableStream({
      write(chunk) {
        const request = new TextDecoder().decode(chunk);
        port.requests.push(request);
        const [wanted, reply] = pairs.shift() ?? [];
        assert.equal(request,wanted);
        if (reply === undefined) return; // silent device
        if (reply === null) { incoming.close(); return; }
        const bytes = encode.encode(reply);
        for (let i = 0; i < bytes.length; i += 13) incoming.enqueue(bytes.slice(i,i+13));
      }
    }),
    async open(options) { this.options = options; },
    async setSignals(signals) { this.signals = signals; },
    async close() {
      assert.equal(this.readable.locked, false);
      assert.equal(this.writable.locked, false);
      ++this.closed;
    }
  };
  return {port,serial:{async requestPort({filters}) { port.filters = filters; return port; }}};
}
const hello = ['?\n','AC1 2 34\0'];

test('USB handshake, empty and occupied slots, built-in reads and idempotent close', async () => {
  const {serial,port} = mock([hello,['G0\n','D\0'],['G1\n','D'+body+'\0'],['R33\n','D'+body+'\n\nSource\0']]);
  const device = await connectDevice({serial});
  assert.equal(device.slots,2);
  assert.equal(device.count,34);
  assert.equal(port.options.baudRate,115200);
  assert.deepEqual(port.filters,[{usbVendorId:0x2341,usbProductId:0x8036}]);
  assert.equal(port.signals.dataTerminalReady,true);
  assert.equal(await device.get(0),null);
  assert.deepEqual(await device.get(1),tea);
  assert.deepEqual(await device.read(33),{...tea,source:'Source'});
  await device.close();
  await device.close();
  assert.equal(port.closed,1);
  await assert.rejects(device.get(0),/connection closed/);
});

test('USB writes include CRC and omit source. Readback precedes the next queued command.', async () => {
  const {serial,port} = mock([
    hello,['W1,33,44661\n'+body,'OK\0'],['G1\n','D'+body+'\0'],
    ['W1,0,65535\n','OK\0'],['G1\n','D\0']
  ]);
  const device = await connectDevice({serial});
  const saved = device.put(1,{...tea,source:'Credit only in library'});
  const cleared = device.put(1,null);
  assert.deepEqual(await saved,tea);
  assert.equal(await cleared,null);
  assert.equal(port.requests.length,5);
  await device.close();
});

test('USB validates unsigned indices and text before contacting the device', async () => {
  const {serial,port} = mock([hello]);
  const device = await connectDevice({serial});
  for (const i of [-1,2,undefined,NaN,'1',1.5]) {
    await assert.rejects(device.put(i,null), RangeError);
    await assert.rejects(device.get(i), RangeError);
  }
  await assert.rejects(device.read(34), RangeError);
  await assert.rejects(device.put(0,{...tea,steps:['a'.repeat(496)]}),/495/);
  await assert.rejects(device.put(0,undefined));
  assert.deepEqual(port.requests,['?\n']);
  await device.close();
});

test('USB handles maximum lengths across many packets', async () => {
  const long = 'Title\nSalt\n\n'+'a'.repeat(8191-12);
  const {serial} = mock([['?\n','AC1 1024 65535\0'],['R65534\n','D'+long+'\0']]);
  const device = await connectDevice({serial});
  assert.equal((await device.read(65534)).steps[0].length,8179);
  await device.close();
});

test('USB rejects incompatible devices and releases both stream locks', async () => {
  for (const reply of ['AC0 2 1\0','AC1 0 1\0','AC1 2 65536\0','AC1 2 1\0OK\0','\x01\0',null]) {
    const {serial,port} = mock([['?\n',reply]]);
    await assert.rejects(connectDevice({serial}));
    assert.equal(port.closed,1);
    assert.deepEqual(port.requests,['?\n']);
  }
});

test('USB rejects mismatched readback, aborts queued writes and never retries', async () => {
  const {serial,port} = mock([hello,['W0,33,44661\n'+body,'OK\0'],['G0\n','D\0']]);
  const device = await connectDevice({serial});
  await Promise.all([
    assert.rejects(device.put(0,tea),/readback/),
    assert.rejects(device.put(1,tea),/closed/)
  ]);
  assert.equal(port.closed,1);
  assert.equal(port.requests.length,3);
});

test('USB error and timeout shut down the session without retrying a write', async () => {
  for (const [reply,pattern] of [['E\0',/rejected/],[undefined,/timed out/]]) {
    const {serial,port} = mock([hello,['W0,0,65535\n',reply]]);
    const device = await connectDevice({serial,timeoutMs:40});
    await assert.rejects(device.put(0,null),pattern);
    assert.equal(port.closed,1);
    assert.equal(port.requests.length,2);
  }
});
