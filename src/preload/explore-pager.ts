/** Vertical pages shared by Explore tabs. */
export function createExplorePager(element: HTMLElement, kind: 'wallpaper' | 'apps' | 'recent', onNavigate?: () => void) {
  const doc = element.ownerDocument, win = doc.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const viewport = doc.createElement('div'), track = doc.createElement('div'), nav = doc.createElement('nav')
  viewport.className = `odyssey-explore-pager-viewport odyssey-${kind}-viewport`
  track.className = `odyssey-explore-pager-track odyssey-${kind}-track`
  nav.className = `odyssey-explore-pager-pagination odyssey-${kind}-pagination`
  viewport.append(track); element.append(viewport, nav)
  const pages: HTMLElement[] = [], dots: HTMLButtonElement[] = []
  let current = 0, step = 0, visible = false, total = 0, lastWheel = 0, lockedUntil = 0, scrollUntil = 0
  function show(index: number, animate = true) {
    const previous = current
    current = Math.max(0, Math.min(pages.length - 1, index))
    track.style.transitionDuration = animate && !reduced.matches ? '480ms' : '0ms'
    track.style.transform = `translateY(${-current * step}px)`
    element.dataset[kind + 'Page'] = String(current + 1)
    pages.forEach((page, i) => { page.inert = i !== current; page.setAttribute('aria-hidden', String(page.inert)) })
    if (kind === 'recent' && previous !== current && pages[current]) {
      const page = pages[current]!
      page.scrollTop = current > previous ? 0 : page.scrollHeight
    }
    dots.forEach((dot, i) => {
      if (i === current) dot.setAttribute('aria-current', 'page')
      else dot.removeAttribute('aria-current')
    })
  }
  function labels() {
    const en = doc.documentElement.dataset.odysseyLocale === 'en'
    const name = kind === 'recent' ? (en ? 'Recent files' : '最近使用') :
      kind === 'apps' ? (en ? 'Application' : '应用') : (en ? 'Wallpaper' : '主题')
    nav.setAttribute('aria-label', name + (en ? ' pages' : '页切换'))
    dots.forEach((dot, i) => {
      dot.setAttribute('aria-label', name + (en ? ' page ' : '第 ') + (i + 1) + (en ? '' : ' 页')); dot.tabIndex = visible ? 0 : -1
    })
  }
  function layout(cards: readonly HTMLElement[], capacity: number, pageStep: number) {
    step = pageStep
    const count = Math.ceil(cards.length / capacity)
    while (pages.length < count) {
      const index = pages.length, page = doc.createElement('div'), dot = doc.createElement('button')
      page.className = `odyssey-${kind}-page`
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
  const canScroll = (page: HTMLElement, delta: number) => delta > 0
    ? page.scrollTop + page.clientHeight < page.scrollHeight - 1 : page.scrollTop > 1
  const wheel = (event: WheelEvent) => {
    if (!visible || pages.length < 2 || event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    const now = win.performance.now(), page = pages[current]!
    // In a narrow window all rows may not fit. Scroll them first and let the
    // gesture settle at the edge before turning to the next page.
    if (kind === 'recent' && now >= lockedUntil && canScroll(page, event.deltaY)) {
      total = 0
      scrollUntil = now + 150
      return
    }
    event.preventDefault(); event.stopPropagation()
    if (now < scrollUntil) { scrollUntil = now + 150; return }
    if (now < lockedUntil) {
      if (kind === 'recent') lockedUntil = Math.max(lockedUntil, now + 150)
      return
    }
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(100, step) : 1)
    if (now - lastWheel > 180 || Math.sign(delta) !== Math.sign(total)) total = 0
    lastWheel = now; total += delta
    if (Math.abs(total) < 60) return
    const next = Math.min(pages.length - 1, Math.max(0, current + Math.sign(total)))
    total = 0
    if (next !== current) { lockedUntil = now + 550; onNavigate?.(); show(next) }
  }
  let swipe: { x: number; y: number; page: number; up: boolean; down: boolean } | undefined
  const touchStart = (event: TouchEvent) => {
    const touch = event.touches[0], page = pages[current]
    swipe = visible && pages.length > 1 && page && touch && event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY, page: current, up: !canScroll(page, -1), down: !canScroll(page, 1) }
      : undefined
  }
  const touchEnd = (event: TouchEvent) => {
    const start = swipe, touch = event.changedTouches[0]
    swipe = undefined
    if (!visible || !touch || !start || current !== start.page || event.touches.length) return
    const dy = start.y - touch.clientY
    if (Math.abs(dy) < 45 || Math.abs(dy) <= Math.abs(start.x - touch.clientX)) return
    if (dy > 0 ? start.down : start.up) show(current + Math.sign(dy))
  }
  element.addEventListener('wheel', wheel, { passive: false })
  if (kind === 'recent') {
    element.addEventListener('touchstart', touchStart, { passive: true })
    element.addEventListener('touchend', touchEnd, { passive: true })
  }
  return {
    show, labels, layout,
    setVisible(next: boolean) {
      if (visible === next) return
      visible = next; labels()
      if (!visible) { total = 0; lockedUntil = 0; scrollUntil = 0; show(current, false) }
    },
    dispose() {
      element.removeEventListener('wheel', wheel)
      element.removeEventListener('touchstart', touchStart)
      element.removeEventListener('touchend', touchEnd)
      viewport.remove()
      nav.remove()
    }
  }
}
