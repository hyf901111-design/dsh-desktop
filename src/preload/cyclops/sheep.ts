import type { Sheep } from './flock'
import { PixelFrame } from './pixels'

// The wool catches light along the spine. Faces and hooves remain dark.
const wool = [
  '       ###   ####',
  '    ###########.####',
  '  #######.########.###',
  ' #######.###########.##',
  ' ###.########.###.#####',
  ' #######.######.####.##',
  ' ##.#####.##.########.##',
  '###.#.########.###.#.##',
  ' ##.####.#.##.##.##.#.#',
  ' ##.#.##.##.##.#.#..##',
  '  ##.#..#.##..#.#..#.#',
  '    ##.#..#..#..#.#.#',
  '      ##.#.#..####'
]
const head = [
  '     ##   #',
  '  #######.#',
  '##..#####.##',
  '  #..#.....#',
  '   #..#..#..#',
  '   #.........#',
  '    #....#.##',
  '     #...##',
  '      ###'
]
const grazing = [
  '##.##',
  '  ######',
  '  #....#####',
  '  #.....##',
  '  #.#....#',
  '  #....#.#',
  '   #....#',
  '   #....#',
  '   #.#..#',
  '    ####'
]
function frame(pose: number) {
  const f = new PixelFrame()
  const shift = [0, 0, 2, 0, -2, 0][pose]!
  const bob = pose > 1 && pose % 2 ? -1 : 0
  for (const [i, x] of [-10, -6, 4, 8].entries()) {
    const u = i === 0 || i === 3 ? 1 : -1
    const lift = pose > 1 && ((pose === 3 && u > 0) || (pose === 5 && u < 0)) ? 2 : 0
    for (let y = 0; y < 8 - lift; y++) {
      const dx = Math.round((u * shift * y) / 6)
      f.stamp([y === 7 - lift ? '###' : y < 4 ? '#.#' : '##'], x + dx, y)
    }
  }
  f.stamp([' ##', '###', '##', '#'], -15, -4 + bob)
  f.stamp(wool, -13, -8 + bob)
  if (pose === 1) {
    f.stamp(['####', ' #####', '  #####', '   ###'], 6, -3)
    f.stamp(grazing, 8, 0)
  } else {
    f.stamp(['   ####', ' #######', '########', '##.####', '###.##', '####'], 6, -9 + bob)
    f.stamp(head, 7, -13 + bob)
  }
  return f
}
const flockFrames = Array.from({ length: 6 }, (_, i) => frame(i))
const sizes = [1.15, 1, 0.96, 0.84]
export function paintSheep(c: CanvasRenderingContext2D, s: Sheep, i: number, time: number, reduced: boolean) {
  const cycle = (time + i * 1.71) % 4.4
  const pose = reduced ? 0 : s.walking ? 2 + Math.floor(s.stride) : cycle < 1.75 ? 1 : 0
  const jump = !reduced && s.startle > 0.28 ? Math.sin(((s.startle - 0.28) * Math.PI) / 0.3) * 7 : 0
  c.save()
  c.translate(Math.round(s.x), Math.round(s.y - jump))
  if (s.left) c.scale(-1, 1)
  flockFrames[pose]!.draw(c, 0, 0, sizes[s.rank]!)
  c.restore()
}
