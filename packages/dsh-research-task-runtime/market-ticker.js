// A quote remains the latest reported value. Cursor and row selection
// move only through the dated history supplied by the same component.
function tickerRuntime(labels,values){
 const svg=document.querySelector('[data-ticker-spark]'),readout=document.querySelector('[data-ticker-readout]')
 const marker=svg?.querySelector('[data-ticker-marker]'),line=svg?.querySelector('path')
 if(!svg||!readout||!marker||!line||labels.length<2||labels.length!==values.length)return
 const dots=[...svg.querySelectorAll('circle')],known=values.filter(Number.isFinite)
 if(!known.length||dots.length!==known.length)return
 const low=Math.min(...known),high=Math.max(...known),last=labels.length-1
 const details=svg.parentElement.querySelector('.ticker-history')
 const table=details?.querySelector('table'),rows=[...(table?.tBodies[0]?.rows||[])]
 const points=[]
 for(let i=0,j=0;i<values.length;i++)if(values[i]!==null)points[i]=dots[j++]
 const linked=rows.length===labels.length&&!!svg.closest('.ticker-summary')&&!!document.querySelector('style[data-market-reading]')
 let scroll
 if(linked){
  const axis=document.createElement('div')
  axis.className='ticker-axis'
  axis.setAttribute('aria-hidden','true')
  for(const text of [labels[0],labels[last]]){
   const span=document.createElement('span')
   span.textContent=text
   span.title=text
   axis.append(span)
  }
  svg.after(axis)
  scroll=document.createElement('div')
  scroll.className='ticker-history-scroll'
  table.before(scroll)
  scroll.append(table)
 }
 let selected=-1,width=200,radius=1.8
 const x=i=>8+(width-16)*i/last
 const reveal=()=>{
  if(!scroll||!details.open||selected<0)return
  const box=scroll.getBoundingClientRect(),target=rows[selected].getBoundingClientRect()
  const top=box.top+(table.tHead?.offsetHeight||0)
  if(target.bottom>box.bottom)scroll.scrollTop+=target.bottom-box.bottom
  else if(target.top<top)scroll.scrollTop-=top-target.top
 }
 const highlight=(i,on)=>{
  if(i<0)return
  points[i]?.setAttribute('r',on?'3.1':String(radius))
  if(linked){
   rows[i].setAttribute('aria-current',String(on))
   rows[i].tabIndex=on?0:-1
  }
 }
 const mark=()=>{
  marker.setAttribute('x1',String(x(selected)))
  marker.setAttribute('x2',String(x(selected)))
 }
 const show=i=>{
  const next=Math.max(0,Math.min(last,i))
  if(selected===next)return
  highlight(selected,false)
  selected=next
  highlight(selected,true)
  mark()
  const value=values[selected]===null?'未提供':values[selected]+' '+svg.dataset.unit
  readout.textContent=labels[selected]+' · '+value
  svg.setAttribute('aria-label',readout.textContent+'；左右方向键查看历史报价')
  reveal()
 }
 const draw=()=>{
  const height=svg.clientHeight
  if(svg.clientWidth<=16||height<=24)return
  width=svg.clientWidth
  radius=Math.min(1.8,Math.max(.75,(width-16)/last*.25))
  svg.setAttribute('viewBox','0 0 '+width+' '+height)
  const y=v=>high===low?height/2:height-10-(v-low)/(high-low)*(height-20)
  let pen=false,d=''
  values.forEach((value,i)=>{
   if(value===null){pen=false;return}
   const cx=String(x(i)),cy=String(y(value))
   points[i].setAttribute('r',String(i===selected?3.1:radius))
   points[i].setAttribute('cx',cx)
   points[i].setAttribute('cy',cy)
   d+=(pen?'L':'M')+cx+','+cy+' '
   pen=true
  })
  line.setAttribute('d',d)
  marker.setAttribute('y2',String(height-8))
  mark()
  reveal()
 }
 svg.addEventListener('pointermove',event=>{
  // Hit test in SVG units, including viewBox alignment and board zoom.
  const matrix=svg.getScreenCTM?.()
  if(!matrix)return
  const p=svg.createSVGPoint()
  p.x=event.clientX;p.y=event.clientY
  const local=p.matrixTransform(matrix.inverse()).x
  if(Number.isFinite(local))show(Math.round((local-8)/(width-16)*last))
 })
 const navigate=(event,fromRow=false)=>{
  const key=event.key
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(key)&&!(fromRow&&(key==='ArrowUp'||key==='ArrowDown')))return
  event.preventDefault()
  show(key==='Home'?0:key==='End'?last:selected+(key==='ArrowLeft'||key==='ArrowUp'?-1:1))
  if(fromRow)rows[selected].focus({preventScroll:true})
 }
 svg.addEventListener('keydown',event=>navigate(event))
 if(linked){
  rows.forEach((row,i)=>{
   row.tabIndex=-1
   row.addEventListener('focus',()=>show(i))
   row.addEventListener('click',()=>show(i))
   row.addEventListener('keydown',event=>navigate(event,true))
  })
  details.addEventListener('toggle',reveal)
 }
 show(last)
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(draw).observe(svg)
 draw()
}

export const TICKER_RUNTIME=tickerRuntime.toString()
