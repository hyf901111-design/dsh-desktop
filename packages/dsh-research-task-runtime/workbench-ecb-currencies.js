import {dailyRequest} from './workbench-daily-check.js'

// The ECB reference table is quoted in units per euro. The euro itself is
// the denominator, not another observation. Exclude CNY from the input list.
// https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
export const ecbLabels=Object.freeze({
 EUR:'欧元',USD:'美元',JPY:'日元',GBP:'英镑',HKD:'港元',CAD:'加拿大元',CHF:'瑞士法郎',AUD:'澳元',
 NZD:'新西兰元',SGD:'新加坡元',KRW:'韩元',MYR:'林吉特',THB:'泰铢',INR:'印度卢比',
 IDR:'印尼盾',PHP:'菲律宾比索',BRL:'巴西雷亚尔',MXN:'墨西哥比索',ILS:'以色列新谢克尔',
 CZK:'捷克克朗',DKK:'丹麦克朗',HUF:'匈牙利福林',PLN:'波兰兹罗提',RON:'罗马尼亚列伊',
 SEK:'瑞典克朗',ISK:'冰岛克朗',NOK:'挪威克朗',TRY:'土耳其里拉',ZAR:'南非兰特',
})
const names=new Map(Object.entries(ecbLabels).map(([code,label])=>[label,code]))
for(const [alias,code] of Object.entries({日圆:'JPY',美金:'USD',港币:'HKD',加元:'CAD',纽元:'NZD',澳币:'AUD',新币:'SGD',韩币:'KRW',
 马来西亚林吉特:'MYR',马来西亚令吉:'MYR',令吉:'MYR'}))
 names.set(alias,code)

export function validatedEcbAmounts(amounts){
 if(!Array.isArray(amounts)||!amounts.length||amounts.length>4||
    new Set(amounts.map(row=>row?.currency)).size!==amounts.length)
  throw Error('请提供 1 至 4 个不同的参考币种。')
 return amounts.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(key=>!['currency','amount'].includes(key))||
     typeof row.currency!=='string'||!Object.hasOwn(ecbLabels,row.currency)||!Number.isInteger(row.amount)||
     row.amount<1||row.amount>1000000)throw Error('换算金额仅支持欧洲央行公布的外币及 1 至 1000000 的整数单位。')
  return {currency:row.currency,amount:row.amount}
 })
}
export const ecbInputs=amounts=>[...amounts.map(a=>a.currency).filter(c=>c!=='EUR'),'CNY']

// A reference rate is suitable for a comparison over published dates,
// never for a bank quote or a trade. Require an explicit reference basis
// and a dated comparison before offering ECB as a source by default.
export function dailyReferenceRequest(text){
 if(typeof text!=='string')return false
 const q=text.normalize('NFKC').replace(/\s+/gu,'')
 // The whole date series has a single, fixed first fixing. A previous
 // day comparison or a rejected baseline needs separate planning.
 if(/(?:(?<!分)别|不要|不用|不必|不跟|不和|不与|并非|不是|不以|不拿|不按|不比)[^,。;!?]{0,8}(?:期初|起点|第一天|首日|首个公布日|月初)|(?:跟|和|与|较|比|相对)(?:昨天|昨日|前一[日天]|上(?:一)?个?公布日)/u.test(q))return false
 const first=/(?:相对|较|比)(?:于)?(?:区间)?(?:期初|起点|第一天|首日|首个公布日)|以(?:所选)?(?:区间)?(?:首日|第一天|期初|首个公布日)(?:作为|为|当作)(?:基准|基点|起点)/u
 const relative=/(?:跟|和|与|拿)(?:整[个段]|所选)?(?:区间)?(?:的)?(?:期初|第一天|首日|首个公布日)(?:的?(?:数据|价格|参考价|汇率))?(?:相?比较?|做比较|作比较)/u
 return /官方(?:公布的?|的)?参考(?:价|汇率)|欧洲(?:央行|中央银行)|ECB/iu.test(q)&&
  (first.test(q)||relative.test(q)||/(?:按|拿|用)(?:区间)?(?:首个公布日|第一天|首日|期初)(?:的?(?:汇率|报价|参考价))?(?:来)?(?:比较|对比|计算|算)(?:各币种)?(?:涨跌|涨幅|变化率)/u.test(q)||/(?:较|相比|比|相对)(?:于)?(?:本|这个)?月初|以(?:本|这个)?月初(?:的?首个公布日)?为基准/u.test(q))&&
  /涨跌|涨幅|涨[得的了]|升值|变动幅度|变化率/u.test(q)&&
  /(?:每天|每日|逐日|每个公布日|按日|各日).{0,5}(?:明细|记录|换算|折算|汇率|参考价)/u.test(q)&&
  !/实时|即期|现[钞汇]|盘中|牌价|中间价|离岸|点差|差价|交易价|成交价|买入|卖出|手续费|换汇费|每[个隔]?小时|时刻|每周|每月|每隔|分钟|不(?:需|必|用|要|再)?更新|快照|固定日期|仅这次|仅一次|手动/u.test(q)
}
export function allowEcbReference(text){
 if(/(?:欧洲央行|欧洲中央银行|\bECB\b)/iu.test(text))return true
 if(!dailyReferenceRequest(text)||
    /银行|中行|央行|海关|财政|人行|外管|外汇局|美联储|中国|国内|我国|大陆|CFETS|美国|按.{0,12}国家|各国|指定|财联社|路透|财经|来源于|以.{1,12}为准|来自|网站|官网|抓取|[A-Za-z]{4,}/iu.test(text))return false
 return /更新|日常|持续|滚动|每天(?:看|查|翻)|跟踪/u.test(text)
}

// Do not infer an amount for "100日元、英镑和欧元" or reverse a CNY budget.
// The general planner can handle free-form amounts or explicit cross pairs.
// Only keep a name when every amount has a different explicit label
// immediately before it. A sentence fragment is never a currency label.
function expenseLabel(before){
 const name=/(?:^|[。:，,;；、\n])\s*([\p{Script=Han}]{2,7}?)(?:需要|要|需|为|共|计)?\s*[:：]?$/u.exec(before)?.[1]
 if(name&&!/合计|分别|一共|每笔|折算|折合|换算|比较|预算|需要|前往|汇率|付给|支付|总共|总计|[我把用请和或将让算按看选是的要不这那]/u.test(name))return name
}

export function expenseReading(items){
 if(!Array.isArray(items)||items.length<2||items.length>4||
    items.some(v=>typeof v?.label!=='string'||!/^[\p{Script=Han}]{2,7}$/u.test(v.label)||
      typeof v.currency!=='string'||!Object.hasOwn(ecbLabels,v.currency)||
      !Number.isInteger(v.amount)||v.amount<1||v.amount>1000000)||
    new Set(items.map(v=>v.currency)).size!==items.length||new Set(items.map(v=>v.label)).size!==items.length)return {}
 return {expenses:Object.freeze(items.map(({currency,amount,label})=>Object.freeze({currency,amount,label})))}
}
export const namedExpenses=text=>expenseReading(collectAmounts(text.normalize('NFKC'),true,true))
export function namedEcbAmounts(text,unique=false){
 return collectAmounts(text,unique,false)
}
function collectAmounts(text,unique,annotate){
 if(!/(?:人民币|\bCNY\b)/iu.test(text)||
    /(?:人民币|CNY)\s*(?:可以?|能|大概|大约)?\s*(?:兑|换|购买|\/|对)|(?:\d|百|千|万)\s*(?:元|人民币|CNY)|(?:把|将|用)\s*(?:人民币|CNY)|(?:兑|换|对|\/)\s*(?!人民币|CNY)(?:美元|欧元|日元|英镑|[A-Z]{3})|排除|除了|剔除|不计|不要|不用|不含|不看|不要算|不包括|俄罗|卢布|台币|澳门元|越南盾|迪拉姆|比特币|韩圆|万元|百元|千元|元钱/iu.test(text))return
 if(/UTC/iu.test(text))text=dailyRequest(text)?.withoutTime??text
 const currencies=['(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])',...[...names.keys()].sort((a,b)=>b.length-a.length)]
 const terms=[...text.matchAll(new RegExp(currencies.join('|'),'giu'))]
 const found=new Map(),items=[]
 let explicit
 for(const term of terms){
  const currency=names.get(term[0])??term[0].toUpperCase()
  if(['ECB','CNY','RMB'].includes(currency))continue
  if(!Object.hasOwn(ecbLabels,currency))return
  const prefix=text.slice(0,term.index).trimEnd()
  // The source table is always quoted against EUR. A request to
  // audit that quote must not change the set of target amounts.
  if(currency==='EUR'&&/(?:核对|核实|查[阅看]?|保留|附上|显示|看)[^，,；;。\n]{0,36}原始(?:的)?$/u.test(prefix)&&
     /^\s*(?:报价|参考价|参考汇率)/u.test(text.slice(term.index+term[0].length)))continue
  // Expand only an unbroken number and a single Chinese multiplier.
  // Reject a fractional, signed, grouped or compound number as a unit.
  const match=/(\d+)(?:\s*([百千万]))?$/u.exec(prefix)
  const token=match?.[1]
  const before=prefix.slice(0,prefix.length-(match?.[0].length??0)).trimEnd()
  if(/[\d一二三四五六七八九十百千万亿两几半](?:\s*个)?$/u.test(before)||
     token&&(/(?:[+\-−.]|\d[,，])$/u.test(before)||token.startsWith('0')))return
  const multiple=match?.[2]
  const amount=token?Number(token)*(multiple?({百:100,千:1000,万:10000})[multiple]:1):1
  if(amount>1000000||explicit!==undefined&&explicit!==!!token||found.has(currency)&&(unique||found.get(currency)!==amount))return
  explicit=!!token
  found.set(currency,amount)
  if(annotate&&token)items.push({currency,amount,label:expenseLabel(before)})
 }
 if(!found.size||found.size>4)return
 return annotate?items:Array.from(found,([currency,amount])=>({currency,amount}))
}

// Compare the actual amounts, not the sizes of the exchange rates.
// An amount table and a combined budget answer different questions.
// Do not add alternative purchases, quotes or amounts with extra fees.
export function referenceSpending(raw,amounts){
 if(typeof raw!=='string'||!(amounts?.length>1)||!amounts.some(a=>a.amount>1))return
 // Opposite changes to the same payment ("多花或少花多少") are one
 // signed difference. Keep any other 或, including alternative amounts.
 // A board about expenses is distinct from an additional fee. Selecting
 // a calendar date does not make the purchases mutually exclusive.
 const q=(dailyRequest(raw)?.withoutTime??raw).normalize('NFKC').replace(/\s+/gu,'')
  .replace(/费用(?=的?(?:研究|汇率|支出|预算)?(?:看板|工作台))/gu,'开支')
  .replace(/选一(?=天|个(?:日期|公布日|报价日))/gu,'选')
  .replace(/(多|少)(花|付|支出|支付)了?(?:或者?|还是)(多|少)\2了?(?=多少|几元|多少钱|金额)/gu,
   (clause,before,verb,after)=>before===after?clause:before+verb+'和'+after+verb)
 // A recurring lookup can be stated as a use pattern rather than a
 // refresh command. Keep snapshots and one-off rate checks separate.
 const recurring=/(?:每天|每日|每个公布日)(?:都)?(?:能|可以|方便)?(?:查(?:询|看|阅)?|核对|打开看)(?:的|一次|[,。;!?]|$)/u.test(q)||
  /(?:按|跟随|随)(?:欧洲央行|欧洲中央银行|ECB)(?:每[天日]|每个工作日)(?:公布|发布)的?(?:参考汇率|参考价|报价)(?:自动)?(?:更新|刷新)/iu.test(q)
 if(/仅限|只查|一次性|只[需要]一次|只(?:看|用)今天|仅这次|只这次|不需要|不必|不想|不更新|不刷新|不联网|银行卖出|银行买入/u.test(q))return
 if(!/(?:欧洲央行|欧洲中央银行|ECB)/iu.test(q)||
    !/(?:(?:折合|折算|换算|兑换?)[为成]?|[折换][成为])(?:多少)?(?:人民币|CNY)/iu.test(q)||
    (!recurring&&!/(?:按|每)(?:个)?(?:公布日|发布日|工作日|日|天)(?:收盘后)?(?:自动)?(?:更新|刷新)|自动更新|滚动跟踪/u.test(q))||
    /(?:或者?|还是|二选一|任选|选一|备选|替代|分别单独|选最|哪种更|哪个更|更划算|换汇|对冲|转账|手续费|利息|本金|税|额外|费用|汇差|结汇|购汇|汇款|收款|收入|支出相抵|投资|外汇牌价|银行报价|交易价|收盘价|买入|卖出|波动|风险|振幅|最低|最高|现[钞汇]|预测|预警|提醒|导出|换算器|可改|可调|手动|快照|静态|暂停|暂不|不[再用要算作计]|不用|无需|不能|并非|手填|每隔|具体时间|\d点|小时|分钟|[<>≈~%]|至少|至多|超过|不满|上限|下限|分别付给)/u.test(q))return
 const specified=namedEcbAmounts(raw.normalize('NFKC'),true)
 if(specified?.length!==amounts.length||amounts.some(({amount,currency},i)=>
    specified[i].amount!==amount||specified[i].currency!==currency))return
 // Every amount must appear in one of the named, positive line items.
 // Reject an extra payment in a different currency or an unallocated quantity.
 const allocations=q.replace(/(?:近|最近|过去)(?:的)?\d+(?:个)?(?:公布日|自然日|天|日|周|月)/gu,'')
 if((allocations.match(/\d+/gu)??[]).length!==amounts.length||
    /[零一二两三四五六七八九十百千万亿][百千万亿]|人民币现金|元整|汇出|进口税|零钱/u.test(allocations))return
 const total=/(?:合计|总计|加起来|一共|总共|总支出|总预算|总金额|合起来|总额|共需)/u.test(q)
 if(total&&!/不.{0,5}(?:合计|总计|加起来|总额)|日均|平均|每人|人均|分摊|多人/u.test(q))return 'total'
 if(!total&&/每笔|逐笔|各笔|金额变化|金额变动|各自|每一笔|分别/u.test(q)&&
    /期初|变[化动]|多付|少付|增减|差额/u.test(q))return 'each'
}
