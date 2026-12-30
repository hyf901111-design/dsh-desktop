import { expect, it } from 'vitest'
import framing from '../packages/digital-efund/assets/venues/framing.json'
import { bounded, building, townFraming, viewLimits } from '../packages/digital-efund/src/community'
import { flightBounds, flightZoom } from '../packages/digital-efund/src/venue-flight'
import { venues } from '../packages/digital-efund/src/venue-switch'

it('never retires pixels needed later in a flight, even after panning to the limits', () => {
  for (const key of venues) {
    const box = building(key)
    const crop = framing[key].entry
    const x = box.x - crop.x * box.width / crop.width
    const y = box.y + crop.y * box.width / crop.width
    for (const [w, h] of [[320, 2700], [950, 790], [1273, 825], [1380, 900], [3550, 420]] as const) {
      const { min, entry, max } = viewLimits(w, h)
      let clearance = Infinity
      for (const unit of [min, entry, max]) {
        const pans = [townFraming(h, unit)]
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) pans.push({ x: sx * 1e5, y: sy * 1e5 })
        for (const pan of pans) {
          const { x: dx, y: dy } = bounded(pan.x, pan.y, unit, w, h)
          for (let start = 0; start <= 40; start++) {
            const area = flightBounds({ w, h, unit, dx, dy }, start / 40, x, y)
            // Replay the CSS transform independently and project all
            // retained edges back onto the screen at each later step.
            for (let step = start; step <= 40; step++) {
              const t = step / 40
              const zoom = unit * (1 + t * (flightZoom - 1))
              const tx = dx - t * (dx + x * zoom)
              const ty = dy - t * (dy + y * zoom)
              clearance = Math.min(clearance,
                -w / 2 - (tx + area.left * zoom), tx + area.right * zoom - w / 2,
                -h / 2 - (ty + area.top * zoom), ty + area.bottom * zoom - h / 2)
            }
          }
        }
      }
      expect(clearance, key + ' ' + w + '×' + h).toBeGreaterThanOrEqual(-1e-7)
    }
  }
})
