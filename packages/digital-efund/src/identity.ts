import { homeDesks, meetingPlaces } from './layout'

export type Identity = { id: string; name: string; character: string; owner: string; mine: boolean }
// Every visible participant has a distinct desk to return to.
export const capacity = Math.min(homeDesks.length, meetingPlaces.length)
// The offline rehearsal has its own 12 scripted parts. Never invent extra
// participants or omit an actual colleague to match that cast.
export const standIns: Identity[] = Array.from({ length: 12 }, (_, i) => ({
  id: 'study-' + i,
  name: '',
  owner: '',
  character: '',
  mine: false,
}))
export function seedOf(id: string) {
  let h = 83
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
// The choice of office attire is tied to the assistant avatar, not an
// inference about the person who owns it. IDs disambiguate shared avatars.
const updos = new Set([
  'penelope',
  'circe',
  'calypso',
  'nausicaa',
  'siren',
  'scylla',
  'charybdis',
  'athena',
  'hera',
  'artemis',
  'aphrodite',
  'persephone',
  'helen',
  'cassandra',
])
const jackets = [
  0x2c5275, 0x32887d, 0xb65d3a, 0x476fa1, 0x8d4149, 0xd3b890, 0x3c5376, 0x2e5955, 0x51818c, 0xb58147, 0x515779,
  0x756688, 0x678575, 0x794a37, 0x364961,
]
const skin = [0xf3b280, 0xf2b286, 0xe29c69, 0xf4bd91, 0xbb744c, 0xebac81, 0xffc49a]
const hair = [
  0x382629, 0x2a2226, 0x512e25, 0x33252a, 0x242633, 0x653a29, 0x20202b, 0x734132, 0x36303a, 0x634438, 0x2b1f28,
  0x312432, 0x79604b, 0x26212b, 0x53372a,
]
export function look(person: Identity) {
  const sample = !person.character ? standIns.findIndex((p) => p.id === person.id) : -1
  const preview = sample >= 0
  const seed = seedOf(person.id + '|' + person.character)
  const index = sample >= 0 ? sample : seed % 15
  const long = preview ? [1, 2, 4, 7, 9, 11, 13].includes(index) : updos.has(person.character)
  const style = sample >= 0 ? [0, 1, 3, 2, 0, 1, 3, 2, 1, 3, 2, 0, 1, 2, 0][index] : (seed >>> 12) & 3
  const outfit = sample >= 0 ? [1, 2, 3, 0, 1, 1, 3, 0, 2, 3, 0, 1][sample] : (index + 1) % 4
  return {
    long,
    style,
    cut: (seed >>> 15) % 4,
    trim: (seed >>> 21) % 3,
    build: 0.938 + ((seed >>> 13) % 6) * 0.024,
    outfit,
    jacket: jackets[index],
    skin: skin[(sample >= 0 ? index * 3 + 1 : seed >>> 8) % skin.length],
    hair: hair[(sample >= 0 ? index : seed >>> 16) % hair.length],
    glasses: sample >= 0 ? [0, 4, 6, 9, 14].includes(index) : seed % 4 === 0,
    pants: [0x26354a, 0x414652, 0x2f3543, 0x404962][index % 4],
    shirt: [0xf7efd9, 0xe5eef0, 0xfff3e3, 0xd4e8f3][index % 4],
    tie: [0xb94332, 0xe2b259, 0x297d82, 0x314962, 0xae5739][index % 5],
    height: 0.963 + ((seed >>> 4) % 8) * 0.011,
    beard: !long && (sample >= 0 ? index === 5 || index === 10 : seed % 9 === 1),
  }
}
export type Look = ReturnType<typeof look>
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
// A tiny profile in the command bar follows the sculpt's colours and haircut.
export function portrait(person: Identity) {
  const a = look(person)
  const face = hex(a.skin),
    hair = hex(a.hair),
    jacket = hex(a.jacket)
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="${['#b2c8ca', '#e3be8d', '#b7b7ce', '#a1bfaf'][a.style]}" d="M0 0h32v32H0z"/>
  ${a.long && a.style === 1 ? '<circle fill="' + hair + '" cx="16" cy="5" r="5"/>' : ''}
  <path fill="${hair}" d="M6 12L8 7l7-3 7 2 4 6v${a.long ? 13 : 5}H6Z"/>
  <path fill="${jacket}" d="M3 32l2-6 8-4h6l8 4 2 6z"/>
  <path fill="#fff3de" d="M11 23h10l-5 8z"/>
  <path fill="${face}" d="M8 10h16v9l-5 5h-6l-5-5z"/>
  <path fill="${hair}" d="${a.style % 2 ? 'M7 14l7-2 4-3 7 5-2-6-8-2-6 2Z' : 'M7 15l4-4 8 2 3-3 3 5-1-6-10-3-6 2z'}"/>
  <path fill="#211f28" d="M11 15h2v3h-2zM19 15h2v3h-2z"/>
  ${a.glasses ? '<path fill="none" stroke="#272a32" d="M9 14h6v5H9zM17 14h6v5h-6zM15 16h2"/>' : ''}
  <path fill="${a.beard ? hair : '#9c5546'}" d="${a.beard ? 'M8 18l6 3h4l6-3-4 6-5 1-4-2Z' : 'M14 20h4v1h-4z'}"/></svg>`
}
