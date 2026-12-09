import {
  documentCompareExtension, documentCompareFormatMessage, type DocumentCompareSide
} from '../../../shared/document-compare-files'
import { isKnowledgeDragSource, readKnowledgeDrag } from '../../../shared/knowledge-drag'

export type ReadCompareKnowledgeFile = (id: string) => Promise<{ name: string; bytes: Uint8Array }>

export function mountCompareKnowledgeDrop(frame: HTMLIFrameElement, nonce: string, read: ReadCompareKnowledgeFile) {
  const doc = frame.ownerDocument
  const win = doc.defaultView!
  let bounds: [number, number, number, number] | undefined
  let zones: HTMLElement[] = []
  let dragPoint: { x: number; y: number } | undefined
  let disposed = false

  const clear = () => {
    zones.forEach(zone => zone.remove())
    zones = []
    dragPoint = undefined
  }
  const showTarget = (active?: HTMLElement) => {
    for (const zone of zones) zone.toggleAttribute('data-over', zone === active)
  }
  const visible = () => !disposed && frame.isConnected && frame.getClientRects().length > 0 &&
    !frame.closest('[hidden],[inert],[aria-hidden=true]')
  const updateZones = () => {
    if (!bounds || !zones.length) return
    if (!visible()) { clear(); return }
    const frameBounds = frame.getBoundingClientRect()
    const [left, top, right, bottom] = bounds
    const width = frameBounds.width * (right - left) / 2
    const height = frameBounds.height * (bottom - top)
    zones.forEach((zone, index) => {
      zone.style.left = `${frameBounds.left + frameBounds.width * left + index * width}px`
      zone.style.top = `${frameBounds.top + frameBounds.height * top}px`
      zone.style.width = `${width}px`
      zone.style.height = `${height}px`
      zone.style.removeProperty('visibility')
    })
    if (dragPoint) {
      const hit = doc.elementFromPoint(dragPoint.x, dragPoint.y)
      showTarget(zones.find(zone => zone.contains(hit)))
    }
  }
  const layout = (event: MessageEvent) => {
    if (event.source !== frame.contentWindow || event.origin !== 'null' || !event.isTrusted ||
        event.data?.channel !== 'odyssey:compare-drop-layout' || event.data.nonce !== nonce) return
    const rect = event.data.bounds
    if (!Array.isArray(rect) || rect.length !== 4 || rect.some(value => !Number.isFinite(value) || value < 0 || value > 1) ||
        rect[0] >= rect[2] || rect[1] >= rect[3]) return
    bounds = [rect[0], rect[1], rect[2], rect[3]]
    updateZones()
  }
  const deliver = async (side: DocumentCompareSide, id: string, supported: boolean) => {
    const target = frame.contentWindow
    if (!target || !visible()) return
    const { port1, port2 } = new win.MessageChannel()
    target.postMessage({ channel: 'odyssey:compare-drop-file', nonce, side }, '*', [port2])
    try {
      if (!supported) throw Error(documentCompareFormatMessage)
      const file = await read(id)
      if (visible()) {
        const bytes = new Uint8Array(file.bytes).buffer
        port1.postMessage({ name: file.name, bytes }, [bytes])
      }
    } catch (error) {
      if (visible()) port1.postMessage({ error: error instanceof Error ? error.message : '无法读取知识库文件。' })
    } finally {
      port1.close()
    }
  }
  const start = (event: DragEvent) => {
    clear()
    if (!visible()) return
    const file = readKnowledgeDrag(event.dataTransfer)
    const row = event.target instanceof win.Element ? event.target.closest('[data-knowledge-file-id]') : null
    if (!file || !row || !isKnowledgeDragSource(row, file)) return
    const session = row.closest<HTMLElement>('[data-knowledge-panel-host]')?.dataset.knowledgePanelSession
    const current = () => visible() && isKnowledgeDragSource(row, file, session) &&
      row.closest<HTMLElement>('[data-knowledge-panel-host]')?.dataset.knowledgePanelSession === session
    const supported = !!documentCompareExtension(file.label)
    for (const side of ['left', 'right'] as const) {
      const zone = doc.createElement('div')
      zone.className = 'knowledge-app-drop'
      zone.style.visibility = 'hidden'
      zone.dataset.documentCompareDrop = side
      zone.setAttribute('role', 'status')
      const cue = doc.createElement('span')
      cue.textContent = supported ? side === 'left' ? '松开以导入旧稿' : '松开以导入新稿' : '不支持此格式'
      zone.append(cue)
      zone.ondragover = over => {
        if (!over.dataTransfer || !current()) return
        over.preventDefault()
        over.dataTransfer.dropEffect = 'copy'
        dragPoint = { x: over.clientX, y: over.clientY }
        showTarget(zone)
      }
      zone.ondragleave = () => {
        if (!zone.hasAttribute('data-over')) return
        dragPoint = undefined
        showTarget()
      }
      zone.ondrop = drop => {
        const received = readKnowledgeDrag(drop.dataTransfer)
        const accepted = current() && received?.id === file.id && received.label === file.label
        clear()
        if (!accepted) return
        drop.preventDefault()
        drop.stopPropagation()
        void deliver(side, file.id, supported)
      }
      zones.push(zone)
      doc.body.append(zone)
    }
    updateZones()
  }

  win.addEventListener('message', layout)
  win.addEventListener('resize', updateZones)
  doc.addEventListener('dragstart', start)
  doc.addEventListener('dragend', clear, true)
  doc.addEventListener('drop', clear)
  doc.addEventListener('sherlock:workspace-surface-change', clear)
  return () => {
    disposed = true
    clear()
    win.removeEventListener('message', layout)
    win.removeEventListener('resize', updateZones)
    doc.removeEventListener('dragstart', start)
    doc.removeEventListener('dragend', clear, true)
    doc.removeEventListener('drop', clear)
    doc.removeEventListener('sherlock:workspace-surface-change', clear)
  }
}
