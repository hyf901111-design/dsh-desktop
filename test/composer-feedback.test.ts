import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { createComposerFeedbackSubmitter } from '../src/preload/composer-feedback'
import { sessionFeedbackReplyEvent } from '../src/shared/session-feedback-reply.mjs'
import type { ResearchBoardsBridge } from '../src/shared/research-boards'

it('submits the session log, draft text and native image together, retaining the same payload on retry', async () => {
  const win = new Window({ url: 'https://ework.local' })
  try {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQV8AAAAASUVORK5CYII='
    const image = Uint8Array.from(atob(png), char => char.charCodeAt(0))
    const description = '生成视频时显示报错'
    const log = 'EWork Odyssey session diagnostics\nsession=board\nevents=0 of 0\n'
    const operationId = '86d58df1-05df-4dea-ab38-a6bb1d141602'
    const state = { account: { user: { userId: 'sender' }, generation: 1 } }
    const invoke = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: { code: 'OFFLINE', message: 'offline' } })
      .mockResolvedValueOnce({ ok: true, value: { notificationId: 'saved' } })
    const bridge = { getSnapshot: async () => state, invoke } as unknown as ResearchBoardsBridge
    const loadLog = vi.fn(async () => log)
    const submit = createComposerFeedbackSubmitter(win.document as unknown as Document, bridge, loadLog)
    const replies: unknown[] = []
    win.document.addEventListener(sessionFeedbackReplyEvent, event =>
      replies.push((event as import('happy-dom').CustomEvent).detail))
    const input = { sessionId: 'board', operationId, message: description,
      attachments: [{ type: 'image/png', bytes: image.buffer }] }

    await expect(submit(input)).rejects.toThrow('草稿已保留')
    expect(replies).toEqual([])
    await submit(input)
    expect(loadLog).toHaveBeenCalledExactlyOnceWith('board')
    expect(invoke.mock.calls).toEqual(Array.from({ length: 2 }, () =>
      ['notifications.feedback', { operationId, message: description, images: ['data:image/png;base64,' + png], log }]))
    expect(replies).toEqual([{ sessionId: 'board', accountId: 'sender', id: operationId, time: expect.any(Number) }])
  } finally {
    win.happyDOM.abort()
  }
})
