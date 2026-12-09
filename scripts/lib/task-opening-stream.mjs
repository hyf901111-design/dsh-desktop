// A no-tool opening should contain a public introduction. Some compatible
// providers serialize their internal call envelope as ordinary text instead.
export function taskOpeningText(componentOpening = false, onSource, dsmlOnly = false) {
  const callHeader = '<||DSML||calls>'
  const asciiStart = '<|tool_call_start|>'
  const asciiName = /^<\|tool_call_start\|>[a-zA-Z_][a-zA-Z0-9_.:-]{0,127}<\|tool_call_end\|>(?:\r?\n)?$/u
  const argumentsStart = '<|tool_call_argument_start|>'
  let prefix = '', atLineStart = true, fence = '', hidden = false
  return {
    get hidden() { return hidden },
    read(text, final = false) {
      if (hidden) return ''
      let output = ''
      const lines = (prefix + text).split(/(?<=\n)/u)
      prefix = ''
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        const complete = line.endsWith('\n')
        if (atLineStart) {
          // Four-space code and quoted/inline examples cannot be protocol.
          const head = line.replace(/^ {0,3}/u, '')
          // The paired ASCII control lines can straddle arbitrary deltas.
          // Keep a lone literal header when the following text is ordinary prose.
          if (!dsmlOnly && !fence && (asciiStart.startsWith(head) || head.startsWith(asciiStart)) && head.length <= 172) {
            if (!complete && !final) {
              prefix = line
              break
            }
            if (final && !complete && head.startsWith('<|tool_call_') && asciiStart.startsWith(head)) {
              hidden = true
              break
            }
            if (asciiName.test(head)) {
              const next = (lines[i + 1] ?? '').replace(/^ {0,3}/u,'')
              if (next.startsWith(argumentsStart) || final && argumentsStart.startsWith(next)) {
                hidden = true
                break
              }
              if (!final && argumentsStart.startsWith(next)) {
                prefix = lines.slice(i).join('')
                break
              }
            }
          }
          const delimiter = /^(`{3,}|~{3,})/u.exec(head)?.[1]
          if (componentOpening) {
            const lower=head.toLowerCase()
            const starts=['<!doctype html','<html','<head','<body','<table','<div','<svg','<section','<style','<script']
            if (delimiter || starts.some(tag=>lower.startsWith(tag) && /^[\s/>]/u.test(lower.slice(tag.length)))) {
              hidden = true
              onSource?.()
              break
            }
            if (!complete && !final && lower.startsWith('<') && starts.some(tag=>tag.startsWith(lower))) {
              prefix=line
              break
            }
          }
          // Compatible endpoints emit both full-width and ASCII delimiters, sometimes spaced.
          const header = head.startsWith('<') ? head.slice(0, 64).replace(/[ \t]/gu, '').replace(/｜/gu, '|') : head
          const unfinishedDelimiter = /^[`~]+$/u.test(head)
          if (!complete && !final && (!head || unfinishedDelimiter ||
              !fence && head.length < 64 && header !== callHeader && callHeader.startsWith(header))) {
            prefix = line
            break
          }
          if (fence) {
            if (delimiter?.startsWith(fence) && head.slice(delimiter.length).trim() === '') fence = ''
          } else if (delimiter) {
            fence = delimiter
          } else if (header.startsWith(callHeader) || final && header.startsWith('<||DSML||') && callHeader.startsWith(header)) {
            hidden = true
            break
          }
        }
        output += line
        atLineStart = complete
      }
      return output
    },
  }
}

export async function* publicTaskOpeningStream(stream, componentOpening = false, onSource, onExecutionProtocol) {
  const blocks = new Map()
  let edited = false, protocolIndex
  for await (const chunk of stream) {
    if (!onExecutionProtocol && (chunk.type === 'reasoning-delta' || chunk.type === 'tool-call-delta' ||
        chunk.type === 'block-start' && ['reasoning','tool-call'].includes(chunk.blockType) ||
        chunk.type === 'block-end' && ['reasoning','tool-call'].includes(chunk.block.type))) {
      edited = true
      continue
    }
    if (chunk.type === 'text-delta') {
      if (protocolIndex !== undefined) continue
      if (!blocks.has(chunk.index)) blocks.set(chunk.index, taskOpeningText(componentOpening,onSource,Boolean(onExecutionProtocol)))
      const state = blocks.get(chunk.index)
      const text = state.read(chunk.text)
      if (state.hidden) { edited = true; protocolIndex = chunk.index }
      if (text) yield {...chunk, text}
      continue
    }
    if (chunk.type === 'block-end' && chunk.block.type === 'text') {
      if (protocolIndex !== undefined && protocolIndex !== chunk.index) continue
      const open = blocks.get(chunk.index)
      const suffix = open?.read('', true)
      if (suffix) yield {type:'text-delta', index:chunk.index, text:suffix}
      blocks.delete(chunk.index)
      // The SDK treats block-end as authoritative, including snapshot-only streams.
      const final = taskOpeningText(componentOpening,onSource,Boolean(onExecutionProtocol))
      const text = final.read(chunk.block.text, true)
      if (final.hidden) { edited = true; protocolIndex = chunk.index }
      yield {...chunk, block:{...chunk.block, text}}
      continue
    }
    if (chunk.type === 'finish') {
      for (const [index, state] of blocks) {
        const suffix = state.read('', true)
        if (state.hidden) edited = true
        if (suffix && (protocolIndex === undefined || protocolIndex === index)) yield {type:'text-delta', index, text:suffix}
      }
      blocks.clear()
      if (edited) onExecutionProtocol?.()
      if (edited && chunk.replayState !== undefined) {
        const {replayState, ...finish} = chunk
        yield finish
        continue
      }
    }
    yield chunk
  }
}

// A text envelope is never an authorization to dispatch its arguments. Give the
// selected adapter one new generation with its original tools and permissions.
export function toolExecutionStream(llm, prepared, request, retry, onProtocol, mark, freeze) {
  let next = request
  if (retry) {
    const instruction = request.tools?.length
      ? 'Continue the task using structured tool calls from the available tools.'
      : 'No tools are available. Answer from the available information and explain what is missing if needed.'
    const hint = 'The previous reply printed a tool envelope without a tool receipt. '+instruction+' Do not repeat the introduction or print the call as text.'
    // Some routes treat a trailing assistant message as a completion prefix.
    // Replay the task boundary, without the discarded model attempt.
    const messages = request.messages.at(-1)?.role === 'assistant' ? request.messages.slice(0,-1) : request.messages
    next = mark(freeze({...request, messages, system:[request.system,hint].filter(Boolean).join('\n\n')}))
  }
  const stream = prepared?.stream(next) ?? llm.stream(next)
  const user = request.messages.findLast(message => message.role === 'user' && message.source?.kind === 'user')
  // Quoted, inline and fenced protocol syntax already passes the text filter.
  // Also preserve literal, unquoted examples when the user asked about the format.
  if (user?.content.some(block => block.type === 'text' &&
      /(?:DSML|工具(?:调用)?协议|tool[- ]call(?:ing)? (?:format|protocol|syntax))/iu.test(block.text) &&
      /(?:解释|示例|举例|格式|原样|explain|example|literal|verbatim|format)/iu.test(block.text))) return stream
  return publicTaskOpeningStream(stream, false, undefined, onProtocol)
}

// prepareCall binds both the adapter and the exact call configuration. The
// opening gets its own capped call; execution keeps the selected model budget.
export async function* taskOpeningAttempts(llm, prepared, request, signal, mark, freeze) {
  // These hosted routes bill private reasoning against the public output cap.
  const hostedFlash = request.provider === 'ework-ark' && request.model === 'deepseek-v4.1-flash'
  const hostedKimi = request.provider === 'ework-ark' && request.model === 'kimi-k3.1-pro'
  const firstBudget = hostedFlash || hostedKimi ? 1024 : 384
  const limit = request.maxTokens ?? (hostedFlash ? 2048 : firstBudget)
  const budgets = [Math.min(limit,firstBudget)]
  if (hostedFlash && limit > 1024) budgets.push(Math.min(limit,2048))
  const usage = {}
  for (const [attempt,maxTokens] of budgets.entries()) {
    const capped = prepared && (request.maxTokens === maxTokens ? prepared :
      await llm.prepareCall({...prepared.config, maxTokens}, signal))
    signal.throwIfAborted()
    const opening = request.maxTokens === maxTokens ? request : mark(freeze({...request,maxTokens,...capped?.config}))
    let draftedSource = false
    const stream = publicTaskOpeningStream(capped?.stream(opening) ?? llm.stream(opening),
      request[Symbol.for('ework.native-component-opening')] === true, () => { draftedSource = true })
    let publicText = false
    const pending = []
    for await (const chunk of stream) {
      if (chunk.type === 'usage') {
        for (const [key,value] of Object.entries(chunk.usage)) {
          if (typeof value === 'number') usage[key] = (usage[key] ?? 0) + value
        }
      } else if (chunk.type === 'finish') {
        // Only retry actual token exhaustion with zero words. Never repeat a
        // public introduction, transport error or cancelled request.
        if (chunk.reason.kind === 'max-tokens' && !publicText && !draftedSource && attempt + 1 < budgets.length) break
        if (Object.keys(usage).length) yield {type:'usage',usage}
        yield chunk
        return
      } else if (publicText) {
        yield chunk
      } else {
        pending.push(chunk)
        const words = chunk.type === 'text-delta' ? chunk.text :
          chunk.type === 'block-end' && chunk.block.type === 'text' ? chunk.block.text : ''
        if (words?.trim()) {
          publicText = true
          yield* pending
          pending.length = 0
        }
      }
    }
  }
}

export function boundedTaskOpeningStream(llm, prepared, request, signal, mark, freeze) {
  // The paid Kimi route can spend the whole first call reasoning silently.
  // Give it room for a sentence, then let the real task proceed on a slow call.
  if (request.provider === 'ework-ark' && request.model === 'kimi-k3.1-pro')
    return boundedTaskFindingStream(llm,prepared,request,signal,mark,freeze,22000)
  return taskOpeningAttempts(llm,prepared,request,signal,mark,freeze)
}

// A progress paragraph is optional. A slow provider must not delay the
// underlying edit indefinitely or leave a half sentence in the conversation.
export async function* boundedTaskFindingStream(llm, prepared, request, signal, mark, freeze, timeoutMs = 16000) {
  const controller = new AbortController()
  const deadline = AbortSignal.any([signal,controller.signal])
  const timer = setTimeout(() => controller.abort(),timeoutMs)
  let onAbort
  const aborted = new Promise((_,reject) => {
    onAbort = () => reject(deadline.reason)
    deadline.addEventListener('abort',onAbort,{once:true})
  })
  async function collect() {
    deadline.throwIfAborted()
    let config = prepared?.config
    if (prepared && llm.resolveModelInfo) {
      const info = await llm.resolveModelInfo(request.provider,request.model,deadline)
      const effort = ['minimal','low'].find(id => info.reasoning?.efforts?.some(option => option.id===id))
      if (effort && effort!==config.reasoningEffort) {
        prepared = await llm.prepareCall({...config,reasoningEffort:effort},deadline)
        config = prepared.config
      }
    }
    const scoped = mark(freeze({...request,...config,signal:deadline}))
    const chunks = []
    for await (const chunk of taskOpeningAttempts(llm,prepared,scoped,deadline,mark,freeze)) {
      deadline.throwIfAborted()
      if (chunk.type==='finish' && chunk.reason.kind!=='stop') throw Error('Optional finding did not finish')
      chunks.push(chunk)
    }
    return chunks
  }
  try {
    const chunks = await Promise.race([collect(),aborted])
    signal.throwIfAborted()
    yield* chunks
  } finally {
    clearTimeout(timer)
    deadline.removeEventListener('abort',onAbort)
  }
}
