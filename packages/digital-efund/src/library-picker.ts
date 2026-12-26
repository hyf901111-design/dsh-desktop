import * as T from 'three'
import { knowledgeSharedCategories } from '../../../src/shared/knowledge-library'
import { stacks, information, displayStand } from './library-plan'

const ray = new T.Raycaster()
const point = new T.Vector3()
const cursor = new T.Vector2()
const cases = [...stacks, { ...information, category: -1 }].map(bank => ({
  category: bank.category,
  box: new T.Box3().setFromCenterAndSize(
    new T.Vector3(bank.x, bank.height / 2, bank.z),
    new T.Vector3(bank.width, bank.height, bank.depth),
  ),
}))
const stand = new T.Sphere(new T.Vector3(displayStand.x, 0.56, displayStand.z), displayStand.radius)

// Share the dimensions of the physical shelves and skip the cut-away book wall.
export function shelfAt(camera: T.Camera, x: number, y: number, rearVisible: boolean) {
  ray.setFromCamera(cursor.set(x, y), camera)
  let closest = Infinity
  let category: number | undefined
  for (const bank of cases) {
    if (!rearVisible && bank.category >= 4) continue
    if (!ray.ray.intersectBox(bank.box, point)) continue
    const distance = point.distanceToSquared(ray.ray.origin)
    if (distance < closest) {
      category = bank.category
      closest = distance
    }
  }
  if (ray.ray.intersectSphere(stand, point) && point.distanceToSquared(ray.ray.origin) < closest) return -1
  return category
}

export function libraryPicker(open: (index: number) => void, canvas: HTMLElement, signal: AbortSignal) {
  const tip = document.createElement('div')
  tip.id = 'library-shelf'
  tip.hidden = true
  document.body.append(tip)
  const hide = () => { tip.hidden = true }
  signal.addEventListener('abort', () => tip.remove(), { once: true })
  canvas.addEventListener('wheel', hide, { signal, passive: true })
  canvas.addEventListener('pointerdown', hide, { signal })
  window.addEventListener('blur', hide, { signal })
  window.addEventListener('odyssey:venue-home-opened', hide, { signal })
  return (camera: T.Camera, x: number, y: number, select: boolean, rearVisible: boolean) => {
    const index = x < 0 ? undefined : shelfAt(camera, 2*x / canvas.clientWidth - 1, 1 - 2*y / canvas.clientHeight, rearVisible)
    if (index === undefined) { hide(); return false }
    if (select) {
      hide()
      open(index)
    } else {
      tip.textContent = knowledgeSharedCategories[index] ?? '公共知识库'
      tip.style.left = Math.max(60, Math.min(x, innerWidth - 60)) + 'px'
      tip.style.top = (y > 57 ? y - 44 : y + 20) + 'px'
      tip.hidden = false
    }
    return true
  }
}
