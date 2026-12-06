import type { PDFDocumentLoadingTask, PDFPageProxy, RenderTask } from 'pdfjs-dist/types/src/display/api'
import type { ChangeKind, PdfBounds, PdfSource } from './compare'
import { icon } from './icons'

export type PdfMark = { id: number; kind: ChangeKind; bounds: PdfBounds }

export function createPdfPane(
  source: PdfSource, name: string, marks: ReadonlyMap<number, PdfMark[]>, onSelect: (id: number) => void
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
  const scroller = document.createElement('div')
  scroller.className = 'document-scroll pdf-scroll'
  scroller.tabIndex = 0
  scroller.setAttribute('aria-label', `浏览${name} PDF`)
  const message = document.createElement('p')
  message.className = 'pdf-message'
  const sheet = document.createElement('div')
  sheet.className = 'pdf-sheet'
  sheet.hidden = true
  const overlay = document.createElement('div')
  overlay.className = 'pdf-marks'
  scroller.append(message, sheet)

  let active: number | undefined
  let revealOnRender = false
  let page = 0
  let request = 0
  let task: PDFDocumentLoadingTask | undefined
  let render: RenderTask | undefined
  const navigation = (delta: number) => {
    const control = document.createElement('button')
    const label = name + (delta < 0 ? '上一页' : '下一页')
    control.type = 'button'
    control.className = 'icon-button'
    control.title = label
    control.setAttribute('aria-label', label)
    control.append(icon(delta < 0 ? 'left' : 'right'))
    control.onclick = () => move(page + delta, active, false)
    return control
  }
  const previous = navigation(-1)
  const next = navigation(1)
  toolbar.append(previous, position, next, status)
  element.append(toolbar, scroller)

  function paintMarks(reveal: boolean) {
    let target: HTMLButtonElement | undefined
    for (const mark of overlay.querySelectorAll('button')) {
      const selected = Number(mark.dataset.change) === active
      mark.setAttribute('aria-pressed', String(selected))
      if (selected) target = mark
    }
    if (!reveal || !target) return
    const bounds = target.getBoundingClientRect()
    const area = scroller.getBoundingClientRect()
    if (bounds.top < area.top || bounds.bottom > area.bottom)
      scroller.scrollTop += bounds.top - area.top - area.height / 3
    if (bounds.left < area.left || bounds.right > area.right)
      scroller.scrollLeft += bounds.left - area.left - 12
  }

  function renderMarks(viewport: ReturnType<PDFPageProxy['getViewport']>) {
    const clamp = (value: number, maximum: number) => Math.max(0, Math.min(value, maximum))
    overlay.replaceChildren(...(marks.get(page) ?? []).map(mark => {
      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(mark.bounds) as [number, number, number, number]
      const left = clamp(Math.min(x1, x2) - 2, viewport.width)
      const right = clamp(Math.max(x1, x2) + 2, viewport.width)
      const top = clamp(Math.min(y1, y2) - 2, viewport.height)
      const bottom = clamp(Math.max(y1, y2) + 2, viewport.height)
      const target = document.createElement('button')
      target.type = 'button'
      target.dataset.change = String(mark.id)
      target.dataset.kind = mark.kind
      target.style.left = 100 * left / viewport.width + '%'
      target.style.top = 100 * top / viewport.height + '%'
      target.style.width = 100 * (right - left) / viewport.width + '%'
      target.style.height = 100 * (bottom - top) / viewport.height + '%'
      target.setAttribute('aria-label', `${name}第 ${mark.id} 处差异`)
      target.onclick = () => onSelect(mark.id)
      return target
    }))
  }

  async function draw(pageNumber: number) {
    const version = ++request
    render?.cancel()
    sheet.hidden = true
    message.hidden = false
    message.textContent = '正在渲染 PDF…'
    scroller.scrollTo(0, 0)
    try {
      if (!task) {
        const { openPdf } = await import('./pdf-text')
        if (version !== request) return
        task = openPdf(source.data.slice())
      }
      const document = await task.promise
      const pdfPage = await document.getPage(pageNumber)
      if (version !== request) return
      const natural = pdfPage.getViewport({ scale: 1 })
      const viewport = pdfPage.getViewport({ scale: Math.min(2, 1800 / Math.max(natural.width, natural.height)) })
      const canvas = window.document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) throw Error('无法创建 PDF 画布。')
      render = pdfPage.render({ canvasContext: context, viewport })
      await render.promise
      if (version !== request) return
      sheet.style.setProperty('--pdf-width', `${natural.width}px`)
      renderMarks(viewport)
      sheet.replaceChildren(canvas, overlay)
      message.hidden = true
      sheet.hidden = false
      paintMarks(revealOnRender)
    } catch {
      if (version === request) message.textContent = '无法显示这一页。可切回对齐文本查看差异。'
    }
  }

  function move(pageNumber: number, selection: number | undefined, reveal: boolean) {
    active = selection
    revealOnRender = reveal
    if (page === pageNumber) {
      paintMarks(reveal)
      return
    }
    page = pageNumber
    previous.disabled = page === 1
    next.disabled = page === source.pages
    position.textContent = `${page} / ${source.pages}`
    status.hidden = !source.textlessPages.includes(page)
    void draw(page)
  }

  return {
    element, move, reveal: () => paintMarks(true),
    dispose() {
      request++
      render?.cancel()
      void task?.destroy().catch(() => {})
    }
  }
}
