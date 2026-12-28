import type { OfficeCamera } from './visit'
import * as T from 'three'
import type { Task } from './collaboration'
import type { FloorProgress } from './meeting'

import { boardroom as bounds } from './layout'
const room = new T.Box3(
  new T.Vector3(bounds.left, 0.01, bounds.far),
  new T.Vector3(bounds.right, 1.965, bounds.near),
)
const glassRooms = new T.Box3(
  new T.Vector3(bounds.right, 0.01, bounds.far),
  new T.Vector3(2.575, 1.864, bounds.near),
)
const sign = new T.Box3(new T.Vector3(-10.81, 0, 1.574), new T.Vector3(-6.978, 2.91, 1.835))
const ray = new T.Raycaster(),
  hit = new T.Vector3(),
  cover = new T.Vector3()
const uv = new T.Vector2()
export function pointsAtRoom(
  camera: OfficeCamera,
  x: number,
  y: number,
  canvas: HTMLCanvasElement,
  open: boolean,
  restaurant = false,
) {
  uv.set((x * 2) / canvas.clientWidth - 1, 1 - (y * 2) / canvas.clientHeight)
  ray.setFromCamera(uv, camera)
  if (restaurant) return !!ray.ray.intersectBox(room, hit)
  if (!ray.ray.intersectBox(room, hit) && !ray.ray.intersectBox(glassRooms, hit)) return false
  if (!open && ray.ray.intersectBox(sign, cover)) {
    if (ray.ray.origin.distanceTo(hit) > cover.distanceTo(ray.ray.origin)) return false
  }
  return true
}

export function makeDisplay(wall: T.Group) {
  const board = document.createElement('canvas')
  board.width = 768
  board.height = 422
  const ctx = board.getContext('2d')!
  const map = new T.CanvasTexture(board)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const plane = new T.Mesh(new T.PlaneGeometry(2.89, 1.593), new T.MeshBasicMaterial({ map, toneMapped: false }))
  plane.name = '会议进度屏'
  plane.position.set(-10.558, 1.615, -5.955)
  plane.rotation.y = Math.PI / 2
  plane.visible = false
  wall.add(plane)
  const warm = '#ffd18c',
    mint = '#8ce0cd'
  let last = ''
  function label(text: string, x: number, y: number, size: number, color: string) {
    ctx.fillStyle = color
    ctx.font = '600 ' + size + 'px system-ui, sans-serif'
    ctx.fillText(text, x, y)
  }
  return (job: Task | undefined, progress?: FloorProgress) => {
    plane.visible = !!job && !!progress && progress.phase !== 'complete' && !job.stopped
    if (!plane.visible || !job || !progress) return
    const gathering = progress.phase === 'gathering',
      talk = progress.phase === 'meeting'
    const title =
      (gathering || talk) && job.round === 'work'
        ? '会议回顾'
        : gathering
          ? '集合中'
          : talk
            ? '讨论中'
            : progress.phase === 'returning'
              ? '分工就绪'
              : job.writing
                ? '汇总中'
                : job.warnings?.length || job.summaryError
                  ? '待复核'
                  : job.summary
                    ? (job.summaryCount ?? job.parts.length) < job.parts.length
                      ? '部分交付'
                      : '已完成'
                    : '协作中'
    const chairs = gathering || talk ? progress.present : progress.seated
    const stamp = title + chairs.join(',') + '/' + progress.total
    if (stamp === last) return
    last = stamp
    const sky = ctx.createLinearGradient(0, 0, 758, 418)
    sky.addColorStop(0, '#132335')
    sky.addColorStop(1, '#204454')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 768, 422)
    for (let i = 0; i < 33; i++) {
      ctx.fillStyle = 'rgba(180,220,200,.1)'
      for (let j = 0; j < 17; j++) ctx.fillRect(20 + i * 23, 18 + j * 24, 2, 2)
    }
    const x = 564,
      y = 183
    ctx.lineWidth = 22
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#405968'
    ctx.beginPath()
    ctx.arc(x, y, 119, 0, Math.PI * 2)
    ctx.stroke()
    const color = gathering ? warm : mint
    if (chairs.length) {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.arc(x, y, 119, -Math.PI / 2, Math.PI * ((2 * chairs.length) / progress.total - 0.5))
      ctx.stroke()
    }
    ctx.textAlign = 'center'
    label(chairs.length + ' / ' + progress.total, x, y + 22, 59, '#fdf1d4')
    ctx.textAlign = 'left'
    label(title, 58, 199, 83, '#ffedca')
    const bars = [46, 79, 54, 98, 73, 38, 61, 88, 62, 50, 83, 56, 48, 36, 69, 32]
    for (let j = 0; j < bars.length; j++) {
      const h = bars[j] * 0.82
      ctx.fillStyle = j % 5 === 0 ? warm : mint
      ctx.fillRect(64 + 19 * j, 289 - h * 0.5, 9, h)
    }
    ctx.fillStyle = color
    ctx.fillRect(64, 60, 70, 11)
    map.needsUpdate = true
  }
}
