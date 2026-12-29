import { framing, fromScene, pullBack } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'
import viewport from './town-computer-viewport.css?raw'
import styles from './town-computer-chrome.css?raw'

// Keep the real client, its body portals and native views in viewport coordinates.
// Only the compositor's transition images move between the desk and the window.
export function townComputerChrome(doc: Document, leave: () => void) {
  const win = doc.defaultView!
  const html = doc.documentElement
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const style = doc.createElement('style')
  style.textContent = viewport + styles
  doc.head.append(style)
  const bezel = doc.createElement('div')
  bezel.id = 'town-computer-bezel'
  const exit = doc.createElement('button')
  exit.id = 'town-computer-exit'
  exit.type = 'button'
  exit.innerHTML = `
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M13.5 8h-11m4.75-4.75L2.5 8l4.75 4.75"/>
    </svg><span></span><bdi></bdi><small></small>`
  const room = doc.createElement('div')
  room.id = 'town-computer-room'
  bezel.append(room, exit)
  let photo = new win.Image()
  let shot: ComputerFlight | undefined
  let film: ReturnType<typeof pullBack> | undefined
  let disposed = false, entering = false
  let transition: ViewTransition | undefined
  let owner = '', depth = 0
  exit.onclick = event => {
    if (event.isTrusted && !disposed && !entering && depth && !event.button && event.detail <= 1) leave()
  }

  function localize() {
    const en = html.dataset.odysseyLocale === 'en'
    const action = en ? 'Exit computer' : '退出电脑'
    const name = owner ? owner + (en ? '’s computer' : '的电脑') : en ? 'My computer' : '我的电脑'
    exit.querySelector('span')!.textContent = action
    exit.querySelector('bdi')!.textContent = name
    exit.querySelector('small')!.textContent = depth > 1 ? String(depth) : ''
    exit.title = action + ' · ' + name + (depth > 1 ? (en ? ' · Level ' : ' · 第 ') + depth + (en ? '' : ' 层') : '')
    exit.setAttribute('aria-label', exit.title)
  }

  function position() {
    const { x, y, photoWidth, photoHeight } = framing(win, shot)
    html.style.setProperty('--town-screen-x', x + 'px')
    html.style.setProperty('--town-screen-y', y + 'px')
    photo.style.width = photoWidth + 'px'
    photo.style.height = photoHeight + 'px'
  }
  const locale = new win.MutationObserver(localize)

  function release() {
    if (photo.src) win.URL.revokeObjectURL(photo.src)
    photo.remove()
    photo.removeAttribute('src')
    shot = undefined
  }
  function show(label: string, level: number, view?: ComputerFlight, image?: HTMLImageElement) {
    if (disposed) return
    owner = label.trim()
    depth = level
    if (view !== shot || image) {
      release()
      shot = view
      photo = image ?? new win.Image()
      if (!photo.src && shot) photo.src = win.URL.createObjectURL(shot.photo)
      if (photo.src) room.append(photo)
    }
    html.dataset.townDepth = String(depth)
    localize()
    if (!bezel.isConnected) {
      doc.body.append(bezel)
      locale.observe(html, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
      win.addEventListener('resize', position)
    }
    position()
  }
  function hide() {
    depth = 0
    owner = ''
    release()
    delete html.dataset.townDepth
    html.style.removeProperty('--town-screen-x')
    html.style.removeProperty('--town-screen-y')
    bezel.remove()
    locale.disconnect()
    win.removeEventListener('resize', position)
  }

  const skip = () => transition?.skipTransition()
  async function enter(screen: DOMRect, view: ComputerFlight | undefined, navigate: (image: HTMLImageElement) => Promise<boolean>): Promise<boolean> {
    if (disposed || entering) return false
    entering = true
    let navigation: Promise<boolean> | undefined
    const image = new win.Image()
    const commit = () => navigation ??= Promise.resolve().then(() => !disposed && navigate(image))
    let timer = 0
    try {
      if (view) {
        image.src = win.URL.createObjectURL(view.photo)
        await image.decode().catch(() => {})
      }
      const { left, top, width, height } = screen
      const vw = win.innerWidth, vh = win.innerHeight
      if (doc.hidden || reduced.matches || !doc.startViewTransition ||
          ![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || !vw || !vh)
        return await commit()
      html.style.setProperty('--town-screen-from', fromScene(win, screen, view))
      html.setAttribute('data-town-zoom', '')
      try {
        transition = doc.startViewTransition(async () => {
          // Don't freeze rendering when an existing workspace save takes time.
          timer = win.setTimeout(skip, 650)
          if (!await commit()) skip()
          win.clearTimeout(timer)
        })
        reduced.addEventListener('change', skip)
        doc.addEventListener('visibilitychange', skip)
        await transition.ready.catch(() => {})
        await transition.finished.catch(() => {})
      } catch {
        skip()
      }
      return await commit()
    } finally {
      win.clearTimeout(timer)
      reduced.removeEventListener('change', skip)
      doc.removeEventListener('visibilitychange', skip)
      html.removeAttribute('data-town-zoom')
      html.style.removeProperty('--town-screen-from')
      transition = undefined
      if (image !== photo && image.src) win.URL.revokeObjectURL(image.src)
      entering = false
    }
  }
  return {
    show, hide, enter,
    pullBack() {
      film?.finish()
      film = pullBack(doc, shot, photo, reduced, () => { film = undefined })
      return film
    },
    clearFlight() {
      film?.finish()
      film = undefined
    },
    dispose() {
      disposed = true
      skip()
      film?.finish()
      hide()
      style.remove()
    },
  }
}
