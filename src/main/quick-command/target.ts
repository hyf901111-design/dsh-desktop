import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import type { WebTarget } from './web'

export type WindowTarget = { pid: number; windowId: number }
export type MonitorWindow = (target:WindowTarget, signal:AbortSignal) => {
  read(): {stopped:boolean; last:number} | undefined
  close(): void
} | undefined
export type BrowserTarget = WindowTarget & { document: string }
export type InspectBrowser = (request: {bundle?: string}) => Promise<BrowserTarget | undefined>
export type Page = { site: WebTarget; target?: BrowserTarget; results?: { query:string; signature:string } }
export type Observation = {
  data?: { isError?:boolean; content?: {type?:string; text?:string}[]; metadata?: {
    target_receipt?: {pid:number; window_id:number}
    coordinate_context?: {reference_id?:string}
    used_cache?:boolean
    post_observation?: {used_cache?:boolean; target_receipt?: {pid:number; window_id:number}; coordinate_context?: {reference_id?:string}}
    mutation_dispatched?:boolean
    effect?:string
    commandSearchDispatched?:boolean
    commandPageChanged?:boolean
    commandResultIds?:string[]
    commandClick?:{on:string; snapshot:string}
    commandReadback?:boolean
  }}
  screenshots?: unknown[]
}
export class PageChanged extends Error {}
const observationArgs = ({pid,windowId}: WindowTarget) =>
  ({app_target:'PID:'+pid, window_id:windowId, fresh:true, max_depth:30, max_elements:240})
const changed = '网页或窗口已切换，已停止操作。请切回目标页再继续。'
// Carry only a digest across utterances, never the observed page or field values.
const unconfirmed = new WeakMap<Page,{signature:string; on:string; name:string; until:number}>()

function matches(url: URL, requested: URL) {
  const host = (value: URL) => value.hostname.replace(/^www\./i,'')
  return host(url) === host(requested) && url.port === requested.port &&
    (url.protocol === requested.protocol || requested.protocol === 'http:' && url.protocol === 'https:') &&
    !url.username && !url.password && (requested.pathname === '/' || url.pathname === requested.pathname) &&
    (!requested.search || url.search === requested.search) && (!requested.hash || url.hash === requested.hash)
}

function sameOrigin(from:string, to:string) {
  const source=URL.parse(from), destination=URL.parse(to)
  return source?.protocol==='https:' && source.origin===destination?.origin &&
    !destination.username && !destination.password
}

// Only the host sees the browser URL. A model cannot supply its own window
// identity or select another tab after the user gives a follow-up command.
export async function resolvePage(page: Page, inspect: InspectBrowser, signal: AbortSignal) {
  const expected = new URL(page.site.url)
  const deadline = Date.now()+4500
  do {
    signal.throwIfAborted()
    const live = await inspect({bundle:page.site.bundle})
    signal.throwIfAborted()
    if (page.target) {
      if (!live || page.target.pid!==live.pid || page.target.windowId!==live.windowId ||
          page.target.document!==live.document) throw new PageChanged(changed)
      return live
    }
    const url = live && URL.parse(live.document)
    if (live && url && matches(url,expected)) return live
    await delay(120,undefined,{signal})
  } while (Date.now()<deadline)
  throw Error('未能确认浏览器中的目标网页，已停止操作')
}

type WebControl = { role:string; label:string; frame:string }
type Call = {
  scrollTarget?: BrowserTarget & {bundle?: string}
  webControl?: BrowserTarget & WebControl & {bundle?:string; on:string}
  name?: string
  arguments?: Record<string,unknown>
}

// The current command owns one exact browser window, and one fresh
// observation at a time. Consume the snapshot before dispatch, even on error.
export class PageControl {
  private snapshot?: string
  private busy = false
  private failures = 0
  private area?: string
  private controls = new Set<string>()
  private visible = new Map<string,WebControl>()
  private search?: {field:string; button:string; value:string; label:string}
  private lastPage?: string
  constructor(readonly page: Page, readonly target: BrowserTarget, private inspect: InspectBrowser,
    private monitor?: MonitorWindow, private opening=false) {}

  invalidate() {
    this.snapshot = undefined
    this.search = undefined
    this.visible.clear()
  }

  // One model decision, two separately validated driver actions. An unknown
  // delivery or any change in form identity leaves the second action to review.
  async searchOnce(call: Call, signal: AbortSignal, run: (input: Call) => Promise<unknown>, stillCurrent: () => boolean) {
    const form = this.search
    const args = call.arguments
    if (!form || form.value || args?.on !== form.field || typeof args.value !== 'string')
      throw Error('搜索框不唯一或已有内容，未输入，请重新核对页面')
    const result = await this.execute({...call,name:'set_value'},signal,run) as Observation
    signal.throwIfAborted()
    const after = this.search
    const checked = result.data?.isError===false || result.data?.metadata?.commandReadback===true
    if (!stillCurrent() || !this.snapshot || this.snapshot===args.snapshot || !checked ||
        !result.data?.metadata?.mutation_dispatched || !after || form.label !== after.label ||
        after.value !== args.value || form.field !== after.field || form.button !== after.button) return result
    const pressed = await this.execute({...call,name:'action',arguments:{
      snapshot:this.snapshot,on:after.button,action:'AXPress'
    }},signal,run) as Observation
    if (pressed.data?.metadata?.commandPageChanged && this.lastPage && stillCurrent())
      this.page.results = {query:args.value, signature:this.lastPage}
    return {...pressed,data:{...pressed.data,metadata:{...pressed.data?.metadata,
      commandSearchDispatched:pressed.data?.metadata?.mutation_dispatched===true},content:[
      {type:'text',text:'已核对输入并尝试单击搜索一次，请核对最新页面，勿重复提交。'},...pressed.data?.content??[]
    ]}}
  }

  async execute(call: Call, signal: AbortSignal, run: (input: Call) => Promise<unknown>) {
    if (this.busy) throw Error('上一步还未完成，请等待最新观察')
    this.busy = true
    let frames: ReturnType<MonitorWindow>
    try {
      const {pid,windowId} = this.target
      const args = call.arguments ?? {}
      const {name} = call
      // A just-opened home page may redirect before its first observation.
      // Never transfer a previous snapshot, query URL or follow-up to a new page.
      let landing = this.opening && name==='see' && this.target.document===this.page.site.url &&
        new URL(this.page.site.url).origin+'/'===this.target.document
      this.opening=false
      if (!landing) await resolvePage(this.page,this.inspect,signal)
      else {
        signal.throwIfAborted()
        const initial=await this.inspect({bundle:this.page.site.bundle})
        signal.throwIfAborted()
        if (!initial || initial.pid!==pid || initial.windowId!==windowId || !sameOrigin(this.target.document,initial.document))
          throw new PageChanged(changed)
        landing=initial.document===this.target.document
        this.target.document=initial.document
      }
      let next: Call
      let click: {on:string; snapshot:string} | undefined
      if (name==='see') {
        next = {...call, arguments:observationArgs(this.target)}
      } else {
        if (!this.snapshot || args.snapshot!==this.snapshot) throw Error('请使用最新观察的 snapshot，必要时重新 see，勿重复输入')
        const on = typeof args.on==='string' && this.controls.has(args.on) ? args.on : undefined
        const snapshot = this.snapshot
        if (on && (name==='click' || name==='action' && args.action==='AXPress') &&
            !args.double && !args.triple && !args.right && !args.middle && !args.modifiers) {
          // A generic click may escalate through several delivery paths.
          // Invoke a single accessibility action and inspect the new state.
          click = {on,snapshot}
          next = {...call,name:'action',arguments:{...click,action:'AXPress'}}
        } else if (name==='set_value' && on && typeof args.value==='string') {
          next = {...call,arguments:{on,snapshot,value:args.value}}
        } else if (this.area && (name==='scroll' && ['up','down','left','right'].includes(String(args.direction)) ||
                   name==='press' && /^page(up|down)$/i.test(String(args.key)))) {
          const direction = name==='scroll' ? args.direction : String(args.key).slice(4).toLowerCase()
          next = {...call, name:'scroll', scrollTarget:{...this.target,bundle:this.page.site.bundle},
            arguments:{snapshot,on:on ?? this.area,direction,amount:args.amount ?? 5}}
        } else if (name==='press' && /^(?:return|enter|tab|escape|down|up)$/i.test(String(args.key))) {
          next = {...call,arguments:{snapshot,pid,window_id:windowId,key:args.key}}
        } else throw Error('仅使用当前网页新观察中的元素编号，输入用 set_value，单击用 action AXPress')
        const item = on && this.visible.get(on)
        if (on && item && (next.name==='action' && (item.role==='AXLink' || this.search?.button===on) ||
            next.name==='set_value' && this.search?.field===on && this.search.value==='' &&
            typeof args.value==='string' && /^[\p{L}\p{N} _-]{1,120}$/u.test(args.value))) {
          next.webControl = {...this.target,bundle:this.page.site.bundle,on,...item}
        }
      }
      const pendingInput = unconfirmed.get(this.page)
      if (pendingInput && pendingInput.until>Date.now() && pendingInput.signature===this.lastPage &&
          pendingInput.name===next.name && pendingInput.on===next.arguments?.on)
        throw new PageChanged('网页还未确认上次操作，为避免重复已停止。请检查页面后再继续。')
      if (next.name!=='see') this.page.results = undefined
      this.invalidate()
      signal.throwIfAborted()
      // Only a validated action in the pinned browser may start a stream.
      // It runs alongside driver input, never during speech or model wait.
      const started = Date.now()
      if (next.name==='action' || next.name==='press') frames = this.monitor?.(this.target,signal)
      const result = await run(next) as Observation
      signal.throwIfAborted()
      const dispatched = result.data?.metadata?.mutation_dispatched
      const unverified = result.data?.isError || result.data?.metadata?.effect==='unverified'
      const navigation = dispatched && (next.name==='action' || next.name==='press')
      const read = async () => {
        const live = await this.inspect({bundle:this.page.site.bundle})
        signal.throwIfAborted()
        if (live && (live.pid!==pid || live.windowId!==windowId || !/^https?:\/\//i.test(live.document))) throw new PageChanged(changed)
        return live
      }
      let live = await read()
      const pending = !result.data?.content?.some(c=>c.text?.includes('AXWebArea ('))
      let unchanged = false
      if (navigation) {
        // A click can return before the browser commits navigation. Wait for
        // the document to settle; a fresh read is safe, a second click isn't.
        const body = result.data?.content?.map(c=>c.text).join('\n') ?? ''
        const page = !pending && result.screenshots?.length && pageElements(body)
        const changedControls = page && page.area && page.controls.size && this.lastPage &&
          this.lastPage !== page.signature
        unchanged = !changedControls && !!unverified
        // A native AXPress can finish before the previous document has even
        // begun unloading. Keep watching that window until navigation settles.
        const attempts = pending || (next.webControl && unchanged) ? 9 : 3
        for (let i=0;i<attempts;i++) {
          const frame = frames?.read()
          if (frame?.stopped) throw new PageChanged('系统已停止共享，已停止网页操作')
          const changedFrame = !!changedControls && !!frame && frame.last > started
          await delay(changedFrame ? 100 : 150,undefined,{signal})
          const previous = live
          live = await read()
          const update = frames?.read()
          if (update?.stopped) throw new PageChanged('系统已停止共享，已停止网页操作')
          // Animated sites can render continuously. Require a completed
          // frame after dispatch, changed page controls and two consistent
          // URL reads, without waiting for animations to stop.
          const settled = changedFrame && !!update && update.last >= frame.last
          if (live && previous?.document===live.document && (settled || live.document!==this.target.document)) break
        }
      }
      if (!live) throw new PageChanged(changed)
      let changedPage = live.document!==this.target.document
      if (changedPage && !navigation && !(landing && sameOrigin(this.target.document,live.document))) throw new PageChanged(changed)
      this.target.document=live.document
      let observed = result
      const needsRead = next.name==='set_value' && dispatched && result.data?.isError
      const observe = async () => {
        const fresh=await run({...call,name:'see',arguments:observationArgs(this.target)}) as Observation
        signal.throwIfAborted()
        const receipt=fresh.data?.metadata?.target_receipt
        if (fresh.screenshots?.length && (receipt?.pid!==pid || receipt.window_id!==windowId)) throw new PageChanged(changed)
        return fresh
      }
      if (landing && changedPage) {
        observed=await observe()
        await resolvePage(this.page,this.inspect,signal)
      } else if (needsRead || navigation && (changedPage || !result.screenshots?.length || pending || unchanged)) {
        let fresh = await observe()
        // A new window title (or just the toolbar) can appear before the
        // browser updates AXDocument. These are wait hints only. Never trust
        // a URL from page text or repeat the click that started navigation.
        const title=(shot:Observation)=>/^Window: (.+)$/m.exec(shot.data?.content?.[0]?.text ?? '')?.[1]
        const loading=!fresh.data?.content?.some(c=>c.text?.includes('AXWebArea ('))
        const stale=!changedPage && title(result) && title(fresh) && title(result)!==title(fresh)
        if (navigation && fresh.screenshots?.length && (loading || stale)) {
          for (let i=0;i<12;i++) {
            await delay(100,undefined,{signal})
            const current=await read()
            if (!current || frames?.read()?.stopped) throw new PageChanged(changed)
            if (current.document===this.target.document) continue
            if (!sameOrigin(this.target.document,current.document)) throw new PageChanged(changed)
            this.target.document=current.document
            changedPage=true
            break
          }
          if (loading || changedPage) fresh=await observe()
        }
        await resolvePage(this.page,this.inspect,signal)
        const commandReadback = fresh.data?.isError===false && !!fresh.screenshots?.length &&
          !fresh.data.metadata?.used_cache
        observed = {...fresh, data:{...fresh.data, isError:result.data?.isError, metadata:{...fresh.data?.metadata,
          mutation_dispatched:true,commandReadback},
          content:[{text:'上一步已投递，以下是刷新后的页面，请核对结果，不要重复操作。'},...fresh.data?.content??[]]}}
      }
      if (observed.screenshots?.length) {
        const meta = observed.data?.metadata
        const receipt = meta?.post_observation?.target_receipt ?? meta?.target_receipt
        if (receipt?.pid!==pid || receipt.window_id!==windowId) throw new PageChanged(changed)
        const text = observed.data?.content?.map(v=>v.text).join('\n') ?? ''
        this.snapshot = /^Snapshot ID: (ps1_\w+)$/m.exec(text)?.[1]
        const results = this.page.results
        const page = pageElements(text,results?.query)
        if (results && results.signature!==page.signature) this.page.results = undefined
        const updated = !!navigation && (observed===result || meta?.commandReadback) && !!page.area && !!page.signature && !!this.lastPage &&
          (changedPage || this.lastPage !== page.signature) && !(meta?.post_observation ?? meta)?.used_cache
        if (this.lastPage && page.signature===this.lastPage && dispatched && unverified &&
            typeof next.arguments?.on==='string' && (next.name==='action' || next.name==='set_value')) {
          unconfirmed.set(this.page,{signature:this.lastPage,on:next.arguments.on,name:next.name,until:Date.now()+30_000})
        } else if (unconfirmed.get(this.page)?.signature!==page.signature) unconfirmed.delete(this.page)
        this.area = page.area
        this.lastPage = page.signature
        this.controls = page.controls
        this.search = (meta?.post_observation ?? meta)?.used_cache ? undefined : page.search
        const capture = meta?.post_observation ?? meta
        if (this.snapshot && capture?.coordinate_context?.reference_id===this.snapshot &&
            !capture.used_cache && this.target.document.startsWith('https://')) this.visible = page.visibleControls
        observed = {...observed,data:{...observed.data,metadata:{...meta,commandPageChanged:updated,
          commandResultIds:this.page.results ? page.resultIds : undefined,
          commandClick:dispatched ? click : undefined},
          content:[{type:'text',text:page.text}]}}
      }
      this.failures = 0
      return observed
    } catch (error) {
      if (error instanceof PageChanged || ++this.failures < 3) throw error
      throw new PageChanged('连续操作未能定位目标，已停止，未重发操作')
    } finally { frames?.close(); this.busy=false }
  }
}

type PageRow = {id:string; role:string; label:string; x:number; y:number; height:number; clipped:boolean}

// Only a single, fully visible column of matching results beneath a real
// heading has a reliable ordinal. Accessibility IDs and AX role order don't.
function orderedResults(rows:PageRow[], controls:Set<string>, query:string) {
  const headings = rows.filter(r=>r.role==='AXHeading' && /^(?:搜索结果|检索结果|查询结果|Search results)$/i.test(r.label))
  const heading = headings[0]
  if (!heading || heading.clipped || headings.length!==1) return
  const list = rows.filter(r=>r.y>=heading.y+heading.height && r.role!=='AXWebArea').sort((a,b)=>a.y-b.y)
  const first = list[0]
  if (!first || !['AXButton','AXLink'].includes(first.role) || list.length<2 ||
      new Set(list.map(r=>r.label)).size!==list.length) return
  for (const [i,row] of list.entries()) {
    const prev = list[i-1]
    if (row.clipped || row.role!==first.role || !controls.has(row.id) ||
        Math.abs(row.x-first.x)>3 || Math.abs(row.height-first.height)>3 ||
        prev && row.y<prev.y+prev.height || !row.label.includes(query) ||
        /广告|推广|赞助|更多|筛选|排序|sponsored|advert/i.test(row.label)) return
  }
  return list.map(r=>r.id)
}

// Keep link and field labels while omitting layout containers and native
// browser chrome. Only fresh, visible page controls are eligible for input.
export function pageElements(text: string, query?:string) {
  const controls = new Set<string>()
  const visibleControls = new Map<string,WebControl>()
  const rect = / - at \((-?\d+), (-?\d+)\) size (\d+)×(\d+)/
  const lines = text.split('\n')
  const area = lines.findIndex(line=>line.startsWith('AXWebArea ('))
  const bounds = area>=0 && lines[area+1]?.match(rect)
  const [left=0,top=0,w=0,h=0] = bounds ? bounds.slice(1).map(Number) : []
  const rows: string[] = []
  const positions:PageRow[] = []
  const fields: {field:string; value:string; label:string}[] = []
  const buttons: string[] = []
  let role = ''
  for (const line of lines) {
    const group = /^(AX\w+) \(/.exec(line)
    if (group) { role=group[1]!; continue }
    const id = /^  (elem_\d+) - /.exec(line)?.[1]
    if (!id) {
      if (!role && line && !line.startsWith('Screenshot:')) rows.push(line)
      continue
    }
    if (role==='AXGroup' || role==='AXWindow') continue
    const match = line.match(rect)
    if (!bounds || !match) continue
    const [x=0,y=0,width=0,height=0] = match.slice(1).map(Number)
    if (!width || !height || x+width<=left || y+height<=top || x>=left+w || y>=top+h) continue
    // Chromium exposes the accessible name of many web controls as AXDescription.
    // Never infer a name from editable text, a tooltip, or the browser toolbar.
    const title = /^  elem_\d+ - "([^"]*)" - at /.exec(line)?.[1]
    const description = title==='' && /^(AXTextField|AXSearchField|AXTextArea|AXButton|AXLink|AXTab)$/.test(role)
      ? /^(?: - value: "[^"]*")? - desc: "([^"\r\n]{1,100})"(?: - |$)/.exec(line.slice(match.index!+match[0].length))?.[1]?.trim()
      : undefined
    const label = title || description
    if (query) positions.push({id,role,label:label??'',x,y,height,
      clipped:x<left || y<top || x+width>left+w || y+height>top+h})
    if (!line.includes('[not actionable]') && !/Secure|Password/i.test(role)) {
      controls.add(id)
      // Host-only lookup hint for a subsequent native AX identity check.
      // Never issue a coordinate click or expose the frame to the planner.
      if (label && label.length<=100 && /^(AXLink|AXButton|AXTextField|AXSearchField)$/.test(role) &&
          x>=left && y>=top && x+width<=left+w && y+height<=top+h) {
        visibleControls.set(id,{role,label,frame:[x,y,width,height].join(',')})
      }
      if (role==='AXButton' && label && /^(搜索|检索|搜一下|百度一下|Search)$/iu.test(label)) buttons.push(id)
      if (/^(AXTextField|AXSearchField|AXTextArea)$/.test(role) && line.endsWith(' - [value settable]')) {
        const value = /^ - value: "([^"]*)"(?: - desc: "[^"]*")?(?: - help: "[^"]*")? - \[value settable\]$/.exec(line.slice(match.index!+match[0].length))?.[1]
        if (label && value !== undefined && /搜|检索|查|search/i.test(label)) fields.push({field:id,label,value})
      }
    }
    const row = line.trim().replace(rect,'')
    rows.push(role.slice(2)+' '+(description ? row.replace(/^elem_\d+ - ""/,()=>id+' - "'+description+'"') : row).slice(0,320))
  }
  if (!bounds) rows.push('网页内容尚未就绪，请等待后重新 see。')
  const search = fields.length===1 && buttons.length===1 ? {...fields[0]!,button:buttons[0]!} : undefined
  const visible = rows.filter(row=>/^(?:Button|Link|TextField|SearchField|TextArea|StaticText) elem_/.test(row))
    .map(row=>row.replace(/ elem_\d+ - /,' ')).join('\n')
  const signature = visible ? createHash('sha256').update(visible).digest('hex') : ''
  const resultIds = query && search?.value===query && lines[area]?.startsWith('AXWebArea (1 found,')
    ? orderedResults(positions,controls,query) : undefined
  return {controls,visibleControls,search,signature,resultIds,area:bounds ? /^  (elem_\d+) - /.exec(lines[area+1]!)?.[1] : undefined,text:rows.join('\n')}
}
