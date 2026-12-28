import { Kit, PI, sides } from './kit'
import { barrelChair, booksRow, display, downlight, fronds, gold, plant, print, tissues, visitorChair } from './props'

const taupe = 0xb2a39b,
  brown = 0x7b5140,
  maple = 0xd2a36b,
  iron = 0x252324
export function nook(k: Kit) {
  const s = k.surfaces
  visitorChair(k.at(-4.41, 0, 0.418, 1.99), 0xe5907b)
  visitorChair(k.at(-2.698, 0, 0.599, -2.24), 0xa4b4c0)
  barrelChair(k.at(-3.913, 0, -0.826, 0.605), 0xf0d8b3)
  const t = k.at(-3.367, 0, -0.092)
  t.shadow(0, 0, 0, 1.3, 1.198)
  t.cyl(0, 0.508, 0, 0.497, 0.032, 0x623732, s.wood, 1, 36)
  for (let i = 0; i < 3; i++)
    t.at(0, 0, 0, (i * PI * 2) / 3).rod([0, 0.011, 0.332], [0, 0.499, 0.244], 0.019, 0x4a2b23, s.wood, 1.31)
  tissues(t.at(-0.176, 0.524, 0.149, 0.21), true)
  const v = t.at(0.086, 0.524, 0.01)
  v.cyl(0, 0.087, 0, 0.078, 0.174, 0xf2f2e4, s.lacquer, 0.69, 18)
  v.cyl(0, 0.179, 0, 0.045, 0.037, 0xf2f2e4, s.lacquer)
  fronds(v.at(0, 0.195, 0, 0.68, 0.341), 74, 9)
  for (const [x, z, c] of [
    [-2.33, -0.811, 0xe79886],
    [-2.138, -0.201, 0xd2dae3],
  ]) {
    const a = k.at(x, 0, z)
    a.shadow(0, 0, 0, 0.78, 0.72)
    a.cyl(0, 0.214, 0, 0.289, 0.408, c, s.fabric, 1, 24)
    a.cyl(0, 0.42, 0, 0.29, 0.052, c, s.fabric, 0.959, 24)
  }
}

export function loungeScreen(k: Kit) {
  // The screen and numbered cabinets are opposite sides of the same millwork.
  const s = k.surfaces,
    f = k.at(-1.389, 0, 0.039, -PI / 2)
  f.box(0, 1.454, 0, 3.39, 2.908, 0.106, brown, s.wood)
  f.box(0, 1.554, 0.054, 3.38, 1.039, 0.022, 0xc2d0cf, s.lacquer)
  display(f.at(-0.092, 1.554, 0.089), 1.611, true)
  f.box(0, 0.025, 0.017, 3.389, 0.047, 0.116, iron)
}
export function lockers(k: Kit) {
  const s = k.surfaces,
    f = k.at(-1.077, 0, 0.041, PI / 2)
  f.box(0, 1.452, 0, 3.52, 2.904, 0.539, maple, s.wood)
  f.box(0, 1.09, 0.289, 3.284, 2.18, 0.057, 0x726861)
  const w = 3.26,
    d = 2.156
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 6; i++) {
      const a = f.at(((i + 0.5) / 6 - 0.5) * w, d * (1 - (j + 0.5) / 4) + 0.012, 0.328)
      const color = [1, 4, 5, 6, 10, 11, 13, 14, 15, 19, 20, 22].includes(i + 6 * j) ? 0xb5b6b4 : 0xe8e7df
      a.box(0, 0, 0, w / 6 - 0.009, d / 4 - 0.009, 0.035, color)
      a.round(-0.224, 0.047, 0.021, 0.067, 0.034, 0.015, 0.007, 0x333332)
      a.box(-0.224, 0.047, 0.03, 0.032, 0.008, 0.003, 0x91918a)
    }
  f.face(0, 1.09, 0.348, w, d, s.numbers)
  // Marker and return for the long passage.
  f.box(0, 2.499, 0.29, 3.522, 0.633, 0.091, maple, s.wood)
  for (const j of sides) f.box(j * 1.692, 1.124, 0.284, 0.12, 2.248, 0.144, maple, s.wood)
  f.face(0, 2.724, 0.343, 3.787, 0.418, s.halo, 0xffe0bf, 0.93)
}
export function library(k: Kit) {
  const s = k.surfaces,
    g = k.at(-3.293, 0, 1.525, PI)
  g.box(0, 1.426, -0.049, 3.87, 2.852, 0.111, 0x885b41, s.wood)
  const b = 0.518,
    u = 0.538
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 5; j++) {
      const f = g.at((i - 3) * u, 0.117 + j * b, 0)
      const big = (i === 4 || i === 5) && (j === 2 || j === 3)
      const glow = (i === 0 && j > 0) || (i === 2 && j === 1) || j === 4 || big
      if (i !== 5 || !big) f.box(-u * 0.5, b * 0.5, 0.183, 0.019, b, 0.368, 0x503722, s.wood)
      if (!big || j === 2) f.box(0, 0, 0.181, u, 0.024, 0.361, 0x593821, s.wood)
      if (glow) {
        f.box(0, b * 0.5, 0.014, u - 0.003, b - 0.009, 0.014, 0xbf925f, s.wood)
        f.face(0, b * 0.646, 0.024, u * 1.24, b * 0.979, s.halo, 0xffda99, 1.15)
        if (!big || j === 3) f.box(0, b - 0.034, 0.247, u - 0.019, 0.016, 0.035, 0xffdb9b, s.light, 2.12)
      }
      const cell = i + j * 7
      if (cell === 18) plant(f.at(0.084, 0.023, 0.182, 0, 0.335), 73)
      else if (cell === 19) print(f.at(0.051, 0.214, 0.219, 0, 0.524))
      else if (big) continue
      else if ([5, 8, 13, 16, 21, 29].includes(cell)) plant(f.at(0, 0.017, 0.194, 0, 0.242), cell)
      else if ([14, 28, 30, 31, 9].includes(cell)) print(f.at(0, 0.19, 0.174, 0, 0.538), cell % 2 === 0)
      else if (cell === 12) {
        f.cyl(0, 0.052, 0.221, 0.087, 0.073, 0x423629)
        f.cyl(0, 0.169, 0.221, 0.026, 0.166, gold, s.metal)
        f.cyl(0, 0.309, 0.221, 0.043, 0.162, 0xe8bc72, s.metal, 2.1)
        for (const v of sides)
          f.at(v * 0.086, 0.323, 0.22, 0, 1, PI / 2).ring(0, 0, 0, 0.05, 0.009, 0xf8cc7c, s.metal)
      } else if (cell % 6 !== 4) booksRow(f.at(-0.176, 0.017, 0.188, 0, 0.859), 3 + ((i * 2 + j * 3) % 5), cell)
    }
  g.box(1.894, 1.395, 0.177, 0.042, 2.81, 0.368, 0x4e392c, s.wood)
  g.box(0, 0.047, 0.166, 3.822, 0.089, 0.32, 0x75482e, s.wood)
  g.box(0, 2.755, 0.172, 3.881, 0.101, 0.363, 0x513b2c, s.wood)
}
export function quietRoom(k: Kit) {
  const s = k.surfaces
  visitorChair(k.at(-3.48, 0, 7.169, PI), 0x596c22, true, 2.064)
  visitorChair(k.at(-5.199, 0, 6.437, PI / 2), 0x773628, true, 0.811)
  const table = k.at(-3.536, 0, 6.025, PI)
  table.shadow(0, 0, 0, 2.836, 1.3)
  table.slab(0, 0.189, 0, 1.303, 0.377, 0.552, 0.108, 0x5b3829, s.wood)
  table.slab(0, 0.424, 0, 2.001, 0.093, 0.77, 0.113, 0xb57747, s.wood)
  tissues(table.at(0.39, 0.472, 0.024))
  plant(table.at(-0.126, 0.472, 0.013, 0, 0.24), 23, 0xa48769)
  const lamp = k.at(-5.368, 0, 5.383)
  lamp.cyl(0, 0.016, 0, 0.189, 0.032, gold, s.metal, 1, 24)
  lamp.cyl(0, 0.784, 0, 0.017, 1.54, 0x694934, s.metal)
  lamp.cyl(0, 1.591, 0, 0.298, 0.353, 0xfff0ca, s.light, 0.41, 26, 1.27)
  lamp.cyl(0, 1.394, 0, 0.068, 0.084, 0xffefbc, s.light, 1, 12, 2.51)
  const filter = k.at(-1.372, 0, 7.098, PI / 2)
  filter.round(0, 0.392, 0, 0.449, 0.756, 0.492, 0.026, 0xe9ebe5)
  filter.box(0, 0.781, 0, 0.374, 0.024, 0.398, 0xdfe3de)
  for (let i = 0; i < 7; i++) filter.box(0, 0.599 + 0.019 * i, 0.246, 0.408, 0.006, 0.008, 0x8f958e)
  filter.box(0, 0.738, 0.243, 0.129, 0.121, 0.021, 0xdadfdb)
  filter.box(0, 0.749, 0.254, 0.08, 0.05, 0.004, 0x8dade0)
  k.box(-1.966, 0.298, 7.202, 0.536, 0.596, 0.434, 0x2a2623, s.wood)
}
export function quietBack(k: Kit) {
  const s = k.surfaces,
    b = k.at(-3.371, 0, 7.734, PI)
  b.box(0, 1.42, 0, 5.037, 2.84, 0.129, taupe)
  b.box(0, 0.05, 0.064, 5.011, 0.095, 0.035, 0x594638)
  b.box(0, 2.755, 0.164, 4.954, 0.081, 0.219, 0x84674e, s.wood)
  b.box(0, 2.711, 0.121, 4.866, 0.028, 0.031, 0xffe5bc, s.light, 2.289)
  b.face(0, 2.544, 0.072, 6.795, 0.795, s.halo, 0xffcc8f, 1.283)
  for (const j of sides) {
    b.face(0.112 + j * 0.782, 1.981, 0.07, 1.661, 1.635, s.halo, 0xfff3dd, 1.061)
    print(b.at(0.112 + j * 0.782, 1.739, 0.101, 0, 1.012), j > 0)
  }
}
export function quietDisplay(k: Kit) {
  const b = k.at(-3.372, 0, 4.83)
  b.box(0, 1.414, 0, 5.037, 2.829, 0.119, 0xc1b4aa)
  display(b.at(0, 1.445, 0.094), 2.02)
  b.box(0, 0.045, 0.056, 5.009, 0.087, 0.033, 0x594638)
}
export function quietDoor(k: Kit) {
  const border = 0x282727
  for (const [z, w] of [
    [5.333, 1.06],
    [7.251, 0.982],
  ]) {
    k.box(-0.835, 1.42, z, 0.132, 2.84, w, 0xe3e0d8)
    k.box(-0.835, 0.044, z, 0.153, 0.088, w, 0x5b5149)
  }
  for (const z of [5.862, 6.776]) k.box(-0.836, 1.227, z, 0.176, 2.447, 0.048, border)
  k.box(-0.835, 2.623, 6.311, 0.135, 0.432, 0.959, 0xe4dfd5)
  k.box(-0.839, 2.417, 6.311, 0.177, 0.043, 0.969, border)
  const f = k.at(-0.917, 1.302, 7.086, -PI / 2)
  f.box(0, 0, 0, 0.181, 0.141, 0.027, 0xf4f4ee)
  f.box(0, 0, 0.017, 0.1, 0.087, 0.01, 0x78877e)
}
export function loungeCeiling(k: Kit) {
  k.box(-3.194, 2.976, 0.05, 4.363, 0.107, 3.381, 0x7e5643, k.surfaces.wood)
  for (const z of [-1.217, 0.921]) downlight(k.at(-3.19, 2.913, z), 4.33)
  k.box(-3.373, 2.868, 6.25, 5.102, 0.071, 2.954, 0xe9e5db)
  for (const x of [-4.287, -2.586]) k.cyl(x, 2.827, 6.33, 0.061, 0.021, 0xfff4d8, k.surfaces.light, 1, 12, 2.67)
}
