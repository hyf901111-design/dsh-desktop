import * as T from 'three'
import { type Parcel } from './hills-park'
import { disposeScene } from './hills-kit'
import { houseScale, type HomeDesign } from './home-design'
import { Kit, PI, sides, random } from './kit'
import {
  amber,
  barrelChair,
  booksRow,
  cup,
  gold,
  ink,
  laptop,
  plant,
  porcelain,
  slats,
  stack,
  tree,
  walnut,
} from './props'
import { wallShelf } from './library-shelf'
import type { Surfaces } from './surfaces'
import { model } from './figure'
import { animate } from './motion'

const linen = 0xfff3d8,
  brass = 0xcca162,
  clear = 0x92c2cb
const { sin, cos } = Math

type Room = HomeDesign['rooms'][number]
function lamp(k: Kit, h: number, color = linen) {
  const s = k.surfaces
  k.cyl(0, 0.047, 0, 0.189, 0.071, brass, s.metal, 1, 22)
  k.cyl(0, h / 2, 0, 0.024, h, brass, s.metal)
  k.cyl(0, h, 0, 0.259, 0.274, color, s.fabric, 0.796, 24)
  k.cyl(0, h - 0.132, 0, 0.249, 0.014, amber, s.light, 1, 24)
  k.cyl(0, h + 0.139, 0, 0.185, 0.011, linen, s.light, 1, 24)
  k.face(0, h, 0.267, 1.106, 1.115, s.halo, 0xffb762, 0.67)
}

function windows(k: Kit, d: HomeDesign, w: number, night: boolean) {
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

function bedroom(k: Kit, room: Room, d: HomeDesign, night: boolean) {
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

function kitchen(k: Kit, room: Room, d: HomeDesign) {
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

export const shelfMiddle = wallShelf.base + wallShelf.step * 3
const shelfInset = 0.148
function bookcase(k: Kit, d: HomeDesign) {
  const s = k.surfaces
  const { base, step, face } = wallShelf
  const unit = k.at(0, 0, shelfInset)
  unit.box(0, 1.576, 0.017, 3.804, 3.152, 0.083, 0x633d2c, s.wood)
  unit.box(0, 0.336, 0.231, 3.824, 0.665, 0.463, d.wood, s.wood)
  for (let i = 0; i < 6; i++) {
    const door = unit.at((i - 2.5) * 0.617, 0, 0.474)
    door.box(0, 0.347, 0, 0.587, 0.517, 0.026, d.trim, s.wood)
    door.box(0, 0.347, 0.019, 0.515, 0.434, 0.011, d.wood, s.wood)
    door.cyl(0, 0.419, 0.049, 0.036, 0.063, brass, s.metal)
  }
  for (const side of sides) {
    unit.box(side * 1.879, 1.87, 0.252, 0.091, 2.498, 0.475, d.wood, s.wood)
    unit.box(side * 1.817, 1.87, 0.476, 0.022, 2.456, 0.028, brass, s.metal)
  }
  for (let i = 0; i <= 5; i++) {
    const y = base + i * step
    unit.box(0, y - 0.026, face / 2, 3.765, 0.052, face, d.wood, s.wood)
    unit.box(0, y - 0.031, face + 0.009, 3.74, 0.049, 0.021, 0xe1b67f, s.wood)
    unit.box(0, y - 0.06, face - 0.06, 3.67, 0.013, 0.021, 0xffdfa1, s.light)
    if (i === 5) continue
    const row = unit.at(0, y, 0.266)
    if (i === 2 || i === 3) {
      // Leave the two central rows for the real shared folders. Their covers
      // are issued by the host, never baked into a texture or sent to the scene.
      for (const side of sides) booksRow(row.at(side < 0 ? -1.749 : 0.891, 0, 0, 0, 1.073), 13, d.seed + i)
    } else {
      for (let j = -2; j <= 2; j++) {
        const bay = row.at(j * 0.696, 0, 0)
        if ((j + i + d.gallery + 10) % 4 === 0) {
          if (j === 0 || j === -2) plant(bay.at(0, 0, 0, 0, 0.246), d.seed + j)
          else stack(bay, 6)
        } else booksRow(bay.at(-0.294, 0, 0, 0, 1.164), 9, d.seed + i + j)
      }
    }
  }
  unit.box(0, 3.091, 0.251, 3.96, 0.144, 0.569, d.trim, s.wood)
  unit.box(0, 3.041, 0.542, 3.777, 0.026, 0.025, amber, s.light)
}
function study(k: Kit, room: Room, d: HomeDesign) {
  const s = k.surfaces
  bookcase(k, d)
  const desk = k.at(0.421 * d.living, 0, room.d - 0.914, -0.107 * d.living)
  desk.box(0, 0.029, 0, 2.595, 0.046, 1.75, d.accent, s.carpet)
  for (const side of sides) desk.box(0.926 * side, 0.418, 0, 0.111, 0.786, 0.787, d.trim, s.wood)
  desk.box(0, 0.827, 0, 2.359, 0.136, 0.989, d.wood, s.wood)
  desk.box(0, 0.907, 0, 1.303, 0.024, 0.653, d.cloth, s.fabric)
  laptop(desk.at(-0.054, 0.931, 0, PI))
  stack(desk.at(0.774, 0.901, 0.181), 3)
  cup(desk.at(-0.765, 0.894, 0.202))
  lamp(desk.at(-0.874, 0.895, -0.275, 0, 0.721), 0.618)
  barrelChair(desk.at(0.01, 0.047, -0.858, 0.146), d.cloth)
  plant(k.at(-d.living * 1.41, 0, 1.273, 0, 1.08), d.seed)
}

function lounge(k: Kit, d: HomeDesign) {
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

function music(k: Kit, d: HomeDesign) {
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

function dining(k: Kit, d: HomeDesign) {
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

function livingSpace(k: Kit, d: HomeDesign, night: boolean) {
  const s = k.surfaces
  const facing = d.living
  const center = d.depth / 2 - 2.478
  // Reserve the central aisle and threshold for the resident. Both wings can
  // accommodate a dining room or music room without touching the study door.
  lounge(k.at(facing * d.width * 0.261, 0, center, facing * (d.gallery === 3 ? -PI / 2 : 0), 0.942), d)
  if (d.sideStudy) {
    const wall = d.libraryWall
    const side = k.at(wall.x, 0, wall.z, wall.yaw)
    study(side, { ...d.study, d: 4.13 }, d)
    side.box(0, 0.007, 2.1, 4.21, 0.018, 4.17, d.seed % 2 ? 0x956847 : 0xdfbf9e, s.wood)
    for (const i of sides) {
      side.box(i * 1.54, 0.52, 4.148, 1.139, 1.023, 0.156, d.wall)
      side.box(i * 1.54, 1.069, 4.148, 1.168, 0.104, 0.214, d.wood, s.wood)
    }
    for (let i = -3; i <= 3; i++) {
      side.box(1.54 + i * 0.136, 1.756, 4.148, 0.081, 1.42, 0.11, d.wood, s.wood)
    }
    const wallSeat = k.at(facing * (d.width / 2 - 0.123), 0, center, (-facing * PI) / 2)
    windows(wallSeat, d, 3.163, night)
    plant(wallSeat.at(facing * 1.754, 0, 0.551), d.seed)
    return
  }
  const wing = k.at(-facing * d.width * 0.251, 0, center)
  const edge = k.at(-facing * (d.width / 2 - 0.119), 0, center, (facing * PI) / 2)
  if (d.gallery === 1) {
    music(edge.at(0, 0, 0.424, 0, 1.41), d)
    wing.cyl(0, 0.024, 0, 1.53, 0.044, d.accent, s.carpet, 1, 46)
    barrelChair(wing.at(facing * 0.526, 0.043, 0.466, -facing * 1.84, 1.47), linen)
    lamp(wing.at(-facing * 0.08, 0.04, 1.496), 1.831)
    stack(wing.at(-facing * 0.076, 0.08, -0.686, 0, 1.56), 5)
  } else dining(wing, d)
  for (const side of sides) {
    const wall = k.at(side * (d.width / 2 - 0.113), 0, center, (-side * PI) / 2)
    if (side === facing) {
      windows(wall, d, 3.293, night)
      plant(wall.at(facing * 1.755, 0, 0.53), d.seed)
    } else {
      slats(wall.at(0, 1.476, 0), 3.852, 2.984, 0.116, d.wood)
      wall.box(0, 2.052, 0.094, 1.817, 1.062, 0.126, ink)
      wall.box(0, 2.052, 0.162, 1.742, 0.994, 0.024, linen)
      wall.face(0, 2.056, 0.177, 1.559, 0.828, d.gallery === 0 ? s.print : d.gallery === 1 ? s.moon : s.landscape)
      if (d.gallery !== 1) {
        wall.box(0, 0.497, 0.332, 3.61, 0.75, 0.608, d.wood, s.wood)
        wall.box(0, 0.879, 0.339, 3.706, 0.079, 0.656, linen, s.stone)
        for (let i = -2; i <= 2; i++) {
          wall.box(i * 0.711, 0.5, 0.645, 0.678, 0.66, 0.035, d.cloth, s.wood)
          wall.box(i * 0.711, 0.648, 0.668, 0.206, 0.023, 0.021, brass, s.metal)
        }
        stack(wall.at(-1.3, 0.929, 0.344), 5)
        plant(wall.at(1.28, 0.927, 0.38, 0, 0.62), d.seed)
      }
    }
  }
  tree(k.at(-facing * (d.width / 2 - 0.824), 0, d.depth / 2 - 0.659, 0, 0.811), d.seed)
  k.shadow(0, 0.031, center, 1.32, 1.115)
  k.box(0, 0.036, d.depth / 2 - 0.469, 1.872, 0.049, 0.816, d.cloth, s.carpet)
}

export function interior(parcel: Parcel, s: Surfaces, night: boolean) {
  const { home, plot, center, design: d } = parcel
  const structure = Kit.build('residence', s, (k) => {
    const w = d.width,
      depth = d.depth
    const r = random(d.seed)
    k.box(0, -0.077, 0, w + 0.144, 0.139, depth + 0.129, d.trim, s.wood)
    for (let i = 0; i < 28; i++) {
      const board = k.at(0, 0, depth * ((i + 0.5) / 28 - 0.5))
      board.box(
        0,
        -0.061,
        0,
        w,
        0.122,
        depth / 28 - 0.008,
        d.seed % 3 ? 0xd2a576 : 0xad815d,
        s.wood,
        0.91 + 0.147 * r(),
      )
    }
    k.box(0, 1.579, -depth / 2, w + 0.184, 3.16, 0.164, d.wall)
    k.box(0, 3.156, -depth / 2, w + 0.21, 0.095, 0.243, d.wood, s.wood)
    for (const side of sides) {
      const wall = k.at((side * w) / 2, 0, 0)
      wall.box(0, 1.58, 0, 0.149, 3.159, depth, d.wall)
      wall.box(0, 0.107, 0, 0.169, 0.211, depth, d.trim, s.wood)
      wall.box(0, 3.146, 0, 0.232, 0.121, depth, d.wood, s.wood)
      wall.box(side * (1.11 - w / 4), 0.32, depth / 2, w / 2 - 2.22, 0.636, 0.159, d.wall)
      wall.box(side * (1.11 - w / 4), 0.662, depth / 2, w / 2 - 2.21, 0.082, 0.221, d.wood, s.wood)
    }
    for (const [i, room] of d.rooms.entries()) {
      const part = k.at(room.x, 0, -depth / 2)
      if (i > 0) {
        const length = Math.max(room.d, d.rooms[i - 1]!.d)
        part.box(-room.w / 2, 1.517, length / 2, 0.142, 3.034, length, d.wall)
        part.box(-room.w / 2, 3.045, length / 2, 0.196, 0.12, length + 0.033, d.wood, s.wood)
      }
      if (room.kind === 'bed') bedroom(part, room, d, night)
      if (room.kind === 'kitchen') kitchen(part, room, d)
      if (room.kind === 'study') {
        if (d.sideStudy) {
          windows(part.at(0, 0, 0.088), d, 2.812, night)
          if (d.gallery === 1) {
            music(part.at(-0.387, 0, 0.692, 0.133, 1.235), d)
            lamp(part.at(1.297, 0, 0.625), 1.823)
            plant(part.at(1.329, 0, room.d - 0.644), d.seed)
          } else dining(part.at(0, 0, room.d * 0.53, 0, 0.782), d)
        } else study(part, room, d)
      }
      if (room.kind === 'kitchen' && d.style % 2 === 0) continue
      if (room.kind === 'study' && d.sideStudy) continue
      for (const side of sides) {
        part.box(side * (room.w / 4 + 0.362), 0.42, room.d, room.w / 2 - 0.725, 0.84, 0.127, d.wall)
        part.box(side * (room.w / 4 + 0.362), 0.861, room.d, room.w / 2 - 0.67, 0.085, 0.179, d.wood, s.wood)
      }
    }
    livingSpace(k, d, night)
  })
  const host = model(home)
  host.actor.pose.z = d.depth / 2 - 2.478
  host.actor.pose.yaw = -d.living * 0.142
  structure.add(host.rig.mesh)
  structure.position.copy(center)
  structure.rotation.y = plot.yaw
  structure.scale.setScalar(houseScale)
  const wall = d.libraryWall
  const offset = shelfInset + wallShelf.face
  const focus = structure.localToWorld(
    new T.Vector3(wall.x + sin(wall.yaw) * offset, shelfMiddle, wall.z + cos(wall.yaw) * offset),
  )
  const shelfYaw = plot.yaw + wall.yaw
  const animateOwner = (t: number) => animate(host.rig, host.style, host.actor, t)
  animateOwner(0)
  return {
    structure,
    focus,
    shelfYaw,
    animateOwner,
    dispose() {
      host.dispose()
      disposeScene(structure)
    },
  }
}
