import type { Point } from './game'
import { Etching } from './pixels'

// The back view at the bottom of the awakening plate is also our cover actor.
// Keep the hair, folds, tunic and bow intact. Only the feet change cells.
const lifts = [0, 4, 11, 15, 11, 5, 0, 0, 0, 0, 0, 0]
const strides = Array.from({ length: 36 }, (_, step) => {
  const f = new Etching()
  const i = step % lifts.length
  for (const sign of [-1, 1]) {
    const lift = lifts[sign < 0 ? i : (i + 6) % 12]!
    // Bring each foot in on its first passing step, and plant it back
    // in the wider stance on its own last step.
    const local = sign < 0 ? step : step - 6
    const wide = Math.max(0, 1 - Math.max(0, Math.min(local, 30 - local)) / 6)
    const knee = sign * (19 + wide * 3 - Math.round(lift / 3)) + 9
    const ankle = sign * (23 + wide * 10 - Math.round(lift / 2)) + 9
    for (let y = -46; y <= -lift; y++) {
      const d = y + lift
      const x = Math.round(knee + (ankle - knee) * Math.min(1, (46 + y) / (40 - lift)))
      const r = d < -21 ? 7 : d < -10 ? 6 : 5
      f.row(y, x - r, x + r, 16)
      if (d % 7 < -2 || d < -21) f.row(y, x - r + 2, x + r - 2, d < -21 ? 3 : 7)
      if (d >= -5) f.row(y, x - 6 + Math.min(0, sign * 4), x + 6 + Math.max(0, sign * 4), d === -3 ? 4 : 15)
    }
  }
  return f
})

export function traveler(
  c: CanvasRenderingContext2D,
  scenes: HTMLImageElement,
  feet: Point,
  scale: number,
  progress: number,
  draw = 0
) {
  const stride = Math.round(progress * 36)
  const stepping = stride > 0 && stride < 36
  const sway = Math.sin((stride * Math.PI) / 6)
  const bob = Math.round(3 * Math.abs(sway))
  c.save()
  c.translate(feet.x - 56 * scale, feet.y - 132 * scale)
  c.scale(scale, scale)
  if (stepping) strides[stride]!.draw(c, 56, 132, 1)
  c.translate(Math.round(sway * 2), -bob)
  c.save()
  c.beginPath()
  c.moveTo(0, 70)
  c.lineTo(37, 45)
  c.lineTo(40, 0)
  c.lineTo(84, 0)
  c.lineTo(112, 38)
  c.lineTo(112, 90)
  if (stepping) {
    c.lineTo(88, 87)
    c.lineTo(72, 95)
    c.lineTo(38, 94)
  } else {
    c.lineTo(102, 104)
    c.lineTo(103, 130)
    // Mask out the bright ledge between the boots on the original plate.
    c.lineTo(91, 130)
    c.lineTo(84, 113)
    c.lineTo(42, 113)
    c.lineTo(37, 130)
    c.lineTo(21, 132)
    c.lineTo(30, 101)
  }
  c.lineTo(5, 94)
  c.closePath()
  c.clip()
  // Swing the forearm around the shoulder as the archer raises the bow.
  if (draw > 0) {
    c.moveTo(84, 42)
    c.lineTo(112, 35)
    c.lineTo(112, 98)
    c.lineTo(98, 98)
    c.lineTo(83, 56)
    c.closePath()
    c.clip('evenodd')
  }
  c.drawImage(scenes, 822, 496, 112, 134, 0, 0, 112, 134)
  c.restore()
  if (draw > 0) {
    c.translate(84, 45)
    c.rotate(-0.83 * draw)
    c.beginPath()
    c.moveTo(-1, -4)
    c.lineTo(28, -10)
    c.lineTo(28, 51)
    c.lineTo(12, 51)
    c.lineTo(-1, 11)
    c.closePath()
    c.clip()
    c.drawImage(scenes, 822, 496, 112, 134, -84, -45, 112, 134)
  }
  c.restore()
}
