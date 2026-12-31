import * as T from 'three'
import { seedOf } from './identity'
import { Kit, PI, sides, type XYZ } from './kit'
import type { Surfaces } from './surfaces'

// Low, middle and high colours of the original chat portraits. All shapes
// use these same colours front and back, including the folded cap or veil.
const portraits = {
  odysseus:     [0xf82d68, 0xff655d, 0xffc85a],
  penelope:     [0x9e327d, 0xef719f, 0xffc295],
  telemachus:   [0x0487fb, 0x26d4e3, 0xa8ffd6],
  polyphemus:   [0xffab4b, 0xff3d79, 0xfe27d7],
  circe:        [0x6145f7, 0xbe71f7, 0xff9ce8],
  calypso:      [0x00afeb, 0x52dece, 0xaeffcb],
  nausicaa:     [0x9769f2, 0x7eb1fa, 0x88e4ff],
  aeolus:       [0xba8ef2, 0x90d7ff, 0xaaffeb],
  siren:        [0x831acd, 0xfb2aa9, 0xff835d],
  scylla:       [0x0096ea, 0x0fb8c7, 0x65f8bb],
  charybdis:    [0x7c2ced, 0x135ffd, 0x45edff],
  hermes:       [0xff724e, 0xffb44f, 0xffed6b],
  zeus:         [0xff9559, 0xffc859, 0xffef86],
  poseidon:     [0x422ce3, 0x1477fd, 0x3ee7fc],
  athena:       [0x44a7fc, 0xa663f2, 0xfa8eee],
  hera:         [0x60159f, 0xb21aaa, 0xff57a9],
  apollo:       [0xff4a29, 0xff903d, 0xffdf51],
  artemis:      [0x76c7fb, 0xa177fe, 0xacffde],
  aphrodite:    [0xfb2690, 0xff6a88, 0xffc77a],
  hades:        [0x8e30f8, 0x2017bd, 0x397efa],
  persephone:   [0x950b69, 0xf4377c, 0xff9c9b],
  helen:        [0xf637a0, 0xff7984, 0xffbb5b],
  paris:        [0x9663f7, 0x398bf9, 0x29d4e8],
  achilles:     [0xff4927, 0xf72270, 0xff42b3],
  hector:       [0x125de8, 0x06b3ce, 0x65ffe9],
  agamemnon:    [0xd7143b, 0xff5b52, 0xffc555],
  menelaus:     [0xfc206f, 0xff5c76, 0xffb86c],
  cassandra:    [0x12a3c0, 0x40d6b0, 0xb9ffb1],
  patroclus:    [0x9883ff, 0x398bf9, 0x7fdafa],
  'trojan-horse': [0xff218a, 0xfb6183, 0xffbd5e],
} as const
type Character = keyof typeof portraits
const gold = 0xffc249, pearl = 0xfff3db, teal = 0x22d8bd, lilac = 0xae87fa, coral = 0xff554d
const orb = new T.SphereGeometry(1, 24, 16)
const eye = orb.clone()
// A flat upper lid gives the assistants the same half-awake gaze as in chat.
const lid = eye.attributes.position
for (let i = 0; i < lid.count; i++) if (lid.getY(i) > 0) lid.setY(i, 0.03 * lid.getY(i))

function puff(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, color: number, roll = 0) {
  k.at(x, y, z, 0, 1, 0, roll).shape(orb, new T.Matrix4().makeScale(w, h, d), color)
}

// Revolve a soft contour around Y. A narrow tower, broad sunset and
// curved helmet can share a profile without any faceted edges.
function dome(k: Kit, color: number, width: number, height: number, depth: number, floor: number, pointed = false, arch = false) {
  const profile = pointed
    ? [[0, 0], [0.73, 0], [0.96, 0.03], [1, 0.12], [0.86, 0.41], [0.54, 0.76], [0.22, 0.96], [0, 1]]
    : [[0, 0], [0.77, 0], [0.96, 0.025], [1, 0.13], [0.93, 0.48], [0.72, 0.77], [0.41, 0.94], [0, 1]]
  const path = new T.SplineCurve(profile.map(([x, y]) => new T.Vector2(x, y)))
  const geo = new T.LatheGeometry(path.getPoints(28), 40)
  if (arch) {
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const gap = 0.32 * Math.exp(-((p.getX(i) * 3.85) ** 4)) * Math.max(0, 1 - p.getY(i)) ** 3
      p.setY(i, p.getY(i) + gap)
    }
    geo.computeVertexNormals()
  }
  k.shape(geo, new T.Matrix4().makeScale(width, height, depth).setPosition(0, floor, 0), color)
  geo.dispose()
}

// A tapered sweep for curled crests, a bow, garlands and the whirlpool.
function stroke(k: Kit, color: number, points: XYZ[], root: number, tip = root) {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)))
  const segments = points.length * 5
  const shape = new T.TubeGeometry(curve, segments, 1, 12)
  const { position, normal } = shape.attributes
  const pos = new T.Vector3(), n = new T.Vector3()
  for (let i = 0; i <= segments; i++) {
    const r = 1 - T.MathUtils.lerp(root, tip, i / segments)
    for (let j = i * 13; j < i * 13 + 13; j++) {
      pos.fromBufferAttribute(position, j).addScaledVector(n.fromBufferAttribute(normal, j), -r)
      position.setXYZ(j, pos.x, pos.y, pos.z)
    }
  }
  k.shape(shape, new T.Matrix4(), color)
  shape.dispose()
  puff(k, ...points[0]!, root, root, root, color)
  puff(k, ...points[points.length - 1]!, tip, tip, tip, color)
}

function head(k: Kit, role: Character) {
  const [base, , light] = portraits[role]
  const round = (w = 0.319, h = 0.28) => puff(k, 0, 0, 0, w, h, 0.27, base)
  const fruit = (color: number) => {
    puff(k, 0.272, -0.15, 0.146, 0.116, 0.109, 0.11, color)
    puff(k, 0.305, -0.035, 0.148, 0.028, 0.061, 0.036, color === coral ? 0xe42434 : teal, -0.86)
  }
  const veil = (color: number) => {
    puff(k, 0, -0.01, -0.103, 0.335, 0.298, 0.222, color)
    for (const s of sides)
      stroke(k, color, [[s * 0.321, -0.153, -0.044], [s * 0.255, 0.112, -0.009], [s * 0.136, 0.234, 0.028], [0, 0.247, 0.078]], 0.101, 0.061)
  }
  const crown = (size: number) => {
    const c = k.at(0, role === 'helen' ? 0.282 : 0.22, -0.01, 0, size)
    c.ring(0, 0, 0, 0.224, 0.051, gold)
    for (let i = 0; i < 8; i++) {
      const b = c.at(0, 0, 0, i * PI / 4)
      stroke(b, gold, [[0, 0.016, 0.203], [0, i % 2 ? 0.092 : 0.143, 0.244]], 0.071, 0.033)
    }
  }
  const beard = (color: number) => {
    for (const s of [-1, 0, 1]) puff(k, s * 0.164, -0.18 + 0.041 * Math.abs(s), 0.187 - Math.abs(s) * 0.055, 0.148, 0.128, 0.128, color)
  }
  const crest = (color: number) => {
    stroke(k, color, [[0, 0.247, 0], [0.021, 0.364, -0.021], [0.086, 0.408, -0.055], [0.173, 0.411, -0.084]], 0.101, 0.031)
  }
  switch (role) {
    case 'odysseus':
      round()
      dome(k, base, 0.297, 0.275, 0.262, 0.134, true)
      k.ring(0, 0.141, 0, 0.268, 0.03, 0xff9350)
      stroke(k, 0xb74c21, [[-0.364, 0.175, 0], [-0.302, 0.097, 0], [-0.341, -0.045, 0], [-0.294, -0.18, 0], [-0.328, -0.243, 0]], 0.018)
      k.rod([-0.364, 0.175, 0], [-0.328, -0.243, 0], 0.005, gold)
      beard(0xff804b)
      break
    case 'penelope':
    case 'nausicaa':
    case 'helen':
    case 'cassandra':
      round(0.292, 0.271)
      veil(role === 'penelope' ? 0x92d9bd : role === 'helen' ? 0xff7082 : lilac)
      if (role === 'helen') crown(0.6)
      if (role === 'cassandra') {
        stroke(k, teal, [[0.239, -0.166, 0.066], [0.355, -0.178, 0.084], [0.353, -0.011, 0.102]], 0.042)
        stroke(k, gold, [[0.342, 0.021, 0.105], [0.364, 0.094, 0.103], [0.362, 0.178, 0.082]], 0.067, 0.004)
      }
      if (role === 'nausicaa') {
        puff(k, 0.242, -0.136, 0.149, 0.129, 0.094, 0.114, 0xff9254)
        puff(k, 0.243, -0.087, 0.152, 0.123, 0.042, 0.112, pearl)
      }
      if (role === 'penelope') puff(k, 0.265, -0.059, 0.156, 0.045, 0.083, 0.043, pearl, -0.41)
      break
    case 'telemachus':
      dome(k, base, 0.34, 0.525, 0.308, -0.203, true)
      k.rod([-0.26, -0.189, 0.168], [-0.39, 0.286, 0.15], 0.018, gold)
      puff(k, -0.386, 0.251, 0.15, 0.084, 0.148, 0.075, gold, 0.22)
      stroke(k, 0x0eabef, [[0.233, -0.04, 0], [0.456, -0.02, 0]], 0.143, 0.018)
      break
    case 'polyphemus':
      dome(k, base, 0.402, 0.414, 0.308, -0.163)
      puff(k, 0.022, 0.236, 0, 0.068, 0.062, 0.069, base)
      break
    case 'circe':
      round(0.26, 0.216)
      dome(k.at(0, 0, -0.084), base, 0.349, 0.424, 0.264, -0.016, true)
      for (const s of sides)
        stroke(k, base, [[0.267 * s, -0.205, -0.04], [0.149 * s, -0.136, -0.08], [0, -0.192, -0.071]], 0.083, 0.127)
      stroke(k, base, [[-0.299, -0.014, -0.02], [-0.19, 0.147, 0.124], [0, 0.206, 0.182], [0.19, 0.147, 0.124], [0.299, -0.014, -0.02]], 0.052)
      puff(k, 0.256, -0.133, 0.17, 0.113, 0.092, 0.105, 0xe677eb)
      puff(k, 0.256, -0.086, 0.17, 0.102, 0.031, 0.099, 0x67ddff)
      break
    case 'calypso':
      round(0.34, 0.301)
      stroke(k, 0x04b8b4, [[-0.193, 0.209, 0.08], [-0.065, 0.299, 0.087], [0.166, 0.223, 0.105], [0.291, 0.312, 0.086]], 0.081, 0.033)
      for (const i of [-1, 0, 1]) puff(k, 0.284 + i * 0.046, -0.119, 0.145, 0.041, 0.093, 0.039, 0xfc9077, -i * 0.46)
      break
    case 'aeolus':
      round(0.296, 0.225)
      for (const s of sides) {
        puff(k, s * 0.272, 0.039, 0, 0.146, 0.14, 0.169, base)
        puff(k, s * 0.184, -0.123, 0, 0.14, 0.154, 0.163, base)
      }
      puff(k, 0, -0.178, 0, 0.148, 0.146, 0.156, base)
      stroke(k, base, [[0.132, 0.155, 0.029], [-0.073, 0.221, 0.048], [-0.037, 0.365, 0.055], [0.086, 0.371, 0.06], [0.063, 0.296, 0.093]], 0.132, 0.057)
      break
    case 'siren':
    case 'hermes':
      if (role === 'hermes') {
        round(0.294, 0.251)
        dome(k, teal, 0.259, 0.146, 0.239, 0.137)
        k.ring(0, 0.144, 0, 0.242, 0.026, teal)
      } else {
        round(0.225, 0.2)
        dome(k, base, 0.219, 0.299, 0.211, 0.025, true)
        for (const i of [-1, 0, 1]) puff(k, 0.051 * i, -0.215, 0, 0.069, 0.111, 0.077, base, i * 0.52)
      }
      for (const s of sides) for (let j = 0; j < 2; j++)
        puff(k, s * ((role === 'hermes' ? 0.289 : 0.315) - j * 0.017), (role === 'hermes' ? 0.259 : 0.023) - j * 0.076, -0.026,
          role === 'hermes' ? 0.043 : 0.084, (role === 'hermes' ? 0.095 : 0.169) - j * 0.022, 0.084,
          role === 'hermes' ? pearl : 0x20dadf, -s * 0.81)
      break
    case 'scylla':
      round(0.227, 0.243)
      for (const s of sides) for (let j = 0; j < 3; j++)
        puff(k, s * (0.294 - j * j * 0.031), 0.092 - j * 0.143, -0.052, 0.115, 0.148, 0.108, base, s * (j * 0.63 - 0.56))
      puff(k, 0, -0.207, 0, 0.116, 0.137, 0.148, base)
      break
    case 'charybdis':
      puff(k, 0, -0.031, -0.024, 0.326, 0.322, 0.143, 0x3735cf)
      for (let i = 0; i < 3; i++) {
        const curve: XYZ[] = []
        for (let j = 0; j <= 10; j++) {
          const t = j * 0.341, r = 0.085 + 0.022 * j
          curve.push([r * Math.sin(t), r * Math.cos(t), 0.112 - j * 0.01])
        }
        stroke(k.at(0, -0.047, 0, 0, 1, 0, i * PI * 2 / 3 + 0.42), base, curve, 0.063, 0.1)
      }
      puff(k, 0, 0.176, 0.066, 0.278, 0.137, 0.138, base)
      break
    case 'zeus':
      round(0.335, 0.296)
      beard(pearl)
      stroke(k, gold, [[0.343, 0.047, 0.173], [0.278, -0.1, 0.174], [0.385, -0.106, 0.174], [0.285, -0.234, 0.177]], 0.041, 0.019)
      break
    case 'poseidon':
      dome(k, base, 0.324, 0.545, 0.281, -0.226)
      stroke(k, 0x368bf7, [[-0.255, -0.139, 0.134], [-0.173, -0.102, 0.158], [-0.102, -0.152, 0.191],
        [0, -0.095, 0.223], [0.106, -0.15, 0.192], [0.188, -0.103, 0.159], [0.245, -0.148, 0.137]], 0.077)
      stroke(k, 0x119cfb, [[0.334, -0.195, 0.1], [0.334, 0.276, 0.1]], 0.028)
      for (const s of sides)
        stroke(k, 0x119cfb, [[0.311, 0, 0.1], [0.334 + s * 0.091, 0.058, 0.1], [0.334 + s * 0.091, 0.206, 0.1]], 0.025)
      break
    case 'athena':
      round(0.302, 0.24)
      dome(k, base, 0.317, 0.232, 0.272, 0.082)
      stroke(k, 0x5454f7, [[-0.027, 0.258, 0], [0.027, 0.351, -0.033], [0.182, 0.362, -0.069], [0.274, 0.44, -0.098]], 0.079, 0.01)
      for (const s of sides) {
        puff(k, s * 0.255, -0.053, 0.012, 0.075, 0.158, 0.155, base, 0.166 * s)
        stroke(k, 0x965bed, [[0, 0.054, 0.268], [0.151 * s, 0.088, 0.231], [0.277 * s, 0.101, 0.116]], 0.024)
      }
      puff(k, 0, -0.188, 0, 0.139, 0.114, 0.168, base)
      break
    case 'hera':
    case 'apollo':
      if (role === 'hera') {
        round(0.279, 0.242)
        for (const i of [-1, 0, 1]) puff(k, i * 0.222, -0.107 + Math.abs(i) * 0.041, 0, 0.131, 0.14, 0.152, base)
        for (const i of [-1, 0, 1]) puff(k, i * 0.097, 0.2 - Math.abs(i) * 0.022, 0.035, 0.067, 0.078, 0.122, gold)
      } else {
        dome(k, base, 0.376, 0.425, 0.309, -0.161)
        const lyre = k.at(0.292, -0.067, 0.218)
        stroke(lyre, gold, [[-0.079, 0.098, 0], [-0.079, -0.047, 0], [0, -0.081, 0], [0.079, -0.047, 0], [0.079, 0.098, 0]], 0.021)
        for (let j = -1; j <= 1; j++) lyre.cyl(j * 0.038, 0, 0, 0.008, 0.134, gold)
      }
      for (let j = -2; j <= 2; j++) {
        const plume = k.at(0, 0, -0.101, 0, 1, 0, j * 0.68)
        if (role === 'hera') puff(plume, 0, 0.301, 0, 0.118, 0.157, 0.113, 0x6050fa)
        else puff(plume, 0, 0.286, 0, 0.061, 0.106, 0.078, gold)
      }
      break
    case 'artemis': {
      round(0.246, 0.245)
      for (let i = 0; i < 6; i++) puff(k.at(0, 0, 0, 0, 1, 0, i * PI / 3), 0, 0.239, -0.028, 0.139, 0.155, 0.137, base)
      const moon = (i: number): XYZ => [0.119 * Math.sin(i * 0.37), 0.293 - 0.111 * Math.cos(i * 0.37), 0.177]
      for (const s of sides) stroke(k, pearl, [moon(0), moon(s), moon(2 * s), moon(3 * s), moon(4 * s)], 0.039, 0.004)
      stroke(k, pearl, [[0.36, 0.027, 0.101], [0.293, -0.01, 0.12], [0.234, -0.093, 0.122], [0.293, -0.16, 0.12], [0.353, -0.21, 0.101]], 0.015)
      break
    }
    case 'aphrodite':
      round()
      for (const s of sides) puff(k, s * 0.153, 0.127, -0.04, 0.207, 0.211, 0.22, base, -s * 0.57)
      for (const i of [-1, 0, 1]) puff(k, i * 0.175, -0.198, 0.131, 0.119, 0.164, 0.121, lilac, -i * 0.856)
      break
    case 'hades':
      dome(k, base, 0.346, 0.502, 0.285, -0.223, false, true)
      stroke(k, 0x5e39f5, [[0, 0.267, 0], [-0.028, 0.312, 0], [0.016, 0.389, 0], [0, 0.443, 0]], 0.091, 0.007)
      break
    case 'persephone':
      round(0.327, 0.304)
      for (const s of sides) puff(k, -0.198 + s * 0.052, 0.21, 0.037, 0.059, 0.093, 0.094, 0x79dfa0, -s * 0.95)
      fruit(coral)
      break
    case 'paris':
      dome(k, base, 0.34, 0.5, 0.294, -0.219, false, true)
      stroke(k, coral, [[-0.094, 0.164, -0.021], [0.029, 0.265, -0.023], [0.201, 0.295, -0.034], [0.316, 0.23, -0.05]], 0.158, 0.056)
      k.at(0, 0.144, 0, 0, 1, 0, -0.15).ring(0, 0, 0, 0.265, 0.055, coral)
      fruit(0xff945d)
      break
    case 'achilles':
    case 'hector':
    case 'patroclus': {
      const white = role === 'patroclus'
      dome(k, base, 0.33, 0.505, 0.294, -0.212, false, white)
      dome(k, white ? 0x70baf8 : base, 0.335, 0.254, 0.285, 0.066)
      if (white) stroke(k, pearl, [[0, 0.084, -0.284], [0, 0.257, -0.22], [0, 0.327, 0], [0, 0.257, 0.22], [0, 0.074, 0.284]], 0.024)
      else crest(role === 'achilles' ? 0xff8236 : gold)
      for (const s of sides) {
        puff(k, s * 0.257, -0.022, 0.039, 0.081, 0.152, 0.19, base)
        stroke(k, white ? pearl : base, [[0, 0.061, 0.284], [0.149 * s, 0.091, 0.26], [0.318 * s, 0.065, 0.102]], white ? 0.017 : 0.03)
      }
      const shield = k.at((role === 'achilles' ? -1 : 1) * 0.284, -0.109, 0.211, role === 'achilles' ? -0.53 : 0.33)
      puff(shield, 0, 0, 0, 0.14, role === 'hector' ? 0.197 : 0.141, 0.075, white ? pearl : gold)
      if (role !== 'hector') puff(shield, 0, 0, 0.03, 0.117, 0.117, 0.071, base)
      if (white) for (const s of sides) puff(shield, s * 0.021, 0, 0.102, 0.027, 0.044, 0.016, coral, -s * 0.59)
      break
    }
    case 'agamemnon':
      round()
      crown(1)
      beard(0xe93533)
      break
    case 'menelaus':
      round()
      puff(k, -0.174, -0.012, -0.098, 0.204, 0.253, 0.159, 0x17bcac, -0.56)
      crown(0.82)
      break
    case 'trojan-horse':
      round(0.247, 0.279)
      for (const s of sides) {
        puff(k, s * 0.132, 0.266, -0.046, 0.052, 0.116, 0.063, base, -s * 0.256)
        puff(k, s * 0.062, -0.107, 0.386, 0.015, 0.021, 0.014, 0x8b3548)
      }
      puff(k, 0, -0.16, 0.238, 0.17, 0.127, 0.169, base)
      for (let i = 0; i < 4; i++) puff(k, 0, 0.192 - i * 0.107, -0.187, 0.079, 0.125, 0.127, coral)
      break
  }
}

function eyes(k: Kit, role: Character, side: number) {
  const glance = ['odysseus', 'penelope', 'calypso', 'nausicaa', 'charybdis', 'hermes', 'helen', 'paris', 'agamemnon', 'menelaus'].includes(role)
  for (const s of role === 'polyphemus' ? [0] : sides) {
    const socket = k.at(0.091 * s, 0, s ? 0 : 0.013, s * 0.285, s ? 1 : 1.49)
    socket.shape(eye, new T.Matrix4().makeScale(0.081, 0.064, 0.021), 0xfffefa)
    const x = glance ? 0.029 * side : 0.012 * side - s * 0.008
    socket.shape(eye, new T.Matrix4().makeScale(0.028, 0.038, 0.009).setPosition(x, 0, 0.017), 0x282336)
  }
}

const secondary = new Map<number, [T.Color, T.Color]>()
for (const [source, low, high] of [
  [gold, 0xff8d19, 0xffec81], [pearl, 0xffcb96, 0xfffce9], [lilac, 0x7765eb, 0xeabdfa],
  [teal, 0x0894af, 0x82f8c1], [coral, 0xd71b34, 0xff8861], [0x92d9bd, 0xcf79ce, 0xbcffe2],
  [0x6050fa, 0x8031e5, 0x36e9d4], [0x5454f7, 0x5d2adf, 0x30dafa], [0x20dadf, 0x8344ef, 0x45eddb],
  [0xff804b, 0xfc3863, 0xffdc5e], [0x04b8b4, 0x008caa, 0x6bf4c3], [0x368bf7, 0x2d28e8, 0x34d3f0],
] as const) secondary.set(source, [new T.Color(low), new T.Color(high)])

function tint(geometry: T.BufferGeometry, role: Character) {
  const { color, position } = geometry.attributes
  const [base, middle, light] = portraits[role]
  const a = new T.Color(base), b = new T.Color(middle), c = new T.Color(light), draw = new T.Color()
  const horizontal = role === 'polyphemus'
  const reverse = ['telemachus', 'aeolus', 'hermes', 'apollo', 'hector', 'achilles'].includes(role)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i)
    const source = draw.fromBufferAttribute(color, i).getHex()
    if (source === base) {
      const t = T.MathUtils.clamp(0.48 + (horizontal ? 0.31 : 1.32) * y + (horizontal ? 1.27 : reverse ? -0.83 : 0.81) * x, 0, 1)
      if (t <= 0.5) draw.lerpColors(a, b, t * 2)
      else draw.lerpColors(b, c, t * 2 - 1)
    } else {
      const range = secondary.get(source)
      if (!range) continue
      const t = source === 0xff804b || source === 0x368bf7 ? 1.14 + 4.2 * y
        : source === 0x6050fa ? (y - 0.18) * 3.8
        : source === 0x5454f7 ? 0.06 + x * 3.56
        : 0.33 + 1.48 * y + 0.27 * x
      draw.lerpColors(range[0], range[1], T.MathUtils.clamp(t, 0, 1))
    }
    color.setXYZ(i, draw.r, draw.g, draw.b)
  }
}

export function studioFigure(person: { id: string; character: string }, side = 1) {
  const role = Object.hasOwn(portraits, person.character) ? person.character as Character : 'athena'
  const paint = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.56 })
  // Keep each portrait's gradient readable under the town's daylight and warm
  // evening lights. The soft upper rim follows the actual view-space normal.
  paint.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', [
      'float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.1);',
      'float pearl = pow(max(0., dot(normal, normalize(vec3(-.44,.73,.52)))), 22.);',
      'outgoingLight = mix(diffuseColor.rgb, outgoingLight, .43) + .21 * pearl + .105 * rim * (normal.y + 1.);',
      '#include <opaque_fragment>',
    ].join('\n'))
  }
  const surfaces = { paint } as Surfaces
  const mesh = new T.Group()
  const face = Kit.build('studio-face', surfaces, k => head(k, role))
  const gaze = Kit.build('studio-eyes', surfaces, k => eyes(k, role, side))
  const shell = (face.children[0] as T.Mesh).geometry
  const eyesGeometry = (gaze.children[0] as T.Mesh).geometry
  tint(shell, role)
  const swirl = role === 'charybdis'
  const eyeZ = swirl ? 0.197 : role === 'polyphemus' ? 0.276 : role === 'telemachus' ? 0.241 : role === 'apollo' ? 0.286 : 0.259
  face.add(gaze)
  mesh.add(face)
  const seed = seedOf(person.id)
  const phase = (seed % 8192) * PI / 4096
  const tempo = 0.89 + (seed >>> 16) / 285000
  let greeting = -Infinity
  const { sin } = Math
  const { smoothstep, lerp } = T.MathUtils
  function update(seconds: number) {
    const t = tempo * seconds + phase
    const elapsed = seconds - greeting
    const hello = smoothstep(elapsed, 0, 0.53) * (1 - smoothstep(elapsed, 1.15, 1.76))
    const nod = smoothstep(elapsed, 0.62, 0.83) * (1 - smoothstep(elapsed, 0.83, 1.08))
    const blink = t % 4.38
    gaze.scale.y = 1 - 0.95 * smoothstep(blink, 0, 0.08) * (1 - smoothstep(blink, 0.095, 0.21))
    gaze.position.set(0.007 * sin(1.27 * t), swirl ? 0.199 : 0.034, eyeZ)
    face.position.set(-0.04 + 0.024 * sin(0.97 * t), 1.39 + 0.045 * sin(t * 1.97), -0.23 + 0.025 * sin(1.29 * t))
    face.rotation.set(
      lerp(0.05 + 0.048 * sin(1.87 * t), -0.285 + 0.17 * nod, hello),
      PI - side * lerp(0.978 + 0.074 * sin(1.22 * t), 1.93, hello),
      0.032 * sin(t * 1.34) - 0.066 * hello, 'YXZ',
    )
  }
  update(0)
  return {
    mesh,
    center: () => face.getWorldPosition(new T.Vector3()),
    update,
    greet(seconds: number) {
      greeting = seconds
    },
    dispose() {
      mesh.removeFromParent()
      face.removeFromParent()
      shell.dispose()
      eyesGeometry.dispose()
      paint.dispose()
    },
  }
}
