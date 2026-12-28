// Require both a market-session qualifier and a repeating one-minute
// action. A one-off request or "within a minute" has no such cadence.
const minuteSession=/(?:开盘时(?:间|段)?|交易时(?:段|间)(?:内)?|盘中)[，,、\s]*(?:(?:按分钟|每隔?\s*(?:[一1]\s*)?分钟)\s*(?:自动)?(?:检查|更新|刷新|同步)(?:一次)?|[一1]\s*分钟\s*(?:自动)?(?:检查|更新|刷新?|同步)一[次遍回])/u
export function marketHoursRequested(text){
  if(typeof text!=='string'||!minuteSession.test(text))return false
  return !/(?:全天|全[天日]候|(?:休市|盘后|收盘后).{0,9}(?:也|继续)|不只|不限|24\s*小时|(?:别|不(?:要|用|必|需要)?|无需|禁止|非|取消|关闭|停止)(?:再|等|在|按|只在|仅在)?(?:开盘|交易时|盘中))/u.test(text)
}
export function priceMinuteScope(text,keepSession=false){
  return marketHoursRequested(text)?text.replace(minuteSession,keepSession?'交易时段每分钟更新':'每分钟更新'):text
}

export const fixedPeriod=/(?:^|[^\d])(?:19|20)\d{2}\s*(?:[-/.年]\d{1,2}|年|[Q季][1-4]|\d{4}(?!\d))|(?:固定|指定)(?:的)?(?:日期|区间|窗口|时点)|回测|复盘|历史快照|历史报告|(?:年报|季报|财务报告|研报|研究报告)(?!更新|监控)|\b(?:backtest|as of \d|historical snapshot|fixed (?:date|period))\b/iu
const staticOnly=/(?:只|仅)(?:要|用|需|使用|保留|显示|提供)?(?:一份|本次)?(?:静态|快照|已取得的资料|附件)|(?:禁止|不要|不许|不得|无需|不用)联网|(?:不|不要|无需|禁止|不用|不需要)(?:建立|启用)?(?:刷新绑定|刷新|更新)|\b(?:static only|snapshot only|offline only|do not refresh)\b/iu
export const scopeText=value=>typeof value==='string'?value.replace(/```[\s\S]*?```/gu,'').replace(/^\s*>.*$/gmu,''):''
const ongoing=/(?:实时|盯盘|盯(?:着|住)|监控|监测|跟踪|追踪|滚动|持续(?:查看|看|关注|观察|更新)|一直(?:看|关注)|(?:每(?:天|日|周|月)|日常|平时)(?:都)?(?:要)?(?:查看|看|关注|打开)|自动(?:刷新|更新)|定时更新|每\s*\d*\s*(?:分钟|小时|日|天|周|月)(?:自动)?(?:更新|刷新)|\b(?:live|monitor(?:ing)?|track(?:ing)?|rolling|daily watch|auto[- ]?refresh)\b)/iu
// Match an instruction at the start of a page clause. Do not search
// through a negation, a quoted idea or a one-off request to check a price.
const watch=/(?:^(?:\s*第\s*[一二12]\s*(?:个\s*)?(?:页签|标签页|页面?)\s*[:：、]?)?|工作台|看板|帮我|日常|平时|持续|需要|我想|请|用来|给我)(?:上|里|来|帮我)?\s*盯(?!一下|一眼|一会|一次|几分钟|不|了)(?=\s*[\p{L}\d])/u
const current=/(?:现价|当前|最新|现在|行情|当日|盘中|\b(?:current|latest|quotes?)\b)/iu
const stopped=/(?:不|不要|别|不用|不需要|禁止|无需|请勿|不必|关闭|取消|停止)(?:再|做|开启|使用|启用)?\s*(?:长期(?:用来)?)?(?:实时|盯|追踪|跟踪|(?:持续|自动|定时|周期|滚动)(?:刷新|更新)|监控|联网)|\b(?:offline|don't monitor|no live updates)\b/iu
const frozen=/(?:只|仅)(?:要|需要|保留|看|查看)?(?:一次|当时|[^\n，。；]{0,8}快照)|(?:定格|冻结|静态快照|固定快照|回顾|回看|固定复盘)|\b(?:historical review|one[- ]off|frozen snapshot)\b/iu
const parts=text=>text.split(/[，,。；;\n]|(?:另外|再放|另一块|同时|另做|但(?:是)?|而是)/u)
const offline=/(?:禁止|不要|不许|不得|无需|不用|不允许|不)联网|仅(?:基于|使用|用)附件|\b(?:offline|no network)\b/iu
const boardWide=/(?:整个|全部|所有|每张|整(?:台|个看板)|全局|整组)|\b(?:all panels|entire dashboard|whole board)\b/iu
const closed=text=>fixedPeriod.test(text)||frozen.test(text)

// A later visit to a rolling window calls for current figures. Reopening a
// saved report alone says nothing about whether the data should change.
const rolling=/(?:近|最近|过去|未来|接下来)的?\s*(?:\d+|[一二两三四五六七八九十百半几]+)\s*个?(?:小时|天|日|周|月|交易日)|盘中行情|\blast[- ](?:day|week|month)\b/iu
const revisit=/(?:之后|以后|后续|后面|回头|下[次周月]|明天|往后|每天|日后|过几天|隔几天)(?:我|还|也|会|想|要|能|再|可以|都|经常|反复|回来|打开|来|继续|随时){1,8}(?:复查|检查|查看|复核|看|查一下)/u
// A durable dashboard and a preserved report can both be kept for
// years. Only a moving window plus explicit repeated use implies polling.
const repeatUse=/随时(?:都)?(?:能|可以)打开(?:查)?看|长期(?:还|也|会|想|能|可以|反复|经常|随时|打开|用来){0,5}(?:查看|看|复查|观察|比较|使用|用(?=的|$|[。!?！？]))/u
const freshVisit=/(?:明天|下[次周月]|之后|以后|每天|再打开|下回).{0,18}(?:新数(?:据)?|(?:最新|当[天日])的?(?:数据|值|数字|报价|行情|结果))/u
const automatic=/(?:行情|数字|数据|看板|工作台|组件|价格|报价)(?:也|还|要|得|会|能|应该|可以){0,3}(?:自己|自行)(?:更新|刷新)|(?:会|能)(?:更新|刷新)的(?:研究|投研|数据|行情|天气)?(?:工作台|看板|组件)/u
const archived=/(?:手动|我自己)(?:点|按|去|操作)?(?:一下|才|再|来)?(?:刷新|更新)|(?:这份|这次|当时|今天的)(?:结果|样本|记录|留样)|留档|存档|留样|只留一份/u
const declined=/(?:不用|不要|不需(?:要)?|禁止|请勿|别|不许|不必|不能|无须|无需|不希望|不想|不打算|没打算|不会|不再).{0,12}(?:长期|自己|自行|刷新|更新|复查|再看|再查|回来|经常|随时|最新|新数)/u
function recurring(request,clauses){
 const eligible=clauses.filter(s=>!closed(s)&&!declined.test(s)&&!archived.test(s))
 if(eligible.some(s=>automatic.test(s)||/(?:按|每个?)(?:工作日|公布日|发布日)(?:收盘后)?(?:自动)?(?:更新|刷新)/u.test(s)))return true
 if(closed(request)||archived.test(request)||declined.test(request))return false
 return eligible.some(s=>freshVisit.test(s))||(eligible.some(s=>rolling.test(s))||/\bGitHub\b/iu.test(request)&&eligible.some(s=>/(?:上次|最近|最后|最新).{0,8}(?:推送|push|更新)|距今天|距今/iu.test(s)))&&
  eligible.some(s=>revisit.test(s)||repeatUse.test(s))
}

// In a two-page request, “这页” can close the fixed report page
// without disabling the preceding watch page. Resolve that reference
// only inside a bounded reporting period. A bare or board-wide ban stays.
export function orderedPricePages(raw){
 if(typeof raw!=='string'||raw.length>500)return
 const text=raw.normalize('NFKC')
 const marks=[...text.matchAll(/(?:^|[,。;:\n])\s*(第一|第二|前一?|后一?)\s*(?:页签|页面?)\s*[:、]?\s*/gu)]
 if(marks.length!==2||!/^(?:第一|前)/u.test(marks[0][1])||!/^(?:第二|后)/u.test(marks[1][1]))return
 const [a,b]=marks
 const prefix=text.slice(0,a.index).trim()
 if(!/(?:分成|分为|分|做)?[两二2](?:个)?(?:页签|页面?)$/u.test(prefix))return
 const prices=text.slice(a.index+a[0].length,b.index)
 const report=text.slice(b.index+b[0].length)
 if(!/盘中/u.test(prices)||closed(prices)||!/(?:年报|年度报告)/u.test(report)||
    !/(?:19|20)\d{2}\s*年?\s*(?:到|至|[-~—–])\s*(?:19|20)\d{2}/u.test(report)||
    /(?:另一|还有一|再加一|第[三四五\d])页|页签内|下页|上一页|前一页|行情|盘中|报价/u.test(report))return
 const statements=report.replace(/(^|[,。;\n])\s*(?:这个页面|本页|这页)(?=(?:别|不要|不用|无需|不必|不)(?:自动|定时)?(?:更新|刷新)(?:$|[,。;!\n]))/gu,'$1年报')
 return {prefix,prices,statements}
}

const intradayWatch=text=>!closed(text)&&!archived.test(text)&&!declined.test(text)&&parts(text).some(s=>
 /^\s*(?:交易时段|开市后)(?:请|需要|要)?(?:用|看|显示)最新(?:的)?(?:行情|报价)\s*$/u.test(s)||/盘中/u.test(text)&&
 /^\s*(?:我|能|可以|要|希望)?随时(?:能|可以)?(?:查看|核对|查|看)(?:到)?(?:开盘价|现价|报价|最新价|股价|盘中行情)/u.test(s))

// "只查一次" limits the whole request. Inside "每天只查一次"
// it limits the number of calls per day. A quoted title or a
// rejected snapshot must not supply the refresh policy.
function singleFetch(clause){
 const text=clause.replace(/(?:不要|不想|别|不需要|并非|不是)\s*(?:给我)?(?:仅|只)(?=(?:需|需要|要)?(?:查[询看]?|看|取|获取|读)?(?:这)?一次)/gu,'')
  .replace(/(?:每(?:天|日|次(?:打开)?|隔?(?:\d+|[一二两三四五六七八九十]+)?(?:个?小时|分钟))|一天)(?:都)?\s*(?:只|仅)?(?:查[询看]?|看|获取|取)一次(?:即可|就好|就行)?/gu,'')
 if(!/(?:不要|不必|不想|别|不用|不需要|并非|不是|拒绝|避免).{0,8}(?:一次|快照|取数)/u.test(text)&&
    /(?:只|仅)(?:需|需要|要|做|做个)?(?:(?:这次|本次)(?:取数|查询)|(?:一份|一个|这次的)?快照|一次性查询)|(?:做成|生成|保存为?|给我|保留)(?:一份|一个)?(?:固定|静态)快照/u.test(text))return true
 return /(?:只|仅)(?:需|需要|要)?(?:看|查看|取|读|查|获取|查询)?(?:这)?一次(?![性]|[以之]后)|仅此一次/u.test(text)||
  /^\s*(?:请|帮我|就|这次|只要|仅需|给我|保留|保存)*(?:(?:查[询看]?|获取|取|看)(?:这)?一次(?:即可|就行|就好|够了)|(?:本次|这次|固定|静态)的?快照(?:即可|就行|就好)?)\s*[!?！？]?\s*$/u.test(text)
}

// Scope time per card, before verifying the actual tool, identity and query.
// An authored live clause on another panel cannot reopen a dated query, and
// neither a generated card title nor a product default can override a ban.
export function panelTimeScope(original,local) {
 // A rejected snapshot must not veto an otherwise explicit rolling request.
 // It does not by itself authorize polling or change historical periods.
 const request=scopeText(original).replace(/(?:不要|别|不需要|不想要)(?:只给我?|只用|只显示|只保留|给我|做成)?(?:一次性|静态|固定)的?快照(?=$|[，。,:：;；!?！？\s])/gu,''), panel=scopeText(local)
 if(!request || offline.test(request) || staticOnly.test(panel)||closed(panel)||stopped.test(panel))return 'fixed'
 const directions=request.replace(/[“「][^”」]*[”」]/gu,'')
 const pages=directions===request?orderedPricePages(request):undefined
 const clauses=parts(pages?[pages.prefix,pages.prices,pages.statements].join('。'):directions)
 const denies=s=>staticOnly.test(s)||stopped.test(s)||singleFetch(s)
 // Scope a negative to a historical clause only if the user explicitly gave
 // both periods. A bare ban or board-wide prohibition remains authoritative.
 if(clauses.some(s=>denies(s)&&(boardWide.test(s)||!fixedPeriod.test(s)&&!/历史|复盘|回顾|回看/u.test(s))))return 'fixed'
 const tracks=intradayWatch(pages?.prices??directions)||recurring(directions,parts(directions))||clauses.some(s=>!closed(s)&&!denies(s)&&(ongoing.test(s)||watch.test(s)))
 if(closed(request)){
  if(!tracks||!(current.test(panel)||ongoing.test(panel)))return 'fixed'
  return 'tracking'
 }
 return tracks?'tracking':'unspecified'
}
