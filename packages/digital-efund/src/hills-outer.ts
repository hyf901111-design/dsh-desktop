import { address, outerLots } from '../tools/home-lots.mjs'
import { place, plan } from './community'
import { outerLens, townPoint } from './hills-overview'
import { plotFor, siteBoundary } from './hills-plan'
import { HillsStage, portraitSpan } from './hills-stage'
import type { Resident, TownHomes } from './resident'
import type { Surfaces } from './surfaces'

const ns = 'http://www.w3.org/2000/svg'
type Address = { lot: number; org?: string; resident?: string }

function survey(node: HTMLButtonElement, lot: number) {
  const corners = siteBoundary(plotFor(lot)).map((p) => townPoint(p, outerLens))
  const x = corners.map((p) => p.x),
    y = corners.map((p) => p.y)
  const x0 = Math.min(...x),
    y0 = Math.min(...y)
  const width = Math.max(...x) - x0,
    height = Math.max(...y) - y0
  const points = corners.map((p) => [((p.x - x0) * 100) / width, ((p.y - y0) * 100) / height])
  place(node, x0 + width / 2, y0 + height / 2)
  node.style.width = (width * 100) / plan.width + '%'
  node.style.aspectRatio = String(width / height)
  node.style.setProperty('--building', 'polygon(' + points.map(([a, b]) => a + '% ' + b + '%').join(',') + ')')
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 100 100')
  svg.setAttribute('preserveAspectRatio', 'none')
  const path = document.createElementNS(ns, 'polygon')
  path.setAttribute('points', points.map((p) => p.join(',')).join(' '))
  svg.append(path)
  node.append(svg)
}

export function parkAddresses(map: HTMLElement, near: HTMLElement, reduced: MediaQueryList) {
  const layer = document.createElement('div')
  layer.className = 'park-addresses'
  map.insertBefore(layer, near)
  const keys = new WeakMap<HTMLElement, Address>()
  let camera: HillsStage | undefined
  let picture = ''
  let timer = 0
  function release() {
    clearTimeout(timer)
    camera?.dispose()
    camera = undefined
  }
  function clear() {
    release()
    picture = ''
    layer.replaceChildren()
  }
  function paint(data: TownHomes | undefined, night: boolean, materials?: Surfaces) {
    if (!data || !materials) return clear()
    const org = data.organization?.id
    const available = new Set(data.homes.some((r) => r.mine) ? [] : data.vacantLots)
    const homes = new Map(data.homes.map((h) => [h.lot, h]))
    const sites = outerLots.filter((p) => homes.has(p.lot) || available.has(p.lot))
    const residents = sites.map((p) => homes.get(p.lot)).filter((p): p is Resident => !!p)
    const signature = JSON.stringify([org, night, residents, sites.map((p) => p.lot)])
    if (picture === signature) return
    clear()
    layer.toggleAttribute('data-night', night)
    const fragment = document.createDocumentFragment()
    // One shared context regardless of the number of occupied plots.
    const stage = () =>
      (camera ??= new HillsStage(
        document.createElement('canvas'),
        residents,
        night,
        materials,
        reduced,
        () => {},
        true,
        [],
        true,
      ))
    try {
      const unit = 16
      const street = document.createElement('canvas')
      const base = street.getContext('2d')!
      if (residents.length) {
        street.width = 128 * unit
        street.height = 96 * unit
        street.className = 'park-lanes'
        street.style.width = (128 * 100) / plan.width + '%'
        street.style.height = (96 * 100) / plan.height + '%'
        place(street, outerLens.x, outerLens.y)
        stage().streetSheet(street, unit)
        fragment.append(street)
      }
      for (const { lot } of sites) {
        const home = homes.get(lot)
        const node = document.createElement('button')
        node.type = 'button'
        node.dataset.outerLot = String(lot)
        node.setAttribute('aria-haspopup', 'dialog')
        node.setAttribute(
          'aria-label',
          home ? home.owner + '的家 · ' + address(lot) + ' 号' : address(lot) + ' 号地块 · 选地建房',
        )
        keys.set(node, { lot, org, resident: home?.id })
        if (!home) survey(node, lot)
        else {
          const plot = plotFor(lot)
          const { x, y } = townPoint({ ...plot, y: 1.25 }, outerLens)
          const size = portraitSpan * outerLens.scale
          place(node, x, y)
          node.className = 'park-home'
          node.style.width = (size * 100) / plan.width + '%'
          const roof = document.createElement('canvas')
          roof.className = 'venue-roof'
          const cut = document.createElement('canvas')
          const side = (roof.width = roof.height = size * unit)
          const left = Math.round(street.width / 2 + (x - outerLens.x) * unit - side / 2)
          const top = Math.round(street.height / 2 + (y - outerLens.y) * unit - side / 2)
          roof.getContext('2d')!.drawImage(street, left, top, side, side, 0, 0, side, side)
          base.clearRect(left, top, side, side)
          node.append(cut, roof)
          node.onpointerenter = node.onfocus = () => {
            if (cut.hasAttribute('data-ready')) return
            clearTimeout(timer)
            timer = window.setTimeout(() => {
              if (!node.isConnected || !node.hasAttribute('data-lit')) return
              const model = stage()
              const parcel = model.parcels.find((p) => p.home.lot === lot)!
              model.portrait(parcel, cut)
              cut.setAttribute('data-ready', '')
              node.setAttribute('data-cut', '')
            }, 55)
          }
        }
        fragment.appendChild(node)
      }
      layer.append(fragment)
      picture = signature
    } catch (error) {
      clear()
      console.warn('小镇外圈暂时无法显示', error)
    }
  }
  return { paint, clear, release, pick: (target: HTMLElement) => keys.get(target) }
}
