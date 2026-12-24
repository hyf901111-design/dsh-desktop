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
   const scale=input==='%'?(unit==='百分点'?1:0):unit===input?1:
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
 if(!Array.isArray(columns)||!unique(columns)||columns.length>32||
    !Array.isArray(rows)||rows.length<2||rows.length>366||
    rows.some(r=>!Array.isArray(r)||r.length!==columns.length||!text(r[0])))return []
 const num=v=>{
  if(v===null||['—','来源缺失','缺测','未披露','暂无数据'].includes(v))return null
  if(finite(v))return v
  if(typeof v==='string'&&/^[+\-−]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?%?$/u.test(v)){
   const n=Number(v.replaceAll(',','').replace('−','-').replace(/%$/u,''))
   if(finite(n))return n
  }
 }
 const labels=rows.map(r=>r[0])
 const time=chronological(labels)
 const measures=[]
 for(let i=1;i<columns.length;i++){
  const field=columns[i]
  if(/代码|序号|排名|编号|证券|名称|单位|币种|日期|报告期|年度?|时间|标识|交易日|成交量（枚）|^id$/iu.test(field))continue
  const v=rows.map(r=>num(r[i]))
  if(!v.every(cell)||!v.some(finite))continue
  const suffix=new Set(rows.filter((r,j)=>finite(v[j])).map(r=>String(r[i]).endsWith('%')))
  if(suffix.size!==1)continue
  const named=field.match(/[（(]([^()（）]{1,12})[）)]$/u)
  const unit=named?.[1]??(suffix.has(true)?'%':'')
  if(suffix.has(true)&&unit!=='%')continue
  const name=named?field.slice(0,named.index).trim():field
  if(!name)continue
  measures.push({name,unit,values:v})
 }
 if(!measures.length)return []
 // Do not assume arbitrary adjacent columns are comparable. Even when
 // units match the fields may describe different economic concepts.
 if(time) {
  return measures.flatMap(m=>block(m.name,m.unit,labels,[m]))
 }
 if(!unique(labels))return []
 // Prefer a comparable return to comparing unit prices across assets.
 const change=measures.findIndex(m=>/日内涨跌|涨跌幅|变化率|收益率/u.test(m.name))
 if(change>0)measures.unshift(...measures.splice(change,1))
 return measures.flatMap(m=>block(m.name,m.unit,[''],labels.map((name,i)=>({name,values:[m.values[i]]}))))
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
 return {unit,at:ticks[index],differenceUnit:/^(?:%|％|百分比)$/u.test(unit)?'百分点':unit,
  low,high,min,max,people,ranked,changes,gap:ranked.length>1?subtract(ranked[0].level,ranked.at(-1).level):null}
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
