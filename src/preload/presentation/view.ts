import type { OfficeProbe, OfficeTarget } from '../../shared/command-office'
import { CommandSelection } from '../command-selection'
import { presentationOpeningParts } from '../workspace-opening-markup'
import type { IpcRenderer } from 'electron'
import { mountPresentationKnowledgeDrop } from './knowledge-drop'
import { parsePresentationFile } from './import-file'
import { presentationHeader } from './header'
import { openPresentationArchiveDialog } from './archive-dialog'
import { setWorkspaceSidebars, type WorkspaceSidebars } from '../workspace-sidebars'
import styles from './view.css?raw'
import icon from '../../../build/brand/odyssey-app-presentation.svg?raw'
import { recordSidebarSessionUse } from '../../../scripts/lib/sidebar-session-recency.mjs'
import { markWorkspaceProjectEdited } from '../workspace-project-lock'
import type { OfficeWelcomeLaunch } from '../workspace-welcome'

const origin = 'odyssey-presentation://editor'
type Editor = {
  placeholder: HTMLElement
  frame: HTMLIFrameElement
  host: HTMLElement
  sessionId: string
  ready: boolean
  openFailed?: boolean
  generation?: string
  owner?: string
  documentId: string | null
  slideId?: string
  selectionClock: CommandSelection
  voiceSelection?: { slideId:string; id:string; quote?:string; start?:number }
  revision: number
  locked: boolean
  editable: boolean
  queue: Promise<void>
  disposeDrop?: () => void
  narrationIds: Set<string>
  beforeFocus?: WorkspaceSidebars
  failure?: string
  opening?: AbortController
}
function restoreSidebars(doc: Document, editor: Editor) {
  if (!editor.beforeFocus) return
  setWorkspaceSidebars(doc, editor.beforeFocus)
  editor.beforeFocus = undefined
}

export function mountPresentation(doc: Document, ipc: Pick<IpcRenderer, 'invoke' | 'on' | 'removeListener'>,
  takeWelcome?: (sessionId: string) => OfficeWelcomeLaunch | undefined) {
  const win = doc.defaultView!
  const style = doc.createElement('style')
  style.textContent =
    ':root{--ew-presentation-icon:url("data:image/svg+xml,' + encodeURIComponent(icon) + '")}\n' + styles
  doc.head.append(style)
  let current: Editor | undefined,
    disposed = false
  const dark = () => doc.body.hasAttribute('data-ds-dark-theme') || doc.documentElement.dataset.theme === 'dark'
  const locale = () => doc.documentElement.dataset.odysseyLocale === 'en' ? 'en' : 'zh'
  const frameTitle = () => locale() === 'en' ? 'Presentation editor' : '演示文稿编辑器'
  const post = (e: Editor, type: string, data: Record<string, unknown> = {}) =>
    e.frame.contentWindow?.postMessage({ channel: 'odyssey-presentation', type, ...data }, origin)
  const request = (e: Editor, method: string, data: Record<string, unknown> = {}) =>
    ipc.invoke('presentation:request', method, { ...data, sessionId: e.sessionId, generation: e.generation })
  const publishSelection = (e: Editor, reference?: Record<string, unknown>) =>
    win.dispatchEvent(
      new CustomEvent('sherlock:presentation-selection', {
        detail: { ...reference, sessionId: e.sessionId, documentId: e.documentId }
      })
    )
  let switching = false
  let lastReplyTarget = ''
  const paintHeader = () => {
    const e = current,
      node =
        e?.host
          .closest('[data-odyssey-page=presentation]')
          ?.querySelector<HTMLElement>('[data-ework-presentation-actions]') ?? null
    const replyStatus = !e?.documentId || !e.ready ? 'empty' : !e.editable || e.locked || switching || e.failure ? 'readonly' : 'editable'
    const target = e ? e.sessionId + ':' + replyStatus : ''
    if (lastReplyTarget !== target) {
      lastReplyTarget = target
      if (e) doc.body.dataset.eworkPresentationReply = replyStatus
      else delete doc.body.dataset.eworkPresentationReply
      doc.dispatchEvent(new CustomEvent('sherlock:presentation-reply-target'))
    }
    header.paint(node, {
      hasDeck: !!e?.documentId,
      writable: !!e?.editable,
      locked: !!e?.locked,
      busy: switching || !e?.ready
    })
  }
  let closeArchive: (() => void) | undefined
  function openArchive() {
    const editor = current
    if (!editor?.ready || !editor.documentId || doc.querySelector('.presentation-archive-dialog[open]')) return
    const documentId = editor.documentId
    const sessionTitle = editor.host.closest('[data-odyssey-page=presentation]')?.querySelector<HTMLElement>('[title="双击修改会话标题"]')?.textContent?.trim() ||
      doc.title.replace(/\s*[—–-]\s*EWork Odyssey.*$/iu, '').trim() || (locale() === 'en' ? 'New presentation' : '新演示')
    closeArchive = openPresentationArchiveDialog(doc, sessionTitle, async (name, format) => {
      await flushEditor(editor)
      if (current !== editor || editor.documentId !== documentId) throw Error('文稿已切换，请重新保存。')
      const saved = await request(editor, 'archive', { name, format, sessionTitle, documentId, revision: editor.revision })
      if (current === editor) {
        const message = locale() === 'en'
          ? (saved.updated ? 'Updated in Knowledge Base' : 'Saved to Knowledge Base')
          : (saved.updated ? '已更新知识库文件' : '已保存至知识库')
        post(editor, 'status', { message: message + ' · ' + saved.name })
      }
    })
  }
  const header = presentationHeader(doc, {
    archive: openArchive,
    async toggle() {
      const e = current
      if (!e?.ready || !e.editable || switching) return
      switching = true
      paintHeader()
      try {
        await flushEditor(e, !e.locked)
        const locked = await request(e, 'lock', { locked: !e.locked })
        if (current !== e) return
        e.locked = locked
        post(e, 'edit-mode', { editable: e.editable && !locked })
      } catch (err) {
        if (current === e) {
          post(e, 'edit-mode', {editable: e.editable && !e.locked})
          post(e, 'error', { message: String(err) })
        }
      } finally {
        switching = false
        paintHeader()
      }
    },
    async import(file) {
      const e = current
      if (!e?.ready || !e.editable || e.locked) return
      if (file.size > 64 * 1024 * 1024) {
        post(e, 'status', { message: '文件超过 64 MB。' })
        return
      }
      try {
        const bytes = await file.arrayBuffer()
        if (current === e && !e.locked) post(e, 'header-import', { bytes, title: file.name })
      } catch {
        if (current === e) post(e, 'status', { message: '文件读取失败。' })
      }
    },
    export() {
      if (current?.documentId) post(current, 'header-export')
    }
  })
  const hydrate = (e: Editor, record: any, recent?: unknown) => {
    e.revision = record.revision
    delete e.host.dataset.presentationDisplayedDocument
    e.documentId = record.deck?.id ?? null
    if (record.deck?.viewportRatio > 0 && e.placeholder.isConnected) {
      e.placeholder.style.setProperty('--deck-opening-ratio', String(1 / record.deck.viewportRatio))
    }
    e.failure = undefined
    e.host.dataset.presentationEmptyReady = String(e.ready && !e.documentId && !e.host.hasAttribute('data-presentation-frame-pending'))
    paintHeader()
    if (!e.documentId) restoreSidebars(doc, e)
    post(e, 'load', { record, recent, locale: locale(), dark: dark(), editable: e.editable && !e.locked, slideId: e.slideId, focused: !!e.beforeFocus })
  }
  function markSaved(e: Editor) {
    markWorkspaceProjectEdited(doc, e.sessionId)
    doc.dispatchEvent(new CustomEvent('sherlock:presentation-saved', { detail: { sessionId: e.sessionId } }))
  }
  async function load(e: Editor) {
    for (let i = 0; i < 45 && current === e; i++) {
      try {
        const state = await request(e, 'load')
        if (current !== e) return
        e.generation = state.generation
        e.owner = state.owner
        e.editable = state.editable
        e.locked = !!state.locked
        e.slideId = state.slideId
        e.selectionClock.observe(e.slideId,e.voiceSelection?.id)
        const launch = takeWelcome?.(e.sessionId)
        let record = state.record
        let launchError: string | undefined
        if (launch && e.editable && !e.locked) {
          const controller = new AbortController()
          e.opening = controller
          try {
            const file = launch.file
            if (file) {
              const { bytes, name } = 'id' in file
                ? await ipc.invoke('knowledge:request', 'presentation-drop-file', file) : file
              const deck = await parsePresentationFile(doc, new Uint8Array(bytes), name, controller.signal)
              if (current !== e) return
              const slideId = deck.slides[0]?.id
              const revision = await request(e, 'save', { revision: record.revision, deck, create: true, slideId })
              record = { revision, deck }
              if (revision > state.record.revision) recordSidebarSessionUse(e.sessionId)
              e.slideId = slideId
            } else if (!record.deck) {
              record = await request(e, 'create', { revision: record.revision })
              e.slideId = record.deck?.slides[0]?.id
            }
            if (current !== e) return
            if (record.revision !== state.record.revision) markSaved(e)
          } catch (error) {
            if (current !== e) return
            launchError = String((error as Error)?.message ?? error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
          } finally { e.opening = undefined }
        }
        e.openFailed = false
        e.ready = true
        hydrate(e, record, state.recent)
        if (launchError) post(e, 'error', { message: launchError })
        return
      } catch (err) {
        if (current !== e) return
        if (i === 44) {
          e.openFailed = true
          post(e, 'theme', {dark: dark()})
          post(e, 'error', { message: String(err) })
          return
        }
        await new Promise((resolve) => win.setTimeout(resolve, 80))
      }
    }
  }
  let watchSiren = false
  const probes = new Map<string, (value?: OfficeTarget) => void>()
  function officeProbe(e: Editor, probe: OfficeProbe) {
    const id = win.crypto.randomUUID()
    return new Promise<OfficeTarget | undefined>((resolve) => {
      const timer = win.setTimeout(() => finish(), 800)
      const finish = (value?: OfficeTarget) => {
        probes.delete(id)
        win.clearTimeout(timer)
        resolve(value)
      }
      probes.set(id, finish)
      post(e, 'siren-probe', { id, probe, documentId: e.documentId, slideId: e.slideId })
    })
  }
  const barriers = new Map<string, (error?: string) => void>()
  async function editorCommand(e: Editor, type: string, data: Record<string, unknown>) {
    if (!e.ready) throw Error('演示尚未就绪。')
    const id = win.crypto.randomUUID()
    await new Promise<void>((resolve, reject) => {
      const timer = win.setTimeout(() => {
        barriers.delete(id)
        reject(Error('演示编辑器尚未完成保存。'))
      }, 5000)
      barriers.set(id, (error) => {
        win.clearTimeout(timer)
        barriers.delete(id)
        if (error) reject(Error(error))
        else resolve()
      })
      post(e, type, { id, ...data })
    })
    await e.queue
    if (current !== e || e.failure) throw Error(e.failure || '演示页签已切换。')
  }
  const flushEditor = (e: Editor, locking = false) => editorCommand(e, 'flush', {locking})
  const reset = () => {
    if (current) {
      current.opening?.abort()
      publishSelection(current)
      closeArchive?.()
      closeArchive = undefined
      restoreSidebars(doc, current)
      for (const id of current.narrationIds) void request(current, 'cancel-narration', { id }).catch(() => {})
      current.disposeDrop?.()
      delete current.host.dataset.presentationDisplayedDocument
      delete current.host.dataset.presentationFramePending
      current.host.removeAttribute('aria-busy')
      delete current.host.dataset.presentationEmptyReady
      current.placeholder.remove()
      current.frame.remove()
    }
    current = undefined
    delete doc.body.dataset.eworkPresentationSession
    paintHeader()
  }
  const sync = () => {
    if (disposed) return
    const host = doc.body.dataset.workspaceSurface === 'app-welcome' ? null : doc.querySelector<HTMLElement>(
      '.pI_x6G_centerCol [data-odyssey-page=presentation] [data-ework-presentation-view]:not([data-odyssey-subagent-panel] *)'
    )
    if (current && current.host === host && current.sessionId === host?.dataset.eworkPresentationView) {
      paintHeader()
      return
    }
    reset()
    if (!host?.dataset.eworkPresentationView) return
    const frame = doc.createElement('iframe')
    const placeholder = doc.createElement('div')
    placeholder.className = 'presentation-opening'
    placeholder.setAttribute('aria-hidden', 'true')
    placeholder.innerHTML = presentationOpeningParts
    host.dataset.presentationFramePending = 'true'
    host.setAttribute('aria-busy', 'true')
    frame.title = frameTitle()
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-downloads')
    frame.allow = 'fullscreen; autoplay'
    frame.src = origin + '/index.html?host=' + encodeURIComponent(win.location.origin)
    current = {
      frame,
      placeholder,
      host,
      sessionId: host.dataset.eworkPresentationView,
      ready: false,
      narrationIds: new Set(),
      selectionClock: new CommandSelection(),
      locked: false,
      editable: false,
      documentId: null,
      revision: 0,
      queue: Promise.resolve()
    }
    doc.body.dataset.eworkPresentationSession = current.sessionId
    paintHeader()
    host.append(placeholder, frame)
    const e = current
    e.disposeDrop = mountPresentationKnowledgeDrop(host, {
      empty: () => current === e && e.ready && !e.documentId,
      writable: () => e.editable && !e.locked && !switching,
      status: message => post(e, 'status', { message }),
      async importFile(file, signal, guide) {
        const revision = e.revision
        const check = () => {
          signal.throwIfAborted()
          if (current !== e || !host.isConnected || e.revision !== revision || e.documentId)
            throw Error('演示页签或文稿已变化，请重新拖入。')
          if (!e.editable || e.locked || switching) throw Error('当前演示文稿只读。')
        }
        check()
        frame.inert = true
        try {
          await flushEditor(e)
          check()
          const { bytes, name } = await ipc.invoke('knowledge:request', 'presentation-drop-file', file)
          check()
          const deck = await parsePresentationFile(doc, bytes, name, signal)
          check()
          const slideId = deck.slides[0]?.id
          const saved = await request(e, 'save', { revision, deck, create: true, slideId })
          if (!guide && saved > revision) recordSidebarSessionUse(e.sessionId)
          if (current !== e || !host.isConnected) throw Error('演示页签已切换。')
          e.slideId = slideId
          hydrate(e, { revision: saved, deck })
          markSaved(e)
        } finally { frame.inert = false }
      }
    })
  }
  const dismissEditorMenus = () => {
    if (current?.ready) post(current, 'dismiss-menus')
  }
  doc.addEventListener('pointerdown', dismissEditorMenus, true)
  const onMessage = (event: MessageEvent) => {
    const e = current,
      d = event.data
    if (
      !e ||
      event.source !== e.frame.contentWindow ||
      event.origin !== origin ||
      d?.channel !== 'odyssey-presentation'
    )
      return
    if (d.type === 'pointerdown') {
      doc.dispatchEvent(new Event('sherlock:workspace-pointerdown'))
      return
    }
    if (d.type === 'siren-target') {
      const finish = probes.get(d.id)
      if (!finish) return
      const { spot, center } = d
      const rect = e.frame.getBoundingClientRect()
      if (
        watchSiren &&
        e.ready &&
        !e.failure &&
        spot?.unit === e.slideId &&
        typeof spot?.key === 'string' &&
        spot.key.length <= 256 &&
        typeof spot.token === 'string' &&
        spot.token.length <= 64 &&
        center?.x > 0 &&
        center.x < 1 &&
        center.y > 0 &&
        center.y < 1 &&
        e.frame.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        doc.elementFromPoint(rect.left + rect.width * center.x, rect.top + rect.height * center.y) === e.frame
      )
        finish({ unit: e.slideId!, key: spot.key, token: spot.token })
      else finish()
      return
    }
    if (d.type === 'ready') {
      if(watchSiren)post(e,'siren-watch',{active:true})
      post(e, 'locale', { locale: locale() })
      void load(e)
      return
    }
    if (d.type === 'painted' && (e.ready || e.openFailed) && (d.documentId || null) === e.documentId) {
      e.placeholder.remove()
      delete e.host.dataset.presentationFramePending
      e.host.removeAttribute('aria-busy')
      e.host.dataset.presentationEmptyReady = String(e.ready && !e.documentId)
      return
    }
    if (!e.ready) return
    if (d.type === 'narrate' && d.documentId === e.documentId && typeof d.id === 'string') {
      e.narrationIds.add(d.id)
      void request(e, 'narrate', { id: d.id, text: d.text, documentId: d.documentId })
        .then(bytes => { if (e === current && e.narrationIds.has(d.id)) post(e, 'narration-result', { id: d.id, bytes }) })
        .catch(err => { if (e === current && e.narrationIds.has(d.id)) post(e, 'narration-result', { id: d.id,
          error: String(err.message || err).replace(/^.*?Error: /g, '') }) })
        .finally(() => e.narrationIds.delete(d.id))
      return
    }
    if (d.type === 'cancel-narration' && e.narrationIds.has(d.id)) {
      e.narrationIds.delete(d.id)
      void request(e, 'cancel-narration', { id: d.id }).catch(() => {})
      return
    }
    if (d.type === 'open-archive') { openArchive(); return }
    if (d.type === 'workspace-focus') {
      if (typeof d.active !== 'boolean') return
      if (d.active && !e.beforeFocus) e.beforeFocus = setWorkspaceSidebars(doc, { left: false, right: false })
      if (!d.active) restoreSidebars(doc, e)
      post(e, 'workspace-focus', { active: !!e.beforeFocus })
      return
    }
    if (d.type === 'flushed') {
      barriers.get(d.id)?.(d.error)
      return
    }
    if (d.type === 'selection') {
      const ref=d.reference
      const prior=e.voiceSelection
      e.voiceSelection=ref?.kind==='element' && typeof ref.id==='string' && typeof ref.slideId==='string'
        ? {slideId:ref.slideId,id:ref.id,quote:ref.quote,start:ref.start} : undefined
      e.selectionClock.observe(e.voiceSelection?.slideId??e.slideId,e.voiceSelection?.id,
        prior?.start!==e.voiceSelection?.start||prior?.quote!==e.voiceSelection?.quote)
      publishSelection(e, d.reference)
      return
    }
    if (d.type === 'import-error') {
      void request(e, 'import-error', { importId: d.importId }).catch(() => {})
      return
    }
    if (d.type === 'position') {
      if (d.documentId!==e.documentId||d.slideId!==e.slideId) e.voiceSelection=undefined
      if (d.documentId === e.documentId && d.slideId) e.host.dataset.presentationDisplayedDocument = d.documentId
      e.slideId = d.slideId
      e.selectionClock.observe(e.slideId,e.voiceSelection?.id)
      void request(e, 'position', { documentId: d.documentId, slideId: d.slideId }).catch(() => {})
      return
    }
    e.queue = e.queue
      .then(async () => {
        if (d.type === 'save') {
          if (e.failure) throw Error(e.failure)
          if (d.revision !== e.revision) throw Error('文稿已更新，请导出当前编辑稿或重新载入。')
          e.revision = await request(e, 'save', {
            revision: d.revision,
            deck: d.deck,
            create: d.create,
            importId: d.importId,
            slideId: d.slideId
          })
          if (d.contentEdit === true && e.revision > d.revision) recordSidebarSessionUse(e.sessionId)
          e.documentId = d.deck.id
          e.host.dataset.presentationEmptyReady = 'false'
          paintHeader()
          markSaved(e)
          post(e, 'saved', { revision: e.revision })
        } else if (d.type === 'open') {
          const record = await request(e, 'open', { revision: e.revision, id: d.id })
          hydrate(e, record)
        } else if (d.type === 'export') {
          const saved = await request(e, 'export', {
            bytes: new Uint8Array(d.bytes),
            title: d.title,
            format: d.format
          })
          post(e, 'status', { message: saved ? '已导出' : '已取消导出' })
        } else if (d.type === 'undo') {
          await request(e, 'undo', { revision: e.revision })
          recordSidebarSessionUse(e.sessionId)
        }
        else if (d.type === 'reload') await load(e)
      })
      .catch((error) => {
        const message = String(error instanceof Error ? error.message : error).replace(
          /^Error invoking remote method '[^']+': (?:Error: )?/,
          ''
        )
        if (d.type === 'save') { e.failure = message; paintHeader() }
        post(e, 'error', { message, conflict: d.type === 'save' })
      })
  }
  const submittedMarks = (event: Event) => {
    const e = current, detail = (event as CustomEvent).detail
    if (e?.ready && detail?.sessionId === e.sessionId && detail.documentId === e.documentId)
      post(e, 'submitted-marks', { documentId: e.documentId, ids: detail.ids })
  }
  win.addEventListener('sherlock:presentation-marks-submitted', submittedMarks)
  const committedMarks = (event: Event) => {
    const e = current,
      d = (event as CustomEvent).detail
    if (e?.ready && d?.sessionId === e.sessionId) post(e, 'referenced-marks', { ids: d.ids })
  }
  win.addEventListener('sherlock:presentation-referenced-marks', committedMarks)
  const openFile = (_event: unknown, value: any) => {
    const e = current
    if (
      !e?.ready ||
      e.owner !== value.owner ||
      e.sessionId !== value.sessionId ||
      e.generation !== value.generation
    )
      return
    post(e, 'import', {
      bytes: value.bytes,
      title: value.title,
      revision: value.revision,
      importId: value.importId
    })
  }
  const sourceParses = new Map<string, AbortController>()
  const cancelSourceParse = (_event: unknown, id: string) => sourceParses.get(id)?.abort()
  const parseSource = async (_event: unknown, value: any) => {
    const controller = new AbortController()
    sourceParses.set(value.id, controller)
    let deck
    try { deck = await parsePresentationFile(doc, value.bytes, value.name, controller.signal) }
    catch { /* The request receives a failed import after parser errors. */ }
    finally { sourceParses.delete(value.id) }
    if (!controller.signal.aborted) await ipc.invoke('presentation:request', 'parse-source-result',
      { sessionId: value.sessionId, generation: value.generation, id: value.id, deck }).catch(() => {})
  }
  const changed = (_event: unknown, value: any) => {
    const e = current
    if (e?.ready && e.owner === value.owner && e.sessionId === value.sessionId) {
      // A conflict keeps the unsaved editor available for exporting or recovery.
      e.queue = e.queue.then(() => {
        if (current === e && !e.failure && value.record.revision > e.revision) {
          publishSelection(e)
          if (typeof value.slideId === 'string') e.slideId = value.slideId
          hydrate(e, value.record)
          markSaved(e)
        }
      })
    }
  }
  const observer = new win.MutationObserver(sync)
  observer.observe(doc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-odyssey-page', 'data-ework-presentation-view', 'data-workspace-surface']
  })
  const theme = new win.MutationObserver(() => {
    if (current?.ready) post(current, 'theme', { dark: dark() })
  })
  theme.observe(doc.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  theme.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const language = new win.MutationObserver(() => {
    if (!current) return
    current.frame.title = frameTitle()
    if (current.ready) post(current, 'locale', { locale: locale() })
    paintHeader()
  })
  language.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-odyssey-locale'] })
  ipc.on('presentation:import', openFile)
  ipc.on('presentation:changed', changed)
  ipc.on('presentation:parse-source', parseSource)
  ipc.on('presentation:parse-cancel', cancelSourceParse)
  win.addEventListener('message', onMessage)
  sync()
  return {
    reset: () => {
      reset()
      sync()
    },
    async flush(sessionId: string) {
      const e = current
      if (!e?.ready || e.sessionId !== sessionId) return
      await flushEditor(e)
    },
    sirenFrame(sessionId: string) {
      if (current?.sessionId === sessionId && current.ready) return current.frame
    },
    sirenWatch(active: boolean) {
      watchSiren = active
      for (const finish of probes.values()) finish()
      if (current) post(current, 'siren-watch', { active })
    },
    async sirenPosition(sessionId: string, generation: string, probe?: OfficeProbe) {
      const e = current
      if (!e?.ready || e.sessionId !== sessionId || e.generation !== generation || switching || e.opening || e.failure)
        return
      if (e.documentId) await flushEditor(e)
      const spot = probe && watchSiren && current === e ? await officeProbe(e, probe) : undefined
      if (current === e && !e.failure && !switching)
        return {
          ...e.selectionClock.snapshot(),
          revision: e.revision,
          slideId: e.slideId,
          ...(spot && spot.unit === e.slideId ? { spot } : {}),
          element: e.voiceSelection?.slideId === e.slideId ? e.voiceSelection : undefined,
        }
    },
    async flushForAthena(sessionId: string, signal: AbortSignal) {
      while (!signal.aborted) {
        const e = current
        if (e?.ready && e.sessionId === sessionId && !e.host.hasAttribute('data-presentation-frame-pending')) {
          await flushEditor(e)
          return
        }
        if (e?.openFailed && e.sessionId === sessionId) break
        await new Promise((resolve) => win.setTimeout(resolve, 40))
      }
      throw Error('演示编辑器尚未就绪。')
    },
    async insertReply(sessionId: string, text: string) {
      const e = current
      if (!e?.ready || e.sessionId !== sessionId || !e.documentId || !e.slideId || e.failure)
        throw Error('请先打开可编辑的演示文稿。')
      if (e.locked || !e.editable || switching) throw Error('请先解锁演示文稿。')
      if (typeof text !== 'string' || !text.trim()) throw Error('这条回复没有可插入的文字。')
      await editorCommand(e, 'insert-reply', { documentId: e.documentId, slideId: e.slideId, text })
    },
    async admit(sessionId: string, prompt: string, references: unknown, useSlide = true) {
      const e = current
      if (!e?.ready || e.sessionId !== sessionId) throw Error('演示尚未就绪。')
      if (e.documentId) await flushEditor(e)
      if (current !== e) throw Error('演示页签已切换。')
      return request(e, 'admit', {
        documentId: e.documentId,
        slideId: e.slideId,
        prompt,
        references,
        useSlide,
      })
    },
    dispose() {
      disposed = true
      doc.removeEventListener('pointerdown', dismissEditorMenus, true)
      observer.disconnect()
      theme.disconnect()
      language.disconnect()
      win.removeEventListener('sherlock:presentation-referenced-marks', committedMarks)
      win.removeEventListener('sherlock:presentation-marks-submitted', submittedMarks)
      ipc.removeListener('presentation:import', openFile)
      ipc.removeListener('presentation:changed', changed)
      ipc.removeListener('presentation:parse-source', parseSource)
      ipc.removeListener('presentation:parse-cancel', cancelSourceParse)
      for (const controller of sourceParses.values()) controller.abort()
      win.removeEventListener('message', onMessage)
      reset()
      header.dispose()
      style.remove()
    },
  }
}
