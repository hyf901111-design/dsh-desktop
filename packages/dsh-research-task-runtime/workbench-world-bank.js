// A fixed historical interval is an archive. It never schedules a recurring
// query. Each panel is a projection of the same versioned indicator response.
const indicators = Object.freeze({
  'NY.GDP.MKTP.KD.ZG': ['实际 GDP 年增速', '% per year', '%', 1],
  'FP.CPI.TOTL.ZG': ['消费价格通胀率', '% per year', '%', 1],
  'SL.UEM.TOTL.ZS': ['失业率', '% of labor force', '%', 1],
  'NY.GDP.MKTP.CD': ['名义 GDP', 'current USD', '亿美元', 1e8],
  'NY.GDP.PCAP.CD': ['人均 GDP', 'current USD/person', '美元/人', 1],
  'SP.POP.TOTL': ['总人口', 'persons', '万人', 1e4]
})
const regionNames = new Intl.DisplayNames(['zh-CN'], {type:'region', fallback:'none'})

export function worldBankWindow(parameters, view) {
  const {country,indicator,start,end} = parameters
  if (Object.keys(parameters).some(k=>!['country','indicator','start','end'].includes(k)) ||
      typeof country!=='string' || !/^[A-Z]{3}(?:;[A-Z]{3}){0,11}$/.test(country) ||
      typeof indicator!=='string' || !Object.hasOwn(indicators,indicator))
    throw Error('历史指标需要明确的三字国家代码和宿主已核对单位的世界银行指标。')
  const ids = country.split(';')
  if (new Set(ids).size!==ids.length || ids.includes('ALL') || !Number.isInteger(start) || !Number.isInteger(end) ||
      start<1900 || end<start || end>=new Date().getUTCFullYear() || end-start>30 || ids.length*(end-start+1)>100)
    throw Error('请使用不重复的国家、明确且已结束的起止年份，每批最多100个国家年度观测。当前年度或滚动跟踪请使用可更新来源。')
  if (view==='gap' && (ids.length<2 || ids.length>5)) throw Error('逐年两两差距对比支持 2–5 个经济体。')
  if (view==='trend' && start===end) throw Error('单年请用明细或跨国对比，趋势需要两个年度以上。')
  return {country,indicator,start,end}
}

export function worldBankHistory(title, view, parameters, response) {
  const {country,indicator,start,end}=worldBankWindow(parameters,view)
  const ids=country.split(';'), years=Array.from({length:end-start+1},(_,i)=>String(start+i))
  const [metric,sourceUnit,unit,scale]=indicators[indicator]
  const {coverage,records,sourceUrl,releasedAt}=response
  if (response.sourceId!=='world-bank' || !Array.isArray(records) || !records.length ||
      response.units?.value!==sourceUnit || coverage?.countries?.join(';')!==country ||
      coverage.start!==start || coverage.end!==end || new URL(sourceUrl).origin!=='https://api.worldbank.org')
    throw Error('世界银行响应与所选指标、国家或年份不匹配。')
  const cells=new Map(), names=new Map()
  for (const r of records) {
    const id=r.countryCode, key=id+':'+r.time
    if (!ids.includes(id) || !years.includes(r.time) || r.indicatorCode!==indicator || cells.has(key) ||
        !(r.value===null || Number.isFinite(r.value))) throw Error('世界银行指标含重复观测、无效值或范围外记录。')
    cells.set(key,r.value)
    const region=coverage.regions?.[id]
    const name=/^[A-Z]{2}$/.test(region) && regionNames.of(region)
    names.set(id,name || r.country || id)
  }
  const labels=ids.map(id=>names.get(id) || id)
  const raw=years.map(year=>ids.map(id=>cells.get(id+':'+year) ?? null))
  const missing=raw.flat().filter(v=>v===null).length
  if (missing===years.length*ids.length) throw Error('世界银行尚未提供所选国家和时间范围的有效观测。')
  const partial=missing ? '所选区间缺少 '+missing+' 项观测，原位保留缺失，不补零或插值。' : undefined
  const base={
    version:1, title, asOf:start+'–'+end+' · 历史快照'+(releasedAt?' · 来源更新 '+releasedAt:''),
    sources:[{label:'世界银行 · '+metric,url:sourceUrl}]
  }
  const originalUnit=scale===1?unit:sourceUnit==='persons'?'人':'美元'
  const detailColumns=['年份',...labels.map(name=>name+'（'+originalUnit+'）')]
  const detailRows=years.map((year,i)=>[year,...raw[i]])
  const note=[metric+' · '+indicator,partial].filter(Boolean).join('。')
  if (view==='table') {
    const rows=detailRows.map(row=>row.map(v=>v===null?'来源缺失':v))
    return {data:{...base,type:'table',columns:detailColumns,rows,note},partial}
  }
  const gap=view==='gap'
  const series=gap ? labels.flatMap((a,i)=>labels.slice(i+1).map((b,j)=>({
    name:a+' − '+b,values:raw.map(row=>{
      const lhs=row[i],rhs=row[i+j+1]
      return lhs===null || rhs===null ? null : (lhs-rhs)/scale
    })
  }))) : labels.map((name,i)=>({name,values:raw.map(row=>row[i]===null?null:row[i]/scale)}))
  if (!series.some(s=>s.values.some(Number.isFinite))) throw Error('各国没有可按同一年比较的有效数据，请查看原始明细。')
  const measure=gap && unit==='%'?'百分点':unit
  const variant=gap || missing ? 'groupedBar' : 'line'
  const explanation=gap?'差距按图例中前者减后者计算。':missing?'有缺测的年份不连线。':''
  const data={...base,type:'chart',variant,labels:years,series,unit:measure,detailColumns,detailRows,
    note:[note,explanation,scale===1?'':'图表按'+unit+'展示，明细保留原始'+originalUnit+'数值。'].filter(Boolean).join(' ')}
  return {data,partial}
}
