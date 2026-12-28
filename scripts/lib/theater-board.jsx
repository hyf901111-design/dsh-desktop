// This entry shares a module with the Research chart, table, company study
// and financial widget definitions. See build-theater-board.mjs.
import * as react from 'react'
import * as react_dom from 'react-dom'
import * as react_jsx_runtime from 'react/jsx-runtime'
import { createRoot } from 'react-dom/client'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { derivedOutline } from './packages/dsh-research-task-runtime/derived-template-contract.js'
import { workbenchText } from './packages/dsh-research-task-runtime/workbench-locale.js'

const RESEARCH_CONTAINER_CHART_COLORS = Array.from({length:6}, (_, i) => 'var(--sherlock-chart-' + (i+1) + ')')
// No workbench toolbar or status subscriptions in this read-only surface.
const componentDataStatusStore = {}
function useWorkbenchLocale() { return 'zh' }
function normalizeResearchWebUrl(value) {
  try { return new URL(value).href } catch { return null }
}
function researchWebUrlHostname(url) { return new URL(url).hostname }

// Never interpret Markdown text or links as HTML in the privileged document.
function prose(node, index) {
  const children = node.children?.map(prose)
  const tag = { paragraph:'p', listItem:'li', emphasis:'em', strong:'strong', blockquote:'blockquote',
    inlineCode:'code', code:'pre', delete:'del', link:'span', thematicBreak:'hr', break:'br' }[node.type]
  if (node.type === 'root') return children
  if (node.type === 'heading') return react.createElement('h' + node.depth, { key:index }, children)
  if (node.type === 'list') return react.createElement(node.ordered ? 'ol' : 'ul', { key:index }, children)
  if (tag) return react.createElement(tag, { key:index }, children ?? node.value)
  if (node.type === 'image') return node.alt
  if (node.type === 'text') return node.value
  return children
}

function Branch({ node }) {
  return <li><span>{node.label}</span>{!!node.children.length && <ul>
    {node.children.map(child => <Branch key={child.line} node={child}/>)}
  </ul>}</li>
}

function FilePreview({ file, index, item }) {
  const root = react.useRef()
  const [image, setImage] = react.useState()
  react.useEffect(() => {
    if (!file.preview) return
    let active = true
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return
      observer.disconnect()
      window.theater.request(index,item).then(url => { if (active) setImage(url) }, () => {})
    }, { rootMargin:'300px' })
    observer.observe(root.current)
    return () => { active = false; observer.disconnect() }
  }, [file,index,item])
  const ext = /\.([\w]{1,6})$/.exec(file.name)?.[1].toUpperCase()
  return <div ref={root} data-preview={file.preview}>
    {image ? <img src={image} alt={file.name}/> : <span>{ext || '文件'}</span>}
    <b>{file.name}</b><small>{[file.date, file.description].filter(Boolean).join(' · ')}</small>
  </div>
}

// The projection has no scheduling bridge. Only the selected node's agenda
// is presented, with no notification history or write operations.
const calendars = new Map()
function sherlockShared() { return true }
async function calendarToolRequest(sessionId, nodeId, action) {
  if (action !== 'list' || !calendars.has(nodeId)) throw Error('只读日历')
  return { events:calendars.get(nodeId), notices:[], shared:{canEdit:false,connected:true} }
}

function Component({ initial, slot }) {
  // The original controls expect a spec sink for view choices (period,
  // indicator, report, etc.). Keep those on this projection's card so
  // scrolling past it and back works without writing to the source board.
  const { index } = slot
  const [spec,setSpec] = react.useState(slot.preview ?? initial)
  const preview = (_, next) => {
    slot.preview = next
    setSpec(next)
    return true
  }
  const node = react.useMemo(() => ({ id:'card-' + index, containerSpec:spec, readOnly:spec.type === 'calendar-tool' }), [spec,index])
  const provider = react.useMemo(() => ({ request: request => window.theater.request(index,request) }), [index])
  switch (spec.type) {
    case 'chart': return <ResearchContainerChart spec={spec}/>
    case 'table': return <ResearchInteractiveTable spec={spec}/>
    case 'financial-widget': return <FinancialWidget node={node} visible surface="conversation" onSpecChange={preview} dataProvider={provider}/>
    case 'research-study': return <HomeWorkbenchStudy node={node} surface="conversation" onSpecChange={preview}/>
    case 'kpi': return <div className="metrics">{spec.items.map((item,i) =>
      <div key={i}><span>{item.label}</span><strong>{item.value}</strong>
        {item.change != null && <small>{item.change}</small>}</div>)}</div>
    case 'mind-map': {
      const root = derivedOutline(spec.content)
      if (root) return <ul className="mind"><Branch node={root}/></ul>
      return <div className="prose">{prose(fromMarkdown(spec.content))}</div>
    }
    case 'markdown':
    case 'summary': return <div className="prose">{prose(fromMarkdown(spec.content))}</div>
    case 'calendar-tool': return <CalendarTool node={node} sessionId="projection"/>
    case 'files':
    case 'gallery': return <div className="files">{spec.items.map((file,i) =>
      <FilePreview key={i} file={file} index={index} item={i}/>)}</div>
    default: return <p className="unavailable">此内容需在研究看板中打开</p>
  }
}

class Guard extends react.Component {
  state = { error:false }
  static getDerivedStateFromError() { return { error:true } }
  render() { return this.state.error ? <p className="unavailable">组件暂时无法显示</p> : this.props.children }
}

const tick = () => new Promise(resolve => requestAnimationFrame(resolve))
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const root = document.querySelector('main')
const cards = []
let selected
let font
function noto() {
  return font ??= window.theater.request('font').then(bytes => {
    const face = new FontFace('Noto Sans SC', bytes, { weight:'100 900' })
    document.fonts.add(face)
    void face.load().catch(() => {})
    return new Blob([bytes], {type:'font/woff2'})
  })
}
// A projected select owns wheel input only while its card is active. No
// component text, identifiers or selected values cross the sandbox here.
const nativePicker = createTheaterPicker()
let activeFrame, pickerFrame
let hoveredFrame, pointing = false
document.addEventListener('pointermove', event => {
  const target = event.composedPath()[0]
  if (target instanceof HTMLIFrameElement) {
    hoveredFrame = target
    return
  }
  hoveredFrame = undefined
  pointing = target instanceof Element && !target.closest(':disabled') &&
    (!!target.closest('button,select,summary,[role=button],[role=tab]') || getComputedStyle(target).cursor === 'pointer')
}, true)
document.addEventListener('pointerleave', () => { pointing = false })
function dismissPicker() {
  nativePicker.close()
  pickerFrame?.contentWindow?.[0]?.postMessage({type:'theater-picker',dismiss:true}, '*')
  pickerFrame = activeFrame = undefined
}
document.addEventListener('pointerdown', event => {
  if (event.target !== activeFrame && event.target !== nativePicker.host) dismissPicker()
}, true)
document.addEventListener('mousedown', event => {
  const select = event.target
  if (!(select instanceof HTMLSelectElement) || select.multiple || select.size > 1) return
  event.preventDefault()
  select.focus({preventScroll:true})
  nativePicker.open(select)
}, true)
function htmlCard(slot, card, signal) {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.referrerPolicy = 'no-referrer'
  frame.title = slot.title
  frame.style.height = slot.height + 'px'
  const loaded = new Promise(done => frame.addEventListener('load', done, {once:true,signal}))
  const send = data => frame.contentWindow?.postMessage(data,'*')
  let interacted = false
  const forward = event => {
    const box = frame.getBoundingClientRect()
    if (event.type === 'click') {
      activeFrame = frame
      interacted = true
    }
    frame.contentWindow?.[0]?.postMessage({type:'theater-pointer', click:event.type === 'click',
      top:-box.top, bottom:innerHeight-box.top,
      x:(event.clientX-box.left)/box.width, y:(event.clientY-box.top)/box.height}, '*')
  }
  frame.addEventListener('pointermove', forward, { signal })
  frame.addEventListener('click', forward, { signal })
  frame.addEventListener('pointerleave', () => {
    if (hoveredFrame === frame) {
      hoveredFrame = undefined
      pointing = false
    }
    frame.contentWindow?.[0]?.postMessage({type:'theater-pointer', leave:true}, '*')
  }, { signal })
  signal.addEventListener('abort', () => {
    if (activeFrame === frame) dismissPicker()
    if (hoveredFrame === frame) {
      hoveredFrame = undefined
      pointing = false
    }
  }, { once:true })
  window.addEventListener('message', event => {
    if (hoveredFrame === frame && event.source === frame.contentWindow?.[0] && event.data?.type === 'theater-hover') {
      pointing = event.data.pointing === true
      return
    }
    if (activeFrame === frame && event.source === frame.contentWindow?.[0] && event.data?.type === 'theater-picker') {
      pickerFrame = event.data.open === true ? frame : undefined
      return
    }
    if (event.source !== frame.contentWindow) return
    const data = event.data
    switch (data?.type) {
      case 'sherlock-font-request':
      case 'sherlock-font-retry':
        if (data.font === 'noto-sc') noto().then(blob => send({type:'sherlock-font-data', font:'noto-sc', blob}),
          () => send({type:'sherlock-font-failed',font:'noto-sc'}))
        break
      case 'sherlock-interaction-ready':
        send({type:'sherlock-interaction-state',state:card.state,readOnly:false})
        break
      case 'sherlock-workbench-ready':
        if (!interacted && slot.view && slot.view.revision === data.revision) send(slot.view)
        break
      case 'sherlock-workbench-view': {
        // The wrapper validates view messages. Reuse the board's restoration
        // protocol after a distant card is recycled, without retaining its
        // data cells or recording changes in the original session.
        if (!interacted) break
        const { values, controls, scroll } = data.state
        const charts = values.filter(([key]) => key.startsWith('chart-view:') || key.startsWith('chart-view-key:'))
        slot.view = {type:'sherlock-workbench-restore',revision:data.revision,animate:false,
          state:{values:charts,controls,scroll}}
        break
      }
      case 'sherlock-component-send':
        if (data.message?.op === 'join')
          send({type:'sherlock-component-context', shared:false,online:true,readOnly:false,userId:'local'})
        break
      case 'sherlock-workbench-content-size':
      case 'sherlock-content-size':
        if (Number.isInteger(data.height) && data.height > 0)
          frame.style.height = Math.max(slot.height, Math.min(data.height, 8000)) + 'px'
        break
    }
  }, {signal})
  frame.srcdoc = card.document
  slot.body.replaceChildren(frame)
  return loaded
}

// Only mount the visible strip and its neighbours. Keep measured heights
// when recycling an iframe so scrolling back never collapses the column.
function mount(slot) {
  const life = new AbortController()
  slot.life = life
  slot.ready = window.theater.request(slot.index).then(async card => {
    if (life.signal.aborted) return
    slot.body.style.minHeight = ''
    if (card.document) return htmlCard(slot,card,life.signal)
    slot.body.classList.add('native')
    slot.body.dataset.kind = card.spec.type
    if (card.spec.type === 'financial-widget') slot.body.dataset.financialTheme = document.documentElement.dataset.sherlockTheme
    if (card.events) {
      const id = 'card-' + slot.index
      calendars.set(id,card.events.map(event => ({ ...event, reminderMinutes:null })))
      life.signal.addEventListener('abort', () => calendars.delete(id), {once:true})
    }
    const view = createRoot(slot.body)
    life.signal.addEventListener('abort', () => view.unmount(), {once:true})
    view.render(<Guard><Component initial={card.spec} slot={slot}/></Guard>)
    await tick()
  }).catch(() => {
    if (!life.signal.aborted) slot.body.textContent = '组件暂时无法显示'
  })
}

function paint() {
  const height = innerHeight
  const rects = cards.map(slot => slot.el.getBoundingClientRect())
  let index = rects.findIndex(rect => rect.bottom > height * .17)
  if (index < 0) index = cards.length - 1
  const total = document.scrollingElement.scrollHeight
  if (scrollY > 0 && scrollY + height >= total - 1) index = cards.length-1
  if (selected != null && rects[selected].top < height && rects[selected].bottom > 0) index = selected
  cards.forEach((slot,i) => {
    const rect = rects[i]
    if (!slot.life && rect.top < height*1.2 && rect.bottom > -height*.2) mount(slot)
    else if (slot.life && (rect.bottom < -height*2 || rect.top > height*3)) {
      slot.body.style.minHeight = slot.body.offsetHeight + 'px'
      slot.life.abort()
      slot.life = null
      slot.body.replaceChildren()
    }
  })
  return {index, top:scrollY/total, fraction:height/total, pointing, menuOpen:!!(pickerFrame || nativePicker.host)}
}

async function position(move) {
  if (move?.dismiss) {
    dismissPicker()
  } else if (move?.index != null) {
    dismissPicker()
    selected = move.index
    const el = cards[move.index].el
    scrollBy(0,el.getBoundingClientRect().top - 12)
  } else if (move?.delta && nativePicker.host) {
    nativePicker.scroll(move.delta*innerHeight)
  } else if (move?.delta && pickerFrame) {
    pickerFrame.contentWindow?.[0]?.postMessage({type:'theater-picker',delta:move.delta*innerHeight}, '*')
  } else if (move?.delta) {
    selected = undefined
    scrollBy(0, move.delta * innerHeight)
  }
  const current = paint()
  if (!move) return current
  await tick()
  return paint()
}

async function init() {
  const { dark, items } = await window.theater.request()
  const html = document.documentElement
  html.dataset.sherlockTheme = html.dataset.workbenchStyle = dark ? 'dark' : 'light'
  items.forEach(({title, section, height},index) => {
    const el = document.createElement('article')
    const header = document.createElement('header')
    if (section) {
      const tab = document.createElement('span')
      tab.textContent = section
      header.append(tab)
    }
    const label = document.createElement('b')
    label.textContent = title
    header.append(label)
    const body = document.createElement('div')
    body.className = 'component'
    body.style.minHeight = height + 'px'
    body.style.setProperty('--height', height + 'px')
    el.append(header,body)
    root.append(el)
    cards.push({el,body,title,height,index})
  })
  paint()
  await Promise.race([Promise.all(cards.map(card => card.ready)), wait(1800)])
  await tick()
  await tick()
  paint()
  return true
}
window.film = { ready:init(), position }
