import styles from './home-app-shortcuts.css?raw'
import { clientViewport } from './client-viewport'
import forwardIcon from './browser/assets/forward.svg?inline'
import type { HomeApp } from '../shared/navigation-shortcuts'
import { factoryCatalogChanged, getFactoryProfile } from './app-factory/catalog'
import { createGameFolder, groupGameApps } from './game-folder'
import { homeAppLabel, iconMask, listHomeApps, navigationAppIcon } from './home-apps'

export { navigationAppIcon } from './home-apps'

const mounted = new WeakMap<Document, () => void>()

/** A projection of existing app navigation; the composer and its draft stay native. */
export function mountHomeAppShortcuts(doc: Document, open: (app: HomeApp, signal: AbortSignal) => Promise<void> | void): () => void {
  const existing = mounted.get(doc)
  if (existing) return existing
  const win = doc.defaultView
  if (!win) return () => {}
  const style = doc.createElement('style')
  style.id = 'sherlock-home-app-shortcuts-style'
  style.textContent = styles
  doc.head.append(style)
  const nav = doc.createElement('nav')
  nav.dataset.homeAppShortcuts = ''
  const status = doc.createElement('p')
  status.className = 'home-app-shortcuts-status'
  status.setAttribute('role', 'status')
  function shortcutButton(mask: string) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.style.setProperty('--home-app-icon', mask)
    const icon = doc.createElement('span')
    icon.className = 'home-app-shortcut-icon'
    icon.setAttribute('aria-hidden', 'true')
    button.append(icon)
    return button
  }
  function makeButton(app: HomeApp) {
    const button = shortcutButton(navigationAppIcon(app))
    button.dataset.homeApp = app
    return button
  }
  const viewport = doc.createElement('div')
  viewport.className = 'home-app-viewport'
  viewport.id = 'sherlock-home-app-pages'
  const manage = makeButton('manage-apps'), plus = makeButton('app-factory')
  const folder = createGameFolder(doc, app => launch(folder.button, app), 'home')
  let games: HomeApp[] = []
  function pagingButton(direction: 'previous' | 'next') {
    const button = shortcutButton(iconMask(forwardIcon))
    button.dataset.homeAppPage = direction
    button.setAttribute('aria-controls', viewport.id)
    button.onclick = () => goToPage(page + (direction === 'previous' ? -1 : 1))
    return button
  }
  const previous = pagingButton('previous'), nextPage = pagingButton('next')
  nav.append(previous, viewport, nextPage, manage, plus, status)
  let buttons: HTMLButtonElement[] = []
  let pages: HTMLDivElement[] = []
  let page = 0, edgeCapacity = 0, middleCapacity = 0, width = -1, pagesDirty = false
  let profile = getFactoryProfile()
  let host: Element | null = null
  let card: HTMLElement | null = null
  let pending: { controller: AbortController; button: HTMLButtonElement } | undefined
  let stopped = false, initialLayoutFrame = 0
  const reset = () => {
    pending?.controller.abort()
    pending?.button.removeAttribute('aria-busy')
    pending = undefined
    status.textContent = ''
  }
  const firstApp = () => pages[page]?.firstElementChild as HTMLButtonElement | undefined
  function selectPage(index: number) {
    page = Math.max(0, Math.min(index, pages.length - 1))
    const focused = doc.activeElement
    pages.forEach((group, i) => { group.inert = i !== page })
    previous.disabled = previous.hidden = page === 0
    nextPage.disabled = nextPage.hidden = page >= pages.length - 1
    if ((focused === previous && previous.disabled) || (focused === nextPage && nextPage.disabled) ||
        (focused?.closest('.home-app-page') && !pages[page]?.contains(focused))) {
      firstApp()?.focus({preventScroll: true})
    }
  }
  // Chromium can deliver an older scrollend after the next click but
  // before its first animation frame. Never make that old page interactive
  // again. A real swipe or wheel gesture takes over immediately.
  let requestedOffset: number | undefined
  const releaseScroll = () => { requestedOffset = undefined }
  const atOffset = (offset: number) => Math.abs(Math.abs(viewport.scrollLeft) - offset) < 1
  for (const event of ['pointerdown','wheel','touchstart'])
    viewport.addEventListener(event, releaseScroll, { passive: true })
  viewport.addEventListener('scroll', () => {
    if (requestedOffset !== undefined && atOffset(requestedOffset)) releaseScroll()
  })
  function goToPage(index: number, animate = true) {
    selectPage(index)
    const smooth = animate && !win!.matchMedia('(prefers-reduced-motion: reduce)').matches
    const offset = page * viewport.clientWidth
    requestedOffset = smooth && !atOffset(offset) ? offset : undefined
    viewport.scrollTo({left: win!.getComputedStyle(viewport).direction === 'rtl' ? -offset : offset, behavior: smooth ? 'smooth' : 'instant'})
  }
  // Actual input width follows both splitters and the native composer's maximum width.
  function layout(preferred?: HTMLButtonElement, force = false) {
    if (!host || !card || !nav.isConnected || initialLayoutFrame) { if (force) pagesDirty = true; return }
    force ||= pagesDirty
    pagesDirty = false
    const view = clientViewport(doc)
    const composer = view.rect(host), input = view.rect(card)
    const nextWidth = input.width || composer.width
    const left = input.width ? input.left - composer.left : 0
    if (nav.style.left !== left + 'px') nav.style.left = left + 'px'
    if (nextWidth && nav.style.width !== nextWidth + 'px') nav.style.width = nextWidth + 'px'
    if (width === nextWidth && !force) return
    width = nextWidth
    nav.toggleAttribute('data-compact', width < 360)
    const css = win!.getComputedStyle(nav)
    const cell = parseFloat(css.getPropertyValue('--app-cell')) || 48
    const gap = parseFloat(css.getPropertyValue('--app-gap')) || 12
    const space = viewport.clientWidth
    const fit = (available: number) => Math.max(1, Math.floor((available + gap) / (cell + gap)))
    // A very narrow split still leaves one full app between the paging controls.
    const inset = Math.min(cell + gap, Math.max(0, (space - cell) / 2))
    nav.style.setProperty('--app-page-inset', inset + 'px')
    const edge = !width || buttons.length <= fit(space) ? buttons.length : fit(space - inset)
    const middle = fit(space - inset * 2)
    const focused = doc.activeElement as HTMLButtonElement
    const focusedApp = buttons.includes(focused) ? focused : undefined
    const first = preferred ?? (folder.active ? folder.button : focusedApp) ?? firstApp()
    if (edge !== edgeCapacity || middle !== middleCapacity || force) {
      const groups: HTMLDivElement[] = []
      edgeCapacity = edge
      middleCapacity = middle
      for (let i = 0; i < buttons.length;) {
        const count = i === 0 || buttons.length - i <= edge ? edge : middle
        const group = doc.createElement('div')
        group.className = 'home-app-page'
        group.append(...buttons.slice(i, i + count))
        groups.push(group)
        i += count
      }
      viewport.replaceChildren(...groups)
      pages = groups
    }
    const target = pages.findIndex(group => first && group.contains(first))
    goToPage(target < 0 ? page : target, false)
    if (focusedApp && pages[page]?.contains(focusedApp)) focusedApp.focus({preventScroll: true})
  }
  const resize = new win.ResizeObserver(() => layout())
  viewport.addEventListener('scrollend', () => {
    if (requestedOffset !== undefined && !atOffset(requestedOffset)) return
    releaseScroll()
    if (viewport.clientWidth) selectPage(Math.round(Math.abs(viewport.scrollLeft) / viewport.clientWidth))
  })
  nav.addEventListener('keydown', event => {
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
    event.preventDefault()
    const forward = win!.getComputedStyle(viewport).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    const dest = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
      Math.max(0, Math.min(buttons.length - 1, index + (event.key === forward ? 1 : -1)))
    const destPage = pages.findIndex(group => group.contains(buttons[dest]!))
    if (page !== destPage) goToPage(destPage)
    buttons[dest]?.focus({preventScroll: true})
  })
  const sync = () => {
    const next = doc.body.dataset.workspaceSurface ? null : [...doc.querySelectorAll('.pI_x6G_centerCol .wSkVaW_root[data-odyssey-page="home"] .wSkVaW_composerHero')]
      .find(el => !el.closest('[data-odyssey-subagent-panel], .sRp_composer') && el.querySelector('.uV2eYG_card')) ?? null
    const input = next?.querySelector<HTMLElement>('.uV2eYG_card') ?? null
    const moved = next !== host || input !== card
    if (moved) {
      folder.close(); reset(); resize.disconnect(); nav.remove()
      win.cancelAnimationFrame(initialLayoutFrame)
      initialLayoutFrame = 0
      host = next; card = input; width = -1
      if (host && card) {
        nav.hidden = true
        host.append(nav); resize.observe(card); resize.observe(host)
        initialLayoutFrame = win.requestAnimationFrame(() => {
          initialLayoutFrame = win.requestAnimationFrame(() => {
            initialLayoutFrame = 0
            nav.hidden = false
            layout()
          })
        })
      }
    }
    const english = doc.documentElement.dataset.odysseyLocale === 'en'
    folder.update(games, english)
    nav.setAttribute('aria-label', english ? 'Apps' : '应用快捷入口')
    for (const button of [...buttons, manage, plus, previous, nextPage]) {
      if (button === folder.button) continue
      const label = button === previous ? (english ? 'Previous apps' : '上一页应用') :
        button === nextPage ? (english ? 'Next apps' : '下一页应用') :
        homeAppLabel(button.dataset.homeApp as HomeApp, english)
      if (button.getAttribute('aria-label') !== label) {
        button.setAttribute('aria-label', label)
      }
    }
    if (host && nav.parentElement !== host) { host.append(nav); width = -1 }
  }
  function updateCatalog() {
    const old = new Map(buttons.map(button => [button.dataset.homeApp, button]))
    const focused = buttons.find(button => button === doc.activeElement)
    const first = focused ?? firstApp()
    const previousProfile = profile
    profile = getFactoryProfile()
    if (previousProfile !== profile) { folder.close(); page = 0 }
    reset()
    const grouped = groupGameApps(listHomeApps())
    games = grouped.games
    buttons = grouped.items.map(app => {
      if (app === 'games') return folder.button
      const button = old.get(app) ?? makeButton(app)
      button.style.setProperty('--home-app-icon', navigationAppIcon(app))
      return button
    })
    sync()
    layout(previousProfile === profile ? (folder.active ? folder.button : first) : buttons[0], true)
    if (focused && pages[page]?.contains(focused)) focused.focus({preventScroll: true})
    else if (focused) plus.focus({preventScroll: true})
  }
  function launch(target: HTMLButtonElement, app: HomeApp) {
    if (target.closest('[inert]') || pending?.button === target || !host?.isConnected || stopped) return
    reset()
    const controller = new win!.AbortController()
    pending = { controller, button: target }
    target.setAttribute('aria-busy', 'true')
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return open(app, controller.signal)
    }).catch(error => {
      if (!controller.signal.aborted) status.textContent = error instanceof Error ? error.message : String(error)
    }).finally(() => {
      if (pending?.controller === controller) { pending = undefined; target.removeAttribute('aria-busy') }
    })
  }
  nav.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button[data-home-app]')
    if (!target || target === folder.button) return
    event.preventDefault()
    launch(target, target.dataset.homeApp as HomeApp)
  })
  const observer = new win.MutationObserver(sync)
  observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-odyssey-page', 'data-workspace-surface'] })
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  win.addEventListener(factoryCatalogChanged, updateCatalog)
  updateCatalog()
  const dispose = () => {
    win.removeEventListener(factoryCatalogChanged, updateCatalog)
    stopped = true
    win.cancelAnimationFrame(initialLayoutFrame)
    resize.disconnect()
    observer.disconnect()
    reset()
    folder.dispose()
    nav.remove()
    style.remove()
    mounted.delete(doc)
  }
  mounted.set(doc, dispose)
  return dispose
}
