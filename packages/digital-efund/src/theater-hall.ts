import { Kit, PI, random, sides, TAU } from './kit'
import { gold, ink, ivory, ruby, scarlet, timber, trim, type TheaterArt } from './theater-art'
import {
  aisleX,
  auditorium,
  firstZ,
  levelAt,
  rise,
  rowEdge,
  rowPitch,
  rows,
  rowZ,
  screen,
  stageX,
  type CinemaSeat,
} from './theater-plan'

// Thin strips of brass catch the aisle lights, even with house lights down.
const ebony = 0x2c202c,
  carpet = 0x53182c,
  wall = 0x362134,
  glow = 0xffb650
const blocks = [
  [-5.938, 4.42],
  [0, 6.23],
  [5.938, 4.42],
] as const
export function bowl(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  k.box(0, -0.326, 1.6, 21.28, 0.36, 19.88, ink)
  k.box(0, -0.19, 1.6, 21.31, 0.047, 19.915, trim, s.metal)
  k.box(0, -0.079, 1.6, 21.28, 0.159, 19.88, 0x402039, s.fabric)
  const hall = k.at(stageX, 0, 0)
  // Carpeted thrust stage below the proscenium.
  for (let i = 0; i < 3; i++) {
    const depth = 3.48 - i * 0.362
    hall.slab(0, 0.076 + i * 0.154, -8.01 + depth / 2, 15.503 - i * 0.48, 0.154, depth, 0.224, timber, s.wood)
    hall.slab(
      0,
      0.136 + i * 0.154,
      -8.01 + depth / 2,
      15.523 - i * 0.48,
      0.036,
      depth + 0.02,
      0.224,
      gold,
      s.metal,
    )
    hall.slab(
      0,
      0.153 + i * 0.154,
      -8.01 + depth / 2,
      15.532 - i * 0.48,
      0.013,
      depth + 0.031,
      0.224,
      ruby,
      s.fabric,
    )
  }
  for (let j = -6; j <= 6; j++) {
    hall.box(j * 1.12, 0.537, -5.617, 0.47, 0.127, 0.265, ink)
    hall.box(j * 1.12, 0.614, -5.617, 0.37, 0.029, 0.147, ivory, s.light, 2.1)
    hall.face(j * 1.12, 0.67, -5.5, 0.675, 0.553, s.halo, glow)
  }
  // Three discrete treads at each level change. Doors onto each row
  // are level, so the feet never stand on the edge of two platforms.
  for (let row = 0; row < rows; row++) {
    const z = rowZ(row),
      h = levelAt(row)
    const start = row === 0 ? -4.495 : rowEdge(row)
    const end = row === rows - 1 ? 11.48 : rowEdge(row + 1)
    for (const [x, w] of blocks) {
      hall.box(
        x,
        (h - 0.094) / 2,
        (start + end) / 2,
        w,
        h + 0.108,
        end - start,
        row % 2 ? 0x491929 : 0x53192c,
        s.fabric,
      )
      hall.box(x, h - 0.069, end - 0.009, w, 0.056, 0.027, trim, s.metal)
      for (const side of sides)
        hall.box(x + side * (w / 2 - 0.074), h + 0.012, (start + end) / 2, 0.025, 0.009, end - start, trim)
    }
    for (const sign of sides) {
      const a = hall.at(sign * aisleX, 0, 0)
      const riseAt = z + 0.402
      const landing = row === 0 ? start : z - 0.814
      const depth = (row === rows - 1 ? end : riseAt) - landing
      a.box(0, (h - 0.087) / 2, landing + depth / 2, 1.238, h + 0.106, depth, carpet, s.fabric)
      if (row < rows - 1)
        for (let j = 0; j < 3; j++) {
          const top = h + ((j + 1) * rise) / 3
          const step = (rowPitch - 1.216) / 3
          const edge = riseAt + j * step
          a.box(0, (top - 0.101) / 2, edge + step / 2, 1.238, top + 0.101, step, carpet, s.fabric)
          a.box(0, top - 0.02, edge, 1.233, 0.04, 0.024, gold, s.metal)
          for (const side of sides)
            a.box(side * 0.477, top + 0.004, edge + 0.017, 0.223, 0.018, 0.049, ivory, s.light, 1.73)
        }
      const x = sign * -0.618
      a.box(x, h + 0.004, z - 0.544, 0.355, 0.029, 0.29, trim, s.metal)
      a.face(x, h + 0.021, z - 0.544, 0.324, 0.248, art.row[row]!, 0xffffff, 1, -PI / 2)
    }
  }
  for (const [x, w] of blocks) {
    hall.box(x, levelAt(rows - 1) / 2, 11.472, w, levelAt(rows - 1), 0.129, ebony, s.wood)
    hall.box(x, levelAt(rows - 1) - 0.215, 11.545, w, 0.025, 0.016, gold, s.metal)
  }
}

// Shared, rigid upholstery with a separate bolster and padded armrests.
function chair(k: Kit, seat: CinemaSeat) {
  const s = k.surfaces
  const shade = seat.row % 2 ? 0xaa1935 : 0xb72039
  k.shadow(0, 0, 0, 1.283, 1.254)
  k.box(0, 0.169, 0, 0.701, 0.309, 0.612, ink)
  k.box(0, 0.304, 0, 0.856, 0.17, 0.693, 0x52192a)
  k.round(0, 0.419, 0.022, 0.877, 0.183, 0.696, 0.078, scarlet, s.fabric)
  const back = k.at(0, 0.894, -0.287, 0, 1, -0.106)
  back.round(0, 0, 0, 0.963, 1.098, 0.221, 0.109, ruby, s.fabric)
  back.round(0, 0.014, 0.068, 0.869, 1.001, 0.179, 0.087, shade, s.fabric)
  back.round(0, 0.373, 0.106, 0.754, 0.265, 0.194, 0.081, 0xc02a41, s.fabric)
  // The rear shell is visible in the spectator view.
  back.round(0, -0.058, -0.089, 0.844, 0.853, 0.072, 0.036, 0x651528, s.fabric)
  back.box(0, 0.378, -0.119, 0.772, 0.024, 0.023, trim, s.metal)
  back.round(0, 0.244, -0.135, 0.216, 0.116, 0.024, 0.009, gold, s.metal)
  back.box(0, 0.244, -0.149, 0.188, 0.095, 0.009, 0x3d2025)
  for (const sign of sides) {
    const a = k.at(sign * 0.483, 0, 0.012)
    a.box(0, 0.361, 0, 0.106, 0.56, 0.594, ebony)
    a.round(0, 0.654, 0, 0.172, 0.136, 0.705, 0.05, 0x412534)
    a.cyl(0, 0.722, 0.182, 0.073, 0.014, gold, s.metal)
    a.cyl(0, 0.732, 0.182, 0.058, 0.009, ink)
    a.box(0, 0.534, 0.304, 0.092, 0.026, 0.018, glow, s.light)
  }
}

export function beverage(k: Kit) {
  const s = k.surfaces
  k.cyl(0, 0.122, 0, 0.074, 0.243, 0xce3331, s.paint, 1.238)
  k.cyl(0, 0.132, 0, 0.087, 0.047, 0xffded2, s.paint, 1.036)
  k.cyl(0, 0.254, 0, 0.099, 0.026, 0xffedd5)
  k.rod([0, 0.251, 0], [0.032, 0.385, -0.021], 0.012, 0xe7ac76)
}

export function popcorn(k: Kit, detail = false) {
  const s = k.surfaces,
    rand = random(97)
  k.cyl(0, 0.119, 0, 0.094, 0.241, 0xf9dfb6, s.paint, 1.377, 16)
  for (let j = 0; j < 8; j++) {
    const a = k.at(0, 0, 0, (j * TAU) / 8)
    a.rod([0, 0.008, 0.088], [0, 0.235, 0.125], 0.016, scarlet, s.paint, 1.431)
  }
  k.cyl(0, 0.234, 0, 0.135, 0.025, 0xee8360)
  k.cyl(0, 0.255, 0, 0.127, 0.039, 0xffdc85)
  for (let j = 0; j < (detail ? 36 : 13); j++) {
    const rad = rand() * 0.124,
      a = rand() * TAU
    k.box(
      rad * Math.cos(a),
      0.296 + rand() * 0.037 - rad * 0.267,
      rad * Math.sin(a),
      0.042,
      0.043,
      0.043,
      rand() > 0.59 ? 0xeeb456 : 0xffefba,
    )
  }
}

export function audience(k: Kit) {
  for (const seat of auditorium) {
    const chairKit = k.at(seat.x, levelAt(seat.row), seat.z, seat.yaw)
    chair(chairKit, seat)
    if ((seat.row * 11 + seat.column) % 7 === 1) beverage(chairKit.at(0.483, 0.718, 0.191))
    if ((seat.row * 8 + seat.column) % 9 === 4) popcorn(chairKit.at(-0.492, 0.72, 0.163))
  }
}

export function stage(k: Kit) {
  const s = k.surfaces
  k.box(0, 4.935, -8.06, 16.52, 9.977, 0.352, ink)
  for (const sign of sides) {
    const line = k.at(sign * 7.376, 0, -7.433)
    line.box(0, 4.912, 0, 1.684, 9.087, 0.496, ruby, s.fabric)
    for (let j = 0; j < 11; j++) {
      const x = sign * (j - 5) * 0.152
      line.cyl(
        x,
        4.903,
        0.224 + Math.cos(j * 2.46) * 0.104,
        0.133,
        8.849,
        j % 2 ? 0x991a37 : 0xbe2843,
        s.fabric,
        1,
        10,
      )
    }
    for (const side of sides) line.box(0.83 * side, 4.977, 0.314, 0.07, 9.001, 0.108, gold, s.metal)
    for (let j = 0; j < 3; j++) {
      const z = 0.324 + j * 0.093
      line.box(0, 1.094 + j * 0.088, z, 1.603, 0.046, 0.07, ivory, s.light, 1.237)
    }
    // Side speaker arrays and their brass mounting hardware.
    for (let j = 0; j < 4; j++) {
      const box = line.at(-sign * 0.019, 5.917 - j * 0.493, 0.712, sign * 0.24)
      box.round(0, 0, 0, 0.776, 0.46, 0.571, 0.032, 0x231f26)
      box.box(0, 0, 0.301, 0.724, 0.399, 0.033, 0x332e38, s.perforated)
      box.box(sign * 0.264, -0.103, 0.335, 0.068, 0.043, 0.012, trim)
    }
  }
  const { width: w, height: h, y, z } = screen
  k.box(0, y, z - 0.264, w + 0.611, h + 0.716, 0.44, 0x1a1522)
  k.box(0, y, z - 0.101, w + 0.417, h + 0.472, 0.164, gold, s.metal)
  k.box(0, y, z - 0.064, w + 0.322, h + 0.374, 0.099, ink)
  k.box(0, y, z - 0.018, w + 0.013, h + 0.012, 0.034, 0x020308, s.light)
  for (const sign of sides) {
    k.box(sign * (w / 2 + 0.241), y, z + 0.012, 0.031, h + 0.579, 0.022, ivory, s.light, 1.932)
    k.box(0, y + sign * (h / 2 + 0.278), z + 0.012, w + 0.513, 0.031, 0.022, ivory, s.light, 1.54)
  }
  k.box(0, 9.64, -7.477, 16.524, 0.638, 1.261, timber, s.wood)
  for (let j = 0; j < 3; j++) {
    k.box(0, 9.439 + j * 0.193, -6.842, 16.563, 0.058, 0.06, j === 1 ? ivory : gold, j === 1 ? s.light : s.metal)
  }
  for (let j = -19; j <= 19; j++) k.cyl(j * 0.396, 9.64, -6.744, 0.039, 0.164, ivory, s.light, 1, 8, 1.825)
  // Subwoofer grilles below the screen.
  for (let j = -9; j <= 9; j++) {
    const a = k.at(j * 0.653, 1.118, -7.17)
    a.box(0, 0, 0, 0.637, 0.999, 0.563, 0x1b1622)
    a.box(0, 0, 0.301, 0.578, 0.883, 0.034, 0x42323b, s.perforated)
  }
}

function sconce(k: Kit) {
  const s = k.surfaces
  k.box(0, 0, 0, 0.44, 1.44, 0.193, trim, s.metal)
  k.box(0, 0.006, 0.13, 0.314, 1.282, 0.18, ivory, s.light, 1.62)
  k.box(0, 0, 0.236, 0.043, 1.28, 0.052, gold, s.metal)
  for (const side of sides) k.box(0, 0.566 * side, 0.217, 0.402, 0.067, 0.122, gold, s.metal)
  k.face(0, 0, 0.34, 2.66, 3.605, s.halo, glow, 1.2)
}
export function sideWall(k: Kit, art: TheaterArt, side: number, full: boolean) {
  const s = k.surfaces
  const height = full ? 9.96 : 3.71
  k.box(0, height / 2, 0, 19.682, height, 0.281, wall, s.fabric)
  for (let j = 0; j < 11; j++) {
    const z = -7.025 + 1.78 * j
    const a = k.at(side * (z - 1.6), 0, 0.176)
    const base = Math.max(0, Math.min(5, Math.floor((z - firstZ + rowPitch * 0.66) / rowPitch))) * rise
    const top = full ? height - 0.283 : 3.64 + base * 0.6
    const h = top - base
    a.box(0, base + h / 2, 0, 1.693, h, 0.138, j % 2 ? 0x482434 : 0x552039, s.fabric)
    a.box(0, base + h / 2, 0.093, 1.431, h - 0.298, 0.075, 0x6b203d, s.fabric)
    for (const sign of sides) a.box(0.821 * sign, base + h / 2, 0.117, 0.042, h, 0.056, gold, s.metal)
    a.box(0, top - 0.078, 0.095, 1.769, 0.084, 0.18, ivory, s.light)
    if (j === 2 || j === 9) {
      const door = a.at(0, base, 0.18)
      door.box(0, 1.126, 0, 1.576, 2.25, 0.093, timber, s.wood)
      door.box(0, 1.106, 0.056, 1.414, 2.14, 0.07, ebony)
      for (const sign of sides) {
        door.box(0.08 * sign, 1.1, 0.121, 0.043, 0.354, 0.062, gold, s.metal)
        door.box(0.68 * sign, 1.082, 0.12, 0.042, 2.123, 0.056, trim, s.metal)
      }
      door.face(0, 2.61, 0.081, 1.28, 0.274, art.exit)
    } else if (j % 2 === 0) sconce(a.at(0, base + 1.938, 0.199, 0, 0.82))
    if (full && j % 2 === 1) {
      const speaker = a.at(0, 5.57 + base, 0.236, 0, 1, 0.208)
      speaker.box(0, 0, 0, 1.118, 1.53, 0.664, ink)
      speaker.box(0, 0, 0.331, 0.932, 1.389, 0.074, 0x493e4c, s.perforated)
      speaker.box(0, -0.548, 0.381, 0.164, 0.053, 0.021, gold)
    }
  }
  for (let i = 0; i < 3; i++)
    k.box(
      0,
      height - 0.284 + i * 0.134,
      0.108,
      19.763,
      0.063,
      0.221,
      i === 1 ? ivory : trim,
      i === 1 ? s.light : s.wood,
    )
}

export function ceiling(k: Kit) {
  const s = k.surfaces
  k.box(0, 10.141, 1.56, 16.811, 0.372, 20, 0x14121c)
  const rand = random(131)
  for (let j = 0; j < 8; j++) {
    const a = k.at(0, 9.907, j * 2.38 - 6.33)
    a.box(0, 0, 0, 16.551, 0.081, 2.251, ink, s.fabric)
    for (const sign of sides) {
      a.box(sign * 6.842, -0.065, 0, 0.054, 0.04, 2.346, ivory, s.light)
      a.box(sign * 6.536, -0.121, 0, 0.227, 0.233, 2.404, timber, s.wood)
      for (let i = 0; i < 3; i++)
        a.cyl(sign * (1.914 + i * 1.626), -0.052, 0.046, 0.086, 0.035, 0xffe2b5, s.light)
    }
    for (let i = 0; i < 67; i++)
      a.box(rand() * 12 - 6, -0.07, rand() * 2.108 - 1.054, 0.029, 0.024, 0.023, 0xabc9ff, s.light)
  }
  k.box(0, 5.08, 11.42, 16.554, 9.983, 0.281, wall, s.fabric)
  k.box(0, 6.154, 11.201, 6.575, 1.223, 0.173, ink)
  for (const sign of sides) k.box(sign * 2.333, 6.165, 11.098, 0.565, 0.564, 0.066, 0x657495)
}
