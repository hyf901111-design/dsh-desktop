import { studyRangeButtons, marketStudyRanges, installMarketStudy, MARKET_STUDY_CSS, marketSeriesViewport, observeMarketSeries } from './market-series-viewport.js'
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const finite=value=>typeof value==='number'&&Number.isFinite(value)
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c')

export function equityDrawdownRuntime(labels,equity,benchmark,unit,viewport,observe,study,options) {
 const root=document.querySelector('.market-equity-drawdown'),svg=root?.querySelector('svg')
 if(!svg||!root.querySelector('[data-drawdown-range]'))return
 const {buttons,readout,legend,label,make,markRow,showRange,wire}=study(root,labels,'drawdown',options)
 const views=[...root.querySelectorAll('[data-drawdown-view]')]
 const add=(name,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',name)
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value))
  svg.appendChild(el);return el
 }
 let start=0,end=labels.length-1,mode='equity',selected=end,peak=0,layout
 const rebased=series=>series.map(value=>value/series[0]*100)
 const indexed=rebased(equity),reference=rebased(benchmark)
 const drawdowns=equity.map(value=>{
  peak=Math.max(peak,value)
  return Number(((value/peak-1)*100).toFixed(4))
 })
 readout.replaceChildren()
 const date=make(readout,'span','','study-caption')
 const metric=(name,cls)=>{
  make(readout,'i',' · ','study-separator')
  const el=make(readout,'span','',cls)
  make(el,'span',name+' ','study-caption')
  return make(el,'b','')
 }
 const value=metric('净值','study-value'),base=metric('基准','study-base'),fall=metric('回撤','study-fall')
 legend.replaceChildren()
 const note=make(legend,'span','')
 legend.appendChild(label)
 const draw=()=>{
  const length=end-start+1,isLoss=mode==='drawdown'
  const primary=isLoss?drawdowns:indexed,points=primary.slice(start,end+1),others=isLoss?[]:reference.slice(start,end+1)
  const low=Math.min(...points,...others),high=isLoss?0:Math.max(...points,...others)
  const span=high-low||1,min=low-span*.08,max=isLoss?0:high+span*.08,step=(max-min)/4
  const digits=Math.min(8,Math.max(0,Math.ceil(-Math.log10(step))+1))
  const axis=Array.from({length:5},(_,i)=>Number((max-i*step).toFixed(digits))+(isLoss?'%':''))
  layout=viewport(svg,axis)
  const {left,right,top,bottom}=layout,x=i=>layout.x(i,length),y=v=>bottom-(v-min)/(max-min)*(bottom-top)
  const path=list=>list.map((v,i)=>x(i)+','+y(v)).join(' ')
  svg.replaceChildren()
  if(isLoss)add('polygon',{class:'drawdown-area',points:left+','+y(0)+' '+path(points)+' '+right+','+y(0)})
  for(let i=0;i<5;i++){
   const yy=y(max-step*i)
   add('line',{class:'drawdown-grid',x1:left,y1:yy,x2:right,y2:yy})
   add('text',{x:left-7,y:yy+3,'text-anchor':'end'}).textContent=axis[i]
  }
  if(!isLoss)add('polyline',{class:'drawdown-benchmark',points:path(others)})
  add('polyline',{class:'drawdown-primary',points:path(points)})
  layout.dates(labels,start,length)
  selected=Math.max(start,Math.min(end,selected))
  const xx=x(selected-start)
  add('line',{class:'drawdown-crosshair',x1:xx,y1:top,x2:xx,y2:bottom})
  add('circle',{class:'drawdown-dot',cx:xx,cy:y(primary[selected]),r:3})
  if(!isLoss)add('circle',{class:'drawdown-dot drawdown-ref',cx:xx,cy:y(reference[selected]),r:3})
  markRow(selected)
  date.textContent=labels[selected]
  value.textContent=equity[selected]+' '+unit
  base.textContent=benchmark[selected]+' '+unit
  fall.textContent=drawdowns[selected]+'%'
  note.textContent=isLoss?'相对历史峰值 · 区间最深回撤 '+low+'%':'全样本首期 = 100 · 净值 '+indexed[selected].toFixed(2)+' · 基准 '+reference[selected].toFixed(2)
  root.dataset.mode=mode
  svg.dataset.selectedIndex=String(selected)
  svg.setAttribute('aria-label',readout.textContent+'。'+note.textContent+'。方向键切换时点')
  svg.setAttribute('data-workbench-chart-view',JSON.stringify({mode,start:labels[start],end:labels[end],at:labels[selected]}))
  showRange(start,length)
  views.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.drawdownView===mode)))
 }
 const move=index=>{
  const next=Math.max(start,Math.min(end,index))
  if(selected!==next){selected=next;draw()}
 }
 wire(svg,p=>move(start+Math.round((p*layout.width-layout.left)/(layout.right-layout.left)*(end-start))),
  key=>move(key==='Home'?start:key==='End'?end:selected+(key==='ArrowLeft'?-1:1)),move)
 buttons.forEach(b=>b.addEventListener('click',()=>{
  end=selected=labels.length-1
  start=b.dataset.drawdownRange==='all'?0:Math.max(0,labels.length-Number(b.dataset.drawdownRange))
  draw()
 }))
 views.forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.drawdownView;draw()}))
 svg.addEventListener('sherlock-chart-restore',e=>{
  const v=e.detail
  if(!v||!['equity','drawdown'].includes(v.mode))return
  const i=labels.indexOf(v.start),j=labels.indexOf(v.end)
  if(i<0||j<=i)return
  const at=labels.indexOf(v.at)
  start=i;end=j;selected=at>=i&&at<=j?at:j;mode=v.mode;draw()
 })
 draw();observe(svg,draw)
}

export const EQUITY_DRAWDOWN_CSS=MARKET_STUDY_CSS+`
.drawdown-grid{stroke:var(--sherlock-chart-grid);stroke-width:.7}
.drawdown-area{fill:var(--sherlock-chart-1);opacity:.14}
.drawdown-primary,.drawdown-benchmark{fill:none;stroke-width:1.7;vector-effect:non-scaling-stroke}
.drawdown-primary{stroke:var(--sherlock-chart-1)}
.drawdown-benchmark{stroke:var(--sherlock-chart-2)}
.drawdown-crosshair{stroke:var(--sherlock-chart-crosshair);stroke-dasharray:3 3}
.drawdown-dot{fill:var(--sherlock-surface);stroke:var(--sherlock-chart-1);stroke-width:2}
.drawdown-ref{stroke:var(--sherlock-chart-2)}
.market-study .drawdown-legend{display:flex;flex-wrap:wrap;gap:2px 10px;line-height:17px;color:var(--sherlock-muted);font-size:11px;font-variant-numeric:tabular-nums}
.market-study[data-mode=equity] :is(.study-value,.study-base)::before,.market-study[data-mode=drawdown] .study-fall::before{content:"";align-self:center;flex:none;width:8px;height:8px;border-radius:50%;background:var(--sherlock-chart-1)}
.market-study[data-mode=equity] .study-base::before{background:var(--sherlock-chart-2)}
@media(max-width:454px){
 body[data-sherlock-market] .market-study .drawdown-readout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:6px}
 .market-study .study-fall{grid-row:1;grid-column:2}
 .market-study .study-value,.market-study .study-base{grid-row:2}
 .market-study .drawdown-readout :is(.study-fall,.study-base){justify-self:end}
 body[data-sherlock-market] .market-study .drawdown-readout b{font-size:13px;min-width:0}
}
`

export function renderEquityDrawdown(spec) {
 const {labels,equity,benchmark,unit}=spec
 if(!Array.isArray(labels)||labels.length<2||labels.length>366||labels.some(label=>typeof label!=='string'||!label.trim()||label.length>100)||
  !Array.isArray(equity)||equity.length!==labels.length||equity.some(value=>!finite(value)||value<=0)||
  !Array.isArray(benchmark)||benchmark.length!==labels.length||benchmark.some(value=>!finite(value)||value<=0)||
  typeof unit!=='string'||!unit.trim()||unit.length>20)return null
 let peak=0;const drawdowns=equity.map(value=>{peak=Math.max(peak,value);return Number(((value/peak-1)*100).toFixed(4))})
 const controls=`<div class="drawdown-controls" data-market-toolbar><div data-market-views role="group" aria-label="视图"><button type="button" data-drawdown-view="equity" aria-pressed="true">净值对比</button><button type="button" data-drawdown-view="drawdown" aria-pressed="false">回撤</button></div><div data-market-time role="group" aria-label="时间范围">${studyRangeButtons(labels,'drawdown')}</div></div>`
 const last=labels.length-1,table=`<details><summary>完整净值与回撤数据</summary><table><thead><tr><th>时点</th><th>净值 (${esc(unit)})</th><th>基准 (${esc(unit)})</th><th>回撤</th></tr></thead><tbody>${labels.map((label,index)=>`<tr><td>${esc(label)}</td><td>${equity[index]}</td><td>${benchmark[index]}</td><td>${drawdowns[index]}%</td></tr>`).join('')}</tbody></table></details>`
 const body=`<div class="market-equity-drawdown">${controls}<div class="drawdown-readout" role="status">${esc(labels[last])} · 净值 ${equity[last]} ${esc(unit)} · 基准 ${benchmark[last]} ${esc(unit)} · 回撤 ${drawdowns[last]}%</div><svg viewBox="0 0 506 164" preserveAspectRatio="xMidYMid meet" data-series-viewport="v2" role="img" tabindex="0" aria-label="净值与回撤；方向键切换时点"></svg><div class="drawdown-legend">两条序列以首期为 100</div>${table}</div>`
 return {body,script:`(${equityDrawdownRuntime.toString()})(${json(labels)},${json(equity)},${json(benchmark)},${json(unit)},${marketSeriesViewport.toString()},${observeMarketSeries.toString()},${installMarketStudy.toString()},${marketStudyRanges.toString()});`}
}
