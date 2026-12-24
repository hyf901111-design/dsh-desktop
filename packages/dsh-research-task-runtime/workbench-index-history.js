import {financialIndexCatalog} from './financial-index-catalog.js'

const known = new Map(financialIndexCatalog().flatMap(({symbol:s}) =>
  ['SH','SZ'].includes(s.market)?[[s.market.toLowerCase()+s.code,s.name]]:[]))

export function indexMonthWindow(parameters) {
  const {symbol,monthlyYear}=parameters
  if (!known.has(symbol) || !Number.isInteger(monthlyYear) || monthlyYear<1991 ||
      monthlyYear>=new Date().getUTCFullYear() || Object.keys(parameters).some(k=>k!=='symbol'&&k!=='monthlyYear'))
    throw Error('请提供已核对的沪深指数代码和已结束的完整公历年份。滚动或日线需求不要使用年度月线。')
  return {symbol,monthlyYear}
}

// Compare closes at identical trading cutoffs. January uses the previous
// December close, never a January open or a silently shortened 11-month set.
export function indexMonthHistory(title, view, requests, responses) {
  const inputs=requests.map(r=>indexMonthWindow(JSON.parse(r.parameters_json)))
  const year=inputs[0].monthlyYear
  const names=inputs.map(p=>known.get(p.symbol))
  const dates=responses[0].records.map(r=>r.time)
  if(dates.length!==13 || responses.length!==inputs.length || inputs.some(p=>p.monthlyYear!==year) ||
     responses.some(({records,sourceId,granularity,units,sourceUrl},i)=>
      sourceId!=='tencent-history'||granularity!=='month'||units?.close!=='points'||
      new URL(sourceUrl).origin!=='https://web.ifzq.gtimg.cn'|| records.length!==13 ||
      records.some((r,j)=>r.symbol!==inputs[i].symbol || r.time!==dates[j] ||
        r.time.slice(0,7)!==(j?year+'-'+String(j).padStart(2,'0'):(year-1)+'-12') || !Number.isFinite(r.close) || r.close<=0)))
    throw Error('原始月末点位或对齐日期不完整，无法核实各月变化。')
  const change=(i,j)=>{
    const rows=responses[i].records
    return 100*(rows[j+1].close/rows[j].close-1)
  }
  const base={version:1,title,asOf:year+' 年 · 历史快照 · 截至 '+dates.at(-1),
    note:'月涨跌幅 = 月末收盘点位 ÷ 上月末收盘点位 − 1。1 月基准为 '+dates[0]+'，'+names.map((name,i)=>name+' '+responses[i].records[0].close+' 点').join('，')+'。',
    sources:responses.map((r,i)=>({label:'腾讯财经 · '+names[i],url:r.sourceUrl}))}
  const columns=['月末交易日',...names.flatMap(name=>[name+'（点）',name+' 涨跌（%）'])]
  const rows=dates.slice(1).map((date,j)=>[date,...responses.flatMap(({records},i)=>[records[j+1].close,Number(change(i,j).toFixed(2))])])
  if (view==='table') return {...base,type:'table',columns,rows}
  return {...base,type:'chart',variant:'groupedBar',unit:'%',labels:dates.slice(1),
    series:names.map((name,i)=>({name,values:rows.map(row=>row[2+2*i])})),
    detailColumns:columns,detailRows:rows}
}
