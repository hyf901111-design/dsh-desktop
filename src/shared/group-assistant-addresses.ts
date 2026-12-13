export type GroupParticipant = { id: string; name: string; key: string; alias?: string }

const normalizeName = (name: string) => name.trim().replace(/^[@＠]/u, '').toLowerCase()
export function recipient(value: unknown, participants: GroupParticipant[], allowProtocolKey = true) {
  if (typeof value !== 'string') return
  const name = normalizeName(value)
  const exact = allowProtocolKey && participants.find(item => item.id === name || item.key.toLowerCase() === name)
  if (exact) return exact
  const matches = participants.filter(item => normalizeName(item.name) === name || (item.alias && normalizeName(item.alias) === name))
  return matches.length === 1 ? matches[0] : undefined
}

export function namesByPrefix(participants: GroupParticipant[]) {
  return [...new Set(participants.flatMap(item => [item.name, item.alias].filter((name): name is string => !!name)))].sort((a, b) => b.length - a.length)
}

export function takeName(text: string, names: string[]) {
  const value = text.replace(/^\s*[@＠]?/u, '')
  const name = names.find(candidate => value.slice(0, candidate.length).toLowerCase() === candidate.toLowerCase() &&
    !/^[\w-]/u.test(value.slice(candidate.length)))
  if (name) return { name, rest: value.slice(name.length).trimStart() }
}

export function normalizeGroupMentions(text: string, participants: GroupParticipant[], maxLength = Infinity) {
  const names = namesByPrefix(participants)
  const mentions = new Set<string>()
  let end = 0
  let normalized = ''
  // Keep literal mentions visible without selecting those assistants as recipients.
  for (const marker of text.matchAll(/```[\s\S]*?(?:```|(?![\s\S]))|^[\t ]*>[^\n]*$|`[^`\n]*`|([@＠])/gmu)) {
    if (!marker[1] || marker.index < end ||
        (marker.index > 0 && /[\w.@＠]/u.test(text[marker.index - 1]!))) continue
    const tail = text.slice(marker.index + 1)
    const target = takeName(tail, names)
    if (!target || !tail.toLowerCase().startsWith(target.name.toLowerCase())) continue
    const seat = recipient(target.name, participants, false)
    if (!seat) continue
    mentions.add(seat.id)
    normalized += text.slice(end, marker.index) + '@' + seat.name
    end = marker.index + 1 + target.name.length
  }
  normalized += text.slice(end)
  return { text: normalized.length <= maxLength ? normalized : text, mentions: [...mentions] }
}

export function explicitlyMentionsGroupAssistant(text: string, participants: GroupParticipant[], assistantId: string) {
  return normalizeGroupMentions(text, participants).mentions.includes(assistantId)
}

export function groupAssistantInstructions(text: string, participants: GroupParticipant[], replyTarget?: string) {
  const authored = text.replace(/```[\s\S]*?(?:```|(?![\s\S]))|^[\t ]*>[^\n]*$/gmu, '').trim()
  const addressedLines = authored.replace(/(`[^`\n]*`)|[，,；;。！？!?](?=[\t ]*(?:请[\t ]*|please[\t ]+)?[@＠])/giu,
    (separator, inlineCode: string | undefined) => inlineCode ?? (/[。！？!?]/u.test(separator) ? separator + '\n' : '\n')).split('\n')
  const names = namesByPrefix(participants)
  const tasks = new Map<string, string>()
  let targets: string[] = []
  let body: string[] = []
  const save = () => {
    const task = body.join('\n').trim()
    if (task) for (const id of targets) tasks.set(id, [tasks.get(id), task].filter(Boolean).join('\n'))
  }
  for (const line of addressedLines) {
    let rest = line.trim().replace(/^(?:请\s*|please\s+)(?=[@＠])/iu, '')
    const addressed: string[] = []
    while (/^[@＠]/u.test(rest)) {
      const target = takeName(rest, names)
      const seat = target && recipient(target.name, participants, false)
      if (!target || !seat) break
      addressed.push(seat.id)
      rest = target.rest.replace(/^[:：,，、\s]+/u, '')
        .replace(/^(?:(?:以及|和|与|及)\s*|and\s+)(?=[@＠])/iu, '')
    }
    if (addressed.length) {
      save()
      targets = body.some(part => part.trim()) ? addressed : [...targets, ...addressed]
      body = [rest]
    } else body.push(line)
  }
  save()
  if (!tasks.size && replyTarget && authored && !/^[@＠]/u.test(authored)) tasks.set(replyTarget, authored)
  return tasks
}

export function unquotedGroupText(text: string) {
  return text.replace(/\x60{3}[\s\S]*?(?:\x60{3}|(?![\s\S]))|^[\t ]*>[^\n]*$|\x60[^\x60\n]*\x60|[“「『"][^”」』"\n]*[@＠][^”」』"\n]*[”」』"]/gmu, '')
}

// Models sometimes address peers in reply while returning status=resolved.
// Only recover direct instructions, not quoted history, thanks or status reports.
export function directedGroupTasks(text: string, participants: GroupParticipant[]) {
  const tasks = new Map<string, string>()
  const shared = new Map<string, string>()
  if (!participants.length || !/[@＠]/u.test(text)) return tasks
  const authored = unquotedGroupText(text)
    .replace(/^[\t ]*(?:请|麻烦|有请|交给|请让|由|请安排|让)\s*(?=[@＠])/gmu, '')
    .replace(/^[\t ]*(?:\d+[.、)]|[-*•])\s*(?=[@＠])/gmu, '')
    .replace(/[；;。！？!?](?=[\t ]*(?:请\s*)?[@＠])/gu, '\n')
  for (const block of authored.split(/\n(?=[\t ]*(?:请\s*|please\s+)?[@＠])/iu)) {
    if (!/^\s*(?:请\s*|please\s+)?[@＠]/iu.test(block)) continue
    const addressed = groupAssistantInstructions(block, participants)
    for (const [id, task] of addressed) {
      if (/^(?:[@＠]|谢谢|感谢|辛苦了|已|不用|无需|请勿|请不要|不要|不必|请稍等|请稍候)/u.test(task)) continue
      const instruction = /^(?:请|麻烦|劳烦|负责|各自|分别|帮忙|帮我|能否|能不能|核对|复核|整理|补充|补齐|确认|检查|列出|给出|提供|汇总|回复|跟进|做一?个|写一?|发一下|你怎么看|你觉得)|\b(?:please|can you|could you|review|check|verify|summarize)\b/iu
      const followup = /(?:现在|立刻|马上|赶紧|务必|尽快|请你|请再|还需|需要你|请把|你来|你负责)[^。！？\n]{0,90}(?:把|请|写|核|列|补|提交|检查|确认|整理|给出|汇总|回复)/u
      if (!followup.test(task) && (!instruction.test(task) ||
          /^(?:核对|复核|整理|提供|负责|检查|补充|回复|确认|汇总|提交|给出|写)(?:的|过|了|完|好|中)/u.test(task))) continue
      const destination = addressed.size > 1 ? shared : tasks
      destination.set(id, [destination.get(id), task].filter(Boolean).join('\n'))
    }
  }
  // A shared call for attention must not displace the individual assignments below it.
  for (const [id, task] of shared) if (!tasks.has(id)) tasks.set(id, task)
  return tasks
}

export function requestsGroupCollaboration(instruction: string) {
  if (/^(?:(?:请|帮我|麻烦你)\s*)*(?:不要|别|不用|无需|不必|先别|如何|怎么|怎样|为什么)|^(?:please\s+)?(?:don['’]t|do not|no need|how|why)\b/iu.test(instruction)) return false
  const people = String.raw`(?:大家|各位(?:智能体|agents?)?|群里(?:的)?(?:其他|所有)?(?:智能体|agents?)|(?:其他(?:几[个位名])?|别的|其余|其他几个)(?:的)?\s*(?:智能体|agents?)|(?:两|几)[位个名](?:智能体|agents?))`
  const directive = new RegExp(String.raw`^(?:(?:请(?:你)?|帮我|麻烦你|你|先|然后|再|能不能|能否)\s*)*(?:让|叫|组织|协调|召集|带上|邀请|拉上|找|请|把[^。！？；\n]{1,24}(?:分给|交给)|跟|和|与|同)\s*${people}[^。！？；\n]{0,30}(?:讨论|分工|协作|配合|一起|共同|参与|评审|复核|各自|分别)`, 'iu')
  return instruction.split(/[。！？；，,;!\n]/u).some(clause => directive.test(clause.trim())) ||
    /^(?:(?:请|帮我)\s*)?(?:大家|各位(?:智能体)?|你们|群里(?:的)?智能体)\s*(?:在群里)?\s*(?:一起|共同|分工|讨论|协作)/u.test(instruction) ||
    /^(?:please\s+)?(?:work|coordinate|collaborate|discuss|team up)\b[^.!?\n]{0,45}\b(?:with|among)\s+(?:(?:the\s+)?(?:other|remaining|all)\s+)?(?:agents|assistants)\b/iu.test(instruction)
}
