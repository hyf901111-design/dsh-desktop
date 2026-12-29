import { it, expect } from 'vitest'
import { avenueCount, distance, hillside, residentialAreas } from '../packages/digital-efund/src/hills-plan'
import { valley } from '../packages/digital-efund/src/hills-overview'
import { streetEnds, plotGap, streetRadius } from '../packages/digital-efund/src/hills-junctions'
import { parkSurroundings } from '../packages/digital-efund/src/hills-trails'
import { areaRiver, southRiver } from '../packages/digital-efund/src/hills-river'

it('全部住宅区的街道两端均接入已有道路或留出避开院落与河岸的回车空间', () => {
  let lots = 0
  for (const area of [...residentialAreas, { ...hillside, avenues: avenueCount }]) {
    const walks = area.area ? parkSurroundings(area).walks : []
    const { rows } = area.area ? areaRiver(area) : southRiver(valley)
    const before = structuredClone(area.paths)
    const { paths, courts, corners, entries } = streetEnds(area, walks, rows)
    expect(area.paths).toEqual(before)
    expect(corners.length).toBeGreaterThan(0)
    lots += area.plots.length
    for (const { inside, outside } of corners) {
      expect(inside.length).toBe(outside.length)
      expect(outside.every((q) => area.plots.every((p) => plotGap(q, p) > 0.11))).toBe(true)
    }
    for (const q of courts) {
      expect(q.radius).toBeGreaterThan(5)
      expect(area.plots.every((p) => plotGap(q, p) >= q.radius + 0.35)).toBe(true)
      expect(rows.every(({ point, half }) => distance(q, point) > q.radius + half * 1.11)).toBe(true)
    }
    for (const [index, path] of paths.entries()) {
      for (const side of [-1, 1]) {
        const p = side > 0 ? path[0] : path.at(-1)
        if (entries.some((e) => e.index === index && e.side === side)) {
          expect(walks.some((w) => w.points.some((q) => distance(p, q) < w.radius - 1.5))).toBe(true)
        } else if (!courts.some((q) => distance(p, q) < 0.01)) {
          expect(paths.some((other, j) => j !== index && other.some((q) => distance(q, p) < 2.5))).toBe(true)
        }
      }
      const original = new Set(area.paths[index])
      for (const q of path)
        if (!original.has(q)) {
          expect(area.plots.every((p) => plotGap(q, p) >= streetRadius)).toBe(true)
          expect(rows.every(({ point, half }) => distance(q, point) > half * 1.11 + streetRadius)).toBe(true)
        }
    }
    if (area.area?.page === -9) {
      expect(entries.filter((e) => e.index === 1).map((e) => e.side)).toEqual([1, -1])
      expect(courts).toHaveLength(2)
    }
  }
  expect(lots).toBe(408)
})
