import * as T from 'three'
import { monitors, screenPose, type Monitor } from './kit'
import { insideMonitor, placeMonitor, projectMonitor, type MonitorOutline } from './monitor-outline'
import { labelComputer, type Computer, type Stop, type OfficeStop } from './computer'
import { computerDistance } from './camera-travel'
import type { Tour } from './camera'
import type { Identity } from './identity'
import type { Surfaces } from './surfaces'

// The office is built in world coordinates. A single instanced layer lights
// up the assigned monitors, without rebuilding the furniture on seat changes.
export function officeComputers(
  scene: T.Scene,
  surfaces: Surfaces,
  select: (index: number, event: MouseEvent) => void,
) {
  const screens: Monitor[] = scene.children.flatMap(monitors)
  const panels = new T.InstancedMesh(new T.PlaneGeometry(), surfaces.computer, screens.length)
  panels.frustumCulled = false
  panels.count = 0
  scene.add(panels)
  const projection = new T.Matrix4()
  const last = new T.Matrix4()
  const targets = screens.map((screen, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.desk = screen.desk
    button.hidden = true
    button.setAttribute('aria-haspopup', 'dialog')
    const target = {
      ...screen,
      index,
      button,
      person: undefined as Identity | undefined,
      outline: undefined as MonitorOutline | undefined,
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
      labelComputer(t.button, person.owner || person.name)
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
      t.outline = projectMonitor(t, projection, w, h)
      placeMonitor(t.button, t.outline)
    }
  }
  function pick(x: number, y: number, click: MouseEvent | undefined, foreground = Infinity) {
    let match: typeof active,
      best = Infinity
    if (x >= 0 && !group.hidden)
      for (const t of targets) {
        const shape = t.outline
        if (!t.person || !shape || foreground <= shape.depth || best <= shape.depth) continue
        if (insideMonitor(shape, x, y)) {
          match = t
          best = shape.depth
        }
      }
    highlight(click ? undefined : match)
    if (match && click) select(match.index, click)
    return !!match
  }
  function restore(saved: Stop & OfficeStop, tour: Tour) {
    const target = targets[saved.index]
    if (target?.desk === saved.desk && target.person?.id === saved.id) {
      tour.restoreBookmark(saved.view)
      return true
    }
    tour.landAt()
    return false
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
  function finalOutline(index: number, camera: T.Camera) {
    // A desk may have several displays. The hit-test outlines are hidden
    // during travel, so project the selected display again at arrival.
    const screen = targets[index]
    if (!screen) return
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    return projectMonitor(screen, projection, 1, 1)
  }
  function ownMonitor(desk: string) {
    return targets.find(t => t.desk === desk && t.person?.mine)?.index
  }
  return { assign, place, pick, open, restore, finalOutline, ownMonitor }
}
