import { Vector3 } from 'three'
import { areaName, districtOf, outerLots } from '../tools/home-lots.mjs'
import { place, plan } from './community'
import { outline, townPoint } from './hills-overview'
import { plotFor, siteBoundary, residentialAreas, yardWidth, yardDepth } from './hills-plan'
import { terrace, type Parcel } from './hills-park'
import { outerScales } from './hills-outer-scale'
import { tileSpan, type RoofTile } from './hills-roofs'
import type { porch } from './hills-porch'
import type { HillsStage } from './hills-stage'
import { homeDesign, houseScale, houseZ } from './home-design'
import { home } from './town-glyphs'
import { offeredLots, type Resident, type TownHomes } from './resident'

const ns = 'http://www.w3.org/2000/svg'
type Address = { page: number; org?: string; resident?: Resident }

export function residentialMarker() {
  const pin = document.createElement('i')
  pin.className = 'residential-marker'
  pin.setAttribute('aria-hidden', 'true')
  pin.innerHTML = home
  return pin
}

type Vertex = { x: number; y: number }
function survey(node: HTMLButtonElement, area: (typeof outerLots)[number]) {
  const { plots, lens } = residentialAreas[-area.page - 1]!
  // The same surveyed terraces define the map target and the actual
  // neighbourhood. A tall gable is selectable above the last garden.
  const ground = plots.flatMap((p) => siteBoundary(p).map((q) => townPoint(q, lens)))
  const corners = outline(ground)
  // A CSS clip path cannot add hits beyond its own box. Size the button
  // from the roofline too, leaving the drawn survey on the actual ground.
  const target = outline(
    corners.flatMap((p) => [
      { x: p.x - lens.scale * 0.25, y: p.y - lens.scale * 6.8 },
      { x: p.x + lens.scale * 0.25, y: p.y - lens.scale * 6.8 },
      { x: p.x - lens.scale * 0.25, y: p.y + lens.scale * 0.15 },
      { x: p.x + lens.scale * 0.25, y: p.y + lens.scale * 0.15 },
    ]),
  )
  const x = target.map((p) => p.x),
    y = target.map((p) => p.y)
  const x0 = Math.min(...x),
    y0 = Math.min(...y)
  const width = Math.max(...x) - x0,
    height = Math.max(...y) - y0
  const percent = (p: Vertex) => [((p.x - x0) * 100) / width, ((p.y - y0) * 100) / height]
  const points = corners.map(percent)
  place(node, x0 + width / 2, y0 + height / 2)
  node.style.width = (width * 100) / plan.width + '%'
  node.style.aspectRatio = String(width / height)
  node.style.setProperty(
    '--building',
    'polygon(' +
      target
        .map(percent)
        .map(([a, b]) => a + '% ' + b + '%')
        .join(',') +
      ')',
  )
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('preserveAspectRatio', 'none')
  const path = document.createElementNS(ns, 'polygon')
  path.setAttribute('points', points.map((p) => p.join(',')).join(' '))
  svg.append(path)
  node.append(svg)
  return { percent, width }
}

// Only the projected yard and roof take pointer events. In a bend, the
// transparent corners of the tile can lie over the next front door.
function silhouette({ plot, design }: Parcel) {
  const c = Math.cos(plot.yaw)
  const s = Math.sin(plot.yaw)
  const lens = { x: 50, y: 50, scale: 100 / tileSpan }
  const points = []
  for (const across of [-1, 1]) for (const along of [-1, 1]) {
    const corner = (x: number, z: number, y: number) =>
      townPoint({ x: x * c + z * s, y, z: z * c - x * s }, lens)
    points.push(corner(across * yardWidth / 2, along * yardDepth / 2, 0))
    points.push(corner(across * (design.width * houseScale / 2 + 0.3),
      houseZ + along * (design.depth * houseScale / 2 + 0.28), design.height))
  }
  return 'polygon(' + outline(points).map(p => p.x.toFixed(2) + '% ' + p.y.toFixed(2) + '%').join(',') + ')'
}

export function parkAddresses(
  map: HTMLElement,
  near: HTMLElement,
  preview: ReturnType<typeof porch>,
  parked: () => HillsStage | undefined,
) {
  const layer = document.createElement('div')
  layer.className = 'park-addresses'
  map.insertBefore(layer, near)
  const keys = new WeakMap<HTMLElement, Address>()
  let picture = ''
  function clear() {
    picture = ''
    if (layer.querySelector('[data-preview]')) preview.reset()
    for (const canvas of layer.querySelectorAll('canvas')) canvas.width = canvas.height = 1
    layer.replaceChildren()
  }
  function paint(data: TownHomes | undefined, night: boolean, render: (tiles: RoofTile[]) => void) {
    if (!data) return clear()
    const org = data.organization?.id
    const available = new Set(offeredLots(data))
    const residents = data.homes.filter((h) => districtOf(h.lot) < 0)
    const signature = JSON.stringify([
      org,
      night,
      residents,
      outerLots.map((p) => p.lots.some((n) => available.has(n))),
    ])
    if (picture === signature) return
    clear()
    layer.toggleAttribute('data-night', night)
    const fragment = document.createDocumentFragment()
    const tiles: RoofTile[] = []
    const scales = outerScales(residents.map(h => plotFor(h.lot)))
    for (const { area, lens } of residentialAreas) {
      const node = document.createElement('button')
      node.type = 'button'
      node.dataset.outerLot = String(area.lot)
      node.setAttribute('aria-haspopup', 'dialog')
      node.setAttribute('aria-label', areaName(area.page))
      const local = residents.filter((h) => districtOf(h.lot) === area.page)
      const occupied = local.length > 0
      node.toggleAttribute('data-occupied', occupied)
      node.toggleAttribute('data-vacant', !occupied && area.lots.some((n) => available.has(n)))
      keys.set(node, { page: area.page, org })
      const { percent, width } = survey(node, area)
      for (const resident of local) {
        const plot = plotFor(resident.lot)
        const scale = scales.get(plot.lot)!
        const point = townPoint({ ...plot, y: terrace(plot) }, lens)
        const [left, top] = percent(point)
        const tile = document.createElement('span')
        tile.dataset.outerHome = String(plot.lot)
        tile.setAttribute('aria-hidden', 'true')
        tile.style.left = left + '%'
        tile.style.top = top + '%'
        tile.style.width = (100 * tileSpan * scale) / width + '%'
        tile.style.zIndex = String(Math.round(100 * (point.y + 60)))
        tile.style.setProperty('--shrink', String(1 - lens.scale / scale))
        const canvas = document.createElement('canvas')
        canvas.className = 'park-roofs'
        canvas.setAttribute('data-ready', '')
        const parcel: Parcel = {
          home: resident,
          plot,
          design: homeDesign(resident.id, resident.blueprint ?? plot.lot, resident.level, resident.look),
          center: new Vector3(Math.sin(plot.yaw) * houseZ, 0.14, Math.cos(plot.yaw) * houseZ),
        }
        tile.style.setProperty('--home-outline', silhouette(parcel))
        tiles.push({ parcel, canvas })
        tile.append(canvas)
        tile.onpointermove = e => {
          const stage = parked()
          if (stage && !e.buttons && e.isPrimary && e.pointerType !== 'touch') preview.show(stage, parcel, true, tile)
        }
        tile.onpointerleave = tile.onpointerdown = preview.leave
        keys.set(tile, { page: area.page, org, resident })
        node.append(tile)
      }
      if (node.hasAttribute('data-vacant')) node.append(residentialMarker())
      fragment.append(node)
    }
    if (tiles.length) {
      try {
        render(tiles)
      } catch (error) {
        for (const { canvas } of tiles) canvas.parentElement?.remove()
        layer.append(fragment)
        console.warn('住宅远景暂时无法显示', error)
        return
      }
    }
    layer.append(fragment)
    picture = signature
  }
  function pick(target: HTMLElement, press?: PointerEvent) {
    const tile = press?.target instanceof Element && press.target.closest<HTMLElement>('[data-outer-home]')
    return tile && tile.parentElement === target ? keys.get(tile) : keys.get(target)
  }
  return { paint, clear, pick }
}
