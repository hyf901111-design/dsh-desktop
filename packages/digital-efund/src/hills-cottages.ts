import { entry, flue, hip, railing, ribbon, roofBed, volume } from './hills-architecture'
import type { Builder } from './hills-kit'
import { houseScale, type HomeDesign } from './home-design'
import { PI, sides } from './kit'

const limestone = 0xeee3cd
const brass = 0xb57e3f

// The same roof families recur at each stage of construction, with different
// proportions. A second storey never appears on a starter cabin.
function gable(k: Builder, d: HomeDesign, w: number, depth: number, h: number) {
  const b = k.at(0, 0, 0, PI / 2)
  b.shape('gable', 0, 0, 0, depth + 0.42, h, w + 0.4, d.roof)
  b.box(0, h, 0, depth + 0.5, 0.112, 0.164, d.trim)
  for (const s of sides) {
    b.box(0, 0.007, s * (w / 2 + 0.179), depth + 0.462, 0.125, 0.123, d.trim)
    const face = k.at(0, 0, s * (depth / 2 + 0.222), s < 0 ? PI : 0)
    face.at(0, 0, 0, PI / 2).shape('gable', 0, 0, 0, 0.046, h - 0.046, w + 0.081, d.wall)
    if (h > 0.74) {
      const p = face.at(0, h * 0.383, 0.04, 0, 1, PI / 2)
      p.shape('disc', 0, 0, 0, 0.242, 0.088, 0.242, d.trim)
      p.shape('disc', 0, 0.055, 0, 0.18, 0.045, 0.18, k.night ? 0xffd98b : 0x658c97, 'light')
    }
    for (let i = 1; i <= 3; i++)
      b.box(0, (h * i) / 4, s * (w + 0.401) * (0.5 - i / 8), depth + 0.432, 0.046, 0.045, d.roof)
  }
}

function deck(k: Builder, d: HomeDesign, w: number, z: number) {
  k.box(0, 0.032, 0, w + 0.344, 0.167, z + 0.34, d.trim)
  k.box(0, 0.136, 0, w + 0.494, 0.088, z + 0.49, limestone)
  k.box(0, 0.182, 0, w, 0.041, z, d.roof)
  for (const s of sides) k.box(s * (w / 2 + 0.053), 0.25, 0, 0.084, 0.18, z, d.wall)
}

function roof(k: Builder, d: HomeDesign, w: number, z: number, high: boolean) {
  const h = high ? 0.84 : 1.18
  switch (d.form) {
    case 'tudor':
    case 'alpine':
    case 'craftsman':
      gable(k, d, w, z, d.form === 'alpine' ? h + 0.23 : h)
      if (d.form !== 'tudor') flue(k.at(-d.porch * w * 0.344, 0, -z * 0.27), h + 0.03, d.wood)
      break
    case 'coast':
    case 'winter': {
      k.box(0, 0.033, 0, w + 0.22, 0.174, z + 0.232, d.trim)
      k.shape('vault', 0, 0.115, 0, w / 2 + 0.126, h * 0.788, z + 0.251, d.roof)
      for (const s of sides) {
        const end = k.at(0, 0.103, s * (z * 0.5 + 0.15), s === 1 ? 0 : PI)
        end.shape('vault', 0, 0, 0, w * 0.435, h * 0.66, 0.067, d.trim)
        end.shape('vault', 0, 0, 0.044, w * 0.409, h * 0.575, 0.043, k.night ? 0xffda9a : 0x77a7b7, 'light')
        for (const sign of [-1, 0, 1]) end.box(sign * w * 0.232, h * 0.233, 0.084, 0.062, h * 0.445, 0.067, d.trim)
      }
      for (const i of [-1, 0, 1]) k.shape('vault', 0, 0.118, i * z * 0.364, w / 2 + 0.144, h * 0.801, 0.093, d.trim)
      break
    }
    case 'cantilever':
    case 'roofGarden':
    case 'streamline':
      deck(k, d, w, z)
      if (d.form === 'roofGarden') {
        for (const s of sides) roofBed(k.at(s * (w / 2 - 0.26), 0.211, 0, PI / 2), z - 0.141)
        const sky = k.at(0, 0.231, 0)
        sky.box(0, 0.055, 0, w * 0.49, 0.11, z * 0.69, d.trim)
        for (const s of sides)
          sky.box(s * w * 0.111, 0.118, 0, w * 0.198, 0.026, z * 0.64, k.night ? 0xf9d88c : 0x76a9c3, 'light')
      } else if (d.form === 'streamline') {
        k.shape('disc', 0, 0.29, 0, w * 0.395, 0.201, z * 0.373, limestone)
        k.shape('disc', 0, 0.41, 0, w * 0.322, 0.055, z * 0.299, k.night ? 0xffc77e : 0x67a8aa, 'light')
      } else {
        for (let j = -2; j <= 2; j++) k.box(0.153, 0.276, j * z * 0.133, w * 0.673, 0.126, z * 0.118, 0x394b57)
      }
      break
    case 'sawtooth':
    case 'butterfly': {
      const n = d.form === 'butterfly' ? 2 : 3
      for (let i = 0; i < n; i++) {
        const b = k.at(
          ((w + 0.322) / n) * (i + 0.5 - n * 0.5),
          0,
          0,
          d.form === 'butterfly' && i === 1 ? -PI / 2 : PI / 2,
        )
        b.shape('shed', 0, 0, 0, z + 0.34, h * 0.673, (w + 0.32) / n, d.roof)
        b.box(0, h * 0.675, (-(w + 0.32) / n) * 0.499, z + 0.356, 0.095, 0.127, d.trim)
        b.box(
          0,
          h * 0.389,
          (-(w + 0.32) / n) * 0.501 - 0.017,
          z - 0.298,
          h * 0.414,
          0.045,
          k.night ? 0xffe6a3 : 0x83b2c1,
          'light',
        )
      }
      break
    }
    case 'mansard':
      k.box(0, 0.063, 0, w + 0.302, 0.158, z + 0.297, d.trim)
      k.shape('mansard', 0, 0.11, 0, w + 0.336, h, z + 0.341, d.roof)
      flue(k.at(w * 0.346, 0, -z * 0.279), h + 0.12, d.wood)
      break
    default:
      hip(k, d, w, z, d.form === 'prairie' ? h * 0.51 : h * 0.827)
      if (d.form === 'teaHouse') hip(k.at(0, h * 0.681, 0), d, w * 0.58, z * 0.59, 0.373)
      if (d.form === 'patio' || d.form === 'turret') flue(k.at(w * 0.29, 0, -z * 0.217), h + 0.195, d.wood)
  }
}

function stoop(k: Builder, d: HomeDesign, w: number, level: number) {
  const wide = level === 2 || d.form === 'prairie' || d.form === 'teaHouse'
  const span = wide ? w - 0.674 : 2.22
  k.box(0, 0.05, 0.467, span + 0.162, 0.131, 1.033, d.wood)
  entry(k, d, 1.028)
  if (d.form === 'craftsman' || d.form === 'tudor' || d.form === 'turret')
    gable(k.at(0, 2.19, 0.712), d, 2.112, 1.17, 0.689)
  else k.box(0, 2.202, 0.627, span + 0.298, 0.135, 1.376, d.roof)
  for (const x of sides) {
    k.box(x * (span / 2 - 0.062), 1.117, 0.89, 0.125, 2.157, 0.14, d.trim)
    if (wide) {
      railing(k.at(x * (span / 4 + 0.378), 0.12, 0.891), span / 2 - 0.882, d.trim)
      roofBed(k.at(x * (span / 4 + 0.36), 0.074, 1.108), span / 2 - 1.017, 0.245)
    }
    k.box(x * 0.891, 1.566, 0.244, 0.134, 0.307, 0.147, 0xffdb8b, 'light')
  }
}

export function cottage(k: Builder, d: HomeDesign) {
  const w = d.width * houseScale,
    z = d.depth * houseScale
  const glass = d.form === 'streamline' || d.form === 'roofGarden' || d.form === 'cantilever' || d.form === 'winter'
  const hand = d.porch
  if (d.level === 1) {
    volume(k, d, w, z, 2.27, glass)
    roof(k.at(0, 2.272, 0), d, w, z, false)
    stoop(k.at(0, 0, z / 2), d, w, 1)
    if (d.form === 'alpine' || d.form === 'tudor' || d.form === 'craftsman') {
      for (const s of sides) {
        const frame = k.at(s * (w / 2 - 0.029), 0, 0)
        for (const i of [-1, 0, 1]) frame.box(0, 1.191, i * z * 0.498, 0.171, 2.135, 0.16, d.wood)
      }
    }
    return
  }

  // A garden house wraps a terrace on two sides. Place windows and
  // greenery on the low roof, leaving the porch open to the approach.
  const slender = d.form === 'turret' || d.form === 'mansard' || d.form === 'craftsman'
  const central = d.form === 'prairie' || d.form === 'teaHouse' || d.form === 'villa'
  const upperW = w * (slender ? 0.437 : central ? 0.729 : 0.583)
  const upperZ = z * (slender ? 0.812 : central ? 0.535 : 0.641)
  const offset = central ? 0 : hand * ((w - upperW) * 0.453)
  const dz = -(z - upperZ) * 0.397
  volume(k, d, w, z, 2.251, glass)
  deck(k.at(0, 2.212, 0), d, w, z)
  if (!central) {
    const bay = k.at(hand * (w * 0.5 - 0.784), 0, z / 2 + 0.289)
    bay.box(0, 1.043, 0, 1.781, 2.086, 0.702, d.wall)
    ribbon(bay.at(0, 0.275, 0.35), d, 1.602, 1.646, 3)
    bay.box(0, 2.194, 0, 2.009, 0.205, 1.007, d.wood)
    roofBed(bay.at(0, 2.328, 0.358), 1.794)
  }
  const high = k.at(offset, 2.428, dz)
  // A low villa grows from an attic rather than losing a full storey.
  const loft=['patio','teaHouse','winter','butterfly','prairie','sawtooth'].includes(d.form)
  const rise=loft?.929:1.657
  volume(high, d, upperW, upperZ, rise, !slender && !central, glass ? d.wood : d.wall)
  roof(high.at(0, rise-.003, 0), d, upperW, upperZ, true)
  const balcony = k.at(0, 2.423, z / 2 + 0.018)
  railing(balcony, w - 0.084, d.trim)
  for (const s of sides) railing(balcony.at(s * (w / 2 - 0.08), 0, -(z - upperZ) / 2, PI / 2), z - upperZ, d.trim)
  const trellis = k.at(central ? 0 : -hand * (w / 2 - 1.356), 2.417, central ? 1.543 : -0.35)
  const porchW = central ? 3.976 : 1.956,
    porchZ = central ? 1.201 : 2.46
  for (const s of sides)
    for (const end of sides) trellis.box((s * porchW) / 2, 0.74, (end * porchZ) / 2, 0.086, 1.48, 0.09, d.wood)
  for (let i = 0; i < 7; i++) trellis.box(porchW * (i / 6 - 0.5), 1.51, 0, 0.117, 0.114, porchZ + 0.279, d.wood)
  for (const s of sides) trellis.box(0, 1.412, (s * porchZ) / 2, porchW + 0.17, 0.113, 0.107, brass)
  roofBed(trellis.at(0, 0, porchZ / 2), porchW - 0.16)
  stoop(k.at(0, 0, z / 2), d, w * 0.652, 2)
}
