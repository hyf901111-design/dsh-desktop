import React, {useEffect, useState} from 'react'
import {api, time, useResource} from './api'
import {Button, Confirm, Feedback, Header, Icon, Modal} from './components'
import {arrange, areaForVenue, deskLabel, emptyArea, floorCapacity, maxFloor, venuePlans} from '../../../packages/digital-efund/tools/seating.mjs'
import {profileSVG} from '../../../packages/digital-efund/src/identity'
import {OfficePlan} from './OfficePlan'
import {DiningPlan, TheaterPlan} from './VenuePlan'
import {LibraryPlan} from './LibraryPlan'
import {TownNotices} from './TownNotices'
import {TownHomes} from './TownHomes'
import {TheaterTalks} from './TheaterTalks'
import './office.css'

const path = '/api/digital-office'
const officeName = venuePlans.office.name
const drawings = {
  office: {Plan:OfficePlan,seat:'工位',title:'工位顶视图'},
  mcdonalds: {Plan:DiningPlan,seat:'餐位',title:'餐位顶视图'},
  theater: {Plan:TheaterPlan,seat:'座位',title:'观众席顶视图'},
  library: {Plan:LibraryPlan,seat:'阅览席',title:'阅览席顶视图'}
}
const unavailable = {missing:'未同步', closed:'未开放', disabled:'已停用'}
const locationOf = seat => seat.floor + 'F · ' + deskLabel(seat.deskId)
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
      <p className="dialog-description">沿用当前楼层布局，含 {venuePlans.office.deskIds.length - 1} 个开放工位和 1 个独立工位。{!area && '新办公区的名单初始为空，保存后可设为当前办公区。'}</p>
      {duplicate && <p className="error" role="alert">已存在同名办公区</p>}
      <div className="dialog-footer">
        <Button onClick={close}>取消</Button><Button type="submit" className="primary" disabled={!valid}>{area ? '应用名称' : '配置成员'}</Button>
      </div>
    </form>
  </Modal>
}

function Editor({data, area, edit, onToast, venue, parent}) {
  const {Plan,seat:unit,title} = drawings[venue]
  const office = venue === 'office'
  const inherited = area.mode === 'inherit'
  const [floor, setFloor] = useState(1)
  const [zoom, setZoom] = useState(false)
  const [desk, setDesk] = useState(venuePlans[venue].deskIds[0])
  const [scope, setScope] = useState(!area.id)
  const [query, setQuery] = useState('')
  const seats = arrange(area, data.members, parent)
  const byMember = new Map(seats.map(s => [s.memberId, s]))
  const members = new Map(data.members.map(m => [m.membershipId, m]))
  const available = data.members.filter(m => m.available).map(m => m.membershipId)
  const current = seats.filter(s => s.floor === floor)
  const seat = current.find(s => s.deskId === desk)
  const owner = members.get(seat?.memberId)
  const last = seats.reduce((n, s) => Math.max(n, s.floor), 1)
  const term = query.trim().toLowerCase()
  const candidates = data.members.filter(m => {
    const place = byMember.get(m.membershipId)
    return (scope || place) && [m.name, m.username, m.id, m.character, place && locationOf(place)]
      .some(value => value?.toLowerCase().includes(term))
  })
  function changeTab(isScope) {
    setScope(isScope)
    setQuery('')
  }
  function selectMembers(ids) {
    const chosen = new Set(ids)
    edit({...area, mode:'selected', members:ids, seats:area.seats.filter(s => chosen.has(s.memberId))})
  }
  function toggle(id) {
    const ids = new Set(byMember.keys())
    if (ids.has(id)) ids.delete(id)
    else ids.add(id)
    selectMembers([...ids])
  }
  function assign(person) {
    const memberId = person.membershipId
    const previous = byMember.get(memberId)
    const pins = area.seats.filter(s => s.memberId !== memberId && s.memberId !== seat?.memberId)
    pins.push({memberId, deskId:desk, floor})
    if (seat && seat.memberId !== memberId) {
      pins.push({memberId:seat.memberId, deskId:previous.deskId, floor:previous.floor})
    }
    edit({...area, seats:pins})
    setQuery('')
  }
  function inherit() {
    const visible = new Set(parent.members)
    edit({...area,mode:'inherit',members:[],seats:area.seats.filter(s=>parent.mode === 'all' || visible.has(s.memberId))})
  }
  const all = area.mode === 'all'
  return <div className="office-grid">
    <section className="panel office-map">
      <div className="office-map-bar">
        <div className="office-tools">
          <h2>{title}</h2>
          <button className="office-link office-zoom" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? '看全图' : '放大'}</button>
          <select aria-label="楼层" value={floor} onChange={e => setFloor(Number(e.target.value))}>
            {Array.from({length:Math.max(last,floor)}, (_, i) => <option value={i+1} key={i}>第 {i+1} 层</option>)}
            {Math.max(last,floor) < maxFloor && <option value={Math.max(last,floor)+1}>＋ 添加楼层</option>}
          </select>
        </div>
        <div className="office-tools">
          <span className="secondary">本层 {current.length} / {floorCapacity} 位 · 共 {seats.length} 位</span>
          <button className="office-link" disabled={!current.some(s => !s.fixed)} onClick={() => {
            const pins = current.filter(s => !s.fixed).map(({memberId, floor, deskId}) => ({memberId, floor, deskId}))
            edit({...area, seats:[...area.seats,...pins]})
          }}>固定本层</button>
        </div>
      </div>
      <Plan zoom={zoom} seats={current} members={members} selected={desk} onPick={id => {setDesk(id);changeTab(false)}}/>
      <div className="office-legend">
        <span><i data-kind="fixed"/>固定</span><span><i data-kind="auto"/>自动</span><span><i/>空位</span>
        <span className="office-hint">{venue === 'theater' ? '观影视角为本人预留' : '点选' + unit + '后，在名单中安排智能体'}</span>
      </div>
    </section>
    <section className="panel office-inspector">
      <div className="office-tabs">
        <button aria-pressed={!scope} onClick={() => changeTab(false)}>{unit}安排</button>
        <button aria-pressed={scope} onClick={() => changeTab(true)}>显示范围 · {seats.length}</button>
      </div>
      {scope ? <>
        <div className="office-scope">
          {!office && <label><input type="radio" name="scope" checked={inherited} onChange={inherit}/>跟随{officeName}</label>}
          <label><input type="radio" name="scope" checked={all} onChange={() => edit({...area,mode:'all',members:[]})}/>{office ? '全部可用成员' : '全部可用'}</label>
          <label><input type="radio" name="scope" checked={!all && !inherited} onChange={() => selectMembers([...byMember.keys()])}/>指定成员</label>
        </div>
        <p className="office-help">{inherited ? officeName + '的名单会同步到这里，固定座位仅在本场景生效。勾选或取消勾选会切换为指定名单。' :
          all ? '新开放的主智能体也会自动加入。取消勾选任一成员即改为指定名单。' :
          '只显示勾选的主智能体。移出名单会一并取消固定' + unit + '。'}</p>
      </> : <div className="office-detail">
        <div className="office-line"><h2>{floor}F · {deskLabel(desk)} {unit}</h2>
          <span className="secondary">{seat ? seat.fixed ? '固定' + unit : '自动安排' : '空位'}</span>
        </div>
        {owner ? <>
          <div className="office-line office-owner">
            <Portrait person={owner}/>
            <div className="office-person">
              <strong title={owner.name}>{owner.name}</strong>
              <small title={owner.id}>{owner.username} · {owner.character}{owner.presenceVenue && ' · 已选' + venuePlans[owner.presenceVenue]?.name}</small>
            </div>
            {seat.fixed && <button className="office-link" onClick={() =>
              edit({...area, seats:area.seats.filter(s => s.memberId !== seat.memberId)})}>取消固定</button>}
          </div>
        </> : <p className="office-help">选择下方成员，将其移动到这个{unit}。</p>}
      </div>}
      <label className="search"><Icon name="search" size={16}/>
        <input type="search" aria-label="搜索办公区成员" placeholder={'搜索姓名、账号、' + unit + '或用户 ID'}
          value={query} onChange={e => setQuery(e.target.value)}/>
      </label>
      <div className="office-line office-results">
        <span>{scope ? `已选 ${seats.length} / ${available.length} 位可用成员` : '可安排的智能体'}</span>
        {scope ? <div className="office-tools">
          <button className="office-link" disabled={all || seats.length === available.length} onClick={() => selectMembers(available)}>全选</button>
          <button className="office-link" disabled={!seats.length} onClick={() => selectMembers([])}>清空</button>
        </div> : <button className="office-link" onClick={() => changeTab(true)}>调整名单</button>}
      </div>
      <div className="office-people">
        {!candidates.length && <div className="office-none">{term ? '没有匹配的成员' : scope ? '组织内暂无成员' : '请先在显示范围中选择成员'}</div>}
        {candidates.map(m => {
          const id = m.membershipId
          const place = byMember.get(id)
          const here = id === seat?.memberId
          const full = !seat && current.length >= floorCapacity && place?.floor !== floor
          const action = here ? seat.fixed ? '已固定' : '固定' : seat ? '互换' : full ? '本层已满' : '移至此处'
          const identity = <span className="office-person" title={m.name + ' · ' + m.id}>
            <span>{m.displayName || m.username}{m.presenceVenue && <small> · 已选{venuePlans[m.presenceVenue]?.name}</small>}</span>
            <small>{m.username}{place && ' · ' + locationOf(place)}{place?.fixed && ' · 固定'}</small>
          </span>
          if (scope) return <label className="office-row" key={id} data-disabled={!m.available}>
            <input type="checkbox" aria-label={'显示 ' + m.username} checked={!!place} disabled={!m.available} onChange={() => toggle(id)}/>
            {identity}{!m.available && <small>{unavailable[m.status]}</small>}
          </label>
          return <button className="office-row" key={id} aria-label={action + ' ' + m.username} data-here={here}
            disabled={full || (here && seat.fixed)} onClick={() => {
              assign(m)
              onToast((here ? '已固定' : seat ? '已互换两个' : '已移动') + unit + '，保存后生效')
            }}><Portrait person={m}/>{identity}<span>{action}</span></button>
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
  const [dialog, setDialog] = useState('')
  const parent = data?.areas.find(a => a.id === (selected ?? data.currentId))
  const saved = parent && areaForVenue(parent, venue)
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
  if (!data) return <><Header title="易方达小镇" description="配置办公区、智能体工位和显示范围。"/><Feedback {...resource}/></>
  if (!area) return <Feedback loading={!resource.error} error={resource.error}/>
  const total = arrange(area, data.members, parent).length
  const close = () => setDialog('')
  return <div className="office-page">
    <Header title="易方达小镇" description={data.organization.name + ' · ' + (office
      ? '数字富凯按组织独立排座。分身前往其他场景时保留原工位。'
      : '按名单预留座位，分身只在成员本人选择的场景出现。')}>
      <Button onClick={() => setDialog('homes')}>社区住房</Button>
      <Button onClick={() => setDialog('notices')}>公告栏</Button>
      {venue === 'theater' && <Button onClick={() => setDialog('talks')}>剧院排期</Button>}
      {draft && <Button onClick={() => setDraft(undefined)}>撤销修改</Button>}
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
        {!office && <span className="secondary">{area.mode === 'inherit' ? '名单跟随' + officeName : area.mode === 'all' ? '全部可用成员' : '单独指定成员'}</span>}
      </div>
      <small className="secondary">{stale ? '配置已更新，请撤销修改后重新核对' : draft ? '有未保存的修改' :
        !active ? '备用办公区 · 尚未启用' : data.updatedAt ? '上次更新 ' + time(data.updatedAt) : '当前使用自动排座'}</small>
    </div>
    <Editor key={data.organization.id + '/' + venue + '/' + (area.id ?? 'new')} {...{data,area,edit,onToast,venue,parent}}/>
    {dialog === 'homes' && <TownHomes key={data.organization.id} organization={data.organization} onClose={close} onToast={onToast}/>}
    {dialog === 'notices' && <TownNotices key={data.organization.id} organization={data.organization} onClose={close} onToast={onToast}/>}
    {dialog === 'talks' && <TheaterTalks key={data.organization.id + '/' + area.id} organization={data.organization}
      area={area} active={active} onClose={close} onToast={onToast}/>}
    {(dialog === 'new' || dialog === 'rename') && <AreaName area={dialog === 'rename' ? area : null} areas={data.areas}
      close={close} submit={name => {edit(dialog === 'new' ? emptyArea(null,name) : {...area,name});close()}}/>}
    {(dialog === 'save' || dialog === 'activate') && <Confirm action={{
      title:dialog === 'activate' ? '切换当前办公区' : '保存' + (office ? '办公区' : venuePlans[venue].name) + '配置',
      icon:'office',target:[data.organization.name,area.name,venuePlans[venue].name,total+' 位智能体',area.seats.length+' 个固定'+drawings[venue].seat].join(' · '),
      description:(dialog === 'activate' ? '此办公区及其全部场景的配置将一起启用。' :
        !active ? '配置将保存到备用办公区，当前办公区不变。' :
        office ? officeName + '和跟随其名单的场景会在客户端刷新后更新。' : '只更新当前场景的名单和座位，其他场景保持不变。') +
        (total ? '' : '此场景将不显示任何智能体。'),
      placeholder:'例如 调整团队' + drawings[venue].seat + '和显示范围'
    }} onClose={close} onConfirm={save}/>}
  </div>
}
