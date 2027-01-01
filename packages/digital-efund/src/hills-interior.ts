import { customRooms, placement } from './hills-placement'
import type { FloorPlan, Award } from '../../../src/shared/town-floor'
import * as T from 'three'
import type { Parcel } from './hills-park'
import { disposeScene } from './hills-kit'
import { houseScale, interiorDesign, type HomeDesign } from './home-design'
import { Kit, PI, sides, random } from './kit'
import { barrelChair, ink, plant, slats, stack, tree } from './props'
import { perimeter, housePlan, cottagePlan } from './hills-layouts'
import { wallShelf } from './library-shelf'
import { shelfInset, shelfMiddle } from './hills-bookcase'
import { bedroom, dining, kitchen, lamp, lounge, music, study, windows } from './hills-furniture'
import type { Surfaces } from './surfaces'
import { HomeStudio } from './hills-studio'
import { townFigure } from './hills-people'
import type { TownAvatar } from './resident'

const { sin, cos } = Math
const linen = 0xfff3d8,
  brass = 0xcca162
function livingSpace(k: Kit, d: HomeDesign, night: boolean) {
  const s = k.surfaces
  const facing = d.living
  const center = d.depth / 2 - (d.level === 1 ? 1.315 : d.level === 2 ? 1.875 : 2.478)
  // Reserve the central aisle and threshold for the resident. Both wings can
  // accommodate a dining room or music room without touching the study door.
  lounge(k.at(facing * d.width * 0.261, 0, center, facing * (d.gallery === 3 ? -PI / 2 : 0), 0.942), d)
  if (d.sideStudy) {
    const wall = d.libraryWall
    const side = k.at(wall.x, 0, wall.z, wall.yaw)
    study(side, { ...d.study, d: 4.13 }, d)
    side.box(0, 0.007, 2.1, 4.21, 0.018, 4.17, d.seed % 2 ? 0x956847 : 0xdfbf9e, s.wood)
    for (const i of sides) {
      side.box(i * 1.54, 0.52, 4.148, 1.139, 1.023, 0.156, d.wall)
      side.box(i * 1.54, 1.069, 4.148, 1.168, 0.104, 0.214, d.wood, s.wood)
    }
    for (let i = -3; i <= 3; i++) {
      side.box(1.54 + i * 0.136, 1.756, 4.148, 0.081, 1.42, 0.11, d.wood, s.wood)
    }
    const wallSeat = k.at(facing * (d.width / 2 - 0.123), 0, center, (-facing * PI) / 2)
    windows(wallSeat, d, 3.163, night)
    plant(wallSeat.at(facing * 1.754, 0, 0.551), d.seed)
    return
  }
  const wing = k.at(-facing * d.width * 0.251, 0, center)
  const edge = k.at(-facing * (d.width / 2 - 0.119), 0, center, (facing * PI) / 2)
  if (d.gallery === 1) {
    music(edge.at(0, 0, 0.424, 0, 1.41), d)
    wing.cyl(0, 0.024, 0, 1.53, 0.044, d.accent, s.carpet, 1, 46)
    barrelChair(wing.at(facing * 0.526, 0.043, 0.466, -facing * 1.84, 1.47), linen)
    lamp(wing.at(-facing * 0.08, 0.04, 1.496), 1.831)
    stack(wing.at(-facing * 0.076, 0.08, -0.686, 0, 1.56), 5)
  } else dining(wing, d)
  for (const side of sides) {
    const wall = k.at(side * (d.width / 2 - 0.113), 0, center, (-side * PI) / 2)
    if (side === facing) {
      windows(wall, d, 3.293, night)
      plant(wall.at(facing * 1.755, 0, 0.53), d.seed)
    } else {
      slats(wall.at(0, 1.476, 0), 3.852, 2.984, 0.116, d.wood)
      wall.box(0, 2.052, 0.094, 1.817, 1.062, 0.126, ink)
      wall.box(0, 2.052, 0.162, 1.742, 0.994, 0.024, linen)
      wall.face(0, 2.056, 0.177, 1.559, 0.828, d.gallery === 0 ? s.print : d.gallery === 1 ? s.moon : s.landscape)
      if (d.gallery !== 1) {
        wall.box(0, 0.497, 0.332, 3.61, 0.75, 0.608, d.wood, s.wood)
        wall.box(0, 0.879, 0.339, 3.706, 0.079, 0.656, linen, s.stone)
        for (let i = -2; i <= 2; i++) {
          wall.box(i * 0.711, 0.5, 0.645, 0.678, 0.66, 0.035, d.cloth, s.wood)
          wall.box(i * 0.711, 0.648, 0.668, 0.206, 0.023, 0.021, brass, s.metal)
        }
        stack(wall.at(-1.3, 0.929, 0.344), 5)
        plant(wall.at(1.28, 0.927, 0.38, 0, 0.62), d.seed)
      }
    }
  }
  tree(k.at(-facing * (d.width / 2 - 0.824), 0, d.depth / 2 - 0.659, 0, 0.811), d.seed)
  k.shadow(0, 0.031, center, 1.32, 1.115)
  k.box(0, 0.036, d.depth / 2 - 0.469, 1.872, 0.049, 0.816, d.cloth, s.carpet)
}

export function roomStructure(
  d: HomeDesign,
  s: Surfaces,
  night: boolean,
  floor?: FloorPlan,
  awards?: Award[],
  editing = false,
) {
  return Kit.build('residence', s, (k) => {
    const w = d.width,
      depth = d.depth
    const r = random(d.seed)
    k.box(0, -0.077, 0, w + 0.144, 0.139, depth + 0.129, d.trim, s.wood)
    for (let i = 0; i < 28; i++) {
      const board = k.at(0, 0, depth * ((i + 0.5) / 28 - 0.5))
      board.box(
        0,
        -0.061,
        0,
        w,
        0.122,
        depth / 28 - 0.008,
        d.look.room ? d.wood : d.seed % 3 ? 0xd2a576 : 0xad815d,
        s.wood,
        0.91 + 0.147 * r(),
      )
    }
    if (!editing) perimeter(k, d)
    if (floor) return customRooms(k, d, floor, awards, night, editing)
    if (d.level < 3) return cottagePlan(k, d, night)
    if (d.layout !== 'classic') return housePlan(k, d, night)
    for (const [i, room] of d.rooms.entries()) {
      const part = k.at(room.x, 0, -depth / 2)
      if (i > 0) {
        const length = Math.max(room.d, d.rooms[i - 1]!.d)
        part.box(-room.w / 2, 1.517, length / 2, 0.142, 3.034, length, d.wall)
        part.box(-room.w / 2, 3.045, length / 2, 0.196, 0.12, length + 0.033, d.wood, s.wood)
      }
      if (room.kind === 'bed') bedroom(part, room, d, night)
      if (room.kind === 'kitchen') kitchen(part, room, d)
      if (room.kind === 'study') {
        if (d.sideStudy) {
          windows(part.at(0, 0, 0.088), d, 2.812, night)
          if (d.gallery === 1) {
            music(part.at(-0.387, 0, 0.692, 0.133, 1.235), d)
            lamp(part.at(1.297, 0, 0.625), 1.823)
            plant(part.at(1.329, 0, room.d - 0.644), d.seed)
          } else dining(part.at(0, 0, room.d * 0.53, 0, 0.782), d)
        } else study(part, room, d)
      }
      if (room.kind === 'kitchen' && d.style % 2 === 0) continue
      if (room.kind === 'study' && d.sideStudy) continue
      for (const side of sides) {
        part.box(side * (room.w / 4 + 0.362), 0.42, room.d, room.w / 2 - 0.725, 0.84, 0.127, d.wall)
        part.box(side * (room.w / 4 + 0.362), 0.861, room.d, room.w / 2 - 0.67, 0.085, 0.179, d.wood, s.wood)
      }
    }
    livingSpace(k, d, night)
  })
}

export function interior(parcel: Parcel, s: Surfaces, night: boolean, viewer?: TownAvatar) {
  const { home, plot, center } = parcel
  const d = interiorDesign(parcel.design, !!home.interior)
  const structure = roomStructure(d, s, night, home.interior, home.awards)
  const visiting = viewer && !home.mine && viewer.id !== home.id
  // Default layouts leave a wide foyer. A furnished plan only guarantees
  // the two central columns in its last four rows, so stand in tandem there.
  const aisle = !!home.interior
  const entry = d.depth / 2 - (d.level === 1 ? 1.315 : d.level === 2 ? 1.875 : 2.478)
  const side = d.living * (aisle ? 0.068 : 0.505)
  const host = townFigure(home.mine && viewer?.id === home.id ? viewer : home,
    visiting ? side : 0, aisle ? d.depth * (visiting ? 0.239 : 0.302) : entry - (visiting ? 0.26 : 0),
    -d.living * (visiting ? 0.58 : 0.142))
  const guest = visiting ? townFigure(viewer, -side, aisle ? d.depth * 0.435 : entry + 0.516, d.living * 0.878) : undefined
  structure.add(host.mesh)
  if (guest) structure.add(guest.mesh)
  structure.position.copy(center)
  structure.rotation.y = plot.yaw
  structure.scale.setScalar(houseScale)
  const wall = d.libraryWall
  const offset = shelfInset + wallShelf.face
  const focus = structure.localToWorld(
    new T.Vector3(wall.x + sin(wall.yaw) * offset, shelfMiddle, wall.z + cos(wall.yaw) * offset),
  )
  const shelfYaw = plot.yaw + wall.yaw
  const cabinet = home.interior?.pieces.find((p) => p.kind === 'cabinet')
  const bay = cabinet && placement(cabinet, d)
  const showcase = bay && structure.localToWorld(new T.Vector3(bay.x, 2.653 * bay.scale, bay.z))
  const studio = new HomeStudio(structure, d, s, night, home.mine)
  const animateOwner = (t: number) => {
    host.update(t)
    guest?.update(t)
    studio.room.update(t)
  }
  return {
    structure,
    studio,
    focus,
    shelfYaw,
    showcase,
    design: d,
    self: home.mine ? host : guest,
    peer: home.mine ? undefined : host,
    animateOwner,
    dispose() {
      studio.room.dispose()
      guest?.dispose()
      host.dispose()
      disposeScene(structure)
    },
  }
}
