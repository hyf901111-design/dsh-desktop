import React, {useState} from 'react'
import {Button, Icon, Modal} from './components'
import {deskLabel, venuePlans} from '../../../packages/digital-efund/tools/seating.mjs'

// Sample without replacement from this plan only, including unsaved manual
// reservations in the occupied set. Never shuffle an existing assignment.
export function drawSeats(free, ids, random = Math.random) {
  const pool = [...new Set(free)]
  if (ids.length > pool.length || new Set(ids).size !== ids.length) return []
  return ids.map(memberId => {
    const index = Math.floor(random() * pool.length)
    const [deskId] = pool.splice(index,1)
    return {memberId,deskId,floor:1,join:true}
  })
}

export function BatchSeating({venue, unit, eligible, seats, close, apply, Portrait}) {
  const [query, search] = useState('')
  const [selection, select] = useState(new Set())
  const [preview, show] = useState([])
  const plan = venuePlans[venue]
  const fixed = new Set(seats.map(s=>s.memberId))
  const taken = new Set(seats.map(s=>s.deskId))
  const free = plan.deskIds.filter(id=>!taken.has(id))
  const waiting = eligible.filter(m=>!fixed.has(m.membershipId))
  const chosen = waiting.filter(m=>selection.has(m.membershipId))
  const term = query.trim().toLowerCase()
  const matches = waiting.filter(m=>[m.name,m.displayName,m.username,m.id].some(v=>v?.toLowerCase().includes(term)))
  const capacity = free.length - chosen.length
  const remaining = matches.filter(m=>!selection.has(m.membershipId))
  const reviewing = preview.length>0
  const proposed = new Map(preview.map(s=>[s.memberId,s.deskId]))
  const complete = preview.length===chosen.length && chosen.every(m=>free.includes(proposed.get(m.membershipId)))
  function toggle(id) {
    const next = new Set(selection)
    if (next.has(id)) next.delete(id)
    else if (capacity>0) next.add(id)
    select(next)
  }
  function fill() {
    const next = new Set(selection)
    for (const m of remaining.slice(0,capacity)) next.add(m.membershipId)
    select(next)
  }
  function draw() {
    show(drawSeats(free, chosen.map(m=>m.membershipId)))
  }
  return <Modal title={'批量排座 · '+plan.name} onClose={close}>
    <section className="office-batch">
      <p className="dialog-description">保留已指定的 {seats.length} 个{unit}。{reviewing ? '加入后请保存配置。' : '只为未排座的分身分配空位。'}已选其他场景的分身到访时入座。</p>
      {!reviewing && <label className="search"><Icon name="search" size={16}/>
        <input type="search" autoFocus aria-label="搜索未排座成员" placeholder="搜索姓名、账号或用户 ID" value={query} onChange={e=>search(e.target.value)}/>
      </label>}
      <div className="office-line">
        <span aria-live="polite">已选 {chosen.length} 人 · {free.length} 个空位</span>
        {!reviewing && <div className="office-tools">
          <button className="office-link" type="button" disabled={!remaining.length || capacity<=0} onClick={fill}>
            {remaining.length>capacity && capacity>0 ? '选满空位' : term ? '选中搜索结果' : '全选'}</button>
          <button className="office-link" type="button" disabled={!chosen.length} onClick={()=>select(new Set())}>清空</button>
        </div>}
      </div>
      <div className="office-batch-list">
        {!reviewing && !matches.length && <p className="office-none">没有匹配的未排座成员</p>}
        {(reviewing?chosen:matches).map(m=>{
          const id=m.membershipId, checked=selection.has(id)
          return <label key={id} className="office-batch-item">
            {!reviewing && <input type="checkbox" aria-label={m.username} checked={checked} disabled={!checked && capacity<=0} onChange={()=>toggle(id)}/>}
            <Portrait person={m}/>
            <span className="office-person"><strong>{m.displayName||m.username}</strong><small>{m.username}</small></span>
            {reviewing && proposed.has(id) && <strong className="office-batch-desk">{deskLabel(proposed.get(id))}</strong>}
          </label>
        })}
      </div>
      {!capacity && !reviewing && <small role="status">空位已选满，可取消勾选后换人。</small>}
      <div className="dialog-footer">
        <Button onClick={reviewing?()=>show([]):close}>{reviewing?'返回修改':'取消'}</Button>
        <Button onClick={draw} className={reviewing?'':'primary'} disabled={!chosen.length || capacity<0}>{reviewing?'重新分配':'随机分配'}</Button>
        {reviewing && <Button className="primary" disabled={!complete} onClick={()=>apply(preview)}>加入场景</Button>}
      </div>
    </section>
  </Modal>
}
