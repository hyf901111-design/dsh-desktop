import type { HillsStage } from './hills-stage'
import type { Parcel } from './hills-park'
import { address } from '../tools/home-lots.mjs'

type Subject = Parcel | 'market'

// Use the same two fixed views as the four public buildings. While a pointer
// reverses, the CSS transition can continue from the displayed opacity.
export function porch(button: HTMLButtonElement, modal: HTMLDialogElement) {
  const town = button.closest<HTMLElement>('#venue-home')!
  const name = document.createElement('div')
  name.id = 'hill-name'
  name.hidden = true
  name.setAttribute('aria-hidden', 'true')
  town.append(name)
  const layers = new Map<Subject, HTMLCanvasElement>()
  const removals = new Map<HTMLCanvasElement, number>()
  let current: Subject | undefined
  let host: HTMLElement | undefined
  let timer = 0
  function discard(layer: HTMLCanvasElement) {
    layer.remove()
    layer.width = layer.height = 1
  }
  function leave() {
    clearTimeout(timer)
    if (!current) return
    const p = current
    current = undefined
    host?.removeAttribute('data-preview')
    host = undefined
    name.hidden = true
    name.textContent = ''
    const layer = layers.get(p)
    if (!layer) return
    layer.removeAttribute('data-open')
    removals.set(
      layer,
      window.setTimeout(() => {
        removals.delete(layer)
        if (!layer.hasAttribute('data-open') && layers.get(p) === layer) {
          discard(layer)
          layers.delete(p)
        }
      }, 300),
    )
  }
  function reset() {
    leave()
    for (const layer of layers.values()) discard(layer)
    layers.clear()
    for (const timeout of removals.values()) clearTimeout(timeout)
    removals.clear()
  }
  function show(stage: HillsStage, p: Subject, far: boolean, tile?: HTMLElement) {
    if (current === p) return
    leave()
    current = p
    const parent = tile ?? (far ? button : modal)
    host = parent
    if (far) {
      const rect = parent.getBoundingClientRect()
      const pos = tile ? undefined : p === 'market' ? stage.workshopPoint() : stage.project(p.center, p.design.height)
      name.textContent = p === 'market' ? '市场' : p.home.owner + ' · ' + address(p.home.lot) + ' 号'
      name.hidden = false
      const pad = name.offsetWidth / 2 + 8
      const x = rect.left + rect.width * (pos ? pos.x / stage.width : 0.5)
      const y = rect.top + rect.height * (pos ? pos.y / stage.height : 0.19)
      name.style.left = Math.max(pad, Math.min(town.clientWidth - pad, x)) + 'px'
      name.style.top = Math.max(name.offsetHeight + 6, y - 7) + 'px'
    }
    parent.setAttribute('data-preview', '')
    const previous = layers.get(p)
    if (previous) {
      clearTimeout(removals.get(previous))
      removals.delete(previous)
      previous.setAttribute('data-open', '')
      return
    }
    timer = window.setTimeout(() => {
      if (current !== p || document.hidden || modal.open === far || stage.currentParcel || stage.moving) return leave()
      const layer = document.createElement('canvas')
      layer.className = 'hill-patch'
      layer.setAttribute('aria-hidden', 'true')
      if (tile && p !== 'market') {
        stage.drawRoofs([{ parcel: p, canvas: layer }], true)
      } else if (
        !stage.preview(
          p,
          layer,
          far ? (button.querySelector<HTMLCanvasElement>('canvas[data-ready]') ?? undefined) : undefined,
        )
      )
        return leave()
      layers.set(p, layer)
      ;(far ? parent : stage.canvas.parentElement!).append(layer)
      // Establish the closed state before starting the same transition on
      // the first hover as on subsequent hovers.
      void layer.offsetWidth
      layer.setAttribute('data-open', '')
    }, 55)
  }
  function pick(stage: HillsStage, e: PointerEvent) {
    const r = button.getBoundingClientRect()
    const p = stage.pick(
      ((e.clientX - r.left) * stage.width) / r.width,
      ((e.clientY - r.top) * stage.height) / r.height,
    )
    return typeof p === 'object' ? p : undefined
  }
  function hover(stage: HillsStage | undefined, e: PointerEvent) {
    if (!stage || e.buttons || e.pointerType === 'touch' || !e.isPrimary || modal.open) return leave()
    const p = pick(stage, e)
    if (!p) return leave()
    show(stage, p, true)
  }
  function revealed(p: Parcel) {
    const layer = layers.get(p)
    return layer ? Number.parseFloat(getComputedStyle(layer).opacity) || 0 : 0
  }
  return { show, leave, reset, hover, pick, revealed }
}
