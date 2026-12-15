import { PixelFrame } from './pixels'

// Distinct patterns for the two pots keep the handles and meander band
// intact on the smaller one, without shrinking a large sprite into it.
const amphora = new PixelFrame().stamp(
  [
    '     #######',
    '     #.....#',
    '      #####',
    '  ### #...# ###',
    ' #...##.#.##...#',
    '##.#.##.#.##.#.##',
    '#.#.##.###.##.#.#',
    '#..##.#####.##..#',
    ' #.#.###..##.#.#',
    ' ###.#######.###',
    '  #...........#',
    '  #.###.#.###.#',
    '  #.#.#.#.#.#.#',
    '  #.#.###.#.###',
    '  #...........#',
    '  #############',
    '   ##.####.###',
    '   ##.###.#.##',
    '    #####..##',
    '    ##.#..###',
    '     #######',
    '      #...#',
    '     #######'
  ],
  -8,
  -22
)
const jug = new PixelFrame().stamp(
  [
    '   #####',
    '    #.#',
    ' ## #.# ##',
    '#..##.##..#',
    '#.#.###.#.#',
    ' ##.###.##',
    '  #######',
    '  #.....#',
    '  #.#.#.#',
    '  #######',
    '   ##.##',
    '    ###',
    '   #####'
  ],
  -5,
  -12
)

// Each cel is bottom-aligned to the same coals. The top of the flame
// pulls away before the next tongue emerges from below.
const flames = [
  [
    '       #',
    '      ##',
    '      ##',
    '     ###',
    '     ####',
    '  #  ####',
    '  ## #####',
    '  ####.###  #',
    '  ###..### ##',
    ' ####..#####',
    ' ####...####',
    ' ####...####',
    '  ##.....###',
    '   ##...###'
  ],
  [
    '      #',
    '     ##',
    '     ##',
    '     ###',
    '      ###',
    '      ###',
    '  #  ####',
    '  ## ##### #',
    '  ####.#####',
    ' #####..####',
    ' ####...###',
    ' ####...####',
    '  ##.....###',
    '  ###...###'
  ],
  [
    '    #',
    '    ##',
    '     ##',
    '      #',
    '      ##',
    '      ###',
    '   #  ###  #',
    '   ######  #',
    '   ###### ##',
    '  ####.#####',
    ' ####..####',
    ' ###...####',
    ' ####...###',
    '  ##....####',
    '   ##...###'
  ],
  [
    '     #',
    '      ##',
    '      ##',
    '       ##',
    '   #   ## #',
    '   #  ### ##',
    '   ##.### ##',
    '   ####.####',
    '  ####..###',
    '  ####..####',
    ' ####...####',
    '  ###....##',
    '   ###..##'
  ],
  [
    '       #',
    '       ##',
    '   #   ##',
    '  ##  ###  #',
    '  ## ####  #',
    '  ####### ##',
    '  #####.####',
    ' ####.#.###',
    ' ####...###',
    '  ###....###',
    '  ###...####',
    '   ##...###'
  ],
  [
    '        #',
    '       ##',
    '       ##',
    '  #   ###',
    '  #   ###',
    ' ### #####',
    '  ####.###  #',
    '  ###..######',
    '  ###..#####',
    ' ####...####',
    '  ##.....##',
    '  ###...###',
    '   ###..##'
  ],
  [
    '        #',
    '        #',
    '       ##',
    '      ###',
    '  #   ###',
    '  ## ####  #',
    '  #######  ##',
    '  ####.######',
    ' ####..#####',
    ' ###...####',
    '  ###..####',
    '  ###...###',
    '  ###...####',
    '   ##..####'
  ],
  [
    '        #',
    '       ##',
    '      ##',
    '      ##',
    '     ###  #',
    '   # #### #',
    '   # #### ##',
    '  ####.#####',
    ' ####..#####',
    ' ####..####',
    ' ####...###',
    '  ###....###',
    '  ##....###',
    '   ##..###'
  ]
]
const logs = [
  '    ###.......###',
  '  ##...#######...##',
  ' #..##.##...##.##..#',
  ' ##...#..###..#...##',
  '   ###.##...##.###',
  ' #....#..###..#....#',
  '    ##..#...#..##'
]
function campfire(frame: number) {
  const tile = new PixelFrame()
  const flame = flames[frame % flames.length]!
  tile.stamp(flame, -7, 1 - flame.length)
  tile.stamp(logs, -10, 0)
  for (let n = 0; n < 5; n++) {
    const age = (frame + n * 5) % 16
    const x = Math.round(Math.sin(n * 4.7 + age * 0.45) * 4) + (n % 2 ? 4 : -4) - Math.floor(age / 5)
    tile.dot(x, -7 - age)
    if (age < 5) tile.dot(x, -8 - age)
  }
  // Embers, with a staggered glint on the ground below.
  for (let i = 0; i < 6; i++) {
    const x = ((i * 13 + (frame % 3)) % 27) - 13
    tile.dot(x, 5 + (i % 3))
  }
  return tile
}
const fireFrames = Array.from({ length: 16 }, (_, i) => campfire(i))

export function hearth(c: CanvasRenderingContext2D, w: number, h: number, unit: number, travel: number, time: number) {
  const pitch = unit * (2.92 + 0.36 * travel)
  amphora.draw(c, w * 0.109, h * (0.72 + 0.07 * travel), pitch)
  jug.draw(c, w * 0.166, h * (0.742 + 0.084 * travel), pitch)
  const fire = fireFrames[Math.floor(time * 10) % fireFrames.length]!
  fire.draw(c, w * (0.77 + 0.045 * travel), h * (0.703 + 0.094 * travel), pitch)
}
