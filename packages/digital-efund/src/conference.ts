import { directorSuite, officeEntry } from './director'
import { Kit, PI, sides } from './kit'
import { boardroom as room, windowBench } from './layout'
import { barrelChair, chair, display, downlight, redBox, tissues, tree, whiteboard } from './props'

const alloy = 0x202225,
  white = 0xf2f0ec,
  maple = 0xefd29c,
  taupe = 0x938782
function bottle(k: Kit) {
  const s = k.surfaces
  k.cyl(0, 0.078, 0, 0.034, 0.152, 0xcad9d9, s.lacquer)
  k.cyl(0, 0.162, 0, 0.034, 0.028, 0xd9e5ec, s.lacquer, 0.55)
  k.cyl(0, 0.188, 0, 0.018, 0.024, 0xe62934)
  k.cyl(0, 0.105, 0, 0.035, 0.044, 0xd63936)
  k.cyl(0, 0.116, 0, 0.036, 0.009, white)
}
function tablet(k: Kit) {
  const s = k.surfaces
  k.box(0, 0.015, 0, 0.305, 0.03, 0.114, 0x353337)
  const pad = k.at(0, 0.102, 0, 0, 1, -0.63)
  pad.round(0, 0, 0, 0.315, 0.196, 0.028, 0.01, white)
  pad.face(0, 0, 0.015, 0.286, 0.168, s.screens[0])
}
function table(k: Kit, w: number, d: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, w * 1.48, d * 1.8)
  k.slab(0, 0.776, 0, w, 0.058, d, 0.045, maple, s.wood)
  k.slab(0, 0.738, 0, w - 0.042, 0.023, d - 0.04, 0.029, 0xdbbc90, s.wood)
  for (const i of sides) {
    k.box(i * (w * 0.49 - 0.416), 0.374, 0, 0.126, 0.748, d - 0.373, white)
    k.box(i * (w * 0.49 - 0.416), 0.021, 0, 0.175, 0.042, d - 0.311, 0x555557, s.metal)
  }
  k.box(0, 0.576, 0, w - 0.695, 0.298, 0.148, 0xdcd9d2)
  for (let j = 0; j < (w > 3 ? 3 : 1); j++) {
    const at = k.at(w > 3 ? (j - 1) * 1.014 : 0, 0.807, 0, PI / 2)
    for (const sign of sides) at.box(sign * 0.085, 0, 0, 0.009, 0.004, 0.547, 0x53433a, s.metal)
    at.box(0, 0, 0, 0.136, 0.003, 0.546, 0xd9b986, s.wood)
  }
}
export function boardroom(k: Kit) {
  const s = k.surfaces
  const f = k.at(room.x, 0, room.z)
  table(f, 3.926, 1.528)
  for (const x of [-0.643, 0.676]) tissues(f.at(x, 0.805, 0, -0.042))
  tablet(f.at(-1.63, 0.806, 0.082, PI / 2))
  f.round(-1.432, 0.848, -0.212, 0.312, 0.079, 0.198, 0.037, 0x242326)
  bottle(f.at(-0.283, 0.807, -0.142))
  bottle(f.at(-0.417, 0.807, -0.172))
  const b = k.at(windowBench.x, 0, windowBench.z)
  b.box(0, 0.224, 0, windowBench.width, 0.406, windowBench.depth, 0xd2b790, s.wood)
  b.round(0, 0.431, 0.029, 4.814, 0.086, 0.433, 0.041, 0xe7cca9, s.fabric)
  for (let i = -3; i <= 3; i++) b.round(i * 0.686, 0.651, -0.203, 0.68, 0.571, 0.094, 0.042, 0xe6d0b3, s.fabric)
  tree(k.at(-4.743, 0, -7.987, 0.71, 0.88), 6)
  redBox(k.at(-10.549, 0, -3.886, PI / 2, 0.724))
}
export function boardWall(k: Kit) {
  const f = k.at(-10.788, 0, -5.933, PI / 2)
  f.box(0, 1.461, 0, 5.241, 2.925, 0.144, taupe)
  f.box(0, 0.043, 0.071, 5.22, 0.086, 0.027, 0x393232)
  f.box(0.022, 1.64, 0.085, 3.057, 1.878, 0.132, 0x1d1c1d)
  display(f.at(0.022, 1.615, 0.165), 2.912)
  // The second, mobile display parked near the window.
  const aux = k.at(-10.23, 0, -7.874, 0.603)
  aux.box(0, 0.061, 0, 0.881, 0.123, 0.32, 0x333435)
  aux.box(0, 0.761, 0, 0.098, 1.463, 0.094, 0x4c4c4b)
  aux.round(0, 1.55, 0, 1.129, 0.662, 0.056, 0.023, 0x29292a, k.surfaces.lacquer)
}
export function glass(k: Kit, w: number, high: boolean, opaque = false, blinds = false) {
  const s = k.surfaces
  const h = high ? 2.898 : 0.412
  const material = high && opaque ? s.frost : s.glass
  k.face(0, h * 0.504, 0, w, h - 0.008, material, opaque ? 0xe0e6e2 : 0xc5d9dc)
  if (!high) k.face(0, 0.164, 0, w, 0.227, s.etch, 0xdeeeee)
  for (const i of sides) k.box(i * w * 0.5, h * 0.501, 0, 0.057, h, 0.082, alloy, s.metal)
  k.box(0, 0.033, 0, w, 0.066, 0.082, alloy, s.metal)
  k.box(0, h - 0.024, 0, w, 0.048, high ? 0.087 : 0.048, high ? alloy : 0x697077, s.metal)
  if (high) {
    k.face(0, 1.216, 0.016, w - 0.029, 0.029, s.gleam)
    k.face(0, 1.315, 0.016, w - 0.029, 0.064, s.etch)
    if (blinds)
      for (let i = 0; i < 46; i++)
        k.at(0, 0.582 + i * 0.048, -0.047, 0, 1, 0.64).box(0, 0, 0, w - 0.067, 0.009, 0.054, 0xb7bbb8)
  }
}
function schedule(k: Kit, w: number, high: boolean, pale = false) {
  const s = k.surfaces
  k.box(0, high ? 1.449 : 0.217, 0, w, high ? 2.899 : 0.435, 0.129, pale ? white : alloy)
  const a = k.at(0, high ? 1.521 : 0.392, 0, 0, high ? 1 : 0.779)
  if (high) {
    a.box(0, 0.327, 0.069, 0.286, 0.117, 0.021, white)
    a.box(0, 0.286, 0.081, 0.286, 0.019, 0.004, 0x2f8ab1)
    a.box(0, 0.34, 0.081, 0.119, 0.009, 0.005, 0x637494)
  }
  const b = high ? a : a.at(0, 0.068, 0.022, 0, 1, -0.864)
  b.round(0, 0, 0.079, 0.302, 0.202, 0.028, 0.013, 0x3567e8)
  b.box(0, 0, 0.095, 0.291, 0.19, 0.012, 0x255df5, s.light, 2.73)
  b.face(0, 0, 0.102, 0.271, 0.172, s.screens[0])
}
export function conferenceGlass(k: Kit, high: boolean) {
  const f = k.at(0, 0, -3.33)
  for (let i = 0; i < 4; i++) glass(f.at(-10.151 + i * 1.284, 0, 0), 1.284, high, true)
  // The slider is pocketed on the left side. Keep the actual walk-through open.
  const leaf = f.at(-6.258, 0, 0.075)
  glass(leaf, 1.178, high, true)
  if (high) leaf.box(0.487, 1.203, 0.047, 0.027, 0.33, 0.039, alloy)
  schedule(f.at(-4.192, 0, 0), 0.294, high, true)
  glass(f.at(-3.482, 0, 0), 1.098, high, true)
  schedule(f.at(-1.765, 0, 0), 0.158, high)
  glass(f.at(-0.198, 0, 0), 2.779, high, true)
  schedule(f.at(1.388, 0, 0), 0.409, high)
  if (high) {
    f.box(0, 2.822, 0, 21.559, 0.167, 0.134, alloy)
    glass(f.at(2.563, 0, -0.511, PI / 2), 1.028, high, true)
  }
  const h = high ? 2.905 : 0.424
  for (const x of [2.846, 7.779]) {
    f.box(x, h * 0.5, 0, 0.525, h, 0.123, white)
    f.box(x, 0.266, 0.073, 0.259, 0.092, 0.019, 0x183f30)
    f.box(x, 0.266, 0.086, 0.181, 0.038, 0.008, 0x26eb80, k.surfaces.light, 1.48)
  }
  for (const x of [4.218, 6.4]) glass(f.at(x, 0, 0), 2.191, high, false, high)
  f.box(8.31, h * 0.5, 0, 0.569, h, 0.129, white)
}
export function separatingWalls(k: Kit, high: boolean) {
  const h = high ? 2.899 : 0.445
  for (const [x, c] of [
    [-4.06, taupe],
    [-1.768, 0x98908a],
    [2.566, 0x827975],
  ]) {
    k.box(x, h / 2, -5.916, 0.123, h, 5.197, c)
    k.box(x, 0.044, -5.916, 0.139, 0.088, 5.188, 0x453e39)
    if (high) k.box(x, 2.897, -5.916, 0.126, 0.043, 5.189, 0xe5dfd8)
  }
  officeEntry(k, high)
  if (!high) return
  whiteboard(k.at(-3.834, 0, -5.029, PI / 2))
  display(k.at(-1.598, 1.459, -6.223, PI / 2), 1.855)
  k.box(2.479, 1.496, -5.947, 0.049, 1.167, 2.784, white, k.surfaces.lacquer)
  k.box(2.464, 0.914, -5.947, 0.092, 0.025, 2.812, alloy)
  k.box(2.431, 0.943, -5.695, 0.031, 0.024, 0.165, 0x2673ba)
}
export function smallRooms(k: Kit) {
  const s = k.surfaces
  const f = k.at(-2.918, 0, -8.149)
  f.box(0, 0.238, 0, 2.158, 0.454, 0.696, 0xaf885d, s.wood)
  f.round(0, 0.465, 0.025, 2.131, 0.111, 0.704, 0.044, 0x9cb9c2, s.fabric)
  for (let i = -6; i <= 6; i++) f.round(i * 0.162, 0.877, -0.252, 0.16, 0.809, 0.124, 0.045, 0x9dbbc8, s.fabric)
  f.box(0, 1.954, -0.289, 2.151, 1.426, 0.106, 0x796963, s.wood)
  f.box(0, 2.695, -0.206, 2.146, 0.04, 0.067, 0xffdcb3, s.light, 1.57)
  f.face(0, 2.436, -0.215, 2.316, 0.795, s.halo, 0xffc890, 0.95)
  barrelChair(k.at(-3.55, 0, -6.211, 1.149, 0.871), 0xc0c4bc)
  const t = k.at(-2.896, 0, -5.858)
  t.cyl(0, 0.019, 0, 0.266, 0.037, white, s.metal, 1, 22)
  t.cyl(0, 0.329, 0, 0.038, 0.625, white)
  t.cyl(0, 0.651, 0, 0.333, 0.045, maple, s.wood, 1, 28)
  tissues(t.at(0, 0.674, 0, 0, 0.81))
  const m = k.at(0.348, 0, -6.226)
  table(m, 2.706, 1.107)
  tablet(m.at(-0.986, 0.805, 0, 1.384, 0.87))
  for (const sign of sides)
    for (let i = -1; i <= 1; i++)
      chair(m.at(i * 0.797, 0, sign * 0.897, sign === 1 ? PI : 0, 0.96), i === 1 ? 0x949b42 : 0xa3a097, false)
  tree(m.at(1.486, 0, -1.697, 0.343, 0.812), 28)
  directorSuite(k)
}
export function roomCeilings(k: Kit) {
  const s = k.surfaces
  k.box(-1.091, 2.964, -5.917, 19.417, 0.116, 5.263, 0xf0eee7)
  for (let i = 0; i < 4; i++) downlight(k.at(-7.42, 2.885, -7.828 + i * 1.257), 6.342)
  for (let i = 0; i < 3; i++) downlight(k.at(0.316, 2.885, -7.643 + i * 1.739), 4.282)
  for (let i = 0; i < 3; i++) downlight(k.at(5.661, 2.885, -7.643 + i * 1.752), 5.787)
  for (const i of sides) {
    const a = k.at(0.242 + i * 0.562, 2.897, -6.225)
    a.rod([0, 0, 0], [0, -0.366, 0], 0.013, alloy)
  }
  k.box(0.242, 2.512, -6.225, 1.872, 0.067, 0.072, alloy, s.metal)
  k.box(0.242, 2.472, -6.225, 1.844, 0.018, 0.054, 0xfff1d4, s.light, 2.15)
}
