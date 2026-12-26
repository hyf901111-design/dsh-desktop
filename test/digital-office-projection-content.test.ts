import { expect, it } from 'vitest'
import {
  conversationBlocks,
  noteBlocks,
  researchBlocks,
  workbookBlocks,
  officeBlocks,
} from '../src/main/theater-content'
import type { Rpc } from '../src/main/scheduled/task-runner'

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
  const blocks = researchBlocks({
    files: [],
    artifacts: [
      { title: '测试', path: '/private/draft', containerSpec: { type: 'markdown', content: '研究结论' } },
      { title: '数据', containerSpec: { type: 'table', columns: ['A', 'B'], rows: [[1, 2]] } },
    ],
  })
  expect(blocks).toEqual([
    { label: '测试', text: '研究结论' },
    {
      label: '数据',
      rows: [
        ['A', 'B'],
        ['1', '2'],
      ],
    },
  ])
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
