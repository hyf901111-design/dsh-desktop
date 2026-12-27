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

const gold = '#f8d59a', white = '#faf9ef', silver = '#b2ceca'

// Two independent faces, with a combined texture budget smaller than the old
// wall display. They share a single programme request and one reading view.
function board(panel: ProgramScreen, glass: T.PlaneGeometry) {
  const map = paintTexture(960, 560, () => {}, false)
  const material = new T.MeshBasicMaterial({ map, toneMapped: false })
  const mesh = new T.Mesh(glass, material)
  mesh.position.set(panel.x, programSign.y, programSign.z)
  mesh.name = '前台吊屏 · ' + panel.name
  const ctx = (map.image as HTMLCanvasElement).getContext('2d')!
  const backdrop = ctx.createLinearGradient(0, 0, 960, 560)
  backdrop.addColorStop(0, '#193c3d')
  backdrop.addColorStop(1, '#0c1d28')
  function line(text: string, x: number, y: number, size: number, color: string, maxWidth = 874) {
    ctx.fillStyle = color
    ctx.font = '600 ' + size + 'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    // Avoid squeezing long titles into hairlines in the distant view.
    if (ctx.measureText(text).width > maxWidth) {
      const chars = Array.from(text)
      while (chars.length && ctx.measureText(chars.join('') + '…').width > maxWidth) chars.pop()
      text = chars.join('') + '…'
    }
    ctx.fillText(text, x, y)
  }
  function header(title: string) {
    ctx.fillStyle = backdrop
    ctx.fillRect(0, 0, 960, 560)
    for (let i = 0; i < 6; i++) {
      ctx.beginPath()
      ctx.arc(958, -111, 205 + 27 * i, 0, Math.PI)
      ctx.strokeStyle = '#dbb96d2c'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    ctx.textAlign = 'left'
    ctx.fillStyle = gold
    for (const [i, h] of [23, 45, 33, 54, 26].entries()) ctx.fillRect(42 + 13 * i, 62 - h / 2, 8, h)
    line(title, 132, 84, 56, gold)
    ctx.fillRect(40, 120, 880, 3)
    map.needsUpdate = true
  }
  function schedule(items: TheaterTalk[], empty: string) {
    header('演讲排期')
    if (!items.length) {
      ctx.save()
      ctx.translate(480, 260)
      ctx.lineWidth = 8
      ctx.strokeStyle = gold
      ctx.beginPath()
      ctx.roundRect(-80, -66, 160, 142, 16)
      ctx.moveTo(-78, -22)
      ctx.lineTo(78, -22)
      for (const side of [-43, 43]) {
        ctx.moveTo(side, -84)
        ctx.lineTo(side, -48)
      }
      ctx.stroke()
      ctx.fillStyle = silver
      for (const x of [-43, 0, 43]) for (const y of [7, 44]) ctx.fillRect(x - 9, y - 9, 18, 18)
      ctx.restore()
      ctx.textAlign = 'center'
      line(empty, 480, 459, 64, white)
    }
    for (const [index, item] of items.slice(0, 4).entries()) {
      const top = 131 + index * 103
      const start = beijingInput(item.startsAt)
      line(start.slice(11), 41, top + 49, 46, gold)
      line(start.slice(5, 10).replace('-', ' / '), 43, top + 85, 27, silver)
      line(item.title, 211, top + 48, 40, white, 700)
      line(item.speaker, 212, top + 85, 27, silver, 700)
      ctx.fillStyle = '#f7e7bc33'
      ctx.fillRect(40, top + 101, 880, 2)
    }
  }
  function spotlight(item: TheaterTalk | undefined, time?: number) {
    if (item && time !== undefined) {
      header(item.startsAt <= time ? '正在进行' : '下一场')
      const start = beijingInput(item.startsAt)
      ctx.textAlign = 'center'
      line(start.slice(5, 10).replace('-', '/') + '   ' + start.slice(11), 480, 255, 96, gold)
      line(item.title, 480, 390, 90, white)
      line(item.speaker, 480, 485, 50, silver)
    } else if (time !== undefined) {
      header('北京时间')
      const stamp = beijingInput(time)
      ctx.textAlign = 'center'
      line(stamp.slice(11), 480, 391, 255, white)
      line(stamp.slice(0, 10).replaceAll('-', '  /  '), 480, 493, 58, gold)
    } else {
      // The static map must never bake a stale clock or a member's talk.
      header('演讲预告')
      ctx.textAlign = 'center'
      line('预约演讲', 480, 379, 113, white)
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
  function display(page?: TheaterProgram, label = '查看排期') {
    const items = page?.items ?? []
    boards[0].schedule(items, label)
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
