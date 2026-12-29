import {
  columns,
  rows,
  footprint,
  furnishings,
  type Award,
  type Furnishing,
  type FloorPlan,
  type Piece,
} from '../../../src/shared/town-floor'
import { Kit, PI, sides } from './kit'
import { barrelChair, cup, ink, laptop, plant, porcelain, stack } from './props'
import { lamp, music, study, windows } from './hills-furniture'
import { cabinet } from './hills-collection'
import type { HomeDesign } from './home-design'

const ivory = 0xefe5d1,
  brass = 0xc49050

// Floor plans use grid coordinates. Renderers (and the click targets for
// visitors) share this transform, so a remodel never mirrors a cabinet.
export function placement(p: Piece, d: HomeDesign) {
  const { w, h } = footprint(p)
  const dx = d.width / columns,
    dz = d.depth / rows
  return {
    x: (p.x + w / 2 - columns / 2) * dx,
    z: (p.y + h / 2 - rows / 2) * dz,
    yaw: (-p.turn * Math.PI) / 2,
    scale: Math.min(1.15, Math.min(dx, dz) * 1.933),
    w: w * dx,
    h: h * dz,
    length: p.turn % 2 ? h * dz : w * dx,
  }
}
export function partition(kind: Furnishing) {
  return ['wall', 'panel', 'door', 'glass', 'lattice'].includes(kind)
}
function divider(k: Kit, d: HomeDesign, kind: Furnishing, w: number) {
  const s = k.surfaces
  const h = kind === 'panel' ? 1.193 : 2.527
  if (kind === 'wall' || kind === 'panel') k.box(0, h / 2, 0, w, h, 0.122, d.wall)
  else if (kind === 'door') {
    for (const e of sides) k.box(e * (w / 4 + 0.251), h / 2, 0, w / 2 - 0.5, h, 0.13, d.wall)
    k.box(0, 2.347, 0, 1.01, 0.362, 0.146, d.wood, s.wood)
    for (const e of sides) k.box(0.501 * e, 1.106, 0, 0.092, 2.214, 0.167, d.wood, s.wood)
  } else if (kind === 'glass') {
    k.box(0, h / 2, 0, w, h, 0.052, 0x5098ad, s.frost)
    for (let i = -2; i <= 2; i++) k.box(i * w * 0.244, h / 2, 0, 0.047, h, 0.087, ink, s.metal)
    k.box(0, 1.769, 0, w, 0.043, 0.071, ink, s.metal)
  } else {
    const n = Math.floor(w / 0.171)
    for (let i = 0; i < n; i++) k.box(((i + 0.5) / n - 0.5) * w, h / 2, 0, 0.087, h, 0.117, d.wood, s.wood)
  }
  const trim = kind === 'glass' ? ink : d.wood
  k.box(0, h, 0, w + 0.02, 0.087, 0.189, trim, s.wood)
  if (kind !== 'door') k.box(0, 0.065, 0, w, 0.139, 0.177, trim, s.wood)
}

function textile(k: Kit, d: HomeDesign, bed: boolean) {
  const s = k.surfaces
  if (bed) {
    k.round(0, 0.25, 0, 1.935, 0.414, 2.266, 0.054, d.wood, s.wood)
    k.round(0, 0.645, -1.089, 1.936, 1.181, 0.157, 0.05, d.cloth, s.fabric)
    k.round(0, 0.493, 0.033, 1.836, 0.237, 2.096, 0.066, ivory, s.fabric)
    for (const e of sides) k.round(e * 0.457, 0.701, -0.674, 0.812, 0.179, 0.52, 0.089, 0xfff6de, s.fabric)
    k.round(0, 0.605, 0.411, 1.915, 0.28, 1.481, 0.073, d.cloth, s.fabric)
    k.box(0, 0.755, 0.741, 1.912, 0.037, 0.378, d.accent, s.fabric)
    return
  }
  k.round(0, 0.328, 0, 2.86, 0.371, 0.931, 0.091, d.cloth, s.fabric)
  k.round(0, 0.691, -0.35, 2.862, 0.671, 0.239, 0.086, d.cloth, s.fabric)
  for (let i = -1; i <= 1; i++) {
    k.round(i * 0.814, 0.525, 0.08, 0.779, 0.174, 0.719, 0.068, d.cloth, s.fabric)
    k.at(i * 0.814, 0.736, -0.218, 0, 1, -0.119).round(0, 0, 0, 0.784, 0.481, 0.197, 0.084, d.cloth, s.fabric)
  }
  for (const e of sides) {
    for (const f of sides) k.cyl(e * 1.244, 0.123, f * 0.311, 0.051, 0.224, d.wood, s.wood)
    k.round(e * 1.325, 0.604, 0, 0.213, 0.456, 0.933, 0.062, d.cloth, s.fabric)
    k.at(e * 0.985, 0.754, 0.024, 0, 1, -0.19, -e * 0.328).round(
      0,
      0,
      0,
      0.439,
      0.469,
      0.195,
      0.077,
      e > 0 ? d.accent : ivory,
      s.fabric,
    )
  }
}
function workbench(k: Kit, d: HomeDesign, kind: Furnishing) {
  const s = k.surfaces
  const long = kind === 'bench',
    w = long ? 2.878 : 1.881
  const top = k.at(0, 0, -0.274)
  for (const e of sides) top.box(e * (w / 2 - 0.137), 0.391, 0, 0.112, 0.783, 0.711, d.trim, s.wood)
  top.box(0, 0.801, 0, w, 0.089, 0.832, d.wood, s.wood)
  top.box(0, 0.856, 0, w * 0.658, 0.014, 0.576, d.cloth, s.fabric)
  if (long) {
    for (const i of sides) {
      const b = top.at(i * 0.53, 0.861, -0.134, -i * 0.177)
      b.box(0, 0.19, 0, 0.084, 0.341, 0.052, ink, s.metal)
      const bezel = b.bezel(0.471, 1.024, 0.638, 0.067, 0, ink)
      b.monitor('home', bezel, 0.471, 0.036, 0.956, 0.577)
      b.box(0, 0.029, 0.359, 0.677, 0.038, 0.177, 0xddd6ca)
    }
  } else laptop(top.at(0, 0.864, 0, 0, 0.78), 'home')
  stack(top.at(-w / 2 + 0.224, 0.852, -0.112, 0, 0.828), 4)
  cup(top.at(w / 2 - 0.272, 0.855, 0.072))
  barrelChair(k.at(0, 0, 0.382, PI, 0.813), d.cloth)
}

function consoleUnit(k: Kit, d: HomeDesign, kind: Furnishing) {
  const s = k.surfaces
  const records = kind === 'vinyl',
    high = kind === 'books' || kind === 'files'
  const w = kind === 'sideboard' ? 1.905 : 1.404,
    z = records ? 0.725 : 0.426,
    h = high ? 1.843 : 0.699
  k.box(0, h / 2, 0, w, h, z, d.wood, s.wood)
  if (kind === 'books') {
    for (let i = 0; i < 4; i++) {
      const row = k.at(0, 0.079 + i * 0.431, z / 2 + 0.011)
      row.box(0, 0.191, 0, w - 0.111, 0.389, 0.036, d.trim)
      for (let j = 0; j < 12; j++) {
        const height = 0.237 + 0.088 * Math.abs(Math.sin(i * 3 + j))
        row.box(
          j * 0.096 - 0.565,
          height / 2,
          0.033,
          0.085,
          height,
          0.046,
          [d.accent, d.cloth, 0xba6747, ivory, ink][(i + j * 3) % 5]!,
          s.fabric,
        )
      }
    }
  } else
    for (let i = 0; i < (high ? 5 : 2); i++) {
      const size = h / (high ? 5 : 2),
        y = (i + 0.5) * size
      k.box(0, y, z / 2, w - 0.057, size - 0.037, 0.034, high ? d.cloth : d.wood, s.wood)
      k.box(0, y + 0.061, z / 2 + 0.03, 0.234, 0.025, 0.032, brass, s.metal)
      if (high) k.box(0, y - 0.041, z / 2 + 0.022, 0.191, 0.073, 0.007, ivory)
    }
  if (records) {
    k.box(-0.238, h + 0.07, 0, 0.826, 0.139, 0.622, ink, s.lacquer)
    k.cyl(-0.292, h + 0.151, 0, 0.261, 0.024, 0x181819, s.lacquer, 1, 36)
    k.cyl(-0.292, h + 0.172, 0, 0.085, 0.016, 0xb65734, s.fabric, 1, 25)
    k.box(0.445, h + 0.309, 0, 0.374, 0.618, 0.406, d.trim, s.wood)
    const woofer = k.at(0.445, h + 0.24, 0.21, 0, 1, PI / 2)
    woofer.cyl(0, 0, 0, 0.142, 0.047, ink, s.lacquer, 1, 24)
    woofer.cyl(0, 0.012, -0.223, 0.072, 0.029, brass, s.metal, 1, 18)
  } else if (!high) {
    plant(k.at(-0.68, h, 0, 0, 0.422), d.seed)
    stack(k.at(0.47, h, 0, 0, 0.757), 4)
    k.face(0.114, h + 0.463, -0.196, 0.881, 0.598, s.print)
    k.box(0.114, h + 0.461, -0.206, 0.911, 0.629, 0.019, d.trim)
  }
}

export function furniture(
  k: Kit,
  d: HomeDesign,
  kind: Furnishing,
  plan?: FloorPlan,
  awards?: Award[],
  length = furnishings[kind][1] * 0.5,
) {
  const s = k.surfaces
  if (partition(kind)) return divider(k, d, kind, length)
  const [, a, b] = furnishings[kind]
  k.shadow(0, 0.012, 0, a * 0.673, b * 0.666)
  switch (kind) {
    case 'cabinet':
      return cabinet(k, d, plan?.display, awards)
    case 'lamp':
      return lamp(k.at(0, 0, 0, 0, 0.866), 1.739)
    case 'fig':
      return plant(k.at(0, 0, 0, 0, 0.836), d.seed, ivory)
    case 'seat':
      return barrelChair(k.at(0, 0, 0, 0, 1.022), d.cloth)
    case 'sofa':
    case 'bed':
      return textile(k, d, kind === 'bed')
    case 'books':
    case 'files':
    case 'sideboard':
    case 'vinyl':
      return consoleUnit(k, d, kind)
    case 'desk':
    case 'bench':
      return workbench(k, d, kind)
    case 'piano':
      return music(k.at(0, 0, -0.447, 0, 0.882), d)
    case 'dining':
    case 'table': {
      const dinner = kind === 'dining',
        h = dinner ? 0.706 : 0.412
      k.cyl(0, h / 2, 0, 0.165, h, d.trim, s.wood, 0.63, 22)
      k.cyl(0, 0.044, 0, 0.278, 0.084, d.wood, s.wood, 1, 24)
      k.cyl(0, h, 0, dinner ? 0.526 : 0.452, 0.073, ivory, s.stone, 1, 32)
      cup(k.at(0.186, h + 0.041, 0.107))
      if (dinner) {
        for (const sign of sides) barrelChair(k.at(sign * 0.686, 0, 0, (-sign * PI) / 2, 0.675), d.cloth)
        plant(k.at(-0.106, h + 0.04, -0.076, 0, 0.318), d.seed)
      } else stack(k.at(-0.169, h + 0.042, -0.114, 0, 0.652), 2)
      break
    }
    case 'kitchen': {
      k.box(0, 0.422, 0, 2.327, 0.841, 0.742, d.wood, s.wood)
      k.box(0, 0.89, 0, 2.383, 0.106, 0.772, ivory, s.stone)
      for (let i = -2; i <= 2; i++) {
        k.box(i * 0.456, 0.409, 0.377, 0.433, 0.727, 0.046, d.cloth, s.wood)
        k.box(i * 0.456, 0.654, 0.409, 0.189, 0.023, 0.024, brass, s.metal)
      }
      k.box(-0.563, 0.956, 0, 0.897, 0.047, 0.656, ink, s.lacquer)
      for (const sign of sides) k.ring(-0.563 + sign * 0.207, 0.99, 0, 0.151, 0.014, ivory, s.metal)
      k.box(0.638, 0.966, 0, 0.694, 0.055, 0.418, 0x697478, s.metal)
      k.box(0.638, 1.091, -0.254, 0.059, 0.319, 0.049, ink, s.metal)
      k.box(0.638, 1.234, -0.143, 0.055, 0.046, 0.268, ink, s.metal)
      break
    }
    case 'easel': {
      for (const sign of sides) k.rod([sign * 0.466, 0, 0.254], [sign * 0.044, 1.812, -0.121], 0.052, d.wood, s.wood)
      k.rod([0, 0, -0.421], [0, 1.757, -0.083], 0.053, d.wood, s.wood)
      const paint = k.at(0, 0.646, 0.187, 0, 1, -0.13)
      paint.box(0, 0.441, 0, 1.287, 0.876, 0.08, porcelain)
      paint.face(0, 0.44, 0.048, 1.182, 0.788, s.print)
      paint.box(0, 0.029, 0.056, 1.398, 0.084, 0.164, d.wood, s.wood)
      break
    }
    case 'bust': {
      k.box(0, 0.458, 0, 0.542, 0.916, 0.547, d.wood, s.wood)
      k.box(0, 0.947, 0, 0.639, 0.075, 0.631, ivory, s.stone)
      k.cyl(0, 1.038, 0, 0.182, 0.109, porcelain, s.stone)
      k.ellipsoid(0, 1.239, 0, 0.298, 0.197, 0.162, ivory, s.stone, true)
      k.cyl(0, 1.364, 0, 0.111, 0.327, ivory, s.stone)
      const head = k.at(0, 1.637, 0, 0.536)
      head.ellipsoid(0, 0, 0, 0.185, 0.245, 0.214, ivory, s.stone, true)
      head.ellipsoid(0, -0.056, 0.192, 0.052, 0.093, 0.064, ivory, s.stone, true)
      for (let j = 0; j < 12; j++)
        head
          .at(0, 0, 0, (j * PI) / 6)
          .ellipsoid(0, 0.126 + 0.041 * Math.cos((j * PI) / 6), -0.141, 0.075, 0.119, 0.092, porcelain, s.stone)
    }
  }
}

export function customRooms(
  k: Kit,
  d: HomeDesign,
  plan: FloorPlan,
  awards: Award[] | undefined,
  night: boolean,
  edit = false,
) {
  const { width: w, depth: z } = d
  const desk = k.at(-w / 4, 0, -z / 2)
  study(desk, { w: 4.06, d: Math.min(3.794, z / 2) }, d)
  desk.box(0, 0.009, z / 4, w / 2 - 0.21, 0.017, z / 2 - 0.105, d.wood, k.surfaces.wood)
  const left = k.at(-w / 2 + 0.126, 0, z / 4, PI / 2)
  if (!edit) windows(left, d, z * 0.412, night)
  if (!edit) windows(k.at(w / 2 - 0.129, 0, -z * 0.231, -PI / 2), d, z * 0.431, night)
  k.box(0, 0.021, z / 2 - 0.341, 0.985, 0.038, 0.573, d.cloth, k.surfaces.carpet)
  if (!edit)
    for (const p of plan.pieces) {
      const { x, z, yaw, scale, length } = placement(p, d)
      furniture(k.at(x, 0, z, yaw, partition(p.kind) ? 1 : scale), d, p.kind, plan, awards, length)
    }
}
