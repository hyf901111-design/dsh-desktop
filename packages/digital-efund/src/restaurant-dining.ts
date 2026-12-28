import { Kit, PI, random, sides } from './kit'
import { boardroom, conference, windowBench } from './layout'
import { plant, trough, cup, tissues, laptop } from './props'
import { bistro, booths, restaurantChairs, restaurantPlan } from './restaurant-plan'
import { black, cream, maple, steel, walnut, yellow, type RestaurantArt } from './restaurant-art'
import { bag, dispenser, lunchBox, tray } from './restaurant-food'

const ember = 0xcd4133,
  pine = 0x155647
export const tableHeight = 0.807
export const plateDistance = 0.655

// A moulded plywood dining chair, with a shallow curved back and splayed feet.
export function diningChair(k: Kit, paint: number, stool = false) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 1.12, 0.96)
  for (const a of sides) {
    for (const b of sides) {
      k.rod([0.24 * a, 0.025, 0.222 * b], [0.176 * a, 0.48, 0.157 * b], 0.028, black, s.metal, 1.22)
      k.cyl(0.24 * a, 0.024, 0.222 * b, 0.033, 0.033, 0x19181a)
    }
    k.rod([0.181 * a, 0.38, -0.196], [0.198 * a, stool ? 0.65 : 0.919, -0.26], 0.022, black, s.metal)
  }
  k.slab(0, 0.447, 0, 0.578, 0.047, 0.551, 0.152, walnut, s.wood)
  k.slab(0, 0.478, 0, 0.582, 0.05, 0.556, 0.151, paint, s.lacquer)
  const y = stool ? 0.615 : 0.862
  for (const j of [-1, 0, 1]) {
    const b = k.at(j * 0.178, y, -0.272 + Math.abs(j) * 0.032, -j * 0.32, 1, -0.17)
    b.slab(0, 0, 0, 0.2, stool ? 0.155 : 0.271, 0.054, 0.021, paint, s.lacquer)
    if (j) b.box(0, 0, -0.029, 0.024, 0.024, 0.009, steel, s.metal)
  }
  if (stool) k.ring(0, 0.213, 0, 0.25, 0.019, black, s.metal)
}
function post(k: Kit) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 1.027, 1.026)
  k.cyl(0, 0.032, 0, 0.287, 0.064, black, s.metal, 0.974, 18)
  k.cyl(0, 0.404, 0, 0.058, 0.723, black, s.metal)
  k.box(0, 0.719, 0, 0.442, 0.055, 0.367, black, s.metal)
}
function bench(k: Kit, w: number, color: number, high = true) {
  const s = k.surfaces
  k.shadow(0, 0, 0, w + 0.41, 1.29)
  k.box(0, 0.19, 0, w - 0.066, 0.38, 0.642, black)
  k.box(0, 0.258, 0, w, 0.248, 0.694, walnut, s.wood)
  k.box(0, 0.123, 0.327, w - 0.06, 0.033, 0.036, 0xffcf85, s.light, 1.15)
  const h = high ? 0.934 : 0.684
  k.box(0, 0.347 + h / 2, -0.325, w, h, 0.076, walnut, s.wood)
  k.slab(0, 0.441, 0.045, w - 0.012, 0.12, 0.606, 0.065, color, s.fabric)
  const b = k.at(0, 0.449, -0.208, 0, 1, -0.093)
  const count = Math.ceil(w / 0.258)
  for (let i = 0; i < count; i++)
    b.round(
      -w / 2 + ((i + 0.5) * w) / count,
      (h - 0.106) * 0.5,
      0,
      w / count - 0.007,
      h - 0.106,
      0.132,
      0.026,
      color,
      s.fabric,
    )
  k.slab(0, 0.356 + h, -0.271, w + 0.027, 0.034, 0.212, 0.018, maple, s.wood)
}

export function dining(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  for (const [i, z] of booths.entries()) {
    const t = k.at(-8.85, 0, z)
    for (const side of sides)
      bench(t.at(0, 0, side * 0.966, side > 0 ? PI : 0), 2.07, i === 1 ? 0xb33021 : 0xbe2826)
    for (const sign of sides) post(t.at(sign * 0.513, 0, 0))
    t.slab(0, 0.759, 0, 1.721, 0.09, 0.934, 0.068, maple, s.wood)
    t.slab(0, 0.802, 0, 1.724, 0.01, 0.937, 0.068, cream, s.stone)
    dispenser(t.at(-0.589, 0.807, 0, PI / 2), i)
    if (i === 2) lunchBox(t.at(-0.309, 0.808, 0, -0.382, 0.789))
    if (i !== 2) plant(t.at(-0.339, 0.807, 0, 0, 0.169), 827 + i, pine)
  }
  for (const [i, [x, z]] of bistro.entries()) {
    const b = k.at(x, 0, z)
    post(b)
    if (i === 0 || i === 3) {
      b.cyl(0, 0.764, 0, 0.575, 0.086, maple, s.wood, 1, 32)
      b.cyl(0, 0.802, 0, 0.577, 0.01, 0xffe7b1, s.wood, 1, 32)
    } else {
      b.slab(0, 0.768, 0, 1.21, 0.078, 0.869, 0.065, maple, s.wood)
      if (i > 3) b.slab(0, 0.801, 0, 1.215, 0.012, 0.872, 0.058, 0xfff6e5, s.lacquer)
    }
    if (i === 4) lunchBox(b.at(-0.204, 0.808, 0.183, 0.281, 0.902))
    const side = i > 5 ? -1 : 1
    dispenser(b.at(side * 0.41, 0.807, 0, 0.34 * i, 0.88), i + 1)
  }
  // Twin-facing planters split the banquette from the high window bar.
  const divider = k.at(6.3, 0, 2.74, PI / 2)
  divider.box(0, 0.053, 0, 6.83, 0.105, 0.51, black)
  divider.box(0, 0.446, 0, 6.86, 0.733, 0.55, walnut, s.wood)
  for (let j = 0; j < 83; j++)
    for (const i of sides) divider.box(-3.37 + j * 0.082, 0.436, 0.286 * i, 0.05, 0.66, 0.024, maple, s.wood)
  for (let i = -1; i < 2; i++) trough(divider.at(2.263 * i, 0.779, 0, 0, 0.837), 2.68, 186 + i)
  const bar = k.at(10.17, 0, 2.79, -PI / 2)
  bar.box(0, 0.757, 0, 11.001, 0.1, 1.023, maple, s.wood)
  bar.box(0, 0.703, 0.48, 11.0, 0.023, 0.019, 0xffd29a, s.light, 1.64)
  for (let j = 0; j < 5; j++) {
    const a = -5.158 + 2.566 * j
    bar.box(a, 0.36, -0.116, 0.088, 0.72, 0.56, black)
    bar.box(a, 0.82, -0.36, 0.183, 0.032, 0.093, black)
    bar.box(a, 0.84, -0.37, 0.088, 0.009, 0.045, steel)
    if (j % 2) plant(bar.at(a + 0.255, 0.81, -0.237, 0, 0.315), 237 + j, 0xffdc6c)
  }
  laptop(bar.at(-2.2, 0.809, 0.106, 0.12))
  cup(bar.at(-1.828, 0.808, 0), 0xeee4d8, true, true)
  bag(bar.at(4.53, 0.808, 0.023, -0.17), art)
  for (const [i, chair] of restaurantChairs.entries()) {
    const seat = k.at(chair.x, 0, chair.z, chair.yaw)
    const stool = chair.id.startsWith('rail')
    diningChair(seat, stool ? 0xcd8f52 : [yellow, black, black, ember, pine, yellow, maple, ember][i % 8], stool)
  }
  for (const [i, p] of restaurantPlan.homeDesks.entries()) {
    const plate = k.at(p.x, 0, p.z, p.yaw).at(0, tableHeight, plateDistance, PI)
    tray(plate, art, i + 4, false)
  }
}
export function communityTable(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  const m = k.at(boardroom.x, 0, boardroom.z)
  k.shadow(boardroom.x, 0, boardroom.z, 5.52, 2.98)
  for (const i of sides) {
    m.box(i * 1.298, 0.423, 0, 0.178, 0.667, 1.017, walnut, s.wood)
    m.box(i * 1.298, 0.083, 0, 0.31, 0.166, 1.17, black, s.metal)
  }
  m.slab(0, 0.764, 0, 3.876, 0.092, 1.396, 0.144, maple, s.wood)
  m.slab(0, 0.762, 0, 3.88, 0.019, 1.4, 0.144, 0xffd684, s.wood)
  for (const i of sides) {
    m.box(i * 0.68, 0.813, 0, 0.425, 0.014, 0.105, black)
    m.box(i * 0.68, 0.822, 0, 0.22, 0.006, 0.062, steel)
  }
  const r = random(164)
  for (const [i, p] of conference.entries()) {
    const t = k.at(p.x, 0, p.z, p.yaw)
    diningChair(t, i % 2 === 0 ? yellow : 0x333535)
    if (i === 0 || i === 3) tray(t.at(0, 0.813, 0.671, PI, 0.872), art, i + 2)
    else if (i === 1) laptop(t.at(0, 0.814, 0.632, PI - 0.2, 0.935))
    else if (i % 2 === 0) cup(t.at(0.132, 0.815, 0.514, r() * PI, 1.2), i === 4 ? 0xf2d49f : cream, true, i === 4)
  }
  tissues(m.at(-0.132, 0.814, 0, 0.36))
  bench(k.at(windowBench.x, -0.026, windowBench.z), windowBench.width, 0x8e4d37, false)
  const rail = k.at(-8.33, 0, -3.39)
  rail.box(0, 0.321, 0, 4.836, 0.642, 0.291, 0x7d4c35, s.wood)
  rail.box(0, 0.691, 0, 4.938, 0.11, 0.312, maple, s.wood)
  for (let i = 0; i < 12; i++) rail.box(-2.31 + 0.42 * i, 0.956, 0, 0.044, 0.477, 0.159, black)
  rail.box(0, 1.194, 0, 4.918, 0.059, 0.224, 0x565050, s.metal)
}
