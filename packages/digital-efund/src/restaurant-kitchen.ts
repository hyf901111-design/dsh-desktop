import { Kit, PI, sides } from './kit'
import { plant } from './props'
import { arches, black, cream, red, steel, walnut, yellow, type RestaurantArt } from './restaurant-art'
import { bag, burger, fries, pastry, soda, tray } from './restaurant-food'
import { kiosks } from './restaurant-plan'

function panel(k: Kit, width: number, height: number, screen: import('three').Material) {
  k.round(0, 0, 0, width + 0.082, height + 0.088, 0.095, 0.032, 0x17191c)
  k.face(0, 0, 0.051, width, height, screen, 0xffffff, 1.08)
  k.box(width * 0.462, -height / 2 - 0.022, 0.05, 0.018, 0.009, 0.006, 0x7affe5, k.surfaces.light)
}

function till(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  k.slab(0, 0.026, 0, 0.346, 0.052, 0.282, 0.042, black, s.metal)
  k.box(0, 0.213, 0, 0.069, 0.367, 0.067, 0x363435, s.metal)
  panel(k.at(0, 0.384, -0.058, PI, 1, -0.27), 0.506, 0.318, art.menus[2])
  panel(k.at(0, 0.326, 0.058, 0, 0.76, -0.13), 0.471, 0.265, art.menus[0])
  const pad = k.at(0.395, 0, 0.158, -0.21)
  pad.box(0, 0.053, 0, 0.162, 0.106, 0.187, black)
  const slant = pad.at(0, 0.138, 0, 0, 1, -0.758)
  slant.round(0, 0, 0, 0.155, 0.239, 0.049, 0.017, black)
  slant.face(0, 0.039, 0.026, 0.116, 0.111, art.decal)
  for (let j = 0; j < 3; j++)
    slant.box(-0.043 + j * 0.042, -0.061, 0.026, 0.032, 0.028, 0.008, [red, yellow, 0x298953][j])
  k.round(-0.461, 0.092, 0, 0.213, 0.184, 0.239, 0.025, 0x414344)
  k.box(-0.46, 0.184, 0, 0.124, 0.013, 0.044, black)
  k.at(-0.46, 0.196, 0, 0, 1, 0.36).box(0, 0.057, 0, 0.097, 0.113, 0.002, cream)
}
function stack(k: Kit, tint: number) {
  const s = k.surfaces
  k.cyl(0, 0.143, 0, 0.092, 0.286, tint, undefined, 0.938, 14)
  for (let i = 0; i < 7; i++) k.cyl(0, 0.01 + 0.033 * i, 0, 0.099, 0.014, cream, s.paint)
}

function fountain(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  k.round(0, 0.55, 0, 1.844, 1.096, 0.552, 0.037, 0x353434, s.metal)
  k.box(0, 0.058, 0.276, 1.786, 0.116, 0.641, steel, s.metal)
  k.box(0, 0.728, 0.265, 1.806, 0.156, 0.551, black)
  k.box(0, 0.932, 0.267, 1.823, 0.351, 0.534, red)
  k.face(0, 0.925, 0.538, 0.302, 0.299, art.decal)
  for (let j = 0; j < 6; j++) {
    const g = k.at((j - 2.5) * 0.282, 0, 0.431)
    g.cyl(0, 0.598, 0, 0.067, 0.133, black, undefined, 1.27)
    g.box(0, 0.72, 0.113, 0.235, 0.157, 0.033, [0xc32222, 0x392421, 0x0b8061, 0xff9515, 0x2771aa, 0xf0ddc1][j])
    g.box(0, 0.72, 0.134, 0.142, 0.032, 0.008, cream)
    g.box(0, 0.426, -0.099, 0.034, 0.359, 0.027, steel, s.metal)
    g.box(0, 0.271, -0.057, 0.089, 0.064, 0.086, black)
  }
  for (let j = 0; j < 23; j++) k.box(-0.825 + 0.075 * j, 0.116, 0.417, 0.021, 0.005, 0.285, black)
  k.box(0, 0.636, 0.318, 1.723, 0.032, 0.014, 0xa4f4f7, s.light, 1.9)
}
function espresso(k: Kit) {
  const s = k.surfaces
  k.box(0, 0.38, -0.23, 1.198, 0.732, 0.236, steel, s.metal)
  k.round(0, 0.645, 0, 1.257, 0.337, 0.727, 0.055, 0xa33921, s.lacquer)
  k.box(0, 0.628, 0.351, 1.169, 0.239, 0.072, black)
  k.box(0, 0.456, 0.26, 1.045, 0.035, 0.029, 0xffd18f, s.light, 2)
  k.box(0, 0.053, 0.042, 1.209, 0.105, 0.769, black, s.metal)
  for (let i = 0; i < 16; i++) k.box(-0.536 + i * 0.071, 0.11, 0.147, 0.026, 0.009, 0.47, steel, s.metal)
  for (const j of [-1, 0, 1]) {
    const g = k.at(0.372 * j, 0, 0.21)
    g.cyl(0, 0.43, 0, 0.065, 0.152, steel, s.metal, 1.174)
    g.rod([0, 0.39, 0], [0.102, 0.39, 0.247], 0.021, black)
    g.box(0, 0.659, 0.18, 0.192, 0.077, 0.006, 0x6ac5cc, s.light)
    for (const a of sides) g.cyl(a * 0.09, 0.902, -0.11, 0.069, 0.177, cream, undefined, 0.893)
    g.cyl(0, 0.208, 0, 0.068, 0.189, cream, undefined, 1.19)
    g.cyl(0, 0.301, 0, 0.073, 0.006, 0x643c24)
    if (!j) g.at(0, 0.217, 0).warmCup()
  }
}
function cabinet(k: Kit, w: number, height: number) {
  const s = k.surfaces
  k.box(0, height / 2, 0, w, height, 0.849, 0x9b9d9f, s.metal)
  k.box(0, height, 0, w + 0.012, 0.081, 0.916, steel, s.metal)
  for (const sign of sides) {
    const g = k.at(sign * w * 0.247, 0, 0.433)
    g.box(0, height / 2, 0, w * 0.484, height - 0.132, 0.03, steel, s.metal)
    g.box(0, height - 0.141, 0.034, w * 0.303, 0.023, 0.073, black, s.metal)
  }
}

function fryers(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  // Extractor canopy with warm work lights, baskets and a prep rail.
  k.box(0, 2.376, -0.133, 4.61, 0.396, 1.415, 0x74777e, s.metal)
  k.box(0, 2.346, 0.568, 4.648, 0.284, 0.041, steel, s.metal)
  k.box(0, 2.133, 0.408, 4.365, 0.054, 0.055, 0xffda99, s.light, 2.2)
  for (let j = 0; j < 22; j++) k.box(-2.013 + j * 0.193, 2.176, 0.019, 0.057, 0.044, 0.641, 0x23252a, s.metal)
  for (const j of [-1, 1]) cabinet(k.at(1.09 * j, 0, 0), 2.148, 0.949)
  for (let i = 0; i < 4; i++) {
    const t = k.at(-1.776 + i * 0.487, 0.98, -0.052)
    t.box(0, 0, 0, 0.428, 0.092, 0.648, black, s.metal)
    t.box(0, 0.109, 0, 0.365, 0.149, 0.572, 0x7a6954, s.metal)
    t.face(0, 0.1, 0.288, 0.362, 0.156, s.mesh)
    t.rod([0, 0.128, 0.218], [0, 0.343, 0.69], 0.022, steel, s.metal)
    t.rod([0, 0.343, 0.63], [0, 0.372, 0.867], 0.04, i % 2 ? black : red)
    if (i === 1 || i === 3)
      for (let j = 0; j < 9; j++)
        t.at(Math.cos(j) * 0.108, 0.203, Math.sin(j) * 0.17, j).box(0, 0, 0, 0.111, 0.025, 0.039, yellow)
  }
  const grill = k.at(1.015, 0.996, 0)
  grill.box(0, 0, 0, 2.027, 0.085, 0.824, 0x313131, s.metal)
  for (let i = 0; i < 17; i++) grill.box(-0.923 + i * 0.114, 0.044, 0, 0.031, 0.012, 0.768, 0x65605c, s.metal)
  for (let i = 0; i < 5; i++) {
    const a = grill.at(-0.742 + i * 0.373, 0.065, i % 2 ? 0.189 : -0.094)
    a.cyl(0, 0, 0, 0.139, 0.036, 0x592c15)
    if (i % 2) a.warmCup()
    a.box(0, -0.21, 0.548, 0.16, 0.061, 0.031, black)
  }
  const warmer = k.at(-3.359, 0, 0)
  cabinet(warmer, 1.708, 0.95)
  warmer.box(0, 1.02, 0, 1.699, 0.086, 0.831, 0xb1ada8, s.metal)
  warmer.box(0, 1.909, 0, 1.731, 0.227, 0.791, red, s.lacquer)
  warmer.box(0, 1.776, 0, 1.638, 0.03, 0.612, 0xffc064, s.light, 1.895)
  for (const sign of sides) warmer.box(0.808 * sign, 1.41, -0.236, 0.086, 0.931, 0.08, steel, s.metal)
  for (let i = 0; i < 6; i++) fries(warmer.at(-0.598 + 0.238 * i, 1.069, 0.175, 0.129 * i), art, i + 52)
}

function cakeCase(k: Kit) {
  const s = k.surfaces
  k.box(0, 0.049, 0, 1.963, 0.104, 0.731, black)
  for (const a of sides) {
    k.box(0.939 * a, 0.467, 0, 0.036, 0.876, 0.704, steel, s.metal)
    for (const b of sides) k.box(0.931 * a, 0.468, 0.335 * b, 0.053, 0.808, 0.046, black)
  }
  k.box(0, 0.896, 0, 1.958, 0.066, 0.739, black)
  k.box(0, 0.853, 0.258, 1.916, 0.022, 0.051, 0xffe198, s.light, 2)
  k.face(0, 0.468, 0.361, 1.811, 0.754, s.glass)
  for (let j = 0; j < 3; j++) {
    const y = 0.116 + 0.245 * j
    k.box(0, y, 0, 1.874, 0.029, 0.668, steel, s.metal)
    k.box(0, y, 0.349, 1.86, 0.026, 0.012, 0xffc771, s.light)
    for (let i = 0; i < 6; i++) {
      pastry(k.at(-0.741 + i * 0.296, y + 0.017, 0.122, 0.081 * i, 1.1), i + j)
      if (i % 2) k.box(-0.88 + i * 0.296, y + 0.054, 0.303, 0.141, 0.061, 0.019, cream)
    }
  }
}
export function kitchen(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  const front = k.at(2.945, 0, -4.01)
  front.shadow(0, 0, 0, 14.691, 2.01)
  front.box(0, 0.518, -0.036, 13.382, 1.036, 0.929, black)
  front.box(0, 1.062, 0, 13.459, 0.082, 1.009, 0xf2e6d2, s.stone)
  front.box(0, 0.991, 0.45, 13.39, 0.042, 0.043, 0xffcc77, s.light, 1.94)
  for (let i = 0; i < 161; i++) {
    const x = -6.635 + i * 0.083
    const c = x < -3 ? walnut : x < 0.39 ? 0xbc2930 : x < 3.35 ? 0xce945e : 0x654334
    front.box(x, 0.544, 0.442, 0.068, 0.788, 0.059, c, s.wood)
  }
  front.box(0, 0.116, 0.424, 13.338, 0.038, 0.024, 0xffd19a, s.light, 1.14)
  front.face(-4.897, 0.542, 0.493, 1.559, 0.542, art.cafe, 0xffffef, 1.18)
  front.face(-1.303, 0.543, 0.493, 1.971, 0.537, art.collect)
  front.face(1.82, 0.543, 0.493, 1.95, 0.526, art.order)
  arches(front, 4.969, 0.19, 0.488, 0.761)
  cakeCase(k.at(-2.744, 1.108, -4.065))
  for (let j = 0; j < 3; j++) stack(k.at(-1.013 + j * 0.283, 1.115, -4.232), j === 0 ? cream : walnut)
  plant(k.at(-0.148, 1.107, -3.892, 0, 0.298), 435, walnut)
  for (let i = 0; i < 3; i++)
    bag(k.at(0.506 + i * 0.404, 1.107, -4.019 + (i % 2) * 0.132, -i * 0.174, 0.937), art, 1 - i * 0.081)
  for (let i = 0; i < 2; i++) {
    soda(k.at(1.693 + 0.271 * i, 1.106, -4.152, -0.2 + i), art)
    till(k.at(3.974 + i * 1.643, 1.106, -4.051), art)
  }
  tray(k.at(2.584, 1.106, -4.047, 0.078), art, 4)
  fountain(k.at(7.934, 1.113, -4.254), art)
  for (let j = 0; j < 3; j++) stack(k.at(6.614, 1.105, -4.228 + j * 0.229), red)
  // The pastry bags, receipt rail and a small dispatch rack occupy the
  // end of the bar. No new selectable people are added to the roster.
  const rack = k.at(-0.987, 0, -5.532)
  cabinet(rack, 1.934, 0.99)
  for (const side of sides) rack.box(0.91 * side, 1.449, -0.282, 0.047, 0.938, 0.049, steel, s.metal)
  rack.box(0, 1.839, -0.274, 1.928, 0.047, 0.149, black, s.metal)
  for (let i = 0; i < 7; i++) {
    const strip = rack.at(-0.772 + i * 0.247, 1.812, -0.245, 0, 1, -0.056 * i, 0.037 * Math.cos(i))
    const h = 0.137 + (i % 3) * 0.059
    strip.box(0, -h / 2, 0, 0.132, h, 0.008, cream)
    strip.box(0, -0.022, 0.008, 0.072, 0.018, 0.005, 0x45444a)
    for (let j = 0; j < 4; j++) strip.box(0, -0.046 - 0.017 * j, 0.008, 0.093 - 0.009 * j, 0.005, 0.005, 0x5c5151)
  }
  for (let j = 0; j < 4; j++) bag(rack.at(-0.736 + 0.477 * j, 1.031, 0.109, 0.136 * j, 0.915), art, 0.917)
  const rear = k.at(0, 0, -7.508)
  for (let j = 0; j < 2; j++) cabinet(rear.at(-2.756 + 1.746 * j, 0, 0), 1.72, 1.048)
  espresso(rear.at(-2.809, 1.102, 0.019))
  for (let j = 0; j < 3; j++) {
    const mill = rear.at(-1.839 + 0.462 * j, 1.092, 0)
    mill.box(0, 0.265, 0, 0.284, 0.534, 0.374, black)
    mill.cyl(0, 0.699, 0, 0.149, 0.364, 0x603822, s.lacquer, 1.185)
    mill.cyl(0, 0.893, 0, 0.184, 0.034, black)
    mill.box(0, 0.389, 0.196, 0.139, 0.094, 0.022, steel)
  }
  fryers(rear.at(4.589, 0, 0), art)
  for (let i = 0; i < 2; i++) {
    const fridge = rear.at(7.73 + i * 1.263, 0, 0)
    fridge.box(0, 1.113, -0.029, 1.244, 2.226, 1.062, 0x7f8587, s.metal)
    fridge.box(0, 1.139, 0.517, 1.17, 1.971, 0.047, steel, s.metal)
    fridge.box(-0.475, 1.242, 0.579, 0.056, 0.57, 0.098, black)
    fridge.box(0.245, 1.857, 0.545, 0.379, 0.097, 0.022, black)
    fridge.box(0.323, 1.854, 0.559, 0.101, 0.051, 0.019, 0x44ed9d, s.light, 1.92)
  }
  // Two-sided assembly pass, wrapped boxes, paper liners and open buns.
  const pass = k.at(4.219, 0, -5.489)
  for (let i = -1; i <= 1; i++) {
    cabinet(pass.at(i * 1.811, 0, 0), 1.79, 0.984)
    pass.box(i * 1.811, 1.457, -0.18, 0.074, 0.937, 0.074, steel, s.metal)
  }
  pass.box(0, 1.783, -0.198, 5.335, 0.096, 0.445, steel, s.metal)
  pass.box(0, 1.723, -0.058, 5.147, 0.033, 0.046, 0xffdb83, s.light, 1.7)
  for (let j = 0; j < 8; j++) {
    const f = pass.at(-2.317 + 0.652 * j, 1.035, 0.086, j * 0.031)
    f.box(0, 0, 0, 0.4, 0.012, 0.395, cream)
    if (j % 2 === 0) burger(f.at(0, 0, 0.011), j)
    else {
      f.box(0, 0.099, 0, 0.293, 0.182, 0.284, j % 3 === 0 ? red : yellow)
      f.box(0, 0.178, 0, 0.307, 0.064, 0.292, cream)
    }
  }
}
export function gantry(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  const f = k.at(2.914, 0, -4.801)
  f.box(0, 3.28, 0, 13.494, 0.169, 0.273, black, s.metal)
  for (const x of [-6.625, -3.171, 3.454, 6.618]) f.box(x, 1.649, 0, 0.087, 3.299, 0.102, black, s.metal)
  for (const [j, x] of [-4.853, -1.982, 0.205, 2.392].entries())
    panel(f.at(x, 2.58, 0.075, 0, 1, 0.095), 2.064, 1.162, art.menus[(j + 3) % 4])
  panel(f.at(5.022, 2.581, 0.076, 0, 1, 0.095), 2.636, 1.168, art.orders)
  for (const x of [-2.326, 1.628, 5.603]) {
    const a = f.at(x, 0, 0)
    a.box(0, 1.852, 0.097, 1.32, 0.028, 0.106, 0xffe5bb, s.light, 1.692)
  }
}

export function ordering(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  for (const [i, x] of kiosks.entries()) {
    const f = k.at(x, 0, 1.21)
    f.shadow(0, 0, 0, 1.07, 0.961)
    f.slab(0, 0.056, 0, 0.668, 0.112, 0.536, 0.057, black, s.metal)
    f.slab(0, 0.524, 0, 0.31, 1.029, 0.201, 0.052, steel, s.metal)
    f.round(0, 1.393, 0, 0.704, 1.57, 0.219, 0.062, 0xfffbef, s.lacquer)
    f.round(0, 1.556, 0.113, 0.614, 1.111, 0.046, 0.017, black)
    f.face(0, 1.552, 0.14, 0.566, 1.052, art.touchscreen, 0xffffff, 1.03)
    f.box(0.151, 0.897, 0.115, 0.224, 0.089, 0.065, black)
    f.box(0.151, 0.883, 0.15, 0.181, 0.027, 0.01, 0x5bffc8, s.light, 1.03)
    f.box(-0.146, 0.872, 0.15, 0.201, 0.126, 0.081, black)
    if (i !== 1) f.box(-0.146, 0.811, 0.195, 0.142, 0.105, 0.012, cream)
    f.slab(0, 0.637, 0.098, 0.676, 0.054, 0.339, 0.027, yellow)
    const back = f.at(0, 0, 0, PI)
    back.box(0, 1.465, 0.108, 0.604, 1.151, 0.009, red)
    back.face(0, 1.55, 0.116, 0.428, 0.434, art.decal)
    f.box(0, 2.186, 0, 0.41, 0.055, 0.109, 0xa1ffbd, s.light, 1.4)
  }
  // Discrete floor markers leave the queue passable from either side.
  for (let i = 0; i < 3; i++)
    for (const x of [1.873, 4.222, 5.743]) {
      const base = k.at(x, 0.004, -2.88 + i * 0.89)
      for (const j of sides)
        base.at(j * 0.069, 0, 0, j * 0.15).slab(0, 0, 0, 0.088, 0.006, 0.216, 0.043, 0xdd9136)
    }
  const bins = k.at(6.455, 0, 7.657, PI)
  bins.box(0, 0.595, 0, 2.224, 1.19, 0.804, walnut, s.wood)
  bins.box(0, 1.191, 0, 2.284, 0.099, 0.822, black)
  for (const sign of sides) {
    const b = bins.at(0.537 * sign, 0, 0)
    b.box(0, 0.619, 0.413, 1.02, 1.058, 0.052, 0xcc9653, s.wood)
    b.box(0, 0.899, 0.449, 0.704, 0.309, 0.036, black)
    b.box(0, 0.917, 0.47, 0.577, 0.174, 0.021, 0x565654, s.metal)
    b.box(0, 0.471, 0.446, 0.219, 0.036, 0.019, steel)
    for (let i = 0; i < 3; i++) b.slab(0, 1.25 + i * 0.033, 0, 0.623, 0.033, 0.367, 0.026, 0x4b3026)
  }
}
