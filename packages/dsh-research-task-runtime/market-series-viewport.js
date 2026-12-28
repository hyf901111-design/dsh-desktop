// Serialized with the trusted market runtimes. One SVG unit is one CSS pixel:
// resize changes plotting coordinates, never the shape or size of its type.
export function marketSeriesViewport(svg, axisLabels) {
 const rect=svg.getBoundingClientRect(),width=Math.round(rect.width)||506,height=Math.round(rect.height)||164
 const left=Math.min(width*.32,Math.max(32,...axisLabels.map(label=>String(label).length*6.5+12))),right=Math.max(left+1,width-8),top=12,bottom=Math.max(top+1,height-26)
 svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('preserveAspectRatio','xMidYMid meet')
 const x=(index,length)=>left+(right-left)*index/Math.max(1,length-1)
 const dates=(labels,start,length,preferred=6)=>{
  const end=start+length-1,first=labels[start],last=labels[end],sameDay=first.slice(0,10)===last.slice(0,10),sameYear=first.slice(0,4)===last.slice(0,4)
  const compact=label=>{
   const iso=label.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|\s)(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/)
   if(iso)return sameDay?iso[4]+(iso[5]==='Z'?'Z':iso[5]||''):(sameYear?'':iso[1].slice(2)+'/')+iso[2]+'/'+iso[3]+' '+iso[4]+(iso[5]==='Z'?'Z':iso[5]||'')
   if(/^\d{4}-\d{2}-\d{2}$/.test(label))return sameYear?label.slice(5).replace('-','/'):label.slice(2).replaceAll('-','/')
   return label.length>12?label.slice(0,11)+'…':label
  }
  const formatted=labels.slice(start,start+length).map(compact),labelWidth=Math.max(54,...formatted.map(label=>[...label].reduce((n,c)=>n+(c.charCodeAt(0)>255?11:6.5),0)))
  const count=Math.max(2,Math.min(length,preferred,Math.floor((right-left)/(labelWidth+32))+1)),indices=[...new Set(Array.from({length:count},(_,i)=>Math.round(i*(length-1)/(count-1))))]
  for(const index of indices){
   const text=svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg','text')
   for(const [key,value] of Object.entries({'data-series-date':'',x:x(index,length),y:height-7,'text-anchor':index===0?'start':index===length-1?'end':'middle'}))text.setAttribute(key,String(value))
   text.textContent=formatted[index]
   const title=svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg','title');title.textContent=labels[start+index];text.appendChild(title);svg.appendChild(text)
  }
 }
 return {width,height,left,right,top,bottom,x,dates}
}

export function observeMarketSeries(svg, draw) {
 const win=svg.ownerDocument.defaultView
 let frame=0,disposed=false,key=''
 const schedule=()=>{
  if(disposed)return
  const rect=svg.getBoundingClientRect(),next=Math.round(rect.width)+':'+Math.round(rect.height)
  if(next===key)return;key=next
  if(frame)return
  if(typeof win.requestAnimationFrame!=='function'){draw();return}
  frame=win.requestAnimationFrame(()=>{frame=0;if(!disposed)draw()})
 }
 const observer=typeof win.ResizeObserver==='function'?new win.ResizeObserver(schedule):null
 observer?.observe(svg);win.addEventListener('resize',schedule)
 const stop=()=>{disposed=true;if(frame)win.cancelAnimationFrame(frame);observer?.disconnect();win.removeEventListener('resize',schedule)}
 win.addEventListener('pagehide',stop,{once:true});schedule()
 return stop
}

// Use calendar names only for contiguous observations of that frequency.
// Twenty trading sessions need not be a calendar month. For saved controls,
// keep the original button order so previously recorded clicks retain meaning.
export function marketStudyRanges(labels,legacy=false) {
 const sequence=read=>{
  const dates=labels.map(read)
  return dates.every((date,i)=>Number.isFinite(date)&&(!i||date===dates[i-1]+1))
 }
 const year=sequence(s=>/^\d{4}年?$/.test(s)?Number(s.slice(0,4)):NaN)
 const quarter=!year&&sequence(s=>/^\d{4}[- ]?Q[1-4]$/i.test(s)?Number(s.slice(0,4))*4+Number(s.at(-1)):NaN)
 const month=!year&&!quarter&&sequence(s=>/^\d{4}-(0[1-9]|1[0-2])$/.test(s)?Number(s.slice(0,4))*12+Number(s.slice(5)):NaN)
 const day=!year&&!quarter&&!month&&sequence(s=>/^\d{4}-\d\d-\d\d$/.test(s)?Date.parse(s)/86400000:NaN)
 const unit=year?'年':quarter?'季':month?'个月':day?'天':'期'
 const choices=legacy?[20,60,240]:year?[5,10,20]:quarter?[4,8,12]:month?[6,12,36]:day?[7,30,90]:[20,60,240]
 const sizes=choices.filter(n=>legacy?n<=labels.length:n<labels.length)
 if(!legacy&&!sizes.length&&labels.length>4)sizes.push(labels.length>6?5:3)
 return [['all','全部'],...sizes.map(n=>[n,n+unit])]
}

export function studyRangeButtons(labels,type){
 return marketStudyRanges(labels).map(([n,label])=>`<button type="button" data-${type}-range="${n}" aria-pressed="${n==='all'}">${label}</button>`).join('')
}

// Runs inside the isolated chart iframe for new and saved study panels.
export function installMarketStudy(root,labels,type,options){
 const controls=root.querySelector('.'+type+'-controls'),views=controls.querySelector('[data-drawdown-view]')?.parentElement
 const time=controls.querySelector('[data-'+type+'-range]').parentElement
 const buttons=[...time.querySelectorAll('[data-'+type+'-range]')]
 if(!controls.hasAttribute('data-market-toolbar')){
  const map=new Map(options(labels,true).map(([count,text])=>[String(count),text]))
  controls.setAttribute('data-market-toolbar','')
  views?.setAttribute('data-market-views','')
  time.setAttribute('data-market-time','')
  for(const b of buttons)b.textContent=map.get(b.getAttribute('data-'+type+'-range'))||b.textContent
 }
 root.classList.add('market-study')
 const doc=root.ownerDocument,make=(parent,tag,text,cls)=>{
  const el=doc.createElement(tag)
  if(cls)el.className=cls
  el.textContent=text
  parent.appendChild(el)
  return el
 }
 const legend=root.querySelector('.'+type+'-legend'),readout=root.querySelector('.'+type+'-readout')
 const table=root.querySelector('details table'),details=table?.closest('details'),summary=details?.querySelector('summary')
 const rows=Array.from(table?.querySelectorAll('tbody tr')||[])
 const times=rows.map((row,i)=>{
  const cell=row.cells[0]
  cell.replaceChildren()
  const b=make(cell,'button',labels[i],'study-date')
  b.type='button';b.tabIndex=-1;b.setAttribute('aria-label','定位到 '+labels[i])
  return b
 })
 let current=-1,frame=0
 const win=doc.defaultView,chart=root.querySelector('svg')
 // Budget space using the rendered toolbar, legend, table header and row.
 // Reserving a fixed height can put the active day outside a short card,
 // even with the disclosure scrolled all the way to the end.
 const display=()=>root.querySelector('.valuation-distribution:not([hidden])')||chart
 const fit=row=>{
  const plot=display()
  const item=row.getBoundingClientRect().height
  if(!item||!plot?.clientHeight||!table.tHead)return
  const bar=summary.offsetHeight
  const head=bar+table.tHead.getBoundingClientRect().height+details.clientTop
  const top=details.getBoundingClientRect().top+win.scrollY
  const budget=Math.floor(win.innerHeight-top+plot.getBoundingClientRect().height-8)
  // Keep the axis labels separate when the entire component is short.
  // In still smaller frames the document can scroll beneath the chart.
  const minimum=plot!==chart?184:type==='valuation'?106:plot.clientWidth>=320?110:126
  const reserve=Math.max(minimum,Math.min(278,Math.round(win.innerHeight*.38)))
  // A single row below a fixed header repeats the readout and hides
  // changes over time. Keep neighbouring records in the room left by
  // the axes. Never shrink a distribution below its six hit targets.
  const nearby=Math.min(3,Math.floor((budget-minimum-head)/item))
  const count=Math.max(1,nearby,Math.min(8,Math.floor((budget-reserve-head)/item)))
  const height=Math.ceil(head+Math.min(count*item,table.offsetHeight-table.tHead.offsetHeight))
  details.style.setProperty('--study-summary',bar+'px')
  details.style.maxHeight=height+'px'
  plot.style.height=Math.max(minimum,Math.min(290,budget-height))+'px'
 }
 // Scroll just the local disclosure. Never move the board or steal focus.
 const reveal=()=>{
  if(frame||!win?.requestAnimationFrame)return
  frame=win.requestAnimationFrame(()=>{
   frame=0
   const row=rows[current]
   if(!details?.open){display()?.style.removeProperty('height');return}
   if(!row||row.hidden)return
   fit(row)
   const a=row.getBoundingClientRect(),box=details.getBoundingClientRect()
   const top=box.top+details.clientTop+summary.offsetHeight+table.tHead.offsetHeight
   if(a.top<top)details.scrollTop+=a.top-top
   else if(a.bottom>box.bottom)details.scrollTop+=a.bottom-box.bottom
  })
 }
 details?.addEventListener('toggle',reveal)
 if(details&&win){
  const observer=typeof win.ResizeObserver==='function'?new win.ResizeObserver(reveal):null
  for(const part of [controls,readout,legend,summary,table.tHead])if(part)observer?.observe(part)
  win.addEventListener('resize',reveal)
  win.addEventListener('pagehide',()=>{
   observer?.disconnect();win.removeEventListener('resize',reveal)
   if(frame)win.cancelAnimationFrame(frame)
  },{once:true})
 }
 const markRow=index=>{
  if(current===index)return
  rows[current]?.removeAttribute('aria-current')
  if(times[current])times[current].tabIndex=-1
  current=index
  rows[index]?.setAttribute('aria-current','true')
  if(times[index])times[index].tabIndex=0
  reveal()
 }
 const label=make(legend,'span','','study-range-label')
 let lastRange
 const showRange=(start,length,locked=false)=>{
  const key=start+":"+length+":"+locked
  if(lastRange===key)return
  lastRange=key
  const end=start+length-1
  rows.forEach((row,index)=>{row.hidden=index<start||index>end})
  if(summary)summary.textContent=(type==='drawdown'?'净值与回撤':'估值')+'明细 · '+length+' 期'
  reveal()
  label.textContent=labels[start]+' – '+labels[end]
  if(type==='valuation'&&length!==labels.length)summary?.appendChild(label)
  for(const b of buttons){
   const key=b.getAttribute('data-'+type+'-range')
   const active=!locked&&end===labels.length-1&&(start===0?key==='all':Number(key)===length)
   b.setAttribute('aria-pressed',String(active))
   const first=key==='all'?0:Math.max(0,labels.length-Number(key))
   b.title=labels[first]+' – '+labels.at(-1)
  }
 }
 const wire=(svg,pick,draw,move)=>{
  table?.addEventListener('click',e=>{
   const row=e.target.closest('tbody tr'),index=rows.indexOf(row)
   if(index!==-1&&!row.hidden)move(index)
  })
  table?.addEventListener('keydown',e=>{
   if(!e.target.classList.contains('study-date')||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
   e.preventDefault()
   const index=times.indexOf(e.target)
   if(e.key==='Home'||e.key==='End')draw(e.key)
   else move(index+(e.key==='ArrowDown'?1:-1))
   times[current]?.focus({preventScroll:true});reveal()
  })
  const pointer=event=>{
   const rect=svg.getBoundingClientRect()
   if(rect.width)pick((event.clientX-rect.left)/rect.width)
  }
  svg.addEventListener('pointermove',pointer)
  svg.addEventListener('click',pointer)
  svg.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
   event.preventDefault();draw(event.key)
  })
 }
 return {buttons,make,markRow,legend,readout,label,showRange,wire,reveal}
}

export const MARKET_STUDY_CSS=`
@layer ework-workbench{
body[data-sherlock-market] .market-study [data-market-time]{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end!important;gap:3px;max-width:100%}
body[data-sherlock-market] .market-study [data-market-time] button{background:transparent!important;color:var(--sherlock-muted)!important;height:auto!important;padding:3px 7px!important;border:1px solid transparent!important;border-radius:5px!important;white-space:nowrap;font:12px var(--sherlock-font-sans);cursor:pointer}
body[data-sherlock-market] .market-study [data-market-time] button:is([aria-pressed="true"],:hover){background:var(--sherlock-control-bg)!important;color:var(--sherlock-text)!important;border-color:var(--sherlock-control-border)!important}
body[data-sherlock-market] .market-study [data-market-time] button[aria-pressed="true"]{font-weight:600!important}
body[data-sherlock-market] .market-study [data-market-views] button{cursor:pointer}
body[data-sherlock-market] .market-study :is(.drawdown-readout,.valuation-readout){display:flex;flex-wrap:wrap;align-items:baseline;column-gap:13px;row-gap:1px;overflow:visible;white-space:normal;font-size:12px;line-height:19px;font-variant-numeric:tabular-nums;color:var(--sherlock-text)}
body[data-sherlock-market] .market-study [role=status]>span{display:inline-flex;align-items:baseline;gap:4px;max-width:100%;overflow-wrap:anywhere;white-space:normal}
body[data-sherlock-market] .market-study [role=status] b{font-size:14px;font-weight:600}
body[data-sherlock-market] .market-study [role=status] .study-caption{color:var(--sherlock-muted);font-size:11px}
body[data-sherlock-market] .market-study .study-separator{position:absolute;overflow:hidden;width:1px;height:1px;clip-path:inset(50%)}
body[data-sherlock-market] .market-study .study-range-label{color:var(--sherlock-muted);margin-inline-start:auto;font:11px var(--sherlock-font-sans);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
body[data-sherlock-market] .market-study svg{display:block;width:100%;height:clamp(134px,calc(100vh - 191px),278px)}
body[data-sherlock-market] .market-study svg text{fill:var(--sherlock-chart-label);font:11px var(--sherlock-font-sans)}
body[data-sherlock-market] .market-study svg:focus-visible{outline:2px solid var(--sherlock-control-primary);outline-offset:-2px}
body[data-sherlock-market] .market-study details :is(td,th){white-space:normal!important;overflow-wrap:anywhere;max-width:none;text-align:right}
body[data-sherlock-market] .market-study details :is(td,th):first-child{text-align:left!important}
body[data-sherlock-market] .market-study details table{margin:0!important;min-width:0!important;width:100%!important}
body[data-sherlock-market] .market-study details>summary::before{top:50%!important;translate:0 -50%}
body[data-sherlock-market] .market-study details tr[hidden]{display:none!important}
body[data-sherlock-market] .market-study details tbody tr{cursor:pointer}
body[data-sherlock-market] .market-study details td{padding-block:2px!important;font-variant-numeric:tabular-nums}
body[data-sherlock-market] .market-study details tr[aria-current=true] td:first-child{box-shadow:inset 2px 0 var(--sherlock-chart-1)}
body[data-sherlock-market] .market-study details td .study-date{max-width:100%;white-space:normal!important;overflow-wrap:anywhere;color:var(--terminal-link,var(--sherlock-text))!important;padding:0!important;border:0!important;background:transparent!important;font:inherit!important;text-align:left;min-height:24px!important;height:auto!important;cursor:pointer}
body[data-sherlock-market] .market-study details td .study-date:hover{text-decoration:underline}
body[data-sherlock-market] .market-study details td .study-date:focus-visible{outline:2px solid var(--sherlock-control-primary);outline-offset:1px}
body[data-sherlock-market] .market-study details tr[aria-current=true] td{background:var(--sherlock-row-selected)!important}
body[data-sherlock-market] .market-study details tr:hover td{background:var(--sherlock-control-bg)!important}
body[data-sherlock-market] .market-study details>summary{position:sticky;top:0;z-index:3;padding-inline:4px;background:var(--sherlock-surface)!important}
body[data-sherlock-market] .market-study details[open] th{top:var(--study-summary,32px)}
@media(max-width:300px){
 body[data-sherlock-market] .market-valuation-band.market-study details td{padding-block:1px!important}
}
@media(max-width:440px){
 body[data-sherlock-market] .market-study svg{height:clamp(126px,calc(100vh - 242px),225px)}
 body[data-sherlock-market] .market-study details :is(td,th){padding-inline:3px!important;font-size:11px!important}
 body[data-sherlock-market] .market-study [data-market-time] button{padding-inline:4px!important}
}
}
`
