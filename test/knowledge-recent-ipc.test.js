import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { ipcMain, shell } from 'electron'
import { installKnowledgeIpc } from '../src/main/knowledge/ipc'
import { KnowledgeStore } from '../src/main/knowledge/store'

vi.mock('electron', () => ({
  dialog: {}, ipcMain: { handle: vi.fn() }, nativeImage: {}, shell: { openPath: vi.fn(), showItemInFolder: vi.fn() }
}))

it('records explicit opens in the active account and matches collected deliveries by session and real path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recent-files-'))
  try {
    const workspace = join(root, 'workspace')
    await mkdir(workspace)
    const path = join(workspace, '报告.md'), outside = join(root, '报告.md')
    await Promise.all([path, outside].map(file => writeFile(file, '# 研究')))
    const identity = () => ({ owner: 'local', generation: 1 })
    const store = new KnowledgeStore(join(root, 'library'), identity, () => {})
    const a = await store.collectGenerated(path, { sessionId: 'a', updatedAt: 12 })
    const b = await store.collectGenerated(path, { sessionId: 'b', updatedAt: 34 })
    const mainFrame = { processId: 1, routingId: 2 }
    const window = { isDestroyed: () => false, webContents: { mainFrame } }
    installKnowledgeIpc({
      window: () => window, identity, store, generatedWorkspace: async id => ['a', 'b'].includes(id) ? workspace : null,
      filePreview: { status: async id => (await store.file(id)).document },
      content: { read: async () => ({ text: '研究' }) }
    })
    const handler = ipcMain.handle.mock.calls.findLast(([name]) => name === 'knowledge:request')[1]
    const request = (method, args) => handler({ sender: window.webContents, senderFrame: mainFrame }, method, args)
    const first = async () => (await request('recent-files'))[0].id
    expect(await first()).toBe(b.id)
    await expect(request('theater-file', { id: a.id })).resolves.toEqual({
      kind: 'document', blocks: [{ text: '# 研究' }]
    })
    await expect(request('theater-file', { id: outside })).rejects.toThrow()
    // Projecting a copy must not reorder the user's recent files.
    expect(await first()).toBe(b.id)
    await request('file-preview-status', { id: a.id })
    await request('reveal', { id: a.id })
    shell.openPath.mockResolvedValueOnce('failure')
    await expect(request('open', { id: a.id })).rejects.toThrow('系统无法打开')
    await expect(request('remember-file-use', { path: outside, sessionId: 'a' })).rejects.toThrow('文件不在')
    await expect(request('remember-file-use', { path, sessionId: 'x' })).rejects.toThrow('工作区不可用')
    expect(await first()).toBe(b.id)
    await request('remember-file-use', { path, sessionId: 'a' })
    expect(await first()).toBe(a.id)
    await request('remember-file-use', { id: b.id })
    expect(await first()).toBe(b.id)
    shell.openPath.mockResolvedValueOnce('')
    await request('open', { id: a.id })
    expect(await first()).toBe(a.id)
    await request('preview', { id: b.id })
    expect(await first()).toBe(b.id)
  } finally { await rm(root, { recursive: true, force: true }) }
})
