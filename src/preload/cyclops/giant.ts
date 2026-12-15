import { giantSize, type CaveGame } from './game'

type Context = CanvasRenderingContext2D
// Pose in the 168px sheet's coordinates. Feet stay planted and the single
// eye follows the head by exactly the offset used for hits in CaveGame.eye.
function place(c: Context, g: CaveGame) {
  const s = giantSize / 168
  c.translate(Math.round(g.boss.x), Math.round(g.boss.y))
  c.scale(g.flip ? -s : s, s)
  c.translate(-84, -84)
}
const armL = new Path2D('M 0 45 H 78 L 73 59 68 63 64 72 53 84 40 97 37 109 H 0 Z')
const armR = new Path2D('M 107 54 L 143 53 152 123 114 125 114 106 103 91 105 81 108 71 105 66 Z')
const head = new Path2D('M 75 15 H 138 V 53 L 115 56 107 58 100 61 92 59 83 58 77 49 Z')
const trunk = new Path2D(
  'M 79 49 L 114 55 106 67 109 71 105 82 98 90 105 108 128 148 128 166 H 17 V 121 L 42 105 44 91 55 83 64 72 68 64 72 58 Z'
)
export function drawRoar(c: Context, img: HTMLImageElement, g: CaveGame) {
  place(c, g)
  const lift = g.roarLift
  function part(mask: Path2D) {
    c.save()
    c.clip(mask)
    c.drawImage(img, 336, 168, 168, 168, 0, 0, 168, 168)
    c.restore()
  }
  function spread(mask: Path2D, x: number, y: number, angle: number) {
    c.save()
    c.translate(x, y)
    c.rotate(angle * lift)
    c.translate(-x, -y)
    part(mask)
    c.restore()
  }
  spread(armL, 70, 58, 1.33)
  spread(armR, 112, 68, -1.57)
  part(trunk)
  c.translate(0, -Math.round(6 * lift))
  part(head)
  // Open the jaw between the original beard and cheekbones.
  const lower = 44 + Math.round(lift * 7)
  c.fillStyle = '#fff'
  for (let y = 37; y <= lower; y++) {
    const x = 92 - Math.round((y - 37) * 0.31)
    c.fillRect(x, y, Math.min(12, 7 + y - 37, 7 + lower - y), 1)
  }
  c.fillStyle = '#000'
  c.fillRect(93, 37, 4, 2)
  c.fillRect(98, 38, 2, 2)
  c.fillRect(89, lower, 4, 1)
}

// Use the outstretched arm for lateral blows. The other cell looks
// foreshortened and has the hand low enough to hit in front of the feet.
const low = {
  sx: 0,
  x: 74,
  y: 111,
  dx: 18,
  dy: 42,
  club: new Path2D('M 68 112 L 78 107 93 130 104 147 105 159 89 165 80 157 Z')
}
const high = {
  sx: 168,
  x: 107,
  y: 75,
  dx: 44,
  dy: -8,
  club: new Path2D('M 106 69 L 151 52 167 54 167 79 113 81 108 82 Z')
}
export function drawSmash(c: Context, img: HTMLImageElement, g: CaveGame) {
  place(c, g)
  const pose = g.frame === 5 ? high : low
  const dx = ((g.target.x - g.boss.x) * (g.flip ? -1 : 1) * 168) / giantSize + 84 - pose.x
  const dy = ((g.target.y - g.boss.y) * 168) / giantSize + 84 - pose.y
  const cell = () => c.drawImage(img, pose.sx, 168, 168, 168, 0, 0, 168, 168)
  c.save()
  const mask = new Path2D(pose.club)
  mask.rect(0, 0, 168, 168)
  c.clip(mask, 'evenodd')
  cell()
  c.restore()
  c.translate(pose.x, pose.y)
  c.rotate(Math.atan2(dy, pose === high ? Math.max(dx, 6) : dx))
  c.scale(Math.hypot(dx, dy) / Math.hypot(pose.dx, pose.dy), 1)
  c.rotate(-Math.atan2(pose.dy, pose.dx))
  c.translate(-pose.x, -pose.y)
  c.clip(pose.club)
  cell()
}
