import css from './venue-home.css?raw'
import framing from '../assets/venues/framing.json'
import { focusControl } from './desktop'
import officeDay from '../assets/venues/office-light.webp'
import officeNight from '../assets/venues/office-dark.webp'
import dinerDay from '../assets/venues/mcdonalds-light.webp'
import dinerNight from '../assets/venues/mcdonalds-dark.webp'
import hallDay from '../assets/venues/theater-light.webp'
import hallNight from '../assets/venues/theater-dark.webp'
import libraryDay from '../assets/venues/library-light.webp'
import libraryNight from '../assets/venues/library-dark.webp'
import { venues, venueNames, type Venue } from './venue-switch'

export type VenueArrival = { crop: (typeof framing)[Venue]; rect: DOMRect; progress: number }
const art = {
  office: [officeDay, officeNight],
  mcdonalds: [dinerDay, dinerNight],
  theater: [hallDay, hallNight],
  library: [libraryDay, libraryNight],
}
function glyph(path: string, stroke = 1.8) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="' +
    stroke +
    '"><path d="' +
    path +
    '"/></svg>'
  )
}
const count = venues.length
const wrap = (index: number) => ((index % count) + count) % count
const apart = (delta: number) => wrap(delta + count / 2) - count / 2
const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v))

// Browsing never calls into the chat, the scene switch or local storage.
// Only an explicit entry commits the selected venue.
export function createVenueHome(reduced: MediaQueryList, signal: AbortSignal) {
  const style = document.createElement('style')
  style.textContent = css
  const scene = document.querySelector('main')!
  const dialog = document.createElement('dialog')
  dialog.id = 'venue-home'
  dialog.setAttribute('aria-label', '选择场景')
  dialog.innerHTML = `
    <div id="venue-strip"></div>
    <button class="venue-step prev" type="button" aria-label="上一个场景">${glyph('M15.5 4 7.5 12l8 8')}</button>
    <button class="venue-step next" type="button" aria-label="下一个场景">${glyph('M8.5 4l8 8-8 8')}</button>
    <div id="venue-options" role="group" aria-label="场景"></div>
    <p id="venue-error" role="alert" hidden></p>`
  document.head.append(style)
  document.body.append(dialog)
  const strip = dialog.querySelector<HTMLElement>('#venue-strip')!
  const options = dialog.querySelector<HTMLElement>('#venue-options')!
  const error = dialog.querySelector<HTMLElement>('#venue-error')!
  const cards = venues.map((key, i) => {
    const image = new Image()
    image.alt = ''
    image.draggable = false
    image.dataset.preview = key
    image.setAttribute('role', 'button')
    image.setAttribute('aria-label', '进入' + venueNames[key])
    // Pointer activation is handled after the drag threshold check below.
    image.onclick = event => { if (!event.detail) void accept(i) }
    strip.append(image)
    const tab = document.createElement('button')
    tab.type = 'button'
    tab.dataset.venue = key
    const text = document.createElement('span')
    text.textContent = venueNames[key]
    tab.append(text)
    tab.onclick = () => select(i)
    options.append(tab)
    return { key, image, tab }
  })
  let index = 1,
    position = 1,
    pitch = 0,
    frame = 0,
    busy = false,
    back = false
  let commit: ((venue: Venue, resume: boolean) => Promise<boolean>) | undefined
  let pending = false
  let entering: { key: Venue; duration: number; began?: number } | undefined
  let drag: { id: number; x: number; y: number; start: number; time: number; moved: boolean } | undefined
  let lastWheel = 0,
    accumulated = 0,
    locked = false
  const updateTheme = () => {
    if (!dialog.open) return
    const root = document.documentElement
    const dark = root.dataset.odysseyTheme
      ? root.dataset.odysseyTheme === 'dark'
      : root.hasAttribute('data-night')
    for (const { image, key } of cards) image.src = art[key][dark ? 1 : 0]!
  }
  const theme = new MutationObserver(updateTheme)
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-night', 'data-odyssey-theme'],
  })

  // Keep one virtual strip with three slides visible. A card wraps around
  // only while fully outside the viewport, including when swiping backwards.
  function draw(at: number) {
    position = at
    for (const [i, { image, tab }] of cards.entries()) {
      const d = apart(i - at)
      const t = Math.min(1, Math.abs(d))
      const weight = t * t * (3 - 2 * t)
      const fade = Math.max(0, 1 - Math.max(0, Math.abs(d) - 1) * 4)
      image.style.transform =
        'translate(-50%, -50%) translate3d(' + d * pitch + 'px,0,0) scale(' + (1 - 0.44 * weight) + ')'
      image.style.opacity = String((1 - 0.28 * weight) * fade)
      image.style.filter = weight > 0 ? 'blur(' + weight * 3.5 + 'px)' : ''
      // One label width per scene, using the model's position even mid-drag.
      tab.style.translate = d * 100 + '%'
      tab.style.setProperty('--emphasis', String(1 - weight))
      // The opposite card is off-stage in the four-scene carousel.
      // Exclude its invisible targets from hit-testing and navigation.
      image.style.pointerEvents = fade ? '' : 'none'
      for (const item of [image, tab]) {
        if (fade) item.removeAttribute('aria-hidden')
        else item.setAttribute('aria-hidden', 'true')
      }
      tab.style.opacity = String(fade)
      tab.style.pointerEvents = fade ? '' : 'none'
    }
  }
  function measure() {
    if (!dialog.open) return
    const w = strip.clientWidth,
      model = cards[0]!.image.offsetWidth
    pitch = w / 2 + model * 0.28 - Math.min(0.095 * w, model * 0.25)
    draw(position)
  }
  const bounds = new ResizeObserver(measure)
  bounds.observe(strip)
  function select(next: number, snap = false, settling = false) {
    if (busy) return
    cancelAnimationFrame(frame)
    error.hidden = true
    index = wrap(next)
    dialog.dataset.selected = venues[index]!
    for (const [i, { tab, image }] of cards.entries()) {
      image.toggleAttribute('data-selected', i === index)
      image.tabIndex = i === index ? 0 : -1
      tab.setAttribute('aria-pressed', String(i === index))
      tab.tabIndex = i === index ? 0 : -1
    }
    const start = position,
      travel = apart(index - start)
    if (snap || reduced.matches || Math.abs(travel) < 0.003) return draw(index)
    const began = performance.now()
    const duration = settling ? 150 : Math.min(398, 150 + 248 * Math.abs(travel))
    return new Promise<void>((resolve) => {
      function tick(now: number) {
        const t = Math.min(1, Math.max(0, (now - began) / duration))
        if (t >= 1) {
          draw(index)
          resolve()
          return
        }
        draw(start + travel * (1 - (1 - t) ** 3))
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    })
  }
  function close() {
    cancelAnimationFrame(frame)
    drag = undefined
    strip.removeAttribute('data-dragging')
    locked = false
    accumulated = 0
    pending = false
    busy = false
    entering = undefined
    dialog.style.removeProperty('opacity')
    dialog.removeAttribute('data-entering')
    document.documentElement.removeAttribute('data-arriving')
    dialog.removeAttribute('aria-busy')
    dialog.close()
    scene.inert = false
    document.documentElement.removeAttribute('data-venue-home')
  }
  function finishEntry() {
    close()
    focusControl(document.getElementById('view'))
  }
  // The live scene draws under an opaque preview first. Start the clock
  // after that frame, so shader compilation and roster loading cost no frames.
  function arrival(now: number): VenueArrival | undefined {
    if (!entering) return
    const t = entering.began === undefined ? 0 : Math.max(0, (now - entering.began) / entering.duration)
    if (t >= 1 || reduced.matches) {
      finishEntry()
      return
    }
    const fade = Math.min(1, t / 0.19)
    dialog.style.opacity = String(1 - fade * fade * (3 - 2 * fade))
    if (t > 0.72) document.documentElement.toggleAttribute('data-arriving', true)
    const rect = cards[index]!.image.getBoundingClientRect()
    return { crop: framing[entering.key], rect, progress: Math.max(0, (t - 0.075) / 0.925) }
  }
  async function accept(next = index, resuming = false) {
    if (busy || drag || !dialog.open) return
    const key = venues[next]!
    const alignment = select(next, false, next === index)
    busy = true
    if (alignment) await alignment
    if (signal.aborted || !dialog.open) return
    dialog.setAttribute('aria-busy', 'true')
    if (!commit) {
      pending = true
      return
    }
    if (!reduced.matches && !document.hidden) {
      // Paint the accepted selection before assembling a new room. A hidden
      // pane can suspend frame callbacks, so it must never gate entry.
      await new Promise<void>((resolve) => {
        const deadline = window.setTimeout(resolve, 60)
        requestAnimationFrame(() => {
          window.clearTimeout(deadline)
          window.setTimeout(resolve, 0)
        })
      })
      if (signal.aborted || !dialog.open) return
    }
    if (await commit(key, resuming)) {
      if (signal.aborted || !dialog.open) return
      if (reduced.matches || document.hidden) return finishEntry()
      entering = { key, duration: resuming ? 620 : 1160 }
      dialog.setAttribute('data-entering', '')
    } else {
      busy = false
      dialog.removeAttribute('aria-busy')
      error.textContent = '暂时无法进入，请重试'
      error.hidden = false
    }
  }
  dialog.querySelector<HTMLButtonElement>('.prev')!.onclick = () => select(index - 1)
  dialog.querySelector<HTMLButtonElement>('.next')!.onclick = () => select(index + 1)
  dialog.oncancel = (e) => e.preventDefault()
  window.addEventListener(
    'keydown',
    (e) => {
      if (!dialog.open || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      e.stopImmediatePropagation()
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        select(e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : index + (e.key === 'ArrowRight' ? 1 : -1))
        focusControl(cards[index]!.tab)
      } else if (e.target instanceof HTMLImageElement && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        const selected = cards.findIndex(card => card.image === e.target)
        if (selected >= 0 && !e.repeat) void accept(selected)
      } else if (e.key === 'Enter' && !(e.target instanceof Element && e.target.closest('.venue-step'))) {
        e.preventDefault()
        if (!e.repeat) void accept()
      } else if (e.key === 'Escape' && back && !busy) {
        e.preventDefault()
        resume()
      }
    },
    { capture: true, signal },
  )
  strip.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || busy || drag) return
    e.preventDefault()
    focusControl(dialog)
    cancelAnimationFrame(frame)
    strip.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: position, time: e.timeStamp, moved: false }
  }
  strip.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x
    if (!drag.moved && Math.hypot(dx, e.clientY - drag.y) < 6) return
    drag.moved = true
    strip.setAttribute('data-dragging', '')
    if (!reduced.matches && pitch) draw(drag.start - clamp(dx / pitch, 1))
  }
  function finish(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return
    const { x, y, moved, time } = drag
    drag = undefined
    strip.removeAttribute('data-dragging')
    const dx = e.clientX - x,
      dy = e.clientY - y
    if (e.type === 'pointerup') {
      if (!moved && Math.hypot(dx, dy) < 6) {
        const image = document.elementFromPoint(x, y)
        const i = cards.findIndex((card) => card.image === image)
        if (i >= 0) return void accept(i)
      }
      const flick = e.timeStamp - time < 240 && Math.abs(dx) > 22
      if (Math.abs(dx) > Math.abs(dy) && (flick || Math.abs(dx) > Math.min(90, pitch * 0.19)))
        return select(index - Math.sign(dx))
    }
    select(index)
  }
  strip.onpointerup = strip.onpointercancel = strip.onlostpointercapture = finish
  dialog.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      if (busy || drag) return
      if (e.timeStamp - lastWheel > 155) {
        locked = false
        accumulated = 0
      }
      lastWheel = e.timeStamp
      if (locked) return
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      accumulated += d * (e.deltaMode ? 32 : 1)
      if (Math.abs(accumulated) >= 25) {
        select(index + Math.sign(accumulated))
        locked = true
      }
    },
    { passive: false },
  )
  let active: Venue = 'office'
  function resume() {
    if (!dialog.open || busy || drag) return
    select(venues.indexOf(active), true)
    void accept(index, true)
  }
  signal.addEventListener(
    'abort',
    () => {
      close()
      theme.disconnect()
      bounds.disconnect()
      dialog.remove()
      style.remove()
    },
    { once: true },
  )
  return {
    get visible() {
      return dialog.open
    },
    show(current: Venue, returning = false) {
      if (dialog.open) return
      active = current
      back = returning
      document.documentElement.setAttribute('data-venue-home', '')
      // The picker is a page inside one pane. A modal dialog would try to
      // move focus out of the host or the chat when the sandbox boots.
      scene.inert = true
      dialog.open = true
      focusControl(dialog)
      updateTheme()
      measure()
      select(venues.indexOf(current), true)
    },
    connect(onEnter: NonNullable<typeof commit>) {
      commit = onEnter
      if (pending) {
        busy = pending = false
        void accept()
      }
    },
    arrival,
    presented() {
      if (entering && entering.began === undefined) entering.began = performance.now()
    },
    resume,
    close,
  }
}
