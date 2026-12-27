import type { ProjectionItem, ProjectionLink, ProjectionSource } from './projection-link'

const paths = {
  session: 'M5 3a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h1v3l5-3h8a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3zm2 5h10v2H7zm0 5h7v2H7z',
  deck: 'M3 3h18a1 1 0 0 1 1 1v12H13v1.5l5 2.7-1 1.8-5-2.7L7 22l-1-1.8 5-2.7V16H2V4a1 1 0 0 1 1-1zm3 7v3h2v-3zm5-2v5h2V8zm5-2v7h2V6z',
  file: 'M5 2h10l5 5v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm9 2v5h5zM7 11v2h9v-2zm0 4v2h6v-2z',
  sheet:
    'M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 6h5v3H5zm7 0h7v3h-7zm-7 5h5v4H5zm7 0h7v4h-7z',
  picture:
    'M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 15h14l-4.5-7-3 4-2.5-3zM6 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0z',
  film: 'M4 3h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm5 4v10l8-5z',
}
function glyph(label: string) {
  const path =
    label === '演示' || label === 'PPT'
      ? paths.deck
      : label === '对话' || label === '易方达小镇'
        ? paths.session
        : label === '表格' || label === 'Excel'
          ? paths.sheet
          : label === '视频' || label === '音频'
            ? paths.film
            : label === '图片' || label === '图像'
              ? paths.picture
              : paths.file
  return (
    '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="currentColor" fill-rule="evenodd"><path d="' +
    path +
    '"/></svg>'
  )
}

const sources = { sessions: '会话', knowledge: '知识库', local: '本地' } as const
const libraries = { knowledge: '我的文件', received: '他人共享', cloud: '云端' } as const
type Tab = keyof typeof sources
function option(label: string, select: () => void) {
  const button = document.createElement('button')
  button.textContent = label
  button.onclick = select
  return button
}

export function mountPicker(pane: HTMLElement, link: ProjectionLink, play: (item: ProjectionItem) => void) {
  const local = pane.querySelector<HTMLElement>('#film-local')!
  const menu = document.createElement('div')
  menu.className = 'projection-sources'
  menu.innerHTML =
    '<div role="group" aria-label="放映来源"></div><section><div class="source-search"><input type="search" maxlength="160" /><button title="按应用筛选" aria-label="按应用筛选" aria-expanded="false"><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 4h20v3l-8 8v5l-4 2v-7L2 7z"/></svg></button></div>' +
    '<nav aria-label="筛选"></nav><div class="projection-results"></div></section>'
  local.before(menu)
  const tabs = menu.querySelector<HTMLElement>('[role=group]')!
  const directory = menu.querySelector('section')!
  const input = menu.querySelector('input')!
  const funnel = menu.querySelector<HTMLButtonElement>('.source-search button')!
  funnel.onclick = () => {
    filters.hidden = !filters.hidden
    funnel.setAttribute('aria-expanded', String(!filters.hidden))
  }
  const results = menu.querySelector<HTMLElement>('.projection-results')!
  const filters = menu.querySelector('nav')!
  let tab: Tab = 'sessions'
  let source: ProjectionSource = 'sessions'
  let filter = '全部'
  let rows: ProjectionItem[] = []
  let request = 0,
    timer = 0,
    count = 50
  let more: number | undefined
  function draw() {
    const q = input.value.toLocaleLowerCase().trim()
    const hits = rows.filter(
      (row) =>
        (filter === '全部' || row.group === filter) &&
        (source === 'cloud' || !q || [row.group, row.title, row.detail].join(' ').toLocaleLowerCase().includes(q)),
    )
    const content = document.createDocumentFragment()
    for (const row of hits.slice(0, count)) {
      const item = option('', () => play(row))
      item.className = 'projection-item'
      item.title = row.title
      item.innerHTML = glyph(row.group) + '<span><strong></strong><small></small></span>'
      item.querySelector('strong')!.textContent = row.title
      const stamp = new Date(row.updatedAt)
      const date = row.updatedAt ? stamp.getMonth() + 1 + '/' + stamp.getDate() : ''
      item.querySelector('small')!.textContent = [row.group, date].filter(Boolean).join(' · ')
      if (row.detail) item.title += ' · ' + row.detail
      content.append(item)
    }
    if (!hits.length) {
      const empty = document.createElement('p')
      empty.textContent = q ? '没有匹配的内容' : tab === 'sessions' ? '还没有可放映的会话' : '这里还没有文件'
      content.append(empty)
    }
    if (hits.length > count || more !== undefined) {
      const button = option('显示更多', () => {
        count += 50
        if (hits.length <= count - 50 && more !== undefined) {
          button.disabled = true
          void load(more)
        } else draw()
      })
      content.append(button)
    }
    const offset = results.scrollTop
    results.replaceChildren(content)
    results.scrollTop = offset
  }
  function filterButtons() {
    const buttons =
      tab === 'sessions'
        ? ['全部', ...new Set(rows.map((row) => row.group))].map((label) => {
            const button = option(label, () => {
              filter = label
              count = 50
              results.scrollTop = 0
              for (const child of filters.children) child.setAttribute('aria-pressed', String(child === button))
              draw()
            })
            button.setAttribute('aria-pressed', String(filter === label))
            return button
          })
        : Object.entries(libraries).map(([key, name]) => {
            const button = option(name, () => {
              if (source === key) return
              source = key as ProjectionSource
              input.value = ''
              void load()
            })
            button.setAttribute('aria-pressed', String(source === key))
            return button
          })
    filters.replaceChildren(...buttons)
    funnel.hidden = tab !== 'sessions' || buttons.length < 2
    filters.hidden = buttons.length < 2 || (tab === 'sessions' && funnel.getAttribute('aria-expanded') !== 'true')
  }
  async function load(offset = 0) {
    clearTimeout(timer)
    const token = ++request
    if (!offset) {
      rows = []
      count = 50
      more = undefined
      results.scrollTop = 0
      results.innerHTML = '<p role="status">正在读取…</p>'
      filterButtons()
    }
    try {
      const reply = await link.project({ op: 'list', source, query: input.value.trim(), offset })
      if (token !== request || reply.kind !== 'items') return
      rows = offset ? rows.concat(reply.rows) : reply.rows
      more = reply.next
      if (!rows.some((row) => row.group === filter)) filter = '全部'
      filterButtons()
      draw()
    } catch (err) {
      if (token !== request) return
      const explanation = document.createElement('p')
      explanation.textContent = err instanceof Error ? err.message : '读取失败，请重试。'
      results.replaceChildren(
        explanation,
        option('重试', () => void load()),
      )
    }
  }
  input.oninput = () => {
    if (source === 'cloud') {
      request++
      clearTimeout(timer)
      timer = window.setTimeout(() => void load(), 250)
    } else {
      count = 50
      results.scrollTop = 0
      draw()
    }
  }
  input.onkeydown = (e) => {
    if (e.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      if (source === 'cloud') void load()
      else results.querySelector<HTMLButtonElement>('.projection-item')?.click()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      results.querySelector<HTMLButtonElement>('.projection-item')?.focus()
    }
  }
  function hide() {
    request++
    clearTimeout(timer)
  }
  function show(next = tab) {
    hide()
    if (tab !== next) {
      input.value = ''
      filter = '全部'
      if (next !== 'local') source = next
    }
    tab = next
    funnel.setAttribute('aria-expanded', String(filter !== '全部'))
    for (const child of tabs.children)
      child.setAttribute('aria-pressed', String((child as HTMLElement).dataset.source === tab))
    local.hidden = tab !== 'local'
    directory.hidden = tab === 'local'
    pane.scrollTop = 0
    if (tab === 'local') return local.querySelector<HTMLButtonElement>('#add-film')!.focus({ preventScroll: true })
    input.placeholder = '搜索'
    input.setAttribute('aria-label', tab === 'sessions' ? '搜索会话或应用' : '搜索知识库文件')
    input.focus({ preventScroll: true })
    void load()
  }
  for (const [key, value] of Object.entries(sources)) {
    const button = option(value, () => show(key as Tab))
    button.dataset.source = key
    tabs.append(button)
  }
  return {
    show,
    hide,
    local() {
      show('local')
    },
    reset() {
      hide()
      results.replaceChildren()
      rows = []
      input.value = ''
      filter = '全部'
      tab = source = 'sessions'
    },
  }
}
