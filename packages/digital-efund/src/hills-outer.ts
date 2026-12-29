import * as T from 'three'
import { areaName, districtOf, outerLots } from '../tools/home-lots.mjs'
import { place, plan } from './community'
import { outline, pitch, pointAt, streetYaw, townPoint } from './hills-overview'
import { plotFor, siteBoundary, residentialAreas } from './hills-plan'
import { Avenue, paintAtlas, streetFinishes } from './hills-kit'
import { districtLights, terrace } from './hills-park'
import { gardenFromAbove, shell } from './hills-villas'
import { homeDesign, houseZ } from './home-design'
import { home } from './town-glyphs'
import { offeredLots, type Resident, type TownHomes } from './resident'

const ns = 'http://www.w3.org/2000/svg'
type Address = { page: number; org?: string }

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
}

// One atlas for the residential areas. Only render the visible roofs and
// gardens, never build twelve street scenes or allocate twelve contexts.
function roofs(homes: Resident[], night: boolean, shared?: T.WebGLRenderer) {
  const sheet = document.createElement('canvas')
  const width = 128,
    height = 96
  sheet.width = width * 18
  sheet.height = height * 18
  sheet.className = 'park-roofs'
  sheet.style.width = (width * 100) / plan.width + '%'
  sheet.style.height = (height * 100) / plan.height + '%'
  place(sheet, 0, 0)
  const renderer = shared ?? new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
  const shadows = renderer.shadowMap.enabled
  const finishes = streetFinishes()
  const models = new Avenue(night, finishes)
  const lights = districtLights(night, 128, new T.Vector3())
  try {
    for (const area of outerLots) {
      const residents = homes.filter((h) => districtOf(h.lot) === area.page)
      if (!residents.length) continue
      const { lens } = residentialAreas[-area.page - 1]!
      const center = pointAt({ x: 0, y: 0, scale: 1 }, lens.x, lens.y, 0)
      const street = models.at().at(center.x, 0, center.z, 0, lens.scale)
      for (const resident of residents) {
        const p = plotFor(resident.lot)
        const design = homeDesign(resident.id, resident.blueprint ?? p.lot, resident.level,resident.look)
        const lot = street.at(p.x, terrace(p), p.z, p.yaw)
        gardenFromAbove(lot, design)
        shell(lot.at(0, 0.14, houseZ), design)
      }
    }
    const scene = new T.Scene()
    scene.add(models.finish(), lights.root)
    const camera = new T.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 700)
    camera.position
      .set(Math.sin(streetYaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(streetYaw) * Math.cos(pitch))
      .multiplyScalar(320)
    camera.lookAt(0, 0, 0)
    // The main atlas has just finished on this same transparent surface.
    // The outer roofs use directional lights without a second shadow map.
    renderer.shadowMap.enabled = false
    paintAtlas(renderer, sheet, 1, () => renderer.render(scene, camera))
    return sheet
  } finally {
    models.dispose()
    lights.dispose()
    finishes.dispose()
    renderer.shadowMap.enabled = shadows
    if (!shared) {
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }
}

export function parkAddresses(map: HTMLElement, near: HTMLElement) {
  const layer = document.createElement('div')
  layer.className = 'park-addresses'
  map.insertBefore(layer, near)
  const keys = new WeakMap<HTMLElement, Address>()
  let picture = ''
  function clear() {
    picture = ''
    const sheet = layer.querySelector<HTMLCanvasElement>('canvas.park-roofs')
    if (sheet) sheet.width = sheet.height = 1
    layer.replaceChildren()
  }
  function paint(data: TownHomes | undefined, night: boolean, shared?: T.WebGLRenderer) {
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
    for (const { area } of residentialAreas) {
      const node = document.createElement('button')
      node.type = 'button'
      node.dataset.outerLot = String(area.lot)
      node.setAttribute('aria-haspopup', 'dialog')
      node.setAttribute('aria-label', areaName(area.page))
      const occupied = residents.some((h) => districtOf(h.lot) === area.page)
      node.toggleAttribute('data-occupied', occupied)
      node.toggleAttribute('data-vacant', !occupied && area.lots.some((n) => available.has(n)))
      keys.set(node, { page: area.page, org })
      survey(node, area)
      if (node.hasAttribute('data-vacant')) node.append(residentialMarker())
      fragment.append(node)
    }
    if (residents.length) {
      try {
        fragment.append(roofs(residents, night, shared))
      } catch (error) {
        console.warn('住宅远景暂时无法显示', error)
      }
    }
    layer.append(fragment)
    picture = signature
  }
  return { paint, clear, pick: (target: HTMLElement) => keys.get(target) }
}
