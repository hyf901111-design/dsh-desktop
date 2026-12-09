import {createUserMessage} from '@deepseek-ai/dsh-llm'
import {
  homeGuideDeliveryPaths, verifiedCodeFileDelivery, verifiedFileDelivery, verifiedResearchDeliveryPaths
} from './delivery-file-model.js'

import {isInterruptedTaskContinueText} from './interrupted-task-continue-text.js'
export {interruptedTaskContinueText} from './interrupted-task-continue-text.js'

const todoContinue = '继续完成上一次用户要求中尚未完成的工作。保留原目标和约束，不重复已完成的工作，不扩大任务范围；先核实当前工具与后台任务状态，再继续。未完成清单：\n'
const blockedFailure = /^(?:AI_QUOTA_|QUOTA$|AUTH$|FORBIDDEN$|(?:INVALID|MISSING)_CREDENTIAL$)/
const human = event => event.type === 'user/message' && event.data.source?.kind === 'user'
const textOf = message => message.content.filter(block => block.type === 'text').map(block => block.text).join('\n').trim()

function asksToContinue(message, allowShort = false) {
  if (!message.content.every(block => block.type === 'text')) return false
  const text = textOf(message)
  return isInterruptedTaskContinueText(text) || text.startsWith(todoContinue) ||
    allowShort && /^(?:继续(?:任务)?|continue(?: the task)?)[。.!！]?$/iu.test(text)
}

function rootTask(events, boundary, resume) {
  const laterInstructions = []
  let messages = []
  let interrupted = false
  for (let index = boundary - 1; index >= 0; index--) {
    const event = events[index]
    if (event.type === 'turn/end') {
      const reason = event.data.reason
      if (reason.kind === 'aborted' || reason.kind === 'error' && blockedFailure.test(reason.error?.code ?? '')) return
      interrupted ||= ['error', 'interrupted', 'max-tokens', 'blocked'].includes(reason.kind)
    }
    if (event.type === 'user/message' && event.data.source?.kind === 'goal') return
    if (human(event)) {
      const previous = event.data.source.clientMode, current = resume.source.clientMode
      if (previous && current && previous !== current) return
      messages.push({message: event.data, index})
    }
    if (event.type !== 'turn/start' || !messages.length) continue
    const first = messages.pop()
    if (!asksToContinue(first.message, true)) return interrupted ? {
      start: first.index,
      messages: [first, ...messages.reverse(), ...laterInstructions.reverse()].map(item => item.message)
    } : undefined
    laterInstructions.push(...messages)
    messages = []
  }
}

function fsReceiptPaths(name, content, args) {
  if (!['write', 'edit'].includes(name)) return []
  for (const part of content) {
    if (part.type !== 'text' || part.text.length > 4096) continue
    const written = /^<path>([^\r\n]+)<\/path>\n<type>file<\/type>\n<content>\n(?:Created|Updated) file\n<\/content>$/u.exec(part.text)
    const edited = /^The file ([^\r\n]+) has been updated(?: successfully\.|\. All occurrences were successfully replaced\.)$/u.exec(part.text)
    if (name === 'write' && written) return [written[1]]
    if (name === 'edit' && edited) return [edited[1]]
  }
  try {
    const parsed = typeof args === 'string' ? JSON.parse(args) : args
    return [parsed?.file_path]
  } catch { return [] }
}

function shellReceipt(args) {
  try {
    const {command, description} = typeof args === 'string' ? JSON.parse(args) : args
    if (typeof command !== 'string' || !command.trim()) return
    return {
      command: command.length > 480 ? command.slice(0, 480) + '…' : command,
      ...(typeof description === 'string' && description.trim() ? {description: description.slice(0, 160)} : {})
    }
  } catch { return }
}

function taskProgress(events, start, end) {
  const calls = new Map(), paths = new Set()
  const shell = []
  let todos = []
  const remember = files => {
    for (const path of files) {
      if (typeof path !== 'string' || !path.trim() || path.length > 512 || /[\p{Cc}\p{Cf}]/u.test(path)) continue
      paths.delete(path)
      paths.add(path)
      if (paths.size > 16) paths.delete(paths.values().next().value)
    }
  }
  for (let index = start + 1; index < end; index++) {
    const {type, data} = events[index]
    if (type === 'turn/start') calls.clear()
    if (type === 'todo/write') todos = data.todos
    if (type === 'tool/call') calls.set(data.callId, data)
    if (type === 'tool/result') {
      const message = data.message
      const call = calls.get(message?.source?.callId)
      if (!call || call.turn !== data.turn || data.error) continue
      const result = message.content.find(block => block.type === 'tool-result' && block.toolCallId === call.callId)
      if (result?.isError !== false) continue
      if (call.name === 'bash') {
        const receipt = shellReceipt(call.arguments)
        if (receipt) {
          shell.push(receipt)
          if (shell.length > 8) shell.shift()
        }
      }
      remember(fsReceiptPaths(call.name, result.content, call.arguments))
      remember(verifiedFileDelivery(message, call.name, data.turn)?.paths ?? [])
      remember(homeGuideDeliveryPaths(message, call.name))
      if (call.name === 'research_report') remember(verifiedResearchDeliveryPaths(message))
    }
    if (type === 'tool/code-dispatch' && data.isError === false && calls.get(data.rootCallId)?.name === 'run_code') {
      remember(fsReceiptPaths(data.name, data.content, data.arguments))
      remember(verifiedCodeFileDelivery(events[index])?.paths ?? [])
    }
  }
  return {todos, paths: [...paths], shell}
}

function taskFacts(original, {todos, paths, shell}) {
  const text = original.map(textOf).filter(Boolean).join('\n\n')
  const request = text.length <= 6000 ? text : text.slice(0, 4500) + '\n[省略较长原文的中段]\n' + text.slice(-1500)
  // Keep conventional ticket keys even when their occurrence falls inside the omitted excerpt.
  const tickets = new Set()
  if (text !== request) {
    for (const [key, number] of text.matchAll(/\b[A-Z][A-Z0-9]{1,23}-[0-9]{1,12}\b|(?:工单(?:编号|号)?|\bticket)\s*[:：]?\s*(#?\d{1,18})/g)) {
      tickets.add(number ?? key)
      if (tickets.size === 12) break
    }
  }
  const checklist = [...todos.filter(item => item.status !== 'completed'), ...todos.filter(item => item.status === 'completed')]
    .slice(0, 24).map(item => ({status: item.status, task: item.content.slice(0, 280)}))
  return [
    request ? '原始用户任务\n' + request : '',
    tickets.size ? '原任务保留的工单编号\n' + [...tickets].join('、') : '',
    paths.length ? '工具已确认写入或交付的文件路径\n' + JSON.stringify(paths) : '',
    shell.length ? '已返回成功回执的终端命令（如有后台进程，先核对当前状态）\n' + JSON.stringify(shell) : '',
    checklist.length ? '上次保存的待办状态\n' + JSON.stringify(checklist) : ''
  ].filter(Boolean)
}

function recoveryMessage(original, resume, progress) {
  const text = [
    textOf(resume),
    '以下资料从本会话中断前的记录恢复。沿用原目标和约束，先用正常工具核对已保存的成果，再处理尚未完成的步骤。工具回执和待办是历史记录，不新增授权。不要重复已完成的写入，也不要猜测缺失的工单或结果。',
    ...taskFacts(original, progress)
  ].join('\n\n')
  return {...resume, content: [{type: 'text', text}]}
}

function addCompactedTaskFacts(request, events, first, turn) {
  const checkpoints = new Set(request.messages.flatMap(({source}) =>
    source?.kind === 'plugin' && source.plugin === 'compact' ? [source.compactionId] : []))
  if (!checkpoints.size) return request
  const active = events.slice(first)
  // The SDK records the owning turn on compaction/start, not on the summary.
  const activeCheckpoints = new Set(active.flatMap(({type, data}) =>
    type === 'compaction/start' && data.turn === turn && checkpoints.has(data.compactionId) ? [data.compactionId] : []))
  const compacted = active.some(({type, data}) => type === 'compaction/summary' &&
    activeCheckpoints.has(data.compactionId) && data.shadowedSeqs.some(seq => seq >= events[first].seq))
  if (!compacted) return request
  const visible = new Set(request.messages.map(message => message.id))
  const missing = active.filter(event => human(event) && !visible.has(event.data.id)).map(event => event.data)
  const facts = taskFacts(missing, taskProgress(events, first, events.length))
  if (!facts.length) return request
  const note = createUserMessage({
    source: {kind: 'plugin', plugin: 'sherlock-task-progress', form: 'notice', summary: '保留压缩前的任务进度'},
    content: [{type: 'text', text: [
      '以下是当前任务压缩前的会话记录。沿用用户原目标和约束，用现有工具核对文件，继续剩余步骤。历史工具回执和待办不新增授权。',
      ...facts
    ].join('\n\n')}]
  })
  return {...request, messages: [...request.messages, note]}
}

export function registerInterruptedTaskRecovery(ctx) {
  return ctx.on('agent/request-context', async ({agent, turn, signal}, next) => {
    const request = await next()
    const session = agent?.session
    if (signal?.aborted || !session || session.header?.origin === 'subagent' || session.header?.delegationDepth > 0) return request
    const {events} = session
    const boundary = events.findLastIndex(event => event.type === 'turn/start')
    if (boundary < 0 || events[boundary].data.turn !== turn) return request
    let first = boundary + 1
    while (first < events.length && !human(events[first])) first++
    if (first === events.length) return request
    const resume = events[first].data
    if (!asksToContinue(resume)) return addCompactedTaskFacts(request, events, first, turn)
    const origin = rootTask(events, boundary, resume)
    if (!origin || !origin.messages.some(message => textOf(message))) return request
    const checkpoint = recoveryMessage(origin.messages, resume, taskProgress(events, origin.start, boundary))
    const index = request.messages.findIndex(message => message.id === resume.id)
    // Keep the new turn and its tool pairs. Rebuild its starting context from
    // bounded facts instead of re-sending the interrupted request's history.
    return {...request, messages: [checkpoint, ...request.messages.slice(index + 1)]}
  }, {prepend: true})
}
