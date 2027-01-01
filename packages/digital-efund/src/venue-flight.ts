import type { MapView } from './community'

export const flightZoom = 1.61
// Timed from the first rendered frame. The return to the square keeps
// its wider reveal, independent of the shorter push into a building.
export const flightDuration = { enter: 720, resume: 650, return: 1190 } as const

// Inverse-project the remainder of the map flight, in park metres.
// With z = 1 + .61t, each edge is ((t-1)pan ± half)/z + t*aim.
// For t >= travel it lies between the current edge and the final
// edge with its aim anywhere from aim/flightZoom to aim.
export function flightBounds(view: MapView, travel: number, x: number, y: number) {
  function axis(offset: number, size: number, aim: number) {
    const scale = 1 + (flightZoom - 1) * travel
    const centre = (travel - 1) * offset / (view.unit * scale) + travel * aim
    const radius = size / (2 * view.unit)
    return [
      Math.min(centre - radius / scale, Math.min(aim, aim / flightZoom) - radius / flightZoom),
      Math.max(centre + radius / scale, Math.max(aim, aim / flightZoom) + radius / flightZoom),
    ] as const
  }
  const [left, right] = axis(view.dx, view.w, x)
  const [top, bottom] = axis(view.dy, view.h, y)
  return { left, right, top, bottom }
}
