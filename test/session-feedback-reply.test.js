import { Window } from 'happy-dom'
import { expect, it } from 'vitest'
import { createSessionFeedbackReplyStore } from '../scripts/lib/session-feedback-export.mjs'
import { mergeSessionFeedbackReplies, sessionFeedbackReplyEvent, sessionFeedbackReplyKey } from '../src/shared/session-feedback-reply.mjs'

it('persists a single reply per successful operation in the source account and session', () => {
  const data = new Map()
  const windows = []
  const open = () => {
    const win = new Window()
    windows.push(win)
    win.dshDesktop = { researchCanvasStorage: {
      getItem: key => data.get(key),
      setItem: (key, value) => { data.set(key, value); return true }
    } }
    return { win, store: createSessionFeedbackReplyStore(win.document) }
  }
  try {
    const { win, store } = open()
    const id = '12345678-abcd-4321-aabcd'.padEnd(36, 'a')
    const row = { id, time: 20 }
    const publish = () => win.document.dispatchEvent(new win.CustomEvent(sessionFeedbackReplyEvent, {
      detail: { accountId: 'account', sessionId: 'board', ...row }
    }))
    publish()
    publish()
    const key = sessionFeedbackReplyKey('account', 'board')
    expect(store.read(key)).toEqual([row])
    expect(store.version()).toBe(1)
    const restarted = open().store
    expect(restarted.read(key)).toEqual([row])
    expect(restarted.read(sessionFeedbackReplyKey('account', 'other-board'))).toEqual([])
    expect(restarted.read(sessionFeedbackReplyKey('other-account', 'board'))).toEqual([])
  } finally {
    for (const win of windows) win.happyDOM.abort()
  }
})

it('keeps the confirmation between earlier and later native messages', () => {
  const flow = [
    { key: 'earlier-answer', time: 10 },
    { key: 'later-prompt', time: 30 },
    { key: 'later-answer', time: 40 }
  ]
  const reply = { id: 'sent', time: 20 }
  const result = mergeSessionFeedbackReplies(flow, [reply], row => row.time)
  expect(result.map(row => row.key)).toEqual(['earlier-answer', 'feedback:sent', 'later-prompt', 'later-answer'])
  expect(result[1]).toMatchObject({ kind: 'feedback-reply', reply })
})
