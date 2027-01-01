import { type Kit, PI, sides } from './kit'
import { gold, ink, oak, porcelain, walnut } from './props'

const pigments = [0xe4513d, 0xffbd41, 0x2ab295, 0x366aa9]

// The handle and the tray rims share the same enamel finish.
export function artCart(k: Kit, mine: boolean) {
  const s = k.surfaces
  const enamel = 0x235e5c
  k.shadow(0, 0, 0, 1.24, 0.77)
  for (const dx of sides) for (const dz of sides) {
    const corner = k.at(dx * 0.414, 0, dz * 0.207)
    corner.box(0, 0.398, 0, 0.036, 0.65, 0.036, enamel)
    const wheel = corner.at(0, 0.055, 0, 0, 1, PI / 2)
    wheel.cyl(0, 0, 0, 0.055, 0.044, ink, s.paint, 1, 8)
    wheel.cyl(0, dz * 0.023, 0, 0.024, 0.007, gold, s.metal, 1, 6)
  }
  for (const y of [0.161, 0.635]) {
    k.box(0, y, 0, 0.92, 0.043, 0.52, enamel)
    for (const side of sides) {
      k.box(0, y + 0.048, side * 0.25, 0.92, 0.071, 0.023, enamel)
      k.box(side * 0.449, y + 0.048, 0, 0.022, 0.071, 0.48, enamel)
    }
    k.box(0, y + 0.05, 0.264, 0.145, 0.037, 0.009, gold, s.metal)
  }
  for (const side of sides)
    k.rod([0.415, 0.704, side * 0.204], [0.504, 0.83, side * 0.204], 0.017, enamel)
  k.rod([0.504, 0.83, -0.221], [0.504, 0.83, 0.221], 0.026, oak, s.wood)

  // Bound sketch pads and a pair of rolled prints on the lower shelf.
  for (const [i, color] of [ink, 0xb66442, 0x629b94].entries()) {
    const pad = k.at(-0.164, 0.221 + 0.078 * i, 0, i === 1 ? -0.08 : 0.047)
    pad.box(0, 0, 0, 0.44, 0.077, 0.344, color)
    pad.box(0.015, 0, 0.003, 0.415, 0.053, 0.345, porcelain)
  }
  for (const side of sides) {
    const roll = k.at(0.23 + side * 0.077, 0.183, 0, 0, 1, side * 0.12, -0.064)
    const h = 0.354 + side * 0.045
    roll.cyl(0, h / 2, 0, 0.069, h, 0xffe7bd, s.paint, 1, 9)
    roll.cyl(0, h, 0, 0.041, 0.003, walnut, s.paint, 1, 9)
    roll.cyl(0, 0.172, 0, 0.071, 0.035, enamel, s.paint, 1, 9)
  }

  const top = k.at(0, 0.656, 0)
  if (mine) return creationBot(top)
  const pot = top.at(-0.285, 0, -0.035)
  pot.cyl(0, 0.099, 0, 0.092, 0.198, 0xeaa446, s.paint, 1.17, 10)
  pot.cyl(0, 0.199, 0, 0.09, 0.004, walnut, s.paint, 1, 10)
  pigments.forEach((color, i) => {
    const brush = pot.at(0, 0.073, 0, 0, 1, i % 2 ? 0.117 : -0.11, 0.465 - i * 0.31)
    const h = [0.232, 0.31, 0.253, 0.28][i]!
    brush.cyl(0, h / 2, 0, 0.012, h, i % 2 ? walnut : porcelain, s.paint, 1, 5)
    brush.cyl(0, h, 0, 0.017, 0.043, gold, s.metal, 1.27, 6)
    brush.cyl(0, h + 0.048, 0, 0.022, 0.057, color, s.paint, 0.19, 6)
    const jar = top.at(-0.089 + i * 0.136, 0, i % 2 ? 0.085 : 0.13)
    jar.cyl(0, 0.064, 0, 0.061, 0.128, color, s.paint, 1, 8)
    jar.cyl(0, 0.132, 0, 0.064, 0.024, porcelain, s.paint, 1, 8)
    jar.cyl(0, 0.145, 0, 0.039, 0.005, color, s.paint, 1, 8)
  })
  const tin = top.at(0.126, 0, -0.112, 0.042)
  tin.box(0, 0.045, 0, 0.432, 0.09, 0.159, walnut, s.wood)
  tin.box(0, 0.091, 0, 0.443, 0.023, 0.167, oak, s.wood)
  tin.box(0, 0.074, 0.083, 0.049, 0.043, 0.009, gold, s.metal)
}

// A wind-up assistant on the owner's supply cart. The face tilts up
// towards the overhead camera so the illuminated plus stays legible.
function creationBot(k: Kit) {
  const s = k.surfaces
  const amber = 0xffb646
  k.cyl(0, 0.069, 0, 0.191, 0.138, gold, s.metal)
  const head = k.at(0, 0.383, 0, 0, 1, -0.515)
  head.round(0, 0, 0, 0.731, 0.535, 0.416, 0.138, porcelain)
  head.round(0, 0, 0.164, 0.637, 0.43, 0.151, 0.074, 0x123739)
  for (const side of sides) {
    head.at(side * 0.365, 0, 0, 0, 1, 0, PI / 2).cyl(0, 0, 0, 0.117, 0.074, amber, s.metal)
    head.ellipsoid(-0.134 + side * 0.067, 0.011, 0.241, 0.027, 0.065, 0.016, 0x97ffda, s.light, true)
  }
  head.rod([-0.209, 0.239, 0], [-0.259, 0.426, 0], 0.016, ink, s.metal)
  head.ellipsoid(-0.259, 0.426, 0, 0.058, 0.058, 0.058, amber, s.light, true)
  head.box(0.147, 0, 0.245, 0.237, 0.059, 0.014, amber, s.light)
  head.box(0.147, 0, 0.245, 0.059, 0.237, 0.014, amber, s.light)
}

export function easel(k: Kit) {
  const s = k.surfaces
  const honey = 0xc7874d
  k.shadow(0, 0, 0, 1.25, 0.98)
  const front = k.at(0, 0.012, 0.287, 0, 1, -0.19)
  for (const side of sides) {
    const leg = front.at(side * 0.337, 0, 0, 0, 1, 0, side * 0.186)
    leg.box(0, 0.805, 0, 0.065, 1.61, 0.055, honey, s.wood)
    leg.box(0, 0.032, 0, 0.072, 0.062, 0.061, walnut, s.wood)
  }
  k.at(0, 0.01, -0.339, 0, 1, 0.176).box(0, 0.758, 0, 0.066, 1.516, 0.058, walnut, s.wood)
  front.box(0, 1.503, -0.058, 0.127, 0.076, 0.103, gold, s.metal)
  front.box(0, 0.359, 0, 0.577, 0.046, 0.048, walnut, s.wood)
  front.box(0, 1.037, 0, 0.087, 1.38, 0.059, oak, s.wood)
  front.box(0, 0.586, 0.078, 0.918, 0.061, 0.173, honey, s.wood)
  front.box(0, 0.632, 0.154, 0.916, 0.044, 0.024, walnut, s.wood)
  front.rod([-0.305, 0.629, 0.109], [0.113, 0.629, 0.109], 0.013, 0x207e78)
  front.rod([0.113, 0.629, 0.109], [0.18, 0.629, 0.109], 0.016, gold, s.metal)
  front.rod([0.18, 0.629, 0.109], [0.263, 0.629, 0.109], 0.017, pigments[0]!, s.paint, 0.23)
  front.box(0, 1.039, 0.057, 0.733, 0.846, 0.05, porcelain)
  front.face(0, 1.039, 0.084, 0.669, 0.78, s.landscape)
  // A sunset and distant gulls above the shared mountain relief.
  front.at(0.143, 1.183, 0.087, 0, 1, PI / 2).cyl(0, 0, 0, 0.091, 0.003, 0xff9155, s.paint, 1, 16)
  for (const side of sides) {
    const bird = front.at(-0.138 + side * 0.055, 1.22 - side * 0.037, 0.089, 0, 1 + side * 0.18)
    for (const wing of sides)
      bird.at(0, 0, 0, 0, 1, 0, wing * 0.416).box(wing * 0.021, 0, 0, 0.046, 0.009, 0.003, ink)
  }
  front.box(0, 1.485, 0.064, 0.211, 0.056, 0.13, honey, s.wood)
  front.box(0, 1.451, 0.114, 0.209, 0.06, 0.026, walnut, s.wood)
  front.at(0, 1.479, 0.138, 0, 1, PI / 2).cyl(0, 0, 0, 0.027, 0.036, gold, s.metal, 1, 8)
}

export function draftingTable(desk: Kit, side: number, wood: number, trim: number, hue: number) {
  const s = desk.surfaces
  const wing = desk.at(-side * 0.88, 0, 0.57)
  for (const end of sides) {
    const foot = desk.at(end * 0.753, 0, end === side ? 0 : 0.129)
    foot.slab(0, 0.04, 0, 0.116, 0.08, 0.702, 0.057, trim, s.wood)
    foot.box(0, 0.384, 0, 0.082, 0.651, 0.167, hue)
    foot.box(0, 0.172, 0, 0.089, 0.042, 0.172, gold, s.metal)
    foot.box(0, 0.68, 0, 0.114, 0.092, 0.559, wood, s.wood)
  }
  desk.box(0, 0.617, -0.085, 1.532, 0.089, 0.068, trim, s.wood)
  desk.slab(0, 0.723, 0, 1.9, 0.057, 0.864, 0.107, hue)
  desk.slab(0, 0.779, 0, 1.932, 0.062, 0.896, 0.12, 0xffe3b6, s.wood)
  desk.slab(0, 0.81, 0.16, 1.036, 0.004, 0.431, 0.075, hue)
  wing.slab(0, 0.756, 0, 0.379, 0.104, 0.5, 0.102, hue)
  wing.slab(0, 0.704, 0, 0.349, 0.019, 0.482, 0.086, gold, s.metal)
  const swatches = wing.at(-side * 0.071, 0.808, 0.121)
  pigments.forEach((color, i) => {
    const card = swatches.at(0, 0.004 + i * 0.007, 0, side * (0.177 - i * 0.384))
    card.box(0, 0, -0.071, 0.066, 0.007, 0.208, porcelain)
    card.box(0, 0.004, -0.12, 0.059, 0.002, 0.099, color)
  })
  swatches.cyl(0, 0.029, 0, 0.014, 0.007, gold, s.metal, 1, 8)
}
