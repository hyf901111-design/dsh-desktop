import { priceRequestContent } from './workbench-tabs.js'

// A provider's changePercent has its own basis. Only bind a named
// comparison when its denominator and percentage operation are clear.
const bases=[
 ['今开', /(?:今(?:日|天)?(?:的)?开(?:盘价?)?|开盘价?|早盘开盘价?)/u,3],
 ['昨收', /(?:昨(?:日|天)?收(?:盘价?)?|前收盘价?|上(?:一|个|一个)交易日收盘价?)/u,4],
 ['日高', /(?:(?:今[天日]?|日内|当[天日]|盘中|本交易日)的?(?:最高[价点]?|高点)|最高价|日高)/u,5],
 ['日低', /(?:(?:今[天日]?|日内|当[天日]|盘中|本交易日)的?(?:最低[价点]?|低点)|最低价|日低)/u,6]
]
// A larger loss is a lower signed change. “涨跌幅” alone does
// not ask for losses first. Keep both ends reachable through the header.
function lowFirst(text){
 const parts=text.split(/[。!！?？,;、\n]/u).filter(s=>
  !/(?:不要|不按|不看|不用|不想|不是|别|无需|忽略|排除).{0,10}(?:回撤|跌|排序|升序|从低|最弱)/u.test(s))
 const ask=parts.join('，')
 // An explicit sort on the signed metric takes priority over commentary.
 if(/(?:变化率|变动率|涨跌幅|涨幅|相对变动)(?:按|用|排)?(?:降序|[从由](?:高到低|大到小))/u.test(ask))return false
 if(/(?:变化率|变动率|涨跌幅|涨幅|相对变动)(?:按|用|排)?(?:升序|[从由](?:低到高|小到大)|最低|最小)|(?:升序|[从由](?:低到高|小到大))排/u.test(ask))return true
 const losses=/(?<!涨)(?:跌幅|回撤)(?:幅度)?(?:最[大深多高]|更[大深]|居[前首]|榜|排[在到]?前|按?降序|[从由]大到小)|(?<!涨)(?:跌(?:下来)?|下跌|回落|回吐|回调)(?:了|得|的幅度)?(?:最多|最大|最深|更多|更深)|(?:跌|回落)得(?:最|更)?(?:多(?!少)|狠|厉害|深)|(?:最|更)(?:大|深)的?(?:回撤|跌幅)|最弱|表现最差/u
 const gains=/(?:涨幅|涨跌幅|反弹)(?:幅度)?(?:最[大多高]|更大|居[前首]|榜|排[在到]?前)|(?:涨(?:上来)?|上涨|回升|反弹)(?:了|得|的幅度)?(?:最多|最大|更多)|涨得(?:最|更)?多|最强|表现最好/u
 return losses.test(ask)&&!gains.test(ask)
}
// A rank since the open uses the opening quote. An intraday path,
// extrema over an interval or the price at a particular time does not.
export function openingMoveText(raw){
 if(typeof raw!=='string'||!/(?:今开|开盘价|开盘以来)/u.test(raw)||
    /(?:曾经?|一度|一开始|最初|累计|前\d+分|盘中最|第.{0,4}(?:分钟|小时)|跌到|到过|期间|回撤|走势|振幅|波动|收盘时|截至)/u.test(raw))return raw
 return raw.replace(/开盘(?:之后|以后|后)(?=(?:到现在|至今)?(?:谁|各自|哪[家只个]|的|价格|股价|现价|最新价){0,4}(?:[涨跌]得|[涨跌]幅|涨跌幅|变化率|相对变动))/gu,'开盘以来')
}
// An explicit side-by-side request uses one set of quotes. A list of
// detail fields, or two unqualified denominators, is still ambiguous.
function simultaneousBases(text){
 if(!text||text.length>2500||!/同屏|并排|并列|放在一起|同时/u.test(text)||
    /不要|不看|不按|(?<!分)别|禁止|无需|不是|不必|不能|不用|不想|排除|忽略|只看|仅看|或|绝对值|升序|降序|[从由][低高大小]到|价差|差额|差价|差值|倍数|百分位|开盘缺口|相差|回测|回撤|收益率|历史|分时|换手|振幅/u.test(text))return
 const subject='(最新价|现价|当前价|股价)'
 const basis='(昨收(?:盘价?)?|昨日收盘价?|今开|今[天日]开盘价?|开盘价?)'
 const pair=subject+'(?:分别)?(?:相对(?:于)?|较)'+basis+'(?:和|与|、|以及)'+basis+'的?(?:涨跌幅|变动率|变化率)(?:排名|排序|排行)?'
 const hit=new RegExp('(?:同屏|并排|并列|同时)(?:列出|对比|比较|查看|展示|显示|看|对照)'+pair+'(?=$|[,。;!?])','u').exec(text)
  ??new RegExp('(?:把|将)?'+pair+'(?:放在一起|同屏|并排|并列)(?:看|显示|展示|对照|比较|对比)(?=$|[,。;!?])','u').exec(text)
 if(!hit||hit[2].includes('开')===hit[3].includes('开'))return
 if(/(?:相对|较|相比|只按|切换?到|为基准|排序|排行|排名)/u.test(text.replace(hit[0],'')))return
 const label=hit[2].includes('开')?'今开':'昨收'
 return text.replace(hit[0],hit[1]+'相对'+label+'的涨跌幅排序')
}

export function pricePairReading(raw,ref){
 if(typeof raw!=='string'||!ref||![3,4].includes(ref.column)||ref.magnitude)return
 const text=raw.normalize('NFKC').replace(/\s/gu,'')
 if(simultaneousBases(text))return 'parallel'
 // Retain the requested default, even if a separate clause allows a
 // second basis. Merely listing the open and previous close is not a pair.
 const alternate=ref.column===3?'昨收':'今开'
 if(!/(?:不要|不想|不看|不用|无需|别|禁止).{0,10}(?:切|改|换|比较|排行|对比)/u.test(text)&&
    priceRankingText(raw).split(/[,。;!?]/u).includes('切换'+alternate))return 'alternate'
}

export function priceRankSetting(reading){
 const priceRanks=reading?.priceRanks
 return priceRanks==='alternate'||priceRanks==='parallel'?{priceRanks}:{}
}

// The price-move reader shows a signed amount alongside the percentage.
// An extra display clause is covered, an amount as sort basis is not.
export function priceRankingText(raw){
 let text=openingMoveText(raw).normalize('NFKC').replace(/\s/gu,'')
 text=simultaneousBases(text)??text
 // A switch in a separate clause does not change the initial denominator.
 // Keep joint comparisons, different units, extra metrics and negations intact.
 if(/(?:相对(?:于)?|较)(?:今开|今[日天]开盘价?|开盘价?|昨收(?:盘价?)?|昨[日天]收盘价?)的?(?:涨跌幅|变化率|变动率)/u.test(text))
  text=text.replace(/([,。;])(?:也|还)?(?:要|能|可以|支持)?(?:切换到?|切到|换成|改成)(?:按|看|用)?(?:相对(?:于)?)?(今开|今[日天]开盘价?|开盘价?|昨收(?:盘价?)?|昨[日天]收盘价?)(?:的?(?:涨跌幅|变化率|变动率)|为基准)?(?:比较|排序|排名|看(?:看)?强弱|比较强弱)?(?=$|[,。;!?])/gu,
   (_,sep,basis)=>sep+'切换'+(basis.includes('开')?'今开':'昨收'))
 if(!/涨跌幅(?:排(?:序|名)?|从高到低|从低到高)(?=$|[,。;])/u.test(text))return text
 return text.replace(/([,。;])(?:涨跌金?额(?:也|还)要(?:有|显示|列出)|(?:也|还|并|同时)(?:要)?(?:显示|列出|保留|带上)涨跌金?额)(?=$|[,。;])/gu,'$1')
  .replace(/涨跌幅排(?=$|[,。;])/gu,'涨跌幅排序')
}
// A source-published daily move and a computed return are distinct.
// Never let the order of prices in a detail list choose a denominator.
export function publishedPriceRank(raw){
 if(typeof raw!=='string'||raw.length>350)return false
 const text=raw.normalize('NFKC').replace(/\s/gu,'')
 if(!/最新价|现价|当前价|报价/u.test(text)||
    !/(?:按|根据)(?:行情|当日|实时|今日|盘中)?涨跌幅(?:排序|排[名序]|排个序|从高到低|由高到低|降序|看(?:谁|哪(?:家|只))最强)/u.test(text)||
    /(?:相对|相比|较(?:今|昨|开|前|当)|(?:开盘|今开|昨收)以来|从低到高|由低到高|升序|最弱|跌得|跌幅最|绝对值|百分位|阈值|筛选|涨停|换手|量比|走势|成交金额|成交额|成交价|成交(?:时间|时刻)|逐笔|成交股数|以股为单位|累计收益|只在|别用|不看|不需要|不要|不用|不按|不想|无需|禁止|而非|并非|改成|不必|切换|改为)/u.test(text))return false
 return !priceReference(text)
}

export function priceReference(raw){
 if(typeof raw!=='string')return
 const text=priceRankingText(raw)
 if(!/最新价?|现价|当前价|报价|股价|价格|盘中(?:行情|表现)/u.test(text)||
    /比值|倍数|百分位|振幅|开盘缺口|成交(?!时间|时刻)|估值|市值|市盈|市净|价差|差价|差额|涨跌额|金额|多少[元块钱]|绝对变化|绝对变动|算[术数]平均|单位换算|收益曲线|回测/u.test(text))return
 const relative=/相对(?:于)?(?:今开|昨收|开盘价|昨收盘价|当日最[高低]价)的?(?:变化|变动)(?![量值额]|[了为的]?[几\d])/u.test(text)
 if(!relative&&!/百分[比率]|涨幅|跌幅|涨跌|变化率|变动率|相对涨|高出|涨得|跌得|偏离率|回撤|反弹|%/u.test(text))return
 // Negated denominators and an inverted division must not silently
 // become a positive comparison to the excluded price.
 if(/(?:不(?:用|要|得|能|按|必|看|算)?|别|禁止|无需|排除|而非)(?:再|按|用|看|计算?|取|选|基于|相对|与|以|比较|对比|最新价|现价|股价|较|相比|于|的|从|自|各自)*(?:今[天日]?开|开盘|昨[天日]?收|前收|上[一个]*交易日收|(?:(?:今[天日]?|日内|当[天日]|盘中|本交易日)的?)?(?:最[高低]|[高低]点)|日[高低])|[÷/](?:最新价?|现价|当前价|报价|股价|价格)/u.test(text))return
 // A separate detail clause can display both endpoints of the range
 // without requesting two simultaneous denominators for the ranking.
 if(/(?:按|相对|比较|对比|较|距)[^,。;?!]{0,6}(?:今开|开盘价?|昨收|最高价?|最低价?)(?:和|与|及|、|或|以及)(?:当日|今[天日]?|日内|盘中)?(?:昨[天日]?收|开盘?|今开|最[高低]|日[高低])/u.test(text))return
 // “从日内高点回落” and “从日内低点反弹” describe the latest
 // quote versus a single extreme. A path between two prices, a maximum
 // drawdown over a period or the reverse division uses a different basis.
 if(/(?:从|自).{0,9}(?:最[高低]价?|[高低]点|日[高低])(?:到|至|跌到|涨到|回落至|反弹至)(?!现在|现价|最新价|今)|(?:区间|累计|最大)回撤|最大反弹/u.test(text))return
 const selected=bases.filter(([,pattern,column])=>new RegExp(
  '(?:相对(?:于)?|相比于?|较之?|比起?|对照|对比|[÷/]|以|相较于?|对照着|距离?)(?:各自)?(?:的)?'+pattern.source+
  '|'+pattern.source+'(?:为基[准数]|作(?:为)?参照|以来|到(?:现在|最新价|现价)|至(?:今|最新价|现价))'+
  (column>=5?'|(?:从|自)(?:各自的?)?'+pattern.source+'(?:到现在|到现价|至今|的)?'+
   (column===5?'(?:跌|下跌|回落|回吐|回调|回撤)':'(?:涨|上涨|回升|反弹)'):''),'u').test(text))
 if(selected.length!==1)return
 const [[label,,column]]=selected
 // “变化最大” asks which price moved furthest, including a decline.
 // A signed rate, a directional superlative or an explicit order remains signed.
 const magnitude=/(?:变化|变动)(?:幅度)?最[大小]|(?:涨跌幅|变化率|变动率)的?绝对值/u.test(text)&&
  !/(?:不要|不用|不按|不是|无需|别|不看).{0,6}(?:绝对值|变化|变动)|(?:涨幅|跌幅|变化率|变动率)(?:按|用|排)?(?:升序|降序|[从由][高低大小]到)|涨得|跌得|(?:涨幅|跌幅)最/u.test(text)
 return {label,column,ascending:magnitude?/(?:变化|变动)(?:幅度)?最小|绝对值(?:升序|最小|[从由](?:低到高|小到大))/u.test(text):lowFirst(text),
  ...(magnitude?{magnitude:true}:{})}
}

// Do not seal a partial set when another security is introduced
// outside the main enumeration. Unresolved names require another read.
export function coversPriceSubjects(raw,symbols){
 if(!symbols?.length)return false
 let text=priceRequestContent(raw).normalize('NFKC').replace(/\s/gu,'')
 for(const {name,code} of symbols)text=text.replaceAll(name,'\u0001').replaceAll(code,'\u0001')
 if(/(?:再|另外?|还|也|顺便|最后)(?:也|请|再)?(?:查|看看?|比较|对[比照]|带上|加上?|包括|算上|还有|盯|跟踪|新增|补上|帮我加)(?![\u0001]|[:为的]?[\u0001])|(?:外加|加上|漏了|还有|以及|别漏[掉了]?|还包括)(?!\u0001)/u.test(text))return false
 const names=text.split(/[,;。:、\n]/u)
 for(const [i,part] of names.entries()){
  if(!/^[\p{Script=Han}A-Za-z*]{2,9}$/u.test(part)||!/^\u0001|[\u0001]$/u.test(names[i-1]??''))continue
  if(!/开盘|开市|基准|变化|排名|涨跌|涨幅|跌幅|相对|按|价格|盘中|行情|工作台|看板|显示|更新|刷新|手动|只[做查取看]|快照|静态|排序|标[出注]|核对|对比|比较|每|最新|目前|今日|现在|不用|不[要需]|实时|原[数值价表]|这[些几]|股票|[只家]/u.test(part))return false
 }
 for(const count of text.matchAll(/(?:^|[这上述共计])([一二三四五六七八九十两]|\d{1,2})(?:只(?:股票|个股|证券)?|家(?:公司)?)/gu)){
  const n=Number(count[1])||'〇一二三四五六七八九十'.indexOf(count[1].replace('两','二'))
  if(n>0&&n!==symbols.length)return false
 }
 return true
}
