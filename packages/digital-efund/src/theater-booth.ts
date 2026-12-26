import * as T from 'three'
import { Kit, PI, sides, TAU } from './kit'
import { tree } from './props'
import { aluminium, graphite, ivory, maple, oak, stone, type TheaterArt } from './theater-art'
import { booth, screen } from './theater-plan'

export const lens = { x: 6.674, y: booth.y + 2.185, z: 7.072 }

function laser(k: Kit) {
  const s = k.surfaces
  const yaw = Math.atan2(screen.x - lens.x, screen.z - lens.z)
  const a = k.at(lens.x, lens.y, lens.z, yaw)
  a.slab(0, -2.128, -1.138, 1.331, 0.116, 1.437, 0.086, graphite)
  a.round(0, -1.284, -1.138, 0.919, 1.634, 1.153, 0.082, aluminium, s.metal)
  a.slab(0, -0.469, -1.142, 1.329, 0.097, 1.562, 0.071, graphite)
  a.round(0, 0, -1.174, 1.199, 0.897, 1.536, 0.113, 0x34383d)
  a.slab(0, 0.451, -1.174, 1.186, 0.048, 1.513, 0.118, 0x51555a)
  for (const side of sides) {
    for (let i = 0; i < 12; i++) a.box(0.598 * side, 0, -1.661 + i * 0.072, 0.038, 0.526, 0.038, 0x101113)
    a.box(side * 0.603, 0.188, -0.641, 0.022, 0.035, 0.091, 0x7acde6, s.light)
  }
  const barrel = a.at(0, 0, 0, 0, 1, PI / 2)
  barrel.cyl(0, -0.223, 0, 0.293, 0.501, 0x1a1c22, s.paint, 1, 32)
  barrel.cyl(0, 0, 0, 0.256, 0.056, aluminium, s.metal, 1, 32)
  barrel.cyl(0, 0.033, 0, 0.208, 0.045, 0xb7ddff, s.light, 1, 32, 1.91)
  a.face(0, 0, 0.074, 0.969, 0.969, s.halo, 0xc5e7ff)
}

function consoleDesk(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  k.slab(0, 0.883, 0, 3.597, 0.112, 1.113, 0.12, maple, s.wood)
  for (const side of sides) k.box(side * 1.499, 0.432, 0, 0.089, 0.858, 0.86, graphite)
  k.slab(0, 0.967, -0.266, 0.641, 0.052, 0.351, 0.033, aluminium, s.metal)
  k.box(0, 1.191, -0.284, 0.211, 0.465, 0.093, aluminium, s.metal)
  k.round(0, 1.669, -0.273, 1.711, 1.043, 0.089, 0.042, graphite)
  k.face(0, 1.669, -0.221, 1.636, 0.973, art.console)
  k.slab(0, 0.963, 0.155, 1.082, 0.048, 0.342, 0.043, aluminium)
  for (let i = 0; i < 11; i++)
    for (let j = 0; j < 3; j++) k.box((i - 5) * 0.092, 0.991, 0.072 + j * 0.081, 0.075, 0.023, 0.065, ivory)
  k.ellipsoid(0.814, 0.967, 0.176, 0.099, 0.068, 0.137, ivory, s.paint, true)
  const mix = k.at(-1.213, 0.988, 0.014, 0.11, 1, 0.138)
  mix.round(0, 0, 0, 0.818, 0.121, 0.672, 0.046, graphite)
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.103
    mix.box(x, 0.066, 0.041, 0.02, 0.017, 0.384, 0x111212)
    mix.box(x, 0.084, Math.sin(i * 0.92) * 0.121, 0.071, 0.046, 0.082, aluminium)
    mix.cyl(x, 0.083, -0.23, 0.03, 0.063, i % 3 ? 0x94baa7 : ivory)
  }
  const chair = k.at(0.132, 0, 1.146, -0.297)
  chair.cyl(0, 0.294, 0, 0.091, 0.524, aluminium, s.metal)
  chair.cyl(0, 0.075, 0, 0.371, 0.09, graphite)
  chair.round(0, 0.566, 0, 0.761, 0.158, 0.684, 0.078, graphite)
  chair.round(0, 0.954, 0.301, 0.761, 0.737, 0.176, 0.087, graphite)
}

export function projectionRoom(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  const a = k.at(booth.x, booth.y, booth.z)
  a.box(0, -booth.y / 2, 0, booth.width, booth.y, booth.depth, graphite)
  a.box(0, -0.082, 0, booth.width, 0.169, booth.depth, 0x777979, s.carpet)
  // An integrated, backlit sign on the cut face remains clickable with the lid off.
  a.box(0, -1.081, 2.845, booth.width, 2.155, 0.088, graphite)
  const sign = a.at(0, -0.842, 2.904, 0, 1, -0.259)
  sign.round(0, 0, 0, 3.35, 1.04, 0.281, 0.096, graphite)
  sign.face(0, 0, 0.146, 2.394, 0.772, art.booth)
  a.box(0, -0.093, 2.906, booth.width, 0.044, 0.035, ivory, s.light, 1.44)
  a.box(0, 1.51, -2.715, 4.721, 3.037, 0.18, 0x3c4043)
  a.box(0, 3.024, -2.669, 4.72, 0.113, 0.339, maple, s.wood)
  a.box(0, 2.931, -2.558, 4.55, 0.042, 0.068, ivory, s.light, 1.83)
  a.box(-2.249, 0.72, 0, 0.167, 1.48, 5.64, graphite)
  a.box(-2.25, 1.462, 0, 0.21, 0.057, 5.646, aluminium, s.metal)
  a.box(-2.25, 2.232, 0, 0.056, 1.478, 5.538, 0xbdd6e4, s.glass)
  for (const z of [-2.51, 0.11, 2.686]) a.box(-2.248, 2.227, z, 0.089, 1.571, 0.066, graphite)
  a.box(-2.25, 3.026, 0, 0.181, 0.112, 5.646, graphite)
  for (let i = 0; i < 2; i++) {
    const rack = a.at(0.838 + 0.851 * i, 0, -2.126)
    rack.round(0, 1.253, 0, 0.827, 2.479, 0.874, 0.061, graphite)
    for (let j = 0; j < 9; j++) {
      const unit = rack.at(0, 0.256 + j * 0.243, 0.439)
      unit.box(0, 0, 0, 0.729, 0.212, 0.05, 0x121618)
      unit.box(0.122, 0, 0.03, 0.384, 0.151, 0.019, 0x363c3e, s.perforated)
      for (let l = 0; l < 3; l++)
        unit.box(-0.277 + l * 0.065, 0, 0.04, 0.033, 0.044, 0.022, (l + j) % 3 ? 0x477d92 : 0x77e8c4, s.light)
    }
  }
  laser(k)
  consoleDesk(a.at(0.052, 0, 0.674, -0.048), art)
}

function atrium(k: Kit) {
  const s = k.surfaces
  // A section through a small glass rotunda. The annular cap leaves the
  // indoor tree and the circular bench visible from the overhead camera.
  function band(y: number, r: number, inner: number, h: number, color: number, material: T.Material) {
    const profile = [
      [r, 0],
      [r, h],
      [inner, h],
      [inner, 0],
      [r, 0],
    ].map(([x, height]) => new T.Vector2(x, height))
    const ring = new T.LatheGeometry(profile, 64)
    k.shape(ring, new T.Matrix4().makeTranslation(0, y, 0), color, material)
  }
  k.cyl(0, 0.034, 0, 2.241, 0.08, stone, s.stone, 1, 64)
  band(0.061, 2.253, 2.211, 0.043, aluminium, s.metal)
  band(3.079, 2.19, 2.033, 0.041, ivory, s.light)
  band(3.118, 2.314, 2.006, 0.111, graphite, s.paint)
  band(3.226, 2.264, 2.066, 0.025, 0x393b3d, s.paint)
  for (let i = 0; i < 20; i++) {
    if (i === 0 || i === 19 || i === 9 || i === 10) continue
    const p = k.at(0, 0, 0, ((i + 0.5) * TAU) / 20)
    p.box(0, 1.588, 2.128, 0.663, 3.04, 0.031, 0xb6d3da, s.glass)
    p.box(0.333, 1.588, 2.128, 0.018, 3.04, 0.036, 0xc5d6de, s.etch)
    p.box(0, 0.134, 2.128, 0.664, 0.127, 0.055, aluminium, s.metal)
  }
  band(0.074, 0.923, 0.619, 0.372, graphite, s.paint)
  band(0.434, 1.044, 0.595, 0.108, maple, s.wood)
  tree(k.at(0, 0.077, 0, 0, 1.05), 47, 0xe9e7de)
}

export function foyer(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  const a = k.at(booth.x, 0, 0)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 9; j++) {
      const size = booth.width / 3
      a.box((i - 1) * size, 0.003, -7.496 + j * 1.563, size - 0.009, 0.078, 1.553, stone, s.tile)
    }
  const foyer = a.at(0, 0, -7.97)
  foyer.box(0, 2.211, 0, 4.72, 4.42, 0.493, stone, s.paint)
  foyer.box(0, 4.379, 0.081, 4.722, 0.091, 0.72, graphite)
  foyer.box(0, 4.312, 0.38, 4.541, 0.049, 0.056, ivory, s.light, 1.84)
  foyer.face(0, 2.796, 0.252, 3.507, 0.871, art.house, 0xffffff, 0.697)
  const counter = foyer.at(0, 0.046, 1.651)
  counter.slab(0, 0.491, 0, 3.134, 0.941, 0.862, 0.369, oak, s.wood)
  counter.slab(0, 0.947, 0, 3.267, 0.095, 0.958, 0.442, stone, s.stone)
  counter.slab(0, 0.059, 0, 3.147, 0.059, 0.877, 0.381, ivory, s.light)
  for (const side of sides) {
    const tablet = counter.at(side * 0.764, 1.158, 0, 0, 1, -0.701)
    tablet.round(0, 0, 0, 0.581, 0.384, 0.072, 0.031, graphite)
    tablet.face(0, 0, 0.043, 0.534, 0.331, art.console)
  }
  atrium(a.at(0, 0.024, -2.516))
  a.slab(1.883, 0.229, 1.062, 0.739, 0.404, 2.16, 0.315, graphite)
  a.slab(1.883, 0.445, 1.062, 0.784, 0.113, 2.271, 0.349, maple, s.wood)
  for (let i = 0; i < 12; i++) {
    const h = ((i + 1) * booth.y) / 12
    const z = booth.z - booth.depth * 0.5 - (11.5 - i) * 0.286
    a.box(0, h / 2, z, 4.719, h, 0.286, stone, s.tile)
    for (const side of sides) {
      a.box(side * 1.941, h - 0.047, z - 0.144, 0.447, 0.029, 0.037, ivory, s.light)
      a.box(side * 2.256, h + 0.427, z, 0.034, 0.942, 0.288, 0xccdce2, s.glass)
    }
  }
  for (const side of sides) {
    const x = side * 2.257
    a.rod([x, 1.013, 2.324], [x, 3.095, 5.749], 0.041, aluminium, s.metal)
  }
}
