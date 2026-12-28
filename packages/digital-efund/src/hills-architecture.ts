import type { Builder } from './hills-kit'
import { houseScale, type HomeDesign } from './home-design'
import { sides, PI } from './kit'

const cream = 0xf4ead5,
  slate = 0x354448,
  sandstone = 0xd9c0a0
const light = (b: Builder, i = 0) =>
  b.night ? [0xffe9b8, 0xffc883, 0xffdfa0, 0x40516a][i % 4]! : [0x74949b, 0x638791, 0x537483, 0x94b8bf][i % 4]!

// Each face is built in its own local plane so the backs of the villas
// across the road have the same amount of architectural detail as the fronts.
export function ribbon(b: Builder, d: HomeDesign, w: number, h: number, n: number, frame: number = d.trim) {
  b.box(0, h / 2, 0, w, h, 0.092, frame)
  const pitch = (w - 0.13) / n
  for (let i = 0; i < n; i++) {
    const pane = b.at((i - (n - 1) / 2) * pitch, 0, 0.068)
    const tint = light(b, (i + d.seed) % 4)
    pane.box(0, h * 0.513, 0, pitch - 0.06, h - 0.141, 0.048, tint, 'light')
    pane.box(
      pitch * 0.316,
      h * 0.513,
      0.027,
      pitch * 0.146,
      h - 0.144,
      0.009,
      b.night && tint !== 0x40516a ? 0xffebbf : 0x83a2aa,
    )
  }
  b.box(0, h * 0.779, 0.107, w, 0.043, 0.041, frame)
  b.box(0, 0.023, 0.101, w + 0.049, 0.081, 0.149, d.wall)
}
export function volume(
  k: Builder,
  d: HomeDesign,
  w: number,
  z: number,
  h: number,
  glass = false,
  tint: number = d.wall,
) {
  k.box(0, h * 0.5, 0, w, h, z, tint)
  k.box(0, 0.113, 0, w + 0.12, 0.226, z + 0.12, 0xb9aa96)
  for (const end of sides)
    for (const flank of [false, true]) {
      const face = flank ? k.at((end * w) / 2, 0, 0, (end * PI) / 2) : k.at(0, 0, (end * z) / 2, end === 1 ? 0 : PI)
      const length = flank ? z : w
      if (glass) ribbon(face.at(0, 0.214, 0.029), d, length - 0.215, h - 0.432, Math.max(2, Math.round(length / 1.225)))
      else {
        const n = Math.max(1, Math.round(length / 1.96)),
          pitch = length / n
        for (let i = 0; i < n; i++) {
          const bay = face.at((i - (n - 1) / 2) * pitch, 0, 0)
          const ww = Math.min(pitch * 0.616, 1.366)
          bay.box(0, h * 0.523, 0.031, ww + 0.117, h * 0.64, 0.117, d.trim)
          bay.box(0, h * 0.523, 0.098, ww, h * 0.59, 0.026, light(k, (i + d.gallery) % 4), 'light')
          bay.box(0, h * 0.523, 0.119, 0.057, h * 0.6, 0.037, d.trim)
          bay.box(0, h * 0.61, 0.117, ww, 0.049, 0.046, d.trim)
          bay.box(0, h * 0.201, 0.11, ww + 0.231, 0.106, 0.181, cream)
        }
      }
    }
}
export function entry(b: Builder, d: HomeDesign, width = 1.223) {
  b.box(0, 0.071, 0.362, width + 0.749, 0.142, 0.873, 0xead9bb)
  b.box(0, 1.024, 0.18, width + 0.163, 2.046, 0.25, d.trim)
  b.box(0, 0.954, 0.329, width, 1.913, 0.08, d.wood)
  b.box(0, 1.441, 0.378, width * 0.774, 0.617, 0.039, light(b, 0), 'light')
  b.box(width * 0.334, 0.825, 0.396, 0.042, 0.411, 0.104, 0xe2a645)
  b.box(0, 2.086, 0.236, width + 0.279, 0.109, 0.411, d.wall)
  b.light(0, 0.182, 0.965, 3.54, 2.884)
}
export function railing(b: Builder, w: number, wood: number) {
  b.box(0, 0.549, 0, w, 0.064, 0.096, wood)
  const n = Math.ceil(w / 0.392)
  for (let i = 0; i <= n; i++) b.box(w * (i / n - 0.5), 0.267, 0, 0.043, 0.536, 0.047, wood)
}
export function hip(k: Builder, d: HomeDesign, w: number, z: number, h: number) {
  k.box(0, 0.096, 0, w + 0.34, 0.201, z + 0.34, d.trim)
  k.box(0, 0.227, 0, w + 0.43, 0.073, z + 0.43, cream)
  k.shape('hip', 0, 0.258, 0, w + 0.446, h, z + 0.446, d.roof)
  k.box(0, h + 0.235, 0, (w + 0.446) * 0.523, 0.135, 0.151, d.trim)
  for (const s of sides)
    for (let i = 1; i < 5; i++)
      k.box(
        0,
        0.253 + (h * i) / 5,
        s * (z + 0.455) * (0.5 - i / 10),
        (w + 0.446) * (1 - i * 0.102),
        0.046,
        0.051,
        d.trim,
      )
}
export function flue(k: Builder, h: number, tint: number) {
  k.box(0, h / 2, 0, 0.58, h, 0.7, tint)
  k.box(0, h, 0, 0.751, 0.162, 0.854, cream)
  for (const x of [-0.143, 0.143]) k.post(x, h + 0.196, 0, 0.109, 0.248, slate)
}
export function roofBed(b: Builder, w: number, h = 0.34) {
  b.box(0, h * 0.5, 0, w, h, 0.474, 0xc8b198)
  const n = Math.round(w / 0.39)
  for (let i = 0; i < n; i++)
    b.orb(((i - (n - 1) / 2) * w) / n, h + 0.132, 0, 0.29, 0.279, 0.282, i % 2 ? 0x618354 : 0x386746)
}

// Low tiled wings wrap a recessed garden and a shaded arcade.
function patio(k: Builder, d: HomeDesign, w: number, z: number) {
  const wing = 2.657,
    archWidth = (w - 2 * wing) / 2
  for (const s of sides) {
    const side = k.at((s * (w - wing)) / 2, 0, 0, PI / 2)
    volume(side, d, z, wing, 2.499)
    hip(side.at(0, 2.473, 0), d, z, wing, 1.064)
  }
  const bridge = k.at(0, 0, z * 0.13)
  volume(bridge, d, w - 2 * wing + 0.058, z * 0.43, 2.356)
  hip(bridge.at(0, 2.355, 0), d, w - 2 * wing, z * 0.434, 0.853)
  const arcade = k.at(0, 0, z * 0.345)
  entry(arcade, d)
  for (let i = -1; i <= 1; i++) {
    const p = arcade.at(i * archWidth * 0.757, 0, 0.659)
    p.post(0, 0.965, 0, 0.081, 1.931, cream)
    p.box(0, 0.214, 0, 0.218, 0.411, 0.218, sandstone)
    p.box(0, 1.941, 0, 0.274, 0.212, 0.274, cream)
  }
  arcade.box(0, 2.076, 0.453, 2 * archWidth + 0.04, 0.135, 1.013, d.roof)
  const courtyard = k.at(0, 0.17, -z * 0.344)
  courtyard.shape('disc', 0, 0.049, 0, 0.882, 0.15, 0.874, 0xc19670)
  courtyard.shape('disc', 0, 0.142, 0, 0.759, 0.075, 0.754, 0x65babc, 'light')
  courtyard.post(0, 0.401, 0, 0.137, 0.573, cream)
  courtyard.shape('disc', 0, 0.677, 0, 0.468, 0.147, 0.462, cream)
  flue(k.at(-d.living * (w / 2 - 0.732), 2.565, -z * 0.269), 1.652, sandstone)
}

// A long, offset upper floor cantilevers above a shaded open terrace.
function cantilever(k: Builder, d: HomeDesign, w: number, z: number) {
  const s = d.living,
    a = w * 0.632
  volume(k.at((-s * (w - a)) / 2, 0, 0), d, a, z, 2.386, true)
  volume(k.at((s * a) / 2, 0, -z * 0.194), d, w - a, z * 0.61, 2.372, true, d.wood)
  const top = k.at(0, 2.424, 0)
  top.box(0, 0, 0, w + 0.73, 0.26, z + 0.731, cream)
  const band = top.at(s * 0.399, 0, -z * 0.07)
  volume(band, d, w * 0.853, z * 0.531, 2.311, true, d.wood)
  band.box(0, 2.377, 0, w * 0.883, 0.195, z * 0.531 + 0.73, slate)
  band.box(0, 2.482, 0, w * 0.916, 0.137, z * 0.531 + 0.911, cream)
  roofBed(band.at(0, 2.54, -z * 0.21), w * 0.795)
  for (let i = 0; i < 4; i++) band.box(w * (-0.284 + i * 0.146), 2.608, 0, w * 0.123, 0.046, 1.29, 0x385676)
  band.box(-s * w * 0.338, 1.82, 0, 0.593, 3.621, z * 0.825, d.trim)
  for (let i = 0; i < 9; i++) {
    const x = s * (w * 0.461 - i * 0.145)
    top.box(x, 1.24, z * 0.211, 0.065, 2.329, 0.247, d.wood)
  }
  railing(top.at(0, 0.132, z * 0.515), w * 0.954, slate)
  for (const x of sides) k.post(x * w * 0.469, 1.212, z * 0.47, 0.081, 2.395, slate)
  entry(k.at(0, 0, z / 2), d)
}

// Steep paired gables over two independent wings. Dark shingles, cedar ribs
// and a glazed link on the alpine plan; cream limewash on the Tudor house.
function pairedGables(k: Builder, d: HomeDesign, w: number, z: number) {
  const tudor = d.form === 'tudor'
  const bay = w * 0.351,
    stone = tudor ? 0xefe2c6 : d.wood
  for (const s of sides) {
    const h = tudor ? 3.612 : 1.634,
      rise = (tudor ? 1.94 : 3.456) + (s === d.porch ? 0.243 : -0.238)
    const x = s * (w - bay) * 0.5
    const b = k.at(x, 0, 0)
    b.box(0, h * 0.5, 0, bay, h, z, stone)
    b.box(0, 0.145, 0, bay + 0.13, 0.29, z + 0.172, 0xa49786)
    b.at(0, h, 0, PI / 2).shape('gable', 0, 0, 0, z + 0.407, rise, bay + 0.319, d.roof)
    const half = bay * 0.5 + 0.156
    const slope = Math.atan2(rise, half)
    for (const i of sides) {
      const slant = b.at(i * half * 0.5, h + rise * 0.5, 0, 0, 1, 0, -slope * i)
      slant.box(0, 0.039, 0, Math.hypot(rise, half) + 0.232, 0.142, z + 0.467, d.roof)
      for (let f = 0; f < 9; f++)
        slant.box(
          0,
          0.127,
          (f / 8 - 0.5) * (z + 0.412),
          Math.hypot(rise, half) + 0.243,
          0.047,
          0.042,
          tudor ? 0x422e2b : slate,
        )
      const wall = b.at(0, 0, i * (z * 0.5 + 0.231), i === 1 ? 0 : PI)
      wall.at(0, h, 0, PI / 2).shape('gable', 0, 0, 0, 0.041, rise - 0.051, bay + 0.207, stone)
      if (tudor) {
        wall.box(0, h / 2, -0.111, bay, h, 0.266, stone)
        for (let a = -1; a <= 1; a++) wall.box(a * (bay / 2 - 0.038), h / 2, 0.069, 0.132, h, 0.104, 0x51342a)
        for (const y of [0.114, 1.866, 3.59]) wall.box(0, y, 0.065, bay, 0.132, 0.113, 0x51342a)
        for (const y of [0.417, 2.142]) ribbon(wall.at(0, y, 0.058), d, bay * 0.592, 1.197, 3)
        for (let a = -2; a <= 2; a++) {
          const r = rise * (1 - Math.abs(a) * 0.273)
          wall.box(a * 0.368, h + r / 2, 0.042, 0.095, r, 0.091, 0x51342a)
        }
        for (const h of sides)
          wall.at(h * 0.935, 1.057, 0.126, 0, 1, 0, -0.301 * h).box(0, 0, 0, 0.082, 1.6, 0.083, 0x51342a)
      } else {
        wall.box(0, h / 2, -0.111, bay, h, 0.259, d.wood)
        ribbon(wall.at(0, 0.234, 0.068), d, bay - 0.36, h - 0.253, 3, slate)
        wall.at(0, h, 0.042, PI / 2).shape('gable', 0, 0, 0, 0.046, rise - 0.376, bay - 0.289, light(wall, 0), 'light')
        for (let a = -2; a <= 2; a++) {
          const r = (rise - 0.299) * (1 - Math.abs(a) * 0.336)
          wall.box(a * (bay - 0.286) * 0.167, h + r / 2, 0.104, 0.079, r, 0.113, slate)
        }
        wall.box(0, h + 0.17, 0.116, bay - 0.289, 0.079, 0.108, slate)
        wall.box(0, h + rise * 0.433, 0.113, bay * 0.529, 0.071, 0.101, slate)
      }
      const flank = b.at(s * bay * 0.5, 0, i * z * 0.237, (s * PI) / 2)
      ribbon(flank.at(0, 0.329, 0), d, z * 0.336, tudor ? 2.676 : 1.051, 2)
    }
  }
  const middle = k.at(0, 0, 0.076)
  volume(middle, d, w - 2 * bay - 0.03, z * 0.513, 2.43, true)
  middle.box(0, 2.452, 0, w - 2 * bay + 0.205, 0.173, z * 0.627, d.trim)
  entry(middle.at(0, 0, z * 0.255), d)
  flue(k.at(d.porch * (w * 0.5 - 0.958), 2.08, -z * 0.227), 3.647, 0xb37856)
}

function bow(k: Builder, d: HomeDesign, r: number, h: number) {
  k.shape('disc', 0, h / 2, 0, r, h, r, d.wall)
  for (let i = -4; i <= 4; i++) {
    const s = k.at(0, 0, 0, i * 0.36).at(0, 0, r - 0.011)
    s.box(0, h * 0.527, 0, r * 0.335, h * 0.56, 0.067, slate)
    s.box(0, h * 0.527, 0.049, r * 0.307, h * 0.511, 0.043, light(k, i + 4), 'light')
  }
  for (const y of [0.141, h * 0.219, h * 0.842, h]) k.shape('disc', 0, y, 0, r + 0.133, 0.125, r + 0.132, d.wall)
}
function streamline(k: Builder, d: HomeDesign, w: number, z: number) {
  const sign = d.living
  for (let i = 0; i < 2; i++) {
    const foot = k.at(0, 2.392 * i, -i * 0.332)
    const width = w - i * 1.186,
      length = z - i * 0.996
    volume(foot, d, width, length, 2.312, true)
    const radius = width * 0.214
    bow(foot.at(sign * (width / 2 - radius), 0, length / 2 - 0.457), d, radius, 2.362)
    foot.box(0, 2.368, 0, width + 0.382, 0.195, length + 0.357, cream)
    for (const s of sides) foot.box(0, 2.133, s * length * 0.502, width + 0.203, 0.082, 0.385, 0x619699)
  }
  const pent = k.at(-sign * w * 0.209, 4.841, -0.471)
  pent.shape('disc', 0, 0.421, 0, 1.386, 0.806, 1.389, d.wall)
  pent.shape('disc', 0, 0.81, 0, 1.489, 0.109, 1.489, slate)
  pent.shape('dome', 0, 0.866, 0, 1.127, 0.466, 1.127, 0x72a6ab)
  for (let i = -2; i <= 2; i++)
    k.box(-sign * (w * 0.293 + i * 0.184), 2.686, z * 0.293, 0.087, 5.351 - 0.153 * Math.abs(i), 0.194, sandstone)
  entry(k.at(0, 0, z * 0.5), d)
}
function pavilion(k: Builder, d: HomeDesign, w: number, z: number) {
  const timber = d.form === 'teaHouse'
  const lower = k.at(0, 0, 0.144)
  volume(lower, d, w - 0.47, z - 0.51, 2.077, true, timber ? d.wood : 0xaf825c)
  const over = lower.at(0, 2.067, 0)
  hip(over, d, w + 0.181, z + 0.348, timber ? 0.841 : 0.725)
  const upper = over.at(-d.living * w * 0.117, 0.732, -0.382)
  const span = w * 0.572
  volume(upper, d, span, z * 0.413, 0.863, true, d.trim)
  hip(upper.at(0, 0.774, 0), d, span + 0.465, z * 0.498, timber ? 0.831 : 0.596)
  for (const end of sides) {
    for (let i = 0; i <= 6; i++) {
      const post = lower.at((i / 6 - 0.5) * (w - 0.286), 0, (end * (z - 0.314)) / 2)
      post.box(0, 1.071, 0, 0.153, 2.122, 0.162, d.trim)
      if (timber) {
        post.box(0, 1.955, 0, 0.518, 0.191, 0.379, d.wood)
        post.box(0, 0.273, 0, 0.207, 0.546, 0.199, sandstone)
      }
    }
    for (let i = 0; i < 3; i++) lower.box(0, 0.682 + i * 0.374, (end * (z - 0.036)) / 2, w - 0.49, 0.045, 0.05, d.trim)
  }
  if (!timber) {
    const p = over.at(d.living * w * 0.31, 0, 0.782)
    p.box(0, 0.958, 0, 1.047, 2.013, 0.847, 0xbc8c69)
    p.box(0, 1.963, 0, 1.205, 0.14, 1.102, cream)
  }
  entry(lower.at(0, 0, z * 0.5 - 0.177), d)
}

function mansard(k: Builder, d: HomeDesign, w: number, z: number) {
  volume(k, d, w, z, 2.095)
  k.box(0, 2.052, 0, w + 0.239, 0.172, z + 0.186, sandstone)
  volume(k.at(0, 2.113, 0), d, w - 0.181, z - 0.19, 1.925)
  const roof = k.at(0, 4.01, 0)
  roof.box(0, 0.116, 0, w + 0.492, 0.218, z + 0.486, cream)
  roof.shape('mansard', 0, 0.221, 0, w + 0.351, 1.596, z + 0.331, d.roof)
  roof.box(0, 1.835, 0, w * 0.781, 0.114, z * 0.764, d.trim)
  for (const side of sides) {
    for (const lateral of [false, true]) {
      const face = lateral
        ? roof.at(side * w * 0.464, 0, 0, (side * PI) / 2)
        : roof.at(0, 0, side * z * 0.467, side === 1 ? 0 : PI)
      const n = lateral ? 2 : 3
      for (let i = 0; i < n; i++) {
        const dormer = face.at((i - (n - 1) / 2) * 2.075, 0.246, 0)
        dormer.box(0, 0.51, -0.11, 0.923, 0.989, 0.957, sandstone)
        dormer.at(0, 0.956, -0.118, PI / 2).shape('gable', 0, 0, 0, 1.253, 0.365, 1.081, d.trim)
        ribbon(dormer.at(0, 0.058, 0.395), d, 0.698, 0.827, 2)
      }
    }
    flue(roof.at(side * w * 0.342, 0, -0.422), 2.046, sandstone)
  }
  const porch = k.at(0, 0, z * 0.5)
  entry(porch, d)
  for (const s of sides) {
    porch.post(s * 1.268, 1.134, 1.024, 0.146, 2.25, cream)
    porch.box(s * 1.268, 0.205, 1.024, 0.411, 0.398, 0.411, sandstone)
  }
  porch.box(0, 2.23, 0.651, 3.212, 0.183, 1.512, cream)
  railing(porch.at(0, 2.307, 1.399), 3.07, slate)
}

// A vaulted sunroom shares its crest and metal glazing bars with the
// conservatory. The coast villa instead uses whitewashed barrel roofs.
function vaulted(k: Builder, d: HomeDesign, w: number, z: number) {
  const coast = d.form === 'coast'
  const bays = coast ? 3 : 2,
    pitch = w / bays
  for (let i = 0; i < bays; i++) {
    const high = coast ? i === 1 : i === 0
    const h = coast ? (high ? 3.41 : 2.72) : high ? 2.572 : 1.954
    const b = k.at((i - (bays - 1) * 0.5) * pitch, 0, (i % 2 ? 1 : -1) * 0.099)
    volume(b, d, pitch - 0.028, z - 0.23, h, !coast)
    const r = pitch * 0.495,
      cap = coast ? (high ? 0.954 : 1.137) : high ? 1.746 : 1.266
    const metal = coast ? 0xf5f2ea : 0x35534b
    b.box(0, h, 0, pitch, 0.137, z + 0.151, metal)
    b.shape('vault', 0, h, 0, r, cap, z + 0.04, coast ? d.wall : k.night ? 0xbfae89 : 0x7097a1)
    for (let j = -4; j <= 4; j++) {
      const az = (j * PI) / 9
      if (!coast) b.box(r * Math.sin(az), h + cap * Math.cos(az), 0, 0.081, 0.072, z + 0.134, metal)
    }
    for (let j = -3; j <= 3; j++) {
      if (!coast || Math.abs(j) === 3) b.shape('vault', 0, h, j * z * 0.167, r + 0.032, cap + 0.04, 0.071, metal)
    }
    for (const s of sides) {
      const pane = b.at(0, h, s * (z / 2 + 0.061), s === 1 ? 0 : PI)
      if (!coast) {
        pane.shape('vault', 0, 0, 0, r - 0.106, cap - 0.107, 0.061, k.night ? 0xffda9e : 0x77aab5, 'light')
        for (let j = -2; j <= 2; j++)
          pane.box(
            r * 0.305 * j,
            cap * (0.5 - 0.043 * Math.abs(j)),
            0.054,
            0.065,
            cap * (1 - 0.087 * Math.abs(j)),
            0.05,
            metal,
          )
      }
    }
  }
  if (coast) {
    const turret = k.at(d.living * (w / 2 - 1.32), 0, z * 0.5 - 0.214)
    bow(turret, d, 1.287, 4.069)
    turret.shape('dome', 0, 4.105, 0, 1.331, 1.345, 1.331, d.roof)
    for (let j = -2; j <= 2; j++)
      if (j !== 0) {
        const p = k.at(j * 1.415, 0, z * 0.5 + 0.031)
        p.shape('arch', 0, 1.302, 0.072, 1.362, 2.613, 1, cream)
        p.shape('arch', 0, 1.251, 0.108, 1.083, 2.334, 1, d.roof)
        p.shape('arch', 0, 1.262, 0.132, 0.931, 2.141, 1, light(p, j + 2), 'light')
      }
  }
  entry(k.at(0, 0, z * 0.5 + 0.072), d)
}

function studio(k: Builder, d: HomeDesign, w: number, z: number) {
  const mid = d.form === 'butterfly'
  const b = k.at(0, 0, 0)
  volume(b, d, w, z, 2.466, true, d.wood)
  b.box(0, 2.468, 0, w + 0.395, 0.138, z + 0.464, d.trim)
  const count = mid ? 2 : 3
  const span = w / count
  for (let i = 0; i < count; i++) {
    const flip = mid && i === 1 ? -1 : 1
    const r = b.at((i - (count - 1) * 0.5) * span, 2.487, 0, (flip * PI) / 2)
    const h = mid ? (i ? 1.239 : 1.613) : 1.441
    const roof = mid ? d.roof : 0x597577
    r.shape('shed', 0, 0, 0, z + 0.275, h, span, mid ? d.wood : d.wall)
    ribbon(r.at(0, 0.018, -span * 0.5, -PI), d, z - 0.039, h - 0.033, 6)
    const rise = Math.atan2(h, span)
    const panel = r.at(0, h / 2 + 0.047, 0, 0, 1, rise)
    panel.box(0, 0.053, 0, z + 0.607, 0.154, Math.hypot(span, h) + 0.134, roof)
    for (let j = -4; j <= 4; j++) panel.box((j * z) / 8, 0.143, 0, 0.047, 0.043, Math.hypot(span, h) + 0.124, d.trim)
    panel.box(0, 0.072, -Math.hypot(span, h) / 2, z + 0.68, 0.196, 0.091, mid ? cream : slate)
  }
  const face = b.at(0, 0, z * 0.5)
  for (let j = 0; j < 10; j++) face.box(-d.living * (w * 0.438 - 0.194 * j), 1.26, 0.191, 0.071, 2.5, 0.155, d.wood)
  face.box(0, 2.227, 0.643, mid ? w * 0.79 : w * 0.446, 0.178, 1.41, d.trim)
  for (const i of sides) face.post(i * w * (mid ? 0.352 : 0.18), 1.124, 1.182, 0.064, 2.236, d.trim)
  entry(face, d)
  if (!mid) flue(b.at(-w * 0.312, 1.944, -z * 0.243), 2.183, 0xbd7151)
}

// The older villa, turret, roof garden and craftsman remain in the set.
// These profiles need independent footprints and roof sections.
const forms = {
  patio,
  cantilever,
  alpine: pairedGables,
  tudor: pairedGables,
  streamline,
  teaHouse: pavilion,
  prairie: pavilion,
  mansard,
  winter: vaulted,
  coast: vaulted,
  butterfly: studio,
  sawtooth: studio,
}
export function customShell(k: Builder, d: HomeDesign) {
  if (!(d.form in forms)) return false
  forms[d.form as keyof typeof forms](k, d, d.width * houseScale, d.depth * houseScale)
  return true
}
