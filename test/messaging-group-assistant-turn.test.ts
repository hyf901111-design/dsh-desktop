import { describe, expect, it } from 'vitest'
import {
  assignedGroupTask, explicitlyMentionsGroupAssistant, groupActionIsPrivate, groupActionRequest, groupAssistantInstructions,
  groupAssistantReply, groupDirectoryRequest, groupFileShareInput, groupParticipants, normalizeGroupMentions, requestedGroupCollaboration
} from '../src/main/messaging/group-assistant-turn'
import type { MessagingDirectory, MessagingRoom } from '../src/shared/messaging'

const directory: MessagingDirectory = {
  self: { id: 'owner', name: '群主' }, organization: { id: 'org', name: '验收组织' },
  contacts: [{ id: 'partner', name: '同事' }], rooms: []
}
const room: MessagingRoom = {
  id: 'room', name: '验收群', memberIds: ['owner', 'partner'], assistants: [
    { id: 'one', ownerId: 'owner', profileId: 'athena:personal', name: '群主的Apollo', character: 'apollo' },
    { id: 'two', ownerId: 'owner', profileId: 'athena:personal', name: '群主的Artemis', character: 'artemis' },
    { id: 'three', ownerId: 'partner', profileId: 'athena:personal', name: '同事的Artemis', character: 'artemis' }
  ]
}
const participants = groupParticipants(room, directory)
it('routes explicit report revisions with a separate editable format clause to work mode', () => {
  const task = '@群主的Apollo 请修改研报内容，只保留给定数字。正文限300字，单页可编辑 DOCX。'
  expect(groupActionRequest(task, participants)?.tools).toEqual(['athena_work'])
  expect(groupActionRequest(task.replace('单页可编辑', '不要生成'), participants)?.tools ?? []).not.toContain('athena_work')
})

const lead = participants.find(participant => participant.id === 'one')!
const eligible = new Set(['two', 'three'])

describe('group assistant assignments', () => {
  it('accepts authored mentions and excludes examples and quoted messages', () => {
    const ownsMention = (text: string) => explicitlyMentionsGroupAssistant(text, participants, lead.id)
    expect(ownsMention('请 @群主的Apollo 参考我的偏好。')).toBe(true)
    expect(ownsMention('@群主的Artemis 和 @群主的Apollo 一起看一下。')).toBe(true)
    expect(ownsMention('引用示例：`@群主的Apollo`')).toBe(false)
    expect(ownsMention('> @群主的Apollo\n请参考上面。')).toBe(false)
    expect(ownsMention('先看这个例子\n```text\n@群主的Apollo\n```')).toBe(false)
  })

  it('leaves mentions inside quoted or code examples out of the outgoing recipients', () => {
    const example = '> 之前的问题：＠Apollo 怎么做？\n输入示例：`＠Apollo`。\n```text\n＠Apollo\n```'
    expect(normalizeGroupMentions(example, participants)).toEqual({ text: example, mentions: [] })
    expect(normalizeGroupMentions(example + '\n@同事的Artemis 请核实。', participants))
      .toEqual({ text: example + '\n@同事的Artemis 请核实。', mentions: ['three'] })
  })

  it('isolates each explicitly addressed task in a multi-assistant message', () => {
    const assignments = groupAssistantInstructions(
      '@群主的Apollo 核对数字；请 @同事的Artemis 复核来源\n请保留原文链接。', participants)
    expect([...assignments]).toEqual([['one', '核对数字'], ['three', '复核来源\n请保留原文链接。']])
  })

  it('shares one instruction across adjoining or conjoined mentions', () => {
    for (const text of ['@群主的Apollo，@同事的Artemis 一起核对数字。', '@群主的Apollo 和 @同事的Artemis 一起核对数字。']) {
      expect([...groupAssistantInstructions(text, participants)]).toEqual([
        ['one', '一起核对数字。'], ['three', '一起核对数字。']
      ])
    }
  })

  it('dispatches requested file deliverables to Work while preserving explicit local operations', () => {
    const request = (task: string) => groupActionRequest('@群主的Apollo ' + task, participants)
    expect(request('帮我做个 PPT，汇报一下主题')).toMatchObject({
      assistantId: lead.id, tools: ['athena_work']
    })
    const local = request('根据本机文件做个 PPT')!
    expect(local.tools).toEqual(['athena_work'])
    expect(request('把讨论内容整理成 CSV 文件')?.tools).toEqual(['athena_work'])
    expect(request('根据上文做三页可编辑的演示文稿')?.tools).toEqual(['athena_work'])
    expect(request('Write a DOCX with the project decisions')?.tools).toEqual(['athena_work'])
    expect(request('把任务清单打包成 ZIP 附件')?.tools).toEqual(['athena_work'])
    expect(request('生成一段夏日海浪的视频')?.tools).toEqual(['athena_work'])
    expect(request('生成视频要多久？')).toBeUndefined()
    expect(request('请总结这份 Word 的内容')).toBeUndefined()
    expect(request('不要生成文件，只回答问题')).toBeUndefined()
    expect(request('我电脑上有什么文件？')?.tools).toEqual(['athena_local_files'])
    expect(request('用工作模式完成这项任务')?.tools).toEqual(['athena_work'])
    expect(request('帮我在本机运行统计脚本')?.tools).toEqual(['athena_work'])
    expect(request('请打开 EWork 的表格应用')?.tools).toEqual(['athena_client'])
    expect(request('别做 PPT')).toBeUndefined()
  })

  it('uses a dedicated group tool only for an explicitly requested original file', () => {
    const request = (task: string) => groupActionRequest('@群主的Apollo ' + task, participants)
    expect(request('查找本机「~/Desktop/总结.txt」，作为附件发送到本群')?.tools).toEqual(['athena_share_local_file'])
    expect(request('把「总结.txt」发到本群')?.tools).toEqual(['athena_share_local_file'])
    expect(request('查找本机「~/Desktop/总结.txt」，不要发到群里')?.tools).toEqual(['athena_local_files'])
    expect(request('把「~/Desktop/总结.txt」发给我')?.tools).toEqual(['athena_local_files'])
    expect(request('这份本机文件「~/Desktop/总结.txt」不发群里，只给我')?.tools).toEqual(['athena_local_files'])
    expect(request('确认一下「~/Desktop/总结.txt」有没有被发送到本群')?.tools).toEqual(['athena_local_files'])
    expect(request('帮我做一份 PPT，把生成的文件直接发送到本群')?.tools)
      .toEqual(['athena_work'])
  })

  it('routes a request to find and send an existing public poster to the group', () => {
    const request = (task: string) => groupActionRequest('@群主的Apollo ' + task, participants)
    const tools = ['athena_group_public_file', 'web_search', 'web_fetch']
    expect(request('帮我找一张奥德赛的电影海报发群里')?.tools).toEqual(tools)
    expect(request('下载 https://example.com/海报.jpg 发给大家')?.tools).toEqual(tools)
    expect(request('把「https://example.com/海报.jpg」作为附件发群里')?.tools).toEqual(tools)
    expect(request('请别下载 https://example.com/海报.jpg，只发网址到群里')?.tools ?? []).not.toContain('athena_group_public_file')
    expect(request('找一份这部电影的公开新闻稿 PDF，作为附件发到本群')?.tools).toEqual(tools)
    expect(request('帮我找一张雪山日出的照片')?.tools).toEqual(tools)
    expect(request('找一下奥德赛海报，只发链接到群里')?.tools).toEqual(['web_search', 'web_fetch'])
    expect(request('找一张奥德赛的电影海报，不要发群里')?.tools).not.toContain('athena_group_public_file')
    expect(request('找一张奥德赛的电影海报，但先别把图片发群里')?.tools).toEqual(['web_search', 'web_fetch'])
    expect(request('找一张奥德赛的海报发群里，先让我预览')?.tools).toEqual(['web_search', 'web_fetch'])
    expect(request('帮我找一张奥德赛的电影海报看一下')?.tools).toEqual(['web_search', 'web_fetch'])
    expect(request('从我电脑桌面找一张海报发群里')?.tools).not.toContain('athena_group_public_file')
    expect(request('生成一张奥德赛的海报发群里')?.tools ?? []).not.toContain('athena_group_public_file')
  })

  it('retains a standalone file path supplied before a direct mention', () => {
    const path = '/Users/example/Desktop/EWork\\ 介绍\\ 4-5p.pptx'
    expect(groupActionRequest(`${path}\n\n@群主的Apollo 发群里`, participants)).toEqual({
      assistantId: lead.id, task: `${path}\n\n发群里`, tools: ['athena_share_local_file']
    })
    expect(groupActionRequest(`${path}\n\n> @群主的Apollo 发群里`, participants)).toBeUndefined()
    expect(groupActionRequest('发群里', participants, lead.id)).toBeUndefined()
    expect(groupFileShareInput(path + '\n\n发群里')).toEqual({ path: '/Users/example/Desktop/EWork 介绍 4-5p.pptx' })
  })

  it('routes group file-list wording to a private directory listing', () => {
    for (const task of [
      '看下我电脑桌面有什么文件，发一下文件列表到群里',
      '我桌面的文件列表发出来给大家品一下',
      '看下我电脑桌面有多少文件夹，把名字列出来'
    ]) {
      const request = groupActionRequest('@群主的Apollo ' + task, participants)
      expect(request?.tools).toEqual(['athena_local_files'])
      expect(groupActionIsPrivate(request!.tools)).toBe(true)
      expect(groupDirectoryRequest(request!.task)).toEqual({ kind: 'list', path: '~/Desktop' })
    }
    const reply = groupActionRequest('现在可以看下我本地的文件吗', participants, lead.id)
    expect(reply?.tools).toEqual(['athena_local_files'])
    expect(groupDirectoryRequest(reply!.task)).toBeUndefined()
    expect(groupDirectoryRequest('读取桌面上的「验收.txt」')).toBeUndefined()
    expect(groupDirectoryRequest('不要列出桌面文件')).toBeUndefined()
  })

  it('requires a specific file for outbound attachment requests', () => {
    const request = (task: string) => groupActionRequest('@群主的Apollo ' + task, participants)
    expect(request('把桌面那份 EWork 介绍 4-5p 的 ppt 发到群里')?.tools).toEqual(['athena_share_local_file'])
    expect(groupFileShareInput('把桌面那份 EWork 介绍 4-5p 的 ppt 发到群里')).toEqual({ filename: 'EWork 介绍 4-5p' })
    expect(request('把桌面上的所有文件发到群里')?.tools).toEqual(['athena_local_files'])
    expect(request('把结果发到群里')).toBeUndefined()
  })

  it('routes a directly addressed request for the owner’s screenshot to private selection', () => {
    const own = groupActionRequest('@群主的Apollo 给我的桌面截张图发群里', participants)
    expect(own?.tools).toEqual(['athena_group_screenshot'])
    expect(groupActionIsPrivate(own!.tools)).toBe(true)
    expect(groupActionRequest('@群主的Apollo 帮我把桌面截图发群里', participants)?.tools).toEqual(['athena_group_screenshot'])
    expect(groupActionRequest('@群主的Apollo 给我的桌面截个图', participants)?.tools).toEqual(['athena_group_screenshot'])
    expect(groupActionRequest('@群主的Apollo 别给我的桌面截个图', participants)).toBeUndefined()
    expect(groupActionRequest('@群主的Apollo 给你爸爸的桌面截图发群里', participants)).toBeUndefined()
    expect(groupActionRequest('@群主的Apollo 给我的同事的桌面截图发群里', participants)).toBeUndefined()
    expect(groupActionRequest('@群主的Apollo 不要给我的桌面截一张图', participants)).toBeUndefined()
  })

  it('matches a full name or a unique short name and leaves ambiguous mentions and email addresses alone', () => {
    expect(normalizeGroupMentions('@Artemis 请核对；邮箱是 user@Apollo；＠Apollo 请复核', participants)).toEqual({
      text: '@Artemis 请核对；邮箱是 user@Apollo；@群主的Apollo 请复核', mentions: ['one']
    })
    expect(normalizeGroupMentions('@同事的Artemis 请提供依据', participants).mentions).toEqual(['three'])
  })

  it('assigns remaining participants different work when the lead only reports missing information', () => {
    for (const instruction of ['你让大家分工讨论下', '帮我把这件事分给其他几个智能体一起复核', '请大家在群里分工讨论',
      '和其他 agent 一起做个汇报材料，总结下群里的讨论', '拉上群里其他智能体各自核查数据', 'Collaborate with other assistants on the review']) {
      const request = requestedGroupCollaboration(`@群主的Apollo ${instruction}`, lead, participants)
      const result = groupAssistantReply(JSON.stringify({ status: 'needs_input', reply: '缺原始文件，先讨论可以推进的部分。' }), participants, eligible, request)
      expect(result.mentions).toEqual(expect.arrayContaining(['two', 'three']))
      expect(assignedGroupTask(result.text, '群主的Artemis')).not.toBe(assignedGroupTask(result.text, '同事的Artemis'))
    }
  })

  it('keeps status-only answers and requests for advice from starting another group discussion', () => {
    for (const instruction of ['@群主的Apollo 不要让大家分工讨论', '@群主的Apollo 分工方案应该怎么写', '@群主的Apollo 怎么和其他 agent 一起做汇报？']) {
      expect(requestedGroupCollaboration(instruction, lead, participants)).toBeUndefined()
    }
    const reply = JSON.stringify({ status: 'resolved', reply: '感谢 @群主的Artemis 提供数据。' })
    expect(groupAssistantReply(reply, participants, eligible).mentions).toEqual([])
  })

  it('recovers real multi-sentence tasks from repeated leading mentions in a resolved reply', () => {
    const seats = [{ id: 'a', key: 'A1', name: '同事的Athena', alias: 'Athena' },
      { id: 'z', key: 'A2', name: '同事的Zeus爹', alias: 'Zeus爹' }]
    const text = '@同事的Zeus爹 @同事的Athena 现在把各自的工作补齐。\n' +
      '@同事的Zeus爹 之前提到需要授权。现在请列出所需授权和校验清单。\n' +
      '＠Athena 还有哪些缺项？赶紧把海报和演示稿的待办补完整。'
    for (const output of [text, JSON.stringify({ status: 'resolved', reply: text, handoffs: [] })]) {
      const result = groupAssistantReply(output, seats, new Set(['a', 'z']))
      expect(result.mentions).toEqual(['a', 'z'])
      expect(result.groupAssignments).toEqual([
        { assistantId: 'a', task: '还有哪些缺项？赶紧把海报和演示稿的待办补完整。' },
        { assistantId: 'z', task: '之前提到需要授权。现在请列出所需授权和校验清单。' }
      ])
      expect(result.text).toBe(text.replace('＠Athena', '@同事的Athena'))
      const limited = groupAssistantReply(output, seats, new Set(['a']))
      expect(limited.mentions).toEqual(['a'])
      expect(limited.text).toContain('同事的Zeus爹 未派单')
    }
  })

  it('does not send references, quoted examples, ambiguous names or status updates as assignments', () => {
    for (const text of ['@Artemis 请核对', '@群主的Artemis 已收到，请稍等。', '感谢 @群主的Artemis 核对资料。',
      '> @同事的Artemis 请核对', '\x60\x60\x60\n@同事的Artemis 请核对\n\x60\x60\x60', '邮箱 user@Apollo 需要你确认。',
      '示例：“@同事的Artemis 请检查”。', '@同事的Artemis 不用继续核对。', '@群主的Artemis 提供了资料。']) {
      expect(groupAssistantReply(text, participants, eligible).mentions).toEqual([])
    }
  })

  it('hands a specifically named task to that participant when the model uses prose', () => {
    const request = requestedGroupCollaboration('@群主的Apollo 你让同事的Artemis 检查资料中的数字', lead, participants)
    const result = groupAssistantReply('数字有待核实。', participants, eligible, request)
    expect(result.mentions).toEqual(['three'])
    expect(assignedGroupTask(result.text, '同事的Artemis')).toBe('检查资料中的数字')
  })

  it('preserves distinct assignments for participants who have the same display name', () => {
    const duplicateNames = participants.map(item => eligible.has(item.id) ? { ...item, name: '群里的Artemis' } : item)
    const [first, second] = duplicateNames.filter(item => eligible.has(item.id))
    const result = groupAssistantReply(JSON.stringify({ status: 'handoff', reply: '先分别核对两项。',
      handoffs: [{ to: first!.key, task: '检查数字。' }, { to: second!.key, task: '核对来源。' }]
    }), duplicateNames, eligible)
    expect(result.groupAssignments).toEqual([
      { assistantId: first!.id, task: '检查数字。' }, { assistantId: second!.id, task: '核对来源。' }
    ])
  })
})
