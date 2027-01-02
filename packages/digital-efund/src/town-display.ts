import { desktop } from './desktop'
import { maxNoticeBytes, validMediaId, validPlayback, type Playback } from '../tools/notice-media.mjs'
import newYear from '../assets/town-mascot.webm?inline'
import odyssey from '../assets/town-odyssey.webm?inline'
import still from '../assets/town-mascot.webp'

export type Programme = { id: number; media: Playback }
const valid = (value?: { id?: unknown; media?: unknown }): value is Programme =>
  validMediaId(value?.id) && validPlayback(value?.media)
const key = (value?: Programme) => (value ? value.id + '/' + value.media.revision : 'bundled')

// The installed client passes Blobs. In standalone pages, decode each
// bundled film once, on demand. No private media lives in this cache.
const films: (string | Blob)[] = [newYear, odyssey]
const fade = { duration: 360, easing: 'ease-in-out' }
function bundledFilm(index: number) {
  const film = films[index]
  if (typeof film !== 'string') return film
  const data = atob(film.slice(film.indexOf(',') + 1))
  const bytes = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i)
  const blob = new Blob([bytes], { type: 'video/webm' })
  films[index] = blob
  return blob
}

// The map and close-up share a single decoder. A version owns at most one
// playlist's worth of local blobs. The only URLs the player accepts are ours.
export function townDisplay(
  button: HTMLElement,
  dialog: HTMLDialogElement,
  reduced: MediaQueryList,
  signal: AbortSignal,
) {
  const surface = document.createElement('div')
  surface.className = 'town-screen'
  surface.setAttribute('aria-hidden', 'true')
  surface.style.backgroundImage = 'url(' + still + ')'
  const sample = document.createElement('canvas')
  sample.width = 8
  sample.height = 5
  const ctx = sample.getContext('2d', { willReadFrequently: true })
  let onMap = false,
    reading = false,
    loading = false
  let current: Programme | undefined, latest: Programme | undefined
  let shown: HTMLImageElement | HTMLVideoElement | undefined
  let version = 0,
    poll = 0,
    advance = 0,
    light = 0,
    lookup = 0
  let wanted: Programme | undefined
  let bytes = 0,
    position = 0
  const assets = new Map<number, Promise<string>>()
  const urls = new Set<string>(),
    failed = new Set<number>()
  const active = () => onMap && !signal.aborted && !document.hidden
  const fixture = () => (dialog.open ? dialog : button).querySelector<HTMLElement>('.town-fixture')!
  const count = () => current?.media.types.length ?? films.length
  function spill() {
    if (!current) {
      fixture().style.removeProperty('--radiance')
      return
    }
    if (!shown || !ctx || !active() || reading) return
    // The lamp and broad pavement reflection follow the lower part of the
    // current frame. Sample a handful of pixels, independent of frame rate.
    ctx.drawImage(shown, 0, 0, 8, 5)
    const rgba = ctx.getImageData(0, 2, 8, 3).data
    const rgb = [0, 0, 0]
    for (let i = 0; i < rgba.length; i += 4) {
      for (let k = 0; k < 3; k++) rgb[k] += rgba[i + k] ** 2
    }
    const peak = Math.max(...rgb, 20000)
    fixture().style.setProperty('--radiance', rgb.map((v) => Math.round(255 * Math.sqrt(v / peak))).join(' '))
  }
  function timers() {
    window.clearTimeout(advance)
    window.clearInterval(light)
    const playing = active() && !reading && !reduced.matches
    const item = shown
    if (item instanceof HTMLVideoElement) {
      if (playing && item.ended) void next()
      else if (playing)
        void item.play().catch((err) => {
          if (item === shown && err.name !== 'AbortError') item.onerror?.(new Event('error'))
        })
      else item.pause()
    }
    if (!playing || !item) return
    if (item instanceof HTMLImageElement && current && current.media.types.length > 1)
      advance = window.setTimeout(next, current.media.seconds * 1000)
    if (current && (item instanceof HTMLVideoElement || current.media.types[position] === 'image/gif'))
      light = window.setInterval(spill, 650)
  }
  function move() {
    const sheet = fixture().querySelector<HTMLElement & { moveBefore?(node: Node, child: Node | null): void }>(
      '.town-sheet',
    )!
    // Atomic moves preserve a video's playback position across modal entry.
    if (surface.isConnected && sheet.moveBefore) sheet.moveBefore(surface, sheet.firstChild)
    else sheet.prepend(surface)
    spill()
    timers()
  }
  function releaseFrame() {
    shown?.getAnimations().forEach((animation) => animation.cancel())
    if (shown instanceof HTMLVideoElement) {
      shown.onended = shown.onloadeddata = shown.onerror = null
      shown.pause()
      shown.removeAttribute('src')
      shown.load()
    }
    shown?.remove()
    shown = undefined
  }
  function dispose() {
    ++version
    releaseFrame()
    surface.removeAttribute('data-published')
    fixture().style.removeProperty('--radiance')
    timers()
    urls.forEach((url) => URL.revokeObjectURL(url))
    assets.clear()
    urls.clear()
    failed.clear()
    current = undefined
    bytes = position = 0
    loading = false
  }
  async function asset(index: number) {
    const entry = current,
      token = version
    let blob: Blob
    if (!entry) {
      blob = bundledFilm(index)
    } else {
      const reply = await desktop!.request({
        action: 'notice-media',
        id: entry.id,
        revision: entry.media.revision,
        index,
      })
      const data = reply.body
      if (
        token !== version ||
        reply.status !== 200 ||
        data?.type !== entry.media.types[index] ||
        !(data.bytes instanceof ArrayBuffer) ||
        bytes + data.bytes.byteLength > maxNoticeBytes
      )
        throw Error()
      bytes += data.bytes.byteLength
      blob = new Blob([data.bytes], { type: data.type })
    }
    const url = URL.createObjectURL(blob)
    urls.add(url)
    return url
  }
  async function next() {
    if (!active() || reading || loading) return
    const total = count()
    if (failed.size >= total) {
      if (!current) return dispose() // Both offline films failed. Keep the poster.
      select(undefined)
      if (dialog.open) dialog.dispatchEvent(new Event('town-media-error'))
      return
    }
    let i = position
    do i = (i + 1) % total
    while (failed.has(i))
    // Hold the last frame at black until the next film has decoded a frame.
    // The video moves with the screen when the reader opens or closes.
    if (!current && shown && !failed.size && !reduced.matches) {
      loading = true
      const token = version
      const out = shown.animate({ filter: ['brightness(1)', 'brightness(0)'] }, { ...fade, fill: 'forwards' })
      try {
        await out.finished
      } catch {
        return // Leaving town or receiving a new playlist cancels the fade.
      }
      if (token !== version) return
    }
    void load(i)
  }
  async function load(index: number) {
    const token = version
    loading = true
    if (!assets.has(index)) assets.set(index, asset(index))
    const type = current?.media.types[index] ?? 'video/webm'
    const item = type.startsWith('video/') ? document.createElement('video') : new Image()
    const skip = () => {
      if (token !== version || failed.has(index)) return
      loading = false
      failed.add(index)
      void next()
    }
    const ready = () => {
      if (token !== version || failed.has(index)) return
      loading = false
      position = index
      const fadeIn = !current && shown && !reduced.matches
      releaseFrame()
      shown = item
      surface.append(item)
      if (fadeIn) item.animate({ filter: ['brightness(0)', 'brightness(1)'] }, fade)
      surface.toggleAttribute('data-published', !!current)
      spill()
      timers()
    }
    if (item instanceof HTMLVideoElement) {
      item.muted = item.defaultMuted = item.playsInline = true
      item.loop = count() - failed.size === 1
      item.disablePictureInPicture = true
      item.onloadeddata = ready
      item.onended = next
    } else {
      item.alt = ''
      item.onload = ready
    }
    item.onerror = skip
    try {
      const url = await assets.get(index)!
      if (token === version) item.src = url
    } catch {
      skip()
    }
  }
  function select(entry?: Programme) {
    wanted = entry
    if (onMap && key(entry) === key(current) && (loading || shown)) return
    dispose()
    if (!active()) return
    current = entry
    if (entry || !reduced.matches) void load(0)
  }
  async function refresh() {
    if (!active() || dialog.open || !desktop) return
    const token = ++lookup
    try {
      const reply = await desktop.request({ action: 'notice-screen' })
      if (token !== lookup || !active() || dialog.open) return
      latest = reply.status === 200 && valid(reply.body) ? reply.body : undefined
      select(latest)
    } catch {
      if (token === lookup && !dialog.open) {
        latest = undefined
        select()
      }
    }
  }
  function show() {
    onMap = true
    move()
    select(latest)
    void refresh()
    window.clearInterval(poll)
    poll = window.setInterval(refresh, 60000)
  }
  function hide() {
    ++lookup
    onMap = reading = false
    latest = wanted = undefined
    window.clearInterval(poll)
    dispose()
  }
  signal.addEventListener('abort', hide, { once: true })
  document.addEventListener(
    'visibilitychange',
    () => {
      timers()
      if (active()) {
        select(wanted)
        void refresh()
      }
    },
    { signal },
  )
  reduced.addEventListener(
    'change',
    () => {
      if (!shown) select(wanted)
      timers()
    },
    { signal },
  )
  return {
    show,
    hide,
    open() {
      ++lookup
      move()
    },
    read(entry?: { id: number; media?: Playback }, text = false, newest = false) {
      reading = text
      const programme = valid(entry) ? entry : undefined
      if (newest) latest = programme
      select(programme)
      timers()
    },
    close() {
      reading = false
      select(latest)
      move()
      void refresh()
    },
  }
}
