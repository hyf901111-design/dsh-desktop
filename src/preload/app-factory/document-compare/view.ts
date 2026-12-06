import { compareDocuments, textDocument, type ChangeKind, type CompareDocument, type CompareRow } from './compare'
import { readCompareFile } from './documents'
import { exampleInsights, exampleLeft, exampleRight } from './example'

type Side = 'left' | 'right'
type Filter = 'all' | ChangeKind
type Tab = 'diff' | 'ai'
const sides = ['left', 'right'] as const
const sideNames = { left: '旧稿', right: '新稿' }
const labels: Record<Filter, string> = { all: '全部', added: '新增', removed: '删除', modified: '修改' }
const query = <T extends HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text !== undefined) element.textContent = text
  return element
}
const button = (className: string, text: string, action: () => void) => {
  const element = make('button', className, text)
  element.type = 'button'
  element.onclick = action
  return element
}

const documents = query('#documents')
const workspace = query('#workspace')
const inspector = query('#inspector')
const inspectorToggle = query<HTMLButtonElement>('#inspector-toggle')
const differenceList = query('#difference-list')
const filters = query('#filters')
const search = query<HTMLInputElement>('#search')
const sync = query<HTMLInputElement>('#sync')
const onlyChanges = query<HTMLInputElement>('#changes-only')
const stepPrevious = query<HTMLButtonElement>('#previous')
const stepNext = query<HTMLButtonElement>('#next')
const exportButton = query<HTMLButtonElement>('#export')
const position = query('#position')
const notification = query('#notice')
const aiContent = query('#ai-content')
const pasteDialog = query<HTMLDialogElement>('#paste-dialog')
const pastedText = query<HTMLTextAreaElement>('#pasted-text')
const tabs = { diff: query<HTMLButtonElement>('#diff-tab'), ai: query<HTMLButtonElement>('#ai-tab') }
const panels = { diff: query('#diff-panel'), ai: query('#ai-panel') }

const fileSlots = { left: query('[data-side=left]'), right: query('[data-side=right]') }
const files: Partial<Record<Side, CompareDocument>> = {}
const inputVersion = { left: 0, right: 0 }
const busy = new Set<Side>()
const expanded = new Set<number>()
let pasteSide: Side = 'left'
let rows: CompareRow[] = []
let changes: CompareRow[] = []
let selected: number | undefined
let activeFilter: Filter = 'all'
let activeTab: Tab = 'diff'
let analysis: 'all' | 'selected' | undefined
let notifyTimer: number | undefined

function showNotice(message = '', kind: 'info' | 'error' = 'info') {
  window.clearTimeout(notifyTimer)
  notification.hidden = !message
  notification.textContent = message
  notification.dataset.kind = kind
  if (message && kind === 'info') notifyTimer = window.setTimeout(() => showNotice(), 3600)
}

function titleOf(row: CompareRow) {
  const block = row.right ?? row.left!
  return block.label ?? (['heading', 'title'].includes(block.style) ? block.text : block.location ?? `第 ${block.number} 段`)
}

function summaryOf(row: CompareRow) {
  const condensed = (value: string) => value.replace(/\s+/gu, ' ').trim()
  const old = condensed(row.leftFragments?.filter(part => part.changed).map(part => part.text).join(' · ') ?? row.left?.text ?? '')
  const updated = condensed(row.rightFragments?.filter(part => part.changed).map(part => part.text).join(' · ') ?? row.right?.text ?? '')
  if (row.kind === 'modified' && old && updated) return `${old} → ${updated}`
  return old || updated
}

function shownChanges() {
  const term = search.value.trim().toLocaleLowerCase()
  return changes.filter(row => (activeFilter === 'all' || row.kind === activeFilter)
    && (!term || [titleOf(row), row.left?.text, row.right?.text].some(value => value?.toLocaleLowerCase().includes(term))))
}

function isDemoPair() {
  return files.left === exampleLeft && files.right === exampleRight
}

function changeBadge(row: CompareRow) {
  const badge = make('span', 'kind-badge', labels[row.kind as ChangeKind])
  badge.dataset.kind = row.kind
  return badge
}

function renderDifferenceList() {
  const shown = shownChanges()
  const buttons = (['all', 'added', 'removed', 'modified'] as const).map(kind => {
    const count = kind === 'all' ? changes.length : changes.filter(row => row.kind === kind).length
    const item = button('filter-button', labels[kind], () => {
      activeFilter = kind
      renderDifferenceList()
      filters.querySelector<HTMLButtonElement>(`[data-filter="${kind}"]`)?.focus()
    })
    item.dataset.filter = kind
    item.append(make('span', 'count', String(count)))
    item.setAttribute('aria-pressed', String(kind === activeFilter))
    return item
  })
  filters.replaceChildren(...buttons)
  differenceList.replaceChildren(...shown.map(row => {
    const item = button('difference-item', '', () => selectChange(row.changeId!, true))
    item.dataset.change = String(row.changeId)
    const content = make('span', 'difference-copy')
    content.append(make('strong', '', titleOf(row)), make('span', 'difference-summary', summaryOf(row)))
    item.append(changeBadge(row), content, make('span', 'item-arrow', '›'))
    return item
  }))
  if (!shown.length) differenceList.append(make('p', 'no-results', changes.length ? '没有符合条件的差异。' : rows.length ? '两个版本的正文一致。' : '载入两个版本后，在这里逐项审阅。'))
  paintSelection(false)
}

function renderAi() {
  const current = changes.find(row => row.changeId === selected)
  const ready = isDemoPair() && changes.length > 0
  const heading = make('div', 'ai-heading')
  heading.append(make('h2', '', '变更解读'), make('span', 'ai-caption', ready ? '样例回放' : '本地预览'))

  const actions = make('div', 'ai-actions')
  const all = button('button', '总结全部差异', () => { analysis = 'all'; renderAi() })
  const one = button('button', '解读当前差异', () => { analysis = 'selected'; renderAi() })
  all.disabled = !ready
  one.disabled = !ready || !current
  all.setAttribute('aria-pressed', String(analysis === 'all'))
  one.setAttribute('aria-pressed', String(analysis === 'selected'))
  actions.append(all, one)
  aiContent.replaceChildren(heading, actions)
  if (!ready) {
    const text = make('p', 'ai-note', '此预览暂未接入 EWork 账号模型。载入内置样例可以查看解读和原文定位的效果。')
    aiContent.append(text, button('button recovery-button', '载入样例', () => { loadExample(); openTab('ai', false, 'all') }))
    return
  }
  if (!analysis) {
    aiContent.append(make('p', 'ai-note', '可以查看整体改动，也可以单独解读当前这一处。点击引用可定位左右原文。'))
    return
  }
  const reviewed = analysis === 'selected' ? (current ? [current] : []) : changes
  for (const row of reviewed) {
    const insight = exampleInsights.get(titleOf(row))
    if (!insight) continue
    const article = make('article', 'insight')
    article.append(make('h3', '', titleOf(row)), make('p', '', insight))
    article.append(button('evidence-link', `↗ 查看原文 · 差异 ${row.changeId}`, () => selectChange(row.changeId!, true)))
    aiContent.append(article)
  }
}

function openTab(tab: Tab, focus = false, initial?: 'all' | 'selected') {
  activeTab = tab
  if (initial) analysis = initial
  for (const name of ['diff', 'ai'] as const) {
    const current = tab === name
    tabs[name].setAttribute('aria-selected', String(current))
    tabs[name].tabIndex = current ? 0 : -1
    panels[name].hidden = !current
  }
  if (tab === 'ai') renderAi()
  if (focus) tabs[tab].focus()
}

function documentCell(row: CompareRow, side: Side) {
  const block = row[side]
  const cell = make('div', `document-cell side-${side}`)
  cell.dataset.kind = row.kind
  if (row.changeId) cell.dataset.change = String(row.changeId)
  const line = make('span', 'line-number', block ? String(block.number) : '')
  line.setAttribute('aria-hidden', 'true')
  if (block?.location) line.title = block.location
  const text = make('div', `document-text ${block?.style ?? 'placeholder'}`)
  if (row.changeId && block) {
    const marker = button('change-hit', '', () => selectChange(row.changeId!, false))
    marker.setAttribute('aria-label', `第 ${row.changeId} 处差异 · ${titleOf(row)} · ${sideNames[side]}`)
    text.append(marker)
  }
  const fragments = side === 'left' ? row.leftFragments : row.rightFragments
  if (fragments) {
    for (const fragment of fragments) {
      if (fragment.changed)
        text.append(make(side === 'left' ? 'del' : 'ins', 'inline-change', fragment.text))
      else text.append(document.createTextNode(fragment.text))
    }
  } else text.append(document.createTextNode(block?.text ?? '—'))
  cell.append(line, text)
  return cell
}

type VisibleRow = CompareRow | { unchanged: number; key: number }
function visibleRows(): VisibleRow[] {
  if (!onlyChanges.checked || !changes.length) return rows
  const visible: VisibleRow[] = []
  for (let index = 0; index < rows.length;) {
    const row = rows[index]!
    if (row.kind !== 'equal') { visible.push(row); index++; continue }
    const start = index
    while (rows[index]?.kind === 'equal') index++
    if (expanded.has(start)) visible.push(...rows.slice(start, index))
    else visible.push({ unchanged: index - start, key: start })
  }
  return visible
}

function renderDocuments() {
  if (!rows.length) {
    const placeholder = make('div', 'empty-panes')
    for (const side of sides) {
      const pane = make('section', 'empty-document')
      pane.append(make('span', 'empty-file-icon'), make('h2', '', files[side]?.name ?? `添加${sideNames[side]}`),
        make('p', '', files[side] ? '另一个版本就绪后会自动比对。' : '拖入 DOCX、文本 PDF 或纯文本。'))
      if (!files[side]) pane.append(button('button', '选择文件', () => query<HTMLInputElement>('input[type=file]', fileSlots[side]).click()))
      bindDrop(pane, side)
      placeholder.append(pane)
    }
    documents.replaceChildren(placeholder)
    return
  }
  const visible = visibleRows()
  const panes = make('div', sync.checked ? 'aligned-documents' : 'independent-documents')
  const group = (side?: Side) => {
    const scroller = make('div', 'document-scroll')
    scroller.tabIndex = 0
    scroller.setAttribute('aria-label', side ? sideNames[side] : '左右原文同步滚动')
    for (const row of visible) {
      if ('unchanged' in row) {
        const gap = button('unchanged-gap', `展开 ${row.unchanged} 段相同内容`, () => {
          expanded.add(row.key)
          renderDocuments()
        })
        scroller.append(gap)
      } else if (side) scroller.append(documentCell(row, side))
      else {
        const pair = make('div', 'paired-row')
        pair.append(documentCell(row, 'left'), documentCell(row, 'right'))
        scroller.append(pair)
      }
    }
    return scroller
  }
  if (sync.checked) panes.append(group())
  else panes.append(group('left'), group('right'))
  documents.replaceChildren(panes)
  paintSelection(false)
}

function paintSelection(reveal: boolean) {
  const active = selected === undefined ? '' : String(selected)
  for (const cell of documents.querySelectorAll<HTMLElement>('[data-change]'))
    cell.classList.toggle('selected', cell.dataset.change === active)
  for (const card of differenceList.querySelectorAll<HTMLElement>('[data-change]')) {
    if (card.dataset.change === active) card.setAttribute('aria-current', 'true')
    else card.removeAttribute('aria-current')
  }
  const index = changes.findIndex(row => row.changeId === selected)
  position.textContent = changes.length ? `${index + 1} / ${changes.length}` : '0 / 0'
  stepPrevious.disabled = index <= 0
  stepNext.disabled = index < 0 || index === changes.length - 1
  if (!reveal || !active) return
  const scrollIntoView = (child: HTMLElement, ancestor: HTMLElement) => {
    const item = child.getBoundingClientRect()
    const panel = ancestor.getBoundingClientRect()
    if (item.top >= panel.top + 5 && item.bottom <= panel.bottom - 5) return
    ancestor.scrollTop += item.top - panel.top - Math.max(6, (panel.height - item.height) / 2)
  }
  for (const scroller of documents.querySelectorAll<HTMLElement>('.document-scroll')) {
    const target = scroller.querySelector<HTMLElement>(`[data-change="${active}"]`)
    if (target) scrollIntoView(target, scroller)
  }
  const matchingEntry = differenceList.querySelector<HTMLElement>(`[data-change="${active}"]`)
  if (matchingEntry && !panels.diff.hidden) scrollIntoView(matchingEntry, differenceList)
}

function selectChange(id: number, reveal: boolean) {
  selected = id
  paintSelection(reveal)
  if (activeTab === 'ai' && analysis === 'selected') renderAi()
}

function renderFiles() {
  for (const side of sides) {
    const slot = fileSlots[side]
    const name = files[side]?.name ?? `选择${sideNames[side]}`
    const trigger = query<HTMLButtonElement>('.file-name', slot)
    trigger.title = files[side] ? `${name} · 点击替换` : name
    trigger.setAttribute('aria-label', `${files[side] ? '替换' : '选择'}${sideNames[side]}`)
    query('.filename', slot).textContent = busy.has(side) ? '正在读取文档…' : name
    query('.source-badge', slot).hidden = files[side] !== exampleLeft && files[side] !== exampleRight
  }
}

function updateComparison() {
  analysis = undefined
  expanded.clear()
  activeFilter = 'all'
  search.value = ''
  rows = files.left && files.right ? compareDocuments(files.left, files.right) : []
  changes = rows.filter(row => row.kind !== 'equal')
  selected = changes[0]?.changeId
  exportButton.disabled = !changes.length
  onlyChanges.disabled = !changes.length
  renderFiles()
  renderDocuments()
  renderDifferenceList()
  if (activeTab === 'ai') renderAi()
}

function loadExample() {
  sides.forEach(side => { inputVersion[side]++; busy.delete(side) })
  files.left = exampleLeft
  files.right = exampleRight
  showNotice()
  updateComparison()
}

async function importFile(side: Side, file?: File) {
  if (!file) return
  const version = ++inputVersion[side]
  busy.add(side)
  renderFiles()
  showNotice()
  try {
    const parsed = await readCompareFile(file)
    if (version !== inputVersion[side]) return
    files[side] = parsed
    updateComparison()
  } catch (error) {
    if (version === inputVersion[side])
      showNotice(error instanceof Error ? `${sideNames[side]}：${error.message}` : '无法读取文档。', 'error')
  } finally {
    if (version === inputVersion[side]) { busy.delete(side); renderFiles() }
  }
}

function bindDrop(target: HTMLElement, side: Side) {
  target.ondragover = event => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    target.dataset.dragging = 'true'
  }
  target.ondragleave = event => {
    if (!(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) delete target.dataset.dragging
  }
  target.ondrop = event => {
    event.preventDefault()
    delete target.dataset.dragging
    void importFile(side, event.dataTransfer?.files[0])
  }
}

for (const side of sides) {
  const slot = fileSlots[side]
  const input = query<HTMLInputElement>('input[type=file]', slot)
  query<HTMLButtonElement>('.file-name', slot).onclick = () => input.click()
  input.onchange = () => {
    const file = input.files?.[0]
    input.value = ''
    void importFile(side, file)
  }
  query<HTMLButtonElement>('.paste-button', slot).onclick = () => {
    pasteSide = side
    query('#paste-title').textContent = `粘贴${sideNames[side]}`
    pastedText.value = ''
    pastedText.setCustomValidity('')
    pasteDialog.showModal()
    pastedText.focus()
  }
  bindDrop(slot, side)
}
pastedText.oninput = () => pastedText.setCustomValidity('')
query<HTMLFormElement>('#paste-form').onsubmit = event => {
  event.preventDefault()
  try {
    const parsed = textDocument(`粘贴的${sideNames[pasteSide]}`, pastedText.value)
    inputVersion[pasteSide]++
    busy.delete(pasteSide)
    files[pasteSide] = parsed
    pasteDialog.close()
    showNotice()
    updateComparison()
  } catch (error) {
    pastedText.setCustomValidity(error instanceof Error ? error.message : '无法读取这段文本。')
    pastedText.reportValidity()
  }
}
query<HTMLButtonElement>('#cancel-paste').onclick = () => pasteDialog.close()
query<HTMLButtonElement>('#example').onclick = loadExample
query<HTMLButtonElement>('#swap').onclick = () => {
  sides.forEach(side => { inputVersion[side]++; busy.delete(side) })
  ;[files.left, files.right] = [files.right, files.left]
  showNotice()
  updateComparison()
}
for (const tab of ['diff', 'ai'] as const) {
  tabs[tab].onclick = () => openTab(tab)
  tabs[tab].onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    openTab(event.key === 'Home' ? 'diff' : event.key === 'End' ? 'ai' : tab === 'diff' ? 'ai' : 'diff', true)
  }
}
query<HTMLButtonElement>('#analyse').onclick = () => openTab('ai', true, 'all')
search.oninput = renderDifferenceList
sync.onchange = onlyChanges.onchange = () => { renderDocuments(); paintSelection(true) }
stepPrevious.onclick = () => { if (selected && selected > 1) selectChange(selected - 1, true) }
stepNext.onclick = () => { if (selected && selected < changes.length) selectChange(selected + 1, true) }
inspectorToggle.onclick = () => {
  inspector.hidden = !inspector.hidden
  workspace.classList.toggle('inspector-hidden', inspector.hidden)
  inspectorToggle.setAttribute('aria-expanded', String(!inspector.hidden))
}

function csvCell(value: string) {
  const safe = /^[\s]*[=+\-@\t\r]/u.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}
exportButton.onclick = () => {
  const columns = ['编号', '类型', '名称', '旧稿位置', '旧稿正文', '新稿位置', '新稿正文']
  const records = changes.map(row => [
    String(row.changeId), labels[row.kind as ChangeKind], titleOf(row),
    row.left?.location ?? String(row.left?.number ?? ''), row.left?.text ?? '',
    row.right?.location ?? String(row.right?.number ?? ''), row.right?.text ?? ''
  ])
  const content = [columns, ...records].map(record => record.map(csvCell).join(',')).join('\r\n')
  const href = URL.createObjectURL(new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' }))
  const link = make('a')
  link.href = href
  link.download = '文档比对－差异清单.csv'
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}

const root = document.documentElement
const themeButton = query<HTMLButtonElement>('#theme')
if (root.hasAttribute('data-odyssey-theme')) themeButton.hidden = true
function toggleTheme(light: boolean) {
  root.dataset.compareTheme = light ? 'light' : 'dark'
  const label = light ? '切换为深色' : '切换为浅色'
  themeButton.title = label
  themeButton.setAttribute('aria-label', label)
  themeButton.firstElementChild!.textContent = light ? '☾' : '☼'
}
themeButton.onclick = () => toggleTheme(root.dataset.compareTheme !== 'light')
toggleTheme(false)
loadExample()
