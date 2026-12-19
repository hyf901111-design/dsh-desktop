import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ithacaRecord } from '../src/main/ithaca-record'
import { cards, defaultDeck, factions, isDeck } from '../src/preload/ithaca/cards'
import { battle, deploy, tick, DT, ROUND, EXTRA, MID, aliveFort, refusal, EDGE } from '../src/preload/ithaca/battle'
import { collection, MAX_LEVEL, openChest, rank, settle, usableDeck } from '../src/preload/ithaca/progress'
import { sculptures, pose } from '../src/preload/ithaca/models'
import { scoreBar } from '../src/preload/ithaca/score'
import cues from '../src/preload/ithaca/ensemble.json'

it('plays complete score phrases from non-overlapping samples for all three opponents', () => {
  let end = 0
  for (const [, offset, span, trim] of Object.values(cues)
    .flat()
    .sort((a, b) => a[1] - b[1])) {
    expect(offset).toBeGreaterThanOrEqual(end)
    expect(Math.min(span, trim)).toBeGreaterThan(0)
    end = offset + span
  }
  const scores = factions.map((_, level) => {
    const arrangement = []
    for (const [scene, count, seconds] of [
      ['home', 32, 48],
      ['march', 48, ROUND - 30],
      ['rush', 36, 30 + EXTRA],
    ]) {
      let duration = 0
      for (let bar = 0; bar < count; bar++) {
        const events = []
        const length = scoreBar(scene, bar, level, (...event) => events.push(event))
        expect(events.length).toBeGreaterThan(0)
        const invalid = events.filter(
          ([name, pitch, delay, span, gain, pan]) =>
            !cues[name]?.length ||
            ![pitch, delay, span, gain, pan].every(Number.isFinite) ||
            delay < 0 ||
            delay >= length ||
            span <= 0 ||
            gain <= 0 ||
            Math.abs(pan) > 1,
        )
        expect(invalid).toEqual([])
        duration += length
        if (scene === 'march') arrangement.push(...events.map(([name]) => name))
      }
      expect(duration).toBeCloseTo(seconds)
    }
    return arrangement.join()
  })
  expect(new Set(scores).size).toBe(factions.length)
})

function advance(game, seconds) {
  const ticks = Math.ceil(seconds / DT)
  for (let i = 0; i < ticks; i++) tick(game, false)
}

it('requires eight distinct unlocked cards and restores the collection without duplicate drops', () => {
  let progress = collection()
  expect(cards.length).toBe(48)
  expect(cards.filter((c) => c.type === 'unit')).toHaveLength(26)
  expect(new Set(cards.map((c) => c.label)).size).toBe(cards.length)
  expect(rank(progress)).toMatchObject({ owned: 16, level: 1, pending: 0 })
  expect(usableDeck(progress, defaultDeck)).toBe(true)
  expect(isDeck(defaultDeck.slice(1))).toBe(false)
  expect(isDeck([0, ...defaultDeck.slice(1)])).toBe(false)
  expect(usableDeck(progress, [16, ...defaultDeck.slice(1)])).toBe(false)
  expect(openChest(progress)).toBeNull()
  expect(collection({ xp: 100, earned: [1, 48, 18, 18, '19', 21, 22] })).toEqual({ xp: 100, earned: [18, 21] })
  const game = battle()
  expect(settle(progress, game).gained).toBe(0)
  game.result = { winner: -1 }
  expect(settle(progress, game).gained).toBe(0)
  game.sides[1].plays = 2
  expect(settle(progress, game).gained).toBe(35)
  game.result = { winner: 1 }
  progress = settle(progress, game).progress
  expect(rank(progress)).toMatchObject({ level: 2, owned: 16, pending: 1 })
  const first = openChest(collection(JSON.parse(JSON.stringify(progress))), () => 0)
  expect(first.drawn).toEqual([16, 17])
  expect(usableDeck(first.progress, [16, ...defaultDeck.slice(1)])).toBe(true)
  expect(openChest(first.progress)).toBeNull()
  progress = first.progress
  for (let i = 0; i < 30; i++) progress = settle(progress, game).progress
  expect(rank(progress)).toMatchObject({ level: MAX_LEVEL, complete: true, pending: 15 })
  while (rank(progress).pending) {
    const reward = openChest(progress, () => 0.55)
    expect(reward.drawn.every((id) => !progress.earned.includes(id))).toBe(true)
    expect(new Set(reward.drawn).size).toBe(2)
    progress = collection(reward.progress)
  }
  expect(rank(progress)).toMatchObject({ pending: 0, owned: 48 })
  expect(openChest(progress)).toBeNull()
  expect(settle(progress, game).gained).toBe(0)
})

it('keeps local records by account across launches, rejects stale, malformed and cross-account writes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ithaca-test-'))
  try {
    const a = 'a'.repeat(64),
      b = 'b'.repeat(64)
    const next = JSON.stringify({
      deck: defaultDeck,
      level: 0,
      victories: [1, 0, 0],
      progress: { xp: 110, earned: [] },
    })
    const initial = ithacaRecord(dir, a)
    expect(ithacaRecord(dir, '../escape')).toBeNull()
    expect(ithacaRecord(dir, null)).toBeNull()
    expect(ithacaRecord(dir, a, { ...initial, next: '{' })).toBeNull()
    expect(ithacaRecord(dir, a, { ...initial, next: ' '.repeat(4096) + next })).toBeNull()
    const saved = ithacaRecord(dir, a, { ...initial, next })
    expect(ithacaRecord(dir, b, { ...initial, next })).toBeNull()
    expect(ithacaRecord(dir, b).data).toBeNull()
    expect(ithacaRecord(dir, a, { ...initial, next })).toBeNull()
    expect(ithacaRecord(dir, a)).toEqual(saved)
    expect(rank(JSON.parse(ithacaRecord(dir, a).data).progress).pending).toBe(1)
  } finally {
    rmSync(dir, { force: true, recursive: true })
  }
})

it('uses the same energy, lanes, structure footprints and card cycle for both players', () => {
  const g = battle()
  const p = g.sides[1]
  expect(deploy(g, 1, 0, -4, 18)).toBe(false)
  expect(deploy(g, -1, 0, 4, 8)).toBe(false)
  expect(deploy(g, 1, 0, 0, 2)).toBe(false)
  expect(deploy(g, 1, 0, 1, Number.NaN)).toBe(false)
  expect(p.energy).toBe(6)
  expect(deploy(g, 1, 0, -4, 9)).toBe(true)
  expect(p.energy).toBe(2)
  expect(p.hand[0]).toBe(defaultDeck[4])
  expect(p.queue.at(-1)).toBe(1)
  expect(refusal(g, 1, 0, 4, 9)).toBe('神力不足')
  expect(g.ents.at(-1).shield).toBe(cards[1].shield)
  expect(deploy(g, 1, 2, 0, 8)).toBe(true)
  expect(g.ents.filter((e) => e.c.id === 5)).toHaveLength(3)
  advance(g, 2)
  expect(p.energy).toBeGreaterThan(1)
  p.energy = 10
  expect(deploy(g, 1, 0, -4, 16)).toBe(false)
  aliveFort(g, -1, -1).hp = 0
  expect(deploy(g, 1, 0, 4, 16)).toBe(false)
  expect(deploy(g, 1, 0, -4, MID)).toBe(false)
  expect(deploy(g, 1, 0, -4, 16)).toBe(true)
})

it('applies delayed spells, cleanses a unit and sends a wooden horse detachment only once', () => {
  const g = battle([10, 25, 28, 42, 5, 4, 7, 8])
  const fort = aliveFort(g, -1, 0)
  expect(deploy(g, 1, 0, fort.x, fort.y)).toBe(true)
  expect(fort.hp).toBe(fort.max)
  advance(g, 0.5)
  expect(fort.hp).toBe(fort.max - 87)
  expect(fort.stun).toBeGreaterThan(0)
  g.sides[1].energy = 10
  expect(deploy(g, 1, 3, 0, MID)).toBe(false)
  expect(deploy(g, 1, 3, 0, 8)).toBe(true)
  advance(g, 1.2)
  const ally = g.ents.find((e) => e.c.id === 6)
  ally.hp = 1
  ally.stun = 2
  expect(deploy(g, 1, 1, ally.x, ally.y)).toBe(true)
  advance(g, 0.4)
  expect(ally.stun).toBe(0)
  expect(ally.hp).toBe(ally.max)
  g.sides[1].energy = 10
  expect(deploy(g, 1, 2, -5, 9)).toBe(true)
  const horse = g.ents.find((e) => e.c.id === 28)
  horse.age = horse.c.life - DT * 0.5
  g.events = []
  advance(g, 0.25)
  expect(g.events.filter((e) => e.type === 'spawn').map((e) => e.id)).toEqual([6, 6, 34])
})

it('resolves a palace kill, normal time, sudden death and health tiebreaks once', () => {
  const g = battle()
  aliveFort(g, -1, 0).hp = 0
  tick(g, false)
  expect(g.result).toEqual({ winner: 1, reason: '王宫陷落' })
  expect(deploy(g, 1, 0, -4, 10)).toBe(false)
  for (const when of ['normal', 'extra', 'health', 'draw']) {
    const h = battle()
    h.time = ROUND - DT
    if (when === 'normal') aliveFort(h, 1, 1).hp = 0
    tick(h, false)
    expect(h.double).toBe(true)
    if (when === 'normal') {
      expect(h.result.winner).toBe(-1)
      continue
    }
    expect(h.overtime).toBe(true)
    if (when === 'extra') aliveFort(h, -1, 1).hp = 0
    if (when === 'health') aliveFort(h, -1, 1).hp -= 1
    if (when !== 'extra') h.time = ROUND + EXTRA - DT
    tick(h, false)
    expect(h.result.winner).toBe(when === 'draw' ? 0 : 1)
    const end = h.time
    tick(h, false)
    expect(h.time).toBe(end)
  }
})

it('deploys the entire set and constructs finite geometry for every troop and building', () => {
  const shapes = sculptures()
  try {
    for (const c of cards) {
      const g = battle([c.id, ...defaultDeck.filter((id) => id !== c.id).slice(0, 7)])
      g.sides[1].energy = 10
      expect(deploy(g, 1, 0, -4, 9), c.name).toBe(true)
      advance(g, 1.3)
      if (c.type === 'spell') {
        expect(
          g.events.some((ev) => ev.type === 'spell' && ev.id === c.id),
          c.name,
        ).toBe(true)
        continue
      }
      const actor = g.ents.find((e) => e.c.id === c.id)
      const model = shapes.get(c.id, 1)
      pose(model, actor, g.time, DT, shapes)
      expect(model.children.length, c.name).toBeGreaterThan(0)
      model.updateMatrixWorld()
      model.traverse((part) => {
        expect(part.matrixWorld.elements.every(Number.isFinite), c.name).toBe(true)
        if (part.geometry) {
          part.geometry.computeBoundingSphere()
          expect(part.geometry.boundingSphere.radius, c.name).toBeGreaterThan(0)
        }
      })
    }
  } finally {
    shapes.dispose()
  }
})

it('plays a complete seeded PVE battle on all three difficulties with passive and active players', () => {
  for (const [i, f] of factions.entries()) {
    expect(isDeck(f.deck)).toBe(true)
    for (const active of [false, true]) {
      const g = battle(defaultDeck, i, 17)
      for (let n = 0; !g.result && n <= (ROUND + EXTRA) / DT; n++) {
        if (active && n % 28 === 0) {
          for (let slot = 0; slot < 4; slot++) {
            if (deploy(g, 1, slot, -4, 10)) break
          }
        }
        tick(g)
        if (g.ents.some((e) => !(Math.abs(e.x) <= EDGE && Number.isFinite(e.y) && e.hp > 0 && e.hp <= e.max)))
          throw Error('Unexpected actor')
      }
      expect(g.result).not.toBeNull()
      expect(g.sides[-1].plays).toBeGreaterThan(0)
      expect(settle(collection(), g).gained > 0).toBe(active)
    }
  }
})
