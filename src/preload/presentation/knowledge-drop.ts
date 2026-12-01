import { fileEditorMode } from '../../shared/file-editor.mjs'
import { KNOWLEDGE_FILE_DRAG_TYPE as format, readKnowledgeDrag, isKnowledgeDragSource, type KnowledgeDragFile as KnowledgeFile } from '../../shared/knowledge-drag'
import type { IpcRenderer } from 'electron'
import { openHomePresentationReference } from '../../../scripts/lib/home-guide-presentation-native.mjs'
import type { HomeGuidePointerAction } from '../home-guide-pointer'

const completed = new WeakMap<DragEvent, { done: Promise<void>; cancel(): void }>()
type Controls = { waitFor(read: () => boolean, message: string): Promise<void>; cue(node: HTMLElement, label: string): Promise<void> }
const invalid = '请从右侧知识库拖入支持的演示文件。'

function readFile(transfer: DataTransfer | null): KnowledgeFile {
  const file = readKnowledgeDrag(transfer)
  if (!file || fileEditorMode(file.label) !== 'presentation') throw Error(invalid)
  return file
}

/** The top document owns the knowledge rows; a drop surface covers the cross-origin editor only during their drag. */
export function mountPresentationKnowledgeDrop(host: HTMLElement, options: {
  empty(): boolean
  writable(): boolean
  importFile(file: KnowledgeFile, signal: AbortSignal, guide: boolean): Promise<void>
  status(message: string): void
}) {
  const doc = host.ownerDocument
  const zone = doc.createElement('div')
  zone.dataset.presentationKnowledgeDrop = ''
  zone.className = 'presentation-knowledge-drop'
  zone.hidden = true
  zone.setAttribute('role', 'status')
  zone.setAttribute('aria-live', 'polite')
  const toast = doc.createElement('div')
  toast.className = 'ew-workspace-drop-toast presentation-drop-toast'
  toast.hidden = true
  toast.setAttribute('role', 'status')
  host.append(zone, toast)
  const win = doc.defaultView!
  let toastTimer = 0
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const unsupported = () => english() ? 'This file format cannot be opened here.' : '此处不支持该文件格式。'
  let drag: { row: HTMLElement; id: string } | undefined
  let importing: AbortController | undefined
  const end = () => {
    if (drag) delete drag.row.dataset.presentationDragging
    drag = undefined
    if (!importing) zone.hidden = true
    delete zone.dataset.over
    delete zone.dataset.unsupported
  }
  const start = (event: DragEvent) => {
    end()
    const row = (event.target as Element | null)?.closest<HTMLElement>('#odyssey-right-workspace-panel [data-knowledge-panel-host] [draggable=true][data-knowledge-file-id]')
    if (importing || !options.empty() || !row?.dataset.knowledgeFileId || !event.dataTransfer?.types.includes(format)) return
    const file = readKnowledgeDrag(event.dataTransfer)
    if (!file || !isKnowledgeDragSource(row, file, host.dataset.eworkPresentationView)) return
    drag = { row, id: row.dataset.knowledgeFileId }
    row.dataset.presentationDragging = 'true'
    const supported = fileEditorMode(file.label) === 'presentation'
    zone.toggleAttribute('data-unsupported', !supported)
    zone.textContent = !supported ? unsupported()
      : options.writable() ? (english() ? 'Drop to import the presentation' : '松开以导入演示文稿副本')
      : (english() ? 'This presentation is read-only.' : '当前演示文稿只读。')
    zone.hidden = row.hasAttribute('data-home-guide-file-source')
  }
  zone.ondragover = event => {
    if (!drag || !event.dataTransfer?.types.includes(format)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    zone.hidden = false
    zone.dataset.over = 'true'
  }
  zone.ondragleave = () => {
    delete zone.dataset.over
    if (drag?.row.hasAttribute('data-home-guide-file-source')) zone.hidden = true
  }
  zone.ondrop = event => {
    if (!drag || importing || !event.dataTransfer?.types.includes(format)) return
    event.preventDefault()
    event.stopPropagation()
    const source = drag
    const payload = readKnowledgeDrag(event.dataTransfer)
    if (payload?.id === source.id && isKnowledgeDragSource(source.row, payload, host.dataset.eworkPresentationView) &&
        fileEditorMode(payload.label) !== 'presentation') {
      end()
      win.clearTimeout(toastTimer)
      toast.textContent = unsupported()
      toast.hidden = false
      toastTimer = win.setTimeout(() => { toast.hidden = true; toast.textContent = '' }, 2800)
      return
    }
    const controller = new AbortController()
    importing = controller
    end()
    const done = (async () => {
      const file = readFile(event.dataTransfer)
      if (file.id !== source.id || !isKnowledgeDragSource(source.row, file, host.dataset.eworkPresentationView) || !host.isConnected || !options.empty())
        throw Error('知识库文件或演示页签已切换，请重新拖入。')
      if (!options.writable()) throw Error('当前演示文稿只读。')
      zone.textContent = '正在导入 ' + file.label
      await options.importFile(file, controller.signal, source.row.hasAttribute('data-home-guide-file-source'))
    })().finally(() => {
      if (importing === controller) { importing = undefined; end() }
    })
    completed.set(event, { done, cancel: () => controller.abort() })
    void done.catch(error => {
      if (!controller.signal.aborted)
        options.status(String(error instanceof Error ? error.message : error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/u, ''))
    })
  }
  doc.addEventListener('dragstart', start)
  doc.addEventListener('dragend', end, true)
  doc.addEventListener('drop', end)
  return () => {
    importing?.abort()
    win.clearTimeout(toastTimer)
    toast.remove()
    doc.removeEventListener('dragstart', start)
    doc.removeEventListener('dragend', end, true)
    doc.removeEventListener('drop', end)
    zone.remove()
  }
}

/** Exercise the same row and drop handler that accept a user's drag. */
export async function preparePresentationGuideDrop(doc: Document, sessionId: string, ipc: Pick<IpcRenderer, 'invoke'>, controls: Controls) {
  const win = doc.defaultView!
  const host = Array.from(doc.querySelectorAll<HTMLElement>('.pI_x6G_centerCol [data-ework-presentation-view]')).find(
    node => node.dataset.eworkPresentationView === sessionId && !node.closest('[data-odyssey-subagent-panel]'))
  if (!host) throw Error('请回到当前会话的演示页签。')
  const { fileId } = await ipc.invoke('knowledge:presentation-guide-source', 'delivered-pptx') as { fileId: string }
  if (!host.isConnected || doc.body.dataset.eworkPresentationSession !== sessionId) throw Error('演示页签已切换。')
  host.dataset.eworkPresentationGuideFile = fileId
  let row: HTMLElement | undefined
  let transfer: DataTransfer | undefined
  let cancelDrop: (() => void) | undefined
  const send = (node: HTMLElement, type: string, payload: DataTransfer) => {
    const event = new win.DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: payload })
    node.dispatchEvent(event)
    return event
  }
  const dispose = () => {
    cancelDrop?.()
    if (row && transfer) send(row, 'dragend', transfer)
    transfer = undefined
    if (host.dataset.eworkPresentationGuideFile === fileId) delete host.dataset.eworkPresentationGuideFile
  }
  try {
    const result = await openHomePresentationReference(doc, fileId, controls)
    const source = result.file
    row = source
    await controls.waitFor(() => host.dataset.presentationEmptyReady === 'true', '演示空白页尚未就绪。')
    const target = host.querySelector<HTMLElement>('[data-presentation-knowledge-drop]')!
    return {
      row: source, dispose,
      async play(runId: string, point: ((action: HomeGuidePointerAction) => Promise<void>) | undefined, check: () => void) {
        const validate = () => {
          check()
          if (!host.isConnected || result.row() !== source || !target?.isConnected) throw Error('演示示例的来源文件或页签已变化。')
        }
        const begin = () => {
          validate()
          transfer = new win.DataTransfer()
          send(source, 'dragstart', transfer)
          if (source.dataset.presentationDragging !== 'true' || readFile(transfer).id !== fileId) throw Error('未能从知识库拖出示例演示文稿。')
          return transfer
        }
        let over = false
        let imported: Promise<void> | undefined
        const drop = () => {
          validate()
          const payload = transfer ?? begin()
          if (!over) send(target, 'dragover', payload)
          const accepted = completed.get(send(target, 'drop', payload))
          if (!accepted) throw Error('演示空白页未接收文件。')
          cancelDrop = accepted.cancel
          imported = accepted.done
        }
        source.dataset.homeGuideFileSource = runId
        try {
          await point?.({ fromTarget: source, target: host, action: 'drag', onFrame: ({x,y,phase}) => {
            if (phase === 'dragging') {
              const payload = transfer ?? begin()
              const hit = doc.elementFromPoint(x,y)
              const inside = hit !== null && host.contains(hit)
              if (inside !== over) {
                over = inside
                send(target, over ? 'dragover' : 'dragleave', payload)
              }
            }
            if (phase === 'released') drop()
          } })
          if (!imported) drop()
          await imported
          await controls.waitFor(() => host.isConnected && !!host.dataset.presentationDisplayedDocument, '文稿已导入，编辑画布尚未就绪。')
          cancelDrop = undefined
        } finally {
          delete source.dataset.homeGuideFileSource
          dispose()
        }
      }
    }
  } catch (error) { dispose(); throw error }
}
