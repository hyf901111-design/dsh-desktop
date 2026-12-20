import * as T from 'three'
import { cards } from './cards.js'

// Compiled once per sculpt and side. A moving limb costs one draw call regardless
// of the number of ornaments, and every copy shares the same geometry.
const stone = '#bcc3cd',
  shade = '#3c4357',
  marble = '#fff0cd',
  brass = '#956038',
  gold = '#d9a95e',
  light = '#ffdda3'
const leather = '#562b1d',
  dark = '#201528',
  ivory = '#ffeed7',
  steel = '#9bcbde',
  skin = '#e99250',
  hair = '#401d15'
const sides = [-1, 1]
const colors = (side) => (side === 1 ? ['#e0e0e0', '#fff', '#6a6a6a'] : ['#373737', '#ccc', '#161616'])
const { sin, cos, PI } = Math

function batch(mat) {
  const pos = [],
    norm = [],
    rgb = []
  const q = new T.Quaternion(),
    v = new T.Vector3(),
    scale = new T.Vector3(),
    m = new T.Matrix4()
  function add(geo, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const c = new T.Color(color)
    if (typeof rx === 'number') q.setFromEuler(new T.Euler(rx, ry, rz))
    else q.copy(rx)
    geo.applyMatrix4(m.compose(v.set(x, y, z), q, scale.set(w, h, d)))
    const a = geo.attributes.position.array,
      b = geo.attributes.normal.array,
      index = geo.index?.array
    for (let i = 0, n = index?.length ?? a.length / 3; i < n; i++) {
      const j = (index ? index[i] : i) * 3
      pos.push(a[j], a[j + 1], a[j + 2])
      norm.push(b[j], b[j + 1], b[j + 2])
      rgb.push(c.r, c.g, c.b)
    }
    geo.dispose()
  }
  const box = (c, ...args) => add(new T.BoxGeometry(), c, ...args)
  const ball = (c, ...args) => add(new T.SphereGeometry(1, 10, 7), c, ...args)
  const gem = (c, ...args) => add(new T.OctahedronGeometry(), c, ...args)
  const cone = (c, x, y, z, rt, rb, h, n = 10, ...rot) =>
    add(new T.CylinderGeometry(rt, rb, h, n), c, x, y, z, 1, 1, 1, ...rot)
  const ring = (c, x, y, z, r, t, ...rot) => add(new T.TorusGeometry(r, t, 5, 14), c, x, y, z, 1, 1, 1, ...rot)
  function rod(c, a, b, r1, r2 = r1, n = 7) {
    const u = new T.Vector3(...a),
      dir = new T.Vector3(...b).sub(u),
      len = dir.length()
    const mid = u.addScaledVector(dir, 0.5)
    const rot = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize())
    cone(c, mid.x, mid.y, mid.z, r2, r1, len, n, rot)
  }
  function surface(color, n, rows, make) {
    const vertices = [],
      index = []
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        const a = j * n + i,
          b = j * n + ((i + 1) % n)
        const p = make(j, (2 * PI * i) / n)
        vertices.push(...p)
        if (j) index.push(a - n, b - n, b, b, a, a - n)
      }
    const shape = new T.BufferGeometry()
    shape.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    shape.setIndex(index)
    shape.computeVertexNormals()
    add(shape, color, 0, 0, 0, 1, 1, 1)
  }
  // Sections are [height, half-width, depth, forward offset, lateral offset].
  function loft(color, sections, n = 14, folds = 0, phase = 0) {
    surface(color, n, sections.length, (j, a) => {
      const [y, w, d, z = 0, x = 0] = sections[j],
        f = 1 + folds * sin(7 * a + phase)
      return [x + sin(a) * w * f, y, z + cos(a) * d * f]
    })
  }
  // A tapered swept contour for feathers, hair and carved ornament.
  function sweep(color, path, n = 7) {
    const centers = path.map((p) => new T.Vector3(...p))
    let axis = new T.Vector3(0, 0, 1)
    const frames = centers.map((c, i) => {
      const dir = centers[Math.min(i + 1, path.length - 1)]
        .clone()
        .sub(centers[Math.max(0, i - 1)])
        .normalize()
      if (Math.abs(dir.dot(axis)) > 0.97) axis.set(1, 0, 0)
      const second = new T.Vector3().crossVectors(dir, axis).normalize()
      axis.crossVectors(second, dir).normalize()
      return [axis.clone().multiplyScalar(path[i][3]), second.multiplyScalar(path[i][4] ?? path[i][3])]
    })
    surface(color, n, path.length, (i, a) =>
      centers[i].clone().addScaledVector(frames[i][0], cos(a)).addScaledVector(frames[i][1], sin(a)).toArray(),
    )
  }
  function mesh(name, parent, x = 0, y = 0, z = 0) {
    const geo = new T.BufferGeometry()
    for (const [k, arr] of [
      ['position', pos],
      ['normal', norm],
      ['color', rgb],
    ])
      geo.setAttribute(k, new T.Float32BufferAttribute(arr, 3))
    const o = new T.Mesh(geo, mat)
    o.name = name
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  return { box, ball, gem, cone, ring, rod, mesh, surface, loft, sweep }
}

function outpost(root, id, side, mat) {
  const altar = id === 15,
    bolt = id === 14
  const [team, glow, deep] = colors(side)
  const b = batch(mat),
    { box, ball, gem, cone, ring, rod } = b
  const r = 0.8
  const trim = altar ? '#56f8af' : glow
  const tile = (color, y, k, h) => box(color, 0, y, 0, 2 * r * k, h, 2 * r * k)
  tile(shade, 0.14, 1.07, 0.28)
  tile(stone, 0.26, 1, 0.19)
  tile(brass, 0.4, 0.94, 0.13)
  tile(deep, 0.54, 0.88, 0.18)
  if (altar) {
    tile(marble, 0.7, 0.96, 0.18)
    box(deep, 0, 1.3, 0, 1.42 * r, 1.36, 1.45 * r)
    for (const z of sides)
      for (const x of [-0.79, -0.32, 0.32, 0.79]) {
        cone(stone, x * r, 1.4, z * r * 0.79, 0.13, 0.17, 1.3, 8)
        box(marble, x * r, 1.98, z * r * 0.79, 0.38, 0.19, 0.38)
        cone(gold, x * r, 1.81, z * r * 0.79, 0.15, 0.16, 0.1)
      }
    for (const z of sides) {
      box(gold, 0, 1.17, z * r * 0.84, 0.62, 0.92, 0.12)
      box(dark, 0, 1.17, z * r * 0.89, 0.48, 0.85, 0.1)
      for (let i = 0; i < 3; i++) box(i === 0 ? marble : stone, 0, 0.64 - i * 0.22, z * (r + i * 0.14), 1.35, 0.2, 0.31)
    }
    tile(brass, 2.1, 1, 0.15)
    tile(marble, 2.21, 1.05, 0.16)
    for (let i = 0; i < 6; i++) {
      box(i === 0 ? gold : team, 0, 2.3 + i * 0.12, 0, 2.04 * r, 0.125, 2 * r * (1 - i * 0.17))
    }
    box(light, 0, 3, 0, 2.17 * r, 0.13, 0.18)
    for (const x of sides)
      for (const z of sides) {
        cone(gold, 0.97 * r * x, 2.45, 0.97 * r * z, 0, 0.17, 0.45, 5)
      }
    for (const s of sides) {
      box(gold, 0, 2.35, s * r, 1, 0.18, 0.09)
      ring(gold, 0, 2.45, s * r, 0.29, 0.072)
      gem(trim, 0, 2.46, s * (r + 0.05), 0.2, 0.31, 0.18)
    }
    gem(trim, 0, 3.63, 0, 0.42, 0.72, 0.42)
    ring(gold, 0, 3.61, 0, 0.54, 0.055)
    root.scale.setScalar(0.79)
  } else if (bolt) {
    cone(leather, 0, 0.97, 0, 0.5, 0.61, 0.78)
    cone(brass, 0, 1.35, 0, 0.69, 0.7, 0.16)
    box(leather, 0, 1.55, 0, 0.41, 0.32, 1.94)
    box(team, 0, 1.75, -0.36, 0.49, 0.11, 0.97)
    for (const s of sides) {
      rod(brass, [0, 1.6, 0.45], [s * 0.97, 1.58, 0.2], 0.18, 0.13)
      rod(gold, [s * 0.97, 1.58, 0.2], [s * 1.21, 1.56, -0.39], 0.13, 0.07)
      rod(ivory, [s * 1.21, 1.56, -0.39], [0, 1.8, -0.87], 0.027)
    }
    rod(steel, [0, 1.8, -0.86], [0, 1.8, 1], 0.063)
    rod(gold, [0, 1.8, 0.88], [0, 1.8, 1.48], 0.22, 0)
  } else {
    for (let i = 0; i < 4; i++) {
      const rad = r * (0.87 - 0.037 * i)
      cone(i % 2 ? '#898692' : '#a79c94', 0, 0.75 + i * 0.27, 0, rad - 0.045, rad, 0.26, 8, 0, PI / 8)
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2,
        x = sin(a) * r * 0.8,
        z = cos(a) * r * 0.8
      box(team, x, 1.24, z, 0.61, 1.09, 0.12, 0, a)
      gem(gold, 1.1 * x, 1.11, 1.1 * z, 0.18, 0.31, 0.18)
    }
    cone(brass, 0, 1.85, 0, r * 1.13, r * 0.8, 0.4, 8, 0, PI / 8)
    cone(gold, 0, 2.05, 0, r * 1.12, r * 1.1, 0.14, 8, 0, PI / 8)
    cone(deep, 0, 2.15, 0, r, r, 0.14, 8, 0, PI / 8)
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4,
        x = sin(a) * 0.89 * r,
        z = cos(a) * 0.89 * r
      box(stone, x, 2.33, z, r * 0.42, 0.42, r * 0.38, 0, a)
      box(marble, x, 2.54, z, r * 0.45, 0.097, r * 0.41, 0, a)
    }
    cone(leather, 0, 2.53, 0, 0.48, 0.24, 0.58)
    for (let i = -1; i <= 1; i++)
      gem(i === 0 ? '#ffeb5b' : '#ff6a16', i * 0.24, 2.86, 0, 0.25, 0.62, 0.18, 0, 0, -0.36 * i)
    root.scale.setScalar(0.83)
  }
  b.mesh('body', root)
}

// Armor, jewelry and hair taper along hand-set silhouettes. Feet are at y=0,
// shoulders at y=3, eyes at y=3.73. The larger fighters have heavier shoulders
// and a lower, wider stance. Colors also distinguish the back views.
const bronze = '#aa5927',
  iron = '#344054',
  ebony = '#251926',
  flax = '#b89264',
  aqua = '#50faff',
  wine = '#6f1526'
const palette = [
  ['#d68c5b', '#301d20', '#146074', '#092435'],
  ['#efb37f', '#762c1b', '#b76c19', '#741e27'],
  ['#b45d42', '#241821', '#834228', '#3c2631'],
  ['#f1b083', '#962425', '#91366f', '#3c173e'],
  ['#b981b2', '#371e67', '#753db1', '#201843'],
  [],
  ['#dc894f', '#3c201d', '#627d93', '#102950'],
  ['#72a7b1', '#d0e7ef', '#0a847f', '#093854'],
  ['#ffa260', '#cc6f23', '#f6dbc1', '#682d18'],
  ['#e9a578', '#3c2225', '#ffdfb7', '#82333a'],
]
// Body, head, primary weapon and colors. Shared parts have common pivots,
// so a bow or spear always travels with its wielder's hand.
const variants = {
  16: [6, 1, 'blade', ['#ad6846', '#38211b', '#89412a', '#691f1c']],
  17: [7, 6, 'pike', ['#a26643', '#29221c', '#71614c', '#253752']],
  18: [9, 9, 'jug', ['#e4ac87', '#28232d', '#9fb49f', '#296357']],
  19: [7, 7, 'wind', ['#9cb9bf', '#cdced2', '#527285', '#293751']],
  20: [0, 0, 'venom', ['#ac795e', '#a9a39a', '#718144', '#2f412d']],
  21: [3, 9, 'mist', ['#ca8f77', '#462139', '#826193', '#35234b']],
  32: [6, 1, 'axe', ['#bc7245', '#783820', '#704732', '#501c16']],
  33: [9, 3, 'sun', ['#d99574', '#d2a260', '#cbbba8', '#477268']],
  34: [6, 0, 'knives', ['#925139', '#281918', '#566278', '#141f36']],
  35: [7, 6, 'blade', ['#c08153', '#2e1c1d', '#945a35', '#53352a']],
  36: [6, 6, 'crook', ['#ad7950', '#58433e', '#6e5436', '#394c30']],
  37: [6, 6, 'sun', ['#d18443', '#834324', '#b44726', '#632a24']],
  38: [6, 6, 'blood', ['#b66e4e', '#291d21', '#872323', '#28131b']],
  39: [1, 3, 'bow', ['#dfaa87', '#2a2129', '#706a97', '#37284d']],
}
function regalia(b, variant, swatch) {
  const { sweep, rod, ball, ring, gem, cone } = b
  if ([17, 32, 35, 36, 38].includes(variant)) {
    const hair = swatch[1]
    for (let i = -5; i <= 5; i++) {
      const a = 0.26 * i,
        c = cos(a),
        s = sin(a),
        point = variant === 35 ? 0.65 : variant === 17 ? 0.4 : 0.25
      sweep(hair, [
        [s * 0.28, 3.46 + 0.13 * Math.abs(s), c * 0.147 + 0.13, 0.113],
        [s * 0.3, 3.31 + 0.116 * Math.abs(s), c * 0.31 + 0.11, 0.097],
        [s * 0.24, 3.26 - point * c * 0.5, c * 0.352 + 0.102, 0.074],
        [s * 0.114, 3.22 - point * c + 0.056 * sin(i * 5), c * 0.437 + 0.133, 0.003],
      ])
    }
    for (const s of sides)
      sweep(hair, [
        [0, 3.49, 0.379, 0.045],
        [s * 0.155, 3.46, 0.401, 0.061],
        [s * 0.3, 3.28, 0.352, 0.024],
      ])
  }
  if (variant === 35 || variant === 37) {
    cone(gold, 0, 3.957, 0, 0.455, 0.442, 0.16, 21)
    for (let i = 0; i < 14; i++) {
      const a = (i * tau) / 14,
        s = sin(a),
        c = cos(a)
      if (variant === 35) gem(gold, 0.44 * s, 4.074, 0.44 * c, 0.1, 0.297, 0.083, 0, a)
      else rod(gold, [s * 0.471, 4.13 + c * 0.402, -0.183], [s * 0.88, 4.13 + c * 0.92, -0.22], 0.079, 0.003, 5)
    }
    if (variant === 37) ring(brass, 0, 4.08, -0.22, 0.598, 0.06)
  }
  if (variant === 39) {
    for (const s of sides)
      sweep(ivory, [
        [0, 4.05, 0.438, 0.086],
        [s * 0.207, 4.182, 0.409, 0.073],
        [s * 0.283, 4.471, 0.286, 0.008],
      ])
  }
}
function wield(b, weapon, side) {
  const { ball, rod, gem, ring, sweep, loft, cone } = b
  if (weapon === 'blade' || weapon === 'blood' || weapon === 'knives') {
    const k = weapon === 'knives' ? 0.56 : 1
    rod(leather, [0, -0.34, 0], [0, 0.36, 0], 0.069)
    ball(gold, 0, -0.319, 0, 0.105, 0.112, 0.098)
    sweep(brass, [
      [-0.397, 0.19, 0, 0.011],
      [-0.284, 0.287, 0, 0.067],
      [0, 0.238, 0, 0.092],
      [0.284, 0.287, 0, 0.067],
      [0.397, 0.19, 0, 0.011],
    ])
    gem(gold, 0, 0.239, 0.027, 0.114, 0.163, 0.099)
    loft(
      weapon === 'blood' ? '#9d4040' : steel,
      [
        [0.28, 0.172, 0.066],
        [0.56 * k + 0.13, 0.128, 0.043],
        [1.79 * k, 0.161, 0.062],
        [2.181 * k, 0, 0],
      ],
      4,
    )
    for (const s of sides) rod(light, [s * 0.134, 0.357, 0], [s * 0.123, 1.812 * k, 0], 0.021, 0.011, 4)
    return
  }
  if (weapon === 'axe') {
    rod(leather, [0, -1.24, 0], [0, 1.68, 0], 0.066, 0.093)
    for (let i = -3; i < 5; i++) rod(brass, [0, i * 0.17, 0], [0, i * 0.17 + 0.041, 0], 0.085)
    loft(
      steel,
      [
        [0.831, 0.018, 0.081, 0, 0.666],
        [1.029, 0.163, 0.106, 0, 0.527],
        [1.266, 0.477, 0.157, 0, 0.25],
        [1.556, 0.479, 0.118, 0, 0.236],
        [1.883, 0, 0, 0, 0.63],
      ],
      9,
    )
    sweep(light, [
      [0.666, 0.83, 0, 0.031],
      [0.768, 1.297, 0, 0.033],
      [0.697, 1.642, 0, 0.022],
      [0.63, 1.883, 0, 0.01],
    ])
    return
  }
  if (weapon === 'pike') {
    equipment(b, 6, side)
    return
  }
  if (weapon === 'bow' || weapon === 'venom') {
    equipment(b, 0, side)
    if (weapon === 'bow') rod(steel, [-0.364, 0.181, -0.964], [0.082, 0.102, 1.31], 0.023)
    else for (let i = 0; i < 3; i++) gem('#9ccc46', 0.04, 0.037, 1.18 + i * 0.07, 0.04, 0.065, 0.049)
    return
  }
  if (weapon === 'jug') {
    loft('#5e9077', [
      [-0.47, 0.18, 0.16],
      [-0.35, 0.28, 0.28],
      [-0.071, 0.392, 0.368],
      [0.151, 0.318, 0.31],
      [0.264, 0.162, 0.175],
      [0.402, 0.208, 0.208],
    ])
    for (const s of sides) ring(gold, s * 0.237, 0.136, 0, 0.189, 0.03)
    for (const y of [-0.21, -0.17, 0.078]) ring(brass, 0, y, 0, 0.355, 0.019, PI / 2)
    cone(gold, 0, 0.418, 0, 0.23, 0.214, 0.048)
    return
  }
  if (weapon === 'crook') {
    sweep(flax, [
      [0, -1.8, 0, 0.057],
      [0, 1.157, 0, 0.062],
      [0.112, 1.37, 0, 0.079],
      [0.324, 1.444, 0, 0.086],
      [0.458, 1.283, 0, 0.065],
      [0.361, 1.066, 0, 0.021],
    ])
    return
  }
  if (weapon === 'wind' || weapon === 'mist') {
    const cloud = weapon === 'wind' ? steel : '#b36ec5'
    for (let i = 0; i < 3; i++) {
      const points = []
      for (let j = 0; j < 15; j++) {
        const t = i * 2.1 + j * 0.43,
          w = 0.226 + 0.205 * sin(j * 0.235)
        points.push([w * cos(t), j * 0.091 - 0.2, w * sin(t), 0.012 + 0.067 * sin(j * 0.223)])
      }
      sweep(cloud, points)
    }
    gem(ivory, 0, 0.56, 0, 0.16, 0.41, 0.16)
    return
  }
  if (weapon === 'sun') {
    ring(gold, 0, 0.393, 0, 0.354, 0.044)
    for (let i = 0; i < 12; i++)
      rod(
        gold,
        [sin((i * PI) / 6) * 0.36, 0.393 + cos((i * PI) / 6) * 0.36, 0],
        [sin((i * PI) / 6) * 0.61, 0.393 + cos((i * PI) / 6) * 0.61, 0],
        0.061,
        0.005,
      )
    ball(light, 0, 0.393, 0, 0.201, 0.207, 0.2)
  }
}
function wallShield(b, team) {
  b.loft(
    team,
    [
      [-1.282, 0.535, 0.105],
      [-1.121, 0.704, 0.175],
      [1.031, 0.704, 0.185],
      [1.173, 0.523, 0.074],
    ],
    8,
  )
  for (const s of sides) {
    b.rod(brass, [s * 0.686, -1.124, 0], [s * 0.686, 1.076, 0], 0.048)
    for (const y of [-1.066, 1.01]) b.rod(gold, [0, y, 0.174], [s * 0.688, y, 0], 0.062)
    b.sweep(ivory, [
      [0, 0.282, 0.18, 0.179],
      [s * 0.262, 0.215, 0.193, 0.08],
      [s * 0.447, 0.326, 0.178, 0.052],
      [s * 0.575, 0.569, 0.14, 0.001],
    ])
  }
  b.gem(gold, 0, -0.014, 0.178, 0.23, 0.453, 0.104)
}

function head(b, id, swatch) {
  const { ball, rod, gem, loft, sweep, cone, ring } = b
  const [face, mane, suit, lining] = swatch
  const giant = id === 2,
    sea = id === 7,
    beard = sea || giant || id === 0,
    female = [1, 3, 4, 9].includes(id)
  const brow = sea ? ivory : giant ? '#351417' : mane
  const bright = ['#643328', '#b54718', '#452328', '#eb5c24', '#9756d6', '', hair, ivory, gold, '#743a2e'][id]
  const jaw = female ? 0.187 : 0.248
  const z = giant ? 0.13 : 0
  loft(
    face,
    [
      [3.27, 0.149, 0.113, 0.197 + z],
      [3.34, jaw, 0.197, 0.151 + z],
      [3.49, 0.303, 0.283, 0.085 + z],
      [3.69, 0.359, 0.336, 0.039 + z],
      [3.88, 0.356, 0.351, 0 + z],
      [4.06, 0.286, 0.284, 0.016 + z],
      [4.14, 0.018, 0.023, z],
    ],
    18,
  )
  if (giant) {
    ball('#541d0e', 0, 3.75, 0.453, 0.285, 0.18, 0.104)
    ball('#ff9222', 0, 3.746, 0.514, 0.18, 0.136, 0.072)
    ball(light, 0, 3.747, 0.55, 0.09, 0.103, 0.054)
    ball(dark, 0, 3.747, 0.593, 0.048, 0.088, 0.025)
    for (const s of sides) {
      sweep('#79352d', [
        [0, 3.885, 0.538, 0.092],
        [0.213 * s, 3.97, 0.47, 0.119],
        [s * 0.365, 3.96, 0.27, 0.043],
      ])
      // Coarse curls against the nape, like the giant on the amphora.
      for (let i = 0; i < 4; i++) {
        const f = sin(i * 2) * 0.07
        sweep(mane, [
          [s * 0.16, 4.127, 0.132 - 0.048 * i, 0.121],
          [s * (0.368 + 0.031 * i), 3.985 + f, 0.018 - 0.055 * i, 0.156],
          [s * (0.411 + 0.031 * i), 3.711 + f, -0.076 * i, 0.133],
          [s * 0.458, 3.497 + f, -0.098 * i, 0.129],
          [s * (0.516 + 0.044 * i), 3.272 + f, -0.053 * i - 0.117, 0.093],
          [s * (0.687 + 0.027 * i), 3.291 + f, -0.173, 0.012],
        ])
      }
    }
  }
  for (const s of sides) {
    ball(face, 0.348 * s, 3.592, 0.032 + z, 0.074, 0.153, 0.068, -0.23, 0, -0.215 * s)
    if (female || sea) ring(gold, 0.378 * s, 3.421, 0.063, 0.058, 0.02)
    if (!giant) {
      const a = sea || id === 4 ? 0.055 : 0
      ball(dark, s * 0.146, 3.696, 0.336, 0.106, 0.048, 0.032, 0.176, s * 0.367, 0.213 * s)
      ball(
        sea ? aqua : id === 4 ? '#f5b0ff' : '#ffdeaa',
        s * 0.144,
        3.691,
        0.361,
        0.081,
        0.025 + a * 0.3,
        0.015,
        0.13,
        s * 0.41,
        0.171 * s,
      )
      if (!sea && id !== 4) ball('#30111a', s * 0.124, 3.688, 0.367, 0.029, 0.029, 0.014)
      sweep(
        brow,
        [
          [s * 0.014, 3.729, 0.384, 0.028],
          [s * 0.168, 3.785, 0.364, 0.045],
          [s * 0.279, 3.779, 0.233, 0.006],
        ],
        6,
      )
      rod(face, [s * 0.194, 3.623, 0.313], [s * 0.292, 3.599, 0.2], 0.05, 0.025)
    }
  }
  loft(
    face,
    [
      [3.52 - z * 0.21, 0.065, 0.039, 0.369 + z],
      [3.568, 0.078, 0.069, 0.386 + z],
      [3.752, 0.039, 0.035, 0.339 + z],
    ],
    8,
  )
  ball(female ? '#8d2f2d' : '#5d231b', 0, 3.433, 0.35 + z, 0.123, 0.026, 0.025)
  if (id !== 0 && id !== 1 && id !== 8) {
    ball(mane, 0, 3.974, -0.026 + z, 0.379, 0.275, 0.383)
    for (let i = 0; i < 13; i++) {
      const a = (i * 2 * PI) / 13,
        c = cos(a),
        s = sin(a),
        f = sin(i * 43) * 0.069
      const length = c > 0.47 ? -0.052 : (female ? 0.83 : 0.28) + 0.18 * sea
      const x = s * 0.399
      const arc = [
        [s * 0.118, 4.132, z + c * 0.104, 0.116],
        [s * 0.298, 4.094 + f, z + c * 0.258, 0.125],
        [x, 3.945 + f, z + c * 0.32, 0.097],
        [x - 0.06, 3.88 - length * 0.58 + f, z + c * 0.356, 0.089],
        [x + f, 3.872 - length, z + c * 0.366 - 0.127, 0.004],
      ]
      sweep(mane, arc)
      if (i % 2 === 0)
        sweep(
          bright,
          arc.map(([xx, y, zz, r]) => [xx + s * r * 0.808, y + r * 0.39, zz + c * r * 0.808, r * 0.25]),
          5,
        )
    }
  }
  if (beard) {
    for (let i = -5; i < 6; i++) {
      const a = i * 0.279,
        c = cos(a),
        s = sin(a)
      const end = 3.304 - (sea ? 0.56 : giant ? 0.335 : 0.226) * c + 0.046 * cos(i * 14)
      const arc = [
        [s * 0.276, 3.393 + 0.14 * Math.abs(s), 0.105 + z + 0.131 * c, 0.093],
        [s * 0.31, 3.323 + 0.123 * Math.abs(s), 0.084 + z + 0.249 * c, 0.115],
        [s * 0.257 + 0.031, 3.247 + 0.122 * Math.abs(s), 0.1 + z + 0.286 * c, 0.087],
        [s * 0.231, end + 0.081, 0.132 + z + 0.294 * c, 0.068],
        [s * 0.255 + 0.026, end, 0.154 + 0.339 * c + z, 0.001],
      ]
      sweep(i % 2 === 0 && sea ? '#93b8c8' : mane, arc)
      sweep(
        bright,
        arc.map(([x, y, zz, r]) => [x + s * r * 0.849, y, zz + c * r * 0.867, r * 0.202]),
        4,
      )
    }
    for (const s of sides) {
      if (giant)
        sweep(mane, [
          [0, 3.508, 0.501, 0.053],
          [s * 0.139, 3.484, 0.53, 0.077],
          [s * 0.217, 3.372, 0.413, 0.056],
          [s * 0.286, 3.321, 0.402, 0.015],
        ])
      else
        sweep(mane, [
          [0, 3.492, 0.364, 0.045],
          [s * 0.135, 3.497, 0.36, 0.063],
          [s * 0.216, 3.401, 0.277, 0.068],
          [s * 0.312, 3.257, 0.351, 0.008],
        ])
    }
  }
  if (id === 0 || id === 9) {
    // The hood has an open face. Gold piping follows its rim.
    const base = id === 0 ? lining : ivory
    ball(base, 0, 3.87, -0.152, 0.441, 0.446, 0.388)
    for (const s of sides) {
      sweep(base, [
        [0, 4.265, 0.136, 0.107],
        [s * 0.365, 4.017, 0.069, 0.219],
        [s * 0.424, 3.681, -0.093, 0.242],
        [s * 0.414, 3.186, -0.174, 0.275],
        [s * 0.627, 3.091, -0.316, 0.044],
      ])
      sweep(suit, [
        [0, 4.187, 0.372, 0.059],
        [s * 0.259, 4.061, 0.282, 0.131],
        [s * 0.404, 3.694, 0.142, 0.104],
        [s * 0.45, 3.392, 0.079, 0.121],
        [s * 0.607, 3.083, -0.021, 0.097],
      ])
      sweep(gold, [
        [0, 4.144, 0.415, 0.022],
        [s * 0.258, 4.017, 0.399, 0.024],
        [s * 0.362, 3.705, 0.23, 0.022],
        [s * 0.352, 3.412, 0.146, 0.026],
        [s * 0.592, 3.108, 0.076, 0.026],
      ])
    }
    if (id === 0) {
      loft(
        lining,
        [
          [2.96, 0.594, 0.467, -0.092],
          [3.14, 0.636, 0.503, -0.057],
          [3.355, 0.464, 0.395, 0.008],
        ],
        19,
        0.105,
      )
      rod(brass, [-0.4, 3.178, 0.301], [0.319, 3.238, 0.327], 0.044)
    }
  }
  if (id === 8 || id === 1) {
    ball(bronze, 0, 3.951, -0.011, 0.423, 0.32, 0.424)
    loft(
      gold,
      [
        [3.88, 0.445, 0.459],
        [3.935, 0.457, 0.479],
        [4.162, 0.361, 0.383],
        [4.337, 0.094, 0.126],
      ],
      18,
    )
    cone(brass, 0, 3.863, 0, 0.47, 0.457, 0.066, 18)
    ball(gold, 0, 4.3, 0, 0.133, 0.089, 0.133)
    for (const s of sides) {
      sweep(gold, [
        [0, 3.814, 0.422, 0.06],
        [s * 0.265, 3.875, 0.348, 0.085],
        [s * 0.405, 3.89, 0.167, 0.054],
      ])
      if (id === 1) {
        sweep(brass, [
          [s * 0.356, 3.87, 0.226, 0.087],
          [s * 0.317, 3.697, 0.236, 0.093],
          [s * 0.278, 3.514, 0.286, 0.104],
          [s * 0.202, 3.312, 0.349, 0.013],
        ])
        rod(gold, [s * 0.328, 3.627, 0.316], [s * 0.211, 3.335, 0.348], 0.031, 0.01)
      } else {
        for (let i = 0; i < 4; i++)
          sweep(ivory, [
            [s * 0.342, 3.9, 0, 0.086],
            [s * 0.546, 4.039 - i * 0.064, -0.11, 0.083],
            [s * (0.754 - 0.032 * i), 4.325 - i * 0.118, -0.267, 0.002],
          ])
      }
    }
    if (id === 1) {
      gem(gold, 0, 3.746, 0.435, 0.067, 0.244, 0.067)
      sweep(bronze, [
        [0, 4.082, 0.356, 0.083],
        [0, 4.343, 0.165, 0.133],
        [0, 4.332, -0.224, 0.106],
        [0, 4.08, -0.45, 0.062],
      ])
      for (let i = 0; i < 11; i++) {
        const a = (i - 3) * 0.222,
          s = sin(a),
          c = cos(a)
        sweep(
          i % 2 ? '#8f1426' : '#c32430',
          [
            [0, 3.97 + c * 0.374, -s * 0.397, 0.094],
            [0, 3.97 + c * 0.569, -s * 0.636, 0.11],
            [0, 3.963 + c * 0.8, -s * 0.859 - 0.1, 0.115],
          ],
          6,
        )
      }
    }
  } else if (sea || id === 3 || id === 9) {
    const w = id === 9 ? 0.457 : 0.407
    cone(brass, 0, 3.932, 0, w, w, 0.127, 18)
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.43,
        k = 1 - Math.abs(i) * 0.138
      sweep(
        gold,
        [
          [sin(a) * w, 3.921, cos(a) * w, 0.097],
          [sin(a) * (w + 0.062), 4.063, cos(a) * (w + 0.062), 0.074],
          [sin(a) * (w + 0.178), 4.065 + k * (id === 9 ? 0.208 : sea ? 0.502 : 0.406), cos(a) * (w + 0.04), 0.004],
        ],
        5,
      )
    }
    gem(sea ? aqua : id === 3 ? '#6aff89' : light, 0, 3.982, w + 0.082, 0.071, 0.138, 0.045)
  } else if (id === 6) {
    cone(suit, 0, 3.918, 0, 0.421, 0.432, 0.144, 16)
    rod(lining, [0.16, 3.891, -0.384], [0.382, 3.156, -0.695], 0.088, 0.041)
  }
}

function torso(b, id, side, swatch) {
  const { ball, rod, loft, sweep, gem, cone, ring } = b
  const [face, , suit, lining] = swatch
  const [team, glow, deep] = colors(side)
  const giant = id === 2,
    sea = id === 7,
    female = [1, 3, 4, 9].includes(id),
    heavy = giant || sea
  const shoulder = giant ? 0.993 : sea ? 0.866 : female ? 0.62 : 0.722
  const armor = heavy ? face : suit
  const trim = giant ? iron : gold
  const hip = female ? 0.369 : giant ? 0.594 : 0.436
  loft(
    armor,
    [
      [1.73, hip + 0.093, 0.341],
      [2.075, hip, 0.331],
      [2.53, shoulder * 0.761, 0.387],
      [2.871, shoulder, 0.462],
      [3.079, shoulder, 0.359],
      [3.219, 0.372, 0.269],
      [3.318, 0.158, 0.219],
    ],
    20,
  )
  rod(face, [0, 3, 0.045], [0, 3.549, 0.061], 0.258, 0.202)
  for (const s of sides) {
    ball(
      armor,
      s * shoulder * 0.432,
      2.862,
      0.294,
      shoulder * 0.545,
      heavy ? 0.317 : 0.235,
      heavy ? 0.219 : 0.161,
      0.19,
      -s * 0.069,
      s * 0.103,
    )
    if (!female) {
      for (let i = 0; i < 3; i++) {
        ball(
          armor,
          s * shoulder * 0.233,
          2.233 + i * 0.177,
          0.323 + 0.024 * i,
          shoulder * 0.19 + 0.021,
          0.129,
          0.067 + heavy * 0.053,
          0.23,
          0,
          0.056 * s,
        )
      }
    }
    if (!giant) {
      sweep(brass, [
        [s * 0.41, 2.156, 0.224, 0.043],
        [s * 0.353, 2.547, 0.356, 0.04],
        [s * 0.63, 2.723, 0.334, 0.046],
        [s * 0.671, 2.887, 0.219, 0.03],
      ])
    }
    if (!heavy && id !== 0) {
      sweep(gold, [
        [s * 0.493, 3.135, 0.178, 0.053],
        [s * 0.319, 3.05, 0.409, 0.05],
        [s * 0.156, 2.935, 0.457, 0.041],
        [0, 2.902, 0.479, 0.02],
      ])
    }
  }
  if (!sea) {
    sweep(giant ? leather : lining, [
      [0.603, 3.122, 0.189, 0.126],
      [0.373, 2.96, 0.472, 0.103],
      [0.08, 2.7, 0.486, 0.099],
      [-0.37, 2.24, 0.354, 0.106],
      [-0.424, 2.047, 0.15, 0.092],
    ])
    ring(gold, 0.307, 2.909, 0.543, 0.136, 0.033)
    gem(glow, 0.307, 2.909, 0.543, 0.089, 0.117, 0.061)
  }
  if (id === 0 || id === 6) {
    const x = id === 0 ? 1 : -1
    rod(leather, [-x * 0.32, 2.14, -0.572], [x * 0.688, 3.268, -0.535], 0.185, 0.229)
    rod(brass, [x * 0.633, 3.215, -0.535], [x * 0.714, 3.32, -0.535], 0.256)
    for (let i = 0; i < 4; i++) {
      const p = x * (1.16 + 0.056 * i)
      rod(flax, [x * 0.68, 3.321, -0.54], [p, 3.793 + 0.045 * i, -0.433 - i * 0.076], 0.024)
      gem(id === 0 ? ivory : steel, p, 3.796 + 0.045 * i, -0.433 - i * 0.076, 0.074, 0.19, 0.059, 0, 0, -x * 0.774)
    }
  }
  loft(
    leather,
    [
      [1.858, hip + 0.113, 0.444],
      [2.091, hip + 0.084, 0.39],
    ],
    14,
  )
  for (const y of [1.898, 2.103])
    loft(trim, [
      [y - 0.04, hip + 0.129, 0.466],
      [y, hip + 0.134, 0.437],
    ])
  ring(gold, 0, 1.991, 0.451, 0.181, 0.043)
  gem(glow, 0, 1.989, 0.453, 0.107, 0.148, 0.075)
  const robe = id === 3 || id === 9 || id === 4
  if (robe) {
    loft(
      lining,
      [
        [0.152, 0.839, 0.635, -0.082],
        [0.453, 0.722, 0.573, -0.097],
        [1.485, 0.539, 0.391],
        [1.884, 0.483, 0.388],
      ],
      24,
      0.115,
    )
    loft(
      gold,
      [
        [0.178, 0.855, 0.649, -0.081],
        [0.252, 0.826, 0.652, -0.079],
      ],
      24,
      0.116,
    )
  }
  for (let i = 0; i < 13; i++) {
    const a = (i * tau) / 13,
      c = cos(a),
      s = sin(a)
    const end = 1.31 - (i % 2) * 0.12 - (robe ? (id === 9 ? 1.01 : 0.666) : 0) - 0.124 * c
    const cloth = robe ? (i % 2 ? lining : suit) : i % 2 ? lining : giant ? '#4c2c23' : team
    const k = hip + 0.146
    sweep(
      cloth,
      [
        [s * k, 1.884, c * 0.388, 0.111, 0.183],
        [s * (k + 0.098), 1.61, c * 0.421, 0.112, 0.192],
        [s * (k + 0.165), end + 0.086, c * 0.509, 0.081, 0.214],
        [s * (k + 0.149), end, c * 0.513, 0.019, 0.023],
      ],
      6,
    )
    if (!giant && !robe) ball(gold, s * (k + 0.19), end + 0.138, c * 0.566, 0.049, 0.049, 0.049)
  }
  // Long fabric folds set each faction's silhouette from the rear camera.
  if (id !== 4)
    for (let i = -4; i <= 4; i++) {
      const s = i / 4,
        off = (i % 2) * 0.04,
        z = -0.798 + 0.289 * s * s + off
      const end = giant
        ? 1.914 + 0.513 * s
        : sea
          ? 0.804 + 0.442 * s
          : id === 8
            ? 1.457
            : 0.573 + 0.428 * s + 0.144 * sin(i * 0.77) + 0.253 * s * s
      const cc = Math.abs(i) === 4 ? brass : i % 2 ? team : deep
      const p = [
        [s * 0.542, 3.156, -0.253, 0.138, 0.157],
        [s * 0.647, 2.845, -0.43 + 0.238 * s * s, 0.105, 0.153],
        [s * 0.68, 1.918, z + 0.16, 0.117, 0.165],
        [s * 0.854 - 0.283, end + 0.109, z - 0.227, 0.088, 0.173],
        [s * 0.853 - 0.307, end, z - 0.314, 0.013, 0.158],
      ]
      sweep(cc, p)
      rod(gold, [s * 0.854 - 0.433, end + 0.135, z - 0.298], [s * 0.854 - 0.155, end + 0.135, z - 0.298], 0.026)
    }
  if (id !== 4) {
    gem(gold, 0, 2.389, -0.677, 0.231, 0.414, 0.041, 0.21)
    gem(glow, 0, 2.409, -0.712, 0.118, 0.255, 0.029, 0.21)
  }
  return shoulder
}
const tau = PI * 2
function feet(root, id, mat, swatch, extension) {
  const [face, , , lining] = swatch
  const giant = id === 2,
    bruise = giant ? '#532b1f' : bronze
  for (const s of sides) {
    const b = batch(mat)
    const x = s * (giant ? 0.229 : 0.166),
      z = s * 0.322
    b.rod(lining, [0, 0.104, 0], [x, -0.771, z + 0.126], giant ? 0.311 : 0.239, giant ? 0.241 : 0.178)
    b.ball(bruise, x, -0.711, z + 0.081, 0.221, 0.241, 0.208)
    b.rod(giant ? face : leather, [x, -0.809, z + 0.108], [x * 1.38, -1.473, z - 0.087], giant ? 0.212 : 0.17, 0.131)
    b.ball(leather, x * 1.39, -1.494, z + 0.031, 0.188, 0.138, 0.352, -0.091, s * 0.166)
    b.ball(ebony, x * 1.39, -1.57, z + 0.038, 0.189, 0.069, 0.371, 0, s * 0.166)
    b.sweep(giant ? iron : brass, [
      [x * 1.38, -1.433, z, 0.087],
      [x * 1.316, -1.272, z + 0.08, 0.105, 0.147],
      [x, -0.831, z + 0.249, 0.097, 0.169],
      [x, -0.691, z + 0.241, 0.062, 0.131],
      [x, -0.582, z + 0.239, 0.004],
    ])
    for (let i = 0; i < 2; i++) {
      const y = -1.342 + i * 0.404
      b.rod(
        i === 0 ? bronze : gold,
        [x * (1.32 - 0.21 * i), y, z - 0.064 + 0.149 * i],
        [x * (1.32 - 0.21 * i), y + 0.053, z - 0.043 + 0.149 * i],
        0.183 + i * 0.014,
      )
    }
    const leg = b.mesh(s > 0 ? 'left' : 'right', root, (giant ? 0.418 : 0.291) * s, 1.642 + extension, 0)
    leg.scale.y = 1 + extension / 1.642
    leg.rotation.z = s * 0.048
  }
}
function lionShield(b, team, glow) {
  const { cone, ring, gem, ball, rod } = b
  cone(brass, 0, 0, 0, 0.927, 0.927, 0.183, 24, PI / 2)
  cone(team, 0, 0, 0.129, 0.834, 0.9, 0.125, 24, PI / 2)
  for (const r of [0.867, 0.654, 0.212]) ring(gold, 0, 0, 0.211, r, 0.033)
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12
    ball(light, sin(a) * 0.758, cos(a) * 0.758, 0.226, 0.044, 0.044, 0.045)
    rod(gold, [sin(a) * 0.254, cos(a) * 0.254, 0.216], [sin(a) * 0.64, cos(a) * 0.64, 0.226], 0.088, 0.004, 5)
  }
  gem(glow, 0, 0, 0.221, 0.19, 0.195, 0.181)
}
function equipment(b, id, side) {
  const [team, glow] = colors(side)
  const { ball, rod, cone, sweep, gem, ring } = b
  if (id === 0) {
    for (const s of sides) {
      sweep(brass, [
        [0, 0, 0, 0.078],
        [0, s * 0.489, 0.064, 0.054],
        [0, s * 0.964, -0.109, 0.089],
        [0, s * 1.277, -0.434, 0.051],
        [0, s * 1.512, -0.367, 0.013],
      ])
      sweep(gold, [
        [0, 0, 0.072, 0.033],
        [0, 0.46 * s, 0.118, 0.026],
        [0, 1.017 * s, -0.051, 0.032],
        [0, 1.317 * s, -0.388, 0.013],
      ])
      rod(ivory, [0, s * 1.398, -0.396], [-0.218, 0.094, -0.833], 0.013)
      gem(gold, 0, 0.867 * s, 0.029, 0.091, 0.231, 0.063, -0.25 * s)
    }
    rod(flax, [-0.338, 0.106, -0.96], [0, 0, 1.028], 0.021)
    rod(steel, [0, 0, 0.942], [0.053, -0.024, 1.308], 0.113, 0.001, 4)
    return
  }
  if (id === 2) {
    rod(leather, [0, -0.582, -0.105], [0, 1.838, 0.33], 0.106, 0.218, 9)
    sweep(
      '#6f4731',
      [
        [0, 0.41, 0.05, 0.151],
        [0.011, 0.867, 0.156, 0.294],
        [-0.052, 1.53, 0.241, 0.414],
        [0, 2.07, 0.416, 0.525],
        [0.032, 2.263, 0.465, 0.439],
        [0.04, 2.337, 0.44, 0.01],
      ],
      10,
    )
    for (const [y, z, r] of [
      [-0.449, -0.086, 0.14],
      [1.091, 0.193, 0.386],
      [1.813, 0.38, 0.507],
      [2.158, 0.456, 0.517],
    ]) {
      rod(iron, [0, y - 0.056, z], [0, y + 0.086, z + 0.03], r, r + 0.018, 10)
      rod(bronze, [0, y + 0.062, z + 0.017], [0, y + 0.079, z + 0.021], r + 0.026)
    }
    for (let i = 0; i < 6; i++) {
      const x = sin((i * PI) / 3),
        z = cos((i * PI) / 3)
      rod(iron, [x * 0.397, 1.735, 0.325 + z * 0.376], [x * 0.721, 1.851, 0.329 + z * 0.66], 0.154, 0.003, 5)
    }
    return
  }
  if (id === 7 || id === 1 || id === 6) {
    const sea = id === 7
    rod(sea ? bronze : leather, [0, -1.77, -0.062], [0, 1.726, 0.038], 0.058)
    for (const y of [-1.717, -0.276, 0.231, 1.184, 1.422]) rod(gold, [0, y, 0], [0, y + 0.113, 0], 0.086)
    if (sea)
      for (const s of sides) {
        sweep(gold, [
          [0, 1.256, 0, 0.095],
          [s * 0.293, 1.509, 0, 0.098],
          [s * 0.389, 1.801, 0, 0.077],
          [s * 0.405, 2.089, 0, 0.05],
          [s * 0.51, 2.396, 0, 0.001],
        ])
        gem(aqua, s * 0.39, 1.981, 0.054, 0.047, 0.302, 0.052)
      }
    gem(sea ? gold : steel, 0, sea ? 2.015 : 1.907, 0.021, 0.148, sea ? 0.633 : 0.48, 0.107)
    gem(sea ? aqua : light, 0, sea ? 1.935 : 1.907, 0.101, 0.078, 0.338, 0.051)
    return
  }
  if (id === 8) {
    rod(gold, [0, 0, -0.282], [0, 0, 0.258], 0.066)
    rod(brass, [-0.24, 0, 0.151], [0.24, 0, 0.151], 0.052)
    rod(steel, [0, 0, 0.2], [0, 0.26, 1.336], 0.18, 0.006, 4)
    return
  }
  const magic = id === 3 ? '#57ff63' : id === 9 ? light : '#fdaaff'
  rod(brass, [0, -1.48, 0], [0, 1.13, 0], 0.051)
  ring(gold, 0, 1.445, 0, 0.326, 0.049)
  gem(magic, 0, 1.452, 0, 0.151, 0.355, 0.145)
  for (const s of sides)
    sweep(gold, [
      [0, 0.782, 0, 0.069],
      [0.23 * s, 1.212, 0, 0.051],
      [s * 0.454, 1.48, 0, 0.04],
      [s * 0.296, 1.924, 0, 0.001],
    ])
}

function hero(root, variant, side, mat) {
  const [id, faceId, weapon, swatch] = variants[variant] || [variant, variant, null, palette[variant]]
  const [face, , suit, lining] = swatch
  const [team, glow] = colors(side)
  const giant = id === 2,
    sea = id === 7,
    siren = id === 4,
    winged = id === 8 || siren
  const body = batch(mat)
  const extension = giant ? 0.15 : 0.407
  const top = batch(mat)
  head(top, faceId, swatch)
  regalia(top, variant, swatch)
  const skull = top.mesh('head', root, 0, 3.267 + extension, 0)
  skull.geometry.translate(0, -3.267, 0)
  skull.scale.setScalar(giant ? 0.974 : sea ? 0.809 : 0.778)
  const wide = torso(body, id, side, swatch)
  const core = body.mesh('body', root, 0, extension, 0)
  if (id === 3 || id === 9 || id === 4) {
    // Let the robe hem hang just above the sandals.
    const vertices = core.geometry.getAttribute('position')
    for (let i = 0; i < vertices.count; i++) {
      const h = vertices.getY(i)
      if (h < 1.7) vertices.setY(i, h - extension * (1 - h / 1.7))
    }
    core.geometry.computeVertexNormals()
  }
  feet(root, id, mat, swatch, extension)
  const k = giant ? 0.814 : variant === 17 ? 0.727 : sea ? 0.697 : id === 6 && variant === 6 ? 0.557 : 0.625
  root.scale.set(k * (giant ? 1.04 : sea ? 0.979 : 0.89), k, k * 0.936)
  for (const s of sides) {
    const b = batch(mat)
    const { ball, rod, sweep, gem } = b
    const armor = sea ? '#587380' : giant ? iron : brass
    const r = giant ? 0.318 : sea ? 0.253 : 0.181
    const elbow = [s * 0.198, -0.705, variant === 0 || weapon === 'bow' || weapon === 'venom' ? 0.203 : 0.123]
    const fist =
      s === 1
        ? [giant ? 0.299 : 0.166, id === 0 ? -0.413 : sea ? -0.452 : -0.618, 0.812]
        : id === 0
          ? [0.495, -0.383, 0.701]
          : id === 1
            ? [-0.029, -0.61, 0.721]
            : [-0.129, giant ? -0.892 : -0.948, sea ? 0.531 : 0.32]
    rod(face, [0, 0.045, 0], elbow, r, r * 0.71)
    ball(face, s * 0.089, -0.365, 0.091, r * 0.997, r * 1.245, r)
    rod(face, elbow, fist, r * 0.815, r * 0.52)
    ball(face, ...fist, r * 0.811, r * 0.933, r * 0.799)
    for (let i = 0; i < 3; i++)
      rod(
        face,
        [fist[0] + s * r * 0.59, fist[1] + r * (0.52 - i * 0.473), fist[2]],
        [fist[0], fist[1] + r * (0.52 - i * 0.473), fist[2] + r * 0.834],
        r * 0.242,
      )
    const until = (t) => fist.map((end, i) => elbow[i] + (end - elbow[i]) * t)
    rod(lining, until(0.11), until(0.79), r * 1.023, r * 0.76, 9)
    for (let i = 0; i < 3; i++)
      rod(i === 1 ? bronze : gold, until(0.125 + 0.28 * i), until(0.203 + 0.28 * i), r * (1.08 - i * 0.123))
    // Layered pauldrons with contrasting metal lips, inset gems and crest.
    for (let j = 0; j < 3; j++) {
      const rad = r * (1.47 - j * 0.166)
      const v = [s * (0.191 - j * 0.081), -0.197 + j * 0.14, -0.017]
      ball(j === 2 ? armor : team, ...v, rad, 0.171, rad * 1.217, 0, 0, -s * 0.5)
      ball(j === 2 ? gold : armor, v[0], v[1] - 0.044, v[2], rad * 1.047, 0.139, rad * 1.247, 0, 0, -s * 0.5)
    }
    gem(glow, 0.216 * s, 0.011, r * 0.923, 0.063, 0.154, 0.118, 0.083, 0, 0.26 * s)
    if (sea || giant)
      for (let j = 0; j < 3; j++) {
        rod(
          giant ? ivory : gold,
          [0.139 * s, 0.14, 0.237 - 0.219 * j],
          [s * (0.32 + j * 0.082), 0.393, 0.3 - 0.35 * j],
          0.093,
          0.001,
          5,
        )
      }
    const arm = b.mesh(s === 1 ? 'weapon' : 'arm', root, wide * s, 3.032 + extension, 0)
    arm.scale.y = 1.073
    if (s === 1 || variant === 1 || variant === 17 || weapon === 'knives') {
      const tool = batch(mat)
      if (variant === 17 && s === -1) wallShield(tool, team)
      else if (weapon) wield(tool, weapon, side)
      else if (s === 1) equipment(tool, id, side)
      else lionShield(tool, team, glow)
      const mesh = tool.mesh('gear', arm, fist[0], fist[1], fist[2] + (s < 0 ? 0.121 : 0))
      mesh.rotation.set(
        s === 1 ? 0.06 : -0.114,
        s === 1 ? -0.146 : -0.424,
        s === 1 ? (id === 2 ? -0.557 : -0.134) : 0.079,
      )
      if (weapon === 'axe' || weapon === 'blade' || weapon === 'blood' || weapon === 'knives')
        mesh.rotation.z = s * -0.524
      if (variant === 17 && s === -1) {
        mesh.position.set(0.09, -0.947, 0.642)
        mesh.rotation.x = -0.05
      }
    }
    if (winged || variant === 19) {
      const v = batch(mat),
        k = siren ? 1.18 : 0.82
      for (let i = 0; i < 10; i++) {
        v.sweep(siren ? ['#6136be', '#a459d7', '#482481'][i % 3] : i % 2 ? flax : ivory, [
          [0, 0.019, 0, 0.149],
          [s * 0.52 * k, 0.74 * k, -0.37, 0.194],
          [s * (1.271 - 0.062 * i) * k, (1.034 - i * 0.144) * k, -0.423 - 0.062 * i, 0.171],
          [s * (2.013 - 0.094 * i) * k, (1.677 - i * 0.285) * k, -0.516 - 0.094 * i, 0.011],
        ])
      }
      v.mesh(s === 1 ? 'wingR' : 'wingL', root, s * 0.359, 2.79 + extension, -0.279)
    }
  }
}

function beast(root, pig, side, mat, hound) {
  const [team, glow] = colors(side),
    fur = pig ? '#df8279' : hound ? '#33242b' : '#95512a',
    muzzle = pig ? '#ad4844' : '#351e20'
  const b = batch(mat),
    { ball, sweep, rod, gem, ring, box } = b
  sweep(
    fur,
    [
      [0, 0.731, -0.93, 0.022],
      [0, 0.78, -0.68, 0.297, 0.374],
      [0, 0.814, -0.091, 0.21, 0.284],
      [0, 0.89, 0.351, 0.359, 0.441],
      [0, 1.025, 0.599, 0.027],
    ],
    10,
  )
  sweep(fur, [
    [0, 0.757, 0.124, 0.236],
    [0, 1.137, 0.478, 0.332],
    [0, 1.373, 0.635, 0.27],
    [0, 1.439, 0.653, 0.053],
  ])
  ball(fur, 0, 1.275, 0.664, 0.339, 0.317, 0.389)
  ball(pig ? muzzle : leather, 0, 1.201, 0.956, 0.207, 0.175, 0.278)
  ball(muzzle, 0, 1.241, 1.164, 0.148, 0.091, 0.113)
  for (const s of sides) {
    ball(dark, s * 0.15, 1.353, 0.967, 0.048, 0.037, 0.03)
    sweep(muzzle, [
      [s * 0.198, 1.449, 0.524, 0.126],
      [s * 0.261, 1.648, 0.556, 0.091],
      [s * 0.357, 1.846, 0.483, 0.004],
    ])
    if (!pig) gem(ivory, 0.119 * s, 1.136, 1.059, 0.032, 0.097, 0.041)
    ball(fur, s * 0.213, 0.755, -0.504, 0.195, 0.33, 0.259)
    const leg = batch(mat)
    for (const z of sides) {
      leg.sweep(fur, [
        [0, 0.071, z * 0.448, 0.107],
        [0, -0.216, z * 0.442 - 0.09, 0.086],
        [0, -0.502, z * 0.519, 0.061],
      ])
      leg.ball(muzzle, 0, -0.526, z * 0.519 + 0.058, 0.09, 0.062, 0.153)
    }
    leg.mesh(s === 1 ? 'left' : 'right', root, s * 0.212, 0.603, 0)
  }
  ring(team, 0, 1.034, 0.415, 0.356, 0.089, -0.795)
  gem(gold, 0, 0.78, 0.72, 0.079, 0.156, 0.046)
  box(team, 0, 1.069, -0.213, 0.441, 0.09, 0.471)
  gem(glow, 0, 1.124, -0.211, 0.102, 0.074, 0.187)
  sweep(fur, [
    [0, 0.896, -0.544, 0.107],
    [0.026, 0.689, -1.056, 0.078],
    [0.167, 0.912, -1.471, 0.071],
    [0.305, 1.072, -1.585, 0.01],
  ])
  if (hound) {
    for (const s of sides) {
      const head = batch(mat)
      head.sweep(fur, [
        [-s * 0.447, -0.446, -0.361, 0.237],
        [-s * 0.204, -0.103, -0.22, 0.282],
        [0, 0.08, 0.02, 0.241],
      ])
      jaws(head, fur, true)
      head.mesh(s === 1 ? 'jawL' : 'jawR', root, s * 0.554, 1.135, 0.514).rotation.y = s * 0.316
    }
    b.ring(gold, 0, 1.024, 0.45, 0.38, 0.04, -0.7)
  }
  b.mesh('body', root)
  root.scale.setScalar(pig ? 0.594 : hound ? 1.167 : 0.689)
}

function jaws(b, hide, wolf = false) {
  const { sweep, rod, gem, ball } = b
  ball(hide, 0, 0.12, 0, 0.322, 0.253, 0.409)
  ball(hide, 0, 0.047, 0.359, 0.266, 0.165, 0.354)
  ball(wolf ? '#160f19' : hide, 0, 0.114, 0.621, 0.149, 0.097, 0.151)
  ball('#3b1017', 0, -0.089, 0.279, 0.231, 0.119, 0.271)
  sweep(hide, [
    [0, -0.039, -0.094, 0.21],
    [0, -0.201, 0.257, 0.147, 0.239],
    [0, -0.22, 0.55, 0.079, 0.145],
    [0, -0.165, 0.64, 0.013],
  ])
  for (const s of sides) {
    sweep(hide, [
      [0.148 * s, 0.214, -0.17, 0.153],
      [0.263 * s, 0.326, -0.224, 0.12],
      [0.371 * s, 0.588, -0.415, 0.003],
    ])
    gem(wolf ? '#ff6c33' : aqua, s * 0.209, 0.217, 0.281, 0.06, 0.043, 0.06)
    sweep(hide, [
      [s * 0.092, 0.265, 0.348, 0.038],
      [s * 0.262, 0.311, 0.164, 0.081],
      [s * 0.31, 0.281, -0.129, 0.02],
    ])
    for (let i = 0; i < 4; i++) {
      const z = 0.59 - i * 0.1
      rod(ivory, [s * 0.173, 0.038, z], [s * 0.167, i === 1 ? -0.19 : -0.094, z - 0.016], 0.047, 0.002, 5)
    }
  }
}
function scylla(root, side, mat) {
  const [team, glow] = colors(side),
    hide = '#225563'
  const b = batch(mat)
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4
    b.sweep(i % 2 ? team : hide, [
      [0, 0.669, 0, 0.407],
      [sin(a) * 0.554, 0.369, cos(a) * 0.557, 0.209],
      [sin(a) * 0.911, 0.126, cos(a) * 0.899, 0.128],
      [sin(a + 0.445) * 1.191, 0.088, cos(a + 0.449) * 1.177, 0.029],
    ])
  }
  b.mesh('body', root)
  for (const s of [-1, 0, 1]) {
    const n = batch(mat),
      h = s ? 2.161 : 2.867
    const path = [
      [0, 0.339, 0, 0.358],
      [s * 0.519, 0.862, -0.126, 0.312],
      [s * 0.983, h - 0.683, -0.326, 0.238],
      [s * 0.978, h - 0.172, -0.179, 0.189],
      [s * 0.838, h, 0.047, 0.163],
    ]
    n.sweep(hide, path, 12)
    n.sweep(
      '#adcab6',
      path.map(([x, y, z, r]) => [x, y, z + 0.62 * r, r * 0.46, r * 0.61]),
      8,
    )
    for (let j = 0; j < 8; j++) {
      const q = j / 8
      n.gem(
        j % 2 === 0 ? glow : team,
        s * (0.789 + 0.21 * sin(q * PI)),
        h - 0.915 + 1.213 * q,
        -0.512 + 0.094 * q,
        0.11,
        0.182,
        0.244,
        0.526,
      )
    }
    const neck = n.mesh('jaw' + s, root)
    const skull = batch(mat)
    jaws(skull, hide)
    const piece = skull.mesh('skull', neck, s * 0.838, h, 0.12)
    piece.rotation.y = -s * 0.295
  }
  root.scale.setScalar(0.922)
}
function structure(root, id, side, mat) {
  const b = batch(mat),
    { box, rod, cone, ball, gem, loft, sweep, ring } = b
  const [team, glow, deep] = colors(side)
  const timber = '#724124'
  const plinth = (k = 1) => {
    box(shade, 0, 0.103, 0, 1.805 * k, 0.229, 1.573 * k)
    box(stone, 0, 0.215, 0, 1.694 * k, 0.151, 1.414 * k)
    box(deep, 0, 0.34, 0, 1.578 * k, 0.174, 1.307 * k)
    box(gold, 0, 0.431, 0, 1.595 * k, 0.057, 1.326 * k)
  }
  if (id === 28) {
    // Timber horse on two axles, facing the opposite shore.
    box(timber, 0, 0.277, 0, 1.084, 0.176, 2.216)
    for (const k of sides)
      for (const s of sides) {
        cone(brass, k * 0.621, 0.254, s * 0.724, 0.244, 0.244, 0.146, 10, 0, 0, PI / 2)
        ring(iron, k * 0.621, 0.254, s * 0.724, 0.248, 0.038, 0, PI / 2, 0)
        rod(timber, [k * 0.346, 0.274, s * 0.788], [k * 0.347, 1.437, s * 0.523], 0.098, 0.211, 4)
      }
    for (let j = 0; j < 8; j++) {
      const z = j * 0.216 - 0.732
      box(j % 2 ? '#af7643' : '#936039', 0, 1.32, z, 0.986 - 0.14 * z * z, 0.793 - 0.29 * z * z, 0.202)
    }
    for (const k of sides) {
      box(brass, 0, 1.321, k * 0.42, 1, 0.822, 0.071)
      box(team, k * 0.507, 1.241, 0, 0.065, 0.58, 0.67)
      gem(gold, k * 0.54, 1.236, 0, 0.042, 0.231, 0.21)
    }
    rod(timber, [0, 1.607, -0.682], [0, 0.965, -1.423], 0.15, 0.044, 5)
    sweep(
      '#9e6337',
      [
        [0, 1.247, 0.453, 0.397],
        [0, 2.173, 0.643, 0.34],
        [0, 2.211, 0.983, 0.223],
        [0, 1.921, 1.349, 0.148],
      ],
      7,
    )
    for (const s of sides) {
      gem(brass, 0.134 * s, 2.547, 0.688, 0.085, 0.244, 0.115, 0.131)
      ball(ebony, 0.221 * s, 2.215, 1.005, 0.045, 0.044, 0.061)
    }
    for (let i = 0; i < 7; i++) box(iron, 0, 1.683 + i * 0.147, 0.168 + i * 0.038, 0.153, 0.113, 0.357, -0.242)
  } else if (id === 29) {
    plinth(0.9)
    cone(iron, 0, 0.966, 0, 0.44, 0.547, 1.033, 10)
    cone(gold, 0, 1.522, 0, 0.61, 0.58, 0.133)
    ball(stone, 0, 2.061, 0, 0.505, 0.692, 0.481)
    for (const s of sides) {
      gem(glow, 0.211 * s, 2.107, 0.421, 0.108, 0.058, 0.077, 0, 0, s * 0.147)
      b.gem(marble, 0, 1.996, 0.485, 0.061, 0.149, 0.061)
    }
    for (let i = 0; i < 14; i++) {
      const a = (i * tau) / 14,
        t = sin(a),
        q = cos(a)
      const end = [0.634 * t, 2.248 + q * 0.608, 0.389]
      sweep(i % 2 ? '#52675b' : '#668769', [
        [0.42 * t, 2.22 + q * 0.33, -0.21, 0.129],
        [0.645 * t, 2.26 + 0.661 * q, -0.022, 0.139],
        [0.88 * t, 2.211 + 0.732 * q, 0.179, 0.105],
        [...end, 0.069],
      ])
      gem(gold, ...end, 0.098, 0.104, 0.149)
    }
  } else if (id === 30 || id === 44) {
    plinth(1.12)
    for (const s of sides) {
      cone(stone, s * 0.71, 1.363, 0, 0.213, 0.27, 1.79, 10)
      for (const y of [0.536, 2.12, 2.252]) box(y === 2.12 ? gold : marble, s * 0.71, y, 0, 0.564, 0.132, 0.57)
      for (let i = -1; i <= 1; i++)
        rod(shade, [s * 0.714 + i * 0.122, 0.658, 0.209], [s * 0.714 + i * 0.122, 2.079, 0.16], 0.019)
    }
    if (id === 30) {
      for (const s of sides)
        sweep(glow, [
          [s * 0.663, 2.35, 0, 0.119],
          [s * 0.24, 1.857, 0.152, 0.088],
          [s * 0.457, 1.804, 0.181, 0.074],
          [0, 1.292, 0.21, 0.028],
        ])
      b.gem(gold, 0, 1.212, 0.218, 0.21, 0.44, 0.211)
      cone(brass, 0, 0.66, 0, 0.418, 0.252, 0.31)
    } else {
      box(deep, 0, 1.399, -0.12, 1.36, 1.866, 0.19)
      box(ebony, 0, 1.26, 0.065, 0.939, 1.693, 0.141)
      box(stone, 0, 2.384, 0, 2.084, 0.187, 0.762)
      for (const s of sides) box(team, s * 0.342, 1.294, 0.36, 0.588, 1.658, 0.148, 0, s * 0.69)
      ball(ivory, 0, 2.568, 0.33, 0.299, 0.273, 0.203)
      for (const s of sides) ball(iron, 0.11 * s, 2.566, 0.532, 0.068, 0.076, 0.026)
      for (let i = 0; i < 3; i++) box(marble, 0, 0.454 - i * 0.144, 0.548 + i * 0.192, 1.232, 0.135, 0.413)
    }
  } else if (id === 31) {
    plinth(0.866)
    for (const s of sides) {
      sweep(gold, [
        [0, 0.512, 0, 0.183],
        [s * 0.626, 0.898, 0, 0.116],
        [s * 0.831, 1.62, 0, 0.089],
        [s * 0.706, 2.256, 0, 0.134],
        [s * 0.531, 2.361, 0, 0.044],
      ])
      ring(brass, s * 0.6, 2.12, 0, 0.188, 0.056)
    }
    rod(brass, [-0.821, 1.99, 0], [0.821, 1.99, 0], 0.076)
    for (let i = -3; i <= 3; i++) rod(i % 2 ? glow : ivory, [i * 0.145, 0.714, 0], [i * 0.154, 1.954, 0], 0.017)
    box(team, 0, 0.757, 0, 1.16, 0.19, 0.194)
  } else if (id === 45) {
    for (const s of sides) {
      box(timber, 0.59 * s, 0.298, 0, 0.212, 0.203, 2.213)
      rod(timber, [s * 0.528, 0.261, 0.879], [s * 0.452, 1.399, 0], 0.149, 0.106, 5)
      rod(timber, [s * 0.534, 0.261, -0.852], [s * 0.452, 1.399, 0], 0.149, 0.106, 5)
      for (const z of sides) cone(brass, s * 0.683, 0.342, z * 0.743, 0.294, 0.294, 0.176, 12, 0, 0, PI / 2)
    }
    rod(team, [-0.739, 1.341, 0], [0.739, 1.341, 0], 0.144)
    const arm = batch(mat)
    arm.rod(leather, [0, -0.784, 0.636], [0, 0.826, -0.89], 0.126, 0.105)
    arm.cone(brass, 0, 0.84, -0.927, 0.439, 0.272, 0.297, 9)
    arm.ball(stone, 0, 1.017, -0.931, 0.351, 0.375, 0.347)
    arm.mesh('lever', root, 0, 1.341, 0)
  } else if (id === 46) {
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.731
      for (const s of sides) rod(bronze, [x - s * 0.409, 0.04, 0], [x + s * 0.599, 1.98, 0.05], 0.061, 0.028)
      cone(brass, x, 0.683, i ? 0.089 : 0.218, 0.558, 0.574, 0.132, 16, PI / 2)
      cone(team, x, 0.683, i ? 0.172 : 0.307, 0.487, 0.494, 0.116, 16, PI / 2)
      ring(gold, x, 0.683, i ? 0.24 : 0.381, 0.452, 0.033)
      gem(light, x, 0.683, i ? 0.249 : 0.397, 0.19, 0.331, 0.145)
    }
  } else if (id === 47) {
    for (const [h, r] of [
      [0.185, 1.012],
      [0.834, 0.674],
      [1.493, 0.431],
    ]) {
      cone(marble, 0, h, 0, r, r * 0.61, 0.34, 16)
      cone(aqua, 0, h + 0.181, 0, r * 0.924, r * 0.924, 0.036, 16)
      ring(brass, 0, h + 0.154, 0, r, 0.046, PI / 2)
      cone(stone, 0, h + 0.442, 0, 0.175, 0.232, 0.544, 10)
      for (let i = 0; i < 5; i++) {
        const x = r * sin((i * tau) / 5),
          z = r * cos((i * tau) / 5)
        sweep(glow, [
          [x * 0.876, h + 0.203, z * 0.876, 0.02],
          [x * 1.071, h + 0.245, z * 1.071, 0.036],
          [x * 1.167, h - 0.225, z * 1.167, 0.011],
        ])
      }
    }
    gem(glow, 0, 2.124, 0, 0.184, 0.389, 0.178)
  }
  b.mesh('body', root)
}

export function sculptures() {
  const shapes = new Map()
  // Light the carved volumes in view space. Quantise *after* lighting so
  // even metallic trim and hit highlights use the same two inks as the map.
  const mat = new T.ShaderMaterial({
    vertexColors: true,
    uniforms: { hit: { value: 0 } },
    vertexShader: `
      varying vec3 surface;
      varying vec3 pos;
      varying float albedo;
      void main() {
        surface=normalize(normalMatrix*normal);
        pos=position;
        albedo=sqrt(dot(color,vec3(.25,.62,.13)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float hit;
      varying vec3 surface;
      varying vec3 pos;
      varying float albedo;
      void main() {
        vec3 n=normalize(surface);
        float front=max(0.,dot(n,normalize(vec3(-.61,.78,.42))));
        float edge=pow(1.-abs(n.z),3.);
        float reverse=max(0.,dot(n,normalize(vec3(.8,.44,-.31))));
        // Raked cuts stay on the object on a rotating figurine. At board
        // scale use broad facets and a sparse ordered screen instead.
        float detail=1.-smoothstep(.022,.055,length(fwidth(pos)));
        float cuts=fract(dot(pos,vec3(12.,23.,8.)));
        vec2 px=mod(floor(gl_FragCoord.xy),2.);
        float stipple=(2.*px.x+3.*px.y-4.*px.x*px.y)/4.;
        float hatch=mix(stipple,cuts,detail);
        float light=albedo*(.48+.49*front)+.24*front+.47*reverse+.69*edge+.069*(1.-detail);
        float ink=step(.28+.39*hatch,light+hit);
        gl_FragColor=vec4(vec3(ink),1.);
      }`,
  })
  const flash = mat.clone()
  flash.uniforms.hit.value = 0.26

  const get = (id, side) => {
    const key = (id + 4) * 2 + (side === 1 ? 1 : 0)
    if (!shapes.has(key)) {
      const root = new T.Group()
      if (id === 5 || id === -3 || id === 23) beast(root, id === -3, side, mat, id === 23)
      else if (id === 22) scylla(root, side, mat)
      else if (cards[id]?.type === 'building' && id >= 28) structure(root, id, side, mat)
      else if (cards[id]?.type === 'building') outpost(root, id, side, mat)
      else hero(root, id, side, mat)
      shapes.set(key, root)
    }
    return shapes.get(key).clone()
  }
  const dispose = () => {
    shapes.forEach((o) => o.traverse((m) => m.geometry?.dispose()))
    shapes.clear()
    mat.dispose()
    flash.dispose()
  }
  return { get, dispose, mat, flash }
}

export function pose(root, e, t, dt, models) {
  const mobile = e.c.type === 'unit',
    pig = e.hex > 0,
    id = e.c.id
  const giant = id === 2 && !pig,
    bow = e.c.shot === 'arrow'
  const step = e.walk * (giant ? 4.7 : id === 5 ? 8.35 : 6.1)
  const walk = e.moving ? sin(step) : 0
  const wind = e.wind > 0 ? Math.sin(PI * 0.5 * (1 - Math.min(1, e.wind / (giant ? 0.39 : 0.15)))) : 0
  const strike = e.attack > 0 ? Math.sin(PI * Math.sqrt(1 - e.attack * 4)) : 0
  const swing = strike - wind,
    hit = Math.max(0, e.flash * 9)
  const yaw = mobile || [14, 28, 45].includes(id) ? PI - e.yaw : e.side === 1 ? PI : 0
  if (!root.userData.set) {
    root.rotation.y = yaw
    root.userData.set = true
    if (mobile) root.scale.multiplyScalar(giant ? 1.03 : 1.09)
  }
  const delta = yaw - root.rotation.y
  root.rotation.y += Math.atan2(sin(delta), cos(delta)) * Math.min(1, dt * 18)
  const forward = mobile ? (e.c.shot ? -0.076 : giant ? 0.39 : 0.27) * strike - 0.1 * wind - 0.085 * hit : 0
  const side = mobile && e.moving ? 0.044 * cos(step) : 0
  const bob = mobile ? 0.043 * sin(2.8 * t + e.key) + Math.abs(walk) * 0.117 - 0.066 * wind : 0
  const flight = e.c.flying && !pig ? 0.66 + 0.164 * sin(t * 4 + e.key) : 0
  const rise = e.delay > 0 ? Math.min(1, e.delay / 0.51) ** 2 : 0
  root.position.set(
    e.x + sin(e.yaw) * forward + cos(e.yaw) * side,
    flight + bob - rise * 1.57,
    -e.y - cos(e.yaw) * forward + sin(e.yaw) * side,
  )
  root.rotation.order = 'YXZ'
  root.rotation.z = mobile ? walk * 0.067 + (bow ? -0.048 : 0.073) * swing : 0
  root.rotation.x = mobile ? swing * (giant ? 0.221 : bow ? 0.041 : 0.117) + Math.abs(walk) * 0.055 - hit * 0.106 : 0
  const material = e.flash > 0.038 ? models.flash : models.mat
  for (const m of root.children) {
    m.material = material
    if (m.children.length) m.children[0].material = material
    if (m.name === 'head') {
      m.rotation.x = -swing * 0.152 + 0.035 * cos(3 * t + e.key)
      m.rotation.y = 0.084 * walk + 0.11 * swing
    }
    if (m.name === 'lever') m.rotation.x = swing * 1.265
    if (m.name.startsWith('jaw')) {
      m.rotation.x = sin(3.1 * t + (m.position.x || Number(m.name.slice(3))) * 9) * 0.093 + swing * 0.264
    }
    if (m.name === 'left' || m.name === 'right') m.rotation.x = walk * 0.8 * (m.name === 'left' ? 1 : -1)
    if (m.name === 'weapon' || m.name === 'arm') {
      const main = m.name === 'weapon'
      if (bow) {
        m.rotation.x = main ? -0.58 - 0.54 * wind + 0.16 * strike : -0.22 - 0.51 * wind - 0.38 * strike
        m.rotation.y = main ? wind * 0.56 : -wind * 0.26
      } else {
        m.rotation.x = main
          ? -0.195 - (giant ? 1.76 : 1.12) * wind + 0.72 * strike
          : -0.21 + (giant ? -0.75 : 0.29) * wind - 0.29 * strike
        m.rotation.z = (main ? 1 : -1) * (0.11 + 0.33 * wind)
        m.rotation.y = main ? 0.56 * swing : 0
      }
      m.rotation.x += walk * (main ? -0.32 : 0.32)
    }
    if (m.name === 'wingR' || m.name === 'wingL')
      m.rotation.y = (m.name === 'wingL' ? 1 : -1) * (0.44 + 0.69 * sin(t * 10 + e.key))
  }
}
