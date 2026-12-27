import * as T from 'three'
import { Kit, PI, sides, type Surface } from './kit'
import { aluminium, graphite, ivory, maple, oak, stone, type TheaterArt } from './theater-art'
import {
  aisleStart,
  aisleX,
  auditorium,
  bowlEdge as wallX,
  rearAisle as rear,
  bow,
  lectern,
  glass,
  pavilion,
  canopyAt,
  rostrum,
  levelAt,
  rise,
  rowEdge,
  rowPitch,
  rows,
  rowZ,
  screen,
  stageX,
  tangent,
} from './theater-plan'

const felt = 0x464644,
  aisle = 0xc9b18e,
  black = 0x16171a,
  saddle = 0xb47d53

// A continuous curved strip. The outer boundary of the floor plan and the
// back of the stage remain straight while the inside follows the seating arc.
function sweep(
  k: Kit,
  x: number,
  w: number,
  bottom: number,
  top: number,
  front: number,
  back: number,
  tint: number,
  finish: Surface,
  startBend = 1,
  endBend = 1,
) {
  const shape = new T.BoxGeometry(w, top - bottom, 1, Math.max(2, Math.ceil(w * 3)))
  const p = shape.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = x + p.getX(i)
    p.setZ(i, p.getZ(i) > 0 ? back + endBend * bow(u) : front + startBend * bow(u))
  }
  shape.computeVertexNormals()
  k.shape(shape, new T.Matrix4().makeTranslation(x, (bottom + top) / 2, 0), tint, finish)
}

function platform(k: Kit) {
  const s = k.surfaces
  // Three floating graphite steps, with a single shadow line below the nose.
  for (let i = 0; i < 3; i++) {
    const top = rostrum.rise * (i + 1)
    const edge = rostrum.start - i * rostrum.tread
    sweep(k, 0, 15.95, top - 0.158, top - 0.042, -8.23, edge - 0.052, black, s.paint, 0, rostrum.bend)
    sweep(k, 0, 15.97, top - 0.044, top, -8.23, edge, 0x393a3b, s.fabric, 0, rostrum.bend)
  }
  // Soft overlapping pools of light across the stage.
  for (let i = -2; i <= 2; i++) {
    const x = i * 2.15
    k.face(x, 0.455, -5.82 + 0.49 * bow(x), 5.24, 2.06, s.halo, 0x647ea1, 0.55, -PI / 2)
  }
}

export function galleryRail(rail: Kit, span: number) {
  const s = rail.surfaces
  rail.box(0, 0.49, 0, span - 0.018, 0.974, 0.036, 0xd2e2e4, s.glass)
  rail.box(0, 1.003, 0, span + 0.003, 0.052, 0.077, aluminium, s.metal)
  rail.box(span / 2, 0.493, 0, 0.034, 1.006, 0.048, aluminium, s.metal)
}

export function bowl(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  const hall = k.at(stageX, 0, 0)
  platform(hall)
  const halfAisle = 0.622
  const banks = [
    [-wallX, -aisleX - halfAisle],
    [-aisleX + halfAisle, aisleX - halfAisle],
    [aisleX + halfAisle, wallX],
  ] as const
  // Cross aisles and stairs meet on flat landings at both ends of each row.
  for (let row = 0; row < rows; row++) {
    const z = rowZ(row),
      h = levelAt(row),
      last = row === rows - 1
    for (const [left, right] of banks) {
      const x = (left + right) / 2,
        width = right - left
      const start = row ? rowEdge(row) : -8.28
      const end = last ? rear : rowEdge(row + 1)
      sweep(hall, x, width, -0.06, h, start, end, felt, s.fabric, row ? 1 : 0)
      if (row) sweep(hall, x, width, h - rise, h - 0.022, start - 0.023, start + 0.01, oak, s.wood)
    }
    for (const sign of sides) {
      const x = sign * aisleX,
        w = 2 * halfAisle
      const start = row ? aisleStart(row) : -8.28
      const end = last ? rear : z + 0.402
      sweep(hall, x, w, -0.062, h, start, end, row ? aisle : felt, row ? s.wood : s.fabric, row ? 1 : 0)
      if (!row) sweep(hall, x, w, -0.006, 0.004, aisleStart(row) - 0.51, end, aisle, s.wood)
      if (!last) {
        const depth = (rowPitch - 1.216) / 3
        for (let i = 0; i < 3; i++) {
          const top = h + ((i + 1) * rise) / 3
          const edge = end + i * depth
          sweep(hall, x, w, -0.05, top, edge, edge + depth, aisle, s.wood)
          sweep(hall, x, w, top - 0.053, top - 0.012, edge - 0.008, edge, graphite, s.paint)
          for (const side of sides)
            sweep(
              hall,
              x + side * 0.48,
              0.177,
              top - 0.038,
              top + 0.004,
              edge - 0.014,
              edge + 0.026,
              ivory,
              s.light,
            )
        }
      }
      const dx = x - sign * 0.5
      const plaque = hall.at(dx, h + 0.011, z - 0.433 + bow(dx), tangent(dx))
      plaque.face(0, 0, 0, 0.227, 0.221, art.row[row]!, 0xffffff, 0.87, -PI / 2)
    }
  }
  // The back of the bowl follows the same arc as the last row of seats.
  const top = levelAt(rows - 1)
  sweep(hall, 0, wallX * 2, 0, top, rear - 0.01, rear + 0.068, oak, s.wood)
  sweep(hall, 0, wallX * 2, top - 0.078, top + 0.025, rear - 0.034, rear + 0.112, maple, s.wood)
  sweep(hall, 0, wallX * 2, top - 0.15, top - 0.098, rear + 0.064, rear + 0.107, ivory, s.light)
  // Keep the curved glass guard clear of both return flights.
  for (const [left, right] of [
    [-wallX, -aisleX - 0.923],
    [-aisleX + 0.923, aisleX - 0.923],
    [aisleX + 0.923, wallX],
  ]) {
    const n = Math.ceil((right - left) / 1.4)
    for (let j = 0; j < n; j++) {
      const u = left + ((j + 0.5) * (right - left)) / n
      const span = (right - left) / n / Math.cos(tangent(u))
      const rail = hall.at(u, top, rear + bow(u), tangent(u))
      galleryRail(rail, span)
    }
  }
  // Two short return stairs connect the rear cross-aisle to the glass foyer.
  for (const side of sides) {
    const x = side * aisleX
    for (let j = 0; j < 12; j++) {
      const tread = rear + j * 0.276
      const h = (top * (12 - j)) / 12
      sweep(hall, x, 1.78, -0.015, h, tread, tread + 0.281, stone, s.tile)
      sweep(hall, x, 1.79, h - 0.057, h - 0.038, tread + 0.279, tread + 0.295, ivory, s.light)
    }
    for (const sign of sides) {
      const u = x + sign * 0.927
      const z = rear + bow(u)
      const a = hall.at(u, 0, z)
      a.rod([0, top + 0.837, 0], [0, 1.016, 3.312], 0.041, aluminium, s.metal)
      for (let j = 0; j < 4; j++) {
        const h = top - j * 0.66
        a.box(0, h + 0.39, j * 1.104, 0.052, 0.905, 0.064, aluminium, s.metal)
      }
    }
  }
}
// The cutaway edge follows the risers even at the far side of each arc.
export function aisleEdge(hall: Kit, side: number) {
  const x = side * (wallX - 0.1)
  const shift = bow(x)
  for (let row = 0; row < rows; row++) {
    const start = rowEdge(row) + shift
    const end = (row === rows - 1 ? rear : rowEdge(row + 1)) + shift
    const h = levelAt(row)
    if (side === 1 && row === rows - 1) continue // open onto the landing
    const edge = hall.at(x, 0, (start + end) / 2)
    edge.box(0, h + 0.229, 0, 0.218, 0.494, end - start, graphite)
    edge.box(0, h + 0.496, 0, 0.236, 0.046, end - start, maple, hall.surfaces.wood)
    edge.box(0, h + 0.519, 0, 0.06, 0.018, end - start - 0.13, ivory, hall.surfaces.light, 0.79)
  }
}

// Wrapped leather upholstery in a thin, continuous timber shell. The seats
// stay individually pickable, even though their backs read as a single arc.
export function audience(k: Kit) {
  const s = k.surfaces
  const hall = k.at(stageX, 0, 0)
  for (let row = 0; row < rows; row++) {
    const z = rowZ(row),
      base = levelAt(row)
    for (const [first, last] of [
      [0, 1],
      [2, 6],
      [7, 8],
    ]) {
      const bank = auditorium.filter((seat) => seat.row === row && seat.column >= first && seat.column <= last)
      const left = bank[0].x - stageX - 0.595,
        right = bank.at(-1)!.x - stageX + 0.595
      const x = (left + right) / 2,
        w = right - left
      sweep(hall, x, w, base + 0.065, base + 1.091, z + 0.366, z + 0.458, oak, s.wood)
      sweep(hall, x, w, base + 1.088, base + 1.127, z + 0.354, z + 0.466, maple, s.wood)
      for (const end of [left + 0.023, right - 0.023]) {
        const a = hall.at(end, base, z + bow(end), tangent(end))
        a.round(0, 0.366, 0.033, 0.073, 0.701, 0.751, 0.032, oak, s.wood)
      }
    }
  }
  for (const seat of auditorium) {
    const a = k.at(seat.x, levelAt(seat.row), seat.z, seat.yaw)
    a.shadow(0, 0, 0, 1.36, 1.23)
    a.box(0, 0.178, -0.094, 0.497, 0.321, 0.464, black)
    a.slab(0, 0.347, 0.012, 0.946, 0.104, 0.768, 0.102, graphite)
    a.round(0, 0.426, 0.022, 0.936, 0.171, 0.751, 0.081, saddle)
    const back = a.at(0, 0.85, -0.233, 0, 1, -0.115)
    back.round(0, 0, 0, 1.005, 0.93, 0.212, 0.094, saddle)
    back.round(0, -0.079, 0.064, 0.953, 0.756, 0.148, 0.071, 0xca956d)
    for (const side of sides) {
      const arm = a.at(side * 0.513, 0, 0.013)
      arm.box(0, 0.464, 0.015, 0.087, 0.425, 0.581, graphite)
      arm.slab(0, 0.672, 0.018, 0.128, 0.071, 0.71, 0.06, 0x774f39)
      arm.round(0, 0.72, 0.016, 0.132, 0.073, 0.713, 0.036, saddle)
    }
  }
}

export function presentationStand(k: Kit) {
  const { x, y, z, yaw, width, depth } = lectern
  const a = k.at(x, y, z, yaw)
  const s = k.surfaces
  a.face(0, 0.004, 0, 2.44, 1.66, s.halo, 0xffdcab, 0.47, -PI / 2)
  a.shadow(0, 0.005, 0, 1.76, 1.212)
  a.slab(0, 0.038, 0, 1.109, 0.076, 0.726, 0.123, graphite, s.metal)
  a.slab(0, 0.093, 0, 0.988, 0.049, 0.631, 0.103, aluminium, s.metal)
  // The fluted oak front echoes the acoustic fins alongside the screen.
  a.slab(0, 0.539, 0, 0.898, 0.865, 0.509, 0.098, oak, s.wood)
  for (let i = -5; i <= 5; i++)
    a.box(i * 0.069, 0.539, 0.259, 0.052, 0.827, 0.027, maple, s.wood)
  a.slab(0, 0.937, 0, 1.042, 0.042, 0.623, 0.103, ivory, s.light, 1.619)
  a.slab(0, 1.007, 0, width, 0.107, depth, 0.117, aluminium, s.metal)
  a.slab(0, 1.069, 0, width - 0.023, 0.029, depth - 0.023, 0.116, graphite)
  // The two displays share one machined frame. HTML ink and the 3D glass
  // use the same local axes, through the speaker's actual camera.
  a.round(0,1.182,0.127,0.83,0.241,0.18,0.038,graphite,s.metal)
  const pad = a.at(0, glass.y, glass.z, PI, 1, glass.pitch)
  const {width:w,height:h} = glass
  pad.round(0, 0, -0.067, w+0.124, h+0.132, 0.131, 0.051, aluminium, s.metal)
  pad.round(0, 0, -0.033, w+0.098, h+0.102, 0.071, 0.032, 0x202326)
  pad.box(0, 0, 0.002, w+0.025, h+0.023, 0.008, 0x080c0f)
  // The crown catches a fine highlight. The microphone capsules stay clear
  // of the displays even at the shallowest supported viewing angle.
  pad.box(0, h/2+0.041, -0.006, w+0.025, 0.004, 0.006, 0x817d76, s.metal)
  for (const side of sides) {
    const x = side * (w / 4 + 0.01)
    pad.box(x,0,0.007,w/2-0.025,h,0.001,0x0e1419,s.light,0.94)
    for (let i = -6; i <= 6; i++)
      pad.box(x+i*0.016,-h/2-0.026,0.004,0.006,0.012,0.005,black)
    pad.box(side * (w/2-0.014),h/2+0.022,0.004,0.033,0.006,0.005,0x69e8ba,s.light,1.32)
    const mic = a.at(side*0.83,1.083,0.34,-side*0.13)
    mic.cyl(0,0.024,0,0.066,0.058,black)
    mic.rod([0,0.048,0],[side*0.071,0.471,0.038],0.014,black,s.metal)
    mic.rod([side*0.071,0.471,0.038],[side*0.021,0.722,-0.044],0.014,black,s.metal)
    mic.rod([side*0.021,0.722,-0.044],[-side*0.107,0.808,-0.12],0.014,black,s.metal)
    mic.rod([-side*0.107,0.808,-0.12],[-side*0.151,0.839,-0.145],0.023,graphite,s.metal)
    mic.rod([-side*0.142,0.832,-0.139],[-side*0.153,0.84,-0.146],0.026,0xee7656,s.light,1,14)
    mic.rod([-side*0.153,0.84,-0.146],[-side*0.231,0.893,-0.193],0.029,0x333537,s.fabric,1,14)
  }
}

// The projection wall spans a chord of the pavilion. Return both ends to
// the curved lining, leaving an acoustic cavity behind the screen.
function stageReturns(k: Kit) {
  const s = k.surfaces
  const radius = pavilion.glass - 0.48
  const wall = (x: number) => pavilion.z - Math.sqrt(radius ** 2 - x ** 2)
  const x = 8.218,
    start = wall(x),
    end = -7.824
  const span = end - start
  for (const side of sides) {
    const bay = k.at(x * side, 0, (start + end) / 2)
    bay.box(0, 4.955, 0, 0.15, 9.91, span + 0.14, 0x493529, s.fabric)
    for (let j = 0; j < 17; j++)
      bay.box(0.087 * side, 4.97, ((j - 8) * span) / 17, 0.143, 9.94, 0.115, j % 3 ? oak : maple, s.wood)
    for (const y of [0.288, 4.93, 9.823]) {
      bay.box(0.149 * side, y, 0, 0.106, 0.133, span, 0x694a39, s.wood)
      bay.box(0.205 * side, y - 0.03, 0, 0.032, 0.048, span, ivory, s.light, 1.436)
    }
  }
  // A sloped acoustic reflector closes the narrow gap to the rear wall.
  const hood = new T.BoxGeometry(16.55, 0.13, 1, 48)
  const p = hood.attributes.position
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) > 0 ? -8.12 : wall(p.getX(i))
    p.setZ(i, z)
    p.setY(i, p.getY(i) + canopyAt(z - pavilion.z) - 0.368)
  }
  hood.computeVertexNormals()
  k.shape(hood, new T.Matrix4(), 0x74533d, s.wood)
  for (const r of [14.77, 13.78, 12.79, 11.8, 10.81]) {
    const arc = Math.min(Math.asin(x / r), Math.acos((pavilion.z + 8.305) / r))
    const segments = Math.ceil(arc * r * 2)
    const point = (j: number): [number, number, number] => {
      const a = ((j / segments) * 2 - 1) * arc
      const dz = -r * Math.cos(a)
      return [r * Math.sin(a), canopyAt(dz) - 0.303, pavilion.z + dz]
    }
    for (let i = 0; i < segments; i++) {
      const lit = r === 14.77
      k.rod(point(i), point(i + 1), lit ? 0.037 : 0.023, lit ? ivory : 0x503326, lit ? s.light : s.wood)
    }
  }
}

export function stage(k: Kit) {
  stageReturns(k)
  const s = k.surfaces
  const { width: w, height: h, y, z } = screen
  // Black acoustic baffle wall with a flush shadow gap around the silver screen.
  k.box(0, 4.969, -7.986, 16.517, 10.018, 0.512, black, s.fabric)
  k.box(0, y, z - 0.277, w + 0.155, h + 0.155, 0.505, 0x101114)
  k.box(0, y, z - 0.018, w + 0.015, h + 0.015, 0.034, 0x010102, s.light)
  for (const side of sides) {
    const wing = k.at(side * 7.216, 0, -7.449)
    wing.box(0, 4.91, 0, 1.854, 9.559, 0.584, graphite, s.fabric)
    wing.box(0, 5.02, 0.294, 1.757, 9.032, 0.042, black)
    for (let i = 0; i < 9; i++)
      wing.box(side * (0.077 + i * 0.103), 5.118, 0.319, 0.083, 9.264, 0.136, i % 3 ? oak : maple, s.wood)
    const speaker = wing.at(-side * 0.442, 5.817, 0.314)
    speaker.round(0, 0, 0, 0.559, 2.703, 0.164, 0.044, 0x080a0e)
    for (let j = -2; j <= 2; j++) speaker.box(0, j * 0.514, 0.084, 0.473, 0.502, 0.024, 0x343538, s.perforated)
  }
  k.box(0, 9.633, -7.743, 16.517, 0.718, 1.043, graphite)
  sweep(k, 0, 16.517, 9.809, 10.034, -8.274, -6.694, maple, s.wood, 0, 0.36)
  sweep(k, 0, 16.317, 9.68, 9.834, -7.114, -6.748, black, s.paint, 0.36, 0.36)
}
