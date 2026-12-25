// Offer a date-first reading of an independently reconciled set of
// conversions. Reuse the existing source drawer and keep its complete,
// sortable table in place. No amount or rate comes from rendered text.
export function mountDatedConversion(pane,reveal,labels,series,source,visit){
 const bar=document.querySelector('.component-reading-tabs')
 if(!bar||!source||!series||bar.querySelector('[data-source-day]'))return
 const make=(parent,tag,text)=>{
  const node=document.createElement(tag)
  if(text!==undefined)node.textContent=text
  parent.append(node)
  return node
 }
 const style=make(document.head,'style')
 style.textContent=`@layer ework-workbench.ework-workbench{
  body:not([data-component-reading-tabs=expanded]) .component-reading-tabs :is(.source-switch,.source-calendar),
  body .component-reading-tabs .source-calendar[hidden],
  body .data-scroll:not([data-conversions]) .source-fixing,
  body .data-scroll[data-conversions] table[data-dated-rows]{display:none!important}
  body[data-component-reading-tabs=expanded] .component-reading-tabs:has(.source-switch){
   flex:none;flex-wrap:wrap;min-height:34px;box-sizing:border-box;height:auto!important;gap:6px 10px;
   border-bottom:1px solid var(--sherlock-border);padding:4px 0 7px
  }
  body .component-reading-tabs :is(.source-switch,.source-calendar){
   display:flex;align-items:center;gap:3px;font-size:12px;line-height:16px;min-width:0
  }
  body .component-reading-tabs .source-calendar{margin-inline-start:auto;font-variant-numeric:tabular-nums}
  body .component-reading-tabs :is(.source-switch,.source-calendar) :is(select,button){
   display:inline-flex!important;align-items:center;justify-content:center;cursor:pointer;font:inherit!important;
   color:var(--sherlock-text)!important;background:var(--sherlock-surface)!important;
   border:1px solid var(--sherlock-border)!important;border-radius:0!important;
   height:28px!important;min-width:26px!important;width:auto!important;padding:0 6px!important;
  }
  body .component-reading-tabs .source-switch button{border-color:transparent!important}
  body .component-reading-tabs .source-switch button[aria-pressed=true]{
   color:var(--sherlock-control-primary)!important;border-bottom:2px solid currentColor!important;font-weight:600!important
  }
  body .component-reading-tabs .source-calendar button{font-size:17px!important}
  body .component-reading-tabs .source-calendar button:disabled{opacity:.4;cursor:default}
  body .component-reading-tabs :is(.source-switch,.source-calendar) :focus-visible{
   outline:2px solid var(--sherlock-control-primary)!important;outline-offset:0
  }
  body .source-fixing{
   container-type:inline-size;min-width:0;display:block;color:var(--sherlock-text);
   font:12px/1.45 var(--sherlock-font-sans,system-ui);font-variant-numeric:tabular-nums
  }
  body .source-fixing :is(.source-caption,dl){
   display:grid!important;align-items:baseline;grid-template-columns:minmax(56px,1fr) minmax(122px,2fr) minmax(95px,1fr);
   margin:0!important;padding:6px 2px!important;gap:3px;border-bottom:1px solid var(--sherlock-border)
  }
  body .source-fixing .source-caption{padding-top:0!important;color:var(--sherlock-muted);font-size:11px}
  body .source-fixing :is(dt,dd){margin:0!important;overflow-wrap:anywhere}
  body .source-fixing dt{font-weight:600}
  body .source-fixing small{color:var(--sherlock-muted);display:block;font-size:11px;line-height:15px;margin-top:1px}
  body .source-fixing :is(dd,.source-caption>span):last-child{text-align:right}
  @container(max-width:305px){
   body .source-fixing :is(.source-caption,dl){grid-template-columns:minmax(min(89px,42%),1fr) minmax(0,2fr)}
   body .source-fixing .source-caption>span:first-child{display:none}
   body .source-fixing .source-caption>span:last-child{grid-column:1;grid-row:1;text-align:left}
   body .source-fixing .source-caption>span:nth-child(2){grid-column:2;text-align:right}
   body .source-fixing dd:last-child{grid-column:1;grid-row:2;text-align:left!important}
   body .source-fixing dd:first-of-type{grid-column:2;grid-row:1/3;text-align:right}
  }
 }`
 const controls=(name,label)=>{
  const group=make(bar,'div')
  group.className=name
  group.setAttribute('role','group')
  group.setAttribute('aria-label',label)
  return group
 }
 const views=controls('source-switch','核对方式')
 const full=make(views,'button','原表')
 full.type='button'
 full.dataset.sourceTable=''
 full.setAttribute('aria-pressed','true')
 const mode=make(views,'button','按日核对')
 mode.type='button'
 mode.dataset.sourceDay=''
 mode.setAttribute('aria-pressed','false')
 const paper=make(pane,'section')
 paper.className='source-fixing'
 paper.setAttribute('aria-label','逐日核对人民币换算')
 const tools=controls('source-calendar','切换公布日')
 tools.hidden=true
 const arrow=(title,delta)=>{
  const b=make(tools,'button',delta<0?'‹':'›')
  b.type='button'
  b.setAttribute('aria-label',title)
  b.addEventListener('click',()=>{
   const focused=document.activeElement===b
   visit(date.selectedIndex+delta)
   if(focused&&b.disabled)date.focus({preventScroll:true})
  })
  return b
 }
 const prev=arrow('上一公布日',-1),date=make(tools,'select')
 date.setAttribute('aria-label','汇率公布日')
 for(const stamp of labels)make(date,'option',stamp)
 date.addEventListener('change',()=>visit(date.selectedIndex))
 const next=arrow('下一公布日',1)
 const heading=make(paper,'div')
 heading.className='source-caption'
 for(const title of ['币种','折合人民币','较 '+source.basis])make(heading,'span',title)
 const receipt=source.items.map(({amount,currency})=>{
  const line=make(paper,'dl')
  make(line,'dt',amount+' '+currency)
  const number=make(line,'dd')
  return {raw:make(number,'strong'),formula:make(number,'small'),percent:make(make(line,'dd'),'span')}
 })
 let index=-1,open=false
 function draw(){
  if(!open||index<0)return
  date.selectedIndex=index
  prev.disabled=index===0
  next.disabled=index===labels.length-1
  for(const [i,{prices,currency,amount}] of source.items.entries()){
   const {display,numerator,denominator}=prices[index]
   const {raw,formula,percent}=receipt[i]
   raw.textContent=display+' 元'
   const change=series[i].values[index]
   percent.textContent=(change>0?'+':'')+change.toFixed(4)+'%'
   formula.textContent=amount+' × '+numerator+(currency==='EUR'?'':' ÷ '+denominator)
   formula.title='EUR/CNY '+numerator+(currency==='EUR'?'':' · EUR/'+currency+' '+denominator)
  }
 }
 const details=pane.closest('details')
 const sync=()=>document.querySelector('[data-reading-composition]')?.toggleAttribute('data-day-open',open&&details.open)
 details.addEventListener('toggle',sync)
 const display=byDay=>{
  if(open===byDay)return
  open=byDay
  full.setAttribute('aria-pressed',String(!open))
  mode.setAttribute('aria-pressed',String(open))
  tools.hidden=!open
  pane.toggleAttribute('data-conversions',open)
  sync()
  if(open){
   pane.scrollLeft=pane.scrollTop=0
   draw()
  }else reveal()
  // Reveal the table in this frame only. Don't move the outer canvas or
  // let the sticky date controls cover the first amount in a short card.
  const frame=document.scrollingElement
  const top=bar.getBoundingClientRect().top
  const dy=pane.getBoundingClientRect().bottom-innerHeight+8
  if(frame&&dy>0&&top>0)frame.scrollTop+=Math.min(dy,top)
  window.dispatchEvent(new Event('sherlock-presentation-change'))
 }
 full.addEventListener('click',()=>display(false))
 mode.addEventListener('click',()=>display(true))
 return i=>{index=i;draw()}
}
