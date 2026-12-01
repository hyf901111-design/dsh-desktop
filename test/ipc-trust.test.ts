import { describe, expect, it, vi } from 'vitest'
import {
  assertTrustedMainWindowEvent,
  isTrustedMainWindowEvent,
  registerPrivilegedMainWindowHandlers
} from '../src/main/ipc-trust'

function trustedFixture() {
  const webContents = { mainFrame: { processId: 7, routingId: 41 } }
  const window = {
    isDestroyed: () => false,
    webContents
  }
  return { webContents, window }
}

describe('main-window IPC trust', () => {
  it('accepts a new WebFrameMain wrapper for the same routed main frame', () => {
    const { webContents, window } = trustedFixture()

    expect(isTrustedMainWindowEvent({
      sender: webContents,
      senderFrame: { processId: 7, routingId: 41 }
    }, window)).toBe(true)
  })

  it('rejects subframes, other webContents, missing frames, and destroyed windows', () => {
    const { webContents, window } = trustedFixture()

    expect(isTrustedMainWindowEvent({
      sender: webContents,
      senderFrame: { processId: 7, routingId: 42 }
    }, window)).toBe(false)
    expect(isTrustedMainWindowEvent({
      sender: {},
      senderFrame: { processId: 7, routingId: 41 }
    }, window)).toBe(false)
    expect(isTrustedMainWindowEvent({
      sender: webContents,
      senderFrame: null
    }, window)).toBe(false)
    expect(isTrustedMainWindowEvent({
      sender: webContents,
      senderFrame: { processId: 7, routingId: 41 }
    }, {
      ...window,
      isDestroyed: () => true
    })).toBe(false)
  })

  it('prevents a child frame from reaching a privileged handler', () => {
    const { webContents, window } = trustedFixture()
    const childEvent = {
      sender: webContents,
      senderFrame: { processId: 7, routingId: 42 }
    }

    expect(() => assertTrustedMainWindowEvent(childEvent, window)).toThrow(
      'main EWork Odyssey window'
    )
  })

  it('rejects child frames through the production privileged handler registration', async () => {
    const { webContents, window } = trustedFixture()
    const childEvent = {
      sender: webContents,
      senderFrame: { processId: 7, routingId: 42 }
    }
    const invokeHandlers = new Map<
      string,
      (event: typeof childEvent, ...args: unknown[]) => unknown
    >()
    type SyncEvent = typeof childEvent & { returnValue: unknown }
    const syncHandlers = new Map<
      string,
      (event: SyncEvent, ...args: unknown[]) => void
    >()
    const ipcMain = {
      removeHandler: vi.fn(),
      removeAllListeners: vi.fn(),
      handle: (
        channel: string,
        handler: (event: typeof childEvent, ...args: unknown[]) => unknown
      ) => invokeHandlers.set(channel, handler),
      on: (
        channel: string,
        handler: (event: SyncEvent, ...args: unknown[]) => void
      ) => syncHandlers.set(channel, handler)
    }
    const dependencies = {
      showHarnessLog: vi.fn(),
      openDirectory: vi.fn(async () => '/workspace'),
      showItemInFolder: vi.fn(() => ({ ok: true })),
      researchFilesAvailable: vi.fn(async () => [true]),
      researchCanvasStorageGet: vi.fn(() => 'stored'),
      researchCanvasStorageSet: vi.fn(() => true),
      onStorageReadRejected: vi.fn(),
      onStorageWriteRejected: vi.fn()
    }
    registerPrivilegedMainWindowHandlers({
      ipcMain,
      getMainWindow: () => window,
      ...dependencies
    })

    for (const [channel, args] of [
      ['harness:show-log', []],
      ['directory-picker:open', []],
      ['filesystem:show-item-in-folder', ['/workspace/report.pdf']],
      ['research:files-available', [['/workspace/report.pdf']]]
    ] as const) {
      const handler = invokeHandlers.get(channel)
      expect(handler, channel).toBeTypeOf('function')
      await expect(Promise.resolve().then(() => handler?.(childEvent, ...args))).rejects.toThrow(
        'main EWork Odyssey window'
      )
    }

    for (const [channel, rejectedValue] of [
      ['research:canvas-storage:get', null],
      ['research:canvas-storage:missing-sessions', []],
      ['research:canvas-storage:sidebar-projections', null],
      ['research:canvas-storage:set', false]
    ] as const) {
      const event = {
        sender: webContents,
        senderFrame: { processId: 7, routingId: 42 },
        returnValue: undefined as unknown
      }
      const handler = syncHandlers.get(channel)
      expect(handler, channel).toBeTypeOf('function')
      handler?.(event)
      expect(event.returnValue, channel).toEqual(rejectedValue)
    }

    expect(dependencies.showHarnessLog).not.toHaveBeenCalled()
    expect(dependencies.openDirectory).not.toHaveBeenCalled()
    expect(dependencies.showItemInFolder).not.toHaveBeenCalled()
    expect(dependencies.researchFilesAvailable).not.toHaveBeenCalled()
    expect(dependencies.researchCanvasStorageGet).not.toHaveBeenCalled()
    expect(dependencies.researchCanvasStorageSet).not.toHaveBeenCalled()
    const getMissing = syncHandlers.get('research:canvas-storage:missing-sessions')!
    const project=vi.fn((id:string):[boolean,string,false]=>[false,id,false])
    const ownFrame = { sender: webContents, senderFrame: webContents.mainFrame, returnValue: undefined as unknown }
    for (const invalid of [null, ['bad/id'], Array(257).fill('id')]) {
      getMissing(ownFrame, invalid)
      expect(ownFrame.returnValue).toEqual([])
    }
    expect(dependencies.researchCanvasStorageGet).not.toHaveBeenCalled()
    const read = vi.fn((key: string) => key.endsWith(':shared') ? '0' :
      key.includes('canvas.files') && key.endsWith(':used') ? '[]' : null)
    registerPrivilegedMainWindowHandlers({ ...dependencies, ipcMain, getMainWindow: () => window, researchCanvasStorageGet: read })
    syncHandlers.get('research:canvas-storage:missing-sessions')!(ownFrame, ['missing', 'shared', 'used'])
    expect(ownFrame.returnValue).toEqual(['missing'])
    expect(read.mock.calls.some(([key]) => key.includes('canvas.') && key.endsWith(':shared'))).toBe(false)
    registerPrivilegedMainWindowHandlers({ ...dependencies, ipcMain, getMainWindow: () => window, researchSidebarProjection:project })
    const projections=syncHandlers.get('research:canvas-storage:sidebar-projections')!
    for(const invalid of [null,['bad/id'],Array(257).fill('id')]){
      projections(ownFrame,invalid)
      expect(ownFrame.returnValue).toBeNull()
    }
    projections({...ownFrame,senderFrame:{processId:7,routingId:42}}, ['protected'])
    expect(project).not.toHaveBeenCalled()
    projections(ownFrame,['one','two'])
    expect(ownFrame.returnValue).toEqual([[false,'one',false],[false,'two',false]])
  })
})
