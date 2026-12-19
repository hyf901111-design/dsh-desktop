import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import {
  CaveGame,
  comboReach,
  comboRadius,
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
import { contactDistance, contactY } from '../src/preload/cyclops/arena'
import { Movement } from '../src/preload/cyclops/movement'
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
it('registers one reusable tab per game and is stable on a second profile build', async () => {
  const source = await readFile(
    new URL('../build/sherlock-plugin-profile/vendor/dsh-better-sidebar/lib/client.js', import.meta.url),
    'utf8'
  )
  const patched = patchBetterSidebarClient(source)
  expect(patchBetterSidebarClient(patched)).toBe(patched)
  expect(patched.match(/id: "odyssey-cyclops"/g)).toHaveLength(1)
  expect(patched).toContain("type==='odyssey-cyclops'")
  expect(patched).toContain('single: true,\n          component: function CyclopsTab')
  expect(patched.match(/id: "odyssey-sirens"/g)).toHaveLength(1)
  expect(patched).toContain("type==='odyssey-sirens'")
  expect(patched).toContain('single: true,\n          component: function SirensTab')
  expect(patched.match(/id: "odyssey-ithaca"/g)).toHaveLength(1)
  expect(patched).toContain("type==='odyssey-ithaca'")
  expect(patched).toContain('single: true,\n          component: function IthacaTab')
  const prior = patched.replace(/\n        \{\n          id: "odyssey-ithaca"[\s\S]*?\n        \},/, '')
  expect(prior).not.toContain('function IthacaTab')
  expect(patchBetterSidebarClient(prior)).toBe(patched)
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
  // Keep this damage check independent of the crossing flock, tested below.
  g.sheep = []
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
function crossThreshold(hp: number) {
  const g = fight()
  g.sheep = []
  advance(g, 1.2)
  expect(g.phase).toBe('warn')
  g.hp = hp + 5
  g.aim = { ...g.boss }
  g.pull()
  g.release()
  advance(g, 0.32)
  expect(g.hp).toBe(hp)
  expect(g.phase).toBe('roar')
  const eye = g.eye.y
  advance(g, 0.4)
  expect(g.frame).toBe(6)
  expect(g.roarLift).toBe(1)
  expect(g.eye.y).toBeLessThan(eye)
  advance(g, g.timer + step)
  expect(g.phase).toBe(hp === 200 ? 'pound' : 'pursue')
  expect(g.drops).toHaveLength(0)
  expect(g.lives).toBe(3)
  return g
}
function waitForSwing(g: CaveGame) {
  for (let i = 0; i < 3 / step && g.phase !== 'warn'; i++) g.tick(step)
  expect(g.phase).toBe('warn')
  expect(g.lives).toBe(3)
  return g
}
it('unlocks each special at a third of the health bar and cancels the previous wind-up', () => {
  const g = fight()
  for (const [hp, stage] of [
    [201, 1],
    [200, 2],
    [101, 2],
    [100, 3]
  ] as const) {
    g.hp = hp
    expect(g.stage).toBe(stage)
  }
})
it('dislodges stones on the downswing, hits only on landing and leaves a gap', () => {
  const second = crossThreshold(200)
  advance(second, 0.36)
  expect(second.frame).toBe(3)
  expect(second.drops).toHaveLength(0)
  waitForSwing(second)
  expect(second.frame).toBe(4)
  expect(second.attack).toBe('rockfall')
  expect(second.drops).toHaveLength(3)
  expect(second.drops.every((p) => second.inStrike(p))).toBe(true)
  expect(second.inStrike({ x: second.hero.x + 56, y: second.hero.y })).toBe(false)
  advance(second, second.timer - 0.03)
  expect(second.lives).toBe(3)
  advance(second, 0.06)
  expect(second.lives).toBe(2)
  expect(second.phase).toBe('recover')
  advance(second, 1.05)
  expect(second.lives).toBe(2)
})
it('closes the distance between two smashes but never retargets a raised club', () => {
  const g = crossThreshold(100)
  const start = { ...g.boss }
  expect(g.attack).toBe('combo')
  waitForSwing(g)
  expect(distance(g.boss, start)).toBeGreaterThan(100)
  for (let i = 0; i < 2; i++) {
    if (i) waitForSwing(g)
    const locked = { ...g.target }
    const feet = { ...g.boss }
    expect(distance(feet, locked)).toBeCloseTo(comboReach)
    expect(g.inStrike(g.hero)).toBe(true)
    expect(g.inStrike({ x: locked.x, y: locked.y + comboRadius + 1 })).toBe(false)
    advance(g, g.timer + 0.01, i ? -1 : 1)
    expect(g.boss).toEqual(feet)
    expect(g.target).toEqual(locked)
    expect(g.lives).toBe(3)
    expect(g.phase).toBe('recover')
    advance(g, g.timer + step)
    expect(g.phase).toBe(i ? 'chase' : 'pursue')
  }
})
it('damages on contact, and abandons a pursuit when out of reach', () => {
  const g = waitForSwing(crossThreshold(100))
  advance(g, g.timer - 0.02)
  expect(g.lives).toBe(3)
  advance(g, 0.04)
  expect(g.lives).toBe(2)
  advance(g, g.timer + step)
  expect(g.phase).toBe('pursue')
  g.hero = { x: 100, y: 60 }
  advance(g, g.timer + step)
  expect(g.phase).toBe('chase')
  expect(g.lives).toBe(2)
})
it.each([
  [280, 710],
  [420, 420],
  [860, 410]
])('leaves a charged dodge through both locked patterns on resize at %d×%d', (w, h) => {
  for (const hp of [200, 100]) {
    const g = waitForSwing(crossThreshold(hp))
    const windup = g.timer
    g.resize(w, h)
    const locked = { ...g.target }
    if (g.attack === 'combo') {
      expect(contactDistance(g.target, g.boss)).toBeGreaterThan(1)
      expect(distance(g.boss, g.target)).toBeLessThanOrEqual(comboReach + 0.01)
    }
    expect(g.inStrike(g.hero)).toBe(true)
    g.pull()
    advance(g, 0.54, 1, -1)
    expect(g.target).toEqual(locked)
    expect(g.inStrike(g.hero)).toBe(false)
    advance(g, g.timer + 0.05)
    expect(g.lives).toBe(3)
    expect(g.charge).toBeCloseTo(Math.min(1, (windup + 0.05) / chargeTime), 1)
  }
})
it('keeps a charged diagonal escape out of the upper right corner after resizing to a square', () => {
  for (const hp of [200, 100]) {
    const g = crossThreshold(hp)
    g.hero = { x: (397 * g.width) / 422, y: (34 * g.height) / 422 }
    g.resize(540, 540)
    const start = { ...g.hero }
    g.pull()
    advance(g, 0.6, -1, 1)
    expect(distance(g.hero, start)).toBeGreaterThan(36)
  }
})
it('mixes basic moves with both specials in the last stage and resets on a fresh fight', () => {
  const g = waitForSwing(crossThreshold(100))
  const sequence: string[] = [g.attack]
  g.immune = 25
  for (let i = 0; i < 25 / step && sequence.length < 6; i++) {
    const warning = g.phase === 'warn'
    g.tick(step)
    if (!warning && g.phase === 'warn') sequence.push(g.attack)
  }
  expect(sequence).toEqual([
    'combo',
    'combo',
    expect.stringMatching(/^(rush|sweep|slam)$/),
    'rockfall',
    expect.stringMatching(/^(rush|sweep|slam)$/),
    'combo'
  ])
  expect(fight().stage).toBe(1)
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

it.each([
  [280, 675],
  [475, 480],
  [710, 350]
])('stops and slides around the giant, columns, pottery and debris at %d×%d', (w, h) => {
  const g = fight()
  g.phase = 'recover'
  g.timer = 30
  g.sheep = []
  g.rocks = []
  g.resize(w, h)
  g.boss = { x: g.width / 2, y: g.height / 2 }
  g.hero = { x: g.boss.x, y: g.boss.y + contactY + 16 }
  advance(g, 0.35, 0, -1)
  expect(g.hero.y).toBeCloseTo(g.boss.y + contactY)
  expect(g.moving).toBe(false)
  g.pull()
  advance(g, 0.16, 1, -1)
  expect(g.hero.x).toBeGreaterThan(g.boss.x + 10)
  expect(contactDistance(g.hero, g.boss)).toBeGreaterThanOrEqual(0.999)
  expect(g.charge).toBeGreaterThan(0)
  g.cancel()
  const { tile, side } = g.arena
  for (const x of [185, 315, 452]) {
    const px = side + (x * tile) / 500
    g.hero = { x: px, y: tile * 0.29 }
    advance(g, 0.55, 0, -1)
    expect(g.hero.y).toBeGreaterThan(tile * 0.16)
    expect(g.hero.x).toBeCloseTo(px)
  }
  // There is still an open passage between the two pillars.
  g.hero = { x: g.width / 2, y: tile * 0.23 }
  advance(g, 0.75, 0, -1)
  expect(g.hero.y).toBe(33)
  for (const x of [25, g.width - 25]) {
    g.hero = { x, y: g.height - 107 }
    advance(g, 0.34, 0, 1)
    expect(g.hero.y).toBeLessThan(g.height - 56)
    // A sustained input can slide around a rounded corner but never pass through it.
    for (let i = 0; i < 48; i++) {
      g.tick(step, 0, 1)
      const clearances = g.arena.blocks.map((b) => distance(b, g.hero) - b.radius)
      expect(Math.min(...clearances)).toBeGreaterThanOrEqual(9.99)
    }
  }
})

it.each(['boss', 'rock', 'pinch', 'wall'])('keeps moving past a %s without crossing solids', (kind) => {
  for (const charging of [true, false]) {
    const g = fight()
    g.phase = 'recover'
    g.timer = 30
    g.charging = charging
    g.sheep = []
    g.rocks = []
    const x = g.width / 2, y = g.height / 2
    g.hero = { x, y: y + 85 }
    g.boss = { x: x + 100, y: y - 140 }
    if (kind === 'boss') g.boss = { x, y }
    if (kind === 'rock') g.rocks = [{ x, y, radius: 18 }]
    if (kind === 'pinch') {
      g.boss = { x: x - 37, y }
      g.rocks = [{ x: x + 30, y, radius: 16 }]
    }
    if (kind === 'wall') g.hero = { x: 24, y: g.height * 0.71 }
    const start = g.hero.y
    const movement = new Movement()
    for (let i = 0; i < 180; i++) {
      const previous = { ...g.hero }
      const direction = movement.next(g, kind === 'wall' ? -1 : 0, -1)
      g.tick(step, direction.x, direction.y)
      expect(distance(g.hero, previous)).toBeLessThanOrEqual(step * 158 + 0.001)
      expect(contactDistance(g.hero, g.boss)).toBeGreaterThan(0.999)
      expect([...g.rocks, ...g.arena.blocks].every(b => distance(b, g.hero) >= b.radius + 9.99)).toBe(true)
    }
    expect(start - g.hero.y).toBeGreaterThan(90)
  }
})

it('stops sliding on release, reversal and flat wall contact', () => {
  const g = fight()
  const movement = new Movement()
  g.rocks = []
  g.boss = { x: g.width / 2, y: g.height / 2 }
  g.hero = { x: g.boss.x, y: g.boss.y + contactY }
  expect(Math.abs(movement.next(g, 0, -1).x)).toBe(1)
  expect(movement.next(g, 0, 1)).toEqual({ x: 0, y: 1 })
  movement.next(g, 0, -1)
  expect(movement.next(g, 0, 0)).toEqual({ x: 0, y: 0 })
  g.hero.x = 24
  expect(movement.next(g, -1, 0)).toEqual({ x: -1, y: 0 })
})

it('keeps the boss in front of a cornered hero and resolves a blocked spot on resize', () => {
  const g = fight()
  g.boss = { x: 145, y: g.height - 145 }
  g.hero = { x: 50, y: g.height - 97 }
  g.from = { ...g.boss }
  g.target = { x: 70, y: g.height - 91 }
  g.phase = 'rush'
  g.attack = 'rush'
  g.timer = g.duration = 0.3
  advance(g, 0.38)
  expect(g.lives).toBe(2)
  expect(g.boss.x).toBeGreaterThan(g.hero.x)
  expect(g.phase).toBe('recover')
  expect(contactDistance(g.hero, g.boss)).toBeGreaterThanOrEqual(1)
  for (const [w, h] of [
    [780, 330],
    [280, 735],
    [440, 405],
    [340, 665]
  ] as const) {
    g.resize(w, h)
    expect(contactDistance(g.hero, g.boss)).toBeGreaterThanOrEqual(0.999)
    for (const r of [...g.arena.blocks, ...g.rocks]) expect(distance(g.hero, r)).toBeGreaterThanOrEqual(r.radius + 9.99)
    expect(g.lives).toBe(2)
  }
})

it('keeps two herds, with staggered departures, following and a pause to regroup', () => {
  expect(fresh().sheep).toEqual([])
  const g = fight()
  g.phase = 'recover'
  g.timer = 20
  g.rocks = []
  const [first, second] = [g.sheep.slice(0, 4), g.sheep.slice(4)]
  expect(first.map((s) => s.rank)).toEqual([0, 1, 2, 3])
  expect(second.map((s) => s.rank)).toEqual([0, 1, 2, 3])
  const start = g.sheep.map(({ x, y }) => ({ x, y }))
  advance(g, 1.4 - g.time)
  expect(distance(start[0]!, first[0]!)).toBeGreaterThan(5)
  expect(distance(start[3]!, first[3]!)).toBe(0)
  advance(g, 1)
  for (const [i, s] of first.entries()) {
    expect(s.x).toBeGreaterThan(start[i]!.x + 25)
    expect(distance(s, first[0]!)).toBeLessThan(80)
  }
  expect(second.every((s, i) => distance(s, start[4 + i]!) === 0)).toBe(true)
  advance(g, 2.8)
  expect(first.every((s) => !s.walking)).toBe(true)
  expect(second.every((s, i) => s.x < start[4 + i]!.x - 20)).toBe(true)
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

it('steps away from the cover before changing scenes under a black frame', () => {
  const g = new CaveGame()
  expect(g.atGate).toBe(true)
  g.enter(false)
  advance(g, entranceCut - step)
  expect(g.atGate).toBe(true)
  advance(g, step * 2)
  expect(g.atGate).toBe(false)
  expect(curtain(g.scene, g.age, false)).toBe(1)
  expect(g.scene).toBe('sleep')
  g.pull()
  expect(g.charging).toBe(true)
  // The sleeping giant fades in around a stationary player.
  const standing = { ...g.hero }
  for (let i = 0; i < 120; i++) {
    g.tick(step)
    expect(g.hero).toEqual(standing)
    expect(g.moving).toBe(false)
  }
  expect(g.scene).toBe('sleep')
  expect(g.charge).toBeGreaterThan(0.8)
  expect(curtain(g.scene, g.age, false)).toBe(0)
  const skipped = new CaveGame()
  skipped.enter(true)
  expect(skipped.atGate).toBe(false)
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
  expect(curtain('enter', 0, false)).toBe(0)
  expect(curtain('enter', 0.3, false)).toBe(0)
  expect(curtain('enter', 0, true)).toBe(0)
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
    'roar',
    'won',
    'lost',
    'sealOne',
    'sealTwo',
    'sealThree',
    'treasure',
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
