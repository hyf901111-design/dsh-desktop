export const orderingStyle=`
.age-slot,.order-slot{flex:2 1 min(320px,100%);container:ordering / inline-size}
.activity,.ordering{display:grid;gap:9px;line-height:1.4;font-variant-numeric:tabular-nums}
.observation-heading,.chosen-observation,.order-question,.counterpart{display:flex;gap:5px 10px;justify-content:space-between;align-items:baseline;flex-wrap:wrap;font-size:12px}
.observation-heading strong,.order-question strong{font-size:14px;font-weight:600}
.observation-heading{align-items:center;padding-block:1px 6px;border-bottom:1px solid var(--rule);row-gap:4px}
.observation-heading>div{display:flex;align-items:center;gap:3px;margin-inline-start:auto}
.observation-heading .mode{min-height:28px}
.observation-heading .mode[aria-pressed=true],.counterpart [aria-pressed=true]{background:var(--wash);color:var(--action)}
.chosen-observation{justify-content:start;align-items:center;overflow-wrap:anywhere;gap:3px 10px}
.chosen-observation b{font-weight:620;font-size:14px}
.chosen-observation slot{margin-left:auto}
.activity .chosen-observation slot{display:block}
.activity .chosen-observation+.hint{margin-top:-4px}
@container ordering (min-width:361px){
 .activity .chosen-observation>span{border-inline-start:1px solid var(--rule);padding-inline-start:10px}
}
.chosen-observation span{color:var(--muted)}
.chosen-observation[role=status]{min-height:23px}
@container ordering (max-width:360px){
 .activity .chosen-observation{display:grid;grid-template-columns:minmax(0,1fr) max-content;gap:0 8px}
 .activity .chosen-observation b{grid-area:1/1;min-width:0}
 .activity .chosen-observation slot{grid-area:1/2;display:block;min-width:0}
 .activity .chosen-observation span{grid-area:2/1/3/-1}
}
.activity-rows{display:grid;grid-template-columns:minmax(98px,1.1fr) minmax(65px,1fr) max-content}
.activity-rows.has-stars{grid-template-columns:minmax(108px,1fr) minmax(88px,1.2fr) max-content max-content}
.push-stars{font-size:12px;white-space:nowrap;text-align:right;color:var(--muted)}
@container ordering (max-width:465px){
 .activity-rows.has-stars{grid-template-columns:minmax(90px,1fr) minmax(76px,1fr) max-content}
 .has-stars .push-name,.has-stars .push-elapsed{grid-row:1/3}
 .has-stars .push-stars{grid-column:3}
}
@container ordering (max-width:305px){
 .activity-rows.has-stars{grid-template-columns:minmax(0,1fr) max-content}
 .has-stars .activity-line .push-name{grid-column:1;grid-row:1;display:block;font-size:12px;line-height:1.35}
 .has-stars .push-name .hint::after{content:"/"}
 .has-stars .push-elapsed{grid-column:2;grid-row:1;text-align:right}
 .has-stars .push-stars{grid-column:1;grid-row:2;text-align:left}
 .activity-rows.has-stars .activity-line>b{grid-column:2;grid-row:2;padding:0}
 .has-stars .activity-line .push-elapsed{display:contents}
 .has-stars .activity-line time{grid-area:1/2}
 .has-stars .activity-line .push-rail{grid-area:3/1/4/-1;margin:6px 4px 4px}
}
.activity-line{display:grid;grid-column:1/-1;grid-template-columns:subgrid;text-align:left;gap:0 11px;min-height:46px;
 align-items:center;border-bottom:1px solid var(--rule);padding:6px;border-radius:0;max-width:none}
.activity-line[aria-pressed=true]{background:var(--wash)}
.activity-line[aria-pressed=true] b{color:var(--action)}
.activity-line .push-name{display:grid;gap:1px;min-width:0;overflow-wrap:anywhere;font-size:14px;font-weight:570}
.push-name .hint{font-size:12px;font-weight:450}
.activity-line>b{font-size:13px;font-weight:610;text-align:right}
.push-elapsed{display:grid;align-content:center;gap:5px;min-width:0}
.push-elapsed time{font-size:12px;font-weight:500;white-space:nowrap}
.push-rail{display:block;position:relative;height:1px;background:var(--rule);margin:4px 4px 5px}
.push-rail i{display:block;position:absolute;top:-1px;right:0;height:3px;background:var(--ink);border-radius:2px}
.push-rail i::before{content:'';position:absolute;left:-3px;top:-2px;width:7px;height:7px;border-radius:50%;background:var(--ink)}
.activity-line[aria-pressed=false] .push-rail i{opacity:.54}
.push-columns{display:none}
@container ordering (min-width:500px){
 /* Keep the timestamp next to its origin. The elapsed track consumes
    the variable space and shares its scale and right edge across rows. */
 .activity-rows{grid-template-columns:minmax(121px,27%) max-content minmax(64px,1fr) max-content}
 .activity-rows.has-stars{grid-template-columns:minmax(112px,22%) max-content minmax(58px,1fr) max-content max-content}
 .activity-line,.push-columns{column-gap:12px;padding-inline:6px}
 .activity-line .push-elapsed{display:contents}
 .activity-line .push-missing{grid-column:2/5;color:var(--muted)}
 .push-columns .push-scale,.activity-line .push-rail{margin-inline:6px}
 .has-stars :is(.push-columns>span:last-child,.push-stars){
  border-inline-start:1px solid var(--rule);padding-inline-start:clamp(9px,1.7cqi,15px)
 }
 .activity-line .push-rail{margin-block:0}
 .activity-line[aria-pressed=true]{box-shadow:inset 2px 0 var(--ink)}
 .push-columns{display:grid;grid-column:1/-1;grid-template-columns:subgrid;align-items:baseline;padding-block:2px 7px;
  border-bottom:1px solid var(--rule);font-size:12px;color:var(--muted)}
 .push-columns>span:nth-child(n+4){text-align:right}
 .push-columns .push-scale{display:flex;justify-content:space-between;gap:4px;font-size:11px}
 .activity .chosen-observation>b{font-size:13px}
}
.order-question{justify-content:start;gap:4px 13px}
.catalogue{gap:6px}
.catalogue .order-question{min-height:28px;gap:4px 10px}
.analysis:has(.catalogue){gap:6px}
.catalogue .order-grid{gap:1px 0}
.catalogue .order-header.right{text-align:right}
.catalogue .order-header .measure{font-weight:620}
.catalogue .order-question .flag{font-size:15px}
.catalogue .order-question .link{margin-inline-start:auto}
.catalogue .order-header{min-width:0;flex-wrap:wrap;gap:0 5px;line-height:1.5}
.catalogue .order-header .provider{font-size:12px;color:var(--muted);font-weight:500}
.order-swap{grid-row:1;grid-column:2;justify-self:center;align-self:center;font-size:19px;padding:0;line-height:1;width:34px;min-height:28px;color:var(--muted)}
.order-node{position:relative;display:grid;grid-template-columns:1.2em minmax(0,1fr) auto;gap:0 6px;
 align-items:center;border-bottom:1px solid var(--rule);padding:7px;min-height:48px;font-size:13px}
.order-node .number{font-weight:560;color:var(--muted);font-size:12px}
.order-node slot{display:block;min-width:0}
.order-node ::slotted(a){display:block;position:relative;z-index:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
 font-size:13px;line-height:26px;font-weight:540;text-decoration:none;color:inherit}
.order-node ::slotted(a:hover){text-decoration:underline;text-underline-offset:3px}
.order-node ::slotted(a:focus-visible){outline:2px solid var(--primary);outline-offset:-2px}
.order-node button{grid-column:3;min-height:0;font-weight:600;font-size:14px;line-height:1.4;white-space:nowrap;padding:0;justify-self:end}
.order-node button::before{content:'';position:absolute;inset:0}
.order-node button:is([aria-pressed=true],:enabled:hover){background:transparent}
.order-node.current{color:var(--action);background:var(--wash)}
.order-node.current .number{color:inherit}
.order-node.related{background:var(--soft)}
.order-node.hover{box-shadow:inset 0 -2px var(--ink)}
.order-node:has(button:focus-visible){outline:2px solid var(--primary);outline-offset:-2px}
.order-node button:focus-visible{outline:none}
.order-lines .hover{opacity:1;stroke-width:3.2;stroke:var(--ink)}
.order-verdict{display:flex;align-items:baseline;gap:2px 12px;flex-wrap:wrap;font-size:13px;line-height:1.65;overflow-wrap:anywhere}
.order-verdict .contrast{max-width:100%;word-break:normal}
.order-verdict .contrast b{margin-left:5px;font-weight:620}
.order-verdict .order-subjects{display:inline;line-height:1.6}
.order-verdict .order-versus{padding:0 6px;color:var(--muted)}
.order-verdict .primary{color:var(--action)}
@container ordering (max-width:560px){
 .catalogue .order-grid{grid-template-columns:minmax(0,1fr) 15% minmax(0,1fr)}
 .catalogue .order-node{padding:3px 6px 6px;grid-template-columns:1em minmax(0,1fr);gap:0 3px}
 .order-node button{grid-column:2;justify-self:start;font-size:13px}
 .order-group.right .order-node{text-align:right}
 .order-group.right .order-node ::slotted(a){justify-content:end}
 .order-group.right .order-node button{justify-self:end}
 .order-verdict .order-subjects{width:100%}
}
@container ordering (max-width:370px){
 .catalogue .order-question{gap:2px 7px}
 .catalogue .order-question .flag{font-size:14px}
 .catalogue .order-header .measure{font-size:12px}
 .catalogue .order-node{padding-inline:3px}
 .catalogue .order-node button{grid-column:2;justify-self:start;font-size:12px}
 .catalogue .order-node .number{grid-row:1/3;align-self:center}
 .catalogue .order-group.right .order-node{grid-template-columns:minmax(0,1fr) 1em}
 .catalogue .order-group.right .number{grid-column:2;text-align:right}
 .catalogue .order-group.right .order-node button{grid-column:1;justify-self:end}
 .catalogue .order-node ::slotted(a){font-size:12px}
 .catalogue .order-node .number{text-align:left}
 .catalogue .order-header .provider{width:100%}
 .catalogue .order-header.right .provider{text-align:right}
 .order-verdict{gap:2px 8px}
}
.order-question .flag{font-weight:610;color:var(--action)}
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
.order-entry[aria-pressed=true]{color:var(--action);background:var(--wash)}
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
 .activity-line,.push-columns{column-gap:8px;padding-inline:3px}
 .activity-line{padding-block:5px}
 .push-elapsed time{font-size:11px}
 .activity-line .push-name,.chosen-observation b{font-size:13px}
 .activity-line>b{font-size:12px}
}
@container ordering (max-width:253px){
 .activity-rows{grid-template-columns:1fr auto}
 .activity-rows:not(.has-stars) .push-name{grid-row:1/3}
 .push-elapsed,.activity-line>b{grid-column:2;text-align:right}
 .activity-line>b{padding-top:4px}
 .order-entry .number{min-width:1.2em}
 .order-entry strong{font-size:12px}
}
/* Push history is a timestamp, counts describe the fetch. Align the
   requested totals across repositories without squeezing the time scale. */
.push-counts{display:grid;grid-template-columns:subgrid;grid-column:5/-1}
.push-counts>span{font-size:12px;font-weight:500;text-align:right;white-space:nowrap}
.push-counts small{display:none}
@container ordering (min-width:660px){
 .activity-rows.has-counts{grid-template-columns:minmax(120px,23%) max-content minmax(57px,1fr) max-content repeat(var(--metrics),max-content)}
 .has-counts :is(.activity-line,.push-columns){column-gap:clamp(10px,1.85cqi,18px)}
 .push-counts>span:first-child{border-inline-start:1px solid var(--rule);padding-inline-start:clamp(10px,1.85cqi,18px)}
}
@container ordering (max-width:659.99px){
 .has-counts .push-columns{display:none}
 .activity-rows.has-counts{grid-template-columns:minmax(100px,1fr) minmax(80px,1fr) max-content}
 .has-counts .activity-line{row-gap:5px;padding-block:7px}
 .has-counts .activity-line .push-elapsed{display:grid;grid-column:2;gap:3px}
 .has-counts .activity-line .push-missing{grid-column:2/4}
 .push-counts{grid-column:1/-1;grid-template-columns:repeat(var(--metrics),minmax(0,1fr));column-gap:0}
 .push-counts>span{display:flex;align-items:baseline;justify-content:space-between;gap:4px;padding-inline:clamp(7px,3cqi,16px)}
 .push-counts>span+span{border-inline-start:1px solid var(--rule)}
 .push-counts>span:first-child{padding-inline-start:0}
 .push-counts>span:last-child{padding-inline-end:0}
 .push-counts small{display:inline;font-size:11px;color:var(--muted);font-weight:450}
}
@container ordering (min-width:458px) and (max-width:659.99px){
 .activity-rows.has-counts{grid-template-columns:minmax(125px,26%) minmax(0,1fr) max-content}
 .has-counts .activity-line .push-name{grid-row:1/3}
 .has-counts .activity-line .push-elapsed{grid-template-columns:max-content minmax(0,1fr);align-items:center;gap:12px}
 .push-counts{grid-column:2/-1}
 .push-counts>span{padding-inline:clamp(6px,1.8cqi,12px)}
}
@container ordering (max-width:334px){
 .activity-rows.has-counts{grid-template-columns:minmax(0,1fr) max-content}
 .has-counts .activity-line .push-name{grid-area:1/1;display:block;line-height:1.35}
 .has-counts .push-name .hint::after{content:"/"}
 .has-counts .activity-line .push-elapsed{display:contents}
 .has-counts .activity-line time{grid-area:2/1;text-align:left}
 .has-counts .activity-line>b{grid-area:1/2;padding:0}
 .has-counts .activity-line .push-rail{grid-area:2/2;margin-inline:4px}
 .has-counts .activity-line .push-missing{display:block;grid-area:2/1/3/-1}
 .push-counts>span{display:grid;gap:0;justify-content:stretch;padding-inline:5px}
 .push-counts>span:first-child{text-align:left}
 .push-counts>span:nth-child(2):not(:last-child){text-align:center}
}
@container ordering (max-width:270px){
 .has-counts .activity-line .push-name{display:grid;gap:1px}
 .has-counts .push-name .hint::after{content:none}
}
@media(max-height:374px){
 @container ordering (min-width:250px) and (max-width:560px){
  .activity,.catalogue{gap:4px}
  .catalogue .order-header{line-height:1.3}
  .catalogue .order-header .provider{width:auto}
  .catalogue .order-header .qualifier{display:none}
  .catalogue .order-node{padding-block:2px;min-height:43px}
  .catalogue .order-node ::slotted(a){line-height:22px}
  .catalogue .order-verdict{line-height:1.4}
  .catalogue .order-question{min-height:26px}
  .activity-line{min-height:46px;padding-block:4px}
 }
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
 const registry=d.record?.registry
 const project=d.record?.push||registry
 const name=i=>s.people[i].name
 const label=(m,i)=>withUnit(m.series[i].values[0],m.unit)
 const pickRow=i=>choose(i)
 const moveFocus=(list,button,selector)=>{
  button.addEventListener('keydown',event=>{
   if(event.altKey||event.shiftKey||event.ctrlKey||event.metaKey)return
   const {key}=event
   if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return
   event.preventDefault()
   const all=[...list.querySelectorAll(selector)]
   const to=key==='Home'?0:key==='End'?all.length-1:all.indexOf(button)+(key==='ArrowDown'?1:-1)
   all[to]?.focus()
  })
 }
 const current=container=>{
  const footer=el(container,'div','chosen-observation')
  footer.setAttribute('role','status')
  const label=el(footer,'b','',name(person))
  const slash=label.textContent.indexOf('/')
  if(part==='age'&&slash>0)label.replaceChildren(name(person).slice(0,slash+1),document.createElement('wbr'),name(person).slice(slash+1))
  return footer
 }
 if(part==='age'){
  const {col,end,times}=project
  const observed=times.flatMap((t,i)=>Number.isFinite(t)?[i]:[])
  const byTime=observed.sort((a,b)=>recent?times[b]-times[a]:times[a]-times[b])
  const unknown=times.flatMap((t,i)=>Number.isFinite(t)?[]:[i])
  const minutes=i=>Math.floor(end/60000)-Math.floor(times[i]/60000)
  const {clockIndex:clock,setClock}=options
  const shift=clock===2?8*3600000:0
  const zone=shift?'北京时间':'UTC'
  const day=t=>Math.floor((t+shift)/86400000)
  const stampAt=t=>new Date(t+shift).toISOString().replace('T',' ')
  const distance=clock?i=>day(end)-day(times[i]):minutes
  const longest=Math.max(...byTime.map(distance))
  const duration=i=>{
   const n=minutes(i)
   if(!n)return '同一分钟'
   const days=Math.floor(n/1440),h=Math.floor(n/60)%24
   return days?days+' 天'+(h?' '+h+' 时':''):h?h+' 时'+(n%60?' '+n%60+' 分':''):n+' 分钟'
  }
  const host=el(p,'div','activity')
  const header=ctx.primaryTools||el(host,'div','observation-heading')
  header.hidden=false
  const controls=el(header,'div','push-sort')
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label','按距上次推送的时长排序')
  if(!ctx.primaryTools)header.prepend(el(header,'strong','','距上次推送'))
  const unit=pick(controls,['经过时长','UTC 天数','北京天数'],clock,'距上次推送的计算方式',setClock,'age-clock')
  unit.title=clock?'按'+zone+'的日期差计算，跨过午夜计一天':'从上次推送算到本次获取，按分钟比较'
  for(const r of [false,true]){
   const k=btn(controls,'mode',r?'最新在前':'最久在前',()=>sort(r),'age-'+(r?'recent':'old'))
   k.setAttribute('aria-pressed',String(recent===r))
  }
  const fields=(options.pushFields||[]).filter(j=>['Stars','Forks','开放项（含 PR）'].includes(data.columns[j]))
  const popularity=!fields.length&&options.showStars?data.columns.indexOf('Stars'):-1
  const table=el(host,'div','activity-rows'+(fields.length?' has-counts':popularity>0?' has-stars':''))
  if(fields.length)table.style.setProperty('--metrics',fields.length)
  const titleFor=j=>data.columns[j].split('（')[0]
  const counts=(parent,i)=>{
   if(!fields.length)return ''
   const group=el(parent,'span','push-counts')
   return fields.map(j=>{
    const heading=i===undefined
    const value=!heading&&Number.isFinite(data.rows[i][j])?data.rows[i][j].toLocaleString('en-US'):'—'
    const cell=el(group,'span','')
    cell.title=data.columns[j]
    if(!heading)el(cell,'small','',titleFor(j))
    cell.append(heading?titleFor(j):value)
    return '，'+data.columns[j]+' '+value
   }).join('')
  }
  const head=el(table,'div','push-columns')
  el(head,'span','','仓库')
  el(head,'span','','推送时间 · '+zone)
  const scale=el(head,'span','push-scale')
  el(scale,'span','','较早')
  el(scale,'span','','较近')
  el(head,'span','',clock?'相隔天数':'经过时长')
  if(popularity>0)el(head,'span','','星标数')
  counts(head)
  for(const i of [...byTime,...unknown]){
   const known=Number.isFinite(times[i])
   const row=btn(table,'activity-line','',()=>pickRow(i),'push-'+i)
   moveFocus(table,row,'.activity-line')
   row.setAttribute('aria-pressed',String(i===person))
   const parts=name(i).split('/')
   const repo=el(row,'span','push-name')
   repo.title=name(i)
   el(repo,'span','hint',parts[0])
   el(repo,'span','',parts.slice(1).join('/'))
   const count=popularity>0?data.rows[i][popularity]:undefined
   const stars=Number.isFinite(count)?count.toLocaleString('en-US')+(count===1?' Star':' Stars'):''
   let description
   if(known){
    const stamp=el(row,'span','push-elapsed')
    const raw=data.rows[i][col],local=stampAt(times[i])
    const short=local.slice(0,4)===stampAt(end).slice(0,4)?local.slice(5,16):local.slice(0,10)
    const date=el(stamp,'time','',short)
    date.dateTime=raw.replace(' ','T')
    date.title=shift?local.slice(0,19)+' '+zone+' · '+raw:raw
    const rail=el(stamp,'span','push-rail')
    el(rail,'i').style.width=(longest?100*distance(i)/longest:0)+'%'
    const label=clock?distance(i)+' 天':duration(i)
    el(row,'b','',label).title=clock?'实际经过约 '+duration(i):'距本次获取的时长'
    description=name(i)+'，最后推送 '+date.title+'，'+(clock?'按'+zone+'日期相隔 '+label:'距获取约 '+label)
   }else{
    el(row,'span','push-elapsed hint push-missing','未提供推送时间')
    description=name(i)+'，未提供推送时间'
   }
   if(popularity>0)el(row,'span','push-stars',stars)
   named(row,description+(stars?'，'+stars:'')+counts(row,i))
  }
  const footer=current(host)
  el(footer,'span','',Number.isFinite(times[person])?(shift?stampAt(times[person]).slice(0,19)+' '+zone:data.rows[person][col]):'无法核对推送时间')
  sourceLink(footer,person,'age')
  const note=clock?'按'+zone+'日期算到 '+stampAt(end).slice(0,10)+'，同日为 0 天。':'UTC · 线越长，离上次推送越久。'
  const scope=fields.some(j=>titleFor(j)==='开放项')?' 开放项含 PR。':''
  el(host,'div','hint',note+scope+(unknown.length?'另有 '+unknown.length+' 项没有可核实的推送时刻。':''))
  return
 }
 const right=measures[axis],left=d
 const vals=m=>m.series.map(r=>r.values[0])
 const {a,b,same,equal,opposite}=agreement(vals(left),vals(right))
 const host=el(p,'div',registry?'ordering catalogue':'ordering')
 const title=m=>m.name+(m.unit?' · '+m.unit:'')
 const info=el(host,'div','order-question')
 const count=a.length*(a.length-1)/2
 if(!count)el(info,'span','hint','这两个指标的完整记录不足两条。')
 else{
  if(registry){
   el(info,'strong',opposite.length?'flag':'',opposite.length?opposite.length+' 对名次反转':equal?'没有名次反转':'排名一致')
   if(same)el(info,'span','hint',same+' 对同序')
  }else{
   el(info,'strong','',count+' 对中 '+same+' 对同序')
   if(opposite.length)el(info,'span','flag',opposite.length+' 对反序')
  }
  if(equal)el(info,'span','hint',equal+' 对含同值')
 }
 const excluded=s.people.length-a.length
 if(excluded)el(info,'span','hint','缺测 '+excluded+' 项未计入')
 const first=opposite.findIndex(([i,j])=>i===person&&j===other)
 if(opposite.length){
  const k=(first+1)%opposite.length
  const action=registry?(first<0?'看反转':opposite.length>1?'下一对':'单项查看'):
   first<0?'查看反例':opposite.length>1?'下一对反例':'收起反例'
  const button=btn(info,'link',action,()=>{
   if(first>=0&&opposite.length===1)pickRow(person)
   else compare(...opposite[k])
  },'order-opposite')
  named(button,button.textContent+'，'+name(opposite[k][0])+' 与 '+name(opposite[k][1]))
 }
 const panel=el(host,'div','order-grid')
 const primary=el(panel,'div','order-header')
 const compareHead=el(panel,'div','order-header right')
 if(registry){
  const head=(section,m)=>{
   el(section,'span','provider',m===measures[0]?'GitHub':'npm')
   const measure=el(section,'span','measure',m===measures[0]?'Stars':registry.days+' 天下载')
   if(m!==measures[0])el(measure,'span','qualifier','次数')
   measure.append(' ↓')
  }
  head(primary,left)
  head(compareHead,right)
  const swap=btn(panel,'order-swap','⇄',()=>options.setPrimary(axis),'order-swap')
  named(swap,'交换左右排名')
  swap.title='交换左右排名'
 }else{
  pick(primary,measures.map(m=>title(m)+' ↓'),measures.indexOf(left),'左侧排序指标',options.setPrimary,'order-primary')
  if(measures.length>2){
   const choices=measures.filter(m=>m!==left)
   pick(compareHead,choices.map(m=>title(m)+' ↓'),choices.indexOf(right),'另一项排序指标',k=>setAxis(measures.indexOf(choices[k])),'order-measure')
  }else el(compareHead,'span','',title(right)+' ↓')
 }
 const lines=el(panel,'div','order-lines')
 const svg=vec(lines,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':true})
 const active=i=>i===person||first>=0&&i===other
 const short=i=>project?name(i).split('/').at(-1):name(i)
 const tag=i=>a.some(r=>r.i!==i&&short(i)===short(r.i))?name(i):short(i)
 const items=new Map(a.map(r=>[r.i,[]]))
 for(const [u,v] of [a,b].entries()){
  const col=el(panel,'div','order-group'+(u?' right':''))
  const metric=u?right:left
  for(const {i,rank} of v){
   const id='order-'+(u?'right':'left')+'-'+i
   if(registry){
    const pkg=metric===measures[1]
    const full=pkg?data.rows[i][registry.column]:name(i)
    const row=el(col,'div','order-node'+(i===person?' current':active(i)?' related':''))
    row.title=full
    el(row,'span','number',String(rank))
    if(!sourceLink(row,i,id,full,pkg,pkg?full:tag(i)))el(row,'span','',full)
    const value=btn(row,'order-pick',withUnit(metric.series[i].values[0],''),()=>pickRow(i),id)
    named(value,'选中 '+full+'，'+metric.name+' 第 '+rank+'，'+label(metric,i))
    value.title='选中 '+full
    value.setAttribute('aria-pressed',String(i===person))
    moveFocus(col,value,'.order-pick')
    const toggle=on=>items.get(i).forEach(e=>e.classList.toggle('hover',on))
    row.addEventListener('pointerenter',()=>toggle(true))
    row.addEventListener('pointerleave',()=>toggle(false))
    row.addEventListener('focusin',()=>toggle(true))
    row.addEventListener('focusout',()=>toggle(false))
    items.get(i).push(row)
    continue
   }
   const key=btn(col,'order-entry','',()=>pickRow(i),id)
   moveFocus(col,key,'.order-entry')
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
  const path=vec(svg,'path',{d:'M0 '+start+' C38 '+start+' 62 '+end+' 100 '+end,
   'vector-effect':'non-scaling-stroke',fill:'none',stroke:active(i)?pigment(i===person?0:1):'var(--muted)',
   'stroke-width':active(i)?2.8:1.35,opacity:active(i)?1:.45})
  if(registry)items.get(i).push(path)
 }
 if(registry){
  const verdict=el(host,'div','order-verdict')
  verdict.setAttribute('role','status')
  const desc=el(verdict,'span','order-subjects')
  if(first>=0){
   el(desc,'b','primary',tag(person))
   el(desc,'span','order-versus','比')
   el(desc,'b','',tag(other))
   for(const m of [left,right]){
    const diff=m.series[person].values[0]-m.series[other].values[0]
    const text=el(verdict,'span','contrast',m.name)
    el(text,'b','',(diff>0?'多 ':'少 ')+withUnit(Math.abs(diff),m.unit))
   }
  }else{
   el(desc,'b','primary',name(person))
   el(desc,'span','order-versus','↔')
   el(desc,'b','',data.rows[person][registry.column])
   for(const [j,list] of [a,b].entries()){
    const rank=list.find(r=>r.i===person)?.rank
    if(rank)el(verdict,'span','contrast',[left,right][j].name+' 第 '+rank)
   }
  }
  el(host,'div','hint','点数字选中两端，点名称打开原站。'+(equal?'并列项不计同序或反序。':''))
  return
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
