import * as T from 'three'
import { hallFocus } from './market-flight'
import { decorCatalog, type HomeItem } from '../../../src/shared/town-decor'
import { furniture } from './hills-placement'
import { Kit, PI, sides } from './kit'
import { tree, plant, stack, cup, barrelChair } from './props'
import { homeDesign, interiorDesign, houseZ } from './home-design'
import { shell, garden } from './hills-villas'
import { Avenue, disposeScene, streetFinishes } from './hills-kit'
import { hallWidth, hallDepth } from './hills-workshop'
import type { Surfaces } from './surfaces'

// The aisle, displays and their hit areas share local metres. Moving a stand
// here also moves its sign in the full-size view and the model on the street.
export type Counter = HomeItem['slot'] | 'expand'
export const counters = [
  { id: 'yard', name: '庭院花房', x: -5.37, z: -2.76 },
  { id: 'style', name: '建筑设计', x: 0, z: -2.76 },
  { id: 'roof', name: '屋面工坊', x: 5.37, z: -2.76 },
  { id: 'room', name: '软装搭配', x: -5.37, z: 2.5 },
  { id: 'expand', name: '住宅扩建', x: 0, z: 2.5 },
  { id: 'furniture', name: '家具展厅', x: 5.37, z: 2.5 },
] as const satisfies readonly { id: Counter; name: string; x: number; z: number }[]
const green = 0x234640,
  cream = 0xfff3d6,
  plaster = 0xf3e1c6,
  clay = 0xb35a39,
  iron = 0x344442
const brass = 0xd2a65c,
  oak = 0xc78c57,
  walnut = 0x795033,
  glow = 0xffefbc

function hanging(k: Kit, w: number) {
  const s = k.surfaces
  for (const j of sides) {
    k.box((j * w) / 2, -0.153, 0, 0.08, 0.406, 0.08, iron, s.metal)
    k.cyl((j * w) / 2, -0.38, 0, 0.109, 0.158, brass, s.metal)
    k.cyl((j * w) / 2, -0.51, 0, 0.249, 0.203, green, s.paint, 0.36, 22)
    k.cyl((j * w) / 2, -0.62, 0, 0.212, 0.036, glow, s.light, 1, 22)
    k.face((j * w) / 2, -0.635, 0.03, 0.994, 0.77, s.halo, 0xffe1a7)
  }
}
function stall(k: Kit, w: number, d: number, h: number) {
  const s = k.surfaces
  k.shadow(0, 0.015, 0, w * 1.39, d * 2.11)
  k.round(0, 0.087, 0, w - 0.156, 0.144, d - 0.137, 0.042, iron, s.metal)
  k.round(0, h / 2 + 0.047, 0, w - 0.066, h - 0.162, d - 0.066, 0.045, walnut, s.wood)
  const n = Math.floor(w / 0.103)
  for (let i = 0; i < n; i++)
    k.box(
      (i + 0.5 - n / 2) * 0.102,
      h / 2 + 0.041,
      d / 2 - 0.025,
      0.078,
      h - 0.247,
      0.052,
      oak,
      s.wood,
      0.89 + (i % 7) * 0.024,
    )
  k.round(0, h - 0.024, 0, w + 0.048, 0.113, d + 0.047, 0.041, cream, s.stone)
  k.box(0, h - 0.105, d / 2 - 0.014, w - 0.107, 0.023, 0.033, glow, s.light)
  k.box(0, 0.163, d / 2 - 0.012, w - 0.168, 0.032, 0.038, brass, s.metal)
}
function floor(k: Kit) {
  const w = hallWidth,
    d = hallDepth,
    s = k.surfaces
  k.box(0, -0.173, 0, w + 0.205, 0.319, d + 0.196, 0x594735, s.stone)
  k.box(0, -0.034, 0, w + 0.215, 0.043, d + 0.21, 0x987d5a, s.stone)
  for (let i = 0; i < 20; i++)
    for (let j = 0; j < 14; j++) {
      const edge = i === 0 || i === 19 || j === 0 || j === 13
      const x = ((i + 0.5 - 10) * w) / 20,
        z = ((j + 0.5 - 7) * d) / 14
      k.box(
        x,
        -0.021,
        z,
        w / 20 - 0.009,
        0.042,
        d / 14 - 0.009,
        edge ? 0x7f9584 : 0xeee0c5,
        s.stone,
        0.947 + ((i * 7 + j * 3) % 5) * 0.023,
      )
      if (i && j && (i + j) % 2 === 0)
        k.at(x - w / 40, 0.003, z - d / 28, PI / 4).box(0, 0, 0, 0.147, 0.005, 0.147, green, s.stone)
    }
  for (const j of sides) {
    k.box(0, 0.008, j * 4.624, w - 1.57, 0.012, 0.044, brass, s.metal)
    k.box(j * 7.183, 0.008, 0, 0.044, 0.012, d - 1.523, brass, s.metal)
  }
  k.box(0, -0.19, d / 2 + 0.09, w + 0.18, 0.118, 0.132, green)
  k.box(0, -0.072, d / 2 + 0.09, w + 0.18, 0.034, 0.132, brass, s.metal)
  for (const j of sides) {
    const wing = k.at(j * 6.25, 0, 5.22)
    wing.box(0, 0.289, 0, 3.58, 0.574, 0.341, 0xa65131, s.wood)
    wing.box(0, 0.603, 0, 3.74, 0.115, 0.46, cream, s.stone)
    wing.box(0, 0.116, 0.178, 3.59, 0.152, 0.047, walnut, s.wood)
  }
}
function backdrop(k: Kit, night: boolean) {
  const s = k.surfaces
  const back = k.at(0, 0, -5.34)
  back.box(0, 1.73, 0, 16.161, 3.462, 0.205, plaster, s.stone)
  back.box(0, 0.486, 0.078, 16, 0.984, 0.238, green, s.wood)
  back.box(0, 0.964, 0.168, 16, 0.074, 0.145, brass, s.metal)
  back.box(0, 3.527, 0.045, 16.297, 0.224, 0.416, green)
  back.box(0, 3.48, 0.264, 16.303, 0.04, 0.036, glow, s.light)
  for (const side of sides) {
    const pier = back.at(5.349 * side, 0, 0.103)
    for (let i = -1; i <= 1; i++) {
      const bay = pier.at(i * 1.472, 0, 0.03)
      bay.box(0, 2.106, 0, 1.384, 2.178, 0.116, iron)
      for (const j of sides)
        for (const h of [-1, 0, 1]) {
          bay.box(
            j * 0.316,
            2.113 + h * 0.674,
            0.068,
            0.576,
            0.61,
            0.067,
            night ? 0x25354e : h > 0 ? 0xbbd6d4 : 0xa3bdb5,
            s.light,
          )
          if (h < 0 || night)
            bay.box(j * 0.316, 2.108 + h * 0.674, 0.114, 0.526, 0.553, 0.012, night ? 0x313c4b : 0x849e88, s.etch)
        }
      bay.box(0, 1.049, 0.113, 1.429, 0.139, 0.281, cream, s.stone)
    }
    const column = back.at(side * 2.774, 0, 0.215)
    column.box(0, 2.271, 0, 0.471, 4.568, 0.476, oak, s.wood)
    column.box(0, 2.254, 0.234, 0.311, 4.54, 0.07, green)
    for (const f of [0.457, 3.402, 4.543]) {
      column.box(0, f, 0, 0.621, 0.164, 0.576, green)
      column.box(0, f - 0.114, 0, 0.609, 0.052, 0.556, brass, s.metal)
    }
    const edge = k.at(7.969 * side, 0, 0.012, (-side * PI) / 2)
    edge.box(0, 0.302, 0, 10.871, 0.601, 0.174, plaster, s.stone)
    edge.box(0, 0.658, 0, 10.941, 0.102, 0.244, green)
    for (let i = 0; i < 4; i++) {
      const wing = edge.at(side * (4.8 - 1.41 * i), 0, 0)
      wing.box(0, 1.857 - 0.192 * i, 0, 0.114, 3.731 - 0.384 * i, 0.126, green)
      wing.box(0, 0.38, 0.029, 0.26, 0.813, 0.267, green)
      if (i === 3) continue
      wing.box(-side * 0.704, 1.902 - 0.185 * i, 0.032, 1.377, 2.511 - 0.361 * i, 0.064, 0xbce0e6, s.glass)
      wing.at(-side * 0.704, 3.658 - 0.384 * i, 0, 0, 1, 0, 0.267 * side).box(0, 0, 0, 1.517, 0.117, 0.221, green)
    }
    hanging(pier.at(0, 3.532, 0.37), 2.64)
  }
  // A tiled green arch, in line with the clock and the arched lantern above.
  back.box(0, 2.42, 0.193, 5.378, 4.845, 0.133, green)
  for (let i = 0; i <= 28; i++) {
    const a = (PI * i) / 28,
      x = Math.cos(a) * 2.521,
      y = 1.435 * Math.sin(a)
    back
      .at(x, 3.345 + y, 0.303, 0, 1, 0, Math.atan2(-1.435 * Math.cos(a), 2.521 * Math.sin(a)))
      .box(0, 0, 0, 0.277, 0.087, 0.092, brass, s.metal)
  }
  for (let n = -12; n <= 12; n++) back.box(0.181 * n, 1.775, 0.29, 0.14, 2.667, 0.051, walnut, s.wood)
  back.box(0, 3.145, 0.246, 5.394, 0.16, 0.32, iron)
  back.box(0, 3.087, 0.408, 5.081, 0.033, 0.023, glow, s.light)
  for (const j of sides) hanging(back.at(j * 1.759, 3.226, 0.612), 0.623)
}
function nursery(k: Kit) {
  const s = k.surfaces
  k.round(0, 0.065, 0, 4.281, 0.126, 3.57, 0.057, 0x57785f, s.carpet)
  tree(k.at(-1.132, 0.111, -0.671, 0, 1.025), 4)
  const rack = k.at(0.79, 0.118, -1.134)
  for (const j of sides) rack.box(j * 1.121, 0.804, -0.156, 0.089, 1.61, 0.132, iron)
  for (let i = 0; i < 3; i++) {
    rack.box(0, 0.17 + 0.59 * i, 0, 2.378, 0.102, 0.724, walnut, s.wood)
    for (let j = 0; j < 4; j++)
      plant(
        rack.at((j - 1.5) * 0.544, 0.228 + 0.59 * i, 0, 0.613 * j, 0.335 + 0.056 * ((i + j) % 2)),
        i * 13 + j,
        j % 2 ? clay : cream,
      )
  }
  for (let j = 0; j < 5; j++) {
    const t = j / 4
    plant(
      k.at(-1.418 + 2.338 * t, 0.118, 0.344 + 0.29 * Math.cos(3 * t), 0.847 * j, 0.641 + 0.159 * Math.sin(2.44 * j)),
      j * 31,
      j % 2 ? plaster : clay,
    )
  }
  stall(k.at(0, 0.136, 1.354), 3.465, 0.754, 0.721)
  for (let j = -3; j <= 3; j++) {
    const p = k.at(j * 0.461, 0.885, 1.321, j, 0.26)
    plant(p, 7 + j, clay)
    for (let i = 0; i < 3; i++)
      p.ellipsoid(
        0.16 * Math.cos(i * 2.1),
        0.959 + 0.207 * i,
        0.193 * Math.sin(i * 2.1),
        0.219,
        0.137,
        0.145,
        j % 2 ? 0xffc55a : 0xb64539,
      )
  }
}
function roofRack(k: Kit) {
  const s = k.surfaces
  const samples = decorCatalog.filter((a) => a.slot === 'roof' && a.cost)
  const back = k.at(0, 0, -1.225)
  back.box(0, 1.258, 0, 4.132, 2.529, 0.238, walnut, s.wood)
  for (let i = 0; i < samples.length; i++) {
    const color = parseInt(samples[i]!.color.slice(1), 16)
    const tile = back.at((i - 2) * 0.757, 0.537, 0.364, 0, 1, -0.123)
    for (let j = 0; j < 6; j++)
      tile.box(0, 0.173 + j * 0.273, 0.044, 0.701, 0.315 + j * 0.013, 0.074, color, s.lacquer, 1 - 0.028 * j)
    tile.box(0, -0.064, 0.131, 0.658, 0.161, 0.123, cream, s.stone)
    tile.box(0, -0.064, 0.21, 0.31, 0.031, 0.017, iron)
  }
  back.box(0, 2.451, 0.082, 4.292, 0.137, 0.712, brass, s.metal)
  back.box(0, 2.348, 0.357, 4.062, 0.074, 0.115, glow, s.light)
  stall(k.at(0, 0, 0.876), 3.536, 1.284, 0.954)
  for (let j = 0; j < 5; j++) {
    const x = (j - 2) * 0.662
    const sample = k.at(x, 1.173, 0.773, 0, 1, 0.38)
    sample.box(0, -0.035, 0, 0.554, 0.059, 1.028, walnut, s.wood)
    for (let i = -1; i <= 1; i++)
      sample.box(i * 0.17, 0.05, 0, 0.128, 0.113, 0.985, parseInt(samples[j]!.color.slice(1), 16), s.lacquer)
  }
}

function living(k: Kit) {
  const s = k.surfaces
  const d = interiorDesign(homeDesign('lagoon', 3, 1, { room: 'linen' }), true)
  k.round(0, 0.047, 0.056, 4.251, 0.071, 3.476, 0.03, 0xa76a4e, s.carpet)
  k.round(0, 0.081, 0.061, 4.035, 0.027, 3.27, 0.015, 0xe1bf94, s.carpet)
  for (const j of sides) {
    k.box(0, 0.099, 0.063 + j * 1.456, 3.777, 0.009, 0.043, clay, s.carpet)
    k.box(j * 1.817, 0.099, 0.063, 0.047, 0.009, 2.883, clay, s.carpet)
  }
  const home = k.at(0.023, 0.1, 0)
  furniture(home.at(-0.243, 0, -0.831, 0.041), d, 'sofa')
  furniture(home.at(-0.206, 0, 0.484), d, 'table')
  furniture(home.at(1.522, 0, -0.86), d, 'lamp')
  barrelChair(home.at(1.271, 0, 0.887, -2.15, 1.116), clay)
  plant(home.at(-1.541, 0, 0.949, 0, 0.592), 3, green)
  const fabric = decorCatalog.filter((a) => a.slot === 'room' && a.cost)
  for (const [i, sample] of fabric.entries()) {
    const y = 1.714 - 0.083 * Math.abs(i - 2)
    const rail = home.at(0.615 * (i - 2), 0, -1.514)
    rail.box(0, y / 2, 0, 0.534, y, 0.096, parseInt(sample.color.slice(1), 16), s.carpet)
    rail.box(0, y - 0.083, 0.014, 0.586, 0.132, 0.181, brass, s.metal)
    for (const j of sides) rail.box(j * 0.196, y - 0.241, 0.065, 0.026, 0.273, 0.04, cream)
  }
}
function atelier(k: Kit) {
  const s = k.surfaces
  const d = interiorDesign(homeDesign('loft', 6, 1, { room: 'walnut' }), true)
  k.round(0, 0.063, 0, 4.241, 0.125, 3.58, 0.052, 0x4b756f, s.carpet)
  const studio = k.at(0, 0.137, 0)
  furniture(studio.at(-0.87, 0, -0.917, 0.127, 1.15), d, 'piano')
  furniture(studio.at(1.117, 0, -0.581, -0.34, 1.168), d, 'easel')
  furniture(studio.at(1.604, 0, 0.849, -0.22, 0.94), d, 'bust')
  furniture(studio.at(-0.97, 0, 0.869, 0.088, 0.976), d, 'vinyl')
  const stool = studio.at(0.348, 0, 0.78)
  stool.cyl(0, 0.267, 0, 0.083, 0.521, oak, s.wood)
  stool.cyl(0, 0.044, 0, 0.199, 0.069, iron, s.metal)
  stool.cyl(0, 0.566, 0, 0.323, 0.139, clay, s.fabric, 1, 24)
}
function architecture(k: Kit, models: Avenue, zone: (typeof counters)[number]) {
  const s = k.surfaces
  const expand = zone.id === 'expand'
  const top = expand ? 0.645 : 0.934
  const yaw = expand ? -0.18 : 0.106
  const oakTable = k.at(0, 0, -0.043, yaw)
  stall(oakTable, expand ? 3.694 : 4.13, expand ? 2.759 : 2.46, top)
  const scale = expand ? 0.204 : 0.146
  const street = models.at(zone.x, top + 0.068, zone.z - 0.043, yaw)
  for (const [i, style] of (expand ? ['riviera'] : ['timber', 'bauhaus']).entries()) {
    const house = homeDesign('hall', 5, expand ? 3 : 1, { style })
    const lot = street.at(expand ? 0 : (i - 0.5) * 1.874, 0, -0.057, 0, scale)
    garden(lot, house, true)
    shell(lot.at(0, 0.14, houseZ), house)
  }
  if (!expand) {
    plant(k.at(-1.934, 0, -1.805, 0, 0.836), 15, clay)
    plant(k.at(1.879, 0, -1.731, 0, 0.67), 31, clay)
    return
  }
  const desk = k.at(-1.464, 0, 1.351, 0.16)
  stall(desk, 1.648, 0.826, 0.84)
  desk.box(0, 0.888, 0, 1.152, 0.015, 0.57, 0x527287)
  for (const j of sides) {
    desk.box(j * 0.204, 0.913, 0, 0.341, 0.012, 0.349, cream)
    desk.box(j * 0.204, 0.921, 0, 0.303, 0.012, 0.311, 0x527287)
  }
  stack(desk.at(-0.61, 0.896, 0, 0.24, 0.66))
  cup(desk.at(0.598, 0.883, 0.041, 0.13, 0.904), cream)
}
function logotype() {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 206
  const p = c.getContext('2d')!
  p.textAlign = 'center'
  p.textBaseline = 'middle'
  p.fillStyle = '#fff2ca'
  p.font = '700 134px Arial, sans-serif'
  for (const [i, letter] of Array.from('MARKET').entries()) p.fillText(letter, 512 + (i - 2.5) * 136, 107)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, vertexColors: true })
}

export function marketHall(s: Surfaces, night: boolean, standalone = true): import('./hills-preview').Preview {
  const finishes = streetFinishes()
  const models = new Avenue(false, finishes)
  const sign = logotype()
  const root = Kit.build('市场', s, (k) => {
    floor(k)
    backdrop(k, night)
    k.face(0, 3.977, -4.915, 3.6, 0.742, sign)
    for (const zone of counters) {
      const at = k.at(zone.x, 0.014, zone.z)
      if (zone.id === 'yard') nursery(at)
      else if (zone.id === 'room') living(at)
      else if (zone.id === 'furniture') atelier(at)
      else if (zone.id === 'roof') roofRack(at)
      else architecture(at, models, zone)
    }
  })
  root.add(models.finish())
  const fill = new T.DirectionalLight(0xffe7c0, night ? 1.84 : 0.775)
  fill.position.set(-2, 10, 6)
  if (standalone) root.add(fill)
  return {
    root,
    width: 19.32,
    height: 13.7,
    focus: [0, hallFocus, 0],
    yaw: 0.211,
    pitch: 0.746,
    dispose() {
      models.dispose()
      disposeScene(root)
      sign.map?.dispose()
      sign.dispose()
      finishes.dispose()
    },
  }
}
