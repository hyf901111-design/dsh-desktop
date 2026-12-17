import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { commandWebsite, type WebTarget } from './web'
import type { Rpc } from '../scheduled/task-runner'

type Message = { source?: { rpcId?: string }; content?: Array<{type: string; text?: string}> }
type History = { events: Array<{ event: { type: string; seq: number; data: Message & {
  message?: Message; reason?: { kind?: string }; name?: string
} } }> }
export type RefreshModels = (signal: AbortSignal) => Promise<string>
type Models = { routable?: boolean; current?: { provider: string; model: string; reasoningEffort?: string } | null
  groups: Array<{id: string; models: Array<{id: string; supportsImageInput?: boolean; reasoning?: {efforts: Array<{id:string}>}}>}> }

export class CommandExecution {
  private workspace?: Promise<string>
  private session?: string
  private running?: { sessionId: string; rpcId: string; signal: AbortSignal; progress: (label: string) => void }
  private readonly lifetime = new AbortController()

  constructor(private rpc: Rpc, private path: string, private refreshModels?: RefreshModels,
    private openWebsite?: (target: WebTarget, signal: AbortSignal) => Promise<void>) {}

  // Warm the workspace while the user speaks. No microphone, model or desktop lease here.
  prepare() {
    if (!this.workspace) {
      const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(10_000)])
      this.workspace = (async () => {
        await mkdir(this.path, { recursive: true, mode: 0o700 })
        const { workspace, created } = await this.rpc('workspace.create', {path: this.path}, undefined, signal)
        if (created) await this.rpc('workspace.rename', {workspaceId: workspace.workspaceId, title: '随声指令'}, undefined, signal)
        return workspace.workspaceId as string
      })()
      this.workspace.catch(() => { this.workspace = undefined })
    }
    return this.workspace
  }

  dispose() { this.lifetime.abort() }

  signalFor(sessionId: string, signal: AbortSignal) {
    if (!this.running || this.running.sessionId !== sessionId) throw Error('随声指令已停止')
    this.running.signal.throwIfAborted()
    return AbortSignal.any([signal, this.running.signal])
  }

  async runTool(sessionId: string, signal: AbortSignal, input: unknown, run: (signal: AbortSignal) => Promise<unknown>) {
    const active = this.running
    const {op, name, commandRpcId} = input as {op:string; name?:string; commandRpcId?:string}
    if (!active || (op === 'call' && commandRpcId !== active.rpcId)) throw Error('随声指令已变化')
    const current = this.signalFor(sessionId, signal)
    current.throwIfAborted()
    if (op === 'tools') active.progress('正在读取电脑工具')
    if (op === 'call') active.progress(name === 'see' ? '正在观察目标窗口' :
      name === 'app' || name === 'window' ? '正在定位窗口' : '正在操作电脑')
    const result = await run(current)
    current.throwIfAborted()
    const shot = result as {data?: {isError?: boolean}; screenshots?: unknown[]}
    if (active === this.running && name === 'see' && shot?.data?.isError === false && shot.screenshots?.length)
      active.progress('正在分析窗口')
    return result
  }

  private async startSession(signal: AbortSignal, progress: (label: string) => void) {
    const sessionId = 'quick-command-' + randomUUID()
    const workspaceId = await this.prepare()
    signal.throwIfAborted()
    const result = await this.rpc('session.create', {workspaceId, sessionId}, undefined, signal)
    if (result.sessionId !== sessionId) throw Error('无法建立独立指令会话')
    let [models] = await Promise.all([
      this.rpc<Models>('session.models', {sessionId}, undefined, signal),
      this.rpc('session.rename', {sessionId, title:'随声指令'}, undefined, signal)
    ])
    // A cold hosted adapter can be registered after session creation. Wait only
    // before submission and keep the original session and model selection.
    if (this.refreshModels && (!models.current || models.routable === false)) {
      progress('正在加载模型，可随时停止')
      const wait = AbortSignal.any([signal, AbortSignal.timeout(20_000)])
      let status
      try {
        for (const ms of [0, 400, 700, 1200, 2200, 3000, 3500, 4000, 4000]) {
          if (ms) await delay(ms, undefined, {signal: wait})
          wait.throwIfAborted()
          status = await this.refreshModels(wait)
          wait.throwIfAborted()
          if (status === 'inactive') break
          models = await this.rpc<Models>('session.models', {sessionId}, undefined, wait)
          if (models.current && models.routable !== false) break
          if (status === 'ready' || status === 'stale') break
        }
      } catch (error) {
        signal.throwIfAborted()
        if (!wait.aborted) throw error
        throw Error('模型列表加载超时，指令未发送')
      }
      if (status === 'unavailable' && (!models.current || models.routable === false))
        throw Error('模型列表暂时无法加载，指令未发送')
    }
    signal.throwIfAborted()
    const route = models.current
    if (!route || models.routable === false) throw Error('请先在对话中选择支持图片的模型')
    const model = models.groups.find(g => g.id === route.provider)?.models.find(m => m.id === route.model)
    if (model?.supportsImageInput === false) throw Error('当前模型不支持图片，请切换到视觉模型')
    // Only this short-lived session uses a faster setting. Keep explicit reasoning preferences.
    const effort = ['low', 'minimal'].find(id => model?.reasoning?.efforts.some(e => e.id === id))
    if (effort && !route.reasoningEffort) await this.rpc('session.selectModel', {
      sessionId, ...route, reasoningEffort: effort, rememberDefault: false
    }, undefined, signal)
    return sessionId
  }

  async run(text: string, stop: AbortSignal, progress: (label: string) => void) {
    const signal = AbortSignal.any([stop, this.lifetime.signal, AbortSignal.timeout(600_000)])
    signal.throwIfAborted()
    const website = this.openWebsite && commandWebsite(text)
    if (website && this.openWebsite) {
      progress('正在打开网页')
      signal.throwIfAborted()
      try {
        await this.openWebsite(website, signal)
      } catch {
        signal.throwIfAborted()
        // The OS may have received the request. Never replay it through the model.
        throw Error('浏览器未确认打开请求，请检查浏览器')
      }
      signal.throwIfAborted()
      return '已请求打开 ' + new URL(website.url).hostname
    }
    const sessionId = this.session ?? await this.startSession(signal, progress)
    signal.throwIfAborted()
    this.session = sessionId
    const rpcId = randomUUID()
    this.running = { sessionId, signal, progress, rpcId }
    let finished = false
    try {
      progress('正在理解指令')
      const started = Date.now()
      signal.throwIfAborted()
      // An uncertain acknowledgement must never replay a click, keystroke or submission.
      try {
        await this.rpc('session.prompt', { sessionId, mode:'queue', clientMode:'conversation',
          content: [{type:'text', text}] }, rpcId, AbortSignal.any([signal, AbortSignal.timeout(12_000)]))
      } catch (error) {
        signal.throwIfAborted()
        if (!(error instanceof TypeError || error instanceof Error && error.name === 'TimeoutError')) throw error
      }
      let first: number | undefined, answer = '', observed = false
      for (;;) {
        signal.throwIfAborted()
        const { events } = await this.rpc<History>('session.history', {sessionId, maxMessages: first === undefined ? 64 : 12},
          undefined, AbortSignal.any([signal, AbortSignal.timeout(8000)]))
        for (const {event} of events) {
          const {type, data, seq} = event
          if (type === 'user/message' && (data.message?.source ?? data.source)?.rpcId === rpcId) first = seq
          if (first === undefined || seq <= first) continue
          if (type === 'user/message' && (data.message?.source ?? data.source)?.rpcId) throw Error('指令会话发生变化，已停止操作')
          if (type === 'tool/call' && data.name === 'computer_use' && !observed) {
            observed = true
          }
          if (type === 'assistant/message') answer = (data.message ?? data).content?.filter(c => c.type === 'text').map(c => c.text).join('\n').trim() || ''
          if (type === 'turn/end') {
            finished = true
            if (data.reason?.kind !== 'completed') throw Error('操作中断，请检查目标窗口或查看「随声指令」记录')
            return answer || '本轮结束，请核对目标窗口'
          }
        }
        if (first === undefined && Date.now() - started > 30_000) throw Error('未确认指令是否已接收，请核对后再试')
        await delay(observed ? 450 : 260, undefined, {signal})
      }
    } finally {
      this.running = undefined
      if (!finished) {
        this.session = undefined
        await this.rpc('session.cancel', {sessionId}, undefined, AbortSignal.timeout(3000)).catch(() => {})
      }
    }
  }
}
