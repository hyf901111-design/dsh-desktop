import { expect, it } from 'vitest'
import { isOfficeMeetingTurn } from '../services/messaging/contact-assistants.js'
import { nativeSkills, selectCloudSkill } from '../services/messaging/cloud-skills.js'
import { groupKnowledgeQuestion, groupKnowledgeQuestions, hostedGroupRequests } from '../services/messaging/group-knowledge.js'

it('isolates office assignments without dropping ordinary contact or group chat context', () => {
  const task = { contactChat: true, question: '【会议讨论】请勿提供个人信息。\n\n全组任务（背景）\n安排例会\n\n你的唯一分工\n核实总时长' }
  expect(isOfficeMeetingTurn(task)).toBe(true)
  expect(isOfficeMeetingTurn({ ...task, question: task.question.replace('会议讨论', '会后分工') })).toBe(true)
  expect(isOfficeMeetingTurn({ ...task, contactChat: false })).toBe(false)
  expect(isOfficeMeetingTurn({ ...task, question: '【会议讨论】请接着刚才的安排说。' })).toBe(false)
  expect(isOfficeMeetingTurn({ ...task, question: '关于这段说明：' + task.question })).toBe(false)
})

it('distinguishes advice about slides from an actual file request', () => {
  const profile = { skillIds: nativeSkills }
  expect(selectCloudSkill(profile, '给我推荐几个 PPT 配色')).toBeUndefined()
  expect(selectCloudSkill(profile, '请给我解释这份研报的结论')).toBeUndefined()
  expect(selectCloudSkill(profile, '帮我制作一份长春伴手礼推荐 PPT')).toBeDefined()
})

it.each([
  '@Apollo 帮我把这份会议纪要整理成 Excel 吗？',
  '@Apollo 请用知识库资料把这段写成 Word 文档，可以吗？',
  '@Apollo 用工作模式整理知识库里的纪要？',
  '@Apollo 请把原文转成 CSV 可下载附件？',
  '@Apollo 帮我根据这个脚本渲染一条宣传短片吗？',
  '@Apollo 能帮我找一张 NASA 木星照片作为附件发到群里吗？',
  '@Apollo 可以找张海报发到群里吗？',
  '@Apollo 能把本群里已有的附件转发给我吗？',
  '@Apollo 能统计一下本机项目文件吗？',
  '@Apollo 能把桌面截图发到群里吗？',
  '@Apollo 能把知识库里的文件发到群里吗？',
  '@Apollo Can you find a public photo online and attach it here?',
  '@Apollo Do not use the knowledge base. Can you summarize this?',
  '> @Apollo 帮我查知识库中的验收流程？\n仅转述旧消息。',
  '`@Apollo 查一下知识库？`'
])('keeps work requests, quoted instructions and explicit opt-outs out of hosted retrieval: %s', text => {
  expect(groupKnowledgeQuestion(text)).toBe('')
})

it.each([
  ['@Apollo 知识库里「松塔」项目的验收口令是什么？', '知识库里「松塔」项目的验收口令是什么？'],
  ['@Apollo 松塔项目的验收口令是多少？', '松塔项目的验收口令是多少？'],
  ['@Apollo 请查知识库中的 `QA-CODE-17`。', '请查知识库中的 QA-CODE-17。'],
  ['@Apollo 知识库里的官网是哪个？', '知识库里的官网是哪个？'],
  ['@Apollo 本机知识库里的文件提交规定是什么？', '本机知识库里的文件提交规定是什么？'],
  ['@Apollo 知识库里文件上传的规则是什么？', '知识库里文件上传的规则是什么？'],
  ['> 别查知识库\n@Apollo 请查知识库里的验收流程。', '请查知识库里的验收流程。']
])('preserves live knowledge questions: %s', (text, expected) => {
  expect(groupKnowledgeQuestion(text)).toBe(expected)
})

it('assigns separate questions and keeps another assistant’s Work request on the desktop', () => {
  const participants = [
    { id: 'assistant-apollo', alias: 'Apollo', name: '报告负责人的Apollo', key: 'A1' },
    { id: 'assistant-athena', alias: 'Athena', name: '另一位成员的Athena', key: 'A2' }
  ]
  const ids = participants.map(participant => participant.id)
  expect(groupKnowledgeQuestions('@Apollo 查知识库里的口令？@Athena 帮我整理成 Excel 吗？', ids, participants))
    .toEqual({ 'assistant-apollo': '查知识库里的口令？' })
  expect(groupKnowledgeQuestions('@Apollo 查一下松塔的口令？@Athena 青杉流程怎么规定？', ids, participants))
    .toEqual({ 'assistant-apollo': '查一下松塔的口令？', 'assistant-athena': '青杉流程怎么规定？' })
  expect(groupKnowledgeQuestions('@Apollo 和 @Athena 你们各自的验收口令是多少？', ids, participants))
    .toEqual(Object.fromEntries(ids.map(id => [id, '你们各自的验收口令是多少？'])))
})

it('keeps a stale structured target after renaming back without adding recipients or guessing between siblings', () => {
  const roster = [
    { id: 'main', ownerName: '甲', alias: 'Achilles', name: '甲的Achilles', originalName: '甲的Achilles', key: 'A1' },
    { id: 'child', ownerName: '甲', alias: 'Apollo', name: '甲的Apollo', originalName: '甲的Apollo', key: 'A2' },
    { id: 'peer', ownerName: '乙', alias: 'Helen', name: '乙的Helen', key: 'A3' }
  ]
  const text = '@甲的Paris 请整理要点。\n@乙的Helen 请核对进度。'
  const dispatch = mentions => hostedGroupRequests({ text, mentions }, roster, false)
  expect(dispatch(['main', 'peer'])).toEqual({
    main: { text: '请整理要点。', kind: 'request' }, peer: { text: '请核对进度。', kind: 'request' }
  })
  expect(Object.keys(dispatch(['peer']))).toEqual(['peer'])
  expect(Object.keys(dispatch(['main', 'child', 'peer']))).toEqual(['peer'])
})
