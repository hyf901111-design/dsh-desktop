import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cloudKnowledgeQueryLimit, validCloudKnowledgeName, type CloudKnowledgeClient,
  type CloudKnowledgeDocument, type CloudKnowledgePage } from '../../shared/cloud-knowledge'
import { knowledgeFormat } from '../../shared/knowledge-library'
import { KnowledgeIcon, KnowledgeItemIcon } from './icons'

type Catalog = CloudKnowledgePage & { query: string; revision: number }
type Edit = { kind: 'edit'; row: CloudKnowledgeDocument; name: string; folder: string }
  | { kind: 'remove'; row: CloudKnowledgeDocument }

const folderLabel = (row: CloudKnowledgeDocument) => row.folder || '未分类'
const timestamp = new Intl.DateTimeFormat(undefined, { month: '2-digit', day: '2-digit' })
const previewId = (row: CloudKnowledgeDocument) => 'cloud:' + row.id
const fileSize = (size: number) => size < 1024 ? `${size} B` : size < 1024 * 1024
  ? `${Math.round(size / 1024)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error))
  .replace(/^Error invoking remote method '[^']+': Error: /u, '')

type Props = {
  request: CloudKnowledgeClient
  name: string
  document: Document
  menuId?: string
  menuRef: React.RefObject<HTMLDivElement>
  showMenu(event: React.MouseEvent<HTMLElement>, id: string): void
  closeMenu(): void
}

export function CloudKnowledgeLibrary({ request, name, document, menuId, menuRef, showMenu, closeMenu }: Props) {
  const [search, setSearch] = useState('')
  const query = search.trim()
  const [revision, setRevision] = useState(0)
  const [catalog, setCatalog] = useState<Catalog>()
  const current = catalog?.query === query && catalog.revision === revision ? catalog : undefined
  const [listError, setListError] = useState<{ query: string; revision: number; text: string }>()
  const error = listError?.query === query && listError.revision === revision ? listError.text : undefined
  const listSequence = useRef(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selected, setSelected] = useState<string>()
  const [edit, setEdit] = useState<Edit>()
  const [busy, setBusy] = useState<'upload' | 'download' | 'edit' | 'remove'>()
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string }>()
  const dialog = useRef<HTMLDialogElement>(null)
  const lifetime = useRef(true)

  useLayoutEffect(() => {
    lifetime.current = true
    return () => { lifetime.current = false }
  }, [])

  useEffect(() => {
    const sequence = ++listSequence.current
    const timer = setTimeout(() => {
      void request({ action: 'list', query, offset: 0 }).then(page => {
        if (sequence === listSequence.current) setCatalog({ ...page, query, revision })
      }, error => {
        if (sequence === listSequence.current) setListError({ query, revision, text: errorText(error) })
      })
    }, query ? 250 : 0)
    return () => {
      listSequence.current++
      clearTimeout(timer)
    }
  }, [request, query, revision])

  useLayoutEffect(() => {
    if (!edit) return
    const modal = dialog.current
    if (modal && !modal.open) modal.showModal()
  }, [edit])

  function refresh() {
    listSequence.current++
    setLoadingMore(false)
    setRevision(value => value + 1)
  }

  function changeSearch(value: string) {
    setSearch(value)
    if (query === value.trim()) return
    listSequence.current++
    setLoadingMore(false)
    closeMenu()
    setSelected(undefined)
  }

  async function more() {
    if (!current || current.nextOffset === null || loadingMore) return
    const sequence = listSequence.current
    setLoadingMore(true)
    setNotice(undefined)
    try {
      const page = await request({ action: 'list', query, offset: current.nextOffset })
      if (sequence !== listSequence.current) return
      const loaded = new Set(current.items.map(row => row.id))
      setCatalog({ ...page, query, revision, items: [...current.items, ...page.items.filter(row => !loaded.has(row.id))] })
    } catch (error) {
      if (sequence === listSequence.current) setNotice({ kind: 'error', text: errorText(error) })
    } finally {
      if (sequence === listSequence.current) setLoadingMore(false)
    }
  }

  function showPreview(row: CloudKnowledgeDocument) {
    const event = new CustomEvent('sherlock:knowledge-preview-file', {
      detail: { id: previewId(row), name: row.name }, cancelable: true
    })
    if (document.dispatchEvent(event)) {
      setNotice({ kind: 'error', text: '暂时无法打开右侧预览，请重试或下载文件。' })
      return
    }
    setNotice(undefined)
    setSelected(row.id)
  }

  async function upload() {
    setBusy('upload')
    setNotice(undefined)
    try {
      const { added, failed } = await request({ action: 'upload' })
      if (!lifetime.current) return
      if (added) refresh()
      const [first] = failed
      if (first) {
        const count = added ? `已上传 ${added} 个文件，` : ''
        setNotice({ kind: 'error', text: `${count}${failed.length} 个上传失败。${first.name}：${first.message}` })
      } else if (added) setNotice({ kind: 'success', text: `已上传 ${added} 个文件。` })
    } catch (error) {
      if (lifetime.current) setNotice({ kind: 'error', text: errorText(error) })
    } finally {
      if (lifetime.current) setBusy(undefined)
    }
  }

  async function download(row: CloudKnowledgeDocument) {
    setBusy('download')
    setNotice(undefined)
    try { await request({ action: 'download', id: row.id }) }
    catch (error) {
      if (lifetime.current) setNotice({ kind: 'error', text: errorText(error) })
    } finally {
      if (lifetime.current) setBusy(undefined)
    }
  }

  async function save(edit: Edit) {
    setBusy(edit.kind)
    setNotice(undefined)
    try {
      if (edit.kind === 'edit') {
        const name = edit.name.trim(), folder = edit.folder.trim()
        await request({ action: 'edit', id: edit.row.id, name, folder })
        if (!lifetime.current) return
        document.dispatchEvent(new CustomEvent('sherlock:knowledge-cloud-file-changed', {
          detail: { id: previewId(edit.row), name }
        }))
      } else {
        await request({ action: 'remove', id: edit.row.id })
        if (!lifetime.current) return
        if (selected === edit.row.id) setSelected(undefined)
        document.dispatchEvent(new CustomEvent('sherlock:knowledge-cloud-file-changed', {
          detail: { id: previewId(edit.row) }
        }))
      }
      setEdit(undefined)
      refresh()
      setNotice({ kind: 'success', text: edit.kind === 'edit' ? '已保存文件资料。' : '已删除云端文件。' })
    } catch (error) {
      if (lifetime.current) setNotice({ kind: 'error', text: errorText(error) })
    } finally {
      if (lifetime.current) setBusy(undefined)
    }
  }

  const row = current?.items.find(item => previewId(item) === menuId)
  const folders = [...new Set(current?.items.map(row => row.folder).filter(Boolean))]
  const noticeLine = notice && <p className="knowledge-cloud-notice" role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>
  const canSave = edit?.kind === 'remove' || (edit?.kind === 'edit' && validCloudKnowledgeName(edit.name) &&
    (!edit.folder.trim() || validCloudKnowledgeName(edit.folder)))
  return <>
    <main className="knowledge-file-list knowledge-cloud-library">
      <div className="knowledge-tools">
        <h2 title={name}>{name}</h2>
        <div className="knowledge-toolbar">
          <div className="knowledge-search-wrap knowledge-cloud-search">
            <label className="knowledge-search">
              <KnowledgeIcon name="search" />
              <input aria-label="搜索云端文件名或正文" placeholder="搜索文件名或正文" type="search" value={search}
                maxLength={cloudKnowledgeQueryLimit} onChange={event => changeSearch(event.target.value)} />
              <button type="button" className="knowledge-square knowledge-search-clear" aria-label="清除搜索"
                disabled={!search} onClick={() => changeSearch('')}><KnowledgeIcon name="close" /></button>
            </label>
          </div>
          <button type="button" className="knowledge-square knowledge-cloud-refresh" aria-label="刷新云端列表" title="刷新云端列表"
            disabled={Boolean(busy) || (!current && !error)} onClick={() => {
              refresh()
              document.dispatchEvent(new Event('sherlock:knowledge-cloud-refresh'))
            }}><KnowledgeIcon name="refresh" /></button>
          <button type="button" className="knowledge-primary" disabled={Boolean(busy) || Boolean(error)} onClick={() => void upload()}>
            <KnowledgeIcon name="add" />{busy === 'upload' ? '正在上传…' : '上传文件'}
          </button>
        </div>
      </div>
      {!edit && noticeLine}
      <div className="knowledge-table-area" data-received="false">
        <div className="knowledge-table-content">
          <div className="knowledge-table-wrap" aria-busy={!current && !error}>
            {current?.items.length ? <table className="knowledge-table knowledge-cloud-table">
              <thead><tr><th scope="col">文件名</th><th scope="col">文件大小</th><th scope="col">更新时间</th><th scope="col">操作</th></tr></thead>
              <tbody>{current.items.map(row => <tr key={row.id} data-selected={selected === row.id} data-knowledge-file-context-menu
                onContextMenu={event => { if (!busy) showMenu(event, previewId(row)) }}
                onClick={event => {
                  if (!busy && !(event.target as Element).closest('button')) showPreview(row)
                }}>
                <td><button type="button" className="knowledge-file-name" title={row.name} disabled={Boolean(busy)} onClick={() => showPreview(row)}>
                  <KnowledgeItemIcon format={knowledgeFormat(row.name)} tile />
                  <span className="knowledge-file-content">
                    <span className="knowledge-file-title"><span title={row.name}>{row.name}</span></span>
                    <small title={folderLabel(row)}>{folderLabel(row)}<span className="knowledge-cloud-inline-size"> · {fileSize(row.size)}</span></small>
                  </span>
                </button></td>
                <td>{fileSize(row.size)}</td>
                <td><time title={new Date(row.updatedAt).toLocaleString()} dateTime={new Date(row.updatedAt).toISOString()}>{timestamp.format(row.updatedAt)}</time></td>
                <td><button type="button" className="knowledge-square" data-knowledge-popup-trigger disabled={Boolean(busy)}
                  aria-label={row.name + '的更多操作'} aria-expanded={menuId === previewId(row)}
                  onClick={event => showMenu(event, previewId(row))}><KnowledgeIcon name="more" /></button></td>
              </tr>)}</tbody>
            </table> : <div className="knowledge-empty knowledge-load-error" role={error ? 'alert' : 'status'}>
              {error ?? (!current ? '正在加载云端文件…' : query ? '没有符合条件的云端文件。' : '暂无云端文件。')}
              {error && <button type="button" onClick={refresh}>重试</button>}
            </div>}
          </div>
          {current && current.nextOffset !== null && <div className="knowledge-cloud-more">
            <button type="button" disabled={loadingMore || Boolean(busy)} onClick={() => void more()}>{loadingMore ? '正在加载…' : '加载更多'}</button>
          </div>}
        </div>
      </div>
    </main>
    {row && <div className="knowledge-popup knowledge-action-menu" ref={menuRef} role="group" aria-label="更多操作" tabIndex={-1}
      onClick={closeMenu}>
      <button type="button" onClick={() => showPreview(row)}>打开文件</button>
      <button type="button" onClick={() => void download(row)}>下载</button>
      <button type="button" onClick={() => { setNotice(undefined); setEdit({ kind: 'edit', row, name: row.name, folder: row.folder }) }}>重命名或移动</button>
      <hr />
      <button type="button" className="knowledge-danger" onClick={() => { setNotice(undefined); setEdit({ kind: 'remove', row }) }}>删除</button>
    </div>}
    {edit && <dialog className="knowledge-dialog knowledge-cloud-dialog" ref={dialog} aria-labelledby="knowledge-cloud-dialog-title"
      onCancel={event => { event.preventDefault(); if (!busy) setEdit(undefined) }}>
      <form onSubmit={event => { event.preventDefault(); if (canSave && !busy) void save(edit) }}>
        <h2 id="knowledge-cloud-dialog-title">{edit.kind === 'edit' ? '重命名或移动文件' : '删除云端文件'}</h2>
        {edit.kind === 'edit' ? <>
          <label>文件名<input required maxLength={180} value={edit.name} autoFocus disabled={Boolean(busy)}
            onChange={event => setEdit({ ...edit, name: event.target.value })} /></label>
          <label>文件夹<input maxLength={180} value={edit.folder} placeholder="未分类" list="knowledge-cloud-folders" disabled={Boolean(busy)}
            onChange={event => setEdit({ ...edit, folder: event.target.value })} /></label>
          <datalist id="knowledge-cloud-folders">{folders.map(folder => <option key={folder} value={folder} />)}</datalist>
        </> : <p>从「{name}」删除「{edit.row.name}」？</p>}
        {noticeLine}
        <footer>
          <button type="button" disabled={Boolean(busy)} autoFocus={edit.kind === 'remove'} onClick={() => setEdit(undefined)}>取消</button>
          <button className="knowledge-primary" type="submit" disabled={!canSave || Boolean(busy)}>
            {edit.kind === 'edit' ? (busy ? '正在保存…' : '保存') : (busy ? '正在删除…' : '删除')}
          </button>
        </footer>
      </form>
    </dialog>}
  </>
}
