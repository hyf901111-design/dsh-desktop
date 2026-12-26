import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { displayStand, information, stacks } from '../../../packages/digital-efund/src/library-targets'
import { findLibraryFiles, libraryCategories, type LibraryFile } from '../../shared/public-library'
import { knowledgeFormat, knowledgeSharedCatalogError } from '../../shared/knowledge-library'
import { KnowledgeIcon, KnowledgeItemIcon } from '../knowledge/icons'
import { LibrarySharingPanel, type LibrarySharing } from './library-sharing'
import styles from './library-catalog.css?raw'

type Service = LibrarySharing & { received: (refresh: boolean) => Promise<LibraryFile[]> }
type Hover = { slot: number; x: number; y: number }
type Props = {
  doc: Document
  active: () => boolean
  load: Service['received']
  slot: number
  close: () => void
  upload: () => void
}
const pageSize = 50
const catalogEvents = ['sherlock:knowledge-changed', 'sherlock:knowledge-shared-access-changed', 'sherlock:knowledge-shared-catalog']
const validSlot = (slot: number) => Number.isInteger(slot) && slot >= information.slot && slot < stacks.length

function Library({ doc, active, load, slot, close, upload }: Props) {
  const [files, list] = useState<LibraryFile[]>()
  const [error, report] = useState('')
  const [category, select] = useState<string>()
  const [query, type] = useState('')
  const [selected, mark] = useState('')
  const [limit, show] = useState(pageSize)
  const [revision, refresh] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const options = useMemo(() => libraryCategories(files ?? []), [files])
  const matches = useMemo(() => findLibraryFiles(files ?? [], category, query), [files, category, query])
  useLayoutEffect(() => { search.current?.focus({ preventScroll: true }) }, [])
  useLayoutEffect(() => {
    show(pageSize)
    results.current?.scrollTo(0,0)
  }, [query, category])
  useLayoutEffect(() => {
    const win = doc.defaultView!
    let sequence = 0
    let pending = false
    async function update(clear: boolean) {
      if (!active()) return
      const request = ++sequence
      pending = true
      if (clear) { list(undefined); report('') }
      try {
        const rows = await load(true)
        if (request !== sequence || !active()) return
        const names = libraryCategories(rows)
        // Resolve a physical position once. A category insertion, rename or
        // revocation must not point an open filter at a different name.
        if (first.current) select(names[slot])
        else select(old => old && names.includes(old) ? old : undefined)
        first.current = false
        mark(id => rows.some(file => file.id === id) ? id : '')
        report('')
        list(rows)
      } catch (error) {
        if (request !== sequence || !active()) return
        list(undefined)
        report(knowledgeSharedCatalogError(error))
      } finally {
        if (request === sequence) pending = false
      }
    }
    const changed = () => { void update(true) }
    const recheck = () => { if (!doc.hidden && !pending) void update(false) }
    changed()
    // Other publishers need not be on this device. Recheck while browsing,
    // never while the panel is closed or the user is uploading a file.
    const timer = win.setInterval(recheck, 30_000)
    for (const name of catalogEvents) doc.addEventListener(name, changed)
    win.addEventListener('focus', recheck)
    return () => {
      sequence++
      win.clearInterval(timer)
      for (const name of catalogEvents) doc.removeEventListener(name, changed)
      win.removeEventListener('focus', recheck)
    }
  }, [slot, active, load, revision, doc])

  function preview(row: LibraryFile) {
    if (!active() || !files?.includes(row)) return
    const {id, name} = row
    const event = new doc.defaultView!.CustomEvent('sherlock:knowledge-preview-file', {
      detail: { id, name }, cancelable: true,
    })
    if (doc.dispatchEvent(event)) { report('暂时无法打开文件，请重试。'); return }
    report('')
    mark(id)
  }
  function keys(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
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
  return <section role="dialog" aria-label="他人共享" onKeyDown={keys}>
    <div className="library-header">
      <strong>他人共享</strong>
      <button type="button" onClick={upload}><KnowledgeIcon name="upload"/>上传共享</button>
      <button type="button" aria-label="刷新他人共享" title="刷新" disabled={!files && !error}
        onClick={() => refresh(n => n+1)}><KnowledgeIcon name="refresh"/></button>
      <button type="button" aria-label="关闭他人共享" onClick={close}><KnowledgeIcon name="close"/></button>
    </div>
    <div className="library-query">
      <KnowledgeIcon name="search"/>
      <input ref={search} aria-label="搜索共享文件" placeholder="搜索文件名、共享者或格式" value={query}
        onChange={e => type(e.currentTarget.value)} autoComplete="off" spellCheck={false}/>
    </div>
    {!!options.length && <div className="library-shelves" role="group" aria-label="书架">
      <button type="button" aria-pressed={!category} onClick={() => select(undefined)}>全部</button>
      {options.map(value => <button key={value} type="button" title={value} aria-pressed={value === category}
        onClick={() => select(value)}><span>{value}</span></button>)}
    </div>}
    {error && <p role="alert">{error} <button type="button" onClick={() => refresh(n=>n+1)}>重试</button></p>}
    {!files && !error && <p role="status">正在加载他人共享…</p>}
    {files && !matches.length && <p role="status">
      {!files.length ? '暂时没有他人共享的文件' : '没有找到匹配的文件'}
      {!!files.length && <button type="button" onClick={() => { select(undefined); type('') }}>查看全部</button>}
    </p>}
    {!!matches.length && <div className="library-results" ref={results} onScroll={e => {
      const area = e.currentTarget
      if (area.scrollTop + area.clientHeight > area.scrollHeight - 130 && limit < matches.length) show(limit + pageSize)
    }}>
      {matches.slice(0, limit).map(row => <button type="button" key={row.id} title={row.name}
        onClick={() => preview(row)} aria-current={row.id === selected}>
        <KnowledgeItemIcon format={knowledgeFormat(row.name)} tile />
        <span><strong>{row.name}</strong><small>{[row.owner, row.category].filter(Boolean).join(' · ')}</small></span>
      </button>)}
    </div>}
  </section>
}

// The trusted client owns both dialogs. The sandbox knows only shelf numbers.
export function mountLibraryCatalog(container: HTMLElement, active: () => boolean, service: Service) {
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const host = doc.createElement('div')
  host.className = 'af-library'
  const style = doc.createElement('style')
  style.textContent = styles
  const portal = doc.createElement('div')
  const tip = doc.createElement('span')
  tip.className = 'af-library-tip'
  tip.hidden = true
  host.append(style, portal)
  container.append(host, tip)
  const root = createRoot(portal)
  let disposed = false
  let generation = 0
  let visible = false
  let uploadRun: { current: boolean } | undefined
  let hoverId = 0
  let timer = 0
  function unhover() {
    ++hoverId
    win.clearTimeout(timer)
    tip.hidden = true
    tip.textContent = ''
  }
  function hover(point: Hover | null) {
    unhover()
    if (!point || disposed || visible || !active() || !validSlot(point.slot) ||
        !(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)) return
    const id = hoverId
    const label = (text: string) => {
      if (id !== hoverId || disposed || !active()) return
      tip.textContent = text
      tip.hidden = false
      const { clientWidth: width, clientHeight: height } = container
      const margin = tip.offsetWidth / 2 + 8
      tip.style.left = Math.max(margin, Math.min(width - margin, point.x * width)) + 'px'
      tip.style.top = (point.y * height + (point.y * height > 56 ? -42 : 18)) + 'px'
    }
    if (point.slot === information.slot) return label('上传共享')
    if (point.slot === displayStand.slot) return label('他人共享')
    timer = win.setTimeout(() => {
      if (id !== hoverId || disposed || !active()) return
      service.received(false).then(rows => label(libraryCategories(rows)[point.slot] ?? '他人共享'), () => label('他人共享'))
    }, 125)
  }
  function open(slot?: number) {
    if (disposed || (slot !== undefined && (!validSlot(slot) || !active()))) return
    // A click in the right pane or another tap on a shelf must not
    // unmount an in-flight batch. Account and session changes still reset it.
    if (uploadRun?.current) return
    uploadRun = slot === information.slot ? {current: false} : undefined
    unhover()
    visible = slot !== undefined
    host.toggleAttribute('data-expanded', visible)
    const stamp = ++generation
    const current = () => !disposed && stamp === generation && active()
    const browse = () => open(displayStand.slot)
    const upload = () => open(information.slot)
    const close = () => {
      open()
      win.requestAnimationFrame(() => portal.querySelector<HTMLButtonElement>('.library-trigger')?.focus({preventScroll:true}))
    }
    const manage = () => {
      if (!current()) return
      open()
      win.dispatchEvent(new win.CustomEvent('sherlock:knowledge-open', { detail: { section: 'shared' } }))
    }
    if (slot === undefined) root.render(<div className="library-tools">
      <button className="library-trigger" type="button" onClick={browse} aria-haspopup="dialog">
        <KnowledgeIcon name="search"/>查找共享文件
      </button>
      <button type="button" aria-label="上传共享" title="上传共享" onClick={upload} aria-haspopup="dialog">
        <KnowledgeIcon name="upload"/>
      </button>
    </div>)
    else if (uploadRun) root.render(<LibrarySharingPanel key={stamp} service={service}
      running={uploadRun} active={current} back={browse} close={close} manage={manage}/>)
    else root.render(<Library key={stamp} doc={doc} active={current} load={service.received} slot={slot}
      close={close} upload={upload}/>)
  }
  function hide() {
    unhover()
    if (visible) open()
  }
  function reset() {
    if (uploadRun) uploadRun.current = false
    hide()
  }
  function away(event: Event) {
    if (!host.contains(event.target as Node)) hide()
  }
  doc.addEventListener('sherlock:knowledge-identity-changed', reset)
  doc.addEventListener('sherlock:knowledge-account-changed', reset)
  doc.addEventListener('pointerdown', away, true)
  for (const name of catalogEvents) doc.addEventListener(name, unhover)
  open()
  return {
    lookup: open, hover, hide, reset,
    dispose() {
      disposed = true
      unhover()
      doc.removeEventListener('sherlock:knowledge-identity-changed', reset)
      doc.removeEventListener('sherlock:knowledge-account-changed', reset)
      doc.removeEventListener('pointerdown', away, true)
      for (const name of catalogEvents) doc.removeEventListener(name, unhover)
      root.unmount()
      host.remove()
      tip.remove()
    },
  }
}
export type LibraryMount = (container: HTMLElement, active: () => boolean) => ReturnType<typeof mountLibraryCatalog>
