export const fixingTableStyle=`
.fix-order-caption{display:flex;align-items:baseline;justify-content:space-between;gap:4px 12px;flex-wrap:wrap;margin-block:2px 7px}
.fix-order-caption strong{font-size:14px}
.fix-order-caption .fix-basis{margin-inline-start:auto;white-space:nowrap}
.fix-order-caption .fix-gap{padding-inline-start:12px;border-inline-start:1px solid var(--rule)}
@container reading (max-width:534px){.fix-order-caption .fix-gap{display:none}}
.fix-order-line{display:grid;align-items:center;grid-template-columns:minmax(104px,1.4fr) minmax(93px,1fr) minmax(93px,1fr) minmax(108px,2fr) minmax(76px,.8fr);
 width:100%;gap:5px 12px;border-radius:0;border-bottom:1px solid var(--rule);padding:8px 6px;line-height:18px;text-align:right}
button.fix-order-line{padding-block:13px}
button.fix-order-line[aria-pressed=true]{box-shadow:inset 2px 0 var(--primary)}
.fix-order-line>:first-child{text-align:left}
.fix-name{display:flex;align-items:baseline;column-gap:7px;font-weight:570;overflow-wrap:normal}
.fix-name>.hint{flex:none}
.fix-name>.hint:first-child{padding-inline-end:5px;text-align:left;border-inline-end:1px solid var(--rule);line-height:13px}
.fix-name>.hint:last-child{display:none}
.fix-order-line .fix-start{color:var(--muted)}
.fix-axis{text-align:center;font-variant-numeric:tabular-nums;container:fx-scale/inline-size;white-space:nowrap}
.fix-axis .fix-ends{display:flex;align-items:baseline;justify-content:space-between}
.fix-axis .fix-small{display:none}
@container fx-scale (max-width:144px){
 .fix-axis .fix-ends.mixed{display:none}
 .fix-axis:has(.mixed) .fix-small{display:inline}
}
@container fx-scale (max-width:87px){
 .fix-axis .fix-ends{display:none}
 .fix-axis .fix-small{display:inline}
}
.fix-rail{position:relative;align-self:center;height:18px;isolation:isolate}
@container reading (min-width:387px){.fix-rail,.fix-axis{margin-inline:4px}}
.fix-rail::after{content:'';position:absolute;left:0;right:0;top:50%;border-top:1px solid var(--rule);z-index:-1}
.fix-rail::before{content:'';position:absolute;top:0;bottom:0;left:min(var(--fix-zero),100% - 1px);width:1px;background:var(--muted)}
.fix-rail i{position:absolute;left:var(--fix-zero);top:calc(50% - 4px);height:8px;background:color-mix(in srgb,var(--ink) var(--native-mark,78%),var(--sherlock-text));border-radius:0 2px 2px 0}
.fix-rail i.loss{left:auto;right:calc(100% - var(--fix-zero));background:color-mix(in srgb,var(--sherlock-chart-2) var(--native-mark,64%),var(--sherlock-text));border-radius:2px 0 0 2px}
@container reading (min-width:387px) and (max-width:789px){
 button.fix-order-line:has(.fix-name>:nth-child(3)){padding-block:6px}
 .fix-name:has(>:nth-child(3)){display:grid;grid-template-columns:max-content 1fr;align-items:center}
 .fix-name>.hint:first-child{grid-row:1/3}
 .fix-name>.hint:last-child{display:inline;grid-column:2;line-height:15px;font-weight:450;font-size:11px}
}
@container reading (min-width:790px){.fix-name>.hint:last-child{display:inline}}
@container reading (max-width:581px){
 .fix-order-line{grid-template-columns:minmax(98px,1fr) minmax(90px,1fr) minmax(70px,1.6fr) minmax(70px,.9fr);column-gap:8px}
 .fix-order-line .fix-start{display:none}
}
@container reading (max-width:386px){
 .fix-order-line{grid-template-columns:minmax(87px,1fr) minmax(79px,1fr) minmax(65px,.85fr);gap:4px 6px;font-size:12px;padding-inline:4px}
 button.fix-order-line{padding-block:9px}
 .fix-rail{grid-column:1/-1;height:9px}
 .fix-rail i{height:5px;top:2px}
 .fix-axis{display:none}
 .fix-relative{grid-row:1;grid-column:-2}
 .fix-name{column-gap:6px}
 .fix-order-caption strong{font-size:13px}
}
@container reading (max-width:252px){
 .fix-order-line{grid-template-columns:minmax(0,1fr) 88px;gap:3px 8px;padding-inline:4px}
 .fix-order-line .fix-relative{grid-column:2}
 .fix-order-line .fix-now{grid-row:2;grid-column:2;font-weight:520}
 .fix-order-line.hint .fix-now{display:none}
 button.fix-order-line .fix-now::before{content:'¥ ';color:var(--muted);font-size:11px}
 .fix-rail{grid-row:2;grid-column:1}
}
.fixing-options,.fix-proof{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;align-items:center}
.fixing-options{margin-block:-4px 6px}
.fixing-options select{background-color:transparent;color:inherit;border:0;padding-inline:3px;field-sizing:content;font-weight:610}
.fixing-options .hint{margin-inline-start:auto}
.fixing-options select:is(:hover,:focus-visible){background-color:var(--wash)}
.fix-window{white-space:nowrap;font-variant-numeric:tabular-nums}
.fixing-scroll{max-height:200px;overflow:auto;scrollbar-width:thin;border-block:1px solid var(--rule);scroll-snap-type:y proximity;scroll-padding-top:33px}
.fixing-report table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px;line-height:18px}
.fixing-report :is(th,td){text-align:right;padding:7px 6px;vertical-align:middle;font-weight:470}
.fixing-report thead th{font-weight:460;font-size:12px;color:var(--muted);background:var(--paper);position:sticky;top:0;z-index:1;border-bottom:1px solid var(--rule)}
.fixing-report .fix-date{text-align:left;white-space:nowrap}
.fixing-report tbody tr{cursor:pointer;scroll-snap-align:start}
.fixing-report tbody :is(th,td){padding-block:0;height:33px}
.fixing-report tbody tr+tr>*{border-top:1px solid color-mix(in srgb,var(--rule) 78%,transparent)}
.fixing-report tbody tr[aria-current]{background:var(--wash)}
.fixing-report tbody tr[aria-current] th{box-shadow:inset 2px 0 var(--primary);color:var(--action)}
.fixing-report tbody tr:hover{background:color-mix(in srgb,var(--primary) 13%,transparent)}
.fixing-report .fix-date button{white-space:nowrap;padding:6px 0;background:transparent;color:inherit}
.fixing-report tbody .fix-amount{font-weight:630}
.fixing-report tbody .fix-leg,.fix-proof{color:var(--muted);font-size:12px}
.fix-proof{margin-top:7px;justify-content:flex-start;overflow-wrap:anywhere}
.fix-proof strong{color:var(--sherlock-text);font-weight:540}
@container reading (max-width:628px){.fixing-report .fix-leg{display:none}}
@container reading (max-width:424px){.fixing-report .fix-unit{display:none}}
@container reading (max-width:476px){.fixing-report[data-long] .fix-unit{display:none}}
@container reading (max-width:384px){
 .fixing-report table{font-size:12px}
 .fixing-report :is(th,td){padding-inline:4px}
 .fixing-options{gap:2px 8px}
}
@container reading (max-width:266px){
 .fixing-report :is(th,td){padding-inline:2px}
 .fixing-report td{overflow-wrap:anywhere}
}
`

// A ranked comparison answers a different question from a calendar heat map.
// Compare magnitudes inside the selected date on one symmetric scale.
export function drawFixingOrder(parent,{el,btn,named,d,s,current,person,fixing,choose,navigate,withUnit}){
 if(!fixing)return
 const {items,names,basis,index}=fixing
 const chart=el(parent,'section','fixing-order')
 const caption=el(chart,'div','fix-order-caption')
 const ranked=s.ranked
 const first=ranked[0],last=ranked.at(-1)
 const range=Math.abs(first.level-last.level)
 const top=ranked.filter(r=>r.level===first.level)
 const name=top.length>1?top.length+' 种并列':items[first.i].currency
 const title=index===0?'基准日，涨跌幅为零':!range?'各币种涨跌幅相同':
   first.level<0?'全部下跌，'+name+' 跌幅最小':
   first.level>0?name+' 涨幅最大':(top.length>1?top.length+' 种':name)+' 持平，其余下跌'
 const heading=el(caption,'strong','',title)
 if(range){
  const gap='首尾相差 '+Number(range.toFixed(4))+' 个百分点'
  el(caption,'span','hint fix-gap',gap)
  heading.title=gap
 }
 el(caption,'span','hint fix-basis',(index===0?'':'基准日 ')+basis)
 const labels=el(chart,'div','fix-order-line hint')
 el(labels,'span','','外币金额')
 el(labels,'span','fix-start','期初（元）')
 el(labels,'span','fix-now','当日（元）')
 const axis=el(labels,'span','fix-axis')
 el(labels,'span','fix-relative','较期初')
 const extent=Math.max(Math.abs(first.level),Math.abs(last.level))
 const price=p=>p.display.toFixed(p.display<.1?8:4)
 // Keep a common zero for every currency on this date. Center it
 // only when both signs occur or all currencies are unchanged.
 const mixed=first.level>0&&last.level<0
 const zero=mixed||!extent ? 50 : first.level>0 ? 0 : 100
 chart.style.setProperty('--fix-zero',zero+'%')
 if(extent){
  const end=extent+'%'
  const ticks=el(axis,'span',mixed?'fix-ends mixed':'fix-ends')
  if(zero>0)el(ticks,'span','','−'+end)
  el(ticks,'span','','0')
  if(zero<100)el(ticks,'span','','+'+end)
  el(axis,'span','fix-small',(mixed?'±':zero===0?'+':'−')+end)
 }else axis.textContent='0%'
 for(const row of ranked){
  const i=row.i
  const {amount,currency,prices}=items[i]
  const before=price(prices[0]),now=price(prices[index])
  const rank=ranked.findIndex(r=>r.level===row.level)+1
  const rate=withUnit(row.level,'%',true)
  const subject=amount+' '+currency
  const label=subject+(names?.[currency]?' '+names[currency]:'')+'，第 '+rank+' 名，期初折合 '+before+' 元，'+d.ticks[current]+' 折合 '+now+' 元，较期初 '+rate
  const b=named(btn(chart,'fix-order-line','',()=>choose(i,current),'fix-order-'+i),label)
  b.setAttribute('aria-pressed',String(i===person))
  b.onkeydown=e=>navigate(e,i)
  const name=el(b,'span','fix-name')
  el(name,'span','hint',String(rank).padStart(2,'0'))
  el(name,'span','',subject)
  if(names?.[currency])el(name,'span','hint',names[currency])
  el(b,'span','fix-start',before)
  el(b,'span','fix-now',now)
  const rail=el(b,'span','fix-rail')
  rail.setAttribute('aria-hidden','true')
  const bar=el(rail,'i',row.level<0?'loss':'')
  bar.style.width=(extent?Math.abs(row.level)/extent*(mixed?50:100):0)+'%'
  el(b,'b','fix-relative',rate)
 }
 const selected=items[person]
 const delta=selected.prices[index].value-selected.prices[0].value
 const proof=el(chart,'div','fix-proof')
 el(proof,'strong','',selected.amount+' '+selected.currency)
 el(proof,'span','','期初 '+price(selected.prices[0])+' 元')
 el(proof,'span','','折算差额 '+(delta>0?'+':'')+(delta===0?'0':delta.toFixed(Math.abs(delta)<.01?8:4))+' 元')
}

// Render only amounts and legs verified by datedLevels. A brushed interval
// changes which rows are visible, never the denominator of their returns.
export function drawFixings(parent,{el,btn,named,pick,d,person,current,fixing,choose,navigate,onResize,withUnit}){
 if(!fixing)return
 const {items,index,names,basis}=fixing
 const {amount,currency,prices}=items[person]
 const panel=el(parent,'section','fixing-report')
 const tools=el(panel,'div','fixing-options')
 pick(tools,items.map(v=>v.amount+' '+v.currency+' '+(names?.[v.currency]??'')),person,'选择折算币种',i=>choose(i,current),'fx-currency')
 const summary=el(tools,'span','hint','基准日 '+basis+' · 公布日 ')
 const range=el(summary,'span','fix-window')
 range.title='滚动查看其他日期，或在日期上按 Page Up、Page Down 翻页'
 let pageSize=5,pitch=33
 const pane=el(panel,'div','fixing-scroll')
 const table=el(pane,'table')
 table.setAttribute('aria-label',amount+' '+currency+' 折合人民币，最近公布日在前')
 const header=el(el(table,'thead'),'tr')
 const cross=currency!=='EUR'
 const long=prices.some(p=>p.value>=100000)
 if(long)panel.dataset.long=''
 const cols=[['date','公布日'],['leg','EUR/CNY'],...(cross?[['leg','EUR/'+currency]]:[]),['unit','每单位（元）'],['amount','折合（元）'],['change','较期初']]
 for(const [key,label] of cols)el(header,'th','fix-'+key,label).scope='col'
 const body=el(table,'tbody')
 const precise=(n,digits=4)=>n.toFixed(n<.1?8:digits)
 let active
 for(let j=d.ticks.length-1;j>=0;j--){
  const tick=d.ticks[j],p=prices[index-current+j]
  const pct=withUnit(d.series[person].values[j],'%',true)
  const row=el(body,'tr')
  const day=el(row,'th','fix-date')
  day.scope='row'
  const activate=()=>choose(person,j)
  const button=btn(day,'',tick,activate,'fix-date-'+j)
  const n=precise(p.display),unit=precise(p.numerator/p.denominator,6)
  named(button,tick+' · '+amount+' '+currency+' 折合 '+n+' 元，较 '+basis+' '+pct)
  button.tabIndex=j===current?0:-1
  button.setAttribute('aria-pressed',String(j===current))
  if(j===current){active=row;row.setAttribute('aria-current','date')}
  button.onkeydown=e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   const moves={ArrowUp:j+1,ArrowDown:j-1,Home:d.ticks.length-1,End:0,
    PageUp:Math.min(j+pageSize,d.ticks.length-1),PageDown:Math.max(0,j-pageSize)}
   if(!Object.hasOwn(moves,e.key))return navigate(e)
   e.preventDefault()
   const next=moves[e.key]
   if(next>=0&&next<d.ticks.length)choose(person,next)
  }
  row.onclick=e=>{if(!button.contains(e.target)&&!window.getSelection()?.toString())activate()}
  el(row,'td','fix-leg',p.numerator)
  if(cross)el(row,'td','fix-leg',p.denominator)
  el(row,'td','fix-unit',unit)
  el(row,'td','fix-amount',n)
  el(row,'td','fix-change',pct)
 }
 const p=prices[index]
 const proof=el(panel,'div','fix-proof')
 el(proof,'strong','',d.ticks[current])
 el(proof,'span','',amount+' '+currency+' × '+p.numerator+(cross?' ÷ '+p.denominator:'')+' ≈ '+p.display+' 元')
 // The header stays in the scroll area. Use the actual row pitch so
 // neither the first nor the last publication sits under a divider.
 const position=()=>{
  const start=Math.min(Math.max(0,body.rows.length-pageSize),Math.round(pane.scrollTop/pitch))
  const label=(start+1)+'–'+(start+pageSize)+' / '+body.rows.length
  if(range.textContent!==label)range.textContent=label
 }
 const reveal=()=>{
  if(!active||!pane.clientHeight||!active.offsetHeight)return
  const head=header.offsetHeight
  pitch=active.offsetHeight
  pageSize=Math.min(body.rows.length,Math.max(5,Math.min(8,Math.floor((innerHeight-195-head-2)/pitch))))
  pane.style.maxHeight=(head+pageSize*pitch+2)+'px'
  pane.style.scrollPaddingTop=head+'px'
  const selected=active.sectionRowIndex
  const start=Math.round(pane.scrollTop/pitch)
  const first=Math.max(0,Math.min(selected,Math.max(start,selected-pageSize+1)))
  if(Math.abs(pane.scrollTop-first*pitch)>.5)pane.scrollTop=first*pitch
  position()
 }
 pane.addEventListener('scroll',position,{passive:true})
 onResize(pane,reveal)
}
