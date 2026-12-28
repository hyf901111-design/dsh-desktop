// Labels and routing use exactly the same roster, including duplicate names.
export function memberName(person, people) {
  const matches = people.filter(p => p.name === person.name)
  if (matches.length < 2) return person.name
  const ordinal = matches.map(p => p.id).sort().indexOf(person.id) + 1
  return person.name + (person.mine ? '（我）' : '（同名 ' + ordinal + '）')
}

export function mentions(text, people) {
  return parseMentions(text, people)
}

// Speak the names in message order, using the same resolved spans as the
// recipient picker. A literal @ (e.g. in an email) is not a person's name.
export function spokenMentions(text, people) {
  if (!/[@＠]/u.test(text)) return text
  let spoken = '', offset = 0
  const { error } = parseMentions(text, people, (start, end, person, alias) => {
    const between = text.slice(offset, start)
    spoken += offset && !between.trim() ? '、' : between
    spoken += alias === person.name && person.owner ? person.owner : alias
    offset = end
  })
  if (error || !offset) return text
  const rest = text.slice(offset)
  return spoken + (/^\s+[^\s\p{P}]/u.test(rest) ? '，' + rest.trimStart() : rest)
}

function parseMentions(text, people, onMatch) {
  const names = new Map()
  for (const p of people) {
    const values = [memberName(p,people), p.name, p.owner]
    if (p.mine) values.push('我','自己','我的分身','我的数字分身','自己的数字分身')
    for (const value of values) if (value) {
      if (!names.has(value)) names.set(value, new Set())
      names.get(value).add(p)
    }
  }
  const aliases = [...names.keys()].sort((a,b) => b.length - a.length)
  const recipients = new Set()
  const parts = []
  let offset = 0
  for (const match of text.matchAll(/[@＠]/gu)) {
    const i = match.index
    if (i < offset) continue
    const rest = text.slice(i+1)
    // Keep email addresses intact. A misspelled or ambiguous mention must
    // never become a public broadcast, including after a roster change.
    if (i && /[\w.+-]/.test(text[i-1]) && /^[\w-]+(?:\.[\w-]+)+/.test(rest)) continue
    const alias = aliases.find(name => rest.startsWith(name) &&
      (rest.length === name.length || /^[\s@＠\p{P}]|^(?:请|帮|来|能否|你|把|说|去|做|给|负责|一起|看看|整理|准备|写)/u.test(rest.slice(name.length))))
    const ids = names.get(alias)
    if (!ids || ids.size !== 1) return {
      ids:[], body:text, error:ids ? '有同名成员，请从 @ 菜单选择具体分身。' : '没有识别到 @ 的成员，请从当前名单重新选择。',
    }
    const [recipient] = ids
    recipients.add(recipient.id)
    parts.push(text.slice(offset,i))
    offset = i + 1 + alias.length
    onMatch?.(i, offset, recipient, alias)
  }
  parts.push(text.slice(offset))
  const ids = people.filter(p => recipients.has(p.id)).map(p => p.id)
  return {ids,body:ids.length ? parts.join('').trim().replace(/^[，,、:：\s]+/u,'') : text.trim()}
}

export const broadcastId = '@broadcast'
