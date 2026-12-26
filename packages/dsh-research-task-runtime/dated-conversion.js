// Use the validated cross rates for the selected date AND the curve.
// Relative comparisons still use the original series in the other views.
export function focusConversion({caption,el,pick,choose,joined,names,person,current,from,ticks,data}){
 const item=joined.items[person]
 if(!item||!ticks.length||!ticks.every((day,i)=>day===data.labels[from+i])||
    !data.detailColumns.includes(item.amount+' '+item.currency+' 折合（元）'))return
 const i=from+current
 const quote=item.prices[i],level=item.prices[i].value,percent=data.series[person].values[i]
 const values=item.prices.slice(from,from+ticks.length).map(p=>p.value)
 const high=Math.max(...values),low=Math.min(...values)
 const digits=low<.1?6:4
 const rounded=high!==low&&low.toFixed(digits)===high.toFixed(digits)?8:digits
 const money=(v,unit=true)=>v.toLocaleString('zh-CN',{minimumFractionDigits:rounded,maximumFractionDigits:rounded})+(unit?' 元':'')
 const name=v=>v.amount.toLocaleString('zh-CN')+' '+(names?.[v.currency]??v.currency)
 caption.classList.add('fx-fixing')
 if(joined.items.length===1)el(caption,'strong','',name(item))
 else pick(caption,joined.items.map(name),person,'查看币种和金额',j=>choose(j,current),'subject')
 caption.toggleAttribute('data-long',joined.items.some(v=>v.amount>=10000||v.prices.some(p=>p.value>=10000)))
 const close=el(caption,'div','fx-today')
 const amount=el(close,'b','converted',money(level))
 amount.title=ticks[current]+' · '+item.amount+' '+item.currency+' 折合 '+quote.display+' 元'
 const delta=el(close,'span','fx-delta','较期初 '+(percent>0?'+':'')+percent.toFixed(percent&&Math.abs(percent)<.01?4:2)+'%')
 delta.title='相对 '+joined.basis+' 变化 '+percent+'%'
 const source=el(caption,'div','fx-quote')
 const leg=(pair,n)=>{
  const node=el(source,'span','',pair+' ')
  el(node,'strong','',String(n))
 }
 leg('EUR/CNY',quote.numerator)
 if(item.currency!=='EUR')leg('EUR/'+item.currency,quote.denominator)
 source.title=ticks[current]+' · '+item.amount+' × '+quote.numerator+(item.currency==='EUR'?'':' ÷ '+quote.denominator)+' ≈ '+quote.display+' 元'
 source.setAttribute('aria-label',source.title)
 return {money,series:{level,high,low,values,highIndex:values.indexOf(high),lowIndex:values.indexOf(low)}}
}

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
   color:var(--sherlock-text)!important;background:transparent!important;
   border:0!important;border-radius:3px!important;
   height:28px!important;min-width:28px!important;width:auto!important;padding:0 5px!important;
  }
  body .component-reading-tabs .source-switch button{
   color:var(--sherlock-muted)!important;border-radius:0!important;border-bottom:2px solid transparent!important
  }
  body .component-reading-tabs .source-switch button[aria-pressed=true]{
   color:var(--sherlock-text)!important;border-bottom-color:var(--sherlock-control-primary)!important;font-weight:600!important
  }
  body .component-reading-tabs .source-calendar button{font-size:17px!important}
  body .component-reading-tabs .source-calendar button:disabled{opacity:.4;cursor:default}
  body .component-reading-tabs :is(.source-switch,.source-calendar) :is(select,button:enabled):hover{
   background:var(--sherlock-surface-muted)!important
  }
  body .component-reading-tabs :is(.source-switch,.source-calendar) :focus-visible{
   outline:2px solid var(--sherlock-control-primary)!important;outline-offset:-2px
  }
  body[data-component-reading-tabs]>details>.data-scroll[data-conversions]{
   max-height:none!important;height:auto!important;overflow:visible!important
  }
  body .source-fixing{
   container-type:inline-size;min-width:0;display:block;color:var(--sherlock-text);
   font:12px/1.45 var(--sherlock-font-sans,system-ui);font-variant-numeric:tabular-nums
  }
  body .source-fixing :is(.source-caption,dl){
   display:grid!important;align-items:baseline;
   grid-template-columns:minmax(58px,1fr) minmax(131px,1.7fr) minmax(102px,1.35fr) minmax(93px,1.1fr);
   margin:0!important;padding:7px 0!important;gap:2px 8px;border-bottom:1px solid var(--sherlock-border)
  }
  body .source-fixing .source-caption{padding-top:0!important;color:var(--sherlock-muted);font-size:11px}
  body .source-fixing :is(dt,dd){margin:0!important;overflow-wrap:anywhere}
  body .source-fixing dt{font-weight:600}
  body .source-fixing :is(dd,.source-caption>span:not(:first-child)){text-align:right}
  body .source-fixing :is(small,.source-leg){
   color:var(--sherlock-muted);display:block;font-size:11px;line-height:16px;margin-top:2px;text-wrap:balance
  }
  body .source-fixing .source-base{margin-top:7px;color:var(--sherlock-muted);font-size:11px;text-wrap:pretty}
  @container(width<416px){
   body .source-fixing :is(.source-caption,dl){
    grid-template-columns:minmax(102px,1fr) minmax(122px,1.3fr) minmax(93px,1fr)
   }
   body .source-fixing .source-caption>span:nth-child(3),body .source-fixing dd:first-of-type small{display:none}
   body .source-fixing .source-caption>span:nth-child(2){grid-column:2}
   body .source-fixing dd:nth-of-type(2){display:contents}
   body .source-fixing .source-unit{grid-column:2;grid-row:2;text-align:right}
   body .source-fixing .source-unit::before{content:"1 单位 ";color:var(--sherlock-muted);font-size:11px}
   body .source-fixing .source-leg{grid-column:1;grid-row:2;text-align:left;margin:0}
   body .source-fixing dd:last-child{grid-column:3;grid-row:1}
  }
  @container(260px<=width<416px){
   body .source-fixing .source-caption>span:nth-child(2)::after{content:" / 单位汇率"}
  }
  @container(width<336px){
   body .source-fixing :is(.source-caption,dl){grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)}
   body .source-fixing .source-caption>span:first-child{display:none}
   body .source-fixing .source-caption>span:last-child{grid-column:1;grid-row:1;text-align:left}
   body .source-fixing dd:last-child{grid-column:1;grid-row:2;text-align:left!important}
   body .source-fixing .source-leg{grid-column:1/-1;grid-row:3}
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
   revealPanel()
   if(focused&&b.disabled)date.focus({preventScroll:true})
  })
  return b
 }
 const prev=arrow('上一公布日',-1),date=make(tools,'select')
 date.setAttribute('aria-label','汇率公布日')
 for(const stamp of labels)make(date,'option',stamp)
 date.addEventListener('change',()=>{visit(date.selectedIndex);revealPanel()})
 const next=arrow('下一公布日',1)
 const heading=make(paper,'div')
 heading.className='source-caption'
 for(const title of ['外币金额','折合人民币','单位汇率（元）','较 '+source.basis])make(heading,'span',title)
 const receipt=source.items.map(({amount,currency})=>{
  const line=make(paper,'dl')
  make(line,'dt',amount+' '+currency)
  const number=make(line,'dd')
  const quote=make(line,'dd')
  const unit=make(quote,'div'),leg=make(quote,'div')
  unit.className='source-unit'
  leg.className='source-leg'
  return {raw:make(number,'strong'),formula:make(number,'small'),unit,leg,percent:make(make(line,'dd'),'span')}
 })
 const base=make(paper,'div')
 base.className='source-base'
 let index=-1,open=false
 function draw(){
  if(!open||index<0)return
  date.selectedIndex=index
  prev.disabled=index===0
  next.disabled=index===labels.length-1
  for(const [i,{prices,currency,amount}] of source.items.entries()){
   const {display,numerator,denominator}=prices[index]
   const {raw,formula,percent,unit,leg}=receipt[i]
   if(!i)base.textContent='欧洲央行原始报价 · 1 EUR = '+numerator+' CNY'
   unit.textContent=String(Number((numerator/denominator).toFixed(8)))
   unit.title='1 '+currency+' = '+unit.textContent+' CNY'
   leg.textContent=currency==='EUR'?'基准货币':'EUR/'+currency+' '+denominator
   raw.textContent=display+' 元'
   const change=series[i].values[index]
   percent.textContent=(change>0?'+':'')+change.toFixed(4)+'%'
   formula.textContent=amount+' × '+numerator+(currency==='EUR'?'':' ÷ '+denominator)
   formula.title='EUR/CNY '+numerator+(currency==='EUR'?'':' · EUR/'+currency+' '+denominator)
  }
 }
 const details=pane.closest('details')
 const sync=()=>document.querySelector('[data-reading-composition]')?.toggleAttribute('data-day-open',open&&details.open)
 function revealPanel(){
  const byDay=open
  // Wait for the resized chart and table to settle. Constrain scrolling
  // to this iframe and leave the time controls in view.
  requestAnimationFrame(()=>{
   if(byDay!==open||!details.open)return
   const frame=document.scrollingElement
   const top=bar.getBoundingClientRect().top
   const dy=pane.getBoundingClientRect().bottom-innerHeight+8
   if(frame&&dy>0&&top>0)frame.scrollTop+=Math.min(dy,top)
  })
 }
 details.addEventListener('toggle',()=>{
  sync()
  if(open&&details.open)revealPanel()
 })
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
  window.dispatchEvent(new Event('sherlock-presentation-change'))
  revealPanel()
 }
 full.addEventListener('click',()=>display(false))
 mode.addEventListener('click',()=>display(true))
 return i=>{index=i;draw()}
}
