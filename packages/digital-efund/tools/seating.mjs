// Stable ids shared by the 3D scene, the admin floor plan and the directory.
// Meeting capacity is smaller than the number of physical desks.
export const layoutId = 'efund-v1'
// Physical order from the aisle to the windows. The extra column beside
// the pillar is appended in storage, so saved assignments keep their IDs.
export const officeRows = [
  ['d0',  'd1',  'd33', 'd2',  'd3',  'd4'],
  ['d5',  'd6',  'd34', 'd7',  'd8',  'd9'],
  ['d10', 'd11', 'd35', 'd12', 'd13', 'd14'],
  ['d15', 'd16', 'd36', 'd17', 'd18', 'd19'],
  ['d20', 'd21', 'd37', 'd22', 'd23', 'd24'],
  ['d25', 'd26', 'd38', 'd27', 'd28', 'd29'],
                ['d39', 'd30', 'd31', 'd32'],
]
export const deskIds = [...officeRows.flat().sort((a,b) => +a.slice(1) - +b.slice(1)), 'director']
const extraLabels = ['A11', 'A12', 'B11', 'B12', 'C11', 'C12', 'D04']
export const automaticDesks = [7, 1, 8, 0, 13, 10, 21, 4, 23, 15, 5, 28, 30, 18, 26, 12, 32].map(i => 'd' + i)
export const floorCapacity = automaticDesks.length
export const maxFloor = 100
// The two visitor spaces belong to each office. Only home positions are
// assignable. Never reserve a discussion seat, the pickup queue or the
// central theater seat used for first-person viewing.
const pairs = (prefix, n) => Array.from({ length:n }, (_, i) => [prefix+i+'a',prefix+i+'b']).flat()
const reader = i => 'reading-' + 'abc'[Math.floor(i / 6)] + (1 + i % 6)
const cinema = i => 'cinema-' + Math.floor(i / 9) + '-' + (i % 9)
export const venuePlans = {
  office: { name:'数字富凯', layout:layoutId, deskIds, automaticDesks },
  mcdonalds: {
    name:'餐厅', layout:'mcdonalds-v1',
    deskIds:[...pairs('booth',3), ...pairs('table',8), ...Array.from({length:6}, (_, i) => 'rail'+i)],
    automaticDesks:['table3a','booth0b','rail0','table5b','table0a','table7a','booth2a','table1b',
      'rail4','table4a','table2b','booth1b','table6b','table3b','rail2','booth2b','table2a']
  },
  theater: {
    name:'方达剧院', layout:'theater-v1',
    deskIds:Array.from({length:54}, (_, i) => cinema(i)).filter(id => id !== 'cinema-2-4'),
    automaticDesks:[24,12,32,38,5,16,28,34,20,48,42,9,3,26,46,52,36].map(cinema)
  },
  library: {
    name:'图书馆', layout:'library-v1',
    deskIds:Array.from({length:18}, (_, i) => reader(i)),
    automaticDesks:[7,3,13,9,0,16,11,5,14,8,2,17,6,4,12,10,1].map(reader)
  }
}
export const isVenue = id => typeof id === 'string' && Object.hasOwn(venuePlans,id)

// Project a single editable layout. Other scenes never travel back in a
// write and a legacy office-only save cannot accidentally replace them.
export function areaForVenue(office, venue) {
  const { scenes, ...area } = office
  if (venue === 'office') return area
  const plan = venuePlans[venue]
  return { id:area.id, name:area.name, ...(scenes?.[venue] ??
    { layout:plan.layout, mode:'inherit', members:[], seats:[] }) }
}
export function withOfficeMembers(area, office) {
  return area.mode === 'inherit' ? {...area, mode:office.mode, members:office.members} : area
}
export function deskLabel(id) {
  const reader = /^reading-([abc])([1-6])$/.exec(id)
  if (reader) return (reader[1] === 'c' ? '窗' : reader[1].toUpperCase()) + '0' + reader[2]
  const theater = /^cinema-(\d)-(\d)$/.exec(id)
  if (theater) return (+theater[1]+1) + '排' + (+theater[2]+1) + '座'
  const dining = /^(booth|table|rail)(\d)([ab]?)$/.exec(id)
  if (dining) return ({booth:'卡',table:'桌',rail:'窗'})[dining[1]] + (+dining[2]+1) + dining[3].toUpperCase()
  if (id === 'director') return '独立'
  const index = deskIds.indexOf(id)
  if (index >= 33) return extraLabels[index - 33]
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
export function arrange(area, members, office = area) {
  area = withOfficeMembers(area, office)
  const plan = Object.values(venuePlans).find(p => p.layout === (area.layout ?? layoutId))
  if (!plan) throw new Error('未知的场景布局。')
  const homes = plan.automaticDesks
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
    const id = homes[i % floorCapacity]
    if (occupied.has(floor + '/' + id) || counts.get(floor) >= floorCapacity) displaced.push(person)
    else seat(person, floor, id, false)
  }
  let floor = 1
  for (const person of displaced) {
    while (counts.get(floor) >= floorCapacity) floor++
    seat(person, floor, homes.find(id => !occupied.has(floor + '/' + id)), false)
  }
  return result
}
