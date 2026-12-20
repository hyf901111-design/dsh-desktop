import { cards, defaultDeck, factions, isDeck } from './cards.js'
import { rivalDeck, seededRandom } from './rivals.js'
import { rankedMoves, canFinish, approachThreat, levels } from './tactics.js'
import {
  ROUND,
  EXTRA,
  DT,
  MID,
  BANK,
  BRIDGE,
  EDGE,
  LENGTH,
  ground,
  mobile,
  atHome,
  living,
  homeY,
  inRange,
  between,
  clamp,
  laneSign,
  aliveFort,
  refusal,
  spellDamage,
} from './rules.js'

export {
  WIDTH,
  ROUND,
  EXTRA,
  DT,
  MID,
  BANK,
  BRIDGE,
  EDGE,
  LENGTH,
  atHome,
  between,
  aliveFort,
  clamp,
  limit,
  refusal,
} from './rules.js'

const fortress = [
  {
    id: -2,
    type: 'fort',
    name: '王宫',
    hp: 2370,
    r: 1.29,
    power: 102,
    range: 5.18,
    period: 1.05,
    air: true,
    shot: 'fire',
  },
  {
    id: -1,
    type: 'fort',
    name: '哨塔',
    hp: 1430,
    r: 0.94,
    power: 70,
    range: 4.87,
    period: 0.98,
    air: true,
    shot: 'arrow',
  },
]
function actor(g, c, side, x, y, lane = 0) {
  return {
    key: ++g.sequence,
    c,
    side,
    x,
    y,
    lane,
    originY: y,
    hp: c.hp,
    max: c.hp,
    r: c.r,
    shield: c.shield || 0,
    maxShield: c.shield || 0,
    poison: 0,
    frenzy: 0,
    age: 0,
    delay: c.type === 'fort' ? 0 : 0.51,
    cd: c.id === 47 ? c.period : 0,
    hex: 0,
    stun: 0,
    slow: 0,
    flash: 0,
    swings: 0,
    yaw: side === 1 ? 0 : Math.PI,
    attack: 0,
    wind: 0,
    skill: 0,
    walk: 0,
    target: null,
    locked: null,
    moving: false,
  }
}
function captain(deck) {
  return { hand: deck.slice(0, 4), queue: deck.slice(4), energy: 6, spent: 0, plays: 0 }
}
export function battle(deck = defaultDeck, level = 0, seed = Date.now() >>> 0, rival) {
  if (!isDeck(deck) || !factions[level] || (rival !== undefined && !isDeck(rival))) throw Error('Invalid match setup')
  const g = {
    time: 0,
    level,
    sequence: 0,
    seed,
    rand: seededRandom(seed),
    ents: [],
    forts: [],
    zones: [],
    events: [],
    missiles: [],
    sides: { 1: captain(deck), '-1': captain(rival ?? rivalDeck(level, seed)) },
    think: levels[level].opening,
    overtime: false,
    result: null,
    double: false,
    focus: 1,
    focusUntil: 0,
  }
  for (const side of [1, -1])
    for (const lane of [0, -1, 1]) {
      const f = actor(g, fortress[lane ? 1 : 0], side, lane * BRIDGE, homeY(side, lane ? 5.86 : 1.97), lane)
      g.ents.push(f)
      g.forts.push(f)
    }
  return g
}
function fx(g, type, e, params = {}) {
  g.events?.push({ type, x: e.x, y: e.y, side: e.side, id: e.c?.id, key: e.key, ...params })
}
function summon(g, ids, { x, y, side }) {
  return ids.map((id, index) => {
    const e = actor(g, cards[id], side, x + (index - (ids.length - 1) * 0.5) * 0.86, y)
    bound(e)
    g.ents.push(e)
    fx(g, 'spawn', e)
    return e
  })
}
function protect(g, e, n) {
  if (e.shield >= n) return
  e.shield = n
  e.maxShield = n
  fx(g, 'protect', e)
}
export function deploy(g, side, slot, x, y) {
  if (refusal(g, side, slot, x, y)) return false
  const p = g.sides[side],
    id = p.hand[slot],
    c = cards[id]
  p.energy -= c.cost
  p.spent += c.cost
  p.plays++
  p.queue.push(id)
  p.hand[slot] = p.queue.shift()
  if (c.type === 'spell') {
    const zone = { c, x, y, side, wait: c.delay, age: 0, beat: 0 }
    g.zones.push(zone)
    fx(g, 'mark', zone)
  } else {
    const [source] = summon(g, Array(c.count).fill(id), { x, y, side })
    if (c.escort) summon(g, c.escort, { x, y: y + side * 0.84, side })
    if (id === 33) {
      for (const ally of g.ents)
        if (ally !== source && ally.side === side && mobile(ally) && living(ally) && between(source, ally) <= 3.2)
          protect(g, ally, 161)
    }
  }
  return true
}
function fall(g, e) {
  e.hp = 0
  fx(g, 'fall', e)
  if (e.c.release) summon(g, e.c.release, e)
}
function hit(g, e, amount) {
  if (!living(e)) return 0
  const block = Math.min(amount, e.shield)
  const damage = Math.min(e.hp, amount - block)
  e.shield -= block
  e.hp -= damage
  fx(g, 'impact', e, { damage, block })
  e.flash = 0.105
  if (!e.hp) fall(g, e)
  return damage
}
function heal(g, e, n) {
  if (!living(e) || e.hp >= e.max) return
  e.hp = Math.min(e.hp + n, e.max)
  fx(g, 'heal', e)
}
function interrupt(e, seconds) {
  e.stun = Math.max(e.stun, seconds)
  e.target = null
  e.wind = 0
  e.locked = null
}
function cleanse(e) {
  e.slow = e.hex = e.stun = e.poison = 0
}
function impact(g, src, target, n, magic) {
  if (!living(target)) return
  const c = src.c
  if (src.side === target.side) {
    heal(g, target, c.heal)
    if (c.id === 18) cleanse(target)
    return
  }
  if (c.splash) {
    fx(g, 'splash', target, { radius: c.splash })
    // Troops inside a destroyed horse enter after this hit, outside its blast.
    g.ents.forEach((e) => {
      if (e.side !== src.side && (c.air || ground(e)) && between(e, target) <= c.splash + e.r * 0.36) hit(g, e, n)
    })
    return
  }
  const damage = hit(g, target, n)
  if (c.id === 38 && mobile(target)) heal(g, src, Math.round(damage * 0.35))
  if (!living(target)) return
  if (c.id === 29 && magic) interrupt(target, 2)
  if (!mobile(target)) return
  switch (c.id) {
    case 3:
      if (magic) {
        target.hex = 2
        interrupt(target, 0)
        fx(g, 'hex', target)
      }
      break
    case 4:
      target.slow = Math.max(1.56, target.slow)
      break
    case 19: {
      const distance = between(src, target) || 1
      target.x += ((target.x - src.x) * 1.12) / distance
      target.y += ((target.y - src.y) * 1.12) / distance
      interrupt(target, 0)
      bound(target)
      break
    }
    case 20:
      target.poison = 3
      break
    case 21:
      target.slow = Math.max(2, target.slow)
      if (magic) interrupt(target, 1.2)
      break
  }
}
function attack(g, src, target) {
  const c = src.c
  src.swings++
  const third = src.swings % 3 === 0
  let power = c.power
  if ((c.id === 8 || c.id === 34) && src.swings === 1) power *= 2
  if (c.id === 37 && third) power *= 1.5
  if (
    mobile(src) &&
    g.ents.some(
      (t) =>
        t !== src && t.c.id === 35 && t.side === src.side && living(t) && !t.delay && !t.hex && between(t, src) <= 3.5,
    )
  )
    power *= 1.25
  const magic = c.id === 3 ? src.skill <= 0 && mobile(target) : (c.id === 21 || c.id === 29) && third
  if (magic && c.id === 3) src.skill = 6
  src.attack = 0.25
  fx(g, 'strike', src, { to: target.key, tx: target.x, ty: target.y, volley: c.id === 0 && third })
  const targets = [target]
  if (c.multi) {
    const others = g.ents.filter((t) => t !== target && viable(src, t) && between(src, t) <= c.range + src.r + t.r)
    targets.push(...others.sort((a, b) => between(src, a) - between(src, b)).slice(0, c.multi - 1))
  }
  if (c.id === 0 && third) targets.push(target, target)
  targets.forEach((t, i) => {
    if (!c.shot) {
      impact(g, src, t, power, magic)
      return
    }
    const duration = clamp(between(src, t) / 13, 0.12, 0.52)
    g.missiles.push({ src, x: src.x, y: src.y, target: t, duration, travel: c.id === 0 ? -0.087 * i : 0, power, magic })
  })
}
function spellPulse(g, z, e) {
  const c = z.c
  if (c.friendly) {
    if (!mobile(e)) return
    if (c.id === 25) {
      heal(g, e, c.power)
      cleanse(e)
    }
    if (c.id === 26) protect(g, e, c.power)
    if (c.id === 43) {
      e.frenzy = c.power
      fx(g, 'frenzy', e)
    }
    return
  }
  const damage = spellDamage(c, e)
  hit(g, e, c.duration ? damage / (2 * c.duration) : damage)
  if (c.id === 10) interrupt(e, 1)
  if (c.id === 27) interrupt(e, atHome(e) ? 1 : 2.5)
  if (c.id === 41) interrupt(e, 0.6)
}
function spells(g, dt) {
  for (const z of g.zones) {
    z.wait -= dt
    if (z.wait > 0) continue
    const c = z.c
    if (!z.age) fx(g, 'spell', z)
    if (c.release) {
      summon(g, c.release, z)
      z.expired = true
      continue
    }
    z.age += dt
    const pulse = z.age >= z.beat && (!c.duration || z.beat < c.duration)
    if (pulse) z.beat += 0.5
    if (pulse || c.id === 11) {
      const affected = g.ents.filter(
        (e) =>
          living(e) &&
          (c.friendly ? e.side === z.side : e.side !== z.side && (c.air || ground(e))) &&
          between(e, z) <= c.radius + e.r * 0.28,
      )
      if (c.id === 41) {
        affected.sort((a, b) => between(a, z) - between(b, z))
        affected.length = Math.min(affected.length, 3)
        for (const [i, e] of affected.entries())
          fx(g, 'chain', e, { fromX: (affected[i - 1] || z).x, fromY: (affected[i - 1] || z).y })
      }
      for (const e of affected) {
        if (c.id === 11) {
          if (!mobile(e)) continue
          e.slow = Math.max(e.slow, 0.35)
          const d = between(e, z)
          if (d > 0.29) {
            const force = (dt * 1.84) / Math.max(d, 0.5)
            e.x += (z.x - e.x) * force
            e.y += (z.y - e.y) * force
            bound(e)
          }
        }
        if (pulse) spellPulse(g, z, e)
      }
    }
    if (!c.duration || z.age + 1e-8 >= c.duration) z.expired = true
  }
  g.zones = g.zones.filter((z) => !z.expired)
}

function viable(e, t) {
  return living(t) && t.side !== e.side && (!e.c.siege || !mobile(t)) && (e.c.air || ground(t))
}
const onBridge = (e) => Math.abs(e.y - MID) < BANK

// Use the same bridge entrances for sight and movement. A short straight line
// over open water is a valid shot, but is not a short walk for a swordsman.
function approach(e, t) {
  if (!ground(e)) return t
  const here = onBridge(e),
    there = onBridge(t)
  const dir = laneSign(t.y - e.y)
  if (there && !ground(t) && !here) return { x: t.x, y: MID - dir * (BANK + 0.04) }
  if (here && there) return t
  if (!here && !there && (e.y - MID) * (t.y - MID) > 0) return t
  const bridge = laneSign(there ? t.x : e.x) * BRIDGE
  if (!here && Math.abs(e.x - bridge) > 0.92) {
    const y = MID - dir * (BANK + 0.06)
    const rest = there ? Math.hypot(t.x - bridge, t.y - y) : 2 * BANK + Math.hypot(t.x - bridge, t.y - MID - dir * BANK)
    return { x: bridge, y, rest }
  }
  if (there || Math.abs(t.x - bridge) <= 1) return t
  const y = MID + dir * (BANK + 0.06)
  return { x: bridge, y, rest: Math.hypot(t.x - bridge, t.y - y) }
}
function choose(g, e) {
  const c = e.c
  if (mobile(e) && c.heal) {
    let friend = null
    for (const t of g.ents)
      if (
        t !== e &&
        mobile(t) &&
        e.side === t.side &&
        living(t) &&
        t.hp < t.max &&
        inRange(e, t) &&
        (!friend || t.hp / t.max < friend.hp / friend.max)
      )
        friend = t
    if (friend) return friend
  }
  // Once fighting, finish the duel even if another unit passes closer. Stuns,
  // knockback, leaving range and death all give the defender a chance to pull.
  if (e.target && viable(e, e.target) && inRange(e, e.target)) return e.target
  const walking = mobile(e)
  const sight = walking ? Math.max(c.siege ? 5.45 : 4.35, c.range + 0.85) : c.range
  let near = null,
    best = Infinity
  for (const t of g.ents) {
    if (!viable(e, t)) continue
    const gap = between(e, t) - e.r - t.r
    const chasing = walking && e.target === t && !atHome(t)
    const underFire = walking && mobile(t) && t.target === e && inRange(t, e)
    const reach = (underFire ? Math.max(sight, t.c.range) : sight) + (chasing ? 0.7 : 0)
    if (gap > reach) continue
    let distance = gap
    if (gap > c.range && ground(e)) {
      const waypoint = approach(e, t)
      if (waypoint !== t) distance = between(e, waypoint) + (waypoint.rest || 0) - e.r - t.r
      if (distance > reach) continue
    }
    // Hysteresis applies only during pursuit. A close blocker or a newly
    // placed building can still intercept the march before the first swing.
    const priority = distance - (chasing ? 0.74 : 0) - (underFire ? 0.36 : 0) + (walking && atHome(t) ? 0.55 : 0)
    if (priority < best) {
      near = t
      best = priority
    }
  }
  if (near || !walking) return near
  return aliveFort(g, -e.side, laneSign(e.x)) || aliveFort(g, -e.side, 0)
}
function bound(e) {
  e.x = clamp(e.x, -EDGE, EDGE)
  e.y = clamp(e.y, 0.51, LENGTH - 0.51)
  if (ground(e) && Math.abs(e.y - MID) < BANK) {
    const center = laneSign(e.x) * BRIDGE
    if (Math.abs(center - e.x) < 1.76) e.x = clamp(e.x, center - 1.01, center + 1.01)
    else e.y = MID + laneSign(e.y - MID) * BANK
  }
}
function advance(e, target, dt) {
  const { x: tx, y: ty } = approach(e, target)
  const d = Math.hypot(tx - e.x, ty - e.y) || 1
  const dist = Math.min(d, dt * e.c.speed * (e.slow > 0 ? 0.47 : 1) * (e.frenzy > 0 ? 1.32 : 1))
  e.x += ((tx - e.x) * dist) / d
  e.y += ((ty - e.y) * dist) / d
  e.yaw = Math.atan2(tx - e.x, ty - e.y)
  e.walk += dist
  e.moving = true
  bound(e)
}
function operate(g, e) {
  if (e.cd > 0) return
  const c = e.c
  if (c.id === 15) {
    for (const t of g.ents) if (mobile(t) && t.side === e.side && between(e, t) <= c.range) heal(g, t, c.heal)
  } else if (c.id === 31) {
    for (const t of g.ents)
      if (mobile(t) && t.side !== e.side && between(e, t) <= c.range) t.slow = Math.max(t.slow, 0.53)
  } else if (c.id === 44) {
    summon(g, [34], { x: e.x, y: e.y + e.side * 1.12, side: e.side })
  } else if (c.id === 47) {
    const p = g.sides[e.side]
    p.energy = Math.min(10, p.energy + 1)
    fx(g, 'energy', e)
  } else return
  e.cd = c.period
}
function unit(g, e, dt) {
  e.moving = false
  e.age += dt
  if (e.poison > 0) {
    hit(g, e, 37 * Math.min(dt, e.poison))
    e.poison = Math.max(0, e.poison - dt)
    if (!living(e)) return
  }
  for (const k of ['delay', 'cd', 'skill', 'slow', 'hex', 'stun', 'attack', 'flash', 'frenzy'])
    if (e[k] > 0) e[k] = Math.max(0, e[k] - dt)
  if (e.c.life && e.age >= e.c.life) {
    fall(g, e)
    return
  }
  if (e.delay || e.stun || e.hex) return
  if (e.c.type === 'building' && (e.c.heal || !e.c.power)) {
    operate(g, e)
    return
  }

  if (e.wind > 0) {
    e.wind -= dt
    if (e.wind <= 0) {
      if (living(e.locked) && between(e, e.locked) < e.c.range + e.r + e.locked.r + 1.16) attack(g, e, e.locked)
      else e.cd = 0
      e.locked = null
    }
    return
  }
  const target = (e.target = choose(g, e))
  if (!target) return
  if (!inRange(e, target)) {
    if (mobile(e)) advance(e, target, dt)
    return
  }
  e.yaw = Math.atan2(target.x - e.x, target.y - e.y)
  if (e.cd <= 0) {
    e.wind = e.c.id === 2 ? 0.39 : 0.15
    e.locked = target
    e.cd =
      e.c.period * (e.slow > 0 ? 1.4 : 1) * (e.frenzy > 0 ? 0.74 : 1) * (e.c.id === 16 && e.hp <= e.max * 0.5 ? 0.6 : 1)
  }
}
function collisions(g) {
  const actors = g.ents
  for (let i = 0; i < actors.length; i++)
    for (let j = 0; j < i; j++) {
      const a = actors[i],
        b = actors[j]
      if (ground(a) !== ground(b) || (!mobile(a) && !mobile(b))) continue
      const dx = a.x - b.x,
        dy = a.y - b.y,
        d = Math.hypot(dx, dy)
      const gap = (a.r + b.r) * (mobile(a) && mobile(b) ? 0.87 : 1.02) - d
      if (gap <= 0) continue
      const tx = d ? dx / d : i % 2 ? 1 : -1,
        ty = d ? dy / d : 0
      for (const [e, other, side] of [
        [a, b, 1],
        [b, a, -1],
      ]) {
        if (!mobile(e)) continue
        const k = gap * (mobile(other) ? 0.46 : 1)
        e.x += side * k * tx
        e.y += side * k * ty
        if (!mobile(other) && e.moving && other.side === e.side) {
          // Slide around a friendly foundation, including a building behind the bridge.
          const cross = ty * Math.sin(e.yaw) - tx * Math.cos(e.yaw)
          const glide = 0.035 * laneSign(cross)
          e.x += ty * glide
          e.y -= tx * glide
        }
        bound(e)
      }
    }
}

export function score(g, side) {
  const live = g.forts.filter((f) => f.side === side)
  return { health: live.reduce((n, f) => n + f.hp, 0), towers: live.filter((f) => f.hp > 0).length }
}
function finish(g) {
  const a = score(g, 1),
    b = score(g, -1)
  let winner, reason
  const p1 = aliveFort(g, 1, 0),
    p2 = aliveFort(g, -1, 0)
  if (!p1 || !p2) {
    winner = Number(!!p1) - Number(!!p2)
    reason = '王宫陷落'
  } else if (g.time + 1e-6 >= ROUND) {
    if (a.towers !== b.towers) {
      winner = Math.sign(a.towers - b.towers)
      reason = g.overtime ? '加时破塔' : '塔数领先'
    } else if (g.time + 1e-6 >= ROUND + EXTRA) {
      winner = Math.sign(Math.round(a.health) - Math.round(b.health))
      reason = '据点总生命'
    } else if (!g.overtime) {
      g.overtime = true
      fx(g, 'overtime', {})
    }
  }
  if (winner !== undefined) g.result = { winner, reason }
}
export function tick(g, ai = true) {
  if (g.result) return
  g.time += DT
  if (!g.double && g.time >= ROUND - 30) {
    g.double = true
    fx(g, 'double', {})
  }
  for (const p of Object.values(g.sides)) p.energy = Math.min(10, p.energy + DT / (g.double ? 0.83 : 1.64))
  if (ai) opponent(g)
  resolve(g, DT)
  finish(g)
}
function resolve(g, dt) {
  spells(g, dt)
  for (const shot of g.missiles) {
    shot.travel += dt
    if (shot.travel >= shot.duration) impact(g, shot.src, shot.target, shot.power, shot.magic)
  }
  g.missiles = g.missiles.filter((s) => s.travel < s.duration && s.target.hp > 0)
  for (const e of g.ents) if (living(e)) unit(g, e, dt)
  g.ents = g.ents.filter(living)
  collisions(g)
}

export function plan(g, side, skill, focus, rng) {
  const moves = rankedMoves(g, side, skill, focus, rng)
  const best = moves[0]
  if (!skill || !best || best.lethal || !g.ents.some((e) => approachThreat(side, e))) return best
  return weigh(g, side, moves, skill)
}

// Consider only deployed pieces and the acting side’s hand. On a contested
// board test a few legal moves and holding back, never the player's next move.
function forecast(g, side, move, skill) {
  const copies = new Map(g.ents.map((e) => [e, { ...e }]))
  const copy = (t) => copies.get(t) || (t && { ...t })
  for (const e of copies.values()) {
    e.target = copy(e.target)
    e.locked = copy(e.locked)
  }
  const p = g.sides[side]
  const trial = {
    time: g.time - DT,
    overtime: g.overtime,
    sequence: g.sequence,
    ents: [...copies.values()],
    forts: g.forts.map(copy),
    zones: g.zones.map((z) => ({ ...z })),
    missiles: g.missiles.map((s) => ({ ...s, src: copy(s.src), target: copy(s.target) })),
    sides: {
      [side]: { ...p, hand: p.hand.slice(), queue: p.queue.slice() },
      [-side]: { energy: 0 },
    },
    events: null,
  }
  if (move) deploy(trial, side, move.slot, move.x, move.y)
  // Three normal ticks per sample; no audio, effects, or decisions in the lookahead.
  for (let i = 0; i < levels[skill].horizon; i++) {
    trial.time += 3 * DT
    resolve(trial, 3 * DT)
    if (trial.time + 1e-6 >= ROUND || !aliveFort(trial, side, 0) || !aliveFort(trial, -side, 0)) {
      finish(trial)
      if (trial.result) break
    }
  }
  let score = trial.sides[side].energy * 0.83 + (trial.result?.winner || 0) * side * 100
  for (const e of trial.ents) {
    const sign = e.side === side ? 1 : -1
    if (atHome(e)) {
      score += sign * ((e.lane ? 6 : 60) + e.hp / 186)
      continue
    }
    const life = (e.hp + e.shield) / (e.max + (e.c.shield || 0))
    const presence = mobile(e) ? 1 : 0.68 * Math.min(1, (e.c.life - e.age) / 9)
    score += sign * (e.c.cost / e.c.count) * (0.34 + 0.66 * life) * presence
  }
  return score
}

function weigh(g, side, moves, skill) {
  const candidates = []
  const seen = new Set()
  for (const m of moves) {
    if (!seen.has(m.slot)) {
      candidates.push(m)
      seen.add(m.slot)
    }
  }
  for (const m of moves) {
    if (candidates.length >= levels[skill].choices) break
    if (!candidates.some((p) => p.slot === m.slot && between(m, p) < 2)) candidates.push(m)
  }
  const reserve = forecast(g, side, null, skill)
  let highest = -Infinity,
    pick
  for (const m of candidates) {
    const score = forecast(g, side, m, skill) - reserve + m.rank * 0.145
    if (score > highest) {
      highest = score
      pick = m
    }
  }
  return { ...pick, hold: highest <= 0.65 && g.sides[side].energy <= 9.3 }
}

function opponent(g) {
  g.think -= DT
  if (g.think > 0) return
  const { level, rand: random } = g
  const config = levels[level]
  if (g.focusUntil < g.time) {
    g.focusUntil = g.time + 8 + random() * 8
    g.focus = random() < 0.5 ? 1 : -1
  }
  const p = g.sides[-1]
  const urgent = level > 0 && g.ents.some((e) => approachThreat(-1, e))
  const wait = config.delay + random() * config.jitter
  const pushing = level > 0 && g.ents.find((e) => e.side === -1 && mobile(e) && e.hp > 245)
  if (pushing && !urgent) g.focus = laneSign(pushing.x)
  g.think = level === 0 ? 0.42 + random() * 0.18 : 0.32 + random() * 0.2
  const reserve = urgent ? 2 : pushing ? 3.1 : config.reserve
  if (p.energy < reserve && (!level || (!canFinish(g, -1) && g.time < ROUND + EXTRA - 4))) return
  const play = plan(g, -1, level, g.focus, random)
  if (play && !play.hold && deploy(g, -1, play.slot, play.x, play.y)) g.think = wait
}
