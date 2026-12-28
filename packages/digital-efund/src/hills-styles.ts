import { houseScale, type HomeDesign } from './home-design'
import type { Builder } from './hills-kit'
import { entry, flue, hip, railing, ribbon, roofBed } from './hills-architecture'
import { PI, sides } from './kit'

// Use the street's instanced primitives, including in the turntable and
// map. Measurements are in street coordinates, with the front at +Z.
const stone = 0xe6dac2,
  ink = 0x293338
function slabs(k: Builder, w: number, z: number, roof: number, trim: number) {
  k.box(0, 0.02, 0, w + 0.08, 0.12, z + 0.08, trim)
  k.box(0, 0.13, 0, w + 0.19, 0.175, z + 0.2, roof)
  for (const side of sides) {
    k.box(side * (w / 2 + 0.046), 0.229, 0, 0.1, 0.09, z + 0.17, trim)
    k.box(0, 0.229, side * (z / 2 + 0.04), w + 0.19, 0.098, 0.12, trim)
  }
}
function lodgeRoof(k: Builder, d: HomeDesign, w: number, z: number, h: number, glazed: boolean) {
  const depth = z + 0.66,
    half = w / 2 + 0.27
  k.at(0, 0, 0, PI / 2).shape('gable', 0, 0, 0, depth, h, half * 2, d.roof)
  k.box(0, h, 0, 0.17, 0.12, depth + 0.14, d.roof)
  const tilt = Math.atan(h / half),
    edge = Math.hypot(half, h)
  for (const side of sides) {
    const plane = k.at((side * half) / 2, h / 2, 0, 0, 1, 0, -side * tilt)
    plane.box(0, 0, 0, edge + 0.18, 0.125, depth + 0.18, d.roof)
    for (let i = 1; i <= 8; i++) plane.box((i / 9 - 0.5) * edge, 0.076, 0, 0.033, 0.048, depth + 0.16, ink)
    for (const e of sides) plane.box(0, -0.044, e * (depth / 2 + 0.122), edge + 0.11, 0.155, 0.11, d.trim)
    const face = k.at(0, 0, side * (depth / 2 + 0.051), side === 1 ? 0 : PI)
    face.at(0, 0, 0, PI / 2).shape('gable', 0, 0, 0, 0.06, h - 0.025, w + 0.04, d.wall)
    if (glazed) {
      face.at(0, 0, 0.051, PI / 2).shape('gable', 0, 0, 0, 0.054, h * 0.87, w * 0.81, ink)
      face
        .at(0, 0, 0.096, PI / 2)
        .shape('gable', 0, 0, 0, 0.038, h * 0.8, w * 0.76, k.night ? 0xffda9e : 0x648796, 'light')
      for (let i = -2; i <= 2; i++) {
        const height = h * (0.85 - Math.abs(i) * 0.266)
        face.box(i * w * 0.122, height / 2, 0.122, 0.065, height, 0.047, ink)
      }
      face.box(0, 0.052, 0.05, w, 0.124, 0.217, d.trim)
    } else {
      face.box(0, h * 0.274, 0.04, 0.93, h * 0.436, 0.097, d.trim)
      for (const e of sides)
        face.box(e * 0.204, h * 0.27, 0.12, 0.321, h * 0.308, 0.082, k.night ? 0xffdfa2 : 0x729199, 'light')
    }
  }
}

function porchEntry(b: Builder, d: HomeDesign, w: number) {
  const t = d.look.style
  const glass = b.night ? 0xffdea3 : 0x7394a1
  if (t === 'bauhaus') {
    // A recessed red door, with a short cobalt canopy and an asymmetrical return.
    b.box(-w * 0.331, 1.255, 0.139, w * 0.242, 2.51, 0.432, d.wall)
    b.box(-w * 0.331, 1.336, 0.381, w * 0.193, 0.654, 0.076, ink)
    for (const i of sides) b.box(-w * 0.331 + i * w * 0.045, 1.334, 0.418, w * 0.081, 0.548, 0.047, glass, 'light')
    b.box(0, 1.034, 0.156, 1.342, 2.081, 0.181, ink)
    b.box(-0.178, 1.014, 0.257, 0.857, 1.935, 0.077, d.wood)
    b.box(0.454, 1.062, 0.26, 0.31, 1.8, 0.056, glass, 'light')
    b.box(0.163, 0.952, 0.324, 0.042, 0.467, 0.059, 0xc7ac7c)
  } else if (t === 'riviera') {
    b.shape('arch', 0, 1.095, 0.134, 1.573, 2.2, 1, 0xead7ae)
    b.shape('arch', 0, 1.07, 0.157, 1.281, 2.065, 1, d.trim)
    b.shape('arch', 0, 1.036, 0.179, 1.147, 1.988, 1, glass, 'light')
    b.box(0, 0.787, 0.208, 1.137, 1.46, 0.067, d.wood)
    for (let i = -2; i <= 2; i++) b.box(0.231 * i, 0.791, 0.249, 0.022, 1.454, 0.028, d.trim)
    b.box(0, 1.507, 0.232, 1.195, 0.071, 0.076, d.trim)
    b.box(0.414, 0.728, 0.291, 0.059, 0.278, 0.059, 0xe7bd61)
  } else if (t === 'minka') {
    b.box(0, 1.11, 0.166, 1.78, 2.015, 0.187, d.trim)
    for (const i of sides) {
      b.box(i * 0.416, 1.119, 0.281, 0.744, 1.887, 0.051, b.night ? 0xffdfac : 0xe1d6bc, 'light')
      for (let j = -2; j <= 2; j++) b.box(i * 0.416 + 0.135 * j, 1.114, 0.341, 0.036, 1.892, 0.056, d.wood)
      for (let j = 1; j < 7; j++) b.box(i * 0.415, j * 0.28 + 0.098, 0.33, 0.77, 0.036, 0.039, d.wood)
    }
    b.box(0, 0.217, 0.338, 1.676, 0.235, 0.116, d.wood)
  } else if (t === 'modern') {
    const wing = b.at(-w * 0.277, 0, 0.226)
    wing.box(0, 1.247, 0, w * 0.402, 2.493, 0.923, 0x926344)
    wing.box(-0.056, 1.518, 0.48, w * 0.327, 1.018, 0.081, ink)
    for (const i of sides) wing.box(-0.056 + i * w * 0.076, 1.52, 0.54, w * 0.142, 0.863, 0.049, glass, 'light')
    wing.box(0, 2.516, 0, w * 0.455, 0.175, 1.448, d.wall)
    b.box(w * 0.085, 1.111, 0.152, 1.354, 2.211, 0.217, ink)
    b.box(w * 0.07, 1.091, 0.291, 0.912, 2.026, 0.057, 0x71462f)
    b.box(w * 0.07 + 0.346, 1.112, 0.346, 0.042, 1.134, 0.048, stone)
    b.box(0, 2.174, 0.406, w + 0.696, 0.132, 1.085, ink)
    roofBed(wing.at(0, 0.091, 0.711), w * 0.404)
  } else {
    entry(b.at(0, 0, 0.061, 0, 0.954), d, 0.991)
    if (t === 'nordic') {
      b.box(0, 2.057, 0.369, 1.541, 0.149, 0.898, ink)
      for (const s of sides) b.box(0.646 * s, 1.103, 0.287, 0.09, 1.882, 0.695, 0xba8757)
    }
    if (t === 'timber') for (let i = -2; i <= 2; i++) b.box(i * 0.17, 0.57, 0.438, 0.018, 0.725, 0.017, d.trim)
  }
  b.box(0, 0.061, 0.46, 1.769, 0.126, 0.949, stone)
  b.light(0, 0.18, 0.903, 3.68, 2.88)
}
function floor(k: Builder, d: HomeDesign, w: number, z: number, h: number, ground: boolean) {
  const style = d.look.style,
    japan = style === 'minka',
    coast = style === 'riviera',
    cabin = style === 'timber'
  const nord = style === 'nordic',
    bauhaus = style === 'bauhaus',
    modern = style === 'modern'
  k.box(0, h / 2, 0, w, h, z, d.wall)
  k.box(0, 0.086, 0, w + 0.082, 0.172, z + 0.085, ground ? 0x948e81 : d.trim)
  for (const side of sides)
    for (const cross of [false, true]) {
      const b = cross ? k.at((side * w) / 2, 0, 0, (side * PI) / 2) : k.at(0, 0, (side * z) / 2, side === 1 ? 0 : PI)
      const length = cross ? z : w,
        front = ground && !cross && side === 1
      if (cabin) for (let i = 1; i <= 9; i++) b.box(0, (h * i) / 10, 0.021, length, 0.03, 0.057, d.wood)
      if (nord) {
        const n = Math.ceil(length / 0.277)
        for (let i = 1; i < n; i++) b.box(length * (i / n - 0.5), h / 2, 0.023, 0.037, h, 0.059, 0x84382c)
      }
      if (japan) {
        for (const e of sides) b.box(e * (length / 2 - 0.065), h / 2, 0.061, 0.122, h, 0.108, d.trim)
        b.box(0, h - 0.19, 0.038, length, 0.129, 0.121, d.wood)
      }
      if (bauhaus || modern || japan || (nord && !cross)) {
        const width = length * (modern ? 0.912 : bauhaus ? 0.845 : 0.801)
        const count = Math.ceil(width / (japan ? 0.62 : 1.09))
        ribbon(
          b.at(0, bauhaus ? 0.73 : 0.214, 0.039),
          d,
          width,
          bauhaus ? h * 0.489 : h - 0.44,
          count,
          japan ? d.wood : ink,
        )
        if (japan) for (const y of [0.538, 0.85, 1.168]) b.box(0, y, 0.14, width, 0.028, 0.032, d.wood)
        if (modern && side > 0)
          for (let i = 0; i < 5; i++) b.box(-width * 0.415 + i * 0.125, h / 2, 0.181, 0.079, h - 0.21, 0.153, d.wood)
        if (bauhaus) b.box(0, 0.672, 0.121, width + 0.279, 0.115, 0.219, stone)
      } else {
        const n = front ? 2 : Math.max(2, Math.floor(length / 1.95))
        for (let j = 0; j < n; j++) {
          const bay = b.at(front ? (j === 0 ? -1 : 1) * length * 0.307 : ((j - (n - 1) / 2) * length) / n, 0, 0.054)
          if (coast) {
            const width = Math.min(1.15, (length / n) * 0.581)
            bay.shape('arch', 0, h * 0.534, 0.008, width + 0.141, h * 0.742, 1, 0xc39b75)
            bay.shape('arch', 0, h * 0.53, 0.03, width, h * 0.667, 1, d.trim)
            bay.shape('arch', 0, h * 0.512, 0.056, width - 0.137, h * 0.561, 1, k.night ? 0xffe7af : 0x62869b, 'light')
            bay.box(0, h * 0.496, 0.077, 0.044, h * 0.55, 0.045, d.trim)
            for (const edge of sides)
              bay.box(edge * (width / 2 + 0.118), h * 0.433, 0.086, 0.18, h * 0.462, 0.086, d.wood)
            bay.box(0, h * 0.19, 0.068, width + 0.557, 0.108, 0.255, stone)
          } else ribbon(bay.at(0, h * 0.209, 0.024), d, Math.min(1.328, (length / n) * 0.7), h * 0.589, 2, d.trim)
        }
      }
      if (front) {
        porchEntry(b, d, length)
        if (bauhaus) b.box(0, 2.093, 0.385, 1.802, 0.117, 0.994, 0x255b7c)
      }
    }
}

function lodgeRise(width: number, nordic: boolean) {
  return nordic ? Math.min(2.013, width * 0.374) : 1.211
}

// The temporary timber frame uses the same setbacks and eave levels as
// the finished house, including the porch recess on three of the styles.
export function houseFrame(d: HomeDesign) {
  const w = d.width * houseScale,
    z = d.depth * houseScale
  const style = d.look.style
  const depth = z - (style === 'timber' || style === 'riviera' || style === 'minka' ? 0.505 : 0)
  const height = d.level === 1 ? 2.294 : 2.364
  const rise = d.level === 3 ? 2.088 : d.level === 2 ? 1.64 : 0
  const ridge = style === 'nordic' || style === 'timber' ? lodgeRise(w, style === 'nordic') : 0
  return { w, z, depth, height, rise, ridge, eave: rise ? height + 0.196 + rise : height }
}

export function styledHome(k: Builder, d: HomeDesign, cap = k) {
  const style = d.look.style
  const { w, z, depth, height, rise } = houseFrame(d)
  const first = d.level === 1,
    large = d.level === 3,
    japan = style === 'minka',
    modern = style === 'modern',
    bauhaus = style === 'bauhaus'
  const cabin = style === 'timber',
    nord = style === 'nordic',
    coast = style === 'riviera'
  const main = k.at(0, 0, (depth - z) / 2)
  floor(main, d, w, depth, height, true)
  if (cabin || coast || japan) {
    const porch = main.at(0, 0, depth / 2 + 0.537)
    porch.box(0, 0.075, 0, w + 0.26, 0.152, 1.196, coast ? stone : d.wood)
    const width = w + 0.391
    for (const sign of sides) {
      const x = sign * (w / 2 - 0.284)
      porch.box(x, height / 2, 0.413, 0.127, height, 0.143, d.trim)
      if (coast || japan) {
        porch.box(sign * 0.953, height / 2, 0.405, 0.124, height, 0.143, coast ? d.wall : d.wood)
        porch.box(sign * 0.953, 1.71, 0.445, 0.19, 0.29, 0.237, k.night ? 0xffda92 : 0xd3934f, 'light')
      }
      if (cabin) railing(porch.at(sign * (w / 4 + 0.46), 0.14, 0.495), w / 2 - 1.119, d.wood)
    }
    porch.box(0, height - 0.082, 0.43, width, 0.157, 0.178, japan ? d.wood : d.trim)
    const awning = porch.at(0, height + 0.091, 0, 0, 1, 0.139)
    awning.box(0, 0, 0, width, 0.138, 1.46, d.roof)
    if (coast)
      for (let i = 0; i < Math.floor(width / 0.24); i++)
        awning.box(-width / 2 + 0.119 + i * 0.24, 0.084, 0, 0.063, 0.064, 1.438, 0xd77850)
  }
  const upper = !first
  const slab = main.at(0, height, 0)
  let roof = cap.at(0, height, (depth - z) / 2)
  let a = w,
    b = depth
  if (upper) {
    a = w * (modern ? 0.82 : bauhaus ? 0.617 : large ? 0.787 : 0.676)
    b = depth * (modern ? 0.972 : 0.814)
    const dx = (modern || bauhaus ? (w - a) * 0.49 : (w - a) * 0.327) * d.porch
    const dz = modern ? 0.135 : (b - depth) * 0.46
    slabs(slab, w, depth, d.roof, d.wall)
    const top = slab.at(dx, 0.196, dz)
    floor(top, d, a, b, rise, false)
    if (large || modern || bauhaus) {
      const length = modern ? a * 0.656 : w * 0.551
      const balcony = slab.at(dx * 0.85, 0.184, depth / 2 + 0.258)
      balcony.box(0, 0, 0, length, 0.144, 0.842, d.wall)
      railing(balcony.at(0, 0.089, 0.365), length, d.trim)
      for (const side of sides) railing(balcony.at((side * length) / 2, 0.089, 0, PI / 2), 0.733, d.trim)
    }
    roof = roof.at(dx, 0.196 + rise, dz)
  }
  if (bauhaus) {
    slabs(roof, a, b, d.roof, d.wall)
    const stair = roof.at(-0.235 * a, 0.201, -b * 0.127)
    stair.box(0, 0.468, 0, a * 0.38, 0.938, b * 0.575, d.wall)
    ribbon(stair.at(0, 0.346, b * 0.292), d, a * 0.304, 0.439, 3)
    stair.box(0, 0.971, 0, a * 0.42, 0.101, b * 0.633, d.roof)
    railing(roof.at(0, 0.244, b / 2), a, ink)
    roofBed(roof.at(a * 0.382, 0.22, b * 0.161, PI / 2), b * 0.592)
    main.box(w * 0.433, 0.37, depth / 2 + 0.06, 0.375, 0.73, 0.186, 0xdda33c)
  } else if (modern) {
    slabs(roof, a + 0.679, b + 0.52, d.roof, 0xdcd6c8)
    const parasol = roof.at(a * 0.162, 0.221, -b * 0.094)
    for (const sign of sides) parasol.box(sign * a * 0.228, 0.126, 0, 0.119, 0.245, b * 0.608, ink)
    for (let i = -4; i <= 4; i++) parasol.box(0, 0.281, b * i * 0.074, a * 0.499, 0.09, 0.102, d.wood)
    for (let i = -3; i <= 3; i++) main.box(w * 0.454 + i * 0.081, 1.233, depth / 2 + 0.201, 0.059, 2.395, 0.133, d.wood)
  } else if (japan || coast) {
    hip(roof, d, a + (japan ? 0.55 : 0.126), b + (japan ? 0.53 : 0.096), japan ? 0.849 : 1.149)
    if (coast) {
      for (const side of sides) {
        const length = (b + 0.542) / 2
        const panel = roof.at(0, 0.834, (side * length) / 2, 0, 1, side * Math.atan2(1.149, length))
        for (let i = -6; i <= 6; i++)
          panel.box((i * a) / 21, 0.034, 0, 0.049, 0.065, Math.hypot(length, 1.149), 0xc76948)
      }
    }
    if (coast) flue(roof.at(-a * 0.317, 0, -b * 0.233), 1.26, d.wall)
    if (japan) for (const x of sides) roof.box(x * (a / 2 + 0.381), 0.139, 0, 0.146, 0.177, b + 0.994, d.trim)
  } else {
    lodgeRoof(roof, d, a, b, lodgeRise(a, nord), nord)
    if (cabin) flue(roof.at(a * 0.273, -0.026, -b * 0.205), 1.382, 0x8a503d)
  }
}

// The same garden bay is reserved in both scales of the map. All the
// furnishings sit short of the gate and outside the building's footprint.
export function yardFeature(base: Builder, d: HomeDesign) {
  const k = base.at(-d.porch * 3.354, 0.027, 3.943, 0, 0.92)
  const id = d.look.yard,
    wood = 0x845635
  k.shade(0, 0.018, 0, 4.83, 3.132)
  if (id === 'pond') {
    k.shape('disc', 0, 0.087, 0, 1.735, 0.185, 1.052, stone)
    k.shape('disc', 0, 0.175, 0, 1.55, 0.067, 0.838, 0x438c96, 'light')
    for (let i = 0; i < 6; i++) {
      const ang = i * PI * 0.31
      k.orb(1.375 * Math.cos(ang), 0.174, -0.74 * Math.sin(ang), 0.347, 0.316, 0.284, i % 2 ? 0xa4957f : 0x978c72)
    }
    for (let i = 0; i < 3; i++) k.post(0.66 - i * 0.51, 0.214, 0.232 * Math.cos(i * 2), 0.15, 0.021, 0x689753)
    k.orb(-0.44, 0.26, -0.114, 0.107, 0.047, 0.105, 0xffdfd2)
    k.light(0, 0.27, 0, 3.828, 2.635, 0x59bdba)
    return
  }
  k.box(0, 0.067, 0, 3.427, 0.13, 2.198, id === 'firepit' ? stone : 0xb6885e)
  for (let i = -3; i <= 3; i++) k.box(i * 0.42, 0.137, 0, 0.017, 0.01, 2.198, 0x8c6b4e)
  if (id === 'maple') {
    const tree = k.at(-0.856, 0.14, -0.16)
    tree.post(0, 0.903, 0, 0.109, 1.816, 0x654334)
    for (let i = 0; i < 7; i++) {
      const tip = tree.at(0, 0, 0, i * 2.399)
      tip.orb(0.587, 1.837 + i * 0.103, 0, 0.671, 0.501, 0.584, [0xb34427, 0xc85724, 0xc56438][i % 3]!)
    }
    tree.orb(0, 2.425, 0, 0.789, 0.631, 0.728, 0xd17533)
    for (const s of sides) k.box(0.659 + s * 0.612, 0.391, 0, 0.12, 0.497, 0.656, ink)
    k.box(0.659, 0.551, 0, 1.631, 0.114, 0.691, wood)
    for (let i = 0; i < 3; i++) k.box(0.659, 0.701 + i * 0.161, -0.282, 1.631, 0.116, 0.095, wood)
  } else if (id === 'firepit') {
    for (const side of sides) {
      const chair = k.at(side * 1.04, 0.13, 0, (-side * PI) / 2)
      chair.box(0, 0.231, 0, 0.95, 0.387, 0.7, wood)
      chair.box(0, 0.45, 0, 0.939, 0.156, 0.699, stone)
      chair.box(0, 0.615, -0.35, 0.925, 0.571, 0.117, wood)
    }
    k.post(0, 0.307, 0, 0.51, 0.336, 0x938678)
    k.post(0, 0.496, 0, 0.415, 0.057, ink)
    for (let i = 0; i < 4; i++)
      k.shape(
        'ball',
        Math.sin(2 * i) * 0.151,
        0.587,
        Math.cos(i * 2) * 0.158,
        0.14,
        0.315,
        0.134,
        i % 2 ? 0xff9e37 : 0xffcb62,
        'light',
      )
    k.light(0, 0.551, 0, 3.411, 2.816)
  } else {
    const greenhouse = id === 'greenhouse',
      frame = greenhouse ? 0x36554a : wood
    for (const s of sides) {
      for (const e of sides) k.box(s * 1.432, 0.97, e * 0.771, 0.12, 1.949, 0.12, frame)
      k.box(0, 1.907, s * 0.761, 3.287, 0.169, 0.116, frame)
      k.box(s * 1.45, 1.907, 0, 0.106, 0.131, 1.886, frame)
      k.box(s * 1.084, 0.322, 0, 0.492, 0.414, 1.53, 0x985f3f)
      for (let i = 0; i < 4; i++) k.orb(s * 1.078, 0.616, i * 0.356 - 0.523, 0.251, 0.297, 0.232, 0x648849)
      if (greenhouse) {
        k.box(s * 1.429, 0.954, 0, 0.04, 1.785, 1.567, 0x7caa9f)
        const pane = k.at(0, 2.253, s * 0.39, 0, 1, s * 0.611)
        pane.box(0, 0, 0, 3.099, 0.062, 1.099, 0x8fb9b6)
        for (let i = -2; i <= 2; i++) pane.box(i * 0.73, 0.023, 0, 0.076, 0.081, 1.121, frame)
        for (const x of [0.622, 1.181]) {
          k.box(s * x, 0.966, 0.755, 0.554, 1.727, 0.054, k.night ? 0xffe5b0 : 0x87aaa2, 'light')
          k.box(s * (x - 0.279), 0.955, 0.806, 0.052, 1.87, 0.048, frame)
        }
      }
    }
    if (!greenhouse)
      for (let i = -4; i <= 4; i++) {
        k.box(i * 0.351, 2.021, 0, 0.092, 0.135, 2.087, wood)
        for (const end of sides) {
          k.orb(i * 0.345, 2.143, end * 0.815, 0.375, 0.191, 0.341, i % 2 ? 0x648044 : 0x54713c)
          k.orb(
            i * 0.335,
            1.958,
            end * 1.026,
            0.167,
            0.331 + 0.129 * Math.sin(i * 3.9),
            0.131,
            i % 2 ? 0xb69cca : 0x9474aa,
          )
        }
      }
  }
}
