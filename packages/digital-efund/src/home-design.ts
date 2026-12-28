import { seedOf } from './identity'
import { random } from './kit'

// Keep a home's identity when an administrator changes its address. The
// envelope, the floor plan and its furnishings all use this palette.
const palettes = [
  // plaster, roof, trim, timber, upholstery, accent
  [0xffedcf, 0xb56043, 0x86573b, 0xaa6844, 0x668e7e, 0xd88958],
  [0xe9efea, 0x465d68, 0x303e48, 0xa9704d, 0x427080, 0xe1af61],
  [0xf1d6bd, 0x8a5145, 0x60382e, 0x956549, 0xbb704e, 0x376c73],
  [0xf6f3df, 0x768170, 0x3f5146, 0xc5976a, 0x748a4f, 0xc88455],
  [0xe6ded4, 0x3f495b, 0x393f46, 0x935c3b, 0x5b6686, 0xd19b6a],
  [0xeccfa7, 0xc07548, 0x654736, 0xb68355, 0x905046, 0x2d726c],
  [0xe6e6da, 0x485858, 0x343f43, 0x936c51, 0x367773, 0xcbae7c],
  [0xf9eee8, 0x79584e, 0x583f32, 0xb28662, 0x907284, 0x9cbbab],
] as const

export function homeDesign(id: string) {
  const fingerprint = seedOf('home/' + id)
  const seed = Math.imul(fingerprint ^ (fingerprint >>> 15), 0x85ebca6b) >>> 0
  const roll = random(seed)
  const style = Math.floor(roll() * 7)
  const palette = Math.floor(roll() * palettes.length)
  const [wall, roof, trim, wood, cloth, accent] = palettes[palette]!
  // The house front faces local +Z. The study can either open onto
  // the rear gallery or sit perpendicular to it, along a garden wing.
  const width = 12.1 + roll() * 1.5
  const depth = 8.95 + roll() * 1.1
  const library = Math.floor(roll() * 3)
  const reverse = roll() > 0.5
  const plans = ['study', 'bed', 'kitchen'] as const
  const rest = reverse ? ([plans[1], plans[2]] as const) : ([plans[2], plans[1]] as const)
  const order: (typeof plans)[number][] = [...rest]
  order.splice(library, 0, 'study')
  let x = -width / 2
  const rooms = order.map((kind) => {
    const size = kind === 'kitchen' ? width - 8.3 : kind === 'study' ? 4.1 : 4.2
    const d = 3.35 + roll() * 0.83
    const room = { kind, x: x + size / 2, z: -depth / 2 + d / 2, w: size, d }
    x += size
    return room
  })
  const study = rooms[library]!
  const living = roll() > 0.5 ? 1 : -1
  const sideStudy = seed % 9 < 3
  const libraryWall = sideStudy
    ? { x: (-living * width) / 2, z: depth / 2 - 2.3, yaw: (living * Math.PI) / 2 }
    : { x: study.x, z: -depth / 2, yaw: 0 }
  return {
    sideStudy,
    libraryWall,
    seed,
    style,
    palette,
    wall,
    roof,
    trim,
    wood,
    cloth,
    accent,
    width,
    depth,
    rooms,
    study,
    living,
    pool: roll() < 0.54,
    gazebo: roll() > 0.5,
    porch: roll() > 0.5 ? 1 : -1,
    gallery: Math.floor(roll() * 4),
  }
}
export type HomeDesign = ReturnType<typeof homeDesign>
export const houseScale = 0.63
export const houseZ = -1.22
