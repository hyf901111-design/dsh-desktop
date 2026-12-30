import { Kit, PI, sides, type XYZ } from './kit'
import type { HomeDesign } from './home-design'
import { booksRow, cup, gold, ink, plant, porcelain, red, stack, teal } from './props'
import { windows } from './hills-furniture'
import { artCart, easel } from './studio-tools'

const honey = 0xf6b74a
const paper = 0xfff5d6
const vermilion = 0xcd5945
const swatches = [0x31565b, 0x68b6aa, honey, 0xf38553, 0xac4342]

// A changing mix of taped sketches, landscape studies, palette chips and notes.
function inspiration(k: Kit) {
  const s = k.surfaces
  k.round(0, 0, 0, 2.24, 1.38, 0.076, 0.03, 0x664431, s.wood)
  k.box(0, 0, 0.041, 2.138, 1.283, 0.016, 0xb5784b, s.fabric)
  function pin(x: number, y: number, w: number, h: number, tilt: number, color: number, z = 0.056) {
    const a = k.at(x, y, z, 0, 1, 0, tilt)
    a.box(0, 0, 0, w, h, 0.009, color)
    a.ellipsoid(0, h / 2 - 0.035, 0.014, 0.022, 0.022, 0.019, color === paper ? red : ink)
    return a
  }
  const picture = pin(-0.625, 0.185, 0.624, 0.772, -0.068, paper)
  picture.face(0, 0.012, 0.009, 0.528, 0.608, s.landscape)
  const photo = pin(0.279, -0.172, 0.505, 0.634, 0.122, paper, 0.076)
  photo.face(0, 0.026, 0.01, 0.418, 0.471, s.moon)
  const chips = pin(-0.461, -0.366, 0.827, 0.205, 0.09, porcelain, 0.092)
  swatches.forEach((tint, i) => chips.box(0.15 * (i - 2), -0.018, 0.01, 0.139, 0.113, 0.004, tint))
  const plan = pin(0.132, 0.308, 0.744, 0.478, -0.032, 0x375873)
  for (const side of sides) {
    plan.box(0, 0.154 * side, 0.008, 0.58, 0.012, 0.005, paper)
    plan.box(side * 0.287, 0, 0.008, 0.012, 0.313, 0.005, paper)
    plan.box(side * 0.046, 0.051, 0.008, 0.012, 0.201, 0.005, paper)
  }
  plan.box(0.166, -0.053, 0.008, 0.246, 0.012, 0.005, paper)
  const notes = [[0.757, 0.337, honey], [0.818, -0.052, 0x83beab], [-0.133, -0.045, 0xf48156], [0.696, -0.404, 0xfce390]] as const
  for (const [i, [x, y, color]] of notes.entries()) {
    const note = pin(x, y, 0.291, 0.26, i % 2 ? 0.083 : -0.14, color, 0.098)
    for (let j = 0; j < 3; j++) note.box(-j * 0.013, 0.028 - j * 0.042, 0.01, 0.207 - 0.028 * j, 0.01, 0.004, 0x775344)
  }
}

function festoon(back: Kit, width: number, night: boolean) {
  const s = back.surfaces
  const n = Math.round(width / 0.445)
  let prev: XYZ = [-width / 2, 3.034, 0.375]
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const x = (t - 0.5) * width
    const y = 3.034 - 0.361 * Math.abs(Math.sin(PI * t * 2)) - 0.074 * Math.sin(t * 6)
    const pos: XYZ = [x, y, 0.375]
    back.rod(prev, pos, 0.009, ink)
    prev = pos
    if (i === n) break
    back.cyl(x, y - 0.043, 0.375, 0.022, 0.086, ink)
    back.ellipsoid(x, y - 0.113, 0.375, 0.046, 0.056, 0.046, 0xffdf8e, s.light, true, 1.47)
    back.face(x, y - 0.113, 0.42, 0.447, 0.447, s.halo, 0xffaf4a, night ? 1.22 : 0.54)
  }
}

// Woven rug with an uneven fringe, offset from the middle of the room.
function rug(k: Kit, w: number, h: number) {
  const s = k.surfaces
  k.slab(0, 0.008, 0, w, 0.012, h, 0.04, 0x35696a, s.fabric)
  for (const side of sides) {
    for (const [i, tint] of [0xfbd391, 0xcd654c, 0xfbd391].entries())
      k.box(0, 0.016, (h * 0.5 - 0.075 - 0.081 * i) * side, w, 0.002, i === 1 ? 0.107 : 0.022, tint, s.fabric)
    for (let i = 0; i < 21; i++)
      k.box(w * (i - 10) / 22, 0.01, (h / 2 + 0.037) * side, 0.051, 0.007, 0.08 + i % 3 * 0.01, 0xd6be94, s.fabric)
    k.box((w / 2 - 0.088) * side, 0.016, 0, 0.029, 0.003, h - 0.5, 0xe9ba7d, s.fabric)
  }
  for (let i = -2; i <= 2; i++) {
    const diamond = k.at(i * w * 0.157, 0.017, 0, PI / 4)
    diamond.box(0, 0, 0, 0.282, 0.002, 0.282, i % 2 ? 0xd68c5e : 0x83aca0, s.fabric)
    diamond.box(0, 0.002, 0, 0.18, 0.002, 0.18, 0x315a60, s.fabric)
  }
}

function supplyShelf(k: Kit, seed: number) {
  const s = k.surfaces
  for (const side of sides) k.box(0.778 * side, 1.55, 0.018, 0.036, 1.764, 0.031, ink, s.metal)
  for (const y of [1.029, 1.692, 2.243]) {
    k.box(0, y, 0.162, 1.77, 0.064, 0.308, 0xac7249, s.wood)
    for (const side of sides) k.rod([side * 0.778, y - 0.285, 0.04], [side * 0.778, y - 0.029, 0.267], 0.018, ink)
  }
  booksRow(k.at(-0.744, 1.062, 0.171, 0, 1.25), 10, seed)
  stack(k.at(0.551, 1.064, 0.171, -0.091, 1.22), 6)
  booksRow(k.at(0.133, 1.725, 0.17), 9, seed + 3)
  for (let j = 0; j < 3; j++) {
    k.box(-0.467, 1.789 + j * 0.126, 0.165, 0.559, 0.119, 0.286, j === 2 ? vermilion : 0xeac598)
    k.box(-0.467, 1.789 + j * 0.126, 0.31, 0.126, 0.046, 0.01, paper)
  }
  plant(k.at(0.527, 2.279, 0.18, 0.42, 0.414), seed, 0xc5714b)
  stack(k.at(-0.598, 2.279, 0.163, 0, 1.28), 4)
  const spool = k.at(-0.143, 2.28, 0.16)
  for (let i = 0; i < 3; i++)
    spool.cyl(0, i * 0.082 + 0.038, 0, 0.095, 0.081, swatches[i]!, s.fabric)
}

export function atelier(k: Kit, d: HomeDesign, width: number, depth: number, night: boolean, stair: number) {
  const s = k.surfaces
  const half = width / 2
  const back = k.at(0, 0, -depth / 2)
  const windowSize = Math.min(3.05, width - 4.7)
  const offset = 0.29
  windows(back.at(offset, 0, 0.093), d, windowSize, night)
  inspiration(back.at(-half + 1.489, 1.861, 0.168, 0, Math.min(1.064, width / 7.61)))
  supplyShelf(back.at(half - 1.13, 0.015, 0.147, 0, Math.min(1.085, width / 8.12)), d.seed)
  festoon(back, width - 0.192, night)
  plant(back.at(offset + windowSize * 0.27, 1.051, 0.236, 0, 0.31), d.seed, 0xe3864d)
  stack(back.at(offset - windowSize * 0.291, 1.051, 0.219, -0.103, 0.76), 4)
  const bench = back.at(-half + 1.421, 0, 0.441)
  for (const side of sides) bench.box(side * 0.939, 0.381, 0, 0.07, 0.759, 0.513, ink)
  bench.box(0, 0.787, 0, 2.036, 0.073, 0.592, 0xb78052, s.wood)
  stack(bench.at(-0.184, 0.827, 0.037, -0.183, 1.21), 4)
  cup(bench.at(0.708, 0.827, -0.112), porcelain)
  pencilCup(bench.at(0.35, 0.826, 0.057, 0, 1.24))
  plant(bench.at(-0.734, 0.825, -0.031, 0, 0.54), d.seed + 3, teal)
  easel(back.at(half - 0.668, 0.018, 1.212, -0.62, 0.867))
  const corner = -stair
  // A portfolio left open by the cart, with loose prints, a masking tape
  // roll and a pencil across the study. The landing stays unobstructed.
  const folio = k.at(corner * (half - 1.681), 0.031, depth / 2 - 0.471, -corner * 0.292)
  folio.box(0, 0, 0, 0.703, 0.028, 0.426, 0x744332, s.wood)
  folio.box(0, 0.019, 0, 0.655, 0.022, 0.393, paper)
  const sheet = folio.at(-0.09, 0.043, 0.008, -0.254)
  sheet.box(0, 0, 0, 0.583, 0.011, 0.396, porcelain)
  sheet.face(-0.085, 0.007, 0, 0.317, 0.327, s.landscape, 0xffffff, 1, -PI / 2)
  sheet.rod([0.067, 0.021, 0.126], [0.217, 0.021, -0.133], 0.009, red)
  folio.ring(0.274, 0.068, 0.099, 0.064, 0.03, honey)
  notebook(folio.at(0.426, 0.008, -0.132, 0.604, 0.872), teal)
  artCart(k.at(corner * (half - 0.768), 0.02, depth / 2 - 0.64, -corner * 0.659, 0.86))
  plant(k.at(-half + 0.411, 0.019, -depth / 2 + 1.373, 0, 0.843), d.seed, 0xc9764c)
  rug(k.at(-0.118, 0, depth > 6 ? 1.225 : 0.397, -0.118), Math.min(3.29, width * 0.44), 2.192)
}

export function pencilCup(k: Kit) {
  k.cyl(0, 0.071, 0, 0.073, 0.142, teal, k.surfaces.metal, 0.92)
  k.cyl(0, 0.145, 0, 0.064, 0.009, ink)
  for (let i = 0; i < 5; i++) {
    const angle = i * 2.41
    const pencil = k.at(0.04 * Math.sin(angle), 0.131, 0.04 * Math.cos(angle), angle, 1, 0, i * 0.15 - 0.272)
    pencil.cyl(0, 0.041, 0, 0.011, 0.159 + 0.016 * (i % 3), swatches[i]!)
    pencil.cyl(0, 0.137 + 0.008 * (i % 3), 0, 0.011, 0.035, 0xfee1ab, k.surfaces.wood, 0.03)
  }
}

export function notebook(k: Kit, tint: number) {
  k.box(0, 0.005, 0, 0.298, 0.011, 0.384, tint)
  const sheet = k.at(-0.008, 0.015, -0.014, -0.127)
  sheet.box(0, 0, 0, 0.28, 0.008, 0.344, porcelain)
  for (let i = 0; i < 4; i++) {
    sheet.box(0, 0.006, i * 0.031, 0.204 - 0.012 * (i % 3), 0.002, 0.006, 0x998771)
    sheet.box(i * 0.049 - 0.073, 0.006, -0.092, 0.041, 0.002, 0.066, swatches[i + 1]!)
  }
  k.rod([-0.123, 0.032, 0.112], [0.006, 0.032, -0.083], 0.009, red)
}
