// Older background turns stored a host-generated block after the owner's request.
export function visibleGroupWorkMessage(message) {
  if (message?.source?.kind !== 'user' || message.source.clientMode !== 'group-work' || !Array.isArray(message.content))
    return message
  const internal = message.content[1]
  if (internal?.type !== 'text' || typeof internal.text !== 'string' ||
      !internal.text.startsWith('<group-work-context>\n') || !internal.text.endsWith('\n</group-work-context>'))
    return message
  return { ...message, content: [message.content[0], ...message.content.slice(2)] }
}

export function visibleGroupReply(text, english = false) {
  if (typeof text !== 'string') return
  const raw = text.trim()
  const json = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu)?.[1] ?? raw
  if (!json.startsWith('{')) return
  try {
    const reply = JSON.parse(json)
    if (!['resolved', 'handoff', 'needs_input'].includes(reply?.status) || typeof reply.reply !== 'string' ||
        !Array.isArray(reply.handoffs) || Object.keys(reply).some(key => !['status', 'reply', 'handoffs'].includes(key)))
      return
    return reply.reply.trim() || (reply.handoffs.length
      ? english ? 'Prepared the next assignments.' : '已整理后续分工。'
      : english ? 'No reply for this turn.' : '本轮没有可显示的回复。')
  } catch { /* Preserve ordinary text and user-requested structured content. */ }
}

export function groupHistoryDisplay(text, english = false) {
  try {
    const result = JSON.parse(text)
    if (!Array.isArray(result?.items) || typeof result.syncIncomplete !== 'boolean' ||
        result.nextBefore !== null && typeof result.nextBefore !== 'string') return
    const lines = [english ? `Group messages found: ${result.items.length}`
      : result.items.length ? `查到 ${result.items.length} 条群消息` : '本次没有查到匹配的群消息']
    for (const item of result.items.slice(0, 3)) {
      const sender = typeof item?.sender === 'string' ? item.sender.replace(/\s+/gu, ' ').trim().slice(0, 60) : ''
      const body = typeof item?.text === 'string' ? item.text.replace(/\s+/gu, ' ').trim() : ''
      const names = Array.isArray(item?.attachments) ? item.attachments.slice(0, 3).map(file =>
        typeof file?.name === 'string' ? file.name.slice(0, 72) : '').filter(Boolean) : []
      const summary = [body.length > 150 ? body.slice(0, 150) + '…' : body, names.join('、')].filter(Boolean).join(' · ')
      if (summary) lines.push(sender ? `${sender} · ${summary}` : summary)
    }
    if (result.items.length > 3) lines.push(english ? `${result.items.length - 3} more matches` : `另有 ${result.items.length - 3} 条匹配消息`)
    if (result.syncIncomplete) lines.push(english ? 'Group history is still syncing' : '群历史仍在同步')
    return lines.join('\n\n')
  } catch { /* Keep errors and unrecognized results readable through the standard renderer. */ }
}

export function groupTranscriptState(entries = []) {
  const first = entries.find(({ event }) => event.type === 'user/message' && event.data?.source?.kind === 'user')
  const root = globalThis.document?.documentElement
  return { mode: first?.event.data.source.clientMode, historyCalls: new Set(),
    english: root?.dataset.odysseyLocale === 'en' || root?.lang?.startsWith('en') }
}

// These projections only feed the conversation's reading view. Raw session
// events and the tool data sent to the model retain their original shapes.
export function groupTranscriptEntry(entry, state) {
  const event = entry.event
  const data = event.data
  if (!data) return entry
  const replace = display => ({ ...entry, event: { ...event, data: display } })
  if (event.type === 'user/message' && data.source?.kind === 'user') {
    state.mode = data.source.clientMode
    const visible = visibleGroupWorkMessage(data)
    return visible === data ? entry : replace(visible)
  }
  if (event.type === 'turn/end') state.historyCalls.clear()
  if (event.type === 'tool/call' && data.name === 'athena_group_history' && typeof data.callId === 'string')
    state.historyCalls.add(data.callId)
  if (event.type === 'tool/result' && state.historyCalls.delete(data.message?.source?.callId)) {
    const content = data.message.content?.map(part => {
      if (part.type !== 'tool-result' || part.isError) return part
      return { ...part, content: part.content.map(inner => {
        const text = inner.type === 'text' && groupHistoryDisplay(inner.text, state.english)
        return text ? { ...inner, text } : inner
      }) }
    })
    if (content) return replace({ ...data, message: { ...data.message, content } })
  }
  if (state.mode === 'athena-group') {
    // The group protocol is a decision envelope. Publish its human reply only
    // once it has been assembled, instead of painting intermediate JSON.
    if (event.type === 'text-chunks') return replace({ ...data, texts: [] })
    if (event.type === 'assistant/chunk' && data.chunk?.type === 'text-delta')
      return replace({ ...data, chunk: { ...data.chunk, delta: '' } })
  }
  if (event.type === 'assistant/message' && (state.mode === 'athena-group' || state.mode === 'athena')) {
    const content = data.message?.content
    const blocks = content?.filter(part => part.type === 'text') ?? []
    const raw = blocks.map(part => part.text).join('')
    const text = visibleGroupReply(raw, state.english) ??
      (state.mode === 'athena-group' && /^(?:```(?:json)?\s*)?\{\s*"(?:status|reply|handoffs)"\s*:/iu.test(raw.trim())
        ? state.english ? 'This turn did not produce a readable group reply.' : '本轮未生成可显示的群聊回复。' : undefined)
    if (text) {
      const first = blocks[0]
      return replace({ ...data, message: { ...data.message, content: content.flatMap(part =>
        part.type !== 'text' ? [part] : part === first ? [{ ...part, text }] : []) } })
    }
  }
  return entry
}
