import { expect, it } from 'vitest'
import { Group, MeshStandardMaterial, Vector3 } from 'three'
import { Worker } from '../packages/digital-efund/src/life'
import { restaurantPlan } from '../packages/digital-efund/src/restaurant-plan'
import { look, standIns } from '../packages/digital-efund/src/identity'
import { sculpt } from '../packages/digital-efund/src/sculpt'
import { animate } from '../packages/digital-efund/src/motion'

function diner(index) {
  const worker = new Worker(index, 0, restaurantPlan)
  const material = new MeshStandardMaterial({ vertexColors: true })
  const style = look(standIns[index])
  const rig = sculpt(style, { paint: material }, material)
  const dish = new Group()
  function frame(t) {
    dish.matrix.identity()
    animate(rig, style, worker, t, undefined, false, dish)
    return new Vector3(0, 0.937, 0.655).applyMatrix4(dish.matrix)
  }
  function dispose() {
    rig.mesh.geometry.dispose()
    rig.mesh.skeleton.dispose()
    material.dispose()
  }
  return { worker, rig, frame, dispose }
}

it('puts food back before handling an assignment and returns to the same tray after work', () => {
  const { worker, rig, frame, dispose } = diner(0)
  try {
    const tray = frame(0)
    let last = tray
    let lift = 0,
      speed = 0
    for (let i = 1; i <= 240; i++) {
      worker.busy = i >= 72 && i < 159
      const centre = frame(i / 30)
      speed = Math.max(speed, centre.distanceTo(last))
      lift = Math.max(lift, centre.y - tray.y)
      last = centre
      if (i === 70) {
        for (const { palm } of rig.limbs) expect(palm.position.distanceTo(centre)).toBeLessThan(0.16)
      }
      if (rig.tablet.scale.x > 0.001) expect(centre.distanceTo(tray)).toBeLessThan(0.001)
      if (i === 125) {
        expect(rig.tablet.scale.x).toBeGreaterThan(0.99)
        for (const { palm } of rig.limbs) expect(palm.position.distanceTo(rig.tablet.position)).toBeLessThan(0.23)
      }
    }
    expect(last.distanceTo(tray)).toBeLessThan(0.001)
    expect(lift).toBeGreaterThan(0.08)
    expect(speed).toBeLessThan(0.17)
    expect(rig.tablet.scale.x).toBeLessThan(0.001)
    expect(frame(19.3).y).toBeGreaterThan(tray.y + 0.08)
  } finally {
    dispose()
  }
})

it('taps the kiosk, checks the phone at collection and holds coffee at the café', () => {
  for (const index of [2, 5, 9]) {
    const { worker, rig, frame, dispose } = diner(index)
    try {
      let reach = 0,
        lowest = Infinity,
        highest = 0
      for (let i = 0; i <= 600; i++) {
        frame(i / 30)
        for (const { palm } of rig.limbs) {
          expect(Number.isFinite(palm.position.length())).toBe(true)
          reach = Math.max(reach, palm.position.z)
        }
        const y = (index === 5 ? rig.phone : rig.mug).position.y
        lowest = Math.min(lowest, y)
        highest = Math.max(highest, y)
      }
      if (index === 2) {
        expect(worker.place.activity).toBe('order')
        expect(reach).toBeGreaterThan(0.53)
        expect(reach).toBeLessThan(0.6)
      } else {
        expect(worker.place.activity).toBe('pickup')
        expect(highest - lowest).toBeGreaterThan(0.14)
        expect((index === 5 ? rig.phone : rig.mug).scale.x).toBeGreaterThan(0.99)
      }
      expect(worker.countdown).toBeLessThan(50)
    } finally {
      dispose()
    }
  }
})
