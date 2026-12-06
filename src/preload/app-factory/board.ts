import { primaryShortcutModifier } from '../../shared/keyboard-shortcuts'
import styles from './board.css?raw'
import { mountBoardMenu } from './board-menu'
import { mountBoardToolbar } from './board-toolbar'
import { sheetIcon } from '../spreadsheet/icons'
import { connectorRoute, copyBoardItems, makeConnector, moveBoardItems, resolveBoardConnections, snapConnectorEnd,
  type BoardConnector, type ConnectorEnd } from './board-connections'
import type { FactoryAssetStorage } from '../../shared/app-factory-assets'
import { boardMarqueeBounds, boardSelectionMode, framesBelowContent, itemsInBoardMarquee, raiseBoardItems, selectBoardItems, type SelectionMode } from './board-selection'
import { applyPrototypeChanges, prototypeComponents as components, prototypeShapeSizes, readPrototypePage } from './board-prototype'
import { marqueeScreenStyle } from '../../shared/canvas-marquee.mjs'

type Point = { x: number; y: number }
type Bounds = Point & { width: number; height: number }
type Viewport = Point & { zoom: number }
type Component = 'button' | 'input' | 'checkbox'
type Drawing = 'frame' | 'rect' | 'text' | 'arrow' | 'pen' | Component
type Tool = 'select' | 'pan' | 'straight' | 'elbow' | Drawing
function isComponent(tool: string): tool is Component { return Object.hasOwn(components,tool) }

export type FactoryBoardAsset = {
  id: string
  name: string
  mime: string
  size: number
  path?: string
  excerpt?: string
}

export type FactoryBoardItem = Bounds & { id: string } & (
  | { kind: 'rect' }
  | { kind: 'text' | 'frame'; text: string }
  | { kind: 'button' | 'input'; text: string }
  | { kind: 'checkbox'; text: string; checked: boolean }
  | { kind: 'pen' | 'arrow'; points: Point[]; originalWidth: number; originalHeight: number }
  | { kind: 'image' | 'document'; asset: FactoryBoardAsset }
) | BoardConnector

export type FactoryBoardData = { items: FactoryBoardItem[]; viewport: Viewport }

export function emptyFactoryBoard(): FactoryBoardData {
  return { items: [], viewport: { x: 0, y: 0, zoom: 1 } }
}

const kindNames = {
  frame: '画框', rect: '矩形', text: '文字', pen: '画笔', arrow: '箭头', image: '图片', document: '文档',
  button:'按钮', input:'输入框', checkbox:'复选框', connector:'连接线'
}

export function describeFactoryBoard(data: FactoryBoardData): string {
  if (!data.items.length) return ''
  const items=resolveBoardConnections(framesBelowContent(data.items))
  const frames = items.flatMap((item, index) => item.kind === 'frame' ? [{ item, index }] : [])
    .sort((a, b) => a.item.width * a.item.height - b.item.width * b.item.height)
  const layers = items.map((item, index) => {
    // Prefer the innermost enclosing frame. An arrow crossing frame boundaries
    // remains outside, with absolute endpoints matching the objects it connects.
    const enclosing = frames.find(({ item: frame }) => frame.id !== item.id &&
      (item.kind !== 'frame' || frame.width * frame.height > item.width * item.height) &&
      item.x >= frame.x && item.y >= frame.y && item.x + item.width <= frame.x + frame.width &&
      item.y + item.height <= frame.y + frame.height)
    let location = ''
    if (enclosing) location = '〔画框 ' + (enclosing.index + 1) + ' 内〕'
    else if (frames.length && item.kind !== 'frame') {
      const overlaps = frames.some(({ item: frame }) => item.x < frame.x + frame.width && frame.x < item.x + item.width &&
        item.y < frame.y + frame.height && frame.y < item.y + item.height)
      location = overlaps ? '〔跨画框边界〕' : '〔画框外〕'
    }
    const geometry = [item.x, item.y, item.width, item.height].map(Math.round)
    let content = ''
    if ('text' in item) content = item.text
    if (item.kind==='button') content='按钮标签「'+item.text+'」'
    if (item.kind==='input') content='输入占位文字「'+item.text+'」'
    if (item.kind==='checkbox') content='选项「'+item.text+'」，'+(item.checked?'已勾选':'未勾选')
    if (item.kind==='connector') {
      const port=(end:ConnectorEnd)=>{
        const index=items.findIndex(owner=>owner.id===end.anchor?.itemId)
        if(index<0 || !end.anchor)return '('+Math.round(end.x)+','+Math.round(end.y)+')'
        const owner=items[index]!, side={top:'上',bottom:'下',left:'左',right:'右'}[end.anchor.side]
        return '图层 '+(index+1)+' '+kindNames[owner.kind]+('text' in owner?'「'+owner.text+'」':'')+'的'+side+'边'
      }
      content=(item.style==='straight'?'直线':'折线')+'，从'+port(item.start)+'连接到'+port(item.end)
    }
    if ('asset' in item) {
      content = [item.asset.name, item.asset.excerpt].filter(Boolean).join('\n')
    }
    if ('points' in item) {
      // Preserve the direction of arrows and the outline of freehand annotations.
      const step = Math.max(1, Math.ceil(item.points.length / 40))
      const points = item.points.filter((_, i) => i % step === 0 || i === item.points.length - 1)
      content = points.map(p => '(' + Math.round(item.x + p.x * item.width / item.originalWidth) +
        ',' + Math.round(item.y + p.y * item.height / item.originalHeight) + ')').join(' → ')
    }
    return [String(index + 1) + '. ' + kindNames[item.kind] + location,
      '(x=' + geometry[0] + ', y=' + geometry[1] + ', 宽=' + geometry[2] + ', 高=' + geometry[3] + ')',
      content].filter(Boolean).join(' ')
  })
  return [
    '原型图层按从底到顶排列，使用同一坐标系。画框和其中的控件文字描述界面。连线和明确标注为交互注释的文字描述状态变化，仅用于实现行为，不作为可见文案。',
    '按用户需求和画板中标出的操作还原界面。重置、清空等影响已有数据的额外操作需要用户明确要求。仅用于状态反馈的提示应保持其他控件可以点击。',
    ...layers
  ].join('\n')
}

// Store bytes separately from frequently updated geometry and text.
async function withAssetStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('odyssey-app-factory-assets', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('blobs')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('blobs', mode)
      const request = work(transaction.objectStore('blobs'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error || Error('文件存储失败'))
    })
  } finally { db.close() }
}

export function createBrowserFactoryAssetStorage(): FactoryAssetStorage {
  return {
    read: id => withAssetStore('readonly', store => store.get(id)),
    async write(id, file) { await withAssetStore('readwrite', store => store.put(file, id)) }
  }
}

let assetStorage: FactoryAssetStorage | undefined
export function configureFactoryAssetStorage(storage: FactoryAssetStorage) { assetStorage = storage }
function currentAssetStorage() {
  if (!assetStorage) throw Error('画板附件存储尚未就绪。')
  return assetStorage
}
export async function readFactoryBoardAsset(id: string): Promise<Blob | undefined> {
  return currentAssetStorage().read(id)
}

const icons = {
  components:'M3 4h8v7H3zm10 9h8v7h-8zM14 4h7v6h-7zM3 14h7v6H3z',
  connections:'M4 18h7V6h8M2.5 16.5h3v3h-3zM18 4.5h3v3h-3z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  select: 'M5 3l14 10-6.8 1-3.6 6.3L5 3Z',
  pan: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V12 4.5a1.5 1.5 0 0 1 3 0V12 6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v5c0 4.1-2.5 7-6.5 7-2.4 0-4.3-.8-5.9-2.9l-4.3-5.4a1.5 1.5 0 0 1 2.2-2L8 13Z',
  frame: 'M7 3v18M17 3v18M3 7h18M3 17h18',
  rect: 'M4 4h16v16H4z',
  text: 'M4 6V4h16v2M12 4v16M8.5 20h7',
  arrow: 'M4.5 19.5l15-15M10 4.5h9.5V14',
  pen: 'm4 16 12-12a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1 1-5ZM14 6l4 4',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M16 8h.01',
  document: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',
  undo: 'M8 4 3 9l5 5M4 9h9a6 6 0 0 1 0 12',
  redo: 'm16 4 5 5-5 5m4-5h-9a6 6 0 0 0 0 12',
  minus: 'M5 12h14', plus: 'M5 12h14M12 5v14', close: 'M6 6l12 12M18 6 6 18'
}

function makeIcon(doc: Document, key: keyof typeof icons) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(svg.namespaceURI!, 'path')
  path.setAttribute('d', icons[key])
  svg.append(path)
  return svg
}

function shapeAt(kind: Drawing, start: Point, end: Point, trail: Point[], id: string, frameName: string): FactoryBoardItem {
  const bounds = { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.max(1, Math.abs(end.x - start.x)), height: Math.max(1, Math.abs(end.y - start.y)) }
  if (kind === 'rect') return { ...bounds, kind, id }
  if (kind==='checkbox') return {...bounds,kind,id,text:components.checkbox.text,checked:false}
  if (isComponent(kind)) return {...bounds,kind,id,text:components[kind].text}
  if (kind === 'text' || kind === 'frame') return { ...bounds, kind, id, text: kind === 'frame' ? frameName : '' }
  const points = kind === 'arrow' ? [start, end] : trail
  let x = start.x, y = start.y, right = x, bottom = y
  for (const p of points) {
    x = Math.min(x, p.x)
    y = Math.min(y, p.y)
    right = Math.max(right, p.x)
    bottom = Math.max(bottom, p.y)
  }
  const width = Math.max(1, right - x), height = Math.max(1, bottom - y)
  return { id, kind, x, y, width, height, originalWidth: width, originalHeight: height,
    points: points.map(p => ({ x: p.x - x, y: p.y - y })) }
}

type Gesture =
  | { kind: 'pan'; start: Point; viewport: Viewport }
  | { kind: 'marquee'; start: Point; end: Point; mode: SelectionMode; frame?: string }
  | { kind: 'move'; start: Point; sources: FactoryBoardItem[]; front: string; delta?: Point }
  | { kind: 'resize'; start: Point; source: FactoryBoardItem }
  | { kind: 'connect'; source: BoardConnector; end:'start'|'end'; creating:boolean; secondClick?:boolean }
  | { kind: 'draw'; start: Point; tool: Drawing; id: string; trail: Point[]; frameName: string }

export function mountFactoryBoard(host: HTMLElement, initial: FactoryBoardData,
  onChange: (data: FactoryBoardData, contentEdited: boolean, rolledBack?: boolean) => void | Promise<unknown>, options: {
    filePath?: (file: File) => string
    readDocument?: (blob: Blob, name: string, limit: number) => Promise<{ text: string; truncated: boolean }>
  } = {}) {
  const doc = host.ownerDocument
  const win = doc.defaultView!
  if (!doc.getElementById('ew-app-factory-board-css')) {
    const style = doc.createElement('style')
    style.id = 'ew-app-factory-board-css'
    style.textContent = styles
    doc.head.append(style)
  }
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) {
    const node = doc.createElement(tag)
    if (className) node.className = className
    return node
  }
  const root = el('div', 'af-board')
  const bar = el('div', 'af-board-bar')
  const tools = el('div', 'af-board-tools')
  bar.append(tools)
  bar.setAttribute('role', 'toolbar')
  bar.setAttribute('aria-label', '原型画板工具')
  const stage = el('div', 'af-board-stage')
  stage.dataset.factoryBoardContext = ''
  stage.setAttribute('role', 'region')
  stage.setAttribute('aria-label', '原型画板')
  stage.tabIndex = 0
  const plane = el('div', 'af-board-plane')
  const portHint=el('span','af-board-port-hint')
  portHint.hidden=true
  portHint.setAttribute('aria-hidden','true')
  plane.append(portHint)
  const marquee = el('div', 'af-board-marquee')
  marquee.hidden = true
  marquee.setAttribute('aria-hidden', 'true')
  const notice = el('div', 'af-board-notice')
  notice.setAttribute('role', 'status')
  const picker = el('input')
  let insertPoint: Point | undefined
  picker.type = 'file'
  picker.multiple = true
  picker.hidden = notice.hidden = true
  stage.append(plane, marquee)
  root.append(bar, stage, notice, picker)
  host.append(root)

  let items = resolveBoardConnections(framesBelowContent(initial.items.slice())), viewport = { ...initial.viewport }
  let selected = new Set<string>(), selectionAtStart = selected, tool: Tool = 'select', spaceDown = false
  let gesture: Gesture | undefined, pointer = -1, transient: FactoryBoardItem | undefined
  let pendingConnection:BoardConnector|undefined
  let editor: HTMLTextAreaElement | undefined, endEdit: ((cancel?: boolean) => void) | undefined
  let preview: HTMLDialogElement | undefined
  let disposed = false, notifyTimer = 0, viewTimer = 0, marqueeFrame = 0
  let shapeRevision = 0, savingPrototype = false, pendingViewportSave = false
  type EditState = { items: FactoryBoardItem[]; selected: Set<string> }
  const before: EditState[] = [], after: EditState[] = []
  const nodes = new Map<string, { element: HTMLElement; model: FactoryBoardItem }>()
  const assetUrls = new Map<string, Promise<string | undefined>>()
  const urls = new Set<string>()
  const buttons = new Map<string, HTMLButtonElement>()
  const persistentTools: Tool[] = ['select', 'pan', 'frame', 'rect', 'text', 'arrow', 'pen']
  const id = () => crypto.randomUUID()
  const emit = (contentEdited = false, rolledBack?: boolean) =>
    onChange({ items: items.slice(), viewport: { ...viewport } }, contentEdited, rolledBack)
  function emitViewport() {
    // Let the prototype save settle before writing a snapshot with the new viewport.
    if (savingPrototype) pendingViewportSave = true
    else emit()
  }

  function notify(message: string) {
    if (disposed) return
    notice.textContent = message
    notice.hidden = false
    win.clearTimeout(notifyTimer)
    notifyTimer = win.setTimeout(() => { notice.hidden = true }, 4500)
  }
  function assetUrl(asset: FactoryBoardAsset): Promise<string | undefined> {
    const previous = assetUrls.get(asset.id)
    if (previous) return previous
    const promise = readFactoryBoardAsset(asset.id).then(blob => {
      if (!blob || disposed) return
      const url = win.URL.createObjectURL(blob)
      urls.add(url)
      return url
    }).catch(() => undefined)
    assetUrls.set(asset.id, promise)
    return promise
  }
  function button(action: string, label: string, key?: keyof typeof icons, caption = label.split(' (')[0]!) {
    const node = el('button', 'af-board-button')
    node.type = 'button'
    node.dataset.action = action
    node.dataset.factoryBoardLabel = label
    node.setAttribute('aria-label', label)
    node.title = label
    if (key) node.append(makeIcon(doc, key), doc.createTextNode(caption))
    buttons.set(action, node)
    return node
  }
  function group(...children: HTMLElement[]) {
    const node = el('div', 'af-board-group')
    node.append(...children)
    tools.append(node)
  }
  const menuButton = button('menu', '画板菜单', 'menu', '菜单')
  const menu = mountBoardMenu(root, stage, menuButton)
  const componentButton=button('components','组件','components')
  const connectorButton=button('connections','连接线','connections')
  const more = button('overflow', '更多工具')
  more.innerHTML = sheetIcon('more')
  more.hidden = true
  bar.append(more)
  componentButton.title='插入按钮、输入框或复选框'
  connectorButton.title='拖拽或依次点击起点和终点，组件边缘可吸附'
  for(const trigger of [componentButton,connectorButton,more]) {
    trigger.setAttribute('aria-haspopup','menu')
    trigger.setAttribute('aria-expanded','false')
    trigger.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'){event.preventDefault();trigger.click()}
    })
  }
  group(menuButton)
  group(button('select', '选择 (V)', 'select'), button('pan', '平移 (H)', 'pan'))
  group(button('frame', '画框 (F)', 'frame'), button('rect', '矩形 (R)', 'rect'),
    button('text', '文字 (T)', 'text'), componentButton, connectorButton,
    button('arrow', '箭头 (A)', 'arrow'), button('pen', '画笔 (P)', 'pen'))
  group(button('image', '插入图片', 'image', '图片'), button('document', '插入文档', 'document', '文档'))
  group(button('undo', '撤销', 'undo'), button('redo', '重做', 'redo'))
  const percent = button('reset', '重置为 100%')
  group(button('minus', '缩小', 'minus'), percent, button('plus', '放大', 'plus'))
  const toolbar = mountBoardToolbar(tools, more, (focused, firstReturned) => {
    const trigger = menu.trigger
    if (trigger?.hidden) {
      const restore = menu.element.contains(focused) || focused === trigger
      menu.close()
      if (restore) (more.hidden ? firstReturned || menuButton : more).focus({preventScroll:true})
    } else if (trigger === more && !menu.submenu) {
      showOverflow(focused?.dataset.action)
    } else if (focused === more && more.hidden) {
      const returned = firstReturned || menuButton
      returned.focus({preventScroll:true})
    } else if (focused?.hidden && tools.contains(focused)) {
      more.focus({preventScroll:true})
    }
  })

  function showOverflow(focusAction?: string) {
    menu.open(toolbar.overflowItems(), action => run(action, undefined, more), undefined, more, {focusAction})
  }

  function updateControls() {
    for (const key of persistentTools) buttons.get(key)!.setAttribute('aria-pressed', String(key === tool))
    componentButton.setAttribute('aria-pressed',String(isComponent(tool)))
    connectorButton.setAttribute('aria-pressed',String(tool==='straight' || tool==='elbow'))
    stage.dataset.tool = spaceDown ? 'pan' : tool
    percent.textContent = Math.round(viewport.zoom * 100) + '%'
    buttons.get('undo')!.disabled = !before.length
    buttons.get('redo')!.disabled = !after.length
    buttons.get('plus')!.disabled = viewport.zoom >= 4
    buttons.get('minus')!.disabled = viewport.zoom <= .1
  }
  function applyViewport() {
    const { x, y, zoom } = viewport
    plane.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')'
    const grid = zoom < .5 ? 64 : zoom < 1 ? 32 : 16
    stage.style.backgroundSize = grid * zoom + 'px ' + grid * zoom + 'px'
    stage.style.backgroundPosition = x + 'px ' + y + 'px'
    root.style.setProperty('--af-board-inverse', String(1 / zoom))
    updateControls()
  }
  function position(node: HTMLElement, item: Bounds) {
    Object.assign(node.style, { left: item.x + 'px', top: item.y + 'px',
      width: item.width + 'px', height: item.height + 'px' })
  }
  function displayItem(item: FactoryBoardItem, node: HTMLElement) {
    node.dataset.kind = item.kind
    position(node, item)
    const content = el('div', 'af-board-item-content')
    if ('text' in item) content.textContent = item.text
    if(item.kind==='checkbox')node.dataset.checked=String(item.checked)
    if(item.kind==='connector') {
      const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg')
      svg.setAttribute('viewBox','0 0 '+item.width+' '+item.height)
      svg.setAttribute('preserveAspectRatio','none')
      const local=connectorRoute(item).map(p=>[p.x-item.x,p.y-item.y].join(',')).join(' ')
      for(const type of ['hit','line']) {
        const path=doc.createElementNS('http://www.w3.org/2000/svg','polyline')
        path.dataset.connectorPart=type
        path.setAttribute('points',local)
        path.setAttribute('vector-effect','non-scaling-stroke')
        svg.append(path)
      }
      content.append(svg)
      for(const end of ['start','end'] as const) {
        const handle=el('span','af-board-connector-end')
        handle.dataset.connectorEnd=end
        handle.style.left=(item[end].x-item.x)+'px'
        handle.style.top=(item[end].y-item.y)+'px'
        content.append(handle)
      }
      node.replaceChildren(content)
      return
    }
    if ('asset' in item) {
      const { asset } = item
      const caption = el('div', 'af-board-caption')
      caption.textContent = asset.name
      if (item.kind === 'image') {
        const img = el('img')
        img.alt = asset.name
        img.draggable = false
        content.append(img)
        void assetUrl(asset).then(url => { if (url) img.src = url })
      } else {
        const info = el('div', 'af-board-file-info')
        const type = el('span', 'af-board-file-type')
        type.textContent = asset.name.split('.').at(-1)?.slice(0, 8).toUpperCase() || 'FILE'
        info.append(makeIcon(doc, 'document'), type)
        content.append(info)
        if (asset.excerpt) {
          const excerpt = el('div', 'af-board-excerpt')
          excerpt.textContent = asset.excerpt.slice(0, 420)
          content.append(excerpt)
        }
      }
      content.append(caption)
    }
    if ('points' in item) {
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('viewBox', '0 0 ' + item.originalWidth + ' ' + item.originalHeight)
      svg.setAttribute('preserveAspectRatio', 'none')
      const line = doc.createElementNS(svg.namespaceURI!, 'polyline')
      const points = item.points.map(p => p.x + ',' + p.y)
      // A round-capped segment of zero length paints a dot. A one-vertex SVG
      // polyline paints nothing, including when reloading an older tap.
      if (item.kind === 'pen' && points.length === 1) points.push(points[0]!)
      line.setAttribute('points', points.join(' '))
      line.setAttribute('vector-effect', 'non-scaling-stroke')
      svg.append(line)
      if (item.kind === 'arrow' && item.points.length === 2) {
        const head = el('span', 'af-board-arrowhead')
        const first = item.points[0]!, last = item.points[1]!
        const dx = (last.x - first.x) * item.width / item.originalWidth
        const dy = (last.y - first.y) * item.height / item.originalHeight
        head.style.left = last.x / item.originalWidth * 100 + '%'
        head.style.top = last.y / item.originalHeight * 100 + '%'
        head.style.transform = 'translate(-100%, -50%) rotate(' + Math.atan2(dy, dx) + 'rad)'
        content.append(head)
      }
      content.append(svg)
    }
    const handle = el('span', 'af-board-handle')
    handle.dataset.resize = ''
    node.replaceChildren(content, handle)
  }
  function renderItems() {
    let visibleItems = items
    if (transient) {
      visibleItems = items.some(i => i.id === transient!.id)
        ? items.map(i => i.id === transient!.id ? transient! : i) : [...items, transient]
      if (transient.kind === 'frame') visibleItems = framesBelowContent(visibleItems)
    }
    if (gesture?.kind === 'move' || gesture?.kind === 'resize') {
      const front = gesture.kind === 'move' ? gesture.front : gesture.source.id
      visibleItems = raiseBoardItems(visibleItems, selected, front)
    }
    if(gesture?.kind==='move' && gesture.delta && visibleItems.some(item=>item.kind==='connector')) {
      const {x,y}=gesture.delta
      const projected=moveBoardItems(visibleItems,selected,x,y)
      visibleItems=visibleItems.map((item,i)=>item.kind==='connector'?projected[i]!:item)
    } else if(transient) visibleItems=resolveBoardConnections(visibleItems)
    const present = new Set<string>()
    visibleItems.forEach((item, index) => {
      present.add(item.id)
      let record = nodes.get(item.id)
      if (!record) {
        const element = el('div', 'af-board-item')
        element.dataset.item = item.id
        element.setAttribute('data-ui-preserve', '')
        plane.append(element)
        displayItem(item, element)
        record = { element, model: item }
        nodes.set(item.id, record)
      } else if (record.model !== item) {
        const previous = record.model
        if (previous.kind === item.kind && 'asset' in previous && 'asset' in item && previous.asset === item.asset) {
          position(record.element, item)
        } else displayItem(item, record.element)
        record.model = item
      }
      record.element.style.zIndex = String(index + 1)
    })
    for (const [key, record] of nodes) if (!present.has(key)) {
      record.element.remove()
      nodes.delete(key)
    }
    renderSelection()
  }
  function renderSelection() {
    const showSelection = tool !== 'pen'
    for (const [id, record] of nodes) record.element.toggleAttribute('data-selected', showSelection && selected.has(id))
    stage.toggleAttribute('data-multiselect', showSelection && selected.size > 1)
    updateControls()
  }
  function commit(next: FactoryBoardItem[], nextSelection = selected, previousSelection = selected, contentEdited = true) {
    before.push({ items, selected: previousSelection })
    if (before.length > 60) before.shift()
    after.length = 0
    items = resolveBoardConnections(framesBelowContent(next))
    selected = nextSelection
    shapeRevision++
    renderItems()
    return emit(contentEdited)
  }
  function changeItem(value: FactoryBoardItem, nextSelection = selected, previousSelection = selected) {
    commit(items.some(item => item.id === value.id)
      ? items.map(item => item.id === value.id ? value : item) : [...items, value], nextSelection, previousSelection)
  }
  function raiseSelection(next: Set<string>, last?: string, previous = selected) {
    const order = raiseBoardItems(items, next, last)
    if (order !== items) commit(order, next, previous, false)
    else { selected = next; renderSelection() }
  }
  function setTool(value: Tool) {
    clearPendingConnection()
    const switchesPen = (tool === 'pen') !== (value === 'pen')
    tool = value
    portHint.hidden=true
    if (switchesPen) {
      selected = new Set()
      renderSelection()
    } else updateControls()
    stage.focus({ preventScroll: true })
  }
  function scenePoint(point: Point): Point {
    const rect = stage.getBoundingClientRect()
    return { x: (point.x - rect.left - viewport.x) / viewport.zoom,
      y: (point.y - rect.top - viewport.y) / viewport.zoom }
  }
  function center(): Point {
    const rect = stage.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }
  function zoomTo(scale: number, anchor: Point) {
    const point = scenePoint(anchor)
    const zoom = Math.max(.1, Math.min(4, scale))
    viewport = { x: viewport.x + point.x * (viewport.zoom - zoom),
      y: viewport.y + point.y * (viewport.zoom - zoom), zoom }
    applyViewport()
  }
  function fit() {
    if (!items.length) { viewport = emptyFactoryBoard().viewport; applyViewport(); return }
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const item of items) {
      left = Math.min(left, item.x)
      top = Math.min(top, item.y)
      right = Math.max(right, item.x + item.width)
      bottom = Math.max(bottom, item.y + item.height)
    }
    const { width, height } = stage.getBoundingClientRect()
    const zoom = Math.max(.1, Math.min(2, (width - 64) / Math.max(1, right - left), (height - 64) / Math.max(1, bottom - top)))
    viewport = { x: width / 2 - (left + right) / 2 * zoom, y: height / 2 - (top + bottom) / 2 * zoom, zoom }
    applyViewport()
  }

  function editText(item: Extract<FactoryBoardItem, { text: string }>, previousSelection = selected) {
    endEdit?.()
    const input = el('textarea', 'af-board-editor')
    editor = input
    const editorLabels={frame:'画框名称',text:'画板文字',button:'按钮标签',input:'输入框占位文字',checkbox:'复选框标签'}
    input.setAttribute('aria-label',editorLabels[item.kind])
    input.dataset.kind = item.kind
    input.value = item.text
    if (item.kind === 'button') input.style.setProperty('--af-board-button-height', `${item.height}px`)
    position(input, item.kind === 'frame' ? { x: item.x, y: item.y - 29, width: Math.max(146, item.width), height: 27 } :
      { ...item, height: item.kind === 'button' ? item.height : Math.max(42, item.height) })
    plane.append(input)
    nodes.get(item.id)?.element.setAttribute('data-editing', '')
    input.focus()
    input.select()
    const finish = (cancel = false) => {
      if (editor !== input) return
      editor = endEdit = undefined
      nodes.get(item.id)?.element.removeAttribute('data-editing')
      const text = input.value.trimEnd()
      const height = Math.max(item.height, input.scrollHeight)
      input.remove()
      if (!cancel && (text.trim() || isComponent(item.kind)) && text !== item.text) {
        changeItem({ ...item, text, height: item.kind === 'text' ? height : item.height }, selected, previousSelection)
      } else {
        if (!items.some(existing => existing.id === item.id)) selected = previousSelection
        renderItems()
      }
    }
    endEdit = finish
    input.addEventListener('blur', () => finish())
    input.addEventListener('keydown', event => {
      event.stopPropagation()
      if (event.isComposing) return
      if (event.key === 'Escape' || (event.key === 'Enter' && (item.kind !== 'text' || event.ctrlKey || event.metaKey))) {
        event.preventDefault()
        finish(event.key === 'Escape')
        stage.focus()
      }
    })
  }
  async function showPreview(item: Extract<FactoryBoardItem, { asset: FactoryBoardAsset }>) {
    preview?.close()
    const box = el('dialog', 'af-board-preview')
    preview = box
    const header = el('header')
    const title = el('strong')
    title.textContent = item.asset.name
    title.setAttribute('data-ui-preserve', '')
    const close = el('button', 'af-board-button')
    close.type = 'button'
    close.setAttribute('aria-label', '关闭预览')
    close.append(makeIcon(doc, 'close'))
    close.onclick = () => box.close()
    header.append(title, close)
    const body = el('div', 'af-board-preview-body')
    box.append(header, body)
    root.append(box)
    box.addEventListener('close', () => {
      if (preview === box) preview = undefined
      box.remove()
      if (doc.activeElement === doc.body) stage.focus({preventScroll: true})
    }, { once: true })
    box.showModal()
    const url = await assetUrl(item.asset)
    if (preview !== box || disposed) return
    if (!url) { body.textContent = '无法读取此文件'; return }
    if (item.kind === 'image') {
      const img = el('img')
      img.alt = item.asset.name
      img.src = url
      body.append(img)
    } else if (item.asset.mime === 'application/pdf') {
      const frame = el('iframe')
      frame.title = item.asset.name
      frame.src = url
      body.append(frame)
    } else if (item.asset.excerpt || options.readDocument && /\.(docx|xlsx|pptx)$/i.test(item.asset.name)) {
      const pre = el('pre')
      pre.textContent = item.asset.excerpt || '正在读取文档…'
      pre.toggleAttribute('data-ui-preserve', Boolean(item.asset.excerpt))
      body.append(pre)
      const blob = await readFactoryBoardAsset(item.asset.id).catch(() => undefined)
      if (blob && preview === box) {
        try {
          const text = options.readDocument ? (await options.readDocument(blob, item.asset.name, 240000)).text :
            (await blob.slice(0, 960000).text()).slice(0, 240000)
          pre.toggleAttribute('data-ui-preserve', Boolean(text))
          pre.textContent = text || '文档中没有可预览的正文。'
        } catch { pre.removeAttribute('data-ui-preserve'); pre.textContent = '无法读取正文，可下载原文件。' }
      }
    } else body.textContent = '此格式可下载后查看。'
    const download = el('a')
    download.href = url
    download.download = item.asset.name
    download.textContent = '下载原文件'
    header.insertBefore(download, close)
  }
  async function insertFiles(files: File[], point: Point) {
    for (let index = 0; index < files.length && !disposed; index++) {
      const file = files[index]!
      try {
        const asset: FactoryBoardAsset = { id: id(), name: file.name, mime: file.type, size: file.size }
        const path = options.filePath?.(file)
        if (path) asset.path = path
        const isImage = file.type.startsWith('image/')
        if (!isImage && (file.type.startsWith('text/') || /\.(md|txt|csv|tsv|json|ya?ml|log)$/i.test(file.name))) {
          asset.excerpt = (await file.slice(0, 16000).text()).slice(0, 4000)
        }
        if (disposed) return
        await currentAssetStorage().write(asset.id, file)
        if (disposed) return
        const item: FactoryBoardItem = {
          kind: isImage ? 'image' : 'document', id: id(), asset,
          x: point.x + index * 24, y: point.y + index * 24, width: isImage ? 260 : 225,
          height: isImage ? 180 : asset.excerpt ? 128 : 80
        }
        if (isImage) {
          const local = win.URL.createObjectURL(file)
          urls.add(local)
          assetUrls.set(asset.id, Promise.resolve(local))
          const img = el('img')
          img.src = local
          try {
            await img.decode()
            const scale = Math.min(1, 360 / img.naturalWidth, 300 / img.naturalHeight)
            item.width = Math.max(1, Math.round(img.naturalWidth * scale))
            item.height = Math.max(1, Math.round(img.naturalHeight * scale))
          } catch { /* Unsupported image codecs retain a named attachment and its original bytes. */ }
        }
        if (disposed) return
        changeItem(item, gesture ? selected : new Set([item.id]))
        if (!gesture) setTool('select')
      } catch (error) {
        const reason = error instanceof Error && error.message === '单份画板附件最多支持 64 MB。' ? error.message : '请检查可用存储空间后重试。'
        notify('未能保存文件「' + file.name + '」。' + reason)
      }
    }
  }
  function showMenu(cursor?: Point, toolbarAnchor=menuButton) {
    endEdit?.()
    const modifier = /Mac|iPad|iPhone/.test(win.navigator.platform) ? '⌘' : 'Ctrl+'
    const multiple = selected.size > 1
    const target = selected.size === 1 ? items.find(item => selected.has(item.id)) : undefined
    const specific = []
    if (target && 'text' in target) specific.push({action: 'edit-text', label: {frame:'重命名画框',text:'编辑文字',button:'编辑按钮标签',input:'编辑占位文字',checkbox:'编辑选项标签'}[target.kind]})
    if (target?.kind==='checkbox') specific.push({action:'toggle-check',label:target.checked?'取消勾选':'设为勾选'})
    if (target?.kind==='connector') specific.push({action:'change-route',label:target.style==='straight'?'改为折线':'改为直线'})
    if (target && 'asset' in target) specific.push({action: 'preview-file', label: target.kind === 'image' ? '预览图片' : '预览文档'})
    const location = cursor && scenePoint(cursor)
    const hitIds = new Set(cursor && doc.elementsFromPoint(cursor.x, cursor.y).flatMap(node => {
      const id = node.closest<HTMLElement>('[data-item]')?.dataset.item
      return id && stage.contains(node) ? [id] : []
    }))
    menu.open([
      specific,
      !cursor || !selected.size ? [{action: 'image', label: '插入图片…'}, {action: 'document', label: '插入文档…'}] : [],
      selected.size ? [
        {action: 'duplicate', label: multiple ? '创建所选对象的副本' : '创建副本', shortcut: modifier + 'D'},
        {action: 'delete', label: multiple ? '删除所选对象' : '删除对象', shortcut: '⌫'}
      ] : [],
      hitIds.size > 1 ? [{action: 'layers', label: '选择重叠对象…'}] : [],
      [{action: 'undo', label: '撤销', shortcut: modifier + 'Z', disabled: !before.length},
       {action: 'redo', label: '重做', shortcut: modifier + 'Shift+Z', disabled: !after.length}],
      [{action: 'select-all', label: '全选', shortcut: modifier + 'A', disabled: !items.length},
       {action: 'fit', label: '缩放至全部内容', shortcut: '1', disabled: !items.length}]
    ], action => {
      if (action === 'layers') {
        const layers = items.flatMap((item, index) => {
          if (!hitIds.has(item.id)) return []
          const name = 'text' in item ? item.text : 'asset' in item ? item.asset.name : ''
          return [{action:item.id, label:[kindNames[item.kind], name.trim().slice(0,38), '图层 ' + (index + 1)].filter(Boolean).join(' · ')}]
        }).reverse()
        menu.open([layers], id => raiseSelection(new Set([id]), id), cursor, toolbarAnchor)
      }
      else if (action === 'edit-text' && target && 'text' in target) editText(target)
      else if (action==='toggle-check' && target?.kind==='checkbox')changeItem({...target,checked:!target.checked})
      else if (action==='change-route' && target?.kind==='connector')
        changeItem(makeConnector(target.id,target.style==='straight'?'elbow':'straight',target.start,target.end))
      else if (action === 'preview-file' && target && 'asset' in target) void showPreview(target)
      else run(action, location)
    }, cursor, toolbarAnchor, toolbarAnchor === more ? {label:'画板菜单', back: () => showOverflow('menu')} : undefined)
  }
  function run(action: string, location?: Point, overflowTrigger?: HTMLButtonElement) {
    if (gesture) return
    clearPendingConnection()
    endEdit?.()
    if (action === 'overflow') {
      if (menu.trigger === more) menu.close(true)
      else showOverflow()
      return
    }
    if(action==='components' || action==='connections') {
      const trigger=action==='components'?componentButton:connectorButton
      if(menu.trigger === trigger){menu.close(true);return}
      const choices: [Tool,string][]=action==='components'?[['button','按钮'],['input','输入框'],['checkbox','复选框']]:
        [['straight','直线'],['elbow','折线']]
      menu.open([choices.map(([action,label])=>({action,label,checked:tool===action}))],value=>setTool(value as Tool),
        undefined, overflowTrigger || trigger, overflowTrigger ? {
          label: trigger.dataset.factoryBoardLabel!, back: () => showOverflow(action)
        } : undefined)
      return
    }
    if (action === 'menu') {
      if (menuButton.getAttribute('aria-expanded') === 'true') menu.close(true)
      else showMenu(undefined, overflowTrigger)
      return
    }
    menu.close()
    if (persistentTools.includes(action as Tool)) { setTool(action as Tool); return }
    if (action === 'image' || action === 'document') {
      insertPoint = location
      picker.accept = action === 'image' ? 'image/*' : ''
      picker.value = ''
      picker.click()
      return
    }
    if (action === 'undo' || action === 'redo') {
      const stack = action === 'undo' ? before : after
      if (!stack.length) return
      ;(action === 'undo' ? after : before).push({ items, selected })
      const restored = stack.pop()!
      items = restored.items
      selected = restored.selected
      shapeRevision++
      renderItems()
      emit(true)
    } else if (action === 'select-all') {
      selected = new Set(items.map(item => item.id))
      renderSelection()
    } else if (action === 'delete' && selected.size) {
      commit(items.filter(item => !selected.has(item.id)), new Set())
    } else if (action === 'duplicate' && selected.size) {
      const copies = copyBoardItems(items,selected,id)
      commit([...items, ...copies], new Set(copies.map(item => item.id)))
    } else if (['plus', 'minus', 'reset', 'fit'].includes(action)) {
      if (action === 'fit') fit()
      else zoomTo(action === 'reset' ? 1 : viewport.zoom * (action === 'plus' ? 1.25 : .8), center())
      emitViewport()
    }
    stage.focus({ preventScroll: true })
  }
  function handleToolbar(event: MouseEvent) {
    const action = (event.target as Element).closest<HTMLElement>('button')?.dataset.action
    if (action) run(action)
  }
  bar.addEventListener('click', handleToolbar)
  picker.onchange = () => {
    const midpoint = scenePoint(center())
    void insertFiles(Array.from(picker.files || []), insertPoint ?? { x: midpoint.x - 100, y: midpoint.y - 55 })
    insertPoint = undefined
  }
  stage.addEventListener('dragover', event => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
    stage.dataset.drop = ''
  })
  stage.addEventListener('dragleave', event => {
    if (!(event.relatedTarget instanceof win.Node) || !stage.contains(event.relatedTarget)) delete stage.dataset.drop
  })
  stage.addEventListener('drop', event => {
    delete stage.dataset.drop
    if (!event.dataTransfer?.files.length) return
    event.preventDefault()
    event.stopPropagation()
    void insertFiles(Array.from(event.dataTransfer.files), scenePoint({ x: event.clientX, y: event.clientY }))
  })
  stage.addEventListener('dblclick', event => {
    if (editor || tool !== 'select') return
    const hit = doc.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-item]')
    const item = items.find(i => i.id === hit?.dataset.item)
    if (item && 'text' in item) editText(item)
    else if (item && 'asset' in item) void showPreview(item)
  })
  stage.addEventListener('contextmenu', event => {
    const origin = event.target as Element
    if (origin.closest('textarea')) return
    event.preventDefault()
    event.stopPropagation()
    if (gesture) {
      if (!event.ctrlKey) return
      // macOS can begin a primary-button gesture before delivering Control-click.
      finishGesture(undefined, true)
    }
    endEdit?.()
    const id = origin.closest<HTMLElement>('[data-item]')?.dataset.item
    if (id) raiseSelection(selected.has(id) ? selected : new Set([id]), id)
    else { selected = new Set(); renderSelection() }
    showMenu({x: event.clientX, y: event.clientY})
  })
  function marqueeSelection(drag: Extract<Gesture, {kind:'marquee'}>, bounds: Bounds, released: boolean) {
    const ids = Math.hypot(bounds.width,bounds.height) * viewport.zoom >= 3
      ? itemsInBoardMarquee(items,bounds,drag.frame) : released && drag.frame ? [drag.frame] : []
    return selectBoardItems(selectionAtStart,ids,drag.mode)
  }
  function paintMarquee() {
    marqueeFrame = 0
    if (gesture?.kind !== 'marquee') return
    const bounds = boardMarqueeBounds(gesture.start, gesture.end)
    selected = marqueeSelection(gesture,bounds,false)
    renderSelection()
    const screen = marqueeScreenStyle({
      left: bounds.x * viewport.zoom + viewport.x, top: bounds.y * viewport.zoom + viewport.y,
      width: bounds.width * viewport.zoom, height: bounds.height * viewport.zoom
    }, stage)
    position(marquee, {x: screen.left, y: screen.top, width: screen.width, height: screen.height})
    marquee.style.setProperty('--odyssey-marquee-stroke', screen['--odyssey-marquee-stroke'])
  }
  function clearPendingConnection() {
    if(!pendingConnection)return
    pendingConnection=undefined
    transient=undefined
    portHint.hidden=true
    renderItems()
  }
  function portAt(point:Point) {
    const end=snapConnectorEnd(point,items,12/viewport.zoom)
    portHint.hidden=!end.anchor
    if(end.anchor){portHint.style.left=end.x+'px';portHint.style.top=end.y+'px'}
    return end
  }
  stage.addEventListener('pointerdown', event => {
    if (gesture || event.button > 1 || (event.target as Element).closest('textarea')) return
    endEdit?.()
    menu.close()
    stage.focus({ preventScroll: true })
    const screen = { x: event.clientX, y: event.clientY }, start = scenePoint(screen)
    selectionAtStart = selected
    if (spaceDown || tool === 'pan' || event.button === 1) {
      gesture = { kind: 'pan', start: screen, viewport: { ...viewport } }
    } else if (tool === 'select') {
      const target = event.target as HTMLElement
      const hit = target.closest<HTMLElement>('[data-item]')?.dataset.item
      const source = items.find(item => item.id === hit)
      const mode = boardSelectionMode(event, win.navigator.platform)
      // The interior remains usable canvas even when its frame is selected.
      // Its caption and edge move the frame, and its handle resizes it.
      const inset = 5 / viewport.zoom
      const frameInterior = source?.kind === 'frame' && !target.closest('[data-resize]') &&
        start.x > source.x + inset && start.x < source.x + source.width - inset &&
        start.y > source.y + inset && start.y < source.y + source.height - inset
      if (!source || frameInterior) {
        gesture = { kind: 'marquee', start, end: start, mode, frame: source?.id }
        paintMarquee()
        marquee.hidden = false
      } else if (source.kind==='connector' && target.closest('[data-connector-end]')) {
        const end=target.closest<HTMLElement>('[data-connector-end]')!.dataset.connectorEnd as 'start'|'end'
        gesture={kind:'connect',source,end,creating:false}
      } else if (target.closest('[data-resize]')) {
        selected = new Set([source.id])
        gesture = { kind: 'resize', start, source }
      } else if (event.shiftKey || primaryShortcutModifier(event, win.navigator.platform)) {
        const next = selectBoardItems(selected, [source.id], 'toggle')
        if (next.has(source.id)) raiseSelection(next, source.id)
        else selected = next
      } else {
        if (!selected.has(source.id)) selected = new Set([source.id])
        gesture = { kind: 'move', start, sources: items.filter(item => selected.has(item.id)), front: source.id }
      }
      if (gesture?.kind === 'move' || gesture?.kind === 'resize') renderItems()
      else renderSelection()
    } else if(tool==='straight' || tool==='elbow') {
      const at=portAt(start), source=pendingConnection??makeConnector(id(),tool,at,at)
      gesture={kind:'connect',source,end:'end',creating:true,secondClick:!!pendingConnection}
      pendingConnection=undefined
      selected=new Set([source.id])
      transient=makeConnector(source.id,source.style,source.start,at)
      renderItems()
    } else {
      const key = id()
      const frameName = '画框 ' + (items.filter(item => item.kind === 'frame').length + 1)
      gesture = { kind: 'draw', start, tool, id: key, trail: [start], frameName }
      selected = new Set(tool === 'pen' ? [] : [key])
      transient = shapeAt(tool, start, start, [start], key, frameName)
      renderItems()
    }
    if (gesture) {
      pointer = event.pointerId
      if (event.isTrusted) stage.setPointerCapture(event.pointerId)
      stage.dataset.gesture = gesture.kind
    }
    event.preventDefault()
  })
  function updateGesture(event: PointerEvent) {
    if(!gesture && (tool==='straight' || tool==='elbow')) {
      const end=portAt(scenePoint({x:event.clientX,y:event.clientY}))
      if(pendingConnection){transient=makeConnector(pendingConnection.id,pendingConnection.style,pendingConnection.start,end);renderItems()}
      return
    }
    if (!gesture || event.pointerId !== pointer) return
    if (keepsPointerGesture() && event.type === 'pointermove' && !(event.buttons & 1)) {
      // The release may have gone to an iframe or another window. A subsequent
      // hover is not part of the drag.
      finishAtLastPoint()
      return
    }
    const screen = { x: event.clientX, y: event.clientY }
    if (gesture.kind === 'pan') {
      viewport = { ...gesture.viewport, x: gesture.viewport.x + screen.x - gesture.start.x,
        y: gesture.viewport.y + screen.y - gesture.start.y }
      applyViewport()
      return
    }
    const point = scenePoint(screen)
    if(gesture.kind==='connect') {
      const {source,end}=gesture, at=portAt(point)
      transient=makeConnector(source.id,source.style,end==='start'?at:source.start,end==='end'?at:source.end)
      renderItems()
      return
    }
    if (gesture.kind === 'marquee') {
      gesture.end = point
      if (!marqueeFrame) marqueeFrame = win.requestAnimationFrame(paintMarquee)
      return
    }
    const dx = point.x - gesture.start.x, dy = point.y - gesture.start.y
    const distance = Math.hypot(dx, dy) * viewport.zoom
    if (gesture.kind === 'move') {
      if (!gesture.delta && distance < 2) return
      gesture.delta = { x: dx, y: dy }
      for (const source of gesture.sources) {
        if(source.kind==='connector')continue
        const node = nodes.get(source.id)?.element
        if (node) node.style.translate = dx + 'px ' + dy + 'px'
      }
      if(items.some(item=>item.kind==='connector'))renderItems()
      return
    }
    if (gesture.kind === 'draw') {
      if (gesture.tool === 'pen') {
        const trail = gesture.trail
        const sample = (p: Point, exact: boolean) => {
          const last = trail.at(-1)!
          const dx = p.x - last.x, dy = p.y - last.y
          if (exact ? dx !== 0 || dy !== 0 : Math.hypot(dx, dy) * viewport.zoom >= 1) trail.push(p)
        }
        // Fast pen input can provide several real positions in one pointermove.
        for (const e of event.getCoalescedEvents?.() ?? []) {
          sample({ x: point.x + (e.clientX - screen.x) / viewport.zoom,
            y: point.y + (e.clientY - screen.y) / viewport.zoom }, false)
        }
        sample(point, event.type === 'pointerup')
      }
      transient = shapeAt(gesture.tool, gesture.start, point, gesture.trail, gesture.id, gesture.frameName)
    } else {
      if (!transient && distance < 2) return
      transient = { ...gesture.source, width: Math.max(4, gesture.source.width + dx), height: Math.max(4, gesture.source.height + dy) }
    }
    renderItems()
  }
  stage.addEventListener('pointermove', updateGesture)
  stage.addEventListener('pointerleave',()=>{portHint.hidden=true})
  function finishGesture(event: PointerEvent | undefined, cancel: boolean) {
    if (!gesture || (event && event.pointerId !== pointer)) return
    if (!cancel && event) updateGesture(event)
    const done = gesture
    const captured = pointer
    if (done.kind === 'move') {
      for (const source of done.sources) nodes.get(source.id)?.element.style.removeProperty('translate')
    }
    if (done.kind === 'marquee') {
      if (marqueeFrame) win.cancelAnimationFrame(marqueeFrame)
      marqueeFrame = 0
      marquee.hidden = true
      if (!cancel) {
        const bounds = boardMarqueeBounds(done.start, done.end)
        selected = marqueeSelection(done,bounds,true)
      } else selected = done.mode === 'replace' ? new Set() : selectionAtStart
    }
    let result = transient
    transient = gesture = undefined
    pointer = -1
    portHint.hidden=true
    delete stage.dataset.gesture
    if (stage.hasPointerCapture(captured)) stage.releasePointerCapture(captured)
    if (done.kind === 'marquee') {
      if (!cancel && (done.mode === 'replace' || [...selected].some(id => !selectionAtStart.has(id)))) {
        raiseSelection(selected, undefined, selectionAtStart)
      } else renderSelection()
      return
    }
    if (cancel) {
      if (done.kind === 'pan') { viewport = done.viewport; applyViewport() }
      selected = selectionAtStart
      renderItems()
      return
    }
    if (done.kind === 'pan') { emitViewport(); return }
    if (done.kind === 'move') {
      const delta = done.delta
      let order = raiseBoardItems(items, selected, done.front)
      if (delta && (delta.x || delta.y)) {
        const moving = new Set(done.sources.map(item => item.id))
        order = moveBoardItems(order,moving,delta.x,delta.y)
      }
      if (order !== items) commit(order, selected, selectionAtStart, !!delta && (delta.x !== 0 || delta.y !== 0))
      return
    }
    if (done.kind === 'resize') {
      const order = raiseBoardItems(items, selected, done.source.id)
      if (result) commit(order.map(item => item.id === result!.id ? result! : item), selected, selectionAtStart)
      else if (order !== items) commit(order, selected, selectionAtStart, false)
      return
    }
    if (!result) return
    if(done.kind==='connect' && result.kind==='connector') {
      if(done.creating && Math.hypot(result.start.x-result.end.x,result.start.y-result.end.y)*viewport.zoom<2) {
        selected=selectionAtStart
        if(!done.secondClick)pendingConnection=done.source
        renderItems()
        return
      }
      if(done.creating)setTool('select')
      changeItem(result,selected,selectionAtStart)
      return
    }
    if (done.kind === 'draw') {
      if(isComponent(done.tool)) {
        const defaults=components[done.tool]
        result={...result,width:result.width<4?defaults.width:Math.max(30,result.width),
          height:result.height<4?defaults.height:Math.max(22,result.height)}
      }
      if (done.tool !== 'pen' && result.width < 4 && result.height < 4) {
        if (done.tool === 'arrow') {
          result = shapeAt('arrow', done.start, { x: done.start.x + 90, y: done.start.y - 40 }, [], done.id, '')
        } else {
          const { width, height } = prototypeShapeSizes[done.tool]
          result = { ...result, width, height }
        }
      }
      if (result.kind === 'text') {
        // Newly created empty labels remain transient until the user types.
        setTool('select')
        renderItems()
        editText({ ...result, width: Math.max(result.width, 60), height: Math.max(result.height, 32) }, selectionAtStart)
        return
      }
      if (done.tool !== 'pen') setTool('select')
    }
    changeItem(result, selected, selectionAtStart)
  }
  function keepsPointerGesture() {
    return gesture?.kind === 'move' || gesture?.kind === 'resize' || gesture?.kind === 'marquee' || gesture?.kind === 'draw'
  }
  function finishAtLastPoint() {
    // A real release can place a default-size shape. Losing the window before
    // the first movement must not insert one or open a new text editor.
    const unfinished = gesture?.kind === 'draw' && gesture.tool !== 'pen' &&
      (gesture.tool === 'text' || !transient || (transient.width < 4 && transient.height < 4))
    finishGesture(undefined, !keepsPointerGesture() || unfinished)
  }
  function finishDrawing() {
    if (gesture?.kind === 'draw') finishAtLastPoint()
  }
  stage.addEventListener('pointerup', event => finishGesture(event, false))
  stage.addEventListener('pointercancel', event => finishGesture(event, true))
  stage.addEventListener('lostpointercapture', event => {
    if (event.target !== stage || event.pointerId !== pointer) return
    if (!keepsPointerGesture()) finishGesture(undefined, true)
  })
  // Losing capture changes where Chromium delivers subsequent events. Follow
  // this pointer through the document until release, cancellation or blur.
  function followPointer(event: PointerEvent) {
    if (!keepsPointerGesture() || event.pointerId !== pointer) return
    if (event.type === 'pointerdown') {
      if (event.button === 0) finishAtLastPoint()
    } else if (!stage.contains(event.target as Node)) {
      if (event.type === 'pointermove') updateGesture(event)
      else finishGesture(event, event.type === 'pointercancel')
    }
  }
  const pointerEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
  for (const name of pointerEvents) doc.addEventListener(name, followPointer, true)
  stage.addEventListener('wheel', event => {
    if (editor) return
    event.preventDefault()
    event.stopPropagation()
    if (gesture) return
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1
    if (event.ctrlKey || event.metaKey) zoomTo(viewport.zoom * Math.exp(-event.deltaY * scale * (event.ctrlKey ? .008 : .002)),
      { x: event.clientX, y: event.clientY })
    else {
      const horizontalWheel = event.shiftKey && !event.deltaX
      viewport = { ...viewport, x: viewport.x - (horizontalWheel ? event.deltaY : event.deltaX) * scale,
        y: viewport.y - (horizontalWheel ? 0 : event.deltaY) * scale }
    }
    applyViewport()
    win.clearTimeout(viewTimer)
    viewTimer = win.setTimeout(() => { viewTimer = 0; emitViewport() }, 120)
  }, { passive: false })
  root.addEventListener('keydown', event => {
    if (editor || preview || event.isComposing || event.altKey) return
    const key = event.key.toLowerCase()
    if (gesture) {
      if (key === 'escape') {
        event.preventDefault(); event.stopPropagation()
        const moving = gesture.kind === 'move'
        finishGesture(undefined, true)
        if (moving) { selected = new Set(); renderSelection() }
      }
      return
    }
    if (event.target === stage && (key === 'contextmenu' || (key === 'f10' && event.shiftKey))) {
      event.preventDefault()
      event.stopPropagation()
      const first = items.find(item => selected.has(item.id))
      const rect = first && nodes.get(first.id)?.element.getBoundingClientRect()
      showMenu(rect ? {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2} : center())
      return
    }
    const modifier = event.metaKey || event.ctrlKey
    let action: string | undefined
    if (modifier) action = key === 'z' ? event.shiftKey ? 'redo' : 'undo' :
      key === 'y' ? 'redo' : key === 'd' ? 'duplicate' : key === 'a' ? 'select-all' : undefined
    else if (key === 'escape') {
      menu.close()
      selected = new Set()
      setTool('select')
      renderItems()
    } else {
      const keys: Record<string, string> = { v: 'select', h: 'pan', r: 'rect', f: 'frame', t: 'text', a: 'arrow', p: 'pen',
        delete: 'delete', backspace: 'delete', '+': 'plus', '=': 'plus', '-': 'minus', '0': 'reset', '1': 'fit' }
      action = keys[key]
      if (!action) return
    }
    if (modifier && !action) return
    event.preventDefault()
    event.stopPropagation()
    if (action) run(action)
  })
  function onSpaceDown(event: KeyboardEvent) {
    if (event.code !== 'Space' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || editor || preview || gesture ||
        (event.target instanceof win.Element && event.target.closest('input,textarea,select,button,[contenteditable=true]')) ||
        (doc.activeElement !== stage && !stage.matches(':hover'))) return
    event.preventDefault()
    spaceDown = true
    updateControls()
  }
  function clearSpace() { if (spaceDown) { spaceDown = false; updateControls() } }
  function onKeyUp(event: KeyboardEvent) { if (event.code === 'Space') clearSpace() }
  function interruptInteraction() { finishAtLastPoint(); clearPendingConnection(); clearSpace() }
  function visibilityChanged() { if (doc.hidden) interruptInteraction() }
  win.addEventListener('keydown', onSpaceDown, true)
  win.addEventListener('keyup', onKeyUp)
  win.addEventListener('blur', interruptInteraction)
  win.addEventListener('pagehide', interruptInteraction)
  doc.addEventListener('visibilitychange', visibilityChanged)
  applyViewport()
  renderItems()
  toolbar.fit()
  function dispose() {
    interruptInteraction()
    endEdit?.()
    disposed = true
    if (viewTimer) { win.clearTimeout(viewTimer); emitViewport() }
    win.clearTimeout(notifyTimer)
    win.removeEventListener('keydown', onSpaceDown, true)
    win.removeEventListener('keyup', onKeyUp)
    win.removeEventListener('blur', interruptInteraction)
    win.removeEventListener('pagehide', interruptInteraction)
    doc.removeEventListener('visibilitychange', visibilityChanged)
    for (const name of pointerEvents) doc.removeEventListener(name, followPointer, true)
    toolbar.dispose()
    menu.dispose()
    preview?.close()
    for (const url of urls) win.URL.revokeObjectURL(url)
    root.remove()
  }
  function prepareGeneration() {
    interruptInteraction()
    endEdit?.()
    preview?.close()
    menu.close()
  }
  function prototypeRevision() { return shapeRevision }
  function readPrototype(offset = 0) {
    const { width, height } = stage.getBoundingClientRect()
    const { x, y, zoom } = viewport
    return readPrototypePage(items, offset, { x: -x / zoom, y: -y / zoom, width: width / zoom, height: height / zoom })
  }
  async function editPrototype(changes: unknown, expected: number) {
    const checkRevision = () => {
      if (disposed || expected !== shapeRevision) throw Error('原型画板已变更，请重新读取后再编辑。')
    }
    checkRevision()
    if (savingPrototype) throw Error('原型画板正在保存上一批修改。')
    if ((gesture && gesture.kind !== 'pan') || pendingConnection) throw Error('请先完成当前的画板操作。')
    const { next, created, updated, removed } = applyPrototypeChanges(items, changes, id)
    endEdit?.()
    checkRevision()

    const previous = { items, selected, before: before.slice(), after: after.slice(), viewport }
    const surviving = new Set(next.map(item => item.id))
    const nextSelection = new Set([...selected].filter(itemId => surviving.has(itemId)))
    const revision = shapeRevision + 1
    savingPrototype = true
    let saved = false
    try {
      const persistence = commit(next, nextSelection)
      if (!persistence) throw Error('无法确认原型画板已保存。')
      await persistence
      saved = true
      return { saved: true as const, created, updated, removed, revision }
    } catch (error) {
      if (shapeRevision === revision) {
        items = previous.items
        selected = selected === nextSelection ? previous.selected : new Set([...selected].filter(itemId => !created.includes(itemId)))
        before.splice(0, before.length, ...previous.before)
        after.splice(0, after.length, ...previous.after)
        shapeRevision++
        if (!disposed) renderItems()
        await emit(false, true)
      }
      throw error
    } finally {
      savingPrototype = false
      const saveViewport = pendingViewportSave && (!saved || viewport !== previous.viewport)
      pendingViewportSave = false
      if (saveViewport && !disposed) emitViewport()
    }
  }
  return Object.assign(dispose, { finishDrawing, prepareGeneration, prototypeRevision, readPrototype, editPrototype })
}
