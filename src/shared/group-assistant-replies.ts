import { authoredInstruction } from '../../packages/dsh-research-task-runtime/client-web-scope.js'
import { MESSAGING_GROUP_TASK_LIMIT, MESSAGING_TEXT_LIMIT, type MessagingGroupAssignment } from './messaging.ts'
import { directedGroupTasks, namesByPrefix, normalizeGroupMentions, unquotedGroupText, recipient, requestsGroupCollaboration, takeName, type GroupParticipant } from './group-assistant-addresses.ts'

type Handoffs = Map<string, string>

export function groupResultIsPrivateOnly(text: string) {
  const task = authoredInstruction(text)
  return /(?:只|仅).{0,8}(?:我可见|我私聊|发给我|私下|私聊)|(?:不要|不用|无需|禁止|别|请勿).{0,15}(?:发|分享到|上传到)(?:到|给)?(?:本群|群里|群内|这个群|群聊)|\b(?:only to me|do not share with the group)\b/iu.test(task)
}

function assignmentsInText(text: string, participants: GroupParticipant[], includeNamedAssignments: boolean, scanInlineMentions = true): Handoffs {
  const names = namesByPrefix(participants)
  const assignments: Handoffs = new Map()
  for (const raw of text.split(/[\n。！？；]+/u)) {
    let line = raw.trim().replace(/^(?:\d+[.、)]|[-*•])\s*/u, '')
    if (!takeName(line, names) && !/^(?:请|让|交给|由|安排)/u.test(line))
      line = line.replace(/^[^，、：:]{1,16}[：:]\s*/u, '')
    const directive = /^(?:请|让|交给|由|安排)\s*/u.exec(line)?.[0] ?? ''
    let rest = line.slice(directive.length)
    let target = takeName(rest, names)
    const ids: string[] = []
    while (target) {
      const seat = recipient(target.name, participants, false)
      if (seat) ids.push(seat.id)
      rest = target.rest
      const next = /^(?:以及|和|与|及|、|，|,)\s*/u.exec(rest)?.[0]
      target = next ? takeName(rest.slice(next.length), names) : undefined
    }
    const task = rest.replace(/^[:：,，]\s*/u, '').trim()
    const explicit = /^[＠@]/u.test(line.slice(directive.length))
    if (!task || !(explicit || includeNamedAssignments && (directive || /^负责/u.test(task)))) continue
    for (const id of ids) if (!assignments.has(id)) assignments.set(id, task)
  }
  // Older model replies can put an explicit @ in the middle of a sentence.
  for (const marker of scanInlineMentions ? text.matchAll(/[@＠]/gu) : []) {
    const target = takeName(text.slice(marker.index + 1), names)
    if (!target) continue
    const seat = recipient(target.name, participants, false)
    const task = target.rest.split(/[\n。！？；@＠]/u)[0]?.replace(/^[:：,，]\s*/u, '').trim()
    if (seat && task && !assignments.has(seat.id)) assignments.set(seat.id, task)
  }
  return assignments
}

export function requestedGroupCollaboration(text: string, lead: GroupParticipant, participants: GroupParticipant[]) {
  const instruction = authoredInstruction(text).replaceAll(`@${lead.name}`, '').replaceAll(`＠${lead.name}`, '')
    .replace(/^[\s,，:：]+/u, '').trim()
  if (/^(?:请)?(?:不要|别|不用|无需|不必|先别)/u.test(instruction)) return
  if (requestsGroupCollaboration(instruction)) return 'everyone' as const
  const named = assignmentsInText(instruction.replace(/^你(?=让|请|安排)/u, ''), participants, true, false)
  return named.size ? named : undefined
}

export function groupAssistantReply(output: string, participants: GroupParticipant[], eligible: ReadonlySet<string>,
  requested?: 'everyone' | Handoffs) {
  const raw = output.trim()
  const json = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu)?.[1] ?? raw
  let text = raw
  let status: unknown
  const handoffs: Handoffs = new Map()
  if (json.startsWith('{')) {
    try {
      const decision = JSON.parse(json)
      status = decision.status
      text = typeof decision.reply === 'string' ? decision.reply.trim() : ''
      if ((status === 'handoff' || requested) && Array.isArray(decision.handoffs)) {
        for (const entry of decision.handoffs) {
          const member = recipient(entry?.to ?? entry?.id, participants)
          if (member && eligible.has(member.id) && typeof entry?.task === 'string' && entry.task.trim() && !handoffs.has(member.id))
            handoffs.set(member.id, entry.task)
        }
      }
    } catch { text = '' }
  }

  const directed = directedGroupTasks(text, participants)
  for (const [id, task] of directed) {
    if (eligible.has(id) && !handoffs.has(id)) handoffs.set(id, task)
  }
  if (status === 'handoff' || requested) {
    for (const [id, task] of assignmentsInText(unquotedGroupText(text), participants, true)) {
      if (eligible.has(id) && !handoffs.has(id)) handoffs.set(id, task)
    }
  }
  if (requested === 'everyone') {
    const fallbackTasks = [
      '请围绕原始请求，提出一个已有分工尚未覆盖的具体做法。',
      '请从依据和可行性角度核对方案，补充容易遗漏的问题。',
      '请梳理可执行的下一步、先后顺序和仍需确认的事项。'
    ]
    let fallback = 0
    for (const id of eligible) if (!handoffs.has(id))
      handoffs.set(id, fallbackTasks[fallback++] ?? '请补充一项同伴尚未覆盖的具体意见，说明依据和影响。')
  } else if (requested) {
    for (const [id, task] of requested) if (eligible.has(id) && !handoffs.has(id)) handoffs.set(id, task)
  }

  const lines: string[] = []
  const groupAssignments: MessagingGroupAssignment[] = []
  let length = 0
  const normalized = directed.size ? normalizeGroupMentions(text, participants, MESSAGING_TEXT_LIMIT).text : text
  for (const member of participants) {
    const task = handoffs.get(member.id)?.replace(/\s+/gu, ' ').trim().slice(0, MESSAGING_GROUP_TASK_LIMIT)
    if (!task) continue
    const line = `@${member.name} ${task}`
    if (length + line.length + 1 > MESSAGING_TEXT_LIMIT - MESSAGING_GROUP_TASK_LIMIT) break
    length += line.length + 1
    groupAssignments.push({ assistantId: member.id, task })
    if (!normalized.includes(line) && (directed.get(member.id) !== handoffs.get(member.id) || !normalized.includes('@' + member.name)))
      lines.push(line)
  }
  const skipped = [...directed.keys()].filter(id => !groupAssignments.some(item => item.assistantId === id))
  const notice = skipped.length ? '\n\n' + participants.filter(member => skipped.includes(member.id)).map(member => member.name).join('、') +
    ' 未派单。本轮无法继续交办，请在群里直接点名发起新任务。' : ''
  if (!groupAssignments.length) {
    if (notice) return { text: text.slice(0, MESSAGING_TEXT_LIMIT - notice.length) + notice, mentions: [] }
    if (status === 'handoff' || requested)
      return { text: `${text.slice(0, MESSAGING_TEXT_LIMIT - 24)}\n\n本轮没有可接续处理的智能体。`.trim(), mentions: [] }
    return { text: (text || '这次没能整理出可靠结论，请稍后再试。').slice(0, MESSAGING_TEXT_LIMIT), mentions: [] }
  }
  const tasks = (lines.length ? '\n\n' + lines.join('\n') : '') + notice
  const intro = normalized || '请各位按下面的分工处理并汇报。'
  const body = intro.length + tasks.length <= MESSAGING_TEXT_LIMIT ? intro + tasks
    : groupAssignments.map(item => '@' + participants.find(p => p.id === item.assistantId)!.name + ' ' + item.task).join('\n')
  return { text: body,
    mentions: groupAssignments.map(item => item.assistantId), groupAssignments }
}
