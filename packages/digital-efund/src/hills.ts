import { selectedItem, type HouseStyle, type HomeItem } from '../../../src/shared/town-decor'
import { readFloor, type FloorPlan } from '../../../src/shared/town-floor'
import { homeEditor } from './hills-editor'
import { parkAddresses, residentialMarker } from './hills-outer'
import { roofApproach } from './hills-outer-scale'
import { paintRoofs } from './hills-roofs'
import { porch } from './hills-porch'
import { labelComputer, type Computer, type HomeStop, type Stop } from './computer'
import { placeMonitor } from './monitor-outline'
import { createMarket } from './hills-market'
import { hallBase, hallFocus, type MarketTrip } from './market-flight'
import { workshopSite } from './hills-plan'
import { homeLevels, type HomeLevel } from '../../../src/shared/town-points'
import { place, plan } from './community'
import { desktop } from './desktop'
import { figureButton } from './hills-people'
import { studioControls } from './studio-controls'
import { placeEntrance } from './home-entrances'
import { studioCapacity } from './hills-studio'
import type { StudioAgent } from '../../../src/shared/digital-office'
import { HillsStage } from './hills-stage'
import { hillControls } from './hills-controls'
import type { Parcel } from './hills-park'
import { constructionSites } from './hills-sites'
import { offeredLots, townPages, type Resident, type TownHomes } from './resident'
import type { Surfaces } from './surfaces'
import type { MapView } from './town-camera'
import { address, districtOf, areaName } from '../tools/home-lots.mjs'
import { valley, gatePin, marketPin, townPoint, communityOutline } from './hills-overview'
import css from './hills.css?raw'

const interval = 5000
const community = areaName(0)
function defaultPage(data?: TownHomes) {
  return Math.max(0, districtOf(data?.homes.find((h) => h.mine)?.lot ?? data?.vacantLots?.[0] ?? 1))
}
const ease = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number) => Math.max(0, Math.min(1, n))

export function createHills(
  map: HTMLElement,
  near: HTMLElement,
  reduced: MediaQueryList,
  signal: AbortSignal,
  view: () => MapView,
  pause: (paused: boolean) => void,
  computer: Computer,
) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const button = document.createElement('button')
  const image = document.createElement('canvas')
  image.setAttribute('aria-hidden', 'true')
  button.id = 'town-hills'
  button.style.setProperty(
    '--building',
    'polygon(' + communityOutline.map(([x, y]) => x + '% ' + y + '%').join(', ') + ')',
  )
  button.type = 'button'
  button.setAttribute('aria-label', community)
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.width = (valley.width * 100) / plan.width + '%'
  button.style.aspectRatio = valley.width + ' / ' + valley.height
  place(button, valley.x, valley.y)
  const south = residentialMarker()
  south.hidden = true
  button.append(image, south)
  map.insertBefore(button, near)
  const store = document.createElement('button')
  store.id = 'town-market'
  store.type = 'button'
  store.hidden = true
  store.setAttribute('aria-haspopup', 'dialog')
  store.setAttribute('aria-label', '市场')
  map.insertBefore(store, near)
  function placeStore(scene: HillsStage) {
    const p = marketPin(scene.lens)
    place(store, p.x, p.y)
    store.style.width = (19.22 * scene.lens.scale * 100) / plan.width + '%'
    store.hidden = false
  }
  let restoreMap: (() => void) | undefined
  let directMarket = false
  let returningHome: { person: Resident; arrange: boolean } | undefined
  const modal = document.createElement('dialog')
  modal.id = 'hills-view'
  modal.setAttribute('aria-label', '住宅用地')
  document.body.append(modal)

  const preview = porch(button, modal)
  let parked: HillsStage | undefined
  const outer = parkAddresses(map, near, preview, () => parked)
  let requested: ReturnType<typeof outer.pick>
  let destination: Parcel | undefined
  button.onpointermove = (e) => preview.hover(parked, e)
  button.onpointerleave = button.onpointerdown = preview.leave
  window.addEventListener('blur', preview.leave, { signal })
  let surfaces: Surfaces | undefined
  let stage: HillsStage | undefined
  let homes: TownHomes | undefined
  let area = 0,
    revision = 0,
    timer = 0
  let night = false,
    reading = false,
    returning = false,
    leaving = false,
    refreshing = false,
    pending = false
  let phase = 0,
    frame = 0,
    last = 0,
    shelfTurn = 0
  let mouse:
    | { id: number; x: number; y: number; previousX: number; previousY: number; moved: boolean; lot?: number }
    | undefined
  let hovering: Parcel | 'market' | undefined
  const markers = new Map<Parcel, HTMLButtonElement>()

  let visible = false
  let picture = ''
  let preferredOrg: string | undefined
  let preferredArea = 0
  function release() {
    preview.reset()
    parked?.dispose()
    parked = undefined
  }
  function erase() {
    requested = undefined
    store.hidden = true
    south.hidden = true
    outer.clear()
    release()
    image.width = 1
    image.height = 1
    picture = ''
    image.removeAttribute('data-ready')
  }
  function pictureKey(residents: Resident[], available: number[]) {
    return JSON.stringify([night, residents, available])
  }
  function paint(data?: TownHomes, active?: HillsStage) {
    if (!surfaces) return
    const residents = data?.homes.filter(r => districtOf(r.lot) === preferredArea) ?? []
    const available = offeredLots(data).filter(lot => districtOf(lot) === preferredArea)
    south.hidden = residents.length > 0 || !available.length
    button.toggleAttribute('data-vacant', available.length > 0)
    const key = pictureKey(residents, available)
    const inPark = active && active.page < 0
    const existing = parked ?? active
    if (picture === key && existing) {
      outer.paint(data, night, tiles => existing.drawRoofs(tiles))
      return
    }
    release()
    try {
      const scene =
        (inPark ? undefined : active) ??
        (parked = new HillsStage(
          document.createElement('canvas'),
          residents,
          night,
          surfaces,
          reduced,
          locate,
          preferredArea,
        ))
      scene.aerial(image, scene === active, false, renderer =>
        outer.paint(data, night, tiles => paintRoofs(renderer, tiles, night)),
      )
      placeStore(scene)
      picture = key
      image.setAttribute('data-ready', '')
      if (inPark) release()
    } catch (error) {
      erase()
      console.warn('住宅全景暂时无法显示', error)
    }
  }
  function refreshOverview(poll = false) {
    if (!visible || modal.open || document.hidden || signal.aborted || !surfaces) return
    window.clearTimeout(timer)
    const turn = ++revision
    void (async () => {
      const response = await desktop
        ?.request({ action: 'homes', org: preferredOrg, ...(poll && { poll }) })
        .catch(() => undefined)
      if (turn !== revision || modal.open || !visible || signal.aborted) return
      const data: TownHomes | undefined =
        response?.status === 200 && Array.isArray(response.body?.homes) ? response.body : undefined
      if (!data || preferredOrg !== data.organization?.id) {
        preferredArea = defaultPage(data)
        preferredOrg = data?.organization?.id
      }
      preferredArea = Math.min(preferredArea, townPages(data) - 1)
      paint(data)
      timer = window.setTimeout(() => refreshOverview(true), interval)
    })()
  }

  const editor = homeEditor(signal, saveFloor)
  function openEditor(readOnly: boolean) {
    const home = stage?.currentParcel?.home
    if (!surfaces || !homes || !home || !modal.open || leaving || returning || reading || refreshing || stage?.moving)
      return
    editor.open(homes, home, surfaces, readOnly)
  }
  async function saveFloor(floor: FloorPlan | null, version: number, lot: number) {
    const self = stage?.currentParcel?.home
    if (
      !desktop ||
      !editor.active ||
      !homes ||
      !self?.mine ||
      self.lot !== lot ||
      homes.closet?.version !== version ||
      reading ||
      leaving ||
      refreshing
    )
      return false
    const order = ++revision,
      org = homes.organization?.id
    pending = false
    window.clearTimeout(timer)
    await desktop.request({ action: 'furnish-home', org, lot, version, floor }).catch(() => undefined)
    if (order !== revision || !modal.open || leaving || signal.aborted) return false
    await load(org, true)
    const fresh = homes?.homes.find((h) => h.mine && h.id === self.id)
    return (
      revision === order + 1 &&
      homes?.organization?.id === org &&
      fresh?.lot === lot &&
      JSON.stringify(fresh.interior ?? null) === JSON.stringify(readFloor(floor) ?? null)
    )
  }
  async function decorate(item: HomeItem, price: number, version: number, lot: number) {
    const self = homes?.homes.find((h) => h.mine)
    if (
      !desktop ||
      !homes ||
      !market.active ||
      reading ||
      editor.active ||
      leaving ||
      refreshing ||
      self?.lot !== lot ||
      homes.closet?.version !== version
    )
      return false
    const order = ++revision,
      org = homes.organization?.id
    pending = false
    window.clearTimeout(timer)
    // A successful write and a lost receipt are indistinguishable to the
    // browser. Re-read the directory, including its public projection, once.
    await desktop.request({ action: 'decorate-home', org, lot, sku: item.sku, price, version }).catch(() => undefined)
    if (order !== revision || !modal.open || leaving || signal.aborted) return false
    await load(org, true)
    const fresh = homes?.homes.find((h) => h.mine && h.id === self.id)
    if (revision !== order + 1 || homes?.organization?.id !== org || fresh?.lot !== lot) return false
    return item.slot === 'furniture'
      ? !!homes?.closet?.owned.includes(item.sku)
      : selectedItem(fresh.look, item.slot) === item.sku
  }
  // Both the aerial map and street view are centred in their viewport.
  // Project the real building, before any CSS zoom, on every resize.
  const trip: MarketTrip = {
    reduced,
    origin() {
      const { w, h, dx, dy, unit } = view()
      const y = hallBase + hallFocus
      if (directMarket && visible && parked) {
        const pin = townPoint({ ...workshopSite, y }, parked.lens)
        return { x: dx + pin.x * unit, y: dy + pin.y * unit, pixels: unit * parked.lens.scale }
      }
      if (stage && stage.page >= 0 && !stage.currentParcel && !stage.moving) {
        const pin = stage.workshopPoint(y)
        if (pin.x >= 0 && pin.y >= 0 && pin.x <= w && pin.y <= h)
          return { x: pin.x - w / 2, y: pin.y - h / 2, pixels: h / stage.span }
      }
    },
    track(shot) {
      if (!shot) {
        controls.wrapper.style.removeProperty('transform')
        modal.removeAttribute('data-shopping')
        if (directMarket && visible) {
          const { dx, dy } = view()
          map.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)'
          map.style.removeProperty('--park-markers')
        }
        return
      }
      modal.setAttribute('data-shopping', '')
      if (shot.park >= 1) return
      const { dx, dy, zoom } = shot
      if (directMarket && visible && parked) {
        const size = view()
        map.style.transform = 'translate3d(' + (dx + size.dx * zoom) + 'px,' +
          (dy + size.dy * zoom) + 'px,0) scale(' + zoom + ')'
        map.style.setProperty('--park-markers', String(1 - shot.hall))
      } else if (!directMarket && stage && trip.origin())
        controls.wrapper.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + zoom + ')'
    },
  }
  const market = createMarket(signal, {
    trip,
    upgrade,
    decorate,
    surfaces: () => surfaces,
    night: () => night,
    returnLabel: () => directMarket ? (visible ? '返回小镇' : '返回场景') : stage?.currentParcel ? '返回住宅' : '返回数字社区',
    canVisit: () => visible && !stage?.currentParcel,
    visit: (person, arrange = false) => {
      if (!directMarket) {
        if (person) visit(person, arrange)
        else controls.showLots()
        return
      }
      if (!homes || leaving) return
      directMarket = false
      modal.removeAttribute('data-store')
      modal.removeAttribute('data-ready')
      phase = 0
      returningHome = person ? { person, arrange } : undefined
      area = person ? districtOf(person.lot) : preferredArea
      controls.leave.focus({ preventScroll: true })
      changeArea(area)
      last = performance.now()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(tick)
    },
    dismiss: () => {
      if (directMarket && !market.active && modal.open && !refreshing) hide()
    },
  })
  function openMarket() {
    if (phase < 1 || !homes || !stage || stage.constructing || sites.open || editor.active || reading ||
        leaving || returning || refreshing) return
    controls.clearPicker()
    highlight()
    market.open(homes)
  }
  async function upgrade(level: HomeLevel) {
    if (!desktop || !homes || !market.active || reading || editor.active || leaving || refreshing) return false
    const self = homes.homes.find((r) => r.mine)
    if (!self?.level || self.level + 1 !== level || self.level !== homes.wallet?.level) return false
    // Don't let a directory read taken before the debit undo the receipt.
    const order = ++revision
    pending = false
    window.clearTimeout(timer)
    const result = await desktop.request({ action: 'upgrade-home', level }).catch(() => undefined)
    if (order !== revision || !homes || !modal.open || leaving || signal.aborted) return false
    const wallet: TownHomes['wallet'] = result?.body?.wallet
    if (result?.status === 200 && wallet?.level === level) {
      homes = { ...homes, wallet, homes: homes.homes.map((r) => (r.mine ? { ...r, level } : r)) }
      if (!directMarket) changeArea(area, true)
      market.update(homes)
      schedule()
      return true
    }
    // A lost response may already have spent the points. Never repeat the
    // debit on a timeout; read the authoritative level and balance instead.
    await load(homes.organization?.id, true)
    return false
  }
  const sites = constructionSites(
    signal,
    build,
    () => {
      stage?.frameLot()
      schedule()
    },
    () => stage,
  )
  function choose(lot: number) {
    if (
      !homes?.vacantLots?.includes(lot) ||
      !stage ||
      stage.currentParcel ||
      phase < 1 ||
      !modal.open ||
      leaving ||
      refreshing ||
      sites.open ||
      market.active
    )
      return
    highlight()
    preview.reset()
    controls.clearPicker()
    if (districtOf(lot) !== area) changeArea(districtOf(lot))
    if (!stage || !sites.choose(lot, homes)) return
    // Freeze a pending poll while choosing. The actual claim rechecks availability.
    revision++
    pending = false
    window.clearTimeout(timer)
  }
  async function build(lot: number, style: HouseStyle) {
    if (!sites.open || !desktop || !homes?.vacantLots?.includes(lot) || !stage || leaving) {
      sites.close()
      stage?.frameLot()
      return schedule()
    }
    const order = ++revision
    const org = homes.organization?.id
    const [result] = await Promise.all([
      desktop.request({ action: 'build-home', org, lot, style }).catch(() => undefined),
      stage.withdrawSample(),
    ])
    if (order !== revision || !modal.open || leaving || signal.aborted) return
    stage.holdLot()
    // The claim may have succeeded even when its receipt was lost. The
    // directory is authoritative for occupancy, design, level and ownership.
    await load(org, true)
    if (!homes || !stage || homes.organization?.id !== org || !modal.open || leaving || revision !== order + 1) return
    sites.close()
    const own = homes.homes.find((r) => r.mine)
    if (own && districtOf(own.lot) !== area) changeArea(districtOf(own.lot))
    const built = stage?.parcels.find((p) => p.home.mine)
    if (built) {
      // Do not replay an earlier build on a conflict, a routine refresh or a
      // move to a different lot. A lost receipt can still be verified above.
      const fresh = built.home.lot === lot && result?.status !== 409
      if (!fresh) controls.message('你已在 ' + address(built.home.lot) + ' 号地块建房')
      const showProgress = (label: string) => controls.message(label, () => stage?.completeBuild(), '跳过')
      stage.guide(
        built,
        () => {
          if (!stage?.parcels.includes(built)) return
          menu()
          if (fresh && !leaving) {
            controls.message('新家已建好，点击房屋即可进入')
            window.setTimeout(() => {
              if (stage?.parcels.includes(built) && !stage.currentParcel) controls.message()
            }, 1900)
          } else controls.message()
        },
        fresh ? showProgress : undefined,
      )
    } else {
      if (result?.status === 409 && !homes.vacantLots?.includes(lot)) {
        controls.message('这块地已被选走，请选择其他空地')
      } else {
        controls.message('暂时无法确认建房结果，请刷新后再试', () => void load(org))
      }
    }
  }
  const controls = hillControls(modal, {
    choose,
    market: openMarket,
    back,
    org: (id) => {
      if (homes?.organization?.id !== id) {
        // The transparent exterior must never keep the previous member
        // directory visible while another organisation is being checked.
        erase()
        void load(id)
      }
    },
    area: (index) => {
      if (index !== area) changeArea(index)
    },
    visit,
    zoom: (factor) => {
      highlight()
      preview.reset()
      stage?.pan(0, 0, factor)
    },
    overview: () => {
      highlight()
      preview.reset()
      stage?.overview()
    },
  })

  const self = figureButton('hills-self', () => {
    if (!stage || reading || returning || refreshing || stage.moving) return
    stage.toggleSelf(menu)
    menu()
  })
  // The native bridge validates the actual click against the open house and
  // its organization, just as it does for the study button.
  const host = figureButton('hills-host')
  modal.append(self.button, host.button)
  controls.arrange.onclick = () => openEditor(false)
  controls.awards.onclick = () => openEditor(true)

  function highlight(p?: Parcel | 'market') {
    if (p) sites.hover()
    if (hovering === p) return
    if (typeof hovering === 'object') markers.get(hovering)?.removeAttribute('data-lit')
    hovering = p
    if (p && stage) {
      if (p !== 'market') markers.get(p)?.setAttribute('data-lit', '')
      preview.show(stage, p, false)
    } else preview.leave()
    controls.stall.toggleAttribute('data-lit', p === 'market')
    controls.wrapper.toggleAttribute('data-home', !!p)
    locate()
  }
  function studioAction() {
    return !stage?.moving && !reading && !returning && !leaving && !refreshing && !computer.current
      ? stage?.studio : undefined
  }
  function focusStudio(open: boolean, index?: number) {
    const studio = studioAction()
    if (!stage || !studio) return
    const entering = open && !studio.open
    studio.open = open
    studio.selected = index === undefined ? undefined : studio.room.agents[index]?.id
    controls.leave.focus({ preventScroll: true })
    stage.frameStudio(entering, menu)
    menu()
  }
  const locateStudio = studioControls(modal,
    () => focusStudio(true),
    index => focusStudio(true, stage?.studio?.selected ? undefined : index),
    step => {
      const studio = studioAction()
      if (!stage || !studio?.open || studio.selected) return
      studio.show(studio.agents, studio.page + step)
      stage.studioChanged()
      menu()
    },
  )
  // Scope every reply to the actual cutaway. A late result from a previous
  // visit (even to the same person) must never populate a different house.
  let studioRead = 0
  let readingStudio: HillsStage | undefined
  let afterFlight: (() => void) | undefined
  async function syncStudio(resume?: string, force = false) {
    const scene = stage
    const studio = scene?.studio
    const resident = scene?.currentParcel?.home.id
    const org = homes?.organization?.id
    if (!scene || !studio || !resident || !desktop || returning || leaving || signal.aborted ||
        document.hidden || computer.current || (readingStudio === scene && !force && !resume)) return
    const turn = ++studioRead
    readingStudio = scene
    const result = await desktop.request({ action: 'home-studio', org, resident }).catch(() => undefined)
    if (result?.body?.agents?.length) await surfaces?.prepareStudio()
    if (turn !== studioRead) return
    readingStudio = undefined
    const apply = () => {
      if (scene !== stage || scene.studio !== studio || turn !== studioRead ||
          returning || leaving || signal.aborted || org !== homes?.organization?.id || computer.current) return
      const agents: StudioAgent[] | undefined = result?.status === 200 && Array.isArray(result.body?.agents)
        ? result.body.agents : undefined
      studio.unavailable = !agents
      const revoked = result?.status === 401 || result?.status === 403 || result?.status === 404
      // A sync notification can supersede the first read after creation.
      // Use the verified roster to find the new desk, even on another floor.
      const target = resume ?? studio.createdId
      const index = target ? agents?.findIndex(a => a.id === target) ?? -1 : -1
      if (agents || revoked) studio.createdId = undefined
      const visible = agents ?? (revoked ? undefined : studio.agents)
      const changed = studio.show(visible, index < 0 ? studio.page : Math.floor(index / studioCapacity))
      if (changed) scene.studioChanged()
    }
    if (scene.moving && studio.open) afterFlight = apply
    else {
      apply()
      if (scene === stage && !scene.moving && !computer.current) menu()
    }
  }
  window.addEventListener('odyssey:studio-changed', event => {
    if (!stage?.currentParcel?.home.mine || !stage.studio) return
    const id = (event as CustomEvent).detail
    if (typeof id === 'string' && stage.studio.open) stage.studio.createdId = id
    void syncStudio(undefined, true)
  }, { signal })

  const computers: HTMLButtonElement[] = []
  function openScreen(index: number, event: MouseEvent) {
    const person = stage?.currentParcel?.home
    if (!person || !stage || stage.moving || reading || leaving || returning || refreshing || computer.current) return
    const screen = stage.computers()[index]
    if (!screen) return
    const studio = stage.studio
    const stop = { id: person.id, lot: person.lot, org: homes?.organization?.id, index,
      ...(studio?.open
        ? { studioAgent: studio.room.agents[index]?.id, focused: !!studio.selected }
        : { focused: stage.people()?.focused }) }
    if (computer.open(event, stop, screen.ratio, () => stage?.computer(undefined, menu))) {
      locateComputers()
      stage.computer(index, computer.arrived)
    }
  }
  function locateComputers() {
    const screens = desktop?.computer && !reading && !returning && !refreshing && !stage?.moving && !computer.current ? stage?.computerOutlines() ?? [] : []
    while (computers.length > screens.length) computers.pop()!.remove()
    screens.forEach((outline, index) => {
      let button = computers[index]
      if (!button) {
        button = document.createElement('button')
        button.type = 'button'
        button.dataset.computer = String(index)
        button.setAttribute('aria-haspopup', 'dialog')
        button.onclick = event => openScreen(index, event)
        const previous = computers.at(-1) ?? controls.awards
        previous.after(button)
        computers.push(button)
      }
      const studio = stage?.studio
      const person = stage?.currentParcel?.home
      labelComputer(button, studio?.open ? studio.room.agents[index]?.name : person?.owner || person?.name)
      placeMonitor(button, studio?.selected && index !== studio.index ? undefined : outline)
    })
  }
  function locate(rendered?: HTMLCanvasElement) {
    // Only the renderer's callback still owns a valid WebGL back buffer.
    if (computer.current && 'lot' in computer.current) {
      if (stage && rendered === stage.canvas) computer.capture(stage.canvas)
      return
    }
    locateComputers()
    const entrances = stage?.entrances()
    locateStudio(!returning && !reading && !refreshing ? stage : undefined, entrances?.studio)
    const people = !reading && !returning && !refreshing ? stage?.people() : undefined
    self.place(people?.self, people?.focused)
    host.place(desktop?.openPeer && homes?.organization ? people?.peer : undefined, false, stage?.currentParcel?.home.owner)
    if (!stage) return
    const frame = view()
    const { w, h } = frame
    sites.locate(stage, w, h)
    if (stage.currentParcel) {
      if (!entrances) return
      const { study } = entrances
      const showcase = stage.showcase()
      if (showcase) {
        const w = Math.min(125, Math.max(80, showcase.size))
        const x = Math.max(w / 2 + 5, Math.min(frame.w - w / 2 - 5, showcase.x))
        const dy = Math.abs(x - study.x) < 97 && Math.abs(showcase.y - study.y) < 43 ? 43 : 0
        Object.assign(controls.awards.style, {
          left: x + 'px',
          top: Math.min(frame.h - 22, Math.max(80, showcase.y + dy)) + 'px',
          width: w + 'px',
        })
      }
      placeEntrance(controls.study, study)
      return
    }
    const placed: { x: number; y: number }[] = []
    const pin = stage.workshopPoint()
    const tag = controls.stall
    tag.hidden =
      stage.page < 0 ||
      !!stage.currentParcel ||
      !homes ||
      pin.y < 88 ||
      pin.y > h ||
      pin.x < 51 ||
      pin.x > w - 51 ||
      hovering !== 'market'
    tag.style.left = pin.x + 'px'
    tag.style.top = pin.y + 'px'
    if (!tag.hidden) placed.push(pin)
    // Several streets can overlap in projection. Avoid labels colliding at
    // the skyline or covering a nearer house when the map is zoomed out.
    const sorted = [...markers].sort(([a], [b]) => Number(b === hovering) - Number(a === hovering))
    for (const [p, node] of sorted) {
      const q = stage.project(p.center, p.design.height + 0.22)
      const lit = hovering === p
      const label = stage.span < 85 && q.y > 97 && q.x > 60 && q.x < w - 60 && q.y < h + 5
      const obscured = !label || placed.some((z) => Math.abs(z.y - q.y) < 40 && Math.abs(z.x - q.x) < 126)
      node.hidden = !lit && obscured
      if (node.hidden) continue
      const x = Math.max(55, Math.min(w - 55, q.x)),
        y = Math.max(92, Math.min(h - 8, q.y))
      placed.push({ x, y })
      node.style.left = x + 'px'
      node.style.top = y + 'px'
    }
  }
  function makeMarkers() {
    preview.leave()
    hovering = undefined
    markers.clear()
    controls.pins.replaceChildren()
    controls.wrapper.removeAttribute('data-home')
    controls.stall.removeAttribute('data-lit')
    for (const p of stage?.parcels ?? []) {
      const pin = document.createElement('button')
      pin.type = 'button'
      const owner = p.home.owner
      const name = document.createElement('span')
      name.textContent = owner
      const number = document.createElement('small')
      number.textContent = address(p.home.lot)
      pin.append(name, number)
      pin.setAttribute('aria-description', p.home.level ? homeLevels[p.home.level - 1]!.name : '')
      pin.setAttribute('aria-label', '进入' + owner + '的家 · ' + number.textContent)
      pin.toggleAttribute('data-self', p.home.mine)
      pin.onpointerenter = () => {
        if (!mouse) highlight(p)
      }
      pin.onpointerleave = () => highlight()
      pin.onfocus = () => highlight(p)
      pin.onblur = () => highlight()
      pin.onclick = () => visit(p.home)
      markers.set(p, pin)
      controls.pins.append(pin)
    }
    locate()
  }
  function menu() {
    const resident = stage?.currentParcel?.home
    if (afterFlight && !stage?.moving) {
      const apply = afterFlight
      afterFlight = undefined
      apply()
    }
    const studio = stage?.studio
    controls.show(homes, area, resident, !stage?.moving && !returning, reading, studio?.open
      ? { total: studio.agents?.length, close: studio.room.agents[studio.index]?.name } : undefined)
    modal.toggleAttribute('data-studio', !!studio?.open)
    modal.dataset.level = reading ? 'study' : resident ? 'house' : 'map'
    locate()
  }
  function readyShelf() {
    if (!reading || !shelfTurn) return
    window.dispatchEvent(new CustomEvent('odyssey:reading-ready', { detail: shelfTurn }))
    shelfTurn = 0
  }
  function loseStudy() {
    if (!reading) return
    reading = false
    window.dispatchEvent(new Event('odyssey:leave-study'))
  }
  function paintArea(current: HillsStage) {
    if (!homes) return
    if (current.page >= 0) preferredArea = current.page
    paint(homes, current)
  }
  function changeArea(index: number, keep = false, resume?: Stop & HomeStop) {
    if (!homes || !modal.open || !surfaces) return
    area = index
    const inPark = index < 0
    const residents = homes.homes.filter((r) => districtOf(r.lot) === index)
    const old = keep && stage?.bookmark()
    const same = old && old.resident !== undefined && !returning && residents.some((r) => r.id === old.resident)
    const stop = computer.current
    const screen = stop && 'lot' in stop ? stop : undefined
    if (!same) loseStudy()
    mouse = undefined
    controls.wrapper.removeAttribute('data-dragging')
    const offers = offeredLots(homes)
    const available = offers.filter((lot) => districtOf(lot) === index)
    const reuse = !inPark && parked && pictureKey(residents, available) === picture ? parked : undefined
    if (reuse) parked = undefined
    release()
    const canvas = reuse?.canvas ?? document.createElement('canvas')
    canvas.setAttribute('aria-label', '住宅地图，可拖动或滚轮缩放')
    sites.close()
    controls.wrapper.replaceChildren(canvas)
    // Keep only the view while switching districts. Release the detached
    // renderer before allocating a new one, including during roster updates.
    stage?.dispose()
    stage = undefined
    sites.bind(controls.wrapper, homes, index)
    try {
      stage = reuse ?? new HillsStage(canvas, residents, night, surfaces, reduced, locate, index, resume?.lot)
      if (reuse) stage.arrive(view().w, view().h)
      // Follow the exact garden that was clicked. The old projection is
      // usable only after the same organization and residents are verified.
      if (destination && reuse?.parcels.includes(destination)) stage.approach(destination)
      const selected = requested?.resident
      if (inPark && selected && requested?.org === homes.organization?.id) {
        const match = stage.parcels.find(p => p.home.id === selected.id && p.home.lot === selected.lot)
        if (match) {
          const { w, h } = view()
          stage.approach(match, w / h)
        }
      }
      destination = undefined
      if (preferredOrg !== homes.organization?.id) {
        preferredArea = defaultPage(homes)
        image.width = 1
        picture = ''
      }
      preferredOrg = homes.organization?.id
      if (resume) {
        // The client is already playing the flight back. Render the room at
        // its original lens, without first painting a street or an atlas.
        const parcel = stage.parcels.find(p => p.home.id === resume.id && p.home.lot === resume.lot)
        if (!parcel || preferredOrg !== resume.org) throw Error('住宅位置已变化')
        if (!inPark) preferredArea = index
        stage.resumeHouse(parcel, !!resume.focused, homes.viewer ?? homes.homes.find(h => h.mine), resume.studioAgent)
      } else {
        // Allocate the street buffer only once, after any atlas work.
        paintArea(stage)
        const { w, h } = view()
        stage.resize(w, h)
      }
      if (old && (old.resident === undefined || same)) {
        stage.restore(old, reading, homes.viewer ?? homes.homes.find(h => h.mine))
        if (reading) readyShelf()
      }
      // Polling may replace the cutaway while the user is at a computer.
      // Restore the screen only if it still belongs to this resident.
      if (screen) {
        if (same && homes.organization?.id === screen.org && stage.currentParcel?.home.lot === screen.lot &&
            stage.currentParcel.home.id === screen.id && stage.computers()[screen.index] &&
            (!screen.studioAgent || stage.studio?.room.agents[screen.index]?.id === screen.studioAgent)) {
          stage.computer(screen.index, computer.arrived, true)
        } else computer.dismiss()
      }
      returning = false
      if (stage.studio) void syncStudio(resume?.studioAgent)
      makeMarkers()
      menu()
      if (offers.length)
        controls.message(
          available.length
            ? window.matchMedia('(hover:hover)').matches
              ? '移到草地上查看地块，点击即可选址'
              : '轻点路旁的草地，或用「选地建房」查找'
            : '这里已住满，可通过「选地建房」查找空地',
        )
      else if (!residents.length) {
        const own = homes.homes.find((h) => h.mine)
        controls.message(
          own
            ? '我的家在' + areaName(districtOf(own.lot)) + ' · ' + address(own.lot) + ' 号'
            : homes.vacantLots
              ? '创建并同步数字分身后即可选地建房'
              : '这里还没有住户',
        )
      } else controls.message()
    } catch (error) {
      stage?.dispose()
      stage = undefined
      if (screen) computer.dismiss()
      loseStudy()
      editor.exit()
      controls.show()
      console.warn('住宅视图未能加载', error)
      controls.message('住宅视图暂时无法打开', () => changeArea(index))
    }
    pose()
  }
  function clear() {
    studioRead++
    readingStudio = afterFlight = undefined
    map.hidden = false
    if (computer.current && 'lot' in computer.current) computer.dismiss()
    editor.exit()
    sites.close()
    market.close()
    mouse = undefined
    loseStudy()
    stage?.dispose()
    stage = homes = undefined
    controls.wrapper.replaceChildren()
    controls.wrapper.removeAttribute('data-dragging')
    makeMarkers()
    area = 0
    map.style.removeProperty('--park-lots')
    map.style.removeProperty('--park-approach')
    map.style.removeProperty('--park-markers')
    returning = false
    controls.message()
    menu()
  }
  function schedule() {
    window.clearTimeout(timer)
    if (!modal.open || document.hidden || leaving || signal.aborted) return
    timer = window.setTimeout(() => void load(homes?.organization?.id, true, true), interval)
  }
  async function load(org?: string, poll = false, conditional = false, resume?: Stop & HomeStop) {
    if (!modal.open || signal.aborted || leaving) return
    const order = ++revision
    pending = true
    window.clearTimeout(timer)
    if (!poll) {
      clear()
      if (directMarket && surfaces) market.open()
      else controls.message(directMarket ? '正在打开市场…' : '正在进入住宅用地…')
    }
    let next: TownHomes | undefined
    let error = '暂时无法读取住宅信息'
    try {
      const result = await desktop?.request({ action: 'homes', org, ...(conditional && { poll: true }) })
      if (result?.status === 200 && Array.isArray(result.body?.homes)) next = result.body
      else if (result?.status === 401 || !desktop) error = '请登录后查看住宅信息'
      else if (result?.status === 403) error = '组织成员已变化，请重新进入'
    } catch {
      /* Membership was not verified. A stale map must not stay interactive. */
    }
    if (order !== revision || !modal.open || leaving || signal.aborted) return
    refreshing = pending = false
    editor.suspend(false)
    modal.removeAttribute('data-checking')
    if (resume && (!next || next.organization?.id !== resume.org ||
        !next.homes.some(h => h.id === resume.id && h.lot === resume.lot))) return
    if (next) {
      const same = !!homes && homes.organization?.id === next.organization?.id
      const changed = !homes || JSON.stringify(homes) !== JSON.stringify(next)
      const visiting = stage?.currentParcel?.home.id
      if (!same) {
        if (homes || !directMarket) market.close()
        editor.exit()
      } else if (changed) editor.reconcile(next)
      homes = next
      if (directMarket) {
        controls.message()
        if (market.active) {
          if (changed) market.update(next)
        } else market.open(next)
        schedule()
        return
      }
      if (changed) market.update(next)
      if (changed || !stage) {
        const follow = same && next.homes.find((h) => h.id === visiting)
        // The map identifies a neighbourhood, never a preapproved parcel.
        if (requested && requested.org !== next.organization?.id) requested = undefined
        const nextPage = resume ? districtOf(resume.lot) : requested
          ? requested.page
          : follow
            ? districtOf(follow.lot)
            : same
              ? Math.min(townPages(next) - 1, area)
              : preferredOrg === next.organization?.id
                ? Math.min(preferredArea, townPages(next) - 1)
                : defaultPage(next)
        if (!surfaces) area = nextPage
        else changeArea(nextPage, same, resume)
      } else if (stage.studio) void syncStudio()
    } else {
      invalidateRoster()
      clear()
      controls.message(error, () => void load())
    }
    schedule()
  }
  function visit(resident: Resident, arrange = false) {
    if (phase < 1 || !stage || !homes || stage.constructing || stage.currentParcel || leaving || refreshing) return
    const index = districtOf(resident.lot)
    if (area !== index) changeArea(index)
    const p = stage.parcels.find((p) => p.home.id === resident.id)
    if (!p) return
    const revealed = preview.revealed(p)
    highlight()
    controls.clearPicker()
    controls.leave.focus({ preventScroll: true })
    preview.reset()
    stage.enter(
      p,
      () => {
        menu()
        if (arrange && p.home.mine && stage?.currentParcel === p) openEditor(false)
      },
      revealed,
      homes.viewer ?? homes.homes.find(h => h.mine),
    )
    void syncStudio(undefined, true)
    menu()
  }
  function pose() {
    if (!modal.open || (directMarket && market.active)) return
    const mapSize = view()
    if (phase === 1) {
      highlight()
      preview.reset()
    }
    stage?.resize(mapSize.w, mapSize.h)
    const { x, y, zoom } = (sites.open ? undefined : stage?.align(ease(phase), mapSize)) ?? {
      x: mapSize.dx,
      y: mapSize.dy,
      zoom: 1,
    }
    // Once the last part of the mask has opened, the opaque street covers
    // the entire atlas. Stop compositing it at the street's magnification.
    map.hidden = !!stage && phase >= 0.9
    map.style.transform = map.hidden ? 'none' : 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + zoom + ')'
    const opacity = ease(clamp((phase - 0.409) / 0.432))
    map.style.setProperty('--park-lots', String(1 - opacity))
    map.style.setProperty('--park-approach', String(roofApproach(zoom, opacity)))
    // Hide map annotations before the street zoom magnifies their text.
    map.style.setProperty('--park-markers', String(1 - ease(clamp(phase / 0.32))))
    // Reveal the street around the camera target first. Keep the other
    // riverbank intact above it until it has left the field of view.
    const reveal = (phase - 0.55) * 294
    controls.wrapper.style.maskImage =
      phase > 0.34 && phase < 0.9
        ? 'radial-gradient(ellipse 102% 89% at 50% 67%, #000 ' + reveal + '%, transparent ' + (reveal + 68) + '%)'
        : ''
    modal.style.setProperty('--approach', String(opacity))
    modal.style.setProperty('--controls', String(!stage ? 1 : ease(clamp((phase - 0.715) / 0.26))))
    locate()
  }
  function invalidateRoster() {
    preferredOrg = undefined
    preferredArea = 0
    erase()
    if (visible && !document.hidden) paint()
  }
  function hide() {
    if (directMarket && modal.open && !visible) window.dispatchEvent(new Event('odyssey:town-market-closed'))
    const fromPark = directMarket || (stage?.page ?? 0) < 0
    directMarket = false
    returningHome = undefined
    modal.removeAttribute('data-store')
    requested = undefined
    revision++
    destination = undefined
    window.clearTimeout(timer)
    cancelAnimationFrame(frame)
    if (!modal.open) return
    preview.reset()
    if (
      visible &&
      leaving &&
      !signal.aborted &&
      !document.hidden &&
      !refreshing &&
      stage &&
      stage.page >= 0 &&
      !stage.currentParcel &&
      homes
    ) {
      // Keep the already verified scene until the next roster refresh.
      // No second town, cutaway, or WebGL context remains alive.
      parked = stage
      stage = undefined
      const page = parked.page
      const key = pictureKey(parked.parcels.map(p => p.home), offeredLots(homes).filter(lot => districtOf(lot) === page))
      try {
        parked.aerial(image, false, picture === key)
        placeStore(parked)
        picture = key
        image.setAttribute('data-ready', '')
      } catch (error) {
        erase()
        console.warn('住宅全景暂时无法显示', error)
      }
    }
    clear()
    phase = 0
    pose()
    modal.close()
    pause(false)
    if (restoreMap) {
      restoreMap()
      restoreMap = undefined
    } else if (visible && !signal.aborted) timer = window.setTimeout(() => refreshOverview(!fromPark), fromPark ? 0 : interval)
  }
  function tick(now: number) {
    const delta = Math.min(90, now - last)
    last = now
    // A slow directory read should hold on the landmark, never expose a
    // blank layer between the map and the first frame of the hillside.
    const waiting = !stage && !leaving && pending
    phase = waiting ? 0 : reduced.matches ? Number(!leaving) : clamp(phase + delta / (leaving ? -795 : 977))
    if (directMarket && !leaving) return
    if (leaving && !phase) return hide()
    pose()
    if (phase < 1 || leaving) frame = requestAnimationFrame(tick)
    else {
      modal.setAttribute('data-ready', '')
      requested = undefined
      const target = returningHome
      returningHome = undefined
      if (target && homes?.homes.some((h) => h.mine && h.id === target.person.id)) visit(target.person, target.arrange)
    }
  }
  function back() {
    if (leaving) return
    if (directMarket) return hide()
    if (controls.clearPicker(true)) return
    if (reading) {
      loseStudy()
      stage?.read(false, menu)
      return
    }
    if (stage?.studio?.open) return focusStudio(!!stage.studio.selected)
    if (stage?.currentParcel && !returning) {
      studioRead++
      readingStudio = afterFlight = undefined
      returning = true
      stage.exit(() => {
        returning = false
        menu()
        if (restoreMap) {
          restoreMap()
          restoreMap = undefined
          if (stage) paintArea(stage)
        }
      })
      menu()
      return
    }
    if (returning) return
    leaving = true
    stage?.completeBuild()
    highlight()
    preview.reset()
    modal.removeAttribute('data-ready')
    revision++
    destination = undefined
    window.clearTimeout(timer)
    cancelAnimationFrame(frame)
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }
  window.addEventListener(
    'odyssey:study-shelf',
    (e) => {
      if (!modal.open || !stage?.currentParcel || returning || leaving) return
      const { open, turn } = (e as CustomEvent).detail
      if (open === reading) return
      reading = open
      shelfTurn = open ? turn : 0
      stage.read(open, () => {
        if (open) readyShelf()
        // Sync credits on the way out instead of making an owner wait for
        // the periodic poll before visiting the market.
        else if (stage?.currentParcel?.home.mine && !pending) void load(homes?.organization?.id, true)
        menu()
      })
      menu()
    },
    { signal },
  )

  const ground = controls.wrapper
  ground.onpointerdown = (e) => {
    if (phase < 1 || e.button || !e.isPrimary || !stage || stage.constructing || stage.currentParcel || leaving) return
    ground.setPointerCapture(e.pointerId)
    const lot = e.target instanceof SVGPathElement ? Number(e.target.dataset.lot) : undefined
    mouse = {
      lot,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      previousX: e.clientX,
      previousY: e.clientY,
      moved: false,
    }
  }
  ground.onpointermove = (e) => {
    if (phase < 1 || !stage || stage.constructing || stage.currentParcel || leaving) return
    if (!mouse) {
      const picked = stage.pick(e.clientX, e.clientY)
      sites.hover(!picked && e.target instanceof SVGPathElement ? Number(e.target.dataset.lot) : undefined)
      return highlight(picked)
    }
    if (mouse.id !== e.pointerId) return
    mouse.moved ||= Math.hypot(mouse.x - e.clientX, mouse.y - e.clientY) >= 5
    if (!mouse.moved) return
    sites.hover()
    highlight()
    preview.reset()
    ground.setAttribute('data-dragging', '')
    stage.pan(e.clientX - mouse.previousX, e.clientY - mouse.previousY)
    mouse.previousX = e.clientX
    mouse.previousY = e.clientY
  }
  function clearHover() {
    sites.hover()
    highlight()
  }
  ground.onpointerleave = clearHover
  window.addEventListener('odyssey:scene-pointer-left', clearHover, { signal })
  ground.onpointerup =
    ground.onpointercancel =
    ground.onlostpointercapture =
      (e) => {
        if (!mouse || mouse.id !== e.pointerId) return
        const tap = e.type === 'pointerup' && !mouse.moved && Math.hypot(mouse.x - e.clientX, mouse.y - e.clientY) < 5
        const lot = mouse.lot
        mouse = undefined
        ground.removeAttribute('data-dragging')
        if (ground.hasPointerCapture(e.pointerId)) ground.releasePointerCapture(e.pointerId)
        const p = tap && stage?.pick(e.clientX, e.clientY)
        if (p === 'market') openMarket()
        else if (p) visit(p.home)
        else if (tap && lot) choose(lot)
      }
  modal.addEventListener(
    'wheel',
    (e) => {
      if (e.target instanceof Element && e.target.closest('#hills-picker')) return
      sites.hover()
      e.preventDefault()
      if (phase < 1 || !stage || stage.constructing || stage.currentParcel || mouse || leaving) return
      highlight()
      preview.reset()
      const { w, h } = view()
      const dy = e.deltaY * (e.deltaMode === 1 ? 17 : e.deltaMode === 2 ? h : 1)
      stage.pan(
        0,
        0,
        Math.exp(Math.max(-240, Math.min(240, dy)) * (e.ctrlKey ? 0.01 : 0.00165)),
        e.clientX - w / 2,
        e.clientY - h / 2,
      )
    },
    { passive: false },
  )
  modal.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  modal.onkeydown = (e) => {
    if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) back()
    }
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (!modal.open) {
        if (document.hidden) {
          window.clearTimeout(timer)
          revision++
          erase()
        } else refreshOverview()
        return
      }
      if (leaving) return
      if (document.hidden) {
        window.clearTimeout(timer)
        revision++
        refreshing = true
        editor.suspend(true)
        sites.close()
        market.close()
        modal.setAttribute('data-checking', '')
      } else void load(homes?.organization?.id, true)
    },
    { signal },
  )
  window.addEventListener(
    'odyssey:homes-expired',
    () => {
      if (!modal.open || leaving) {
        revision++
        invalidateRoster()
        refreshOverview()
        return
      }
      revision++
      pending = refreshing = false
      modal.removeAttribute('data-checking')
      invalidateRoster()
      clear()
      controls.message('组织成员已变化，请重新进入', () => void load())
      schedule()
    },
    { signal },
  )
  window.addEventListener(
    'odyssey:office-session',
    () => {
      hide()
      invalidateRoster()
      refreshOverview()
    },
    { signal },
  )
  signal.addEventListener(
    'abort',
    () => {
      hide()
      erase()
      modal.remove()
      store.remove()
      style.remove()
    },
    { once: true },
  )

  return {
    button,
    anchor(rect: DOMRect) {
      if (!south.hidden) {
        const spot = south.getBoundingClientRect()
        return { x: spot.left + spot.width / 2, y: spot.top - 3 }
      }
      const gate = gatePin((parked ?? stage)?.lens)
      return {
        x: rect.left + rect.width * (0.5 + (gate.x - valley.x) / valley.width),
        y: rect.top + rect.height * (0.5 + (gate.y - valley.y) / valley.height),
      }
    },
    pose,
    hoverMarket() {
      if (parked && !modal.open) preview.show(parked, 'market', true)
    },
    leave: preview.leave,
    depart() {
      // Keep the current aerial for the flight. After the host switches
      // venues a last poll would paint an empty neighbourhood on the GPU.
      visible = false
      window.clearTimeout(timer)
      revision++
      release()
    },
    hide() {
      visible = false
      hide()
      erase()
    },
    show() {
      visible = true
      refreshOverview()
    },
    get active() {
      return modal.open
    },
    materials(s: Surfaces) {
      surfaces = s
      if (modal.open && homes && !stage && !directMarket) changeArea(area)
      else refreshOverview()
    },
    theme(dark: boolean) {
      if (dark === night) return
      night = dark
      market.theme()
      if (stage && modal.open) {
        const choosing = sites.open
        changeArea(area, true)
        if (choosing) schedule()
      } else refreshOverview()
    },
    shop() {
      if (!modal.open) open(undefined, store)
      else if (!market.active) openMarket()
      else market.lobby()
      return market.active
    },
    async resumeHouse(stop: Stop & HomeStop, onBack: () => void) {
      if (modal.open || signal.aborted || !surfaces) return false
      visible = true
      phase = 1
      modal.showModal()
      pause(true)
      await load(stop.org, false, false, stop)
      const resident = stage?.currentParcel?.home
      if (!modal.open || leaving || signal.aborted || homes?.organization?.id !== stop.org ||
          resident?.id !== stop.id || resident.lot !== stop.lot) {
        hide()
        return false
      }
      restoreMap = onBack
      modal.setAttribute('data-ready', '')
      controls.leave.focus({ preventScroll: true })
      return true
    },
    open,
  }
  function open(press?: PointerEvent, target?: HTMLElement) {
    if (signal.aborted || modal.open) return
    requested = target ? outer.pick(target, press) : undefined
    directMarket = target === store
    if (target && !requested && !directMarket) return
    modal.toggleAttribute('data-store', directMarket)
    destination = !directMarket && !requested && parked && press ? preview.pick(parked, press) : undefined
    preview.reset()
    leaving = refreshing = pending = false
    modal.removeAttribute('data-checking')
    modal.removeAttribute('data-ready')
    modal.showModal()
    pause(true)
    pose()
    controls.leave.focus({ preventScroll: true })
    last = performance.now()
    frame = requestAnimationFrame(tick)
    void load(preferredOrg)
  }
}
