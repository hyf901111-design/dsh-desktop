// Align all source legs on observation dates. The historical captured model
// retains its original two-currency column contract.
import { validatedEcbAmounts, ecbInputs, ecbLabels } from './workbench-ecb-currencies.js'
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/u.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
const directions=[
 ['date',/^(?:日期|交易日|参考日期|date|time)$/iu],
 ['usdcny',/^(?:USD\s*\/?\s*CNY|美元(?:兑|对)人民币)(?:汇率)?(?:[（(].*[)）])?$/iu],
 ['eurusd',/^(?:EUR\s*\/?\s*USD|欧元(?:兑|对)美元)(?:汇率)?(?:[（(].*[)）])?$/iu],
 ['eurcny',/^(?:EUR\s*\/?\s*CNY|欧元(?:兑|对)人民币)(?:汇率)?(?:[（(].*[)）])?$/iu],
 ['id',/^(?:id|编号|记录编号)$/iu],
]
const fieldFor=label=>typeof label==='string'&&directions.find(([,pattern])=>pattern.test(label.trim()))?.[0]
function rates(response,currency){
 if(response?.sourceId!=='ecb-fx'||response.units?.value!==currency+' per EUR'||!Array.isArray(response.records)||!response.records.length||response.records.length>100)throw Error('欧洲央行参考汇率的来源或币种口径不匹配')
 const values=new Map()
 for(const row of response.records){
  if(!row||!day(row.time)||row.base!=='EUR'||row.currency!==currency||!Number.isFinite(row.value)||row.value<=0||values.has(row.time))throw Error('欧洲央行参考汇率含缺值、重复日期或其他币种')
  values.set(row.time,row.value)
 }
 return values
}
function commonDates(usd,cny,count){
 const dates=[...new Set([...usd.keys(),...cny.keys()])].sort().slice(-count)
 if(dates.length!==count||dates.some(date=>!usd.has(date)||!cny.has(date)))throw Error('尚未取得同一公布日的两种完整参考汇率')
 return dates
}
// Request enough publication days to cover weekends and short holidays.
export const ECB_CNY_WINDOWS = Object.freeze({'7d':10,'14d':15,'30d':30,'1m':30,'60d':55,'2m':55,mtd:30})

function referenceFloor(date,window) {
 if(window==='mtd')return date.slice(0,7)+'-01'
 const start = new Date(date+'T00:00:00Z'), amount = Number(window.slice(0,-1))
 if (window.endsWith('m')) {
  const day = start.getUTCDate()
  start.setUTCMonth(start.getUTCMonth()-amount,1)
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth()+1,0)
  start.setUTCDate(Math.min(day,end.getUTCDate()))
 } else start.setUTCDate(start.getUTCDate()-amount+1)
 return start.toISOString().slice(0,10)
}

function cnyComparison(mapping,responses,now) {
 const {window,view,count,amounts:plan} = mapping.observedWorkbench
 const published=window==='observations'
 const valid=published?Number.isInteger(count)&&count>=(view==='summary'?3:2)&&count<=100:
   typeof window==='string'&&Object.hasOwn(ECB_CNY_WINDOWS,window)&&count===ECB_CNY_WINDOWS[window]
 if (!valid||
     !(view==='summary'&&mapping.type==='kpi'||view==='conversion'&&plan&&mapping.type==='kpi'||
       view==='comparison'&&mapping.type==='chart'&&mapping.variant==='line'))
  throw Error('人民币参考汇率视图或滚动窗口无效')
 const amounts=plan===undefined?[{currency:'EUR',amount:1},{currency:'USD',amount:1}]:validatedEcbAmounts(plan)
 const currencies=ecbInputs(amounts)
 const values=new Map(currencies.map(code=>[code,rates(responses[code.toLowerCase()],code)]))
 const dates=[...values.get('CNY').keys()].sort()
 // A lagging leg must not move the whole panel to a different end date.
 if(dates.length!==count||[...values.values()].some(v=>v.size!==count||dates.some(d=>!v.has(d))))
  throw Error('需要所有币种同一公布日的完整参考汇率，已拒绝交叉使用不同日期。')
 const asOf=dates.at(-1),floor=published?dates[0]:referenceFloor(asOf,window)
 if(dates[0]>floor)throw Error('欧洲央行历史数据未覆盖所需区间')
 const days=dates.filter(d=>d>=floor)
 const needed=view==='summary'?3:2
 if(window==='mtd'){
  // The previous month's fixings may still be the latest ones during
  // a holiday. Do not relabel them as this month's observations.
  const today=now.toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
  if(asOf>today||asOf.slice(0,7)!==today.slice(0,7)||days.length<needed)
   throw Error('欧洲央行本月共同公布日不足 '+needed+' 天，最近公布日为 '+asOf+'，暂无法比较。')
 }
 if(days.length<needed)throw Error('共同公布日不足，无法计算完整区间。')
 const round=(value,digits=4)=>Number(value.toFixed(digits))
 const pairs=amounts.map(({currency,amount})=>{
  const prices=days.map(day=>amount*values.get('CNY').get(day)/(currency==='EUR'?1:values.get(currency).get(day)))
  const name=currency+'/CNY',label=ecbLabels[currency]
  return {name,prices,label,amount,currency}
 })
 const series=pairs.map(({name,prices})=>({name,values:prices.map(p=>round((p/prices[0]-1)*100))}))
 const range=(window==='mtd'?'月初首个公布日 ':'')+days[0]+' 至 '+asOf+' · '+days.length+' 个公布日'
 const source='欧洲央行日参考汇率',url='https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html'
 const base={version:1,title:mapping.title,type:mapping.type,asOf}
 const basis=plan?'欧元按 EUR/CNY 直接换算，其他外币按同日 EUR/CNY ÷ EUR/该外币，再乘以外币金额。只计公布日，参考价不含兑换点差或手续费。':
  '美元兑人民币 = 同日 EUR/CNY ÷ EUR/USD。按公布日计算，不补非公布日。'
 if(view==='comparison'){
  const quoted=plan?currencies: ['USD']
  return {...base,variant:'line',unit:'%',labels:days,series,
   detailColumns:['日期',...series.map(s=>s.name+' 较期初（%）'),
    ...pairs.map(p=>plan?p.amount+' '+p.currency+' 折合（元）':p.name),...quoted.map(code=>'EUR/'+code)],
   detailRows:days.map((d,i)=>[d,...series.map(s=>s.values[i]),...pairs.map(p=>round(p.prices[i],plan?8:6)),
    ...quoted.map(code=>values.get(code).get(d))]),
   sources:[{label:source,url}],note:range+'。相对首个公布日的涨跌幅，正值表示外币相对人民币升值。'+basis}
 }
 const items=pairs.flatMap(({prices,name,label,amount,currency},i)=>{
  const min=Math.min(...prices),max=Math.max(...prices),last=prices.at(-1)
  const change=series[i].values.at(-1)
  if(view==='conversion'){
   const digits=last<0.1?6:4
   return [{label:amount+' '+label,value:round(last,digits),minimumFractionDigits:digits,unit:'元',
    change:(change>0?'+':'')+change.toFixed(2)+'%',币种:currency,外币金额:amount,
    期初折合:round(prices[0],digits),变动金额:round(last-prices[0],digits),区间涨跌幅:change,
    最低:round(min,digits),最高:round(max,digits),最低日:days[prices.indexOf(min)],最高日:days[prices.indexOf(max)]}]
  }
  const moves=prices.slice(1).map((price,j)=>Math.log(price/prices[j]))
  const mean=moves.reduce((sum,x)=>sum+x,0)/moves.length
  const volatility=Math.sqrt(moves.reduce((sum,x)=>sum+(x-mean)**2,0)/(moves.length-1))
  const digits=last<0.1?6:4
  return [
   {label:name,value:round(last,digits),minimumFractionDigits:digits,unit:'元/'+(amount===1?'':amount)+label,
    change:'期内 '+(change>0?'+':'')+change.toFixed(2)+'%'},
   {label:name+' 区间振幅',value:round((max/min-1)*100,3),unit:'%',minimumFractionDigits:3,
    '最高':round(max,digits),'最低':round(min,digits),'最高日':days[prices.indexOf(max)],'最低日':days[prices.indexOf(min)]},
   {label:name+' 日波动率',value:round(volatility*100,3),unit:'%',minimumFractionDigits:3,'收益率样本数':moves.length}
  ]
 })
 return {...base,items,range,sources:[{name:source,url}],
  note:basis+(view==='conversion'?'变动金额为最新公布日折合金额减去区间首个公布日折合金额，按未舍入的原始汇率计算。':
   '振幅 = 最高价 ÷ 最低价 − 1。日波动率为相邻公布日对数收益率的样本标准差，未年化。')}
}

export function materializeEcbCrossRate(mapping,responses,now=new Date()){
 const {observedWorkbench:projection,title,type}=mapping
 const {count,columnNames,seriesNames,unit,digits,commentary,initialDate}=projection
 if(projection.view!==undefined)return cnyComparison(mapping,responses,now)
 if(!Number.isInteger(count)||count<1||count>100||!Number.isInteger(digits)||digits<0||digits>8||
    !['table','chart'].includes(type)||!Array.isArray(columnNames)||!columnNames.every(fieldFor))throw Error('参考汇率显示字段或窗口无效')
 const usd=rates(responses.usd,'USD'),cny=rates(responses.cny,'CNY')
 const dates=commonDates(usd,cny,count)
 const rows=dates.map(date=>({date,id:date,eurusd:usd.get(date),eurcny:cny.get(date),usdcny:Number((cny.get(date)/usd.get(date)).toFixed(digits))}))
 const values=rows.map(row=>columnNames.map(label=>row[fieldFor(label)]))
 const base={version:1,type,title,asOf:dates.at(-1),sources:[{label:'欧洲央行日参考汇率（ECB）',url:'https://data.ecb.europa.eu/'}],
  note:`最近 ${count} 个公布日（${dates[0]} 至 ${dates.at(-1)}）。USD/CNY = 同日 EUR/CNY ÷ EUR/USD，保留 ${digits} 位小数。欧洲央行工作日发布，仅供日度参考。`,
  ...(commentary&&day(initialDate)?{body:'生成时说明（'+initialDate+'）\n'+commentary}:{})}
 if(type==='table')return {...base,columns:columnNames,rows:values}
 if(!['line','area','bar','horizontal','groupedBar'].includes(mapping.variant)||!Array.isArray(seriesNames)||!seriesNames.length||seriesNames.some(name=>!['usdcny','eurusd','eurcny'].includes(fieldFor(name))))throw Error('参考汇率图表指标无效')
 return {...base,variant:mapping.variant,...(unit?{unit}:{}),labels:dates,series:seriesNames.map(name=>({name,values:rows.map(row=>row[fieldFor(name)])})),detailColumns:columnNames,detailRows:values}
}
export function observedEcbCrossRate(artifact,entries){
 if(!['chart','table'].includes(artifact?.type)||!artifact.sources?.length||
    !artifact.sources.every(s=>/欧洲央行|欧洲中央银行|\bECB\b/iu.test(s.label)&&(!s.url||/^https:\/\/(?:[\w-]+\.)*ecb\.europa\.eu(?:\/|$)/iu.test(s.url))))return
 const columnNames=artifact.type==='table'?artifact.columns:artifact.detailColumns
 const rows=artifact.type==='table'?artifact.rows:artifact.detailRows
 if(!Array.isArray(columnNames)||!Array.isArray(rows)||!rows.length||rows.length>100)return
 const keys=columnNames.map(fieldFor)
 if(keys.some(key=>!key)||new Set(keys).size!==keys.length||!keys.includes('date')||!keys.includes('usdcny'))return
 const seriesNames=artifact.type==='chart'?artifact.series?.map(series=>series.name):undefined
 if(artifact.type==='chart'&&(!seriesNames?.length||seriesNames.some(name=>!keys.includes(fieldFor(name)))))return
 const selected={}
 for(const entry of entries){
  if(entry.tool!=='public_data_query'||entry.args.source!=='ecb-fx')continue
  let parameters
  try{parameters=JSON.parse(entry.args.parameters_json??'{}')}catch{continue}
  if(!parameters||Object.keys(parameters).some(key=>!['currency','limit'].includes(key))||!['USD','CNY'].includes(parameters.currency))continue
  const key=parameters.currency.toLowerCase()
  if(selected[key])return // Multiple query windows need an explicit source reference.
  selected[key]=entry
 }
 if(!selected.usd||!selected.cny)return
 const dates=rows.map(row=>row[keys.indexOf('date')])
 if(!dates.every(day)||dates.at(-1)!==artifact.asOf||artifact.type==='chart'&&dates.some((date,i)=>date!==artifact.labels?.[i]))return
 const count=dates.length, digits=Number(artifact.note?.match(/保留\s*([0-8])\s*位/u)?.[1]??4)
 const mapping={version:1,type:artifact.type,title:artifact.title,...(artifact.variant?{variant:artifact.variant}:{}),observedWorkbench:{
  kind:'ecb-cross-rate',count,digits,columnNames,...(seriesNames?{seriesNames}:{}),...(artifact.unit?{unit:artifact.unit}:{}),
  ...(artifact.body?{commentary:artifact.body,initialDate:artifact.asOf}:{})
 }}
 const data=materializeEcbCrossRate(mapping,{usd:selected.usd.response,cny:selected.cny.response})
 // The latest N published dates must match the delivered window. Historical
 // slices keep their original bounds even when read from a rolling API.
 const newDates=data.labels??data.rows.map(row=>row[keys.indexOf('date')])
 if(dates.some((date,i)=>date!==newDates[i]))return
 const verified=data.detailRows??data.rows
 if(rows.some((row,i)=>!Array.isArray(row)||row.length!==keys.length||keys.some((key,j)=>
  key==='id'?row[j]!==dates[i]&&row[j]!=='FX'+(i+1):row[j]!==verified[i][j])))return
 if(artifact.type==='chart'&&artifact.series.some((series,i)=>!Array.isArray(series.values)||
  series.values.length!==count||series.values.some((value,j)=>value!==data.series[i].values[j])))return
 return {mapping,selected}
}
