import * as T from 'three'
import { Kit, PI, random, sides } from './kit'
import { halfX, halfZ, workEnd } from './layout'
import { tree } from './props'
import type { Surfaces } from './surfaces'
import { arches, black, maple, red, steel, walnut, yellow, RestaurantArt } from './restaurant-art'
import { burger } from './restaurant-food'
import { booths, restaurantPlan } from './restaurant-plan'
import { communityTable, dining, tableHeight, plateDistance } from './restaurant-dining'
import { kitchen, gantry, ordering } from './restaurant-kitchen'
import { avenue, glazing, stoop, streetFront } from './restaurant-street'

type View = { yaw: number; x: number; z: number; height: number; pitch: number; meeting: boolean; eye?: boolean }
const centre = (workEnd - halfZ) / 2

function floor(k: Kit) {
  const s = k.surfaces,
    rnd = random(8983)
  const h = halfZ + workEnd,
    w = halfX * 2
  k.box(0, -0.367, centre, w, 0.308, h, 0x413a38, s.metal)
  k.box(0, -0.204, centre, w, 0.031, h, 0xc19869, s.metal)
  k.box(0, -0.114, centre, w, 0.154, h, 0x806854, s.wood)
  k.box(0, -0.038, centre, w, 0.023, h, 0x857770)
  function pave(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    palette: number[],
    size: number,
    length: number,
    surface: T.Material,
  ) {
    const cols = Math.ceil((x2 - x1) / size)
    const rows = Math.ceil((z2 - z1) / length)
    const width = (x2 - x1) / cols,
      depth = (z2 - z1) / rows
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const color = palette[Math.floor(rnd() * palette.length)]
        k.box(
          x1 + width * (i + 0.5),
          -0.018,
          z1 + depth * (j + 0.5),
          width - 0.006,
          0.036,
          depth - 0.005,
          color,
          surface,
        )
      }
  }
  const tile = [0xe3d3bf, 0xeddfcd, 0xe6d8c6, 0xeadac6, 0xe5d9ce]
  const wood = [0xe3b177, 0xd9a26d, 0xebbd87, 0xe1af7a, 0xe3b280]
  pave(-halfX, -halfZ, -6.737, halfZ, wood, 1.317, 0.224, s.wood)
  pave(-6.737, -halfZ, -3.85, -3.37, wood, 1.444, 0.211, s.wood)
  pave(-6.737, -3.37, -3.85, -0.61, tile, 0.872, 0.962, s.tile)
  pave(-3.85, -halfZ, halfX, -3.44, [0x736b68, 0x827a71, 0x918882], 0.543, 0.544, s.tile)
  pave(-3.85, -3.44, halfX, -0.61, tile, 0.856, 0.95, s.tile)
  pave(-6.737, -0.61, -0.341, halfZ, [0xdfbd8a, 0xe6c493, 0xeaca96], 1.712, 0.234, s.wood)
  pave(-0.341, -0.61, 3.74, halfZ, tile, 0.837, 0.969, s.tile)
  pave(3.74, -0.61, halfX, halfZ, wood, 1.597, 0.234, s.wood)
  pave(-halfX, halfZ, halfX, workEnd, [0xb5b1aa, 0xbbb7af, 0xc1bdb4, 0xcac6be], 1.244, 0.658, s.tile)
  k.box(1.7, 0.001, 11.787, 0.342, 0.01, 2.526, 0xe1a03c)
  for (let i = 0; i < 4; i++) k.box(1.571 + i * 0.085, 0.008, 11.786, 0.033, 0.011, 2.494, 0xffc747)
  for (const x of [-0.35, 3.754]) k.box(x, 0.003, 3.97, 0.042, 0.006, 9.166, 0x836039, s.metal)
  k.box(3.542, 0.001, -3.42, 14.553, 0.008, 0.069, yellow)
  k.box(0, 0.006, workEnd - 0.08, w, 0.023, 0.146, 0xd2cabc, s.stone)
}

// Food mural facing the booths, copper reading sconces and a separate
// display for an active discussion, in the same location as the office.
function west(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  const wall = k.at(-10.749, 0, 0, PI / 2)
  wall.box(0, 1.709, 0, 17.188, 3.418, 0.263, 0x342e2b)
  wall.box(0, 3.394, 0, 17.2, 0.141, 0.329, 0x1d2122)
  wall.box(0, 3.224, 0.18, 17.117, 0.035, 0.054, 0xffca77, s.light, 1.656)
  for (let i = 0; i < 130; i++) wall.box(-8.508 + i * 0.132, 1.59, 0.137, 0.087, 3.181, 0.047, walnut, s.wood)
  for (const [i, z] of booths.entries()) {
    const b = wall.at(-z, 0, 0.193)
    b.box(0, 1.316, 0.237, 3.24, 0.098, 0.472, maple, s.wood)
    b.box(0, 2.239, 0, 2.476, 1.607, 0.074, black)
    b.face(0, 2.24, 0.044, 2.369, 1.505, art.murals[i], 0xffffff, 0.914)
    for (const side of sides) {
      b.rod([side * 1.409, 2.452, 0], [side * 1.409, 2.597, 0.187], 0.033, black)
      b.ellipsoid(side * 1.409, 2.381, 0.189, 0.139, 0.188, 0.146, 0xffcb83, s.light, true, 2.489)
    }
  }
  wall.box(5.955, 1.615, 0.125, 3.062, 1.753, 0.124, black, s.lacquer)
  wall.face(5.955, 1.615, 0.189, 2.888, 1.591, art.menus[3], 0xffffff, 0.87)
  wall.box(5.955, 2.851, 0.189, 3.413, 0.066, 0.201, 0x1f1513, s.metal)
  wall.box(5.955, 2.814, 0.253, 3.321, 0.049, 0.075, 0xffc96e, s.light, 2.01)
  tree(k.at(-9.704, 0, 7.827, 0, 0.819), 144, 0x39342d)
}
function back(k: Kit, art: RestaurantArt) {
  const s = k.surfaces
  glazing(k.at(-7.304, 0, -8.459), 6.78, 4, true)
  const wall = k.at(3.482, 0, -8.443)
  wall.box(0, 2.031, 0, 14.797, 4.067, 0.26, 0x252222)
  for (let j = 0; j < 11; j++)
    for (let i = 0; i < 28; i++) {
      wall.box(
        (i - 13.5) * 0.524,
        0.135 + 0.266 * j,
        0.144,
        0.518,
        0.257,
        0.052,
        i < 7 ? 0x704330 : (i + j) % 5 === 0 ? 0xe5ded0 : 0xeae3d6,
        i < 7 ? s.wood : s.lacquer,
      )
    }
  wall.box(0, 3.542, 0.18, 14.791, 1.323, 0.313, 0x292723)
  wall.box(0, 4.208, 0.18, 14.805, 0.077, 0.474, black, s.metal)
  for (let i = 0; i < 156; i++) {
    const x = (i - 77.5) * 0.094
    if (x < -4.779 || x > 4.027) wall.box(x, 3.548, 0.369, 0.067, 1.212, 0.061, 0xa3603a, s.wood)
  }
  wall.box(0, 2.894, 0.355, 14.786, 0.049, 0.106, 0xffc971, s.light, 1.9)
  wall.at(-3.275, 0, 0.372).box(0, 3.547, 0, 1.531, 1.269, 0.138, red, s.lacquer)
  arches(wall, -3.274, 3.017, 0.448, 1.279, 0.088)
  wall.face(0.675, 3.542, 0.369, 5.819, 1.111, art.brand, 0xfff8e9, 1.83)
  wall.face(-5.496, 2.377, 0.181, 2.311, 0.887, art.cafe, 0xfff8eb, 1.931)
  wall.box(6.572, 1.287, 0.187, 1.216, 2.575, 0.093, 0x767172, s.metal)
  wall.box(6.572, 1.617, 0.237, 0.446, 0.569, 0.013, black)
  wall.box(6.572, 1.617, 0.247, 0.386, 0.518, 0.017, 0x6593a0, s.glass)
  wall.box(6.106, 1.11, 0.27, 0.065, 0.531, 0.092, steel, s.metal)
  const cafe = k.at(-3.83, 0, -5.996, PI / 2)
  cafe.box(0, 1.664, 0, 4.982, 3.329, 0.144, walnut, s.wood)
  cafe.box(0, 3.25, 0, 5.036, 0.146, 0.216, black)
  cafe.at(0, 0, 0, PI).face(0, 2.186, 0.083, 2.385, 0.899, art.cafe)
}
export function pendant(k: Kit, y: number, color: number) {
  const s = k.surfaces
  k.cyl(0, (y + 3.31) / 2, 0, 0.013, 3.31 - y, 0x211f1d, s.metal, 1, 6)
  k.cyl(0, y + 0.157, 0, 0.07, 0.186, black, s.metal)
  k.cyl(0, y, 0, 0.318, 0.235, color, s.lacquer, 0.37, 16)
  k.cyl(0, y - 0.119, 0, 0.31, 0.018, 0xffdb87, s.light, 1, 16, 2.3)
  k.ellipsoid(0, y - 0.144, 0, 0.113, 0.082, 0.114, 0xfff0cc, s.light, true, 3.018)
}
function lanterns(k: Kit) {
  const s = k.surfaces
  for (const x of [-9.025, 6.307]) {
    const beam = k.at(x, 0, 2.315, PI / 2)
    beam.box(0, 3.31, 0, 10.317, 0.097, 0.113, 0x322d27, s.metal)
    for (let i = 0; i < 3; i++)
      pendant(beam.at(-3.175 + i * 3.178, 0, 0), 2.402 + (i % 2) * 0.109, x < 0 ? red : 0xffb805)
    for (const a of sides) beam.box(5.129 * a, 1.962, 0, 0.085, 2.672, 0.078, black, s.metal)
  }
}
function ceiling(k: Kit) {
  const s = k.surfaces
  k.box(0, 3.609, 0, 21.811, 0.115, 17.268, 0x444341)
  for (let j = 0; j < 21; j++) k.box(0, 3.431, -7.904 + j * 0.791, 21.69, 0.159, 0.102, 0x332f2b)
  for (const x of [-8.845, -4.61, -1.201, 2.491, 5.015, 8.746])
    for (let i = 0; i < 4; i++) {
      k.box(x, 3.335, 5.702 - i * 3.913, 2.119, 0.053, 0.116, 0xffedc9, s.light, 2.035)
    }
  for (const x of [-4.58, -1.28]) for (const z of [0.31, 5.06]) pendant(k.at(x, 0, z), 2.54, yellow)
}

export function buildRestaurant(surfaces: Surfaces) {
  const scene = new T.Scene()
  const art = new RestaurantArt()
  function layer(name: string, build: (k: Kit) => void) {
    const group = Kit.build(name, surfaces, build)
    scene.add(group)
    return group
  }
  layer('门店地面与沿街铺装', floor)
  layer('长桌与窗边软座', (k) => communityTable(k, art))
  layer('卡座、双人餐桌与临窗吧台', (k) => dining(k, art))
  layer('自助点餐与回收站', (k) => ordering(k, art))
  layer('厨房、咖啡、取餐和饮料区', (k) => kitchen(k, art))
  const menu = layer('电子菜单与叫号屏', (k) => gantry(k, art))
  const north = layer('卡座壁画与讨论屏', (k) => west(k, art))
  const rear = layer('厨房背景与招牌', (k) => back(k, art))
  const east = layer('沿街高窗', (k) => glazing(k.at(10.766, 0, 0, -PI / 2), 17.062, 8, true))
  const front = layer('门面、遮阳篷与玻璃橱窗', (k) => streetFront(k, art, true))
  const cut = layer('橱窗窗台', (k) => streetFront(k, art, false))
  layer('入口与户外座位', (k) => stoop(k, art))
  const lamps = layer('餐区吊灯', lanterns)
  const roof = layer('天花、格栅灯与沿街景色', (k) => {
    ceiling(k)
    avenue(k)
  })
  roof.traverse((o) => (o.castShadow = false))
  // A burger rests on each home tray and moves with the diner's hands.
  // Keep the food attached to the table when the diner leaves for a meeting.
  const meals = new Map(
    restaurantPlan.homeDesks.map((place, index) => {
      const dish = new T.Group()
      dish.name = '餐位 ' + place.id
      dish.position.set(place.x, 0, place.z)
      dish.rotation.y = place.yaw
      const food = Kit.build('汉堡', surfaces, (k) =>
        burger(k.at(0, tableHeight + 0.041, plateDistance, 0, 0.903), index),
      )
      food.matrixAutoUpdate = false
      dish.add(food)
      scene.add(dish)
      return [place, food] as const
    }),
  )
  const groups = scene.children.slice()
  const steam: T.Vector3[] = groups.flatMap((g) => g.userData.steam ?? [])
  function cutaway(view: View) {
    const { eye = false, yaw, height, z, meeting } = view
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw)
    north.visible = eye || dx > -0.055
    rear.visible = eye || dz > -0.075
    east.visible = eye || dx < -0.056
    front.visible = eye || dz < -0.158
    cut.visible = !front.visible
    roof.visible = eye
    lamps.visible = eye || (!meeting && height > 9.6)
    menu.visible = eye || (!meeting && (height > 13 || z > -4.84 || dz < 0.03))
    return groups.map((g) => Number(g.visible)).join('')
  }
  return {
    scene,
    north,
    surfaces,
    steam,
    cutaway,
    dining: { plan: restaurantPlan, meals },
    update: (time: number) => art.update(time),
  }
}
