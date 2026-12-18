import { expect, it } from 'vitest'
import { Vector4 } from 'three'
import { center, distance, step, voyage } from '../src/preload/sirens/course.js'
import { swellHeight, updateSwell } from '../src/preload/sirens/seascape.js'
import { tentacle } from '../src/preload/sirens/tentacle.js'

it('keeps the wrecks fixed on both sides of the passage as the galley advances', () => {
  const g = voyage(84462687)
  g.t = g.run = g.fork.at
  g.d = distance(g.t)
  g.x = -g.sharkSide * 5
  step(g, 1 / 120, 0, () => {})
  const hulls = g.events.filter(e => e.kind === 'ship' || e.kind === 'wreck')
  expect(hulls.filter(e => e.kind === 'ship')).toHaveLength(3)
  expect(new Set(hulls.map(e => Math.sign(e.x))).size).toBe(2)
  for (const e of hulls) {
    for (const remaining of [4, 2, 1, .35, 0, -.25]) expect(center(e, remaining)).toBe(e.x)
  }
})

it('lifts bow, keel and stern in order on a sustained crest, then clears the wake', () => {
  const pulse = new Vector4()
  const e = { at: 12, swell: { peak: 1.7, height: 1, slant: .12, phase: 1.3 } }
  for (const x of [-6, 0, 6]) {
    const peakTimes = [-2.14, 0, 2.14].map(z => {
      let max = 0, peak = 0, last = 0
      for (let tick = -200; tick <= 330; tick++) {
        updateSwell(pulse, { events: [e], t: e.at - e.swell.peak + tick / 120 }, 0)
        const height = swellHeight(x, z, pulse)
        if (height > max) { max = height; peak = tick }
        if (Math.abs(height - last) > .14) throw Error('Abrupt vertical step at ' + tick)
        last = height
      }
      expect(last).toBe(0)
      expect(max).toBeGreaterThan(5)
      return peak
    })
    expect(peakTimes[1] - peakTimes[0]).toBeGreaterThan(12)
    expect(peakTimes[2] - peakTimes[1]).toBeGreaterThan(12)
  }
})

it('uncoils above the water and submerges after a successful turn on either bank', () => {
  const arm = tentacle()
  const g = voyage(84462687)
  const e = g.events.find(e => e.kind === 'arm')
  const mesh = arm.children[0]
  for (const side of [-1, 1]) {
    const height = (left, braced) => {
      g.t = e.at - left
      g.d = distance(g.t)
      arm.userData.pose(g, { ...e, side, braced, slipAt: g.d - 3 }, g.d - distance(e.at), g.t, 0, () => 0)
      mesh.geometry.computeBoundingBox()
      expect(arm.scale.x).toBe(side)
      return mesh.geometry.boundingBox.max.y
    }
    expect(height(e.warningTime, false)).toBeLessThan(0)
    expect(height(1.4, false)).toBeGreaterThan(7)
    expect(height(0, false)).toBeGreaterThan(0)
    expect(height(0, true)).toBeLessThan(0)
  }
  mesh.geometry.dispose()
  mesh.material.dispose()
})
