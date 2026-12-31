import * as T from 'three'
import { deskLabel } from '../tools/seating.mjs'
import { desks, deskFrames } from './layout'
import type { Presence } from './venue-switch'

// Keep panning and orbiting on the canvas. Each keyboard button sits over
// the corresponding chair. Pointer taps use the same world-space positions.
export function flexDesks(
  move: (event: MouseEvent, desk: string | null) => Promise<void>,
  use: (event: MouseEvent, desk: string) => void,
) {
  const root = document.createElement('div')
  root.id = 'office-flex-desks'
  root.hidden = true
  const bar = document.createElement('div')
  bar.id = 'office-flex-status'
  bar.hidden = true
  const info = document.createElement('span')
  info.setAttribute('role', 'status')
  const enter = document.createElement('button')
  enter.id = 'office-use-desk'
  enter.type = 'button'
  enter.textContent = '使用电脑'
  const leave = document.createElement('button')
  leave.id = 'office-leave-desk'
  leave.type = 'button'
  leave.textContent = '离座'
  bar.append(info, enter, leave)
  document.querySelector('main')!.append(root, bar)

  const vector = new T.Vector3()
  const ray = new T.Raycaster()
  const mouse = new T.Vector2()
  const projection = new T.Matrix4()
  const previous = new T.Matrix4()
  const box = (x: number, z: number, y: number, w: number, h: number, d: number) =>
    new T.Box3().setFromCenterAndSize(new T.Vector3(x, y, z), new T.Vector3(w, h, d))
  const places = desks.map(({ id, x, z, yaw }, index) => {
    const top = deskFrames[index]!
    const across = Math.abs(Math.sin(yaw)) > .5
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.desk = id
    button.onclick = event => void select(event, id)
    return {
      id, button, center: new T.Vector3(x, .79, z),
      chair: box(x, z, .72, .65, .72, .66),
      table: box(top.x, top.z, .91, across ? .78 : top.width - .12, .35, across ? top.width - .12 : .78),
    }
  })
  let current: string | undefined, pending = false, error = ''
  let width = 0, height = 0, enabled = false
  let available = new Set<string>()
  let active: HTMLButtonElement | undefined
  function highlight(button?: HTMLButtonElement) {
    if (active === button) return
    active?.removeAttribute('data-lit')
    active = button
    active?.setAttribute('data-lit', '')
  }
  function status() {
    info.textContent = pending ? '正在确认…' : error || (current ? '临时工位 ' + deskLabel(current)
      : available.size ? '点击空位入座' : '暂无空位')
    leave.hidden = enter.hidden = !current || pending
    if (current) enter.dataset.occupied = current
    else delete enter.dataset.occupied
  }
  async function select(event: MouseEvent, desk: string | null) {
    if (pending || bar.hidden || !event.isTrusted || (desk ? !available.has(desk) : !current)) return
    pending = true
    error = ''
    highlight()
    try {
      // The host must see the original, visible control when it validates
      // this gesture. Only replace it with the pending state afterwards.
      const result = move(event, desk)
      status()
      await result
    } catch (reason) {
      error = reason instanceof Error ? reason.message : '工位已变化，请重试'
    } finally {
      pending = false
      status()
    }
  }
  leave.onclick = event => void select(event, null)
  enter.onclick = event => { if (current && !pending) use(event, current) }

  function assign(flex?: Presence['flex']) {
    if (!enabled && !flex) return
    const free = new Set<string>(flex?.available)
    if (enabled === !!flex && current === flex?.current && available.size === free.size &&
        [...available].every(id => free.has(id))) return
    highlight()
    error = ''
    enabled = !!flex
    available = free
    current = flex?.current
    for (const p of places) {
      if (!available.has(p.id)) { p.button.remove(); continue }
      const label = (current ? '换到 ' : '坐到 ') + deskLabel(p.id) + ' 工位'
      p.button.setAttribute('aria-label', label)
      if (!p.button.isConnected) root.append(p.button)
    }
    width = 0
    status()
  }
  function place(camera: T.Camera | undefined, w: number, h: number) {
    const hidden = !camera || !enabled
    if (bar.hidden !== hidden) bar.hidden = root.hidden = hidden
    if (!camera || !enabled) return highlight()
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (width === w && height === h && previous.equals(projection)) return
    previous.copy(projection)
    width = w
    height = h
    highlight()
    for (const p of places) {
      if (!available.has(p.id)) continue
      const { x, y, z } = vector.copy(p.center).applyMatrix4(projection)
      p.button.hidden = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1
      if (p.button.hidden) continue
      p.button.style.left = ((x + 1) * w / 2) + 'px'
      p.button.style.top = ((1 - y) * h / 2) + 'px'
    }
  }
  function pick(camera: T.Camera, x: number, y: number, event?: MouseEvent) {
    if (x < 0 || root.hidden || pending || !available.size || !width || !height) {
      highlight()
      return false
    }
    ray.setFromCamera(mouse.set(2 * x / width - 1, 1 - 2 * y / height), camera)
    let target: typeof places[number] | undefined
    let distance = Infinity
    // Include occupied seats as occluders, even when the reservation holder
    // is elsewhere. Never select a desk behind the one under the pointer.
    for (const p of places) {
      for (const shape of [p.chair, p.table]) {
        if (!ray.ray.intersectBox(shape, vector)) continue
        const d = ray.ray.origin.distanceToSquared(vector)
        if (d < distance) { distance = d; target = p }
      }
    }
    if (target && !available.has(target.id)) target = undefined
    highlight(event ? undefined : target?.button)
    if (event && target) void select(event, target.id)
    return !!target
  }
  return { assign, place, pick, highlight, get pending() { return pending } }
}
