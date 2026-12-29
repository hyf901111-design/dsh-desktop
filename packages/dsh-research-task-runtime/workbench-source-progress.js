import { publicWaitMessage, publicWaitSeconds } from './public-data-wait.js'
import { isDeepStrictEqual } from 'node:util'
import { componentDiscoveryToolNames, emptyDataProFinanceResult } from './component-source-binding.js'

const CATALOG_REUSE = '本轮已读取相同目录或接口定义。复用已返回的定义，或按原授权改用覆盖所需字段的其他来源。'
const UNSUPPORTED_API = '本轮目录确认未提供该接口。按用户限定的来源补查；没有适用来源时保留缺失。'
const WEB_UNREADABLE = '网页读取器无法读取该行情接口格式。改用适用的结构化数据工具，或读取可核验的公开网页正文。'
const MAX_RAW_PROBES = 2
const MAX_MISSING_APIS = 64
const apiName = /^[a-z][a-z0-9_]{0,63}$/u
const toolName = /^ework__[a-zA-Z0-9_]{1,57}$/u
const dataProNoData = '火山专业数据对此请求未返回有效业务记录。核对交易日、合约月份和所需字段，只补查缺项。'
const dataProMissingTarget = '火山专业数据未识别该标的。先核实交易所和证券或合约代码，再用准确代码补查。'

function observeTushareDirectory(missing, args, value) {
  const api = args?.api_name
  if (typeof api !== 'string' || !apiName.test(api) || value?.source !== 'Tushare' ||
      value.kind !== 'catalog' || !Array.isArray(value.interfaces)) return
  if (value.interfaces.length) missing.delete(api)
  else if (missing.size < MAX_MISSING_APIS) missing.add(api)
}

export function missingTushareGuidance(apis) {
  return apis.length ? '本轮 Tushare 目录已确认未提供 '+apis.join('、')+'。跳过这些接口的目录和业务调用，在用户允许的来源中只补缺项。' : ''
}

// Derive the handoff from successful, paired receipts for the same authored
// request. Bind it to the exact provider tools that the parent could resolve.
export function workbenchTushareDirectory(registry, agent, schemas) {
  let catalog, read
  for (const {name} of schemas) {
    if (!name.startsWith('ework__')) continue
    const tool=registry?.get?.(name,agent)
    if (tool?.[Symbol.for('ework.builtin-tushare.catalog')]===true) catalog=name
    if (tool?.[Symbol.for('ework.builtin-tushare.read')]===true) read=name
    if (catalog && read) break
  }
  if (!catalog || !read) return
  const missing=new Set()
  return { catalog, observe:(args,value)=>observeTushareDirectory(missing,args,value),
    snapshot:()=>missing.size ? {catalog,read,apis:[...missing]} : undefined }
}

export function restoreUnavailableTushare(value) {
  if (value===undefined) return
  if (typeof value?.catalog!=='string' || !toolName.test(value.catalog) ||
      typeof value?.read!=='string' || !toolName.test(value.read) || value.catalog===value.read ||
      !Array.isArray(value.apis) || !value.apis.length || value.apis.length>MAX_MISSING_APIS ||
      !value.apis.every(api=>typeof api==='string'&&apiName.test(api)) || new Set(value.apis).size!==value.apis.length)
    throw Error('工作台来源目录交接无效。')
  return Object.freeze({catalog:value.catalog,read:value.read,apis:Object.freeze([...value.apis])})
}

export function inheritedTushareIssue(scope, registry, exec) {
  if (!scope?.apis.includes(exec.arguments?.api_name)) return
  const kind = exec.name===scope.catalog?'catalog':exec.name===scope.read?'read':undefined
  if (kind && registry.get?.(exec.name,exec.agent)?.[Symbol.for('ework.builtin-tushare.'+kind)]===true) return UNSUPPORTED_API
}

function httpUrl(value) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return
    url.hash = ''
    return url
  } catch {}
}

function rawQuoteFamily(url) {
  if (!url) return
  const {hostname, pathname} = url
  if (hostname === 'qt.gtimg.cn' && (/^\/q=/u.test(pathname) || pathname === '/' && url.searchParams.has('q'))) return 'tencent-quote'
  if (hostname === 'web.ifzq.gtimg.cn' && /^\/appstock\/app\/(?:fqkline\/get|kline\/kline)\/?$/u.test(pathname)) return 'tencent-kline'
  if (hostname === 'hq.sinajs.cn' && (/^\/list=/u.test(pathname) || pathname === '/' && url.searchParams.has('list'))) return 'sina-quote'
}

function normalizedDirectoryArgs(args) {
  return Object.fromEntries(Object.entries(args ?? {}).map(([key, value]) => [
    key,
    typeof value === 'string' && ['query', 'api_name'].includes(key) ? value.trim().replace(/\s+/gu, ' ') : value,
  ]))
}

export function workbenchSourceProgress(request) {
  const suppliedUrls = new Set([...request.matchAll(/https?:\/\/[^\s<>"'`，。；！？、）)\]]+/giu)]
    .map(match => httpUrl(match[0])?.href).filter(Boolean))
  const pending = new Map(), directoryReads = new Map(), emptySearches = new Map(), unsupportedTushare = new Set()
  const failedRawFamilies = new Set(), rawReads = new Set()
  const failedDataPro = new Map()
  const waits = new Map()
  const remaining = source => {
    const until = waits.get(source)?.until
    if(!until)return 0
    const seconds = Math.ceil((until-Date.now())/1000)
    if(seconds>0)return seconds
    waits.delete(source)
    return 0
  }
  let directoryTools = new Set(), latestDataProIssue = ''
  return {
    waitGuidance() {
      const items=[]
      for(const source of waits.keys()){
        const seconds=remaining(source)
        if(seconds)items.push(source+' 至少等待 '+seconds+' 秒')
      }
      if(items.length)return '【本轮公开数据源限流】'+items.join('、')+'。不要重复读取、改参数碰运气或改查同源网页。继续处理不受影响的部分。已核验的结果仍可复用。用户指定唯一来源时保留来源与更新要求，如实说明尚缺数据和等待时间，不能用旧值或其他来源冒充。'
    },
    guidance() {
      return missingTushareGuidance([...unsupportedTushare]) + latestDataProIssue
    },
    updateTools(tools) {
      directoryTools = componentDiscoveryToolNames(tools.filter(tool => tool.name.startsWith('ework__')))
    },
    guard(exec, {tushareRead, tushareCatalog, dataProRead}) {
      const {name, arguments:args, callId} = exec
      if (tushareRead && unsupportedTushare.has(args?.api_name)) return UNSUPPORTED_API
      if (dataProRead && typeof args?.query==='string') {
        const query = JSON.stringify([name,args.query.trim()])
        if (failedDataPro.has(query)) return failedDataPro.get(query)
        if (pending.size<128) pending.set(callId,{name,query})
        return
      }
      if (tushareCatalog || directoryTools.has(name) || name === 'public_data_query' && args?.operation === 'catalog') {
        const key = normalizedDirectoryArgs(args)
        if (directoryReads.get(name)?.some(previous => isDeepStrictEqual(previous, key)) ||
            [...pending.values()].some(call => call.name === name && call.directory && isDeepStrictEqual(call.key, key))) return CATALOG_REUSE
        if (!key.api_name && (emptySearches.get(name) ?? 0) >= 2) return CATALOG_REUSE
        if (pending.size < 128) pending.set(callId, {name, directory:true, tushareCatalog, key})
        return
      }
      if(name==='public_data_query'&&args?.operation==='query'&&typeof args.source==='string'&&/^[a-z][a-z0-9-]{0,63}$/u.test(args.source)){
        const source=args.source
        const seconds=remaining(source)
        // A different request may already have a valid cached receipt.
        // Only suppress the failed query itself; the provider still enforces
        // its own cooldown for cache misses across all requests.
        const key=args.parameters_json??'{}'
        if(typeof key!=='string'||key.length>5000)return
        if(seconds&&waits.get(source)?.key===key)return publicWaitMessage(seconds)
        if(callId && pending.size<128)pending.set(callId,{name,source,key})
        return
      }
      if (name !== 'web_fetch') return
      const url = httpUrl(args?.url)
      const family = rawQuoteFamily(url)
      if (!family || suppliedUrls.has(url.href)) return
      if (failedRawFamilies.has(family)) return WEB_UNREADABLE
      if (rawReads.has(url.href)) return '本轮已尝试相同的原始行情地址。复用取得的结果，或通过其他可用来源补查。'
      if (rawReads.size >= MAX_RAW_PROBES) return '本轮已尝试两次原始行情地址。优先复用已取数据，只用适用的结构化来源或可核验的公开网页补齐缺项。'
      rawReads.add(url.href)
      pending.set(callId, {name, family})
    },
    accept(event) {
      if (event.type !== 'tool/result') return
      const message = event.data?.message
      const id = message?.source?.callId
      const call = pending.get(id)
      if (!call) return
      pending.delete(id)
      const result = message?.source?.kind === 'tool' && message.content?.find(block => block.type === 'tool-result' && block.toolCallId === id)
      if (!result) return
      const body = (result.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('\n')
      if(call.source){
        if(result.isError===true && result.content?.length===1){
          const seconds=publicWaitSeconds(body)
          if(seconds&&waits.size<32){
            const at=Number.isFinite(event.time)?Math.min(Date.now(),event.time):Date.now()
            const until=at+seconds*1000
            if(until>Date.now())waits.set(call.source,{key:call.key,until})
          }
        }else if(!result.isError&&!result.error&&waits.get(call.source)?.key===call.key)waits.delete(call.source)
        return
      }
      if (call.query!==undefined) {
        let value
        try { value=JSON.parse(body.replace(/^Error:\s*/u,'')) } catch { return }
        if (value?.dataset_type!=='stock_finance') return
        const issue=value.error_info?.error_type==='missing_target' && !value.items?.length ? dataProMissingTarget :
          !result.isError && !result.error && value.code===0 && emptyDataProFinanceResult(value) ? dataProNoData : undefined
        if (issue) {
          latestDataProIssue=issue
          if (failedDataPro.size<32) failedDataPro.set(call.query,issue)
        } else if (!result.isError && !result.error && value.code===0 && value.items?.length) {
          latestDataProIssue=''
        }
        return
      }
      if (call.family) {
        if (/^(?:Error:\s*)?The browser could not load readable webpage content\./u.test(body) ||
            /\[网页读取状态：[^\]]+\]\s*(?:(?:var\s+)?(?:v_|hq_str_)[\w]+="";\s*)+$/u.test(body)) failedRawFamilies.add(call.family)
        return
      }
      if (result.isError || result.error || !body.trim()) return
      const calls = directoryReads.get(call.name) ?? []
      if (calls.length < 32) directoryReads.set(call.name, [...calls, call.key])
      let value
      try { value = JSON.parse(body) } catch { return }
      if (value?.kind !== 'catalog' || !Array.isArray(value.interfaces)) return
      if (value.interfaces.length) emptySearches.delete(call.name)
      else if (!call.key.api_name) emptySearches.set(call.name, (emptySearches.get(call.name) ?? 0) + 1)
      if (call.tushareCatalog) observeTushareDirectory(unsupportedTushare,call.key,value)
    }
  }
}

export function workbenchStructuredSourceGuidance(tools, request) {
  const integrations = tools.filter(tool => tool.name.startsWith('ework__'))
  const hasTushare = integrations.some(tool => /\bTushare\b/iu.test(tool.description ?? ''))
  const datapro = integrations.find(tool => /火山方舟专业数据集/u.test(tool.description ?? ''))
  const webSearch = tools.some(tool => tool.name === 'web_search')
  const futures = /期货|\bfutures\b/iu.test(request)
  return [
    '按用户指定来源和联网限制执行。先复用本轮已核验且覆盖同一标的、字段和区间的真实记录。没有缺项就直接交付，有缺项只补缺失数据。行情、时间序列及成批记录优先选择适用的结构化来源。',
    tools.some(tool=>tool.name==='public_data_query') && /期刊|学术|论文|Crossref|ISSN/iu.test(request) ?
      '已核实期刊 ISSN 的最新出版文章元数据可直接交付 type:"reports" 和 publicData，profile 选 journal-latest（默认每日检查）或 journal-year（已结束出版年档案）。requests 仅一项，source:"crossref"，parameters_json 只含 issn、limit（1–40，默认10），归档另填 year。用户指定上线时间时必须填 dateField:"online" 并省略 year。使用 ScienceDirect 出版方订阅可直接选 journal-latest，source:"sciencedirect-online"，仅填 issn、limit，本批中仅统计有明确上线日的文章，可能少于要求篇数，须注明缺口，严禁用纸刊月份、DOI 注册时间或抓取日期填补。不要猜刊号。按主题检索沿用 Crossref query，不得把相关度排序称为最新，元数据不代表全文。' : '',
    tools.some(tool => tool.name === 'public_data_query') && /加密|数字资产|虚拟币|比特币|以太坊|\b(?:BTC|XBT|ETH|SOL|DOGE|XRP|LTC|ADA|DOT|Kraken)\b/iu.test(request) ?
      'Kraken 美元现货的多币行情和活跃度可直接随 research_workbench_create 提交。报价与日内涨跌用 type:"market",publicData.profile:"crypto-quotes"；按近24小时成交额估算比较活跃度用 type:"chart",publicData.profile:"crypto-activity"。两个 profile 各用一项相同的 requests，source:"kraken-ticker"，parameters_json 为含 pairs 数组的 JSON 字符串。只选用户所需的2–8个交易对（XBTUSD、ETHUSD、SOLUSD、XRPUSD、XDGUSD、LTCUSD、ADAUSD、DOTUSD）。一批取回，每分钟刷新，成交额按同窗成交量和成交量加权均价估算，来源不含报价时点。无需取回后手抄行情。其他计价货币、交易所或未覆盖币种按实际需求另查。' : '',
    tools.some(tool => tool.name === 'public_data_query') && /(?:19|20)\d{2}\s*年/u.test(request) && /按月|月度|逐月|每月|月末|月线/u.test(request) && /指数|上证|沪深|创业板指|中证|深证/u.test(request) ?
      '若来源允许，已结束公历年沪深指数月度涨跌与明细可直接交付：panel.publicData.profile 分别为 index-monthly-returns（chart）与 index-monthly-table（table）。每卡 requests 含 1–4 个同年份的 tencent-history 请求，每项 parameters_json 只含 symbol（交易所小写前缀及6位指数代码）与 monthlyYear（年份数字）。宿主取得上年末基准和完整月末数据，固定复盘不刷新。当前点位另用可刷新的 builtin-indices。指定其他来源时不替换。' : '',
    tools.some(tool => tool.name === 'public_data_query') && /世界银行|世行|\b(?:World Bank|WDI)\b/iu.test(request) ?
      '世界银行完整历史年份可直接调用 research_workbench_create。根据需要提交 world-bank-trend（chart 多国走势）、world-bank-gap（chart 每年两两差，最多5国）和 world-bank-table（table 原始明细）。每卡 publicData 只填 profile 和 requests:[{source:"world-bank",parameters_json:参数的JSON字符串}]。同一查询只取一次，省略预查和逐行抄写。参数为 country（三字代码，以英文分号连接）、indicator、start 和 end（年份数字），最多100年、600个国家年度观测，宿主按每批不超过100项拆分取数并核对版本。支持实际GDP年增速 NY.GDP.MKTP.KD.ZG、名义GDP NY.GDP.MKTP.CD、人均GDP NY.GDP.PCAP.CD、总人口 SP.POP.TOTL、65岁及以上人口占比 SP.POP.65UP.TO.ZS、城镇人口占比 SP.URB.TOTL.IN.ZS（两项均为总人口的百分比，跨年差值用百分点）、粗出生率（每千人）SP.DYN.CBRT.IN、通胀 FP.CPI.TOTL.ZG、失业率 SL.UEM.TOTL.ZS、港口集装箱吞吐量 IS.SHP.GOOD.TU（TEU）、航空客运 IS.AIR.PSGR（按承运人注册地）、航空货运周转量 IS.AIR.GOOD.MT.K1、铁路运营里程 IS.RRS.TOTL.KM。仅适合已结束年份的固定复盘，不适用滚动跟踪。其他指标按实际来源查询。' : '',
    tools.some(tool => tool.name === 'public_data_query') && /欧元(?:兑|对)?人民币|EUR\s*\/?\s*CNY|欧元/iu.test(request) && /美元|USD/iu.test(request) && /人民币|CNY/iu.test(request)
      ? '若需欧洲央行欧元、美元兑人民币日参考汇率及滚动波动，直接调用 research_workbench_create。现值、区间振幅及未年化日波动率用 type:"kpi",publicData:{profile:"ecb-cny-summary",window:"1m"}；比较涨跌并核对原始日汇率用 type:"chart",publicData:{profile:"ecb-cny-comparison",window:"1m"}。日历窗口支持 7d/14d/30d/1m/60d/2m/mtd。1m 滚动一个月，mtd 从本月首个公布日起算。指定公布日数则省略 window，用 observations 填最近几次同日报价。外币面额各填 amounts，欧元原始报价本身不算换算目标。省略 requests，宿主按同一公布日换算，每日更新。无需预查或另算。指定中间价、盘中价、固定历史区间或其他来源时不用此口径。'
      : tools.some(tool => tool.name === 'public_data_query') && /美元(?:兑|对)人民币|USD\s*\/?\s*CNY/iu.test(request) ? '美元兑人民币日参考汇率：如果该口径满足需求和来源约束，直接调用 research_workbench_create 提交一张 type:"chart"、publicData:{"profile":"ecb-usd-cny"} 的面板，宿主用 public_data_query 的 ecb-fx 读取 USD 和 CNY、按同一公布日计算交叉汇率，在同一卡展示走势和明细并按日滚动刷新。一次提交即可；省略预查、脚本计算、逐行抄写和额外概览卡。只有用户需要中间价、盘中价格或指定其他来源时才另查对应口径。' : '',
    hasTushare ? 'Tushare 适用于其目录覆盖的国内行情、财报、基金及 ETF 数据。接口已知就直接查询；覆盖不确定时，使用准确接口名或简短关键词查一次目录。空的精确匹配表示客户端目录未收录该接口，业务调用才会返回权限结果。切换到适用且已授权的来源，仅补查缺项。' : '',
    datapro ? '火山方舟专业数据集（' + datapro.name + '）适用于其覆盖的行情和金融数据。写清市场、证券或合约代码、字段和时间区间，以返回的实际记录核验覆盖与交易日。' : '',
    futures && datapro ? '期货先确定交易所、目标交易日仍在市的合约和所需字段，主力身份须由来源证实。来源约束允许时，用具体代码和已收盘交易日向火山专业数据查询。未指定合约时先从获准的来源核实合约清单及月份。用返回的代码、交易日、逐行行情和覆盖信息核对结果。未识别标的先纠正代码，全空指标及仅有标识的条目按缺失处理，部分有效记录继续复用。' : '',
    webSearch ? '新闻、市场事件、公告或公开原文用 web_search（登录且可用时优先走豆包搜索），关键词简短明确。已给出原链接或已有命中时直接读取相关正文。只有结构化来源无法覆盖所需数值时，才用可核验的公开正文补足。' : '',
    '不要用网页阅读器试探原始报价、K线或 JSONP 接口。不要为已取得的数据重新发现接口或搜索。'
  ].filter(Boolean).join('')
}
