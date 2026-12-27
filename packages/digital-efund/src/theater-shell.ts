import * as T from 'three'
import { Kit, PI, TAU, sides, type Surface } from './kit'
import { fronds, goldEmblem } from './props'
import dayView from '../assets/venues/outlook-light.webp'
import nightView from '../assets/venues/outlook-dark.webp'
import { paintTexture } from './surfaces'
import { aluminium, graphite, ivory, stone, type TheaterArt } from './theater-art'
import { canopyAt, pavilion } from './theater-plan'

const bronze = 0x9d7544
const { x, z, glass, base, eave, crown, slope } = pavilion

export function glazing() {
  const map = paintTexture(
    96,
    256,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      for (const [at, color] of [
        [0, '#596979'],
        [0.135, '#a7b6c2'],
        [0.29, '#e8eced'],
        [0.53, '#c9d5d9'],
        [0.73, '#fcfdfd'],
        [1, '#738694'],
      ] as const)
        g.addColorStop(at, color)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#ffffff2c'
      ctx.beginPath()
      ctx.moveTo(38, 42)
      ctx.lineTo(94, 0)
      ctx.lineTo(94, 99)
      ctx.lineTo(0, 187)
      ctx.closePath()
      ctx.fill()
      for (const x of [7, 77, 90]) ctx.fillRect(x, 20, 2, 214)
    },
    false,
  )
  return new T.MeshBasicMaterial({
    map,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
}

// Match the azimuths of the streets, lamps and other three venues without
// retaining an entire neighbourhood renderer for the view from the stage.
export function windowView() {
  const load = new T.TextureLoader()
  const textures = [dayView, nightView].map((url) => {
    const map = load.load(url)
    map.colorSpace = T.SRGBColorSpace
    return map
  })
  const radius = 34
  const wall = new T.CylinderGeometry(
    radius,
    radius,
    radius * 1.18,
    120,
    1,
    true,
    -pavilion.viewArc / 2,
    pavilion.viewArc,
  )
  const material = new T.MeshBasicMaterial({ map: textures[0], side: T.BackSide })
  const vista = new T.Mesh(wall, material)
  vista.name = '玻璃外的社区'
  vista.position.set(x, 2.9, z)
  return {
    vista,
    theme(night: boolean) {
      material.map = textures[night ? 1 : 0]
    },
    dim(darkness: number) {
      material.color.setScalar(0.88 - darkness * 0.85)
    },
    dispose() {
      material.map = null
      for (const map of textures) map.dispose()
    },
  }
}

// True annuli. A filled disc across the opening would hide the auditorium.
function band(k: Kit, r: number, span: number, y: number, h: number, tint: number, finish: Surface, gain = 1) {
  const section = [
    [r, y - h / 2],
    [r, y + h / 2],
    [r - span, y + h / 2],
    [r - span, y - h / 2],
    [r, y - h / 2],
  ]
  const geometry = new T.LatheGeometry(
    section.map(([a, b]) => new T.Vector2(a, b)),
    128,
  )
  k.shape(geometry, new T.Matrix4(), tint, finish, gain)
}

export function plaza(k: Kit) {
  const s = k.surfaces
  const a = k.at(x, 0, z)
  a.cyl(0, -0.405, 0, base, 0.21, graphite, s.metal, 1, 128)
  a.cyl(0, -0.278, 0, base - 0.045, 0.092, aluminium, s.metal, 1, 128)
  a.cyl(0, -0.128, 0, base - 0.146, 0.236, stone, s.tile, 1, 128)
  band(a, glass + 0.43, 0.06, -0.004, 0.018, bronze, s.metal)
  band(a, glass - 0.44, 0.035, -0.002, 0.019, bronze, s.metal)
  band(a, glass - 0.53, 0.029, -0.002, 0.018, bronze, s.metal)
  for (let i = 0; i < 72; i++) {
    const b = a.at(0, 0, 0, (i * TAU) / 72)
    b.box(0, -0.007, 13.76, 0.015, 0.012, 4.96, 0xb9b5ad, s.stone)
    if (i % 3 === 0) b.box(0, 0.005, 15.358, 0.097, 0.019, 0.214, ivory, s.light, 1.15)
  }
  const door = a.at(0, 0, glass)
  for (let j = 0; j < 3; j++) {
    const stair = door.at(0, -0.082 - j * 0.158, 0.52 + 0.39 * j)
    stair.slab(0, 0, 0, 6.76 + j * 0.76, 0.16, 1.02, 0.205, stone, s.stone)
    stair.box(0, -0.026, 0.511, 6.26 + j * 0.76, 0.024, 0.016, ivory, s.light)
  }
  for (const side of sides)
    for (const t of [0.407, 1.03]) {
      const bed = a.at(0, 0, 0, side * t).at(0, 0, glass + 0.363)
      bed.slab(0, 0.195, 0, 3.51, 0.41, 0.674, 0.243, 0xd7ccb6, s.stone)
      bed.slab(0, 0.414, 0, 3.4, 0.021, 0.57, 0.215, 0x39312b)
      bed.box(0, 0.069, 0.342, 2.939, 0.03, 0.035, ivory, s.light)
      for (let j = 0; j < 10; j++)
        fronds(bed.at((j - 4.5) * 0.314, 0.42, 0, j * 2.46, 0.67 + Math.sin(j * 11) * 0.142), 85 + j, 9)
    }
}

function entry(k: Kit, pane: Surface) {
  const s = k.surfaces
  const w = 5.98
  k.slab(0, 3.104, 0.705, w + 0.58, 0.175, 2.287, 0.237, 0x353330, s.metal)
  k.box(0, 3.042, 1.832, w + 0.42, 0.044, 0.042, ivory, s.light, 1.74)
  for (const side of sides) {
    const column = k.at(side * 2.844, 0, 0.181)
    column.box(0, 1.541, 0, 0.18, 3.1, 0.191, bronze, s.metal)
    column.box(0, 1.556, 0.113, 0.079, 2.917, 0.051, ivory, s.light, 2.75)
  }
  k.slab(0, 3.882, 0.826, w, 1.52, 0.282, 0.13, 0x44352c, s.wood)
  k.box(0, 3.886, 0.982, w - 0.126, 1.376, 0.044, 0x3c302d)
  goldEmblem(k.at(0, 3.908, 1.027, 0, 1.602))
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    const p = k.at(i * 1.368, 0, 0.089)
    p.face(0, 1.528, 0, 1.36, 2.984, pane, 0xb8d4d9)
    for (const side of sides) p.box(side * 0.669, 1.526, 0, 0.041, 3.018, 0.091, aluminium, s.metal)
    p.box(0, 1.768, 0.06, 1.28, 0.059, 0.016, 0xf5f4ec, s.etch)
    if (Math.abs(i) < 1) p.rod([-i * 1.09, 0.86, 0.113], [-i * 1.09, 1.92, 0.113], 0.042, bronze, s.metal)
  }
}

function exit(k: Kit, art: TheaterArt) {
  const s = k.surfaces
  k.box(0, 1.972, 0, 2.624, 3.997, 0.296, 0x211e1c)
  for (const side of sides) {
    k.box(side * 0.58, 1.63, 0.181, 1.135, 3.26, 0.109, 0x534339, s.wood)
    k.box(side * 0.59, 1.44, 0.267, 0.952, 0.082, 0.07, aluminium, s.metal)
    k.box(side * 1.223, 1.669, 0.219, 0.055, 3.338, 0.064, bronze, s.metal)
  }
  k.face(0, 3.578, 0.151, 0.955, 0.254, art.exit)
  k.box(0, 3.97, 0.19, 2.64, 0.049, 0.146, ivory, s.light, 1.69)
}

// The exposed top of the eave sees the sky, not the auditorium lights.
// Broaden its reflection at night so revealing the seats doesn't flash white.
export function tintEave(material: T.MeshStandardMaterial, night: number) {
  // Balance the cold skylight on exposed aluminium while keeping the soffit warm.
  material.color.setRGB(1 - .63 * night, 1 - .735 * night, 1 - .828 * night)
  material.roughness = .31 + .15 * night
  return material
}

// Keep the knife edge on the glass drum. It silhouettes both the open
// cutaway and the closed roof, so lifting the lid never moves the facade.
export function envelope(k: Kit, art: TheaterArt, pane: Surface, eaveMetal: Surface = k.surfaces.metal) {
  const s = k.surfaces
  const a = k.at(x, 0, z)
  const roof = a.at(0, crown, 0, 0, 1, slope)
  const lip = [
    [glass - .37, -.36], [glass + .13, -.36], [eave - .21, -.125], [eave, -.064],
    [eave, .032], [eave - .08, .058], [glass - .37, .336], [glass - .37, -.36],
  ]
  // Keep the planar soffit, bevel and top surface from sharing normals.
  // A blended highlight across the whole reveal makes it look tubular.
  const edge = new T.LatheGeometry(lip.map(([r, h]) => new T.Vector2(r, h)), pavilion.panels * 4).toNonIndexed()
  edge.computeVertexNormals()
  roof.shape(edge, new T.Matrix4(), 0x94a1ad, eaveMetal)
  band(roof, eave, .055, .016, .065, 0xdce0e2, s.paint)
  band(roof, glass + .084, .33, -.264, .14, 0x30363e, s.metal)
  band(roof, glass + .09, .085, -.354, .047, ivory, s.light, 1.36)
  const n = 80,
    width = 2 * glass * Math.tan(PI / n)
  for (let i = 0; i < n; i++) {
    const angle = ((i + 0.5) * TAU) / n
    const phi = Math.min(i + 0.5, n - i - 0.5)
    const h = canopyAt(glass * Math.cos(angle)) - 0.104
    const bay = a.at(0, 0, 0, angle).at(0, 0, glass)
    // The entrance opens onto a continuous level promenade.
    const start = phi > 2 ? 0 : 3.12
    bay.face(0, (h + start) / 2, 0, width + .008, h - start, pane, i % 5 < 3 ? 0xa0bfd2 : 0x7c9faf)
    if (!start) bay.box(0, .123, 0, width + .011, .225, .217, aluminium, s.metal)
    if (i % 2 === 1) bay.box(width / 2, (h + start) / 2, 0, .052, h - start, .097, 0x76838c, s.metal)
    if (phi >= 21) {
      // An absorptive felt backing, then full-height timber lamellae.
      // Leave a recess for the reception sign on the right.
      const recess = i >= 26 && i <= 29
      const sill = recess ? 4.495 : 0
      bay.box(0, h / 2, recess ? 0.143 : -0.178, width + 0.03, h, 0.296, 0x342a26, s.fabric)
      for (let j = 0; j < 7; j++) {
        const u = ((j - 3) * width) / 7
        bay.box(
          u,
          (h + sill) * 0.5,
          -0.386,
          0.126,
          h - sill,
          0.136,
          (j + i) % 3 === 0 ? 0xd1a377 : 0xae784e,
          s.wood,
        )
      }
      for (const y of [0.288, 4.93, h - 0.66]) {
        if (y < sill) continue
        bay.box(0, y, -0.485, width - 0.027, 0.133, 0.199, 0x694a39, s.wood)
        bay.box(0, y - 0.03, -0.593, width - 0.035, 0.048, 0.032, 0xffdfae, s.light, 1.436)
      }
    }
  }
  entry(a.at(0, 0, glass - 0.131), pane)
  for (const side of sides) exit(a.at(0, 0, 0, side * 1.833).at(0, 0, glass - 0.657, PI), art)
}

// The reverse side of the disc has recessed, concentric lighting tracks.
// It closes above the audience only when viewed from inside the pavilion.
export function soffit(k: Kit) {
  const s = k.surfaces
  const a = k.at(x, crown, z, 0, 1, slope)
  a.cyl(0, .129, 0, glass, .19, graphite, s.paint, 1, 128)
  const spacing = (glass - .37) / 5
  for (let i = 1; i <= 5; i++) {
    const r = i * spacing, count = pavilion.panels + (i - 5) * 8
    if (i === 1) a.cyl(0, -.074, 0, r - .12, .156, 0xe5e3df, s.paint, 1, 96)
    else band(a, r - .12, spacing - .24, -.074, .156, 0xe5e3df, s.paint)
    for (let j = 0; j < count; j++) {
      const spot = a.at(0, 0, 0, (TAU * j) / count).at(0, 0, r)
      spot.cyl(0, -.018, 0, .095, .088, graphite, s.paint, 1, 12)
      spot.cyl(0, -.07, 0, .068, .024, ivory, s.light, 1, 12, 1.67)
    }
  }
}
