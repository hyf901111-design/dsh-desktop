// The first lots surround the garden. The same numbers are used on the
// administration plan and in the 3D district. Never compact after a move.
export const districtSize = 120
export const districtOf = lot => Math.floor((lot - 1) / districtSize)
export const districtCount = homes => homes.reduce((n, h) => Math.max(n, districtOf(h.lot) + 1), 1)
export const address = lot => String(lot).padStart(3, '0')

export const addressRange = page => address(page * districtSize + 1) + '–' + address((page + 1) * districtSize) + ' 号'

export function assignLots(members, previous) {
  const allowed = new Set(members)
  const lots = new Map()
  const taken = new Set()
  for (const [key,lot] of previous) {
    if (!allowed.has(key) || lots.has(key) || !Number.isSafeInteger(lot) || lot <= 0 || taken.has(lot)) continue
    lots.set(key,lot)
    taken.add(lot)
  }
  let next = 1
  for (const key of members) {
    if (lots.has(key)) continue
    while (taken.has(next)) next++
    lots.set(key,next++)
  }
  return lots
}
