import { Vector3, type Camera } from 'three'
import { model } from './figure'
import { animate } from './motion'
import type { TownAvatar } from './resident'

// Keep visual placement and hit testing on the same rig, including the
// containing building's rotation and scale. Nothing here changes presence.
export function townFigure(person: TownAvatar, x: number, z: number, yaw: number) {
  const { actor, rig, style, dispose } = model(person)
  const { mesh } = rig
  Object.assign(actor.pose, { x, z, yaw })
  const update = (seconds: number) => animate(rig, style, actor, seconds)
  update(0)
  return {
    mesh,
    update,
    dispose,
    center: () => mesh.localToWorld(new Vector3(0, 0.97 * (style.height ?? 1), 0)),
    bounds(camera: Camera, w: number, h: number) {
      const foot = mesh.getWorldPosition(new Vector3()).project(camera)
      const head = mesh.localToWorld(rig.face.position.clone()).project(camera)
      const scale = mesh.getWorldScale(new Vector3()).y * camera.projectionMatrix.elements[5]! * h / 2
      const top = (1 - head.y) * h / 2 - scale * 0.4
      const bottom = (1 - foot.y) * h / 2 + scale * 0.12
      return {
        x: (head.x + foot.x + 2) * w / 4,
        y: (top + bottom) / 2,
        width: Math.max(27, scale * 0.81),
        height: Math.max(32, bottom - top),
      }
    },
  }
}

type Bounds = ReturnType<ReturnType<typeof townFigure>['bounds']>

export function figureButton(id: string, press?: (event: MouseEvent) => void) {
  const button = document.createElement('button')
  button.id = id
  button.type = 'button'
  button.className = 'town-figure'
  button.hidden = true
  if (press) button.onclick = press
  return {
    button,
    place(box?: Bounds, focused = false, owner?: string) {
      button.hidden = !box
      if (!box) return
      const label = owner ? '与' + owner + '的分身对话' : focused ? '取消聚焦我的分身' : '聚焦我的分身'
      button.setAttribute('aria-label', label)
      if (!owner) button.setAttribute('aria-pressed', String(focused))
      Object.assign(button.style, {
        left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px',
      })
    },
  }
}
