// Build a Cathy3K menu image from an AVR sketch and the two FX partitions.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { patchCart } from '../web/cart.js'

const PAGE = 256
const pageCount = n => Math.ceil(n / PAGE)
const alignSector = n => Math.ceil(n / 4096) * 4096

export function readHex(text) {
  const code = new Uint8Array(29696).fill(0xff) // ATmega32U4 minus Cathy3K
  let top = 0, base = 0, done = false
  for (const line of text.trim().split(/\r?\n/)) {
    if (done || !/^:(?:[0-9a-f]{2}){5,}$/i.test(line)) throw Error('Invalid Intel HEX line.')
    const bytes = Buffer.from(line.slice(1), 'hex')
    const count = bytes[0], at = base + bytes.readUInt16BE(1), type = bytes[3]
    if (bytes.length !== count + 5 || bytes.reduce((a, b) => a + b, 0) % 256) throw Error('Invalid HEX checksum or length.')
    if (type === 0) {
      if (at + count > code.length) throw Error('Sketch overlaps the FX bootloader.')
      code.set(bytes.subarray(4, 4 + count), at)
      top = Math.max(top, at + count)
    } else if (type === 1 && !count) done = true
    else if ([2, 4].includes(type) && count === 2) base = bytes.readUInt16BE(4) * (type === 2 ? 16 : 65536)
    else if (![3, 5].includes(type) || count !== 4) throw Error('Unsupported HEX record.')
  }
  if (!done || top < 28 || (code[0] === 255 && code[1] === 255)) throw Error('Missing AVR sketch or EOF record.')
  return code.slice(0, top)
}

// Original 128x64 OLED art in vertical, least-significant-bit-first columns.
export function menuImage(label) {
  const name=label==='RIGHT >'?'right':label==='DOWN v'?'down':'title'
  return new Uint8Array(readFileSync(new URL('../art/'+name+'.raw', import.meta.url)))
}

export async function buildCart(program, data, save, title = menuImage('A START')) {
  const size = 40960 + data.length + save.length
  if (size > 16 * 1024 * 1024 || !data.length || data.length % PAGE || !save.length || save.length % 4096 ||
      program.length < 28 || program.length > 29696 || title.length !== 1024)
    throw Error('Invalid FX cart partitions, program size or title image.')
  const cart = new Uint8Array(size).fill(0xff)
  const put16 = (at, value) => new DataView(cart.buffer).setUint16(at, value)
  const codePage = 15, dataPage = codePage + pageCount(program.length)
  const savePage = alignSector(dataPage * PAGE + data.length) / PAGE
  const endPage = savePage + save.length / PAGE
  if ((endPage + 1) * PAGE > size) throw Error('Missing space for FX end marker.')

  function slot(page, category, prev, next, info, image) {
    const at = page * PAGE
    cart.set(Buffer.from('ARDUBOY'), at)
    cart[at + 7] = category
    put16(at + 8, prev)
    put16(at + 10, next)
    put16(at + 12, next - page)
    cart[at + 14] = 0
    cart.set(Buffer.from(info.join('\0') + '\0'), at + 57)
    cart.set(image, at + PAGE)
    return at
  }
  slot(0, 0, 0xffff, 5, ['Bootloader', ''], menuImage('RIGHT >'))
  slot(5, 1, 0, 10, ['Kitchen', ''], menuImage('DOWN v'))
  const at = slot(10, 1, 5, endPage, ['ArduChef', '1.1', 'ArduChef', 'Pocket cookbook'], title)
  cart[at + 14] = Math.ceil(program.length / 128)
  put16(at + 15, codePage)
  put16(at + 17, dataPage)
  put16(at + 19, savePage)
  put16(at + 21, data.length / PAGE)
  cart.set(program, codePage * PAGE)
  for (const [vector, page] of [[20, dataPage], [24, savePage]]) {
    put16(codePage * PAGE + vector, 0x1895) // RETI marker, followed by big-endian FX page
    put16(codePage * PAGE + vector + 2, page)
  }
  cart.set(data, dataPage * PAGE)
  cart.set(save, savePage * PAGE)
  return patchCart(cart, data) // validate geometry and populate the slot digest
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [hex, data, save, output, title] = process.argv.slice(2)
  if (!output) throw Error('Usage: node tools/cart-build.mjs firmware.hex data.bin save.bin cart.bin [title.raw]')
  const cart = await buildCart(readHex(readFileSync(hex, 'utf8')), readFileSync(data), readFileSync(save),
    title ? readFileSync(title) : undefined)
  writeFileSync(output, cart)
  console.log(output + ' — ' + cart.length / 1024 + ' KiB FX cart')
}
