import { expect, it } from 'vitest'
import { Lanyard } from '../src/preload/explore-twin/lanyard'

function lanyard() {
  const band = Object.assign(new Lanyard(), { width: 310, pivot: 99, card: 185 })
  band.reset()
  return band
}

it('keeps both ends pinned while fabric sags, overshoots and settles under a stationary grip', () => {
  const band = lanyard()
  const anchors = [band.front.nodes[0]!.x, band.back.nodes[0]!.x]
  band.x = 600
  const midpoint = band.front.nodes[4]!
  const heights: number[] = []
  for (let frame = 0; frame < 120; frame++) {
    band.advance(1 / 60, true)
    heights.push(midpoint.y)
    if (frame % 10) continue
    for (const [i, ribbon] of [band.front, band.back].entries()) {
      expect(ribbon.nodes[0]).toMatchObject({ x: anchors[i], y: 0 })
      expect(ribbon.nodes.at(-1)).toMatchObject(band.hook)
    }
  }
  expect(band.x).toBe(600)
  expect(midpoint.y - band.hook.y / 2).toBeGreaterThan(50)
  expect(Math.max(...heights)).toBeGreaterThan(midpoint.y + 8)
  expect(band.back.nodes[4]!.y).toBeGreaterThan(midpoint.y)
  expect(band.bandStill).toBe(true)
})

it.each([30, 60, 120])('swings across centre repeatedly with decreasing amplitude at %i Hz', fps => {
  const band = lanyard()
  band.x = 690
  band.twist = -20
  band.advance(0, true, true)
  const peaks: number[] = []
  let seconds = 0
  while (!band.resting && seconds < 5) {
    const before = band.vx
    band.advance(1 / fps, false)
    if (band.vx * before < 0) peaks.push(band.x)
    seconds += 1 / fps
  }
  expect(peaks[0]).toBeLessThan(-75)
  expect(peaks[1]).toBeGreaterThan(20)
  expect(peaks[2]).toBeLessThan(-5)
  for (let i = 1; i < 4; i++) expect(Math.abs(peaks[i]!)).toBeLessThan(Math.abs(peaks[i - 1]!))
  expect(seconds).toBeLessThan(4.2)
  expect(band.resting).toBe(true)
  expect(Math.abs(band.x) + Math.abs(band.y)).toBeLessThan(.4)
})

it('handles fast reversals, a re-grab and a vertical throw without losing the ring', () => {
  const band = lanyard()
  for (const [x, y] of [[1800, 420], [-620, -330], [0, -99], [0, 260]] as const) {
    Object.assign(band, { x, y })
    band.advance(1 / 120, true)
    expect(Math.hypot(band.hook.x - x, band.hook.y - band.pivot - y)).toBeCloseTo(.215 * band.card)
    expect(band.front.nodes.every(node => Number.isFinite(node.x + node.y))).toBe(true)
  }
  band.vx = 550
  band.advance(.05, false)
  expect(band.x).toBeGreaterThan(0)
  const position = [band.x, band.y]
  band.advance(.1, true)
  expect([band.x, band.y]).toEqual(position)
  band.reset()
  expect(band.resting).toBe(true)
})
