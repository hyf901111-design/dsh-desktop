import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Document as WordDocument, Packer, Paragraph } from 'docx'
import { afterEach, expect, it } from 'vitest'
import { Window } from 'happy-dom'
// @ts-expect-error The packaged client sidebar patch is JavaScript.
import { installKnowledgeSidebar } from '../scripts/lib/knowledge-client.mjs'
import { MessagingNativePreview } from '../src/main/messaging/native-preview'
import { packageAttachment } from '../src/main/messaging/attachments'
import { openMessagingAttachmentPreview } from '../src/preload/messaging/native-preview'

const cleanup: Array<() => void | Promise<void>> = []
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose()
})

it('serves exact authenticated attachment previews, supports video byte ranges and revokes access when removed', async () => {
  const pdf = packageAttachment('附件.pdf', Buffer.from('%PDF-1.7\n%PDF fixture\n%%EOF'))
  const png = packageAttachment('截图.png', Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XQAAAAASUVORK5CYII=',
    'base64'
  ))
  const video = packageAttachment('视频.mp4', Buffer.from('\0\0\0\x18ftypmp42\0\0\0\0mp42isom'))
  const text = packageAttachment('记录.txt', Buffer.from('附件正文'))
  const office = [
    packageAttachment('项目说明.docx', await Packer.toBuffer(new WordDocument({ sections: [{ children: [new Paragraph('项目说明正文')] }] }))),
    packageAttachment('收益率曲线.xlsx', await readFile(new URL('./fixtures/treasury-rate-curve-december-2024.xlsx', import.meta.url))),
    packageAttachment('工作交付.pptx', await readFile(new URL('../skills/efund-ppt-maker/assets/efund-ework-onepage.pptx', import.meta.url)))
  ]
  const files = new Map([pdf, png, text, video, ...office].map(file => [file.attachment.id, file]))
  const preview = new MessagingNativePreview(id => {
    const file = files.get(id)
    if (!file) throw Error('Attachment unavailable')
    return { file, available: () => files.has(id) }
  })
  cleanup.push(() => preview.reset())
  for (const file of [pdf, png, video, ...office]) {
    const source = await preview.open(file.attachment.id)
    expect(source).toMatchObject({ kind: 'media', contentType: file.attachment.mime, editablePresentation: false })
    if (source.kind !== 'media') throw Error('Missing managed media source')
    const request = new Request(source.url)
    const response = await preview.registry.handle(request)
    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(file.bytes))
    if (file === video) {
      const range = await preview.registry.handle(new Request(source.url, { headers: { Range: 'bytes=4-11' } }))
      expect(range.status).toBe(206)
      expect(await range.text()).toBe('ftypmp42')
    }
    expect((await preview.registry.handle(new Request(new URL('another.pdf', source.url)))).status).toBe(403)
    files.delete(file.attachment.id)
    expect(preview.status(file.attachment.id)).toBeNull()
    expect((await preview.registry.handle(request)).status).toBe(403)
  }

  await expect(preview.open(text.attachment.id)).resolves.toMatchObject({ kind: 'text', text: '附件正文' })
  const pending = preview.open(text.attachment.id)
  preview.reset()
  await expect(pending).rejects.toThrow('账号或附件已变化')
  expect(preview.status(text.attachment.id)).toBeNull()
})

it('uses native editor and chat tabs, reports active right splits, and closes attachment tabs on account change', async () => {
  const window = new Window()
  const doc = window.document
  cleanup.push(() => window.happyDOM.abort())
  Object.assign(window, { dshDesktop: { knowledgeFilePreview() {} } })
  const attachment = { id: randomUUID(), name: '评审.pdf', mime: 'application/pdf', size: 20 }
  const chat = 'sherlock-research-conversation'
  const tabs: Array<{ id: string; type: string; title: string; path: string; meta: unknown }> = []
  const closed: Array<{ id: string; scope: { sessionId: string } }> = []
  let sessionId = 'attachment-owner'
  const callbacks = new Set<() => void>()
  const pane = { kind: 'leaf', active: '' }
  const state = { splits: { kind: 'split', children: [{ kind: 'leaf', active: 'files' }, pane] } }
  const changed = () => { for (const callback of callbacks) callback() }
  const service = {
    registerTab: () => () => {},
    getSnapshot: () => ({ sessionId, state }),
    subscribeState: (callback: () => void) => { callbacks.add(callback); return () => callbacks.delete(callback) },
    openTab: (tab: typeof tabs[number]) => { tabs.push(tab) },
    closeTab: (id: string, scope: { sessionId: string }) => { closed.push({ id, scope }) },
    activateTab: (id: string) => { pane.active = id; changed() },
    setPanelState: () => {
      doc.body.dataset.odysseyGlobalRightOpen = 'true'
      window.dispatchEvent(new window.Event('sherlock:global-right-panel-state'))
    }
  }
  cleanup.push(installKnowledgeSidebar({ service, document: doc }))
  const seen: boolean[] = []
  doc.addEventListener('sherlock:messaging-ai-visibility', event => {
    seen.push((event as unknown as CustomEvent<{ visible: boolean }>).detail.visible)
  })
  doc.body.dataset.workspaceSurface = 'messaging'
  doc.dispatchEvent(new window.CustomEvent('sherlock:messaging-show-chat', { detail: { ensureTab: true } }))
  expect(tabs[0]?.id).toBe(chat)
  expect(doc.body.dataset.eworkMessagingAiVisible).toBe('true')
  // Happy DOM has separate constructor types from the browser DOM interfaces.
  expect(openMessagingAttachmentPreview(doc as unknown as Document, attachment)).toBe(true)
  expect(tabs[1]).toMatchObject({
    id: 'knowledge-file:messaging:' + attachment.id, type: 'editor', title: attachment.name,
    meta: { sherlockPanel: 'right', fileId: 'messaging:' + attachment.id }
  })
  expect(doc.body.dataset.eworkMessagingAiVisible).toBeUndefined()
  expect(seen).toEqual([true, false])
  sessionId = 'active-work'
  doc.dispatchEvent(new window.Event('sherlock:knowledge-account-changed'))
  expect(closed).toEqual([{ id: 'knowledge-file:messaging:' + attachment.id, scope: { sessionId: 'attachment-owner' } }])
  delete doc.body.dataset.workspaceSurface
  expect(openMessagingAttachmentPreview(doc as unknown as Document, attachment)).toBe(false)
})
