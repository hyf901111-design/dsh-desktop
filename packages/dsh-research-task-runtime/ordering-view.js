export const orderingStyle=`
.age-slot,.order-slot{flex:2 1 min(320px,100%);container:ordering / inline-size}
.activity,.ordering{display:grid;gap:9px;line-height:1.4;font-variant-numeric:tabular-nums}
.observation-heading,.chosen-observation,.order-question,.counterpart{display:flex;gap:5px 10px;justify-content:space-between;align-items:baseline;flex-wrap:wrap;font-size:12px}
.observation-heading strong,.order-question strong{font-size:14px;font-weight:600}
.observation-heading .mode[aria-pressed=true],.counterpart [aria-pressed=true]{background:var(--wash);color:var(--sherlock-link,var(--primary))}
.chosen-observation{justify-content:start;align-items:center;overflow-wrap:anywhere;gap:3px 10px}
.chosen-observation b{font-weight:620;font-size:14px}
.chosen-observation slot{margin-left:auto}
.chosen-observation span{color:var(--muted)}
.chosen-observation[role=status]{min-height:23px}
.activity-rows{display:grid;grid-template-columns:minmax(98px,1.1fr) minmax(65px,1fr) max-content}
.activity-line{display:grid;grid-column:1/-1;grid-template-columns:subgrid;text-align:left;gap:0 11px;min-height:46px;
 align-items:center;border-bottom:1px solid var(--rule);padding:6px;border-radius:0;max-width:none}
.activity-line[aria-pressed=true]{background:var(--wash)}
.activity-line[aria-pressed=true] b{color:var(--sherlock-link,var(--primary))}
.activity-line .push-name{display:grid;gap:1px;min-width:0;overflow-wrap:anywhere;font-size:14px;font-weight:570}
.push-name .hint{font-size:12px;font-weight:450}
.activity-line>b{font-size:13px;font-weight:610;text-align:right}
.push-elapsed{display:grid;align-content:center;gap:5px;min-width:0}
.push-elapsed time{font-size:12px;font-weight:500;white-space:nowrap}
.push-rail{display:block;position:relative;height:1px;background:var(--rule);margin:3px 0}
.push-rail i{display:block;position:absolute;top:-1px;right:0;height:3px;background:var(--ink);border-radius:2px}
.push-rail i::before{content:'';position:absolute;left:-3px;top:-2px;width:7px;height:7px;border-radius:50%;background:var(--ink)}
.activity-line[aria-pressed=false] .push-rail i{opacity:.54}
.order-question{justify-content:start;gap:4px 13px}
.order-question .flag{font-weight:610;color:var(--sherlock-link,var(--primary))}
.order-counter{font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.order-counter ::slotted(a){white-space:normal;overflow-wrap:anywhere;font-size:13px}
.order-grid{display:grid;gap:4px 0;align-items:stretch;grid-template-columns:minmax(0,1fr) minmax(46px,19%) minmax(0,1fr)}
.order-header{display:flex;min-width:0;align-items:center;gap:4px;font-weight:610;font-size:13px}
.order-header select{max-width:100%;min-width:0;flex:1;font-size:12px}
.order-header.right{grid-column:3;justify-content:end}
.order-lines{grid-column:2;grid-row:2;display:grid;pointer-events:none;position:relative}
.order-lines svg{width:100%;height:100%;position:absolute;inset:0;overflow:visible}
.order-group{grid-column:1;grid-row:2;display:grid;grid-auto-rows:1fr}
.order-group.right{grid-column:3}
.order-entry{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:0 6px;
 padding:6px 7px;min-height:44px;border-radius:0;max-width:none;border-bottom:1px solid var(--rule);text-align:left}
.order-entry strong{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px;font-weight:540}
.order-entry b{font-weight:580;font-size:13px;text-align:right}
.order-entry .number{color:var(--muted);font-size:11px;display:inline-block;min-width:1.45em}
.order-entry[aria-pressed=true]{color:var(--sherlock-link,var(--primary));background:var(--wash)}
.order-entry[data-other=true]{background:var(--soft)}
.order-entry[aria-pressed=true] strong{font-weight:650}
.counterpart{justify-content:start}
.counterpart .link{text-align:start;overflow-wrap:anywhere;min-height:28px}
@container ordering (max-width:535px){
 .order-entry{grid-template-columns:100%;padding:4px 5px}
 .order-entry b{text-align:left;padding-left:16px;font-size:12px;font-weight:550}
 .order-grid .right .order-entry{text-align:right}
 .order-grid .right .number{margin-right:5px;min-width:0}
 .order-grid .right b{text-align:right;padding-left:0}
 .activity-line{gap:0 8px;padding:5px 3px}
 .push-elapsed time{font-size:11px}
 .activity-line .push-name,.chosen-observation b{font-size:13px}
 .activity-line>b{font-size:12px}
}
@container ordering (max-width:295px){
 .activity-rows{grid-template-columns:1fr auto}
 .activity-line .push-name{grid-row:1/3}
 .push-elapsed,.activity-line>b{grid-column:2;text-align:right}
 .activity-line>b{padding-top:4px}
 .order-entry .number{min-width:1.2em}
 .order-entry strong{font-size:12px}
}
`
// Values are paired by row identity, including after a refresh or a
// metric change. Compare only complete rows. Equal values share a rank.
export function rankAgreement(left,right){
 const indices=left.flatMap((n,i)=>Number.isFinite(n)&&Number.isFinite(right[i])?[i]:[])
 const order=values=>{
  const rows=indices.slice().sort((i,j)=>values[j]-values[i])
  return rows.map(i=>({i,rank:rows.findIndex(j=>values[j]===values[i])+1}))
 }
 const a=order(left),b=order(right)
 const opposite=[]
 let equal=0,same=0
 for(const [k,{i}] of a.entries()){
  for(const {i:j} of a.slice(k+1)){
   if(left[i]===left[j]||right[i]===right[j])equal++
   else if(right[i]>right[j])same++
   else opposite.push([i,j])
  }
 }
 return {a,b,same,equal,opposite}
}

export function drawOrdering(p,part,ctx,agreement,options){
 const {d,s,measures,axis,setAxis,person,choose,el,vec,btn,named,pick,pigment,withUnit,data,sourceLink}=ctx
 const {recent,sort,other,compare}=options
 const project=d.record?.push
 const name=i=>s.people[i].name
 const label=(m,i)=>withUnit(m.series[i].values[0],m.unit)
 const pickRow=i=>choose(i)
 const current=container=>{
  const footer=el(container,'div','chosen-observation')
  footer.setAttribute('role','status')
  el(footer,'b','',name(person))
  return footer
 }
 if(part==='age'){
  const {col,end,times}=project
  const observed=times.flatMap((t,i)=>Number.isFinite(t)?[i]:[])
  const byTime=observed.sort((a,b)=>recent?times[b]-times[a]:times[a]-times[b])
  const unknown=times.flatMap((t,i)=>Number.isFinite(t)?[]:[i])
  const minutes=i=>Math.floor(end/60000)-Math.floor(times[i]/60000)
  const longest=Math.max(...byTime.map(minutes))
  const duration=i=>{
   const n=minutes(i)
   if(!n)return '同一分钟'
   const days=Math.floor(n/1440),h=Math.floor(n/60)%24
   return days?days+' 天'+(h?' '+h+' 时':''):h?h+' 时'+(n%60?' '+n%60+' 分':''):n+' 分钟'
  }
  const host=el(p,'div','activity')
  const header=el(host,'div','observation-heading')
  el(header,'strong','','距上次推送')
  const controls=el(header,'div')
  for(const r of [false,true]){
   const k=btn(controls,'mode',r?'最新在前':'最久在前',()=>sort(r),'age-'+(r?'recent':'old'))
   k.setAttribute('aria-pressed',String(recent===r))
  }
  const table=el(host,'div','activity-rows')
  for(const i of [...byTime,...unknown]){
   const known=Number.isFinite(times[i])
   const row=btn(table,'activity-line','',()=>pickRow(i),'push-'+i)
   row.setAttribute('aria-pressed',String(i===person))
   const parts=name(i).split('/')
   const repo=el(row,'span','push-name')
   el(repo,'span','hint',parts[0])
   el(repo,'span','',parts.slice(1).join('/'))
   const stamp=el(row,'span','push-elapsed')
   if(known){
    const raw=data.rows[i][col],short=raw.slice(0,4)===new Date(end).toISOString().slice(0,4)?raw.slice(5,16):raw.slice(0,10)
    const date=el(stamp,'time','',short)
    date.dateTime=raw.replace(' ','T')
    date.title=raw
    const rail=el(stamp,'span','push-rail')
    el(rail,'i').style.width=(longest?100*minutes(i)/longest:0)+'%'
    el(row,'b','',duration(i))
    named(row,name(i)+'，最后推送 '+raw+'，距获取约 '+duration(i))
   }else el(row,'span','hint','未提供')
  }
  const footer=current(host)
  el(footer,'span','',Number.isFinite(times[person])?data.rows[person][col]:'无法核对推送时间')
  sourceLink(footer,person,'age')
  el(host,'div','hint','UTC · 线段越长，距获取时越久。按分钟计算。'+(unknown.length?'另有 '+unknown.length+' 项没有可核实的推送时刻。':''))
  return
 }
 const right=measures[axis],left=d
 const vals=m=>m.series.map(r=>r.values[0])
 const {a,b,same,equal,opposite}=agreement(vals(left),vals(right))
 const host=el(p,'div','ordering')
 const title=m=>m.name+(m.unit?' · '+m.unit:'')
 const info=el(host,'div','order-question')
 const count=a.length*(a.length-1)/2
 if(!count)el(info,'span','hint','这两个指标的完整记录不足两条。')
 else{
  el(info,'strong','',count+' 对中 '+same+' 对同序')
  if(opposite.length)el(info,'span','flag',opposite.length+' 对反序')
  if(equal)el(info,'span','hint',equal+' 对含同值')
 }
 const excluded=s.people.length-a.length
 if(excluded)el(info,'span','hint','缺测 '+excluded+' 项未计入')
 const first=opposite.findIndex(([i,j])=>i===person&&j===other)
 if(opposite.length){
  const k=(first+1)%opposite.length
  const button=btn(info,'link',first<0?'查看反例':opposite.length>1?'下一对反例':'收起反例',()=>{
   if(first>=0&&opposite.length===1)pickRow(person)
   else compare(...opposite[k])
  },'order-opposite')
  named(button,button.textContent+'，'+name(opposite[k][0])+' 与 '+name(opposite[k][1]))
 }
 const panel=el(host,'div','order-grid')
 const primary=el(panel,'div','order-header')
 pick(primary,measures.map(m=>title(m)+' ↓'),measures.indexOf(left),'左侧排序指标',options.setPrimary,'order-primary')
 const compareHead=el(panel,'div','order-header right')
 if(measures.length>2){
  const choices=measures.filter(m=>m!==left)
  pick(compareHead,choices.map(m=>title(m)+' ↓'),choices.indexOf(right),'另一项排序指标',k=>setAxis(measures.indexOf(choices[k])),'order-measure')
 }else el(compareHead,'span','',title(right)+' ↓')
 const lines=el(panel,'div','order-lines')
 const svg=vec(lines,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':true})
 const active=i=>i===person||first>=0&&i===other
 const short=i=>project?name(i).split('/').at(-1):name(i)
 const tag=i=>a.some(r=>r.i!==i&&short(i)===short(r.i))?name(i):short(i)
 for(const [u,v] of [a,b].entries()){
  const col=el(panel,'div','order-group'+(u?' right':''))
  const metric=u?right:left
  for(const {i,rank} of v){
   const key=btn(col,'order-entry','',()=>pickRow(i),'order-'+(u?'right':'left')+'-'+i)
   const text=el(key,'strong')
   el(text,'span','number',String(rank))
   text.append(document.createTextNode(tag(i)))
   el(key,'b','',label(metric,i))
   key.title=name(i)
   named(key,name(i)+'，'+metric.name+' 第 '+rank+'，'+label(metric,i))
   key.setAttribute('aria-pressed',String(i===person))
   if(first>=0&&other===i)key.dataset.other='true'
  }
 }
 const y=(list,i)=>100*(list.findIndex(row=>row.i===i)+.5)/list.length
 for(const {i} of a.slice().sort((r,t)=>Number(active(r.i))-Number(active(t.i)))){
  const start=y(a,i),end=y(b,i)
  vec(svg,'path',{d:'M0 '+start+' C38 '+start+' 62 '+end+' 100 '+end,
   'vector-effect':'non-scaling-stroke',fill:'none',stroke:active(i)?pigment(i===person?0:1):'var(--muted)',
   'stroke-width':active(i)?2.8:1.35,opacity:active(i)?1:.45})
 }
 const show=i=>{
  const line=el(host,'div','chosen-observation')
  el(line,'b','',name(i))
  for(const m of [left,right])el(line,'span','',m.name+' '+label(m,i))
  sourceLink(line,i,'order-'+i)
 }
 if(first>=0){
  const counter=el(host,'div','order-counter')
  counter.setAttribute('role','status')
  const link=i=>{
   if(!sourceLink(counter,i,'order-'+i,name(i)))el(counter,'b','',name(i))
  }
  link(person)
  counter.append(document.createTextNode(' 的 '+left.name+' 高于 '))
  link(other)
  counter.append(document.createTextNode('，'+right.name+' 却更低。'))
 }else{
  show(person)
  el(host,'div','hint','连线对应同一项。'+(equal?'同值并列，不计为同序或反序。':'每两项比较一次。'))
 }
}
