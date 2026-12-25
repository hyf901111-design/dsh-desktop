import { portrait } from './identity'
import {
  byTime,
  discussion,
  done,
  esc,
  inDebate,
  labels,
  type Reply,
  type Task,
  type Turn,
  type Amendment,
} from './collaboration'

export type Reading = 'discussion' | 'tasks' | 'result'
const when = (time: number) =>
  new Date(time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
export const sound = '<span class="sound" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>'
export function tabFor(job?: Task): Reading {
  return !job || job.round !== 'work' ? 'discussion' : done(job) || job.writing ? 'result' : 'tasks'
}
export function actions(job: Task | undefined, sample: boolean, connected: boolean) {
  const button = (act: string, label: string, cls = '') =>
    `<button class="${cls}" type="button" data-room="${act}">${label}</button>`
  if (!job) return connected ? button('team', '发起协作', 'primary') : button('play', '演练一次协作', 'primary')
  if (sample) return done(job) ? button('play', '再演练一次') + button('end', '结束演练') : button('end', '结束演练')
  return button('team', '查看完整对话')
}

function entry(p: Reply, isTask: boolean, preview = false) {
  const who = p.agent.mine ? '我' : p.agent.owner
  const flag = preview ? '待分工' : isTask && p.answer ? '已交付' : labels[p.status]
  return `<article class="speech" data-person="${esc(p.agent.id)}" data-response="${esc(p.id)}">
   <div class="portrait">${portrait(p.agent)}</div>
   <div><div class="caption"><strong class="clip">${esc(p.agent.name)}</strong>
   ${who ? `<span class="clip">${esc(who)}</span>` : ''}
   ${p.answer && !isTask ? sound : ''}
   <time>${p.answeredAt && !isTask ? when(p.answeredAt) : esc(flag)}</time></div>
   ${isTask ? '<div class="briefing">' + esc(p.brief) + '</div>' : ''}
   ${p.answer && !preview ? (isTask ? `<details data-item="${esc(p.id)}"><summary>查看交付</summary><div>${esc(p.answer)}</div></details>` : `<div class="words">${esc(p.answer)}</div>`) : ''}
   ${p.error ? '<div class="caution">' + esc(p.error) + '</div>' : ''}</div></article>`
}

function amendment(turn: Turn, post?: Amendment) {
  if (!post) return ''
  const edited = post.edits
    .map((e) => {
      const a = turn.parts.find((p) => p.agent.id === e.agent)?.agent
      const by = a?.owner ? ' · ' + (a.mine ? '我' : a.owner) : ''
      return '<div class="change"><b>' + esc(a?.name) + esc(by) + '</b>' + esc(e.brief) + '</div>'
    })
    .join('')
  return (
    '<div class="amendment"><div class="caption"><strong>我</strong><span>第 ' +
    (post.revision + 1) +
    ' 轮' +
    (edited ? ' · 调整分工' : '') +
    '</span><time>' +
    when(post.at) +
    '</time></div>' +
    '<div class="words">' +
    esc(post.text) +
    edited +
    '</div></div>'
  )
}
function history(job: Task) {
  if (!job.past?.length) return ''
  const older = job.past
    .map((turn, i) => {
      const who = amendment(turn, job.interventions?.[i - 1])
      const talk = discussion(turn)
        .filter((p) => p.answer)
        .sort(byTime)
      const result =
        turn.discussion && turn.parts.some((p) => p.answer)
          ? '<details data-item="past-' +
            i +
            '"><summary>当轮交付</summary>' +
            turn.parts.map((p) => entry(p, true)).join('') +
            '</details>'
          : ''
      return (
        '<div class="older" data-turn="' +
        i +
        '">' +
        who +
        talk.map((p) => entry(p, false)).join('') +
        (turn.minutes
          ? '<div class="memo"><strong>当轮要点</strong><div>' + esc(turn.minutes) + '</div></div>'
          : '') +
        result +
        (turn.summary
          ? '<details data-item="report-' +
            i +
            '"><summary>当轮汇总</summary><div class="words">' +
            esc(turn.summary) +
            '</div></details>'
          : '') +
        '</div>'
      )
    })
    .join('')
  return older + amendment(job, job.interventions?.at(-1))
}
// The resident conversation reads continuously. Keep the individual handoffs
// available without repeating every participant underneath their spoken reply.
function timelineEnd(job: Task, connected: boolean) {
  if (job.round !== 'work') return ''
  const delivered = job.parts.filter((p) => p.answer).length
  const summary = job.summary
    ? transcript(job, 'result', connected) + '<button type="button" class="copy" data-room="copy">复制成果</button>'
    : job.writing || done(job)
      ? transcript(job, 'result', connected)
      : ''
  return (
    '<details class="handoffs" data-item="work-' +
    esc(job.id) +
    '-' +
    (job.interventions?.length ?? 0) +
    '"><summary>查看分工<span>' +
    delivered +
    ' / ' +
    job.parts.length +
    ' 已交付</span></summary>' +
    job.parts.map((p) => entry(p, true)).join('') +
    '</details>' +
    summary
  )
}

export function transcript(job: Task | undefined, tab: Reading, connected: boolean, stream = false): string {
  if (!job)
    return `<div class="room-empty">${sound}<strong>还没有会议</strong>
  <div>${connected ? '在底部输入任务，选择「开会协作」。' : '可以先看看大家如何讨论和分工。<br>演练使用虚构角色，不会发送消息。'}</div></div>`
  const talk = discussion(job)
  const speeches = talk.filter((p) => p.answer).sort(byTime)
  const contributions = job.parts.filter((p) => p.answer).length
  const error = (text?: string) => (text ? `<p class="caution">${esc(text)}</p>` : '')
  const memo = job.minutes
    ? `<div class="memo"><strong>会议要点</strong><div>${esc(job.minutes)}</div></div>`
    : error(job.minutesError)
  if (tab === 'discussion') {
    const quiet = talk.filter(
      (p) => !p.answer && ['recalled', 'overdue', 'failed', 'unavailable'].includes(p.status),
    ).length
    const rest =
      job.round === 'minutes'
        ? '正在整理会议要点…'
        : job.round === 'cancelled'
          ? '后续分工已停止'
          : inDebate(job) && !speeches.length
            ? '正在等待第一位发言…'
            : ''
    return (
      (stream ? '<div class="me">' + esc(job.text) + '</div>' : '') +
      history(job) +
      speeches.map((p) => entry(p, false)).join('') +
      (quiet ? `<p class="note">${quiet} 位暂无有效发言</p>` : '') +
      memo +
      (stream ? timelineEnd(job, connected) : '') +
      (rest ? `<p class="note">${rest}</p>` : '')
    )
  }
  if (tab === 'tasks') {
    if (job.round !== 'work')
      return '<p class="note">本轮拟分工</p>' + job.parts.map((p) => entry(p, true, true)).join('')
    return memo + job.parts.map((p) => entry(p, true)).join('')
  }
  if (job.summary)
    return `<div class="report"><div class="caption"><strong>协作成果</strong><span>${contributions} / ${job.parts.length} 份交付</span></div>
    <div>${esc(job.summary)}</div></div>`
  return (
    error(job.summaryError) +
    '<p class="note">' +
    (job.writing
      ? '正在汇总本轮交付…'
      : job.stopped
        ? '已停止后续投递。'
        : !done(job)
          ? '各项分工完成后在这里汇总。'
          : contributions
            ? '可在完整对话中汇总已有答复。'
            : '暂时没有可汇总的交付。') +
    '</p>'
  )
}

export function tabs(job: Task, tab: Reading) {
  const entries = [
    ['discussion', '讨论', discussion(job).filter((p) => p.answer).length],
    ['tasks', '分工', job.round === 'work' ? job.parts.filter((p) => p.answer).length : 0],
    ['result', '成果', job.summary ? '✓' : ''],
  ]
  return entries
    .map(
      ([key, title, num]) =>
        `<button type="button" data-room="${key}" aria-pressed="${tab === key}">${title}${num ? `<small>${num}</small>` : ''}</button>`,
    )
    .join('')
}
