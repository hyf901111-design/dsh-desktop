import { PI, sides } from './kit'
import type { Builder } from './hills-kit'

// A sawtooth roof, an open timber yard, and an ochre awning distinguish the
// workshop on the lake path from all residential parcels.
export function workshop(k: Builder) {
  const wood = 0x98542c,
    beam = 0x584135,
    clay = 0xba522d,
    chalk = 0xf2dbb7,
    glass = k.night ? 0xffde95 : 0x5e8192
  const metal = 0x3c4545
  k.shade(0, 0.02, 0, 14, 11.1)
  k.box(0, 0.055, 0.157, 11.021, 0.126, 9.12, 0xd1bc97)
  for (let i = 0; i < 12; i++) k.box(0, 0.119, 3.05 + i * 0.141, 10.77, 0.037, 0.117, i % 4 ? 0xd5ad86 : 0xcc9c6f)
  k.box(0, 0.227, -0.68, 8.92, 0.244, 5.57, beam)
  k.box(0, 1.649, -1.24, 8.58, 2.87, 4.526, clay)
  // Clerestory windows above the lumber racks.
  for (const side of sides) {
    const end = k.at(side * 4.31, 0, -1.226, (side * PI) / 2)
    for (let i = -1; i <= 1; i++) {
      const r = end.at(i * 1.442, 0, 0.033)
      r.box(0, 1.757, 0, 1.328, 2.39, 0.119, beam)
      for (const row of sides)
        for (const col of sides) r.box(col * 0.299, 1.772 + row * 0.557, 0.082, 0.539, 1.049, 0.064, glass, 'light')
    }
    const face = k.at(0, 0, side * 2.298 - 1.24, side === 1 ? 0 : PI)
    face.box(0, 2.12, 0.08, 8.327, 1.943, 0.13, metal)
    for (let i = -4; i <= 4; i++) face.box(i * 0.899, 2.22, 0.17, 0.785, 1.396, 0.097, glass, 'light')
    face.box(0, 2.517, 0.212, 8.283, 0.079, 0.088, metal)
  }
  const canopy = k.at(0, 3.13, -0.919)
  canopy.box(0, 0, 0, 9.32, 0.217, 5.732, metal)
  for (let i = -1; i <= 1; i++) {
    const r = canopy.at(3.079 * i, 0.082, 0, -PI / 2)
    r.shape('shed', 0, 0, 0, 5.65, 1.545, 3.085, clay)
    r.box(0, 0.763, -1.543, 5.72, 1.497, 0.053, beam)
    for (let j = -2; j <= 2; j++) r.box(1.061 * j, 0.779, -1.589, 1.004, 1.24, 0.071, glass, 'light')
    const roof = r.at(0, 0.786, 0, 0, 1, 0.464)
    roof.box(0, 0.016, 0, 5.785, 0.101, 3.495, 0x37736d)
    for (let j = -3; j <= 3; j++) roof.box(j * 0.932, 0.096, 0, 0.06, 0.083, 3.508, 0x184d4c)
    r.box(0, 1.553, -1.57, 5.83, 0.17, 0.12, chalk)
  }
  for (let i = -2; i <= 2; i++) {
    const post = k.at(i * 2.116, 0, 1.756)
    post.box(0, 1.532, 0, 0.163, 3.117, 0.18, beam)
    post.box(0, 0.449, 0, 0.316, 0.601, 0.305, 0x91765a)
  }
  // Material samples, boards and bound bundles, visible on approach.
  for (const side of sides) {
    const rack = k.at(3.018 * side, 0, 1.595)
    for (let j = 0; j < 3; j++) {
      rack.box(0, 0.321 + j * 0.568, 0.146, 2.089, 0.122, 0.802, beam)
      for (let i = -2; i <= 2; i++)
        rack.box(
          i * 0.37,
          0.58 + j * 0.568,
          0.137,
          0.353,
          0.39,
          0.646,
          [0xb26643, 0xc6955e, 0x88432d, 0x788473, 0xe7d8b3][i + 2]!,
        )
    }
    const stack = k.at(side * 3.523, 0.138, 3.337)
    for (let i = 0; i < 5; i++) {
      stack.box(0, 0.105 + i * 0.188, 0, 2.793, 0.171, 1.039, i % 2 ? wood : 0xda9e5b)
      stack.box(0, 0.106 + i * 0.188, 0.531, 2.719, 0.086, 0.039, 0xecba7a)
    }
    for (const sign of sides) stack.box(sign * 0.785, 0.462, 0, 0.093, 0.957, 1.109, metal)
  }
  const sign = k.at(0, 3.268, 1.984)
  // A blade-and-handle hammer in relief, readable against the lit sign.
  const brass = 0xffc561
  const seal = sign.at(0, 0, 0, 0, 1, PI / 2)
  seal.shape('disc', 0, 0, 0, 0.983, 0.154, 0.983, metal)
  seal.shape('disc', 0, 0.097, 0, 0.883, 0.085, 0.883, brass, 'light')
  const hammer = sign.at(0, 0, 0.178, 0, 1, 0, -0.702)
  hammer.box(0, -0.144, 0, 0.207, 0.986, 0.083, beam)
  hammer.box(0, 0.333, 0, 0.937, 0.299, 0.093, beam)
  hammer.box(-0.301, 0.33, 0, 0.263, 0.424, 0.087, beam)
  k.box(0, 0.96, 1.313, 2.691, 1.877, 0.167, beam)
  for (const s of sides) {
    k.box(0.639 * s, 0.969, 1.477, 1.172, 1.631, 0.136, wood)
    k.box(0.65 * s, 1.255, 1.586, 0.989, 0.914, 0.048, glass, 'light')
  }
  const fabric = k.at(0, 2.488, 2.353, 0, 1, 0.234)
  for (let i = -6; i <= 6; i++) {
    const color = i % 2 ? chalk : 0xf3a535
    fabric.box(0.652 * i, 0, 0, 0.652, 0.113, 1.747, color)
    fabric.box(0.652 * i, -0.099, 0.826, 0.651, 0.236, 0.093, color)
  }
  k.light(0, 0.163, 3.69, 9.142, 4.887, 0xffcf86)
}
