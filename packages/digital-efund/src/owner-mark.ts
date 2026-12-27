import { OrthographicCamera, Vector3 } from 'three'
import type { makeStaff } from './actors'
import type { OfficeCamera } from './visit'

export type MarkBounds = { index: number; top: number; height: number }

// Project the animated head, not the desk or walking destination. A vector
// overlay stays sharp when the renderer reduces resolution to fit a laptop.
export class OwnerMark {
  private element = document.getElementById('owner-mark')!
  private point = new Vector3()
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')
  private time = 0
  index = -1

  frame(staff: ReturnType<typeof makeStaff>, camera: OfficeCamera, dt: number): MarkBounds | undefined {
    const el = this.element
    const index = this.index
    if (index >= 0 && camera instanceof OrthographicCamera &&
        (!document.documentElement.hasAttribute('data-venue-home') ||
          document.documentElement.hasAttribute('data-arriving')) && staff.head(index, this.point, 0)) {
      const point = this.point.project(camera)
      const scale = innerHeight * camera.projectionMatrix.elements[5] * 0.5
      const height = Math.round(Math.min(27, Math.max(18, 13 + scale * 0.2)))
      const x = (point.x + 1) * innerWidth * 0.5
      this.time += dt
      const lift = this.reduced.matches ? 0 : 1.6 * Math.sin(this.time * 2.25)
      const top = (1 - point.y) * innerHeight * 0.5 - 0.5 * scale - 4 - height + lift
      if (Math.abs(point.z) <= 1 && x > height * 0.4 && x < innerWidth - height * 0.4 &&
          top >= 2 && top + height < innerHeight - 6) {
        const position = 'translate3d(' + (x - height * 10 / 26).toFixed(1) + 'px,' + top.toFixed(1) +
          'px,0) scale(' + (height / 26).toFixed(3) + ')'
        if (el.style.transform !== position) el.style.transform = position
        if (el.hidden) el.hidden = false
        return { index, top, height }
      }
    }
    if (!el.hidden) el.hidden = true
  }
}
