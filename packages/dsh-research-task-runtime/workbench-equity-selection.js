import {watchlistSelectionRequest} from './workbench-library.js'

// Scope one explicitly linked daily chart. Ambiguous windows, other markets,
// fixed studies and alternate sources keep the general planning flow.
export function equitySelectionScope(text){
 if(!watchlistSelectionRequest(text)||!/(?:自选股|个股|股票|[沪深]市|A股)/iu.test(text)||
    !/(?:日\s*K|日线|K\s*线)/iu.test(text)||
    /(?:复权|分时|分钟|小时|周\s*[K线]|月\s*[K线]|逐笔|叠加|同图|折线|均线|技术指标|RSI|BOLL|KDJ|MACD|指定|来源|固定|快照|指数|港股|美股|北交所|ETF|基金|期货|加密|报价源|腾讯|新浪|[A-Z]{3,}\b)/iu.test(text))return
 const windows=[...text.matchAll(/(?:近|过去的?|最近|前)\s*(\d+|[一二两三四五六七八九十]+)\s*(?:个\s*)?(交易日|自然日|日|天|周|月|年)/gu)]
 if(windows.length!==1||windows[0][2]!=='交易日')return
 const bars=Number(windows[0][1])
 if(!Number.isInteger(bars)||bars<1||bars>320)return
 return {bars,window:windows[0][0]}
}

// Recovery here means the first later close at or above this peak.
// A rebound, break-even on an investment or a projected date needs
// a different calculation. Leave the remaining words to the planner.
const closeRecovery=/(?:最近一次|这次|目前|现在|到现在)?(?:是否|有没有|哪天|哪一天|何时|什么时候)(?:已经|已|首次)?(?:修复(?:了|完成)?|(?:回到|恢复至|恢复到)(?:前高|峰值))|(?:首次)?修复(?:日期|日|了吗|了没有)/u
const closingSchedule=/(?:(?:每天|每日|每个?交易日)(?:收盘后|盘后)?|(?:收盘后|盘后)(?:每天|每日|每个?交易日)?)(?:再)?(?:自动)?(?:更新|刷新)(?:一次)?/u

// A price drawdown uses an earlier closing peak and a later close.
// Intraday highs, adjusted series, funds and calendar windows have
// different denominators. Leave them on the ordinary source path.
export function closeWindow(text){
 if(typeof text!=='string'||text.length>370||!/股票|个股|日线|日\s*K|K\s*线|行情|股价|收盘(?:价|回撤)/iu.test(text)||
    !/(?:最大|最深|最大幅度|区间|收盘价?)的?回撤|(?:最高|峰值).{0,8}收盘.{0,12}(?:之后|随后|后来|后面|后续).{0,8}(?:最低|谷底).{0,10}(?:最多|最大|跌幅|跌多少)/u.test(text))return
 const original=text.replace(/\s+/gu,'').replaceAll('不复权','')
 const afterClose=closingSchedule.test(original)
 const compact=original.replace(closingSchedule,'').replace(closeRecovery,'')
 if(/复权|分时|分钟|小时|周[K线]|月[K线]|历史|实时|即时|秒级|每秒|刷新频率|来源为|来自|截[止至]|指定|限定|快照|均线|指数|基金|期货|港股|美股|北交所|加密|成交额|换手率|资金|波动率|收益率|技术指标|总回报|分红|公告|财报|市盈率|市值|逐笔|连续跌|盘中|每周|每月|预警|策略|基准|对照|对比|比较|叠加|多个|分别|榜单|最多跌了几天|另[加做看]|新增|下载|年报|亏损金额|推送|回本|修复|恢复|反弹|次大|第二大|时长|耗时|耗了|用了几天|持续(?:多少|时间|多久|天数)|仓位|亏了|回报|跌了多久|持有|盈亏|[a-z]{3,}|(?:^|\D)(?:19|20)\d\d(?!\d)/iu.test(compact)||
    /(?:不要|无需|不需要|禁止|不必|不能|排除|别|不用|不看|不想|不计算)|(?:从|按|用)最高价|(?:到|按|用)最低价|单日(?:最大|跌幅)|从开盘|高低价|影线|昨收|静态|一次性|只看一次|暂停更新|仅手动|关闭(?:自动)?(?:更新|刷新)|停牌|目标价/u.test(compact))return
 const spans=[...compact.matchAll(/(?:最近|近|过去的?|前)(\d{1,4}|[一二两三四五六七八九十百零]+)个?(交易日|自然日|天|日|周|月|年)/gu)]
 if(spans.length!==1||spans[0][2]!=='交易日'||(compact.match(/交易日/gu)?.length??0)>1)return
 const raw=spans[0][1].replaceAll('两','二')
 const cn=/^(?:([一二三])百)?(?:([一二三四五六七八九]?)十([一二三四五六七八九])?|(零?)([一二三四五六七八九]))?$/u.exec(raw)
 const digit=c=>c?'零一二三四五六七八九'.indexOf(c):0
 if(cn?.[5]&&Boolean(cn[1])!==Boolean(cn[4]))return
 const bars=cn?digit(cn[1])*100+(cn[2]===undefined?0:(digit(cn[2])||1)*10)+digit(cn[3]||cn[5]):Number(raw)
 if(!Number.isInteger(bars)||bars<2||bars>320)return
 return {bars,window:'近'+bars+'个交易日',afterClose}
}

// Matching the instrument is sufficient to offer a chart. Restrict the
// next call to creation only if the request contains no other deliverable,
// interval, data field, interaction or layout. Unknown words keep the
// complete planner, including the source catalogue.
export function closeStudyOnly(text,symbol){
 if(!symbol?.name||!symbol.code||!closeWindow(text))return false
 const words=text.normalize('NFKC').replace(/\s/gu,'')
  .replaceAll(symbol.name,'').replaceAll(symbol.code,'')
  .replace(closingSchedule,' ').replace(closeRecovery,' ')
  .replace(/(?:最近|近|过去的?|前)(?:\d{1,4}|[一二两三四五六七八九十百零]+)个?交易日/u,'')
 const vocabulary=[
  // These phrases describe the native closing line and its rolling window.
  // Keep units, explicit schedules and separate chart requests unmatched.
  /(?:用|使用|根据|按)腾讯(?:行情|财经)|(?:做|搭)一下|按收盘价?计算/gu,
  /(?:长期|持续)(?=观察|跟踪|追踪|盯)|(?:自动|持续|会)(?:更新|刷新)|收盘价?(?:走势|曲线|折线)图?|这段时间(?:内|里)|前高|核对|就好/gu,
  /研究(?:应用|工作台|看板)|工作台|看板|个股|股票|行情|跟踪|追踪|观察|每天打开|明天|下次|再打开|打开|继续|还能|也要|也能|随时|滚动/gu,
  /日K线?|日线|K线|不复权|开高低收|开盘价?|收盘价?|成交量|量价|股价|原数(?:据)?|明细|当日|当天|每日|逐日/giu,
  /最大幅度|最大|最深|区间|回撤|峰值|谷底|峰谷|高点|低点|最高|最低|之后|随后|后来|后面|后续|这段|这期间|最多|跌幅|跌了?|百分比|多少|日期|哪两天|哪天|哪一天/gu,
  /点选|点击|选中|选择|任意|任一|一天|某天|联动|查看|查询|显示|展示|标注|标出|算出|计算/gu,
  /麻烦|帮我|给我|请|我想|想要|希望|需要|加上|以及|可以|看看?|做个?|建个?|创建|生成|搭个?|一个|一张|[我想要盯查把的能从到和与及是为在里这也找有再下]/gu,
  /[,.。!?、:;()]/gu
 ]
 // Preserve boundaries during removal, so separate words cannot
 // accidentally combine to produce an allowed term.
 return vocabulary.reduce((s,pattern)=>s.replace(pattern,' '),words).trim()===''
}

// Use only the identities from one complete, host-observed response. Never
// persist the model's guesses, a historical price or a foreign key to a
// prior turn. Name-only aliases and partial results need ordinary resolution.
export function observedEquities(text,observed){
 const readings=observed?.filter(entry=>entry.tool==='public_data_query'&&entry.args?.source==='tencent-quotes')
 if(readings?.length!==1)return
 const {args,response}=readings[0]
 if(args.operation!=='query'||response?.sourceId!=='tencent-quotes'||!Array.isArray(response.records)||response.missingSymbols?.length)return
 let requested
 try{requested=JSON.parse(args.parameters_json).symbols}catch{return}
 if(!Array.isArray(requested)||!requested.length||requested.length>12||requested.length!==response.records.length||
    new Set(requested).size!==requested.length)return
 const symbols=[],compact=text.normalize('NFKC').replace(/\s/gu,'')
 for(const symbol of requested){
  if(typeof symbol!=='string'||!/^(?:sh6|sz[03])\d{5}$/u.test(symbol))return
  const row=response.records.find(item=>item?.symbol===symbol)
  if(!row||row.code!==symbol.slice(2)||row.currency!=='CNY'||!Number.isFinite(row.price)||row.price<=0||
     typeof row.name!=='string'||!/^[\p{Script=Han}A-Za-zＡ-Ｚａ-ｚ０-９\d* -]{2,24}$/u.test(row.name))return
  const name=row.name.replace(/[Ａ-Ｚａ-ｚ０-９]/gu,c=>c.normalize('NFKC')).replace(/\s/gu,'')
  if(name.length<2||!compact.includes(name)&&!new RegExp('(?<![0-9])'+row.code+'(?![0-9])').test(text))return
  symbols.push({market:symbol.slice(0,2).toUpperCase(),code:row.code,name})
 }
 // Parenthesized identifiers must agree with the adjacent issuer, even
 // if the two names and both codes appear elsewhere in the same list.
 const byName=[...symbols].sort((a,b)=>b.name.length-a.name.length)
 for(const m of compact.matchAll(/\(([036]\d{5})\)/gu)){
  const prefix=compact.slice(0,m.index)
  const issuer=byName.find(s=>prefix.endsWith(s.name))
  if(issuer&&issuer.code!==m[1])return
 }
 // A ticker explicitly supplied by the user must not disappear from the pair.
 if([...text.matchAll(/(?<!\d)([036]\d{5})(?!\d)/gu)].some(m=>!symbols.some(s=>s.code===m[1])))return
 // If an unresolved neighbor remains in a named enumeration, do not turn
 // a successful subset into a complete list. A normal source lookup can
 // still confirm abbreviations, renames and mixed markets.
 let unverified=compact
 for(const {name,code} of byName)unverified=unverified.replaceAll(name+'('+code+')',name)
 for(const {name,code} of byName)unverified=unverified.replaceAll(name,'\u0001').replaceAll(code,'\u0001')
 if(/(?:\u0001[、和及与/][^\u0001]|[^\u0001][、和及与/]\u0001)/u.test(unverified))return
 return symbols
}
