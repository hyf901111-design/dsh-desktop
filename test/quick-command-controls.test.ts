import { it, expect, vi } from 'vitest'
import { interfaceFields, type InterfaceSnapshot } from '../src/shared/command-interface'
import { listBatch, libraryBatch } from '../src/main/quick-command/interface-batch'
import { ClientInterface } from '../src/main/quick-command/client-interface'

const tasks: InterfaceSnapshot = {
  surface: 'scheduled',
  token: 'seed',
  facts: {},
  fields: {
    status: Object.keys(interfaceFields.status),
    type: Object.keys(interfaceFields.type),
    search: [],
  },
  selected: { status: 'all', type: 'all' },
}
const sentence = '把类型调成全局任务，然后状态设为已暂停，接着搜索月结'

it('binds combinations and different spoken orders to the actual available radio values', () => {
  for (const [status, s] of Object.entries(interfaceFields.status)) {
    for (const [type, t] of Object.entries(interfaceFields.type)) {
      const a = { field: 'status', value: status },
        b = { field: 'type', value: type }
      const first = '任务状态设为' + s,
        second = '任务类型改成' + t
      const search = { field: 'search', value: '月结' }
      for (const [text, cells] of [
        [first + '，接着' + second + '，然后检索月结', [a, b, search]],
        [second + '，同时' + first, [b, a]],
        ['先搜一下月结两个字，再把' + second + '，然后' + first, [search, b, a]],
      ] as const) {
        expect(listBatch(text, text, tasks), text).toEqual(cells)
      }
    }
  }
})
it('requires both readings, unique labels and complete controls before any change', () => {
  for (const view of [
    { ...tasks, busy: true },
    { ...tasks, fields: { ...tasks.fields, type: ['component'] } },
    { ...tasks, fields: { ...tasks.fields, search: undefined } },
  ]) {
    expect(() => listBatch(sentence, sentence, view)).toThrow()
  }
  for (const disagree of [
    sentence.replace('月结', '月饼'),
    sentence.replace('全局', '组件'),
    sentence.replace('已暂停', '已完成'),
    sentence.replace('设为', '别设为'),
    sentence + '但先别动',
    sentence + '然后转账',
    sentence + '同时输入密码',
    sentence.replace('月结', '月结三个字'),
    '把类型调成全局任务',
    '有人说' + sentence,
  ]) {
    expect(() => listBatch(sentence, disagree, tasks)).toThrow()
  }
  expect(listBatch('类型设为组建同时状态保持全部', '类型设为组件同时状态保持全部', tasks)?.[0]).toEqual({
    field: 'type',
    value: 'component',
  })
  expect(() => listBatch('类型设为组建同时状态保持全部', undefined, tasks)).toThrow()
})

it('applies compound library constraints together and preserves the directory and other fields', () => {
  const base = { folderId: 'keep', query: '上半年', savedOnly: true }
  const change = '只显示会话生成的文件，然后按更新时间升序排序'
  expect(libraryBatch(change, change, base)).toEqual({
    ...base,
    sources: ['generated'],
    sort: 'updatedAt',
    ascending: true,
  })
  const second = '继续限定为自己上传的文件，然后按文件大小把最小的放最后'
  expect(libraryBatch(second, second, base)).toEqual({ ...base, sources: ['upload'], sort: 'size', ascending: false })
  expect(() => libraryBatch(second, second.replace('小', '大'), base)).toThrow()
})

it('stops when a change silently resets an earlier field and never applies the search', async () => {
  const probe = vi.fn(async ({ change }) => {
    const next = change?.field === 'type' ? { type: 'global', status: 'all' } : { type: 'all', status: 'paused' }
    return change ? { ...tasks, selected: next, token: 't' + change.field } : tasks
  })
  const client = new ClientInterface(probe, vi.fn(), () => true)
  await expect(client.run({ text: sentence, local: sentence }, new AbortController().signal, vi.fn())).rejects.toThrow(
    /只完成部分/,
  )
  expect(probe.mock.calls.flatMap(([req]) => (req.change ? [req.change.field] : []))).toEqual(['type', 'status'])
})
