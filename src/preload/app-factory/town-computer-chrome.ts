import { digitalEfundAppId } from '../../shared/builtin-workspace-apps'
import railStyles from './town-computer-rail.css?raw'
import { computerRings } from './town-computer-rings'
import { framing, fromScene, pullBack, releaseDeskPhoto, showDeskPhoto, type rememberFrame } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'
import viewport from './town-computer-viewport.css?raw'
import styles from './town-computer-chrome.css?raw'

// The live client keeps its normal layout. The bezel and exit button stay
// outside the scaled content, in actual window coordinates.
export function townComputerChrome(doc: Document, leave: () => void) {
  const win = doc.defaultView!
  const html = doc.documentElement
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const style = doc.createElement('style')
  style.textContent = viewport + styles + railStyles
  doc.head.append(style)
  const bezel = doc.createElement('div')
  bezel.id = 'town-computer-bezel'
  const exit = doc.createElement('button')
  exit.id = 'town-computer-exit'
  exit.type = 'button'
  exit.toggleAttribute('data-mac', win.navigator.platform.startsWith('Mac'))
  exit.innerHTML = `
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M13.5 8h-11m4.75-4.75L2.5 8l4.75 4.75"/>
    </svg><span></span>`
  const rings = computerRings(doc)
  bezel.append(rings.room, exit)
  let shot: ComputerFlight | undefined
  let film: ReturnType<typeof pullBack> | undefined
  let disposed = false, entering = false
  let cancelApproach: (() => void) | undefined
  let owner = '', depth = 0
  bezel.addEventListener('click', event => {
    const button = event.target instanceof win.Element ? event.target.closest('button') : null
    if (button !== exit && button?.dataset.townAction !== digitalEfundAppId) return
    if (event.isTrusted && !disposed && !entering && !film && depth && !event.button && event.detail <= 1) leave()
  })

  function localize() {
    const en = html.dataset.odysseyLocale === 'en'
    const action = en ? 'Back to town' : '返回小镇'
    const name = owner ? owner + (en ? '’s computer' : '的电脑') : en ? 'My computer' : '我的电脑'
    exit.querySelector('span')!.textContent = action
    exit.title = action + ' · ' + name + (depth > 1 ? (en ? ' · Level ' : ' · 第 ') + depth + (en ? '' : ' 层') : '')
  }

  const locale = new win.MutationObserver(localize)

  function show(label: string, level: number, view?: ComputerFlight, image?: HTMLCanvasElement) {
    if (disposed) return
    owner = label.trim()
    depth = level
    shot = view
    rings.show(level, shot, image)
    html.dataset.townDepth = String(depth)
    localize()
    if (!bezel.isConnected) {
      doc.body.append(bezel)
      locale.observe(html, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
    }
  }
  function hide() {
    depth = 0
    owner = ''
    shot = undefined
    rings.clear()
    delete html.dataset.townDepth
    bezel.querySelector('#town-computer-rail')?.remove()
    bezel.remove()
    locale.disconnect()
  }

  async function enter(screen: DOMRect, view: ComputerFlight | undefined, navigate: (image?: HTMLCanvasElement) => Promise<boolean>): Promise<boolean> {
    if (disposed || entering) return false
    entering = true
    const image = doc.createElement('canvas')
    const layer = doc.createElement('div')
    let timer = 0
    const skip = () => {
      image.getAnimations().forEach(animation => animation.cancel())
      layer.remove()
    }
    try {
      const drawn = view && await showDeskPhoto(image, view.photo, () => !disposed)
      if (disposed) return false
      if (!view || !drawn) return await navigate()
      const { left, top, width, height } = screen
      if (doc.hidden || reduced.matches ||
          ![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0 ||
          !win.innerWidth || !win.innerHeight)
        return await navigate(image)
      // The final WebGL photo already matches the visible scene. Expand
      // just that image inside the parent glass. The compositor can keep
      // moving it while Home mounts, without two whole-window snapshots.
      const parent = framing(win, undefined, depth)
      const desk = framing(win, view, depth + 1)
      layer.id = 'town-computer-approach'
      layer.setAttribute('aria-hidden', 'true')
      layer.style.clipPath = 'inset(' + parent.y + 'px ' + parent.x + 'px)'
      Object.assign(image.style, { width: desk.photoWidth + 'px', height: desk.photoHeight + 'px' })
      layer.append(image)
      doc.body.append(layer)
      html.setAttribute('data-town-zoom', '')
      cancelApproach = skip
      reduced.addEventListener('change', skip)
      doc.addEventListener('visibilitychange', skip)
      timer = win.setTimeout(skip, 650)
      const zoom = image.animate([{ transform: fromScene(win, screen, view, depth + 1) }, { transform: 'none' }],
        { duration: 175, easing: 'cubic-bezier(.21,.76,.22,1)', fill: 'both' })
      const moved = zoom.finished.catch(() => {})
      // At the steep end of the ease the photo covers the previous UI.
      // Start navigation underneath it, preserving the real save path.
      await new Promise<void>(resolve => win.setTimeout(resolve, 36))
      if (disposed || !await navigate(image)) return false
      await moved
      if (layer.isConnected && !doc.hidden && !reduced.matches)
        await image.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 50, fill: 'forwards' }).finished.catch(() => {})
      return true
    } finally {
      win.clearTimeout(timer)
      reduced.removeEventListener('change', skip)
      doc.removeEventListener('visibilitychange', skip)
      html.removeAttribute('data-town-zoom')
      cancelApproach = undefined
      skip()
      releaseDeskPhoto(image)
      entering = false
    }
  }
  return {
    show, hide, enter,
    pullBack(previous: ReturnType<typeof rememberFrame>) {
      film?.finish()
      film = pullBack(doc, shot, depth, reduced, () => { film = undefined }, previous)
      return film
    },
    clearFlight() {
      film?.finish()
      film = undefined
    },
    dispose() {
      disposed = true
      cancelApproach?.()
      film?.finish()
      hide()
      style.remove()
    },
  }
}
