import { readImageFactoryContext as readContext } from '../../packages/dsh-research-task-runtime/image-factory-context.js'
import { readImageLayerReceipts as readLayerReceipts } from './image-factory-layer-references.mjs'
import { imageGenerationCalls as readImageCalls } from './image-generation-client.mjs'

// The production patch installs these existing parsers in the same scope.
const readImageFactoryContext = readContext
const readImageLayerReceipts = readLayerReceipts
const imageGenerationCalls = readImageCalls

// A model reply can fail after its tools returned. Only describe the results of
// this native image request. "complete" applies to the verifiable tool work.
export function imageTaskDeliveryStatus(chat, errorKey) {
  const error = chat?.nodes?.get(errorKey)
  if (error?.kind !== 'turn-error' || !Number.isSafeInteger(error.data?.turn)) return null
  const { code, turn, message } = error.data
  const modelError = ['EMPTY_RESPONSE', 'TIMEOUT', 'TRANSPORT', 'MODEL_RECONNECT_EXHAUSTED',
    'HOSTED_AI_STREAM_INTERRUPTED', 'HOSTED_AI_UPSTREAM', 'HOSTED_AI_UPSTREAM_TIMEOUT', 'HOSTED_AI_UPSTREAM_BEFORE_OUTPUT'].includes(code)
  if (!modelError && !(code === 'SERVER' && /\bHOSTED_AI_UPSTREAM(?:_TIMEOUT|_BEFORE_OUTPUT)?\b/.test(message ?? ''))) return null

  // Historic notices are also subscribed while later turns stream. The raw
  // node store is mutable; recheck the immutable rows used for this verdict
  // before reusing it, even if hydration preserved the same order and keys.
  const cache = imageTaskDeliveryStatus.memo ??= new WeakMap()
  const previous = cache.get(error)
  const { order, nodes } = chat
  let index = previous?.index
  if (order[index] !== errorKey) {
    // order is sorted by anchorSeq (keys break ties). Jump to the end of this
    // turn even when checking a historic error in a long chat on first mount.
    let low = 0, high = order.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (nodes.get(order[mid])?.anchorSeq < error.anchorSeq) low = mid + 1
      else high = mid
    }
    index = low
    while (index < order.length && order[index] !== errorKey && nodes.get(order[index])?.anchorSeq === error.anchorSeq) index++
    if (order[index] !== errorKey) return null
  }
  let user
  const rows = []
  // A user/message may precede turn/start and therefore have a session-level
  // location. Never look past another human message or another numbered turn.
  for (let i = index - 1; i >= 0; i--) {
    const row = nodes.get(order[i])
    if (!row) continue
    const rowTurn = row.location?.turn?.turn ?? row.data?.turn
    if ((rowTurn !== undefined && rowTurn !== turn) || row.kind === 'turn-error') break
    if (row.kind === 'user' || row.kind === 'steering') { user = row; break }
    if (rowTurn === turn && (row.kind === 'tool-call' || row.kind === 'assistant-step')) rows.push(row)
  }
  if (previous && previous.user === user && previous.rows.length === rows.length && rows.every((row, at) => row === previous.rows[at]))
    return previous.verdict
  const record = { index, user, rows, verdict: null }
  cache.set(error, record)
  if (user?.data?.source?.kind !== 'user' || user.data.source.clientMode !== 'image') return null
  const context = user.data.content?.filter(part => part.type === 'text').map(part => readImageFactoryContext(part.text)).find(Boolean)
  if (!context) return null

  const targets = context.targetLayers ?? (context.targetLayer ? [{ key: 1, ...context.targetLayer }] : [])
  const editable = new Set(targets.filter(layer => layer.kind !== 'image').map(layer => layer.key))
  const imageTarget = targets.find(layer => layer.kind === 'image')
  const layers = new Set(), images = new Set(), confirmedCalls = new Set(), requestedCalls = new Set()
  let unfinished = false, concludingImage = false
  function visit(call, nested = false) {
    if (!call) { unfinished = true; return }
    const { callId } = call
    if (call.kind !== 'tool-result' || call.isError !== false || call.error || !callId) {
      unfinished = true
    } else {
      confirmedCalls.add(callId)
      const name = call.call?.name
      // Feed just this direct or Code Mode result to the native delivery parser.
      const node = { kind: 'tool-call', data: { root: { ...call, subCalls: [] } } }
      if (name === 'image_edit_layer') {
        const edits = readImageLayerReceipts([node], context.id)
        if (!edits.size) unfinished = true
        for (const [target, patch] of edits) {
          if (!editable.has(target) || !Object.keys(patch).length) unfinished = true
          else layers.add(target)
        }
      } else if (name === 'image_generate') {
        const [result] = imageGenerationCalls([node], false)
        const expectedTarget = context.targetLayers ? imageTarget?.key : undefined
        const attachmentId = result?.image?.attachmentId
        if (result?.state !== 'completed' || typeof attachmentId !== 'string' || !attachmentId || result.factory?.id !== context.id ||
            result.factory.operation !== context.operation || result.factory.layerTarget !== expectedTarget ||
            context.operation === 'layer' && !imageTarget) {
          unfinished = true
        } else {
          images.add(attachmentId)
          try {
            const args = JSON.parse(call.call.argsRaw)
            if (args.continue_after_delivery === true) unfinished = true
            else if (!nested && typeof args.prompt === 'string') concludingImage = true
          } catch { unfinished = true }
        }
      } else if (!name) unfinished = true
    }
    for (const child of call.subCalls ?? []) visit(child, true)
  }

  for (const row of rows) {
    if (row.kind === 'tool-call') visit(row.data?.root)
    if (row.kind === 'assistant-step') {
      for (const block of row.data?.blocks ?? []) if (block.kind === 'tool-call') requestedCalls.add(block.callId)
    }
  }
  if (!layers.size && !images.size) return null
  if ([...requestedCalls].some(id => !confirmedCalls.has(id))) unfinished = true
  // Explicit layer references enumerate the required targets. Whole-canvas
  // context lists the whole template, including decorations that need no edit.
  const covered = context.wholeCanvas && targets.length > 1 ? layers.size > 0 && (!imageTarget || images.size > 0) :
    targets.length ? targets.every(layer => layer.kind === 'image' ? images.size > 0 : layers.has(layer.key)) : concludingImage
  record.verdict = { complete: !unfinished && covered, layerCount: layers.size, imageCount: images.size }
  return record.verdict
}
