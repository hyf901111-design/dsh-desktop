// This study is restricted to SH/SZ shares. A daily bar returned
// intraday still changes, so it must not set a peak or a recovery date.
// Keep using the receipt time when displaying cached data after 15:00.
export function confirmedDailyCloses(bars,asOf){
 if(!Array.isArray(bars)||!bars.length||!Number.isFinite(asOf))return []
 const close=Date.parse(bars.at(-1)?.date+'T15:00:00+08:00')
 return asOf<close?bars.slice(0,-1):bars
}

// Align daily checks to the exchange clock, including when the card
// is first opened in the morning or becomes visible after a suspension.
export function nextMainlandCloseCheck(now){
 const day=86_400_000
 const today=Math.floor((now+8*3_600_000)/day)*day
 const at=today+(7*60+10)*60_000
 return at>now?at:at+day
}

// Peak and loss are relative to the requested trailing window, not
// earlier prices. Keep the first chronological occurrence of ties.
export function closeDrawdown(bars,count){
 if(!Array.isArray(bars)||!Number.isInteger(count)||count<2||count>320)return
 const days=bars.slice(-count)
 if(days.length<2||days.some((d,i)=>
  !/^\d{4}-\d{2}-\d{2}$/u.test(d?.date)||!Number.isFinite(Date.parse(d.date))||
  new Date(d.date).toISOString().slice(0,10)!==d.date||i&&days[i-1].date>=d.date||
  !Number.isFinite(d.close)||d.close<=0))return
 let high=0,low=0,peak=0,loss=0
 const declines=days.map((d,i)=>{
  if(d.close>days[peak].close)peak=i
  const rate=(d.close/days[peak].close-1)*100
  if(rate<loss){loss=rate;high=peak;low=i}
  return {rate,peak}
 })
 // Only subsequent closes qualify. Intraday highs and earlier
 // returns to the same level do not resolve this drawdown.
 const recovery=loss<0?days.findIndex((d,i)=>i>low&&d.close>=days[high].close):-1
 return {days,high,low,loss,recovery,declines,shortfall:count-days.length}
}

// One horizontal cell per actual trading day. Both panels share its center,
// including when several quotes fit within one physical pixel.
export function FinancialClosePlot({analysis,index,candles,unit,onInspect,onSelect,onStep}){
 const h=react.createElement,{days,high,low,declines,loss,recovery}=analysis
 const box=react.useRef(null),[size,resize]=react.useState(null)
 react.useLayoutEffect(()=>{
  const measure=()=>{
   const {clientWidth:w,clientHeight:h}=box.current
   if(w&&h)resize(prev=>prev?.w===w&&prev.h===h?prev:{w,h})
  }
  const observer=new ResizeObserver(measure)
  observer.observe(box.current);measure()
  return ()=>observer.disconnect()
 },[])
 const slider={ref:box,tabIndex:0,className:'ew-cw-plot',role:'slider','aria-label':candles?'日 K 与成交量，方向键选日':'收盘价与回撤，方向键选日',
  'aria-valuemin':1,'aria-valuemax':days.length,'aria-valuenow':index+1,
  'aria-valuetext':days[index].date+' 收盘 '+days[index].close.toFixed(2)+' 元，回撤 '+Math.abs(declines[index].rate).toFixed(2)+'%',
  onKeyDown:onStep,onPointerLeave:()=>onInspect(null),onPointerCancel:()=>onInspect(null)}
 if(!size)return h('div',slider)
 const {w,h:height}=size,n=days.length,text=v=>v.toFixed(2)
 const finite=Number.isFinite,values=days.flatMap(d=>candles?[d.low,d.high,d.close].filter(finite):[d.close])
 const hi=Math.max(...values),lo=Math.min(...values),vmax=Math.max(0,...days.map(d=>finite(d.volume)?d.volume:0))
 const volumeLabel=vmax>=10000?Number((vmax/10000).toFixed(1))+'万':Number(vmax.toFixed(1))+''
 const lossLabel=loss.toFixed(2)+'%'
 // Reserve space for the sign and the wide suffixes in both tabs.
 // The close alone can be shorter than the lower scale by several glyphs.
 const left=Math.max(48,7*text(hi).length+9,7*lossLabel.length+10,7*volumeLabel.length+11)
 const right=w-8,top=26,bottom=height-24
 const base=top+(bottom-top-34)*.68,split=base+34
 const dx=(right-left)/n,x=i=>left+(i+.5)*dx
 const y=p=>hi===lo?(base+top)/2:top+(hi-p)/(hi-lo)*(base-top)
 const z=i=>candles?vmax?bottom-days[i].volume/vmax*(bottom-split):bottom:loss?split+(declines[i].rate/loss)*(bottom-split):split
 const point=e=>{
  const rect=e.currentTarget.getBoundingClientRect()
  return Math.min(n-1,Math.max(0,Math.floor(((e.clientX-rect.left)*w/rect.width-left)/dx)))
 }
 const axis=(x,y,s,anchor='start',className='')=>h('text',{x,y,textAnchor:anchor,className},s)
 const line=(x1,y1,x2,y2,stroke,width=1,dash)=>h('line',{x1,y1,x2,y2,stroke,strokeWidth:width,strokeDasharray:dash})
 const rule=p=>line(left,p,right,p,'var(--fw-border)',.8,'2 3')
 const quote='var(--cw-ink)',risk='var(--cw-loss)'
 const closePath=days.map((d,i)=>(i?'L':'M')+x(i)+' '+y(d.close)).join('')
 const drawPath=days.map((_,i)=>(i?'L':'M')+x(i)+' '+z(i)).join('')
 const breadth=Math.max(.8,Math.min(17,dx*.68)),band=(i,j,fill,opacity)=>h('rect',{x:x(i)-dx/2,y:top,width:dx*(j-i+1),height:bottom-top,fill,opacity})
 const day=i=>days[i].date.slice(5)
 const over=event=>{if(event.pointerType==='mouse'&&!event.buttons)onInspect(point(event))}
 return h('div',{...slider,onPointerMove:over,onClick:e=>{if(e.detail>0)onSelect(point(e))}},
  h('svg',{width:w,height,viewBox:'0 0 '+w+' '+height,'aria-hidden':true},
   axis(0,11,candles?'日 K · 元':'收盘 · 元','start','ew-cw-legend'),
   axis(0,split-12,candles?'成交量'+(unit?' · '+unit:''):'收盘回撤','start','ew-cw-legend'),
   !candles&&loss<0&&band(high,low,risk,.085),
   rule(top),rule(base),rule(split),rule(bottom),
   axis(left-6,y(hi)+4,text(hi),'end'),hi!==lo&&axis(left-6,base+4,text(lo),'end'),
   base-top>=82&&hi-lo>.02&&h('g',null,rule((base+top)/2),axis(left-6,(base+top)/2+4,text((lo+hi)/2),'end')),
   axis(left-6,split+4,candles?vmax?volumeLabel:'—':'0%','end'),
   (candles||loss<0)&&axis(left-6,bottom+3,candles?'0':lossLabel,'end'),
   axis(left,height-4,day(0)),axis(right,height-4,day(n-1),'end'),
   right-left>256&&n>=5&&axis(x(Math.floor(n/2)),height-4,day(Math.floor(n/2)),'middle'),
   candles?days.map((d,i)=>{
    const ink=d.open===d.close?'var(--fw-muted)':d.close>d.open?'var(--cw-up)':'var(--cw-down)'
    const valid=[d.open,d.high,d.low,d.close].every(finite)
    return h('g',{key:d.date},
     valid?line(x(i),y(d.high),x(i),y(d.low),ink):null,
     valid?h('rect',{x:x(i)-breadth/2,y:y(Math.max(d.open,d.close)),width:breadth,height:Math.max(1,Math.abs(y(d.close)-y(d.open))),fill:ink}):
      h('circle',{cx:x(i),cy:y(d.close),r:1.6,fill:quote}),
     finite(d.volume)&&d.volume>0&&h('rect',{x:x(i)-breadth/2,y:z(i),width:breadth,height:bottom-z(i),fill:ink,opacity:.75}))
   }):h('g',null,
    loss<0&&line(x(high),y(days[high].close),x(recovery<0?n-1:recovery),y(days[high].close),risk,1,'4 4'),
    h('path',{d:closePath,fill:'none',stroke:quote,strokeWidth:1.85,strokeLinejoin:'round'}),
    h('path',{d:drawPath+'L'+x(n-1)+' '+split+'L'+x(0)+' '+split+'Z',fill:risk,fillOpacity:.14}),
    h('path',{d:drawPath,fill:'none',stroke:risk,strokeWidth:1.55}),
    recovery>=0&&h('circle',{cx:x(recovery),cy:y(days[recovery].close),r:index===recovery?6:4,fill:'var(--fw-card)',stroke:quote,strokeWidth:2}),
    loss<0&&[high,low].map(i=>h('circle',{key:i,cx:x(i),cy:y(days[i].close),r:3.7,fill:'var(--fw-card)',stroke:risk,strokeWidth:2}))),
   line(x(index),top,x(index),bottom,'var(--fw-text)',1,'3 3'),
   h('circle',{cx:x(index),cy:y(days[index].close),r:4,fill:quote,stroke:'var(--fw-card)',strokeWidth:1.35}),
   (!candles||finite(days[index].volume))&&h('circle',{cx:x(index),cy:z(index),r:3,fill:candles?quote:risk,stroke:'var(--fw-card)',strokeWidth:1})))
}

// A user-selected date is stable across tabs and refreshes. The most recent
// day follows new observations. Pointer previews never change that choice.
export function FinancialCloseWindow({analysis,count,volumeUnit,basis}){
 const h=react.createElement,{days,declines,loss,high,low,recovery,shortfall}=analysis,last=days.length-1
 const [view,change]=react.useState(0),[chosen,pin]=react.useState(null),[preview,inspect]=react.useState(null)
 const [ascending,sort]=react.useState(false),table=react.useRef(null),tabId=react.useId()
 const found=chosen?days.findIndex(d=>d.date===chosen):last,selected=found<0?last:found
 const peek=preview&&view!==2?days.findIndex(d=>d.date===preview):-1,index=peek<0?selected:peek
 const current=days[index],unit=volumeUnit||'原始单位',previewing=peek>=0&&peek!==selected
 const price=v=>Number.isFinite(v)?v.toFixed(2):'—'
 const volume=v=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:4}):'—'
 const lossText=v=>Math.abs(v).toFixed(2)+'%'
 const select=i=>{inspect(null);pin(i===last?null:days[i].date)}
 const step=e=>{
  const i=({ArrowLeft:selected-1,ArrowRight:selected+1,ArrowUp:selected+1,ArrowDown:selected-1,Home:0,End:last})[e.key]
  if(Number.isInteger(i)&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
   e.preventDefault();e.stopPropagation()
   select(Math.max(0,Math.min(last,i)))
  }
 }
 react.useLayoutEffect(()=>{
  const viewport=table.current,row=viewport?.querySelector('[aria-selected="true"]')
  if(!row)return
  const offset=row.getBoundingClientRect().top-viewport.getBoundingClientRect().top
  const header=viewport.querySelector('thead').offsetHeight
  if(offset<header||offset+row.offsetHeight>viewport.clientHeight)viewport.scrollTop+=offset-(viewport.clientHeight+header-row.offsetHeight)/2
 },[view,selected,ascending,days[selected].date])
 const tabs=['回撤','日 K 量价','明细']
 const show=i=>{inspect(null);change(i)}
 const nav=h('div',{className:'ew-cw-controls'},
  h('div',{className:'ew-cw-tabs',role:'tablist','aria-label':'日线视图'},tabs.map((label,i)=>
   h('button',{type:'button',role:'tab',key:label,id:tabId+'-'+i,'aria-controls':tabId+'-panel',tabIndex:view===i?0:-1,'aria-selected':view===i,
    onClick:()=>show(i),onKeyDown:e=>{
     const target=({ArrowRight:(i+1)%3,ArrowLeft:(i+2)%3,Home:0,End:2})[e.key]
     if(Number.isInteger(target)){e.preventDefault();e.stopPropagation();show(target);e.currentTarget.parentElement.children[target].focus()}
    }},label))),
  h('div',{className:'ew-cw-date',role:'group','aria-label':'选择交易日'},
   h('button',{type:'button',disabled:selected===0,'aria-label':'上一交易日',onClick:()=>select(selected-1)},'‹'),
   h('select',{'aria-label':'交易日',value:days[selected].date,onChange:e=>select(days.findIndex(d=>d.date===e.target.value))},
    days.map(d=>h('option',{key:d.date,value:d.date},d.date)).reverse()),
   h('button',{type:'button',disabled:selected===last,'aria-label':'下一交易日',onClick:()=>select(selected+1)},'›')))
 // The recovery belongs to this decline, even if a later day
 // set a new peak and started a different drawdown.
 const marker=(i,label,hint='')=>{
  const date=days[i].date,amount='¥'+price(days[i].close)
  const detail=label+' '+date+' 收盘 '+amount+(hint?'，'+hint:'')
  return h('button',{type:'button',className:'ew-cw-marker',onClick:()=>select(i),title:detail,
    'aria-label':'定位'+detail,'aria-pressed':i===selected},
    h('span',null,label+' '+date.slice(5)),h('strong',null,amount))
 }
 const result=()=>{
  if(recovery>=0)return marker(recovery,'修复','谷底后第 '+(recovery-low)+' 个交易日首次收盘不低于峰值')
  const gap=lossText((1-days[last].close/days[high].close)*100)
  const hint=days[last].date+' 收盘仍较峰值低 '+gap+'，尚差 '+price(days[high].close-days[last].close)+' 元'
  return h('button',{type:'button',className:'ew-cw-marker',onClick:()=>select(last),title:hint,
    'aria-label':'定位末日 '+hint,'aria-pressed':last===selected},
    h('span',null,'尚未修复'),h('strong',null,'低 '+gap))
 }
 const summary=h('div',{className:'ew-cw-summary'},
  h('div',{className:'ew-cw-stat',title:'按区间内每个交易日相对之前最高收盘价的跌幅计算，取最大值'},
   h('span',null,'最大收盘回撤'),h('strong',null,lossText(loss))),
  loss<0?h('div',{className:'ew-cw-range',role:'group','aria-label':'最大回撤的峰谷与首次修复'},
   marker(high,'峰值'),marker(low,'谷底'),result()):
   h('span',null,'区间内收盘价未从前高回落'))
 const details=h('div',{className:'ew-cw-details'},
  h('div',{className:'ew-cw-context'},h('strong',null,current.date),h('span',null,previewing?'预览 · 点击选日':selected===last?'最新交易日':'已选交易日'),
   selected!==last&&h('button',{type:'button',onClick:()=>select(last)},'回到最新')),
  h('dl',null,[['开盘',price(current.open)],['最高',price(current.high)],['最低',price(current.low)],['收盘',price(current.close)],
   ['成交量 · '+unit,volume(current.volume)],['当日回撤',lossText(declines[index].rate)]].map(([label,value])=>
    h('div',{key:label},h('dt',null,label),h('dd',null,value)))))
 const raw=()=>h('div',{className:'ew-cw-raw',ref:table,tabIndex:0,'aria-label':'逐日行情，方向键选日',onKeyDown:step},
  h('table',null,h('thead',null,h('tr',null,
   h('th',{'aria-sort':ascending?'ascending':'descending'},h('button',{type:'button',onClick:()=>sort(!ascending)},'交易日 '+(ascending?'↑':'↓'))),
   ['开盘','最高','最低','收盘','成交量 · '+unit,'回撤'].map(label=>h('th',{key:label},label)))),
  h('tbody',null,days.map((_,k)=>{
   const i=ascending?k:last-k,d=days[i]
   return h('tr',{key:d.date,'aria-selected':i===selected,onClick:()=>select(i)},
    h('td',null,h('button',{type:'button',tabIndex:i===selected?0:-1},d.date)),
    ...[d.open,d.high,d.low,d.close].map((v,j)=>h('td',{key:j},price(v))),
    h('td',null,volume(d.volume)),h('td',null,lossText(declines[i].rate)))
  }))))
 return h('div',{className:'ew-cw'},nav,
  h('div',{className:'ew-cw-body',role:'tabpanel',id:tabId+'-panel','aria-labelledby':tabId+'-'+view},
   h('div',{className:'ew-cw-interval'},h('span',null,days[0].date+' 至 '+days[last].date),
    h('span',null,(shortfall?'仅取得 '+days.length+' / '+count:'近 '+count)+' 个交易日 · '+(basis||'不复权'))),
   found<0&&h('div',{role:'status'},'原选日期已移出区间，已定位最新交易日。'),
   summary,
   view===2?raw():h(FinancialClosePlot,{analysis,index,candles:view===1,unit,onInspect:i=>inspect(i===null?null:days[i].date),onSelect:select,onStep:step}),
   details))
}
