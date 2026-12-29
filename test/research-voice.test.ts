import { randomInt } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { streamChoicePrefix } from '../src/main/quick-command/interface-activation'
import { CommandController, type PlanNavigation } from '../src/main/quick-command/controller'
import { completedViewGuard,unfinishedViewGuard } from '../src/main/quick-command/interface-speech'
import { confirmedTranscript } from '../src/main/quick-command/voice-intent'
import { disputedListSearch, disputedBoxSearch } from '../src/main/quick-command/interface-search'
import type { HostedVoiceEvent } from '../src/main/hosted-composer-voice'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResearchVoiceController, registerResearchVoiceHandlers } from '../src/main/state/research-voice'
import { CommandQuotation } from '../src/main/state/command-quotation'
import { createResearchVoiceBridge } from '../src/preload/research-voice'
import type { ResearchVoiceEvent, ResearchVoiceNativeEvent } from '../src/shared/research-voice'

class FakeWindow extends EventEmitter {
  focused = true
  destroyed = false
  delivered: ResearchVoiceEvent[] = []
  private contents = Object.assign(new EventEmitter(), {
    mainFrame: { processId: 1, routingId: 2 },
    isDestroyed: () => this.destroyed,
    send: (_channel: string, event: ResearchVoiceEvent) => this.delivered.push(event)
  })
  get webContents() {
    if (this.destroyed) throw new TypeError('Object has been destroyed')
    return this.contents
  }
  isFocused() { return this.focused }
  isDestroyed() { return this.destroyed }
  blur() { this.focused = false; this.emit('blur') }
  focus() { this.focused = true; this.emit('focus') }
}

const cleanup: Array<() => void> = []
afterEach(() => { cleanup.splice(0).reverse().forEach((fn) => fn()); vi.useRealTimers() })
function setup(platform: NodeJS.Platform = 'darwin', options = {}) {
  const window = new FakeWindow()
  let mainWindow = window
  let callback!: (event: ResearchVoiceNativeEvent) => void
  let currentRequest = ''
  let loadFailure: Error | undefined
  const calls: Array<[string, ...unknown[]]> = []
  const native = {
    init: (cb: typeof callback) => { callback = cb; calls.push(['init']) },
    setEnabled: (enabled: boolean) => { calls.push(['enabled', enabled]) },
    start: (requestId: string, locale: string) => { currentRequest = requestId; calls.push(['start', requestId, locale]) },
    stop: (requestId: string) => { calls.push(['stop', requestId]) },
    cancel: (requestId: string) => { calls.push(['cancel', requestId]) },
    dispose: () => { calls.push(['dispose']) }
  }
  const load = () => { if (loadFailure) throw loadFailure; return native }
  const controller = new ResearchVoiceController({ getMainWindow: () => mainWindow, platform, loadNative: load, loadLinux: load, loadWindows: load, ...options })
  controller.attachWindow(window)
  const handlers = new Map<string, (...args: any[]) => any>()
  const disposeHandlers = registerResearchVoiceHandlers({
    ipcMain: { handle: (channel, handler) => { handlers.set(channel, handler) }, removeHandler: (channel) => { handlers.delete(channel) } },
    getMainWindow: () => mainWindow,
    controller
  })
  cleanup.push(() => { disposeHandlers(); controller.dispose() })
  const invoke = (name: string, value: unknown, frame = window.webContents.mainFrame) => handlers.get(`research:voice:${name}`)!({ sender: window.webContents, senderFrame: frame }, value)
  const emit = (event: Record<string, unknown>) => callback({ requestId: currentRequest, ...event } as ResearchVoiceNativeEvent)
  const replaceWindow = () => { mainWindow = new FakeWindow(); controller.attachWindow(mainWindow); return mainWindow }
  return { window, calls, native, controller, handlers, invoke, emit, replaceWindow, failLoad: (error: Error) => { loadFailure = error }, request: () => currentRequest }
}
const active = { sessionId: 'research-a', active: true }
const request = { sessionId: 'research-a', requestId: 'recording-a' }
const composer = { sessionId: 'composer-a', requestId: 'dictation-a' }

describe('Siren signed-in online-only phrase',()=>{
  function single(){
    const account=new AbortController()
    let receive!:(e:HostedVoiceEvent)=>void
    const local=vi.fn(()=>{throw Error('unexpected local reader')})
    const writes:number[]=[]
    const close=vi.fn(),finish=vi.fn()
    const events:ResearchVoiceEvent[]=[]
    const open=vi.fn(async(_signal:AbortSignal,sink:typeof receive)=>{
      receive=sink
      return {close,finish,write:(pcm:Uint8Array)=>writes.push(pcm.length)}
    })
    const f=setup('darwin',{commandSession:()=>account.signal,openComposerCloud:open,createCommandReader:local})
    const startOnline=vi.fn((id:string)=>f.calls.push(['startOnline',id]))
    const start=()=>f.controller.startOnlineCommand(request,e=>events.push(e))
    const begin=()=>{
      Object.assign(f.native,{startOnline})
      expect(start()).toEqual({ok:true,source:'cloud'})
      const id=startOnline.mock.calls.at(-1)![0]
      expect(id).toMatch(/^command-online-/)
      const send=(e:Record<string,unknown>)=>f.emit({...e,requestId:id})
      send({type:'state',state:'listening'})
      return send
    }
    return {...f,events,begin,start,account,local,close,finish,open,writes,heard:(e:HostedVoiceEvent)=>receive(e)}
  }
  it('releases online capture if permission never resolves and ignores a late authorization on retry',async()=>{
    vi.useFakeTimers()
    const f=single()
    const nativeStart=vi.fn<(id:string)=>void>()
    Object.assign(f.native,{startOnline:nativeStart})
    expect(f.start().ok).toBe(true)
    const first=nativeStart.mock.calls[0]![0]
    await vi.advanceTimersByTimeAsync(59_999)
    expect(f.events.at(-1)).toMatchObject({type:'state',state:'authorizing'})
    f.emit({type:'state',requestId:first,state:'authorizing'})
    await vi.advanceTimersByTimeAsync(2)
    expect(f.events.at(-1)).toMatchObject({type:'error',message:expect.stringContaining('权限')})
    expect(f.calls.filter(x=>x[0]==='cancel')).toEqual([['cancel',first]])
    expect(f.open).not.toHaveBeenCalled()
    const send=f.begin()
    const size=f.events.length
    f.emit({type:'state',requestId:first,state:'listening'})
    f.emit({type:'command-end',requestId:first,commandPcm:new Uint8Array(1200)})
    expect(f.events.length).toBe(size)
    expect(f.open).toHaveBeenCalledOnce()
    send({type:'command-end',commandPcm:new Uint8Array(1800)})
    await vi.advanceTimersByTimeAsync(0)
    f.heard({type:'final',text:'打开笔记'})
    await vi.advanceTimersByTimeAsync(60_001)
    expect(f.events.at(-1)).toMatchObject({type:'final',text:'打开笔记'})
    expect(f.events.filter(e=>e.type==='error')).toHaveLength(1)
    expect(f.local).not.toHaveBeenCalled()
  })
  it('bounds an online partial even when the native end never arrives after an early server final',async()=>{
    vi.useFakeTimers()
    const f=single(),send=f.begin()
    send({type:'command-frame',commandPcm:new Uint8Array(2200)})
    await vi.advanceTimersByTimeAsync(0)
    f.heard({type:'partial',text:'帮我打开'})
    send({type:'command-frame',commandPcm:new Uint8Array(3000),quietAfterSample:3200})
    await vi.advanceTimersByTimeAsync(0)
    f.heard({type:'final',text:'打开工作首页'})
    await vi.advanceTimersByTimeAsync(25_001)
    expect(f.events.at(-1)).toMatchObject({type:'error'})
    send({type:'command-end'})
    expect(f.events.some(e=>e.type==='final')).toBe(false)
    f.begin()
    expect(f.open).toHaveBeenCalledTimes(2)
    expect(f.local).not.toHaveBeenCalled()
  })
  it('checks the current renderer again before opening an online continuation',async()=>{
    vi.useFakeTimers()
    const f=single(),send=f.begin()
    send({type:'command-frame',commandPcm:new Uint8Array(2400)})
    await vi.advanceTimersByTimeAsync(0)
    f.heard({type:'partial',text:'先到'})
    send({type:'command-frame',commandPcm:new Uint8Array(3600),quietAfterSample:3000})
    await vi.advanceTimersByTimeAsync(0)
    send({type:'command-frame',commandPcm:new Uint8Array(3800)})
    // The resumed audio is waiting for the first cloud session to close.
    f.window.webContents.mainFrame.routingId++
    f.heard({type:'final',text:'先到定时任务'})
    await vi.advanceTimersByTimeAsync(1)
    expect(f.open).toHaveBeenCalledOnce()
    expect(f.events.some(e=>e.type==='final')).toBe(false)
    expect(f.local).not.toHaveBeenCalled()
  })
  it('requires the new microphone capability and a live account without falling back',()=>{
    const f=single()
    expect(f.start().ok).toBe(false)
    Object.assign(f.native,{startOnline:()=>{throw Error('must not start')}})
    f.account.abort()
    expect(f.start().ok).toBe(false)
    expect(f.calls.some(([name])=>name==='start'||name==='startOnline')).toBe(false)
    expect(f.open).not.toHaveBeenCalled()
    expect(f.local).not.toHaveBeenCalled()
  })
  it('only accepts an authenticated terminal after the complete audio and discards the local path',async()=>{
    const f=single()
    const send=f.begin()
    expect(f.controller.startCommand(composer,()=>{}).ok).toBe(false)
    expect(f.controller.allowsComposerMicrophone(f.window)).toBe(false)
    send({type:'command-frame',commandPcm:new Uint8Array(3200)})
    await vi.waitFor(()=>expect(f.writes).toEqual([3200]))
    f.heard({type:'partial',text:'打开'})
    expect(f.events.at(-1)).toMatchObject({type:'partial',source:'cloud',text:'打开'})
    send({type:'command-end',commandPcm:new Uint8Array(1060)})
    await vi.waitFor(()=>expect(f.finish).toHaveBeenCalledOnce())
    expect(f.writes).toEqual([3200,1060])
    expect(f.events.at(-1)).toMatchObject({type:'state',state:'transcribing'})
    f.heard({type:'final',text:'打开插件中心'})
    await vi.waitFor(()=>expect(f.events.at(-1)).toMatchObject({type:'final',text:'打开插件中心'}))
    expect(f.events.some(e=>'commandPcm'in e||e.type==='utterance')).toBe(false)
    expect(f.local).not.toHaveBeenCalled()
    expect(f.calls.some(([name])=>name==='start')).toBe(false)
    expect(f.close).toHaveBeenCalled()
  })
  it.each([false,true])('checks current PCM silence when the first useful partial arrives late, resumed=%s',async resumed=>{
    const f=single(),send=f.begin()
    const mark={quietAfterSample:4000,commandPcm:new Uint8Array(2800)}
    send({type:'command-frame',...mark})
    await vi.waitFor(()=>expect(f.writes).toEqual([2800]))
    if(resumed)send({type:'command-frame',commandPcm:new Uint8Array(1800)})
    f.heard({type:'partial',text:'打开知识库'})
    if(resumed){
      await vi.waitFor(()=>expect(f.writes).toEqual([2800,1800]))
      expect(f.finish).not.toHaveBeenCalled()
      mark.quietAfterSample+=9000
      send({type:'command-frame',...mark})
    }
    await vi.waitFor(()=>expect(f.finish).toHaveBeenCalledOnce())
    f.heard({type:'final',text:resumed?'打开知识库，算了':'打开知识库'})
    await Promise.resolve()
    expect(f.events.some(e=>e.type==='final')).toBe(false)
    send({type:'command-end',...mark})
    await vi.waitFor(()=>expect(f.events.at(-1)).toMatchObject({type:'final',text:resumed?'打开知识库，算了':'打开知识库'}))
    expect(f.open).toHaveBeenCalledOnce()
    expect(f.local).not.toHaveBeenCalled()
  })
  it('keeps the original connection through a hesitant opening without a usable online preview',async()=>{
    for(const filler of ['', '诶，', '啊。']){
      const f=single(), send=f.begin()
      send({type:'command-frame',commandPcm:new Uint8Array(2900)})
      await vi.waitFor(()=>expect(f.writes).toEqual([2900]))
      if(filler)f.heard({type:'partial',text:filler})
      send({type:'command-frame',quietAfterSample:3000,commandPcm:new Uint8Array(3000)})
      send({type:'command-frame',commandPcm:new Uint8Array(1200)})
      await vi.waitFor(()=>expect(f.writes).toEqual([2900,3000,1200]))
      expect(f.finish).not.toHaveBeenCalled()
      send({type:'command-end'})
      await vi.waitFor(()=>expect(f.finish).toHaveBeenCalledOnce())
      f.heard({type:'final',text:'诶，进知识库'})
      await vi.waitFor(()=>expect(f.events.at(-1)).toMatchObject({type:'final',text:'诶，进知识库'}))
      expect(f.open).toHaveBeenCalledOnce()
    }
  })
  it('holds an early authenticated reading until the same silence ends the native recording',async()=>{
    const f=single(), send=f.begin()
    send({type:'command-frame',commandPcm:new Uint8Array(2200)})
    await vi.waitFor(()=>expect(f.writes).toEqual([2200]))
    f.heard({type:'partial',text:'打开'})
    const mark={quietAfterSample:31000,commandPcm:new Uint8Array(3000)}
    send({type:'command-frame',...mark})
    await vi.waitFor(()=>expect(f.finish).toHaveBeenCalledOnce())
    f.heard({type:'final',text:'打开笔记'})
    await Promise.resolve()
    send({type:'command-frame',...mark})
    expect(f.events.some(e=>e.type==='final'||e.type==='error')).toBe(false)
    send({type:'command-end',...mark})
    await vi.waitFor(()=>expect(f.events.at(-1)).toMatchObject({type:'final',text:'打开笔记'}))
    expect(f.writes).toEqual([2200,3000])
    expect(f.open).toHaveBeenCalledOnce()
    expect(f.local).not.toHaveBeenCalled()
  })
  it.each(['cancel','timeout','split-timeout'])('isolates a late online final from the next recording after %s',async reason=>{
    vi.useFakeTimers()
    try{
      const f=single(),obsolete=f.begin()
      obsolete({type:'command-frame',commandPcm:new Uint8Array(2400)})
      await vi.advanceTimersByTimeAsync(0)
      const [oldSession,oldReply]=f.open.mock.calls[0]!
      oldReply({type:'partial',text:'打开知识库'})
      if(reason==='split-timeout'){
        obsolete({type:'command-frame',quietAfterSample:8000,commandPcm:new Uint8Array(2400)})
        await vi.advanceTimersByTimeAsync(0)
        obsolete({type:'command-frame',commandPcm:new Uint8Array(4000)})
      }
      obsolete({type:'command-end',commandPcm:new Uint8Array(960)})
      await vi.advanceTimersByTimeAsync(0)
      expect(f.finish).toHaveBeenCalledOnce()
      if(reason==='cancel')f.controller.cancel(request)
      else await vi.advanceTimersByTimeAsync(5001)
      expect(oldSession.aborted).toBe(true)
      expect(f.events.at(-1)?.type).toBe(reason==='cancel'?'cancelled':'error')
      expect(f.open).toHaveBeenCalledOnce()
      const next=f.begin()
      next({type:'command-frame',commandPcm:new Uint8Array(3600)})
      await vi.advanceTimersByTimeAsync(0)
      const [newSession,newReply]=f.open.mock.calls[1]!
      const before=f.events.length
      obsolete({type:'error',message:'late'})
      oldReply({type:'partial',text:'打开知识'})
      oldReply({type:'final',text:'打开知识库'})
      await vi.advanceTimersByTimeAsync(0)
      expect(f.events).toHaveLength(before)
      expect(newSession.aborted).toBe(false)
      next({type:'command-end',commandPcm:new Uint8Array(960)})
      await vi.advanceTimersByTimeAsync(0)
      expect(f.finish).toHaveBeenCalledTimes(2)
      newReply({type:'final',text:'打开笔记'})
      await vi.advanceTimersByTimeAsync(0)
      expect(f.events.filter(e=>e.type==='final')).toEqual([expect.objectContaining({text:'打开笔记'})])
      expect(newSession.aborted).toBe(true)
      expect(f.local).not.toHaveBeenCalled()
    }finally{vi.useRealTimers()}
  })
  it('forwards a continuation once and releases neither half on cancellation or missing audio',async()=>{
    for (const outcome of ['resumed','cancel','empty','late','logout']){
      const f=single(),send=f.begin()
      send({type:'command-frame',commandPcm:new Uint8Array(2400)})
      await vi.waitFor(()=>expect(f.writes).toEqual([2400]))
      f.heard({type:'partial',text:'打开知识'})
      const first={quietAfterSample:16200}
      send({type:'command-frame',...first,commandPcm:new Uint8Array(4200)})
      await vi.waitFor(()=>expect(f.finish).toHaveBeenCalledOnce())
      send({type:'command-frame',...first,commandPcm:new Uint8Array(1200)})
      if(outcome!=='late')f.heard({type:'final',text:'打开知识库。'})
      send({type:'command-frame',commandPcm:new Uint8Array(3200)})
      if(outcome==='cancel'){
        f.controller.cancel(request)
        await Promise.resolve()
        expect(f.open).toHaveBeenCalledOnce()
      }else{
        send({type:'command-end',quietAfterSample:54000,commandPcm:new Uint8Array(800)})
        if(outcome==='late')f.heard({type:'final',text:'打开知识库。'})
        await vi.waitFor(()=>expect(f.finish).toHaveBeenCalledTimes(2))
        expect(f.writes).toEqual([2400,4200,1200,3200,800])
        expect(f.events.some(e=>e.type==='final')).toBe(false)
        if(outcome==='logout')f.account.abort()
        f.heard({type:'final',text:outcome==='empty'?'':'算了，别动'})
      }
      await vi.waitFor(()=>expect(['final','error','cancelled']).toContain(f.events.at(-1)?.type))
      const good=outcome==='resumed'||outcome==='late'
      const results=f.events.filter(e=>e.type==='final')
      expect(results).toHaveLength(good?1:0)
      if(good)expect(results[0]).toMatchObject({text:'打开知识库，算了，别动'})
      expect(f.local).not.toHaveBeenCalled()
    }
  })
  it('revokes an in-flight clip on account change, cancellation, premature end or unexpected transcription',async()=>{
    for(const kind of ['account','cancel','early','foreign','gap','lost']){
      const f=single()
      const send=f.begin()
      send({type:'command-frame',commandPcm:new Uint8Array(3200)})
      await vi.waitFor(()=>expect(f.writes).toHaveLength(1))
      if(kind==='account')f.account.abort()
      if(kind==='cancel')f.controller.cancel(request)
      if(kind==='early')f.heard({type:'final',text:'打开笔记'})
      if(kind==='foreign')send({type:'final',text:'打开笔记'})
      if(kind==='gap')send({type:'input-stalled'})
      if(kind==='lost')f.heard({type:'error',code:'disconnect',message:'disconnected'})
      await vi.waitFor(()=>expect(f.close).toHaveBeenCalled())
      send({type:'command-end'})
      f.heard({type:'final',text:'打开笔记'})
      expect(f.events.some(e=>e.type==='final'||e.type==='utterance'),kind).toBe(false)
      expect(f.calls.some(([key])=>key==='cancel'),kind).toBe(true)
      expect(f.local).not.toHaveBeenCalled()
    }
  })
})

describe('temporary composer voice ownership', () => {
  it('starts without research registration and relays terminal text before releasing its temporary owner', () => {
    const f = setup()
    expect(typeof f.handlers.get('research:voice:start-composer')).toBe('function')
    expect(f.invoke('start-composer', composer)).toEqual({ ok: true })
    f.emit({ type: 'partial', text: '输入文字' }); f.emit({ type: 'final', text: '输入文字完成' })
    expect(f.window.delivered.at(-1)).toEqual({ ...composer, type: 'final', text: '输入文字完成' })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', false])
    expect(f.invoke('start-composer', { ...composer, requestId: 'next' })).toEqual({ ok: true })
  })
  it('temporarily pauses Fn without replacing research ownership and restores the current registration', () => {
    const f = setup(); f.invoke('set-active', active)
    expect(f.invoke('start-composer', composer)).toEqual({ ok: true })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', false])
    f.emit({ type: 'toggle' })
    expect(f.window.delivered.filter(event => event.type === 'toggle')).toEqual([])
    expect(f.invoke('start', request)).toMatchObject({ ok: false })
    f.invoke('set-active', { sessionId: 'research-b', active: true })
    f.emit({ type: 'final', text: '当前输入' })
    expect(f.window.delivered.at(-1)).toMatchObject({ ...composer, type: 'final' })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', true])
    f.emit({ type: 'toggle' })
    expect(f.window.delivered.at(-1)).toEqual({ type: 'toggle', sessionId: 'research-b' })
  })
  it('retains composer capture through research cleanup and never revives that expired registration', () => {
    const f = setup(); f.invoke('set-active', active); f.invoke('start-composer', composer)
    f.invoke('set-active', { ...active, active: false })
    expect(f.calls.filter(([name]) => name === 'cancel')).toEqual([])
    f.emit({ type: 'final', text: '保留文字' })
    expect(f.window.delivered.at(-1)).toMatchObject({ ...composer, type: 'final' })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', false])
  })
  it('refuses stealing a research recording and guards composer requests with main-frame and foreground trust', () => {
    const f = setup(); f.invoke('set-active', active); f.invoke('start', request)
    expect(f.invoke('start-composer', composer)).toMatchObject({ ok: false })
    expect(f.calls.filter(([name]) => name === 'cancel')).toEqual([])
    f.invoke('cancel', request)
    expect(() => f.invoke('start-composer', composer, { processId: 1, routingId: 3 })).toThrow()
    for (const invalid of [null, { ...composer, sessionId: '' }, { ...composer, active: true }]) expect(f.invoke('start-composer', invalid)).toMatchObject({ ok: false })
    f.window.blur(); expect(f.invoke('start-composer', composer)).toMatchObject({ ok: false })
    f.window.focus(); expect(f.invoke('start-composer', composer)).toEqual({ ok: true })
    f.window.webContents.emit('did-start-navigation', {}, 'https://new.test', false, true)
    f.emit({ type: 'final', text: '迟到导航结果' })
    expect(f.window.delivered.filter(event => event.type === 'final')).toEqual([])
  })
  it('rejects a destroyed renderer even while the native window still reports foreground', () => {
    const f = setup(); f.window.webContents.isDestroyed = () => true
    expect(f.invoke('start-composer', composer)).toMatchObject({ ok: false })
    expect(f.calls.filter(([name]) => name === 'start')).toEqual([])
  })
  it.each(['cancel', 'error'] as const)('releases composer ownership on %s and discards late native replies', reason => {
    const f = setup(); f.invoke('set-active', active); f.invoke('start-composer', composer)
    const oldId = f.request(); f.emit({ type: 'state', state: 'listening' })
    if (reason === 'cancel') { f.native.cancel = () => f.emit({ type: 'final', text: '同步取消回调' }); f.invoke('cancel', composer) }
    if (reason === 'error') f.emit({ type: 'error', code: 'permission-denied', message: '请允许麦克风' })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', true])
    f.window.focus(); expect(f.invoke('start', request)).toEqual({ ok: true })
    f.emit({ type: 'final', requestId: oldId, text: '过期输入' }); f.emit({ type: 'final', text: '研究结果' })
    expect(f.window.delivered.filter(event => event.type === 'final')).toEqual([{ ...request, type: 'final', text: '研究结果' }])
  })
  it.each(['authorizing', 'listening'] as const)('keeps composer dictation through window focus loss while %s', state => {
    vi.useFakeTimers()
    const f = setup(); f.invoke('set-active', active); f.invoke('start-composer', composer)
    if (state === 'listening') f.emit({ type: 'state', state })
    f.window.blur(); vi.advanceTimersByTime(61_000)
    expect(f.calls.filter(([name]) => name === 'cancel')).toEqual([])
    f.emit({ type: 'state', state: 'listening' }); vi.advanceTimersByTime(2_000)
    f.emit({ type: 'partial', text: '失焦后继续' }); f.emit({ type: 'level', level: .7 })
    expect(f.window.delivered.at(-1)).toMatchObject({ ...composer, type: 'level', level: .7 })
    f.emit({ type: 'final', text: '失焦后继续识别' })
    expect(f.window.delivered.at(-1)).toEqual({ ...composer, type: 'final', text: '失焦后继续识别' })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', false])
    f.window.focus()
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', true])
  })
  it.each(['stop', 'cancel'] as const)('accepts an explicit composer %s from its trusted background owner', action => {
    const f = setup(); f.invoke('start-composer', composer); f.emit({ type: 'state', state: 'listening' })
    f.window.blur()
    expect(f.invoke(action, composer)).toEqual({ ok: true })
    expect(f.calls.filter(([name]) => name === action)).toHaveLength(1)
    f.emit({ type: 'final', text: '保留识别结果' })
    expect(f.window.delivered.filter(event => event.type === 'final')).toEqual(action === 'stop' ? [{ ...composer, type: 'final', text: '保留识别结果' }] : [])
  })
})

describe('research voice permission and ownership boundaries', () => {
  it('arms Fn without starting recording, and accepts recording only in the focused research session', () => {
    const f = setup()
    expect(f.invoke('start', request)).toMatchObject({ ok: false })
    expect(f.invoke('set-active', active)).toEqual({ ok: true })
    expect(f.calls.filter(([name]) => name === 'start')).toHaveLength(0)
    f.emit({ type: 'toggle' })
    expect(f.window.delivered).toEqual([{ type: 'toggle', sessionId: 'research-a' }])
    expect(f.invoke('start', { ...request, sessionId: 'another' })).toMatchObject({ ok: false })
    expect(f.invoke('start', request)).toEqual({ ok: true })
    expect(f.calls.filter(([name]) => name === 'start')).toHaveLength(1)
    f.window.blur()
    expect(f.invoke('start', { ...request, requestId: 'another' })).toMatchObject({ ok: false })
    f.emit({ type: 'toggle' })
    expect(f.window.delivered.filter((event) => event.type === 'toggle')).toHaveLength(1)
  })

  it('captures Electron main-frame identity from prototype getters so a real window can start voice recognition', () => {
    const f = setup()
    f.window.webContents.mainFrame = Object.create({
      get processId() { return 41 },
      get routingId() { return 57 }
    })
    expect(f.invoke('set-active', active)).toEqual({ ok: true })
    expect(f.invoke('start', request)).toEqual({ ok: true })
    f.emit({ type: 'final', text: '来自真实窗口的语音指令' })
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'final', text: '来自真实窗口的语音指令' })
  })

  it('distinguishes native load and initialization failures without including local paths or stacks', () => {
    const load = setup()
    load.failLoad(Object.assign(new Error("Cannot find module '/private/native/research-voice.node'\nRequire stack:\n- /private/app/index.js"), { code: 'MODULE_NOT_FOUND' }))
    const loadResult = load.invoke('set-active', active)
    expect(loadResult).toMatchObject({ ok: false })
    expect(loadResult.error).toContain('加载')
    expect(loadResult.error).toContain('MODULE_NOT_FOUND')
    expect(loadResult.error).not.toMatch(/\/private|Require stack/)
    // Starting after a failed registration must preserve the actual diagnostic.
    expect(load.invoke('start', request).error).toBe(loadResult.error)
    const init = setup()
    init.native.init = () => { throw new Error('event monitor unavailable') }
    const initResult = init.invoke('set-active', active)
    expect(initResult).toMatchObject({ ok: false })
    expect(initResult.error).toContain('初始化')
    expect(initResult.error).toContain('event monitor unavailable')
  })

  it('registers a research view mounted before focus and arms Fn only when that window is foreground', () => {
    const f = setup()
    f.window.blur()
    expect(f.invoke('set-active', active)).toEqual({ ok: true })
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', false])
    expect(f.invoke('start', request)).toMatchObject({ ok: false })
    f.window.focus()
    f.emit({ type: 'toggle' })
    expect(f.window.delivered.at(-1)).toEqual({ type: 'toggle', sessionId: 'research-a' })
    expect(f.invoke('start', request)).toEqual({ ok: true })
  })

  it('preserves a recording across repeated active declarations and ignores stale inactive cleanup', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.invoke('set-active', active)
    f.invoke('set-active', { sessionId: 'old-session', active: false })
    f.emit({ type: 'final', text: '继续当前研究' })
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(0)
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'final', text: '继续当前研究' })
  })

  it('revokes the old window on replacement and delivers only newly authorized captures to the new window', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    const oldNativeId = f.request()
    const replacement = f.replaceWindow()
    expect(f.calls).toContainEqual(['cancel', oldNativeId])
    f.emit({ type: 'final', text: '旧窗口指令' })
    f.emit({ type: 'toggle' })
    expect(replacement.delivered).toHaveLength(0)
    expect(() => f.invoke('start', request)).toThrow()
    const event = { sender: replacement.webContents, senderFrame: replacement.webContents.mainFrame }
    expect(f.handlers.get('research:voice:set-active')!(event, active)).toEqual({ ok: true })
    expect(f.handlers.get('research:voice:start')!(event, request)).toEqual({ ok: true })
    f.emit({ type: 'final', requestId: oldNativeId, text: '迟到指令' })
    f.emit({ type: 'final', text: '新窗口指令' })
    expect(replacement.delivered.filter((e) => e.type === 'final')).toEqual([{ ...request, type: 'final', text: '新窗口指令' }])
    expect(f.window.delivered.filter((e) => e.type === 'final')).toHaveLength(0)
  })

  it.each(['dispose', 'replace'] as const)('safely handles %s after Electron destroys the attached window', (action) => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    const contents = f.window.webContents
    const nativeId = f.request()
    f.window.destroyed = true
    f.window.emit('closed')
    expect(() => {
      if (action === 'replace') f.replaceWindow()
      f.controller.dispose()
      f.controller.dispose()
    }).not.toThrow()
    expect(f.calls.filter(([name]) => name === 'cancel')).toEqual([['cancel', nativeId]])
    expect(f.calls.filter(([name]) => name === 'dispose')).toHaveLength(1)
    expect(contents.listenerCount('did-start-navigation')).toBe(0)
    expect(contents.listenerCount('render-process-gone')).toBe(0)
  })

  it('rejects iframe IPC and malformed payloads before native permission or recording', () => {
    const f = setup()
    expect(() => f.invoke('set-active', active, { processId: 1, routingId: 3 })).toThrow()
    for (const invalid of [null, { ...active, active: 'true' }, { ...active, sessionId: '' }, { ...active, path: '/private' }]) {
      expect(f.invoke('set-active', invalid)).toMatchObject({ ok: false })
    }
    f.invoke('set-active', active)
    for (const invalid of [null, { ...request, requestId: '' }, { ...request, locale: 'hostile' }]) {
      expect(f.invoke('start', invalid)).toMatchObject({ ok: false })
    }
    expect(f.calls.filter(([name]) => name === 'start')).toHaveLength(0)
  })

  it('delivers a final result once and ignores stale completion after the next recording starts', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    const oldNativeId = f.request()
    f.emit({ type: 'state', state: 'listening' })
    f.emit({ type: 'level', level: 0.4 })
    f.emit({ type: 'partial', text: '做一个图表' })
    f.emit({ type: 'final', text: '做一个图表' })
    f.emit({ type: 'final', text: '重复结果' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toEqual([{ type: 'final', sessionId: 'research-a', requestId: 'recording-a', text: '做一个图表' }])
    expect(f.invoke('start', { ...request, requestId: 'recording-b' })).toEqual({ ok: true })
    f.emit({ type: 'final', requestId: oldNativeId, text: '过期结果' })
    f.emit({ type: 'final', text: '新结果' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(2)
    expect(f.window.delivered.at(-1)).toMatchObject({ requestId: 'recording-b', text: '新结果' })
  })

  it('cancels a pending permission request before switching session and discards its callback', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    const oldNativeId = f.request()
    expect(f.invoke('set-active', { sessionId: 'research-b', active: true })).toEqual({ ok: true })
    expect(f.calls).toContainEqual(['cancel', oldNativeId])
    f.emit({ type: 'state', state: 'listening' })
    f.emit({ type: 'final', text: '旧研究的指令' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
    f.emit({ type: 'toggle' })
    expect(f.window.delivered.at(-1)).toEqual({ type: 'toggle', sessionId: 'research-b' })
  })

  it('allows the permission sheet focus transition but cancels once an active recording loses focus', () => {
    vi.useFakeTimers()
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.window.blur()
    vi.advanceTimersByTime(500)
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(0)
    f.emit({ type: 'state', state: 'listening' })
    f.window.focus()
    vi.advanceTimersByTime(2_000)
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(0)
    f.window.blur()
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(1)
    f.emit({ type: 'final', text: '不得误执行' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
  })

  it.each(['inactive', 'navigate', 'destroy', 'crash'])('revokes capture and the Fn shortcut when the owner is %s', (reason) => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.emit({ type: 'state', state: 'listening' })
    if (reason === 'inactive') f.invoke('set-active', { ...active, active: false })
    if (reason === 'navigate') f.window.webContents.emit('did-start-navigation', {}, 'https://new.test', false, true)
    if (reason === 'destroy') { f.window.destroyed = true; f.window.emit('closed') }
    if (reason === 'crash') f.window.webContents.emit('render-process-gone', {}, {})
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(1)
    expect(f.calls.filter(([name]) => name === 'enabled').at(-1)).toEqual(['enabled', false])
    f.emit({ type: 'final', text: '不得执行' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
  })

  it('keeps recording for iframe navigation and refuses another request stopping it', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.emit({ type: 'state', state: 'listening' })
    f.window.webContents.emit('did-start-navigation', {}, 'https://iframe.test', false, false)
    expect(f.invoke('stop', { ...request, requestId: 'other' })).toMatchObject({ ok: false })
    expect(f.calls.filter(([name]) => name === 'cancel' || name === 'stop')).toHaveLength(0)
    expect(f.invoke('stop', request)).toEqual({ ok: true })
    f.emit({ type: 'final', text: '正确完成' })
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'final', text: '正确完成' })
  })

  it('ignores final results after user cancellation even when native synchronously returns one', () => {
    const f = setup()
    f.native.cancel = () => f.emit({ type: 'final', text: '取消时的竞态结果' })
    f.invoke('set-active', active)
    f.invoke('start', request)
    expect(f.invoke('cancel', request)).toEqual({ ok: true })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'cancelled', sessionId: 'research-a', requestId: 'recording-a' })
  })

  it('lets the user retry after permission denial and never creates a component from empty recognition', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.emit({ type: 'error', code: 'microphone-denied', message: '请允许麦克风访问。' })
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'error', code: 'microphone-denied' })
    expect(f.invoke('start', { ...request, requestId: 'retry' })).toEqual({ ok: true })
    f.emit({ type: 'final', text: '   ' })
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'error', code: 'empty-input' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
    expect(f.invoke('start', { ...request, requestId: 'retry-again' })).toEqual({ ok: true })
  })

  it('expires permission-sheet focus grace if the app remains in the background', () => {
    vi.useFakeTimers()
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.window.blur()
    vi.advanceTimersByTime(60_001)
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(1)
    f.window.focus()
    f.emit({ type: 'final', text: '迟到的权限回调' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
  })

  it('sanitizes visual audio levels and refuses a final result while the owner is backgrounded', () => {
    const f = setup()
    f.invoke('set-active', active)
    f.invoke('start', request)
    f.emit({ type: 'level', level: Number.NaN })
    f.emit({ type: 'level', level: 3 })
    f.emit({ type: 'level', level: -2 })
    expect(f.window.delivered.filter((event) => event.type === 'level').map((event) => event.level)).toEqual([1, 0])
    f.window.focused = false
    f.emit({ type: 'final', text: '后台指令' })
    expect(f.window.delivered.at(-1)).toMatchObject({ type: 'cancelled' })
    expect(f.window.delivered.filter((event) => event.type === 'final')).toHaveLength(0)
  })

  it('handles missing native code without exposing its internal path and safely disposes twice', () => {
    const f = setup()
    f.native.init = () => { throw new Error('/private/native/location/research-voice.node unavailable') }
    const response = f.invoke('set-active', active)
    expect(response).toMatchObject({ ok: false, error: expect.any(String) })
    expect(response.error).not.toContain('/private')
    f.controller.dispose()
    f.controller.dispose()
    expect(f.invoke('start', request)).toMatchObject({ ok: false })
  })

  it('returns an actionable unavailable result on other platforms without loading native code', () => {
    const f = setup('freebsd')
    expect(f.invoke('set-active', active)).toMatchObject({ ok: false, error: expect.any(String) })
    expect(f.invoke('start', request)).toMatchObject({ ok: false, error: expect.any(String) })
    expect(f.calls).toHaveLength(0)
  })

  it.each(['linux', 'win32'] as const)('uses %s for both owners and routes the focused research shortcut only once per physical press', (platform) => {
    const f = setup(platform)
    const preventDefault = vi.fn()
    const key = { type: 'keyDown', code: 'KeyV', alt: true, shift: true }
    const input = (extra: Record<string, unknown> = {}) => f.window.webContents.emit('before-input-event', { preventDefault }, { ...key, ...extra })
    input()
    expect(preventDefault).not.toHaveBeenCalled()
    expect(f.invoke('set-active', active)).toEqual({ ok: true })
    input({ control: true }); input({ isComposing: true })
    input(); input({ isAutoRepeat: true }); input({ type: 'keyUp' })
    expect(f.window.delivered).toEqual([{ type: 'toggle', sessionId: active.sessionId }])
    expect(preventDefault).toHaveBeenCalledTimes(3)
    expect(f.invoke('start', request)).toEqual({ ok: true })
    input()
    expect(f.window.delivered.at(-1)).toEqual({ type: 'toggle', sessionId: active.sessionId })
    f.window.blur()
    expect(f.calls.filter(([name]) => name === 'cancel')).toHaveLength(1)
    input()
    expect(f.window.delivered.filter(event => event.type === 'toggle')).toHaveLength(2)
    f.window.focus()
    expect(f.invoke('start-composer', composer)).toEqual({ ok: true })
    input()
    expect(f.window.delivered.filter(event => event.type === 'toggle')).toHaveLength(2)
    f.emit({ type: 'final', text: '离线转写' })
    expect(f.window.delivered.at(-1)).toEqual({ ...composer, type: 'final', text: '离线转写' })
  })

  it.each(['linux', 'win32'] as const)('advertises the shortcut to the %s renderer', (platform) => {
    const events = new EventEmitter()
    const bridge = createResearchVoiceBridge({ invoke: vi.fn(), on: events.on.bind(events), removeListener: events.removeListener.bind(events) }, platform)
    expect(bridge.shortcut).toBe('Alt+Shift+V')
  })

  it('unsubscribes renderer event listeners and never exposes the Electron event argument', () => {
    const events = new EventEmitter()
    const received: unknown[] = []
    const bridge = createResearchVoiceBridge({ invoke: async () => ({ ok: true }), on: events.on.bind(events), removeListener: events.removeListener.bind(events) })
    const unsubscribe = bridge.subscribe((event) => received.push(event))
    events.emit('research:voice:event', { sender: 'private electron object' }, { type: 'toggle', sessionId: 'a' })
    expect(received).toEqual([{ type: 'toggle', sessionId: 'a' }])
    unsubscribe()
    events.emit('research:voice:event', {}, { type: 'toggle', sessionId: 'b' })
    expect(received).toHaveLength(1)
  })
})

describe('hosted composer dictation selection', () => {
  it('does not contact the cloud before login and falls back if a signed-in connection is unavailable', async () => {
    const open = vi.fn(async () => undefined)
    const offline = setup('darwin', { cloudAvailable: () => false, openComposerCloud: open })
    expect(await offline.invoke('start-composer', composer)).toEqual({ ok: true })
    expect(open).not.toHaveBeenCalled()
    const loggedIn = setup('darwin', { cloudAvailable: () => true, openComposerCloud: open })
    expect(await loggedIn.invoke('start-composer', composer)).toEqual({ ok: true })
    expect(open).toHaveBeenCalledOnce()
    expect(loggedIn.calls.some(([action]) => action === 'start')).toBe(true)
  })

  it('grants a short-lived window-scoped microphone lease and retains the draft on stop', async () => {
    const cloud = { write: vi.fn(), finish: vi.fn(), close: vi.fn() }
    let receive!: (event: { type: 'final'; text: string }) => void
    const f = setup('darwin', {
      cloudAvailable: () => true,
      openComposerCloud: async (_signal: AbortSignal, onEvent: typeof receive) => { receive = onEvent; return cloud }
    })
    expect(await f.invoke('start-composer', composer)).toEqual({ ok: true, source: 'cloud' })
    expect(f.controller.allowsComposerMicrophone(f.window)).toBe(true)
    expect(f.controller.allowsComposerMicrophone(new FakeWindow())).toBe(false)
    const chunk = { ...composer, pcm: new Uint8Array(1024), level: 0.4 }
    expect(() => f.invoke('composer-audio', chunk, { processId: 1, routingId: 3 })).toThrow(/main EWork Odyssey window/)
    expect(cloud.write).not.toHaveBeenCalled()
    expect(f.invoke('composer-audio', chunk)).toEqual({ ok: true })
    expect(f.controller.allowsComposerMicrophone(f.window)).toBe(false)
    expect(f.window.delivered.some(event => event.type === 'state' && event.state === 'listening')).toBe(true)
    expect(f.invoke('stop', composer)).toEqual({ ok: true })
    expect(cloud.finish).toHaveBeenCalledOnce()
    receive({ type: 'final', text: '云端转写' })
    expect(f.window.delivered.at(-1)).toEqual({ ...composer, type: 'final', text: '云端转写' })
  })
})

it('keeps command speech isolated from research dictation when another app owns focus', () => {
  const {controller, window, emit, calls, request} = setup()
  controller.setActive(active)
  window.blur()
  const sink = vi.fn()
  const req = {sessionId:'command',requestId:'only-this-panel'}
  expect(controller.startCommand(req,sink).ok).toBe(true)
  expect(request()).toMatch(/^command-/)
  expect(controller.startCommand(req,vi.fn()).ok).toBe(false)
  emit({type:'partial',text:'打开'})
  expect(window.delivered).toEqual([])
  controller.stop(req)
  emit({type:'final',text:'打开测试窗口'})
  expect(sink).toHaveBeenLastCalledWith({...req,type:'final',text:'打开测试窗口'})
  window.focus()
  expect(calls.at(-1)).toEqual(['enabled',true])
})

it('delivers only finalized command segments, with the same capture active until cancelled',()=>{
  const {controller,emit}=setup()
  const req={sessionId:'command',requestId:'continue-listening'}
  const sink=vi.fn()
  controller.startCommand(req,sink)
  emit({type:'input-stalled'})
  emit({type:'input-restored'})
  expect(sink).toHaveBeenCalledWith({...req,type:'input-stalled'})
  expect(sink).toHaveBeenCalledWith({...req,type:'input-restored'})
  for(const text of ['搜索中文','打开第二条']){
    emit({type:'state',state:'transcribing'})
    emit({type:'utterance',text})
    emit({type:'utterance',text})
    emit({type:'state',state:'listening'})
  }
  controller.cancel(req)
  emit({type:'utterance',text:'过期'})
  expect(sink.mock.calls.filter(([e])=>e.type==='utterance').map(([e])=>e.text)).toEqual(['搜索中文','打开第二条'])
})

it('makes a command clip available once after sign-in, never to a renderer or a signed-out recognizer',async()=>{
  let signedIn=false
  const write=vi.fn(), open=vi.fn(async (_:AbortSignal,receive:(message:HostedVoiceEvent)=>void)=>({
    write,close:vi.fn(),finish:()=>receive({type:'final',text:'打开研究看板'})
  }))
  const f=setup('darwin',{cloudAvailable:()=>signedIn,openComposerCloud:open})
  const sink=vi.fn(), req={sessionId:'command',requestId:'voice'}
  for(const online of [false,true]){
    signedIn=online
    const status=f.controller.startCommand(req,sink)
    expect(status).toEqual(online ? {ok:true,source:'cloud'} : {ok:true})
    expect(f.request().startsWith('command-cloud-')).toBe(online)
    f.emit({type:'state',state:'transcribing'})
    f.emit({type:'utterance',text:'打开研究',commandPcm:Buffer.alloc(3200)})
    const [event,run]=sink.mock.calls.at(-1)!
    expect(event).toEqual({...req,type:'utterance',text:'打开研究'})
    expect(open).not.toHaveBeenCalled()
    if(online) {
      const signal=new AbortController().signal
      expect(await run(signal)).toBe('打开研究看板')
      expect(await run(signal)).toBe('')
      expect(write).toHaveBeenCalledOnce()
    } else expect(run).toBeUndefined()
    expect(f.window.delivered).toEqual([])
    f.controller.cancel(req)
  }
})

function commandCapture(options: {
  reader?:import('../src/main/state/siren-reader').CommandReader
  control?:import('../src/main/quick-command/execution').CommandExecution['control']
  ui?:Pick<import('../src/main/quick-command/client-interface').ClientInterface,'run'> &
    Partial<Pick<import('../src/main/quick-command/client-interface').ClientInterface,'canStreamChoice'>>
  failSpare?: boolean
  plan?: PlanNavigation
  workspace?:import('../src/main/quick-command/workspace').WorkspaceControl
} = {}) {
  let available = true
  const turns: Array<{signal:AbortSignal,receive:(event:HostedVoiceEvent)=>void,frames:Buffer[],finished:boolean}> = []
  const open=vi.fn(async (signal:AbortSignal,receive:(event:HostedVoiceEvent)=>void)=>{
    const turn = {signal,receive,frames:[] as Buffer[],finished:false}
    turns.push(turn)
    if (options.failSpare && turns.length === 2) {
      available = false // AccountService backs off after an unsuccessful handshake.
      return undefined
    }
    return {write:(pcm:Uint8Array)=>turn.frames.push(Buffer.from(pcm)),close:vi.fn(),finish:()=>{turn.finished=true}}
  })
  const f=setup('darwin',{cloudAvailable:()=>available,openComposerCloud:open, createCommandReader:()=>options.reader})
  const run=vi.fn(async (text:string)=>text), draw=vi.fn()
  const panel=new CommandController(f.controller,{run,dispose:vi.fn(),clientFocused:()=>true,control:options.control},draw,undefined,undefined,options.plan,options.workspace,options.ui)
  cleanup.push(()=>panel.dispose())
  panel.microphone()
  const speak=(text:string,level=.32)=>{
    f.emit({type:'state',state:'listening'})
    for(let i=0;i<5;i++)f.emit({type:'level',level})
    f.emit({type:'state',state:'transcribing'})
    f.emit({type:'utterance',text,commandPcm:Buffer.alloc(3200)})
  }
  return {...f,turns,run,draw,panel,speak}
}

it('resolves indirect client requests only after cloud confirmation, in spoken order',async()=>{
  let resolve!: (answer:string)=>void
  const plan=vi.fn(()=>new Promise<string>(r=>{resolve=r}))
  const f=commandCapture({plan})
  const words='帮我去写东西的界面'
  f.speak(words)
  f.speak('打开表格')
  await vi.waitFor(()=>expect(f.turns).toHaveLength(2))
  expect(plan).not.toHaveBeenCalled()
  f.turns[1]!.receive({type:'final',text:'打开表格。'})
  f.turns[0]!.receive({type:'final',text:words+'。'})
  await vi.waitFor(()=>expect(plan).toHaveBeenCalledOnce())
  expect(f.run).not.toHaveBeenCalled()
  resolve('["note"]')
  await vi.waitFor(()=>expect(f.run.mock.calls.map(([t])=>t)).toEqual(['打开笔记','打开表格。']))
})

it.each(['outage','withdrawal','unknown','cancel'])('never forwards uncertain navigation to desktop control (%s)',async scenario=>{
  const plan=vi.fn(async()=> '["note","leftOff"]')
  const f=commandCapture({plan})
  const words='帮我去写东西的界面'
  f.speak(words)
  await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
  if (scenario==='cancel') f.speak('停止')
  f.turns[0]!.receive(scenario==='outage'?{type:'error',code:'broken',message:'断线'}:
    {type:'final',text:scenario==='withdrawal' ? words+'，说错了' : words})
  await new Promise(resolve=>setTimeout(resolve,20))
  expect(plan).toHaveBeenCalledTimes(scenario==='unknown'?1:0)
  expect(f.run).not.toHaveBeenCalled()
})

it('executes only signed-in final commands in order while keeping the next live subtitle visible',async()=>{
  const f=commandCapture()
  f.speak('今天的天气真不错')
  f.speak('打开知识库',.01)
  f.speak('不要打开插件')
  f.speak('打开插件')
  f.speak('收起侧边栏')
  await vi.waitFor(()=>expect(f.turns).toHaveLength(2))
  f.emit({type:'partial',text:'打开笔记'})
  expect(f.draw.mock.lastCall?.[0]).toMatchObject({partial:'打开笔记',recognition:'waiting',cloudResults:0})
  f.turns[0]!.receive({type:'partial',text:'打开工作首页'})
  expect(f.run).not.toHaveBeenCalled()
  f.turns[1]!.receive({type:'error',code:'network',message:'断线'})
  f.turns[1]!.receive({type:'final',text:'打开设置'})
  await new Promise(resolve => setTimeout(resolve,10))
  expect(f.run).not.toHaveBeenCalled()
  f.turns[0]!.receive({type:'final',text:'打开插件市场'})
  await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]).toMatchObject({partial:'打开笔记',recognition:'fallback',cloudResults:1}))
  await vi.waitFor(()=>expect(f.run.mock.calls.map(([text])=>text)).toEqual(['打开插件市场','收起侧边栏']))
})

it('cancels pending and queued recognition immediately on a stop command or a changed window',async()=>{
  for (const action of ['停止','停止监听','replace']) {
    const f=commandCapture()
    f.speak('打开插件')
    f.speak('打开知识库')
    await vi.waitFor(()=>expect(f.turns).toHaveLength(2))
    f.speak('打开演示')
    if(action==='replace')f.replaceWindow()
    else f.speak(action)
    expect(f.turns.every(turn => turn.signal.aborted)).toBe(true)
    f.turns[0]!.receive({type:'final',text:'打开笔记'})
    await new Promise(resolve=>setTimeout(resolve,10))
    expect(f.run).not.toHaveBeenCalled()
    expect(f.turns).toHaveLength(2)
  }
})

it('vetoes ambient, negative or escalated hosted transcripts and repairs known client homophones',()=>{
  for(const text of ['','今天天气很好','不要打开插件','打开计算器','删除所有笔记'])
    expect(confirmedTranscript('打开插件',text,true)).toBeUndefined()
  expect(confirmedTranscript('发送消息给甲','发送消息给乙',true)).toBeUndefined()
  expect(confirmedTranscript('新建当前应用会话','新建当前应用绘画',true)).toBe('新建当前应用会话')
})

it('allows a speech pause inside a known control but never rewrites dictated data or a question', () => {
  expect(confirmedTranscript('打开右侧工作页签','打开右侧工作页，签。',true)).toBe('打开右侧工作页签。')
  expect(confirmedTranscript('打开定时任务然后展开底部面板','打开定时任务，然后展开底部面，板。',true))
    .toBe('打开定时任务然后展开底部面板。')
  expect(confirmedTranscript('打开右侧工作页签','打开右侧工作页，签？',true)).toBeUndefined()
  expect(confirmedTranscript('打开笔记','不要打开笔，记。',true)).toBeUndefined()
  expect(confirmedTranscript('输入“工作页，签”','输入“工作页，签”',true)).toBe('输入“工作页，签”')
})

it('briefly shows a rejected reading without starting a task',async()=>{
  const f=commandCapture()
  f.speak('打开笔记')
  await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
  f.turns[0]!.receive({type:'final',text:'不要打开笔记'})
  await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]).toMatchObject({partial:'',speechHint:'未执行 · 不要打开笔记'}))
  expect(f.run).not.toHaveBeenCalled()
  f.panel.dispose()
})

it('overlaps two cloud clips and only reports a returned final while draining in order', async () => {
  const f=commandCapture()
  for (const text of ['打开笔记','打开表格','打开演示']) f.speak(text)
  await vi.waitFor(()=>expect(f.turns).toHaveLength(2))
  f.turns[1]!.receive({type:'final',text:'打开表格。'})
  expect(f.run).not.toHaveBeenCalled()
  f.turns[0]!.receive({type:'final',text:'打开笔记。'})
  await vi.waitFor(()=>expect(f.turns).toHaveLength(3))
  f.turns[2]!.receive({type:'final',text:'打开演示文稿。'})
  await vi.waitFor(()=>expect(f.run.mock.calls.map(([words])=>words.replace(/。$/u,''))).toEqual(['打开笔记','打开表格','打开演示文稿']))
  expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'cloud',cloudResults:3})
})


function startPhrase(f: ReturnType<typeof commandCapture>, text: string, level = .32) {
  f.emit({type:'state',state:'listening'})
  for (let n=0;n<5;n++) f.emit({type:'level',level})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,1)})
  f.emit({type:'partial',text})
}

describe('Siren choice corroboration', () => {
  function pairedCapture(decode: (pcm: Uint8Array, signal: AbortSignal) => Promise<string | undefined>, visibleChoice?: (text:string) => number | undefined) {
    const binding = {mode:'scheduled',sessionId:'list',ownerAccountId:'qa',generation:'fixture'}
    const reader = {ready: true, prepare: vi.fn(), dispose: vi.fn(), decode: vi.fn(decode)}
    const run = vi.fn(async (_request: import('../src/main/quick-command/interface-native').InterfaceCommand) => '完成')
    const editor = vi.fn(async () => '文档')
    const control = vi.fn(async (_target:unknown, _signal:AbortSignal) => {})
    const ui = {run, visibleChoice}
    const f = commandCapture({reader, control, ui, workspace:{current:()=>binding, run:editor}})
    function say(text:string, partials:string[]=[text], bytes=3200) {
      startPhrase(f, text)
      const first = f.turns[0]!
      for (const part of partials) first.receive({type:'partial', text:part})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(bytes,2)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text})
      return first
    }
    return { f, reader, run, editor, say, binding, control }
  }

  it.each([
    ['先把右边来收起','先把右边栏收起','先把右边来'],
    ['把右侧栏收集一下','把右侧栏收起一下','把右侧栏收一'],
    ['收集一下左边栏','收起一下左边栏','收起一下'],
  ])('requires the full hosted and independent sidebar command after %s',async(device,hosted,interim)=>{
    for(const scenario of ['exact','absent','shift','binding','unknown','opposite','changed verb','denial','turn','hosted change','question','extra','other']){
      let scene=scenario==='absent'?undefined:9
      const reverse=hosted.replace(/[左右]/u,s=>s==='左'?'右':'左')
      const {binding,f,run,editor,control,reader}=pairedCapture(async pcm=>{
        if(scenario==='shift')scene=10
        if(scenario==='binding')binding.sessionId='changed'
        if(scenario==='unknown')return
        if(scenario==='opposite')return reverse
        if(scenario==='changed verb')return hosted.replace('收起','展开')
        if(scenario==='extra')return hosted+'再打开笔记'
        return pcm.length===6400?hosted+'。':undefined
      },s=>s===hosted?scene:undefined)
      try{
        startPhrase(f,device.slice(0,2))
        if(scenario==='denial')f.emit({type:'partial',text:'别动'})
        if(scenario==='turn')f.emit({type:'partial',text:reverse})
        for(const text of [interim,device])f.emit({type:'partial',text})
        const first=f.turns[0]!
        if(scenario==='hosted change')first.receive({type:'partial',text:reverse})
        first.receive({type:'partial',text:hosted.slice(0,-1)})
        f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:device})
        // Let the authenticated writer flush the recorded frames.
        await new Promise<void>(resolve=>setImmediate(resolve))
        expect(reader.decode).not.toHaveBeenCalled()
        first.receive({type:'final',text:scenario==='question'?hosted+'？':scenario==='other'?reverse:hosted+'。'})
        if(scenario==='exact'){
          expect(first.finished).toBe(true)
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:480})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:hosted,local:hosted,binding,readOnly:false})
          expect(reader.decode).toHaveBeenCalledOnce()
        }else{
          await new Promise(resolve=>setTimeout(resolve,22))
          expect(run,scenario).not.toHaveBeenCalled()
        }
        expect(control,scenario).not.toHaveBeenCalled()
        expect(editor,scenario).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it.each(['左边边栏','右侧栏'])('uses an earlier complete sidebar reading only with two exact final witnesses for %s',async noun=>{
    const literal='展开'+noun,final='想开'+noun
    for(const scenario of ['exact','no preview','truncated','wrong side','abandoned','remote only','no third','wrong third','changed view','question']){
      let scene=8
      const opposite=literal.replace(/[左右]/u,s=>s==='左'?'右':'左')
      const {f,run,control,editor,reader}=pairedCapture(async pcm=>{
        if(scenario==='no third')return
        if(scenario==='wrong third')return opposite
        if(scenario==='changed view')scene++
        return pcm.length===6400?literal:undefined
      },text=>text===literal?scene:undefined)
      try{
        startPhrase(f,scenario==='no preview'?final:'展开')
        const t=f.turns[0]!
        if(scenario==='wrong side')f.emit({type:'partial',text:opposite})
        if(scenario==='abandoned')f.emit({type:'partial',text:literal+'等等不对'})
        if(scenario!=='no preview')f.emit({type:'partial',text:scenario==='truncated'?literal.slice(0,-1):literal})
        t.receive({type:'partial',text:literal.slice(0,-1)})
        f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:final})
        await new Promise<void>(resolve=>setImmediate(resolve))
        expect(run).not.toHaveBeenCalled()
        t.receive({type:'final',text:scenario==='remote only'?opposite:literal+(scenario==='question'?'？':'。')})
        if(scenario==='exact'){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
          expect(run.mock.calls[0]?.[0]).toMatchObject({text:literal,local:literal,readOnly:false})
          expect(reader.decode).toHaveBeenCalledOnce()
        }else{
          await new Promise(resolve=>setTimeout(resolve,24))
          expect(run,scenario).not.toHaveBeenCalled()
        }
        expect(control).not.toHaveBeenCalled()
        expect(editor).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it('waits for the second whole reading before pulling a named sidebar or visiting a page',async()=>{
    const side=randomInt(2)?'左':'右'
    const other=side==='左'?'右':'左'
    const lead=randomInt(2)?'给我把':'帮我把'
    const pane='来来'+lead+side+'边那一栏拉开'
    const page=randomInt(2)?'插件中心':'知识库'
    const target=page==='插件中心'?'plugin':'knowledge'
    const ask='麻烦到'+page+'乔一眼'
    const hosted=ask.replace('乔','瞧')
    for(const [device,remote,expected,moved]of [
      [pane,pane.replace('来来','来，来，')+'。',{kind:'panel',panel:side==='左'?'left':'right',open:true}],
      [ask,hosted+'。',target],[hosted,ask+'。',target],
      [pane,pane+'。',undefined,true],
      [pane,pane.replace('拉开','合起来'),undefined],
      [pane,pane.replace(side,other),undefined],[ask,ask+'。',undefined],
      [ask,hosted.replace(page,'定时任务'),undefined],[ask,hosted+'，先别动。',undefined],
    ]as const){
      const {f,run,editor,say,control,binding}=pairedCapture(async()=>undefined)
      try{
        const first=say(device,[remote.slice(0,5)])
        await vi.waitFor(()=>expect(first.finished,device).toBe(true))
        expect(control).not.toHaveBeenCalled()
        if(moved)binding.generation='reopened'
        first.receive({type:'final',text:remote})
        if(expected){
          await vi.waitFor(()=>expect(control,device).toHaveBeenCalledOnce(),{timeout:900})
          expect(control.mock.calls[0]![0]).toEqual(expected)
        }else{
          await new Promise(resolve=>setTimeout(resolve,60))
          expect(control).not.toHaveBeenCalled()
        }
        expect(f.run).not.toHaveBeenCalled()
        expect(editor).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })
  it('keeps the side and the noun 边栏 distinct across late partials without repairing either final',async()=>{
    for(const side of ['左','右']){
      const opposite=side==='左'?'右':'左'
      const verb=randomInt(2)?'展开':'收起'
      const first='把'+side+'边边'
      const full=first+'栏'+verb
      for(const scenario of ['ok','switched side','disagree','truncated','other direction','blocked']){
        const other=scenario==='disagree'?full.replace('边边','边'):scenario==='other direction'?full.replace(side,opposite):full
        const {f,reader,run,editor,control}=pairedCapture(async()=>other)
        try{
          startPhrase(f,'把'+side+'边')
          const stream=f.turns[0]!
          f.emit({type:'partial',text:first})
          if(scenario==='switched side')f.emit({type:'partial',text:full.replace(side,opposite)})
          if(scenario==='blocked')f.emit({type:'partial',text:first+'栏先别动'})
          f.emit({type:'partial',text:full})
          stream.receive({type:'partial',text:scenario==='truncated'?full.replace('边边','边'):full})
          f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400),quietAfterSample:7200})
          if(scenario==='ok')await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce(),{timeout:600})
          expect(control).not.toHaveBeenCalled()
          f.emit({type:'command-end',commandPcm:Buffer.alloc(3200),quietAfterSample:7200})
          f.emit({type:'state',state:'transcribing'})
          if(scenario==='blocked')await vi.waitFor(()=>expect(stream.signal.aborted,scenario).toBe(true))
          else await vi.waitFor(()=>expect(stream.finished,scenario).toBe(true))
          expect(control).not.toHaveBeenCalled()
          f.emit({type:'utterance',text:full})
          if(scenario==='ok'){
            await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce(),{timeout:700})
            expect(reader.decode).toHaveBeenCalledOnce()
            expect(control.mock.calls[0]![0]).toMatchObject({kind:'panel',panel:side==='左'?'left':'right',open:verb==='展开'})
          }else{
            await new Promise(resolve=>setTimeout(resolve,35))
            expect(control,scenario).not.toHaveBeenCalled()
          }
          expect(run).not.toHaveBeenCalled()
          expect(editor).not.toHaveBeenCalled()
        }finally{f.panel.dispose()}
      }
    }
  })

  it('can read a complete public choice during sampled silence but waits for the local final and the same pause', async()=>{
    const text='点击已完成标签'
    const {f,reader,run,editor}=pairedCapture(async()=>text)
    try {
      startPhrase(f,text)
      const first=f.turns[0]!
      first.receive({type:'partial',text:'点击已'})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400,2),quietAfterSample:8400})
      await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200),quietAfterSample:8400})
      expect(first.finished).toBe(false)
      expect(run).not.toHaveBeenCalled()
      f.emit({type:'command-end',commandPcm:Buffer.alloc(1600),quietAfterSample:8400})
      f.emit({type:'state',state:'transcribing'})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      f.emit({type:'utterance',text})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(reader.decode.mock.calls[0]![0].byteLength).toBe(9600)
      expect(editor).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })
  it('overlaps a final role syllable only after the full visible choice has been spoken',async()=>{
    const full='点击已完成按钮', short=full.slice(0,-1)
    const {f,reader,run,editor,control}=pairedCapture(async()=>full,()=>1)
    try {
      startPhrase(f,short)
      const first=f.turns[0]!
      first.receive({type:'partial',text:'点击已完'})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400),quietAfterSample:8400})
      await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce(),{timeout:400})
      f.emit({type:'partial',text:full})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(1600),quietAfterSample:8400})
      f.emit({type:'state',state:'transcribing'})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      f.emit({type:'utterance',text:full})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(reader.decode.mock.calls[0]![0].byteLength).toBe(9600)
      for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  })
  it.each(['more audio','new marker','absent','veto','new words','stopped'])(
    'retires a speculative local reading after %s',async reason=>{
      const text='点击已完成标签'
      const {f,reader,run}=pairedCapture(async pcm=>pcm.length===9600?text:'点击已暂停标签')
      try {
        startPhrase(f,text)
        const first=f.turns[0]!
        first.receive({type:'partial',text:'点击已'})
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400),quietAfterSample:5200})
        await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
        const stop=reader.decode.mock.calls[0]![1]
        if(reason==='more audio') f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,3)})
        if(reason==='new words') f.emit({type:'partial',text:text+'然后'})
        if(reason==='veto') first.receive({type:'partial',text:'点击已暂停'})
        if(reason==='stopped') f.emit({type:'command-reset'})
        if(reason!=='stopped') {
          const quietAfterSample=reason==='absent'?undefined:reason==='new marker'?11300:5200
          f.emit({type:'command-end',commandPcm:Buffer.alloc(6400),quietAfterSample})
          f.emit({type:'state',state:'transcribing'})
          f.emit({type:'utterance',text})
        }
        await vi.waitFor(()=>expect(stop.aborted).toBe(true))
        if(['new marker','absent','more audio'].includes(reason)){
          await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledTimes(2))
          expect(reader.decode.mock.calls[1]![0].byteLength).toBe(reason==='more audio'?19200:16000)
        }
        expect(run).not.toHaveBeenCalled()
      } finally {f.panel.dispose()}
    })
  it('does not start an early read for free text, untrusted samples, an incomplete name or a late retraction',async()=>{
    for (const [text,mark] of [['搜索月底报表',4800],['输入打开表格',5300],['点击已',3400],['打开表格',0],
      ['打开表格',Number.NaN],['打开表格',-2],['打开表格',.5],['打开表格',undefined],['点击已完成标签然后',8000]] as const) {
      const {f,reader,run}=pairedCapture(async()=>text)
      try {
        startPhrase(f,text)
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400),quietAfterSample:mark})
        expect(reader.decode).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
      } finally {f.panel.dispose()}
    }
  })

  it.each(['negative','binding','cloud','dispose'])('does not accept a late pause result after a %s change',async cause=>{
    const text='点击已完成标签'
    let resolve!:(s:string)=>void
    const {f,reader,run,binding}=pairedCapture(()=>new Promise(done=>{resolve=done}))
    try {
      startPhrase(f,text)
      const first=f.turns[0]!
      first.receive({type:'partial',text:'点击已'})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400),quietAfterSample:5200})
      await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
      if(cause==='dispose') f.panel.dispose()
      else {
        if(cause==='binding') binding.generation='new'
        f.emit({type:'command-end',commandPcm:Buffer.alloc(3200),quietAfterSample:5200})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:cause==='negative'?text+'先别动':text})
        if(cause==='cloud'){
          await vi.waitFor(()=>expect(first.finished).toBe(true))
          first.receive({type:'final',text:'停止操作'})
        }
      }
      await vi.waitFor(()=>expect(reader.decode.mock.calls[0]![1].aborted).toBe(true))
      resolve(text)
      await new Promise(done=>setImmediate(done))
      expect(run).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })

  it.each(['pause','preview','review','revised','repeat','different','new','literal','photo','noise','silence'])(
    'keeps a resumed navigation reversible through the first delayed word and the whole objection (%s)',async scenario=>{
      const pause=scenario==='pause'||scenario==='preview'
      const text=pause?'去一下插件中心':scenario==='repeat'?'我想去演示文稿':'打开研究看板'
      const {f,reader,control,run,editor}=pairedCapture(async()=>text)
      try{
        startPhrase(f,text)
        const first=f.turns[0]!
        first.receive({type:'partial',text})
        f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        vi.useFakeTimers()
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text,continuationMs:pause?182:128})
        f.emit({type:'state',state:'listening'})
        const wait=(n:number)=>vi.advanceTimersByTimeAsync(n)
        const partial=async(ms:number,words:string)=>{
          await wait(ms)
          expect(control,words).not.toHaveBeenCalled()
          f.emit({type:'partial',text:words})
          await wait(1)
        }
        await wait(83)
        expect(reader.decode).toHaveBeenCalledOnce()
        if(pause){f.emit({type:'command-lead'});await wait(65)}
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
        await wait(200)
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200),sustainedSpeech:scenario!=='noise'})
        let last=''
        if(pause){
          await partial(220,'等')
          await partial(301,'等会儿')
          if(scenario==='preview'){
            await partial(296,'等会儿会')
            await partial(210,'等会儿')
          }else await wait(501)
          await partial(202,'等会儿先')
          await partial(201,'等会儿先去')
          last='等会儿先别去'
          await partial(2,last)
          await wait(292)
        }else if(scenario==='repeat'||scenario==='different'){
          await partial(422,'帮我')
          await partial(330,'帮我打')
          await partial(162,'帮我打开')
          await partial(204,'帮我打开一')
          await partial(192,'帮我打开一下')
          if(scenario==='different'){
            await partial(120,'帮我打开一下左侧栏')
            expect(control).toHaveBeenCalledOnce()
            return
          }
          await partial(503,'帮我打开一下爱别')
          await partial(493,'帮我打开一下爱开了')
          await partial(191,'帮我打开一下别开了')
          await partial(514,'帮我打开一下别开了我改')
          await partial(292,'帮我打开一下别开了我改主意')
          last='帮我打开一下艾别开了我改主意了'
        }else if(scenario==='noise'||scenario==='silence'){
          await wait(scenario==='noise'?717:1310)
          expect(control).toHaveBeenCalledOnce()
          return
        }else{
          await partial(939,'我看一下')
          if(scenario==='new'||scenario==='literal'){
            await partial(266,scenario==='new'?'我看一下天气':'我看一下“先别开”这个标题')
            expect(control).toHaveBeenCalledOnce()
            return
          }
          await partial(603,'我看一下你先')
          await partial(17,'我看一下你先别')
          await partial(270,'我看一下你先别拍')
          if(scenario==='photo'){
            await partial(330,'我看一下你先别拍这张照片')
            expect(control).toHaveBeenCalledOnce()
            return
          }
          await partial(498,'我看一下你先别拍我')
          await partial(690,'我看一下你先别拍我改主意')
          last='我看一下你先别拍我改主意了'
          if(scenario==='revised'){
            await partial(16,'我看一下你先别拍我了主意')
            await partial(66,'我看一下你先别改主意了主意')
            await partial(65,'我看一下你先别改主意了')
          }else await partial(25,last)
          await wait(128)
        }
        expect(control).not.toHaveBeenCalled()
        f.emit({type:'command-reset',witness:last,peer:pause?'等会先别去。':scenario==='repeat'?'帮我打开一下爱别开了，我改主意了':'我看一下可以先别开，我改主意了。',reviewTail:Buffer.alloc(600)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:last})
        await wait(3500)
        for(const action of [control,editor,run,f.run])expect(action).not.toHaveBeenCalled()
      }finally{f.panel.dispose();vi.useRealTimers()}
    },
  )

  it.each(['stop','silence','new','binding','expired','overlap','invalid'])(
    'overlaps a measured navigation pause with both decoders and keeps the next turn live: %s',async scenario=>{
    const text='切换到工作首页'
    const {f, reader, control, run, editor, binding}=pairedCapture(async()=>text)
    try{
      startPhrase(f,text)
      const first=f.turns[0]!
      first.receive({type:'partial',text})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      vi.useFakeTimers()
      f.emit({type:'state',state:'transcribing'})
      const continuationMs=scenario==='invalid'?Infinity:scenario==='expired'?0:250
      f.emit({type:'utterance',text,continuationMs})
      await vi.advanceTimersByTimeAsync(10)
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(first.signal.aborted).toBe(true)
      if(scenario==='expired'||scenario==='invalid'){
        expect(control).toHaveBeenCalledOnce()
        return
      }
      expect(control).not.toHaveBeenCalled()
      if(scenario==='new'){
        f.emit({type:'partial',text:'帮我打开'})
        await vi.advanceTimersByTimeAsync(30)
        expect(control).toHaveBeenCalledOnce()
        return
      }
      if(scenario==='binding')binding.sessionId='other'
      await vi.advanceTimersByTimeAsync(219)
      expect(control).not.toHaveBeenCalled()
      if(scenario==='stop'||scenario==='overlap') {
        f.emit({type:'command-lead'})
        await vi.advanceTimersByTimeAsync(82)
        expect(control).not.toHaveBeenCalled()
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
        await vi.advanceTimersByTimeAsync(421)
        expect(control).not.toHaveBeenCalled()
        f.emit({type:'partial',text:'先'})
        await vi.advanceTimersByTimeAsync(417)
        f.emit({type:'partial',text:scenario==='stop'?'先别动':'先打开'})
      }
      await vi.advanceTimersByTimeAsync(25)
      expect(control).toHaveBeenCalledTimes(['silence','overlap'].includes(scenario)?1:0)
      for(const op of [run,editor,f.run])expect(op).not.toHaveBeenCalled()
    }finally{f.panel.dispose();vi.useRealTimers()}
  })

  it.each([
    ['knowledge','帮我切回经验记忆页签','帮我切回经验记忆液铅。'],
    ['integrations','现在换回插件这个选项卡','现在唤回插件这个选项卡。'],
    ['scheduled','换到已开启这个标签','换道已开启这个标签。'],
    ['scheduled','先把已完成那栏打开','先把已完成纳兰打开。'],
  ])('confirms only a redundant role or one verb sound for the unchanged visible %s option',async(mode,words,hosted)=>{
    for(const scenario of ['pair','full','missing','stale','withdraw']){
      let scene=scenario==='missing'?undefined:5
      const {binding,f,say,run,control,editor}=pairedCapture(async()=>scenario==='pair'?words:undefined,()=>scene)
      try{
        binding.mode=mode
        const first=say(words,[hosted.slice(0,-1)])
        if(scenario==='stale')scene=6
        if(scenario!=='pair'){
          await vi.waitFor(()=>expect(first.finished).toBe(true))
          first.receive({type:'final',text:scenario==='withdraw'?hosted+'算了':hosted})
        }
        if(scenario==='pair'||scenario==='full'){
          await vi.waitFor(()=>expect(run,scenario).toHaveBeenCalledOnce(),{timeout:600})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:words,local:words,binding,readOnly:false})
        }else{
          await new Promise(r=>setTimeout(r,70))
          expect(run.mock.calls.filter(([a])=>a.local===words&&a.text===words)).toEqual([])
        }
        for(const action of [control,editor,f.run]) expect(action).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it.each(['normal','withdraw','next','expired'])('honors only the unused native pause for a visible tab (%s)',async scenario=>{
    const text='帮忙换回已完成那个标签'
    const {f,reader,control,run,editor}=pairedCapture(async()=>text,()=>4)
    try{
      startPhrase(f,text)
      const first=f.turns[0]!
      first.receive({type:'partial',text})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      vi.useFakeTimers()
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text,continuationMs:scenario==='expired'?0:252})
      await vi.advanceTimersByTimeAsync(158)
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(run).toHaveBeenCalledTimes(scenario==='expired'?1:0)
      if(scenario==='withdraw'||scenario==='next'){
        f.emit({type:'command-lead'})
        await vi.advanceTimersByTimeAsync(107)
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
        await vi.advanceTimersByTimeAsync(418)
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'partial',text:scenario==='withdraw'?'算':'搜索'})
        await vi.advanceTimersByTimeAsync(175)
        if(scenario==='withdraw'){
          expect(run).not.toHaveBeenCalled()
          f.emit({type:'partial',text:'算了不要切'})
        }
      }
      await vi.advanceTimersByTimeAsync(258)
      expect(run).toHaveBeenCalledTimes(scenario==='withdraw'?0:1)
      for(const op of [control,editor,f.run])expect(op).not.toHaveBeenCalled()
    }finally{f.panel.dispose();vi.useRealTimers()}
  })

  it.each(['defer','withdraw','later','next'])('revokes only an outstanding pane result during a measured pause (%s)',async scenario=>{
    const text='收起一下左边栏'
    const {f,reader,control,run,editor}=pairedCapture(async()=>text)
    try{
      startPhrase(f,text)
      const first=f.turns[0]!
      first.receive({type:'partial',text})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      vi.useFakeTimers()
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text,continuationMs:210})
      await vi.advanceTimersByTimeAsync(120)
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(control).not.toHaveBeenCalled()
      if(scenario==='withdraw'||scenario==='next'){
        f.emit({type:'command-lead'})
        await vi.advanceTimersByTimeAsync(112)
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
        await vi.advanceTimersByTimeAsync(427)
        f.emit({type:'partial',text:scenario==='withdraw'?'算':'打开'})
        await vi.advanceTimersByTimeAsync(260)
        if(scenario==='withdraw'){
          expect(control).not.toHaveBeenCalled()
          f.emit({type:'partial',text:'算了别做了'})
        }
      }
      await vi.advanceTimersByTimeAsync(941)
      if(scenario==='later')f.emit({type:'partial',text:'算了别做了'})
      expect(control).toHaveBeenCalledTimes(scenario==='withdraw'?0:1)
      for(const op of [run,editor,f.run])expect(op).not.toHaveBeenCalled()
    }finally{f.panel.dispose();vi.useRealTimers()}
  })

  it('checks reader health on the next audio even if a hosted spare already exists', async () => {
    const text = '打开表格'
    const { f, reader, control, say } = pairedCapture(async () => text)
    try {
      f.emit({type:'state',state:'listening'})
      await vi.waitFor(() => expect(f.turns).toHaveLength(1))
      reader.ready = false
      reader.prepare.mockImplementation(() => { reader.ready = true })
      const first = say(text)
      await vi.waitFor(() => expect(control).toHaveBeenCalledOnce(), { timeout:500 })
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(first.signal.aborted).toBe(true)
    } finally { f.panel.dispose() }
  })

  it.each(['missing','changed','wrong tab'])('withholds a two-part page jump when the target is %s',async reason=>{
    const text='先帮我把插件中心打开接着点一下应用那个标签'
    let version=reason==='missing'?undefined:5
    const {f,say,run,reader,control,editor}=pairedCapture(async()=>{
      if (reason==='changed') version=6
      return reason==='wrong tab'?text.replace('应用','技能'):text
    },()=>version)
    try {
      const first=say(text,[text.slice(0,5)])
      if(reason==='changed') {
        await vi.waitFor(()=>expect(first.signal.aborted).toBe(true))
        expect(f.draw.mock.lastCall?.[0].speechHint).toMatch(/页面或任务已变化/)
      } else {
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        first.receive({type:'final',text:'算了'})
      }
      if(reason==='missing')expect(reader.decode).not.toHaveBeenCalled()
      else await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
      await new Promise(resolve=>setTimeout(resolve,20))
      for(const op of [run,editor,control,f.run]) expect(op).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })

  it.each(['劳驾进入知识库接着点一下经验记忆这个页签','请帮我切到插件中心然后选技能这一类',
    '请帮我把插件中心打开接着点一下技能这一栏','先调出知识库接着切到经验记忆',
    '麻烦帮我把定时任务打开再帮我只看已开启的任务','我想去定时任务然后把状态切成已完成',
    '麻烦回到插件中心然后选中MCP按钮','点开知识库那一页然后点一下经验记忆',
    '帮我打开知识库然后切到经验记忆','去定时任务后选已完成这个标签'])(
    'confirms a complete route and its own fixed tab before the hosted final %s',async text=>{
      const {f,say,run,editor,control,reader}=pairedCapture(async()=>text,()=>3)
      const first=say(text,[text.slice(0,5)])
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:480})
      expect(first.signal.aborted).toBe(true)
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(run.mock.lastCall?.[0]).toMatchObject({text,local:text,readOnly:false})
      expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
      for(const op of [editor,control,f.run])expect(op).not.toHaveBeenCalled()
      f.panel.dispose()
    })

  it.each([
    ['knowledge','快在标签里点开文件资料'],
    ['knowledge','赶紧把标签换成经验记忆吧'],
    ['integrations','帮我把分类里那个MCP点开吧就这一个'],
    ['scheduled','请在页签里选一下已暂停'],
  ])('binds a selector-first request to a matching scene and two complete local readings %s %s',async(mode,text)=>{
    const {f,say,run,editor,control,reader,binding}=pairedCapture(async()=>text,()=>5)
    try {
      binding.mode=mode
      const first=say(text,[text.slice(0,4)])
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:600})
      expect(first.signal.aborted).toBe(true)
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(run.mock.lastCall?.[0]).toMatchObject({text,local:text,readOnly:false})
      expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
      for(const op of [editor,control,f.run]) expect(op).not.toHaveBeenCalled()
    } finally { f.panel.dispose() }
  })

  it.each(['把任务类型改成组件任务','状态选已完成，再把类型改成组件任务',
    '请你把任务状态改成已暂停','麻烦你把任务状态选成已开启，然后把类型改成全局任务。',
    '帮我先把类型改成组件任务再帮我任务状态改为全部'])('keeps exact form assignments in the confirmed list %s',async text=>{
    const {f,say,run,editor,control,reader}=pairedCapture(async()=>text,()=>3)
    const first=say(text)
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:600})
    expect(first.signal.aborted).toBe(true)
    expect(reader.decode).toHaveBeenCalledOnce()
    expect(run.mock.lastCall?.[0]).toMatchObject({text,local:text,readOnly:false})
    for(const op of [editor,control,f.run]) expect(op).not.toHaveBeenCalled()
    f.panel.dispose()
  })

  it.each([
    ['integrations','给我选一下MCP分类再把搜索框里的字删掉','给我选一下 MCP 分类，再把搜索框里的字删掉。'],
    ['scheduled','把类型改成全局任务再把搜索框里的内容删除','把类型改成全局任务，再把搜索框里的内容删除。'],
  ])('keeps a named filter and its search input together through the partial erase verb on %s',async(mode,local,hosted)=>{
    for(const stop of [false,true]){
      const {f,run,binding,editor,control}=pairedCapture(async()=>undefined)
      try{
        binding.mode=mode
        startPhrase(f, local.slice(0,2))
        const first=f.turns[0]!
        for(const text of [local.slice(0,5),local.slice(0,-1),local])f.emit({type:'partial',text})
        if(stop)f.emit({type:'partial',text:local+'，算了'})
        f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:local})
        if(!stop)await vi.waitFor(()=>expect(first.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        first.receive({type:'final',text:hosted})
        if(stop){
          await new Promise(r=>setTimeout(r,65))
          expect(run).not.toHaveBeenCalled()
        }else{
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
          expect(run.mock.lastCall?.[0]).toMatchObject({local,binding,readOnly:false})
        }
        for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it.each([
    ['请查一下今日简报','请查一下今日简报。'],
    ['在当前列表里收周报','在当前列表里搜周报。'],
    ['删掉搜索内容','删掉搜索内容。'],
    ['立马把知识库的经验记忆标签翻出来','立马把知识库的经验记忆标签翻出来。'],
    ['快去插件中心给我瞧瞧技能分类吧','快去插件中心，给我瞧瞧技能分类吧。'],
  ])('routes a conversational lookup for final, scoped verification only: %s',async(local,hosted)=>{
    const {f,say,run,editor,control}=pairedCapture(async()=>undefined)
    try {
      const first=say(local)
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      first.receive({type:'final',text:hosted})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(run.mock.lastCall?.[0]).toMatchObject({local,readOnly:false})
      for(const action of [editor,control,f.run]) expect(action).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })

  it.each([
    ['knowledge','现在切到文件资料'],['knowledge','再切到经验记忆'],
    ['integrations','现在切到技能标签'],['scheduled','然后筛选已暂停的任务'],
    ['integrations','麻烦帮我切到技能那一栏'],['knowledge','请切到文件资料这个选项卡'],
    ['integrations','替我切换到应用分类'],['scheduled','换到已完成那栏'],
    ['knowledge','切到经验记忆这一项'],['integrations','来吧换到插件那一个选项'],
    ['scheduled','帮我把已开启那栏打开'],['scheduled','换回已暂停那一页'],
    ['scheduled','我要看全部这一栏'],['integrations','现在调成技能'],
  ])('races only a visible and corroborated switch in %s for %s',async(mode,words)=>{
    for(const scenario of ['confirmed','missing','moved','different','withdrawn']){
      let scene=scenario==='missing'?undefined:3
      const {binding,say,f,run,reader,control,editor}=pairedCapture(async()=>{
        if(scenario==='moved') scene=4
        return scenario==='different'?words+'再清空搜索框':words
      },()=>scene)
      try{
        binding.mode=mode
        const first=say(words,[scenario==='withdrawn'?words+'算了':words.slice(0,-1)])
        if(scenario==='confirmed'){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:400})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:words,local:words,binding,readOnly:false})
          expect(first.signal.aborted).toBe(true)
          expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired'})
        }else{
          await new Promise(resolve=>setTimeout(resolve,65))
          if(scenario==='missing')expect(reader.decode).not.toHaveBeenCalled()
          expect(run,scenario).not.toHaveBeenCalled()
          first.receive({type:'final',text:'算了'})
        }
        for(const action of [control,editor,f.run])expect(action).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })
  it.each(['麻烦你清空搜索框里的字','现在把搜索关键字清掉','请清除当前搜索词'])(
    'only accelerates a literal search reset on an unchanged visible list and matching local finals %s', async words => {
    for(const state of ['scheduled','integrations','note','hidden','stale','changed','withdrawn']) {
      let scene = state==='hidden' ? undefined : 5
      const {binding,say,f,run,reader,control,editor} = pairedCapture(async()=>{
        if(state==='stale') scene=6
        return state==='changed'? '清空搜索框和筛选' : words
      },()=>scene)
      try {
        binding.mode=['note','integrations'].includes(state) ? state : 'scheduled'
        const first=say(words,[state==='withdrawn'? words+'算了' : words.slice(0,-1)])
        if (state==='scheduled'||state==='integrations') {
          await vi.waitFor(()=>expect(run,state).toHaveBeenCalledOnce(),{timeout:450})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:words,local:words,binding,readOnly:false})
          expect(first.signal.aborted).toBe(true)
          expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
        } else {
          await new Promise(r=>setTimeout(r,70))
          if(state==='note'||state==='hidden') expect(reader.decode).not.toHaveBeenCalled()
          expect(run,state).not.toHaveBeenCalled()
          first.receive({type:'final',text:'算了'})
        }
        for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
      } finally {f.panel.dispose()}
    }
  })

  it.each(['请帮我切到插件','换回应用','再切回技能','切换到MCP'])(
    'treats a bare switch as a verified choice in the current plugin center %s',async text=>{
      const {binding,say,f,run,editor,control}=pairedCapture(async()=>text,()=>4)
      try{
        binding.mode='integrations'
        const pending=say(text)
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.lastCall?.[0]).toMatchObject({text,local:text,binding,readOnly:false})
        expect(pending.signal.aborted).toBe(true)
        for(const op of [editor,control,f.run])expect(op).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    },
  )

  it.each(['能不能帮我点一下左边的聊天','您能否给我点击左边的表格','可不可以替我点开左侧栏的演示文稿'])(
    'requires the bound left rail before pairing a polite click %s',async text=>{
      const {say,f,run,editor,control}=pairedCapture(async()=>text,()=>4)
      try{
        const pending=say(text)
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.lastCall?.[0]).toMatchObject({text,local:text,readOnly:false})
        expect(pending.signal.aborted).toBe(true)
        for(const op of [editor,control,f.run])expect(op).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    },
  )

  it('checks a mid-command question mark against a complete repeated decision on the unchanged selector',async()=>{
    for(const [mode,device,hosted] of [
      ['integrations','帮我把分类改成技能吧现在就做','帮我把分类改成技能吧？现在就做。'],
      ['integrations','帮我把分类改成技能吧 ，现在就做','帮我把分类改成技能吧？现在就做。'],
      ['scheduled','把任务状态改成已暂停吧， 现在就切','把任务状态改成已暂停吧 ？现在就切。'],
      ['integrations','帮我把分类里那个MCP点开吧就这一个','帮我把分类里那个 MCP 点开吧？就这一个。'],
      ['scheduled','把任务状态改成已暂停吧现在就切','把任务状态改成已暂停吧？现在就切。'],
      ['knowledge','把标签切到经验记忆吧就这一个','把标签切到经验记忆吧？就这一个。']
    ] as const){
      for(const fault of ['none','new page','hidden','lost urgency','other label','final question']){
        let scene=8
        const {binding,say,f,run,editor,control}=pairedCapture(async()=>undefined,()=>fault==='hidden'?undefined:scene)
        try{
          binding.mode=mode
          const first=say(device)
          await vi.waitFor(()=>expect(first.finished).toBe(true))
          expect(run).not.toHaveBeenCalled()
          if(fault==='new page')scene++
          first.receive({type:'final',text:fault==='lost urgency'?hosted.replace(/？.*$/u,'？'):
            fault==='other label'?hosted.replace(/技能|已暂停|MCP|经验记忆/u,'插件'):
            fault==='final question'?hosted.replace(/。$/u,'？'):hosted})
          if(fault==='none'){
            await vi.waitFor(()=>expect(run,device).toHaveBeenCalledOnce())
            expect(run.mock.lastCall?.[0]).toMatchObject({text:device,local:device,readOnly:false})
          }else{
            await new Promise(resolve=>setTimeout(resolve,24))
            expect(run.mock.lastCall?.[0]?.text,fault).not.toBe(device)
          }
          for(const op of [editor,control,f.run])expect(op).not.toHaveBeenCalled()
        }finally{f.panel.dispose()}
      }
    }
  })
  it('dispatches a corroborated role only to the live client control path',async()=>{
    const literal='请选一下已开启这个页签'
    const {f,say,run,editor,control,reader}=pairedCapture(async()=>undefined)
    const first=say(literal)
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    first.receive({type:'final',text:'请选一下已开启这个夜间。'})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    expect(run.mock.lastCall?.[0]).toMatchObject({text:literal,local:literal,readOnly:false})
    for(const op of [editor,control,f.run,reader.decode]) expect(op).not.toHaveBeenCalled()
    f.panel.dispose()
  })

  it.each(['stable','missing','stale','hidden'])('keeps a colloquial option inside its visible list: %s',async scene => {
    const text = '接下来选一下已完成那个标签'
    let release!: () => void
    const pending = new Promise<void>(resolve => { release = resolve })
    let version: number | undefined = scene === 'missing' ? undefined : 17
    const {f,reader,say,run,editor,control}=pairedCapture(async () => {await pending; return text},() => version)
    const first = say(text,['接下来选一下'])
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    if (scene !== 'missing') await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
    if (scene === 'stale') version = 18
    if (scene === 'hidden') version = undefined
    release()
    if (scene==='stable') {
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
    } else {
      if (scene==='missing') {
        expect(reader.decode).not.toHaveBeenCalled()
        first.receive({type:'final',text:'取消'})
      }
      await new Promise(resolve=>setImmediate(resolve))
      expect(run).not.toHaveBeenCalled()
    }
    for(const op of [editor,control,f.run]) expect(op).not.toHaveBeenCalled()
    f.panel.dispose()
  })

  it.each([
    ['帮我搜一下东港', '东港'],
    ['帮我搜一下冬岗。', '冬岗'],
    ['帮我搜一下冬港', undefined],
    ['搜一下东港', undefined],
    ['帮我搜一下东港别动', undefined],
  ])('checks the entire third reading only after a disputed list search has two finals: %s', async (other,expected) => {
    const { f, say, reader, run, control, editor } = pairedCapture(async () => other)
    const first = say('帮我搜一下冬岗', ['帮我搜一下'])
    await vi.waitFor(() => expect(first.finished).toBe(true))
    expect(reader.decode).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    first.receive({type:'final', text:'帮我搜一下东港。'})
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    expect(reader.decode).toHaveBeenCalledOnce()
    expect(run.mock.lastCall?.[0].searchWitness).toBe(expected)
    for (const otherAction of [control, editor, f.run]) expect(otherAction).not.toHaveBeenCalled()
    f.panel.dispose()
  })

  it.each([
    ['然后在列表里搜合同清单杯', '然后在列表里搜合同清单呗。', true, 1],
    ['在当前列表里搜海边课程倍', '在当前列表里搜海边课程呗', true, 1],
    ['在列表里搜博览会杯', '在列表里搜博览会杯。', false, 1],
    ['在列表里搜世界杯', '在列表里搜世界杯。', false, 1],
    ['帮我搜保温杯', '帮我搜保温杯', false, 1],
    ['在列表里搜博览会杯', '在列表里搜展览会呗', false, 1],
    ['在列表里搜博览会杯', '搜博览会呗', false, 1],
    ['在列表里搜博览会杯', '在列表里搜博览会呗然后点第一个', false, 1],
    ['在列表里搜博览会杯', '', false, 1],
    ['在列表里搜博览会', '在列表里搜博览会呗', false, 0],
    ['在列表里搜清单', '在列表里搜清单', false, 0],
  ] as const)('checks a disputed final particle without supplying a shorter query %s / %s',
    async (text, other, veto, calls) => {
      const {f,say,reader,run,editor,control}=pairedCapture(async()=>other)
      try {
        const first=say(text,[text.slice(0,-1),text])
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        expect(reader.decode).not.toHaveBeenCalled()
        first.receive({type:'final',text:text+'。'})
        if (veto) {
          await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]?.speechHint).toContain('关键词'))
          expect(run).not.toHaveBeenCalled()
        } else {
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
          const command=run.mock.lastCall![0]
          expect(command.text).toContain(text)
          expect(command.searchWitness).toBeUndefined()
        }
        expect(reader.decode).toHaveBeenCalledTimes(calls)
        for (const action of [editor,control,f.run]) expect(action).not.toHaveBeenCalled()
      } finally { f.panel.dispose() }
    })

  it.each([
    ['帮我搜何', '帮我搜何验', true, 1],
    ['帮我搜何', '帮我搜河岸', false, 1],
    ['帮我搜荷页', '帮我搜荷页', true, 1],
    ['帮我搜何', '帮我搜何', false, 1],
    ['帮我搜何', '帮我搜何验吗', false, 1],
    ['帮我搜何', '帮我搜何验然后点第一项', false, 1],
    ['帮我搜何', '帮我搜荷叶', false, 1],
    ['帮我搜荷', '帮我搜何验', false, 0],
    ['帮我', '帮我搜何验', false, 0],
  ] as const)('vetoes a revised short search only when a separate local reading backs its abandoned spelling %s / %s',
    async (partial, other, veto, decodes) => {
      const {f,say,reader,run,editor,control}=pairedCapture(async()=>other)
      try {
        const final='帮我搜荷叶'
        const first=say(final,[])
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        first.receive({type:'partial',text:partial})
        first.receive({type:'partial',text:final})
        expect(reader.decode).not.toHaveBeenCalled()
        first.receive({type:'final',text:final+'。'})
        if (veto) {
          await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]?.speechHint).toContain('关键词'))
          expect(run).not.toHaveBeenCalled()
        } else {
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
          expect(run.mock.lastCall?.[0].searchWitness).toBeUndefined()
        }
        expect(reader.decode).toHaveBeenCalledTimes(decodes)
        for (const action of [editor,control,f.run]) expect(action).not.toHaveBeenCalled()
      } finally { f.panel.dispose() }
    })

  it.each(['same','hidden','changed','otherVerb','differentOption','differentTerm'])('resolves only the word after an unchanged named list tab: %s',async reason=>{
    let version = reason==='hidden'?undefined:11
    const label='替我点击已暂停按钮'
    const device=label+'然后搜冬港'
    const hosted=label+'，然后搜东港。'
    const {f,say,reader,run,editor,control}=pairedCapture(async()=>{
      if(reason==='changed')version=12
      return reason==='differentTerm'?label+'然后搜东岗':device
    },word=>word===label?version:undefined)
    try {
      const first=say(device,[label+'，然后搜'])
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      first.receive({type:'final',text:reason==='otherVerb'?hosted.replace('点击','选择'):
        reason==='differentOption'?hosted.replace('已暂停','已完成'):hosted})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      const command=run.mock.lastCall![0]
      if(reason==='same') expect(command).toMatchObject({local:device,text:hosted,searchWitness:'冬港',searchScene:11})
      else expect(command.searchWitness).toBeUndefined()
      if(['hidden','otherVerb','differentOption'].includes(reason))expect(reader.decode).not.toHaveBeenCalled()
      else expect(reader.decode).toHaveBeenCalledOnce()
      for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })

  it.each([
    ['现在查找档案','现在查招档案。','现在查找档案',true],
    ['然后搜一下东区','然后嗖一下东区。','然后搜一下东区。',true],
    ['替我收一下会议','替我搜一下会议。','替我搜一下会议',true],
    ['现在查找档案','现在查招档案。','现在查招档案',false],
    ['然后搜一下东区','然后嗖一下东区。','搜一下东区',false],
    ['现在查找档案','现在查招档案。','现在查找档案，别动',false],
  ] as const)('requires a complete independent hearing of the search verb: %s, %s, %s',async(device,hosted,third,write)=>{
    const {f,say,reader,run,control,editor}=pairedCapture(async()=>third,()=>46)
    try {
      const first=say(device,[hosted.slice(0,2)])
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(reader.decode).not.toHaveBeenCalled()
      expect(run).not.toHaveBeenCalled()
      first.receive({type:'final',text:hosted})
      await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
      if(write){
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.lastCall?.[0]).toMatchObject({local:device,text:hosted,searchWitness:device.slice(-2),searchScene:46,readOnly:false})
      }else expect(run).not.toHaveBeenCalled()
      for(const wrong of [control,editor,f.run])expect(wrong).not.toHaveBeenCalled()
    } finally { f.panel.dispose() }
  })

  it('drops the search verb decision if the query field was remounted during transcription',async()=>{
    let seq=10
    const device='然后搜一下东区'
    const {f,say,reader,run,control,editor}=pairedCapture(async()=>{seq++;return device},()=>seq)
    try {
      const first=say(device,['然后'])
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      first.receive({type:'final',text:'然后嗖一下东区。'})
      await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
      for(const wrong of [run,control,editor,f.run])expect(wrong).not.toHaveBeenCalled()
    } finally { f.panel.dispose() }
  })

  it('checks a complete third hearing on a named tab before resolving a 查一下 search',async()=>{
    const label='点击已暂停那个标签'
    const device=label+'再帮我查一下冬港'
    const hosted=label+'，再帮我查一下东港。'
    for (const [third,expected] of [[hosted,'东港'],[device,'冬港'],['东港',undefined],
      [device.replace('帮我',''),undefined],[device+'别动',undefined]] as const) {
      const {f,say,reader,run}=pairedCapture(async()=>third,word=>word===label?31:undefined)
      try {
        const first=say(device,[label+'，再帮我查一下'])
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        expect(reader.decode).not.toHaveBeenCalled()
        first.receive({type:'final',text:hosted})
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.lastCall![0].searchWitness,third).toBe(expected)
        expect(run.mock.lastCall![0].searchScene).toBe(expected?31:undefined)
        expect(reader.decode).toHaveBeenCalledOnce()
      } finally {f.panel.dispose()}
    }
  })

  it.each([
    ['劳驾搜索框填上冬港。','same','冬港'],
    ['劳驾搜索框填上东港','same','东港'],
    ['劳驾搜索框填上西港','same',undefined],
    ['劳驾搜索框填上冬，港','same',undefined],
    ['搜索框填上东港','same',undefined],
    ['劳驾搜索框填上东港然后打开','same',undefined],
    ['劳驾搜索框填上冬港','missing',undefined],
    ['劳驾搜索框填上冬港','moved',undefined],
  ] as const)('checks the complete search box command against the original scene (%s, %s)',async(third,mode,expected)=>{
    let scene=mode==='missing'?undefined:7
    const device='劳驾搜索框填上冬港'
    const {f,reader,say,run,editor}=pairedCapture(async()=>{
      if (mode==='moved')scene=9
      return third
    },label=>label===device?scene:undefined)
    try {
      const stream=say(device,['劳驾','劳驾搜索框填上'])
      await vi.waitFor(()=>expect(stream.finished).toBe(true))
      expect(reader.decode).not.toHaveBeenCalled()
      stream.receive({type:'final',text:'劳驾搜索框填上东港。'})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(reader.decode).toHaveBeenCalledTimes(mode==='missing'?0:1)
      expect(run.mock.lastCall?.[0].searchWitness).toBe(expected)
      expect(run.mock.lastCall?.[0].searchScene).toBe(expected?7:undefined)
      expect(editor).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  })

  it('does not extend box dictation past a short independent literal',()=>{
    const d='请在搜索框里输入海湾', c='请在搜索框里输入海弯'
    expect(disputedBoxSearch(d,c+'。')).toEqual({device:'海湾',hosted:'海弯'})
    for(const other of [d,'你说'+c,c+'吗',c+'？',c+'然后提交',c.replace('输入','填上'),
      c.replace('请',''),c.replace('搜索框','检索框'),c.replace('海弯','海'),c.replace('海弯','海港市')])
      expect(disputedBoxSearch(d,other),other).toBeUndefined()
    for(const prefix of ['他说','不必','如果','先别','告诉我','点击插件然后','']) {
      const a=prefix+d, b=prefix+c
      if(prefix)expect(disputedBoxSearch(a,b)).toBeUndefined()
      for(const t of ['确认吗','别动','密码','删除','算了','先不','再点','口令','等等','取消','转账','验证码','算了吧',
        '两个字','然后回车','还是原来','上一条','点开第一项','最后一行','点第三个','下一页'])
        expect(disputedBoxSearch(a+t,b+t),t).toBeUndefined()
    }
  })

  it('does not break a tie on a verb, a question, a retraction, a protected word or a chain', () => {
    for (const [one,two] of [
      ['帮我查一下东港','帮我查一下冬港'],
      ['搜一下东港','查找冬岗'], ['搜东港','搜东港'], ['搜索东港会议','搜索冬岗'],
      ['搜一下东港吗','搜一下冬岗吗'],['搜一下东港？','搜一下冬岗？'],
      ['帮我搜索密码','帮我搜索冬港'],['搜东港然后搜索记录','搜冬岗然后搜索记录'],
      ['别搜索东港','别搜索冬岗'],['点已暂停然后搜东港','点已暂停然后搜冬岗'],
      ['搜东港别动','搜冬岗别动'],['在草稿里写东港','在草稿里写冬岗'],
    ]) expect(disputedListSearch(one!,two!),one).toBeUndefined()
  })

  it.each(['page','stop','withdrawal','decoder'])('dismisses the third reading on %s',async reason => {
    let ready!: () => void
    const pending = new Promise<void>(resolve => { ready = resolve })
    const { f, say, reader, run, binding, editor, control } = pairedCapture(async () => {
      await pending
      if (reason==='decoder') throw Error('offline')
      return '搜索东港'
    })
    const first = say('搜索冬岗',reason==='withdrawal'?['搜索东港别动','搜索东港']:['搜索东港'])
    await vi.waitFor(() => expect(first.finished).toBe(true))
    first.receive({type:'final',text:'搜索东港。'})
    if (reason!=='withdrawal') await vi.waitFor(() => expect(reader.decode).toHaveBeenCalledOnce())
    if (reason==='page') binding.generation='new'
    if (reason==='stop') f.panel.microphone()
    ready()
    if (reason==='stop') {
      expect(reader.decode.mock.calls[0]?.[1].aborted).toBe(true)
      expect(run).not.toHaveBeenCalled()
    } else {
      await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
      expect(run.mock.lastCall?.[0].searchWitness).toBeUndefined()
    }
    if (reason==='withdrawal') expect(reader.decode).not.toHaveBeenCalled()
    for (const action of [editor, control, f.run]) expect(action).not.toHaveBeenCalled()
    f.panel.dispose()
  })

  it('requires two whole on-device readings of a revised choice without streaming the held negative', async () => {
    for (const [phrase, result] of [
      ['先别点已暂停，我要点的是已开启', '已开启'],
      ['点已暂停，不对，改点已完成标签', '已完成'],
      ['先选已开启，不对，改点已完成标签', '已完成'],
      ['不是全部，请点已开启这个选项', '已开启'],
      ['不要选已完成，选已暂停标签', '已暂停'],
    ]) {
      const { f, run, control, editor, reader } = pairedCapture(async () => phrase + '。')
      startPhrase(f, phrase!)
      f.emit({ type: 'command-reset', witness: phrase, peer: '', reviewTail: Buffer.alloc(4800, 2) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: phrase })
      await vi.waitFor(() => expect(run).toHaveBeenCalledOnce(), { timeout: 500 })
      expect((run.mock.calls as unknown[][])[0]?.[0]).toMatchObject({ text: '点击' + result + '标签', readOnly: false })
      expect(reader.decode.mock.calls[0]?.[0]).toHaveLength(8000)
      expect(f.turns.every(t => !t.frames.length && !t.finished)).toBe(true)
      expect(f.draw.mock.lastCall?.[0]).toMatchObject({ recognition: 'paired', cloudResults: 0 })
      expect(control).not.toHaveBeenCalled()
      expect(editor).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
      f.panel.dispose()
    }
  })

  it('requires two whole readings of the switched choice, correction and replacement on the same page',async()=>{
    const book = '先切到文件资料，刚才那个说错了，选中经验记忆这个选项'
    const tab = '请选插件这一栏，我说反了，切换到技能那个标签'
    const status = '帮我点已开启，不对，选一下已暂停那一栏'
    const repeated = '请点已暂停，不对，我说的是已完成，还是选已完成吧'
    const switched = '已完成那个不选了，直接把任务状态筛选设为已开启'
    const category = '应用这个不点了，还是把分类换成技能吧'
    for (const [page, words, other, target] of [
      ['scheduled',repeated,repeated,'已完成'],
      ['scheduled',switched,switched,'已开启'],
      ['integrations',category,category,'技能'],
      ['scheduled',category,category,''],
      ['scheduled',repeated,repeated.replace('暂停','开启'),''],
      ['scheduled',switched,switched.replace('已开启','已暂停'),''],
      ...[repeated.replace('还是选已完成','还是选全部'),repeated.replace('我说的是','他说的是'),
        repeated+'吗', repeated.replace('点已暂停','点技能'), repeated.replace('点已暂停','点已完成'),
        switched.replace('状态','名称'),switched.replace('已开启','插件'),switched+'别动了',switched+'删除',
        switched.replace('不选了','选了'), '如果'+switched].map(text=>['scheduled',text,text,'']),
      ['knowledge',book,book,'经验记忆'],
      ['integrations',tab,tab,'技能'],
      ['scheduled',status,status,'已暂停'],
      ['scheduled',book,book,''],
      ['knowledge',book,book.replace('那个','这个'),''],
      ['integrations',tab,tab.replace('插件','应用'),''],
      ['scheduled',status,status.replace('暂停','完成'),''],
      ...[book.replace('经验记忆','插件'),book+'算了',book+'吗',book.replace('刚才那个','他说'),
        '如果'+book,book.replace('说错了','没说错'),book.replace('选中','打开'),book+'点一下文件资料',
        book.replace('文件资料','经验记忆'),book.replace('这个选项','分类')].map(s => ['knowledge',s,s,''] as const),
    ] as const) {
      const {f,run,binding,editor,control}=pairedCapture(async()=>other+'。')
      try {
        binding.mode=page
        const witness = words === book || words === status ? words.slice(0,-1) : words
        startPhrase(f,witness)
        f.emit({type:'command-reset',witness,peer:'',reviewTail:Buffer.alloc(3200)})
        if (witness !== words) f.emit({type:'partial',text:words})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:words})
        if(target){
          await vi.waitFor(()=>expect(run,words).toHaveBeenCalledOnce(),{timeout:550})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+target+'标签',readOnly:false})
        }else{
          await new Promise(r=>setTimeout(r,22))
          expect(run,words).not.toHaveBeenCalled()
        }
        for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.frames.length&&!t.finished)).toBe(true)
      }finally{f.panel.dispose()}
    }
  })

  it('keeps a corrected named field local until both complete readings confirm the old and new options',async()=>{
    const status='任务状态我刚说已开启哎说错了选全部'
    const category='搭档应用那个不要了分类直接换成MCP现在就搞定'
    const tab='不要经验记忆文件资料那个页签才对'
    for(const [page,phrase,preview,other,target] of [
      ['scheduled',status,status,'任务状态我刚说已开启，哎说错了，选全部。','全部'],
      ['integrations',category,category.slice(0,-1),'搭档，应用那个不要了，分类直接换成 MCP，现在就搞定！','MCP'],
      ['knowledge',tab,tab,tab,'文件资料'],
      ['integrations','不要应用MCP那个分类才对','不要应用MCP那个分类才对','不要应用MCP那个分类才对','MCP'],
      ['scheduled',status,status,status.replace('已开启','已暂停'),''],
      ['scheduled',status,status,status.replace('全部','已完成'),''],
      ['scheduled',status,status,status+'别动',''],
      ['scheduled',category,category,category,''],
      ['integrations',category,category.slice(0,-1),category.slice(0,-1),''],
      ...[status.replace('任务状态','分类'),status.replace('已开启','全部'),status.replace('选全部','选插件'),
        status.replace('我刚说','他刚说'),'同事说'+status,status.replace('说错了','没说错'),status+'清空搜索框',
        status+'不要了',status+'吗',status+'不对',status+'不动了'].map(s=>['scheduled',s,s,s,''] as const),
      ...[category+'取消',category+'再点技能',category.replace('分类','状态'),category.replace('应用','MCP'),
        category.replace('换成','不要'),category.replace('MCP','已开启'),category.replace('分类',''),
        '不要应用技能那个分类对不对','不是插件技能这个分类才对'].map(s=>['integrations',s,s,s,''] as const),
    ] as const) {
      const {f,run,binding,editor,control}=pairedCapture(async()=>other)
      try {
        binding.mode=page
        startPhrase(f,preview)
        f.emit({type:'command-reset',witness:preview,peer:'',reviewTail:Buffer.alloc(4000)})
        if(preview!==phrase)f.emit({type:'partial',text:phrase})
        f.emit({type:'state',state:'transcribing'})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:phrase})
        if(target){
          await vi.waitFor(()=>expect(run,phrase).toHaveBeenCalledOnce(),{timeout:500})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+target+'标签',readOnly:false})
        }else{
          await new Promise(resolve=>setTimeout(resolve,20))
          expect(run,phrase).not.toHaveBeenCalled()
        }
        for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.frames.length&&!t.finished)).toBe(true)
      }finally{f.panel.dispose()}
    }
  })

  it.each(['partial','final'])('blocks hosted-only quotation evidence even if the final omits it, %s',async stage=>{
    const text='点击已完成标签'
    const {f,run,editor,control,say}=pairedCapture(async()=>undefined)
    try{
      const lead='只。是举个例子，'
      const first=say(text,stage==='partial'?[lead, text]:[text])
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      first.receive({type:'final',text:stage==='partial'?text:lead+text})
      await new Promise(r=>setTimeout(r,55))
      for(const op of [run,editor,control,f.run])expect(op).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  })

  it('carries a spoken rejection through a directed switch, including the full former and new tab',async()=>{
    const choose='经验记忆先别选给我切到文件资料那一栏'
    const early=['经验','经验记忆','经验记忆先','经验记忆先别','经验记忆先别选','经验记忆先别选给我']
    const full=['经验记忆先别选给我切到文件资料',choose.slice(0,-2),choose.slice(0,-1)]
    const switched='点插件哦不对还是点技能'
    const filtered='状态筛选我不要已完成我想看已开启的'
    const changed='别选应用了现在换到技能去'
    for(const [mode,text,other,partials,expected] of [
      ['integrations','分类上我不想选MCP了现在给我切回应用','分类上我不想选 MCP 了，现在给我切回应用。',['分类上我不想选MCP了'],'应用'],
      ['integrations','分类先点插件呃我说错了换成技能就好','分类先点插件，呃，我说错了，换成技能就好。',['分类先点插件'],'技能'],
      ['integrations','分类先别选技能我临时改主意了选MCP那个','分类先别选技能，我临时改主意了，选 MCP 那个。',[],'MCP'],
      ['scheduled','状态先别选已暂停了现在改选已完成','状态先别选已暂停了，现在改选已完成。',[],'已完成'],
      ['scheduled','任务状态别选已完成直接改成已开启','任务状态别选已完成，直接改成已开启。',[],'已开启'],
      ['knowledge','不选文件资料现在给我点一下经验记忆那个标签','不选文件资料，现在给我点一下经验记忆那个标签。',[],'经验记忆'],
      ...['状态别选插件现在给我切回技能','分类上我不想选MCP了现在给我切回应用吗',
        '分类先点技能我说错了换成技能','分类先点插件我说错了换成文件资料',
        '分类先点插件我说错了技能','分类先点插件我说错了换成技能再点应用',
        '分类先点插件我说错了换成技能算了','分类先点插件我说错了换成技能再执行'].map(t=>['integrations',t,t,[],''] as const),
      ['knowledge',choose,'经验记忆先别选，给我切到文件资料那一栏。',early,'文件资料'],
      ['integrations',switched,'点插件，哦不对，还是点技能。',['点插件','点插件哦不对'],'技能'],
      ['scheduled',filtered,'状态筛选我不要已完成，我想看已开启的。',['状态筛选我不要已完成'],'已开启'],
      ['integrations',changed,'别选应用了，现在换到技能去。',['别选应用了'],'技能'],
      ['knowledge','别点文件资料了，还是选经验记忆','别点文件资料了还是选经验记忆。',['别点','别点文件资料了'],'经验记忆'],
      ['integrations','先别选应用了还是选中技能','先别选应用了，还是选中技能',['先别选应用了'],'技能'],
      ['scheduled','状态先选已暂停哎不对还是切到全部','状态先选已暂停，哎不对，还是切到全部。',['状态先选已暂停'],'全部'],
      ['scheduled','状态帮我选已开启哎说反了改成已完成','状态帮我选已开启，哎，说反了，改成已完成。',[],'已完成'],
      ['integrations','我要看技能哎说反了帮我选应用','我要看技能，哎，说反了，帮我选应用。',['我要看技能'],'应用'],
      ['knowledge','我想看文件资料我说错了请选经验记忆','我想看文件资料，我说错了，请选经验记忆。',[],'经验记忆'],
      ...['我要看技能说反了','我要看技能哎说反了应用','我想看技能说反了请选文件资料','我要看技能说反了请选插件吗',
        '我要看技能说反了请选技能','如果我要看技能说反了请选应用','我要看技能说反了请选应用算了'].map(t=>['integrations',t,t,[],''] as const),
      ['scheduled','状态先选已暂停哎不对还是切到全部','状态先选已暂停，哎不对，还是切到已完成。',[],''],
      ['knowledge','别点文件资料了还是选经验记忆','别点文件资料了还是别选经验记忆',[],''],
      ...['别选插件了还是选应用吗','别选插件了还是选应用算了','别选插件了还是选经验记忆','别选插件了还是选插件',
        '别选插件了还是选','别选插件了还是应用','别人说别选插件了还是选应用','别选插件了还是选应用顺便点MCP',
        '先别选应用了还是选中技能还是选插件'].map(t=>['integrations',t,t,[],''] as const),
      ['knowledge',choose,choose,[...early,'经验记忆先别选切到','经验记忆先别选切到文件',
        '经验记忆先别选切到文件文件资料',...full],'文件资料'],
      ['integrations',choose,choose,[],''],
      ['knowledge',choose,'文件资料先别选给我切到经验记忆那一栏',early,''],
      ['knowledge',choose,choose.replace('别选','选'),early,''],
      ['knowledge',choose,choose,early.concat('经验记忆先别选给我切到技能',...full),''],
      ['knowledge',choose,choose,early.concat('经验记忆先别选别切到文件资料',...full),''],
      ['scheduled',filtered,filtered.replace('已开启','已暂停'),[],''],
      ['integrations',changed,changed.replace('应用','插件'),[],''],
      ...['经验记忆先别选','经验记忆先别选给我切到','经验记忆先别选文件资料','经验记忆先别选给我切到应用那一栏',
        '经验记忆先别选给我切到经验记忆','他说'+choose,'如果'+choose,choose+'再打开第一项',choose+'吗',
        choose+'？',choose+'先别执行',choose+'不对',choose+'算了'].map(t=>['knowledge',t,t,[],''] as const),
      ...[switched+'还是选应用',changed+'吗','别选插件了现在换到全部去还是点应用'].map(t=>['integrations',t,t,[],''] as const),
      ...[filtered+'全改成已完成',filtered+'吗',filtered.replace('筛选','批量')].map(t=>['scheduled',t,t,[],''] as const),
    ] as const) {
      const {f,run,binding,control,editor}=pairedCapture(async()=>other)
      binding.mode=mode
      try{
        startPhrase(f,partials[0]??text)
        for(const value of [...partials.slice(1),text])f.emit({type:'partial',text:value})
        f.emit({type:'command-reset',witness:text,peer:text+'。',reviewTail:Buffer.alloc(3800)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text})
        if(expected){
          await vi.waitFor(()=>expect(run,text+' / '+partials.length).toHaveBeenCalledOnce(),{timeout:500})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+expected+'标签',readOnly:false})
        }else{
          await new Promise(resolve=>setTimeout(resolve,15))
          expect(run,text+' / '+other+' / '+partials).not.toHaveBeenCalled()
        }
        expect(f.turns.every(t=>!t.frames.length&&!t.finished)).toBe(true)
        for(const op of [control,editor,f.run])expect(op).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it('keeps an abandoned selector local and requires a complete replacement with its own role', async () => {
    const change = '别弄应用了现在马上换去技能这个分类'
    const swap = '不弄文件资料现在立刻选经验记忆那个标签'
    const back = '不要这个文件资料了帮我换回经验记忆'
    const revise = '别选已开启啦改选已暂停嘛'
    const correction = '应用那个说错了现在立刻把分类换成MCP'
    const hold = '不要选已暂停请选全部'
    const rejected = '不要选已开启'
    const merged = rejected + '悬疑'
    const replacement = rejected + '选已暂停标签'
    for (const [mode, text, other, partials, expected] of [
      ['integrations','别用MCP现在立刻选插件那个分类','别用 MCP，现在立刻选插件那个分类。',['别用MCP','别用MCP现在立刻选插件'],'插件'],
      ['integrations','别整技能了现在就选应用分类','别整技能了，现在就选应用分类！',[],'应用'],
      ['knowledge','经验记忆那个我不要了现在就换到文件资料','经验记忆那个我不要了，现在就换到文件资料。',['经验记忆那个我不要了'],'文件资料'],
      ['knowledge','你别管文件资料换到经验记忆那个标签去','你别管文件资料，换到经验记忆那个标签去！',[],'经验记忆'],
      ['knowledge','我不选文件资料要的是经验记忆','我不选文件资料，要的是经验记忆。',['我不选文件资料'],'经验记忆'],
      ['scheduled','状态调到已暂停啊说错了应该选已开启','状态调到已暂停，啊说错了，应该选已开启。',[],'已开启'],
      ['scheduled','把任务状态换成全部口误请改选已完成','把任务状态换成全部，口误，请改选已完成。',[],'已完成'],
      ['integrations','别用应用现在选插件分类','别用技能现在选插件分类',[],''],
      ['knowledge','我不选文件资料要的是经验记忆','我不选文件资料要的是经验记忆吗',[],''],
      ['scheduled','我不选文件资料要的是经验记忆','我不选文件资料要的是经验记忆',[],''],
      ['scheduled','状态调到已暂停说错了应该选已开启','状态调到已暂停应该选已开启',[],''],
      ...['别用应用了','别用应用了选技能状态','别管应用换到已暂停标签去','别整应用了现在就选插件分类再关闭',
        '别用应用现在就选应用分类','别用技能你不要选插件分类','你别管应用切换到技能标签去吗','你别管插件换到技能',
        '同事说我不选应用要的是技能','我不选应用要的是技能还是插件','我不选应用要的是技能取消',
        '技能我不要了现在就换到插件别动','技能我不要了现在就换到插件等等','技能我不要了现在就换到插件分类然后选应用',
        '状态调到应用说错了应该选技能'].map(s=>['integrations',s,s,[],''] as const),
      ['scheduled','不要选全部改成已完成','不要选全部，改成已完成。',['不要选全部改成已完','不要选全部改成已完成完'],'已完成'],
      ['scheduled','先别点已开启换成已暂停','先别点已开启，换成已暂停',[],'已暂停'],
      ['knowledge','嘿搭档文件资料别选了点经验记忆','嘿搭档，文件资料别选了，点经验记忆！',[],'经验记忆'],
      ['integrations','应用先不要点了请选技能','应用先不要点了，请选技能',[],'技能'],
      ['scheduled','不要选全部改成已完成','不要选全部，改成已暂停。',[],''],
      ['scheduled','不要选全部改成已完成','不要选全部，改成已完成吗？',[],''],
      ['integrations','不要选全部改成已完成','不要选全部改成已完成',[],''],
      ['knowledge','嘿搭档文件资料别选了点经验记忆','配搭档，文件资料别选了，点经验记忆！',[],''],
      ...['不要选全部','不要选全部改成','不要选全部改成已完成再执行','不要选全部都改成已完成',
        '全部别选了','谁说全部别选了点已完成','全部别选了点已完成吗','全部别选了点已完成先等等',
        '不要选全部改成应用','不要选全部改成全部','不要选全部改成已完成不对'].map(s=>['scheduled',s,s,[],''] as const),
      ['integrations', change, '别弄应用了，现在马上换去技能这个分类。', ['别弄应用了'], '技能'],
      ['knowledge', swap, '不弄文件资料，现在立刻选经验记忆那个标签。', ['不弄文件资料','不弄文件资料现在立刻选经验'], '经验记忆'],
      ['integrations','先不弄技能直接选应用分类','先不弄技能，直接选应用分类。',[],'应用'],
      ['knowledge', swap, swap.replace('文件资料','文件'), [], ''],
      ['knowledge', back, '不要这个文件资料了，帮我换回经验记忆。', ['不要这个文件资料','不要这个文件资料了帮我换回'], '经验记忆'],
      ['scheduled', revise, '别选已开启啦，改选已暂停嘛！', ['别选已开启'], '已暂停'],
      ['scheduled', revise, revise.replace('嘛','吗'), [], ''],
      ['knowledge', back, back.replace('换回','不要换回'), [], ''],
      ['integrations', back, back, [], ''],
      ...[back+'吗',back+'然后再搜索',back+'算了','他说'+back,back.replace('这个',''),
        back.replace('换回',''),back.replace('经验记忆','已完成'),back.replace('经验记忆','文件资料'),
        back.replace('经验记忆',''),back.replace('帮我','等会')].map(s=>['knowledge',s,s,[],''] as const),
      ['knowledge', swap, '立刻选经验记忆那个标签', [], ''],
      ['scheduled', swap, swap, [], ''],
      ...['不弄文件资料', swap+'吗',swap+'等等',swap+'再查手册','如果'+swap,swap.replace('选','别选'),
        swap.replace('标签','分类'),swap.replace('那个标签',''),swap.replace('经验记忆','文件资料'),
        swap.replace('经验记忆','已完成')].map(s => ['knowledge',s,s,[],''] as const),
      ['integrations', correction, '应用那个说错了，现在立刻把分类换成 MCP。', ['应用那个说错了', correction.slice(0,-1)], 'MCP'],
      ['knowledge','经验记忆说错了把页签改成文件资料','经验记忆说错了，把页签改成文件资料。',[],'文件资料'],
      ['integrations', correction, correction.replace('应用','插件'), [], ''],
      ['integrations', correction, correction.replace('MCP','技能'), [], ''],
      ['scheduled', correction, correction, [], ''],
      ...[correction+'吗',correction+'再搜','同事说'+correction,correction+'算了',
        correction.replace('分类',''), correction.replace('MCP','已暂停'), correction.replace('MCP','应用'),
        correction.replace('分类','状态')].map(s=>['integrations',s,s,[],''] as const),
      ['knowledge', '先不要点经验记忆了还是切回文件资料页签', '先不要点经验记忆了，还是切回文件资料页签', [], '文件资料'],
      ['scheduled', hold, hold, ['不要选已暂', '不要选已暂停暂', '不要选已暂停'], '全部'],
      ['scheduled', hold, hold, ['不要选已暂停暂', '不要选已暂停暂停'], ''],
      ['scheduled', hold, hold, ['不要选已暂停暂', '不要选已暂停暂时'], ''],
      ['scheduled', hold, hold, ['不要选已暂停暂', '不要选已完成'], ''],
      ['scheduled', hold, hold, ['不要选已暂停暂', '不要选已暂停停'], ''],
      ['scheduled', replacement, replacement, [rejected,merged,merged+'暂',merged+'选已暂停标',replacement.slice(0,-1)], '已暂停'],
      ['scheduled', '别点已完成选已开启', '别点已完成，选已开启。', ['别点已完成悬疑开'], '已开启'],
      ['scheduled', replacement, replacement, [merged+'完成',merged+'选已暂停'], ''],
      ['scheduled', replacement, replacement, [merged+'完',merged+'选已暂停'], ''],
      ['scheduled', replacement, replacement, [merged+'暂',merged+'暂停'], ''],
      ['scheduled', replacement, replacement, [merged+'暂时'], ''],
      ['scheduled', replacement, replacement, [merged+'别动'], ''],
      ['scheduled', replacement, merged+'暂停标签', [merged+'暂'], ''],
      ['scheduled', merged+'暂停标签', replacement, [merged+'暂'], ''],
      ['scheduled', replacement, replacement.replace('已暂停','已完成'), [merged+'暂'], ''],
      ['scheduled', replacement, replacement, [merged+'开'], ''],
      ['scheduled', replacement, replacement, ['不要选已完成悬疑暂'], ''],
      ['integrations', replacement, replacement, [merged+'暂'], ''],
      ['scheduled', '不要点已暂停改选已完成分类', '不要点已暂停改选已完成分类', [], ''],
      ['knowledge', '先别选文件资料分类请选经验记忆', '先别选文件资料分类请选经验记忆', [], ''],
      ['integrations', change, change.replace('应用','插件'), [], ''],
      ['integrations', change, change.replace('技能','插件'), [], ''],
      ['scheduled', change, change, [], ''],
      ...[change+'再搜一下', change+'吗', change+'别动了', change.replace('分类','状态'), change.replace('分类',''),
        change.replace('技能','应用'), change.replace('技能','已完成'), change.replace('换去','别换去'),
        '他说'+change, '如果'+change].map(s => ['integrations', s, s, [], ''] as const),
    ] as const) {
      const { f, run, binding, control, editor } = pairedCapture(async () => other)
      binding.mode = mode
      try {
        startPhrase(f, partials[0] ?? text)
        for (const value of [...partials.slice(1), text]) f.emit({type:'partial',text:value})
        f.emit({ type:'command-reset', witness:text, peer:'', reviewTail:Buffer.alloc(3800) })
        f.emit({ type:'state',state:'transcribing' })
        f.emit({ type:'utterance', text })
        if (expected) {
          await vi.waitFor(() => expect(run, text).toHaveBeenCalledOnce(), { timeout:500 })
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+expected+'标签',readOnly:false})
        } else {
          await new Promise(resolve => setTimeout(resolve,15))
          expect(run, text).not.toHaveBeenCalled()
        }
        expect(f.turns.every(t => !t.frames.length && !t.finished)).toBe(true)
        for (const action of [control, editor, f.run]) expect(action).not.toHaveBeenCalled()
      } finally { f.panel.dispose() }
    }
  })

  it('binds a corrected preference to two distinct names and an explicit control on the active list',async()=>{
    const head='不是技能', wanted=head+'我要的是应用那个分类'
    const revised='别选应用了改选技能那个分类现在就切'
    for(const [phrase,second,preview,page,expected] of [
      [revised,'别选应用了，改选技能那个分类，现在就切。','别选应用了改选选技','integrations','技能'],
      ['不要点经验记忆了改点文件资料标签','不要点经验记忆了，改点文件资料标签。','不要点经验记忆了改点文','knowledge','文件资料'],
      [revised,revised.replace('应用','插件'),'别选应用','integrations',''],
      [revised,revised.replace('现在就切',''),'别选应用','integrations',''],
      [revised,revised,'别选应用了改选插件','integrations',''],
      [revised,revised,'别选应用了改选选停','integrations',''],
      [revised,revised,'别选应用','knowledge',''],
      ...[revised+'算了',revised+'吗',revised+'再安装',revised.replace('改选','改选选'),
        revised.replace('技能','应用'),revised.replace('改选','不选'),revised.replace('改选',''),
        '刚才说'+revised,'别点已完成了改点已暂停那个分类现在就切','别选技能了改选经验记忆那个分类现在就切']
        .map(p=>[p,p,p,p.includes('已完成')?'scheduled':'integrations',''] as const),
      [wanted,wanted,head+'我要是','integrations','应用'],
      ['不是已完成我想要的是已开启这个选项','不是已完成，我想要的是已开启这个选项。','不是已完成我想要','scheduled','已开启'],
      [wanted,wanted,head+'我要停','integrations',''],
      [wanted,wanted,head+'我要的是插件','integrations',''],
      [wanted,wanted,head,'knowledge',''],
      [wanted,wanted.replace('应用','插件'),head,'integrations',''],
      [wanted,wanted.replace('的是','是'),head,'integrations',''],
      ...['不是技能我要的是应用', '不是技能我要的是技能那个分类', '不是技能我要的是已完成标签',
        '不是技能我要的是应用那个分类吗','不是应用我要的是插件的安装按钮',
        '不是全部我要的是已完成分类', '同事说不是技能我要的是应用这个分类', wanted+'算了'].map(p=>
        [p,p,p,p.includes('已完成')?'scheduled':'integrations',''] as const),
    ] as const) {
      const {f,run,binding,control,editor}=pairedCapture(async()=>second)
      binding.mode=page
      startPhrase(f,preview===head+'我要是' ? head+'我要的' : preview)
      for(const text of [preview,phrase])f.emit({type:'partial',text})
      f.emit({type:'command-reset',witness:phrase,peer:'',reviewTail:Buffer.alloc(4200)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text:phrase})
      if(expected) {
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
        expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+expected+'标签',readOnly:false})
      } else {
        await new Promise(resolve=>setTimeout(resolve,20))
        expect(run,phrase).not.toHaveBeenCalled()
      }
      expect(f.turns.every(t=>!t.frames.length && !t.finished)).toBe(true)
      for(const other of [control,editor,f.run])expect(other).not.toHaveBeenCalled()
      f.panel.dispose()
    }
  })

  it('rejects a dropped objection, a wrong page, conflicting labels or a later retraction on either local pass', async () => {
    const full = '不要选已暂停，选已完成标签'
    for (const [witness, peer, final, other, partial = witness] of [
      [full, '', full, '选已完成标签'],
      [full, '', full, full.replace('已完成', '已开启')],
      [full, '', full, full.replace('已暂停', '全部')],
      [full, '', full, full + '算了'],
      [full, '', full, full, full + '先别操作'],
      [full, '', full + '算了', full],
      [full, full.replace('已暂停', '全部'), full, full],
      [full, full, '点击已完成标签', full],
      ...['我说' + full, '不要选已暂停', '先别点技能我要点的是应用', '不要选已暂停，选已暂停标签',
        '不要选已暂停，选文件资料标签', '不要选已暂停，选发送按钮', full + '然后搜索晚报', full + '？'].map(x => [x, x, x, x]),
    ]) {
      const { f, run, control, editor } = pairedCapture(async () => other)
      startPhrase(f, partial!)
      f.emit({ type: 'command-reset', witness, peer, reviewTail: Buffer.alloc(4800, 2) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: final })
      await new Promise(resolve => setTimeout(resolve, 15))
      for (const attempted of [run, control, editor, f.run]) expect(attempted, final).not.toHaveBeenCalled()
      expect(f.turns.every(t => !t.finished)).toBe(true)
      f.panel.dispose()
    }
  })

  it('keeps an unstreamed choice correction local through an ordinary speech end and rechecks both live options',async()=>{
    for(const [mode,from,to,words] of [
      ['scheduled','已完成','已开启','别选已完成直接换成已开启就好'],
      ['scheduled','全部','已暂停','不要点全部现在就把任务状态改为已暂停'],
      ['integrations','应用','技能','先别选应用了现在立刻切换到技能去'],
      ['knowledge','文件资料','经验记忆','别选文件资料换到经验记忆'],
    ] as const){
      for(const fault of ['ok','overlap','no visibility','changed','lost source','new label','ambiguous',
          'other page','retracted','dropped preview','later task','previous label','question','other reading','partial only','no final preview']){
        let token=3
        const final=fault==='later task'?words+'再打开设置':fault==='retracted'?words+'算了':fault==='question'?words+'吗？':words
        const {f,run,binding,control,editor,reader}=pairedCapture(async()=>{
          if(fault==='changed')token++
          return (fault==='other reading'?words.replace(from,to):final)+'。'
        },fault==='no visibility'?undefined:text=>{
          if(text==='点击'+from+'标签'&&fault!=='lost source')return token
          if(text==='点击'+to+'标签'&&fault!=='new label')return fault==='ambiguous'?token+1:token
        })
        binding.mode=fault==='other page'?'tasks':mode
        const start=words.slice(0,words.indexOf(from)+from.length)
        startPhrase(f,start)
        if(fault==='previous label')f.emit({type:'partial',text:words.replace(to,from)})
        if(fault==='dropped preview')f.emit({type:'partial',text:words+'别动'})
        if(fault==='overlap')f.emit({type:'partial',text:words.slice(0,words.indexOf(to))+to+to.slice(1,2)})
        if(fault!=='no final preview')f.emit({type:'partial',text:final})
        f.emit({type:'command-end',commandPcm:Buffer.alloc(4800,2)})
        f.emit({type:'state',state:'transcribing'})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:fault==='partial only'?start:final})
        if(fault==='ok'||fault==='overlap'){
          await vi.waitFor(()=>expect(run,words).toHaveBeenCalledOnce(),{timeout:600})
          expect(run.mock.calls[0]![0]).toMatchObject({text:'点击'+to+'标签',readOnly:false})
          expect(reader.decode).toHaveBeenCalledOnce()
          expect(reader.decode.mock.calls[0]?.[0]).toHaveLength(8000)
        }else{
          await new Promise(resolve=>setTimeout(resolve,12))
          expect(run,words+' '+fault).not.toHaveBeenCalled()
        }
        for(const fn of [control,editor,f.run])expect(fn).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        f.panel.dispose()
      }
    }
  })

  it('requires both visible options and an unchanged selector when a field is explicitly corrected',async()=>{
    for(const [page,from,to,words] of [
      ['scheduled','已暂停','已开启','把任务状态切到已暂停等会儿说反了应该选已开启'],
      ['scheduled','已开启','已完成','任务状态先选已开启说错了我要的是已完成'],
      ['integrations','MCP','应用','分类选MCP等等我说错了应该选应用'],
      ['knowledge','文件资料','经验记忆','别管这些文件资料现在就调出经验记忆'],
      ['knowledge','经验记忆','文件资料','标签别点经验记忆我要选的是文件资料'],
    ] as const){
      for(const fault of ['ok','other selector','lost first','lost last','pulse','different final','withdrawn','other action']){
        let scene=8
        const final=fault==='withdrawn'?words+'等下还是不选了':fault==='other action'?words+'再打开设置':words
        const {f,run,binding,control,editor}=pairedCapture(async()=>{
          if(fault==='pulse')scene++
          return (fault==='different final'?words.replace(to,from):final)+'。'
        },text=>{
          if(text==='点击'+from+'标签'&&fault!=='lost first')return scene
          if(text==='点击'+to+'标签'&&fault!=='lost last')return scene
        })
        binding.mode=fault==='other selector'?'tasks':page
        startPhrase(f,final)
        f.emit({type:'command-reset',witness:final,peer:final,reviewTail:Buffer.alloc(4200)})
        f.emit({type:'state',state:'transcribing'})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:final})
        if(fault==='ok'){
          await vi.waitFor(()=>expect(run,words).toHaveBeenCalledOnce(),{timeout:700})
          expect(run.mock.calls[0]![0]).toMatchObject({text:'点击'+to+'标签',readOnly:false})
        }else{
          await new Promise(resolve=>setTimeout(resolve,15))
          expect(run,words+' '+fault).not.toHaveBeenCalled()
        }
        for(const fn of [control,editor,f.run])expect(fn).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        f.panel.dispose()
      }
    }
  })

  it('requires a clean public replacement after a restarted name and an intact status peer after a repeated edge',async()=>{
    for(const [mode,from,to,parts] of [
      ['scheduled','已开启','已完成',['不要选已开启启','不要选已开启改成已已完','不要选已开启改成改成已完','不要选已开启改成已完成已完']],
      ['knowledge','文件资料','经验记忆',['先别选文件资料','先别选文','先别选文件资料了经验记忆忆','先别选文件资料了经验记忆那个页签给我切过去']],
      ['knowledge','经验记忆','文件资料',['别管这些经验记忆现在就调出文件资料','别管这些经验记忆现在就调出文件','别管这些经验记忆现在就调出文件资料料']],
    ] as const){
      const witness=parts[parts.length-1]!,final=witness.replace(/已完成已完$/u,'已完成').replace(/资料料$/u,'资料')
      for(const fault of ['ok','interruption','other peer','other option','repetition in final','different reader']){
        const {f,run,binding,control,editor}=pairedCapture(async()=>fault==='different reader'?final.replace(from,to):final,
          text=>[from,to].some(x=>text==='点击'+x+'标签')?4:undefined)
        binding.mode=mode
        startPhrase(f,parts[0])
        if(fault==='interruption')f.emit({type:'partial',text:final+'停下'})
        if(fault==='other option')f.emit({type:'partial',text:final.replace(to,from)})
        for(const text of parts.slice(1))f.emit({type:'partial',text})
        f.emit({type:'command-reset',witness,peer:fault==='other peer'?final.replace(to,from):final,reviewTail:Buffer.alloc(4200)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'partial',text:final})
        f.emit({type:'utterance',text:fault==='repetition in final'?final+to.slice(0,2):final})
        if(fault==='ok'){
          await vi.waitFor(()=>expect(run,final).toHaveBeenCalledOnce(),{timeout:700})
          expect(run.mock.calls[0]![0].text).toBe('点击'+to+'标签')
        }else{
          await new Promise(resolve=>setTimeout(resolve,15))
          expect(run,final+' '+fault).not.toHaveBeenCalled()
        }
        for(const fn of [control,editor,f.run])expect(fn).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        f.panel.dispose()
      }
    }
  })

  it('holds a one-character-short correction for two independent complete readings without sending the objection', async () => {
    const words = '先别点已开启我要点的是全部', prefix = words.slice(0,-1)
    for (const [witness, final, second, variant, accept] of [
      [prefix, words, words, 'echo',true],
      [prefix, words, words, 'plain',true],
      [prefix, words, prefix, 'plain',false],
      [prefix, prefix, words, 'plain',false],
      [prefix, words, words+'别动', 'plain',false],
      [prefix, words, words, 'withdrawal',false],
      [prefix, words, words, 'peer',false],
      [prefix, words, words, 'no tail',false],
      [words.slice(0,-2), words, words, 'plain',false],
      [prefix, words.replace('全部','已完成'),words.replace('全部','已完成'),'plain',false],
    ] as const) {
      const { f, run, reader, control, editor } = pairedCapture(async () => second)
      startPhrase(f, variant === 'echo' ? '先别点已开启开启我' : witness)
      if (variant === 'echo') {
        f.emit({type:'partial',text:'先别点已开启我要我'})
        f.emit({type:'partial',text:witness})
      }
      const peer = variant === 'peer' ? '先别点已暂停我要点的是全部' : ''
      f.emit({type:'command-reset',witness,peer,reviewTail:Buffer.alloc(4800)})
      f.emit({type:'state',state:'transcribing'})
      if (variant !== 'no tail') f.emit({type:'partial', text:variant === 'withdrawal' ? words+'等等' : final})
      expect(run).not.toHaveBeenCalled()
      f.emit({type:'utterance',text:final})
      if (accept) {
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
        expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击全部标签',readOnly:false})
        expect(reader.decode).toHaveBeenCalledOnce()
      } else {
        await new Promise(resolve=>setTimeout(resolve,20))
        expect(run,variant).not.toHaveBeenCalled()
      }
      for (const other of [control,editor,f.run]) expect(other).not.toHaveBeenCalled()
      expect(f.turns.every(t=>!t.finished && !t.frames.length)).toBe(true)
      f.panel.dispose()
    }
  })

  it('retains an ambiguous 已 without choosing until a unique status returns on all three local observations',async()=>{
    const stem='不要点已开启请选已', end=stem+'完成', other=stem+'暂停'
    for(const [held,preview,final,second,peer,ok] of [
      [stem,end,end,end,'',true],[stem,other,other,other,'',true],
      [stem,'',end,end,'',false],[stem,end.slice(0,-1),end,end,'',false],
      [stem,end,other,other,'',false],[stem,other,other,end,'',false],
      [stem,end,end,end,other,false],[stem,end,end,end,end,false],
      [stem.slice(0,-1),end,end,end,'',false],[stem+'等等',end,end,end,'',false],
      [stem,end+'不要',end,end,'',false],[stem,end,end,end+'标签','',false],
      [stem,stem+'开启',stem+'开启',stem+'开启','',false],
      [stem,end+'再搜索昨日',end+'再搜索昨日',end+'再搜索昨日','',false],
    ] as const){
      const {f,run,reader,editor,control}=pairedCapture(async()=>second)
      try{
        startPhrase(f,'不要点已开启请')
        f.emit({type:'partial',text:'不要点已开启请请选择'})
        f.emit({type:'partial',text:held})
        f.emit({type:'command-reset',witness:held,peer,reviewTail:Buffer.alloc(4200)})
        f.emit({type:'state',state:'transcribing'})
        if(preview)f.emit({type:'partial',text:preview})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:final})
        if(ok){
          await vi.waitFor(()=>expect(run,preview).toHaveBeenCalledOnce(),{timeout:450})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+final.slice(-3)+'标签',readOnly:false})
          expect(reader.decode).toHaveBeenCalledOnce()
        }else{
          await new Promise(resolve=>setTimeout(resolve,25))
          expect(run).not.toHaveBeenCalled()
        }
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        for(const action of [editor,control,f.run])expect(action).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })
  it('holds a repeated tap after rejecting a tab only for a unique replacement restored in a later preview',async()=>{
    const stem='不要选经验记忆选'
    const term=stem+'文件资料'
    const full=term+'标签', echo=stem+'选文'
    const partials=['不要选经','不要选经验记忆记','不要选经验记忆',stem,echo,
      '不要选经验记忆经验记忆选文',echo,stem+'文件',stem+'文件文件资料',term,full.slice(0,-1)]
    for(const [parts,review,preview,last,other,ok] of [
      [partials,full.slice(0,-1),full,full,'不要选经验记忆，选文件资料标签。',true],
      [[stem,echo],full,'',full,full,false],
      [[stem,echo,stem+'别动',term],full,full,full,full,false],
      [[stem,echo,stem+'经验记忆',term],full,full,full,full,false],
      [[stem,stem+'选经验',term],full,full,full,full,false],
      [[stem,stem+'选应用',term],full,full,full,full,false],
      [[stem,echo,stem+'选文档',term],full,full,full,full,false],
      [partials,full.slice(0,-1),'',full,full,false],
      [partials,full.slice(0,-1),full,full,full+'先不选',false],
      [partials,full.slice(0,-1),full,full.replace('选文件','选选文件'),full,false],
      [partials,full.slice(0,-1),full,full,full.replace('选文件','选选文件'),false],
    ] as const){
      const {f,run,binding,control,editor}=pairedCapture(async()=>other)
      try{
        binding.mode='knowledge'
        startPhrase(f,parts[0]!)
        for(const text of parts.slice(1))f.emit({type:'partial',text})
        f.emit({type:'command-reset',witness:review,peer:'',reviewTail:Buffer.alloc(4800)})
        f.emit({type:'state',state:'transcribing'})
        if(preview)f.emit({type:'partial',text:preview})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:last})
        if(ok){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击文件资料标签',readOnly:false})
        }else{
          await new Promise(resolve=>setTimeout(resolve,15))
          expect(run,parts.join('|')).not.toHaveBeenCalled()
        }
        for(const fn of [control,editor,f.run])expect(fn).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.finished)).toBe(true)
      }finally{f.panel.dispose()}
    }
  })

  it('preserves a held MCP choice through a single letter without treating the letter as the choice',async()=>{
    const stem='先别点应用改为点', phrase=stem+'MCP标签'
    for(const [tail,ok] of [
      [['M','M C','M C P','MCP标签'],true], [['M','点M','MCP标签'],true],
      [['M'],false], [['M C'],false], [['M','M B','MCP标签'],false],
      [['M','MCP别动','MCP标签'],false], [['M','插件','MCP标签'],false],
    ] as const){
      const {f,run,binding}=pairedCapture(async()=>phrase)
      try{
        binding.mode='integrations'
        startPhrase(f,stem)
        for(const suffix of ['点M',...tail])f.emit({type:'partial',text:stem+suffix})
        f.emit({type:'command-reset',witness:phrase,peer:'',reviewTail:Buffer.alloc(4800)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:phrase})
        if(ok)await vi.waitFor(()=>expect(run.mock.lastCall?.[0].text).toBe('点击MCP标签'),{timeout:500})
        else{
          await new Promise(resolve=>setTimeout(resolve,15))
          expect(run,tail.join('|')).not.toHaveBeenCalled()
        }
      }finally{f.panel.dispose()}
    }
  })

  it('waits for a full library name after a clipped native objection and accepts only two identical final corrections',async()=>{
    const start='不要点文件资料请选', full=start+'经验记忆', long=start+'择经验记忆'
    for (const [cut,preview,final,other,ok] of [
      [2,full,full,full,true], [2,long,full,full,true], [2,'',full,full,false],
      [1,full,full,full,false], [0,full,full,full,false], [2,full+'别动',full,full,false],
      [2,long,long,full,false], [2,long,full,long,false], [2,start+'经验记',full,full,false],
      [2,start+'文件资料',full,full,false], [2,long,full,full+'然后搜索天气',false],
    ] as const) {
      const {f,run,binding,control,editor}=pairedCapture(async()=>other)
      try {
        binding.mode='knowledge'
        const witness=start+'经验记忆'.slice(0,cut)
        startPhrase(f,'不要点文件资料资')
        for (const text of ['不要点文件资料',start,witness]) f.emit({type:'partial',text})
        f.emit({type:'command-reset',witness,peer:'',reviewTail:Buffer.alloc(4400)})
        f.emit({type:'state',state:'transcribing'})
        if (preview) f.emit({type:'partial',text:preview})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:final})
        if (ok) {
          await vi.waitFor(()=>expect(run,preview).toHaveBeenCalledOnce(),{timeout:460})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击经验记忆标签'})
        } else {
          await new Promise(resolve=>setTimeout(resolve,20))
          expect(run,preview).not.toHaveBeenCalled()
        }
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        for(const other of [control,editor,f.run]) expect(other).not.toHaveBeenCalled()
      } finally {f.panel.dispose()}
    }
  })

  it.each([
    ['先点已暂停刚才那个说错了点一下已开启选项卡','scheduled','已开启'],
    ['请选插件这一栏说反了点应用标签页','integrations','应用'],
    ['切到经验记忆按钮我说错了点文件资料选项卡','knowledge','文件资料'],
  ])('allows a clipped role stem only after a clean full preview and both final corrections %s',
    async(full,mode,label)=>{
      const short=full.slice(0,-2)
      for(const [preview,local,other,peer,ok] of [
        [full,full,full,'',true],[short,full,full,'',false],[full.slice(0,-1),full,full,'',false],
        [full,full,short,'',false],[full,full,full.slice(0,-1),'',false],
        [full,full,full,short+'择',false],[full,full.replace(label,'应用程序'),full,'',false],
        [full+'取消',full,full,'',false],[full,full,full+'然后打开','',false],
      ] as const){
        const {f,run,binding,reader,control,editor}=pairedCapture(async()=>other)
        binding.mode=mode
        try {
          startPhrase(f,short)
          f.emit({type:'command-reset',witness:short,peer,reviewTail:Buffer.alloc(4200)})
          f.emit({type:'state',state:'transcribing'})
          f.emit({type:'partial',text:preview})
          f.emit({type:'utterance',text:local})
          if(ok){
            await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
            expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+label+'标签'})
            expect(reader.decode).toHaveBeenCalledOnce()
          }else{
            await new Promise(resolve=>setTimeout(resolve,20))
            expect(run).not.toHaveBeenCalled()
          }
          expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
          for(const op of [control,editor,f.run])expect(op).not.toHaveBeenCalled()
        }finally{f.panel.dispose()}
      }
    })

  it.each([
    ['先切到已完成说错了选一下已暂停选项卡','scheduled','已暂停'],
    ['请选应用标签我说反了点插件标签页','integrations','插件'],
    ['先点文件资料刚才那个说错了点击经验记忆选项卡','knowledge','经验记忆'],
  ])('holds a longer peer role until an intact preview and two exact correction finals: %s',async(full,mode,label)=>{
    const short=full.slice(0,-1)
    for(const [witness,peer,part,final,other,ok] of [
      [short,full+'。',full,full,full,true],
      [short,full,short,full,full,false],
      [short,full,full,short,short,false],
      [short,full,full,full,short,false],
      [short,full+'别动',full,full,full,false],
      [short,full.replace(label,'技能'),full,full,full,false],
      [short,full,full+'不对',full,full,false],
      [short,full,full,full,full+'然后查看',false],
      [short.slice(0,-1),full,full,full,full,false],
      [short,full,full,full+'吗',full,false],
    ]as const){
      const {f,run,binding,reader,editor,control}=pairedCapture(async()=>other)
      binding.mode=mode
      try {
        startPhrase(f,witness)
        f.emit({type:'command-reset',witness,peer,reviewTail:Buffer.alloc(4200,1)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'partial',text:part})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:final})
        if(ok){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
          expect(reader.decode).toHaveBeenCalledOnce()
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+label+'标签',local:'点击'+label+'标签'})
        } else {
          await new Promise(r=>setImmediate(r))
          expect(run).not.toHaveBeenCalled()
        }
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        for(const op of [control,editor,f.run])expect(op).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it.each([
    ['切到已完成这一栏我说错了选中已暂停标签','页','scheduled','已暂停'],
    ['选技能这一栏说反了选择应用选项','卡','integrations','应用'],
    ['先选文件资料我刚刚说错了点经验记忆标签','页','knowledge','经验记忆'],
  ])('accepts a longer public role after a correction only with a full preview and matching independent finals %s',
    async(short,syllable,mode,label)=>{
      const full=short+syllable
      for(const [part,final,other,ok] of [
        [full,full,full,true],[short,full,full,false],[full,full,short,false],
        [full,short,full,false],[full+'然后',full,full,false],
        [full+'别动',full+'别动',full+'别动',false],[full,full+'吗',full,false],
        [full.replace(label,'全部'),full,full,false],[full,full,full.replace(label,'插件'),false]
      ] as const) {
        const {f,run,binding,reader,editor,control}=pairedCapture(async()=>other)
        binding.mode=mode
        try {
          startPhrase(f,short)
          f.emit({type:'command-reset',witness:short,peer:'',reviewTail:Buffer.alloc(4200)})
          f.emit({type:'state',state:'transcribing'})
          f.emit({type:'partial',text:part})
          f.emit({type:'utterance',text:final})
          if(ok){
            await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
            expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击'+label+'标签'})
            expect(reader.decode).toHaveBeenCalledOnce()
          }else{
            await new Promise(done=>setImmediate(done))
            expect(run).not.toHaveBeenCalled()
          }
          for(const op of [editor,control,f.run])expect(op).not.toHaveBeenCalled()
          expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
        } finally {f.panel.dispose()}
      }
    })

  it('requires a complete device preview and both finals after the second selection verb changes length',async()=>{
    const before='劳驾选已暂停这一栏',clause=before+'刚才那个说错了',verb=clause+'点击'
    const final=verb+'已开启那一栏'
    const echo=[before,before+'一栏刚才',before+'一栏那',clause]
    const contraction=[...echo,verb,clause+'点',clause+'点已开',verb+'已开']
    const expansion=[clause,clause+'点已',verb+'已']
    for(const [parts,other,allowed] of [
      [[...expansion,final],final,true],[[...contraction,final],final,true],
      [expansion,final,false],[contraction,final,false],
      [[...contraction,final],final.replace('点击','点'),false],
      [[...expansion,final],final.replace('说错了','说反了'),false],
      [[...expansion,final+'不对',final],final,false],
      [[...contraction,clause+'点已完成',final],final,false],
      [[...echo,clause+'点已完',verb+'已开',final],final,false],
      [[before,before+'一栏刚才',before+'一栏这',final],final,false],
      [[clause+'点',clause+'选',final],final,false],
      [[...expansion,final.replace('开启','开启开启')],final,false]
    ] as const){
      const {f,binding,run,editor,control}=pairedCapture(async()=>other)
      binding.mode='scheduled'
      try{
        startPhrase(f,parts[0]!)
        for(const text of parts.slice(1))f.emit({type:'partial',text})
        f.emit({type:'command-reset',witness:final,peer:'',reviewTail:Buffer.alloc(4200)})
        f.emit({type:'state',state:'transcribing'})
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'utterance',text:final})
        if(allowed){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击已开启标签',readOnly:false})
        }else{
          await new Promise(resolve=>setImmediate(resolve))
          expect(run,parts.join('|')).not.toHaveBeenCalled()
        }
        for(const fn of [editor,control,f.run])expect(fn).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
      }finally{f.panel.dispose()}
    }
  })

  it('holds echoed correction and tap fragments until a clean preview and both full readings restore them',async()=>{
    const lead='请切到已开启刚才那个说错了'
    const tap=lead+'选一下'
    const target=tap+'已暂停'
    const words=target+'那一栏'
    const echo=[lead+'错了选一',tap+'选一',tap,target,target+'已暂停的']
    for(const [parts,second,ok] of [
      [[...echo,words],words,true],
      [[...echo],words,false],
      [[...echo,words],words.replace('暂停','完成'),false],
      [[...echo,words],words.replace('说错了','说反了'),false],
      [[...echo,words],words.replace('选一下','选一下选一'),false],
      [[lead+'错了选一',lead+'点击已暂停',words],words,false],
      [[lead+'算了选一',...echo,words],words,false],
      [[tap+'选一',tap+'已完成已完成的',words],words,false],
      [[target+'已暂停先别',words],words,false],
      [[target+'已暂停的',tap+'已暂',words],words,false],
    ] as const){
      const {f,run,editor,control}=pairedCapture(async()=>second)
      try{
        startPhrase(f,lead)
        for(const text of parts)f.emit({type:'partial',text})
        f.emit({type:'command-reset',witness:words,peer:'',reviewTail:Buffer.alloc(3300)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:words})
        if(ok)await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        else await new Promise(r=>setTimeout(r,20))
        expect(run).toHaveBeenCalledTimes(ok?1:0)
        if(ok)expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击已暂停标签'})
        for(const op of [editor,control,f.run])expect(op).not.toHaveBeenCalled()
        expect(f.turns.every(t=>!t.finished&&!t.frames.length)).toBe(true)
      }finally{f.panel.dispose()}
    }
  })

  it('preserves a spoken retraction through provisional overlap, requiring both full corrections', async () => {
    const phrase = '点全部说错了选已完成'
    for (const other of [phrase, '点全部选已完成', '点全部说错错了选已完成', '点全部说错了选已暂停']) {
      const {f,run,editor,control} = pairedCapture(async () => other)
      startPhrase(f, '点全部说错')
      f.emit({type:'partial', text:'点全部说错错了'})
      f.emit({type:'partial', text:phrase})
      f.emit({type:'command-reset', witness:phrase, peer:'', reviewTail:Buffer.alloc(3300)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text:phrase})
      if (other === phrase) {
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击已完成标签'})
      } else {
        await new Promise(resolve=>setTimeout(resolve,20))
        expect(run).not.toHaveBeenCalled()
      }
      for (const op of [editor,control,f.run]) expect(op).not.toHaveBeenCalled()
      expect(f.turns.every(t=>!t.finished && !t.frames.length)).toBe(true)
      f.panel.dispose()
    }
  })

  it('holds an unstable 请选 prefix only after a complete rejected option and still requires both full corrections',async()=>{
    const head='先别选已完成', short=head+'请选已暂停', long=head+'请选择已暂停'
    for(const [interim,final,second,ok] of [
      [head+'请请选择',short,short,true],
      [head+'请选择',long,long,true],
      [head+'请选',short,long,false],
      [head+'请请选择',long,short,false],
      [head+'请选择已开启',short,short,false],
      [head+'请别选择',short,short,false],
      [head+'请停',short,short,false],
      [head+'请选择，算了',short,short,false],
      ['先别已完成请选择',short,short,false],
      ['先别选全部请选择',short,short,false],
    ] as const) {
      const {f,run,control,editor}=pairedCapture(async()=>second)
      startPhrase(f,head+'请')
      for(const text of [interim,head+'请选',long,final]) f.emit({type:'partial',text})
      f.emit({type:'command-reset',witness:final,peer:'',reviewTail:Buffer.alloc(3500)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text:final})
      if(ok) {
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:500})
        expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击已暂停标签',readOnly:false})
      } else {
        await new Promise(resolve=>setTimeout(resolve,20))
        expect(run,interim).not.toHaveBeenCalled()
      }
      expect(f.turns.every(t=>!t.frames.length && !t.finished)).toBe(true)
      for(const other of [control,editor,f.run])expect(other).not.toHaveBeenCalled()
      f.panel.dispose()
    }
  })

  it('retains provisional echoes only inside a literal correction and requires the full label to return',async()=>{
    const head='不要选全部选', word=head+'已完成', echo=head+'已已完成', end=word+'标签'
    const change='选技能不对点一下', pick=change+'应用那个标签'
    for(const [mode,previews,witness,final,other,expected] of [
      ['scheduled',[head+'已',echo,word.slice(0,-1),word+'完',end],end,end,end,true],
      ['scheduled',[head,echo,word.slice(0,-1)],end,end,end,false],
      ['scheduled',[head,word,word.slice(0,-1),word,end],end,end,end,false],
      ['scheduled',[head,echo,head+'已开启',end],end,end,end,false],
      ['scheduled',[head,echo,word+'别动',end],end,end,end,false],
      ['scheduled',[head,echo,word.slice(0,-1),end],end,end,echo+'标签',false],
      ['scheduled',[head,echo,word.slice(0,-1),end],end,echo+'标签',end,false],
      ['integrations',[change+'一',change,change+'一下应用',change+'一下应用那',pick],pick,pick,pick,true],
      ['integrations',[change+'一',change,change+'一下插件',pick],pick,pick,pick,false],
      ['integrations',[change+'一下别',pick],pick,pick,pick,false],
      ['integrations',[change+'一下应用',pick],pick,pick,pick.replace('一下','一下一下'),false],
      ['integrations',[change+'一',change,change+'一下应用',pick],pick,pick,pick+'算了',false]
    ] as const){
      const {f,run,binding,control,editor}=pairedCapture(async()=>other)
      binding.mode=mode
      startPhrase(f,previews[0])
      for (const text of previews.slice(1)) f.emit({type:'partial',text})
      f.emit({type:'command-reset',witness,peer:'',reviewTail:Buffer.alloc(4500)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text:final})
      if(expected) {
        await vi.waitFor(()=>expect(run,witness).toHaveBeenCalledOnce(),{timeout:420})
        expect(run.mock.lastCall?.[0]).toMatchObject({text:mode==='scheduled'?'点击已完成标签':'点击应用标签'})
      } else {
        await new Promise(resolve=>setTimeout(resolve,17))
        expect(run,previews.join('/')).not.toHaveBeenCalled()
      }
      for(const action of [control,editor,f.run])expect(action).not.toHaveBeenCalled()
      expect(f.turns.every(t=>!t.finished)).toBe(true)
      f.panel.dispose()
    }
  })

  it('races the hosted final for a literal visible category with two complete, identical local readings',async()=>{
    const text='帮我把分类改成技能吧现在就做'
    for(const [visible,other,ok] of [[true,text,true],[false,text,false],[true,'帮我把分类改成插件吧现在就做',false]] as const){
      const {f,say,binding,run,control,editor}=pairedCapture(async()=>other,()=>visible?7:undefined)
      binding.mode='integrations'
      try {
        const first=say(text,['帮我把分类改成'])
        if(ok){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:600})
          expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
          expect(first.signal.aborted).toBe(true)
        }else{
          await new Promise(r=>setTimeout(r,32))
          expect(run).not.toHaveBeenCalled()
          expect(first.signal.aborted).toBe(false)
        }
        for(const op of [control,editor,f.run])expect(op).not.toHaveBeenCalled()
      } finally {f.panel.dispose()}
    }
  })
  it('holds overlapping public names and repeated determiners only until both literal corrections return',async()=>{
    const prefix='不要点经验记忆请选', files=prefix+'文件资料'
    const parts=['文','文文件','文文件资料','文文件资','文件资','文件资料资','文件资料'].map(x=>prefix+x)
    const head='选全部不对点一下已暂停', status=head+'那个标签'
    const echo=head+'那个那个标签'
    const action='选应用不对点一下', target=action+'MCP那个标签'
    const column='帮我选应用那一栏', corrected=column+'不对点击技能标签页'
    const switchFrom='请切换到已完成标签', change=switchFrom+'说反了改点已开启那个标签'
    const echoes=[switchFrom+'说',switchFrom+'说说反',switchFrom.replace('到','到到')+'说反了']
    const back=column+'刚才这个说错了切到插件标签'
    const backParts=[column,column+'一栏刚',column+'一栏刚才']
    const lead='帮我先点插件不对改点应用标签'
    const field='先别点文件资料我要点的是', memory=field+'经验记忆'
    const doubled=memory+'是经验', transient=field+'的是经验'
    const previews=['先别点','先别','先别点',field,memory,doubled,transient,doubled]
    const double=column+'一栏不'
    const second='点经验记忆不对选中', repeated=second+'中文', restored=second+'文件资料'
    const letters=['M','MC','MCP MC','MCP MCP那','MCP MCP那个','MCP那个','MCP那个标','MCP那个标签'].map(s=>action+s)
    const latin='先点MCP标签说错了切到插件那一栏'
    const latinStart=['先点M','先点MCP','先点MCP MCP标','先点MCP标签标','先点MCP标签']
    const clause='选文件资料不对点一下', switched=clause+'经验记忆那个标签'
    const merged=['选文','选文文件','选文件','选文件资料',clause,clause.slice(0,-1),clause+'一']
    const reversed='请点经验记忆说错了选一下文件资料'
    const first='选已开启不对选已完成标签'
    const drift=['悬疑','悬疑开','悬疑','已开启','已开启已开启不对','已开启已开启不对选']
    const old='别点全部', secondStatus=old+'选已暂停标签'
    const rolling=[old,old+'选',old+'悬疑',old+'悬疑选已暂停',old+'悬疑已暂',old+'全部选已暂停']
    for (const [mode,series,witness,final,other,expected] of [
      ['scheduled',[...drift,first],first.slice(0,-1),first,first,'点击已完成标签'],
      ['scheduled',drift,first,first,first,''],
      ['scheduled',[...drift,first.slice(0,-1)],first,first,first,''],
      ['scheduled',[...drift,first],first,first,first.replace('已开启','已暂停'),''],
      ['scheduled',[...drift,first],first,first,first.replace('已完成','已暂停'),''],
      ['scheduled',[...drift,first],first,first,first.replace('选已','悬疑'),''],
      ['scheduled',[...drift,first+'别选',first],first,first,first,''],
      ['scheduled',['悬疑暂','悬疑','已开启',first],first,first,first,''],
      ['scheduled',['悬疑开','已开启已完成不对',first],first,first,first,''],
      ['scheduled',['悬疑开','已开启已开启不要选',first],first,first,first,''],
      ['integrations',[...drift,first],first,first,first,''],
      ['scheduled',[...rolling,secondStatus],secondStatus,secondStatus,secondStatus,'点击已暂停标签'],
      ['scheduled',[...rolling,old+'悬疑已完',secondStatus],secondStatus,secondStatus,secondStatus,''],
      ['scheduled',rolling.slice(0,-1),secondStatus,secondStatus,secondStatus,''],
      ['knowledge',[...merged,switched],switched.slice(0,-1),switched,switched,'点击经验记忆标签'],
      ['knowledge',['请点经','请点经经验','请点经验',reversed],reversed,reversed,reversed,'点击文件资料标签'],
      ['knowledge',['请点经','请点','请点经验',reversed],reversed,reversed,reversed,'点击文件资料标签'],
      ['knowledge',['请点经','请点','请点经验'],reversed,reversed,reversed,''],
      ['knowledge',['请点文','请点','请点经验',reversed],reversed,reversed,reversed,''],
      ['knowledge',['请点经等','请点','请点经验',reversed],reversed,reversed,reversed,''],
      ['knowledge',['请点经','请点','请点经验',reversed],reversed,reversed,reversed.replace('说错了',''),''],
      ['integrations',[...latinStart,latin],latin,latin,latin,'点击插件标签'],
      ['integrations',['先点MCPMCP标',latin],latin,latin,latin,''],
      ['integrations',['先点MCP MCP标不要',latin],latin,latin,latin,''],
      ['integrations',['先点MCP MCT标',latin],latin,latin,latin,''],
      ['integrations',[...latinStart,latin],latin,latin,latin.replace('MCP','MCP MCP'),''],
      ['knowledge',['请点经','请点经经验','请点经验'],reversed,reversed,reversed,''],
      ['knowledge',['选文','选文文件',reversed],reversed,reversed,reversed,''],
      ['knowledge',[...merged,clause+'别动',switched],switched,switched,switched,''],
      ['knowledge',[...merged,clause+'文件',switched],switched,switched,switched,''],
      ['knowledge',[...merged,switched],switched,switched,switched.replace('一下','一下一'),''],
      ['knowledge',[...merged,switched],switched,switched.replace('文件','文文件'),switched,''],
      ['knowledge',[...merged,switched],switched,switched,switched.replace('不对',''),''],
      ['integrations',['帮我先','帮我点','帮我先点',lead],lead,lead,lead,'点击应用标签'],
      ['integrations',['帮我先','帮我点'],lead,lead,lead,''],
      ['integrations',['帮我先','帮我点','帮我选',lead],lead,lead,lead,''],
      ['integrations',['帮我先','帮我点别',lead],lead,lead,lead,''],
      ['integrations',['帮我先','帮我点',lead],lead,lead,lead.replace('先',''),''],
      ['knowledge',[...previews,memory],doubled,memory,memory,'点击经验记忆标签'],
      ['knowledge',['先别点','先别',memory],memory,memory,memory,'点击经验记忆标签'],
      ['knowledge',['先别点','先别','先别选',memory],memory,memory,memory,''],
      ['knowledge',previews,doubled,memory,memory,''],
      ['knowledge',[...previews,memory],doubled,memory,doubled,''],
      ['knowledge',[...previews,memory],doubled,doubled,memory,''],
      ['knowledge',[...previews,memory],doubled+'别',memory,memory,''],
      ['knowledge',[memory,memory+'是文件',memory],memory,memory,memory,''],
      ['knowledge',[memory,transient+'别',memory],memory,memory,memory,''],
      ['knowledge',[memory,memory+'是经验记忆吗',memory],memory,memory,memory,''],
      ['integrations',letters,target,target,target,'点击MCP标签'],
      ['integrations',[column,double,corrected],corrected,corrected,corrected,'点击技能标签'],
      ['scheduled',[...echoes,change],change,change,change,'点击已开启标签'],
      ['scheduled',echoes,change,change,change,''],
      ['scheduled',[...echoes,change],change,change,change.replace('说反','说错'),''],
      ['scheduled',[...echoes,change.replace('完成','暂停'),change],change,change,change,''],
      ['scheduled',[...echoes,change+'别点',change],change,change,change,''],
      ['scheduled',[...echoes,switchFrom+'说说而已',change],change,change,change,''],
      ['scheduled',[...echoes,change],change,change,change.replace('到','到到'),''],
      ['integrations',[...echoes,change],change,change,change,''],
      ['integrations',[...backParts,back],back,back,back,'点击插件标签'],
      ['integrations',backParts,back,back,back,''],
      ['integrations',[...backParts,back],back,back,back.replace('插件','技能'),''],
      ['integrations',[...backParts,column+'刚才先等等',back],back,back,back,''],
      ['integrations',[...backParts,back],back,back,back.replace('刚才','刚刚'),''],
      ['integrations',[...backParts,column+'刚刚',back],back,back,back,''],
      ['integrations',[column,double+'选',corrected],corrected,corrected,corrected,''],
      ['integrations',[column,double,corrected],corrected,corrected,corrected.replace('一栏','一栏一栏'),''],
      ['knowledge',[second,repeated,restored],restored,restored,restored,'点击文件资料标签'],
      ['knowledge',[second,repeated],restored,restored,restored,''],
      ['knowledge',[second,repeated+'别',restored],restored,restored,restored,''],
      ['integrations',[action+'MCP MCP别选',target],target,target,target,''],
      ['integrations',[action+'MCP MCT那个',target],target,target,target,''],
      ['integrations',[action+'MCP 应用那个',target],target,target,target,''],
      ['integrations',letters,target,target,target.replace('MCP','MCP MCP'),''],
      ['integrations',letters,target,target.replace('MCP','MCP MCP'),target,''],
      ['knowledge',parts,files+'资',files,files,'点击文件资料标签'],
      ['knowledge',parts.slice(0,4),files,files,files,''],
      ['knowledge',[...parts.slice(0,3),prefix+'经验记忆',files],files,files,files,''],
      ['knowledge',parts,files,files,prefix+'文文件资料',''],
      ['scheduled',[head,head+'那个标',head+'那个标标签',echo,status],head+'那个标标签',status,status,'点击已暂停标签'],
      ['scheduled',[head,status,echo,status],status,status,echo,''],
      ['scheduled',[head,status,echo+'别点',status],status,status,status,''],
      ['scheduled',[head,status,echo,status],status,echo,status,'']
    ] as const) {
      const {f,run,binding,control,editor}=pairedCapture(async()=>other)
      try {
        binding.mode=mode
        startPhrase(f,series[0]!)
        for (const text of series.slice(1)) f.emit({type:'partial',text})
        f.emit({type:'command-reset',witness,peer:'',reviewTail:Buffer.alloc(4500)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:final})
        if (expected) {
          await vi.waitFor(()=>expect(run,witness).toHaveBeenCalledOnce(),{timeout:420})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:expected})
        } else {
          await new Promise(resolve=>setTimeout(resolve,20))
          expect(run,series.join('/')).not.toHaveBeenCalled()
        }
        for (const action of [editor,control,f.run]) expect(action).not.toHaveBeenCalled()
      } finally { f.panel.dispose() }
    }
  })

  it('retains a repeated column suffix at the pause until a fresh preview and both local finals restore it',async()=>{
    const actual='请选文件资料按钮刚才那个说错了点一下经验记忆那一栏'
    const echo=actual+'一'
    for(const [held,after,first,second,ok] of [
      [echo,actual,actual,actual,true],[actual+'那一',actual,actual,actual,true],
      [actual+'栏',actual,actual,actual,true],[echo,'',actual,actual,false],
      [actual+'等',actual,actual,actual,false],[actual+'一会',actual,actual,actual,false],
      [echo,actual,echo,actual,false],[echo,actual,actual,echo,false],
      [echo,actual,actual,actual.replace('刚才那个说错了',''),false],
      [echo,actual.replace('那一栏','这一栏'),actual,actual,false],
    ] as const){
      const {f,run,binding,editor,control}=pairedCapture(async()=>second)
      try{
        binding.mode='knowledge'
        startPhrase(f,actual.slice(0,-2))
        f.emit({type:'partial',text:held})
        f.emit({type:'command-reset',witness:held,peer:'',reviewTail:Buffer.alloc(4600)})
        f.emit({type:'state',state:'transcribing'})
        if(after)f.emit({type:'partial',text:after})
        f.emit({type:'utterance',text:first})
        if(ok) {
          await vi.waitFor(()=>expect(run,held).toHaveBeenCalledOnce(),{timeout:500})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击经验记忆标签'})
        } else {
          await new Promise(resolve=>setTimeout(resolve,25))
          expect(run,held).not.toHaveBeenCalled()
        }
        for (const action of [editor,control,f.run]) expect(action).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })
  it('carries a corroborated pixel unit only for two literal measurements on the same canvas',async()=>{
    const address='请把左上那张卡片的宽度改成'
    const gold=address+'405像素同时把高度调到215像素'
    const local=gold.slice(0,-2)+'向左'
    for(const variant of ['same','changed canvas','new amount','different unit','withdrawn','hosted drift','missing partial',
      'different noun','hosted rollback','remote move','read instead','split number','shifted title']){
      const {f,binding,run,editor,control}=pairedCapture(async()=>{
        if(variant==='changed canvas')binding.generation='other'
        return variant==='different unit'?local:variant==='new amount'?gold.replace('405','450'):
          variant==='different noun'?gold.replace('左上','左下'):variant==='withdrawn'?gold+'不用了':
          address+'四百零五像素，同时把高度调到两百一十五像素。'
      })
      try{
        binding.mode='research'
        startPhrase(f,address)
        const stream=f.turns[0]!
        await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
        const extra:Record<string,string>={
          'hosted rollback':address+'410像素','remote move':address+'405向左挪',
          'read instead':'看一下'+address,'shifted title':address.replace('左上','右上')
        }
        for(const text of [address,address+'400',extra[variant],address+'405像素',
          gold.slice(0,-5)+'两',gold.slice(0,-5)+'210',variant==='missing partial'?undefined:gold]){
          if(text)stream.receive({type:'partial',text})
        }
        f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text:local})
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        stream.receive({type:'final',text:variant==='hosted drift'?gold.replace('215','216'):
          variant==='split number'?gold.replace('405','4 05'):gold+'。'})
        if(variant==='same'){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:850})
          expect(run.mock.lastCall?.[0]).toMatchObject({local,pixelUnits:true})
        }else{
          await new Promise(resolve=>setTimeout(resolve,42))
          expect(run.mock.calls.some(([req])=>req.pixelUnits),variant).toBe(false)
        }
        for(const other of [editor,control,f.run])expect(other).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it('waits for a literal correction after a guarded objection or an unfinished public role',async()=>{
    for(const role of [false,true]){
      const first=role?'请切到文件资料':'帮我切到技能这一栏'
      const verb=first+'不对点一下'
      const replacement=verb+(role?'经验记忆':'应用')
      const full=replacement+(role?'这一栏':'这个选项')
      const pause=role?replacement+'正义':full
      for(const variant of ['complete','peer disagrees','independent drift','no remote','incorrect first',
          'veto','binding','no restoration','missing correction','trailing query','dropped objection']){
        const {f,run,binding,editor,control}=pairedCapture(async()=>{
          if(variant==='binding')binding.sessionId='changed'
          return variant==='independent drift'?full.replace('点一下','点击'):full+'。'
        })
        try{
          binding.mode=role?'knowledge':'integrations'
          startPhrase(f,first.slice(0,3))
          if(variant!=='no remote')f.turns[0]!.receive({type:'partial',text:variant==='incorrect first'?first+'别':first})
          const steps=[first]
          if(!role||variant==='dropped objection')steps.push(first+'不')
          if(variant==='dropped objection')steps.push(first)
          if(variant==='veto')steps.push(first+'不用了')
          if(variant==='missing correction')steps.push(first+'不点一下')
          steps.push(first+'不对',verb,verb+'一',replacement,pause)
          for(const text of steps)f.emit({type:'partial',text})
          f.emit({type:'command-reset',witness:pause,peer:variant==='peer disagrees'?first:'',reviewTail:Buffer.alloc(4600)})
          f.emit({type:'state',state:'transcribing'})
          if(role&&variant!=='no restoration')f.emit({type:'partial',text:full})
          if(variant==='trailing query')f.emit({type:'partial',text:full+'在哪儿'})
          f.emit({type:'utterance',text:!role&&variant==='no restoration'?full.slice(0,-1):full})
          if(variant==='complete'){
            await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:720})
            expect(run.mock.lastCall?.[0]).toMatchObject({text:role?'点击经验记忆标签':'点击应用标签'})
          }else{
            await new Promise(resolve=>setTimeout(resolve,32))
            expect(run,variant+' '+role).not.toHaveBeenCalled()
          }
          for(const other of [editor,control,f.run])expect(other).not.toHaveBeenCalled()
        }finally{f.panel.dispose()}
      }
    }
  })

  it('rechecks overlapping fragments after an explicit correction without crossing a live page boundary',async()=>{
    const first='请选文件资料这一栏'
    const rest=first+'刚才那个说错了选一下'
    const final=rest+'经验记忆标签页'
    for(const variant of ['complete','changed','extra','no remote','remote replaced','lost target','declined','stopped']){
      const {f,run,binding,editor,control}=pairedCapture(async()=>{
        if(variant==='changed')binding.sessionId='changed'
        return variant==='extra'?final+'不要了':final+'。'
      })
      try{
        binding.mode='knowledge'
        startPhrase(f,'请选文件资料')
        if(variant!=='no remote')f.turns[0]!.receive({type:'partial',text:variant==='remote replaced'?'请选经验记忆':first})
        for(const text of [first,first+'一栏刚才',first+'刚才那那个',first+'一栏刚才那个',
            rest,rest+'一下经验',rest+'经验记忆经验',rest+'经验记忆经验记忆标']){
          f.emit({type:'partial',text})
        }
        if(variant==='declined')f.emit({type:'partial',text:rest+'先等等'})
        if(variant==='stopped')f.emit({type:'partial',text:rest+'取消'})
        const pause=final.slice(0,-1)
        f.emit({type:'partial',text:pause})
        f.emit({type:'command-reset',witness:pause,peer:'',reviewTail:Buffer.alloc(4600)})
        f.emit({type:'state',state:'transcribing'})
        if(variant!=='lost target')f.emit({type:'partial',text:final})
        f.emit({type:'utterance',text:final})
        if(variant==='complete'){
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:720})
          expect(run.mock.lastCall?.[0]).toMatchObject({text:'点击经验记忆标签'})
        }else{
          await new Promise(resolve=>setTimeout(resolve,32))
          expect(run,variant).not.toHaveBeenCalled()
        }
        for(const other of [editor,control,f.run])expect(other).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  })

  it('requires literal finals after a repeated label in the provisional native veto', async () => {
    const phrase = '选已暂停，不对，改点已完成标签'
    const echo = phrase.replace('已完成', '已完成完成')
    const { f, run, reader } = pairedCapture(async () => phrase)
    startPhrase(f, echo)
    f.emit({ type: 'command-reset', witness: echo, peer: '', reviewTail: Buffer.alloc(4300) })
    f.emit({ type: 'state', state: 'transcribing' })
    f.emit({ type: 'partial', text: phrase })
    f.emit({ type: 'utterance', text: phrase })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce(), { timeout: 500 })
    expect(reader.decode).toHaveBeenCalledOnce()
    expect(f.turns.every(t => !t.frames.length && !t.finished)).toBe(true)
  })

  it.each([
    ['打开笔记','note'],
    ['回到工作首页','home'],
    ['打开表格','spreadsheet'],
    ['进入研究看板','research'],
    ['切换到演示文稿','presentation'],
    ['打开知识库','knowledge'],
    ['请打开插件中心','plugin'],
    ['进入定时任务','scheduled'],
    ['打开图像工厂','image-factory'],
    ['切到聊天','messaging'],
    ['展开左侧栏',{kind:'panel',panel:'left',open:true}],
    ['收起右侧栏',{kind:'panel',panel:'right',open:false}],
    ['麻烦你马上转到知识库页面','knowledge'],
    ['先帮我去插件中心看看吧','plugin'],
    ['我想去定时任务那一页看一下','scheduled'],
    ['你帮我切到知识库去看看吧','knowledge'],
    ['给我把插件中心调出来一下','plugin'],
    ['请你把当前界面切换到表格','spreadsheet'],
    ['快点切换到研究看板','research'],
    ['立刻给我换到电子表格那一页','spreadsheet'],
    ['快，帮我进一下图像工厂','image-factory'],
    ['把当前界面换成知识库页面吧，快点！','knowledge'],
    ['现在就去首页','home'],
    ['你直接把当前页切到知识库','knowledge'],
    ['直接跳到插件中心那边去','plugin'],
    ['立马帮我跳到工作首页','home'],
    ['把当前页面切去演示文稿','presentation'],
    ['打开左侧栏吧',{kind:'panel',panel:'left',open:true}],
    ['右侧边栏赶紧收起来',{kind:'panel',panel:'right',open:false}],
  ] as const)('binds %s directly to one built-in destination with no desktop fallback',async(text,target)=>{
    const {f,run,editor,say,control}=pairedCapture(async()=>text)
    const first=say(text)
    await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce(),{timeout:700})
    expect(control.mock.calls[0]![0]).toEqual(target)
    expect(first.signal.aborted).toBe(true)
    expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',error:false})
    expect(run).not.toHaveBeenCalled()
    expect(editor).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  })

  it.each(['silence','stop','moved','continue'])('checks the same rail again after a measured pause (%s)',async scenario=>{
    const text = '先打开左侧的笔记'
    let version = 9
    const {f,run,reader,control,editor} = pairedCapture(async()=>text,()=>version)
    try {
      startPhrase(f,text)
      const first=f.turns[0]!
      first.receive({type:'partial',text})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      vi.useFakeTimers()
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text,continuationMs:300})
      await vi.advanceTimersByTimeAsync(240)
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(first.signal.aborted).toBe(true)
      expect(run).not.toHaveBeenCalled()
      if (scenario==='moved') version++
      if (scenario==='stop') {
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,1)})
        await vi.advanceTimersByTimeAsync(400)
        expect(run).not.toHaveBeenCalled()
        f.emit({type:'partial',text:'算了不用了'})
      }
      if (scenario==='continue') {
        f.emit({type:'partial',text:'再打开'})
        await vi.advanceTimersByTimeAsync(10)
        expect(run).toHaveBeenCalledOnce()
      }
      await vi.advanceTimersByTimeAsync(400)
      expect(run).toHaveBeenCalledTimes(['silence','continue'].includes(scenario)?1:0)
      for(const op of [control,editor,f.run]) expect(op).not.toHaveBeenCalled()
    } finally { f.panel.dispose(); vi.useRealTimers() }
  })

  it.each(['stable','changed','missing','different'])('keeps spoken side navigation on a confirmed rail control (%s)', async variant=>{
    const text='请先打开左边的演示文稿'
    let version=variant==='missing'?undefined:4
    const {f,run,editor,say,control}=pairedCapture(async()=>{
      if (variant==='changed') version=5
      return variant==='different'?text.replace('演示文稿','笔记'):text
    },()=>version)
    try {
      const first=say(text)
      if (variant==='stable') {
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:700})
        expect(run.mock.calls[0]?.[0]).toMatchObject({text,local:text,readOnly:false})
        expect(first.signal.aborted).toBe(true)
        expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired'})
      } else {
        await new Promise(resolve=>setTimeout(resolve,30))
        expect(run).not.toHaveBeenCalled()
      }
      expect(control).not.toHaveBeenCalled()
      expect(editor).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally { f.panel.dispose() }
  })

  it.each(['agree','different','withdraw','remote','binding','late','partial','cancel','rewrite'])(
    'checks a public command first heard in full after the last audio frame (%s)', async reason=>{
      const text='接下来打开一下右侧栏'
      const {f,reader,control,run,editor,binding}=pairedCapture(async()=>reason==='different'?'接下来打开一下左侧栏':text)
      try {
        startPhrase(f,'接')
        const first=f.turns[0]!
        f.emit({type:'command-end',commandPcm:Buffer.alloc(2400,2)})
        if(reason==='rewrite') f.emit({type:'partial',text:'接下来打开一下左侧栏'})
        f.emit({type:'partial',text:reason==='partial'?text.slice(0,-1):text})
        await new Promise(resolve=>setImmediate(resolve))
        expect(first.frames).toHaveLength(0)
        expect(reader.decode).not.toHaveBeenCalled()
        f.emit({type:'state',state:'transcribing'})
        f.emit({type:'utterance',text})
        await vi.waitFor(()=>expect(first.finished).toBe(true),{timeout:420})
        expect(Buffer.concat(first.frames)).toEqual(Buffer.concat([Buffer.alloc(3200,1),Buffer.alloc(2400,2)]))
        if(reason==='partial'||reason==='rewrite'){
          expect(reader.decode).not.toHaveBeenCalled()
          first.receive({type:'final',text:'取消'})
          return
        }
        expect(reader.decode).toHaveBeenCalledOnce()
        expect(reader.decode.mock.calls[0]![0]).toEqual(Buffer.concat(first.frames))
        first.receive({type:'partial',text:'接下来'})
        await new Promise(resolve=>setImmediate(resolve))
        expect(control).not.toHaveBeenCalled()
        if(reason==='withdraw') first.receive({type:'partial',text:'接下来先别打开'})
        if(reason==='remote') first.receive({type:'partial',text:'接下来打开一下左侧栏'})
        if(reason==='late') first.receive({type:'final',text:'先别动'})
        if(reason==='binding') binding.generation='another'
        if(reason==='cancel') f.panel.takeOver()
        first.receive({type:'partial',text:text.slice(0,-1)})
        if(reason==='agree'){
          await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce(),{timeout:420})
          expect(first.signal.aborted).toBe(true)
          expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
        } else {
          await new Promise(resolve=>setImmediate(resolve))
          expect(control).not.toHaveBeenCalled()
        }
        for(const other of [f.run,run,editor])expect(other).not.toHaveBeenCalled()
      } finally { f.panel.dispose() }
    })

  it('does not miss a delayed first hosted prefix, never authorizes from a single syllable',async()=>{
    const text='打开笔记'
    const {reader,say,control,f}=pairedCapture(async()=>text)
    const first=say(text,[])
    await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
    expect(control).not.toHaveBeenCalled()
    first.receive({type:'partial',text:'打'})
    await new Promise(resolve=>setImmediate(resolve))
    expect(control).not.toHaveBeenCalled()
    first.receive({type:'partial',text:'打开笔'})
    await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce())
    expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
    expect(first.signal.aborted).toBe(true)
  })

  it.each(['withdraw','changed','cancel','final'])('keeps a pending local agreement cancellable until the first compatible prefix (%s)',async reason=>{
    const text='打开笔记'
    const {reader,say,control,f}=pairedCapture(async()=>text)
    const first=say(text,[])
    await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
    if (reason==='withdraw') first.receive({type:'partial',text:'别打开'})
    if (reason==='changed') first.receive({type:'partial',text:'打开表格'})
    if (reason==='cancel') f.panel.takeOver()
    if (reason==='final') first.receive({type:'final',text:'取消'})
    first.receive({type:'partial',text:'打开笔记'})
    await new Promise(resolve=>setImmediate(resolve))
    expect(control).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
    expect(f.draw.mock.lastCall?.[0]?.recognition).not.toBe('paired')
  })

  it('routes a spoken invitation to a complete public page when the other reading agrees phonetically',async()=>{
    const {f,run,editor,say,control}=pairedCapture(async()=>undefined)
    try {
      const first=say('来吧带我去演示文稿',['来吧带我去掩饰'])
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(f.run).not.toHaveBeenCalled()
      first.receive({type:'final',text:'来吧，带我去掩饰文稿。'})
      await vi.waitFor(()=>expect(f.run.mock.calls.map(([text])=>text)).toEqual(['来吧带我去演示文稿']),{timeout:600})
      for (const other of [run,editor,control])expect(other).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })

  it.each([
    ['帮我取一下知识库','帮我去一下知识库。','knowledge'],
    ['麻烦你进一下定时任务','麻烦你静一下定时任务。','scheduled'],
    ['给我静一下工作首页','给我进一下工作首页。','home'],
    ['帮我去一下演示文稿','帮我取一下演示文稿。','presentation'],
  ])('checks both whole verbs and the literal built-in page before navigating %s',async(device,hosted,target)=>{
    const {f,run,editor,say,control}=pairedCapture(async()=>undefined)
    try {
      const first=say(device,[hosted.slice(0,5)])
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(control).not.toHaveBeenCalled()
      first.receive({type:'final',text:hosted})
      await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce(),{timeout:500})
      expect(control.mock.calls[0]![0]).toBe(target)
      for (const other of [run,editor,f.run])expect(other).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  })

  it.each([
    ['从定时任务去知识库页面','从定时任务去知识库页面。','knowledge'],
    ['能否麻烦你离开定时任务进插件中心里看看呢','能否麻烦你离开定时任务，进插件中心里看看呢？','plugin'],
    ['麻烦帮忙从计划任务转去知识库那一页可以吗','麻烦帮忙从计划任务转去知识库那一页，可以吗？','knowledge'],
    ['请你从定时任务这页转去研究看板','请你从定时任务这页，转去研究看板。','research'],
    ['能帮我去一下知识库吗现在就去看看','能帮我去一下知识库吗？现在就去看看！','knowledge'],
    ['我得去插件中心看看你现在带我走吗','我得去插件中心看看，你现在带我走吗？','plugin'],
    ['我要去看看知识库你现在能帮我搞定吗','我要去看看知识库，你现在能帮我搞定吗？','knowledge'],
    ['我想去研究看板看一下您马上能带我过去吗','我想去研究看板看一下，您马上能带我过去吗？','research'],
    ['我得去插件中心看看你现在带我走吗','我的趣插件中心看看，你现在带我走吗？',undefined],
    ['我得去插件中心看看你现在带我走吗','我得去插件中心看看。',undefined],
    ['我得去插件中心看看你现在带我走吗','我得去知识库看看，你现在带我走吗？',undefined],
    ['我得去插件中心看看你现在带我走吗','我得去插件中心看看，你现在别带我走。',undefined],
    ['我得去看看知识库你现在能帮我搞定吗','我得去看看知识库里的资料，你现在能帮我搞定吗？',undefined],
    ['我得去看看知识库你现在能帮我搞定吗','听他说我得去看看知识库，你现在能帮我搞定吗？',undefined],
    ['我得去看看知识库你现在能帮我搞定吗','我得去看看知识库，你现在能帮我搞定吗？先别去',undefined],
    ['请从定时任务转去知识库那页','请从定时任务转去知识库那页，再点经验记忆。',undefined],
    ['能不能麻烦你离开定时任务去插件中心呢','能不能麻烦你离开定时任务去插件中心呢？算了。',undefined],
    ['能不能麻烦你离开定时任务去插件中心呢','我能不能离开定时任务去插件中心呢？',undefined],
    ['从定时任务转去知识库','从定时任务转去知识库，可以吗？',undefined],
    ['麻烦帮忙从计划任务转去表格那页可以吗','麻烦帮忙从插件中心转去表格那页，可以吗？',undefined],
    ['能帮我去一下知识库吗现在就去看看','能帮我去一下知识库吗？现在就去看看吗？',undefined],
    ['能麻烦帮忙去插件中心看看吗现在就去','能麻烦帮忙去插件中心看看吗？现在就去。','plugin'],
    ['你能不能带我去研究看板好吗马上过去','你能不能带我去研究看板好吗，马上过去！','research'],
    ['能帮我打开表格吗立刻切过去','能帮我打开表格吗？立刻切过去。','spreadsheet'],
    ['麻烦你带我去笔记可以吗现在就去','麻烦你带我去笔记，可以吗？现在就去！','note'],
    ['能麻烦帮忙去插件中心看看吗现在就去','能麻烦帮忙去插件中心看看吗？',undefined],
    ['能帮我打开知识库吗现在就去','能帮我打开知识库吗？现在就去吗？',undefined],
    ['能帮我打开知识库吗现在就去','能帮我打开知识库吗？现在就去笔记。',undefined],
    ['能不能帮我打开知识库吗现在就去','能不能帮我打开插件中心吗？现在就去。',undefined],
    ['能帮我打开知识库吗现在就去','能帮我打开知识库吗？现在就去，别执行。',undefined],
    ['能帮我打开知识库吗现在就去','他说能帮我打开知识库吗？现在就去。',undefined],
    ['能帮我打开知识库吗现在就去','能帮我打开知识库吗？现在不要去。',undefined],
    ['能帮我打开知识库吗现在就去','能帮我打开知识库吗？现在就去改表格。',undefined],
    ['帮我从定时任务过去看看插件中心','帮我从定时任务，过去看看插件中心。','plugin'],
    ['麻烦帮我从定时任务出去去插件中心那儿看看','麻烦帮我从定时任务出去，去插件中心那儿看看。','plugin'],
    ['先从定时任务出来然后去知识库那边看一下','先从定时任务出来，然后去知识库那边看一下。','knowledge'],
    ['从计划任务去笔记那里看看','从计划任务，去笔记那里看看。','note'],
    ['从定时任务出去去知识库那儿看看','从定时任务出去。',undefined],
    ['从定时任务出去去知识库那儿看看','从定时任务出去，别去知识库那儿看看。',undefined],
    ['从定时任务出去去知识库那儿看看','从定时任务出去，去知识库那儿看看月报。',undefined],
    ['从定时任务出去去知识库那儿看看','从工作首页出去，去知识库那儿看看。',undefined],
    ['从定时任务出去去知识库那儿看看','从定时任务出去，去插件中心那儿看看。',undefined],
    ['从计划任务过去看一下表格','从计划任务过去看一下表格。','spreadsheet'],
    ['从定时任务过去看看知识库','从笔记过去看看知识库。',undefined],
    ['从定时任务过去看看知识库','从定时任务过去看看聊天。',undefined],
    ['从知识库过去看看表格','从知识库过去看看表格。',undefined],
    ['从定时任务过去看看知识库','从定时任务过去看看知识库再搜简报。',undefined],
    ['从定时任务过去看看知识库','从定时任务看看知识库。',undefined],
    ['能帮我从定时任务转到知识库里看看吗','能帮我从定时任务转到知识库里看看吗？','knowledge'],
    ['麻烦你切出定时任务带我回插件中心好不好','麻烦你切出定时任务，带我回插件中心好不好？','plugin'],
    ['能不能帮我从定时任务去研究看板','能不能帮我从定时任务去研究看板？','research'],
    ['麻烦帮我从计划任务转到表格里看一下','麻烦帮我从计划任务转到表格里看一下。','spreadsheet'],
    ['能帮我从定时任务转到知识库里看看吗','能帮我从定时任务转到插件中心里看看吗？',undefined],
    ['能帮我从定时任务去知识库吗','怎么能帮我从定时任务去知识库？',undefined],
    ['请切出定时任务带我回聊天','请切出定时任务，带我回聊天然后发消息。',undefined],
    ['能帮我从定时任务转到聊天吗','他说能帮我从定时任务转到聊天吗？',undefined],
    ['从定时任务去知识库','从定时任务去知识库好不好？',undefined],
    ['咱们从定时任务去知识库里头看看','咱们从定时任务去知识库里头看看。','knowledge'],
    ['从计划任务换到插件中心里操作','从计划任务换到插件中心里操作。','plugin'],
    ['快离开定时任务直接进插件中心','快，离开定时任务，直接进插件中心。','plugin'],
    ['帮我从计划任务切去表格里面看一下','帮我从计划任务切去表格里面看一下。','spreadsheet'],
    ['咱从定时任务转到聊天看看','咱从定时任务转到聊天看看。','messaging'],
    ['从定时任务换到知识库里操作','从定时任务换到知识库里操作一下搜索框。',undefined],
    ['咱从定时任务去知识库里头看看','咱从任务列表去知识库里头看看。',undefined],
    ['咱从定时任务去知识库里头看看','咱从定时任务去知识库里头看看好吗？',undefined],
    ['咱从定时任务去知识库里头看看','咱从定时任务去知识库里头看看再到表格。',undefined],
    ['从插件中心换到知识库里操作','从插件中心换到知识库里操作。',undefined],
    ['请从计划任务切换到插件中心','请从计划任务切换到插件中心。','plugin'],
    ['先离开定时任务马上去知识库','先离开定时任务，马上去知识库。','knowledge'],
    ['麻烦你离开计划任务页面然后转到聊天','麻烦你离开计划任务页面，然后转到聊天。','messaging'],
    ['离开笔记再去聊天','离开笔记，再去聊天。',undefined],
    ['离开定时任务再去聊天','离开定时任务再去表格。',undefined],
    ['离开定时任务再去聊天','关闭定时任务再去聊天。',undefined],
    ['离开定时任务再去聊天','离开定时任务再去聊天，算了别去。',undefined],
    ['离开定时任务再去聊天','离开定时任务再去聊天吗？',undefined],
    ['从定时任务去知识库','从定时任务去插件中心。',undefined],
    ['从定时任务去知识库','从笔记去知识库。',undefined],
    ['从知识库去表格','从知识库去表格。',undefined],
    ['从定时任务去知识库','去知识库。',undefined],
    ['帮我从当前这个定时任务页面换到演示文稿吧','帮我从当前这个定时任务页面换到演示文稿吧。','presentation'],
    ['从现在的计划任务转到工作首页吧','从现在的计划任务，转到工作首页吧。','home'],
    ['从当前这个定时任务页面去笔记吧','从当前这个定时任务页面去表格吧。',undefined],
    ['从当前的插件中心换到研究看板','从当前的插件中心换到研究看板。',undefined],
    ['从现在的定时任务去笔记吧','从现在的定时任务去笔记吧，然后新建。',undefined],
    ['从当前这个定时任务去聊天吧','从当前这个定时任务去聊天吧？',undefined],
    ['从定时任务去知识库','从定时任务去知识库再搜索简报。',undefined],
  ] as const)('requires matching page requests and verifies any stated origin against the starting page (%s / %s)', async (device,hosted,target)=>{
    const {f,run,editor,say,control}=pairedCapture(async()=>device)
    try {
      const first=say(device)
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(control).not.toHaveBeenCalled()
      first.receive({type:'final',text:hosted})
      if(target){
        await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce(),{timeout:600})
        expect(control.mock.calls[0]![0]).toBe(target)
      } else {
        await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0].speechHint).toContain('未确认要打开的页面'),{timeout:600})
        expect(control).not.toHaveBeenCalled()
      }
      for(const op of [run,editor,f.run])expect(op).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  })

  it('disallows an isolated near-verb, a different destination, stale binding or any missing step',async()=>{
    const local='请你静一下图像工厂'
    for (const hosted of [local,'请你进一下研究看板','进一下图像工厂','请你进一下图像工厂吗',
      '请你进一下图像工厂然后打开笔记','取消','请你别进一下图像工厂','请你进一下图像工厂']) {
      const {f,say,binding,control,run,editor}=pairedCapture(async()=>undefined)
      try {
        const first=say(local,['请你'])
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        if (hosted==='请你进一下图像工厂') binding.sessionId='other'
        first.receive({type:'final',text:hosted})
        await new Promise(resolve=>setTimeout(resolve,20))
        for(const action of [control,run,editor,f.run])expect(action,hosted).not.toHaveBeenCalled()
      } finally {f.panel.dispose()}
    }
  })

  it('waits for the actual navigation receipt and never retries a failed destination as a desktop action',async()=>{
    const text='打开笔记'
    const {f,run,editor,say,control}=pairedCapture(async()=>text)
    let fail!:(reason:Error)=>void
    control.mockImplementationOnce(()=>new Promise((_resolve,reject)=>{fail=reject}))
    say(text)
    await vi.waitFor(()=>expect(control).toHaveBeenCalledOnce())
    expect(f.draw.mock.lastCall?.[0]?.running).toBe(true)
    fail(Error('已遮挡'))
    await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]).toMatchObject({error:true,running:false}))
    expect(f.run).not.toHaveBeenCalled()
    expect(editor).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    expect(control).toHaveBeenCalledOnce()
  })

  it.each(['点击已完成标签', '点击已暂停按钮', '打开插件中心点击技能标签', '打开知识库，然后点击经验记忆选项卡', '打开定时任务，然后点击已完成标签', '打开定时任务，只看已暂停的任务', '打开插件中心切到技能分类'])('uses only complete matching local results for %s',async text=>{
    const {f, reader, run, editor, say} = pairedCapture(async () => text)
    const first = say(text+'。',[text.slice(0,3), text])
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:600})
    expect(reader.decode).toHaveBeenCalledOnce()
    const audio = reader.decode.mock.calls[0]![0]
    expect([audio.length, audio[0],audio.at(-1)]).toEqual([6400,1,2])
    expect(first.signal.aborted).toBe(true)
    expect(f.turns[1]!.signal.aborted).toBe(false)
    first.receive({type:'final',text:'点击已暂停按钮'})
    expect(run).toHaveBeenCalledOnce()
    expect(editor).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
    expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'paired',cloudResults:0})
    expect(f.window.delivered).toEqual([])
    f.panel.microphone()
    expect(reader.dispose).toHaveBeenCalled()
  })

  it.each(['different','remote withdrawal','remote rewrite','empty','too long','decoder failed','not ready','still decoding'])('waits for the hosted reading on %s', async reason => {
    const text = '点击已完成标签'
    const {f, reader, run, editor, say} = pairedCapture(async () => {
      if (reason === 'decoder failed') throw Error('unavailable')
      return reason === 'different' ? '点击已暂停标签' : text
    })
    if (reason === 'not ready') reader.ready = false
    if (reason === 'still decoding') Object.assign(reader,{ready:false,model:'x-asr'})
    const partials = reason === 'empty' ? [] : reason === 'remote withdrawal' ? [text+'算了'] :
      reason === 'remote rewrite' ? ['点击已暂停', text] : [text]
    const first = say(text,partials,reason === 'too long' ? 256000 : 3200)
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    if (reason === 'still decoding') expect(reader.decode).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    expect(first.signal.aborted).toBe(false)
    first.receive({type:'final',text})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'cloud',cloudResults:1})
    expect(editor).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  })

  it('preserves the initial session even when a port mutates its current binding before the final',async()=>{
    const text = '点击已完成标签'
    const {f, reader, run, binding} = pairedCapture(async()=>text)
    startPhrase(f,text)
    const first = f.turns[0]!
    first.receive({type:'partial',text})
    binding.generation = 'changed'
    f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
    f.emit({type:'state',state:'transcribing'})
    f.emit({type:'utterance',text})
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    first.receive({type:'final',text})
    await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]?.speechHint).toContain('跳过'))
    expect(reader.decode).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  })

  it.each(['warming','x-asr','sensevoice'])('uses only the new full recording when the reader becomes free during speech (%s)', async state=>{
    const text='点击已完成标签'
    const {f,reader,run}=pairedCapture(async()=>text)
    Object.assign(reader,state==='warming'?{ready:false,loadingModel:true}:{ready:false,model:state})
    startPhrase(f,text)
    expect(reader.decode).not.toHaveBeenCalled()
    const first=f.turns[0]!
    first.receive({type:'partial',text})
    expect(reader.decode).not.toHaveBeenCalled()
    Object.assign(reader,{ready:true,loadingModel:false})
    f.emit({type:'command-end',commandPcm:Buffer.alloc(3200,2)})
    f.emit({type:'state',state:'transcribing'})
    f.emit({type:'utterance',text})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    const pcm=reader.decode.mock.calls[0]![0]
    expect([pcm[0],pcm.at(-1),pcm.length]).toEqual([1,2,6400])
  })

  it.each(['takeover','new session','cloud wins','close mic'])('drops a late local result on %s',async reason=>{
    let finish!: (words:string)=>void
    const text = '点击已完成标签'
    const {f,reader,run,editor,say,binding} = pairedCapture(()=>new Promise(resolve=>{finish=resolve}))
    const first=say(text)
    await vi.waitFor(()=>expect(reader.decode).toHaveBeenCalledOnce())
    if(reason==='takeover') f.panel.stop()
    if(reason==='close mic') f.panel.microphone()
    if(reason==='new session') binding.sessionId='next'
    if(reason==='cloud wins'){
      first.receive({type:'final',text})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    }
    finish(text)
    await new Promise(resolve=>setImmediate(resolve))
    expect(run).toHaveBeenCalledTimes(reason==='cloud wins'?1:0)
    expect(editor).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  })
})

it('streams document instructions through word boundaries, then waits for a signed-in final',async()=>{
  const binding={mode:'presentation',sessionId:'plan',ownerAccountId:'qa',generation:'live'}
  const run=vi.fn(async(_request:import('../src/main/quick-command/workspace-intent').WorkRequest)=>'done')
  const f=commandCapture({workspace:{current:()=>binding,run}})
  const firstPartial=Date.now()
  startPhrase(f,'帮我做一份演示')
  const observedBefore=Date.now()
  const first=f.turns[0]!
  await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
  f.emit({type:'partial',text:'帮我做一份演示三页分别'})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
  f.emit({type:'command-end'})
  f.emit({type:'state',state:'transcribing'})
  const text='帮我做一份演示三页分别讲成本定价和利润'
  f.emit({type:'utterance',text})
  await vi.waitFor(()=>expect(first.finished).toBe(true))
  expect(first.frames).toHaveLength(2)
  expect(run).not.toHaveBeenCalled()
  first.receive({type:'final',text})
  await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
  expect(run.mock.calls[0]![0]).toMatchObject({binding,text,local:text,observed:{binding}})
  expect(run.mock.calls[0]![0].observed!.at).toBeGreaterThanOrEqual(firstPartial)
  expect(run.mock.calls[0]![0].observed!.at).toBeLessThanOrEqual(observedBefore)
  expect(f.run).not.toHaveBeenCalled()
})

it('never lets an interrupted, conflicting or offline edit become a desktop command',async()=>{
  const binding={mode:'spreadsheet',ownerAccountId:'lab',generation:'g',sessionId:'s'}
  const run=vi.fn(async()=>'unexpected')
  const f=commandCapture({workspace:{current:()=>binding,run}})
  startPhrase(f,'把第三列填上公式')
  const first=f.turns[0]!
  await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
  f.emit({type:'partial',text:'把第三列填上公式先别改'})
  await vi.waitFor(()=>expect(first.signal.aborted).toBe(true))
  f.emit({type:'command-end'})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text:'把第三列填上公式'})
  first.receive({type:'final',text:'把第三列填上公式'})
  await new Promise(resolve=>setTimeout(resolve,15))
  expect(run).not.toHaveBeenCalled()
  expect(f.run).not.toHaveBeenCalled()
})

it('catches up a long local prefix in bounded packets, then immediately streams single new frames',async()=>{
  const f=commandCapture()
  startPhrase(f,'嗯')
  const stream=f.turns[0]!
  const frames=Array.from({length:17},(_,index)=>Buffer.alloc(3200,index+1))
  for(const commandPcm of frames.slice(1)) f.emit({type:'command-frame',commandPcm})
  await Promise.resolve()
  expect(stream.frames).toHaveLength(0)
  f.emit({type:'partial',text:'帮我打开定时任务'})
  await vi.waitFor(()=>expect(stream.frames).toHaveLength(9))
  expect(stream.frames.every(frame=>frame.length<=6400)).toBe(true)
  expect(Buffer.concat(stream.frames).equals(Buffer.concat(frames))).toBe(true)
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,18)})
  await vi.waitFor(()=>expect(stream.frames).toHaveLength(10))
  expect(stream.finished).toBe(false)
  f.emit({type:'partial',text:'帮我打开定时任务，等等我改主意了'})
  expect(stream.signal.aborted).toBe(true)
  expect(f.run).not.toHaveBeenCalled()
})

function pause(f: ReturnType<typeof commandCapture>, text: string) {
  f.emit({type:'command-end',commandPcm:Buffer.alloc(600,3)})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text})
}

it.each(['manual','moved','obscured'] as const)(
  'keeps later audio private after %s between a quiet onset and its first word',async reason=>{
    const f=commandCapture()
    try{
      f.emit({type:'state',state:'listening'})
      f.emit({type:'level',level:.06})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,7)})
      if(reason==='manual')f.panel.takeOver()
      else f.panel.sceneChanged(reason)
      for(let i=0;i<5;i++)f.emit({type:'level',level:.5})
      f.emit({type:'partial',text:'打开工作首页'})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,8),sustainedSpeech:true})
      pause(f,'打开工作首页')
      await new Promise(r=>setImmediate(r))
      expect(f.turns.flatMap(turn=>turn.frames)).toEqual([])
      expect(f.run).not.toHaveBeenCalled()
      startPhrase(f,'打开笔记')
      pause(f,'打开笔记')
      await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
      expect(f.turns[0]!.frames.map(chunk=>chunk[0])).toEqual([1,3])
      f.turns[0]!.receive({type:'final',text:'打开笔记'})
      await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
      expect(f.run.mock.calls[0]?.[0]).toBe('打开笔记')
    }finally{f.panel.dispose()}
  })

it('streams a signed-in command before the pause, with one silent spare and no provisional actions',async()=>{
  const f = commandCapture()
  startPhrase(f,'打开')
  await vi.waitFor(()=>expect(f.turns[0]?.frames).toHaveLength(1))
  const first = f.turns[0]!
  expect(first.finished).toBe(false)
  expect(f.turns).toHaveLength(1)
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(8500,2)})
  first.receive({type:'partial',text:'打开笔记'})
  expect(f.draw.mock.lastCall?.[0]).toMatchObject({partial:'打开笔记',streaming:true,cloudResults:0})
  expect(f.run).not.toHaveBeenCalled()
  f.emit({type:'command-end',commandPcm:Buffer.alloc(600,3)})
  f.emit({type:'state',state:'transcribing'})
  await vi.waitFor(()=>expect(first.finished).toBe(true))
  expect(f.turns[1]?.frames).toEqual([])
  expect(first.frames.map(x=>x.length)).toEqual([3200,6400,2100,600])
  expect(first.frames.map(x=>x[0])).toEqual([1,2,2,3])
  first.receive({type:'final',text:'打开表格'})
  await Promise.resolve()
  expect(f.run).not.toHaveBeenCalled()
  f.emit({type:'utterance',text:'打开表格'})
  await vi.waitFor(()=>expect(f.run).toHaveBeenCalledTimes(1))
  expect(f.run.mock.calls[0]?.[0]).toBe('打开表格')
  expect(f.window.delivered).toEqual([])
  expect(f.draw.mock.lastCall?.[0]).toMatchObject({streaming:false,cloudResults:1})
  startPhrase(f,'展开左侧栏')
  pause(f,'展开左侧栏')
  await vi.waitFor(()=>expect(f.turns[1]?.finished).toBe(true))
  f.turns[1]!.receive({type:'final',text:'展开左侧栏'})
  await vi.waitFor(()=>expect(f.run).toHaveBeenCalledTimes(2))
  expect(f.run.mock.calls[1]?.[0]).toBe('展开左侧栏')
  f.panel.dispose()
  expect(f.turns.every(t=>t.signal.aborted)).toBe(true)
})

it('keeps idle, quiet, negated and quoted speech off the wire and never executes a revised question',async()=>{
  const f = commandCapture()
  for(const [words,level] of [['随便聊聊',.3],['打开表格',.01],['不要打开表格',.3],['刚才说打开笔记吗',.3]] as const){
    startPhrase(f,words,level)
    pause(f,words)
    await Promise.resolve()
  }
  expect(f.turns.every(t=>!t.frames.length)).toBe(true)
  startPhrase(f,'打开')
  await vi.waitFor(()=>expect(f.turns[0]?.frames.length).toBe(1))
  f.turns[0]!.receive({type:'partial',text:'打开笔记'})
  f.emit({type:'command-reset'})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text:'打开笔记吗'})
  f.turns[0]!.receive({type:'final',text:'打开笔记'})
  expect(f.turns[0]?.signal.aborted).toBe(true)
  expect(f.run).not.toHaveBeenCalled()
})

it('requires both no-action context and a quotation cue to hold the next utterance after a sound-alike',()=>{
  for(const intro of ['我想看原画','我愿意上原画','先别动，我要画原画','别操作，我要看第一幅原画',
    '不用执行，打开原画','不要操作，输入原话','不用操作，我要回家','别改了',
    '不用操作，我喜欢艺术原画','先别动，我同意收藏原画','别动，我看一下原画']){
    const q=new CommandQuotation()
    q.finish(intro,0)
    expect(q.finish('打开知识库',800),intro).toBe(false)
  }
  for(const intro of ['不用执行，我说一遍原话','别操作，我练一下原画','先别动，我给你讲一句原话']){
    const q=new CommandQuotation()
    expect(q.finish(intro,0),intro).toBe(true)
    expect(q.observe('打开',1000)).toBe(true)
    expect(q.finish('打开知识库',4000)).toBe(true)
    expect(q.finish('进入计划任务',4500)).toBe(false)
  }
})

it('keeps a practice sentence out of the next action after an explicit no-action lead',async()=>{
  const f=commandCapture()
  try{
    startPhrase(f,'不用现在做')
    for(const text of ['我在练','我在练这','我在练这一','我在练这一句','我再练这一句'])
      f.emit({type:'partial',text:'不用现在做'+text})
    pause(f,'不用现在做我在练这一句')
    startPhrase(f,'把右侧栏展开')
    pause(f,'把右侧栏展开')
    await new Promise(r=>setImmediate(r))
    expect(f.turns.every(t=>!t.frames.length)).toBe(true)
    expect(f.draw.mock.lastCall?.[0].speechHint).toContain('转述')
    expect(f.run).not.toHaveBeenCalled()
    startPhrase(f,'打开表格')
    pause(f,'打开表格')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    f.turns.find(t=>t.finished)!.receive({type:'final',text:'打开表格'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  }finally{f.panel.dispose()}
  for(const [lead,hold] of [
    ['别操作，我再练这句话',true],['先别动，我只是在练这个句子',true],
    ['不要执行，我先练习一下这条指令',true],['不用立即做，我练那一句话',true],
    ['不用现在做，我只是练这一句，切回首页',false],
    ['不用现在做，我在练这首歌',false],['我在练这一句',false],
    ['先别动，我在练这条线',false],['不用操作，我在查这条指令',false],
  ]as const){
    const q=new CommandQuotation()
    q.finish(lead,0)
    expect(q.finish('打开表格',400),lead).toBe(hold)
    expect(q.finish('打开笔记',700),lead).toBe(false)
  }
})

it('holds only the quoted turn after an uncertain modifier in an explicit no-action lead',async()=>{
  const f=commandCapture()
  try{
    startPhrase(f,'不用')
    for(const text of ['不用正在','不用正在做','不用正在做我','不用正在做我练一下','不用正在做我练一下原画'])
      f.emit({type:'partial',text})
    f.emit({type:'input-incomplete'})
    startPhrase(f,'进入知识库')
    pause(f,'进入知识库')
    await new Promise(r=>setImmediate(r))
    expect(f.turns.every(t=>!t.frames.length)).toBe(true)
    expect(f.draw.mock.lastCall?.[0].speechHint).toContain('转述')
    expect(f.run).not.toHaveBeenCalled()
    startPhrase(f,'打开笔记')
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    f.turns.find(t=>t.finished)!.receive({type:'final',text:'打开笔记。'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  }finally{f.panel.dispose()}
  for(const [text,held]of [
    ['先别直接执行，我念一遍原话',true],['不要马上操作，我练一下圆话',true],
    ['不用立刻做，我照着念一遍原话',true],['不用正在做，我看一下原画',false],
    ['别在画布做，我搜一下原画',false],['不用输入做我练一下原话',false],
    ['我正在做，我练一下原话',false],['不用马上操作',false],
    ['不用现在做，我念一遍原话，跳到聊天',false],
  ]as const){
    const q=new CommandQuotation()
    q.finish(text,0)
    expect(q.finish('打开表格',500),text).toBe(held)
    expect(q.finish('打开笔记',750),text).toBe(false)
  }
})

it('holds a first-person recollection before a late objection, including dropped or revised prefixes',async()=>{
  for(const words of ['哎，我刚说要换到表格', '刚刚我提到想打开笔记','哦，我之前说 a 要点开应用那页']){
    const q=new CommandQuotation()
    expect(q.observe(words,0),words).toBe(true)
    expect(q.finish('打开笔记',450)).toBe(true)
    expect(q.finish('去插件中心',800)).toBe(false)
  }
  for(const intro of ['不用操作，我在练习','先别动，我再练习一下','我刚说要','刚才我说的是']){
    const q=new CommandQuotation()
    expect(q.finish(intro,0)).toBe(true)
    expect(q.finish('打开知识库',900)).toBe(true)
    expect(q.finish('打开笔记',1100)).toBe(false)
    q.finish(intro,1300)
    expect(q.finish('打开表格',6100)).toBe(false)
  }
  for(const words of ['我刚说错了，选已暂停','任务状态我刚说的是已暂停，哎不对，选已完成','我在练习吉他',
    '搜索我刚说要去的地方','输入我之前说要打开表格','我刚调整的那张卡片叫什么']){
    const q=new CommandQuotation()
    for(const prefix of Array.from(words,(_,i)=>words.slice(0,i+1)))expect(q.observe(prefix,0),prefix).toBe(false)
    expect(q.finish(words,200)).toBe(false)
  }
  const ui=vi.fn(async()=>'已操作')
  const f=commandCapture({ui:{run:ui}})
  try{
    startPhrase(f,'哎我刚说要切到应用那一页')
    pause(f,'切到应用那一页')
    await new Promise(resolve=>setImmediate(resolve))
    expect(f.turns.every(t=>!t.frames.length&&!t.finished)).toBe(true)
    expect(ui).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
    startPhrase(f,'打开笔记')
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
  }finally{f.panel.dispose()}
})

it('protects a reported question across a pause without extending a complete example or a plain stop',async()=>{
  for(const words of ['同事问我怎么操作，先别动','朋友刚问怎么用，暂时不用操作','刚才有人问我怎么做，别执行',
    '同事说，先别操作','请先别动，朋友问我应该怎么用']){
    const q=new CommandQuotation()
    expect(q.finish(words,0),words).toBe(true)
    q.onset(310)
    expect(q.observe('帮我',1370),words).toBe(true)
    expect(q.finish('帮我换回文件资料标签',4220),words).toBe(true)
    expect(q.finish('切到应用选项卡',4540),words).toBe(false)
  }
  for(const text of ['同事问我怎么操作，切到应用这个标签','朋友问我怎么用，先别动，点开笔记',
    '别执行','先别动','怎么操作','帮我搜索同事问我怎么操作','我不认识那位同事']){
    const q=new CommandQuotation()
    q.finish(text,0)
    expect(q.finish('切到应用标签',1000),text).toBe(false)
  }
  const f=commandCapture()
  try{
    for(const text of ['同事问我怎么操作，先别动','帮我切回插件那个页签']){
      startPhrase(f,text)
      pause(f,text)
      await new Promise(r=>setImmediate(r))
    }
    expect(f.turns.every(t=>!t.frames.length&&!t.finished)).toBe(true)
    expect(f.run).not.toHaveBeenCalled()
    startPhrase(f,'打开笔记')
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
  }finally{f.panel.dispose()}
})

it('treats a casual mention as a quotation even when a no-action lead was split off',async()=>{
  for(const parts of [
    ['哦对别动','现在只是说说点击已暂停的事儿','别操作了'],
    ['现在我只是想说一说','打开电子表格'],
    ['我就是随口提一句','帮我进入知识库'],
    ['我只是聊聊把右上卡片标题改成清单'],
  ]){
    const f=commandCapture()
    try{
      for(const text of parts){
        startPhrase(f,text)
        pause(f,text)
        await new Promise(resolve=>setImmediate(resolve))
      }
      expect(f.turns.every(t=>!t.frames.length&&!t.finished),parts.join('/')).toBe(true)
      expect(f.run).not.toHaveBeenCalled()
      startPhrase(f,'打开笔记')
      pause(f,'打开笔记')
      await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    }finally{f.panel.dispose()}
  }
  const q=new CommandQuotation()
  expect(q.finish('点一下应用，我刚才只是说说而已',0)).toBe(true)
  expect(q.finish('打开笔记',800)).toBe(false)
  expect(q.finish('搜索我只是说说',1300)).toBe(false)
})

it('measures the gap before a quotation from its first eligible audio even when the recognizer lags',async()=>{
  const clock=vi.spyOn(performance,'now').mockReturnValue(0)
  const f=commandCapture()
  try {
    startPhrase(f,'我来举个例子')
    pause(f,'我来举个例子')
    clock.mockReturnValue(3100)
    f.emit({type:'state',state:'listening'})
    for(let i=0;i<5;i++)f.emit({type:'level',level:.5})
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,1)})
    clock.mockReturnValue(4330)
    f.emit({type:'partial',text:'打开知识库'})
    clock.mockReturnValue(7400)
    pause(f,'打开知识库')
    await new Promise(r=>setImmediate(r))
    expect(f.turns.every(t=>!t.frames.length)).toBe(true)
    expect(f.run).not.toHaveBeenCalled()
    expect(f.draw.mock.lastCall?.[0].speechHint).toContain('转述')
    clock.mockReturnValue(8100)
    startPhrase(f,'打开笔记')
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
  }finally{clock.mockRestore();f.panel.dispose()}
})
it('never extends a quote on noise, an expired onset, repeated frames or a plain stop',()=>{
  for(const [intro,onsets,first,held] of [
    ['我来举个例子',[],3500,false],
    ['我来举个例子',[3201],3560,false],
    ['我来举个例子',[3000],4499,true],
    ['我来举个例子',[3000,4100,4480],4520,false],
    ['我来举个例子',[200],3260,false],
    ['先不用操作',[2990],3420,false],
  ] as const){
    const q=new CommandQuotation()
    q.finish(intro,0)
    for(const t of onsets)q.onset(t)
    expect(q.observe('点一下',first)).toBe(held)
    expect(q.finish('点一下已暂停标签',first+2900)).toBe(held)
    expect(q.finish('打开笔记',first+3600)).toBe(false)
  }
  const lost=new CommandQuotation()
  lost.finish('比如说',0)
  lost.onset(3000)
  lost.interrupted()
  expect(lost.finish('打开工作首页',3500)).toBe(false)
})

it('scopes a pause after a past-time marker to one utterance, keeping a possessive or query literal intact',()=>{
  for (const opening of ['当时，','那会儿','那时候','嗯，那时','我以前','那阵子']) {
    const q=new CommandQuotation()
    expect(q.finish(opening,0),opening).toBe(true)
    expect(q.finish('给我看已完成的任务',1200),opening).toBe(true)
    expect(q.finish('现在去工作首页',1300),opening).toBe(false)
    expect(q.finish(opening+'帮我切到笔记',1400),opening).toBe(true)
    expect(q.finish('去工作首页',1500),opening).toBe(false)
  }
  for(const literal of ['那会儿的记录','那时候的会议','搜索我以前的笔记','输入当时','以前三项为准'])
    expect(new CommandQuotation().finish(literal,0),literal).toBe(false)
})

it('bounds a reported phrase by onset, not duration, without carrying a plain stop or a completed quote',()=>{
  const q=new CommandQuotation()
  expect(q.finish('我来转述一下，',0)).toBe(true)
  expect(q.observe('把',2200)).toBe(true)
  expect(q.finish('把右侧栏展开，然后切到下一项',8600)).toBe(true)
  expect(q.finish('去工作首页',8700)).toBe(false)
  expect(q.finish('比如说',9000)).toBe(true)
  expect(q.observe('打开',14000)).toBe(false)
  expect(q.finish('打开笔记',14100)).toBe(false)
  expect(q.finish('别动',14500)).toBe(false)
  expect(q.finish('点开表格',15000)).toBe(false)
  expect(q.finish('我只是念这句，切到插件。',16000)).toBe(true)
  expect(q.finish('点开笔记',16500)).toBe(false)
  expect(q.finish('同事让你打开知识库',17000)).toBe(true)
  expect(q.finish('帮我读一下这里的指令',17500)).toBe(false)
  expect(q.finish('我照着这行的格式做',18000)).toBe(false)
  expect(q.finish('我就是照着练',18500)).toBe(false)
  expect(q.finish('不用操作，我照着念，打开表格',19000)).toBe(true)
  expect(q.finish('点开笔记',19300)).toBe(false)
})

it('retains a quote across an incomplete native introduction even without streamed audio and leaves dictation alone',()=>{
  const f=setup()
  const onEvent=vi.fn()
  expect(f.controller.startCommand(request,onEvent)).toMatchObject({ok:true})
  f.emit({type:'state',state:'listening'})
  f.emit({type:'partial',text:'接下来这句话只是举例'})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'input-incomplete'})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text:'打开表格'})
  expect(onEvent.mock.lastCall?.[0]).toMatchObject({type:'utterance',quoted:true})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text:'打开笔记'})
  expect(onEvent.mock.lastCall?.[0].quoted).toBeUndefined()
  f.emit({type:'cancelled'})
  expect(f.invoke('start-composer',composer)).toMatchObject({ok:true})
  const text='我只是在念这句话，打开笔记'
  f.emit({type:'partial',text})
  f.emit({type:'final',text})
  expect(f.window.delivered.at(-1)).toMatchObject({type:'final',text})
})

it('keeps a chain of quotation introductions local, including re-punctuated or repeated fragments',async()=>{
  for(const lead of ['只是举个例子，我只是在读这句话，','下面是别人说的，','先别真动，我就是照着念，',
    '他当时说，','他们那时候还跟我说，','她昨天对我讲，','朋友原来提到，',
    '他刚才在说，','她刚刚还在跟我讲，','刚才同事在群里说，','朋友正在对我说，',
    '嗯，我举一个例子，下面这条只是转述，','我先读一遍原话，','只是举个。例子。我。只是。再读。这句话。']){
    const run=vi.fn()
    const f=commandCapture({ui:{run}})
    try{
      const words=lead+'选中已开启这个选项'
      startPhrase(f,words)
      pause(f,words)
      await new Promise(r=>setImmediate(r))
      expect(f.turns.every(t=>!t.frames.length),lead).toBe(true)
      expect(f.draw.mock.lastCall?.[0].speechHint,lead).toContain('转述')
      expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
      startPhrase(f,'打开表格')
      pause(f,'打开表格')
      await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    }finally{f.panel.dispose()}
  }
})

it.each(['别动，我只是在念这句话。','我就举个例子：','同事刚才说要','假如我说','下面这条指令只是示例',
  '他当时说','朋友那时候跟我说','他们昨天还提到',
  '他刚才在说','他们当时还在讲','刚刚有人在问','她还正在跟我说要',
  '只是举个例子，我只是在读这句话','先别动，我就是照着念','先别动，我就是照着练',
  '不用操作，下面是别人说的','不要执行，我现在读个例子','不用操作，我愿意上原画',
  '先别动，我照着练一遍原话'])(
  'keeps an attributed command after a pause private, then listens to the next request %s',async intro=>{
    const ui=vi.fn(async()=>'已操作')
    const f=commandCapture({ui:{run:ui}})
    try {
      startPhrase(f,intro)
      f.emit({type:'command-reset',witness:intro,peer:''})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text:intro})
      const quote='选中经验记忆那一栏'
      startPhrase(f,quote)
      pause(f,quote)
      await new Promise(r=>setImmediate(r))
      expect(f.turns.every(t=>t.frames.length===0)).toBe(true)
      expect(f.draw.mock.lastCall?.[0]).toMatchObject({speech:'listening',speechHint:expect.stringContaining('转述')})
      expect(ui).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
      startPhrase(f,'打开表格')
      pause(f,'打开表格')
      await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
      f.turns.find(t=>t.finished)!.receive({type:'final',text:'打开表格。'})
      await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
    } finally {f.panel.dispose()}
  },
)

it('keeps a split reading local despite a changed initial in the quotation marker',async()=>{
  const ui=vi.fn(async()=>'已操作')
  const f=commandCapture({ui:{run:ui}})
  try {
    startPhrase(f,'不用操作')
    for (const body of ['我','我练','我练衣裳','我练衣裳远','我练衣裳软化'])
      f.emit({type:'partial',text:'不用操作'+body})
    f.emit({type:'command-reset',witness:'不用操作我练衣裳软化',peer:''})
    f.emit({type:'state',state:'transcribing'})
    f.emit({type:'utterance',text:'不用操作我练一下软化'})
    startPhrase(f,'调出研究')
    pause(f,'调出研究看板')
    await new Promise(r=>setImmediate(r))
    expect(f.turns.every(t=>!t.frames.length)).toBe(true)
    expect(f.run).not.toHaveBeenCalled()
    expect(ui).not.toHaveBeenCalled()
    expect(f.draw.mock.lastCall?.[0].speechHint).toContain('转述')
    startPhrase(f,'打开笔记')
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    f.turns.find(t=>t.finished)!.receive({type:'final',text:'打开笔记。'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  }finally{f.panel.dispose()}
})
it('requires both a no-action preamble and a spoken reading for a near-sounding quote',()=>{
  for(const lead of ['先别动','你不用执行','不要操作','先不用真的做']){
    for(const tail of ['我练衣裳软化','我练一遍软话','我先练一句圆化','我复述一遍软话']){
      const q=new CommandQuotation()
      expect(q.finish(lead+tail,100),lead+tail).toBe(true)
      expect(q.finish('切换到知识库',700)).toBe(true)
      expect(q.finish('打开定时任务',900)).toBe(false)
    }
  }
  for (const text of ['我练一下软化','先不用操作','不用操作我想一下软化','别动我练一下绘画',
    '别动我看一下原画','不用操作我搜一下软化','不要操作我练一下软化然后切到笔记','不用操作我画一下原画',
    '不用操作，我只是说，打开表格','先别执行，帮我把搜索词换成软化']){
    const q=new CommandQuotation()
    q.finish(text,0)
    expect(q.finish('打开定时任务',300),text).toBe(false)
  }
})
it('carries an explicit hypothetical introduction over only its next example',()=>{
  for(const intro of ['我只是想做个假设','咱们打个比方','假如说','我先设想一下','比方说','假设','我就想假设一下啊']){
    const q=new CommandQuotation()
    expect(q.finish(intro,0),intro).toBe(true)
    q.onset(3000)
    expect(q.observe('现在',3900)).toBe(true)
    expect(q.finish('现在把这个卡片高度改成两百像素',8400)).toBe(true)
    expect(q.finish('打开笔记',8700)).toBe(false)
    expect(q.finish(intro,9000)).toBe(true)
    expect(q.finish('打开表格',13000)).toBe(false)
  }
  for(const text of ['我只是做个假设，把东门的客流量改成二十','打个比方，点开工作台']){
    const q=new CommandQuotation()
    expect(q.finish(text,0)).toBe(true)
    expect(q.finish('打开笔记',200)).toBe(false)
  }
  const partial=new CommandQuotation()
  expect(partial.observe('假设',0)).toBe(false)
  expect(partial.finish('假设检验',200)).toBe(false)
  expect(partial.finish('打开表格',500)).toBe(false)
  for(const text of ['搜一下假设检验','把选中文字改成假设','设想这个词怎么写','我想一下','我想假设分析','假设条件']){
    const q=new CommandQuotation()
    expect(q.finish(text,0),text).toBe(false)
    expect(q.finish('打开笔记',200)).toBe(false)
  }
})

it('vetoes a split hypothetical even when the first local final repeats a syllable',async()=>{
  const f=commandCapture()
  try{
    startPhrase(f,'哎我就是想假')
    pause(f,'哎 ，我就是想假设想。')
    startPhrase(f,'现在这个卡片')
    pause(f,'现在这个卡片高度改成180像素')
    await new Promise(r=>setImmediate(r))
    expect(f.run).not.toHaveBeenCalled()
    expect(f.draw.mock.lastCall?.[0].speechHint).toContain('转述')
    startPhrase(f,'打开表格')
    pause(f,'打开表格')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    f.turns.find(t=>t.finished)!.receive({type:'final',text:'打开表格。'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  }finally{f.panel.dispose()}
})

it('keeps a quote local when its introduction is recovered only on the device final',async()=>{
  const f=commandCapture()
  try {
    startPhrase(f,'不用操作')
    for(const text of ['我练','我愿意','我愿意衣裳','我练衣裳','我练衣裳软化'])
      f.emit({type:'partial',text:'不用操作'+text})
    f.emit({type:'command-reset',witness:'不用操作我练衣裳软化',peer:''})
    f.emit({type:'state',state:'transcribing'})
    f.emit({type:'utterance',text:'不用操作我愿意上原画'})
    startPhrase(f,'去图像')
    f.emit({type:'partial',text:'去图像工厂工'})
    pause(f,'去图像工厂')
    await new Promise(r=>setImmediate(r))
    expect(f.turns.every(t=>!t.frames.length)).toBe(true)
    expect(f.run).not.toHaveBeenCalled()
    expect(f.draw.mock.lastCall?.[0].speechHint).toContain('转述')
    startPhrase(f,'打开表格')
    pause(f,'打开表格')
    await vi.waitFor(()=>expect(f.turns.some(t=>t.finished)).toBe(true))
    f.turns.find(t=>t.finished)!.receive({type:'final',text:'打开表格。'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  } finally {f.panel.dispose()}
})

it('keeps a matching local prefix while a slower cloud preview catches up and accepts corrections',async()=>{
  const f=commandCapture()
  startPhrase(f,'打开表')
  await vi.waitFor(()=>expect(f.turns[0]?.frames).toHaveLength(1))
  const stream=f.turns[0]!
  stream.receive({type:'partial',text:'打开'})
  expect(f.draw.mock.lastCall?.[0]).toMatchObject({partial:'打开表',streaming:true})
  f.emit({type:'partial',text:'打开表格'})
  expect(f.draw.mock.lastCall?.[0].partial).toBe('打开表格')
  stream.receive({type:'partial',text:'打开笔记'})
  expect(f.draw.mock.lastCall?.[0].partial).toBe('打开笔记')
  stream.receive({type:'partial',text:'不要打开笔记'})
  expect(f.draw.mock.lastCall?.[0].partial).toBe('不要打开笔记')
  expect(f.run).not.toHaveBeenCalled()
  f.panel.dispose()
})

it('allows a provisional pane homophone to start audio but waits for both finals',async()=>{
  const f=commandCapture()
  startPhrase(f,'收集左侧栏')
  await vi.waitFor(()=>expect(f.turns[0]?.frames).toHaveLength(1))
  pause(f,'收起左侧栏')
  await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
  expect(f.run).not.toHaveBeenCalled()
  f.turns[0]!.receive({type:'final',text:'收起左侧栏'})
  await vi.waitFor(()=>expect(f.run).toHaveBeenCalledTimes(1))
  f.panel.dispose()
})

it('does not cross command boundaries when two streamed results arrive out of order',async()=>{
  const f = commandCapture()
  for(const text of ['打开表格','打开笔记']) {
    startPhrase(f,text)
    pause(f,text)
  }
  await vi.waitFor(()=>expect(f.turns.filter(t=>t.finished)).toHaveLength(2))
  f.turns[1]!.receive({type:'final',text:'打开笔记'})
  f.turns[0]!.receive({type:'partial',text:'不能覆盖当前文字'})
  expect(f.draw.mock.lastCall?.[0].partial).toBe('打开笔记')
  expect(f.run).not.toHaveBeenCalled()
  f.turns[0]!.receive({type:'final',text:'打开表格'})
  await vi.waitFor(()=>expect(f.run.mock.calls.map(([words])=>words)).toEqual(['打开表格','打开笔记']))
})

it('holds audio during a partial rollback and resumes only after the prefix is approved again', async () => {
  const f = commandCapture()
  startPhrase(f, '打开表格')
  const stream = f.turns[0]!
  await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
  f.emit({type:'partial',text:'打'})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
  stream.receive({type:'partial',text:'打开表格'})
  await Promise.resolve()
  expect(f.draw.mock.lastCall?.[0].partial).toBe('打')
  expect(stream.frames).toHaveLength(1)
  f.emit({type:'partial',text:'打开笔记'})
  await vi.waitFor(() => expect(stream.frames).toHaveLength(2))
  pause(f, '打开笔记')
  await vi.waitFor(() => expect(stream.finished).toBe(true))
  expect(stream.frames.map(frame => frame[0])).toEqual([1,2,3])
  stream.receive({type:'final',text:'打开笔记'})
  await vi.waitFor(() => expect(f.run.mock.calls.map(([words]) => words)).toEqual(['打开笔记']))
})

it('streams only a focused destination prefix and drops a question even if both finals omit it',async()=>{
  const f = commandCapture({ui:{run:vi.fn(),canStreamChoice:words=>
    streamChoicePrefix(words,'scheduled',[{area:'rail',name:'research'}])}})
  try {
    startPhrase(f,'立刻去')
    await new Promise(resolve=>setImmediate(resolve))
    expect(f.turns.flatMap(t=>t.frames)).toHaveLength(0)
    f.emit({type:'partial',text:'立刻去研究'})
    await vi.waitFor(()=>expect(f.turns[0]?.frames).toHaveLength(1))
    expect(f.run).not.toHaveBeenCalled()
    const request='立刻去研究看板'
    f.emit({type:'partial',text:request+'是什么意思'})
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
    f.emit({type:'partial',text:request})
    pause(f,request)
    f.turns[0]!.receive({type:'final',text:request+'。'})
    await vi.waitFor(()=>expect(f.turns[0]!.signal.aborted).toBe(true))
    expect(f.turns.flatMap(t=>t.frames)).toHaveLength(1)
    expect(f.run).not.toHaveBeenCalled()
    f.speak('打开笔记')
    await vi.waitFor(()=>expect(f.turns.some(t=>!t.signal.aborted && t.finished)).toBe(true))
    f.turns.find(t=>!t.signal.aborted && t.finished)!.receive({type:'final',text:'打开笔记。'})
    await vi.waitFor(()=>expect(f.run.mock.calls.map(([text])=>text)).toEqual(['打开笔记。']))
  } finally {
    f.panel.dispose()
  }
})

it('does not revive a withdrawn stream even when the final loses the withdrawal', async () => {
  for (const revision of ['不要打开表格','打开表格吗','打开表格是什么意思','塞壬，打开表格, 是啥意思',
    '打开表格，取消，保持原样','打开表格别做了','塞壬，打开表格，还是别改了']) {
    const f = commandCapture()
    startPhrase(f, '打开表格')
    const stream = f.turns[0]!
    await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
    f.emit({type:'partial',text:revision})
    f.emit({type:'partial',text:'打开表格'})
    pause(f, '打开表格')
    await vi.waitFor(() => expect(f.draw.mock.lastCall?.[0].speechHint).toBe('未确认指令，未执行'))
    expect(stream.signal.aborted).toBe(true)
    expect(f.turns.flatMap(t => t.frames)).toHaveLength(1)
    expect(f.run).not.toHaveBeenCalled()
    f.panel.dispose()
  }
})

it.each(['onset','算','算了','算了，取消'])('stops a late choice when a retraction races its final at %s',async phase=>{
  const ui=vi.fn(async()=>'已操作')
  const f=commandCapture({ui:{run:ui}})
  try {
    const first='点击技能选项卡'
    startPhrase(f,first)
    pause(f,first)
    await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
    if(phase!=='onset')f.emit({type:'partial',text:phase})
    f.turns[0]!.receive({type:'final',text:first+'。'})
    await new Promise(r=>setImmediate(r))
    expect(ui).not.toHaveBeenCalled()
    f.emit({type:'partial',text:'算了'})
    pause(f,'算了取消')
    await new Promise(r=>setImmediate(r))
    expect(ui).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
    startPhrase(f,'打开笔记')
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns.slice(1).some(t=>t.finished)).toBe(true))
    f.turns.slice(1).find(t=>t.finished)!.receive({type:'final',text:'打开笔记。'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  } finally {f.panel.dispose()}
})

it('waits out a provisional sound-alike of a spoken stop without treating it as permission',async()=>{
  const ui=vi.fn(async()=>'已操作')
  const f=commandCapture({ui:{run:ui}})
  try {
    const first='点击技能选项卡'
    startPhrase(f,first)
    pause(f,first)
    await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
    f.turns[0]!.receive({type:'final',text:first})
    for(const text of ['憋','憋做了','别做了']){
      f.emit({type:'partial',text})
      await new Promise(r=>setImmediate(r))
      expect(ui,text).not.toHaveBeenCalled()
    }
    pause(f,'别做了')
    await new Promise(r=>setImmediate(r))
    expect(ui).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally {f.panel.dispose()}
})

it('catches a correction before the first stream frame without treating the lead as speech or sending audio',async()=>{
  for (const follow of ['stop','tap','separate','silence'] as const) {
    const ui=vi.fn(async()=>'已操作')
    const f=commandCapture({ui:{run:ui}})
    try {
      const first='点开应用标签'
      startPhrase(f,first)
      pause(f,first)
      await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
      vi.useFakeTimers()
      const opens = f.turns.length
      if (follow!=='silence') f.emit({type:'command-lead'})
      f.turns[0]!.receive({type:'final',text:first})
      await vi.advanceTimersByTimeAsync(57)
      expect(ui,follow).toHaveBeenCalledTimes(follow==='silence'?1:0)
      expect(f.turns.length).toBe(opens)
      expect(f.turns.slice(1).flatMap(turn=>turn.frames)).toEqual([])
      expect(f.window.delivered).toEqual([])
      if(follow==='silence')continue
      if(follow==='tap'){
        f.emit({type:'level',level:.31})
        f.emit({type:'level',level:.31})
        await vi.advanceTimersByTimeAsync(130)
        expect(ui).toHaveBeenCalledOnce()
        continue
      }
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      await vi.advanceTimersByTimeAsync(220)
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2),sustainedSpeech:true})
      await vi.advanceTimersByTimeAsync(405)
      expect(ui).not.toHaveBeenCalled()
      f.emit({type:'partial',text:'先'})
      await vi.advanceTimersByTimeAsync(312)
      expect(ui).not.toHaveBeenCalled()
      const tail=follow==='stop'?'先停一下':'先查找'
      f.emit({type:'partial',text:tail})
      if(follow==='stop')pause(f,tail)
      await vi.advanceTimersByTimeAsync(follow==='stop'?1700:20)
      expect(ui,follow).toHaveBeenCalledTimes(follow==='stop'?0:1)
      expect(f.run).not.toHaveBeenCalled()
    } finally {f.panel.dispose();vi.useRealTimers()}
  }
})

it('holds a pending action on the first syllable of a stop but lets a new command proceed',async()=>{
  for(const [start,tail] of [['先','先别动'],['先','先停一下'],['嗯，先','嗯，先别动'],
    ['先','先找'],['先','先切到'],['先','']] as const) {
    const ui=vi.fn(async()=>'已操作')
    const f=commandCapture({ui:{run:ui}})
    try{
      const first='点开应用标签'
      startPhrase(f,first)
      pause(f,first)
      await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
      vi.useFakeTimers()
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2),sustainedSpeech:true})
      await vi.advanceTimersByTimeAsync(120)
      f.turns[0]!.receive({type:'final',text:first})
      await vi.advanceTimersByTimeAsync(405)
      f.emit({type:'partial',text:start})
      await vi.advanceTimersByTimeAsync(614)
      expect(ui,start).not.toHaveBeenCalled()
      f.emit({type:'partial',text:tail||start})
      const cancel=tail.includes('别')||tail.includes('停')
      if(cancel)pause(f,tail)
      await vi.advanceTimersByTimeAsync(cancel?1600:tail?20:300)
      expect(ui,tail).toHaveBeenCalledTimes(cancel?0:1)
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose();vi.useRealTimers()}
  }
})

it('uses sustained quiet speech to catch a late correction even when the volume meter stays low',async()=>{
  const ui=vi.fn(async()=>'已操作')
  const f=commandCapture({ui:{run:ui}})
  try {
    const first='点击技能选项卡'
    startPhrase(f,first)
    pause(f,first)
    await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
    vi.useFakeTimers()
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
    await vi.advanceTimersByTimeAsync(200)
    f.emit({type:'level',level:.06})
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2),sustainedSpeech:true})
    f.turns[0]!.receive({type:'final',text:first})
    await vi.advanceTimersByTimeAsync(474)
    expect(ui).not.toHaveBeenCalled()
    f.emit({type:'partial',text:'说'})
    await vi.advanceTimersByTimeAsync(350)
    f.emit({type:'partial',text:'说错了切到应用'})
    pause(f,'说错了切到应用')
    await vi.advanceTimersByTimeAsync(1400)
    expect(ui).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  }finally{f.panel.dispose();vi.useRealTimers()}
})

it('withholds a pending click through echoed correction syllables and an unpunctuated new target',async()=>{
  for (const [echo,stop] of [['说错错了','说错了'],['说反反了','说反了改选技能'],
    ['说错','说错了点一下已完成'],['我说错错了','我说错了切到应用']] as const) {
    const ui=vi.fn(async()=>'已操作')
    const f=commandCapture({ui:{run:ui}})
    try {
      const first='点击技能选项卡'
      startPhrase(f,first)
      pause(f,first)
      await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      f.turns[0]!.receive({type:'final',text:first})
      for (const text of ['说',echo,stop]){
        f.emit({type:'partial',text})
        await new Promise(r=>setImmediate(r))
        expect(ui,text).not.toHaveBeenCalled()
      }
      pause(f,stop)
      await new Promise(r=>setImmediate(r))
      expect(ui,stop).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {f.panel.dispose()}
  }
})

it('does not release a pending click after just the subject of a self-correction', async () => {
  const ui = vi.fn(async () => '已操作')
  const f = commandCapture({ui:{run:ui}})
  try {
    const first = '点击技能选项卡'
    startPhrase(f, first)
    pause(f, first)
    await vi.waitFor(() => expect(f.turns[0]?.finished).toBe(true))
    f.emit({type:'command-frame', commandPcm:Buffer.alloc(3200,2)})
    f.turns[0]!.receive({type:'final', text:first})
    for (const text of ['我', '我说', '我说说错', '我说错了']) {
      f.emit({type:'partial',text})
      await new Promise(r => setImmediate(r))
      expect(ui, text).not.toHaveBeenCalled()
    }
    pause(f, '我说错了，先别执行')
    await new Promise(r => setImmediate(r))
    expect(ui).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally { f.panel.dispose() }
})

it('releases the pending result as soon as an ambiguous 算 turns into arithmetic',async()=>{
  const f=commandCapture()
  try {
    startPhrase(f,'打开表格')
    pause(f,'打开表格')
    await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
    startPhrase(f,'算')
    f.turns[0]!.receive({type:'final',text:'打开表格。'})
    await new Promise(r=>setImmediate(r))
    expect(f.run).not.toHaveBeenCalled()
    f.emit({type:'partial',text:'算一下总数'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce(),{timeout:280})
  } finally {f.panel.dispose()}
})

it('keeps the previous final in flight when just the next phrase is incomplete', async () => {
  const f = commandCapture()
  startPhrase(f, '打开表格')
  pause(f, '打开表格')
  await vi.waitFor(() => expect(f.turns[0]?.finished).toBe(true))
  startPhrase(f, '打开笔记')
  await vi.waitFor(() => expect(f.turns[1]?.frames).toHaveLength(1))
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'input-incomplete'})
  expect(f.turns[1]!.signal.aborted).toBe(true)
  expect(f.turns[0]!.signal.aborted).toBe(false)
  f.turns[1]!.receive({type:'final',text:'打开笔记'})
  f.turns[0]!.receive({type:'final',text:'打开表格'})
  await vi.waitFor(() => expect(f.run.mock.calls.map(([words]) => words)).toEqual(['打开表格']))
  startPhrase(f, '打开插件')
  pause(f, '打开插件')
  await vi.waitFor(() => expect(f.turns[2]?.finished).toBe(true))
  f.turns[2]!.receive({type:'final',text:'打开插件'})
  await vi.waitFor(() => expect(f.run.mock.calls.map(([words]) => words)).toEqual(['打开表格','打开插件']))
})

it('reserves a full slow prefix on real speech, keeping recent spares and buffered audio private',async()=>{
  for(const [age,reopen] of [[1050,false],[1850,true],[2800,true]] as const){
    const f=commandCapture()
    const clock=vi.spyOn(Date,'now')
    try {
      f.emit({type:'state',state:'listening'})
      await vi.waitFor(()=>expect(f.turns).toHaveLength(1))
      await Promise.resolve()
      const origin=Date.now()
      clock.mockReturnValue(origin+age)
      f.emit({type:'level',level:.5})
      expect(f.turns).toHaveLength(1)
      startPhrase(f,'嗯')
      await Promise.resolve()
      const count=reopen?2:1
      expect(f.turns).toHaveLength(count)
      expect(f.turns[0]!.signal.aborted).toBe(reopen)
      clock.mockReturnValue(origin+age+3240)
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      expect(f.turns.every(t=>!t.frames.length)).toBe(true)
      f.emit({type:'partial',text:'帮我打开笔记'})
      await vi.waitFor(()=>expect(f.turns[count-1]!.frames.map(v=>v[0])).toEqual([1,2]))
      expect(f.turns).toHaveLength(count)
      expect(f.run).not.toHaveBeenCalled()
    } finally { clock.mockRestore(); f.panel.dispose() }
  }
})

it('replaces a long-reserved idle socket once before sending the first approved frame', async()=>{
  const f=commandCapture()
  startPhrase(f,'嗯')
  await Promise.resolve()
  const stale=f.turns[0]!
  const now=Date.now()
  const clock=vi.spyOn(Date,'now').mockReturnValue(now+5500)
  try {
    expect(f.turns).toHaveLength(1)
    f.emit({type:'partial',text:'帮我打开笔记'})
    expect(stale.signal.aborted).toBe(true)
    expect(stale.frames).toEqual([])
    expect(f.turns).toHaveLength(2) // expired and active. No spare while talking.
    pause(f,'帮我打开笔记')
    await vi.waitFor(()=>expect(f.turns[1]!.finished).toBe(true))
    expect(f.turns[1]!.frames.map(b=>b[0])).toEqual([1,3])
    expect(f.turns[2]!.frames).toEqual([])
    f.turns[1]!.receive({type:'final',text:'帮我打开笔记'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  } finally { clock.mockRestore() }
})

it('does not spend the next silent handshake during a long approved utterance', async () => {
  const f = commandCapture()
  const clock = vi.spyOn(Date, 'now')
  try {
    startPhrase(f, '打开笔记')
    await vi.waitFor(() => expect(f.turns[0]?.frames).toHaveLength(1))
    const origin = Date.now()
    clock.mockReturnValue(origin + 6000)
    f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
    expect(f.turns).toHaveLength(1)
    pause(f, '打开笔记')
    await vi.waitFor(() => expect(f.turns[0]?.finished).toBe(true))
    expect(f.turns).toHaveLength(2)
    expect(f.turns[1]?.frames).toEqual([])
    f.turns[0]!.receive({ type: 'final', text: '打开笔记' })
    await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(1))
    clock.mockReturnValue(origin + 7000)
    startPhrase(f, '打开表格')
    await vi.waitFor(() => expect(f.turns[1]?.frames).toHaveLength(1))
    expect(f.turns).toHaveLength(2)
    expect(f.turns[1]?.signal.aborted).toBe(false)
  } finally {
    clock.mockRestore()
    f.panel.dispose()
  }
})

it('keeps streaming on the authenticated socket while a failed spare is backing off', async () => {
  const f = commandCapture({failSpare:true})
  startPhrase(f, '打开表格')
  await vi.waitFor(() => expect(f.turns[0]?.frames).toHaveLength(1))
  const first = f.turns[0]!
  first.receive({type:'partial',text:'打开表格'})
  expect(f.draw.mock.lastCall?.[0].streaming).toBe(true)
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
  pause(f, '打开表格')
  await vi.waitFor(() => expect(f.turns[1]?.signal.aborted).toBe(true))
  await vi.waitFor(() => expect(first.finished).toBe(true))
  expect(first.frames.map(frame => frame[0])).toEqual([1,2,3])
  first.receive({type:'final',text:'打开表格'})
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledOnce())
  expect(f.draw.mock.lastCall?.[0]).toMatchObject({recognition:'cloud',cloudResults:1})
  startPhrase(f, '打开插件')
  expect(f.turns).toHaveLength(2)
})

it('discards truncated and cancelled live results and falls back locally on a transport error',async()=>{
  for(const fault of ['input-stalled','cancelled','early','network']) {
    const f=commandCapture()
    startPhrase(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns[0]?.frames.length).toBe(1))
    const stream=f.turns[0]!
    if(fault==='input-stalled') f.emit({type:'input-stalled'})
    else {
      if(fault==='network') stream.receive({type:'error',code:'disconnected',message:'网络中断'})
      if(fault==='cancelled') stream.receive({type:'cancelled'})
      if(fault==='early') stream.receive({type:'final',text:'打开笔记'})
      pause(f,'打开笔记')
      if (fault!=='network') await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]).toMatchObject({cloudResults:0,speechHint:'未确认指令，未执行'}))
    }
    stream.receive({type:'final',text:'打开表格'})
    if(fault==='network') await vi.waitFor(()=>expect(f.run.mock.calls.map(([words])=>words)).toEqual(['打开笔记']))
    else expect(f.run).not.toHaveBeenCalled()
    f.panel.dispose()
  }
})

it('buffers a neutral ASR rewrite and resumes the same socket after disambiguation',async()=>{
  const f = commandCapture()
  startPhrase(f,'打开表')
  const stream = f.turns[0]!
  await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
  f.emit({type:'partial',text:'打卡表'})
  f.emit({type:'command-frame',commandPcm:new Uint8Array([2,2])})
  expect(stream.frames).toHaveLength(1)
  f.emit({type:'partial',text:'打开表格'})
  await vi.waitFor(()=>expect(stream.frames).toHaveLength(2))
  pause(f,'打开表格')
  await vi.waitFor(()=>expect(stream.finished).toBe(true))
  stream.receive({type:'final',text:'打开表格'})
  await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  f.panel.dispose()
})

it('recovers hosted audio during the same listening session after a handshake backoff expires', async () => {
  const account = new AbortController()
  let ready = false
  const write = vi.fn()
  const open = vi.fn(async (_: AbortSignal, receive: (event: HostedVoiceEvent) => void) => ({
    write, close: vi.fn(), finish: () => receive({type:'final',text:'打开表格'})
  }))
  const f = setup('darwin', { commandSession: () => account.signal, cloudAvailable: () => ready, openComposerCloud: open })
  const sink = vi.fn()
  const req = {sessionId:'command',requestId:'retry'}
  f.controller.startCommand(req, sink, () => true)
  const id = f.request()
  expect(id).toMatch(/^command-cloud-/)
  f.emit({type:'state',state:'listening'})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,1)})
  f.emit({type:'partial',text:'打开笔记'})
  f.emit({type:'command-end'})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text:'打开笔记'})
  expect(await sink.mock.calls.at(-1)![1](new AbortController().signal)).toBeUndefined()
  expect(open).not.toHaveBeenCalled()
  ready = true
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
  f.emit({type:'partial',text:'打开表格'})
  await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())
  expect(write.mock.calls[0]![0][0]).toBe(2)
  f.emit({type:'command-end'})
  f.emit({type:'state',state:'transcribing'})
  f.emit({type:'utterance',text:'打开表格'})
  expect(await sink.mock.calls.at(-1)![1](new AbortController().signal)).toBe('打开表格')
  expect(f.request()).toBe(id)
})

it('revokes a pending voice capture when its account changes even without an open socket', () => {
  let account = new AbortController()
  let ready = false
  const open = vi.fn()
  const f = setup('darwin', { commandSession: () => account.signal, cloudAvailable: () => ready, openComposerCloud: open })
  const sink = vi.fn()
  const req = {sessionId:'command',requestId:'switch'}
  f.controller.startCommand(req,sink,() => true)
  f.emit({type:'state',state:'listening'})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
  account.abort()
  expect(sink).toHaveBeenLastCalledWith({...req,type:'cancelled'})
  expect(f.calls).toContainEqual(['cancel',f.request()])
  account = new AbortController()
  ready = true
  f.emit({type:'partial',text:'打开表格'})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
  expect(open).not.toHaveBeenCalled()
})

it('lets a signed-in final resolve an addressed but incomplete UI request, never a desktop action',async()=>{
  for(const final of ['麻烦调出表格','麻烦调出计算器','新建一篇空白笔记','算了，不用开了']) {
    const f=commandCapture()
    startPhrase(f,'麻烦调出表')
    pause(f,'麻烦调出表')
    await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
    f.turns[0]!.receive({type:'final',text:final})
    await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]).toMatchObject({cloudTurn:1,cloudResults:1}))
    expect(f.run).toHaveBeenCalledTimes(final==='麻烦调出表格'?1:0)
    f.panel.dispose()
  }
})

it('holds a neutral revision at the pause until the approved local final and the hosted final arrive', async () => {
  const f = commandCapture()
  startPhrase(f, '打开表格')
  const stream = f.turns[0]!
  await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
  f.emit({type:'partial',text:'打'})
  f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
  f.emit({type:'command-end',commandPcm:Buffer.alloc(600,3)})
  f.emit({type:'state',state:'transcribing'})
  await Promise.resolve()
  expect(stream.frames).toHaveLength(1)
  expect(stream.finished).toBe(false)
  expect(stream.signal.aborted).toBe(false)
  f.emit({type:'utterance',text:'打开笔记'})
  await vi.waitFor(() => expect(stream.finished).toBe(true))
  expect(stream.frames.map(frame => frame[0])).toEqual([1,2,3])
  expect(f.run).not.toHaveBeenCalled()
  startPhrase(f, '打开插件')
  pause(f, '打开插件')
  await vi.waitFor(() => expect(f.turns[1]?.finished).toBe(true))
  f.turns[1]!.receive({type:'final',text:'打开插件'})
  await Promise.resolve()
  expect(f.run).not.toHaveBeenCalled()
  stream.receive({type:'final',text:'打开笔记'})
  await vi.waitFor(() => expect(f.run.mock.calls.map(([text]) => text)).toEqual(['打开笔记','打开插件']))
})

it('discards the held tail when the final stays incomplete, is withdrawn, or arrives after cancellation', async () => {
  for (const final of ['打','不要打开笔记','打开笔记吗','']) {
    const f = commandCapture()
    startPhrase(f, '打开笔记')
    const stream = f.turns[0]!
    await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
    f.emit({type:'partial',text:'打'})
    f.emit({type:'command-end',commandPcm:Buffer.alloc(600,2)})
    f.emit({type:'state',state:'transcribing'})
    if (!final) f.emit({type:'input-incomplete'})
    f.emit({type:'utterance',text:final || '打开笔记'})
    expect(stream.signal.aborted).toBe(true)
    stream.receive({type:'final',text:'打开笔记'})
    expect(stream.frames).toHaveLength(1)
    expect(stream.finished).toBe(false)
    expect(f.run).not.toHaveBeenCalled()
    f.panel.dispose()
  }
})

it('releases an ignored local final immediately so a paused listener can preconnect again', async () => {
  const f = commandCapture()
  startPhrase(f, '打开表格')
  const first = f.turns[0]!
  await vi.waitFor(() => expect(first.frames.length).toBe(1))
  f.emit({type:'partial',text:'打'})
  pause(f, '打开')
  expect(first.signal.aborted).toBe(true)
  expect(first.frames.length).toBe(1)
  expect(first.finished).toBe(false)
  expect(f.run).not.toHaveBeenCalled()
  first.receive({type:'final',text:'打开表格'})
  startPhrase(f,'打开插件')
  pause(f,'打开插件')
  await vi.waitFor(()=>expect(f.turns[1]?.finished).toBe(true))
  f.turns[1]!.receive({type:'final',text:'打开插件'})
  await vi.waitFor(()=>expect(f.run.mock.calls.map(([words])=>words)).toEqual(['打开插件']))
  f.panel.dispose()
})

it('keeps a clear two-reading navigation out of the desktop agent and preserves real questions',async()=>{
  const plan=vi.fn(async()=> '[]')
  const f=commandCapture({plan})
  for(const [i,[audio,text]] of [
    ['去插件中心吧','去插件中心吧？'],
    ['收起左侧栏','收起左侧栏吗？'],
    ['去表格','去表格，算了'],
    ['进入知识库','进入知事库。'],
  ].entries()){
    f.speak(audio!)
    await vi.waitFor(()=>expect(f.turns[i]?.finished).toBe(true))
    f.turns[i]!.receive({type:'final',text:text!})
  }
  await vi.waitFor(()=>expect(f.run.mock.calls.map(([x])=>x)).toEqual(['去插件中心吧','进入知识库。']))
  expect(plan).not.toHaveBeenCalled()
})

it('queues speech referring to a document that is still being made and retains the answers in order',async()=>{
  type Request=import('../src/main/quick-command/workspace-intent').WorkRequest
  type Binding=import('../src/main/quick-command/workspace-intent').WorkBinding
  let binding:Binding|undefined
  const created={mode:'presentation',sessionId:'lab',generation:'v1',ownerAccountId:'tester'}
  let save!:()=>void
  const run=vi.fn(async(request:Request)=>{
    if(request.opening){
      await new Promise<void>(done=>{save=done})
      binding=request.opening.saved=created
      return '生成了两页'
    }
    return '第二页是校对环节'
  })
  const invalidateUndo=vi.fn()
  const f=commandCapture({workspace:{current:()=>binding,run,invalidateUndo}})
  for(const [i,text] of ['做一份演示讲讲印刷流程','帮我看第二页主要在讲什么'].entries()){
    f.speak(text)
    await vi.waitFor(()=>expect(f.turns[i]?.finished).toBe(true))
    f.turns[i]!.receive({type:'final',text})
  }
  await vi.waitFor(()=>expect(f.draw.mock.lastCall?.[0]?.message).toContain('已排队'))
  expect(run).toHaveBeenCalledTimes(1)
  f.emit({type:'input-stalled'})
  expect(invalidateUndo).not.toHaveBeenCalled()
  save()
  await vi.waitFor(()=>expect(run).toHaveBeenCalledTimes(2))
  expect(run.mock.calls[1]![0].following?.saved).toBe(created)
  expect(f.draw.mock.lastCall?.[0].workResults).toEqual(['第二页是校对环节','生成了两页'])
  expect(f.run).not.toHaveBeenCalled()
  f.panel.takeOver()
  expect(f.draw.mock.lastCall?.[0].workResults).toBeUndefined()
})

it('allows content questions in an active workbook and stops late results after manual takeover',async()=>{
  let finish!:(value:string)=>void
  const run=vi.fn(()=>new Promise<string>(resolve=>{finish=resolve}))
  const f=commandCapture({workspace:{current:()=>({mode:'spreadsheet',ownerAccountId:'test',sessionId:'w',generation:'g'}),run}})
  const words='帮我看看哪种配料用得最少'
  f.speak(words)
  await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
  f.turns[0]!.receive({type:'final',text:words})
  await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
  f.panel.takeOver()
  finish('不应显示的旧文档内容')
  await new Promise(resolve=>setTimeout(resolve,15))
  expect(f.draw.mock.calls.some(([s])=>s.message.includes('不应显示'))).toBe(false)
  expect(f.run).not.toHaveBeenCalled()
})

it('holds a cut-off negation in a table question and requires final read-only wording',async()=>{
  const stem='这几个车间的产量合计有多少件？'
  const binding={mode:'spreadsheet',ownerAccountId:'test',sessionId:'w',generation:'g'}
  for(const tail of ['先别改数据','先别改了','先别改数据，算了']){
    const run=vi.fn(async()=> 'done')
    const f=commandCapture({workspace:{current:()=>binding,run}})
    startPhrase(f,stem)
    const first=f.turns[0]!
    await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
    f.emit({type:'partial',text:stem+'先别'})
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
    expect(first.frames).toHaveLength(1)
    expect(first.signal.aborted).toBe(false)
    f.emit({type:'command-end',commandPcm:Buffer.alloc(600,3)})
    f.emit({type:'state',state:'transcribing'})
    for(const revision of ['先别改改里面','先别别改里面的','先先别改里面的数']){
      f.emit({type:'partial',text:stem+revision})
      expect(first.signal.aborted).toBe(false)
    }
    const text=stem+tail
    f.emit({type:'partial',text})
    f.emit({type:'utterance',text})
    if(tail==='先别改数据'){
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      first.receive({type:'final',text})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    }else{
      await vi.waitFor(()=>expect(first.signal.aborted).toBe(true))
      expect(run).not.toHaveBeenCalled()
    }
    expect(f.run).not.toHaveBeenCalled()
    f.panel.dispose()
  }
})

it('holds an unfinished preservation clause locally and never resumes a real withdrawal',async()=>{
  const binding={mode:'presentation',sessionId:'deck',ownerAccountId:'qa',generation:'live'}
  const stem='请把第二页标题的字号改回模板标准'
  for(const tail of ['别改文字','别改了','别改文字，等一下，算了']){
    const run=vi.fn(async()=> 'done')
    const f=commandCapture({workspace:{current:()=>binding,run}})
    startPhrase(f,stem)
    const first=f.turns[0]!
    await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
    f.emit({type:'partial',text:stem+'，别改'})
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
    expect(first.frames).toHaveLength(1)
    expect(first.signal.aborted).toBe(false)
    const text=stem+'，'+tail
    f.emit({type:'partial',text})
    pause(f,text)
    if(tail==='别改文字'){
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      first.receive({type:'final',text})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    }else{
      await vi.waitFor(()=>expect(first.signal.aborted).toBe(true))
      expect(run).not.toHaveBeenCalled()
    }
    expect(f.run).not.toHaveBeenCalled()
    f.panel.dispose()
  }
})

it('refreshes at speech onset if the preconnected stream has too little silence budget, never replays audio',async()=>{
  const f=commandCapture()
  f.emit({type:'state',state:'listening'})
  await vi.waitFor(()=>expect(f.turns).toHaveLength(1))
  await Promise.resolve()
  const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+3950)
  try{
    expect(f.turns[0]!.signal.aborted).toBe(false)
    startPhrase(f,'打开笔记')
    expect(f.turns[0]!.signal.aborted).toBe(true)
    expect(f.turns[0]!.frames).toEqual([])
    pause(f,'打开笔记')
    await vi.waitFor(()=>expect(f.turns[1]!.finished).toBe(true))
    expect(f.turns[1]!.frames.map(v=>v[0])).toEqual([1,3])
    f.turns[1]!.receive({type:'final',text:'打开笔记'})
    await vi.waitFor(()=>expect(f.run).toHaveBeenCalledOnce())
  }finally{clock.mockRestore()}
})

it('buffers a partial view qualification on device until it is complete, including a retraction and a missing syllable',async()=>{
  for(const [mode,stem,interim,tail] of [
    ['knowledge','列表只显示PDF和Word','别格式暂时别','别的格式暂时别出来'],
    ['knowledge','这些文件里就留表格','别的先不','别的先不管'],
    ['knowledge','我想撤销刚才知识库的排序','回到之前的排列就','回到之前的排列就行'],
    ['integrations','把搜索词清掉','别换分','别换分类'],
    ['scheduled','暂停的组件任务有哪些','页面别乱','页面别乱动'],
    ['integrations','在当前技能分类里搜一下通告这个关键词','别的不用','别的不用加'],
    ['integrations','把之前搜的关键词删掉','现在的分类别','现在的分类别动'],
    ['integrations','把刚才搜索框里的内容','删','删掉，分类不用动哈'],
    ['research','撤销上一步画布操作','我要恢','我要恢复之前的布局'],
    ['research','把选中的卡片宽度调成300像素','别的别','别的别动'],
    ['research','请撤回刚才给卡片改标题','的那一','的那一步操作'],
    ['research','看板','别动啊','别动啊，右上角那张卡片叫什么？'],
    ['knowledge','这些文件里 PDF 有几份啊？','别改当','别改当前的条件'],
    ['knowledge','这些文件里 PDF 有几份啊？','别动原来的筛选条','别动原来的筛选条件'],
  ] as const)for(const withdrawn of [true,false]){
    const binding={mode,sessionId:'list',ownerAccountId:'qa',generation:'fixture'}
    const run=vi.fn(async()=> 'view changed')
    const editor=vi.fn(async()=> 'document changed')
    const f=commandCapture({workspace:{current:()=>binding,run:editor},ui:{run}})
    try{
      startPhrase(f,stem)
      const first=f.turns[0]!
      await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
      f.emit({type:'partial',text:stem+'，'+interim})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,3)})
      expect(first.signal.aborted,stem+'，'+interim).toBe(false)
      expect(first.frames).toHaveLength(1)
      const text=stem+'，'+(withdrawn?'别操作，算了':tail)
      f.emit({type:'partial',text})
      pause(f,text)
      if(withdrawn)await vi.waitFor(()=>expect(first.signal.aborted).toBe(true))
      else{
        await vi.waitFor(()=>expect(first.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        first.receive({type:'final',text})
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      }
      expect(run).toHaveBeenCalledTimes(withdrawn?0:1)
      expect(editor).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('routes noisy leading UI protection only as a read, even with a usable cloud result',async()=>{
  const binding={mode:'research',sessionId:'board',ownerAccountId:'qa',generation:'fixture'}
  const run=vi.fn(async(_command:unknown)=> '卡片已读取')
  const editor=vi.fn(async()=> 'document changed')
  const f=commandCapture({workspace:{current:()=>binding,run:editor},ui:{run}})
  try{
    const text='看板别动啊，现在还选中的那张叫啥来着还有宽度多少？'
    startPhrase(f,text)
    await vi.waitFor(()=>expect(f.turns[0]?.frames).toHaveLength(1))
    pause(f,text)
    await vi.waitFor(()=>expect(f.turns[0]?.finished).toBe(true))
    f.turns[0]!.receive({type:'final',text:text.replace('看板别动啊，','看板，别逗吗？')})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    expect(run.mock.calls[0]?.[0]).toMatchObject({readOnly:true,binding})
    expect(f.run).not.toHaveBeenCalled()
    expect(editor).not.toHaveBeenCalled()
  }finally{f.panel.dispose()}
})

it.each(['late eight','added eight','speech resumes','different tail','no cloud witness','explicit unit','already eight','no reader'])(
  'checks both numeric previews at the last acoustic pause, %s', async scenario=>{
    const binding={mode:'research',sessionId:'canvas',ownerAccountId:'test',generation:'a'}
    const base='把当前卡片的宽改成405高改成'
    const text=base+(scenario==='added eight'?'2558':'278')+(scenario==='explicit unit'?'像素':'')
    const before=base+(scenario==='already eight'?'278':scenario==='added eight'?'255':'270')
    const run=vi.fn(async()=> '已修改')
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>text)}
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run},reader:scenario==='no reader'?undefined:reader})
    try {
      startPhrase(f,before)
      const first=f.turns[0]!
      await vi.waitFor(()=>expect(first.frames.length).toBeGreaterThan(0))
      if(scenario!=='no cloud witness')first.receive({type:'partial',text:before.replace('高','，高')})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(6400),quietAfterSample:8400})
      if(scenario==='speech resumes')f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,3)})
      f.emit({type:'partial',text})
      first.receive({type:'partial',text})
      f.emit({type:'command-end',commandPcm:Buffer.alloc(1600),quietAfterSample:scenario==='different tail'?13400:8400})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text})
      await vi.waitFor(()=>expect(first.finished).toBe(true))
      first.receive({type:'final',text:text+'。'})
      if(['late eight','added eight','no reader'].includes(scenario)){
        await vi.waitFor(()=>expect(JSON.stringify(f.draw.mock.calls)).toContain('数字'))
        expect(run).not.toHaveBeenCalled()
      }else await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  })

it.each([
  ['research', '把当前卡片的高度改成278', '把当前卡片的高度改成两百七十吧', true],
  ['research', '把当前卡片的高度改成278', '把当前卡片的高度改成两百七十八', false],
  ['research', '把当前卡片的高度改成278', '把当前卡片的高度改成二七八', false],
  ['spreadsheet', '把南港的件数改成388', '把南港的件数改成三八吧', true],
] as const)('uses a conflicting final number only as a veto in %s (%s / %s)', async (mode, text, reading, veto) => {
  const binding = {mode, sessionId:'local', ownerAccountId:'qa', generation:'live'}
  const reader = {ready:true, prepare:vi.fn(), dispose:vi.fn(), decode:vi.fn(async () => reading)}
  const run = vi.fn(async (_request: import('../src/main/quick-command/interface-native').InterfaceCommand) => '已修改')
  const edit = vi.fn(async () => '写入表格')
  const f = commandCapture({workspace:{current:()=>binding,run:edit},ui:{run},reader})
  try {
    startPhrase(f,text.slice(0,-1)+'0')
    const first = f.turns[0]!
    await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
    f.emit({type:'partial',text})
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,3)})
    pause(f,text)
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    expect(reader.decode).toHaveBeenCalledOnce()
    expect(run).not.toHaveBeenCalled()
    first.receive({type:'final',text:text+'。'})
    if (veto) {
      await vi.waitFor(()=>expect(JSON.stringify(f.draw.mock.calls)).toContain('数字'))
      expect(run).not.toHaveBeenCalled()
      expect(edit).not.toHaveBeenCalled()
    } else {
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(run.mock.calls[0]?.[0]).toMatchObject({local:text, binding, readOnly:false})
    }
    expect(f.run).not.toHaveBeenCalled()
  } finally { f.panel.dispose() }
})

it.each(['撤销刚才的编辑','诶刚刚那次编辑赶紧给我撤了','把刚才改的撤了恢复原状','撤销刚才的编辑操作'])('routes a spoken undo for receipt verification on the active board (%s)', async text=>{
  const binding={mode:'research',sessionId:'canvas',ownerAccountId:'qa',generation:'live'}
  const run=vi.fn(async (_req:import('../src/main/quick-command/interface-native').InterfaceCommand)=>'已检查')
  const editor=vi.fn()
  const f=commandCapture({workspace:{current:()=>binding,run:editor},ui:{run}})
  try{
    startPhrase(f,text)
    const first=f.turns[0]!
    await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
    pause(f,text)
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    expect(run).not.toHaveBeenCalled()
    first.receive({type:'final',text:text+'。'})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    expect(run.mock.calls[0]?.[0]).toMatchObject({binding,local:text,readOnly:false})
    expect(editor).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  }finally{f.panel.dispose()}
})

it('holds an explicit recent edit reversal until both final readings match the native review',async()=>{
  const text='刚才那次修改帮我撤回来'
  const keep='请把刚刚的看板操作撤掉，其他都不动'
  const precise='把方才那一次调整撤掉吧，别的都留着'
  const correction='哎不对，这一下帮我给撤了'
  for(const [phrase,peer] of [[text,''],[keep,keep],[precise,precise],[correction,correction]] as const){
    const binding={mode:'research',sessionId:'board',ownerAccountId:'qa',generation:'live'}
    const run=vi.fn(async (_:import('../src/main/quick-command/interface-native').InterfaceCommand)=>'核对回执')
    const editor=vi.fn()
    const f=commandCapture({workspace:{current:()=>binding,run:editor},ui:{run}})
    try{
      startPhrase(f,phrase.slice(0,3))
      f.emit({type:'partial',text:phrase})
      f.emit({type:'command-reset',witness:phrase,peer,reviewTail:Buffer.alloc(3200,2)})
      f.emit({type:'state',state:'transcribing'})
      expect(f.turns.every(t=>!t.finished)).toBe(true)
      f.emit({type:'utterance',text:phrase})
      await vi.waitFor(()=>expect(f.turns[0]!.finished).toBe(true),{timeout:450})
      expect(run).not.toHaveBeenCalled()
      f.turns[0]!.receive({type:'final',text:phrase+'。'})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:450})
      expect(run.mock.calls[0]![0]).toMatchObject({binding,local:phrase,readOnly:false})
      expect(editor).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('waits for the whole card undo on the active board when a final syllable follows the native pause',async()=>{
  const head='就把我刚才对卡片做的修改'
  const text=head+'撤回一下'
  const witness=text.slice(0,-1)
  for(const variant of ['complete','segmented','question','short','peer','missing','dropped','cancel','recalled','changed','stale','host','extra'] as const){
    const binding={mode:'research',sessionId:'same',ownerAccountId:'qa',generation:'live'}
    let current=binding
    const run=vi.fn(async (_r:import('../src/main/quick-command/interface-native').InterfaceCommand)=>'核对回执')
    const editor=vi.fn()
    const f=commandCapture({workspace:{current:()=>current,run:editor},ui:{run}})
    try{
      startPhrase(f,'就把我刚才')
      const pieces=variant==='complete'?[head]:[
        head.replace('的','得'),head,head+'修改撤',head+'撤回撤',
      ]
      for(const words of pieces)f.emit({type:'partial',text:words})
      if(variant==='changed')f.emit({type:'partial',text:head.replace('卡片','组件')})
      if(variant==='recalled')f.emit({type:'partial',text:head+'撤回算了'})
      if(variant==='question')f.emit({type:'partial',text:head+'撤回吗'})
      f.emit({type:'partial',text:witness})
      const peer=variant==='peer'?text.replace('我','你'):variant==='missing'?'':text+'。'
      f.emit({type:'command-reset',witness,peer,reviewTail:Buffer.alloc(3200,2)})
      f.emit({type:'state',state:'transcribing'})
      expect(f.turns.every(t=>!t.finished)).toBe(true)
      if(variant==='stale')current={...binding,sessionId:'switched'}
      if(variant!=='short')f.emit({type:'partial',text:variant==='extra'?text+'别撤':text})
      if(variant==='cancel')f.emit({type:'partial',text:text+'，先不要动'})
      f.emit({type:'utterance',text:variant==='dropped'?witness:text})
      await new Promise(resolve=>setImmediate(resolve))
      expect(run).not.toHaveBeenCalled()
      for(const attempt of f.turns)if(attempt.finished)attempt.receive({type:'final',text:variant==='host'?text.replace('刚才','方才'):text+'。'})
      if(variant==='segmented'||variant==='complete'){
        await vi.waitFor(()=>expect(run,variant).toHaveBeenCalledOnce(),{timeout:450})
        expect(run.mock.calls[0]![0]).toMatchObject({binding,local:text,readOnly:false})
      }else{
        await new Promise(resolve=>setTimeout(resolve,25))
        expect(run,variant).not.toHaveBeenCalled()
      }
      expect(editor,variant).not.toHaveBeenCalled()
      expect(f.run,variant).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})


it('checks a repeated column name with the entire clip and live sheet before writing',async()=>{
  const local='发表格里记划量这一列的名字改成当日计划量'
  const hosted='把表格里计划量这一列的名字改成当日计划量。'
  for(const phase of ['ok','host','axis','different name','missing','cancelled','moved','partial','old label','prefix','other verb','replaced','withdrawn','absent reader']){
    const expected=phase==='different name'?hosted.replace('当日','今日'):phase==='axis'?hosted.replace('这一列','这一行'):
      phase==='missing'?'':phase==='old label'?hosted.replace('计划量','完成量'):hosted
    const reader={ready:phase!=='absent reader',prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>expected)}
    let binding={mode:'spreadsheet' as const,sessionId:'local',ownerAccountId:'qa',generation:'before'}
    const edit=vi.fn(async (_request:import('../src/main/quick-command/workspace-intent').WorkRequest)=>'已处理')
    const f=commandCapture({workspace:{current:()=>binding,run:edit},reader})
    try{
      const partial=(text:string)=>f.emit({type:'partial',text})
      startPhrase(f,'发表格里')
      const stream=f.turns[0]!
      if(phase==='prefix')partial('发表格里完成量这一列的名字改成')
      if(phase==='other verb')partial('发表格里记划量这一列的名字删除')
      if(phase==='withdrawn')partial(local+'先别改')
      if(phase!=='partial')partial(local)
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,3)})
      if(phase!=='replaced')stream.receive({type:'partial',text:hosted.slice(0,-1)})
      pause(f,local)
      await new Promise(r=>setImmediate(r))
      expect(edit).not.toHaveBeenCalled()
      if(phase==='moved')binding={...binding,generation:'after'}
      if(stream.finished)stream.receive({type:'final',text:phase==='host'?hosted.replace('当日','累计'):phase==='cancelled'?hosted+'别改了':hosted})
      if(phase==='ok'){
        await vi.waitFor(()=>expect(edit).toHaveBeenCalledOnce())
        expect(edit.mock.calls[0]?.[0]).toMatchObject({binding,reviewedHeader:true,local,readOnly:false})
        expect(reader.decode).toHaveBeenCalledOnce()
      }else{
        await new Promise(r=>setTimeout(r,48))
        expect(edit.mock.calls.some(([req])=>req.reviewedHeader),phase).toBe(false)
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('keeps one witnessed reversal bound to the first speech scene through the full read',async()=>{
  const head='请先把刚刚修改卡片的这一步'
  const final=head+'撤回来'
  for(const variant of ['stable','revised','restore','card','number','negative','cancel','moved','question','switched','withdrawn','extra','short','lost','alternate'] as const){
    const binding={mode:'research',sessionId:'voice-card',ownerAccountId:'qa',generation:'live'}
    let current=binding
    const run=vi.fn(async (_r:import('../src/main/quick-command/interface-native').InterfaceCommand)=>'核对回执')
    const editor=vi.fn()
    const f=commandCapture({workspace:{current:()=>current,run:editor},ui:{run}})
    try{
      const emit=(text:string)=>f.emit({type:'partial',text})
      const restoring=variant==='restore'
      const text=restoring?'把刚刚这一次修改撤销恢复原先的样子':final
      const witness=restoring?text:final.slice(0,-1)
      startPhrase(f,restoring?'把刚刚':'请先把刚刚')
      if(restoring){
        for(const tail of ['修改','修改撤销','修改撤销恢复','修改撤销恢复原先'])emit('把刚刚这一次'+tail)
      }else{
        if(variant!=='stable'){
          emit(head.replace('卡片','卡').slice(0,-3))
          emit(head.slice(0,-3))
          emit(head.slice(0,-1)+'撤销')
          emit(head.slice(0,-1)+'项撤销')
          emit(head+'撤销')
        }
        if(variant==='card')emit(head.replace('卡片','组件'))
        if(variant==='number')emit(head.replace('这一步','这两步'))
        if(variant==='moved')emit(head.replace('修改','移动'))
        if(variant==='negative')emit(head+'别撤')
        if(variant==='cancel')emit(head+'撤销算了')
        if(variant==='question')emit(head+'撤销吗')
      }
      emit(witness)
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,9)})
      if(!restoring){
        const peer=variant==='lost'?'':variant==='alternate'?text.replace('这一步','那一下'):text+'。'
        f.emit({type:'command-reset',witness,peer,reviewTail:Buffer.alloc(3200,8)})
        f.emit({type:'state',state:'transcribing'})
        if(variant==='switched')current={...binding,sessionId:'other'}
        if(variant!=='short')emit(text)
        if(variant==='withdrawn')emit(text+'不对停下')
        f.emit({type:'utterance',text})
      }else pause(f,text)
      await new Promise(resolve=>setImmediate(resolve))
      expect(run).not.toHaveBeenCalled()
      for(const t of f.turns)if(t.finished)t.receive({type:'final',text:(variant==='extra'?text+'再改标题':text)+'。'})
      if(['stable','revised','restore'].includes(variant)){
        await vi.waitFor(()=>expect(run,variant).toHaveBeenCalledOnce(),{timeout:520})
        expect(run.mock.calls[0]![0]).toMatchObject({binding,local:text,readOnly:false})
      }else{
        await new Promise(resolve=>setTimeout(resolve,30))
        expect(run,variant).not.toHaveBeenCalled()
      }
      expect(editor,variant).not.toHaveBeenCalled()
      expect(f.run,variant).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('keeps tentative card undo audio on device until an unchanged full preview and final',async()=>{
  const head='请把刚才对组件做的调整'
  const text=head+'撤销一下'
  for(const variant of ['done','changed','rolled','reply','missing','question','switched','truncated','append','replace','objection'] as const){
    const binding={mode:'research',sessionId:'same',ownerAccountId:'qa',generation:'live'}
    let current=binding
    const run=vi.fn(async (_r:import('../src/main/quick-command/interface-native').InterfaceCommand)=>'核对回执')
    const editor=vi.fn()
    const f=commandCapture({workspace:{current:()=>current,run:editor},ui:{run}})
    const sent=()=>f.turns.flatMap(t=>t.frames).filter(frame=>frame[0]===9).length
    try{
      startPhrase(f,'请把刚才')
      const emit=(text:string)=>f.emit({type:'partial',text})
      emit(head)
      emit(head+'撤销一')
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,9)})
      if(variant==='switched')current={...binding,sessionId:'other'}
      if(variant==='rolled')emit(head+'撤销')
      if(variant==='changed')emit(head.replace('调整','修改')+'撤销一')
      if(variant==='question')emit(head+'撤销一下吗')
      if(variant==='objection')emit(head+'撤销一下别动')
      const final=variant==='truncated'?head+'撤销':variant==='append'?text+'再保存':
        variant==='replace'?text.replace('组件','卡片'):text
      if(variant!=='missing')emit(final)
      await new Promise(resolve=>setImmediate(resolve))
      expect(sent(),variant).toBe(0)
      pause(f,final)
      await new Promise(resolve=>setImmediate(resolve))
      expect(run,variant).not.toHaveBeenCalled()
      const allowed=variant==='done'||variant==='reply'
      expect(sent(),variant).toBe(allowed?1:0)
      for(const attempt of f.turns)if(attempt.finished)attempt.receive({type:'final',text:variant==='reply'?text.replace('组件','卡片'):final+'。'})
      if(variant==='done'){
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:550})
        expect(run.mock.calls[0]![0]).toMatchObject({binding,local:text,readOnly:false})
      }else{
        await new Promise(resolve=>setTimeout(resolve,22))
        expect(run,variant).not.toHaveBeenCalled()
      }
      expect(editor,variant).not.toHaveBeenCalled()
      expect(f.run,variant).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})
it('keeps reviewed board reversals out of other editors and switched sessions',async()=>{
  const phrase='刚刚那次修改帮我撤回来'
  for(const mode of ['spreadsheet','notes','presentation','integrations','research']){
    const binding={mode,sessionId:'origin',ownerAccountId:'qa',generation:'live'}
    const run=vi.fn(),editor=vi.fn()
    const f=commandCapture({workspace:{current:()=>binding,run:editor},ui:{run}})
    try{
      startPhrase(f,phrase)
      f.emit({type:'command-reset',witness:phrase,peer:'',reviewTail:Buffer.alloc(3200,2)})
      f.emit({type:'state',state:'transcribing'})
      if(mode==='research')binding.sessionId='different-board'
      f.emit({type:'utterance',text:phrase})
      await new Promise(resolve=>setTimeout(resolve,25))
      expect(f.turns.every(t=>!t.finished),mode).toBe(true)
      for(const action of [run,editor,f.run])expect(action,mode).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('does not turn a withdrawn, truncated, quoted or disputed review into an undo',async()=>{
  const a='刚刚那笔编辑给我撤回来'
  const b='刚刚那次修改给我撤回来'
  for(const [start,witness,peer,local,cloud] of [
    ['先不要撤',a,'',a,a],[a,a,b,a,a],[a,a,'',b,a],[a,a,'',a,b],[a,a,'',a,a+'先别动'],
    [a,a,'',a+'吗',a],[a,'撤回','',a,a],[a,a,'',a+'算了',a],
    ...['撤回','不要'+a,'有人说'+a,a+'再撤一步',a+'？','刚才那笔转账给我撤回来'].map(p=>[p,p,'',p,p]),
  ] as string[][]){
    const binding={mode:'research',sessionId:'board',ownerAccountId:'qa',generation:'live'}
    const run=vi.fn(),editor=vi.fn()
    const f=commandCapture({workspace:{current:()=>binding,run:editor},ui:{run}})
    try{
      startPhrase(f,start!)
      f.emit({type:'partial',text:witness!})
      f.emit({type:'command-reset',witness:witness!,peer:peer!,reviewTail:Buffer.alloc(3200,2)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'utterance',text:local!})
      await new Promise(resolve=>setImmediate(resolve))
      for(const turn of f.turns)if(turn.finished)turn.receive({type:'final',text:cloud!})
      await new Promise(resolve=>setTimeout(resolve,20))
      for(const action of [run,editor,f.run])expect(action,witness).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('uses ordering evidence from the same stream for a corroborated coordinate, never a provisional edit',async()=>{
  const binding={mode:'research',sessionId:'grid',ownerAccountId:'qa',generation:'live'}
  const run=vi.fn(async()=> 'verified edit')
  const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
  try{
    const text='右上角那张卡片的宽度调到315像素就好'
    startPhrase(f,text)
    const first=f.turns[0]!
    await vi.waitFor(()=>expect(first.frames).toHaveLength(1))
    pause(f,text)
    await vi.waitFor(()=>expect(first.finished).toBe(true))
    first.receive({type:'partial',text:'右。'})
    first.receive({type:'partial',text:'上角。右。'})
    expect(run).not.toHaveBeenCalled()
    first.receive({type:'final',text:'上角。右。那张卡片的宽度调到315像素就好'})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    expect(run).toHaveBeenCalledWith(expect.objectContaining({local:text,text}),expect.anything(),expect.anything())
    expect(f.run).not.toHaveBeenCalled()
  }finally{f.panel.dispose()}
})

it('keeps the same client stream through each syllable of a second property or a preservation clause', async () => {
  for (const [mode, head, tail] of [
    ['research', '右上那张卡标题改成轮班说明', '，其余组件都别碰'],
    ['research', '刚改好的那张现在多大', '，会不会挡住旁边的'],
    ['knowledge', '把刚才的搜索词清了', '，别碰原来的格式来源'],
    ['knowledge', '大文件排在前面', '，别的限制别动'],
    ['home', '右边还开着吗', '？左边现在是怎么排的来着？'],
    ['integrations', '现在排在最后的那项叫啥', '名呀？'],
  ] as const) {
    const binding = { mode, sessionId: 'live-ui', ownerAccountId: 'qa', generation: 'same' }
    const run = vi.fn(async () => 'answer')
    const editor = vi.fn(async () => 'document')
    const f = commandCapture({ workspace: { current: () => binding, run: editor }, ui: { run } })
    try {
      startPhrase(f, head)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames, head).toHaveLength(1), { timeout: 420 })
      let text: string = head
      for (const syllable of tail) {
        text += syllable
        f.emit({ type: 'partial', text })
        f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 3) })
        expect(stream.signal.aborted, text).toBe(false)
        expect(run).not.toHaveBeenCalled()
      }
      pause(f, text)
      await vi.waitFor(() => expect(stream.finished, text).toBe(true), { timeout: 520 })
      expect(run).not.toHaveBeenCalled()
      stream.receive({ type: 'final', text })
      await vi.waitFor(() => expect(run, text).toHaveBeenCalledOnce())
      expect(editor).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('never revives a view edit if the recognizer retracts a trailing objection', async () => {
  const head = '把刚才的搜索词清了'
  for (const final of [head, head + '别碰', head + '，我说错了', '大文件排前面，别碰原来的格式']) {
    const binding = { mode: 'knowledge', sessionId: 'list', ownerAccountId: 'qa', generation: 'live' }
    const run = vi.fn(async () => 'changed')
    const f = commandCapture({ workspace: { current: () => binding, run }, ui: { run } })
    try {
      startPhrase(f, head)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      f.emit({ type: 'partial', text: head + '，别碰' })
      f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 3) })
      f.emit({ type: 'partial', text: final })
      pause(f, final)
      await vi.waitFor(() => expect(stream.signal.aborted, final).toBe(true))
      stream.receive({ type: 'final', text: head })
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(stream.frames).toHaveLength(1)
      expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('does not treat a native withdrawal as local permission even when the last text is a valid shortcut', async () => {
  const f = commandCapture()
  startPhrase(f, '打开表格')
  await vi.waitFor(() => expect(f.turns[0]?.frames.length).toBe(1))
  f.emit({ type: 'command-reset' })
  f.emit({ type: 'state', state: 'transcribing' })
  f.emit({ type: 'utterance', text: '打开表格' })
  f.turns[0]!.receive({ type: 'final', text: '打开表格' })
  await new Promise((resolve) => setTimeout(resolve, 15))
  expect(f.run).not.toHaveBeenCalled()
  startPhrase(f, '打开演示')
  f.emit({ type: 'command-end' })
  f.emit({ type: 'state', state: 'transcribing' })
  f.emit({ type: 'utterance', text: '打开演示' })
  await vi.waitFor(() => expect(f.turns.some((t) => t.finished)).toBe(true))
  f.turns.find((t) => t.finished)!.receive({ type: 'final', text: '打开演示。' })
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(1))
  expect(f.run.mock.calls[0]![0]).toContain('演示')
})

it('requires a temporarily shortened corner to return in full before accepting two absolute dimensions',async()=>{
  const binding={mode:'research',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  const start='把右上角卡片的高', short='把右卡片的高度改成215宽度'
  const full='把右上卡片的高度改成215宽度改成315吧'
  for(const [next,final,allow] of [
    ['',full,true],['',full.replace('右上','右上角'),true],
    ['保',full,false],['别动',full,false],['',full.replace('215','230'),false],['conflict',full,false],
    ['',full.replace('右上','右下'),false],['',full.replace('右上','右'),false],['',full+'吗',false],
  ] as const){
    const run=vi.fn(async()=>'已更新')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,start)
      if(next==='conflict') f.emit({type:'partial',text:start.replace('右上','右下')})
      f.emit({type:'partial',text:'把右卡片的高度改成215'})
      await vi.waitFor(()=>expect(f.turns[0]!.frames).toHaveLength(1))
      f.emit({type:'partial',text:short})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,4)})
      if(next && next!=='conflict') f.emit({type:'partial',text:short+next})
      f.emit({type:'partial',text:short+'改成315吧'})
      pause(f,final)
      const stream=f.turns[0]!
      if(allow){
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({type:'final',text:full+'。'})
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      }else{
        await vi.waitFor(()=>expect(stream.signal.aborted,next+' / '+final).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('resolves a bare second dimension only after a new absolute measurement, never a dropped preservation clause', async () => {
  const binding = { mode:'research', sessionId:'board', ownerAccountId:'qa', generation:'live' }
  const start = '帮我把当前卡片的高度改为235像素'
  const follow = '宽度'
  for (const [preview, final, accept] of [
    ['', '改成405像素', true], ['也', '也调到325', true],
    ['别', '别动', true], ['保', '保持原样', true],
    ['保', '改成405像素', false], ['不要', '改成405像素', false], ['别动', '改成405像素', false],
    ['', '改为400算了', false], ['', '设成', false], ['', '改为3，15', false],
    ['', '改为400然后关闭侧栏', false], ['', '改为405像素吗', false], ['', '', false],
  ] as const) {
    const run = vi.fn(async () => '已核对')
    const f = commandCapture({ workspace:{current:()=>binding,run:vi.fn()}, ui:{run} })
    try {
      startPhrase(f,start)
      const stream = f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      f.emit({type:'partial',text:start+follow})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,4)})
      expect(stream.frames).toHaveLength(1)
      if (preview) f.emit({type:'partial',text:start+follow+preview})
      const words = start+follow+final
      f.emit({type:'partial',text:words})
      pause(f,words)
      if (accept) {
        await vi.waitFor(()=>expect(stream.finished, words).toBe(true),{timeout:400})
        expect(run).not.toHaveBeenCalled()
        stream.receive({type:'final',text:words})
        await vi.waitFor(()=>expect(run, words).toHaveBeenCalledOnce(),{timeout:400})
      } else {
        await vi.waitFor(()=>expect(stream.signal.aborted, preview+' / '+words).toBe(true),{timeout:400})
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally { f.panel.dispose() }
  }
})

it('holds the second measurement across a real named-card prefix, then requires both complete finals',async()=>{
  const binding={mode:'research',sessionId:'board',ownerAccountId:'qa',generation:'live'}
  for(const address of ['把运营数据卡片的','哎快把名叫库存明细的卡片','帮我把退货原因组件的']){
    const first=address+'高度改到242',guard=first+'宽度'
    for(const suffix of ['改成331','改成331啊','保持不变再删除它','改成331先别动','改成33，1','改成']){
      const final=guard+suffix
      const run=vi.fn(async()=>'已核对')
      const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
      try{
        startPhrase(f,first)
        const stream=f.turns[0]!
        await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
        f.emit({type:'partial',text:guard})
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,5)})
        expect(stream.frames).toHaveLength(1)
        f.emit({type:'partial',text:final})
        pause(f,final)
        if(/^改成331啊?$/u.test(suffix)){
          await vi.waitFor(()=>expect(stream.finished,final).toBe(true),{timeout:600})
          expect(run).not.toHaveBeenCalled()
          stream.receive({type:'final',text:final})
          await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:600})
        }else{
          await vi.waitFor(()=>expect(stream.signal.aborted,final).toBe(true),{timeout:600})
          expect(run).not.toHaveBeenCalled()
        }
        expect(f.run).not.toHaveBeenCalled()
      }finally{f.panel.dispose()}
    }
  }
},15000)

it('releases a second axis only for a complete named component, both operands and the same prefix',async()=>{
  const binding = { mode:'research', sessionId:'board', ownerAccountId:'qa', generation:'live' }
  const first='请把名叫库存明细的卡片高度改到205'
  const next=first+'宽度'
  for (const [guard,final,accept] of [
    [next,next+'改到330',true],
    [next+'也',next+'也调到355像素',true],
    [next+'别',next+'改到315',false],
    [next+'保',next+'改到305',false],
    [next,next.replace('库存','进货')+'改到310',false],
    [next,next.replace('205','235')+'改到310',false],
    [next,next+'改到3，15',false],
    [next,next+'调到',false],
    [next,next+'设成310再打开表格',false],
  ] as const) {
    const run = vi.fn(async () => '已核对')
    const f = commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,first)
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      f.emit({type:'partial',text:next})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,5)})
      expect(stream.frames).toHaveLength(1)
      f.emit({type:'partial',text:guard})
      f.emit({type:'partial',text:final})
      pause(f,final)
      if (accept) {
        await vi.waitFor(()=>expect(stream.finished,final).toBe(true),{timeout:400})
        expect(run).not.toHaveBeenCalled()
        stream.receive({type:'final',text:final})
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce(),{timeout:400})
      } else {
        await vi.waitFor(()=>expect(stream.signal.aborted,final).toBe(true),{timeout:400})
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('holds incomplete clauses for measured canvas requests and never drops a protected field at commit', async () => {
  const binding = { mode: 'research', sessionId: 'canvas', ownerAccountId: 'qa', generation: 'live' }
  for (const [prefix, guard, ending, expectRun] of [
    ['把左上那张加高22个像素', '宽度可别', '变啊', true],
    ['把右边这两张的宽度调成跟左上角一样', '纵向不用', '动', true],
    ['看看上面一排的三张高度', '是不是一', '样', true],
    ['把下面两张加宽30个像素', '纵向不', '要动，算了别执行', false],
    ['把右上角加宽十五像素', '高度别', '', false],
  ] as const) {
    const run = vi.fn(async () => 'verified')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      const full = prefix + guard + ending
      startPhrase(f, guard.startsWith('是') ? '看看上面一排的三张尺寸' : prefix)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      for (let i = guard.search(/[不别]/u) + 1; i <= guard.length; i++) {
        f.emit({ type: 'partial', text: prefix + guard.slice(0, i) })
        f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
        expect(stream.signal.aborted, full).toBe(false)
        expect(stream.frames, full).toHaveLength(1)
      }
      const final = ending ? full : prefix
      f.emit({ type: 'partial', text: final })
      pause(f, final)
      if (expectRun) {
        await vi.waitFor(() => expect(stream.finished, full).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({ type: 'final', text: final })
        await vi.waitFor(() => expect(run, full).toHaveBeenCalledOnce())
      } else {
        await vi.waitFor(() => expect(stream.signal.aborted, full).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('defers the attribution boundary until a trailing spoken-answer request is complete', async () => {
  const binding = { mode: 'scheduled', sessionId: 'qa', ownerAccountId: 'qa', generation: 'qa' }
  const prefix = '这些任务中已经完成的有多少'
  for (const suffix of ['你说一下吧', '你说下', '你说过要全部打开', '你说下，算了', '']) {
    const run = vi.fn(async () => '已核实')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      startPhrase(f, '帮我看看' + prefix)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      f.emit({ type: 'partial', text: '帮我看看' + prefix + '你说' })
      f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
      expect(stream.frames).toHaveLength(1)
      const final = '帮我看看' + prefix + suffix
      f.emit({ type: 'partial', text: final })
      pause(f, final)
      if (suffix === '你说一下吧' || suffix === '你说下') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({ type: 'final', text: final })
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ readOnly: true }),
          expect.anything(),
          expect.anything(),
        )
      } else {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('keeps the object and entire constraint across a correction of the provisional spelling only', () => {
  const prefix = unfinishedViewGuard('把选中的这个名字改成换乘示意，就行哈，其他的都别')
  expect(prefix).toBeTruthy()
  const full = '把选中的这个名字改成焕乘示意，就行哈，其他的都别动'
  expect(completedViewGuard(prefix!, full)).toBe(true)
  for (const altered of [
    full.replace('焕乘', '换车'),
    full.replace('选中的', '左上的'),
    full.replace('其他的', '宽度'),
    full.replace('其他的都别动', ''),
    full.replace('别动', '改掉'),
    full + '，算了',
  ])
    expect(completedViewGuard(prefix!, altered), altered).toBe(false)
})

it('buffers a possible attribution inside a guidance request without accepting a dropped qualifier or a quote', async () => {
  const binding = { mode: 'integrations', sessionId: 'lens', ownerAccountId: 'qa', generation: 'seen' }
  const start = '帮我指一下中间面板里'
  for (const ending of [
    '能说过滤条件的那个搜索框在哪儿哈',
    '能说过就直接点',
    '那个搜索框在哪儿',
    '能说过滤条件的那个搜索框在哪，算了',
  ]) {
    const run = vi.fn(async () => '已标出')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      startPhrase(f, start)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      f.emit({ type: 'partial', text: start + '能说过' })
      f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
      expect(stream.frames).toHaveLength(1)
      expect(stream.signal.aborted).toBe(false)
      const final = start + ending
      f.emit({ type: 'partial', text: final })
      pause(f, final)
      if (ending.endsWith('哈')) {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({ type: 'final', text: final.replace('能说', '能输') })
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ readOnly: true }),
          expect.anything(),
          expect.anything(),
        )
      } else {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
        expect(stream.frames).toHaveLength(1)
        expect(run).not.toHaveBeenCalled()
      }
    } finally {
      f.panel.dispose()
    }
  }
})

it('buffers a courtesy fragment after a pointing reference until it is an explanation of the same target', async () => {
  const binding = { mode: 'scheduled', sessionId: 'qa', ownerAccountId: 'qa', generation: 'qa' }
  for (const final of [
    '那刚才你圈出来的这个能不能再解释一下有啥用？',
    '打开表格',
    '能不能再解释一下鼠标指着的按钮是啥',
    '那刚才你圈出来的这个能不点就不点',
    '那刚才你圈出来的这个能不能再解释，算了',
  ]) {
    const run = vi.fn(async () => '已核对')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      const base = '那刚才你圈出来的这个'
      startPhrase(f, base)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      for (const part of ['能不', '能不能', '能不能再', '能不能再解']) {
        f.emit({ type: 'partial', text: base + part })
        f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
        expect(stream.frames).toHaveLength(1)
        expect(stream.signal.aborted).toBe(false)
      }
      f.emit({ type: 'partial', text: final })
      pause(f, final)
      if (final.endsWith('有啥用？')) {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({ type: 'final', text: final })
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ readOnly: true }),
          expect.anything(),
          expect.anything(),
        )
      } else {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('keeps pointer evidence at audio onset even when the first transcript comes late',async()=>{
  const binding={mode:'scheduled',generation:'3',sessionId:'filters',ownerAccountId:'qa'}
  const run=vi.fn(async(_request:{heardAt?:number})=>'ok')
  const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
  try{
    const text='点一下我鼠标指着的这个按钮'
    f.emit({type:'state',state:'listening'})
    for(let i=0;i<5;i++)f.emit({type:'level',level:.32})
    const before=Date.now()
    f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,1)})
    const after=Date.now()
    await new Promise(resolve=>setTimeout(resolve,22))
    f.emit({type:'partial',text:'点一下'})
    f.emit({type:'partial',text})
    pause(f,text)
    const stream=f.turns[0]!
    await vi.waitFor(()=>expect(stream.finished).toBe(true))
    expect(run).not.toHaveBeenCalled()
    stream.receive({type:'final',text})
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    const heard=run.mock.calls[0]![0].heardAt
    expect(heard).toBeGreaterThanOrEqual(before)
    expect(heard).toBeLessThanOrEqual(after)
    expect(f.run).not.toHaveBeenCalled()
  }finally{f.panel.dispose()}
})

it('waits for the hosted final and preserves the first pointing time on an explicitly named choice', async () => {
  const binding = { mode: 'scheduled', generation: '1', sessionId: 'tests', ownerAccountId: 'trial' }
  const run = vi.fn(async () => 'ok')
  const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
  try {
    const text = '那把你刚才圈出来的那个换成组件任务吧'
    const prefix = '那把你刚才圈出来的那个'
    const at = Date.now()
    startPhrase(f, prefix)
    const after = Date.now()
    f.emit({type:'partial',text:prefix+'换成组'})
    f.emit({type:'partial',text:prefix+'换成组件'})
    const stream = f.turns[0]!
    f.emit({ type: 'partial', text })
    pause(f, text)
    await vi.waitFor(() => expect(stream.finished).toBe(true))
    expect(run).not.toHaveBeenCalled()
    stream.receive({ type: 'final', text })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ text, local: text, readOnly: false, binding }),
      expect.anything(),
      expect.anything(),
    )
    const captured = vi.mocked(run).mock.calls[0] as unknown as [{ heardAt: number }]
    expect(captured[0].heardAt).toBeGreaterThanOrEqual(at)
    expect(captured[0].heardAt).toBeLessThanOrEqual(after)
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it.each([
  [
    '帮我确认下左侧和右侧是不是都展开底部面板是开还是关了',
    '帮我确认下，左侧和右侧是不是都展开，底部面板是开还是关啊？',
    true,
  ],
  [
    '在右边打开的那些叶签里指下文件叶签在哪我自己找别点',
    '在右边打开的那些页签里，指下文件页签在哪，我自己找，别点',
    true,
  ],
  ['把右侧屏切换到文件同时把左侧栏收起来', '把右侧平切换到文件，同时把左侧栏收起来', false],
  [
    '看看刚才改的有没有生效核对下左侧和右侧选的叶签对不对',
    '看看刚才改的有没有生效，核对下左侧和右侧选的页签对不对。',
    true,
  ],
  ['把左侧蓝恢复回来还有底部面板也展开', '把左侧栏恢复回来，还有底部面板也展开', false],
  ['左侧绘画换成按工作区分组别的都别动', '左侧会话换成按工作区分组，别的都别动', false],
] as const)('handles a qualified layout request through the live channel %s', async (local, spoken, readOnly) => {
  const binding = { mode: 'work', generation: '1', sessionId: 'tests', ownerAccountId: 'trial' }
  const run = vi.fn(async () => 'ok')
  const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
  try {
    startPhrase(f, local.slice(0, 6))
    for (let n = 8; n < local.length; n += 3) f.emit({ type: 'partial', text: local.slice(0, n) })
    f.emit({ type: 'partial', text: local })
    pause(f, local)
    const stream = f.turns[0]!
    await vi.waitFor(() => expect(stream?.finished, 'did not finish hosted channel').toBe(true), { timeout: 400 })
    expect(run).not.toHaveBeenCalled()
    stream!.receive({ type: 'final', text: spoken })
    await vi.waitFor(
      () =>
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ readOnly, binding }),
          expect.anything(),
          expect.anything(),
        ),
      { timeout: 600 },
    )
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it('drops a pending sidebar change if a partial objection disappears from the local final', async () => {
  const binding = { mode: 'work', generation: '1', sessionId: 'tests', ownerAccountId: 'trial' }
  const run = vi.fn(async () => 'ok')
  const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
  try {
    const base = '左侧会话换成按工作区分组'
    startPhrase(f, base)
    const stream = f.turns[0]!
    f.emit({ type: 'partial', text: base + '别' })
    pause(f, base)
    await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
    expect(run).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it.each([
  [
    [
      '帮我确认下左侧和右侧是不是',
      '帮我确认下左侧和右侧侧是不是都展开',
      '帮我确认一下左侧和右侧是不是都展开底部面板是开还',
    ],
    '帮我确认下左侧和右侧是不是都展开底部面板是开还是关了',
  ],
  [
    ['看看刚才改的有没有生效', '看看刚才改的有没有生效核核对下', '看看刚才改的有没有生效核核对下侧和右', '看看刚才改的有没有生效核对下左侧和右侧选的'],
    '看看刚才改的有没有生效核对下左侧和右侧选的页签对不对',
  ],
] as const)(
  'keeps a repeated boundary syllable provisional until an intact readback arrives %s',
  async (parts, full) => {
    const binding = { mode: 'home', generation: '1', sessionId: 'tests', ownerAccountId: 'trial' }
    const run = vi.fn(async () => 'ok')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      startPhrase(f, parts[0])
      const stream = f.turns[0]!
      for (const partial of parts) {
        f.emit({ type: 'partial', text: partial })
        expect(stream.signal.aborted).toBe(false)
      }
      f.emit({ type: 'partial', text: full })
      pause(f, full)
      await vi.waitFor(() => expect(stream?.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      stream.receive({ type: 'final', text: full })
      await vi.waitFor(() =>
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ readOnly: true, binding }),
          expect.anything(),
          expect.anything(),
        ),
      )
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  },
)

it.each(['换成工作区分组', '别再继续', '同事说把左栏关上'])(
  'cannot change a checked read to a write on a late revision %s',
  async (late) => {
    const binding = { mode: 'home', generation: '1', sessionId: 'tests', ownerAccountId: 'trial' }
    const run = vi.fn(async () => 'ok')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      const first = '帮我确认下左侧和右侧是不是都展开'
      startPhrase(f, first)
      f.emit({ type: 'partial', text: first + late })
      pause(f, '把左侧栏收起')
      await vi.waitFor(() => expect(f.turns[0]?.signal.aborted).toBe(true))
      f.turns[0]?.receive({ type: 'final', text: '把左侧栏收起' })
      expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  },
)

it.each([true, false])(
  'a temporarily clipped property question stays a question when the decoder revises it (%s)',
  async (valid) => {
    const binding = { mode: 'research' as const, generation: '3', sessionId: 'prior-card', ownerAccountId: 'trial' }
    const run = vi.fn(async () => '已核对')
    const workspace = { current: () => binding, run: vi.fn() }
    const f = commandCapture({ workspace, ui: { run } })
    const stem = '看一下刚改过高度的那张现在跟之前的高度'
    const full = stem + '分别是多少'
    try {
      startPhrase(f, '看一下')
      f.emit({ type: 'partial', text: stem + '分' })
      f.emit({ type: 'partial', text: stem + '别是多少？' })
      f.emit({ type: 'command-end', commandPcm: Buffer.alloc(600, 3) })
      f.emit({ type: 'state', state: 'transcribing' })
      const final = valid ? full : '把左上角那张卡片加宽40像素，纵向别变'
      f.emit({ type: 'partial', text: final })
      f.emit({ type: 'utterance', text: final })
      const stream = f.turns[0]!
      if (valid) await vi.waitFor(() => expect(stream.finished).toBe(true))
      stream.receive({ type: 'final', text: final })
      if (valid) await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
      else {
        await new Promise((resolve) => setTimeout(resolve, 45))
        expect(run).not.toHaveBeenCalled()
      }
      expect(workspace.run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  },
)

it.each([
  [
    '现在应用分类里没几用的有多少个，名字是啥，就看别动开关',
    '现在应用分类里没启用的有多少个，名字是啥，就看别动开关',
    true,
  ],
  ['这里面启用和未启用的哪边多，相差几个？', '这里面启用和未启用的哪边多，相差几个？', true],
  ['切到技能分类，顺便关掉', '切到技能分类', false],
  ['请切到技能分类', '请切到技能分类，又不去了', false],
] as const)('cross-checks a request about controls before any switch %s', async (local, spoken, admitted) => {
  const binding = { mode: 'integrations' as const, generation: '9', sessionId: 'tools', ownerAccountId: 'trial' }
  const run = vi.fn(async () => '已核对')
  const workspace = { current: () => binding, run: vi.fn() }
  const f = commandCapture({ workspace, ui: { run } })
  try {
    startPhrase(f, local.slice(0, 6))
    if(local.endsWith('开关')){
      f.emit({type:'partial',text:local.slice(0,-3)})
      f.emit({type:'partial',text:local.slice(0,-1).replace('几用','启用')})
    }
    f.emit({ type: 'partial', text: local })
    pause(f, local)
    const stream = f.turns[0]
    if (admitted) await vi.waitFor(() => expect(stream?.finished).toBe(true))
    stream?.receive({ type: 'final', text: spoken })
    if (admitted)
      await vi.waitFor(() =>
        expect(run).toHaveBeenCalledWith(
          expect.objectContaining({ binding, readOnly: true }),
          expect.anything(),
          expect.anything(),
        ),
      )
    else {
      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(run).not.toHaveBeenCalled()
    }
    expect(workspace.run).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it('keeps a partial page location bound to its own list without reviving a lost question',async()=>{
  const binding={mode:'integrations',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  const final='在插件中心列表里直接收日历'
  for(const partial of ['在插件中心列','在插件吗','在插件哪一页','在定时任务','切换到应用','在插件中心先别搜']){
    const run=vi.fn(async()=>'已核对')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,'在插件')
      const stream=f.turns[0]!
      f.emit({type:'partial',text:partial})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      f.emit({type:'partial',text:final})
      pause(f,final)
      if(partial==='在插件中心列'){
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({type:'final',text:final.replace('收','搜')+'。'})
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      }else{
        await vi.waitFor(()=>expect(stream.signal.aborted).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})
it('keeps the uncertain tail of an addressed list assignment local until its full final survives', async()=>{
  const binding={mode:'scheduled',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  for (const [text,partial] of [
    ['能帮我把列表里的检索词改成三月计划吗','能帮我把列表里的检索改成三月计划吗'],
    ['麻烦把列表里检索词改成东区好吗','麻烦把列表里检索字改成东区好吗'],
    ['可以帮我把列表中的搜索词换成校对吗','可以帮我把列表中的搜索字换成校对吗'],
  ] as const){
    const run=vi.fn(async()=>'已核对')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,text.replace(/好?吗$/u,''))
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      f.emit({type:'partial',text:partial})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      await new Promise(resolve=>setImmediate(resolve))
      expect(stream.frames).toHaveLength(1)
      expect(stream.signal.aborted).toBe(false)
      pause(f,text)
      await vi.waitFor(()=>expect(stream.finished).toBe(true))
      expect(run).not.toHaveBeenCalled()
      stream.receive({type:'final',text:text+'？'})
      await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('waits for a rolling list question to lose an echoed syllable before comparing both actual finals', async()=>{
  const binding={mode:'scheduled',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  const text='能帮我把列表里的检索词改成周三夜班吗'
  const partial=text.replace('检索词','检索')
  for(const variant of ['restored','hanging','veto','fresh','other','field']){
    const run=vi.fn(async()=>'已核对')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,text.slice(0,-1))
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      const prefix=partial.slice(0,-1)
      for (const t of [prefix+(variant==='fresh'?'今天':'三夜'),partial+(variant==='veto'?'别':'夜')]){
        f.emit({type:'partial',text:t})
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      }
      if (variant!=='hanging') f.emit({type:'partial',text:partial})
      expect(stream.frames).toHaveLength(1)
      pause(f,text)
      if (['restored','other','field'].includes(variant)){
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        stream.receive({type:'final',text:variant==='other'?text.replace('周三','周五'):variant==='field'?partial:text+'？'})
        if(variant==='restored') await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        else {
          await new Promise(resolve=>setImmediate(resolve))
          expect(run).not.toHaveBeenCalled()
        }
      }else{
        await vi.waitFor(()=>expect(stream.signal.aborted).toBe(true))
        expect(stream.frames).toHaveLength(1)
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('rejects a dropped objection or any changed list, data, verb or question after an uncertain field', async()=>{
  const binding={mode:'scheduled',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  const clean='能帮我把列表里的检索词改成夜班吗'
  const before=clean.replace('检索词','检索字')
  for(const [mid,final] of [
    [before,before], [before,clean.replace('夜班','夜间')],[before,clean.replace('改成','换成')],
    [before,clean.replace('吗','')],[before,clean.replace('列表','当前列表')],
    [before,'打开知识库'], [before,clean+'算了'],[before+'别弄了',clean],
    [before.replace('改成','改过'),clean],[before.replace('能帮我','刚才有人说'),clean],
  ] as const){
    const run=vi.fn(async()=>'不应触发')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,clean.slice(0,-1))
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      f.emit({type:'partial',text:mid})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      pause(f,final)
      await vi.waitFor(()=>expect(stream.signal.aborted).toBe(true))
      expect(stream.frames).toHaveLength(1)
      expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('holds a polite location prefix until the complete named list search, preserving lost objections',async()=>{
  const binding={mode:'integrations',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  const lead='帮我在插件'
  const final=lead+'中心列表里搜一下远航计划呗'
  for (const part of [lead+'中心列',lead+'中心吗',lead+'中心哪一页',lead+'中心先别搜','帮我在定时任务']){
    const run=vi.fn(async()=>'已核对')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,lead)
      const stream=f.turns[0]!
      f.emit({type:'partial',text:part})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      f.emit({type:'partial',text:final.slice(0,-1)})
      pause(f,final)
      if(part===lead+'中心列'){
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({type:'final',text:final+'。'})
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
      }else {
        await vi.waitFor(()=>expect(stream.signal.aborted).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('buffers an ambiguous input verb only for a completed field location question', async () => {
  const binding = { mode: 'knowledge', sessionId: 'qa', ownerAccountId: 'qa', generation: 'qa' }
  const base = '给我圈一下知识库里搜文件的位置，先别聚焦，那个输入'
  for (const final of [base + '框', base + '我的私人内容', '打开笔记', base + '框，算了']) {
    const run = vi.fn(async () => '已标出')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      startPhrase(f, base.split('，')[0]!)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      f.emit({ type: 'partial', text: base })
      f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
      expect(stream.frames).toHaveLength(1)
      expect(stream.signal.aborted).toBe(false)
      f.emit({ type: 'partial', text: final })
      pause(f, final)
      if (final === base + '框') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({ type: 'final', text: final })
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run).toHaveBeenCalledWith(expect.objectContaining({ readOnly: true }), expect.anything(), expect.anything())
      } else {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it.each([
  ['presentation', '把刚才你圈出来的副标题换成行业分享会', '把刚才你圈出来的副标题换成行业分享会', true],
  ['presentation', '把我指着的正文换成风筝', '把我指着的正文换成风筝', true],
  ['presentation', '帮我读一下我鼠标指着的文字', '帮我读一下我鼠标指着的文字', true],
  ['spreadsheet', '能帮我看一下我鼠标纸着的这个单元隔离是多少吗', '能帮我看下我鼠标指着的这个单元格里是多少吗', true],
  ['spreadsheet', '我鼠标指着的这个现在是什么数', '我鼠标指着的这个现在是什么数', true],
  ['spreadsheet', '把我指着的这格改成二十六', '把我指着的这格改成26', true],
  ['spreadsheet', '把我指着的这格改成二十六', '把我指着的这格改成260', false],
  ['spreadsheet', '把我指着的这格改成二十六', '把我选中的这格改成26', false],
  ['spreadsheet', '把鼠标指着的格子改成六', '把鼠标指着的格子改成六，算了', false],
  ['spreadsheet', '把鼠标指着的格子改成六，又不改了', '把鼠标指着的格子改成六', false],
  ['spreadsheet', '把我指着的这格改成二十六', '把刚才你圈出来的这格改成26', false],
  ['presentation', '把我指着的正文换成晨会', '把我指着的副标题换成晨会', false],
  ['presentation', '把我指着的主标题换成四季', '把我指着的主标题换成司机', false],
  ['presentation', '把我指着的标题换成预算，分享给同事', '把我指着的标题换成预算', false],
  ['presentation', '把我指着的正文换成转发这条消息', '把我指着的正文换成转发这条消息', false],
] as const)(
  'checks a pointed document against the whole spoken request %s %s → %s',
  async (mode, local, spoken, admitted) => {
    const binding = { mode, generation: 'g', sessionId: 's', ownerAccountId: 'qa' }
    const workspace = { current: () => binding, run: vi.fn(async () => '核对完毕') }
    const ui = { run: vi.fn() }
    const f = commandCapture({ workspace, ui })
    try {
      startPhrase(f, local)
      pause(f, local)
      const stream = f.turns[0]
      if (admitted) await vi.waitFor(() => expect(stream?.finished).toBe(true))
      expect(workspace.run).not.toHaveBeenCalled()
      stream?.receive({ type: 'final', text: spoken })
      if (admitted)
        await vi.waitFor(() =>
          expect(workspace.run).toHaveBeenCalledWith(
            expect.objectContaining({ binding, observed: expect.objectContaining({ binding }) }),
            expect.anything(),
            expect.anything(),
          ),
        )
      else {
        await new Promise((resolve) => setTimeout(resolve, 80))
        expect(workspace.run).not.toHaveBeenCalled()
      }
      expect(ui.run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  },
)

it('remembers a pointed document even when both finals drop the reference', async () => {
  const binding = { mode: 'spreadsheet' as const, generation: 'g', sessionId: 's', ownerAccountId: 'qa' }
  const workspace = { current: () => binding, run: vi.fn() }
  const ui = { run: vi.fn() }
  const f = commandCapture({ workspace, ui })
  try {
    startPhrase(f, '把鼠标指着的那个格子改成三十')
    const full = '把选中的单元格改成三十'
    f.emit({ type: 'partial', text: full })
    pause(f, full)
    f.turns[0]?.receive({ type: 'final', text: full })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(workspace.run).not.toHaveBeenCalled()
    expect(ui.run).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it('holds an explicit panel protection until it has a subject and a complete final without losing the restriction', async () => {
  const head = '先展开左侧栏，收起下面的面板'
  for (const variant of ['complete', 'dropped', 'withdraw', 'quote', 'retract']) {
    const binding = { mode: 'home', sessionId: 'same', generation: '17', ownerAccountId: 'demo' }
    const run = vi.fn(async () => 'ok')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      startPhrase(f, head)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      f.emit({ type: 'partial', text: head + '，右边先别' })
      f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(3200, 2) })
      expect(stream.signal.aborted).toBe(false)
      expect(stream.frames).toHaveLength(1)
      const term = {
        complete: '，右边先别动',
        dropped: '',
        withdraw: '，右边先别动算了',
        quote: '，右边先别动是同事说的',
        retract: '，先别动',
      }[variant]!
      const full = head + term
      f.emit({ type: 'partial', text: full })
      pause(f, full)
      if (variant === 'complete') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({ type: 'final', text: full })
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
      } else {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it.each([
  'exact',
  'read',
  'question',
  'noun',
  'changed',
  'missing',
  'revised',
  'stopped',
  'cloud',
  'dissent',
  'sensitive',
  'corrupt',
])('reconciles a native objection against the whole bounded interface request %s', async (variant) => {
  const binding = { mode: 'home', sessionId: 'checking', generation: '23', ownerAccountId: 'test' }
  const run = vi.fn(async () => 'observed')
  const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
  const read = variant === 'read'
  const head = read ? '我看看底部面板是开着还是关着' : '收起底部面板，展开左侧栏'
  const phrase =
    variant === 'question'
      ? '我确认下右侧还在文件页面对吧？'
      : variant === 'noun'
        ? '打开左侧栏，下面那栏不用动'
        : read
          ? head + '？'
          : head + '，右边保持不变'
  try {
    startPhrase(f, phrase)
    const stream = f.turns[0]!
    await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
    const witness =
      variant === 'stopped' ? phrase + '，不对停下' : variant === 'sensitive' ? phrase + '，提交验证码' : phrase
    const peer =
      variant === 'question'
        ? phrase.slice(0, -3)
        : variant === 'noun'
          ? phrase.replace('那栏', '纳兰')
          : variant === 'dissent'
            ? phrase + '别操作'
            : variant === 'changed'
              ? phrase.replace('收起', '打开')
              : witness
    const reviewTail = Buffer.alloc(variant === 'corrupt' ? 3 : 3200, 3)
    f.emit({ type: 'command-reset', witness, peer: variant === 'missing' ? undefined : peer, reviewTail })
    expect(stream.finished).toBe(false)
    expect(stream.frames).toHaveLength(1)
    f.emit({ type: 'state', state: 'transcribing' })
    f.emit({ type: 'utterance', text: variant === 'revised' ? head : phrase })
    if (['exact', 'question', 'noun', 'read', 'cloud'].includes(variant)) {
      await vi.waitFor(() => expect(stream.finished).toBe(true))
      expect(stream.frames).toHaveLength(2)
      expect(run).not.toHaveBeenCalled()
      stream.receive({ type: 'final', text: variant === 'cloud' ? head : phrase })
      if (variant !== 'cloud') await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
      else await new Promise((r) => setTimeout(r, 75))
    } else {
      await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
      expect(stream.frames).toHaveLength(1)
    }
    if (!['exact', 'question', 'noun', 'read'].includes(variant)) expect(run).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it('restricts an unfinished 有没有叫 to the same read-only name in all completed hearings',async()=>{
  const binding={mode:'scheduled',sessionId:'qa',ownerAccountId:'qa',generation:'qa'}
  for (const scenario of ['complete','pause','no stream','veto','witness','local','hosted','upgrade','dropped','redirect']){
    const prefix=scenario==='no stream'?'能不能帮我查一下列表里有没有叫':'帮我找找列表里有没有叫'
    const full=prefix+'远航的'
    const run=vi.fn(async()=>'查询')
    const f=commandCapture({workspace:{current:()=>binding,run:vi.fn()},ui:{run}})
    try{
      startPhrase(f,scenario==='no stream'?'能': '帮我找找')
      const stream=f.turns[0]!
      if(scenario!=='no stream') await vi.waitFor(()=>expect(stream.frames.length).toBe(1))
      for (const text of [prefix,prefix+'远',prefix+'远航']) f.emit({type:'partial',text})
      if(scenario==='veto')f.emit({type:'partial',text:full+'先别动'})
      if(scenario==='redirect')f.emit({type:'partial',text:'切到已完成'})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200)})
      expect(stream.frames.length).toBe(scenario==='no stream'?0:1)
      const witness=scenario==='complete'? full : prefix+'远航'
      f.emit({type:'command-reset',witness,peer:scenario==='witness'?prefix+'星空的':'',reviewTail:Buffer.alloc(1600)})
      f.emit({type:'state',state:'transcribing'})
      f.emit({type:'partial',text:full})
      const local=scenario==='local'?prefix+'远航计划的':scenario==='dropped'?'搜索远航':full
      f.emit({type:'utterance',text:local})
      if (['complete','pause','no stream','hosted','upgrade'].includes(scenario)){
        await vi.waitFor(()=>expect(stream.finished,scenario).toBe(true))
        expect(run).not.toHaveBeenCalled()
        stream.receive({type:'final',text:scenario==='hosted'?prefix+'星空的':scenario==='upgrade'?'打开定时任务':full+'？'})
      }
      if (['complete','pause','no stream'].includes(scenario))
        await vi.waitFor(()=>expect(run,scenario).toHaveBeenCalledOnce())
      else {
        await new Promise(r=>setTimeout(r,30))
        expect(run,scenario).not.toHaveBeenCalled()
        if(!['hosted','upgrade'].includes(scenario)) expect(stream.finished,scenario).toBe(false)
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})

it('keeps self-service guidance in the observation channel on a native objection', async () => {
  for (const conflict of ['none', 'quote', 'cancel', 'upgrade']) {
    const binding = { mode: 'scheduled', sessionId: 'checks', generation: '13', ownerAccountId: 'user' }
    const run = vi.fn(async () => 'marked')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      const full = '任务类型的按钮在哪？我自己来点，不用你替我操作'
      startPhrase(f, full)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      const witness = conflict === 'quote' ? '同事说' + full : conflict === 'cancel' ? full + '，算了' : full
      f.emit({ type: 'command-reset', witness, peer: full, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: full })
      if (['quote', 'cancel'].includes(conflict)) {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
      } else {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({ type: 'final', text: conflict === 'upgrade' ? '帮我选全局任务' : full })
        if (conflict === 'none') await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        else await new Promise((r) => setTimeout(r, 75))
      }
      if (conflict !== 'none') expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('never releases a partial exclusion until both finals corroborate the same protected fields', async () => {
  for (const mode of ['ok', 'wrong-view', 'different-field', 'loss', 'stop', 'drop']) {
    const binding = { mode: 'integrations', sessionId: 'checks', generation: '14', ownerAccountId: 'user' }
    const run = vi.fn(async () => 'ok')
    const f = commandCapture({ workspace: { current: () => binding, run: vi.fn() }, ui: { run } })
    try {
      const action = '清空搜索框'
      const full = action + '，留在应用页，别切换分类'
      startPhrase(f, action)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      const witness = full.slice(0, -1)
      const peer = mode === 'stop' ? full + '，别操作了' : mode === 'drop' ? action : full
      f.emit({ type: 'partial', text: witness })
      f.emit({ type: 'command-reset', witness, peer, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: mode === 'loss' ? action : peer })
      if (['stop', 'drop', 'loss'].includes(mode)) await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
      else {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({
          type: 'final',
          text:
            mode === 'wrong-view'
              ? full.replace('应用', '插件')
              : mode === 'different-field'
                ? full.replace('分类', '开关')
                : full,
        })
        if (mode === 'ok') await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        else await new Promise((r) => setTimeout(r, 75))
      }
      if (mode !== 'ok') expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('reviews a numbered point question across the native quote guard, never an action or conflicting item', async () => {
  for (const mode of ['ok', 'cancel', 'shift', 'upgrade']) {
    const binding = { mode: 'presentation', sessionId: 'plan', ownerAccountId: 'qa', generation: 'live' }
    const run = vi.fn(async () => 'Inspection complete')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const witness = '最后一页第二条说的是哪一种设备？'
      startPhrase(f, '最后一页第二条')
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      const peer = mode === 'cancel' ? witness + '先别操作' : witness
      f.emit({ type: 'partial', text: witness })
      f.emit({ type: 'command-reset', witness, peer, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: witness })
      if (mode === 'cancel') await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
      else {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({
          type: 'final',
          text:
            mode === 'shift'
              ? witness.replace('二', '三')
              : mode === 'upgrade'
                ? '把最后一页第二条改成安全帽'
                : '最后一页，第2条说的是哪一种设备？',
        })
        if (mode === 'ok') await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        else await new Promise((r) => setTimeout(r, 80))
      }
      if (mode !== 'ok') expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('invalidates an older text receipt and explains a blocked assignment without repeating its title', async () => {
  const binding = { mode: 'presentation', sessionId: 'plan', ownerAccountId: 'qa', generation: 'live' }
  const run = vi.fn(async () => 'Unexpected edit')
  const invalidateUndo = vi.fn()
  const f = commandCapture({ workspace: { current: () => binding, run, invalidateUndo } })
  try {
    const text = '把封面副标题换成秋季成果分享，其他别动'
    startPhrase(f, '把封面副标题换成')
    f.emit({ type: 'command-reset', witness: text, peer: text, reviewTail: Buffer.alloc(1600) })
    f.emit({ type: 'state', state: 'transcribing' })
    f.emit({ type: 'utterance', text })
    await vi.waitFor(() => expect(f.draw.mock.lastCall?.[0]?.speechHint).toContain('未修改演示'))
    expect(f.draw.mock.lastCall?.[0]?.speechHint).not.toContain('秋季')
    expect(invalidateUndo).toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    expect(f.run).not.toHaveBeenCalled()
  } finally {
    f.panel.dispose()
  }
})

it('keeps the complete subject of an addressed read when only the trailing syllable was pending', async () => {
  for (const mode of ['ok', 'withdrawal', 'page', 'topic', 'short', 'peer', 'write']) {
    const binding = { mode: 'presentation', sessionId: 'rehearsal', ownerAccountId: 'qa', generation: 'live' }
    const run = vi.fn(async () => 'Read only')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const short = '第三页第一条讲的是哪种染色'
      const peer = short + '剂'
      const witness = mode === 'page' ? short.replace('三', '二') : mode === 'peer' ? peer : short
      const next = mode === 'withdrawal' ? peer + '，停下' : mode === 'peer' ? short : peer
      startPhrase(f, '第三页第一条')
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      f.emit({ type: 'partial', text: witness })
      f.emit({ type: 'command-reset', witness, peer: next, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: mode === 'short' ? short : next })
      if (['page', 'withdrawal', 'short', 'peer'].includes(mode)) {
        await vi.waitFor(() => expect(stream.signal.aborted).toBe(true))
      } else {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        const text = mode === 'write' ? '第三页第一条改成荧光粉' : mode === 'topic' ? short + '机' : '第3页第1条讲的是哪种染色剂？'
        stream.receive({ type: 'final', text })
        if (mode === 'ok') await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        else await new Promise((r) => setTimeout(r, 80))
      }
      if (mode !== 'ok') expect(run).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('rests a native question veto only on corroborated read-only fields in the active presentation', async () => {
  for (const mode of ['ok', 'different slide', 'different field', 'write', 'stop', 'elsewhere']) {
    const binding = {
      mode: mode === 'elsewhere' ? 'spreadsheet' : 'presentation',
      sessionId: 'meeting',
      ownerAccountId: 'qa',
      generation: 'live',
    }
    const run = vi.fn(async (_input: any) => 'Inspected')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const short = '麻烦看看第五页两栏正文是不是都在十五'
      const full = short + '个字以内啊？'
      const peer = mode === 'stop' ? full + '不对先别做' : full
      startPhrase(f, '麻烦看看第五页两栏正文')
      const stream = f.turns[0]!
      f.emit({ type: 'partial', text: short })
      f.emit({ type: 'command-reset', witness: short, peer, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: peer })
      if (mode !== 'stop' && mode !== 'elsewhere') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        const text =
          mode === 'write'
            ? '第五页两栏正文缩短到十五个字'
            : mode === 'different slide'
              ? full.replace('五页', '十页')
              : mode === 'different field'
                ? full.replace('正文', '小标题')
                : '麻烦看看第5页，两栏正文是否都在15个字以内？'
        stream.receive({ type: 'final', text })
      }
      if (mode === 'ok') {
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({ readOnly: true, binding })
      } else {
        await new Promise((r) => setTimeout(r, 65))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('buffers sequential yes/no fragments without committing before a bound question or resurrecting a withdrawal', async () => {
  for (const variant of ['ok', 'changed page', 'retracted', 'dropped objection']) {
    const binding = { mode: 'presentation', sessionId: 'document', ownerAccountId: 'qa', generation: 'foreground' }
    const run = vi.fn(async (_request: any) => 'done')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const start = '看一下第六页右栏正文',
        short = start + '是不是在30',
        full = short + '个字以内'
      startPhrase(f, start)
      const stream = f.turns[0]!
      await vi.waitFor(() => expect(stream.frames).toHaveLength(1))
      for (const tail of ['是', '是不', '是不是', '是不是在', '是不是在30']) {
        f.emit({ type: 'partial', text: start + tail })
        f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(512, 2) })
      }
      if (variant === 'dropped objection') f.emit({ type: 'partial', text: short + '不对等一下别动' })
      const local = variant === 'retracted' ? full + '先别查了' : full
      f.emit({ type: 'command-reset', witness: short, peer: local, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: local })
      if (variant === 'ok' || variant === 'changed page') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({ type: 'final', text: variant === 'ok' ? full : full.replace('六', '七') })
      }
      if (variant === 'ok') {
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({ readOnly: true, binding })
      } else {
        await new Promise((r) => setTimeout(r, 75))
        expect(run).not.toHaveBeenCalled()
        if (variant !== 'changed page') expect(stream.signal.aborted).toBe(true)
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('does not bind an incomplete position question to the app bar when the full question names a slide', async () => {
  for (const variant of ['ok', 'retract', 'wrong position']) {
    const binding = { mode: 'presentation', sessionId: 'other', ownerAccountId: 'qa', generation: 'work' }
    const run = vi.fn(async (_request: any) => 'done')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const text = variant === 'ok' ? '确认现在停在演示稿的第六页' : '核实一下我现在停在演示稿的第六页'
      startPhrase(f, text[0]!)
      for (let i = 2; i <= text.length; i++) {
        f.emit({ type: 'partial', text: text.slice(0, i) })
        f.emit({ type: 'command-frame', commandPcm: Buffer.alloc(1600, 2) })
      }
      if (variant === 'retract') f.emit({ type: 'partial', text: text + '，算了先别查' })
      f.emit({ type: 'command-end' })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: text + '。' })
      if (variant !== 'retract') {
        await vi.waitFor(() => expect(f.turns[0]?.finished).toBe(true))
        f.turns[0]!.receive({ type: 'final', text: variant === 'ok' ? text : text.replace('六', '九') })
      }
      if (variant === 'ok') {
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({ binding, readOnly: true })
      } else {
        await new Promise((r) => setTimeout(r, 90))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('admits a native-held matrix check only with matching local and hosted operations in the active workbook', async () => {
  for (const variant of ['read', 'different aggregate', 'change', 'withdrawn', 'another editor']) {
    const binding = {
      mode: variant === 'another editor' ? 'notes' : 'spreadsheet',
      sessionId: 'lesson',
      ownerAccountId: 'qa',
      generation: 'live',
    }
    const run = vi.fn(async (_input: any) => 'Inspected')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const short = '核对一下全部班级的出勤人数总和'
      const full = short + '对不对？'
      const local = variant === 'withdrawn' ? full + '先别查了' : full
      startPhrase(f, short)
      const stream = f.turns[0]!
      f.emit({ type: 'partial', text: short + '对不' })
      f.emit({ type: 'command-reset', witness: full, peer: local, reviewTail: Buffer.alloc(1600) })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: local })
      if (variant !== 'withdrawn' && variant !== 'another editor') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({
          type: 'final',
          text:
            variant === 'read'
              ? full
              : variant === 'change'
                ? '把三年三班的出勤人数改到三十'
                : full.replace('总和', '平均数'),
        })
      }
      if (variant === 'read') {
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({ binding, readOnly: true })
      } else {
        await new Promise((r) => setTimeout(r, 65))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it.each([
  ['我想要把河西镇一行的耗用量改成62','我想要把河西这一行的耗用量改成62。'],
  ['看表格把河西这一行的耗用量改成62','看表格，把河西这一行的耗用量改成62。']
])('binds a reviewed row to the completed voice turn and the unchanged sheet only: %s',async(local,hosted)=>{
  const extra=local.startsWith('看')?['no pause','late read','missing reading']:[]
  for(const phase of ['exact','different field','different amount','different sheet','late cancel',...extra]){
    const final=phase==='no pause'?hosted.replace('，',''):hosted
    const verified=phase==='missing reading'?'':final.replace('62','六十二')
    const reading=phase==='different field'?verified.replace('耗用量','结余量'):
      phase==='different amount'?verified.replace('六十二','六十三'):verified
    const reader={ready:true,prepare:vi.fn(),dispose:vi.fn(),decode:vi.fn(async()=>reading)}
    let binding={mode:'spreadsheet' as const,sessionId:'local',ownerAccountId:'qa',generation:'before'}
    const edit=vi.fn(async (_request:import('../src/main/quick-command/workspace-intent').WorkRequest)=>'已处理')
    const f=commandCapture({workspace:{current:()=>binding,run:edit},reader})
    const clock=vi.spyOn(Date,'now')
    try{
      startPhrase(f,local.slice(0,-1))
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      f.emit({type:'partial',text:local})
      f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,3)})
      pause(f,local)
      await vi.waitFor(()=>expect(stream.finished).toBe(true))
      expect(reader.decode).toHaveBeenCalledOnce()
      expect(edit).not.toHaveBeenCalled()
      if(phase==='different sheet')binding={...binding,generation:'after'}
      if(phase==='late read')clock.mockReturnValue(Date.now()+3500)
      stream.receive({type:'final',text:phase==='late cancel'?final+'先别改':final})
      if(phase==='exact'){
        await vi.waitFor(()=>expect(edit).toHaveBeenCalledOnce())
        expect(edit.mock.calls[0]?.[0]).toMatchObject({binding,reviewedRow:true,local,text:expect.stringContaining('河西这一行')})
      }else{
        await new Promise(r=>setTimeout(r,75))
        expect(edit.mock.calls.some(([req])=>req.reviewedRow),phase).toBe(false)
        if(phase==='different amount')expect(edit).not.toHaveBeenCalled()
        if(phase==='late read')expect(edit.mock.calls.some(([req])=>!req.readOnly)).toBe(false)
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{clock.mockRestore();f.panel.dispose()}
  }
},12000)

it('keeps a punctuation revision private until two in-process readings, the terminal text and cloud agree on a read', async () => {
  const binding = { mode: 'spreadsheet', sessionId: 'orchard', ownerAccountId: 'qa', generation: 'live' }
  const short = '比较各班的实到人数减去请假人数最多的班'
  const sentence = '看下所有班的实到人数合计是多少'
  for (const kind of [
    'verified',
    'withdrawn',
    'no second reading',
    'another field',
    'another operation',
    'missing',
    'cloud mutation',
  ]) {
    const run = vi.fn(async (_input: any) => 'answer')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      startPhrase(f, sentence.slice(0, -2))
      const stream = f.turns[0]!
      const full = sentence + '？'
      f.emit({
        type: 'command-reset',
        witness: kind === 'withdrawn' ? sentence + '等下，算了' : sentence.slice(0, -2),
        peer: kind === 'no second reading' ? '' : full,
        reviewTail: Buffer.alloc(1600),
      })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({
        type: 'input-incomplete',
        reviewText:
          kind === 'missing'
            ? undefined
            : kind === 'another field'
              ? sentence.replace('实到', '应到')
              : kind === 'another operation'
                ? short + '是哪个'
                : sentence,
      })
      if (kind === 'verified' || kind === 'cloud mutation') {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({ type: 'final', text: kind === 'cloud mutation' ? '把请假人数改成2' : full })
      }
      if (kind === 'verified') {
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({ readOnly: true, binding })
      } else {
        await new Promise((r) => setTimeout(r, 65))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('guards parallel slide assignments across the native caution boundary including changes to the second value', async () => {
  for (const kind of ['same', 'other slide', 'changed', 'no peer', 'withdrawn', 'no second value']) {
    const binding = { mode: 'presentation', sessionId: 'talk', ownerAccountId: 'qa', generation: 'work' }
    const run = vi.fn(async (_input: any) => 'Updated')
    const f = commandCapture({ workspace: { current: () => binding, run } })
    try {
      const initial = '把第二页左右两个小标题'
      const full = initial + '分别改成仓库和货车'
      startPhrase(f, initial)
      const stream = f.turns[0]!
      const local =
        kind === 'withdrawn' ? full + '算了先别做' : kind === 'no second value' ? initial + '分别改成仓库' : full
      f.emit({
        type: 'command-reset',
        witness: full,
        peer: kind === 'no peer' ? '' : local,
        reviewTail: Buffer.alloc(1600),
      })
      f.emit({ type: 'state', state: 'transcribing' })
      f.emit({ type: 'utterance', text: local })
      if (['same', 'other slide', 'changed'].includes(kind)) {
        await vi.waitFor(() => expect(stream.finished).toBe(true))
        stream.receive({
          type: 'final',
          text:
            kind === 'same'
              ? full.replace('二', '2')
              : kind === 'changed'
                ? full.replace('货车', '火车')
                : full.replace('二', '三'),
        })
      }
      if (kind === 'same') {
        await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0].readOnly).not.toBe(true)
      } else {
        await new Promise((r) => setTimeout(r, 65))
        expect(run).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    } finally {
      f.panel.dispose()
    }
  }
})

it('holds a single located edit after a tentative sheet preface until both full readings agree',async()=>{
  for(const variant of ['same','changed name','changed amount','missing axis','stale sheet','second edit']){
    const binding={mode:'spreadsheet',sessionId:'ledger',ownerAccountId:'qa',generation:'work'}
    let current=binding
    const run=vi.fn(async (_input:any)=>'Done')
    const f=commandCapture({workspace:{current:()=>current,run}})
    try{
      const axis=Math.random()<.5?'行':'列'
      const value=101+Math.floor(Math.random()*600)
      const body='把河西这'+axis+'订单量改成'+value
      const full='看表呢'+body
      startPhrase(f,'看表')
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      for(const text of ['看表呢','看表呢把',full,...(variant==='second edit'?[full+'江北改成58']:[])]){
        f.emit({type:'partial',text})
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      }
      if(variant==='stale sheet')current={...binding,sessionId:'other'}
      expect(stream.frames).toHaveLength(1)
      pause(f,variant==='missing axis'?full.replace('这'+axis,'的'):full)
      if(variant==='same'||variant.startsWith('changed')){
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        const sentence='看表呢，'+body+'。'
        stream.receive({type:'final',text:variant==='changed name'?sentence.replace('河西','河东'):
          variant==='changed amount'?sentence.replace(String(value),String(value+1)):sentence})
      }else expect(stream.frames).toHaveLength(1)
      if(variant==='same'){
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({binding,local:full})
        expect(run.mock.calls[0]![0].readOnly).not.toBe(true)
      }else{
        await new Promise(r=>setTimeout(r,60))
        expect(run,variant).not.toHaveBeenCalled()
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})
it('keeps a tentative table topic local until both named rows and the original sheet are confirmed', async()=>{
  for(const variant of ['same','changed value','lost opener','question','withdrawal','one row','switch']){
    const binding={mode:'spreadsheet',sessionId:'talk',ownerAccountId:'qa',generation:'work'}
    let current=binding
    const run=vi.fn(async (_input:any)=>'Done')
    const f=commandCapture({workspace:{current:()=>current,run}})
    try{
      const axis=Math.random()<.5?'行':'列'
      const a=20+Math.floor(Math.random()*60),b=a+11
      const body='把南区这'+axis+'的签收量改成'+a+'北区改成'+b
      const full='看表格呢'+body
      startPhrase(f,'看表')
      const stream=f.turns[0]!
      await vi.waitFor(()=>expect(stream.frames).toHaveLength(1))
      for(const text of ['看表呢','看表格呢','看表格呢把',full]){
        f.emit({type:'partial',text})
        f.emit({type:'command-frame',commandPcm:Buffer.alloc(3200,2)})
      }
      if(variant==='withdrawal')f.emit({type:'partial',text:full+'等一下别改'})
      if(variant==='question')f.emit({type:'partial',text:full+'吗？'})
      if(variant==='switch')current={...binding,sessionId:'another'}
      await new Promise(r=>setTimeout(r,20))
      expect(stream.frames).toHaveLength(1)
      pause(f,variant==='lost opener'?body:variant==='one row'?full.split('北区')[0]!:full)
      if(variant==='same'||variant==='changed value'){
        await vi.waitFor(()=>expect(stream.finished).toBe(true))
        expect(stream.frames.reduce((sum,frame)=>sum+frame.length,0)).toBe(5*3200+600)
        const text=full.replace('呢','呢，').replace('北区','，北区')+'。'
        stream.receive({type:'final',text:variant==='same'?text:text.replace(String(b),String(b+2))})
      }
      if(variant==='same'){
        await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
        expect(run.mock.calls[0]![0]).toMatchObject({binding,local:full})
        expect(run.mock.calls[0]![0].readOnly).not.toBe(true)
      }else{
        await new Promise(r=>setTimeout(r,60))
        expect(run,variant).not.toHaveBeenCalled()
        if(variant!=='changed value')expect(stream.frames,variant).toHaveLength(1)
      }
      expect(f.run).not.toHaveBeenCalled()
    }finally{f.panel.dispose()}
  }
})
