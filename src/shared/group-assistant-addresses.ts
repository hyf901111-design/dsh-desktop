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
