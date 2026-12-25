export const samePeriodStyle=`
.matched-cloud{
 display:grid;grid-template-columns:minmax(236px,1.05fr) minmax(226px,1fr);
 gap:10px clamp(14px,3.5cqi,48px);align-items:center;overflow-wrap:anywhere
}
.matched-plot{margin:auto;width:min(100%,318px)}
.matched-plot svg{display:block;width:100%;overflow:visible;font:12px/1 var(--sherlock-font-sans)}
.matched-plot .matched-dot{cursor:pointer}
.matched-plot .matched-dot:hover,.matched-plot .matched-dot[data-preview]{
 stroke:var(--sherlock-text);stroke-width:2;opacity:1
}
.matched-plot .matched-key{font-weight:670;stroke:var(--paper);stroke-width:4;paint-order:stroke;fill:var(--sherlock-text)}
.matched-legend,.matched-facts,.matched-periods,.matched-insight,.matched-peak,.matched-title{
 display:flex;gap:4px 10px;align-items:center;justify-content:space-between;flex-wrap:wrap
}
.matched-legend,.matched-facts,.matched-periods,.matched-raw{color:var(--muted);font-size:12px}
.matched-legend{justify-content:center;margin-top:2px}
.matched-legend::before{content:'';width:19px;border-top:1px dashed currentColor}
.matched-details{display:grid;align-content:center;gap:11px;margin-right:clamp(0px,2.5cqi,44px)}
.matched-insight{order:-1;align-items:baseline;gap:4px 8px}
.matched-year{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.matched-insight b{font-size:clamp(19px,3.4cqi,26px);line-height:1.2;letter-spacing:-.4px}
.matched-insight strong{font-size:16px}
.matched-insight [data-preview]{color:var(--primary)}
.matched-insight [data-preview]::before{content:'预览 · ';font-size:12px}
.matched-fields{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:6px;align-items:center}
.matched-metric{display:grid;gap:2px;align-self:start;padding-block:5px}
.matched-title{justify-content:start;gap:2px 7px;font-size:12px}
.matched-title>span{color:var(--muted)}
.matched-title>span::before{content:'';display:inline-block;border-radius:50%;width:8px;height:8px;vertical-align:1px;margin-right:4px;background:var(--ink)}
.matched-metric select{width:100%;min-width:0}
.matched-metric strong{font-size:clamp(16px,2.6cqi,22px);font-weight:570}
.matched-fields .square{grid-area:1/2;place-self:center;width:30px;height:30px;color:var(--muted);border:1px solid var(--rule)}
.matched-fields .square svg{width:16px;height:16px}
.matched-peak{background:var(--wash);color:var(--sherlock-text);padding:4px 7px;font-size:12px}
.matched-peak:not([aria-current]){color:var(--primary)}
.matched-peak[aria-current]{box-shadow:inset 0 -2px var(--primary)}
.matched-insight:has([data-preview]) .matched-peak[aria-current]{visibility:hidden}
.matched-facts strong{color:var(--sherlock-text);font-size:14px;font-weight:600;margin-left:5px}
.matched-raw summary{cursor:pointer;width:fit-content}
.matched-raw[open] div{margin-top:3px;user-select:text}
.matched-scrub{padding-top:9px;border-top:1px solid var(--rule)}
.matched-periods{line-height:1.45}
.matched-strip{display:flex;position:relative;cursor:crosshair;isolation:isolate;touch-action:pan-y;align-items:stretch;height:44px;margin:4px 0}
.matched-strip::before{content:'';position:absolute;inset:50% 0 auto;height:1px;background:var(--rule);z-index:-1}
.matched-strip i{position:relative;flex:1;border-radius:2px}
.matched-strip i[aria-current],.matched-strip i[data-preview]{background:var(--wash);outline:1px solid var(--primary);outline-offset:-1px}
.matched-strip i[data-preview]{outline-color:var(--sherlock-text)}
.matched-strip i::before{content:'';position:absolute;inset:var(--y) 8% auto;min-height:1px;height:var(--h);background:var(--paint);border-radius:1.5px}
.matched-strip i[data-gap]::before{inset:calc(50% - 2px) 24% auto;height:5px;background:var(--rule);transform:rotate(-40deg)}
@container(max-width:520px){
 .matched-cloud{grid-template-columns:minmax(0,1fr);gap:6px}
 .matched-details{display:contents}
 .matched-plot{width:min(100%,clamp(214px,56vh,262px))}
 .matched-plot svg{font-size:14px}
 .matched-insight{order:-3}
 .matched-fields{order:-2;gap:8px}
 .matched-fields .matched-metric{padding:0}
 .matched-title{gap:0 4px}
 .matched-facts{order:-1;border-block:1px solid var(--rule);padding-block:2px}
 .matched-legend{margin-top:0}
 .matched-peak{padding:3px 6px}
 .matched-insight strong{font-size:15px}
}
`

// Pair on the source index. Dropping a null from one series before
// zipping would silently match different dates. No lag or interpolation.
export function samePeriod(x,y){
 const points=[]
 for(let i=0;i<x.length;i++){
  const a=x[i],b=y[i]
  if(!Number.isFinite(a)||!Number.isFinite(b)||!Number.isFinite(a-b))continue
  points.push({i,a,b,diff:a-b})
 }
 const count=points.length
 const far=Math.max(...points.map(p=>Math.abs(p.diff)))
 const extrema=points.filter(p=>Math.abs(p.diff)===far)
 // Normalize before the centered sum so the coefficient and chart
 // remain finite for large values. A constant has no correlation.
 let r=null
 if(count>2){
  const factor=Math.max(...points.map(p=>Math.max(Math.abs(p.a),Math.abs(p.b))))
  if(factor>0){
   let xBar=0,yBar=0,xx=0,yy=0,xy=0,n=0
   for(const p of points){
    const a=p.a/factor,b=p.b/factor,dx=a-xBar,dy=b-yBar
    n++
    xBar+=dx/n
    yBar+=dy/n
    xx+=dx*(a-xBar)
    yy+=dy*(b-yBar)
    xy+=dx*(b-yBar)
   }
   const value=xy/(Math.sqrt(xx)*Math.sqrt(yy))
   if(Number.isFinite(value))r=Math.min(1,Math.max(-1,value))
  }
 }
 return {points,extrema,r}
}

// Same metric, same physical scale on both axes, including at narrow
// widths. Do not jitter coincident records. Clicking again cycles dates.
export function drawSamePeriod(p,o,peer,setPeer,samePeriod){
 const {el,vec,btn,named,pick,pigment,choose,withUnit,fmt,navigate,d,s,person,current}=o
 const a=d.series[person],b=d.series[peer],ticks=d.ticks
 const {points,extrema,r}=samePeriod(a.values,b.values)
 const year=ticks.every(t=>/^\d{4}$/u.test(t))
 const grid=el(p,'div','matched-cloud'),plot=el(grid,'div','matched-plot'),read=el(grid,'div','matched-details')
 const labels=d.series.map(q=>q.name)
 const colors=[pigment(person),pigment(peer)]
 const names=el(read,'div','matched-fields')
 const axes=[a,b].map((row,i)=>{
  const box=el(names,labels.length>2?'label':'div','matched-metric')
  box.style.setProperty('--ink',colors[i])
  const title=el(box,'div','matched-title')
  el(title,'span','',i?'Y':'X')
  if(labels.length>2)pick(box,labels,i?peer:person,i?'纵轴':'横轴',i?setPeer:j=>choose(j,current),i?'axis-y':'axis-x')
  else el(title,'b','',row.name)
  return el(box,'strong','')
 })
 const swap=named(btn(names,'square','',()=>choose(peer,current),'matched-swap'),'互换横轴和纵轴')
 const mark=vec(swap,'svg',{viewBox:'0 0 20 20',fill:'none','aria-hidden':true})
 vec(mark,'path',{d:'M2 6h15l-4-4M18 14H3l4 4',stroke:'currentColor','stroke-width':1.6,'stroke-linejoin':'round','stroke-linecap':'round'})
 const insight=el(read,'div','matched-insight')
 const title=el(insight,'div','matched-year'),date=el(title,'b'),caption=el(insight,'span')
 const winner=el(caption,'span'),distance=el(caption,'strong')
 const facts=el(read,'div','matched-facts')
 const value=el(facts,'span','','同期相关系数')
 el(value,'strong','',r===null?'—':r.toFixed(3))
 value.title='Pearson r，按区间内两项都有值的同期记录计算。至少三期且两项都有变化才可计算。相关性不代表因果。'
 el(facts,'span','',points.length+' / '+ticks.length+(year?' 年':' 期')+' 可配对')
 const jump=el(title,'div','matched-jumps')
 if(extrema.length&&extrema[0].diff!==0){
  const pos=extrema.findIndex(q=>q.i===current)
  const next=extrema[(pos+1)%extrema.length]
  const here=pos>=0&&extrema.length===1
  const text=here?'差距最大':(extrema.length>1?'并列最大':'最大差距')+' '+ticks[next.i]+' ↗'
  const hit=btn(jump,'matched-peak',text,()=>{
   if(here)plot.querySelector('svg')?.focus()
   else choose(person,next.i)
  },'matched-far')
  named(hit,'离等值线最远 · '+(extrema.length>1?'依次定位 · ':'')+extrema.map(z=>ticks[z.i]).join('、'))
  if(here)hit.setAttribute('aria-current','true')
 }else if(extrema.length){
  el(jump,'span','hint','各可配对时点的两项数值相同')
 }
 const raw=el(read,'details','matched-raw')
 el(raw,'summary','','查看两项原数')
 const lines=[el(raw,'div'),el(raw,'div')]
 const exact=v=>Number.isFinite(v)?String(v)+(s.unit?' '+s.unit:''):'缺测'
 const legend=el(plot,'div','matched-legend','虚线上方 '+b.name+' 高，下方 '+a.name+' 高')
 legend.title='虚线上两项数值相等'
 const dots=new Map(),bars=[]
 let hovering,guide
 const preview=i=>{
  const x=a.values[i],y=b.values[i],diff=Number.isFinite(x)&&Number.isFinite(y)?x-y:null
  date.textContent=ticks[i]
  axes[0].textContent=withUnit(x,s.unit)
  axes[1].textContent=withUnit(y,s.unit)
  caption.toggleAttribute('data-preview',i!==current)
  caption.title='按未舍入的原数计算差值'
  for(const [n,row] of [a,b].entries())lines[n].textContent=row.name+'  '+exact(row.values[i])
  winner.textContent=!Number.isFinite(diff)?'缺测，无法配对':diff===0?'两项持平':(diff>0?a.name:b.name)+'高 '
  distance.textContent=Number.isFinite(diff)&&diff!==0?withUnit(Math.abs(diff),s.differenceUnit):''
  if(hovering!==undefined){
   bars[hovering]?.removeAttribute('data-preview')
   dots.get(hovering)?.removeAttribute('data-preview')
  }
  hovering=i===current?undefined:i
  guide?.(hovering)
  if(hovering!==undefined){
   bars[i]?.setAttribute('data-preview','')
   dots.get(i)?.setAttribute('data-preview','')
  }
 }
 preview(current)
 if(!points.length){el(plot,'span','hint','所选时段内没有同一期的两项观测');return}
 // Dense clouds can hide the point for a specific year. A second index
 // uses equal date slots, preserving holes and the sign of X minus Y.
 if(points.length&&ticks.length>3&&ticks.length<=120){
  const scale=Math.abs(extrema[0].diff)
  const ordered=new Map(points.map(q=>[q.i,q.diff]))
  const nav=el(read,'div','matched-scrub')
  const periods=el(nav,'div','matched-periods')
  el(periods,'span','',ticks[0])
  const what=el(periods,'span','',(year?'逐年':'逐期')+'差值 · X − Y')
  what.title=a.name+' 减 '+b.name+(s.differenceUnit?'，单位为'+s.differenceUnit:'')
  el(periods,'span','',ticks.at(-1))
  const strip=named(el(nav,'div','matched-strip'),'按'+(year?'年份':'时间')+'查看差值，左右方向键逐期移动')
  strip.setAttribute('role','slider')
  strip.tabIndex=0
  strip.dataset.key='matched-strip'
  strip.setAttribute('aria-valuemin',0)
  strip.setAttribute('aria-valuemax',ticks.length-1)
  strip.setAttribute('aria-valuenow',current)
  for(const [i,tick] of ticks.entries()){
   const diff=ordered.get(i),bar=el(strip,'i')
   bars.push(bar)
   bar.setAttribute('aria-hidden','true')
   if(i===current)bar.setAttribute('aria-current','true')
   if(!Number.isFinite(diff))bar.setAttribute('data-gap','')
   else{
    const h=scale?Math.abs(diff)/scale*46:0
    bar.style.setProperty('--y',(diff>0?50-h:50)+'%')
    bar.style.setProperty('--h',h+'%')
    bar.style.setProperty('--paint',diff===0?'var(--muted)':colors[diff<0?1:0])
   }
   bar.title=tick+' · '+(Number.isFinite(diff)?withUnit(diff,s.differenceUnit,true):'缺测')
   if(i===current)strip.setAttribute('aria-valuetext',bar.title)
  }
  const locate=e=>{
   const rect=strip.getBoundingClientRect()
   return Math.min(ticks.length-1,Math.max(0,Math.floor((e.clientX-rect.left)/rect.width*ticks.length)))
  }
  strip.addEventListener('keydown',navigate)
  strip.addEventListener('click',e=>choose(person,locate(e)))
  strip.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse')return
   const i=locate(e)
   if(i!==(hovering??current))preview(i)
  })
  strip.addEventListener('pointerleave',()=>preview(current))
  read.insertBefore(nav,raw)
 }
 const xs=points.flatMap(q=>[q.a,q.b])
 const min=Math.min(...xs),max=Math.max(...xs)
 const span=max>min?max-min:Math.abs(min)*.2||1
 if(!Number.isFinite(span)){el(plot,'span','hint','数值范围超出可绘制区间');return}
 const scale=10**Math.floor(Math.log10(span/4))
 const step=scale*([1,2,2.5,5,10].find(n=>n*scale>=span/4)??10)
 const start=Math.floor(min/step),end=Math.ceil(max/step)
 const low=(start-(start===end?1:0))*step,high=(end+(start===end?1:0))*step
 const range=high-low
 if(!(range>0&&Number.isFinite(range)&&Number.isFinite(end-start)&&end-start<20&&Math.abs(start)<1e12)){
  el(plot,'span','hint','数值范围超出可绘制区间')
  return
 }
 const w=228,left=49,top=10,bottom=top+w,right=left+w
 const X=n=>left+w*(n-low)/range,Y=n=>bottom-w*(n-low)/range
 const graph=vec(plot,'svg',{viewBox:'0 0 294 266',role:'group',tabindex:0,'data-key':'matched-plot',
  'aria-label':a.name+'为横轴，'+b.name+'为纵轴。虚线表示两项相等。左右方向键逐期移动。'})
 graph.addEventListener('keydown',navigate)
 const line=(x1,y1,x2,y2,stroke,more={})=>vec(graph,'line',{x1,y1,x2,y2,stroke,...more})
 const text=(x,y,t,anchor)=>{vec(graph,'text',{x,y,'text-anchor':anchor,fill:'var(--muted)'}).textContent=t}
 const tick=v=>{
  const n=Number(v.toPrecision(10))
  if(Math.abs(n)>=1e5||n!==0&&Math.abs(n)<.001)return n.toExponential(1).replace('.0e','e').replace('e+','e')
  return String(n)
 }
 for(let k=start-(start===end?1:0);k<=end+(start===end?1:0);k++){
  const n=k*step,x=X(n),y=Y(n)
  const color=n===0?'color-mix(in srgb,var(--muted) 65%,transparent)':'var(--rule)'
  line(x,top,x,bottom,color)
  line(left,y,right,y,color)
  text(left-8,y+4,tick(n),'end')
  text(x,bottom+17,tick(n),'middle')
 }
 line(left,bottom,right,top,'var(--muted)',{'stroke-dasharray':'5 4','stroke-width':1.3})
 const selected=points.find(q=>q.i===current)
 if(selected){
  const x=X(selected.a),y=Y(selected.b)
  line(x,y,x,Y(selected.a),'var(--primary)',{'stroke-dasharray':'2 2'})
  vec(graph,'circle',{cx:x,cy:y,r:8,fill:'var(--paper)',stroke:'var(--primary)','stroke-width':1.8})
 }
 const groups=new Map()
 for(const q of points){
  const key=q.a+'|'+q.b
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(q)
 }
 for(const group of groups.values()){
  const q=group[0],x=X(q.a),y=Y(q.b),index=group.findIndex(pt=>pt.i===current)
  const target=group[(index+1)%group.length].i
  const hit=vec(graph,'circle',{class:'matched-dot',cx:x,cy:y,r:index>=0?5:4,
   fill:q.diff===0?'var(--muted)':colors[q.diff<0?1:0],opacity:index>=0?1:.8,stroke:'var(--paper)','stroke-width':1,
   role:'button','data-key':'matched-'+q.i,'aria-pressed':index>=0})
  const label=group.map(pt=>ticks[pt.i]).join('、')+' · '+a.name+' '+exact(q.a)+' · '+b.name+' '+exact(q.b)
  hit.setAttribute('aria-label',label)
  for(const pt of group)dots.set(pt.i,hit)
  vec(hit,'title',{}).textContent=label
  hit.addEventListener('click',()=>{choose(person,target)})
  hit.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')preview(index>=0?current:target)})
  hit.addEventListener('pointerleave',()=>preview(current))
 }
 if(selected){
  const x=X(selected.a),y=Y(selected.b)
  const tag=vec(graph,'text',{x:x+(x>right-78?-11:11),y:Math.min(bottom-5,Math.max(top+10,y-7)),
    'text-anchor':x>right-78?'end':'start',class:'matched-key','pointer-events':'none'})
  tag.textContent=ticks[current]
 }
 // Keep a preview visible even when another date's marker is
 // directly above the one under the pointer. The pin stays unchanged.
 const pointer=vec(graph,'g',{'pointer-events':'none','aria-hidden':'true',visibility:'hidden'})
 vec(pointer,'circle',{r:7,fill:'none',stroke:'var(--paper)','stroke-width':4})
 vec(pointer,'circle',{r:7,fill:'none',stroke:'var(--sherlock-text)','stroke-width':1.8})
 guide=i=>{
  const dot=dots.get(i)
  if(dot)pointer.setAttribute('transform','translate('+dot.getAttribute('cx')+' '+dot.getAttribute('cy')+')')
  pointer.setAttribute('visibility',dot?'visible':'hidden')
 }
 plot.append(legend)
}
