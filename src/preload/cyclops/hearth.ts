import { Etching } from './pixels'

function vessel(small: boolean) {
  const f = new Etching()
  // Coiled handles behind the neck.
  for (const d of [-1, 1]) {
    for (let i = 0; i < 25; i++) {
      const x = d * Math.round(10 + 12 * Math.sin((Math.PI * (i + 2)) / 29))
      f.row(-60 + i, x - 2, x + 2)
      f.row(-60 + i, x - 1, x + 1, 7)
    }
    f.line(7 * d, -56, 13 * d, -60, 14, 2)
  }
  for (let i = 0; i <= 67; i++) {
    const y = i - 67
    const r =
      i < 3
        ? 10
        : i < 13
          ? 7
          : i < 30
            ? Math.round(7 + 11 * Math.sin(((i - 13) * Math.PI) / 34))
            : i < 41
              ? 18
              : i < 63
                ? Math.round(18 - 13 * ((i - 41) / 22) ** 1.45)
                : i < 66
                  ? 5
                  : 9
    for (let x = -r; x <= r; x++) {
      // Curved shoulder, dark reflected rim and a narrow highlight.
      const u = x / r
      let value = u < -0.84 ? 8 : u < -0.52 ? 16 : u < -0.28 ? 14 : u < 0.12 ? 11 : u < 0.5 ? 6 : u < 0.82 ? 2 : 6
      if (i < 3 || i === 12 || i === 28 || i === 42 || i >= 65) value = i === 1 || i === 65 ? 2 : 16
      if (i >= 30 && i <= 40) {
        const col = (x + 18) % 12
        value = small
          ? i % 4 === 0
            ? 16
            : 2
          : (col < 2 && i <= 37) ||
              (col >= 6 && col <= 7 && i >= 33) ||
              (i <= 31 && col < 8) ||
              (i >= 36 && i <= 37 && col < 5) ||
              (i >= 39 && col > 6)
            ? 16
            : 0
      }
      f.tone(x, y, Math.abs(x) === r ? 16 : value)
    }
  }
  f.row(1, -12, 13, 5)
  return f
}
const amphora = vessel(false),
  jug = vessel(true)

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
  amphora.draw(c, w * 0.108, h * (0.72 + 0.07 * travel), pitch)
  jug.draw(c, w * 0.166, h * (0.748 + 0.084 * travel), pitch * 0.59)
  const fire = fireFrames[Math.floor(time * 10) % fireFrames.length]!
  fire.draw(c, w * (0.77 + 0.045 * travel), h * (0.703 + 0.094 * travel), pitch * 1.12)
}
