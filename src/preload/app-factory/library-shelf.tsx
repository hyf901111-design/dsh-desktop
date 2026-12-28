import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { findLibraryFiles, type LibraryFile } from '../../shared/public-library'
import { knowledgeFormat } from '../../shared/knowledge-library'
import { KnowledgeIcon, KnowledgeItemIcon } from '../knowledge/icons'

type ShelfProps = {
  study?: string
  manageStudy?: (panel:'upload' | 'register') => void
  files?: LibraryFile[]
  error: string
  selected: string
  refresh(): void
  preview(file: LibraryFile): void
  close(): void
}

// The shared index publishes a category and the sharer, not that person's
// private directory tree. Do not infer any folder names from file names.
function grouped(rows: LibraryFile[], field: 'category' | 'owner') {
  const groups = new Map<string, LibraryFile[]>()
  for (const file of rows) {
    const value = file[field]
    const items = groups.get(value)
    if (items) items.push(file)
    else groups.set(value, [file])
  }
  return [...groups].sort(([a],[b]) => a.localeCompare(b, 'zh'))
}

function Dossier({ category, files, selected, preview, back, close, refresh, study }: ShelfProps & {
  category: string
  files: LibraryFile[]
  back(): void
}) {
  const [query, type] = useState('')
  const [folded, fold] = useState(new Set<string>())
  const list = useRef<HTMLDivElement>(null)
  const folders = useMemo(() => grouped(findLibraryFiles(files, undefined, query), 'owner'), [files, query])
  useLayoutEffect(() => { list.current?.scrollTo(0, 0) }, [query])
  function toggle(name: string) {
    const next = new Set(folded)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    fold(next)
  }
  return <div className="library-dossier">
    <div className="dossier-tab">
      <button type="button" aria-label="返回书架" title="返回书架" onClick={back}><KnowledgeIcon name="back"/></button>
      <strong title={category}>{category || '未分类'}</strong>
    </div>
    <div className="dossier-page">
      <div className="dossier-toolbar">
        <label className="library-query"><KnowledgeIcon name="search"/>
          <input type="search" value={query} aria-label="搜索分类内文件" placeholder="文件名或共享人"
            onChange={e => { type(e.currentTarget.value); fold(new Set()) }} autoComplete="off" spellCheck={false}/>
        </label>
        <button type="button" aria-label={study ? '刷新书房' : '刷新他人共享'} title="刷新" onClick={refresh}><KnowledgeIcon name="refresh"/></button>
        <button type="button" aria-label="离开书架" title="离开书架" onClick={close}><KnowledgeIcon name="close"/></button>
      </div>
      <div className="dossier-folders" ref={list} role="group" aria-label="按共享人分组">
        {folders.map(([owner,rows]) => <div key={owner} className="dossier-folder">
          <button type="button" aria-expanded={!folded.has(owner)} onClick={() => toggle(owner)}>
            <KnowledgeIcon name="folder"/><strong>{owner || '未标注共享人'}</strong>
            <small>{rows.length} 份</small><KnowledgeIcon name="chevron"/>
          </button>
          {!folded.has(owner) && rows.map(row => <button type="button" key={row.id}
            className="dossier-file" aria-current={selected === row.id} onClick={() => preview(row)} title={row.name}>
            <KnowledgeItemIcon format={knowledgeFormat(row.name)} tile/><span>{row.name}</span>
          </button>)}
        </div>)}
        {!folders.length && <p role="status">没有找到匹配的文件</p>}
      </div>
    </div>
  </div>
}

export function LibraryShelf(props: ShelfProps) {
  const { files, error, close, refresh, study } = props
  const [category, choose] = useState<string>()
  const [offset, move] = useState(0)
  const [columns, fit] = useState(4)
  const shelf = useRef<HTMLDivElement>(null)
  const categories = useMemo(() => grouped(files ?? [], 'category'), [files])
  const chosen = categories.find(([name]) => name === category)
  const size = columns * 2
  const page = Math.min(Math.floor(offset / size), Math.max(0, Math.ceil(categories.length / size) - 1))
  const shown = categories.slice(page * size, (page+1) * size)
  const perRow = Math.ceil(shown.length / 2)
  useLayoutEffect(() => {
    const node = shelf.current!
    const win = node.ownerDocument.defaultView!
    const layout = () => fit(Number.parseInt(win.getComputedStyle(node).getPropertyValue('--shelf-columns'),10) || 1)
    layout()
    const observer = new win.ResizeObserver(layout)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (files && !chosen) choose(undefined)
  }, [files, chosen])
  useLayoutEffect(() => {
    // Replacing the entire row can leave keyboard focus on the document.
    // Keep Escape local without taking focus from an open document preview.
    const node = shelf.current!
    if (node.ownerDocument.activeElement === node.ownerDocument.body) node.focus({preventScroll:true})
  }, [category, page])
  const back = () => choose(undefined)
  function keys(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (chosen) back()
      else close()
    } else if (!chosen && (e.key === 'PageUp' || e.key === 'PageDown')) {
      e.preventDefault()
      move(Math.max(0, Math.min(categories.length - 1, (page + (e.key === 'PageDown' ? 1 : -1)) * size)))
    } else if (e.key.startsWith('Arrow') && !(e.target instanceof HTMLInputElement)) {
      const controls = [...shelf.current!.querySelectorAll<HTMLButtonElement>('.shelf-book,.dossier-folder button')]
      const i = controls.indexOf(e.target as HTMLButtonElement)
      const delta = (['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : 1) *
        (!chosen && (e.key === 'ArrowUp' || e.key === 'ArrowDown') ? perRow : 1)
      e.preventDefault()
      const item = controls[Math.max(0, Math.min(controls.length - 1, i < 0 ? 0 : i+delta))]
      item?.focus({preventScroll:true})
      if (chosen) item?.scrollIntoView({block:'nearest'})
    }
  }
  return <div className="library-case" data-study={study ? true : undefined} role="dialog" aria-label={props.study ? props.study+'的书房' : '共享书架'} tabIndex={-1} onKeyDown={keys} ref={shelf}>
    {chosen ? <Dossier {...props} category={chosen[0]} files={chosen[1]} back={back}/> : <>
      <div className="shelf-tools">
        {props.manageStudy && <>
          <button type="button" className="study-share" aria-label="上传共享" title="上传共享" aria-haspopup="dialog"
            onClick={event => { if (event.isTrusted) props.manageStudy?.('upload') }}>
            <KnowledgeIcon name="upload"/><span>上传共享</span>
          </button>
          <button type="button" className="study-share" aria-label="我的共享" title="我的共享" aria-haspopup="dialog"
            onClick={event => { if (event.isTrusted) props.manageStudy?.('register') }}>
            <KnowledgeIcon name="shared"/><span>我的共享</span>
          </button>
        </>}
        <button type="button" aria-label={study ? '刷新书房' : '刷新他人共享'} title="刷新" onClick={refresh} disabled={!files && !error}>
          <KnowledgeIcon name="refresh"/>
        </button>
        <button type="button" aria-label="离开书架" title="离开书架" onClick={close}><KnowledgeIcon name="close"/></button>
      </div>
      {error || !categories.length ? <div className="shelf-ticket" role={error?'alert':'status'}>
        <KnowledgeIcon name="received"/>
        <span>{error || (files ? props.manageStudy ? '上传共享文件后，就能在这里按分类查看' : props.study ? '暂时没有共享文件' : '暂时没有他人共享的文件' : '正在查找共享文件…')}</span>
        {error && <button type="button" onClick={refresh}>重试</button>}
      </div> : <div className="shelf-facing" role="group" aria-label="共享分类">
        {[0,1].map(row => <div className="shelf-row" key={row}>
          {shown.slice(row*perRow,(row+1)*perRow).map(([name,items], index) => {
            const label = name || '未分类'
            const tone = (page*size + row*perRow + index) % 8
            return <button type="button" key={name} className="shelf-book" data-tone={tone}
              aria-label={label} title={label + ' · ' + items.length + ' 份'} onClick={() => choose(name)}>
              <span className="shelf-binding">
                <KnowledgeIcon name="folder"/>
                <strong data-long={label.length > 10 || undefined}>{label}</strong>
                <span>{items.length} 份</span>
              </span>
            </button>
          })}
        </div>)}
      </div>}
      {categories.length > size && <div className="shelf-turn">
        <button type="button" aria-label="上一排" disabled={!page} onClick={() => move((page-1)*size)}><KnowledgeIcon name="chevron"/></button>
        <span aria-live="polite">{page+1} / {Math.ceil(categories.length / size)}</span>
        <button type="button" aria-label="下一排" disabled={(page+1)*size >= categories.length}
          onClick={() => move((page+1)*size)}><KnowledgeIcon name="chevron"/></button>
      </div>}
    </>}
  </div>
}
