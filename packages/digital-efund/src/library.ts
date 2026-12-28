import * as T from 'three'
import { Kit, PI, random, sides } from './kit'
import { halfX, halfZ, workEnd } from './layout'
import { clock, fronds } from './props'
import type { Surfaces } from './surfaces'
import { lighting } from './lighting'
import { libraryPlan, stacks } from './library-plan'
import { bookWall, bronze, cream, ink, maple, oak, shelves, spruce, walnut } from './library-stacks'
import { catalogBook, entrance, lounge, seminar, study } from './library-furniture'
import { ledger } from './library-targets'

const depth = halfZ + workEnd
const center = depth / 2 - halfZ
const frame = 0x344540
function floor(k: Kit) {
  const s = k.surfaces, r = random(1338)
  k.slab(0, -0.359, center, halfX * 2 + 0.078, 0.287, depth + 0.078, 0.093, ink, s.metal)
  k.slab(0, -0.207, center, halfX * 2, 0.043, depth, 0.092, bronze, s.metal)
  k.slab(0, -0.11, center, halfX * 2, 0.158, depth, 0.08, walnut, s.wood)
  k.box(0, -0.027, center, halfX * 2, 0.016, depth, 0x795933, s.paint)
  // Oak in the quiet zone, a pale terrazzo cross-aisle at the entrance.
  const colors = [0xd19d68, 0xd5a875, 0xdabb88, 0xc4986a, 0xdbac78]
  const end = 7.713
  for (let row = 0; row < 58; row++) {
    const d = (end + halfZ) / 58
    let left = -halfX
    while (left < halfX - 0.01) {
      const w = Math.min(halfX - left, left === -halfX ? 0.7 + 2.5 * r() : 3.12 + 0.92 * r())
      k.box(left + w / 2, -0.013, -halfZ + (row + 0.5) * d, w - 0.006, 0.026, d - 0.006,
        colors[Math.floor(r() * colors.length)]!, s.wood)
      left += w
    }
  }
  const w = (halfX * 2) / 16, d = (workEnd - end) / 4
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++)
    k.box(-halfX + (i + 0.5) * w, -0.013, end + d * (j + 0.5), w - 0.007, 0.026, d - 0.007, 0xdcd2bf, s.tile, 0.932 + 0.09 * r())
  for (const z of [end,workEnd - 0.266])
    k.box(0, 0.002, z, 2 * halfX, 0.007, 0.043, bronze, s.metal)
  for (const i of sides)
    k.box(i * (halfX - 0.27), 0.002, center, 0.052, 0.007, depth - 0.52, bronze, s.metal)
}

function gallery(k: Kit, width: number, bays: number, height: number) {
  const s = k.surfaces
  k.box(0, 0.168, 0, width, 0.336, 0.258, frame, s.metal)
  k.box(0, 0.36, 0.011, width, 0.049, 0.294, maple, s.wood)
  k.box(0, height - 0.12, 0, width, 0.241, 0.314, frame, s.metal)
  k.box(0, height - 0.28, 0.108, width, 0.041, 0.105, 0xffd792, s.light, 1.69)
  k.box(0, height - 1.115, 0, width, 0.073, 0.091, frame, s.metal)
  for (let i = 0; i <= bays; i++) {
    const x = (i / bays - 0.5) * width
    k.box(x, height / 2, 0, 0.105, height, 0.156, frame, s.metal)
    if (i % 2 === 0) {
      k.box(x, height / 2, 0.127, 0.206, height, 0.226, oak, s.wood)
      k.box(x, height / 2, 0.247, 0.044, height, 0.025, bronze, s.metal)
    }
    if (i === bays) continue
    const a = k.at(x + width / (2 * bays), (height + 0.04) / 2, 0.034)
    a.face(0, 0, 0, width / bays - 0.063, height - 0.58, s.glass, 0xd3edee)
    a.at(0, 0, 0.038, 0, 1, 0, -0.211).face(0, 0, 0, 0.25, height - 0.963, s.gleam)
  }
}

function discussionWall(k: Kit) {
  const s = k.surfaces
  const wall = k.at(-10.738, 0, -5.584, PI / 2)
  wall.box(0, 1.976, 0, 5.918, 3.952, 0.258, walnut, s.wood)
  for (let j = -21; j <= 21; j++)
    wall.box(j * 0.138, 1.914, 0.139, 0.094, 3.828, 0.095, oak, s.wood)
  wall.box(0, 3.947, 0, 5.928, 0.116, 0.434, ink)
  wall.box(0, 3.784, 0.202, 5.839, 0.039, 0.062, cream, s.light, 1.651)
  wall.box(0, 1.602, 0.23, 3.083, 1.765, 0.084, ink)
  wall.face(0, 1.602, 0.274, 2.979, 1.644, s.landscape)
  clock(wall.at(0, 3.075, 0.218, 0, 1.13))
}

function lowGarden(k: Kit) {
  const s = k.surfaces
  for (const side of sides) {
    const bed = k.at(side * 7.313, 0, workEnd - 0.191)
    bed.box(0, 0.177, 0, 6.911, 0.354, 0.351, 0x999587, s.stone)
    bed.box(0, 0.352, 0, 6.823, 0.041, 0.312, 0x513526)
    for (let j = 0; j < 18; j++) fronds(bed.at(0.381 * (j - 8.5), 0.358, 0, j * 0.969, 0.303 + j % 3 * 0.075), 51 + j, 8)
  }
  k.slab(0.93, 0.008, 12.553, 4.612, 0.021, 0.955, 0.099, spruce, s.fabric)
  for (const i of sides) k.box(0.93, 0.022, 12.553 + i * 0.353, 4.41, 0.009, 0.026, bronze)
}

// Warm task lighting, independent of the daylight reflected in the glazing.
const fixtures = [
  ...stacks.slice(4).map(b => [b.x, 3.524, -5.65, 21.485, 8.95, 0xffdb99]),
  [-7.47, 3.28, -5.4, 17.42, 7.097, 0xffe5ba],
  [-5.78, 3.917, 0.133, 24.318, 8.277, 0xffd896],
  [-6.253, 3.75, 5.711, 25.136, 7.429, 0xffe0b6],
  [-7.071, 2.681, 10.349, 12.96, 6.54, 0xffddad],
  [2.41, 2.775, -2.91, 15.15, 6.439, 0xffe9bf],
  [2.41, 2.775, 3.06, 15.15, 6.439, 0xffe9bf],
  [9.418, 3.269, 0.599, 17.95, 9.319, 0xffe8bd],
  [2.174, 3.747, 9.015, 26.096, 9.253, 0xffe4bc],
  [8.923, 3.131, 10.144, 15.23, 6.843, 0xffddac],
]

export function buildLibrary(surfaces: Surfaces) {
  const scene = new T.Scene()
  scene.name = '图书馆'
  function layer(name: string, draw: (k: Kit) => void) {
    const group = Kit.build(name, surfaces, draw)
    scene.add(group)
    return group
  }
  layer('白橡木与水磨石', floor)
  layer('分类书架', shelves)
  layer('长桌与窗边阅览区', study)
  layer('共读区', seminar)
  layer('公共检索台与新书展架', entrance)
  const catalog = layer('服务台 · 共享目录册', catalogBook)
  catalog.position.set(ledger.x, ledger.y, ledger.z)
  layer('休息区', lounge)
  layer('入口花池', lowGarden)
  const rear = layer('拱形藏书墙', k => {
    bookWall(k)
    gallery(k.at(-7.245, 0, -8.468), 6.959, 4, 5.462)
  })
  const north = layer('讨论墙与落地窗', k => {
    discussionWall(k)
    gallery(k.at(-10.74, 0, 5.197, PI / 2), 15.621, 8, 3.974)
  })
  const east = layer('窗边阅览长廊', k => gallery(k.at(10.76, 0, center, -PI / 2), depth - 0.165, 12, 4.689))
  const front = layer('入口两侧玻璃', k => {
    for (const i of sides) gallery(k.at(6.759 * i, 0, workEnd - 0.134, PI), 8.037, 4, 3.614)
    const door = k.at(0,0,workEnd - 0.138,PI)
    const s = k.surfaces
    door.box(0,3.409,0,5.495,0.401,0.253,oak,s.wood)
    door.box(0,3.187,0.064,5.392,0.042,0.146,cream,s.light,1.64)
    for (const sign of sides) {
      const leaf=door.at(1.364*sign,0,0)
      leaf.face(0,1.58,0,2.724,3.154,s.glass,0xd3edee)
      leaf.box(-sign*1.344,1.567,0,0.062,3.134,0.076,frame,s.metal)
      leaf.box(-sign*1.132,1.296,0.061,0.066,0.706,0.089,bronze,s.metal)
    }
  })
  function cutaway(view: {yaw: number; eye?: boolean}) {
    const {eye, yaw} = view
    north.visible = !!eye || Math.sin(yaw) > -0.057
    rear.visible = !!eye || Math.cos(yaw) > -0.049
    east.visible = !!eye || Math.sin(yaw) < -0.083
    front.visible = !!eye || Math.cos(yaw) < -0.152
    return [north, rear, east, front].map(g => Number(g.visible)).join('')
  }
  return { scene, north, surfaces, steam: [] as T.Vector3[], cutaway, layout: {plan: libraryPlan}, bookWall: rear, catalog,
    light: lighting(scene, surfaces, false, fixtures) }
}
