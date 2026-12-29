// The top window, the aligned clock and the source table all address
// the same forecast instants. Only include this in rainfall previews.
export const rainWindowStyle=`
.rain-title{column-gap:8px;row-gap:5px}
.rain-title .mode{margin-left:auto}
.rain-title.no-runs{align-items:center}
.rain-title.no-runs>strong{font-size:15px;line-height:1.4}
.rain-title.no-runs .rain-check{flex-basis:188px;line-height:1.5}
@container reading (max-width:500px){
 .rain-title.no-runs .rain-check{order:3;flex-basis:100%}
}
.rain-check{font-size:12px;color:var(--muted);flex:1 1 138px}
.rain-title .rain-check b{font-weight:610;font-size:13px;color:var(--sherlock-text);letter-spacing:0}
.rain-title .rain-times{display:flex;align-items:baseline;gap:3px 10px;flex-wrap:wrap;padding:0 2px 2px 0}
.rain-times b{font-size:clamp(19px,3.1cqi,24px)}
.rain-times span{font-weight:540;line-height:1.6}
.rain-title .rain-windows{
 display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 8px;max-height:130px;
 flex:1 0 100%;padding:2px 0 3px;font-variant-numeric:tabular-nums
}
.rain-windows button{
 display:flex;align-items:baseline;justify-content:space-between;gap:2px 7px;flex-wrap:wrap;
 min-width:0;min-height:27px;padding:4px 7px;border-color:transparent;text-align:left
}
.rain-windows button:not([aria-current=true]):hover{background:var(--wash)}
.rain-windows .duration{color:var(--muted);margin-left:auto;white-space:nowrap}
@container query (max-width:535px){
 .rain-title .rain-windows{grid-template-columns:1fr;gap:2px}
}
@container query (min-width:866px){
 .rain-title .rain-windows:has(>button:nth-child(4):last-child){grid-template-columns:repeat(4,minmax(0,1fr))}
}
@container query (min-width:787px){
 .rain-title .rain-windows:has(>button:nth-child(5)),.rain-title .rain-windows:has(>button:nth-child(3):last-child){
  grid-template-columns:repeat(3,minmax(0,1fr))
 }
}
.rain-windows [aria-current=true] .duration{color:inherit}
.rain-ledger{display:grid;gap:8px;align-items:start;padding:7px 0}
.rain-ticker{display:grid;gap:5px}
.rain-ticker .hour-slots i{height:18px}
.rain-ticker i[data-hit=true]{background:color-mix(in srgb,var(--ink) 48%,var(--rule))}
.rain-ticker i[data-run]{background:var(--ink)}
.rain-ticker i[data-day]{border-left:2px solid var(--paper)}
.rain-ticker .hour-slots i[aria-current]{outline-color:var(--sherlock-text)}
.rain-chart+.rain-ticker{margin-top:2px}
.rain-ticker .hour-labels{position:relative;height:17px;font-variant-numeric:tabular-nums;line-height:17px;font-size:12px}
.rain-ticker .hour-labels span{position:absolute;top:0;white-space:nowrap}
.rain-ledger .hour-focus{line-height:1.45;align-items:center}
.rain-ledger .hour-focus b{font-weight:610}
.rain-value,.rain-place,.rain-audit summary,.rain-caption{
 display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;font-size:12px
}
.rain-audit summary,.rain-caption{justify-content:space-between}
.rain-caption,.rain-explain{color:var(--muted)}
.rain-symbol{display:inline-block;width:8px;height:8px;vertical-align:1px;border-radius:50%;margin-right:6px;background:var(--city,var(--ink))}
.rain-place{gap:2px 7px}
.rain-place strong{font-weight:620;font-size:14px}
.rain-place span,.rain-caption span{color:var(--muted)}
.rain-value{gap:2px 9px}
.rain-value b{font-weight:610;font-size:15px}
.rain-value .rain-extra{color:var(--muted)}
.rain-value .rain-main{color:var(--sherlock-text)}
.rain-places{display:grid;grid-template-columns:repeat(var(--cities),minmax(0,1fr));gap:5px 12px}
.rain-places>div{display:grid;gap:2px}
.rain-places>div+div{padding-left:14px;border-left:1px solid var(--rule)}
.rain-readings{border-top:1px solid var(--rule);padding-top:7px}
.rain-readings:has(+div){border-bottom:1px solid var(--rule);padding-bottom:7px}
.rain-readings>div{display:flex;gap:4px 8px;justify-content:space-between;align-items:center;flex-wrap:wrap}
.rain-readings .rain-value{justify-content:end;margin-left:auto}
.rain-readings .rain-extra:empty,.rain-place span:empty{display:none}
.rain-readings .rain-value:has(.rain-extra:not(:empty)){display:grid;text-align:end;gap:0}
.rain-live{display:grid;gap:8px}
.rain-live:has(+div){border-bottom:1px solid var(--rule);padding-bottom:7px}
@container query (min-width:570px){
 .rain-live{align-items:center;grid-template-columns:minmax(202px,1fr) minmax(0,2fr);gap:14px;border-top:1px solid var(--rule);padding-top:7px}
 .rain-live .hour-focus{display:grid;justify-content:start;gap:1px}
 .rain-live .rain-readings{border:0;padding:0}
 .rain-live .rain-readings>div:first-child{padding-left:14px;border-left:1px solid var(--rule)}
 .rain-live .rain-readings>div{align-content:center;min-height:38px}
 .rain-live .rain-place{display:grid;gap:1px}
 .rain-live .rain-place span{padding-left:14px}
 .rain-live .rain-main{font-size:17px}
}
@container query (max-width:365px){
 .rain-readings{grid-template-columns:minmax(0,1fr)}
 .rain-places.rain-readings>div+div{padding:5px 0 0;border:0;border-top:1px solid var(--rule)}
}
.rain-limits{border-block:1px solid var(--rule);padding-block:7px;gap:8px 14px}
.rain-limits>div{grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:4px 8px;align-items:baseline}
.rain-limits .rain-place{grid-column:1/-1;justify-content:space-between}
.rain-limits .rain-value,.rain-total{
 display:grid;gap:2px;align-content:start;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums
}
.rain-total b{font-weight:610;color:var(--sherlock-text);font-size:15px}
.rain-limits .rain-total{text-align:right}
.rain-limits:not(:has(+div)){border-bottom:0;padding-bottom:1px}
@container query (min-width:638px){
 .rain-limits>div{grid-template-columns:minmax(0,1.05fr) minmax(0,.9fr) minmax(0,1fr);align-items:center}
 .rain-limits .rain-place{grid-column:auto;display:grid;justify-content:start}
}
@container query (max-width:343px){
 .rain-places.rain-limits{grid-template-columns:minmax(0,1fr)}
 .rain-limits>div{grid-template-columns:minmax(0,1fr) minmax(0,.95fr) minmax(63px,1.12fr);align-items:center}
 .rain-places.rain-limits>div+div{padding:7px 0 0;border-left:0;border-top:1px solid var(--rule)}
 .rain-limits .rain-place{grid-column:auto;display:grid;justify-content:start}
 .rain-limits .rain-value,.rain-limits .rain-total{font-size:11px}
 .rain-limits :is(.rain-total,.rain-value) b{font-size:13px}
}
.rain-chart{position:relative;margin:6px 0}
.rain-chart svg{display:block;width:100%;height:clamp(62px,17vh,116px);overflow:visible;touch-action:pan-y}
.rain-chart .hour-point{background:var(--muted)}
.rain-chart .hour-point b{background:var(--city);border-color:var(--paper);box-shadow:0 0 0 1px var(--city)}
.rain-chart .hour-point b[data-bar]{border-radius:2px;height:6px;width:6px}
.rain-audit{border-top:1px solid var(--rule);padding-top:6px}
.rain-audit summary{align-items:center;color:var(--sherlock-text);line-height:22px}
.rain-audit summary span:first-child::before{content:'▸';margin-right:5px;display:inline-block;font-size:12px;color:var(--muted)}
.rain-audit[open] summary span:first-child::before{transform:rotate(90deg)}
.rain-audit .rain-table{overflow:auto;max-height:clamp(156px,47vh,300px);scrollbar-width:thin}
.rain-audit table{border-collapse:separate;border-spacing:0;table-layout:fixed;width:100%;color:var(--sherlock-text);font-size:12px}
.rain-audit th,.rain-audit td{background:var(--paper);text-align:end;padding:5px 6px;vertical-align:middle;border-bottom:1px solid var(--rule);font-weight:470}
.rain-audit th:first-child{text-align:start;width:30%}
.rain-audit thead th{position:sticky;z-index:1;top:0;color:var(--muted)}
.rain-audit tbody tr[data-day]:not(:first-child)>*{border-top:1px solid var(--muted)}
.rain-audit tbody [aria-current] :is(th,td){background:var(--wash)}
.rain-audit button{padding:1px 3px;font-size:12px;font-weight:530}
.rain-audit td span{display:block;color:var(--muted);font-size:11px}
.rain-explain{font-size:12px}
.rain-review-ranges{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;font-size:12px}
.rain-review-ranges button{font-variant-numeric:tabular-nums;color:var(--action);text-align:left}
.rain-review .rain-explain{margin:3px 0;line-height:1.6}
.rain-review+.rain-audit{margin-top:6px}
@container query (max-width:535px){
 .rain-title .rain-times{flex:1 0 100%;padding:0;gap:3px 8px}
 .rain-title .rain-times b{font-size:18px}
 .rain-title .rain-times span{font-size:12px}
 .rain-title .rain-check{order:1}
 .rain-title .mode{order:2}
 .rain-title .rain-windows{order:3}
 .rain-caption{font-size:11px}
 .rain-places{gap:5px 9px}
 .rain-places>div+div{padding-left:8px}
 .rain-place{gap:2px 5px}
 .rain-place strong{font-size:13px}
 .rain-value b{font-size:14px}
 .rain-places:has(>div:nth-child(3)){grid-template-columns:100%}
 .rain-places:has(>div:nth-child(3))>div{display:flex;justify-content:space-between;align-items:center;padding:0;border:0;flex-wrap:wrap}
 .rain-places:has(>div:nth-child(3))>div+div{padding-top:5px;border-top:1px solid var(--rule)}
 .rain-ticker .hour-labels span:nth-child(even):not(:last-child){display:none}
 .rain-ticker .hour-labels span:last-child{display:block}
 .rain-audit :is(th,td){padding:5px 3px}
}
`

// Compare only identical valid hours. A shifted horizon, missing value
// or changed filter must not be mistaken for a revised forecast.
export function rainChanges(data,sites,op,bound,ticks){
 const d=data?.exploration,older=d?.previousRain
 if(!older||!['lt','lte','eq'].includes(op)||!Number.isFinite(bound)||bound<0||
    sites.length!==2||sites[0]===sites[1]||d.labels?.length!==2||!sites.every(s=>d.labels.includes(s))||
    d.fields?.length!==1||d.fields[0].name!=='下一小时降水量'||d.fields[0].unit!=='mm'||
    d.fields[0].fields?.join(',')!=='1,2'||!Array.isArray(older.rows)||older.rows.length!==data.rows.length||
    !Array.isArray(d.published)||!Array.isArray(older.published)||d.published.length!==2||older.published.length!==2||
    !older.published.every((t,i)=>Date.parse(t)<=Date.parse(d.published[i]))||
    !older.published.some((t,i)=>Date.parse(t)<Date.parse(d.published[i])))return
 const match=x=>op==='lt'?x<bound:op==='lte'?x<=bound:x===bound
 const valid=row=>Array.isArray(row)&&row.length===3&&row.slice(1).every(v=>Number.isFinite(v)&&v>=0)
 const before=new Map(older.rows.map(row=>[row?.[0],row]))
 const now=new Map(data.rows.map(row=>[row[0],row]))
 if(before.size!==older.rows.length||now.size!==data.rows.length)return
 const period=[],gained=[],lost=[]
 let overlap=0
 for(const [i,t]of ticks.entries()){
  const a=before.get(t),b=now.get(t)
  if(!a||!b)continue
  overlap++
  if(!valid(a)||!valid(b))continue
  period.push(i)
  const prior=a.slice(1).every(match),next=b.slice(1).every(match)
  if(next&&!prior)gained.push(i)
  if(prior&&!next)lost.push(i)
 }
 if(overlap)return {overlap,period,gained,lost}
}

// A zero forecast is known, a missing next_1_hours total is not.
// Draw temperatures only when requested and rainfall is uniformly zero.
// Choosing an hour never changes the length of the forecast window.
export function drawRainSchedule(p,head,options,clock){
 const {result:{rows,hits,status},labels,focused,zone,btn,named,el,vec,pigment,
  exact,verdict,rawPair,jump,navigate,edit,fields}=options
 const {runs,span,until,adjacent}=clock
 const n=labels.length,sites=rows.map(row=>row.a.key[2])
 const {best}=clock
 const tied=runs.filter(g=>g.length===best.length).length>1
 const chosen=runs.find(group=>group.includes(focused))
 const missing=status.filter((_,i)=>rows.some(r=>r.results[i]===null)).length
 const ceiling=clock.ceiling?{amount:rows[0].b[0],op:rows[0].op}:null
 const rule=ceiling?(ceiling.op==='lt'?'< ':'≤ ')+ceiling.amount+' mm':'为 0 mm'
 const qualify=(sites.length>1?(sites.length===2?'两地':'三地')+'降水量均':'降水量')+(ceiling?'\u00a0'+rule.replaceAll(' ','\u00a0'):rule)
 const dateRange=group=>span(group[0],group.at(-1))
 const first=group=>group===best?'hour-first':'where-hit-'+group[0]
 const windowLabel=group=>'从 '+labels[group[0]]+' 至 '+until(group.at(-1))+' · 共 '+group.length+' 小时'
 const hours=group=>group.length+' 小时'
 const headline=group=>group.length===best.length?(tied?'并列最长':'最长'):''
 head.classList.add('rain-title')
 head.replaceChildren()
 if(runs.length===1){
  const only=btn(head,'rain-times','',()=>jump(best[0]),first(best))
  el(only,'b','','连续 '+hours(best))
  el(only,'span','',dateRange(best))
  named(only,'定位到这段预报 · '+windowLabel(best))
 }else if(!runs.length){
  head.classList.add('no-runs')
  el(head,'strong','',missing?'暂无确定符合的时段':'没有符合的时段')
 }else{
  const count=el(head,'div','rain-times')
  el(count,'b','',runs.length+' 段')
  el(count,'span','',headline(best)+'连续 '+hours(best))
 }
 const criterion=el(head,'div','rain-check')
 if(hits.length!==n)el(criterion,'b','',hits.length+' / '+n+' 小时')
 // An empty intersection is quite different from an incomplete source.
 // Name a continuously wet site only with positive amounts at every tick.
 let reason=qualify
 if(!runs.length&&!missing&&!ceiling){
  const wet=sites.filter((_,k)=>labels.every((_,j)=>{
   const v=rows[k].a.values[j]
   return Number.isFinite(v)&&v>0
  }))
  if(wet.length)reason=wet.join('、')+'预报全程有降水'
  else if(rows.every(r=>r.results.includes(true)))reason='各地无降水时段未重合'
 }
 el(criterion,'span','',(hits.length!==n?' · ':'')+reason+(missing?' · '+missing+' 小时有缺测':''))
 btn(head,'mode','调整条件',edit,'where-edit')
 if(runs.length>1){
  const choices=el(head,'div','predicate-matches window-list rain-windows')
  choices.setAttribute('role','group')
  choices.setAttribute('aria-label','符合的连续小时段')
  for(const group of runs){
   const pick=btn(choices,'','',()=>jump(group[0]),first(group))
   el(pick,'span','',dateRange(group))
   el(pick,'span','duration',(headline(group)?headline(group)+' ':'')+hours(group))
   pick.setAttribute('aria-current',String(group===chosen))
   named(pick,windowLabel(group))
  }
 }
 const ledger=el(p,'div','hour-lines rain-ledger')
 ledger.tabIndex=0
 ledger.dataset.key='where-ledger'
 ledger.setAttribute('role','group')
 ledger.setAttribute('aria-label','逐小时降水预报，方向键左右切换，Home 到开始，End 到最后一小时')
 ledger.addEventListener('keydown',navigate)
 const ticker=el(ledger,'div','rain-ticker')
 const strip=el(ticker,'div','hour-slots')
 strip.style.gridTemplateColumns='repeat('+n+',minmax(0,1fr))'
 const cells=status.map((value,i)=>{
  const cell=el(strip,'i')
  cell.dataset.hit=value===null?'unknown':String(value)
  if(chosen?.includes(i))cell.setAttribute('data-run','')
  if(i&&labels[i-1].slice(0,10)!==labels[i].slice(0,10))cell.setAttribute('data-day','')
  cell.title=span(i)+' · '+verdict(value)
  return cell
 })
 const times=el(ticker,'div','hour-labels')
 const divisions=n%4===0?4:2
 for(let k=0;k<=divisions;k++){
  if(k%2&&n%divisions!==0)continue
  const i=Math.round(k/divisions*n),end=i===n
  const time=end?until(n-1):labels[i]
  const text=end||!k?time.slice(5):time.slice(11)
  const label=el(times,'span','',text)
  label.style.left=i/n*100+'%'
  label.style.transform='translateX('+(end?'-100%':k?'-50%':'0')+')'
 }
 const live=!ceiling&&sites.length<=2?el(ledger,'div','rain-live'):ledger
 const focus=el(live,'div','hour-focus')
 const hour=el(focus,'b'),check=el(focus,'span','hint')
 const read=el(live,'div','rain-places')
 read.style.setProperty('--cities',sites.length)
 read.classList.add(ceiling?'rain-limits':'rain-readings')
 const matching=name=>sites.map(city=>fields.find(f=>f.key[0]===name&&f.key[2]===city))
 const temperature=matching('气温'),wind=matching('风速')
 const allZero=rows.every(row=>row.a.values.every(v=>v===0))
 const main=allZero?temperature.every(Boolean)?temperature:wind.every(Boolean)?wind:undefined:rows.map(r=>r.a)
 const city=sites.map((name,k)=>{
  const item=el(read,'div')
  item.style.setProperty('--city',pigment(k))
  const head=el(item,'div','rain-place')
  const title=el(head,'strong')
  el(title,'i','rain-symbol')
  title.append(name)
  const annotation=el(head,'span')
  const values=el(item,'div','rain-value')
  const scope=ceiling&&el(values,'span','')
  const count=el(values,'b','rain-main')
  const detail=el(values,'span','rain-extra')
  if(ceiling){
   const total=el(item,'div','rain-total')
   const series=rows[k].a.values
   const complete=series.length===n&&series.every((v,j)=>Number.isFinite(v)&&(!j||adjacent(j-1,j)))
   el(total,'span','',n+' 小时累计')
   el(total,'b','',complete?exact(Number(series.reduce((sum,v)=>sum+v,0).toFixed(6)),'mm'):'资料不全')
  }
  return i=>{
   const row=rows[k]
   count.textContent=exact(row.a.values[i],row.a.unit)
   count.title=rawPair(row,i)
   if(scope)scope.textContent=i===focused?'所选小时':'预览小时'
   annotation.textContent=hits.length===n?'':verdict(row.results[i])
   const instant=[temperature[k],wind[k]].filter(Boolean)
   detail.textContent=instant.length?'起点 '+instant.map(f=>exact(f.values[i],f.unit)).join(' / '):''
  }
 })
 const tracks=[strip]
 let indicate
 // Use one physical scale across locations. A column represents an
 // interval, while a temperature or wind reading is a point at its start.
 const values=main?.flatMap(f=>f.values.filter(Number.isFinite))??[]
 if(values.length&&(allZero?Math.max(...values)>Math.min(...values):Math.max(...values)>0)){
  const section=el(ledger,'div')
  const low=allZero?Math.min(...values):0,high=Math.max(...values)
  const title=el(section,'div','rain-caption')
  const unit=main[0].unit
  el(title,'span','',allZero?'各小时起点的'+main[0].key[0]:'每小时降水量')
  el(title,'span','',low+' – '+high+' '+unit)
  const lane=el(section,'div','rain-chart')
  // Keep the scale with the bars even if the details wrap between
  // the hourly strip and this chart. Reuse the same date boundaries.
  const axis=el(section,'div','rain-ticker')
  axis.setAttribute('aria-hidden','true')
  axis.append(times.cloneNode(true))
  tracks.push(lane)
  const width=720,h=80,w=width/n,dx=i=>(i+.5)*w,dy=v=>5+70*(high-v)/(high-low)
  const svg=vec(lane,'svg',{viewBox:'0 0 720 80',preserveAspectRatio:'none','aria-hidden':true})
  for(const y of [5,40,75])vec(svg,'path',{d:'M0 '+y+'h720',stroke:'var(--rule)','stroke-dasharray':'4 5'})
  if(chosen&&chosen.length<n)vec(svg,'rect',{x:chosen[0]*w,y:0,width:w*chosen.length,height:h,fill:'var(--wash)'})
  if(ceiling&&!allZero&&ceiling.amount>0&&ceiling.amount<=high){
   const y=dy(ceiling.amount)
   vec(svg,'path',{d:'M0 '+y+'h720',stroke:'var(--muted)','stroke-dasharray':'5 4','vector-effect':'non-scaling-stroke'})
   title.lastElementChild.textContent+=' · 虚线 '+ceiling.amount+' mm'
  }
  const cursor=el(lane,'span','hour-point')
  const marks=main.map(({values:v},k)=>{
   const c=pigment(k)
   for(let i=0;i<n;i++){
    const y=Number.isFinite(v[i])?dy(v[i]):undefined
    if(!Number.isFinite(v[i])){
     const x=allZero?dx(i):i*w+(k+.5)*w/main.length
     vec(svg,'path',{d:'M'+(x-3)+' 69l6 6m-6 0l6 -6',stroke:c,'vector-effect':'non-scaling-stroke'})
    }else if(!allZero){
     const column=w/main.length
     vec(svg,'rect',{x:i*w+k*column+.1*column,y:Math.min(74,y),
      width:.8*column,height:Math.max(1,75-y),rx:1,fill:c,opacity:v[i]===0?.55:1})
    }else{
     if(i&&adjacent(i-1,i)&&Number.isFinite(v[i-1]))
      vec(svg,'line',{x1:dx(i-1),x2:dx(i),y1:dy(v[i-1]),y2:y,stroke:c,'stroke-width':1.7,'vector-effect':'non-scaling-stroke'})
     if(n<=48||!i||i===n-1||!Number.isFinite(v[i-1])||!Number.isFinite(v[i+1]))
      vec(svg,'rect',{x:dx(i)-2.3,y:y-2,width:4.6,height:4,rx:1.6,fill:c})
    }
   }
   const mark=el(cursor,'b')
   mark.style.setProperty('--city',c)
   if(!allZero)mark.setAttribute('data-bar','')
   return i=>{
    mark.hidden=!Number.isFinite(v[i])
    if(!mark.hidden)mark.style.top=dy(v[i])/h*100+'%'
   }
  })
  indicate=i=>{
   cursor.style.left=(i+.5)/n*100+'%'
   for(const move of marks)move(i)
   if(!allZero){
    // The visible chart may be narrower than its SVG viewBox. Keep
    // each marker centered over the appropriate location's column.
    cursor.style.width=100/n+'%'
    cursor.style.background='transparent'
    cursor.style.left=i/n*100+'%'
    for(const [k,mark] of [...cursor.children].entries())mark.style.left=(k+.5)/main.length*100+'%'
   }
  }
 }
 let active=-1
 const show=i=>{
  if(i===active)return
  if(active>=0)cells[active].removeAttribute('aria-current')
  active=i
  cells[i].setAttribute('aria-current','true')
  hour.textContent=span(i)+(zone?' · '+zone:'')
  check.textContent=(i===focused?'已选':'预览')+' · '+verdict(status[i])
  for(const update of city)update(i)
  indicate?.(i)
 }
 show(focused)
 for(const track of tracks){
  const index=e=>{
   const rect=track.getBoundingClientRect()
   return rect.width?Math.max(0,Math.min(n-1,Math.floor((e.clientX-rect.left)/rect.width*n))):focused
  }
  track.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')show(index(e))})
  track.addEventListener('pointerleave',()=>show(focused))
  track.addEventListener('click',e=>jump(index(e)))
 }
 // Compare against the preceding saved issuance by effective hour.
 // Re-evaluate both sets using the active filter, including after edits.
 const changes=options.rainChanges?.(options.data,sites,ceiling?.op??'eq',ceiling?.amount??0,labels)
 if(changes){
  const {period,overlap,gained,lost}=changes
  const previous=options.data.exploration.previousRain
  const review=el(p,'details','predicate-guide rain-audit rain-review')
  const title=el(review,'summary')
  el(title,'span','','与上次预报重叠 '+overlap+' 小时')
  const delta=!period.length?'缺测，无法比较':gained.length||lost.length?
    [gained.length?'新增 '+gained.length+' 小时':'',lost.length?'减少 '+lost.length+' 小时':''].filter(Boolean).join(' · '):
    (period.length===overlap?'符合时段未变':'可比时段未变')
  el(title,'span','hint',delta)
  const stamp=value=>new Date(Date.parse(value)+(zone==='北京时间'?28800000:0)).toISOString().slice(5,16).replace('T',' ')
  const published=values=>[...new Set(values.map(stamp))].join(' / ')
  const issued=published(previous.published)+' → '+published(options.data.exploration.published)
  el(review,'p','rain-explain','发布时间（'+zone+'） · '+issued)
  if(period.length<overlap)el(review,'p','rain-explain',(overlap-period.length)+' 小时有缺测，不参与比较。')
  for(const [label,indices]of [['新增',gained],['减少',lost],...(!gained.length&&!lost.length?[['可比',period]]:[])]){
   if(!indices.length)continue
   const ranges=[]
   for(const i of indices){
    if(!ranges.length||!adjacent(ranges.at(-1).at(-1),i))ranges.push([])
    ranges.at(-1).push(i)
   }
   const list=el(review,'div','rain-review-ranges')
   el(list,'span','hint',label)
   for(const group of ranges){
    const i=group[0]
    const link=btn(list,'',dateRange(group),()=>jump(i),'rain-compare-'+i)
    named(link,label+' · '+windowLabel(group)+'，定位起点')
   }
  }
 }
 const guide=el(p,'details','predicate-guide rain-audit')
 const summary=el(guide,'summary')
 el(summary,'span','',chosen?'查看这段的逐小时数值':'查看逐小时数值')
 el(summary,'span','hint',chosen?dateRange(chosen):'全部 '+n+' 小时')
 const list=el(guide,'div','rain-table')
 const table=el(list,'table')
 table.setAttribute('aria-label','逐小时预报原值')
 const tr=el(el(table,'thead'),'tr')
 for(const title of [zone||'时段起点',...sites])el(tr,'th','',title).scope='col'
 const body=el(table,'tbody')
 for(const i of chosen||labels.keys()){
  const row=el(body,'tr')
  if(i===focused)row.setAttribute('aria-current','true')
  if(i&&labels[i].slice(0,10)!==labels[i-1].slice(0,10))row.dataset.day=''
  const time=el(row,'th')
  time.scope='row'
  const link=btn(time,'',labels[i].slice(5),()=>jump(i),'rain-row-'+i)
  named(link,'选中 '+span(i))
  for(const [k,rule] of rows.entries()){
   const cell=el(row,'td','',exact(rule.a.values[i],rule.a.unit))
   cell.title=rawPair(rule,i)
   for(const f of [temperature[k],wind[k]])if(f)el(cell,'span','',f.key[0]+' '+exact(f.values[i],f.unit))
  }
 }
 const note=el(guide,'p','rain-explain','每格为从标注时刻开始的一小时降水预报，截止时刻不计入。')
 if([...wind,...temperature].some(Boolean))note.append('气温或风速取时段起点。')
 if(missing)note.append('斜线为无法判定的时段，缺测不按零计算。')
}
