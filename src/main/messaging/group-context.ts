import type { MessagingMessage } from '../../shared/messaging'

const followUp = /^(?:那(?:你|就|么|我|个|份)|它|其)|(?:这(?:份|个|条|项|张|一轮|件事)|那(?:份|个|条|项|张)|上述|上(?:一|次|面)|刚才|继续|接着|再(?:做|试)|按原|原文|引用|前面|前一)|\b(?:this|that|those|above|earlier|continue|follow up|what about)\b/iu

export function requestsGroupKnowledge(text: string) {
  return !/(?:不要|不用|别).{0,5}(?:查|看|读|搜|访问|使用).{0,7}知识库/u.test(text) &&
    /知识库|知识文档|\bknowledge (?:base|library)\b/iu.test(text)
}

export function groupKnowledgeQuery(text: string) {
  return requestsGroupKnowledge(text) &&
    !/(?:配了|配置|绑定|启用|选了).{0,6}(?:吗|没有|哪个|什么)|(?:什么|哪个).{0,8}知识库|知识库.{0,6}(?:配置|绑定)了吗|\bconfigured\b/iu.test(text)
    ? text : undefined
}

export function asksGroupCapabilities(text: string) {
  return /(?:runtime|运行时).{0,8}(?:在[哪什么]|云端|电脑)|(?:你|智能体)(?:现在)?(?:还)?(?:能|可以)(?:做点?|干点?)(?:什么|啥)|\bwhat can you do\b/iu.test(text)
}

export function isGroupGreeting(text: string) {
  return /^(?:(?:hi|hello|hey|thanks|thank you|你好|您好|在吗|早上好|晚上好|嗨|哈喽|谢谢|好的|收到)[\s,.!?，。！？~～]*)+$/iu.test(text.trim())
}

export function groupGreetingReply(text: string) {
  if (/^(?:thanks|thank you|谢谢)/iu.test(text.trim())) return '不客气。'
  if (/^(?:收到|好的)/u.test(text.trim())) return '好。'
  return '你好，我在。'
}

export function fallbackGroupSummary(records: ReturnType<typeof groupEvidence>[], olderMessagesOmitted: boolean) {
  if (!records.length) return '当前可见范围内没有可供总结的群消息。'
  const coverage = olderMessagesOmitted ? '本次只覆盖最近一段群消息。' : '本次覆盖本机可见的群消息。'
  const references = records.slice(-4).map(item => {
    const text = item.text.trim().replace(/\s+/gu, ' ').slice(0, 100)
    const files = item.attachments.map(file => file.name).join('、')
    return `${item.sender}${text ? ' · ' + text : ''}${files ? ' · 附件 ' + files : ''}`
  })
  return [`未能生成总结。${coverage}已整理 ${records.length} 条可见消息，最近消息如下。`, ...references].join('\n')
}

export function groupContextMode(text: string, quote?: MessagingMessage): 'current' | 'reference' {
  const instruction = text.replace(/[@＠][^\s]+\s*/gu, '').trim()
  if (isGroupGreeting(instruction)) return 'current'
  return quote || followUp.test(instruction) ? 'reference' : 'current'
}

export function groupEvidence(message: MessagingMessage, limit: number) {
  return {
    messageId: message.id, sender: message.senderName.slice(0, 120),
    text: message.text.slice(0, limit), createdAt: message.createdAt, replyTo: message.replyTo,
    ...(message.text.length > limit && { textTruncated: true }),
    ...(message.groupRunFailed && { failed: true }),
    attachments: message.status === 'sent' && !message.recalled && !message.groupPrivateResult
      ? message.attachments.map(({ id, name, mime, size }) => ({ id, name, mime, size })) : []
  }
}

export function groupReferenceQueries(text: string) {
  const quoted = Array.from(text.matchAll(/[「『“"]([^」』”"\n]{2,60})[」』”"]/gu), match => match[1]!.trim())
  const identifiers = text.match(/\b(?:[\w-]+\.[a-z][a-z\d]{1,7}|[a-z]+-\d[\w-]*)\b/giu) ?? []
  const words = new Intl.Segmenter('zh', { granularity: 'word' }).segment(text.replace(/[@＠][^\s]+/gu, ''))
  const terms = Array.from(words, word => word.isWordLike && /^[\p{L}\p{N}-]{2,40}$/u.test(word.segment) &&
    !/^(?:总结|整理|消息|历史|聊天|本群|群里|群聊|参考|继续|文件|制作|生成|导出|根据|上一条|帮我|一下|需要|请|about|make|from|this|the|and)$/iu.test(word.segment) ? word.segment : '')
    .filter(Boolean).sort((a, b) => b.length - a.length)
  return [...new Set([...quoted, ...identifiers, ...terms])].filter(Boolean).slice(0, 3)
}

export function selectGroupReference(options: {
  mode: 'current' | 'reference' | 'summary' | 'handoff'; syncIncomplete: boolean
  request: MessagingMessage; original?: MessagingMessage; quote?: MessagingMessage; replyChain: MessagingMessage[]
  recent: MessagingMessage[]; related: MessagingMessage[]; candidates: Array<{ key: string; name: string; alias?: string }>
  progress?: { awaiting: string[]; reports: MessagingMessage[]; final?: boolean }
}) {
  const expanded = options.mode === 'summary'
  const budget = expanded ? 9 * 1024 : 6 * 1024
  const evidence = {
    originalRequest: undefined as ReturnType<typeof groupEvidence> | undefined,
    quotedMessage: options.quote && groupEvidence(options.quote, 640),
    replyChain: [] as ReturnType<typeof groupEvidence>[],
    recent: [] as ReturnType<typeof groupEvidence>[],
    related: [] as ReturnType<typeof groupEvidence>[],
    candidates: [] as typeof options.candidates,
    progress: undefined as { awaiting: string[]; reports: ReturnType<typeof groupEvidence>[] } | undefined,
    olderMessagesOmitted: true, includedCount: 0, historySyncIncomplete: options.syncIncomplete
  }
  const fits = () => Buffer.byteLength(JSON.stringify(evidence)) <= budget - 64
  if (!fits() && options.quote) evidence.quotedMessage = groupEvidence(options.quote, 200)
  if (options.original) {
    evidence.originalRequest = groupEvidence(options.original, 400)
    if (!fits()) evidence.originalRequest = undefined
  }
  for (const candidate of options.candidates) {
    evidence.candidates.push(candidate)
    if (!fits()) { evidence.candidates.pop(); break }
  }
  if (options.progress) {
    const { reports, awaiting, final } = options.progress
    evidence.progress = { awaiting: awaiting.slice(0, 8), reports: [] }
    for (const report of reports.slice(final ? -8 : -3)) {
      evidence.progress.reports.push(groupEvidence(report, final ? 420 : 160))
      if (!fits()) {
        evidence.progress.reports.pop()
        break
      }
    }
  }
  const seen = new Set([options.request.id, options.original?.id, options.quote?.id])
  const add = (records: MessagingMessage[], target: typeof evidence.recent, limit: number, textLimit: number) => {
    for (const message of records) {
      if (target.length === limit) break
      if (seen.has(message.id)) continue
      target.push(groupEvidence(message, textLimit))
      if (!fits()) {
        target.pop()
        continue
      }
      seen.add(message.id)
    }
  }
  add(options.replyChain, evidence.replyChain, 4, 560)
  add(options.recent.slice(0, 2), evidence.recent, 2, 480)
  add(options.related, evidence.related, expanded ? 2 : 4, 460)
  add(options.recent, evidence.recent, expanded ? 12 : options.mode === 'current' ? 4 : 6, expanded ? 430 : 340)
  evidence.includedCount = evidence.recent.length + evidence.related.length + evidence.replyChain.length
  evidence.olderMessagesOmitted = options.recent.some(entry => !seen.has(entry.id))
  evidence.recent.reverse()
  return evidence
}

export type GroupHistoryRequest = { query?: string; before?: string; messageId?: string }
export type GroupHistoryResult = {
  items: ReturnType<typeof groupEvidence>[]
  nextBefore: string | null
  syncIncomplete: boolean
}
