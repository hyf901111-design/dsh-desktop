import { paintSheep } from './sheep'
import { paintCavern, paintAwakening } from './cavern'
import { drawStrafe } from './stride'
import cave from './cave.png?inline'
import scenes from './scenes.png?inline'
import giant from './giant.png?inline'
import hero from './hero.png?inline'
import {
  CaveGame,
  wakeCut,
  clamp,
  giantSize,
  mix,
  rushRadius,
  slamRadius,
  sweepAngle,
  sweepRadius,
  type Point
} from './game'

const paper = '#fff',
  ink = '#000'
const art = [scenes, cave, giant, hero]
export function loadArt() {
  return art.map((src) => {
    const image = new Image()
    image.src = src
    return image
  })
}
type Context = CanvasRenderingContext2D
const tau = Math.PI * 2
const round = Math.round
function dot(c: Context, x: number, y: number, r = 2) {
  c.fillRect(round(x), round(y), r, r)
}
function line(c: Context, a: Point, b: Point) {
  c.beginPath()
  c.moveTo(a.x, a.y)
  c.lineTo(b.x, b.y)
  c.stroke()
}
function sprite(c: Context, img: HTMLImageElement, frame: number, p: Point, size: number, left: boolean) {
  const side = img.naturalWidth / 4
  c.save()
  c.translate(round(p.x), round(p.y))
  if (left) c.scale(-1, 1)
  c.drawImage(img, side * (frame % 4), side * Math.floor(frame / 4), side, side, -size / 2, -size / 2, size, size)
  c.restore()
}
function scatter(c: Context, p: Point, t: number, radius: number, n: number) {
  for (let i = 0; i < n; i++) {
    const angle = 2.4 * i,
      r = (0.6 + 0.4 * Math.cos(i)) * radius * t
    dot(c, p.x + r * Math.cos(angle), p.y + r * Math.sin(angle) + radius * t * (t - 0.94), 1 + round(4 * (1 - t)))
  }
}
function telegraph(c: Context, g: CaveGame) {
  const { target: p, from: b } = g
  c.save()
  const shape = new Path2D()
  if (g.attack === 'slam') shape.arc(p.x, p.y, slamRadius, 0, tau)
  else if (g.attack === 'sweep') {
    shape.moveTo(b.x, b.y)
    shape.arc(b.x, b.y, sweepRadius, g.angle - sweepAngle, g.angle + sweepAngle)
    shape.closePath()
  } else {
    const angle = g.angle
    shape.arc(p.x, p.y, rushRadius, angle - Math.PI / 2, angle + Math.PI / 2)
    shape.arc(b.x, b.y, rushRadius, angle + Math.PI / 2, angle + Math.PI * 1.5)
    shape.closePath()
  }
  c.lineWidth = g.progress > 0.76 || g.phase === 'rush' ? 3 : 1.6
  if (g.progress < 0.75 && g.phase === 'warn') c.setLineDash([5, 5])
  c.stroke(shape)
  c.clip(shape)
  c.setLineDash([])
  c.lineWidth = 1.2
  for (let x = -g.height + ((g.age * 18) % 11); x < g.width; x += 11)
    line(c, { x, y: g.height }, { x: x + g.height, y: 0 })
  c.restore()
}
function rock(c: Context, p: Point, r: number) {
  c.save()
  c.translate(p.x, p.y)
  c.scale(r / 16, r / 16)
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(-16, 6)
  c.lineTo(-11, -9)
  c.lineTo(0, -15)
  c.lineTo(11, -10)
  c.lineTo(17, 3)
  c.lineTo(11, 12)
  c.lineTo(-8, 13)
  c.closePath()
  c.fillStyle = paper
  c.fill()
  c.stroke()
  c.fillStyle = ink
  c.beginPath()
  c.moveTo(-15, 6)
  c.lineTo(-8, -2)
  c.lineTo(-3, 6)
  c.lineTo(14, 3)
  c.lineTo(9, 12)
  c.lineTo(-8, 12)
  c.fill()
  for (let i = 0; i < 10; i++) dot(c, i - 10, ((i * 5) % 10) - 7)
  line(c, { x: 2, y: 5 }, { x: 7, y: -5 })
  c.restore()
}
function cursor(c: Context, p: Point) {
  c.save()
  for (const width of [4, 2]) {
    c.strokeStyle = width === 4 ? paper : ink
    c.lineWidth = width
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        c.beginPath()
        c.moveTo(p.x + 4 * x, p.y + 10 * y)
        c.lineTo(p.x + 10 * x, p.y + 10 * y)
        c.lineTo(p.x + 10 * x, p.y + 4 * y)
        c.stroke()
      }
  }
  c.restore()
}
function drawHero(c: Context, g: CaveGame, img: HTMLImageElement) {
  if (g.immune && Math.floor(g.immune * 12) % 3 === 1) return
  const pose =
    g.scene === 'lost'
      ? 6
      : g.scene === 'won'
        ? 7
        : g.charging || g.shot
          ? g.aim.y < g.hero.y - 30
            ? 5
            : 4
          : g.moving
            ? 1 + (Math.floor(g.time * 9) % 2)
            : 0
  const { x, y } = g.hero
  c.fillStyle = ink
  for (let i = -10; i <= 10; i += 2) dot(c, x + i, y + 18, 1)
  // A white keyline keeps the player visible when crossing the boss or warnings.
  c.save()
  c.shadowColor = paper
  c.shadowBlur = 4
  if (g.moving && (pose === 4 || pose === 5)) {
    c.translate(round(x), round(y))
    drawStrafe(c, img, pose, g.strideFrame, g.left)
  } else sprite(c, img, pose, { x, y }, 68, g.left)
  c.restore()
  if (g.charging) chargeMeter(c, g)
}
function chargeMeter(c: Context, g: CaveGame) {
  const { x, y } = g.hero
  c.save()
  if (g.scene === 'sleep') {
    const unit = Math.min(g.viewWidth / 360, g.viewHeight / 515)
    // Keep the bottom edge of the meter above the crest as the pane resizes.
    c.translate(0, 22 - Math.round(66 * unit))
  }
  c.fillStyle = paper
  c.fillRect(x - 24, y - 31, 48, 9)
  c.fillStyle = ink
  c.lineWidth = 1.5
  c.strokeRect(x - 24, y - 31, 48, 9)
  c.fillRect(x - 22, y - 29, 44 * g.charge, 5)
  if (g.charge === 1) for (const sign of [-1, 1]) dot(c, x + sign * 27 - 1, y - 28, 3)
  c.restore()
}
function drawBoss(c: Context, g: CaveGame, img: HTMLImageElement) {
  const { x, y } = g.boss
  c.save()
  for (let i = -44; i <= 44; i += 3) dot(c, x + i, y + 63 + Math.cos(i * 29) * 2)
  if (g.blink > 0) c.filter = 'invert(1)'
  sprite(c, img, g.frame, g.boss, giantSize, g.flip)
  c.restore()
  if (g.scene === 'won' || g.scene === 'lost') return
  const p = g.eye
  c.fillStyle = ink
  // Keep the single eye readable against the moving silhouette at 280px.
  c.beginPath()
  c.ellipse(p.x, p.y, 10, 7, 0, 0, tau)
  c.fill()
  c.fillStyle = paper
  c.beginPath()
  c.ellipse(p.x, p.y, 8, 5, 0, 0, tau)
  c.fill()
  c.fillStyle = ink
  dot(c, p.x + (g.flip ? -3 : 0) - 1, p.y - 2, 5)
  if (g.phase === 'stunned' || g.phase === 'warn') {
    c.font = 'bold 20px monospace'
    c.textAlign = 'center'
    c.fillText(g.phase === 'stunned' ? '* * *' : g.rage ? '!!' : '!', x, Math.max(19, y - 67))
  }
}
export function render(c: Context, g: CaveGame, images: HTMLImageElement[], reduced: boolean, hover: boolean) {
  const { width: w, height: h, scene } = g
  c.save()
  c.setTransform(c.canvas.width / g.viewWidth, 0, 0, c.canvas.height / g.viewHeight, 0, 0)
  c.translate(g.padX, g.padY)
  c.imageSmoothingEnabled = false
  c.fillStyle = paper
  c.fillRect(-g.padX, -g.padY, g.viewWidth, g.viewHeight)
  c.fillStyle = c.strokeStyle = ink
  if (!reduced && g.shake > 0)
    c.translate(round(Math.sin(g.age * 160) * g.shake * 15), round(Math.cos(g.age * 184) * g.shake * 18))
  if (scene === 'fight' || scene === 'won' || scene === 'lost') {
    const caveImage = images[1]!
    // The stone border extends beyond the playable floor in extra tall or wide panels.
    if (g.padY > 0) {
      for (let j = 0; j < g.padY; j += 36) {
        c.drawImage(caveImage, 0, 0, 100, 100, 0, -j - 36, w / 2, 36)
        c.drawImage(caveImage, 400, 0, 100, 100, w / 2, -j - 36, w / 2, 36)
        c.drawImage(caveImage, 0, 704, 100, 46, 0, h + j, w / 2, 36)
        c.drawImage(caveImage, 400, 704, 100, 46, w / 2, h + j, w / 2, 36)
      }
    }
    for (let j = 0; j < g.padX; j += 58) {
      c.drawImage(caveImage, 0, 50, 60, 635, -j - 58, 0, 58, h)
      c.drawImage(caveImage, 440, 50, 60, 635, w + j, 0, 58, h)
    }
    // Keep the arch and corner scenery at sprite scale, stretch only empty floor.
    const tile = Math.min(w, h * 1.2, 442)
    const side = (w - tile) / 2,
      edge = tile * 0.24
    c.drawImage(caveImage, 0, 0, 500, 120, side, 0, tile, edge)
    c.drawImage(caveImage, 0, 120, 100, 530, 0, edge, tile * 0.2, h - 2 * edge)
    c.drawImage(caveImage, 400, 120, 100, 530, w - tile * 0.2, edge, tile * 0.2, h - 2 * edge)
    c.drawImage(caveImage, 0, 650, 130, 100, 0, h - edge, tile * 0.26, edge)
    c.drawImage(caveImage, 370, 650, 130, 100, w - tile * 0.26, h - edge, tile * 0.26, edge)
    for (let i = 0; i < 50; i++) {
      const x = round(w * ((i * 0.618) % 1)),
        y = round(h * ((i * 0.177) % 1))
      dot(c, x, y, 1)
      dot(c, x + 3, y - 1, 1)
    }
    if (scene === 'fight' && (g.phase === 'warn' || g.phase === 'rush')) telegraph(c, g)
    for (const r of g.rocks) rock(c, r, r.radius)
    g.sheep.forEach((s, i) => paintSheep(c, s, i, g.time, reduced))
    drawBoss(c, g, images[2]!)
    if (scene === 'won' && !reduced) {
      const t = clamp((g.age - 0.28) / 1.55, 0, 1)
      const end = { x: w / 2, y: edge * 0.35 }
      const pos = mix(g.hero, end, t)
      pos.x += Math.sin(t * 45) * 2
      if (t < 1) sprite(c, images[3]!, 3, pos, round(68 - t * 30), false)
    } else drawHero(c, g, images[3]!)
    if (scene === 'won' && !reduced) {
      for (let i = 0; i < 46; i++) dot(c, (i * 137) % w, ((i * 0.3 + g.age * 0.29) % 1) * h, 2 + (i % 3))
    }
  } else {
    if (scene === 'wake' && (reduced || g.age >= wakeCut)) paintAwakening(c, g, images[0]!, g.age, reduced)
    else paintCavern(c, g, images[0]!, reduced)
    if (g.charging) chargeMeter(c, g)
  }
  if (g.shot) {
    const { start, end, progress } = g.shot
    const tip = mix(start, end, progress),
      tail = mix(start, end, Math.max(0, progress - 0.23))
    c.strokeStyle = paper
    c.lineWidth = 4
    line(c, tail, tip)
    c.strokeStyle = ink
    c.lineWidth = 2
    line(c, tail, tip)
    dot(c, tip.x - 2, tip.y - 2, 5)
  }
  if (g.active) {
    for (const f of g.effects) {
      const t = 1 - f.life / 0.55
      if (!reduced) scatter(c, f, t, f.impact ? 56 : 22, f.impact ? 18 : 7)
      if (f.text) {
        c.font = 'bold 21px monospace'
        c.textAlign = 'center'
        const x = clamp(f.x, 25, w - 25),
          y = Math.max(22, f.y - 22 - t * 41)
        c.lineWidth = 4
        c.strokeStyle = paper
        c.strokeText(f.text, x, y)
        c.fillText(f.text, x, y)
      }
    }
    if (hover) cursor(c, g.aim)
  }
  c.restore()
}
