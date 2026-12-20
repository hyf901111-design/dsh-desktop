import { cards, isDeck } from './cards.js'

// Only earned cards are stored. Unopened chests follow from experience and
// collection size, so closing a window mid-animation cannot spend a chest.
export const STARTERS = 16
export const DRAW_COUNT = 2
export const MAX_LEVEL = 1 + Math.ceil((cards.length - STARTERS) / DRAW_COUNT)
const threshold = (level) => 100 + Math.floor((level - 1) / 2) * 10
const marks = [0]
for (let i = 1; i < MAX_LEVEL; i++) marks.push(marks[i - 1] + threshold(i))
const maxXP = marks[MAX_LEVEL - 1]

export function rank({ xp, earned }) {
  let level = 1
  while (level < MAX_LEVEL && xp >= marks[level]) level++
  const complete = level === MAX_LEVEL
  return {
    level,
    complete,
    into: xp - marks[level - 1],
    need: complete ? 0 : threshold(level),
    owned: STARTERS + earned.length,
    pending: level - 1 - Math.ceil(earned.length / DRAW_COUNT),
  }
}

export function collection(raw) {
  const xp = Number.isSafeInteger(raw?.xp) ? Math.min(maxXP, Math.max(0, raw.xp)) : 0
  const progress = { xp, earned: [] }
  const room = rank(progress).pending * DRAW_COUNT
  if (room && Array.isArray(raw?.earned)) {
    const ids = new Set()
    for (const id of raw.earned) {
      if (Number.isInteger(id) && id >= STARTERS && id < cards.length) ids.add(id)
      if (ids.size === room) break
    }
    progress.earned = Array.from(ids)
    if (ids.size + STARTERS !== cards.length) progress.earned.length -= ids.size % DRAW_COUNT
  }
  return progress
}

export const owned = (p, id) =>
  Number.isInteger(id) && id >= 0 && id < cards.length && (id < STARTERS || p.earned.includes(id))
export const usableDeck = (p, deck) => isDeck(deck) && deck.every((id) => owned(p, id))

export function settle(progress, game) {
  if (!game.result) return { progress, gained: 0, levels: 0 }
  const { winner } = game.result
  const participation = game.sides[1].plays >= 2
  const xp = winner === 1 ? [110, 135, 160][game.level] : participation ? (winner === 0 ? 65 : 35) + game.level * 5 : 0
  const next = { ...progress, xp: Math.min(maxXP, progress.xp + xp) }
  return { progress: next, gained: next.xp - progress.xp, levels: rank(next).level - rank(progress).level }
}

export function openChest(progress, rng = Math.random) {
  if (rank(progress).pending <= 0) return null
  const pool = cards.map((c) => c.id).filter((id) => !owned(progress, id))
  const drawn = []
  while (drawn.length < DRAW_COUNT && pool.length) {
    const index = Math.floor(rng() * pool.length)
    drawn.push(...pool.splice(index, 1))
  }
  if (!drawn.length) return null
  return { progress: { ...progress, earned: progress.earned.concat(drawn) }, drawn }
}
