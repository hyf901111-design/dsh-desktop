import {financialIndexCatalog} from './financial-index-catalog.js'

const known = new Map(financialIndexCatalog().flatMap(({symbol:s}) =>
  ['SH','SZ'].includes(s.market)?[[s.market.toLowerCase()+s.code,s.name]]:[]))

// Interpret dates separately from the provider query. Tencent must
// return the entire completed year and the preceding December even
// when only part of the year is shown. Do not infer a rolling window.
export function indexCalendar(text){
  const years=new Set()
  const subject=text.replace(/(?<!\d)((?:19|20)\d{2})(?!\d)\s*年?/gu,(_,s)=>{
    years.add(Number(s))
    return ' '
  }).replace(/\s+/gu,'')
  const [monthlyYear]=years
  if(years.size!==1||monthlyYear<1991||monthlyYear>=new Date().getUTCFullYear()||
     !/(?:每个?月|逐月|月度|各月|月末|按月|月涨跌|月收益|monthly|month.end)/iu.test(text)||
     /同比|月均|月初|最高点|最低点|月内(?!表现最[强好弱差]的?指数)|季度|[Qq][1-4]|\d{4}\s*[./-]\s*\d|年\s*(?:以前|以后|之前|之后|起至|以来)|滚动|近来|最近|过去|近[一二两三四五六七八九十\d]/u.test(text))return
  const month=s=>s==='两'?2:/^\d+$/u.test(s)?Number(s):
    ['','一','二','三','四','五','六','七','八','九','十','十一','十二'].indexOf(s)
  const windows=[]
  const rest=subject
    .replace(/(?<![第每隔近\d一二两三四五六七八九十])([一二两三四五六七八九十\d]{1,2})月?(?:至|到|[-~—–])([一二两三四五六七八九十\d]{1,2})月份?(?![末初底\d])/gu,(_,a,b)=>{
      windows.push([month(a),month(b)])
      return ' '
    })
    .replace(/[上下]半年/gu,s=>{windows.push(s==='上半年'?[1,6]:[7,12]);return ' '})
    .replace(/(?<![第每隔近\d一二两三四五六七八九十])([前后]?)([一二两三四五六七八九十\d]{1,2})个月/gu,(_,side,n)=>{
      const count=month(n)
      windows.push(side==='后'?[13-count,12]:[side||count===12?1:0,count])
      return ' '
    })
  // Single months, enumerations, exclusions and contradictory ranges
  // belong to general planning, never a silently expanded annual chart.
  if(windows.length>1||/[一二两三四五六七八九十\d]个?月|半年|年中|年初至|截至|截止|去掉|不含|不看|去除|跨年|部分月份|全年除|按季|其他月份/u.test(rest))return
  const [a,b]=windows[0]??[1,12]
  if(a<1||b>12||a>=b||a===1&&b===12&&/[前后](?:12|十二)个月/u.test(subject))return
  if(a===1&&b===12)return {monthlyYear,rest}
  if(/全年|一整年|全年度|每年|整年/u.test(rest))return
  return {monthlyYear,monthRange:[a,b],rest}
}

// Offer one integrated panel only when the whole request can be
// explained by the selected indices and a single fixed month window.
// Keep authored plots, separate tables, other symbols and analyses on
// the normal planning path, even if a partial binding would be usable.
export function indexStudy(raw,source){
  if(source?.profile!=='index-monthly-returns'||source.intervalMinutes||!source.requests?.length||
     source.requests.length>4||source.requests.some(r=>r.source!=='tencent-history'))return
  let inputs
  try{inputs=source.requests.map(r=>indexMonthWindow(JSON.parse(r.parameters_json)))}catch{return}
  const names=inputs.map(({symbol})=>known.get(symbol))
  let text=raw.normalize('NFKC')
  for(const name of names){
    if(!text.includes(name))return
    text=text.replaceAll(name,'标的')
  }
  const calendar=indexCalendar(text)
  if(!calendar||inputs.some(p=>calendar.monthlyYear!==p.monthlyYear)||
     String(source.monthRange??'')!==String(calendar.monthRange??''))return
  if(!/(?:涨跌|涨幅|月收益|月度收益|表现|热力图|色阶)/u.test(text))return
  const leftover=calendar.rest
    .replace(/腾讯财经|固定快照|历史快照|固定历史|不自动刷新|不用自动刷新|不要自动刷新|不自动更新/gu,'')
    .replace(/研究工作台|研究看板|工作台|看板|指数月度复盘|月度复盘|月度回顾|热力图|色阶图?|对照表格?/gu,'')
    .replace(/月内表现最[强好弱差]的?指数|(?:上个?月|当月|本月)末?|每个?月|按月|月份|某个月|逐月|月度|各月|月末|全年|整年|月?涨跌幅?|涨幅|月收益率?|表现|收盘点[数位]|收盘价|收盘|点位|点数/gu,'')
    .replace(/标的|指数|原始|原数|明细|分列|列出|一起|固定|快照|核对|查看|选中|点选|点开|点击|切换|对比|比较|比一比|对照|最好|帮我|创建|生成|做成|请|一个|一张|个|只看|能|有|想|做|用|看|查|点|放|上|在|的|和|与|及|[\s,;，。！.、!?]/gu,'')
  if(leftover)return
  const {monthlyYear,monthRange}=calendar
  const period=monthlyYear+' 年'+(monthRange?' '+monthRange.join('–')+' 月':'')
  return {period,names}
}

export function checkedMonthRange(range){
  if(range===undefined)return
  if(!Array.isArray(range)||range.length!==2||!Number.isInteger(range[0])||!Number.isInteger(range[1])||
     range[0]<1||range[1]>12||range[0]>=range[1])throw Error('指数月度区间需要同一公历年内先后两个有效月份。')
  return [...range]
}

export function indexMonthWindow(parameters) {
  const {symbol,monthlyYear}=parameters
  if (!known.has(symbol) || !Number.isInteger(monthlyYear) || monthlyYear<1991 ||
      monthlyYear>=new Date().getUTCFullYear() || Object.keys(parameters).some(k=>k!=='symbol'&&k!=='monthlyYear'))
    throw Error('请提供已核对的沪深指数代码和已结束的完整公历年份。滚动或日线需求不要使用年度月线。')
  return {symbol,monthlyYear}
}

// The source is selected for the entire comparison. Each fallback
// query uses the same symbol and year. A failed or mismatched series
// cannot be patched with points from the other provider.
export async function readIndexHistory(title,view,config,client,signal){
  const unavailable=err=>['NETWORK_ERROR','TIMEOUT','SOURCE_UNAVAILABLE','INVALID_RESPONSE','RATE_LIMITED'].includes(err?.code)
  async function read(source){
    const requests=config.requests.map(r=>({...r,source}))
    const results=[]
    for(const r of requests){
      signal?.throwIfAborted()
      results.push(await client.query({operation:'query',...r},signal))
    }
    signal?.throwIfAborted()
    return indexMonthHistory(title,view,requests,results,config.monthRange)
  }
  try{
    return await read('tencent-history')
  }catch(error){
    signal?.throwIfAborted()
    if(!config.alternateIndex||!unavailable(error))throw error
    try{
      return await read(config.alternateIndex)
    }catch(alternateError){
      signal?.throwIfAborted()
      // Preserve authorization or validation failures as issued.
      if(!unavailable(alternateError))throw alternateError
      throw Error('腾讯财经月线和新浪财经日线均未取得完整的指数月末对照，未生成混合来源数据。',{cause:alternateError})
    }
  }
}

function matchesEndpoint(value,source,{symbol,monthlyYear:year}){
  const url=new URL(value)
  if(url.username||url.password||url.hash)return false
  if(source==='sina-index-months')return url.origin==='https://quotes.sina.cn'&&
    url.pathname==='/cn/api/jsonp_v2.php/var%20_=/CN_MarketDataService.getKLineData'&&
    url.searchParams.get('symbol')===symbol&&url.searchParams.get('scale')==='240'&&
    url.searchParams.get('ma')==='no'&&['600','840','1023'].includes(url.searchParams.get('datalen'))&&url.searchParams.size===4
  return source==='tencent-history'&&url.origin==='https://web.ifzq.gtimg.cn'&&
    url.pathname==='/appstock/app/fqkline/get'&&url.searchParams.size===1&&
    url.searchParams.get('param')===symbol+',month,'+(year-1)+'-12-01,'+year+'-12-31,24,'
}

// Compare closes at identical trading cutoffs. January uses the previous
// December close, never a January open or a silently shortened 11-month set.
export function indexMonthHistory(title, view, requests, responses, range) {
  const inputs=requests.map(r=>indexMonthWindow(JSON.parse(r.parameters_json)))
  const year=inputs[0].monthlyYear
  const source=requests[0].source
  const daily=source==='sina-index-months'
  const provider=daily?'新浪财经':'腾讯财经'
  const names=inputs.map(p=>known.get(p.symbol))
  const dates=responses[0].records.map(r=>r.time)
  if(dates.length!==13 || responses.length!==inputs.length || inputs.some(p=>p.monthlyYear!==year) ||
     responses.some(({records,sourceId,granularity,units,sourceUrl},i)=>
      requests[i].source!==source||sourceId!==source||granularity!=='month'||units?.close!=='points'||
      !matchesEndpoint(sourceUrl,source,inputs[i])||records.length!==13 ||
      records.some((r,j)=>r.symbol!==inputs[i].symbol || r.time!==dates[j] ||
        r.time.slice(0,7)!==(j?year+'-'+String(j).padStart(2,'0'):(year-1)+'-12') || !Number.isFinite(r.close) || r.close<=0)))
    throw Error('原始月末点位或对齐日期不完整，无法核实各月变化。')
  const [first,last]=checkedMonthRange(range)??[1,12]
  const change=(i,j)=>{
    const rows=responses[i].records
    const value=100*(rows[j+1].close-rows[j].close)/rows[j].close
    // A small real movement must not collapse to signed zero in JSON.
    return Math.abs(value)<0.005?Number(value.toPrecision(3)):Number(value.toFixed(2))
  }
  const base={version:1,title,asOf:year+' 年'+(range?' '+first+'–'+last+' 月':'')+' · 历史快照 · 截至 '+dates[last],
    note:(daily?'腾讯财经月线不可用。全部指数采用新浪财经日线，每月取最后交易日的收盘点位。':'')+'月涨跌幅 = 月末收盘点位 ÷ 上月末收盘点位 − 1。'+first+' 月基准为 '+dates[first-1]+'，'+names.map((name,i)=>name+' '+responses[i].records[first-1].close+' 点').join('，')+'。',
    sources:responses.map((r,i)=>({label:provider+' · '+names[i],url:r.sourceUrl}))}
  const columns=['月末交易日',...names.flatMap(name=>[name+'（点）',name+' 涨跌（%）']),
    '上月末交易日',...names.map(name=>name+' 上月末（点）')]
  const labels=dates.slice(first,last+1)
  const rows=labels.map((date,j)=>[date,
    ...responses.flatMap(({records},i)=>[records[first+j].close,change(i,first+j-1)]),
    dates[first+j-1],...responses.map(({records})=>records[first+j-1].close)])
  if (view==='table') return {...base,type:'table',columns,rows}
  return {...base,type:'chart',variant:'groupedBar',unit:'%',labels,
    series:names.map((name,i)=>({name,values:rows.map(row=>row[2+2*i])})),
    detailColumns:columns,detailRows:rows}
}
