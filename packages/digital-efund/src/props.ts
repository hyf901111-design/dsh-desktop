import * as T from 'three'
import { Kit, PI, random, sides, TAU, type XYZ } from './kit'

export const ink = 0x233144
export const iron = 0x3e4d57
export const gold = 0xc8a678
export const walnut = 0x88583c
export const oak = 0xc59464
export const porcelain = 0xf4ebdc
export const amber = 0xffce91
export const teal = 0x376d6c
export const red = 0xbd6445
const books = [0x244467, 0x348388, 0xffcb7d, 0xc24d34, 0xe1dabb, 0x385a72, 0xc17343, 0x537b84]

// Position the base flush against the finished wall. The office and the
// theatre use the same cut-out and the same stepped metallic profile.
export function goldEmblem(mark: Kit) {
  const s = mark.surfaces
  mark.face(-0.008, -0.043, 0.005, 2.856, 0.621, s.brand, 0x75674e, 0.49)
  for (let j = 0; j < 13; j++)
    mark.face(
      0,
      0,
      0.01 + 0.0053 * j,
      2.861,
      0.621,
      s.brand,
      j === 12 ? 0xc59752 : j === 11 ? 0xf7daa5 : 0x826133,
      j === 11 ? 1.44 : 0.83,
    )
}

function bladeGeometry() {
  const pos: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  for (let i = 0; i <= 5; i++) {
    const t = i / 5,
      width = Math.sin(PI * t) ** 0.69
    for (const side of [-1, 0, 1]) {
      pos.push(side * width, 0.58 * Math.sin(t * 2.52) - Math.abs(side) * width * 0.079, t)
      uv.push((side + 1) * 0.5, t)
    }
    for (const j of [0, 1]) {
      const a = i * 3 + j
      if (i < 5) faces.push(a, a + 3, a + 1, a + 3, a + 4, a + 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}
const blade = bladeGeometry()

export function fronds(k: Kit, seed: number, count: number) {
  const s = k.surfaces,
    r = random(seed + 267)
  const palette = [0x297059, 0x3d914f, 0x89b958, 0x55a759, 0x32754e, 0x76b751]
  for (let i = 0; i < count; i++) {
    const u = i / count,
      a = i * 2.39 + r() * 0.28
    const base = 0.02 + u * 0.61,
      spread = 0.18 - u * 0.145
    const f = k.at(0, 0, 0, a)
    const l = (0.44 + r() * 0.22) * (1 - 0.2 * u)
    const pitch = 0.29 - u * 1.31 + r() * 0.2
    const leaf = f.at(0, base, spread, 0, 1, pitch, (r() - 0.5) * 0.82)
    const mat = new T.Matrix4().makeScale(0.07 + r() * 0.072, l, l)
    leaf.shape(blade, mat, palette[(i + seed) % palette.length], s.foliage)
    f.rod([0, -0.02, 0], [0, base, spread], 0.011, 0x629448, s.paint, 0.64, 5)
    if (i % 2) leaf.rod([0, 0.008, 0], [0, l * 0.52, l * 0.48], 0.008, 0xa5c864, s.paint, 0.2, 4)
  }
}

function planter(k: Kit, color: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 1.3, 1.16)
  k.cyl(0, 0.045, 0, 0.247, 0.082, iron, s.metal, 1.07)
  k.cyl(0, 0.29, 0, 0.26, 0.48, color, s.stone, 1.24)
  k.cyl(0, 0.475, 0, 0.325, 0.039, gold, s.metal)
  k.cyl(0, 0.539, 0, 0.332, 0.092, color, s.stone, 1.03)
  k.cyl(0, 0.589, 0, 0.294, 0.014, 0x41291f)
}

export function plant(k: Kit, seed = 1, pot = porcelain) {
  planter(k, pot)
  fronds(k.at(0, 0.595, 0, seed), seed, 15)
}

export function tree(k: Kit, seed: number, color = 0xe0dfd6) {
  planter(k, color)
  const r = random(seed + 1001)
  const bark = 0x734026
  k.rod([0, 0.58, 0], [0.07, 1.65, 0.04], 0.067, bark, k.surfaces.wood, 0.71)
  for (let i = 0; i < 11; i++) {
    const a = i * 2.36,
      spread = 0.12 + r() * 0.46
    const x = Math.sin(a) * spread,
      z = Math.cos(a) * spread,
      y = 1.28 + i * 0.099 + r() * 0.16
    const joint: XYZ = [x * 0.62, y - 0.24, z * 0.71]
    k.rod([0.04, Math.min(y - 0.51, 1.63), 0.025], joint, 0.035, bark, k.surfaces.wood, 0.65)
    k.rod(joint, [x, y, z], 0.022, bark, k.surfaces.wood, 0.52)
    const f = k.at(x, y, z, a, 0.41 + r() * 0.18)
    f.ellipsoid(0, 0.078, 0, 0.4, 0.31, 0.4, i % 2 ? 0x235d47 : 0x387439)
    fronds(f, seed + i, 8)
  }
}

export function trough(k: Kit, width: number, seed: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, width * 1.36, 1.14)
  k.slab(0, 0.074, 0, width - 0.12, 0.148, 0.42, 0.05, ink)
  k.slab(0, 0.302, 0, width, 0.396, 0.52, 0.06, 0xf1dfc6, s.stone)
  k.slab(0, 0.493, 0, width + 0.01, 0.033, 0.53, 0.06, gold, s.metal)
  k.box(0, 0.506, 0, width - 0.09, 0.02, 0.427, 0x463132)
  const n = Math.ceil(width / 0.33)
  for (let i = 0; i < n; i++)
    fronds(k.at(((i + 0.5) / n - 0.5) * (width - 0.17), 0.51, 0, i, 0.36 + (i % 3) * 0.08), seed + i, 9)
}

export function booksRow(k: Kit, count: number, seed: number) {
  const r = random(seed * 347 + 81)
  for (let i = 0; i < count; i++) {
    const h = 0.224 + r() * 0.108,
      color = books[Math.floor(r() * books.length)]
    const b = k.at(i * 0.061, 0, 0, 0, 1, 0, i === count - 1 && seed % 2 ? -0.19 : 0)
    b.box(0, h * 0.5, 0, 0.057, h, 0.22, color)
    b.box(0, h * 0.75, 0.111, 0.042, 0.024, 0.003, porcelain)
    b.box(0, 0.038, 0.111, 0.054, 0.006, 0.003, gold)
  }
}

export function stack(k: Kit, count = 3) {
  for (let i = 0; i < count; i++) {
    const b = k.at(0, 0.02 + i * 0.04, 0, i % 2 ? 0.13 : -0.07)
    const color = [teal, red, 0xe2b266, ink][i % 4]
    b.box(0, 0, 0, 0.29, 0.039, 0.205, color)
    b.box(0.005, 0, 0.003, 0.283, 0.027, 0.206, porcelain)
    b.box(-0.09, 0.02, 0, 0.018, 0.002, 0.191, gold)
  }
}

export function cup(k: Kit, color = porcelain, coffee = true, steaming = false) {
  if (steaming) k.warmCup()
  k.shadow(0, 0, 0, 0.23, 0.19)
  k.cyl(0, 0.058, 0, 0.049, 0.116, color, k.surfaces.paint, 1.12)
  k.cyl(0, 0.117, 0, 0.045, 0.004, coffee ? 0x562d1d : 0x9bada7)
  k.at(0.054, 0.061, 0, 0, 1, PI / 2).ring(0, 0, 0, 0.033, 0.011, color)
}

export function laptop(k: Kit, desk?: string) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 0.67, 0.48)
  k.round(0, 0.014, 0, 0.422, 0.026, 0.29, 0.009, 0xb1bfcc, s.metal)
  k.box(0, 0.027, -0.027, 0.369, 0.006, 0.137, ink)
  k.box(0, 0.028, 0.091, 0.147, 0.003, 0.075, 0x8a99ab)
  const lid = k.at(0, 0.024, -0.137, 0, 1, -0.24)
  const bezel = lid.bezel(0.134, 0.42, 0.268, 0.024, 0.01, iron, s.metal)
  if (desk) lid.monitor(desk, bezel, 0.135, 0.013, 0.389, 0.231, desk === 'home' ? s.computer : s.screens[2])
  else lid.face(0, 0.135, 0.013, 0.389, 0.231, s.screens[2], 0xdaeaff, 0.72)
  lid.box(0, 0.147, -0.012, 0.051, 0.039, 0.006, 0xb5c3c4)
}

export function clock(k: Kit) {
  const s = k.surfaces
  const b = k.at(0, 0, 0, 0, 1, PI / 2)
  b.cyl(0, 0, 0, 0.308, 0.083, ink, s.metal, 1, 28)
  b.cyl(0, 0.047, 0, 0.274, 0.015, porcelain, s.paint, 1, 28)
  b.ring(0, 0.055, 0, 0.287, 0.014, gold, s.metal)
  for (let i = 0; i < 12; i++) b.at(0, 0, 0, (i * PI) / 6).box(0, 0.055, 0.231, 0.015, 0.009, 0.046, ink)
  const hands = new T.Group()
  const minute = Kit.build('分针', s, (path) => path.box(0, 0.093, 0.064, 0.017, 0.202, 0.01, ink))
  const hour = Kit.build('时针', s, (path) => path.box(0, 0.057, 0.075, 0.027, 0.14, 0.01, ink))
  hands.add(hour, minute)
  hands.userData.updateClock = (date: Date) => {
    const minutes = date.getMinutes() + date.getSeconds() / 60
    minute.rotation.z = (-minutes * TAU) / 60
    hour.rotation.z = (-((date.getHours() % 12) + minutes / 60) * TAU) / 12
  }
  k.mount(hands)
  b.cyl(0, 0.079, 0, 0.029, 0.02, red)
}

// White wheeled conference seats have a low graphite sling. Work chairs use the
// higher white perforated shell and a Y shaped spine visible down the aisle.
export function chair(k: Kit, color: number, task = true) {
  const s = k.surfaces,
    white = 0xf0f0eb,
    alloy = 0xafb4b4,
    black = 0x26292e
  k.shadow(0, 0, 0, 1.12, 0.96)
  for (let i = 0; i < 5; i++) {
    const f = k.at(0, 0, 0, (TAU * i) / 5)
    f.rod([0, 0.154, 0], [0, 0.082, 0.308], 0.028, alloy, s.metal, 0.68)
    f.cyl(0, 0.065, 0.308, 0.028, 0.058, black)
    f.at(0, 0.04, 0.311, 0, 1, 0, PI / 2).cyl(0, 0, 0, 0.04, 0.055, black, s.paint, 1, 8)
  }
  k.cyl(0, 0.24, 0, 0.05, 0.21, black, s.metal)
  k.cyl(0, 0.339, 0, 0.034, 0.151, alloy, s.metal)
  k.box(0, 0.387, 0, 0.285, 0.061, 0.298, black)
  k.round(0, 0.419, 0, 0.536, 0.057, 0.492, 0.027, white)
  k.round(0, 0.466, 0.014, 0.525, 0.084, 0.486, 0.04, color, s.fabric)
  const b = k.at(0, 0.456, -0.233, 0, 1, -0.134)
  if (task) {
    // A curved seat shell, with actual daylight through the mesh.
    for (let i = -2; i <= 2; i++) {
      const f = b.at(i * 0.101, 0.338, 0.012 * i * i, i * -0.217)
      f.face(0, 0, 0, 0.106, 0.555, s.perforated)
      for (const j of sides) f.box(0, j * 0.28, 0, 0.11, 0.029, 0.032, white)
    }
    b.rod([0, -0.033, 0.058], [0, 0.297, -0.057], 0.046, white, s.paint, 0.72)
    for (const i of sides) {
      b.rod([0, 0.27, -0.056], [i * 0.214, 0.613, 0.04], 0.034, white, s.paint, 0.53)
      b.rod([i * 0.242, 0.06, 0.062], [i * 0.242, 0.621, 0.063], 0.017, white, s.paint, 0.89)
    }
  } else {
    b.round(0, 0.31, 0, 0.484, 0.371, 0.032, 0.015, 0x908f88, s.fabric)
    for (const i of sides) {
      b.rod([i * 0.23, -0.028, 0.079], [i * 0.25, 0.49, 0.002], 0.032, white, s.paint, 0.72)
      k.rod([i * 0.256, 0.648, -0.257], [i * 0.269, 0.646, 0.118], 0.021, white, s.paint, 1.28)
      k.rod([i * 0.269, 0.646, 0.118], [i * 0.244, 0.442, 0.119], 0.022, white)
    }
    b.round(0, 0.49, 0, 0.55, 0.046, 0.049, 0.022, white)
    b.round(0, 0.17, -0.032, 0.501, 0.033, 0.039, 0.016, white)
  }
}

export function slats(k: Kit, width: number, h: number, spacing = 0.045, wood = 0x96705a) {
  k.box(0, 0, 0, width, h, 0.042, 0x523929, k.surfaces.wood)
  const count = Math.floor(width / spacing)
  for (let j = 0; j < count; j++)
    k.box(((j + 0.5) / count - 0.5) * width, 0, 0.026, (width / count) * 0.67, h, 0.032, wood, k.surfaces.wood)
}
export function print(k: Kit, lunar = false) {
  const s = k.surfaces
  k.box(0, 0, 0, 0.471, 0.639, 0.037, 0x2a2826)
  k.box(0, 0, 0.02, 0.441, 0.61, 0.01, 0xf9f7ec)
  k.face(0, 0.008, 0.026, 0.31, 0.39, lunar ? s.moon : s.landscape)
  k.box(0.297, -0.261, 0, 0.09, 0.046, 0.01, porcelain)
}
export function display(k: Kit, w: number, live = false) {
  const s = k.surfaces,
    h = w * 0.557
  k.round(0, 0, 0, w + 0.077, h + 0.062, 0.086, 0.016, 0x1d1d20)
  k.box(0, 0, 0.044, w, h, 0.012, 0x10171c, s.lacquer)
  if (live) k.face(0, 0, 0.053, w, h, s.headlines, 0xd8ecff)
  else {
    k.round(0, h * 0.5 + 0.071, 0, w * 0.595, 0.141, 0.111, 0.03, 0xc6c5be)
    k.round(0, h * 0.5 + 0.067, 0.058, 0.16, 0.081, 0.031, 0.015, 0x282828)
    k.at(0, h * 0.5 + 0.068, 0.078, 0, 1, PI / 2).cyl(0, 0, 0, 0.027, 0.016, 0x162236, s.lacquer)
  }
}
export function tissues(k: Kit, light = false) {
  k.shadow(0, 0, 0, 0.414, 0.274)
  k.round(0, 0.062, 0, 0.224, 0.126, 0.131, 0.017, light ? 0xe6dacf : 0x563326, k.surfaces.lacquer)
  k.box(0, 0.125, 0, 0.146, 0.002, 0.035, 0x3c2521)
  for (const i of sides)
    k.at(0.015 * i, 0.121, 0, 0.17, 1, 0, i * -0.37).box(0, 0.042, 0, 0.086, 0.099, 0.015, 0xffffff)
}
export function visitorChair(k: Kit, cover: number, leather = false, width = 0.716) {
  const s = k.surfaces,
    frame = leather ? 0x8e512d : 0x533830
  const n = width > 1.1 ? 2 : 1,
    fabric = leather ? s.lacquer : s.fabric
  k.shadow(0, 0, 0, width * 1.7, 1.32)
  for (const i of sides) {
    const f = k.at(i * (width / 2 - 0.029), 0, 0)
    f.box(0, 0.264, 0, 0.056, 0.09, 0.708, frame, s.wood)
    f.rod([0, 0.014, 0.332], [0, 0.665, 0.28], 0.034, frame, s.wood, 1.23, 4)
    f.rod([0, 0.014, -0.33], [0, 0.622, -0.265], 0.033, frame, s.wood, 1.27, 4)
    f.round(0, 0.645, 0, 0.084, 0.056, 0.73, 0.024, frame, s.wood)
    k.box(0, 0.263, i * 0.303, width - 0.062, 0.084, 0.064, frame, s.wood)
  }
  for (let i = 0; i < n; i++) {
    const x = ((i - (n - 1) / 2) * (width - 0.124)) / n
    k.round(x, 0.398, 0.034, (width - 0.125) / n, 0.168, 0.635, 0.058, cover, fabric)
    k.at(x, 0.666, -0.275, 0, 1, -0.115).round(0, 0, 0, (width - 0.121) / n, 0.505, 0.162, 0.071, cover, fabric)
    if (leather)
      for (let j = 0; j < 2; j++) k.ellipsoid(x + (j - 0.5) * 0.355, 0.696, -0.196, 0.011, 0.011, 0.008, 0x654328)
  }
}
export function barrelChair(k: Kit, color: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 1.081, 1.077)
  for (const x of sides)
    for (const z of sides)
      k.rod([x * 0.219, 0.012, z * 0.244], [x * 0.185, 0.358, z * 0.199], 0.022, 0x412d23, s.wood, 1.4)
  k.cyl(0, 0.383, 0, 0.335, 0.14, color, s.fabric, 1.03, 24)
  k.cyl(0, 0.469, 0.02, 0.31, 0.073, color, s.fabric, 0.95, 24)
  for (let i = -8; i <= 8; i++) {
    const b = k.at(0, 0, 0, i * 0.226)
    const h = 0.493 - 0.161 * Math.pow(i / 8, 2)
    b.at(0, 0.339 + h / 2, -0.331, 0, 1, -0.11).round(0, 0, 0, 0.094, h, 0.092, 0.041, color, s.fabric)
  }
}
export function whiteboard(k: Kit) {
  for (const i of sides) {
    const a = k.at(i * 0.608, 0, 0)
    a.box(0, 0.859, 0, 0.032, 1.567, 0.033, ink)
    a.box(0, 0.078, 0, 0.054, 0.043, 0.517, ink)
    for (const j of sides) a.cyl(0, 0.043, j * 0.219, 0.038, 0.075, 0x211e1b)
  }
  k.box(0, 1.346, 0, 1.36, 0.897, 0.05, ink)
  k.box(0, 1.346, 0, 1.335, 0.858, 0.06, 0xf9f8f2)
  k.box(0, 0.914, 0.046, 1.222, 0.031, 0.066, ink)
  for (let i = 0; i < 4; i++)
    k.ellipsoid(
      0.596 - (i % 2) * 0.052,
      1.729 - Math.floor(i / 2) * 0.046,
      0.034,
      0.018,
      0.018,
      0.013,
      [teal, red, 0xdd3c8b, 0xffd54b][i],
    )
  for (let i = 0; i < 2; i++) k.box(0.31 - i * 0.16, 0.947, 0.055, 0.132, 0.02, 0.017, i ? porcelain : teal)
}
export function redBox(k: Kit) {
  k.box(0, 0.32, 0, 0.461, 0.64, 0.183, 0xad2134)
  k.box(0, 0.657, 0, 0.474, 0.038, 0.205, 0xd64948)
  k.box(0, 0.512, 0.095, 0.147, 0.037, 0.012, 0x482e30)
  k.box(0, 0.266, 0.096, 0.181, 0.052, 0.009, 0xf8d7c3)
}
export function downlight(k: Kit, width: number) {
  const s = k.surfaces
  k.box(0, 0, 0, width, 0.042, 0.117, 0x171817)
  const count = Math.floor(width / 0.773)
  for (let i = 0; i < count; i++) {
    const x = width * ((i + 0.5) / count - 0.5)
    k.cyl(x, -0.02, 0, 0.045, 0.031, 0xe2ded9, s.metal)
    k.cyl(x, -0.038, 0, 0.03, 0.007, 0xfff9ec, s.light, 1, 10, 2.95)
  }
}
