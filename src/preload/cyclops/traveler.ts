import { smooth, type Point } from './game'

type Context = CanvasRenderingContext2D
const { sin, cos, PI } = Math
const ink = '#000',
  paper = '#fff'
const paths = new Map<string, Path2D>()
function layer(c: Context, d: string, fill = ink, outline = paper, weight = 1.5) {
  let path = paths.get(d)
  if (!path) {
    path = new Path2D(d)
    paths.set(d, path)
  }
  c.fillStyle = fill
  c.fill(path)
  if (weight) {
    c.lineWidth = weight
    c.strokeStyle = outline
    c.stroke(path)
  }
}

// The foot follows the floor through the supporting half of the stride.
// On the return it comes up behind the knee before the next heel strike.
function leg(c: Context, side: number, phase: number, gait: number, shift: number) {
  const swing = sin(phase) * gait,
    lift = Math.max(0, cos(phase)) * gait
  const knee = side * (9 + 3 * gait) + shift * 0.38 + swing * 2
  const ankle = side * (12 - 4 * gait) + swing * 3
  const y = -3 + swing * 6 - lift * 11
  c.save()
  c.translate(ankle, y)
  c.scale(side, 1)
  c.rotate(-lift * 0.65)
  layer(c, 'M-5 -8 L4 -8 5 -4 11 0 10 3 -5 3Z')
  layer(c, 'M-5 0 L8 -1 9 1 -5 2Z', paper, ink, 0.6)
  c.restore()
  c.save()
  c.translate(knee, -25 + swing * 3)
  c.rotate(Math.atan2(knee - ankle, 25 + y - swing * 3))
  c.scale(side, (25 + y - swing * 3) / 25)
  layer(c, 'M-5 -17 6 -14 5 0 Q9 4 5 9 L3 20 -4 20 -5 10 -6 7Z')
  layer(c, 'M-5 4 L5 2 6 5 -4 8 4 12 3 14 -5 11Z M-4 16 H4 V18 H-4Z', paper, ink, 0)
  c.restore()
}

// A pinned shoulder and delayed travelling folds keep the hem moving
// after a step. The fabric stays attached when the torso turns.
function mantle(c: Context, t: number, gait: number, phase: number) {
  const edge = (v: number, across: number) => {
    const gust = sin(2.3 * t - v * 4) + 0.55 * sin(4.45 * t - v * 5) + 0.6 * gait * sin(phase - v * 4)
    const width = 31 + v * 19
    return {
      x: 13 - across * width - (18 + 6 * gust + gait * 8) * v * v,
      y: 7 + v * (54 + 5 * across) + v * v * (4 * sin(across * 10 + t * 2 - v * 4) + 3 * gust) - across * 4
    }
  }
  const trace = (offset: number, reverse = false) => {
    for (let i = 0; i <= 16; i++) {
      const p = edge((reverse ? 16 - i : i) / 16, offset)
      c.lineTo(p.x, p.y)
    }
  }
  c.beginPath()
  trace(0)
  for (let j = 1; j < 21; j++) {
    const p = edge(1, j / 21)
    c.lineTo(p.x, p.y + (j % 3 === 1 ? 2 : 0))
  }
  trace(1, true)
  c.closePath()
  c.lineWidth = 3
  c.strokeStyle = paper
  c.stroke()
  c.fillStyle = ink
  c.fill()
  c.fillStyle = paper
  for (const [origin, amount, length] of [
    [0.1, 0.13, 0.95],
    [0.34, 0.09, 0.84],
    [0.58, 0.17, 1],
    [0.84, 0.08, 0.81]
  ] as const) {
    c.beginPath()
    for (let i = 0; i <= 12; i++) {
      const v = i / 12,
        p = edge(0.09 + (length - 0.09) * v, origin * (0.45 + 0.55 * v))
      c.lineTo(p.x, p.y)
    }
    for (let i = 12; i >= 0; i--) {
      const v = i / 12,
        p = edge(0.09 + (length - 0.09) * v, origin * (0.45 + 0.55 * v) + amount * sin(PI * v))
      c.lineTo(p.x, p.y)
    }
    c.fill()
  }
  c.beginPath()
  c.strokeStyle = paper
  c.lineWidth = 1.3
  for (let i = 0; i <= 21; i++) {
    const p = edge(0.92, i / 21)
    c.lineTo(p.x, p.y)
  }
  c.stroke()
}

export function traveler(c: Context, feet: Point, scale: number, time: number, progress: number, draw: number) {
  const phase = progress * 6 * PI,
    gait = smooth(0, 0.12, progress) * (1 - smooth(0.84, 1, progress))
  const breath = sin(2.15 * time) + 0.25 * sin(3.6 * time)
  const shift = cos(phase) * 3 * gait + 0.85 * sin(1.48 * time) + 4 * draw
  const rise = 3.5 * gait * sin(phase) ** 2
  c.save()
  c.translate(feet.x, feet.y)
  c.scale(scale, scale)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.fillStyle = paper
  c.beginPath()
  c.ellipse(0, 1, 33, 6, 0, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = ink
  for (let i = 0; i < 33; i++) c.fillRect(((i * 23) % 65) - 33, 2 + ((i * 7) % 6), 1 + (i % 6), 1)
  leg(c, -1, phase, gait, shift)
  leg(c, 1, phase + PI, gait, shift)

  c.translate(shift, -96 - rise + breath * 1.25)
  c.rotate(-0.035 * sin(phase) * gait + 0.025 * draw)
  // Linen tunic, shoulder plates and greaves.
  layer(c, 'M-20 6 -7 0 10 2 19 9 14 35 23 56 10 60 -11 59 -22 55 -14 34Z')
  layer(c, 'M-14 28 Q0 33 16 27 L17 35 -15 38Z M9 39 16 56 10 57Z M1 40 6 58 1 57Z', paper)
  c.save()
  c.translate(15, 10)
  c.rotate(-0.12 - 0.16 * gait * sin(phase) - 1.08 * draw + 0.018 * breath)
  layer(c, 'M-3 -1 Q2 -6 6 0 L9 15 13 27 9 35 4 33 2 19 -5 11Z')
  layer(c, 'M2 15 10 13 12 22 4 25Z', paper)
  c.translate(10, 32)
  c.rotate(0.94 * draw + 0.13 * gait * sin(phase))
  c.beginPath()
  c.moveTo(4, -31)
  c.quadraticCurveTo(23, 0, 2, 30)
  c.strokeStyle = paper
  c.lineWidth = 6
  c.stroke()
  c.strokeStyle = ink
  c.lineWidth = 3
  c.stroke()
  c.beginPath()
  c.moveTo(4, -31)
  c.lineTo(2 - 20 * draw, 0)
  c.lineTo(2, 30)
  c.lineWidth = 1
  c.stroke()
  layer(c, 'M-4 -3 L4 -5 9 -1 6 5 -3 4Z')
  c.restore()
  mantle(c, time, gait, phase)
  layer(c, 'M-19 7 Q-11 -5 9 -3 L18 5 12 11 -5 18 -18 15Z', paper, ink, 2)
  layer(c, 'M-12 8 L1 11 13 5 7 11 -4 14Z', ink, paper, 0)
  c.translate(0.7 * breath + draw * 2, 1)
  c.rotate(0.035 * sin(time * 1.18) + 0.1 * draw)
  layer(c, 'M-8 -7 H8 V6 L-5 9 -9 5Z')
  layer(
    c,
    'M-10 -4 Q-16 -3 -12 -10 Q-15 -17 -9 -18 Q-8 -25 -3 -22 Q2 -28 6 -22 Q13 -23 12 -16 Q17 -13 12 -10 L14 -5 10 -4 10 0 Q8 4 3 1 L-7 3Z',
    paper,
    ink,
    2.5
  )
  layer(
    c,
    'M-12 -12 Q-3 -17 12 -12 L12 -10 Q2 -13 -11 -9Z M-8 -17 L-6 -20 0 -21 -4 -19Z M7 -9 L10 -8 10 -3 8 -4Z',
    ink,
    paper,
    0
  )
  c.restore()
}
