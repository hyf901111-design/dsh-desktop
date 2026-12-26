export const timelineRankStyle=`
.with-extremes .focal.fx-fixing{justify-content:flex-start;gap:5px 12px;font-variant-numeric:tabular-nums}
.fx-fixing select{
 background-color:transparent;border-color:transparent;field-sizing:content;max-width:100%;
 min-height:26px;font-size:13px;padding-inline-start:0;font-weight:560
}
.fx-fixing select:is(:hover,:focus-visible){background-color:var(--wash)}
.fx-quote,.fx-today{display:flex;gap:4px 12px;flex-wrap:wrap;align-items:baseline}
.fx-quote,.fx-delta{font-size:12px;color:var(--muted)}
.fx-quote{margin-left:auto}
.fx-quote span,.fx-today>*{white-space:nowrap}
.fx-quote strong{font-weight:530;color:var(--sherlock-text)}
.fx-quote span+span{border-left:1px solid var(--rule);padding-left:12px}
@container reading (max-width:704px){
 .with-extremes .focal.fx-fixing{justify-content:space-between;gap:3px 8px}
 .fx-quote{flex-basis:100%;margin:0;gap:4px 9px}
 .fx-quote span+span{padding-left:9px}
 .fx-today{column-gap:9px}
 .with-extremes:has(.fx-fixing) .extreme-field{height:clamp(96px,100vh - 290px,134px)}
}
@container reading (max-width:442px){
 .fx-quote,.fx-delta{font-size:11px}
 .with-extremes .focal.fx-fixing b{font-size:15px}
 .fx-fixing[data-long] .fx-today{flex-basis:100%;justify-content:space-between}
 .with-extremes:has(.fx-fixing[data-long]) .range{display:none}
 .with-extremes:has(.fx-fixing[data-long]) .extreme-field{height:clamp(84px,100vh - 316px,106px)}
}
@container reading (max-width:278px){
 .fx-fixing .fx-today{flex-basis:100%;justify-content:space-between}
 .with-extremes:has(.fx-fixing) .extreme-field{height:clamp(84px,100vh - 316px,103px)}
 .fx-quote,.fx-today{column-gap:5px}
 .fx-quote span+span{padding-left:5px}
}
.dated-grid{
 position:relative;
 --name:clamp(94px,18cqi,158px);--value:clamp(84px,15cqi,142px);
 --raw:clamp(108px,19cqi,180px);--cool:var(--sherlock-chart-1);
 --warm:var(--sherlock-chart-2);--pad:clamp(5px,1.3cqi,14px);
 font-variant-numeric:tabular-nums
}
.dated-summary,.dated-key,.dated-proof,.dated-axis,.dated-name{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.dated-summary{gap:4px 14px;padding:2px 0 9px;line-height:1.5}
.dated-summary strong{font-size:15px}
.dated-summary .dated-key{margin-left:auto;color:var(--muted);font-size:12px}
.dated-summary .ramp{width:clamp(46px,11cqi,100px)}
.dated-row{display:grid;align-items:center;column-gap:var(--pad);grid-template-columns:var(--name) minmax(0,1fr) var(--value);border-bottom:1px solid var(--rule)}
.with-level .dated-row{grid-template-columns:var(--name) minmax(0,1fr) var(--value) var(--raw)}
.dated-labels{font-size:12px;color:var(--muted);padding-bottom:5px}
.dated-axis{justify-content:space-between;gap:0 4px}
.dated-body{min-height:43px;line-height:1.45;padding-block:5px}
.dated-body.chosen .dated-name{color:var(--action);background:none}
.dated-body .dated-name:hover{background:var(--wash)}
.dated-name{font-weight:600;padding-inline:0 2px;flex-wrap:nowrap;gap:6px}
.dated-place{flex:0 0 20px;font-size:14px;color:var(--muted);font-weight:500;text-align:center}
.dated-end,.dated-raw{font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere}
.dated-body .dated-end{font-size:14px}
.dated-grid .tiles{gap:clamp(1px,calc(32cqi / var(--count)),2px)}
.dated-body .tile{height:clamp(26px,7.4vh,40px)}
.dated-proof{padding-top:9px;font-size:12px;gap:3px 14px;justify-content:space-between}
.dated-base{color:var(--muted)}
.dated-proof span{text-wrap:balance;overflow-wrap:anywhere}
.dated-proof .amount{display:inline-block}
:host([data-day-open]) .dated-proof .dated-equation{display:none}
.dated-float{position:absolute;pointer-events:none;z-index:3;max-width:100%;font-size:12px;background:var(--paper);
 color:var(--sherlock-text);box-shadow:0 2px 9px #0002;border:1px solid var(--rule);border-radius:5px;line-height:1.45;padding:4px 8px}
.dated-body .tile:hover{outline-width:2px}
.dated-body .dated-name[aria-pressed=true]{border-radius:0;box-shadow:inset 2px 0 0 var(--primary)}
@container reading (max-width:390px){
 .time-range:has(+.analysis .dated-grid) .period-scrub{height:33px}
 .dated-summary .dated-key .ramp{width:36px}
 .dated-summary:has(.dated-key) strong{display:none}
}
@container (max-width:564px){
 .dated-summary .dated-key{margin-left:0}
 .with-level .dated-row{grid-template-columns:var(--name) minmax(0,1fr) var(--raw);row-gap:1px}
 .with-level .dated-end,.with-level .dated-raw{grid-column:3}
 .with-level .dated-raw{font-size:12px}
 .with-level .dated-row>:nth-child(-n+2){grid-row:1/3}
 .with-level .dated-labels{line-height:1.25}
 .with-level .dated-body .tile{height:34px}
}
@container (max-width:386px){
 .dated-grid{--name:82px;--raw:99px}
 .dated-name{font-size:12px;gap:2px}
 .dated-place{flex-basis:14px}
 .dated-labels{font-size:11px}
 .dated-body .dated-end{font-size:13px}
 .dated-grid .tiles{gap:1px}
 .dated-summary strong{font-size:14px}
 .dated-summary{gap:3px 10px}
}
@container (max-width:284px){
 .dated-grid .dated-row{grid-template-columns:minmax(54px,1fr) minmax(66px,1fr)}
 .dated-grid .dated-row>.tiles,.dated-grid .dated-row>.dated-axis{grid-column:1/-1;grid-row:3}
 .dated-grid .dated-end,.dated-grid .dated-raw{grid-column:2}
 .dated-grid .dated-labels{row-gap:4px}
}
`

// Show a raw figure beside a relative series only after joining by
// publication date and reconciling each observation with its source.
// The two views never share a scale. A brush changes visible dates,
// never the day used as the denominator or the nominal amounts.
export function datedLevels(data) {
 const {labels:ticks,detailColumns:cols,detailRows:rows,series}=data
 if(data.unit!=='%'||!Array.isArray(cols)||!Array.isArray(rows)||!Array.isArray(series)||
    !Array.isArray(ticks)||ticks.length!==rows.length||ticks.length<2||ticks.length>366||
    series.length<1||series.length>4||cols[0]!=='日期'||new Set(cols).size!==cols.length||
    rows.some((row,i)=>!Array.isArray(row)||row.length!==cols.length||row[0]!==ticks[i]||
     row.slice(1).some(n=>!Number.isFinite(n))))return
 const basis=ticks[0],items=[]
 for(const {name,values} of series){
  const currency=/^([A-Z]{3})\/CNY$/u.exec(name)?.[1]
  const percent=cols.indexOf(name+' 较期初（%）')
  if(!currency||currency==='CNY'||percent<1||!Array.isArray(values)||values.length!==rows.length)return
  const indexes=cols.flatMap((v,i)=>typeof v==='string'&&v.endsWith(' '+currency+' 折合（元）')?[i]:[])
  const explicit=indexes.length===1
  const ix=explicit?indexes[0]:cols.indexOf(name)
  const amount=explicit?Number(/^([1-9]\d{0,6}) [A-Z]{3} 折合（元）$/u.exec(cols[ix])?.[1]):1
  if(indexes.length>1||ix<1||!Number.isSafeInteger(amount)||amount<1||amount>1e6)return
  const quoted=cols.indexOf('EUR/CNY'),against=cols.indexOf('EUR/'+currency)
  if(quoted<1||currency!=='EUR'&&against<1)return
  const prices=[]
  for(const [j,row] of rows.entries()){
   const numerator=row[quoted],denominator=currency==='EUR'?1:row[against]
   const value=amount*numerator/denominator
   if(!(numerator>0&&denominator>0&&Number.isFinite(value)&&row[ix]>0)||
      row[ix]!==Number(value.toFixed(explicit?8:6))||row[percent]!==values[j])return
   prices.push({value,display:row[ix],numerator,denominator})
   if(values[j]!==Number(((value/prices[0].value-1)*100).toFixed(4)))return
  }
  items.push({currency,amount,prices})
 }
 return {basis,items}
}

// A stationary time matrix keeps its rows under the pointer when the
// selected date changes. Show rank for that date, including ties. With
// a verified second unit, keep it in a separate, unencoded column.
export function drawTimelineRank(parent,o,source) {
 const {el,btn,named,choose,navigate,d,s,current,person,fmt,withUnit,scale,data}=o
 const finite=Number.isFinite
 const calendar=d.ticks,first=calendar[0],last=calendar.at(-1),n=calendar.length
 const relative=!!source
 const at=source?data.labels.indexOf(calendar[current]):-1
 const values=s.people.flatMap(r=>r.values).filter(finite)
 const max=Math.max(Math.abs(s.low),Math.abs(s.high))
 const diverging=relative||s.low<0&&s.high>0
 const polar=diverging&&max>0&&values.length
 const format=value=>relative&&finite(value)?
   (value>0?'+':'')+(value===0?'0':value.toFixed(4))+'%':withUnit(value,s.unit,polar)
 const stamp=date=>/^\d{4}-\d\d-\d\d$/u.test(date)&&date.slice(0,4)===first.slice(0,4)&&first.slice(0,4)===last.slice(0,4)?date.slice(5):date
 const graph=el(parent,'div','heat dated-grid'+(relative?' with-level':''))
 graph.style.setProperty('--count',n)
 const header=el(graph,'div','dated-summary')
 el(header,'strong','',calendar[current])
 const rankOf=row=>s.ranked.findIndex(v=>v.level===row.level)+1
 const tie=row=>finite(row.level)&&s.ranked.filter(v=>v.level===row.level).length>1
 const top=s.ranked[0]
 if(top&&s.ranked.length>1){
  const text=top.level===s.ranked.at(-1).level?'数值相同':(tie(top)?'并列最高':top.name+' 最高')+' · 相差 '+withUnit(s.gap,s.differenceUnit)
  el(header,'span','dated-note',text)
 }else if(!top)el(header,'span','dated-note','本期缺测')
 const key=el(header,'div','dated-key')
 if(values.length){
  el(key,'span','',fmt(polar?-max:s.low))
  el(key,'span','ramp'+(polar?' polar':''))
  el(key,'span','',withUnit(polar?max:s.high,s.unit))
  key.title=polar?'浅色为零，涨跌按相同幅度着色':'色深表示数值大小'
 }
 const labels=el(graph,'div','dated-row dated-labels')
 el(labels,'span','','当期排名')
 const axis=el(labels,'div','dated-axis')
 el(axis,'span','',stamp(first))
 el(axis,'span','',stamp(last))
 el(labels,'span','dated-end',relative?'较期初':'当期值')
 if(relative)el(labels,'span','dated-raw','折合人民币')
 const hover=el(graph,'div','dated-float')
 hover.setAttribute('aria-hidden','true')
 hover.hidden=true
 const show=(button,text)=>{
  const a=graph.getBoundingClientRect(),b=button.getBoundingClientRect()
  hover.textContent=text
  hover.hidden=false
  hover.style.left=Math.max(0,Math.min(a.width-hover.offsetWidth,(b.left+b.right-hover.offsetWidth)/2-a.left))+'px'
  hover.style.top=(b.top-a.top-hover.offsetHeight-4)+'px'
 }
 const exact=(row,k)=>source?.items[row.i].prices[k].display
 const price=row=>String(exact(row,at))
 for(const row of s.people){
  const line=el(graph,'div','dated-row dated-body')
  if(row.i===person)line.classList.add('chosen')
  const number=rankOf(row)
  const name=btn(line,'dated-name','',()=>choose(row.i,current),'subject-'+row.i)
  name.setAttribute('aria-pressed',String(row.i===person))
  const label=source?.items[row.i]
  const prefix=label?label.amount+' '+label.currency:row.name
  named(name,prefix+'，'+(number?(tie(row)?'并列':'')+'第 '+number+' 名':'缺测')+'，'+format(row.level)+(relative?'，折合 '+price(row)+' 元':''))
  el(name,'span','dated-place',number||'—')
  el(name,'span','',prefix)
  const strip=el(line,'div','tiles')
  row.values.forEach((value,j)=>{
   const button=btn(strip,'tile','',()=>choose(row.i,j),'heat-'+row.i+'-'+j)
   const hint=[row.name,calendar[j],format(value),...(relative?[exact(row,data.labels.indexOf(calendar[j]))+' 元']:[])].join('，')
   button.setAttribute('aria-label',hint)
   button.addEventListener('pointerenter',()=>show(button,hint))
   button.addEventListener('pointerleave',()=>{hover.hidden=true})
   const selected=j===current
   button.tabIndex=selected&&row.i===person?0:-1
   if(selected)button.classList.add('at')
   if(button.tabIndex===0)button.setAttribute('aria-current','true')
   if(finite(value)){
    const alpha=polar?Math.abs(value)/max:relative?0:scale(value,s.low,s.high)
    button.style.setProperty('--shade',((polar||relative?3:10)+86*alpha).toFixed(2)+'%')
    if(diverging&&value<0)button.classList.add('negative')
   }else button.classList.add('missing')
   button.addEventListener('keydown',e=>{
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){
     e.preventDefault()
     choose(Math.min(Math.max(row.i+(e.key==='ArrowUp'?-1:1),0),s.people.length-1),current)
    }else navigate(e)
   })
  })
  el(line,'b','dated-end',format(row.level))
  if(relative)el(line,'span','dated-raw',price(row))
 }
 if(!relative)return
 const focus=source.items[person],selected=focus.prices[at]
 const unit=focus.amount+' '+focus.currency
 const proof=el(graph,'div','dated-proof')
 const base=el(proof,'span','dated-base','期初 '+source.basis+' · '+unit+' 折合 ')
 el(base,'span','amount',focus.prices[0].display+' 元')
 const equation=(focus.amount===1?'':focus.amount+' × ')+selected.numerator+
    (focus.currency==='EUR'?'':' ÷ '+selected.denominator)
 const directly=focus.currency==='EUR'&&focus.amount===1
 const calculation=el(proof,'span','dated-equation',calendar[current]+' · '+unit+' = '+(directly?'':equation+' ≈ '))
 el(calculation,'span','amount',selected.display+' 元')
}
