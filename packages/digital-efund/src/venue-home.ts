import type { TalkEntry } from './agent-talk'
import type { WebGLRenderer, PerspectiveCamera } from 'three'
import { streetCamera, type StreetFrame } from './town-camera'
import type { Computer } from './computer'
import { createHills } from './hills'
import { createTownFountain } from './town-fountain'
import type { Surfaces } from './surfaces'
import type { Identity } from './identity'
import { streetLife } from './community-walkers'
import { createTownBoard } from './town-board'
import { arrivalTiming, bounded, building, plan, place, viewLimits, townFraming } from './community'
import { createVenueGround } from './venue-ground'
import { flightBounds, flightDuration, flightZoom } from './venue-flight'
import { createVenueLayer } from './venue-layer'
import fieldDay from '../assets/venues/park-base-light.webp'
import fieldNight from '../assets/venues/park-base-dark.webp'
import nearDay from '../assets/venues/park-near-light.webp'
import nearNight from '../assets/venues/park-near-dark.webp'
import css from './venue-home.css?raw'
import framing from '../assets/venues/framing.json'
import { desktop, focusControl } from './desktop'
import officeDay from '../assets/venues/office-light.webp'
import officeNight from '../assets/venues/office-dark.webp'
import dinerDay from '../assets/venues/mcdonalds-light.webp'
import dinerNight from '../assets/venues/mcdonalds-dark.webp'
import hallDay from '../assets/venues/theater-light.webp'
import hallNight from '../assets/venues/theater-dark.webp'
import libraryDay from '../assets/venues/library-light.webp'
import libraryNight from '../assets/venues/library-dark.webp'
import officeRoofDay from '../assets/venues/office-roof-light.webp'
import officeRoofNight from '../assets/venues/office-roof-dark.webp'
import dinerRoofDay from '../assets/venues/mcdonalds-roof-light.webp'
import dinerRoofNight from '../assets/venues/mcdonalds-roof-dark.webp'
import hallRoofDay from '../assets/venues/theater-roof-light.webp'
import hallRoofNight from '../assets/venues/theater-roof-dark.webp'
import libraryRoofDay from '../assets/venues/library-roof-light.webp'
import libraryRoofNight from '../assets/venues/library-roof-dark.webp'
import { venues, venueNames, type Venue } from './venue-switch'

export type VenueArrival = {
  crop: (typeof framing)[Venue]['entry']
  rect: DOMRect
  progress: number
  returning?: boolean
  covered?: boolean
}
const buildings = {
  office: [officeDay, officeNight],
  mcdonalds: [dinerDay, dinerNight],
  theater: [hallDay, hallNight],
  library: [libraryDay, libraryNight],
} as const
const roofs = {
  office: [officeRoofDay, officeRoofNight],
  mcdonalds: [dinerRoofDay, dinerRoofNight],
  theater: [hallRoofDay, hallRoofNight],
  library: [libraryRoofDay, libraryRoofNight],
} as const
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

// Keep the transparent corners available for dragging, including the
// space around the theater's curved facade and the office roof terrace.
function silhouette(img: HTMLCanvasElement | HTMLImageElement, button: HTMLButtonElement) {
  const mask = document.createElement('canvas')
  mask.width = 120
  mask.height = 100
  const brush = mask.getContext('2d', { willReadFrequently: true })
  if (!brush) return
  brush.drawImage(img, 0, 0, 120, 100)
  const data = brush.getImageData(0, 0, 120, 100).data
  const left = [],
    right = []
  for (let y = 0; y < 100; y++) {
    let a = 120,
      b = 0
    for (let x = 0; x < 120; x++)
      if (data[4 * (120 * y + x) + 3]! > 48) {
        a = Math.min(a, x)
        b = x + 1
      }
    if (b > a) {
      left.push(Math.floor(a / 1.2) + '% ' + y + '%')
      right.push(Math.ceil(b / 1.2) + '% ' + y + '%')
    }
  }
  if (left.length) button.style.setProperty('--building', 'polygon(' + left.concat(right.reverse()).join(',') + ')')
}

// The map can open a visitor's chat in the client. It never sees that
// conversation's messages and never posts anything to a room.
export function createVenueHome(reduced: MediaQueryList, signal: AbortSignal, computer: Computer) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const scene = document.querySelector('main')!
  const view = document.getElementById('view')!
  const dialog = document.createElement('dialog')
  dialog.id = 'venue-home'
  dialog.setAttribute('aria-label', '选择场景')
  dialog.innerHTML = `
    <div id="community-map">
      <canvas class="park-ground" hidden></canvas>
    </div>
    <div id="venue-pin" aria-hidden="true" hidden></div>
    <p id="venue-error" role="alert" hidden></p>`
  document.body.append(dialog)
  const map = dialog.querySelector<HTMLElement>('#community-map')!
  const foreground = createVenueLayer()
  const near = foreground.node
  map.append(near)
  near.style.width = (plan.foreground.width / plan.width) * 100 + '%'
  near.style.height = (plan.foreground.height / plan.height) * 100 + '%'
  const error = dialog.querySelector<HTMLElement>('#venue-error')!
  const pin = dialog.querySelector<HTMLElement>('#venue-pin')!
  const cards = new Map(
    venues.map((key) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.venue = key
      button.setAttribute('aria-label', '进入' + venueNames[key])
      const box = building(key)
      button.style.zIndex = String(box.order)
      place(button, box.x, box.y)
      button.style.width = (box.width * 100) / plan.width + '%'
      // The permanent facade defines the hit area, including when the roof is transparent.
      const image = createVenueLayer(source => {
        if (!button.style.getPropertyValue('--building')) silhouette(source, button)
      })
      image.node.dataset.preview = key
      const roof = createVenueLayer()
      roof.node.classList.add('venue-roof')
      button.append(image.node, roof.node)
      map.insertBefore(button, near)
      button.onclick = (e) => {
        if (!e.detail) void accept(key)
      }
      button.onfocus = () => {
        if (!busy && !drag) {
          select(key)
          const rect = button.getBoundingClientRect()
          if (rect.left < 0 || rect.right > w || rect.top < 0 || rect.bottom > h) draw(-box.x * unit, -box.y * unit)
          highlight(button)
        }
      }
      button.onblur = () => {
        if (lit === button) highlight()
      }
      return [key, { button, image, roof, box }] as const
    }),
  )
  let decoded: Promise<void> | undefined
  let active: Venue = 'office',
    selected: Venue = 'office'
  let back = false,
    busy = false
  let deferred = false
  let flat = false
  let commit: ((venue: Venue, resume: boolean, talk?: TalkEntry) => Promise<boolean | undefined>) | undefined
  let pending: { key: Venue; resuming: boolean } | undefined
  let approach: Animation | undefined
  let journey: { key: Venue; duration: number; returning: boolean; began?: number; startTravel?: number } | undefined
  let drag: { press: PointerEvent; sx: number; sy: number; moved: boolean } | undefined
  let lit: HTMLElement | undefined
  let unit = 0,
    w = 0,
    h = 0,
    dx = 0,
    dy = 0
  let limits = viewLimits(0, 0)
  // Resizing a side panel may clamp the projection. Do not persist that
  // temporary offset as a user pan when the pane is expanded again.
  let manualView: { x: number; y: number; zoom: number } | undefined
  let lastTheme: boolean | undefined
  let life: ReturnType<typeof streetLife> | undefined
  let street: ((eye: PerspectiveCamera, night: boolean, waterTime?: number) => void) | undefined
  const mapView = () => ({ dx, dy, w, h, unit })
  const ground = createVenueGround(map, mapView)
  function showStreet(frame?: StreetFrame, waterTime?: number) {
    if (!frame) {
      map.style.transform = `translate3d(${dx}px,${dy}px,0)`
      dialog.style.removeProperty('opacity')
      return
    }
    const { mapX, mapY, zoom, street: mix } = frame
    map.style.transform = `translate3d(${mapX}px,${mapY}px,0) scale(${zoom})`
    if (street && mix && view.hasAttribute('data-ready')) {
      street(streetCamera(frame, w, h), !!lastTheme, waterTime)
      dialog.style.opacity = String(1 - mix)
    } else dialog.style.removeProperty('opacity')
  }
  const board = createTownBoard(map, near, reduced, signal, mapView, showStreet)
  const fountain = createTownFountain(map, near, reduced, signal, mapView, showStreet)
  const hills = createHills(map, near, reduced, signal, mapView, paused => life?.pause(paused), computer)
  const fixtures = [board, fountain, hills]
  const fixtureAt = (node?: HTMLElement) => fixtures.find(prop => prop.button === node)
  const visiting = () => board.active || fountain.active || hills.active
  function refreshStreet() {
    if (board.active) board.pose()
    if (fountain.active) fountain.pose()
    if (hills.active) hills.pose()
  }
  function visit(prop: typeof fixtures[number], press?: PointerEvent, outer?: HTMLElement) {
    if (busy || drag || !dialog.open || visiting() || (flat && prop !== board)) return
    highlight()
    error.hidden = true
    if (prop === hills) hills.open(press, outer)
    else prop.open()
  }
  for (const prop of fixtures) prop.button.onclick = e => { if (!e.detail) visit(prop) }

  function townDark() {
    const root = document.documentElement
    return root.dataset.odysseyTheme ? root.dataset.odysseyTheme === 'dark' : root.hasAttribute('data-night')
  }
  window.addEventListener('odyssey:town-market', () => {
    if (!flat && !busy && !drag) {
      if (board.active) board.hide()
      if (fountain.active) fountain.hide()
      highlight()
      error.hidden = true
      hills.theme(townDark())
      if (hills.shop()) return
    }
    window.dispatchEvent(new Event('odyssey:town-market-closed'))
  }, { signal })

  function decodeMap() {
    return decoded ?? Promise.resolve()
  }
  function releaseMap() {
    if (lastTheme === undefined) return
    // The lens still needs the building rect until landing, but the map
    // no longer contributes pixels. Retire its tiles and roof canvases now.
    lastTheme = undefined
    decoded = undefined
    map.style.visibility = 'hidden'
    ground.release()
    foreground.release()
    for (const { image, roof } of cards.values()) {
      image.release()
      roof.release()
    }
    hills.hide()
    board.hide()
    life?.hide()
  }
  function updateTheme() {
    const dark = townDark()
    if (lastTheme === dark) {
      hills.theme(dark)
      return
    }
    lastTheme = dark
    map.style.removeProperty('visibility')
    decoded = undefined
    hills.theme(dark)
    life?.theme(dark)
    refreshStreet()
    const pending = [ground.load(dark ? fieldNight : fieldDay), foreground.load(dark ? nearNight : nearDay)]
    for (const [key, { image, roof }] of cards) {
      pending.push(image.load(buildings[key][dark ? 1 : 0]), roof.load(roofs[key][dark ? 1 : 0]))
    }
    // First-view callers can already be waiting when the theme changes.
    // Follow the replacement load instead of revealing an incomplete map.
    const ready: Promise<void> = Promise.allSettled(pending).then(() => {
      if (decoded !== ready) return decoded
    })
    decoded = ready
    // Decode behind the room, including for reduced motion. A new theme or
    // another departure invalidates the pending reveal.
    if (dialog.style.visibility === 'hidden') {
      void ready.then(() => {
        if (ready !== decoded) return
        dialog.style.removeProperty('visibility')
        focusControl(dialog)
      })
    }
  }
  function showMap() {
    if (!dialog.open || signal.aborted || lastTheme !== undefined) return
    deferred = false
    dialog.inert = false
    updateTheme()
    life?.show(active)
    board.show()
    if (!flat) hills.show()
  }
  const theme = new MutationObserver(() => {
    if (lastTheme !== undefined) updateTheme()
    else if (hills.active) hills.theme(townDark())
  })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-night', 'data-odyssey-theme'] })

  function select(key: Venue) {
    selected = key
    dialog.dataset.selected = key
  }
  const residentialTarget = (node?: HTMLElement) => node?.matches('[data-outer-lot], #town-market')
  function highlight(target?: HTMLElement) {
    if (lit === target) return
    if (lit === hills.button || residentialTarget(lit)) hills.leave()
    lit?.removeAttribute('data-lit')
    lit = target
    if (!target) {
      pin.hidden = true
      return
    }
    target.setAttribute('data-lit', '')
    if (target.id === 'town-market') {
      pin.hidden = true
      hills.hoverMarket()
      return
    }
    const person = target.dataset.walker
    pin.toggleAttribute('data-person', !!person)
    pin.textContent = (target.dataset.outerLot ? target : fixtureAt(target)?.button)?.getAttribute('aria-label') || person || venueNames[target.dataset.venue as Venue]
    pin.hidden = false
    const rect = target.getBoundingClientRect()
    const pad = 10 + pin.offsetWidth / 2
    const anchor = target === hills.button ? hills.anchor(rect) : { x: rect.left + rect.width / 2, y: rect.top }
    pin.style.left = clamp(anchor.x, pad, w - pad) + 'px'
    pin.style.top = clamp(anchor.y - (person ? 1 : 6), 10 + pin.offsetHeight, h - 9) + 'px'
  }
  function draw(x: number, y: number, scale = unit) {
    highlight()
    if (unit !== scale) {
      unit = scale
      map.style.width = plan.width * unit + 'px'
      map.style.height = plan.height * unit + 'px'
    }
    const offset = bounded(x, y, unit, w, h)
    dx = offset.x
    dy = offset.y
    map.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)'
  }
  function rememberView() {
    manualView = { x: dx / unit, y: dy / unit, zoom: unit / limits.fit }
  }
  function measure() {
    if (!dialog.open || !dialog.clientWidth || !dialog.clientHeight) return
    // If the pane changes shape during the brief dissolve, keep the
    // registered camera and cover the new viewport with the same pixels.
    if ((approach || (journey && !journey.returning)) && w && h) {
      map.style.scale = String(Math.max(dialog.clientWidth / w, dialog.clientHeight / h))
      return
    }
    w = dialog.clientWidth
    h = dialog.clientHeight
    limits = viewLimits(w, h)
    const scale = clamp(manualView ? limits.fit * manualView.zoom : limits.entry, limits.min, limits.max)
    const start = townFraming(h, scale)
    if (manualView) draw(manualView.x * scale, manualView.y * scale, scale)
    else draw(start.x, start.y, scale)
    refreshStreet()
    ground.resize()
  }
  const bounds = new ResizeObserver(measure)
  bounds.observe(dialog)
  function aim(key: Venue) {
    const { box } = cards.get(key)!
    const crop = framing[key].entry
    const ratio = box.width / crop.width
    return { x: box.x - ratio * crop.x, y: box.y + ratio * crop.y }
  }
  function transform(travel: number, aimX: number, aimY: number) {
    const scale = 1 + travel * (flightZoom - 1)
    // Keep these operations separate. The compositor then interpolates
    // the same curved path as the room camera, including on a panned map.
    return `translate3d(${dx * (1 - travel)}px,${dy * (1 - travel)}px,0) scale(${scale}) translate3d(${-travel * unit * aimX}px,${-travel * unit * aimY}px,0)`
  }
  const approachTravel = 0.98
  function approachBuilding(key: Venue) {
    if (approach || flat || !unit || reduced.matches || document.hidden || !map.animate) return
    const { x, y } = aim(key)
    ground.cover(flightBounds(mapView(), 0, x, y))
    // Move only the opaque public map. Loading, choosing an organization
    // and compiling the first WebGL frame can all outlast this animation.
    // A brisk push with a long deceleration keeps moving on slow links.
    // A fast room takes over immediately, without waiting for the tail.
    approach = map.animate([
      { transform: transform(0, x, y) },
      { transform: transform(approachTravel, x, y) },
    ], { duration: 2550, easing: 'cubic-bezier(.085,.52,.24,1)', fill: 'forwards' })
  }
  function stopApproach() {
    if (!approach) return
    approach.cancel()
    approach = undefined
    ground.cover()
  }
  function finishJourney() {
    stopApproach()
    cards.get(selected)?.button.removeAttribute('data-opening')
    highlight()
    drag = pending = journey = undefined
    map.style.removeProperty('scale')
    busy = false
    dialog.removeAttribute('data-dragging')
    dialog.removeAttribute('aria-busy')
    dialog.style.removeProperty('opacity')
    dialog.removeAttribute('data-entering')
    dialog.removeAttribute('data-returning')
  }
  function close() {
    if (!dialog.open && lastTheme === undefined && !journey) return
    deferred = false
    releaseMap()
    // A direct house return can open the hillside without a map.
    if (hills.active) hills.hide()
    fountain.hide()
    dialog.style.removeProperty('visibility')
    finishJourney()
    dialog.close()
    scene.inert = false
    document.documentElement.removeAttribute('data-arriving')
    document.documentElement.removeAttribute('data-venue-home')
  }
  function finishEntry() {
    close()
    focusControl(flat ? document.getElementById('town-back') : view)
  }
  // A hover can finish lifting the roof before the room is ready. Check
  // once on departure, then only at the end of its opacity transition.
  function retireRoof() {
    if (!journey || journey.returning || lastTheme === undefined) return
    const { roof } = cards.get(journey.key)!
    if (roof.node.firstChild && getComputedStyle(roof.node).opacity === '0') roof.release()
  }
  map.addEventListener('transitionend', event => {
    if (event.propertyName === 'opacity' && event.target instanceof Element &&
      event.target.classList.contains('venue-roof')) retireRoof()
  }, { signal })
  function retireOutside(travel: number, aimX: number, aimY: number) {
    if (!unit || !w || !h || lastTheme === undefined) return
    const area = flightBounds(mapView(), travel, aimX, aimY)
    ground.depart(area)
    const margin = 48 / unit // keep the full envelope of animated drop shadows
    function outside(x: number, y: number, width: number, height: number) {
      return x + width / 2 + margin < area.left || x - width / 2 - margin > area.right ||
        y + height / 2 + margin < area.top || y - height / 2 - margin > area.bottom
    }
    if (near.firstChild && outside(0, 0, plan.foreground.width, plan.foreground.height)) foreground.release()
    for (const { box, image, roof } of cards.values()) {
      if (!outside(box.x, box.y, box.width, box.width / 1.2)) continue
      if (image.node.firstChild) image.release()
      if (roof.node.firstChild) roof.release()
    }
  }
  // Match the rendered room to its exact on-map silhouette. Wait for its
  // first real frame before fading the surrounding landscape.
  function arrival(now: number): VenueArrival | undefined {
    if (!journey) return
    const { key, began, duration, returning } = journey
    const elapsed = began === undefined ? 0 : Math.max(0, (now - began) / duration)
    if (elapsed >= 1 || reduced.matches || document.hidden) {
      if (returning) {
        finishJourney()
        draw(dx, dy)
      } else finishEntry()
      return
    }
    if (approach && began !== undefined) {
      // Sample on the frame *after* presentation. During a slow WebGL draw
      // the compositor keeps moving but that frame's animation time is frozen.
      // Sampling there would rewind the map when the main thread catches up.
      journey.startTravel = approachTravel * (approach.effect?.getComputedTiming().progress ?? 0)
      stopApproach()
    }
    // Use the same registered crop in both directions. The original pan and
    // zoom are retained even when the user has orbited the room a full turn.
    const t = returning ? 1 - elapsed : elapsed
    const card = cards.get(key)!
    const { travel: step, opacity, progress } = arrivalTiming(key, t)
    const start = journey.startTravel ?? 0
    const travel = start + (1 - start) * step
    // Keep the opening aligned with the live room as the map moves.
    const crop = framing[key].entry
    const { x: aimX, y: aimY } = aim(key)
    if (!approach) map.style.transform = transform(travel, aimX, aimY)
    dialog.style.opacity = String(opacity)
    if (!returning && opacity === 0) releaseMap()
    else if (!returning) retireOutside(travel, aimX, aimY)
    if (!returning && t > 0.76) document.documentElement.toggleAttribute('data-arriving', true)
    if (returning && opacity === 1) card.button.removeAttribute('data-opening')
    return {
      crop,
      rect: card.button.getBoundingClientRect(),
      progress,
      returning,
      // Always draw one complete room frame. The opaque lead-in after
      // that first presentation only needs the compositor to move the map.
      covered: !returning && began !== undefined && opacity === 1,
    }
  }
  async function accept(key: Venue, resuming = false, computerReturn = false, talk?: TalkEntry) {
    if ((deferred && !computerReturn) || busy || drag || visiting() || !dialog.open || signal.aborted) return
    busy = true
    error.hidden = true
    select(key)
    cards.get(key)!.button.setAttribute('data-opening', '')
    highlight()
    dialog.setAttribute('aria-busy', 'true')
    if (!resuming) approachBuilding(key)
    if (!commit) {
      pending = { key, resuming }
      return
    }
    try {
      const entered = await commit(key, resuming, talk)
      if (entered === undefined) {
        finishJourney()
        measure()
        return
      }
      if (entered) {
        if (signal.aborted || !dialog.open) return
        if (computerReturn) {
          finishEntry()
          return true
        }
        if (flat || reduced.matches || document.hidden) { finishEntry(); return true }
        hills.depart()
        journey = { key, duration: resuming ? flightDuration.resume : flightDuration.enter, returning: false }
        dialog.setAttribute('data-entering', '')
        retireRoof()
        return true
      }
    } catch (err) {
      if (talk) {
        finishJourney()
        measure()
        throw err
      }
      if (!signal.aborted) console.error(err)
    }
    finishJourney()
    measure()
    error.textContent = '暂时无法进入，请重试'
    error.hidden = false
  }
  function resume() {
    void accept(active, true)
  }
  dialog.oncancel = (e) => e.preventDefault()
  window.addEventListener(
    'keydown',
    (e) => {
      if (deferred || !dialog.open || visiting() || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      e.stopImmediatePropagation()
      if (busy || drag || dialog.style.visibility === 'hidden') return
      const direction: Record<string, Venue> = {
        ArrowLeft: 'library',
        ArrowRight: 'theater',
        ArrowUp: 'office',
        ArrowDown: 'mcdonalds',
        Home: venues[0],
        End: venues.at(-1)!,
      }
      if (Object.hasOwn(direction, e.key)) {
        e.preventDefault()
        const key = direction[e.key]!
        select(key)
        focusControl(cards.get(key)!.button)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (e.repeat) return
        const node = targetAt(e.target)
        const prop = fixtureAt(node)
        if (residentialTarget(node)) visit(hills, undefined, node)
        else if (prop) visit(prop)
        else if (targetAt(e.target)?.dataset.peer) desktop?.openPeer?.(e)
        else void accept(selected)
      } else if (e.key === 'Escape' && back) {
        e.preventDefault()
        resume()
      }
    },
    { signal, capture: true },
  )
  function targetAt(target: EventTarget | null) {
    return target instanceof Element
      ? (target.closest<HTMLElement>('[data-venue], [data-walker], [data-outer-lot], #town-market, #town-board, #town-fountain, #town-hills') ?? undefined)
      : undefined
  }
  map.addEventListener('focusin', (e) => {
    const node = targetAt(e.target)
    if (busy || drag || !node || (!node.dataset.peer && !residentialTarget(node) && !fixtureAt(node))) return
    const rect = node.getBoundingClientRect()
    if (node === hills.button) {
      const gate = hills.anchor(rect)
      if (gate.x < 0 || gate.x > w || gate.y < 0 || gate.y > h) draw(dx + w / 2 - gate.x, dy + h / 2 - gate.y)
    } else if (rect.left < 0 || rect.right > w || rect.top < 0 || rect.bottom > h)
      draw(dx + (w - rect.left - rect.right) / 2, dy + (h - rect.top - rect.bottom) / 2)
    highlight(node)
  }, { signal })
  map.addEventListener('focusout', e => { if ((lit?.dataset.peer || residentialTarget(lit) || fixtureAt(lit)) && lit === e.target) highlight() }, { signal })
  map.onclick = e => {
    if (busy || drag || e.detail) return
    const node = targetAt(e.target)
    if (residentialTarget(node)) visit(hills, undefined, node)
    else if (node?.dataset.peer) desktop?.openPeer?.(e)
  }
  dialog.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || busy || drag) return
    e.preventDefault()
    // Only an explicit pointer press can transfer focus from the other pane.
    dialog.focus({ preventScroll: true })
    dialog.setPointerCapture(e.pointerId)
    drag = { press: e, sx: dx, sy: dy, moved: false }
    highlight(targetAt(e.target))
  }
  dialog.onpointermove = (e) => {
    if (busy) return
    if (!drag) return highlight(targetAt(e.target))
    if (drag.press.pointerId !== e.pointerId) return
    const x = e.clientX - drag.press.clientX,
      y = e.clientY - drag.press.clientY
    if (!drag.moved && Math.hypot(x, y) < 5) return
    drag.moved = true
    dialog.setAttribute('data-dragging', '')
    draw(drag.sx + x, drag.sy + y)
    rememberView()
  }
  const clearHover = () => highlight()
  dialog.onpointerleave = clearHover
  window.addEventListener('odyssey:scene-pointer-left', clearHover, { signal })
  dialog.onpointerover = (e) => {
    if (!busy && !drag && e.pointerType !== 'touch') highlight(targetAt(e.target))
  }
  function finish(e: PointerEvent) {
    if (!drag || drag.press.pointerId !== e.pointerId) return
    const { press, moved } = drag
    drag = undefined
    dialog.removeAttribute('data-dragging')
    if (dialog.hasPointerCapture(e.pointerId)) dialog.releasePointerCapture(e.pointerId)
    if (e.type !== 'pointerup' || moved || Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) >= 5) return
    const target = targetAt(press.target)
    if (!target?.isConnected) return
    const prop = fixtureAt(target)
    if (prop) visit(prop, press)
    else if (residentialTarget(target)) visit(hills, press, target)
    else if (target.dataset.peer) desktop?.openPeer?.(press)
    else if (target.dataset.venue) void accept(target.dataset.venue as Venue)
  }
  dialog.onpointerup = dialog.onpointercancel = dialog.onlostpointercapture = finish
  dialog.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (busy || drag || !unit) return
      const delta = e.deltaY * (e.deltaMode === 1 ? 17 : e.deltaMode === 2 ? h : 1)
      const scale = clamp(
        unit * Math.exp(-clamp(delta, -240, 240) * (e.ctrlKey ? 0.009 : 0.0016)),
        limits.min,
        limits.max,
      )
      const ratio = 1 - scale / unit
      draw(dx + (e.clientX - w / 2 - dx) * ratio, dy + (e.clientY - h / 2 - dy) * ratio, scale)
      rememberView()
    },
    { passive: false },
  )
  signal.addEventListener(
    'abort',
    () => {
      close()
      bounds.disconnect()
      theme.disconnect()
      dialog.remove()
      style.remove()
    },
    { once: true },
  )

  return {
    get visible() {
      return dialog.open
    },
    get deferred() {
      return deferred
    },
    get approaching() {
      return !!approach
    },
    // A cold Metal pipeline can stall the compositor itself. Submit a
    // visible zoom before the first room draw, in parallel with its roster.
    mapFrame(cold = false) {
      return new Promise<void>(resolve => {
        function tick() {
          if (cold && approach && !signal.aborted && !document.hidden && !reduced.matches &&
              (approach.effect?.getComputedTiming().progress ?? 1) < 0.3) {
            frame = requestAnimationFrame(tick)
          } else {
            clearTimeout(timeout)
            setTimeout(resolve, 0)
          }
        }
        let frame = requestAnimationFrame(tick)
        // A hidden window can stop receiving animation frames at any time.
        const timeout = setTimeout(() => { cancelAnimationFrame(frame); resolve() }, cold ? 260 : 80)
      })
    },
    showMap,
    refreshStreet,
    decodeMap,
    use2D() {
      flat = true
      hills.hide()
      fountain.hide()
      hills.button.hidden = fountain.button.hidden = true
      return (key: Venue) => buildings[key][townDark() ? 1 : 0]
    },
    attachHills: hills.materials,
    resumeHouse: hills.resumeHouse,
    resumeOffice: () => accept('office', true, true),
    get returning() { return !!journey?.returning },
    enterTheater: (org: string | undefined, stop: AbortSignal) => accept('theater', false, false, { org, signal: stop }),
    attachPark(gl: WebGLRenderer, surfaces: Surfaces, renderStreet: NonNullable<typeof street>) {
      street = renderStreet
      life = streetLife(map, near, gl, surfaces, reduced, signal, () => highlight())
      life.theme(!!lastTheme)
      if (lastTheme !== undefined) life.show(active)
      if (hills.active) life.pause(true)
    },
    members(people?: Identity[]) {
      life?.members(people)
    },
    show(current: Venue, returning = false, deferMap = false) {
      if (dialog.open || signal.aborted) return
      active = current
      back = returning
      deferred = deferMap
      error.hidden = true
      document.documentElement.setAttribute('data-venue-home', '')
      scene.inert = true
      dialog.inert = deferMap
      dialog.open = true
      if (returning && !deferMap) dialog.style.visibility = 'hidden'
      else focusControl(dialog)
      select(current)
      measure()
      if (deferred) {
        hills.theme(townDark())
        return
      }
      showMap()
      if (returning && !reduced.matches && !document.hidden && document.querySelector('#view[data-ready]')) {
        busy = true
        dialog.style.opacity = '0'
        dialog.setAttribute('aria-busy', 'true')
        dialog.setAttribute('data-returning', '')
        cards.get(current)!.button.setAttribute('data-opening', '')
        journey = { key: current, duration: flightDuration.return, returning: true }
      }
    },
    connect(onEnter: NonNullable<typeof commit>) {
      commit = onEnter
      if (pending) {
        const { key, resuming } = pending
        busy = false
        pending = undefined
        void accept(key, resuming)
      }
    },
    arrival,
    presented() {
      if (journey && journey.began === undefined) journey.began = performance.now()
    },
    resume,
    close,
  }
}
