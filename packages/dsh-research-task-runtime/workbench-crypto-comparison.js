// One exchange, one quote currency and one retrieval for both views. Keep the
// query identities in the mapping so an incomplete refresh cannot re-rank a
// different set of assets.
const currencies = new Map([
  ['XBTUSD','BTC'], ['ETHUSD','ETH'], ['SOLUSD','SOL'], ['XRPUSD','XRP'],
  ['XDGUSD','DOGE'], ['ADAUSD','ADA'], ['LTCUSD','LTC'], ['DOTUSD','DOT']
])
export function tickerPairs(pairs) {
  if (!Array.isArray(pairs) || pairs.length<2 || pairs.length>8) throw Error('请指定 2–8 个美元交易对。')
  const ids = pairs.map(id=>id==='BTCUSD'?'XBTUSD':id==='DOGEUSD'?'XDGUSD':id)
  if (ids.some(id=>!currencies.has(id)) || new Set(ids).size!==ids.length)
    throw Error('请核对交易对，美元现货对照只支持 BTC、ETH、SOL、XRP、DOGE、ADA、LTC、DOT，不能重复或替换其他标的。')
  return ids
}

export function krakenComparison(mapping, response) {
  const {view,pairs}=mapping.observedWorkbench
  const ids=tickerPairs(pairs)
  const {records,units,sourceUrl,receivedAt}=response
  if (response.sourceId!=='kraken-ticker' || !Array.isArray(records) || records.length!==ids.length ||
      !Number.isFinite(Date.parse(receivedAt)) || units?.price!=='USD' || units.volume24h!=='base asset' ||
      units.vwap24h!=='USD' || units.turnover24h!=='USD' || new URL(sourceUrl).origin!=='https://api.kraken.com')
    throw Error('Kraken 报价缺失或计价单位不完整，无法比较。')
  const quotes=ids.map(pair=>{
    const r=records.find(record=>record.pair===pair)
    if (!r || r.asset!==currencies.get(pair) || !Number.isFinite(r.price) || r.price<=0) throw Error('未取得所选交易对的有效报价。')
    return r
  })
  const asOf='获取 '+new Date(receivedAt).toISOString().slice(0,19).replace('T',' ')+' UTC'
  const base={version:1,title:mapping.title,asOf,sources:[{label:'Kraken 现货报价',url:sourceUrl}]}
  const note='单一交易所，未提供逐笔报价时间。近 24 小时成交额按同窗成交量 × 成交量加权均价估算。'
  if (view==='quotes' && mapping.type==='market' && mapping.variant==='table') {
    const cell=(n,digits)=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:digits}):'来源缺失'
    return {...base,type:'market',variant:'table',columns:['资产','最新价（美元）','日内涨跌','近24h 成交额估算（万美元）','近24h 笔数','近24h 成交量（枚）'],
      rows:quotes.map(r=>[r.asset,cell(r.price,r.price<1?8:4),
        Number.isFinite(r.changePercentToday)?(r.changePercentToday>0?'+':'')+r.changePercentToday.toFixed(2)+'%':'来源缺失',
        Number.isFinite(r.turnover24h)?cell(r.turnover24h/10000,2):'来源缺失',cell(r.trades24h,0),cell(r.volume24h,4)]),
      note:note+'日内涨跌自 UTC 00:00 起。成交量单位为各行基础资产。'}
  }
  if (view!=='activity' || mapping.type!=='chart' || mapping.variant!=='horizontal' ||
      !quotes.every(r=>Number.isFinite(r.turnover24h)&&r.turnover24h>=0&&Number.isFinite(r.volume24h)&&
        Number.isFinite(r.vwap24h)&&r.vwap24h>0&&r.volume24h*r.vwap24h===r.turnover24h))
    throw Error('未取得所有交易对同一口径的加权均价和成交量，无法给出完整排名。')
  const ordered=quotes.toSorted((a,b)=>b.turnover24h-a.turnover24h)
  return {...base,type:'chart',variant:'horizontal',labels:ordered.map(r=>r.asset),unit:'万美元',
    series:[{name:'近 24h 成交额估算',values:ordered.map(r=>r.turnover24h/10000)}],
    detailColumns:['资产','成交额估算（美元）','成交量（枚）','加权均价（美元）','成交笔数','最低价（美元）','最高价（美元）'],
    detailRows:ordered.map(r=>[r.asset,r.turnover24h,r.volume24h,r.vwap24h,r.trades24h,r.low24h,r.high24h]),note}
}
