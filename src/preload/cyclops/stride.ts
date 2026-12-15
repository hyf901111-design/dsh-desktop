import { PixelFrame } from './pixels'

// One cycle in local coordinates, facing right. The planted foot travels
// back along the floor, then passes the other knee on the way forward.
// Each tuple gives ankle X, heel lift and knee X in battle pixels.
const steps = [
  [10, 0, 8],
  [5, 0, 6],
  [0, 0, 4],
  [-5, 0, 0],
  [-10, 0, -5],
  [-8, 3, 0],
  [-2, 5, 5],
  [6, 3, 9]
] as const

function leg(frame: PixelFrame, phase: number, near: boolean) {
  const [foot, lift, knee] = steps[phase]!
  const hip = near ? -5 : 3
  const bend = -7 - Math.ceil(lift / 2)
  for (let y = -13; y < bend; y++) {
    const x = Math.round(hip + ((knee - hip) * (y + 13)) / (bend + 13))
    frame.stamp([near ? '##...##' : '####.##'], x - 3, y)
  }
  for (let y = bend; y < -lift - 2; y++) {
    const x = Math.round(knee + ((foot - knee) * (y - bend)) / (-lift - 2 - bend))
    frame.stamp([y === bend || y === bend + 2 ? '######' : '##..##'], x - 3, y)
  }
  frame.stamp(['######', '#...####', '########'], foot - 3, -lift - 2)
}
const legs = steps.map((_, i) => {
  const frame = new PixelFrame()
  leg(frame, (i + 4) % 8, false)
  leg(frame, i, true)
  return frame
})

export function drawStrafe(
  c: CanvasRenderingContext2D,
  img: HTMLImageElement,
  pose: number,
  phase: number,
  left: boolean
) {
  if (left) c.scale(-1, 1)
  const bob = phase % 4 === 2 ? -1 : 0
  legs[phase]!.draw(c, 0, 21, 1)
  // The two aiming cells in the 4 x 2 atlas share a hem at row 52.
  // Keep the cape edge outside the hips, replacing only the stationary legs.
  const cell = img.naturalWidth / 4
  const sx = (pose % 4) * cell
  c.drawImage(img, sx, cell, cell, 52, -34, -34 + bob, 68, 44)
  c.drawImage(img, sx, cell + 52, 26, 5, -34, 10 + bob, 22, 4)
}
