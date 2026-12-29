import { priceRequestContent } from './workbench-tabs.js'
import { incomeWindow } from './workbench-income-scope.js'
import { panelTimeScope, orderedPricePages, priceMinuteScope, marketHoursRequested } from './workbench-refresh-scope.js'
import { priceRankingText, priceReference, publishedPriceRank } from './workbench-price-reference.js'

// Only an explicit board page pair may bind a later "these companies".
// Keep in-card navigation and requests for additional pages with the planner.
function boardPages(text){
 const numbered=[...text.matchAll(/第\s*([一二三四五六七八九十\d]+)\s*(?:个\s*)?(?:页签|标签页|页面?|分屏)\s*[:、]?\s*/gu)]
 if(numbered.length){
  if(numbered.length===2&&['一','1'].includes(numbered[0][1])&&['二','2'].includes(numbered[1][1])&&
     !/(?:另|还有|再加|多加)(?:外)?一(?:个)?页/u.test(text))return numbered
  return
 }
 // A two-page heading supplies the noun in “第一个…第二个…”.
 // Only count boundary markers, never an ordinal inside a quote or metric.
 const first=text.match(/^[^,。;:!\n]{0,44}?(?:两|二|2)\s*个?\s*(?:研究)?(?:工作台|看板)?\s*(?:页签|标签页|页面)\s*[,。;:\n]/u)
 if(first&&!/组件(?:里|内)|卡片(?:里|内)|再加|还有|另外|外加|第三|第3/u.test(text)){
  const markers=[...text.matchAll(/(?:^|[,。;:\n])\s*第\s*([一二三四五六七八九十\d]+)\s*个\s*[:、]?\s*/gu)]
  if(markers.length===2&&markers[0].index===first[0].length-1&&
     ['一','1'].includes(markers[0][1])&&['二','2'].includes(markers[1][1]))return markers
 }
 const pair=[...text.matchAll(/(?:^|[,。;:])\s*((?:另(?:外)?)?一(?:个)?页面?)\s*[:、]?\s*/gu)]
 if(pair.length===2&&!pair[0][1].startsWith('另')&&pair[1][1].startsWith('另')&&
    /工作台|研究看板/u.test(text.slice(0,pair[0].index))&&!/页签|标签页|组件内|另外加|还有一页|第三/u.test(text))return pair
}

// Do not use the number of tool calls to resolve "the three companies".
// Only a same-turn, validated quote list of exactly that size qualifies.
const companyGroup=/(?:上述|前述|上面|这)\s*([两二三四234])\s*家(?:公司|企业)?/u
const groupSize=token=>({两:2,二:2,三:3,四:4})[token]??Number(token)
export function reportGroupSize(statements){
 const group=companyGroup.exec(statements)
 if(group)return groupSize(group[1])
}
export function expandReportGroup(statements,symbols,priceIndex){
 const group=companyGroup.exec(statements)
 if(!group)return statements
 const count=groupSize(group[1])
 if(priceIndex!==0||symbols?.length!==count||new Set(symbols.map(s=>s.name)).size!==count||
    symbols.some(s=>statements.includes(s.name)||statements.includes(s.code))||
    companyGroup.test(statements.slice(group.index+group[0].length)))return
 return statements.replace(group[0],symbols.map(s=>s.name).join('、'))
}

// A snapshot comparison has no implicit trading clock. A live, named
// watch list can show the provider's percent and original CNY amount
// together without introducing a new price denominator or liquidity rank.
export function turnoverReading(text){
 return typeof text==='string'&&/(?:最新价|现价|当前价)/u.test(text)&&/涨跌幅/u.test(text)&&/成交额/u.test(text)&&
  !/(?:昨日|昨天|平均|日均|占比|排行|排序|排名|变化|增加|增长|降幅|基准|相对|相比|对照昨收|上一|环比|同比|高到低|低到高|不要|不需要|无需|不显示|不看|去掉|排除|除外|历史|分时|按天|均价|资金流|交易额|大单|单笔|主动买|成交时间|成交时刻)/u.test(text)
}
const currentReading=text=>priceReference(text)||turnoverReading(text)

// Top and bottom are placement within one page. A cadence given after
// both sections belongs to the named live series, never the filing table.
// Keep every other word for the ordinary identity, time and subject checks.
function stackedSections(text){
 if(/页签|标签页|第.{1,3}(?:行|层|屏|页)|左右|中间|左[边侧]|右[边侧]|分[页屏栏]|各一页|不同页|两页|上下颠倒/u.test(text))return
 const marks=[...text.matchAll(/(?:^|[,;。:\n])\s*(上[面方边]|下[面方边]|[上下]半(?:部分|区)|顶部|底部|先看)\s*[:、]?\s*/gu)]
 if(marks.length!==2||!/^(?:[上顶]|先看)/u.test(marks[0][1])||!/^[下底]/u.test(marks[1][1]))return
 const [top,bottom]=marks
 const common=text.slice(0,top.index).trim()
  .replace(/^(?:我想要?|请|帮我|给我)?(?:做|建|搭|创建|生成)?(?:一?个)?(?:能?每[天日](?:都)?打开看的?)?(?:(?:汽车|家电|医药|消费|制造|新能源|半导体)行业)?(?:研究)?(?:工作台|看板)(?:[,。:;]|$)/u,'')
  .replace(/(?:放|排)?[在到]?同一页(?:里|上)?$/u,'')
 const blocks=[text.slice(top.index+top[0].length,bottom.index),text.slice(bottom.index+bottom[0].length)]
 const priceIndex=blocks.findIndex(currentReading)
 if(priceIndex<0)return
 const quote=blocks[priceIndex],reports=blocks[1-priceIndex]
 const update=[]
 const statements=reports.replace(/^单列(?=这|上述|前述|上面)/u,'').replace(/(?:^|[,;。\n])\s*((?:行情|股价|报价)(?:每分钟|实时)?(?:自动|持续|自己)?(?:更新|刷新))(?=[,;。\n]|$)/gu,
  (_,clause)=>{update.push(clause);return '。'})
  .replace(/(比较|对照|对比)([两二三四234]家)(?=\s*(?:公司|企业|(?:19|20)\d{2}))/u,'$1这$2')
  .replace(/年报(?:就)?用当时披露的(?:数字|数据)(?:,\s*(?:不用|无需|不必)重复拉取)?(?=$|[。;,\n])/gu,'年报固定')
  .replace(/[。;,\n]{2,}/gu,'。').trim()
 const prices=[common,quote,...update].filter(Boolean).join('。')
 if(!incomeWindow(statements)?.compare)return
 return scopedSections(text,prices,statements,priceIndex,true)
}

function scopedSections(text,prices,statements,priceIndex,stacked=false){
 if(priceIndex===1&&companyGroup.test(statements))return
 if(!currentReading(prices)||panelTimeScope(prices,'当日行情')!=='tracking'||
    panelTimeScope(text,'当日行情')!=='tracking'||panelTimeScope(statements,'年报原表')!=='fixed')return
 return {prices,statements,priceIndex,...(stacked&&{stacked:true})}
}

// A single enumerated watchlist before both page instructions applies
// to both. Keep every name for the ordinary quote and filing checks;
// never substitute an observed company for an unresolved name.
function commonWatchlist(text){
 const pages=orderedPricePages(text)
 if(!pages)return
 const head=pages.prefix.replace(/\s/gu,'')
 const match=/^(?:我想|想|请|给我|帮我)?(?:搭建|创建|新建|建|做|搭)?一?个?(?:(?:汽车|家电|医药|消费|制造|新能源|半导体)行业)?(?:研究)?(?:看板|工作台)[,。:;](?:关注|跟踪|看|观察)?([\p{Script=Han}\d]{2,10}(?:、[\p{Script=Han}\d]{2,10}){1,3})[,。;](?:分成|分为|分|做)?[两二2](?:个)?(?:页签|页面?)$/u.exec(head)
 if(!match)return
 const names=match[1].split('、')
 if(new Set(names).size!==names.length||names.some(s=>/等|其他|还有|包括|全部|只看|别|不|排除/u.test(s)))return
 const prices=match[1]+'。'+pages.prices
 const statements=match[1]+'。'+pages.statements
 if(!incomeWindow(statements)?.compare)return
 const scoped=scopedSections(text,prices,statements,0)
 if(scoped)return {...scoped,sharedCount:names.length}
}

// “另开一页” can supply the second boundary without a numbered
// first page. Require an explicit title, a complete enumerated list
// and an unambiguous reference back to it. All names, quantities and
// fields must still be checked against the signed-in turn's results.
function nextPage(text){
 const split=text.split(/[,。;\n]\s*(?:另(?:外)?|再)(?:开|用|加|做)(?:一|1)(?:个)?页(?:签|面)?\s*[:、]?\s*/u)
 if(split.length!==2||/第\s*[一二三\d]|组件(?:里|内)|卡片(?:里|内)|还有一页|再加一张/u.test(text))return
 const prices=split[0].replace(/^(?:请|帮我|麻烦|我想|希望)?(?:给|为)?(?:工程机械|汽车|家电|消费|半导体|新能源|医药|电池|光伏|风电|制造业|白酒)?(?:行业)?(?:做|搭|建|创建|生成)一?个(?:研究)?(?:看板|工作台)[,。;:]\s*/u,'')
 const list=/^(?:跟踪|盯住|持续观察|追踪|关注)([\p{Script=Han}\d]{2,10}(?:、[\p{Script=Han}\d]{2,10}){1,3})的盘中(?:行情|表现)(?=[,。;])/u.exec(prices)
 if(!list||!/(?:上述|前述|这|上面)\s*(?:几|[两二三四234])\s*家/u.test(split[1]))return
 const names=list[1].split('、')
 if(new Set(names).size!==names.length||names.some(s=>/其他|等|别的|以及|还有|别看|排除|全部/u.test(s)))return
 const statements=split[1].replace(/(上述|前述|这|上面)\s*几家(?=公司|企业)/u,(_,ref)=>ref+names.length+'家')
 if(reportGroupSize(statements)!==names.length||!incomeWindow(statements)?.compare)return
 return scopedSections(text,prices,statements,0)
}

// A watchlist in the heading can apply to a named price page and a
// following annual review. Keep every identifier in the price request.
// Defer issuer matching to the current quote receipt, including name/code
// pairs. A bare count is meaningful only immediately before a report range.
function namedPages(text){
 const sections=text.split(/[,。;:\n]\s*(?:另(?:外)?一(?:个)?页(?:面|签)?|(?:年报|财报)页(?:面|签)?)\s*[:、]?\s*/u)
 if(sections.length!==2||/组件[内里]|卡片[内里]|第\s*[一二三四五\d]\s*页|再加|另加|还有一页/u.test(text))return
 const parts=sections[0].split(/[,。;:\n]\s*(?:盘中)?(?:行情|股价|报价)页(?:面|签)?\s*[:、]?\s*/u)
 if(parts.length!==2)return
 const head=parts[0].replace(/\s/gu,'')
 const subjects=head.replace(/^(?:请|给我|帮我|我想|想要)?(?:建|做|搭|创建|新建|生成)一?个?(?:(?:汽车|消费电子|电子|半导体|家电|芯片|新能源|光伏|消费|制造|医药)(?:行业|产业链|供应链)?)?(?:研究)?(?:工作台|看板)[,。;:](?:关注|跟踪|放一起看|一起看|看|观察)?/u,'')
 if(subjects===head)return
 const names=subjects.split('、')
 if(names.length<2||names.length>4||new Set(names).size!==names.length||
    names.some(s=>!/^[\p{Script=Han}A-Za-z\d]{2,12}(?:\([036]\d{5}\))?$/u.test(s)||
     /排除|别看|等|其他|全部|还有|不要|只看|剔除/u.test(s)))return
 const statements=sections[1].replace(/^单独(?=复盘|回顾|比较|看)/u,'')
  .replace(/^(复盘|回顾|比较|看)([两二三四234]家)(?=\s*(?:公司|企业)?\s*(?:19|20)\d{2})/u,'$1这$2')
 if(reportGroupSize(statements)!==names.length||!incomeWindow(statements)?.compare)return
 const prices=subjects+'。行情'+parts[1]
 const scoped=scopedSections(text,prices,statements,0)
 if(scoped)return {...scoped,sharedCount:names.length}
}

// This qualifies the age of a report set, not the choice of a provider.
// Exact matching keeps any mandated issuer, document or vendor intact.
export function fiscalSnapshot(text){
 return typeof text==='string'&&text.length<=500?text.replace(/(?:财务|财报|年报)(?:这块|这部分|部分)?只用(?:本次|这次)(?:查到|查得|取得)的年报(?=[,，。;；]|$)/u,'年报固定'):text
}

// A current list and a later fiscal review need not be named "pages".
// Require the count, the closed period and an explicit time rule on each
// side. A sector heading never supplies or replaces the issuer list.
function marketAndReports(text){
 if(/标签页|页签|第.{1,3}页|[左右上下]半|[左右上下]面|(?:左|右)侧|分屏|分栏|切换页面|页面|(?:上|下)方|来源限定|报告原文/u.test(text))return
 const parts=text.split(/[。;\n]\s*(?:再|然后|另外|接着)?(?=(?:对比|比较|对照|回顾|复盘)(?:这|上述|前述)?[两二三四234]家)/u)
 if(parts.length!==2)return
 const raw=parts[0].replace(/^(?:请|给我|帮我|我想|想要)?(?:在研究(?:里|应用|看板)?)?(?:新建|做|建|搭|创建|生成)一?个?(?:(?:汽车|家电|消费电子|消费|制造|新能源|医药|食品|快递|物流|科技|半导体|光伏)(?:行业|同行|企业)?)?(?:研究)?(?:工作台|看板)[。,:;]\s*/u,'')
 if(!marketHoursRequested(raw)||!/(?:和|与|、)/u.test(raw))return
 const prices=priceMinuteScope(raw,true).replace(/最新成交价(?=[、和与及,])/gu,'最新价')
   .replace(/成交额放(?:在|到)?一起(?=[,。;]|$)/u,'成交额')
 if(!turnoverReading(prices))return
 const statements=parts[1].replace(/^(比较|对比|对照|复盘|回顾)(?:这|上述|前述)?([两二三四234]家)(?:公司|企业)?(?:已(?:经)?披露的)?(?=\s*(?:19|20)\d{2})/u,'$1这$2公司')
   .replace(/(?:写清|标明|注明)(?:数据)?(?:来源|出处)(?=[,。;]|$)/u,'来源')
   .replace(/,列(?:出)?(?=(?:营业收入|营收|归母净利))/u,',')
 if(!reportGroupSize(statements)||!incomeWindow(statements)?.compare||
    !/(?:固定|快照|保持不变|(?:不要|不用|无需|不)(?:自动|滚动)?(?:更新|刷新))/u.test(statements))return
 return scopedSections(prices+'。'+statements,prices,statements,0,true)
}

export function financialPageScope(raw){
 if(typeof raw!=='string'||raw.length>500)return
 const text=fiscalSnapshot(raw.normalize('NFKC'))
 const common=commonWatchlist(text)??namedPages(text)
 if(common)return common
 const labels=boardPages(text)
 if(!labels)return nextPage(text)??stackedSections(text)??marketAndReports(text)
 let prefix=text.slice(0,labels[0].index).replace(/\s/gu,'')
 // A positive request to follow current performance applies only to
 // the price page. Never infer tracking merely from today's quote.
 const follow=/^(?:我想看|我关注|想看|想要)?(?:沪深|A股)(?:家电|消费|汽车|医药|制造业|行业|上市)?(?:公司|企业|股)?的?(?:行情)?(?:跟踪|追踪|持续观察)(?:与|和|及)(?:过往|历史)(?:表现|业绩|年报)[,。;:]/iu.exec(prefix)
 if(follow)prefix=prefix.slice(follow[0].length)
 while(prefix){
  const token=/^(?:研究应用|研究看板|研究|里|上|请|帮我|给我|我想|想|我要|做|建|新建|创建|搭|生成|一个|个|[两二2]|分成|分|按|工作台|看板|页签|标签页|页面|页|[,。:;、])/u.exec(prefix)
  if(!token)return
  prefix=prefix.slice(token[0].length)
 }
 const parts=labels.map((m,i)=>text.slice(m.index+m[0].length,labels[i+1]?.index).trim())
 const reportIndex=parts.findIndex(t=>incomeWindow(t)?.compare)
 if(reportIndex<0)return
 const priceIndex=1-reportIndex,statements=parts[reportIndex]
 const prices=(follow?'跟踪':'')+parts[priceIndex]
 return scopedSections(text,prices,statements,priceIndex)
}

// Narrow tool selection only if every named subject and every requested
// operation fit the native view. Unknown words (e.g. a calendar, extra
// exchange, fund, sector or metric) must leave the general tools available.
export function coversCurrentPrices(raw,symbols){
 if(!symbols?.length||raw.length>350)return false
 let text=priceRankingText(priceRequestContent(raw))
 if(turnoverReading(text)){
  text=text.replace(/(?:这|上述|以上)?([两二三四五六七八九十]|[1-9]\d?)只(?=股票|个股|证券)/gu,
   (phrase,n)=>symbols.length===(n==='两'?2:Number(n)||'〇一二三四五六七八九十'.indexOf(n))?'':phrase)
   .replace(/(?:成交额(?:[(]元[)])?|成交量(?:[(]手[)])?|涨跌额)(?=和|与|及|、|[,。;!]|$)/gu,'')
  text=priceMinuteScope(text)
 }
 if(publishedPriceRank(text)){
  // Industry is a caption for the verified list, not an invitation
  // to replace it by a sector index or to discover more constituents.
  if(symbols.every(s=>s.name?.endsWith('银行')))text=text.replace(/银行股(?=盘面|盘中|对照|对比)/gu,'')
  text=text.replace(/盘面(?=(?:比较|对照|对比)?(?:看板|工作台|表))/gu,'盘中行情')
   .replace(/放(?:在|到)?一起(?=$|[,。;!]|看)/gu,'')
   .replace(/(?:点击|点开|点|选中)(?:任意)?一行(?=(?:要)?(?:能|可以)?(?:看|查|核对))/gu,'点开')
   .replace(/(?:按|根据)(?:行情|当日|实时|今日|盘中)?涨跌幅(?:看(?:谁|哪[家只])最强|降序(?:排列|排序)?|(?:由高到低|从高到低)(?:排[序名列]?)?)/gu,'按涨跌幅排序')
   .replace(/最后(?:一次|一笔)?(?=报价(?:时间|时刻))/gu,'')
   .replace(/(?:成交量(?:[(]手[)])?|涨跌额)(?=和|与|及|、|[,。;!]|$)/gu,'')
 }
 if(symbols.every(s=>s.name?.endsWith('银行')))text=text.replace(/银行股(?=研究|观察|看板|行情|工作台)/gu,'')
 // A title can label a watch page for an explicit list. Keep an
 // unresolved company, a sector-wide screen or a schedule restriction
 // outside the direct creation path.
 text=text.replace(/(?:消费|白酒|医药|家电|汽车|科技|新能源|半导体|金融|银行)股(?=(?:研究|观察|盯盘)?(?:看板|工作台))/gu,'')
  .replace(/^(?:我想|我要|希望|请|麻烦)?(?:在研究(?:应用)?[里中内])?(?:给我|帮我)?(?:做|建|创建|生成)一?[个张份](?:能看盘的|盘中|看盘)?(?:股票|个股|A股|(?:消费|白酒|医药|家电|汽车|科技|新能源|半导体|金融|银行)股)(?:对比|比较|对照)表(?=[,。:;])/u,'看板')
  .replace(/(?:动力电池|电池|汽车|消费电子|芯片|半导体|新能源|医药|光伏|风电|储能)产业链(?=(?:跟踪|盯盘)(?:看板|工作台)[,。:;])/gu,'')
  .replace(/休市(?:期间|时)?(?:就|仍|也)?(?:保留|显示)(?:最后一笔|最近一笔|最后一次)报价(?=[。.,;!]|$)/gu,'')
 text=text.replace(/^(跟踪)?打开(?:时|后)?就(?=看)/u,'$1').replace(/今[天日](?=相对|相比)/gu,'')
  .replace(/(反弹|回升|回落|回吐|下跌|上涨)得(?=最[多少深])/gu,'$1')
  .replace(/([涨跌]得)多(?=$|[。.,;?!])/gu,'$1最多')
 // A usage habit leaves the polling policy unchanged. Restricting the
 // schedule (e.g. refresh only during trading hours) is a separate task.
 text=text.replace(/交易时段(?:我|要|想|会|希望){0,3}(?:经常|长期|一直|持续|反复)(?:看|使用|用|关注|盯盘)(?=[。.,;!]|$)/gu,'')
 for(const s of [...symbols].sort((a,b)=>b.name.length-a.name.length)){
  text=text.replaceAll(s.name,' ').replace(new RegExp('(?<![0-9])'+s.code+'(?![0-9])','gu'),' ')
 }
 // A list verb must introduce a name or code already consumed above.
 text=text.replace(/([,。;:])(?:列上|放上|包含|列出|放入|展示|包括)(?= )/gu,'$1')
 // In a named list "这六家" is a check on the verified set, never
 // permission to take six arbitrary members of a sector or omit a name.
 text=text.replace(/这([两二三四五六七八九十]|[1-9]\d?)(?:家|只)(?=[,。;]|$)/gu,
  (phrase,n)=>symbols.length===(n==='两'?2:Number(n)||'〇一二三四五六七八九十'.indexOf(n))?'':phrase)
  .replace(/(^|[,。;])(?:交易时段|开市后)(?:请|需要|要)?(?:用|看|显示)最新(?:的)?(?:行情|报价)(?=[,。;]|$)/gu,'$1盘中行情')
  .replace(/(?:先|默认)按(?=(?:最新价|现价)?相对)/gu,'按')
  .replace(/(点开|点击)一行(?=(?:要)?能核对|查看|看)/gu,'$1')
  .replace(/原始(?:报价|行情)(?:也)?(?:留着|保留)(?=[,。;]|$)/gu,'原表')
  .replace(/(?:保留|附上|带上)?原始(?:报价|行情)(?=[,。;]|$)/gu,'原表')
 // A counted sector heading may describe the supplied list. Only
 // consume it when every named instrument was verified and the count fits.
 text=text.replace(/([两二三四234])家(?:汽车|消费电子|芯片|半导体|新能源|医药|光伏|风电|储能|家电|制造业|消费|白酒)(?:上市)?(?:公司|企业)(?=的?(?:盘中|股价|行情|现价|报价))/gu,
  (phrase,n)=>symbols.length===(({两:2,二:2,三:3,四:4})[n]??Number(n))?'':phrase)
  .replace(/比(?=今[天日]?开盘|今开|昨收)/gu,'相对')
  .replace(/(现价|最新价|当前价|股价)较(?=今[天日]?开盘|今开|开盘价|昨收)/gu,'$1相对')
  .replace(/点进去(?=核对|查看|查|看)/gu,'点开').replace(/具体(?=报价时间|行情时间)/gu,'')
  .replace(/随时(?=(?:能|可以)?(?:查看|核对|查|看))/gu,'')
  .replace(/(?:排好|排个序)(?=$|[,。;])/gu,'排序')
  .replace(/日内高低(?=和|与|及|[,。;:]|$)/gu,'高低价')
  .replace(/盘中表现(?=[,。;:]|$)/gu,'盘中行情')
  .replace(/(?:当[天日]|日内)?最高(?:价)?(?:和|与|、)?最低(?:价)?(?=和|与|及|[、,。;:]|$)/gu,'高低价')
  .replace(/最新(?:的)?(?:行情|报价)(?=时间|时刻)/gu,'报价')
  // The named stock list may end in “…的最新行情”. Only consume that
  // complete clause. An intraday series or another measure still needs
  // a separate source, even if the same stocks were already resolved.
  .replace(/最新(?:的)?(?:行情|报价)(?=$|[,。;!?])/gu,'盘中行情')
 const vocabulary=[
  /^[\s。.,:、;?！!()]+/u,
  /^(?:盘中行情|盘中|行情|现价|最新价|当前价|今开|昨收盘价|昨收|报价|股价|价格|原价|原数|原表|开盘以来|开盘价|日高|日低|开盘|最低价|最高价)/u,
  /^(?:各自|本交易日|当天|当日|今天|日内|最高点|最低点|高点|低点|高低价|回落|回吐|回调|反弹|回升|下跌|上涨|跌下来|涨上来|最深|百分比|百分率|哪只|平时|排一下)/u,
  /^(?:相对于|相对|相比|比较|对比|变化率|变化|变动率|变动|幅度|绝对值|涨跌幅|涨跌|涨幅|跌幅|跌得|涨得|最多|最大|最少|最小|谁|多少|哪家|名次|排名|排序|(?:从高到低|从低到高)(?:排[序名]?)?)/u,
  /^(?:想知道|我关注|一眼看出|一眼看到|希望|自动|自行|自己|刷新|更新|盯盘|盯住|盯|跟踪|追踪|关注|时间|时刻|核对|显示|查看|查|公司名|公司|点击|点一下|点开|点|切换|可选|选择)/u,
  /^(?:工作台|研究应用|看板|个股(?!票)|沪深|A股|股票|腾讯|研究里?|生成|做|搭|建|一个|个)/u,
  // The binding validates the actual interval separately. Consume the
  // complete phrase only so a reference to an intraday series cannot fit.
  /^每(?:分钟|隔?(?:\d+|[一二两三四五六七八九十]{1,3})分钟)(?:自动)?(?:更新|刷新)(?:一次)?/u,
  /^(?:用(?=百分[比率])|以及|并且|和|跟|与|或|及|按|从|到|的|能|可以|给我|帮我|请|看看|看|想要|想|要|我|就好|是|在|让|每分钟)/u
 ]
 while(text){
  const token=vocabulary.find(re=>re.test(text))?.exec(text)
  if(!token)return false
  text=text.slice(token[0].length)
 }
 return true
}
