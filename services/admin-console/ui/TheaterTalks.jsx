import React, {useRef, useState} from 'react'
import {beijingInput, beijingSeconds, suggestedTalk, talkTime} from '../../../src/shared/theater-talks'
import {api, useResource} from './api'
import {Button, Feedback, Modal, Pagination} from './components'

const views = {upcoming:'当前及未来',past:'已结束',withdrawn:'已撤下'}
const actions = {publish:'发布排期',edit:'更新排期',withdraw:'撤下排期',restore:'恢复排期'}
const status = {publish:'排期已发布',edit:'排期已更新',withdraw:'排期已撤下',restore:'排期已恢复'}

export function TheaterTalks({organization,area,active,onClose,onToast}) {
  const path='/api/digital-office/talks?'+new URLSearchParams({organizationId:organization.id,areaId:area.id})
  const [view,setView]=useState('upcoming')
  const [page,setPage]=useState(1)
  const [refresh,setRefresh]=useState(0)
  const [busy,setBusy]=useState(false)
  const [draft,setDraft]=useState()
  const [error,setError]=useState('')
  const lock=useRef(false)
  const list=useResource(path+'&view='+view+'&page='+page,refresh)
  const editing=draft && ['publish','edit'].includes(draft.action)
  const changed=editing && ['title','speaker','start','end'].some(k=>draft[k]!==draft.initial[k])
  const start=beijingSeconds(draft?.start??''),end=beijingSeconds(draft?.end??'')
  const invalid=editing && (!(end>start) || !draft.title.trim() || !draft.speaker.trim())
  const select=next=>{ setView(next); setPage(1) }
  function open(action,item) {
    const initial=item ? {title:item.title,speaker:item.speaker,start:beijingInput(item.startsAt),end:beijingInput(item.endsAt)}
      : {title:'',speaker:'',...suggestedTalk(Date.now()/1000)}
    setError('')
    setDraft({action,item,initial,...initial,operationId:crypto.randomUUID()})
  }
  function back() {
    if(lock.current || (changed && !window.confirm('放弃未保存的排期修改吗？'))) return
    setError('')
    if (draft) setDraft(undefined)
    else onClose()
  }
  function changeStart(value) {
    const next=beijingSeconds(value)
    setDraft({...draft,start:value,...(end>start && next>0 && {end:beijingInput(next+end-start)})})
  }
  async function save(event) {
    event.preventDefault()
    if(lock.current || invalid) return
    lock.current=true
    setBusy(true)
    setError('')
    const {action,item,operationId,title,speaker}=draft
    try{
      await api(path,{organizationId:organization.id,areaId:area.id,reason:'方达剧院 · '+actions[action],
        action,operationId,...(item && {id:item.id,revision:item.revision}),
        ...(editing && {title,speaker,startsAt:start,endsAt:end})})
      if(action==='publish' || action==='restore') select('upcoming')
      else if(action==='withdraw' && list.data?.items.length===1 && page>1) setPage(page-1)
      setDraft(undefined)
      setRefresh(v=>v+1)
      onToast(status[action])
    }catch(err){
      setError(err.message)
      if(err.status===409) setRefresh(v=>v+1)
    }finally{
      lock.current=false
      setBusy(false)
    }
  }
  return <Modal drawer title={draft?actions[draft.action]:'剧院排期'} onClose={back} busy={busy}>
    <div className="town-admin theater-admin">
      <div className="town-admin-row">
        <div><strong>{organization.name}</strong>
          <p className="secondary">{area.name}{!active && '（备用）'} · 北京时间</p>
        </div>
        {!draft && <Button icon="plus" className="primary" onClick={()=>open('publish')}>新建排期</Button>}
      </div>
      {draft ? <form onSubmit={save}>
        {editing ? <>
          <label className="field">演讲主题
            <input autoFocus required maxLength={60} disabled={busy} value={draft.title}
              onChange={e=>setDraft({...draft,title:e.target.value})}/>
          </label>
          <label className="field">主讲人
            <input required maxLength={48} disabled={busy} value={draft.speaker}
              onChange={e=>setDraft({...draft,speaker:e.target.value})}/>
          </label>
          <label className="field">开始时间
            <input type="datetime-local" required disabled={busy} value={draft.start} onChange={e=>changeStart(e.target.value)}/>
          </label>
          <label className="field">结束时间
            <input type="datetime-local" required disabled={busy} value={draft.end}
              onChange={e=>setDraft({...draft,end:e.target.value})}/>
          </label>
          {end<=start && <p role="alert" className="error">结束时间应晚于开始时间。</p>}
          <p className="dialog-description">{draft.action==='publish'?'发布后将在剧院前台展示。':'更新后将在剧院前台同步，预约提醒将发给原收件人。'}</p>
        </> : <>
          <h3>{draft.title}</h3><p>{talkTime(draft.item)}</p>
          <p className="dialog-description">{draft.action==='withdraw'?
            '撤下后该时段可重新预约，原收件人会收到取消提醒。':'恢复后将重新占用该时段，提醒原收件人。'}</p>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-footer">
          <Button disabled={busy} onClick={back}>返回列表</Button>
          <Button type="submit" className={draft.action==='withdraw'?'danger':'primary'} loading={busy}
            disabled={editing && (!changed || invalid)}>{actions[draft.action]}</Button>
        </div>
      </form> : <>
        <div className="office-tabs" role="group" aria-label="排期范围">
          {Object.entries(views).map(([id,label])=><button key={id} aria-pressed={view===id} onClick={()=>select(id)}>{label}</button>)}
        </div>
        <Feedback {...list}/>
        {!list.loading && !list.error && !list.data?.items.length && <p className="feedback">暂无排期</p>}
        {list.data?.items.map(item=><article key={item.id}>
          <div className="town-admin-row">
            <time>{talkTime(item)}</time>
            <div>
              {view==='upcoming' && <Button className="text-button" onClick={()=>open('edit',item)}>编辑</Button>}
              {view==='upcoming' && <Button className="text-button" onClick={()=>open('withdraw',item)}>撤下</Button>}
              {view==='withdrawn' && item.endsAt>Date.now()/1000 && <Button className="text-button" onClick={()=>open('restore',item)}>恢复</Button>}
            </div>
          </div>
          <h3>{item.title}</h3>
          <small className="secondary">{item.speaker} · {item.reserved?'成员预约':'后台发布'}</small>
        </article>)}
        {list.data && list.data.total>list.data.pageSize && <Pagination data={list.data} onChange={setPage}/>}
      </>}
    </div>
  </Modal>
}
