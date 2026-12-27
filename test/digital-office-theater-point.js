import { Vector3 } from 'three'
import { Tour } from '../packages/digital-efund/src/camera'
import { lectern, theaterPlan } from '../packages/digital-efund/src/theater-plan'

// Project the physical lectern through the full-house camera. Leave the
// actual pointer events and ray picking to the client inside the iframe.
export function podiumPoint({ width, height }) {
  const tour = new Tour(() => {}, { matches: true })
  tour.resize(width, height)
  tour.useFloor(theaterPlan)
  tour.update(0)
  const point = new Vector3(lectern.x, lectern.y + 0.81, lectern.z).project(tour.camera)
  return { x: ((1 + point.x) * width) / 2, y: ((1 - point.y) * height) / 2 }
}
