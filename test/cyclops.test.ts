import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import {
  CaveGame,
  distance,
  step,
  chargeTime,
  approach,
  entranceTime,
  entranceCut,
  wakeCut,
  awakeningTime,
  curtain,
  resultsAt
} from '../src/preload/cyclops/game'
import { intercept } from '../src/preload/cyclops/flock'
import { score, effect, sampleRate } from '../src/preload/cyclops/chip'
import { patchBetterSidebarClient } from '../scripts/lib/patch-sherlock-better-sidebar.mjs'

function advance(g: CaveGame, time: number, x = 0, y = 0) {
  for (let n = 0; n < Math.round(time / step); n++) g.tick(step, x, y)
}
function fresh() {
  const g = new CaveGame(false, undefined, () => 0.5)
  g.resize(340, 665)
  g.enter(false)
  advance(g, 3)
  expect(g.scene).toBe('sleep')
  return g
}
function fight() {
  const g = fresh()
  g.aim = { x: g.width * 0.64, y: 150 }
  g.pull()
  advance(g, 1.3)
  g.release()
  advance(g, 0.4)
  expect(g.scene).toBe('wake')
  expect(g.hp).toBe(290)
  advance(g, 1.9)
  expect(g.scene).toBe('fight')
  return g
}
it('registers one reusable sidebar game and is stable on a second profile build', async () => {
  const source = await readFile(
    new URL('../build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js', import.meta.url),
    'utf8'
  )
  const patched = patchBetterSidebarClient(source)
  expect(patchBetterSidebarClient(patched)).toBe(patched)
  expect(patched.match(/id: "odyssey-cyclops"/g)).toHaveLength(1)
  expect(patched).toContain("type==='odyssey-cyclops'")
  expect(patched).toContain('single: true,\n          component: function CyclopsTab')
})
it('carries idle motion through six steps and eases into the sleeping scene', () => {
  const steps: string[] = []
  const g = new CaveGame(false, (sound) => steps.push(sound))
  g.resize(320, 700)
  advance(g, 2)
  expect(g.ambient).toBeCloseTo(2)
  g.enter(false)
  let progress = 0
  for (let i = 0; i <= Math.round(entranceTime / step); i++) {
    g.tick(step)
    const next = approach((i + 1) * step)
    expect(next).toBeGreaterThanOrEqual(progress)
    expect(next - progress).toBeLessThan(0.005)
    progress = next
  }
  expect(progress).toBe(1)
  expect(steps).toEqual(Array(6).fill('step'))
  expect(g.scene).toBe('sleep')
  expect(g.ambient).toBeCloseTo(2 + entranceTime + step)
  expect(g.time).toBe(0)
})

it.each([
  [255, 730],
  [570, 650],
  [700, 320],
  [900, 250]
])('keeps the visible cave and input coordinates aligned at %d×%d', (w, h) => {
  const g = fresh()
  g.resize(w, h)
  expect(g.viewWidth / g.viewHeight).toBeCloseTo(w / h)
  expect(g.viewPoint(0.33, 0.81)).toEqual(g.hero)
  const s = g.sleeper
  const x = (s.x + g.padX + 0.7 * s.size) / g.viewWidth
  const y = (s.y + g.padY + 0.21 * s.size) / g.viewHeight
  expect(x).toBeGreaterThan(0)
  expect(x).toBeLessThan(1)
  expect(y).toBeGreaterThan(0)
  expect(y).toBeLessThan(0.5)
  g.aim = g.viewPoint(x, y)
  g.pull()
  g.release()
  g.resize(h, w)
  advance(g, 1)
  expect(g.scene).toBe('wake')
  expect(g.hits).toBe(1)
})

it('requires a hit to wake the giant and drops cancelled charges', () => {
  const g = fresh()
  g.pull()
  advance(g, 1)
  g.cancel()
  g.release()
  expect(g.shots).toBe(0)
  g.pull()
  g.aim = { x: 15, y: 500 }
  g.release()
  advance(g, 0.6)
  expect(g.scene).toBe('sleep')
  expect(g.hp).toBe(300)
  expect(g.hits).toBe(0)
})
it('distinguishes charged hits on the animated eye, body and a killing shot', () => {
  const g = fight()
  g.phase = 'recover'
  g.timer = 8
  g.duration = 8
  for (const power of [0, 1]) {
    const before = g.hp
    g.pull()
    advance(g, chargeTime * power)
    g.aim = { ...g.boss }
    g.release()
    advance(g, 0.9)
    expect(before - g.hp).toBe(power ? 10 : 5)
  }
  g.pull()
  advance(g, 1.3)
  g.aim = g.eye
  g.release()
  advance(g, 0.29)
  expect(g.phase).toBe('stunned')
  expect(g.hp).toBe(245)
  g.hp = 15
  advance(g, 0.22)
  g.aim = g.eye
  g.pull()
  g.release()
  advance(g, 0.4)
  expect(g.scene).toBe('won')
  expect(g.eyes).toBe(2)
  const time = g.time
  advance(g, 3)
  expect(g.time).toBe(time)
})
it('locks the warning, lets the player escape and does not hit twice on one rush', () => {
  const g = fight()
  advance(g, 1.2)
  expect(g.phase).toBe('warn')
  expect(g.attack).toBe('rush')
  const target = { ...g.target }
  advance(g, 0.7, 1)
  expect(g.target).toEqual(target)
  advance(g, 1)
  expect(g.lives).toBe(3)
  const hit = fight()
  advance(hit, 3.2)
  expect(hit.lives).toBe(2)
  advance(hit, 25)
  expect(hit.scene).toBe('lost')
  expect(hit.lives).toBe(0)
})
it.each([
  [280, 680],
  [420, 420],
  [860, 410]
])('supports eight directions and realigns active volleys after resize %d×%d', (w, h) => {
  const g = fight()
  const start = { ...g.hero }
  advance(g, 0.2, 1, -1)
  expect(distance(start, g.hero)).toBeCloseTo(158 * 0.2)
  g.aim = g.eye
  g.pull()
  g.release()
  const t = g.time,
    hp = g.hp
  g.resize(w, h)
  expect(g.time).toBe(t)
  expect(g.hp).toBe(hp)
  expect(g.shot!.end).toEqual(g.aim)
  expect(g.hero.y).toBeLessThan(g.height)
  expect(g.boss.x).toBeLessThan(g.width)
  expect(g.width / g.height).toBeCloseTo(Math.min(1.9, Math.max(0.48, w / h)))
})

it('brings in two pairs of sheep only in battle, staggered and responsive to resizing', () => {
  expect(fresh().sheep).toEqual([])
  const g = fight()
  expect(g.sheep).toHaveLength(4)
  g.phase = 'recover'
  g.timer = 20
  const positions = g.sheep.map(({ x, y }) => ({ x, y }))
  advance(g, 1.4)
  expect(distance(positions[0]!, g.sheep[0]!)).toBeGreaterThan(5)
  expect(distance(positions[2]!, g.sheep[2]!)).toBe(0)
  advance(g, 3)
  expect(distance(positions[2]!, g.sheep[2]!)).toBeGreaterThan(5)
  const before = g.sheep.map((s) => [s.x / g.width, s.y / g.height, s.target.x / g.width, s.target.y / g.height])
  g.resize(780, 350)
  for (const [i, s] of g.sheep.entries()) {
    const after = [s.x / g.width, s.y / g.height, s.target.x / g.width, s.target.y / g.height]
    after.forEach((v, j) => expect(v).toBeCloseTo(before[i]![j]!))
  }
})

it('intercepts a shot at the crossing flock, then clears the way without dealing damage', () => {
  const g = fight()
  g.phase = 'recover'
  g.timer = 8
  g.rocks = []
  const s = g.sheep[0]!
  const point = { x: (g.hero.x + g.boss.x) / 2, y: (g.hero.y + g.boss.y) / 2 }
  Object.assign(s, point, { target: { ...point }, wait: 5 })
  const before = g.hp
  g.aim = { ...g.boss }
  g.pull()
  g.release()
  advance(g, 0.16)
  expect(g.shot).toBeUndefined()
  expect(s.startle).toBeGreaterThan(0)
  expect(g.hp).toBe(before)
  expect(g.lives).toBe(3)
  advance(g, 0.82)
  expect(distance(point, s)).toBeGreaterThan(40)
  g.pull()
  g.release()
  advance(g, 0.35)
  expect(g.hp).toBe(before - 5)
})

it('ignores sheep obscured by the giant or beyond the end of a flight segment', () => {
  const g = fight()
  Object.assign(g.sheep[0]!, g.boss)
  expect(intercept(g, g.hero, g.boss)).toBeUndefined()
  const midpoint = { x: (g.hero.x + g.boss.x) / 2, y: (g.hero.y + g.boss.y) / 2 }
  Object.assign(g.sheep[0]!, midpoint)
  expect(intercept(g, g.hero, { x: g.hero.x, y: g.hero.y - 5 })).toBeUndefined()
  expect(intercept(g, g.hero, g.boss)).toEqual(midpoint)
})

it('keeps a full speed dodge when the flock is close', () => {
  for (const phase of ['warn', 'rush', 'chase'] as const) {
    const g = fight()
    g.phase = phase
    const start = { ...g.hero }
    const s = g.sheep[0]!
    Object.assign(s, { x: start.x + 18, y: start.y })
    g.tick(step, 1, 0)
    expect(distance(start, g.hero)).toBeCloseTo(158 * step * (phase === 'chase' ? 0.6 : 1))
    expect(s.startle).toBeGreaterThan(0)
  }
})

it('keeps the best score across launches without mixing profiles or difficulty levels', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { cyclopsRecord } = await import('../src/main/cyclops-records')
  const dir = await mkdtemp(join(tmpdir(), 'odyssey-cyclops-'))
  const owner = 'a'.repeat(64)
  try {
    expect(cyclopsRecord(dir, owner, false)).toBeNull()
    cyclopsRecord(dir, owner, false, { fastest: 51, accuracy: 99, perfect: true })
    cyclopsRecord(dir, owner, false, { fastest: 32, accuracy: 69, perfect: false })
    cyclopsRecord(dir, owner, false, { fastest: 0, accuracy: 110, perfect: false })
    expect(cyclopsRecord(dir, owner, false)).toEqual({ fastest: 32, accuracy: 99, perfect: true })
    expect(cyclopsRecord(dir, owner, true)).toBeNull()
    expect(cyclopsRecord(dir, 'b'.repeat(64), false)).toBeNull()
    expect(cyclopsRecord(dir, null, false)).toBeNull()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('keeps the feet moving independently of the held aim and reverses the cycle when backing away', () => {
  const g = fight()
  g.aim = { x: g.width - 10, y: 60 }
  const start = { ...g.hero }
  g.pull()
  const cycle = new Set<number>()
  for (let i = 0; i < 55; i++) {
    g.tick(step, 1)
    cycle.add(g.strideFrame)
  }
  expect(cycle.size).toBe(8)
  expect(g.left).toBe(false)
  expect(distance(start, g.hero)).toBeCloseTo(55 * step * 158 * 0.82)
  advance(g, 0.1, -1)
  expect(g.left).toBe(false)
  expect(g.strideFrame).toBe(6)
  const frame = g.strideFrame
  advance(g, 0.1)
  expect(g.moving).toBe(false)
  expect(g.strideFrame).toBe(frame)
  expect(g.charge).toBeGreaterThan(0.5)
  g.release()
  advance(g, 0.06, 0, -1)
  expect(g.shot).toBeDefined()
  expect(g.strideFrame).not.toBe(frame)
})

it('holds the stance when blocked and resumes stepping along the wall at full charge', () => {
  const g = fight()
  g.hero.x = 24
  g.pull()
  advance(g, chargeTime + step, -1)
  expect(g.charge).toBe(1)
  expect(g.moving).toBe(false)
  expect(g.strideFrame).toBe(0)
  advance(g, 0.12, -1, -1)
  expect(g.moving).toBe(true)
  expect(g.strideFrame).not.toBe(0)
  expect(g.charge).toBe(1)
  g.cancel()
  expect(g.moving).toBe(false)
})

it('buffers holding during recovery without letting repeated taps outrun full charges', () => {
  const g = fight()
  g.aim = { ...g.boss }
  g.pull()
  g.release()
  const gap = g.cooldown
  const first = g.shot
  advance(g, 0.03)
  g.pull()
  g.release()
  expect(g.shot).toBe(first)
  expect(g.shots).toBe(2)
  g.pull()
  advance(g, 0.4)
  expect(g.charge).toBe(0)
  advance(g, gap + chargeTime)
  expect(g.charge).toBe(1)
  g.release()
  expect(g.shots).toBe(3)
  expect(chargeTime + g.cooldown).toBeLessThan(2 * gap)
})

it('holds a black frame across every cinematic cut without delaying the next scene', () => {
  for (const [scene, cut] of [
    ['enter', entranceCut],
    ['wake', wakeCut],
    ['won', resultsAt('won', false)],
    ['lost', resultsAt('lost', false)]
  ] as const) {
    const levels = [-0.32, -0.17, -0.04, 0, 0.04, 0.17, 0.32].map((d) => curtain(scene, cut + d, false))
    expect(levels[0]).toBe(0)
    expect(levels[1]).toBeGreaterThan(0)
    expect(levels[1]).toBeLessThan(1)
    expect(levels.slice(2, 5)).toEqual([1, 1, 1])
    expect(levels[5]).toBe(levels[1])
    expect(levels[6]).toBe(0)
    expect(curtain(scene, cut, true)).toBe(0)
  }
  expect(curtain('wake', awakeningTime - step, false)).toBe(1)
  expect(curtain('fight', 0, false)).toBe(1)
  expect(curtain('fight', 0.3, false)).toBe(0)
  expect(curtain('fight', 0, true)).toBe(0)
})

it('keeps chip loops on bar boundaries and leaves headroom for simultaneous cues', () => {
  for (const [track, bpm] of [
    ['cave', 82],
    ['sleep', 64],
    ['battle', 142]
  ] as const) {
    const samples = score(track)
    expect(samples.length).toBe(Math.round((sampleRate * 60 * 32) / bpm))
    expect(Math.abs(samples[0]!)).toBe(0)
    expect(Math.abs(samples[samples.length - 1]!)).toBe(0)
    const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
    expect(peak).toBeGreaterThan(0.03)
    expect(peak).toBeLessThan(0.45)
  }
  for (const key of [
    'step',
    'shoot',
    'wake',
    'won',
    'lost',
    'warn',
    'hurt',
    'hit',
    'eye',
    'crash',
    'charged'
  ] as const) {
    const sound = effect(key)
    expect(sound.some((v) => Math.abs(v) > 0.01)).toBe(true)
    expect(sound.every((v) => Math.abs(v) < 0.35)).toBe(true)
  }
})
