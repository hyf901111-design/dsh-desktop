import { cards } from './cards.js'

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
export const laneSign = (x) => (x < 0 ? -1 : 1)
export const between = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const homeY = (side, y) => (side === 1 ? y : LENGTH - y)
export const atHome = (e) => e.c.type === 'fort'
export const ground = (e) => !e.c.flying
export const mobile = (e) => e.c.type === 'unit'
export const living = (e) => e.hp > 0
export const aliveFort = (g, side, lane) => g.forts.find((f) => f.side === side && f.lane === lane && living(f))

export const inRange = (e, t) => between(e, t) <= e.c.range + e.r + t.r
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

// Total damage before a multi-pulse spell is split into half-second ticks.
export function spellDamage(c, e) {
  if (c.friendly || c.release || (c.id === 11 && !mobile(e)) || (!c.air && !ground(e))) return 0
  if (c.id === 24 && !mobile(e)) return atHome(e) ? 147 : 441
  if (!atHome(e)) return c.power
  return c.duration ? c.power * 0.25 : Math.round(c.power * 0.25)
}
