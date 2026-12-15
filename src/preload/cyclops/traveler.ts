import { smooth, type Point } from './game'
import { Etching } from './pixels'

// Project both footprints onto the same flat ground as the body. The
// supporting foot keeps a fixed world position until the other one lands.
const projection = (steps: number) => 1 / (1 + steps * 0.105)
const depth = (steps: number) => 14 * steps * projection(steps)
const strides = Array.from({ length: 97 }, (_, frame) => {
  const f = new Etching()
  const steps = frame / 16
  const size = projection(steps)
  for (const sign of [-1, 1]) {
    const first = sign === -1 ? 0 : 1
    const start = first + Math.max(0, Math.floor((steps - first) / 2)) * 2
    const swing = smooth(start, start + 0.86, steps)
    const lift = Math.sin(Math.PI * swing)
    const planted = Math.max(0, start - 0.65)
    const plantedAt = start === first ? 0 : planted
    const foot = plantedAt + (start + 1.35 - plantedAt) * swing
    const spread = 17 + 16 * (1 - smooth(0, 1, foot))
    const ankle = Math.round(9 + sign * ((spread * projection(foot)) / size - lift * 3))
    const heel = Math.round((depth(steps) - depth(foot)) / size - lift * 7)
    const knee = Math.round(9 + sign * (16 + lift * 4))
    const bend = Math.round(-22 + heel * 0.35 - 3 * lift)
    for (let y = -49; y <= heel; y++) {
      const x = Math.round(
        y < bend
          ? 9 + sign * 14 + ((knee - 9 - sign * 14) * (y + 49)) / (bend + 49)
          : knee + ((ankle - knee) * (y - bend)) / (heel - bend)
      )
      const r = y < bend ? 7 : y < heel - 10 ? 6 : 5
      f.row(y, x - r, x + r)
      if (y < bend || (heel - y) % 6 > 1) f.row(y, x - r + 2, x + r - 2, y < bend ? 3 : 7)
      if (y >= heel - 5) f.row(y, x - 6 + Math.min(0, sign * 4), x + 6 + Math.max(0, sign * 4), y === heel - 3 ? 4 : 15)
    }
  }
  return f
})

// Composite the body as a single silhouette before fading it, so the
// overlapping parts of the cloak and the legs darken at the same rate.
const layers = new WeakMap<CanvasRenderingContext2D, CanvasRenderingContext2D>()
export function traveler(
  c: CanvasRenderingContext2D,
  scenes: HTMLImageElement,
  feet: Point,
  scale: number,
  progress: number,
  draw = 0,
  ambient = 0
) {
  const opacity = 1 - smooth(0.1, 0.94, progress)
  if (opacity <= 0) return
  const steps = progress * 6
  if (!steps) {
    c.save()
    c.translate(feet.x - 56 * scale, feet.y - 132 * scale)
    c.scale(scale, scale)
    actor(c, scenes, 0, draw, ambient)
    c.restore()
    return
  }
  let layer = layers.get(c)
  if (!layer) {
    const canvas = c.canvas.ownerDocument.createElement('canvas')
    canvas.width = 132
    canvas.height = 160
    layer = canvas.getContext('2d')!
    layer.imageSmoothingEnabled = false
    layers.set(c, layer)
  }
  layer.clearRect(0, 0, 132, 160)
  layer.save()
  layer.translate(10, 8)
  actor(layer, scenes, steps, 0, ambient)
  layer.restore()
  const k = scale * projection(steps)
  c.save()
  c.globalAlpha = opacity
  c.drawImage(layer.canvas, feet.x - 66 * k, feet.y - depth(steps) * scale - 140 * k, 132 * k, 160 * k)
  c.restore()
}

function actor(c: CanvasRenderingContext2D, scenes: HTMLImageElement, steps: number, draw: number, ambient: number) {
  const stepping = steps > 0
  const sway = Math.sin(steps * Math.PI)
  if (stepping) {
    strides[Math.round(steps * 16)]!.draw(c, 56, 132, 1)
    c.translate(Math.round(sway * 3), -Math.round(2.5 * sway * sway))
    draw = 0.1 * (1 - Math.cos(steps * Math.PI))
  }
  // Keep the boots anchored. A breath lifts the shoulders first, then
  // the free edge of the cloak catches the draft. Ease out as control returns.
  const idle = (1 - smooth(0, 0.6, steps)) * (1 - smooth(0, 0.65, draw))
  const phase = (ambient % 3.6) * ((2 * Math.PI) / 3.6)
  const lift = Math.round(idle * 1.25 * (1 - Math.cos(phase)))
  const flutter = Math.round(idle * (2 * Math.sin(phase * 2) + Math.sin(phase * 3)))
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
  if (!lift && !flutter) c.drawImage(scenes, 822, 496, 112, 134, 0, 0, 112, 134)
  else {
    // The upper body and loose fabric overlap the belt and the shins.
    // Each part moves in whole source pixels to preserve the etched lines.
    c.drawImage(scenes, 822, 580, 112, 50, 0, 84, 112, 50)
    c.drawImage(scenes, 822, 496, 112, 88, 0, -lift, 112, 88)
    c.drawImage(scenes, 822, 553, 22, 43, 0, 57 - lift + flutter, 22, 43)
    c.drawImage(scenes, 844, 553, 14, 43, 22, 57 - lift + Math.round(flutter / 2), 14, 43)
  }
  c.restore()
  if (draw > 0) {
    c.translate(84, 45 - lift)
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
}
