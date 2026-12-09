import { fileEditorMode } from '../../shared/file-editor.mjs'
import { isKnowledgeDragSource, KNOWLEDGE_FILE_DRAG_TYPE, readKnowledgeDrag, type KnowledgeDragFile } from '../../shared/knowledge-drag'
import styles from './workspace-drop.css?raw'

type DropOptions = {
  sessionId?: string
  available?(): boolean
  welcome?(): boolean
  accepts(file: KnowledgeDragFile): boolean
  instruction(): string
  open(file: KnowledgeDragFile, guide: boolean): void
}

export function mountWorkspaceKnowledgeDrop(root: HTMLElement, options: DropOptions) {
  const doc = root.ownerDocument
  const win = doc.defaultView!
  if (!doc.getElementById('ew-workspace-drop-style')) {
    const style = doc.createElement('style')
    style.id = 'ew-workspace-drop-style'
    style.textContent = styles
    doc.head.append(style)
  }
  const mask = doc.createElement('div'), toast = doc.createElement('div')
  mask.className = 'ew-workspace-drop-mask'
  mask.dataset.knowledgeDropMask = ''
  mask.setAttribute('aria-hidden', 'true')
  toast.className = 'ew-workspace-drop-toast'
  toast.setAttribute('role', 'status')
  mask.hidden = toast.hidden = true
  root.append(mask, toast)
  let source: { row: Element; file: KnowledgeDragFile } | undefined
  let dismissTimer = 0
  const available = () => options.available?.() !== false
  const welcome = () => options.welcome?.() !== false
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const unsupported = () => english() ? 'This file format cannot be opened here.' : '此处不支持该文件格式。'
  const end = () => {
    source = undefined
    mask.hidden = true
    delete mask.dataset.over
    delete mask.dataset.unsupported
    delete root.dataset.knowledgeDropOver
  }
  const hideToast = () => {
    win.clearTimeout(dismissTimer)
    toast.hidden = true
    toast.textContent = ''
  }
  const leaveSurface = () => { end(); hideToast() }
  const showUnsupported = () => {
    hideToast()
    toast.textContent = unsupported()
    toast.hidden = false
    dismissTimer = win.setTimeout(hideToast, 2800)
  }
  // Chromium protects the payload between dragstart and drop. Keep the source
  // row and let guide playback reveal the mask when its pointer arrives.
  const start = (event: DragEvent) => {
    end()
    if (!available()) return
    const row = (event.target as Element | null)?.closest('[draggable=true][data-knowledge-file-id]')
    const file = readKnowledgeDrag(event.dataTransfer)
    if (!row || !file || !isKnowledgeDragSource(row, file, options.sessionId)) return
    source = { row, file }
    if (welcome()) {
      const accepted = options.accepts(file)
      mask.textContent = accepted ? options.instruction() : unsupported()
      mask.toggleAttribute('data-unsupported', !accepted)
      mask.hidden = row.hasAttribute('data-home-guide-file-source')
    }
  }
  const over = (event: DragEvent) => {
    if (!available() || !source || !event.dataTransfer?.types.includes(KNOWLEDGE_FILE_DRAG_TYPE) ||
        !isKnowledgeDragSource(source.row, source.file, options.sessionId) ||
        !welcome() && !options.accepts(source.file)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
    if (welcome()) mask.hidden = false
    mask.dataset.over = ''
    root.dataset.knowledgeDropOver = 'true'
  }
  const leave = (event: DragEvent) => {
    if (!(event.relatedTarget instanceof Node) || !root.contains(event.relatedTarget)) {
      delete mask.dataset.over
      delete root.dataset.knowledgeDropOver
      if (source?.row.hasAttribute('data-home-guide-file-source')) mask.hidden = true
    }
  }
  const drop = (event: DragEvent) => {
    const drag = source
    end()
    const file = readKnowledgeDrag(event.dataTransfer)
    if (!available() || !drag || !file || file.id !== drag.file.id || file.label !== drag.file.label ||
        !isKnowledgeDragSource(drag.row, file, options.sessionId)) return
    const accepted = options.accepts(file)
    if (!accepted && !welcome()) return
    event.preventDefault()
    event.stopPropagation()
    if (accepted) options.open(file, drag.row.hasAttribute('data-home-guide-file-source'))
    else showUnsupported()
  }
  doc.addEventListener('dragstart', start)
  doc.addEventListener('dragend', end, true)
  doc.addEventListener('drop', end)
  doc.addEventListener('sherlock:workspace-surface-change', leaveSurface)
  root.addEventListener('dragover', over, true)
  root.addEventListener('dragleave', leave)
  root.addEventListener('drop', drop, true)
  return () => {
    end()
    hideToast()
    mask.remove()
    toast.remove()
    doc.removeEventListener('dragstart', start)
    doc.removeEventListener('dragend', end, true)
    doc.removeEventListener('drop', end)
    doc.removeEventListener('sherlock:workspace-surface-change', leaveSurface)
    root.removeEventListener('dragover', over, true)
    root.removeEventListener('dragleave', leave)
    root.removeEventListener('drop', drop, true)
  }
}

export function mountOfficeKnowledgeDrop(root: HTMLElement, sessionId: string, open: DropOptions['open'], welcome: () => boolean) {
  return mountWorkspaceKnowledgeDrop(root, {
    sessionId, open, welcome, accepts: file => fileEditorMode(file.label) === 'spreadsheet',
    instruction: () => root.ownerDocument.documentElement.dataset.odysseyLocale === 'en'
      ? 'Drop to import the workbook' : '松开以导入工作簿'
  })
}
