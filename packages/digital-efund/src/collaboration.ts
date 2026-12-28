import type { Identity } from './identity'
import type { Directive } from './meeting'

export type Reply = {
  id: string
  agent: Identity
  brief: string
  status: string
  error?: string
  answer?: string
  answeredAt?: number
  arrival?: number
  ownerReply?: string
  ownerRepliedAt?: number
  consultation?: string
  calculationNote?: string
  deferred?: boolean
}
export type Edit = { agent: string; brief: string }
export type Amendment = { id: string; revision: number; text: string; edits: Edit[]; at: number }
export type Feedback = { id: string; revision: number; request: string; text: string; edits: Edit[] }
export type Turn = {
  parts: Reply[]
  summary?: string
  reportedAt?: number
  round?: 'discussion' | 'minutes' | 'work' | 'cancelled'
  discussion?: Reply[]
  minutes?: string
  minutesError?: string
  assignedAt?: number
}
export type Task = Turn & {
  interventions?: Amendment[]
  past?: Turn[]
  id: string
  target: string
  source?: 'broadcast' | 'team' | 'direct' | 'self'
  intent?: 'notice' | 'broadcast' | 'mention' | 'delegate'
  audience?: string[]
  helper?: Identity
  help?: boolean
  consult?: boolean
  held?: string
  subset?: boolean
  text: string
  mode: string
  auto: boolean
  writing: boolean
  created: number
  resumeAt?: number
  summaryError?: string
  summaryCount?: number
  warnings?: string[]
  reviewId?: string
  mayAdvance?: boolean
  stopped?: boolean
  paused?: boolean
}
export type MeetingControl = ReturnType<typeof control>
export function control(job: Task, action: 'advance' | 'summarize' | 'stop' | 'retry' | 'resume', part?: string) {
  return {
    action,
    id: job.id,
    revision: job.interventions?.length ?? 0,
    round: job.round,
    reviewId: action === 'summarize' ? job.reviewId : undefined,
    part,
    received: job.parts.filter((p) => p.status === 'answered' && p.answer).map((p) => p.id),
  }
}
// Short turns keep the room composer available. A meeting has its own
// revision-bound composer and a split task its own deliverable controls.
export const chatTurn = (j?:Task) => !!j && !!j.source && (j.intent === 'delegate' ||
  j.intent === 'notice' || (j.mode === 'same' && (j.intent === 'mention' ||
    j.parts.length === 1 || (j.intent === 'broadcast' && !j.parts.length))))
export const received = (job: Task) => job.parts.filter((p) => p.answer).length
export const summarySize = (job: Task) => job.summaryCount ?? received(job)
export const changedReport = (job: Task) => !!job.summary && received(job) > summarySize(job)
export const reportTitle = (job: Task) => (summarySize(job) < job.parts.length ? '阶段成果' : '协作成果')
export const advanceLabel = (job: Task) =>
  job.round === 'discussion'
    ? '向已发言的 ' + received(job) + ' 位分工'
    : '先汇总 ' + received(job) + ' 份交付'
export const active = (p: Reply) => ['queued', 'sending', 'waiting'].includes(p.status)
export const inDebate = (j: Task) => j.round === 'discussion' || j.round === 'minutes'
export const done = (j: Task) => !inDebate(j) && !j.writing && !j.parts.some(active)
export const discussion = (j: Turn) => j.discussion ?? j.parts
// Once the discussion closes the service replaces the work seats with
// skipped placeholders. The original seats retain the delivery errors.
export const noDiscussion = (job: Task) =>
  job.mode === 'meeting' &&
  job.round === 'work' &&
  !job.stopped &&
  !!job.discussion?.length &&
  job.discussion.every((part) => !part.answer) &&
  job.parts.every((part) => part.status === 'skipped')
export const byTime = (a: Reply, b: Reply) =>
  (a.arrival ?? a.answeredAt ?? 0) - (b.arrival ?? b.answeredAt ?? 0)
export const esc = (text: unknown) =>
  String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const labels: Record<string, string> = {
  queued: '排队中',
  sending: '发送中',
  waiting: '已送达，等待回复',
  failed: '未确认送达',
  overdue: '暂未回复',
  answered: '已回复',
  recalled: '已撤回',
  unavailable: '处理失败',
  stopped: '已停止',
  closed: '已停止等待',
  skipped: '未下发',
}
export function meetingCue(task: Task | undefined, people: Identity[]): Directive | undefined {
  if (!task || task.mode !== 'meeting') return
  const ids = new Map(people.map((p, i) => [p.id, i]))
  const here = (p: Reply) => ids.get(p.agent.id) ?? -1
  return {
    id: task.id,
    revision: task.interventions?.length ?? 0,
    attending: task.parts.map(here).filter((i) => i >= 0),
    voices: discussion(task)
      .filter((p) => !!p.answer && !p.deferred)
      .sort(byTime)
      .map(here)
      .filter((i) => i >= 0),
    stage: task.stopped || task.paused ? 'stopped' : inDebate(task) ? 'discussion' : done(task) ? 'done' : 'work',
  }
}
