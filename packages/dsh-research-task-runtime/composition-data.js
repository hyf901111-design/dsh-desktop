// Also serialized into the preview. Keep source parsing and arithmetic
// independent from presentation and strictly within a single metric.
export function compositionData(data) {
 if(!data||data.version!==1)return []
 const finite=Number.isFinite
 const cell=n=>n===null||finite(n)
 const text=s=>typeof s==='string'&&s.trim().length>0&&s.length<112
 const unique=items=>items.every(text)&&items.length===new Set(items).size
 const chronological=labels=>labels.length>=2&&labels.every((s,i)=>
  /^(?:19|20)\d\d(?:(?:-|\/)(?:0[1-9]|1[0-2])(?:(?:-|\/)(?:0[1-9]|[12]\d|3[01]))?|Q[1-4]|年)?$/u.test(s)&&
  (!i||labels[i-1].length===s.length&&labels[i-1]<s))
 const block=(name,unit,ticks,series)=>{
  if(series.length<1||series.length>32||ticks.length>366||!ticks.length||
    !unique(series.map(r=>r.name))||ticks.length*series.length>2400||
    series.some(s=>!Array.isArray(s.values)||s.values.length!==ticks.length||!s.values.every(cell))||
    !series.some(s=>s.values.some(finite)))return []
  return [{name,unit,ticks,series}]
 }
 if(data.type==='chart'){
  if(!['line','area','groupedBar','bar','horizontal','column'].includes(data.variant)||
     !Array.isArray(data.labels)||!Array.isArray(data.series)||!data.series.length||
     data.series.some(r=>!r||!text(r.name)||!Array.isArray(r.values)||r.unit&&r.unit!==data.unit||r.axis==='right')||
     data.y2Unit||data.secondaryUnit||data.axes||data.stacked)return []
  const labels=data.labels,unit=typeof data.unit==='string'?data.unit:''
  if(!unique(labels)||data.series.some(r=>r.values.length!==labels.length))return []
  if(chronological(labels)){
   const original=block('',unit,labels,data.series)
   if(!original.length||!data.series.every(r=>r.name.includes(' − ')))return original
   // A set of differences is not a set of observations. Recover the operands
   // only when the full dated detail reconciles with every plotted pair.
   // Otherwise allow reading individual traces but never subtract them again.
   original[0].alreadyDifferenced=true
   const cols=data.detailColumns,raw=data.detailRows
   if(!Array.isArray(cols)||cols.length<3||cols.length>9||!unique(cols)||!Array.isArray(raw)||
      raw.length!==labels.length||raw.some((r,j)=>!Array.isArray(r)||r.length!==cols.length||
        r[0]!==labels[j]||!r.slice(1).every(cell)))return original
   const fields=cols.slice(1).map(c=>/^(.+?)（([^（）]+)）$/u.exec(c))
   if(fields.some(f=>!f||f[2]!==fields[0]?.[2]))return original
   const input=fields[0][2]
   const scale=input==='%'?(unit==='百分点'?1:0):input==='‰'&&unit==='千分点'?1:unit===input?1:
    unit==='亿美元'&&input==='美元'?1e8:unit==='万人'&&input==='人'?1e4:0
   if(!scale||fields.length*(fields.length-1)/2!==data.series.length)return original
   const entries=new Map(data.series.map(r=>[r.name,r.values]))
   for(let a=0;a<fields.length;a++)for(let b=a+1;b<fields.length;b++){
    const deltas=entries.get(fields[a][1]+' − '+fields[b][1])
    if(!deltas||!raw.every((r,i)=>{
     const left=r[a+1],right=r[b+1]
     return left===null||right===null?deltas[i]===null:(left-right)/scale===deltas[i]
    }))return original
   }
   const operands=fields.map((f,i)=>({name:f[1],values:raw.map(r=>r[i+1]===null?null:r[i+1]/scale)}))
   const recovered=block('',scale===1?input:unit,labels,operands)
   if(!recovered.length)return original
   recovered[0].pairedSource=true
   return recovered
  }
  if(data.series.length!==1||labels.length<2)return []
  return block(data.series[0].name,unit,[''],labels.map((name,i)=>({name,values:[data.series[0].values[i]]})))
 }
 if(!(data.type==='market'&&data.variant==='table'||data.type==='table'))return []
 const {rows,columns}=data
 // A declared column map is stricter than inferring a series from text.
 // An event can share a place with another event. Only a stable, unique
 // source key can identify it across a sort or a subsequent observation.
 const descriptor=data.exploration
 if(descriptor!==undefined){
  const valueText=s=>typeof s==='string'&&s.trim().length>0&&s.length<=256
  const distinct=a=>new Set(a).size===a.length
  const column=i=>Number.isInteger(i)&&i>=0&&i<columns.length
  if(descriptor?.version!==1||!Array.isArray(columns)||!unique(columns)||columns.length>32||
    !Array.isArray(rows)||!rows.length||rows.length>100||
    rows.some(r=>!Array.isArray(r)||r.length!==columns.length||!valueText(r[0])||
      r.some(v=>!cell(v)&&typeof v!=='string')))return []
  const {fields,detail=[],clock,labels,identity,description,eventTime,zone,link}=descriptor
  if(!Array.isArray(fields)||!fields.length||fields.length>10||
    !fields.every(f=>text(f?.name)&&typeof f.unit==='string'&&f.unit.length<=24)||!distinct(fields.map(f=>f.name)))return []
  const numeric=i=>column(i)&&i!==0&&rows.every(r=>cell(r[i])||r[i]==='缺测')
  if(descriptor.calendar!==undefined){
   const [field]=fields,ticks=rows.map(r=>r[0])
   if(descriptor.calendar!==0||clock!==undefined||identity!==undefined||
     columns[0]!=='日期（UTC）'||!Array.isArray(labels)||labels.length<1||labels.length>6||
     labels.length!==columns.length-1||fields.length!==1||field.name!=='每日下载量'||field.unit!=='次'||
     !Array.isArray(field.fields)||field.fields.length!==labels.length||
     !labels.every((s,i)=>columns[i+1]===s&&field.fields[i]===i+1)||
     ticks.length<7||ticks.length>30||descriptor.through!==ticks.at(-1)||
     !ticks.every((t,i)=>/^\d{4}-\d\d-\d\d$/u.test(t)&&finite(Date.parse(t))&&
       new Date(t).toISOString().startsWith(t)&&(!i||Date.parse(t)-Date.parse(ticks[i-1])===86400000)))return []
   const counts=rows.flatMap(row=>row.slice(1))
   if(!counts.every(v=>Number.isSafeInteger(v)&&v>=0)||!Number.isSafeInteger(counts.reduce((a,b)=>a+b,0)))return []
   return block(field.name,field.unit,ticks,labels.map((name,i)=>({name,values:rows.map(row=>row[i+1])})))
    .map(d=>({...d,downloads:true}))
  }
  if(clock===0){
   if(!Array.isArray(labels)||!unique(labels)||!labels.length||labels.length>8||!text(zone)||rows.length<2||
     fields.some(f=>!Array.isArray(f.fields)||f.fields.length!==labels.length||!f.fields.every(numeric))||
     !distinct(fields.flatMap(f=>f.fields)))return []
   const ticks=rows.map(r=>r[clock])
   if(!ticks.every((t,j)=>/^\d{4}-\d\d-\d\d \d\d:\d\d$/u.test(t)&&
      Number.isFinite(Date.parse(t.replace(' ','T')+'Z'))&&(!j||ticks[j-1]<t)))return []
   let city
   if(descriptor.locationClock!==undefined){
    if(!text(descriptor.locationClock)||labels.length!==1||!['北京时间','UTC'].includes(zone))return []
    const local=rows.map(r=>r[1])
    // Each wall-clock label must denote the same instant as the stable
    // time axis. In a DST fold even the two repeated labels are distinct.
    if(!local.every((value,i)=>{
     const parts=typeof value==='string'&&/^(\d{4}-\d\d-\d\d \d\d:\d\d) UTC([+-]\d\d:\d\d)?$/u.exec(value)
     return parts&&Date.parse(parts[1].replace(' ','T')+(parts[2]||'Z'))===
       Date.parse(ticks[i].replace(' ','T')+(zone==='UTC'?'Z':'+08:00'))
    }))return []
    city={name:labels[0],zone:descriptor.locationClock,ticks:local}
   }
   return fields.flatMap(f=>{
    const series=labels.map((name,i)=>({name,values:rows.map(r=>finite(r[f.fields[i]])?r[f.fields[i]]:null)}))
    return block(f.name,f.unit,ticks,series).map(d=>({...d,clock:true,zone,...(city?{city}:{})}))
   })
  }
  if(clock!==undefined||!column(identity)||!rows.every(r=>valueText(r[identity]))||
    !distinct(rows.map(r=>r[identity]))||!Array.isArray(detail)||!detail.every(column)||
    description!==undefined&&!column(description)||eventTime!==undefined&&!column(eventTime)||
    link!==undefined&&!text(link)||fields.some(f=>!numeric(f.field))||
    !distinct([identity,...fields.map(f=>f.field),...detail,...(description===undefined?[]:[description])]))return []
  const record={detail,description,eventTime,link}
  const quote=descriptor.quoteTime
  if(column(quote)&&detail.includes(quote)&&columns[quote]==='最后报价（北京时间）'&&
     columns[identity]==='代码'&&rows.every(r=>/^\d{6}$/u.test(r[identity])&&/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/u.test(r[quote]))){
   record.quote={time:quote,code:identity}
  }
  const registry=descriptor.registry
  if(link==='原仓库'&&columns[0]==='仓库'&&registry&&column(registry.column)&&
     detail.includes(registry.column)&&columns[registry.column]==='npm 包名'&&
     [1,7,30].includes(registry.days)&&fields.length===2&&fields[0].name==='Stars'&&fields[1].name==='下载量'&&
     rows.every((r,i)=>valueText(r[registry.column])&&data.rowLinks?.[i]==='https://github.com/'+r[0])&&
     distinct(rows.map(r=>r[registry.column]))){
   record.registry={column:registry.column,days:registry.days}
  }
  // Never substitute the update timestamp for an absent push. Older
  // receipts report retrieval to the minute. Compare exact published
  // times for ranking, then count only clock minutes for the label.
  if(link==='原仓库'&&columns[0]==='仓库'&&typeof data.asOf==='string'){
   const col=columns.indexOf('最后推送（UTC）')
   const cutoff=/^GitHub · (?:\d{4}-\d\d-\d\d \d\d:\d\d 至 )?(\d{4}-\d\d-\d\d \d\d:\d\d) UTC 获取$/u.exec(data.asOf)
   const end=cutoff?Date.parse(cutoff[1].replace(' ','T')+':00Z'):NaN
   if(detail.includes(col)&&finite(end)&&rows.every((r,i)=>data.rowLinks?.[i]==='https://github.com/'+r[0])){
    const times=rows.map(r=>{
     const raw=r[col]
     if(typeof raw!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?Z$/u.test(raw))return null
     const t=Date.parse(raw.replace(' ','T'))
     return finite(t)&&t<end+60000?t:null
    })
    if(times.some(finite))record.push={end,col,times}
   }
  }
  // Only locate records with an explicit, unambiguous event schema.
  // Ordinary numerical columns, unverified places and missing coordinates
  // must never become locations or be filled from a place name.
  if(eventTime!==undefined&&typeof descriptor.windowEnd==='string'&&descriptor.windowEnd.endsWith('Z')){
   const lat=columns.indexOf('纬度（°）'),lon=columns.indexOf('经度（°）'),time=columns.indexOf('原始时间（UTC）')
   const end=Date.parse(descriptor.windowEnd)
   const span=descriptor.windowStart===undefined?86400000:end-Date.parse(descriptor.windowStart)
   if(detail.includes(lat)&&detail.includes(lon)&&time>=0&&finite(end)&&span>=86400000&&span<=7*86400000&&span%86400000===0){
    const locations=rows.map(r=>({
     lat:r[lat],lon:r[lon],
     ratio:typeof r[time]==='string'&&r[time].endsWith('Z')?1-(end-Date.parse(r[time]))/span:NaN
    }))
    if(locations.every(({lat,lon,ratio},i)=>finite(lat)&&Math.abs(lat)<=90&&finite(lon)&&Math.abs(lon)<=180&&
      finite(ratio)&&ratio>=0&&ratio<=1&&(!i||ratio<=locations[i-1].ratio)))record.locations=locations
   }
  }
  return fields.flatMap(({name,unit,field})=>{
   // Tencent may report 0 for an unpublished opening price or range.
   // Keep the provider's receipt intact. Only positive stock prices
   // enter comparisons. A zero percentage is still a valid flat move.
   const price=record.quote&&unit==='元'&&!['涨跌额','成交额'].includes(name)
   const series=rows.map(r=>({name:r[0],key:r[identity],values:[
    finite(r[field])&&(!price||r[field]>0)?r[field]:null
   ]}))
   // An entirely missing reference still has to show “不可比”. Never
   // silently substitute another denominator during refresh.
   return record.quote||series.some(s=>finite(s.values[0]))?[{name,unit,ticks:[''],series,record,column:field}]:[]
  })
 }
 if(!Array.isArray(columns)||!unique(columns)||columns.length>32||
    !Array.isArray(rows)||rows.length<2||rows.length>366||
    rows.some(r=>!Array.isArray(r)||r.length!==columns.length))return []
 // In ranked exports the ordinal occupies the first column. It is
 // neither an entity nor a comparable measure. Resolve a unique subject
 // independently, leaving column numbers and the original table intact.
 const ordered=/^(?:排名|名次|rank)$/iu.test(columns[0])
 let subject=0
 if(ordered){
  const names=columns.flatMap((title,i)=>/^(?:(?:证券|股票|基金|产品|公司|企业|机构|团队|项目|品牌|仓库)?(?:简称|名称)|公司|企业|机构|仓库|品牌|国家|地区|城市|品种|产品|name)$/iu.test(title)?[i]:[])
  if(names.length!==1||rows.some((r,i)=>String(r[0])!==String(i+1)))return []
  subject=names[0]
  if(!unique(rows.map(r=>r[subject]))||rows.some(r=>r[subject].trim()!==r[subject]))return []
  const times=columns.flatMap((field,i)=>/^(?:交易日(?:期)?|数据日期|报告期|日期|date)$/iu.test(field)?[i]:[])
  if(times.some(i=>!text(rows[0][i])||rows.some(r=>r[i]!==rows[0][i])))return []
 }
 if(rows.some(r=>!text(r[subject])))return []
 const num=v=>{
  if(v===null||['—','来源缺失','缺测','未披露','暂无数据'].includes(v))return null
  if(finite(v))return v
  if(typeof v==='string'&&/^[+\-−]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?%?$/u.test(v)){
   const n=Number(v.replaceAll(',','').replace('−','-').replace(/%$/u,''))
   if(finite(n))return n
  }
 }
 const labels=rows.map(r=>r[subject])
 const time=chronological(labels)
 // A unit carried per row is evidence, not another measure. With
 // different currencies or units a common numerical axis would lie.
 const units=columns.map((name,i)=>/^(?:计价单位|价格单位|单位|币种|货币|币别|currency|units?)$/iu.test(name.trim())?i:-1).filter(i=>i>0)
 const mixed=units.some(i=>!text(rows[0][i])||rows.some(row=>row[i]!==rows[0][i]))
 const measures=[]
 for(let i=1;i<columns.length;i++){
  const field=columns[i]
  if(i===subject||units.includes(i)||/代码|序号|排名|编号|证券|名称|单位|币种|日期|报告期|年度?|时间|标识|交易日|成交量（枚）|最后报价|^id$/iu.test(field))continue
  const v=rows.map(r=>num(r[i]))
  if(!v.every(cell)||!v.some(finite))continue
  const suffix=new Set(rows.filter((r,j)=>finite(v[j])).map(r=>String(r[i]).endsWith('%')))
  if(suffix.size!==1)continue
  const named=field.match(/[（(]([^()（）]{1,12})[）)]$/u)
  const unit=named?.[1]??(suffix.has(true)?'%':'')
  if(suffix.has(true)&&unit!=='%')continue
  if(mixed&&unit!=='%')continue
  const name=named?field.slice(0,named.index).trim():field
  if(!name)continue
  const rowUnit=units.length===1&&rows[0][units[0]]
  const denomination=!unit&&text(rowUnit)&&rowUnit.length<=12&&/^(?:现价|最新价|开盘|最高|最低|收盘|单价)$/u.test(name)?rowUnit:unit
  measures.push({name,unit:denomination,values:v,column:i})
 }
 if(!measures.length)return []
 // A column can lead the comparison only when both the caption and
 // the actual sequence agree. Never infer a sort key from correlated
 // figures in a small sample, a rounded tie or a unit in a different row.
 let ranking
 if(ordered){
  if(mixed||time||measures.length<2||typeof data.title!=='string')return []
  const title=data.title.normalize('NFKC').replace(/\s/gu,'')
  const keys=measures.filter(m=>{
   const label=m.name.normalize('NFKC').replace(/\s/gu,'')
   if(!['降序','从高到低','由高到低','从大到小'].some(order=>title.includes('按'+label+order)))return false
   return m.values.every((v,i)=>finite(v)&&(!i||m.values[i-1]>v))
  })
  if(keys.length!==1)return []
  ranking={subject,metric:keys[0].column}
 }
 // Do not assume arbitrary adjacent columns are comparable. Even when
 // units match the fields may describe different economic concepts.
 if(time) {
  return measures.flatMap(({name,unit,values})=>block(name,unit,labels,[{name,unit,values}]))
 }
 // A long table can have one row per (object, period). Only pivot a
 // named, unambiguous grain. Never sum duplicates, guess currencies,
 // choose a revision or turn another dimension into a measurement.
 if(!unique(labels)){
  if(mixed||!/^(?:公司|公司名称|企业|企业名称|名称|证券简称|产品|品种|地区|区域|省份|城市|国家|国家或地区|经济体|对象|主体|项目|机构|品牌|团队|门店|渠道|行业|部门|站点|地点|entity|company|country|region)$/iu.test(columns[0]))return []
  const index=re=>columns.flatMap((field,i)=>re.test(field)?[i]:[])
  const period=index(/^(?:年报|年份|年度|财年|报告期|时间|日期|季度|月份|期间|统计期|交易日|year|period|date)$/iu)
  const codes=index(/^(?:证券代码|公司代码|股票代码|国家代码|地区代码|代码|编号|code|id)$/iu)
  const metadata=index(/^(?:披露日|公告日期|披露日期|来源|数据来源|出处|单位|币种|currency|units?)$/iu)
  if(period.length!==1||codes.length>1)return []
  const [when]=period,[code]=codes
  const fields=measures.filter(m=>m.column!==when&&!codes.includes(m.column)&&!metadata.includes(m.column)&&m.unit)
  const known=new Set([0,when,...codes,...metadata,...units,...fields.map(m=>m.column)])
  if(known.size!==columns.length||!fields.length||fields.length>10||!unique(fields.map(m=>m.name)))return []
  const times=rows.map(r=>String(r[when]))
  const ticks=[...new Set(times)].sort()
  if(!chronological(ticks)||!ticks.every(t=>t.replace(/\d/gu,'0')===ticks[0].replace(/\d/gu,'0')&&
     (t.length!==10||Number.isFinite(Date.parse(t.replaceAll('/','-')))&&new Date(t.replaceAll('/','-')).toISOString().slice(0,10)===t.replaceAll('/','-'))))return []
  const names=[...new Set(labels)]
  if(names.length<2||names.length>8||names.some(n=>n.trim()!==n||/^(?:合计|汇总|总计|小计|其他|—|缺测|未知)$/u.test(n)))return []
  const members=new Map(names.map(name=>[name,new Map()]))
  const keys=new Map()
  for(const [i,r] of rows.entries()){
   const key=code===undefined?r[0]:r[code],byDate=members.get(r[0])
   if(!text(key)||key.trim()!==key||keys.has(key)&&keys.get(key)!==r[0]||byDate.has(times[i]))return []
   keys.set(key,r[0])
   byDate.set(times[i],i)
  }
  if(keys.size!==names.length||![...members.values()].every(m=>m.size>=2)||
     !ticks.some(t=>names.filter(name=>members.get(name).has(t)).length>=2))return []
  // Resolve originals by the source date even when the chart is zoomed.
  const ledger={when,code,metadata,members}
  // A heading alone does not establish how a rate was computed.
  // Show a denominator only if one and only one column reconciles
  // every reported observation, at the filing view's four-decimal scale.
  for(const m of fields){
   const profit=m.name==='净利率'?'合并净利润':m.name==='归母净利率'?'归母净利润':''
   if(!profit||m.unit!=='%')continue
   const income=columns.indexOf(profit+'（元）')
   if(income<0)continue
   const known=rows.filter(r=>Number.isFinite(r[m.column]))
   if(!known.length)continue
   const choices=['营业收入','营业总收入'].flatMap(label=>{
    const sales=columns.indexOf(label+'（元）')
    if(sales<0||!known.every(r=>Number.isFinite(r[income])&&Number.isFinite(r[sales])&&r[sales]>0&&
       Math.round(r[income]/r[sales]*100*1e4)/1e4===r[m.column]))return []
    return [{profit,income,label,sales}]
   })
   if(choices.length===1)m.rate=choices[0]
  }
  return fields.flatMap(m=>block(m.name,m.unit,ticks,names.map(name=>({name,values:ticks.map(t=>{
   const i=members.get(name).get(t)
   return i===undefined?null:m.values[i]
  })}))).map(b=>({...b,column:m.column,ledger,...(m.rate&&{rate:m.rate})})))
 }
 // Prefer a comparable return to comparing unit prices across assets.
 const change=measures.findIndex(m=>ranking?m.column===ranking.metric:/日内涨跌|涨跌幅|变化率|收益率/u.test(m.name))
 if(change>0)measures.unshift(...measures.splice(change,1))
 return measures.flatMap(m=>block(m.name,m.unit,[''],labels.map((name,i)=>({name,values:[m.values[i]]})))
  .map(d=>({...d,column:m.column,...(ranking&&{ranking})})))
}

export function compositionStats(dataset,index) {
 const {series,ticks,unit}=dataset
 const finite=Number.isFinite
 const subtract=(a,b)=>{
  if(finite(a)&&finite(b)&&finite(a-b))return a-b
  return null
 }
 const people=series.map((s,i)=>{
  const valid=s.values.filter(finite)
  const low=valid.length?Math.min(...valid):null,high=valid.length?Math.max(...valid):null
  const level=s.values[index]
  return {i,name:s.name,values:s.values,level,low,high,base:s.values[0],
   lowIndex:s.values.indexOf(low),highIndex:s.values.indexOf(high),change:subtract(level,s.values[0])}
 })
 const ranked=people.filter(r=>finite(r.level)).sort((a,b)=>b.level-a.level)
 const changes=people.filter(r=>finite(r.change)).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))
 const values=series.flatMap(s=>s.values).filter(finite)
 const low=Math.min(...values),high=Math.max(...values)
 const min=Math.min(0,ranked.at(-1)?.level??0),max=Math.max(0,ranked[0]?.level??0)
 return {unit,at:ticks[index],differenceUnit:/^(?:%|％|百分比)$/u.test(unit)?'百分点':unit==='‰'?'千分点':unit,
  low,high,min,max,people,ranked,changes,gap:ranked.length>1?subtract(ranked[0].level,ranked.at(-1).level):null}
}

// Equal-width intervals, closed on the left. Treat a constant as one
// observed value. Compute counts only from finite observations, including
// the case where a secondary metric is absent on some of the records.
export function observationBins(rows){
 const values=rows.map(r=>r.level).filter(Number.isFinite)
 if(!values.length)return []
 const min=Math.min(...values),max=Math.max(...values)
 if(min===max)return [{from:min,to:min,items:rows.filter(r=>r.level===min).map(r=>r.i)}]
 const rough=(max-min)/Math.min(8,Math.max(3,Math.ceil(Math.sqrt(values.length))))
 const power=10**Math.floor(Math.log10(rough))
 const width=[1,2,2.5,5,10].map(a=>a*power).find(a=>a>=rough)
 if(!Number.isFinite(width)||width===0)return []
 const first=Math.floor(min/width)
 const boundaries=Array.from({length:12},(_,i)=>Number(((first+i)*width).toPrecision(14)))
 if(!boundaries.every((x,i)=>Number.isFinite(x)&&(!i||x>boundaries[i-1]))||
    boundaries[0]>min||boundaries.at(-1)<=max)return []
 const result=[]
 for(let i=0;boundaries[i]<=max;i++){
  const from=boundaries[i],to=boundaries[i+1]
  const items=rows.filter(r=>Number.isFinite(r.level)&&r.level>=from&&r.level<to).map(r=>r.i)
  result.push({from,to,items})
 }
 return result
}

// Detect changes between consecutive observed signs. Ties do not swap
// the order, and gaps in the published record break the chain.
export function pairDifference(left,right){
 let prior=0,cap=null,comparable=false,incomplete=false,adjacent=false
 const flips=[]
 const deltas=left.map((v,i)=>{
  const w=right[i]
  if(!Number.isFinite(v)||!Number.isFinite(w)||!Number.isFinite(v-w)){
   prior=0
   incomplete=true
   adjacent=false
   return null
  }
  if(adjacent)comparable=true
  adjacent=true
  const delta=v-w,sign=Math.sign(delta)
  if(prior&&sign&&sign!==prior)flips.push(i)
  if(sign)prior=sign
  cap=Math.max(cap??0,Math.abs(delta))
  return delta
 })
 return {deltas,cap,flips,incomplete,comparable}
}
