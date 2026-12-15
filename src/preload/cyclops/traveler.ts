import { type Point } from './game'
import { PixelFrame, type Tile } from './pixels'

// Back three-quarter view. The crest, hair, headband and shoulder clasp
// are readable even when the traveller recedes to two screen pixels per cell.
const head = [
  '   #######',
  '  ##########',
  ' ####...#####',
  '###..###..###',
  '##..#...##.#',
  '#..##.#####',
  '#.##.#######',
  ' .###########',
  '  ##.......###',
  '  #.#########',
  '  #..##....#',
  '   #.##..#.#',
  '   #.##..###',
  '    ###..##',
  '     #####'
]
const tunic = [
  '    #######',
  '  ###.....###',
  ' ###.#####.#.#',
  '###.#.###.###.#',
  '##.#####.####.#',
  '##.####.###.#.#',
  ' #.###.###..##',
  '  #.#####..##',
  '  ##.......##',
  '  #####.#####',
  '  #...###...#',
  '  ###.#.##.##',
  ' ##.#.#.##..##',
  ' ##.#.#.###.##',
  '##..#.#..##..##',
  '##.##.##.###.##',
  ' ###.###..####',
  '    ##.###'
]
const cape = [
  '             ####',
  '           ####.###',
  '          ##..####.#',
  '         ##.#####.#',
  '        #########.#',
  '        ########.#',
  '       #########.#',
  '      #########.#',
  '     #######.#.##',
  '    #######.#.##',
  '   #######.##.#',
  '  #######.##.##',
  ' ######..###.#',
  ' ####..####.#',
  '###..####..##',
  '##.####..###',
  ' .###..###.#',
  '  #..####.#',
  '   ###.###',
  '       ##'
]
const shoulder = [
  '  ####  #####',
  ' #..########.#',
  '##.#......##.##',
  ' #..######..#.#',
  '  ##......##.#',
  '    ######  #'
]
const boots: Tile[] = [
  ['####', '##.#', '##.#', '.#.#', '####', '#..#', '####', '#..#', '####', '#####', '######'],
  ['####', '##.#', '##.#', '.#.#', '####', '#..#', '####', '#..#', '####', '#####'],
  ['####', '##.#', '##.#', '####', '#..#', '####', '..##', '.###', '###'],
  ['####', '##.#', '####', '#..#', '####', '#..#', '####', '###']
]
const nearBoot = boots.map((tile) => tile.map((row) => row.split('').reverse().join('')))
const steps = [0, 1, 2, 3, 2, 1, 0, 0, 0, 0, 0, 0]
const folds = [0, 1, 2, 2, 1, 0, -1, -1]
const hand = [' ###', '#.#.#', '####.', ' ###']
const bow = [
  '#',
  ' #',
  '  #',
  '  ##',
  '   #',
  '    #',
  '    #',
  '    ##',
  '     #',
  '     #',
  '     #',
  '    ##',
  '    #',
  '    #',
  '   #',
  '  ##',
  '  #',
  ' #',
  '#'
]

// Integer offsets for the supporting foot, passing foot and fabric.
// The six steps follow the same progress as the sound cues.
function pose(stride: number, wind: number, breath: number, pull: number) {
  const f = new PixelFrame()
  const near = steps[stride]!,
    far = steps[(stride + 6) % 12]!
  const sway = near > 1 ? 1 : far > 1 ? -1 : 0
  const bob = breath - (near === 3 || far === 3 ? 1 : 0)
  const x = sway + Math.floor(pull / 3)
  f.stamp(['    ..............', '  ...##..#..##......', ' #.#...###..###..#'], -10, -1)
  f.stamp(nearBoot[near]!, -6 + Math.min(1, near), -11)
  f.stamp(boots[far]!, 2 - Math.min(1, far), -11)
  f.stamp(tunic, x - 7, -27 + bob)
  for (const [i, row] of cape.entries()) {
    const offset = folds[(wind + 8 - Math.floor(i / 4)) % 8]!
    f.stamp([row], x - 16 + Math.round((offset * i) / 18), -26 + bob + i)
  }
  f.stamp(head, x - 8, -41 + bob)
  f.stamp(shoulder, x - 7, -27 + bob)
  const gripX = x + 10 + pull,
    gripY = -15 + bob - 2 * pull + sway
  // The forearm changes from hanging to extended in discrete frames.
  for (let i = 0; i <= 6; i++) {
    const u = i / 6
    const ax = Math.round(x + 6 + u * (gripX - x - 6))
    const ay = Math.round(-23 + bob + u * (gripY + 23 - bob) + pull * Math.sin(Math.PI * u) * 0.4)
    f.stamp([i === 4 ? '#..#' : '####'], ax - 1, ay)
    f.stamp(['###'], ax - 1, ay + 1)
  }
  const tip = gripX + 1
  f.stamp(bow, tip, gripY - 9)
  for (let i = -9; i <= 9; i++) f.dot(tip - Math.round((9 - Math.abs(i)) * pull * 0.19), gripY + i)
  f.stamp(hand, gripX - 2, gripY - 2)
  return f
}

let lastPose: { key: number; frame: PixelFrame } | undefined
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
  lastPose.frame.draw(c, feet.x, feet.y, scale * 3.08)
}
