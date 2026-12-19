import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { ithacaRecord } from '../src/main/ithaca-record'
import { cards, defaultDeck, factions, isDeck } from '../src/preload/ithaca/cards'
import {
  battle,
  deploy,
  tick,
  DT,
  ROUND,
  EXTRA,
  MID,
  aliveFort,
  refusal,
  EDGE,
  plan,
} from '../src/preload/ithaca/battle'
import { rivalDeck, rivals } from '../src/preload/ithaca/rivals'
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
  const g = battle(defaultDeck, 0, 17, defaultDeck)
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

it('drafts distinct, playable rival decks, independent of the player and combat random stream', () => {
  const seen = new Set()
  for (const [i, f] of factions.entries()) {
    const rosters = new Set()
    let last = []
    for (let n = 0; n < 200; n++) {
      const seed = Math.imul(9136031, n)
      const deck = rivalDeck(i, seed, last)
      const team = deck.map((id) => cards[id])
      const start = team.slice(0, 4)
      const cost = team.reduce((sum, c) => sum + c.cost, 0)
      expect(isDeck(deck)).toBe(true)
      expect(deck).toContain(f.id)
      expect(team.filter((c) => c.type === 'unit').length).toBeGreaterThanOrEqual(5)
      expect(team.some((c) => c.type === 'building')).toBe(true)
      expect(team.some((c) => c.type === 'spell' && !c.friendly && !c.release)).toBe(true)
      expect(start.some((c) => c.type === 'unit' && c.hp >= 720 && c.range < 3)).toBe(true)
      expect(start.some((c) => c.type === 'unit' && c.range > 3 && c.air && !c.heal)).toBe(true)
      expect(start.some((c) => c.type === 'unit' && c.cost <= 3 && !c.heal)).toBe(true)
      expect(team.filter((c) => c.cost <= 3).length).toBeGreaterThanOrEqual(2)
      expect(cost).toBeGreaterThanOrEqual(26)
      expect(cost).toBeLessThanOrEqual(34)
      expect(deck.filter((id) => last.includes(id)).length).toBeLessThanOrEqual(4)
      rosters.add([...deck].sort().join(','))
      for (const id of deck) seen.add(id)
      last = deck
    }
    expect(rosters.size).toBeGreaterThan(160)
    const g = battle(defaultDeck, i, 217)
    const other = battle(defaultDeck.slice().reverse(), i, 217)
    expect(g.sides[-1]).toEqual(other.sides[-1])
    expect(g.rand()).toBe(other.rand())
  }
  expect(seen.size).toBe(cards.length)
})

it('honours scouting across difficulty changes and consumes one lineup per match', () => {
  const pending = rivals()
  const first = pending.scout(1)
  const second = pending.scout(2)
  expect(pending.scout(1)).toBe(first)
  const picked = pending.draw(1)
  expect(picked).toBe(first)
  const g = battle(defaultDeck, 1, picked.seed, picked.deck)
  expect([...g.sides[-1].hand, ...g.sides[-1].queue]).toEqual(first.deck)
  g.sides[-1].hand.shift()
  expect(first.deck.length).toBe(8)
  expect(pending.draw(2)).toBe(second)
  expect(pending.draw(1).deck.filter((id) => first.deck.includes(id)).length).toBeLessThanOrEqual(4)
})

it('aims support at allied units and does not cast a ground spell on flying targets', () => {
  const g = battle()
  const ai = g.sides[-1]
  ai.hand = [25, 26, 43, 24]
  ai.energy = 5
  const decide = () => plan(g, -1, 2, 1, () => 0)
  expect(decide()).toBeUndefined()
  expect(deploy(g, 1, 0, 4, 9)).toBe(true)
  const flyer = g.ents.at(-1)
  flyer.c = cards[4]
  flyer.x = -4
  flyer.y = 18
  expect(decide()).toBeUndefined()
  ai.hand = [0, 26, 43, 24]
  ai.energy = 8
  expect(deploy(g, -1, 0, 4, 17)).toBe(true)
  const ally = g.ents.at(-1)
  ally.hp -= 260
  ai.hand = [25, 7, 22, 24]
  expect(decide()).toMatchObject({ slot: 0, x: ally.x, y: ally.y })
  ai.hand = [26, 7, 22, 24]
  expect(decide()).toMatchObject({ slot: 0, x: ally.x, y: ally.y })
  ai.hand = [43, 7, 22, 24]
  flyer.x = 5
  expect(decide()).toMatchObject({ slot: 0, x: ally.x, y: ally.y })
})

// Deploy with the real actor defaults, then set exact formation and timing
// for the symmetrical bridge, range and interception cases.
function post(g, side, id, x, y) {
  const p = g.sides[side]
  p.energy = 10
  p.hand[0] = id
  expect(deploy(g, side, 0, side * 3, side === 1 ? 8.5 : 17.5)).toBe(true)
  const e = g.ents.at(-1)
  Object.assign(e, { x, y, delay: 0 })
  return e
}

it('distinguishes the walking path from a clear shot across water and keeps each push on its bridge', () => {
  for (const side of [1, -1]) {
    const g = battle()
    const a = post(g, side, 1, -0.2, MID - side * 2.1)
    const b = post(g, -side, 1, 0.2, MID + side * 2.1)
    tick(g, false)
    expect(a.target).toBe(aliveFort(g, -side, -1))
    expect(b.target).toBe(aliveFort(g, side, 1))
    const bow = post(g, side, 0, -1.2, MID - side * 2.1)
    tick(g, false)
    expect(bow.locked).toBe(b)
    advance(g, 1)
    expect(a.x).toBeLessThan(-1)
    expect(b.x).toBeGreaterThan(1)
  }
})

it('lets a central building pull siege units on either bridge while nearby troops are ignored', () => {
  for (const side of [1, -1])
    for (const lane of [1, -1]) {
      const g = battle()
      const giant = post(g, side, 2, lane * 4.45, MID)
      post(g, -side, 1, lane * 4.45, MID + side * 1.8)
      tick(g, false)
      expect(giant.target).toBe(aliveFort(g, -side, lane))
      const lure = post(g, -side, 46, 0, MID + side * 3.2)
      tick(g, false)
      expect(giant.target).toBe(lure)
      advance(g, 5.8)
      expect(lure.hp).toBeLessThan(lure.max)
      lure.hp = 0
      advance(g, 0.5)
      expect(giant.target?.c.type).toBe('fort')
    }
})

it('keeps a pursuit stable, intercepts with a closer front line and releases the attack lock on death', () => {
  const g = battle()
  const guard = post(g, 1, 1, 4.45, 8.6)
  const archer = post(g, -1, 0, 4.45, 13.6)
  tick(g, false)
  expect(guard.target).toBe(archer)
  const other = post(g, -1, 38, 4.45, 13.4)
  tick(g, false)
  expect(guard.target).toBe(archer)
  other.y = 10
  tick(g, false)
  expect(guard.locked).toBe(other)
  const closer = post(g, -1, 34, 3.45, guard.y)
  advance(g, 0.3)
  expect(guard.target).toBe(other)
  other.hp = 0
  tick(g, false)
  expect(guard.target).toBe(closer)
})

it('responds to a ranged attacker, ignores invalid air targets, and lets towers switch as soon as range breaks', () => {
  const g = battle()
  const guard = post(g, 1, 1, 4.45, 8.2)
  const flyer = post(g, -1, 8, 4.45, 9.2)
  const archer = post(g, -1, 20, 4.45, 14.52)
  advance(g, 0.12)
  expect(guard.target).toBe(archer)
  expect(archer.target).toBe(guard)
  const tower = aliveFort(g, 1, 1)
  expect(tower.locked).toBe(flyer)
  advance(g, 0.2)
  const back = post(g, -1, 1, 4, 10)
  flyer.y = tower.y + tower.c.range + tower.r + flyer.r + 0.08
  tick(g, false)
  expect(tower.target).toBe(back)
})

it('plays a complete seeded PVE battle on all three difficulties with passive and active players', () => {
  for (const i of factions.keys()) {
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

it('keeps the short tactical forecast isolated from the match and the other hand', () => {
  const g = battle(defaultDeck, 2, 142, [1, 6, 12, 46, 0, 7, 8, 34])
  const attacker = post(g, 1, 1, 4.45, 14)
  const guard = post(g, -1, 0, 4.45, 18)
  advance(g, 0.24)
  expect(guard.target).toBe(attacker)
  expect(g.missiles.length).toBeGreaterThan(0)
  g.sides[-1].hand = [1, 6, 12, 46]
  expect(deploy(g, 1, 3, 4.45, 18)).toBe(true)
  expect(g.zones.length).toBe(1)
  const snapshot = () => structuredClone({ ...g, rand: null })
  const before = snapshot()
  const move = plan(g, -1, 2, 1, () => 0.5)
  expect(move).toBeDefined()
  expect(snapshot()).toEqual(before)
  const control = battle(defaultDeck, 2, 142)
  expect(g.rand()).toBe(control.rand())
  Object.defineProperty(g.sides, 1, {
    get() {
      throw Error('opponent inspected the other hand')
    },
  })
  expect(plan(g, -1, 2, 1, () => 0.5)).toEqual(move)
})

it('saves offensive spells against a healthy shield, leads a running pack and can finish below reserve', () => {
  const g = battle(defaultDeck, 2, 712, [10, 12, 7, 42, 1, 6, 13, 8])
  g.sides[-1].energy = 4.1
  const shield = post(g, 1, 1, -4.45, 12.6)
  expect(plan(g, -1, 2, 1, () => 0)).toBeUndefined()
  shield.hp = 0
  advance(g, DT)
  const palace = aliveFort(g, 1, 0)
  palace.hp = 87
  g.think = 0
  tick(g)
  expect(g.zones).toHaveLength(1)
  expect(g.zones[0].c.id).toBe(10)
  expect(g.sides[-1].spent).toBe(4)
  advance(g, 0.5)
  expect(g.result?.winner).toBe(-1)

  for (const side of [-1, 1]) {
    const h = battle(defaultDeck, 2, 14, defaultDeck)
    const p = h.sides[side]
    p.hand = [1, 10, 12, 7]
    p.energy = 3.3
    h.sides[-side].hand[0] = 5
    expect(deploy(h, -side, 0, -4.45, MID + side * 2.35)).toBe(true)
    advance(h, 1)
    const pack = h.ents.filter((e) => e.c.id === 5)
    const shot = plan(h, side, 2, -1, () => 0)
    expect(shot).toMatchObject({ slot: 2, hold: false })
    expect((shot.y - pack[1].y) * side).toBeLessThan(0)
    expect(deploy(h, side, shot.slot, shot.x, shot.y)).toBe(true)
    advance(h, 0.8)
    expect(pack.every((e) => e.hp === 0)).toBe(true)
  }
})

it('protects the bridge with an affordable air counter and pulls a siege unit towards the middle', () => {
  for (const lane of [-1, 1]) {
    const g = battle(defaultDeck, 2, 158)
    const p = g.sides[-1]
    p.hand = [1, 6, 19, 46]
    p.energy = 4.1
    post(g, 1, 8, lane * 4.45, 14)
    const intercept = plan(g, -1, 2, -lane, () => 0)
    expect(intercept).toMatchObject({ slot: 1, hold: false })
    expect(intercept.x * lane).toBeGreaterThan(0)
    const h = battle(defaultDeck, 2, 735)
    h.sides[-1].hand = [46, 7, 10, 42]
    h.sides[-1].energy = 2.1
    const giant = post(h, 1, 2, 4.45 * lane, 14)
    h.think = 0
    tick(h)
    const wall = h.ents.find((e) => e.c.id === 46)
    expect(wall).toBeDefined()
    expect(Math.abs(wall.x)).toBeLessThan(2)
    expect(giant.target).toBe(wall)
    expect(h.sides[-1].spent).toBe(2)
  }
})

it('finishes before the bell with instant damage rather than counting future fire pulses', () => {
  for (const end of [ROUND, ROUND + EXTRA]) {
    const g = battle(defaultDeck, 2, 714, [40, 10, 5, 6, 8, 9, 13, 26])
    if (end === ROUND) {
      aliveFort(g, -1, -1).hp = 0
      tick(g, false)
    }
    g.time = end - 0.92
    g.overtime = end > ROUND
    g.sides[-1].energy = 4.5
    aliveFort(g, 1, 0).hp = 74
    const move = plan(g, -1, 2, 1, () => 0)
    expect(move).toMatchObject({ slot: 1, lethal: true })
    expect(deploy(g, -1, move.slot, move.x, move.y)).toBe(true)
    advance(g, 0.6)
    expect(g.result).toEqual({ winner: -1, reason: '王宫陷落' })
  }
})
