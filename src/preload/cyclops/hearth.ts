import { Etching } from './pixels'

// Offset the tips of three separate tongues in eight hand-timed cels.
// Changing the width and the tip independently keeps the base anchored.
const flames = [
  [0, 1, 4, 6, 6, 2, 0, -2],
  [-13, -14, -12, -9, -11, -12, -15, -16],
  [11, 12, 9, 10, 13, 14, 14, 12]
]
function campfire(frame: number) {
  const f = new Etching()
  for (const [n, sequence] of flames.entries()) {
    const peak = sequence[frame % 8]!
    const height = [35, 19, 23][n]! + (sequence[(frame + 3) % 8]! % 6)
    const base = [0, -8, 8][n]!
    for (let i = height; i > 0; i--) {
      const t = i / height
      const center = Math.round(base + (peak - base) * t * t + Math.sin(6 * t + (frame * Math.PI) / 4 + n) * t * 3)
      const width = (n === 0 ? 9 : 6) * (1 - t ** 1.4)
      f.row(-i, center - width, center + width, t < 0.75 ? 16 : 13)
    }
  }
  for (let i = 0; i < 19; i++) {
    const x = Math.round(2 * Math.sin(i * 0.23 + (frame * Math.PI) / 4))
    const w = 5 * (1 - i / 19)
    f.row(-i, x - w, x + w, 3)
  }
  // Split logs, coals and embers on a finer grid than the flame silhouette.
  for (let i = 0; i < 8; i++) {
    const r = 17 + Math.round(5 * Math.sin(i * 0.47))
    f.row(i, -r, r, 4)
    f.row(i, -r + i, r - i, i % 3 === 0 ? 14 : 7)
    if (i === 3 || i === 4) f.row(i, -r + 6, r - 6, 0)
  }
  for (let i = -1; i <= 1; i += 2) {
    f.line(i * 20, 0, -i * 17, 10, 16, 3)
    f.line(i * 19, 2, -i * 14, 10, 3, 2)
    f.line(i * 18, 4, -i * 16, 12, 14, 3)
  }
  for (let n = 0; n < 9; n++) {
    const age = (frame + n * 5) % 16
    const x = Math.round(Math.sin(n * 4.7 + age * 0.43) * 7) + (n % 2 ? 11 : -11) - Math.floor(age / 3)
    const y = -7 - age * 2
    f.dot(x, y)
    if (age < 8) f.dot(x, y - 1)
    if (age < 3) f.dot(x + 1, y)
    const coal = ((n * 11) % 53) - 26
    f.row(9 + (n % 5), coal, coal + 2, ((n + frame) % 5) * 4)
  }
  return f
}
const fireFrames = Array.from({ length: 16 }, (_, i) => campfire(i))
export function hearth(c: CanvasRenderingContext2D, w: number, h: number, unit: number, travel: number, time: number) {
  const pitch = unit * (0.93 + 0.095 * travel)
  const fire = fireFrames[Math.floor(time * 10) % fireFrames.length]!
  fire.draw(c, w * (0.77 + 0.045 * travel), h * (0.703 + 0.094 * travel), pitch * 1.12)
}
