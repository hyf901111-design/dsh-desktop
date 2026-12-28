// Also used by the sandboxed workbench preview. Keep data access,
// source validation and Node dependencies in the host.
import {annualMovement} from './workbench-tabs.js'
import {revenueGrowthStudy} from './annual-growth-scope.js'

// The levels and rates share reporting dates, not a unit. A question
// about how both evolved is distinct from a request for growth rates.
export function annualLevels(raw,review=false){
 if(typeof raw!=='string'||/不看|排除|不比较|不要(?:再)?(?:看|比较)|同比|环比|增速|增幅|复合|增长|变化率|增长率|变化量|变化额|变化幅度|变化百分比|分别画|只要原表/u.test(raw))return
 const pattern=/(营业收入|营收|归母净利(?:润)?率)(?:和|与|及|、)(营业收入|营收|归母净利(?:润)?率)(?:的)?(?:逐年|历年|年度)?(?:怎么|如何|有何|有哪些)?(?:变化|变动|走势)(?:情况)?(?=$|[，。！？,;；!?、\s]|并|再)/gu
 const plain=raw.normalize('NFKC').replace(/[ \t]/gu,'')
 const found=[...plain.matchAll(pattern)]
 // Presentation only. An explicit multi-year review may ask for
 // both measures and retain the original statements for drill-down.
 // Do not use this shortcut to authorize a retrieval or a new metric.
 if(!found.length&&review&&/(?:复盘|回顾|回看|历年|逐年|各年)/u.test(plain)&&
    !/不要|不用(?:再)?(?:看|画)|不需要(?:看|图)|仅列|分开|单独|分别画|对照|差距|差额|差多少|分化|高低|相差|[最谁哪]|排名|排序|先核对|不要图|只做|(?:原表|明细)(?:优先|为主)/u.test(plain)){
  found.push(...plain.matchAll(/(?:回看|复盘|回顾|观察|关注|查看|看看?|展示|列出|比较|对比)(?:各年|历年|逐年)?(?:的)?(营业收入|营收|归母净利(?:润)?率)(?:和|与|及|、)(营业收入|营收|归母净利(?:润)?率)(?=$|[。!?,;\s]|并|再)/gu))
 }
 if(found.length!==1)return
 const names=found[0].slice(1,3).map(s=>s.startsWith('归母')?'归母净利率':'营业收入')
 if(names[0]!==names[1])return {names,phrase:found[0][0]}
}

// Keep growth rates and level comparisons distinct. For a direct
// comparison the long table already has all the fields, dates, exact
// inputs and a choice of two companies. Do not add unrelated CAGR cards.
function annualComparison(raw){
 if(/同比|增速|复合|环比|增长|增幅|趋势|另[外做加]|单独|分别(?:放|列|展示|画)|单列|独立|分开|分[页栏]|[两二三四五2-5]\s*(?:[张幅]|个(?:组件|图|面板|卡|表))|折线|柱状|散点|热力|KPI|摘要|概览|快览|总览/iu.test(raw))return false
 // “这三家 2020 到 2024 年的年报” can refer to the preceding
 // quote list. Only accept a plain pair of levels. All issuer, date
 // and remaining field checks still run against the actual receipts.
 const plainPair=/(?:营业收入|营收)(?:与|和|及|、)归母净利(?:润)?率|归母净利(?:润)?率(?:与|和|及|、)(?:营业收入|营收)/u
 if(!/不要|不看|不比较|排除|变化|变动|增减|差额|幅度/u.test(raw)&&plainPair.test(raw.replace(/\s/gu,''))&&
    /(?:上述|前述|上面|这)\s*[两二三四234]\s*家\s*(?:在\s*)?(?:19|20)\d\d/u.test(raw))return true
 return !!annualLevels(raw)||!!annualMovement(raw)||/(?:各年|逐年|历年|年度)(?:看|核对|对照|比较)|(?:上述|前述|上面|这)\s*[两二三四234]\s*家(?:公司|企业)|(?:比较|对比|对照)(?:各年|逐年|历年|年度|每年)|相差|差多少|[差落][距额值]|(?:[切更]换|选(?:择)?)(?:年份|年度|报告期|财年)|一[个张幅](?:组件|卡片|图|表)|并排|同一[张个行表]/u.test(raw)
}

export const amountColumns=Object.freeze(['公司','年报','营业收入（元）','归母净利润（元）','披露日','证券代码'])

export const shareColumns=Object.freeze([...amountColumns.slice(0,4),'归母净利率（%）',...amountColumns.slice(4)])

// A reference to “净利” alone is not enough to infer attribution. Both
// amounts must be named together and the share must refer back to them.
// A separate mention of consolidated profits, other metrics, or a change
// in the denominator leaves this derivation with the general planner.
function reportedShare(raw){
 const text=raw.normalize('NFKC').replace(/\s/gu,'')
 if(!/每年|逐年|各年|历年|年度/u.test(text)||
    /合并净利|少数股东|扣非|比重变化|增速|同比|增长|复合|不看|不要|无需计算|不计算|不含|只看|排除|分别计算/u.test(text))return
 const pair=/(?:营业收入|营收)(?:与|和|及|、)归母净利润|归母净利润(?:与|和|及|、)(?:营业收入|营收)/u.exec(text)
 if(!pair)return
 const formula=/(?:归母)?净利(?:润)?占(?:营业收入|营收)(?:的?(?:比例|比重|百分比))?(?=$|[,。;!])/u.exec(text)
 if(!formula||formula.index<pair.index+pair[0].length||
    !/^[,、]?(?:并|再|也)?(?:能|要|可以)?(?:看|查看|算出|计算|展示|显示)?(?:每年|各年|逐年|年度)?的?$/u.test(text.slice(pair.index+pair[0].length,formula.index)))return
 if(/利润|净利|率|占比|比重/u.test(text.replace(pair[0],'').replace(formula[0],'')))return
 return text.slice(pair.index+pair[0].length,formula.index+formula[0].length)
}

// Two explicitly named amounts have the same reporting basis. Do not
// request a third line item or imply a rate where none was requested.
function reportedAmountsOnly(raw){
 const text=raw.replace(/\s/gu,'')
 return /每年|各年|逐年|历年|年度/u.test(text)&&
  /(?:营业收入|营收)(?:和|与|及|、)归母净利润|归母净利润(?:和|与|及|、)(?:营业收入|营收)/u.test(text)&&
  !/率|利润表明细|合并净利|扣非|净利(?!润)|每股|现金流|增速|增幅|同比|环比|复合|增长|变化|变动|差额|差距|差值|相差|差多少|比重|占比|排名|高低|较高|较低|不要|排除|不看|不比较|只看|不含/u.test(text)&&
  !text.replaceAll('归母净利润','').includes('净利润')
}

// Only closed annual periods on one consolidated income basis. A request for
// restatements, mixed statements, rolling updates or a specific data source
// stays with the general planner. This path never calls an account itself.
export function incomeWindow(raw){
 if(typeof raw!=='string'||raw.length>1200)return
 raw=raw.replace(/(?:不要|不必|无需|不用|不需要)滚动(?:刷新|更新)(?=$|[，,。;；!！?？])/gu,'固定')
 const parentShare=reportedShare(raw)
 const amountsOnly=!parentShare&&reportedAmountsOnly(raw)
 if(!/(?:年报|年度报告|年度财报|年度利润表)/u.test(raw)||
    !/营业收入|营收|归母净利(?:润)?率/u.test(raw)||!/归(?:属于母公司|母).*?净利/u.test(raw)||
    !(amountsOnly||parentShare||/净利率|净利润率|同比|增速|增长|复合/u.test(raw))||
    /修订|更正|重述|追溯|母公司报表|快报|预告|总收入|营业总收入|扣非|季报|半年报|英文|港股|美股|境外|银行|保险|证券公司|公告原文|逐页|链接到|最近|最新|动态|滚动|定期更新|实时|每年(?:自动)?(?:更新|跟踪|刷新)|预测|未来|示例|拟合|文件|上传|指定|模拟|沙盘|原型|练手|历史假设|外币|美元|港币|预算|季度|PDF|[A-Z]{2,}\.[A-Z]{2,}/iu.test(raw))return
 const growth=revenueGrowthStudy(raw)
 if(growth){
  const {start,end}=growth
  return {start,end,compare:true,growth,years:Array.from({length:end-start+1},(_,i)=>String(start+i))}
 }
 const years=[...raw.matchAll(/(?<!\d)((?:19|20)\d{2})(?!\d)/gu)]
 if(years.length!==2||!/^\s*年?\s*(?:[-~–—至到]|一直到|截至)\s*$/u.test(raw.slice(years[0].index+4,years[1].index)))return
 const [start,end]=years.map(y=>Number(y[0]))
 if(start<1990||end>=new Date().getUTCFullYear()||end<=start||end-start>9)return
 const compare=annualComparison(raw)
 if((amountsOnly||parentShare)&&!compare)return
 return {start,end,compare,...(parentShare&&{parentShare}),...(amountsOnly&&{amountsOnly:true}),years:Array.from({length:end-start+1},(_,i)=>String(start+i))}
}
