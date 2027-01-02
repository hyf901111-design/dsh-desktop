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
import { sharedTable, studioPlan } from './studio-worktables'
import { artCart, draftingTable } from './studio-tools'
import { studioFigure } from './studio-figure'

// Each storey has the same minimum aisle and desk clearance. Only the
// selected storey needs meshes, even for a very large synced directory.
export const studioCapacity = 6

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

function trestle(desk: Kit, d: HomeDesign, side: number, seed: number, hue: number) {
  const s = desk.surfaces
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
}

// Keep the hovering portrait to one side of the keyboard so visitors
// can see the agent and the entire screen at the same time.
function workstation(station: Kit, d: HomeDesign, agent: StudioAgent, position: ReturnType<typeof studioPlan>['positions'][number]) {
  const s = station.surfaces
  const { side, yaw, kind } = position
  const shared = kind === 'run'
  const seed = seedOf(agent.id)
  const hue = [d.cloth, teal, 0x566991, 0xa65039, 0x8b6483][seed % 5]!
  station.shadow((shared ? -0.672 : -0.345) * side, 0.022, -0.026, 0.92, 0.71)
  const desk = station.at(0, 0, -0.776)
  if (!shared) desk.shadow(0, 0.022, 0, 2.36, 1.63)
  if (kind === 'drafting') draftingTable(desk, side, d.wood, d.trim, hue)
  else if (kind === 'trestle') trestle(desk, d, side, seed, hue)
  else desk.slab(0.105 * side, 0.811, 0.163, 1.243, 0.006, 0.498, 0.042, hue, s.fabric)
  keyboard(desk.at((shared ? 0.07 : -0.029) * side, kind === 'trestle' ? 0.81 : 0.815, 0.168, side * 0.048), porcelain)
  cup(desk.at((shared ? -0.98 : -0.719) * side, 0.81, 0.231, seed % 4, 1.14), hue)
  pencilCup(desk.at(-0.794 * side, 0.81, -0.226))
  const edge = (shared ? 0.964 : 0.719) * side
  if (seed % 2) {
    notebook(desk.at(edge, 0.81, 0.174, -0.19 * side), hue)
    plant(desk.at(edge * 1.10, 0.81, -0.184, 0, 0.15), seed, hue)
  } else {
    stack(desk.at(edge, 0.81, 0.145, 0.138 * side), seed % 3 + 2)
  }
  const display = desk.at((shared ? 0.364 : 0.032) * side, 0.81, -0.212, -yaw - side * (shared ? 0.281 : 0.385))
  display.slab(0, 0.019, 0, 0.41, 0.038, 0.201, 0.034, ink, s.metal)
  display.box(0, 0.167, -0.027, 0.085, 0.329, 0.046, ink, s.metal)
  const panel = display.at(0, 0.498, 0, 0, 1, -0.154)
  const bezel = panel.bezel(0, 1.182, 0.699, 0.061, 0.028, ink, s.metal)
  panel.monitor(agent.id, bezel, 0.008, 0.032, 1.121, 0.631, s.studioComputer)
  panel.box(0.52, -0.328, 0.032, 0.023, 0.009, 0.003, 0x98ffd5, s.light)
}

export function buildStudio(d: HomeDesign, surfaces: Surfaces, night: boolean, agents: StudioAgent[], mine = false) {
  const plan = studioPlan(agents.length)
  // Keep the cart opposite the stair landing, just beyond the last row.
  const corner = -studioStairSide(d)
  const cart = { x: corner * (plan.width / 2 - 0.768), z: plan.depth / 2 - 0.64 }
  const figures = agents.map((agent, index) => studioFigure(agent, plan.positions[index]!.side))
  const layer = Kit.build('home-studio', surfaces, (k) => {
    envelope(k, d, plan.width, plan.depth, night)
    artCart(k.at(cart.x, 0.02, cart.z, -corner * (mine ? 0.24 : 0.659), 0.86), mine)
    for (const table of plan.tables) if (table.kind === 'run') sharedTable(k, table)
    for (const [index, position] of plan.positions.entries()) {
      const { x, z, yaw, side, kind } = position
      const station = k.at(x, 0.009, z, yaw).at(0, 0, 0.469)
      workstation(station, d, agents[index]!, position)
      const portrait = kind === 'run'
        ? station.at(-0.689 * side, 1.431, -0.016, -yaw - 1.014 * side, 1.045).at(0.04, -1.39, 0.23)
        : station.at(-0.305 * side, -0.07, 0.222, 0, 1.08)
      portrait.mount(figures[index]!.mesh)
    }
  })
  // A mezzanine over the back wall leaves even completely furnished
  // floor plans untouched. The front edge clears the bookcase below.
  layer.scale.setScalar(loftScale)
  layer.position.set(0, loftHeight, -d.depth / 2 + landing - plan.depth * loftScale / 2)
  return {
    layer, plan, agents, cart,
    portrait: (index: number) => figures[index]!.center(),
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
  createdId?: string
  room: ReturnType<typeof buildStudio>
  open = false
  selected?: string
  page = 0
  agents?: StudioAgent[]
  unavailable = false
  constructor(private parent: T.Group, private d: HomeDesign, private surfaces: Surfaces, private night: boolean, private mine: boolean) {
    this.room = buildStudio(d, surfaces, night, [], mine)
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
    const next = buildStudio(this.d, this.surfaces, this.night, visible, this.mine)
    this.room.dispose()
    this.room = next
    this.parent.add(next.layer)
    return true
  }
}
