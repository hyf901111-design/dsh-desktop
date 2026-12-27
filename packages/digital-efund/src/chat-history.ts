import type { Reply, Task } from './collaboration'
import type { Identity } from './identity'

export type ChatLine = {
  key: string
  at: number
  text: string
  sender?: Identity
  owner?: boolean
  label?: string
  note?: string
}
export type ChatHistory = { self?: Identity; lines: ChatLine[] }
export type ChatWelcome = {
  mode: 'map' | 'room' | 'preview'
  faces: Pick<Identity, 'id' | 'character' | 'appearance'>[]
}

// A batch of replies can be observed in the same millisecond. Preserve the
// delivery sequence, rather than falling back to seating / assignment order.
function inOrder(parts: Reply[]) {
  return [...parts].sort((a, b) =>
    (a.answeredAt ?? 0) - (b.answeredAt ?? 0) || (a.arrival ?? 0) - (b.arrival ?? 0))
}

// The host passes just the current session. Do not forward unsent text,
// plans, delivery instructions or controls to the transcript document.
export function chatHistory(jobs: Task[], self?: Identity): ChatHistory {
  const lines: ChatLine[] = []
  for (const job of jobs) {
    const key = job.id
    lines.push({ key, at: job.created, text: job.text })
    const seen = new Set<string>()
    const turns = [...(job.past ?? []), job]
    for (const [index, turn] of turns.entries()) {
      const change = index ? job.interventions?.[index - 1] : undefined
      const start = change?.at ?? job.created
      if (change) {
        const edits = change.edits.map(edit => {
          const name = turn.parts.find(part => part.agent.id === edit.agent)?.agent.name
          return (name ? '@' + name + ' ' : '') + edit.brief
        })
        const text = [change.text, ...edits].filter(Boolean).join('\n')
        if (text) lines.push({ key: key + '/' + change.id, at: start, text })
      }
      let last = start
      const add = (part: Reply) => {
        if (seen.has(part.id)) return
        seen.add(part.id)
        const at = part.answeredAt ?? last
        const id = key + '/' + part.id
        if (part.answer) {
          lines.push({ key: id, at, sender: part.agent, text: part.answer, note: part.calculationNote })
          last = Math.max(last, at)
        } else if (part.error && ['failed', 'unavailable', 'overdue'].includes(part.status)) {
          lines.push({ key: id, at, label: part.agent.name, text: part.error })
        }
        if (part.ownerReply) {
          lines.push({ key: id + '/owner', at: part.ownerRepliedAt ?? at, sender: part.agent, owner: true, text: part.ownerReply })
        }
      }
      // A discussion becomes a separate list when the meeting moves on to
      // assignments. Use the delivery ID so promotion never doubles a reply.
      if (turn.discussion) inOrder(turn.discussion).forEach(add)
      if (turn.minutes) {
        last = turn.assignedAt ?? last
        lines.push({ key: key + '/minutes/' + index, at: last, label: '会议纪要', text: turn.minutes })
      }
      inOrder(turn.parts).forEach(add)
      if (turn.summary) lines.push({
        key: key + '/summary/' + index, at: turn.reportedAt ?? last,
        label: '协作成果', text: turn.summary, note: turn === job ? job.warnings?.join('\n') : undefined,
      })
    }
  }
  lines.sort((a, b) => a.at - b.at)
  return { self, lines }
}
