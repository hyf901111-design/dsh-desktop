import { PI, sides } from './kit'
import type { Builder } from './hills-kit'

// The town facade lifts off on hover. Past the bridge the camera can see
// behind it, so the same gable, skylight, arcade and terrace need real depth.
export function roadsideDiner(ground: Builder) {
  const brick = 0xb72326,
    trim = 0xe7442f,
    timber = 0x985431
  const glass = ground.night ? 0xffd689 : 0x527183
  const gold = ground.night ? 0xffda47 : 0xffb91b
  ground.box(0, -0.21, 0, 21.8, 1.22, 21.76, 0xb7a993)
  const k = ground.at(0, 0.4, -2.28)
  k.box(0, 1.73, 0, 21.43, 3.46, 16.85, timber)
  k.box(0, 3.7, 0, 22.92, 0.75, 18.55, brick)
  k.shape('gable', 0, 4.04, 0, 22.9, 2.49, 18.55, brick)
  for (const side of sides) {
    const slope = k.at(0, 5.32, 4.64 * side, 0, 1, 0.262 * side)
    slope.box(0, 0, 0, 23.03, 0.18, 9.64, 0xb83228)
    for (let i = -3; i <= 3; i++) slope.box(0, 0.105, i * 1.27, 22.8, 0.065, 0.08, 0xe45137)
    slope.box(0, -0.12, 4.76 * side, 23, 0.26, 0.14, gold, 'light')
    if (side > 0) {
      slope.box(3.52, 0.21, 0, 4.4, 0.18, 4.32, 0x884433)
      for (let x = -1; x <= 1; x++)
        for (const z of sides) slope.box(3.52 + x * 1.375, 0.329, z * 1.035, 1.23, 0.09, 1.85, glass, 'light')
    } else {
      for (const x of [-4, 1]) {
        slope.box(x, 0.32, 0, 2.24, 0.5, 2.61, 0x87797a)
        slope.post(x, 0.82, 0, 0.6, 0.66, 0x776f69)
      }
    }
    for (const end of [true, false]) {
      const wall = end ? k.at(10.76 * side, 0, 0, (side * PI) / 2) : k.at(0, 0, 8.46 * side, side > 0 ? 0 : PI)
      const count = end ? 8 : 10
      for (let i = 0; i < count; i++) {
        const u = (i - (count - 1) / 2) * 2.058
        wall.box(u, 1.59, 0.011, 1.88, 2.61, 0.13, glass, 'light')
        wall.box(u, 2.21, 0.08, 1.94, 0.082, 0.081, 0x59372b)
        wall.box(u, 0.46, 0.11, 1.93, 0.52, 0.14, 0x78432d)
      }
      wall.box(0, 2.97, 0.45, 2.081 * count, 0.21, 1.4, trim)
      wall.box(0, 2.83, 1.02, 2.08 * count, 0.082, 0.11, gold, 'light')
      wall.light(0, 0.031, 1.4, 2.16 * count, 5.3)
    }
  }
  for (const x of [-6.5, 4.99]) {
    k.post(x, 1.25, 10.64, 0.066, 2.5, 0x49433e)
    k.post(x, 0.97, 10.64, 0.91, 0.09, 0xbc814e)
    k.shape('pine', x, 2.74, 10.64, 1.77, 0.87, 1.77, x < 0 ? trim : 0xf9971f)
  }
  const sign = k.at(11.57, 4.31, 1.76, PI / 2)
  // Paired golden arches on the red end wall.
  for (const side of sides) {
    for (let i = 0; i < 14; i++) {
      const t = ((i + 0.5) * PI) / 14
      const dx = -0.82 * Math.sin(t),
        dy = 2.01 * Math.cos(t)
      sign
        .at(side * 0.82 + 0.82 * Math.cos(t), 2.01 * Math.sin(t) - 0.5, 0, 0, 1, 0, Math.atan2(dy, dx))
        .box(0, 0, 0, (Math.hypot(dx, dy) * PI) / 14 + 0.13, 0.36, 0.19, gold, 'light')
    }
  }
}
