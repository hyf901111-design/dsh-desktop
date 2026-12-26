// Offer a paired reading only for whole, matching periods. The raw
// ledger parser independently checks numerator, denominator and rounding.
export function filingTrends(metrics){
 const sales=metrics.find(m=>m.name==='营业收入')
 const margin=metrics.find(m=>m.name==='归母净利率')
 if(!sales?.ledger||!margin?.rate||margin.rate.sales!==sales.column||sales.ledger!==margin.ledger||
    sales.unit!=='元'||margin.unit!=='%'||sales.series.length<2||sales.series.length>4||
    sales.ticks.length<2||sales.ticks.length>10||!sales.ticks.every((y,i)=>/^\d{4}$/u.test(y)&&
    (!i||Number(y)===Number(sales.ticks[i-1])+1)))return false
 return [sales,margin].every(m=>m.series.every(s=>s.values.every(v=>Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER)))
}

// Compare amounts and rates on separate scales at the same reporting date.
// Keep raw amounts and filing dates in the ledger. Never rebase a margin.
export const filingTrendStyle=`
.trends-slot{container:ledger / inline-size}
.filing-plots{--axis:3.8em;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 15px;padding:3px 6px 8px}
.filing-plot+.filing-plot{border-inline-start:1px solid var(--rule);padding-inline-start:15px}
.filing-plot-title{display:flex;align-items:baseline;gap:4px 8px;flex-wrap:wrap;line-height:1.4}
.filing-plot-title b{font-weight:580}
.filing-plot-title span,.filing-ticks,.filing-ys{color:var(--muted);font-size:12px}
.filing-axes{display:grid;grid-template-columns:var(--axis) minmax(0,1fr);gap:5px 9px;padding:11px 15px 0 0;font-variant-numeric:tabular-nums}
.filing-ys{display:grid;text-align:right;height:100%;transform:translateY(-.6em)}
.filing-ys span{line-height:1.2}
.filing-ys span:last-child{height:0}
.filing-path{position:relative;cursor:crosshair;height:clamp(104px,15cqi,168px);touch-action:pan-y}
.filing-path:focus-visible{outline:2px solid var(--action);outline-offset:4px}
.filing-ticks{display:flex;grid-column:2;justify-content:space-between;align-items:baseline;padding-top:2px;line-height:1.6}
.filing-ticks span{width:0;display:flex;justify-content:center;white-space:nowrap}
.filing-ticks [aria-current=true]{color:var(--action);font-weight:650}
.filing-path svg{width:100%;height:100%;position:absolute;inset:0;overflow:visible}
.filing-path svg *{vector-effect:non-scaling-stroke}
.filing-indicator{position:absolute;inset-block:0;width:1px;background:var(--muted);transform:translateX(-.5px)}
.filing-path i,.filing-label i{width:8px;height:8px;background:var(--series);border-radius:50%}
.filing-path i{position:absolute;transform:translate(-50%,-50%);border:1px solid var(--paper);pointer-events:none;width:6px;height:6px}
.filing-path i.on{width:10px;height:10px;z-index:1;border-width:1.5px}
.filing-path i[data-shape="1"],.filing-label i[data-shape="1"]{border-radius:1px}
.filing-label i[data-shape="2"]{border-radius:1px;rotate:45deg}
.filing-path i[data-shape="2"]{transform:rotate(45deg);translate:-50% -50%}
.filing-values{border-top:1px solid var(--rule);font-variant-numeric:tabular-nums}
.filing-values>*{display:grid;grid-template-columns:minmax(0,1fr) repeat(2,minmax(0,1.07fr));align-items:center;gap:6px;text-align:right;padding:7px 9px;line-height:1.4;width:100%;min-height:32px;font-size:13px}
.filing-values>*+*{border-top:1px solid var(--rule)}
.filing-values .filing-key{color:var(--muted);font-size:12px}
.filing-values .filing-key>span:first-child{text-align:left}
.filing-values .filing-key small{margin-left:.35em;white-space:nowrap;font-size:11px}
.filing-values .filing-key .filing-col{font-weight:500}
.filing-values button{border-radius:0}
.filing-values button[aria-pressed=true]{background:var(--wash)}
.filing-values button[aria-pressed=true] .filing-label{font-weight:620}
.filing-label{display:flex;gap:7px;align-items:center;text-align:left;overflow-wrap:anywhere}
.filing-label i{flex:none}
.filing-values b{font-weight:570}
.filing-values .filing-col{display:block}
.filing-values .filing-col>*{display:block;text-align:end}
.filing-values .filing-col .previous{color:var(--muted);font-size:12px}
.filing-values .filing-col .current{white-space:nowrap}
.filing-values .filing-col b.current{white-space:normal}
.filing-values .previous{display:none}
@container ledger (min-width:570px){
 .filing-values>*{grid-template-columns:minmax(0,1fr) repeat(2,minmax(0,2.2fr));gap:0}
 .filing-values .filing-col{display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:baseline;padding-inline-start:9px}
 .filing-values .filing-col+.filing-col{border-inline-start:1px solid var(--rule);margin-left:15px}
 .filing-values .previous{display:block}
 .filing-values .filing-key{font-size:12px}
}
.filing-values+.ledger-audit{border-bottom:0;padding-bottom:0}

@container ledger (max-width:595px){
 .filing-plots{grid-template-columns:minmax(0,1fr);padding-inline:3px}
 .filing-plot+.filing-plot{border:0;border-top:1px solid var(--rule);padding:8px 0 0}
 .filing-path{height:clamp(82px,23cqi,117px)}
 .filing-ticks,.filing-ys{font-size:11px}
 .filing-values>*{padding:6px 4px}
}
@container ledger (max-width:355px){
 .filing-values>*{font-size:12px;padding:6px 3px;gap:4px}
 .filing-values .filing-key small{margin-left:2px}
 .filing-label{gap:4px}
 .filing-axes{column-gap:6px}
 .filing-plots{--axis:3em}
 .filing-values>*{grid-template-columns:minmax(0,.74fr) repeat(2,minmax(0,1fr))}
}
@container ledger (max-width:250px){
 .filing-values>*{font-size:11px}
 .filing-values .filing-key{font-size:11px}
 .filing-values b{letter-spacing:-.025em}
}
@container ledger (max-width:276px){
 .filing-values .filing-col .current{white-space:normal}
 .filing-values .filing-col .current small{display:block}
}
`

// The table and the chart cursors preview the same year. Only a click
// or keyboard command changes the selection used by the audit and raw tab.
export function drawFilingTrends(area,ctx,first){
 const {el,btn,vec,named,ledgerNumber,pigment,choose,navigate,measures,person,current,exact,sourceRow,data}=ctx
 const pair=['营业收入','归母净利率'].map(name=>measures.find(m=>m.name===name))
 if(first==='归母净利率')pair.reverse()
 const {series,ticks}=pair[0],end=ticks.length-1
 const layout=el(area,'div','filing-plots')
 const mark=(parent,i,name='')=>{
  const shape=el(parent,'i',name)
  shape.dataset.shape=String(i)
  shape.setAttribute('aria-hidden','true')
  shape.style.setProperty('--series',pigment(i))
  return shape
 }
 const format=(v,m)=>Number.isFinite(v)?ledgerNumber(v,m):'缺测'
 const plots=pair.map(m=>{
  const plot=el(layout,'div','filing-plot')
  const title=el(plot,'div','filing-plot-title')
  el(title,'b','',m.name)
  el(title,'span','',m.unit)
  const values=m.series.flatMap(s=>s.values).filter(Number.isFinite)
  const bottom=Math.min(...values),top=Math.max(...values)
  const target=(top-bottom||Math.abs(top)*.15||1)/3
  const order=10**Math.floor(Math.log10(target))
  const step=[1,2,2.5,5,10].map(f=>f*order).find(n=>n>=target)??10*order
  let low=Math.floor(bottom/step),high=Math.ceil(top/step)
  if(low===high){low--;high++}
  if(high-low===1){if(low>0)low--;else high++}
  const intervals=high-low
  const axes=el(plot,'div','filing-axes')
  const labels=el(axes,'div','filing-ys')
  labels.style.gridTemplateRows='repeat('+intervals+',1fr) 0'
  const graph=el(axes,'div','filing-path')
  graph.tabIndex=0
  graph.dataset.key='filing-path-'+m.column
  named(graph,m.name+'（'+m.unit+'），用左右键切换年报')
  graph.setAttribute('role','slider')
  graph.setAttribute('aria-valuemin',ticks[0])
  graph.setAttribute('aria-valuemax',ticks[end])
  graph.setAttribute('aria-valuenow',ticks[current])
  graph.setAttribute('aria-valuetext',ticks[current]+' 年，'+m.series.map(s=>s.name+' '+format(s.values[current],m)).join('，'))
  graph.onkeydown=navigate
  const svg=vec(graph,'svg',{viewBox:'0 0 500 120',preserveAspectRatio:'none','aria-hidden':true})
  const x=j=>j/end*100
  const y=v=>(high-v/step)/intervals*100
  for(let i=0;i<=intervals;i++){
   const tick=high-i
   el(labels,'span','',Number((tick*step).toPrecision(10)).toLocaleString('zh-CN',{maximumSignificantDigits:8}))
   const offset=i/intervals*120
   vec(svg,'line',{x1:0,y1:offset,x2:500,y2:offset,stroke:tick?'var(--rule)':'var(--muted)','stroke-dasharray':tick?'3 3':'none'})
  }
  const cursor=el(graph,'div','filing-indicator')
  const points=[]
  for(const [i,s] of m.series.entries()){
   const color=pigment(i)
   let path='',connect=false
   s.values.forEach((v,j)=>{
    if(!Number.isFinite(v)){connect=false;return}
    path+=(connect?'L':'M')+x(j)*5+' '+y(v)*1.2
    connect=true
    const point=mark(graph,i)
    point.style.left=x(j)+'%'
    point.style.top=y(v)+'%'
    point.title=s.name+' · '+ticks[j]+' 年 · '+format(v,m)+' '+m.unit
    points.push({point,j})
   })
   if(path)vec(svg,'path',{d:path,fill:'none',stroke:color,'stroke-width':i===person?2.5:1.7,
    'stroke-linejoin':'round',opacity:i===person?1:.8,'data-series':s.name})
  }
  const years=el(axes,'div','filing-ticks')
  const marks=ticks.map(t=>el(years,'span','',t))
  function space(){
   const stride=Math.ceil(end*31/Math.max(1,years.clientWidth))
   marks.forEach((tag,j)=>{tag.style.visibility=j&&j!==end&&((end-j)%stride||j<stride)?'hidden':''})
  }
  ctx.onResize(years,space)
  const at=e=>{
   const r=graph.getBoundingClientRect()
   return Math.max(0,Math.min(end,Math.round((e.clientX-r.left)*end/r.width)))
  }
  graph.addEventListener('pointermove',e=>preview(at(e)))
  graph.addEventListener('pointerleave',()=>preview(current))
  graph.addEventListener('click',e=>choose(person,at(e)))
  return index=>{
   cursor.style.left=x(index)+'%'
   marks.forEach((tag,j)=>tag.setAttribute('aria-current',String(j===index)))
   for(const {point,j} of points)point.classList.toggle('on',j===index)
  }
 })

 const table=el(area,'div','filing-values')
 const head=el(table,'div','filing-key')
 const period=el(head,'span')
 for(const m of pair){
  const cell=el(head,'span','filing-col')
  const caption=el(cell,'span','current',m.name)
  el(caption,'small','',m.unit)
  const change=el(cell,'span','previous','较上年')
  el(change,'small','',m.unit==='%'?'百分点':m.unit)
 }
 const rows=series.map((s,i)=>{
  const row=btn(table,'','',()=>choose(i,current),'filing-company-'+i)
  row.setAttribute('aria-pressed',String(i===person))
  const name=el(row,'span','filing-label')
  mark(name,i)
  name.append(s.name)
  const numbers=pair.map(()=>{
   const cell=el(row,'span','filing-col')
   return [el(cell,'b','current'),el(cell,'span','previous')]
  })
  return j=>{
   const labels=[]
   for(const [k,m] of pair.entries()){
    const list=m.series[i].values,v=list[j],previous=list[j-1]
    const [now,change]=numbers[k]
    now.textContent=format(v,m)
    const diff=Number.isFinite(v)&&Number.isFinite(previous)&&j>0&&Number(ticks[j])===Number(ticks[j-1])+1?v-previous:null
    change.textContent=Number.isFinite(diff)?ledgerNumber(diff,m,true):'—'
    change.title=Number.isFinite(diff)?'较 '+ticks[j-1]+' 年 '+change.textContent+' '+(m.unit==='%'?'个百分点':m.unit):'区间内没有上年数据'
    labels.push(m.name+' '+now.textContent+' '+m.unit+'，'+change.title)
   }
   named(row,s.name+' · '+ticks[j]+' 年 · '+labels.join('，'))
  }
 })
 let shown=-1
 function preview(j){
  if(j===shown)return
  shown=j
  period.textContent=ticks[j]+(j===current?' 年报':' 预览')
  plots.forEach(show=>show(j))
  rows.forEach(show=>show(j))
 }
 preview(current)
 const audit=el(area,'details','ledger-audit')
 const summary=el(audit,'summary')
 el(el(summary,'span'),'strong','',ticks[current]+' · 核对报表原值')
 const rate=pair.find(m=>m.name==='归母净利率')
 for(const [i,s] of series.entries()){
  const record=sourceRow(i),line=el(audit,'div','ledger-source')
  el(line,'strong','',s.name)
  if(!record){el(line,'span','hint','缺少该期记录');continue}
  const {ledger}=rate
  if(ledger.code!==undefined)el(line,'span','hint',record[ledger.code])
  for(const k of ledger.metadata)el(line,'span','hint',data.columns[k]+' '+(record[k]??'未提供'))
  const operands=el(line,'div','operands')
  for(const k of [rate.rate.sales,rate.rate.income,rate.column]){
   const group=el(operands,'span')
   el(group,'small','',data.columns[k])
   el(group,'span','',record[k]===null?'缺测':exact(record[k]))
  }
 }
 el(audit,'div','hint','归母净利率 = 归母净利润 ÷ 营业收入 × 100%')
 return audit
}
