// One record per entity and a pair of comparable source columns.
// A ratio between two counts is not a probability or a share of a
// population. A zero denominator has no value, also for zero / zero.
export function ratioSpace(measures){
 const group=d=>{
  if(!Number.isInteger(d.column)||d.column<1||d.column>31||d.clock||d.record?.eventTime!==undefined||
      d.alreadyDifferenced||d.ticks.length!==1||d.ticks[0]!==''||!d.series.length||d.series.length>32||
      /(?:累计|环比|同比|成本|变化|涨跌|率|差额|增幅|比例|汇率|估[计算]|平均|%|\/)/u.test(d.name))return
  if(/^(?:Stars?|Forks?|开放项(?:（含 PR）)?|次数|件数|下载[量数]|交易数|笔数|条数|篇数|引用数|论文数|文章数)$/iu.test(d.name)&&
      /^(?:次|个|件|笔|条|份|篇|项)?$/u.test(d.unit)&&
      d.series.every(s=>s.values[0]===null||Number.isSafeInteger(s.values[0])&&s.values[0]>=0))return 'count'
  if(/^(?:最新价|今开|昨收|开盘价|收盘价|最高价?|最低价?)$/u.test(d.name)&&
      /^(?:元|美元|港元|欧元|日元|英镑)$/u.test(d.unit)&&
      d.series.every(s=>s.values[0]===null||Number.isFinite(s.values[0])&&s.values[0]>=0))return 'price:'+d.unit
 }
 const slots=measures.filter(group)
 if(slots.length<2||new Set(slots.map(d=>d.column)).size!==slots.length)return
 const peers=d=>slots.filter(f=>f!==d&&group(d)===group(f)&&f.series.length===d.series.length&&
  f.series.every((s,i)=>s.name===d.series[i].name))
 const fields=slots.filter(d=>peers(d).length)
 if(!fields.length)return
 const signature=(a,b,u,ascending=false,magnitude=false)=>
  'ratio: '+a.column+'/'+b.column+' '+u+(u==='change'?(magnitude?' abs':'')+(ascending?' asc':''):'')
 function evaluate(token){
  const match=/^ratio: (\d+)\/(\d+) (1|100|1000|10000|%|change)( abs)?( asc)?$/u.exec(token)
  if(!match&&token!=='ratio')return
  const a=match?fields.find(d=>d.column===Number(match[1])):fields[0]
  if(!a)return
  const other=peers(a)
  const b=match?other.find(d=>d.column===Number(match[2])):other[0]
  if(!b)return
  const count=group(a)==='count'
  const scales=count?['1','%','100','1000','10000']:['1','%']
  const relative=!count&&a.record?.quote&&a.name==='最新价'
  if(relative)scales.push('change')
  const unit=match?match[3]:relative?'change':'1'
  const magnitude=!!match?.[4],ascending=!!match?.[5]
  if(!scales.includes(unit)||(ascending||magnitude)&&unit!=='change')return
  const multiple=unit==='%'?100:Number(unit)
  const items=a.series.map(({name,values:[y]},i)=>{
   const x=b.series[i].values[0]
   const valid=Number.isFinite(x)&&x>0&&Number.isFinite(y)
   const v=!valid?NaN:unit==='change'?(y>0?(y/x-1)*100:NaN):y/x*multiple
   return {x,y,name,i,value:Number.isFinite(v)?v:null}
  })
  const ranked=items.slice().sort((l,r)=>{
   if(l.value===null||r.value===null)return Number(l.value===null)-Number(r.value===null)
   if(magnitude)return (ascending?1:-1)*(Math.abs(l.value)-Math.abs(r.value))
   if(!count)return ascending?l.value-r.value:r.value-l.value
   const delta=BigInt(r.y)*BigInt(l.x)-BigInt(l.y)*BigInt(r.x)
   return delta>0n?1:delta<0n?-1:0
  })
  return {a,b,unit,scales,items,ranked,count,other,ascending,magnitude}
 }
 return {fields,peers,evaluate,signature}
}
