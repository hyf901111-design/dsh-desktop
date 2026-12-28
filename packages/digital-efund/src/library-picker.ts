import * as T from 'three'
import { stacks, information, displayStand, uploadTray } from './library-targets'

const ray = new T.Raycaster()
const point = new T.Vector3()
const cursor = new T.Vector2()
// The book and the drop tray have distinct hit areas, including from the
// reverse view. Keep the small tray easy to target in the room overview.
const cases = [...stacks, { ...information, slot: displayStand.slot, height: 1.09 },
  { ...information, slot: displayStand.slot, width: 2.24, depth: 1.26, height: 1.772 },
  { slot: information.slot, x: information.x + uploadTray.x, z: information.z + uploadTray.z,
    width: 1.04, depth: 1.095, height: uploadTray.y + 0.55 },
].map(bank => ({
  slot: bank.slot,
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
  let slot: number | undefined
  for (const bank of cases) {
    if (!rearVisible && bank.slot >= 4) continue
    if (!ray.ray.intersectBox(bank.box, point)) continue
    const distance = point.distanceToSquared(ray.ray.origin)
    if (distance < closest) {
      slot = bank.slot
      closest = distance
    }
  }
  if (ray.ray.intersectSphere(stand, point) && point.distanceToSquared(ray.ray.origin) < closest) return displayStand.slot
  return slot
}

export function libraryPicker(open: (index: number) => void, canvas: HTMLElement, signal: AbortSignal) {
  const hide = () => { delete canvas.dataset.libraryShelf }
  signal.addEventListener('abort', hide, { once: true })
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
      canvas.dataset.libraryShelf = String(index)
    }
    return true
  }
}
