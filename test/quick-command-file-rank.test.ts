import { expect, it } from 'vitest'
import { knowledgeRank, type KnowledgeDocument, type KnowledgeRank } from '../src/shared/knowledge-library'
import { fileQuestion, fileRead } from '../src/main/quick-command/interface-file-fields'

const session = { mode: 'knowledge', generation: 'a', sessionId: 'lab', ownerAccountId: 'one' }
const rows: KnowledgeDocument[] = Array.from({ length: 70 }, (_, i) => ({
  name: '节点' + (i + 1) + '.pdf',
  source: 'upload',
  saved: false,
  starred: false,
  size: i === 67 ? 1 : 1024 * (i + 1),
  id: 'f' + i,
  updatedAt: 1735689600000 + i * 86400000,
  sessionTitle: '不可带出其他元数据',
}))
const state = (rank?: KnowledgeRank, list = rows) => ({
  section: 'files' as const,
  filter: {},
  revision: 'r0',
  documents: list.slice(0, 40),
  count: list.length,
  folders: [],
  ...(rank ? { ranked: knowledgeRank(list, rank) } : {}),
})

it.each([
  ['这页文件里面，体积最小的那个文档是什么名字？', 'smallest', 68],
  ['哪份文件最占空间？', 'largest', 70],
  ['最前面那份的完整名称和大小报给我', 'first', 1],
  ['最后那一项叫啥？', 'last', 70],
  ['列表里哪份最近更新？', 'newest', 70],
  ['最早更新的文件叫什么名字？', 'oldest', 1],
] as const)('reads %s against the complete committed ordering', (text, rank, pos) => {
  const view = state(rank)
  expect(fileQuestion(text)?.rank).toEqual(rank)
  expect(fileRead(view, session, text, text, undefined)?.reply).toContain('第 ' + pos + ' 项为节点' + pos + '.pdf')
  expect(view.ranked?.document).not.toHaveProperty('sessionTitle')
  expect(view.documents).toHaveLength(40)
})

it('keeps a reference to the same document past the preview and rechecks its owner, ID and order', () => {
  const view = state('smallest')
  const next = fileRead(view, session, '大小最小的是哪份', undefined, undefined, 1000)?.next
  expect(next?.index).toBe(67)
  expect(fileRead(view, session, '那它的格式是啥', undefined, next, 2400)?.reply).toContain('PDF')
  for (const other of [
    state(),
    { ...view, revision: 'r1' },
    state(
      'smallest',
      rows.map((x, i) => (i === 67 ? { ...x, id: 'x' } : x)),
    ),
  ]) {
    expect(() => fileRead(other, session, '它有多大', undefined, next, 2400)).toThrow()
  }
  expect(() => fileRead(view, { ...session, ownerAccountId: 'changed' }, '它有多大', undefined, next, 2400)).toThrow()
})

it('reports ties, ignores ordering commands and refuses to infer global facts from partial rows', () => {
  const list = rows.map((row, i) => (i === 64 ? { ...row, size: 1 } : row))
  const text = '最小的是哪一份'
  expect(fileRead(state('smallest', list), session, text, undefined, undefined)?.reply).toMatch(/2 份并列.*第 65 项/)
  expect(list[64]?.name).toBe('节点65.pdf')
  expect(fileQuestion('把最大的一份按大小排在最前面，再报个名字')).toBeUndefined()
  for (const view of [
    state(),
    state('largest'),
    state('smallest', []),
    state('smallest', [...rows, { ...rows[0]!, size: NaN }]),
  ]) {
    expect(() => fileRead(view, session, text, undefined, undefined)).toThrow()
  }
  for (const alt of ['最大的是哪份', '前面三份名称是什么', '给我打开最小的文件']) {
    expect(() => fileRead(state('smallest'), session, text, alt, undefined)).toThrow()
  }
})

it('only compares opposite file positions on one unmodified complete result and leaves no singular reference', () => {
  const text = '眼前的文件还有几份，最大的和最小的叫什么名字？'
  const primary = state('largest')
  const paired = state('smallest')
  const answer = (other: typeof paired, local = text) =>
    fileRead({ ...primary, paired: other }, session, text, local, undefined)
  expect(answer(paired)?.reply).toMatch(/共 70 份.*最大.*第 70 项.*节点70.pdf.*最小.*第 68 项.*节点68.pdf/)
  expect(answer(paired)?.next).toBeUndefined()
  expect(
    fileRead(
      { ...state('oldest'), paired: state('newest') },
      session,
      '最早更新和最近更新的分别叫什么？',
      undefined,
      undefined,
    )?.reply,
  ).toMatch(/最早.*节点1.pdf.*最近.*节点70.pdf/)
  for (const bad of [
    { ...paired, count: 71 },
    { ...paired, revision: 'r2' },
    { ...paired, filter: { query: '已改变' } },
    state('largest'),
    { ...paired, documents: paired.documents.slice().reverse() },
  ]) {
    expect(() => answer(bad)).toThrow()
  }
  for (const words of ['最大的或者最小的是哪一份？', '最小的叫什么？', '最小的和最新的是哪两份？']) {
    expect(() => answer(paired, words)).toThrow()
  }
  const empty = { ...state('largest', []), paired: state('smallest', []) }
  expect(fileRead(empty, session, text, text, undefined)?.reply).toMatch(/0 份/)
  expect(() => fileRead(primary, session, text, text, undefined)).toThrow()
})
