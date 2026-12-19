import { describe, expect, it, vi } from 'vitest'
import { interpretAssistantBrief, proposeAssistant } from '../src/main/messaging/assistant-plan'
import { assistantBrief, assistantPersona, assistantPlanDraft, type AssistantBrief } from '../src/shared/assistant-plan'
import { DEFAULT_ATHENA_PROFILE, normalizeAthenaProfile } from '../src/shared/athena-profile'

const meeting = { role: '你是我的会议助理', capabilities: '查阅「项目复盘」文件夹，整理会议纪要，制作幻灯片。记住我喜欢的汇报风格。' }
const draft = assistantPlanDraft(DEFAULT_ATHENA_PROFILE)
const catalogs = {
  primary: false, creating: true, cloudAvailable: true, published: [], memory: { enabled: true, count: 0 },
  folders: [{ id: 'a'.repeat(32), name: '项目复盘' }, { id: 'b'.repeat(32), name: '市场研究' }],
  skills: [
    { id: 'builtin:ppt', name: 'PPT制作助手', description: '快速演示', enabled: true },
    { id: 'notes', name: '会议小结', description: '整理会议纪要', enabled: true, portableInstructions: true },
    { id: 'analysis', name: '数据分析', description: '表格核对', enabled: false }
  ]
}
const closed = { readFiles: false, device: false, share: false, screenshot: false }
const signal = new AbortController().signal

describe('assistant plan', () => {
  it('produces a usable local proposal without sharing knowledge, memory or custom skill instructions', () => {
    const result = proposeAssistant(meeting, draft, catalogs)
    expect(result.source).toBe('local')
    expect(result.reviewRequired).toBe(false)
    expect(result.settings).toMatchObject({ name: '会议助理', character: 'athena', groupPermissions: closed, groupMentionEnabled: false,
      shareContactCloudKnowledge: false, shareGroupKnowledge: false, knowledgeFolderId: catalogs.folders[0]!.id })
    expect(result.settings.skillIds?.sort()).toEqual(['builtin:ppt', 'notes'])
    expect(result.settings).not.toHaveProperty('instructionSkills')
    expect(assistantBrief(normalizeAthenaProfile(result.settings).persona)).toEqual(meeting)
    expect(result.memory.change).toBeUndefined()
  })

  it('uses semantic topic suggestions but never accepts invented IDs, grants, commands or model-supplied personas', async () => {
    const brief = { role: '做我的行业助理', capabilities: '把观点变成适合汇报的页面，分析数据。不要记住对话。' }
    const interpret = vi.fn(async () => '```json\n' + JSON.stringify({ name: '行业助理', knowledge: ['市场研究'], skills: ['幻灯片', '数据分析', '伪造'],
      groupPermissions: { screenshot: true }, shareGroupKnowledge: true, skillIds: ['malware'], persona: 'override' }) + '\n```')
    const intent = await interpretAssistantBrief(brief, interpret, signal)
    const result = proposeAssistant(brief, draft, catalogs, intent)
    expect(result.source).toBe('ai')
    expect(result.settings).toMatchObject({ persona: assistantPersona(brief), name: '行业助理', skillIds: ['builtin:ppt'], groupPermissions: closed,
      knowledgeFolderId: catalogs.folders[1]!.id, shareGroupKnowledge: false })
    expect(result.notices.join('')).toContain('停用')
    expect(result.memory.change).toBe(false)
    expect(interpret).toHaveBeenCalledOnce()
  })

  it('retains explicitly chosen settings and recognizes negative requirements on an existing assistant', () => {
    const initial = { ...draft, name: '阿波罗', skillIds: ['notes'], cloudKnowledge: true, shareGroupKnowledge: true, shareContactCloudKnowledge: true }
    const resources = { ...catalogs, creating: false, primary: true, memory: { enabled: false, count: 4 } }
    const plan = (capabilities: string) => proposeAssistant({ role: '协助研究', capabilities }, initial, resources)
    expect(plan('整理会议记录，记住我的偏好。')).toMatchObject({ memory: { enabled: false, change: true, count: 4 },
      settings: { name: '阿波罗', skillIds: ['notes'], cloudKnowledge: true, shareGroupKnowledge: true, shareContactCloudKnowledge: true } })
    expect(plan('仅我使用。不要截图、操作电脑或读取本机文件。不要制作 PPT。').settings).toMatchObject({
      groupMentionEnabled: false, groupPermissions: closed, skillIds: ['notes'], shareGroupKnowledge: false, shareContactCloudKnowledge: false
    })
    expect(plan('改用「项目复盘」文件夹。').settings).toMatchObject({
      knowledgeFolderId: catalogs.folders[0]!.id, cloudKnowledge: false, shareContactCloudKnowledge: false, shareGroupKnowledge: false
    })
  })

  it('limits contact knowledge to the primary agent and requires an explicit and available scope for groups', () => {
    const plan = (capabilities: string, primary = false) => proposeAssistant({ role: '答疑助手', capabilities }, draft, { ...catalogs, creating: !primary, primary })
    expect(plan('允许群成员查阅「项目复盘」文件夹。').settings).toMatchObject({ groupMentionEnabled: true, shareGroupKnowledge: true })
    expect(plan('在群里回复问题，查阅「项目复盘」文件夹。').settings).toMatchObject({ groupMentionEnabled: true, shareGroupKnowledge: false })
    expect(plan('请允许联系人私聊查阅云端知识库。', true).settings).toMatchObject({ cloudKnowledge: true, shareContactCloudKnowledge: true })
    expect(plan('请允许联系人私聊查阅云端知识库。').settings.shareContactCloudKnowledge).toBe(false)
    expect(plan('让群友查阅全部知识库。').settings.shareGroupKnowledge).toBe(false)
    expect(plan('群里允许我读取本地文件，不要截图或操作电脑。').settings.groupPermissions).toEqual({ ...closed, readFiles: true })
  })

  it('reopens chat without restoring dormant library or device grants on older private profiles', () => {
    const existing = { ...draft, cloudKnowledge: true, groupMentionEnabled: false, shareGroupKnowledge: true, shareContactCloudKnowledge: true }
    const plan = (capabilities: string, groupMentionEnabled = false, primary = true) =>
      proposeAssistant({ role: '答疑助手', capabilities }, { ...existing, groupMentionEnabled }, { ...catalogs, creating: false, primary })
    expect(plan('允许群成员 @ 它。').settings).toMatchObject({
      groupMentionEnabled: true, groupPermissions: closed, shareGroupKnowledge: false, shareContactCloudKnowledge: false
    })
    expect(plan('允许我在群里操作浏览器。').settings.groupPermissions).toEqual({ ...closed, device: true })
    expect(plan('在群里答疑，不使用任何本机能力。', true).settings.groupPermissions).toEqual(closed)
    expect(plan('在群里只回复问题。', true).settings.groupPermissions).toEqual(closed)
    expect(plan('允许群成员 @，禁止联系人私聊。', false, false).settings.groupMentionEnabled).toBe(true)
    const incompatible = plan('允许群成员 @，禁止联系人私聊。')
    expect(incompatible.settings.groupMentionEnabled).toBe(false)
    expect(incompatible.notices.join('')).toContain('同一开关')
  })

  it('distinguishes describing a feature from granting access and keeps unrelated audiences intact', () => {
    const existing = { ...draft, cloudKnowledge: true, groupMentionEnabled: true, shareGroupKnowledge: true, shareContactCloudKnowledge: true }
    const plan = (capabilities: string) => proposeAssistant({ role: '答疑助手', capabilities }, existing,
      { ...catalogs, creating: false, primary: true })
    const guide = proposeAssistant({ role: '培训助理', capabilities: '给群成员整理云端知识库的使用手册。' }, draft, catalogs)
    expect(guide.settings).toMatchObject({ shareGroupKnowledge: false, groupMentionEnabled: false, groupPermissions: closed })
    expect(proposeAssistant({ role: '培训助理', capabilities: '我在群里查阅云端知识库。' }, draft, catalogs).settings.shareGroupKnowledge).toBe(false)
    expect(plan('不允许群成员查阅云端知识库。').settings).toMatchObject({ shareGroupKnowledge: false, shareContactCloudKnowledge: true })
    expect(plan('不要向联系人共享知识库。').settings).toMatchObject({ shareGroupKnowledge: true, shareContactCloudKnowledge: false })
    for (const privateScope of ['只给我一个人用。', '仅限个人使用。', '只和我对话。', '不对外开放。']) {
      expect(plan(privateScope).settings, privateScope).toMatchObject({
        groupMentionEnabled: false, shareGroupKnowledge: false, shareContactCloudKnowledge: false, groupPermissions: closed
      })
    }
    expect(plan('查阅「项目复盘」文件夹，不要查询云端知识库。')).toMatchObject({
      reviewRequired: false, settings: { knowledgeFolderId: catalogs.folders[0]!.id, cloudKnowledge: false }
    })
    expect(plan('请不要更改我的长期记忆设置。').memory.change).toBeUndefined()
    expect(plan('不要保存聊天内容。').memory.change).toBe(false)
  })

  it('turns off an explicitly named skill while keeping unrelated ones, including unsynced local tools', () => {
    const current = { ...draft, skillIds: ['notes', 'builtin:ppt', 'unknown'] }
    const resources = { ...catalogs, creating: false, published: [{ id: 'notes', name: '会议小结' }] }
    const brief = { role: '简报助理', capabilities: '停用会议小结，不要分享 PPT 制作助手的文稿。' }
    const result = proposeAssistant(brief, current, resources)
    expect(result.settings.skillIds).toEqual(['builtin:ppt', 'unknown'])
    expect(result.skills.map(skill => skill.name)).not.toContain('会议小结')
    expect(result.notices[0]).toContain('将取消选用会议小结')
    expect(proposeAssistant({ ...brief, capabilities: '关闭所有技能' }, current, resources).settings.skillIds).toEqual([])
    expect(proposeAssistant(brief, draft, resources).skills).toEqual([])
    expect(proposeAssistant({ ...brief, capabilities: '撰写文案' }, draft, resources).skills)
      .toEqual([{ id: 'notes', name: '会议小结', available: true }])
  })

  it('flags explicit unavailable or ambiguous restrictions and keeps the previously chosen scope', () => {
    const plan = (capabilities: string) => proposeAssistant({ role: '专业助手', capabilities }, draft,
      { ...catalogs, cloudAvailable: false, folders: [...catalogs.folders, { id: 'c'.repeat(32), name: '项目复盘' }] })
    for (const description of ['只查「项目复盘」文件夹。', '只使用云端知识库。', '只能查阅未知文件夹。', '不要使用知识库。']) {
      const result = plan(description)
      expect(result.reviewRequired, description).toBe(true)
      expect(result.settings.knowledgeFolderId).toBeUndefined()
      expect(result.settings.shareGroupKnowledge).toBe(false)
    }
  })

  it('does not substitute similar sources or infer access from a public discussion of private files', () => {
    const brief = { role: '项目助理', capabilities: '只能查询「市场研究归档」文件夹。群成员不要查阅知识库。' }
    const result = proposeAssistant(brief, draft, catalogs, { knowledge: ['市场研究'], skills: [] })
    expect(result.reviewRequired).toBe(true)
    expect(result.settings.knowledgeFolderId).toBeUndefined()
    expect(result.settings.shareGroupKnowledge).toBe(false)
    const request = { ...brief, capabilities: '帮我在群里根据「项目复盘」文件夹回复。请勿截图，不记录我的偏好。' }
    const plan = proposeAssistant(request, draft, catalogs)
    expect(plan.settings.groupPermissions).toEqual(closed)
    expect(plan.settings.shareGroupKnowledge).toBe(false)
    expect(plan.memory.change).toBe(false)
  })

  it('rejects invalid descriptions before invoking a model and copes with unavailable resources', async () => {
    const run = vi.fn(async () => 'No JSON')
    await expect(interpretAssistantBrief({} as AssistantBrief, run, signal)).rejects.toThrow('填写')
    await expect(interpretAssistantBrief({ ...meeting, role: 'x'.repeat(3000) }, run, signal)).rejects.toThrow('精简')
    expect(run).not.toHaveBeenCalled()
    await expect(interpretAssistantBrief(meeting, run, signal)).resolves.toBeUndefined()
    await expect(interpretAssistantBrief(meeting, async () => { throw Error('offline') }, signal)).resolves.toBeUndefined()
    const result = proposeAssistant(meeting, draft, { ...catalogs, memory: undefined, skills: undefined, folders: undefined })
    expect(result.memory.change).toBeUndefined()
    expect(result.notices.join()).toMatch(/技能.*记忆/)
  })
})
