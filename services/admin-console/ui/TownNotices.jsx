import React, {useRef, useState} from 'react'
import {api, time, useResource} from './api'
import {Button, Feedback, Modal, Pagination} from './components'
import {NoticeCarousel, checkSlides, draftCarousel, noticePayload} from './NoticeCarousel'

const actions = {publish:'发布公告', edit:'更新公告', withdraw:'撤下公告', restore:'恢复公告'}

export function TownNotices({organization, onClose, onToast}) {
  const path = '/api/digital-office/notices?organizationId=' + encodeURIComponent(organization.id)
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const list = useResource(path + '&page=' + page, version)
  const [draft, setDraft] = useState()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const editing = draft?.action === 'edit' || draft?.action === 'publish'
  const hasMedia = editing && draft.slides.length > 0
  const changed = editing && (draft.mediaChanged || draft.title !== (draft.item?.title ?? '') || draft.body !== (draft.item?.body ?? ''))
  function open(action, item) {
    setError('')
    setDraft({action, item, ...draftCarousel(path,item), title:item?.title ?? '', body:item?.body ?? '', operationId:crypto.randomUUID()})
  }
  function back() {
    if (busy || (changed && !window.confirm('放弃未发布的公告修改吗？'))) return
    setError('')
    if (draft) setDraft(undefined)
    else onClose()
  }
  async function save(event) {
    event.preventDefault()
    if (submitting.current || !draft) return
    const {action, item, operationId, title, body} = draft
    submitting.current=true
    setBusy(true)
    setError('')
    try {
      if (hasMedia) await checkSlides(draft.slides)
      const input = { organizationId:organization.id, action, operationId,
        reason: '小镇公告栏 · ' + actions[action],
        ...(item && {id:item.id, revision:item.revision}),
        ...(editing && {title, body}) }
      await api(path, editing ? noticePayload(input, draft) : input)
      if (action === 'publish') setPage(1)
      setDraft(undefined)
      setVersion(v=>v+1)
      onToast({publish:'已发布公告',edit:'公告已更新',withdraw:'已撤下公告',restore:'公告已恢复'}[action])
    } catch (err) {
      setError(err.message)
      if (err.status === 409) setVersion(v=>v+1)
    } finally {
      submitting.current=false
      setBusy(false)
    }
  }
  return <Modal drawer title={draft ? actions[draft.action] : '小镇公告栏'} onClose={back} busy={busy}>
    <div className="town-admin">
      <div className="town-admin-row">
        <div><strong>{organization.name}</strong>
          <p className="secondary">仅本组织成员可在小镇地图上查看</p>
        </div>
        {!draft && <Button icon="plus" className="primary" onClick={()=>open('publish')}>新建公告</Button>}
      </div>
      {draft ? <form onSubmit={save}>
        {editing ? <>
          <label className="field">标题
            <input autoFocus required aria-label="公告标题" value={draft.title} maxLength={60}
              disabled={busy} onChange={e=>setDraft({...draft,title:e.target.value})}/>
          </label>
          <NoticeCarousel disabled={busy} draft={draft} onChange={(patch, message='')=>{
            setError(message)
            if (patch) setDraft(previous=>({...previous,...patch}))
          }}/>
          <label className="field">正文
            <textarea required={!hasMedia} aria-label="公告正文" rows={7} placeholder={hasMedia ? '选填，可补充轮播内容' : ''} maxLength={4000} value={draft.body}
              disabled={busy} onChange={e=>setDraft({...draft,body:e.target.value})}/>
            <small>{draft.body.length} / 4000</small>
          </label>
        </> : <>
          <h3>{draft.title}</h3>
          <p className="dialog-description">{draft.action==='withdraw'
            ? '撤下后，成员将无法在公告栏和往期公告里看到这条内容。可随时恢复。'
            : '这条公告将按原发布日期重新显示在公告栏中。'}</p>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-footer">
          <Button disabled={busy} onClick={back}>返回列表</Button>
          <Button type="submit" className={draft.action==='withdraw'?'danger':'primary'} loading={busy}
            disabled={(editing && (!changed || !draft.title.trim() || (!hasMedia && !draft.body.trim())))}>{actions[draft.action]}</Button>
        </div>
      </form> : <>
        <Feedback {...list}/>
        {!list.loading && !list.error && !list.data?.items.length && <p className="feedback">还没有公告</p>}
        {list.data?.items.map(n=><article key={n.id}>
          <div className="town-admin-row">
            <small className="secondary">{time(n.publishedAt)}{n.media ? ' · '+n.media.types.length+' 份素材' : ''}{n.withdrawnAt ? ' · 已撤下' : n.revision>1 ? ' · 已更新' : ''}</small>
            <div>
              {!n.withdrawnAt && <Button className="text-button" onClick={()=>open('edit',n)}>编辑</Button>}
              <Button className="text-button" onClick={()=>open(n.withdrawnAt?'restore':'withdraw',n)}>{n.withdrawnAt?'恢复':'撤下'}</Button>
            </div>
          </div>
          <h3>{n.title}</h3>
          {n.body !== n.title && <p>{n.body}</p>}
        </article>)}
        {list.data && list.data.total>list.data.pageSize && <Pagination data={list.data} onChange={setPage}/>}
      </>}
    </div>
  </Modal>
}
