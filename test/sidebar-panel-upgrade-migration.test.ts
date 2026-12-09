import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ClassicLevel } from 'classic-level'
import { expect, it } from 'vitest'
import { ResearchCanvasStorage } from '../src/main/state/research-canvas-storage'
import { migrateLegacySidebarPanels } from '../src/main/state/sidebar-panel-upgrade-migration'

const key = (id: string) => `dsh-sidebar:v1:${id}`
const panel = (open: boolean, tab: string) => JSON.stringify({
  panelOpen: open, width: 360, activePane: 'right-pane', nextTerminal: 1, expanded: [],
  splits: { kind: 'leaf', id: 'right-pane', tabs: [{ id: tab, type: 'editor' }], active: tab }
})

it('imports a previous port before first render and preserves the latest saved tab and explicit collapse', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sidebar-upgrade-'))
  const directory = join(root, 'Local Storage', 'leveldb')
  await mkdir(directory, { recursive: true })
  const db = new ClassicLevel<Buffer, Buffer>(directory, { keyEncoding: 'buffer', valueEncoding: 'buffer' })
  const put = (name: string, bytes: Buffer) => db.put(Buffer.from(name), bytes)
  const old = 'http://127.0.0.1:51700', later = 'http://127.0.0.1:52900', foreign = 'https://example.test'
  const storePanel = (origin: string, id: string, state: string, wide = false) => put(
    `_${origin}\0\x01${key(id)}`, Buffer.concat([Buffer.from([wide ? 0 : 1]), Buffer.from(state, wide ? 'utf16le' : 'latin1')])
  )
  const storedImage = panel(true, '图像'), storedApp = panel(true, '文件'), storedClosed = panel(false, '对话')
  const storedCurrent = panel(false, 'tasks')
  try {
    await put('VERSION', Buffer.from('1'))
    await put(`META:${old}`, Buffer.from([8, 10]))
    await put(`META:${later}`, Buffer.from([8, 20]))
    await put(`META:${foreign}`, Buffer.from([8, 30]))
    await storePanel(old, 'image', storedImage, true)
    await storePanel(old, 'application', panel(false, 'chat'))
    await storePanel(later, 'application', storedApp, true)
    await storePanel(old, 'notes', panel(true, 'chat'))
    await storePanel(later, 'notes', storedClosed, true)
    await storePanel(later, 'current', panel(true, 'files'))
    await storePanel(foreign, 'foreign', panel(true, 'chat'))
    await storePanel(later, '../invalid', panel(true, 'chat'))
    await storePanel(later, 'invalid', '{"panelOpen":true}')
    await put(`_${later}\0\x01unrelated`, Buffer.from([1, 4]))
    await db.close()
    const previousManifest = await readFile(join(directory, 'CURRENT'))
    const target = new ResearchCanvasStorage(root)
    expect(target.setItem(key('current'), storedCurrent)).toBe(true)
    expect(await migrateLegacySidebarPanels(root, target)).toBe(3)

    const restarted = new ResearchCanvasStorage(root)
    expect(restarted.getItem(key('image'))).toBe(storedImage)
    expect(restarted.getItem(key('application'))).toBe(storedApp)
    expect(restarted.getItem(key('notes'))).toBe(storedClosed)
    expect(restarted.getItem(key('current'))).toBe(storedCurrent)
    for (const id of ['foreign', '../invalid', 'invalid']) expect(restarted.getItem(key(id))).toBeNull()
    expect(restarted.setItem(key('image'), storedClosed)).toBe(true)
    expect(await migrateLegacySidebarPanels(root, restarted)).toBe(0)
    expect(restarted.getItem(key('image'))).toBe(storedClosed)
    expect(await readFile(join(directory, 'CURRENT'))).toEqual(previousManifest)
  } finally {
    await db.close()
    await rm(root, { recursive: true, force: true })
  }
})
