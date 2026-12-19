import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createPortal } from 'react-dom'
import {
  knowledgeFormat, recentKnowledgeFileLimit, recentKnowledgePageCount, recentKnowledgePageSize,
  type KnowledgeFormat, type RecentKnowledgeFile
} from '../shared/knowledge-library'
import { createExplorePager } from './explore-pager'
import { navigationAppIcon } from './home-apps'
import arrow from './explore-assets/recent/arrow-up-right.svg?inline'

// One folded page, with a distinct mark even when viewed without colour.
const fileMarks: Record<KnowledgeFormat, { color: string; mark: string }> = {
  pdf: { color: '#d8424e', mark: 'M7 18c1.6 1.4 6-7.4 4.4-9-2.3-1.2.2 6.7 5.1 7.2 2.6-.6-1.3-3.2-8.5.3q-1.5.8-1 1.5Z' },
  ppt: { color: '#c85d1a', mark: 'M8 17v-4m4 4V9.5m4 7.5v-6' },
  excel: { color: '#178452', mark: 'M7 10h10v8H7Zm0 4h10m-6-4v8' },
  word: { color: '#356ed0', mark: 'M7.5 10.5h9m-9 3.5h9m-9 3.5h5.5' },
  markdown: { color: '#607292', mark: 'M6.5 17v-6l2.6 3.2 2.6-3.2v6m4.3-6v6m-1.8-1.9L16 17l1.8-1.9' },
  image: { color: '#8858c8', mark: 'M7 17.5l3.5-4.5 2.2 2.6 1.8-2.1 2.5 4ZM8.5 10a.8.8 0 1 0 0 .01' },
  audio: { color: '#117d87', mark: 'M7 15v-2m2.5 4v-6m2.5 7.5v-9m2.5 7V12m2.5 3v-2' },
  video: { color: '#ae497f', mark: 'M9.5 10l6.5 4-6.5 4Z' },
  other: { color: '#697586', mark: 'M8 14h.2m3.7 0h.2m3.7 0h.2' }
}

function RecentFileIcon({ format }: { format: KnowledgeFormat }) {
  const { color, mark } = fileMarks[format]
  return <svg className="odyssey-recent-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
    <path fill={color} d="M5.5 1.5h9L21 8v12a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 20V4a2.5 2.5 0 0 1 2.5-2.5Z" />
    <path fill="#fff" opacity=".5" d="M14.5 1.5V6a2 2 0 0 0 2 2H21Z" />
    <path d={mark} fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

type FileTarget = Pick<RecentKnowledgeFile, 'id' | 'name'>
export interface RecentFileSource {
  list(): Promise<RecentKnowledgeFile[]>
  resolve(id: string): Promise<FileTarget | null>
}

function fileTime(date: Date, en: boolean) {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const day = date.toDateString()
  const prefix = day === today.toDateString() ? (en ? 'Today' : '今天')
    : day === yesterday.toDateString() ? (en ? 'Yesterday' : '昨天') : ''
  if (prefix) return prefix + ' ' + [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, '0')).join(':')
  const sameYear = date.getFullYear() === today.getFullYear()
  if (!en) return (sameYear ? '' : date.getFullYear() + '年') + (date.getMonth() + 1) + '月' + date.getDate() + '日'
  return date.toLocaleDateString('en-US', { year: sameYear ? undefined : 'numeric', month: 'short', day: 'numeric' })
}

function FileCard({ file, en, open }: { file: RecentKnowledgeFile; en: boolean; open(): void }) {
  const { name } = file, date = new Date(file.usedAt), format = knowledgeFormat(name)
  const time = fileTime(date, en)
  const extension = name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.') + 1).toUpperCase() : ''
  const title = [name, file.location, date.toLocaleString(en ? 'en-US' : 'zh-CN')].filter(Boolean).join('\n')
  return <button type="button" className="odyssey-recent-file" data-format={format} title={title}
    aria-label={name} aria-description={[file.location, time].filter(Boolean).join(' · ')} onClick={open}>
    <span className="odyssey-recent-type">
      <RecentFileIcon format={format} />
      <span>{extension && extension.length <= 12 ? extension : (en ? 'FILE' : '文件')}</span>
    </span>
    <span className="odyssey-recent-name" dir="auto">{name}</span>
    <time dateTime={date.toISOString()}>{time}</time>
  </button>
}

interface Actions {
  manage(): void
  preview(file: FileTarget): void
}

function RecentPages({ doc, files, en, open, manage }: {
  doc: Document; files: RecentKnowledgeFile[]; en: boolean; open(id: string): void; manage(): void
}) {
  const host = useRef<HTMLDivElement>(null)
  const pager = useRef<ReturnType<typeof createExplorePager>>()
  // The pager owns the sliding frames. React owns the cards inside each frame.
  const [grids] = useState(() => Array.from({ length: recentKnowledgePageCount }, () => {
    const grid = doc.createElement('div')
    grid.className = 'odyssey-recent-grid'
    return grid
  }))
  const pages: RecentKnowledgeFile[][] = []
  for (let i = 0; i < files.length; i += recentKnowledgePageSize) {
    pages.push(files.slice(i, i + recentKnowledgePageSize))
  }
  // Never show a page containing just the library shortcut.
  const last = pages[pages.length - 1]!
  if (last.length === recentKnowledgePageSize) pages.push([last.pop()!])
  const count = pages.length

  useLayoutEffect(() => {
    const el = host.current!, win = doc.defaultView!
    const previous = Number(el.dataset.recentPage ?? 1) - 1
    const control = pager.current = createExplorePager(el, 'recent')
    const layout = () => {
      const height = el.clientHeight
      if (!height) return
      control.layout(grids.slice(0, count), 1, height + 32)
      const focused = doc.activeElement
      if (focused && el.contains(focused) && !focused.closest('[inert]')) {
        focused.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    layout()
    control.show(previous, false)
    control.setVisible(true)
    const resize = new win.ResizeObserver(layout)
    resize.observe(el)
    return () => { resize.disconnect(); control.dispose(); pager.current = undefined }
  }, [doc, grids, count])
  useLayoutEffect(() => { pager.current?.labels() }, [en])

  function navigate(event: React.KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const card = event.target as HTMLElement
    const grid = card.parentElement!
    const index = grids.indexOf(grid as HTMLDivElement)
    if (index < 0) return
    const cards = grids.slice(0, count).flatMap(group => [...group.querySelectorAll('button')])
    const columns = doc.defaultView!.getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns,
      PageUp: -recentKnowledgePageSize, PageDown: recentKnowledgePageSize
    }
    const offset = offsets[event.key]
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 :
      offset === undefined ? undefined : cards.indexOf(card as HTMLButtonElement) + offset
    if (to === undefined) return
    event.preventDefault()
    const target = cards[Math.min(cards.length - 1, Math.max(0, to))]!
    const targetPage = grids.indexOf(target.parentElement as HTMLDivElement)
    if (index !== targetPage) pager.current?.show(targetPage)
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  return <div className="odyssey-recent-pages" ref={host} onKeyDown={navigate}>
    {pages.map((group, i) => createPortal(<>
      {group.map(file => <FileCard key={file.id} file={file} en={en} open={() => open(file.id)} />)}
      {i === count - 1 && <button type="button" className="odyssey-recent-manage" onClick={manage}>
        <i aria-hidden="true" style={{ maskImage: navigationAppIcon('knowledge') }} />
        <span>{en ? 'Go to library' : '进入知识库'}<img alt="" src={arrow} draggable={false} /></span>
      </button>}
    </>, grids[i]!, String(i)))}
  </div>
}

function RecentFiles({ doc, en, source, actions }: {
  doc: Document; en: boolean; source?: RecentFileSource; actions: Actions
}) {
  const [files, setFiles] = useState<RecentKnowledgeFile[]>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [unavailable, setUnavailable] = useState(false)
  const opening = useRef<string>()
  useEffect(() => {
    let sequence = 0
    async function refresh() {
      const request = ++sequence
      try {
        const rows = await source?.list() ?? []
        if (request !== sequence) return
        setFiles(rows.slice(0, recentKnowledgeFileLimit))
        setFailed(false)
      } catch {
        if (request === sequence) setFailed(true)
      }
    }
    void refresh()
    doc.addEventListener('sherlock:knowledge-changed', refresh)
    return () => {
      sequence++
      opening.current = undefined
      doc.removeEventListener('sherlock:knowledge-changed', refresh)
    }
  }, [doc, source, retry])

  async function open(id: string) {
    if (opening.current || !source) return
    opening.current = id
    setUnavailable(false)
    try {
      const file = await source.resolve(id)
      if (opening.current !== id) return
      if (file?.id === id) return actions.preview(file)
      setUnavailable(true)
      setRetry(n => n + 1)
    } catch {
      if (opening.current === id) setFailed(true)
    } finally { opening.current = undefined }
  }

  return <>
    <div className="odyssey-recent-heading">
      <span>{en ? 'Recent files' : '最近使用'}</span>
      <button type="button" onClick={actions.manage}>
        {en ? 'Open Knowledge Base' : '打开知识库'}<img alt="" src={arrow} draggable={false} />
      </button>
    </div>
    {failed ? <div className="odyssey-recent-status" role="status">
      {en ? 'Could not load recent files.' : '暂时无法读取最近文件'}
      <button type="button" onClick={() => { setFailed(false); setRetry(n => n + 1) }}>{en ? 'Retry' : '重试'}</button>
    </div> : !files?.length ? <div className="odyssey-recent-status" role="status">
      {files ? (en ? 'No recent files' : '暂无最近使用的文件') : (en ? 'Loading…' : '正在加载…')}
    </div> : <RecentPages doc={doc} files={files} en={en} open={open} manage={actions.manage} />}
    {unavailable && <div role="status" className="odyssey-recent-notice">{en ? 'File no longer available.' : '此文件已不可用'}</div>}
  </>
}

export function createExploreRecentFiles(panel: HTMLElement, source: RecentFileSource | undefined, actions: Actions) {
  let root: Root | undefined
  panel.dataset.uiPreserve = ''
  function dispose() {
    root?.unmount()
    root = undefined
  }
  return {
    sync(visible: boolean, en: boolean) {
      if (!visible) return dispose()
      root ??= createRoot(panel)
      root.render(<RecentFiles doc={panel.ownerDocument} en={en} source={source} actions={actions} />)
    },
    dispose
  }
}
