import { Kit, PI, sides, TAU } from './kit'
import { boardroom, conference, windowBench } from './layout'
import { barrelChair, cup, plant, stack, tree } from './props'
import { displayStand, information, readingSeats, studyTables, windowRail } from './library-plan'
import { bronze, cream, ink, maple, oak, spruce, walnut } from './library-stacks'

function deskLight(k: Kit) {
  const s = k.surfaces
  k.cyl(0, 0.023, 0, 0.151, 0.046, bronze, s.metal, 0.82, 18)
  k.cyl(0, 0.25, 0, 0.022, 0.49, bronze, s.metal)
  for (const i of sides) k.rod([0, 0.392, 0], [i * 0.227, 0.486, 0], 0.014, bronze, s.metal)
  k.round(0, 0.545, 0, 0.586, 0.19, 0.276, 0.075, 0x226252, s.lacquer)
  k.slab(0, 0.46, 0, 0.585, 0.032, 0.273, 0.05, bronze, s.metal)
  k.box(0, 0.435, 0, 0.519, 0.023, 0.237, 0xffe9b3, s.light, 2.5)
  k.face(0, 0.007, 0, 1.238, 1.112, s.halo, 0xffce77, 1.125, -PI / 2)
}

function openBook(k: Kit, binding = spruce) {
  for (const side of sides) {
    const leaf = k.at(side * 0.133, 0.033, 0, 0, 1, 0, -side * 0.085)
    leaf.box(0, -0.021, 0, 0.278, 0.017, 0.386, binding)
    leaf.box(0, 0, 0, 0.262, 0.035, 0.363, 0xfff5dd)
    for (let i = 0; i < 7; i++)
      leaf.box(0, 0.019, (i - 3) * 0.036, i % 3 === 0 ? 0.136 : 0.185, 0.003, 0.008, 0xb2a18f)
  }
  k.box(0, 0.047, 0.147, 0.013, 0.007, 0.145, 0xb5412a)
}

function chair(k: Kit, cover: number) {
  const s = k.surfaces
  k.shadow(0, 0, 0, 1.203, 1.227)
  for (const i of sides) {
    for (const j of sides) k.rod([i * 0.287, 0.011, j * 0.288], [i * 0.225, 0.396, j * 0.224], 0.027, walnut, s.wood, 1.42)
    k.rod([i * 0.242, 0.343, -0.234], [i * 0.272, 0.881, -0.382], 0.029, walnut, s.wood)
  }
  k.slab(0, 0.376, 0, 0.635, 0.081, 0.612, 0.167, walnut, s.wood)
  k.round(0, 0.451, 0.008, 0.65, 0.096, 0.617, 0.044, cover, s.fabric)
  const back = k.at(0, 0.781, -0.341, 0, 1, -0.188)
  back.round(0, 0, 0, 0.721, 0.359, 0.117, 0.049, cover, s.fabric)
  back.round(0, 0.174, -0.009, 0.724, 0.042, 0.118, 0.019, oak, s.wood)
}

const deskY = 0.776
function desk(k: Kit, width: number, depth: number, surface = oak) {
  const s = k.surfaces
  k.shadow(0, 0, 0, width + 1.61, depth + 1.167)
  for (const i of sides) {
    const x = (width / 2 - 0.755) * i
    k.slab(x, 0.351, 0, 0.269, 0.706, depth * 0.676, 0.105, walnut, s.wood)
    k.slab(x, 0.048, 0, 0.294, 0.089, depth * 0.7, 0.12, bronze, s.metal)
  }
  k.slab(0, 0.688, 0, width - 0.146, 0.068, depth - 0.126, 0.187, walnut, s.wood)
  k.slab(0, deskY - 0.043, 0, width, 0.086, depth, 0.214, surface, s.wood)
}

export function study(k: Kit) {
  const s = k.surfaces
  for (const t of studyTables) {
    const bay = k.at(t.x, 0, t.z)
    bay.slab(0, 0.006, 0, 6.786, 0.012, 4.012, 0.375, 0xa19580, s.fabric)
    bay.slab(0, 0.013, 0, 6.68, 0.008, 3.906, 0.325, 0xc9bba4, s.fabric)
    desk(bay, t.width, t.depth, maple)
    bay.slab(0, deskY + 0.028, 0, 5.506, 0.056, 0.291, 0.127, walnut, s.wood)
    for (const j of [-1,0,1]) deskLight(bay.at(j * 1.913, deskY + 0.056, 0))
  }
  const rail = k.at(windowRail.x, 0, windowRail.z, PI / 2)
  desk(rail, windowRail.depth, windowRail.width)
  for (let i = -2; i <= 2; i++) {
    const f = rail.at(i * 1.96, 0, 0)
    f.box(0, 0.39, 0.1, 0.087, 0.752, 0.737, walnut, s.wood)
    f.round(0, 0.969, 0, 0.063, 0.403, 0.98, 0.026, 0x597468, s.fabric)
  }
  for (const [i,p] of readingSeats.entries()) {
    const f = k.at(p.x, 0, p.z, p.yaw)
    chair(f, i < 12 ? spruce : 0xab6840)
    f.slab(0, deskY + 0.006, 0.823, 1.152, 0.012, 0.481, 0.046, i < 12 ? 0x577468 : 0x994b31, s.fabric)
    if (i % 3 === 1) openBook(f.at(0.178, deskY + 0.013, 0.849, 0.12))
    else stack(f.at(-0.335, deskY + 0.016, 0.855, -0.122), 2 + i % 3)
    if (i >= 12) deskLight(f.at(0.685, deskY, 1.225, -0.539, 0.873))
    if (i % 2 === 0) cup(f.at(0.534, deskY + 0.014, 0.913), cream)
  }
}

export function seminar(k: Kit) {
  const s = k.surfaces
  const group = k.at(boardroom.x, 0, boardroom.z)
  group.slab(0, 0.009, 0, 6.09, 0.02, 4.111, 0.539, 0x54756e, s.fabric)
  desk(group, 3.927, 1.528, oak)
  for (const [i,p] of conference.entries()) {
    const seat = k.at(p.x, 0, p.z, p.yaw)
    chair(seat, 0xb97449)
    if (i % 3 === 0) openBook(seat.at(0, deskY, 0.607, -0.05, 0.82))
    else if (i % 3 === 1) stack(seat.at(-0.083, deskY, 0.568, 0.21), 2)
    else cup(seat.at(0.204, deskY, 0.65))
  }
  plant(group.at(0, deskY, 0, 0, 0.316), 101)
  const bench = k.at(windowBench.x, 0, windowBench.z)
  bench.slab(0, 0.204, 0, windowBench.width, 0.402, windowBench.depth, 0.075, walnut, s.wood)
  for (let j = -2; j <= 2; j++)
    bench.round(0.917 * j, 0.436, 0, 0.907, 0.089, 0.455, 0.041, 0xb97a4b, s.fabric)
}

export function entrance(k: Kit) {
  const s = k.surfaces, desk = k.at(information.x, 0, information.z)
  const {width,depth} = information
  desk.shadow(0, 0, 0, width + 1.494, depth + 1.017)
  desk.slab(0, 0.084, 0, width - 0.253, 0.169, depth - 0.265, 0.803, walnut, s.wood)
  desk.slab(0, 0.147, 0, width - 0.191, 0.042, depth - 0.158, 0.851, 0xffda90, s.light, 1.484)
  desk.slab(0, 0.578, 0, width - 0.124, 0.818, depth - 0.134, 0.875, spruce, s.paint)
  desk.slab(0, 0.952, 0, width - 0.04, 0.04, depth - 0.032, 0.897, bronze, s.metal)
  desk.slab(0, 1.028, 0, width, 0.118, depth, 0.937, 0xe6dcc7, s.stone)
  // A small book symbol is visible from the doorway even when the catalogue is shut.
  for (const i of sides) {
    const leaf = desk.at(i * 0.152, 0.535, 0.917, 0, 1, 0, i * 0.191)
    leaf.box(0, 0.038, 0, 0.255, 0.328, 0.027, 0xffdf91, s.light, 1.13)
    leaf.box(0, -0.185, 0, 0.293, 0.031, 0.047, bronze, s.metal)
  }
  for (const i of sides) {
    const terminal = desk.at(i * 0.738, 1.289, 0.476, 0.135 * i)
    terminal.box(0, -0.101, -0.096, 0.227, 0.208, 0.167, ink, s.metal)
    const screen = terminal.at(0, 0.077, 0, 0, 1, -0.553)
    screen.round(0, 0, 0, 0.733, 0.494, 0.069, 0.031, ink)
    screen.box(0, 0, 0.037, 0.649, 0.415, 0.009, 0x3d776c, s.light)
    screen.box(0, 0.044, 0.043, 0.47, 0.067, 0.008, 0xd8d6b5, s.light)
    for (const j of [-1,0,1]) screen.box(j * 0.156, -0.082, 0.044, 0.123, 0.116, 0.009, [0xdaa15d,0xeee3cf,0xb4d1c9][j+1]!, s.light)
  }
  plant(desk.at(1.585, 1.086, 0, 0, 0.394), 11)
  stack(desk.at(-1.523, 1.086, -0.056, -0.406, 1.295), 4)
  const stand = k.at(displayStand.x, 0, displayStand.z)
  stand.shadow(0, 0, 0, 3.849, 3.849)
  for (let l = 0; l < 3; l++) {
    const r = displayStand.radius - 0.416 * l
    const y = 0.206 + 0.43 * l
    const n = [16, 11, 0][l]!
    stand.cyl(0, y, 0, r, 0.417, oak, s.wood, 1, 48)
    stand.cyl(0, y + 0.204, 0, r + 0.024, 0.058, maple, s.wood, 1, 48)
    for (let j = 0; j < n; j++) {
      const book = stand.at(0, y + 0.241, 0, (j * TAU) / n).at(0, 0.136, r - 0.195, 0, 1, -0.503)
      book.box(0, 0, 0, 0.262, 0.335, 0.066, [0x99523a, spruce, ink, 0xebe3cc][j%4]!)
      book.box(0, 0.034, 0.035, 0.166, 0.024, 0.005, 0xcda871)
    }
  }
  plant(stand.at(0, 1.3, 0, 0, 0.573), 95)
}

export function lounge(k: Kit) {
  const s = k.surfaces
  tree(k.at(-9.616, 0, 8.796, 0, 1.12), 86)
  tree(k.at(-5.34, 0, 11.934, 0, 0.905), 92)
  tree(k.at(9.815, 0, 7.462), 44)
  const island = k.at(9.106, 0, 10.449)
  island.cyl(-0.602, 0.012, 0.014, 2.19, 0.024, 0xb9a978, s.fabric, 1, 64)
  island.cyl(-0.602, 0.025, 0.014, 2.123, 0.008, 0x628479, s.fabric, 1, 64)
  island.cyl(0, 0.305, 0, 0.527, 0.589, walnut, s.wood, 0.551, 25)
  island.cyl(0, 0.62, 0, 0.779, 0.071, maple, s.wood, 1, 36)
  openBook(island.at(-0.13, 0.657, 0.118, -0.387), 0x9f5a35)
  cup(island.at(0.449, 0.657, -0.139))
  barrelChair(k.at(7.619, 0, 10.187, 1.405), 0xc5824b)
  barrelChair(k.at(9.009, 0, 11.934, 3.128), 0xc5824b)
  const sofa = k.at(-8.287, 0, 11.795, PI)
  sofa.slab(0.52, 0.012, 1.03, 4.571, 0.024, 3.579, 0.399, 0xdacbb7, s.fabric)
  sofa.round(0, 0.286, 0, 3.844, 0.387, 0.991, 0.151, spruce, s.fabric)
  sofa.round(0, 0.714, -0.345, 3.789, 0.682, 0.281, 0.124, spruce, s.fabric)
  for (const j of [-1,0,1]) sofa.round(j * 1.163, 0.472, 0.117, 1.136, 0.177, 0.746, 0.081, 0x42776c, s.fabric)
  for (const i of sides) {
    sofa.round(i * 1.834, 0.574, 0, 0.261, 0.469, 0.926, 0.119, spruce, s.fabric)
    sofa.at(i * 1.385, 0.813, -0.019, 0, 1, -0.281, -i * 0.298).round(0, 0, 0, 0.512, 0.521, 0.196, 0.078, 0xd7a562, s.fabric)
  }
  const coffee = k.at(-7.422, 0, 10.246)
  coffee.slab(0, 0.246, 0, 1.367, 0.472, 0.507, 0.163, walnut, s.wood)
  coffee.slab(0, 0.499, 0, 1.986, 0.079, 0.787, 0.309, maple, s.wood)
  stack(coffee.at(-0.421, 0.539, 0, 0.264), 4)
  cup(coffee.at(0.338, 0.539, 0))
}
