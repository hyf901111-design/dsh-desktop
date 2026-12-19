import { commandNavigating } from './command-pointer'
import {projectSkillText} from '../shared/skill-display.mjs'
import {hasSavedSpreadsheetDraft} from '../shared/spreadsheet/session-draft.mjs'
import { boardDialog } from './research-board-dialogs'
import type { MessagingSearchBridge, MessagingSearchCursor, MessagingSearchHit } from '../shared/messaging'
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
type SearchRow = SidebarSearchResult | {
  key: string; area: MessagingSearchHit['kind']; title: string; snippet?: string; chat: MessagingSearchHit
}

export function showSidebarSessionSearch(doc: Document, source: {
  results(query: string): SidebarSearchResult[]
  searchHistory?(query: string): Promise<{ rows: SidebarSearchResult[]; indexing: boolean }>
  messaging?: MessagingSearchBridge
  chatOnly?: boolean
  subscribe(fn: () => void): () => void
  open(result: SidebarSearchResult): Promise<void>
}) {
  const english = doc.documentElement.dataset.odysseyLocale === 'en'
  const copy = (zh:string,en:string) => english ? en : zh
  const ui = boardDialog(doc, source.chatOnly ? copy('搜索聊天记录','Search chat history') : copy('搜索会话','Search sessions'), commandNavigating(doc))
  ui.dialog.classList.add('srb-session-search')
  ui.dialog.addEventListener('pointerdown', event => {
    const rect = ui.dialog.getBoundingClientRect()
    if (event.target === ui.dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) ui.close()
  })
  const input = doc.createElement('input'), list = doc.createElement('div'), count = doc.createElement('p')
  input.type = 'search'
  input.placeholder = source.chatOnly ? copy('搜索聊天记录或会话名称…','Search messages or chats…')
    : source.messaging ? copy('搜索会话、聊天记录和联系人…','Search sessions, messages and contacts…')
    : copy('搜索会话标题和消息…','Search session titles and messages…')
  input.setAttribute('aria-label', input.placeholder); input.autocomplete = 'off'
  list.className = 'srb-session-search-results'; count.className = 'srb-session-search-count'; count.role = 'status'
  ui.body.append(input, count, list)
  let active = 0, rows: HTMLButtonElement[] = [], results: SearchRow[] = [], opening = false
  let hits: SidebarSearchResult[] = [], searchTimer: ReturnType<typeof setTimeout> | undefined, searchId = 0
  let searching = false, searchFailed = false, indexing = false
  let chatRows: SearchRow[] = [], chatBusy = false, chatFailed = false, chatBefore: MessagingSearchCursor | undefined
  const moreChat = doc.createElement('button')
  moreChat.type = 'button'
  moreChat.textContent = copy('显示更多聊天记录', 'Show more messages')
  const headings = {
    boards: copy('看板区','Boards'), workspaces: copy('工作区','Workspaces'), contact: copy('联系人','Contacts'),
    conversation: copy('聊天会话','Chats'), message: copy('聊天记录','Chat history')
  }
  const select = (index: number, focus = false) => {
    const last = rows[active]
    if (last) last.dataset.active = 'false'
    active = index
    const selected = rows[active]
    if (selected) selected.dataset.active = 'true'
    if (focus) rows[active]?.focus()
    rows[active]?.scrollIntoView?.({ block: 'nearest' })
  }
  const open = async (result: SearchRow) => {
    if (opening) return
    opening = true
    const success = await ui.run(async () => {
      if ('chat' in result) await source.messaging!.open(result.chat)
      else await source.open(result)
      return true
    }, copy('正在打开…','Opening…'))
    opening = false
    if ('chat' in result) {
      if (success) ui.close()
      else ui.status.textContent = copy('无法打开此聊天，请重新搜索。','Chat unavailable. Try searching again.')
      return
    }
    if (success) {
      doc.dispatchEvent(new (doc.defaultView!.CustomEvent)('sherlock:search-session-opened', { detail: { key: result.key, sessionId: result.area === 'workspaces' ? result.sessionId : undefined } }))
      ui.close()
    }
  }
  let group: HTMLElement | undefined, area: SearchRow['area'] | undefined
  const more = doc.createElement('button')
  more.type = 'button'; more.textContent = source.messaging ? copy('显示更多结果','Show more results') : '显示更多会话'
  function appendPage(until = rows.length + 40) {
    more.remove()
    moreChat.remove()
    for (const result of results.slice(rows.length, until)) {
      if (result.area !== area) {
        area = result.area
        group = doc.createElement('section')
        const heading = doc.createElement('h3')
        heading.textContent = headings[area]
        group.setAttribute('aria-label', heading.textContent)
        group.append(heading); list.append(group)
      }
      const row = doc.createElement('button'), title = doc.createElement('span')
      row.dataset.sessionResult = result.key
      row.type = 'button'; title.dataset.uiPreserve = ''; title.textContent = result.title; title.title = result.title
      row.append(title)
      if ('chat' in result && result.chat.kind === 'message') {
        const time = doc.createElement('time')
        const date = new Date(result.chat.createdAt)
        time.dateTime = date.toISOString()
        time.textContent = date.toLocaleString(english ? 'en' : 'zh-CN', {dateStyle:'short',timeStyle:'short'})
        row.append(time)
      }
      if (result.snippet) {
        const snippet = doc.createElement('small')
        snippet.dataset.uiPreserve = ''
        const text = result.snippet.replace(/\s+/gu, ' ')
        const term = input.value.trim().split(/\s+/u)[0] ?? ''
        const start = term && 'chat' in result ? text.toLowerCase().indexOf(term.toLowerCase()) : -1
        if (start < 0) snippet.textContent = text
        else {
          const mark = doc.createElement('mark')
          mark.textContent = text.slice(start, start + term.length)
          snippet.append(text.slice(0, start), mark, text.slice(start + term.length))
        }
        row.dataset.historyMatch = ''
        row.append(snippet)
      }
      row.addEventListener('click', () => void open(result)); group!.append(row); rows.push(row)
    }
    if (rows.length < results.length) list.append(more)
    else if (chatBefore) list.append(moreChat)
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
    const busy = searching || chatBusy
    list.setAttribute('aria-busy', String(busy))
    const focused = rows.indexOf(doc.activeElement as HTMLButtonElement)
    const previous = resetSelection ? undefined : results[active]?.key
    const next = source.results(input.value)
    const positions = new Map(next.map((result, index) => [result.key, index]))
    for (const hit of hits) {
      const position = positions.get(hit.key)
      if (position === undefined) next.push(hit)
      else next[position] = hit
    }
    const grouped: SearchRow[] = [...chatRows.filter(row => row.area !== 'message'),
      ...next.filter(result => result.area === 'boards'), ...next.filter(result => result.area === 'workspaces'),
      ...chatRows.filter(row => row.area === 'message')]
    const index = Math.max(0, grouped.findIndex(result => result.key === previous))
    const size = Math.min(grouped.length, resetSelection ? 40 : Math.max(rows.length, 40, index + 1))
    // A catalog update outside the rendered page need not disturb keyboard focus.
    const same = rows.length === size && results.length === grouped.length && grouped.slice(0, size).every((r, i) => {
      const old = results[i]
      return old && r.key === old.key && r.area === old.area && old.title === r.title && r.snippet === old.snippet &&
        ('chat' in r && 'chat' in old ? old.chat.accountId === r.chat.accountId && old.chat.createdAt === r.chat.createdAt
          : !('chat' in old) && !('chat' in r) && r.sessionId === old.sessionId && r.boardId === old.boardId)
    })
    results = grouped
    list.dataset.resultCount = String(results.length)
    list.toggleAttribute('data-partial-results', !!chatBefore || searchFailed || chatFailed)
    list.toggleAttribute('data-search-empty', !busy && !searchFailed && !chatFailed && !results.length)
    if (same && size && moreChat.isConnected === (!!chatBefore && size === grouped.length)) { if (resetSelection) select(0); return }
    group = area = undefined; rows = []; list.replaceChildren()
    appendPage(size)
    count.textContent = results.length ? copy(`${results.length} 个结果`, `${results.length} results`) : ''
    if (!results.length) {
      const empty = doc.createElement('p')
      empty.className = 'srb-session-search-empty'
      empty.textContent = !input.value.trim() && source.chatOnly ? copy('输入关键词搜索本机聊天记录','Enter a keyword to search chats on this device')
        : indexing ? copy('正在建立消息索引…','Indexing messages…') : busy ? copy('正在搜索消息…','Searching messages…')
        : searchFailed || chatFailed ? copy('消息检索暂不可用','Message search is unavailable')
        : copy(source.messaging ? '没有匹配的结果' : '没有匹配的会话','No results')
      list.append(empty)
    }
    select(index, focused >= 0)
  }
  async function loadChat(id: number, query: string, before?: MessagingSearchCursor) {
    if (!source.messaging) return
    chatBusy = moreChat.disabled = true
    chatFailed = false
    try {
      const page = await source.messaging.search(query, before)
      if (id !== searchId || !ui.dialog.open) return
      for (const hit of page.items) chatRows.push({
        key: hit.kind + ':' + hit.id, area: hit.kind, title: hit.title, snippet: hit.snippet, chat: hit
      })
      chatBefore = page.before
    } catch { if (id === searchId) chatFailed = true }
    if (id !== searchId || !ui.dialog.open) return
    chatBusy = moreChat.disabled = false
    const first = rows.length
    render()
    if (before && first < results.length) {
      if (first >= rows.length) appendPage()
      select(first, true)
    }
  }
  moreChat.addEventListener('click', () => {
    if (chatBefore && !chatBusy) void loadChat(searchId, input.value.trim().slice(0,400), chatBefore)
  })
  input.addEventListener('input', () => {
    const id = ++searchId
    clearTimeout(searchTimer)
    hits = []
    searchFailed = false
    indexing = false
    const query = input.value.trim().slice(0,400)
    chatRows = []
    chatBefore = undefined
    chatFailed = false
    chatBusy = !!query && !!source.messaging
    searching = !!query && !!source.searchHistory
    render(true)
    if (!searching && !chatBusy) return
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
    searchTimer = setTimeout(() => {
      if (chatBusy) void loadChat(id, query)
      if (searching) void load()
    }, 230)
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
  const changed = () => { if (source.messaging) ui.close() }
  doc.addEventListener('sherlock:messaging-account-changed', changed)
  ui.dialog.addEventListener('close', ()=>{
    searchId++; clearTimeout(searchTimer); off(); offLabels?.()
    doc.removeEventListener('sherlock:messaging-account-changed', changed)
  }, { once: true })
  render(); if (!commandNavigating(doc)) input.focus()
  return ui
}
