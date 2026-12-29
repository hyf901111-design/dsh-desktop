// A fixed historical interval is an archive. It never schedules a recurring
// query. Each panel is a projection of the same versioned indicator response.
export function worldBankGapText(missing) {
  return '所选区间缺少 '+missing+' 项观测，原位保留缺失，不补零或插值。'
}

// This also runs in the desktop renderer for previously saved outputs.
// The receipt, source and original year-by-economy grid must agree. A
// fallback view, a missing feature or a failed refresh is not a source gap.
export function worldBankObservedCoverage(spec,receipt) {
  if(receipt?.deliveryStatus!=='partial'||receipt.recoveryMode!=='incomplete-scope'||
     !Array.isArray(receipt.unmetRequirements)||receipt.unmetRequirements.length!==1||
     spec?.type!=='html'||typeof spec.html!=='string')return
  const raw=spec.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/u)?.[1]
  if(!raw)return
  let d
  try{d=JSON.parse(raw)?.data}catch{return}
  if(!Array.isArray(d?.sources)||!d.sources.length||
     !d.sources.every(s=>typeof s?.url==='string'&&/^https:\/\/api\.worldbank\.org\/v2\/country\/[A-Z;]+\/indicator\/[A-Z0-9.]+\?/u.test(s.url)))return
  const rows=d.type==='chart'?d.detailRows:d.type==='table'?d.rows:null
  const width=(d.type==='chart'?d.detailColumns:d.columns)?.length
  if(!Array.isArray(rows)||!Number.isSafeInteger(width)||width<2||width>13||!rows.length)return
  let missing=0
  const years=new Set()
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==width||!/^\d{4}$/u.test(row[0])||years.has(String(row[0])))return
    years.add(String(row[0]))
    for(const v of row.slice(1)){
      if(v===(d.type==='chart'?null:'来源缺失'))missing++
      else if(!Number.isFinite(v))return
    }
  }
  const total=rows.length*(width-1)
  if(!missing||missing>=total||receipt.unmetRequirements[0]!==worldBankGapText(missing)||
     typeof d.note!=='string'||!d.note.includes(worldBankGapText(missing)))return
  return {observed:total-missing,total}
}

const indicators = Object.freeze({
  'NY.GDP.MKTP.KD.ZG': ['实际 GDP 年增速', '% per year', '%', 1],
  'FP.CPI.TOTL.ZG': ['消费价格通胀率', '% per year', '%', 1],
  'SL.UEM.TOTL.ZS': ['失业率', '% of labor force', '%', 1],
  'NE.CON.PRVT.ZS': ['住户及为住户服务的非营利机构最终消费支出占 GDP 比重', '% of GDP', '%', 1],
  'NY.GDP.MKTP.CD': ['名义 GDP', 'current USD', '亿美元', 1e8],
  'NY.GDP.PCAP.CD': ['人均 GDP', 'current USD/person', '美元/人', 1],
  'SP.DYN.CBRT.IN': ['粗出生率', 'births per 1,000 people', '‰', 1],
  // WDI transport volumes are not rates. Passengers are attributed to
  // the carrier's registration country; rail length counts routes.
  'EG.ELC.RNEW.ZS': ['可再生能源发电量占总发电量比重', '% of total electricity output', '%', 1],
  'IS.SHP.GOOD.TU': ['港口集装箱吞吐量（20 英尺标准箱）', 'TEU', 'TEU', 1],
  'IS.AIR.PSGR': ['航空载客量（按承运人注册地）', 'passengers', '人次', 1],
  'IS.AIR.GOOD.MT.K1': ['航空货运周转量', 'million ton-km', '百万吨公里', 1],
  'IS.RRS.TOTL.KM': ['铁路运营线路长度', 'route-km', '公里', 1],
  'SP.POP.65UP.TO.ZS': ['65 岁及以上人口占比', '% of total population', '%', 1],
  'SP.URB.TOTL.IN.ZS': ['城镇人口占比', '% of total population', '%', 1],
  'SP.POP.TOTL': ['总人口', 'persons', '万人', 1e4]
})
const regionNames = new Intl.DisplayNames(['zh-CN'], {type:'region', fallback:'none'})

export const worldBankIndicatorUnit=code=>Object.hasOwn(indicators,code)?indicators[code][2]:undefined

export function worldBankWindow(parameters, view) {
  const {country,indicator,start,end} = parameters
  if (Object.keys(parameters).some(k=>!['country','indicator','start','end'].includes(k)) ||
      typeof country!=='string' || !/^[A-Z]{3}(?:;[A-Z]{3}){0,11}$/.test(country) ||
      typeof indicator!=='string' || !Object.hasOwn(indicators,indicator))
    throw Error('历史指标需要明确的三字国家代码和宿主已核对单位的世界银行指标。')
  const ids = country.split(';')
  if (new Set(ids).size!==ids.length || ids.includes('ALL') || !Number.isInteger(start) || !Number.isInteger(end) ||
      start<1900 || end<start || end>=new Date().getUTCFullYear() || end-start>=100 || ids.length*(end-start+1)>600)
    throw Error('请选择不重复的经济体和连续已结束年份，最多100年、600项年度观测。当前年度或滚动跟踪请使用可更新来源。')
  if(view==='gap' && ids.length*(ids.length-1)/2*(end-start+1)>600)
    throw Error('两两差值超出图表容量，请用年度走势切换任意两项比较。')
  if (view==='gap' && (ids.length<2 || ids.length>5)) throw Error('逐年两两差距对比支持 2–5 个经济体。')
  if (view==='trend' && start===end) throw Error('单年请用明细或跨国对比，趋势需要两个年度以上。')
  return {country,indicator,start,end}
}

// Preserve complete rows across pages. The source adapter accepts at
// most 100 observations per request. Every page covers the same set of
// countries and exactly one contiguous slice of the fixed year range.
export function worldBankBatches(parameters){
  const {country,indicator,start,end}=worldBankWindow(parameters,'table')
  const step=Math.min(30,Math.floor(100/country.split(';').length))
  const batches=[]
  for(let from=start;from<=end;from+=step){
    const args={country,indicator,start:from,end:Math.min(end,from+step-1)}
    batches.push({source:'world-bank',parameters_json:JSON.stringify(args)})
  }
  return batches
}

export function worldBankHistory(title, view, parameters, response) {
  const {country,indicator,start,end}=worldBankWindow(parameters,view)
  const ids=country.split(';'), years=Array.from({length:end-start+1},(_,i)=>String(start+i))
  const [metric,sourceUnit,unit,scale]=indicators[indicator]
  const batches=worldBankBatches(parameters),pages=Array.isArray(response)?response:[response]
  const releasedAt=pages[0]?.releasedAt
  if(batches.length!==pages.length||pages.length>1&&!/^\d{4}-\d{2}-\d{2}$/u.test(releasedAt??''))
    throw Error('世界银行各时段的来源版本还未核对完整，无法合并。')
  const cells=new Map(), names=new Map(),sources=[]
  for(const [i,batch] of batches.entries()){
    const expected=JSON.parse(batch.parameters_json)
    const {coverage,records,sourceUrl}=pages[i]
    const link=new URL(sourceUrl)
    if(pages[i].sourceId!=='world-bank'||!Array.isArray(records)||!records.length||
        pages[i].units?.value!==sourceUnit||coverage?.countries?.join(';')!==country||
        coverage.start!==expected.start||coverage.end!==expected.end||pages[i].releasedAt!==releasedAt||
        link.origin!=='https://api.worldbank.org'||decodeURIComponent(link.pathname)!=='/v2/country/'+country+'/indicator/'+indicator||
        link.searchParams.getAll('source').some(id=>id!=='2')||
        link.searchParams.get('date')!==expected.start+':'+expected.end)
      throw Error('世界银行响应与所选指标、国家、年份或发布日期不匹配。')
    const suffix=batches.length>1?' · '+expected.start+'–'+expected.end:''
    sources.push({label:'世界银行 · '+metric+suffix,url:sourceUrl})
    for(const r of records){
      const id=r.countryCode, key=id+':'+r.time
      if(!ids.includes(id)||!years.includes(r.time)||Number(r.time)<expected.start||Number(r.time)>expected.end||
          r.indicatorCode!==indicator||cells.has(key)||!(r.value===null||Number.isFinite(r.value)))
        throw Error('世界银行指标含重复观测、无效值或范围外记录。')
      if(indicator==='EG.ELC.RNEW.ZS'&&r.value!==null&&(r.value<0||r.value>100))
        throw Error('可再生能源发电占比不在来源定义的百分比区间内。')
      if(sourceUnit==='% of total population'&&r.value!==null&&(r.value<0||r.value>100))
        throw Error('人口占比超出世界银行指标的百分比范围。')
      cells.set(key,r.value)
      const region=coverage.regions?.[id]
      const name=(/^[A-Z]{2}$/.test(region)&&regionNames.of(region))||r.country||id
      if(names.has(id)&&names.get(id)!==name)throw Error('世界银行不同批次的经济体标识不一致。')
      names.set(id,name)
    }
  }
  const labels=ids.map(id=>names.get(id) || id)
  const raw=years.map(year=>ids.map(id=>cells.get(id+':'+year) ?? null))
  const missing=raw.flat().filter(v=>v===null).length
  if (missing===years.length*ids.length) throw Error('世界银行尚未提供所选国家和时间范围的有效观测。')
  const partial=missing ? worldBankGapText(missing) : undefined
  const base={
    version:1, title, asOf:start+'–'+end+' · 历史快照'+(releasedAt?' · 来源更新 '+releasedAt:''),
    sources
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
  const measure=gap&&unit==='%'?'百分点':gap&&unit==='‰'?'千分点':unit
  const variant=gap || missing ? 'groupedBar' : 'line'
  const explanation=gap?'差距按图例中前者减后者计算。':missing?'有缺测的年份不连线。':''
  const data={...base,type:'chart',variant,labels:years,series,unit:measure,detailColumns,detailRows,
    note:[note,explanation,scale===1?'':'图表按'+unit+'展示，明细保留原始'+originalUnit+'数值。'].filter(Boolean).join(' ')}
  return {data,partial}
}
