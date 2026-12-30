import { Vector3 } from 'three'
import { marketFlight, type MarketTrip } from './market-flight'
import { marketGarden } from './hills-market-garden'
import { type HomeItem, tryItem } from '../../../src/shared/town-decor'
import { furnishings, kits } from '../../../src/shared/town-floor'
import { type Counter, counters, marketHall } from './hills-hall'
import { exhibit, Studio, type Preview } from './hills-preview'
import { furniture } from './hills-placement'
import { roomStructure } from './hills-interior'
import { homeDesign, interiorDesign } from './home-design'
import { Kit } from './kit'
import type { Resident, TownAvatar } from './resident'
import { figureButton, townFigure } from './hills-people'
import type { Surfaces } from './surfaces'

// Each name is a keyboard target. Its hit area follows the display on the
// floor, never the text width, so the model itself is also clickable.
export function showHall(
  parent: HTMLElement,
  s: Surfaces,
  night: boolean,
  enter: (id: Counter) => void,
  trip: MarketTrip,
  arriving: boolean,
) {
  const modal = parent.closest('dialog')!
  const top = modal.querySelector('header')!
  const bottom = modal.querySelector('footer')!
  const canvas = document.createElement('canvas')
  const park = document.createElement('canvas')
  park.className = 'hm-park'
  canvas.setAttribute('aria-hidden', 'true')
  park.setAttribute('aria-hidden', 'true')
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
  let actor: ReturnType<typeof townFigure> | undefined
  let appearance = ''
  let focus = 0, focused = false
  const self = figureButton('market-self', () => {
    if (closing || progress !== 1 || frame || !actor) return
    focused = !focused
    start()
  })
  parent.before(park)
  parent.replaceChildren(canvas, ...signs.map((s) => s.button), self.button)
  let studio: Studio | undefined, model: Preview | undefined, garden: Preview | undefined
  let progress = arriving && !trip.reduced.matches ? 0 : 1
  let last = 0, frame = 0
  let closing: (() => void) | undefined
  const draw = () => {
    const w = parent.clientWidth, h = parent.clientHeight
    if (!model || !garden || !studio || !w || !h) return
    const compact = w < 575
    const header = top.offsetHeight, footer = bottom.offsetHeight
    const available = Math.max(216, h - header - footer - 8)
    const scale = Math.min(w / (compact ? 17.95 : 19.8), available / (compact ? 13.7 : 12.9))
    const shot = marketFlight(progress, trip.origin(), { x: 0, y: (header - footer) / 2, pixels: scale }, compact)
    // Zoom and pan from the current lens. The foreground and the park
    // behind it must move together even as the right sidebar resizes.
    const t = focus * focus * (3 - 2 * focus)
    const offset = actor && t ? actor.center().sub(new Vector3(...model.focus!)).multiplyScalar(t) : undefined
    if (offset) {
      shot.pixels *= (Math.min(w / 5.1, available / 4.75) / scale) ** t
      shot.pitch += (0.374 - shot.pitch) * t
      shot.controls *= 1 - t
    }
    actor?.update(trip.reduced.matches ? 0 : progress * 1.23 + focus * 0.63)
    trip.track(shot)
    modal.style.setProperty('--hall-tools', String(progress === 1 ? 1 : shot.controls))
    parent.toggleAttribute('data-focused', focus > 0 || focused)
    modal.style.setProperty('--garden', String(shot.park))
    canvas.style.opacity = String(shot.hall)
    if (shot.park > 0) studio.paint(park, garden, shot.yaw, shot.pitch, 1, offset, shot)
    if (!shot.hall) return
    studio.paint(canvas, model, shot.yaw, shot.pitch, 1, offset, shot)
    self.place(progress === 1 && !closing ? actor?.bounds(studio.camera, w, h) : undefined, focused)
    if (!shot.controls) return
    const point = (x: number, y: number, z: number) => {
      const p = new Vector3(x, y, z).project(studio!.camera)
      return { left: ((p.x + 1) * w) / 2, top: ((1 - p.y) * h) / 2 }
    }
    for (const { x, z, button, label } of signs) {
      const foot = point(x, 0.057, z + (z < 0 ? 1.23 : 2.06))
      const head = point(x, 1.138, z - 1.615)
      const width = Math.min(4.971 * shot.pixels, w / 3.03)
      button.style.left = foot.left - width / 2 + 'px'
      button.style.width = width + 'px'
      button.style.top = head.top + 'px'
      button.style.height = foot.top - head.top + label.offsetHeight * 0.5 + 'px'
    }
  }
  function animate(now: number) {
    frame = 0
    const delta = last ? Math.max(0, Math.min(68, now - last)) : 0
    last = now
    const snap = trip.reduced.matches || document.hidden
    focus = snap ? Number(focused) : Math.min(1, Math.max(0, focus + delta / (focused ? 630 : -630)))
    if (!focus) progress = snap ? Number(!closing)
      : Math.min(1, Math.max(0, progress + delta / (closing ? -810 : 1230)))
    draw()
    if (focus !== Number(focused) || (closing ? progress > 0 : progress < 1)) frame = requestAnimationFrame(animate)
    else {
      parent.inert = false
      modal.removeAttribute('data-travelling')
      closing?.()
    }
  }
  function start() {
    parent.inert = true
    modal.toggleAttribute('data-travelling', progress !== 1 || !!closing)
    if (!frame) {
      last = 0
      frame = requestAnimationFrame(animate)
    }
  }
  const observer = new ResizeObserver(() => { if (!frame) draw() })
  try {
    studio = new Studio(night)
    model = marketHall(s, night)
    garden = marketGarden(night)
    observer.observe(parent)
    observer.observe(top)
    observer.observe(bottom)
    if (progress === 1) draw()
    else {
      modal.style.setProperty('--hall-tools', '0')
      modal.style.setProperty('--garden', '0')
      start()
    }
  } catch (e) {
    canvas.hidden = park.hidden = true
    parent.setAttribute('data-basic', '')
    console.warn('市场暂时使用柜台列表', e)
  }
  return {
    park: () => studio?.park(),
    viewer(person?: TownAvatar) {
      const key = person ? JSON.stringify([person.id, person.character, person.appearance]) : ''
      if (!studio || !model || !garden || closing || appearance === key) return
      appearance = key
      actor?.dispose()
      // The front aisle is clear of both the signs and their display cases.
      actor = person ? townFigure(person, -2.67, 3.71, 0.48) : undefined
      if (actor) model.root.add(actor.mesh)
      else {
        focused = false
        focus = 0
      }
      if (!frame && !parent.hidden) draw()
    },
    retreat(done: () => void) {
      if (closing) return
      if (!model || !garden || !studio || trip.reduced.matches || document.hidden || !progress) return done()
      focused = false
      closing = done
      start()
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      trip.track()
      actor?.dispose()
      actor = undefined
      parent.removeAttribute('data-focused')
      garden?.dispose()
      model?.dispose()
      studio?.dispose()
      garden = model = studio = undefined
      modal.style.removeProperty('--hall-tools')
      modal.removeAttribute('data-travelling')
      park.remove()
      canvas.width = canvas.height = park.width = park.height = 1
      modal.style.removeProperty('--garden')
      parent.inert = false
      parent.removeAttribute('data-basic')
      parent.replaceChildren()
    },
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
    park: () => studio?.park(),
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
      canvas.width = canvas.height = 1
      parent.removeAttribute('data-basic')
    },
  }
}
