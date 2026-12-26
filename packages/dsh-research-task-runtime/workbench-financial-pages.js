import { priceRequestContent } from './workbench-tabs.js'
import { incomeWindow } from './workbench-income.js'
import { panelTimeScope } from './workbench-refresh-scope.js'
import { openingMoveText, priceReference } from './workbench-price-reference.js'

// Only an explicit board page pair may bind a later "these companies".
// Keep in-card navigation and requests for additional pages with the planner.
function boardPages(text){
 const numbered=[...text.matchAll(/第\s*([一二三四五六七八九十\d]+)\s*(?:个\s*)?(?:页签|标签页|页面?|分屏)\s*[:、]?\s*/gu)]
 if(numbered.length){
  if(numbered.length===2&&['一','1'].includes(numbered[0][1])&&['二','2'].includes(numbered[1][1])&&
     !/(?:另|还有|再加|多加)(?:外)?一(?:个)?页/u.test(text))return numbered
  return
 }
 const pair=[...text.matchAll(/(?:^|[,。;:])\s*((?:另(?:外)?)?一(?:个)?页面?)\s*[:、]?\s*/gu)]
 if(pair.length===2&&!pair[0][1].startsWith('另')&&pair[1][1].startsWith('另')&&
    /工作台|研究看板/u.test(text.slice(0,pair[0].index))&&!/页签|标签页|组件内|另外加|还有一页|第三/u.test(text))return pair
}

// Do not use the number of tool calls to resolve "the three companies".
// Only a same-turn, validated quote list of exactly that size qualifies.
const companyGroup=/(?:上述|前述|上面|这)\s*([两二三四234])\s*家(?:公司|企业)?/u
export function expandReportGroup(statements,symbols,priceIndex){
 const group=companyGroup.exec(statements)
 if(!group)return statements
 const count=({两:2,二:2,三:3,四:4})[group[1]]??Number(group[1])
 if(priceIndex!==0||symbols?.length!==count||new Set(symbols.map(s=>s.name)).size!==count||
    symbols.some(s=>statements.includes(s.name)||statements.includes(s.code))||
    companyGroup.test(statements.slice(group.index+group[0].length)))return
 return statements.replace(group[0],symbols.map(s=>s.name).join('、'))
}

export function financialPageScope(raw){
 if(typeof raw!=='string'||raw.length>500)return
 const text=raw.normalize('NFKC')
 const labels=boardPages(text)
 if(!labels)return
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
 if(reportIndex===0&&companyGroup.test(statements))return
 const prices=(follow?'跟踪':'')+parts[priceIndex]
 if(!priceReference(prices)||panelTimeScope(prices,'当日行情')!=='tracking'||
    panelTimeScope(text,'当日行情')!=='tracking'||panelTimeScope(statements,'年报原表')!=='fixed')return
 return {prices,statements,priceIndex}
}

// Narrow tool selection only if every named subject and every requested
// operation fit the native view. Unknown words (e.g. a calendar, extra
// exchange, fund, sector or metric) must leave the general tools available.
export function coversCurrentPrices(raw,symbols){
 if(!symbols?.length||raw.length>350)return false
 let text=openingMoveText(priceRequestContent(raw)).normalize('NFKC').replace(/\s/gu,'')
 if(symbols.every(s=>s.name?.endsWith('银行')))text=text.replace(/银行股(?=研究|观察|看板|行情|工作台)/gu,'')
 text=text.replace(/^(跟踪)?打开(?:时|后)?就(?=看)/u,'$1').replace(/今[天日](?=相对|相比)/gu,'')
  .replace(/([涨跌]得)多(?=$|[。.,;?!])/gu,'$1最多')
 // A usage habit leaves the polling policy unchanged. Restricting the
 // schedule (e.g. refresh only during trading hours) is a separate task.
 text=text.replace(/交易时段(?:我|要|想|会|希望){0,3}(?:经常|长期|一直|持续|反复)(?:看|使用|用|关注|盯盘)(?=[。.,;!]|$)/gu,'')
 for(const s of [...symbols].sort((a,b)=>b.name.length-a.name.length)){
  text=text.replaceAll(s.name,' ').replace(new RegExp('(?<![0-9])'+s.code+'(?![0-9])','gu'),' ')
 }
 const vocabulary=[
  /^[\s。.,:、;?！!()]+/u,
  /^(?:盘中行情|盘中|行情|现价|最新价|当前价|今开|昨收盘价|昨收|报价|股价|价格|原价|原数|原表|开盘以来|开盘价|日高|日低|开盘|最低价|最高价)/u,
  /^(?:相对于|相对|相比|比较|对比|变化率|变化|变动率|变动|幅度|绝对值|涨跌幅|涨跌|涨幅|跌幅|跌得|涨得|最多|最大|最少|最小|谁|多少|哪家|名次|排名|排序|(?:从高到低|从低到高)(?:排[序名]?)?)/u,
  /^(?:我关注|希望|自动|自行|自己|刷新|更新|盯盘|盯住|盯|跟踪|关注|时间|时刻|核对|查看|查|公司名|公司|点击|点一下|点开|点|切换|可选|选择)/u,
  /^(?:工作台|研究应用|看板|个股|沪深|A股|股票|腾讯|研究|生成|做|搭|建|一个|个)/u,
  /^(?:以及|并且|和|跟|与|或|及|按|从|到|的|能|可以|给我|帮我|请|看看|看|想要|想|要|我|就好|是|在|让|每分钟)/u
 ]
 while(text){
  const token=vocabulary.find(re=>re.test(text))?.exec(text)
  if(!token)return false
  text=text.slice(token[0].length)
 }
 return true
}
