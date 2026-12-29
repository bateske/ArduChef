import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { buildCart, readHex } from '../tools/cart-build.mjs'
import { packBook, tiers, unpackBook } from '../web/codec.js'
import { inspectCart, patchCart, readCart, writeCart } from '../web/cart.js'

const chip = 16 * 1024 * 1024, block = 65536
const book = (tier, title = 'Bread') => packBook([
  { title, ingredients: ['2 cups flour'], steps: ['Mix.'] }
], tier).bytes
const put = (a, at, n) => new DataView(a.buffer, a.byteOffset).setUint16(at, n)
const get = (a, at) => new DataView(a.buffer, a.byteOffset).getUint16(at)

test('Intel HEX reader validates checksum, EOF and bootloader boundary', () => {
  const line = (address, length) => {
    const bytes = Buffer.alloc(length + 5)
    bytes[0] = length
    bytes.writeUInt16BE(address, 1)
    bytes[bytes.length - 1] = -bytes.reduce((a, b) => a + b)
    return ':' + bytes.toString('hex')
  }
  const hex = line(0, 32)
  const eof = '\r\n:00000001FF\r\n'
  assert.deepEqual(readHex(hex + eof), new Uint8Array(32))
  assert.throws(() => readHex(hex), /EOF/)
  assert.throws(() => readHex(hex.slice(0, -2) + 'ff' + eof), /checksum/)
  assert.throws(() => readHex(line(29696, 1) + eof), /bootloader/)
})

for (const tier of tiers) test('standalone FX ' + tier.label, async () => {
  const cart = await buildCart(new Uint8Array(29696), book(tier), new Uint8Array(tier.saveBytes).fill(255))
  assert.equal(cart.length, tier.bytes)
  assert.equal(Buffer.from(cart.subarray(0, 8)).toString(), 'ARDUBOY\0')
  assert.ok(cart.subarray(15, 57).every(b => b === 255)) // Ardens detection
  assert.equal(Buffer.from(cart.subarray(57, 67)).toString(), 'Bootloader')
  assert.equal(get(cart, 10), 5)
  assert.equal(get(cart, 5 * 256 + 10), 10)
  const info = inspectCart(cart)
  assert.equal(info.capacity, tier.capacity)
  assert.ok(info.data.subarray(-256).some(b => b !== 255), 'Webtools trims trailing blank pages')
  assert.equal(info.saveOffset % 4096, 0)
  assert.equal(info.saveBytes, tier.saveBytes)
  assert.equal(get(cart, info.code + 22) * 256, info.offset)
  assert.equal(get(cart, info.code + 26) * 256, info.saveOffset)
  assert.equal(get(cart, info.slot + 10) * 256, info.saveOffset + info.saveBytes)
  assert.equal(unpackBook(info.data)[0].title, 'Bread')
  assert.ok(cart.subarray(info.saveOffset).every(x => x === 255))
})

// Place an unrelated game before the book and another immediately after its
// nonblank save. Both games share an erase block with the book.
async function mixed() {
  const tier = tiers[0]
  const cart = new Uint8Array(chip).fill(255)
  const src = await buildCart(new Uint8Array(28672), book(tier), new Uint8Array(tier.saveBytes).fill(0x72))
  const original = inspectCart(src)
  const slot = 26 * 256, end = get(src, original.slot + 10) + 16
  cart.set(src.subarray(0, original.slot))
  cart.set(src.subarray(original.slot, (end - 16) * 256), slot)
  put(cart, slot + 8, 10)
  for (const i of [10, 15, 17, 19]) put(cart, slot + i, get(cart, slot + i) + 16)
  for (const i of [22, 26]) {
    const at = original.code + 4096 + i
    put(cart, at, get(cart, at) + 16)
  }
  for (const [start, prev, count] of [[10, 5, 16], [end, 26, 8]]) {
    const at = start * 256
    cart.set(Buffer.from('ARDUBOY'), at)
    cart[at + 7] = 1
    put(cart, at + 8, prev)
    put(cart, at + 10, start + count)
    put(cart, at + 12, count)
    cart[at + 14] = 2
    put(cart, at + 15, start + 5)
    put(cart, at + 17, start + 6)
    put(cart, at + 21, count - 6)
    cart.fill(0xab, at + 256, (start + count) * 256)
    cart.set(Buffer.from('ARDUCHEF'), at + 300) // decoy in the title bitmap
  }
  cart[chip - 1] = 17 // unrelated dev data
  const replacement = book(tier, 'Pizza')
  replacement[replacement.length - 2] = 0 // shared tail block
  return { cart, replacement }
}

test('bin patch changes only library and its SHA-256 field', async () => {
  const { cart, replacement } = await mixed()
  const edited = await patchCart(cart, replacement)
  const { data, offset, slot, code, capacity } = inspectCart(edited)
  assert.equal(unpackBook(data)[0].title, 'Pizza')
  assert.equal(unpackBook(inspectCart(cart).data)[0].title, 'Bread')
  const digest = createHash('sha256').update(edited.subarray(code, offset + capacity)).digest()
  const expected = cart.slice()
  expected.set(replacement, offset)
  expected.set(digest, slot + 25)
  assert.deepEqual(edited, expected)
})

test('reject bad links, overlaps, mismatched vectors, corrupt CRC and resize', async () => {
  const { cart, replacement } = await mixed()
  const { slot, code, saveOffset, saveBytes } = inspectCart(cart)
  for (const at of [10, 12, 10 * 256 + 21, slot + 19, slot + 21, code + 22, code + 26, saveOffset + saveBytes + 12]) {
    cart[at] ^= 128
    assert.throws(() => inspectCart(cart))
    cart[at] ^= 128
  }
  replacement[37] ^= 1
  await assert.rejects(patchCart(cart, replacement))
  await assert.rejects(patchCart(cart, book(tiers[1])))
  assert.throws(() => inspectCart(cart.subarray(0, saveOffset)))
})

// In-memory Cathy3K, including fragmented responses and full-block erasure.
function mockSerial(t, flash) {
  const device = { writes: [], flash, toggles: [], badVerify: false, capacity: 24 }
  const serial = { async requestPort() {
    let reader, offset, writing = false
    function respond(bytes) {
      reader.enqueue(bytes.slice(0, 1))
      if (bytes.length > 1) reader.enqueue(bytes.slice(1))
    }
    return {
      readable: new ReadableStream({start(controller) { reader = controller }}),
      writable: new WritableStream({write(bytes) {
        if (writing) {
          assert.equal(bytes.length, block)
          device.writes.push(offset / block)
          flash.set(bytes, offset)
          if (device.badVerify) flash[offset] ^= 1
          writing = false
        } else {
          switch (String.fromCharCode(bytes[0])) {
            case 'S': return respond(Buffer.from('ARDUBOY'))
            case 'V': return respond(Buffer.from('21'))
            case 'j': return respond(Uint8Array.of(0xef, 0x40, device.capacity))
            case 'x': device.toggles.push(bytes[1]); break
            case 'A': assert.equal(bytes[2], 0); offset = bytes[1] * block; break
            case 'g': assert.deepEqual([...bytes], [103, 0, 0, 67]); return respond(flash.slice(offset, offset + block))
            case 'B':
              assert.deepEqual([...bytes], [66, 0, 0, 67])
              flash.fill(255, offset, offset + block)
              writing = true
              return
            default: assert.fail('Unexpected serial command')
          }
        }
        respond(Uint8Array.of(13))
      }}),
      async open(opts) { assert.equal(opts.baudRate, 57600) },
      async close() { assert.ok(!this.readable.locked && !this.writable.locked) }
    }
  }}
  Object.defineProperty(navigator, 'serial', { configurable: true, value: serial })
  t.after(() => { delete navigator.serial })
  return device
}

test('FX serial backup, stale detection, preserved shared blocks and readback', async t => {
  const { cart, replacement } = await mixed()
  const dev = mockSerial(t, cart)
  dev.capacity = 23
  await assert.rejects(readCart(), /16 MiB/)
  dev.capacity = 24
  const backup = await readCart()
  assert.deepEqual(backup, cart)
  cart[chip - 1] ^= 1
  await assert.rejects(writeCart(backup, replacement), /changed/)
  assert.deepEqual(dev.writes, [])
  cart[chip - 1] ^= 1
  const result = await writeCart(backup, replacement)
  assert.deepEqual(dev.writes, [7, 0])
  assert.deepEqual(result, await patchCart(backup, replacement))
  assert.deepEqual(cart, result)
  await writeCart(result, replacement)
  assert.deepEqual(dev.writes, [7, 0]) // unchanged
  dev.badVerify = true
  await assert.rejects(writeCart(result, inspectCart(backup).data), /verification failed/)
  assert.deepEqual(dev.writes, [7, 0, 7]) // stop at first bad block
  assert.equal(dev.toggles.at(-1), 0x40)
})
