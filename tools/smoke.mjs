// Drive the real release HEX images through the CascadePathFX Ardens CLI.
// No serial or hardware access. All captures and simulated saves stay in build/smoke.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { tiers } from '../web/codec.js'

const driver = resolve(process.env.ARDENS_TEST || '../CascadePathFX/CascadePathFX/build/ardens-test.exe')
assert.ok(existsSync(driver), 'Set ARDENS_TEST to the CascadePathFX headless Ardens executable.')
const font = read('deps/Arduboy2-master/src/Arduboy2Data.cpp', 'utf8')
  .split('font5x7[] = {')[1].split('};')[0].match(/0x\w\w/g).map(Number)

// Locate the top of .data/.bss in the companion AVR ELF32. The emulator
// watches for any writes from the stack into the static SRAM allocation.
function globals(elf) {
  const offset = elf.readUInt32LE(32), stride = elf.readUInt16LE(46)
  let high = 0
  for (let i = 0; i < elf.readUInt16LE(48); i++) {
    const h = offset + stride * i, address = elf.readUInt32LE(h + 12)
    if (address >= 0x800100 && address < 0x800b00)
      high = Math.max(high, address + elf.readUInt32LE(h + 20) - 0x800100)
  }
  assert.ok(high && high < 2560, 'Expected an AVR ELF with SRAM sections')
  return high
}

// Check actual OLED pixels against Arduboy2 glyphs, accepting inverted rows.
function shows(path, x, row, text) {
  const pixels = read(path).subarray(-8192)
  const match = invert => [...text].every((ch, i) => {
    for (let dx = 0; dx < 5; dx++) {
      const bits = font[ch.charCodeAt(0) * 5 + dx]
      for (let dy = 0; dy < 8; dy++) {
        const pixel = pixels[128 * (row * 8 + dy) + x + i * 6 + dx]
        if (Boolean(pixel) !== (Boolean(bits & (1 << dy)) !== invert)) return false
      }
    }
    return true
  })
  assert.ok(match(false) || match(true), path + ' missing "' + text + '"')
}

function checkRecord(buf, at) {
  const body = Buffer.from('Oats\n1 cup oats\nmilk\n\nMix \nServe ')
  assert.ok(at >= 0 && at + 504 <= buf.length, 'Missing record after reset')
  assert.equal(buf.readUInt16LE(at), 0xc41f)
  assert.equal(buf.readUInt16LE(at + 2), body.length)
  let crc = 65535
  for (const byte of body) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xa001 : 0)
  }
  assert.equal(buf.readUInt16LE(at + 4), crc)
  assert.deepEqual(buf.subarray(at + 8, at + 8 + body.length), body)
  assert.equal(buf[at + 8 + body.length], 0)
}

function run(port, tier) {
  const classic = !tier
  const name = classic ? 'ArduChef-Classic' : 'ArduChef-FX-' + tier
  const path = resolve('build', name, name)
  const profile = classic ? 'Classic' : port + '-' + tier
  const dir = resolve('build/smoke', profile)
  mkdirSync(dir, { recursive: true })
  // The driver reserves exactly two sectors at the end. Use the last slot to
  // exercise those sectors and keep the preceding sectors at their true offsets.
  const save = classic ? Buffer.alloc(8192, 255) : read(path + '-save.bin')
  const data = classic ? Buffer.alloc(256, 255) : read(path + '-data.bin')
  write(dir + '/memory.bin', Buffer.concat([data, save.subarray(0, -8192)]))
  write(dir + '/last.bin', save.subarray(-8192))
  const commands = ['globals ' + globals(read(path + '.elf'))]
  const shot = (label, ms = 150) => commands.push(ms + ' - ' + label + '.pgm')
  function tap(buttons) {
    for (const b of buttons.replaceAll(' ', '')) commands.push('96 ' + b, '96 -')
  }
  shot('title', 1200)
  tap('A'); shot('menu')
  tap('A'); shot('list')
  tap('A'); shot('recipe')
  tap('D'); shot('next')
  tap('A DDDDD R A'); shot('timer') // five minutes to zero, add ten seconds
  tap('B'); shot('background')
  commands.push('8700 -', 'record tone')
  shot('alarm', 2800)
  tap('B'); shot('dismissed')
  commands.push('stop')
  commands.push('4000 D')
  shot('last-page')
  tap('D'); shot('still-last')
  tap('BB D A'); shot('search')
  tap('B D A U'); shot('empty') // last slot
  tap('A'); shot('keyboard')
  tap('DDR A LU A D RRRRRR A L A UUU L A') // Oats, Next
  tap('A RRRRR A UR A U A LLLLLL A') // 1 cup oats
  tap('ULL A D RRRRRRRR A UR A') // Line, milk, Next
  tap('A UL A D LLLL A') // Mix, Line, Serve
  tap('B D'); shot('options')
  tap('A'); shot('saved', 2300) // allow for EEPROM programming
  commands.push('save sectors.bin')
  if (classic) {
    // Ardens' hard reset clears EEPROM. Wipe the RAM draft via another
    // slot, discard it, then go all the way back to the title screen.
    tap('UA')
    commands.push('ram blank.ram')
    tap('B DD A BB'); shot('title-again')
    tap('AAU')
  } else {
    commands.push('reset')
    shot('boot', 1200)
    tap('A DD A U')
  }
  shot('restored')
  tap('A'); shot('reopened')
  commands.push('ram reopened.ram')

  const input = commands.join('\n') + '\n'
  write(dir + '/commands.txt', input)
  const result = spawnSync(driver, [port, path + '.hex', 'memory.bin', 'last.bin'],
    { cwd: dir, input, encoding: 'utf8', windowsHide: true, timeout: 120000 })
  if (result.error) throw result.error
  write(dir + '/run.log', result.stdout + result.stderr)
  assert.equal(result.status, 0, profile + ' emulator failure. ' + result.stderr)
  const frame = label => dir + '/' + label + '.pgm'
  const verify = (label, x, y, text) => shows(frame(label), x, y, text)
  verify('menu', 19, 1, 'Cookbook')
  verify('list', 2, 0, 'COOKBOOK')
  verify('recipe', 1, 1, '- Ingredients -')
  assert.ok(!read(frame('recipe')).equals(read(frame('next'))), 'Page did not advance')
  verify('timer', 2, 0, 'COUNTING DOWN')
  verify('background', 17, 7, 'A Time')
  verify('alarm', 28, 3, 'Time is up!')
  const peak = Number(result.stdout.match(/peak\s+(\d+).*alarm\.pgm/)?.[1])
  assert.ok(peak > 0, profile + ' missing timer tone')
  // A speaker pin held high can register as a nonzero peak during silence.
  // Count signal changes to distinguish audible oscillation from a DC level.
  const tone = read(dir + '/tone.s16')
  let edges = 0
  for (let j = 2; j < tone.length; j += 2) {
    if (tone.readInt16LE(j) === tone.readInt16LE(j - 2)) continue
    assert.ok(j < tone.length - 15000, profile + ' alarm continued after dismissal')
    edges++
  }
  assert.ok(edges > 500, profile + ' missing alarm oscillation')
  verify('dismissed', 17, 7, 'A Time')
  verify('last-page', 7, 7, ' ')
  assert.deepEqual(read(frame('last-page')).subarray(-7*1024),
    read(frame('still-last')).subarray(-7*1024),'Page advanced past the end of the recipe')
  verify('search', 2, 0, 'JUMP TO TITLE')
  verify('keyboard', 1, 0, 'Title')
  verify('options', 6, 2, 'Save to slot')
  for (const label of ['saved', 'restored']) verify(label, 1, classic ? 2 : (save.length / 1024 - 1) % 6 + 1, 'Oats')
  for (const [y, text] of ['Oats', '- Ingredients -', '1 cup oats', 'milk', '- Directions -', 'Mix', 'Serve'].entries())
    verify('reopened', 1, y, text)
  const ram = read(dir + '/reopened.ram')
  const at = ram.indexOf('Oats\n') - 8
  checkRecord(ram, at)
  const sectors = read(dir + '/sectors.bin')
  if (classic) {
    assert.deepEqual(sectors, save)
    assert.equal(read(dir + '/blank.ram').toString('ascii', at + 8, at + 12), '\n\n\n\0')
  }
  else {
    assert.deepEqual(sectors.subarray(0, 4096), save.subarray(-8192, -4096))
    checkRecord(sectors, 4096 + 7 * 504)
    assert.equal(sectors.readUInt16LE(4096 + 4080), 0xc41f)
    assert.equal(sectors.readUInt16LE(4096 + 4082), 1)
    assert.equal(sectors.readUInt16LE(4096 + 4084), 65534)
  }
  const margin = Math.min(...Array.from(result.stdout.matchAll(/margin\s+(-?\d+)/g), m => Number(m[1])))
  assert.ok(Number.isFinite(margin) && margin > 0)
  console.log(profile + ' passed, alarm peak ' + peak + ', minimum stack margin ' + margin + ' bytes')
}

const available = ['Classic', ...tiers.map(tier => tier.label.replace(' ', ''))]
const requested = process.argv.slice(2)
for (const edition of requested.length ? requested : ['Classic', '512KiB']) {
  assert.ok(available.includes(edition), 'Choose from ' + available.join(', '))
  if (edition === 'Classic') run('FX')
  else for (const port of ['FX', 'Mini']) run(port, edition)
}
