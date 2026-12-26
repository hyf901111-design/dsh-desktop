import { datedView } from './dated-measurements.js'
import { tableReaderControls, installTableReader } from './source-table-reader.js'

// The saved artifact is still the full-width, sortable market table.
// Recognise only the exact provider schemas in the trusted table renderer.
export function enhanceDatedTable(html){
 if(typeof html!=='string'||!html.includes('data-sherlock-market="table"')||!html.includes('data-table-reader')||
    html.includes('data-period-reader')||html.includes('data-layout-profile=')||
    !html.includes('class="terminal-table-toolbar"'))return html
 const encoded=html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/u)?.[1]
 if(!encoded||encoded.length>512000)return html
 let model
 try{model=JSON.parse(encoded)}catch{return html}
 if(model?.templateId!=='market.table'||model.version!=='21m-20260923-v1'||model.reading||
    model.data?.version!==1||model.data.exploration)return html
 const plan=datedView(model.data)
 if(!plan)return html
 return installTableReader(html,encoded,plan,mount,tableReaderControls+style)
}

// Serialized into the isolated preview. Keep the original table, row links,
// saved interaction paths and publication note intact when switching tabs.
function mount(plan,style){
 const body=document.body
 const table=body.querySelector(':scope > .market-table-wrap table')
 if(!table||!body.querySelector(':scope > .terminal-table-toolbar')||body.hasAttribute('data-period-view')||
    body.querySelector('[data-reading-composition]'))return
 const {rows,rowLinks}=JSON.parse(document.getElementById('sherlock-template-data').textContent).data
 const original=Array.from(table.querySelectorAll('tbody tr'))
 if(original.length!==rows.length||original.some((tr,i)=>
    tr.cells.length!==rows[i].length||Array.from(tr.cells).some((td,j)=>td.textContent!==String(rows[i][j]))||
    tr.cells[0].querySelector('a')?.getAttribute('href')!==rowLinks?.[i]))return
 const host=document.createElement('section')
 host.dataset.periodReader=''
 host.dataset.datedReader=plan.kind
 host.dataset.workbenchViewKey='publication-'+plan.kind
 const root=host.attachShadow({mode:'open'})
 function el(parent,tag,cls,value){
  const child=document.createElement(tag)
  if(cls)child.className=cls
  if(value!==undefined)child.textContent=String(value)
  parent.append(child)
  return child
 }
 function attr(el,attrs){
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v))
  return el
 }
 function short(date){return date.slice(5).replace('-','/')}
 const curve=plan.kind==='curve'
 const limited=!curve&&plan.limit>0
 const choices=curve?['曲线','日变动','原表']:limited?['稳定版','仅看超期','原表']:['稳定版','原表']
 const last=choices.length-1
 let active=0
 el(root,'style','',style)
 const bar=el(root,'div','bar')
 const views=attr(el(bar,'div','views'),{role:'tablist','aria-label':curve?'收益率视图':'版本视图'})
 const tabs=choices.map((label,i)=>{
  const button=attr(el(views,'button','',label),{type:'button',role:'tab',...(i===last?{}:{'aria-controls':'analytical'})})
  button.addEventListener('click',()=>select(i))
  button.addEventListener('keydown',e=>{
   const n={ArrowLeft:(i+last)%choices.length,ArrowRight:(i+1)%choices.length,Home:0,End:last}[e.key]
   if(!Number.isInteger(n))return
   e.preventDefault();select(n);tabs[n].focus()
  })
  return button
 })
 const date=el(bar,'div','time')
 const calendar=curve?plan.a+' → '+plan.b:plan.today+' '+plan.zone
 date.title=calendar
 el(date,'span','long',calendar)
 const sameYear=curve&&plan.a.slice(0,4)===plan.b.slice(0,4)
 el(date,'span','short',sameYear?plan.a.slice(0,4)+' · '+short(plan.a)+' → '+short(plan.b):calendar)
 el(date,'span','tiny',sameYear?short(plan.a)+' → '+short(plan.b):calendar)
 const panel=attr(el(root,'div','panel'),{id:'analytical',role:'tabpanel'})
 const detail=curve?yieldCurve():versions()
 function save(notify){
  host.dataset.workbenchChartView=JSON.stringify({view:active,...detail.read()})
  if(notify)host.dispatchEvent(new Event('input',{bubbles:true}))
 }
 function select(i,notify=true){
  active=i
  panel.hidden=active===last
  tabs.forEach((t,j)=>{
   t.tabIndex=i===j?0:-1
   attr(t,{'aria-selected':i===j})
  })
  body.dataset.periodView=panel.hidden?'source':'values'
  if(!panel.hidden){
   attr(panel,{'aria-label':choices[i]})
   detail.paint()
  }
  save(notify)
 }
 host.addEventListener('sherlock-chart-restore',event=>{
  const state=event.detail
  if(event.target!==host||!Number.isInteger(state?.view)||state.view<0||state.view>last)return
  detail.restore(state);select(state.view,false)
 })
 body.append(host)
 select(0,false)

 function versions(){
  let days=plan.limit
  let threshold,summary,reset
  if(limited){
   const filter=el(panel,'div','filter')
   const label=el(filter,'label','','超过')
   threshold=attr(el(label,'input'),{type:'number',min:1,max:3650,step:1,'aria-label':'未发布天数上限'})
   label.append('天未发布')
   threshold.addEventListener('change',()=>{
    if(valid(threshold.valueAsNumber)){
     days=threshold.valueAsNumber
     paint();save(true)
    }else threshold.value=String(days)
   })
   threshold.addEventListener('keydown',e=>{
    if(e.key==='Escape')threshold.value=String(days)
    if(e.key==='Enter'){e.preventDefault();threshold.blur()}
   })
   reset=attr(el(filter,'button','reset','还原'),{type:'button',title:'恢复到 '+plan.limit+' 天'})
   reset.addEventListener('click',()=>{days=plan.limit;paint();save(true);threshold.focus()})
   summary=attr(el(filter,'span','count'),{role:'status'})
  }
  const list=el(panel,'div','releases')
  // Fixed scale across filters. A single release (or identical ages)
  // needs no comparison graphic, and numeric ages remain visible at all widths.
  const ages=rows.map(row=>row[3])
  const max=Math.max(...ages)
  const compare=max>Math.min(...ages)
  if(compare)list.classList.add('compare')
  const heading=el(list,'div','release heading')
  for(const label of ['仓库','版本','发布时间'])el(heading,'span','',label)
  if(compare){
   const axis=attr(el(heading,'div','scale'),{'aria-hidden':true})
   el(axis,'span','','0')
   el(axis,'span','',max+' 天')
  }
  el(heading,'span','','距今')
  const entries=rows.map(([name,tag,time,age],i)=>{
   const row=el(list,'div','release')
   const [owner,project]=name.split('/')
   const repo=el(row,'div','repo')
   el(repo,'b','',project)
   el(repo,'span','sub',owner)
   const link=attr(el(row,'a','tag',tag),{href:rowLinks[i],target:'_blank',rel:'noopener noreferrer',
     title:'打开 '+name+' 的 Release','aria-label':name+' · '+tag+' 发布页'})
   el(link,'span','arrow','↗')
   const published=el(row,'div','published')
   el(published,'time','date',time.slice(0,10))
   el(published,'span','sub',time.slice(11))
   if(compare){
    const track=attr(el(row,'div','progress'),{'aria-hidden':true})
    track.style.setProperty('--mark',100*age/max+'%')
   }
   const since=el(row,'div','age')
   el(since,'b','',age+' 天')
   const status=el(since,'span','sub')
   return {row,status,age}
  })
  const empty=el(list,'div','empty')
  const coverage=el(panel,'div','coverage')
  coverage.textContent='取各仓库前 5 条发布中最新的正式数字版本，天数按自然日计算。'
  function valid(n){return Number.isInteger(n)&&n>0&&n<=3650}
  function paint(){
   let n=0
   const only=limited&&active===1
   list.classList.toggle('has-limit',limited&&compare&&days<max)
   if(compare)list.style.setProperty('--cut',Math.min(100,100*days/max)+'%')
   for(const {age,row,status} of entries){
    const over=limited&&age>days
    if(over)n++
    row.hidden=only&&!over
    row.classList.toggle('over',over)
    status.textContent=over?'超出 '+(age-days)+' 天':''
   }
   if(limited){
    threshold.value=String(days)
    reset.hidden=days===plan.limit
    summary.textContent=n+' / '+rows.length+' 超期'
   }
   empty.hidden=!only||n>0
   if(!empty.hidden)empty.textContent=rows.length+' 个仓库的稳定版均未超过 '+days+' 天'
   heading.hidden=!empty.hidden
  }
  return {paint,read:()=>limited?{days}:{},restore:s=>{if(limited&&valid(s.days))days=s.days}}
 }

 function yieldCurve(){
  const xi=rows.findIndex(r=>r[0]==='2年'),yi=rows.findIndex(r=>r[0]==='10年')
  const bp=v=>Math.round(v*100)
  const spread=j=>bp(rows[yi][j])-bp(rows[xi][j])
  const change=spread(2)-spread(1)
  const signed=n=>n>0?'+'+n:String(n)
  const percent=value=>value.toFixed(2)+'%'
  const tone=n=>n>0?'up':n<0?'down':''
  const metrics=el(panel,'div','metrics')
  function cell(label,amount,delta,n){
   const box=el(metrics,'div','metric')
   el(box,'span','label',label)
   el(box,'b','value',amount)
   el(box,'span','delta '+tone(n),delta)
   return box
  }
  const direction=change===0?'持平':(change>0?'走阔 ':'收窄 ')+Math.abs(change)+' 基点'
  const answer=cell('10 年 − 2 年',spread(2)+' 基点',direction,change)
  answer.title=plan.a+' 为 '+spread(1)+' 基点，'+plan.b+' 为 '+spread(2)+' 基点'
  for(const index of [xi,yi]){
   const [name,,value,diff]=rows[index]
   cell(name.slice(0,-1)+' 年收益率',percent(value),signed(diff)+' 基点',diff)
  }
  const top=el(panel,'div','legend')
  const unit=el(top,'span')
  const past=el(top,'span','past',short(plan.a))
  const present=el(top,'span','present',short(plan.b))
  const chart=attr(el(panel,'div','plot'),{tabindex:0,role:'slider','aria-label':'选择期限，方向键逐项查看',
   'aria-valuemin':1,'aria-valuemax':rows.length})
  const graph=document.createElementNS('http://www.w3.org/2000/svg','svg')
  chart.append(attr(graph,{'aria-hidden':'true'}))
  const detail=el(panel,'div','detail')
  el(detail,'span','locator','查期限')
  const pick=attr(el(detail,'select'),{'aria-label':'定位期限'})
  rows.forEach(([name],i)=>{el(pick,'option','',name).value=String(i)})
  const values=el(detail,'div','pair')
  el(values,'span','stamp',short(plan.a))
  const start=el(values,'span')
  el(values,'span','arrow','→')
  el(values,'span','stamp',short(plan.b))
  const end=el(values,'b')
  const movement=el(detail,'b','movement')
  let selected=yi,focusLayer,geometry
  function inspect(i){
   const [name,previous,current,diff]=rows[i]
   pick.value=String(i)
   start.textContent=percent(previous)
   end.textContent=percent(current)
   movement.textContent=signed(diff)+' 基点'
   movement.className='movement '+tone(diff)
   attr(chart,{'aria-valuenow':i+1,'aria-valuetext':name+'，'+plan.a+' '+start.textContent+'，'+plan.b+' '+end.textContent+'，'+movement.textContent})
   if(!geometry)return
   const {x,y,base}=geometry
   const level=active?diff:bp(current)
   focusLayer.replaceChildren()
   svg('line',{x1:x(i),y1:3,x2:x(i),y2:base,class:'guide'},null,focusLayer)
   if(active){
    svg('rect',{x:x(i)-6,y:Math.min(y(diff),y(0))-2,width:12,height:Math.abs(y(diff)-y(0))+4,class:'rim'},null,focusLayer)
   }else{
    svg('circle',{cx:x(i),cy:y(bp(previous)),r:6,class:'old'},null,focusLayer)
   }
   svg('circle',{cx:x(i),cy:y(level),r:4,class:'point'},null,focusLayer)
  }
  function choose(i){
   if(!Number.isInteger(i)||i<0||i>=rows.length)return
   selected=i
   inspect(i);save(true)
  }
  function svg(tag,attrs,text,parent=graph){
   const node=attr(document.createElementNS('http://www.w3.org/2000/svg',tag),attrs)
   if(text!=null)node.textContent=String(text)
   parent.append(node)
   return node
  }
  function draw(){
   const w=chart.clientWidth,h=chart.clientHeight
   if(!w||!h||active===last)return
   graph.replaceChildren()
   attr(graph,{viewBox:'0 0 '+w+' '+h})
   const diff=active===1
   const levels=rows.flatMap(r=>diff?[0,r[3]]:[bp(r[1]),bp(r[2])])
   const extent=Math.max(...levels)-Math.min(...levels)
   const minStep=Math.max(1,extent/5),order=10**Math.floor(Math.log10(minStep))
   const step=[1,2,2.5,5,10].map(n=>Math.ceil(n*order)).find(n=>n>=minStep)
   let lo=Math.floor(Math.min(...levels)/step)*step,hi=Math.ceil(Math.max(...levels)/step)*step
   if(lo===hi){lo-=step;hi+=step}
   const ticks=[]
   for(let i=lo;i<=hi;i+=step)ticks.push(i)
   const label=n=>diff?signed(n):(n/100).toFixed(2)
   const inset=10+Math.max(...ticks.map(v=>label(v).length))*7
   const base=h-25
   const gap=(w-inset-17)/(rows.length-1)
   const x=i=>inset+gap*i,y=v=>base-(v-lo)/(hi-lo)*(base-9)
   geometry={x,y,base}
   for(const n of ticks){
    svg('text',{x:inset-10,y:y(n)+4,'text-anchor':'end'},label(n))
    svg('line',{x1:inset-4,x2:w-5,y1:y(n),y2:y(n),class:n===0?'zero':'grid'})
   }
   // Tenors have unequal durations. Use explicit categorical positions,
   // with compact month labels, no interpolation and no inferred dates.
   const marks=gap>=48?rows.map((_,i)=>i):gap>=22?[0,3,5,7,9,11,13]:gap>=13?[0,4,7,10,13]:[0,7,13]
   rows.forEach(([name],i)=>{
    if(marks.includes(i))svg('text',{x:x(i),y:h-5,'text-anchor':'middle'},name)
   })
   if(diff){
    const width=Math.min(20,gap*.65)
    rows.forEach((r,i)=>{
     const n=r[3]
     if(!n)svg('circle',{cx:x(i),cy:y(0),r:2.2,class:'level'})
     else svg('rect',{x:x(i)-width/2,width,y:Math.min(y(n),y(0)),height:Math.abs(y(n)-y(0)),rx:1.5,class:tone(n)})
    })
   }else{
    for(const j of [1,2]){
     const points=rows.map((r,i)=>[x(i),y(bp(r[j]))])
     svg('polyline',{points:points.map(p=>p.join(',')).join(' '),class:j===1?'before':'after'})
     for(const [cx,cy] of points)svg('circle',{cx,cy,r:j===1?3.5:2.6,class:j===1?'old':'new'})
    }
   }
   focusLayer=svg('g',{})
   inspect(selected)
  }
  function paint(){
   unit.textContent=active?'日变动（基点） · 期限等距':'收益率（%） · 期限等距'
   past.hidden=present.hidden=!!active
   inspect(selected);draw()
  }
  function indexAt(e){
   const px=e.clientX-chart.getBoundingClientRect().left
   const {x}=geometry
   return Math.min(rows.length-1,Math.max(0,Math.round((px-x(0))/(x(1)-x(0)))))
  }
  pick.addEventListener('change',()=>choose(pick.selectedIndex))
  chart.addEventListener('pointermove',e=>{if(geometry&&e.pointerType==='mouse')inspect(indexAt(e))})
  chart.addEventListener('pointerleave',()=>inspect(selected))
  chart.addEventListener('click',e=>{if(geometry)choose(indexAt(e))})
  chart.addEventListener('keydown',e=>{
   const i={ArrowLeft:selected-1,ArrowRight:selected+1,ArrowDown:selected-1,ArrowUp:selected+1,Home:0,End:rows.length-1}[e.key]
   if(Number.isInteger(i)){e.preventDefault();choose(i)}
  })
  new ResizeObserver(draw).observe(chart)
  return {paint,read:()=>({tenor:rows[selected][0]}),restore:s=>{
   const i=rows.findIndex(r=>r[0]===s.tenor)
   selected=i===-1?yi:i
  }}
 }
}

const style=`
 :host{
  --fine:color-mix(in srgb,var(--rule) 75%,transparent);
  --pos:color-mix(in srgb,#008f80 68%,var(--sherlock-text));
  --neg:color-mix(in srgb,#d47a13 74%,var(--sherlock-text))
 }
 .bar{padding-block-end:6px;row-gap:3px}
 .views{margin-left:-5px}
 .time,.sub,.label,.filter,.legend,.heading,.empty{font-size:12px;color:var(--quiet)}
 .time{line-height:20px;white-space:nowrap}
 .short,.tiny{display:none}
 .metrics{display:grid;grid-template-columns:1.1fr repeat(2,1fr);margin-block:13px}
 .metric{align-content:start;padding:0 clamp(8px,3.4cqi,34px);display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px}
 .metric:first-child{padding-left:0}
 .metric:last-child{padding-right:0}
 .metric+.metric{border-left:1px solid var(--rule)}
 .metric>*{white-space:nowrap}
 .metric .label{width:100%}
 .value{font-size:clamp(16px,3.3cqi,21px);line-height:1.35;font-weight:620}
 .delta{font-size:12px}
 .up{color:var(--pos);fill:currentColor}
 .down{color:var(--neg);fill:currentColor}
 .legend{display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--rule);padding-top:9px;margin-bottom:4px}
 .legend>span:first-child{margin-right:auto}
 .past,.present{display:flex;align-items:center;gap:5px}
 .past::before,.present::before{content:"";width:19px;border-top:2px solid var(--ink)}
 .past::before{border-top:2px dashed var(--quiet)}
 .plot{height:clamp(142px,30cqi,202px);cursor:crosshair;touch-action:pan-y}
 svg{display:block;width:100%;height:100%;pointer-events:none}
 svg text{font-size:11px;fill:var(--quiet)}
 polyline,.rim{fill:none;stroke:var(--ink);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
 .grid{stroke:var(--fine)}
 .before,.guide,.zero{stroke:var(--quiet);stroke-dasharray:4 4;stroke-width:1.4}
 .zero{stroke-dasharray:none;stroke-width:1}
 .guide{stroke-width:1;stroke:var(--ink);stroke-dasharray:2 3}
 .rim{stroke-width:1}
 .level{fill:var(--quiet)}
 .old{fill:var(--bg);stroke:var(--quiet);stroke-width:1.4}
 .new,.point{fill:var(--ink)}
 .point{stroke:var(--bg);stroke-width:1.4}
 .detail,.filter{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
 .detail{border-top:1px solid var(--rule);padding-top:6px;margin-top:7px}
 .detail select{appearance:auto;font-weight:600;padding-inline:2px;margin-left:-2px}
 .pair{display:flex;gap:6px;align-items:center;margin-left:auto}
 .pair span{color:var(--quiet)}
 .movement{min-width:5.1em;text-align:right;border-left:1px solid var(--rule);padding-left:8px}
 .pair b,.movement,.releases b{font-weight:600}
 .filter{padding-block:8px;border-bottom:1px solid var(--rule);gap:4px}
 .filter label{display:flex;align-items:center;white-space:nowrap;gap:5px}
 .filter input{width:54px;background:var(--wash);border:0;height:27px;padding:1px 4px;font:inherit;color:var(--sherlock-text);text-align:center;border-radius:4px;font-variant-numeric:tabular-nums}
 .count{margin-left:auto}
 .reset{padding-inline:5px;color:var(--ink)}
 .release{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(70px,1fr) minmax(86px,1fr) minmax(78px,.72fr);
  align-items:center;column-gap:12px;padding:10px 0;overflow-wrap:anywhere}
 .release+.release{border-top:1px solid var(--fine)}
 .release:not(.heading):hover{background:var(--wash)}
 .heading{font-size:11px;padding-block:7px}
 .release .sub{display:block;font-size:11px;margin-top:1px}
 .heading span:nth-child(n+3),.published,.age{text-align:right;white-space:nowrap}
 .over .age,.over .age .sub{color:var(--neg)}
 .tag{color:var(--ink);text-decoration:none;justify-self:start;padding-block:4px}
 .tag:hover{text-decoration:underline;text-underline-offset:3px}
 .tag .arrow{margin-left:3px}
 .progress,.scale{display:none}
 @container detail (min-width:680px){
  .compare .release{column-gap:clamp(14px,2.3cqi,32px);grid-template-columns:minmax(120px,1.25fr) minmax(72px,.7fr) minmax(102px,.82fr) minmax(154px,2.25fr) minmax(82px,.58fr)}
  .scale{display:flex;justify-content:space-between;align-items:center}
  .scale::before{content:"距今天数";order:1;flex:1;margin-inline:7px;text-align:center}
  .scale>span:last-child{order:2}
  .progress{display:block;position:relative;height:5px;background:var(--fine);border-radius:2px}
  .progress::before{content:"";position:absolute;inset:0 auto 0 0;width:var(--mark);background:var(--ink);border-radius:2px}
  .over .progress::before{background:linear-gradient(90deg,var(--ink) var(--cut),var(--neg) var(--cut));width:100%;clip-path:inset(0 calc(100% - var(--mark)) 0 0 round 2px)}
  .has-limit .progress::after{content:"";position:absolute;inset:-5px auto -5px var(--cut);border-left:1px dashed var(--quiet)}
 }
 .empty{padding-block:14px}
 .coverage{font-size:11px;line-height:1.55;color:var(--quiet);padding-top:7px;border-top:1px solid var(--rule)}
 .stamp,.locator{color:var(--quiet);font-size:12px}
 .stamp{margin-left:4px}
 .pair .arrow{margin-inline:4px 0}
 @container detail (max-width:520px){
  .metric .delta{width:100%}
  .stamp,.locator{display:none}
  .pair .arrow{margin-inline:0}
 }
 :is(a,input,.plot):focus-visible{outline:2px solid var(--ink);outline-offset:-1px}
 @container detail (max-width:435px){
  .time .long{display:none}
  .time .short{display:block}
  .heading{display:none}
  .release:not(.heading){grid-template-columns:minmax(0,1fr) auto;row-gap:3px;column-gap:6px}
  .release:nth-child(2){border-top:none}
  .repo{grid-column:1;grid-row:1}
  .repo b{margin-right:6px}
  .repo .sub,.published .sub{display:inline-block}
  .published{grid-row:2;grid-column:1;text-align:left;font-size:11px;color:var(--quiet)}
  .published .sub{margin-left:5px}
  .tag{grid-row:1;grid-column:2;justify-self:end;padding-block:2px}
  .age{grid-row:2;grid-column:2;font-size:12px}
  .age .sub:not(:empty){display:inline-block;margin-left:6px}
 }
 @container detail (max-width:326px){
  .time .short{display:none}
  .time .tiny{display:block}
  .label,.delta,.legend,.time{font-size:11px}
  .views button{padding-inline:5px;min-width:38px}
  .legend{column-gap:7px}
  .past::before,.present::before{width:12px}
  .detail{font-size:12px;column-gap:6px}
  .movement{min-width:4.6em;padding-left:5px}
  .pair{gap:3px}
  .metric{padding-inline:7px}
  .release .age .sub:not(:empty){display:block;margin-left:0}
  .published .sub{display:block;margin-left:0}
 }
 @container detail (max-width:251px){
  .metric{padding-inline:4px}
  .value{font-size:14px}
  .legend{font-size:10.5px}
  .pair{margin-inline-start:auto}
  .views button{font-size:12px;padding-inline:4px}
  .detail select{width:58px}
  .detail{font-size:11px}
  .filter{font-size:11px}
  .filter input{width:46px}
 }
`
