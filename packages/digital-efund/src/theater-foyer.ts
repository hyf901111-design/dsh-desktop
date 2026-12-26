import { Kit, PI, sides } from './kit'
import { fronds, goldEmblem, tree } from './props'
import { aluminium, graphite, ivory, maple, oak, stone, type TheaterArt } from './theater-art'
import { levelAt, rows } from './theater-plan'

// Keep the centre of the foyer and both door approaches completely clear.
// The planted seat and low glass return share the stair guardrail line.
function gardenSeat(a: Kit) {
  const s = a.surfaces
  const rail = a.at(2.257, 0.042, -2.707, -PI / 2)
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 1.671
    rail.box(x, 0.51, 0, 1.662, 0.94, 0.026, 0xb8d8e2, s.glass)
    rail.box(x - 0.831, 0.51, 0, 0.012, 0.94, 0.032, 0xdce7ec, s.etch)
    rail.box(x, 0.07, 0, 1.67, 0.102, 0.069, aluminium, s.metal)
  }
  rail.box(0, 0.989, 0, 10.035, 0.038, 0.049, aluminium, s.metal)
  const ledge = a.at(1.858, 0.043, -1.77, -PI / 2)
  ledge.shadow(0, 0, 0, 7.19, 1.08)
  ledge.slab(0, 0.181, 0, 6.58, 0.357, 0.623, 0.243, graphite)
  ledge.slab(0, 0.351, 0, 6.636, 0.035, 0.673, 0.277, ivory, s.light)
  ledge.slab(0, 0.424, 0, 6.746, 0.119, 0.748, 0.31, maple, s.wood)
  for (const side of sides) {
    ledge.slab(side * 0.755, 0.526, 0, 1.441, 0.104, 0.65, 0.124, 0xc6b7a1, s.fabric)
    const bed = ledge.at(side * 2.422, 0.473, 0)
    bed.slab(0, 0.072, 0, 1.803, 0.167, 0.709, 0.28, stone, s.stone)
    bed.slab(0, 0.16, 0, 1.683, 0.013, 0.581, 0.23, 0x342d23)
    for (let j = 0; j < 5; j++) {
      const seed = 115 + side * 8 + j
      fronds(bed.at((j - 2) * 0.306, 0.167, -0.03, j * 2.31, 0.38 + (j % 3) * 0.101), seed, 12)
    }
  }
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
  for (const x of [-1.21, 0, 1.21])
    foyer.face(x, 2.91, 0.249, 2.04, 2.599, s.halo, 0xfff3db, 1.16)
  goldEmblem(foyer.at(0, 2.653, 0.251, 0, 1.11))
  const counter = foyer.at(0, 0.046, 1.651)
  counter.slab(0, 0.491, 0, 3.134, 0.941, 0.862, 0.369, oak, s.wood)
  counter.slab(0, 0.947, 0, 3.267, 0.095, 0.958, 0.442, stone, s.stone)
  counter.slab(0, 0.059, 0, 3.147, 0.059, 0.877, 0.381, ivory, s.light)
  for (const side of sides) {
    const tablet = counter.at(side * 0.764, 1.158, 0, 0, 1, -0.701)
    tablet.round(0, 0, 0, 0.581, 0.384, 0.072, 0.031, graphite)
    tablet.face(0, 0, 0.043, 0.534, 0.331, art.console)
  }
  gardenSeat(a)
  // Flush metal inlays lead from the stair flights to the reception desk.
  for (const side of sides) {
    a.box(side * 1.29, 0.043, -1.73, 0.026, 0.004, 8.09, aluminium, s.metal)
    for (let i = 0; i < 5; i++)
      a.box(side * 1.287, 0.046, 1.778 - i * 1.564, 0.048, 0.004, 0.279, ivory, s.light, 1.36)
  }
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
