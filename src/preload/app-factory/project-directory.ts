import type { ProjectInfo } from '../../shared/app-factory-projects'
import { browserIcons } from '../browser/icons'
import { normalizeFactoryIcon, type FactoryAppListing } from './catalog'
import { displayFactoryIcon } from './display-icon'

export function factoryProjectSummary(entry: ProjectInfo, listing?: FactoryAppListing) {
  return {
    id: entry.id, updatedAt: entry.updatedAt, draftSessionIds: entry.draftSessionIds,
    name: listing?.name ?? entry.name, description: listing?.description ?? entry.description,
    icon: listing?.icon ?? entry.icon,
    state: listing?.listed ? '已上架' : listing || entry.hasRelease ? '已下架' : '草稿'
  }
}

type DirectoryProject = ReturnType<typeof factoryProjectSummary>
type DirectoryAction = 'edit' | 'manage' | 'delete'
export type FactoryDirectoryTarget = { active(): boolean; refresh(): Promise<void> }
type DirectoryActions = {
  read(): Promise<DirectoryProject[]>
  select(action: DirectoryAction, project: DirectoryProject, trigger: HTMLButtonElement, target: FactoryDirectoryTarget): Promise<void>
  create(): Promise<void>
  report(error: unknown): void
}

const timestamps = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
})

export function mountFactoryProjectDirectory(pane: HTMLElement, actions: DirectoryActions) {
  const doc = pane.ownerDocument
  const section = doc.createElement('section')
  section.className = 'af-directory'
  section.setAttribute('aria-label', '最近项目')
  section.innerHTML = `<div class="af-directory-inner">
    <div class="af-directory-heading"><h1>最近项目</h1><button type="button" class="af-directory-create">新建原型</button></div>
    <div aria-hidden="true" class="af-directory-columns"><span>项目名称</span><span>状态</span><span>最近更新</span><span>操作</span></div>
    <ul aria-label="项目列表"></ul><p class="af-directory-empty" role="status">正在读取项目…</p>
  </div>`
  const list = section.querySelector('ul')!
  const empty = section.querySelector<HTMLElement>('.af-directory-empty')!
  const create = section.querySelector<HTMLButtonElement>('.af-directory-create')!
  create.onclick = () => { void actions.create().catch(actions.report) }
  pane.append(section)
  let selection = 0, request = 0
  const rows = new Map<string, ReturnType<typeof makeRow>>()

  function makeRow(project: DirectoryProject) {
    const node = doc.createElement('li')
    node.className = 'af-directory-row'
    node.dataset.projectId = project.id
    node.innerHTML = `<button type="button" class="af-directory-open"><span class="af-directory-avatar"><i aria-hidden="true"></i></span>
      <span class="af-directory-identity"><strong data-ui-preserve></strong><small data-ui-preserve></small></span></button>
      <div class="af-directory-meta"><span class="af-directory-state"></span><time></time></div>
      <div class="af-directory-actions"><button type="button" data-action="edit">编辑</button>
      <button type="button" data-action="manage" aria-haspopup="dialog">管理</button>
      <button type="button" data-action="delete" aria-haspopup="dialog">删除</button></div>`
    const open = node.querySelector<HTMLButtonElement>('.af-directory-open')!
    const name = open.querySelector('strong')!, description = open.querySelector('small')!, glyph = open.querySelector('i')!
    const status = node.querySelector<HTMLElement>('.af-directory-state')!, time = node.querySelector('time')!
    const select = (action: DirectoryAction, trigger: HTMLButtonElement) => {
      const mark = ++selection
      const active = () => mark === selection && node.isConnected
      void actions.select(action, project, trigger, { active, refresh }).catch(error => { if (active()) actions.report(error) })
    }
    open.onclick = () => select('edit', open)
    for (const button of node.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      button.onclick = () => select(button.dataset.action as DirectoryAction, button)
    }
    function update(next: DirectoryProject) {
      project = next
      name.textContent = next.name
      open.title = next.name
      open.setAttribute('data-ui-preserve-title', '')
      open.setAttribute('aria-label', '打开项目，' + next.name)
      description.textContent = next.description
      description.hidden = !next.description
      const savedIcon = normalizeFactoryIcon(next.icon, doc.defaultView!)
      const icon = savedIcon ? displayFactoryIcon(savedIcon) : browserIcons.folder
      glyph.style.maskImage = 'url("' + icon.replaceAll('"', '%22') + '")'
      status.textContent = next.state
      status.dataset.listed = String(next.state === '已上架')
      const date = new Date(next.updatedAt)
      if (Number.isFinite(date.getTime())) {
        time.dateTime = date.toISOString()
        time.textContent = timestamps.format(date)
      } else {
        time.removeAttribute('datetime')
        time.textContent = '—'
      }
    }
    return { node, open, update, edit: () => select('edit', open) }
  }

  async function refresh() {
    const mark = ++request
    const records = await actions.read()
    if (mark !== request || !section.isConnected) return
    const focused = doc.activeElement as HTMLElement | null
    const focusedRow = focused?.closest('li')
    const index = focusedRow ? Array.from(list.children).indexOf(focusedRow) : -1
    const remaining = new Set(records.map(entry => entry.id))
    for (const [id, row] of rows) {
      if (remaining.has(id)) continue
      row.node.remove()
      rows.delete(id)
    }
    for (const [i, record] of records.entries()) {
      const row = rows.get(record.id) ?? makeRow(record)
      rows.set(record.id, row)
      row.update(record)
      const position = list.children.item(i)
      if (position !== row.node) list.insertBefore(row.node, position)
    }
    empty.textContent = '还没有项目。'
    empty.hidden = records.length > 0
    if (index >= 0 && focused !== doc.activeElement) {
      const next = records[Math.min(index, records.length - 1)]
      const target = focused?.isConnected ? focused : next ? rows.get(next.id)?.open : create
      target?.focus({preventScroll: true})
    }
  }
  void refresh().catch(error => {
    if (section.isConnected) { empty.hidden = true; actions.report(error) }
  })
  return { refresh, open: (id: string) => rows.get(id)?.edit() }
}
