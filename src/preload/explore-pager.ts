/** Vertical pages shared by the Explore wallpaper picker and app launcher. */
export function createExplorePager(element: HTMLElement, kind: 'wallpaper' | 'apps', onNavigate?: () => void) {
  const doc = element.ownerDocument, win = doc.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const viewport = doc.createElement('div'), track = doc.createElement('div'), nav = doc.createElement('nav')
  viewport.className = `odyssey-explore-pager-viewport odyssey-${kind}-viewport`
  track.className = `odyssey-explore-pager-track odyssey-${kind}-track`
  nav.className = `odyssey-explore-pager-pagination odyssey-${kind}-pagination`
  viewport.append(track); element.append(viewport, nav)
  const pages: HTMLElement[] = [], dots: HTMLButtonElement[] = []
  let current = 0, step = 0, visible = false, total = 0, lastWheel = 0, lockedUntil = 0
  function show(index: number, animate = true) {
    current = Math.max(0, Math.min(pages.length - 1, index))
    track.style.transitionDuration = animate && !reduced.matches ? '480ms' : '0ms'
    track.style.transform = `translateY(${-current * step}px)`
    element.dataset[kind + 'Page'] = String(current + 1)
    pages.forEach((page, i) => { page.inert = i !== current; page.setAttribute('aria-hidden', String(page.inert)) })
    dots.forEach((dot, i) => {
      if (i === current) dot.setAttribute('aria-current', 'page')
      else dot.removeAttribute('aria-current')
    })
  }
  function labels() {
    const en = doc.documentElement.dataset.odysseyLocale === 'en'
    nav.setAttribute('aria-label', kind === 'apps' ? (en ? 'Application pages' : '应用页切换') : (en ? 'Wallpaper pages' : '主题页切换'))
    dots.forEach((dot, i) => {
      const name = kind === 'apps' ? (en ? 'Application page ' : '应用第 ') : (en ? 'Wallpaper page ' : '主题第 ')
      dot.setAttribute('aria-label', name + (i + 1) + (en ? '' : ' 页')); dot.tabIndex = visible ? 0 : -1
    })
  }
  function layout(cards: readonly HTMLButtonElement[], capacity: number, pageStep: number) {
    step = pageStep
    const count = Math.ceil(cards.length / capacity)
    while (pages.length < count) {
      const index = pages.length, page = doc.createElement('div'), dot = doc.createElement('button')
      page.className = kind === 'wallpaper' ? 'odyssey-wallpaper-page' : 'odyssey-apps-page'
      dot.type = 'button'; dot.dataset[kind + 'PageAnchor'] = String(index + 1)
      dot.onclick = () => { onNavigate?.(); show(index) }
      track.append(page); pages.push(page); nav.append(dot); dots.push(dot)
    }
    while (pages.length > count) { pages.pop()!.remove(); dots.pop()!.remove() }
    cards.forEach((card, i) => {
      const page = pages[Math.floor(i / capacity)]!, next = page.children[i % capacity] ?? null
      if (next !== card) page.insertBefore(card, next)
    })
    pages.forEach((page, i) => {
      const used = Math.min(capacity, cards.length - i * capacity)
      while (page.children.length > used) page.lastElementChild!.remove()
    })
    nav.hidden = count < 2
    show(current, false); labels()
  }
  const wheel = (event: WheelEvent) => {
    if (!visible || pages.length < 2 || event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    event.preventDefault(); event.stopPropagation()
    const now = win.performance.now()
    if (now < lockedUntil) return
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(100, step) : 1)
    if (now - lastWheel > 180 || Math.sign(delta) !== Math.sign(total)) total = 0
    lastWheel = now; total += delta
    if (Math.abs(total) < 60) return
    const next = Math.min(pages.length - 1, Math.max(0, current + Math.sign(total)))
    total = 0
    if (next !== current) { lockedUntil = now + 550; onNavigate?.(); show(next) }
  }
  element.addEventListener('wheel', wheel, { passive: false })
  return {
    show, labels, layout,
    setVisible(next: boolean) {
      if (visible === next) return
      visible = next; labels()
      if (!visible) { total = 0; lockedUntil = 0; show(current, false) }
    },
    dispose() { element.removeEventListener('wheel', wheel) }
  }
}
