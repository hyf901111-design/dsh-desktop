// Additional views are actions on the same observations, not additional
// panels. A reader's saved arrangement always occupies the first position.
// Keep an explicit multi-part composition (including a requested pair or
// heat map next to its ranking) intact. Only split a stack of competing
// full-size views when each answers a different question on the same axes.
export function readingPerspectives(rows,available,d,authored=false,rankedDates=false,layout={}){
 const clock=d.clock,temporal=d.ticks.length>1
 const multi=d.series.length>1
 const year=temporal&&d.ticks.every(t=>/^\d{4}$/u.test(t))
 const geo=d.record?.eventTime!==undefined
 const cols=rows.flatMap(s=>s.split(' | '))
 const kind=word=>word.split(':')[0]
 const found=cols.map(kind)
 const common=found.includes('inspect')?' | inspect':''
 const names={
  where:temporal?clock?'匹配时段':year?'符合年份':'符合日期':geo?'符合条件':'筛选结果',
  series:temporal?'逐项走势':'逐项查看',rank:temporal?clock?'时刻排名':'当期排名':'排名',
  trace:clock?'逐时对照':year?'年度走势':'走势对照',turn:'高低点',focus:'单项走势',
  heat:clock?'逐时色阶':year?'逐年色阶':'时间色阶',pair:clock?'地点差值':year?'逐年差距':'两项差值',
  matrix:geo?'事件对照':d.record?'指标对照':'逐列比较',inspect:geo?'事件详情':'逐项详情',
  map:'震中分布',depth:'分层震级',offset:'与参照相比',scatter:temporal?'同期散点':'指标关系',bins:geo?'事件分布':'区间分布',slope:'首末变化',
  ledger:year?'年度对照':'同期对照',growth:'营收同比',trends:'双指标走势',position:'区间位置',outlay:cols.includes('outlay: total')?'预算合计':'逐笔折合',
  age:'推送时间',order:'排名对照',share:'累计占比',ratio:d.record?.quote?'相对变动':'指标比值',threshold:'首次符合',peaks:'极值对照',endpoints:'首末变化',baseline:'基年对照',
  lead:'最高值',low:'最低值',shift:'首末变化',gap:'高低差'
 }
 if(layout.monthly)names.heat='月度涨跌'
 if(d.downloads){
  names.rank=multi?'下载对比':'下载概况'
  names.trace='每日走势'
 }
 // A bar for one selected period does not show a time path.
 if(temporal&&cols.some(c=>c.startsWith('series: ')&&c.includes(' bar'))&&
    !cols.some(c=>c.startsWith('series: ')&&c.includes(' spark')))names.series=year?'年度对照':'同期对照'
 const caption=parts=>{
  if(parts.includes('map'))return names.map
  if(parts.includes('turn')&&parts.includes('focus'))return '走势与极值'
  if(parts.includes('pair')&&parts.includes('focus'))return '走势与差值'
  const primary=parts.find(v=>!['lead','low','gap','shift','inspect'].includes(v))||parts[0]
  return names[primary]??'分析'
 }
 // A named set of views is an ordered request, not a bag of hints.
 // Validate all actions against these observations before removing any
 // alternatives. A saved custom arrangement still takes precedence.
 const tabs=layout.tabs
 if(!authored&&Array.isArray(tabs)&&tabs.length>=2&&tabs.length<=5&&new Set(tabs).size===tabs.length){
  const requested=[]
  let supported=true
  for(const [i,key] of tabs.entries()){
   if(key==='raw')continue
   const op=key==='annual'?(d.ledger?'ledger':'rank'):key==='movement'?'ratio':key==='windows'?'where':key
   if(!available.includes(op)||key==='annual'&&!year||
      key==='movement'&&(!d.record?.quote||!cols.some(t=>/^ratio: 2\/[3456] change(?: abs)?(?: asc)?$/u.test(t)))||
      key==='windows'&&(!clock||!layout.rules||!found.includes('where'))||
      key==='trace'&&!temporal||key==='map'&&!geo||key==='share'&&temporal){
    supported=false
    break
   }
   let block=cols.find(v=>kind(v)===op)??op
   if(op==='rank')block=key==='annual'?'rank: name bar value spark':'rank: name bar value'
   const fx=layout.fixing&&tabs.includes('fixings')
   const label=fx&&op==='trace'?'汇率走势':fx&&op==='rank'?'涨跌排名':key==='fixings'?'逐日明细':
    key==='movement'?'涨跌排行':key==='windows'?'匹配时段':
    key==='matrix'&&d.record?.quote?'报价对照':key==='trace'&&tabs.includes('windows')?'逐时预报':
    key==='annual'?'年度对比':key==='share'?'累计份额':key==='rank'&&!temporal?
    /下载/u.test(d.name)?'下载排序':'排名':key==='trace'?'走势':names[op]
   if(!label||requested.some(v=>v.label===label)){supported=false;break}
   requested.push({id:requested.length?'angle-'+key:'analysis',rows:[block],label,place:i})
   if(fx&&op==='rank')requested.at(-1).fixingOrder=true
  }
  if(supported&&requested.length)return requested
 }
 // A list of supported operations is not the default navigation. Keep
 // authored and explicitly named views first. Inferred alternatives use
 // labels and units from the validated source and remain available in Edit.
 const inferred=!authored&&!tabs
 const quote=inferred&&d.record?.quote
 const registry=inferred&&d.record?.registry
 const projects=inferred&&d.record?.push
 const forecast=inferred&&clock&&found.includes('where')&&layout.rules?.rows?.length&&
  layout.rules.rows.every(r=>['下一小时降水量','气温','风速'].includes(r.a?.[0]))
 if(quote){
  if(d.name==='行情涨跌幅'&&found.includes('rank'))names.rank='盘面排行'
  if(cols.some(t=>/^ratio: 2\/[3456] change\b/u.test(t)))names.ratio='涨跌排行'
  names.matrix='报价对照'
 }
 if(registry)names.order='星标与下载'
 if(projects)names.matrix='仓库对照'
 if(forecast)names.trace='逐时预报'
 const matrix=rankedDates&&!authored&&!clock&&temporal&&multi&&available.includes('heat')&&
  !d.alreadyDifferenced&&d.ticks.length<=32&&d.series.length<=8
 const consolidated=matrix&&found.includes('heat')&&found.every(k=>['rank','trace','lead','focus','heat'].includes(k))
 let base=rows
 // An incomplete year pair needs coverage and an explicit choice of
 // alternative years, while a complete pair can use the two dots directly.
 const comparison=year&&available.includes('endpoints')&&d.series.some(r=>
  !Number.isFinite(r.values[0])||!Number.isFinite(r.values.at(-1)))?'endpoints':'slope'
 const choices=[]
 const add=(id,lines,label)=>{
  const kinds=lines.flatMap(s=>s.split(' | ').map(kind))
  if(kinds.some(k=>!available.includes(k))||choices.some(v=>v.id===id||v.label===label))return
  choices.push({id,rows:lines,label:label||caption(kinds)})
 }
 // A timeline, an individual extrema chart and a stack of sparklines
 // use the very same observations. Treat them as different questions.
 // Keep authored rows intact and never split an explicit side-by-side
 // comparison. A separate focus + turn is one annotated curve.
 const lines=rows.map(line=>line.split(' | ').map(kind))
 const separate=lines.every(line=>line.length===1||line.length===2&&line.includes('focus')&&line.includes('turn'))
 const singles=found.includes('focus')&&found.includes('turn')&&
  found.every(k=>['trace','series','heat','focus','turn'].includes(k))
 const complement=cols.filter(s=>!['focus','turn'].includes(kind(s)))
 if(!authored&&temporal&&multi&&!clock&&singles&&separate&&
    complement.length>0&&complement.length<=3&&new Set(found).size===found.length){
  const views=[]
  const append=(op,content=[op],label=names[op])=>views.push({op,content,label})
  if(matrix&&found.includes('heat'))append('heat',['heat'],'色阶与排名')
  if(!layout.original&&found[0]==='trace')append('trace')
  append('turn',['focus','turn'],'走势与极值')
  for(const col of complement)if(!views.some(v=>v.op===kind(col)))append(kind(col),[col])
  for(const {op,content,label} of views){
   const id=choices.length?'angle-'+op:'analysis'
   add(id,content,label)
   if(op==='heat'&&matrix&&choices.at(-1)?.id===id)choices.at(-1).rankedDates=true
  }
  if(choices.length){
   choices[0].coordinated=true
   if(choices.length<4)add('angle-pair',['pair'],names.pair)
   if(choices.length<4&&!matrix)add('angle-slope',[comparison],names.slope)
   return choices
  }
 }
 if(!authored&&!found.includes('where')&&!found.includes('map')){
  if(clock&&found.includes('trace')&&found.length>2)base=['trace']
  // The common trace already gives a dated conversion for every
  // currency. Keep a suggested single-line chart as a separate tab.
  if(layout.fixing&&!layout.tabs&&found.length===2&&found.includes('trace')&&found.includes('focus'))
   base=['trace']
  if(!temporal&&['age','order','ratio'].includes(found[0]))base=[cols[0]]
  else if(!temporal&&d.record&&!geo&&found.includes('matrix')&&found.includes('scatter'))
   base=[cols.find(t=>['matrix','scatter'].includes(kind(t)))+common]
  // When observations share an origin and a unit, show them on a
  // common axis first. Tiny independent scales exaggerate small changes.
  if(temporal&&!clock&&multi&&d.series.length<=4&&cols.length===1&&
     found.includes('series')&&cols[0].includes('spark')&&d.series.every(r=>r.values[0]===0))
   base=['trace']
  if(!temporal&&found.includes('offset')&&found.includes('rank')&&found.length===2)base=['offset']
  if(!temporal&&common&&found.includes('matrix')&&found.length===2)
   base=[cols.find(t=>kind(t)==='matrix')+common]
  if(geo&&common&&found.includes('bins')&&found.includes('scatter')&&found.length===3)
   base=['inspect | bins']
 }
 if(consolidated)base=['heat']
 const included=base.flatMap(line=>line.split(' | ').map(kind))
 add('analysis',base,authored?(layout.requested?'同屏查看':'我的布局'):consolidated?'色阶与排名':caption(included))
 if(consolidated)choices[0].rankedDates=true
 const suggest=(word,content=word,label=names[word])=>{
  if(!included.includes(word)&&choices.length<4)add('angle-'+word,[content],label)
 }
 if(matrix){
  if(!consolidated&&!included.includes('heat')){
   add('angle-heat',['heat'],'色阶与排名')
   if(choices.at(-1)?.id==='angle-heat')choices.at(-1).rankedDates=true
  }
  if(consolidated||included.includes('where'))suggest('trace')
 }
 // A verified ordered export already answers one ranking question.
 // Offer its ranking and the retained source before adding unrelated
 // correlations or reference differences on a handful of observations.
 if(!authored&&d.ranking&&cols.length===1&&cols[0]==='matrix'){
  suggest('rank','rank: name bar value')
  return choices
 }
 // Stars beside push times answer the first question. Keep the linked
 // inspection with the count ranking instead of creating two extra tabs.
 if(!authored&&included[0]==='age'&&rows.length===2&&rows[1]==='rank: name bar value context | inspect'){
  add('angle-rank',[rows[1]],'指标排名')
  return choices
 }
 if(projects&&included[0]==='age'&&rows.length===2&&rows[1].startsWith('matrix')&&rows[1].endsWith(' | inspect')){
  add('angle-matrix',[rows[1]],'仓库对照')
  return choices
 }
 // Reuse the planner's own column order and encodings on a separated view.
 for(const col of cols){
  const op=kind(col)
  if(consolidated&&['rank','lead','focus'].includes(op))continue
  if(!included.includes(op))suggest(op,op==='scatter'||op==='matrix'?col+common:col)
 }
 if(d.downloads&&included.length===1&&included[0]==='rank'){
  if(multi)suggest('trace')
  return choices
 }
 if(included.includes('threshold')){suggest('trace');return choices}
 if(included.includes('position')){suggest('trace');return choices}
 if(consolidated){
  suggest('pair')
  return choices
 }
 if(d.ledger){
  if(included.includes('trends')){
   suggest('ledger')
   suggest('pair')
   return choices
  }
  if(included.includes('growth')){
   suggest('trace')
   suggest('ledger')
   return choices
  }
  suggest('ledger')
  if(!authored&&available.includes('trends')&&included.length===1&&included[0]==='ledger')suggest('trends')
  if(inferred&&d.unit==='%'&&multi)suggest('pair')
  suggest('trace')
  suggest('pair')
  suggest('heat')
  return choices
 }
 if(temporal){
  if(clock){
   suggest('trace')
   if(multi)suggest('pair')
   suggest('turn')
  }else if(multi){
   if(included.includes('endpoints')||included.includes('baseline'))return choices
   if(included.includes('peaks')){suggest('trace');suggest('pair');return choices}
   if(included.includes('turn')||included.includes('focus'))suggest('peaks')
   if(included.includes('scatter'))suggest('trace')
   if(!included.includes('pair'))suggest('pair')
   if(included.includes('pair')||included.includes('where'))suggest('trace')
   if(d.series.length===2||included.includes('pair'))suggest('scatter')
   if(!included.includes('pair')&&!included.includes('where')&&!included.includes('scatter'))suggest('slope',comparison)
  }else if(included.includes('where'))add('angle-turn',['focus','turn'],'走势与极值')
 }else if(d.record?.quote){
  if(!included.includes('ratio'))suggest('ratio')
  if(!included.includes('matrix'))suggest('matrix','matrix: 2=value 3=value 4=value 5=dot 6=dot')
  if(available.includes('order'))suggest('order')
 }else if(multi||geo){
  if(geo){
   if(!included.includes('where'))suggest('map')
   if(!included.includes('depth'))suggest('bins','inspect | bins')
   suggest('scatter','scatter | inspect','震级与深度')
  }else{
   if(available.includes('share')&&!included.includes('where')&&!included.includes('matrix')&&
      !available.includes('age'))suggest('share')
   if(available.includes('matrix')&&!included.includes('matrix'))suggest('matrix',d.record?'matrix | inspect':'matrix')
   if(available.includes('scatter'))suggest('scatter')
   if(available.includes('age'))suggest('age')
   if(available.includes('order'))suggest('order')
   if(!included.includes('matrix')&&!included.includes('rank')&&!included.includes('share'))suggest('rank','rank: name bar value')
   if(!included.includes('where'))suggest('offset')
  }
 }
 // An automatic cross-ranking of absolute prices, for example, does
 // not answer a question about gains since the open. Keep the operation
 // for restoring an older tab and for adding it from the editor.
 const overflow=quote&&included.includes('ratio')?['order']:
  registry&&included.includes('order')?['share','matrix']:
  projects&&included.includes('ratio')?['age']:
  projects&&included.includes('age')?['scatter','matrix']:
  forecast?['turn']:[]
 for(const option of choices){
  const op=option.id.slice('angle-'.length)
  if(overflow.includes(op)&&!found.includes(op))option.secondary=true
 }
 return choices
}
