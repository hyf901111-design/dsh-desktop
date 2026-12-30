import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Kit, PI, sides, TAU, type XYZ } from './kit'
import type { Surfaces } from './surfaces'
import type { Look } from './identity'
import { modernHair } from './hairstyles'

const midnight = 0x202837,
  brass = 0xf6c584
const tint = (c: number, f: number) => new T.Color(c).multiplyScalar(f).getHex()
const matrix = new T.Matrix4()

// Hand-cut planar silhouettes. All clothing faces and the curved jaw share
// the same local +Z as the joints, even when the camera circles to the back.
function triangles(k: Kit, points: XYZ[], color: number) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3))
  geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(points.length * 2), 2))
  geo.computeVertexNormals()
  k.shape(geo, matrix, color)
  geo.dispose()
}
function fabric(k: Kit, points: XYZ[], color: number) {
  const list: XYZ[] = []
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[0], points[i], points[i + 1]]
    const front = (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0])
    list.push(a, front ? b : c, front ? c : b)
  }
  triangles(k, list, color)
}

type Profile = [number, number, number, number?]
function shape(k: Kit, rows: Profile[], color: number, count = 12, flat = 0.92) {
  const vertices: XYZ[] = []
  const profile = rows.map(([y, w, d, center = 0]) =>
    Array.from({ length: count }, (_, j): XYZ => {
      const theta = (TAU * (j + 0.5)) / count
      return [w * Math.sin(theta), y, center + d * Math.min(flat, Math.cos(theta))]
    }),
  )
  for (let i = 1; i < profile.length; i++)
    for (let j = 0; j < count; j++) {
      const a = profile[i - 1],
        b = profile[i],
        u = (j + 1) % count
      vertices.push(a[j], a[u], b[j], a[u], b[u], b[j])
      if (i === 1) vertices.push([0, rows[0][0], 0], a[u], a[j])
      if (i === profile.length - 1) vertices.push([0, rows[i][0], 0], b[j], b[u])
    }
  triangles(k, vertices, color)
}

// A tapered lock follows a curved centreline. The two planes across
// its crest pick up the key light without smooth, balloon-like highlights.
function lock(k: Kit, rows: Array<[number, number, number, number, number]>, color: number) {
  const points: XYZ[] = []
  const edges = rows.map(([x, y, z, w, h], i) => {
    const a = rows[Math.max(i - 1, 0)],
      b = rows[Math.min(i + 1, rows.length - 1)]
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
    return Array.from({ length: 7 }, (_, j): XYZ => {
      const t = (TAU * j) / 7
      return [
        x - Math.sin(angle) * w * Math.cos(t),
        y + Math.cos(angle) * w * Math.cos(t),
        z + h * Math.sin(t),
      ]
    })
  })
  for (let i = 1; i < edges.length; i++)
    for (let j = 0; j < 7; j++) {
      const next = (j + 1) % 7,
        prev = edges[i - 1],
        end = edges[i]
      points.push(prev[j], prev[next], end[j], prev[next], end[next], end[j])
    }
  triangles(k, points, color)
}

function head(k: Kit, a: Look) {
  const { skin, hair, face } = a
  const chin = [0.09, 0.105 + a.cut * 0.004, 0.139, 0.059, 0.081, 0.07][face]
  const jaw = [0.207, 0.222, 0.237, 0.183, 0.194, 0.199][face]
  const length = face === 4 ? 0.034 : face === 3 ? 0.009 : 0
  shape(
    k,
    [
      [-0.224 - length, chin, 0.118, 0.041],
      [-0.202 - length * 0.71, chin + 0.057, 0.165, 0.03],
      [-0.133 - length * 0.34, jaw, 0.222, 0.016],
      [-0.064, face === 5 ? 0.261 : face === 4 ? 0.228 : 0.246, 0.239, 0.01],
      [0.052, 0.255, 0.246, 0.005],
      [0.153, face === 3 ? 0.26 : face === 5 ? 0.221 : 0.247, 0.238],
      [0.242, 0.199, 0.189],
    ],
    skin,
    14,
    0.913,
  )
  for (const i of sides) {
    k.ellipsoid(i * 0.249, -0.022, -0.001, 0.046, 0.079, 0.049, skin, undefined, true)
    k.ellipsoid(i * 0.267, -0.025, 0.016, 0.022, 0.034, 0.027, tint(skin, 0.72))
    if (a.earrings) k.ellipsoid(i * 0.268, -0.079, 0.028, 0.021, 0.033, 0.023, brass)
    const cheek = new T.Color(skin).lerp(new T.Color(0xcc6547), a.gender === 1 ? 0.41 : 0.21).getHex()
    // Paint onto the cheek plane rather than attaching spheres to the face.
    const cheekAt = (x: number, y: number): XYZ => [i * x, y, 0.231 - 0.313 * (x - 0.056)]
    if (a.gender === 1 || a.trim !== 1)
      fabric(
        k,
        [
          cheekAt(0.095, -0.054),
          cheekAt(0.11, -0.045),
          cheekAt(0.142, -0.046),
          cheekAt(0.151, -0.053),
          cheekAt(0.137, -0.062),
          cheekAt(0.11, -0.062),
        ],
        cheek,
      )
    if (a.freckles)
      for (let j = 0; j < 3; j++) {
        const [x, y, z] = cheekAt(0.109 + j * 0.013, -0.053 - (j % 2) * 0.005)
        k.ellipsoid(x, y, z + 0.0015, 0.0054, 0.0054, 0.003, tint(skin, 0.34))
      }
  }
  k.ellipsoid(0, -0.032, 0.228, 0.028, 0.034, 0.026, tint(skin, 0.98), undefined, true)
  k.ellipsoid(0, -0.055, 0.233, 0.019, 0.006, 0.012, tint(skin, 0.69))
  if (a.beard) {
    for (const i of sides) {
      k.at(i * 0.086, -0.091, 0.221, 0, 1, 0, -i * 0.26).ellipsoid(0, 0, 0, 0.1, 0.029, 0.027, hair)
      k.ellipsoid(i * 0.184, -0.108, 0.103, 0.046, 0.084, 0.072, hair)
    }
    shape(
      k,
      [
        [-0.239, 0.109, 0.131, 0.025],
        [-0.197, 0.171, 0.176, 0.031],
        [-0.151, 0.22, 0.224, 0.012],
      ],
      hair,
    )
  }
  hairstyle(k, a)
  if (a.glasses) frames(k, a)
}

function hairstyle(k: Kit, a: Look) {
  const { long, style, hair } = a
  // Layered, faceted locks retain distinct silhouettes at full-room scale.
  const tuft = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roll: number,
    gain = 1,
    yaw = 0,
    detail = false,
  ) => {
    k.at(x, y, z, yaw, 1, 0, roll).ellipsoid(0, 0, 0, w, h, d, tint(hair, gain), undefined, detail)
  }
  if (a.haircut >= 8) return modernHair(k, a, tuft, lock)
  tuft(0, 0.171, -0.047, 0.294, 0.201, 0.277, 0, 1, 0, true)
  tuft(0, 0.031, -0.119, 0.271, 0.232, 0.193, 0, 0.79, 0, true)
  for (const i of sides) {
    tuft(i * 0.234, 0.095, -0.015, 0.062, 0.149, 0.194, i * 0.17, 0.88, 0, true)
    tuft(i * 0.239, 0.044, 0.103, 0.042, 0.107, 0.059, i * 0.035, 0.72)
  }
  if (long && (style === 0 || style === 3)) {
    for (let j = -3; j <= 3; j++) {
      const angle = j * 0.413
      tuft(
        Math.sin(angle) * 0.233,
        -0.051,
        -Math.cos(angle) * 0.193 - 0.043,
        0.114,
        style === 3 ? 0.325 : 0.247,
        0.104,
        j * 0.035,
        0.86 + 0.1 * (j % 2),
        angle,
        true,
      )
    }
    for (const i of sides)
      tuft(i * 0.236, -0.062, 0.087, 0.065, style === 3 ? 0.256 : 0.192, 0.093, i * 0.11, 1, i * 0.09, true)
  } else if (long) {
    const bun = style === 1
    tuft(0.009, bun ? 0.304 : 0.144, -0.226, 0.151, bun ? 0.162 : 0.14, 0.146, 0.1, 1.1, 0, true)
    k.cyl(0.008, bun ? 0.255 : 0.097, -0.239, 0.126, 0.038, a.tie)
    if (bun) {
      k.at(0.019, 0.354, -0.228, 0.12, 1, 0.12, 0.35).ellipsoid(
        0,
        0,
        0,
        0.137,
        0.106,
        0.132,
        tint(hair, 1.35),
      )
      k.rod([-0.14, 0.251, -0.3], [0.148, 0.302, -0.27], 0.012, brass)
      k.ellipsoid(0.157, 0.305, -0.27, 0.025, 0.025, 0.025, brass)
    }
  }
  if (style === 3 && !long) {
    for (let j = 0; j < 11; j++) {
      const angle = (j * TAU) / 11
      tuft(
        Math.sin(angle) * 0.21,
        0.213 + 0.017 * (j % 3),
        Math.cos(angle) * 0.192,
        0.106,
        0.114,
        0.105,
        j,
        1 + 0.08 * (j % 3),
        angle,
        true,
      )
    }
  } else if (style === 2) {
    for (let j = -2; j <= 2; j++)
      tuft(
        j * 0.091,
        0.238 - 0.013 * Math.abs(j),
        0.141 + 0.009 * j,
        0.096,
        0.124,
        0.155,
        -0.44,
        0.89 + 0.12 * (j + 2),
        j * 0.15,
        true,
      )
  } else if (style === 1) {
    for (const i of sides) {
      tuft(0.114 * i, 0.213, 0.154, 0.17, 0.105, 0.135, -0.49 * i, 1.18, 0.03 * i, true)
      tuft(0.206 * i, 0.133, 0.136, 0.064, 0.139, 0.096, i * 0.3, 1.08)
    }
  } else {
    tuft(-0.058, 0.233, 0.172, 0.228, 0.111, 0.141, 0.242, 1.23, 0, true)
    tuft(-0.177, 0.191, 0.171, 0.124, 0.074, 0.117, 0.58, 0.95, -0.2, true)
    tuft(0.165, 0.217, 0.156, 0.108, 0.095, 0.117, -0.51, 1.07, 0.35, true)
    tuft(0.007, 0.285, 0.177, 0.166, 0.071, 0.116, 0.17, 1.38)
  }
  if (style === 0) {
    lock(
      k,
      [
        [0.15, 0.234, 0.099, 0.004, 0.01],
        [0.073, 0.257, 0.203, 0.066, 0.063],
        [-0.096, 0.215, 0.238, 0.069, 0.055],
        [-0.177, 0.162, 0.215, 0.043, 0.038],
        [-0.224, 0.088, 0.169, 0.003, 0.004],
      ],
      tint(hair, 1.37),
    )
    lock(
      k,
      [
        [0.11, 0.267, 0.128, 0.004, 0.01],
        [0.163, 0.241, 0.194, 0.046, 0.055],
        [0.204, 0.194, 0.173, 0.04, 0.037],
        [0.225, 0.121, 0.164, 0.003, 0.006],
      ],
      tint(hair, 1.19),
    )
  } else if (style === 1) {
    for (const i of sides)
      lock(
        k,
        [
          [0.009 * i, 0.295, 0.126, 0.012, 0.015],
          [0.063 * i, 0.239, 0.216, 0.053, 0.06],
          [0.172 * i, 0.176, 0.196, 0.052, 0.05],
          [0.23 * i, 0.092, 0.147, 0.025, 0.034],
          [0.218 * i, 0.018, 0.153, 0.003, 0.004],
        ],
        tint(hair, i > 0 ? 1.26 : 1.15),
      )
  } else if (style === 2) {
    for (let j = -1; j < 2; j++)
      lock(
        k,
        [
          [j * 0.094 + 0.07, 0.314, 0.11, 0.005, 0.005],
          [j * 0.093 + 0.054, 0.272, 0.221, 0.044, 0.058],
          [j * 0.093, 0.199, 0.251, 0.04, 0.039],
          [j * 0.089 - 0.075, 0.126, 0.229, 0.003, 0.005],
        ],
        tint(hair, 1.3 + j * 0.12),
      )
  } else if (long) {
    lock(
      k,
      [
        [0.145, 0.272, 0.13, 0.003, 0.006],
        [0.025, 0.245, 0.219, 0.049, 0.079],
        [-0.124, 0.201, 0.226, 0.046, 0.056],
        [-0.196, 0.114, 0.179, 0.004, 0.006],
      ],
      tint(hair, 1.32),
    )
    k.rod([0.167, 0.132, 0.219], [0.24, 0.092, 0.16], 0.009, brass)
    k.rod([0.17, 0.152, 0.22], [0.239, 0.109, 0.161], 0.006, brass)
  }
}

function frames(k: Kit, a: Look) {
  const type = a.glasses
  const wire = [midnight, midnight, 0x61432f, 0xe2b35c, 0x853e49, 0x374152][type]
  for (const i of sides) {
    const f = k.at(i * 0.102, 0.018, 0.254, -i * 0.055)
    const points: XYZ[] =
      type === 2 || type === 3
        ? Array.from(
            { length: 16 },
            (_, j): XYZ => [
              0.077 * Math.sin((j * TAU) / 16),
              (type === 3 ? 0.057 : 0.067) * Math.cos((j * TAU) / 16),
              0,
            ],
          )
        : type === 4
          ? [
              [-0.072 * i, 0.042, 0],
              [0.014 * i, 0.058, 0],
              [0.096 * i, 0.069, 0],
              [0.07 * i, -0.016, 0],
              [0.038 * i, -0.045, 0],
              [-0.038 * i, -0.048, 0],
              [-0.067 * i, -0.023, 0],
            ]
          : [
              [-0.066, 0.057, 0],
              [0.066, 0.057, 0],
              [0.081, 0.043, 0],
              [0.076, -0.035, 0],
              [0.058, -0.055, 0],
              [-0.058, -0.055, 0],
              [-0.076, -0.035, 0],
              [-0.081, 0.043, 0],
            ]
    for (const [j, p] of points.entries()) {
      if (type === 5 && j >= 3 && j <= 5) continue
      const weight = type === 3 ? 0.0049 : (p[1] > 0.04 ? 0.009 : 0.0065) * (type === 4 ? 1.25 : 1)
      f.rod(p, points[(j + 1) % points.length], weight, wire)
    }
    f.rod(
      [0.074 * i, 0.04, 0.002],
      [0.16 * i, 0.042, -0.246],
      type === 3 ? 0.005 : 0.009,
      type >= 3 ? wire : midnight,
    )
    if (type !== 3) f.box(0.069 * i, 0.048, 0.011, 0.024, 0.011, 0.008, brass)
  }
  k.box(0, 0.032, 0.258, 0.057, type === 3 ? 0.009 : 0.014, 0.016, type > 2 ? wire : midnight)
}

// Light shirts need dark piping. Darker wool uses ivory ribbing instead.
function contrast(color: number) {
  return new T.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? 0x31435b : 0xf8edd7
}

function polo(k: Kit, a: Look) {
  const trim = contrast(a.jacket)
  shape(k, [[0.478, 0.159, 0.14], [0.521, 0.122, 0.12], [0.545, 0.1, 0.104]], tint(a.jacket, 0.75))
  for (const s of sides) {
    const collar: XYZ[] = [[s * 0.01, 0.471, 0.171], [s * 0.086, 0.386, 0.165],
      [s * 0.151, 0.481, 0.138], [s * 0.095, 0.54, 0.114]]
    fabric(k, collar, tint(a.jacket, 1.4))
    k.rod(collar[1], collar[2], 0.01, trim)
    k.rod(collar[0], collar[1], 0.009, trim)
  }
  k.box(0, 0.399, 0.149, 0.045, 0.157, 0.014, tint(a.jacket, 0.62))
  for (const y of [0.349, 0.399, 0.449]) k.ellipsoid(0, y, 0.163, 0.009, 0.009, 0.006, trim)
  // A small embroidered leaf, placed off the placket.
  k.at(0.124, 0.331, 0.136, 0, 1, 0, -0.65).ellipsoid(0, 0, 0, 0.013, 0.029, 0.008, trim)
}

function varsity(k: Kit, a: Look, width: number) {
  const { jacket: coat } = a
  const trim = contrast(coat)
  shape(k, [[0.47, 0.158, 0.14], [0.518, 0.122, 0.124], [0.545, 0.114, 0.109]], coat)
  shape(k, [[0.49, 0.148, 0.141], [0.503, 0.14, 0.136]], trim)
  shape(k, [[-0.016, width + 0.011, 0.162], [-0.003, width + 0.011, 0.163]], trim)
  k.box(0, 0.242, 0.149, 0.04, 0.5, 0.015, tint(coat, 0.72))
  for (let i = 0; i < 6; i++) k.ellipsoid(0, 0.041 + i * 0.081, 0.16, 0.012, 0.012, 0.008, trim)
  for (const s of sides) k.rod([s * 0.091, 0.183, 0.144], [s * 0.164, 0.087, 0.101], 0.012, trim)
  // Chenille letter patch.
  const patch = k.at(0.126, 0.346, 0.139, 0.32)
  patch.box(-0.036, 0, 0, 0.023, 0.106, 0.011, trim)
  for (const y of [-0.044, 0, 0.044]) patch.box(0, y, 0, y === 0 ? 0.058 : 0.086, 0.021, 0.012, trim)
}

function argyle(k: Kit, a: Look, width: number) {
  const trim = contrast(a.jacket)
  const light = new T.Color(a.jacket).lerp(new T.Color(trim), 0.42).getHex()
  const dark = tint(a.jacket, 0.43)
  // Bend each motif around the torso. Its side corners sit closer to the
  // body axis than the centre, keeping the diamonds on the knit on rotation.
  for (let row = 0; row < 3; row++) {
    for (let col = -1; col <= 1; col++) {
      const x = (col + (row === 1 ? 0 : 0.5)) * 0.129
      if (x > 0.18) continue
      const y = 0.122 + row * 0.077
      const point = (u: number, v: number): XYZ => [u, v, 0.16 - 0.072 * (u / width) ** 2]
      const north = point(x, y + 0.072), south = point(x, y - 0.072)
      for (const s of sides) fabric(k, [north, point(x + s * 0.061, y), south], row === 1 ? light : dark)
    }
  }
  for (const s of sides) {
    k.rod([s * 0.146, 0.483, 0.137], [0, 0.243, 0.162], 0.015, dark)
    k.rod([s * 0.128, 0.486, 0.147], [0, 0.27, 0.169], 0.007, light)
  }
  shape(k, [[0.007, width + 0.013, 0.162], [0.021, width + 0.013, 0.163]], light)
}

function trench(k: Kit, a: Look, width: number) {
  const shade = tint(a.jacket, 0.61), seam = tint(a.jacket, 1.42)
  // Short split hem stays above the thighs when seated.
  shape(k, [[-0.119, width + 0.037, 0.184], [-0.027, width + 0.025, 0.168],
    [0.094, width + 0.007, 0.16]], a.jacket)
  shape(k, [[0.436, 0.194, 0.144], [0.517, 0.158, 0.132], [0.546, 0.146, 0.129]], shade)
  fabric(k, [[0, 0.338, 0.165], [-0.103, 0.509, 0.15], [0.103, 0.509, 0.15]], a.shirt)
  for (const s of sides) {
    fabric(k, [[s * 0.008, 0.298, 0.171], [s * 0.19, 0.404, 0.117], [s * 0.119, 0.446, 0.157],
      [s * 0.183, 0.472, 0.121], [s * 0.118, 0.536, 0.141]], seam)
    k.rod([s * 0.121, 0.446, 0.16], [s * 0.18, 0.472, 0.132], 0.008, shade)
    k.box(s * 0.18, 0.481, 0.069, 0.119, 0.027, 0.091, shade)
    for (const y of [0.194, 0.276]) k.ellipsoid(s * 0.082, y, 0.152, 0.018, 0.018, 0.011, 0x513320)
    k.rod([s * 0.111, 0.037, 0.153], [s * 0.192, -0.03, 0.107], 0.012, shade)
  }
  shape(k, [[0.084, width + 0.014, 0.17], [0.143, width + 0.007, 0.166]], shade)
  k.box(0, 0.114, 0.164, 0.09, 0.055, 0.018, brass)
  k.box(0, 0.114, 0.176, 0.063, 0.032, 0.01, shade)
}

function jacket(k: Kit, a: Look, displayOnly: boolean) {
  const tailored = a.gender === 1
  const w = tailored ? 0.208 : a.gender === 0 ? 0.224 : 0.216
  const { jacket: coat, shirt, tie, outfit } = a
  const dark = tint(coat, 0.62),
    edge = tint(coat, 1.27)
  const business = outfit < 2
  const knit = outfit === 2 || outfit === 8
  if (!displayOnly) k.cyl(0, 0.571, 0, 0.09, 0.135, tint(a.skin, 0.93))
  shape(
    k,
    [
      [business ? -0.063 : -0.028, w + 0.009, 0.157],
      [0.115, w - 0.019, 0.149],
      [0.237, w - 0.006, 0.157],
      [0.4, w + 0.027, 0.153],
      [0.472, w + 0.017, 0.138],
      [0.503, 0.16, 0.117],
      [0.514, 0.115, 0.106],
    ],
    coat,
    12,
  )
  // A fitted collar continues around the back. The exposed front panels
  // stand just clear of the coat from the lapels down to the hem.
  if (business || knit)
    shape(
      k,
      [
        [0.455, 0.144, 0.143],
        [0.502, 0.138, 0.14],
        [0.536, 0.115, 0.111],
      ],
      shirt,
    )
  if (!business && outfit !== 9) {
    shape(
      k,
      [
        [-0.03, w + 0.01, 0.158],
        [0.019, w + 0.009, 0.16],
        [0.033, w + 0.004, 0.158],
      ],
      dark,
    )
  }
  if (business || knit) {
    fabric(
      k,
      [
        [0, knit ? 0.267 : 0.165, 0.163],
        [-0.135, 0.496, 0.152],
        [0.135, 0.496, 0.152],
      ],
      shirt,
    )
    for (const i of sides) {
      if (business) {
        fabric(
          k,
          [
            [i * 0.008, 0.157, 0.168],
            [i * 0.173, 0.381, 0.143],
            [i * 0.134, 0.409, 0.153],
            [i * 0.165, 0.43, 0.135],
            [i * 0.114, 0.503, 0.146],
          ],
          edge,
        )
        k.box(i * 0.145, 0.148, 0.14, 0.092, 0.022, 0.013, dark)
      }
      fabric(
        k,
        [
          [0, 0.466, 0.177],
          [i * 0.074, 0.402, 0.175],
          [i * 0.111, 0.502, 0.151],
          [i * 0.061, 0.531, 0.132],
        ],
        shirt,
      )
    }
    if (outfit === 8) argyle(k, a, w)
    else if (knit) {
      for (const i of sides) k.rod([i * 0.134, 0.477, 0.152], [0, 0.253, 0.168], 0.013, edge)
    }
    if (!tailored && outfit === 1) {
      fabric(
        k,
        [
          [0, 0.172, 0.173],
          [0.036, 0.258, 0.172],
          [0.019, 0.43, 0.172],
          [-0.019, 0.43, 0.172],
          [-0.036, 0.258, 0.172],
        ],
        tie,
      )
      k.at(0, 0.446, 0.169, 0, 1, 0, PI / 4).box(0, 0, 0, 0.055, 0.055, 0.021, tie)
    }
    if (tailored && business) {
      k.at(0, 0.46, 0.181, 0, 1, 0, PI / 4).box(0, 0, 0, 0.057, 0.057, 0.04, tie)
      fabric(
        k,
        [
          [0.012, 0.46, 0.182],
          [-0.093, 0.343, 0.187],
          [-0.033, 0.359, 0.186],
        ],
        tie,
      )
    }
    if (business) {
      k.box(0, 0.048, 0.145, 0.009, 0.214, 0.009, dark)
      for (let i = 0; i < 2; i++) k.ellipsoid(0.017, 0.055 + i * 0.073, 0.15, 0.013, 0.013, 0.009, brass)
    }
  } else if (outfit === 4) {
    // The hood drapes behind the collar, with two drawstrings at the chest.
    k.ellipsoid(0, 0.427, -0.143, 0.236, 0.152, 0.105, dark, undefined, true)
    k.ellipsoid(0, 0.492, -0.086, 0.216, 0.084, 0.151, coat, undefined, true)
    for (const i of sides) {
      k.at(0.107 * i, 0.489, 0.041, 0, 1, 0, 0.41 * i).ellipsoid(
        0,
        0,
        0,
        0.117,
        0.069,
        0.127,
        edge,
        undefined,
        true,
      )
      k.rod([0.05 * i, 0.474, 0.163], [0.061 * i, 0.292 + i * 0.028, 0.172], 0.009, shirt)
      k.cyl(0.061 * i, 0.286 + i * 0.028, 0.172, 0.011, 0.026, brass)
      k.rod([i * 0.13, 0.08, 0.125], [i * 0.094, 0.173, 0.159], 0.009, dark)
    }
    fabric(
      k,
      [
        [-0.158, 0.05, 0.123],
        [-0.094, 0.176, 0.161],
        [0.094, 0.176, 0.161],
        [0.158, 0.05, 0.123],
        [0, 0.04, 0.16],
      ],
      edge,
    )
  } else if (outfit === 5) {
    // Follow the changing radius of the torso rather than floating stripes.
    const stripe = new T.Color(coat).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6 ? 0x31435b : 0xf8edd7
    for (let j = 0; j < 5; j++) {
      const y = 0.076 + 0.072 * j
      const band = (y: number): Profile => {
        const width =
          y < 0.115
            ? 0.009 - (y + 0.028) * 0.196
            : y < 0.237
              ? -0.019 + (y - 0.115) * 0.107
              : -0.006 + (y - 0.237) * 0.202
        const depth =
          y < 0.115
            ? 0.157 - (y + 0.028) * 0.056
            : y < 0.237
              ? 0.149 + (y - 0.115) * 0.065
              : 0.157 - (y - 0.237) * 0.025
        return [y, w + width + 0.003, depth + 0.003]
      }
      shape(k, [band(y), band(y + 0.031)], stripe)
    }
    shape(
      k,
      [
        [0.485, 0.177, 0.133],
        [0.52, 0.128, 0.117],
        [0.529, 0.104, 0.098],
      ],
      dark,
    )
  } else if (outfit === 6) polo(k, a)
  else if (outfit === 7) varsity(k, a, w)
  else if (outfit === 9) trench(k, a, w)
  else {
    shape(
      k,
      [
        [0.457, 0.168, 0.151],
        [0.505, 0.149, 0.144],
        [0.532, 0.138, 0.135],
      ],
      edge,
    )
    k.box(0, 0.226, 0.149, 0.02, 0.449, 0.016, dark)
    k.box(0, 0.412, 0.162, 0.021, 0.053, 0.009, brass)
  }
  // ID on a slim ribbon, with a colour block in lieu of tiny lettering.
  if (outfit === 3 || outfit === 0) {
    for (const i of sides) {
      k.rod([i * 0.107, 0.498, 0.117], [i * 0.108, 0.427, 0.175], 0.008, 0x273e5a)
      k.rod([i * 0.108, 0.427, 0.175], [0.04, 0.239, 0.184], 0.008, 0x273e5a)
    }
    const badge = k.at(0.04, 0.176, 0.184, 0, 1, 0, -0.079)
    badge.box(0, 0, 0, 0.098, 0.132, 0.016, shirt)
    badge.box(0, 0.048, 0.01, 0.098, 0.026, 0.009, tie)
    badge.box(0, 0.067, 0.01, 0.033, 0.021, 0.02, brass)
    badge.box(0, -0.006, 0.012, 0.043, 0.03, 0.009, midnight)
  } else if (business) {
    k.box(0.153, 0.293, 0.142, 0.083, 0.014, 0.014, dark)
    k.box(0.15, 0.314, 0.145, 0.064, 0.024, 0.009, shirt)
    k.ellipsoid(-0.146, 0.36, 0.151, 0.016, 0.018, 0.011, brass)
  } else if (outfit < 6) {
    k.rod([0.125, 0.388, 0.14], [0.151, 0.388, 0.133], 0.01, brass)
  }
}

// Rigid skinning combines a whole articulated figure into one draw. Geometry
// is authored in the local frame of each joint and is never rebuilt per pose.
export function sculpt(
  style: Look,
  surfaces: Surfaces,
  material: T.MeshStandardMaterial,
  crop: 'head' | 'outfit' | 'full' = 'full',
  mascot?: { head(k: Kit): void; eyes(k: Kit): void },
) {
  const outfitOnly = crop === 'outfit'
  const shortSleeves = style.outfit === 6
  const varsitySleeves = style.outfit === 7
  const sleeve = style.outfit === 8 ? style.shirt : varsitySleeves ? contrast(style.jacket) : style.jacket
  const sneakers = shortSleeves || varsitySleeves || style.outfit === 3
  const bones: T.Bone[] = [],
    geometries: T.BufferGeometry[] = []
  function part(name: string, paint: (k: Kit) => void) {
    // Studio mascots have their own silhouettes, but share the gaze and blink joints.
    if (mascot && (name === 'pony' || name === 'brows' || name === 'mouth')) return new T.Bone()
    // Portraits have the very same facial joints, without any torso or props.
    if (outfitOnly && !['suit', 'sleeve', 'cuff'].includes(name)) return new T.Bone()
    if (outfitOnly && shortSleeves && name === 'cuff') return new T.Bone()
    if (crop === 'head' && !['head', 'pony', 'brows', 'blink', 'mouth'].includes(name)) return new T.Bone()
    const group = Kit.build(name, surfaces, paint)
    const mesh = group.children[0] as T.Mesh
    const geom = mesh.geometry
    const n = geom.getAttribute('position').count
    const index = new Uint16Array(n * 4),
      weight = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      index[4 * i] = bones.length
      weight[4 * i] = 1
    }
    geom.setAttribute('skinIndex', new T.BufferAttribute(index, 4))
    geom.setAttribute('skinWeight', new T.BufferAttribute(weight, 4))
    geometries.push(geom)
    const bone = new T.Bone()
    bone.name = name
    bones.push(bone)
    return bone
  }
  const body = part('suit', (k) => jacket(k, style, outfitOnly))
  const pelvis = part('belt', (k) => {
    k.ellipsoid(0, 0, 0, 0.207, 0.113, 0.146, style.pants, undefined, true)
    k.cyl(0, 0.021, 0, 0.119, 0.039, midnight)
  })
  const face = part('head', (k) => mascot ? mascot.head(k) : head(k, style))
  const tail =
    style.long && style.style === 2
      ? part('pony', (k) => {
          k.ellipsoid(0, -0.136, -0.014, 0.111, 0.191, 0.101, tint(style.hair, 1.12), undefined, true)
          k.at(0.023, -0.291, -0.01, 0.03, 1, -0.26, 0.25).ellipsoid(
            0,
            0,
            0,
            0.099,
            0.146,
            0.08,
            style.hair,
            undefined,
            true,
          )
          k.ellipsoid(0, 0, 0, 0.106, 0.042, 0.09, style.tie)
        })
      : undefined
  const brows = part('brows', (k) => {
    const color = tint(style.hair, 0.79)
    for (const i of sides) {
      if (style.brows >= 3) {
        const flat = style.brows === 3,
          arc = style.brows === 4
        const path: XYZ[] = flat
          ? [
              [0.051, 0.005, 0],
              [0.11, 0.007, 0],
              [0.164, 0.003, -0.017],
            ]
          : arc
            ? [
                [0.049, -0.003, 0],
                [0.081, 0.017, 0.003],
                [0.114, 0.021, 0],
                [0.141, 0.012, -0.01],
                [0.165, -0.008, -0.018],
              ]
            : [
                [0.05, -0.008, 0],
                [0.114, 0.011, 0],
                [0.169, 0.027, -0.019],
              ]
        for (let j = 1; j < path.length; j++) {
          const mirror = ([x, y, z]: XYZ): XYZ => [x * i, y, z]
          k.rod(
            mirror(path[j - 1]),
            mirror(path[j]),
            arc ? 0.008 : 0.013,
            color,
            undefined,
            j === path.length - 1 ? 0.34 : 1,
            7,
          )
        }
        continue
      }
      const ht = style.brows === 1 ? 0.016 : style.brows === 2 ? -0.009 : (style.cut - 1.5) * 0.003
      const weight = style.brows === 2 ? 0.016 : style.gender === 1 ? 0.009 : 0.012
      k.rod([i * 0.053, 0.003, 0.002], [i * 0.107, 0.008 + ht, 0.001], weight, color, undefined, 1, 7)
      k.rod(
        [i * 0.107, 0.008 + ht, 0.001],
        [i * 0.154, -0.009 + ht, -0.016],
        weight,
        color,
        undefined,
        0.52,
        7,
      )
    }
  })
  const eyes = part('blink', (k) => {
    if (mascot) return mascot.eyes(k)
    for (const i of sides) {
      const eye = k.at((0.099 + 0.002 * style.trim) * i, 0, 0, 0, 1, 0, style.eyes === 2 ? i * 0.19 : 0)
      if (style.eyes === 3) {
        eye.rod([-0.037, -0.007, 0.004], [-0.016, 0.012, 0.009], 0.008, 0x35272b)
        eye.rod([-0.016, 0.012, 0.009], [0.015, 0.012, 0.009], 0.008, 0x35272b)
        eye.rod([0.015, 0.012, 0.009], [0.037, -0.007, 0.004], 0.008, 0x35272b, undefined, 0.75)
        continue
      }
      if (style.eyes === 4) {
        eye.ellipsoid(0, 0, 0, 0.039, 0.031, 0.01, 0xfff0db, undefined, true)
        eye.ellipsoid(0, 0, 0.006, 0.024, 0.031, 0.009, 0x38242c, undefined, true)
        eye.rod([-0.031 * i, 0.015, 0.004], [0.001, 0.028, 0.005], 0.006, 0x2c2121)
        eye.rod([0, 0.028, 0.005], [0.047 * i, 0.018, 0.002], 0.007, 0x2c2121, undefined, 0.48)
        eye.ellipsoid(-0.008, 0.009, 0.016, 0.007, 0.008, 0.002, 0xfff8ed)
        continue
      }
      if (style.eyes === 5) {
        eye.ellipsoid(0, 0, 0, 0.02, 0.023, 0.013, 0x271e25, undefined, true)
        eye.ellipsoid(-0.006, 0.008, 0.013, 0.006, 0.006, 0.002, 0xfff8ed)
        continue
      }
      eye.ellipsoid(
        0,
        0,
        0,
        style.eyes === 1 ? 0.038 : 0.031,
        style.eyes === 2 ? 0.025 : style.eyes === 1 ? 0.046 : style.gender === 1 ? 0.043 : 0.04,
        0.014,
        0x261f25,
        undefined,
        true,
      )
      eye.ellipsoid(0.003, -0.019, 0.01, 0.018, 0.012, 0.005, 0x724334)
      eye.ellipsoid(-0.009, 0.014, 0.013, 0.01, 0.011, 0.003, 0xfff8eb, undefined, true)
      eye.ellipsoid(0.011, -0.01, 0.014, 0.004, 0.004, 0.002, 0xffefd5)
      if (style.gender === 1 && style.eyes !== 2)
        eye.rod([0.006 * i, 0.032, 0.004], [0.036 * i, 0.033, 0], 0.008, 0x30232e, undefined, 0.4)
    }
  })
  const lips = part('mouth', (k) => {
    const color = style.gender === 1 ? 0x913f41 : 0x6d302b
    if (style.smile === 1) {
      k.ellipsoid(0, -0.002, 0, 0.054, 0.024, 0.006, color, undefined, true)
      k.ellipsoid(0, 0.006, 0.004, 0.044, 0.013, 0.004, 0xfff8e9, undefined, true)
      return
    }
    if (style.smile === 3) {
      k.ellipsoid(0, -0.004, 0, 0.051, 0.03, 0.008, 0x632736, undefined, true)
      k.ellipsoid(0, -0.017, 0.006, 0.031, 0.011, 0.004, 0xde7271, undefined, true)
      return
    }
    if (style.smile === 4) {
      k.rod([-0.038, -0.002, 0], [0.012, -0.003, 0.001], 0.006, color)
      k.rod([0.011, -0.003, 0.001], [0.047, 0.014, -0.002], 0.007, color, undefined, 0.47)
      return
    }
    if (style.smile === 5) {
      for (const i of sides) {
        k.rod([0, -0.003, 0], [0.039 * i, 0.005, -0.001], 0.006, color)
        k.rod([0.039 * i, 0.005, -0.001], [0.054 * i, 0.019, -0.003], 0.005, color, undefined, 0.6)
        k.ellipsoid(0.071 * i, 0.009, -0.003, 0.008, 0.009, 0.005, color)
      }
      return
    }
    k.ellipsoid(0, 0, 0, 0.035, 0.009, 0.005, color, undefined, true)
    if (style.smile === 2) return
    for (const i of sides)
      k.rod(
        [0.027 * i, 0.001, 0],
        [0.048 * i, 0.009 + style.trim * 0.003, -0.002],
        0.006,
        color,
        undefined,
        0.66,
      )
  })
  const limbs = sides.map((i) => ({
    side: i,
    thigh: part('thigh', (k) => {
      k.cyl(0, 0.48, 0, 0.103, 1.02, style.pants, undefined, 0.86, 9)
      k.ellipsoid(0, 0.97, 0, 0.088, 0.235, 0.09, style.pants, undefined, true)
    }),
    shin: part('leg', (k) => {
      k.cyl(0, 0.475, 0, 0.087, 1.009, style.pants, undefined, 0.812, 9)
      k.cyl(0, 0.885, 0, 0.075, 0.123, tint(style.pants, 1.27), undefined, 0.982, 9)
    }),
    shoe: part('loafer', (k) => {
      k.slab(0, -0.064, 0.051, 0.165, 0.035, 0.278, 0.067, sneakers ? style.shirt : 0x151923)
      k.round(0, -0.006, 0.043, 0.162, 0.109, 0.261, 0.052, sneakers ? 0xe2ded2 : 0x43302b)
      k.box(0, 0.031, 0.111, 0.121, 0.023, 0.022, sneakers ? 0x758499 : 0x715141)
    }),
    arm: part('sleeve', (k) => {
      k.ellipsoid(0, 0.061, 0, 0.093, 0.287, 0.094, sleeve, undefined, true)
      if (shortSleeves) {
        k.cyl(0, 0.31, 0, 0.094, 0.62, sleeve, undefined, 0.93, 10)
        k.cyl(0, 0.546, 0, 0.091, 0.052, contrast(sleeve), undefined, 1, 10)
        if (outfitOnly) return
        k.cyl(0, 0.793, 0, 0.07, 0.411, style.skin, undefined, 0.91, 10)
      } else k.cyl(0, 0.503, 0, 0.092, 1, sleeve, undefined, 0.83, 9)
      const elbow = shortSleeves ? 0.066 : 0.08
      k.ellipsoid(0, 0.955, 0, elbow, 0.232, elbow, shortSleeves ? style.skin : sleeve, undefined, true)
      if (varsitySleeves) {
        for (const band of [0.46, 0.59]) k.cyl(0, band, 0, 0.088, 0.066, style.jacket, undefined, 1, 9)
      }
    }),
    forearm: part('cuff', (k) => {
      k.cyl(0, 0.437, 0, shortSleeves ? 0.068 : 0.079, 0.927, shortSleeves ? style.skin : sleeve, undefined, 0.735, 10)
      if (!shortSleeves && style.outfit >= 2) {
        const cuff = varsitySleeves ? style.jacket : sleeve
        k.cyl(0, 0.794, 0, 0.068, 0.144, tint(cuff, 0.73), undefined, 0.94, 10)
        k.cyl(0, 0.74, 0, 0.069, 0.025, varsitySleeves ? sleeve : tint(cuff, 1.27), undefined, 1, 10)
        if (style.outfit === 9) k.ellipsoid(0, 0.796, 0.064, 0.016, 0.043, 0.009, brass)
      }
      if (!shortSleeves) k.cyl(0, 0.898, 0, 0.059, 0.122, varsitySleeves ? sleeve : style.shirt, undefined, 0.926, 9)
      if (outfitOnly) return
      k.cyl(0, 0.96, 0, 0.048, 0.172, style.skin, undefined, 0.92, 8)
      if (i === 1) k.cyl(0, 0.892, 0, 0.062, 0.077, 0x363038)
    }),
    palm: part('hand', (k) => {
      // Local +Z follows the fingers. A flattened palm, bent thumb and
      // finger block stay legible at room scale while the wrist pronates.
      k.ellipsoid(0, 0.001, -0.019, 0.062, 0.041, 0.073, style.skin, undefined, true)
      k.ellipsoid(-i * 0.043, 0.007, -0.001, 0.026, 0.029, 0.052, style.skin, undefined, true)
      k.rod([-i * 0.041, 0.009, -0.018], [-i * 0.075, 0.001, 0.043], 0.023, style.skin, undefined, 0.78, 7)
      k.ellipsoid(-i * 0.074, 0, 0.044, 0.018, 0.018, 0.02, style.skin)
      k.ellipsoid(0.002 * i, -0.004, 0.038, 0.059, 0.034, 0.048, style.skin, undefined, true)
      for (let j = -1; j <= 1; j++) {
        const pad = k.at(i * j * 0.029, -0.009, 0.056 - 0.009 * Math.abs(j), i * j * 0.084, 1, 0.22)
        pad.ellipsoid(0, 0, 0, 0.021, 0.024, 0.043, tint(style.skin, j === 0 ? 1 : 0.972))
      }
    }),
  }))
  const mug = part('espresso', (k) => {
    k.cyl(0, 0, 0, 0.078, 0.167, 0xfff0d9, undefined, 1.099, 14)
    k.cyl(0, 0.085, 0, 0.074, 0.006, 0x562e21)
    k.cyl(0, -0.039, 0, 0.081, 0.023, style.tie)
    k.at(0.083, 0, 0, 0, 1, PI / 2).ring(0, 0, 0, 0.048, 0.014, 0xf5ebe0)
  })
  const tablet = part('tablet', (k) => {
    k.round(0, 0, 0, 0.39, 0.29, 0.031, 0.015, midnight)
    k.box(0, 0, 0.017, 0.356, 0.256, 0.009, 0xcce1e0)
    for (let j = 0; j < 4; j++)
      k.box(-0.014, 0.077 - j * 0.05, 0.023, 0.245, 0.017, 0.006, j === 0 ? 0x378994 : 0x6c8592)
    k.box(0, 0, -0.018, 0.042, 0.041, 0.006, 0x718391)
  })
  const phone = part('phone', (k) => {
    k.round(0, 0, 0, 0.046, 0.234, 0.114, 0.019, 0x1b3042)
    k.box(0.024, 0.069, 0.011, 0.008, 0.048, 0.061, 0x49626f)
  })
  const geometry = mergeGeometries(geometries)
  geometries.forEach((g) => g.dispose())
  const mesh = new T.SkinnedMesh(geometry, material)
  mesh.add(...bones)
  mesh.bind(new T.Skeleton(bones))
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.receiveShadow = true
  return { mesh, body, pelvis, face, lips, eyes, brows, tail, limbs, mug, tablet, phone }
}
export type Rig = ReturnType<typeof sculpt>
