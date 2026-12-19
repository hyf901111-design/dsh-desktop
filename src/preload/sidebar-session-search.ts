import { commandNavigating } from './command-pointer'
import {projectSkillText} from '../shared/skill-display.mjs'
import {hasSavedSpreadsheetDraft} from '../shared/spreadsheet/session-draft.mjs'
import { boardDialog } from './research-board-dialogs'
import type { ResearchBoardsState } from '../shared/research-boards'
export type SidebarSearchResult = { key: string; title: string; area: 'boards' | 'workspaces'; sessionId?: string; boardId?: string; time: number; snippet?: string }
export function sidebarSearchResults(state: ResearchBoardsState, sessions: Record<string, any>, archivedIds: string[], query: string): SidebarSearchResult[] {
  const q = query.trim().toLocaleLowerCase(), results: SidebarSearchResult[] = [], included = new Set<string>()
  const archived = new Set(archivedIds)
  const add = (result: SidebarSearchResult) => {
    result={...result,title:projectSkillText(result.title)}
    const identity = result.sessionId || result.key
    if (included.has(identity)) return
    included.add(identity)
    if (!q || result.title.toLocaleLowerCase().includes(q)) results.push(result)
  }
  for (const board of state.boards.filter(b => b.pinned)) add({ key: 'board:' + board.boardId, title: board.title, area: 'boards', boardId: board.boardId, sessionId: board.localSessionId, time: board.updatedAt ?? board.createdAt })
  for (const favorite of state.favorites.filter(f => f.pinned !== false)) add({ key: 'favorite:' + favorite.favoriteId, title: favorite.title, area: 'boards', sessionId: favorite.sessionId, time: favorite.updatedAt ?? favorite.createdAt })
  for (const [id, session] of Object.entries(sessions)) {
    if (archived.has(id) || session.origin === 'subagent' || (session.blank && !session.title?.trim())) continue
    const title = session.title?.trim() || session.displayTitle?.trim()
    if (session.blank && ['新表格', 'New Spreadsheet'].includes(title) && !hasSavedSpreadsheetDraft(id)) continue
    if (title) add({ key: 'session:' + id, sessionId: id, title, area: 'workspaces', time: session.updatedAt ?? session.createdAt ?? 0 })
  }
  return results.sort((a, b) => b.time - a.time || a.key.localeCompare(b.key))
}
export function showSidebarSessionSearch(doc: Document, source: { results(query: string): SidebarSearchResult[]; searchHistory?(query: string): Promise<{ rows: SidebarSearchResult[]; indexing: boolean }>; subscribe(fn: () => void): () => void; open(result: SidebarSearchResult): Promise<void> }) {
  const ui = boardDialog(doc, '搜索会话', commandNavigating(doc))
  ui.dialog.classList.add('srb-session-search')
  ui.dialog.addEventListener('pointerdown', event => {
    const rect = ui.dialog.getBoundingClientRect()
    if (event.target === ui.dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) ui.close()
  })
  const input = doc.createElement('input'), list = doc.createElement('div'), count = doc.createElement('p')
  input.type = 'search'; input.placeholder = '搜索会话标题和消息…'
  input.setAttribute('aria-label', input.placeholder); input.autocomplete = 'off'
  list.className = 'srb-session-search-results'; count.className = 'srb-session-search-count'; count.role = 'status'
  ui.body.append(input, count, list)
  let active = 0, rows: HTMLButtonElement[] = [], results: SidebarSearchResult[] = [], opening = false
  let hits: SidebarSearchResult[] = [], searchTimer: ReturnType<typeof setTimeout> | undefined, searchId = 0
  let searching = false, searchFailed = false, indexing = false
  const select = (index: number, focus = false) => {
    const last = rows[active]
    if (last) last.dataset.active = 'false'
    active = index
    const selected = rows[active]
    if (selected) selected.dataset.active = 'true'
    if (focus) rows[active]?.focus()
    rows[active]?.scrollIntoView?.({ block: 'nearest' })
  }
  const open = async (result: SidebarSearchResult) => {
    if (opening) return
    opening = true
    const success = await ui.run(async () => { await source.open(result); return true }, '正在打开…')
    opening = false
    if (success) {
      doc.dispatchEvent(new (doc.defaultView!.CustomEvent)('sherlock:search-session-opened', { detail: { key: result.key, sessionId: result.area === 'workspaces' ? result.sessionId : undefined } }))
      ui.close()
    }
  }
  let group: HTMLElement | undefined, area: SidebarSearchResult['area'] | undefined
  const more = doc.createElement('button')
  more.type = 'button'; more.textContent = '显示更多会话'
  function appendPage(until = rows.length + 40) {
    more.remove()
    for (const result of results.slice(rows.length, until)) {
      if (result.area !== area) {
        area = result.area
        group = doc.createElement('section')
        const heading = doc.createElement('h3')
        heading.textContent = area === 'boards' ? '看板区' : '工作区'
        group.setAttribute('aria-label', heading.textContent)
        group.append(heading); list.append(group)
      }
      const row = doc.createElement('button'), title = doc.createElement('span')
      row.dataset.sessionResult = result.key
      row.type = 'button'; title.dataset.uiPreserve = ''; title.textContent = result.title; title.title = result.title
      row.append(title)
      if (result.snippet) {
        const snippet = doc.createElement('small')
        snippet.textContent = result.snippet.replace(/\s+/gu, ' ')
        row.dataset.historyMatch = ''
        row.append(snippet)
      }
      row.addEventListener('click', () => void open(result)); group!.append(row); rows.push(row)
    }
    if (rows.length < results.length) list.append(more)
  }
  more.addEventListener('click', () => {
    const first = rows.length
    appendPage()
    select(first, true)
  })
  list.addEventListener('scroll', () => {
    if (rows.length < results.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 80) appendPage()
  }, { passive: true })
  const render = (resetSelection = false) => {
    list.setAttribute('aria-busy', String(searching))
    const focused = rows.indexOf(doc.activeElement as HTMLButtonElement)
    const previous = resetSelection ? undefined : results[active]?.key
    const next = source.results(input.value)
    const positions = new Map(next.map((result, index) => [result.key, index]))
    for (const hit of hits) {
      const position = positions.get(hit.key)
      if (position === undefined) next.push(hit)
      else next[position] = hit
    }
    const grouped = [...next.filter(result => result.area === 'boards'), ...next.filter(result => result.area === 'workspaces')]
    const index = Math.max(0, grouped.findIndex(result => result.key === previous))
    const size = Math.min(grouped.length, resetSelection ? 40 : Math.max(rows.length, 40, index + 1))
    // A catalog update outside the rendered page need not disturb keyboard focus.
    const same = rows.length === size && results.length === grouped.length && grouped.slice(0, size).every((r, i) => {
      const old = results[i]
      return old && r.key === old.key && r.area === old.area && r.title === old.title && r.sessionId === old.sessionId && r.boardId === old.boardId && r.snippet === old.snippet
    })
    results = grouped
    list.dataset.resultCount = String(results.length)
    list.toggleAttribute('data-search-empty', !searching && !searchFailed && !results.length)
    if (same && size) { if (resetSelection) select(0); return }
    group = area = undefined; rows = []; list.replaceChildren()
    appendPage(size)
    count.textContent = results.length ? `${results.length} 个会话` : '没有匹配的会话'
    if (!results.length) {
      const empty = doc.createElement('p'); empty.className = 'srb-session-search-empty'; empty.textContent = indexing ? '正在建立消息索引…' : searching ? '正在搜索消息…' : searchFailed ? '消息检索暂不可用' : '没有匹配的会话'; list.append(empty)
    }
    select(index, focused >= 0)
  }
  input.addEventListener('input', () => {
    const id = ++searchId
    clearTimeout(searchTimer)
    hits = []
    searchFailed = false
    indexing = false
    const query = input.value.trim()
    searching = !!query && !!source.searchHistory
    render(true)
    if (!searching) return
    const load = async () => {
      let result: Awaited<ReturnType<NonNullable<typeof source.searchHistory>>> | undefined
      try { result = await source.searchHistory!(query.slice(0, 400)) } catch {}
      if (id !== searchId || !ui.dialog.open) return
      hits = result?.rows ?? []
      indexing = result?.indexing === true
      searchFailed = !result
      searching = indexing
      render()
      if (indexing) searchTimer = setTimeout(load, 2200)
    }
    searchTimer = setTimeout(load, 270)
  })
  ui.body.addEventListener('keydown', event => {
    if (event.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const index = event.target === input ? active : active + (event.key === 'ArrowDown' ? 1 : -1)
      if (index >= rows.length && rows.length < results.length) appendPage()
      select(Math.max(0, Math.min(rows.length - 1, index)), true)
    } else if (event.key === 'Enter' && event.target === input && results[active]) { event.preventDefault(); void open(results[active]!) }
  })
  const refresh = () => render()
  const off = source.subscribe(refresh)
  const labels=(doc.defaultView as any)?.__eworkSkillPresentationV1
  const offLabels=labels?.subscribe(refresh)
  ui.dialog.addEventListener('close', ()=>{searchId++;clearTimeout(searchTimer);off();offLabels?.()}, { once: true })
  render(); if (!commandNavigating(doc)) input.focus()
  return ui
}
