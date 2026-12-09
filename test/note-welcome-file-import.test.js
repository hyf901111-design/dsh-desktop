import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { dialog, ipcMain } from 'electron'
import { KnowledgeContent } from '../src/main/knowledge/content'
import { installKnowledgeIpc } from '../src/main/knowledge/ipc'

vi.mock('electron', () => ({
  dialog: { showOpenDialog: vi.fn() }, ipcMain: { handle: vi.fn() }, nativeImage: {}, shell: {}
}))

it('imports the document chosen in the native dialog, or leaves the welcome page without creating a note on cancel', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'welcome-note-'))
  try {
    const path = join(dir, '访谈记录.md')
    await writeFile(path, '# 访谈要点')
    const mainFrame = { processId: 1, routingId: 1 }
    const window = { isDestroyed: () => false, webContents: { mainFrame } }
    const session = { id: 'imported', mode: 'notes' }
    const copySession = vi.fn(async () => session)
    installKnowledgeIpc({ window: () => window, identity: () => ({ owner: 'local', generation: 1 }),
      content: new KnowledgeContent(() => []), copySession })
    const handler = ipcMain.handle.mock.calls.find(([name]) => name === 'knowledge:request')[1]
    const request = (method, args) => handler({ sender: window.webContents, senderFrame: mainFrame }, method, args)
    const pick = () => request('open-file-in-editor', { pick: 'note', mode: 'notes', sessionId: 'origin' })

    dialog.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await pick()).toBeNull()
    expect(copySession).not.toHaveBeenCalled()
    dialog.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [path] })
    const selected = await pick()
    expect(selected.note).toEqual({ format: 'markdown', text: '# 访谈要点' })
    expect(dialog.showOpenDialog.mock.lastCall[1].filters[0].extensions).toEqual(expect.arrayContaining(['pdf', 'txt', 'docx', 'md', 'markdown']))
    const blocks = [{ id: 'heading', type: 'heading', content: '访谈要点' }]
    expect(await request('finish-note-file-import', { token: selected.token, blocks })).toEqual({ session })
    expect(copySession).toHaveBeenCalledExactlyOnceWith('local', expect.objectContaining({
      mode: 'notes', title: '访谈记录', note: expect.objectContaining({ blocks })
    }), 'origin', expect.any(Function), true)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it('finds exact named knowledge documents independently of the conversation working directory',async()=>{
 const mainFrame={processId:1,routingId:2}
 const window={isDestroyed:()=>false,webContents:{mainFrame}}
 const source={id:'8a9dd55d-7e3b-431b-9c1c-ad4e95bda136',name:'研发汇报.pptx',sessionTitle:'其他项目'}
 const shared={id:'a'.repeat(32),name:'阶段进展.pptx',received:{owner:'文档作者'}}
 const store={snapshot:vi.fn(async()=>({documents:[source]}))}
 const sharing={received:vi.fn(async()=>[shared])}
 const generatedWorkspace=vi.fn()
 installKnowledgeIpc({window:()=>window,identity:()=>({owner:'local',generation:1}), store,sharing,generatedWorkspace})
 const handler=ipcMain.handle.mock.calls.findLast(([name])=>name==='knowledge:request')[1]
 const find=name=>handler({sender:window.webContents,senderFrame:mainFrame},'find-preview-by-name',{name})
 expect(await find('研发汇报.PPTX')).toEqual([{id:source.id,name:source.name,detail:'其他项目'}])
 expect(sharing.received).not.toHaveBeenCalled()
 expect(await find('阶段进展.pptx')).toEqual([{id:shared.id,name:shared.name,detail:'文档作者'}])
 expect(await find('进展.pptx')).toEqual([])
 await expect(find('../阶段进展.pptx')).rejects.toThrow('文件名无效')
 expect(generatedWorkspace).not.toHaveBeenCalled()
})
