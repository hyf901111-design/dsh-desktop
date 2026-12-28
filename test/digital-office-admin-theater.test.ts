import { expect, it } from 'vitest'
import { auditorium, centralSeat, rowZ, stageX } from '../packages/digital-efund/src/theater-plan'
import { projectTheater } from '../services/admin-console/ui/theater-map'
import { venuePlans } from '../packages/digital-efund/tools/seating.mjs'

for (const [name, seats] of [
  ['actual', auditorium],
  ['straight', auditorium.map(s => ({ ...s, z: rowZ(s.row) }))],
  ['curved', auditorium.map(s => ({ ...s, z: rowZ(s.row) - .04 * (s.x - stageX) ** 2 }))],
] as const) {
  it('projects ' + name + ' theater rows without changing seat ids or overlapping hit targets', () => {
    const { places, reserved, aisles } = projectTheater(seats)
    expect(places.map(p => p.id)).toEqual(venuePlans.theater.deskIds)
    expect(reserved.id).toBe(centralSeat.id)
    const points = [...places, reserved]
    expect(aisles).toHaveLength(2)
    for (const p of points) {
      expect(p.x).toBeGreaterThan(51)
      expect(p.x).toBeLessThan(697)
      expect(p.y).toBeGreaterThanOrEqual(110)
      expect(p.y).toBeLessThanOrEqual(465)
      expect(points.every(q => p === q || Math.abs(p.x - q.x) >= 68 || Math.abs(p.y - q.y) >= 46)).toBe(true)
      expect(aisles.every(a => Math.abs(a.x - p.x) >= 42)).toBe(true)
    }
    for (const row of new Set(seats.map(s => s.row))) {
      const original = seats.filter(s => s.row === row)
      const mapped = original.map(s => points.find(p => p.id === s.id)!)
      expect(mapped.every((p, i) => i === 0 || p.x > mapped[i-1]!.x)).toBe(true)
      expect(mapped[4]!.y > mapped[0]!.y).toBe(original[4]!.z > original[0]!.z)
      for (const a of aisles) {
        expect(a.labels[row]!.y).toBeGreaterThanOrEqual(Math.min(...mapped.map(p => p.y)))
        expect(a.labels[row]!.y).toBeLessThanOrEqual(Math.max(...mapped.map(p => p.y)))
      }
    }
  })
}
