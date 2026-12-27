import * as T from 'three'
import { facade } from '../tools/community-buildings.mjs'
import type { Surfaces } from './surfaces'
import type { Venue } from './venue-switch'

type Building = Exclude<Venue, 'theater'>
type View = { yaw: number; eye?: boolean }

// Keep the lower storeys, setbacks, steps and planting on screen. Cut the
// upper cladding down to the sill as the eye descends, exposing the room's
// own glass. The opposite eaves stay attached to the visible interior walls.
function section(venue: Building, surfaces: Surfaces, night: boolean) {
  const { model, roof, panels } = facade(venue, surfaces, night, true)
  roof.visible = false
  const cuts = panels.map(({ group, angle, trim }) => {
    const bounds = new T.Box3().setFromObject(group)
    const plane = new T.Plane(new T.Vector3(0, -1, 0))
    group.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return
      // Kit materials are also used by furniture, never clip the shared copy.
      const material = mesh.material.clone()
      material.clippingPlanes = [plane]
      material.clipShadows = true
      mesh.material = material
    })
    return { group, angle, trim, plane, top: bounds.max.y + 0.02, bottom: bounds.min.y - 0.02 }
  })
  return {
    model,
    cut(view: View, progress: number) {
      const open = T.MathUtils.smootherstep(progress, 0, 0.67)
      let mask = 0
      for (const [i, panel] of cuts.entries()) {
        const { group, angle, trim, top, bottom, plane } = panel
        const near = T.MathUtils.smoothstep(Math.cos(view.yaw - angle), -0.22, -0.005)
        const drop = trim ? near * open : open
        group.visible = !view.eye && drop < 1
        if (!group.visible) continue
        plane.constant = T.MathUtils.lerp(top, bottom, drop)
        mask |= 1 << i
      }
      return mask
    },
  }
}

export function townShell(scene: T.Scene, venue: Building, surfaces: Surfaces) {
  const themes = new Map<boolean, ReturnType<typeof section>>()
  return (view: View, night: boolean, progress = 1) => {
    let active = themes.get(night)
    if (!active) {
      active = section(venue, surfaces, night)
      themes.set(night, active)
      scene.add(active.model)
    }
    for (const item of themes.values()) item.model.visible = item === active
    return active.cut(view, progress)
  }
}
