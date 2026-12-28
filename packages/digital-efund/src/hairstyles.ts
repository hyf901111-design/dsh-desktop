import { Color } from 'three'
import { sides, TAU, type Kit } from './kit'
import type { Look } from './identity'

type Tuft = (
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  roll: number,
  tint?: number,
  yaw?: number,
  detail?: boolean,
) => void
type Section = [number, number, number, number, number]
type Lock = (k: Kit, path: Section[], color: number) => void

// Parts are built in the same space as the face, with +Z looking forward.
// Lock cross sections follow the hair from the roots to the visible tips.
export function modernHair(k: Kit, a: Look, tuft: Tuft, lock: Lock) {
  const cut = a.haircut
  const strand = (rows: Section[], gain = 1, side = 1) =>
    lock(
      k,
      rows.map(([x, y, z, w, d]) => [x * side, y, z, w, d]),
      new Color(a.hair).multiplyScalar(gain).getHex(),
    )
  const close = cut === 8 || cut === 9 || cut === 16
  tuft(0, 0.161, -0.036, close ? 0.274 : 0.298, close ? 0.169 : 0.201, 0.278, 0, 1, 0, true)
  tuft(0, 0.048, -0.123, 0.268, 0.23, 0.184, 0, 0.79, 0, true)
  for (const s of sides) {
    tuft(0.228 * s, 0.12, -0.018, close ? 0.048 : 0.075, 0.137, 0.18, s * 0.19, 0.87, 0, true)
    tuft(0.237 * s, 0.063, 0.091, 0.033, 0.089, 0.071, s * 0.12, 0.84)
  }

  if (cut === 8) {
    // A short, continuous hairline with closely cropped temples.
    tuft(0, 0.203, 0.063, 0.252, 0.108, 0.206, 0, 1.08, 0, true)
    for (const s of sides) tuft(0.184 * s, 0.176, 0.121, 0.073, 0.068, 0.087, -0.48 * s, 1, s * 0.32, true)
    return
  }
  if (cut === 9) {
    // Brush the crown up and back. The forehead stays open.
    for (let j = -2; j <= 2; j++) {
      const h = 0.304 - j * j * 0.021
      tuft(j * 0.088, h, 0.046, 0.101, 0.125, 0.216, -0.32, 1 + j * 0.09, -0.16, true)
      strand(
        [
          [j * 0.079, h - 0.101, 0.202 - j * j * 0.009, 0.004, 0.005],
          [j * 0.089, h - 0.012, 0.219 - j * j * 0.015, 0.059, 0.057],
          [j * 0.091 + 0.031, h + 0.08, 0.144, 0.068, 0.072],
          [j * 0.077 + 0.065, h + 0.119, 0.036, 0.008, 0.013],
        ],
        1.29 + 0.082 * j,
      )
    }
    return
  }
  if (cut === 10) {
    // Layered fringe with uneven tips across the forehead.
    for (let j = -3; j <= 3; j++) {
      const x = j * 0.067,
        z = 0.259 - j * j * 0.01
      const sweep = j < 1 ? -0.056 : 0.049
      strand(
        [
          [x * 0.59, 0.35, 0.025, 0.015, 0.018],
          [x * 0.84, 0.287 - j * j * 0.006, z - 0.086, 0.084, 0.089],
          [x, 0.206 - j * j * 0.005, z - 0.009, 0.064, 0.058],
          [x + sweep * 0.48, j % 2 === 0 ? 0.158 : 0.129, z + 0.004, 0.035, 0.032],
          [x + sweep, 0.094 + Math.cos(j * 3) * 0.027, z + 0.008, 0.002, 0.003],
        ],
        1.14 + Math.sin(j * 2) * 0.24,
      )
    }
    for (const s of sides) tuft(s * 0.2, 0.211, -0.011, 0.093, 0.115, 0.141, -0.52 * s, 1.09, 0.28 * s, true)
    return
  }
  if (cut === 11) {
    // Three progressively smaller rings of curls, also visible from behind.
    for (const [count, radius, height] of [
      [13, 0.248, 0.18],
      [10, 0.193, 0.285],
      [6, 0.102, 0.343],
    ]) {
      for (let j = 0; j < count; j++) {
        const angle = (TAU * j) / count + height * 4
        const size = 0.087 + 0.012 * Math.sin(j * 5)
        tuft(
          radius * Math.sin(angle),
          height + 0.018 * Math.cos(j * 4),
          radius * Math.cos(angle) - 0.019,
          size,
          size * 1.07,
          size * 1.12,
          angle,
          1 + 0.24 * Math.cos(j * 1.7),
          angle,
          true,
        )
      }
    }
    return
  }
  if (cut === 16) {
    // Long, asymmetric front swept over a clipped left temple.
    tuft(0.047, 0.232, 0.13, 0.237, 0.122, 0.155, -0.32, 1.18, 0, true)
    for (let j = 0; j < 3; j++) {
      strand(
        [
          [-0.162, 0.217 + j * 0.021, 0.133, 0.018, 0.026],
          [-0.092, 0.244 + j * 0.029, 0.225, 0.066, 0.077],
          [0.054, 0.186 + j * 0.044, 0.23, 0.06, 0.067],
          [0.185 + j * 0.019, 0.117 + j * 0.034, 0.182, 0.044, 0.046],
          [0.21 + j * 0.032, 0.015 + j * 0.046, 0.152 - j * 0.024, 0.002, 0.004],
        ],
        1.06 + 0.19 * j,
      )
    }
    return
  }
  if (cut === 19) {
    for (let j = -3; j <= 3; j++) {
      const x = j * 0.067,
        h = 0.281 - j * j * 0.009
      strand(
        [
          [x * 0.82, h - 0.083, 0.16, 0.066, 0.085],
          [x, h, 0.153 - j * j * 0.009, 0.087, 0.101],
          [x * 1.3 + 0.035, h + 0.081, 0.073, 0.052, 0.072],
          [x * 1.38 + 0.061, h + 0.123 + (j % 2 ? 0 : 0.041), 0.012, 0.002, 0.004],
        ],
        1.16 + 0.21 * Math.cos(3 * j),
      )
    }
    return
  }

  const parted = () => {
    for (const s of sides) {
      tuft(s * 0.134, 0.234, 0.141, 0.171, 0.11, 0.137, -0.57 * s, 1.1, 0.04 * s, true)
      strand(
        [
          [0.006, 0.303, 0.114, 0.014, 0.021],
          [0.078, 0.245, 0.217, 0.055, 0.058],
          [0.192, 0.165, 0.19, 0.051, 0.056],
          [0.236, 0.046, 0.142, 0.028, 0.037],
          [0.213, -0.035, 0.151, 0.003, 0.006],
        ],
        s === 1 ? 1.27 : 1.39,
        s,
      )
    }
  }
  if (cut === 12 || cut === 13 || cut === 17) {
    // A curtain at the nape. The bob ends at the jaw, the waves at the collar.
    const bob = cut === 12
    for (let j = -4; j <= 4; j++) {
      const angle = j * 0.405,
        x = 0.247 * Math.sin(angle),
        z = -0.232 * Math.cos(angle)
      const length = bob ? -0.183 : -0.33 - 0.034 * Math.cos(j * 2)
      strand(
        [
          [x * 0.75, 0.258, z * 0.76, 0.052, 0.067],
          [x, 0.136, z, 0.086, 0.102],
          [x * 1.06, -0.049, z, 0.083, 0.11],
          [x, length + 0.034, z, 0.069, 0.084],
          [x * 0.924, length, z + 0.007, 0.044, 0.019],
        ],
        0.93 + 0.11 * Math.cos(j * 2),
      )
    }
  }
  if (cut === 12) {
    // Flat fringe and jaw-length side panels.
    for (let j = -3; j <= 3; j++) {
      const x = 0.061 * j,
        z = 0.269 - j * j * 0.0077
      strand(
        [
          [0.56 * x, 0.348, 0.034, 0.026, 0.035],
          [0.89 * x, 0.258, z - 0.066, 0.067, 0.088],
          [x, 0.162, z - 0.009, 0.044, 0.037],
          [x, 0.136 + 0.005 * Math.cos(j * 3), z, 0.033, 0.019],
        ],
        1.13 + 0.12 * Math.sin(j),
      )
    }
    for (const s of sides) {
      strand(
        [
          [0.167, 0.261, 0.103, 0.055, 0.09],
          [0.245, 0.126, 0.12, 0.071, 0.104],
          [0.259, -0.048, 0.124, 0.062, 0.087],
          [0.224, -0.166, 0.126, 0.042, 0.048],
          [0.171, -0.19, 0.123, 0.003, 0.012],
        ],
        1.12,
        s,
      )
    }
    return
  }

  parted()
  if (cut === 13) {
    for (const s of sides) {
      strand(
        [
          [0.209, 0.214, 0.102, 0.051, 0.074],
          [0.279, 0.068, 0.091, 0.073, 0.103],
          [0.251, -0.042, 0.13, 0.072, 0.087],
          [0.309, -0.159, 0.107, 0.076, 0.094],
          [0.269, -0.26, 0.109, 0.053, 0.063],
          [0.237, -0.279, 0.127, 0.026, 0.04],
          [0.248, -0.316, 0.165, 0.004, 0.005],
        ],
        1.24,
        s,
      )
      tuft(0.261 * s, -0.198, -0.019, 0.094, 0.133, 0.1, -0.36 * s, 1.04, 0, true)
    }
  } else if (cut === 14 || cut === 17) {
    const bun = (x: number, y: number, z: number) => {
      tuft(x, y, z, 0.127, 0.126, 0.137, 0, 0.92, 0, true)
      for (let j = -1; j <= 1; j++)
        tuft(x + 0.038 * j, y + 0.009, z, 0.069, 0.123, 0.143, -0.52, 1 + j * 0.14, 0.11 * j, true)
      k.ellipsoid(x, y - 0.085, z + 0.037, 0.116, 0.029, 0.101, a.tie, undefined, true)
    }
    if (cut === 14) for (const s of sides) bun(s * 0.247, 0.303, -0.046)
    else bun(0, 0.372, -0.128)
  } else if (cut === 15) {
    for (const s of sides) {
      for (let j = 0; j < 7; j++) {
        const radius = 0.073 - 0.0045 * j,
          sign = j % 2 ? 1 : -1
        tuft(
          s * (0.268 + sign * 0.017 + j * 0.006),
          0.038 - 0.059 * j,
          0.038 + 0.012 * j,
          radius,
          radius * 1.39,
          radius * 1.22,
          s * sign * 0.54,
          sign > 0 ? 1.27 : 0.89,
          0,
          true,
        )
      }
      k.ellipsoid(s * 0.304, -0.31, 0.111, 0.055, 0.025, 0.047, a.tie)
      tuft(s * 0.309, -0.36, 0.11, 0.047, 0.059, 0.039, s * 0.25)
    }
  } else if (cut === 18) {
    // A high side ponytail tied just above the ear.
    k.ellipsoid(0.259, 0.221, 0.018, 0.079, 0.081, 0.087, a.tie, undefined, true)
    for (let j = -1; j <= 1; j++) {
      const offset = j * 0.039
      strand(
        [
          [0.25, 0.223, 0, 0.027, 0.051],
          [0.311, 0.254 + offset * 0.47, -0.01, 0.066, 0.076],
          [0.362, 0.231 + offset * 0.51, -0.021, 0.075, 0.086],
          [0.39 + offset * 0.54, 0.162, -0.009, 0.072, 0.103],
          [0.378 + offset, 0.083, 0.006, 0.067, 0.091],
          [0.353 + offset, 0.016, 0.015, 0.061, 0.084],
          [0.341 + offset, -0.103, 0.053, 0.049, 0.062],
          [0.362, -0.175 + offset, 0.06, 0.031, 0.042],
          [0.417 + offset, -0.204, 0.067, 0.003, 0.005],
        ],
        1 + j * 0.21,
      )
    }
  }
}
