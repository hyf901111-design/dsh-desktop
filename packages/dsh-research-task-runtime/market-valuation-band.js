import { studyRangeButtons, marketStudyRanges, installMarketStudy, MARKET_STUDY_CSS, marketSeriesViewport, observeMarketSeries } from './market-series-viewport.js'
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const finite=value=>typeof value==='number'&&Number.isFinite(value)
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c')

export function valuationBandRuntime(labels,values,bands,unit,viewport,observe,study,options) {
 const root=document.querySelector('.market-valuation-band'),svg=root?.querySelector('svg')
 if(!svg||!root.querySelector('[data-valuation-range]'))return
 const {buttons,readout,legend,make,markRow,showRange,wire,reveal}=study(root,labels,'valuation',options)
 readout.replaceChildren()
 const stamp=make(readout,'span','','study-caption')
 const valuation=make(readout,'span','')
 make(valuation,'i',' · ','study-separator')
 make(valuation,'span','当前 ','study-caption')
 const number=make(valuation,'b','')
 make(readout,'i',' · ','study-separator')
 const interval=make(readout,'span','','valuation-bracket')
 const delta=make(readout,'span','','study-caption valuation-delta')
 legend.replaceChildren()
 const title=make(legend,'div','','valuation-rank-title')
 make(title,'span','全样本分位 · '+unit)
 make(title,'span',labels[0]+' – '+labels.at(-1))
 const scale=make(legend,'div','','valuation-scale')
 for(const key of ['p10','p25','p50','p75','p90']){
  const cell=make(scale,'div','')
  make(cell,'span',key==='p50'?'中位数':key.toUpperCase())
  make(cell,'b',bands[key])
 }
 const ns='http://www.w3.org/2000/svg',add=(name,attributes)=>{const el=document.createElementNS(ns,name);for(const [key,value] of Object.entries(attributes))el.setAttribute(key,String(value));svg.appendChild(el);return el}
 let count=labels.length,selected=labels.length-1,locked=null,layout
 const annual=labels.every(label=>/^\d{4}$/u.test(label))
 if(annual)root.classList.add('valuation-years')
 if([...scale.querySelectorAll('b')].some(cell=>cell.textContent.length>7))scale.classList.add('wide-numbers')
 const range=()=>{if(locked){const start=labels.indexOf(locked.start),end=labels.indexOf(locked.end);return {start,length:end-start+1}}return {start:Math.max(0,labels.length-count),length:Math.min(count,labels.length)}}
 const grade=value=>value<bands.p10?'低于 P10':value<bands.p25?'P10–P25':value<bands.p50?'P25–P50':value<bands.p75?'P50–P75':value<bands.p90?'P75–P90':value===bands.p90?'P90':'高于 P90'
 // Keep the time buttons together for both old and new cards. The
 // chosen window controls the counts, never the supplied cut points.
 const time=buttons[0].parentElement
 const bar=make(root,'div','','valuation-toolbar')
 root.insertBefore(bar,time)
 bar.setAttribute('data-market-toolbar','')
 const views=make(bar,'div','')
 views.setAttribute('data-market-views','')
 views.setAttribute('role','group');views.setAttribute('aria-label','估值视图')
 time.removeAttribute('data-market-toolbar')
 bar.appendChild(time)
 const bins=make(root,'div','','valuation-distribution')
 bins.hidden=true
 svg.after(bins)
 const setView=key=>{
  for(const b of switches)b.setAttribute('aria-pressed',String(b.dataset.valuationView===key))
  bins.hidden=key==='line'
  svg.style.display=bins.hidden?'':'none'
 }
 const switches=[['line','估值走势'],['distribution','区间分布']].map(([key,name])=>{
  const b=make(views,'button',name)
  b.type='button';b.dataset.valuationView=key;b.setAttribute('aria-pressed',String(key==='line'))
  b.addEventListener('click',()=>{
   setView(key);draw();reveal()
  })
  return b
 })
 const vs=value=>{
  const pct=(value/bands.p50-1)*100
  return Number.isFinite(pct)?(pct>0?'+':'')+pct.toFixed(1)+'%':'—'
 }
 const table=root.querySelector('details table')
 if(table?.tHead&&table.tBodies[0]?.rows.length===values.length){
  const addCell=(row,key,content)=>{
   const field=make(row,row.parentElement===table.tHead?'th':'td',content,key)
   row.insertBefore(field,row.cells[1])
  }
  addCell(table.tHead.rows[0],'valuation-vs','较中位数')
  addCell(table.tHead.rows[0],'valuation-grade','所处分位')
  Array.from(table.tBodies[0].rows).forEach((row,i)=>{
   addCell(row,'valuation-vs',vs(values[i]))
   addCell(row,'valuation-grade',grade(values[i]))
  })
 }
 const cutoffs=[bands.p10,bands.p25,bands.p50,bands.p75,bands.p90]
 const bucket=values.map(value=>cutoffs.filter(limit=>limit<=value).length)
 const headings=['低于 P10','P10–P25','P25–P50','P50–P75','P75–P90','P90 及以上']
 const row=(el,items)=>items.map(([key,name])=>make(el,'span',name,'bin-'+key))
 const head=make(bins,'div','','bin-head')
 const [,axis]=row(head,[['label','所处分位'],['track',''],['last','最近一次'],['count','期数'],['percent','占比']])
 make(axis,'span','0%')
 const ceiling=make(axis,'span','')
 const groups=headings.map((name,i)=>{
  const b=make(bins,'button','','valuation-bin')
  b.type='button'
  const [,track,last,count,share]=row(b,[['label',name],['track',''],['last',''],['count',''],['percent','']])
  const mark=make(track,'i','')
  let target=-1
  b.addEventListener('click',()=>{if(target>=0)move(target)})
  return {select:index=>b.setAttribute('aria-pressed',String(bucket[index]===i)),fill:(indices,length,maximum)=>{
   target=indices.at(-1)??-1
   const fraction=indices.length/length*100
   mark.style.width=fraction/maximum*100+'%'
   count.textContent=indices.length+' 期'
   share.textContent=Number(fraction.toFixed(1))+'%'
   b.disabled=target<0
   last.textContent=target<0?'—':labels[target]
   b.title=name+'，'+count.textContent+'，占 '+share.textContent+(target<0?'':'，定位到最近一次 '+last.textContent)
   b.setAttribute('aria-label',b.title)
  }}
 })
 let previous=''
 const distribution=(start,length)=>{
  const key=start+':'+length
  if(previous!==key){
   const indices=groups.map(()=>[])
   for(let i=start;i<start+length;i++)indices[bucket[i]].push(i)
   // Use one labelled scale for all six groups. The numeric column
   // always reports the fraction of the entire chosen window.
   const maximum=Math.ceil(Math.max(...indices.map(group=>group.length))/length*20)*5
   ceiling.textContent=maximum+'%'
   groups.forEach((g,i)=>g.fill(indices[i],length,maximum))
   previous=key
  }
  for(const group of groups)group.select(selected)
 }
 const draw=()=>{
  const {start,length}=range(),subset=values.slice(start,start+length),low=Math.min(...subset,bands.p10),high=Math.max(...subset,bands.p90),span=high-low||1,min=locked?.min??low-span*.08,max=locked?.max??high+span*.08
  layout=viewport(svg,['P10','P50','P90']);const {left,right,top,bottom}=layout
  const y=value=>bottom-(value-min)/(max-min)*(bottom-top),x=index=>layout.x(index,length)
  selected=Math.max(start,Math.min(start+length-1,selected))
  svg.setAttribute('data-workbench-chart-view',JSON.stringify({
   min,max,start:labels[start],end:labels[start+length-1],at:labels[selected],mode:bins.hidden?'line':'distribution'
  }))
  svg.replaceChildren()
  for(const [a,b,role] of [['p10','p25','outer'],['p25','p75','middle'],['p75','p90','outer']]){const top=y(bands[b]),bottom=y(bands[a]);add('rect',{class:`valuation-band-${role}`,x:left,y:top,width:right-left,height:Math.max(0,bottom-top)})}
  // Keep all reference lines; label the median first when bands are very close.
  const placed=[]
  for(const key of ['p50','p10','p90']){
   const yy=y(bands[key])
   add('line',{class:'valuation-percentile valuation-'+key,x1:left,y1:yy,x2:right,y2:yy})
   if(yy>=top-2&&yy<=bottom+2&&placed.every(t=>Math.abs(t-yy)>13)){
    add('text',{x:left-7,y:yy+3,'text-anchor':'end'}).textContent=key.toUpperCase()
    placed.push(yy)
   }
  }
  add('polyline',{class:'valuation-line',points:subset.map((value,index)=>`${x(index)},${y(value)}`).join(' ')})
  layout.dates(labels,start,length)
  const xx=x(selected-start)
  add('line',{class:'valuation-crosshair',x1:xx,y1:top,x2:xx,y2:bottom});add('circle',{'data-refresh-key':'valuation:'+labels[selected],'data-refresh-value':values[selected],class:'valuation-dot',cx:xx,cy:y(values[selected]),r:3})
  const value=values[selected]
  if(!bins.hidden)distribution(start,length)
  markRow(selected)
  stamp.textContent=labels[selected];number.textContent=value+' '+unit
  interval.textContent=grade(value)
  delta.textContent='较中位数 '+vs(value)
  showRange(start,length,Boolean(locked&&start+length<labels.length))
  svg.dataset.selectedIndex=String(selected);svg.setAttribute('aria-label',readout.textContent+'；方向键切换时点')
 }
 const move=index=>{
  const {start,length}=range(),next=Math.max(start,Math.min(start+length-1,index))
  if(selected!==next){selected=next;draw()}
 }
 wire(svg,p=>{
  const {start,length}=range()
  move(start+Math.round((p*layout.width-layout.left)/(layout.right-layout.left)*(length-1)))
 },key=>{
  const {start,length}=range()
  move(key==='Home'?start:key==='End'?start+length-1:selected+(key==='ArrowLeft'?-1:1))
 },move)
 buttons.forEach(button=>button.addEventListener('click',()=>{
  locked=null
  count=button.dataset.valuationRange==='all'?labels.length:Number(button.dataset.valuationRange)
  selected=labels.length-1;draw()
 }))
 svg.addEventListener('sherlock-chart-restore',event=>{
  const v=event.detail
  if(!v||![v.min,v.max].every(Number.isFinite)||v.max<=v.min||typeof v.start!=='string'||typeof v.end!=='string')return
  const start=labels.indexOf(v.start),end=labels.indexOf(v.end)
  if(start<0||end<=start)return
  const at=labels.indexOf(v.at)
  locked=v
  selected=at>=start&&at<=end?at:end
  setView(v.mode==='distribution'?'distribution':'line')
  draw();reveal()
 })
 draw();observe(svg,draw)
}

export const VALUATION_BAND_CSS=MARKET_STUDY_CSS+`
.valuation-band-outer{fill:var(--sherlock-chart-2);opacity:.10}
.valuation-band-middle{fill:var(--sherlock-chart-2);opacity:.22}
.valuation-percentile{stroke:var(--sherlock-chart-grid);stroke-width:.7}
.valuation-p50{stroke-dasharray:3 3}
.valuation-line{fill:none;stroke:var(--sherlock-chart-1);stroke-width:1.8;vector-effect:non-scaling-stroke}
.valuation-crosshair{stroke:var(--sherlock-chart-crosshair);stroke-dasharray:3 3}
.valuation-dot{fill:var(--sherlock-surface);stroke:var(--sherlock-chart-1);stroke-width:2}
body[data-sherlock-market] .market-study .valuation-delta{margin-inline-start:auto}
body[data-sherlock-market] .market-study .valuation-readout{column-gap:clamp(6px,2cqi,12px)}
body[data-sherlock-market] .market-study .valuation-bracket{color:var(--sherlock-muted);padding-inline-start:8px;border-inline-start:1px solid var(--sherlock-border)}
@media(max-width:305px){
 body[data-sherlock-market] .market-study .valuation-readout{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline}
 body[data-sherlock-market] .market-study .valuation-readout>span:nth-child(2){grid-row:2}
 body[data-sherlock-market] .market-study .valuation-readout .valuation-bracket{border:0;padding:0;justify-self:end}
 body[data-sherlock-market] .market-study .valuation-readout .valuation-delta{grid-column:2}
}
body[data-sherlock-market] .market-study .valuation-legend{white-space:normal;overflow:visible;line-height:16px;font-size:11px;color:var(--sherlock-muted)}
.valuation-rank-title{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:4px 0}
.valuation-scale{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));font-variant-numeric:tabular-nums}
.valuation-scale>div{background:color-mix(in srgb,var(--sherlock-chart-2) 8%,transparent);text-align:center;overflow-wrap:anywhere;padding:3px 0}
.valuation-scale>div:nth-child(n+2):nth-child(-n+4){background:color-mix(in srgb,var(--sherlock-chart-2) 16%,transparent)}
.valuation-scale>div:nth-child(3){background:color-mix(in srgb,var(--sherlock-chart-2) 25%,transparent)}
.valuation-scale b{display:block;color:var(--sherlock-text);font-size:12px;font-weight:500}
@media(max-width:335px){.valuation-scale b{font-size:11px}}
.valuation-scale>div+div{box-shadow:inset 1px 0 var(--sherlock-surface)}
@media(max-width:256px){
 .valuation-scale b{letter-spacing:-.025em}
}
@media(max-width:300px){
 .valuation-scale.wide-numbers{grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:column}
 .valuation-scale.wide-numbers>div:nth-child(3){grid-area:1/2/3/3;display:flex;flex-direction:column;justify-content:center}
}
@media(max-width:222px){
 .valuation-scale{grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:column}
 .valuation-scale>div:nth-child(3){grid-area:1/2/3/3;display:flex;flex-direction:column;justify-content:center}
}
@layer ework-workbench{
body .market-valuation-band .valuation-rank-title{justify-content:space-between;overflow-wrap:anywhere}
body .market-valuation-band details summary{display:flex!important;align-items:center;flex-wrap:wrap;gap:1px 9px}
body .market-valuation-band .valuation-distribution[hidden]{display:none!important}
body .market-valuation-band .valuation-distribution{
 display:grid;grid-template-rows:22px repeat(6,minmax(26px,1fr));height:clamp(184px,40vh,290px);min-height:184px;
 font:12px/18px var(--sherlock-font-sans);font-variant-numeric:tabular-nums
}
body .market-valuation-band :is(.valuation-bin,.bin-head){
 box-sizing:border-box;display:grid!important;align-items:center;grid-template-columns:91px minmax(0,1fr) minmax(85px,16%) 53px 58px;
 column-gap:10px;text-align:right;width:100%;padding:0 7px!important
}
body .market-valuation-band .bin-head{font-size:11px;color:var(--sherlock-muted)}
body .market-valuation-band button.valuation-bin{
 min-width:0;min-height:26px!important;height:100%!important;
 color:var(--sherlock-text)!important;font:inherit!important;
 background:transparent!important;border:0!important;border-top:1px solid var(--sherlock-border)!important;
 border-radius:0!important;box-shadow:none!important
}
body .market-valuation-band button.valuation-bin:disabled{color:var(--sherlock-muted)!important;opacity:1!important}
body .market-valuation-band .valuation-bin:enabled:hover{background:var(--sherlock-control-bg)!important}
body .market-valuation-band button.valuation-bin[aria-pressed=true]{
 background:var(--sherlock-row-selected)!important;box-shadow:inset 2px 0 var(--sherlock-chart-1)!important
}
body .market-valuation-band button.valuation-bin:focus-visible{outline:2px solid var(--sherlock-control-primary)!important;outline-offset:-2px}
body .market-valuation-band :is(.bin-label,.bin-track){text-align:left}
body .market-valuation-band .bin-last{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--sherlock-muted)}
body .market-valuation-band button .bin-track{height:7px;background:var(--sherlock-surface-muted)}
body .market-valuation-band .bin-track i{display:block;background:var(--sherlock-chart-1);height:100%}
body .market-valuation-band .bin-percent{font-weight:550}
body .market-valuation-band .bin-head .bin-track{display:flex;align-items:baseline;justify-content:space-between}
body .market-valuation-band button .bin-track{position:relative}
body .market-valuation-band button .bin-track::after{
 content:'';position:absolute;inset:0 auto 0 50%;width:1px;background:var(--sherlock-border)
}
@media(max-width:500px){
 body .market-valuation-band .bin-last{display:none}
 body .market-valuation-band :is(.valuation-bin,.bin-head){grid-template-columns:80px minmax(0,1fr) 47px 51px;column-gap:6px}
}
@media(max-width:470px){
 body .market-valuation-band .valuation-grade{display:none!important}
}
@media(min-width:402px) and (max-width:500px){
 body .market-valuation-band.valuation-years .bin-last{display:block}
 body .market-valuation-band.valuation-years :is(.valuation-bin,.bin-head){grid-template-columns:80px minmax(0,1fr) 62px 46px 51px;column-gap:6px}
}
@media(max-width:330px){
 body .market-valuation-band :is(.valuation-bin,.bin-head){
  grid-template-columns:67px minmax(0,1fr) 37px 41px;column-gap:4px;padding-inline:3px!important;font-size:11px!important
 }
}
@media(max-width:234px){
 body .market-valuation-band .bin-head .bin-track{justify-content:flex-end}
 body .market-valuation-band .bin-head .bin-track span:first-child{display:none}
}
@media(max-width:212px){
 body .market-valuation-band :is(.valuation-bin,.bin-head){grid-template-columns:minmax(0,1fr) 42px 48px}
 body .market-valuation-band .bin-track,body .market-valuation-band .bin-head .bin-track{display:none}
}
@media(max-width:300px){
 body .market-valuation-band .valuation-vs{display:none!important}
}
}

`

export function renderValuationBand(spec) {
 const {labels,values,bands,unit}=spec
 if(!Array.isArray(labels)||labels.length<2||labels.length>366||labels.some(label=>typeof label!=='string'||!label.trim()||label.length>100)||
  !Array.isArray(values)||values.length!==labels.length||values.some(value=>!finite(value)||value<=0)||
  !bands||!['p10','p25','p50','p75','p90'].every(key=>finite(bands[key])&&bands[key]>0)||
  !(bands.p10<=bands.p25&&bands.p25<=bands.p50&&bands.p50<=bands.p75&&bands.p75<=bands.p90)||
  typeof unit!=='string'||!unit.trim()||unit.length>20)return null
 const controls=`<div class="valuation-controls" data-market-toolbar data-market-time role="group" aria-label="估值时间范围">${studyRangeButtons(labels,'valuation')}</div>`
 const table=`<details><summary>完整估值数据</summary><table><thead><tr><th>时点</th><th>当前估值 (${esc(unit)})</th></tr></thead><tbody>${labels.map((label,index)=>`<tr><td>${esc(label)}</td><td>${values[index]}</td></tr>`).join('')}</tbody></table></details>`
 const body=`<div class="market-valuation-band">${controls}<div class="valuation-readout" role="status">${esc(labels.at(-1))} · 当前 ${values.at(-1)} ${esc(unit)}</div><svg viewBox="0 0 506 164" preserveAspectRatio="xMidYMid meet" data-series-viewport="v2" role="img" tabindex="0" aria-label="估值分位带；方向键切换时点"></svg><div class="valuation-legend">全样本分位 · P10 ${bands.p10} · P25 ${bands.p25} · P50 ${bands.p50} · P75 ${bands.p75} · P90 ${bands.p90} ${esc(unit)}</div>${table}</div>`
 return {body,script:`(${valuationBandRuntime.toString()})(${json(labels)},${json(values)},${json(bands)},${json(unit)},${marketSeriesViewport.toString()},${observeMarketSeries.toString()},${installMarketStudy.toString()},${marketStudyRanges.toString()});`}
}
