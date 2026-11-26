import {workspaceWelcomeDots} from '../workspace-welcome'

const phases = {
  preparing: ['正在准备应用资料', 'Preparing app materials'],
  waiting: ['等待生成开始', 'Waiting for generation to start'],
  model: ['正在请求模型', 'Requesting the model'],
  continuing: ['正在接续应用任务', 'Continuing the app task'],
  thinking: ['正在分析需求', 'Analyzing the request'],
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
export type FactoryGenerationUpdate = {phase:keyof typeof phases; kind?:keyof typeof formats; source?:string}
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
  const terminal = el('div','af-generation-terminal'), bar = el('div','af-generation-bar')
  const filename = el('span','af-generation-file'), codeView = el('pre','af-generation-scroll'), code = el('code','af-generation-code')
  const source = doc.createTextNode(''), caret = el('i','af-generation-caret')
  const highlights = win.CSS?.highlights
  function colorSource() {
    if (!highlights || !win.Highlight) return
    const syntax = new win.Highlight(), strings = new win.Highlight()
    for (const match of source.data.matchAll(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|<!doctype\b|<\/?[\w:-]+|\b(?:async|await|const|function|let|return|class|def|import)\b/gi)) {
      const range = doc.createRange()
      range.setStart(source,match.index!); range.setEnd(source,match.index!+match[0].length)
      if (match[0].startsWith('"') || match[0].startsWith("'")) strings.add(range)
      else syntax.add(range)
    }
    highlights.set('af-generation-syntax',syntax)
    highlights.set('af-generation-string',strings)
  }
  glyph.setAttribute('aria-hidden','true')
  glyph.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-11-2 14"/></svg>'
  layer.tabIndex = -1
  layer.setAttribute('aria-labelledby','af-generation-title')
  heading.id = 'af-generation-title'
  status.setAttribute('role','status')
  codeView.setAttribute('aria-live','off')
  caret.setAttribute('aria-hidden','true')
  code.append(source,caret); codeView.append(code); bar.append(filename); terminal.append(bar,codeView)
  summary.append(glyph,heading,windowGrip,status); body.append(summary,terminal); layer.insertAdjacentHTML('afterbegin',workspaceWelcomeDots); layer.append(body)
  const locale = () => doc.documentElement.dataset.odysseyLocale === 'en' ? 1 : 0
  type State = {editing:boolean; phase:keyof typeof phases; kind?:keyof typeof formats; source:string; running:boolean}
  const turns = new Set<State>()
  let shown:State|undefined, frame=0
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
      frame = 0; shown = undefined; source.data = ''
      highlights?.delete('af-generation-syntax')
      highlights?.delete('af-generation-string')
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
      colorSource()
      // Follow the actual output on the next paint, without an animated scroll
      // or remounting the code block for each batch.
      followSource()
    }
    shown = next
  }

  // Inert takes keyboard focus and the embedded preview out of the tab order.
  // Drops need explicit cancellation as Chromium also handles them as navigation.
  for (const name of ['dragover','drop','contextmenu']) layer.addEventListener(name,e=>{e.preventDefault();e.stopPropagation()})
  return {
    begin(editing:boolean):FactoryGenerationTurn {
      const turn:State = {editing,phase:'preparing',source:'',running:false}
      turns.add(turn); render()
      return {
        update(update) {
          if (!turns.has(turn) || !Object.hasOwn(phases,update.phase)) return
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
