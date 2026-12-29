// Only field identities, relations and reader-supplied thresholds can be
// persisted. Never keep a row index, a computed hit, or an observed value
// as a substitute for a reference series on the next publication.
export function cleanRules(value) {
 if (!value || !['all','any'].includes(value.join) || !Array.isArray(value.rows) ||
     !value.rows.length || value.rows.length > 3) return
 const field = f => Array.isArray(f) && f.length === 3 &&
  f.every(x => typeof x === 'string' && x.length <= 112 && !/[\x00-\x1f]/u.test(x)) && (f[0] || f[2])
 const rows = []
 for (const r of value.rows) {
  if (!r || !field(r.a) || !['gt','lt','gte','lte','eq'].includes(r.op)) return
  if (!Number.isFinite(r.b) && (!field(r.b) || r.b[0] !== r.a[0] || r.b[1] !== r.a[1] || r.b[2] === r.a[2])) return
  const item = {a:[...r.a],op:r.op,b:Array.isArray(r.b)?[...r.b]:r.b}
  if (rows.some(x => JSON.stringify(x) === JSON.stringify(item))) return
  rows.push(item)
 }
 if(value.weatherPair!==undefined){
  const other=value.weatherPair?.other,weekendsOnly=value.weatherPair?.weekendsOnly
  if(value.join!=='all'||typeof weekendsOnly!=='boolean'||
     typeof other!=='string'||!other||!field(['','',other]))return
  const basis=value.weatherPair?.basis
  if(basis!==undefined){
   const [low,high]=rows
   if(!['max','min'].includes(basis)||rows.length!==2||!['gte','gt'].includes(low.op)||!['lte','lt'].includes(high.op)||
      !rows.every(r=>r.a[0]==='气温'&&r.a[1]==='°C'&&r.a[2]&&r.a[2]!==other&&r.a[2]===low.a[2]&&Number.isFinite(r.b))||
      low.b>high.b||low.b===high.b&&(low.op==='gt'||high.op==='lt'))return
   return {join:'all',rows,weatherPair:{other,basis,weekendsOnly}}
  }
  if(rows.length!==3)return
  const [dry,low,high]=rows
  const place=dry.a[2]
  if(!place||place===other||dry.a[0]!=='下一小时降水量'||dry.a[1]!=='mm'||dry.op!=='eq'||dry.b!==0||
     low.op!=='gte'||high.op!=='lte'||low.b>high.b||
     ![low,high].every(r=>r.a[0]==='气温'&&r.a[1]==='°C'&&r.a[2]===place&&Number.isFinite(r.b)))return
  return {join:'all',rows,weatherPair:{other,weekendsOnly}}
 }
 return {join:value.join,rows}
}

// Derive comparable columns from the validated measures. For a series the
// records are dates. For a cross-section they are entities. All operands
// must point at the same sequence. Missing evidence is never a zero.
export function conditionSpace(measures) {
 const base=measures[0]
 if(!base || base.alreadyDifferenced)return
 const time=base.ticks.length>1
 const labels=time?base.ticks:base.series.map(r=>r.name)
 if(labels.length<2)return
 const fields=[],keyOf=r=>r.key??r.name
 for(const [m,d] of measures.entries()){
  if(time){
   if(d.alreadyDifferenced||d.ticks.length!==labels.length||!d.ticks.every((t,i)=>t===labels[i]))continue
   for(const [s,r] of d.series.entries()){
    const name=d.name&&r.name!==d.name?r.name+' · '+d.name:r.name
    fields.push({m,s,name,unit:d.unit,key:[d.name,d.unit,r.name],values:r.values})
   }
  }else{
   if(!d.name||d.ticks.length!==1||d.series.length!==labels.length||
       !d.series.every((r,i)=>keyOf(r)===keyOf(base.series[i])))continue
   fields.push({m,name:d.name,unit:d.unit,key:[d.name,d.unit,''],values:d.series.map(r=>r.values[0])})
  }
 }
 const entries=new Map(fields.map(f=>[JSON.stringify(f.key),f]))
 if(!fields.length||fields.length>32||entries.size!==fields.length)return
 const get=key=>entries.get(JSON.stringify(key))
 const compare=(a,op,b)=>op==='eq'?a===b:op==='gt'?a>b:op==='lt'?a<b:op==='gte'?a>=b:a<=b
 const peers=f=>time?fields.filter(h=>h.m===f.m&&h!==f&&h.unit===f.unit):[]
 const score=rules=>{
  if(!rules)return
  const rows=[]
  const pair=rules.weatherPair
  if(pair&&(!time||labels.some(t=>!/^\d{4}-\d\d-\d\d \d\d:\d\d$/u.test(t))))return
  const tests=pair?rules.rows.concat(rules.rows.map(r=>({...r,a:[r.a[0],r.a[1],pair.other]}))):rules.rows
  for(const r of tests){
   const a=get(r.a),other=Number.isFinite(r.b)?undefined:get(r.b)
   if(!a||(!Number.isFinite(r.b)&&(!other||!peers(a).includes(other))))return
   const b=other?other.values:labels.map(()=>r.b)
   const results=labels.map((_,i)=>Number.isFinite(a.values[i])&&Number.isFinite(b[i])?
    compare(a.values[i],r.op,b[i]):null)
   rows.push({a,b,other,results,op:r.op})
  }
  const any=rules.join==='any'
  // Keep both original readings. For max, at least one must reach
  // the lower bound and both must pass the upper bound. Min mirrors
  // this logic. A missing peer is only decisive when the other
  // already fails an all-test or succeeds on an any-test.
  const combine=(tests,some)=>tests.includes(some)?some:tests.includes(null)?null:!some
  const hits=[],unknown=[]
  const status=labels.map((_,i)=>{
   if(pair?.weekendsOnly){
    // These are already local wall-clock stamps. Interpret the date
    // component independently of the machine's timezone.
    const day=new Date(labels[i].slice(0,10)).getUTCDay()
    if(day!==0&&day!==6)return false
   }
   const tests=rows.map(r=>r.results[i])
   const hit=pair?.basis?combine([
    combine([tests[0],tests[2]],pair.basis==='max'),
    combine([tests[1],tests[3]],pair.basis==='min')
   ],false):combine(tests,any)
   if(hit===null)unknown.push(i)
   if(hit===true)hits.push(i)
   return hit
  })
  return {rows,hits,unknown,status,...(pair?{weatherPair:pair}:{})}
 }
 return {fields,labels,time,peers,get,score}
}
