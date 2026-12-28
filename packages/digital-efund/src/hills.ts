import { depth, place, plan } from './community'
import { desktop } from './desktop'
import { HillsStage } from './hills-stage'
import { hillControls } from './hills-controls'
import type { Parcel } from './hills-park'
import type { Resident, TownHomes } from './resident'
import type { Surfaces } from './surfaces'
import type { MapView } from './town-camera'
import { address, districtCount, districtOf } from '../tools/home-lots.mjs'
import landmarkDay from '../assets/venues/hills-light.webp'
import landmarkNight from '../assets/venues/hills-dark.webp'
import css from './hills.css?raw'

const site = { x: 20.63, y: -25.31, width: 22.47 }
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
  const image = new Image()
  button.id = 'town-hills'
  button.type = 'button'
  button.setAttribute('aria-label', '山麓社区')
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.width = (site.width * 100) / plan.width + '%'
  button.style.zIndex = String(depth(site.y + 4.71))
  place(button, site.x, site.y)
  image.draggable = false
  image.alt = ''
  button.append(image)
  map.insertBefore(button, near)
  const modal = document.createElement('dialog')
  modal.id = 'hills-view'
  modal.setAttribute('aria-label', '山麓社区')
  document.body.append(modal)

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
  let mouse: { id: number; x: number; y: number; previousX: number; previousY: number; moved: boolean } | undefined
  let hovering: Parcel | undefined
  const markers = new Map<Parcel, HTMLButtonElement>()

  const controls = hillControls(modal, {
    back,
    org: (id) => {
      if (homes?.organization?.id !== id) void load(id)
    },
    area: (index) => {
      if (index !== area) changeArea(index)
    },
    visit,
    zoom: (factor) => stage?.pan(0, 0, factor),
    overview: () => stage?.overview(),
  })

  function highlight(p?: Parcel) {
    if (hovering === p) return
    if (hovering) markers.get(hovering)?.removeAttribute('data-lit')
    hovering = p
    if (p) markers.get(p)?.setAttribute('data-lit', '')
    controls.wrapper.toggleAttribute('data-home', !!p)
    locate()
  }
  function locate() {
    if (!stage) return
    const { w, h } = view()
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
    // Several streets can overlap in projection. Avoid labels colliding at
    // the skyline or covering a nearer house when the map is zoomed out.
    const sorted = [...markers].sort(([a], [b]) => Number(b === hovering) - Number(a === hovering))
    for (const [p, node] of sorted) {
      const q = stage.project(p.center, [3, 6].includes(p.design.style) ? 3.66 : 5.65)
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
    hovering = undefined
    markers.clear()
    controls.pins.replaceChildren()
    controls.wrapper.removeAttribute('data-home')
    for (const p of stage?.parcels ?? []) {
      const pin = document.createElement('button')
      pin.type = 'button'
      const owner = p.home.owner
      const name = document.createElement('span')
      name.textContent = owner
      const number = document.createElement('small')
      number.textContent = address(p.home.lot)
      pin.append(name, number)
      pin.title = number.textContent + ' · ' + owner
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
    controls.show(homes, area, resident, !stage?.moving && !returning, reading)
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
  function changeArea(index: number, keep = false, animate = false) {
    if (!homes || !modal.open || !surfaces) return
    area = index
    const residents = homes.homes.filter((r) => districtOf(r.lot) === index)
    const old = stage
    const same = keep && old?.currentParcel && !returning && residents.some((r) => r.id === old.currentParcel?.home.id)
    if (!same) loseStudy()
    mouse = undefined
    controls.wrapper.removeAttribute('data-dragging')
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-label', '住宅地图，可拖动或滚轮缩放')
    controls.wrapper.replaceChildren(canvas)
    try {
      stage = new HillsStage(canvas, residents, night, surfaces, reduced, locate)
      if (keep && old && (!old.currentParcel || same)) {
        stage.restore(old, reading)
        if (reading) readyShelf()
      } else if (animate) stage.intro()
      returning = false
      makeMarkers()
      menu()
      if (!residents.length) controls.message(homes.organizations.length ? '这里还没有住户' : '加入组织后即可拜访同事')
      else controls.message()
    } catch (error) {
      if (stage !== old) stage?.dispose()
      stage = undefined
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
    mouse = undefined
    loseStudy()
    stage?.dispose()
    stage = homes = undefined
    controls.wrapper.replaceChildren()
    controls.wrapper.removeAttribute('data-dragging')
    makeMarkers()
    area = 0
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
      homes = next
      if (changed) {
        const follow = same && next.homes.find((h) => h.id === visiting)
        const nextPage = follow
          ? districtOf(follow.lot)
          : same
            ? Math.min(districtCount(next.homes) - 1, area)
            : districtOf(next.homes.find((h) => h.mine)?.lot ?? 1)
        if (!surfaces) area = nextPage
        else changeArea(nextPage, same, !same)
      }
    } else {
      clear()
      controls.message(error, () => void load())
    }
    schedule()
  }
  function visit(resident: Resident) {
    if (!stage || !homes || stage.currentParcel || leaving || refreshing) return
    const index = districtOf(resident.lot)
    if (area !== index) changeArea(index)
    const p = stage.parcels.find((p) => p.home.id === resident.id)
    if (!p) return
    highlight()
    controls.clearPicker()
    controls.leave.focus({ preventScroll: true })
    stage.enter(p, menu)
    menu()
  }
  function pose() {
    if (!modal.open) return
    const { dx, dy, w, h, unit } = view()
    const v = ease(phase),
      zoom = 1 + (Math.min(w * 1.16, h * 1.46) / Math.max(site.width * unit, 1) - 1) * v
    const x = dx * (1 - v) - site.x * unit * zoom * v
    const y = dy * (1 - v) - site.y * unit * zoom * v
    map.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + zoom + ')'
    const opacity = ease(clamp((phase - 0.274) / 0.576))
    modal.style.setProperty('--approach', String(opacity))
    modal.style.setProperty('--controls', String(pending ? 1 : opacity))
    stage?.resize(w, h)
    locate()
  }
  function hide() {
    revision++
    window.clearTimeout(timer)
    cancelAnimationFrame(frame)
    if (!modal.open) return
    clear()
    phase = 0
    pose()
    modal.close()
    pause(false)
  }
  function tick(now: number) {
    const delta = Math.min(90, now - last)
    last = now
    // A slow directory read should hold on the landmark, never expose a
    // blank layer between the map and the first frame of the hillside.
    const waiting = !stage && !leaving && pending
    phase = reduced.matches
      ? Number(!leaving)
      : Math.min(waiting ? 0.338 : 1, clamp(phase + delta / (leaving ? -745 : 873)))
    if (leaving && !phase) return hide()
    pose()
    if (phase < 1 || leaving) frame = requestAnimationFrame(tick)
    else modal.setAttribute('data-ready', '')
  }
  function back() {
    if (leaving) return
    if (controls.clearPicker(true)) return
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
    leaving = true
    revision++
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
        menu()
      })
      menu()
    },
    { signal },
  )

  const ground = controls.wrapper
  ground.onpointerdown = (e) => {
    if (e.button || !e.isPrimary || !stage || stage.currentParcel || leaving) return
    ground.setPointerCapture(e.pointerId)
    mouse = { id: e.pointerId, x: e.clientX, y: e.clientY, previousX: e.clientX, previousY: e.clientY, moved: false }
  }
  ground.onpointermove = (e) => {
    if (!stage || stage.currentParcel || leaving) return
    if (!mouse) return highlight(stage.pick(e.clientX, e.clientY))
    if (mouse.id !== e.pointerId) return
    mouse.moved ||= Math.hypot(mouse.x - e.clientX, mouse.y - e.clientY) >= 5
    if (!mouse.moved) return
    highlight()
    ground.setAttribute('data-dragging', '')
    stage.pan(e.clientX - mouse.previousX, e.clientY - mouse.previousY)
    mouse.previousX = e.clientX
    mouse.previousY = e.clientY
  }
  ground.onpointerleave = () => highlight()
  ground.onpointerup =
    ground.onpointercancel =
    ground.onlostpointercapture =
      (e) => {
        if (!mouse || mouse.id !== e.pointerId) return
        const tap = e.type === 'pointerup' && !mouse.moved && Math.hypot(mouse.x - e.clientX, mouse.y - e.clientY) < 5
        mouse = undefined
        ground.removeAttribute('data-dragging')
        if (ground.hasPointerCapture(e.pointerId)) ground.releasePointerCapture(e.pointerId)
        const p = tap && stage?.pick(e.clientX, e.clientY)
        if (p) visit(p.home)
      }
  modal.addEventListener(
    'wheel',
    (e) => {
      if (e.target instanceof Element && e.target.closest('#hills-picker')) return
      e.preventDefault()
      if (!stage || stage.currentParcel || mouse || leaving) return
      highlight()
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
      if (!modal.open || leaving) return
      if (document.hidden) {
        window.clearTimeout(timer)
        revision++
        refreshing = true
        modal.setAttribute('data-checking', '')
      } else void load(homes?.organization?.id, true)
    },
    { signal },
  )
  window.addEventListener(
    'odyssey:homes-expired',
    () => {
      if (!modal.open || leaving) return
      revision++
      pending = refreshing = false
      modal.removeAttribute('data-checking')
      clear()
      controls.message('组织成员已变化，请重新进入', () => void load())
      schedule()
    },
    { signal },
  )
  window.addEventListener('odyssey:office-session', hide, { signal })
  signal.addEventListener(
    'abort',
    () => {
      hide()
      modal.remove()
      style.remove()
    },
    { once: true },
  )

  return {
    button,
    image,
    pose,
    hide,
    get active() {
      return modal.open
    },
    materials(s: Surfaces) {
      surfaces = s
      if (modal.open && homes && !stage) changeArea(area, false, true)
    },
    theme(dark: boolean) {
      image.src = dark ? landmarkNight : landmarkDay
      if (dark === night) return
      night = dark
      if (stage && modal.open) changeArea(area, true)
    },
    open() {
      if (signal.aborted || modal.open) return
      leaving = refreshing = pending = false
      modal.removeAttribute('data-checking')
      modal.removeAttribute('data-ready')
      modal.showModal()
      pause(true)
      pose()
      controls.leave.focus({ preventScroll: true })
      last = performance.now()
      frame = requestAnimationFrame(tick)
      void load()
    },
  }
}
