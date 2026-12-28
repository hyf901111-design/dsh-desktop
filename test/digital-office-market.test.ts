import { expect, it } from 'vitest'
import { marketFlight } from '../packages/digital-efund/src/market-flight'
import { streetYaw, pitch } from '../packages/digital-efund/src/hills-overview'
import { workshopSite } from '../packages/digital-efund/src/hills-plan'

it('市场镜头从实际建筑出发，降到柜台前，与调整过的街道投影连续对齐', () => {
  for (const narrow of [true, false]) {
    const goal = { x: 0, y: -7, pixels: narrow ? 18 : 67 }
    for (const origin of [{ x: -104, y: 308, pixels: 2.61 }, { x: 218, y: 96, pixels: 12 }]) {
      const at = (p: number) => marketFlight(p, origin, goal, narrow)
      const start = at(0)
      expect(start).toMatchObject({ ...origin, pitch, yaw: streetYaw - workshopSite.yaw, controls: 0, hall: 0, park: 0 })
      let previous = start
      for (let i = 1; i <= 120; i++) {
        const next = at(i / 120)
        expect(next.dx + origin.x * next.zoom).toBeCloseTo(next.x, 7)
        expect(next.dy + origin.y * next.zoom).toBeCloseTo(next.y, 7)
        expect(next.pixels).toBeGreaterThanOrEqual(previous.pixels)
        expect(next.pitch).toBeLessThanOrEqual(previous.pitch)
        if (next.controls) expect(next.park).toBe(1)
        previous = next
      }
      expect(previous.x).toBeCloseTo(goal.x)
      expect(previous.y).toBeCloseTo(goal.y)
      expect(previous.pixels).toBeCloseTo(goal.pixels)
      expect(previous.pitch).toBeLessThan(pitch - 0.08)
      expect(previous.controls).toBe(1)
    }
    expect(marketFlight(1, undefined, goal, narrow).pixels).toBeCloseTo(goal.pixels)
  }
})
