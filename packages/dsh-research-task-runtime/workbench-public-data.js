import { resolveBoundComponent } from './component-source-binding.js'
import {composeOutput} from './workbench-composition.js'
import {financialWidgetDefaults,financialWidgetSpec} from './financial-widget-contract.js'
import {financialCryptoIntervals,findFinancialCryptoSymbol} from './financial-crypto-catalog.js'
import {generalNewsScope,NEWS_CAPACITY_MARKER,NEWS_DISPLAY_INSTRUCTION} from './news-source-scope.js'
import {normalizeCryptoTickerResult} from './crypto-source-results.js'
import {NEWS_QUERY_MARKER} from './news-query-coverage.js'
import { ECB_CNY_WINDOWS, materializeEcbCrossRate } from './observed-ecb-cross-rate.js'
import { validatedEcbAmounts, ecbInputs } from './workbench-ecb-currencies.js'
import { acceptArtifactOutput } from './artifact-output.js'
import { worldBankHistory, worldBankBatches, worldBankWindow } from './workbench-world-bank.js'
import { krakenComparison, tickerPairs } from './workbench-crypto-comparison.js'
import { checkedMonthRange, readIndexHistory, indexMonthWindow } from './workbench-index-history.js'
import { journalArticles, journalWindow } from './workbench-journals.js'
import {marketHoursRequested} from './workbench-refresh-scope.js'
import {readDailyCheck} from './workbench-daily-check.js'
import { measurementPanel, measurementProjection, mainlandTradeSymbol } from './workbench-measurements.js'

import { PUBLIC_DATA_PROFILES } from './workbench-data-profiles.js'
export { PUBLIC_DATA_PROFILES } from './workbench-data-profiles.js'
const object = v => v && typeof v === 'object' && !Array.isArray(v)
// The metrics renderer has twelve cells. Larger crypto watchlists retain the
// same bounded queries and every field in the existing scrollable table.
export function publicDataPanelVariant(value) {
  return value?.profile==='crypto-metrics'&&value.requests?.length>2?'table':PUBLIC_DATA_PROFILES[value?.profile]?.variant
}
export function validatePublicDataPanel(value, type, { strictParameters = false } = {}) {
  if (object(value) && !Object.hasOwn(value, 'profile')) {
    const sources = [...new Set((Array.isArray(value.requests) ? value.requests : []).map(r => r?.source))]
    const hint = sources.length === 1 ? ({'kraken-ticker':'crypto-metrics','kraken-candles':'price-volume','sina-news':'news'})[sources[0]] : undefined
    throw Error(`缺少 publicData.profile；必须将${hint ? ` "profile":"${hint}" ` : '实际模板 profile '}写入 publicData 对象，写在 prompt 中不生效。保留原标的、请求及面板范围，只补齐此字段后重试，无需改交易对或查询来源目录。`)
  }
  const profile = object(value) && typeof value.profile==='string' && Object.hasOwn(PUBLIC_DATA_PROFILES,value.profile) && PUBLIC_DATA_PROFILES[value.profile]
  if (profile?.measurement && profile.type===type) return measurementPanel(value)
  if (!profile) throw Error('免费源组件类型或参数无效。请使用工具中列出的 publicData.profile，无法覆盖所需口径时请保留原需求改用普通面板取数。')
  if (profile.type !== type) {
    const hint=profile.ecbView==='comparison'?'图内已带逐日原始汇率，同一数据无需另外创建表格。':''
    throw Error(`publicData.profile="${value.profile}" 对应面板 type="${profile.type}"。${hint}请保留原币种或对象、时段及更新周期，重新提交完整规划。`)
  }
  const invalid = Object.keys(value).filter(k => !['profile', 'requests', 'intervalMinutes', 'layoutProfile'].includes(k) && !(profile.indexHistory && (k==='monthRange'||k==='alternateIndex')) && !(profile.ecbView && (k==='window'||k==='amounts'||k==='observations')))
  if (invalid.length) {
    const fields=invalid.filter(k=>/^[a-z][a-zA-Z0-9_]{0,35}$/u.test(k)).slice(0,4)
    throw Error(`publicData.profile="${value.profile}" 不支持${fields.length?' publicData.'+fields.join('、publicData.'):'额外字段'}。请按该来源的参数重填，保持用户指定的数据范围和更新周期。`)
  }
  if (value.layoutProfile !== undefined && (value.layoutProfile !== 'openterminal' || !['quotes-table', 'price-volume', 'news'].includes(value.profile))) throw Error(`publicData.layoutProfile 不支持 ${value.profile}；仅 quotes-table、price-volume、news 可设 openterminal。保留 profile、原请求和 panel.layout，只移除此不兼容的 layoutProfile，不改数据范围。`)
  const ecb = value.profile === 'ecb-usd-cny' || !!profile.ecbView
  // Calendar spans and counts of published fixings are different
  // instructions. Preserve this distinction in stored refresh recipes.
  const observations=value.observations
  if(observations!==undefined){
    const min=profile.ecbView==='summary'?3:2
    if(value.window!==undefined||!Number.isInteger(observations)||observations<min||observations>100)
      throw Error('汇率按公布日计数时仅填 observations，不能同时指定日历窗口。公布日须为 '+min+' 至 100 的整数。')
  }
  const window = profile.ecbView && observations===undefined ? (value.window===undefined?'1m':value.window) : undefined
  const amounts=value.amounts===undefined?undefined:validatedEcbAmounts(value.amounts)
  if(profile.ecbView==='conversion'&&!amounts)throw Error('请保留原文中的换算币种和金额。')
  const currencies=amounts?ecbInputs(amounts):['USD','CNY']
  if (profile.ecbView && observations===undefined && (typeof window!=='string' || !Object.hasOwn(ECB_CNY_WINDOWS,window))) throw Error('汇率日历窗口只支持 7d、14d、30d、1m、60d、2m、mtd')
  const intervalMinutes = value.intervalMinutes ?? (profile.archive ? 0 : ecb || profile.journal ? 1440 : 1)
  if (profile.journal && intervalMinutes > 0 && intervalMinutes < 60) throw Error('期刊元数据缓存一小时，请使用每日更新或至少间隔 60 分钟。')
  if (profile.archive && intervalMinutes!==0) throw Error('固定历史区间不自动刷新。滚动跟踪请另选可更新的来源，不要覆盖复盘快照。')
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 0 || intervalMinutes > 10080) throw Error('免费源组件刷新频率无效')
  // Eight is the existing data-bound request budget, not a larger metrics grid.
  const limit=profile.ecbView ? observations??ECB_CNY_WINDOWS[window] : 30
  const inputs = ecb && value.requests === undefined ? currencies.map(currency => ({
    source: 'ecb-fx', parameters_json: JSON.stringify({ currency, limit })
  })) : value.requests
  const maxRequests = value.profile === 'crypto-metrics' ? 8 : profile.indexHistory ? 4 : ecb ? currencies.length : 1
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > maxRequests) throw Error('免费源组件请求数量无效')
  const requests = inputs.map(request => {
    if (!object(request) || Object.keys(request).some(k => !['source', 'parameters_json'].includes(k)) || !profile.sources.includes(request.source) || typeof request.parameters_json !== 'string' || request.parameters_json.length > 5000) throw Error('免费源组件只接受当前模板支持的内置来源和参数')
    let parameters
    try { parameters = JSON.parse(request.parameters_json) } catch { throw Error('parameters_json必须为JSON对象字符串') }
    if (!object(parameters)) throw Error('parameters_json必须为JSON对象字符串')
    if (profile.journal && request.source==='sciencedirect-online' && parameters.dateField!==undefined)
      throw Error('出版方订阅仅填 issn 和 limit，已限定为明确的上线日。')
    if (profile.journal) return {source:request.source,parameters_json:JSON.stringify(journalWindow(parameters,!!profile.archive))}
    if (profile.tickerView) {
      if (Object.keys(parameters).some(k=>k!=='pairs')) throw Error('多币行情请用一项 kraken-ticker 请求，参数只填 pairs 数组。')
      return {source:request.source,parameters_json:JSON.stringify({pairs:tickerPairs(parameters.pairs)})}
    }
    if (profile.archive) {
      const checked = profile.indexHistory ? indexMonthWindow(parameters) : worldBankWindow(parameters, profile.archive)
      return {source:request.source, parameters_json:JSON.stringify(checked)}
    }
    if (ecb) {
      const { currency, limit } = parameters
      if (Object.keys(parameters).some(key => !['currency', 'limit'].includes(key)) || !currencies.includes(currency) ||
          !Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('ECB 换算请求需要所选币种及 1–100 个公布日')
      return { source: request.source, parameters_json: JSON.stringify({ currency, limit }) }
    }
    // New plans check adapter capabilities before acceptance. Persisted tasks
    // retain their shape contract so old failed recipes remain recoverable.
    if(request.source==='kraken-ticker'||request.source==='kraken-candles'){
      const supported=Object.keys(parameters).every(key=>['pair','interval','limit'].includes(key))&&
        typeof parameters.pair==='string'&&/^[A-Z0-9]{5,14}$/u.test(parameters.pair)&&
        (!Object.hasOwn(parameters,'interval')||[1,5,15,30,60,240,1440,10080,21600].includes(parameters.interval))&&
        (!Object.hasOwn(parameters,'limit')||Number.isInteger(parameters.limit)&&parameters.limit>=1&&parameters.limit<=100)
      if(strictParameters&&!supported)throw Error('Kraken面板存在不支持的参数；仅接受合规pair及K线粒度interval、记录数limit，不接受任意URL、密钥或请求头')
      // Planners may copy a history recipe into a ticker panel. These bounded
      // candle hints have no meaning for a quote snapshot; refresh is governed
      // exclusively by intervalMinutes. Never strip unknown or invalid keys.
      if(supported&&request.source==='kraken-ticker')return {source:request.source,parameters_json:JSON.stringify({pair:parameters.pair})}
    }
    if(strictParameters&&request.source==='tencent-quotes'){
      if(Object.keys(parameters).some(key=>key!=='symbols'))throw Error('腾讯报价只支持symbols，不接受任意URL、密钥或请求头')
      if(!Array.isArray(parameters.symbols)||!parameters.symbols.length||parameters.symbols.length>12||parameters.symbols.some(symbol=>typeof symbol!=='string'||!/^(?:sh\d{6}|sz\d{6}|hk\d{5}|us[A-Z][A-Z0-9.]{0,9})$/u.test(symbol)))throw Error('腾讯报价symbols必须为1–12个合规交易代码')
    }
    if(strictParameters&&request.source==='tencent-history'){
      if(Object.keys(parameters).some(key=>!['symbol','limit'].includes(key)))throw Error('腾讯历史行情只支持symbol与limit，不接受任意URL、密钥或请求头')
      if(typeof parameters.symbol!=='string'||!/^(?:sh\d{6}|sz\d{6}|hk\d{5})$/u.test(parameters.symbol))throw Error('腾讯历史行情symbol必须为已确认的合规交易代码')
      if(parameters.limit!==undefined&&(!Number.isInteger(parameters.limit)||parameters.limit<1||parameters.limit>100))throw Error('腾讯历史行情limit必须为1–100的整数')
    }
    if(strictParameters&&value.profile==='news'){
      if(Object.keys(parameters).some(key=>key!=='limit'))throw Error('新浪新闻直通只支持limit，不支持证券筛选、任意URL、密钥或请求头；证券新闻请使用普通面板取数。')
      if(parameters.limit!==undefined&&(!Number.isInteger(parameters.limit)||parameters.limit<1||parameters.limit>100))throw Error('新浪新闻limit必须为1–100的整数')
    }
    return { source: request.source, parameters_json: request.parameters_json }
  })
  if (new Set(requests.map(r => JSON.stringify(r))).size !== requests.length) throw Error('免费源组件请求重复')
  if (profile.indexHistory && new Set(requests.map(r=>JSON.parse(r.parameters_json).monthlyYear)).size!==1)
    throw Error('同一张月度对比卡需要相同的历史年份。')
  if (ecb) {
    const windows = requests.map(request => JSON.parse(request.parameters_json))
    if (profile.ecbView && windows.some(item=>item.limit!==limit)) throw Error('汇率窗口与公布日数量冲突。请省略 requests，由宿主按同一口径读取各币种的公布日数据。')
    if (windows.length!==currencies.length||currencies.some(code=>!windows.some(w=>w.currency===code))||
        windows.some(w=>w.limit!==windows[0].limit)) {
      throw Error('ECB 换算需要所有目标币种和 CNY 在相同窗口的公布值')
    }
  }
  const monthRange=checkedMonthRange(value.monthRange)
  const alternateIndex=value.alternateIndex
  if(alternateIndex!==undefined&&(alternateIndex!=='sina-index-months'||
     JSON.parse(requests[0].parameters_json).monthlyYear<new Date().getUTCFullYear()-3))
    throw Error('仅最近三个已完成公历年的指数月末点位可使用新浪财经日线复核。')
  return { profile: value.profile, requests, intervalMinutes, ...(alternateIndex?{alternateIndex}:{}), ...(monthRange?{monthRange}:{}), ...(amounts?{amounts}:{}), ...(window ? {window} : {}), ...(observations!==undefined?{observations}:{}), ...(value.layoutProfile ? { layoutProfile: value.layoutProfile } : {}) }
}

// A valid quote request does not imply that the fixed renderer covers every
// business field. Keep the observed unsupported requirements in a source task.
const quoteExtraField=String.raw`(?:成交量|成交额|市盈率(?:\s*[(（]TTM[)）])?|市净率|(?:总)?市值|(?:昨收|前收盘)(?:价)?|涨跌额|\b(?:PE(?:[-_ ]?TTM)?|PB|volume|amount|market[ _-]?cap|previousClose|previous[ _-]close|change)\b)`
const metricsExtraField=String.raw`(?:开盘(?:价)?|最高(?:价)?|最低(?:价)?|\b(?:open|high|low)(?:Price)?\b)`
function requiredQuoteFields(requirement,profile){
  const field=profile==='quotes-metrics'?`(?:${quoteExtraField}|${metricsExtraField})`:quoteExtraField
  // Erase only complete exclusion lists ending at punctuation or the end.
  // Unknown trailing text may affirm the last field; retain the whole match.
  const exclusion=String.raw`(?:(?:不要|不需要|无需|不必|不用)(?:展示|显示|提供|包含|包括)?|不(?:展示|显示|包含|包括)|排除|\b(?:do\s+not|don't)\s+(?:need(?:\s+to)?\s+)?(?:show|display|include|provide)?|\bno\b(?:\s+need\s+(?:for|to(?:\s+(?:show|display|include))?))?|\b(?:without|exclude|omit)\b)`
  const separator=String.raw`(?:[、，,/](?:\s*\b(?:and|or)\b)?|和|与|以及|及|或者|或|\b(?:and|or)\b)`
  return requirement.replace(new RegExp(`${exclusion}\\s*${field}(?:\\s*${separator}\\s*${field})*`,'giu'),(match,offset)=>
    /^\s*(?:[，,。.;；!！?？：:\n]|$)/u.test(requirement.slice(offset+match.length))?'':match)
}
// The planning model can request the existing quotes-table profile before
// it knows which mainland fields the source actually supplies. Keep the
// original batch and interval. Only a supported, uncustomised table may
// use the measured view, which revalidates every field on each refresh.
export function turnoverTable(value,type,description,original,custom){
  if(custom||value?.profile!=='quotes-table'||value.layoutProfile||type!=='market'||
     typeof original!=='string'||!/成交额/u.test(original))return
  const fields=requiredQuoteFields(description,value.profile)
  const scope=requiredQuoteFields(original,value.profile)
  if(!/成交额/u.test(fields)||!/成交额/u.test(scope)||/(?:不要|无需|不看|不用|不需要|排除|不含|不展示|不显示)[^，,;；。\n]{0,24}成交额|(?:平均|均值|昨日|上日|日均|历史|分时|每笔|单笔|逐笔|大单|净买入|增量|累计.{1,4}日)成交额|成交额(?:变化|增长|增幅|同比|环比|排名|排序|占比|走势|趋势|均值)/u.test(original+'\n'+fields)||
     /交易额|成交时间|量比|换手|资金流|市销率|股息率|振幅|涨停|跌停|估值|均价|分笔|昨收差|日K|分时线|人民币以外/iu.test(scope+'\n'+fields)||
     new RegExp(quoteExtraField,'iu').test((scope+'\n'+fields).replace(/成交额|成交量|昨收(?:价)?|涨跌额/gu,'')))return
  const source=validatePublicDataPanel(value,type,{strictParameters:true})
  if(source.requests.length!==1||source.requests[0].source!=='tencent-quotes')return
  const {symbols}=JSON.parse(source.requests[0].parameters_json)
  if(!Array.isArray(symbols)||symbols.length<2||!symbols.every(mainlandTradeSymbol))return
  return measurementPanel({
    ...source,profile:'equity-prices',quoteTurnover:true,
    ...(/成交量|涨跌额/u.test(fields+'\n'+scope)&&{quoteActivity:true}),
    ...(source.intervalMinutes===1&&marketHoursRequested(original)&&{marketHours:true})
  })
}

export function publicDataQuoteTaskRequirement(value,type,requirement='',{explicitTableLayout=false}={}){
  if(!['quotes-table','quotes-metrics'].includes(value?.profile))return null
  const supported=validatePublicDataPanel(value,type,{strictParameters:true})
  const required=requiredQuoteFields(requirement,value.profile)
  const missing=new RegExp(quoteExtraField,'iu').test(required)||value.profile==='quotes-metrics'&&new RegExp(metricsExtraField,'iu').test(required)
  if(!missing&&!explicitTableLayout)return null
  const layout=supported.layoutProfile?'最终使用market的variant: table，顶层保留已校验的 "layoutProfile":"openterminal"（artifact.layoutProfile）。':'最终使用table的columns/rows，原规划的market/metrics仅是路由提示，不能替代本卡字段。'
  return {type:supported.layoutProfile?'market':'table',promptPrefix:supported.layoutProfile?'market.table；variant: table；\n':'',requirement:`宿主来源能力校正：${value.profile}直通仅展示固定报价字段，不能完整表达本卡要求；改由独立表格取数任务完成。${layout}保留原面板全部标的、字段、单位、时间及交互要求，复用已校验来源参数：${JSON.stringify(supported)}。继续遵从显式来源限制，不猜接口或改请求参数；来源未提供的字段逐项标注「来源未提供」，不能删列或用股价/涨跌幅替代估值、成交量等指标，不补模拟值或声称已开启刷新。`}
}

export function publicDataNewsTaskType(value,type){
  if(type!=='news'||value?.profile!=='news'||!Array.isArray(value.requests))return type
  const count=value.requests.reduce((total,request)=>{try{const limit=JSON.parse(request.parameters_json).limit??20;return Number.isInteger(limit)&&limit>0?total+limit:NaN}catch{return NaN}},0)
  return count>100?'html':count>40?value.layoutProfile==='openterminal'?'market':'table':type
}
const newsCapacityRequirement=(value,requirement)=>{
  requirement+='\n'+NEWS_DISPLAY_INSTRUCTION
  const type=publicDataNewsTaskType(value,'news')
  if(type==='news')return requirement
  const representation=type==='html'?`自包含HTML搜索、主题/日期分组与分页视图；全部真实记录保留在底层数据中，分页仅改变当前可见条目，不删除记录。${value.layoutProfile==='openterminal'?'OpenTerminal阅读布局在HTML继承宿主主题视觉；不要设置HTML不支持的artifact.layoutProfile。':''}原周期更新要求仍保留（intervalMinutes:${value.intervalMinutes??1}）；现有HTML不支持宿主data-bound自动渲染，当前为快照，尚未绑定原周期更新要求，必须明确说明，不能声称自动刷新已启用`:value.layoutProfile==='openterminal'?'market.table；variant: table；顶层保留layoutProfile:openterminal':'table的columns/rows'
  return requirement+`\n${NEWS_CAPACITY_MARKER}\nnews模板最多40条，原生table/market.table最多100行，不能为套模板裁掉本卡原请求。改用${representation}。完整展示实际取得的所有相关记录，保留原limit与每个成功来源请求，不用slice/$take裁为40条。列保留标题、时间、媒体、类别、来源已提供的摘要片段和原文链接，按日期/类别合理排序分组并支持搜索浏览；缺失字段说明来源未提供。来源实际不足请求条数时如实说明，不补造；主题、实体及用户显式来源限制继续有效。`
}

// A total feed cannot satisfy a topic; fixed native feed capacity also must
// not delete a valid request's content. Preserve both in an ordinary worker.
export function publicDataNewsTaskRequirement(value,type,requirement=''){
  // A planner may spell each company filter as symbol in separate requests.
  // These are source intents, not executable parameters for Sina's total feed.
  if(value?.profile==='news'&&Array.isArray(value.requests)&&value.requests.some(r=>{
    try{return Object.hasOwn(JSON.parse(r.parameters_json),'symbol')}catch{return false}
  })){
    if(type!=='news'||!value.requests.length||value.requests.length>8)throw Error('证券新闻面板需要1–8个已校验来源请求')
    const requests=value.requests.map(request=>{
      let parameters;try{parameters=JSON.parse(request.parameters_json)}catch{throw Error('证券新闻参数无效')}
      if(!object(parameters)||typeof parameters.symbol!=='string'||!/^(?:sh\d{6}|sz\d{6}|hk\d{5}|us[A-Z][A-Z0-9.]{0,9})$/u.test(parameters.symbol)||Object.keys(parameters).some(k=>!['symbol','limit'].includes(k)))throw Error('证券新闻只保留合规symbol与limit，不支持其他参数')
      const {symbol,...supportedParameters}=parameters
      const checked=validatePublicDataPanel({...value,requests:[{...request,parameters_json:JSON.stringify(supportedParameters)}]},type,{strictParameters:true})
      return {source:checked.requests[0].source,symbol,limit:parameters.limit??20}
    })
    if(new Set(requests.map(r=>r.symbol)).size!==requests.length)throw Error('免费源组件请求重复')
    const scope=JSON.stringify({requests,intervalMinutes:value.intervalMinutes??1,...(value.layoutProfile?{layoutProfile:value.layoutProfile}:{})})
    return newsCapacityRequirement(value,`宿主来源能力校正：内置sina-news不支持symbol证券筛选，本卡改由一个独立news取数任务；不要把这些筛选参数再次提交给sina-news。保留原面板全部主题与字段；以下证券筛选元信息仅供执行和验证，不写入note：${scope}。不得扩大为全市场新闻；仅使用原需求允许且能按标的检索的来源中实际取得的相关报道、原始标题、时间和原文链接，无法取得时明确缺失，不编造新闻或声称已开启刷新。${value.layoutProfile&&publicDataNewsTaskType(value,type)!=='html'?'最终artifact.layoutProfile保留已校验的 "layoutProfile":"openterminal"。':''}`)
  }
  // Observed planners group company keyword searches in one news panel. The
  // adapter cannot execute them; retain their validated scope for a worker.
  if(value?.profile==='news'&&Array.isArray(value.requests)&&value.requests.some(r=>{
    try{return Object.hasOwn(JSON.parse(r.parameters_json),'query')}catch{return false}
  })){
    if(type!=='news'||!value.requests.length||value.requests.length>8)throw Error('公司新闻面板需要1–8个已校验来源请求')
    const queries=value.requests.map(request=>{
      let parameters;try{parameters=JSON.parse(request.parameters_json)}catch{throw Error('公司新闻参数无效')}
      if(!object(parameters)||typeof parameters.query!=='string'||!parameters.query.trim()||parameters.query.length>100||Object.keys(parameters).some(k=>!['query','limit'].includes(k)))throw Error('公司新闻只保留query与limit，不支持其他参数')
      const {query,...supportedParameters}=parameters
      if(['eastmoney-news','gdelt-news'].includes(request.source)){
        if(Object.keys(request).some(key=>!['source','parameters_json'].includes(key))||request.source==='gdelt-news'&&query.trim().length<2)throw Error('主题新闻来源参数无效')
        validatePublicDataPanel({...value,requests:[{source:'sina-news',parameters_json:JSON.stringify(supportedParameters)}]},type,{strictParameters:true})
        return {query:query.trim(),limit:parameters.limit??20,source:request.source}
      }
      const checked=validatePublicDataPanel({...value,requests:[{...request,parameters_json:JSON.stringify(supportedParameters)}]},type,{strictParameters:true})
      return {query:query.trim(),limit:parameters.limit??20,source:checked.requests[0].source}
    })
    if(new Set(queries.map(v=>JSON.stringify(v))).size!==queries.length)throw Error('免费源组件请求重复')
    const scope=JSON.stringify({queries,intervalMinutes:value.intervalMinutes??1,...(value.layoutProfile?{layoutProfile:value.layoutProfile}:{})})
    const coverage=queries.map(row=>({...row,source:row.source==='sina-news'?'eastmoney-news':row.source}))
    return newsCapacityRequirement(value,`宿主来源能力校正：sina-news不支持主题关键词查询；已声明的定向新闻查询由一个独立news取数任务按对应来源能力执行。保留原面板全部主题与字段；以下筛选元信息仅供执行和验证，不写入note：${scope}。不得扩大为全市场新闻；仅使用原需求允许的来源中实际取得的相关报道、时间、摘要和原文链接，无法取得时明确缺失，不编造新闻或声称已开启刷新。${value.layoutProfile&&publicDataNewsTaskType(value,type)!=='html'?'最终artifact.layoutProfile保留已校验的 "layoutProfile":"openterminal"。':''}\n${NEWS_QUERY_MARKER}\n${JSON.stringify(coverage)}`)
  }
  if(value?.profile!=='news'||!Array.isArray(value.requests)||value.requests.length!==1)return null
  const request=value.requests[0]
  if(typeof request?.parameters_json!=='string'||request.parameters_json.length>5000)return null
  let parameters
  try{parameters=JSON.parse(request?.parameters_json)}catch{return null}
  if(!object(parameters))return null
  const hasSymbols=Object.hasOwn(parameters,'symbols')
  const themed=!generalNewsScope(requirement)
  const capacity=publicDataNewsTaskType(value,type)!==type
  if(!hasSymbols&&!themed&&!capacity)return null
  const {symbols,...supportedParameters}=parameters
  if(hasSymbols&&(!Array.isArray(symbols)||!symbols.length||symbols.length>12||new Set(symbols).size!==symbols.length||symbols.some(symbol=>typeof symbol!=='string'||!/^(?:sh\d{6}|sz\d{6}|hk\d{5}|us[A-Z][A-Z0-9.]{0,9})$/u.test(symbol))))throw Error('证券新闻symbols必须为1–12个唯一合规交易代码，不接受网址或其他指令')
  const supported=validatePublicDataPanel({...value,requests:[{...request,parameters_json:JSON.stringify(supportedParameters)}]},type,{strictParameters:true})
  const scope=JSON.stringify({source:request.source,...(hasSymbols?{symbols}:{}),limit:parameters.limit??20,intervalMinutes:supported.intervalMinutes,...(supported.layoutProfile?{layoutProfile:supported.layoutProfile}:{})})
  if(!hasSymbols&&!themed)return newsCapacityRequirement(value,`本卡明确要求全市场财经总流。由普通单卡任务复用已校验请求取得全部真实记录：${scope}。保留来源、日期、原文链接和实际返回数量。`)
  const layout=supported.layoutProfile&&publicDataNewsTaskType(value,type)!=='html'?'最终news数据对象顶层必须保留已校验的 "layoutProfile":"openterminal"（即artifact.layoutProfile），沿用该内部布局。':''
  return newsCapacityRequirement(value,`宿主来源能力校正：内置sina-news仅支持财经总流，不能按证券或公司/行业主题筛选；本卡改由独立取数任务完成。保留原面板全部需求；以下筛选元信息仅供执行和验证，不写入note：${scope}。${layout}${hasSymbols?'不得删除证券筛选后交付全市场新闻；':''}不得扩大为全市场新闻；只保留与原面板公司/行业主题及已声明证券匹配的真实报道、时间、摘要和原文链接。使用当前已授权且能按标的检索的来源，继续遵从原需求的显式来源限制；无法取得时明确缺失，不编造新闻或声称已开启刷新。`)
}

// A comparison chart may need several valid history requests, while the
// direct price/volume renderer only accepts one security. Preserve the exact
// requests for an ordinary chart worker; never squeeze them into one series.
export function publicDataHistoryTaskRequirement(value,type){
  if(!['chart','market'].includes(type)||value?.profile!=='price-volume'||!Array.isArray(value.requests)||type==='market'&&value.requests.length===1||value.requests.some(r=>r?.source!=='tencent-history'))return null
  if(!value.requests.length||value.requests.length>8)throw Error('历史对比面板需要1–8个已校验来源请求')
  const supported=value.requests.map(request=>validatePublicDataPanel({...value,requests:[request]},'market',{strictParameters:true}))
  if(new Set(value.requests.map(r=>JSON.stringify(r))).size!==value.requests.length)throw Error('免费源组件请求重复')
  if(value.layoutProfile!==undefined)throw Error('当前chart对比模板不支持该专用布局，不能静默移除layoutProfile')
  const scope=JSON.stringify({profile:value.profile,requests:supported.map(v=>v.requests[0]),intervalMinutes:supported[0].intervalMinutes})
  return `宿主来源能力校正：price-volume直通仅支持单标的量价，不能表达本卡的对比分析；改由一个独立chart取数任务完成，保留原面板全部问题与以下已校验来源参数：${scope}。复用这些来源与原参数读取真实记录，不猜接口、交易所或字段；仅按原需求计算归一化、相对强弱与基准对比，不压成单标的量价。同轴比较需同单位和可比尺度；混合价格单位时采用共同基期100（值/共同起点值×100）或分面或单系列，说明公式和基期；用户明确要求原始值时用分面或单系列保留原值，禁止元与点直接同轴。需求包含超额收益时，按对齐日期的个股区间涨幅减基准区间涨幅计算并以%标注，不能仅用基期100曲线替代；缺失共同日期或起点值时明确缺失，不补值。保留真实日期、原单位、来源与缺失说明；不得将尚未取数写成已取得，或声称已开启刷新。`
}

const alternateChart=/折线图|面积图|柱状图|条形图|OHLC\s*(?:图|走势)|量价走势图|价格(?:与|和|及)成交量(?:图|走势图)|(?:用|指定|保留|做成).{0,8}量价图|\b(?:OpenTerminal|market\.price-volume|line chart|area chart|bar chart|OHLC chart|price.volume chart)\b/iu
const fixedSnapshot=/快照|\bsnapshot\b|回测|复盘|固定(?:历史|日期|区间)|(?:19|20)\d{2}[-/年]\d{1,2}[-/月]\d{1,2}/iu

// Live single-security K lines use the actual library renderer. Keep explicit
// snapshots, providers, non-daily periods and unknown identities on the source path.
export function publicDataQuoteSpec(title,value,prompt='',originalRequest=''){
 if(value?.profile!=='candlestick'||value.intervalMinutes!==1||value.requests?.length!==1||value.requests[0].source!=='tencent-history')return null
 if(fixedSnapshot.test(title+' '+prompt)||/周K|月K|年K|复权|分时/iu.test(title+' '+prompt)||
  /腾讯|tencent|新浪|sina|雅虎|yahoo|tushare|通联|datayes|插件|接口|数据源|禁止联网|不要联网|不联网/iu.test(originalRequest))return null
 let p;try{p=JSON.parse(value.requests[0].parameters_json)}catch{return null}
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['symbol','limit'].includes(k)))return null
 const match=typeof p.symbol==='string'&&p.symbol.match(/^(sh|sz|hk)(\d{5,6})$/)
 if(!match||match[2].length!==(match[1]==='hk'?5:6)||/^(sh000\d{3}|sz399\d{3})$/.test(p.symbol))return null
 const visibleBars=p.limit??20;if(!Number.isInteger(visibleBars)||visibleBars<1||visibleBars>100)return null
 const name=title.replace(/(?:日|周|月|年)?K\s*(?:线|走势).*$/iu,'').trim()||match[2]
 return financialWidgetSpec({...financialWidgetDefaults('quote'),title,symbols:[{code:match[2],market:match[1].toUpperCase(),name}],visibleBars})
}

// An incidental public-data recipe from a live market plan can be upgraded
// only when the native widget can keep the same venue, pair and granularity.
function krakenNativeQuote(panel, recipe, originalRequest){
 if(panel.type!=='market'||recipe?.profile!=='price-volume'||recipe.requests?.length!==1||recipe.requests[0]?.source!=='kraken-candles'||
  !/实时|盘中|持续监控|\b(?:live|real.time)\b/iu.test(originalRequest)||alternateChart.test(originalRequest))return null
 const intent=panel.title+'\n'+panel.prompt
 if(fixedSnapshot.test(intent)||fixedSnapshot.test(originalRequest)||/复权|\b(?:adjusted|unadjusted)\b/iu.test(intent+'\n'+originalRequest)||
  /(?:过去|最近|近)\s*[一二三四五六七八九十两\d]+\s*(?:个)?\s*(?:分钟|小时|天|交易日|日|周|月|年)|\b(?:last|past)\s+\d+\s+(?:minutes?|hours?|days?|weeks?|months?|years?)\b/iu.test(originalRequest))return null
 const quoteClauses=originalRequest.split(/[，,。；;\n]/u).filter(clause=>!/新闻|资讯|\bnews\b/iu.test(clause)||/行情|报价|价格|\b(?:quote|price)\b/iu.test(clause)).join('\n')
 if(/币安|欧易|\b(?:Binance|Coinbase|OKX|Bybit|Bitfinex|Huobi|Yahoo|Tushare|DataYes|Tencent|public_data_query)\b|https?:\/\/|禁止联网|不要联网|不联网|\boffline\b|(?:不要|不用|禁止|排除).{0,8}Kraken/iu.test(originalRequest)||
  /(?:仅|只|必须).{0,8}(?:使用|用|调用|通过|接入|从)|(?:指定|限定).{0,8}(?:来源|接口)|(?:来源|数据源|接口)\s*(?:[:：]|为|仅限)/iu.test(quoteClauses.replace(/[^\n]*\bKraken\b[^\n]*/giu,'')))return null
 const supported=validatePublicDataPanel(recipe,panel.type,{strictParameters:true})
 const {pair,interval=1440,limit=20}=JSON.parse(supported.requests[0].parameters_json)
 const symbol=/USD$/u.test(pair)?findFinancialCryptoSymbol(pair):undefined
 const period=Object.keys(financialCryptoIntervals).find(key=>financialCryptoIntervals[key]===interval)
 if(!symbol||!period)return null
 const explicitPairs=[...originalRequest.matchAll(/\b(?:BTC|XBT|ETH|SOL|XRP|DOGE|XDG|LTC|ADA|DOT)\s*[/／]\s*[A-Z]{2,8}\b/giu)]
 if(explicitPairs.length&&!explicitPairs.some(([code])=>findFinancialCryptoSymbol(code)?.code===symbol.code))return null
 const minuteFactors={分钟:1,小时:60,日:1440,周:10080}
 const explicitIntervals=[...originalRequest.matchAll(/(\d+)\s*(分钟|小时|日|周)\s*(?:的?K\s*线|粒度|周期)/giu)]
 if(explicitIntervals.length&&!explicitIntervals.some(([,amount,unit])=>Number(amount)*minuteFactors[unit]===interval))return null
 if(/(?:月|年)\s*K\s*线|\b(?:monthly|yearly)\s+(?:candles?|candlesticks?)\b/iu.test(originalRequest))return null
 return financialWidgetSpec({...financialWidgetDefaults('quote'),title:panel.title,symbols:[symbol],period,
  dataSource:'kraken',visibleBars:limit,refreshMinutes:supported.intervalMinutes,refreshEnabled:supported.intervalMinutes>0})
}

// A valid security can be outside an adapter's market coverage. Route to a
// native capability only when the original request permits its provider and
// the native component can retain the exact period, scope and refresh setting.
export function publicDataNativeAlternative(panel, recipe, originalRequest) {
  if(recipe?.requests?.[0]?.source==='kraken-candles')return krakenNativeQuote(panel,recipe,originalRequest??'');
  if (panel.type !== 'market' || recipe?.profile !== 'candlestick' || recipe.requests?.length !== 1 ||
    recipe.requests[0]?.source !== 'tencent-history' || typeof originalRequest !== 'string') return null;
  if (/腾讯|tencent|新浪|sina|雅虎|yahoo|tushare|通联|datayes|插件|接口|数据源|来源.{0,8}(?:限定|指定)|(?:仅|只).{0,12}(?:使用|来自|查询|来源)|禁止联网|不要联网|无需联网|\b(?:only|exclusively|offline)\b/iu.test(originalRequest)) return null;
  const intent = panel.title + '\n' + panel.prompt;
  if (/快照|snapshot|回测|复盘|固定(?:历史|日期|区间)|(?:19|20)\d{2}[-/年]\d{1,2}[-/月]\d{1,2}|周K|月K|年K|复权|分时/iu.test(intent)) return null;
  const request = recipe.requests[0];
  if (typeof request.parameters_json !== 'string' || request.parameters_json.length > 5000 ||
    Object.keys(request).some(key => !['source','parameters_json'].includes(key))) return null;
  let parameters;
  try { parameters = JSON.parse(request.parameters_json); } catch { return null; }
  if (!object(parameters) || Object.keys(parameters).some(key => !['symbol','limit'].includes(key))) return null;
  const code = typeof parameters.symbol === 'string' && /^us([A-Z][A-Z0-9.-]{0,9})$/u.exec(parameters.symbol)?.[1];
  if (!code || !originalRequest.split(/[^A-Z0-9.-]+/iu).includes(code)) return null;
  const supported = validatePublicDataPanel(recipe, panel.type);
  const visibleBars = parameters.limit ?? 20;
  if (!Number.isInteger(visibleBars) || visibleBars < 1 || visibleBars > 100) return null;
  const refreshMinutes = supported.intervalMinutes;
  return financialWidgetSpec({
    ...financialWidgetDefaults('quote'), title:panel.title, symbols:[{market:'US',code,name:code}],
    visibleBars, refreshMinutes, refreshEnabled:refreshMinutes > 0
  });
}

const path = (key, field, extra = {}) => ({ $from: key, $path: field, ...extra })
const array = (key, map, extra = {}) => ({ $from: key, $each: 'records', $map: map, ...extra })
const number = (field, digits = 2, suffix = '') => ({ $path: field, $as: 'string', $digits: digits, $suffix: suffix, $optional: true })
const provenance = responses => responses.map(response => ({ label: response.source ?? response.sourceId, ...(response.documentation ? { url: response.documentation } : {}) }))
function mappingFor(panel, responses) {
  const profile = PUBLIC_DATA_PROFILES[panel.publicData.profile]
  const first = responses[0], base = { version: 1, type: profile.type, title: panel.title, ...(profile.variant ? { variant: profile.variant } : {}), ...(panel.publicData.layoutProfile ? { layoutProfile: panel.publicData.layoutProfile } : {}), sources: provenance(responses) }
  if (panel.publicData.profile === 'news') return { ...base,
    asOf: path('q0', 'dataTime', { $default: '发布时间未提供', $prefix: '新浪财经 · 资讯 ' }),
    items: array('q0', { title: { $path: 'title' }, date: { $path: 'time', $optional: true }, category: { $path: 'publisher', $default: '媒体未提供' }, summary: { $default: '来源未提供摘要' }, url: { $path: 'url', $optional: true } }, { $sortBy: 'time', $order: 'desc' })
  }
  if (panel.publicData.profile.startsWith('quotes-')) {
    const units = [...new Set(first.records.map(r => r.priceUnit))]
    const asOf = path('q0', 'dataTime', { $default: '时点未知（来源未提供）', $prefix: '腾讯财经 · 最后报价 ' })
    const note = '各记录保留原报价单位与时间。休市报价可能不变，获取时间不等于报价时间。'
    if (panel.publicData.profile === 'quotes-table') return { ...base, asOf, note,
      columns: ['名称', '代码', units.length === 1 ? `最新价（${units[0]}）` : '最新价', '单位', '涨跌幅', '开盘', '最高', '最低', '最后报价'],
      rows: array('q0', [{ $path: 'name' }, { $path: 'code' }, number('price'), { $path: 'priceUnit' }, number('changePercent', 2, '%'), number('open'), number('high'), number('low'), { $path: 'time', $default: '未知' }])
    }
    // Filter by the observed identity, so an omitted quote cannot move another
    // security into its position on a later refresh.
    const field = (record, name, extra = {}) => array('q0', { $path: name }, { $filter: { symbol: record.symbol }, $single: true, ...extra })
    return { ...base, asOf, note, items: first.records.map(record => ({
      label: field(record, 'name'), value: field(record, 'price', { $as: 'string', $digits: 2, $suffix: ` ${record.priceUnit === 'points' ? '点' : record.priceUnit}` }),
      detail: field(record, 'changePercent', { $as: 'string', $digits: 2, $prefix: '涨跌幅 ', $suffix: '%' })
    })) }
  }
  if (panel.publicData.profile === 'crypto-metrics') {
    const fields = [['price', '最近成交'], ['bid', '买一'], ['ask', '卖一'], ['high24h', '24h最高'], ['low24h', '24h最低'], ['volume24h', '24h成交量']]
    const metadata={asOf:'Kraken · 报价时点未提供',note:'行情仅代表Kraken交易所；24h成交量为基础资产数量。日内涨跌幅由最近成交价相对UTC 00:00开盘价计算，不等于滚动24h涨跌幅。',
      sources:base.sources.filter((source,i,all)=>all.findIndex(item=>item.label===source.label&&item.url===source.url)===i)}
    if(publicDataPanelVariant(panel.publicData)==='table'){
      // One row per fixed pair request makes refresh independent of list order.
      // Explicit text defaults keep genuine missing fields visible; no numeric
      // values are invented or dropped to fit the compact metrics renderer.
      const cell=(i,field)=>path(`q${i}`,field,{$as:'string',$default:'来源未提供'})
      return {...base,...metadata,variant:'table',
        columns:['交易对','最近成交','日内涨跌幅（UTC 00:00 起）','买一','卖一','24h最高','24h最低','24h成交量','价格单位','量单位','报价时点','获取时点'],
        rows:responses.map((_response,i)=>[
          JSON.parse(panel.publicData.requests[i].parameters_json).pair,path(`q${i}`,'records.0.price',{$as:'string',$default:'本次未取得'}),path(`q${i}`,'display.changeTodayDetail',{$default:'来源未提供'}),
          ...['bid','ask','high24h','low24h','volume24h'].map(field=>cell(i,`records.0.${field}`)),
          cell(i,'units.price'),cell(i,'units.volume24h'),cell(i,'dataTime'),cell(i,'receivedAt')
        ])}
    }
    return { ...base, ...metadata,
      items: responses.flatMap((_response, i) => fields.map(([field, label]) => ({
        label: path(`q${i}`,'display.assetLabel',{$suffix:` ${label}`}),
        value: path(`q${i}`, `display.${field}`, { $default: '来源未提供' }),
        ...(field==='price'?{detail:path(`q${i}`,'display.changeTodayDetail',{$default:'日内涨跌幅：来源未提供有效UTC开盘价'})}:{})
      })))
    }
  }
  const series = (map) => array('q0', map, { $sortBy: 'time', $order: 'asc' })
  const asOf = path('q0', 'dataTime', { $default: '时点未提供', $prefix: `${first.source ?? first.sourceId} · 数据 ` })
  if (panel.publicData.profile === 'candlestick') return { ...base, asOf,
    candles: series({ date: { $path: 'time' }, open: { $path: 'open' }, high: { $path: 'high' }, low: { $path: 'low' }, close: { $path: 'close' }, volume: { $path: 'volume', $optional: true } }),
    note: `价格单位 ${first.units.price}；量单位 ${first.units.volume}。${first.note ?? ''}`
  }
  return { ...base, asOf, priceUnit: first.units.price, volumeUnit: first.units.volume,
    labels: series({ $path: 'time' }), prices: series({ $path: 'close' }), volumes: series({ $path: 'volume' }),
    note: first.note ?? '来源历史记录；频率以接口实际记录为准，不将日线称为分钟线。'
  }
}

export async function preparePublicDataPanel(panel, client, signal, now = new Date()) {
  const result=await renderSourcePanel(panel,client,signal,now)
  const check=readDailyCheck(panel.dailyCheck)
  const observed=result.recipe?.mapping?.observedWorkbench
  if(check&&observed&&result.recipe.intervalMinutes===1440)observed.dailyCheck=check
  return panel.reading ? {...result,output:composeOutput(result.output,panel.reading)} : result
}

async function renderSourcePanel(panel, client, signal, now) {
  const crypto = panel.publicData?.profile === 'crypto-metrics'
  let publicData = validatePublicDataPanel(panel.publicData, panel.type, { strictParameters: crypto })
  if(publicDataNewsTaskRequirement(publicData,panel.type,[panel.title,panel.prompt,panel.publicDataPrompt].filter(Boolean).join('\n')))throw Error('该新闻组件需要按原主题定向检索，不能直接读取无主题的财经总流；请重试以恢复相关取数。')
  const profile=PUBLIC_DATA_PROFILES[publicData.profile]
  if(profile.indexHistory){
    const data=await readIndexHistory(panel.title,profile.archive,publicData,client,signal)
    const output=acceptArtifactOutput(JSON.stringify(data))
    if(!output)throw Error('历史数据未通过组件校验。')
    return {data,output,fixedHistory:true}
  }
  const queries=publicData.requests.flatMap(r=>r.source==='world-bank'?worldBankBatches(JSON.parse(r.parameters_json)):[r])
  let requests = queries.map((request, i) => ({ key: `q${i}`, tool: 'public_data_query', args: { operation: 'query', source: request.source, parameters_json: request.parameters_json } }))
  let outcomes = await Promise.allSettled(requests.map(request => client.query(request.args, signal)))
  signal?.throwIfAborted()
  // Only independent, explicitly named public repositories may be split.
  // Never remove a missing operand from a ratio, paired forecast, fixed
  // window or previously verified refresh. A 404 is not a zero count.
  const missing=[]
  if(publicData.profile==='github-repositories'&&outcomes.some(r=>r.status==='rejected')){
    const keep=[]
    for(const [i,result] of outcomes.entries()){
      if(result.status==='fulfilled'){keep.push(i);continue}
      const name=JSON.parse(queries[i].parameters_json).repo
      if(result.reason?.code!=='SOURCE_UNAVAILABLE'||result.reason.message!=='来源暂不可用（HTTP 404）')
        throw Error('无法核验 GitHub 仓库 '+name+'，请稍后重试。')
      missing.push(name)
    }
    if(!keep.length)throw Error('GitHub 未返回公开仓库（HTTP 404）：'+missing.join('、')+'。请核对仓库地址与可见性。')
    publicData={...publicData,requests:keep.map(i=>queries[i])}
    requests=keep.map((i,j)=>({...requests[i],key:'q'+j}))
    outcomes=keep.map(i=>outcomes[i])
  }
  const responses = outcomes.map((outcome,i) => {
    if(crypto)return normalizeCryptoTickerResult(requests[i],outcome)
    if(outcome.status==='rejected')throw outcome.reason
    return outcome.value
  })
  if (PUBLIC_DATA_PROFILES[publicData.profile].measurement) {
    const {data,mapping}=measurementProjection(panel,publicData,responses,missing)
    const output=acceptArtifactOutput(JSON.stringify(data))
    if(!output)throw Error('来源记录未通过表格校验。')
    const binding=requests.map(({key,tool,args})=>({key,toolId:tool,args}))
    const coverage=data.exploration?.coverage
    const partial=coverage?coverage.summary+'，'+coverage.detail+'。请核对地址与公开访问权限。':undefined
    return {data,output,...(partial?{partial}:{}),recipe:{requests:binding,mapping,intervalMinutes:publicData.intervalMinutes}}
  }
  if (PUBLIC_DATA_PROFILES[publicData.profile].journal && responses[0]?.coverage?.dateField==='online' && responses[0].coverage.total===0)
    throw Error('Crossref 未登记该刊的上线日期。请改查出版方明确标注的线上发表记录，勿以纸刊月份或 DOI 注册日代替。')
  if (responses.some((response, i) => response?.sourceId !== requests[i].args.source || !Array.isArray(response.records) || !crypto&&!response.records.length) || !responses.some(response=>response.records.length)) throw Error('免费来源没有返回该组件所需的真实记录')
  const {ecbView,archive,tickerView,journal} = PUBLIC_DATA_PROFILES[publicData.profile]
  if (journal) {
    const {tool,args}=requests[0]
    const mapping={version:1,type:panel.type,title:panel.title,observedWorkbench:{kind:'journal',...(args.source==='sciencedirect-online'?{source:args.source}:{}),parameters:JSON.parse(args.parameters_json)}}
    const data=journalArticles(mapping,responses[0])
    const output=acceptArtifactOutput(JSON.stringify(data))
    if(!output)throw Error('期刊出版记录未通过组件校验。')
    if(archive)return {data,output,fixedHistory:true}
    return {data,output,recipe:{requests:[{key:'q',toolId:tool,args}],mapping,intervalMinutes:publicData.intervalMinutes}}
  }
  if (tickerView) {
    const {pairs} = JSON.parse(requests[0].args.parameters_json)
    const mapping = {version:1,type:panel.type,title:panel.title,variant:publicDataPanelVariant(publicData),
      observedWorkbench:{kind:'kraken-comparison',view:tickerView,pairs}}
    const data = krakenComparison(mapping,responses[0])
    const output = acceptArtifactOutput(JSON.stringify(data))
    if (!output) throw Error('多币报价未通过组件校验。')
    const bindingRequests=[{key:'q',toolId:requests[0].tool,args:requests[0].args}]
    return {data,output,recipe:{requests:bindingRequests,mapping,intervalMinutes:publicData.intervalMinutes}}
  }
  if (archive) {
    const {data,partial} = worldBankHistory(panel.title, archive, JSON.parse(publicData.requests[0].parameters_json), responses)
    const output = acceptArtifactOutput(JSON.stringify(data))
    if (!output) throw Error('历史数据未通过组件校验。')
    return {data, output, fixedHistory:true, partial}
  }
  if (publicData.profile === 'ecb-usd-cny' || ecbView) {
    const bindingRequests = requests.map(request => ({
      key: JSON.parse(request.args.parameters_json).currency.toLowerCase(), toolId: request.tool, args: request.args
    }))
    const mapping = ecbView ? {
      version:1, type:panel.type, title:panel.title, ...(panel.type==='chart'?{variant:'line'}:{}),
      observedWorkbench:{kind:'ecb-cross-rate',view:ecbView,window:publicData.window??'observations',
        count:publicData.observations??ECB_CNY_WINDOWS[publicData.window],
        ...(publicData.amounts?{amounts:publicData.amounts}:{})}
    } : { version: 1, type: 'chart', variant: 'line', title: panel.title, observedWorkbench: {
      kind: 'ecb-cross-rate', count: JSON.parse(requests[0].args.parameters_json).limit, digits: 4,
      columnNames: ['日期', 'USD/CNY', 'EUR/USD', 'EUR/CNY'], seriesNames: ['USD/CNY'], unit: '人民币元/美元'
    } }
    const data = materializeEcbCrossRate(mapping, Object.fromEntries(bindingRequests.map((r, i) => [r.key, responses[i]])), now)
    const output = acceptArtifactOutput(JSON.stringify(data))
    if (!output) throw Error('欧洲央行参考汇率未通过组件校验')
    return { data, output, recipe: { requests: bindingRequests, mapping, intervalMinutes: publicData.intervalMinutes } }
  }
  const mapping = mappingFor({ ...panel, publicData }, responses)
  const result = resolveBoundComponent(JSON.stringify({ version: 1, type: 'data-bound', requests, mapping }), requests.map((r, i) => ({ tool: r.tool, args: r.args, response: responses[i] })), now)
  if (!result) throw Error('免费来源映射未通过模板校验')
  result.recipe.intervalMinutes = publicData.intervalMinutes
  return result
}
