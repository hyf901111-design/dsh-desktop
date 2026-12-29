// A missing year blocks the difference but not a comparison of the
// other year. The detail cursor is independent of both endpoints.
export function drawAnnualChange(parent,ui,sorting,change){
 const {field,ascending,order,sort,magnitude}=sorting
 const decline=field==='change'&&ascending
 const {d,s,el,btn,named,vec,choose,navigate,person,current,pick,fmt,withUnit,plotTone}=ui
 const finite=Number.isFinite,{ticks,unit}=d,last=ticks.length-1
 const series=s.people.map(r=>{
  const a=r.values[0],b=r.values[last]
  const delta=finite(a)&&finite(b)&&finite(b-a)?b-a:null
  return {...r,a,b,delta}
 })
 const rows=order.map(r=>series[r.i])
 const known=rows.filter(r=>finite(r.delta))
 const rest=rows.filter(r=>!finite(r.delta)),all=!rest.length
 // Without a comparable pair, show observation coverage instead of a
 // column of empty deltas. Keep BOTH requested endpoints in place.
 const coverage=!known.length
 const firstOnly=coverage&&series.every(r=>!finite(r.a))&&series.some(r=>finite(r.b))
 const reference=firstOnly?'最早观测':'最近观测'
 const observations=coverage?rows.map(r=>r.values.flatMap((v,j)=>finite(v)?[j]:[])):[]
 const refs=observations.map(indices=>indices.at(firstOnly?0:-1))
 const shared=refs[0]!=null&&refs.every(j=>j===refs[0])
 const winner=order[0]?.[field],best=order.filter(r=>r[field]===winner)
 const leader=best.length>1?best.length+' 项并列':order[0]?.name
 const unitText=s.differenceUnit
 // A single magnitude for every row and its difference. Keep the detail,
 // accessible name, full matrix and the calculations in the source units.
 const large=unit===unitText&&['人次','人','TEU','美元','公里'].includes(unit)&&
  d.series.some(r=>r.values.some(v=>finite(v)&&Math.abs(v)>=1e6))
 const factor=large?1e4:1,common=unit===unitText&&unit
 const num=(v,sign=false)=>{
  if(!finite(v))return '—'
  const n=v/factor
  if((unit==='%'||unit==='‰'||unit==='万人'||large)&&(!n||Math.abs(n)>=.01))
   return (sign&&n>0?'+':'')+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
  return fmt(n,sign)
 }
 const level=v=>large&&finite(v)?num(v)+' 万'+unit:withUnit(v,unit)
 const difference=v=>large&&finite(v)?num(v,true)+' 万'+unit:withUnit(v,unitText==='百分点'?'个百分点':unitText==='千分点'?'个千分点':unitText,true)
 // The detail stays in source units. Population alone uses a scaled
 // series, so recover its exact counts from the selected source rows.
 const counts=r=>{
  if(!finite(r.delta))return
  if(magnitude&&unit)return !r.delta?'首末持平':(r.delta>0?'净增 ':'净减 ')+Math.abs(r.delta).toLocaleString('zh-CN',{maximumSignificantDigits:12})+' '+unit
  if(unit!=='万人')return
  const col=ui.data.detailColumns?.indexOf(r.name+'（人）')
  if(!(col>0)||!Array.isArray(ui.data.detailRows))return
  const read=j=>ui.data.detailRows.find(row=>row[0]===ticks[j])?.[col]
  const a=read(0),b=read(last)
  if(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a/1e4===r.a&&b/1e4===r.b)
   return a===b?'人数持平':(b>a?'净增 ':'净减 ')+Math.abs(b-a).toLocaleString('zh-CN')+' 人'
 }
 const panel=el(parent,'section','annual-change')
 const headline=el(panel,'div','end-result')
 const status=el(headline,'strong')
 status.setAttribute('role','status')
 if(!all){
  const incomplete=[0,last].filter(j=>rest.some(r=>!finite(r.values[j]))).map(j=>ticks[j]).join('、')
  const missing=coverage?'无法计算变化':known.length>1?'仅 '+known.length+' 项可计算变化':'可比项不足，暂不排名'
  status.textContent=incomplete+' 年缺测，'+(field!=='change'&&field!=='magnitude'&&finite(winner)?
   '按 '+ticks[field==='base'?0:last]+' 年有值项'+(ascending?'升序':'降序'):missing)
  // Offer the widest fully comparable pair within the reader's range.
  // Never clip it silently, substitute another end year or fill a missing cell.
  const common=ticks.flatMap((t,j)=>series.every(r=>finite(r.values[j]))?[j]:[])
  if(common.length>1){
   const before=common[0],after=common.at(-1)
   const alternative=btn(headline,'link','改用 '+ticks[before]+'–'+ticks[after],()=>change(before,after),'end-common')
   named(alternative,'改用全部对象都有数值的年份 '+ticks[before]+' 至 '+ticks[after])
  }
 }else if(field==='magnitude'){
  status.textContent=leader+(ascending?'变动最小':'变动最大')
  // Ties may contain equal movements in opposite directions.
  const direction=!winner||best.length>1?'':rows[0].delta<0?'净减 ':'净增 '
  el(headline,'b','end-total',direction+level(winner))
 }else if(field!=='change'){
  status.textContent=ticks[field==='base'?0:last]+' 年 · '+leader+(ascending?'最低':'最高')
  el(headline,'b','end-total',level(winner))
 }else if(!finite(winner)||(decline?winner>=0:winner<=0)){
  status.textContent=known.every(r=>!r.delta)?'首末数值均持平':decline?'没有下降的项目':'没有上升的项目'
 }else{
  status.textContent=leader+(decline?'下降最多':'上升最多')
  el(headline,'b','end-total',difference(winner))
 }
 const grid=el(panel,'div',coverage?'end-grid unranked':'end-grid')
 const labels=el(grid,'div','end-fields')
 const column=(title,suffix,key)=>{
  const enabled=key&&order.filter(r=>finite(r[key])).length>1
  const active=key===field
  const cell=enabled?btn(labels,'end-sort','',()=>sort(key),'end-sort-'+key):el(labels,'span')
  const label=el(cell,'span','end-label',title)
  if(enabled){
   if(key==='magnitude')cell.title='按净变化的绝对值排序，保留增减方向'
   cell.setAttribute('aria-pressed',String(active))
   const direction=active?(ascending?'升序':'降序'):''
   label.dataset.arrow=active?(ascending?'↑':'↓'):'↕'
   named(cell,'按'+title+(key==='magnitude'?'的绝对值':key==='change'?'':'年数值')+'排序，'+(active?'当前'+direction+'，':'')+'切换为'+(active&&!ascending?'升序':'降序'))
  }
  if(!common&&suffix)el(cell,'small','end-unit',suffix)
 }
 el(labels,'span','',common?(large?'万':'')+unit:/世界银行/u.test(ui.data.sources?.[0]?.label)?'经济体':'对象')
 column(ticks[0],unit,'base')
 column(ticks[last],unit,'level')
 const axis=el(labels,'span','end-axis')
 axis.setAttribute('aria-hidden','true')
 // Put zero at the edge for one-sided changes. Mixed signs share
 // one symmetric scale so the bars can still be compared directly.
 const up=known.some(r=>r.delta>0),down=known.some(r=>r.delta<0)
 const zero=up===down?50:up?0:100
 if(coverage)axis.textContent='年度覆盖'
 else{
  grid.style.setProperty('--change-zero',zero+'%')
  const signs=zero===50?['−','0','+']:up?['0','','+']:['−','','0']
  for(const sign of signs)el(axis,'span','',sign)
 }
 if(coverage)column(shared?'参考 '+ticks[refs[0]]:reference,unit)
 else if(magnitude)column('净变化',unitText,'magnitude')
 else column('变化',unitText,'change')
 const bound=Math.max(0,...known.map(r=>Math.abs(r.delta)))
 if(common)grid.setAttribute('aria-label','单位 '+(large?'万':'')+unit)
 for(const [pos,r] of rows.entries()){
  const hit=btn(grid,'end-row','',()=>choose(r.i,current),'end-row-'+r.i)
  const valid=observations[pos],observed=refs[pos]
  const extra=coverage?'有值 '+valid.length+' 年，共 '+ticks.length+' 年'+
   (observed==null?'':'，'+reference+' '+ticks[observed]+' 年 '+withUnit(r.values[observed],unit)):
   counts(r)??('变化 '+(large?withUnit(r.delta,unit,true):difference(r.delta)))
  const label=r.name+'，'+ticks[0]+' 年 '+withUnit(r.a,unit)+'，'+ticks[last]+' 年 '+withUnit(r.b,unit)+'，'+extra
  named(hit,label)
  hit.setAttribute('aria-pressed',String(person===r.i))
  hit.style.setProperty('--tone',plotTone(r.i))
  hit.addEventListener('keydown',event=>{
   if(event.key==='ArrowUp'||event.key==='ArrowDown'){
    event.preventDefault()
    const next=rows[pos+(event.key==='ArrowUp'?-1:1)]
    if(next){
     const root=hit.getRootNode()
     choose(next.i,current)
     root.querySelector('[data-key="end-row-'+next.i+'"]')?.focus({preventScroll:true})
    }
   }else navigate(event)
  })
  el(hit,'span','end-name',r.name)
  for(const value of [r.a,r.b])el(hit,'span',finite(value)?'end-num':'end-absent',finite(value)?num(value):'缺测')
  const mark=el(hit,'span','end-bar')
  mark.setAttribute('aria-hidden','true')
  if(coverage){
   const rail=el(mark,'span','end-samples')
   // A gap denotes a missing measurement, including gaps inside the
   // selected period. Avoid painting hundreds of sub-pixel ticks.
   if(ticks.length<=48){
    for(const v of r.values)el(rail,'i',finite(v)?'reported':'')
   }else rail.hidden=true
   el(mark,'span','',valid.length+' / '+ticks.length)
   const ref=el(hit,'span','end-reference')
   if(observed==null)el(ref,'span','end-absent','全段缺测')
   else{
    if(!shared)el(ref,'span','end-absent',ticks[observed])
    el(ref,'b','end-num',num(r.values[observed]))
   }
   continue
  }
  if(finite(r.delta)){
   const width=bound?Math.abs(r.delta)/bound*(zero===50?50:100):0
   const bar=el(mark,'i')
   bar.style.width=width+'%'
   bar.style.left=(r.delta<0?zero-width:zero)+'%'
  }
  el(hit,'b','end-num',num(r.delta,true))
 }
 // Tabular digits must stay intact even with a wider local typeface.
 // Give names a line of their own only when a measured number needs it.
 const fit=()=>{
  if(!grid.clientWidth)return
  grid.classList.remove('stacked')
  grid.classList.toggle('stacked',Array.from(grid.querySelectorAll('.end-num,.end-sort,.end-fields>span:first-child')).some(n=>n.scrollWidth>n.clientWidth))
 }
 fit()
 ui.onResize(grid,fit)
 const row=series[person]
 const detail=el(panel,'div','end-detail')
 const title=el(detail,'div','end-title')
 el(title,'strong','',row.name)
 const caption=el(title,'span','',level(row.values[current]))
 const nearby=finite(row.values[current])?-1:row.values.reduce((best,v,j)=>
  finite(v)&&(best<0||Math.abs(j-current)<Math.abs(best-current))?j:best,-1)
 if(nearby>=0){
  const jump=btn(title,'link','查看 '+ticks[nearby],()=>{
   const root=title.getRootNode()
   choose(undefined,nearby)
   root.querySelector('[data-key="end-at"]')?.focus({preventScroll:true})
  },'end-nearby')
  named(jump,'查看'+row.name+' '+ticks[nearby]+' 年观测值，保留首末年份')
 }
 const picker=pick(title,ticks,current,'核对 '+row.name+' 的年份',j=>choose(undefined,j),'end-at')
 const net=counts(row)
 if(net)el(detail,'div','end-net',ticks[0]+'–'+ticks[last]+' · '+net)
 const line=btn(detail,'end-strip','',e=>{if(e.detail)choose(undefined,index(e));else picker.focus()},'end-point')
 named(line,row.name+' 年度走势，左右键逐年查看，'+ticks[current]+' 年 '+caption.textContent)
 line.style.setProperty('--tone',plotTone(row.i))
 line.addEventListener('keydown',navigate)
 const plot=el(line,'span','end-plot')
 // Retain the whole requested time axis. A gap covers the same
 // nearest-year hit area as the pointer, never a zero observation.
 for(let j=0;j<=last;j++){
  if(finite(row.values[j]))continue
  const start=j
  while(j<last&&!finite(row.values[j+1]))j++
  const missing=el(plot,'span','end-gap')
  missing.setAttribute('aria-hidden','true')
  missing.style.left=100*Math.max(0,start-.5)/last+'%'
  missing.style.right=100*Math.max(0,last-j-.5)/last+'%'
  const badge=el(missing,'span','','缺测')
  badge.dataset.period=start===j?ticks[j]:ticks[start]+'–'+ticks[j]
 }
 const graph=vec(plot,'svg',{viewBox:'0 0 500 48',preserveAspectRatio:'none','aria-hidden':'true'})
 const x=j=>j/last*500,y=n=>row.high===row.low?24:42-(n-row.low)/(row.high-row.low)*36
 const marker=vec(graph,'line',{x1:x(current),x2:x(current),y1:0,y2:48,stroke:'var(--muted)','stroke-dasharray':'3 3','vector-effect':'non-scaling-stroke'})
 for(let j=0;j<=last;j++){
  const v=row.values[j]
  if(!finite(v))continue
  if(finite(row.values[j-1]))vec(graph,'line',{x1:x(j-1),y1:y(row.values[j-1]),x2:x(j),y2:y(v),stroke:'var(--tone)','stroke-width':1.7,'vector-effect':'non-scaling-stroke'})
  vec(graph,'circle',{cx:x(j),cy:y(v),r:2.2,fill:'var(--tone)'})
 }
 const spot=el(plot,'i','end-spot')
 const track=j=>{
  const value=row.values[j]
  caption.textContent=level(value)
  caption.title=withUnit(value,unit)
  picker.selectedIndex=j
  marker.setAttribute('x1',x(j));marker.setAttribute('x2',x(j))
  spot.hidden=!finite(value)
  if(!spot.hidden){spot.style.left=x(j)/5+'%';spot.style.top=y(value)/48*100+'%'}
 }
 track(current)
 const index=e=>{
  const rect=plot.getBoundingClientRect()
  return Math.max(0,Math.min(last,Math.round((e.clientX-rect.left)/Math.max(1,rect.width)*last)))
 }
 line.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')track(index(e))})
 line.addEventListener('pointerleave',()=>track(current))
 const years=el(detail,'div','end-years')
 el(years,'span','',ticks[0])
 const values=el(years,'span','hint')
 if(finite(row.low)){
  el(values,'span','end-limit','最低 '+level(row.low))
  el(values,'span','end-limit','最高 '+level(row.high))
 }else values.textContent='区间无数据'
 el(years,'span','',ticks[last])
}

export const annualChangeStyle=`
.end-years,.end-result,.end-title,.controls .end-tools{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.controls .end-tools{justify-content:flex-end;gap:3px;color:var(--muted);margin-inline-start:auto}
.end-tools select,.end-title select{field-sizing:content;min-width:60px;min-height:28px;padding:2px 3px;border:0;border-radius:4px;background:transparent;color:var(--sherlock-text)}
.end-tools select:hover,.end-title select:hover{background:var(--wash)}
.end-tools .link,.end-result .link,.end-title .link{color:var(--action);min-height:28px;font-weight:550;font-size:12px;padding:3px 5px}
.end-result,.end-years{justify-content:space-between}
.end-tools .link:disabled{color:var(--muted);opacity:.76;font-weight:450}
header:has(.end-tools) .switches .mode{padding-inline:5px}
header:has(.end-tools) .switches .link{margin-inline-start:6px}
@container reading (max-width:469px){
 header:has(.end-tools) .switches{gap:2px 4px}
 header:has(.end-tools) .switches .link{margin-inline-start:auto}
 header:has(.end-tools) .switches .mode{padding-inline:4px}
}
/* Keep original-graph and raw-table targets fixed when the selected
   range changes. Both short labels can grow to three characters. */
header[data-fit="brief"]:has(.end-tools) .mode[data-key^="original"][data-short]{min-width:46px}
@container reading (max-width:300px){
 header:has(.end-tools) .switches{column-gap:2px}
 header:has(.end-tools) .switches .mode{padding-inline:3px}
}
.annual-change{font-variant-numeric:tabular-nums;--cols:minmax(70px,1.15fr) repeat(2,minmax(75px,1fr)) minmax(62px,1.45fr) minmax(102px,1fr)}
.end-result{min-height:30px;gap:2px 10px;margin:0 2px 6px;font-size:13px;overflow-wrap:anywhere}
.end-result strong{font-weight:550}
.end-total{font-size:16px;font-weight:650;color:var(--sherlock-text)}
.end-fields,.end-row{width:100%;display:grid;grid-template-columns:var(--cols);align-items:center;gap:8px;text-align:right;padding:6px 8px;font-size:13px;overflow-wrap:anywhere}
.end-fields{font-weight:400;color:var(--muted);font-size:12px;border-bottom:1px solid var(--rule)}
.end-fields>span:first-child,.end-name{text-align:left}
.end-fields>span:first-child{white-space:nowrap}
.end-total{margin-inline-start:auto}
.end-fields:has(.end-sort){padding-block:2px}
.end-sort{min-height:28px;text-align:right;padding:0;color:inherit;font:inherit;border:0;background:none;border-radius:3px}
.end-label{white-space:nowrap}
.end-sort>.end-label::before{content:attr(data-arrow);font-size:11px;margin-right:2px}
.end-sort:hover,.end-sort:focus-visible{color:var(--sherlock-text);background:var(--wash)}
.end-sort[aria-pressed=true]{color:var(--action);font-weight:600;background:none}
.end-sort[aria-pressed=true]:hover{background:var(--wash)}
.end-unit{font:inherit;white-space:nowrap}
.end-unit::before{content:" · "}
@container reading (max-width:268px){
 .end-fields{align-items:end}
 .end-unit{display:block}
 .end-unit::before{content:none}
 .end-result .link{margin-left:auto}
}
.end-axis{display:grid;grid-template-columns:1fr auto 1fr;margin-inline:4px}
.end-axis span:first-child{text-align:left}
.end-row{border-radius:0;min-height:36px;border-bottom:1px solid color-mix(in srgb,var(--rule) 64%,transparent)}
.end-row[aria-pressed=true]{box-shadow:inset 2px 0 var(--tone)}
.end-row b,.end-name{font-weight:560}
.end-num{white-space:nowrap}
.end-reference,.unranked :is(.end-axis,.end-bar),.end-samples{display:flex;align-items:center;justify-content:flex-end}
.end-reference{gap:0 7px;flex-wrap:wrap}
.unranked .end-axis,.unranked .end-bar{margin:0;padding-inline-start:12px;border-inline-start:1px solid var(--rule)}
.unranked .end-bar{gap:8px;white-space:nowrap;color:var(--muted);font-size:12px;height:auto}
.unranked .end-bar::before{display:none}
/* Label the segmented axis from its first year. In compact layouts
   only the count remains, so keep the heading aligned to the number. */
@container reading (min-width:580px){
 .unranked:has(.end-samples:not([hidden])) .end-axis{justify-content:flex-start}
}
.end-samples{gap:1px;flex:1}
.end-samples[hidden]{display:none}
.unranked .end-samples i{position:static;flex:1;height:10px;box-shadow:inset 0 0 0 1px var(--rule);background:transparent}
.unranked .end-samples .reported{background:color-mix(in srgb,var(--tone) 72%,transparent);box-shadow:none}
@container reading (min-width:461px){
 .end-grid.unranked{--cols:minmax(68px,1fr) repeat(2,minmax(65px,.88fr)) minmax(80px,1.62fr) minmax(117px,1.22fr)}
}
@container reading (max-width:579px){.end-samples{display:none}}
.unranked.stacked :is(.end-fields span:last-child,.end-reference){border-inline-start:1px solid var(--rule)}
@container reading (max-width:460px){
 .end-grid.unranked :is(.end-axis,.end-bar){display:none}
 .unranked :is(.end-fields span:last-child,.end-reference){border-inline-start:1px solid var(--rule)}
 .end-grid.unranked .end-fields>span:last-child{padding-inline-start:2px}
 .end-grid.unranked :is(.end-row,.end-fields)>span:nth-child(3){padding-inline-end:4px}
}
@container reading (max-width:410px){
 .end-reference{flex-direction:column;align-items:flex-end;line-height:1.35}
}
.end-grid.stacked :is(.end-fields,.end-row){grid-template-columns:1fr 1fr 1.15fr;row-gap:2px}
.end-grid.stacked :is(.end-name,.end-fields>span:first-child){grid-column:1/-1}
.end-grid.stacked :is(.end-axis,.end-bar){display:none}
.end-absent{color:var(--muted);font-size:12px}
.end-bar{position:relative;height:16px;margin-inline:4px}
.end-bar::before,.end-bar i{position:absolute;display:block;top:4px;height:8px;background:var(--tone)}
.end-bar::before{content:"";left:var(--change-zero,50%);top:0;width:1px;height:100%;background:var(--muted)}
.end-grid{border-bottom:1px solid var(--rule)}
.end-row:last-child{border-bottom:0}
.end-detail{padding:9px 2px 0}
.end-title .link{margin-inline-start:auto}
.end-title .link+select{margin-inline-start:0}
.end-title{justify-content:flex-start;margin-bottom:4px}
.end-title strong{overflow-wrap:anywhere}
.end-net{font-size:12px;color:var(--muted);margin-bottom:6px}
.end-title select{margin-inline-start:auto;font-size:12px}
button.end-strip{display:block;width:100%;height:clamp(40px,12cqi,82px);padding:0;position:relative;cursor:crosshair;border-radius:0}
button.end-strip:enabled:hover{background:transparent}
.end-plot{display:block;position:relative;margin-inline:7px;height:100%}
.end-gap{position:absolute;inset-block:2px;pointer-events:none;container:missing-years / inline-size;display:grid;place-items:center;background:repeating-linear-gradient(135deg,transparent 0 4px,var(--rule) 4px 5px)}
.end-gap span{display:none;font-size:11px;font-weight:500;line-height:16px;color:var(--muted);white-space:nowrap;padding:1px 4px;background:var(--paper)}
@container missing-years (min-width:40px){.end-gap span{display:block}}
@container missing-years (min-width:115px){.end-gap span::before{content:attr(data-period) " "}}
.end-strip svg{position:relative;width:100%;height:100%;display:block;overflow:visible}
.end-spot{position:absolute;width:9px;height:9px;background:var(--tone);outline:2px solid var(--paper);border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}
.end-years{font-size:12px;color:var(--muted);margin-top:4px;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:start}
.end-years .hint{text-align:center;display:flex;gap:0 10px;flex-wrap:wrap;justify-content:center}
.end-years>span:last-child{grid-column:3}
.end-limit{display:inline-block;max-width:100%;overflow-wrap:anywhere}
@container reading (max-width:308px){
 .end-years .hint{grid-row:2;grid-column:1/-1}
}
@container reading (max-width:460px){
 .annual-change{--cols:minmax(53px,1fr) repeat(2,minmax(57px,1fr)) minmax(80px,1.3fr)}
 .end-fields,.end-row{gap:4px;padding-inline:5px;font-size:12px}
 .end-axis,.end-bar{display:none}
 .end-total{font-size:14px}
 .end-row{min-height:33px}
}
@container reading (max-width:303px){
 .annual-change{--cols:repeat(3,minmax(0,1fr)) minmax(0,1.22fr)}
 .end-fields,.end-row{padding-inline:3px}
 .end-title{gap:2px 5px}
}
`
