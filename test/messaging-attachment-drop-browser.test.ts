import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('stages Finder and right-panel knowledge drops as attachments without sending', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: VIRTUAL_CLIENT },
    bundle: true, format: 'iife', write: false, loader: { '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1020, height: 600 } })
    await page.setContent(
      '<style>body{margin:0;display:flex;height:100vh}aside{width:220px}.pI_x6G_centerCol{flex:1;position:relative}#odyssey-right-workspace-panel{width:280px}</style>' +
      '<aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside>' +
      '<main class="pI_x6G_centerCol" data-pane="conversation"></main>' +
      '<section id="odyssey-right-workspace-panel"><div data-knowledge-panel-host>' +
      '<div draggable="true" data-knowledge-file-id="19692fd1-954d-4b77-a558-6c491f098b42">项目计划.pptx</div></div></section>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.getByRole('button', { name: '林知夏', exact: true }).click()
    const input = page.getByRole('textbox', { name: '输入消息' })
    await input.fill('请查收')
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer()
      data.items.add(new File(['本地正文'], '本地文件.txt', { type: 'text/plain' }))
      return data
    })
    await input.dispatchEvent('dragover', { dataTransfer: transfer })
    await page.getByText('松开鼠标添加附件').waitFor()
    await input.dispatchEvent('drop', { dataTransfer: transfer })
    await page.getByRole('button', { name: '移除 本地文件.txt' }).waitFor()
    await expect.poll(() => input.inputValue()).toBe('请查收')

    const source = await page.getByText('项目计划.pptx', { exact: true }).boundingBox()
    const target = await input.boundingBox()
    if (!source || !target) throw Error('The knowledge row and messaging composer must be visible.')
    await page.mouse.move(source.x + 25, source.y + source.height / 2)
    await page.mouse.down()
    await page.mouse.move(target.x + 24, target.y + target.height / 2, { steps: 12 })
    await page.getByText('松开鼠标添加附件').waitFor()
    await page.mouse.up()
    await page.getByRole('button', { name: '移除 项目计划.pptx' }).waitFor()
    await expect.poll(() => input.inputValue()).toBe('请查收')
    expect(await page.evaluate(() => Reflect.get(window, 'attachmentCalls'))).toEqual([
      ['attach-data', 'direct:lin', '本地文件.txt', '本地正文'],
      ['attach-knowledge-file', 'direct:lin', '19692fd1-954d-4b77-a558-6c491f098b42'],
    ])
  } finally {
    await browser.close()
  }
}, 15000)

const VIRTUAL_CLIENT = `
  import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
  import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
  import { mountKnowledgePointerDrag } from './src/preload/knowledge/pointer-drag'
  import { KNOWLEDGE_FILE_DRAG_TYPE } from './src/shared/knowledge-drag'

  const row = document.querySelector('[data-knowledge-file-id]')
  row.addEventListener('dragstart', event => event.dataTransfer.setData(KNOWLEDGE_FILE_DRAG_TYPE,
    JSON.stringify({ id: row.dataset.knowledgeFileId, label: row.textContent })))
  mountKnowledgePointerDrag(document)
  const id = 'direct:lin'
  const now = Date.now()
  const conversation = { id, title: '林知夏', kind: 'direct', memberIds: ['self', 'lin'], updatedAt: now, unread: 0 }
  const snapshot = { accountId: 'self', status: 'online', addedContactIds: [], unread: 0, refreshedAt: now,
    conversations: [conversation], directory: { self: { id: 'self', name: '自己' },
      organization: { id: 'org', name: '测试组织' }, contacts: [{ id: 'lin', name: '林知夏' }], rooms: [] } }
  let draft = { conversationId: id, text: '', mentions: [], attachments: [] }
  const stage = (name, mime) => {
    draft = { ...draft, attachments: [...draft.attachments, { id: name, name, mime, size: 10 }] }
    return draft
  }
  window.attachmentCalls = []
  const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
    filePath: () => '', copyText: async () => {},
    request: async command => {
      if (['snapshot', 'mark-read', 'refresh'].includes(command.action)) return snapshot
      if (command.action === 'set-visible-thread') return { ok: true }
      if (command.action === 'thread') return { conversationId: id, messages: [], draft }
      if (command.action === 'save-draft') { draft = { ...draft, text: command.text }; return draft }
      if (command.action === 'attach-data') {
        const { name, bytes } = command.files[0]
        window.attachmentCalls.push([command.action, command.conversationId, name, new TextDecoder().decode(bytes)])
        return stage(name, 'text/plain')
      }
      if (command.action === 'attach-knowledge-file') {
        window.attachmentCalls.push([command.action, command.conversationId, command.fileId])
        return stage(row.textContent, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      }
      window.attachmentCalls.push(['unexpected', command.action])
      throw Error('Unexpected IPC ' + command.action)
    },
  })
  app.open()
`
