import { aisleX, centralSeat, firstZ, rowPitch, stageX, type CinemaSeat } from '../../../packages/digital-efund/src/theater-plan'

type Seat = Pick<CinemaSeat, 'id' | 'x' | 'z' | 'row'>

// Keep the on-screen buttons wide enough for a name. Compress the two
// walkways instead of the chairs, retaining the model's stagger and depth.
export function projectTheater(seats: readonly Seat[]) {
  const xs = seats.map(s => s.x)
  const zs = seats.map(s => s.z)
  const center = (Math.min(...xs) + Math.max(...xs)) / 2
  const first = seats.filter(s => s.row === 0).sort((a, b) => a.x - b.x)
  const scale = 70 / (first[1]!.x - first[0]!.x)
  const inset = (Math.max(...xs) - center) * scale - 313
  const front = Math.min(firstZ - .3 * rowPitch, ...zs)
  const back = Math.max(...zs)
  const points = seats.map(({ id, row, x, z }) => {
    const wing = Math.abs(x - stageX) > aisleX ? Math.sign(x - stageX) : 0
    return {
      id, row, shape: 'cinema',
      x: Math.round(374 + (x - center) * scale - wing * inset),
      y: Math.round(110 + (z - front) * 355 / (back - front)),
    }
  })

  // Align row numbers with the chairs immediately beside each aisle.
  const rows = [...new Set(points.map(p => p.row))].sort((a, b) => a - b)
  const aisles = [-1, 1].map(side => {
    const split = stageX + side * aisleX
    const left = points.filter((_, i) => seats[i]!.x < split)
    const right = points.filter((_, i) => seats[i]!.x > split)
    const x = Math.round((Math.max(...left.map(p => p.x)) + Math.min(...right.map(p => p.x))) / 2)
    const labels = rows.map(row => {
      const near = points.filter(p => p.row === row).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
      return { row, y: Math.round((near[0]!.y + near[1]!.y) / 2) }
    })
    return { x, labels }
  })
  const reserved = points.find(p => p.id === centralSeat.id)!
  return { places: points.filter(p => p !== reserved), reserved, aisles }
}
