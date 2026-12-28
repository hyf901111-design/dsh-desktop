import { parkAddresses } from './hills-outer'
import { porch } from './hills-porch'
import { createMarket } from './hills-market'
import { homeLevels, type HomeLevel } from '../../../src/shared/town-points'
import { place, plan } from './community'
import { desktop } from './desktop'
import { HillsStage } from './hills-stage'
import { hillControls } from './hills-controls'
import type { Parcel } from './hills-park'
import { constructionSites } from './hills-sites'
import { townPages, type Resident, type TownHomes } from './resident'
import type { Surfaces } from './surfaces'
import type { MapView } from './town-camera'
import { address, districtOf, outerPage } from '../tools/home-lots.mjs'
import { valley, gatePin, communityOutline } from './hills-overview'
import css from './hills.css?raw'

const community = '易方达数字社区'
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
  button.append(image)
  map.insertBefore(button, near)
  const modal = document.createElement('dialog')
  modal.id = 'hills-view'
  modal.setAttribute('aria-label', community)
  document.body.append(modal)

  const outer = parkAddresses(map, near, reduced)
  let requested: ReturnType<typeof outer.pick>
  const preview = porch(button, modal)
  let parked: HillsStage | undefined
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
    asking = false,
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
  let hovering: Parcel | 'market' | 'guard' | undefined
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
  function paint(residents: Resident[], available: number[] = [], active?: HillsStage) {
    if (!surfaces) return
    const key = pictureKey(residents, available)
    if (picture === key && (parked || active)) return
    release()
    try {
      const scene =
        active ??
        (parked = new HillsStage(
          document.createElement('canvas'),
          residents,
          night,
          surfaces,
          reduced,
          locate,
          true,
          available,
        ))
      scene.aerial(image, !!active)
      picture = key
      image.setAttribute('data-ready', '')
    } catch (error) {
      erase()
      console.warn('社区全景暂时无法显示', error)
    }
  }
  function refreshOverview() {
    if (!visible || modal.open || document.hidden || signal.aborted || !surfaces) return
    window.clearTimeout(timer)
    const turn = ++revision
    void (async () => {
      const response = await desktop?.request({ action: 'homes', org: preferredOrg }).catch(() => undefined)
      if (turn !== revision || modal.open || !visible || signal.aborted) return
      const data: TownHomes | undefined =
        response?.status === 200 && Array.isArray(response.body?.homes) ? response.body : undefined
      if (!data || preferredOrg !== data.organization?.id) {
        preferredArea = defaultPage(data)
        preferredOrg = data?.organization?.id
      }
      preferredArea = Math.min(preferredArea, townPages(data) - 1)
      paint(
        data?.homes.filter((r) => districtOf(r.lot) === preferredArea) ?? [],
        data?.vacantLots?.filter((lot) => districtOf(lot) === preferredArea),
      )
      outer.paint(data, night, surfaces)
      timer = window.setTimeout(refreshOverview, 30_000)
    })()
  }

  let guardTicket = 0
  function guardVisit(open: boolean) {
    window.dispatchEvent(
      new CustomEvent('odyssey:guard', {
        detail: { open, org: homes?.organization?.id, ticket: guardTicket },
      }),
    )
  }
  function openGuard() {
    if (asking || phase < 1 || !homes || !stage || stage.currentParcel || leaving || refreshing || returning) return
    controls.clearPicker()
    highlight()
    preview.reset()
    if (stage.outer) changeArea(preferredArea)
    if (!stage || stage.outer) return
    asking = true
    controls.leave.focus({ preventScroll: true })
    guardTicket++
    stage.ask(true, menu)
    guardVisit(true)
    menu()
  }
  function closeGuard() {
    if (!asking) return
    guardVisit(false)
    asking = false
    stage?.ask(false, menu)
    controls.leave.focus({ preventScroll: true })
    menu()
  }
  function guide(resident: Resident) {
    if (!asking || !homes || !stage || refreshing || leaving) return
    const r = homes.homes.find((h) => h.id === resident.id && h.lot === resident.lot)
    if (!r) return closeGuard()
    controls.leave.focus({ preventScroll: true })
    const index = districtOf(r.lot)
    if (area !== index) changeArea(index, true)
    if (asking) guardVisit(false)
    asking = false
    const parcel = stage?.parcels.find((p) => p.home.id === r.id)
    if (!parcel) {
      stage?.ask(false, menu)
      return menu()
    }
    stage.guide(parcel, () => {
      menu()
      highlight(parcel)
      markers.get(parcel)?.focus({ preventScroll: true })
    })
    menu()
  }

  const market = createMarket(signal, { upgrade, visit })
  function openMarket() {
    if (asking || phase < 1 || !homes || !stage || stage.currentParcel || leaving || refreshing) return
    controls.clearPicker()
    highlight()
    market.open(homes)
  }
  async function upgrade(level: HomeLevel) {
    if (!desktop || !homes || !market.active || stage?.currentParcel || leaving || refreshing) return false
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
      changeArea(area, true)
      market.update(homes)
      schedule()
      return true
    }
    // A lost response may already have spent the points. Never repeat the
    // debit on a timeout; read the authoritative level and balance instead.
    await load(homes.organization?.id, true)
    return false
  }
  const sites = constructionSites(signal, build, () => {
    stage?.frameLot()
    schedule()
  })
  function choose(lot: number) {
    if (
      !homes?.vacantLots?.includes(lot) ||
      !stage ||
      stage.currentParcel ||
      phase < 1 ||
      !modal.open ||
      leaving ||
      asking ||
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
    stage.frameLot(lot)
  }
  async function build(lot: number) {
    if (!sites.open || !desktop || !homes?.vacantLots?.includes(lot) || !stage || leaving) {
      sites.close()
      stage?.frameLot()
      return schedule()
    }
    const order = ++revision
    const org = homes.organization?.id
    const result = await desktop.request({ action: 'build-home', org, lot }).catch(() => undefined)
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
      controls.message(
        built.home.lot === lot ? '新家已建好，点击房屋即可进入' : '你已在 ' + address(built.home.lot) + ' 号地块建房',
      )
      stage.guide(built, () => {
        if (stage?.parcels.includes(built)) controls.message()
      })
    } else {
      if (result?.status === 409 && !homes.vacantLots?.includes(lot)) {
        controls.message('这块地已被选走，请选择其他虚线地块')
      } else {
        controls.message('暂时无法确认建房结果，请刷新后再试', () => void load(org))
      }
    }
  }
  const controls = hillControls(modal, {
    choose,
    market: openMarket,
    guard: openGuard,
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

  window.addEventListener(
    'odyssey:guard-action',
    (e) => {
      const data = (e as CustomEvent).detail
      if (!asking || !stage || data?.ticket !== guardTicket || !modal.open || leaving) return
      if (data.op === 'close') closeGuard()
      if (data.op === 'speak') stage.speak()
      if (data.op === 'guide') {
        const resident = homes?.homes.find((r) => r.id === data.id && r.lot === data.lot)
        if (resident) guide(resident)
        else closeGuard()
      }
    },
    { signal },
  )
  function highlight(p?: Parcel | 'market' | 'guard') {
    if (p) sites.hover()
    if (hovering === p) return
    if (typeof hovering === 'object') markers.get(hovering)?.removeAttribute('data-lit')
    hovering = p
    if (typeof p === 'object' && stage) {
      markers.get(p)?.setAttribute('data-lit', '')
      preview.show(stage, p, false)
    } else preview.leave()
    controls.gate.toggleAttribute('data-lit', p === 'guard')
    controls.stall.toggleAttribute('data-lit', p === 'market')
    controls.wrapper.toggleAttribute('data-home', !!p)
    locate()
  }
  function locate() {
    if (!stage || asking) return
    const frame = view()
    const { w, h } = frame
    if (stage.outer && phase === 1 && !leaving) {
      const { x, y, zoom, indoors } = stage.parkFrame(frame)
      map.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + zoom + ')'
      modal.style.setProperty('--inside', String(ease(clamp(indoors * 2.5))))
    }
    sites.locate(stage, w, h)
    const study = stage.study()
    if (study) {
      Object.assign(controls.study.style, {
        left: study.x + 'px',
        top: study.y + 'px',
        width: study.w + 'px',
        height: study.h + 'px',
      })
      return
    }
    const placed: { x: number; y: number }[] = []
    const gate = controls.gate
    const point = stage.gatePoint()
    const docked =
      stage.outer || stage.span > 115 || point.y < 96 || point.y > h - 12 || point.x < 52 || point.x > w - 52
    gate.hidden = !!stage.currentParcel || !homes
    gate.toggleAttribute('data-docked', docked)
    gate.style.left = docked ? '' : point.x + 'px'
    gate.style.top = docked ? '' : point.y + 'px'
    if (!gate.hidden) placed.push(docked ? { x: 51, y: h - 16 } : point)
    const pin = stage.workshopPoint()
    const tag = controls.stall
    tag.hidden =
      stage.outer ||
      !!stage.currentParcel ||
      !homes ||
      pin.y < 88 ||
      pin.y > h ||
      pin.x < 51 ||
      pin.x > w - 51 ||
      placed.some((q) => Math.abs(q.x - pin.x) < 98 && Math.abs(q.y - pin.y) < 36) ||
      (stage.span > 115 && hovering !== 'market')
    if (!tag.hidden) {
      tag.style.left = pin.x + 'px'
      tag.style.top = pin.y + 'px'
      placed.push(pin)
    }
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
    controls.gate.removeAttribute('data-lit')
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
    controls.show(homes, area, resident, !stage?.moving && !returning, reading, asking)
    modal.dataset.level = asking ? 'guard' : reading ? 'study' : resident ? 'house' : 'map'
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
  function changeArea(index: number, keep = false) {
    if (!homes || !modal.open || !surfaces) return
    area = index
    const inPark = index === outerPage
    modal.toggleAttribute('data-outer', inPark)
    const residents = homes.homes.filter((r) => districtOf(r.lot) === index)
    const old = stage
    const same = keep && old?.currentParcel && !returning && residents.some((r) => r.id === old.currentParcel?.home.id)
    if (!same) loseStudy()
    mouse = undefined
    controls.wrapper.removeAttribute('data-dragging')
    const available = homes.vacantLots?.filter((lot) => districtOf(lot) === index) ?? []
    const reuse = !inPark && parked && pictureKey(residents, available) === picture ? parked : undefined
    if (reuse) parked = undefined
    release()
    const canvas = reuse?.canvas ?? document.createElement('canvas')
    canvas.setAttribute('aria-label', '住宅地图，可拖动或滚轮缩放')
    sites.close()
    controls.wrapper.replaceChildren(canvas)
    sites.bind(controls.wrapper, homes, index)
    try {
      stage = reuse ?? new HillsStage(canvas, residents, night, surfaces, reduced, locate, false, available, inPark)
      if (reuse) stage.arrive(view().w, view().h)
      // Follow the exact garden that was clicked. The old projection is
      // usable only after the same organization and residents are verified.
      if (destination && reuse?.parcels.includes(destination)) stage.approach(destination)
      destination = undefined
      if (preferredOrg !== homes.organization?.id) {
        preferredArea = defaultPage(homes)
        image.width = 1
        picture = ''
      }
      preferredOrg = homes.organization?.id
      if (inPark) {
        if (requested) stage.approachLot(requested.lot)
        const locals = homes.homes.filter((r) => districtOf(r.lot) === preferredArea)
        const empty = homes.vacantLots?.filter((lot) => districtOf(lot) === preferredArea) ?? []
        if (picture !== pictureKey(locals, empty)) paint(locals, empty)
      } else {
        preferredArea = index
        paint(residents, available, stage)
      }
      outer.paint(homes, night, surfaces)
      outer.release()
      if (keep && old && (!old.currentParcel || same)) {
        stage.restore(old, reading)
        if (reading) readyShelf()
      }
      returning = false
      makeMarkers()
      menu()
      if (homes.vacantLots?.length)
        controls.message(
          homes.vacantLots.some((lot) => districtOf(lot) === area)
            ? '点击虚线地块，选择新家的位置'
            : '这里已住满，可通过「选地建房」查找空地',
        )
      else if (!residents.length) {
        const own = homes.homes.find((h) => h.mine)
        controls.message(
          own
            ? '我的家在' + (districtOf(own.lot) === outerPage ? '小镇' : '社区 ') + address(own.lot) + ' 号'
            : homes.vacantLots
              ? '创建并同步数字分身后即可选地建房'
              : '这里还没有住户',
        )
      } else controls.message()
    } catch (error) {
      if (stage !== old) stage?.dispose()
      stage = undefined
      if (asking) guardVisit(false)
      asking = false
      loseStudy()
      controls.show()
      console.warn('住宅视图未能加载', error)
      controls.message('住宅视图暂时无法打开', () => changeArea(index))
    } finally {
      old?.dispose()
    }
    pose()
  }
  function clear() {
    sites.close()
    if (asking) guardVisit(false)
    asking = false
    market.close()
    mouse = undefined
    loseStudy()
    stage?.dispose()
    stage = homes = undefined
    controls.wrapper.replaceChildren()
    controls.wrapper.removeAttribute('data-dragging')
    makeMarkers()
    area = 0
    modal.removeAttribute('data-outer')
    modal.style.removeProperty('--inside')
    map.style.removeProperty('--park-lots')
    returning = false
    controls.message()
    menu()
  }
  function schedule() {
    window.clearTimeout(timer)
    if (!modal.open || document.hidden || leaving || signal.aborted) return
    timer = window.setTimeout(() => void load(homes?.organization?.id, true), 30_000)
  }
  async function load(org?: string, poll = false) {
    if (!modal.open || signal.aborted || leaving) return
    const order = ++revision
    pending = true
    window.clearTimeout(timer)
    if (!poll) {
      clear()
      controls.message('正在进入社区…')
    }
    let next: TownHomes | undefined
    let error = '暂时无法读取社区'
    try {
      const result = await desktop?.request({ action: 'homes', org })
      if (result?.status === 200 && Array.isArray(result.body?.homes)) next = result.body
      else if (result?.status === 401 || !desktop) error = '请登录后进入社区'
      else if (result?.status === 403) error = '组织成员已变化，请重新进入'
    } catch {
      /* Membership was not verified. A stale map must not stay interactive. */
    }
    if (order !== revision || !modal.open || leaving || signal.aborted) return
    refreshing = pending = false
    modal.removeAttribute('data-checking')
    if (next) {
      const same = !!homes && homes.organization?.id === next.organization?.id
      const changed = !stage || JSON.stringify(homes) !== JSON.stringify(next)
      const visiting = stage?.currentParcel?.home.id
      if (!same) market.close()
      if (changed && asking) closeGuard()
      homes = next
      market.update(next)
      if (changed) {
        const follow = same && next.homes.find((h) => h.id === visiting)
        // A map marker is just a hint. Never auto-open another resident's
        // house if the selection was moved or claimed while loading.
        if (requested && requested.org !== next.organization?.id) requested = undefined
        const nextPage = requested
          ? outerPage
          : follow
            ? districtOf(follow.lot)
            : same
              ? Math.min(townPages(next) - 1, area)
              : preferredOrg === next.organization?.id
                ? Math.min(preferredArea, townPages(next) - 1)
                : defaultPage(next)
        if (!surfaces) area = nextPage
        else changeArea(nextPage, same)
      }
    } else {
      invalidateRoster()
      clear()
      controls.message(error, () => void load())
    }
    schedule()
  }
  function visit(resident: Resident) {
    if (asking || phase < 1 || !stage || !homes || stage.currentParcel || leaving || refreshing) return
    const index = districtOf(resident.lot)
    if (area !== index) changeArea(index)
    const p = stage.parcels.find((p) => p.home.id === resident.id)
    if (!p) return
    const revealed = preview.revealed(p)
    highlight()
    controls.clearPicker()
    controls.leave.focus({ preventScroll: true })
    preview.reset()
    stage.enter(p, menu, revealed)
    menu()
  }
  function pose() {
    if (!modal.open) return
    const mapSize = view()
    if (phase === 1) {
      highlight()
      preview.reset()
    }
    stage?.resize(mapSize.w, mapSize.h)
    const { x, y, zoom } = stage?.align(ease(phase), mapSize) ?? { x: mapSize.dx, y: mapSize.dy, zoom: 1 }
    map.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + zoom + ')'
    const opacity = ease(clamp((phase - 0.409) / 0.432))
    if (stage?.outer) map.style.setProperty('--park-lots', String(1 - opacity))
    else map.style.removeProperty('--park-lots')
    // Reveal the street around the camera target first. Keep the other
    // riverbank intact above it until it has left the field of view.
    const reveal = (phase - 0.55) * 294
    controls.wrapper.style.maskImage =
      !stage?.outer && phase > 0.34 && phase < 0.9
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
    if (visible && !document.hidden) paint([])
  }
  function hide() {
    const fromPark = stage?.outer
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
      !stage.outer &&
      !stage.currentParcel &&
      homes
    ) {
      // Keep the already verified scene until the next roster refresh.
      // No second town, cutaway, or WebGL context remains alive.
      parked = stage
      stage = undefined
      parked.aerial(image, false)
    }
    clear()
    phase = 0
    pose()
    modal.close()
    pause(false)
    if (visible && !signal.aborted) timer = window.setTimeout(refreshOverview, fromPark ? 0 : 30_000)
  }
  function tick(now: number) {
    const delta = Math.min(90, now - last)
    last = now
    // A slow directory read should hold on the landmark, never expose a
    // blank layer between the map and the first frame of the hillside.
    const waiting = !stage && !leaving && pending
    phase = waiting ? 0 : reduced.matches ? Number(!leaving) : clamp(phase + delta / (leaving ? -795 : 977))
    if (leaving && !phase) return hide()
    pose()
    if (phase < 1 || leaving) frame = requestAnimationFrame(tick)
    else {
      modal.setAttribute('data-ready', '')
      if (requested && stage?.outer && homes) {
        const { lot, resident } = requested
        requested = undefined
        const owner = homes.homes.find((h) => h.lot === lot && h.id === resident)
        if (owner) visit(owner)
        else if (!resident && homes.vacantLots?.includes(lot)) choose(lot)
        else controls.message('地块信息已变化，请重新选择')
      }
    }
  }
  function back() {
    if (leaving) return
    if (controls.clearPicker(true)) return
    if (asking) return closeGuard()
    if (reading) {
      loseStudy()
      stage?.read(false, menu)
      return
    }
    if (stage?.currentParcel && !returning) {
      returning = true
      stage.exit(() => {
        returning = false
        menu()
      })
      menu()
      return
    }
    if (returning) return
    highlight()
    preview.reset()
    leaving = true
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
    if (asking || phase < 1 || e.button || !e.isPrimary || !stage || stage.currentParcel || leaving) return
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
    if (asking || phase < 1 || !stage || stage.currentParcel || leaving) return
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
  ground.onpointerleave = () => {
    sites.hover()
    highlight()
  }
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
        if (p === 'guard') openGuard()
        else if (p === 'market') openMarket()
        else if (p) visit(p.home)
        else if (tap && lot) choose(lot)
      }
  modal.addEventListener(
    'wheel',
    (e) => {
      if (e.target instanceof Element && e.target.closest('#hills-picker')) return
      sites.hover()
      e.preventDefault()
      if (asking || phase < 1 || !stage || stage.currentParcel || mouse || leaving) return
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
        sites.close()
        closeGuard()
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
      style.remove()
    },
    { once: true },
  )

  return {
    button,
    anchor(rect: DOMRect) {
      const gate = gatePin((parked ?? stage)?.lens)
      return {
        x: rect.left + rect.width * (0.5 + (gate.x - valley.x) / valley.width),
        y: rect.top + rect.height * (0.5 + (gate.y - valley.y) / valley.height),
      }
    },
    pose,
    leave: preview.leave,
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
      if (modal.open && homes && !stage) changeArea(area)
      else refreshOverview()
    },
    theme(dark: boolean) {
      if (dark === night) return
      night = dark
      if (stage && modal.open) {
        const choosing = sites.open
        changeArea(area, true)
        if (choosing) schedule()
      } else refreshOverview()
    },
    open(press?: PointerEvent, target?: HTMLElement) {
      if (signal.aborted || modal.open) return
      requested = target ? outer.pick(target) : undefined
      if (target && !requested) return
      destination = !requested && parked && press ? preview.pick(parked, press) : undefined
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
    },
  }
}
