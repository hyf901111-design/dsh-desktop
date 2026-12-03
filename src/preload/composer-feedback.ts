import { MAX_FEEDBACK_IMAGES } from '../../packages/dsh-research-collaboration/feedback-images.js'
import { isFeedbackLog } from '../../packages/dsh-research-collaboration/feedback-log.js'
import { sessionFeedbackReplyEvent } from '../shared/session-feedback-reply.mjs'
import type { ResearchBoardsBridge } from '../shared/research-boards'
import { prepareFeedbackImage } from './problem-feedback-images'
import { unwrapBoardReply } from './research-board-dialogs'
import { isFeedbackSessionId, readSessionFeedbackLog } from './session-feedback-log'

interface FeedbackImage {
  type: string
  bytes: ArrayBuffer
}

interface ComposerFeedback {
  sessionId: string
  operationId: string
  message: string
  attachments: FeedbackImage[]
}

const maxDraftImageBytes = 32 * 1024 * 1024

export function createComposerFeedbackSubmitter(
  doc: Document,
  boards: ResearchBoardsBridge,
  loadLog = (sessionId: string) => readSessionFeedbackLog(doc.location.origin, sessionId, AbortSignal.timeout(25_000))
) {
  const win = doc.defaultView!
  const prepared = new Map<string, { message: string; images: string[]; log: string }>()
  const error = (zh: string, en: string) => new Error(doc.documentElement.dataset.odysseyLocale === 'en' ? en : zh)

  return async (input: ComposerFeedback) => {
    const { sessionId, message, operationId, attachments } = input
    if (!isFeedbackSessionId(sessionId) || typeof operationId !== 'string' ||
        !/^[a-f0-9-]{36}$/u.test(operationId) || typeof message !== 'string' || !Array.isArray(attachments)) {
      throw error('反馈会话尚未就绪。', 'The feedback session is not ready.')
    }
    if (message.length > 2000)
      throw error('反馈描述最多可输入 2000 个字符。', 'Feedback can contain up to 2,000 characters.')
    if (attachments.length > MAX_FEEDBACK_IMAGES)
      throw error('每条反馈最多可添加 4 张图片。', 'Attach up to four images per feedback submission.')
    const { account } = await boards.getSnapshot()
    const accountId = account.user?.userId
    if (!accountId)
      throw error('请先登录账号再发送反馈。', 'Sign in before sending feedback.')

    const key = [accountId, sessionId, operationId].join(':')
    let payload = prepared.get(key)
    if (!payload) {
      const images: string[] = []
      const log = await loadLog(sessionId).catch(() => {
        throw error('无法读取当前会话日志，请重试。', 'Could not read the current session log. Try again.')
      })
      if (!isFeedbackLog(log))
        throw error('无法读取当前会话日志，请重试。', 'Could not read the current session log. Try again.')
      for (const attachment of attachments) {
        if (!attachment || typeof attachment.type !== 'string' || !(attachment.bytes instanceof ArrayBuffer) ||
            attachment.bytes.byteLength === 0 || attachment.bytes.byteLength > maxDraftImageBytes) {
          throw error('反馈图片无法读取或超过大小限制。', 'The image could not be read or exceeds the size limit.')
        }
        try {
          images.push(await prepareFeedbackImage(doc, new win.File([attachment.bytes], 'feedback', { type: attachment.type })))
        } catch {
          throw error('无法处理反馈图片，请移除后重新添加。', 'Could not prepare a feedback image. Remove it and attach it again.')
        }
      }
      payload = { message, images, log }
      prepared.set(key, payload)
      if (prepared.size > 25) prepared.delete(prepared.keys().next().value!)
    }

    const latest = (await boards.getSnapshot()).account
    if (latest.user?.userId !== accountId || latest.generation !== account.generation) {
      prepared.delete(key)
      throw error('账号已变化，反馈草稿已保留。', 'The account changed. Your feedback draft was kept.')
    }
    try {
      await unwrapBoardReply(boards.invoke('notifications.feedback', { operationId, ...payload }))
    } catch (cause) {
      if ((cause as { code?: string }).code === 'RATE_LIMITED')
        throw error('反馈发送过于频繁，请稍后重试。', 'Too many feedback submissions. Try again in a moment.')
      throw error('反馈发送失败，草稿已保留，请重试。', 'Feedback could not be sent. Your draft was kept so you can retry.')
    }
    prepared.delete(key)
    doc.dispatchEvent(new win.CustomEvent(sessionFeedbackReplyEvent, {
      detail: { sessionId, accountId, id: operationId, time: Date.now() }
    }))
  }
}
