import { Kit, PI, sides } from './kit'
import { amber, barrelChair, cup, gold, ink, laptop, plant, porcelain, stack, walnut } from './props'
import type { HomeDesign } from './home-design'
import { bookcase } from './hills-bookcase'

const linen = 0xfff3d8,
  brass = 0xcca162,
  clear = 0x92c2cb
const { sin, cos } = Math

type Room = { w: number; d: number }
export function lamp(k: Kit, h: number, color = linen) {
  const s = k.surfaces
  k.cyl(0, 0.047, 0, 0.189, 0.071, brass, s.metal, 1, 22)
  k.cyl(0, h / 2, 0, 0.024, h, brass, s.metal)
  k.cyl(0, h, 0, 0.259, 0.274, color, s.fabric, 0.796, 24)
  k.cyl(0, h - 0.132, 0, 0.249, 0.014, amber, s.light, 1, 24)
  k.cyl(0, h + 0.139, 0, 0.185, 0.011, linen, s.light, 1, 24)
  k.face(0, h, 0.267, 1.106, 1.115, s.halo, 0xffb762, 0.67)
}

export function windows(k: Kit, d: HomeDesign, w: number, night: boolean) {
  const s = k.surfaces
  const h = 1.725
  k.box(0, 1.92, 0, w + 0.206, h + 0.192, 0.095, d.trim, s.wood)
  k.box(0, 1.92, 0.047, w, h, 0.042, night ? 0x294962 : clear, s.light)
  k.face(0, 1.921, 0.072, w - 0.04, h - 0.03, s.screens[3]!, night ? 0x526a96 : 0xdfefff)
  for (let i = -2; i <= 2; i++) k.box((i * w) / 4, 1.92, 0.079, 0.054, h + 0.034, 0.065, d.trim)
  k.box(0, 2.37, 0.082, w, 0.045, 0.06, d.trim)
  k.box(0, 0.995, 0.089, w + 0.3, 0.108, 0.243, porcelain, s.wood)
  k.box(0, 2.942, 0.093, w + 0.43, 0.067, 0.09, brass, s.metal)
  for (const side of sides)
    for (let i = 0; i < 4; i++) {
      const z = i % 2 ? 0.145 : 0.1
      const x = (w / 2 + 0.11 - i * 0.08) * side
      k.box(x, 1.931, z, 0.103, 1.931, 0.087, linen, s.fabric)
      k.box(x, 1.64, z + 0.044, 0.091, 0.088, 0.02, d.cloth, s.fabric)
    }
}

export function bedroom(k: Kit, room: Room, d: HomeDesign, night: boolean) {
  const s = k.surfaces
  const bed = k.at(d.gallery % 2 ? 0.29 : -0.18, 0, 0.195)
  k.box(0, 0.008, room.d * 0.5, room.w - 0.15, 0.029, room.d, 0xd8c29e, s.wood)
  windows(k.at(0, 0, 0.073), d, 2.58, night)
  bed.shadow(0, 0.045, 1.36, 3.35, 3.91)
  bed.box(0, 0.055, 1.82, 2.98, 0.042, 2.52, d.cloth, s.carpet)
  bed.round(0, 0.338, 1.393, 2.089, 0.418, 2.436, 0.103, d.wood, s.wood)
  bed.round(0, 0.612, 1.37, 2.116, 0.294, 2.516, 0.122, linen, s.fabric)
  bed.round(0, 0.639, 0.114, 2.24, 1.071, 0.145, 0.069, d.trim, s.wood)
  bed.round(0, 0.765, 1.809, 2.144, 0.185, 1.708, 0.087, d.cloth, s.fabric)
  bed.round(0, 0.823, 1.095, 2.154, 0.138, 0.26, 0.062, porcelain, s.fabric)
  for (const side of sides) {
    bed.at(0.5 * side, 0.864, 0.527, side * 0.051, 1, 0.135).round(0, 0, 0, 0.878, 0.239, 0.526, 0.108, linen, s.fabric)
    bed.box(1.388 * side, 0.288, 0.394, 0.502, 0.501, 0.52, d.wood, s.wood)
    bed.box(1.388 * side, 0.543, 0.394, 0.552, 0.081, 0.573, porcelain, s.stone)
    if (side === d.living) lamp(bed.at(1.388 * side, 0.59, 0.38, 0, 0.713), 0.493)
    else stack(bed.at(1.388 * side, 0.59, 0.38), 4)
  }
  bed.box(0, 0.881, 2.124, 2.145, 0.048, 0.564, d.accent, s.fabric)
  for (const side of sides) bed.box(1.047 * side, 0.63, 2.124, 0.059, 0.55, 0.564, d.accent, s.fabric)
  if (d.gallery === 2 || d.gallery === 3) {
    bed.round(0, 0.343, 2.998, 1.645, 0.472, 0.478, 0.108, d.accent, s.fabric)
  } else plant(k.at(-1.545, 0.025, room.d - 0.659, 0, 1.125), d.seed)
}

export function kitchen(k: Kit, room: Room, d: HomeDesign) {
  const s = k.surfaces,
    w = room.w - 0.39
  k.box(0, 0.008, room.d * 0.5, room.w - 0.11, 0.043, room.d, 0xf8ede2, s.tile)
  k.box(0, 1.388, 0.128, w, 1.88, 0.05, porcelain, s.stone)
  const count = w > 4.21 ? 6 : 5
  for (let i = 0; i < count; i++) {
    const slot = k.at(((i + 0.5 - count / 2) * w) / count, 0, 0.158)
    slot.box(0, 0.47, 0.36, w / count - 0.018, 0.846, 0.695, d.cloth, s.wood)
    slot.box(0, 0.731, 0.717, w / count - 0.193, 0.038, 0.05, brass, s.metal)
    slot.box(0, 2.253, 0.24, w / count - 0.023, 0.896, 0.443, d.wood, s.wood)
    slot.box(0, 1.803, 0.333, w / count, 0.017, 0.217, amber, s.light)
    slot.box(0.122, 2.031, 0.477, 0.032, 0.199, 0.04, brass, s.metal)
  }
  k.box(0, 0.934, 0.527, w + 0.04, 0.085, 0.784, porcelain, s.stone)
  const stove = k.at(-w * 0.25, 0.99, 0.55)
  stove.box(0, 0, 0, 1.023, 0.032, 0.588, ink)
  for (const a of sides) for (const b of sides) stove.ring(0.231 * a, 0.022, 0.132 * b, 0.103, 0.014, 0x79808c)
  const sink = k.at(w * 0.168, 0.98, 0.545)
  sink.box(0, 0, 0, 0.857, 0.042, 0.538, 0x68777c, s.metal)
  sink.box(0, 0.019, 0, 0.729, 0.019, 0.452, ink)
  sink.cyl(0, 0.211, -0.279, 0.028, 0.422, brass, s.metal)
  sink.box(0, 0.41, -0.161, 0.051, 0.05, 0.273, brass, s.metal)
  plant(k.at(w * 0.403, 0.984, 0.57, 0, 0.4), d.seed)
  if (room.d > 3.52) {
    const bar = k.at(0, 0, 2.244)
    bar.box(0, 0.524, 0, w * 0.682, 1.008, 0.821, d.wood, s.wood)
    bar.box(0, 1.033, 0, w * 0.737, 0.105, 0.925, linen, s.stone)
    for (const i of sides) {
      const stool = bar.at(i * 0.593, 0, 0.688)
      stool.cyl(0, 0.365, 0, 0.054, 0.73, d.trim, s.metal)
      stool.cyl(0, 0.067, 0, 0.223, 0.086, ink)
      stool.cyl(0, 0.741, 0, 0.233, 0.083, d.accent, s.fabric, 1, 22)
      cup(bar.at(i * 0.325, 1.091, 0), i === 1 ? d.cloth : linen)
    }
    plant(bar.at(-0.934, 1.091, -0.073, 0, 0.456), d.seed)
  }
}

export function study(k: Kit, room: Room, d: HomeDesign) {
  const s = k.surfaces
  bookcase(k, d)
  const desk = k.at(0.421 * d.living, 0, room.d - 0.914, -0.107 * d.living)
  desk.box(0, 0.029, 0, 2.595, 0.046, 1.75, d.accent, s.carpet)
  for (const side of sides) desk.box(0.926 * side, 0.418, 0, 0.111, 0.786, 0.787, d.trim, s.wood)
  desk.box(0, 0.827, 0, 2.359, 0.136, 0.989, d.wood, s.wood)
  desk.box(0, 0.907, 0, 1.303, 0.024, 0.653, d.cloth, s.fabric)
  laptop(desk.at(-0.054, 0.931, 0, PI), 'home')
  stack(desk.at(0.774, 0.901, 0.181), 3)
  cup(desk.at(-0.765, 0.894, 0.202))
  lamp(desk.at(-0.874, 0.895, -0.275, 0, 0.721), 0.618)
  barrelChair(desk.at(0.01, 0.047, -0.858, 0.146), d.cloth)
  plant(k.at(-d.living * 1.41, 0, 1.273, 0, 1.08), d.seed)
}

export function lounge(k: Kit, d: HomeDesign) {
  const s = k.surfaces
  k.box(0, 0.028, 0, 4.71, 0.052, 3.56, d.gallery === 3 ? linen : d.accent, s.carpet)
  for (const side of sides) {
    k.box(0, 0.058, side * 1.579, 4.4, 0.014, 0.053, linen, s.fabric)
    k.box(side * 2.108, 0.058, 0, 0.052, 0.014, 3.204, linen, s.fabric)
    for (let i = 0; i < 25; i++) k.box((i - 12) * 0.185, 0.031, side * 1.843, 0.045, 0.022, 0.19, linen, s.fabric)
  }
  const sofa = k.at(0, 0, -1.276)
  sofa.shadow(0, 0.061, 0, 4.46, 2.048)
  sofa.round(0, 0.346, 0, 3.29, 0.419, 1.138, 0.12, d.cloth, s.fabric)
  sofa.round(0, 0.727, -0.45, 3.23, 0.655, 0.242, 0.104, d.cloth, s.fabric)
  for (let i = -1; i <= 1; i++) {
    sofa.round(i * 0.905, 0.51, 0.065, 0.886, 0.281, 0.858, 0.104, d.cloth, s.fabric)
    sofa.at(i * 0.905, 0.796, -0.268, 0, 1, -0.154).round(0, 0, 0, 0.891, 0.521, 0.279, 0.118, d.cloth, s.fabric)
  }
  for (const side of sides) {
    sofa.round(side * 1.494, 0.595, 0, 0.264, 0.552, 1.12, 0.103, d.cloth, s.fabric)
    sofa
      .at(side * 1.083, 0.884, 0.026, side * 0.146, 1, -0.204, -0.279 * side)
      .round(0, 0, 0, 0.482, 0.465, 0.202, 0.083, side === 1 ? d.accent : linen, s.fabric)
  }
  if (d.gallery === 1 || d.gallery === 2) {
    const foot = k.at(1.258 * d.living, 0, -0.247)
    foot.round(0, 0.387, 0, 1.012, 0.51, 1.14, 0.122, d.cloth, s.fabric)
    foot.box(0, 0.653, 0, 0.989, 0.029, 0.574, linen, s.fabric)
  }
  const table = k.at(-0.19 * d.living, 0, 0.239)
  if (d.seed % 2) {
    table.cyl(0, 0.267, 0, 0.31, 0.433, d.wood, s.wood, 1.168, 24)
    table.cyl(0, 0.501, 0, 0.768, 0.09, porcelain, s.stone, 1, 32)
  } else {
    table.box(0, 0.282, 0, 1.258, 0.382, 0.684, d.wood, s.wood)
    table.round(0, 0.505, 0, 1.59, 0.111, 0.916, 0.049, porcelain, s.stone)
  }
  stack(table.at(0.35, 0.562, 0.032, -0.29), 3)
  plant(table.at(-0.345, 0.562, -0.111, 0, 0.346), d.seed, brass)
  cup(table.at(-0.205, 0.562, 0.205))
  barrelChair(k.at(-1.628 * d.living, 0.046, 0.693, -d.living * 2.18, 1.261), linen)
  lamp(k.at(1.967 * d.living, 0.036, -1.093), 1.768)
  if (d.gallery === 0) barrelChair(k.at(1.676 * d.living, 0.05, 1.034, d.living * 2.12, 1.192), linen)
}

export function music(k: Kit, d: HomeDesign) {
  const s = k.surfaces
  const color = d.seed % 2 ? ink : walnut
  k.box(0, 0.656, 0, 1.85, 1.297, 0.577, color, s.lacquer)
  k.box(0, 1.333, 0.012, 1.9, 0.078, 0.65, color, s.lacquer)
  k.box(0, 0.758, 0.411, 1.836, 0.153, 0.384, color, s.lacquer)
  for (const side of sides) k.box(side * 0.86, 0.407, 0.52, 0.089, 0.815, 0.105, color, s.wood)
  for (let i = 0; i < 28; i++) {
    k.box((i - 13.5) * 0.059, 0.862, 0.439, 0.055, 0.056, 0.289, linen)
    if (![2, 6].includes(i % 7)) k.box((i - 13) * 0.059, 0.903, 0.409, 0.035, 0.036, 0.18, ink)
  }
  k.box(0, 0.959, 0.323, 1.589, 0.015, 0.02, gold, s.metal)
  k.round(0, 0.399, 1.077, 0.995, 0.165, 0.425, 0.071, d.cloth, s.fabric)
  for (const a of sides) for (const b of sides) k.box(0.419 * a, 0.183, 1.083 + 0.142 * b, 0.069, 0.379, 0.068, color)
  plant(k.at(-0.525, 1.39, 0.017, 0, 0.489), d.seed)
}

export function dining(k: Kit, d: HomeDesign) {
  const s = k.surfaces
  k.cyl(0, 0.02, 0, 1.865, 0.044, 0xdfc8a0, s.fabric, 1, 44)
  k.cyl(0, 0.329, 0, 0.44, 0.654, d.wood, s.wood, 0.74, 18)
  if (d.gallery === 0 || d.gallery === 2) k.cyl(0, 0.74, 0, 1.16, 0.146, d.wood, s.wood, 1, 38)
  else k.round(0, 0.74, 0, 2.511, 0.143, 1.563, 0.069, d.wood, s.wood)
  for (let i = 0; i < 4; i++) {
    const round = d.gallery === 0 || d.gallery === 2
    const seat = round ? k.at(0, 0, 0, (i * PI) / 2 + 0.35) : k.at(i % 2 ? 0.618 : -0.618, 0, 0, i < 2 ? PI : 0)
    barrelChair(seat.at(0, 0.054, round ? 1.353 : 1.046, PI, 0.945), d.cloth)
    const setting = seat.at(0, 0.82, round ? 0.826 : 0.509)
    setting.cyl(0, 0.027, 0, 0.186, 0.038, linen, s.stone, 0.987, 24)
    setting.cyl(-0.23, 0.092, -0.097, 0.061, 0.158, clear, s.glass, 1.27, 12)
    setting.box(0.241, 0.018, 0.004, 0.025, 0.025, 0.293, gold, s.metal)
  }
  const vase = k.at(0.07, 0.834, -0.021)
  vase.ellipsoid(0, 0.195, 0, 0.181, 0.223, 0.181, porcelain, s.stone, true)
  for (let i = 0; i < 10; i++) {
    const x = 0.245 * sin(i * 2.4),
      z = 0.186 * cos(i * 2.4),
      y = 0.59 + 0.12 * sin(i * 5)
    vase.rod([0, 0.288, 0], [x, y, z], 0.016, 0x486b39)
    vase.ellipsoid(x, y, z, 0.118, 0.097, 0.113, i % 3 ? d.accent : linen, s.fabric, true)
  }
}
