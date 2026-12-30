import * as T from 'three'
import type { StudioAgent } from '../../../src/shared/digital-office'
import type { HomeDesign } from './home-design'
import type { Surfaces } from './surfaces'
import { Kit, PI, sides, random } from './kit'
import { chair, cup, gold, ink, plant, porcelain, print, slats, stack, teal } from './props'
import { windows, lamp } from './hills-furniture'
import { keyboard } from './workspace'
import { disposeScene } from './hills-kit'
import { seedOf } from './identity'
import { studioFigure } from './studio-figure'

// Each storey has the same minimum aisle and desk clearance. Only the
// selected storey needs meshes, even for a very large synced directory.
export const studioCapacity = 6
export const loftScale = 0.6
const deskYaw = -0.79
export function studioPlan(count: number) {
  const columns = count === 4 ? 2 : Math.min(3, Math.max(1, count))
  const rows = Math.max(1, Math.ceil(count / columns))
  const width = Math.max(4.72, columns * 2.57 + 1.01)
  const depth = rows === 1 ? 4.23 : 6.48
  const positions = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns)
    const n = Math.min(columns, count - row * columns)
    const x = (index % columns - (n - 1) / 2) * 2.57
    const z = (row - (rows - 1) / 2) * 2.81 + 0.14
    return { x, z }
  })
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
  windows(back.at(0, 0, 0.091), d, Math.min(3.22, width - 2.65), night)
  for (const side of sides) {
    const wing = back.at(side * edge, 0, 0, -side * PI / 2)
    wing.box(0, 1.54, 0, 0.22, 3.18, 0.192, d.trim, s.wood)
    wing.box(side * depth / 2, 0.244, 0, depth, 0.491, 0.138, d.wall)
    wing.box(side * depth / 2, 0.49, 0, depth, 0.072, 0.167, d.wood, s.wood)
    const end = back.at(side * (edge - 0.525), 0, 0.131)
    slats(end.at(0, 1.548, 0.014), 0.863, 3.032, 0.092, d.wood)
    end.box(0, 2.922, 0.139, 0.713, 0.062, 0.215, d.trim, s.wood)
    end.box(0, 2.883, 0.147, 0.632, 0.032, 0.168, 0xffd388, s.light, 1.4)
    if (width > 5.4) {
      const shelf = back.at(side * (edge / 2 + 0.49), 0, 0.13)
      for (const y of [1.51, 2.15]) {
        shelf.box(0, y, 0.139, Math.max(0.71, edge - 2.89), 0.068, 0.303, d.wood, s.wood)
        stack(shelf.at(0, y + 0.04, 0.154, 0, 0.85), y < 2 ? 5 : 3)
      }
    }
    if (side > 0) {
      print(end.at(0, 2, 0.072, 0, 1.34), night)
      plant(end.at(-0.12, 0.012, 0.553), d.seed)
    } else {
      lamp(end.at(0.008, 0.006, 0.389), 1.79, 0xffdeb0)
      plant(end.at(0.013, 0.007, depth - 0.72, 0, 0.72), d.seed + 5, teal)
    }
  }
}

// In chair coordinates the keyboard sits under the hands of a seated
// office worker. Turn the display slightly inward to keep the glass visible.
function workstation(seat: Kit, d: HomeDesign, agent: StudioAgent) {
  const s = seat.surfaces
  const seed = seedOf(agent.id)
  const hue = [d.cloth, teal, 0x566991, 0xa65039, 0x8b6483][seed % 5]!
  chair(seat.at(0, 0, 0, PI), hue)
  const desk = seat.at(0, 0, -0.776)
  desk.shadow(0, 0.009, 0, 2.36, 1.63)
  for (const side of sides) {
    desk.box(side * 0.769, 0.39, 0, 0.062, 0.736, 0.612, d.trim, s.wood)
    desk.box(side * 0.769, 0.052, 0, 0.081, 0.071, 0.632, gold, s.metal)
  }
  desk.box(0, 0.62, -0.318, 1.521, 0.208, 0.056, d.wood, s.wood)
  desk.round(0, 0.756, 0, 1.846, 0.108, 0.86, 0.044, 0xf1d8b4, s.wood)
  keyboard(desk.at(-0.029, 0.81, 0.168), porcelain)
  cup(desk.at(-0.669, 0.81, 0.199, 0, 1.14), hue)
  if (seed % 2) plant(desk.at(0.755, 0.81, -0.186, 0, 0.3), seed, hue)
  else stack(desk.at(0.705, 0.81, 0.145, 0.138), 3)
  const display = desk.at(0.055, 0.81, -0.212, 0.18)
  display.slab(0, 0.019, 0, 0.41, 0.038, 0.201, 0.034, ink, s.metal)
  display.box(0, 0.167, -0.027, 0.085, 0.329, 0.046, ink, s.metal)
  const panel = display.at(0, 0.498, 0, 0, 1, -0.154)
  const bezel = panel.bezel(0, 1.182, 0.699, 0.061, 0.028, ink, s.metal)
  panel.monitor(agent.id, bezel, 0.008, 0.032, 1.121, 0.631, s.studioComputer)
  panel.box(0.52, -0.328, 0.032, 0.023, 0.009, 0.003, 0x98ffd5, s.light)
}

export function buildStudio(d: HomeDesign, surfaces: Surfaces, night: boolean, agents: StudioAgent[]) {
  const plan = studioPlan(agents.length)
  const figures = agents.map(studioFigure)
  const layer = Kit.build('home-studio', surfaces, (k) => {
    envelope(k, d, plan.width, plan.depth, night)
    if (!agents.length) {
      k.cyl(0, 0.014, 0.14, 1.262, 0.025, d.cloth, surfaces.carpet, 1, 42)
      k.ring(0, 0.031, 0.14, 1.134, 0.018, gold)
    }
    for (const [index, { x, z }] of plan.positions.entries()) {
      const seat = k.at(x, 0.009, z, deskYaw).at(0, 0, 0.469)
      workstation(seat, d, agents[index]!)
      seat.mount(figures[index]!.mesh)
    }
  })
  // A mezzanine over the back wall leaves even completely furnished
  // floor plans untouched. The front edge clears the bookcase below.
  layer.scale.setScalar(loftScale)
  layer.position.set(0, 3.208, -d.depth / 2 + 1.59 - plan.depth * loftScale / 2)
  return {
    layer, plan, agents,
    world(x: number, y: number, z: number) {
      return layer.localToWorld(new T.Vector3(x, y, z))
    },
    greet(index: number, seconds: number) {
      figures[index]?.greet(seconds)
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
