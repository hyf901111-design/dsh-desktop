export const hourStyle=`
.departure-tools,.wind-limit,.wind-step{display:flex;align-items:center;font-size:12px;gap:5px}
.departure-tools{justify-content:space-between;flex-wrap:wrap;border-bottom:1px solid var(--rule);padding-block:2px 7px;margin-bottom:6px}
.departure-tools .mode{font-size:12px;min-height:28px;color:var(--action);padding-inline:4px}
.departure-tools [role=alert]:empty{display:none}
.departure-tools [role=alert]{flex:1 0 100%}
.wind-limit{font-weight:550}
.wind-step{gap:0;border:1px solid var(--rule);border-radius:6px;background:var(--sherlock-control-bg)}
.wind-step button{font-size:16px;min-width:28px;height:28px;text-align:center;padding:0;color:var(--action)}
.wind-step input{font:inherit;font-size:14px;text-align:center;border:0;min-width:0;width:48px;padding:1px;color:inherit;background:transparent;cursor:text}
.wind-step input:focus-visible{outline:2px solid var(--action);outline-offset:1px}
.predicate-top.departure{justify-content:flex-start;gap:1px 12px;align-items:baseline}
.departure .hours-summary:empty{display:none}
.where-slot .departure-list{gap:3px 6px;max-height:none;align-items:center;margin:5px 0 1px}
.departure-select{display:none;align-items:center;gap:6px;font-size:12px;margin:5px 0}
.departure-select select{min-width:0;max-width:100%;margin-left:auto;flex:0 1 auto}
.departure-select .hint{white-space:nowrap}
.departure-select.many{display:flex}
.departure-select.many+.departure-list{display:none}
@container query (max-width:488px){
 .departure-select{display:flex}
 .where-slot .departure-select:not([hidden])+.departure-list{display:none}
}
.departure-list button{border:1px solid var(--rule);min-height:30px;padding:4px 7px;font-size:12px;font-variant-numeric:tabular-nums}
.departure-list button span{margin-left:6px;font-size:11px;color:var(--muted)}
.departure-charts.hour-lines{gap:5px}
.departure-charts .hour-rule{gap:2px}
.departure-list button[aria-current=true]{color:var(--action);background:var(--wash);border-color:currentColor}
@container query (max-width:412px){
 .wind-step input{width:40px}
 .departure-list button{padding:4px 5px}
 .departure-tools{padding-bottom:5px;margin-bottom:5px}
 .departure-select select{padding-inline:1px}
 .departure-charts .hour-plot svg{height:39px}
 .departure-charts:has(.hour-rule:nth-child(2)) .hour-plot svg{height:33px}
}
.hours-summary{font-size:12px;display:flex;align-items:baseline;flex-wrap:wrap;gap:0 9px}
.hours-summary .link{padding:2px 0;text-decoration:underline;text-decoration-color:var(--rule);text-underline-offset:4px}
.hours-summary .window-list{gap:3px 5px;max-height:62px}
.hours-summary .window-list button{font-size:12px;min-height:26px;font-variant-numeric:tabular-nums}
.hours-summary:has(.window-list){order:1;flex:1 0 100%;min-width:0}
@container query (max-width:550px){
 .hours-summary .window-list{flex:1 0 100%;padding:0 0 3px}
 .hours-summary .window-list button{font-size:11px}
 .predicate-top:has(.window-list){row-gap:5px}
 .hour-lines:has(.hour-rule:nth-child(2)) .hour-plot svg{height:38px}
}
.hour-lines{display:grid;gap:9px;padding:8px 0 5px;cursor:crosshair}
.hour-rule{display:grid;gap:4px}
.hour-head,.hour-labels,.hour-focus{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;justify-content:space-between;font-size:12px}
.hour-labels{color:var(--muted);font-size:11px}
.hour-head .measure-count{font-weight:480;color:var(--muted);margin-inline-start:7px}
.hour-head .measure-label{font-weight:580}
.hour-head .measure-value{font-weight:620}
.hour-head .measure-value[data-pass=true]{color:var(--action)}
.hour-plot{position:relative;cursor:crosshair;touch-action:pan-y}
.hour-plot svg{display:block;width:100%;height:56px;overflow:visible}
.hour-point{position:absolute;top:0;bottom:0;width:1px;pointer-events:none;background:var(--sherlock-text)}
.hour-point b{position:absolute;transform:translate(-50%,-50%);height:9px;width:9px;border:2px solid var(--paper);border-radius:50%;background:var(--sherlock-text)}
.hour-choice{display:grid;gap:4px;border-top:1px solid var(--rule);padding-top:7px}
.hour-focus{font-weight:580;font-size:13px}
.hour-focus .hint{font-weight:520}
.hour-scale{display:flex;gap:10px 16px;justify-content:space-between;flex-wrap:wrap;align-items:baseline}
.hour-scale .hint{font-size:11px}
.hour-slots{display:grid;gap:1px;position:relative;touch-action:pan-y}
.hour-slots i{height:11px;background:var(--rule);border-radius:2px}
.hour-slots i[data-hit=true]{background:var(--ink)}
.hour-slots i[data-hit=unknown]{background:repeating-linear-gradient(-45deg,transparent,transparent 3px,var(--muted) 3px,var(--muted) 4px)}
.hour-slots i[aria-current=true]{outline:1.5px solid currentColor;outline-offset:1px;z-index:1}
.where-slot .clock-matches{align-items:baseline;max-height:71px;gap:1px 8px;margin-top:5px}
.clock-matches .day{display:flex;align-items:baseline;gap:5px}
.clock-matches .day b{font-size:11px;color:var(--muted);font-weight:550;flex:none}
.clock-matches .hours{display:flex;align-items:center;gap:1px 0;flex-wrap:wrap}
.where-slot .clock-matches button{min-height:29px;font-variant-numeric:tabular-nums;border:0;font-size:11px;padding:4px 6px}
.clock-matches button[aria-current=true]{color:var(--action)}
.clock-matches button[data-gap]{margin-left:6px;box-shadow:-4px 0 var(--paper),-5px 0 var(--rule)}
@container query (max-width:520px){
 .hour-head{font-size:11px;gap:1px 8px}
 .predicate-top:has(.hours-summary){gap:1px 8px}
 .predicate-top .hours-summary{justify-content:start;order:1;width:100%}
 .hour-plot svg{height:45px}
 .hour-scale{gap:4px}
 .hour-slots i{height:15px}
 .hour-labels span:nth-child(even){display:none}
}
`

// Each clock label is an observed forecast instant. A chain ends at a
// missing observation or a gap in the published clock, even when the
// values on either side both pass. Do not interpolate eligibility.
export function drawHourConditions(p,head,options,rainSchedule,temperature) {
 const {result:{rows,hits,unknown,status},labels,focused,zone,any,btn,named,el,vec,fmt,
  label,exact,pigment,verdict,rawPair,jump,navigate}=options
 const n=labels.length,sameDay=labels[0].slice(0,10)===labels.at(-1).slice(0,10)
 const stamp=t=>Date.parse(t.replace(' ','T')+'Z')
 const adjacent=(i,j)=>j<n&&j===i+1&&stamp(labels[j])-stamp(labels[i])===3600000
 const short=i=>labels[i].slice(sameDay?11:5)
 // A MET next-hour total spans the full hour starting at the tick.
 // Only combine these as intervals when every rule has that grain.
 const rain=row=>row.a.key[0]==='下一小时降水量'&&row.a.unit==='mm'
 const intervals=rows.every(rain)
 const until=i=>new Date(stamp(labels[i])+3600000).toISOString().slice(0,16).replace('T',' ')
 const span=(i,j=i)=>{
  const end=until(j)
  const same=labels[i].slice(0,10)===end.slice(0,10)
  return labels[i].slice(5)+' – '+end.slice(same?11:5)
 }
 const runs=[]
 for(const i of hits){
  if(!runs.length||!adjacent(runs.at(-1).at(-1),i))runs.push([])
  runs.at(-1).push(i)
 }
 if(temperature?.(p,head,options,{runs,adjacent}))return
 const [first]=rows
 const ceiling=rows.length===2&&['lt','lte'].includes(first.op)&&Number.isFinite(first.b[0])&&first.b[0]>=0&&
  rows.every(r=>!r.other&&r.op===first.op&&r.b.every(v=>v===first.b[0]))
 if(intervals&&rainSchedule&&(!any||rows.length===1)&&
    (ceiling||rows.every(row=>!row.other&&row.b.every(v=>v===0)&&row.op==='eq'))&&
    new Set(rows.map(row=>row.a.key[2])).size===rows.length)
  return rainSchedule(p,head,options,{runs,span,until,adjacent,ceiling})
 // A zero-rain hour and a wind reading at its start form a candidate
 // departure time. Do not turn point wind readings into interval claims.
 const dry=rows.find(r=>rain(r)&&r.op==='eq'&&!r.other&&r.b[0]===0)
 const wind=rows.find(r=>r.a.key[0]==='风速'&&r.a.unit==='m/s'&&['lt','lte'].includes(r.op)&&!r.other)
 const departure=!any&&rows.length===2&&dry&&wind&&dry.a.key[2]===wind.a.key[2]&&wind.b[0]>=0
 const clear=departure&&dry.a.values.every(v=>v===0)
 if(departure){
  const tools=el(p,'div','departure-tools')
  p.insertBefore(tools,head)
  const group=el(tools,'div','wind-limit')
  group.setAttribute('role','group')
  group.setAttribute('aria-label','调节风速上限')
  const bound=wind.b[0]
  el(group,'span','','风速 '+(wind.op==='lt'?'<':'≤'))
  const inputBox=el(group,'div','wind-step')
  const step=(change,key)=>()=>{
   const value=read()
   if(value!==undefined)update(Math.max(0,Number((value+change).toPrecision(12))),key)
  }
  const down=named(btn(inputBox,'','−',step(-.5,'wind-down'),'wind-down'),'风速上限减少 0.5 米每秒')
  down.disabled=bound===0
  const input=named(el(inputBox,'input'),'风速上限，米每秒')
  input.dataset.key='wind-limit'
  input.inputMode='decimal'
  input.value=String(bound)
  input.maxLength=18
  named(btn(inputBox,'','+',step(.5,'wind-up'),'wind-up'),'风速上限增加 0.5 米每秒')
  el(group,'span','hint','m/s')
  btn(tools,'mode','全部条件',options.edit,'where-edit')
  const error=el(tools,'span','hint')
  error.setAttribute('role','alert')
  const read=()=>{
   const text=input.value.trim().normalize('NFKC')
   const value=Number(text)
   if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/u.test(text)||!Number.isFinite(value)||value>Number.MAX_SAFE_INTEGER){
    error.textContent='请输入不小于 0 的风速上限。'
    input.setAttribute('aria-invalid','true')
    return
   }
   return value
  }
  const update=(value,key)=>{
   if(value!==undefined&&value!==bound)options.setLimit(rows.indexOf(wind),value,key)
  }
  const reset=()=>{
   input.removeAttribute('aria-invalid')
   error.textContent=''
  }
  // Keep the visible threshold and the plotted test in sync. A repaint
  // removes this input, so never start another repaint from its blur.
  const applyInput=()=>{
   reset()
   const text=input.value
   if(!text||text==='.')return
   const value=read()
   if(value===undefined||value===bound)return
   const root=p.getRootNode(),start=input.selectionStart,end=input.selectionEnd
   update(value,'wind-limit')
   const next=root.querySelector('[data-key="wind-limit"]')
   if(next&&Number(next.value)===value){
    next.value=text
    next.setSelectionRange(start,end)
   }
  }
  input.addEventListener('input',e=>{if(!e.isComposing)applyInput()})
  input.addEventListener('compositionend',applyInput)
  input.addEventListener('focus',()=>input.select())
  input.addEventListener('keydown',e=>{
   if(!['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key))return
   e.preventDefault()
   if(e.key==='Escape'){reset();input.value=String(bound)}
   else if(e.key==='Enter')update(read(),'wind-limit')
   else step(e.key==='ArrowUp'?.5:-.5,'wind-limit')()
  })
  input.addEventListener('blur',()=>{
   // Abandon only an incomplete or invalid edit. Numeric values already
   // went through cleanRules, score, selection and the saved view.
   reset()
   input.value=String(bound)
  })
  head.classList.add('departure')
  head.firstElementChild.setAttribute('role','status')
  const place=dry.a.key[2]
  el(head,'span','hint',place+' · '+(clear?'全时段预报无降水':'下一小时降水量 = 0 mm'))
 }
 const summary=el(head,'div','hours-summary')
 if(rows.length>1&&!departure){
  const multiple=intervals&&runs.length>1
  el(multiple?head.firstElementChild:summary,'span','hint',(multiple?' · ':'')+(any?'满足任一条件':'同时满足各项'))
 }
 if(runs.length){
  const best=runs.reduce((a,b)=>a.length>=b.length?a:b)
  const j=best[0]
  const text=intervals?(runs.length===1?'连续 ':'最长连续 ')+best.length+' 小时 · '+span(j,best.at(-1)):
   best.length>1?'最长连续 '+best.length+' 个时点 · '+short(j)+' – '+short(best.at(-1)):'首个符合 · '+short(j)
  if(departure){
   const bar=el(p,'div','departure-select'+(runs.length>4?' many':''))
   bar.hidden=runs.length===1
   el(bar,'span','hint',runs.length+' 组')
   const select=named(el(bar,'select'),'切换符合条件的出发时点')
   select.dataset.key='departure-run'
   if(!hits.includes(focused)){
    const none=el(select,'option','','选择符合的时点')
    none.value=''
    none.disabled=none.selected=true
   }
   select.addEventListener('change',()=>{
    if(select.value!=='')jump(Number(select.value))
   })
   const choices=el(p,'div','predicate-matches departure-list')
   choices.setAttribute('role','group')
   choices.setAttribute('aria-label','符合的连续出发时点')
   for(const group of runs){
    const i=group[0],j=group.at(-1),longest=group===best
    const end=labels[j].slice(labels[i].slice(0,10)===labels[j].slice(0,10)?11:5)
    const label=short(i)+(i===j?'':' – '+end)
    const option=el(select,'option','',label)
    option.value=String(i)
    option.selected=group.includes(focused)
    const b=btn(choices,'',label,()=>jump(i),longest?'hour-first':'hour-run-'+i)
    b.setAttribute('aria-current',String(group.includes(focused)))
    if(group.length>1)el(b,'span','',group.length+' 个时点')
    named(b,labels[i]+(i===j?'':' 至 '+labels[j])+'，'+group.length+' 个整点符合条件')
   }
  }else if(intervals&&runs.length>1){
   // Put the alternative windows next to the answer. A reader can
   // choose the shorter window without scrolling past every plot.
   const choices=el(summary,'div','predicate-matches window-list')
   choices.setAttribute('role','group')
   choices.setAttribute('aria-label','符合的连续小时段')
   for(const group of runs){
    const i=group[0],longest=group===best
    const label=(longest?'最长 · ':'')+span(i,group.at(-1))+' · '+group.length+' 小时'
    const b=btn(choices,'',label,()=>jump(i),longest?'hour-first':'where-hit-'+i)
    b.setAttribute('aria-current',String(group.includes(focused)))
    named(b,'从 '+labels[i]+' 至 '+until(group.at(-1))+' · 共 '+group.length+' 小时')
   }
  }else btn(summary,'link',text,()=>jump(j),'hour-first')
 }else{
  // Explain a single bottleneck against the actual closest observation.
  // Do not compare margins in different units or pool failed alternatives.
  const blockers=rows.filter(r=>r.results.every(x=>x===false))
  const row=blockers.length===1&&(!any||rows.length===1)?blockers[0]:null
  const alone=row&&labels.flatMap((_,i)=>rows.every(r=>r===row||r.results[i]===true)?[i]:[])
  if(alone?.length){
   const distance=j=>Math.abs(row.a.values[j]-row.b[j])
   const j=alone.reduce((a,b)=>distance(b)<distance(a)?b:a)
   const unit=row.other&&row.a.unit==='%'?'百分点':row.a.unit
   const margin=distance(j)
   const value=margin===0?'恰好等于边界':('相差 '+fmt(margin)+(unit==='%'?unit:unit?' '+unit:''))
   const name=row.other?row.a.name+' 与 '+row.other.name:row.a.name
   const link=btn(summary,'link',name+' · '+short(j)+' 最接近，'+value,()=>jump(j),'hour-nearest')
   named(link,(rows.length>1?'其余条件通过时，':'')+label(row)+' 最接近边界的时点 '+labels[j]+'，'+value)
  }else el(summary,'span','',unknown.length?'还有缺测时点待核':!any&&rows.every(r=>r.results.includes(true))?'条件达标时段没有交集':'未找到符合的时点')
 }
 if(!departure)btn(head,'mode','调整条件',options.edit,'where-edit')
 const ledger=el(p,'div','hour-lines')
 if(departure)ledger.classList.add('departure-charts')
 ledger.dataset.key='where-ledger'
 ledger.tabIndex=0
 ledger.setAttribute('role','group')
 ledger.setAttribute('aria-label','左右键逐时查看，Home 到开始，End 到末期')
 ledger.addEventListener('keydown',navigate)
 const width=720,step=width/n,x=i=>(i+.5)*step
 const tracks=[]
 const markers=rows.map((row,k)=>{
  if(clear&&row===dry)return ()=>{}
  const section=el(ledger,'div','hour-rule')
  const top=el(section,'div','hour-head')
  const name=el(top,'span','measure-label',departure?(row===wind?'整点风速':'下一小时降水量'):label(row))
  if(!clear)el(name,'span','measure-count',row.results.filter(x=>x).length+' / '+n)
  const read=el(top,'span','measure-value')
  const lane=el(section,'div','hour-plot')
  tracks.push(lane)
  const svg=vec(lane,'svg',{viewBox:'0 0 720 56',preserveAspectRatio:'none','aria-hidden':true})
  const diff=row.a.values.map((v,i)=>row.results[i]===null?null:v-row.b[i])
  const seen=diff.filter(Number.isFinite)
  const min=Math.min(0,...seen),max=Math.max(0,...seen)
  const y=d=>max>min?5+46*(max-d)/(max-min):28
  const up=['gt','gte'].includes(row.op)
  const c=departure?row===wind?'var(--action)':pigment(1):pigment(k)
  // The reference line is the actual cut-off (or zero difference).
  // Use distinct scales per operand and a shared horizontal clock.
  if(row.op!=='eq')vec(svg,'rect',{x:0,y:up?0:y(0),width,height:up?y(0):56-y(0),fill:c,opacity:.08})
  const stroke={'vector-effect':'non-scaling-stroke',fill:'none'}
  for(let i=0;i<n;i++){
   const good=row.results[i]
   if(i&&labels[i-1].slice(0,10)!==labels[i].slice(0,10))
    vec(svg,'path',{d:'M'+(i*step)+' 0v56',stroke:'var(--rule)',...stroke})
   if(good===null){
    vec(svg,'path',{d:'M'+(x(i)-3)+' 25l6 6m-6 0l6 -6',stroke:'var(--muted)',...stroke})
    continue
   }
   if(rain(row)){
    // A bar covers one interval. A measured zero still gets a visible mark.
    const start=y(0),end=y(diff[i])
    vec(svg,'rect',{x:i*step+1.4,y:Math.min(start,end)-(start===end?2:0),width:step-2.8,
     height:Math.max(4,Math.abs(start-end)),rx:1,fill:c,opacity:good?1:.52})
    continue
   }
   if(i&&Number.isFinite(diff[i-1])&&adjacent(i-1,i))
    vec(svg,'line',{x1:x(i-1),x2:x(i),y1:y(diff[i-1]),y2:y(diff[i]),stroke:c,'stroke-width':2,...stroke})
   if(n<=48||!i||!adjacent(i-1,i)||row.results[i-1]===null||!adjacent(i,i+1)||row.results[i+1]===null)
    vec(svg,'rect',{x:x(i)-2.4,y:y(diff[i])-2,width:4.8,height:4,rx:1,fill:good?c:'var(--paper)',stroke:c,'vector-effect':'non-scaling-stroke'})
  }
  vec(svg,'line',{x1:0,x2:width,y1:y(0),y2:y(0),stroke:'var(--muted)','stroke-dasharray':'4 4',...stroke})
  const cursor=el(lane,'span','hour-point'),mark=el(cursor,'b')
  return i=>{
   cursor.style.left=(i+.5)/n*100+'%'
   mark.hidden=diff[i]===null
   if(!mark.hidden)mark.style.top=y(diff[i])/56*100+'%'
   read.dataset.pass=String(row.results[i])
   const point=options.fields?.find(f=>f.key[0]==='气温'&&f.key[1]==='°C'&&f.key[2]===row.a.key[2])
   const wind=options.fields?.find(f=>f.key[0]==='风速'&&f.unit==='m/s'&&f.key[2]===row.a.key[2])
   const context=rain(row)&&!departure?[point,wind].filter(Boolean):[]
   const related=context.length?' · 起点 '+context.map(f=>exact(f.values[i],f.unit)).join(' / '):''
   read.textContent=exact(row.a.values[i],row.a.unit)+(row.other?' ／ '+exact(row.b[i],row.a.unit):'')+related+' · '+verdict(row.results[i])
   read.title=rawPair(row,i)
  }
 })
 const statusLine=el(ledger,'div','hour-choice')
 const current=el(statusLine,'div','hour-focus')
 const time=el(current,'b')
 const verdictLabel=el(current,'span','hint')
 const strip=el(statusLine,'div','hour-slots')
 tracks.push(strip)
 strip.style.gridTemplateColumns='repeat('+n+',minmax(0,1fr))'
 const cells=status.map(pass=>{
  const cell=el(strip,'i')
  cell.dataset.hit=pass===null?'unknown':String(pass)
  return cell
 })
 const times=el(statusLine,'div','hour-labels')
 const count=n<5?Math.min(3,n):5
 for(let j=0;j<count;j++)el(times,'span','',short(Math.round(j*(n-1)/(count-1))))
 const scale=el(p,'div','hour-scale')
 el(scale,'span','hint',departure?'风速取整点预报，降水看下一小时。':intervals?'每格对应下一小时，按起点计入，结束时刻不计。':'虚线为条件边界，下方色格为达标时点')
 const guide=el(scale,'details','predicate-guide')
 el(guide,'summary','','核对原值与判定')
 const exactness=el(guide,'div')
 let active=-1
 const show=i=>{
  if(active===i)return
  if(active!==-1)cells[active].removeAttribute('aria-current')
  active=i
  cells[active].setAttribute('aria-current','true')
  time.textContent=(intervals?span(i):labels[i])+(zone?' · '+zone:'')
  verdictLabel.textContent=(i===focused?'已选':'预览')+' · '+verdict(status[i])
  exactness.replaceChildren()
  for(const [k,render] of markers.entries()){
   render(i)
   el(exactness,'p','',rawPair(rows[k],i)+' · '+verdict(rows[k].results[i]))
  }
  el(exactness,'p','',intervals?'降水为所列时段内的累计预报量。缺测保留空缺，不按零判断。各行分别缩放，基于未舍入原值判定。':'各行分别缩放，显示预报值与参照的差。各时点按未舍入的预报值判断，缺测时保留空缺。')
 }
 show(focused)
 for(const track of tracks){
  const index=e=>{
   const rect=track.getBoundingClientRect()
   return rect.width?Math.max(0,Math.min(n-1,Math.floor((e.clientX-rect.left)/rect.width*n))):focused
  }
  track.addEventListener('pointermove',e=>show(index(e)))
  track.addEventListener('click',e=>jump(index(e)))
 }
 ledger.addEventListener('pointerleave',()=>show(focused))
 if(!hits.length)return
 if(intervals||departure)return
 const matches=el(p,'div','predicate-matches clock-matches')
 matches.setAttribute('aria-label','符合的预报时点')
 matches.setAttribute('role','group')
 let row,day,prior
 for(const i of hits){
  const stamp=labels[i].slice(0,10)
  if(stamp!==day){
   const group=el(matches,'div','day')
   el(group,'b','',stamp.slice(5))
   row=el(group,'div','hours')
   day=stamp
   prior=undefined
  }
  const option=btn(row,'',labels[i].slice(-5),()=>jump(i),'where-hit-'+i)
  if(prior!==undefined&&!adjacent(prior,i))option.dataset.gap=''
  named(option,labels[i]+' · 符合')
  option.setAttribute('aria-current',String(i===focused))
  prior=i
 }
}
