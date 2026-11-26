import {workspaceWelcomeDots} from '../workspace-welcome'

const phases = {
  preparing: ['正在准备应用资料', 'Preparing app materials'],
  waiting: ['等待生成开始', 'Waiting for generation to start'],
  model: ['请求已收到，等待模型输出', 'Request received. Waiting for model output'],
  continuing: ['正在接续应用任务', 'Continuing the app task'],
  thinking: ['模型正在推理', 'The model is reasoning'],
  retry: ['等待重试模型连接', 'Waiting to retry the model connection'],
  'retry-started': ['正在重试模型连接', 'Retrying the model connection'],
  'tool-result': ['已收到工具结果，等待模型继续', 'Tool result received. Waiting for the model'],
  'tool-error': ['工具返回错误，等待模型处理', 'Tool reported an error. Waiting for the model'],
  replying: ['正在生成回复', 'Writing a response'],
  tool: ['正在准备工具调用', 'Preparing a tool call'],
  reading: ['正在读取现有源码', 'Reading the existing source'],
  repository: ['正在读取项目仓库', 'Reading the repository'],
  importing: ['正在导入项目文件', 'Importing project files'],
  building: ['正在构建本地应用', 'Building the local app'],
  writing: ['正在编写应用源码', 'Writing app source'],
  patching: ['正在编写修改片段', 'Writing source changes'],
  scripting: ['正在编写工具脚本', 'Writing the tool script'],
  saving: ['正在保存应用草稿', 'Saving the app draft'],
  observing: ['正在检查应用预览', 'Inspecting the app preview'],
  testing: ['正在验证预览交互', 'Checking preview controls']
} as const
const formats = {build:['构建输出','Build output'], html:['HTML','HTML'], patch:['修改片段','Source change'], script:['工具脚本','Tool script']} as const
export type FactoryGenerationUpdate = {phase:keyof typeof phases; kind?:keyof typeof formats; source?:string; modelUpdates?:number}
export type FactoryGenerationTurn = {update(update:FactoryGenerationUpdate):void; end():void}

export function mountFactoryGeneration(root:HTMLElement, header:HTMLElement, content:HTMLElement) {
  const doc = root.ownerDocument, win = doc.defaultView!
  const el = (tag:string, cls:string) => {
    const node = doc.createElement(tag)
    node.className = cls
    return node
  }
  const layer = el('section','af-generation'), body = el('div','af-generation-body')
  const summary = el('div','af-generation-summary'), glyph = el('div','af-generation-glyph')
  const windowGrip = el('span','af-generation-window-grip')
  windowGrip.dataset.odysseyWindowMove = ''
  windowGrip.setAttribute('aria-hidden','true')
  const heading = el('h2','af-generation-title'), status = el('p','af-generation-status')
  const timing = el('span','af-generation-timing')
  timing.setAttribute('aria-live','off')
  const terminal = el('div','af-generation-terminal'), bar = el('div','af-generation-bar')
  const filename = el('span','af-generation-file'), codeView = el('pre','af-generation-scroll'), code = el('code','af-generation-code')
  const source = doc.createTextNode(''), caret = el('i','af-generation-caret')
  glyph.setAttribute('aria-hidden','true')
  glyph.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14"/></svg>'
  layer.tabIndex = -1
  layer.setAttribute('aria-labelledby','af-generation-title')
  heading.id = 'af-generation-title'
  status.setAttribute('role','status')
  codeView.setAttribute('aria-live','off')
  caret.setAttribute('aria-hidden','true')
  code.append(source,caret); codeView.append(code); bar.append(filename); terminal.append(bar,codeView)
  summary.append(glyph,heading,windowGrip,status,timing); body.append(summary,terminal); layer.insertAdjacentHTML('afterbegin',workspaceWelcomeDots); layer.append(body)
  const locale = () => doc.documentElement.dataset.odysseyLocale === 'en' ? 1 : 0
  type State = {editing:boolean; phase:keyof typeof phases; kind?:keyof typeof formats; source:string; running:boolean; startedAt:number; updatedAt:number; modelUpdates:number}
  const turns = new Set<State>()
  let shown:State|undefined, frame=0, clock:number|undefined
  function renderTiming() {
    if (!shown) return
    const en=locale()===1, now=Date.now()
    const since=(start:number)=>{
      const seconds=Math.max(0,Math.floor((now-start)/1000))
      return seconds<60?(en?seconds+'s':seconds+' 秒'):(en?Math.floor(seconds/60)+'m '+seconds%60+'s':Math.floor(seconds/60)+' 分 '+seconds%60+' 秒')
    }
    const facts:string[]=[]
    if (now-shown.startedAt>=10000) facts.push(en?'Elapsed '+since(shown.startedAt):'已用时 '+since(shown.startedAt))
    if (shown.phase==='thinking' && shown.modelUpdates>0) facts.push(en?shown.modelUpdates+' model update'+(shown.modelUpdates===1?'':'s')+' received':'已收到 '+shown.modelUpdates+' 次模型更新')
    if (now-shown.updatedAt>=15000) facts.push(en?'Last update '+since(shown.updatedAt)+' ago':'上次更新距今 '+since(shown.updatedAt))
    const value=facts.join(' · ')
    timing.hidden=!value
    if (timing.textContent!==value) timing.textContent=value
  }
  function followSource() {
    if (!frame && !terminal.hidden) frame = win.requestAnimationFrame(() => { frame=0; codeView.scrollTop=codeView.scrollHeight })
  }
  const resize = new win.ResizeObserver(followSource)

  function render() {
    // Native chat can queue or steer a second request. Its admission cannot
    // replace the progress of the step still executing for the first message.
    const pending = Array.from(turns)
    const next = pending.slice().reverse().find(turn => turn.running) ?? pending[0]
    if (!next) {
      resize.disconnect()
      if (frame) win.cancelAnimationFrame(frame)
      win.clearInterval(clock); clock=undefined
      frame = 0; shown = undefined; source.data = ''
      layer.remove()
      header.inert = false; content.inert = false; content.removeAttribute('aria-busy'); delete root.dataset.generating
      return
    }
    if (!layer.isConnected) {
      const focusInside = root.contains(doc.activeElement)
      header.inert = true; content.inert = true; content.setAttribute('aria-busy','true'); root.dataset.generating = 'true'
      root.append(layer)
      resize.observe(codeView)
      if (focusInside) (doc.querySelector<HTMLElement>('#odyssey-right-workspace-panel textarea:not(:disabled)') ?? layer).focus({preventScroll:true})
    }
    const lang = locale()
    const title = next.editing ? ['正在修改应用','Updating app'][lang]! : ['正在创建应用','Creating app'][lang]!
    if (heading.textContent !== title) heading.textContent = title
    const stage = phases[next.phase][lang]
    if (status.textContent !== stage) status.textContent = stage
    terminal.hidden = !next.kind || !next.source
    layer.toggleAttribute('data-source',!terminal.hidden)
    if (next.kind) {
      const label = formats[next.kind][lang]
      if (filename.textContent !== label) filename.textContent = label
    }
    if (source.data !== next.source || shown !== next) {
      source.data = next.source
      // Follow the actual output on the next paint, without an animated scroll
      // or remounting the code block for each batch.
      followSource()
    }
    shown = next
    renderTiming()
    clock ??= win.setInterval(renderTiming,1000)
  }

  // Inert takes keyboard focus and the embedded preview out of the tab order.
  // Drops need explicit cancellation as Chromium also handles them as navigation.
  for (const name of ['dragover','drop','contextmenu']) layer.addEventListener(name,e=>{e.preventDefault();e.stopPropagation()})
  return {
    begin(editing:boolean):FactoryGenerationTurn {
      const start=Date.now()
      const turn:State = {editing,phase:'preparing',source:'',running:false,startedAt:start,updatedAt:start,modelUpdates:0}
      turns.add(turn); render()
      return {
        update(update) {
          if (!turns.has(turn) || !Object.hasOwn(phases,update.phase)) return
          turn.updatedAt=Date.now()
          turn.modelUpdates=typeof update.modelUpdates==='number'&&Number.isSafeInteger(update.modelUpdates)&&update.modelUpdates>0?update.modelUpdates:0
          turn.phase = update.phase
          if (update.phase === 'continuing') { turn.kind=undefined; turn.source='' }
          if (update.phase !== 'waiting' && update.phase !== 'preparing') turn.running = true
          if (update.kind && Object.hasOwn(formats,update.kind) && typeof update.source === 'string' && update.source.length) {
            turn.kind=update.kind; turn.source=update.source.slice(-4200)
          }
          render()
        },
        end() { if (turns.delete(turn)) render() }
      }
    }
  }
}
