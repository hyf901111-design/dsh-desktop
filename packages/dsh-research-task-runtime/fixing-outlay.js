export const outlayStyle=`
.outlay-slot{container:outlay / inline-size}
.outlay{
 font-variant-numeric:tabular-nums;--inset:clamp(5px,1cqi,10px);--height:clamp(36px,8.7vh,48px);
 --less:var(--sherlock-chart-1);--more:var(--sherlock-chart-2);line-height:1.4
}
.bill-summary{
 display:grid;grid-template-columns:minmax(188px,.74fr) minmax(0,1.5fr);gap:14px;
 align-items:stretch;border-bottom:1px solid var(--rule);padding:4px var(--inset) 10px
}
.bill-totals{display:flex;flex-direction:column;justify-content:center;gap:3px}
.outlay[data-long] .bill-totals b{font-size:19px}
.bill-driver{display:flex;align-items:baseline;gap:1px 6px;flex-wrap:wrap;font-size:12px;line-height:1.5;color:var(--muted)}
.bill-driver bdi{font-weight:570;color:var(--sherlock-text);text-wrap:balance}
.bill-effect{white-space:nowrap}
.bill-name .bill-item{font-weight:580;white-space:normal;overflow-wrap:anywhere}
.bill-name .bill-foreign{font-size:12px;color:var(--muted)}
.bill-row[data-largest] .bill-delta{font-weight:620}
.bill-totals h4{font:inherit;color:var(--muted);margin:0}
.bill-totals b{display:block;line-height:1.3;font-size:clamp(22px,3.6cqi,29px);font-weight:640;white-space:nowrap}
.bill-unit{font-size:12px;margin-inline-start:5px;font-weight:450;color:var(--muted)}
.bill-compared{display:flex;align-items:baseline;flex-wrap:wrap;gap:1px 8px;color:var(--muted);font-size:12px}
.bill-compared strong{color:var(--sherlock-text);font-size:14px;font-weight:580}
.bill-series{display:flex;flex-direction:column;justify-content:center;min-width:0;padding:0 4px}
.bill-plot{
 min-height:clamp(65px,16vh,108px);position:relative;cursor:crosshair;
 border-bottom:1px solid var(--rule);outline-offset:3px;touch-action:pan-y
}
.bill-marks{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 9px;align-items:stretch}
.bill-axis{font-size:11px;line-height:16px;color:var(--muted);text-align:right;display:flex;flex-direction:column;justify-content:space-between}
.bill-axis span:only-child{margin-block:auto}
.bill-plot svg{display:block;position:absolute;inset:0 6px;width:calc(100% - 12px);height:100%;overflow:visible}
.bill-plot i{
 width:9px;height:9px;border:1.5px solid var(--paper);border-radius:50%;box-shadow:0 0 0 1px var(--action);
 background:var(--action);position:absolute;top:var(--y);left:calc(6px + var(--fraction) * (100% - 12px));transform:translate(-50%,-50%)
}
.bill-plot i[hidden]{display:none}
.bill-plot i.ghost{background:var(--paper);border-color:var(--action);box-shadow:none}
.bill-labels{grid-column:2;display:flex;justify-content:space-between;font-size:11px;line-height:16px;color:var(--muted)}
.bill-labels .bill-hint{color:var(--sherlock-text);font-weight:530}
.bill-marks{container:bill-graph / inline-size}
@container bill-graph (max-width:348px){
 .bill-labels:has(.bill-hint:not(:empty)) .bill-edge{display:none}
 .bill-labels .bill-hint{margin-inline:auto}
}
.bill-row{
 width:100%;display:grid;align-items:center;gap:4px clamp(8px,2cqi,20px);min-height:var(--height);
 padding:6px var(--inset);border-radius:0;text-align:right;border-bottom:1px solid var(--rule);
 grid-template-columns:minmax(124px,1.3fr) minmax(88px,1fr) minmax(88px,1fr) minmax(72px,1fr) minmax(86px,1fr)
}
.bill-row>*{min-width:0;white-space:nowrap}
.bill-row[aria-pressed=true]{box-shadow:inset 3px 0 var(--primary);background:var(--wash)}
.bill-name{text-align:left;display:flex;align-items:baseline;flex-wrap:wrap;gap:1px 7px}
.bill-name em{color:var(--muted);font-size:12px;font-style:normal}
.bill-row strong{font-weight:600}
.bill-row.bill-heading{color:var(--muted);font-size:12px;min-height:30px;padding-block:8px 6px}
.bill-change{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11px}
.bill-change span:first-child{text-align:left}
.bill-meter{height:12px;position:relative}
.bill-meter:before{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;border-left:1px solid var(--muted)}
.bill-meter i{display:block;position:absolute;top:2px;height:8px;right:50%;width:var(--reach);background:var(--less)}
.bill-meter[data-higher] i{left:50%;right:auto;background:var(--more)}
.bill-proof{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 12px;font-size:12px;padding:8px var(--inset) 0;color:var(--muted);line-height:1.55}
.bill-proof strong{font-weight:560;color:var(--sherlock-text)}
.bill-equation{display:flex;flex-wrap:wrap;gap:0 5px;align-items:baseline}
.bill-equation>*{white-space:nowrap}
@container outlay (max-width:690px){
 .bill-name:has(.bill-item){flex-direction:column}
 .bill-row{grid-template-columns:minmax(97px,1.15fr) minmax(80px,1fr) minmax(80px,1fr) minmax(77px,1fr)}
 .bill-change,.bill-meter,.bill-row .bill-name em{display:none}
 .bill-summary{gap:10px;grid-template-columns:minmax(160px,.88fr) minmax(0,1.12fr)}
}
@container outlay (max-width:510px){
 .bill-row{grid-template-columns:minmax(0,1.18fr) minmax(0,1.2fr) minmax(0,1fr)}
 .bill-row .bill-basis{display:none}
 .bill-totals b{font-size:20px}
 .bill-driver{font-size:11px}
 .bill-name .bill-foreign{font-size:11px}
 .bill-marks{display:block}
 .bill-axis{display:none}
 .bill-labels{font-size:10px;padding-top:4px}
 .bill-plot{min-height:56px}
 .bill-summary{grid-template-columns:minmax(136px,.96fr) minmax(0,1.04fr)}
 .bill-labels:has(.bill-hint:not(:empty)) .bill-edge{display:none}
 .bill-labels .bill-hint{margin-inline:auto}
 .bill-proof{font-size:11px}
 .outlay[data-long] .bill-summary{grid-template-columns:1fr;gap:6px}
 .outlay[data-long] .bill-row{font-size:11px}
}
@container outlay (max-width:352px){
 .bill-summary{grid-template-columns:1fr;gap:6px}
 .bill-totals{display:grid;grid-template-columns:1fr auto;align-items:end;gap:0 6px}
 .bill-totals h4{font-size:12px;grid-column:1}
 .bill-totals b{grid-column:1}
 .bill-driver{grid-column:1/-1;margin-top:3px}
 .outlay[data-long] .bill-totals{display:flex;align-items:flex-start}
 .outlay[data-long] .bill-compared{flex-direction:row;gap:5px;align-items:baseline}
 .bill-compared{grid-column:2;grid-row:1/3;flex-direction:column;align-items:flex-end;gap:0}
 .bill-plot{min-height:48px}
 .bill-row{padding-inline:5px;gap:2px 5px;font-size:12px}
 .bill-row.bill-heading{font-size:11px}
}
@container outlay (max-width:286px){
 .bill-totals{display:flex;align-items:flex-start}
 .bill-compared{flex-direction:row;align-items:baseline;gap:6px}
 .bill-row{grid-template-columns:1fr auto;align-items:center}
 .bill-row .bill-name{grid-row:1/3}
 .bill-row .bill-name em{display:block;width:100%;font-size:11px}
 .bill-row .bill-delta{font-size:11px;color:var(--muted)}
 .bill-row.bill-heading{display:none}
 .bill-table:before{display:block;content:"外币 · 折合人民币及较期初增减（元）";font-size:11px;padding:6px 4px;color:var(--muted);border-bottom:1px solid var(--rule)}
}
`

// Monetary changes use the underlying same-day ECB ratios, never
// the rounded percentage traces. The basis is the first publication
// of the requested window even while inspecting a shorter date range.
export function drawOutlay(parent,{el,btn,vec,named,fixing,person,current,choose,navigate,d},total){
 if(!fixing)return
 const {items,index,names,basis}=fixing,ticks=d.ticks
 const money=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
 const amount=n=>n.toLocaleString('zh-CN')
 const yuan=n=>money.format(n)
 const signed=n=>Math.abs(n)<.005?'0.00':(n>0?'+':'−')+yuan(Math.abs(n))
 const rows=items.map((r,i)=>{
  const quote=r.prices[index],first=r.prices[0].value
  return {...r,i,quote,first,text:amount(r.amount)+' '+r.currency,delta:quote.value-first}
 })
 const selected=rows[person]
 const contributing=total?rows:[selected]
 const billAt=i=>contributing.reduce((sum,r)=>sum+r.prices[i].value,0)
 const start=billAt(0),now=billAt(index)
 const points=ticks.map((_,j)=>billAt(index-current+j))
 const low=Math.min(...points),high=Math.max(...points)
 const x=i=>ticks.length>1?100*i/(ticks.length-1):50
 const y=n=>high===low?50:9+83*(high-n)/(high-low)
 const mark=selected.text
 const group=total?'合计预算':mark
 const box=el(parent,'div','outlay')
 const summary=el(box,'div','bill-summary')
 const focus=el(summary,'div','bill-totals')
 el(focus,'h4','',total?'所需人民币':group+' · 人民币')
 const price=el(focus,'b','',yuan(now))
 el(price,'span','bill-unit','元')
 if(Math.max(now,start)>=1e6)box.dataset.long=''
 const delta=el(focus,'div','bill-compared')
 const short=date=>date.slice(5)
 el(delta,'span','','较 '+short(basis))
 el(delta,'strong','',signed(now-start))
 delta.title=basis+' 折合 '+yuan(start)+' 元，按未舍入金额计算差额'
 const listed=fixing.expenses
 const labeled=Array.isArray(listed)&&listed.length===items.length&&
  items.every((r,i)=>listed[i]?.currency===r.currency&&listed[i]?.amount===r.amount&&
   typeof listed[i].label==='string'&&/^[\p{Script=Han}]{2,7}$/u.test(listed[i].label))
 const cap=Math.max(...rows.map(r=>Math.abs(r.delta)))
 // Compare absolute differences in yuan at the same precision shown
 // in the rows. Preserve ties and do not rank an unchanged baseline.
 const largest=rows.filter(r=>cap>=.005&&yuan(Math.abs(r.delta))===yuan(cap))
 const caption=r=>labeled?listed[r.i].label:r.currency
 if(total){
  const driver=el(focus,'div','bill-driver')
  el(driver,'span','',largest.length?'变动最大':'较期初无变化')
  if(largest.length){
   const names=largest.map(caption).join('、')
   el(driver,'bdi','',names)
   if(largest.length===1)el(driver,'span','bill-effect',signed(largest[0].delta)+' 元')
   driver.title='按较期初的人民币增减绝对值比较，精确至分'
  }
 }
 const timeline=el(summary,'div','bill-series')
 const marks=el(timeline,'div','bill-marks')
 const axis=el(marks,'div','bill-axis')
 const bound=v=>high-low>=10?amount(Math.round(v)):yuan(v)
 el(axis,'span','',bound(high))
 if(bound(low)!==bound(high))el(axis,'span','',bound(low))
 const plot=el(marks,'div','bill-plot')
 plot.tabIndex=0
 plot.dataset.key='bill-trace'
 named(plot,group+'折合人民币，点击或用左右键选择公布日')
 plot.setAttribute('role','slider')
 plot.setAttribute('aria-valuemin','1')
 plot.setAttribute('aria-valuemax',String(ticks.length))
 plot.setAttribute('aria-valuenow',String(current+1))
 plot.setAttribute('aria-valuetext',ticks[current]+'，'+yuan(now)+' 元，较 '+basis+' '+signed(now-start)+' 元')
 plot.onkeydown=e=>navigate(e)
 const svg=vec(plot,'svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':true})
 const path=points.map((v,j)=>x(j)+','+y(v)).join(' ')
 vec(svg,'polygon',{points:'0,100 '+path+' 100,100',fill:'var(--wash)'})
 vec(svg,'polyline',{points:path,fill:'none',stroke:'var(--action)','stroke-width':1.85,
  'vector-effect':'non-scaling-stroke','stroke-linejoin':'round'})
 vec(svg,'line',{x1:x(current),x2:x(current),y1:0,y2:100,stroke:'var(--muted)',
  'vector-effect':'non-scaling-stroke','stroke-width':.8,'stroke-dasharray':'3 3'})
 const position=(dot,j)=>{
  dot.style.setProperty('--fraction',String(x(j)/100))
  dot.style.setProperty('--y',y(points[j])+'%')
 }
 position(el(plot,'i'),current)
 const ghost=el(plot,'i','ghost')
 ghost.hidden=true
 const captions=el(marks,'div','bill-labels')
 el(captions,'span','bill-edge',short(ticks[0]))
 const hint=el(captions,'span','bill-hint')
 el(captions,'span','bill-edge',short(ticks.at(-1)))
 const nearest=e=>{
  const rect=plot.getBoundingClientRect()
  const p=Math.max(0,Math.min(1,(e.clientX-rect.left-6)/Math.max(1,rect.width-12)))
  return Math.round((ticks.length-1)*p)
 }
 plot.onpointermove=e=>{
  if(e.pointerType==='touch')return
  const j=nearest(e)
  position(ghost,j)
  ghost.hidden=j===current
  hint.textContent=short(ticks[j])+' · '+yuan(points[j])+' 元'
 }
 plot.onpointerleave=()=>{ghost.hidden=true;hint.textContent=''}
 plot.onclick=e=>{plot.focus({preventScroll:true});choose(person,nearest(e))}
 const table=el(box,'div','bill-table')
 table.setAttribute('role','group')
 table.setAttribute('aria-label',ticks[current]+' 各笔折合金额与相对 '+basis+' 的变化，单位元')
 const header=el(table,'div','bill-heading bill-row')
 el(header,'span','bill-name',labeled?'项目与金额':'外币金额')
 el(header,'span','bill-basis','期初（元）')
 el(header,'span','',short(ticks[current])+' 折合')
 const direction=el(header,'span','bill-change')
 el(direction,'span','','减少')
 el(direction,'span','','增加')
 el(header,'span','','较期初（元）')
 for(const r of rows){
  const label=names?.[r.currency]??r.currency
  const row=btn(table,'bill-row','',()=>choose(r.i,current),'bill-line-'+r.i)
  row.setAttribute('aria-pressed',String(r.i===person))
  row.toggleAttribute('data-largest',total&&largest.includes(r))
  named(row,(labeled?caption(r)+'，':'')+r.text+' '+label+'，'+ticks[current]+' 折合 '+yuan(r.quote.value)+' 元，期初 '+
   yuan(r.first)+' 元，增减 '+signed(r.delta)+' 元')
  const name=el(row,'span','bill-name',labeled?'':r.text)
  if(labeled){
   el(name,'span','bill-item',caption(r))
   el(name,'span','bill-foreign',r.text)
  }else el(name,'em','',label)
  el(row,'span','bill-basis',yuan(r.first))
  el(row,'strong','',yuan(r.quote.value))
  const bar=el(row,'span','bill-meter')
  bar.setAttribute('aria-hidden','true')
  bar.toggleAttribute('data-higher',r.delta>0)
  bar.style.setProperty('--reach',(cap?50*Math.abs(r.delta)/cap:0)+'%')
  el(bar,'i')
  el(row,'span','bill-delta',signed(r.delta))
  row.onkeydown=e=>{
   if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const next=(r.i+rows.length+(e.key==='ArrowDown'?1:-1))%rows.length
    table.querySelector('[data-key="bill-line-'+next+'"]')?.focus({preventScroll:true})
    choose(next,current)
   }else navigate(e,r.i)
  }
 }
 const proof=el(box,'div','bill-proof')
 const formula=el(proof,'div','bill-equation')
 el(formula,'strong','',mark)
 el(formula,'span','','× '+selected.quote.numerator)
 if(selected.currency!=='EUR')el(formula,'span','','÷ '+selected.quote.denominator)
 el(formula,'span','','≈ '+yuan(selected.quote.value)+' 元')
 formula.title=ticks[current]+' 欧洲央行参考汇率。按 EUR/CNY'+(selected.currency==='EUR'?'':' ÷ EUR/'+selected.currency)+' 折算'
 el(proof,'span','',total?'合计按未舍入的金额计算':'期初 '+basis+' · 增减按原始汇率计算')
}
