import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  RESEARCH_CANVAS_STORAGE_MAX_VALUE_LENGTH,
  lastWorkspaceModePrefix,
  ResearchCanvasStorage,
  researchCanvasStoragePath
} from '../src/main/state/research-canvas-storage'
import { registerPrivilegedMainWindowHandlers } from '../src/main/ipc-trust'

const temporaryDirectories: string[] = []

function temporaryUserData(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'sherlock-research-canvas-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('desktop Research canvas storage', () => {
  it('keeps each session panel layout in desktop storage across process restarts', () => {
    const directory = temporaryUserData()
    const storage = new ResearchCanvasStorage(directory)
    const open = JSON.stringify({ panelOpen: true, width: 385, splits: { active: 'conversation' } })
    const closed = JSON.stringify({ panelOpen: false, width: 340, splits: { active: 'files' } })
    expect(storage.setItem('dsh-sidebar:v1:session-a', open)).toBe(true)
    expect(storage.setItem('dsh-sidebar:v1:session-b', closed)).toBe(true)
    expect(storage.setItem('dsh-sidebar:v1:../bad', open)).toBe(false)
    expect(storage.setItem('dsh-sidebar:v1:session-a', 'x'.repeat(256 * 1024 + 1))).toBe(false)
    const restarted = new ResearchCanvasStorage(directory)
    expect(restarted.getItem('dsh-sidebar:v1:session-a')).toBe(open)
    expect(restarted.getItem('dsh-sidebar:v1:session-b')).toBe(closed)
  })
  it('persists the last rendered session mode across restart, independently for each owner', () => {
    const directory = temporaryUserData(), key = lastWorkspaceModePrefix + 'owner:session-a'
    const storage = new ResearchCanvasStorage(directory)
    expect(storage.setItem(key, 'app-factory')).toBe(true)
    expect(storage.setItem(key, 'chat')).toBe(true)
    expect(storage.setItem(key, 'pending')).toBe(false)
    const reopened = new ResearchCanvasStorage(directory)
    expect(reopened.getItem(key)).toBe('chat')
    expect(reopened.getItem(lastWorkspaceModePrefix + 'other:session-a')).toBeNull()
  })
  it.each(['report','workbench'])('persists a %s guide across reader restart while retaining its account boundary', kind => {
    const directory = temporaryUserData(), key = 'sherlock.home-guide.sessions.v1:account%3Areport-owner'
    const record = { version: 1, scope: 'account:report-owner', entries: [{ kind, sessionId: 'report-example', cwd: '/workspace/report-example', title: '研究报告示例', createdAt: 1 }] }
    const storage = new ResearchCanvasStorage(directory), value = JSON.stringify(record)
    expect(storage.setItem(key, value)).toBe(true)
    expect(new ResearchCanvasStorage(directory).getItem(key)).toBe(value)
    expect(storage.setItem(key, JSON.stringify({ ...record, scope: 'account:another' }))).toBe(false)
    expect(storage.setItem(key, JSON.stringify({ ...record, entries: [{ ...record.entries[0], kind: 'unknown-guide' }] }))).toBe(false)
    expect(new ResearchCanvasStorage(directory).getItem(key)).toBe(value)
  })
  it('persists an account-scoped guide registry and rejects malformed or cross-scope records', () => {
    const directory = temporaryUserData(), key = 'sherlock.home-guide.sessions.v1:account%3Aowner'
    const registry = { version: 1, scope: 'account:owner', entries: [{ kind: 'board', sessionId: 'example-board', cwd: '/workspace/example', title: '自选行情示例看板', createdAt: 1 }] }
    const storage = new ResearchCanvasStorage(directory), value = JSON.stringify(registry)
    expect(storage.setItem(key, value)).toBe(true)
    expect(new ResearchCanvasStorage(directory).getItem(key)).toBe(value)
    for (const bad of [null, {...registry, scope:'account:other'}, {...registry, version:2}, {...registry, extra:true}, {...registry, entries:[...registry.entries,...registry.entries]}, {...registry, entries:[{...registry.entries[0],kind:'unknown'}]}, {...registry, entries:[{...registry.entries[0],cwd:'relative'}]}]) expect(storage.setItem(key, JSON.stringify(bad))).toBe(false)
    expect(storage.getItem(key)).toBe(value)
    writeFileSync(researchCanvasStoragePath(directory,key), JSON.stringify({key,value:JSON.stringify({...registry,scope:'account:other'})}))
    expect(new ResearchCanvasStorage(directory).getItem(key)).toBeNull()
  })

  it('persists only supported per-session tabs and clears a deleted session preference', () => {
    const directory = temporaryUserData(), key = 'ework.session.view.v1:session-tab'
    const storage = new ResearchCanvasStorage(directory)
    for (const view of ['chat', 'research', 'notes', 'trajectory']) {
      expect(storage.setItem(key, view)).toBe(true)
      expect(new ResearchCanvasStorage(directory).getItem(key)).toBe(view)
    }
    for (const value of ['unknown', '{}', 'notes '.repeat(100)]) expect(storage.setItem(key, value)).toBe(false)
    expect(storage.getItem(key)).toBe('trajectory')
    expect(storage.setItem(key, '')).toBe(true)
    expect(new ResearchCanvasStorage(directory).getItem(key)).toBe('')
    const file = researchCanvasStoragePath(directory, key)
    writeFileSync(file, JSON.stringify({ key, value: 'unsupported' }))
    expect(new ResearchCanvasStorage(directory).getItem(key)).toBeNull()
  })
  it('persists user table widths across client ports and rejects invalid column preferences', () => {
    const userData = temporaryUserData(), key = 'ework.research.table-columns.v1:board:node:0:schema'
    const state = JSON.stringify({ widths: [180, 120, 90], manual: [true, false, false] })
    const storage = new ResearchCanvasStorage(userData)
    expect(storage.setItem(key, state)).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe(state)
    for (const value of ['{"widths":[20],"manual":[true]}', '{"widths":[120],"manual":[]}', '"wrong"', '{"widths":[120.5],"manual":[true]}']) expect(storage.setItem(key, value)).toBe(false)
    expect(storage.getItem(key)).toBe(state)
    expect(storage.setItem(key, 'null')).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe('null')
  })
  it('survives a new reader such as a Harness restart on a different port', () => {
    const userData = temporaryUserData()
    const key = 'sherlock.research.canvas.files.v1:session-1'
    const value = '[{"id":"file-1"}]'

    expect(new ResearchCanvasStorage(userData).getItem(key)).toBeNull()
    expect(new ResearchCanvasStorage(userData).setItem(key, value)).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe(value)
  })

  it('retains removed workbench panels across ports and merges an older writer', () => {
    const userData = temporaryUserData()
    const key = 'ework.research.workbench.removed.v1:research-session'
    const storage = new ResearchCanvasStorage(userData)
    const now = Date.now()
    const first = ['one', 'plan', now - 10]
    const second = ['two', 'plan', now]
    expect(storage.setItem(key, JSON.stringify([first]))).toBe(true)
    expect(storage.setItem(key, JSON.stringify([second, ['expired', 'plan', 1]]))).toBe(true)
    expect(storage.setItem(key, JSON.stringify([['one', 'plan', 'invalid']]))).toBe(false)
    expect(JSON.parse(new ResearchCanvasStorage(userData).getItem(key)!)).toEqual([first, second])
  })

  it('persists the durable Research-session engagement marker', () => {
    const userData = temporaryUserData()
    const key = 'sherlock.research.session-engaged.v1:session-research'

    expect(new ResearchCanvasStorage(userData).setItem(key, '1')).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe('1')
  })

  it('accepts the real board-scoped theme and arrange contracts across native storage restart', async () => {
    const { createWorkbenchStyleState } = await import(new URL('../scripts/lib/workbench-style-client.mjs', import.meta.url).href)
    const { createWorkbenchAutoArrangeState } = await import(new URL('../scripts/lib/workbench-auto-arrange.mjs', import.meta.url).href)
    const userData = temporaryUserData(), storage = new ResearchCanvasStorage(userData)
    for (const mode of ['enterprise', 'light', 'dark', 'openterminal']) {
      expect(createWorkbenchStyleState(storage, mode).set(mode, { scope: 'board' })).toBe(true)
      expect(createWorkbenchStyleState(new ResearchCanvasStorage(userData), mode).get()).toBe(mode)
    }
    const plan = { id: 'plan-1', panels: [{ nodeId: 'node-1' }] }
    const arrange = createWorkbenchAutoArrangeState(storage, 'board')
    expect(arrange.register(plan, new Set())).toBe(true)
    const snapshot = { artifacts: [{ id: 'node-1', workbenchId: 'plan-1', generationStatus: 'completed', containerSpec: {} }] }
    const restarted = createWorkbenchAutoArrangeState(new ResearchCanvasStorage(userData), 'board')
    expect(restarted.ready(snapshot)).toEqual(['plan-1'])
    restarted.consume(['plan-1'])
    expect(createWorkbenchAutoArrangeState(new ResearchCanvasStorage(userData), 'board').ready(snapshot)).toEqual([])
    const key = 'ework.research.presentation.v1:enterprise'
    for (const invalid of [{ version: 1, mode: 'enterprise', scope: 'global' }, { version: 1, mode: 'enterprise', scope: 'board', extra: true }]) {
      expect(storage.setItem(key, JSON.stringify(invalid))).toBe(false)
    }
    writeFileSync(researchCanvasStoragePath(userData, key), JSON.stringify({ key, value: '{"version":1,"mode":"invalid"}' }))
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBeNull()
  })

  it('persists independent board styles across a desktop restart', () => {
    const userData = temporaryUserData()
    const first = new ResearchCanvasStorage(userData)
    const lightKey = 'ework.research.presentation.v1:light-board'
    const enterpriseKey = 'ework.research.presentation.v1:enterprise-board'
    const light = JSON.stringify({ version: 1, mode: 'light' })
    const enterprise = JSON.stringify({ version: 1, mode: 'enterprise' })
    expect(first.setItem(lightKey, light)).toBe(true)
    expect(first.setItem(enterpriseKey, enterprise)).toBe(true)

    const restarted = new ResearchCanvasStorage(userData)
    expect(restarted.getItem(lightKey)).toBe(light)
    expect(restarted.getItem(enterpriseKey)).toBe(enterprise)
    expect(restarted.setItem(lightKey, JSON.stringify({ version: 1, mode: 'dark' })))
      .toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(enterpriseKey)).toBe(enterprise)
  })

  it('rejects invalid board styles without replacing the saved preference', () => {
    const storage = new ResearchCanvasStorage(temporaryUserData())
    const key = 'ework.research.presentation.v1:bounded-board'
    const valid = JSON.stringify({ version: 1, mode: 'dark' })
    expect(storage.setItem(key, valid)).toBe(true)
    for (const value of [
      'not json', 'null', '[]', 'x'.repeat(129),
      JSON.stringify({ version: 2, mode: 'light' }),
      JSON.stringify({ version: 1, mode: 'unknown' }),
      JSON.stringify({ version: 1, mode: 'light', theme: 'dark' })
    ]) {
      expect(storage.setItem(key, value)).toBe(false)
      expect(storage.getItem(key)).toBe(valid)
    }
  })

  it('persists the global Bloomberg trial across restarts without rewriting each board style', () => {
    const userData = temporaryUserData(), key = 'ework.research.openterminal-trial.v1'
    const original = new ResearchCanvasStorage(userData), boardKey = 'ework.research.presentation.v1:trial-board'
    const dark = JSON.stringify({ version: 1, mode: 'dark' })
    expect(original.setItem(boardKey, dark)).toBe(true)
    expect(original.setItem(key, 'enabled')).toBe(true)
    const restarted = new ResearchCanvasStorage(userData)
    expect(restarted.getItem(key)).toBe('enabled'); expect(restarted.getItem(boardKey)).toBe(dark)
    for (const value of ['true', 'false', '', 'enabled-extra', '{}']) expect(restarted.setItem(key, value)).toBe(false)
    expect(restarted.setItem(key + ':other', 'enabled')).toBe(false)
    expect(restarted.getItem(key)).toBe('enabled')
    expect(restarted.setItem(key, 'disabled')).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe('disabled')
  })

  it('persists the bounded canvas viewport across a desktop storage restart', () => {
    const userData = temporaryUserData()
    const key = 'sherlock.research.canvas.viewport.v1:fund-board'
    const value = JSON.stringify({ x: 96, y: 100, scale: 0.85 })
    expect(new ResearchCanvasStorage(userData).setItem(key, value)).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe(value)
    expect(new ResearchCanvasStorage(userData).setItem(key, 'x'.repeat(257))).toBe(false)
  })

  it('persists the preview revocation outbox through production IPC and a storage restart', () => {
    const userData = temporaryUserData()
    const key = 'sherlock.research.canvas.preview-revocations.v1:session-restart'
    const value = '["orphan-node"]'
    const webContents = { mainFrame: { processId: 7, routingId: 41 } }
    const window = { isDestroyed: () => false, webContents }
    const event = () => ({
      sender: webContents,
      senderFrame: { processId: 7, routingId: 41 },
      returnValue: undefined as unknown
    })
    const register = (storage: ResearchCanvasStorage) => {
      const handlers = new Map<string, (value: ReturnType<typeof event>, ...args: unknown[]) => void>()
      registerPrivilegedMainWindowHandlers({
        ipcMain: {
          removeHandler() {},
          removeAllListeners() {},
          handle() {},
          on(channel, handler) { handlers.set(channel, handler) }
        },
        getMainWindow: () => window,
        showHarnessLog() {},
        async openDirectory() { return null },
        showItemInFolder() { return { ok: false } },
        async researchFilesAvailable() { return [] },
        researchCanvasStorageGet: (storageKey) => storage.getItem(storageKey),
        researchCanvasStorageSet: (storageKey, storageValue) =>
          storage.setItem(storageKey, storageValue)
      })
      return handlers
    }

    const firstHandlers = register(new ResearchCanvasStorage(userData))
    const setEvent = event()
    firstHandlers.get('research:canvas-storage:set')?.(setEvent, key, value)
    expect(setEvent.returnValue).toBe(true)

    const restartedHandlers = register(new ResearchCanvasStorage(userData))
    const getEvent = event()
    restartedHandlers.get('research:canvas-storage:get')?.(getEvent, key)
    expect(getEvent.returnValue).toBe(value)

    const collection = 'sherlock.research.canvas.artifacts.v1:session-restart'
    const get = restartedHandlers.get('research:canvas-storage:get')!
    const set = restartedHandlers.get('research:canvas-storage:set')!
    get(getEvent, collection, 'has-nodes')
    expect(getEvent.returnValue).toBeNull()
    set(setEvent, collection, '[{"id":"restored"}]')
    get(getEvent, collection, 'has-nodes')
    expect(getEvent.returnValue).toBe(true)
    set(setEvent, collection, '[]')
    get(getEvent, collection, 'has-nodes')
    expect(getEvent.returnValue).toBe(false)
    get(getEvent, key, 'has-nodes')
    expect(getEvent.returnValue).toBeNull()
    const subframe = {...event(),senderFrame:{processId:7,routingId:42}}
    get(subframe, collection, 'has-nodes')
    expect(subframe.returnValue).toBeNull()
  })

  it('keeps only bounded Research-owned keys and values', () => {
    const userData = temporaryUserData()
    const storage = new ResearchCanvasStorage(userData)
    const validKey = 'sherlock.research.canvas.selection.v1:session-2'

    expect(storage.setItem('unrelated:key', '{}')).toBe(false)
    expect(storage.setItem(validKey, 'x'.repeat(RESEARCH_CANVAS_STORAGE_MAX_VALUE_LENGTH + 1)))
      .toBe(false)
    expect(storage.getItem('unrelated:key')).toBeNull()
    expect(storage.getItem(validKey)).toBeNull()
  })

  it('accepts the aggregate artifact capacity without allowing unbounded values', () => {
    const userData = temporaryUserData()
    const storage = new ResearchCanvasStorage(userData)
    const key = 'sherlock.research.canvas.artifacts.v1:capacity'
    const value = 'x'.repeat(RESEARCH_CANVAS_STORAGE_MAX_VALUE_LENGTH)

    expect(storage.setItem(key, value)).toBe(true)
    expect(new ResearchCanvasStorage(userData).getItem(key)).toBe(value)
    expect(storage.setItem(key, `${value}x`)).toBe(false)
  })

  it('ignores malformed persisted state without exposing arbitrary values', () => {
    const userData = temporaryUserData()
    const key = 'sherlock.research.canvas.artifacts.v1:session-3'
    const filePath = researchCanvasStoragePath(userData, key)
    mkdirSync(path.dirname(filePath), { recursive: true })
    writeFileSync(filePath, JSON.stringify({ key: 'unrelated:key', value: 'private' }))

    const storage = new ResearchCanvasStorage(userData)
    expect(storage.getItem('unrelated:key')).toBeNull()
    expect(storage.getItem(key)).toBeNull()
    expect(JSON.parse(readFileSync(filePath, 'utf8'))).toEqual({
      key: 'unrelated:key', value: 'private'
    })
  })
})

it('preserves all 101 guide histories across a fresh storage instance while enforcing the existing byte and schema boundaries',()=>{
 const directory=temporaryUserData(),key='sherlock.home-guide.sessions.v1:account%3Acapacity',entries=Array.from({length:101},(_,i)=>({kind:'board',sessionId:'retained-'+i,cwd:'/workspace/retained-'+i,title:'自选行情示例看板（演示案例）',createdAt:i+1})),record={version:1,scope:'account:capacity',entries},storage=new ResearchCanvasStorage(directory),value=JSON.stringify(record)
 expect(storage.setItem(key,value)).toBe(true);expect(JSON.parse(new ResearchCanvasStorage(directory).getItem(key)!).entries).toEqual(entries)
 expect(storage.setItem(key,JSON.stringify({...record,entries:[...entries,entries[0]]}))).toBe(false);expect(storage.setItem(key,value+' '.repeat(RESEARCH_CANVAS_STORAGE_MAX_VALUE_LENGTH))).toBe(false);expect(new ResearchCanvasStorage(directory).getItem(key)).toBe(value)
})
