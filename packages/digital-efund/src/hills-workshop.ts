import { PI, sides } from './kit'
import type { Builder } from './hills-kit'

// A public building has no resident address. Reserve a separate cutaway
// layer, so lifting the roof cannot hide a neighbour's house or garden.
export const marketLayer = -1
export const hallWidth = 16,
  hallDepth = 10.8
const { sin, cos, hypot, atan2 } = Math
const iron = 0x254241,
  copper = 0x397568,
  lip = 0x82a998,
  stone = 0xeddab5,
  brick = 0xaa5538
const light = 0xffdf9d,
  cream = 0xffedc4

function arcade(k: Builder, w: number, count: number) {
  const step = w / count
  const glass = k.night ? 0xffcf85 : 0x557780
  k.box(0, 1.768, 0, w, 3.333, 0.14, brick)
  k.box(0, 0.442, 0.046, w, 0.533, 0.19, stone)
  for (let i = 0; i < count; i++) {
    const bay = k.at((i - (count - 1) / 2) * step, 0, 0.102)
    bay.box(0, 1.905, 0, step - 0.224, 2.609, 0.145, iron)
    for (const s of sides) {
      bay.box(s * (step - 0.361) * 0.25, 1.923, 0.073, (step - 0.505) / 2, 2.37, 0.018, glass, 'light')
      bay.box((s * step) / 2, 1.97, 0.073, 0.151, 2.76, 0.25, stone)
    }
    bay.box(0, 2.511, 0.093, step - 0.283, 0.091, 0.079, iron)
    bay.box(0, 0.688, 0.141, step - 0.151, 0.121, 0.263, cream)
  }
  k.box(0, 3.341, 0.023, w + 0.176, 0.298, 0.482, iron)
  k.box(0, 3.253, 0.271, w + 0.14, 0.051, 0.045, light, 'light')
}

// A continuous lantern under a curved, standing-seam copper roof.
// The end windows have the same fan tracery as the rear of the cutaway.
function lantern(k: Builder) {
  const steps = 24,
    d = hallDepth + 0.58,
    glass = k.night ? 0xffda91 : 0x95bec2
  for (let i = 0; i < steps; i++) {
    const a = (PI * i) / steps,
      b = (PI * (i + 1)) / steps
    const ax = 3.2 * cos(a),
      ay = 1.91 * sin(a),
      bx = 3.2 * cos(b),
      by = 1.91 * sin(b)
    const rib = k.at((ax + bx) / 2, (ay + by) / 2, 0, 0, 1, 0, atan2(ay - by, ax - bx))
    const width = hypot(ax - bx, ay - by) + 0.024
    const sky = i >= 8 && i < 16
    rib.box(0, 0, 0, width, 0.118, d, copper)
    if (sky) rib.box(0, 0.062, 0, width, 0.032, d - 1.24, glass, 'light')
    if (i % 2 === 0 || i === 15) rib.box(-width / 2, 0.115, 0, 0.049, 0.124, d + 0.085, iron)
    for (const z of [-5, -3, -1, 1, 3, 5]) rib.box(0, 0.106, z, width, 0.084, 0.101, iron)
    for (const s of sides) rib.box(0, 0.021, (s * d) / 2, width, 0.289, 0.187, iron)
  }
  for (const s of sides) {
    const end = k.at(0, 0, (d / 2 - 0.156) * s, s < 0 ? PI : 0)
    end.box(0, -0.767, 0, 6.24, 1.545, 0.131, brick)
    end.box(0, -0.554, 0.034, 6.2, 1.097, 0.158, glass, 'light')
    for (let i = -8; i <= 8; i++) {
      const x = i * 0.36,
        h = 1.862 * Math.sqrt(1 - (x / 3.166) ** 2)
      end.box(x, h / 2 - 0.006, 0, 0.366, h + 0.046, 0.164, glass, 'light')
    }
    for (let j = -6; j <= 6; j++) {
      const a = (j * PI) / 12
      end.at(0, 0, 0.189, 0, 1, 0, -a).box(0, 1, 0, 0.078, 2 * hypot(1.57 * sin(a), 0.94 * cos(a)) - 1.1, 0.066, iron)
      end.box(0.484 * j, -0.527, 0.126, 0.068, 1.145, 0.062, iron)
    }
    end.box(0, 0, 0.164, 6.485, 0.172, 0.234, iron)
    end.box(0, -1.219, 0.146, 6.71, 0.27, 0.321, iron)
    const clock = end.at(0, -0.043, 0.265, 0, 1, PI / 2)
    clock.shape('disc', 0, 0, 0, 1.023, 0.212, 1.023, iron)
    clock.shape('disc', 0, 0.126, 0, 0.862, 0.079, 0.862, 0xefad5e)
    clock.shape('disc', 0, 0.176, 0, 0.781, 0.036, 0.781, cream, 'light')
    for (let i = 0; i < 12; i++) clock.at(0, 0.196, 0, (PI * i) / 6).box(0, 0, 0.652, 0.065, 0.025, 0.134, iron)
    for (const [angle, length] of [
      [-1.04, 0.41],
      [0.815, 0.58],
    ] as const)
      clock.at(0, 0.211, 0, angle).box(0, 0, -length / 2, 0.084, 0.047, length, iron)
  }
}

export function workshop(site: Builder) {
  const half = hallWidth / 2,
    side = hallDepth / 2
  site.shade(0, 0.023, 0.347, 20.3, 16)
  site.box(0, 0.106, 0, 16.48, 0.22, 11.26, 0x978569)
  site.box(0, 0.201, 0, 16.585, 0.111, 11.306, stone)
  for (let j = 0; j < 3; j++)
    site.box(0, 0.105 - j * 0.034, 5.856 + j * 0.405, 10.91 - j * 0.27, 0.197 - j * 0.039, 0.444, stone)
  const k = site.at(0, 0.255, 0, 0, 1, 0, 0, marketLayer)
  for (const s of sides) {
    arcade(k.at(s * half, 0, 0, (PI * s) / 2), hallDepth, 5)
    const roof = k.at(s * 5.748, 3.961, 0, 0, 1, 0, -s * 0.195)
    roof.box(0, 0, 0, 5.564, 0.202, 11.721, copper)
    for (let j = -6; j <= 6; j++) roof.box(0, 0.148, 0.926 * j, 5.531, 0.086, 0.067, iron)
    roof.box(s * 2.745, 0, 0, 0.111, 0.278, 11.83, iron)
    for (const z of [-5.849, 5.849]) roof.box(0, 0, z, 5.624, 0.229, 0.074, lip)
    k.box(s * 3.092, 4.545, 0, 0.174, 1.653, 11.17, iron)
    for (let i = -4; i <= 4; i++)
      k.box(s * 3.2, 4.771, i * 1.211, 0.032, 0.565, 1.072, k.night ? light : 0x7fabb0, 'light')
    for (const j of sides) {
      const wing = k.at(5.395 * s, 0, j * side, j < 0 ? PI : 0)
      arcade(wing, 5.338, 2)
      const canopy = wing.at(0, 2.988, 0.752, 0, 1, 0.373)
      for (let n = -4; n <= 4; n++) {
        const tint = n % 2 ? cream : 0xce5b37
        canopy.box(n * 0.55, 0, 0, 0.551, 0.081, 1.371, tint)
        canopy.box(n * 0.55, -0.114, 0.64, 0.551, 0.195, 0.096, tint)
      }
    }
    const entry = k.at(0, 0, s * side, s < 0 ? PI : 0)
    entry.box(0, 1.851, 0, 5.39, 3.798, 0.26, iron)
    for (const sign of sides) {
      entry.box(sign * 2.66, 2.108, 0.051, 0.488, 4.198, 0.519, stone)
      entry.box(sign * 2.659, 0.437, 0.036, 0.647, 0.873, 0.724, brick)
      entry.box(sign * 2.664, 3.881, 0.049, 0.68, 0.238, 0.737, cream)
      for (let j = 0; j < 2; j++)
        entry.box(sign * (0.587 + j * 1.169), 1.47, 0.145, 1.067, 2.749, 0.147, k.night ? light : 0x395958, 'light')
      entry.box(sign * 0.156, 1.432, 0.302, 0.062, 0.618, 0.138, 0xd39d56)
    }
    entry.box(0, 3.152, 0.294, 5.094, 0.32, 1.097, iron)
    entry.box(0, 3.153, 0.866, 4.94, 0.057, 0.042, light, 'light')
    entry.box(0, 3.487, 0, 4.673, 0.473, 0.286, k.night ? light : 0x8db3ae, 'light')
    const pot = site.at(s * 6.727, 0.121, 6.188)
    pot.post(0, 0.293, 0, 0.524, 0.585, brick)
    pot.post(0, 0.581, 0, 0.541, 0.174, stone)
    pot.orb(0, 0.966, 0, 0.76, 0.793, 0.73, 0x598449)
    pot.orb(0.158, 1.497, 0, 0.536, 0.62, 0.51, 0x7f9c53)
    site.light(s * 5.11, 0.167, 6.369, 8.21, 5.352, 0xffb45a)
  }
  lantern(k.at(0, 5.125, 0))
  site.light(0, 0.282, 6.117, 8.654, 6.398, 0xffe3a5)
}
