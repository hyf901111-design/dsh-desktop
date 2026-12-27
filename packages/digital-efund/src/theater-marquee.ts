import * as T from 'three'
import type { TheaterProgram } from '../../../src/shared/theater-talks'
import { beijingInput } from '../../../src/shared/theater-talks'
import { programSign } from './theater-plan'
import { paintTexture } from './surfaces'

export function signSize(width: number, height: number) {
  const ratio = programSign.width / programSign.height
  // In a narrow split the glass extends past the sides of the viewport.
  // Keep its text inside the visible portion rather than shrinking the font.
  const landscape = Math.max(Math.min(height * 0.535, (width * 0.89) / ratio), Math.min(height * 0.88, 371))
  const portrait = 1 - T.MathUtils.smoothstep(width / height, 0.79, 0.96)
  const h = T.MathUtils.lerp(landscape, Math.max(landscape, height * 0.82), portrait)
  return {
    width: h * ratio,
    height: h,
    fov: T.MathUtils.radToDeg(2 * Math.atan((programSign.height * height) / (2 * h * programSign.distance))),
  }
}

// Keep the schedule on actual glass at every orbit angle. A text and input
// layer registers to this surface only when the close-up camera has settled.
export function theaterMarquee() {
  const map = paintTexture(1344, 784, () => {}, false)
  const material = new T.MeshBasicMaterial({ map, toneMapped: false })
  const { x, y, z, width, height } = programSign
  const mesh = new T.Mesh(new T.PlaneGeometry(width, height), material)
  mesh.position.set(x, y, z)
  mesh.name = '前台演讲排期屏'
  const ctx = (map.image as HTMLCanvasElement).getContext('2d')!
  function line(text: string, x: number, y: number, size: number, color: string, width?: number) {
    ctx.fillStyle = color
    ctx.font = '600 ' + size + 'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(text, x, y, width)
  }
  function display(page?: TheaterProgram, label = '演讲预约') {
    const backdrop = ctx.createLinearGradient(0, 0, 1344, 784)
    backdrop.addColorStop(0, '#172f33')
    backdrop.addColorStop(1, '#0d1e26')
    ctx.fillStyle = backdrop
    ctx.fillRect(0, 0, 1344, 784)
    for (let i = 0; i < 7; i++) {
      ctx.beginPath()
      ctx.arc(1340, -180, 320 + 32 * i, 0, Math.PI)
      ctx.strokeStyle = '#dbb96d25'
      ctx.lineWidth = 3
      ctx.stroke()
    }
    ctx.fillStyle = '#f2c781'
    for (const [i, h] of [32, 64, 46, 70, 36].entries()) ctx.fillRect(57 + 16 * i, 87 - h / 2, 10, h)
    line('演讲排期', 168, 113, 66, '#ffe1ae')
    ctx.fillStyle = '#e8bf78'
    ctx.fillRect(52, 163, 1240, 3)
    if (!page?.items.length) {
      ctx.save()
      ctx.translate(670, 377)
      ctx.lineWidth = 8
      ctx.strokeStyle = '#f3cd8a'
      ctx.beginPath()
      ctx.roundRect(-88, -76, 176, 156, 18)
      ctx.moveTo(-86, -30)
      ctx.lineTo(86, -30)
      for (const side of [-48, 48]) {
        ctx.moveTo(side, -96)
        ctx.lineTo(side, -53)
      }
      ctx.stroke()
      ctx.fillStyle = '#75c8ad'
      for (const x of [-48, 0, 48]) for (const y of [2, 44]) ctx.fillRect(x - 9, y - 10, 18, 18)
      ctx.restore()
      ctx.textAlign = 'center'
      line(label, 672, 580, 52, '#eae9de')
      ctx.textAlign = 'left'
    }
    for (const [index, item] of (page?.items ?? []).entries()) {
      const top = 171 + index * 146
      const start = beijingInput(item.startsAt)
      line(start.slice(11), 54, top + 74, 52, '#ffd692')
      line(start.slice(5, 10).replace('-', ' / '), 56, top + 116, 29, '#a6b5b5')
      line(item.title, 269, top + 67, 45, '#fbfaf5', 994)
      line(item.speaker, 270, top + 116, 30, '#abc3c1', 998)
      ctx.fillStyle = '#f7e7bc33'
      ctx.fillRect(52, top + 143, 1240, 2)
    }
    map.needsUpdate = true
  }
  display()
  return {
    mesh,
    display,
    light(hover: boolean) {
      material.color.setScalar(hover ? 1.5 : 1)
    },
  }
}
