import * as T from 'three'
import type { StudioAgent } from '../../../src/shared/digital-office'
import type { HomeDesign } from './home-design'
import type { Surfaces } from './surfaces'
import { Kit, sides, random } from './kit'
import { cup, gold, ink, plant, porcelain, stack, teal } from './props'
import { atelier, notebook, pencilCup } from './studio-atelier'
import { landing, loftHeight, loftScale, studioStairs, studioStairSide } from './studio-stairs'
import { keyboard } from './workspace'
import { disposeScene } from './hills-kit'
import { seedOf } from './identity'
import { studioFigure } from './studio-figure'

// Each storey has the same minimum aisle and desk clearance. Only the
// selected storey needs meshes, even for a very large synced directory.
export const studioCapacity = 6
// Each layout leaves the back workbench and the landing clear. The signed
// angle alternates the side of the display that the agent works from.
const layouts: [number, number, number][][] = [
  [],
  [[0.12, 0.38, -1.015]],
  [[-1.454, 0.872, -0.794], [1.356, -0.201, 1.095]],
  [[-2.729, 0.768, -0.847], [-0.094, -0.465, -1.105], [2.539, 0.562, 0.878]],
  [[-1.506, -0.901, -1.033], [1.226, -1.233, 0.811], [-1.813, 1.664, -0.795], [1.388, 1.477, -1.071]],
  [[-2.583, -0.901, -0.835], [0.061, -1.495, 1.093], [2.648, -0.856, 0.846], [-1.455, 1.571, -1.105], [1.198, 1.905, 0.898]],
  [[-2.633, -0.938, -0.836], [-0.034, -1.529, -1.107], [2.61, -0.938, 0.876], [-2.656, 1.79, -1.086], [0.123, 1.253, 0.819], [2.72, 1.901, 1.063]],
]
export function studioPlan(count: number) {
  const positions = layouts[count]!.map(([x, z, yaw]) => ({x, z, yaw, side: yaw < 0 ? 1 : -1}))
  const width = count < 2 ? 6.38 : count === 2 ? 7.47 : count === 4 ? 8.05 : 9.1
  const depth = count < 2 ? 4.75 : count <= 3 ? 5.27 : count === 4 ? 6.59 : 7.1
  return { width, depth, positions }
}

function envelope(k: Kit, d: HomeDesign, width: number, depth: number, night: boolean) {
  const s = k.surfaces
  const rng = random(d.seed)
  const back = k.at(0, 0, -depth / 2)
  const edge = width / 2
  k.box(0, -0.126, 0, width + 0.14, 0.224, depth + 0.11, d.trim, s.wood)
  k.box(0, -0.105, depth / 2 + 0.064, width + 0.16, 0.036, 0.025, gold, s.metal)
  for (let i = 0; i < 20; i++)
    k.box(0, -0.019, depth * ((i + 0.5) / 20 - 0.5), width, 0.038, depth / 20 - 0.006, d.wood, s.wood, 0.92 + rng() * 0.2)
  back.box(0, 1.554, 0, width, 3.108, 0.158, d.wall)
  back.box(0, 3.112, 0, width + 0.17, 0.122, 0.235, d.trim, s.wood)
  back.box(0, 0.47, 0.085, width, 0.94, 0.10, d.cloth, s.wood)
  back.box(0, 0.924, 0.13, width, 0.059, 0.109, d.trim, s.wood)
  const stair = studioStairSide(d)
  for (const side of sides) {
    const wing = back.at(side * edge, 0, 0)
    wing.box(0, 1.54, 0, 0.192, 3.18, 0.22, d.trim, s.wood)
    const length = side === stair ? depth - 1.48 : depth
    wing.box(0, 0.244, length / 2, 0.138, 0.49, length, d.wall)
    wing.box(0, 0.49, length / 2, 0.167, 0.072, length, d.wood, s.wood)
  }
  atelier(k, d, width, depth, night, stair)
  studioStairs(k, d, width, depth)
}

// Keep the hovering portrait to one side of the keyboard so visitors
// can see the agent and the entire screen at the same time.
function workstation(station: Kit, d: HomeDesign, agent: StudioAgent, side: number, yaw: number) {
  const s = station.surfaces
  const seed = seedOf(agent.id)
  const hue = [d.cloth, teal, 0x566991, 0xa65039, 0x8b6483][seed % 5]!
  station.shadow(-0.345 * side, 0.022, -0.026, 0.92, 0.71)
  const desk = station.at(0, 0, -0.776)
  desk.shadow(0, 0.022, 0, 2.36, 1.63)
  for (const leg of sides) {
    if (leg === side && seed % 3 === 0) {
      const drawer = desk.at(leg * 0.641, 0, 0)
      drawer.box(0, 0.36, 0, 0.417, 0.696, 0.677, hue)
      for (let i = 0; i < 3; i++) {
        drawer.box(0, 0.151 + 0.219 * i, 0.346, 0.399, 0.201, 0.024, hue, s.paint, 1.22)
        drawer.box(0, 0.183 + 0.219 * i, 0.371, 0.141, 0.017, 0.029, gold, s.metal)
      }
    } else {
      for (const end of sides) {
        desk.rod([leg * 0.778, 0.017, end * 0.348], [leg * 0.696, 0.724, end * 0.135], 0.038, d.trim, s.wood, 1.37, 4)
        desk.cyl(leg * 0.778, 0.045, end * 0.348, 0.043, 0.057, gold, s.metal)
      }
      desk.box(leg * 0.748, 0.275, 0, 0.064, 0.061, 0.553, d.trim, s.wood)
    }
  }
  desk.box(0, 0.628, -0.184, 1.42, 0.159, 0.056, d.wood, s.wood)
  desk.round(0, 0.756, 0, 1.846, 0.108, 0.86, 0.044, seed % 2 ? 0xf1d8b4 : 0xd8aa7b, s.wood)
  keyboard(desk.at(-0.029 * side, 0.81, 0.168, side * 0.048), porcelain)
  cup(desk.at(-0.719 * side, 0.81, 0.231, seed % 4, 1.14), hue)
  pencilCup(desk.at(-0.794 * side, 0.81, -0.226))
  if (seed % 2) {
    notebook(desk.at(0.719 * side, 0.81, 0.174, -0.19 * side), hue)
    plant(desk.at(0.812 * side, 0.81, -0.184, 0, 0.15), seed, hue)
  } else {
    stack(desk.at(0.717 * side, 0.81, 0.145, 0.138 * side), seed % 3 + 2)
  }
  const display = desk.at(0.032 * side, 0.81, -0.212, -yaw - side * 0.385)
  display.slab(0, 0.019, 0, 0.41, 0.038, 0.201, 0.034, ink, s.metal)
  display.box(0, 0.167, -0.027, 0.085, 0.329, 0.046, ink, s.metal)
  const panel = display.at(0, 0.498, 0, 0, 1, -0.154)
  const bezel = panel.bezel(0, 1.182, 0.699, 0.061, 0.028, ink, s.metal)
  panel.monitor(agent.id, bezel, 0.008, 0.032, 1.121, 0.631, s.studioComputer)
  panel.box(0.52, -0.328, 0.032, 0.023, 0.009, 0.003, 0x98ffd5, s.light)
}

export function buildStudio(d: HomeDesign, surfaces: Surfaces, night: boolean, agents: StudioAgent[]) {
  const plan = studioPlan(agents.length)
  const figures = agents.map((agent, index) => studioFigure(agent, plan.positions[index]!.side))
  const layer = Kit.build('home-studio', surfaces, (k) => {
    envelope(k, d, plan.width, plan.depth, night)
    for (const [index, { x, z, yaw, side }] of plan.positions.entries()) {
      const station = k.at(x, 0.009, z, yaw).at(0, 0, 0.469)
      workstation(station, d, agents[index]!, side, yaw)
      station.at(-0.305 * side, -0.07, 0.222, 0, 1.08).mount(figures[index]!.mesh)
    }
  })
  // A mezzanine over the back wall leaves even completely furnished
  // floor plans untouched. The front edge clears the bookcase below.
  layer.scale.setScalar(loftScale)
  layer.position.set(0, loftHeight, -d.depth / 2 + landing - plan.depth * loftScale / 2)
  return {
    layer, plan, agents,
    world(x: number, y: number, z: number) {
      return layer.localToWorld(new T.Vector3(x, y, z))
    },
    greet(index: number, seconds: number) {
      if (index < 0) figures.forEach((figure, i) => figure.greet(seconds + 0.078 * i))
      else figures[index]?.greet(seconds)
    },
    update(t: number) {
      for (const figure of figures) figure.update(t)
    },
    dispose() {
      for (const figure of figures) figure.dispose()
      disposeScene(layer)
    },
  }
}

export class HomeStudio {
  room: ReturnType<typeof buildStudio>
  open = false
  selected?: string
  page = 0
  agents?: StudioAgent[]
  unavailable = false
  constructor(private parent: T.Group, private d: HomeDesign, private surfaces: Surfaces, private night: boolean) {
    this.room = buildStudio(d, surfaces, night, [])
    parent.add(this.room.layer)
  }
  get pages() {
    return Math.ceil((this.agents?.length ?? 0) / studioCapacity)
  }
  get index() {
    return this.room.agents.findIndex(a => a.id === this.selected)
  }
  snapshot() {
    return { agents: this.agents, page: this.page, open: this.open, selected: this.selected, unavailable: this.unavailable }
  }
  restore(from: ReturnType<HomeStudio['snapshot']>) {
    this.open = from.open
    this.selected = from.selected
    this.unavailable = from.unavailable
    this.show(from.agents, from.page)
  }
  show(agents: StudioAgent[] | undefined, page = this.page) {
    this.agents = agents
    const index = agents?.findIndex(a => a.id === this.selected) ?? -1
    if (index < 0) this.selected = undefined
    this.page = index >= 0 ? Math.floor(index / studioCapacity) : Math.max(0, Math.min(this.pages - 1, page))
    const first = this.page * studioCapacity
    const visible = agents?.slice(first, first + studioCapacity) ?? []
    const before = this.room.agents
    if (visible.length === before.length && visible.every((agent, i) =>
      before[i]!.id === agent.id && before[i]!.character === agent.character)) {
      this.room.agents = visible
      return false
    }
    const next = buildStudio(this.d, this.surfaces, this.night, visible)
    this.room.dispose()
    this.room = next
    this.parent.add(next.layer)
    return true
  }
}
