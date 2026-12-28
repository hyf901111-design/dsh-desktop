import type { HillsStage } from './hills-stage'
import type { Parcel } from './hills-park'
import { address } from '../tools/home-lots.mjs'

// The floating detail is a camera view of the same room, never an address
// lookup or a visit. It cannot receive input or trigger the study bridge.
export function porch(button: HTMLButtonElement, modal: HTMLDialogElement) {
  const town = button.closest<HTMLElement>('#venue-home')!
  const patch = document.createElement('canvas')
  patch.className = 'hill-patch'
  patch.setAttribute('aria-hidden', 'true')
  button.append(patch)
  const card = document.createElement('div')
  card.className = 'hill-portrait'
  card.hidden = true
  const picture = document.createElement('canvas')
  const name = document.createElement('strong')
  const lot = document.createElement('span')
  card.append(picture, name, lot)
  card.setAttribute('aria-hidden', 'true')
  let last: Parcel | undefined
  let active: HillsStage | undefined
  let timer = 0
  function leave() {
    clearTimeout(timer)
    active?.closePreview()
    active = last = undefined
    button.removeAttribute('data-preview')
    modal.removeAttribute('data-preview')
    patch.style.opacity = '0'
    card.hidden = true
    card.remove()
    name.textContent = lot.textContent = ''
    picture.width = 1
  }
  function reset() {
    leave()
    patch.width = 1
  }
  function show(stage: HillsStage, p: Parcel, far: boolean) {
    if (active === stage && last === p) return
    leave()
    last = p
    active = stage
    timer = window.setTimeout(() => {
      if (last !== p || document.hidden || modal.open === far || stage.currentParcel || stage.moving) return leave()
      const parent = far ? town : modal
      const rect = (far ? button : stage.canvas).getBoundingClientRect()
      const pos = stage.project(p.center, p.design.height)
      const x = rect.left + (far ? (pos.x * rect.width) / stage.canvas.width : pos.x)
      const y = rect.top + (far ? (pos.y * rect.height) / stage.canvas.height : pos.y)
      // When zoomed into a front garden the actual room is already
      // readable. Use a window into the room for a distant or rear view.
      const inset = far || rect.height / stage.span < 22 || stage.fromBack(p)
      if (!stage.preview(p, inset ? picture : undefined, far ? patch : undefined)) return leave()
      ;(far ? button : modal).setAttribute('data-preview', '')
      if (far) patch.style.opacity = '1'
      if (!inset) return
      name.textContent = p.home.owner
      lot.textContent = address(p.home.lot) + ' 号'
      parent.append(card)
      card.hidden = false
      const w = card.offsetWidth
      const h = card.offsetHeight
      const clamp = (v: number, max: number) => Math.max(8, Math.min(max - 8, v))
      const gap = far ? 13 : 40
      const room = far ? 0 : 44
      let left = x - w / 2
      let top = y - h - gap
      if (top < room + 8) {
        const offset = far ? 18 : Math.min(138, (6 * rect.height) / stage.span)
        left = x < parent.clientWidth / 2 ? x + offset : x - w - offset
        top = y - h / 3
        if (left < 8 || left + w > parent.clientWidth - 8) {
          left = x - w / 2
          top = y + (far ? 18 : (10 * rect.height) / stage.span)
        }
      }
      card.style.left = clamp(left, parent.clientWidth - w) + 'px'
      card.style.top = clamp(top, parent.clientHeight - h) + 'px'
    }, 145)
  }
  function hover(stage: HillsStage | undefined, e: PointerEvent) {
    if (!stage || e.buttons || e.pointerType === 'touch' || !e.isPrimary || modal.open) return leave()
    const r = button.getBoundingClientRect()
    const p = stage.pick(
      ((e.clientX - r.left) * stage.canvas.width) / r.width,
      ((e.clientY - r.top) * stage.canvas.height) / r.height,
    )
    if (typeof p !== 'object') return leave()
    show(stage, p, true)
  }
  return { leave, reset, show, hover }
}
