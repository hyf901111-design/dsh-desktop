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
 if(/(?:(?<!分)别|不要|不用|不必|不跟|不和|不与|并非|不是|不以|不拿|不比)[^,。;!?]{0,8}(?:期初|起点|第一天|首日|首个公布日|月初)|(?:跟|和|与|较|比|相对)(?:昨天|昨日|前一[日天]|上(?:一)?个?公布日)/u.test(q))return false
 const first=/(?:相对|较|比)(?:于)?(?:区间)?(?:期初|起点|第一天|首日|首个公布日)|以(?:所选)?(?:区间)?(?:首日|第一天|期初|首个公布日)(?:作为|为|当作)(?:基准|基点|起点)/u
 const relative=/(?:跟|和|与|拿)(?:整[个段]|所选)?(?:区间)?(?:的)?(?:期初|第一天|首日|首个公布日)(?:的?(?:数据|价格|参考价|汇率))?(?:相?比较?|做比较|作比较)/u
 return /官方(?:公布的?|的)?参考(?:价|汇率)|欧洲(?:央行|中央银行)|ECB/iu.test(q)&&
  (first.test(q)||relative.test(q)||/(?:较|相比|比|相对)(?:于)?(?:本|这个)?月初|以(?:本|这个)?月初(?:的?首个公布日)?为基准/u.test(q))&&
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
export function namedEcbAmounts(text){
 if(!/(?:人民币|\bCNY\b)/iu.test(text)||
    /(?:人民币|CNY)\s*(?:可以?|能|大概|大约)?\s*(?:兑|换|购买|\/|对)|(?:\d|百|千|万)\s*(?:元|人民币|CNY)|(?:把|将|用)\s*(?:人民币|CNY)|(?:兑|换|对|\/)\s*(?!人民币|CNY)(?:美元|欧元|日元|英镑|[A-Z]{3})|排除|除了|剔除|不计|不要|不用|不含|不看|不要算|不包括|俄罗|卢布|台币|澳门元|越南盾|迪拉姆|比特币|韩圆|万元|百元|千元|元钱/iu.test(text))return
 const currencies=['(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])',...[...names.keys()].sort((a,b)=>b.length-a.length)]
 const terms=[...text.matchAll(new RegExp(currencies.join('|'),'giu'))]
 const found=new Map()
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
  const token=/\d+$/u.exec(prefix)?.[0]
  const before=prefix.slice(0,prefix.length-(token?.length??0)).trimEnd()
  if(/[\d一二三四五六七八九十百千万亿两几半](?:\s*个)?$/u.test(before)||
     token&&(/(?:[+\-−.]|\d[,，])$/u.test(before)||token.startsWith('0')))return
  const amount=token?Number(token):1
  if(amount>1000000||explicit!==undefined&&explicit!==!!token||found.has(currency)&&found.get(currency)!==amount)return
  explicit=!!token
  found.set(currency,amount)
 }
 if(!found.size||found.size>4)return
 return Array.from(found,([currency,amount])=>({currency,amount}))
}
