import * as T from 'three'
import { Kit, PI, random, sides } from './kit'
import { halfX, halfZ, serviceEnd, rearOffset, workEnd, returnWall } from './layout'
import { print } from './props'
import { workspace, copierWall, openCeiling } from './workspace'
import { entrance, lobbyCeiling, lobbyEnd, brandWall, mossWall, waiting, waitingBack } from './entrance'
import { boardroom, boardWall, conferenceGlass, separatingWalls, smallRooms, roomCeilings } from './conference'
import {
  loungeCeiling,
  library,
  loungeScreen,
  nook,
  lockers,
  quietBack,
  quietDoor,
  quietDisplay,
  quietRoom,
} from './lounge'
import { pantry, counter, pantryArt, grille, wireLamp } from './pantry'
import { service, serviceCeiling, serviceWall, returnLockers, store, storeDoors } from './service'
import { Surfaces } from './surfaces'

const dark = 0x303337,
  white = 0xeeeae3
function foundation(k: Kit) {
  const s = k.surfaces
  const footprint = [
    [-halfX, -halfZ, halfX, 4.859],
    [-halfX, 4.859, -5.945, 5.596],
    [-5.945, 4.859, halfX, halfZ],
    [-5.945, halfZ, returnWall, serviceEnd],
    [returnWall, halfZ, halfX, workEnd],
  ]
  for (const [x, z, endX, endZ] of footprint) {
    const f = k.at((x + endX) / 2, 0, (z + endZ) / 2),
      w = endX - x,
      d = endZ - z
    f.box(0, -0.351, 0, w, 0.304, d, 0x444750, s.metal)
    f.box(0, -0.192, 0, w, 0.028, d, 0xbb9678, s.metal)
    f.box(0, -0.119, 0, w, 0.125, d, 0xa68f7a, s.wood)
    f.box(0, -0.052, 0, w, 0.08, d, 0x867e72)
  }
  function carpet(x: number, z: number, w: number, d: number) {
    const plane = new T.PlaneGeometry(w, d).rotateX(-PI / 2)
    const uv = plane.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (x + (uv.getX(i) - 0.5) * w) / 4.31, (-z + (uv.getY(i) - 0.5) * d) / 4.31)
    k.shape(plane, new T.Matrix4().makeTranslation(x, 0, z), 0xf5f4f2, s.carpet)
  }
  carpet(0, -5.965, 21.799, 5.268)
  carpet(4.93, -2.442, 11.939, 1.781)
  carpet(5.857, 2.619 + rearOffset / 2, 10.084, 8.343 + rearOffset)
  carpet(7.094, 7.687 + rearOffset, 7.61, 1.822)
  const r = random(473)
  function tiles(x1: number, z1: number, x2: number, z2: number, exterior = false) {
    const w = x2 - x1,
      d = z2 - z1,
      cols = Math.round(w / 0.88) || 1,
      rows = Math.round(d / 0.89) || 1
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = x1 + ((i + 0.5) * w) / cols,
          z = z1 + ((j + 0.5) * d) / rows
        k.box(
          x,
          -0.015,
          z,
          w / cols - 0.0027,
          0.03,
          d / rows - 0.0027,
          exterior ? 0xe4dfd8 : [0xefece6, 0xf5f4f1, 0xf9f7f6, 0xe8e5e0][Math.floor(r() * 4)],
          exterior ? s.lacquer : s.tile,
        )
      }
  }
  tiles(-10.899, -3.33, -1.04, -1.553)
  tiles(-10.899, -1.552, 0.815, 4.855)
  tiles(-10.899, 4.856, -5.945, 5.595, true)
  tiles(-5.944, 4.856, 0.815, 8.599)
  tiles(0.816, 6.791 + rearOffset, 3.289, 8.598 + rearOffset)
  tiles(-5.944, halfZ, returnWall, serviceEnd)
  tiles(returnWall, halfZ, 0.815, workEnd)
  function parquet(x1: number, z1: number, x2: number, z2: number) {
    const rows = Math.round((z2 - z1) / 0.172)
    for (let j = 0; j < rows; j++) {
      let x = x1
      for (; x < x2 - 0.008; ) {
        const w = Math.min(x2 - x, 1.373 + r() * 0.948 - (x === x1 ? r() * 0.986 : 0))
        k.box(
          x + w / 2,
          0.001,
          z1 + ((j + 0.5) * (z2 - z1)) / rows,
          w - 0.003,
          0.004,
          (z2 - z1) / rows - 0.002,
          [0xe5b779, 0xe7b57e, 0xeabe89, 0xe7ba83][Math.floor(r() * 4)],
          s.wood,
        )
        x += w
      }
    }
  }
  parquet(-5.313, -1.54, -1.114, 1.561)
  parquet(-5.895, 4.827, -0.822, 7.742)
  for (const x of [-10.813, 10.814]) k.box(x, 0.051, -1.867, 0.146, 0.099, 13.459, dark)
  k.box(0, 0.053, -8.517, 21.77, 0.106, 0.131, dark)
  k.box(5.035, 0.056, 8.516 + rearOffset, 11.648, 0.112, 0.126, 0x786f64)
  k.box(10.814, 0.053, 6.657 + rearOffset / 2, 0.146, 0.106, 3.68 + rearOffset, dark)
  k.box(-3.37, 0.056, 9.957, 5.106, 0.113, 0.137, dark)
  k.box(-5.883, 0.054, 7.409, 0.125, 0.108, 5.211, dark)
  k.box(0.816, 0.006, 2.624 + rearOffset / 2, 0.017, 0.009, 8.341 + rearOffset, 0xb6aba0, s.metal)
  k.box(-5.915, 0.006, -1.55, 9.8, 0.012, 0.012, 0xaea79e, s.metal)
}
function windows(k: Kit, w: number, count: number, shade: boolean) {
  const s = k.surfaces,
    step = w / count
  k.box(0, 0.207, 0, w, 0.411, 0.14, dark)
  k.box(0, 2.966, 0, w, 0.206, 0.165, white)
  k.box(0, 0.781, 0, w, 0.075, 0.112, 0x424347, s.metal)
  for (let i = 0; i <= count; i++) {
    const x = (i - count / 2) * step
    k.box(x, 1.518, 0, 0.084, 2.97, 0.142, 0x3c4042, s.metal)
    if (i === count) break
    const f = k.at(x + step * 0.5, 0, 0.013)
    f.face(0, 1.602, 0.052, step - 0.056, 2.42, s.glass, 0xb6cdde)
    f.at(-0.061, 1.55, 0.061, 0, 1, 0, -0.244).face(0, 0, 0, 0.139, 1.592, s.gleam)
    if (shade || i % 3 === 2) {
      const h = shade ? [1.269, 0.924, 1.712, 1.044][i % 4] : 0.414
      f.box(0, 2.884 - h * 0.5, 0.096, step - 0.058, h, 0.021, 0xe8e5dd)
      f.box(0, 2.884 - h, 0.098, step - 0.053, 0.033, 0.034, 0xb2b1ac, s.metal)
    }
  }
  for (const sign of sides) k.box(sign * w * 0.5, 1.54, 0, 0.157, 3.088, 0.18, white)
  k.box(0, 0.433, 0.034, w, 0.043, 0.226, 0x77797b, s.metal)
  k.box(0, 3.163, 0, w, 0.456, 0.171, white)
}
function corridorOutside(k: Kit) {
  const s = k.surfaces
  k.box(-8.43, -0.043, 7.907, 4.957, 0.08, 4.621, 0xd9d6ce, s.lacquer)
  k.box(-10.814, 1.481, 7.515, 0.143, 3.193, 5.477, white)
  k.box(-8.448, 1.516, 10.148, 4.969, 3.138, 0.106, white)
  for (let i = 0; i < 4; i++) k.box(-8.448, 0.001, 6.483 + i * 0.918, 4.917, 0.002, 0.009, 0x938979)
  for (let i = 0; i < 5; i++) k.box(-10.082 + 0.93 * i, 0.001, 7.913, 0.009, 0.002, 4.62, 0x938979)
}
type View = { yaw: number; x: number; z: number; height: number; pitch: number; meeting: boolean; eye?: boolean }
export async function buildOffice(surfaces = new Surfaces()) {
  if (!surfaces.brand.map) await surfaces.load()
  const scene = new T.Scene()
  const layer = (name: string, build: (k: Kit) => void) => {
    const group = Kit.build(name, surfaces, build)
    scene.add(group)
    return group
  }
  layer('实景楼面', foundation)
  layer('办公岛与文印区', workspace)
  layer('会议室、洽谈间与领导办公室', (k) => {
    boardroom(k)
    smallRooms(k)
  })
  layer('休闲区与茶水间', (k) => {
    waiting(k)
    nook(k)
    pantry(k)
    quietRoom(k)
  })
  layer('储物与后廊', (k) => {
    service(k)
    store(k)
  })
  const north = layer('大会议室投屏墙', boardWall)
  const rear = layer('会议室窗墙', (k) => {
    windows(k.at(-7.411, 0, -8.52), 6.706, 4, false)
    windows(k.at(0.369, 0, -8.52), 4.313, 3, false)
    windows(k.at(5.51, 0, -8.52), 5.821, 4, true)
  })
  const east = layer('工位窗墙', (k) => {
    windows(k.at(10.814, 0, rearOffset / 2, -PI / 2), 17.035 + rearOffset, 12, true)
    // White piers with black-and-white prints bookend the centre window.
    for (const z of [1.736, 6.244]) {
      const bay = k.at(10.723, 0, z, -PI / 2)
      bay.box(0, 1.544, 0, 1.16, 3.088, 0.231, white)
      bay.box(0, 0.065, 0.115, 1.16, 0.13, 0.032, 0x888984)
      print(bay.at(0, 1.783, 0.127, 0, 0.878), true)
    }
  })
  const glassFull = layer('黑框雾化玻璃', (k) => conferenceGlass(k, true))
  const glassCut = layer('玻璃门槛与百叶窗', (k) => conferenceGlass(k, false))
  const rooms = layer('北侧隔墙与办公室侧门', (k) => separatingWalls(k, true))
  const partitions = layer('北侧矮墙与办公室侧门', (k) => separatingWalls(k, false))
  const lamp = layer('编织网吊灯', wireLamp)
  const lower = layer('剖切墙脚', (k) => {
    const s = k.surfaces
    k.box(-3.392, 0.165, 4.809, 5.04, 0.33, 0.183, 0xb7a99c)
    k.box(-3.392, 0.336, 4.784, 5.043, 0.028, 0.182, 0x437d39)
    k.box(-3.392, 0.144, 4.699, 5.043, 0.287, 0.076, 0x5c993c)
    k.box(-3.367, 0.163, 7.732, 4.973, 0.326, 0.121, 0xb8aba2)
    k.box(-3.367, 0.341, 7.732, 4.973, 0.031, 0.13, 0xe1d5c7)
    for (const [x, z, w] of [
      [-0.827, 5.34, 1.059],
      [-0.827, 7.25, 0.992],
    ])
      k.box(x, 0.151, z, 0.124, 0.303, w, 0xdcd6cf)
    for (const j of sides) k.box(-8.395 + j * 1.547, 0.143, 4.804, 1.715, 0.281, 0.079, 0xb0c0bc, s.metal)
    k.box(-8.394, 0.019, 4.803, 4.884, 0.038, 0.105, dark, s.metal)
    k.box(-8.905, 0.169, 1.688, 3.825, 0.338, 0.152, 0x825842, s.wood)
    k.box(-0.92, 0.178, 0.041, 0.294, 0.35, 3.438, 0xd9b889, s.wood)
  })
  const tea = layer('茶水柜', counter)
  const logo = layer('易方达标志墙', brandWall)
  const art = layer('茶水间月面图', pantryArt)
  const end = layer('迎宾绿植台', lobbyEnd)
  const entry = layer('入口磨砂玻璃', entrance)
  // Keep the original cutaway order while the entrance faces away.
  const green = layer('苔藓墙', () => {})
  const alcove = layer('蓝色长凳木饰面', waitingBack)
  const collection = layer('阅读角书墙', library)
  const screen = layer('电视背景墙', loungeScreen)
  const storage = layer('双色编号柜', lockers)
  const quiet = layer('沙发与挂画', quietBack)
  const front = layer('会客室投屏', quietDisplay)
  const door = layer('会客室门', quietDoor)
  const side = layer('会客室侧墙', (k) => k.box(-5.881, 1.418, 6.26, 0.103, 2.838, 2.943, 0xc0b6af))
  const printer = layer('文印区壁柜', copierWall)
  const passage = layer('后廊柜体', serviceWall)
  const backLockers = layer('打印区编号柜', returnLockers)
  const utility = layer('储物间门', storeDoors)
  const outside = layer('外部连廊', corridorOutside)
  const ceiling = layer('顶棚、格栅与灯槽', (k) => {
    lobbyCeiling(k)
    grille(k)
    roomCeilings(k)
    loungeCeiling(k)
    openCeiling(k)
    serviceCeiling(k)
  })
  // Light enters the cutaway from above. Do not let the modelled ceiling
  // extinguish the skylight when moving to the eye-level walk-through.
  ceiling.traverse((o) => (o.castShadow = false))
  const layers = scene.children.slice()
  // During a desk flight the lens descends below ceiling height and the
  // cutaway closes. Don't paint the 25,500-tuft wall on that frame if
  // even its outer contour and lights are outside the lens.
  const mossBounds = new T.Box3(new T.Vector3(-6.2, -.1, 4.5), new T.Vector3(-.6, 3.2, 5))
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  function cutaway(view: View, deskCamera?: T.Camera) {
    const { x, z, yaw, meeting, eye = false, height } = view
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw),
      wide = height > 13
    lower.visible = !eye
    lamp.visible = eye || (!meeting && (wide || (x < -6.169 && z < 2.015)))
    const hall = wide || z < 1.6,
      frontRoom = z > 4.45 && !wide,
      entryView = z > 1.75 && x < -4.85 && !wide
    north.visible = eye || dx > -0.039
    rear.visible = eye || dz > -0.068
    east.visible = eye || dx < -0.055
    end.visible = tea.visible = eye || dx > -0.056
    printer.visible = passage.visible = eye || dz < -0.033
    backLockers.visible = eye || dx > 0.055
    glassFull.visible = eye || (!meeting && dz < -0.35 && (wide || z < -3.1))
    glassCut.visible = !glassFull.visible
    rooms.visible = eye || (!meeting && Math.abs(dx) < 0.23 && view.pitch > 0.85)
    partitions.visible = !rooms.visible
    logo.visible = eye || (!meeting && dz > -0.081 && (wide || z > 0.5))
    art.visible = eye || (!meeting && dz < -0.081 && hall)
    entry.visible = eye || dz < -0.31
    green.visible = eye || (dz < -0.09 && !frontRoom && !meeting)
    if (green.visible && !green.children.length && deskCamera) {
      projection.multiplyMatrices(deskCamera.projectionMatrix, deskCamera.matrixWorldInverse)
      green.visible = frustum.setFromProjectionMatrix(projection).intersectsBox(mossBounds)
    }
    if (green.visible && !green.children.length) green.add(Kit.build(green.name, surfaces, mossWall))
    alcove.visible = eye || (!meeting && dz > -0.058 && (wide || z > 1.29))
    collection.visible = eye || (!meeting && dz < -0.058 && hall)
    screen.visible = eye || (!meeting && dx < -0.046 && (wide || x < -1.05))
    storage.visible = eye || (!meeting && dx > 0.083 && (wide || x > -1.807))
    quiet.visible = eye || dz < -0.076
    front.visible = eye || (dz > 0.12 && !wide && z > 4.059)
    side.visible = eye || (dx > 0.066 && !entryView)
    door.visible = eye || dx < -0.081
    utility.visible = eye || !wide
    outside.visible = ceiling.visible = eye
    return layers.map((l) => Number(l.visible)).join('')
  }
  const steam: T.Vector3[] = scene.children.flatMap((g) => g.userData.steam)
  return { scene, north, cutaway, surfaces, steam }
}
