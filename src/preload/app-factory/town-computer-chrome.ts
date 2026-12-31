import officeIcon from '../../../packages/digital-efund/assets/office.svg?inline'
import { digitalEfundAppId } from '../../shared/builtin-workspace-apps'
import railStyles from './town-computer-rail.css?raw'
import { computerRings } from './town-computer-rings'
import { firstPaint, placeFlight, fromScene, pullBack, releaseDeskPhoto, showDeskPhoto, type rememberFrame } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'
import viewport from './town-computer-viewport.css?raw'
import styles from './town-computer-chrome.css?raw'

// The live client keeps its normal layout. The bezel and exit button stay
// outside the scaled content, in actual window coordinates.
export function townComputerChrome(doc: Document, leave: (destination: 'parent' | 'map') => void, returning = () => false) {
  const win = doc.defaultView!
  const html = doc.documentElement
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const style = doc.createElement('style')
  style.textContent = viewport + styles + railStyles
  doc.head.append(style)
  const bezel = doc.createElement('div')
  bezel.id = 'town-computer-bezel'
  // The workspace itself is unmounted when Home opens. Keep its frame
  // independently of both renderers for the entire flight and all levels.
  const frame = doc.createElement('div')
  frame.id = 'town-computer-frame'
  const topbar = doc.createElement('header')
  topbar.id = 'town-computer-topbar'
  topbar.setAttribute('data-odyssey-window-move', '')
  const icon = doc.createElement('i')
  icon.setAttribute('aria-hidden', 'true')
  icon.style.maskImage = 'url("' + officeIcon + '")'
  const title = doc.createElement('span')
  const computer = doc.createElement('span')
  computer.setAttribute('data-ui-preserve', '')
  const stage = doc.createElement('div')
  stage.id = 'town-computer-stage'
  const space = doc.createElement('div')
  space.id = 'town-computer-space'
  const exit = doc.createElement('button')
  exit.id = 'town-computer-exit'
  exit.type = 'button'
  exit.innerHTML = `
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M13.5 8h-11m4.75-4.75L2.5 8l4.75 4.75"/>
    </svg><span></span>`
  const map = doc.createElement('button')
  map.id = 'town-computer-map'
  map.type = 'button'
  map.innerHTML = `
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" aria-hidden="true">
      <path d="M1.5 3.5 6 2l4 1.5L14.5 2v10.5L10 14l-4-1.5L1.5 14zM6 2v10.5M10 3.5V14"/>
    </svg><span></span>`
  const rings = computerRings(space)
  topbar.append(icon, title, computer, exit, map)
  space.append(rings.room)
  stage.append(space)
  frame.append(topbar, stage)
  bezel.append(frame)
  let shot: ComputerFlight | undefined
  let film: ReturnType<typeof pullBack> | undefined
  let disposed = false, entering = false
  let cancelApproach: (() => void) | undefined
  let owner = '', depth = 0
  // Leave the pins in place without allowing a concurrent route change.
  bezel.addEventListener('click', event => {
    if (entering || film || returning()) event.stopPropagation()
  }, true)
  bezel.addEventListener('click', event => {
    const button = event.target instanceof win.Element ? event.target.closest('button') : null
    if (button !== exit && button !== map && button?.dataset.townAction !== digitalEfundAppId) return
    if (event.isTrusted && !disposed && !entering && !film && depth && !event.button && event.detail <= 1)
      leave(button === map ? 'map' : 'parent')
  })

  function localize() {
    const en = html.dataset.odysseyLocale === 'en'
    const action = en ? 'Back one level' : '返回上一层'
    map.querySelector('span')!.textContent = en ? 'Back to town' : '返回小镇'
    map.title = en ? 'Go directly to the town map' : '直接回到小镇导航页'
    const name = owner ? owner + (en ? '’s computer' : '的电脑') : en ? 'My computer' : '我的电脑'
    title.textContent = en ? 'E Fund Town' : '易方达小镇'
    computer.textContent = depth ? name : ''
    exit.querySelector('span')!.textContent = action
    exit.title = action + ' · ' + name + (depth > 1 ? (en ? ' · Level ' : ' · 第 ') + depth + (en ? '' : ' 层') : '')
  }

  const locale = new win.MutationObserver(localize)

  function attach() {
    if (bezel.isConnected) return
    localize()
    doc.body.append(bezel)
    locale.observe(html, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  }
  function detachIfIdle() {
    if (depth || (!disposed && (entering || film))) return
    bezel.querySelector('#town-computer-rail')?.remove()
    bezel.remove()
    locale.disconnect()
  }
  function show(label: string, level: number, view?: ComputerFlight, image?: HTMLCanvasElement) {
    if (disposed) return
    owner = label.trim()
    depth = level
    shot = view
    attach()
    rings.show(level, shot, image)
    html.dataset.townDepth = String(depth)
    localize()
  }
  function hide() {
    depth = 0
    owner = ''
    shot = undefined
    rings.clear()
    delete html.dataset.townDepth
    detachIfIdle()
  }

  async function enter(screen: DOMRect, view: ComputerFlight | undefined, navigate: (image?: HTMLCanvasElement) => Promise<boolean>): Promise<boolean> {
    if (disposed || entering) return false
    entering = true
    // Prepare the same rail that will surround the live desktop before
    // either the moving photo or the route switch can cover the town.
    attach()
    html.setAttribute('data-town-zoom', '')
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
      const parent = rings.at(depth)
      const desk = rings.preview(view)
      layer.id = 'town-computer-approach'
      layer.setAttribute('aria-hidden', 'true')
      placeFlight(layer, image, desk, parent)
      layer.append(image)
      space.append(layer)
      cancelApproach = skip
      reduced.addEventListener('change', skip)
      doc.addEventListener('visibilitychange', skip)
      const duration = 216
      const zoom = image.animate([{ transform: fromScene(space, screen, desk) }, { transform: 'none' }],
        { duration, easing: 'cubic-bezier(.28,.42,.26,1)', fill: 'both' })
      const moved = zoom.finished.catch(() => {})
      // Submit the transform before tearing down WebGL and mounting Home.
      await firstPaint(win)
      if (disposed || !await navigate(image)) return false
      if (layer.isConnected && !doc.hidden && !reduced.matches) {
        timer = win.setTimeout(skip, 650)
        // Crossfade during the last part of the zoom. A slow save retains
        // the desk until Home is ready, without revealing an empty viewport.
        const fade = image.animate([{ opacity: 1 }, { opacity: 0 }], {
          delay: Math.max(34, duration - 100 - Number(zoom.currentTime)), duration: 100,
          easing: 'ease-in-out', fill: 'forwards',
        })
        await Promise.all([moved, fade.finished.catch(() => {})])
      }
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
      detachIfIdle()
    }
  }
  return {
    show, hide, enter,
    scale: (level: number) => rings.at(level)?.scale ?? 1,
    pullBack(previous: ReturnType<typeof rememberFrame>) {
      film?.finish()
      film = pullBack(space, shot, rings.at(depth)!, rings.at(depth - 1), reduced, () => {
        film = undefined
        detachIfIdle()
      }, previous)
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
