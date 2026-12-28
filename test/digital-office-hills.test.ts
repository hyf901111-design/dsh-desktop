import { expect, it } from 'vitest'
import { distance, hillside, plotFor } from '../packages/digital-efund/src/hills-plan'
import { districtCount, districtSize } from '../packages/digital-efund/tools/home-lots.mjs'

it('120 个独立地块避开所有道路和邻居，第二街区沿用相同门牌坐标',()=>{
  const {paths,plots}=hillside
  const points=paths.flat()
  expect(plots).toHaveLength(districtSize)
  expect(districtSize).toBeGreaterThanOrEqual(100)
  for(const plot of plots) {
    expect(plotFor(plot.lot+districtSize)).toBe(plot)
    expect(Math.min(...points.map(p=>distance(p,plot)))).toBeGreaterThan(11)
    for(const edge of [-6.05,6.05]) for(const along of [-5.95,5.95]) {
      const {sin,cos} = Math
      const corner={x:plot.x+edge*cos(plot.yaw)+along*sin(plot.yaw),z:plot.z-edge*sin(plot.yaw)+along*cos(plot.yaw)}
      expect(Math.min(...points.map(p=>distance(corner,p)))).toBeGreaterThan(3.67)
    }
    const others=plots.filter(p=>p!==plot)
    expect(Math.min(...others.map(p=>distance(p,plot)))).toBeGreaterThan(15.7)
    expect(others.every(p=>Math.abs(p.x-plot.x)>13.2||Math.abs(p.z-plot.z)>11.4)).toBe(true)
  }
  expect(districtCount([{lot:1},{lot:121}])).toBe(2)
})
