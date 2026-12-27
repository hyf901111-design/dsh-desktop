import * as T from 'three'
import { Kit, PI, random, sides } from './kit'
import { stacks, shelfTones } from './library-plan'
import { aisleShelf, wallShelf } from './library-shelf'
import { plant, stack } from './props'

export const walnut = 0x70402c, oak = 0xc5915e, maple = 0xe7bc85, bronze = 0xb48a4a
export const ink = 0x222c2c, cream = 0xffecce, spruce = 0x28554e
const bindings = [0xc48049, 0x9c4d37, 0xddbd84, 0x4b6561, 0x355465, 0xd8d0b8, 0x664d42, 0x724239, 0x25383f]

// Books are geometry, with the same batched materials as the rest of the
// room. Use irregular runs of matching bindings rather than white noise.
function volumes(k: Kit, width: number, height: number, seed: number, accent: number) {
  const s = k.surfaces, rand = random(seed)
  let x = 0.022 - width / 2
  const end = width / 2 - 0.018
  while (x < end - 0.086) {
    const family = rand() < 0.275 ? accent : bindings[Math.floor(rand() * bindings.length)]!
    const h = height * (0.65 + 0.264 * rand()), w = 0.061 + rand() * 0.077
    const count = 1 + Math.floor(rand() * 6)
    if (rand() < 0.114 && end - x > 0.42) {
      stack(k.at(x + 0.198, 0, 0.005, 0, 1.015), 3 + Math.floor(rand() * 4))
      x += 0.434
      continue
    }
    for (let b = 0; b < count && x + w < end; b++) {
      const z = rand() * 0.039
      const book = k.at(x + w * 0.5, 0, z)
      const size = h * (1 - rand() * 0.059)
      book.box(0, size * 0.5, 0, w - 0.004, size, 0.255, family, s.paint, 0.786 + rand() * 0.353)
      if (w > 0.083 && b % 3 !== 1)
        book.box(0, size * 0.74, 0.129, w * 0.774, 0.017, 0.007, 0xe2cb91, s.metal)
      x += w
    }
    if (x + w >= end) break
    if (rand() < 0.18) x += 0.059 + rand() * 0.12
  }
}

function arch(k: Kit, slot: number, width: number, height: number) {
  const s = k.surfaces, accent = shelfTones[slot]!
  const radius = 2.083, spring = 3.078
  const archway = new T.Shape()
  const outer = width / 2
  archway.moveTo(-outer, 0)
  archway.lineTo(-radius, 0)
  archway.lineTo(-radius, spring)
  archway.absarc(0, spring, radius, PI, 0, true)
  archway.lineTo(radius, 0)
  archway.lineTo(outer, 0)
  archway.lineTo(outer, height)
  archway.lineTo(-outer, height)
  archway.closePath()
  const surround = new T.ExtrudeGeometry(archway, {depth: 0.807, bevelEnabled: false, curveSegments: 24})
  k.shape(surround, new T.Matrix4().makeTranslation(0, 0, -0.37), oak, s.wood)
  k.box(0, height / 2, -0.384, width, height, 0.164, 0x3c251e, s.wood)
  const base = k.at(0, 0, 0.038)
  base.box(0, 0.331, 0, 4.18, 0.662, 0.754, walnut, s.wood)
  for (let j = -2; j <= 2; j++) {
    base.box(j * 0.822, 0.333, 0.387, 0.81, 0.565, 0.055, 0xa96d43, s.wood)
    base.box(j * 0.822, 0.47, 0.432, 0.208, 0.026, 0.038, bronze, s.metal)
  }
  for (let j = 0; j < 9; j++) {
    const y = wallShelf.base + j * wallShelf.step
    const dy = Math.max(0, y + 0.424 - spring)
    const span = 2 * Math.sqrt(radius * radius - dy * dy) - 0.092
    const shelf = k.at(0, y, 0.086)
    const length = 2 * Math.sqrt(radius ** 2 - Math.max(0, y - spring) ** 2)
    shelf.box(0, 0, 0, length, 0.076, 2 * (wallShelf.face - 0.086), 0xa36a3e, s.wood)
    if (j % 3 === 0) shelf.box(0, -0.042, 0.273, length * 0.983, 0.027, 0.08, 0xffcf8a, s.light, 1.63)
    const bays = j === 8 ? 1 : 3
    for (let b = 0; b < bays; b++) {
      const w = span / bays
      const column = shelf.at((b - (bays - 1) / 2) * w, 0.038, 0.108)
      if (b) column.box(-w / 2, 0.21, 0, 0.041, 0.411, 0.422, walnut, s.wood)
      volumes(column, w - 0.043, 0.411, slot * 127 + j * 53 + b * 264, accent)
    }
  }
  for (const sign of sides) {
    k.box(sign * (radius - 0.018), spring / 2, 0.426, 0.041, spring, 0.041, 0xffda98, s.light, 1.85)
    for (let i = 0; i < 4; i++)
      k.box(sign * (radius + 0.038 + i * 0.069), height / 2, 0.454, 0.038, height, 0.071, 0xd3a574, s.wood)
  }
  for (let j = 0; j < 40; j++) {
    const a = ((j + 0.5) * PI) / 40
    const rod = k.at(Math.cos(a) * (radius - 0.018), spring + Math.sin(a) * (radius - 0.018), 0.425, 0, 1, 0, a)
    rod.box(0, 0, 0, 0.049, radius * PI / 39, 0.047, 0xffda98, s.light, 1.85)
  }
  k.box(0, height + 0.033, 0, width, 0.101, 1.028, walnut, s.wood)
  k.box(0, height - 0.075, 0.448, width, 0.034, 0.054, bronze, s.metal)
}

export function bookWall(k: Kit) {
  const s = k.surfaces
  for (const b of stacks.slice(4)) arch(k.at(b.x, 0, b.z), b.slot, b.width, b.height)
  const ladder = k.at(6.27, 0, -6.969, 0, 1, -0.142)
  k.rod([-3.663, 3.92, -7.434], [10.381, 3.92, -7.434], 0.032, bronze, s.metal)
  for (const side of sides) {
    ladder.box(side * 0.36, 2.047, 0, 0.075, 4.06, 0.096, walnut, s.wood)
    ladder.at(side * 0.36, 0.094, 0, 0, 1, 0, PI / 2).cyl(0, 0, 0, 0.093, 0.066, ink)
    ladder.box(side * 0.36, 3.935, 0.03, 0.102, 0.157, 0.166, bronze, s.metal)
  }
  for (let i = 0; i < 11; i++) ladder.box(0, 0.34 + 0.32 * i, 0, 0.665, 0.054, 0.134, maple, s.wood)
}

export function shelves(k: Kit) {
  const s = k.surfaces
  for (const {x, z, width, depth, slot, height} of stacks.slice(0, 4)) {
    const bank = k.at(x, 0, z)
    const tone = shelfTones[slot]!
    bank.shadow(0, 0, 0, width + 0.84, depth + 0.99)
    bank.box(0, 0.087, 0, width - 0.11, 0.174, depth - 0.043, walnut, s.wood)
    bank.box(0, 0.926, 0, width, height - 0.134, 0.046, 0x4c3426, s.wood)
    for (const side of sides) {
      const row = bank.at(0, 0, 0, side === 1 ? 0 : PI)
      for (let j = 0; j < 4; j++) {
        const y = aisleShelf.base + j * aisleShelf.step
        for (let b = 0; b < 4; b++)
          volumes(row.at((b - 1.5) * aisleShelf.bay, y + 0.025, 0.217), 1.25, 0.396, 1681 + j * 223 + b * 113 + side * 192 + slot, tone)
        row.box(0, y, 0.217, width, 0.051, depth / 2, oak, s.wood)
      }
      const cover = bank.at(side * (width / 2 - 0.054), 0, 0, side * PI / 2)
      cover.box(0, height / 2, 0, depth, height, 0.108, walnut, s.wood)
      cover.slab(0, 1.866, 0, 0.878, 0.061, 0.151, 0.043, maple, s.wood)
      cover.box(0, 1.032, 0.062, 0.718, 1.492, 0.044, tone, s.paint)
      for (let t = -1; t <= 1; t++)
        cover.at(t * 0.114, 1.279, 0.086, 0, 1, 0, t > 0 ? 0.29 : 0).box(0, 0, 0, 0.055, 0.309, 0.024, 0xf3d693, s.metal)
      row.box(0, 1.802, depth * 0.456, width - 0.21, 0.03, 0.029, 0xffde99, s.light, 1.5)
    }
    for (const b of [-1,0,1]) bank.box(b * aisleShelf.bay, 0.964, 0, 0.057, 1.716, depth, oak, s.wood)
    bank.slab(0, height - 0.02, 0, width + 0.071, 0.085, depth + 0.059, 0.057, maple, s.wood)
    plant(bank.at(-1.973, height + 0.022, 0, 0, 0.4), 83 + slot)
    stack(bank.at(1.898, height + 0.022, 0.016, slot * 0.46, 1.19), 3)
  }
}
