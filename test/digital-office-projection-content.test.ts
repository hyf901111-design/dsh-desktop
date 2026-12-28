import { expect, it } from 'vitest'
import {
  conversationBlocks,
  noteBlocks,
  workbookBlocks,
  officeBlocks,
} from '../src/main/theater-content'
import { researchCards, researchMaterial, researchSource } from '../src/main/theater-research'
import type { Rpc } from '../src/main/scheduled/task-runner'

it('projects the saved tabs and grid rows in reading order without exposing hidden or recovered cards', () => {
  const node = (id: string) => ({ id, title: id, containerSpec: { type: 'markdown', content: id } })
  const nav = { id: 'n', containerSpec: { version: 1, type: 'board-tabs', title: '页签', revision: 0, tabs: [
    { id: 'one', name: '市场', nodeIds: ['a', 'b', 'c', 'hidden'] },
    { id: 'ework-recovered-membership', name: '恢复', nodeIds: ['recovered'] },
    { id: 'two', name: '正文', nodeIds: ['d'] },
  ] } }
  const artifacts = [nav, node('a'), node('b'), node('c'), node('d'), node('recovered'),
    { ...node('hidden'), hidden: true }, node('unassigned')]
  const cards = researchCards({ files: [], artifacts,
    grid: suffix => suffix === ':tabs:n:one' ? JSON.stringify({ cells: [
      { id: 'a', x: 0, y: 1 }, { id: 'b', x: 4, y: 0 }, { id: 'c', x: 0, y: 0 },
    ] }) : null })
  expect(cards.map(c => [c.section, c.title])).toEqual([['市场','c'], ['市场','b'], ['市场','a'], ['正文','d']])
  nav.containerSpec.tabs.pop()
  nav.containerSpec.tabs[0]!.nodeIds.push('recovered')
  expect(() => researchCards({ artifacts, files: [] })).toThrow('分页')
})

it('shows completed legacy content and the selected agenda without importing reminders or task metadata', () => {
  const cards = researchCards({
    files: [], artifacts: [
      { kind: 'generated-mind-map', generationStatus: 'completed', excerpt: '# 概览\n- 项目', sourceText: 'private' },
      { kind: 'generated-summary', generationStatus: 'completed', excerpt: '已保存' },
      { kind: 'generated-summary', generationStatus: 'failed', excerpt: 'private' },
      { id: 'date', title: '日历', containerSpec: { type: 'calendar-tool' } },
    ],
    calendar: id => {
      expect(id).toBe('date')
      return [{ id: 'e', nodeId: id, sessionId: 'private', title: '分享会', date: '2026-12-24',
        time: null, timezone: 'Asia/Shanghai', repeat: 'none', notes: '', reminderMinutes: 15, createdAt: 1,
        updatedAt: 1, completedDates: [], nextReminder: null }]
    },
  })
  expect(cards.map(c => c.spec.type)).toEqual(['mind-map', 'markdown', 'calendar-tool'])
  expect(cards[2]?.events).toEqual([expect.objectContaining({ title: '分享会' })])
  expect(JSON.stringify(cards)).not.toMatch(/private|reminderMinutes|nextReminder/)
})

it('invalidates a running projection when access to a shared board changes', () => {
  let allowed = true
  const board = researchMaterial({
    files: [], artifacts: [{ title: '当前', containerSpec: { type: 'markdown', content: '保存内容' } }],
    authorize: () => { if (!allowed) throw Error('权限变化') },
  }, () => {})
  expect(Object.keys(board).sort()).toEqual(['count','kind','token'])
  const source = researchSource(board.token)
  let disposed = false
  source.dispose = () => { disposed = true }
  allowed = false
  expect(() => researchSource(board.token)).toThrow('权限变化')
  expect(disposed).toBe(true)
  expect(() => researchSource(board.token)).toThrow('已关闭')
})

it('only resolves an authorised image in the current gallery and never exposes the grant to the renderer', async () => {
  const identities: string[][] = []
  const canvas = {
    files: [],
    artifacts: [{ id: 'gallery', title: '画册', containerSpec: { type: 'gallery', items: [
      { id: 'photo', name: '展览.png', authorizationId: 'private-grant' },
      { id: 'denied', name: '受限.png', authorizationId: 'hidden-grant', permissions: { preview: false } },
    ] } }],
  }
  const card = researchCards({ ...canvas, attachment: async (...args) => { identities.push(args); return null } })[0]!
  expect(JSON.stringify(card)).not.toContain('grant')
  expect(card.previews?.size).toBe(1)
  await card.previews?.get(0)?.()
  expect(identities).toEqual([['gallery:attachment:photo', 'private-grant']])
  expect(researchCards(canvas)[0]!.previews?.size).toBe(0)
})

it('projects visible turns from older and newer history in order, leaving out injected context and internal channels', async () => {
  const msg = (seq: number, type: string, data: object) => ({ event: { seq, type, data } })
  const read = (async (_: string, { beforeSeq }: { beforeSeq?: number }) =>
    beforeSeq === undefined
      ? {
          hasMore: true,
          events: [
            msg(7, 'assistant/message', {
              message: {
                content: [
                  { type: 'thinking', text: 'internal' },
                  { type: 'text', text: '完成' },
                ],
              },
            }),
            msg(9, 'tool/result', { content: 'private' }),
          ],
        }
      : {
          hasMore: false,
          events: [
            msg(0, 'user/message', { source: { kind: 'system' }, content: 'system' }),
            msg(2, 'user/message', {
              source: { kind: 'user', clientMode: 'group-work' },
              content: [
                { type: 'text', text: '请检查' },
                { type: 'text', text: '<group-work-context>\nprivate\n</group-work-context>' },
              ],
            }),
          ],
        }) as Rpc
  expect(await conversationBlocks(read, 'example', () => {})).toEqual([
    { label: '我', text: '请检查' },
    { label: '助手', text: '完成' },
  ])
})

it('keeps note structure, saved study tables, visible cells, zero and false values without leaking backing records', () => {
  expect(
    noteBlocks([
      {
        type: 'heading',
        content: [{ text: '标题' }],
        children: [
          { type: 'paragraph', content: '正文' },
          { type: 'table', content: { rows: [{ cells: [[{ text: '金额' }], '0'] }] } },
        ],
      },
    ]),
  ).toEqual([
    { label: '标题', text: '正文' },
    { label: '标题', rows: [['金额', '0']] },
  ])
  const cards = researchCards({
    files: [],
    artifacts: [
      { title: '测试', path: '/private/draft', containerSpec: { type: 'markdown', content: '研究结论' } },
      { title: '数据', containerSpec: { type: 'table', columns: ['A', 'B'], rows: [[1, 2]] } },
    ],
  })
  expect(cards).toMatchObject([
    { title: '测试', spec: { type: 'markdown', content: '研究结论' } },
    { title: '数据', spec: { type: 'table', columns: ['A', 'B'], rows: [[1, 2]] } },
  ])
  expect(JSON.stringify(cards)).not.toContain('/private/draft')
  expect(
    workbookBlocks({
      id: 'w',
      name: '表',
      sheetOrder: ['s'],
      styles: {},
      sheets: {
        s: {
          id: 's',
          name: '结论',
          rowCount: 1000,
          columnCount: 1000,
          columnData: { 1: { hd: 1 } },
          cellData: {
            0: { 0: { v: 'A' }, 2: { v: 'B' } },
            4: { 0: { v: 0 }, 1: { v: '隐藏列' }, 2: { v: false } },
          },
        },
      },
    }),
  ).toEqual([
    {
      label: '结论',
      rows: [
        ['A', 'B'],
        ['0', 'false'],
      ],
    },
  ])
})

it('projects completed group lines, never draft plans or private messages', () => {
  const job = {
    target: '*',
    text: '大家好',
    parts: [{ agent: { name: '同事' }, answer: '收到', answeredAt: 3 }],
    created: 1,
  }
  expect(
    officeBlocks([
      { job },
      { job: { ...job, target: 'private', text: 'secret' } },
      { job: { ...job, created: 0, text: 'draft' } },
    ]),
  ).toEqual([
    { label: '我', text: '大家好' },
    { label: '同事', text: '收到' },
  ])
})
