import React, { useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { knowledgeFormat, recentKnowledgeFileLimit, type RecentKnowledgeFile } from '../shared/knowledge-library'
import { KnowledgeItemIcon } from './knowledge/icons'
import arrow from './explore-assets/recent/arrow-up-right.svg?inline'
import pdf from './explore-assets/recent/pdf.svg?inline'
import pdfGlow from './explore-assets/recent/pdf-glow.svg?inline'
import pdfEdge from './explore-assets/recent/pdf-edge.svg?inline'
import pptx from './explore-assets/recent/pptx.svg?inline'
import pptxGlow from './explore-assets/recent/pptx-glow.svg?inline'
import pptxEdge from './explore-assets/recent/pptx-edge.svg?inline'
import xlsx from './explore-assets/recent/xlsx.svg?inline'
import xlsxGlow from './explore-assets/recent/xlsx-glow.svg?inline'
import xlsxEdge from './explore-assets/recent/xlsx-edge.svg?inline'
import docx from './explore-assets/recent/docx.svg?inline'
import docxGlow from './explore-assets/recent/docx-glow.svg?inline'
import docxEdge from './explore-assets/recent/docx-edge.svg?inline'
import md from './explore-assets/recent/md.svg?inline'
import mdGlow from './explore-assets/recent/md-glow.svg?inline'
import mdEdge from './explore-assets/recent/md-edge.svg?inline'
import png from './explore-assets/recent/png.svg?inline'
import pngGlow from './explore-assets/recent/png-glow.svg?inline'
import pngEdge from './explore-assets/recent/png-edge.svg?inline'

const artwork = {
  pdf: [pdf, pdfGlow, pdfEdge], ppt: [pptx, pptxGlow, pptxEdge],
  excel: [xlsx, xlsxGlow, xlsxEdge], word: [docx, docxGlow, docxEdge],
  markdown: [md, mdGlow, mdEdge], image: [png, pngGlow, pngEdge]
} as const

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
  const [icon, glow, edge] = format === 'other' || format === 'video' || format === 'audio'
    ? [null, mdGlow, mdEdge] : artwork[format]
  const title = [name, file.location, date.toLocaleString(en ? 'en-US' : 'zh-CN')].filter(Boolean).join('\n')
  return <button type="button" className="odyssey-recent-file" data-format={format} title={title}
    aria-label={name} aria-description={[file.location, time].filter(Boolean).join(' · ')} onClick={open}>
    <img className="odyssey-recent-glow" alt="" src={glow} draggable={false} />
    <img className="odyssey-recent-edge" alt="" src={edge} draggable={false} />
    <span className="odyssey-recent-type">
      {icon ? <img alt="" src={icon} draggable={false} /> : <KnowledgeItemIcon format={format} />}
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
    </div> : <div className="odyssey-recent-grid">
      {files.map(file => <FileCard key={file.id} file={file} en={en} open={() => void open(file.id)} />)}
    </div>}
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
