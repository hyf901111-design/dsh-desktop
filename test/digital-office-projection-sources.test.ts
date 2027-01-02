import { expect, it, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { Document, Packer, Paragraph } from 'docx'
import ExcelJS from 'exceljs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { fixture } from './fixtures/pptx'
import { KnowledgeContent } from '../src/main/knowledge/content'
import { theaterFile } from '../src/main/knowledge/theater-file'
import { createKnowledgeSessionSnapshot } from '../src/main/knowledge/session-share'
import { releaseResearchBoard, researchSource } from '../src/main/theater-research'
import { theaterSessions } from '../src/main/theater-sessions'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'

const content = new KnowledgeContent(() => {
  throw Error('PDF must stay paginated')
})
function fromLibrary(name: string, data: Buffer, size = data.length, check = () => {}) {
  return theaterFile({ name, size, source: 'upload' }, data, content, async (bytes) => bytes, check)
}

it('plays a knowledge snapshot as its original components rather than a summary of them', async () => {
  const { name, data } = await createKnowledgeSessionSnapshot({
    mode: 'research',
    canvas: { files: [], artifacts: [
      { id: 'text', kind: 'generated-container', x: 1, y: 1, width: 550, title: '介绍',
        containerSpec: { type: 'markdown', content: '正文' } },
      { id: 'chart', kind: 'generated-container', x: 0, y: 2, width: 550, title: '图表',
        containerSpec: { type: 'chart', variant: 'bar', labels: ['一','二'], series: [{ name:'样例', values:[8,0] }] } },
    ] },
    readLayout: key => key === 'ework.research.grid.v1:' ? JSON.stringify({
      cells: [{ id:'chart', x:0, y:0 }, { id:'text', x:0, y:1 }],
    }) : null,
  }, '示例看板')
  const material = await theaterFile({ name, source: 'generated', size: data.length }, data, content, async b => b, () => {})
  if (material.kind !== 'research') throw Error('未保留看板组件')
  try {
    expect(material.count).toBe(2)
    expect(researchSource(material.token).cards.map(c => c.spec)).toMatchObject([
      { type:'chart', variant:'bar', series:[{ values:[8,0] }] }, { type:'markdown', content:'正文' },
    ])
  } finally { releaseResearchBoard(material.token) }
})

it('keeps original PDF and media bytes and extracts only visible document content', async () => {
  const data = Buffer.from('演示原件')
  for (const [name, kind] of [
    ['abc.PDF', 'pdf'],
    ['abc.jpg', 'media'],
    ['电影.mp4', 'media'],
    ['音频.mp3', 'media'],
  ] as const) {
    expect(await fromLibrary(name, data)).toEqual({ kind, name, bytes: data })
  }
  const word = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph('演讲台操作说明')] }] }))
  expect(await fromLibrary('说明.docx', word)).toMatchObject({
    kind: 'document',
    blocks: [{ text: expect.stringContaining('操作说明') }],
  })
  const html = Buffer.from(
    '<section>第一页</section><script>hiddenJS</script><div hidden>hiddenText</div><p>下一页</p>',
  )
  const page = await fromLibrary('说明.html', html)
  expect(page).toMatchObject({ kind: 'document', blocks: [{ text: expect.stringContaining('第一页\n下一页') }] })
  expect(JSON.stringify(page)).not.toContain('hidden')
  await expect(fromLibrary('会话.txt', data, 2)).rejects.toThrow('不完整')
  await expect(fromLibrary('资料.pdf', data, 66 * 1024 * 1024)).rejects.toThrow('上限')
  await expect(fromLibrary('资料.pptx', data)).rejects.toThrow()
  await expect(
    fromLibrary('资料.pdf', data, data.length, () => {
      throw Error('切换账号')
    }),
  ).rejects.toThrow('切换账号')
  if (process.env.OFFICE_PPTX) {
    const slides = await readFile(process.env.OFFICE_PPTX)
    const print = vi.fn(async () => Buffer.from('pages'))
    expect(
      await theaterFile(
        { name: '演示.pptx', source: 'upload', size: slides.length },
        process.env.OFFICE_PPTX,
        content,
        print,
        () => {},
      ),
    ).toMatchObject({ kind: 'pdf', bytes: Buffer.from('pages') })
    expect(print).toHaveBeenCalledWith(slides)
  }
})

it('matches authored PPTX notes by relationship in slide order, without slide text, numbers or footers', async () => {
  const files = unzipSync(fixture())
  const hidden = 'ppt/slides/slide1.xml'
  files[hidden] = strToU8(strFromU8(files[hidden]!).replace('<p:sld ', '<p:sld show="0" '))
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide'
  const link = (target: string, attrs = '') => strToU8(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
       <Relationship Id="notes" Type="${rel}" Target="../notesSlides/${target}.xml" ${attrs}/>
     </Relationships>`)
  files['ppt/slides/_rels/slide2.xml.rels'] = link('notesSlide7')
  files['ppt/slides/_rels/slide1.xml.rels'] = link('notesSlide7', 'TargetMode="External"')
  const shape = (type: string, text: string) => `<p:sp><p:nvSpPr><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr>
    <p:txBody><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`
  files['ppt/notesSlides/notesSlide7.xml'] = strToU8(
    `<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
       xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
       <p:cSld><p:spTree>${shape('sldNum', '2')}${shape('body', '手写开场白')}${shape('ftr', '页脚')}</p:spTree></p:cSld>
     </p:notes>`)
  const notes = await fromLibrary('会议.pptx', Buffer.from(zipSync(files)))
  expect(notes).toMatchObject({ kind: 'pdf', notes: ['手写开场白', ''], visibleNotes: ['手写开场白'] })
  expect(await fromLibrary('空讲稿.pptx', fixture())).toMatchObject({ notes: ['', ''] })
})

it('uses real workbook data, preserves zero and does not project hidden sheets', async () => {
  const wb = new ExcelJS.Workbook()
  const work = wb.addWorksheet('排片')
  work.addRows([
    ['场次', '空座', '待定', '上座率', '日期'],
    ['周三', 0, '不展示', 0.875, new Date('2026-12-23T00:00:00Z')],
    ['不展示', 12],
  ])
  work.getColumn(3).hidden = true
  work.getRow(3).hidden = true
  work.getCell('D2').numFmt = '0.0%'
  work.getCell('E2').numFmt = 'yyyy-mm-dd'
  wb.addWorksheet('后台', { state: 'veryHidden' }).addRow(['尚未公布'])
  const hidden = wb.addWorksheet('未公开', { state: 'hidden' })
  hidden.addRow(['尚未公布'])
  const table = await fromLibrary('剧院.xlsx', Buffer.from(await wb.xlsx.writeBuffer()))
  expect(table).toMatchObject({
    kind: 'document',
    blocks: [
      {
        label: '排片',
        rows: [
          ['场次', '空座', '上座率', '日期'],
          ['周三', '0', '87.5%', '2026-12-23'],
        ],
      },
    ],
  })
  expect(JSON.stringify(table)).not.toContain('尚未公布')
  for (const [name, s] of [
    ['表格.csv', ','],
    ['表格.tsv', '\t'],
  ] as const) {
    const material = await fromLibrary(name, Buffer.from('场次' + s + '空座\n周三' + s + '0'))
    expect(material).toMatchObject({
      kind: 'document',
      blocks: [
        {
          rows: [
            ['场次', '空座'],
            ['周三', '0'],
          ],
        },
      ],
    })
  }
})

it('revalidates root sessions on open, keeps unrelated private content out, and never reads bodies while browsing', async () => {
  const id = (n: number) => 'session-448d440a-9916-4510-aa41-17c7397ff9' + String(n).padStart(2, '0')
  const sessions = Array.from({ length: 11 }, (_, i) => ({
    sessionId: id(i),
    updatedAt: i + 1,
    blank: i >= 4 && i !== 8,
    projections: { values: { title: '条目' + i } },
    ...(i === 1 ? { parentSessionId: id(0) } : {}),
  }))
  const archived = [id(2)]
  const rpc = vi.fn(async (method: string) => {
    if (method === 'session.list') return { items: sessions }
    if (method === 'workspace.list') return { archivedSessionIds: archived }
    if (method === 'session.history')
      return {
        hasMore: false,
        events: [
          { event: { seq: 1, type: 'user/message', data: { source: { kind: 'user' }, content: '分享片单' } } },
        ],
      }
    throw Error(method)
  })
  const notes = vi.fn(() => ({ saved: { blocks: [{ type: 'paragraph', content: '周三加场' }] } }))
  const list = vi.fn(() => [{ id: id(8), title: '观影群聊', updatedAt: 10 }])
  const history = vi.fn(() => [{ job: { target: '*', created: 1, text: '剧院场次', parts: [] } }])
  const access = {
    rpc,
    allowed: (s: string) => s !== id(3),
    access: { reason: (s: string) => (s === id(4) ? 'account' : '') },
    project: (_: string, s: string) => (s === id(8) ? digitalEfundAppId : undefined),
    view: () => null,
    office: {
      projectionScope: () => 'org',
      list,
      history,
    },
    hasResearch: (s: string) => s === id(5),
    research: () => ({ files: [], artifacts: [
      { title: '价格', containerSpec: { type: 'table', columns: ['序号','值'], rows: [[1,2]] } },
    ] }),
    shared: (s: string) => s === id(5),
    notes: { hasRecord: (_: string, s: string) => [4, 5, 6].some((n) => id(n) === s), load: notes },
    images: { hasSavedCanvas: (s: string) => s === id(7) },
    sheets: { hasRecord: ({ sessionId: s }: any) => s === id(9) },
    decks: {
      hasRecord: ({ sessionId: s }: any) => s === id(10),
      activeTitle: () => '演示稿',
      read: () => ({ deck: { title: '演示稿', slides: [
        { remark: '<p>先介绍<strong>主题</strong></p><p>然后提问</p>', elements: [{ content: '页内标题' }] },
        { elements: [{ content: '正文不能用作讲稿' }] },
        { remark: '<p><br></p>' },
      ] } }),
    },
    pdf: async () => Buffer.from('pages'),
  } as unknown as Parameters<typeof theaterSessions>[0]
  const check = vi.fn()
  const store = theaterSessions(access, { profile: 'profile', owner: 'tenant', active: id(8), check })
  const rows = await store.catalog()
  expect(rows.map((r) => r.kind)).toEqual([
    'presentation',
    'digital-office',
    'spreadsheet',
    'image-factory',
    'notes',
    'research',
    'conversation',
  ])
  expect(rows.find((r) => r.kind === 'digital-office')?.title).toBe('观影群聊')
  expect(notes).not.toHaveBeenCalled()
  expect(history).not.toHaveBeenCalled()
  expect(rpc.mock.calls.map((call) => call[0])).toEqual(['session.list', 'workspace.list'])
  expect(await store.read({ kind: 'notes', id: id(6) })).toMatchObject({
    kind: 'document',
    blocks: [{ text: '周三加场' }],
  })
  expect(notes).toHaveBeenCalledWith('tenant', id(6))
  const board = await store.read({ kind: 'research', id: id(5) })
  if (board.kind !== 'research') throw Error('看板无法放映')
  try {
    expect(board.count).toBe(1)
    expect(researchSource(board.token).cards[0]?.spec.type).toBe('table')
  } finally { releaseResearchBoard(board.token) }
  expect(await store.read({ kind: 'presentation', id: id(10) })).toMatchObject({
    kind: 'pdf', name: '演示稿', notes: ['先介绍主题\n然后提问', '', ''],
  })
  await expect(store.prepare('演示稿')).rejects.toThrow('第 2 页缺少演讲备注')
  await expect(store.prepare('不属于我的演示')).rejects.toThrow('找不到')
  const slides = [{ remark:'第一段' }, { remark:'第二段' }]
  const book = theaterSessions({ ...access, decks: { ...access.decks,
    read: () => ({ deck: { title: '演示稿', slides } }) } as unknown as typeof access.decks
  }, { profile: 'profile', owner: 'tenant', active: '', check })
  await expect(book.prepare('演示稿', id(2))).rejects.toThrow('找不到')
  await expect(book.prepare('演示稿', id(10))).resolves.toMatchObject({ sessionId: id(10), pages: 2 })
  const scheduled = await book.prepare('演示稿')
  expect(scheduled).toMatchObject({ pages:2, sessionId:id(10) })
  expect(await book.read({kind:'presentation',id:id(10)})).toMatchObject({ version:scheduled.version })
  slides[1]!.remark = '后来修改'
  expect((await book.prepare('演示稿')).version).not.toBe(scheduled.version)
  expect(await store.read({ kind: 'conversation', id: id(0) })).toMatchObject({
    kind: 'document',
    blocks: [{ text: '分享片单' }],
  })
  expect(list).toHaveBeenCalledWith('profile', 'org', 'theater', true)
  expect(await store.read({ kind: 'digital-office', id: id(8) })).toMatchObject({
    kind: 'document',
    blocks: [{ text: '剧院场次' }],
  })
  expect(history).toHaveBeenCalledWith('profile', 'org', id(8), 'theater')
  archived.push(id(0))
  await expect(store.read({ kind: 'conversation', id: id(0) })).rejects.toThrow('不可用')
  await expect(store.read({ kind: 'conversation', id: id(8) })).rejects.toThrow('不可用')
  await expect(store.read({ kind: 'notes', id: id(4) })).rejects.toThrow('不可用')
  expect(notes).toHaveBeenCalledTimes(1)
  expect(check).toHaveBeenCalled()
})
