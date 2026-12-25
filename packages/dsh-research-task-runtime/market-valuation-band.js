import { studyRangeButtons, marketStudyRanges, installMarketStudy, MARKET_STUDY_CSS, marketSeriesViewport, observeMarketSeries } from './market-series-viewport.js'
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const finite=value=>typeof value==='number'&&Number.isFinite(value)
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c')

export function valuationBandRuntime(labels,values,bands,unit,viewport,observe,study,options) {
 const root=document.querySelector('.market-valuation-band'),svg=root?.querySelector('svg')
 if(!svg||!root.querySelector('[data-valuation-range]'))return
 const {buttons,readout,legend,label,make,markRow,showRange,wire}=study(root,labels,'valuation',options)
 readout.replaceChildren()
 const stamp=make(readout,'span','','study-caption')
 const valuation=make(readout,'span','')
 make(valuation,'i',' · ','study-separator')
 make(valuation,'span','当前 ','study-caption')
 const number=make(valuation,'b','')
 const interval=make(readout,'span','','valuation-bracket')
 const delta=make(readout,'span','','study-caption valuation-delta')
 legend.replaceChildren()
 const title=make(legend,'div','','valuation-rank-title')
 make(title,'span','全样本分位 · '+unit)
 title.appendChild(label)
 const scale=make(legend,'div','','valuation-scale')
 for(const key of ['p10','p25','p50','p75','p90']){
  const cell=make(scale,'div','')
  make(cell,'span',key==='p50'?'中位数':key.toUpperCase())
  make(cell,'b',bands[key])
 }
 const ns='http://www.w3.org/2000/svg',add=(name,attributes)=>{const el=document.createElementNS(ns,name);for(const [key,value] of Object.entries(attributes))el.setAttribute(key,String(value));svg.appendChild(el);return el}
 let count=labels.length,selected=labels.length-1,locked=null,layout
 const range=()=>{if(locked){const start=labels.indexOf(locked.start),end=labels.indexOf(locked.end);return {start,length:end-start+1}}return {start:Math.max(0,labels.length-count),length:Math.min(count,labels.length)}}
 const grade=value=>value<bands.p10?'低于 P10':value<bands.p25?'P10–P25':value<bands.p50?'P25–P50':value<bands.p75?'P50–P75':value<bands.p90?'P75–P90':value===bands.p90?'P90':'高于 P90'
 const draw=()=>{
  const {start,length}=range(),subset=values.slice(start,start+length),low=Math.min(...subset,bands.p10),high=Math.max(...subset,bands.p90),span=high-low||1,min=locked?.min??low-span*.08,max=locked?.max??high+span*.08
  layout=viewport(svg,['P10','P50','P90']);const {left,right,top,bottom}=layout
  const y=value=>bottom-(value-min)/(max-min)*(bottom-top),x=index=>layout.x(index,length)
  svg.setAttribute('data-workbench-chart-view',JSON.stringify({min,max,start:labels[start],end:labels[start+length-1]}))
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
  selected=Math.max(start,Math.min(start+length-1,selected));const xx=x(selected-start)
  add('line',{class:'valuation-crosshair',x1:xx,y1:top,x2:xx,y2:bottom});add('circle',{'data-refresh-key':'valuation:'+labels[selected],'data-refresh-value':values[selected],class:'valuation-dot',cx:xx,cy:y(values[selected]),r:3})
  const value=values[selected],pct=(value/bands.p50-1)*100
  markRow(selected)
  stamp.textContent=labels[selected];number.textContent=value+' '+unit
  interval.textContent=' · '+grade(value)
  delta.textContent='较中位数 '+(pct>0?'+':'')+pct.toFixed(1)+'%'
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
  locked=v;selected=end;draw()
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
body[data-sherlock-market] .market-study .valuation-legend{white-space:normal;overflow:visible;line-height:16px;font-size:11px;color:var(--sherlock-muted)}
.valuation-rank-title{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:4px 0}
.valuation-scale{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));font-variant-numeric:tabular-nums}
.valuation-scale>div{background:color-mix(in srgb,var(--sherlock-chart-2) 8%,transparent);text-align:center;overflow-wrap:anywhere;padding:3px 0}
.valuation-scale>div:nth-child(n+2):nth-child(-n+4){background:color-mix(in srgb,var(--sherlock-chart-2) 16%,transparent)}
.valuation-scale>div:nth-child(3){background:color-mix(in srgb,var(--sherlock-chart-2) 25%,transparent)}
.valuation-scale b{display:block;color:var(--sherlock-text);font-size:12px;font-weight:500}
@media(max-width:335px){.valuation-scale b{font-size:11px}}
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
