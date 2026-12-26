import { Kit, PI, random, sides, TAU } from './kit'
import { ivory, gold, trim, ink, ruby, scarlet, timber, type TheaterArt } from './theater-art'
import { beverage, popcorn } from './theater-hall'
import { booth } from './theater-plan'

export const lens = { x: 6.674, y: booth.y + 2.185, z: 7.072 }
const steel = 0x6e7485,
  shell = 0x363b4f
function reel(k: Kit, r: number) {
  const s = k.surfaces
  const a = k.at(0, 0, 0, 0, r, PI / 2)
  a.cyl(0, 0, 0, 0.906, 0.237, 0x262133)
  for (const sign of sides) {
    a.cyl(0, 0.148 * sign, 0, 1, 0.067, 0xccaa72, s.metal, 1, 24)
    a.cyl(0, 0.207 * sign, 0, 0.229, 0.082, steel, s.metal)
    for (let i = 0; i < 6; i++) {
      const t = (i * TAU) / 6
      a.cyl(0.591 * Math.sin(t), sign * 0.186, 0.591 * Math.cos(t), 0.237, 0.015, ink, s.paint)
    }
  }
}

export function projectionRoom(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  const a = k.at(booth.x, booth.y, booth.z)
  a.box(0, -booth.y / 2, 0, booth.width, booth.y, booth.depth, 0x452632, s.wood)
  a.box(0, -0.08, 0, booth.width, 0.167, booth.depth, 0x745055, s.carpet)
  a.box(0, -0.154, 2.81, booth.width, 0.053, 0.09, gold, s.metal)
  // An illuminated fascia remains readable when the near wall is cut away.
  for (let i = 0; i < 26; i++) a.box((i - 12.5) * 0.179, -1.091, 2.829, 0.073, 1.799, 0.073, timber, s.wood)
  const sign = a.at(0, -0.672, 2.895, 0, 1, -0.42)
  sign.box(0, 0, 0, 3.597, 1.165, 0.198, gold, s.metal)
  sign.box(0, 0, 0.115, 3.508, 1.048, 0.079, ink)
  sign.face(0, 0, 0.162, 2.96, 0.774, art.booth, 0xffffff, 1.55)
  for (const y of [-0.48, 0.48])
    for (let i = -8; i <= 8; i++) sign.box(i * 0.201, y, 0.168, 0.049, 0.04, 0.032, ivory, s.light, 1.77)
  a.box(0, 1.504, -2.717, 4.787, 3.03, 0.192, timber, s.wood)
  a.box(0, 2.962, -2.59, 4.804, 0.079, 0.13, ivory, s.light)
  // A slot window to the projection room.
  a.box(-2.289, 1.046, 0, 0.18, 2.134, 5.627, 0x522734, s.fabric)
  a.box(-2.281, 2.137, 0, 0.21, 0.076, 5.648, gold, s.metal)
  for (const z of [-2.56, -0.26, 2.56]) a.box(-2.29, 2.535, z, 0.153, 1.035, 0.103, ink)
  a.box(-2.29, 3.05, 0, 0.162, 0.092, 5.638, gold)
  a.box(-2.271, 2.567, 0, 0.056, 0.887, 5.538, 0x8eadc9, s.glass)
  // Sound rack with individual modules, patch cords and LEDs.
  for (let i = 0; i < 2; i++) {
    const rack = a.at(1.006 + i * 0.78, 0, -2.082)
    rack.box(0, 1.141, 0, 0.754, 2.27, 0.817, ink)
    for (let j = 0; j < 11; j++) {
      const unit = rack.at(0, 0.156 + j * 0.194, 0.42)
      unit.box(0, 0, 0, 0.689, 0.174, 0.066, j % 3 === 0 ? steel : shell)
      for (let m = 0; m < 5; m++)
        unit.box(-0.261 + m * 0.053, 0, 0.039, 0.024, 0.061, 0.018, m === i ? 0xe5b84d : 0x62cfb8, s.light)
      for (let m = 0; m < 3; m++) unit.box(0.075 + m * 0.074, 0, 0.043, 0.043, 0.061, 0.042, ink)
    }
  }
  a.box(-0.89, 1.91, -2.5, 2.465, 1.291, 0.107, ink)
  a.face(-0.89, 1.91, -2.435, 2.333, 1.194, art.console)
  // A twin-spool projector, condenser and adjustable lens.
  const projector = k.at(lens.x, lens.y, lens.z, -2.577)
  const body = projector.at(0, 0, -1.005)
  body.box(0, -1.516, 0, 0.904, 1.279, 0.982, ink)
  body.box(0, -0.635, 0, 0.846, 0.63, 0.857, steel, s.metal)
  body.round(0, 0, 0, 0.843, 0.749, 1.289, 0.047, shell)
  for (const side of sides) {
    body.box(0.403 * side, 0, 0, 0.074, 0.582, 1.117, ink)
    for (let j = 0; j < 9; j++)
      body.box(0.446 * side, 0.048, 0.263 - j * 0.086, 0.026, 0.316, 0.036, steel, s.metal)
    const spool = body.at(0, 0.828, 0.545 * side, PI / 2)
    spool.box(0, -0.292, 0, 0.108, 0.577, 0.113, steel, s.metal)
    reel(spool, 0.491)
  }
  const lensKit = projector.at(0, 0, 0, 0, 1, PI / 2)
  lensKit.cyl(0, -0.212, 0, 0.248, 0.404, ink)
  lensKit.cyl(0, 0, 0, 0.247, 0.056, gold, s.metal)
  lensKit.cyl(0, 0.033, 0, 0.183, 0.041, 0x9aceff, s.light, 2.18)
  projector.face(0, 0, 0.089, 1.03, 1.03, s.halo, 0xc6eaff)
  // Preview monitor, keyboard and a film-can library.
  const desk = a.at(-0.321, 0, 0.637, 0.311)
  desk.box(0, 0.837, 0, 2.673, 0.129, 0.961, timber, s.wood)
  for (const x of [-1.213, 1.218]) desk.box(x, 0.418, 0, 0.123, 0.828, 0.911, ink)
  desk.box(0.379, 1.147, -0.249, 0.141, 0.526, 0.141, ink)
  desk.box(0.379, 1.529, -0.236, 1.411, 0.882, 0.124, ink)
  desk.face(0.379, 1.528, -0.16, 1.316, 0.801, art.console)
  desk.box(0.38, 0.938, 0.207, 1.027, 0.067, 0.286, 0x55515a)
  for (let i = 0; i < 11; i++)
    for (let j = 0; j < 3; j++) desk.box(-0.066 + i * 0.089, 0.975, 0.131 + j * 0.079, 0.068, 0.017, 0.056, ink)
  for (let i = 0; i < 4; i++)
    desk.cyl(-0.801, 0.962 + 0.087 * i, -0.02, 0.343, 0.085, i % 2 ? steel : trim, s.metal, 1, 18)
  const seat = a.at(0.328, 0, 1.91)
  seat.cyl(0, 0.294, 0, 0.09, 0.524, steel, s.metal)
  seat.cyl(0, 0.075, 0, 0.343, 0.095, ink)
  seat.round(0, 0.563, 0, 0.689, 0.159, 0.665, 0.076, 0x4a3944)
  seat.round(0, 0.914, 0.285, 0.689, 0.684, 0.172, 0.072, 0x4a3944)
  for (let i = 0; i < 3; i++) reel(a.at(1.855, 0.479 + i * 0.096, 1.386, 0, 1, PI / 2), 0.441)
}

export function foyer(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  const a = k.at(8.214, 0, -1.268)
  const r = random(414)
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 14; j++) {
      const t = a.at(-1.918 + i * 0.953, 0.015, -6.54 + j * 0.999)
      t.box(0, 0, 0, 0.947, 0.03, 0.991, (j + i) % 2 ? 0xb29478 : 0xab886e, s.tile)
      t.box(0.419, 0.018, 0.439, 0.092, 0.009, 0.092, ink)
    }
  a.box(-0.042, 2.289, -6.783, 4.892, 4.521, 0.324, timber, s.wood)
  a.box(-0.042, 4.52, -6.74, 4.91, 0.137, 0.513, trim, s.metal)
  a.box(0.044, 3.646, -6.516, 4.411, 1.056, 0.23, ink)
  a.face(0.044, 3.646, -6.366, 4.222, 0.81, art.house, 0xffffff, 1.3)
  for (let i = 0; i < 3; i++) {
    const d = a.at(-1.426 + i * 1.421, 1.773, -6.508)
    d.box(0, 0, 0, 1.321, 1.951, 0.154, gold, s.metal)
    d.face(0, 0, 0.089, 1.24, 1.86, art.posters[i]!)
    d.box(0, 1.049, 0.286, 0.646, 0.118, 0.269, ink)
    d.box(0, 0.988, 0.28, 0.594, 0.037, 0.183, ivory, s.light, 2.1)
  }
  const bar = a.at(0, 0, -3.619)
  bar.round(0, 0.597, 0, 3.753, 1.152, 1.126, 0.091, ruby, s.wood)
  bar.box(0, 0.953, 0.562, 3.646, 0.058, 0.03, ivory, s.light)
  for (let j = 0; j < 22; j++) bar.box((j - 10.5) * 0.162, 0.523, 0.564, 0.074, 0.619, 0.043, scarlet)
  bar.slab(0, 1.16, 0, 3.91, 0.162, 1.24, 0.089, 0xf5dca3, s.stone)
  // Kettle popcorn machine and soda dispensers.
  const machine = bar.at(-0.924, 1.243, -0.048)
  machine.box(0, 0.738, 0, 1.358, 1.297, 0.909, 0xf1c8a7, s.glass)
  for (const x of sides)
    for (const z of sides) machine.box(x * 0.659, 0.675, z * 0.436, 0.068, 1.349, 0.068, scarlet)
  machine.box(0, 0.114, 0, 1.373, 0.228, 0.957, scarlet)
  machine.box(0, 1.439, 0, 1.563, 0.452, 1.066, scarlet)
  machine.face(0, 1.439, 0.541, 1.44, 0.295, art.snacks, 0xffffff, 1.545)
  machine.cyl(0, 0.967, 0, 0.341, 0.339, 0xd28b47, s.metal, 1.16)
  machine.cyl(0, 1.153, 0, 0.386, 0.067, gold, s.metal)
  for (let j = 0; j < 105; j++)
    machine.box(
      r() * 1.19 - 0.58,
      r() * 0.218 + 0.246,
      r() * 0.756 - 0.378,
      0.091,
      0.089,
      0.094,
      r() > 0.37 ? 0xffe4aa : 0xeb9e3a,
    )
  for (let j = 0; j < 4; j++) popcorn(bar.at(-1.431 + 0.33 * j, 1.241, 0.478, 0, 0.926), true)
  for (let j = 0; j < 3; j++) {
    const d = bar.at(0.101 + j * 0.417, 1.238, -0.13)
    d.box(0, 0.742, 0, 0.37, 0.576, 0.526, [0xa22638, 0xf7a231, 0x3a453f][j]!)
    d.box(0, 0.256, -0.114, 0.34, 0.521, 0.282, ink)
    d.box(0, 0.454, 0.166, 0.096, 0.185, 0.103, steel)
    beverage(d.at(0, 0.032, 0.163))
  }
  for (const x of sides) {
    const b = a.at(x * 1.622, 0, 0.318)
    for (let j = 0; j < 3; j++) {
      const post = b.at(0, 0, 1.457 * j)
      post.cyl(0, 0.094, 0, 0.213, 0.098, trim, s.metal)
      post.cyl(0, 0.545, 0, 0.041, 0.913, gold, s.metal)
      post.ellipsoid(0, 1.03, 0, 0.109, 0.109, 0.109, gold, s.metal)
      if (j < 2)
        for (let i = 0; i < 8; i++)
          post.rod(
            [0, 0.96 - 0.222 * Math.sin((i * PI) / 8), (1.457 * i) / 8],
            [0, 0.96 - 0.222 * Math.sin(((i + 1) * PI) / 8), (1.457 * (i + 1)) / 8],
            0.047,
            scarlet,
            s.fabric,
          )
    }
  }
  a.box(0, 0.052, 1.761, 2.912, 0.076, 5.066, ruby, s.fabric)
  for (const x of sides) a.box(x * 1.341, 0.094, 1.761, 0.044, 0.014, 5.05, gold)
  for (let i = 0; i < 12; i++) {
    const h = ((i + 1) * booth.y) / 12
    const z = booth.z - booth.depth * 0.5 - (11.5 - i) * 0.286
    k.box(booth.x, h / 2, z, 4.731, h, 0.286, 0x5a2637, s.fabric)
    k.box(booth.x, h - 0.037, z - 0.144, 4.755, 0.035, 0.037, gold)
    for (const side of sides)
      k.box(booth.x + side * 1.881, h + 0.006, z - 0.114, 0.49, 0.023, 0.043, ivory, s.light)
  }
}
