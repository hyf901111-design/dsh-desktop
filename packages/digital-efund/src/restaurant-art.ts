import * as T from 'three'
import { Kit, PI, random, TAU } from './kit'
import { paintTexture } from './surfaces'

// Original printed artwork and dimensional shop signs. No remote fonts,
// images or calls to a menu service are needed in the sandboxed scene.
export const red = 0xcb1926,
  yellow = 0xffbf12,
  black = 0x272527,
  cream = 0xfaf2db,
  maple = 0xe6b67b
export const steel = 0xc6c7c4,
  walnut = 0x854d32
type Pen = CanvasRenderingContext2D
const gold = '#ffbf0c',
  ketchup = '#d21a2b',
  brown = '#36231d'

function placard(w: number, h: number, draw: (p: Pen) => void) {
  const map = paintTexture(w, h, draw, false)
  return new T.MeshBasicMaterial({ map, alphaTest: 0.38, vertexColors: true })
}
function fill(p: Pen, color: string, x: number, y: number, w: number, h: number, radius = 0) {
  p.fillStyle = color
  p.beginPath()
  p.roundRect(x, y, w, h, radius)
  p.fill()
}
function words(p: Pen, text: string, x: number, y: number, size: number, color = brown, max = 1000) {
  p.fillStyle = color
  p.font = '900 ' + size + 'px Arial,"PingFang SC",sans-serif'
  p.fillText(text, x, y, max)
}
function logo(p: Pen, x: number, y: number, size: number, color = gold) {
  p.save()
  p.translate(x, y)
  p.scale(size / 100, size / 100)
  p.fillStyle = color
  p.beginPath()
  p.moveTo(0, 87)
  p.bezierCurveTo(2, 0, 34, -36, 50, 52)
  p.bezierCurveTo(66, -36, 98, 0, 100, 87)
  p.lineTo(85, 87)
  p.bezierCurveTo(84, -10, 58, -20, 57, 80)
  p.lineTo(43, 80)
  p.bezierCurveTo(42, -20, 16, -10, 15, 87)
  p.fill()
  p.restore()
}

// A shallow extrusion keeps the yellow return visible from the side.
const archesGeometry = new T.ExtrudeGeometry(
  (() => {
    const s = new T.Shape()
    s.moveTo(-0.5, 0)
    s.bezierCurveTo(-0.48, 0.87, -0.16, 1.23, 0, 0.35)
    s.bezierCurveTo(0.16, 1.23, 0.48, 0.87, 0.5, 0)
    s.lineTo(0.35, 0)
    s.bezierCurveTo(0.34, 0.97, 0.08, 1.07, 0.07, 0.07)
    s.lineTo(-0.07, 0.07)
    s.bezierCurveTo(-0.08, 1.07, -0.34, 0.97, -0.35, 0)
    s.closePath()
    return s
  })(),
  { depth: 1, bevelEnabled: false, curveSegments: 18 },
)
export function arches(k: Kit, x: number, y: number, z: number, width: number, depth = 0.048) {
  k.shape(
    archesGeometry,
    new T.Matrix4().makeScale(width, width, depth).setPosition(x, y, z),
    0xffba05,
    k.surfaces.light,
    2.1,
  )
}

function burger(p: Pen, x: number, y: number, w: number, double = true) {
  p.save()
  p.translate(x, y)
  p.scale(w / 200, w / 200)
  const r = random(314)
  p.fillStyle = '#31130235'
  p.beginPath()
  p.ellipse(100, 153, 100, 12, 0, 0, TAU)
  p.fill()
  fill(p, '#af5014', 6, 125, 188, 27, 14)
  fill(p, '#f7a53b', 9, 121, 182, 25, 10)
  for (let i = 0; i < (double ? 2 : 1); i++) {
    const base = double ? 109 - i * 47 : 89
    if (!i && double) fill(p, '#eda139', 5, 79, 190, 19, 10)
    fill(p, '#522419', 0, base, 200, double ? 23 : 42, 12)
    fill(p, '#883719', 5, base, 190, 10, 5)
    p.fillStyle = gold
    p.beginPath()
    p.moveTo(0, base - 6)
    p.lineTo(151, base + 18)
    p.lineTo(200, base - 6)
    p.fill()
    fill(p, '#d93617', 8, base - 11, 183, 11, 5)
    for (let j = 0; j < 15; j++) fill(p, j % 2 ? '#99b931' : '#689c27', j * 12.4, base - 18 + r() * 7, 23, 13, 7)
  }
  const gradient = p.createLinearGradient(0, 0, 0, 58)
  gradient.addColorStop(0, '#f6c461')
  gradient.addColorStop(0.72, '#e87817')
  gradient.addColorStop(1, '#ffc55a')
  p.fillStyle = gradient
  p.beginPath()
  p.roundRect(4, 3, 192, double ? 48 : 71, [65, 65, 10, 10])
  p.fill()
  for (let j = 0; j < 32; j++) {
    p.fillStyle = '#fff0b1'
    p.beginPath()
    p.ellipse(29 + 142 * r(), 10 + 28 * r(), 4, 1.8, r() * PI, 0, TAU)
    p.fill()
  }
  p.restore()
}
function fries(p: Pen, x: number, y: number, w: number) {
  p.save()
  p.translate(x, y)
  p.scale(w / 100, w / 100)
  const r = random(35)
  for (let i = 0; i < 16; i++) {
    p.save()
    p.translate(16 + i * 4.46, 77)
    p.rotate((i - 8) * 0.041 + r() * 0.14)
    fill(p, i % 2 ? gold : '#ff9f16', -4, -55 - 27 * r(), 9, 82, 1)
    p.restore()
  }
  p.fillStyle = ketchup
  p.beginPath()
  p.moveTo(1, 48)
  p.quadraticCurveTo(52, 79, 99, 48)
  p.lineTo(86, 135)
  p.lineTo(14, 135)
  p.fill()
  logo(p, 29, 78, 42)
  p.restore()
}
function drink(p: Pen, x: number, y: number, w: number, coffee = false) {
  p.save()
  p.translate(x, y)
  p.scale(w / 100, w / 100)
  if (!coffee) fill(p, ketchup, 63, -41, 6, 64)
  p.fillStyle = coffee ? brown : '#f7ede3'
  p.beginPath()
  p.moveTo(6, 6)
  p.lineTo(94, 6)
  p.lineTo(81, 132)
  p.lineTo(19, 132)
  p.fill()
  fill(p, coffee ? '#161416' : '#fff', 0, 0, 100, 13, 5)
  logo(p, 24, 41, 52)
  p.restore()
}
function menu(index: number) {
  return placard(560, 324, (p) => {
    if (index === 0) {
      fill(p, ketchup, 0, 0, 560, 324)
      fill(p, '#ed3b29', 221, -50, 400, 400, 190)
      words(p, '巨无霸', 26, 80, 61, 'white')
      words(p, 'BIG MAC', 29, 117, 27, gold)
      drink(p, 418, 92, 126)
      fries(p, 268, 47, 129)
      burger(p, 107, 123, 227)
    } else if (index === 1) {
      fill(p, '#ffcc36', 0, 0, 560, 324)
      words(p, '随心配', 25, 68, 51)
      words(p, 'MIX & MATCH', 30, 99, 18)
      burger(p, 12, 142, 181, false)
      fries(p, 237, 97, 120)
      drink(p, 417, 99, 122)
      words(p, '+', 182, 181, 44)
      words(p, '+', 367, 181, 44)
    } else if (index === 2) {
      fill(p, '#fff8e9', 0, 0, 560, 324)
      const names = ['双层牛肉', '经典麦辣', '芝士汉堡', '金黄薯条', '咖啡', '冷饮']
      for (let j = 0; j < 6; j++) {
        const x = (j % 3) * 180,
          y = Math.floor(j / 3) * 157
        if (j < 3) burger(p, x + 32, y + 10, 128, j !== 1)
        else if (j === 3) fries(p, x + 58, y + 15, 72)
        else drink(p, x + 63, y + 21, 70, j === 4)
        p.textAlign = 'center'
        words(p, names[j], x + 94, y + 143, 24)
      }
    } else {
      fill(p, '#352320', 0, 0, 560, 324)
      fill(p, '#9f5334', 290, 0, 270, 324)
      words(p, '好咖啡', 19, 91, 62, '#ffefcf')
      words(p, 'McCafé', 22, 145, 44, '#e9b873')
      drink(p, 316, 63, 165, true)
      for (let j = 0; j < 9; j++) {
        p.fillStyle = '#b77645'
        p.beginPath()
        p.ellipse(50 + j * 31, 226 + 32 * Math.sin(3 * j), 17, 11, j, 0, TAU)
        p.fill()
      }
    }
    fill(p, '#ffffff19', 0, 0, 560, 9)
  })
}
function touch() {
  return placard(324, 608, (p) => {
    fill(p, '#fffef3', 0, 0, 324, 608)
    fill(p, ketchup, 0, 0, 324, 180)
    logo(p, 16, 14, 47)
    words(p, '今日推荐', 16, 118, 32, 'white')
    burger(p, 154, 28, 152)
    for (let j = 0; j < 6; j++) {
      const x = (j % 2) * 150 + 13,
        y = Math.floor(j / 2) * 116 + 195
      fill(p, '#efe9dd', x, y, 142, 109, 7)
      if (j === 3) fries(p, x + 43, y + 3, 53)
      else if (j >= 4) drink(p, x + 46, y + 12, 49, j === 4)
      else burger(p, x + 25, y + 3, 94, j !== 1)
      fill(p, '#916d57', x + 29, y + 84, 64, 6, 3)
      fill(p, gold, x + 109, y + 83, 15, 15, 6)
    }
    fill(p, '#196343', 12, 550, 300, 47, 10)
    words(p, '开始点餐', 112, 582, 25, 'white')
  })
}
// A small series of cut-paper illustrations to break up the long timber wall.
function espressoPrint(p: Pen) {
  fill(p, '#20544b', 0, 0, 840, 420)
  fill(p, '#eaa45b', 508, -58, 472, 546, 225)
  fill(p, '#f5e6c8', 114, -54, 459, 502, 224)
  p.strokeStyle = '#faf2e2'
  p.lineWidth = 43
  p.beginPath()
  p.arc(528, 193, 65, -1.5, 1.65)
  p.stroke()
  const circle = (x: number, y: number, r: number, c: string) => fill(p, c, x - r, y - r, r * 2, r * 2, r)
  circle(362, 201, 176, '#d78b4f')
  circle(362, 193, 176, '#fffdf4')
  circle(362, 193, 154, '#9e4d26')
  circle(362, 193, 138, '#c8743f')
  p.save()
  p.translate(362, 193)
  p.rotate(-0.412)
  for (let i = 0; i < 4; i++) {
    const size = 1 - i * 0.187
    p.fillStyle = '#fff3dd'
    p.beginPath()
    p.moveTo(0, 108 - 51 * i)
    for (const side of [-1, 1]) {
      p.quadraticCurveTo(side * 145 * size, 21 - 44 * i, side * 92 * size, -41 - 23 * i)
      p.quadraticCurveTo(side * 80 * size, 13 - 39 * i, 0, 61 - 52 * i)
      p.lineTo(0, 108 - 51 * i)
    }
    p.fill()
  }
  p.restore()
  for (const [x, y, a] of [
    [63, 102, 0.8],
    [71, 279, 0.14],
    [687, 74, -0.44],
    [764, 164, 0.53],
    [643, 305, -0.8],
    [778, 372, 0.21],
  ]) {
    p.save()
    p.translate(x, y)
    p.rotate(a)
    fill(p, '#452a22', -35, -55, 70, 110, 35)
    p.strokeStyle = '#98603a'
    p.lineWidth = 6
    p.beginPath()
    p.moveTo(0, -55)
    p.bezierCurveTo(42, -21, -42, 21, 0, 55)
    p.stroke()
    p.restore()
  }
}
function friesPrint(p: Pen) {
  fill(p, '#941f29', 0, 0, 840, 420)
  p.save()
  p.translate(389, 222)
  for (let i = 0; i < 19; i++) {
    p.rotate(TAU / 19)
    p.fillStyle = '#bf2d22'
    p.beginPath()
    p.moveTo(0, 0)
    p.lineTo(-39, 558)
    p.lineTo(39, 558)
    p.fill()
  }
  p.rotate(-0.19)
  fill(p, '#fff2c6', -169, -171, 338, 338, 169)
  fries(p, -137, -179, 275)
  p.restore()
  for (const [x, y, angle] of [
    [61, 77, -0.86],
    [136, 144, 0.67],
    [88, 313, 0.28],
    [211, 359, 0.95],
    [600, 112, -0.69],
    [741, 58, 0.38],
    [676, 259, -1.01],
    [599, 344, 0.84],
    [787, 349, 0.37],
  ]) {
    p.save()
    p.translate(x, y)
    p.rotate(angle)
    fill(p, '#f49622', -18, -64, 36, 143, 4)
    fill(p, gold, -17, -64, 26, 142, 4)
    fill(p, '#ffe189', -17, -64, 32, 10, 3)
    p.restore()
  }
}
export class RestaurantArt {
  menus = [0, 1, 2, 3].map(menu)
  touchscreen = touch()
  brand = placard(1024, 192, (p) => {
    p.textAlign = 'center'
    words(p, "McDonald's", 512, 153, 177, 'white', 986)
  })
  cafe = placard(512, 196, (p) => {
    p.fillStyle = '#fff5e2'
    p.textAlign = 'center'
    p.font = 'italic 700 124px Georgia,serif'
    p.fillText('McCafé', 256, 138, 500)
    p.strokeStyle = '#fcd887'
    p.lineWidth = 6
    p.beginPath()
    p.moveTo(66, 182)
    p.quadraticCurveTo(159, 128, 466, 161)
    p.stroke()
  })
  sign(text: string, sub: string) {
    return placard(512, 128, (p) => {
      p.textAlign = 'center'
      words(p, text, 256, 71, 72, 'white', 480)
      words(p, sub, 256, 110, 25, '#ffcf79', 470)
    })
  }
  order = this.sign('点  餐', 'ORDER')
  collect = this.sign('取  餐', 'PICK UP')
  murals = [
    placard(840, 420, espressoPrint),
    placard(840, 420, (p) => {
      fill(p, '#f6ddac', 0, 0, 840, 420)
      fill(p, gold, -135, -31, 500, 500, 230)
      fill(p, '#e43223', 508, -56, 408, 546, 180)
      burger(p, -49, 62, 446)
      fries(p, 409, 77, 235)
      drink(p, 706, 71, 190)
    }),
    placard(840, 420, friesPrint),
  ]
  whiteDecal = placard(128, 128, (p) => logo(p, 9, 13, 110, '#fff8e5'))
  decal = placard(128, 128, (p) => logo(p, 9, 13, 110))
  orders = placard(448, 256, (p) => this.paintQueue(p, 0))
  private stage = 0
  private paintQueue(p: Pen, n: number) {
    fill(p, '#172223', 0, 0, 448, 256)
    fill(p, '#23865b', 249, 0, 199, 256)
    words(p, '准备中', 17, 38, 25, '#e3e8ea')
    words(p, '请取餐', 263, 38, 25, 'white')
    for (let i = 0; i < 4; i++)
      words(p, String(206 + ((n + i) % 43)), 18 + (i % 2) * 111, 124 + Math.floor(i / 2) * 80, 46, 'white')
    words(p, String(205 + n), 262, 159, 91, 'white', 171)
  }
  update(time: number) {
    const stage = Math.floor(time / 21) % 39
    if (stage === this.stage) return
    this.stage = stage
    const map = this.orders.map!
    this.paintQueue((map.image as HTMLCanvasElement).getContext('2d')!, stage)
    map.needsUpdate = true
  }
}
