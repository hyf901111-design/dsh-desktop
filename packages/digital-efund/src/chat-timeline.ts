import { esc, labels, type Task, type Reply } from './collaboration'
import type { Identity } from './identity'
import { portrait } from './portraits'
import { groupMessage, type MessageStamp } from './chat-behavior'

function clock(ms: number) {
  const date = new Date(ms)
  const today = new Date()
  const prefix =
    date.toDateString() === today.toDateString()
      ? ''
      : date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) + ' '
  return prefix + date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

// Produce the same reading order, compact runs of messages and avatar layout
// as the client's group chat, inside the isolated conversation document.
export function timeline(self?: Identity) {
  let prior: MessageStamp | undefined
  return function message(options: {
    at: number
    text: string
    sender?: Identity
    instruction?: boolean
    caption?: string
    owner?: boolean
    response?: string
    tail?: string
    changes?: string
    group?: boolean
    forward?: boolean
  }) {
    const { at, text, owner, group, response, tail, changes } = options
    const mine = !options.sender
    const sender = options.sender ?? (options.instruction ? undefined : self)
    const stamp = { senderId: !mine && sender ? (owner ? 'owner/' : 'agent/') + sender.id : 'me', createdAt: at }
    const { showTime, continued: sameSender } = groupMessage(stamp, prior)
    const continued = sameSender && changes === undefined
    prior = stamp
    const when = showTime ? '<time class="im-time-divider">' + clock(at) + '</time>' : ''
    const name = sender ? (owner ? sender.owner + '（本人）' : sender.name) : '我'
    const who = options.caption ?? (sender?.mine && !owner && !mine ? '自主回应' : '')
    const avatar =
      !sender || owner
        ? '<span aria-hidden="true" class="im-message-avatar self">' +
          esc(sender ? Array.from(sender.owner)[0] : '我') +
          '</span>'
        : group
          ? '<button type="button" class="im-message-avatar portrait" data-room="locate" data-id="' +
            esc(sender.id) +
            '" aria-label="在场景中找到' +
            esc(name) +
            '" title="在场景中找到' +
            esc(name) +
            '">' +
            portrait(sender) +
            '</button>'
          : '<span class="im-message-avatar portrait">' + portrait(sender) + '</span>'
    const label =
      (sender || options.instruction) && !continued
        ? '<div class="im-sender"><strong>' +
          esc(name) +
          '</strong>' +
          (who ? '<span>' + esc(who) + '</span>' : '') +
          '</div>'
        : ''
    const reply =
      options.forward && response
        ? '<button type="button" class="forward-reply" data-room="forward" data-part="' + esc(response) +
          '" aria-label="交给同伴复核" title="交给同伴复核"><svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
          '<path d="M13 5.7a.9.9 0 0 1 1.48-.69l6.95 6.32a.9.9 0 0 1 0 1.34l-6.95 6.32A.9.9 0 0 1 13 18.3V14H3.35A1.35 1.35 0 0 1 2 12.65v-1.3A1.35 1.35 0 0 1 3.35 10H13V5.7Z"/></svg></button>'
        : group && sender && response
        ? '<button type="button" class="mention-speaker" data-room="mention" data-id="' +
          esc(sender.id) +
          '" aria-label="在群里提及' +
          esc(name) +
          '" title="在群里提及' +
          esc(name) +
          '">@</button>'
        : ''
    const ref =
      response && sender ? ' data-person="' + esc(sender.id) + '" data-response="' + esc(response) + '"' : ''
    return (
      when +
      '<article class="im-message' +
      (group && sender ? ' speech' : changes !== undefined ? ' amendment' : '') +
      '" data-mine="' +
      mine +
      '" data-continued="' +
      continued +
      '"' +
      ref +
      '>' +
      (continued ? '' : avatar) +
      '<div class="im-message-body">' +
      label +
      '<div class="im-bubble-stack"><div class="im-bubble words" title="' +
      clock(at) +
      '">' +
      esc(text) +
      (changes ?? '') +
      '</div>' +
      (tail ?? '') +
      '</div></div>' +
      reply +
      '</article>'
    )
  }
}

export function directHistory(jobs: Task[], self?:Identity) {
  const say = timeline(self)
  return jobs
    .map((job) => {
      const p = job.parts[0]
      if (!p) return ''
      const retry = !job.stopped && !job.writing && ['failed', 'overdue'].includes(p.status)
      const action = p.answer
        ? '<button type="button" class="action forward" data-handoff="' +
          esc(p.id) +
          '" data-job="' +
          esc(job.id) +
          '">交给同伴复核</button>'
        : retry
          ? '<button type="button" class="action" data-retry="' +
            esc(p.id) +
            '" data-job="' +
            esc(job.id) +
            '">' +
            (p.status === 'overdue' ? '重新检查答复' : '重试') +
            '</button>'
          : ''
      return (
        say({ at: job.created, text: job.text }) +
        (p.answer
          ? say({ at: p.answeredAt ?? job.created, sender: p.agent, text: p.answer, tail: action })
          : '<div class="thread-status">' + esc(p.error || labels[p.status]) + action + '</div>') +
        (p.ownerReply
          ? say({ at: p.answeredAt ?? job.created, sender: p.agent, owner: true, text: p.ownerReply })
          : '')
      )
    })
    .join('')
}

export function groupSpeech(say: ReturnType<typeof timeline>, p: Reply, at: number, forward = false, interactive = true) {
  const tail =
    (p.deferred ? '<span class="note">补充发言 · 本轮未分工</span>' : '') +
    (p.calculationNote ? '<div class="caution">复核提示 · ' + esc(p.calculationNote) + '</div>' : '')
  return say({ sender: p.agent, group: interactive, response: p.id, at: p.answeredAt ?? at, text: p.answer ?? '', tail, forward: interactive && forward })
}
