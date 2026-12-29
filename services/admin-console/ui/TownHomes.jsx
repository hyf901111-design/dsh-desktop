import {TownAwards} from './TownAwards'
import {TownGuide} from './TownGuide'
import React, {useLayoutEffect, useRef, useState} from 'react'
import {api, useResource} from './api'
import {Button, Feedback, Modal} from './components'
import {address, areaName, districtCount, districtOf, districtSize, outerLots, outerAddresses} from '../../../packages/digital-efund/tools/home-lots.mjs'
import {avenueCount,hillside, residentialAreas, workshopSite} from '../../../packages/digital-efund/src/hills-plan'
import {promenade,streetYaw} from '../../../packages/digital-efund/src/hills-overview'
import {plan as layout, project} from '../../../packages/digital-efund/src/community'
import {parkTrails} from '../../../packages/digital-efund/src/hills-trails'
import {riverStations} from '../../../packages/digital-efund/src/town-stream'
import './homes.css'

// Preserve the orientation of the town camera so addresses can be matched
// directly to the landmarks outside the neighbourhood.
const bounds={left:-61,top:-40,width:118,height:86}
function outerPosition({x,z}) {
  const p=project(x,z)
  return {left:100*(p.x-bounds.left)/bounds.width+'%',top:100*(p.y-bounds.top)/bounds.height+'%'}
}
const parkPaths=parkTrails().map(([path,width])=>[path.getSpacedPoints(Math.ceil(path.getLength())),width])
const bank=side=>riverStations.map(({x,z,dx,dz,r})=>({x:x+side*dx*r,z:z+side*dz*r}))
const water=bank(1).concat(bank(-1).reverse())
function ParkLandmarks({area}) {
  const point=area ? ({x,z})=>area.local(x,z) : ({x,z})=>{
    const q=project(x,z,.155)
    return {x:q.x,z:q.y}
  }
  const line=path=>path.map(p=>{
    const q=point(p)
    return q.x.toFixed(2)+','+q.z.toFixed(2)
  }).join(' ')
  return <>
    {parkPaths.map(([path,w],i)=><polyline key={i} points={line(path)} fill="none" opacity={area ? .64 : 1}
      stroke="var(--road)" strokeWidth={area?w/area.scale:w*.72} strokeLinejoin="round" strokeLinecap="round"/>)}
    <polygon fill="#489fbf88" points={line(water)}/>
  </>
}
function Perimeter() {
  return <svg viewBox={Object.values(bounds).join(' ')} aria-hidden="true">
    <ParkLandmarks/>
    {residentialAreas.map(({area,paths,town})=>paths.map((street,i)=>
      <polyline key={area.lot+'-'+i} fill="none" stroke="var(--road)" strokeWidth=".78"
        points={street.map(p=>{
          const v=town(p)
          const q=project(v.x,v.z,.155)
          return q.x.toFixed(1)+','+q.y.toFixed(1)
        }).join(' ')}/>))}
    {Object.entries({office:'数字富凯',library:'图书馆',theater:'方达剧院',mcdonalds:'麦当劳'}).map(([id,label])=>{
      const {x,z}=layout.sites[id]
      const p=project(x,z)
      return <g key={id} transform={`translate(${p.x} ${p.y})`}>
        <rect x="-6" y="-3.5" width="12" height="7" rx={id==='theater'?3.5:1.3} fill={id==='mcdonalds'?'#a44c38':'#57786b'}/>
        <text textAnchor="middle" y=".65" fontSize="2.05" fill="white">{label}</text>
      </g>
    })}

  </svg>
}

const roadLines = paths => paths.map(path=>path.map(p=>p.x.toFixed(1)+','+p.z.toFixed(1)).join(' '))

// A top-down plan with the same bearing as the town camera. Fit each
// individual set of terraces, including the access road and the last bend.
function localPlan({paths,plots}) {
  const c=Math.cos(streetYaw),s=Math.sin(streetYaw)
  const project=({x,z})=>({x:x*c-z*s,y:x*s+z*c})
  const points=[...paths.flat(),...plots].map(project)
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const x=Math.min(...xs)-13,y=Math.min(...ys)-11
  const w=Math.max(...xs)-x+13,h=Math.max(...ys)-y+11
  const style={aspectRatio:w+'/'+h,'--plan-width':100*w/h+'cqh','--address-width':1200/w+'%','--plan-min':Math.ceil(w*3.35)+'px'}
  function place(p) {
    const q=project(p)
    return {left:(q.x-x)*100/w+'%',top:(q.y-y)*100/h+'%'}
  }
  return {viewBox:[x,y,w,h].join(' '),style,place}
}

export function TownHomes({organization,onClose,onToast}) {
  const path='/api/digital-office/homes?organizationId='+encodeURIComponent(organization.id)
  const [version,reload]=useState(0)
  const [section,activate]=useState('homes')
  const [writing,setWriting]=useState(false)
  const [dirty,setDirty]=useState(false)
  const [discard,promptDiscard]=useState(false)
  function changeSection(next) {activate(next);promptDiscard(false)}
  const result=useResource(path,version)
  const [busy,setBusy]=useState(false)
  const [error,report]=useState('')
  const [query,search]=useState('')
  const [choice,choose]=useState()
  const [target,aim]=useState()
  const [district,go]=useState(0)
  const [zoom,enlarge]=useState(false)
  const lock=useRef(false)
  const plan=useRef(null)
  const data=result.data
  const homes=data?.homes ?? []
  const count=districtCount(homes)
  const overview=district===null
  const page=overview ? 0 : Math.min(district,count-1)
  const local=page<0 ? residentialAreas[-page-1] : undefined
  const streets=local ?? hillside
  const lotOf=plot=>local ? plot.lot : page*districtSize+plot.lot
  const roads=React.useMemo(()=>roadLines(streets.paths),[streets])
  const frame=React.useMemo(()=>local && localPlan(local),[local])
  function moveTo(n){go(n);aim(undefined)}
  const current=homes.find(h=>h.key===choice)
  const occupants=new Map(homes.map(h=>[h.lot,h]))
  const other=occupants.get(target)
  const matches=homes.filter(h=>(h.owner+' '+address(h.lot)).toLowerCase().includes(query.trim().toLowerCase()))
  useLayoutEffect(()=>{
    const place=plan.current?.querySelector(target ? '[data-state=target]' : '[data-state=selected]')
    if(place) place.scrollIntoView?.({block:'nearest',inline:'nearest'})
  },[choice,page,zoom,current?.lot,target])
  const loading=busy||result.loading||!!result.error
  function reset(){
    if(lock.current)return
    choose(undefined); aim(undefined); report(''); reload(v=>v+1)
  }
  function focus(home){
    choose(home?.key); aim(undefined); report('')
    if(home)go(districtOf(home.lot))
  }
  async function save(){
    if(!current || !target || lock.current || loading)return
    lock.current=true; setBusy(true); report('')
    try {
      await api(path,{organizationId:organization.id,revision:data.revision,key:choice,lot:target,
        operationId:crypto.randomUUID(),reason:'住宅用地 · '+current.owner+' '+address(current.lot)+(other?' 与 '+other.owner+' 互换 ':' 搬至 ')+address(target)})
      onToast(other?'已互换两户位置':'已调整住房位置')
      aim(undefined); reload(v=>v+1)
    } catch(err){report(err.message)}
    finally {lock.current=false;setBusy(false)}
  }
  return <Modal title={'住宅用地 · '+organization.name} busy={busy||writing} onClose={()=>dirty?promptDiscard(true):onClose()}>
    <div className="homes-editor">
      <nav className="homes-sections" aria-label="住宅管理">
        <button type="button" aria-pressed={section==='homes'} disabled={busy||writing} onClick={()=>changeSection('homes')}>住房位置</button>
        <button type="button" aria-pressed={section==='guide'} disabled={busy||writing} onClick={()=>changeSection('guide')}>社区知识库{dirty?' ·':''}</button>
        <button type="button" aria-pressed={section==='awards'} disabled={busy||writing} onClick={()=>changeSection('awards')}>员工荣誉</button>
      </nav>
      {section==='awards' && <TownAwards key={organization.id} organization={organization} onToast={onToast} writing={writing} setWriting={setWriting}/>}
      {discard && <div className="homes-tools guide-warning" role="alert">
        <span>社区知识库有未保存的修改。</span>
        <Button onClick={()=>changeSection('guide')}>继续编辑</Button>
        <Button onClick={onClose}>放弃并关闭</Button>
      </div>}
      {(section==='guide'||dirty)&&<div hidden={section!=='guide'}>
        <TownGuide organization={organization} onToast={onToast} saving={writing} setSaving={setWriting}
          onDirty={updated=>{setDirty(updated);promptDiscard(false)}}/>
      </div>}
      <div hidden={section!=='homes'}>
      <div className="homes-tools">
        <span>{data && homes.length+' 户 · '+(count*districtSize+outerAddresses.length)+' 个地块'}</span>
        <select aria-label="门牌范围" value={overview?'all':page} disabled={busy} onChange={e=>moveTo(e.target.value==='all'?null:+e.target.value)}>
          <option value="all">全部住宅用地</option>
          {Array.from({length:count},(_,i)=><option value={i} key={i}>{areaName(i)}</option>)}
          {outerLots.map(p=><option key={p.lot} value={p.page}>{areaName(p.page)}</option>)}
        </select>
        <Button onClick={()=>enlarge(!zoom)}>{zoom?'全览':'放大'}</Button>
        <Button onClick={reset} disabled={busy||result.loading}>刷新</Button>
      </div>
      <Feedback {...result}/>
      {data && <div className="homes-grid">
        <div className="homes-window">
          <div ref={plan} className="homes-plan" style={frame?.style} data-zoom={zoom} data-outer={overview} data-local={!!local}>
            {overview ? <>
              <Perimeter/>
              {outerLots.map(p=><button type="button" key={p.lot} title={p.landmark} aria-label={areaName(p.page)}
                style={outerPosition(p)} disabled={busy} onClick={()=>moveTo(p.page)}>{String(-p.page).padStart(2,'0')} 号</button>)}
              <button type="button" style={{left:'37%',top:'86%'}} disabled={busy} onClick={()=>moveTo(0)}>南桥</button>
            </> : <svg viewBox={frame?.viewBox??"-193 -93 386 224"} aria-hidden="true">
              <g transform={local ? "rotate("+streetYaw*180/Math.PI+")" : "rotate(180)"}>
              {local&&<ParkLandmarks area={local}/>}
              {!local&&<><polyline points={promenade.map(p=>p.x+','+p.z).join(' ')} fill="none" stroke="var(--road)" strokeWidth="3.6"/>
              <g transform={`translate(${workshopSite.x} ${workshopSite.z}) rotate(${-workshopSite.yaw*180/Math.PI})`}>
                <title>市场</title>
                <rect x="-5.5" y="-4.5" width="11" height="9" fill="#deb477" rx="1"/>
                <path d="M-4 2v-5h8v5z" fill="#347a71"/>
                <path d="M-1.5-3v5m3-5v5" stroke="#f3d8a5" strokeWidth=".66"/>
              </g>
              </>}
              {roads.map((p,i)=><polyline points={p} key={i} fill="none" stroke="var(--road)" strokeWidth={i<(local?.avenues??avenueCount)?6.4:5.4}/>)}
              {roads.map((p,i)=><polyline points={p} key={i} fill="none" stroke="#ffffff7a" strokeDasharray="3 3" strokeWidth=".7"/>)}
              </g>
            </svg>}
            {!overview&&streets.plots.map(plot=>{
              const lot=lotOf(plot)
              const home=occupants.get(lot)
              const name=address(lot)+' · '+(home?.owner||'空地')+(home?.private?'（仅本人）':'')
              return <button type="button" key={lot} title={name} aria-label={name}
                disabled={loading||(!current&&!home)}
                data-state={target===lot?'target':current?.lot===lot?'selected':home?'occupied':'free'}
                style={frame?frame.place(plot):{left:(193-plot.x)/3.86+'%',top:(93-plot.z)/2.24+'%'}}
                onClick={()=>{if(!current||current.lot===lot)focus(current?undefined:home);else aim(lot)}}>
                {address(lot)}
              </button>
            })}
          </div>
        </div>
        <div className="homes-roster">
          <input type="search" value={query} onChange={e=>search(e.target.value)} aria-label="查找住户" placeholder="搜索住户或门牌号"/>
          <div>
            {matches.map(h=>
              <button key={h.key} type="button" aria-pressed={choice===h.key} disabled={loading}
                onClick={()=>focus(h)}><small>{address(h.lot)}</small>{h.owner}{h.private?'（仅本人）':''}</button>)}
            {!!homes.length&&!matches.length&&<p>没有匹配的住户</p>}
            {!homes.length&&<p>还没有住户建房。住户选地建房后，可在这里调整位置。</p>}
          </div>
        </div>
      </div>}
      {error&&<p role="alert">{error}</p>}
      <div className="homes-tools">
        <span>{current?current.owner+' · '+address(current.lot)+(target?(other?' ⇄ '+other.owner+' · ':' → ')+address(target):overview?' · 请选择住宅用地':' · 请选择目的地'):'先选住户，再点空地搬迁或点另一户互换'}</span>
        {current&&!overview&&<select aria-label="选择目标门牌" disabled={loading} value={target??''}
          onChange={e=>aim(Number(e.target.value)||undefined)}>
          <option value="">选择目标门牌</option>
          {streets.plots.map(lotOf).filter(lot=>lot!==current.lot).sort((a,b)=>address(a).localeCompare(address(b),'zh-CN',{numeric:true})).map(lot=>
            <option key={lot} value={lot}>{address(lot)} · {occupants.get(lot)?.owner||'空地'}</option>)}
        </select>}
        {current&&<Button disabled={busy} onClick={()=>focus(undefined)}>取消</Button>}
        <Button className="primary" loading={busy} disabled={loading||!current||!target} onClick={save}>{other?'确认互换':'保存位置'}</Button>
      </div>
      </div>
    </div>
  </Modal>
}
