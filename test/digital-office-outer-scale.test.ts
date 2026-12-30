import { expect, it } from 'vitest'
import { plan } from '../packages/digital-efund/src/community'
import { streetYaw, valley } from '../packages/digital-efund/src/hills-overview'
import { residentialAreas, yardDepth, yardWidth } from '../packages/digital-efund/src/hills-plan'
import { outerScales, roofApproach } from '../packages/digital-efund/src/hills-outer-scale'

const plots = residentialAreas.flatMap((area) => area.plots)

it('外圈各片首户在空间充足时与南桥同大，邻居迁出后恢复原比例', () => {
  const first = residentialAreas.map((area) => area.plots[0]!)
  const single = first.map((p) => outerScales([p]).get(p.lot))
  expect(single.filter((s) => s === valley.scale).length).toBeGreaterThanOrEqual(10)
  const full = outerScales(plots)
  expect(first.some((p, i) => full.get(p.lot)! < single[i]!)).toBe(true)
  expect(first.map((p) => outerScales([p]).get(p.lot))).toEqual(single)
})

it('外圈 288 户满住时保留实测比例下限，所有庭院按实际朝向互不重叠', () => {
  const scales = outerScales(plots)
  expect(scales.size).toBe(288)
  const yards = residentialAreas.flatMap(({ plots, town, lens }) =>
    plots.map((p) => {
      const scale = scales.get(p.lot)!
      expect(scale).toBeGreaterThanOrEqual(lens.scale)
      expect(scale).toBeLessThanOrEqual(valley.scale)
      const yaw = p.yaw + plan.yaw - streetYaw
      const radius = (axis: number) =>
        (scale / 2) * (yardWidth * Math.abs(Math.cos(axis - yaw)) + yardDepth * Math.abs(Math.sin(axis - yaw)))
      return { ...town(p), lot: p.lot, yaw, radius }
    }),
  )
  for (const [i, a] of yards.entries()) {
    for (const b of yards.slice(0, i)) {
      const separated = [a.yaw, b.yaw, a.yaw + Math.PI / 2, b.yaw + Math.PI / 2].some((axis) => {
        const gap = Math.abs((a.x - b.x) * Math.cos(axis) - (a.z - b.z) * Math.sin(axis))
        return gap >= a.radius(axis) + b.radius(axis) - 1e-8
      })
      if (!separated) throw Error(a.lot + ' 与 ' + b.lot + ' 的远景庭院相交')
    }
  }
})

it('抬高远景显示比例后，镜头拉近时房屋连续放大并回到街景比例', () => {
  for (const { scale } of residentialAreas) {
    let prior = 0
    for (let i = 0; i <= 80; i++) {
      const zoom = 1 + i / 20
      const width = zoom * (valley.scale - (valley.scale - scale) * roofApproach(zoom, 0))
      expect(width).toBeGreaterThanOrEqual(prior - 1e-8)
      if (!i) expect(width).toBeCloseTo(valley.scale)
      if (zoom >= 2.5) expect(width).toBeCloseTo(zoom * scale)
      prior = width
    }
  }
})
