// This runs only in the chart preview. Match every original row by its
// actual label. The reader can sort, brush or revisit the row without
// changing the source order, the stored table or any numeric text.
export function connectDatedRows(stamps,series,visit,mountDay){
 const pane=document.querySelector('body[data-chart-template]>details .data-scroll')
 const table=pane?.querySelector('table')
 const body=table?.tBodies[0]
 const head=table?.tHead
 if(!body||!head||body.rows.length!==stamps.length)return
 const byStamp=new Map([...body.rows].map(row=>[row.cells[0]?.textContent,row]))
 const rows=stamps.map(t=>byStamp.get(t))
 if(byStamp.size!==stamps.length||rows.some(r=>!r||r.cells[0].children.length))return
 // Some older tables contain derived columns. Highlight a subject only
 // if every original literal in that column agrees with the source.
 const linked=series?.map((item,i)=>rows.every((row,j)=>
  row.cells[i+1]?.textContent===String(item.values[j]??'—')))
 // Keep the sortable column indexes on saved charts. The ECB detail
 // payload repeats each plotted percentage under its basis-qualified
 // name. Suppress only an exact, fully reconciled duplicate in this view.
 if(mountDay&&linked?.every(Boolean)){
  const labels=[...head.rows[0].cells].map(c=>c.dataset.columnLabel??c.textContent.trim())
  for(const [i,item] of series.entries()){
   const col=labels.indexOf(item.name+' 较期初（%）')
   if(col<=series.length||!rows.every(row=>row.cells[col]?.textContent===row.cells[i+1].textContent))continue
   for(const row of [head.rows[0],...rows])row.cells[col].hidden=true
  }
 }
 const jump=rows.map((row,i)=>{
  const button=document.createElement('button')
  button.type='button'
  button.className='source-date'
  button.tabIndex=-1
  button.textContent=stamps[i]
  button.setAttribute('aria-label','在图中查看 '+stamps[i])
  button.addEventListener('click',()=>visit(i))
  row.cells[0].replaceChildren(button)
  return button
 })
 const sheet=document.createElement('style')
 sheet.textContent=`@layer ework-workbench.ework-workbench{
  body table[data-dated-rows] :is(th,td)[hidden]{display:none!important}
  body table[data-dated-rows] button.source-date{
   display:block!important;min-height:20px!important;width:100%!important;margin:0!important;
   padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;
   font:inherit!important;text-align:inherit!important;white-space:nowrap!important;
   color:var(--sherlock-control-primary,var(--sherlock-text))!important;cursor:pointer!important;
  }
  body table[data-dated-rows] .source-date:hover{text-decoration:underline!important}
  body table[data-dated-rows] .source-date:focus-visible{outline:2px solid var(--sherlock-text)!important;outline-offset:-1px}
  body table[data-dated-rows][data-date-frozen] :is(td,th):first-child{
   position:sticky!important;left:0!important;z-index:2!important;
   background:var(--sherlock-surface)!important;box-shadow:inset -1px 0 var(--sherlock-border)!important;
  }
  body table[data-dated-rows][data-date-frozen] thead th:first-child{
   top:0!important;z-index:5!important;background:var(--sherlock-surface-muted)!important;
  }
  body table[data-dated-rows] tbody tr[data-reading-row] td{
   background:var(--sherlock-row-selected)!important;color:var(--sherlock-text)!important;
  }
  body table[data-dated-rows] tbody tr[data-reading-row] td:first-child{
   box-shadow:inset 2px 0 var(--sherlock-control-primary,var(--sherlock-text))!important
  }
  body table[data-dated-rows] tbody tr[data-reading-row] :is(.source-date,[data-reading-value]){
   font-weight:650!important;color:var(--sherlock-text)!important;
  }
  body table[data-dated-rows] [data-reading-value]{outline:1.5px solid var(--sherlock-control-primary,var(--sherlock-text));outline-offset:-2px}
 }`
 document.head.append(sheet)
 table.setAttribute('data-dated-rows','')
 const panel=pane.closest('details')
 let current=-1,active,frame
 const reveal=()=>{
  frame=0
  if(!panel.open||!pane.clientWidth||current<0||pane.hasAttribute('data-conversions'))return
  const row=rows[current],key=row.cells[0]
  const fixed=pane.scrollWidth>pane.clientWidth+1&&key.offsetWidth<pane.clientWidth*.45
  table.toggleAttribute('data-date-frozen',fixed)
  // Limit scrolling to the inner pane. An outside chart click should
  // never move the research canvas or pull focus away from the chart.
  const clip=pane.getBoundingClientRect(),rect=row.getBoundingClientRect()
  const top=clip.top+head.offsetHeight
  if(rect.top<top||rect.bottom>clip.bottom)
   pane.scrollTop+=rect.top-top-(pane.clientHeight-head.offsetHeight-rect.height)/2
  if(active){
   const box=active.getBoundingClientRect(),left=clip.left+(fixed?key.offsetWidth:0)
   if(box.width<=clip.right-left){
    if(box.left<left)pane.scrollLeft+=box.left-left
    else if(box.right>clip.right)pane.scrollLeft+=box.right-clip.right
   }
  }
 }
 const queue=()=>{if(panel.open&&!frame)frame=requestAnimationFrame(reveal)}
 panel.addEventListener('toggle',queue)
 head.addEventListener('click',queue)
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(queue).observe(pane)
 body.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||!e.target.matches('button.source-date'))return
  const i=e.target.closest('tr').sectionRowIndex
  const j={ArrowUp:i-1,ArrowDown:i+1,Home:0,End:body.rows.length-1}
  if(!Object.hasOwn(j,e.key))return
  e.preventDefault()
  const button=body.rows[j[e.key]]?.querySelector('button.source-date')
  if(button){button.focus({preventScroll:true});button.click()}
 })
 const day=mountDay?.(pane,queue)
 return (index,subject)=>{
  if(!rows[index])return
  const cell=linked?.[subject]?rows[index].cells[subject+1]:undefined
  if(current===index&&cell===active)return
  if(current!==-1){
   rows[current].removeAttribute('data-reading-row')
   jump[current].removeAttribute('aria-current')
   jump[current].tabIndex=-1
   active?.removeAttribute('data-reading-value')
  }
  current=index
  day?.(index)
  active=cell
  rows[index].setAttribute('data-reading-row','')
  jump[index].setAttribute('aria-current','date')
  jump[index].tabIndex=0
  active?.setAttribute('data-reading-value','')
  queue()
 }
}
