import { expect, it } from 'vitest'
import { chatHistory } from '../packages/digital-efund/src/chat-history'
import type { Reply, Task } from '../packages/digital-efund/src/collaboration'
import type { Identity } from '../packages/digital-efund/src/identity'

const twin = (id: string, mine = false): Identity =>
  ({ id, mine, name: id + '的数字分身', owner: id, character: 'athena' })
const self = twin('小雨', true), lin = twin('小林'), he = twin('小禾')
const message = (text: string, created: number, fields: Partial<Task> = {}): Task => ({
  id: 'job-' + created, created, text, mode: 'same', auto: false, writing: false,
  target: '*', parts: [], ...fields,
})
const reply = (agent: Identity, answer: string, answeredAt: number, fields: Partial<Reply> = {}): Reply =>
  ({ id: answer, agent, answer, answeredAt, status: 'answered', brief: '仅供分工使用', ...fields })

it('interleaves messages by time without exposing transport modes, plans or pending prompts', () => {
  const jobs = [
    message('你好', 10, { source: 'direct', target: lin.id, parts: [
      reply(lin, '你好呀', 38, { ownerReply: '我也来了', ownerRepliedAt: 60 }),
    ] }),
    message('@自己 准备一下', 20, { intent: 'delegate', parts: [reply(self, '已准备', 30)] }),
    message('大家好', 35, { source: 'broadcast', intent: 'broadcast', parts: [
      { id: 'pending', agent: he, status: 'waiting', brief: '只给模型的提示' },
    ] }),
    message('下午见', 43, { intent: 'notice', audience: [lin.id, he.id] }),
    message('@小林 @小禾 哪天方便', 50, { intent: 'mention', parts: [
      reply(lin, '周五', 62, { arrival: 7 }), reply(he, '周三', 62, { arrival: 6 }),
    ] }),
  ]
  const snapshot = structuredClone(jobs)
  const result = chatHistory(jobs, self)
  expect(result.self).toBe(self)
  expect(result.lines.map(l => l.text)).toEqual([
    '你好', '@自己 准备一下', '已准备', '大家好', '你好呀', '下午见', '@小林 @小禾 哪天方便', '我也来了', '周三', '周五',
  ])
  expect(result.lines[2]?.sender).toBe(self)
  expect(result.lines[7]).toMatchObject({ sender: lin, owner: true })
  expect(result.lines.every(line => !line.label)).toBe(true)
  expect(JSON.stringify(result)).not.toMatch(/brief|delegate|broadcast|notice|direct|waiting|audience|仅供分工|只给模型/)
  expect(jobs).toEqual(snapshot)
  expect(chatHistory([])).toEqual({ lines: [] })
})

it('keeps discussion, minutes, user edits, late answers and results once, with stable keys', () => {
  const first = reply(lin, '我来整理', 12)
  const job = message('开会讨论时间', 10, {
    mode: 'meeting', round: 'work',
    past: [{
      discussion: [first], minutes: '周五', assignedAt: 16,
      parts: [first, reply(he, '我也可以', 36)], summary: '第一版', reportedAt: 20,
    }],
    interventions: [{ id: 'amendment', revision: 0, at: 23, text: '改到周四', edits: [{ agent: he.id, brief: '协调时间' }] }],
    parts: [reply(he, '已协调', 28)], reportedAt: 32, summary: '最终版', warnings: ['请核对日期'],
  })
  const lines = chatHistory([job, message('收到', 21)]).lines
  expect(lines.map(l => l.text)).toEqual([
    '开会讨论时间', '我来整理', '周五', '第一版', '收到', '改到周四\n@小禾的数字分身 协调时间', '已协调', '最终版', '我也可以',
  ])
  expect(lines.map(l => l.label).filter(Boolean)).toEqual(['会议纪要','协作成果','协作成果'])
  expect(lines[7]?.note).toBe('请核对日期')
  expect(new Set(lines.map(l => l.key)).size).toBe(lines.length)
  expect(chatHistory([message(job.text, job.created, { parts: [first] })]).lines[1]?.key).toBe(lines[1]?.key)
})

it('drops recalled messages and renders only the current answer after a retry', () => {
  const problem = { id: 'part', agent: lin, status: 'failed', error: '暂时无法送达', brief: '' }
  const job = message('试一下', 12, { parts: [problem] })
  expect(chatHistory([job]).lines.map(l => l.text)).toEqual(['试一下','暂时无法送达'])
  job.parts[0] = reply(lin, '收到了', 27, { id: 'part' })
  expect(chatHistory([job]).lines.map(l => l.text)).toEqual(['试一下','收到了'])
  job.parts[0] = { ...problem, status: 'recalled' }
  expect(chatHistory([job]).lines.map(l => l.text)).toEqual(['试一下'])
})
