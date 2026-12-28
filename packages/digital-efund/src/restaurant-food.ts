import { Kit, PI, random, sides, TAU } from './kit'
import { cup } from './props'
import { arches, black, cream, maple, red, steel, yellow, type RestaurantArt } from './restaurant-art'

export function burger(k: Kit, seed = 31) {
  const r = random(seed)
  k.cyl(0, 0.026, 0, 0.115, 0.05, 0xee9837, undefined, 1.07, 16)
  k.cyl(0, 0.066, 0, 0.122, 0.041, 0x6b321b, undefined, 1.02, 16)
  k.at(0, 0, 0, 0.6).box(0, 0.089, 0, 0.193, 0.011, 0.187, 0xffba00)
  k.cyl(0, 0.102, 0, 0.118, 0.021, 0xd63a1b)
  for (let i = 0; i < 10; i++) {
    const a = (TAU * i) / 10
    k.ellipsoid(
      0.108 * Math.cos(a),
      0.117,
      0.111 * Math.sin(a),
      0.043,
      0.014 + r() * 0.009,
      0.041,
      i % 2 ? 0x7b9b23 : 0xadd32e,
    )
  }
  k.cyl(0, 0.138, 0, 0.125, 0.026, 0xe9922a, undefined, 0.97, 16)
  k.ellipsoid(0, 0.154, 0, 0.13, 0.054, 0.13, 0xf5ad43, undefined, true)
  for (let i = 0; i < 9; i++) {
    const a = (TAU * i) / 9,
      d = 0.03 + r() * 0.058
    k.ellipsoid(Math.cos(a) * d, 0.209 - d * d * 2, Math.sin(a) * d, 0.009, 0.004, 0.006, 0xffecc0)
  }
}

export function fries(k: Kit, art: RestaurantArt, seed = 11) {
  const r = random(seed)
  k.box(0, 0.076, 0, 0.158, 0.15, 0.08, red)
  for (const side of sides) {
    k.at(0, 0, 0, 0, 1, 0, side * 0.13).box(0, 0.102, 0, 0.172, 0.098, 0.082, red)
    k.at(0, 0, 0, side < 0 ? PI : 0).face(0, 0.078, 0.043, 0.093, 0.093, art.decal)
  }
  for (let i = 0; i < 13; i++) {
    const x = ((i % 7) - 3) * 0.022
    k.at(x, 0.146, ((i % 2) - 0.5) * 0.04, 0, 1, (r() - 0.5) * 0.21, -x * 3.4).box(
      0,
      0.018 + r() * 0.04,
      0,
      0.02,
      0.133,
      0.019,
      i % 2 ? 0xffca39 : 0xfca21f,
    )
  }
}

export function soda(k: Kit, art: RestaurantArt, takeaway = false) {
  k.cyl(0, 0.115, 0, 0.073, 0.23, takeaway ? 0x492d26 : 0xfff7e5, undefined, 1.23, 16)
  k.cyl(0, 0.237, 0, 0.096, 0.024, takeaway ? black : 0xffffff, undefined, 0.96, 16)
  k.cyl(0, 0.253, 0, 0.084, 0.013, takeaway ? black : 0xe9e6db)
  k.face(0, 0.136, 0.086, 0.111, 0.113, art.decal, 0xffb504, 1.22, -0.147)
  if (!takeaway) {
    k.cyl(0, 0.036, 0, 0.077, 0.027, red)
    k.rod([0, 0.252, 0], [0.033, 0.39, 0.013], 0.009, red)
  }
}
export function bag(k: Kit, art: RestaurantArt, tall = 1) {
  const kraft = 0xc98948
  k.shadow(0, 0, 0, 0.51, 0.394)
  k.box(0, 0.191 * tall, 0, 0.346, 0.382 * tall, 0.206, 0xe5b976, k.surfaces.wood)
  for (const s of sides) {
    const f = k.at(0, 0, 0, s === 1 ? 0 : PI)
    f.box(-0.084, 0.191 * tall, 0.104, 0.067, 0.38 * tall, 0.003, red)
    f.box(0.172, 0.19 * tall, 0, 0.008, 0.379 * tall, 0.028, kraft)
    f.face(0.04, 0.203 * tall, 0.106, 0.155, 0.168, art.decal, 0xffc62c, 1.2)
    f.rod([-0.092, 0.39 * tall, 0.047], [-0.078, 0.518 * tall, 0.03], 0.012, kraft)
    f.rod([-0.078, 0.518 * tall, 0.03], [0.078, 0.518 * tall, 0.03], 0.012, kraft)
    f.rod([0.078, 0.518 * tall, 0.03], [0.092, 0.39 * tall, 0.047], 0.012, kraft)
  }
  k.box(0, 0.394 * tall, 0, 0.356, 0.035, 0.149, kraft)
  k.box(0, 0.408 * tall, 0, 0.048, 0.025, 0.153, red)
  k.box(0.084, 0.321 * tall, 0.11, 0.084, 0.12, 0.005, 0xffffee)
  for (let i = 0; i < 4; i++)
    k.box(0.083, 0.36 * tall - i * 0.018, 0.113, 0.057 - (i % 2) * 0.017, 0.006, 0.002, black)
}

// A folded red children's meal carton. The yellow carry handle is visible
// even from above, while the folded seams and smile read at table height.
export function lunchBox(k: Kit) {
  k.shadow(0, 0, 0, 0.517, 0.387)
  k.box(0, 0.14, 0, 0.357, 0.28, 0.251, red)
  for (const side of sides) {
    const f = k.at(0, 0, 0, side > 0 ? 0 : PI)
    f.at(0, 0.317, 0.062, 0, 1, 0.59).box(0, 0, 0, 0.356, 0.014, 0.157, 0xe62b26)
    f.box(0.175, 0.139, 0.055, 0.009, 0.28, 0.032, 0xb91a19)
    for (let j = -6; j < 6; j++) {
      const x = j * 0.019,
        nx = x + 0.019
      f.rod([x, 0.082 + x * x * 4.45, 0.127], [nx, 0.082 + nx * nx * 4.45, 0.127], 0.012, 0xffecd0)
    }
  }
  k.box(0, 0.354, 0, 0.36, 0.021, 0.021, red)
  arches(k, 0, 0.354, -0.011, 0.172, 0.022)
}
export function tray(k: Kit, art: RestaurantArt, seed: number, meal = true) {
  k.shadow(0, 0, 0, 0.81, 0.58)
  k.slab(0, 0.018, 0, 0.664, 0.036, 0.404, 0.043, seed % 2 ? 0x543327 : 0x3d3332)
  k.box(0, 0.037, 0, 0.594, 0.006, 0.342, 0xfff9e9)
  for (const i of sides) k.box(0.316 * i, 0.039, 0, 0.018, 0.018, 0.294, 0x692e20)
  fries(k.at(0.19, 0.04, 0.038, 0.16, 0.93), art, seed + 1)
  if (meal) burger(k.at(0, 0.04, -0.011, 0.23, 0.92), seed)
  if (seed % 3) soda(k.at(-0.199, 0.04, -0.035, 0.37, 0.9), art)
  else cup(k.at(-0.199, 0.04, -0.035, 0.37, 1.15), 0xfff2dc, true, true)
  const packet = k.at(0.2, 0.048, -0.109, -0.28)
  packet.box(0, 0, 0, 0.099, 0.012, 0.059, red)
  packet.box(0, 0.007, 0, 0.052, 0.005, 0.043, cream)
  const napkin = k.at(-0.143, 0.044, 0.122, 0.12)
  napkin.box(0, 0, 0, 0.204, 0.009, 0.092, 0xf0ddc1)
  napkin.box(0, 0.006, 0, 0.152, 0.004, 0.089, 0xffffff)
}

export function dispenser(k: Kit, number: number) {
  k.slab(0, 0.086, 0, 0.159, 0.172, 0.086, 0.021, black)
  k.box(0, 0.089, 0, 0.119, 0.112, 0.093, steel, k.surfaces.metal)
  k.box(0, 0.096, 0, 0.075, 0.064, 0.098, 0xfaf5ef)
  k.at(0.012, 0.162, 0, 0, 1, 0.29).box(0, 0.036, 0, 0.121, 0.072, 0.012, 0xf9f5ed)
  if (number % 2 === 0) {
    k.cyl(0.116, 0.126, 0, 0.008, 0.25, steel)
    k.box(0.111, 0.265, 0, 0.104, 0.079, 0.021, yellow)
    k.box(0.111, 0.265, 0.012, 0.055, 0.014, 0.004, black)
  }
}
export function pastry(k: Kit, index: number) {
  if (index % 3 === 1) {
    k.ring(0, 0.037, 0, 0.067, 0.034, maple)
    k.ring(0, 0.053, 0, 0.066, 0.029, index % 2 ? 0xb55541 : 0xe99c9c)
  } else if (index % 3 === 0) {
    k.cyl(0, 0.052, 0, 0.062, 0.104, 0xb57345, undefined, 1.21)
    k.ellipsoid(0, 0.109, 0, 0.087, 0.052, 0.086, index % 2 ? 0x653022 : 0xfac066, undefined, true)
  } else {
    for (let i = -2; i <= 2; i++)
      k.at(0.044 * i, 0.04, 0.011 * i * i, i * 0.28).ellipsoid(
        0,
        0,
        0,
        0.054,
        0.05 - 0.009 * Math.abs(i),
        0.065 - 0.008 * Math.abs(i),
        i % 2 ? maple : 0xc68037,
      )
  }
}
