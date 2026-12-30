import { readFactoryMarkTarget } from '../../packages/dsh-research-task-runtime/app-factory-marks.js'
import { factoryMarkLocatorKey, factoryMarkLabel, factoryMarkReferenceCodec, factoryMarkMessageParts, renderFactoryMarkPin, installFactoryPreviewMarkReferences } from './app-factory-preview-marks.mjs'
import { imageBriefText, imageFactoryNeedsCanvas, canvasLayoutIntent, canvasReadIntent } from '../../packages/dsh-research-task-runtime/image-canvas-intent.js'
export { imageFactoryNeedsCanvas }
import { imageLayerReferenceCodec, imageLayerReferenceParts, bindImageLayerReferences, isImageLayerPreview, readImageLayerReference, readImageLayerReceipts } from './image-factory-layer-references.mjs'
import { imageGenerationCalls } from './image-generation-client.mjs'
import { imageFactoryPrompt, readImageFactoryContext, stripImageFactoryContext } from '../../packages/dsh-research-task-runtime/image-factory-context.js'
import { installImageHistoryNavigation } from './image-history-navigation.mjs'
import { createImageFactoryTasks } from './image-factory-tasks.mjs'

// Native chat appends rows and replaces immutable tool trees as nested calls finish.
function watchImageLayerJob(session, job, { win, owns, active, promote, deliver, settle }) {
  const initial = session.getSnapshot()?.chat?.order ?? []
  const originalTail = initial.at(-1)
  const roots = new Map(), seen = new WeakSet(), appliedCalls = new Set(), images = new Set()
  const failedImageCalls = new Set()
  const values = new Map(), targets = new Map(job.targetLayers.map(layer => [layer.key, layer.kind]))
  const hasImage = job.targetLayers.some(layer => layer.kind === 'image')
  let cursor = initial.length, tail = originalTail, ownedTurn, idle = false, promotions = 0
  let reading, failedImage = false, imageSeq = -Infinity, imageStatusSeq = -Infinity

  function finishIfReady() {
    if (!active() || !idle || promotions || reading) return
    if (failedImage) deliver({ edits: [], imageError: true })
    settle()
  }
  function sendEdits(edits) {
    const promotion = promote()
    if (!promotion) return deliver({ edits })
    promotions++
    void promotion.then(() => {
      if (active()) deliver({ edits })
    }).finally(() => {
      promotions--
      finishIfReady()
    })
  }
  async function readImage({ image: { attachmentId }, factory: { layerTarget: imageKey } }) {
    if (images.has(attachmentId)) return
    images.add(attachmentId)
    reading = attachmentId
    try {
      const [result] = await Promise.all([session.readAttachment(attachmentId), promote()])
      if (!active() || reading !== attachmentId) return
      if (!result.ok) throw Error('Image attachment unavailable')
      const { data, attachment } = result.value
      const url = URL.createObjectURL(new Blob([Uint8Array.from(data)], { type: attachment.mediaType }))
      deliver({ edits: [], url, imageKey, attachmentId, revoke: true })
    } catch {
      if (active() && reading === attachmentId) failedImage = true
    } finally {
      if (reading === attachmentId) {
        reading = undefined
        finishIfReady()
      }
    }
  }
  function collect(call, name, callId, changes, inTurn) {
    // The existing parsers validate each native/Code Mode receipt. Only record
    // successful IDs; reconnect can replace a synthetic interruption with a real result.
    const node = { kind: 'tool-call', data: { root: { ...call, subCalls: [] } } }
    const seq = Number.isFinite(call.seq) ? call.seq : undefined
    if (name === 'image_generate') {
      const [result] = imageGenerationCalls([node], false)
      if (result?.state === 'completed' && result.factory?.id === job.id && targets.get(result.factory.layerTarget) === 'image') {
        job.admitted = true
        appliedCalls.add(callId)
        if (seq !== undefined && seq < imageSeq) return
        imageSeq = seq ?? imageSeq
        if (seq === undefined || seq >= imageStatusSeq) {
          imageStatusSeq = seq ?? imageStatusSeq
          failedImage = false
        }
        void readImage(result)
      } else if (inTurn && hasImage && !failedImageCalls.has(callId) && (result?.state === 'failed' || result?.state === 'cancelled')) {
        failedImageCalls.add(callId)
        if (seq === undefined || seq >= imageStatusSeq) {
          imageStatusSeq = seq ?? imageStatusSeq
          failedImage = true
        }
      }
      return
    }
    if (call.isError) return
    for (const [target, patch] of readImageLayerReceipts([node], job.id)) {
      if (!targets.has(target) || (targets.get(target) === 'image' && !job.layoutOnly)) continue
      appliedCalls.add(callId)
      job.admitted = true
      const previous = values.get(target) ?? new Map()
      const delta = []
      for (const [field, value] of Object.entries(patch)) {
        const prior = previous.get(field)
        if (prior && seq !== undefined && seq < prior.seq) continue
        previous.set(field, { value, seq: seq ?? prior?.seq ?? -Infinity })
        if (!prior || prior.value !== value) delta.push([field, value])
      }
      values.set(target, previous)
      if (delta.length) changes.set(target, { ...changes.get(target), ...Object.fromEntries(delta) })
    }
  }
  function visit(call, key, changes, inTurn) {
    if (!call || seen.has(call)) return
    seen.add(call)
    const name = call.name ?? call.call?.name, callId = call.callId ?? key
    const terminal = call.kind === 'tool-result' || (!call.kind && (call.isError || call.content?.length))
    if (terminal && !appliedCalls.has(callId) && (name === 'image_edit_layer' || name === 'image_generate'))
      collect(call, name, callId, changes, inTurn)
    call.subCalls?.forEach((child, index) => visit(child, key + '/' + index, changes, inTurn))
  }
  function canSettle(state) {
    const queued = state.queue?.some(row => owns(row.content)) === true
    job.wasQueued ||= queued
    // Resync can clear running/queue temporarily while its authoritative history is loading.
    return (!state.openState || state.openState === 'open') && !queued && (job.admitted ? !state.running : job.wasQueued)
  }
  function observe() {
    if (!active()) return
    const state = session.getSnapshot()
    if (!state.chat) return
    const { order, nodes } = state.chat
    if (cursor && order[cursor - 1] !== tail) {
      // Window replacement, including loading older messages, can move our original boundary.
      cursor = originalTail === undefined ? 0 : order.lastIndexOf(originalTail) + 1
      ownedTurn = undefined
      roots.clear()
    }
    for (; cursor < order.length; cursor++) {
      const key = order[cursor], node = nodes.get(key)
      if (node?.kind === 'user' || node?.kind === 'steering') {
        ownedTurn = owns(node.data?.content)
        if (ownedTurn && !job.admitted) {
          job.admitted = true
          void promote()
        }
      } else if (ownedTurn !== false && node?.kind === 'tool-call') {
        roots.set(key, { inTurn: ownedTurn === true })
      }
    }
    tail = order.at(-1)
    const changes = new Map()
    for (const [key, tracked] of roots) {
      const root = nodes.get(key)?.data?.root
      if (root !== tracked.root) {
        tracked.root = root
        visit(root, key, changes, tracked.inTurn)
      }
    }
    if (changes.size) sendEdits([...changes].map(([key, patch]) => ({ key, patch })))
    if (canSettle(state)) {
      if (!idle) job.idle ??= win.setTimeout(() => {
        job.idle = undefined
        if (!active() || !canSettle(session.getSnapshot())) return
        idle = true
        finishIfReady()
      }, 750)
    } else {
      idle = false
      win.clearTimeout(job.idle)
      job.idle = undefined
    }
  }
  job.unsubscribe = session.subscribe(observe)
  observe()
}

/** Connect the current canvas to native admission, without owning a message list or a composer. */
export function installImageFactoryContext({
  sessions, getInput, getPending, send, doc = document, win = window, encodePrompt = imageFactoryPrompt,
  getTaskWorkspace, getDefaultWorkspace, standaloneDirectory, setTaskView, getTaskView, taskStorage, archiveTask, removeProvisionalReference, isBoardOnly = () => false,
}) {
  const jobs = new Map(), listeners = new Set(), submissions = new Map()
  // Each image task owns its preference, including when its chat is hosted
  // by a resident conversation with a different session ID.
  const skippedCanvases = new Set()
  const referenceKey = (scope, sceneId) => scope ?? sceneId
  let canvasState = { current: false, busy: false }, state = { ...canvasState, creating: false, switchingWorkspace: false }
  const previewMarks=installFactoryPreviewMarkReferences({win,doc,sessions,getInput})
  let galleryDrafts = new WeakMap(), draftOwner, workspaceChange
  const isActive = () => doc.body.dataset.workspaceSurface === 'image-factory'
  const currentId = () => sessions.list.getSnapshot().current
  const factoryChatId = () => doc.body.dataset.appFactoryChatSession ?? currentId()
  const imageChatId = () => (isActive() && doc.body.dataset.eworkResidentChatMode === 'image-factory' && doc.body.dataset.eworkResidentChatSession) || currentId()
  const canvasScope = () => {
    const id = currentId()
    return id && id !== draftOwner && !isBoardOnly(id) ? id : null
  }
  function beginSubmission(sessionId) {
    if (!isActive() || imageChatId() !== sessionId) return
    const token = {}
    submissions.set(token, sessionId)
    for (const listener of listeners) listener()
    return () => {
      if (submissions.delete(token)) for (const listener of listeners) listener()
    }
  }
  const pendingCreated = ({ detail }) => {
    // Only the first-message handoff may carry the standalone canvas into a session.
    if (isActive() && typeof detail?.sessionId === 'string') draftOwner = detail.sessionId
  }
  const nativeInput = () => imageChatId() ? getInput(imageChatId()) : getPending()?.shell
  const signal = (name, detail) => doc.dispatchEvent(new win.CustomEvent('sherlock:image-factory-' + name, { detail }))
  const tasks = createImageFactoryTasks({ sessions, win, isActive, syncSession, getWorkspace: getTaskWorkspace, getDefaultWorkspace, standaloneDirectory,
    setView: setTaskView, storage: taskStorage, archiveTask, isBoardOnly,
    blankTitle: () => doc.documentElement.dataset.odysseyLocale === 'en' ? 'New image' : '新图像',
    canSyncTitle: async (sessionId, expectedTitle) => {
      const reply = await win.fetch('/sherlock/image-factory/history-mode', {method:'POST', headers:{'content-type':'application/json'},
        body: JSON.stringify({sessionId, expectedTitle})})
      if (!reply.ok) throw Error('暂时无法核对图片页签标题。')
      return (await reply.json()).syncTitle === true
    },
    // The tab needs no result, but Chromium must finish reading each response
    // when switching canvases, including unsuccessful title updates.
    requestTitle: (sessionId, kind, title) => win.fetch?.('/sherlock/image-factory/session-title', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, kind, title })
    }).then(response => response.text()).catch(() => {}),
    signal(name, detail) {
      if (name === 'task-state') publishState()
      signal(name, detail)
    } })
  function publishState() {
    const creating = tasks.isCreating()
    const current = !creating && canvasState.current
    const busy = creating || canvasState.busy
    const switchingWorkspace = !!workspaceChange
    const { scope, sceneId, selected } = canvasState
    const reference = current && sceneId && !selected && scope === canvasScope()
      ? { scope, sceneId, enabled: !skippedCanvases.has(referenceKey(scope, sceneId)) } : undefined
    if (state.current === current && state.busy === busy && state.creating === creating &&
        state.switchingWorkspace === switchingWorkspace && state.reference?.scope === reference?.scope &&
        state.reference?.sceneId === reference?.sceneId && state.reference?.enabled === reference?.enabled) return
    state = { current, busy, creating, switchingWorkspace, ...(reference && { reference }) }
    for (const listener of listeners) listener()
  }
  function toggleReference(reference) {
    if (!reference || reference !== state.reference || !isActive() || reference.scope !== canvasScope() ||
        state.switchingWorkspace || state.creating || submissions.size) return
    const key = referenceKey(reference.scope, reference.sceneId)
    if (reference.enabled) skippedCanvases.add(key)
    else skippedCanvases.delete(key)
    publishState()
  }
  const stateChange = event => {
    canvasState = { current: event.detail?.current === true, busy: event.detail?.busy === true, scope: event.detail?.scope, sceneId: event.detail?.sceneId, selected: event.detail?.selected === true }
    publishState()
    syncLayerPreview()
  }
  const focus = () => win.requestAnimationFrame(() => doc.querySelector('#odyssey-right-workspace-panel textarea:not([disabled])')?.focus({ preventScroll: true }))
  const finish = (id, updateScope = true) => {
    const job = jobs.get(id)
    if (job) { win.clearTimeout(job.timer); win.clearTimeout(job.idle); job.unsubscribe?.(); jobs.delete(id) }
    signal('settled', { id, error: job?.error })
    if (job?.draft && updateScope) syncSession()
  }
  function fill(prompt, gallery = false) {
    const shell = nativeInput()
    if (!shell || shell.disposed || !isActive() || state.busy || typeof prompt !== 'string' || !prompt.trim()) return false
    const draft = shell.snapshot.draft
    if (!gallery && draft.trim()) { focus(); return true }
    const previous = galleryDrafts.get(shell)
    const original = previous && draft === previous.combined ? previous.original : draft
    const combined = original.trim() ? original.trimEnd() + '\n\n' + prompt : prompt
    if (combined.length > 3600) { shell.notify('error', '添加示例后超出 3600 字，请先缩短当前描述。'); return false }
    if (gallery) galleryDrafts.set(shell, { original, combined })
    else galleryDrafts.delete(shell)
    shell.setDraft(combined)
    focus()
    return true
  }
  const usePrompt = event => {
    if (state.current || !fill(event.detail?.prompt, true)) return
    tasks.setTitle({ scope: canvasScope(), title: event.detail.title })
    event.preventDefault()
  }
  let pendingLayer
  const composer = () => doc.querySelector('#odyssey-right-workspace-panel textarea')
  function clearLayerPreview(shell = pendingLayer?.shell, occurrenceId = pendingLayer?.occurrenceId) {
    const previous = pendingLayer
    if (!previous || previous.shell !== shell || previous.occurrenceId !== occurrenceId) return
    pendingLayer = undefined
    if (!shell.disposed) return removeProvisionalReference?.(shell, occurrenceId, previous.trailingSpace)
  }
  function syncLayerPreview() {
    if (!pendingLayer) return
    const { reference, shell } = pendingLayer
    if (!isActive() || !state.current || state.busy || canvasScope() !== reference.scope || nativeInput() !== shell || shell.disposed)
      clearLayerPreview()
  }
  const referenceLayer = event => {
    if (!isActive() || !state.current || state.busy || event.detail?.scope !== canvasScope()) return
    const shell = nativeInput(), snapshot = shell?.snapshot
    if (!snapshot || shell.disposed || snapshot.phase !== 'plain' || snapshot.researchContextPreparing) return
    let reference
    try { reference = readImageLayerReference(JSON.stringify(event.detail)) } catch { return }
    if (reference.provisional) return
    const ref = JSON.stringify({ ...reference, provisional: true })
    const input = composer()
    let offset = input?.value.length === snapshot.draft.length ? input.selectionEnd : snapshot.draft.length
    const previous = pendingLayer
    const removed = clearLayerPreview()
    if (removed && previous?.shell === shell && removed.caret < offset) offset -= Math.min(removed.removedLength, offset - removed.caret)
    const before = shell.snapshot
    const beforeLength = before.draft.length
    offset = Math.min(offset, beforeLength)
    if (!shell.insertReference({ source: 'image-factory-layer', ref, label: reference.label, clipboardText: '' },
      { start: offset, end: offset, draftRev: before.draftRev })) return
    const after = shell.snapshot
    const occurrence = after.occurrences.find(item => item.offset === offset && item.ref === ref && isImageLayerPreview(item))
    if (!occurrence) return
    const insertedLength = after.draft.length - beforeLength
    pendingLayer = { reference, shell, occurrenceId: occurrence.occurrenceId, trailingSpace: insertedLength > 1 }
    if (input) win.requestAnimationFrame(() => {
      if (!input.isConnected || shell.snapshot.draftRev !== after.draftRev || input.value.length !== after.draft.length) return
      input.setSelectionRange(offset + insertedLength, offset + insertedLength)
    })
  }
  function confirmLayerPreview(shell) {
    syncLayerPreview()
    const pending = pendingLayer
    if (!pending || pending.shell !== shell) return
    const label = pending.reference.label
    const inserted = shell.updateReferenceOccurrence(pending.occurrenceId, {
      source: 'image-factory-layer', ref: JSON.stringify(pending.reference), label, clipboardText: label,
    })
    if (inserted) pendingLayer = undefined
  }
  // Typing into an already focused composer (including IME and paste) has
  // no pointer event. Confirm before the draft serializes the visible chip.
  const confirmTypedLayer = event => {
    if (!pendingLayer || event.defaultPrevented || !event.inputType?.startsWith('insert') ||
        event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph' || event.target !== composer()) return
    confirmLayerPreview(pendingLayer.shell)
  }
  const cancelPreview = event => { if (event.key === 'Escape') clearLayerPreview() }
  function request(id, sessionId, scope, prompt, uploaded, operation, layers, editSceneId, independent) {
    return new Promise((resolve, reject) => {
      const cleanup = () => { win.clearTimeout(timer); doc.removeEventListener('sherlock:image-factory-prepared', reply) }
      const reply = event => {
        const data = event.detail
        if (data?.id !== id) return
        cleanup()
        if (editSceneId && data.sessionId !== sessionId) reject(Error('当前会话或画布已切换，草稿已保留。'))
        else if (data.error) reject(Error(data.error))
        else resolve(data)
      }
      const timer = win.setTimeout(() => { cleanup(); finish(id); reject(Error('图像画布尚未就绪，请重试。')) }, 12000)
      doc.addEventListener('sherlock:image-factory-prepared', reply)
      signal('prepare', { id, sessionId, scope, prompt, uploaded, region: operation === 'region', cutout: operation === 'cutout', ...(operation === 'inspect' && {inspect:true}), ...(independent && { independent: true }), layers, ...(editSceneId && {editSceneId}) })
    })
  }
  async function prepare(sessionId, content, action) {
    const {parts:withMarks,submission} = previewMarks.bind(content,sessionId)
    if (doc.body.dataset.workspaceSurface === 'app-factory') {
      content=withMarks
      const projectId=doc.body.dataset.appFactoryProject
      if (action || isBoardOnly(sessionId) || factoryChatId() !== sessionId) throw Error('请在当前应用会话中发送。')
      const last = content.findLastIndex(part => part.type === 'text')
      if (last < 0 || !win.dshDesktop?.appFactoryPrepare) throw Error('应用工作区尚未就绪。')
      const prompt = content.filter(part => part.type === 'text').map(part => part.text).join('\n')
      const {id:token,images} = await win.dshDesktop.appFactoryPrepare(sessionId, prompt, ...(submission ? [submission] : []))
      if (doc.body.dataset.workspaceSurface !== 'app-factory' || factoryChatId() !== sessionId ||
          (projectId && doc.body.dataset.appFactoryProject !== projectId)) {
        win.dshDesktop.appFactoryCancel?.(token)
        throw Error('应用画板已切换。')
      }
      const stamped = [...content]
      stamped[last] = {...content[last], text:content[last].text + '\n<odyssey-app-turn id="' + token + '"/>'}
      // Native transport uploads image blocks through the normal attachment service.
      stamped.push(...images)
      return {content:stamped, appTurn:token, previewMarks:submission}
    }
    const { parts, layers, hasInstructions } = bindImageLayerReferences(content)
    const targeted = layers.length > 0
    if (isActive() && tasks.isCreating()) throw Error('正在创建图片任务，输入已保留。')
    if (isActive() && workspaceChange) throw Error('正在切换工作区，输入已保留。')
    if (isActive() && isBoardOnly(sessionId)) throw Error('看板工作区会话尚在打开，输入已保留。')
    if (!isActive() || imageChatId() !== sessionId) {
      if (action || targeted) throw Error('当前会话或画布已切换。')
      return { content }
    }
    if (targeted && !hasInstructions) throw Error('请输入要如何修改引用的图层。')
    content = parts
    const text = content.filter(part => part.type === 'text').map(part => part.text).join('\n')
    if (!text.trim()) return { content }
    const scope = canvasScope()
    const imageCount = content.filter(part => part.type === 'image').length
    const automatic = !action && !targeted && canvasState.current && !!canvasState.sceneId && !canvasState.selected
    if (automatic && canvasState.scope !== scope) throw Error('当前会话或画布已切换，草稿已保留。')
    const skipped = !action && !targeted && skippedCanvases.has(referenceKey(scope, canvasState.sceneId))
    const independent = skipped && /^(?:(?:帮我|请你?|直接|重新|再|另|从头|从零)\s*)*(?:生成|创建|制作|设计|绘制|画一|做一|生图|出图|(?:please )?(?:create|generate|make|draw|design)\b)/iu.test(imageBriefText(text))
    if (skipped && !independent) {
      // Only the preference travels. No scene ID, preview, layers or edit job.
      const next = [...content]
      const index = next.findLastIndex(part => part.type === 'text')
      next[index] = { ...next[index], text: encodePrompt(next[index].text, { operation: 'detached' }) }
      return { content: next }
    }
    let editSceneId, inspect = false
    if (!independent && !action && !imageFactoryNeedsCanvas(text, targeted)) {
      if (targeted || !imageFactoryNeedsCanvas(text, false, true)) {
        if (imageCount || !canvasReadIntent(text, automatic)) return { content }
        inspect = true
      }
      if (!canvasState.current || !canvasState.sceneId) {
        if (canvasLayoutIntent(text) === 'edit') throw Error('请先打开要整理的画布，输入已保留。')
        return { content }
      }
      if (canvasState.scope !== scope) throw Error('当前会话或画布已切换，草稿已保留。')
      editSceneId = canvasState.sceneId
    }
    const id = action?.id ?? win.crypto.randomUUID()
    if (layers.some(layer => layer.scope !== scope)) throw Error('图层属于另一个画板，请重新选择图层。')
    try {
      const response = await request(id, sessionId, scope, text, imageCount > 0, inspect ? 'inspect' : action?.operation, targeted ? layers : undefined, editSceneId, independent)
      if (!isActive() || imageChatId() !== sessionId || canvasScope() !== scope) throw Error('当前会话或画布已切换，草稿已保留。')
      if (independent && (response.reference || response.canvasPreview || response.targetLayers ||
          response.operation !== (imageCount ? 'edit' : 'generate'))) throw Error('当前画板已取消参考，请重试。')
      if (automatic && !independent && skippedCanvases.has(referenceKey(scope, canvasState.sceneId)))
        throw Error('画板参考设置已变化，请重试。')
      if ((action && response.operation !== action.operation) || (editSceneId &&
          (canvasState.scope !== scope || canvasState.sceneId !== editSceneId || !canvasState.current ||
           !(inspect ? response.operation === 'inspect' : ['edit','layer'].includes(response.operation)))))
        throw Error('当前画布已变化，请重试。')
      const { operation, size, width, height, title, reference, canvasPreview, editBounds, targetLayers, wholeCanvas } = response
      if (editSceneId && canvasLayoutIntent(text) === 'edit' && operation === 'layer' &&
          (!wholeCanvas || !canvasPreview)) throw Error('当前画布预览未就绪，输入已保留，请重试。')
      if (inspect && (reference || (targeted ? wholeCanvas || canvasPreview : !wholeCanvas || !canvasPreview)))
        throw Error('当前画布预览未就绪，输入已保留，请重试。')
      if (wholeCanvas && (targeted || operation !== (inspect ? 'inspect' : 'layer') || !targetLayers?.length))
        throw Error('当前海报图层尚未就绪，请重试。')
      if (targeted && (operation !== (inspect ? 'inspect' : 'layer') || targetLayers?.length !== layers.length ||
          targetLayers.some((target, index) => target.key !== layers[index].key))) throw Error('引用的图层已变化，请重新选择。')
      if (reference && imageCount > 3) throw Error('编辑当前画布时，最多可再附加三张参考图。')
      const next = [...content]
      const index = next.findLastIndex(part => part.type === 'text')
      const receiptTitle = title.replace(/[\p{Cc}]/gu, ' ').trim().slice(0, 100) || '画布'
      next[index] = { type: 'text', text: encodePrompt(next[index].text, { id, operation, size, width, height,
        title: receiptTitle, internalReference: !!reference, ...(independent && {independent:true}), editBounds, targetLayers, ...(canvasPreview && {canvasPreview: true}), ...(wholeCanvas && { wholeCanvas: true }) }) }
      if (canvasPreview) next.push({ type: 'image', data: canvasPreview.data, mediaType: canvasPreview.mediaType, name: '画布预览' })
      if (reference) next.push({ type: 'image', data: reference.data, mediaType: reference.mediaType, name: targetLayers?.find(layer => layer.kind === 'image')?.label ?? '当前画布' })
      if (inspect) return { content: next }
      jobs.set(id, { id, sessionId, targetLayers, layoutOnly:wholeCanvas && canvasLayoutIntent(text)==='edit',
        draft: scope === null, timer: win.setTimeout(() => finish(id), 615000) })
      return { content: next, id }
    } catch (error) { finish(id); throw error }
  }
  const promoteDraft = job => {
    if (job.draft && !job.promotion) {
      job.promotion = adopt(job.sessionId).catch(() => {})
      if (draftOwner === job.sessionId) draftOwner = undefined
      tasks.bindDraft(job.sessionId)
      syncSession()
    }
    return job.promotion
  }
  function watch(session, job) {
    const ownership = new WeakMap()
    const owns = content => {
      if (!Array.isArray(content)) return false
      if (!ownership.has(content))
        ownership.set(content, content.some(part => part.type === 'text' && readImageFactoryContext(part.text)?.id === job.id))
      return ownership.get(content)
    }
    if (job.targetLayers) return watchImageLayerJob(session, job, {
      win, owns, active: () => jobs.get(job.id) === job, promote: () => promoteDraft(job), settle: () => finish(job.id),
      deliver(part) {
        const detail = { id: job.id, sessionId: job.sessionId, live: true, ...part }
        const event = new win.CustomEvent('sherlock:image-factory-deliver-layers', { detail, cancelable: !!part.url })
        try { doc.dispatchEvent(event) } finally {
          if (part.url && !event.defaultPrevented) URL.revokeObjectURL(part.url)
        }
      },
    })
    const observe = () => {
      if (jobs.get(job.id) !== job || job.delivering) return
      const { chat, running, queue } = session.getSnapshot()
      if (!chat) return
      const nodes = chat.order.slice(-150).map(key => chat.nodes.get(key)).filter(Boolean)
      const queued = queue?.some(row => owns(row.content))
      job.wasQueued ||= queued
      const startsTurn = row => row.kind === 'user' || row.kind === 'steering'
      const turnIndex = nodes.findIndex(row => startsTurn(row) && owns(row.data?.content))
      job.admitted ||= turnIndex >= 0
      if (job.admitted) void promoteDraft(job)
      const delivered = imageGenerationCalls(nodes, running).find(call => call.state === 'completed' && call.factory?.id === job.id)
      if (delivered) {
        job.delivering = true
        void Promise.all([session.readAttachment(delivered.image.attachmentId), promoteDraft(job)]).then(([result]) => {
          if (jobs.get(job.id) !== job) return
          if (!result.ok) throw Error(result.error.message)
          const bytes = Uint8Array.from(result.value.data)
          const url = URL.createObjectURL(new Blob([bytes], { type: result.value.attachment.mediaType }))
          const sessionTitle = sessions.list.getSnapshot().byId?.[job.sessionId]?.title
          signal('deliver', { id: job.id, sessionId: job.sessionId, sessionTitle, url, revoke: true })
          finish(job.id)
        }).catch(() => finish(job.id))
        return
      }
      if (turnIndex >= 0) {
        const nextTurn = nodes.findIndex((row, index) => index > turnIndex && startsTurn(row))
        const turnNodes = nodes.slice(turnIndex + 1, nextTurn === -1 ? undefined : nextTurn)
        const failed = imageGenerationCalls(turnNodes, running).find(call => call.state === 'failed' || call.state === 'cancelled')
        if (failed?.error) job.error = failed.error
      }
      // The inbox may clear just before its durable turn appears. Allow that handoff,
      // but settle a removed request even while a different turn is still running.
      if (!queued && (job.admitted ? !running : job.wasQueued)) {
        job.idle ??= win.setTimeout(() => { if (!job.delivering) finish(job.id) }, 1500)
      } else {
        win.clearTimeout(job.idle)
        job.idle = undefined
      }
    }
    job.unsubscribe = session.subscribe(observe)
    observe()
  }
  async function prompt(session, content, mode, action) {
    const finishAdmission = tasks.admission(isActive() && imageChatId()===session.sessionId ? canvasScope() ?? session.sessionId : session.sessionId)
    const finishFeedback = beginSubmission(session.sessionId)
    let next
    try {
      try { next = await prepare(session.sessionId, content, action) }
      catch (error) {
        if (content.some(part => part.type === 'text' && imageLayerReferenceParts(part.text).length))
          getInput(session.sessionId)?.notify('error', error.message)
        throw error
      }
      if (next.id) watch(session, jobs.get(next.id))
      const result = await session.prompt(next.content, mode)
      if (result.ok) previewMarks.submitted(next.previewMarks)
      if (!result.ok && next.appTurn) win.dshDesktop.appFactoryCancel?.(next.appTurn)
      finishAdmission(result.ok)
      if (!result.ok && next.id) finish(next.id)
      return result
    } catch (error) { if(next?.appTurn) win.dshDesktop.appFactoryCancel?.(next.appTurn); finishAdmission(false); if (next?.id) finish(next.id); throw error }
    finally { finishFeedback?.() }
  }
  async function submitCanvasAction(event, operation) {
    const { id, prompt: text } = event.detail ?? {}
    if (!isActive() || typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id) ||
        typeof text !== 'string' || !text.trim() || text.length > 3600) return
    event.preventDefault()
    const reply = error => signal(operation === 'region' ? 'comment-result' : 'cutout-result', { id, error })
    const submit = async sessionId => {
      if (!isActive() || imageChatId() !== sessionId) throw Error('当前会话或画布已切换。')
      const session = sessions.binding(sessionId)?.session
      const snapshot = session?.getSnapshot()
      if (!session || !snapshot || snapshot.running || snapshot.queue?.length || snapshot.subagent) throw Error('请等当前对话处理完成后再提交。')
      const result = await send(session, [{ type: 'text', text: text.trim() }], 'queue', { id, operation })
      if (!result?.ok) throw Error(result?.error?.message || '图片请求发送失败，请重试。')
    }
    try {
      const sessionId = imageChatId()
      if (sessionId) await submit(sessionId)
      else {
        const pending = getPending()
        if (!pending) throw Error('对话服务尚未就绪。')
        await pending.submitExternal(submit)
      }
      reply()
    } catch (error) { reply(error.message) }
  }
  function adopt(sessionId) {
    return new Promise((resolve, reject) => {
      const cleanup = () => { win.clearTimeout(timer); doc.removeEventListener('sherlock:image-factory-adopted', reply) }
      const reply = event => {
        if (event.detail?.sessionId !== sessionId) return
        cleanup()
        if (event.detail.error) reject(Error(event.detail.error)); else resolve()
      }
      const timer = win.setTimeout(() => { cleanup(); reject(Error('画布未能绑定到会话，请重试。')) }, 12000)
      doc.addEventListener('sherlock:image-factory-adopted', reply)
      signal('adopt', { sessionId })
    })
  }
  function rebindCanvas(previous, next) {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        win.clearTimeout(timer)
        doc.removeEventListener('sherlock:image-factory-canvas-rebound', reply)
      }
      const reply = ({ detail }) => {
        if (detail?.next !== next) return
        cleanup()
        if (detail.error) reject(Error(detail.error)); else resolve()
      }
      const timer = win.setTimeout(() => { cleanup(); reject(Error('画布未能切换工作区，请重试。')) }, 12000)
      doc.addEventListener('sherlock:image-factory-canvas-rebound', reply)
      signal('rebind-canvas', { previous, next })
    })
  }
  async function switchWorkspace(workspaceId, currentWorkspaceId) {
    if (!isActive() || workspaceChange || state.busy || workspaceId === currentWorkspaceId) return
    const before = currentId(), previous = canvasScope()
    // The picker can close while an async selection is pending. Respect the
    // same canvas ownership and conversation boundary as the rendered control.
    const committed = () => {
      const session = before && sessions.binding(before)?.session?.getSnapshot?.()
      return canvasState.current || !!session?.running || !!session?.chat?.order?.length ||
        (before && win.localStorage?.getItem('sherlock.research.directory-locked.v1:' + before) === 'true')
    }
    if (committed()) return
    const pending = before === undefined ? getPending() : undefined
    const pendingState = pending?.getSnapshot?.()
    if (pendingState?.busy || pendingState?.activating) return
    const source = nativeInput()
    let replacement
    const token = workspaceChange = {}
    const validate = () => {
      if (workspaceChange !== token || !isActive() || currentId() !== before || state.busy || committed() ||
          source?.disposed || source?.snapshot.researchContextPreparing)
        throw Error('当前图片任务已变化，草稿已保留。')
    }
    publishState()
    try {
      const directory = workspaceId === null ? { cwd: await standaloneDirectory() } : { workspaceId }
      validate()
      const id = 'image-task-' + win.crypto.randomUUID()
      replacement = id
      await tasks.registerReplacement(id)
      validate()
      const next = await sessions.create({ sessionId: id, ...directory })
      validate()
      if (next !== id || !sessions.binding(id)) throw Error('工作区会话未能打开，草稿已保留。')
      await rebindCanvas(previous, next)
      validate()
      clearLayerPreview()
      const input = getInput(next)
      const draft = source?.snapshot
      if (!input || input.disposed) throw Error('新会话输入尚未就绪，原输入已保留。')
      if (draft) {
        if (draft.imageIds?.length && !input.addImages([...draft.imageIds])) throw Error('图片未能加入新会话，原输入已保留。')
        const occurrences = draft.occurrences?.map(occurrence => {
          if (occurrence.source !== 'image-factory-layer') return occurrence
          try {
            const reference = readImageLayerReference(occurrence.ref)
            if (reference.scope === previous) return { ...occurrence, ref: JSON.stringify({ ...reference, scope: next }) }
          } catch {}
          return occurrence
        })
        input.restoreDraftState({ ...draft, occurrences })
      }
      if (!tasks.replaceActive(previous, next)) throw Error('当前图片任务已变化，草稿已保留。')
      tasks.projectSelected(workspaceId)
      if (draftOwner === before) draftOwner = undefined
      setTaskView?.(next)
      sessions.open(next)
      if (draft) {
        const galleryDraft = galleryDrafts.get(source)
        if (galleryDraft) galleryDrafts.set(input, galleryDraft)
        source.commitSend([...(draft.imageIds ?? [])], draft.draft)
      }
    } finally {
      if (workspaceChange === token) workspaceChange = undefined
      if (replacement) tasks.releaseReplacement(replacement)
      publishState()
    }
  }
  let publishedScope, intendedCanvas
  function syncSession(force = false, reopen, entry = false) {
    const scope = canvasScope()
    const sessionId = tasks.sync(scope, scope !== null && (scope === reopen || scope === intendedCanvas), entry)
    if (!force && sessionId === publishedScope) return
    publishedScope = sessionId
    signal('session', { sessionId })
  }
  const offHistory = installImageHistoryNavigation({ doc, win, sessions, storage:taskStorage, historyTab:tasks.historyTab, isBoardOnly, viewFor:getTaskView })
  let factorySession = currentId()
  const offSession = sessions.list.subscribe?.(() => {
    const sessionId = currentId()
    if (sessionId !== factorySession && !doc.body.dataset.appFactoryChatSession) {
      factorySession = sessionId
      doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-session-change',{detail:{sessionId}}))
    }
    tasks.observe(); syncSession(); publishState(); syncLayerPreview()
  })
  const reset = () => {
    for (const id of jobs.keys()) finish(id, false)
    skippedCanvases.clear()
    submissions.clear()
    for (const listener of listeners) listener()
    galleryDrafts = new WeakMap()
    clearLayerPreview()
    publishedScope = intendedCanvas = draftOwner = workspaceChange = undefined
    tasks.reset()
  }
  const events = { state: stateChange, 'request-session': event => event.detail?.fresh ? tasks.enterFresh() : syncSession(true, event.detail?.reopen, event.detail?.entry), 'use-prompt': usePrompt, 'reference-layer': referenceLayer, 'reference-clear': () => clearLayerPreview(),
    'restore-new-chat': () => { if (isActive() && currentId()?.startsWith('image-task-')) sessions.clear() },
    comment: event => { void submitCanvasAction(event, 'region') },
    cutout: event => { void submitCanvasAction(event, 'cutout') },
    'focus-chat': focus, reset,
    'canvas-intent': event => { intendedCanvas = event.detail },
    'canvas-intent-ended': event => { if (event.detail === intendedCanvas) intendedCanvas = undefined },
    'task-action': event => {
      const detail = event.detail
      const pending = tasks.action(detail)
      if (detail?.kind !== 'new' || typeof detail.requestId !== 'string' || !/^[a-f0-9-]{36}$/u.test(detail.requestId)) return
      void pending.then(scope => signal('task-created', { requestId: detail.requestId,
        scope: isActive() && canvasScope() === scope ? scope : undefined }))
    }, 'task-title': event => tasks.setTitle(event.detail),
    'retain-research': event => {
      const id = event.detail?.sessionId
      if (id && id === currentId() && doc.body.dataset.sessionWorkspaceSwitch === id) tasks.retainResearch(id)
    },
    'request-task-state': () => tasks.publish(true) }
  for (const [name, handler] of Object.entries(events)) doc.addEventListener('sherlock:image-factory-' + name, handler)
  const surfaceChange = event => {
    if (!isActive()) tasks.leave()
    else if (event.detail?.back) syncSession(true, undefined, true)
    syncLayerPreview()
  }
  doc.addEventListener('sherlock:workspace-surface-change', surfaceChange)
  doc.addEventListener('keydown', cancelPreview, true)
  doc.addEventListener('beforeinput', confirmTypedLayer, true)
  win.addEventListener('sherlock:pending-conversation-created', pendingCreated)
  signal('request-state', {})
  if (archiveTask && taskStorage?.hasCanvas) tasks.load()
  syncSession()
  return {
    previewMarks, beginSubmission, toggleReference, isSubmitting: sessionId => [...submissions.values()].includes(sessionId),
    prompt, fill, focus, switchWorkspace, confirmLayerPreview, clearLayerPreview, action: kind => { if (!tasks.isCreating()) signal('action', { kind }) },
    getSnapshot: () => state, subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
    dispose() {
      previewMarks.dispose()
      offHistory()
      offSession?.()
      doc.removeEventListener('sherlock:workspace-surface-change', surfaceChange)
      doc.removeEventListener('keydown', cancelPreview, true)
      doc.removeEventListener('beforeinput', confirmTypedLayer, true)
      win.removeEventListener('sherlock:pending-conversation-created', pendingCreated)
      reset()
      for (const [name, handler] of Object.entries(events)) doc.removeEventListener('sherlock:image-factory-' + name, handler)
      listeners.clear()
    },
  }
}

export function imageFactoryDisplayContent(content, context = imageFactoryContentContext(content)) {
  if (!Array.isArray(content)) return content
  if (!context) {
    if (!content.some(part=>part.type==='text' && part.text.includes('<odyssey-app-turn id="'))) return content
    return content.map(part=>part.type==='text'?{...part,text:part.text.replace(/\n<odyssey-app-turn id="[a-f0-9-]{36}"\/>$/u,'')}:part)
  }
  const internalCount = Number(context.internalReference) + Number(context.canvasPreview === true)
  const imageIndices = content.map((part, index) => part.type === 'image' ? index : -1).filter(index => index >= 0)
  const firstInternal = internalCount > 0 ? imageIndices.at(-internalCount) : undefined
  return content.filter((part, index) => part.type !== 'image' || firstInternal === undefined || index < firstInternal).map(part =>
    part.type === 'text' ? { ...part, text: stripImageFactoryContext(part.text) + (readImageFactoryContext(part.text)?.targetLayer ? '\n\n〔图层 ' + JSON.stringify(context.targetLayer.label) + '〕' : '') } : part)
}

function imageFactoryContentContext(content) {
  return Array.isArray(content) ? content.map(part => part.type === 'text' ? readImageFactoryContext(part.text) : undefined).find(Boolean) : undefined
}

export function imageFactoryQueueRow(row) {
  const context = imageFactoryContentContext(row.content)
  if (!context) {
    const visible = imageFactoryDisplayContent(row.content)
    if (visible === row.content) return row
    const preview = visible.filter(part=>part.type==='text').map(part=>part.text).join(' ')
    return {...row,text:null,preview}
  }
  const { text: _original, ...imageFactoryQueueContext } = context
  const visible = imageFactoryDisplayContent(row.content, context)
  const preview = Array.from(visible.map(part => part.type === 'text' ? part.text : '[' + part.type + ']')
    .join(' ').replace(/\s+/g, ' ').trim())
  const text = row.text === null ? null : visible.filter(part => part.type === 'text').map(part => part.text).join('')
  return { ...row, text, preview: preview.slice(0, 200).join('') + (preview.length > 200 ? '…' : ''), imageFactoryQueueContext }
}

function imageFactoryQueueEditContent(row, text, serialize) {
  if (row?.imageFactoryQueueContext && row.text !== null) {
    const context = row.imageFactoryQueueContext
    const label = context.targetLayer && '\n\n〔图层 ' + JSON.stringify(context.targetLayer.label) + '〕'
    const updated = label && text.endsWith(label) ? text.slice(0, -label.length) : text
    return [{ type: 'text', text: imageFactoryPrompt(updated, context) }, ...(row.content ?? []).filter(part => part.type !== 'text')]
  }
  return canvasQueueEditContent(row, text, serialize)
}

function eworkImageFactoryWelcomeCopy(current,en) {
  return current
    ? (en ? ['Edit the current image', 'Describe a change, add a reference, or select a region on the canvas.', 'Improve this image', 'Replace the image']
      : ['编辑当前图片', '描述想改的内容，可以附上参考图，也可以框选画布上的局部。', '优化这张图片', '换一张图片'])
    : (en ? ['Create an image or poster', 'Describe the picture you want. You can include the aspect ratio or add a reference image.', 'Make an event poster', 'Import an image']
      : ['开始做图', '描述想做的图片，可以直接写出画面比例，也可以附上参考图。', '制作活动海报', '导入图片'])
}

function EWorkImageFactoryWelcome() {
  const app = eworkImageFactory
  const state = react.useSyncExternalStore(app?.subscribe ?? (() => () => {}), app?.getSnapshot ?? (() => imageFactoryEmpty), () => imageFactoryEmpty)
  const en = react.useSyncExternalStore(subscribeEWorkModeLocale, eworkModeLocale, eworkModeLocale) === 'en'
  const labels = eworkImageFactoryWelcomeCopy(state.current,en)
  const prompt = state.current
    ? (en ? 'Improve the light and contrast of the current image. Keep the composition, existing lettering, and canvas dimensions.'
      : '优化当前图片的亮度与对比度，保留构图、原有文字和画布尺寸。')
    : (en ? 'Create a Weekend Coffee Market poster for November 21–22. Use a warm brown palette and cream typography.'
      : '做一张「周末咖啡市集」海报，活动为 11 月 21–22 日。用暖棕色和奶油白标题，右下放一杯咖啡。')
  const h = react.createElement
  const icon = name => h('i', { className: 'if-symbol', 'data-if-welcome-icon': name, 'aria-hidden': true })
  return h('div', { className: 'ew-sheet-welcome', 'data-mode-welcome': 'image-factory' },
    h('div', { className: 'ew-sheet-welcome-content' }, h('h2', null, labels[0]), h('p', null, labels[1]),
      h('div', { className: 'ew-sheet-welcome-actions' },
        h('button', { className: 'ew-sheet-welcome-action', type: 'button', disabled: state.busy, onClick: () => app?.fill(prompt) },
          icon(state.current ? 'adjust' : 'spark'), h('span', null, labels[2])),
        h('button', { className: 'ew-sheet-welcome-action', type: 'button', disabled: state.busy, onClick: () => app?.action('import') },
          icon(state.current ? 'image' : 'upload'), h('span', null, labels[3])))))
}

export const imageFactoryNativeSource = `
const imageFactoryEmpty={current:false,busy:false,creating:false};
let eworkImageFactory;
${readFactoryMarkTarget.toString()}
${factoryMarkLocatorKey.toString()}
${factoryMarkLabel.toString()}
${factoryMarkReferenceCodec.toString()}
${factoryMarkMessageParts.toString()}
${renderFactoryMarkPin.toString()}
${installFactoryPreviewMarkReferences.toString()}
${readImageFactoryContext.toString()}
${stripImageFactoryContext.toString()}
${imageFactoryPrompt.toString()}
${createImageFactoryTasks.toString()}
${installImageHistoryNavigation.toString()}
${imageBriefText.toString()}
${canvasLayoutIntent.toString()}
${canvasReadIntent.toString()}
${imageFactoryNeedsCanvas.toString()}
${imageLayerReferenceCodec.toString()}
${imageLayerReferenceParts.toString()}
${readImageLayerReference.toString()}
${isImageLayerPreview.toString()}
${bindImageLayerReferences.toString()}
${readImageLayerReceipts.toString()}
${watchImageLayerJob.toString()}
${imageFactoryDisplayContent.toString()}
${imageFactoryContentContext.toString()}
${imageFactoryQueueRow.toString()}
${imageFactoryQueueEditContent.toString()}
${eworkImageFactoryWelcomeCopy.toString()}
${EWorkImageFactoryWelcome.toString()}
`
