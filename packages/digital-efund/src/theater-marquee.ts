import * as T from 'three'
import { beijingInput, type TheaterProgram, type TheaterTalk } from '../../../src/shared/theater-talks'
import { programScreens, programSign, type ProgramScreen } from './theater-plan'
import { paintTexture } from './surfaces'

export function signSize(width: number, height: number) {
  const ratio = programSign.width / programSign.height
  // In a narrow split the glass extends past the sides of the viewport.
  // Keep its text inside the visible portion rather than shrinking the font.
  const landscape = Math.max(Math.min(height * 0.64, (width * 0.91) / ratio), Math.min(height * 0.88, 371))
  const portrait = 1 - T.MathUtils.smoothstep(width / height, 0.79, 0.96)
  const h = T.MathUtils.lerp(landscape, Math.max(landscape, height * 0.82), portrait)
  return {
    width: h * ratio,
    height: h,
    fov: T.MathUtils.radToDeg(2 * Math.atan((programSign.height * height) / (2 * h * programSign.distance))),
  }
}

const paper = '#fff',
  mist = '#c5ddff'
const typeface = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'

// The two screens share a wash of blue light across their inside edges.
// Only the left shows the list. Keep the right legible from across the hall.
function board(panel: ProgramScreen, glass: T.PlaneGeometry) {
  const map = paintTexture(960, 560, () => {}, false)
  const material = new T.MeshBasicMaterial({ map, toneMapped: false })
  const mesh = new T.Mesh(glass, material)
  mesh.position.set(panel.x, programSign.y, programSign.z)
  mesh.name = '前台吊屏 · ' + panel.name
  const ctx = (map.image as HTMLCanvasElement).getContext('2d')!
  const origin = panel === programScreens[0] ? 927 : 33
  const field = ctx.createRadialGradient(origin, 694, 10, origin, 694, 965)
  field.addColorStop(0, '#23daf4')
  field.addColorStop(0.26, '#0460d5')
  field.addColorStop(0.54, '#092584')
  field.addColorStop(0.83, '#061346')
  field.addColorStop(1, '#070d28')

  function line(text: string, x: number, y: number, size: number, color = paper, maxWidth = 850, weight = 600) {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px ' + typeface
    if (ctx.measureText(text).width > maxWidth) {
      const chars = Array.from(text)
      while (chars.length && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop()
      text = chars.join('') + '…'
    }
    ctx.fillText(text, x, y)
  }
  function background() {
    ctx.fillStyle = field
    ctx.fillRect(0, 0, 960, 560)
    ctx.textAlign = 'left'
    map.needsUpdate = true
  }
  function schedule(items: TheaterTalk[], loaded: boolean) {
    background()
    if (!items.length) {
      line('演讲排期', 59, 293, 132)
      if (loaded) line('暂无排期', 66, 397, 53, mist, 836, 450)
      return
    }
    line('演讲排期', 53, 87, 53)
    for (const [index, item] of items.slice(0, 4).entries()) {
      const top = 124 + index * 103
      const start = beijingInput(item.startsAt)
      ctx.fillStyle = '#d4e6ff40'
      ctx.fillRect(53, top, 854, 2)
      line(start.slice(11), 53, top + 68, 52, paper, 149)
      line(start.slice(5, 10).replace('-', '/'), 228, top + 64, 34, mist, 108, 450)
      line(item.title, 369, top + 66, 43, paper, 536, 550)
    }
  }
  function spotlight(item: TheaterTalk | undefined, time?: number) {
    background()
    if (time === undefined) {
      // Never bake a stale clock or a member's talk into the map.
      line('预约演讲', 59, 293, 132)
      return
    }
    const stamp = beijingInput(item?.startsAt ?? time)
    line(item ? (item.startsAt <= time ? '正在进行' : '下一场') : '北京时间', 57, 92, 52)
    ctx.textAlign = 'right'
    line(stamp.slice(0, 10).replaceAll('-', '.'), 903, 90, 44, mist, 455, 500)
    ctx.textAlign = 'left'
    if (item) {
      line(stamp.slice(11), 49, 300, 207, paper, 860, 550)
      line(item.title, 59, 410, 73, paper, 842)
      line(item.speaker, 62, 490, 45, mist, 836, 500)
    } else {
      ctx.textAlign = 'center'
      line(stamp.slice(11), 480, 417, 276, paper, 884, 550)
    }
  }
  return { mesh, material, schedule, spotlight }
}

export function theaterMarquee() {
  const mesh = new T.Group()
  const glass = new T.PlaneGeometry(programSign.width, programSign.height)
  const boards = programScreens.map((panel) => board(panel, glass))
  mesh.add(...boards.map((part) => part.mesh))
  let minute = -1
  function display(page?: TheaterProgram) {
    const items = page?.items ?? []
    boards[0].schedule(items, !!page)
    boards[1].spotlight(items[0], page?.now)
    minute = page && !items.length ? Math.floor(page.now / 60) : -1
  }
  display()
  return {
    mesh,
    display,
    syncClock(now: number) {
      if (minute < 0 || minute === Math.floor(now / 60)) return
      minute = Math.floor(now / 60)
      boards[1].spotlight(undefined, now)
    },
    light(panel?: ProgramScreen) {
      boards.forEach((part, i) => part.material.color.setScalar(programScreens[i] === panel ? 1.55 : 1))
    },
  }
}
