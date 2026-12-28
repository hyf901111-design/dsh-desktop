import * as T from 'three'

// The little raised figure and its projecting, fluted bowl share a stone
// footing. Keep the principal elevation free-standing in the town square.
export const baseY = 2.634,
  baseZ = -0.991
export const pool = { x: 1.779, z: 0.895, depth: 1.28, y: 1.04 }

export function carvePedestal(add: (geometry: T.BufferGeometry, tint: number) => void) {
  const stone = 0xb3b0ab,
    face = 0xcac7bd,
    trim = 0x918f8a,
    inset = 0x717271
  function turn(profile: number[][], z: number, depth: number, shade: number, flutes = 0) {
    const mesh = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      flutes ? 192 : 96,
    )
    if (flutes) {
      const p = mesh.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i)
        const angle = Math.atan2(z, x)
        const gain = 1 + flutes * (0.66 * Math.cos(12 * angle) + 0.34 * Math.cos(36 * angle))
        p.setXYZ(i, x * gain, p.getY(i), z * gain)
      }
      mesh.computeVertexNormals()
    }
    add(mesh.scale(1, 1, depth).translate(0, 0, z), shade)
  }
  // Bell-shaped foot, carved ribs, a narrow reveal and a rolled lip.
  turn(
    [
      [1.914, 0.265],
      [1.914, 0.297],
      [1.869, 0.311],
      [0, 0.311],
    ],
    pool.z,
    0.776,
    trim,
  )
  turn(
    [
      [1.74, 0.307],
      [1.739, 0.349],
      [1.63, 0.396],
      [0, 0.396],
    ],
    pool.z,
    0.76,
    stone,
  )
  turn(
    [
      [1.43, 0.37],
      [1.43, 0.44],
      [1.366, 0.47],
      [1.417, 0.51],
      [1.53, 0.559],
      [1.644, 0.661],
      [1.697, 0.784],
      [1.714, 0.929],
      [0, 0.929],
    ],
    pool.z,
    0.742,
    trim,
    0.038,
  )
  turn(
    [
      [1.782, 0.881],
      [1.806, 0.924],
      [1.804, 0.962],
      [1.755, 0.974],
    ],
    pool.z,
    0.74,
    inset,
  )
  turn(
    [
      [1.78, 0.96],
      [1.908, 1.002],
      [1.923, 1.065],
      [1.898, 1.116],
      [1.831, 1.147],
      [1.779, 1.141],
      [1.726, 1.091],
      [1.716, 1.008],
    ],
    pool.z,
    0.738,
    face,
    0.011,
  )
  // The scroll console rises behind the basin, with an inset oval cartouche.
  turn(
    [
      [1.38, 0.265],
      [1.38, 0.32],
      [1.33, 0.38],
      [0, 0.38],
    ],
    baseZ,
    0.67,
    trim,
  )
  turn(
    [
      [1.28, 0.359],
      [1.277, 0.436],
      [1.23, 0.503],
      [0, 0.503],
    ],
    baseZ,
    0.674,
    face,
  )
  turn(
    [
      [1.201, 0.5],
      [1.101, 0.579],
      [0.9, 0.737],
      [0.822, 0.936],
      [0.767, 1.19],
      [0.75, 1.41],
      [0.785, 1.777],
      [0.827, 2.12],
      [0.827, 2.365],
      [0, 2.365],
    ],
    baseZ,
    0.641,
    stone,
  )
  turn(
    [
      [0.86, 2.327],
      [0.944, 2.392],
      [1.049, 2.434],
      [1.114, 2.504],
      [0, 2.504],
    ],
    baseZ,
    0.694,
    trim,
  )
  turn(
    [
      [1.109, 2.48],
      [1.168, 2.525],
      [1.168, 2.6],
      [1.135, baseY],
      [0, baseY],
    ],
    baseZ,
    0.704,
    face,
  )
  const front = baseZ + 0.53
  function curl(pts: number[][], diameter: number, tint: number) {
    const curve = new T.CatmullRomCurve3(pts.map(([x, y, z]) => new T.Vector3(x, y, front + z)))
    add(new T.TubeGeometry(curve, 48, diameter, 9, false), tint)
  }
  function relief(radius: number, tube: number, z: number, tint: number) {
    add(new T.TorusGeometry(radius, tube, 12, 64).scale(1, 1.05, 1).translate(0, 1.92, front + z), tint)
  }
  add(new T.SphereGeometry(1, 48, 30).scale(0.788, 0.682, 0.21).translate(0, 1.92, front - 0.072), stone)
  relief(0.595, 0.072, -0.013, face)
  relief(0.407, 0.048, 0.121, trim)
  relief(0.37, 0.021, 0.168, face)
  add(new T.SphereGeometry(1, 40, 26).scale(0.366, 0.39, 0.107).translate(0, 1.92, front + 0.059), stone)
  for (const side of [-1, 1]) {
    // Short spiral returns at the sides and a second little volute at the foot.
    const mirror = (points: number[][]) => points.map(([x, y, z]) => [x * side, y, z])
    add(new T.SphereGeometry(1, 32, 24).scale(0.259, 0.585, 0.255).translate(0.611 * side, 1.88, baseZ + 0.239), stone)
    const stem = mirror([
      [0.69, 2.294, -0.062],
      [0.81, 2.108, -0.111],
      [0.784, 1.793, -0.129],
      [0.678, 1.509, -0.129],
      [0.624, 1.083, -0.076],
      [0.712, 0.761, -0.005],
      [0.95, 0.564, 0.013],
    ])
    curl(stem, 0.073, trim)
    curl(
      stem.map(([x, y, z]) => [x * 0.923, y, z + 0.036]),
      0.039,
      face,
    )
    curl(
      mirror([
        [0.49, 2.375, 0.01],
        [0.727, 2.306, 0.012],
        [0.879, 2.043, -0.032],
        [0.891, 1.887, -0.048],
        [0.813, 1.783, -0.041],
        [0.697, 1.858, 0.02],
        [0.714, 1.937, 0.023],
        [0.766, 1.948, 0.02],
      ]),
      0.065,
      face,
    )
    curl(
      mirror([
        [0.13, 1.3, 0.024],
        [0.428, 1.429, 0.032],
        [0.584, 1.717, 0.063],
        [0.791, 1.717, -0.026],
        [0.88, 1.521, -0.069],
        [0.8, 1.435, -0.082],
        [0.746, 1.496, -0.076],
      ]),
      0.04,
      face,
    )
    for (let i = 0; i < 6; i++) {
      const a = 0.167 + i * 0.204
      curl(
        mirror([
          [0.481 * Math.sin(a), 1.92 + 0.485 * Math.cos(a), 0.08],
          [0.562 * Math.sin(a), 1.92 + 0.576 * Math.cos(a), 0.057],
        ]),
        0.017,
        face,
      )
    }
  }
}
