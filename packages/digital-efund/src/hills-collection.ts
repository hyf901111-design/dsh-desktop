import { Kit, PI, sides } from './kit'
import { ink } from './props'
import { exhibitHonor, type Honor, type Award, type Exhibit } from '../../../src/shared/town-floor'
import type { HomeDesign } from './home-design'

const brass = 0xdcad55,
  gold = 0xf7cd78,
  paper = 0xf8ecd4,
  oxblood = 0x843c2f

// The cabinet is modelled at full size, then reused for the room, the
// furniture palette and the straight-on view of the six individual bays.
export function distinction(k: Kit, kind: Honor['kind']) {
  const s = k.surfaces
  if (kind === 'certificate') {
    const frame = k.at(0, 0.024, 0, 0, 1, -0.109)
    frame.box(0, 0.32, 0, 0.688, 0.63, 0.068, 0x70402c, s.wood)
    frame.box(0, 0.32, 0.038, 0.631, 0.571, 0.014, brass, s.metal)
    frame.box(0, 0.32, 0.048, 0.606, 0.545, 0.01, paper)
    frame.box(0, 0.32, 0.055, 0.551, 0.482, 0.009, brass, s.metal)
    frame.box(0, 0.32, 0.064, 0.534, 0.465, 0.011, paper)
    frame.box(0, 0.456, 0.074, 0.26, 0.038, 0.009, oxblood)
    for (let i = 0; i < 4; i++) frame.box(0, 0.36 - i * 0.045, 0.077, i === 3 ? 0.216 : 0.376, 0.01, 0.01, 0x796952)
    frame.at(0.138, 0.157, 0.082, 0, 1, PI / 2).cyl(0, 0, 0, 0.054, 0.011, oxblood, s.lacquer, 1, 18)
    frame.box(-0.132, 0.138, 0.076, 0.146, 0.014, 0.012, ink)
    return
  }
  k.round(0, 0.047, 0, 0.451, 0.093, 0.386, 0.017, ink, s.lacquer)
  k.box(0, 0.05, 0.196, 0.253, 0.052, 0.009, gold, s.metal)
  if (kind === 'medal') {
    k.box(0, 0.372, -0.105, 0.039, 0.563, 0.045, brass, s.metal)
    k.box(0, 0.678, -0.039, 0.447, 0.036, 0.118, brass, s.metal)
    for (const i of sides) {
      k.at(i * 0.097, 0.534, 0, 0, 1, 0, -0.529 * i).box(
        0,
        0,
        0,
        0.084,
        0.354,
        0.051,
        i === -1 ? 0x315687 : oxblood,
        s.fabric,
      )
    }
    const disc = k.at(0, 0.309, 0.064, 0, 1, PI / 2)
    disc.cyl(0, 0, 0, 0.192, 0.043, brass, s.metal, 1, 44)
    disc.cyl(0, 0.026, 0, 0.162, 0.014, gold, s.metal, 1, 40)
    disc.ring(0, 0.039, 0, 0.143, 0.006, brass, s.metal)
    for (let i = 0; i < 4; i++)
      disc.at(0, 0.043, 0, (i * PI) / 2).ellipsoid(0, 0, 0.052, 0.04, 0.013, 0.064, brass, s.metal)
    return
  }
  k.cyl(0, 0.126, 0, 0.158, 0.067, brass, s.metal, 0.67, 32)
  k.cyl(0, 0.225, 0, 0.054, 0.145, gold, s.metal, 0.793, 24)
  k.cyl(0, 0.349, 0, 0.061, 0.134, brass, s.metal, 2.578, 32)
  k.cyl(0, 0.535, 0, 0.157, 0.239, gold, s.metal, 1.583, 40)
  k.cyl(0, 0.658, 0, 0.237, 0.009, 0x9f6b2d, s.metal, 1, 40)
  k.ring(0, 0.666, 0, 0.246, 0.019, gold, s.metal)
  for (const i of sides) {
    // Swept, tapered handles join the rim to the foot of the bowl.
    for (let j = 0; j < 12; j++) {
      const point = (n: number): [number, number, number] => [
        i * (0.241 + 0.154 * Math.sin((n * PI) / 12) - (0.087 * n) / 12),
        0.621 + 0.072 * Math.sin((n * PI) / 7) - (0.191 * n) / 12,
        0,
      ]
      k.rod(point(j), point(j + 1), 0.019, brass, s.metal)
    }
  }
  k.at(0, 0.538, 0.213, 0, 1, 1.193).cyl(0, 0, 0, 0.069, 0.014, brass, s.metal, 1, 24)
}

export function cabinet(k: Kit, d: HomeDesign, display: Exhibit[] = [], awards?: Award[]) {
  const s = k.surfaces
  const wood = d.wood,
    dark = d.trim
  k.box(0, 1.269, -0.292, 2.821, 2.494, 0.087, dark, s.wood)
  k.box(0, 1.423, -0.24, 2.73, 2.052, 0.042, 0x54402f, s.wood)
  k.box(0, 0.291, 0, 2.828, 0.477, 0.659, wood, s.wood)
  k.box(0, 0.053, 0, 2.721, 0.106, 0.612, 0x433a35)
  for (let i = -1; i <= 1; i++) {
    k.box(0.918 * i, 0.295, 0.329, 0.903, 0.366, 0.046, wood, s.wood)
    k.box(0.918 * i, 0.374, 0.36, 0.235, 0.021, 0.023, brass, s.metal)
  }
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.922
    k.box(x, 1.491, 0, 0.067, 1.955, 0.685, wood, s.wood)
    k.box(x, 1.495, 0.348, 0.024, 1.95, 0.014, brass, s.metal)
  }
  for (let j = 0; j <= 2; j++) {
    const y = 0.522 + j * 0.959
    k.box(0, y, 0, 2.853, 0.077, 0.715, wood, s.wood)
    k.box(0, y + 0.003, 0.36, 2.818, 0.016, 0.011, brass, s.metal)
    if (j) k.box(0, y - 0.048, 0.224, 2.694, 0.017, 0.08, 0xffdda1, s.light)
  }
  k.box(0, 2.518, 0, 2.928, 0.095, 0.764, dark, s.wood)
  k.box(0, 1.483, 0.357, 2.759, 1.856, 0.009, 0xb7dada, s.glass)
  for (let slot = 0; slot < 6; slot++) {
    const x = ((slot % 3) - 1) * 0.921,
      y = slot < 3 ? 1.521 : 0.563
    const bay = k.at(x, y, 0.036)
    const pin = display.find((entry) => entry.slot === slot)
    const award = pin && exhibitHonor(pin, awards)
    if (award) distinction(bay, award.kind)
    bay.face(0, 0.658, -0.226, 0.875, 0.645, s.halo, 0xffc77d, 0.44)
    if (award) bay.box(0, 0.022, 0.231, 0.361, 0.038, 0.034, pin!.personal ? 0xa5abb2 : gold, s.metal)
  }
}
