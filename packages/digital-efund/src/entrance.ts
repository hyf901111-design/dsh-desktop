import { Kit, PI, random, sides } from './kit'
import { downlight, fronds, gold, print, slats, tree } from './props'

const clay = 0x765446,
  cream = 0xf4eee9,
  frame = 0x25272a
const signX = -8.395,
  lobbyZ = 1.678,
  doorsZ = 4.803
function wainscot(k: Kit, w: number) {
  const s = k.surfaces
  k.box(0, 1.455, 0, w, 2.91, 0.118, cream, s.paint)
  slats(k.at(0, 0.254, 0.06), w, 0.507, 0.042, 0x976d51)
  slats(k.at(0, 2.778, 0.06), w, 0.205, 0.042, 0xa37a61)
  k.box(0, 2.897, 0.095, w, 0.03, 0.061, 0xffc089, s.light, 1.59)
  k.face(0, 2.756, 0.108, w, 0.329, s.halo, 0xffb772, 1.15)
}
export function brandWall(k: Kit) {
  const s = k.surfaces,
    f = k.at(-8.898, 0, lobbyZ)
  wainscot(f, 3.822)
  const mark = f.at(0.164, 1.951, 0, 0, 0.924)
  for (let i = -1; i <= 1; i++) {
    const x = i * 1.139
    mark.face(x, 0.185, 0.064, 1.87, 1.68, s.halo, 0xfff7ec, 2.04)
  }
  // Stepped, shadowed edges give the gold mounting its depth from the side.
  mark.face(-0.008, -0.043, 0.069, 2.856, 0.621, s.brand, 0x75674e, 0.49)
  for (let j = 0; j < 13; j++)
    mark.face(
      0,
      0,
      0.074 + 0.0053 * j,
      2.861,
      0.621,
      s.brand,
      j === 12 ? 0xc59752 : j === 11 ? 0xf7daa5 : 0x826133,
      j === 11 ? 1.44 : 0.83,
    )
  f.box(0, 2.933, 0, 3.822, 0.065, 0.175, clay, s.wood)
}
export function lobbyEnd(k: Kit) {
  const s = k.surfaces
  const f = k.at(-10.807, 0, 3.259, PI / 2)
  wainscot(f, 3.135)
  for (const x of [-0.77, 0.77]) f.face(x, 2.17, 0.071, 1.789, 1.92, s.halo, 0xfff2dd, 1.74)
  f.box(0, 0.09, 0.392, 2.969, 0.18, 0.549, 0x282021)
  f.box(0, 0.258, 0.401, 3.037, 0.22, 0.726, 0x986f51, s.wood)
  // Plant, black stone and little ferns rest on a single lit plinth.
  const pot = f.at(-0.153, 0.367, 0.371)
  tree(pot.at(0, 0, 0, 0, 0.76), 35, 0x352c26)
  for (let i = 0; i < 4; i++) {
    const o = pot.at(0.214 + i * 0.084, 0, 0.063, i)
    o.ellipsoid(0, 0.092 + i * 0.053, 0, 0.099, 0.16 + i * 0.071, 0.108, 0x27262a, s.lacquer, true)
    fronds(pot.at(-0.408 - i * 0.18, 0.024, 0, 2 * i, 0.19 + i * 0.02), 48 + i, 12)
  }
  for (let i = 0; i < 3; i++)
    pot.ellipsoid(-0.702 + 0.063 * i, 0.28 + Math.sin(i) * 0.067, 0.02, 0.062, 0.053, 0.063, 0xb85192)
  f.box(0, 0.384, 0.124, 2.975, 0.034, 0.02, 0xffc993, s.light, 1.76)
}
export function entrance(k: Kit) {
  const s = k.surfaces
  const f = k.at(signX, 0, doorsZ)
  f.box(0, 2.691, 0, 4.978, 0.475, 0.159, cream)
  f.box(0, 2.448, 0, 4.951, 0.087, 0.124, frame, s.metal)
  for (const i of sides) {
    const b = f.at(i * 1.772, 0, 0)
    b.face(0, 1.216, 0, 1.284, 2.404, s.etch, 0xccdedc, 1.52)
    b.face(0, 1.213, 0.017, 1.267, 2.407, s.door, 0xfff8e8)
    for (const y of [0.03, 2.397]) b.box(0, y, 0, 1.329, 0.056, 0.057, frame, s.metal)
    for (const sign of sides) b.box(sign * 0.642, 1.219, 0, 0.038, 2.43, 0.071, frame, s.metal)
    // The two leaves are parked open, so the lobby is visible from the lift.
    const leaf = f.at(i * 1.104, 0, -0.088)
    leaf.face(0, 1.215, 0, 1.175, 2.39, s.door)
    leaf.box(0, 0.018, 0, 1.179, 0.032, 0.03, frame, s.metal)
    leaf.box(-i * 0.515, 1.167, 0.055, 0.031, 1.571, 0.042, frame, s.metal)
    leaf.box(-i * 0.515, 1.167, -0.055, 0.031, 1.571, 0.042, frame, s.metal)
    for (const y of [0.48, 1.859]) leaf.box(-i * 0.515, y, 0, 0.028, 0.027, 0.129, frame, s.metal)
  }
  f.box(0, 0.008, 0, 2.299, 0.016, 0.069, 0xc7bba7, s.metal)
  f.box(0, 2.492, 0, 0.597, 0.097, 0.204, frame)
  f.box(0, 2.496, 0.103, 0.049, 0.011, 0.004, 0xa62926, s.light)
  f.box(0, 2.621, -0.086, 0.337, 0.123, 0.034, 0x174638)
  f.box(0, 2.623, -0.106, 0.234, 0.039, 0.006, 0x75f196, s.light, 2)
  const reader = f.at(1.504, 0, -0.264, -0.152)
  reader.round(0, 0.417, 0, 0.134, 0.827, 0.159, 0.036, 0xeae8e0)
  reader.at(0, 0.852, 0, 0, 1, 0.294).round(0, 0, 0, 0.175, 0.284, 0.128, 0.04, 0xf3f1e7)
  reader.box(0, 0.886, -0.068, 0.144, 0.18, 0.007, frame)
}
export function mossWall(k: Kit) {
  const s = k.surfaces,
    f = k.at(-3.389, 0, doorsZ, PI)
  f.box(0, 1.45, 0, 5.041, 2.901, 0.131, 0x375426)
  f.face(0, 1.452, 0.069, 5.039, 2.902, s.livingWall)
  const r = random(7814)
  // Tufted contour along the folds and edges stands proud of the wall.
  for (let i = 0; i < 1040; i++) {
    const x = (r() - 0.5) * 5.003,
      y = 0.022 + r() * 2.856
    const n = Math.sin(-x * 2 + y * 4) + Math.sin(y * 2 - 1) + 0.46 * Math.cos(x * 6.1 - y * 2.1)
    const c = n > 1.86 ? 0xced244 : n > 1 ? 0x87b83e : n > -0.7 ? 0x4a932c : 0x346e27
    const d = 0.014 + r() * 0.027
    f.ellipsoid(x, y, 0.061, d * 1.14, d, d * 0.55, c, s.foliage)
  }
  const plaque = f.at(0.107, 1.61, 0.109)
  const bronze = 0xa57b68
  for (let j = -4; j <= 4; j++) plaque.box(j * 0.331, -0.159, -0.018, 0.006, 2.894, 0.018, bronze, s.metal)
  plaque.box(0, 0, 0.018, 2.669, 0.756, 0.038, bronze, s.paint)
  plaque.face(-0.01, -0.027, 0.042, 2.598, 0.649, s.plaque, 0x614032, 0.55)
  for (let i = 0; i < 6; i++)
    plaque.face(0, 0, 0.044 + i * 0.004, 2.594, 0.649, s.plaque, i === 5 ? 0xcdb4a4 : 0x503426)
  for (let i = 0; i < 5; i++) f.face((i - 2) * 1.011, 2.272, 0.115, 1.296, 1.578, s.halo, 0xe2ff89, 0.43)
}
function mascot(k: Kit) {
  const s = k.surfaces
  const white = 0xe0e3e1,
    alloy = 0xa6b7c2,
    blue = 0x6398ae,
    rim = 0x567189
  k.shadow(0, 0, 0, 1.126, 0.914)
  for (let i = 0; i < 2; i++) {
    const b = k.at(0, 0.136 + i * 0.264, 0, i ? -0.04 : 0.021)
    b.round(0, 0, 0, 0.598, 0.252, 0.439, 0.029, 0xe3dece, s.paint)
    b.round(0, 0.097, 0, 0.612, 0.046, 0.455, 0.014, 0xf5eddc)
    for (const j of sides) {
      b.box(j * 0.188, 0.05, 0.223, 0.044, 0.114, 0.02, 0x9c998f, s.metal)
      b.box(j * 0.299, 0.007, 0, 0.013, 0.06, 0.209, 0x877f71, s.metal)
    }
    b.box(0, 0.021, 0.226, 0.146, 0.021, 0.025, 0xafa99e, s.metal)
  }
  const a = k.at(0, 0.529, 0, -0.18)
  a.cyl(0, 0.024, 0, 0.217, 0.045, alloy, s.metal, 1, 20)
  a.round(0, 0.361, -0.163, 0.239, 0.36, 0.122, 0.042, blue, s.metal)
  a.ellipsoid(0, 0.311, 0, 0.176, 0.197, 0.142, alloy, s.lacquer, true)
  a.round(0, 0.338, 0.133, 0.139, 0.099, 0.035, 0.021, 0x7191a1)
  for (let i = 0; i < 3; i++)
    a.box(i * 0.034 - 0.034, 0.345, 0.153, 0.018, 0.026, 0.011, [0xc97264, white, 0x78bcbc][i])
  for (const i of sides) {
    a.ellipsoid(i * 0.089, 0.175, 0, 0.078, 0.149, 0.093, alloy, s.lacquer, true)
    a.round(i * 0.09, 0.094, 0.033, 0.142, 0.11, 0.193, 0.047, blue, s.lacquer)
    const b = a.at(i * 0.156, 0.414, 0, 0, 1, -0.44, i * 0.66)
    b.cyl(0, -0.077, 0, 0.065, 0.162, white)
    for (let j = 0; j < 3; j++) b.cyl(0, -0.026 - j * 0.049, 0, 0.067, 0.018, alloy, s.metal)
    b.ellipsoid(0, -0.184, 0.03, 0.077, 0.083, 0.083, blue, s.paint, true)
    b.ellipsoid(-i * 0.051, -0.174, 0.095, 0.041, 0.045, 0.043, white, s.paint, true)
  }
  a.cyl(0, 0.476, 0, 0.157, 0.053, rim, s.metal)
  a.ellipsoid(0, 0.671, -0.004, 0.239, 0.241, 0.232, alloy, s.metal, true)
  a.ellipsoid(0, 0.661, 0.062, 0.231, 0.21, 0.212, 0x334757, s.lacquer, true)
  a.ellipsoid(0, 0.642, 0.196, 0.173, 0.12, 0.081, 0xa9d3de, s.lacquer, true)
  for (const i of sides) {
    a.ellipsoid(0.068 * i, 0.655, 0.27, 0.026, 0.035, 0.012, 0x254659, s.paint, true)
    a.ellipsoid(0.071 * i, 0.665, 0.279, 0.01, 0.011, 0.004, 0xfaffff, s.light)
    a.at(i * 0.229, 0.665, -0.008, 0, 1, 0, PI / 2).cyl(0, 0, 0, 0.082, 0.062, blue, s.lacquer)
  }
  a.ellipsoid(-0.106, 0.774, 0.211, 0.046, 0.021, 0.013, white, s.light, true)
}
export function waiting(k: Kit) {
  const s = k.surfaces
  const b = k.at(-3.245, 0, 1.828)
  b.box(0, 0.197, 0.224, 4.146, 0.331, 0.641, 0xaf895e, s.wood)
  b.round(0, 0.421, 0.239, 4.074, 0.12, 0.609, 0.044, 0xb3c9cc, s.fabric)
  b.box(0, 0.055, 0.215, 4.029, 0.112, 0.54, 0x544238)
  b.shadow(0, 0, 0.43, 5.512, 1.1)
  const t = k.at(-5.089, 0, 2.782)
  t.shadow(0, 0, 0, 0.838, 0.77)
  t.cyl(0, 0.273, 0, 0.174, 0.537, 0xcfab7e, s.wood, 0.51, 28)
  t.cyl(0, 0.548, 0, 0.292, 0.028, 0xfffaf2, s.paint, 1, 36)
  const a = k.at(-4.452, 0, 2.826)
  a.shadow(0, 0, 0, 0.755, 0.696)
  a.cyl(0, 0.085, 0, 0.215, 0.169, 0x575a4e, s.fabric, 1.014, 24)
  a.cyl(0, 0.294, 0, 0.222, 0.265, 0xb7cabe, s.fabric, 0.97, 24)
  a.cyl(0, 0.425, 0, 0.218, 0.031, 0xb7cabe, s.fabric, 0.94, 24)
  a.box(0.19, 0.232, 0.127, 0.095, 0.031, 0.022, 0xc48750, s.wood)
  a.ellipsoid(0.211, 0.234, 0.141, 0.012, 0.011, 0.011, gold, s.metal)
  mascot(k.at(-5.605, 0, 1.57, -0.99))
}
export function waitingBack(k: Kit) {
  const s = k.surfaces,
    b = k.at(-3.245, 0, 1.828)
  b.box(0, 1.45, -0.102, 4.15, 2.9, 0.227, 0xc49c70, s.wood)
  for (let i = 0; i < 36; i++)
    b.round((i - 17.5) * 0.114, 1.493, 0.047, 0.113, 2.08, 0.109, 0.031, 0x9ab5b9, s.fabric)
  b.box(0, 2.729, 0.223, 4.314, 0.361, 0.656, 0xd1a777, s.wood)
  b.box(0, 2.538, 0.165, 4.132, 0.022, 0.042, 0xffedd8, s.light, 2.3)
  b.face(0, 2.382, 0.119, 4.492, 0.736, s.halo, 0xffe0b8, 1.06)
  for (const sign of sides) {
    const a = b.at(sign * 2.11, 0, -0.129)
    a.box(0, 1.45, 0, 0.154, 2.9, 1.395, 0xc89f72, s.wood)
    if (sign === 1) {
      for (let i = 0; i < 4; i++) a.round(0, 0.657 + i * 0.493, 0.732, 0.46, 0.419, 0.028, 0.014, 0x604431, s.wood)
      for (let i = 0; i < 4; i++) a.face(0, 0.657 + i * 0.493, 0.749, 0.421, 0.372, i % 2 ? s.landscape : s.moon)
    } else print(a.at(-0.085, 1.842, 0.033, -PI / 2))
  }
}
export function lobbyCeiling(k: Kit) {
  const s = k.surfaces
  k.box(-5.9, 2.977, 3.231, 9.986, 0.105, 3.174, clay, s.wood)
  downlight(k.at(-5.841, 2.91, 3.266), 9.871)
  for (let i = 0; i < 10; i++)
    for (const z of [2.139, 4.422]) {
      const f = k.at(-10.274 + i * 0.987, 2.908, z)
      f.cyl(0, 0, 0, 0.061, 0.045, 0xdcd4ca, s.metal)
      f.cyl(0, -0.025, 0, 0.043, 0.008, 0xfff5da, s.light, 1, 10, 2.83)
    }
  const c = k.at(-5.981, 2.84, 2.039)
  c.cyl(0, 0, 0, 0.094, 0.095, 0xfaf6f2)
  c.ellipsoid(0, -0.044, 0, 0.073, 0.065, 0.073, 0x292e2f, s.lacquer, true)
}
