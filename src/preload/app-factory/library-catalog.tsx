import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { displayStand, information, ledgerSize, stacks } from '../../../packages/digital-efund/src/library-targets'
import { shelfLayout } from '../../../packages/digital-efund/src/library-shelf'
import { findLibraryFiles, libraryCategories, type LibraryFile } from '../../shared/public-library'
import { knowledgeFormat, knowledgeSharedCatalogError } from '../../shared/knowledge-library'
import { KnowledgeIcon, KnowledgeItemIcon } from '../knowledge/icons'
import { LibrarySharingPanel, type LibrarySharing } from './library-sharing'
import type { LibraryOperation } from './library-register'
import { LibraryShelf } from './library-shelf'
import styles from './library-catalog.css?raw'
import shelfStyles from './library-shelf.css?raw'

type Service = LibrarySharing & { received: (refresh: boolean) => Promise<LibraryFile[]> }
type Hover = { slot: number; x: number; y: number }
type StudyPanel = 'upload' | 'register'
type Props = {
  doc: Document
  active: () => boolean
  load: Service['received']
  slot: number
  study?: string
  manageStudy?: (panel: StudyPanel) => void
  close: () => void
  upload: () => void
}
const pageSize = 5
const catalogEvents = ['sherlock:knowledge-changed', 'sherlock:knowledge-shared-access-changed', 'sherlock:knowledge-shared-catalog']
const validSlot = (slot: number) => Number.isInteger(slot) && slot >= information.slot && slot < stacks.length

function Library({ doc, active, load, slot, close, upload, study, manageStudy }: Props) {
  const [files, list] = useState<LibraryFile[]>()
  const [error, report] = useState('')
  const [category, select] = useState<string>()
  const [query, type] = useState('')
  const [selected, mark] = useState('')
  const [pageIndex, turn] = useState(0)
  const [revision, refresh] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const options = useMemo(() => libraryCategories(files ?? []), [files])
  const matches = useMemo(() => findLibraryFiles(files ?? [], category, query), [files, category, query])
  const pages = Math.max(1, Math.ceil(matches.length / pageSize))
  const page = Math.min(pages - 1, pageIndex)
  const sheet = matches.slice(page * pageSize, (page + 1) * pageSize)
  useLayoutEffect(() => { search.current?.focus({ preventScroll: true }) }, [])
  useLayoutEffect(() => { turn(0) }, [query, category])
  useLayoutEffect(() => { results.current?.scrollTo(0,0) }, [query, category, page])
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
        select(old => old && names.includes(old) ? old : undefined)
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

  const previewTurn = useRef(0)
  async function preview(row: LibraryFile) {
    if (!active() || !files?.includes(row)) return
    if (study) {
      // Recheck after the files were drawn. A withdrawal or an organization
      // change between opening the shelf and choosing a file takes precedence.
      const turn = ++previewTurn.current
      const fresh = await load(true).catch(() => undefined)
      if (!active() || turn !== previewTurn.current) return
      if (!fresh?.some(file => file.id === row.id && file.name === row.name)) {
        refresh(n => n+1)
        return
      }
    }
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
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      turn(Math.max(0, Math.min(pages - 1, page + (e.key === 'PageDown' ? 1 : -1))))
      search.current?.focus({preventScroll: true})
    } else if (e.key === 'Enter' && e.target === search.current && sheet[0]) {
      e.preventDefault()
      preview(sheet[0])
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
  if (slot >= 0) return <LibraryShelf study={study} manageStudy={files && !error ? manageStudy : undefined} files={files} selected={selected} error={error} close={close}
    refresh={() => refresh(n=>n+1)} preview={preview}/>
  return <section role="dialog" aria-label="他人共享" onKeyDown={keys}>
    <div className="library-leaf library-index">
      <div className="library-heading">
        <strong>他人共享</strong>
        <button type="button" className="library-ribbon" aria-label="上传共享" title="上传共享" onClick={upload}><KnowledgeIcon name="upload"/></button>
      </div>
      <label className="library-query">
        <KnowledgeIcon name="search"/>
        <input ref={search} aria-label="搜索共享文件" placeholder="文件名或共享者" title="搜索文件名、共享者、分类或格式" value={query}
          onChange={e => type(e.currentTarget.value)} autoComplete="off" spellCheck={false}/>
      </label>
      {!!options.length && <div className="library-shelves" role="group" aria-label="书架">
        <button type="button" aria-pressed={!category} onClick={() => select(undefined)}>全部</button>
        {options.map(value => <button key={value} type="button" title={value} aria-pressed={value === category}
          onClick={() => select(value)}><span>{value}</span></button>)}
      </div>}
      <div className="library-imprint" aria-hidden="true"><KnowledgeIcon name="shared"/></div>
    </div>
    <div className="library-leaf library-entries">
      <div className="library-heading">
        <b>{category || (files?.length ? matches.length + ' 份文件' : '')}</b>
        <button type="button" aria-label="刷新他人共享" title="刷新" disabled={!files && !error}
          onClick={() => refresh(n => n+1)}><KnowledgeIcon name="refresh"/></button>
        <button type="button" className="library-shut" aria-label="关闭他人共享" title="合上" onClick={close}><KnowledgeIcon name="close"/></button>
      </div>
      {error && <p role="alert">{error} <button type="button" onClick={() => refresh(n=>n+1)}>重试</button></p>}
      {!files && !error && <p role="status">正在加载他人共享…</p>}
      {files && !matches.length && <p role="status">
        {!files.length ? '暂时没有他人共享的文件' : '没有找到匹配的文件'}
        {!!files.length && <button type="button" onClick={() => { select(undefined); type('') }}>查看全部</button>}
      </p>}
      {!!matches.length && <div className="library-results" key={page} ref={results}>
        {sheet.map(row => <button type="button" key={row.id} title={row.name}
          onClick={() => preview(row)} aria-current={row.id === selected}>
          <KnowledgeItemIcon format={knowledgeFormat(row.name)} tile/>
          <span><strong>{row.name}</strong><small>{[row.owner, row.category].filter(Boolean).join(' · ')}</small></span>
        </button>)}
      </div>}
      {pages > 1 && <div className="library-folio">
        <button type="button" title="上一页" aria-label="上一页" disabled={!page} onClick={() => turn(page-1)}>
          <KnowledgeIcon name="chevron"/>
        </button>
        <span aria-live="polite">{page+1} / {pages}</span>
        <button type="button" title="下一页" aria-label="下一页" disabled={page+1 === pages} onClick={() => turn(page+1)}>
          <KnowledgeIcon name="chevron"/>
        </button>
      </div>}
    </div>
  </section>
}

// The trusted client owns both dialogs. The sandbox knows only shelf numbers.
export function mountLibraryCatalog(container: HTMLElement, active: () => boolean, service: Service) {
  const doc = container.ownerDocument
  const win = doc.defaultView!
  const host = doc.createElement('div')
  host.className = 'af-library'
  const style = doc.createElement('style')
  style.textContent = styles + '\n' + shelfStyles
  const portal = doc.createElement('div')
  const tip = doc.createElement('span')
  tip.className = 'af-library-tip'
  tip.hidden = true
  host.append(style, portal)
  container.append(host, tip)
  const root = createRoot(portal)
  let setDesk: (open: boolean, slot?: number) => void = () => {}
  let shelfSlot: number | undefined
  let studyPanel: StudyPanel | undefined
  const layout = () => {
    if (shelfSlot !== undefined && !studyPanel) {
      const { row, columns, perspective } = shelfLayout(shelfSlot,container.clientWidth,container.clientHeight)
      host.removeAttribute('data-single')
      portal.style.width = portal.style.height = '100%'
      portal.style.setProperty('--shelf-step', row+'px')
      portal.style.setProperty('--shelf-columns', String(columns))
      portal.style.setProperty('--shelf-perspective', perspective+'px')
      return
    }
    const { width, height, single } = ledgerSize(container.clientWidth, container.clientHeight)
    host.toggleAttribute('data-single', single)
    portal.style.width = width + 'px'
    portal.style.height = height + 'px'
  }
  const observer = new win.ResizeObserver(layout)
  observer.observe(container)
  layout()
  let disposed = false
  let generation = 0
  let visible = false
  let uploadRun: LibraryOperation | undefined
  // The scene and the host can run on separate threads. Never let a tap
  // made while publishing or withdrawing dismiss the resulting receipt.
  const lateTap = (at?: number) => at !== undefined && at <= (uploadRun?.finishedAt ?? 0)
  function unhover() {
    tip.hidden = true
    tip.textContent = ''
  }
  function hover(point: Hover | null) {
    unhover()
    if (!point || disposed || visible || !active() || !validSlot(point.slot) ||
        !(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)) return
    // Browsing the room never fetches a catalog or guesses a shelf label.
    tip.textContent = point.slot === information.slot ? '上传共享' : point.slot === displayStand.slot ? '他人共享' : '浏览书架'
    tip.hidden = false
    const { clientWidth: width, clientHeight: height } = container
    const margin = tip.offsetWidth / 2 + 8
    tip.style.left = Math.max(margin, Math.min(width - margin, point.x * width)) + 'px'
    tip.style.top = (point.y * height + (point.y * height > 56 ? -42 : 18)) + 'px'
  }
  type Study = { owner: string; mine: boolean; access(): Promise<{ mine: boolean; shares: string[] }> }
  function open(slot?: number, study?: Study, panel?: StudyPanel) {
    if (disposed || (slot !== undefined && (!validSlot(slot) || !active()))) return
    // A click in the right pane or another tap on a shelf must not
    // unmount an in-flight batch. Account and session changes still reset it.
    if (uploadRun?.current) return
    if (panel && !study?.mine) return
    uploadRun = slot === information.slot || panel ? {current: false} : undefined
    unhover()
    const nextShelf = slot !== undefined && slot >= 0 ? slot : undefined
    // Keep the camera in the study. The owner's register is rendered in
    // the trusted host and never sends file details to the 3D frame.
    const switchPanel = studyPanel !== panel
    studyPanel = panel
    host.toggleAttribute('data-study-panel', !!panel)
    if (visible !== (slot !== undefined) || shelfSlot !== nextShelf) {
      shelfSlot = nextShelf
      layout()
      visible = slot !== undefined
      host.toggleAttribute('data-expanded', visible)
      // Hold only the ink until Three.js has drawn the physical book at
      // reading size. Start fetching immediately, even on a slow renderer.
      portal.inert = visible
      setDesk(visible, shelfSlot)
    } else if (switchPanel) layout()
    const stamp = ++generation
    const current = () => !disposed && stamp === generation && active()
    const browse = () => open(displayStand.slot)
    const upload = () => open(information.slot)
    const close = () => {
      open()
      container.querySelector<HTMLIFrameElement>('iframe[data-digital-office="scene"]')?.focus({preventScroll:true})
    }
    const manage = () => {
      if (!current()) return
      open()
      win.dispatchEvent(new win.CustomEvent('sherlock:knowledge-open', { detail: { section: 'shared' } }))
    }
    const manageStudy = (mode: StudyPanel) => {
      if (current() && study?.mine) open(slot, study, mode)
    }
    const returnToStudy = () => {
      if (current() && study?.mine) open(slot, study)
    }
    async function asOwner<T>(action: () => Promise<T>) {
      if (!current() || !study?.mine || !(await study.access()).mine || !current()) throw Error('书房访问已结束。')
      return action()
    }
    const sharing: LibrarySharing = panel ? {
      receipts: () => asOwner(() => service.receipts()),
      withdraw: (id, shareId) => asOwner(() => service.withdraw(id, shareId)),
      add: file => asOwner(() => service.add(file)),
      publish: (id, category) => asOwner(() => service.publish(id, category)),
    } : service
    async function studyFiles() {
      const access = await study!.access()
      if (!current()) return []
      if (access.mine !== study!.mine) throw Error('书房访问已结束。')
      const shares = new Set(access.shares)
      if (!shares.size) return []
      if (access.mine) {
        const published = await service.receipts()
        return published.filter(file => shares.has(file.shareId)).map(({id, name, category}) =>
          ({id, name, owner:study!.owner, category, updatedAt:0, size:0}))
      }
      return (await service.received(true)).filter(file => shares.has(file.id))
    }
    if (slot === undefined) root.render(<div className="library-tools">
      <button className="library-trigger" type="button" onClick={browse} aria-haspopup="dialog">
        <KnowledgeIcon name="search"/>查找共享文件
      </button>
      <button type="button" aria-label="上传共享" title="上传共享" onClick={upload} aria-haspopup="dialog">
        <KnowledgeIcon name="upload"/>
      </button>
    </div>)
    else if (uploadRun) root.render(<LibrarySharingPanel key={stamp} service={sharing} studyPanel={panel}
      running={uploadRun} active={current} back={panel ? returnToStudy : browse}
      close={panel ? returnToStudy : close} manage={manage}/>)
    else root.render(<Library key={stamp} doc={doc} active={current} load={study ? studyFiles : service.received} study={study?.owner} slot={slot}
      manageStudy={study?.mine ? manageStudy : undefined} close={close} upload={upload}/>)
  }
  function hide(at?: number) {
    if (lateTap(at)) return
    unhover()
    if (visible) open()
  }
  function reset() {
    if (uploadRun) uploadRun.current = false
    hide()
  }
  function away(event: Event) {
    const target = event.target as Element
    if (!host.contains(target) && !target.closest?.('#odyssey-right-workspace-panel')) hide()
  }
  doc.addEventListener('sherlock:knowledge-identity-changed', reset)
  doc.addEventListener('sherlock:knowledge-account-changed', reset)
  doc.addEventListener('pointerdown', away, true)
  for (const name of catalogEvents) doc.addEventListener(name, unhover)
  open()
  return {
    lookup(slot: number, at?: number) { if (!lateTap(at)) open(slot) },
    hover, hide, reset,
    study: (request: Study) => open(4, request),
    reveal() {
      if (!visible || disposed || !portal.inert || !active()) return
      portal.inert = false
      if (doc.activeElement === doc.body || container.contains(doc.activeElement))
        portal.querySelector<HTMLElement>('.library-case, .library-query input, .library-choose')?.focus({preventScroll:true})
    },
    onDesk(listener: typeof setDesk) { setDesk = listener },
    dispose() {
      observer.disconnect()
      if (visible) setDesk(false)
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
