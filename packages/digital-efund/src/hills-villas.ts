import { styledHome, yardFeature } from './hills-styles'
import { yardWidth, yardDepth } from './hills-plan'
import { cottage } from './hills-cottages'
import { customShell } from './hills-architecture'
import type { Builder } from './hills-kit'
import { houseScale, houseZ, type HomeDesign } from './home-design'
import { random, sides, PI, TAU } from './kit'

// Palm crowns are planted in staggered pairs. The fronds are folded
// triangles with a curved spine so the evening rim catches their edges.
export function palm(k: Builder, height: number, turn = 0) {
  const trunk = k.at(0, 0, 0, turn, 1, 0, 0.075)
  trunk.post(0, height / 2, 0, 0.133, height, 0x967054)
  trunk.post(0, height - 0.38, 0, 0.183, 0.65, 0x726142)
  for (let i = 0; i < 11; i++) {
    const crown = trunk.at(0, height - 0.1, 0, i * 2.4, 1, i > 7 ? -0.85 : i > 5 ? -0.29 : 0.09)
    crown.shape(
      'leaf',
      0,
      0,
      0,
      i > 7 ? 0.75 : 1.02,
      i > 7 ? 1.4 : 1.23,
      i > 7 ? 1.1 : 1.92,
      [0x40704a, 0x6a9457, 0x377451, 0x488450][i % 4]!,
    )
  }
  k.shade(0, 0.03, 0, 2.1, 1.8)
}
export function cypress(k: Builder, h: number) {
  k.post(0, h * 0.2, 0, 0.115, h * 0.4, 0x775641)
  k.orb(0, h * 0.58, 0, h * 0.139, h * 0.48, h * 0.14, 0x386646)
  k.orb(0.05, h * 0.83, 0.02, h * 0.094, h * 0.29, h * 0.107, 0x477b4c)
  k.shade(0, 0.02, 0, h * 0.55, h * 0.45)
}
export function jacaranda(k: Builder, h: number, blossom: boolean) {
  k.post(0, h * 0.28, 0, 0.18, h * 0.56, 0x71533c)
  for (let i = 0; i < 5; i++) {
    const n = k.at(0, h * 0.35, 0, i * 2.4)
    n.at(0, 0, 0, 0, 1, 0.76).post(0, h * 0.14, 0, 0.086, h * 0.3, 0x70523b)
    n.orb(
      0,
      h * (0.28 + 0.075 * (i % 3)),
      h * 0.206,
      h * 0.255,
      h * 0.24,
      h * 0.226,
      blossom ? [0xb699c8, 0xbda1dd, 0x9177b8][i % 3]! : [0x477f4e, 0x78a558, 0x5c8a46][i % 3]!,
    )
  }
  k.orb(0, h * 0.84, 0, h * 0.285, h * 0.21, h * 0.275, blossom ? 0xc1afe2 : 0x719f51)
  k.shade(0, 0.02, 0, h, h * 0.86)
}
export function lantern(k: Builder, h: number, wide = 1) {
  k.post(0, h * 0.46, 0, 0.052 * wide, h * 0.92, 0x35403e)
  k.post(0, 0.12, 0, 0.13 * wide, 0.24, 0x424842)
  k.post(0, h - 0.01, 0, 0.184 * wide, 0.115, 0x253338)
  k.shape('post', 0, h - 0.16, 0, 0.145 * wide, 0.24, 0.145 * wide, k.night ? 0xffedb3 : 0xfdf7e5, 'light')
  k.light(0, 0.17, 0, 2.18 * h, 2.13 * h)
}

function cornice(k: Builder, d: HomeDesign, w: number, depth: number, style: number) {
  const tiled = [0, 2, 4, 6].includes(style)
  const trim = d.trim
  k.box(0, 0.09, 0, w + 0.32, 0.17, depth + 0.34, trim)
  k.box(0, 0.195, 0, w + 0.48, 0.085, depth + 0.51, tiled ? 0xebe1c9 : d.wall)
  if (tiled) {
    const height = Math.min(depth * 0.29, 1.24) * (style === 4 ? 1.2 : 1)
    const gable = style === 4 || style === 6
    k.shape(gable ? 'gable' : 'hip', 0, 0.234, 0, w + 0.46, height, depth + 0.48, d.roof)
    k.box(0, 0.233 + height, 0, (w + 0.46) * (gable ? 1.007 : 0.51), 0.09, 0.148, d.trim)
    for (const side of sides) {
      for (let i = 1; i <= 5; i++) {
        const t = i / 6
        k.box(
          0,
          0.24 + height * t,
          (depth + 0.48) * (1 - t) * 0.5 * side,
          (w + 0.46) * (gable ? 0.99 : 1 - 0.51 * t),
          0.028,
          0.04,
          d.trim,
        )
      }
    }
    if (style === 4) {
      k.box(0.32 * w, height * 0.66, -0.515, 0.612, height * 1.38, 0.55, 0xbc8664)
      k.box(0.32 * w, height * 1.36, -0.515, 0.72, 0.12, 0.68, d.trim)
    }
  } else {
    k.box(0, 0.25, 0, w + 0.23, 0.12, depth + 0.22, 0x948e80)
    k.box(0, 0.318, 0, w - 0.12, 0.04, depth - 0.1, 0xb9b7ad)
    if (w > 4.6) {
      // A planted parapet and a short pergola on flat roof terraces.
      k.box(0.07, 0.48, -depth * 0.38, w * 0.9, 0.32, 0.5, d.wall)
      for (let i = 0; i < 9; i++) k.orb((i - 4) * w * 0.094, 0.705, -depth * 0.38, 0.45, 0.245, 0.26, 0x5c8546)
      for (const i of [-1, 1])
        for (const j of [-1, 1]) k.post(w * (-0.19 + i * 0.174), 0.96, depth * (0.06 + j * 0.18), 0.06, 1.22, d.wood)
      for (let i = 0; i < 9; i++)
        k.box(-w * 0.397 + i * w * 0.05, 1.58, depth * 0.06, 0.134, 0.127, depth * 0.493, d.wood)
      k.box(w * 0.223, 0.42, 0.24, 1.35, 0.16, 1.2, 0x53646e)
      k.box(w * 0.223, 0.52, 0.24, 1.18, 0.074, 1, 0x98bfb9)
    }
  }
}

function fenestration(k: Builder, d: HomeDesign, width: number, count: number, offset: number, upper: boolean) {
  const arc = d.style === 0 || d.style === 2
  const pane = (width / count) * (arc ? 0.56 : d.style === 4 ? 0.54 : 0.817)
  const h = arc ? 1.56 : upper ? 1.37 : 1.62
  const center = upper ? 1.23 : 1.2
  for (let i = 0; i < count; i++) {
    const x = ((i - (count - 1) / 2) * width) / count
    const warm = (offset + i * 5) % 11 < 8
    const tint = k.night
      ? warm
        ? [0xffd797, 0xffe2b0, 0xffc97c][(i + offset) % 3]!
        : 0x344962
      : warm
        ? 0x789499
        : 0x5b7981
    if (arc) {
      k.shape('arch', x, center, 0.024, pane + 0.21, h + 0.23, 1, 0xd1baa0)
      k.shape('arch', x, center, 0.041, pane + 0.12, h + 0.116, 1, d.trim)
      k.shape('arch', x, center, 0.051, pane, h, 1, tint, 'light')
    } else {
      k.box(x, center, 0.032, pane + 0.133, h + 0.14, 0.095, d.trim)
      k.box(x, center, 0.093, pane, h, 0.047, tint, 'light')
      k.box(x + pane * 0.35, center, 0.12, pane * 0.22, h, 0.029, k.night && warm ? 0xffebbf : 0x879fa1, 'light')
    }
    const front = arc ? 0.073 : 0.14
    k.box(x, center, front, 0.057, h, 0.045, d.trim)
    k.box(x, center + 0.27, front, pane, 0.048, 0.046, d.trim)
    k.box(x, center - h / 2 - 0.052, 0.073, pane + 0.22, 0.098, 0.197, d.wall)
    if (d.style === 4)
      for (const side of sides) k.box(x + side * (pane * 0.5 + 0.18), center, 0.09, 0.21, h + 0.14, 0.06, 0x495646)
    if (!upper && warm) k.light(x, 0.035, 0.39, pane + 1.55, 2.22)
  }
}

function wing(k: Builder, d: HomeDesign, w: number, depth: number, upper: boolean, seed: number) {
  k.box(0, 1.13, 0, w, 2.26, depth, d.wall)
  k.box(0, 0.105, 0, w + 0.12, 0.21, depth + 0.12, 0xc7baa2)
  const spacing = d.style === 4 ? 1.58 : d.style === 0 ? 1.94 : 2.3
  for (const side of sides) {
    fenestration(
      k.at(0, 0, side * depth * 0.5, side === 1 ? 0 : PI),
      d,
      w,
      Math.max(2, Math.round(w / spacing)),
      seed + side + 2,
      upper,
    )
    fenestration(
      k.at(side * w * 0.5, 0, 0, (side * PI) / 2),
      d,
      depth,
      Math.max(1, Math.round(depth / spacing)),
      seed + side + 7,
      upper,
    )
  }
  cornice(k.at(0, 2.245, 0), d, w, depth, d.style)
}

export function shell(k: Builder, d: HomeDesign, trees = true) {
  if (trees) canopy(k.at(0, -0.14, -houseZ), d)
  if (d.look.style) return styledHome(k, d)
  if (d.level < 3) return cottage(k, d)
  if (customShell(k, d)) return
  const w = d.width * houseScale,
    depth = d.depth * houseScale
  const seed = d.seed % 331
  const sw = d.porch
  const high = d.style !== 3 && d.style !== 6
  const behind = high ? (d.style === 0 ? 0.88 : 0.643) : 0.45
  const glass = d.style === 1
  // The lower level projects on both sides. The upper storey is set back;
  // its parapet, balcony and lanterns are visible from the winding drive.
  if (high) {
    k.box(0, 1.13, 0, w, 2.26, depth, d.wall)
    const wingW = w * behind,
      wingD = depth * (d.style === 0 ? 0.8 : 0.68)
    const wingX = (w - wingW) * sw * 0.42
    wing(k.at(wingX, 2.34, -depth * 0.084), d, wingW, wingD, true, seed + 8)
    for (const side of sides) {
      fenestration(k.at(0, 0, depth * 0.5 * side, side === 1 ? 0 : PI), d, w, 5, seed + side + 2, false)
      fenestration(k.at(side * w * 0.5, 0, 0, (side * PI) / 2), d, depth, 3, seed + side + 4, false)
      k.box(0, 2.63, side * depth * 0.5, w + 0.28, 0.15, 0.14, d.wall)
      k.box(side * w * 0.5, 2.63, 0, 0.14, 0.15, depth, d.wall)
    }
    k.box(0, 2.261, 0, w + 0.4, 0.167, depth + 0.42, d.trim)
    k.box(0, 2.37, 0, w + 0.32, 0.117, depth + 0.35, d.wall)
    const ledge = k.at(wingX, 2.437, depth * 0.465)
    ledge.box(0, 0.509, 0, wingW + 0.1, 0.085, 0.091, d.trim)
    for (let i = 0; i <= 10; i++) ledge.box(wingW * (i / 10 - 0.5), 0.24, 0, 0.044, 0.51, 0.05, d.trim)
    if (!glass)
      for (const side of sides) {
        ledge.box(wingW * 0.34 * side, 0.144, -0.152, 1.25, 0.29, 0.43, 0x9f5945)
        for (let i = -2; i <= 2; i++)
          ledge.orb(wingW * 0.34 * side + i * 0.23, 0.367, -0.033, 0.2, 0.206, 0.19, i % 2 ? 0x557c3f : 0xca5d75)
      }
  } else wing(k, d, w, depth, false, seed)
  const portico = k.at(0, 0, depth * 0.5)
  if (d.style === 2) {
    const rotunda = portico.at(-sw * w * 0.34, 0, -0.36)
    rotunda.shape('pool', 0, 2.63, 0, 1.165, 5.25, 1.16, d.wall)
    rotunda.shape('pool', 0, 5.23, 0, 1.25, 0.21, 1.25, d.trim)
    rotunda.shape('pine', 0, 6, 0, 1.39, 1.48, 1.39, d.roof)
    for (let i = -1; i <= 1; i++) {
      const n = rotunda.at(0, 0, 0, (i * PI) / 3)
      for (const y of [1.25, 3.8]) n.shape('arch', 0, y, 1.178, 0.66, 1.45, 1, k.night ? 0xffdd9a : 0x637682, 'light')
    }
  }
  if (glass) {
    for (let i = -3; i <= 3; i++) portico.box(-sw * 0.38 * w + i * 0.132, 1.18, 0.197, 0.082, 2.36, 0.21, d.wood)
    portico.box(0, 2.2, 0.58, 4.85, 0.16, 1.5, d.wood)
    portico.box(0, 2.097, 1.24, 4.68, 0.043, 0.048, k.night ? 0xffdfa1 : 0xe6d5bd, 'light')
  } else {
    portico.box(0, 2.115, 0.472, 2.27, 0.16, 1.09, d.wall)
    portico.shape('hip', 0, 2.18, 0.45, 2.55, 0.47, 1.27, d.roof)
    for (const side of sides) {
      portico.post(0.91 * side, 1, 0.87, 0.094, 2.05, 0xf4e9cf)
      portico.box(0.91 * side, 0.14, 0.87, 0.29, 0.26, 0.29, 0xccc1aa)
    }
  }
  portico.box(0, 1, 0.222, 1.31, 2.01, 0.194, d.trim)
  portico.box(0, 0.93, 0.323, 1.077, 1.854, 0.066, d.wood)
  portico.box(0, 1.51, 0.365, 0.773, 0.413, 0.05, k.night ? 0xffe2aa : 0x72929e, 'light')
  portico.box(0.36, 0.81, 0.405, 0.044, 0.33, 0.047, 0xdfb751)
  portico.light(0, 0.11, 1.28, 2.9, 3.46)
}

// The tall crowns in front of the sitting room peel away with its roof.
export function canopy(k: Builder, d: HomeDesign) {
  const r = random(d.seed + 456)
  if (d.look.yard) {
    cypress(k.at(d.porch * 4.57, 0, 2.89), 3.18)
    return
  }
  if (d.level === 1) {
    if (d.garden % 2) jacaranda(k.at(d.porch * 4.461, 0, 2.938), 2.855, d.garden === 3)
    else cypress(k.at(-d.porch * 4.316, 0, 2.471), 2.975)
    return
  }
  for (const side of sides)
    if (side === d.porch || !d.pool) {
      if (d.garden === 3 || (d.garden === 4 && side === d.porch))
        jacaranda(k.at(side * 4.689, 0, 3.612), 3.287 + r() * 0.917, d.garden === 3)
      else if (r() > 0.37) palm(k.at(side * 4.82, 0, 3.51), 3.86 + r() * 2.06, r() * TAU)
      else for (let i = 0; i < 2; i++) cypress(k.at(side * (3.45 + i * 1.16), 0, 3.8 - i * 0.36), 2.9 + r())
    }
  if (!d.pool && d.gazebo) {
    const patio = k.at(-d.porch * 2.15, 0, 3.375)
    patio.post(0, 0.829, 0, 0.04, 1.63, 0x836d4b)
    patio.shape('pine', 0, 1.68, 0, 1.05, 0.471, 1.05, d.cloth)
  }
}

// At town scale a fence picket, rose or paving joint is a fraction of
// one pixel. Retain the footprint, porch, one planted edge and pool. The
// actual building and the canopy stay live, including the cutaway on hover.
export function gardenFromAbove(k: Builder, d: HomeDesign) {
  const w = d.width * houseScale,
    depth = d.depth * houseScale
  const landing = houseZ + depth / 2
  const size = d.level === 1 ? 3.56 : 4.57
  const lawn = d.garden % 2 ? 0x78a75c : 0x81ab5a
  const side = d.porch
  k.shade(0, 0.047, 0, 18.9, 16.15)
  // Keep the same boundary as the street garden. The atlas is transparent
  // below it, so a full-depth foundation would hang below the terrain.
  k.box(0, -0.132, 0, yardWidth, 0.288, yardDepth, lawn)
  k.shade(0, 0.037, houseZ, w + 4.55, depth + 3.72)
  k.box(0, 0.077, houseZ, w + 0.94, 0.129, depth + 0.89, 0xe9d9ba)
  const apron = yardDepth / 2 + 2.21
  k.box(0, 0.051, (apron + landing) / 2, d.garden === 4 ? 2.576 : 1.672, 0.065, apron - landing, 0xe5d9bc)
  // A few low hedges read as a common garden rather than a grid of
  // individual fence posts. Vary their lengths along each side.
  const hedge = d.garden % 2 ? 0x527744 : 0x41784b
  const edge = k.at(side * 5.02, 0, -0.79)
  edge.box(0, 0.427, 0, 0.95, 0.862, 8.83, hedge)
  edge.orb(0, 0.49, 4.31, 0.822, 0.875, 0.824, 0x629151)
  k.box(side * 3.42, 0.344, 4.811, 3.98, 0.701, 1.01, hedge)
  if (d.garden !== 2) k.box(-side * 3.67, 0.299, -5.09, 3.66, 0.684, 0.799, 0x63834c)
  k.orb(-side * 4.72, 0.971, -4.69, 1.221, 1.45, 1.204, d.garden === 4 ? 0x7a9851 : 0x527c43)
  if (d.look.yard) yardFeature(k, d)
  else if (d.pool) {
    const pool = k.at(-d.porch * 3.36, 0, 3.98)
    pool.box(0, -0.413, 0, 4.13, 0.93, 2.1, 0xe9dbbe)
    pool.box(0, 0.113, 0, 3.68, 0.078, 1.66, k.night ? 0x3387a1 : 0x4ebcc5, 'light')
  } else {
    const shrub = k.at(-d.porch * size, 0, -depth * 0.57)
    shrub.orb(0.39, 0.661, 0, 1, 1.162, 1, d.garden === 4 ? 0x7b9b4c : 0x507c4e)
    shrub.orb(-0.34, 0.422, 1, 0.736, 0.763, 0.77, 0x608854)
  }
  // A single warm landing light keeps the paving visible at map scale.
  k.light(0, 0.216, landing + 1.37, 7.14, 6.75, 0xeaa165)
  if (k.night) {
    // Warm pools on the front steps are visible even with no map marker.
    k.light(0, 0.159, 7.78, 8.86, 7.92, 0xb67b4c)
    for (const s of sides) k.box(s * 1.43, 0.63, 5.55, 0.47, 0.49, 0.47, 0xffecb9, 'light')
  }
}

export function garden(base: Builder, d: HomeDesign, miniature = false, k = base) {
  const r = random(d.seed + 33)
  const left = d.porch
  base.box(
    0,
    miniature ? -0.356 : -1.095,
    0,
    yardWidth - 0.08,
    miniature ? 0.612 : 2.09,
    yardDepth - 0.09,
    miniature ? 0xb4956e : 0x9f9280,
  )
  base.box(0, -0.054, 0, yardWidth, 0.114, yardDepth, 0x80aa5f)
  // Five approaches: gravel and stepping stones, flush flagstones, a
  // rose-lined path, low timber fences, or an open limestone forecourt.
  const path = [0xcfc4a5, 0xccc7b8, 0xd3aa8a, 0xc1b7a6, 0xe8d8b9][d.garden]!
  base.box(0, 0.012, 1.484, d.garden === 4 ? 2.576 : 1.672, 0.035, 8.947, path)
  const w = d.width * houseScale,
    depth = d.depth * houseScale
  const villa = d.level === 3
  base.box(0, 0.018, houseZ, villa ? 9.38 : w + 1.138, 0.06, villa ? 7.11 : depth + 1.148, 0xe4d4bb)
  base.shade(0, 0.055, houseZ, villa ? 12.22 : w + 3.788, villa ? 10.5 : depth + 3.755)
  base.box(0, 0.041, houseZ, d.width * houseScale + 0.185, 0.16, d.depth * houseScale + 0.15, 0xcfc1ac)
  const stepZ = villa ? 2.256 : houseZ + depth / 2 + 0.849
  base.box(0, 0.059, stepZ, 2.42, 0.125, 1.11, 0xe7dbc7)
  if (!villa) {
    const bed = k.at(d.porch * (w / 2 + 1.37), 0, houseZ - 0.315)
    for (let i = -1; i <= 1; i++) {
      bed.box(0, 0.121, i * 0.881, 1.026, 0.221, 0.681, d.wood)
      bed.box(0, 0.24, i * 0.881, 0.85, 0.043, 0.55, 0x653f27)
      for (let j = -1; j <= 1; j++)
        bed.orb(j * 0.31, 0.379, i * 0.881, 0.174, 0.196, 0.242, j === 1 ? 0xe6a653 : 0x60914d)
    }
    if (!d.gazebo && !d.look.yard) {
      const patio = k.at(-d.porch * (w / 2 - 0.39), 0, stepZ + 0.545)
      patio.box(0, 0.058, 0, 2.13, 0.095, 1.499, d.wood)
      patio.post(0, 0.348, 0, 0.148, 0.517, d.trim)
      patio.post(0, 0.641, 0, 0.467, 0.079, d.wall)
      for (const x of sides) {
        patio.box(x * 0.779, 0.249, 0, 0.47, 0.345, 0.502, d.wood)
        patio.box(x * 0.779, 0.452, 0, 0.493, 0.128, 0.519, d.cloth)
        patio.box(x * 0.981, 0.678, 0, 0.088, 0.413, 0.518, d.wood)
      }
    }
  }
  for (let i = 0; i < 5; i++) {
    if (d.garden === 0) k.shape('pool', i % 2 ? 0.14 : -0.09, 0.053, 3.066 + i * 0.629, 0.53, 0.047, 0.279, 0xf4e8d0)
    else k.box(0, 0.046, 3.024 + i * 0.635, d.garden === 4 ? 2.367 : 1.42, 0.045, 0.5, 0xe0dbc8)
  }
  for (const side of sides) {
    if (d.garden === 3) {
      for (let j = 0; j < 3; j++) k.box(side * 3.673, 0.209 + j * 0.223, 5.765, 4.4, 0.118, 0.132, d.wood)
      for (let j = 0; j < 6; j++) k.box(side * (1.576 + 0.845 * j), 0.407, 5.765, 0.156, 0.813, 0.176, d.trim)
    } else if (d.garden === 2) {
      k.box(side * 3.68, 0.16, 5.542, 4.383, 0.315, 0.746, 0xc39164)
      for (let j = 0; j < 14; j++) {
        const x = side * (1.742 + j * 0.303)
        k.orb(x, 0.461, 5.561, 0.254, 0.248, 0.251, 0x477542)
        k.orb(x, 0.681, 5.551, 0.152, 0.159, 0.166, j % 3 === 1 ? 0xfa9d94 : 0xb54557)
      }
    } else if (d.garden === 1) {
      k.box(3.618 * side, 0.239, 5.729, 4.672, 0.491, 0.331, 0xeae1ca)
      k.box(4.634 * side, 0.611, 5.723, 2.638, 0.711, 0.368, d.trim)
    } else if (d.garden === 0) {
      k.box(3.64 * side, 0.228, 5.765, 4.65, 0.439, 0.297, d.wall)
      k.box(3.77 * side, 0.55, 5.633, 4.35, 0.456, 0.48, 0x4d7c43)
    } else for (const x of [2, 4.905]) k.orb(x * side, 0.468, 5.277, 0.582, 0.662, 0.61, 0x447950)
    k.box(5.824 * side, 0.277, 0, 0.387, 0.534, 11.53, 0x54784c)
    if (d.garden !== 4) {
      k.box(side * 1.39, 0.5, 5.765, 0.46, 1, 0.47, d.wall)
      k.box(side * 1.39, 1.05, 5.765, 0.386, 0.13, 0.396, k.night ? 0xffdb93 : d.trim, 'light')
      k.light(side * 1.39, 0.058, 5.618, 2.51, 2.46)
    }
    for (let i = 0; i < 5; i++) {
      // Keep the steps clear even if a custom floor plan swaps the
      // library and moves the gallery to the other side of the villa.
      const border = villa && i >= 3
      const flower = k.at(side * (border ? 5.605 : 5.29), 0, -4 + i * 1.83, 0, border ? 0.396 : 1)
      flower.orb(0, 0.49, 0, 0.57, 0.58, 0.61, 0x46764d)
      for (let j = 0; j < 3; j++)
        flower.orb(
          0.19 - j * 0.18,
          0.826 + r() * 0.16,
          0.25 - r() * 0.51,
          0.16,
          0.13,
          0.155,
          [0xf1bb75, 0xe47a8b, 0xe0b0ce, 0xf2efc8][d.gallery]!,
        )
    }
    if (side === left || (!d.pool && !d.look.yard)) {
      for (let i = 0; i < 4; i++)
        k.orb((2 + i * 0.586) * side, 0.336, 4.23, 0.436, 0.378, 0.416, i % 2 ? 0x78a65e : 0x508054)
    }
  }
  k.box(0, 0.44, -5.704, 11.56, 0.86, 0.51, 0x3d7046)
  if (d.garden === 2 || d.garden === 4) {
    jacaranda(k.at(d.living * 4.863, 0, -4.993), 3.66, d.garden === 4)
    for (let i = 0; i < 6; i++)
      k.orb(-d.living * (4.799 - i * 0.846), 0.681, -5.193, 0.569, 0.666, 0.515, i % 2 ? 0x567746 : 0x699151)
  } else if (d.garden === 1) {
    for (const s of sides) palm(k.at(s * 4.539, 0, -5.08), 3.399 + r() * 1.23, r() * PI)
  } else for (const x of [-4.8, -2.67, 2.66, 4.34]) cypress(k.at(x, 0, -5.25), 2.72 + r() * 1.1)
  if (d.look.yard) return yardFeature(k, d)
  if (d.pool) {
    const pool = k.at(-left * 3.36, 0, 3.98)
    if (d.garden === 2 || d.garden === 4) {
      pool.shape('disc', 0, 0.051, 0, 2.095, 0.09, 1.119, 0xeee4d1)
      pool.shape('disc', 0, 0.102, 0, 1.857, 0.041, 0.958, 0x387e82)
      pool.shape('disc', 0, 0.121, 0, 1.782, 0.022, 0.882, k.night ? 0x358ba2 : 0x52bfc4, 'light')
      pool.light(0, 0.176, 0, 5.255, 2.945, 0x4da7d3)
      return
    }
    pool.box(0, 0.051, 0, 4.13, 0.09, 2.1, 0xe3dbc5)
    pool.box(0, 0.1, 0, 3.81, 0.031, 1.82, 0x347487)
    pool.box(0, 0.12, 0, 3.69, 0.021, 1.707, k.night ? 0x358ba2 : 0x52bfc4, 'light')
    for (let i = 0; i < 10; i++)
      pool.box(
        r() * 3.26 - 1.63,
        0.139,
        r() * 1.38 - 0.69,
        0.23 + r() * 0.16,
        0.01,
        0.028,
        k.night ? 0x61c0c4 : 0xace1de,
        'light',
      )
    pool.light(0, 0.172, 0, 5.36, 3.08, 0x4da7d3)
  } else if (d.gazebo) {
    const patio = k.at(-left * 2.15, 0, 3.375)
    patio.shape('disc', 0, 0.574, 0, 0.55, 0.093, 0.55, 0xf4e7cb)
  }
}
