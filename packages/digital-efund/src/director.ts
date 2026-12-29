import { Kit, PI, sides } from './kit'
import { director, directorDoor } from './layout'
import { barrelChair, booksRow, cup, plant, print, stack, tissues, tree, visitorChair } from './props'

const graphite = 0x302c2a,
  trim = 0x625046,
  paper = 0xf4f2ee
// The timber leaf swings IN from the small corridor. Neither the glass
// facing the desk bank nor the wall beside the medium meeting room is a door.
export function officeEntry(k: Kit, high: boolean) {
  const s = k.surfaces
  const { x, z, width } = directorDoor
  const jamb = k.at(x, 0, z, PI / 2)
  const h = high ? 2.899 : 0.429
  for (const [a, b] of [
    [-3.313, z + width / 2],
    [z - width / 2, -8.514],
  ]) {
    k.box(x, h / 2, (a + b) / 2, 0.124, h, a - b, 0xe1dfd9)
    k.box(x, 0.043, (a + b) / 2, 0.138, 0.086, a - b, 0x635751)
  }
  for (const sign of sides)
    jamb.box(sign * (width / 2 - 0.018), Math.min(2.527, h) * 0.5, 0, 0.042, Math.min(2.527, h), 0.167, graphite)
  if (high) {
    jamb.box(0, 2.703, 0, width, 0.386, 0.124, 0xe1dfd9)
    jamb.box(0, 2.523, 0, width, 0.043, 0.164, graphite)
    jamb.box(0.842, 1.355, 0.081, 0.092, 0.185, 0.042, graphite, s.metal)
    jamb.box(0.842, 1.399, 0.103, 0.034, 0.01, 0.01, 0xa9160e, s.light, 1.414)
    jamb.box(0.886, 1.788, 0.08, 0.425, 0.166, 0.026, paper)
    jamb.box(0.886, 1.73, 0.094, 0.426, 0.048, 0.012, 0x388da3)
    jamb.box(0.886, 1.806, 0.095, 0.19, 0.012, 0.008, 0x646774)
  }
  // Render the open leaf even in the cutaway, including its thin brass edge.
  const door = k.at(x - 0.568, 0, z - width / 2 + 0.048, 0.041)
  const dh = high ? 2.48 : 0.673
  door.box(0, dh / 2 + 0.018, 0, 1.107, dh, 0.067, 0x905434, s.wood)
  door.box(0, dh + 0.021, 0, 1.116, 0.017, 0.076, 0xc4885d, s.wood)
  for (const sign of sides) {
    const a = door.at(-0.432, high ? 1.051 : 0.481, 0.038 * sign, sign > 0 ? 0 : PI)
    a.round(0, 0, 0, 0.072, 0.175, 0.018, 0.007, 0xa09a88, s.metal)
    a.round(0.042 * sign, 0.035, 0.053, 0.147, 0.026, 0.024, 0.011, 0xcec8bf, s.metal)
    a.box(0, 0.035, 0.025, 0.031, 0.03, 0.051, 0xc9c4bd, s.metal)
  }
}
export function directorSuite(k: Kit) {
  const s = k.surfaces
  const f = k.at(director.x, 0, director.z + 0.776)
  f.shadow(0, 0, 0, 3.017, 1.883)
  f.slab(0, 0.779, 0, 2.196, 0.066, 0.935, 0.049, 0xbe8b5b, s.wood)
  f.box(0, 0.723, 0, 2.151, 0.058, 0.874, trim, s.wood)
  for (const i of sides) f.box(i * 0.981, 0.36, 0, 0.086, 0.717, 0.813, 0x88593b, s.wood)
  f.box(0, 0.477, 0.347, 1.966, 0.486, 0.055, 0x986746, s.wood)
  f.box(0, 0.693, 0.381, 1.96, 0.014, 0.012, 0xbf9362, s.metal)
  f.round(0.066, 0.822, -0.136, 1.363, 0.017, 0.601, 0.008, 0x464844, s.lacquer)
  f.slab(0.098, 0.843, -0.266, 0.476, 0.029, 0.169, 0.018, graphite)
  for (let i = 0; i < 4; i++) f.box(0.104, 0.859, -0.315 + i * 0.031, 0.429, 0.005, 0.022, 0x6c7070)
  f.ellipsoid(-0.274, 0.859, -0.263, 0.047, 0.034, 0.072, graphite, s.paint, true)
  const pc = f.at(0.152, 0.833, 0.164, PI + 0.108)
  pc.round(0, 0.016, 0, 0.318, 0.027, 0.207, 0.012, 0x92918d, s.metal)
  pc.box(0, 0.185, -0.048, 0.093, 0.344, 0.078, 0x8d8b89, s.metal)
  const bezel = pc.bezel(0.364, 0.806, 0.484, 0.062, 0.028, 0x353535)
  pc.monitor(director.id, bezel, 0.38, 0.032, 0.766, 0.419, s.screens[0])
  stack(f.at(-0.808, 0.813, -0.076, 0.065), 3)
  cup(f.at(0.716, 0.813, -0.181), paper, true, false)
  plant(f.at(0.902, 0.816, 0.224, 0.226, 0.263), 3, 0x484546)
  for (const sign of sides) barrelChair(k.at(4.465 + 0.486 * sign, 0, -5.168, PI + 0.188 * sign, 0.866), 0x938579)
  const credenza = k.at(3.019, 0, -6.413, PI / 2)
  credenza.box(0, 0.394, 0, 2.441, 0.769, 0.567, 0x916541, s.wood)
  for (let i = 0; i < 4; i++) credenza.box((i - 1.5) * 0.602, 0.415, 0.281, 0.593, 0.697, 0.024, 0xb08a67, s.wood)
  credenza.box(0, 0.784, 0, 2.466, 0.047, 0.588, 0xc5a689, s.wood)
  booksRow(credenza.at(0.79, 0.812, 0), 8, 23)
  tree(k.at(3.142, 0, -7.978, 0.546, 0.754), 26)
  visitorChair(k.at(6.851, 0, -7.827), 0x7f726a, true, 2.1)
  const tea = k.at(6.805, 0, -6.707)
  tea.slab(0, 0.439, 0, 1.345, 0.059, 0.585, 0.101, 0xb3885f, s.wood)
  for (const i of sides) tea.box(i * 0.522, 0.21, 0, 0.063, 0.421, 0.443, trim, s.wood)
  tissues(tea.at(0.254, 0.474, 0))
  plant(tea.at(-0.375, 0.474, 0, 0, 0.244), 2)
  const low = k.at(5.571, 0, -3.695, PI)
  low.box(0, 0.398, 0, 2.466, 0.721, 0.497, 0xb69c82, s.wood)
  for (let i = 0; i < 4; i++) low.box((i - 1.5) * 0.611, 0.398, 0.257, 0.604, 0.713, 0.029, 0xd1c3b6)
  low.box(0, 0.788, 0, 2.525, 0.062, 0.517, 0xb79e7e, s.wood)
  plant(low.at(0.801, 0.818, 0, 0, 0.446), 5, 0x6c625c)
  print(low.at(-0.706, 1.127, 0, 0.041, 0.411), true)
}
