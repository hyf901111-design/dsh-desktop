import { libraryBatch } from '../src/main/quick-command/interface-batch'
import { fileFilterStatus } from '../src/main/quick-command/interface-speech'
import { expect, it } from 'vitest'
import {
  knowledgeTotals,
  matchesKnowledgeSubset,
  validKnowledgeSubset,
  type KnowledgeDocument,
} from '../src/shared/knowledge-library'
import { fileProjection, projectionReply } from '../src/main/quick-command/interface-projection'

import { formFilter, unsupportedFileSource, viewForm } from '../src/main/quick-command/interface-form'
import { interfaceVeto } from '../src/main/quick-command/interface-intent'

const KB = 1024
const MB = 1024 * KB
const rows: KnowledgeDocument[] = Array.from({ length: 128 }, (_, i) => ({
  id: 'r' + i,
  name: (i % 3 === 0 ? '舟' : '海') + i + (i % 2 === 0 ? '.pptx' : '.pdf'),
  size: (i * MB) / 2,
  source: i % 4 === 0 ? 'upload' : 'generated',
  saved: i > 60,
  starred: false,
  updatedAt: i,
}))

function read(raw: string) {
  const plan = fileProjection(raw)!
  const { subset, nameContains } = plan
  const matches = rows.filter(
    (r) => (!nameContains || r.name.includes(nameContains)) && matchesKnowledgeSubset(r, subset),
  )
  const state = {
    revision: 'same',
    section: 'files' as const,
    filter: { query: '', sort: 'name' as const },
    folders: [],
    subset,
    nameContains,
    documents: matches.slice(0, 40),
    count: matches.length,
    totals: knowledgeTotals(matches),
  }
  return { plan, state, reply: projectionReply(plan, state) }
}
it.each([
  ['有多少演示文件大于等于二兆，且小于5MB？', { format: 'ppt', minBytes: 2 * MB, maxBytes: 5 * MB - 1 }],
  ['有没有比2MB小的文档', { maxBytes: 2 * MB - 1 }],
  ['文件里面，小于0.1KB的有几份？', { maxBytes: 102 }],
  ['现在已收藏的图片，大小至少1.25MiB的有哪些？', { saved: true, format: 'image', minBytes: (MB * 5) / 4 }],
  ['我想知道文件名含“海”的会话生成的PDF有多少个', { format: 'pdf', source: 'generated' }],
  ['标题带海的表格，文件大小在内的有多少个', null],
] as const)('consumes all constraints in %s', (raw, subset) => {
  if (!subset) expect(() => fileProjection(raw)).toThrow()
  else expect(fileProjection(raw)?.subset).toEqual(subset)
})
it('intersects a committed list including matches beyond the preview, and reports the scope', () => {
  const { state, reply } = read('先帮我列出前两份手动上传的、名称带舟的演示文件，大小大于24MB')
  expect(state.documents.map((r) => r.id)).toEqual(['r60', 'r72', 'r84', 'r96', 'r108', 'r120'])
  expect(reply).toContain('6 份')
  expect(reply).toContain('舟60.pptx、舟72.pptx')
  expect(reply).toContain('大于 24 MB')
  expect(read('会话生成的名称含海的PDF总大小是多少？').reply).toContain('合计')
  const names = read('文件名含海的PDF有几份？')
  expect(names.state.count).toBe(43)
  expect(names.state.documents).toHaveLength(40)
  expect(names.reply).toContain('43 份')
  expect(read('比1GB大的文件有哪些？').reply).toContain('0 份')
})
it.each([
  '有没有超过8MB或者小于2MB的资料',
  '未发布的、大于3G的文件有几份',
  '大于4MB且小于4MB的文件有几份',
  '不含3MB的资料有多少',
  '比2KB大的视频或图片有多少',
  '大于2MB的文件，给我筛出来',
  '多少文件小于0B',
  '几份文件超过三百个TB',
  '把1MB大小的图片删掉',
  '有多少小于1MB的表格不含运费',
  'PDF文件名带羊或马的有多少',
])('never reports a broader count on an unconsumed restriction %s', (raw) => {
  expect(() => fileProjection(raw)).toThrow()
})
it('does not widen or invent a projection for standard view operations', () => {
  for (const raw of ['有几份PPT', '文件名含海的有几份', '只看PDF', '把排序从小到大排一下'])
    expect(fileProjection(raw)).toBeUndefined()
})
it('rejects an unacknowledged range or a mismatched preview', () => {
  const { state, plan } = read('大于28MB的文件一共多少个')
  expect(() => projectionReply(plan, { ...state, subset: undefined })).toThrow()
  expect(() => projectionReply(plan, { ...state, documents: rows.slice(0, 40) })).toThrow()
  expect(() => projectionReply(plan, { ...state, totals: state.totals.map((t) => ({ ...t, bytes: 0 })) })).toThrow()
  expect(() => projectionReply(plan, { ...state, documents: [] })).toThrow()
})
it('does not allow the metadata predicate to request a different scope', () => {
  for (const value of [
    null,
    {},
    [],
    { format: 'constructor' },
    { minBytes: -1 },
    { source: ['upload'] },
    { minBytes: 1.2 },
    { saved: 1 },
    { minBytes: 2, maxBytes: 1 },
    { minBytes: 0, folderId: 'other' },
    { maxBytes: Infinity },
    { maxBytes: Number.MAX_SAFE_INTEGER + 1 },
  ])
    expect(validKnowledgeSubset(value)).toBe(false)
})

it('applies a verified ordinary keyword and independent facets without resetting the current scope', () => {
  const current = { formats: ['pdf' as const], sort: 'size' as const, folderId: 'local', ascending: true }
  const t = '只显示手动上传的、带码头的表格文件'
  expect(libraryBatch(t, t, current)).toEqual({ ...current, formats: ['excel'], sources: ['upload'], query: '码头' })
  expect(libraryBatch(t.replace('码头', '码头，算了先停'), undefined, current)).toBeUndefined()
  expect(() => libraryBatch(t, t.replace('码头', '滩头'), current)).toThrow()
  expect(() => libraryBatch(t, t, { ...current, query: '已有搜索' })).toThrow()
  expect(libraryBatch('按文件名排序，别动现在的筛选条件', undefined, current)).toEqual({ ...current, sort: 'name' })
  expect(fileFilterStatus('我想把文件按大小排序')).toBe(false)
  expect(fileFilterStatus('现在还是按大小升序排着吗？')).toBe(true)
})


it('does not turn a quantity inside a quoted file name into a second request', () => {
  const request = '请你找出名字带「还有几份」且为演示的对话生成文件呗'
  expect(fileProjection(request)).toEqual({
    nameContains: '还有几份',
    output: 'names',
    limit: 5,
    subset: { format: 'ppt', source: 'generated' },
  })
  expect(fileProjection('帮我看看有没有名称带「还有几份」的表格呗')).toMatchObject({
    output: 'count',
    nameContains: '还有几份',
  })
  expect(() => fileProjection(request.replace('」', '”'))).toThrow()
  expect(() => fileProjection(request + '，然后改名')).toThrow()
  const account = '刚听同事说要查会话生成的表格数量'
  expect(fileProjection(account)).toBeUndefined()
  expect(fileProjection(account + '，帮我核对一下')).toEqual({
    output: 'count',
    limit: 0,
    subset: { format: 'excel', source: 'generated' },
  })
  expect(fileProjection(account + '，先别查')).toBeUndefined()
})
it('only clears a named selector and preserves unrelated ordering and keywords', () => {
  const s = '麻烦移除格式筛选条件，然后只保留来源是手动上传的条件'
  const p = '删掉来源筛选，就留下格式为Word的条件吧'
  for (const q of [s, p]) expect(interfaceVeto(q)).toBe(false)
  const base = { query: '例会', sort: 'size' as const }
  expect(formFilter(base, viewForm(p, p, 'knowledge')!.cells)).toEqual({ ...base, formats: ['word'] })
  expect(formFilter(base, viewForm(s, s, 'knowledge')!.cells)).toEqual({ ...base, sources: ['upload'] })
  expect(() => viewForm(p, p.replace('Word', 'PDF'), 'knowledge')).toThrow()
  for (const t of [
    p.replace('来源筛选', '来源文件'),
    p + '然后打开',
    p.replace('格式', '来源'),
    '先别' + p,
    '转述一下' + p,
  ])
    expect(interfaceVeto(t)).toBe(true)
  expect(unsupportedFileSource('加个来源是研发组，再按时间降序')).toContain('会话生成、手动上传')
  expect(unsupportedFileSource('把来源改成会话生成，按大小升序')).toBeUndefined()
})
