export const positionStyle=`
.position-slot{container:position / inline-size}
.fx-window{
 display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:10px clamp(12px,2.2cqi,24px);
 grid-template-areas:"values detail" "bounds detail" "audit audit";
 align-items:start;font-variant-numeric:tabular-nums
}
.fx-values{display:grid;grid-area:values}
.fx-detail{
 display:grid;grid-area:detail;align-self:stretch;gap:6px;
 grid-template-rows:auto minmax(clamp(112px,21cqi,196px),1fr) auto;
 border-inline-start:1px solid var(--rule);padding-inline-start:clamp(12px,2.2cqi,24px)
}
.fx-line{
 width:100%;display:grid;align-items:center;grid-template-columns:minmax(60px,1fr) minmax(86px,1.35fr) minmax(50px,1.45fr) 50px;
 column-gap:9px;padding:8px 6px;min-height:41px;text-align:right;border-radius:0;
 border-bottom:1px solid var(--rule)
}
.fx-line>*:first-child{text-align:left}
.fx-line[aria-pressed=true]{box-shadow:inset 3px 0 var(--primary)}
.fx-line span:last-child{white-space:nowrap}
.fx-line strong{display:flex;gap:5px;align-items:baseline;font-size:14px}
.fx-line strong span{color:var(--muted);font-size:12px;font-weight:450}
.fx-line.fx-label{min-height:27px;padding-block:0 6px;line-height:1.4}
.fx-line.fx-label span:nth-child(2){text-wrap:balance}
.fx-line.fx-label span:nth-child(3){display:flex;justify-content:space-between;padding-inline:6px 4px}
.fx-meter{height:4px;background:var(--rule);position:relative;margin-inline:7px 4px}
.fx-meter::before{content:'';display:block;width:var(--position);height:100%;background:var(--action)}
.fx-meter::after{content:'';position:absolute;top:-3px;left:var(--position);width:10px;height:10px;background:var(--paper);border:3px solid var(--action);border-radius:50%;transform:translateX(-50%)}
.fx-meter.flat::before,.fx-meter.flat::after{display:none}
.fx-top,.fx-extrema,.fx-dates{display:flex;align-items:baseline;justify-content:space-between;gap:3px 8px;flex-wrap:wrap}
.fx-top strong{font-size:14px}
.fx-plot{cursor:crosshair;position:relative;width:100%;min-height:0;display:grid;align-items:center;padding:8px 7px}
.fx-trace{position:relative;height:100%;background:linear-gradient(transparent calc(50% - .5px),var(--rule) 50%,transparent calc(50% + .5px));border-block:1px solid var(--rule)}
.fx-trace svg{display:block;width:100%;height:100%;overflow:visible;position:absolute;inset:0}
.fx-trace i{
 position:absolute;top:var(--y);left:var(--x);display:block;width:9px;height:9px;
 transform:translate(-50%,-50%);background:var(--paper);border:2px solid var(--action);border-radius:50%
}
.fx-trace i.chosen{width:11px;height:11px;background:var(--action);border:2px solid var(--paper);box-shadow:0 0 0 1px var(--action)}
.fx-trace .cursor{position:absolute;inset:0 auto 0 var(--x);border-left:1px dashed var(--muted)}
.fx-extrema{
 grid-area:bounds;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;
 position:relative;align-items:stretch
}
.fx-extrema::before{content:'';position:absolute;inset:5px auto 5px 50%;border-left:1px solid var(--rule)}
.fx-extrema button{
 display:flex;align-content:center;align-items:baseline;flex-wrap:wrap;gap:1px 6px;
 line-height:1.5;padding:3px 6px;font-size:12px;color:var(--muted);border-radius:3px
}
.fx-extrema button strong{color:var(--sherlock-text);font-size:13px}
.fx-extrema button:last-child{justify-content:flex-end;text-align:right}
.fx-extrema button[aria-current]{background:var(--wash);color:var(--action)}
.fx-extrema button .hint{display:block;width:100%;color:var(--action)}
.fx-extrema button:hover .hint{text-decoration:underline;text-underline-offset:3px}
.fx-formula{grid-area:audit;border-top:1px solid var(--rule);padding:5px 0 0;font-size:12px;line-height:1.6}
.fx-formula summary{cursor:pointer;color:var(--muted);line-height:26px;display:flex;align-items:center;gap:6px}
.fx-formula summary::before{
 content:'';width:5px;height:5px;border:solid currentColor;border-width:1px 1px 0 0;
 transform:rotate(45deg);margin:0 4px 0 3px
}
.fx-formula[open] summary::before{transform:rotate(135deg)}
.fx-formula summary:hover{color:var(--action)}
.fx-formula p{margin:5px 0}
@container position (max-width:619px){
 .fx-window{grid-template-columns:minmax(0,1fr);gap:7px;grid-template-areas:"values" "detail" "bounds" "audit"}
 .fx-detail{gap:4px;padding:2px 0 0;border:0;grid-template-rows:auto auto}
 .fx-line{grid-template-columns:minmax(54px,1fr) minmax(78px,1fr) minmax(42px,2fr) 43px;column-gap:6px;padding:5px 4px;min-height:32px;font-size:12px}
 .fx-line strong{gap:3px;font-size:13px}
 .fx-top strong{font-size:13px}
 .fx-plot{height:clamp(82px,28cqi,144px);padding-block:6px}
 .fx-extrema button{font-size:12px}
}
@container position (max-width:350px){
 .fx-extrema button{padding-inline:3px}
 .fx-extrema button strong{font-size:12px}
 .fx-line.fx-label span:nth-child(3){padding-inline-start:5px}
 .fx-line{grid-template-columns:minmax(48px,1fr) minmax(70px,1.3fr) minmax(36px,1fr) 42px;column-gap:5px}
 .fx-line.fx-label{font-size:11px}
 .fx-line strong span,.fx-dates,.fx-top .hint,.fx-extrema button .hint{font-size:11px}
 .fx-extrema button{line-height:1.35;column-gap:4px}
}
@container position (max-width:239px){
 .fx-line{grid-template-columns:minmax(44px,1fr) minmax(74px,1.5fr) minmax(48px,1fr);gap:0 5px;padding:4px 5px}
 .fx-line.fx-label span:nth-child(3){display:none}
 .fx-line.fx-label>span:last-child::before{content:'区间'}
 .fx-line>span:last-child{grid-column:3;grid-row:1}
 .fx-line .fx-meter{grid-column:1/-1;grid-row:2;height:3px;margin:5px 5px 3px}
 .fx-line .fx-meter::after{width:9px;height:9px}
}
.fx-dates{font-size:11px}
.fx-trace i.preview{width:10px;height:10px;background:var(--paper);border-color:var(--sherlock-text)}
.fx-top [data-preview]{color:var(--action)}
@container position (max-width:619px){
 .fx-dates{display:none}
}
@container position (max-width:298px){
 .fx-line.fx-label span:nth-child(2){font-size:10px}
 .fx-values:has(>:nth-child(5)) .fx-line:not(.fx-label){padding-block:3px;min-height:28px}
 .fx-extrema button{gap:1px 4px}
}
`

// The chart series is rebased to the first observation. Only the verified
// amount series from datedLevels has monetary units. Join by publication
// date again after a date-window edit and keep the source order of currencies.
export function drawDatePosition(parent,o,source,labels){
 const {el,vec,btn,named,choose,navigate,d,data,current,person}=o
 const ticks=d.ticks,dates=ticks.map(t=>data.labels.indexOf(t))
 const decimal=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:8})
 const rows=source.items.map(entry=>{
  const prices=dates.map(i=>entry.prices[i])
  const values=prices.map(p=>p.value),min=Math.min(...values),max=Math.max(...values),width=max-min
  const zero=width===0
  const at=j=>zero?null:(values[j]-min)/width
  const fraction=at(current)
  const percent=fraction===null?'持平':fraction>0&&fraction<.001?'<0.1%':fraction>.999&&fraction<1?'>99.9%':
   Number((100*fraction).toFixed(1))+'%'
  return {...entry,prices,values,min,max,at,fraction,percent,zero,label:entry.amount+' '+entry.currency}
 })
 const box=el(parent,'div','fx-window')
 const currencies=el(box,'div','fx-values')
 currencies.setAttribute('role','group')
 currencies.setAttribute('aria-label',ticks[current]+' 各币种折合人民币金额与区间位置')
 const header=el(currencies,'div','fx-label fx-line hint')
 el(header,'span','','币种')
 el(header,'span','','折合金额（元）')
 const edge=el(header,'span')
 el(edge,'span','','低')
 el(edge,'span','','高')
 el(header,'span','','位置')
 for(const [index,row] of rows.entries()){
  const price=decimal(row.prices[current].display)
  const line=btn(currencies,'fx-line','',()=>choose(index,current),'fx-pick-'+index)
  line.setAttribute('aria-pressed',String(index===person))
  named(line,(labels[row.currency]||row.currency)+' '+row.label+'，'+ticks[current]+' 折合 '+price+' 元，区间'+(row.zero?'内价格持平':'位置 '+row.percent))
  const name=el(line,'strong')
  el(name,'span','',String(row.amount))
  name.append(row.currency)
  el(line,'span','',price)
  const meter=el(line,'span','fx-meter'+(row.zero?' flat':''))
  if(!row.zero)meter.style.setProperty('--position',String(100*row.fraction)+'%')
  el(line,'span','',row.percent)
  line.onkeydown=e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    choose((index+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length,current)
   }else if(index===person)navigate(e)
  }
 }
 const row=rows[person],price=row.prices[current]
 const detail=el(box,'div','fx-detail')
 const heading=el(detail,'div','fx-top')
 const label=labels[row.currency]
 el(heading,'strong','',label?label+' · '+row.label:row.label+' · 折合人民币')
 const stamp=ticks[current]+' · '+ticks.length+' 期'
 const point=el(heading,'span','hint',stamp)
 const stamps=ticks.map(t=>Date.parse(t))
 const x=j=>100*(stamps[j]-stamps[0])/(stamps.at(-1)-stamps[0])
 const y=j=>100*(1-(row.at(j)??.5))
 const plot=el(detail,'div','fx-plot')
 plot.dataset.key='fx-plot'
 plot.tabIndex=0
 plot.setAttribute('role','slider')
 plot.setAttribute('aria-valuemin','1')
 plot.setAttribute('aria-valuemax',String(ticks.length))
 plot.setAttribute('aria-valuenow',String(current+1))
 plot.setAttribute('aria-valuetext',ticks[current]+'，折合 '+decimal(price.display)+' 元，'+row.percent)
 named(plot,'按公布日浏览 '+row.label+'，左右键切换日期')
 plot.onkeydown=navigate
 const trace=el(plot,'div','fx-trace')
 trace.setAttribute('aria-hidden','true')
 const svg=vec(trace,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none'})
 const points=ticks.map((_,j)=>x(j)+','+y(j)).join(' ')
 vec(svg,'polygon',{points:'0,100 '+points+' 100,100',fill:'var(--wash)'})
 vec(svg,'polyline',{points,stroke:'var(--action)','stroke-width':1.8,'vector-effect':'non-scaling-stroke',
  'stroke-linejoin':'round',fill:'none'})
 const pin=(tag,cls,i)=>{
  const dot=el(trace,tag,cls)
  dot.style.setProperty('--x',x(i)+'%')
  dot.style.setProperty('--y',y(i)+'%')
  return dot
 }
 pin('span','cursor',current)
 if(!row.zero)row.values.forEach((v,i)=>{
  if(v===row.min||v===row.max)pin('i','extreme',i)
 })
 pin('i','chosen',current)
 const nearest=e=>{
  const rect=trace.getBoundingClientRect(),hit=100*(e.clientX-rect.left)/rect.width
  return ticks.reduce((j,_,i)=>Math.abs(x(i)-hit)<Math.abs(x(j)-hit)?i:j,0)
 }
 const preview=pin('i','preview',current)
 preview.hidden=true
 plot.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch')return
  const i=nearest(e)
  preview.style.setProperty('--x',x(i)+'%')
  preview.style.setProperty('--y',y(i)+'%')
  preview.hidden=i===current
  point.toggleAttribute('data-preview',!preview.hidden)
  point.textContent=preview.hidden?stamp:ticks[i]+' · '+decimal(row.prices[i].display)+' 元'
 })
 plot.addEventListener('pointerleave',()=>{
  preview.hidden=true
  point.removeAttribute('data-preview')
  point.textContent=stamp
 })
 plot.addEventListener('click',e=>{
  plot.focus({preventScroll:true})
  choose(person,nearest(e))
 })
 const days=el(detail,'div','fx-dates hint')
 el(days,'span','',ticks[0])
 el(days,'span','',ticks.at(-1))
 const ends=el(box,'div','fx-extrema')
 ends.setAttribute('role','group')
 named(ends,row.label+' 区间低点和高点')
 for(const [key,word,v] of [['low','最低',row.min],['high','最高',row.max]]){
  const hits=ticks.flatMap((_,i)=>row.values[i]===v?[i]:[])
  const at=hits.includes(current)?current:hits[0]
  const target=hits[(hits.indexOf(current)+1)%hits.length]
  const level=decimal(row.prices[at].display)
  const jump=btn(ends,'','',()=>choose(person,target),'fx-'+key)
  el(jump,'span','',word)
  el(jump,'strong','',level)
  el(jump,'span','hint',ticks[at]+(hits.length>1?' · '+hits.length+' 期':''))
  named(jump,word+' '+level+' 元，'+hits.map(i=>ticks[i]).join('、')+'。转到 '+ticks[target])
  if(at===current)jump.setAttribute('aria-current','date')
 }
 const audit=el(box,'details','fx-formula')
 const summary=el(audit,'summary','','核对区间和换算')
 summary.dataset.key='fx-formula'
 el(audit,'p','',ticks[0]+' 至 '+ticks.at(-1)+'，共 '+ticks.length+' 个公布日。'+(row.zero?
  '区间内折合金额相同，不计算相对位置。':'位置 =（所选日金额 − 最低）÷（最高 − 最低）× 100%。按未舍入的金额计算，最低为 0%，最高为 100%。'))
 el(audit,'p','',ticks[current]+' · '+row.label+' = '+row.amount+' × '+decimal(price.numerator)+
  (row.currency==='EUR'?'':' ÷ '+decimal(price.denominator))+' ≈ '+decimal(price.display)+' 元。欧元参考汇率按公布日折算。')
}
