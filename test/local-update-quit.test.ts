import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { createQuitDisposers, finishQuitCleanup, releaseQuitService } from '../src/main/quit-cleanup'

// Execute the actual index.ts before-quit registration; do not bootstrap Electron/services.
const source = readFileSync('src/main/index.ts', 'utf8')
const start = source.indexOf("  app.once('will-quit', () => disposeResearchBoardsHandlers?.())")
const end = source.indexOf('\n  })', start)
if (start < 0 || end < 0) throw Error('Main before-quit registration boundary missing')
const registration = source.slice(start, end + '\n  })'.length)
function setup(stopUpdateManager: () => Promise<void>, withRuntime = true) {
  let handler!: (event: {preventDefault(): void}) => void
  const events = new EventEmitter()
  const app = {on: (_event: string, callback: typeof handler) => { handler = callback }, once:events.once.bind(events), quit: vi.fn()}
  const warn = vi.fn(), noop = () => {}
  const bindings = {
    app, finishQuitCleanup, releaseQuitService, stopUpdateManager, profileInstall: undefined, profileAbort: undefined,
    runtime: withRuntime ? { stop: async () => {} } : undefined,
    localSearchRuntime: undefined, researchContextBridge: undefined,
    disposeResearchBoardsHandlers: vi.fn(), researchBoardsService: {stop:vi.fn()},
    stopIntegrationIdentity: noop, accountService: undefined, scheduledRunner: undefined,
    researchVoiceController: { dispose: noop },
    stopHarnessThemePreferenceSync: noop, disposeResearchContextHandlers: noop,
    flushImageFactoryCanvases: undefined, flushResearchNativeWeb: undefined,
    componentDataService: undefined, noteComponentDataService: undefined,
    integrationService: undefined, integrationEndpoint: undefined, memoryEndpoint: undefined,
    memoryService: undefined, desktopComputer: undefined, console: { warn }
  }
  new Function(...Object.keys(bindings), 'let quitting = false;\n' + registration)(...Object.values(bindings))
  return {app,handler,warn,events,boards:bindings.researchBoardsService,disposeBoards:bindings.disposeResearchBoardsHandlers}
}
afterEach(()=>vi.useRealTimers())
it.each([true,false])('waits for update cancellation/cache cleanup in the real main handler (runtime=%s)',async(withRuntime)=>{
  vi.useFakeTimers()
  let done!:()=>void
  const stop=vi.fn(()=>new Promise<void>(resolve=>{done=resolve}))
  const {app,handler}=setup(stop,withRuntime),event={preventDefault:vi.fn()}
  handler(event);await vi.advanceTimersByTimeAsync(0)
  expect(event.preventDefault).toHaveBeenCalledOnce();expect(stop).toHaveBeenCalledOnce();expect(app.quit).not.toHaveBeenCalled()
  done();await vi.advanceTimersByTimeAsync(0);expect(app.quit).toHaveBeenCalledOnce()
  handler(event);await vi.advanceTimersByTimeAsync(0);expect(stop).toHaveBeenCalledOnce()
})
it('bounds a stuck update cleanup by the existing 15 second main quit deadline',async()=>{
  vi.useFakeTimers()
  const {app,handler,warn}=setup(()=>new Promise(()=>{}))
  handler({preventDefault:vi.fn()});await vi.advanceTimersByTimeAsync(14_999);expect(app.quit).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1);expect(app.quit).toHaveBeenCalledOnce();expect(warn).toHaveBeenCalledWith('[shutdown]',expect.stringContaining('timed out'))
})

it('keeps shared-session queries available and blocks another quit until the first save finishes',async()=>{
  vi.useFakeTimers()
  let finish!:()=>void
  const {app,handler,events,boards,disposeBoards}=setup(()=>new Promise<void>(resolve=>{finish=resolve}))
  const first={preventDefault:vi.fn()},again={preventDefault:vi.fn()},ready={preventDefault:vi.fn()}
  handler(first)
  await vi.advanceTimersByTimeAsync(0)
  handler(again)
  expect(first.preventDefault).toHaveBeenCalledOnce()
  expect(again.preventDefault).toHaveBeenCalledOnce()
  expect(boards.stop).toHaveBeenCalledOnce()
  expect(disposeBoards).not.toHaveBeenCalled()
  expect(app.quit).not.toHaveBeenCalled()
  finish()
  await vi.advanceTimersByTimeAsync(0)
  expect(app.quit).toHaveBeenCalledOnce()
  handler(ready)
  expect(ready.preventDefault).not.toHaveBeenCalled()
  expect(boards.stop).toHaveBeenCalledOnce()
  expect(disposeBoards).not.toHaveBeenCalled()
  events.emit('will-quit')
  events.emit('will-quit')
  expect(disposeBoards).toHaveBeenCalledOnce()
})

it('releases every service once with one listener, including late startup and failed cleanup',async()=>{
  const events=new EventEmitter(),warn=vi.fn(),order:number[]=[]
  const onQuit=createQuitDisposers(events,warn)
  for(let i=0;i<20;i++)onQuit(()=>{
    order.push(i)
    if(i===4)throw Error('sync disposal')
    if(i===6)return Promise.reject(Error('async disposal'))
  })
  expect(events.listenerCount('before-quit')).toBe(1)
  events.emit('before-quit')
  events.emit('before-quit')
  onQuit(()=>order.push(20))
  await Promise.resolve()
  expect(order).toEqual(Array.from({length:21},(_,i)=>i))
  expect(warn).toHaveBeenCalledTimes(2)
  expect(events.listenerCount('before-quit')).toBe(0)
})

it('continues pending saves if an early service throws while closing', async () => {
  vi.useFakeTimers()
  const stop = vi.fn(async () => {})
  const { app, handler, warn, boards } = setup(stop)
  boards.stop.mockImplementation(() => { throw Error('failed early teardown') })
  handler({ preventDefault: vi.fn() })
  await vi.advanceTimersByTimeAsync(0)
  expect(warn).toHaveBeenCalledOnce()
  expect(stop).toHaveBeenCalledOnce()
  expect(app.quit).toHaveBeenCalledOnce()
})
