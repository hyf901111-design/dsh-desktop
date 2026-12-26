// Stable ids shared by the 3D scene, the admin floor plan and the directory.
// Meeting capacity is smaller than the number of physical desks.
export const layoutId = 'efund-v1'
export const deskIds = [...Array.from({ length: 33 }, (_, i) => 'd' + i), 'director']
export const automaticDesks = [7, 1, 8, 0, 13, 10, 21, 4, 23, 15, 5, 28, 30, 18, 26, 12, 32].map(i => 'd' + i)
export const floorCapacity = automaticDesks.length
export const maxFloor = 100
export function deskLabel(id) {
  if (id === 'director') return '独立'
  const index = deskIds.indexOf(id)
  return 'ABCD'[Math.floor(index / 10)] + String(1 + index % 10).padStart(2, '0')
}

const names = new Set(['易方达', '易方达基金', '易方达基金管理有限公司', '易方达基金管理股份有限公司',
  '易方达组织', 'efund', 'efundmanagement'])
export function efundOrganization(organizations) {
  const matches = organizations.filter(org => /^[a-zA-Z0-9_-]{1,128}$/.test(org.id) &&
    typeof org.name === 'string' && names.has(org.name.normalize('NFKC').toLowerCase().replace(/\s+/g, '')))
  const exact = matches.filter(org => org.name === '易方达')
  return exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null
}

export function emptyArea(id, name) {
  return { id, name, layout: layoutId, mode: 'selected', members: [], seats: [] }
}

// A removed and re-added user has a different membershipId. Neither an old
// invitation to appear nor a fixed desk should follow them into the new one.
export function arrange(area, members) {
  const allowed = new Set(area.members)
  const people = members.filter(m => m.available && (area.mode === 'all' || allowed.has(m.membershipId)))
  const pins = new Map(area.seats.map(s => [s.memberId, s]))
  const counts = new Map(), occupied = new Set(), result = []
  function seat(person, floor, deskId, fixed) {
    counts.set(floor, (counts.get(floor) ?? 0) + 1)
    occupied.add(floor + '/' + deskId)
    result.push({ memberId: person.membershipId, userId: person.id, floor, deskId, fixed })
  }
  for (const person of people) {
    const pin = pins.get(person.membershipId)
    if (pin) seat(person, pin.floor, pin.deskId, true)
  }
  // Moving one person to an empty chair should not shift all subsequent
  // occupants. Preserve each automatic seat unless a pin displaced it.
  const displaced = []
  people.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  for (const [i, person] of people.entries()) {
    if (pins.has(person.membershipId)) continue
    const floor = Math.floor(i / floorCapacity) + 1
    const id = automaticDesks[i % floorCapacity]
    if (occupied.has(floor + '/' + id) || counts.get(floor) >= floorCapacity) displaced.push(person)
    else seat(person, floor, id, false)
  }
  let floor = 1
  for (const person of displaced) {
    while (counts.get(floor) >= floorCapacity) floor++
    seat(person, floor, automaticDesks.find(id => !occupied.has(floor + '/' + id)), false)
  }
  return result
}
