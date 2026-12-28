import { furnishGarden, gardenTrails } from './community-gardens.mjs'
import { creek, riverWidth, southBridge } from '../src/town-stream'
import { atVenue, dinerJunction, entranceWalks, inExpansion } from '../src/town-sites'
import { plazaFountain } from '../src/fountain'
import { pavilion } from '../src/theater-plan'
import { townPoint, greenways, promenade, valley } from '../src/hills-overview'
import { hillside, groundHeight, workshopSite } from '../src/hills-plan'
// Bake the park around the four room cutaways. Separate foreground foliage
// keeps the promenade in front of the buildings. Coordinates are in metres.
import * as T from 'three'
import plan from '../assets/venues/community.json'

const pi = Math.PI
const square = new T.BoxGeometry()
const stone = new T.DodecahedronGeometry(1)
const crown = new T.IcosahedronGeometry(1, 1)
const drum = new T.CylinderGeometry(1, 1, 1, 40)
const stem = new T.CylinderGeometry(0.78, 1, 1, 9)
const tip = new T.ConeGeometry(1, 1, 9)
const matte = new T.MeshStandardMaterial({ roughness: 0.88, flatShading: true })
const lamp = new T.MeshBasicMaterial()
const turn = pi / 2

export function district(night, resolution = 4096, { bakingMap = false, cover = null } = {}) {
  let sequence = 397
  const rand = () => (sequence = (Math.imul(1664525, sequence) + 1013904223) >>> 0) / 4294967296
  const pick = (items) => items[Math.floor(rand() * items.length)]
  const scene = new T.Scene()
  const low = new T.Group(),
    high = new T.Group()
  scene.add(low, high)
  let group = low
  const camera = new T.OrthographicCamera(-plan.width / 2, plan.width / 2, plan.height / 2, -plan.height / 2, 1, 480)
  const { yaw, pitch } = plan
  camera.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(215)
  camera.lookAt(0, 0, 0)
  scene.add(new T.HemisphereLight(night ? 0x86a6ff : 0xfffef1, night ? 0x454b83 : 0xb2bcce, night ? 0.32 : 1.84))
  const sun = new T.DirectionalLight(night ? 0x9ebaff : 0xffebd5, night ? 0.17 : 2.14)
  sun.position.set(81, 153, -54)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(resolution)
  Object.assign(sun.shadow.camera, { left: -84, right: 84, bottom: -84, top: 84, near: 12, far: 334 })
  sun.shadow.bias = -0.00008
  sun.shadow.normalBias = 0.022
  sun.shadow.radius = 3
  scene.add(sun)
  const rail = 0x43555b,
    dark = 0x32434c,
    wood = 0xaf7051
  const lampWhite = night ? 0xffedba : 0xf2e9d6
  const leaf = [0x528353, 0x5b9058, 0x82a355, 0x477964, 0x4f8760, 0x54955e, 0x70a052]
  const bloom = [0xffac68, 0xe07b69, 0xffecb4, 0xc3aad9, 0xffbd4e]
  const paint = (color, lit = false) => {
    const key = color + (lit ? '.light' : '')
    if (!paints.has(key)) {
      const mat = (lit ? lamp : matte).clone()
      mat.color.set(color)
      paints.set(key, mat)
    }
    return paints.get(key)
  }
  const paints = new Map()
  function piece(shape, x, y, z, w, h, d, color, angle = 0, lit = false) {
    const mesh = new T.Mesh(shape, paint(color, lit))
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    mesh.rotation.y = angle
    mesh.castShadow = !lit && h > 0.032
    mesh.receiveShadow = !lit
    group.add(mesh)
    return mesh
  }
  const box = (x, y, z, w, h, d, color, a = 0, lit = false) => piece(square, x, y, z, w, h, d, color, a, lit)
  const disk = (x, y, z, r, h, color, lit = false) => piece(drum, x, y, z, r, h, r, color, 0, lit)
  const ball = (x, y, z, r, color, aspect = 1) => piece(stone, x, y, z, r, r * aspect, r, color, rand() * pi)
  function rounded(x, y, z, w, h, d, r, color, lit = false) {
    const a = w / 2,
      b = d / 2
    const p = new T.Shape()
    p.moveTo(-a + r, -b)
    p.lineTo(a - r, -b)
    p.absarc(a - r, -b + r, r, -turn, 0)
    p.lineTo(a, b - r)
    p.absarc(a - r, b - r, r, 0, turn)
    p.lineTo(-a + r, b)
    p.absarc(-a + r, b - r, r, turn, pi)
    p.lineTo(-a, -b + r)
    p.absarc(-a + r, -b + r, r, pi, 3 * turn)
    const shape = new T.ExtrudeGeometry(p, { depth: h, bevelEnabled: false, curveSegments: 5 })
    shape.rotateX(-turn).translate(0, -h / 2, 0)
    const mesh = piece(shape, x, y, z, 1, 1, 1, color, 0, lit)
    mesh.castShadow = h > 0.05 && !lit
    return mesh
  }
  function at(x, z, a, fn) {
    const parent = group
    group = new T.Group()
    group.position.set(x, 0, z)
    group.rotation.y = a
    parent.add(group)
    fn()
    group = parent
  }
  const plane = new T.PlaneGeometry(1, 1).rotateX(-turn)
  function surface(x, z, w, d, material, y = 0.17) {
    const mesh = new T.Mesh(plane, material)
    mesh.scale.set(w, 1, d)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  function halo(color, mode, soft = false) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    const radial = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    radial.addColorStop(0, '#fff')
    if (soft) {
      radial.addColorStop(.13, '#ffffffb4')
      radial.addColorStop(.38, '#ffffff50')
      radial.addColorStop(.67, '#ffffff15')
    } else radial.addColorStop(0.38, '#ffffff98')
    radial.addColorStop(1, '#ffffff00')
    ctx.fillStyle = radial
    ctx.fillRect(0, 0, 128, 128)
    return new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      color,
      transparent: true,
      depthWrite: false,
      blending: mode,
    })
  }
  const warm = halo(0xffb967, T.AdditiveBlending, true),
    amber = halo(0xffce7a, T.AdditiveBlending, true),
    doorway = halo(0xffb862, T.AdditiveBlending, true),
    dim = halo(0x0e1b22, T.NormalBlending)
  dim.opacity = 0.32
  warm.opacity = .67
  amber.opacity = .82
  doorway.opacity = .48
  const shade = (x, z, w, d, y = 0.17) => surface(x, z, w, d, dim, y)
  function light(x, z, y = 2.9, r = 5, base = 0.175) {
    if (!night) return
    surface(x, z, r, r, warm, base)
    const size = Math.min(3.6, r * .53)
    const glow = surface(x, z, size, size, amber, y)
    // Put the diffuse glow just in front of the opaque lamp housing.
    glow.quaternion.copy(camera.quaternion)
    glow.rotateX(turn)
    glow.translateY(.25)
  }
  function ring(x, y, z, start, end, color, lit = false) {
    const mesh = piece(new T.RingGeometry(start, end, 96).rotateX(-turn), x, y, z, 1, 1, 1, color, 0, lit)
    mesh.castShadow = false
  }
  const { north, west, east, south, bank, porch, grove, bend } = plan.paths
  const walks = [
    [north, 3.15],
    [west, 3.18],
    [east, 3.62],
    [south, 3.32],
    [bank, 2.26],
    [porch, 2.62],
    [grove, 2.12],
    [bend, 2.53],
    [[north[0], [-3.6, -34], [0.4, -40], [0.24, -46], [-4.4, -56], [-2, -74], [7, -88], [10, -110], [21, -140]], 2.95],
    [
      [
        [-3.58, -32],
        [-9, -30.51],
        [-24.43, -27.4],
        [-32, -26.4],
        [-35.77, -20.12],
        [-35.9, -10],
        [-34.7, -5.72],
        [-32.24, -1],
        [-27, 2.6],
      ],
      1.9,
    ],
    [[[-3.58, -32], [9.58, -31.1], [17.65, -31.32], [24.05, -29.49], grove[0]], 2.04],
    [[west[0], [-32, 4], [-38, 5.14], [-46, 4.65], [-58, 0.42], [-68, 8], [-93, 15], [-116, 10], [-155, 4]], 2.96],
    [[east.at(-1), bend[0]], 2.66],
    [[[-24.28, 2.78], [-25.3, 7.22], [-25.56, 15], [-26, 22.4], bank[0]], 2.38],
    [
      [
        [-22.76, 2.36],
        [-22.59, -0.02],
        atVenue('office', -6.5, 13.7),
      ],
      2.27,
    ],
    [
      [
        [27.3, -2.5],
        [35, -4.3],
        [41.4, -5],
        [48.3, -6.26],
        [56, -9.2],
        [76, -17],
        [89, -16],
        [114, -29],
        [139, -24],
      ],
      2.52,
    ],
    ...entranceWalks(),
    [[porch.at(-1), bend.at(-1)], 2.6],
    [[bank.at(-1), south.at(-1), [2.62, 23.4], porch[0]], 2.17],
    [
      [
        south.at(-1),
        [2.33, 29.41],
        [2.9, 33.8],
        [3.81, 40.6],
        dinerJunction,
        [8.26, 49],
        [5.6, 56],
        [-6, 67],
        [-19, 91],
        [-12, 111],
        [-8, 140],
      ],
      2.97,
    ],
    [
      [
        [7.8, 47.45],
        [23, 45.12],
        [37, 45.5],
        [46, 37.52],
        [55.13, 15.26],
        [55.04, 6.66],
        [53, -8.21],
        [62, -16.86],
      ],
      1.65,
    ],
    [
      [
        [-48, 4.27],
        [-48.61, 22.53],
        [-44.62, 31.75],
        [-38.24, 40.51],
        [-23.9, 46.06],
        [-8.53, 46.3],
        [6.91, 45.6],
      ],
      1.7,
    ],
    [
      [
        [-2.52, -52],
        [-18.8, -44.06],
        [-32, -40.33],
        [-54.38, -35],
        [-65, -42],
        [-78, -65],
        [-95, -67],
        [-125, -80],
        [-140, -105],
      ],
      1.62,
    ],
    [
      [
        [0.08, -43.8],
        [14, -47.42],
        [22, -51.72],
        [39, -47.24],
        [54.8, -52.64],
        [69, -49.4],
        [90, -42],
        [112, -40],
        [139, -35],
      ],
      1.72,
    ],
  ]
  const curve = (points) => new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, 0, z)))
  const centerlines = walks.map(([spine, w]) => [curve(spine), w])
  // Invert the park's projection once so the bridge, garden walks and
  // houses share exact coordinates in the baked and interactive views.
  const survey = (p) => townPoint({ ...p, y: groundHeight(p.x, p.z) })
  const ground = (u, v) => {
    const d = (v + 0.155 * Math.cos(pitch)) / Math.sin(pitch)
    return [u * Math.cos(yaw) + d * Math.sin(yaw), d * Math.cos(yaw) - u * Math.sin(yaw)]
  }
  const onPark = (p) => {
    const q = survey(p)
    return ground(q.x, q.y)
  }
  const [westLane, eastLane] = greenways
  const [bridgeWalk, eastWalk, westWalk] = walks.slice(22, 25).map(([spine]) => spine)
  const parkWalks = centerlines.slice()
  // The original three park trails crossed the private gardens. Reconnect
  // their outer ends to the gate and the two orchard paths instead.
  parkWalks.splice(
    22,
    3,
    [curve([...bridgeWalk.slice(0, 5), ...[31, 28, 22, 16, 12].map((i) => onPark(promenade[i]))]), 1.87],
    [
      curve([
        ...[0, 10, 20, 30, 40].map((i) => onPark(eastLane[i])),
        ground(23, 44.5),
        ground(25.59, 36.44),
        ...eastWalk.slice(4),
      ]),
      1.51,
    ],
    [
      curve([
        ...westWalk.slice(0, 4),
        ground(-59.42, 8.4),
        ground(-66.65, 17.62),
        ground(-69.46, 26.2),
        onPark(westLane[27]),
      ]),
      1.65,
    ],
    [curve([...[0, 10, 19, 27, 36, 51, 68].map((i) => onPark(westLane[i])), ground(-94, 40), ground(-104, 47)]), 1.45],
    [
      curve([
        onPark(westLane[27]),
        ground(-71.54, 40.32),
        ground(-61.23, 56.7),
        ground(-46.31, 62.74),
        ground(-37.64, 69.7),
        ground(-44.42, 81.47),
      ]),
      1.86,
    ],
  )
  const water = curve(creek)
  const trails = gardenTrails(plan.expansion, curve)
  const parks = []
  function landscape() {
    // A single baked surface blends all forks and gentle bends in the paths.
    // The centre lines are also used by the live, animated visitors.
    const c = document.createElement('canvas')
    c.width = c.height = resolution
    const ctx = c.getContext('2d')
    ctx.translate(resolution / 2, resolution / 2)
    ctx.scale(resolution / 256, resolution / 256)
    ctx.fillStyle = '#93b876'
    ctx.fillRect(-128, -128, 256, 256)
    function blob(x, z, w, d, color) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.ellipse(x, z, w, d, rand() * pi, 0, 2 * pi)
      ctx.fill()
    }
    for (let i = 0; i < 2630; i++) {
      const x = (rand() - 0.5) * 230,
        z = (rand() - 0.5) * 230
      const size = 0.75 + rand() * 6
      blob(x, z, size, size * (0.54 + rand() * 0.47), pick(['#497f6614', '#d5d08724', '#618d551a', '#f2dd8018']))
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    function line(points, width, color) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      for (const p of points) ctx.lineTo(p.x, p.z)
      ctx.stroke()
    }
    function river(width, color) {
      ctx.fillStyle = color
      const sides = [[], []]
      for (let i = 0; i <= 940; i++) {
        const t = i / 940,
          p = water.getPointAt(t),
          n = water.getTangentAt(t)
        const r = riverWidth(t) + width
        for (const [k, s] of [
          [0, 1],
          [1, -1],
        ])
          sides[k].push([p.x + n.z * s * r, p.z - n.x * s * r])
      }
      ctx.beginPath()
      for (const p of sides[0].concat(sides[1].reverse())) ctx.lineTo(...p)
      ctx.fill()
    }
    const promenades = parkWalks.map(([line, w]) => [line.getSpacedPoints(Math.ceil(line.getLength() * 2)), w])
    for (const [edge, color] of [
      [1.17, '#a1bb6e'],
      [0.32, '#cab27e'],
      [0, '#e9d5ac'],
    ]) {
      for (const [p, w] of trails) line(p, w + edge, color)
      for (const [i, [p, w]] of promenades.entries()) {
        if (i === 23 || i === 25) {
          // Dissolve the two garden paths into grass where they become
          // minor streets, which are only drawn by the closer camera.
          const start = p[0],
            end = p[20]
          const fade = ctx.createLinearGradient(start.x, start.z, end.x, end.z)
          fade.addColorStop(0, color + '00')
          fade.addColorStop(0.55, color + '82')
          fade.addColorStop(1, color)
          line(p, w + edge, fade)
        } else line(p, w + edge, color)
      }
      blob(0.35, 0.92, 5.14 + edge * 0.46, 5.14 + edge * 0.46, color)
    }
    for (let n = 0; n < 68200; n++) {
      const u = (rand() - 0.5) * 164,
        v = (rand() - 0.5) * 164
      ctx.fillStyle = pick(['#ffeaaa65', '#44643b33', '#f3e4ae68'])
      ctx.fillRect(u, v, 0.075 + rand() * 0.24, 0.057 + rand() * 0.11)
    }
    for (const [path, width] of centerlines.slice(0, 8)) {
      for (let d = 0.4; d < path.getLength() - 0.4; d += 0.82) {
        const p = path.getPointAt(d / path.getLength()),
          n = path.getTangentAt(d / path.getLength())
        ctx.save()
        ctx.translate(p.x, p.z)
        ctx.rotate(-Math.atan2(n.x, n.z))
        for (let i = -1; i <= 1; i++) {
          ctx.fillStyle = pick(['#f7e8cf65', '#f4e2c553', '#b583461a', '#ffeecc76'])
          ctx.beginPath()
          ctx.roundRect(i * width * 0.28 - width * 0.129, -0.365, width * 0.258, 0.731, 0.113)
          ctx.fill()
        }
        ctx.restore()
      }
    }
    river(0.93, '#77a672')
    river(0.42, '#e3c989')
    river(0, '#87c9b2')
    river(-0.3, '#61babb')
    river(-0.92, '#4fa8af')
    river(-1.51, '#469fac')
    for (let i = 0; i < 3610; i++) {
      const t = rand(),
        p = water.getPointAt(t),
        n = water.getTangentAt(t)
      const edge = (rand() - 0.5) * (riverWidth(t) * 2 - 0.44)
      blob(
        p.x + n.z * edge,
        p.z - n.x * edge,
        0.04 + rand() * 0.35,
        0.036,
        pick(['#d4fcf67a', '#3684874a', '#6ddec758']),
      )
    }
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 4
    const earth = new T.MeshStandardMaterial({ map: tex, roughness: 1, color: night ? 0xdadfff : 0xffffff })
    surface(0, 0, 256, 256, earth, 0.155)
    // Cover the full diagonal of the camera footprint, including the far
    // corners beyond the pan limit, even if the viewing angle changes.
    const extent = Math.hypot(plan.width, plan.height / Math.sin(pitch)) + 4
    box(0, 0.06, 0, extent, 0.11, extent, 0x93b876)
  }

  const lots = {}
  function foundations() {
    const shadowOnly = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    for (const [name, { x, z, scale: s, turn: a }] of Object.entries(plan.sites)) {
      const office = name === 'office', library = name === 'library'
      const w = (office ? 24 : library ? 23.82 : 21.8) * s,
        d = (office ? 24.8 : library ? 25.43 : 21.76) * s
      at(x, z, a, () => {
        lots[name] = group
        // Cast each mass into the common garden light without burying the
        // independently animated roofs and room previews in the ground art.
        const mass = (geometry, x, y, z, w, h, d, tilt = 0) => {
          const block = new T.Mesh(geometry, shadowOnly)
          block.position.set(x * s, y * s, z * s)
          block.scale.set(w * s, h * s, d * s)
          block.rotation.x = tilt
          block.castShadow = true
          group.add(block)
        }
        if (name === 'office') {
          const { rise, center } = plan.sites.office
          mass(square, 0, 2.1, 3.45 - center, 23.6, 4.2, 23.6)
          mass(square, 0, rise, 2.28 - center, 22.42, 6.94, 22.42)
        } else if (name === 'theater') {
          const { glass, eave, base, crown, slope } = pavilion
          const floor = 0.214 + 0.51 * s
          mass(drum, 0, floor / s + crown / 2, 0, glass, crown, glass)
          mass(drum, 0, floor / s + crown, 0, eave, .16, eave, slope)
          disk(0, 0.168, 0, base * s + pavilion.apron, 0.075, 0xb6a991)
          disk(0, 0.193, 0, base * s + 0.75, 0.042, 0xe4dac6)
          disk(0, 0.242, 0, base * s - 0.014, 0.061, 0x776a5e)
          if (night) surface(0, base * s + .68, 13.4 * s, 8.1 * s, doorway, .22)
          return
        } else if (name === 'library') mass(square, 0, 3.2, 2.28 - plan.sites.library.center, 22.62, 6.4, 22.62)
        else mass(square, 0, 2.1, -2.3, 21.6, 4.2, 17.3)
        const color = name === 'library' ? 0xd3c4a0 : 0xe3d8c1
        rounded(0, 0.172, 0, w + 1.36, 0.062, d + 1.38, 0.92, 0xb2a98f)
        rounded(0, 0.195, 0, w + 1.14, 0.038, d + 1.16, 0.85, color)
        // One plinth below the street-level footprint, including the part
        // underneath the office terrace. Keep the walk to the lobby free.
        box(0, 0.255, 0, w - 0.22, 0.098, d - 0.22, 0x716b60)
        if (night) {
          surface((office || name === 'mcdonalds' ? 1.76 : 0) * s, d / 2 + .42, 11.5 * s, 7 * s, doorway, .22)
          if (library) surface(w / 2 + .26, 0, 7.26 * s, 19.87 * s, doorway, .22)
        }
        if (office) {
          hedge(-w / 2 + 0.88, d / 2 + 0.32, Math.PI / 2, 2.64, true)
          bench(-w / 2 + 3.98, d / 2 + 0.24, Math.PI / 2)
          tree(-w / 2 + 0.83, d / 2 + 0.21, 3.16)
          lilacs(-w / 2 + 1.7, d / 2 + 0.11)
        }
        for (let n = -w / 2; n < w / 2; n += 1.34) {
          box(n, 0.216, d / 2 + 0.31, 0.03, 0.006, 0.52, 0xbdb498)
        }
      })
    }
  }
  function front(yes, fn) {
    const saved = group
    group = yes ? high : low
    fn()
    group = saved
  }
  function tree(x, z, h, style = 'leaf', color = pick(leaf)) {
    shade(x + 0.11, z, h * 0.9, h * 0.68, 0.174)
    const trunk = h * 0.54
    piece(stem, x, trunk / 2 + 0.21, z, 0.039 * h, trunk, 0.04 * h, 0x745341)
    if (style === 'fir') {
      for (let n = 0; n < 3; n++)
        piece(
          tip,
          x,
          0.32 + h * (0.44 + n * 0.189),
          z,
          (0.26 - 0.04 * n) * h,
          0.52 * h,
          (0.26 - 0.04 * n) * h,
          [0x245c53, 0x347967, 0x519672][n],
          rand(),
        )
      return
    }
    const r = style === 'poplar' ? 0.154 : 0.28
    const squash = style === 'poplar' ? 0.4 : 0.27
    const hue = new T.Color(color)
    const tints = [0.8, 0.99, 1.22].map((k) => hue.clone().multiplyScalar(k).getHex())
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.4
      const off = i === 4 ? 0 : h * r * 0.49
      const size = (i === 4 ? 0.86 : 0.65 + rand() * 0.13) * h
      const y = 0.33 + h * (style === 'poplar' ? 0.56 : 0.58) + (i === 4 ? 0.19 : 0.06 * rand()) * h
      const blob = piece(
        i % 2 === 0 ? crown : stone,
        x + Math.sin(angle) * off,
        y,
        z + Math.cos(angle) * off,
        size * r,
        size * squash,
        size * r,
        tints[i === 4 ? 2 : i % 2],
        angle,
      )
      blob.rotation.z = rand() * 0.31
    }
  }
  function lilacs(x, z, r = 0.45) {
    ball(x, 0.46, z, r, pick(leaf), 0.98)
    const tint = pick(bloom)
    for (let n = 0; n < 7; n++) {
      const a = rand() * 2 * pi
      ball(
        x + Math.cos(a) * r * 0.71,
        0.52 + r * (0.59 + rand() * 0.42),
        z + Math.sin(a) * r * 0.71,
        0.08 + rand() * 0.07,
        tint,
      )
    }
  }
  function hedge(x, z, a, length, flower = false) {
    at(x, z, a, () => {
      rounded(0, 0.325, 0, 1.09, 0.32, length, 0.33, 0xb5ac95)
      rounded(0, 0.51, 0, 0.91, 0.17, length - 0.15, 0.29, 0x466746)
      for (let i = 0.6; i < length - 0.37; i += 0.44) {
        if (flower && Math.floor(i * 2) % 3 === 2) lilacs(0, i - length / 2, 0.48)
        else ball(rand() * 0.24 - 0.12, 0.7, i - length / 2, 0.38 + rand() * 0.14, pick(leaf), 0.79)
      }
    })
  }
  function bench(x, z, a) {
    at(x, z, a, () => {
      shade(0, 0, 1.2, 3.4)
      for (const k of [-1, 1]) {
        box(0, 0.41, k * 0.88, 0.54, 0.48, 0.085, rail)
        box(-0.31, 0.75, k * 0.88, 0.072, 0.92, 0.072, rail)
      }
      for (let i = 0; i < 3; i++) {
        box(0.22 - 0.215 * i, 0.68, 0, 0.18, 0.083, 2.17, wood)
        box(-0.338, 0.83 + i * 0.15, 0, 0.07, 0.118, 2.17, wood)
      }
    })
  }
  function lampPost(x, z, h = 3.05, side = 0) {
    disk(x, 0.35, z, 0.17, 0.36, rail)
    disk(x, h / 2, z, 0.074, h, rail)
    if (side) box(x + side * 0.48, h, z, 1.15, 0.09, 0.12, rail)
    const u = x + 0.97 * side
    disk(u, h - 0.1, z, 0.19, 0.35, lampWhite, true)
    disk(u, h + 0.115, z, 0.294, 0.11, dark)
    disk(u, h - 0.31, z, 0.217, 0.08, dark)
    light(u, z, h - .1, h < 2 ? 2.3 : 7.3)
    if (night && h >= 2) surface(u, z, 7.3, 7.3, warm, 0.07)
  }
  function footbridge(x, z, a, length) {
    at(x, z, a, () => {
      const rise = (k) => 0.18 + 0.63 * Math.max(0, 1 - 4 * (k / length) ** 2)
      for (const s of [-1, 1]) {
        for (let i = 0; i < length; i++) {
          const u = i - length / 2
          box(s * 1.53, rise(u) + 0.486, u, 0.141, 1.12, 0.142, 0x80503b)
          const beam = box(s * 1.53, rise(u + 0.5) + 0.92, u + 0.5, 0.18, 0.14, 1.09, 0xd19a61)
          beam.rotation.x = Math.atan(rise(u) - rise(u + 1))
          if (i % 3 === 0) box(s * 1.53, rise(u) + 1.04, u, 0.208, 0.09, 0.216, 0xffdc96, night)
        }
      }
      for (let i = 0; i < length * 3; i++) {
        const u = (i + 0.5) / 3 - length / 2
        const board = box(0, rise(u), u, 3.4, 0.21, 0.32, i % 3 ? 0xb47c4d : 0xbe895a)
        board.rotation.x = Math.atan(3 * (rise(u - 0.167) - rise(u + 0.167)))
      }
      for (const s of [-1, 1]) lampPost(s * 1.95, length / 2 + 0.41, 2.62)
    })
  }
  function waterside() {
    for (let i = 0; i < 186; i++) {
      const t = 0.14 + rand() * 0.72,
        p = water.getPointAt(t),
        n = water.getTangentAt(t)
      const r = (riverWidth(t) + rand() * 1.3 - 0.45) * (i % 2 ? 1 : -1)
      const x = p.x + r * n.z,
        z = p.z - r * n.x
      if (nearPath(x, z, 1.44)) continue
      const rock = pick([0x9e9e88, 0xb8b397, 0x8c947f])
      for (let j = 0; j < 3; j++)
        ball(x + rand() * 0.77, 0.23, z + rand() * 0.62, 0.18 + rand() * 0.53, rock, 0.48 + rand() * 0.37)
      if (i % 3 === 0) {
        for (let n = 0; n < 6; n++)
          piece(
            tip,
            x - 0.5 + rand() * 0.49,
            0.47,
            z + rand() * 0.34,
            0.106,
            rand() * 0.93 + 0.48,
            0.104,
            0x739058,
          ).rotation.z = rand() - 0.5
      } else if (i % 4 === 0) lilacs(x + 0.29, z + 0.83, 0.53)
      else if (i % 5 === 0) {
        for (let j = 0; j < 5; j++) {
          const u = x - n.z * r * 0.44 + rand() * 0.88,
            v = z + n.x * r * 0.44 + rand() * 0.66
          disk(u, 0.18 + j * 0.009, v, 0.16 + rand() * 0.24, 0.02, 0x6b9e6b)
          if (j === 1) ball(u, 0.27, v, 0.124, 0xffdfbc)
        }
      }
    }
    for (const [x, z, a] of [
      [-31.1, 11, 0.18],
      [11.9, 31.31, 1.85],
      [42.5, 19, -1.28],
    ]) {
      at(x, z, a, () => {
        for (let i = 0; i < 3; i++) {
          const u = i * 0.76,
            v = -i * 0.51 + rand() * 0.24,
            r = i ? 0.21 : 0.27
          ball(u, 0.24, v, r, 0xfff3cc, 0.69)
          ball(u, 0.44, v + 0.13, r * 0.56, 0xffeba4, 0.98)
          box(u, 0.425, v + 0.26, 0.12, 0.086, 0.13, 0xf79e4c)
        }
      })
    }
    // Soft lanterns continue beyond the bridges into the undeveloped park.
    for (const [x, z] of [
      [-39, 7.5],
      [-46, 1.32],
      [-22, -25.71],
      [-32.3, -29.16],
      [-35.62, -23],
      [-6, -30.27],
      [4.7, -32.92],
      [22.49, -33.11],
      [33.3, -1.82],
      [48, -8.3],
      ground(13.45,47.24),
      ground(-65.46,34.06),
      ground(25.77,38.39),
      [7.74, 37.25],
      [1.77, 45.34],
      ground(-64.81,17.63),
    ])
      lampPost(x, z, 2.98)
    footbridge(-32, 4, 1.745, 11)
    footbridge(southBridge.x, southBridge.z, southBridge.turn, southBridge.length)
    footbridge(41.4, -5, 1.73, 12)
  }

  const fountain = plazaFountain(night)
  const parkFixtures = []
  function park() {
    // Keep the physical bowl and the live jet on the same plaza footing.
    low.add(fountain.group)
    at(plan.fountain.x, plan.fountain.z, plan.fountain.turn, () => {
      disk(0, .186, 0, 3.23, .074, 0xabaaa2)
      disk(0, .234, 0, 3.04, .066, 0xe1ded2)
    })
    for (const [x, z, a] of [
      [-11, -0.53, turn],
      [-9.84, 4.18, -turn],
      [-4.11, 5.26, -0.67],
      [0.51, 12.96, 0],
      [11.37, -6.12, turn],
      [13.3, 1.27, turn],
      [27.48, 19.34, 0.32],
      [-20.73, 27.17, turn],
      [6.28, 7.42, pi],
    ]) {
      parkFixtures.push([x, z, 1.64])
      bench(x, z, a)
      if (rand() > 0.4) lilacs(x + Math.sin(a) * 1.62, z + Math.cos(a) * 1.62, 0.6)
    }
    for (const [x, z, h] of [
      [-4.52, -1.19, 2.85],
      [-6.85, 4.33, 3.95],
      [-19.8, -0.74, 3.25],
      [-18.61, 3.96, 3.6],
      [-26.81, 5.82, 4.9],
      [-0.04, 9.62, 3.56],
      [-1.39, 22.4, 4.46],
      [10.47, -0.16, 3.7],
      [22.98, -6.5, 3.58],
      [5.42, 18.48, 3.14],
      [9.25, 21.54, 3.13],
      [23.97, 25.93, 3.81],
      [-7.9, 27.99, 3.48],
      [15.49, -0.59, 4.21],
      [27.5, -6.86, 4.53],
    ]) {
      parkFixtures.push([x, z, h * .48])
      tree(x, z, h, 'leaf', pick(leaf))
      lilacs(x + 0.57, z + 0.14, 0.55)
      ball(x - 0.49, 0.5, z - 0.07, 0.68, pick(leaf), 0.77)
    }
    for (const [x, z] of [
      [-4.08, -8.21],
      [-0.3, -12.54],
      [-5.59, -19.42],
      [-8.32, -0.92],
      [-4.59, 2.69],
      [-11, 3.96],
      [-14.04, -0.81],
      [-21.15, 4.22],
      [-26.3, 0.7],
      [-0.4, 6.27],
      [4.77, 10.64],
      [0.18, 16.21],
      [3.56, 20.06],
      [0.12, 25.97],
      [7.91, 0.3],
      [9.51, -5.88],
      [16.01, -0.99],
      [22.34, -5.86],
      [24.97, -1.42],
      [28.82, -12.43],
      [24.2, -18.51],
      [26.33, -25.76],
      [31.51, 6.75],
      [32.48, 16.73],
      [26.46, 22.93],
      [17.6, 27.95],
      [7.29, 21.31],
      [-6.71, 28.34],
      [-15.68, 31.03],
      [-22.2, 26.3],
      [-24.19, 15.72],
      [-27.55, 8.21],
    ]) {
      parkFixtures.push([x, z, 0.98])
      lampPost(x, z, 2.77)
      if (rand() > 0.39) lilacs(x - 0.42, z + 0.18, 0.49)
    }
  }
  const lotsInPark = [...hillside.plots, workshopSite].map(survey)
  const parkSamples = parkWalks
    .slice(22, 27)
    .map(([path, width]) => ({ samples: path.getSpacedPoints(Math.ceil(path.getLength() * 2)), r: width / 2 }))
  function gardenScale(x, z, h) {
    const u = x * Math.cos(yaw) - z * Math.sin(yaw)
    const v = (x * Math.sin(yaw) + z * Math.cos(yaw)) * Math.sin(pitch) - 0.155 * Math.cos(pitch)
    if (u < valley.x - 58 || u > valley.x + 46 || v < 10 || v > 80) return 1
    const radius = Math.min(...lotsInPark.map((q) => Math.hypot(q.x - u, (q.y - v) * 1.36)))
    const scale = Math.min(1, 0.62 + Math.max(0, radius - 3.4) * 0.054)
    const height = h * scale
    const cy = v - height * 0.48
    if (
      parkSamples.some(({ samples, r }) =>
        samples.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (r + height * 0.31) ** 2),
      )
    )
      return 0
    // Reserve the actual yard, eave and shadow footprint for every home.
    // Leave the original random sequence alone elsewhere in the park.
    if (
      lotsInPark.some(
        (q) => Math.abs(q.x - u) < 2.47 + height * 0.32 && Math.abs(q.y - 0.35 - cy) < 1.56 + height * 0.39,
      )
    )
      return 0
    return scale
  }
  const paths = centerlines.map(([line, w]) => ({
    samples: line.getSpacedPoints(Math.ceil(line.getLength())),
    width: w / 2,
  }))
  const river = water.getSpacedPoints(Math.round(water.getLength()))
  function nearPath(x, z, r) {
    return paths.some(({ samples, width }) => samples.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (width + r) ** 2))
  }
  function planted(x, z, r) {
    return Object.entries(plan.sites).some(([name, site]) => {
      const a = site.turn,
        dx = x - site.x,
        dz = z - site.z
      const u = dx * Math.cos(a) - dz * Math.sin(a),
        v = dx * Math.sin(a) + dz * Math.cos(a)
      if (name === 'theater') return Math.hypot(dx, dz) < site.scale * pavilion.eave + r + 0.8
      const w = site.scale * (name === 'mcdonalds' ? 10.9 : 12), d = site.scale * (name === 'mcdonalds' ? 10.88 : 12.65)
      return Math.abs(u) < w + r + 0.76 && Math.abs(v) < d + r + 0.76
    })
  }
  function gardens() {
    // Unbuilt meadows, with low survey fences and small clusters of trees.
    const plots = [
      [-40.21, 17, 0.16, 9, 10],
      [17, -40, -0.23, 16, 10],
      [19.8, 41, 0.08, 10, 5.41, false],
      [-23.2, -34, -0.18, 11, 7],
    ]
    for (const [x, z, a, w, d, fenced = true] of plots)
      at(x, z, a, () => {
        // The community gate now occupies the southern meadow. Keep its
        // riverside flowers and the park seed, with no fence through the market.
        if (!fenced) {
          for (const k of [-1, 1]) lilacs(k * w * 0.44, -d * 0.39, 0.72)
          return
        }
        rounded(0, 0.155, 0, w, 0.023, d, 0.92, 0x9ab563)
        for (const k of [-1, 1]) {
          for (let n = 0; n <= 7; n++) {
            if (k === 1 && n === 4) continue
            const i = w * (n / 7 - 0.5)
            box(i, 0.51, (k * d) / 2, 0.171, 0.78, 0.17, wood)
            if (n === 7 || (k === 1 && n === 3)) continue
            for (const y of [0.39, 0.73]) box(i + w / 14, y, (k * d) / 2, w / 7 + 0.06, 0.131, 0.09, 0xe1c692)
          }
          for (const y of [0.39, 0.73]) box((k * w) / 2, y, 0, 0.09, 0.131, d + 0.02, 0xe1c692)
          for (const i of [-1, 0, 1]) box((k * w) / 2, 0.51, (i * d) / 4, 0.168, 0.78, 0.17, wood)
          lilacs(k * w * 0.44, -d * 0.39, 0.72)
        }
      })
    const used = [...parkFixtures]
    function plant(x, z, h, r, kind) {
      if (x * x + z * z < 81 || planted(x, z, r) || inExpansion(x, z, r + 0.36) || nearPath(x, z, r + 0.15)) return
      if (
        river.some(
          ({ x: u, z: v }, i) => (u - x) ** 2 + (v - z) ** 2 < (riverWidth(i / (river.length - 1)) + r + 0.45) ** 2,
        )
      )
        return
      if (used.some(([u, v, s]) => (u - x) ** 2 + (v - z) ** 2 < (r + s) ** 2)) return
      if (plots.some(([u, v, , w, d]) => Math.abs(x - u) < w / 2 + 0.61 && Math.abs(z - v) < d / 2 + 0.61)) return
      used.push([x, z, r])
      // Leave a low garden along the reader's approach. Prune in place so
      // the seed, shadows and planting positions still match the map.
      const sign = plan.bulletin
      const dx = x - sign.x,
        dz = z - sign.z
      const forward = dx * Math.sin(sign.turn) + dz * Math.cos(sign.turn)
      const across = dx * Math.cos(sign.turn) - dz * Math.sin(sign.turn)
      if (forward > -r - 1 && forward < 13 && Math.abs(across) < sign.width / 2 + r) {
        h = Math.min(h, 1.05)
        // Move any plants at the footing behind the board without changing
        // the random sequence (which would move the rest of the park).
        if (forward < 1.8 && forward > -1.85) {
          x -= (1.85 + forward) * Math.sin(sign.turn)
          z -= (1.85 + forward) * Math.cos(sign.turn)
        }
      }
      const onTrail = trails.some(([pts, width]) =>
        pts.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (width / 2 + r + .27) ** 2))
      const size = onTrail ? 0 : gardenScale(x, z, h)
      h *= size
      front(z > 26 || x > 28 || (x > 2 && x < 6 && z > 4), () => {
        const before = group.children.length
        if (kind < 0.27) lilacs(x, z, 0.39 + rand() * 0.55)
        else
          tree(
            x,
            z,
            h,
            kind > 0.83 ? 'fir' : kind > 0.73 ? 'poplar' : 'leaf',
            rand() < 0.081 ? pick([0xe7a448, 0xbb8056, 0xe89a77]) : pick(leaf),
          )
        if (kind > 0.48) ball(x + 0.45, 0.41, z + 0.5, (rand() * 0.63 + 0.39) * size, pick(leaf), 0.83)
        if (!size) group.remove(...group.children.slice(before))
      })
    }
    for (let j = 0; j < 357; j++) {
      const x = (rand() - 0.5) * 232,
        z = (rand() - 0.5) * 219
      for (let k = 0; k < 6; k++) {
        const h = 2.97 + rand() * 4.41
        plant(x + rand() * 9, z + rand() * 7, h, 0.27 * h, rand())
      }
    }
    for (let n = 0; n < 527; n++) {
      const x = (rand() - 0.5) * 84,
        z = (rand() - 0.5) * 78
      const h = 2.42 + rand() * (Math.abs(x) > 29 || Math.abs(z) > 29 ? 3.8 : 1.61)
      plant(x, z, h, 0.29 * h, rand())
    }
  }
  // The interactive version sits over the map tiles. Keep a matching prop
  // in the real park that surrounds the rooms and is visible through windows.
  const bulletin = new T.Group()
  function streetSign() {
    const { x, z, turn, width: w, height: h } = plan.bulletin
    bulletin.position.set(x, .19, z)
    bulletin.rotation.y = turn
    scene.add(bulletin)
    const previous = group
    group = bulletin
    // Keep the distant sign in the cutaway at the exact street dimensions.
    // Its live face replaces this still on the map and throughout the approach.
    box(0, h * .5, -.13, w, h, .26, 0x1d232e)
    box(0, h * .09, .012, w * .992, h * .176, .05, 0x121820)
    const screen = new T.Mesh(new T.PlaneGeometry(w * .952, w * .952 * 9 / 16),
      new T.MeshBasicMaterial({ map: cover, toneMapped:false }))
    screen.position.set(0, h * .578, .006)
    group.add(screen)
    if (night) {
      const reflection = halo(0x389cff, T.AdditiveBlending)
      reflection.opacity = .45
      surface(0, .96, w * 1.36, 4.7, reflection, .02)
    }
    group = previous
  }
  landscape()
  foundations()
  waterside()
  park()
  gardens()
  for (const [id, { x, z, turn, garden }] of plan.expansion.entries()) {
    if (!garden) continue
    at(x, z, turn, () => {
      sequence = 9124 + id
      group.name = garden
      parks.push(group)
      furnishGarden(garden, { at, tree, bench, box, ball, rounded, lilacs, lampPost, night })
    })
  }
  const sign = plan.bulletin
  at(sign.x, sign.z, sign.turn, () => {
    // A shallow paved pull-in at the edge of the plaza. The display and
    // planting stay in the verge, leaving both walking paths open.
    rounded(0, .159, .35, sign.width + .63, .03, 2.36, .48, 0xc6bea8)
    rounded(0, .18, 0, sign.width + .3, .02, .92, .17, 0x938e82)
    hedge(0, -1.04, turn, sign.width + .33)
    for (const side of [-1, 1]) {
      box(side * sign.width * .379, .185, 0, .51, .028, .53, 0x6c6d66)
      lilacs(side * (sign.width / 2 + .29), -.38, .42)
    }
  })
  if (!bakingMap) streetSign()
  return { scene, camera, low, high, lots, bulletin, fountain, walks: parkWalks, parks, trails }
}

// Orthographic map: along any one camera ray, the higher point is nearer
// to the viewer. Store the nearest opaque park surface in centimetres.
// No RGB or time-of-day lighting is needed for the walkers' depth test.
export function streetHeights() {
  const { scene, camera } = district(false, 1024, { bakingMap: true })
  const { width, height } = plan.foreground
  Object.assign(camera, { left:-width / 2, right:width / 2, top:height / 2, bottom:-height / 2 })
  camera.updateProjectionMatrix()
  scene.traverse(object => {
    if (object.material?.transparent || object.material?.colorWrite === false) object.visible = false
  })
  const gl = new T.WebGLRenderer({ preserveDrawingBuffer:true })
  gl.setSize(width * 20, height * 20)
  scene.overrideMaterial = new T.ShaderMaterial({
    vertexShader:`varying float h;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        h=world.y;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`varying float h;
      void main(){
        float aboveGround=h<.26 ? 0. : min(1.,(h-.16)/2.55);
        gl_FragColor=vec4(vec3(aboveGround),1.);
      }`,
  })
  gl.render(scene,camera)
  const data = gl.domElement.toDataURL('image/png').split(',')[1]
  gl.dispose()
  return data
}

export function bake(night, width = 3560) {
  const { scene, camera, low, high } = district(night, 4096, { bakingMap: true })
  const gl = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  gl.setSize(width, Math.round((width * plan.height) / plan.width))
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFSoftShadowMap
  gl.setClearColor(0, 0)
  const render = (quality) => {
    gl.render(scene, camera)
    return gl.domElement.toDataURL('image/webp', quality).split(',')[1]
  }
  const base = render(0.91)
  gl.shadowMap.autoUpdate = false
  low.visible = false
  high.traverse((item) => {
    if (item.material?.transparent) item.visible = false
  })
  const { width: w, height: h } = plan.foreground
  Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 })
  camera.updateProjectionMatrix()
  gl.setSize(Math.round((width * w) / plan.width), Math.round((width * h) / plan.width))
  const near = render(0.93)
  gl.dispose()
  return { base, near }
}
