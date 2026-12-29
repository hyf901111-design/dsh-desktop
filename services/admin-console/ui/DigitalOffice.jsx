import React, {useEffect, useState} from 'react'
import {api, time, useResource} from './api'
import {Button, Confirm, Feedback, Header, Icon, Modal} from './components'
import {areaForVenue, deskLabel, emptyArea, venuePlans} from '../../../packages/digital-efund/tools/seating.mjs'
import {profileSVG} from '../../../packages/digital-efund/src/identity'
import {OfficePlan} from './OfficePlan'
import {BatchSeating} from './BatchSeating'
import {DiningPlan, TheaterPlan} from './VenuePlan'
import {LibraryPlan} from './LibraryPlan'
import {TownNotices} from './TownNotices'
import {TownHomes} from './TownHomes'
import {TheaterTalks} from './TheaterTalks'
import './office.css'

const path = '/api/digital-office'
const drawings = {
  office: {Plan:OfficePlan,seat:'工位',title:'工位顶视图'},
  mcdonalds: {Plan:DiningPlan,seat:'餐位',title:'餐位顶视图'},
  theater: {Plan:TheaterPlan,seat:'座位',title:'观众席顶视图'},
  library: {Plan:LibraryPlan,seat:'阅览席',title:'阅览席顶视图'}
}
const discard = () => window.confirm('有尚未保存的办公区配置，放弃这些修改吗？')

function Portrait({person}) {
  const svg = profileSVG(person, false)
  return <img className="office-avatar" alt="" src={'data:image/svg+xml,' + encodeURIComponent(svg)}/>
}

function AreaName({area, areas, close, submit}) {
  const [name, setName] = useState(area?.name ?? '')
  const duplicate = areas.some(a => a.id !== area?.id && a.name.toLowerCase() === name.trim().toLowerCase())
  const valid = name.trim() && name.trim() !== area?.name && !duplicate
  return <Modal title={area ? '编辑办公区' : '新建办公区'} onClose={close}>
    <form onSubmit={e => {e.preventDefault(); if (valid) submit(name.trim())}}>
      <label className="field">办公区名称
        <input required autoFocus maxLength={40} placeholder="例如 广州办公区" value={name} onChange={e => setName(e.target.value)}/>
      </label>
      <p className="dialog-description">沿用数字富凯单层布局，含 {venuePlans.office.deskIds.length - 1} 个开放工位和 1 个独立工位。{!area && '保存后可设为当前办公区。'}</p>
      {duplicate && <p className="error" role="alert">已存在同名办公区</p>}
      <div className="dialog-footer">
        <Button onClick={close}>取消</Button><Button type="submit" className="primary" disabled={!valid}>{area ? '应用名称' : '安排工位'}</Button>
      </div>
    </form>
  </Modal>
}

function Editor({data, area, edit, onToast, venue}) {
  const {Plan,seat:unit,title} = drawings[venue]
  const positions = venuePlans[venue].deskIds
  const capacity = positions.length
  const locationOf = seat => deskLabel(seat.deskId)
  const [zoom, setZoom] = useState(false)
  const [batch, setBatch] = useState(false)
  const [desk, setDesk] = useState(null)
  const [pending, setPending] = useState(null)
  const [query, setQuery] = useState('')
  // Only administrative reservations belong on the plan. In-scene visitors
  // must never become permanent occupants via a save, rename or area switch.
  const seats = area.seats
  const byMember = new Map(seats.map(s => [s.memberId, s]))
  const eligible = data.members.filter(m => m.available)
  const members = new Map(eligible.map(m => [m.membershipId, m]))
  const byDesk = new Map(seats.map(s => [s.deskId, s]))
  const seat = byDesk.get(desk)
  const owner = members.get(seat?.memberId)
  const person = members.get(pending)
  const selected = owner || person
  const term = query.trim().toLowerCase()
  const candidates = eligible.filter(m => {
    const place = byMember.get(m.membershipId)
    return [m.name, m.displayName, m.username, m.id, place ? locationOf(place) : '未指定' + unit]
      .some(value => value?.toLowerCase().includes(term))
  })
  const full = seats.length >= capacity
  const batchDisabled = full || eligible.length === seats.length
  function clear() {
    setDesk(null)
    setPending(null)
  }
  function assign(memberId, target) {
    const previous = byMember.get(memberId)
    const occupant = byDesk.get(target)
    if (!positions.includes(target) || !members.has(memberId) || occupant?.memberId === memberId) return
    if (occupant && !previous) return onToast('此处已有固定成员，请选择空位')
    const pins = seats.map(s => {
      if (s === previous) return {...s,deskId:target}
      if (s === occupant) return {...s,deskId:previous.deskId}
      return s
    })
    if (!previous) pins.push({memberId, deskId:target, floor:1})
    edit({...area, seats:pins})
    setDesk(target)
    setPending(null)
    setQuery('')
    onToast((occupant ? '已互换' : previous ? '已移动' : '已指定') + unit + '，保存后生效')
  }
  function pick(id) {
    // Only a deliberate pick arms a move. Keep the last assignment highlighted
    // without carrying that person into the next empty-seat selection.
    if (id === desk && (!owner || person)) return clear()
    const next = byDesk.get(id)
    if (person && (!next || !owner)) return assign(person.membershipId,id)
    setPending(next?.memberId ?? null)
    setDesk(id)
  }
  return <div className="office-grid">
    {batch && <BatchSeating {...{venue,unit,eligible,seats,Portrait}} close={()=>setBatch(false)} apply={pins=>{
      clear()
      setQuery('')
      setBatch(false)
      edit({...area,seats:[...seats,...pins]})
      onToast('已为 ' + pins.length + ' 位分身排座，保存配置后生效')
    }}/>}
    <section className="panel office-map">
      <div className="office-map-bar">
        <div className="office-tools">
          <h2>{title}</h2>
          <Button className="office-batch-open" onClick={()=>setBatch(true)} disabled={batchDisabled}
            title={full?'没有空位':batchDisabled?'所有可排座成员均已安排':'勾选成员，随机分配空位'}>批量排座</Button>
          <button className="office-link office-zoom" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? '看全图' : '放大'}</button>
        </div>
        <span className="secondary">已固定 {seats.length} / {capacity} · 空位 {capacity-seats.length}</span>
      </div>
      <Plan zoom={zoom} seats={seats} members={members} selected={desk} onPick={pick}/>
      <div className="office-legend">
        <span><i data-kind="fixed"/>固定</span><span><i/>空位</span>
        <span className="office-hint">{person && !full ? '请为' + (person.displayName || person.username) + '点选空位'
          : venue === 'theater' ? '观影视角为本人预留' : '仅显示管理员指定的' + unit}</span>
      </div>
    </section>
    <section className="panel office-inspector">
      <div className="office-detail" aria-live="polite">
        <div className="office-line">
          <h2>{desk ? deskLabel(desk) + ' ' + unit : person ? '选择空位' : '固定' + unit}</h2>
          {(desk || person) && <button className="office-link" onClick={clear}>取消选择</button>}
        </div>
        {selected && <div className="office-line office-owner">
          <Portrait person={selected}/>
          <div className="office-person">
            <strong title={selected.name}>{selected.displayName || selected.username}</strong>
            <small>{selected.username}</small>
          </div>
          {owner && <button className="office-link" onClick={() => {
            setPending(null)
            edit({...area, seats:seats.filter(s => s.memberId !== seat.memberId)})
            onToast('已取消固定，保存后生效')
          }}>取消固定</button>}
        </div>}
        {selected && !full && <label className="office-destination">{owner ? '移至' : '固定到'}
          <select aria-label={'选择目标'+unit} value="" onChange={e=>assign(selected.membershipId,e.target.value)}>
            <option value="" disabled>选择空位编号</option>
            {positions.filter(id=>!byDesk.has(id)).map(id=><option key={id} value={id}>{deskLabel(id)}</option>)}
          </select>
        </label>}
        <p className="office-help">{full ? '位置已满。选中已固定的成员后，可从名单中选择另一人互换。'
          : person ? owner ? '点图上空位移动，或在名单中点「互换」。保存配置后生效。' : '可在图上点选空位，也可按编号选位。保存配置后生效。'
          : !desk ? '点空位后选人，或先选人再点空位。移动时可直接点已固定的位置。'
          : owner ? '已选定位置。可按编号移动，或在名单中选择其他成员互换。'
          : '从下方选择成员，将其固定在这里。'}</p>
      </div>
      <p className="office-help">排座不限制入场、联机或上台演示。</p>
      <label className="search"><Icon name="search" size={16}/>
        <input type="search" aria-label="搜索办公区成员" placeholder={'搜索姓名、账号、' + unit + '或用户 ID'}
          value={query} onChange={e => setQuery(e.target.value)}/>
      </label>
      <div className="office-line office-results">
        <span>{term ? '搜索结果' : '组织成员'} · {candidates.length}</span>
        {!term && <span>未指定{unit} {eligible.length-seats.length}</span>}
      </div>
      <div className="office-people">
        {!candidates.length && <div className="office-none">{term ? '没有匹配的成员' : '暂无可排座的分身'}</div>}
        {candidates.map(m => {
          const id = m.membershipId
          const place = byMember.get(id)
          const here = id === seat?.memberId || id === pending
          const blocked = full && !place
          const action = here ? seat ? '已固定' : '已选中'
            : blocked ? '已满' : !desk ? place ? full ? '选中' : '移动' : '选位'
            : seat ? place ? '互换' : '选空位'
            : place ? '移至此处' : '固定在此'
          return <button className="office-row" key={id} aria-label={action + ' ' + m.username} data-here={here}
            disabled={!!blocked || here} onClick={() => {
              if (desk && (!seat || place)) assign(id,desk)
              else if (place) {
                setPending(id)
                setDesk(place.deskId)
              } else {
                setPending(id)
                setDesk(null)
              }
            }}>
            <Portrait person={m}/>
            <span className="office-person" title={m.name + ' · ' + m.id}>
              <span>{m.displayName || m.username}{m.presenceVenue && <small> · 已选{venuePlans[m.presenceVenue]?.name}</small>}</span>
              <small>{m.username} · {place ? locationOf(place) : '未指定' + unit}</small>
            </span>
            <span>{action}</span>
          </button>
        })}
      </div>
    </section>
  </div>
}

export function DigitalOffice({revision, refresh, onToast, dirtyRef}) {
  const [organizationId, setOrganizationId] = useState('')
  const endpoint = organizationId ? path + '?organizationId=' + encodeURIComponent(organizationId) : path
  const resource = useResource(endpoint,revision)
  const {data} = resource
  const [selected, setSelected] = useState()
  const [venue, setVenue] = useState('office')
  const office = venue === 'office'
  const [draft, setDraft] = useState()
  const [reset, setReset] = useState(0)
  const [dialog, setDialog] = useState('')
  const parent = data?.areas.find(a => a.id === (selected ?? data.currentId))
  const saved = parent && {...areaForVenue(parent, venue), mode:'all', members:[]}
  const area = draft?.area ?? saved
  const stale = draft && (draft.revision !== data?.revision || draft.orgId !== data?.organization.id)
  const active = area && area.id === data.currentId
  useEffect(() => {
    if (!draft) return
    dirtyRef.current = true
    const guard = e => {e.preventDefault();e.returnValue = true}
    window.addEventListener('beforeunload',guard)
    return () => {dirtyRef.current = false;window.removeEventListener('beforeunload',guard)}
  },[!!draft,dirtyRef])
  function edit(next) {
    if (JSON.stringify(next) === JSON.stringify(saved)) setDraft(undefined)
    else setDraft({area:next,revision:draft?.revision ?? data.revision,orgId:draft?.orgId ?? data.organization.id})
  }
  function switchTo(id) {
    if (draft && !discard()) return
    setDraft(undefined)
    setSelected(id)
  }
  function changeOrganization(next) {
    if (draft && !discard()) return
    setDraft(undefined)
    setSelected(undefined)
    setOrganizationId(next)
  }
  function changeVenue(next) {
    if (venue === next || (draft && !discard())) return
    setDraft(undefined)
    setVenue(next)
  }
  async function save(reason,operationId) {
    const result = await api(endpoint, {reason,operationId,organizationId:data.organization.id,
      revision:draft?.revision ?? data.revision,area,venue,activate:dialog === 'activate'})
    setDialog('')
    setDraft(undefined)
    setSelected(result.id)
    onToast(dialog === 'activate' ? '已切换当前办公区' : (office ? '办公区' : venuePlans[venue].name) + '配置已保存')
    refresh()
  }
  if (!data) return <><Header title="易方达小镇" description="配置办公区与各场景的固定座位。"/><Feedback {...resource}/></>
  if (!area) return <Feedback loading={!resource.error} error={resource.error}/>
  const close = () => setDialog('')
  return <div className="office-page">
    <Header title="易方达小镇" description={data.organization.name + ' · ' + (office
      ? '数字富凯按组织独立排座。未指定工位的成员也可到访。'
      : '分身随用户进入场景，仅同组织成员相互可见。')}>
      <Button onClick={() => setDialog('homes')}>住宅用地</Button>
      <Button onClick={() => setDialog('notices')}>公告栏</Button>
      {venue === 'theater' && <Button onClick={() => setDialog('talks')}>剧院排期</Button>}
      {draft && <Button onClick={() => {setDraft(undefined);setReset(n=>n+1)}}>撤销修改</Button>}
      {office && !active && !draft && <Button onClick={() => setDialog('activate')} disabled={resource.loading}>设为当前办公区</Button>}
      <Button className="primary" disabled={!draft || stale || resource.loading} onClick={() => setDialog('save')}>保存配置</Button>
    </Header>
    <Feedback {...resource}/>
    <div className="office-bar">
      <div className="office-tools">
        {data.organizations?.length > 1 && <select aria-label="组织" title="选择要配置的组织"
          value={data.organization.id} onChange={e => changeOrganization(e.target.value)}>
          {data.organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
        </select>}
        <div className="office-tabs venue-tabs" role="group" aria-label="场景">
          {Object.entries(venuePlans).map(([id,plan]) =>
            <button key={id} aria-pressed={venue === id} onClick={() => changeVenue(id)}>{plan.name}</button>)}
        </div>
        <select aria-label="办公区" value={area.id ?? ''} onChange={e => switchTo(e.target.value)}>
          {!area.id && <option value="">{area.name}</option>}
          {data.areas.map(a => <option key={a.id} value={a.id}>{a.id === area.id ? area.name : a.name}{a.id === data.currentId ? ' · 当前' : ''}</option>)}
        </select>
        {office && <Button className="text-button" onClick={() => setDialog('rename')}>编辑名称</Button>}
        {office && <Button icon="plus" onClick={() => {if (!draft || discard()) setDialog('new')}}>新建办公区</Button>}
      </div>
      <small className="secondary">{stale ? '配置已更新，请撤销修改后重新核对' : draft ? '有未保存的修改' :
        !active ? '备用办公区 · 尚未启用' : data.updatedAt ? '上次更新 ' + time(data.updatedAt) : '尚未指定固定座位'}</small>
    </div>
    <Editor key={[data.organization.id,venue,area.id,data.revision,reset].join('/')} {...{data,area,edit,onToast,venue}}/>
    {dialog === 'homes' && <TownHomes key={data.organization.id} organization={data.organization} onClose={close} onToast={onToast}/>}
    {dialog === 'notices' && <TownNotices key={data.organization.id} organization={data.organization} onClose={close} onToast={onToast}/>}
    {dialog === 'talks' && <TheaterTalks key={data.organization.id + '/' + area.id} organization={data.organization}
      area={area} active={active} onClose={close} onToast={onToast}/>}
    {(dialog === 'new' || dialog === 'rename') && <AreaName area={dialog === 'rename' ? area : null} areas={data.areas}
      close={close} submit={name => {edit(dialog === 'new' ? {...emptyArea(null,name),mode:'all'} : {...area,name});close()}}/>}
    {(dialog === 'save' || dialog === 'activate') && <Confirm action={{
      title:dialog === 'activate' ? '切换当前办公区' : '保存' + (office ? '办公区' : venuePlans[venue].name) + '配置',
      icon:'office',target:[data.organization.name,area.name,venuePlans[venue].name,area.seats.length+' 个固定'+drawings[venue].seat].join(' · '),
      description:(dialog === 'activate' ? '此办公区及其全部场景的配置将一起启用。' :
        !active ? '配置将保存到备用办公区，当前办公区不变。' :
        '只更新当前场景的排座，其他场景保持不变。'),
      placeholder:'例如 调整团队' + drawings[venue].seat
    }} onClose={close} onConfirm={save}/>}
  </div>
}
