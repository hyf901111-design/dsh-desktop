export interface SessionFeedbackReply {
  id: string
  time: number
}

export const sessionFeedbackReplyEvent: 'sherlock:session-feedback-replied'
export const sessionFeedbackReplyPrefix: 'ework.session.feedback-replies.v1:'
export const sessionFeedbackReplyLimit: number
export function isSessionFeedbackReply(value: unknown): value is SessionFeedbackReply
export function readSessionFeedbackReplies(raw: unknown): SessionFeedbackReply[] | null
export function sessionFeedbackReplyKey(accountId: unknown, sessionId: unknown): string | null
export function mergeSessionFeedbackReplies<T>(
  flow: T[],
  replies: SessionFeedbackReply[],
  entryTime: (entry: T) => number | undefined
): Array<T | { kind: 'feedback-reply'; key: string; reply: SessionFeedbackReply }>
