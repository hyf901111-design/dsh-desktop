import { Kit, PI, sides } from './kit'
import {
  amber,
  fronds,
  laptop,
  cup,
  gold,
  ink,
  iron,
  print,
  plant,
  porcelain,
  red,
  stack,
  teal,
  walnut,
} from './props'

import { deskFrames, desks, director, rearOffset, wallRow } from './layout'

function monitor(k: Kit, desk: string, screen: number, arm: boolean) {
  const s = k.surfaces
  if (!arm) {
    k.slab(0, 0.024, 0, 0.349, 0.047, 0.211, 0.032, iron, s.metal)
    k.box(0, 0.19, -0.024, 0.073, 0.36, 0.058, iron, s.metal)
  } else {
    k.box(0, 0.334, -0.097, 0.083, 0.071, 0.193, iron, s.metal)
  }
  const bezel = k.bezel(0.378, 0.778, 0.458, 0.052, 0.024, ink, s.metal)
  k.round(0, 0.373, -0.036, 0.52, 0.248, 0.063, 0.025, iron)
  k.monitor(desk, bezel, 0.384, 0.027, 0.731, 0.407, s.screens[screen], screen === 2 ? 0.86 : 1.36)
  k.box(0.34, 0.164, 0.027, 0.021, 0.007, 0.004, 0x85fbe5, s.light, 2)
  k.box(0, 0.169, 0.027, 0.067, 0.009, 0.003, 0x7d8893, s.metal)
}

export function keyboard(k: Kit, mouseColor: number) {
  const s = k.surfaces
  k.slab(0, 0.006, 0, 1.027, 0.012, 0.339, 0.032, 0x2f3031, s.fabric)
  k.round(-0.099, 0.031, -0.019, 0.541, 0.041, 0.179, 0.018, ink)
  for (let j = 0; j < 4; j++) {
    k.box(-0.135, 0.053, -0.079 + j * 0.039, 0.412, 0.01, 0.027, j === 0 ? 0x8b98a1 : 0x74808b)
    k.box(0.116, 0.053, -0.079 + j * 0.039, 0.065, 0.011, 0.027, iron)
  }
  for (let i = 0; i < 10; i++) k.box(-0.31 + i * 0.04, 0.06, -0.035, 0.006, 0.006, 0.154, iron)
  k.box(-0.148, 0.063, 0.045, 0.213, 0.009, 0.03, 0xb8b8aa)
  k.box(-0.341, 0.063, -0.079, 0.031, 0.013, 0.029, red)
  k.ellipsoid(0.306, 0.041, 0.007, 0.054, 0.039, 0.084, mouseColor, s.paint, true)
  k.box(0.306, 0.08, -0.023, 0.009, 0.009, 0.042, ink)
}

function taskLight(k: Kit) {
  const s = k.surfaces
  k.cyl(0, 0.018, 0, 0.094, 0.036, iron, s.metal)
  k.rod([0, 0.021, 0], [0.05, 0.334, -0.02], 0.017, ink, s.metal)
  k.rod([0.05, 0.334, -0.02], [-0.156, 0.507, 0.069], 0.016, ink, s.metal)
  k.ellipsoid(0.05, 0.334, -0.02, 0.031, 0.033, 0.032, gold, s.metal)
  const hood = k.at(-0.175, 0.461, 0.082, 0, 1, -0.32, -0.48)
  hood.cyl(0, 0, 0, 0.112, 0.14, 0x3f4245, s.metal, 0.39)
  hood.cyl(0, -0.073, 0, 0.105, 0.013, 0xffdf8e, s.light, 1, 12, 3)
}

function place(k: Kit, i: number, width: number) {
  // The screen faces local +Z. The timber edge and writing mat align with the aisle.
  const s = k.surfaces
  // Scale the desktop accessories about the keyboard, keeping the seated
  // typing position and the height of the worktop the same for both sizes.
  const scale = width / 1.756
  const f = k.at(0, 0.81, 0.168 * (1 - scale), 0, scale)
  const desk = desks[i].id
  const two = [0, 1, 2, 4, 6, 7, 9, 11, 13, 16, 17, 18, 21, 22, 24, 27, 29, 31, 33, 36, 38].includes(i)
  if (i === 4) {
    // Window-end engineer station, two small displays below the wide top one.
    f.box(-0.111, 0.411, -0.271, 0.052, 0.813, 0.056, iron, s.metal)
    f.box(-0.111, 0.213, -0.226, 1.024, 0.06, 0.062, iron, s.metal)
    for (const sign of sides)
      monitor(f.at(-0.111 + sign * 0.256, -0.045, -0.173, -sign * 0.106, 0.652), desk, sign > 0 ? 1 : 3, true)
    monitor(f.at(-0.125, 0.211, -0.189, 0, 1.081), desk, 4, true)
  } else if (two) {
    f.box(0, 0.216, -0.247, 0.048, 0.43, 0.056, iron, s.metal)
    f.box(0, 0.337, -0.284, 0.826, 0.049, 0.044, iron, s.metal)
    for (const sign of sides)
      monitor(f.at(0.39 * sign, 0, -0.155, -0.176 * sign, 0.93), desk, sign === 1 ? (i + 1) % 5 : i % 2 === 0 ? 4 : 0, true)
  } else monitor(f.at(-0.06, 0, -0.173, 0.034 * ((i % 3) - 1), 1.12), desk, i % 5, false)
  keyboard(f.at(-0.029, 0, 0.168, 0.023 * ((i % 4) - 2)), i === 25 ? red : i % 3 ? porcelain : iron)
  if (i % 2 === 0) cup(f.at(-0.594, 0, 0.184, i), [0xffedce, 0xd6532c, 0x3e8794][i % 3], true, i === 2 || i === 6)
  if (!two) {
    if (i % 2 && i !== 25) plant(f.at(-0.708, 0, -0.163, 0, 0.307), i + 2, i % 3 ? porcelain : walnut)
    else if (i !== 25) {
      f.cyl(-0.714, 0.093, -0.18, 0.079, 0.185, teal, s.metal)
      for (let j = 0; j < 4; j++)
        f.rod(
          [-0.73, 0.13, -0.202],
          [-0.774 + j * 0.033, 0.237 + (j % 3) * 0.04, -0.19 + j * 0.008],
          0.01,
          j % 2 ? red : amber,
        )
    }
    if (i === 5 || i === 12) taskLight(f.at(0.718, 0, -0.18))
  }
  if (i === 10 || i === 4 || i === 13) laptop(f.at(0.519, 0.01, 0.079, -0.358, 0.831), desk)
  else if (i === 25) {
    f.box(-0.653, 0.046, -0.108, 0.289, 0.091, 0.184, 0x3f8ea5)
    f.box(-0.653, 0.098, -0.108, 0.26, 0.008, 0.151, porcelain)
    f.box(0.63, 0.017, -0.151, 0.115, 0.032, 0.081, red)
  } else if (i % 4 === 2) stack(f.at(0.669, 0, 0.13), 2)
  else if (i % 3 === 1) {
    const note = f.at(0.63, 0, 0.124, -0.126)
    note.box(0, 0.015, 0, 0.196, 0.027, 0.266, i % 2 ? 0xffe4af : teal)
    note.box(-0.068, 0.031, 0, 0.008, 0.009, 0.266, gold)
    note.box(0.049, 0.039, 0, 0.014, 0.016, 0.184, ink)
  }
  if (i % 3 === 1) {
    const memo = f.at(0.26, 0.18, -0.136, 0, 1, 0.05, 0.103)
    memo.box(0, 0, 0, 0.096, 0.083, 0.005, 0xffcc44)
    for (let line = 0; line < 3; line++) memo.box(0, 0.018 - 0.014 * line, 0.003, 0.061, 0.004, 0.002, walnut)
  }
  if (i === 2 || i === 6) {
    const headphones = f.at(-0.705, 0, 0.074, -0.178)
    headphones.cyl(0, 0.016, 0, 0.105, 0.028, ink, s.metal)
    headphones.box(0, 0.166, 0, 0.021, 0.299, 0.022, iron, s.metal)
    headphones.at(0, 0.208, 0, 0, 1, PI / 2).ring(0, 0, 0, 0.137, 0.019, ink, s.metal)
    for (const sign of sides) {
      headphones.ellipsoid(0.112 * sign, 0.152, 0, 0.047, 0.082, 0.072, 0x182139, s.fabric, true)
      headphones.ellipsoid(0.137 * sign, 0.152, 0, 0.026, 0.068, 0.059, 0xcb7847, s.metal, true)
    }
  }
  // Lockable pedestal, on alternating ends of the pods.
  if (i % 3 !== 1 && i !== 15) {
    const a = (width / 2 - 0.214) * (i % 3 === 0 ? -1 : 1)
    k.shadow(a, 0, 0, 0.96, 1.07)
    k.round(a, 0.342, 0.016, 0.403, 0.619, 0.648, 0.027, 0xdde1d6)
    for (let j = 0; j < 3; j++) {
      k.box(a, 0.157 + j * 0.187, 0.349, 0.38, 0.177, 0.031, 0xe9e0cd)
      k.box(a, 0.207 + j * 0.187, 0.37, 0.129, 0.02, 0.019, iron, s.metal)
    }
  }
}

const white = 0xf2f1e9,
  grille = 0x24272a
function printer(k: Kit) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 1.306, 1.157)
  k.round(0, 0.423, 0, 0.686, 0.814, 0.681, 0.029, 0xe1e0dd)
  for (let i = 0; i < 4; i++) {
    k.box(0, 0.118 + 0.148 * i, 0.345, 0.66, 0.142, 0.021, 0xeae8e4)
    k.box(0, 0.142 + 0.148 * i, 0.357, 0.218, 0.017, 0.01, 0x484849)
  }
  k.round(0, 0.889, 0, 0.711, 0.392, 0.701, 0.028, grille, s.lacquer)
  k.box(0, 0.873, 0.352, 0.532, 0.167, 0.011, 0x141619)
  k.box(0, 0.819, 0.363, 0.387, 0.018, 0.151, white)
  k.box(-0.279, 0.886, 0.361, 0.101, 0.286, 0.048, 0xeae9e5)
  k.round(0, 1.08, 0, 0.705, 0.084, 0.713, 0.013, white)
  k.round(0.124, 1.169, 0.022, 0.444, 0.129, 0.592, 0.032, white)
  k.box(-0.183, 1.136, 0, 0.329, 0.036, 0.488, 0x33383a)
  k.box(-0.187, 1.159, 0, 0.306, 0.012, 0.423, white)
  k.at(0.228, 1.052, 0.382, 0, 1, -0.57).box(0, 0, 0, 0.21, 0.144, 0.04, grille)
  k.at(0.228, 1.052, 0.382, 0, 1, -0.57).face(0, 0, 0.022, 0.168, 0.114, s.screens[0])
}
function orchids(k: Kit) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 3.124, 1.275)
  k.box(0, 0.73, 0, 2.327, 1.458, 0.431, 0xf1f2ec)
  k.box(0, 1.46, 0, 2.232, 0.023, 0.371, 0x373427)
  for (let i = 0; i < 8; i++) {
    const f = k.at((i - 3.5) * 0.278, 1.46, 0, i * 2.392)
    fronds(f.at(0, 0, 0, 0, 0.389), 200 + i, 13)
    const flower = i % 3 === 1 ? 0xc575c4 : 0xb32e8d
    for (let j = 0; j < 2; j++) {
      const stem = f.at(0, 0, 0, j * 2.155, 0.814 + 0.122 * ((j + i) % 3))
      stem.rod([0, 0, 0.015], [0.026, 0.425, 0.048], 0.008, 0x406032)
      stem.rod([0.026, 0.425, 0.048], [0, 0.617, 0.215], 0.006, 0x405e26)
      for (let m = 0; m < 4; m++) {
        const a = stem.at(
          m % 2 ? -0.029 : 0.049,
          0.43 + m * 0.064,
          0.086 + 0.052 * m,
          (m % 2 ? -0.59 : 0.4) + j * 0.3,
          1,
          -0.367,
        )
        for (let l = 0; l < 5; l++)
          a.at(0, 0, 0, 0, 1, 0, l * 1.257).ellipsoid(0, 0.036, 0, 0.033, 0.04, 0.016, flower, s.foliage)
        a.ellipsoid(0, 0, 0.02, 0.019, 0.022, 0.015, 0xffcd56, s.foliage)
      }
    }
  }
}
function bin(k: Kit) {
  k.round(0, 0.154, 0, 0.242, 0.308, 0.253, 0.027, 0xdfded6)
  k.round(0, 0.298, 0, 0.261, 0.044, 0.269, 0.015, white)
  k.box(0, 0.322, 0, 0.209, 0.008, 0.218, 0xa79b86)
}
const jackets = new Map<number, number>([
  [3, 0x394455],
  [6, 0xb07c4f],
  [11, 0x433735],
  [12, 0x283034],
  [17, 0x3a4153],
  [10, 0x28292c],
  [15, 0x552c41],
  [21, 0x393435],
  [29, 0x3d4651],
])
export function chairJacket(k: Kit, i: number) {
  const c = jackets.get(i)
  if (!c) return
  const s = k.surfaces
  for (let j = 0; j < 5; j++) {
    const p = k.at(0, 0.487 + 0.106 * j, -0.286 - 0.01 * j, 0, 1, -0.096, ((j % 3) - 1) * 0.033)
    p.round(0, 0, 0, 0.534 - j * 0.012, 0.147, 0.189, 0.068, c, s.fabric)
  }
  for (const sign of sides) {
    const f = k.at(sign * 0.227, 0.849, -0.286, 0, 1, 0.164, sign * 0.117)
    f.round(0, -0.214, 0, 0.134, 0.646, 0.155, 0.066, c, s.fabric)
  }
  k.round(0, 1.032, -0.29, 0.437, 0.149, 0.256, 0.071, c, s.fabric)
  k.round(0, 0.651, -0.322, 0.469, 0.541, 0.128, 0.053, c, s.fabric)
  if (i === 15) {
    // The patterned jacket at the end of the middle bank is visible
    // from both the moss wall and the orchid planter.
    for (let j = 0; j < 26; j++) {
      const x = (((j * 59) % 43) - 21) * 0.01
      const y = 0.434 + ((j * 29) % 56) * 0.009
      k.at(x, y, -0.394, 0, 1, 0, Math.sin(j) * 0.86).round(
        0,
        0,
        0,
        0.067,
        0.039,
        0.014,
        0.006,
        [0x9c4f66, 0x253449, 0xd1bcbf][j % 3],
        s.fabric,
      )
    }
  }
}
function workStation(k: Kit, i: number) {
  const s = k.surfaces
  const w = deskFrames[i].width
  const half = w / 2
  k.shadow(0, 0, 0, w + 0.756, 1.681)
  for (const sign of sides) {
    const t = k.at(sign * (half - 0.102), 0, 0)
    t.box(0, 0.039, 0, 0.098, 0.057, 0.764, white, s.paint)
    t.box(0, 0.248, 0, 0.091, 0.426, 0.087, white)
    t.box(0, 0.582, 0, 0.078, 0.362, 0.078, 0xd6dbd9)
    t.box(0, 0.727, 0, 0.092, 0.075, 0.662, white)
  }
  k.box(0, 0.697, 0, w - 0.202, 0.082, 0.078, white)
  k.box(0, 0.779, 0, w, 0.049, 0.829, 0xd3af83, s.wood)
  k.box(0, 0.808, 0, w, 0.008, 0.829, 0xf2dcb5, s.wood)
  const divider = i % 6 === 3 ? 0x919699 : i % 2 ? 0xb6b2a9 : 0xc5bfb1
  if (!wallRow.includes(desks[i])) {
    k.round(0, 1.076, -0.407, w - 0.004, 0.661, 0.03, 0.014, divider, s.fabric)
    k.box(0.346 - half, 1.351, -0.387, 0.431, 0.102, 0.023, 0xf3f2e9)
    if (![0, 6, 9, 11, 15, 17, 18, 20, 21, 22, 27].includes(i)) {
      const sign = desks[i].yaw === PI ? -1 : 1
      k.round((half - 0.008) * sign, 1.074, -0.041, 0.028, 0.649, 0.743, 0.014, divider, s.fabric)
    }
  } else {
    // The last row faces the plain illuminated wall, without raised fabric screens.
    k.box(0, 0.631, -0.389, w - 0.033, 0.221, 0.025, 0xcfcec8)
    if (desks[i] === wallRow[0]) stack(k.at(0.217 - half, 0.819, -0.181), 5)
  }
  k.box(0.326 - half, 0.761, 0.394, 0.129, 0.037, 0.058, 0x303438)
  place(k, i, w)
  if (i % 3 === 1 || i === 15) {
    const t = k.at(0.269 - half, 0, -0.049)
    t.round(0, 0.236, 0, 0.227, 0.457, 0.469, 0.011, 0x262929)
    t.box(0, 0.35, 0.235, 0.196, 0.026, 0.011, 0x1a1b1a)
    t.box(0, 0.282, 0.237, 0.028, 0.022, 0.011, 0x5098b5)
  }
  if (i === 15) {
    stack(k.at(-0.595, 0.818, 0.115, 0.071), 2)
    cup(k.at(-0.376, 0.818, -0.029), 0xc8dd99)
  }
  if (i === 0 || i === 11 || i === 27) {
    const p = k.at(half - 0.257, 0.812, 0.156, 0.21, 1, -0.527)
    p.round(0, 0.078, 0.012, 0.195, 0.181, 0.05, 0.018, 0xd6d6d0)
    p.round(-0.106, 0.086, 0.034, 0.064, 0.211, 0.063, 0.02, 0x303235)
    for (let j = 0; j < 9; j++)
      p.box(0.044 * (j % 3) - 0.021, 0.052 + 0.031 * Math.floor(j / 3), 0.041, 0.031, 0.022, 0.008, 0x373a3b)
  }
}
export function workspace(k: Kit) {
  for (const [i, frame] of deskFrames.entries())
    if (desks[i] !== director) workStation(k.at(frame.x, 0, frame.z, frame.yaw), i)
  const s = k.surfaces
  k.box(4.93, 1.548, -0.401, 0.699, 3.097, 0.813, white)
  k.box(4.93, 0.052, -0.401, 0.712, 0.104, 0.825, 0x8c8981)
  print(k.at(4.566, 1.867, -0.397, -PI / 2, 0.925), true)
  const whiteTrolley = k.at(10.232, 0, -3.703, -PI / 2)
  whiteTrolley.round(0, 0.227, 0, 0.725, 0.388, 0.727, 0.071, 0x969795, s.fabric)
  for (let i = 0; i < 3; i++)
    whiteTrolley
      .at(0, 0.462 + i * 0.102, 0, i * 0.263)
      .round(0, 0, 0, 0.661, 0.141, 0.437, 0.052, [0xded9d2, 0x393634, 0x303135][i], s.fabric)
  k.round(9.656, 0.269, -3.612, 0.196, 0.541, 0.541, 0.041, 0x202526)
  k.round(9.621, 0.446, -3.61, 0.269, 0.033, 0.557, 0.013, 0x454646)
  printRecess(k.at(0, 0, rearOffset))
}
function printRecess(k: Kit) {
  const s = k.surfaces
  orchids(k.at(4.538, 0, 6.737))
  bin(k.at(3.248, 0, 6.729))
  bin(k.at(2.616, 0, 6.23))
  printer(k.at(2.652, 0, 8.024, PI))
  const shred = k.at(1.839, 0, 8.052, PI)
  shred.round(0, 0.29, 0, 0.376, 0.58, 0.358, 0.03, white)
  shred.box(0, 0.584, 0, 0.324, 0.017, 0.054, 0x232526)
  shred.box(0, 0.307, 0.182, 0.031, 0.39, 0.009, 0x383b3b)
  const cabinet = k.at(4.194, 0, 8.092, PI)
  cabinet.box(0, 0.441, 0, 1.886, 0.866, 0.612, 0xbcb8ad)
  cabinet.box(0, 0.879, 0, 1.924, 0.05, 0.684, 0xacaba3, s.stone)
  for (let j = 0; j < 4; j++) cabinet.box((j - 1.5) * 0.468, 0.449, 0.329, 0.46, 0.792, 0.046, 0xdfdfd9)
  for (let j = 0; j < 3; j++) {
    const f = cabinet.at(0.565 - j * 0.533, 0.906, 0.003)
    for (let i = 0; i < 3 + j; i++) {
      const a = f.at(0, 0.024 + i * 0.047, 0, 0.058 * (i % 3))
      a.box(0, 0, 0, 0.441, 0.046, 0.316, i % 2 ? 0x60636a : 0x677d9d)
      a.box(0, 0, 0.008, 0.439, 0.032, 0.309, 0xe8e3dd)
    }
  }
  bin(k.at(5.12, 0, 7.514))
}
export function copierWall(k: Kit) {
  const s = k.surfaces
  const w = k.at(5.854, 0, 8.516 + rearOffset, PI)
  w.box(5.823, 1.521, 0, 1.745, 3.044, 0.131, 0xe9e8e3)
  w.box(0, 1.521, 0, 9.968, 3.044, 0.131, 0xe9e8e3)
  const b = w.at(1.781, 0, 0.032)
  b.box(0.623, 1.405, 0.06, 3.548, 2.81, 0.046, 0x8baeb1)
  // A diagonal break in the finish continues across the upper doors and splashback.
  b.box(-0.867, 1.389, 0.086, 0.57, 2.761, 0.017, 0xcfcabf)
  for (let i = 0; i < 84; i++) {
    const h = 2.805 - 0.0334 * i
    b.box(-0.58 + 0.0161 * i, h * 0.5, 0.086, 0.017, h, 0.017, 0xdcd9cb)
  }
  for (let i = 0; i < 6; i++) {
    const x = -0.854 + i * 0.591
    b.box(x, 2.35, 0.239, 0.584, 1.085, 0.416, i < 2 ? 0xb6b5ab : 0x7a9ea0)
  }
  for (let i = 0; i < 32; i++)
    b.box(0.331 + 0.0161 * i, 1.808 + 0.0167 * i, 0.45, 0.017, 0.0334 * i + 0.008, 0.009, 0xb6b5ab)
  b.box(0.632, 1.795, 0.332, 3.558, 0.028, 0.073, 0xf5ffef, s.light, 2.31)
  b.face(0.624, 1.557, 0.113, 3.574, 0.569, s.halo, 0xefefe6, 1.379)
  w.box(-2.163, 2.478, 0.074, 5.117, 0.061, 0.074, 0xfff8df, s.light, 2.72)
  w.face(-2.163, 2.397, 0.094, 5.345, 1.149, s.halo, 0xfff0c9, 1.424)
}
export function openCeiling(k: Kit) {
  const s = k.surfaces
  const white = 0xedece7
  k.box(5.084, 3.49, 2.607 + rearOffset / 2, 11.599, 0.138, 11.947 + rearOffset, white)
  k.box(9.732, 3.473, -5.946, 2.312, 0.174, 5.25, white)
  for (let i = 0; i < 12; i++) {
    const z = -2.976 + i * 1.356
    k.box(5.966, 3.297, z, 9.625, 0.183, 0.219, white)
    k.rod([1.242, 3.132, z + 0.173], [10.603, 3.132, z + 0.173], 0.045, 0xe7e7e4, s.paint, 1, 8)
    if (i % 2 === 0) {
      const a = k.at(5.768, 2.923, z + 0.499)
      a.box(0, 0, 0, 8.604, 0.083, 0.089, 0xd5d7d5)
      a.box(0, -0.044, 0, 8.593, 0.014, 0.067, 0xfff5de, s.light, 3.544)
      for (const q of sides) a.cyl(3.83 * q, 0.162, 0, 0.009, 0.337, 0x72716d)
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = k.at(2.364 + 3.461 * i, 3.223, 2.558 + rearOffset / 2)
    a.box(0, 0, 0, 0.438, 0.321, 11.771 + rearOffset, white)
    a.box(0.339, -0.164, 0, 0.163, 0.051, 11.784 + rearOffset, white)
    for (let j = 0; j < 4; j++) {
      const b = a.at(-0.725, -0.174, (j - 1.5) * 3.809)
      b.box(0, 0.105, 0, 0.904, 0.236, 0.916, white)
      for (const side of sides)
        for (let m = 0; m < 6; m++) {
          const d = 0.391 - 0.042 * m
          b.box(d * side, -0.031 + m * 0.006, 0, 0.022, 0.053, 2 * d, 0xafb1ad)
          b.box(0, -0.031 + m * 0.006, d * side, 2 * d, 0.053, 0.022, 0xafb1ad)
        }
    }
  }
  for (let i = 0; i < 17; i++) {
    const f = k.at(0.689, 3.017, -2.817 + i * 0.96)
    f.cyl(0, 0, 0, 0.066, 0.225, white)
    f.cyl(0, -0.114, 0, 0.045, 0.009, 0xfff9ec, s.light, 1, 12, 2.77)
  }
  k.box(-0.101, 2.979, 2.637 + rearOffset / 2, 1.592, 0.115, 11.899 + rearOffset, 0x6f5144, s.wood)
  k.box(0.134, 2.909, 2.53 + rearOffset / 2, 0.125, 0.024, 11.507 + rearOffset, grille)
  k.box(0.684, 3.021, 2.592 + rearOffset / 2, 0.056, 0.037, 11.83 + rearOffset, 0xffebcf, s.light, 2.68)
}
