// Optional styles for a pair of limits on the same observed temperature.
export const bandStyle=`
.band-tools,.band-inputs,.band-tools label,.band-focus,.band-heading,.band-scale,.band-key{display:flex;align-items:center;flex-wrap:wrap}
.band-tools{padding:3px 0 7px;gap:5px 12px;border-bottom:1px solid var(--rule);margin-bottom:7px;font-size:12px}
.band-tools .mode{font-size:12px;min-height:28px;color:var(--action);padding:3px 5px}
.band-tools [data-key=where-edit]{margin-left:auto}
.band-tools .mode:disabled{color:var(--muted);cursor:default;background:transparent}
.band-tools .mode[data-dirty]{color:var(--action);background:var(--wash);box-shadow:inset 0 0 0 1px currentColor}
.band-inputs{gap:5px 9px}
.band-inputs label{gap:5px;color:var(--muted)}
.band-inputs input{font:inherit;font-size:13px;font-weight:550;min-height:28px;width:62px;border-radius:5px;border:1px solid var(--sherlock-control-border,var(--rule));background:var(--sherlock-control-bg);color:var(--sherlock-text);padding:3px 5px}
.band-inputs input:focus-visible{outline:2px solid var(--action);outline-offset:1px}
.band-alert{flex:1 1 100%;color:var(--sherlock-text)}
.band-alert:empty{display:none}
.band-tools [data-key=band-weekend]{margin-inline-start:auto;display:inline-flex;align-items:center;gap:5px;color:var(--muted);white-space:nowrap}
.band-tools [data-key=band-weekend]::before{content:"";width:13px;height:13px;box-sizing:border-box;border:1px solid currentColor;border-radius:3px}
.band-tools [data-key=band-weekend][aria-pressed=true]{color:var(--action);background:transparent}
.band-tools [data-key=band-weekend][aria-pressed=true]::before{background:currentColor;box-shadow:inset 0 0 0 2px var(--paper)}
.band-tools [data-key=band-weekend]:hover:not(:disabled){background:var(--wash)}
.band-tools.paired .band-inputs{gap:5px;flex-wrap:nowrap}
.band-tools.paired input{text-align:center;appearance:textfield;background:transparent;border-radius:4px}
.band-tools.paired input::-webkit-inner-spin-button{appearance:none}
.band-readings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px;padding-bottom:7px}
.band-place{display:grid;align-items:center;grid-template-columns:1fr auto minmax(53px,26%);gap:3px 9px;font-size:13px;font-variant-numeric:tabular-nums}
.band-place+.band-place{border-inline-start:1px solid var(--rule);padding-inline-start:16px}
.band-place .place-name{display:flex;align-items:center;gap:5px;overflow-wrap:anywhere}
.band-place .place-name::before{content:'';display:block;width:13px;height:3px;background:var(--city-color)}
.band-place b{font-weight:570;text-align:right}
.band-inspect .band-readings.temperature-only .band-place{grid-template-columns:1fr auto}
.band-readings.temperature-only .band-place b{font-size:15px}
.band-gap{font-size:12px;color:var(--muted);margin-top:3px}
.band-tools.joint-temperature{justify-content:flex-start}
.band-tools.joint-temperature [data-key=band-weekend]{margin-inline-start:auto}
.band-place .rain{font-size:12px;color:var(--muted);text-align:right}
.band-key .rain-mark::before{display:none}
@container query (max-width:500px){
 .band-readings{grid-template-columns:1fr}
 .band-place,.band-place+.band-place{padding:4px 0;border:0}
 .band-place+.band-place{border-top:1px solid var(--rule)}
}
@container query (max-width:365px){
 .band-tools.paired{gap:4px}
 .band-tools.paired .band-inputs{gap:3px}
 .band-tools.paired [data-key=band-weekend]{padding-inline:2px}
 .band-tools.paired input{width:clamp(38px,15cqi,47px)}
}
@container query (max-width:278px){
 .band-tools.paired{display:grid;grid-template-columns:1fr auto}
 .band-tools.paired .band-inputs{grid-column:1/-1;justify-content:space-between}
 .band-tools.paired input{width:clamp(39px,22cqi,56px)}
 .band-tools.paired .band-alert{grid-column:1/-1}
 .band-tools.paired .mode[data-key=band-apply]{justify-self:start;border:0}
}
 .band-graph{position:relative;padding-inline-start:44px}
 .band-ordinates{position:absolute;inset:0 auto 0 0;width:39px;color:var(--muted);font-size:11px;text-align:right;font-variant-numeric:tabular-nums}
 .band-ordinates span{position:absolute;inset-inline-end:0;transform:translateY(-50%);white-space:nowrap}
 .band-buckets .band-extent{display:none;text-align:right}
@container query (min-width:575px){
 .band-buckets.cross :is(.band-columns,button){grid-template-columns:minmax(164px,1.72fr) repeat(2,minmax(104px,1fr)) minmax(64px,.64fr);column-gap:12px}
 .band-buckets.cross .band-extent{display:block}
 .band-buckets.cross button .band-extent{white-space:nowrap;font-weight:500}
 .band-buckets.cross .band-columns .band-extent::before{content:"";display:inline-block;width:10px;height:3px;margin:0 5px 3px 0;background:var(--city-color)}
 .band-buckets.cross button+button{border-block-start:1px solid var(--rule)}
}
@container query (min-width:690px){
 .band-inspect{display:grid;grid-template-columns:minmax(200px,.82fr) minmax(0,2fr);align-items:center;border-block-start:1px solid var(--rule);padding-block:9px;margin-top:8px}
 .band-inspect .band-focus{margin:0;padding:0 8px 0 0;border:none;gap:5px 9px}
 .band-inspect .band-readings{border-inline-start:1px solid var(--rule);padding:0 0 0 16px}
 .band-inspect .band-place{grid-template-columns:minmax(0,1fr) auto minmax(51px,29%);gap:4px}
 .band-graph .band-plot svg{height:110px}
}
.band-graph .band-pointer{background:var(--muted)}
 .band-graph .band-pointer i{background:var(--city-color);width:9px;height:9px}
 .band-graph .band-pointer i+i{width:7px;height:7px;border-radius:2px}
.predicate-top.band-heading{gap:2px 14px;justify-content:flex-start;align-items:baseline}
.band-result{font-size:13px;font-weight:580}
.band-buckets{margin-top:5px;max-height:144px;overflow-y:auto}
.band-buckets :where(.band-columns,button){display:grid;align-items:center;grid-template-columns:1fr minmax(58px,auto);gap:4px 10px;line-height:1.45;text-align:left;padding:5px 8px;font-variant-numeric:tabular-nums;font-size:13px;width:100%;border-radius:4px}
.band-buckets.dual :is(.band-columns,button){grid-template-columns:repeat(2,minmax(0,1fr)) minmax(58px,auto)}
.band-buckets .band-columns{position:sticky;z-index:1;top:0;font-size:12px;background:var(--paper);color:var(--muted);padding-block:3px}
.band-buckets button{min-height:31px;border-left:3px solid transparent;padding-left:5px}
.band-buckets button[aria-current=true]{background:var(--wash);color:var(--action);border-left-color:currentColor;font-weight:600}
.band-buckets .points{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.band-rule{font-size:12px;line-height:1.55;color:var(--muted);margin-top:2px}
.band-buckets button span{white-space:normal;text-wrap:pretty}
.band-buckets button i{display:none;color:var(--muted);font-style:normal;font-size:12px}
.band-key{padding-top:3px;border-top:1px solid var(--rule);color:var(--muted);font-size:12px;gap:3px 12px}
.band-key span{display:inline-flex;align-items:center;gap:5px}
.band-key span::before{content:'';display:block;background:var(--key);width:11px;height:8px;border-radius:2px}
.band-key span.line::before{height:2px}
.band-focus{gap:3px 12px;margin:9px 0 5px;padding-top:8px;border-top:1px solid var(--rule);font-size:13px;font-variant-numeric:tabular-nums}
.band-focus strong{font-size:14px;font-weight:620}
.band-focus [data-pass=true]{color:var(--action)}
.band-focus .clock-pair{display:flex;align-items:baseline;gap:2px 12px;flex-wrap:wrap}
.band-plot{position:relative;cursor:crosshair;margin:4px 0 0;color:var(--sherlock-text)}
.band-plot svg{display:block;width:100%;height:88px;touch-action:pan-y}
.band-pointer{position:absolute;inset-block:1px 0;width:1px;background:currentColor;pointer-events:none;transform:translateX(-.5px)}
.band-pointer i{position:absolute;left:50%;transform:translate(-50%,-50%);width:8px;height:8px;border:1.5px solid var(--paper);border-radius:50%;background:currentColor}
.band-scale{justify-content:space-between;font-size:12px;font-variant-numeric:tabular-nums;color:var(--muted);padding:3px 0 5px;gap:1px 8px}
.band-note{font-size:12px;color:var(--muted);line-height:1.55}
.band-heading .hint{font-size:12px}
@container query (max-width:536px){
 .band-buckets.dual .band-columns{display:none}
 .band-buckets.dual :is(.band-columns,button){grid-template-columns:minmax(0,1fr) auto;gap:2px 6px}
 .band-buckets.dual button i{display:inline;margin-right:6px;color:inherit;font-weight:400}
 .band-buckets.dual .points{grid-area:1/2/3/3}
 .band-inputs input{width:55px}
 .band-scale span.inner{display:none}
 .band-focus{gap:3px 8px}
}
@container query (max-width:368px){
 .band-inputs label{gap:3px}
 .band-tools,.band-inputs{gap:4px 6px}
 .band-inputs input{width:45px;appearance:textfield;padding-inline:3px}
 .band-inputs input::-webkit-inner-spin-button{appearance:none}
 .band-tools .mode{padding-inline:4px}
 .band-tools [data-key=where-edit]{font-size:0}
 .band-tools [data-key=where-edit]::after{content:'条件';font-size:12px}
 .band-buckets.dual button{font-size:12px;padding-inline:3px}
 .band-focus .clock-pair{gap:2px 8px;font-size:12px}
 .band-plot svg{height:73px}
}
@container query (max-width:269px){
 .band-inputs{flex:1 1 100%}
 .band-inputs input{width:53px}
 .band-tools .mode[data-key=band-apply]{border:1px solid var(--rule)}
 .band-tools [data-key=where-edit]::after{content:'全部条件'}
 .band-buckets.dual :is(.band-columns,button){grid-template-columns:minmax(0,1fr)}
 .band-buckets.dual .points{grid-area:3/1;text-align:left}
 .band-buckets.dual .points::before{content:'可出发 · '}
 .band-buckets button i{margin-right:4px}
}
`

// Render an explicit lower and upper bound on one physical measurement
// only once. A dry next hour may constrain a candidate, but a point
// temperature does not certify the whole interval until the next point.
export function drawTemperatureBand(p,head,options,clock){
 const {result:{rows:all,status,weatherPair:pair},any,labels,focused,zone,city,btn,named,el,vec,
  exact,pigment,verdict,jump,navigate,edit,setLimits}=options
 const basis=pair?.basis
 const qualifier=basis==='max'?'较高值':'较低值'
 const rows=pair?all.slice(0,all.length/2):all
 if(any||rows.length<2||rows.length>3||rows.some(row=>row.other))return
 const temp=rows.filter(row=>row.a.key[0]==='气温'&&row.a.unit==='°C')
 const low=temp.find(row=>['gte','gt'].includes(row.op))
 const high=temp.find(row=>['lte','lt'].includes(row.op))
 const dry=rows.find(r=>r.a.key[0]==='下一小时降水量'&&r.a.unit==='mm'&&r.op==='eq'&&r.b[0]===0)
 if(!low||!high||low.a.key[2]!==high.a.key[2]||low.b[0]>high.b[0]||
    (rows.length===3&&(!dry||dry.a.key[2]!==low.a.key[2])))return
 const {runs,adjacent}=clock
 const n=labels.length,values=low.a.values
 const tools=el(p,'div','band-tools')
 p.insertBefore(tools,head)
 const inputs=el(tools,'div','band-inputs')
 inputs.setAttribute('role','group')
 inputs.setAttribute('aria-label','调节气温范围，单位摄氏度')
 const box=(name,row,key)=>{
  const tag=el(inputs,'label')
  const inclusive=row.op==='gte'||row.op==='lte'
  if(row===high)el(tag,'span','',inclusive?'≤':'<')
  const control=named(el(tag,'input'),'气温'+name+'，摄氏度，'+(inclusive?'包含边界':'不含边界'))
  if(row===low)el(tag,'span','',inclusive?'≤':'<')
  control.dataset.key=key
  control.type='number'
  control.step='any'
  control.value=String(row.b[0])
  control.addEventListener('input',check)
  control.addEventListener('keydown',e=>{
   if(e.key==='Enter'){e.preventDefault();apply()}
   if(e.key==='Escape'){e.preventDefault();reset()}
  })
  return control
 }
 const min=box('下限',low,'band-low')
 el(inputs,'span','',basis?qualifier:'气温')
 const max=box('上限',high,'band-high')
 el(inputs,'span','hint','°C')
 const save=named(btn(tools,'mode','应用',apply,'band-apply'),'应用气温范围')
 save.disabled=true
 let weekend
 if(pair){
  tools.classList.add('paired')
  if(basis)tools.classList.add('joint-temperature')
  weekend=named(btn(tools,'mode','只看周末',()=>options.toggleWeekend(),'band-weekend'),basis?'只看周末时点':'只看周末出发时点')
  weekend.setAttribute('aria-pressed',String(pair.weekendsOnly))
 }else named(btn(tools,'mode','全部条件',edit,'where-edit'),'查看和调整全部条件')
 const alert=el(tools,'div','band-alert')
 alert.setAttribute('role','alert')
 function reset(){
  min.value=String(low.b[0])
  max.value=String(high.b[0])
  check()
 }
 function check(){
  const a=min.valueAsNumber,b=max.valueAsNumber
  const bad=[a,b].some(v=>!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER)
  const empty=a>b||a===b&&(low.op==='gt'||high.op==='lt')
  alert.textContent=bad?'请填写完整的温度范围。':empty?'上下限没有交集，请调整后再应用。':''
  for(const box of [min,max])box.setAttribute('aria-invalid',String(bad||empty))
  save.disabled=bad||empty||a===low.b[0]&&b===high.b[0]
  if(weekend)weekend.disabled=bad||empty||!save.disabled
  save.toggleAttribute('data-dirty',!save.disabled)
  return !save.disabled
 }
 function apply(){
  if(check())setLimits([[rows.indexOf(low),min.valueAsNumber],[rows.indexOf(high),max.valueAsNumber]],'band-low')
 }
 head.classList.add('band-heading')
 head.firstElementChild.setAttribute('role','status')
 const best=runs.reduce((top,next)=>next.length>top.length?next:top,[])
 const prefix=zone==='北京时间'&&!pair?'北京':zone
 const message=best.length?runs.length+' 组 · '+(best.length>1?'最长连续 '+best.length+' 个整点':'均为单个整点'):
   status.includes(null)?'没有确认符合的时点，部分预报缺测':'没有时点同时满足条件'
 el(head,'span','band-result',message)
 const local=city?.ticks
 const fold=local&&new Set(local.map(t=>t.slice(17))).size>1
 const weekday=i=>'周'+'日一二三四五六'[new Date(labels[i].slice(0,10)).getUTCDay()]
 const brief=(series,i,full)=>pair&&full?series[i].slice(5,10)+' '+weekday(i)+' '+series[i].slice(11,16):
   series[i].slice(full?5:11,16)+(series===local&&fold?' '+series[i].slice(17):'')
 const range=(values,i,j)=>brief(values,i,true)+(i===j?'':' – '+brief(values,j,values[i].slice(0,10)!==values[j].slice(0,10)))
 const other=pair&&all[rows.length+rows.indexOf(low)]
 const forecasts=pair?[{t:low,r:dry,color:pigment(2)},{t:other,r:dry&&all[rows.length+rows.indexOf(dry)],color:pigment(0)}]:
  [{t:low,r:dry,color:pigment(2)}]
 const extent=(items,unit)=>{
  const nums=items.filter(Number.isFinite)
  if(!nums.length)return '缺测'
  const a=Math.min(...nums),b=Math.max(...nums)
  return (a===b?'':a+' – ')+exact(b,unit)
 }
 if(basis){
  const lower=(low.op==='gt'?'高于 ':'不低于 ')+exact(low.b[0],'°C')
  const upper=(high.op==='lt'?'低于 ':'不超过 ')+exact(high.b[0],'°C')
  el(p,'div','band-rule',basis==='max'?'两地都'+upper+'，至少一地'+lower+'。':'两地都'+lower+'，至少一地'+upper+'。')
  if(!runs.length&&!pair.weekendsOnly&&!status.includes(null)){
   const checks=values.map((v,i)=>[v,other.a.values[i]])
    .filter(pair=>pair.every(Number.isFinite)).map(pair=>basis==='max'?Math.max(...pair):Math.min(...pair))
   if(checks.length===n){
    const highest=Math.max(...checks),lowest=Math.min(...checks)
    const short=low.b[0]-highest,over=lowest-high.b[0]
    const gap=short>0?'距下限还差 '+exact(Number(short.toFixed(2)),'°C'):over>0?'高于上限 '+exact(Number(over.toFixed(2)),'°C'):''
    if(gap)el(p,'div','band-gap','逐时'+qualifier+'为 '+extent(checks,'°C')+'，'+gap+'。')
   }
  }
 }
 if(runs.length){
  if(!basis)el(p,'div','band-rule',pair?'两地气温同时在范围内，随后一小时降水均为 0 mm。':dry?'按出发整点的气温和随后一小时降水筛选，含首尾。':'按整点气温筛选，含首尾。')
  const groups=el(p,'div','band-buckets'+(city?' dual':''))
  groups.setAttribute('role','group')
  groups.setAttribute('aria-label',basis?'连续符合的预报时点':'连续符合的出发时点')
  const header=el(groups,'div','band-columns')
  if(city)el(header,'span','',city.name+'当地时间'+(fold?'':' · '+local[0].slice(17)))
  el(header,'span','',zone)
  if(pair&&!city){
   groups.classList.add('cross')
   for(const {t,color}of forecasts)
    el(header,'span','band-extent',t.a.key[2]+'气温').style.setProperty('--city-color',color)
  }
  el(header,'span','points','符合整点')
  for(const run of runs){
   const i=run[0],j=run.at(-1)
   const b=btn(groups,'','',()=>jump(i),run===best?'hour-first':'hour-run-'+i)
   const add=(name,series)=>{
    const s=el(b,'span')
    if(city)el(s,'i','',name)
    s.append(range(series,i,j))
   }
   if(city)add(city.name,local)
   add(prefix,labels)
   const thermal=[]
   if(pair&&!city)for(const {t}of forecasts){
    const text=extent(run.map(hour=>t.a.values[hour]),'°C')
    el(b,'span','band-extent',text)
    thermal.push(t.a.key[2]+'气温 '+text)
   }
   if(thermal.length)b.title=thermal.join('，')
   el(b,'span','points',run.length+' 个整点')
   b.setAttribute('aria-current',String(run.includes(focused)))
   named(b,(city?city.name+' '+range(local,i,j)+'，':'')+zone+' '+range(labels,i,j)+'，'+run.length+' 个整点，包含首尾'+(thermal.length?'，'+b.title:''))
   if(run.includes(focused)&&groups.scrollHeight>groups.clientHeight)
    groups.scrollTop=b.offsetTop-header.offsetHeight-groups.offsetTop
  }
 }

 const inspection=pair?el(p,'div','band-inspect'):p
 const focus=el(inspection,'div','band-focus')
 const times=el(focus,'div','clock-pair')
 const there=city&&el(times,'span'),here=el(times,'span')
 const measures=el(focus,'strong')
 const readings=pair&&el(inspection,'div',basis?'band-readings temperature-only':'band-readings')
 if(pair)for(const line of forecasts){
  const item=el(readings,'div','band-place')
  item.style.setProperty('--city-color',line.color)
  el(item,'span','place-name',line.t.a.key[2])
  line.degrees=el(item,'b')
  if(line.r)line.amount=el(item,'span','rain')
 }
 const legend=el(p,'div','band-key')
 const ink=pigment(2),wet=pigment(0)
 const key=(style,color,text)=>el(legend,'span',style,text).style.setProperty('--key',color)
 if(!pair)key('line',ink,'气温 '+extent(values,'°C'))
 key('','color-mix(in srgb,'+ink+' 23%,var(--paper))','设定范围')
 if(pair){
  key('','var(--action)','符合时点')
  if(dry&&forecasts.some(f=>f.r.a.values.some(v=>v>0)))el(legend,'span','rain-mark','柱高表示降水量')
 }else if(dry)key('',wet,'随后一小时降水 '+extent(dry.a.values,'mm'))
 const graph=pair?el(p,'div','band-graph'):p
 const lane=el(graph,'div','band-plot')
 lane.setAttribute('role','slider')
 lane.tabIndex=0
 lane.dataset.key='band-plot'
 named(lane,'查看预报时点，可用左右方向键切换')
 lane.onkeydown=navigate
 lane.setAttribute('aria-valuemin','1')
 lane.setAttribute('aria-valuemax',String(n))
 lane.setAttribute('aria-valuenow',String(focused+1))
 const width=760,step=width/n,x=i=>(i+.5)*step
 const svg=vec(lane,'svg',{viewBox:'0 0 760 100',preserveAspectRatio:'none','aria-hidden':true})
 const seen=forecasts.flatMap(f=>f.t.a.values.filter(Number.isFinite))
 // Keep the observations legible, even with an outlying user limit.
 const highPoint=seen.length?Math.max(...seen):high.b[0],lowPoint=seen.length?Math.min(...seen):low.b[0]
 const padding=Math.max(2,(highPoint-lowPoint)*.6)
 const bottom=Math.max(lowPoint-padding,Math.min(low.b[0],lowPoint))
 const top=Math.min(highPoint+padding,Math.max(high.b[0],highPoint))
 const y=v=>top===bottom?38:6+62*(top-v)/(top-bottom)
 const lines={'vector-effect':'non-scaling-stroke',fill:'none'}
 const line=(a,b,c,d,color,extra={})=>vec(svg,'line',{x1:a,y1:b,x2:c,y2:d,stroke:color,...lines,...extra})
 if(pair){
  const axis=el(graph,'div','band-ordinates')
  axis.setAttribute('aria-hidden','true')
  // Prefer the actual threshold over a rounded midpoint beside its
  // dashed line. Keep enough vertical space for axes in short plots.
  const ticks=top===bottom?[top]:[top,bottom]
  for(const v of [low.b[0],high.b[0],(top+bottom)/2])
   if(v>bottom&&v<top&&ticks.every(t=>Math.abs(y(t)-y(v))>=25))ticks.push(v)
  ticks.sort((a,b)=>b-a)
  for(const v of ticks){
   const label=el(axis,'span','',Number(v.toFixed(1))+'°')
   label.style.top=y(v)+'%'
   line(0,y(v),width,y(v),'var(--rule)')
  }
 }
 const from=y(Math.min(high.b[0],top)),to=y(Math.max(low.b[0],bottom))
 if(to>=from)vec(svg,'rect',{x:0,width,y:from,height:Math.max(1,to-from),fill:ink,opacity:.105})
 for(const value of [low.b[0],high.b[0]])if(value>=bottom&&value<=top)line(0,y(value),width,y(value),ink,{'stroke-dasharray':'3 4',opacity:.6})
 const maxRain=dry?Math.max(0,...forecasts.flatMap(f=>f.r.a.values.filter(Number.isFinite))):0
 for(let i=0;i<n;i++){
  if(i&&labels[i-1].slice(0,10)!==labels[i].slice(0,10))
   line(i*step,1,i*step,100,'var(--muted)',{opacity:.48})
  forecasts.forEach(({t,r,color},j)=>{
   const values=t.a.values,v=values[i],rain=r?.a.values[i]
   if(i&&Number.isFinite(v)&&Number.isFinite(values[i-1])&&adjacent(i-1,i))
    line(x(i-1),y(values[i-1]),x(i),y(v),color,{'stroke-width':pair?1.65:2})
   if(Number.isFinite(v))
    vec(svg,'circle',{cx:x(i),cy:y(v),r:pair?1.55:2.2,fill:status[i]?'var(--paper)':color,stroke:color,'vector-effect':'non-scaling-stroke'})
   if(rain>0){
    const h=Math.max(2,16*rain/maxRain),w=step/forecasts.length
    vec(svg,'rect',{x:i*step+w*j+1,y:87-h,width:Math.max(1,w-2),height:h,rx:1.5,fill:pair?color:wet})
   }
  })
  vec(svg,'rect',{x:i*step+.8,y:92,width:step-1.6,height:7,rx:2,'data-hit':String(status[i]),
   fill:status[i]?'var(--action)':status[i]===null?'none':'var(--rule)'})
  if(status[i]===null)line(x(i)-3,99,x(i)+3,92,'var(--muted)')
 }
 const point=el(lane,'span','band-pointer')
 for(const f of forecasts){
  f.dot=el(point,'i')
  f.dot.style.setProperty('--city-color',f.color)
 }
 const scale=el(p,'div','band-scale')
 el(scale,'span','',(pair?'':prefix+' ')+labels[0].slice(5))
 if(n>=14)el(scale,'span','inner',labels[Math.floor(n/2)].slice(5))
 el(scale,'span','',labels.at(-1).slice(5))
 function show(i){
  const v=values[i],rain=dry?.a.values[i]
  if(there)there.textContent=city.name+' '+brief(local,i,true)
  here.textContent=prefix+' '+brief(labels,i,true)
  times.title=(local?local[i]+' · ':'')+zone+' '+labels[i]
  if(pair){
   for(const f of forecasts){
    f.degrees.textContent=exact(f.t.a.values[i],'°C')
    if(f.r)f.amount.textContent=exact(f.r.a.values[i],'mm')
   }
   const weekdayOnly=pair.weekendsOnly&&![0,6].includes(new Date(labels[i].slice(0,10)).getUTCDay())
   measures.textContent=weekdayOnly?'非周末':verdict(status[i])
  }else measures.textContent=exact(v,'°C')+(dry?'  ·  '+exact(rain,'mm'):'')+'  ·  '+verdict(status[i])
  measures.dataset.pass=String(status[i])
  if(i===focused)lane.setAttribute('aria-valuetext',[times.title,measures.textContent,
   ...pair?forecasts.map(f=>f.t.a.key[2]+' '+f.degrees.textContent+(f.amount?' '+f.amount.textContent:'')):[]].join(' · '))
  point.style.left=x(i)/width*100+'%'
  for(const f of forecasts){
   const sample=f.t.a.values[i]
   f.dot.hidden=!Number.isFinite(sample)
   if(!f.dot.hidden)f.dot.style.top=y(sample)+'%'
  }
 }
 const at=e=>{
  const rect=lane.getBoundingClientRect()
  return Math.max(0,Math.min(n-1,Math.floor((e.clientX-rect.left)*n/rect.width)))
 }
 show(focused)
 lane.addEventListener('pointermove',e=>show(at(e)))
 lane.addEventListener('pointerleave',()=>show(focused))
 lane.addEventListener('click',e=>jump(at(e)))
  const detail=basis?'市区代表点预报 · 按同一整点对照，底部色条标记符合时点。':pair?'按出发整点判断。两个整点之间的气温可能变化。':
   '底部色条标记符合的时点。'+(dry?'仅计随后一小时降水为 0 mm 的时点。':'仅按各时点气温判定。')
  el(p,'div','band-note',detail+
   (status.includes(null)?'斜线表示缺测。':''))
 return true
}
