import type { Point } from './game'
import { Etching } from './pixels'

// Three-quarter back view, in the same ink density as the sleeping giant.
// The headband, curls and profile are drawn at native sprite resolution.
const head = [
  '        ######',
  '     ###.#######',
  '   ##.######.####',
  '  ####.########.##',
  ' ###..###.###..#.##',
  ' ###.#####.####.#.#',
  ' ##.##.######.##.##',
  '###...##..##..##.###',
  ' ##.##...........###',
  ' #..###############',
  ' ##########.#.##..##',
  ' ##.######.###.##..##',
  ' ####.###.##.#..#...##',
  '  ####.#.##.....#...##',
  '  ###.#.#..#...##..##',
  '   ##.##.#.....#..###',
  '    ###.#.....#....#',
  '   #.##..#......###',
  '      #.##...####',
  '       ##....##'
]
const lift = [0, 2, 5, 7, 5, 2, 0, 0, 0, 0, 0, 0]
const folds = [0, 1, 2, 2, 1, 0, -1, -1]
function boot(f: Etching, side: number, up: number) {
  const ankle = side * (10 - Math.min(3, up))
  for (let y = -25; y <= -up; y++) {
    const d = y + up
    const x = ankle + Math.round(side * Math.min(0, (y + 5) / 4))
    const r = d <= -13 ? 4 : d < -8 ? 3 : 2
    f.row(y, x - r, x + r, 15)
    f.row(y, x - r + 1, x + 1, d < -14 ? 12 : d % 4 === 0 ? 14 : 4)
    if (d % 4 === 1 || d % 4 === -1) f.row(y, x - r, x + r, 16)
    if (d >= -3) f.row(y, x - r - 1, x + 3 + d + 3, 16)
    if (d === -2) f.row(y, x - 1, x + 3, 2)
  }
}

// A single wind phase travels along the hem. Repaint the folds with the
// moving silhouette so the weave never slides relative to the cape.
function cloak(f: Etching, x: number, y: number, wind: number) {
  for (let i = 0; i < 42; i++) {
    const d = i / 41
    const wave = folds[(wind + 8 - Math.floor(i / 6)) % 8]!
    const l = x - 10 - Math.round(6 * Math.sin(Math.PI * d) + 22 * d * d + wave * d)
    const r = x + 9 - Math.round(21 * d * d + wave * d)
    for (let j = l; j <= r; j++) {
      const u = (j - l) / (r - l)
      if (i > 37 + Math.round(3 * Math.sin(u * 13 + wave * 0.32) + 2 * u)) continue
      const pleat = u + 0.24 * Math.sin(Math.PI * d)
      let tone =
        pleat < 0.16
          ? 10
          : pleat < 0.28
            ? 16
            : pleat < 0.5
              ? 2
              : pleat < 0.67
                ? 14
                : pleat < 0.83
                  ? 5
                  : pleat < 1
                    ? 16
                    : 10
      if ((pleat > 0.37 && pleat < 0.42) || (pleat > 0.72 && pleat < 0.76)) tone = 0
      if (i === 34) tone = 2
      if (j === l || j === r) tone = 16
      f.tone(j, y + i, tone)
    }
  }
}

function pose(stride: number, wind: number, breath: number, pull: number) {
  const f = new Etching()
  const near = lift[stride]!,
    far = lift[(stride + 6) % 12]!
  const sway = near > 3 ? 1 : far > 3 ? -1 : 0
  const y = -56 + breath - (near === 7 || far === 7 ? 2 : 0)
  const x = sway + Math.floor(pull / 2)
  f.row(1, -16, 16, 5)
  f.row(2, -12, 9, 4)
  boot(f, -1, near)
  boot(f, 1, far)
  // Pleated tunic and belt.
  for (let i = 0; i <= 36; i++) {
    const r = i < 19 ? 10 : 10 + Math.floor((i - 19) / 3)
    f.row(y + i, x - r, x + r)
    f.row(y + i, x - r + 1, x + r - 2, i < 17 ? 9 : 4)
    if (i > 19) {
      for (let k = -2; k <= 2; k++) {
        const j = x + Math.round(k * r * 0.38)
        f.row(y + i, j - 1, j + 1, k < 0 ? 15 : 13)
      }
    }
    if (i === 17 || i === 19 || i === 35) f.row(y + i, x - r, x + r)
  }
  cloak(f, x, y, wind)
  f.stamp(head, x - 10, y - 20)
  const ribbon = folds[wind]!
  f.line(x - 8, y - 11, x - 14, y - 9 + ribbon, 14, 2)
  f.line(x - 14, y - 9 + ribbon, x - 21, y - 6 + ribbon, 16, 2)
  f.line(x - 10, y - 9, x - 16, y - 3 - ribbon, 10, 2)
  f.line(x - 10, y - 2, x - 5, y + 4, 16, 4)
  f.line(x - 7, y + 4, x + 5, y + 1, 16, 3)
  f.line(x - 7, y + 5, x + 5, y + 2, 1, 2)
  f.line(x - 7, y + 7, x + 5, y + 3, 15, 2)
  const gripX = x + 21 + pull * 2,
    gripY = y + 23 - 4 * pull + sway
  // Two independently posed sections keep the elbow bent on the draw.
  const elbow = x + 12,
    ey = y + 13 - pull
  f.line(x + 6, y, elbow, ey, 16, 7)
  f.line(x + 7, y + 2, elbow, ey, 6, 3)
  f.line(elbow, ey, gripX - 1, gripY, 16, 6)
  f.line(elbow + 1, ey + 1, gripX, gripY - 1, 8, 3)
  const tip = gripX + 1
  for (let i = -19; i <= 19; i++) {
    const arc = Math.round(10 * (1 - (i / 19) ** 2))
    f.row(gripY + i, tip + arc, tip + arc + 1)
    f.dot(tip - Math.round((19 - Math.abs(i)) * pull * 0.18), gripY + i)
  }
  f.stamp([' #####', '##.####', '###..###', '##.#####', ' ##.###', '  ####'], gripX - 3, gripY - 2)
  return f
}
let lastPose: { key: number; frame: Etching } | undefined
export function traveler(
  c: CanvasRenderingContext2D,
  feet: Point,
  scale: number,
  time: number,
  progress: number,
  draw: number
) {
  const walking = progress > 0 && progress < 1
  const stride = Math.round(progress * 36) % 12
  const wind = Math.floor(time * (walking ? 9 : 6)) % 8
  const breath = !walking && time % 3.4 > 1.8 ? 1 : 0
  const pull = Math.round(draw * 4)
  const key = ((stride * 8 + wind) * 2 + breath) * 5 + pull
  if (lastPose?.key !== key) lastPose = { key, frame: pose(stride, wind, breath, pull) }
  lastPose.frame.draw(c, feet.x, feet.y, scale * 1.59)
}
