// Test the release HEX on Ardens. No debug hooks, serial ports or hardware.
// Run with no arguments for Classic and 512 KiB, or pass the desired editions.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { packBook, tiers } from '../web/codec.js'

const runner = resolve(process.env.ARDENS_TEST || '../CascadePathFX/CascadePathFX/build/ardens-test.exe')
assert.ok(existsSync(runner), 'Set ARDENS_TEST to the Cascade Path FX headless Ardens driver.')
const cover = read('art/title.raw')
const film = read('art/intro.raw')
const bytes = 1024, frameMs = 40, sampleMs = 10
assert.equal(cover.length, bytes)
assert.equal(film.length, 125 * bytes)
const frames = Array.from({ length: film.length / bytes }, (_, i) => film.subarray(i * bytes, (i + 1) * bytes))
assert.ok(frames.at(-1).equals(cover), 'The last frame must match the static cover')
assert.ok(frames.slice(0, 20).some(frame => !frame.equals(cover)), 'Replay test needs motion before 800 ms')
const font = read('deps/Arduboy2-master/src/Arduboy2Data.cpp', 'utf8')
  .split('font5x7[] = {')[1].split('};')[0].match(/0x\w\w/g).map(Number)

// Ardens snapshots are 128 × 64 gray8. Reconstruct actual OLED bytes.
function oled(path) {
  const pgm = read(path)
  const header = Buffer.from('P5\n128 64\n255\n')
  assert.ok(pgm.length === header.length + 8192 && pgm.subarray(0, header.length).equals(header), path)
  const screen = Buffer.alloc(bytes)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    if (pgm[header.length + 128 * y + x]) screen[(y >> 3) * 128 + x] |= 1 << (y & 7)
  }
  return screen
}

// OLED scans run independently of the MCU. An arbitrary screenshot can land
// in the middle of the update. Accept only a complete byte-for-byte match,
// in order, allowing drift and a fresh sample for every held frame. The
// one-time integrity check varies with compressed movie length.
function checkSequence(label, samples, expected) {
  let previous = new Map()
  for (const [i, frame] of expected.entries()) {
    const matches = new Map()
    for (let t = i * frameMs; t <= i * frameMs + 500; t += sampleMs) {
      if (!samples.get(t)?.equals(frame)) continue
      if (!i) matches.set(t, [t])
      for (const [start, times] of previous) {
        if (Math.abs(t - start - i * frameMs) > 40 + i) continue
        if (!times.some(p => t - p >= 20 && t - p <= 60)) continue
        if (!matches.has(start)) matches.set(start, [])
        matches.get(start).push(t)
      }
    }
    assert.ok(matches.size, label + ' missing complete OLED frame ' + i +
      ' near ' + i * frameMs + ' ms after playback began')
    previous = matches
  }
}

function test(tier, port, fallback = false) {
  const edition = tier ? 'FX-' + tier.label.replace(' ', '') : 'Classic'
  const label = edition + (tier ? '-' + port : '') + (fallback ? '-'+fallback : '')
  const name = 'ArduChef-' + edition
  const rom = resolve('build', name, name)
  const dir = resolve('build/intro-check', label)
  mkdirSync(dir, { recursive: true })
  const data = !tier ? Buffer.alloc(256, 255) : fallback==='no-movie'
    ? packBook([{ title: 'Oats', ingredients: ['Oats', 'Milk'], steps: ['Stir.'] }], tier).bytes
    : read(rom + '-data.bin')
  if(fallback==='bad-crc') data[data.length-40]^=1
  const save = tier ? read(rom + '-save.bin') : Buffer.alloc(8192, 255)
  // This driver reserves two sectors. Keep the full save allocation at the
  // release addresses by appending its preceding sectors to the game data.
  write(dir + '/memory.bin', Buffer.concat([data, save.subarray(0, -8192)]))
  write(dir + '/last.bin', save.subarray(-8192))
  const animated = tier && !fallback
  const alarmTest=animated && tier===tiers[0] && port==='FX'
  const commands = []
  const capture = (ms, key, id) => commands.push(ms + ' ' + key + ' ' + id + '.pgm')
  const tap = (key, id) => { commands.push('96 ' + key); capture(120, '-', id) }
  function sample(prefix, duration, key = '-') {
    for (let t = sampleMs; t <= duration; t += sampleMs)
      capture(sampleMs, t <= 96 ? key : '-', prefix + t)
  }
  const end = frames.length * frameMs + 500
  if (animated) sample('boot', end)
  else for (const t of [250, 750, end - 1000]) capture(t, '-', 'still' + t)
  capture(500, '-', 'settled')
  tap('A', 'menu')
  tap('B', 'return')
  capture(550, '-', 'returned')
  if (animated) {
    sample('replay', 1300, 'B')
    tap('B', 'skipB')
    capture(1000, '-', 'skipped')
    commands.push('reset')
    capture(700,'A','launchHeld')
    capture(200,'-','launchReleased')
    tap('A', 'skipA')
    if(alarmTest) {
      // Return to the title with ten seconds running. Replay so that the
      // timer interrupts the animation and takes back the speaker.
      for(const key of 'UUADDDDDRABB')commands.push('96 '+key,'110 -')
      commands.push('6900 -','96 B')
      capture(630,'-','midTimer')
      commands.push('2000 -','record interrupt')
      capture(2400,'-','alarm')
      commands.push('stop')
      tap('A','dismiss')
      capture(700,'-','afterAlarm')
    }
  } else tap('B', 'stillB')
  commands.push('save sectors.bin')
  const input = commands.join('\n') + '\n'
  write(dir + '/commands.txt', input)
  const result = spawnSync(runner, [port, rom + '.hex', 'memory.bin', 'last.bin'],
    { cwd: dir, input, encoding: 'utf8', windowsHide: true, timeout: 60000 })
  if (result.error) throw result.error
  write(dir + '/run.log', result.stdout + result.stderr)
  assert.equal(result.status, 0, label + ' emulator failure. ' + result.stderr)
  const screen = id => oled(dir + '/' + id + '.pgm')
  function sequence(prefix, duration, expected) {
    const samples = new Map()
    for (let t = sampleMs; t <= duration; t += sampleMs) samples.set(t, screen(prefix + t))
    checkSequence(label + ' ' + prefix, samples, expected)
  }
  if (animated) {
    sequence('boot', end, frames)
    for (const id of ['launchHeld','launchReleased'])
      assert.ok(frames.slice(2,28).some(f=>screen(id).equals(f)), label+' inherited launch press skipped intro')
    sequence('replay', 1300, frames.slice(0, 20))
  }
  if(alarmTest) {
    assert.ok(frames.slice(10,23).some(f=>f.equals(screen('midTimer'))),'Countdown/replay failed')
    const alarm=screen('alarm')
    for(const [i,char] of [...'KITCHEN TIMER'].entries())for(let col=0;col<5;col++)
      assert.equal(alarm[2+i*6+col],font[char.charCodeAt(0)*5+col]^255,'Expected alarm over playback')
    const audio=read(dir+'/interrupt.s16')
    assert.ok(audio.subarray(40000).some(x=>x),'Alarm did not regain speaker')
    assert.ok(screen('afterAlarm').equals(cover),'Dismissal did not restore cover')
    console.log('Timer alarm preempted replay and restored the title')
  }
  const stills = animated ? ['skipB', 'skipped'] : ['still250', 'still750', 'still' + (end - 1000)]
  for (const id of ['settled', 'return', 'returned', ...stills])
    assert.ok(screen(id).equals(cover), label + ' incorrect cover at ' + id)
  // The first menu item is highlighted, in the inverted second text row.
  for (const id of ['menu', animated ? 'skipA' : 'stillB']) {
    const output = screen(id)
    for (const [i, char] of [...'Cookbook'].entries()) for (let x = 0; x < 5; x++)
      assert.equal(output[128 + 19 + i * 6 + x], font[char.charCodeAt(0) * 5 + x] ^ 255,
        label + ' did not open the menu at ' + id)
  }
  assert.ok(read(dir + '/sectors.bin').equals(save.subarray(-8192)), label + ' changed the final save sectors')
  console.log(label, animated ? frames.length + ' frames at 25 fps, A/B skips, return and replay passed'
    : 'static cover, return and menu controls passed')
}

const requested = process.argv.slice(2)
for (const edition of requested.length ? requested : ['Classic', '512KiB']) {
  if (edition === 'Classic') test(null, 'FX')
  else {
    const tier = tiers.find(t => t.label.replace(' ', '') === edition)
    assert.ok(tier, 'Choose Classic, 512KiB, 1MiB, 8MiB or 16MiB')
    for (const port of ['FX', 'Mini']) test(tier, port)
    if (tier === tiers[0]) for(const reason of ['no-movie','bad-crc'])test(tier, 'FX', reason)
  }
}
