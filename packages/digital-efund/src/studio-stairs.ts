import type { HomeDesign } from './home-design'
import { type Kit, type XYZ, sides } from './kit'
import { gold, iron } from './props'

export const loftScale = 0.6
export const loftHeight = 3.208
export const landing = 1.59

// The study can occupy either wing. Keep the stair on the other side,
// facing the cutaway camera when the shelves are in the central bay.
export function studioStairSide(d: HomeDesign) {
  const x = d.libraryWall.x
  return (Math.abs(x) > 1 ? x < 0 : d.living > 0) ? 1 : -1
}

export function studioStairs(k: Kit, d: HomeDesign, width: number, depth: number) {
  const scale = loftScale, height = loftHeight
  // Measure offsets in downstairs metres from the rear wall. Enlarging
  // the studio moves only the upper threshold, never the stairs or porch.
  const base = k.at(0, -height / scale, depth / 2 - landing / scale, 0, 1 / scale)
  const side = studioStairSide(d)
  const s = k.surfaces
  const sill = width * scale / 2 + 0.04
  const inner = d.width / 2 + 0.14
  const outer = inner + 1.06
  const center = side * (inner + outer) / 2
  const back = landing - 1.58 * scale
  const start = landing - 0.02 * scale
  const end = d.depth + 0.09
  const rail = 0.862
  const oak = 0xd79e63

  function post(x: number, y: number, z: number, lamp = false) {
    base.cyl(x, y + rail / 2, z, 0.026, rail, iron, s.metal, 1, 8)
    base.cyl(x, y + 0.055, z, 0.044, 0.11, gold, s.metal, 1, 8)
    base.cyl(x, y + rail - 0.048, z, 0.034, 0.061, gold, s.metal, 1, 8)
    if (lamp) {
      base.cyl(x, y + rail + 0.055, z, 0.073, 0.1, iron, s.metal)
      base.ellipsoid(x, y + rail + 0.164, z, 0.103, 0.103, 0.103, 0xffdb99, s.light, true)
    }
  }
  function guard(from: XYZ, to: XYZ) {
    const [x, y, z] = from
    const [u, v, w] = to
    base.rod([x, y + rail, z], [u, v + rail, w], 0.046, d.trim, s.wood, 1, 10)
    base.rod([x, y + 0.412, z], [u, v + 0.412, w], 0.014, gold, s.metal)
  }

  // The upper gallery spans the wall cap, clear of both furnished rooms
  // and owner-placed partitions. Leave the full stair width open at the turn.
  const length = outer - sill
  const across = side * (sill + length / 2)
  base.box(across, height - 0.078, (back + start) / 2, length, 0.13, start - back, d.trim, s.wood)
  for (let i = 0; i < 5; i++) {
    const strip = (start - back) / 5
    base.box(across, height + 0.004, back + (i + 0.5) * strip, length, 0.031, strip - 0.009, d.wood, s.wood)
  }
  const far = side * (outer - 0.049)
  const near = side * (inner + 0.049)
  const rear = back + 0.05
  const lip = start - 0.05
  for (const z of [rear, lip]) {
    const outside = z === rear ? far : near
    const inside = side * (sill + 0.036)
    const segments = Math.ceil(Math.abs(outside - inside) / 0.79)
    for (let i = 0; i <= segments; i++)
      post(inside + (outside - inside) * i / segments, height, z, !i)
    guard([inside, height, z], [outside, height, z])
    base.box(far, height / 2 - 0.052, z, 0.097, height - 0.104, 0.097, iron, s.metal)
    base.rod([far, height - 0.91, z], [near, height - 0.133, z], 0.044, iron, s.metal)
  }
  guard([far, height, rear], [far, height, lip])
  post(far, height, lip)

  // A deeper house gains a half-landing. Distribute the remaining rise
  // evenly between the gallery and the entry deck, including the last step.
  const count = [17, 18, 20][d.level - 1]!
  const middle = d.level === 1 ? -1 : Math.floor(count / 2)
  const rest = d.level === 3 ? 1.39 : 1.08
  const tread = middle < 0 ? (end - start) / count : (end - start - rest) / (count - 1)
  const rise = height / (count + 1)
  let z = start, previous = lip, lastHeight = height
  for (let i = 0; i < count; i++) {
    const y = height - (i + 1) * rise
    const run = i === middle ? rest : tread
    base.box(center, y - 0.052, z + run / 2, 1.06, 0.104, run + 0.014, d.wood, s.wood, i % 2 ? 1.05 : 0.96)
    base.box(center, y - 0.02, z + run, 1.075, 0.044, 0.076, oak, s.wood)
    for (const sign of sides) {
      const x = center + sign * 0.481
      base.rod([x, lastHeight - 0.135, previous], [x, y - 0.135, z + tread / 2], 0.063, iron, s.metal)
      if (i === middle) {
        base.box(x, y / 2 - 0.061, z + run / 2, 0.084, y - 0.122, 0.084, iron, s.metal)
        base.box(x, y - 0.14, z + run / 2, 0.105, 0.113, run - tread, iron, s.metal)
      }
    }
    for (const at of i === middle ? [z + tread / 2, z + run - tread / 2] : [z + run / 2]) {
      for (const x of [near, far]) {
        if (i % 2 === 0 || i === middle || i === count - 1) post(x, y, at)
        guard([x, lastHeight, previous], [x, y, at])
      }
      previous = at
      lastHeight = y
    }
    z += run
  }
  // Turn back to the existing central front door at floor level.
  const porch = base.at(side * (outer + 0.37) / 2, 0, end + 0.42)
  porch.box(0, -0.117, 0, outer - 0.37, 0.19, 0.84, d.trim, s.wood)
  for (let i = -2; i <= 2; i++)
    porch.box(0, -0.008, i * 0.168, outer - 0.37, 0.035, 0.158, d.wood, s.wood)
  for (const x of [near, far]) {
    guard([x, lastHeight, previous], [x, 0, end + 0.12])
    post(x, 0, end + 0.12, true)
  }
}
