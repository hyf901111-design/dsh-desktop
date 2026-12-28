import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { Input } from 'electron'
import { createResearchVoiceHelper } from './research-voice-helper'
import { registerTrustedMainWindowHandler, type TrustedWindow } from '../ipc-trust'
import type { CommandReader } from './siren-reader'
import { CommandVoice, type CommandAdmission } from './command-voice'
import { CommandQuotation } from './command-quotation'
import type { CommandTranscriber, HostedComposerVoice, OpenHostedVoice } from '../hosted-composer-voice'
import { OnlineCommandPhrase } from './online-command'
import { usesFocusedResearchVoiceShortcut } from '../../shared/research-voice'
import type { ResearchVoiceActiveRequest, ResearchVoiceEvent, ResearchVoiceNativeEvent, ResearchVoiceRequest, ResearchVoiceResult, ResearchVoiceState } from '../../shared/research-voice'

export type ResearchVoiceWindow = TrustedWindow & {
  isFocused(): boolean
  on(event: string, listener: (...args: any[]) => void): unknown
  removeListener(event: string, listener: (...args: any[]) => void): unknown
  webContents: TrustedWindow['webContents'] & {
    isDestroyed(): boolean
    send(channel: string, value: ResearchVoiceEvent): void
    on(event: string, listener: (...args: any[]) => void): unknown
    removeListener(event: string, listener: (...args: any[]) => void): unknown
  }
}

export type ResearchVoiceNative = {
  init(listener: (event: ResearchVoiceNativeEvent) => void): void
  commandKey?(owner: string): boolean
  setEnabled(enabled: boolean): void
  startOnline?(requestId: string): void
  start(requestId: string, locale: string): void
  stop(requestId: string): void
  cancel(requestId: string): void
  dispose(): void
}

type ResearchVoiceOptions = {
  getMainWindow(): ResearchVoiceWindow | undefined
  platform?: NodeJS.Platform
  isPackaged?: boolean
  resourcesPath?: string
  appPath?: string
  locale?: string
  loadNative?(path: string): ResearchVoiceNative
  loadLinux?(root: string): ResearchVoiceNative
  loadWindows?(root: string): ResearchVoiceNative
  cloudAvailable?(): boolean
  commandSession?(): AbortSignal | undefined
  openComposerCloud?: OpenHostedVoice
  createCommandReader?(): CommandReader
}

type ActiveResearch = {
  canStream?: CommandAdmission
  command?: (event: ResearchVoiceEvent, transcribe?: CommandTranscriber) => void
  sessionId: string
  window: ResearchVoiceWindow
  frame: { processId: number; routingId: number }
}
type Capture = ResearchVoiceRequest & {
  nativeRequestId: string
  active: ActiveResearch
  state: ResearchVoiceState
  online?: {session:AbortSignal;open:OpenHostedVoice;stream?:OnlineCommandPhrase;deadline?:ReturnType<typeof setTimeout>}
  commands?: CommandVoice
  quotation?: CommandQuotation
  startedPhrase?: boolean
  sustainedPhrase?: boolean
  detachSession?: () => void
  cloud?: { abort: AbortController; connection?: HostedComposerVoice }
}
const unavailable = (diagnostic?: string): ResearchVoiceResult => ({ ok: false, error: diagnostic || '此设备暂时无法使用语音识别。' })
const invalid = (): ResearchVoiceResult => ({ ok: false, error: '语音请求已失效，请返回当前研究重新开始。' })

// Loading/initialization happens before microphone access; preserve the useful
// failure reason while omitting filesystem paths and require-stack details.
function nativeFailureDiagnostic(stage: 'load' | 'init', error: unknown): string {
  const detail = error instanceof Error ? error.message.split(/\r?\n/, 1)[0] || '未知错误' : '未知错误'
  const message = detail
    .replace(/(['"])(?:\/|[A-Za-z]:\\)[^'"\r\n]*\1/g, '[本地路径]')
    .replace(/\/[^\s()[\]{}'",;:]+/g, '[本地路径]')
    .slice(0, 240)
  const rawCode = (error as { code?: unknown } | null)?.code
  const code = typeof rawCode === 'string' && /^[A-Z0-9_-]{1,64}$/.test(rawCode) ? `${rawCode}：` : ''
  return `语音模块${stage === 'load' ? '加载' : '初始化'}失败：${code}${message || '未知错误'}。`
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && value.trim() === value && !/[\u0000-\u001f]/.test(value)
}
function requestPayload(value: unknown, active: true): value is ResearchVoiceActiveRequest
function requestPayload(value: unknown, active?: false): value is ResearchVoiceRequest
function requestPayload(value: unknown, active = false): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  const keys = active ? ['sessionId', 'active'] : ['sessionId', 'requestId']
  return Object.keys(record).length === 2 && Object.keys(record).every((key) => keys.includes(key)) &&
    validId(record.sessionId) && (active ? typeof record.active === 'boolean' : validId(record.requestId))
}

/** Owns one capture; explicit input dictation survives focus changes without writing audio to disk. */
export class ResearchVoiceController {
  private native?: ResearchVoiceNative
  private unavailable = false
  private nativeFailure?: string
  private disposed = false
  private active?: ActiveResearch
  private composer?: ActiveResearch
  private binding?: { id: string; key: (down: boolean) => void }

  bindCommandKey(key?: (down: boolean) => void) {
    this.binding = undefined
    try {
      if (!key) { this.native?.commandKey?.('off'); return false }
      const id = randomUUID()
      if (this.platform !== 'darwin' || !this.ensureNative()?.commandKey?.(id)) return false
      this.binding = { id, key }
      return true
    } catch { return false }
  }

  get commandCloudAvailable() {
    return this.canCaptureCommands(this.options.commandSession?.())
  }

  private canCaptureCommands(session?: AbortSignal) {
    return this.platform === 'darwin' && !!this.options.openComposerCloud &&
      (this.options.commandSession ? session?.aborted === false : this.options.cloudAvailable?.() === true)
  }

  // Explicitly requested online phrase. This is a separate microphone
  // capability, never an automatic fallback from hands-free listening.
  // No renderer audio, Apple transcription or offline reader is involved.
  startOnlineCommand(value: ResearchVoiceRequest, command: NonNullable<ActiveResearch['command']>): ResearchVoiceResult {
    const window = this.options.getMainWindow()
    const session = this.options.commandSession?.()
    if (!window || window.isDestroyed() || window.webContents.isDestroyed() || this.disposed) return invalid()
    if (this.capture) return { ok:false, error:'其他语音输入正在使用麦克风。' }
    if (!session || !this.canCaptureCommands(session) || !this.options.openComposerCloud)
      return { ok:false, error:'请先登录并连接在线语音服务。' }
    const native = this.ensureNative()
    if (!native?.startOnline) return { ok:false, error:'当前版本不支持纯在线语音，请更新客户端。' }
    this.attachWindow(window)
    const { processId, routingId } = window.webContents.mainFrame
    const active = {sessionId:value.sessionId, window, frame:{processId,routingId}, command}
    const capture: Capture = { ...value, nativeRequestId:'command-online-'+randomUUID(), active, state:'authorizing',
      online:{session,open:this.options.openComposerCloud} }
    const revoke = () => { if (this.capture === capture) this.cancelCapture() }
    session.addEventListener('abort',revoke,{once:true})
    capture.detachSession = () => session.removeEventListener('abort',revoke)
    this.composer = active
    this.capture = capture
    this.updateShortcut()
    if (this.capture !== capture || session.aborted) { revoke(); return invalid() }
    this.send(active,{...value,type:'state',state:'authorizing'})
    if (this.capture !== capture) return invalid()
    this.limitOnlineCapture(capture, 'authorizing')
    try {
      native.startOnline(capture.nativeRequestId)
      return {ok:true,source:'cloud'}
    } catch {
      if (this.capture === capture) this.cancelCapture(false)
      return {ok:false,error:'无法开启在线语音，请检查麦克风权限。'}
    }
  }

  // Neither the permission dialog nor an early cloud final guarantees a
  // terminal native event. Bound both phases independently. Repeated
  // authorizing, audio and level events must not extend either deadline.
  private limitOnlineCapture(capture: Capture, phase: 'authorizing' | 'listening') {
    const { online } = capture
    if (!online) return
    clearTimeout(online.deadline)
    const starting = phase === 'authorizing'
    // Match the existing Mac permission window. Native online recording
    // itself ends by 22 s. Leave three seconds for the final tap to drain.
    online.deadline = setTimeout(() => {
      if (this.capture !== capture || capture.state !== phase) return
      this.endOnline(capture, undefined, starting
        ? '麦克风启动超时，请检查权限后重试。'
        : '没有收到录音结束信号，已停止录音，未执行指令。')
    }, starting ? 60_000 : 25_000)
  }

  private currentOnline(capture: Capture) {
    const session = capture.online?.session
    return this.capture === capture && !!session && !session.aborted &&
      session === this.options.commandSession?.() && this.currentActive(capture.active)
  }

  private endOnline(capture: Capture, text?: string, reason?: string) {
    if (this.capture !== capture) return
    const {active,sessionId,requestId} = capture
    const valid = this.currentOnline(capture)
    this.cancelCapture(false)
    if (!valid || !active.command) return
    const words = text?.trim()
    if (capture.state === 'transcribing' && words && words.length<=2000)
      active.command({type:'final',text:words,sessionId,requestId})
    else active.command({type:'error',sessionId,requestId,code:'online-phrase-incomplete',
      message:reason || (text === undefined?'在线识别中断，未执行指令。':'未收到完整的在线识别结果，请再说一次。')})
  }

  private onlineFrame(capture: Capture, event: ResearchVoiceNativeEvent) {
    const {online,active,sessionId,requestId}=capture
    if (!online || !this.currentOnline(capture)) return this.cancelCapture()
    const send = (event:ResearchVoiceEvent) => this.send(active,event)
    if (event.type==='cancelled') return this.cancelCapture()
    if (event.type==='error') return this.endOnline(capture,undefined,event.message?.slice(0,200))
    if (event.type==='state' && capture.state==='authorizing'){
      if (event.state==='authorizing') return
      if (event.state!=='listening') return this.endOnline(capture)
      capture.state = 'listening'
      this.limitOnlineCapture(capture, 'listening')
      // A resumed utterance may wait for its first socket to close. A
      // navigation or logout in that gap invalidates the next connection.
      const stream = online.stream = new OnlineCommandPhrase(async (signal, receive) => {
        const current = () => !signal.aborted && this.currentOnline(capture)
        if (!current()) return
        return online.open(signal, receive, current)
      })
      stream.partial = text => {
        if (this.currentOnline(capture))
          send({type:'partial',source:'cloud',text:text.slice(0,2000),sessionId,requestId})
      }
      void stream.result.then(text=>this.endOnline(capture,text))
      send({type:'state',state:'listening',sessionId,requestId})
      return
    }
    if (event.type==='level' && Number.isFinite(event.level)){
      send({type:'level',level:Math.max(0,Math.min(1,event.level)),sessionId,requestId})
      return
    }
    const stream = online.stream
    if (!stream || stream.closed || capture.state!=='listening' ||
        event.type!=='command-frame' && event.type!=='command-end') return this.endOnline(capture)
    const packet = event.commandPcm
    if (packet?.byteLength){
      if (!capture.startedPhrase){
        capture.startedPhrase = true
        send({type:'command-onset',sessionId,requestId})
        if (this.capture !== capture) return
      }
    } else if (!capture.startedPhrase || event.type!=='command-end') return this.endOnline(capture)
    const last = event.type==='command-end'
    if (last){
      // The hosted stream owns its own shorter final-response deadline.
      clearTimeout(online.deadline)
      capture.state='transcribing'
      send({type:'state',state:'transcribing',sessionId,requestId})
    }
    if (this.capture === capture) stream.frame(packet,event.quietAfterSample,last)
  }

  /** The main-process command panel owns this capture even when another app has focus. */
  startCommand(value: ResearchVoiceRequest, command: NonNullable<ActiveResearch['command']>,
    canStream?: ActiveResearch['canStream']): ResearchVoiceResult {
    const window = this.options.getMainWindow()
    if (!window || window.isDestroyed() || window.webContents.isDestroyed() || this.disposed) return invalid()
    if (this.capture) return { ok: false, error: '其他语音输入正在使用麦克风。' }
    this.attachWindow(window)
    const { processId, routingId } = window.webContents.mainFrame
    const owner = { sessionId: value.sessionId, window, frame: { processId, routingId }, command, canStream }
    this.composer = owner
    this.updateShortcut()
    return this.beginLocalComposer(value, owner)
  }

  private capture?: Capture
  private attachedWindow?: ResearchVoiceWindow
  private detachWindow?: () => void
  private blurTimer?: ReturnType<typeof setTimeout>

  constructor(private readonly options: ResearchVoiceOptions) {}

  attachWindow(window: ResearchVoiceWindow): void {
    if (this.disposed || this.attachedWindow === window) return
    this.revokeActive()
    this.detachWindow?.()
    this.attachedWindow = window
    // BrowserWindow.webContents throws after the native window is destroyed.
    // Retain the emitter while alive so quit/replacement can remove listeners.
    const webContents = window.webContents
    const focus = () => { this.clearBlurTimer(); this.updateShortcut() }
    const blur = () => {
      this.updateShortcut()
      if (this.capture?.active === this.composer && this.composer) return
      if (this.platform === 'darwin' && this.capture?.state === 'authorizing') this.cancelAfterBlur(60_000)
      else this.cancelCapture()
    }
    const navigation = (_event: unknown, _url: string, _isInPlace: boolean, isMainFrame: boolean) => {
      if (isMainFrame) this.revokeActive()
    }
    const revoke = () => this.revokeActive()
    const beforeInput = (event: { preventDefault(): void }, input: Input) => {
      if (!this.native || this.composer || !this.currentActive(this.active, true)
        || input.isComposing || input.code !== 'KeyV'
        || !input.alt || !input.shift || input.control || input.meta) return
      event.preventDefault()
      if (input.type === 'keyDown' && !input.isAutoRepeat) this.receive({ type: 'toggle' })
    }
    if (usesFocusedResearchVoiceShortcut(this.platform)) webContents.on('before-input-event', beforeInput)
    window.on('focus', focus)
    window.on('blur', blur)
    window.on('closed', revoke)
    webContents.on('did-start-navigation', navigation)
    webContents.on('render-process-gone', revoke)
    this.detachWindow = () => {
      window.removeListener('focus', focus)
      window.removeListener('blur', blur)
      window.removeListener('closed', revoke)
      webContents.removeListener('did-start-navigation', navigation)
      webContents.removeListener('render-process-gone', revoke)
      if (usesFocusedResearchVoiceShortcut(this.platform)) webContents.removeListener('before-input-event', beforeInput)
    }
  }

  setActive(value: unknown): ResearchVoiceResult {
    if (!requestPayload(value, true) || this.disposed) return invalid()
    if (!value.active) {
      // A previous renderer's cleanup must not deactivate its replacement session.
      if (this.active?.sessionId === value.sessionId) this.revokeResearch()
      return { ok: true }
    }
    const window = this.options.getMainWindow()
    if (!window || window.isDestroyed()) return invalid()
    this.attachWindow(window)
    if (this.active?.sessionId !== value.sessionId || !this.currentActive(this.active)) {
      this.revokeResearch()
      const frame = window.webContents.mainFrame
      this.active = { sessionId: value.sessionId, window, frame: { processId: frame.processId, routingId: frame.routingId } }
    }
    if (!this.ensureNative()) { this.active = undefined; return unavailable(this.nativeFailure) }
    this.updateShortcut()
    return { ok: true }
  }

  start(value: unknown): ResearchVoiceResult {
    if (!requestPayload(value) || this.disposed) return invalid()
    if (!this.supportedPlatform) return unavailable()
    if (this.nativeFailure) return unavailable(this.nativeFailure)
    const active = this.active
    if (!this.currentActive(active, true) || active.sessionId !== value.sessionId || this.capture) return invalid()
    return this.beginCapture(value, active)
  }

  /** Temporary input dictation never replaces the research/Fn registration. */
  startComposer(value: unknown): ResearchVoiceResult | Promise<ResearchVoiceResult> {
    if (!requestPayload(value) || this.disposed) return invalid()
    if (!this.supportedPlatform) return unavailable()
    const window = this.options.getMainWindow()
    if (!window || window.isDestroyed() || window.webContents.isDestroyed() || !window.isFocused() || this.capture) return invalid()
    this.attachWindow(window)
    const frame = window.webContents.mainFrame
    const owner = { sessionId: value.sessionId, window, frame: { processId: frame.processId, routingId: frame.routingId } }
    this.composer = owner
    this.updateShortcut()
    if (this.options.cloudAvailable?.() && this.options.openComposerCloud) {
      return this.beginComposerCloud(value, owner, this.options.openComposerCloud)
    }
    return this.beginLocalComposer(value, owner)
  }

  private beginLocalComposer(value: ResearchVoiceRequest, owner: ActiveResearch): ResearchVoiceResult {
    const result = this.beginCapture(value, owner)
    if (!result.ok) this.releaseComposer(owner)
    return result
  }

  private async beginComposerCloud(value: ResearchVoiceRequest, owner: ActiveResearch, open: NonNullable<ResearchVoiceOptions['openComposerCloud']>): Promise<ResearchVoiceResult> {
    const cloud: NonNullable<Capture['cloud']> = { abort: new AbortController() }
    const capture: Capture = { ...value, nativeRequestId: randomUUID(), active: owner, state: 'authorizing', cloud }
    this.capture = capture
    this.send(owner, { ...value, type: 'state', state: 'authorizing' })
    try {
      cloud.connection = await open(cloud.abort.signal, event => this.receive({ ...event, requestId: capture.nativeRequestId }))
    } catch { /* An unavailable backend falls back before microphone capture begins. */ }
    if (this.capture !== capture || !this.currentActive(owner)) {
      cloud.connection?.close()
      return invalid()
    }
    if (cloud.connection) return { ok: true, source: 'cloud' }
    return this.useLocalComposer(value)
  }

  allowsComposerMicrophone(window: ResearchVoiceWindow): boolean {
    const capture = this.capture
    return !!capture?.cloud?.connection && capture.state === 'authorizing' &&
      capture.active === this.composer && capture.active.window === window && this.currentActive(capture.active)
  }

  useLocalComposer(value: unknown): ResearchVoiceResult {
    if (!requestPayload(value)) return invalid()
    const capture = this.capture
    if (!capture?.cloud || capture.state !== 'authorizing' || !this.matchesCapture(value) || !this.currentActive(capture.active)) return invalid()
    this.capture = undefined
    this.closeCloud(capture)
    return this.beginLocalComposer(value, capture.active)
  }

  composerAudio(value: unknown): ResearchVoiceResult {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid()
    const { pcm, level, ...identity } = value as Record<string, unknown>
    if (!requestPayload(identity) || !(pcm instanceof Uint8Array) || pcm.byteLength < 2 || pcm.byteLength > 6400 ||
      pcm.byteLength % 2 || typeof level !== 'number' || !Number.isFinite(level)) return invalid()
    const capture = this.capture
    const connection = capture?.cloud?.connection
    if (!capture || !connection || !this.matchesCapture(identity) || !this.currentActive(capture.active) || capture.state === 'transcribing') return invalid()
    try {
      connection.write(pcm)
      if (capture.state === 'authorizing') this.receive({ type: 'state', state: 'listening', requestId: capture.nativeRequestId })
      this.receive({ type: 'level', level, requestId: capture.nativeRequestId })
      return { ok: true }
    } catch {
      this.receive({ type: 'error', code: 'cloud-asr-failed', message: '云端语音连接已中断，已识别的文字已保留。', requestId: capture.nativeRequestId })
      return { ok: false }
    }
  }

  private beginCapture(value: ResearchVoiceRequest, active: ActiveResearch): ResearchVoiceResult {
    const native = this.ensureNative()
    if (!native) return unavailable(this.nativeFailure)
    // A private native ID prevents late callbacks from matching a reused renderer ID.
    // Bind the native capture to the signed-in session. A brief connection
    // backoff only affects new sockets, not the lifetime of the microphone.
    const session = active.command ? this.options.commandSession?.() : undefined
    const hosted = active.command && this.canCaptureCommands(session)
    const prefix = hosted ? 'command-cloud-' : active.command ? 'command-' : ''
    const capture: Capture = { ...value, nativeRequestId: prefix + randomUUID(), active, state: 'authorizing' }
    if (active.command) capture.quotation = new CommandQuotation()
    if (hosted && this.options.openComposerCloud) {
      if (session) {
        const revoke = () => { if (this.capture === capture) this.cancelCapture() }
        session.addEventListener('abort', revoke, { once: true })
        capture.detachSession = () => session.removeEventListener('abort', revoke)
      }
      capture.commands = new CommandVoice(this.options.openComposerCloud,
        () => this.capture === capture && this.currentActive(active),
        () => this.options.cloudAvailable?.() === true,
        active.canStream ?? (() => false),
        text => this.send(active, { ...value, type:'partial', source:'cloud', text:text.slice(0,12_000) }),
        active.canStream ? this.options.createCommandReader?.() : undefined)
    }
    this.capture = capture
    this.send(active, { ...value, type: 'state', state: 'authorizing' })
    try {
      native.start(capture.nativeRequestId, this.options.locale || 'zh-CN')
      return hosted ? { ok: true, source: 'cloud' } : { ok: true }
    } catch {
      if (this.capture === capture) {
        this.send(active, { ...value, type: 'error', code: 'start-failed', message: '无法开始语音识别，请检查麦克风和语音识别权限后重试。' })
        this.cancelCapture(false)
      }
      return { ok: false, error: '无法开始语音识别，请检查麦克风和语音识别权限后重试。' }
    }
  }

  stop(value: unknown): ResearchVoiceResult {
    if (!requestPayload(value) || !this.matchesCapture(value)) return invalid()
    const capture = this.capture!
    if (!this.currentActive(capture.active, capture.active !== this.composer)) { this.cancelCapture(); return invalid() }
    try {
      if (capture.cloud) {
        if (capture.state === 'transcribing') return { ok: true }
        this.receive({ type: 'state', state: 'transcribing', requestId: capture.nativeRequestId })
        if (!capture.cloud.connection) { this.cancelCapture(); return invalid() }
        capture.cloud.connection.finish()
      } else this.native!.stop(capture.nativeRequestId)
      return { ok: true }
    } catch {
      this.cancelCapture()
      return { ok: false, error: '语音识别未能完成，请重新开始。' }
    }
  }

  cancel(value: unknown): ResearchVoiceResult {
    if (!requestPayload(value) || !this.matchesCapture(value)) return invalid()
    this.cancelCapture()
    return { ok: true }
  }

  dispose(): void {
    if (this.disposed) return
    this.revokeActive()
    this.disposed = true
    this.detachWindow?.()
    this.detachWindow = undefined
    this.attachedWindow = undefined
    try { this.native?.dispose() } catch { /* Shutdown must remain idempotent. */ }
    this.native = undefined
  }

  private get platform(): NodeJS.Platform {
    return this.options.platform ?? process.platform
  }

  private get supportedPlatform(): boolean {
    return this.platform === 'darwin' || usesFocusedResearchVoiceShortcut(this.platform)
  }

  private ensureNative(): ResearchVoiceNative | undefined {
    if (this.disposed || this.unavailable || !this.supportedPlatform) return undefined
    if (this.native) return this.native
    let native: ResearchVoiceNative | undefined
    let stage: 'load' | 'init' = 'load'
    try {
      const root = this.options.isPackaged
        ? this.options.resourcesPath || process.resourcesPath
        : join(this.options.appPath || process.cwd(), 'build')
      const platform = this.platform
      if (usesFocusedResearchVoiceShortcut(platform)) {
        const windows = platform === 'win32'
        const resource = windows ? 'windows-research-voice' : 'linux-research-voice'
        const directory = this.options.isPackaged ? join(root, resource) : join(root, 'native', resource)
        const load = windows ? this.options.loadWindows : this.options.loadLinux
        native = load ? load(directory) : createResearchVoiceHelper(directory, platform)
      } else {
        const load = this.options.loadNative || createRequire(import.meta.url)
        native = load(join(root, 'native', 'research-voice.node')) as ResearchVoiceNative
      }
      if (!['init', 'setEnabled', 'start', 'stop', 'cancel', 'dispose'].every((key) => typeof native?.[key as keyof ResearchVoiceNative] === 'function')) throw new Error('Invalid native module')
      stage = 'init'
      native.init((event) => this.receive(event))
      this.native = native
      return native
    } catch (error) {
      try { native?.dispose() } catch { /* No native diagnostic contains user input. */ }
      this.nativeFailure = nativeFailureDiagnostic(stage, error)
      this.unavailable = true
      return undefined
    }
  }

  private currentActive(active: ActiveResearch | undefined, focused = false): active is ActiveResearch {
    if (!active || this.disposed || this.active !== active && this.composer !== active || this.options.getMainWindow() !== active.window) return false
    const window = active.window
    if (window.isDestroyed() || window.webContents.isDestroyed()) return false
    const frame = window.webContents.mainFrame
    return frame.processId === active.frame.processId && frame.routingId === active.frame.routingId && (!focused || window.isFocused())
  }

  private matchesCapture(value: ResearchVoiceRequest): boolean {
    return !!this.capture && this.capture.sessionId === value.sessionId && this.capture.requestId === value.requestId
  }

  private receive(event: ResearchVoiceNativeEvent): void {
    if (!event || this.disposed) return
    if (event.type === 'command-down' || event.type === 'command-up') {
      if (this.binding?.id === event.requestId) this.binding.key(event.type === 'command-down')
      return
    }
    if (event.type === 'toggle' || event.type === 'hold-start' || event.type === 'finish') {
      if (this.composer) return
      if (this.currentActive(this.active, true)) this.send(this.active, { type: event.type, sessionId: this.active.sessionId })
      return
    }
    const capture = this.capture
    if (!capture || event.requestId !== capture.nativeRequestId) return
    if (capture.online) return this.onlineFrame(capture,event)
    if (!this.currentActive(capture.active)) return
    const identity = { sessionId: capture.sessionId, requestId: capture.requestId }
    const quote = capture.quotation
    // A short lead can hold an outstanding result, nothing else. In
    // particular it cannot start a stream, advance a quotation or send
    // a renderer event. The normal first eligible frame still follows.
    if (event.type === 'command-lead') {
      if (!capture.startedPhrase && capture.state === 'listening')
        capture.active.command?.({ ...identity, type: 'command-lead' })
      return
    }
    // Only native frames from an eligible voice segment can signal a
    // new phrase. The volume meter alone cannot create a hold.
    if (event.type === 'command-frame' && capture.active.command && capture.state === 'listening' &&
        event.commandPcm?.length) {
      if (!capture.startedPhrase) {
        capture.startedPhrase = true
        quote?.onset()
        capture.active.command({ ...identity, type:'command-onset' })
      }
      if (event.sustainedSpeech === true && !capture.sustainedPhrase) {
        capture.sustainedPhrase = true
        capture.active.command({ ...identity, type:'command-sustained' })
      }
    }
    if (event.type === 'input-stalled') quote?.interrupted()
    if (event.type === 'utterance' || event.type === 'input-incomplete' || event.type === 'input-stalled') {
      capture.startedPhrase = false
      capture.sustainedPhrase = false
    }
    if (event.type === 'command-reset' && quote) {
      if (typeof event.witness === 'string') quote.observe(event.witness)
      if (typeof event.peer === 'string' && !quote.held) quote.observe(event.peer)
    }
    if (event.type === 'input-incomplete' && quote?.finish(event.reviewText ?? '')) {
      capture.state = 'listening'
      capture.commands?.reset()
      this.send(capture.active, { ...identity, type:'utterance', text:'', quoted:true })
      return
    }
    // The native recognizer reports a clipped question as incomplete
    // if the end-of-speech text loses its question mark. Keep it private
    // unless the same document read was proved before the pause. detach
    // must still confirm that read independently with the signed-in ASR.
    if (event.type === 'input-incomplete' && capture.active.command && capture.state === 'transcribing' &&
        typeof event.reviewText === 'string' && capture.commands?.matchesInspection(event.reviewText)) {
      event = {type: 'utterance', requestId: event.requestId, text: event.reviewText}
    }
    if (event.type === 'command-frame' || event.type === 'command-end' || event.type === 'command-reset') {
      if (quote?.held) {
        if (event.type === 'command-reset') capture.commands?.reset(true)
        return
      }
      if (event.type === 'command-reset') {
        if (capture.state === 'listening' && event.witness && typeof event.peer === 'string')
          capture.commands?.review(event.witness, event.peer, event.reviewTail)
        else capture.commands?.reset(true)
      } else if (capture.state === 'listening')
        capture.commands?.frame(event.commandPcm, event.type === 'command-end', event.quietAfterSample)
      return
    }
    if (event.type === 'state') {
      if (!['authorizing', 'listening', 'transcribing'].includes(event.state)) return
      const wasAuthorizing = capture.state === 'authorizing'
      capture.state = event.state
      if (wasAuthorizing && event.state === 'listening' && capture.active.canStream) capture.commands?.prepare()
      // The permission sheet may release focus just before its completion callback.
      if (wasAuthorizing && event.state !== 'authorizing' && capture.active !== this.composer && !capture.active.window.isFocused()) this.cancelAfterBlur(1_000)
      this.send(capture.active, { ...identity, type: 'state', state: event.state })
    } else if (event.type === 'partial' && typeof event.text === 'string') {
      if (quote?.observe(event.text)) capture.commands?.reset(true)
      if (quote?.held || !capture.commands?.partial(event.text)) this.send(capture.active, { ...identity, type: 'partial', text: event.text.slice(0, 12_000) })
    } else if ((event.type === 'input-stalled' || event.type === 'input-restored' || event.type === 'input-incomplete') && capture.active.command) {
      // Only this phrase is incomplete. Earlier detached finals can still arrive.
      if (event.type === 'input-incomplete') {
        capture.state = 'listening'
        capture.commands?.reset()
      } else capture.commands?.dispose()
      this.send(capture.active, { ...identity, type: event.type })
    } else if (event.type === 'level' && Number.isFinite(event.level)) {
      this.send(capture.active, { ...identity, type: 'level', level: Math.max(0, Math.min(1, event.level)) })
    } else if (event.type === 'utterance' && capture.active.command && capture.state === 'transcribing' && typeof event.text === 'string') {
      capture.state = 'listening'
      const utterance = { ...identity, type: 'utterance' as const, text: event.text.trim().slice(0, 12_000),
        ...(typeof event.continuationMs === 'number' && event.continuationMs > 0 && event.continuationMs <= 360 &&
          {continuationMs:event.continuationMs}),
        ...(event.clearSpeech === true && {clearSpeech:true}) }
      if (quote?.finish(utterance.text)) {
        capture.commands?.reset()
        this.send(capture.active, { ...utterance, quoted:true })
        return
      }
      // Neither PCM nor the authenticated socket can reach a renderer.
      const read = capture.commands?.detach(utterance.text, event.commandPcm)
      if (read) {
        let used = false
        const consume: CommandTranscriber = (signal, pending) => {
          if (used || this.capture !== capture || !this.currentActive(capture.active)) return Promise.resolve('')
          used = true
          return read(signal, pending)
        }
        if (read.localRevision) consume.localRevision = read.localRevision
        if (read.rowConfirmed) consume.rowConfirmed = (device, hosted) =>
          used && this.capture === capture && this.currentActive(capture.active) && read.rowConfirmed!(device,hosted)
        if (read.headerConfirmed) consume.headerConfirmed = (device, hosted) =>
          used && this.capture === capture && this.currentActive(capture.active) && read.headerConfirmed!(device,hosted)
        if (read.pixelsConfirmed) consume.pixelsConfirmed = (device, hosted) =>
          used && this.capture === capture && this.currentActive(capture.active) && read.pixelsConfirmed!(device,hosted)
        if (read.amountConflict) consume.amountConflict = signal => {
          if (!used || this.capture !== capture || !this.currentActive(capture.active)) return Promise.resolve(false)
          return read.amountConflict!(signal)
        }
        if (read.confirmSidebar) consume.confirmSidebar = (hosted, signal) => {
          if (!used || this.capture !== capture || !this.currentActive(capture.active)) return Promise.resolve(false)
          return read.confirmSidebar!(hosted, signal)
        }
        if (read.matchSearch) consume.matchSearch = (device, hosted, signal) => {
          if (!used || this.capture !== capture || !this.currentActive(capture.active)) return Promise.resolve(undefined)
          return read.matchSearch!(device, hosted, signal)
        }
        if (read.confirmChoice) consume.confirmChoice = (words, signal, visibleLabel) => {
          if (!used || this.capture !== capture || !this.currentActive(capture.active)) return Promise.resolve(false)
          return read.confirmChoice!(words, signal, visibleLabel)
        }
        consume.discard = () => {
          if (used) return
          used = true
          void read(AbortSignal.abort())
        }
        capture.active.command(utterance, consume)
      } else this.send(capture.active, utterance)
    } else if (event.type === 'final' && typeof event.text === 'string') {
      this.capture = undefined
      this.closeCloud(capture)
      this.clearBlurTimer()
      if (!this.currentActive(capture.active, capture.active !== this.composer)) {
        this.send(capture.active, { ...identity, type: 'cancelled' })
        this.releaseComposer(capture.active)
        return
      }
      const text = quote?.finish(event.text) ? '' : event.text.trim().slice(0, 12_000)
      this.send(capture.active, text
        ? { ...identity, type: 'final', text }
        : { ...identity, type: 'error', code: 'empty-input', message: '没有识别到语音，请再试一次。' })
      this.releaseComposer(capture.active)
    } else if (event.type === 'error' || event.type === 'cancelled') {
      this.capture = undefined
      this.closeCloud(capture)
      this.clearBlurTimer()
      this.send(capture.active, event.type === 'cancelled'
        ? { ...identity, type: 'cancelled' }
        : { ...identity, type: 'error', code: String(event.code || 'recognition-failed').slice(0, 80), message: String(event.message || '语音识别失败，请重试。').slice(0, 512) })
      this.releaseComposer(capture.active)
    }
  }

  private send(active: ActiveResearch, event: ResearchVoiceEvent): void {
    if (!this.currentActive(active)) return
    if (active.command) return active.command(event)
    try { active.window.webContents.send('research:voice:event', event) } catch { /* A destroyed renderer cannot own a result. */ }
  }

  private closeCloud(capture: Capture): void {
    capture.detachSession?.()
    clearTimeout(capture.online?.deadline)
    capture.online?.stream?.cancel()
    capture.commands?.dispose()
    capture.cloud?.abort.abort()
    try { capture.cloud?.connection?.close() } catch { /* The capture is already revoked. */ }
  }

  private cancelCapture(notify = true): void {
    const capture = this.capture
    this.capture = undefined
    this.clearBlurTimer()
    if (!capture) return
    // Revoke first: native cancellation can synchronously emit a terminal callback.
    try {
      this.closeCloud(capture)
      if (!capture.cloud) this.native?.cancel(capture.nativeRequestId)
    } catch { /* Ownership is already revoked. */ }
    if (notify) this.send(capture.active, { type: 'cancelled', sessionId: capture.sessionId, requestId: capture.requestId })
    this.releaseComposer(capture.active)
  }

  private releaseComposer(active: ActiveResearch): void {
    if (this.composer !== active) return
    this.composer = undefined
    this.updateShortcut()
  }

  private revokeResearch(): void {
    if (this.capture?.active === this.active) this.cancelCapture()
    this.active = undefined
    this.updateShortcut()
  }

  private revokeActive(): void {
    this.cancelCapture()
    this.active = undefined
    this.composer = undefined
    this.updateShortcut()
  }

  private updateShortcut(): void {
    try { this.native?.setEnabled(!this.composer && this.currentActive(this.active, true)) } catch { this.cancelCapture() }
  }

  private clearBlurTimer(): void {
    if (this.blurTimer) clearTimeout(this.blurTimer)
    this.blurTimer = undefined
  }

  private cancelAfterBlur(delay: number): void {
    this.clearBlurTimer()
    this.blurTimer = setTimeout(() => {
      this.blurTimer = undefined
      if (this.capture && this.capture.active !== this.composer && !this.capture.active.window.isFocused()) this.cancelCapture()
    }, delay)
    this.blurTimer.unref?.()
  }
}

type ResearchVoiceIpcMain = {
  removeHandler(channel: string): void
  handle(channel: string, handler: (event: any, value: unknown) => unknown): unknown
}

export function registerResearchVoiceHandlers(options: {
  ipcMain: ResearchVoiceIpcMain
  getMainWindow(): TrustedWindow | undefined
  controller: ResearchVoiceController
}): () => void {
  const actions = { 'set-active': 'setActive', start: 'start', 'start-composer': 'startComposer', 'start-composer-local': 'useLocalComposer', 'composer-audio': 'composerAudio', stop: 'stop', cancel: 'cancel' } as const
  const channels = Object.entries(actions).map(([action, method]) => {
    const channel = `research:voice:${action}`
    options.ipcMain.removeHandler(channel)
    registerTrustedMainWindowHandler(options.ipcMain, channel, options.getMainWindow, (_event, value: unknown) => options.controller[method](value))
    return channel
  })
  return () => { for (const channel of channels) options.ipcMain.removeHandler(channel) }
}
