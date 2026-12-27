// Offline Three.js architecture. Each fixed facade and its detachable
// roof share a lens, materials, lighting and a single ground anchor.
import * as T from 'three'
import { Kit, PI, random, sides } from '../src/kit'
import { stageX } from '../src/theater-plan'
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
// Keep the eaves, signs and gable ends on the building. The horizontal
// deck is a depth-tested opening: any fixed detail in front of it still
// occludes the room. Only the roof above that opening is detachable.
// In fit, (x, z) is the room point directly under the centre of the
// opening. floor gives its elevation relative to the local roof frame.
function topFloor(frame, fit, aperture, covering) {
  const opening = Kit.build('楼板开口', frame.surfaces, aperture)
  const roof = Kit.build('活动屋面', frame.surfaces, covering)
  frame.mount(opening)
  frame.mount(roof)
  return { opening, roof, fit }
}

function fukai(k, face, night) {
  const s = k.surfaces
  // The corner is recessed for the actual entrance next to reception.
  k.box(0, -0.239, -1.52, 21.8, 0.512, 14.16, 0xb7b2a3, s.stone)
  k.box(-8.35, -0.227, 7.27, 4.86, 0.474, 3.44, 0xd0c7af)
  k.box(2.477, -0.239, 7.78, 16.846, 0.512, 4.54, 0xc8c4b2, s.stone)
  k.box(5.04, -0.239, 11.59, 11.68, 0.512, 3.14, 0xcac7b3, s.stone)
  const wing = k.at(0.16, 0, 0.43)
  wing.slab(0, 1.92, 0, 20.16, 3.91, 17.03, 0.58, charcoal)
  for (const side of sides) {
    const g = wing.at(side * 10.1, 0.16, 0, side * half)
    pane(g, face, 16.47, 3.53, 10, night)
    for (let i = -4; i <= 4; i++) g.box(i * 1.776, 1.81, 0.19, 0.18, 3.67, 0.22, pearl)
  }
  const lobby = wing.at(0, 0, 8.53)
  pane(lobby, face, 19.92, 3.83, 12, night)
  lobby.box(-7.91, 1.79, 0.25, 4.54, 3.89, 0.62, 0xd7c5ab, s.stone)
  for (let j = 1; j < 8; j++) lobby.box(-10.32 + j * 0.56, 1.79, 0.599, 0.039, 3.896, 0.056, brass)
  entrance(lobby.at(1.76, 0, 0.18), face, night, 4.86, 3.06)
  for (let i = 0; i < 4; i++)
    lobby.box(1.88, -0.048 - 0.113 * i, 1.94 + i * 0.383, 5.42 + i * 0.61, 0.17, 0.49, 0xebdcc2)
  for (const x of [-4.96, 5.47, 9.86]) lobby.box(x, 1.91, 0.31, 0.37, 3.82, 0.73, cream)
  pot(k.at(7.63, 0, 11.64), 4.8, 1.02, 9, true)
  // Set back glass offices above the street-level lobby.
  wing.slab(0, 4.01, 0, 21.16, 0.44, 17.84, 0.56, pearl)
  wing.slab(0, 3.785, 0, 21.01, 0.117, 17.72, 0.55, brass)
  const upper = wing.at(-0.53, 4.2, -1.42)
  upper.slab(0, 3.34, 0, 18.64, 6.7, 13.54, 0.42, slate)
  for (const [a, d, w, n] of [
    [0, 6.79, 18.15, 12],
    [half, 9.34, 13.1, 9],
  ]) {
    const wall = upper.at(Math.sin(a) * d, 0, Math.cos(a) * d, a)
    for (let j = 0; j < 2; j++) {
      const floor = wall.at(0, j * 3.36, 0)
      pane(floor, { ...face, phase: j + Number(a > 0) }, w, 3.3, n, night, 0x374c50)
      floor.box(0, 3.11, 0.139, w + 0.22, 0.412, 0.49, pearl)
      floor.box(0, 2.88, 0.09, w + 0.133, 0.092, 0.274, brass)
    }
    for (let i = 0; i <= n; i++) {
      const x = w * (i / n - 0.5)
      wall.box(x, 3.35, 0.291, i % 3 === 0 ? 0.253 : 0.14, 6.76, 0.62, i % 3 === 0 ? cream : 0xcab48c)
    }
    if (!a) {
      wall.box(-5.19, 3.25, 0.585, 4.22, 6.8, 0.58, 0x66503e, s.wood)
      for (let j = 0; j < 14; j++) wall.box(-7.19 + j * 0.306, 3.25, 0.927, 0.101, 6.78, 0.174, 0x99704a, s.wood)
      wall.box(-5.19, 4.887, 1.14, 5.06, 1.54, 0.284, 0x413832)
      goldEmblem(wall.at(-5.19, 4.87, 1.31, 0, 1.51))
      lights(wall, -5.19, 4.13, 1.29, 4.95, night)
    }
  }
  for (const x of [-6.22, 4.64]) pot(wing.at(x, 4.23, 8), 6.6, 1.12, 6)
  pot(wing.at(9.87, 4.23, 0, half), 13.78, 1.01, 17)
  const roof = upper.at(0, 6.86, 0)
  roof.slab(0, 0, 0, 19.86, 0.46, 14.84, 0.42, pearl)
  roof.slab(0, 0.263, 0, 19.23, 0.09, 14.16, 0.31, 0x949b93)
  roof.slab(0, 0.347, 0, 18.53, 0.09, 13.5, 0.24, 0xcfc6b1)
  for (const side of sides) {
    roof.box(0, 0.541, side * 7.15, 19.41, 0.57, 0.18, cream)
    roof.box(side * 9.61, 0.541, 0, 0.18, 0.57, 14.38, cream)
  }
  // The parapet and trees remain on the perimeter of the top floor.
  pot(roof.at(-3.02, 0.42, -6.37), 11.32, 0.83, 3, true)
  pot(roof.at(-3.02, 0.42, 6.51), 11.32, 0.71, 5)
  pot(roof.at(-8.41, 0.42, 4.91, half), 1.92, 0.92, 5, true)
  return topFloor(
    roof,
    { scale: 0.844, floor: -2.34, x: 0, z: 2.1 },
    (k) => k.slab(0, 0.411, 0, 18.34, 0.025, 13.34, 0.24, 0xcfc6b1),
    (roof) => {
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
    },
  )
}
// Cedar ribs and arched windows echo the actual reading room bookcases.
function libraryHall(k, face, night) {
  const s = k.surfaces,
    bark = 0x8c4a32,
    oak = 0xd29459,
    green = 0x377073
  k.slab(0, -0.225, 2.28, 21.8, 0.54, 21.76, 0.24, 0xcbbda4)
  const hall = k.at(0, 0.046, 1.02)
  hall.slab(0, 3.08, 0, 19.93, 6.12, 17.49, 0.47, bark)
  for (const [a, w, d, count] of [
    [0, 19.89, 8.83, 5],
    [half, 17.46, 10.01, 5],
  ]) {
    const wall = hall.at(Math.sin(a) * d, 0, Math.cos(a) * d, a)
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
  }
  for (const sign of sides) {
    pot(k.at(sign * 6.1, 0.066, 11.36), 6.4, 0.88, 7)
    pot(k.at(sign * 10.369, 0.065, 0.45, half), 11.77, 0.92, 17)
  }
  // A small bronze open-book sign instead of a large wall label.
  const door = k.at(0, 0.071, 10.31)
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
  stoopSteps(k.at(0, 0.05, 12.38), 4.89)
  for (const sign of sides) pot(k.at(4.17 * sign, 0.065, 12.52), 2.07, 0.87, 12)
  // Two shallow standing seam roofs with narrow bands of skylights.
  const roof = hall.at(0, 6.22, 0)
  roof.slab(0, 0.01, 0, 21.34, 0.33, 18.48, 0.135, 0x74442f)
  const ridges = [-5.23, 5.23]
  for (const offset of ridges) {
    const ridge = roof.at(offset, 0.16, 0)
    for (const side of sides) {
      const verge = ridge.at(side * 2.615, 1.061, 0, 0, 1, 0, -side * 0.372)
      for (const end of sides) {
        verge.box(0, -0.041, end * 9.607, 5.84, 0.466, 0.311, 0x29585b)
        verge.box(0, -0.233, end * 9.564, 5.77, 0.101, 0.32, cream)
      }
    }
    for (const end of sides) ridge.box(0, 2.207, end * 9.628, 0.413, 0.309, 0.449, 0x427477)
    const gable = new T.Shape()
    gable.moveTo(-5.29, 0)
    gable.lineTo(0, 2.091)
    gable.lineTo(5.29, 0)
    const infill = new T.ExtrudeGeometry(gable, { depth: 0.701, bevelEnabled: false })
    for (const z of [-9.52, 8.884]) ridge.shape(infill, new T.Matrix4().setPosition(0, -0.017, z), oak, s.wood)
    infill.dispose()
    for (let t = -7; t <= 7; t++)
      ridge.box(t * 0.58, 0.16 + (7 - Math.abs(t)) * 0.11, 9.61, 0.113, 0.38 + (7 - Math.abs(t)) * 0.225, 0.173, bark)
  }
  for (const side of sides) roof.box(10.45 * side, 0.232, 0, 0.62, 0.355, 19.31, green)
  return topFloor(
    roof,
    { scale: 0.937, floor: -3.91, x: 0, z: 1.34 },
    (k) => k.slab(0, 0.201, 0, 20.17, 0.035, 17.66, 0.08, bark),
    (roof) => {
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
    },
  )
}

// A column-free glass drum with a cantilevered aluminium canopy and
// skylight. The golden mark faces the same approach as the foyer.
function theaterHall(k, face, night) {
  const s = k.surfaces,
    ink = 0x1d2e37,
    aluminium = 0xc9d1ce
  const deck = k.at(0, 0, 1.6)
  deck.slab(0, -0.249, 0, 21.32, 0.523, 19.9, 0.54, 0xc1b9ad)
  for (const sign of sides) {
    for (const x of [-1, 1]) {
      const garden = deck.at(x * 8.67, 0.023, sign * 8.05, x * sign * (-PI / 4))
      pot(garden, 3.18, 1.11, 7, x > 0 && sign < 0)
      lights(garden, 0, 0.28, 0.588, 2.96, night)
    }
  }
  const hall = deck.at(-0.74, 0, -0.68)
  for (let i = 0; i < 3; i++) hall.cyl(0, 0.148 + i * 0.218, 0, 9.81 - i * 0.41, 0.228, pearl, s.stone, 1, 96)
  hall.cyl(0, 3.369, 0, 7.87, 5.51, ink, s.paint, 1, 96)
  const count = 46
  for (let i = 0; i < count; i++) {
    const angle = ((i + 3) * 2 * PI) / count
    const bay = hall.at(0, 0.676, 0, angle).at(0, 0, 8.041)
    bay.face(0, 2.71, 0, 1.14, 5.46, i % 10 < 7 ? face.amber : face.blue, 0xffffff, night ? 1.32 : 1)
    bay.box(0.548, 2.69, 0.037, 0.072, 5.36, 0.18, 0x3e4c4d, s.metal)
    bay.box(0, 0.118, 0.031, 1.115, 0.17, 0.103, aluminium)
    if (i < 4 || i > count - 4) {
      bay.box(0, 3.84, 0.193, 1.132, 2.55, 0.207, copper, s.wood)
      for (const j of [-0.43, -0.157, 0.131, 0.406]) bay.box(j, 3.84, 0.318, 0.102, 2.55, 0.13, 0xce975f, s.wood)
    } else {
      bay.box(0, 1.71, 0.035, 1.06, 0.056, 0.063, 0xe7d9ba)
      bay.box(0, 3.76, 0.031, 1.064, 0.065, 0.073, 0xd1d5cd)
      if (i % 3 === 2) bay.box(0, 2.73, 0.087, 0.081, 5.34, 0.18, brass)
    }
  }
  const entranceAngle = 0.433
  const entry = hall.at(0, 0.68, 0, entranceAngle).at(0, 0, 8.23)
  entrance(entry, { ...face, lit: true }, night, 4.37, 2.78)
  entry.slab(0, 3.672, 1.45, 5.12, 1.183, 0.43, 0.09, 0x594337, s.wood)
  goldEmblem(entry.at(0, 3.69, 1.69, 0, 1.42))
  for (let i = 0; i < 3; i++) entry.box(0, -0.136 - i * 0.21, 1 + i * 0.34, 5.439 + 0.67 * i, 0.26, 0.53, 0xd8d2c5)
  for (const a of [-0.368, 1.3, 1.908, -1.11]) {
    const bed = hall.at(0, 0.37, 0, a).at(0, 0, 9.18)
    pot(bed, 3.84, 0.91, 8)
  }
  // The thin shadow gap under the lens keeps the canopy visually light.
  hall.cyl(0, 6.119, 0, 10.67, 0.22, ink, s.paint, 1, 100)
  hall.cyl(0, 6.294, 0, 10.78, 0.128, 0xffd69c, s.light, 1, 100, night ? 3.25 : 1.22)
  hall.cyl(0, 6.55, 0, 10.806, 0.41, 0xdfe4e5, s.paint, 1, 100)
  // The round fascia, outer silver band and warm soffit are structural.
  hall.cyl(0, 6.839, 0, 10.807, 0.19, 0xeeeeea, s.paint, 0.89, 100)
  return topFloor(
    hall,
    { scale: 0.691, floor: 3.27, x: stageX, z: 0, turn: entranceAngle },
    (k) => k.cyl(0, 6.955, 0, 9.86, 0.031, 0xdfe4e5, s.paint, 1, 100),
    (hall) => {
      hall.cyl(0, 7.096, 0, 9.922, 0.291, 0xeeeeea, s.paint, 0.773, 100)
      hall.cyl(0, 7.451, 0, 7.681, 0.489, pearl, s.paint, 0.49, 100)
      for (let i = 0; i < 52; i++) {
        const joint = hall.at(0, 0, 0, (2 * PI * i) / 52)
        joint.rod([0, 7.69, 3.751], [0, 7.258, 7.674], 0.015, 0xa8b0ab)
        joint.rod([0, 7.259, 7.672], [0, 6.969, 9.889], 0.019, 0xa8b3ad)
      }
      hall.cyl(0, 7.741, 0, 3.849, 0.23, 0x718188, s.metal, 1, 76)
      hall.cyl(0, 7.872, 0, 3.66, 0.11, night ? 0xfac186 : 0x528698, s.light, 1, 72, night ? 1.35 : 1)
      hall.ring(0, 7.973, 0, 3.589, 0.078, 0xcdd9db)
      for (let i = 0; i < 10; i++) hall.at(0, 7.955, 0, (PI * i) / 10).box(0, 0, 0, 7.228, 0.067, 0.052, aluminium)
      hall.cyl(0, 8, 0, 0.586, 0.231, aluminium)
      hall.ring(0, 7.97, 0, 2.271, 0.043, aluminium)
    },
  )
}

// Continue the oak acoustic fins around the circular gallery behind the
// auditorium. This surround is only visible from above the open drum.
export function acousticShell(k, yaw) {
  const s = k.surfaces
  const hall = k.at(stageX, 0, 0)
  hall.cyl(0, -0.31, 0, 27, 0.49, 0x292d32, s.paint, 1, 96)
  // Flush exit and an illuminated curved aisle along the left gallery.
  const exit = hall.at(0, 0, 0, 1.24).at(0, 0, -13.48)
  exit.box(0, 1.868, 0, 2.65, 3.84, 0.39, 0x292627)
  for (const side of sides) {
    exit.box(side * 0.61, 1.839, 0.222, 1.161, 3.561, 0.108, 0x443431, s.wood)
    exit.box(side * 0.59, 1.498, 0.324, 0.884, 0.101, 0.097, brass)
  }
  exit.box(0, 3.914, 0.13, 1.361, 0.191, 0.18, 0xffcf90, s.light, 2.21)
  const count = 128
  for (let i = 0; i < count; i++) {
    const theta = (i * 2 * PI) / count
    if (theta > 0.693 && theta < 2.38) {
      const aisle = hall.at(0, 0, 0, theta).at(0, 0, -11.94)
      aisle.box(0, 0.006, 0, 0.633, 0.039, 1.99, 0x51463f, s.fabric)
      for (const side of sides) aisle.box(0, 0.039, side * 1.02, 0.646, 0.048, 0.077, brass)
      if (i % 3 === 0) aisle.box(0, 0.062, 0.956, 0.414, 0.044, 0.097, 0xffda93, s.light, 1.93)
    }
    if (Math.cos(theta - yaw) < -0.08) continue
    const rib = hall.at(0, 0, 0, theta).at(0, 0, -13.97)
    rib.box(0, 6, 0, 0.698, 12.5, 0.246, 0x523827, s.wood)
    for (const x of [-0.145, 0.145]) rib.box(x, 6, 0.13, 0.215, 12.5, 0.104, i % 3 ? 0xb88152 : 0xd59860, s.wood)
    for (const y of [0.23, 5.09, 9.86]) rib.box(0, y, 0.193, 0.697, 0.067, 0.104, 0xfee2b2, s.light, 1.32)
  }
}

function restaurant(k, face, night) {
  const s = k.surfaces,
    art = new RestaurantArt()
  k.slab(0, -0.231, 2.28, 21.8, 0.51, 21.76, 0.175, 0xc4baac, s.stone)
  // Retain the actual entry, dining terrace and signs when the roof fades.
  streetFront(k, art, true)
  stoop(k, art)
  k.box(0, 1.66, -0.118, 21.37, 3.415, 16.823, 0x674636, s.wood)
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
  pane(k.at(0, 0.18, 8.32), { ...face, lit: true }, 21.27, 3.017, 12, night)
  const roof = k.at(0, 3.51, -0.04)
  roof.slab(0, 0, 0, 22.76, 0.35, 18.447, 0.26, 0x382b28)
  roof.slab(0, 0.189, 0, 22.912, 0.146, 18.563, 0.27, 0xffc63e, s.light, night ? 1.99 : 1.17)
  roof.slab(0, 0.492, 0, 22.971, 0.481, 18.61, 0.29, 0xc5262d)
  for (const side of sides) {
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
  }
  const blade = roof.at(11.72, 0.41, 2.4, half)
  blade.slab(0, 0.69, 0.17, 4.593, 4.78, 0.41, 0.193, 0xac1b20)
  arches(blade, 0, -0.761, 0.418, 3.424, 0.221)
  for (const side of sides) roof.box(0, 0.763, 9.255 * side, 22.96, 0.26, 0.41, 0xd4372e)
  return topFloor(
    roof,
    { scale: 1, floor: -2.76, x: 0, z: 0 },
    (k) => k.slab(0, 0.764, 0, 21.64, 0.035, 17.16, 0.14, 0xc5262d),
    (roof) => {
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
    },
  )
}

export function exterior(venue, surfaces, night) {
  const scene = new T.Scene()
  const face = { amber: glass(17, night, true), blue: glass(23, night, false), phase: 1 }
  const build = { office: fukai, library: libraryHall, mcdonalds: restaurant, theater: theaterHall }[venue]
  let top
  scene.add(
    Kit.build(venue + ' · 外立面', surfaces, (k) => {
      top = build(k, face, night)
    }),
  )
  scene.background = new T.Color(night ? 0x27383c : 0xa8c487)
  scene.add(new T.HemisphereLight(night ? 0xb2c8fc : 0xfffce8, night ? 0x9990ad : 0xb6c8d9, night ? 0.97 : 2.03))
  const key = new T.DirectionalLight(night ? 0xb8d4ff : 0xffe4c4, night ? 0.82 : 2.44)
  key.position.set(27, 51, -18)
  key.castShadow = true
  key.shadow.mapSize.setScalar(2048)
  Object.assign(key.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 110 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00014
  key.shadow.normalBias = 0.015
  scene.add(key)
  return { scene, ...top }
}
