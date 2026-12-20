import { cards } from './cards.js'
import {
  ROUND,
  EXTRA,
  MID,
  EDGE,
  BRIDGE,
  clamp,
  ground,
  atHome,
  inRange,
  homeY,
  mobile,
  laneSign,
  between,
  refusal,
  spellDamage,
} from './rules.js'

// Delay is the minimum time between plays. The horizon counts 100 ms
// combat samples, and choices caps the number of deployments evaluated.
export const levels = [
  { opening: 3.75, delay: 6.72, jitter: 2.64, reserve: 5.6, noise: 4.6, horizon: 0, choices: 0 },
  { opening: 2.6, delay: 0.86, jitter: 0.51, reserve: 7.4, noise: 1.73, horizon: 38, choices: 4 },
  { opening: 1.8, delay: 0.6, jitter: 0.35, reserve: 7.65, noise: 0.92, horizon: 42, choices: 5 },
]

export const approachThreat = (side, e) =>
  e.side !== side &&
  ((mobile(e) && homeY(side, e.y) < MID + 2.2) ||
    (e.c.type === 'building' && e.c.range >= 8 && homeY(side, e.y) < MID + 3.2))

// A tie at the bell goes to extra time. When a tower is down, the
// trailing side needs its damage to land before the regular round ends.
function timeLeft(g) {
  if (g.time <= ROUND && g.time > ROUND - 5 && g.forts.some((e) => e.hp <= 0)) {
    const lead = g.forts.reduce((n, e) => (e.hp > 0 ? n + e.side : n), 0)
    if (lead) return ROUND - g.time
  }
  return ROUND + EXTRA - g.time
}
function timelyDamage(c, e, seconds) {
  if (seconds < c.delay) return 0
  const damage = spellDamage(c, e)
  if (!c.duration) return damage
  const pulses = 1 + Math.floor((seconds - c.delay) * 2)
  return damage * Math.min(1, pulses / (2 * c.duration))
}
export function canFinish(g, side) {
  const p = g.sides[side],
    remaining = timeLeft(g)
  return p.hand.some((id) => {
    const c = cards[id]
    return (
      c.type === 'spell' &&
      c.cost <= p.energy &&
      g.forts.some((e) => e.side !== side && e.hp > 0 && timelyDamage(c, e, remaining) >= e.hp + e.shield)
    )
  })
}

// Anticipate normal travel during the cast delay. The same collision radii
// and damage rules as spells() apply, including shields and per-body cost.
function strikePlan(c, side, allies, targets, propose, remaining) {
  if (remaining < c.delay) return
  const lead = (e) => {
    const dist = e.moving && !e.locked ? c.delay * e.c.speed * (e.slow ? 0.47 : 1) : 0
    return { x: clamp(e.x + dist * Math.sin(e.yaw), -EDGE, EDGE), y: e.y + dist * Math.cos(e.yaw), e }
  }
  const predicted = targets.map(lead)
  const reach = (e) => c.radius + e.r * 0.28
  for (const aim of predicted) {
    const hits = predicted.filter((t) => between(t, aim) <= reach(t.e))
    if (c.id === 41 && hits.length > 3) {
      hits.sort((a, b) => between(a, aim) - between(b, aim))
      hits.length = 3
    }
    let payoff = 0,
      lethal = false
    for (const { e } of hits) {
      const hp = e.hp + e.shield
      const damage = timelyDamage(c, e, remaining)
      if (atHome(e)) {
        if (hp <= damage) {
          lethal = true
          payoff += e.lane ? 15 : 40
        } else payoff += remaining < 4 ? damage / 18 : 0.45
        continue
      }
      const value = e.c.cost / e.c.count
      payoff += (value * Math.min(hp, damage)) / (e.max + (e.c.shield || 0))
      if (hp <= damage) payoff += 0.54
      if (c.id === 27 || c.id === 11) {
        if (allies.some((ally) => inRange(ally, e) && ally.c.power)) payoff += 0.95
      }
    }
    if (payoff >= c.cost * 0.8) propose(aim.x, homeY(side, aim.y), payoff * 2.75 - c.cost * 0.45, lethal)
  }
}

function formation(side, sign, allies, enemies) {
  const here = (e) => laneSign(e.x) === sign
  const depth = (e) => homeY(side, e.y)
  const troops = allies.filter((e) => here(e) && mobile(e))
  const incoming = enemies.filter((e) => here(e) && approachThreat(side, e))
  const front = incoming.sort((a, b) => depth(a) - depth(b))[0]
  const defended =
    front && allies.some((e) => !atHome(e) && e.c.power && inRange(e, front) && (e.c.air || ground(front)))
  const screen = troops.find((e) => e.hp + e.shield > 485 && e.c.range < 3)
  const backup = troops.find((e) => e.c.range > 3 && !e.hex && depth(e) < MID + 3)
  const fort = enemies.find((e) => atHome(e) && e.lane === sign)
  return { sign, troops, incoming, front, defended, screen, backup, fort }
}

// Match visible threats with counters, then build the next wave around
// survivors. Leave room behind the melee line for the archer's first shot.
function manoeuvre(allies, side, c, lane, propose, focus, skill) {
  const { sign, incoming, front, screen, backup, defended, fort, troops } = lane
  const x = sign * BRIDGE
  const y = (e) => homeY(side, e.y)
  const ranged = c.range > 2.8
  const swarm = c.count > 1 || c.escort
  const strong = c.hp + (c.shield || 0) > 710
  let weight = (sign === focus ? 0.93 : 0) + (fort ? (1 - fort.hp / fort.max) * 2.45 : 1.72)
  const flying = incoming.some((e) => e.c.flying)
  const siege = incoming.some((e) => e.c.siege)
  if (c.type === 'building') {
    if (allies.some((e) => e.c.id === c.id)) return
    if (c.id === 44 || c.id === 47) {
      if (!front) propose(x * 0.82, 2.47, weight + 2.89)
      return
    }
    if (c.range >= 8 && fort) propose(x, 10.79, weight + (front ? 2 : screen ? 6 : 4.9))
    if (c.id === 15) {
      if (screen && y(screen) < MID) propose(x * 0.62, 8.9, weight + 2.83)
      return
    }
    if (!front) return
    const damage = c.power && (!flying || c.air)
    const rate = 2 + (siege ? 6 : 0) + (damage ? 3.35 : 0) + (c.splash && incoming.length > 1 ? 3 : 0)
    if (siege || damage || c.id === 31) {
      propose(x * 0.33, 9.18, rate)
      propose(x * 0.74, 9.56, rate - 1)
    }
    return
  }
  if (!skill) {
    // The opening opponent marches in one line and can be drawn off course.
    if (c.siege) weight += 3.3
    else if (front) weight += 3.5
    else if (strong || (ranged && screen)) weight += 2.7
    const start = front && !c.siege ? clamp(y(front) - (ranged ? 3.3 : 0.9), 2.7, 10.6) : 10.8
    propose(x, start, weight)
    propose(x * 0.6, start - 0.43, weight - 1.46)
    return
  }
  if (front && !c.siege) {
    if (!c.air && incoming.every((e) => e.c.flying)) return
    const outnumbered = incoming.length > 1
    const press = y(front) < 10.8 || siege
    weight = 5 + (press ? 2 : 0) + (outnumbered ? 1.8 : 0) - (defended && !outnumbered && !siege ? 3.8 : 0)
    if (flying && c.air) weight += 3
    if (outnumbered && (c.splash || c.multi)) weight += 4
    if (swarm) weight += incoming.some((e) => e.c.splash || e.c.multi) ? -3 : 1.65
    if (c.id === 3 && front.hp > 735) weight += 3.1
    if (c.flying && !incoming.some((e) => e.c.air)) weight += 3.1
    if (c.heal && !screen) weight -= 4
    if (ranged) weight += screen || siege || defended ? 2.3 : 0.15
    if (strong && backup) weight += 1.95
    if (skill === 2 && incoming.length === 1 && front.hp < 245 && !press) weight -= 2.5
    const depth = clamp(y(front) - (ranged ? c.range - 0.56 : siege ? 0.18 : 1.75), 3.6, 10.69)
    propose(ranged ? x * 0.54 : front.x, depth, weight)
    propose(x * 0.6, 8.85, weight - 0.49)
    propose(x * 1.42, depth, weight - 0.68)
  } else {
    if (c.heal && !screen) return
    if (screen) weight += ranged ? 5.1 : swarm ? 2.7 : 0.6
    else if (backup) weight += strong || c.siege ? 4.35 : swarm ? 2.7 : 1.1
    else weight += strong ? 3.5 : c.siege ? 2.98 : ranged ? 1.6 : 0.88
    if (c.id === 0 && screen) weight += 1.35
    if (c.id === 33) {
      const friend = troops.find((e) => e.shield < 161 && y(e) < MID)
      if (friend) propose(friend.x, clamp(y(friend) - 1.2, 1, 10.6), weight + 1.55)
    }
    if (!fort && skill === 2 && !front && troops.some((e) => y(e) > MID + 1.5)) propose(x, 16.32, weight + 1.8)
    const follow = screen && ranged ? clamp(y(screen) - 2.4, 3.5, 10.78) : 10.78
    propose(x, follow, weight)
    propose(x * 0.72, 9.3, weight - 0.76)
  }
}

function spellPlan(c, side, allies, enemies, full, propose, skill, remaining) {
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
  if (skill) return strikePlan(c, side, allies, targets, propose, remaining)
  for (const target of targets) {
    const y = homeY(side, target.y)
    const value = targets.reduce((sum, e) => {
      if (between(target, e) > c.radius) return sum
      if (atHome(e)) return sum + (e.hp <= spellDamage(c, e) ? 12 : 0.62)
      if (!mobile(e)) return sum + (c.id === 24 ? 3 : 1.22)
      return sum + (e.hp <= c.power ? 1.95 : 1.31)
    }, 0)
    if (value > 1.75 || (full && value > 0.51))
      propose(target.x, y - (mobile(target) && y > 1 && c.id !== 11 ? 0.5 : 0), value * 2.5 + (y < MID ? 1.1 : 0))
  }
}

// Propose a deployment using only visible pieces and our own four cards.
// Every candidate, including a deployment past a fallen tower, must be legal.
export function rankedMoves(g, side, skill, focus, rng) {
  const p = g.sides[side]
  const enemies = g.ents.filter((e) => e.side !== side),
    allies = g.ents.filter((e) => e.side === side)
  const lanes = [focus, -focus].map((sign) => formation(side, sign, allies, enemies))
  const actions = []
  for (const [slot, id] of p.hand.entries()) {
    const c = cards[id]
    if (c.cost > p.energy) continue
    const propose = (x, depth, weight, lethal = false) => {
      const y = homeY(side, depth)
      if (!refusal(g, side, slot, x, y))
        actions.push({ slot, x, y, lethal, rank: weight + rng() * levels[skill].noise })
    }
    if (c.type === 'spell') spellPlan(c, side, allies, enemies, p.energy > 9.35, propose, skill, timeLeft(g))
    else for (const lane of lanes) manoeuvre(allies, side, c, lane, propose, focus, skill)
  }
  return actions.sort((a, b) => Number(b.lethal) - Number(a.lethal) || b.rank - a.rank)
}
