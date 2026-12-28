import type { Identity } from './identity'
import { groupSpeech, timeline } from './chat-timeline'
import { reportBody, reviewNote } from './report'
import { portrait } from './portraits'
import {
  active,
  chatTurn,
  advanceLabel,
  changedReport,
  reportTitle,
  summarySize,
  byTime,
  discussion,
  done,
  esc,
  inDebate,
  labels,
  noDiscussion,
  type Reply,
  type Task,
  type Turn,
  type Amendment,
} from './collaboration'

export type Reading = 'discussion' | 'tasks' | 'result'
const when = (time: number) =>
  new Date(time).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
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

const needsAttention = (p: Reply) =>
  !p.answer && ['overdue', 'failed', 'unavailable', 'recalled'].includes(p.status)
function unresolved(job: Task) {
  if (job.stopped) return ''
  const count = job.parts.filter(needsAttention).length
  return count ? '<button class="action unresolved" data-room="unresolved" type="button">查看 ' +
    count + ' 项未完成的任务</button>' : ''
}

function entry(p: Reply, isTask: boolean, preview = false, retry = false, statusOnly = false) {
  const who = p.agent.mine ? '我的' : ''
  const flag = preview ? '待分工' : isTask && p.answer && !statusOnly ? '已交付' : labels[p.status]
  const note = p.calculationNote ? '<div class="caution">复核提示 · ' + esc(p.calculationNote) + '</div>' : ''
  // A status-only recipient has a separate message bubble below the list.
  // Only the row containing the answer can be a playback target.
  const response = statusOnly ? '' : ' data-response="' + esc(p.id) + '"'
  return `<article class="speech"${needsAttention(p) ? ' data-unresolved' : ''} data-person="${esc(p.agent.id)}"${response}>
   <div class="portrait">${portrait(p.agent)}</div>
   <div><div class="caption"><strong class="clip">${esc(p.agent.name)}</strong>
   ${who ? `<span class="clip">${esc(who)}</span>` : ''}
   ${p.answer && !isTask ? sound : ''}
   <time>${p.answeredAt && !isTask ? when(p.answeredAt) : esc(flag)}</time></div>
   ${isTask && p.brief ? '<div class="briefing">' + esc(p.brief) + '</div>' : ''}
   ${p.deferred && !isTask && p.answer ? '<div class="note">补充发言 · 本轮未分工</div>' : ''}
   ${p.answer && !preview && !statusOnly ? (isTask ? `<details data-item="${esc(p.id)}"><summary>查看交付</summary><div>${esc(p.answer)}</div>${note}</details>` : `<div class="words">${esc(p.answer)}</div>${note}`) : ''}
   ${p.error ? '<div class="caution">' + esc(p.error) + '</div>' : ''}
   ${retry && (p.status === 'failed' || p.status === 'overdue') ? `<button class="action" data-room="retryPart" data-part="${esc(p.id)}" type="button">${p.status === 'overdue' ? '重新检查答复' : '重试此分工'}</button>` : ''}</div></article>`
}

function amendment(turn: Turn, post?: Amendment, say?: ReturnType<typeof timeline>) {
  if (!post) return ''
  const edited = post.edits
    .map((e) => {
      const a = turn.parts.find((p) => p.agent.id === e.agent)?.agent
      const by = a?.mine ? ' · 我的' : ''
      return '<div class="change"><b>' + esc(a?.name) + esc(by) + '</b>' + esc(e.brief) + '</div>'
    })
    .join('')
  if (say) return say({
    at: post.at,
    text: post.text,
    changes: edited,
    caption: '第 ' + (post.revision + 1) + ' 轮 · ' + (edited ? '调整分工' : '补充要求'),
  })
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
function meetingMemo(minutes: string) {
  const body = minutes.replace(/^\s*会议要点\s*[:：]\s*(?=\S)/u, '')
  return '<div class="memo"><strong>会议要点</strong><div>' + esc(body) + '</div></div>'
}
function history(job: Task, say?: ReturnType<typeof timeline>) {
  if (!job.past?.length) return ''
  const older = job.past
    .map((turn, i) => {
      const who = amendment(turn, job.interventions?.[i - 1], say)
      const talk = discussion(turn)
        .filter((p) => p.answer)
        .sort(byTime)
      const handoffs = turn.discussion && turn.parts.some((p) => p.answer)
        ? '<strong>成员交付</strong>' + turn.parts.map((p) => entry(p, true)).join('')
        : ''
      const record =
        (turn.minutes ? meetingMemo(turn.minutes) : '') +
        handoffs +
        (turn.summary
          ? '<div class="memo"><strong>协作成果</strong><div>' + esc(turn.summary) + '</div></div>'
          : '')
      return (
        '<div class="older" data-turn="' +
        i +
        '">' +
        who +
        talk.map((p) => (say ? groupSpeech(say, p, job.created) : entry(p, false))).join('') +
        (record
          ? '<details data-item="past-' + esc(job.id) + '-' + i + '"><summary>第 ' +
            (i + 1) + ' 轮记录</summary>' + record + '</details>'
          : '') +
        '</div>'
      )
    })
    .join('')
  return older + amendment(job, job.interventions?.at(-1), say)
}
// The resident conversation reads continuously. Keep the individual handoffs
// available without repeating every participant underneath their spoken reply.
function advance(job: Task) {
  if (job.mayAdvance === undefined || job.paused || job.stopped || job.writing || job.round === 'minutes') return ''
  const pending = job.parts.filter(active)
  if (!pending.length) return ''
  const waitingOnPrior = (p: Reply) =>
    p.status === 'queued' && job.past?.some((t) => t.parts.some((old) => old.agent.id === p.agent.id && active(old)))
  const people = pending
    .map((p) => {
      const who = esc(p.agent.name)
      return (
        who +
        (waitingOnPrior(p)
          ? ' · 上轮待回复'
          : p.status === 'queued'
            ? ' · 待发送'
            : p.status === 'sending'
              ? ' · 发送中'
              : '')
      )
    })
    .join('、')
  const note = job.mayAdvance
    ? job.round === 'discussion'
      ? '只给已发言者分工，其他人本轮跳过。'
      : '仍会接收迟到的交付，稍后可更新汇总。'
    : '停止后不再发送后续任务，已发消息不会撤回。'
  const label = pending.every((p) => p.status === 'waiting') ? '位尚未回复' : '位进行中'
  const advance = job.mayAdvance
    ? '<button type="button" class="action" data-room="advance">' + advanceLabel(job) + '</button>'
    : ''
  return `<details class="awaiting" data-item="${esc(job.id)}-${job.interventions?.length ?? 0}-${job.round}"><summary>${pending.length} ${label}</summary>
    <div class="note">${people}<br>${note}</div>
    <button type="button" class="action" data-room="stop" title="已发出的消息不会撤回，仍可接收答复">停止本次协作</button>
    </details>${advance}`
}

function handoffs(job: Task) {
  return job.parts.map((p) => entry(p, true, false, !job.stopped && !job.writing)).join('')
}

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
    handoffs(job) +
    '</details>' +
    advance(job) +
    summary + unresolved(job)
  )
}

// Separate requests and direct assignments are shown to the requester
// in one timeline. Unlike a meeting they never share replies with the group.
function workTimeline(job: Task, connected: boolean, self?:Identity, earlier=false) {
  const say = timeline(self)
  const assignment = job.intent === 'delegate'
  const caption = assignment ? '私下委派' : job.intent === 'notice' ? '仅通知' : undefined
  const question = say({ at: job.created, text: job.text, instruction:assignment, caption })
  const separate = chatTurn(job) && job.intent === 'mention' && job.parts.length > 1
  if (chatTurn(job) && !separate) {
    let content = question
    for (const p of job.parts) {
      if (p.consultation && self) content += say({at:job.parts[0].answeredAt ?? job.created,
        sender:self, caption:'向'+p.agent.owner+'咨询',text:p.consultation})
      if (p.answer) content += say({at:p.answeredAt ?? job.created,sender:p.agent,text:p.answer,
        response:p.id,group:!earlier && !assignment,
        tail:p.calculationNote ? '<div class="caution">复核提示 · '+esc(p.calculationNote)+'</div>' : ''})
      if (p.ownerReply) content += say({at:p.answeredAt ?? job.created,sender:p.agent,owner:true,text:p.ownerReply})
      if (!p.answer && !active(p)) {
        content += '<p class="note">'+esc(p.error || labels[p.status])+'</p>'
        if (!earlier && !job.stopped && !job.paused && ['failed','overdue'].includes(p.status))
          content += '<button type="button" class="action" data-room="retryPart" data-part="'+esc(p.id)+'">'+
            (p.status === 'overdue' ? '重新检查答复' : '重试')+'</button>'
      }
    }
    if (job.held) content += '<p class="note">'+esc(job.held)+'</p>'
    if (job.summary) content += say({at:job.reportedAt ?? job.created,sender:job.parts[0].agent,
      caption:'汇总答复',text:job.summary})
    if (job.summaryError) content += '<p class="caution">'+esc(job.summaryError)+'</p>' +
      (earlier ? '' : '<button type="button" data-room="summarize">重新汇总</button>')
    if (assignment && !earlier && !job.stopped && !job.paused && !done(job))
      content += '<button type="button" class="action" data-room="stop">停止委派</button>'
    return content
  }
  const replies = job.parts.filter(p => p.answer || p.ownerReply).sort(byTime).map(p =>
    (p.answer ? groupSpeech(say, p, job.created, !separate, !earlier) : '') +
    (p.ownerReply ? say({ at: p.answeredAt ?? job.created, sender: p.agent, owner: true, text: p.ownerReply }) : ''),
  ).join('')
  // Earlier multi-mention turns share the feed, but controls must never
  // summarize, retry or edit a different (currently selected) turn.
  if (earlier) return question + replies + (job.summary
    ? '<div class="report"><strong>回复汇总</strong><div>' + reportBody(job.summary) + '</div></div>' : '')
  const received = job.parts.filter(p => p.answer).length
  const missing = job.parts.filter(needsAttention)
  const label = job.mode === 'same' ? '查看收件人' : '查看分工'
  const details = '<details class="handoffs" data-item="work-' + esc(job.id) +
    '"><summary>' + label + '<span>' + (missing.length ? missing.length + ' 项待处理' :
      received + ' / ' + job.parts.length + ' 已回复') + '</span></summary>' +
    job.parts.map(p => entry(p, true, false, !job.stopped && !job.writing, true)).join('') + '</details>'
  const waiting = job.parts.some(p => p.status === 'queued') ? advance(job)
    : job.mayAdvance ? '<button type="button" class="action" data-room="advance">' + advanceLabel(job) + '</button>' : ''
  const copy = job.summary
    ? '<button type="button" class="copy" data-room="copy">复制成果</button>' +
      '<button type="button" class="action" data-room="review">起草下一轮复核</button>'
    : ''
  const final = job.writing || job.summary || (done(job) && (job.stopped || (received && job.parts.length > 1)))
    ? transcript(job, 'result', connected) : ''
  return question + details + replies + waiting + final + copy + unresolved(job)
}

function deliveryIssues(job: Task, seats: Reply[], blocked: boolean, canPost: boolean) {
  if (!seats.length) return ''
  const reasons = new Map<string, string[]>()
  for (const part of seats) {
    const reason = part.error || labels[part.status] || '暂未回复'
    if (!reasons.has(reason)) reasons.set(reason, [])
    reasons.get(reason)!.push(part.agent.name)
  }
  const shared = blocked && reasons.size === 1
  const hint = shared ? esc([...reasons.keys()][0]) : '没有收到可用的发言。'
  const people = [...reasons].map(([reason, names]) =>
    '<div>' + esc(names.join('、')) + (shared ? '' : '<p>' + esc(reason) + '</p>') + '</div>',
  ).join('')
  const label = blocked ? '查看 ' + seats.length + ' 位成员' + (shared ? '' : '的状态') : seats.length + ' 位暂未发言'
  return (
    '<div class="delivery-issues">' +
    (blocked ? '<strong>本轮未分工</strong><p role="status">' + hint + '</p>' : '') +
    '<details data-item="issues-' + esc(job.id) + '-' + (job.interventions?.length ?? 0) +
    '"><summary>' + label + '</summary>' + people + '</details>' +
    (blocked && canPost ? '<button type="button" class="action" data-room="retryDraft">编辑重试消息</button>' : '') +
    '</div>'
  )
}

export function transcript(
  job: Task | undefined, tab: Reading, connected: boolean, stream = false, canPost = false,
  self?:Identity, earlier=false,
): string {
  if (!job)
    return `<div class="room-empty">${sound}<strong>还没有会议</strong>
  <div>${connected ? '在底部输入任务，选择「开会协作」。' : '可以先看看大家如何讨论和分工。<br>演练使用虚构角色，不会发送消息。'}</div></div>`
  if (stream && job.mode !== 'meeting') return workTimeline(job, connected,self,earlier)
  const talk = discussion(job)
  const speeches = talk.filter((p) => p.answer).sort(byTime)
  const contributions = job.parts.filter((p) => p.answer).length
  const error = (text?: string) => (text ? `<p class="caution">${esc(text)}</p>` : '')
  const memo = job.minutes
    ? meetingMemo(job.minutes)
    : error(job.minutesError)
  if (tab === 'discussion') {
    const quiet = talk.filter(
      (p) => !p.answer && ['recalled', 'overdue', 'failed', 'unavailable'].includes(p.status),
    )
    const rest =
      job.round === 'minutes'
        ? '正在整理会议要点…'
        : job.round === 'cancelled'
          ? '后续分工已停止'
          : inDebate(job) && !speeches.length
            ? '正在等待第一位发言…'
            : ''
    const say = stream ? timeline(self) : undefined
    const blocked = stream && noDiscussion(job)
    return (
      (say ? say({ at: job.created, text: job.text }) : '') +
      history(job, say) +
      speeches.map((p) => (say ? groupSpeech(say, p, job.created) : entry(p, false))).join('') +
      (stream
        ? deliveryIssues(job, blocked ? talk : quiet, blocked, canPost && connected)
        : quiet.length ? `<p class="note">${quiet.length} 位暂无有效发言</p>` : '') +
      (blocked ? '' : memo) +
      (job.round === 'discussion' ? advance(job) : '') +
      (stream && !blocked ? timelineEnd(job, connected) : '') +
      (rest ? `<p class="note">${rest}</p>` : '')
    )
  }
  if (tab === 'tasks') {
    if (job.round !== 'work')
      return '<p class="note">本轮拟分工</p>' + job.parts.map((p) => entry(p, true, true)).join('')
    return memo + handoffs(job) + advance(job)
  }
  const render = (text: string) => `<p class="note">${text}</p>`
  const summaryButton = (label: string) =>
    `<button type="button" class="action" data-room="summarize">${label}</button>`
  const included =
    summarySize(job) < job.parts.length ? `<span>已纳入 ${summarySize(job)} / ${job.parts.length} 份</span>` : ''
  const report = job.summary
    ? `<div class="report"><div class="caption"><strong>${reportTitle(job)}</strong>${included}</div>
    <div>${reportBody(job.summary)}</div></div>${reviewNote(job)}`
    : ''
  let next = ''
  if (job.writing) next = render('正在汇总本轮交付…')
  else if (job.stopped) next = render('已停止后续投递。')
  else if (!done(job)) next = advance(job) || render('各项分工完成后在这里汇总。')
  else if (!contributions) next = render('暂时没有可汇总的交付。')
  else if (connected && changedReport(job))
    next = summaryButton('纳入 ' + (contributions - summarySize(job)) + ' 份新交付并更新')
  else if (connected && job.reviewId) next = summaryButton('仅修订汇总')
  else if (!report)
    next = connected
      ? summaryButton(job.summaryError ? '重试汇总' :
          job.intent === 'mention' && job.mode === 'same' ? '汇总回复' : '汇总 ' + contributions + ' 份交付')
      : render('等待汇总…')
  return report + error(job.summaryError) + next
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
