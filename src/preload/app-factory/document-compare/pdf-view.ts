import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist/types/src/display/api'
import type { ChangeKind, PdfBounds, PdfSource } from './compare'

export type PdfMark = { id: number; kind: ChangeKind; bounds: PdfBounds }
type Sheet = { element: HTMLElement; number: number; paper: HTMLElement }
type Draw = { render?: RenderTask }

export function createPdfPane(
  source: PdfSource, name: string, marks: ReadonlyMap<number, PdfMark[]>, onSelect: (id: number) => void,
  onScroll: () => void
) {
  const element = document.createElement('section')
  element.className = 'pdf-pane'
  element.setAttribute('aria-label', `${name} PDF 原页`)
  const toolbar = document.createElement('div')
  toolbar.className = 'pdf-page-toolbar'
  const position = document.createElement('output')
  position.setAttribute('aria-label', `${name}页码`)
  const status = document.createElement('span')
  status.className = 'pdf-page-status'
  status.textContent = '无可比较文本'
  status.hidden = true
  toolbar.append(position, status)
  const scroller = document.createElement('div')
  scroller.className = 'document-scroll pdf-scroll'
  scroller.tabIndex = 0
  scroller.setAttribute('aria-label', `连续浏览${name} PDF`)
  element.append(toolbar, scroller)

  const targets = new Map<number, HTMLButtonElement>()
  const sheets = source.pageSizes.map(({ width, height }, index): Sheet => {
    const number = index + 1
    const sheet = document.createElement('section')
    sheet.className = 'pdf-sheet'
    sheet.style.setProperty('--pdf-aspect', String(width / height))
    sheet.setAttribute('aria-label', `${name}第 ${number} 页`)
    const paper = document.createElement('div')
    paper.className = 'pdf-paper'
    sheet.append(paper)
    const pageMarks = marks.get(number)
    if (pageMarks?.length) {
      const overlay = document.createElement('div')
      overlay.className = 'pdf-marks'
      for (const mark of pageMarks) {
        const [left, top, right, bottom] = mark.bounds
        const target = document.createElement('button')
        target.type = 'button'
        target.dataset.change = String(mark.id)
        target.dataset.kind = mark.kind
        target.style.left = 100 * left + '%'
        target.style.top = 100 * top + '%'
        target.style.width = 100 * (right - left) + '%'
        target.style.height = 100 * (bottom - top) + '%'
        target.setAttribute('aria-label', `${name}第 ${mark.id} 处差异`)
        target.setAttribute('aria-pressed', 'false')
        target.onclick = () => onSelect(mark.id)
        overlay.append(target)
        targets.set(mark.id, target)
      }
      sheet.append(overlay)
    }
    return { element: sheet, number, paper }
  })
  scroller.append(...sheets.map(sheet => sheet.element))

  let active: HTMLButtonElement | undefined
  let currentPage = 0
  let task: PDFDocumentLoadingTask | undefined
  let loading: Promise<PDFDocumentLoadingTask> | undefined
  let disposed = false
  let scrollFrame = 0
  let drawWidth = 0
  const visible = new Set<Sheet>()
  const draws = new Map<Sheet, Draw>()
  let inFlight = 0

  function reportPage() {
    const y = scroller.scrollTop + scroller.clientHeight / 2
    const next = scroller.scrollTop <= 1 ? 1 :
      sheets.find(sheet => sheet.element.offsetTop + sheet.element.offsetHeight > y)?.number ?? source.pages
    if (currentPage === next) return
    currentPage = next
    position.textContent = `${currentPage} / ${source.pages}`
    status.hidden = !source.textlessPages.includes(currentPage)
  }

  function schedulePageReport() {
    if (scrollFrame) return
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0
      reportPage()
      onScroll()
    })
  }

  function scrollPosition() {
    const top = scroller.scrollTop
    const sheet = sheets.find(page => page.element.offsetTop + page.element.offsetHeight > top) ?? sheets.at(-1)
    if (!sheet?.element.offsetHeight) return 0
    return sheet.number - 1 + Math.max(0, (top - sheet.element.offsetTop) / sheet.element.offsetHeight)
  }

  function scrollToPosition(position: number) {
    const page = Math.max(0, Math.min(sheets.length - 1, Math.floor(position)))
    const sheet = sheets[page]?.element
    if (sheet) scroller.scrollTop = sheet.offsetTop + Math.max(0, Math.min(1, position - page)) * sheet.offsetHeight
    reportPage()
  }

  function scrollToTarget(target: HTMLElement, pageOnly = false, changePage = false) {
    const bounds = target.getBoundingClientRect()
    const area = scroller.getBoundingClientRect()
    if (changePage || bounds.top < area.top || bounds.top >= area.bottom || (!pageOnly && bounds.bottom > area.bottom))
      scroller.scrollTop += bounds.top - area.top - (pageOnly ? 0 : area.height / 3)
    if (!pageOnly && (bounds.left < area.left || bounds.right > area.right))
      scroller.scrollLeft += bounds.left - area.left - 12
  }

  function load() {
    return loading ??= import('./pdf-text').then(({ openPdf }) => {
      if (disposed) throw Error('PDF 已关闭。')
      return task = openPdf(source.data.slice())
    })
  }

  async function draw(sheet: Sheet, job: Draw) {
    try {
      const document = await (await load()).promise
      const page = await document.getPage(sheet.number)
      if (draws.get(sheet) !== job) return
      const natural = page.getViewport({ scale: 1 })
      const scale = Math.min(2, 1800 / Math.max(natural.width, natural.height),
        Math.max(.1, sheet.element.clientWidth * window.devicePixelRatio / natural.width))
      const viewport = page.getViewport({ scale })
      const canvas = window.document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) throw Error('无法创建 PDF 画布。')
      job.render = page.render({ canvasContext: context, viewport })
      try { await job.render.promise }
      finally { page.cleanup() }
      if (draws.get(sheet) === job) sheet.paper.replaceChildren(canvas)
    } catch {
      if (draws.get(sheet) !== job) return
      const message = window.document.createElement('p')
      message.className = 'pdf-message'
      message.textContent = '无法显示这一页。可切回对齐文本查看差异。'
      sheet.paper.replaceChildren(message)
    }
  }

  function pump() {
    for (const sheet of visible) {
      if (disposed || inFlight >= 2) return
      if (draws.has(sheet)) continue
      const job: Draw = {}
      draws.set(sheet, job)
      inFlight++
      void draw(sheet, job).finally(() => { inFlight--; pump() })
    }
  }
  const byElement = new Map(sheets.map(sheet => [sheet.element as Element, sheet]))
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const sheet = byElement.get(entry.target)!
      if (entry.isIntersecting) visible.add(sheet)
      else {
        visible.delete(sheet)
        draws.get(sheet)?.render?.cancel()
        draws.delete(sheet)
        sheet.paper.replaceChildren()
      }
    }
    pump()
  }, { root: scroller, rootMargin: '280px 0px' })
  for (const sheet of sheets) observer.observe(sheet.element)
  scroller.addEventListener('scroll', schedulePageReport, { passive: true })
  const resize = new ResizeObserver(() => {
    const width = sheets[0]?.element.clientWidth ?? 0
    if (width && width !== drawWidth) {
      drawWidth = width
      for (const sheet of visible) {
        draws.get(sheet)?.render?.cancel()
        draws.delete(sheet)
      }
      pump()
    }
    schedulePageReport()
  })
  resize.observe(scroller)
  if (sheets[0]) resize.observe(sheets[0].element)

  return {
    element,
    scrollPosition,
    scrollToPosition,
    scrollTop: () => scroller.scrollTop,
    move(pageNumber: number, selection: number | undefined, reveal: boolean) {
      active?.setAttribute('aria-pressed', 'false')
      active = selection === undefined ? undefined : targets.get(selection)
      active?.setAttribute('aria-pressed', 'true')
      const page = sheets[pageNumber - 1]?.element
      if (reveal && (active || page)) scrollToTarget((active ?? page)!, !active, pageNumber !== currentPage)
      reportPage()
    },
    dispose() {
      disposed = true
      observer.disconnect()
      resize.disconnect()
      scroller.removeEventListener('scroll', schedulePageReport)
      window.cancelAnimationFrame(scrollFrame)
      for (const job of draws.values()) job.render?.cancel()
      draws.clear()
      visible.clear()
      void task?.destroy().catch(() => {})
    }
  }
}
