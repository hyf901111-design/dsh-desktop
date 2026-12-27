import { Kit, PI, sides, TAU } from './kit'
import { plant, tree, trough } from './props'
import { arches, black, cream, maple, red, steel, walnut, yellow, type RestaurantArt } from './restaurant-art'
import { bag, soda, tray } from './restaurant-food'
import { diningChair } from './restaurant-dining'
import { terrace } from './restaurant-plan'

// At eye level the mullions and glass run continuously. The low version
// keeps framing, paving and planters in view from above the cutaway.
export function glazing(k: Kit, w: number, count: number, tall: boolean) {
  const s = k.surfaces
  k.box(0, 0.117, 0, w, 0.234, 0.178, 0x706054, s.stone)
  k.box(0, 0.252, 0, w, 0.052, 0.195, black, s.metal)
  if (!tall) return
  k.box(0, 3.229, 0, w, 0.243, 0.207, 0x302e30, s.metal)
  for (let j = 0; j <= count; j++) {
    const x = w * (j / count - 0.5)
    k.box(x, 1.647, 0, 0.081, 3.183, 0.133, black, s.metal)
    if (j === count) break
    const f = k.at(x + (w / count) * 0.5, 0, 0)
    f.box(0, 2.722, 0, w / count - 0.054, 0.049, 0.083, black)
    f.face(0, 1.698, 0, w / count - 0.062, 2.892, s.glass, 0xbddbe0)
    f.face(0, 1.163, 0.012, w / count - 0.062, 0.081, s.etch, 0xffffff)
    f.at(0, 1.652, 0.025, 0, 1, 0, -0.22).face(0, 0, 0, 0.157, 2.204, s.gleam)
    f.at(-0.159, 1.652, 0.027, 0, 1, 0, -0.22).face(0, 0, 0, 0.053, 2.204, s.gleam)
  }
}
export function streetFront(k: Kit, art: RestaurantArt, tall: boolean) {
  const s = k.surfaces
  glazing(k.at(-5.276, 0, 8.535), 10.994, 6, tall)
  glazing(k.at(7.021, 0, 8.535), 7.566, 4, tall)
  if (!tall) return
  for (const [x, w] of [
    [-5.244, 10.89],
    [7.04, 7.43],
  ]) {
    const f = k.at(x, 0, 8.535)
    f.box(0, 3.343, 0, w, 0.243, 0.43, black, s.metal)
    f.box(0, 3.229, 0.214, w, 0.071, 0.051, 0xffd071, s.light, 1.6)
    const n = Math.round(w / 0.113)
    for (let i = 0; i < n; i++)
      f.box(((i + 0.5 - n / 2) * w) / n, 2.977, -0.077, 0.094, 0.488, 0.21, walnut, s.wood)
  }
  for (const x of [-6.832, -2.531, 5.61, 8.719]) {
    // Slim, folded canvas awnings are visible looking back from the sidewalk.
    const w = x < 0 ? 3.815 : 2.864
    const canopy = k.at(x, 2.803, 8.972, 0, 1, 0.35)
    for (let i = 0; i < 15; i++) {
      const t = ((i - 7) * w) / 15
      const c = i === 1 || i === 13 ? cream : red
      canopy.box(t, 0, 0, w / 15 + 0.002, 0.064, 0.953, c, s.fabric)
      k.box(x + t, 2.568, 9.402, w / 15 + 0.003, 0.189, 0.043, c, s.fabric)
    }
    for (const sign of sides)
      k.rod([x + w * 0.421 * sign, 2.173, 8.577], [x + w * 0.421 * sign, 2.572, 9.417], 0.028, black, s.metal)
  }
  k.face(-5.311, 1.65, 8.598, 1.215, 1.215, art.decal, 0xffca27)
  k.face(7, 1.65, 8.598, 1.215, 1.215, art.decal, 0xffca27)
}
function bike(k: Kit, c: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 2.338, 0.665)
  for (const x of [-0.626, 0.626]) {
    const wheel = k.at(x, 0.356, 0, 0, 1, PI / 2)
    wheel.ring(0, 0, 0, 0.328, 0.038, 0x232325)
    wheel.ring(0, 0, 0, 0.293, 0.017, steel, s.metal)
    for (let i = 0; i < 8; i++)
      wheel.rod(
        [0, 0, 0],
        [0.291 * Math.sin((PI * i) / 4), 0, 0.291 * Math.cos((PI * i) / 4)],
        0.007,
        steel,
        s.metal,
      )
  }
  k.rod([-0.626, 0.356, 0], [-0.187, 0.943, 0], 0.032, c)
  k.rod([-0.626, 0.356, 0], [-0.047, 0.284, 0], 0.031, c)
  k.rod([-0.187, 0.943, 0], [-0.047, 0.284, 0], 0.036, c)
  k.rod([-0.047, 0.284, 0], [0.453, 0.802, 0], 0.057, c)
  k.rod([0.626, 0.356, 0], [0.355, 1.213, 0], 0.037, black, s.metal)
  k.rod([0.355, 1.213, -0.294], [0.355, 1.213, 0.294], 0.032, black)
  k.slab(-0.194, 0.995, 0, 0.287, 0.093, 0.21, 0.099, black)
  k.slab(0.668, 1.014, 0, 0.347, 0.235, 0.394, 0.063, c)
  k.slab(0.668, 1.134, 0, 0.29, 0.015, 0.355, 0.038, black)
}
function parasol(k: Kit, art: RestaurantArt, i: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 3.168, 3.168)
  k.cyl(0, 0.049, 0, 0.33, 0.1, black, s.metal)
  k.cyl(0, 1.39, 0, 0.039, 2.769, black, s.metal)
  k.cyl(0, 0.77, 0, 0.589, 0.081, maple, s.wood, 1, 32)
  for (const side of sides) diningChair(k.at(side * 0.96, 0, 0, (-side * PI) / 2), side < 0 ? yellow : 0x524536)
  if (!i) tray(k.at(-0.226, 0.814, 0, PI / 2, 0.81), art, 44)
  else bag(k.at(0.327, 0.814, 0.036, 0.151, 0.899), art)
  soda(k.at(-0.031, 0.814, 0.32, -0.22), art)
  const c = i === 0 ? red : 0xffb314
  k.cyl(0, 2.49, 0, 1.567, 0.622, c, s.fabric, 0.022, 10)
  k.cyl(0, 2.135, 0, 1.565, 0.099, c, s.fabric, 1, 10)
  k.cyl(0, 2.081, 0, 1.569, 0.038, cream, s.fabric, 1, 10)
  for (let j = 0; j < 10; j++) {
    const a = k.at(0, 0, 0, (j * TAU) / 10)
    a.rod([0, 2.803, 0], [0, 2.181, 1.563], 0.011, 0xf8d5a4)
    a.rod([0, 2.038, 0.017], [0, 2.038, 1.53], 0.012, 0xcd9e68, s.metal)
    a.rod([0, 1.77, 0.011], [0, 2.035, 0.599], 0.012, 0xe9c59b, s.metal)
    if (j % 2 === 0) {
      // Centre each stamp on a flat panel between two canopy ribs.
      a.at(0, 0, 0, PI / 10)
        .at(0, 2.419, 0.937, 0, 1, -1.167)
        .face(0, 0, 0.006, 0.448, 0.458, i ? art.whiteDecal : art.decal)
    }
  }
  k.cyl(0, 2.815, 0, 0.076, 0.069, steel, s.metal)
}
export function stoop(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  const front = k.at(1.771, 0, 8.592)
  front.box(0, 0.012, 0.367, 2.142, 0.015, 1.405, 0x393638, s.fabric)
  front.face(0, 0.023, 0.35, 0.88, 0.862, art.decal, 0xffbb0b, 1.045, -PI / 2)
  for (const side of sides) {
    const a = front.at(1.419 * side, 0, 0)
    a.box(0, 1.61, 0, 0.191, 3.222, 0.364, black, s.metal)
    a.box(0, 1.386, 0.189, 0.141, 2.754, 0.021, red)
    a.box(0, 1.457, 0.202, 0.038, 2.629, 0.022, 0xffe2ab, s.light, 1.044)
    const g = a.at(-0.126 * side, 0, 0.612, -side * 0.12)
    g.box(0, 1.234, 0, 0.045, 2.385, 1.158, 0xc8e2e0, s.glass)
    for (const j of sides) {
      g.box(0, 1.258, 0.572 * j, 0.061, 2.467, 0.042, black)
      g.box(0, 1.238 + 1.203 * j, 0, 0.061, 0.059, 1.157, black)
      g.rod([0.091 * j, 0.86, 0.43], [0.091 * j, 1.624, 0.43], 0.024, steel, s.metal)
    }
    g.box(0, 1.138, 0, 0.054, 0.089, 1.119, 0xffffff, s.etch)
    plant(front.at(side * 1.986, 0, 0.662, 0, 0.829), side < 0 ? 653 : 434, black)
  }
  front.box(0, 2.773, 0.322, 3.489, 0.166, 1.338, black, s.metal)
  front.box(0, 2.721, 0.896, 3.151, 0.092, 0.102, 0xffd181, s.light, 2.2)
  front.box(0, 3.116, 0.913, 3.495, 0.712, 0.167, red, s.lacquer)
  front.face(0, 3.117, 1.004, 3.108, 0.559, art.brand, 0xfffbf2, 1.55)
  front.at(0, 0, 0.822, PI).face(0, 3.113, 0.006, 3.048, 0.567, art.brand)
  for (const [i, [x, z]] of terrace.entries()) parasol(k.at(x, 0, z), art, i)
  for (const x of [-8.321, -4.683, -1.089]) trough(k.at(x, 0, 12.781), 2.989, 778 + Math.round(x))
  tree(k.at(-10.107, 0, 9.786, 0, 1.072), 442, black)
  tree(k.at(-10.206, 0, 12.489, 0, 0.837), 524, 0x726551)
  for (const x of [-0.373, 0.844, 2.694, 3.911]) {
    const p = k.at(x, 0, 12.491)
    p.cyl(0, 0.367, 0, 0.078, 0.74, black, s.metal)
    p.cyl(0, 0.649, 0, 0.081, 0.071, 0xffdf84, s.light, 1.74)
    p.shadow(0, 0, 0, 0.471, 0.329)
  }
  for (let i = 0; i < 4; i++) {
    const g = k.at(5.276 + 0.742 * i, 0, 11.832, 0.065)
    g.cyl(0, 0.389, -0.335, 0.033, 0.771, steel, s.metal)
    g.cyl(0, 0.389, 0.335, 0.033, 0.771, steel, s.metal)
    g.rod([0, 0.742, 0.336], [0, 0.742, -0.336], 0.038, steel, s.metal)
    if (i !== 1) bike(g.at(0.123, 0, 0, -PI / 2, 0.874), [0xffbf11, red, 0x3187ae, 0x6ec2bf][i])
  }
  tree(k.at(10.179, 0, 9.662, 0.56), 638, black)
  const sign = k.at(9.124, 0, 11.864, 0.318)
  sign.shadow(0, 0, 0, 2.837, 1.641)
  sign.slab(0, 0.133, 0, 1.596, 0.267, 0.867, 0.145, black, s.metal)
  sign.slab(0, 1.556, 0, 0.421, 3.05, 0.278, 0.068, black, s.metal)
  sign.box(0, 1.613, 0.148, 0.156, 2.743, 0.019, 0x474746, s.metal)
  sign.round(0, 3.476, 0, 2.174, 2.053, 0.327, 0.162, red, s.lacquer)
  for (const side of sides) arches(sign.at(0, 0, 0, side < 0 ? PI : 0), 0, 2.794, 0.165, 1.705, 0.076)
}
