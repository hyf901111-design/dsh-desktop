import React, { useLayoutEffect, useRef, useState } from 'react'
import type { LibraryReceipt } from '../../shared/public-library'
import { knowledgeFormat, knowledgeRequestError } from '../../shared/knowledge-library'
import { KnowledgeIcon, KnowledgeItemIcon } from '../knowledge/icons'

export type LibraryOperation = { current: boolean; finishedAt?: number }
export type Circulation = {
  receipts(): Promise<LibraryReceipt[]>
  withdraw(id: string, shareId: string): Promise<void>
}

type RegisterProps = {
  service: Circulation
  active: () => boolean
  running: LibraryOperation
  back: () => void
  backLabel?: string
  close: () => void
  manage: () => void
}

// Personal receipts are requested only after a deliberate click in the
// trusted book. A shelf number or a message from the scene cannot select one.
export function LibraryRegister({service, active, running, back, backLabel = '返回上传共享', close, manage}: RegisterProps) {
  const [rows, list] = useState<LibraryReceipt[]>()
  const [query, search] = useState('')
  const [selection, choose] = useState('')
  const [notice, report] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, refresh] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    input.current?.focus({preventScroll:true})
    return () => { mounted.current = false }
  }, [])

  useLayoutEffect(() => {
    const doc = input.current!.ownerDocument
    let sequence = 0
    async function load() {
      if (!active() || running.current) return
      const id = ++sequence
      try {
        const result = await service.receipts()
        if (id !== sequence || !active() || running.current) return
        list(result)
        choose(previous => result.some(item => item.shareId === previous) ? previous : '')
      } catch {
        if (id === sequence && active() && !running.current) {
          list(undefined)
          report('暂时无法读取共享记录。')
        }
      }
    }
    void load()
    doc.addEventListener('sherlock:knowledge-changed', load)
    doc.defaultView!.addEventListener('focus', load)
    return () => {
      sequence++
      doc.removeEventListener('sherlock:knowledge-changed', load)
      doc.defaultView!.removeEventListener('focus', load)
    }
  }, [active, service, revision, running])

  const normalized = query.trim().normalize('NFKC').toLowerCase()
  const filtered = rows?.filter(item => (item.name+' '+item.category).normalize('NFKC').toLowerCase().includes(normalized))
  const selected = filtered?.find(item => item.shareId === selection)
  async function withdraw() {
    if (!active() || !selected || running.current) return
    running.current = true
    setBusy(true)
    report('')
    try {
      await service.withdraw(selected.id, selected.shareId)
      if (mounted.current && active()) {
        list(previous => previous?.filter(item => item.shareId !== selected.shareId))
        report('已撤回共享，原文件保留在知识库。')
      }
    } catch (error) {
      if (mounted.current && active()) {
        const message = knowledgeRequestError(error)
        report(/^[\u3400-\u9fff][^/\\\n]{0,92}$/u.test(message) ? message : '暂时无法撤回共享，请重试。')
      }
    } finally {
      running.finishedAt = performance.timeOrigin + performance.now()
      running.current = false
      if (mounted.current && active()) {
        choose('')
        setBusy(false)
        refresh(n => n + 1)
      }
    }
  }
  return <section role="dialog" aria-label="我的共享" aria-busy={busy} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      if (!busy) back()
    }
  }}>
    <div className="library-leaf library-index">
      <div className="library-heading">
        <strong>我的共享</strong>
        <button type="button" disabled={busy} className="library-ribbon" onClick={back} aria-label={backLabel} title={backLabel}>
          <KnowledgeIcon name="back"/>
        </button>
      </div>
      <label className="library-query">
        <KnowledgeIcon name="search"/>
        <input ref={input} value={query} disabled={busy} autoComplete="off" aria-label="搜索我的共享" placeholder="搜索文件名或分类"
          onChange={event => {search(event.currentTarget.value); choose(''); report('')}}/>
      </label>
      {filtered && !filtered.length && <p>{rows?.length ? '没有找到匹配的文件' : '还没有共享文件'}</p>}
      {!!filtered?.length && <div className="library-results library-upload-list">
        {filtered.map(item => <button type="button" key={item.shareId} disabled={busy} aria-current={item === selected}
          title={item.name} onClick={() => {choose(item.shareId); report('')}}>
          <KnowledgeItemIcon format={knowledgeFormat(item.name)} tile/>
          <span><strong>{item.name}</strong><small>{item.category}</small></span>
        </button>)}
      </div>}
      <button type="button" className="library-mine" disabled={busy} onClick={manage} aria-label="在知识库中查看" title="在知识库中查看">
        <KnowledgeIcon name="document"/>知识库</button>
    </div>
    <div className="library-leaf library-entries">
      <div className="library-heading">
        <b>共享登记</b>
        <button type="button" className="library-shut" aria-label="关闭我的共享" title="合上" disabled={busy} onClick={close}><KnowledgeIcon name="close"/></button>
      </div>
      {selected ? <>
        <p className="library-receipt"><strong>{selected.name}</strong><br/>{selected.category}</p>
        <div className="library-footer">
          <p>撤回后他人无法访问，原文件保留。</p>
          <button type="button" className="library-publish" disabled={busy}
            onClick={event => { if (event.isTrusted) void withdraw() }}>{busy ? '正在撤回…' : '撤回共享'}</button>
        </div>
      </> : <p role="status">{notice || (!rows ? '正在读取…' : rows.length ? '选择文件' : '')}</p>}
      {!rows && notice && <button type="button" onClick={() => { report(''); refresh(n => n+1) }}>重试</button>}
    </div>
  </section>
}
