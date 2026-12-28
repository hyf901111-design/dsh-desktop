import { Kit, PI, sides } from './kit'
import type { HomeDesign } from './home-design'
import { barrelChair, cup, ink, plant, porcelain, slats, stack, tree } from './props'
import { bedroom, dining, kitchen, lamp, lounge, music, study, windows } from './hills-furniture'

const ivory = 0xf7ecda
const { sin, cos } = Math

function screen(k: Kit, d: HomeDesign, w: number, height = 2.942) {
  const s = k.surfaces
  k.box(0, height / 2, 0, w, height, 0.145, d.wall)
  k.box(0, height, 0, w + 0.036, 0.107, 0.203, d.wood, s.wood)
  k.box(0, 0.071, 0, w, 0.142, 0.183, d.trim, s.wood)
}
function halfWall(k: Kit, d: HomeDesign, w: number) {
  k.box(0, 0.462, 0, w, 0.917, 0.152, d.wall)
  k.box(0, 0.927, 0, w + 0.034, 0.089, 0.221, d.wood, k.surfaces.wood)
}
function balustrade(k: Kit, d: HomeDesign, w: number) {
  k.box(0, 0.972, 0, w, 0.092, 0.113, d.wood, k.surfaces.wood)
  for (let i = 0; i <= 6; i++) k.box(w * (i / 6 - 0.5), 0.482, 0, 0.062, 0.958, 0.069, d.trim)
}
function art(k: Kit, d: HomeDesign) {
  const s = k.surfaces
  k.box(0, 0.014, 0, 2.768, 0.029, 2.494, ivory, s.carpet)
  const easel = k.at(0, 0, -0.427, 0.179 * d.living)
  for (const side of sides) easel.rod([side * 0.575, 0, 0.237], [side * 0.169, 2.024, -0.146], 0.051, d.wood, s.wood)
  easel.rod([0, 0, -0.735], [0, 1.941, -0.123], 0.062, d.wood, s.wood)
  easel.box(0, 0.671, 0.155, 1.695, 0.127, 0.196, d.wood, s.wood)
  const canvas = easel.at(0, 0.72, 0.201, 0, 1, -0.141)
  canvas.box(0, 0.529, 0, 1.506, 1.076, 0.068, ivory)
  canvas.face(0, 0.529, 0.038, 1.437, 1.008, d.gallery % 2 ? s.landscape : s.print)
  const stool = k.at(-1.084, 0, 0.59)
  stool.cyl(0, 0.457, 0, 0.387, 0.127, d.accent, s.fabric, 1, 26)
  for (let i = 0; i < 3; i++) stool.at(0, 0, 0, (i * 2 * PI) / 3).cyl(0, 0.206, 0.238, 0.039, 0.414, d.trim, s.wood)
  const stand = k.at(1, 0, 0.213)
  stand.box(0, 0.336, 0, 0.63, 0.719, 0.874, d.cloth, s.wood)
  cup(stand.at(0.102, 0.699, 0.191))
  for (let i = 0; i < 5; i++)
    stand.rod(
      [0.103, 0.724, 0.19],
      [0.143 + 0.081 * sin(i * 2), 1.047 + 0.083 * cos(i), 0.19 + 0.077 * cos(2 * i)],
      0.018,
      d.wood,
    )
}
function breakfast(k: Kit, d: HomeDesign) {
  k.cyl(0, 0.022, 0, 1.23, 0.041, ivory, k.surfaces.carpet, 1, 38)
  k.cyl(0, 0.313, 0, 0.243, 0.62, d.trim, k.surfaces.wood, 0.713)
  k.cyl(0, 0.665, 0, 0.651, 0.089, d.wood, k.surfaces.wood, 1, 34)
  cup(k.at(0.312, 0.711, 0.147))
  stack(k.at(-0.211, 0.713, -0.138, 0, 1.14), 3)
  for (const side of sides) barrelChair(k.at(0.933 * side, 0.037, 0, -side * 1.45, 1.046), d.cloth)
}
function glazed(k: Kit, d: HomeDesign, w: number, h = 2.776) {
  const s = k.surfaces
  k.box(0, h / 2, 0, w, h, 0.047, 0x95b4b1, s.glass)
  for (let i = 0; i <= 4; i++) k.box(w * (i * 0.25 - 0.5), h / 2, 0, 0.063, h, 0.083, d.trim, s.metal)
  k.box(0, h, 0, w, 0.106, 0.143, d.trim)
  k.box(0, 0.098, 0, w, 0.188, 0.124, d.wood)
}
function courtyard(k: Kit, d: HomeDesign, w: number, depth: number, flanked: boolean) {
  const s = k.surfaces
  k.box(0, 0.024, depth * 0.5, w, 0.049, depth, 0xb09d7e, s.tile)
  const pond = k.at(0, 0.053, depth * 0.412)
  pond.cyl(0, 0.092, 0, Math.min(1.415, w * 0.455), 0.175, d.wood, s.stone, 1, 36)
  pond.cyl(0, 0.19, 0, Math.min(1.298, w * 0.426), 0.036, 0x4e9185, s.lacquer, 1, 40)
  tree(pond.at(0, 0.209, -0.131, 0, 0.824), d.seed, 0x8b7062)
  for (let i = 0; i < 11; i++) {
    const r = 0.785 + sin(i * 21) * 0.136
    pond.ellipsoid(
      r * sin(i * 2.4),
      0.257,
      r * cos(i * 2.4),
      0.158,
      0.113,
      0.138,
      i % 2 ? 0xa6907e : 0xe8dfce,
      s.stone,
      true,
    )
  }
  if (flanked) for (const side of sides) glazed(k.at((side * w) / 2, 0, depth / 2, PI / 2), d, depth)
  halfWall(k.at(0, 0, depth), d, w)
  for (const side of sides) plant(k.at(side * (w / 2 - 0.475), 0.987, depth, 0, 0.541), d.seed + side)
}
function galleryWindow(k: Kit, d: HomeDesign, w: number, night: boolean) {
  windows(k.at(0, 0, 0.082), d, w - 0.57, night)
  k.box(0, 0.342, 0.382, w - 0.2, 0.695, 0.721, d.trim, k.surfaces.wood)
  k.round(0, 0.751, 0.397, w - 0.245, 0.146, 0.767, 0.066, d.cloth, k.surfaces.fabric)
  for (const side of sides)
    k.at((w / 2 - 0.56) * side, 1.032, 0.286, 0.123, 1, -0.24, side * 0.124).round(
      0,
      0,
      0,
      0.603,
      0.592,
      0.246,
      0.102,
      side < 0 ? ivory : d.accent,
      k.surfaces.fabric,
    )
}

// The threshold remains clear in each floor plan. Room positions are expressed
// relative to their actual walls rather than a set of repeated room cells.
export function housePlan(k: Kit, d: HomeDesign, night: boolean) {
  const s = k.surfaces,
    w = d.width,
    z = d.depth,
    a = w / 2,
    b = z / 2,
    hand = d.living
  const { layout } = d
  const rear = (x: number) => k.at(x, 0, -b)
  const flank = (side: number, offset: number) => k.at(side * a, 0, offset, (-side * PI) / 2)
  const studyWall = d.libraryWall
  const desk = k.at(studyWall.x, 0, studyWall.z, studyWall.yaw)
  const west = -hand * (a - 2.35),
    east = -west
  const loungeCenter = b - 2.383
  const lowEntry = () => k.box(0, 0.024, b - 0.519, 1.819, 0.048, 0.746, d.cloth, s.carpet)
  lowEntry()
  switch (layout) {
    case 'garden': {
      // A U-shaped rear courtyard leads past two private wings into the hall.
      const length = 4.15,
        wing = 4.37
      const facing = d.form === 'patio' ? hand : -hand
      if (d.form === 'prairie') {
        const conservatory = rear(0)
        galleryWindow(conservatory, d, w - 2 * wing, night)
        breakfast(conservatory.at(0, 0, 2.468), d)
        for (const side of sides) {
          const edge = conservatory.at(side * (a - wing), 0, 2.07, PI / 2)
          screen(edge, d, 4.13)
          tree(conservatory.at(side * (a - wing - 0.36), 0, 3.736, 0, 0.591), d.seed + side)
        }
      } else courtyard(rear(0), d, w - 2 * wing, length, true)
      bedroom(rear(facing * (a - wing * 0.5)), { w: wing, d: length }, d, night)
      kitchen(rear(-facing * (a - wing * 0.5)), { w: wing, d: length }, d)
      for (const sign of sides) halfWall(k.at(sign * (a - 0.785), 0, length - b), d, 1.46)
      study(desk, { w: 4.32, d: 4.08 }, d)
      for (const sign of sides) halfWall(desk.at(1.482 * sign, 0, 4.211), d, 1.202)
      lounge(k.at(hand * (a - 2.813), 0, loungeCenter, (-hand * PI) / 2, 0.926), d)
      windows(flank(hand, loungeCenter).at(0, 0, 0.079), d, 3.27, night)
      return
    }
    case 'terrace': {
      // One corner of the main floor opens onto the pool terrace.
      const len = 4.511,
        x = hand * (a - 2.301)
      study(desk, { w: 4.611, d: 4.012 }, d)
      screen(k.at(-hand * (a - 4.671), 0, -b + 2.21, PI / 2), d, 4.434)
      bedroom(rear(x), { w: 4.573, d: len }, d, night)
      screen(k.at(hand * (a - 4.613), 0, -b + 1.932, PI / 2), d, 3.899)
      kitchen(rear(0), { w: w - 9.282, d: 3.764 }, d)
      const deck = k.at(x, 0, b - 2.06)
      for (let i = -7; i <= 7; i++) deck.box(i * 0.301, 0.032, 0, 0.29, 0.088, 4.125, d.wood, s.wood)
      const fence = deck.at(-hand * 2.248, 0, 0.591, PI / 2)
      glazed(fence, d, 2.919, 2.312)
      balustrade(deck.at(0, 0.076, 2.01), d, 4.384)
      plant(deck.at(-hand * 1.752, 0.093, -1.452, 0, 1.16), d.seed)
      if (d.form === 'cantilever') dining(deck.at(0, 0.077, 0.17, -0.222, 0.873), d)
      else {
        art(deck.at(0, 0.076, -0.075, 0.266), d)
        tree(deck.at(hand * 1.633, 0.074, 1.299, 0, 0.71), d.seed)
      }
      for (const sign of sides) {
        deck.cyl(2.023 * sign, 0.759, 1.833, 0.056, 1.531, d.trim, s.metal)
        deck.ellipsoid(2.023 * sign, 1.532, 1.833, 0.137, 0.137, 0.137, ivory, s.light, true)
      }
      lounge(k.at(-hand * (a - 2.911), 0, b - 2.212, d.form === 'cantilever' ? hand * PI : 0, 0.941), d)
      windows(flank(-hand, b - 2.281).at(0, 0, 0.086), d, 3.463, night)
      return
    }
    case 'pavilion': {
      // Two gabled volumes either side of an open atrium and glazed bridge.
      const width = w - 9.4,
        center = -b + 1.83
      if (d.form === 'tudor') {
        windows(rear(0).at(0, 0, 0.088), d, width - 0.7, night)
        music(rear(0).at(0, 0, 0.652, 0, 1.25), d)
        lamp(rear(0).at(hand * (width * 0.5 - 0.316), 0, 2.549), 1.617)
      } else courtyard(rear(0), d, width, 3.68, false)
      for (const sign of sides) {
        screen(k.at((sign * width) / 2, 0, center, PI / 2), d, 3.717)
        screen(k.at((sign * width) / 2, 0, b - 1.83, PI / 2), d, 3.524, 1.061)
        for (let i = 0; i < 4; i++)
          k.box((sign * width) / 2, 1.69, b - 0.197 - i * 0.369, 0.104, 1.315, 0.092, d.wood, s.wood)
      }
      k.box(0, 0.022, 1.601, width, 0.041, b + 1.52, 0xe5d7c0, s.tile)
      k.box(0, 0.055, 1.039, 1.788, 0.059, b + 0.464, d.accent, s.carpet)
      study(desk, { w: 4.628, d: 3.667 }, d)
      if (d.form === 'tudor') kitchen(rear(east), { w: 4.628, d: 3.774 }, d)
      else bedroom(rear(east), { w: 4.62, d: 3.721 }, d, night)
      halfWall(k.at(west - hand * 1.183, 0, -b + 4.11), d, 2.312)
      halfWall(k.at(east + hand * 1.183, 0, -b + 4.078), d, 2.312)
      if (d.form === 'tudor') bedroom(flank(hand, loungeCenter), { w: 4.395, d: 3.76 }, d, night)
      else kitchen(flank(hand, loungeCenter), { w: 4.39, d: 3.667 }, d)
      lounge(k.at(west, 0, b - 2.32, hand * PI * 0.5, 0.83), d)
      windows(flank(-hand, b - 2.427).at(0, 0, 0.085), d, 3.197, night)

      return
    }

    case 'gallery': {
      // Corner studio and raised lounge. A sleeping alcove faces across
      // the front, with the cooking island on the far side of the gallery.
      study(desk, { w: 4.683, d: 3.895 }, d)
      screen(k.at(-hand * (a - 4.695), 0, -b + 2.294, PI / 2), d, 4.604)
      slats(k.at(-hand * (a - 4.684), 1.159, -b + 3.953, PI / 2), 1.198, 2.299, 0.124, d.wood)
      const loungeFloor = k.at(hand * 3.43, 0, -b + 2.338)
      loungeFloor.box(0, 0.182, 0, 5.364, 0.349, 4.515, d.wood, s.wood)
      for (let i = 0; i < 2; i++)
        loungeFloor.box(0, 0.081 + i * 0.081, 2.731 - i * 0.286, 3.813, 0.157 + i * 0.157, 0.286, d.wood, s.wood)
      if (d.form === 'craftsman') {
        dining(loungeFloor.at(0, 0.36, 0, 0, 1.035), d)
        balustrade(loungeFloor.at(-hand * 2.619, 0.361, -0.441, PI / 2), d, 3.567)
      } else lounge(loungeFloor.at(0, 0.36, 0, -hand * 0.116, 0.953), d)
      windows(rear(hand * 3.229).at(0, 0, 0.099), d, 4.281, night)
      tree(rear(hand * 0.021).at(0, 0.01, 0.997, 0, 0.858), d.seed)
      bedroom(flank(-hand, loungeCenter), { w: 4.452, d: 4.421 }, d, night)
      halfWall(k.at(-hand * (a - 2.014), 0, b - 4.581), d, 4.143)
      if (d.form === 'craftsman') lounge(k.at(east, 0, b - 2.179, -hand * PI * 0.5, 0.792), d)
      else kitchen(flank(hand, b - 2.049), { w: 3.908, d: 3.608 }, d)
      return
    }
    case 'loft': {
      // A freestanding staircase and a sleeping mezzanine leave the long
      // studio wall open to the daylight, facing the reading table.
      const level = d.form === 'sawtooth' ? 0.902 : 0.494
      study(desk, { w: 4.868, d: 4.797 }, d)
      const mezz = rear(hand * (a - 2.664))
      mezz.box(0, level / 2, 2.071, 5.29, level, 4.142, d.trim, s.wood)
      bedroom(mezz.at(0, level, 0), { w: 5.092, d: 3.953 }, d, night)
      screen(mezz.at(-hand * 2.613, 0, 1.893, PI / 2), d, 3.842, 2.147)
      balustrade(mezz.at(hand * 0.818, level, 4.102), d, 3.625)
      for (let i = 0; i < 5; i++) {
        const h = ((5 - i) * level) / 5
        const step = mezz.at(-hand * 1.814, 0, 4.142 + i * 0.242)
        step.box(0, h / 2, 0.121, 1.576, h, 0.236, d.wood, s.wood)
        step.box(0, h, 0.128, 1.603, 0.033, 0.242, 0xe1ba87, s.wood)
      }
      const studio = flank(-hand, b - 2.156)
      windows(studio.at(0, 0, 0.079), d, 3.456, night)
      if (d.form === 'sawtooth') art(k.at(west, 0.013, b - 2.102), d)
      else breakfast(k.at(west, 0, b - 2.161), d)
      lounge(k.at(east, 0, b - 1.997, (-hand * PI) / 2, 0.792), d)
      if (d.form === 'sawtooth') music(rear(-hand * 0.192).at(0, 0, 0.419, 0, 0.871), d)
      else {
        tree(rear(-hand * 0.151).at(0, 0, 0.892), d.seed)
        lamp(rear(-hand * 0.271).at(0, 0, 2.283), 1.621)
        for (const x of sides) mezz.box(x * 2.137, 1.498, 3.894, 0.071, 2.899, 0.071, d.wood, s.wood)
        mezz.box(0, 2.954, 3.894, 4.348, 0.079, 0.109, d.wood, s.wood)
        for (let i = 0; i < 7; i++)
          mezz.box(hand * (2.043 - i * 0.083), 1.754, 3.894 + (i % 2) * 0.077, 0.089, 2.277, 0.093, ivory, s.fabric)
      }
      halfWall(k.at(-hand * (a - 1.507), 0, 0.435), d, 2.927)
      lamp(flank(hand, b - 1.242).at(0, 0, 0.589), 1.707)
      return
    }
    case 'salon': {
      // A double colonnade frames a central library. The dining salon and
      // bedroom have separate thresholds, not a corridor of identical doors.
      study(desk, { w: 4.298, d: 4.074 }, d)
      const width = a - 2.171
      for (const i of sides) {
        const col = k.at(i * 2.189, 0, -b)
        screen(col.at(0, 0, 1.653, PI / 2), d, 3.312)
        for (const dist of [3.432, 5.446]) {
          const p = col.at(0, 0, dist)
          p.cyl(0, 1.468, 0, 0.132, 2.968, ivory, s.stone, 1.076, 20)
          for (const y of [0.145, 2.812]) p.box(0, y, 0, 0.456, 0.271, 0.456, ivory, s.stone)
          for (const y of [0.295, 2.662]) p.cyl(0, y, 0, 0.223, 0.084, d.wood, s.wood, 1, 18)
        }
      }
      const sidex = hand * (a - width / 2)
      bedroom(rear(sidex), { w: width, d: 4.108 }, d, night)
      halfWall(k.at(sidex + hand * 0.801, 0, 4.231 - b), d, width - 1.585)
      if (d.form === 'roofGarden') {
        windows(rear(-sidex).at(0, 0, 0.093), d, width - 0.74, night)
        art(rear(-sidex).at(0, 0, 1.955), d)
      } else kitchen(rear(-sidex), { w: width, d: 3.863 }, d)
      const left = flank(-hand, b - 2.174)
      galleryWindow(left, d, 3.639, night)
      if (d.form === 'roofGarden') {
        breakfast(k.at(-hand * 3.71, 0, b - 2.249, PI / 2), d)
        halfWall(k.at(-hand * 4.173, 0, 0.323), d, 3.351)
        plant(k.at(-hand * 3.831, 0.979, 0.323, 0, 0.709), d.seed)
      } else dining(k.at(-hand * 3.424, 0, b - 2.123, PI / 4, 0.811), d)
      lounge(k.at(hand * 4.018, 0, b - 2.122, (-hand * PI) / 2, 0.791), d)
      k.box(0, 0.028, 0.766, 2.884, 0.054, b + 2.637, d.cloth, s.carpet)
      for (const i of sides) k.box(i * 1.286, 0.059, 0.766, 0.045, 0.012, b + 2.453, ivory)
      return
    }
    case 'bay': {
      // Rounded glass bay floating beyond the edge of the main slab.
      const x = hand * (a - 2.544)
      const bay = k.at(x, 0, b - 1.252)
      bay.cyl(0, -0.032, 0, 2.474, 0.198, d.wood, s.wood, 1, 48)
      bay.cyl(0, 0.081, 0, 2.386, 0.029, 0xf6ead5, s.stone, 1, 48)
      bay.cyl(0, 0.107, 0, 1.833, 0.044, d.cloth, s.fabric, 1, 48)
      for (let i = -5; i <= 5; i++) {
        const side = bay.at(0, 0, 0, (i * PI) / 15)
        side.box(0, 0.426, 2.341, 0.491, 0.697, 0.105, d.wall)
        side.box(0, 0.796, 2.341, 0.518, 0.086, 0.163, d.trim, s.wood)
        side.round(0, 0.354, 1.917, 0.429, 0.522, 0.724, 0.062, d.accent, s.fabric)
        side.round(0, 0.686, 2.182, 0.486, 0.388, 0.287, 0.076, d.accent, s.fabric)
        if (i % 4 === 0)
          side.at(0, 0.785, 1.947, 0, 1, 0.16, 0.158).round(0, 0, 0, 0.398, 0.359, 0.193, 0.052, ivory, s.fabric)
      }
      bay.cyl(0, 0.382, 0, 0.369, 0.546, d.wood, s.wood, 0.837)
      bay.cyl(0, 0.694, 0, 0.785, 0.085, ivory, s.stone, 1, 36)
      plant(bay.at(0, 0.746, 0, 0, 0.479), d.seed)
      cup(bay.at(0.454, 0.742, 0))
      barrelChair(bay.at(-1.118, 0.129, -0.835, 0.299, 1.269), ivory)
      barrelChair(bay.at(1.118, 0.129, -0.835, -0.299, 1.269), ivory)
      study(desk, { w: 4.51, d: 4.289 }, d)
      halfWall(k.at(-hand * (a - 1.436), 0, b - 4.641), d, 2.861)
      const width = w - 8.491
      bedroom(rear(hand * (a - 2.104)), { w: 4.208, d: 3.728 }, d, night)
      kitchen(rear(-hand * (a - 2.141)), { w: 4.282, d: 3.96 }, d)
      for (const i of sides) screen(k.at((i * width) / 2, 0, -b + 1.811, PI / 2), d, 3.644)
      galleryWindow(rear(0), d, width - 0.171, night)
      if (d.form === 'streamline') art(rear(0).at(0, 0, 2.789, 0, 0.871), d)
      else dining(rear(0).at(0, 0, 2.793, 0, 0.784), d)
      return
    }
  }
}

// Cut back an outer wall only where the garden, atrium or terrace continues
// past it. This makes the silhouette of each plan visible in the wide shot.
export function perimeter(k: Kit, d: HomeDesign) {
  const a = d.width / 2,
    b = d.depth / 2
  const hand = d.living
  const wing = d.layout === 'garden' ? 4.37 : d.layout === 'pavilion' ? 4.7 : 0
  if (wing) {
    for (const sign of sides) screen(k.at(sign * (a - wing / 2), 0, -b), d, wing + 0.13, 3.16)
    halfWall(k.at(0, 0, -b), d, d.width - 2 * wing)
  } else screen(k.at(0, 0, -b), d, d.width + 0.159, 3.16)
  for (const sign of sides) {
    const open = sign === hand && d.layout === 'terrace'
    const bay = sign === hand && d.layout === 'bay'
    const length = d.depth - (open ? 4.162 : 0)
    screen(k.at(sign * a, 0, (length - d.depth) * 0.5, PI / 2), d, length, 3.16)
    if (open) balustrade(k.at(sign * a, 0, b - 2.089, PI / 2), d, 4.154)
    if (!open && !bay) halfWall(k.at(sign * (a / 2 + 0.561), 0, b), d, a - 1.087)
  }
}

// Even the smallest home has the full-height library. Its anchor is the
// same one used by the close-up camera and the interactive book covers.
export function cottagePlan(k: Kit, d: HomeDesign, night: boolean) {
  const a = d.width / 2,
    b = d.depth / 2,
    hand = d.living
  const { x, z, yaw } = d.libraryWall
  study(k.at(x, 0, z, yaw), { w: 4.08, d: d.level === 1 ? 3.374 : 3.688 }, d)
  if (d.level === 1) {
    const dividing = -hand * (a - 4.101)
    const bay = k.at(hand * 2.049, 0, -b)
    if (d.sideStudy) {
      const rear = k.at(-hand * (a - 1.97), 0, -b)
      windows(rear.at(0, 0, 0.087), d, 2.644, night)
      music(rear.at(0, 0, 0.36), d)
      lamp(rear.at(hand * 1.408, 0, 0.553), 1.802)
      slats(k.at(-hand * (a - 1.063), 0, 1.859 - b), 1.965, 1.884, 0.161, d.wood)
      halfWall(k.at(dividing, 0, 1.235 - b, PI / 2), d, 2.465)
      bedroom(bay.at(0, 0, 0, 0, 0.929), { w: 4.061, d: 3.545 }, d, night)
      windows(k.at(hand * a, 0, b - 1.519, (-hand * PI) / 2), d, 1.966, night)
      breakfast(k.at(hand * 2.171, 0, b - 1.461, 0.193 * hand, 0.881), d)
      return
    }
    // Offset the partition towards the foot of the bed for the open plan.
    if (d.layout === 'atelier') glazed(k.at(dividing, 0, 1.381 - b, PI / 2), d, 2.674, 2.336)
    else if (d.layout === 'alcove') {
      screen(k.at(dividing, 0, 1.49 - b, PI / 2), d, 2.911, 2.43)
      halfWall(k.at(hand * (a - 0.976), 0, 0.366), d, 1.961)
    } else {
      const partition = k.at(dividing, 0, 1.169 - b, PI / 2)
      halfWall(partition, d, 2.307)
    }
    if (d.layout === 'alcove')
      bedroom(k.at(hand * a, 0, 1.804 - b, (-hand * PI) / 2, 0.859), { w: 3.914, d: 3.831 }, d, night)
    else bedroom(bay.at(0, 0, 0, 0, 0.935), { w: (d.width - 4.142) / 0.935, d: 3.565 }, d, night)
    const near = k.at(-hand * (a - 1.722), 0, b - 1.362)
    const far = k.at(hand * (a - 1.68), 0, b - 1.414)
    const view = (s: number) => k.at(s * a, 0, b - 1.587, (-s * PI) / 2)
    if (d.layout === 'studio') {
      windows(view(-hand), d, 1.836, night)
      breakfast(near.at(0, 0, 0, 0.213 * hand, 0.887), d)
      kitchen(view(hand), { w: 2.772, d: 1.512 }, d)
      plant(far.at(-0.594 * hand, 0, 0.696, 0, 0.912), d.seed)
    } else if (d.layout === 'alcove') {
      kitchen(view(-hand), { w: 2.846, d: 1.47 }, d)
      windows(view(hand), d, 1.875, night)
      lounge(far.at(0, 0, 0.118, 0, 0.635), d)
    } else {
      windows(view(-hand), d, 1.859, night)
      lounge(near.at(0, 0, -0.084, 0, 0.659), d)
      art(far.at(0, 0, 0.066, -0.277 * hand, 0.82), d)
      plant(view(hand).at(-hand * 0.915, 0, 0.455), d.seed)
    }
    return
  }

  // Each extension makes room for an independent living area. The sunroom
  // has its library on the side return instead of along the rear wall.
  const middle = -hand * (a - 4.726)
  const rear = k.at(2.37 * hand, 0, -b)
  const face = k.at(hand * a, 0, b - 2.112, (-hand * PI) / 2)
  const left = k.at(-hand * (a - 2.25), 0, b - 2.017)
  const right = k.at(hand * (a - 2.144), 0, b - 2.017)
  const side = k.at(-hand * a, 0, b - 1.937, (hand * PI) / 2)
  const divide = k.at(middle, 0, -b + 1.84, PI / 2)
  if (d.sideStudy) {
    kitchen(k.at(-hand * (a - 2.363), 0, -b), { w: 4.51, d: 3.54 }, d)
    glazed(divide, d, 3.694)
    halfWall(k.at(-hand * (a - 0.829), 0, -b + 3.527), d, 1.647)
    bedroom(rear, { w: d.width - 4.846, d: 3.771 }, d, night)
    screen(k.at(hand * (a - 1.176), 0, -b + 3.791), d, 2.347, 1.713)
    lounge(right.at(0, 0, 0.044, -hand * 0.081, 0.884), d)
    windows(face, d, 2.844, night)
  } else if (d.layout === 'dining') {
    screen(divide, d, 3.756, 2.572)
    halfWall(k.at(middle - hand * 1.912, 0, -b + 3.692), d, 1.441)
    kitchen(rear, { w: d.width - 4.827, d: 3.831 }, d)
    windows(side, d, 2.294, night)
    windows(face, d, 2.514, night)
    lounge(left.at(0, 0, -0.076, 0, 0.887), d)
    dining(right.at(0.093 * hand, 0, 0.039, 0.271 * hand, 0.877), d)
  } else if (d.layout === 'courtyard') {
    glazed(divide, d, 3.784)
    bedroom(rear, { w: d.width - 4.834, d: 3.751 }, d, night)
    courtyard(left.at(0, 0, -1.905), d, 3.96, 3.793, false)
    windows(side, d, 2.372, night)
    breakfast(right.at(-0.664 * hand, 0, 0, (hand * PI) / 2, 0.998), d)
    kitchen(face, { w: 3.677, d: 1.45 }, d)
  } else {
    screen(divide, d, 3.677, 2.486)
    bedroom(rear, { w: d.width - 4.845, d: 3.742 }, d, night)
    halfWall(k.at(hand * (a - 1.446), 0, -b + 3.735), d, 2.89)
    windows(face, d, 2.421, night)
    lounge(right.at(0, 0, 0, 0, 0.891), d)
    if (d.gallery % 2) {
      kitchen(side, { w: 3.466, d: 1.327 }, d)
      breakfast(left.at(0.262 * hand, 0, 0, (hand * PI) / 2, 0.781), d)
    } else {
      windows(side, d, 2.071, night)
      music(left.at(0, 0, -1.547, 0, 1.209), d)
      tree(left.at(1.482 * hand, 0, 0.719, 0, 0.767), d.seed)
    }
  }
}
