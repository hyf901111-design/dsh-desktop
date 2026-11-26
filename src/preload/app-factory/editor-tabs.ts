import { sheetIcon } from '../spreadsheet/icons'

export type FactoryEditorView = 'board' | 'preview'

export function mountFactoryEditorTabs(
  tabs: HTMLElement, content: HTMLElement, initial: FactoryEditorView, hasPreview: boolean,
  show: (view: FactoryEditorView, pane: HTMLElement) => void
) {
  const doc = tabs.ownerDocument
  const id = 'af-view-' + doc.defaultView!.crypto.randomUUID()
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', '工作区视图')
  const thumb = doc.createElement('span')
  thumb.className = 'af-tab-thumb'
  thumb.setAttribute('aria-hidden', 'true')
  tabs.append(thumb)
  const entries = ([
    ['board', '原型', '原型', 'edit'],
    ['preview', '应用预览', '预览', 'view']
  ] as const).map(([mode, label, caption, icon]) => {
    const tab = doc.createElement('button')
    const pane = doc.createElement('div')
    tab.type = 'button'
    tab.id = id + '-' + mode
    pane.id = tab.id + '-panel'
    pane.className = 'af-editor-pane'
    pane.setAttribute('role', 'tabpanel')
    pane.setAttribute('aria-labelledby', tab.id)
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-label', label)
    tab.setAttribute('aria-controls', pane.id)
    tab.disabled = mode === 'preview' && !hasPreview
    tab.title = tab.disabled ? '生成应用后可预览' : label
    tab.innerHTML = sheetIcon(icon, 15)
    tab.append(caption)
    tabs.append(tab)
    content.append(pane)
    return { mode, tab, pane }
  })
  let selected: FactoryEditorView | undefined
  function select(mode: FactoryEditorView) {
    const target = entries.find(entry => entry.mode === mode)!
    if (target.tab.disabled || mode === selected) return
    selected = mode
    tabs.dataset.view = mode
    for (const {tab, pane, mode: key} of entries) {
      const active = key === mode
      tab.tabIndex = active ? 0 : -1
      tab.setAttribute('aria-selected', String(active))
      pane.inert = !active
      pane.setAttribute('aria-hidden', String(!active))
    }
    show(mode, target.pane)
  }
  for (const {mode, tab} of entries) tab.onclick = () => select(mode)
  tabs.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    const enabled = entries.filter(entry => !entry.tab.disabled)
    const next = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled.at(-1) : enabled.find(entry => entry.mode !== selected)
    if (next) { select(next.mode); next.tab.focus({preventScroll:true}) }
  }
  select(initial === 'preview' && !hasPreview ? 'board' : initial)
}
