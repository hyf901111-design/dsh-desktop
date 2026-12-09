export const sessionFeedbackReplyEvent = 'sherlock:session-feedback-replied'
export const sessionFeedbackReplyPrefix = 'ework.session.feedback-replies.v1:'
export const sessionFeedbackReplyLimit = 100

// This local journal stores only confirmation IDs and times, never the submitted feedback.
export function isSessionFeedbackReply(row) {
  return !!row && typeof row.id === 'string' && /^[a-f0-9-]{36}$/u.test(row.id) &&
    Number.isSafeInteger(row.time) && row.time > 0 && row.time <= 8640000000000000
}

export function readSessionFeedbackReplies(raw) {
  if (typeof raw !== 'string' || raw.length > 10000) return null
  try {
    const rows = JSON.parse(raw)
    return Array.isArray(rows) && rows.length <= sessionFeedbackReplyLimit && rows.every(row =>
      isSessionFeedbackReply(row) && Object.keys(row).length === 2) ? rows : null
  } catch { return null }
}

export function sessionFeedbackReplyKey(accountId, sessionId) {
  const valid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/u.test(value)
  return valid(accountId) && valid(sessionId) ? sessionFeedbackReplyPrefix + accountId + ':' + sessionId : null
}

// Keep the native rows in their existing order. A receipt splits the flow just
// before the first item added after the submission completed.
export function mergeSessionFeedbackReplies(flow, replies, entryTime) {
  if (!replies.length) return flow
  const result = []
  let index = 0
  for (const entry of flow) {
    while (index < replies.length && replies[index].time < entryTime(entry)) {
      const reply = replies[index++]
      result.push({ kind: 'feedback-reply', key: 'feedback:' + reply.id, reply })
    }
    result.push(entry)
  }
  for (const reply of replies.slice(index)) {
    result.push({ kind: 'feedback-reply', key: 'feedback:' + reply.id, reply })
  }
  return result
}
