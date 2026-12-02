import { researchOpeningCards } from './workspace-opening-markup'
type Nodes = { files?: readonly unknown[]; artifacts?: readonly unknown[] }
type StorageReader = { getItem(key: string): string | null; hasNodes?(key: string): boolean | null }

export function savedBoardHasNodes(id: string, cached: Nodes | undefined, shared: boolean, win: Window) {
  if (cached) return !!(cached.files?.length || cached.artifacts?.length)
  if (shared) return false
  // Older private boards may predate the engagement flag. Inspect only the array prefix,
  // without hydrating the registry, parsing heavy reports or treating a cleared board as populated.
  try {
    const storage = (win as Window & { dshDesktop?: { researchCanvasStorage?: StorageReader } })
      .dshDesktop?.researchCanvasStorage
    return ['artifacts', 'files'].some((kind) => {
      const key = 'sherlock.research.canvas.' + kind + '.v1:' + id
      if (storage?.hasNodes) {
        const present = storage.hasNodes(key)
        if (present !== null) return present
      }
      const raw = storage?.hasNodes ? undefined : storage?.getItem(key)
      return /^\s*\[\s*\{/.test(raw ?? win.localStorage.getItem(key) ?? '')
    })
  } catch {
    return false
  }
}

export function boardOpeningPreview(doc: Document) {
  const win = doc.defaultView!
  let clear: (() => void) | undefined
  let selection: ((id: string | undefined) => void) | undefined
  return {
    cancel: () => clear?.(),
    selectionChanged: (id: string | undefined) => selection?.(id),
    begin(id: string, previous?: string, boardStyle?: string | null) {
      clear?.()
      const center = doc.querySelector<HTMLElement>('.pI_x6G_centerCol')
      if (!center || doc.hidden || typeof win.requestAnimationFrame !== 'function') return
      const bounds = center.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return
      const cover = doc.createElement('div')
      cover.className = 'srb-opening-preview'
      cover.dataset.sessionOpeningMode = 'research'
      cover.dataset.researchOpeningSession = id
      cover.setAttribute('role', 'status')
      cover.setAttribute(
        'aria-label',
        doc.documentElement.dataset.odysseyLocale === 'en' ? 'Opening board' : '正在打开看板'
      )
      const place = (bounds: DOMRectReadOnly) => Object.assign(cover.style, {
        left: bounds.left + 'px',
        top: bounds.top + 'px',
        width: bounds.width + 'px',
        height: bounds.height + 'px'
      })
      place(bounds)
      // Until the native grid is hydrated its active tab, manual spans and
      // available width are unknown. Paint the fixed shell first. The first
      // card positions then come directly from the target board's own grid.
      const heading = doc.createElement('div')
      heading.className = 'srb-opening-heading'
      heading.setAttribute('aria-hidden', 'true')
      heading.innerHTML = '<i class="ew-skeleton-block"></i><i class="ew-skeleton-block"></i>'
      const canvas = doc.createElement('div')
      canvas.className = 'srb-opening-canvas'
      canvas.dataset.workbenchStyle = boardStyle || (doc.body.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light')
      canvas.setAttribute('aria-hidden', 'true')
      canvas.innerHTML = researchOpeningCards
      cover.append(heading, canvas)
      doc.body.append(cover)
      const followCenter = typeof win.ResizeObserver === 'function'
        ? new win.ResizeObserver(() => place(center.getBoundingClientRect())) : undefined
      followCenter?.observe(center)
      let frame = 0,
        timer = 0,
        observer: MutationObserver | undefined,
        resume: (() => void) | undefined
      const stop = () => {
        followCenter?.disconnect()
        cover.remove()
        win.cancelAnimationFrame(frame)
        win.clearTimeout(timer)
        observer?.disconnect()
        resume?.()
        resume = undefined
        if (clear === stop) {
          clear = undefined
          selection = undefined
        }
      }
      clear = stop
      let reached = false
      selection = (selected) => {
        if (selected === id) reached = true
        else if (reached || selected !== previous) stop()
      }
      // A second animation frame lets the opening state paint before workspace hydration and React rendering.
      const painted = new Promise<void>((done) => {
        resume = done
        const finish = () => {
          win.cancelAnimationFrame(frame)
          win.clearTimeout(timer)
          done()
          resume = undefined
        }
        frame = win.requestAnimationFrame(() => {
          frame = win.requestAnimationFrame(finish)
        })
        timer = win.setTimeout(finish, 100)
      })
      return {
        painted,
        stop,
        opened() {
          if (clear !== stop) return
          const check = () => {
            if (
              !center.isConnected ||
              Array.from(center.querySelectorAll<HTMLElement>('[data-research-preview-session]')).some(
                (root) => root.dataset.researchPreviewSession === id
              )
            )
              stop()
          }
          observer = new win.MutationObserver(check)
          observer.observe(center, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-research-preview-session']
          })
          timer = win.setTimeout(stop, 900)
          check()
        }
      }
    }
  }
}
