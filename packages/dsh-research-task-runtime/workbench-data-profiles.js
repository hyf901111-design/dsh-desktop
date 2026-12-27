// These recipes describe the bundled adapter's schema, never model-authored
// paths, executable code, arbitrary URLs or connector credentials.
export const PUBLIC_DATA_PROFILES = Object.freeze({
  'github-release-activity': { type:'market', variant:'table', sources:['github-repo','github-releases'], measurement:true },
  'github-releases': { type:'market', variant:'table', sources:['github-releases'], measurement:true },
  'treasury-curve': { type:'market', variant:'table', sources:['treasury-curve'], measurement:true },
  'github-repositories': { type:'market', variant:'table', sources:['github-repo'], measurement:true },
  'npm-downloads': { type:'market', variant:'table', sources:['npm-downloads'], measurement:true },
  'npm-daily': { type:'market', variant:'table', sources:['npm-downloads'], measurement:true },
  'repository-packages': { type:'market', variant:'table', sources:['github-repo','npm-downloads'], measurement:true },
  'equity-prices': { type:'market', variant:'table', sources:['tencent-quotes'], measurement:true },
  'usgs-earthquakes': { type:'market', variant:'table', sources:['usgs-earthquakes'], measurement:true },
  'met-hourly': { type:'market', variant:'table', sources:['met-weather'], measurement:true },
  'journal-latest': { type:'reports', sources:['crossref','sciencedirect-online'], journal:true },
  'journal-year': { type:'reports', sources:['crossref'], journal:true, archive:'journal' },
  'quotes-table': { type: 'market', variant: 'table', sources: ['tencent-quotes'] },
  'quotes-metrics': { type: 'market', variant: 'metrics', sources: ['tencent-quotes'] },
  'crypto-metrics': { type: 'market', variant: 'metrics', sources: ['kraken-ticker'] },
  'crypto-quotes': { type:'market', variant:'table', sources:['kraken-ticker'], tickerView:'quotes' },
  'crypto-activity': { type:'chart', variant:'horizontal', sources:['kraken-ticker'], tickerView:'activity' },
  'price-volume': { type: 'market', variant: 'price-volume', sources: ['kraken-candles', 'tencent-history'] },
  candlestick: { type: 'market', variant: 'candlestick', sources: ['tencent-history'] },
  'ecb-usd-cny': { type: 'chart', variant: 'line', sources: ['ecb-fx'] },
  'ecb-cny-comparison': { type:'chart', variant:'line', sources:['ecb-fx'], ecbView:'comparison' },
  'ecb-cny-summary': { type:'kpi', sources:['ecb-fx'], ecbView:'summary' },
  'ecb-cny-conversion': { type:'kpi', sources:['ecb-fx'], ecbView:'conversion' },
  'world-bank-trend': { type:'chart', variant:'line', sources:['world-bank'], archive:'trend' },
  'world-bank-gap': { type:'chart', variant:'groupedBar', sources:['world-bank'], archive:'gap' },
  'world-bank-table': { type:'table', sources:['world-bank'], archive:'table' },
  'index-monthly-returns': { type:'chart', variant:'groupedBar', sources:['tencent-history'], archive:'returns', indexHistory:true },
  'index-monthly-table': { type:'table', sources:['tencent-history'], archive:'table', indexHistory:true },
  news: { type: 'news', sources: ['sina-news'] }
})

export function fixedPublicHistory(panel) {
  const id=panel?.publicData?.profile ?? panel?.profile
  return typeof id==='string' && Object.hasOwn(PUBLIC_DATA_PROFILES,id) && !!PUBLIC_DATA_PROFILES[id].archive
}
