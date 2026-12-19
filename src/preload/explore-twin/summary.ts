import type { AssistantSkill, AthenaProfile } from '../../shared/athena-profile'
import type { AssistantMemoryDocument } from '../../shared/messaging'
import type { KnowledgeFolder } from '../../shared/knowledge-library'

type Kind = AssistantMemoryDocument['rows'][number]['kind']
export type MemoryPreview = { enabled: boolean; count: number; excerpts: string[]; categories: Map<Kind, number> }

// The assistant service already filters expired/inactive rows and sorts by last confirmation.
// Keep only short, distinct excerpts in the overview, never the editable Markdown or its hash.
export function previewMemory(document: AssistantMemoryDocument): MemoryPreview | null {
  if (document.error) return null
  const { enabled, rows } = document
  const excerpts: string[] = []
  const kinds = new Set<Kind>()
  const categories = new Map<Kind, number>()
  if (enabled) for (const row of rows) {
    categories.set(row.kind, (categories.get(row.kind) ?? 0) + 1)
    if (kinds.has(row.kind) || excerpts.length === 2 || (excerpts[0]?.length ?? 0) > 36) continue
    const content = row.content.trim().replace(/^#+\s+[^\n]+\n+/u, '').replace(/^[-*]\s+/u, '').replace(/\s+/gu, ' ')
    const sentence = content.split(/(?<=[。！？])|(?<=[.!?])\s+/u, 1)[0] || row.title.trim()
    if (!sentence || excerpts.includes(sentence)) continue
    kinds.add(row.kind)
    excerpts.push(Array.from(sentence).length > 96 ? Array.from(sentence).slice(0, 95).join('') + '…' : sentence)
  }
  return { enabled, count: rows.length, excerpts, categories }
}

export function memorySummary(memory: MemoryPreview | null | undefined, en: boolean) {
  if (memory === undefined) return en ? 'Reading memories…' : '正在读取记忆…'
  if (memory === null) return en ? 'Couldn’t load memories. Open Manage to retry.' : '暂时无法读取记忆，可在「管理记忆」中重试。'
  if (!memory.enabled) {
    if (!memory.count) return en ? 'Memory is off. Turn it on to remember your preferences.' : '记忆已关闭。开启后，分身可以记住你的偏好。'
    return en ? 'Memory is off. Saved memories are kept but won’t be used.' : '记忆已关闭。已有记忆会保留，暂不用于回复。'
  }
  if (!memory.count) return en ? 'No memories yet. Add a preference, such as how to address you.' : '还没有记忆。可以先告诉分身，你希望它怎么称呼你。'
  const names = en ? { preference: 'Preferences', background: 'Background', decision: 'Decisions', progress: 'Progress' }
    : { preference: '偏好', background: '背景', decision: '约定', progress: '进度' }
  const breakdown = [...memory.categories].map(([kind, count]) => names[kind] + ' ' + count).join(' · ')
  if (!memory.excerpts.length) return breakdown
  if (memory.count > 2 && memory.categories.size > 1) return breakdown + '\n' + memory.excerpts[0]
  return memory.excerpts.join(en ? ' ' : '　')
}

export function knowledgeSharing(profile: AthenaProfile, en: boolean) {
  const active = profile.groupMentionEnabled !== false
  const groups = active && (profile.cloudKnowledge || profile.knowledgeFolderId) && profile.shareGroupKnowledge
  const contacts = active && profile.cloudKnowledge && profile.shareContactCloudKnowledge
  if (groups && contacts) return en ? 'Groups and contacts' : '群成员和联系人'
  if (groups) return en ? 'Group members' : '群成员'
  if (contacts) return en ? 'Contacts' : '联系人'
  return en ? 'Only you' : '仅自己'
}

export function knowledgeSummary(profile: AthenaProfile, folders: KnowledgeFolder[] | null | undefined,
  cloudAvailable: boolean, en: boolean) {
  if (profile.cloudKnowledge) {
    if (!cloudAvailable) return en ? 'Cloud library currently unavailable.' : '已选云端知识库，当前暂不可用。'
    return en ? 'Cloud library · ' + knowledgeSharing(profile, true) : '云端知识库 · ' + knowledgeSharing(profile, false) + '可查阅'
  }
  if (profile.knowledgeFolderId) {
    if (folders === undefined) return en ? 'Checking the selected folder…' : '正在读取已选知识库…'
    if (folders === null) return en ? 'Couldn’t check the selected folder.' : '暂时无法读取已选文件夹。'
    const folder = folders.find(item => item.id === profile.knowledgeFolderId)
    if (!folder) return en ? 'Selected folder unavailable on this device.' : '已选文件夹在本机不可用，请重新选择。'
    return en ? 'Local folder “' + folder.name + '” · Requires this device online' : '本机文件夹「' + folder.name + '」· 需本机在线'
  }
  return en ? 'All knowledge bases, only in your private chat.' : '可查阅全部知识库，仅限本人私聊。'
}

export function skillSummary(profile: AthenaProfile, skills: AssistantSkill[] | null | undefined, en: boolean) {
  const selected = profile.skillIds ?? []
  const published = new Map(profile.instructionSkills?.map(skill => [skill.id, skill.name]))
  if (!selected.length && !published.size) return en ? 'Can draft documents and open apps. Add your go-to skills.' : '可新建文档、打开应用，还可以添加常用技能。'
  if (selected.length && skills === undefined) return en ? 'Reading skills…' : '正在读取技能…'
  if (selected.length && skills === null) return en ? 'Couldn’t check local skills.' : '暂时无法读取本机技能。'
  const local = new Map(skills?.filter(skill => skill.enabled).map(skill => [skill.id, skill.name]))
  const names: string[] = []
  let unavailable = 0
  for (const id of new Set([...selected, ...published.keys()])) {
    const name = selected.includes(id) && local.get(id)
    const copy = published.get(id)
    if (name) names.push(name)
    else if (copy) names.push(copy + (en ? ' (cloud instructions)' : '（云端指令）'))
    else unavailable++
  }
  const summary = names.slice(0, 3).join(en ? ', ' : '、') + (names.length > 3
    ? (en ? ' +' + (names.length - 3) + ' more' : '等 ' + names.length + ' 项技能') : '')
  return [summary, unavailable ? (en ? unavailable + ' unavailable locally' : unavailable + ' 项技能在本机不可用') : '']
    .filter(Boolean).join(' · ')
}
