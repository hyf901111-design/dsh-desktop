export const samePeriodStyle=`
.matched-cloud{display:grid;grid-template-columns:minmax(246px,1.08fr) minmax(222px,1fr);gap:10px 22px;align-items:center}
.matched-plot{margin:auto;width:min(100%,296px)}
.matched-plot svg{display:block;max-width:100%;width:100%;overflow:visible;font:12px/1 var(--sherlock-font-sans)}
.matched-plot .matched-dot{cursor:pointer}
.matched-plot .matched-dot:hover{stroke:var(--sherlock-text);stroke-width:1.7;opacity:1}
.matched-plot .matched-key{font-weight:670;stroke:var(--paper);stroke-width:4;paint-order:stroke;fill:var(--sherlock-text)}
.matched-legend,.matched-facts{display:flex;align-items:center;gap:3px 13px;flex-wrap:wrap;color:var(--muted);font-size:12px}
.matched-legend{justify-content:center}
.matched-legend b{color:var(--sherlock-text);font-weight:550;margin-left:4px}
.matched-insight span[data-preview]{color:var(--primary)}
.matched-insight span[data-preview]::before{content:'预览 · '}
.matched-legend span::before{content:'';display:inline-block;background:var(--ink);width:7px;height:7px;border-radius:50%;margin-right:5px;vertical-align:2px}
.matched-legend span.matched-diagonal::before{background:none;height:0;width:16px;border-radius:0;border-top:1px dashed var(--muted);vertical-align:4px}
.matched-details{display:flex;flex-direction:column;gap:10px;margin-right:clamp(0px,3cqi,48px);overflow-wrap:anywhere}
.matched-fields{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:7px 8px}
.matched-fields .square{grid-area:1/2/3/3}
.matched-metric{display:grid;grid-template-columns:22px minmax(58px,1fr) auto;align-items:center;gap:6px}
.matched-metric>span{font-weight:680;color:var(--ink)}
.matched-metric select{width:100%}
.matched-metric strong{font-size:15px;min-width:62px;text-align:right}
.matched-insight,.matched-peak{display:flex;align-items:baseline;justify-content:space-between;gap:3px 12px;flex-wrap:wrap}
.matched-insight{order:-1;padding-bottom:7px;border-bottom:1px solid var(--rule)}
.matched-insight b{font-size:clamp(19px,3.5cqi,24px);line-height:1.15;letter-spacing:-.4px}
.matched-peak{width:100%;background:var(--wash);color:var(--primary);padding:7px 9px}
.matched-raw{font-size:12px;color:var(--muted)}
.matched-raw summary{cursor:pointer;width:fit-content}
.matched-raw[open] div{margin-top:2px;user-select:text}
@container(max-width:520px){
 .matched-cloud{grid-template-columns:minmax(0,1fr);gap:12px}
 .matched-details{margin-right:0;gap:7px}
 .matched-plot{width:min(100%,276px)}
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
  const box=el(names,'label','matched-metric')
  box.style.setProperty('--ink',colors[i])
  el(box,'span','',i?'Y':'X')
  pick(box,labels,i?peer:person,i?'纵轴':'横轴',i?setPeer:j=>choose(j,current),i?'axis-y':'axis-x')
  return el(box,'strong','')
 })
 named(btn(names,'square','⇄',()=>choose(peer,current),'matched-swap'),'互换横轴和纵轴')
 const insight=el(read,'div','matched-insight')
 const date=el(insight,'b'),caption=el(insight,'span')
 const jump=el(read,'div','matched-jumps')
 if(extrema.length){
  const pos=extrema.findIndex(q=>q.i===current)
  const next=extrema[(pos+1)%extrema.length]
  const text='离等值线最远'+(extrema.length>1?' · '+extrema.length+' 期并列':'')
  const hit=btn(jump,'matched-peak','',()=>choose(person,next.i),'matched-far')
  el(hit,'span','',text)
  el(hit,'b','',ticks[next.i]+'  ↗')
  hit.title=(extrema.length>1?'依次定位 · ':'')+extrema.map(z=>ticks[z.i]).join('、')
 }
 const facts=el(read,'div','matched-facts')
 el(facts,'span','',points.length+' / '+ticks.length+(year?' 年':' 期')+' 可配对')
 const value=el(facts,'span','',r===null?'相关系数不可用':'Pearson r = '+r.toFixed(3))
 value.title='按区间内两项都有值的同期记录计算，至少需要三期且两项都有变化。相关性不代表因果。'
 const original=el(read,'details','matched-raw')
 el(original,'summary','','查看两项原数')
 const lines=[el(original,'div'),el(original,'div')]
 const exact=v=>Number.isFinite(v)?String(v)+(s.unit?' '+s.unit:''):'缺测'
 const legend=el(plot,'div','matched-legend')
 const keys=[a,b].map((row,i)=>{
  const key=el(legend,'span','',(i?'Y ↑ ':'X → ')+row.name)
  key.style.setProperty('--ink',colors[i])
  return el(key,'b')
 })
 const equal=el(legend,'span','matched-diagonal','相等')
 equal.title='等值线以上为纵轴较高，以下为横轴较高'
 const preview=i=>{
  const x=a.values[i],y=b.values[i],diff=Number.isFinite(x)&&Number.isFinite(y)?x-y:null
  date.textContent=ticks[i]
  axes[0].textContent=keys[0].textContent=withUnit(x,s.unit)
  axes[1].textContent=keys[1].textContent=withUnit(y,s.unit)
  caption.toggleAttribute('data-preview',i!==current)
  caption.title='按未舍入的原数计算差值'
  for(const [n,row] of [a,b].entries())lines[n].textContent=row.name+'  '+exact(row.values[i])
  caption.textContent=!Number.isFinite(diff)?'缺测，无法配对':diff===0?'两项持平':
   (diff>0?a.name:b.name)+'高 '+withUnit(Math.abs(diff),s.differenceUnit)
 }
 preview(current)
 if(!points.length){el(plot,'span','hint','所选时段内没有同一期的两项观测');return}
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
 plot.append(legend)
}
