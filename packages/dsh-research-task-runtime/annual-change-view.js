// Rank signed differences only when both requested observations exist.
// The date inspected in the detail strip is independent of the two endpoints.
export function drawAnnualChange(parent,ui,decline,change){
 const {d,s,el,btn,named,vec,choose,navigate,person,current,pick,fmt,withUnit,pigment}=ui
 const finite=Number.isFinite,{ticks,unit}=d,last=ticks.length-1
 const series=s.people.map(r=>{
  const a=r.values[0],b=r.values[last]
  const delta=finite(a)&&finite(b)&&finite(b-a)?b-a:null
  return {...r,a,b,delta}
 })
 const known=series.filter(r=>finite(r.delta)).sort((a,b)=>(decline?1:-1)*(a.delta-b.delta))
 const rest=series.filter(r=>!finite(r.delta))
 const rows=[...known,...rest],all=!rest.length
 const winner=known[0]?.delta,best=known.filter(r=>r.delta===winner)
 const unitText=s.differenceUnit
 // A single magnitude for every row and its difference. Keep the detail,
 // accessible name, full matrix and the calculations in the source units.
 const large=unit===unitText&&['人次','人','TEU','美元','公里'].includes(unit)&&
  d.series.some(r=>r.values.some(v=>finite(v)&&Math.abs(v)>=1e6))
 const factor=large?1e4:1,common=unit===unitText&&unit
 const num=(v,sign=false)=>{
  if(!finite(v))return '—'
  const n=v/factor
  if((unit==='%'||unit==='‰'||large)&&(!n||Math.abs(n)>=.01))
   return (sign&&n>0?'+':'')+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
  return fmt(n,sign)
 }
 const level=v=>large&&finite(v)?num(v)+' 万'+unit:withUnit(v,unit)
 const difference=v=>large&&finite(v)?num(v,true)+' 万'+unit:withUnit(v,unitText==='百分点'?'个百分点':unitText==='千分点'?'个千分点':unitText,true)
 const panel=el(parent,'section','annual-change')
 const headline=el(panel,'div','end-result')
 const status=el(headline,'strong')
 status.setAttribute('role','status')
 if(!all){
  const incomplete=[0,last].filter(j=>rest.some(r=>!finite(r.values[j]))).map(j=>ticks[j]).join('、')
  status.textContent=incomplete+' 年缺测'+(known.length>1?'，仅比较有值的 '+known.length+' 项':'，暂不排名')
  // Offer the widest fully comparable pair within the reader's range.
  // Never clip it silently, substitute another end year or fill a missing cell.
  const common=ticks.flatMap((t,j)=>series.every(r=>finite(r.values[j]))?[j]:[])
  if(common.length>1){
   const before=common[0],after=common.at(-1)
   const alternative=btn(headline,'link','改用 '+ticks[before]+'–'+ticks[after],()=>change(before,after),'end-common')
   named(alternative,'改用全部对象都有数值的年份 '+ticks[before]+' 至 '+ticks[after])
  }
 }else if(!finite(winner)||(decline?winner>=0:winner<=0)){
  status.textContent=known.every(r=>!r.delta)?'首末数值均持平':decline?'没有下降的项目':'没有上升的项目'
 }else{
  const leader=best.length>1?best.length+' 项并列':known[0].name
  status.textContent=leader+(decline?'下降最多':'上升最多')
  el(headline,'b','end-total',difference(winner))
 }
 const grid=el(panel,'div','end-grid')
 if(!known.length)grid.classList.add('unranked')
 const labels=el(grid,'div','end-fields')
 const format=t=>t+(!common&&unit?' · '+unit:'')
 el(labels,'span','',common?(large?'万':'')+unit:/世界银行/u.test(ui.data.sources?.[0]?.label)?'经济体':'对象')
 el(labels,'span','',format(ticks[0]))
 el(labels,'span','',format(ticks[last]))
 const axis=el(labels,'span','end-axis')
 axis.setAttribute('aria-hidden','true')
 for(const sign of ['−','0','+'])el(axis,'span','',sign)
 el(labels,'span','','变化'+(!common&&unitText?' · '+unitText:''))
 const bound=Math.max(0,...known.map(r=>Math.abs(r.delta)))
 if(common)grid.setAttribute('aria-label','单位 '+(large?'万':'')+unit)
 for(const r of rows){
  const hit=btn(grid,'end-row','',()=>choose(r.i,current),'end-row-'+r.i)
  const label=r.name+'，'+ticks[0]+' 年 '+withUnit(r.a,unit)+'，'+ticks[last]+' 年 '+withUnit(r.b,unit)+'，变化 '+(large?withUnit(r.delta,unit,true):difference(r.delta))
  named(hit,label)
  hit.setAttribute('aria-pressed',String(person===r.i))
  hit.style.setProperty('--tone',pigment(r.i))
  hit.addEventListener('keydown',event=>{
   if(event.key==='ArrowUp'||event.key==='ArrowDown'){
    event.preventDefault()
    const index=rows.indexOf(r)+(event.key==='ArrowUp'?-1:1)
    const next=rows[index]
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
  if(finite(r.delta)){
   const width=bound?Math.abs(r.delta)/bound*50:0
   const bar=el(mark,'i')
   bar.style.width=width+'%'
   bar.style.left=(r.delta<0?50-width:50)+'%'
  }
  el(hit,'b','end-num',num(r.delta,true))
 }
 // Tabular digits must stay intact even with a wider local typeface.
 // Give names a line of their own only when a measured number needs it.
 const fit=()=>{
  if(!grid.clientWidth)return
  grid.classList.remove('stacked')
  grid.classList.toggle('stacked',Array.from(grid.querySelectorAll('.end-num')).some(n=>n.scrollWidth>n.clientWidth))
 }
 fit()
 ui.onResize(grid,fit)
 const row=series[person]
 const detail=el(panel,'div','end-detail')
 const title=el(detail,'div','end-title')
 el(title,'strong','',row.name)
 const caption=el(title,'span','',level(row.values[current]))
 const picker=pick(title,ticks,current,'核对 '+row.name+' 的年份',j=>choose(person,j),'end-at')
 const line=btn(detail,'end-strip','',e=>{if(e.detail)choose(person,index(e));else picker.focus()},'end-point')
 named(line,row.name+' 年度走势，左右键逐年查看，'+ticks[current]+' 年 '+caption.textContent)
 line.style.setProperty('--tone',pigment(row.i))
 line.addEventListener('keydown',navigate)
 const graph=vec(line,'svg',{viewBox:'0 0 500 48',preserveAspectRatio:'none','aria-hidden':'true'})
 const x=j=>6+j/last*488,y=n=>row.high===row.low?24:42-(n-row.low)/(row.high-row.low)*36
 const marker=vec(graph,'line',{x1:x(current),x2:x(current),y1:0,y2:48,stroke:'var(--muted)','stroke-dasharray':'3 3','vector-effect':'non-scaling-stroke'})
 for(let j=0;j<=last;j++){
  const v=row.values[j]
  if(!finite(v))continue
  if(finite(row.values[j-1]))vec(graph,'line',{x1:x(j-1),y1:y(row.values[j-1]),x2:x(j),y2:y(v),stroke:'var(--tone)','stroke-width':1.7,'vector-effect':'non-scaling-stroke'})
  vec(graph,'circle',{cx:x(j),cy:y(v),r:2.2,fill:'var(--tone)'})
 }
 const spot=el(line,'i','end-spot')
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
 const index=e=>Math.max(0,Math.min(last,Math.round(((e.clientX-line.getBoundingClientRect().left)/Math.max(1,line.clientWidth)*500-6)/488*last)))
 line.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')track(index(e))})
 line.addEventListener('pointerleave',()=>track(current))
 const years=el(detail,'div','end-years')
 el(years,'span','',ticks[0])
 el(years,'span','hint',finite(row.low)?'区间 '+level(row.low)+' – '+level(row.high):'区间无数据')
 el(years,'span','',ticks[last])
}

export const annualChangeStyle=`
.end-years,.end-result,.end-title,.controls .end-tools{display:flex;align-items:center;gap:4px 8px;flex-wrap:wrap}
.controls .end-tools{justify-content:flex-end;gap:3px;color:var(--muted);margin-inline-start:auto}
.end-tools select,.end-title select{field-sizing:content;min-width:60px;min-height:28px;padding:2px 3px;border:0;border-radius:4px;background:transparent;color:var(--sherlock-text)}
.end-tools select:hover,.end-title select:hover{background:var(--wash)}
.end-tools .link,.end-result .link{color:var(--action);min-height:28px;font-weight:550;font-size:12px;padding:3px 5px}
.end-result,.end-years{justify-content:space-between}
.end-tools .link:disabled{color:var(--muted);opacity:.76;font-weight:450}
header:has(.end-tools) .switches .mode{padding-inline:5px}
header:has(.end-tools) .switches .link{margin-inline-start:6px}
@container reading (max-width:469px){
 header:has(.end-tools) .switches{flex-basis:100%;gap:2px 4px}
 header:has(.end-tools) .switches .link{margin-inline-start:auto}
 header:has(.end-tools) .switches .mode{padding-inline:4px}
}
@container reading (max-width:320px){
 /* Reserve three glyphs for 全期图 and 全期表. The selected range
    must not move an adjacent tab underneath the pointer. */
 header:has(.end-tools) .switches .mode[data-key^="original"][data-short]{min-width:44px}
}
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
.end-axis{display:grid;grid-template-columns:1fr auto 1fr;margin-inline:4px}
.end-axis span:first-child{text-align:left}
.end-row{border-radius:0;min-height:36px;border-bottom:1px solid color-mix(in srgb,var(--rule) 64%,transparent)}
.end-row[aria-pressed=true]{box-shadow:inset 2px 0 var(--tone)}
.end-row b,.end-name{font-weight:560}
.end-num{white-space:nowrap}
@container reading (min-width:461px){
 .end-grid.unranked{--cols:minmax(70px,1.25fr) repeat(2,minmax(75px,1fr)) minmax(102px,1fr)}
 .end-grid.unranked :is(.end-axis,.end-bar){display:none}
}
.end-grid.stacked :is(.end-fields,.end-row){grid-template-columns:1fr 1fr 1.15fr;row-gap:2px}
.end-grid.stacked :is(.end-name,.end-fields>span:first-child){grid-column:1/-1}
.end-grid.stacked :is(.end-axis,.end-bar){display:none}
.end-absent{color:var(--muted);font-size:12px}
.end-bar{position:relative;height:16px;margin-inline:4px}
.end-bar::before,.end-bar i{position:absolute;display:block;top:4px;height:8px;background:var(--tone)}
.end-bar::before{content:"";left:50%;top:0;width:1px;height:100%;background:var(--muted)}
.end-detail{margin-top:12px;padding-inline:2px}
.end-title{justify-content:flex-start;margin-bottom:4px}
.end-title strong{overflow-wrap:anywhere}
.end-title select{margin-inline-start:auto;font-size:12px}
button.end-strip{display:block;width:100%;height:clamp(40px,12cqi,82px);padding:0;position:relative;cursor:crosshair;border-radius:0}
button.end-strip:enabled:hover{background:transparent}
.end-strip svg{width:100%;height:100%;display:block}
.end-spot{position:absolute;width:9px;height:9px;background:var(--tone);outline:2px solid var(--paper);border-radius:50%;transform:translate(-50%,-50%);pointer-events:none}
.end-years{font-size:12px;color:var(--muted);margin-top:4px}
@container reading (max-width:460px){
 .annual-change{--cols:minmax(53px,1fr) repeat(2,minmax(57px,1fr)) minmax(80px,1.3fr)}
 .end-fields,.end-row{gap:4px;padding-inline:5px;font-size:12px}
 .end-axis,.end-bar{display:none}
 .end-total{font-size:14px}
 .end-row{min-height:33px}
}
@container reading (max-width:303px){
 .annual-change{--cols:minmax(0,.85fr) repeat(2,minmax(0,1fr)) minmax(0,1.25fr)}
 .end-fields,.end-row{padding-inline:3px}
 .end-title{gap:2px 5px}
}
`
