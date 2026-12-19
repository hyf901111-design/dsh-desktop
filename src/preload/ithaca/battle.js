import { cards, defaultDeck, factions, isDeck } from './cards.js'
import { rivalDeck, seededRandom } from './rivals.js'

export const WIDTH = 18.8,
  LENGTH = 26,
  MID = 13,
  BRIDGE = 4.45,
  BANK = 1.98,
  EDGE = 7.04
export const ROUND = 120,
  EXTRA = 30,
  DT = 1 / 30
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const laneSign = (x) => (x < 0 ? -1 : 1)
export const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const homeY = (side, y) => (side === 1 ? y : LENGTH - y)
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
export const atHome = (e) => e.c.type === 'fort'
const ground = (e) => !e.c.flying
const mobile = (e) => e.c.type === 'unit'
const living = (e) => e.hp > 0
export const aliveFort = (g, side, lane) => g.forts.find((f) => f.side === side && f.lane === lane && living(f))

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
    think: [3.75, 2.8, 2.2][level],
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
export function limit(g, side, x) {
  return aliveFort(g, -side, laneSign(x)) ? MID - BANK - 0.15 : MID + BANK + 2.65
}
export function refusal(g, side, slot, x, y) {
  if (g.result || !Number.isInteger(slot) || slot < 0 || slot >= 4 || !Number.isFinite(x + y)) return '无法部署'
  const player = g.sides[side],
    c = cards[player.hand[slot]]
  if (player.energy < c.cost) return '神力不足'
  if (Math.abs(x) > EDGE || y < 0 || y > LENGTH) return '请放在战场内'
  if (c.type === 'spell')
    return c.release && (Math.abs(y - MID) < BANK + 0.09 || Math.min(y, LENGTH - y) < 0.6) ? '请在陆地上召唤' : ''
  if (homeY(side, y) > limit(g, side, x)) return '只能部署在己方领地'
  if (Math.abs(y - MID) < BANK + 0.09 || homeY(side, y) < 0.6) return '请放在陆地上'
  if (g.ents.some((e) => !mobile(e) && living(e) && between(e, { x, y }) < e.r + c.r + 0.1)) return '与建筑重叠'
  return ''
}
function fx(g, type, e, params = {}) {
  g.events.push({ type, x: e.x, y: e.y, side: e.side, id: e.c?.id, key: e.key, ...params })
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
  const fort = atHome(e)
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
  let power = c.duration ? c.power / (2 * c.duration) : c.power
  if (fort) power = c.duration ? power * 0.25 : Math.round(power * 0.25)
  if (c.id === 24 && !mobile(e)) power = fort ? 147 : 441
  hit(g, e, power)
  if (c.id === 10) interrupt(e, 1)
  if (c.id === 27) interrupt(e, fort ? 1 : 2.5)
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
const inRange = (e, t) => between(e, t) <= e.c.range + e.r + t.r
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
  spells(g, DT)
  for (const shot of g.missiles) {
    shot.travel += DT
    if (shot.travel >= shot.duration) impact(g, shot.src, shot.target, shot.power, shot.magic)
  }
  g.missiles = g.missiles.filter((s) => s.travel < s.duration && s.target.hp > 0)
  for (const e of g.ents) if (living(e)) unit(g, e, DT)
  g.ents = g.ents.filter(living)
  collisions(g)
  finish(g)
}

function spellPlan(c, side, allies, enemies, full, propose) {
  if (c.friendly) {
    const troops = allies.filter(mobile)
    for (const target of troops) {
      const value = troops.reduce((sum, e) => {
        if (between(target, e) > c.radius) return sum
        if (c.id === 25) return sum + Math.min(c.power, e.max - e.hp) / c.power
        if (c.id === 26) return sum + Math.max(0, c.power - e.shield) / c.power
        return sum + (e.frenzy <= 0 && enemies.some((t) => between(t, e) <= e.c.range + 3) ? 1 : 0)
      }, 0)
      if (value >= 0.7) propose(target.x, homeY(side, target.y), Math.min(9, value * 3.6))
    }
    return
  }
  if (c.release) {
    // Send reinforcements beside a threatened tower, not into its footprint.
    for (const fort of enemies.filter(atHome)) {
      const pushed = allies.some((e) => mobile(e) && between(e, fort) < 6)
      if (pushed || full || fort.hp < fort.max * 0.45)
        propose(fort.x, homeY(side, fort.y) - fort.r - 0.65, 2 + (pushed ? 4 : 0) + (1 - fort.hp / fort.max) * 3)
    }
    return
  }
  const targets = enemies.filter((e) => (c.air || ground(e)) && (c.id !== 11 || mobile(e)))
  for (const target of targets) {
    const y = homeY(side, target.y)
    const value = targets.reduce((sum, e) => {
      if (between(target, e) > c.radius) return sum
      if (atHome(e)) return sum + (e.hp <= (c.id === 24 ? 147 : Math.round(c.power * 0.25)) ? 12 : 0.62)
      if (!mobile(e)) return sum + (c.id === 24 ? 3 : 1.22)
      return sum + (e.hp <= c.power ? 1.95 : 1.31)
    }, 0)
    if (value > 1.75 || (full && value > 0.51))
      propose(target.x, y - (mobile(target) && y > 1 && c.id !== 11 ? 0.5 : 0), value * 2.5 + (y < MID ? 1.1 : 0))
  }
}

// The AI knows the board and its own hand only. It uses the exact same energy,
// territory and cooldown rules as a human player.
export function plan(g, side, skill, focus, rng) {
  const p = g.sides[side]
  const enemies = g.ents.filter((e) => e.side !== side),
    allies = g.ents.filter((e) => e.side === side)
  const threats = enemies.filter((e) => mobile(e) && homeY(side, e.y) < MID + 1.9)
  const attacks = []
  for (const slot of [0, 1, 2, 3]) {
    const c = cards[p.hand[slot]]
    if (c.cost > p.energy) continue
    const propose = (x, y, weight) => {
      const grounded = homeY(side, y)
      if (!refusal(g, side, slot, x, grounded))
        attacks.push({ slot, x, y: grounded, rank: weight + rng() * (4.6 - skill * 1.84) })
    }
    if (c.type === 'spell') {
      spellPlan(c, side, allies, enemies, p.energy > 9.35, propose)
      continue
    }
    for (const sign of [focus, -focus]) {
      const x = sign * BRIDGE
      const attack = threats.filter((e) => laneSign(e.x) === sign)
      const escort = allies.some((e) => mobile(e) && laneSign(e.x) === sign && e.hp > 530)
      const flying = attack.some((t) => t.c.flying)
      const siege = attack.some((t) => t.c.siege)
      const exposed = aliveFort(g, -side, sign)
      let weight = sign === focus ? 0.74 : 0
      if (skill > 0 && exposed) weight += (1 - exposed.hp / exposed.max) * 2
      if (skill > 0 && !exposed && mobileCard(c)) weight += 1.22
      if (c.type === 'building') {
        if (allies.some((e) => e.c.id === c.id)) continue
        if (c.id === 15 && !attack.length && !escort) continue
        if ((c.id === 31 || c.id === 46) && !attack.length) continue
        if (c.id === 44 || c.id === 47) {
          if (!attack.length) propose(x * 0.82, 2.47, weight + 1.6)
          continue
        }
        if (c.id === 13 && !attack.length && p.energy < 8) continue
        const artillery = c.range >= 8
        propose(
          x * 0.78,
          artillery ? 10.79 : 9.2,
          weight + (siege ? 5 : 0) + (flying && c.air ? 3 : 0) + (artillery ? 2.3 : 0),
        )
        continue
      }
      if (attack.length && !c.siege) {
        weight += 3.52
        if (skill > 0 && flying) weight += c.air ? 3 : -6
        if (siege && c.id === 5) weight += 4
        if (skill > 0 && c.splash && attack.length > 1) weight += 3
        if (c.id === 3 && attack.some((t) => t.hp > 820)) weight += 2.4
      } else if (!attack.length) {
        weight += c.siege ? 3.3 : c.hp > 750 ? 2.7 : 1
        if (c.range > 2 && escort) weight += 3
        if (c.heal && !escort) weight -= 3
      }
      if (c.id === 33) {
        const ally = allies.find((e) => mobile(e) && laneSign(e.x) === sign && e.shield < 161 && homeY(side, e.y) < MID)
        if (ally) propose(ally.x, clamp(homeY(side, ally.y) - 1.2, 1, 10.6), weight + 2.5)
      }
      if (c.id === factions[g.level].id && p.plays === 0) weight += 4
      if (skill === 2 && !attack.length && escort && (c.count > 1 || c.escort || c.air)) weight += 1.65
      const frontline = attack.length ? Math.min(...attack.map((e) => homeY(side, e.y))) : MID
      const y =
        attack.length && !c.siege
          ? clamp(frontline - (c.range > 2 ? 3.3 : 0.9), 2.7, 10.6)
          : c.hp >= 900 && p.energy < 8
            ? 3.42
            : 10.82
      const jitter = sign * (rng() - 0.5)
      propose(x + jitter, y, weight)
      propose(x * 0.59, y - 0.44, weight - 1.46)
      propose(x + jitter, 8.47, weight - 1.77)
    }
  }
  return attacks.sort((a, b) => b.rank - a.rank)[0]
}
function mobileCard(c) {
  return c.type === 'unit'
}
function opponent(g) {
  g.think -= DT
  if (g.think > 0) return
  const level = g.level,
    random = g.rand
  if (g.focusUntil < g.time) {
    g.focusUntil = g.time + 8 + random() * 8
    g.focus = random() < 0.5 ? 1 : -1
  }
  const p = g.sides[-1]
  const urgent = g.ents.some((e) => e.side === 1 && e.y > MID && mobile(e))
  const wait = [6.72, 1.77, 0.68][level] + random() * [2.64, 1.58, 0.56][level]
  const pushing = level > 0 && g.ents.find((e) => e.side === -1 && mobile(e) && e.hp > 530)
  if (pushing && !urgent) g.focus = laneSign(pushing.x)
  const reserve = urgent && level > 0 ? 2 : level === 0 ? 5.6 : level === 1 ? 4.7 : 4.1
  g.think = 0.42 + random() * 0.18
  if (p.energy < reserve) return
  const play = plan(g, -1, level, g.focus, random)
  if (play && deploy(g, -1, play.slot, play.x, play.y)) g.think = wait
}
