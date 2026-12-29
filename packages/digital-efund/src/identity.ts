import { readAppearance, type Appearance } from '../tools/appearance.mjs'
import { homeDesks, meetingPlaces, visitorPlaces } from './layout'

export type Identity = { id: string; name: string; character: string; owner: string; mine: boolean; appearance?: Appearance; deskId?: string; floor?: number; visiting?: boolean }
// Names are locked to the display name. Two owners can still share one.
// Keep the label stable while the member list is filtered or reordered.
export { memberName } from '../tools/address.mjs'
// Only unmanaged legacy rosters need a fallback page size. Managed offices supply explicit desks.
export const capacity = Math.min(homeDesks.length, meetingPlaces.length)
export function floorOf(people: Identity[], index: number) {
  return people[index]?.floor ?? Math.floor(index / capacity) + 1
}
// All visitors remain available to chat. If every standing spot is full,
// always keep the local visitor in view without displacing a reserved desk.
export function onFloor(people: Identity[], floor: number) {
  const here = people.filter((_, i) => floorOf(people, i) === floor)
  const guests = here.filter(p => p.visiting)
  if (guests.length <= visitorPlaces.length) return here
  const shown = guests.slice(0, visitorPlaces.length)
  const self = guests.find(p => p.mine)
  if (self && !shown.includes(self)) shown[shown.length - 1] = self
  return here.filter(p => !p.visiting || shown.includes(p))
}
export function occupiedFloors(people: Identity[]) {
  return [...new Set(people.map((_, i) => floorOf(people, i)))].sort((a, b) => a - b)
}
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
// Starting figures for the existing team's accounts. These are visual
// presets only, never a source of membership, model access or recipients.
// Use stable keys so a rename or an unrelated person with the same display
// name cannot transfer a preset. No names or raw account IDs in the bundle.
// Explicit styling always wins. Unlisted accounts keep their earlier look.
const femalePresets = new Set([
  '1jbp1q8.1oh1qjs', '1lo6x8k.ea81j0', '3hj0ra.5or60u', '7kxvsm.c3kxny', 'lwxjyq.movw5m',
  'vgdh5n.1x1udxf',
])
const malePresets = new Set([
  '14jj59t.1o4ao15', '16us4rz.lr413', '1b9dy9i.18qwxe6', '1bxb8yq.z7vybe', '1d3l27g.xuetfo',
  '1hflw7b.1yd1dwv', '1l41j2s.nhorm4', '1ltllet.ptu5q5', '1mibi9s.1jy00ig', '1rbq5ti.130koym',
  '1udhlac.aobujw', '1wzdb6b.168jdmz', '1yc9vjb.1sfd7vj', '52os2b.1va3euj', 'b68s8o.3xzb3k',
  'd42qeu.10jwu0e', 'gwz6ha.1wzai12', 'h58zja.14gjy4e', 'iziuao.1b9dxoo', 'pcnq58.1d4xsbo',
  'reiopv.vrtga3', 'ul01i6.3uoh46', 'xwju0q.116cb82',
])
function starter(id: string, character: string) {
  const key = seedOf(id).toString(36) + '.' + seedOf('figure:' + id).toString(36)
  if (femalePresets.has(key)) return true
  if (malePresets.has(key)) return false
  return updos.has(character)
}
const jackets = [
  0x2c5275, 0x32887d, 0xb65d3a, 0x476fa1, 0x8d4149, 0xd3b890, 0x3c5376, 0x2e5955, 0x51818c, 0xb58147, 0x515779,
  0x756688, 0x678575, 0x794a37, 0x364961,
]
const skin = [0xf3b280, 0xf2b286, 0xe29c69, 0xf4bd91, 0xbb744c, 0xebac81, 0xffc49a]
const hair = [
  0x382629, 0x2a2226, 0x512e25, 0x33252a, 0x242633, 0x653a29, 0x20202b, 0x734132, 0x36303a, 0x634438, 0x2b1f28,
  0x312432, 0x79604b, 0x26212b, 0x53372a,
]
// Preserve the original palette indices for every unedited account.
export const jacketColors = [...jackets, 0xf1e6cf, 0x292d38, 0x8cabc3]
export const skinColors = [...skin, 0x864e35, 0x593b32]
export const hairColors = [...hair, 0xa17946, 0xd8b575, 0x9b9da1, 0xa94542, 0x534e79]
export const trouserColors = [0x26354a, 0x414652, 0x2f3543, 0x404962, 0x27242a, 0xae9373, 0xe4ddc9]
const frames = [0.864, 0.94, 1, 1.082, 1.168]
const statures = [0.913, 0.955, 1, 1.046, 1.085]
const nearest = (values: number[], x: number) =>
  values.reduce((best, n, i) => Math.abs(x - n) < Math.abs(x - values[best]!) ? i : best, 0)

type Model = Pick<Identity, 'id' | 'character' | 'appearance'>
function original(person: Model) {
  const sample = !person.character ? standIns.findIndex((p) => p.id === person.id) : -1
  const preview = sample >= 0
  const seed = seedOf(person.id + '|' + person.character)
  const index = preview ? sample : seed % 15
  const long = preview ? [1, 2, 4, 7, 9, 11, 13].includes(index) : starter(person.id, person.character)
  const style = preview ? [0, 1, 3, 2, 0, 1, 3, 2, 1, 3, 2, 0, 1, 2, 0][index]! : (seed >>> 12) & 3
  const outfit = preview ? [1, 2, 3, 0, 1, 1, 3, 0, 2, 3, 0, 1][sample]! : (index + 1) % 4
  const glasses = preview ? [0, 4, 6, 9, 14].includes(index) : seed % 4 === 0
  const trim = (seed >>> 21) % 3
  const build = 0.938 + ((seed >>> 13) % 6) * 0.024
  const height = 0.963 + ((seed >>> 4) % 8) * 0.011
  const beard = !long && (preview ? index === 5 || index === 10 : seed % 9 === 1)
  const defaults: Appearance = {
    v: 1,
    gender: long ? 1 : 0,
    hair: style + (long ? 4 : 0),
    hairColor: (preview ? index : seed >>> 16) % hair.length,
    skin: (preview ? index * 3 + 1 : seed >>> 8) % skin.length,
    face: long ? 0 : 1,
    eyes: 0,
    brows: 0,
    smile: 0,
    glasses: glasses ? trim === 1 ? 2 : 1 : 0,
    build: nearest(frames, build),
    height: nearest(statures, height),
    outfit,
    jacket: index,
    trousers: index % 4,
    freckles: trim === 2 && !beard,
    beard,
    earrings: long,
  }
  return { defaults, seed, index, trim, build, height }
}
export function appearanceFor(person: Model): Appearance {
  return readAppearance(person.appearance) ?? original(person).defaults
}
export function look(person: Model) {
  const { defaults, seed, index, trim, build, height } = original(person)
  const a = readAppearance(person.appearance) ?? defaults
  // The hair silhouette is independent of the chosen character's proportions.
  return {
    haircut: a.hair,
    long: (a.hair >= 4 && a.hair < 8) || [12, 13, 14, 15, 17, 18].includes(a.hair),
    style: a.hair < 8 ? a.hair % 4 : a.hair - 4,
    gender: a.gender,
    face: a.face,
    eyes: a.eyes,
    brows: a.brows,
    smile: a.smile,
    freckles: a.freckles,
    earrings: a.earrings,
    cut: (seed >>> 15) % 4,
    trim,
    build: a.build === defaults.build ? build : frames[a.build],
    height: a.height === defaults.height ? height : statures[a.height],
    outfit: a.outfit,
    jacket: jacketColors[a.jacket]!,
    skin: skinColors[a.skin]!,
    hair: hairColors[a.hairColor]!,
    glasses: a.glasses,
    pants: trouserColors[a.trousers],
    shirt: [0xf7efd9, 0xe5eef0, 0xfff3e3, 0xd4e8f3][index % 4],
    tie: [0xb94332, 0xe2b259, 0x297d82, 0x314962, 0xae5739][index % 5],
    beard: a.beard,
  }
}
export type Look = ReturnType<typeof look>
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
export function profileSVG(person: Model, headOnly: boolean) {
  const a = look(person)
  const face = hex(a.skin),
    hair = hex(a.hair),
    jacket = hex(a.jacket)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${headOnly ? '2 0 28 28' : '0 0 32 32'}" aria-hidden="true">
  ${a.long && a.style === 1 ? '<circle fill="' + hair + '" cx="16" cy="5" r="5"/>' : ''}
  <path fill="${hair}" d="M6 12L8 7l7-3 7 2 4 6v${a.long ? 13 : 5}H6Z"/>
  ${headOnly ? '' : `<path fill="${jacket}" d="M3 32l2-6 8-4h6l8 4 2 6z"/>
  <path fill="#fff3de" d="M11 23h10l-5 8z"/>`}
  <path fill="${face}" d="M8 10h16v9l-5 5h-6l-5-5z"/>
  <path fill="${hair}" d="${a.style % 2 ? 'M7 14l7-2 4-3 7 5-2-6-8-2-6 2Z' : 'M7 15l4-4 8 2 3-3 3 5-1-6-10-3-6 2z'}"/>
  <path fill="#211f28" d="M11 15h2v3h-2zM19 15h2v3h-2z"/>
  ${a.glasses ? '<path fill="none" stroke="#272a32" d="M9 14h6v5H9zM17 14h6v5h-6zM15 16h2"/>' : ''}
  <path fill="${a.beard ? hair : '#9c5546'}" d="${a.beard ? 'M8 18l6 3h4l6-3-4 6-5 1-4-2Z' : 'M14 20h4v1h-4z'}"/></svg>`
}
