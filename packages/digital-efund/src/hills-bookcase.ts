import { Kit, sides, PI, random } from './kit'
import { plant, porcelain } from './props'
import type { HomeDesign } from './home-design'
import { wallShelf } from './library-shelf'

export const shelfMiddle = wallShelf.base + wallShelf.step * 3
export const shelfInset = 0.148

const brass = 0xd6a862,
  parchment = 0xe5d0a3
const covers = [0x345754, 0x7b3830, 0x31455a, 0xd2b680, 0x994f31, 0x736431, 0x557075, 0x332f35]
const finishes = [
  [0x773f26, 0x4c291e, 0x3f251b, 0xc18e54],
  [0xba8551, 0x845637, 0x794f31, 0xe3bc84],
  [0x374340, 0x242d2b, 0x513422, 0xac8450],
  [0x4b3026, 0x39251f, 0x35281d, 0xad7746],
] as const

function volumes(k: Kit, seed: number, width: number) {
  const s = k.surfaces,
    r = random(seed)
  let x = -width / 2
  for (let i = 0; i < 26; i++) {
    const w = 0.039 + r() * 0.055,
      h = 0.248 + r() * 0.128,
      z = 0.183 + r() * 0.087
    if (x + w > width / 2) break
    const color = covers[Math.floor(r() * covers.length)]!
    const book = k.at(x + w / 2, 0, z * 0.5 + r() * 0.034, 0.052 * (r() - 0.5))
    book.box(0, h / 2, 0, w - 0.008, h - 0.017, z - 0.012, parchment, s.fabric)
    for (const side of sides) book.box(side * (w / 2 - 0.004), h / 2, 0, 0.007, h, z, color, s.fabric)
    const leather = book.at(0, 0, z * 0.5)
    leather.round(0, h / 2, 0, w, h, 0.033, 0.008, color, s.fabric)
    for (const line of [0.066, 0.123, 0.88, 0.923])
      leather.box(0, h * line, 0.016, w * 0.887, 0.004, 0.005, i % 3 === 1 ? color : brass, s.metal)
    if (i % 3 === 1) leather.box(0, h * 0.672, 0.017, w * 0.782, h * 0.19, 0.004, parchment, s.fabric)
    else {
      leather.box(0, h * 0.693, 0.018, w * 0.611, 0.006, 0.002, parchment, s.metal)
      leather.box(0, h * 0.657, 0.018, w * 0.417, 0.004, 0.002, parchment, s.metal)
      if (i % 3 === 0)
        leather.at(0, h * 0.403, 0.018, 0, 1, 0, PI / 4).box(0, 0, 0, w * 0.203, w * 0.203, 0.003, brass, s.metal)
    }
    x += w + 0.005
  }
}
function laid(k: Kit, seed: number) {
  const s = k.surfaces
  for (let i = 0; i < 4; i++) {
    const f = k.at(0.014 * Math.cos(seed + i), 0.027 + i * 0.053, 0, 0.068 * Math.sin(seed + i))
    const tint = covers[(seed + i) % 8]!
    const w = 0.316 - (i % 3) * 0.014
    f.box(0, 0, 0, w, 0.039, 0.221, parchment, s.fabric)
    for (const a of sides) f.box(0, 0.023 * a, 0, w + 0.015, 0.007, 0.234, tint, s.fabric)
    f.box(0, 0, 0.113, w + 0.011, 0.046, 0.014, tint, s.fabric)
    for (const a of sides) f.box(a * w * 0.324, 0, 0.121, 0.006, 0.042, 0.006, brass, s.metal)
  }
}
function clock(k: Kit) {
  const s = k.surfaces
  k.round(0, 0.016, 0, 0.336, 0.031, 0.152, 0.008, 0x523025, s.wood)
  const f = k.at(0, 0.181, 0, 0, 1, PI / 2)
  f.cyl(0, 0, 0, 0.156, 0.089, brass, s.metal, 1, 42)
  f.cyl(0, 0.047, 0, 0.139, 0.013, parchment, s.stone, 1, 42)
  for (let i = 0; i < 12; i++) f.at(0, 0.056, 0, (i * PI) / 6).box(0, 0, 0.115, 0.008, 0.005, 0.023, 0x534136)
  for (const [n, h] of [
    [-0.848, 0.086],
    [1.125, 0.129],
  ] as const)
    f.at(0, 0.061, 0, n).box(0, 0, -h / 2, 0.011, 0.006, h, 0x2e3234)
  f.cyl(0, 0.064, 0, 0.013, 0.015, brass, s.metal)
}
function stillLife(k: Kit, seed: number, choice: number) {
  const s = k.surfaces
  if (choice === 0) {
    laid(k, seed)
    plant(k.at(0.015, 0.212, 0, 0, 0.178), seed, porcelain)
  } else if (choice === 1) clock(k)
  else if (choice === 2) {
    const ball = k.at(0, 0.198, 0, 0, 1, 0, -0.327)
    k.cyl(0, 0.02, 0, 0.106, 0.038, brass, s.metal, 1, 24)
    k.cyl(0, 0.081, 0, 0.012, 0.128, brass, s.metal)
    ball.ellipsoid(0, 0, 0, 0.126, 0.126, 0.126, 0x386468, s.lacquer, true)
    ball.at(0, 0, 0, 0, 1, 0, PI / 2).ring(0, 0, 0, 0.146, 0.008, brass, s.metal)
    ball.ring(0, 0, 0, 0.127, 0.003, brass, s.metal)
    for (let i = 0; i < 5; i++) ball.at(0, 0, 0, (i * PI) / 5, 1, 0, PI / 2).ring(0, 0, 0, 0.126, 0.002, brass, s.metal)
  } else plant(k.at(0, 0, 0, 0, 0.361), seed, 0xbda378)
}
export function bookcase(k: Kit, d: HomeDesign) {
  const s = k.surfaces
  const { base, step, face } = wallShelf
  const unit = k.at(0, 0, shelfInset)
  const style = (d.palette + d.garden) % 4
  const [wood, edge, back, inlay] = finishes[style]!
  const classic = style === 0 || style === 2
  unit.box(0, 1.576, 0.017, 3.804, 3.152, 0.083, back, s.wood)
  unit.box(0, 0.336, 0.231, 3.824, 0.665, 0.463, wood, s.wood)
  for (let i = 0; i < 6; i++) {
    const door = unit.at((i - 2.5) * 0.617, 0, 0.474)
    door.box(0, 0.347, 0, 0.587, 0.517, 0.026, edge, s.wood)
    door.box(0, 0.347, 0.019, 0.515, 0.434, 0.011, wood, s.wood)
    door.cyl(0, 0.419, 0.049, 0.036, 0.063, brass, s.metal)
  }
  for (const side of sides)
    for (const x of [0.784, 1.856]) {
      const frame = unit.at(side * x, base - 0.081, 0)
      frame.box(0, 1.212, 0.25, 0.087, 2.546, 0.447, edge, s.wood)
      frame.box(0, 1.212, 0.479, 0.119, 2.473, 0.052, wood, s.wood)
      for (const sign of sides) frame.box(sign * 0.046, 1.212, 0.508, 0.006, 2.412, 0.009, inlay, s.metal)
      if (classic) for (let j = -1; j <= 1; j++) frame.cyl(0.023 * j, 1.231, 0.507, 0.009, 2.438, wood, s.wood, 1, 10)
      if (!classic) frame.box(0, 1.212, 0.506, 0.027, 2.465, 0.014, edge, s.metal)
      for (let i = 0; i < 6; i++) {
        const band = frame.at(0, 0.053 + step * i, 0.506)
        if (classic) {
          band.box(0, 0, 0, 0.154, 0.094, 0.04, edge, s.wood)
          band.box(0, 0, 0.018, 0.141, 0.069, 0.025, wood, s.wood)
          band.at(0, 0, 0.033, 0, 1, 0, PI / 4).box(0, 0, 0, 0.031, 0.031, 0.004, brass, s.metal)
        } else band.box(0, 0, 0, 0.125, 0.018, 0.017, inlay, s.metal)
      }
    }
  for (let i = 0; i <= 5; i++) {
    const y = base + i * step
    const board = unit.at(0, y, 0)
    board.box(0, -0.026, face / 2, 3.765, 0.052, face, wood, s.wood)
    board.box(0, -0.031, face + 0.009, 3.74, 0.043, 0.021, edge, s.wood)
    board.box(0, -0.015, face + 0.014, 3.74, 0.023, 0.014, wood, s.wood)
    board.box(0, -0.027, face + 0.023, 3.741, 0.004, 0.009, inlay, s.metal)
    board.box(0, -0.057, face - 0.042, 3.67, 0.009, 0.032, 0xffdfa1, s.light)
    if (i === 5) continue
    // Vertical planks sit well behind the front edge. A warm wash, shadow
    // under the fascia and books of unequal depth make the recess legible.
    const row = board.at(0, 0, 0.061)
    const n = style === 1 ? 29 : classic ? 7 : 13
    for (let j = 0; j < n; j++)
      row.box(
        ((j - (n - 1) / 2) * 1.47) / n,
        0.218,
        0.004,
        1.47 / n - 0.005,
        0.434,
        0.013,
        back,
        s.wood,
        0.878 + 0.105 * Math.cos(j * 3 + 1),
      )
    row.face(0, 0.397, 0.012, 2.312, 0.717, s.halo, 0xffc380, 0.406)
    row.face(0, 0.003, 0.013, 2.084, 0.23, s.contact, 0x160e08, 0.986)
    board.shadow(0, 0.003, 0.157, 2.081, 0.688)
    for (const side of sides) {
      const origin = board.at(side * 0.841, 0, 0.096)
      const obj = (d.gallery + (i - 2) * 2 + (side > 0 ? 0 : 1)) % 4
      if (i === 2 || i === 3) {
        stillLife(origin.at(side * 0.203, 0, 0.152), d.seed + i, obj)
        volumes(origin.at(side * 0.65, 0, 0), d.seed + i * 21, 0.46)
      } else volumes(origin.at(side * 0.46, 0, 0), d.seed + i * 97, 0.92)
    }
    // The two middle rows remain empty at the front. Actual shared items
    // have their own host-rendered covers and permission checks.
    if (i === 2) {
      const sign = d.living
      volumes(board.at(-sign * 0.524, 0, 0.091, 0, 0.824), d.seed + 141, 0.457)
      laid(board.at(sign * 0.525, 0, 0.205, 0.087, 0.881), d.seed + 27)
      plant(board.at(sign * 0.513, 0.186, 0.204, 0, 0.179), d.seed + 8, porcelain)
    } else if (i === 3) {
      for (const side of sides) volumes(board.at(side * 0.591, 0, 0.096, 0, 0.784), d.seed + 371 * side, 0.274)
    } else {
      for (const x of sides) volumes(board.at(0.487 * x, 0, 0.102), d.seed + 73 * i + 19 * x, 0.437)
      if (i === 4) stillLife(board.at(0, 0, 0.239), d.seed, d.gallery % 2 ? 3 : 0)
      else laid(board.at(0, 0, 0.219), d.seed)
    }
  }
  unit.box(0, 3.091, 0.251, 3.96, 0.144, 0.569, edge, s.wood)
  unit.box(0, 3.041, 0.542, 3.777, 0.026, 0.025, 0xffdb9b, s.light)
}
