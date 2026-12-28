import { rearOffset, returnWall, workEnd, serviceEnd } from './layout'
import { Kit, PI, sides } from './kit'
import { downlight, plant, redBox } from './props'
const white = 0xeeeae2,
  alloy = 0x888884,
  trim = 0x292a28
function door(k: Kit, color: number, width: number) {
  const s = k.surfaces
  k.box(0, 1.25, 0, width + 0.062, 2.5, 0.096, trim)
  k.box(0, 1.229, 0.04, width, 2.457, 0.076, color, color === white ? s.paint : s.wood)
  k.at(0.364, 1.044, 0.094, 0, 1, PI / 2).cyl(0, 0, 0, 0.057, 0.074, alloy, s.metal)
  k.round(0.313, 1.049, 0.143, 0.164, 0.027, 0.033, 0.011, 0xb5b6af, s.metal)
  k.box(0, 1.649, 0.084, 0.329, 0.105, 0.018, 0xf8f8ed)
  k.box(0, 1.603, 0.095, 0.329, 0.015, 0.006, 0x4691b7)
  k.box(0, 1.665, 0.095, 0.115, 0.009, 0.006, 0x84888a)
}
export function store(k: Kit) {
  const s = k.surfaces,
    f = k.at(9.728, 0, -8.514)
  f.box(0, 1.478, 0, 2.327, 2.96, 0.164, white)
  f.box(0, 0.066, 0.088, 2.333, 0.136, 0.013, 0x898984)
  for (let j = 0; j < 4; j++) f.box(0.399, 0.879, 0.442 + j * 0.246, 0.862, 1.756, 0.238, 0xe7e4db)
  plant(f.at(-0.366, 0, 0.344, 0, 0.361), 13)
  for (let i = 0; i < 3; i++) {
    f.rod([-0.131, 0.012, 0.648], [0.222, 1.136 + i * 0.107, 0.757 + i * 0.076], 0.018, alloy, s.metal)
    f.ellipsoid(0.208, 1.132 + i * 0.109, 0.758 + i * 0.076, 0.082, 0.129, 0.08, i % 2 === 1 ? 0xd5b748 : 0x70a775)
  }
  f.cyl(-0.115, 0.115, 0.624, 0.128, 0.23, white, s.paint, 1.21)
  const pile = f.at(0.673, 0, 2.573)
  for (let i = 0; i < 3; i++) {
    const a = pile.at(-i * 0.141, 0, 0, PI / 2, 1, -0.106)
    a.round(0, 0.672, 0, 0.437, 0.424, 0.064, 0.033, 0xafb0af)
    for (const v of sides) a.rod([0.244 * v, 0.031, 0.036], [0.191 * v, 0.799, 0], 0.017, alloy, s.metal)
  }
  redBox(f.at(-0.924, 0, 1.684, PI / 2, 0.831))
}
export function storeDoors(k: Kit) {
  k.box(9.71, 1.479, -7.211, 2.283, 2.967, 0.113, white)
  door(k.at(9.728, 0, -7.137), white, 0.957)
}
export function service(k: Kit) {
  const s = k.surfaces,
    r = k.at(-5.886, 0, 8.882, PI / 2)
  r.box(0, 1.408, 0, 2.301, 2.817, 0.141, 0xe5e1d7)
  r.box(-0.13, 1.277, 0.051, 1.277, 2.559, 0.093, trim)
  r.box(-0.13, 1.258, 0.082, 1.19, 2.509, 0.057, 0xb8cccb, s.lacquer)
  r.box(0.362, 1.276, 0.152, 0.024, 1.697, 0.044, trim)
  r.box(-0.122, 2.718, 0.093, 0.368, 0.147, 0.037, 0x17492a)
  r.box(-0.122, 2.711, 0.117, 0.203, 0.033, 0.009, 0x6df696, s.light, 1.76)
  r.at(0.797, 1.618, 0.131, 0, 1, PI / 2).cyl(0, 0, 0, 0.088, 0.072, 0xc21e23, s.lacquer)
  const cart = k.at(-2.543, 0, 8.304, PI / 2)
  cart.shadow(0, 0, 0, 1.49, 1.806)
  cart.box(0, 0.136, 0, 0.749, 0.074, 1.087, 0x2e6d87)
  for (let i = 0; i < 2; i++) {
    cart.round(0, 0.384 + 0.417 * i, 0.05, 0.663, 0.413, 0.898, 0.041, 0x4a7d97)
    cart.round(0, 0.57 + 0.417 * i, 0.047, 0.677, 0.06, 0.915, 0.024, 0x395f79)
    cart.box(0, 0.474 + 0.417 * i, 0.502, 0.173, 0.045, 0.02, 0xd1cfbd, s.metal)
  }
  for (const i of sides) {
    for (const j of sides) cart.cyl(0.304 * i, 0.054, 0.422 * j, 0.046, 0.095, trim)
    cart.cyl(0.291 * i, 0.529, 0.523, 0.019, 0.777, alloy, s.metal)
  }
  cart.box(0, 0.921, 0.523, 0.619, 0.027, 0.037, alloy, s.metal)
  const pail = k.at(-1.458, 0, 8.297)
  pail.cyl(0, 0.145, 0, 0.134, 0.29, 0xca2425, s.lacquer, 1.19)
  pail.cyl(0, 0.292, 0, 0.143, 0.008, 0x971516)
  for (let j = 0; j < 3; j++) {
    const table = k.at(-4.459, 0, 9.586 - 0.141 * j)
    table.box(0, 0.391, 0, 1.251, 0.646, 0.069, 0xd4ba8d, s.wood)
    for (const i of sides) table.box(i * 0.492, 0.378, 0.057, 0.031, 0.647, 0.037, white)
    table.box(0, 0.052, 0, 1.34, 0.072, 0.107, alloy, s.metal)
  }
  redBox(k.at(-0.685, 0, 4.967, PI / 2, 0.794))
  const stand = k.at(-0.487, 0, 1.602, PI / 2)
  stand.box(0, 0.033, 0, 0.48, 0.066, 0.459, 0xdd6436)
  stand.box(0, 0.795, 0, 0.361, 1.578, 0.107, 0xe16537)
  stand.box(0, 1.292, 0.062, 0.289, 0.337, 0.017, 0xffedd8)
  for (let i = 0; i < 5; i++) stand.box(0, 1.408 - 0.056 * i, 0.076, 0.213, 0.012, 0.014, 0xcc7646)
  // Folded stands stored between the copier and the support passage.
  for (let j = 0; j < 3; j++) {
    const f = k.at(1.069 + j * 0.193, 0, 8.043 + rearOffset, 0, 1, 0.074)
    for (const i of sides) f.rod([0.064 * i, 0, 0], [-0.043 * i, 0.933, 0], 0.018, trim)
    f.box(0, 0.765, 0, 0.134, 0.39, 0.133, 0x353b3b, s.fabric)
  }
}
export function serviceWall(k: Kit) {
  const f = k.at(-2.489, 0, 9.958, PI)
  f.box(0.892, 1.416, 0, 5.14, 2.835, 0.147, white)
  f.box(0.892, 0.056, 0.082, 5.14, 0.113, 0.036, 0x68645e)
  for (let i = 0; i < 4; i++) {
    const a = f.at(1.127 - i * 0.764, 0, 0.25)
    a.box(0, 1.344, 0, 0.751, 2.685, 0.346, 0xe5e1d9)
    for (let j = 0; j < 4; j++) {
      a.box(0, 0.374 + j * 0.539, 0.192, 0.741, 0.532, 0.052, (j + i) % 4 ? 0xeae8e0 : 0xabaeac)
      a.box(0.272, 0.419 + j * 0.539, 0.224, 0.061, 0.023, 0.014, trim)
    }
  }
  f.face(0.003, 1.19, 0.421, 2.986, 2.167, k.surfaces.numbers)
}
export function returnLockers(k: Kit) {
  // At the end of the moss wall a second bank of lockers faces the last
  // desks. The camera sees their right edge when turning to the copier.
  const span = workEnd - serviceEnd
  const f = k.at(returnWall, 0, (workEnd + serviceEnd) / 2, PI / 2)
  f.box(0, 1.42, 0, span + 0.145, 2.84, 0.143, white)
  f.box(0, 1.36, 0.182, span - 0.072, 2.72, 0.282, 0xc1c2ba)
  const unit = (span - 0.09) / 5
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 4; j++) {
      const a = f.at((i - 2) * unit, 0.363 + j * 0.653, 0.337)
      a.box(0, 0, 0, unit - 0.009, 0.647, 0.047, (i + 2 * j) % 5 === 1 ? 0xb7b9b6 : 0xe8e8e3)
      a.box(-unit * 0.36, 0.029, 0.029, 0.062, 0.024, 0.011, trim)
    }
  f.face(0, 1.343, 0.37, span - 0.129, 2.542, k.surfaces.numbers)
}
export function serviceCeiling(k: Kit) {
  k.box(-2.421, 2.883, 8.907, 6.981, 0.104, 2.283, 0x775242, k.surfaces.wood)
  downlight(k.at(-2.408, 2.811, 8.976), 6.865)
  k.box(-8.349, 3.143, 7.412, 5.02, 0.092, 5.286, 0xe9e8dd)
  for (let i = 0; i < 8; i++) k.box(-8.44, 3.09, 5.144 + i * 0.644, 4.981, 0.018, 0.012, alloy)
  for (let i = 0; i < 8; i++) k.box(-10.83 + i * 0.654, 3.09, 7.465, 0.012, 0.018, 5.216, alloy)
}
