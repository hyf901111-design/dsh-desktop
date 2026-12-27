// This function also runs in older trusted previews. It reads the original
// flex weights, before rounding for display, and keeps tile and row order.
export function heatmapRuntime() {
 const chart=document.querySelector('.market-heatmap'),details=document.querySelector('.market-heat-data')
 const readout=document.querySelector('.market-heat-readout'),scale=document.querySelector('.market-scale')
 const table=details?.querySelector('table'),tiles=[...document.querySelectorAll('.market-tile')]
 const rows=[...(table?.tBodies[0]?.rows||[])]
 if(!chart||!scale||!readout||!details||!tiles.length||rows.length!==tiles.length||chart.closest('.market-heat-layout'))return
 const weights=tiles.map(tile=>Number(tile.style.flexGrow))
 if(weights.some(v=>!Number.isFinite(v)||v<=0)||rows.some(row=>row.cells.length!==3))return

 const element=name=>{const el=document.createElement('div');el.className='market-heat-'+name;return el}
 const layout=element('layout'),plot=element('plot'),scroll=element('scroll')
 chart.before(layout)
 layout.append(plot,details)
 plot.append(chart,scale,readout)
 table.before(scroll)
 scroll.append(table)
 const heading=details.querySelector('summary')
 if(heading)heading.textContent='明细 · '+rows.length+' 项'
 const absolute=tiles[0].querySelector('small')?.textContent.includes('样本内权重')
 const label=document.createElement('strong')
 const reading=title=>{
  const span=document.createElement('span'),prefix=document.createElement('span')
  prefix.textContent=' · '+title+' '
  span.append(prefix)
  const value=document.createTextNode('')
  span.append(value)
  readout.append(span)
  return value
 }
 readout.replaceChildren(label)
 const weightValue=reading(absolute?'样本内权重':'权重'),moveValue=reading('涨跌')
 const headers=table.tHead?.rows[0]?.cells
 if(headers?.length===3)headers[1].textContent=absolute?'样本权重':'权重'
 scale.setAttribute('aria-label','面积表示权重，颜色表示涨跌幅，超过正负 3% 按同侧最深色显示')
 scale.replaceChildren()
 for(const value of ['−3%','面积按权重','+3%']){
  const part=document.createElement('span')
  part.textContent=value
  scale.append(part)
 }

 // Divide adjacent items by weight. Within small groups compare both
 // directions, keeping the one that fits more whole prices and labels.
 // Neither text nor borders can inflate the area of a small holding.
 const prefix=[0]
 for(const weight of weights)prefix.push(prefix.at(-1)+weight)
 const partition=(first,end,x,y,w,h)=>{
  if(end===first+1){
   const price=w>=52&&h>=22
   return {prices:Number(price),names:Number(price&&h>=40),boxes:[{x,y,w,h}]}
  }
  let mid=first+1
  while(mid+1<end&&prefix[mid]+prefix[mid+1]<prefix[first]+prefix[end])mid++
  const total=prefix[end]-prefix[first],fraction=total?(prefix[mid]-prefix[first])/total:0
  const split=across=>{
   const dx=across?w*fraction:0,dy=across?0:h*fraction
   const a=partition(first,mid,x,y,across?dx:w,across?h:dy)
   const b=partition(mid,end,x+dx,y+dy,w-dx,h-dy)
   return {prices:a.prices+b.prices,names:a.names+b.names,boxes:a.boxes.concat(b.boxes)}
  }
  const regular=split(w>h)
  if(end-first>5||regular.names===end-first)return regular
  const other=split(w<=h)
  return other.prices>regular.prices||(other.prices===regular.prices&&other.names>regular.names)?other:regular
 }
 const draw=()=>{
  const width=chart.clientWidth,height=chart.clientHeight
  if(!width||!height)return
  const {boxes}=partition(0,tiles.length,0,0,width,height)
  boxes.forEach(({x,y,w,h},i)=>Object.assign(tiles[i].style,{
   left:x/width*100+'%',top:y/height*100+'%',width:w/width*100+'%',height:h/height*100+'%'
  }))
 }
 chart.style.setProperty('--heat-rows',String(Math.ceil(Math.sqrt(tiles.length))))
 // One tab stop in each pane. Pointer preview does not move focus.
 let active=-1
 const mark=(index,current)=>{
  const tile=tiles[index],row=rows[index]
  tile.dataset.selected=String(current)
  tile.setAttribute('aria-pressed',String(current))
  row.setAttribute('aria-current',String(current))
  tile.tabIndex=row.tabIndex=current?0:-1
 }
 const select=(index,reveal=false)=>{
  const tile=tiles[index],row=rows[index]
  if(active!==index){
   if(active>=0)mark(active,false)
   mark(index,true)
   active=index
   label.textContent=row.cells[0].textContent
   weightValue.data=row.cells[1].textContent
   moveValue.data=row.cells[2].textContent
   readout.title=tile.getAttribute('aria-label')
   readout.setAttribute('aria-label',readout.title)
  }
  if(!reveal||!details.open)return
  const box=scroll.getBoundingClientRect(),target=row.getBoundingClientRect()
  const top=box.top+(table.tHead?.offsetHeight||0)
  if(target.bottom>box.bottom)scroll.scrollTop+=target.bottom-box.bottom
  else if(target.top<top)scroll.scrollTop-=top-target.top
 }
 const navigate=(event,index,list)=>{
  const key=event.key
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(key))return
  event.preventDefault()
  const delta=key==='ArrowLeft'||key==='ArrowUp'?-1:1
  const next=key==='Home'?0:key==='End'?list.length-1:Math.max(0,Math.min(list.length-1,index+delta))
  list[next].focus({preventScroll:true})
 }
 tiles.forEach((tile,index)=>{
  const row=rows[index],price=row.cells[2]
  const change=Number(price.textContent.replace('%',''))
  const tone=change>0?'positive':change<0?'negative':'neutral'
  price.dataset.tone=tone
  tile.dataset.tone=tone
  // A flat return has its own neutral fill, independent of selection.
  const ink=tone==='neutral'?'muted':'market-'+tone
  const strength=change?14+Math.min(Math.abs(change)/3,1)*32:12
  const fill='color-mix(in srgb,var(--sherlock-'+ink+') '+strength+'%,var(--sherlock-surface))'
  tile.style.background=fill
  row.style.setProperty('--heat-key',fill)
  mark(index,false)
  row.setAttribute('aria-label',tile.getAttribute('aria-label'))
  for(const node of [tile,row]){
   node.addEventListener('focus',()=>select(index,true))
   node.addEventListener('click',()=>select(index,true))
   node.addEventListener('keydown',event=>{
    if(node===row&&(event.key==='Enter'||event.key===' ')){event.preventDefault();select(index,true)}
    else navigate(event,index,node===tile?tiles:rows)
   })
  }
  tile.addEventListener('pointerenter',()=>select(index,true))
 })
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(draw).observe(chart)
 draw()
 select(0)
}

export const HEATMAP_RUNTIME=heatmapRuntime.toString()

// The matrix and the list are two readings of the same observations.
// Keep numbers indivisible and let the key take over below label size.
export const HEATMAP_CSS=`
@layer ework-workbench.market-heat{
 body[data-sherlock-market="heatmap"]{font-variant-numeric:tabular-nums}
 body .market-heat-layout{
  display:grid;grid-template-columns:minmax(0,1fr);gap:8px;min-width:0;
  color:var(--sherlock-text);font-variant-numeric:tabular-nums
 }
 body .market-heat-plot{min-width:0;container:heat-plot / inline-size;display:flex;flex-direction:column}
 body .market-heat-layout .market-heatmap{
  position:relative;display:block!important;min-height:0!important;
  height:clamp(108px,calc(80px + var(--heat-rows,2)*24px),230px)!important;
  overflow:hidden;border-radius:3px;flex:1 0 auto
 }
 body .market-heat-layout .market-heat-row{display:contents!important}
 body .market-heatmap button.market-tile{
  position:absolute;box-sizing:border-box;min-width:0!important;min-height:0!important;
  display:flex!important;align-items:center;justify-content:center;gap:2px!important;
  margin:0!important;padding:0!important;border:0!important;border-radius:0!important;
  color:var(--sherlock-text)!important;box-shadow:inset 0 0 0 .6px var(--sherlock-surface)!important;
  font:inherit;text-align:center;appearance:none;cursor:pointer;overflow:hidden;container:heat-tile / size
 }
 body .market-heatmap .market-tile:is([data-selected=true],:focus-visible){
  z-index:1;outline:2px solid var(--sherlock-control-primary)!important;outline-offset:-2px
 }
 body .market-heatmap .market-tile :is(strong,span,small){
  display:none!important;box-sizing:border-box;flex:none;max-width:calc(100% - 6px);
  margin:0!important;line-height:16px!important;white-space:nowrap!important;overflow:hidden;
  text-overflow:ellipsis;color:inherit!important;font-variant-numeric:tabular-nums
 }
 @container heat-tile (min-width:52px) and (min-height:22px){
  body .market-heatmap .market-tile span{display:block!important;font-size:clamp(11px,19cqw,12px)!important;font-weight:600}
 }
 @container heat-tile (min-width:52px) and (min-height:40px){
  body .market-heatmap .market-tile strong{display:block!important;font-size:clamp(11px,19cqw,12px)!important;font-weight:500}
 }
 @container heat-tile (min-width:117px) and (min-height:66px){
  body .market-heatmap .market-tile small{display:block!important;font-size:11px!important;font-weight:400}
 }
 body .market-heat-plot .market-scale{
  display:flex;align-items:center;justify-content:space-between;gap:4px;margin:6px 0 0!important;
  line-height:16px;font-size:11px;color:var(--sherlock-muted);white-space:nowrap
 }
 body .market-heat-plot .market-scale span:is(:first-child,:last-child){
  display:inline-flex;align-items:center;gap:4px
 }
 body .market-heat-plot .market-scale span:is(:first-child,:last-child)::before{
  content:'';width:9px;height:9px;background:color-mix(in srgb,var(--sherlock-market-negative) 46%,var(--sherlock-surface))
 }
 body .market-heat-plot .market-scale span:last-child::before{
  background:color-mix(in srgb,var(--sherlock-market-positive) 46%,var(--sherlock-surface))
 }
 body .market-heat-layout .market-heat-data{
  max-height:none!important;margin:0!important;padding:0!important;min-width:0;overflow:visible!important
 }
 body .market-heat-layout .market-heat-data summary{
  margin:0!important;padding-block:3px!important;min-height:22px!important;
  line-height:18px!important;font-size:11px!important
 }
 body .market-heat-layout .market-heat-scroll{
  /* Use whole rows, independent of the previous panel height. */
  min-width:0;max-height:182px;overflow:auto;overscroll-behavior:contain
 }
 body .market-heat-scroll table{
  width:100%!important;max-width:100%!important;min-width:0!important;
  table-layout:fixed!important;margin:0!important;border-spacing:0!important
 }
 body .market-heat-scroll thead{position:sticky!important;top:0;z-index:2}
 body .market-heat-scroll table :is(th,td){
  padding:4px 5px!important;font-size:12px!important;line-height:18px!important;
  white-space:nowrap!important;text-align:right!important;font-variant-numeric:tabular-nums
 }
 body .market-heat-scroll table :is(th,td):first-child{
  text-align:left!important;overflow:hidden!important;text-overflow:ellipsis
 }
 body .market-heat-scroll table :is(th,td):not(:first-child){width:29%!important}
 body .market-heat-scroll table th{
  font-size:11px!important;color:color-mix(in srgb,var(--sherlock-muted) 72%,var(--sherlock-text))!important
 }
 :root[data-workbench-style=enterprise] body .market-heat-scroll table th{color:var(--sherlock-text)!important}
 body .market-heat-scroll tr[aria-current]{cursor:pointer}
 body .market-heat-scroll tr[aria-current=true] td{
  background:color-mix(in srgb,var(--sherlock-control-primary) 8%,var(--sherlock-surface))!important
 }
 body .market-heat-scroll tr:focus-visible{outline:1px solid var(--sherlock-control-primary);outline-offset:-1px}
 body .market-heat-scroll td:first-child::before{
  content:'';width:9px;height:9px;display:inline-block;background:var(--heat-key);margin-right:5px
 }
 body .market-heat-scroll tr[aria-current=true] td:first-child::before{
  outline:1px solid var(--sherlock-control-primary);outline-offset:1px
 }
 body .market-heat-readout{
  margin-top:5px!important;border-top:1px solid var(--sherlock-border);padding:5px 0 0;
  display:flex;gap:8px;align-items:baseline;white-space:nowrap;
  font-size:12px!important;color:var(--sherlock-text);line-height:18px!important
 }
 body .market-heat-readout strong{
  margin-right:auto;overflow:hidden;text-overflow:ellipsis;font-weight:550
 }
 body .market-heat-readout>span{flex:none}
 body .market-heat-readout>span span{color:var(--sherlock-muted);font-size:11px}
 body .market-heat-layout :is(.market-scale,.market-heat-readout>span span,.market-heat-data summary){
  color:color-mix(in srgb,var(--sherlock-muted) 76%,var(--sherlock-text))!important
 }
 @container heat-plot (max-width:282px){
  body .market-heat-readout{gap:4px}
  body .market-heat-readout>span{min-width:28%;text-align:right}
  body .market-heat-readout>span span{display:none}
 }
 body .market-heat-scroll td[data-tone=positive]{
  color:color-mix(in srgb,var(--sherlock-market-positive) 60%,var(--sherlock-text))!important
 }
 body .market-heat-scroll td[data-tone=negative]{
  color:color-mix(in srgb,var(--sherlock-market-negative) 62%,var(--sherlock-text))!important
 }
 @media(max-width:275px){
  body .market-heat-scroll table :is(th,td){padding-inline:2px!important;font-size:11px!important}
  body .market-heat-scroll table :is(th,td):not(:first-child){width:30%!important}
  body .market-heat-scroll td:first-child::before{width:6px;height:6px;margin-right:4px}
  body .market-heat-readout{font-size:11px!important}
 }
 @media(min-width:554px){
  body .market-heat-layout:has(.market-heat-data[open]){
   grid-template-columns:minmax(0,1fr) clamp(218px,36%,345px);gap:14px;align-items:stretch
  }
  body .market-heat-layout .market-heatmap{
   height:clamp(82px,calc(32px + var(--heat-rows,2)*26px),256px)!important
  }
  body .market-heat-layout .market-heat-scroll{max-height:338px}
  body .market-heat-layout .market-heat-data{border-top:0!important}
 }
}
`
