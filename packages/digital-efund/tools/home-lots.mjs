// The first lots surround the garden. The same numbers are used on the
// administration plan and in the 3D district. Never compact after a move.
export const districtSize = 120
export const districtOf = lot => Math.floor((lot - 1) / districtSize)
export const districtCount = homes => homes.reduce((n, h) => Math.max(n, districtOf(h.lot) + 1), 1)
export const address = lot => String(lot).padStart(3, '0')

export const addressRange = page => address(page * districtSize + 1) + '–' + address((page + 1) * districtSize) + ' 号'
