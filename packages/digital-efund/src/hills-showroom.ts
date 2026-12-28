import { Vector3 } from 'three'
import { type HomeItem, tryItem } from '../../../src/shared/town-decor'
import { furnishings, kits } from '../../../src/shared/town-floor'
import { type Counter, counters, marketHall } from './hills-hall'
import { exhibit, Studio, type Preview } from './hills-preview'
import { furniture } from './hills-placement'
import { roomStructure } from './hills-interior'
import { homeDesign, interiorDesign } from './home-design'
import { Kit } from './kit'
import type { Resident } from './resident'
import type { Surfaces } from './surfaces'

// Each name is a keyboard target. Its hit area follows the display on the
// floor, never the text width, so the model itself is also clickable.
export function showHall(parent: HTMLElement, s: Surfaces, night: boolean, enter: (id: Counter) => void) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const signs = counters.map((c) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.counter = c.id
    const label = document.createElement('span')
    label.textContent = c.name
    button.append(label)
    button.onclick = () => enter(c.id)
    return { button, label, ...c }
  })
  parent.replaceChildren(canvas, ...signs.map((s) => s.button))
  let studio: Studio | undefined, model: Preview | undefined
  let previous = ''
  const resize = () => {
    if (!model || !studio || !canvas.clientWidth) return
    const size = canvas.clientWidth + 'x' + canvas.clientHeight
    if (previous === size) return
    previous = size
    const camera = studio.camera
    const compact = canvas.clientWidth < 575
    studio.paint(canvas, model, compact ? 0.063 : model.yaw, undefined, compact ? 1.035 : 1)
    const point = (x: number, y: number, z: number) => {
      const p = new Vector3(x, y, z).project(camera)
      return { left: ((p.x + 1) * canvas.clientWidth) / 2, top: ((1 - p.y) * canvas.clientHeight) / 2 }
    }
    for (const { x, z, button, label } of signs) {
      const foot = point(x, 0.057, z + 2.06)
      const head = point(x, 1.138, z - 1.615)
      const height = foot.top - head.top
      const width = Math.min(
        (camera.right === camera.left ? 0 : 4.971 / (camera.right - camera.left)) * canvas.clientWidth,
        canvas.clientWidth / 3.03,
      )
      button.style.left = foot.left - width / 2 + 'px'
      button.style.width = width + 'px'
      button.style.top = head.top + 'px'
      button.style.height = height + label.offsetHeight * 0.5 + 'px'
    }
  }
  const observer = new ResizeObserver(resize)
  try {
    studio = new Studio(night)
    model = marketHall(s, night)
    observer.observe(canvas)
    resize()
  } catch (e) {
    canvas.hidden = true
    parent.setAttribute('data-basic', '')
    console.warn('市场暂时使用柜台列表', e)
  }
  return () => {
    observer.disconnect()
    model?.dispose()
    studio?.dispose()
    model = studio = undefined
    parent.removeAttribute('data-basic')
    parent.replaceChildren()
  }
}

function display(studio: Studio, s: Surfaces, home: Resident | undefined, item: HomeItem): Preview {
  const base = homeDesign(
    home?.id ?? 'sample',
    home?.blueprint ?? home?.lot ?? 1,
    home?.level ?? 1,
    tryItem(home?.look ?? { style: 'bauhaus' }, item),
  )
  const d = interiorDesign(base, !!home?.interior)
  if (item.slot === 'room') {
    const root = roomStructure(d, s, false, home?.interior, home?.awards)
    return exhibit(root, d.width * 1.39, d.depth * 1.51, 1.002, 0.823, 0.349)
  }
  if (item.slot === 'furniture') {
    const pair = kits[item.sku]!
    const offset = pair.map((kind) => furnishings[kind][1] * 0.25)
    const width = offset[0]! + offset[1]! + 0.41
    const root = Kit.build('家具组合', s, (k) => {
      furniture(k.at(-offset[1]! - 0.204, 0, 0.156, -0.133), d, pair[0]!)
      furniture(k.at(offset[0]! + 0.204, 0, -0.225, -0.47), d, pair[1]!)
    })
    return exhibit(root, 2.32 * width, 2.09 + width * 0.592, 0.779, 0.367, 0.325)
  }
  const model = studio.exterior(base, item.slot === 'yard')
  if (item.slot === 'roof') model.pitch = 0.628
  if (item.slot === 'yard') model.pitch = 0.695
  return model
}

// Reuse the same renderer and camera angle while comparing finishes.
export function showroom(parent: HTMLElement, s: Surfaces) {
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  parent.append(canvas)
  let studio: Studio | undefined,
    model: Preview | undefined,
    angle = 0,
    key = '',
    frame = 0
  function draw() {
    frame = 0
    if (model && studio && canvas.clientWidth) studio.paint(canvas, model, (model.yaw ?? 0.53) + angle)
  }
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  const observer = new ResizeObserver(invalidate)
  observer.observe(canvas)
  let drag: { x: number; id: number; angle: number } | undefined
  canvas.onpointerdown = (e) => {
    if (e.button || !e.isPrimary) return
    drag = { x: e.clientX, id: e.pointerId, angle }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    angle = drag.angle + ((drag.x - e.clientX) * 5.42) / Math.max(1, canvas.clientWidth)
    invalidate()
  }
  canvas.onlostpointercapture = () => (drag = undefined)
  canvas.ondblclick = () => {
    angle = 0
    invalidate()
  }
  canvas.onkeydown = (e) => {
    if (!['Home', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    angle = e.key === 'Home' ? 0 : angle + (e.key === 'ArrowLeft' ? 0.282 : -0.282)
    invalidate()
  }
  return {
    show(home: Resident | undefined, item: HomeItem) {
      const next = JSON.stringify([home, item.sku])
      if (next === key) return
      key = next
      model?.dispose()
      model = undefined
      canvas.setAttribute('aria-label', item.name + '预览，可拖动或按左右键旋转')
      try {
        studio ??= new Studio()
        model = display(studio, s, home, item)
        invalidate()
      } catch (error) {
        parent.setAttribute('data-basic', '')
        console.warn('暂时无法显示商品模型', error)
      }
    },
    reset() {
      angle = 0
      key = ''
      model?.dispose()
      model = drag = undefined
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(frame)
      model?.dispose()
      model = undefined
      studio?.dispose()
      canvas.remove()
      parent.removeAttribute('data-basic')
    },
  }
}
