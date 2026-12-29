import { troyAppId } from '../shared/builtin-workspace-apps'
import { isPanelGame, type HomeApp } from '../shared/navigation-shortcuts'
import { clientViewport } from './client-viewport'
import { homeAppLabel, navigationAppIcon } from './home-apps'
import styles from './game-folder.css?raw'

// Group only the visible games, keeping the first game's slot and the
// original order. The folder never becomes a saved shortcut or launch ID.
export function groupGameApps(apps: readonly HomeApp[]) {
  const items: (HomeApp | 'games')[] = []
  const games: HomeApp[] = []
  for (const app of apps) {
    if (isPanelGame(app) || app === troyAppId) {
      if (!games.length) items.push('games')
      games.push(app)
    } else items.push(app)
  }
  return { items, games }
}

export function createGameFolder(doc: Document, open: (app: HomeApp) => void, surface: 'home' | 'explore') {
  const win = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent = styles
  doc.head.append(style)

  const button = doc.createElement('button')
  button.type = 'button'
  button.dataset.gameFolder = surface
  button.setAttribute('aria-haspopup', 'dialog')
  button.setAttribute('aria-expanded', 'false')
  const icon = doc.createElement('i')
  icon.className = 'odyssey-games-icon'
  icon.setAttribute('aria-hidden', 'true')
  button.append(icon)
  const caption = doc.createElement('span')
  caption.dataset.uiPreserve = ''
  if (surface === 'home') {
    button.dataset.homeApp = 'games'
    icon.classList.add('home-app-shortcut-icon')
  } else {
    button.dataset.exploreApp = 'games'
    button.append(caption)
  }

  const dialog = doc.createElement('dialog')
  dialog.dataset.gameFolderPanel = surface
  const panel = doc.createElement('section')
  const heading = doc.createElement('h2')
  heading.dataset.uiPreserve = ''
  const grid = doc.createElement('div')
  grid.className = 'odyssey-games-grid'
  panel.append(heading, grid)
  dialog.append(panel)
  let games: HomeApp[] = []
  let english: boolean | undefined

  function position() {
    if (!dialog.open) return
    const box = clientViewport(doc).rect(icon)
    const x = box.left + box.width / 2, y = box.top + box.height / 2
    const inset = (center: number, size: number, total: number) =>
      Math.max(12, Math.min(total - size - 12, center - size / 2))
    const left = inset(x, panel.offsetWidth, win.innerWidth)
    const top = inset(y, panel.offsetHeight, win.innerHeight)
    panel.style.left = left + 'px'
    panel.style.top = top + 'px'
    panel.style.transformOrigin = (x - left) + 'px ' + (y - top) + 'px'
  }
  const resize = new win.ResizeObserver(position)
  function close() {
    if (!dialog.open) return
    resize.disconnect()
    button.setAttribute('aria-expanded', 'false')
    dialog.close()
    dialog.remove()
    if (button.isConnected && !button.closest('[inert]')) button.focus({ preventScroll: true })
  }
  button.onclick = event => {
    event.stopPropagation()
    if (dialog.open || !games.length || button.closest('[inert]') || button.hasAttribute('aria-busy')) return
    button.setAttribute('aria-expanded', 'true')
    doc.body.append(dialog)
    dialog.showModal()
    position()
    resize.observe(dialog)
    resize.observe(panel)
    grid.querySelector('button')?.focus({ preventScroll: true })
  }
  dialog.onclick = event => { if (event.target === dialog) close() }
  dialog.oncancel = event => { event.preventDefault(); close() }
  dialog.onkeydown = event => {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const index = Array.from(grid.children).indexOf(event.target as Element)
    if (index < 0) return
    const forward = win.getComputedStyle(grid).direction === 'rtl' ? -1 : 1
    const steps: Record<string, number> = { ArrowLeft: -forward, ArrowRight: forward, ArrowUp: -2, ArrowDown: 2 }
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? games.length - 1 :
      steps[event.key] === undefined ? undefined : index + steps[event.key]!
    if (next === undefined) return
    event.preventDefault()
    const target = grid.children[Math.min(games.length - 1, Math.max(0, next))] as HTMLButtonElement
    target.focus({ preventScroll: true })
  }

  function update(available: readonly HomeApp[], en: boolean) {
    const same = games.length === available.length && games.every((app, i) => app === available[i])
    if (same && en === english) return
    if (!same) close()
    english = en
    games = [...available]
    const label = en ? 'Games' : '游戏'
    dialog.lang = en ? 'en' : 'zh-CN'
    button.setAttribute('aria-label', label)
    dialog.setAttribute('aria-label', label)
    caption.textContent = heading.textContent = label
    if (surface === 'explore') button.title = label
    const focused = (doc.activeElement as HTMLElement | null)?.dataset.gameApp
    icon.replaceChildren()
    grid.replaceChildren()
    for (const app of games) {
      const glyph = doc.createElement('b')
      glyph.style.maskImage = navigationAppIcon(app)
      glyph.setAttribute('aria-hidden', 'true')
      icon.append(glyph)
      const tile = doc.createElement('button')
      tile.type = 'button'
      tile.dataset.gameApp = app
      const artwork = doc.createElement('div')
      artwork.append(glyph.cloneNode())
      const name = doc.createElement('span')
      name.dataset.uiPreserve = ''
      name.textContent = en && app === troyAppId ? 'Defend Troy' : homeAppLabel(app, en)
      tile.append(artwork, name)
      tile.onclick = () => {
        if (!dialog.open || !tile.isConnected) return
        close()
        open(app)
      }
      grid.append(tile)
      if (dialog.open && focused === app) tile.focus({ preventScroll: true })
    }
  }
  return {
    button, update, close,
    get active() { return dialog.open },
    dispose() { close(); style.remove(); button.remove() }
  }
}
