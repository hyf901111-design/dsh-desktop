import styles from './town-computer-chrome.css?raw'

// Keep the real client, its body portals and native views in viewport coordinates.
// Only the compositor's transition images move between the desk and the window.
export function townComputerChrome(doc: Document, leave: () => void) {
  const win = doc.defaultView!
  const html = doc.documentElement
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const style = doc.createElement('style')
  style.textContent = styles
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
  bezel.append(exit)
  let disposed = false, entering = false, frame = 0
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

  // The center of the drag strip can be occupied by workspace tabs. Fit the
  // button into a gap in the live toolbar without moving any of its controls.
  function position() {
    frame = 0
    if (!depth || disposed) return
    const middle = win.innerWidth / 2
    const blocks: { left: number; right: number }[] = []
    for (const node of doc.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [role=button], [role=tab], [role=slider], [role=separator], [contenteditable=true], iframe',
    )) {
      if (node === exit) continue
      const rect = node.getBoundingClientRect()
      if (rect.top >= 42 || rect.bottom <= 9 || !rect.width || !rect.height || !node.checkVisibility({ visibilityProperty: true })) continue
      blocks.push({ left: Math.min(rect.left - 5, win.innerWidth - 46), right: rect.right + 5 })
    }
    blocks.sort((a, b) => a.left - b.left)
    let edge = 80, best = Infinity, center = middle, width = 32
    const preferred = html.dataset.odysseyLocale === 'en' ? 272 : 222
    for (const block of [...blocks, { left: win.innerWidth - 46, right: win.innerWidth }]) {
      const size = Math.min(preferred, block.left - edge)
      if (size >= 32) {
        const x = Math.max(edge + size / 2, Math.min(middle, block.left - size / 2))
        const score = Math.abs(x - middle) + (preferred - size) * 0.65
        if (score < best) {
          best = score
          width = size
          center = x
        }
      }
      edge = Math.max(edge, block.right)
    }
    exit.style.left = center + 'px'
    exit.style.maxWidth = width + 'px'
    exit.toggleAttribute('data-compact', width < preferred * 0.72)
    exit.toggleAttribute('data-icon', width < (html.dataset.odysseyLocale === 'en' ? 152 : 114))
  }
  function schedule() {
    if (depth && !frame) frame = win.requestAnimationFrame(position)
  }
  const locale = new win.MutationObserver(() => { localize(); schedule() })
  const headers = new win.MutationObserver(records => {
    if (records.some(({ target }) => target instanceof win.Element &&
      target.closest('header, .workspace-app-topbar, .t8lSSG_tabBar, [data-srb-session-header]'))) schedule()
  })
  const resize = new win.ResizeObserver(schedule)

  function show(label: string, level: number) {
    if (disposed) return
    owner = label.trim()
    depth = level
    html.dataset.townDepth = String(depth)
    localize()
    if (!bezel.isConnected) {
      doc.body.append(bezel)
      locale.observe(html, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
      headers.observe(doc.body, { subtree: true, childList: true })
      resize.observe(html)
      const center = doc.querySelector('.pI_x6G_centerCol')
      if (center) resize.observe(center)
      doc.addEventListener('sherlock:workspace-surface-change', schedule)
      doc.addEventListener('sherlock:history-session-selected', schedule)
      win.addEventListener('resize', schedule)
    }
    schedule()
  }
  function hide() {
    depth = 0
    owner = ''
    delete html.dataset.townDepth
    bezel.remove()
    locale.disconnect()
    headers.disconnect()
    resize.disconnect()
    doc.removeEventListener('sherlock:workspace-surface-change', schedule)
    doc.removeEventListener('sherlock:history-session-selected', schedule)
    win.removeEventListener('resize', schedule)
    win.cancelAnimationFrame(frame)
    frame = 0
  }

  const skip = () => transition?.skipTransition()
  async function enter(screen: DOMRect, navigate: () => Promise<boolean>): Promise<boolean> {
    if (disposed || entering) return false
    entering = true
    let navigation: Promise<boolean> | undefined
    const commit = () => navigation ??= Promise.resolve().then(() => !disposed && navigate())
    let timer = 0
    try {
      const { left, top, width, height } = screen
      const vw = win.innerWidth, vh = win.innerHeight
      if (doc.hidden || reduced.matches || !doc.startViewTransition ||
          ![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || !vw || !vh)
        return await commit()
      html.style.setProperty('--town-screen-from', `translate(${left}px, ${top}px) scale(${width / vw}, ${height / vh})`)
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
      entering = false
    }
  }
  return {
    show, hide, enter,
    dispose() {
      disposed = true
      skip()
      hide()
      style.remove()
    },
  }
}
