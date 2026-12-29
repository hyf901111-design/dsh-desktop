import * as T from 'three'
import { monitors, screenPose } from './kit'
import type { Computer, Stop, OfficeStop } from './computer'
import { computerDistance } from './camera-travel'
import type { Tour } from './camera'
import type { Identity } from './identity'
import type { Surfaces } from './surfaces'
import { deskLabel } from '../tools/seating.mjs'

// The office is built in world coordinates. A single instanced layer lights
// up the assigned monitors, without rebuilding the furniture on seat changes.
export function officeComputers(
  scene: T.Scene,
  surfaces: Surfaces,
  select: (index: number, event: MouseEvent) => void,
) {
  const screens = scene.children.flatMap(monitors)
  const panels = new T.InstancedMesh(new T.PlaneGeometry(), surfaces.computer, screens.length)
  panels.frustumCulled = false
  panels.count = 0
  scene.add(panels)
  const projection = new T.Matrix4()
  const last = new T.Matrix4()
  const m = new T.Matrix4()
  const corners = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()]
  const targets = screens.map(({ desk, matrix }, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.desk = desk
    button.hidden = true
    button.setAttribute('aria-haspopup', 'dialog')
    const target = {
      desk,
      index,
      matrix,
      button,
      person: undefined as Identity | undefined,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      depth: 0,
    }
    button.onclick = (event) => select(index, event)
    return target
  })
  const group = document.createElement('div')
  group.id = 'office-computers'
  group.hidden = true
  document.querySelector('main')!.append(group)
  let width = 0,
    height = 0
  let changed = true
  let active: (typeof targets)[number] | undefined
  function highlight(target?: typeof active) {
    if (active === target) return
    active?.button.removeAttribute('data-lit')
    active = target
    active?.button.setAttribute('data-lit', '')
  }
  function assign(people: Identity[]) {
    const occupants = new Map(people.filter((p) => p.deskId && !p.visiting).map((p) => [p.deskId, p]))
    for (const t of targets) {
      const person = occupants.get(t.desk)
      if (t.person?.id !== person?.id) changed = true
      t.person = person
      if (!person) {
        t.button.remove()
        continue
      }
      t.button.setAttribute('aria-label', (person.owner || person.name) + '的电脑 · ' + deskLabel(t.desk))
      if (!t.button.isConnected) group.append(t.button)
    }
    if (changed) {
      // Rebuild also when a preceding assignment was removed.
      panels.count = 0
      for (const t of targets)
        if (t.person)
          panels.setMatrixAt(panels.count++, t.matrix.clone().multiply(new T.Matrix4().makeTranslation(0, 0, 0.001)))
      panels.instanceMatrix.needsUpdate = true
      highlight()
    }
  }
  function place(camera: T.Camera | undefined, w: number, h: number) {
    if (group.hidden !== !camera) group.hidden = !camera
    if (!camera) return highlight()
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (!changed && w === width && h === height && last.equals(projection)) return
    width = w
    height = h
    changed = false
    last.copy(projection)
    highlight()
    for (const t of targets) {
      if (!t.person) continue
      m.multiplyMatrices(projection, t.matrix)
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity
      for (const [i, corner] of corners.entries()) {
        corner.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, 0).applyMatrix4(m)
        left = Math.min(left, corner.x)
        top = Math.min(top, corner.y)
        right = Math.max(right, corner.x)
        bottom = Math.max(bottom, corner.y)
      }
      t.depth = m.elements[14] / m.elements[15]
      t.x = w * (0.5 + (left + right) / 4)
      t.y = h * (0.5 - (top + bottom) / 4)
      t.w = ((right - left) * w) / 2
      t.h = ((bottom - top) * h) / 2
      t.button.hidden = corners.some((p) => Math.abs(p.z) > 1) || t.x < 0 || t.y < 0 || t.x > w || t.y > h
      if (!t.button.hidden)
        Object.assign(t.button.style, {
          left: t.x + 'px',
          top: t.y + 'px',
          width: t.w + 'px',
          height: t.h + 'px',
        })
    }
  }
  function pick(x: number, y: number, click: MouseEvent | undefined, foreground = Infinity) {
    let match: typeof active,
      best = Infinity
    if (x >= 0 && !group.hidden)
      for (const t of targets) {
        if (!t.person || t.button.hidden || foreground <= t.depth) continue
        const dx = Math.abs(x - t.x),
          dy = Math.abs(y - t.y)
        const a = Math.max(9, t.w / 2 + 2)
        const b = Math.max(8, t.h / 2 + 2)
        const score = (dx / a) ** 2 + (dy / b) ** 2 + t.depth
        if (dx <= a && dy <= b && score < best) {
          match = t
          best = score
        }
      }
    highlight(click ? undefined : match)
    if (match && click) select(match.index, click)
    return !!match
  }
  function restore(saved: Stop & OfficeStop, tour: Tour) {
    const target = targets[saved.index]
    if (target?.desk === saved.desk && target.person?.id === saved.id) tour.restoreBookmark(saved.view)
    else tour.landAt()
  }
  function open(index: number, tour: Tour, computer: Computer, event: MouseEvent) {
    const target = targets[index]
    if (!target?.person) return
    const stop = { desk: target.desk, index, id: target.person.id, view: tour.bookmark() }
    const { center, normal, yaw, pitch, span, ratio } = screenPose(target.matrix)
    const { x, y, z } = center.addScaledVector(normal, computerDistance)
    if (
      !computer.open(event, stop, ratio, () => {
        tour.visit.restoreWalk(stop.view.walk)
        tour.requestFrame()
      })
    )
      return
    tour.endFollow(false)
    tour.visit.atDesk(
      { x, y, z, yaw, pitch },
      (aspect) => T.MathUtils.radToDeg(2 * Math.atan(span(aspect) / (2 * computerDistance))),
      'computer',
    )
  }
  return { assign, place, pick, open, restore }
}
