import type { MessagingMessage } from '../../shared/messaging'

const followUp = /^(?:那(?:你|就|么|我|个|份)|它|其)|(?:这(?:份|个|条|项|张|一轮|件事)|那(?:份|个|条|项|张)|上述|上(?:一|次|面)|刚才|继续|接着|再做|按原|原文|引用|前面|前一)|\b(?:this|that|those|above|earlier|continue|follow up|what about)\b/iu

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
  if (requestsGroupKnowledge(instruction) && !requestsGroupKnowledge(quote?.text ?? '')) return 'current'
  return followUp.test(instruction) ? 'reference' : 'current'
}

export function groupEvidence(message: MessagingMessage, limit: number) {
  return {
    messageId: message.id, sender: message.senderName.slice(0, 120),
    text: message.text.slice(0, limit), createdAt: message.createdAt,
    attachments: message.status === 'sent' && !message.recalled && !message.groupPrivateResult
      ? message.attachments.map(({ id, name, mime, size }) => ({ id, name, mime, size })) : []
  }
}

export function historicalGroupEvidence(message: MessagingMessage, quote: MessagingMessage | undefined, context: string, requestTime: number) {
  if (context === 'summary') return true
  if (context === 'handoff') return !!quote && (message.id === quote.replyTo || message.replyTo === quote.id)
  return context === 'reference' && (quote ? message.id === quote.replyTo || message.replyTo === quote.id
    : requestTime - message.createdAt < 30 * 60_000)
}
