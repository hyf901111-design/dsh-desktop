import { Kit, PI, sides } from './kit'
import { cup, plant, redBox, slats, tissues } from './props'
const cream = 0xe7dfd0,
  ash = 0xbfb5a5,
  coffee = 0x614137,
  dark = 0x242223,
  blue = 0x4881aa
function appliance(k: Kit, builtIn: boolean) {
  const s = k.surfaces
  k.round(0, 0.233, 0, 0.372, 0.466, 0.412, 0.031, dark, s.lacquer)
  k.box(0, 0.356, 0.211, 0.365, 0.196, 0.054, 0x141619)
  k.box(0, 0.369, 0.242, 0.168, 0.102, 0.011, 0x407eab, s.light)
  k.box(0, 0.246, 0.243, 0.136, 0.069, 0.131, 0x3d3937, s.metal)
  k.cyl(0, 0.203, 0.252, 0.023, 0.049, 0xb1b2ae, s.metal)
  k.box(0, 0.018, 0.227, 0.351, 0.036, 0.186, 0x7c7976, s.metal)
  if (!builtIn) cup(k.at(0.009, 0.036, 0.257, 0, 0.84))
}
export function pantry(k: Kit) {
  const s = k.surfaces
  const f = k.at(-7.557, 0, -0.527, PI / 2)
  f.shadow(0, 0, 0, 4.619, 2.226)
  f.box(0, 0.477, 0, 2.71, 0.948, 0.715, coffee, s.wood)
  f.box(0, 0.081, 0, 2.681, 0.161, 0.74, 0x493328)
  for (const j of sides) {
    slats(f.at(0, 0.521, j * 0.351, j > 0 ? 0 : PI), 2.67, 0.99, 0.04, 0x967154)
    f.box(j * 1.338, 0.516, 0, 0.079, 1.031, 0.763, 0x916c55, s.wood)
    for (const x of [-0.966, 0, 0.966]) {
      const a = f.at(x, 0, j * 0.816, j > 0 ? PI : 0)
      a.shadow(0, 0, 0, 0.932, 0.882)
      for (const i of sides) {
        for (const d of sides) a.rod([i * 0.214, 0.011, d * 0.22], [i * 0.19, 0.751, d * 0.171], 0.012, dark, s.metal)
        a.box(i * 0.206, 0.273, 0, 0.018, 0.018, 0.401, dark, s.metal)
      }
      a.box(0, 0.272, 0.196, 0.421, 0.02, 0.021, dark, s.metal)
      a.round(0, 0.756, 0, 0.472, 0.064, 0.456, 0.031, 0xb3c7c0, s.fabric)
      const b = a.at(0, 0.876, -0.206, 0, 1, -0.128)
      b.round(0, 0.066, 0, 0.47, 0.415, 0.059, 0.029, 0xafc4bf, s.fabric)
      b.round(0, 0.212, 0, 0.403, 0.16, 0.071, 0.035, 0xafc4bf, s.fabric)
    }
  }
  f.slab(0, 1.037, 0, 3.143, 0.059, 1.074, 0.042, 0x724d39, s.wood)
  f.slab(0, 1.083, 0, 3.151, 0.047, 1.086, 0.042, 0xf5f2eb, s.stone)
  tissues(f.at(0.268, 1.107, 0.048), true)
}
export function wireLamp(k: Kit) {
  const s = k.surfaces
  const p = k.at(-7.557, 2.324, -0.527, PI / 2)
  for (const i of sides) {
    p.cyl(i * 1.111, 0.386, 0, 0.014, 0.721, dark, s.metal)
    p.box(0, 0.189 * i, 0, 2.903, 0.026, 0.43, 0x59463b, s.metal)
    p.box(i * 1.439, 0, 0, 0.029, 0.374, 0.427, 0x59463b, s.metal)
    p.face(0, 0, i * 0.214, 2.88, 0.368, s.mesh)
  }
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.548
    p.cyl(x, 0.098, 0, 0.046, 0.167, dark, s.metal)
    p.ellipsoid(x, -0.02, 0, 0.074, 0.079, 0.074, 0xfff5df, s.light, true, 3.424)
    for (const sign of sides) p.face(x, -0.035, sign * 0.216, 0.451, 0.413, s.halo, 0xffefbd, 0.59)
  }
}

export function counter(k: Kit) {
  const s = k.surfaces
  const wall = k.at(-10.79, 0, -0.84, PI / 2)
  wall.box(0, 1.478, 0, 5.001, 2.959, 0.111, 0xd5cec1)
  wall.box(0, 1.388, 0.115, 4.856, 1.001, 0.122, cream, s.tile)
  wall.box(0, 2.926, 0.223, 4.953, 0.091, 0.53, ash)
  const cabinet = wall.at(0.154, 0, 0)
  cabinet.box(0, 0.464, 0.385, 2.916, 0.871, 0.636, 0x968c7c)
  for (let i = 0; i < 6; i++) cabinet.box((i - 2.5) * 0.482, 0.498, 0.705, 0.475, 0.798, 0.048, ash)
  cabinet.box(0, 0.916, 0.391, 2.957, 0.055, 0.714, 0xfaf6ec, s.stone)
  cabinet.box(0, 0.87, 0.721, 2.916, 0.013, 0.037, 0x4c453d)
  cabinet.box(0, 1.847, 0.282, 3.037, 0.052, 0.42, 0x94816b)
  cabinet.box(0, 1.814, 0.336, 2.989, 0.025, 0.042, 0xffefcc, s.light, 2.235)
  cabinet.face(0.254, 1.683, 0.18, 3.494, 0.72, s.halo, 0xfff9da, 1.37)
  for (let i = 0; i < 4; i++) cabinet.box(0.036 + i * 0.521, 2.374, 0.306, 0.514, 1.016, 0.482, ash)
  const rack = cabinet.at(-0.84, 1.87, 0)
  for (let i = 0; i < 3; i++) {
    rack.box(0, i * 0.332, 0.281, 1.254, 0.035, 0.479, 0xae9168, s.wood)
    rack.box(0, i * 0.332 + 0.293, 0.37, 1.238, 0.018, 0.028, 0xffe5b2, s.light, 2.122)
    rack.face(0, i * 0.332 + 0.201, 0.069, 1.322, 0.55, s.halo, 0xffdf8e, 1.469)
    rack.box((i - 1) * 0.429, 0.489, 0.291, 0.014, 1.033, 0.446, 0x905d34, s.metal)
  }
  plant(rack.at(0.406, 0.359, 0.281, 0, 0.161), 76)
  plant(rack.at(0.045, 0.023, 0.234, 0, 0.154), 65)
  const water = wall.at(-2.166, 0, 0.349)
  water.round(0, 0.426, 0, 0.349, 0.846, 0.414, 0.026, 0xeeeeea)
  water.box(0, 0.584, 0.209, 0.244, 0.267, 0.021, 0xa39e95)
  water.cyl(0, 1.015, 0, 0.124, 0.376, blue, s.lacquer, 1.171, 18)
  for (const a of [0.918, 1.108, 1.165]) water.cyl(0, a, 0, 0.148, 0.022, 0x689ec0, s.lacquer)
  const unit = wall.at(-1.608, 0, 0.371)
  unit.box(0, 0.868, 0, 0.632, 1.736, 0.653, 0x24201d, s.lacquer)
  for (let i = 0; i < 2; i++) {
    const f = unit.at(0, 0.556 + i * 0.587, 0.236)
    appliance(f.at(0, 0, -0.126, 0, 1.144), true)
    unit.box(0, 0.531 + 0.574 * i, 0.334, 0.631, 0.047, 0.036, 0x9e9386, s.metal)
    unit.box(0, 0.826 + i * 0.587, 0.349, 0.593, 0.474, 0.029, 0x211f20, s.lacquer)
    unit.box(0, 0.826 + i * 0.587, 0.37, 0.463, 0.303, 0.017, 0x353434, s.lacquer)
    unit.box(0, 0.992 + i * 0.587, 0.389, 0.532, 0.031, 0.041, 0xaba79e, s.metal)
  }
  for (let i = 0; i < 2; i++) wall.box(-2.133 + i * 0.613, 2.344, 0.327, 0.602, 1.103, 0.596, ash)
  const bar = cabinet.at(0, 0.944, 0.397)
  appliance(bar.at(-1.115, 0, 0, 0, 0.887), false)
  const tray = bar.at(-0.509, 0, -0.108)
  for (let j = 0; j < 2; j++) {
    tray.box(0, 0.03 + j * 0.148, 0, 0.472, 0.058, 0.231, 0xbf8857, s.wood)
    for (let t = 0; t < 4; t++)
      tray.box(
        (t - 1.5) * 0.111,
        0.107 + j * 0.146,
        0,
        0.083,
        0.104,
        0.139,
        [0xb14239, 0xe9b356, 0x628a67, 0xe0d7ba][(t + j) % 4],
      )
  }
  for (let j = 0; j < 2; j++) tray.box(0.231 * j * 2 - 0.231, 0.133, 0, 0.016, 0.255, 0.208, 0x895937, s.wood)
  for (let i = 0; i < 3; i++) {
    bar.box(0.159, 0.094 + i * 0.171, -0.101, 0.399, 0.029, 0.217, 0xd3e3de)
    for (let j = 0; j < 3; j++)
      bar.cyl(0.027 + j * 0.128, 0.151 + i * 0.171, -0.1, 0.046, 0.098, i === 2 ? 0x75b3ab : 0xe3dbca, s.paint, 1.184)
  }
  bar.box(0.998, 0.004, 0, 0.609, 0.013, 0.409, 0x5d6061, s.metal)
  bar.box(0.998, 0.012, 0, 0.514, 0.008, 0.345, 0x899598, s.metal)
  bar.cyl(1.052, 0.143, -0.212, 0.018, 0.286, 0xb0b1ad, s.metal)
  bar.box(1.05, 0.274, -0.106, 0.026, 0.027, 0.223, 0xb0b1ad, s.metal)
  cup(bar.at(0.621, 0, 0.177), 0xede1cb, true, true)
  plant(bar.at(1.328, 0, -0.132, 0, 0.335), 29)
  for (const j of sides) {
    const f = wall.at(2.037 + j * 0.207, 0, 0.372)
    f.box(0, 1.432, 0, 0.411, 2.864, 0.673, 0xa69c90, s.metal)
    f.box(-j * 0.169, 1.118, 0.348, 0.017, 0.636, 0.029, 0x353334)
  }
}
// Back of the entrance wall, facing the espresso bar.
export function pantryArt(k: Kit) {
  const s = k.surfaces
  const f = k.at(-8.898, 0, 1.678, PI)
  f.box(0, 1.445, 0.024, 3.822, 2.89, 0.114, cream)
  f.box(0, 0.539, 0.088, 3.822, 1.078, 0.027, 0xc7bfb1)
  f.box(0.518, 1.788, 0.089, 1.831, 1.399, 0.046, 0x262528)
  f.face(0.518, 1.783, 0.117, 1.791, 1.356, s.moon)
  redBox(f.at(0.086, 0, 0.199))
}
export function grille(k: Kit) {
  const s = k.surfaces
  k.box(-8.018, 3.194, -0.812, 5.828, 0.062, 5.06, 0x231e1e)
  k.box(-3.364, 3.194, -2.503, 3.866, 0.063, 1.74, 0x231e1e)
  for (let i = 0; i < 12; i++) {
    const z = 1.563 - i * 0.43,
      small = z > -1.61
    for (let j = 0; j < 3; j++)
      k.box(small ? -8.099 : -6.143, 2.98, z - 0.063 * j, small ? 5.695 : 9.52, 0.047, 0.019, 0x8f7e6d, s.metal)
  }
  for (let i = 0; i < 23; i++) {
    const x = -10.791 + i * 0.424,
      small = x > -5.35
    for (let j = 0; j < 3; j++)
      k.box(x + j * 0.06, 3.044, small ? -2.506 : -0.829, 0.021, 0.052, small ? 1.749 : 5.003, 0xa08e7d, s.metal)
  }
  for (const x of [-9.469, -6.074, -4.629, -2.06])
    for (const z of [1.184, -2.612])
      if (x < -5.333 || z < 0) {
        k.cyl(x, 3.013, z, 0.081, 0.175, 0x1f1e1c, s.metal)
        k.cyl(x, 2.92, z, 0.054, 0.015, 0xfff5d8, s.light, 1, 12, 3.15)
      }
}
