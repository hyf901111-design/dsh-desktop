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
  body:not([data-component-reading-tabs=expanded]) .component-reading-tabs [data-source-day],
  body .data-scroll:not([data-conversions]) .source-fixing,
  body .data-scroll[data-conversions] table[data-dated-rows]{display:none!important}
  body .source-fixing{
   container-type:inline-size;min-width:0;display:block;color:var(--sherlock-text);
   font:12px/1.45 var(--sherlock-font-sans,system-ui);font-variant-numeric:tabular-nums
  }
  body .source-fixing>div{display:flex;align-items:center;gap:3px;flex-wrap:wrap;margin:0 0 3px}
  body .source-fixing>div>span{margin-left:auto;color:var(--sherlock-muted)}
  body .component-reading-tabs [data-source-day],body .source-fixing :is(select,button){
   display:inline-flex!important;align-items:center;justify-content:center;cursor:pointer;font:inherit!important;
   color:var(--sherlock-text)!important;background:var(--sherlock-surface)!important;
   border:1px solid var(--sherlock-border)!important;border-radius:5px!important;
   height:26px!important;min-width:24px!important;width:auto!important;padding:0 6px!important;
  }
  body .component-reading-tabs [data-source-day]{margin-left:6px;color:var(--sherlock-control-primary)!important}
  body .source-fixing button{font-size:17px!important}
  body .source-fixing button:disabled{opacity:.35;cursor:default}
  body .source-fixing dl{
   display:grid!important;align-items:baseline;grid-template-columns:minmax(66px,1fr) minmax(120px,2fr) minmax(71px,1fr);
   margin:0!important;padding:3px 2px!important;gap:2px;border-top:1px solid var(--sherlock-border)
  }
  body .source-fixing :is(dt,dd){margin:0!important;overflow-wrap:anywhere}
  body .source-fixing dt{font-weight:600}
  body .source-fixing small{color:var(--sherlock-muted);display:block;font-size:11px;line-height:14px}
  body .source-fixing dd:last-child{text-align:right}
  @container(max-width:289px){
   body .source-fixing dl{grid-template-columns:1fr minmax(0,2fr)}
   body .source-fixing dd:last-child{grid-column:1;grid-row:2;text-align:left}
   body .source-fixing dd:first-of-type{grid-column:2;grid-row:1/3;text-align:right}
  }
 }`
 const mode=make(bar,'button','按日核对')
 mode.type='button'
 mode.dataset.sourceDay=''
 mode.setAttribute('aria-pressed','false')
 const paper=make(pane,'section')
 paper.className='source-fixing'
 paper.setAttribute('aria-label','逐日核对人民币换算')
 const tools=make(paper,'div')
 const arrow=(title,delta)=>{
  const b=make(tools,'button',delta<0?'‹':'›')
  b.type='button'
  b.setAttribute('aria-label',title)
  b.addEventListener('click',()=>visit(date.selectedIndex+delta))
  return b
 }
 const prev=arrow('上一公布日',-1),date=make(tools,'select')
 date.setAttribute('aria-label','汇率公布日')
 for(const stamp of labels)make(date,'option',stamp)
 date.addEventListener('change',()=>visit(date.selectedIndex))
 const next=arrow('下一公布日',1)
 make(tools,'span','较 '+source.basis)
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
 mode.addEventListener('click',()=>{
  open=!open
  mode.setAttribute('aria-pressed',String(open))
  mode.textContent=open?'完整原表':'按日核对'
  pane.toggleAttribute('data-conversions',open)
  sync()
  if(open){pane.scrollLeft=pane.scrollTop=0;draw()}
  else reveal()
  window.dispatchEvent(new Event('sherlock-presentation-change'))
 })
 return i=>{index=i;draw()}
}
