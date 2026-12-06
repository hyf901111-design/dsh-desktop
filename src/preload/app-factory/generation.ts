import {workspaceWelcomeDots} from '../workspace-welcome'
import {mountGenerationStrands} from './generation-strands'

const phases = {
  preparing: ['正在准备应用资料', 'Preparing app materials'],
  waiting: ['等待生成开始', 'Waiting for generation to start'],
  model: ['请求已收到，等待模型输出', 'Request received. Waiting for model output'],
  continuing: ['正在接续应用任务', 'Continuing the app task'],
  thinking: ['模型正在推理', 'The model is reasoning'],
  retry: ['等待重试模型连接', 'Waiting to retry the model connection'],
  'retry-started': ['正在重试模型连接', 'Retrying the model connection'],
  'tool-result': ['已收到工具结果，等待模型继续', 'Tool result received. Waiting for the model'],
  'tool-error': ['正在继续处理', 'Continuing the task'],
  replying: ['正在生成回复', 'Writing a response'],
  tool: ['正在准备工具调用', 'Preparing a tool call'],
  reading: ['正在读取现有源码', 'Reading the existing source'],
  repository: ['正在读取项目仓库', 'Reading the repository'],
  importing: ['正在导入项目文件', 'Importing project files'],
  building: ['正在构建本地应用', 'Building the local app'],
  writing: ['正在编写应用源码', 'Writing app source'],
  patching: ['正在编写修改片段', 'Writing source changes'],
  scripting: ['正在编写工具脚本', 'Writing the tool script'],
  icon: ['正在生成应用图标', 'Generating the app icon'],
  saving: ['正在保存应用草稿', 'Saving the app draft'],
  observing: ['正在检查应用预览', 'Inspecting the app preview'],
  testing: ['正在验证预览交互', 'Checking preview controls']
} as const
const formats = {build:['构建输出','Build output'], html:['HTML','HTML'], patch:['修改片段','Source change'], script:['工具脚本','Tool script']} as const
export type FactoryGenerationUpdate = {phase:keyof typeof phases; kind?:keyof typeof formats; source?:string}
export type FactoryGenerationTurn = {update(update:FactoryGenerationUpdate):void; activate(update:FactoryGenerationUpdate):void; end():void}
type GenerationScope={projectId:string;sessionId:string}

export function setFactoryChatActivity(root: HTMLElement, sessionId?: string, stage?: string) {
  if (sessionId && stage) {
    if (root.dataset.factoryActivitySession !== sessionId) root.dataset.factoryActivitySession = sessionId
    if (root.dataset.factoryActivity !== stage) root.dataset.factoryActivity = stage
  } else {
    delete root.dataset.factoryActivity
    delete root.dataset.factoryActivitySession
  }
}

export function mountFactoryGeneration(root:HTMLElement, header:HTMLElement, content:HTMLElement) {
  const doc = root.ownerDocument, win = doc.defaultView!
  const el = (tag:string, cls:string) => {
    const node = doc.createElement(tag)
    node.className = cls
    return node
  }
  const layer = el('section','af-generation'), body = el('div','af-generation-body')
  const backdrop = el('div','af-generation-backdrop')
  const summary = el('div','af-generation-summary'), glyph = el('div','af-generation-glyph')
  const windowGrip = el('span','af-generation-window-grip')
  windowGrip.dataset.odysseyWindowMove = ''
  windowGrip.setAttribute('aria-hidden','true')
  const heading = el('h2','af-generation-title'), status = el('p','af-generation-status')
  const inlineCode = el('div','af-generation-inline-code'), inlineText = el('span','af-generation-inline-text')
  const terminal = el('div','af-generation-terminal'), bar = el('div','af-generation-bar')
  const filename = el('span','af-generation-file'), codeView = el('pre','af-generation-scroll'), code = el('code','af-generation-code')
  const source = doc.createTextNode(''), caret = el('i','af-generation-caret')
  glyph.setAttribute('aria-hidden','true')
  const strands = doc.createElement('canvas')
  strands.className = 'af-generation-strands'
  glyph.append(strands)
  layer.tabIndex = -1
  layer.setAttribute('aria-labelledby','af-generation-title')
  heading.id = 'af-generation-title'
  status.setAttribute('role','status')
  inlineCode.hidden = true
  inlineCode.setAttribute('aria-hidden','true')
  inlineCode.append(inlineText)
  codeView.setAttribute('aria-live','off')
  caret.setAttribute('aria-hidden','true')
  code.append(source,caret); codeView.append(code); bar.append(filename); terminal.append(bar,codeView)
  summary.append(glyph,heading,windowGrip,status,inlineCode)
  body.append(summary,terminal)
  layer.append(backdrop)
  layer.insertAdjacentHTML('beforeend',workspaceWelcomeDots)
  layer.append(body)
  const locale = () => doc.documentElement.dataset.odysseyLocale === 'en' ? 1 : 0
  type State = {scope:GenerationScope;editing:boolean;overWorkspace:boolean; fromRightComposer:boolean; phase:keyof typeof phases; kind?:keyof typeof formats; source:string; mutating:boolean; previewSwap?:boolean}
  const turns = new Set<State>()
  let visibleProject:string|undefined,visibleSession:string|undefined
  let shown:State|undefined, frame=0
  let fades:Animation[] = [], stopStrands:(()=>void)|undefined
  const reducedMotion=win.matchMedia('(prefers-reduced-motion: reduce)')
  const dots=layer.querySelector<HTMLElement>('.ew-welcome-dots')!
  const opacity = (element:HTMLElement) => Number(win.getComputedStyle(element).opacity)
  function cancelFades() {
    for (const fade of fades) fade.cancel()
    fades = []
  }
  function detach() {
    cancelFades()
    stopStrands?.()
    stopStrands=undefined
    reducedMotion.removeEventListener('change',syncWorkspaceMotion)
    layer.remove()
    source.data=''
    inlineText.textContent=''
    header.inert = false
    content.inert = false
    content.removeAttribute('aria-busy')
    delete root.dataset.generating
  }
  function fadeWorkspace(visible:boolean) {
    const elements = [backdrop,dots,body]
    const from = elements.map(opacity)
    cancelFades()
    fades = elements.map((element,index) => element.animate(
      [{opacity:from[index]},{opacity:visible?1:0}],
      {duration:visible?280:300,delay:visible&&index>0?55:0,easing:'ease-in-out',fill:'both'}
    ))
    return fades[0]!
  }
  function syncWorkspaceMotion() {
    if (!layer.isConnected) return
    if (layer.hasAttribute('data-leaving')) {if(reducedMotion.matches)detach();return}
    if (!layer.hasAttribute('data-over-workspace')) return
    if (!reducedMotion.matches) {fadeWorkspace(true);return}
    cancelFades()
  }

  function revealWorkspace() {
    if (layer.hasAttribute('data-over-workspace')) return fadeWorkspace(false)
    const from = opacity(layer)
    cancelFades()
    const exit = layer.animate([{opacity:from},{opacity:0}], {duration:300,easing:'ease-in-out',fill:'both'})
    fades = [exit]
    return exit
  }
  function followSource() {
    if (frame || (terminal.hidden && inlineCode.hidden)) return
    frame = win.requestAnimationFrame(() => {
      frame=0
      if (!terminal.hidden) codeView.scrollTop = codeView.scrollHeight
      if (!inlineCode.hidden) inlineCode.scrollLeft = inlineCode.scrollWidth
    })
  }
  const resize = new win.ResizeObserver(followSource)

  function render() {
    const next = Array.from(turns).reverse().find(turn=>turn.mutating &&
      turn.scope.projectId===visibleProject && turn.scope.sessionId===visibleSession)
    if (!next) {
      if (shown?.fromRightComposer) setFactoryChatActivity(root)
      resize.disconnect()
      if (frame) win.cancelAnimationFrame(frame)
      frame = 0; shown = undefined
      if (!layer.isConnected || layer.hasAttribute('data-leaving')) return
      if (reducedMotion.matches) {detach();return}
      layer.setAttribute('data-leaving','')
      if(doc.activeElement===layer)layer.blur()
      layer.setAttribute('aria-hidden','true')
      const exit=revealWorkspace()
      void exit.finished.then(()=>{if(fades[0]===exit)detach()},()=>{})
      return
    }
    const entering=!layer.isConnected
    const returning=layer.hasAttribute('data-leaving')
    const changedSurface=layer.hasAttribute('data-over-workspace')!==next.overWorkspace
    layer.removeAttribute('data-leaving')
    layer.removeAttribute('aria-hidden')
    layer.toggleAttribute('data-over-workspace',next.overWorkspace)
    layer.toggleAttribute('data-preview-swap',!!next.previewSwap)
    layer.toggleAttribute('data-factory-composer-operation',next.fromRightComposer)
    if (entering) {
      const focusInside = root.contains(doc.activeElement)
      header.inert = true; content.inert = true; content.setAttribute('aria-busy','true'); root.dataset.generating = 'true'
      root.append(layer)
      stopStrands=mountGenerationStrands(strands,reducedMotion)
      reducedMotion.addEventListener('change',syncWorkspaceMotion)
      resize.observe(codeView)
      resize.observe(inlineCode)
      if (focusInside) (doc.querySelector<HTMLElement>('#odyssey-right-workspace-panel textarea:not(:disabled)') ?? layer).focus({preventScroll:true})
    }
    if (entering || returning || changedSurface) {
      if (next.overWorkspace && !reducedMotion.matches) fadeWorkspace(true)
      else cancelFades()
    }
    const lang = locale()
    const title = next.editing ? ['正在修改应用','Updating app'][lang]! : ['正在创建应用','Creating app'][lang]!
    if (heading.textContent !== title) heading.textContent = title
    const stage = phases[next.phase][lang]
    if (status.textContent !== stage) status.textContent = stage
    if (next.fromRightComposer) setFactoryChatActivity(root, next.scope.sessionId, stage)
    else if (shown?.fromRightComposer) setFactoryChatActivity(root)
    const previewSource = next.overWorkspace && (next.kind === 'html' || next.kind === 'patch') &&
      !['retry','retry-started','tool-error'].includes(next.phase) ? next.source.slice(-320).replace(/\s+/g,' ').trim() : ''
    inlineCode.hidden = !previewSource
    inlineCode.toggleAttribute('data-writing',!!previewSource && (next.phase === 'writing' || next.phase === 'patching'))
    layer.toggleAttribute('data-inline-source',!!previewSource)
    if (inlineText.textContent !== previewSource) {
      inlineText.textContent = previewSource
      followSource()
    }
    terminal.hidden = next.overWorkspace || !next.kind || !next.source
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
  }

  // Inert takes keyboard focus and the embedded preview out of the tab order.
  // Drops need explicit cancellation as Chromium also handles them as navigation.
  for (const name of ['dragover','drop','contextmenu']) layer.addEventListener(name,e=>{e.preventDefault();e.stopPropagation()})
  return {
    coverPreviewSwap() {
      if (!shown || !shown.overWorkspace || layer.hasAttribute('data-leaving')) return
      shown.previewSwap = true
      layer.setAttribute('data-preview-swap','')
    },
    setScope(projectId?:string,sessionId?:string) {
      if(projectId===visibleProject && sessionId===visibleSession)return
      visibleProject=projectId;visibleSession=sessionId
      if(layer.isConnected)detach()
      render()
    },
    begin(editing:boolean,overWorkspace:boolean,scope:GenerationScope,fromRightComposer:boolean):FactoryGenerationTurn {
      const turn:State = {scope,editing,overWorkspace,fromRightComposer,phase:'preparing',source:'',mutating:false}
      turns.add(turn)
      function updateProgress(update:FactoryGenerationUpdate) {
        if (!turns.has(turn) || !turn.mutating || !Object.hasOwn(phases,update.phase)) return
        turn.phase = update.phase
        if (update.phase === 'continuing') { turn.kind=undefined; turn.source='' }
        if (update.kind && Object.hasOwn(formats,update.kind) && typeof update.source === 'string' && update.source.length) {
          turn.kind=update.kind; turn.source=update.source.slice(-4200)
        }
        render()
      }
      return {
        update:updateProgress,
        activate(update) {
          turn.mutating=true
          updateProgress(update)
        },
        end() { if (turns.delete(turn) && turn.mutating) render() }
      }
    }
  }
}
