import { cleanRules } from './condition-data.js'
import { forecastFields, hourlyFieldsOf } from './workbench-measurements.js'
import { economyLabel } from './workbench-economies.js'
import { ecbLabels } from './workbench-ecb-currencies.js'
import { forecastWords,pairedForecast,sharedBand,jointTemperature } from './workbench-city-forecast.js'

// A condition is a view over the original period, never a query parameter.
// Extract only an explicit comparison from the user's request. Do not
// inherit a numeric example, title or unverified model-authored threshold.
const ops = new Map([
 ['不低于','gte'],['不小于','gte'],['大于等于','gte'],['>=','gte'],['≥','gte'],
 ['不高于','lte'],['不超过','lte'],['小于等于','lte'],['<=','lte'],['≤','lte'],
 ['高于','gt'],['超过','gt'],['大于','gt'],['>','gt'],
 ['低于','lt'],['小于','lt'],['不到','lt'],['<','lt'],
])
const compare = new RegExp([...ops.keys()].join('|'),'gu')
const want=/选出|挑出|挑选出|筛出|筛[选一]|找出|看看?哪些|满足|圈出|查出|标[出注记亮]|列出|命中|符合|哪[几些](?:个|一)?[年日天时月]|多少[年天日月项次]|条件筛/u
const exclude=/例如|比如|举例|假如|假设|不要|不必|无需|不需要|不用|不想|不筛|并非|不满足|未满足|排除|之外|以外|不是|相差|连续.{0,4}[天日月年]|同比多|同比少|百分之|百分点|阈值.{0,4}(?:以上|以下)/u

const weatherFieldWords={
 precipitation_1h:['下一小时降水量','降水量','预报降水量','降雨量','雨量','下一小时雨量','下一小时降雨量','下一小时预报雨量','下一小时预报降水量'],
 air_temperature:['气温','温度'],wind_speed:['风速']
}

function fieldsFor(config,text){
 const id=config.profile
 if(id==='world-bank-trend'){
  let p
  try{p=JSON.parse(config.requests?.[0]?.parameters_json)}catch{return}
  if(typeof p?.country!=='string'||!['NY.GDP.MKTP.KD.ZG','FP.CPI.TOTL.ZG','SL.UEM.TOTL.ZS'].includes(p.indicator))return
  return p.country.split(';').map(code=>{
   const name=economyLabel(code)
   return {a:['','%',name],names:[name,code],qualifier:/(?:的)?(?:实际)?(?:GDP|国内生产总值)?(?:年度?|同比)?(?:通胀率?|失业率|增速|增长率|涨幅)?$/iu}
  })
 }
 if(id==='ecb-cny-comparison'&&/相对期初|同一起点|归一|较期初|涨跌幅/u.test(text)){
  if(config.amounts!==undefined&&(!Array.isArray(config.amounts)||config.amounts.some(x=>!x||!Object.hasOwn(ecbLabels,x.currency))))return
  return (config.amounts??[{currency:'EUR'},{currency:'USD'}]).map(({currency:c})=>({
   a:['','%',c+'/CNY'],names:[ecbLabels[c],c+'/CNY',c],qualifier:/(?:的)?(?:相对期初|较期初|归一后)?(?:的)?(?:百分比变化|涨跌幅|涨幅|表现|变化)?$/u
  }))
 }
 if(id==='met-hourly'&&Array.isArray(config.locations)){
  return config.locations.flatMap(place=>hourlyFieldsOf(config).flatMap(key=>{
   const field=forecastFields[key]
   if(!field)return []
   const {name,unit}=field
   const words=weatherFieldWords[key]
   return [{a:[name,unit,place],names:words.flatMap(w=>[place+w,place+'的'+w,...(config.locations.length===1?[w]:[])])}]
  }))
 }
 const column=(name,unit,...aliases)=>({a:[name,unit,''],names:[name,...aliases]})
 if(id==='github-repositories')return [column('Stars','','Star','星标数'),column('Forks','','Fork')]
 if(id==='npm-downloads')return [column('下载量','次','下载次数')]
 if(id==='usgs-earthquakes')return [column('深度','km','震源深度'),column('震级','','地震震级')]
 if(id==='crypto-quotes')return [column('日内涨跌','%','日内涨跌幅'),column('近24h 笔数','','成交笔数')]
}

function threshold(tail,field){
 const [column,unit]=field
 const match=/^([+\-−]?(?:(?:\d{1,3}(?:,\d{3}){1,3}|\d{1,12})(?:\.\d{1,8})?|零))(万|亿)?(°C|摄氏度|℃|度|m\/s|米每秒|mm|毫米|km|千米|公里|次|%|级|笔|个)?/u.exec(tail)
 if(!match)return
 const n=match[1]==='零'?0:Number(match[1].replaceAll(',',''))
 const suffix=match[3]||''
 const count=unit==='次'||['Stars','Forks','近24h 笔数'].includes(column)
 if(match[2]&&!count)return
 const value=n*(match[2]==='万'?10000:match[2]==='亿'?1e8:1)
 if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER)return
 const plain=column==='震级'?['','级']:column==='近24h 笔数'?['','笔']:['','个']
 const units={'%':['%'],'°C':['°C','摄氏度','℃','度'],'m/s':['m/s','米每秒'],mm:['mm','毫米'],km:['km','千米','公里'],次:['次',''],'':plain}
 if(!units[unit]?.includes(suffix)&&!((unit==='%'||unit==='mm')&&value===0&&!suffix))return
 const rest=tail.slice(match[0].length)
 // 1,00 or 1,0000 must never mean 1 or 1,000.
 if(/^[，,]\d/u.test(rest)||!/^(?:$|[，,。;；、？！!?”"）)]|并|以及|而|且|或|但|同时|的|时|之间|再|就|为止|才)/u.test(rest))return
 return value
}

// Only extend one unambiguous predicate across explicitly named
// locations. Mixed expressions can change meaning if distributed.
function sharedHourly(config,text,term){
 const cities=config.locations
 if(!Array.isArray(cities)||cities.length<2||cities.length>3||
    /或|除非|无论|若|假定|大约|接近|几乎|不足|相对|可能|概率/u.test(text))return
 const head=text.slice(0,term.index)
 const match=/(两(?:[个座]?城市|个?(?:地方|地点)|[地边市处])|各地|所有(?:城市|地点)|每(?:个|座)城市|各个地点)(?:同时)?的?(?:下(?:一|1)个?小时|之后一小时|逐小时|每个?小时)?(?:的)?(?:预报的?)?(降水量|降雨量|雨量|气温|温度|风速)(?:都|均|全)$/u.exec(head)
 if(!match||match[1].startsWith('两')&&cities.length!==2)return
 const key=hourlyFieldsOf(config).find(k=>weatherFieldWords[k]?.includes(match[2]))
 if(!key)return
 const {name,unit}=forecastFields[key]
 const op=ops.get(term[0])??'eq'
 const b=threshold(text.slice(term.index+term[0].length),[name,unit])
 if(b===undefined)return
 return cleanRules({join:'all',rows:cities.map(place=>({a:[name,unit,place],op,b}))})
}

// Only expand an explicit, non-inverted Celsius band. If a second
// comparison was not understood, never keep just the rainfall test.
function hourlyComparisons(words){
 if(/(?:气温|温度).{0,32}(?:之间|摄氏度|°C|度).{0,7}(?:不含|不包[含括]|开区间|排除)/u.test(words))return ''
 const text=forecastWords(words)
  .replace(/(?<=(?:气温|温度)(?:需|要|保持)?在|至|到|~)零([上下])(?=\d{1,3}(?:\.\d+)?(?:摄氏度|°C|度|到|至|~))/gu,(_,sign)=>sign==='下'?'-':'')
  .replace(
   /(温度|气温)(?:需|要|保持)?在([+-]?\d{1,3}(?:\.\d+)?)(?:摄氏度|°C|度)?(?:至|到|~)([+-]?\d{1,3}(?:\.\d+)?)(?:摄氏度|°C|度)(?:之间)?(?=$|[,、。;?!]|且|并|的|时|才)/gu,
   (all,field,low,high)=>Number(low)<=Number(high)?field+'>='+low+'°C且'+field+'<='+high+'°C':all)
 if(/(?:气温|温度)(?:需|要|保持)?在(?:[+−-]?\d|零[上下])/u.test(text))return ''
 return text.replace(/((?:雨量|降水量|降雨量)(?:是|为|=|等于)(?:零|0)(?:mm|毫米)?)、(?=气温|温度|风速)/gu,'$1且')
}

export function conditionIntent(config,request){
 if(!config||typeof request!=='string'||request.length>2400)return
 const normalized=request.normalize('NFKC').replace(/[ \t]/gu,'').replace(/−/gu,'-')
 // Keep the two place names in the saved rule. A single shared range
 // applies to each city separately, never to a mean or an envelope.
 if(config.profile==='met-hourly'&&config.timeZone==='Asia/Shanghai'&&config.locations?.length===2){
  const pair=sharedBand(normalized)
  const keys=hourlyFieldsOf(config)
  const joint=keys.length===1&&keys[0]==='air_temperature'&&jointTemperature(request)
  if(joint?.cities?.every(({name},i)=>name===config.locations[i])){
   const [place,other]=config.locations
   return cleanRules({join:'all',weatherPair:{other,basis:joint.basis,weekendsOnly:false},
    rows:[joint.low,joint.high].map(({op,b})=>({a:['气温','°C',place],op,b}))})
  }
  const points=pair&&pairedForecast(request)
  if(points?.every(({name},i)=>name===config.locations[i])&&keys.includes('precipitation_1h')&&keys.includes('air_temperature')){
   const [place,other]=config.locations
   return cleanRules({join:'all',weatherPair:{other,weekendsOnly:pair.weekend},rows:[
    {a:['下一小时降水量','mm',place],op:'eq',b:0},
    {a:['气温','°C',place],op:'gte',b:pair.low},
    {a:['气温','°C',place],op:'lte',b:pair.high}
   ]})
  }
  // Do not drop a second, unresolved temperature constraint when the
  // precipitation test happens to match a generic shared equality.
  if(/(?:气温|温度)(?:都|均|全)(?:需|要|保持)?在/u.test(normalized))return
 }
 const text=config.profile==='met-hourly'?hourlyComparisons(normalized).replace(
  /(?:无需|不要|不需要|不用|禁止)(?:自动|定时|定期)?(?:更新|刷新)(?=$|[,。;?!])/gu,''):normalized
 if(exclude.test(text)||!want.test(text)&&!(config.profile==='met-hourly'&&/哪(?:个|一|一段|段|些)(?:连续)?(?:时间|时段|小时)|最长连续|连续(?:时段)?最长/u.test(text)))return
 const terms=[...text.matchAll(compare)]
 if(config.profile==='met-hourly'){
  // Treat equality as an operator only after a weather measurement.
  // Do not interpret 是/为 in a date, title or explanatory prose.
  const equal=/(?<=(?:降水量|雨量|气温|温度|风速)(?:全|都|均)?)(?:是|为|=|等于)(?=[+\-]?\d|零)/gu
  terms.push(...text.matchAll(equal))
  terms.sort((a,b)=>a.index-b.index)
  if(terms.length===1){
   const shared=sharedHourly(config,text,terms[0])
   if(shared)return shared
  }
 }
 // A source-level magnitude floor (全球 ≥ 3 级地震) can precede a
 // distinct highlighting request. Discard only the exact inclusion
 // bound already enforced by that query, never a second view predicate.
 if(config.profile==='usgs-earthquakes'&&terms.length>=2&&config.requests?.length===1&&
    config.requests[0]?.source==='usgs-earthquakes'&&ops.get(terms[0][0])==='gte'){
  const [first,next]=terms
  const before=text.slice(0,first.index)
  const between=text.slice(first.index+first[0].length,next.index)
  const n=/^(\d+(?:\.\d+)?)级?(?:的)?(?:地震|事件|记录|[，,。;；])/u.exec(between)
  if(n&&/(?:全球|全世界|世界范围|世界各地|全地球|震级|M)$/iu.test(before)&&!want.test(before)&&
     /[，,。;；]/u.test(between)&&want.test(between)){
   if(/或/u.test(between))return
   let floor
   try{floor=JSON.parse(config.requests[0].parameters_json).minMagnitude}catch{return}
   if(Number(n[1])===floor)terms.shift()
  }
 }
 if(!terms.length||terms.length>3)return
 const fields=fieldsFor(config,text)
 if(!fields?.length)return
 const rows=[]
 let join
 for(const [i,term] of terms.entries()){
  const before=text.slice(0,term.index)
  const later=text.slice(term.index+term[0].length)
  // Multiple predicates must be explicitly connected; never collapse
  // an AND/OR expression with ambiguous grouping.
  if(i){
   const middle=text.slice(terms[i-1].index+terms[i-1][0].length,term.index)
   if(/[。;；\n]/u.test(middle))return
   const or=/或/u.test(middle),and=/且|并|同时|但|以及|而/u.test(middle)
   if(or===and||join&&join!==(or?'any':'all'))return
   join=or?'any':'all'
  }
  let grouped=false
  const matches=fields.filter(f=>{
   const head=(f.qualifier?before.replace(f.qualifier,''):before).toUpperCase()
   return f.names.some(name=>{
    if(!name||!head.endsWith(name.toUpperCase()))return false
    const prefix=head.slice(0,-name.length)
    const prior=prefix.replace(/(?:和|与|及|以及|跟|同|或|、)$/u,'')
    if(prior!==prefix&&fields.some(g=>g.names.some(k=>k&&prior.endsWith(k.toUpperCase()))||config.profile==='met-hourly'&&prior.endsWith(g.a[2].toUpperCase())))grouped=true
    return true
   })
  })
  // A list on the left has no single operand. Do not silently keep only
  // the last one just because its name is closest to the relation.
  if(grouped)return
  if(!matches.length&&i&&/(?:并且|而且|同时|且|或|或者|但)$/u.test(before)){
   const same=fields.find(f=>f.a===rows[i-1].a)
   if(same)matches.push(same)
  }
  if(!matches.length&&fields.length===1&&config.profile==='world-bank-trend'&&
     /(?:找出|筛出|标出|圈出|列出|哪些年|哪几年|通胀率?|增速|失业率|增长率|数值)$/u.test(before))matches.push(fields[0])
  if(matches.length!==1)return
  const a=matches[0].a
  let b=threshold(later,a)
  if(b===undefined){
   const others=fields.filter(f=>f!==matches[0]&&f.a[0]===a[0]&&f.a[1]===a[1]&&
    // “广州气温高于深圳” inherits only that same metric on the
    // right. Never turn “深圳风速” or a place prefix into a match.
    (config.profile==='met-hourly'?[...f.names,f.a[2]]:f.names).some(name=>{
     if(!name||!later.toUpperCase().startsWith(name.toUpperCase()))return false
     const rest=later.slice(name.length)
     return /^(?:$|[，,。；;？！!?”"）)]|并|而|且|或|但|同时|以及|的(?:年份|月份|时期|时间|日期|日子|时段|时候|天))/u.test(rest)
    }))
   if(others.length!==1)return
   b=others[0].a
  }
  rows.push({a,op:ops.get(term[0])??'eq',b})
 }
 return cleanRules({join:join??'all',rows})
}
