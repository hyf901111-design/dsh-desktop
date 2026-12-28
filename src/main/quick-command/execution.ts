import { catalogAppRequest, clientCommands, listAfter, type ClientList, type ClientTarget } from '../../shared/command-navigation'
import { applicationRequest, selectWindow } from '../../../packages/dsh-research-task-runtime/quick-command-observation.js'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { PageChanged, PageControl, resolvePage, type InspectBrowser, type MonitorWindow, type Observation, type Page, type WindowTarget } from './target'
import { clientBrowserInput, clientBrowserRequest, commandWebsite, isContinuation, searchQuery, websiteSearch, websiteSequence, type WebTarget } from './web'
import type { FixedNavigation } from './choice-confirmation'
import type { InterfaceNavigation } from './interface-intent'
import { focusedNavigation } from './voice-intent'
import { sendThenClose, SendThenClose } from './send-then-close'
import type { Rpc } from '../scheduled/task-runner'

type Message = { source?: { rpcId?: string }; content?: Array<{type: string; text?: string}> }
type History = { events: Array<{ event: { type: string; seq: number; data: Message & {
  message?: Message; reason?: { kind?: string }; name?: string
} } }> }
export type RefreshModels = (signal: AbortSignal) => Promise<string>
type CommandInput = {id:string; query?:string; application?:string; follow:boolean; sentAt?:number}

// Reject ambiguous, client-specific speech before the desktop agent can
// act on it. Never guess a missing digit or infer document creation.
function incompleteControl(text: string) {
  const words = text.replace(/\s+/gu,'')
  if (focusedNavigation(text)) return '未确认客户端内的操作，请重新指定页面或控件'
  if (clientCommands(text,true,{list:'projects'})?.some(({target})=>typeof target==='object' && target.kind==='pick'))
    return '请先打开最近项目或搜索结果，再选择其中一项'
  if (/^(?:请|帮我)?(?:点击?|点一下|选择?|打开)编号.{0,4}$/u.test(words))
    return '请重说编号，例如「点击编号三」'
  if (/^(?:新建|创建)[a-z]+空白(?:笔记|演示文稿|表格|看板)[。！!]?$/iu.test(words))
    return '请重说要新建的内容，例如「新建空白演示文稿」'
}
// The client is the default owner. Only an explicit external destination
// may start a desktop session from Odyssey. Never infer it from a UI label,
// an unresolved follow-up, a punctuation error or a document title.
function externalDestination(text:string){
  if(/奥德[赛塞]|客户端|E\s*Work|Odyssey|应用内|侧边栏|面板|页签|工作区|当前页|当前窗口/iu.test(text))return false
  return /^(?:(?:请你?|麻烦你?|帮我|给我|替我|先|然后|再)\s*)*(?:在|用|去|到|通过|打开|切换到|切到|启动|让)?\s*(?:外部(?:应用|窗口|浏览器)|桌面上的?|系统(?:设置|浏览器)|微信|企业微信|微信读书|飞书|钉钉|访达|备忘录|日历|计算器|邮件|预览|Safari|Chrome|Google Chrome|Finder|Keynote|PowerPoint|Excel|Word|Pages|Numbers|Slack|Zoom|Outlook|Telegram|QQ|WPS|Visual Studio Code|VS ?Code)(?![a-z])/iu.test(text)
}

type ActiveCommand = {
  cancel: AbortController; signal: AbortSignal; progress: (label: string) => void
  page?: PageControl; window?: WindowTarget; sessionId: string
  delivery?: SendThenClose
  rejected?: {name:string; count:number}
  inputs: CommandInput[]
  current: number; sending: Promise<void>
}
type Models = { routable?: boolean; current?: { provider: string; model: string; reasoningEffort?: string } | null
  groups: Array<{id: string; models: Array<{id: string; supportsImageInput?: boolean; reasoning?: {efforts: Array<{id:string}>}}>}> }

function claim(active: ActiveCommand, index: number) {
  if (index <= active.current) return
  // Several utterances can be claimed together before the next model step.
  // Only the target survives a handoff, never an actionable old snapshot.
  if (active.page) active.page.invalidate()
  else if (active.inputs.slice(active.current+1,index+1).some(input=>!input.follow)) active.window = undefined
  active.rejected = undefined
  active.current = index
}

export class CommandExecution {
  private workspace?: Promise<string>
  private session?: string
  private recent?: { at: number; page?: Page; window?: WindowTarget; clientBrowser?:boolean; list?:ClientList }
  private running?: ActiveCommand
  private readonly lifetime = new AbortController()

  constructor(private rpc: Rpc, private path: string, private refreshModels?: RefreshModels,
    private openWebsite?: (target: WebTarget, signal: AbortSignal) => Promise<void>,
    private inspectBrowser?: InspectBrowser,
    private navigate?: (app:ClientTarget, signal:AbortSignal, address?:string) => Promise<void>,
    private monitor?:MonitorWindow, readonly clientFocused:()=>boolean=()=>false) {}

  // Warm the workspace while the user speaks. No microphone, model or desktop lease here.
  prepare() {
    if (!this.workspace) {
      const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(10_000)])
      this.workspace = (async () => {
        await mkdir(this.path, { recursive: true, mode: 0o700 })
        const { workspace } = await this.rpc('workspace.create', {path: this.path}, undefined, signal)
        return workspace.workspaceId as string
      })()
      this.workspace.catch(() => { this.workspace = undefined })
    }
    return this.workspace
  }

  dispose() { this.lifetime.abort() }
  clearContext() { this.recent = undefined }

  signalFor(sessionId: string, signal: AbortSignal) {
    if (!this.running || this.running.sessionId !== sessionId) throw Error('当前指令已停止')
    this.running.signal.throwIfAborted()
    return AbortSignal.any([signal, this.running.signal])
  }

  async runTool(sessionId: string, signal: AbortSignal, input: unknown, run: (signal: AbortSignal, input: unknown) => Promise<unknown>) {
    const active = this.running
    const {op, name, commandRpcId} = input as {op:string; name?:string; commandRpcId?:string}
    if (!active) throw Error('当前指令已变化')
    const current = this.signalFor(sessionId, signal)
    current.throwIfAborted()
    // The runtime keeps the old ID until a step actually claims the next
    // utterance. Once claimed, never allow an earlier observation or input.
    if (op === 'call' || commandRpcId) {
      const index = commandRpcId ? active.inputs.findIndex(input => input.id===commandRpcId) : -1
      if (index < active.current) throw Error('当前指令已变化')
      claim(active,index)
    }
    if (op === 'tools') active.progress('正在读取电脑工具')
    // A web element hint is derived only from a freshly verified PageControl
    // observation, never from the tool request or the model.
    const {webControl: _ignored, scrollTarget: _scroll, ...rest} = input as {
      name:string; arguments?:Record<string,unknown>; webControl?:unknown; scrollTarget?:unknown
    }
    // The host owns the voice-only driver selection across every readback.
    const request = rest
    const dispatch = async (call: {name?:string; arguments?:Record<string,unknown>}) => {
      current.throwIfAborted()
      if (commandRpcId && active.inputs[active.current]?.id !== commandRpcId) throw Error('当前指令已变化')
      const args = call.arguments
      if (op==='call' && (['dock','paste','bring_to_front','launch_app','hotkey','select_text','dialog','menu'].includes(call.name ?? '') ||
          (call.name==='app' || call.name==='window') && args?.action!=='list' ||
          args && ('foreground' in args || 'background' in args || 'capture_focus' in args || 'web_focus' in args ||
            'delivery_mode' in args && args.delivery_mode!=='background')))
        throw Error('Siren 仅支持后台操作，请指定可用的窗口')
      return run(current,{...call,agentSessionId:sessionId})
    }
    // Window titles are already returned in the Mac list. The driver
    // rejects "title" as a value for its optional detail selector.
    if (process.platform==='darwin' && op==='call' && name==='window' &&
        request.arguments?.action==='list' && request.arguments.include_window_details==='title') {
      const {include_window_details: _unused, ...list} = request.arguments
      request.arguments = list
    }
    const args = request.arguments
    const application = active.inputs[active.current]?.application
    if (op === 'call') active.progress(name === 'see' ? '正在观察目标窗口' :
      name === 'app' || name === 'window' ? '正在定位窗口' : '正在操作电脑')
    // The Mac driver uses "text" for type, but "value" for set_value.
    // Normalize this one unambiguous spelling before the first dispatch.
    const call: typeof request = process.platform==='darwin' && op==='call' && name==='set_value' &&
      typeof args?.text==='string' && typeof args.on==='string' && typeof args.snapshot==='string' &&
      Object.keys(args).length===3
      ? {...request,arguments:{on:args.on,snapshot:args.snapshot,value:args.text}}
      : request
    const query = active.inputs[active.current]?.query
    const combine = name==='set_value' && call.arguments?.submit_search === true &&
      query && call.arguments.value === query && commandRpcId === active.inputs.at(-1)?.id
    let checked = call
    if (active.delivery && op==='call') {
      try { checked = active.delivery.prepare(call) }
      catch (error) { active.cancel.abort(error); throw error }
    }
    const result = active.page && op==='call'
      ? await (combine
        ? active.page.searchOnce(call,current,dispatch,()=>active.inputs.at(-1)?.id===commandRpcId)
        : active.page.execute(call,current,dispatch)).catch(error=>{
        if (error instanceof PageChanged) active.cancel.abort(error)
        throw error
      })
      : await dispatch(checked).catch(error=>{
        // Invalid input from the planner must not trigger an unlimited series
        // of retries. A fresh observation or a new utterance resets this.
        current.throwIfAborted()
        if (!active.delivery && op==='call' && name && commandRpcId===active.inputs[active.current]?.id) {
          const count = active.rejected?.name===name ? active.rejected.count+1 : 1
          active.rejected = {name,count}
          if (count>=3) active.cancel.abort(Error('同一电脑操作连续被拒绝，已停止，请重新指定目标'))
        }
        throw error
      })
    if (op==='call') active.rejected = undefined
    current.throwIfAborted()
    const shot = result as Observation
    if (active.delivery && op==='call' && (name==='see' || checked.name==='action')) active.delivery.observe(shot)
    if (op==='tools' && active.window && shot?.data) {
      const {pid,windowId} = active.window
      return {...shot,data:{...shot.data, commandTarget:{pid,windowId,web:!!active.page,search:!!query && !!active.page,query:active.page ? query : undefined}}}
    }
    const meta = shot?.data?.metadata
    const receipt = meta?.post_observation?.target_receipt ?? meta?.target_receipt
    if (op==='call' && name==='window' && args?.action==='list' && application && !active.page &&
        typeof args.app==='string' && /^PID:[1-9]\d*$/.test(args.app) &&
        active.inputs[active.current]?.id===commandRpcId && shot?.data?.isError===false && !meta?.used_cache) {
      const pid = Number(args.app.slice(4))
      const text = shot.data.content?.map(part=>part.text).join('\n')
      const windowId = text && Number.isSafeInteger(pid) && selectWindow(text,{name:application,pid})
      active.window = windowId ? {pid,windowId} : undefined
      return {...shot,data:{...shot.data,commandPid:pid,commandWindow:windowId || undefined}}
    }
    if (receipt && shot?.screenshots?.length && !active.page && Number.isSafeInteger(receipt.pid) &&
        Number.isSafeInteger(receipt.window_id) && receipt.pid>0 && receipt.window_id>0)
      active.window = {pid:receipt.pid,windowId:receipt.window_id}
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
      this.rpc('session.rename', {sessionId, title:'Siren beta'}, undefined, signal)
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
    const effort = ['off', 'none', 'minimal', 'low'].find(id => model?.reasoning?.efforts.some(e => e.id === id))
    if (effort && !route.reasoningEffort) await this.rpc('session.selectModel', {
      sessionId, ...route, reasoningEffort: effort, rememberDefault: false
    }, undefined, signal)
    return sessionId
  }

  // Serialize only RPC admission. The agent claims new speech at its next
  // step boundary, without waiting for an answer or releasing the desktop.
  private send(active: ActiveCommand, text: string) {
    const {signal, sessionId} = active
    const id = randomUUID()
    const query = searchQuery(text) ?? (!active.inputs.length && active.page ? websiteSearch(text,active.page.page.site) : undefined)
    const input: CommandInput = {id, query, follow:isContinuation(text),
      application:process.platform==='darwin' ? applicationRequest(text) : undefined}
    active.inputs.push(input)
    active.sending = active.sending.then(async () => {
      if (signal.aborted) return
      input.sentAt = Date.now()
      try {
        await this.rpc('session.prompt', {sessionId, mode:'steer', clientMode:'conversation',
          content:[{type:'text',text}]}, id, AbortSignal.any([signal, AbortSignal.timeout(12_000)]))
      } catch (error) {
        // A lost acknowledgement may already have delivered an input. Never
        // replay it. Reconcile using user/message before reporting success.
        if (!(error instanceof TypeError || error instanceof Error && error.name === 'TimeoutError'))
          active.cancel.abort(error)
      }
    })
  }

  async control(target:InterfaceNavigation | FixedNavigation['target'],signal:AbortSignal){
    signal.throwIfAborted()
    if(!this.navigate||!this.clientFocused())throw Error('当前窗口已切换')
    this.clearContext()
    this.session=undefined
    await this.navigate(target,signal)
    signal.throwIfAborted()
  }

  steer(text: string, preferClient = this.clientFocused()) {
    const active = this.running
    if (!active || active.signal.aborted || clientCommands(text,preferClient) ||
      preferClient || clientBrowserRequest(text) ||
      commandWebsite(text) || websiteSequence(text)) return false
    // A send and close pair needs its own fresh observation and receipt.
    if (active.delivery || process.platform==='darwin' && sendThenClose(text)) return false
    if (active.page && !isContinuation(text)) return false
    this.send(active, text)
    return true
  }

  async run(text: string, stop: AbortSignal, progress: (label: string) => void, ready?: () => void, preferClient = this.clientFocused()) {
    const cancel = new AbortController()
    const signal = AbortSignal.any([stop, cancel.signal, this.lifetime.signal, AbortSignal.timeout(600_000)])
    signal.throwIfAborted()
    const previous = this.recent
    this.recent = undefined
    const lastList = previous?.list && Date.now()-previous.at < 30_000 ? previous.list : undefined
    const local = this.navigate && clientCommands(text, preferClient, lastList)
    if (!local && this.navigate && preferClient) {
      const problem = incompleteControl(text)
      if (problem) throw Error(problem)
    }
    // Windows and Linux shell URL handlers can activate another application.
    // Use the embedded browser for unqualified links on those platforms.
    const embedded = process.platform !== 'darwin' && !/默认浏览器/u.test(text) && commandWebsite(text)
    const browser = !local && this.navigate ? clientBrowserRequest(text) ??
      (embedded ? {address:embedded.url,query:undefined} : undefined) : undefined
    const followBrowser = previous?.clientBrowser && Date.now()-previous.at<180_000
    const input = browser ?? (!local && followBrowser ? clientBrowserInput(text) : undefined)
    if (this.navigate && (local || input)) {
      this.session = undefined
      if (local) {
        for (const step of local) {
          signal.throwIfAborted()
          await this.navigate(step.target,signal)
        }
      } else if (browser) await this.navigate('browser',signal)
      signal.throwIfAborted()
      if (input) {
        await this.navigate('browser',signal,input.address)
        signal.throwIfAborted()
      }
      const lastTarget = local?.at(-1)?.target
      const list = listAfter(lastTarget)
      if (list) this.recent = {at:Date.now(),list}
      else if (lastTarget==='browser' || input) this.recent = {at:Date.now(),clientBrowser:true}
      if (input) return input.query ? '已在客户端浏览器请求搜索「'+input.query+'」' : '已在客户端浏览器请求打开 '+new URL(input.address).hostname
      return local!.map(step=>step.message).join('，')
    }
    const direct = this.openWebsite && commandWebsite(text)
    const website = direct ?? (this.openWebsite && this.inspectBrowser && websiteSequence(text))
    if(!website && (preferClient && !externalDestination(text) || /奥德[赛塞]|客户端内|E\s*Work\s*Odyssey/iu.test(text))){
      this.session=undefined
      const names = preferClient && this.navigate && catalogAppRequest(text)
      if (names && this.navigate && this.clientFocused()) {
        progress('正在核对当前账号的应用')
        await this.navigate({ kind: 'catalog', names }, signal)
        signal.throwIfAborted()
        return '已打开客户端应用'
      }
      throw Error('未确认客户端内的目标，请说出页面、控件或要处理的内容')
    }
    const follow = previous && Date.now()-previous.at<180_000 && isContinuation(text) ? previous : undefined
    let page: PageControl | undefined
    let window = follow?.window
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
      if (direct) {
        this.recent = {page:{site:website},at:Date.now()}
        return '已请求打开 ' + new URL(website.url).hostname
      }
    }
    const destination: Page | undefined = website ? {site:website} : follow?.page
    if (destination && this.inspectBrowser) {
      progress('正在核对网页')
      const opening = !destination.target
      destination.target = await resolvePage(destination,this.inspectBrowser,signal)
      window = destination.target
      page = new PageControl(destination,destination.target,this.inspectBrowser,this.monitor,opening)
    }
    const sessionId = this.session ?? await this.startSession(signal, progress)
    signal.throwIfAborted()
    this.session = sessionId
    const active: ActiveCommand = {sessionId, signal, progress, cancel, page, window,
      delivery: !page && process.platform==='darwin' && sendThenClose(text) ? new SendThenClose() : undefined,
      inputs:[], current:0, sending:Promise.resolve()}
    this.running = active
    let finished = false
    try {
      progress('正在理解指令')
      signal.throwIfAborted()
      this.send(active,text)
      ready?.()
      let cursor = -1, claimed = 0, answer = ''
      for (;;) {
        await active.sending
        signal.throwIfAborted()
        const { events } = await this.rpc<History>('session.history', {sessionId, maxMessages: claimed === active.inputs.length ? 12 : 64},
          undefined, AbortSignal.any([signal, AbortSignal.timeout(8000)]))
        signal.throwIfAborted()
        for (const {event} of events) {
          const {type, data, seq} = event
          if (seq <= cursor) continue
          cursor = seq
          const id = type === 'user/message' && (data.message?.source ?? data.source)?.rpcId
          if (!claimed && id !== active.inputs[0]?.id) continue
          if (id) {
            if (id !== active.inputs[claimed]?.id) throw Error('指令会话发生变化，已停止操作')
            claim(active,claimed)
            claimed++
            answer = ''
          }
          if (type === 'assistant/message') answer = (data.message ?? data).content?.filter(c => c.type === 'text').map(c => c.text).join('\n').trim() || ''
          if (type === 'turn/end') {
            // Speech can arrive between the last step and this history read.
            // It may already have opened a new turn in the same session.
            if (data.reason?.kind !== 'completed') throw Error('操作中断，请检查目标窗口')
            if (claimed < active.inputs.length) continue
            if (active.delivery?.warning) throw Error(active.delivery.warning)
            finished = true
            if (active.window) this.recent = {at:Date.now(),window:active.window,page:page?.page}
            return answer || '本轮结束，请核对目标窗口'
          }
        }
        const sent = active.inputs[claimed]?.sentAt
        if (sent && Date.now() - sent > 30_000) throw Error('未确认指令是否已接收，请核对后再试')
        await delay(260, undefined, {signal})
      }
    } catch (error) {
      if (active.cancel.signal.aborted) throw active.cancel.signal.reason
      throw error
    } finally {
      this.running = undefined
      if (!finished) {
        this.session = undefined
        await this.rpc('session.cancel', {sessionId}, undefined, AbortSignal.timeout(3000)).catch(() => {})
      }
    }
  }
}
