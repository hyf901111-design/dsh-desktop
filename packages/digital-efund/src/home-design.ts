import { findItem, type HomeLook } from '../../../src/shared/town-decor'
import type { HomeLevel } from '../../../src/shared/town-points'
import { seedOf } from './identity'
import { random } from './random'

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

// Mix low and tall silhouettes as plots fill along the streets. The last
// column selects the two interior finishes suited to the architecture.
export const blueprints = [
  ['patio', 'garden', 0, 4.28, 0, 5],
  ['cantilever', 'terrace', 1, 5.69, 1, 6],
  ['turret', 'classic', 2, 6.62, 2, 5],
  ['alpine', 'pavilion', 6, 5.55, 4, 1],
  ['streamline', 'bay', 1, 5.73, 6, 7],
  ['teaHouse', 'gallery', 3, 3.97, 3, 4],
  ['mansard', 'salon', 4, 6.05, 4, 7],
  ['winter', 'loft', 3, 4.62, 3, 1],
  ['villa', 'classic', 0, 6.01, 0, 2],
  ['butterfly', 'terrace', 3, 4.21, 1, 5],
  ['coast', 'bay', 0, 5.54, 6, 1],
  ['prairie', 'garden', 6, 4.12, 5, 0],
  ['tudor', 'pavilion', 4, 6.03, 7, 0],
  ['roofGarden', 'salon', 1, 6.18, 4, 6],
  ['craftsman', 'gallery', 4, 6.37, 3, 5],
  ['sawtooth', 'loft', 3, 4.38, 2, 5],
] as const
type Blueprint = (typeof blueprints)[number]

// Values are material colours, lit with the same sun as the surrounding town.
const facades: Record<string, number[]> = {
  bauhaus: [0xf1efe9, 0x838c90, 0x343b41, 0xaa4731],
  timber: [0xb57449, 0x394a4b, 0x513c30, 0x93512e],
  minka: [0xf7e8cd, 0x454b52, 0x392f2b, 0x895334],
  riviera: [0xfff4de, 0xbc5d3e, 0x485f6b, 0x26577b],
  nordic: [0x9f4234, 0x343e48, 0xefe7d2, 0x895337],
  modern: [0xe3dfd6, 0x474d52, 0x292f30, 0x905d41],
}
export function homeDesign(id: string, blueprint?: number, level: HomeLevel = 3, look: HomeLook = {}) {
  const fingerprint = seedOf('home/' + id)
  const seed = Math.imul(fingerprint ^ (fingerprint >>> 15), 0x85ebca6b) >>> 0
  const roll = random(seed)
  const ordinal = (blueprint ?? seed + 1) - 1
  const n = blueprints.length
  const index = ((ordinal % n) + (Math.floor(ordinal / n) % n) * 5) % n
  const [form, layout, style, height, first, second]: Blueprint = blueprints[index]!
  const palette = roll() > 0.48 ? first : second
  const finish = roll()
  const [wall, roof, trim, wood, cloth, accent] = palettes[palette]!
  // The house front faces local +Z. The study can either open onto
  // the rear gallery or sit perpendicular to it, along a garden wing.
  const width = 12.45 + roll() * 1.12
  const depth = 9.25 + roll() * 0.82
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
  const sideStudy = layout === 'garden' || layout === 'bay' || (layout === 'classic' && seed % 3 === 0)
  const backX =
    layout === 'pavilion' || layout === 'gallery' || layout === 'terrace'
      ? -living * (width / 2 - 2.35)
      : layout === 'loft'
        ? -living * (width / 2 - 3.18)
        : layout === 'salon'
          ? 0
          : study.x
  const libraryWall = sideStudy
    ? { x: (-living * width) / 2, z: depth / 2 - 2.3, yaw: (living * Math.PI) / 2 }
    : { x: backX, z: -depth / 2, yaw: 0 }
  const garden = (index + Math.floor(ordinal / n) * 3) % 5
  const tile = Math.floor(finish * 4)
  const roofTint =
    form === 'alpine' || form === 'teaHouse' || form === 'mansard'
      ? [0x3d454e, 0x375152, 0x495565, 0x473e3a][tile]!
      : form === 'patio'
        ? [0x9d4b34, 0xaf5d3c, 0xad5336, 0xce8051][tile]!
        : form === 'coast'
          ? 0x386d9c
          : form === 'tudor'
            ? 0x563f36
            : roof
  const material = look.style && facades[look.style]
  const roofFinish = findItem(look.roof)
  const villa = {
    look,
    index,
    level,
    form,
    layout,
    height,
    garden,
    sideStudy,
    libraryWall,
    seed,
    style,
    palette,
    wall: material ? material[0]! : form === 'coast' || form === 'streamline' ? 0xfff6e4 : wall,
    roof:
      roofFinish?.slot === 'roof' && roofFinish.cost
        ? parseInt(roofFinish.color.slice(1), 16)
        : material
          ? material[1]!
          : roofTint,
    trim: material ? material[2]! : trim,
    wood: material ? material[3]! : wood,
    cloth,
    accent,
    width,
    depth,
    rooms,
    study,
    living,
    pool: layout === 'terrace' || (layout !== 'bay' && layout !== 'pavilion' && roll() < 0.41),
    gazebo: roll() > 0.5,
    porch: layout === 'terrace' ? -living : roll() > 0.5 ? 1 : -1,
    gallery: Math.floor(roll() * 4),
  }
  if (look.yard) {
    villa.pool = false
    villa.gazebo = false
  }
  if (level === 3) return villa
  // Preserve the owner's palette, handedness and detailing through both
  // renovations. All measurements are in the same local metres as the villa.
  const small = level === 1
  const w = small ? 7.98 + (width - 12.45) * 0.46 : 10.32 + (width - 12.45) * 0.64
  const z = small ? 6.32 + (depth - 9.25) * 0.55 : 7.88 + (depth - 9.25) * 0.67
  // Consecutively allocated houses never open on the same floor plan.
  const plan = (index + Math.floor(ordinal / n)) % 4
  const side = plan === 2
  const anchor = side
    ? { x: (-living * w) / 2, z: z / 2 - 2.186, yaw: (living * Math.PI) / 2 }
    : { x: -living * (w / 2 - (small ? 2.078 : 2.365)), z: -z / 2, yaw: 0 }
  return {
    ...villa,
    width: w,
    depth: z,
    height: small ? 3.87 : 5.12,
    sideStudy: side,
    layout: small
      ? (['studio', 'alcove', 'hearth', 'atelier'] as const)[plan]!
      : (['veranda', 'dining', 'sunroom', 'courtyard'] as const)[plan]!,
    libraryWall: anchor,
    pool: false,
    gazebo: !small && villa.gazebo,
  }
}
export function interiorDesign(base: HomeDesign, custom: boolean): HomeDesign {
  const { room, style } = base.look
  const variants: Record<string, number[]> = {
    oak: [0xf5edd8, 0xc69667, 0x849279, 0xc7ae87, 0x8a664c],
    walnut: [0xe9d9bf, 0x714429, 0xb7623c, 0x47695f, 0x47332a],
    mono: [0xe5e5e3, 0x474547, 0xbabbbf, 0x49525c, 0x312e2c],
    washi: [0xefe6d5, 0xbfa27b, 0xf0dfc1, 0x9ca787, 0x785c3d],
    linen: [0xf4f4ee, 0xc4ad94, 0x4d7c96, 0xb5d0db, 0x495964],
  }
  const woods: Record<string, string> = {
    bauhaus: 'mono',
    timber: 'walnut',
    minka: 'washi',
    riviera: 'linen',
    nordic: 'oak',
    modern: 'mono',
  }
  const colors = variants[room ?? woods[style ?? ''] ?? '']
  const d = { ...base }
  if (colors)
    Object.assign(d, { wall: colors[0], wood: colors[1], cloth: colors[2], accent: colors[3], trim: colors[4] })
  if (custom) {
    d.sideStudy = false
    d.libraryWall = { x: -d.width / 4, z: -d.depth / 2, yaw: 0 }
    d.layout = 'classic'
  }
  return d
}

export function floorArea(design: HomeDesign) {
  return Math.round(design.width * design.depth)
}
export type HomeDesign = ReturnType<typeof homeDesign>
export const houseScale = 2 / 3
export const houseZ = -1.22
