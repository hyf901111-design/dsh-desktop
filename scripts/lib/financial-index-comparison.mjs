// Never compare the nth position in two price arrays. Different exchanges,
// holidays or partial history can cause those positions to be different days.
export function financialIndexStudy(symbols,quotes,period=0,picked=null){
 const finite=Number.isFinite
 const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/u.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
 const rows=symbols.map((symbol,index)=>{
  const key=symbol.market+':'+symbol.code,q=quotes.get(key)
  const dates=q?.seriesDates,prices=q?.series
  const aligned=Array.isArray(dates)&&dates.length>1&&dates.length===prices?.length&&
   dates.every((v,i)=>day(v)&&(!i||v>dates[i-1])&&finite(prices[i])&&prices[i]>0&&(!day(q.asOf)||v<=q.asOf))
  const points=new Map(aligned?dates.map((v,i)=>[v,prices[i]]):[])
  const zone=q?.timeZone||(['SH','SZ','BJ'].includes(symbol.market)?'Asia/Shanghai':symbol.market==='HK'?'Asia/Hong_Kong':symbol.market==='US'?'America/New_York':'')
  return {key,symbol,index,q,points,zone}
 })
 const reference=rows[0],date=reference?.q?.asOf
 const hasAll=rows.every(r=>finite(r.q?.price)&&finite(r.q?.changePercent)&&!r.q.retainedQuote)
 const sameDay=day(date)&&Boolean(reference.zone)&&rows.every(r=>r.q?.asOf===date&&r.zone===reference.zone)
 const common=reference?[...reference.points.keys()].filter(d=>rows.every(r=>r.points.has(d))):[]
 const windows=[5,20,40].filter(n=>common.length>n)
 const requested=windows.includes(period)?period:0
 // Selection is by trading dates, including the baseline. Never move
 // the start price silently if an intraday refresh advances the window.
 // Discard a selection when the joint calendar no longer contains it.
 const start=picked?common.indexOf(picked.first):-1
 const end=start>=0?common.indexOf(picked.last):-1
 const size=end-start
 const pinned=size>0&&size<=40&&size===picked.intervals&&(!requested||size===requested)
 const eligible=pinned&&common.slice(start,end+1).includes(picked.at)&&picked.period===requested
 const dates=eligible?common.slice(start,end+1):common.slice(-(requested||20)-1)
 // Calendar-aligned, unadjusted price changes. A retained series
 // cannot support either a range comparison or a pinned day.
 const history=dates.length>=2&&!rows.some(r=>r.q?.retainedSeries||r.q?.retainedQuote)
 const days=history?dates:[]
 const span=history?requested:0
 const cursor=history&&eligible?picked.at:''
 const index=cursor?days.indexOf(cursor):days.length-1
 const until=span||cursor?days[index]:''
 const comparable=!!until||(hasAll&&sameDay)
 const lines=rows.map(r=>{
  const base=r.points.get(days[0])
  const values=history?days.map(d=>(r.points.get(d)/base-1)*100):[]
  const rate=until?values[index]:r.q?.changePercent
  const level=until?r.points.get(until):r.q?.price
  return {...r,values,level,rate}
 })
 const order=comparable?lines.slice().sort((a,b)=>b.rate-a.rate):lines
 const max=Math.max(0,...order.map(r=>r.rate).filter(finite)),min=Math.min(0,...order.map(r=>r.rate).filter(finite))
 const best=order[0],near=order[1]
 const display=v=>Number(v.toFixed(2))
 const tied=comparable&&best?order.filter(r=>display(r.rate)===display(best.rate)):[]
 return {order,days,cursor,until,index,history,comparable,date,sameDay,hasAll,best,near,tied,windows:history?windows:[],
  span,spread:comparable&&near?best.rate-near.rate:null,min,max}
}


// This is an inspection surface, never an additional data subscription.
// Switching a range or selecting a row reuses the original quote response.
export function FinancialIndexComparison({spec,quotes,info,tiles,format,percent,pulse}){
 const h=react.createElement
 const en=document.documentElement.dataset.odysseyLocale==='en'
 const word=(zh,english)=>en?english:zh
 const [mode,setMode]=react.useState(null)
 const [selected,setSelected]=react.useState(null)
 const [period,setPeriod]=react.useState(0)
 const [detail,setDetail]=react.useState(false)
 const [picked,setPicked]=react.useState('')
 const model=financialIndexStudy(spec.symbols,quotes,period,picked)
 const {order,cursor,until,index,history,days,span,best,near,min,max,windows,spread,comparable,tied}=model
 react.useEffect(()=>{if(picked&&!cursor)setPicked('')},[picked,cursor])
 const compared=mode??(order.length>=2&&
  (/对[比照]|比较|领[涨跌]|相差|强弱|领先|排名|排行|跑赢|差距|分化|leader|compar|spread|rank/iu.test(spec.title)||
   order.length<=4&&comparable&&!/卡片|宫格|逐个|平铺|并排|tiles|grid/iu.test(spec.title)))
 const active=order.find(r=>r.key===selected)||best
 const colors=['var(--fw-ma-1)','var(--fw-ma-3)','var(--fw-ma-2)','var(--fw-ma-4)','var(--fw-muted)','var(--fw-text)']
 const color=r=>colors[r.index%colors.length]
 const text=(tag,cls,str,props)=>h(tag,{className:cls,...props},str)
 const short=d=>d?.slice(5).replace('-','/')||'—'
 const action=(title,fn,on,key)=>text('button','ew-idx-action',title,{key,type:'button',onClick:fn,'aria-pressed':on})
 const main=compared&&order.length>=2
 const range=main?h('div',{className:'ew-idx-options',role:'group','aria-label':word('比较区间','Compare over')},
  action(cursor?word('回到最新','Latest'):word('最新涨跌','Latest'),()=>{setPeriod(0);setPicked('')},!span&&!cursor,0),
  ...windows.map(n=>action(n+word('日','D'),()=>{setPeriod(n);setPicked('')},span===n&&!cursor,n))):null
 const dateTitle=until&&index===0?word('基准日 ','Base ')+short(until):
  until?short(days[0])+' → '+short(until):model.sameDay?short(model.date):''
 const times=new Map(info.rows.map(t=>[t.key,t]))
 const leader=()=>{
  if(!comparable)return text('span','ew-idx-muted',!model.hasAll?word('部分报价缺失，暂停排名','Incomplete quotes · no ranking'):
   word('交易日或时区不同，分别列示','Different trading dates or time zones · no ranking'))
  const lead=tied.length>1?word(tied.length+' 项并列',tied.length+' tied'):best.symbol.name
  const badge=until&&index===0?'':best.rate>0?word('领涨','Leading'):best.rate<0?word('跌幅最小','Smallest decline'):word('居前','Top')
  const gap=spread<.01?word('不到 0.01 个百分点','< 0.01 pp'):spread.toFixed(2)+word(' 个百分点',' pp')
  return h('div',{className:'ew-idx-lead','aria-live':'polite'},
   text('strong','',badge?lead+' '+badge:lead),text('span','ew-idx-number',percent(best.rate),{'data-direction':best.rate>0?'up':best.rate<0?'down':undefined}),
   tied.length===1&&near&&text('span','ew-idx-muted',word('领先'+near.symbol.name+' '+gap,'Ahead of '+near.symbol.name+' by '+gap)))
 }
 const inspect=main&&h('button',{type:'button',className:'ew-idx-action ew-idx-inspect',onClick:()=>setDetail(!detail)},
   detail?word('排名','Rank'):word('走势','Trend'))
 const controls=h('div',{className:'ew-idx-controls',role:'group','aria-label':word('指数视图','Index view')},
  action(word('行情','Quotes'),()=>setMode(false),!main,'quotes'),
  action(word('比较','Compare'),()=>setMode(true),main,'compare'),inspect)
 const top=h('div',{className:'ew-idx-top'},controls,main?range:
  text('span','ew-idx-muted',word('各市场最新报价','Latest market quotes')))
 // Balance the last row before the container constrains the column count.
 const columns=Math.ceil(tiles.length/Math.max(1,Math.ceil(tiles.length/6)))
 const tileView=h('div',{className:'ew-indices-grid',style:{'--index-columns':Math.max(1,columns)}},tiles)
 if(!main)return order.length<2?tileView:h('div',{className:'ew-idx-tiles'},top,tileView)
 const x=v=>max===min?50:(v-min)/(max-min)*100
 const rows=order.map(r=>{
  const time=times.get(r.key)
  const label=r.symbol.name,amount=percent(r.rate)
  const original=!until?time?.title:[label,days[0],format(r.points.get(days[0])),until,format(r.level),amount,r.q?.seriesSource||r.q?.source].join(' · ')
  const date=until?until:r.q?.asOf
  return h('button',{key:r.key,type:'button','data-index-row':r.key,className:'ew-idx-line',
   'aria-pressed':r.key===active.key,title:original,'aria-label':[label,date,format(r.level),amount,history&&word('查看走势','Show trend')].filter(Boolean).join(' · '),
   style:{'--index-tone':color(r)},onClick:()=>{setSelected(r.key);setDetail(true)}},
   text('span','ew-idx-name',label,{title:label}),
   text('b','ew-idx-level',format(r.level)),
   comparable?h('span',{className:'ew-idx-bar','aria-hidden':true},
    h('i',{style:{left:Math.min(x(0),x(r.rate))+'%',width:Math.abs(x(0)-x(r.rate))+'%'}}),
    h('em',{style:{left:x(0)+'%'}})):
    text('span','ew-idx-muted',(r.q?.retainedQuote?word('旧 ','Old '):'')+short(date)),
   text('b','ew-idx-number',amount,{'data-direction':r.rate>0?'up':r.rate<0?'down':undefined}),
   !until&&h(FinancialDataPulse,{marker:pulse?.quotes?.[r.key]}))
 })

 const chart=()=>{
  if(!history)return h('div',{className:'ew-idx-missing'},
   text('strong','',active.symbol.name+' '+format(active.level)),
   text('span','ew-idx-muted',times.get(active.key)?.title),text('span','ew-idx-muted',
    word('没有足够的共同交易日，保留各自报价。','Not enough overlapping dates. Showing individual quotes.')))
  const total=days.length-1
  const lines=order.length<=6?order.filter(r=>r!==active).concat(active):[active]
  const levels=lines.flatMap(r=>r.values)
  const high=Math.max(...levels),low=Math.min(...levels)
  const px=i=>4+392*i/total
  const py=v=>high===low?43:80-(v-low)/(high-low)*74
  const value=active.values[index]
  const focusDay=days[index]
  const description=[active.symbol.name,focusDay,format(active.points.get(focusDay)),
   word('较','vs ')+days[0],percent(value),active.q.seriesSource||active.q.source].join(' · ')
  const move=i=>{
   // Keep the inspected line stable while rows reorder around it.
   setSelected(active.key)
   setPicked({first:days[0],last:days.at(-1),intervals:total,period:span,at:days[Math.max(0,Math.min(total,i))]})
  }
  const key=e=>{
   const dest={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:total}
   if(Object.hasOwn(dest,e.key)){e.preventDefault();e.stopPropagation();move(dest[e.key])}
   if(e.key==='Escape'){setPicked('');e.stopPropagation()}
  }
  const inspect=e=>{
   const box=e.currentTarget.getBoundingClientRect()
   if(box.width>0)move(Math.round(((e.clientX-box.x)/box.width*400-4)*total/392))
  }
  return h('div',{className:'ew-idx-chart',style:{'--index-tone':color(active)}},
   h('div',{className:'ew-idx-caption',title:description},
    text('span','ew-idx-name',active.symbol.name),text('span','ew-idx-muted',short(focusDay)),
    text('b','',format(active.points.get(focusDay))),
    text('span','ew-idx-muted',word('较','vs ')+short(days[0])),
    text('strong','',percent(value))),
   h('div',{className:'ew-idx-plot',role:'slider',tabIndex:0,onKeyDown:key,onClick:inspect,
    'aria-label':word('点选日期或按左右键查看日线','Choose a date or use arrow keys to inspect daily prices'),
    'aria-valuemin':0,'aria-valuemax':total,'aria-valuenow':index,'aria-valuetext':description,
    'data-index-at':focusDay,'data-index-base':days[0]},
    h('div',{className:'ew-idx-axis'},text('span','',percent(high)),high!==low&&text('span','',percent(low))),
    h('svg',{viewBox:'0 0 400 86',preserveAspectRatio:'none','aria-hidden':true},
     h('line',{x1:3,x2:397,y1:py(0),y2:py(0),stroke:'var(--fw-border)',strokeDasharray:'3 3',vectorEffect:'non-scaling-stroke'}),
     ...lines.map(r=>h('polyline',{key:r.key,fill:'none',points:r.values.map((v,i)=>px(i).toFixed(1)+','+py(v).toFixed(1)).join(' '),
      'data-index-path':r.key,stroke:color(r),strokeWidth:r===active?2:1.4,opacity:r===active?1:.5,strokeLinejoin:'round',vectorEffect:'non-scaling-stroke'})),
     h('line',{x1:px(index),x2:px(index),y1:2,y2:84,stroke:'var(--fw-muted)',vectorEffect:'non-scaling-stroke'})),
    h('i',{className:'ew-idx-pin',style:{left:px(index)/4+'%',top:py(value)/.86+'%'}})),
   h('div',{className:'ew-idx-scale'},text('span','',short(days[0])),
    text('span','',word('日线 · 较起点涨跌','Daily · since start'),{title:word('按共同交易日对齐，涨跌幅按起点点位计算。','Aligned trading dates. Percentage changes from the starting level.')}),
    text('span','',short(days.at(-1)))))
 }
 return h('div',{className:'ew-idx-study','data-detail':detail?'chart':'rank','data-index-reading':cursor||undefined,'data-index-view':span||'quotes'},
  top,h('div',{className:'ew-idx-summary'},dateTitle&&text('span','ew-idx-muted',dateTitle),leader()),
  h('div',{className:'ew-idx-content'},
   h('div',{className:'ew-idx-ranking',role:'group','aria-label':word('选择指数','Select index')},rows),
   chart()))
}
