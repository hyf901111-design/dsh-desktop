import { afterEach, expect, it, vi } from 'vitest'
import { fileNameAssignment, fileNameFilter } from '../src/main/quick-command/name-filter'
import { LiteralQuestion } from '../src/main/quick-command/literal-question'
import type { KnowledgeViewResult } from '../src/main/knowledge/view-bridge'

const binding = { mode: 'knowledge', sessionId: 'k', ownerAccountId: 'reader', generation: 'mounted' }
const before = {
  revision: 'v3',
  filter: { query: '', sort: 'size', source: 'upload' },
  section: 'files',
  count: 2,
  folders: [],
  documents: [
    { name: '布景A.pptx', id: 'a' },
    { name: '换装B.pptx', id: 'b' },
  ],
} as unknown as KnowledgeViewResult
function read(nameContains: string) {
  const documents = before.documents.filter((d) => d.name.includes(nameContains))
  return Promise.resolve({ ...before, documents, nameContains, nameQueryExact: true, count: documents.length })
}
const raw = {
  text: '刚才的限制继续保持哦，再加个条件之搜，名字里有不仅俩字的文件哈。',
  local: '刚才的限制继续保持哦，再加个条件知搜名字里有不仅俩字的文件哈。',
  binding,
}
const pick = { text: '用第二个', local: '选第二个', binding }
async function ask() {
  const question = await fileNameFilter(raw, before, read).catch((e) => e)
  expect(question).toBeInstanceOf(LiteralQuestion)
  expect(question.message).toMatch(/1「不仅」.*2「布景」/)
  return question as LiteralQuestion
}
afterEach(() => {
  vi.useRealTimers()
})
it('asks before using a unique nasal near-match and preserves the original speech and filters', async () => {
  const question = await ask()
  const confirmed = question.bind(pick)
  expect(confirmed).toMatchObject({ ...raw, confirmed: { field: 'library.query', term: '布景' } })
  expect(await fileNameFilter(confirmed, before, read)).toEqual({
    filter: { ...before.filter, query: '布景' },
    count: 1,
  })
  await expect(
    fileNameFilter(question.bind({ ...pick, text: '选第一个', local: '用第一种' }), before, read),
  ).rejects.toThrow(/没有匹配/)
})
it('expires before resolving and fails closed on foreground, account, revision or predicate changes', async () => {
  vi.useFakeTimers()
  const question = await ask()
  for (const key of Object.keys(binding)) {
    expect(() => question.bind({ ...pick, binding: { ...binding, [key]: 'moved' } })).toThrow(/失效/)
  }
  expect(() => question.bind({ ...pick, local: '选第一个' })).toThrow()
  expect(() => question.bind({ ...pick, readOnly: true })).toThrow()
  const confirmed = question.bind(pick)
  await expect(fileNameFilter(confirmed, { ...before, revision: 'v4' }, read)).rejects.toThrow()
  await expect(
    fileNameFilter(confirmed, before, async (word) => ({ ...(await read(word)), nameQueryExact: false })),
  ).rejects.toThrow()
  await expect(
    fileNameFilter(confirmed, before, async (word) => ({ ...(await read(word)), revision: 'v5' })),
  ).rejects.toThrow()
  vi.advanceTimersByTime(25000)
  expect(() => question.bind(pick)).toThrow(/失效/)
})
it('does not guess between distinct spellings, cross an existing query, or apply a vetoed request', async () => {
  const conflict = { ...before, documents: [before.documents[0]!, { ...before.documents[1]!, name: '布井.pptx' }] }
  await expect(fileNameFilter(raw, conflict, read)).rejects.toThrow(/没有匹配/)
  await expect(fileNameFilter(raw, { ...before, filter: { ...before.filter, query: '旧' } }, read)).rejects.toThrow()
  await expect(fileNameFilter({ ...raw, readOnly: true }, before, read)).rejects.toThrow()
  await expect(fileNameFilter({ ...raw, local: '只搜名字里有换装两个字的文件' }, before, read)).rejects.toThrow()
  const text = '之搜名字里有布景两个字的文件'
  await expect(fileNameFilter({ text, local: text, binding }, before, read)).rejects.toThrow()
  expect(await fileNameFilter({ text, local: '只搜文件名里有布景两个字的文件', binding }, before, read)).toMatchObject({
    count: 1,
  })
})
it('requires a complete field predicate and never treats a rejected modifier as an instruction', () => {
  expect(fileNameAssignment('搜搜文件名中含“换装”的资料')).toMatchObject({ term: '换装' })
  expect(fileNameAssignment('能不能帮我解释什么是搜文件名中有“素材”')).toBeUndefined()
  for (const text of ['不搜名字里有布景两个字的文件', '只搜名字里有布景三个字的文件', '搜文件名里有“上传文件”的文件'])
    expect(() => fileNameAssignment(text)).toThrow()
})
