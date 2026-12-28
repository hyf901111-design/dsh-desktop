import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installCloudKnowledgeIpc } from '../src/main/knowledge/cloud-knowledge-ipc'
import { KnowledgeFilePreview } from '../src/main/knowledge/file-preview'
import { KnowledgeStore } from '../src/main/knowledge/store'
import type { KnowledgeSharing } from '../src/main/knowledge/sharing'
import { KnowledgeContent } from '../src/main/knowledge/content'
import type { MessagingTransport } from '../src/main/messaging/cloud'

const electron = vi.hoisted(() => ({ handle: vi.fn(), showOpenDialog: vi.fn(), showSaveDialog: vi.fn() }))
vi.mock('electron', () => ({ ipcMain: { handle: electron.handle }, dialog: electron }))

const id = 'bf8f0820-f70b-469c-9a50-3e4e10720d71'
const body = '云端知识库测试。\n可检索的测试正文。\n'
const document = { id, name: '研究笔记.txt', size: Buffer.byteLength(body), updatedAt: 1788000000000, folder: '', indexed: true }
let directory: string

beforeEach(async () => {
  vi.resetAllMocks()
  directory = await mkdtemp(join(tmpdir(), 'ework-cloud-ipc-test-'))
})
afterEach(async () => { await rm(directory, { force: true, recursive: true }) })

function fixture(messagingRequest: MessagingTransport) {
  const listeners = new Set<() => void>()
  const account = {
    accountId: 'first', generation: 1, authenticated: true, messagingRequest,
    subscribeSessionChanged(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    }
  }
  const mainFrame = { processId: 1, routingId: 1 }
  const webContents = { mainFrame }
  const window = { isDestroyed: () => false, webContents } as unknown as BrowserWindow
  const identity = () => ({ owner: account.accountId, generation: account.generation })
  const store = new KnowledgeStore(join(directory, 'library'), identity, () => {})
  const filePreview = new KnowledgeFilePreview(join(directory, 'cache'), identity, store, {} as KnowledgeSharing)
  installCloudKnowledgeIpc({ account, filePreview, window: () => window, content: new KnowledgeContent(() => { throw Error('no PDF fixture') }) })
  expect(electron.handle).toHaveBeenCalledWith('knowledge:cloud-request', expect.any(Function))
  const handle = electron.handle.mock.calls[0]?.[1] as (event: unknown, command: unknown) => Promise<unknown>
  return {
    filePreview,
    invoke: (command: unknown) => handle({ sender: webContents, senderFrame: mainFrame }, command),
    childFrame: (command: unknown) => handle({ sender: webContents, senderFrame: { ...mainFrame, routingId: 2 } }, command),
    switchAccount() {
      account.accountId = 'second'
      account.generation++
      for (const listener of listeners) listener()
    }
  }
}

it('indexes the chosen files, sends their original bytes, and downloads the original after a native save selection', async () => {
  const original = join(directory, document.name)
  const empty = join(directory, '空文件.txt')
  const saved = join(directory, '保存.txt')
  await Promise.all([writeFile(original, body), writeFile(empty, '')])
  electron.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [original, empty] })
  electron.showSaveDialog.mockResolvedValue({ canceled: false, filePath: saved })
  const transport = vi.fn<MessagingTransport>(async (route, init) => {
    if (route === '/cloud-knowledge' && init.method === 'POST') {
      const form = init.body as FormData
      const file = form.get('file') as File
      expect(file.name).toBe(document.name)
      expect(await file.text()).toBe(body)
      expect(form.get('text')).toBe(body)
      expect(form.get('truncated')).toBe('0')
      return Response.json({ document }, { status: 201 })
    }
    if (route === `/cloud-knowledge/${id}`) return Response.json({ document, text: body, truncated: false })
    if (route === `/cloud-knowledge/${id}/file`) return new Response(body)
    throw Error(`Unexpected route ${route}`)
  })
  const client = fixture(transport)
  expect(() => client.childFrame({ action: 'upload' })).toThrow('only available from the main EWork Odyssey window')
  expect(electron.showOpenDialog).not.toHaveBeenCalled()
  await expect(client.invoke({ action: 'upload' })).resolves.toEqual({
    added: 1, failed: [{ name: '空文件.txt', message: expect.stringContaining('20 MB') }]
  })
  await expect(client.invoke({ action: 'download', id })).resolves.toBeUndefined()
  expect(await readFile(saved, 'utf8')).toBe(body)
  expect(electron.showSaveDialog).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ defaultPath: document.name }))
  expect((await readdir(directory)).sort()).toEqual(['保存.txt', '研究笔记.txt', '空文件.txt'].sort())
})

it('rejects the open and save picker results after an account switch', async () => {
  const original = join(directory, document.name)
  const saved = join(directory, '保存.txt')
  await writeFile(original, body)
  const transport = vi.fn<MessagingTransport>(async () => Response.json({ document, text: body, truncated: false }))
  const client = fixture(transport)
  electron.showOpenDialog.mockImplementation(async () => {
    client.switchAccount()
    return { canceled: false, filePaths: [original] }
  })
  await expect(client.invoke({ action: 'upload' })).rejects.toThrow('账号已切换')
  expect(transport).not.toHaveBeenCalled()
  electron.showSaveDialog.mockImplementation(async () => {
    client.switchAccount()
    return { canceled: false, filePath: saved }
  })
  await expect(client.invoke({ action: 'download', id })).rejects.toThrow('账号已切换')
  expect(transport.mock.calls.map(call => call[0])).toEqual([`/cloud-knowledge/${id}`])
  await expect(readFile(saved)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('previews original cloud files read-only in the native viewer and revokes media on deletion', async () => {
  const pdf = '%PDF-1.7\n%test\n%%EOF'
  let data = body
  let name = '雾桥交接单.md'
  const client = fixture(async (route, init) => {
    if (init.method === 'DELETE') return Response.json({ ok: true })
    if (route.endsWith('/file')) return new Response(data)
    return Response.json({ document: { ...document, name, size: Buffer.byteLength(data) }, text: '索引节选', truncated: true })
  })
  const command = { action: 'file-preview', id, sessionId: 'test' }
  await expect(client.invoke(command)).resolves.toMatchObject({ kind: 'text', text: body, revision: undefined })
  await expect(client.invoke({ action: 'file-preview-status', id })).resolves.toMatchObject({ id: 'cloud:' + id, name })
  data = pdf
  name = '文档.pdf'
  const source = await client.invoke(command) as { url: string }
  expect(source).toMatchObject({ kind: 'media', editablePresentation: false })
  const read = () => client.filePreview.registry.handle(new Request(source.url))
  expect(await (await read()).text()).toBe(pdf)
  await client.invoke({ action: 'remove', id })
  expect((await read()).status).toBe(403)
})

it('projects the full selected cloud document from the trusted client without replacing it with the index snippet', async () => {
  const client = fixture(async route => route.endsWith('/file') ? new Response(body)
    : Response.json({ document: { ...document, name: '映后分享.md' }, text: '节选', truncated: true }))
  const command = {action: 'theater-file', id}
  expect(() => client.childFrame(command)).toThrow('main EWork Odyssey window')
  await expect(client.invoke(command)).resolves.toEqual({kind:'document', blocks:[{text: body}]})
})

it.each(['file-preview','theater-file'])('does not deliver partial bytes or bytes received after a cloud account switch (%s)', async action => {
  let switchAccount = false
  const client = fixture(async route => {
    if (!route.endsWith('/file')) return Response.json({ document, text: body, truncated: false })
    if (switchAccount) client.switchAccount()
    return new Response(switchAccount ? body : 'x')
  })
  const command = { action, id, sessionId: '' }
  await expect(client.invoke(command)).rejects.toThrow('不完整')
  switchAccount = true
  await expect(client.invoke(command)).rejects.toThrow('账号已切换')
})

it('discards an in-flight original when the file is removed before preview completes', async () => {
  let deliver!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { deliver = resolve })
  const client = fixture(async (route, init) => {
    if (init.method === 'DELETE') return Response.json({ ok: true })
    if (route.endsWith('/file')) return pending
    return Response.json({ document, text: body, truncated: false })
  })
  const open = vi.spyOn(client.filePreview, 'openCloud')
  const preview = client.invoke({ action: 'file-preview', id, sessionId: '' })
  await client.invoke({ action: 'remove', id })
  deliver(new Response(body))
  await expect(preview).rejects.toThrow('文件已变化')
  expect(open).not.toHaveBeenCalled()
})
