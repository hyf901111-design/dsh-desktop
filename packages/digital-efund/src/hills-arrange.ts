import * as T from 'three'
import { columns, rows, fits, footprint, type Piece, type FloorPlan, type Award } from '../../../src/shared/town-floor'
import { type HomeDesign } from './home-design'
import { furniture, partition, placement } from './hills-placement'
import { Kit } from './kit'
import { roomStructure } from './hills-interior'
import { disposeScene } from './hills-kit'
import type { Surfaces } from './surfaces'
import { Studio, exhibit } from './hills-preview'

// Move one batch at a time. Grid and door stay fixed. The same bounds are
// validated by the worker, including when a partition rotates by 90 degrees.
export function arrange(
  canvas: HTMLCanvasElement,
  studio: Studio,
  s: Surfaces,
  d: HomeDesign,
  actions: {
    select: (i: number) => void
    move: (i: number, p: Piece) => void
  },
) {
  const projection = new T.Group(),
    objects = new T.Group()
  const base = roomStructure(d, s, false, { pieces: [], display: [] }, [], true)
  // A 16 x 12 floor has 17 vertical and 13 horizontal lines.
  const coords: number[] = []
  for (let i = 0; i <= columns; i++) {
    const x = d.width * (i / columns - 0.5)
    coords.push(x, 0.023, -d.depth / 2, x, 0.023, d.depth / 2)
  }
  for (let i = 0; i <= rows; i++) {
    const z = d.depth * (i / rows - 0.5)
    coords.push(-d.width / 2, 0.023, z, d.width / 2, 0.023, z)
  }
  const lines = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0x493a2f, transparent: true, opacity: 0.28 }),
  )
  lines.geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  const mat = new T.MeshBasicMaterial({
    color: 0x487dff,
    transparent: true,
    opacity: 0.34,
    depthTest: false,
    depthWrite: false,
  })
  const focus = new T.Mesh(new T.BoxGeometry(1, 0.02, 1), mat)
  focus.renderOrder = 9
  const corners = new T.LineSegments(
    new T.EdgesGeometry(focus.geometry),
    new T.LineBasicMaterial({ depthTest: false, depthWrite: false, transparent: true }),
  )
  corners.renderOrder = 10
  focus.add(corners)
  projection.add(base, lines, objects, focus)
  const box = exhibit(projection, d.width * 1.12, d.depth * 1.301, 0.629, 1.001, 0)
  const camera = studio.camera.clone()
  const ray = new T.Raycaster(),
    ground = new T.Plane(new T.Vector3(0, 1, 0), 0)
  let plan: FloorPlan = { pieces: [], display: [] },
    selected = -1,
    axis = false,
    frame = 0
  let drag: { id: number; index: number; x: number; z: number; current?: Piece; origin: T.Vector2 } | undefined
  function paint() {
    frame = 0
    if (canvas.isConnected && canvas.clientWidth) {
      studio.paint(canvas, box, 0, axis ? 1.569 : 1.001)
      camera.copy(studio.camera)
    }
  }
  function redraw() {
    if (!frame) frame = requestAnimationFrame(paint)
  }
  function mark(p?: Piece, valid = true) {
    focus.visible = !!p
    if (p) {
      const { x, z, w, h } = placement(p, d)
      focus.position.set(x, 0.049, z)
      focus.scale.set(w, 1, h)
      mat.color.set(valid ? 0x689ff5 : 0xe65745)
      corners.material.color.set(valid ? 0x488bf4 : 0xe24037)
    }
    redraw()
  }
  const locate = (node: T.Object3D, p: Piece) => {
    const { x, z, scale, yaw } = placement(p, d)
    node.position.set(x, 0, z)
    node.scale.setScalar(partition(p.kind) ? 1 : scale)
    node.rotation.y = yaw
  }
  function refresh(next: FloorPlan, awards: Award[], index: number) {
    drag = undefined
    plan = next
    selected = index
    disposeScene(objects)
    objects.clear()
    projection.add(objects)
    delete canvas.dataset.moving
    for (const [i, p] of plan.pieces.entries()) {
      const model = Kit.build('item', s, (k) => furniture(k, d, p.kind, plan, awards, placement(p, d).length))
      locate(model, p)
      model.userData.index = i
      objects.add(model)
    }
    mark(plan.pieces[index])
    redraw()
  }
  function point(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2(((e.clientX - rect.left) * 2) / rect.width - 1, 1 - ((e.clientY - rect.top) * 2) / rect.height),
      camera,
    )
    const world = ray.ray.intersectPlane(ground, new T.Vector3())
    if (world) return { x: (world.x / d.width + 0.5) * columns, z: (world.z / d.depth + 0.5) * rows }
  }
  function hit(x: number, z: number) {
    for (const target of ray.intersectObjects(objects.children, true)) {
      if ((target.object as T.Mesh).material === s.contact || (target.object as T.Mesh).material === s.halo) continue
      const index = target.object.parent?.userData.index
      if (typeof index === 'number') return index
    }
    return plan.pieces.findIndex((p) => {
      const { w, h } = footprint(p)
      return x >= p.x && x < p.x + w && z >= p.y && z < p.y + h
    })
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary || drag) return
    const q = point(e)
    if (!q) return
    e.preventDefault()
    const index = hit(q.x, q.z)
    if (index === -1 && selected >= 0 && q.x >= 0 && q.z >= 0 && q.x < columns && q.z < rows) {
      const p = plan.pieces[selected]!,
        { w, h } = footprint(p)
      actions.move(selected, { ...p, x: Math.round(q.x - w / 2), y: Math.round(q.z - h / 2) })
      return
    }
    selected = index
    actions.select(index)
    mark(plan.pieces[index])
    const p = plan.pieces[index]
    if (!p) return
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, index, x: q.x - p.x, z: q.z - p.y, origin: new T.Vector2(e.clientX, e.clientY) }
    canvas.dataset.moving = ''
  }
  canvas.onpointermove = (e) => {
    const q = point(e)
    if (
      !q ||
      !drag ||
      drag.id !== e.pointerId ||
      (!drag.current && drag.origin.distanceTo(new T.Vector2(e.clientX, e.clientY)) < 3)
    )
      return
    const i = drag.index
    const current = { ...plan.pieces[i]!, x: Math.round(q.x - drag.x), y: Math.round(q.z - drag.z) }
    drag.current = current
    locate(objects.children[i]!, current)
    mark(current, fits(current, plan.pieces, i))
  }
  function finish(commit: boolean) {
    const before = drag
    drag = undefined
    delete canvas.dataset.moving
    if (!before) return
    const { current, index } = before
    if (objects.children[index] && plan.pieces[index]) {
      locate(objects.children[index]!, plan.pieces[index]!)
      mark(plan.pieces[index])
    }
    if (commit && current) actions.move(index, current)
  }
  canvas.onpointerup = () => finish(true)
  canvas.onlostpointercapture = canvas.onpointercancel = () => finish(false)
  const resize = new ResizeObserver(redraw)
  resize.observe(canvas)
  return {
    refresh,
    paint,
    top(state: boolean) {
      axis = state
      redraw()
    },
    select(i: number) {
      selected = i
      mark(plan.pieces[i])
    },
    dispose() {
      resize.disconnect()
      cancelAnimationFrame(frame)
      canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointerup =
        canvas.onpointercancel =
        canvas.onlostpointercapture =
          null
      lines.geometry.dispose()
      lines.material.dispose()
      corners.geometry.dispose()
      corners.material.dispose()
      mat.dispose()
      focus.geometry.dispose()
      disposeScene(base)
      disposeScene(objects)
    },
  }
}
