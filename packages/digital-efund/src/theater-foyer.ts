import * as T from 'three'
import { Kit, PI, sides, TAU } from './kit'
import { tree } from './props'
import { aluminium, graphite, ivory, maple, oak, stone, type TheaterArt } from './theater-art'
import { levelAt, rows } from './theater-plan'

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
  const a = k.at(8.27, 0, 0)
  const width = 4.72,
    landing = 5.75,
    height = levelAt(rows - 1)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 9; j++) {
      const size = width / 3
      a.box((i - 1) * size, 0.003, -7.496 + j * 1.563, size - 0.009, 0.078, 1.553, stone, s.tile)
    }
  const foyer = a.at(0, 0, -7.97)
  foyer.box(0, 2.211, 0, 4.72, 4.42, 0.493, stone, s.paint)
  foyer.box(0, 4.379, 0.081, 4.722, 0.091, 0.72, graphite)
  foyer.box(0, 4.312, 0.38, 4.541, 0.049, 0.056, ivory, s.light, 1.84)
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
    const h = ((i + 1) * height) / 12
    const z = landing - (11.5 - i) * 0.286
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
  // Open landing at the rear doors. The glass edge continues the stair
  // handrail, so the foyer stays open all the way to the back row.
  const deck = a.at(0, height, landing)
  deck.box(0, -height / 2, 2.82, width, height, 5.64, graphite)
  for (let i = -1; i <= 1; i++)
    for (let j = 0; j < 4; j++)
      deck.box((i * width) / 3, 0, 0.705 + 1.41 * j, width / 3 - 0.009, 0.044, 1.401, stone, s.tile)
  function rail(edge: Kit, length: number) {
    edge.box(0, 0.49, 0, length, 0.952, 0.033, 0xccdce2, s.glass)
    edge.box(0, 0.968, 0, length, 0.047, 0.052, aluminium, s.metal)
    edge.box(0, 0.062, 0, length, 0.081, 0.086, aluminium, s.metal)
  }
  rail(deck.at(2.256, 0, 2.8, PI / 2), 5.58)
  rail(deck.at(0, 0, 5.55), 4.556)
  const bench = deck.at(1.48, 0.026, 2.48, -PI / 2)
  bench.shadow(0, 0, 0, 3.56, 1.39)
  bench.slab(0, 0.208, 0, 2.941, 0.382, 0.616, 0.184, graphite)
  bench.slab(0, 0.419, 0, 3.211, 0.102, 0.817, 0.249, maple, s.wood)
  for (const end of sides) bench.slab(end * 0.845, 0.526, 0, 1.177, 0.111, 0.708, 0.149, 0xc4bab0, s.fabric)
  tree(deck.at(1.41, 0.023, 4.736, 0, 0.761), 95, 0xe9e7de)
}
