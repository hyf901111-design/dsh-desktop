import { cards, factions } from './cards.js'

export const seededRandom = (seed) => () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296

const units = cards.filter((c) => c.type === 'unit' && !factions.some((f) => f.id === c.id))
const spells = cards.filter((c) => c.type === 'spell')
const buildings = cards.filter((c) => c.type === 'building')
const vanguard = (c) => c.type === 'unit' && c.hp >= 720 && c.range < 3
const cover = (c) => c.type === 'unit' && c.air && !c.heal && c.range > 3
const raid = (c) => c.siege || [16, 22, 23, 32, 34, 35, 36, 38].includes(c.id)
const quick = (c) => c.type === 'unit' && c.cost <= 3 && !c.heal && !c.siege

// Pick roles before cards. The three captains favour escorts, disruption and
// counter-pushes respectively, without ever inspecting the player's loadout.
export function rivalDeck(level, seed, previous = []) {
  const captain = factions[level]
  const random = seededRandom(seed ^ 0x9e3779b9)
  const choose = (pool) => pool[Math.floor(random() * pool.length)]
  const draft = () => {
    const team = [cards[captain.id]]
    function take(pool) {
      const eligible = pool.filter(
        (c) =>
          !team.includes(c) &&
          !(c.cost >= 6 && team.some((t) => t.cost >= 6)) &&
          !(c.cost >= 5 && team.filter((t) => t.cost >= 5).length >= 3) &&
          !((c.heal || c.id === 25) && team.some((t) => t.heal || t.id === 25)),
      )
      const preferred = eligible.filter((c) => captain.favours.includes(c.id))
      team.push(choose(preferred.length && random() < [0.46, 0.5, 0.62][level] ? preferred : eligible))
    }
    if (!team.some(vanguard)) take(units.filter(vanguard))
    if (!team.some(cover)) take(units.filter(cover))
    take(units.filter(quick))
    if (!team.some(raid)) take(units.filter(raid))
    while (team.length < 5) take(units)
    take(spells.filter((c) => !c.friendly && !c.release && (c.air || team.filter(cover).length >= 2)))
    take(buildings)
    const flex = random() < 0.5 ? units : spells
    take(team.filter((c) => c.cost <= 3).length < 2 ? flex.filter((c) => c.cost <= 3) : flex)
    return team
  }

  let team = draft()
  for (let attempt = 0; attempt < 48; attempt++) {
    const cost = team.reduce((n, c) => n + c.cost, 0)
    if (cost >= 26 && cost <= 34 && team.filter((c) => previous.includes(c.id)).length <= 4) break
    team = draft()
  }
  // Guarantee a playable first hand, including when the captain costs more
  // than the initial six energy. Vary both the fourth slot and cycle order.
  const hand = [choose(team.filter(vanguard)), choose(team.filter(cover))]
  const cheap = team.filter((c) => quick(c) && !hand.includes(c))
  if (cheap.length) hand.push(choose(cheap))
  const queue = team.filter((c) => !hand.includes(c))
  const draw = (pool) => pool.splice(Math.floor(random() * pool.length), 1)[0].id
  while (hand.length < 4) hand.push(queue.splice(Math.floor(random() * queue.length), 1)[0])
  return Array.from({ length: 8 }, (_, i) => draw(i < 4 ? hand : queue))
}

// Scouting and editing do not reroll. Only starting a match consumes this
// difficulty's preview. No rival cards are written to the player's collection.
export function rivals() {
  const pending = [],
    last = []
  function scout(level) {
    if (!pending[level]) {
      const seed = Date.now() >>> 0
      pending[level] = { seed, deck: rivalDeck(level, seed, last[level]) }
    }
    return pending[level]
  }
  return {
    scout,
    draw(level) {
      const match = scout(level)
      last[level] = match.deck
      pending[level] = null
      return match
    },
  }
}
