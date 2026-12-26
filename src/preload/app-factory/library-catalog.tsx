import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { findLibraryFiles, type LibraryFile } from '../../shared/public-library'
import { knowledgeFormat, knowledgeSharedCategories, knowledgeSharedCatalogError } from '../../shared/knowledge-library'
import { KnowledgeIcon, KnowledgeItemIcon } from '../knowledge/icons'
import styles from './library-catalog.css?raw'

type Catalog = (refresh: boolean) => Promise<LibraryFile[]>
type Request = { category?: number } | null
type Props = {
  doc: Document
  active: () => boolean
  load: Catalog
  request: Request
  open: (request: Request) => void
}
const options = ['全部', ...knowledgeSharedCategories]
const pageSize = 50

function Library({ doc, active, load, request, open }: Props) {
  const [files, list] = useState<LibraryFile[]>()
  const [error, report] = useState('')
  const [shelf, select] = useState(-1)
  const [query, type] = useState('')
  const [selected, mark] = useState('')
  const [limit, show] = useState(pageSize)
  const [revision, refresh] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const visible = !!request
  const matches = useMemo(() => findLibraryFiles(files ?? [], shelf, query), [files, shelf, query])
  useLayoutEffect(() => {
    if (!request) return
    // Clicking a physical shelf always shows its contents without stale filters.
    if (request.category !== undefined) { select(request.category); type('') }
    search.current?.focus({ preventScroll: true })
  }, [request])
  useLayoutEffect(() => {
    show(pageSize)
    results.current?.scrollTo(0,0)
  }, [query, shelf, request])
  useLayoutEffect(() => {
    if (!visible || !active()) { list(undefined); return }
    let live = true
    list(undefined)
    report('')
    load(revision > 0).then(rows => {
      if (live && active()) list(rows)
    }, error => {
      if (live && active()) report(knowledgeSharedCatalogError(error).replace('他人共享', '公共知识库'))
    })
    return () => { live = false }
  }, [visible, active, load, revision])
  useLayoutEffect(() => {
    if (!visible) return
    const update = () => refresh(value => value + 1)
    const events = ['sherlock:knowledge-changed', 'sherlock:knowledge-shared-access-changed', 'sherlock:knowledge-shared-catalog']
    for (const name of events) doc.addEventListener(name, update)
    return () => { for (const name of events) doc.removeEventListener(name, update) }
  }, [doc, visible])

  function preview(row: LibraryFile) {
    if (!active() || !files?.includes(row)) return
    const {id, name} = row
    // File handles only travel between the trusted catalog and the existing
    // right-pane preview. The reader checks the live share again on open.
    const event = new doc.defaultView!.CustomEvent('sherlock:knowledge-preview-file', {
      detail: { id, name }, cancelable: true,
    })
    if (doc.dispatchEvent(event)) { report('暂时无法打开文件，请重试。'); return }
    report('')
    mark(id)
  }
  function close() {
    open(null)
    doc.defaultView!.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  function keys(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    } else if (e.key === 'Enter' && e.target === search.current && matches[0]) {
      e.preventDefault()
      preview(matches[0])
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const buttons = [...results.current?.querySelectorAll<HTMLButtonElement>('button') ?? []]
      const i = buttons.indexOf(e.target as HTMLButtonElement)
      if (i < 0 && e.target !== search.current) return
      e.preventDefault()
      if (e.key === 'ArrowDown') buttons[Math.min(i + 1, buttons.length - 1)]?.focus()
      else if (i > 0) buttons[i - 1]?.focus()
      else search.current?.focus()
    }
  }
  if (!request) return <button className="library-trigger" ref={trigger} type="button"
    onClick={() => open({})} aria-haspopup="dialog">
    <KnowledgeIcon name="search"/>查找公共文件
  </button>
  return <section role="dialog" aria-label="公共知识库" onKeyDown={keys}>
    <div className="library-query">
      <KnowledgeIcon name="search"/>
      <input ref={search} aria-label="搜索公共文件" placeholder="搜索文件名、共享者或格式" value={query}
        onChange={e => type(e.currentTarget.value)} autoComplete="off" spellCheck={false}/>
      <button type="button" aria-label="关闭公共知识库" onClick={close}><KnowledgeIcon name="close"/></button>
    </div>
    <div className="library-shelves" role="group" aria-label="书架">
      {options.map((value, i) => <button key={value} type="button" aria-pressed={i-1 === shelf}
        onClick={() => select(i-1)}>{value}</button>)}
    </div>
    {error && <p role="alert">{error} <button type="button" onClick={() => refresh(n=>n+1)}>重试</button></p>}
    {!files && !error && <p role="status">正在查找公共文件…</p>}
    {files && !matches.length && <p role="status">
      {!files.length ? '还没有共享文件' : query.trim() ? '没有找到匹配的文件' : '这个书架暂时没有文件'}
      {!!files.length && <button type="button" onClick={() => { select(-1); type('') }}>查看全部</button>}
    </p>}
    {!!matches.length && <div className="library-results" ref={results} onScroll={e => {
      const area = e.currentTarget
      if (area.scrollTop + area.clientHeight > area.scrollHeight - 130 && limit < matches.length) show(limit + pageSize)
    }}>
      {matches.slice(0, limit).map(row => <button type="button" key={row.id} title={row.name}
        onClick={() => preview(row)} aria-current={row.id === selected}>
        <KnowledgeItemIcon format={knowledgeFormat(row.name)} tile />
        <span><strong>{row.name}</strong><small>{row.owner} · {row.category}</small></span>
      </button>)}
    </div>}
  </section>
}

// Keep this overlay outside the offline 3D document. The only incoming
// scene action is a shelf number, never a document id, filename or path.
export function mountLibraryCatalog(container: HTMLElement, active: () => boolean, load: Catalog) {
  const doc = container.ownerDocument
  const host = doc.createElement('div')
  host.className = 'af-library'
  const style = doc.createElement('style')
  style.textContent = styles
  host.append(style)
  const portal = doc.createElement('div')
  host.append(portal)
  container.append(host)
  const root = createRoot(portal)
  let disposed = false
  let generation = 0
  let visible = false
  function open(request: Request) {
    if (disposed || (request && !active())) return
    visible = !!request
    host.toggleAttribute('data-expanded', visible)
    root.render(<Library key={generation} doc={doc} active={active} load={load} request={request} open={open}/>)
  }
  function hide() { if (visible) open(null) }
  function reset() { generation++; open(null) }
  function away(event: Event) {
    if (!host.contains(event.target as Node)) hide()
  }
  doc.addEventListener('sherlock:knowledge-identity-changed', reset)
  doc.addEventListener('sherlock:knowledge-account-changed', reset)
  doc.addEventListener('pointerdown', away, true)
  open(null)
  return {
    lookup(category: number) {
      if (Number.isInteger(category) && category >= -1 && category < knowledgeSharedCategories.length) open({category})
    },
    hide, reset,
    dispose() {
      disposed = true
      doc.removeEventListener('sherlock:knowledge-identity-changed', reset)
      doc.removeEventListener('sherlock:knowledge-account-changed', reset)
      doc.removeEventListener('pointerdown', away, true)
      root.unmount()
      host.remove()
    },
  }
}
export type LibraryMount = (container: HTMLElement, active: () => boolean) => ReturnType<typeof mountLibraryCatalog>
