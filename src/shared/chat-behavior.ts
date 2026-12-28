// Shared with the desktop messaging workspace. Keep the rules independent
// of React and of the transport so the office sandbox can use them too.
export type MessageStamp = { senderId: string; createdAt: number; recalled?: boolean }
export function groupMessage(message: MessageStamp, previous?: MessageStamp) {
  const showTime = !previous || message.createdAt - previous.createdAt >= 5 * 60 * 1000 ||
    new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString()
  const continued = !showTime && previous?.senderId === message.senderId && !previous.recalled &&
    message.createdAt - previous.createdAt <= 60_000
  return { showTime, continued }
}

export function mentionAt(value: string, caret: number) {
  const query = /(?:^|\s|[，。！？；：、])@([^\s@，。！？；：、]*)$/u.exec(value.slice(0, caret))?.[1]
  if (query !== undefined) return { from: caret - 1 - query.length, to: caret, query, index: 0 }
}

// Scene and group composers must agree on full-width @ and Chinese sentences
// without spaces while leaving email addresses intact.
export function officeMentionAt(value: string, caret: number) {
  const prefix = value.slice(0, caret).replaceAll('＠', '@')
  const at = prefix.lastIndexOf('@')
  if (at < 0) return
  const start = /\p{Script=Han}$/u.test(prefix.slice(0, at)) ? at : 0
  const token = mentionAt(prefix.slice(start), caret - start)
  return token && { ...token, from: start + token.from, to: caret }
}

export function moveMention(index: number, count: number, key: string) {
  return count ? (index + (key === 'ArrowUp' ? count - 1 : 1)) % count : 0
}
