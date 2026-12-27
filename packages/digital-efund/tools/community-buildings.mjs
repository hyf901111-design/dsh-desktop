// The street, removable roofs and occupied rooms share one local coordinate
// system. Only the upper cladding between the eye and the room is cut away.
import plan from '../assets/venues/community.json'
import { serviceEnd, returnWall, workEnd } from '../src/layout'
import * as T from 'three'
import { Kit, PI, random, sides } from '../src/kit'
import { pavilion } from '../src/theater-plan'
import { paintTexture } from '../src/surfaces'
import { goldEmblem } from '../src/props'
import { arches, RestaurantArt } from '../src/restaurant-art'
import { stoop, streetFront } from '../src/restaurant-street'

const cream = 0xe9dec6,
  pearl = 0xeee9dc,
  charcoal = 0x27343b,
  brass = 0xbf945b,
  copper = 0xb67446,
  slate = 0x455962
const half = PI / 2

// Glass seen from the garden. A softly reflected tree line during the day,
// pendants, desks and blinds in lit rooms after dusk.
function glass(seed, night, warm) {
  const r = random(seed)
  const tex = paintTexture(
    256,
    256,
    (p, w, h) => {
      const tint = p.createLinearGradient(0, 0, 0, h)
      const colors = !night
        ? warm
          ? ['#a4c2c5', '#47727c', '#476363']
          : ['#a0c7dc', '#4a778f', '#325767']
        : warm
          ? ['#ffcf8c', '#ebb476', '#a35e3d']
          : ['#3d6174', '#1c3850', '#233445']
      tint.addColorStop(0, colors[0])
      tint.addColorStop(0.72, colors[1])
      tint.addColorStop(1, colors[2])
      p.fillStyle = tint
      p.fillRect(0, 0, w, h)
      p.fillStyle = night && warm ? '#82462c6b' : '#19304450'
      p.fillRect(0, 0, w, 23)
      for (let i = 0; i < 7; i++) {
        p.fillRect(8 + 37 * i, 24, 3, 185)
        p.fillRect(14 + 37 * i, 122, 30, 4)
      }
      p.fillStyle = night ? '#fff4cc' : '#fff9da65'
      p.fillRect(33, 42, 191, 6)
      p.fillStyle = '#272d3759'
      p.fillRect(0, 192, w, 12)
      for (let i = 0; i < 4; i++) {
        const u = i * 69 + 6
        p.fillRect(u, 165 + r() * 20, 42, 24)
        p.fillRect(u + 23, 179, 3, 16)
        p.fillRect(u + 39, 205, 4, 50)
      }
      if (!night)
        for (let i = 0; i < 13; i++) {
          p.fillStyle = '#25463c25'
          p.beginPath()
          p.arc(r() * 256, 238 + r() * 42, 18 + r() * 39, 0, PI * 2)
          p.fill()
        }
      p.transform(1, 0, -0.33, 1, 70, 0)
      p.fillStyle = night ? '#d8f8ff13' : '#e1f2f544'
      p.fillRect(20, 0, 51, 256)
      p.fillRect(78, 0, 12, 256)
    },
    false,
  )
  return new T.MeshBasicMaterial({ map: tex, vertexColors: true })
}
function pane(k, face, w, h, count, night, trim = charcoal) {
  k.box(0, h * 0.5, -0.14, w, h, 0.21, slate)
  for (let i = 0; i < count; i++) {
    const x = w * ((i + 0.5) / count - 0.5)
    const warm = face.lit || (i + face.phase) % 5 < 2
    k.face(x, h * 0.5, 0, w / count, h, warm ? face.amber : face.blue, 0xffffff, night && warm ? 1.76 : 0.96)
  }
  for (let i = 0; i <= count; i++) k.box(w * (i / count - 0.5), h * 0.5, 0.068, 0.102, h, 0.175, trim)
  for (const y of [0.075, h * 0.809, h - 0.054]) k.box(0, y, 0.05, w, 0.089, 0.128, trim)
}
function lights(k, x, y, z, w, night) {
  k.box(x, y, z, w, 0.078, 0.079, 0xffdd97, k.surfaces.light, night ? 3.4 : 0.96)
}
function pot(k, width, depth = 0.93, seed = 2, tall = false) {
  const r = random(seed)
  const count = Math.ceil(width / 0.54)
  k.slab(0, 0.25, 0, width, 0.51, depth, 0.14, 0xc9b394, k.surfaces.stone)
  k.slab(0, 0.514, 0, width - 0.08, 0.042, depth - 0.1, 0.13, 0x475039)
  for (let n = 0; n < count; n++) {
    const x = width * ((n + 0.5) / count - 0.5)
    k.ellipsoid(
      x,
      0.74,
      (r() - 0.5) * 0.26,
      0.44,
      0.31 + r() * 0.29,
      0.425,
      [0x477238, 0x6c8b38, 0x5c863c, 0x41674c][n % 4],
      k.surfaces.foliage,
    )
    if (tall && n % 5 === 1) {
      k.cyl(x, 1.49, 0, 0.084, 1.96, 0x825c37, k.surfaces.wood)
      k.ellipsoid(x, 2.44, 0, 0.875, 1.22, 0.854, 0x437644, k.surfaces.foliage)
      k.ellipsoid(x - 0.287, 3.03, 0.16, 0.62, 0.83, 0.641, 0x79a34c, k.surfaces.foliage)
    }
  }
}
function louvers(k, w, d) {
  k.round(0, 0.31, 0, w, 0.63, d, 0.09, 0x9ba4a4)
  k.box(0, 0.65, 0, w + 0.09, 0.12, d + 0.09, 0xd1cec2)
  for (let i = 0; i < Math.floor(w / 1.26); i++) {
    const x = -w / 2 + (0.5 + i) * 1.34
    k.cyl(x, 0.72, 0, 0.54, 0.04, 0x465860, k.surfaces.paint, 1, 24)
    for (let j = -2; j <= 2; j++) k.box(x, 0.752, j * 0.16, 0.99 - Math.abs(j) * 0.091, 0.03, 0.043, 0x829399)
  }
}
function stoopSteps(k, w, count = 3) {
  for (let i = 0; i < count; i++)
    k.slab(0, -0.132 - i * 0.133, (i + 1) * 0.38, w + 0.68 * i, 0.232, 0.552, 0.12, 0xe4d9c4, k.surfaces.stone)
}
function entrance(k, face, night, w = 4.4, h = 3.1) {
  pane(k, face, w, h, 2, night, brass)
  for (const side of sides) k.box(side * 0.233, h * 0.413, 0.138, 0.067, 0.876, 0.069, 0xf0c778)
  k.slab(0, h + 0.094, 0.626, w + 1.4, 0.231, 2.48, 0.128, 0x6a513a)
  k.slab(0, h + 0.235, 0.626, w + 1.52, 0.102, 2.58, 0.12, brass)
  lights(k, 0, h + 0.04, 1.873, w + 1.2, night)
  for (let i = 0; i < 4; i++) k.box(0, h + 0.311, -0.18 + i * 0.543, w + 0.56, 0.044, 0.461, slate)
}

// The same Kit batches are used by the map baker, the active scene and
// nearby buildings. A closed neighbour doesn't need an interior or cut planes.
function attach(k, label, build) {
  const group = Kit.build(label, k.surfaces, build)
  k.mount(group)
  return group
}

function fukai(k, face, night, wall, occupied) {
  const s = k.surfaces
  const street = k.at(0, -plan.sites.office.rise, 3.45)
  street.slab(0, -0.25, 0, 24, 0.52, 24.36, 0.38, 0xb9afa1, s.stone)
  street.slab(0, 1.92, 0, 23.33, 3.91, 23.33, 0.46, charcoal)
  // The street lobby and its recessed entrance remain below the work floor.
  for (const angle of [0, half, PI, -half]) {
    const bay = street.at(Math.sin(angle) * 11.68, 0.04, Math.cos(angle) * 11.68, angle)
    pane(bay, face, 23.13, 3.8, 14, night)
    if (angle) for (let j = -6; j <= 6; j++) bay.box(j * 1.652, 1.81, 0.19, 0.18, 3.67, 0.22, pearl)
  }
  const lobby = street.at(0, 0, 11.68)
  lobby.box(-7.91, 1.79, 0.25, 4.54, 3.89, 0.62, 0xd7c5ab, s.stone)
  for (let j = 1; j < 8; j++) lobby.box(-10.32 + j * 0.56, 1.79, 0.599, 0.039, 3.896, 0.056, brass)
  entrance(lobby.at(1.76, 0, 0.18), face, night, 4.86, 3.06)

  stoopSteps(lobby.at(1.76, 0, 0.04), 5.72)
  for (const x of [-4.96, 5.47, 9.86]) lobby.box(x, 1.91, 0.31, 0.37, 3.82, 0.73, cream)
  street.slab(0, 3.986, 0, 24.12, 0.44, 24.12, 0.46, pearl)
  street.slab(0, 3.739, 0, 24.06, 0.085, 24.06, 0.44, brass)
  for (const x of [-5.62, 5.62]) pot(street.at(x, 4.21, 11.29), 8.76, 1.12, 6)

  // The office floor stays at y=0 so seat coordinates, navigation, eye
  // level and the indoor lighting are independent of the podium height.
  const upper = k.at(0, -3.36, 2.28)
  upper.slab(0, 1.37, 0, 21.96, 2.81, 21.96, 0.22, slate)
  upper.slab(0, 3.01, 0, 22.44, 0.462, 22.44, 0.29, pearl)
  if (!occupied) k.box(0, 1.49, 2.28, 21.9, 3.47, 21.92, slate)
  for (const a of [0, half, PI, -half]) {
    const middle = upper.at(Math.sin(a) * 10.99, 0, Math.cos(a) * 10.99, a)
    function glazing(bay, phase, h) {
      pane(bay, { ...face, phase }, 21.98, h, 12, night, 0x374c50)
      bay.box(0, h - 0.23, 0.139, 22.33, 0.421, 0.49, pearl)
      bay.box(0, h - 0.481, 0.09, 22.21, 0.092, 0.274, brass)
      for (let i = -6; i <= 6; i++) {
        bay.box((i * 21.98) / 12, h / 2, 0.223, i % 3 === 0 ? 0.24 : 0.124, h, 0.432, i % 3 === 0 ? cream : 0xcab48c)
      }
    }
    glazing(middle, Number(a > 0), 3.31)
    if (!a) {
      middle.box(-5.19, 1.59, 0.585, 4.22, 3.16, 0.58, 0x66503e, s.wood)
      for (let j = 0; j < 14; j++) middle.box(-7.19 + j * 0.306, 1.59, 0.927, 0.101, 3.16, 0.174, 0x99704a, s.wood)
      middle.box(-5.19, 1.786, 1.14, 5.06, 1.54, 0.284, 0x413832)
      goldEmblem(middle.at(-5.19, 1.78, 1.31, 0, 1.51))
      lights(middle, -5.19, 1.026, 1.29, 4.95, night)
    }
    const crown = middle.at(0, 3.36, 0.176)
    wall(crown, a, (bay) => glazing(bay, 1 + Number(a > 0), 3.32))
    wall(
      crown,
      a,
      (beam) => {
        // The curtain-wall mullions carry the coping across the open terrace.
        for (const i of [-6, -3, 0, 3, 6]) {
          beam.box((i * 21.98) / 12, 1.58, 0.015, 0.205, 3.19, 0.247, pearl)
          beam.box((i * 21.98) / 12, 1.58, -0.114, 0.063, 3.19, 0.029, brass)
        }
        beam.box(0, 3.107, -0.148, 22.42, 0.273, 0.369, cream)
        beam.box(0, 3.345, 0, 22.98, 0.501, 0.71, pearl)
        beam.box(0, 3.607, 0, 22.966, 0.055, 0.705, brass)
        beam.box(0, 3.73, 0.197, 22.64, 0.356, 0.19, cream)
        if (a === PI || a === -half) pot(beam.at(-0.24, 3.577, -0.087), 13.54, 0.74, 5)
      },
      true,
    )
    crown.box(0, 0.092, 0.063, 22.54, 0.313, 0.47, cream)
    crown.box(0, 0.256, 0.063, 22.56, 0.056, 0.46, brass)
  }
  // Step the two cut corners of the real floor plate out onto a planted
  // terrace. Neither the whiteboard doorway nor any workstations move.
  const terrace = (l, t, r, b) => {
    const deck = k.at((l + r) / 2, 0, (t + b) / 2),
      w = r - l,
      d = b - t
    deck.box(0, -0.118, 0, w, 0.219, d, 0xad8562, s.wood)
    for (let j = 1; j < w / 0.247; j++) deck.box(-w / 2 + j * 0.247, -0.005, 0, 0.013, 0.013, d, 0x79604b)
  }
  terrace(-11, 5.596, -5.945, workEnd)
  terrace(-5.945, serviceEnd, returnWall, workEnd)
  for (const [x, z, a, length] of [
    [-10.946, 9.368, -half, 7.52],
    [-5.91, 13.11, 0, 10.12],
  ]) {
    const rail = k.at(x, 0, z, a)
    rail.box(0, 0.682, 0, length, 0.842, 0.044, 0xc0e1e3, s.glass)
    rail.box(0, 1.12, 0, length, 0.056, 0.077, slate, s.metal)
    for (let n = 0; n <= 6; n++) rail.box((n / 6 - 0.5) * length, 0.69, 0, 0.056, 0.822, 0.067, brass)
  }
  pot(k.at(-10.36, 0, 9.49, half), 5.85, 0.82, 7, true)
  pot(k.at(-5.809, 0, 12.53), 8.32, 0.87, 12)
  for (const x of [-8.81, -7.07]) k.slab(x, 0.223, 10.35, 1.42, 0.446, 0.55, 0.14, 0xccb98e, s.wood)
  const roof = k.at(0, 3.14, 2.28)
  return attach(roof, '富凯 · 屋顶花园', (roof) => {
    roof.slab(0, 0.193, 0, 22.16, 0.391, 22.16, 0.202, 0xbfb6a0)
    roof.slab(0, 0.403, 0, 21.88, 0.048, 21.88, 0.197, 0xcfc6b1)
    pot(roof.at(0, 0.43, 9.36), 19.79, 0.9, 5)
    pot(roof.at(-8.762, 0.43, 1.66, half), 12.56, 0.96, 6, true)
    pot(roof.at(-2.85, 0.43, -7.51), 10.91, 1.02, 8)
    louvers(roof.at(6.27, 0.48, -7.81), 4.37, 1.61)
    // Small roof garden, reflecting clerestory and a screened service core.
    roof.box(-3, 0.418, 1.72, 11.45, 0.093, 8.13, 0x809357)
    roof.box(-2.67, 0.477, 1.55, 8.66, 0.058, 4.99, 0xbb865a, s.wood)
    for (let i = 0; i < 13; i++) roof.box(-2.72, 0.512, -0.74 + 0.384 * i, 8.48, 0.021, 0.029, 0x895c39)
    pot(roof.at(-2.52, 0.47, 4.94), 9.41, 0.9, 5, true)
    for (const x of [-6.43, 0.386]) for (const z of [-0.52, 3.53]) roof.box(x, 1.78, z, 0.141, 2.57, 0.15, 0x714936)
    for (let i = 0; i < 10; i++) roof.box(-6.72 + i * 0.835, 3.04, 1.47, 0.316, 0.194, 5.03, 0xc58f54)
    for (const z of [0.19, 2.96]) roof.box(-3.1, 0.884, z, 5.72, 0.64, 0.66, 0xe2d7b8)
    roof.box(1.69, 0.923, -4.01, 8.58, 1.04, 3.055, 0xaca99f)
    roof.slab(1.69, 1.52, -4.01, 8.89, 0.181, 3.306, 0.125, cream)
    for (let i = 0; i < 11; i++) roof.box(-2.08 + i * 0.752, 0.957, -2.451, 0.483, 0.618, 0.085, 0x778587)
    louvers(roof.at(6.27, 0.41, 5.28), 4.37, 1.4)
    for (let row = 0; row < 3; row++) {
      const panel = roof.at(6.23, 0.85, -1.44 + row * 2.13, 0, 1, 0.261)
      panel.box(0, 0, 0, 5.28, 0.16, 1.93, pearl)
      for (let j = 0; j < 4; j++) panel.box(-1.954 + j * 1.304, 0.099, 0, 1.249, 0.081, 1.789, 0x35516a, s.metal)
    }
  })
}
// Cedar ribs and arched windows echo the actual reading room bookcases.
function libraryHall(k, face, night, wall, occupied) {
  const s = k.surfaces,
    bark = 0x8c4a32,
    oak = 0xd29459,
    green = 0x377073

  const hall = k.at(0, 0, 2.28)
  hall.slab(0, -0.366, 0.476, 23.82, 0.268, 24.76, 0.33, 0xcbbda4, s.stone)
  if (!occupied) hall.slab(0, 2.92, 0, 21.83, 6.18, 21.84, 0.27, bark)
  for (const a of [0, half, PI, -half]) {
    const w = 21.967,
      count = 5
    const pier = hall.at(Math.sin(a) * 11.04, 0, Math.cos(a) * 11.04, a)
    pier.box(0, 0.193, 0.032, w + 0.28, 0.389, 0.515, cream, s.stone)
    pier.box(0, 0.411, 0.034, w + 0.31, 0.065, 0.541, 0xad8753)
    wall(pier, a, (wall) => {
      wall.box(0, 3.16, 0.01, w, 6.12, 0.23, 0xbb7348, s.wood)
      wall.box(0, 0.327, 0.12, w + 0.25, 0.654, 0.6, cream, s.stone)
      wall.box(0, 5.947, 0.229, w + 0.32, 0.37, 0.79, cream)
      for (let n = 0; n < count; n++) {
        const step = w / count,
          r = step * 0.371
        const frame = wall.at((n - (count - 1) * 0.5) * step, 0, 0.186)
        const door = a === 0 && n === 2
        const bottom = door ? 0 : 0.71
        const material = n % 2 === 0 || !a ? face.amber : face.blue
        const drift = night ? 0.86 : 1
        frame.box(0, (3.71 + bottom) / 2, 0, r * 2, 3.71 - bottom, 0.11, charcoal)
        frame.face(0, (3.71 + bottom) / 2, 0.062, 2 * r, 3.71 - bottom, material, 0xffffff, door ? 1.86 : drift * 1.27)
        const disc = new T.CircleGeometry(r, 36, 0, PI)
        frame.shape(
          disc,
          new T.Matrix4().setPosition(0, 3.703, 0.065),
          night ? 0xfcc275 : 0x668389,
          s.light,
          night ? 1.17 : 0.99,
        )
        disc.dispose()
        for (let j = 0; j < 16; j++) {
          const b = (PI * (j + 0.5)) / 16
          const voussoir = frame.at(Math.cos(b) * (r + 0.139), 3.69 + Math.sin(b) * (r + 0.139), 0.142, 0, 1, 0, b)
          voussoir.box(0, 0, 0, 0.326, 0.24 * r, 0.582, 0xe6be89, s.wood)
          if (j % 4 === 0) {
            const spoke = frame.at(0, 3.689, 0.197, 0, 1, 0, (PI * j) / 16)
            spoke.box(r * 0.49, 0, 0, r, 0.055, 0.04, bark)
          }
        }
        for (const sign of sides) {
          frame.box(sign * (r + 0.142), 1.86, 0.168, 0.329, 3.72, 0.576, 0xe6be89, s.wood)
          frame.box(sign * (r + 0.139), 3.653, 0.182, 0.462, 0.237, 0.667, cream)
          if (!door) frame.box(sign * r * 0.53, 2.18, 0.147, 0.074, 2.92, 0.077, bark)
        }
        frame.box(0, 3.72, 0.138, 2 * r, 0.133, 0.189, bark)
        frame.box(0, 1.85, 0.105, 0.092, 3.7, 0.077, bark)
        if (!door) {
          frame.box(0, 2.32, 0.152, 2 * r, 0.074, 0.078, bark)
          frame.box(0, 0.71, 0.271, step - 0.52, 0.183, 0.524, cream)
          // Low shelves and books are visible behind the lower glazing.
          for (let row = 0; row < 2; row++) {
            frame.box(0, 0.954 + row * 0.479, 0.123, r * 2 - 0.19, 0.093, 0.079, bark)
            for (let q = 0; q < 12; q++) {
              const h = 0.271 + ((q + n * 3 + row) % 3) * 0.065
              frame.box(
                (q / 11 - 0.5) * (2 * r - 0.47),
                1.019 + row * 0.479 + h / 2,
                0.129,
                0.141,
                h,
                0.079,
                [0x804130, 0xc87843, 0xe4daa7, 0x435c58, 0xd19757][(q * 2 + row) % 5],
              )
            }
          }
        }
      }
    })
    wall(
      pier,
      a,
      (eave) => {
        const h = a === PI ? 5.426 : a === half ? 4.653 : a === 0 ? 3.59 : 3.948
        const band = eave.at(0, h, -0.143)
        band.box(0, (5.61 - h) / 2, 0, 22.07, 5.61 - h, 0.423, bark, s.wood)
        if (h < 5) {
          for (let i = -69; i <= 69; i++)
            band.box(i * 0.159, (5.35 - h) / 2, -0.226, 0.079, 5.35 - h, 0.065, oak, s.wood)
          band.box(0, 0.045, -0.239, 22.06, 0.118, 0.119, brass, s.metal)
        }
        for (const i of sides) eave.box(i * 10.915, 2.748, -0.112, 0.31, 5.496, 0.353, oak, s.wood)
        eave.box(0, 5.65, 0, 22.46, 0.74, 0.862, 0x8c4a32, s.wood)
        eave.box(0, 5.936, 0.043, 22.98, 0.28, 0.989, cream)
        eave.box(0, 6.197, 0.066, 23.18, 0.356, 1.21, green)
        eave.box(0, 5.347, -0.43, 22.46, 0.041, 0.088, 0xffdb91, s.light, night ? 1.69 : 1.1)
      },
      true,
    )
  }
  for (const sign of sides) {
    pot(k.at(sign * 7.1, 0, 14.12), 6.4, 0.88, 7)
  }
  wall(k, 0, (k) => {
    // A small bronze open-book sign instead of a large wall label.
    const door = k.at(0, 0.012, 13.696)
    door.slab(0, 3.19, 0.747, 5.49, 0.319, 2.14, 0.269, green)
    lights(door, 0, 3.17, 1.81, 5.23, night)
    for (const side of sides) {
      door.cyl(2.32 * side, 1.56, 1.43, 0.137, 3.19, 0xc29867, s.wood)
      door.box(2.3 * side, 2.48, 1.649, 0.292, 0.734, 0.22, 0xffdfa5, s.light, night ? 2.63 : 1.22)
      door.box(side * 0.163, 1.145, 0.089, 0.074, 0.632, 0.138, brass)
      const book = door.at(0, 4.46, 0.14, 0, 1, 0, 0.165 * side)
      book.box(side * 0.58, 0, 0, 1.16, 0.982, 0.371, brass)
      book.box(side * 0.58, 0.14, 0.141, 1.047, 0.892, 0.178, 0xffe0a2, s.light, night ? 2.1 : 1.02)
    }
  })
  k.slab(0, -0.101, 14.4, 5.65, 0.19, 2.302, 0.117, cream, s.stone)
  stoopSteps(k.at(0, 0, 15.27), 4.89)
  const roof = hall.at(0, 6.08, 0)
  const ridges = [-5.23, 5.23]
  for (const end of sides) {
    const gableWall = wall(
      roof,
      end > 0 ? 0 : PI,
      (roof) => {
        for (const offset of ridges) {
          const ridge = roof.at(offset, 0.16, 0)
          for (const side of sides) {
            const verge = ridge.at(side * 2.615, 1.061, 0, 0, 1, 0, -side * 0.372)
            {
              verge.box(0, -0.041, end * 9.607, 5.84, 0.466, 0.311, 0x29585b)
              verge.box(0, -0.233, end * 9.564, 5.77, 0.101, 0.32, cream)
            }
          }
          ridge.box(0, 2.207, end * 9.628, 0.413, 0.309, 0.449, 0x427477)
          const gable = new T.Shape()
          gable.moveTo(-5.29, 0)
          gable.lineTo(0, 2.091)
          gable.lineTo(5.29, 0)
          const infill = new T.ExtrudeGeometry(gable, { depth: 0.701, bevelEnabled: false })
          ridge.shape(infill, new T.Matrix4().setPosition(0, -0.017, end > 0 ? 8.884 : -9.52), oak, s.wood)
          infill.dispose()
          if (end > 0)
            for (let t = -7; t <= 7; t++)
              ridge.box(
                t * 0.58,
                0.16 + (7 - Math.abs(t)) * 0.11,
                9.61,
                0.113,
                0.38 + (7 - Math.abs(t)) * 0.225,
                0.173,
                bark,
              )
        }
      },
      true,
    )
    gableWall.scale.set(1.086, 1, 1.204)
  }
  const lid = attach(roof, '图书馆 · 双脊采光顶', (roof) => {
    roof.slab(0, 0.107, 0, 20.41, 0.198, 18.391, 0.099, bark)
    for (const offset of ridges) {
      const ridge = roof.at(offset, 0.16, 0)
      for (const side of sides) {
        const slope = ridge.at(side * 2.615, 1.061, 0, 0, 1, 0, -side * 0.372)
        slope.box(0, 0, 0, 5.71, 0.28, 19.19, green)
        for (let j = 0; j <= 19; j++) slope.box(0, 0.147, j - 0.5 * 19, 5.7, 0.091, 0.066, 0x649494)
        if (side === 1) {
          slope.box(-0.27, 0.28, -0.35, 2.966, 0.29, 12.37, charcoal)
          for (let i = 0; i < 6; i++) {
            slope.box(
              -0.27,
              0.449,
              -5.374 + i * 2.01,
              2.686,
              0.095,
              1.824,
              night ? 0xefbc79 : 0x76a5af,
              s.light,
              night ? 1.03 : 0.94,
            )
            slope.box(-0.27, 0.494, -5.374 + i * 2.01, 0.065, 0.097, 1.806, 0x32515e)
          }
        }
      }
      ridge.box(0, 2.23, 0, 0.32, 0.173, 19.46, 0x639695)
    }
  })
  lid.scale.set(1.086, 1, 1.204)
  return lid
}
// A dark reveal with a chamfer on both sides. The light sits on the floor
// of the reveal, so it goes away with the lid when the auditorium opens.
const tracks = [.17, .331, .492, .653, .814]
const groove = .01
function lightTracks(ctx, radius, night) {
  for (const [i, r] of tracks.entries()) {
    const line = (offset, width, color) => {
      ctx.beginPath()
      ctx.arc(0, 0, radius * (r + offset), 0, PI * 2)
      ctx.lineWidth = radius * width
      ctx.strokeStyle = color
      ctx.stroke()
    }
    line(0, groove * 2.4, night ? '#a0a0a057' : '#ffffffa8')
    line(0, groove * 2, night ? '#141414' : '#474644')
    line(0, groove * 1.51, night ? '#080808' : '#282827')
    // Long, staggered pools of warm light. Keep their falloff local to
    // the channels, preserving the neutral finish between them.
    const light = ctx.createConicGradient(.42 * i - 1.19, 0, 0)
    for (let section = 0; section < 3; section++) {
      for (const [stop, color] of [[0, '#533826'], [.2, '#ba7e40'], [.43, '#ffe7bd'], [.67, '#f0b76f'], [.95, '#68492d']])
        light.addColorStop((section + stop) / 3, color)
    }
    light.addColorStop(1, '#533826')
    ctx.save()
    ctx.shadowColor = night ? '#ffbc68b0' : 'transparent'
    ctx.shadowBlur = radius * .021
    line(0, night ? .0084 : .003, night ? light : '#999792')
    const count = 8 + i * 4
    ctx.shadowColor = night ? '#ffcc7c' : 'transparent'
    ctx.shadowBlur = radius * .018
    ctx.fillStyle = night ? '#fff5d7' : '#e2dfd5'
    for (let j = 0; j < count; j++) {
      const phi = (j + .5) / count * PI * 2
      ctx.beginPath()
      ctx.arc(radius * r * Math.cos(phi), radius * r * Math.sin(phi), .005 * radius, 0, 2 * PI)
      ctx.fill()
    }
    ctx.restore()
  }
}

// A shallow lens, tangent at the centre, with an unbroken perimeter. Use
// the same edge and subdivisions as the glazed shell in the live venue.
export function theaterCanopy(k, night) {
  const { x, z, eave, crown, slope, panels, rise } = pavilion
  const a = k.at(x, crown, z, 0, 1, slope)
  const radius = eave - .19
  const profile = (t, recess = 0) => new T.Vector2(t * radius, .087 + rise * (1 - t * t) - recess)
  const curve = Array.from({ length: 25 }, (_, i) => i / 24)
    .filter(t => tracks.every(r => Math.abs(r - t) > groove))
    .map(t => profile(t))
  for (const r of tracks) {
    curve.push(profile(r + groove), profile(r + groove * .72, .064),
      profile(r - groove * .72, .064), profile(r - groove))
  }
  curve.sort((a, b) => b.x - a.x)
  const skin = new T.LatheGeometry(curve, panels * 4)
  const { position, uv } = skin.attributes
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, .5 + position.getX(i) / (2 * radius), .5 - position.getZ(i) / (2 * radius))
  const map = paintTexture(1024, 1024, (ctx, w) => {
    // Two broad sky reflections read continuously across the carbon panels.
    const sky = ctx.createLinearGradient(.1 * w, 0, .9 * w, w)
    // At night the roof reflects only the dim sky. Keep the brightest
    // part of the building down in the illuminated glass lobby.
    sky.addColorStop(0, night ? '#303030' : '#aab8c4')
    sky.addColorStop(.46, night ? '#484848' : '#e1e5e7')
    sky.addColorStop(1, night ? '#202020' : '#8292a3')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, w)
    const glint = ctx.createRadialGradient(.69 * w, .31 * w, 0, .69 * w, .31 * w, w * .42)
    glint.addColorStop(0, night ? '#bababa42' : '#fffffff5')
    glint.addColorStop(1, night ? '#bababa00' : '#f9fcff00')
    ctx.fillStyle = glint
    ctx.fillRect(0, 0, w, w)
    const cut = random(44)
    ctx.translate(w / 2, w / 2)
    const step = 2 * PI / panels
    for (let i = 0; i < panels; i++) {
      ctx.beginPath()
      ctx.arc(0, 0, w * .51, 0, step)
      ctx.arc(0, 0, w * .032, step, 0, true)
      ctx.closePath()
      ctx.fillStyle = (night ? 'rgba(41,41,41,' : 'rgba(30,47,65,') + cut() * .044 + ')'
      ctx.fill()
      ctx.fillStyle = night ? 'rgba(30,30,30,.22)' : 'rgba(36,49,62,.18)'
      ctx.fillRect(w * .032, 0, w * .48, 1.03)
      ctx.rotate(step)
    }
    ctx.beginPath()
    ctx.arc(0, 0, w * .032, 0, 2 * PI)
    ctx.fillStyle = night ? 'rgba(26,26,26,.054)' : 'rgba(17,30,41,.053)'
    ctx.fill()
    lightTracks(ctx, w / 2, night)
  }, false)
  const finish = new T.MeshBasicMaterial({ map, vertexColors: true })
  a.shape(skin, new T.Matrix4(), 0xffffff, finish)
}

function restaurant(k, face, night, wall, occupied) {
  const s = k.surfaces,
    art = new RestaurantArt()
  if (!occupied) {
    k.slab(0, -0.231, 2.28, 21.8, 0.51, 21.76, 0.175, 0xc4baac, s.stone)
    stoop(k, art)
    k.box(0, 1.66, -0.118, 21.37, 3.415, 16.823, 0x674636, s.wood)
  }
  wall(k, 0, (k) => {
    streetFront(k, art, true)
    pane(k.at(0, 0.18, 8.32), { ...face, lit: true }, 21.27, 3.017, 12, night)
  })
  wall(k, half, (k) => {
    const side = k.at(10.742, 0.04, -0.077, half)
    pane(side, { ...face, lit: true }, 16.675, 3.29, 9, night)
    for (let i = -1; i <= 1; i++) {
      const wall = side.at(i * 5.472, 0, 0.12)
      wall.box(-2.37, 1.71, 0, 1.13, 3.46, 0.399, 0xb77743, s.wood)
      for (let j = 0; j < 4; j++) wall.box(-2.79 + j * 0.299, 1.69, 0.212, 0.089, 3.47, 0.115, 0xe0ad78, s.wood)
      wall.at(0.37, 2.76, 0.79, 0, 1, 0.42).box(0, 0, 0, 4.38, 0.179, 1.642, 0xca2528)
      wall.box(0.37, 2.469, 1.536, 4.38, 0.18, 0.127, 0xe43833)
      lights(wall, 0.37, 2.349, 1.534, 4.21, night)
      pot(wall.at(0.38, 0, 0.4), 3.57, 0.87, 14 + i)
    }
  })
  wall(k, -half, (k) => pane(k.at(-10.848, 0, -0.088, -half), face, 16.84, 3.29, 9, night))
  wall(k, PI, (k) => pane(k.at(0, 0, -8.645, PI), face, 21.8, 3.26, 12, night))
  const roof = k.at(0, 3.51, -0.04)
  for (const side of sides) {
    wall(
      roof,
      side > 0 ? 0 : PI,
      (eave) => {
        eave.box(0, 0, side * 8.95, 22.76, 0.35, 0.64, 0x382b28)
        eave.box(0, 0.189, side * 8.95, 22.91, 0.146, 0.69, 0xffc63e, s.light, night ? 1.99 : 1.17)
        eave.box(0, 0.492, side * 8.95, 22.97, 0.481, 0.733, 0xc5262d)
        eave.box(0, 0.763, 9.255 * side, 22.96, 0.26, 0.41, 0xd4372e)
      },
      true,
    )
    wall(
      roof,
      side * half,
      (roof) => {
        roof.box(side * 11.05, 0.26, 0, 0.92, 0.931, 18.42, 0xc5262d)
        roof.box(side * 11.5, 0.19, 0, 0.051, 0.146, 18.44, 0xffc63e, s.light, night ? 1.99 : 1.17)
        const gable = roof.at(11.4 * side, 0, 0, side * half)
        const front = new T.Shape()
        front.moveTo(-9.236, 0.631)
        front.lineTo(0, 3.16)
        front.lineTo(9.236, 0.631)
        const end = new T.ExtrudeGeometry(front, { depth: 0.137, bevelEnabled: false })
        gable.shape(end, new T.Matrix4(), 0xd42726)
        end.dispose()
        gable.box(0, 0.787, 0.108, 18.34, 0.182, 0.189, 0xe6482b)
        for (const end of sides) {
          const trim = roof.at(11.39 * side, 1.85, end * 4.63, 0, 1, end * 0.258)
          trim.box(0, 0.067, 0, 0.367, 0.421, 9.74, 0xd4372e)
        }

        if (side === 1) {
          const blade = roof.at(11.72, 0.41, 2.4, half)
          blade.slab(0, 0.69, 0.17, 4.593, 4.78, 0.41, 0.193, 0xac1b20)
          arches(blade, 0, -0.761, 0.418, 3.424, 0.221)
          arches(blade.at(0, 0, 0, PI), 0, -0.761, 0.067, 3.424, 0.184)
        }
      },
      true,
    )
  }
  return attach(roof, '餐厅 · 红色折板屋面', (roof) => {
    roof.slab(0, 0.432, 0, 22.38, 0.413, 18.19, 0.074, 0x7b2e22)
    // Shallow red standing seam roof, with a charcoal service skylight.
    for (const side of sides) {
      const slope = roof.at(0, 1.85, side * 4.63, 0, 1, side * 0.258)
      slope.box(0, 0, 0, 22.84, 0.292, 9.652, 0xb6332d)
      for (let j = 0; j < 29; j++) slope.box(-11.2 + j * 0.8, 0.125, 0, 0.099, 0.134, 9.54, 0xd44c32)
    }
    roof.box(0, 3.17, 0, 23.07, 0.278, 0.34, 0xbe2823)
    // A pair of little kitchen vents breaks up the ridge.
    for (const x of [-6.8, -3.83]) {
      roof.round(x, 3.01, -0.08, 2.14, 1.06, 1.95, 0.086, 0x594844)
      roof.box(x, 3.54, -0.08, 2.25, 0.115, 2.04, 0xddc9b3)
      roof.cyl(x, 3.99, -0.08, 0.479, 0.81, 0x889598)
      roof.cyl(x, 4.37, -0.08, 0.674, 0.314, 0xdad6c9)
      roof.cyl(x, 4.581, -0.08, 0.501, 0.137, 0x626b70)
    }
    for (let i = 0; i < 3; i++) {
      const bay = roof.at(4.6 + i * 1.83, 2.42, 3.37, 0, 1, 0.258)
      bay.box(0, 0, 0, 1.78, 0.197, 3.484, 0xb68061)
      bay.box(0, 0.136, 0, 1.53, 0.101, 3.258, night ? 0xf4b963 : 0x56818e, s.light, night ? 1.12 : 0.93)
      bay.box(0, 0.204, 0, 1.511, 0.046, 0.101, charcoal)
    }
  })
}

export function facade(venue, surfaces, night, occupied = false) {
  const face = { amber: glass(17, night, true), blue: glass(23, night, false), phase: 1 }
  const build = { office: fukai, library: libraryHall, mcdonalds: restaurant }[venue]
  const panels = []
  const wall = (k, angle, assemble, trim = false) => {
    const group = attach(k, trim ? '檐口' : '外墙', assemble)
    panels.push({ group, angle, trim })
    return group
  }
  let roof
  const model = Kit.build(venue + ' · 外立面', surfaces, (k) => {
    roof = build(k, face, night, wall, occupied)
  })
  return { model, roof, panels }
}
