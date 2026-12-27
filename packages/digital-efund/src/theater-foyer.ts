import * as T from 'three'
import { Kit, PI, sides } from './kit'
import { galleryRail } from './theater-hall'
import { canopyAt, programScreens, programSign, receptionX } from './theater-plan'
import { fronds, goldEmblem } from './props'
import { aluminium, graphite, ivory, maple, oak, stone, type TheaterArt } from './theater-art'
import { bow, bowlEdge, levelAt, rows, pavilion, rearAisle, stageX } from './theater-plan'

// Keep the centre of the foyer and both door approaches completely clear.
// The planted seat and low glass return share the stair guardrail line.
function gardenSeat(a: Kit) {
  const s = a.surfaces
  const rail = a.at(2.257, 0.042, -1.84, -PI / 2)
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 1.671
    rail.box(x, 0.51, 0, 1.662, 0.94, 0.026, 0xb8d8e2, s.glass)
    rail.box(x - 0.831, 0.51, 0, 0.012, 0.94, 0.032, 0xdce7ec, s.etch)
    rail.box(x, 0.07, 0, 1.67, 0.102, 0.069, aluminium, s.metal)
  }
  rail.box(0, 0.989, 0, 8.36, 0.038, 0.049, aluminium, s.metal)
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

// Extend the last row around the landing. Sample the same arc for the tile,
// glass rail and timber panels so the handrail meets its neighbour exactly.
function landingDeck(a: Kit, left: number, landing: number, height: number) {
  const s = a.surfaces
  const right = 2.348,
    width = right - left
  const edge = (x: number) => rearAisle + bow(bowlEdge + x - left)
  const n = 10
  const floor = new T.BoxGeometry(width, 0.041, 1, n)
  const p = floor.attributes.position
  for (let j = 0; j < p.count; j++) {
    const x = left + width / 2 + p.getX(j)
    p.setX(j, x)
    p.setZ(j, p.getZ(j) > 0 ? edge(x) : landing)
  }
  floor.computeVertexNormals()
  a.shape(floor, new T.Matrix4().makeTranslation(0, height, 0), stone, s.tile)
  const wall = (bay: Kit, w: number) => {
    bay.box(0, height / 2, -0.105, w + 0.035, height, 0.207, oak, s.wood)
    bay.box(0, height - 0.061, 0, w + 0.004, 0.137, 0.137, maple, s.wood)
    bay.box(0, height - 0.126, 0.028, w + 0.002, 0.039, 0.084, ivory, s.light, 1.32)
    bay.box(0, 0.063, 0, w + 0.021, 0.127, 0.09, graphite, s.metal)
    galleryRail(bay.at(0, height, 0), w)
  }
  for (let i = 0; i < n; i++) {
    const x = left + (width * i) / n,
      u = x + width / n
    const z = edge(x),
      v = edge(u)
    const side = a.at((x + u) / 2, 0, (z + v) / 2, Math.atan2(z - v, u - x))
    wall(side, Math.hypot(u - x, z - v))
    if (i === 0) a.box(left + 0.13, height / 2, landing, 0.26, height, 0.071, oak, s.wood)
  }
  wall(a.at(right, 0, (landing + edge(right)) / 2, PI / 2), edge(right) - landing)
}

// The suspension rail spans the recess under the sloping soffit. In the
// cutaway its ends still meet the timber lining, even with the lid removed.
function suspendedScreens(k: Kit) {
  const s = k.surfaces
  const { width, height, y, z } = programSign
  const mount = z - 0.129
  const top = canopyAt(mount - pavilion.z) - 0.187
  const rail = k.at(receptionX, top, mount, 0, 1, pavilion.slope)
  rail.round(0, 0, 0, 4.94, 0.186, 0.379, 0.048, graphite, s.metal)
  rail.box(0, -0.088, 0.135, 4.67, 0.018, 0.035, ivory, s.light, 1.21)
  for (const { x } of programScreens) {
    const panel = k.at(x, y, z)
    for (const side of sides) {
      const dx = side * 0.596
      const base = height / 2
      const drop = top - y - base
      panel.cyl(dx, base + drop / 2, -0.129, 0.031, drop, graphite, s.metal)
      for (const h of [base + 0.074, top - y - 0.13])
        panel.cyl(dx, h, -0.129, 0.059, 0.129, 0x747983, s.metal)
      panel.round(dx, 0.313, -0.139, 0.094, 0.801, 0.085, 0.021, graphite, s.metal)
    }
    panel.round(0, 0, -0.086, width + 0.129, height + 0.129, 0.116, 0.044, graphite, s.metal)
    panel.round(0, 0, -0.045, width + 0.103, height + 0.103, 0.051, 0.025, 0x66717c, s.metal)
    panel.round(0, 0, -0.022, width + 0.086, height + 0.086, 0.036, 0.016, 0x0a0f19)
    panel.box(0, -height / 2 - 0.022, 0, 0.066, 0.006, 0.01, 0xb1d3ff, s.light, 1.15)
  }
}

export function foyer(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  const axis = receptionX
  const a = k.at(axis, 0, 0)
  const width = 4.48,
    landing = 5.75,
    height = levelAt(rows - 1)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 8; j++) {
      const size = width / 3
      a.box((i - 1) * size, 0.003, -6.812 + j * 1.689, size - 0.009, 0.078, 1.68, stone, s.tile)
    }
  const foyer = a.at(0, 0, -7.94)
  foyer.box(0, 2.211, 0, 3.84, 4.42, 0.419, stone, s.paint)
  foyer.box(0, 4.379, 0.081, 3.96, 0.091, 0.62, graphite)
  foyer.box(0, 4.312, 0.38, 3.73, 0.049, 0.056, ivory, s.light, 1.84)
  for (const x of [-1.21, 0, 1.21]) foyer.face(x, 2.91, 0.249, 2.04, 2.599, s.halo, 0xfff3db, 1.16)
  goldEmblem(foyer.at(0, 2.615, 0.251))
  suspendedScreens(k)
  const counter = foyer.at(0, 0.046, 1.516)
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
  landingDeck(a, stageX + bowlEdge - axis, landing, height)
  // The opposite concourse echoes the curved glass, with a setback
  // timber bench and integrated floor lighting rather than freestanding pots.
  const hall = k.at(pavilion.x, 0, pavilion.z)
  for (let i = 0; i < 26; i++) {
    const bay = hall.at(0, 0, 0, -0.93 - (i + 0.5) * 0.059)
    for (const r of [11.06, 13.695]) {
      const t = bay.at(0, 0, r)
      t.box(0, 0.012, 0, r * 0.0593, 0.032, 0.056, 0xae874f, s.metal)
      if (i % 3 === 1) t.box(0, 0.034, 0, 0.301, 0.021, 0.068, ivory, s.light, 1.67)
    }
    if (i < 2 || i > 22 || (i > 11 && i < 19)) continue
    const b = bay.at(0, 0, 14.19)
    b.box(0, 0.244, 0, 0.847, 0.483, 0.787, graphite, s.paint)
    b.box(0, 0.424, -0.406, 0.836, 0.04, 0.053, ivory, s.light, 1.672)
    b.box(0, 0.513, 0, 0.856, 0.095, 0.934, oak, s.wood)
    b.box(0, 0.8, 0.411, 0.87, 0.529, 0.102, maple, s.wood)
    b.slab(0, 0.603, -0.035, 0.796, 0.1, 0.734, 0.108, 0xb8ac96, s.fabric)
  }
}
