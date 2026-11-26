import { icons } from './scheduled/icons'
import noteIcon from '../../build/brand/odyssey-app-note.svg?inline'
import researchIcon from '../../build/brand/odyssey-app-research.svg?inline'
import presentationIcon from '../../build/brand/odyssey-app-presentation.svg?inline'
import spreadsheetIcon from '../../build/brand/odyssey-app-spreadsheet.svg?inline'
import newWorkspaceIcon from '../../build/brand/odyssey-b-workspace-add-18.svg?inline'
import knowledgeApp from '../../build/brand/odyssey-knowledge-base.svg?inline'
import factoryIcon from './image-factory/assets/factory.svg?inline'
import styles from './home-app-shortcuts.css?raw'
import { navigationApps, isFactoryAppId, type HomeApp, type NavigationShortcut } from '../shared/navigation-shortcuts'
import { factoryCatalogChanged, factoryPlusIcon, getFactoryApp, getFactoryProfile, listFactoryApps } from './app-factory/catalog'
import forwardIcon from './browser/assets/forward.svg?inline'

const appIcons = {
  'app-factory': factoryPlusIcon,
  browser: '/odyssey-home-browser-28.svg',
  knowledge: knowledgeApp,
  'image-factory': factoryIcon,
  plugin: '/odyssey-home-plugin-28.svg',
  scheduled: '/odyssey-home-scheduled-28.svg',
  research: researchIcon,
  note: noteIcon,
  spreadsheet: spreadsheetIcon,
  presentation: presentationIcon,
  'new-chat': icons.chat,
  'new-workspace': newWorkspaceIcon
} as const

const iconMask = (uri: string) => 'url("' + uri.replaceAll('"', '%22') + '")'

export function navigationAppIcon(app: NavigationShortcut | 'app-factory') {
  const icon = isFactoryAppId(app) ? getFactoryApp(app)?.icon ?? appIcons['app-factory'] : appIcons[app]
  return iconMask(icon)
}

const labels = {
  zh: ['浏览器', '知识库', '图像', '插件', '定时任务', '研究看板', '笔记', '表格', '演示'],
  en: ['Browser', 'Knowledge Base', 'Images', 'Plugins', 'Scheduled tasks', 'Research board', 'Notes', 'Spreadsheet', 'Presentation']
}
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
    const tooltip = doc.createElement('span')
    tooltip.className = 'home-app-shortcut-tooltip'
    tooltip.setAttribute('aria-hidden', 'true')
    button.append(tooltip)
    return button
  }
  const viewport = doc.createElement('div')
  viewport.className = 'home-app-viewport'
  viewport.id = 'sherlock-home-app-pages'
  const plus = makeButton('app-factory')
  function pagingButton(direction: 'previous' | 'next') {
    const button = shortcutButton(iconMask(forwardIcon))
    button.dataset.homeAppPage = direction
    button.setAttribute('aria-controls', viewport.id)
    button.onclick = () => goToPage(page + (direction === 'previous' ? -1 : 1))
    return button
  }
  const previous = pagingButton('previous'), nextPage = pagingButton('next')
  nav.append(previous, viewport, nextPage, plus, status)
  let buttons: HTMLButtonElement[] = []
  let pages: HTMLDivElement[] = []
  let page = 0, edgeCapacity = 0, middleCapacity = 0, width = -1, pagesDirty = false
  let profile = getFactoryProfile()
  let host: Element | null = null
  let card: HTMLElement | null = null
  let pending: { controller: AbortController; button: HTMLButtonElement } | undefined
  let stopped = false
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
  function goToPage(index: number, animate = true) {
    selectPage(index)
    const smooth = animate && !win!.matchMedia('(prefers-reduced-motion: reduce)').matches
    const offset = page * viewport.clientWidth
    viewport.scrollTo({left: win!.getComputedStyle(viewport).direction === 'rtl' ? -offset : offset, behavior: smooth ? 'smooth' : 'instant'})
  }
  // Actual input width follows both splitters and the native composer's maximum width.
  function layout(preferred?: HTMLButtonElement, force = false) {
    if (!host || !card || !nav.isConnected) { if (force) pagesDirty = true; return }
    force ||= pagesDirty
    pagesDirty = false
    const composer = host.getBoundingClientRect(), input = card.getBoundingClientRect()
    const nextWidth = input.width || composer.width
    const left = input.width ? input.left - composer.left : 0
    if (nav.style.left !== left + 'px') nav.style.left = left + 'px'
    if (nextWidth && nav.style.width !== nextWidth + 'px') nav.style.width = nextWidth + 'px'
    if (width === nextWidth && !force) return
    width = nextWidth
    const css = win!.getComputedStyle(nav)
    const cell = parseFloat(css.getPropertyValue('--app-cell')) || 48
    const gap = parseFloat(css.getPropertyValue('--app-gap')) || 12
    const padding = (parseFloat(css.paddingLeft) || 0) + (parseFloat(css.paddingRight) || 0)
    const space = width - padding - cell - gap
    const fit = (available: number) => Math.max(1, Math.floor((available + gap) / (cell + gap)))
    // A very narrow split still leaves one full app between the paging controls.
    const inset = Math.min(cell + gap, Math.max(0, (space - cell) / 2))
    nav.style.setProperty('--app-page-inset', inset + 'px')
    const edge = !width || buttons.length <= fit(space) ? buttons.length : fit(space - inset)
    const middle = fit(space - inset * 2)
    const focused = doc.activeElement as HTMLButtonElement
    const focusedApp = buttons.includes(focused) ? focused : undefined
    const first = preferred ?? focusedApp ?? firstApp()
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
      reset(); resize.disconnect(); nav.remove()
      host = next; card = input; width = -1
      if (host && card) { host.append(nav); resize.observe(card); resize.observe(host) }
    }
    const english = doc.documentElement.dataset.odysseyLocale === 'en'
    nav.setAttribute('aria-label', english ? 'Apps' : '应用快捷入口')
    for (const [index, button] of [...buttons, plus, previous, nextPage].entries()) {
      const app = button.dataset.homeApp
      const label = button === previous ? (english ? 'Previous apps' : '上一页应用') :
        button === nextPage ? (english ? 'Next apps' : '下一页应用') :
        isFactoryAppId(app) ? getFactoryApp(app)!.name : app === 'app-factory' ?
        (english ? 'App Factory' : '应用工厂') : labels[english ? 'en' : 'zh'][index]!
      if (button.getAttribute('aria-label') !== label) {
        button.setAttribute('aria-label', label)
        if (app) button.lastElementChild!.textContent = label
      }
    }
    if (host && nav.parentElement !== host) { host.append(nav); width = -1 }
    if (width < 0) layout()
  }
  function updateCatalog() {
    const old = new Map(buttons.map(button => [button.dataset.homeApp, button]))
    const focused = buttons.find(button => button === doc.activeElement)
    const first = focused ?? firstApp()
    const previousProfile = profile
    profile = getFactoryProfile()
    if (previousProfile !== profile) page = 0
    reset()
    buttons = [...navigationApps, ...listFactoryApps().map(app => app.id)].map(app => {
      const button = old.get(app) ?? makeButton(app)
      button.style.setProperty('--home-app-icon', navigationAppIcon(app))
      return button
    })
    sync()
    layout(previousProfile === profile ? first : buttons[0], true)
    if (focused && pages[page]?.contains(focused)) focused.focus({preventScroll: true})
    else if (focused) plus.focus({preventScroll: true})
  }
  nav.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLButtonElement>('button[data-home-app]')
    if (!target || target.closest('[inert]') || pending?.button === target || !host?.isConnected || stopped) return
    event.preventDefault()
    reset()
    const controller = new win.AbortController()
    pending = { controller, button: target }
    target.setAttribute('aria-busy', 'true')
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return open(target.dataset.homeApp as HomeApp, controller.signal)
    }).catch(error => {
      if (!controller.signal.aborted) status.textContent = error instanceof Error ? error.message : String(error)
    }).finally(() => {
      if (pending?.controller === controller) { pending = undefined; target.removeAttribute('aria-busy') }
    })
  })
  const observer = new win.MutationObserver(sync)
  observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-odyssey-page', 'data-workspace-surface'] })
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  win.addEventListener(factoryCatalogChanged, updateCatalog)
  updateCatalog()
  const dispose = () => {
    win.removeEventListener(factoryCatalogChanged, updateCatalog)
    stopped = true
    resize.disconnect()
    observer.disconnect()
    reset()
    nav.remove()
    style.remove()
    mounted.delete(doc)
  }
  mounted.set(doc, dispose)
  return dispose
}
