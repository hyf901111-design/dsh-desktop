import { parseStreamingJson } from '@earendil-works/pi-ai'

const operationPhase = {
  save: 'writing', patch: 'patching', read_source: 'reading', repository: 'repository',
  import: 'importing', deploy: 'building', observe: 'observing', click: 'testing', input: 'testing', select: 'testing'
}

// Only project the incoming tool argument that is actually source. In particular,
// model reasoning, ordinary replies, patch search strings and input assets stay off this channel.
export function factoryGenerationProgress(send) {
  const calls = new Map()
  let timer, latest, previous, continuing=false, reasoningUpdates=0, lastReported=0
  function publish(value) {
    if (value.phase === previous?.phase && value.source === previous.source && value.kind === previous.kind && value.modelUpdates === previous.modelUpdates) return
    previous = value
    send(value)
  }
  function phase(phase) { publish({phase}) }
  function show(call) {
    if (!call || typeof call.raw !== 'string' || !['app_factory','run_code'].includes(call.name)) return
    const args = parseStreamingJson(call.raw)
    if (!args || typeof args !== 'object') return
    let kind, source
    if (call.name === 'run_code') { kind = 'script'; source = args.code }
    else if (args.op === 'save') { kind = 'html'; source = args.html }
    else if (args.op === 'patch') {
      kind = 'patch'
      source = Array.isArray(args.edits) ? args.edits.findLast(edit => typeof edit?.replace === 'string' && edit.replace)?.replace : undefined
    }
    const stage = call.name === 'run_code' ? 'scripting' : Object.hasOwn(operationPhase,args.op) ? operationPhase[args.op] : 'tool'
    if (typeof source === 'string' && source.length) publish({phase:stage,kind,source:source.slice(-4200)})
    else phase(stage)
  }
  // Parsing once per display update bounds the cost of long, token-by-token HTML.
  function flush() { clearTimeout(timer); timer = undefined; show(latest); latest = undefined }
  function reset() { clearTimeout(timer); timer = latest = undefined; calls.clear() }
  function chunk(value) {
    if (value?.type === 'reasoning-delta' && value.text) {
      reasoningUpdates++
      const now=Date.now()
      if (reasoningUpdates===1 || now-lastReported>=2000) {
        lastReported=now
        publish({phase:continuing?'continuing':'thinking',modelUpdates:reasoningUpdates})
      }
      return
    }
    if (['text-delta','tool-call-delta','block-end'].includes(value?.type) && value.block?.type !== 'reasoning') continuing=false
    if (value?.type === 'text-delta' && value.text) { phase('replying'); return }
    if (value?.type === 'block-end' && value.block?.type === 'tool-call') {
      const {name,arguments:raw} = value.block
      calls.delete(value.index)
      latest = {name,raw}
      flush()
    } else if (value?.type === 'tool-call-delta') {
      let call = calls.get(value.index)
      if (!call || (call.id && value.id && call.id !== value.id)) {
        call = {id:value.id, name:'', raw:''}
        calls.set(value.index,call)
      }
      if (value.id) call.id = value.id
      if (value.name) call.name = value.name
      if (typeof value.argumentsDelta !== 'string') return
      if (call.raw.length + value.argumentsDelta.length > 550000) { call.oversize = true; return }
      if (call.oversize) return
      call.raw += value.argumentsDelta
      latest = call
      timer ??= setTimeout(flush,80)
    }
  }
  return { chunk, phase, start(recovering=false) { reset(); reasoningUpdates=0; lastReported=0; continuing=recovering; phase(continuing?'continuing':'model') }, operation(op) { flush(); phase(operationPhase[op] ?? 'tool') }, dispose:reset }
}
