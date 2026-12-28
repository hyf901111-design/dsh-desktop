import { readingSeats, studyTables, windowRail } from '../../../packages/digital-efund/src/library-plan'

// Keep the readable name width used in the office. Scale the long desks a
// little wider than the intervening aisles, retaining both chairs' directions.
const center = studyTables[0]!.x
export const libraryY = (z: number) => Math.round(240 + z * 26.5)
export const libraryX = (x: number) => Math.round(427 + (x - center) * 46)
const railX = (x: number) => Math.round(701 - (windowRail.x - x) * 38)
export const libraryPlaces = readingSeats.map(({ id, x, z, yaw }) => {
  const window = yaw === Math.PI / 2
  return { id, x: window ? railX(x) : libraryX(x), y: libraryY(z),
    reverse: yaw === Math.PI, shape: window ? 'rail' : 'table' }
})
