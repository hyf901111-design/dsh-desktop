import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  knowledgeFormat, knowledgeRequestError, knowledgeSharedCategories, knowledgeShareLimit, type KnowledgeDocument,
} from '../../shared/knowledge-library'
import { LibraryRegister, type Circulation, type LibraryOperation } from './library-register'
import { KnowledgeIcon, KnowledgeItemIcon } from '../knowledge/icons'

export type LibrarySharing = Circulation & {
  add: (file: File) => Promise<Pick<KnowledgeDocument, 'id' | 'name' | 'size'>>
  publish: (id: string, category: string) => Promise<void>
}
type Upload = { file: File; id?: string; error?: string; phase?: 'adding' | 'publishing' }
type Props = {
  service: LibrarySharing
  studyPanel?: 'upload' | 'register'
  active: () => boolean
  running: LibraryOperation
  back: () => void
  close: () => void
  manage: () => void
}

function uploadError(error: unknown) {
  const message = knowledgeRequestError(error)
  return /^[\u3400-\u9fff][^/\\\n]{0,92}$/u.test(message) ? message : '共享失败，请重试。'
}

// File objects stay in the main client. The scene can open this panel but
// cannot supply a path, choose a file or initiate publication.
export function LibrarySharingPanel({ service, active, running, back, close, manage, studyPanel }: Props) {
  const [items, setItems] = useState<Upload[]>([])
  const [category, select] = useState('')
  const [notice, report] = useState('')
  const [shared, finish] = useState(0)
  const [register, openRegister] = useState(studyPanel === 'register')
  const backLabel = studyPanel ? '返回书房' : '返回他人共享'
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const choose = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!register) choose.current?.focus({preventScroll: true})
  }, [register])
  useLayoutEffect(() => {
    return () => { running.current = false }
  }, [running])

  function include(files: File[]) {
    if (running.current || !active()) return
    const next = [...items]
    let error = ''
    for (const file of files) {
      if (file.size > knowledgeShareLimit) { error = '已跳过超过 25 MB 的文件。'; continue }
      if (next.some(row => row.file.name === file.name && row.file.size === file.size &&
          row.file.lastModified === file.lastModified)) { error = '已跳过重复选择的文件。'; continue }
      if (next.length >= 64) { error = '一次最多选择 64 份文件。'; break }
      next.push({file})
    }
    setItems(next)
    report(error)
    finish(0)
  }

  async function upload() {
    if (running.current || !category || !items.length || !active()) return
    running.current = true
    setBusy(true)
    report('')
    finish(0)
    const current = () => running.current && active()
    try {
      for (const item of items) {
        if (!current()) return
        const update = (patch: Partial<Upload>) =>
          setItems(rows => rows.map(row => row.file === item.file ? { ...row, ...patch } : row))
        try {
          let id = item.id
          if (!id) {
            update({phase:'adding', error:undefined})
            const saved = await service.add(item.file)
            if (!current()) return
            if (saved.name.normalize() !== item.file.name.normalize() || saved.size !== item.file.size)
              throw Error('文件已变化，请移除后重新选择。')
            id = saved.id
          }
          // Retain the local id on a failed publish. A retry should not
          // add another copy to the knowledge base.
          update({id, phase:'publishing', error:undefined})
          await service.publish(id, category)
          if (!current()) return
          setItems(rows => rows.filter(row => row.file !== item.file))
          finish(count => count + 1)
        } catch (error) {
          if (!current()) return
          update({phase:undefined, error:uploadError(error)})
        }
      }
    } finally {
      if (current()) setBusy(false)
      running.finishedAt = performance.timeOrigin + performance.now()
      running.current = false
    }
  }

  if (register) return <LibraryRegister service={service} active={active} running={running}
    back={studyPanel === 'register' ? back : () => openRegister(false)}
    backLabel={studyPanel === 'register' ? backLabel : undefined} close={close} manage={manage}/>
  return <section role="dialog" aria-label="上传共享" aria-busy={busy} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      if (!busy) close()
    }
  }}>
    <div className="library-leaf library-index">
      <div className="library-heading">
        <strong>上传共享</strong>
        <button type="button" className="library-ribbon" onClick={back} aria-label={backLabel} title={backLabel} disabled={busy}>
          <KnowledgeIcon name="back"/>
        </button>
      </div>
      <input type="file" multiple hidden ref={picker} aria-label="选择本地文件" disabled={busy}
        onChange={event => {
          include(Array.from(event.currentTarget.files ?? []))
          event.currentTarget.value = ''
        }}/>
      <button type="button" className="library-choose" ref={choose} disabled={busy} aria-label={items.length ? '继续添加文件' : '从电脑选择文件'} onClick={() => picker.current?.click()}>
        <KnowledgeIcon name="add"/>{items.length ? '继续添加' : '选择文件'}{!items.length && <small>每份 ≤ 25 MB</small>}
      </button>
      {!!items.length && <div className="library-results library-upload-list">
        {items.map(({file,phase,error}) => <div className="library-file" key={JSON.stringify([file.name,file.size,file.lastModified])}>
          <KnowledgeItemIcon format={knowledgeFormat(file.name)} tile/>
          <span title={file.name}><strong>{file.name}</strong>
            {phase && <small role="status">{phase === 'adding' ? '正在添加到知识库…' : '正在共享…'}</small>}
            {error && <small role="alert">{error}</small>}
          </span>
          <button type="button" aria-label={'移除 ' + file.name} disabled={busy}
            onClick={() => setItems(rows => rows.filter(row => row.file !== file))}><KnowledgeIcon name="close"/></button>
        </div>)}
      </div>}
      {notice && <p role="alert">{notice}</p>}
      {shared > 0 && <p role="status">{shared} 份文件已同步到「我的共享」。</p>}
      <button type="button" className="library-mine" disabled={busy} onClick={() => { finish(0); openRegister(true) }}>
        <KnowledgeIcon name="shared"/>我的共享
      </button>
    </div>
    <div className="library-leaf library-entries">
      <div className="library-heading">
        <b>共享分类</b>
        <button type="button" className="library-shut" onClick={close} aria-label="关闭上传共享" title="合上" disabled={busy}><KnowledgeIcon name="close"/></button>
      </div>
      <div className="library-marks" role="group" aria-label="共享分类">
        {knowledgeSharedCategories.map(value => <button key={value} type="button" disabled={busy}
          aria-pressed={value === category} onClick={() => select(value)}>{value}</button>)}
      </div>
      <div className="library-footer">
        <p>{studyPanel ? '共享后，所有登录用户及其智能体都可查找和引用，包括其他组织。' : '所有登录用户及其智能体可查找和引用。'}</p>
        {!busy && shared > 0 && !items.length
          ? <button type="button" className="library-publish" onClick={close}>完成</button>
          : <button type="button" className="library-publish" disabled={!category || !items.length || busy}
          onClick={event => { if (event.isTrusted) void upload() }}>
          {busy ? '共享中…' : items.length > 1 ? '共享 ' + items.length + ' 份文件' : '共享文件'}
        </button>}
      </div>
    </div>
  </section>
}
