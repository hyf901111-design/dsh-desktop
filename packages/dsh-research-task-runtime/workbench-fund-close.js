import {isDeepStrictEqual} from 'node:util'
import {chinaMarketWindow} from './china-market-window.js'

const timezone='Asia/Shanghai'
const calendarUrl='https://tushare.pro/document/2?doc_id=26'
const dailyUrl='https://tushare.pro/document/2?doc_id=127'
const toSymbol=code=>code.slice(7).toLowerCase()+code.slice(0,6)
const compact=v=>String(v).normalize('NFKC').replace(/\s/gu,'').toUpperCase()
const numberOf=n=>Number(n)||'〇一二三四五六七八九十'.indexOf(n.replace('两','二'))

// A closed-day display rule can describe the very same rolling close.
// Accept a complete clause only: a weekend schedule or an extra lookback
// still needs general planning. No date may be inferred from the weekday.
const afterClose=/(?:盘后|收盘后|收市后)(?:再|定时|自动|统一|各)?(?:更新|刷新|同步|检查)/u
function closingDisplay(text){
 if(!afterClose.test(text))return text
 return text.replace(/(^|[，,。;；!?！？])(?:遇到?|逢|如果是|若是)?(?:周末(?:(?:和|及|或|、)节假日)?|休市日?|非交易日|节假日)(?:时)?(?:就|仍|则|继续)?(?:看|显示|用|保留|沿用|查看)(?:上一个?|上个|最近(?:一个?)?|最后一个?)(?:(?:交易日|开市日)(?:的?(?:数据|行情|收盘(?:价|数据|行情)))?|的?收盘(?:价|数据|行情))(?:就好|即可|就行)?(?=$|[，,。;；!?！？])/gu,'$1')
}

// Only contract the planning menu when each requested issuer, displayed
// field and cadence is covered. Leave unfamiliar requirements open.
function coversFunds(request,instruments){
 let text=closingDisplay(compact(request))
 // Only remove a fund name adjacent to its own code. A name verified
 // elsewhere in the same batch cannot validate a swapped pair.
 for(const {name,code} of instruments){
  const [index,manager='']=compact(name).split('ETF')
  const variations=[compact(name),manager+index+'ETF',index+'ETF'].filter(s=>s.length>3).sort((a,b)=>b.length-a.length)
  const match=new RegExp('(?:SH|SZ)?'+code.slice(0,6)+'(?:\\.(?:SH|SZ))?').exec(text)
  if(!match)return false
  let left=text.slice(0,match.index),right=text.slice(match.index+match[0].length)
  if(left.endsWith('(')&&right.startsWith(')')){left=left.slice(0,-1);right=right.slice(1)}
  const before=variations.find(label=>left.endsWith(label))
  const after=variations.find(label=>right.startsWith(label)||right.startsWith('('+label+')'))
  if(before)left=left.slice(0,-before.length)
  else if(after)right=right.slice(after.length+2*Number(right.startsWith('(')))
  text=left+' '+right
 }
 for(const count of text.matchAll(/(?<!哪|每|同)(\d+|[一二两三四五六七八九十])只(?:ETF|场内基金|基金)?/gu)){
  if(numberOf(count[1])!==instruments.length)return false
 }
 const terms=[
  /^[\s,.;:?!。、()·]+/u,
  /^(?:[只仅]在(?=(?:每个?)?交易日)|上一个|当天|当日|顺便|哪个|成交了?多少(?:钱|金额)|排(?:一下)?(?=[,。;]|$))/u,
  /^(?:请|帮我|我想|想|创建|生成|做|建|搭|一个|个|一页|一个页面|工作台|研究|看板|观察|盯一下|看|场内|上|基金|ETF|[一二两三四五六七八\d]只)/u,
  /^(?:同一只|同只|同一行|一行|并排|旁边|列出|放在|放|显示|点开|展开|查看|保留|带上|带|排序|排行|排名|从高到低|降序|比较|对比|核对|核实|成交金额|成交额|涨跌幅|收盘价|最新价|现价|成交最活跃|最多|最高|最大|最活跃|谁|哪一?只)/u,
  /^(?:证券简称|名称|简称|代码|日期|数据|出处|来源|报价时间|开市日|自然日|交易日期?|最近|最新|最后|每个|每|每日|收盘后|收市后|盘后|收盘|更新|刷新|同步|自动|统一|检查|仅|定时)/u,
  /^(?:不(?:用|要|必)?|无需|别)(?:在)?(?:盘中|实时)(?:拉取?行情|刷新|更新|盯(?:盘)?|监控|数据|行情)?/u,
  /^(?:腾讯(?:公开)?行情|腾讯财经|TUSHARE|FUND_DAILY|TRADE_CAL|SSE|交易日历|日历|日线|行情|二十个|20个|至今天|到今天|一次|只用(?=TUSHARE)|全部(?=代码)|都查|先用)/u,
  /^(?:各自|每只|这|各|和|的|按|与|及|用|加上|附|把|都|要|再)/u
 ]
 while(text){
  const match=terms.find(re=>re.test(text))?.exec(text)
  if(!match)return false
  text=text.slice(match[0].length)
 }
 return true
}

// A rolling close is a different request from a live quote or a dated
// snapshot. Infer a code's venue here only for the identity check. The
// quote provider must confirm the code, venue and ETF name before use.
export function fundCloseScope(request){
 if(typeof request!=='string'||request.length>460)return
 const text=request.normalize('NFKC').replace(/\s/gu,'')
 if(!/(?:场内基金|ETF)/iu.test(text)||!/成交(?:金额|额)/u.test(text)||
    !/涨跌幅/u.test(text)||!/(?:收盘价|最新价|现价)/u.test(text)||
    !/(?:最新|最近|上一个|最后一个)(?:一个)?(?:交易日|开市日)|(?:收盘|收市|盘)后/u.test(text))return
 // A source restriction on daily bars need not exclude a separate
 // explicit name check. Do not send symbols elsewhere for a single-source request.
 const scoped=/腾讯/u.test(text)?text.replace(/(?:收盘行情|收盘数据|日线)(?:仅|只)用Tushare/giu,''):text
 if(/(?:只|仅|严格|必须|务必)(?:能|限)?(?:用|采用|从|取自|通过|查询|选择|访问|依赖|允许|限)|数据源|仅限|来源限定|专用|手动|快照|提醒|导出|下载|新闻|公告|来源于|https?:|(?:只|仅|限)(?:从|用|通过)?Tushare|Tushare以外|其它来源|其他来源/iu.test(scoped))return
 const raw=closingDisplay(text).replace(/(?:不(?:用|要|必)?|无需|别)(?:在)?(?:盘中|实时)(?:拉取?行情|刷新|更新|盯(?:盘)?|监控|数据|行情)?/gu,'')
 if(/(?:不(?:要|用|必|再)?|别|无需|拒绝|禁止|排除|除外|忽略|仅供|模拟|虚构|测试数据|指定来源|指定数据源|人工|附件|文档|已上传|https?:|实时|盘中|分钟|分时|走势|图表|曲线|拆成|分别做|[多分]页|页签|明细表|日线明细|净值|折溢价|换手|趋势|净申购|做图|卡片|额外|另做|分开做|之内|成交量|申赎|资金|市值|振幅|前复权|后复权|估值|板块|港股|美股|北交|指数点位|[上下本]周|[上下本]月|周末|节假日|非交易日|休市)|\d{4}(?:年|[-/.]\d)|\d{1,2}月\d|(?:截止|截至|固定|指定日期)|\d{1,2}[:点]\d?|(?:近|过去|连续|最近)[二两三四五六七八九\d]+(?:个)?交易日/iu.test(raw))return
 if(/(?:按|根据|按其|按各自的?)?(?:涨跌幅|收盘价|净值|最新价)(?:从高到低|降序|排名|排序|最高|最低)|升序|从低到高|(?:最低|最少|最小)的?(?:成交|基金)/u.test(raw))return
 const when=afterClose.test(raw)
 if(/(?:交易日|盘后|收盘后|收市后)(?:以前|之前)|(?:每晚|下午|凌晨|上午)|日内|下一交易日/u.test(raw))return
 if(!when&&/每(?:天|日|个?交易日)|更新|刷新|跟踪|定时|同步/u.test(raw))return
 const symbols=[...text.matchAll(/(?<!\d)(\d{6})(?!\d)/gu)].map(m=>m[1])
 if(symbols.length<2||symbols.length>8||new Set(symbols).size!==symbols.length||
    symbols.some(code=>!/^(?:5\d{5}|159\d{3})$/u.test(code)))return
 const codes=symbols.map(code=>code+(code[0]==='5'?'.SH':'.SZ'))
 if(codes.some(code=>new RegExp('(?:'+(code.endsWith('SH')?'sz|深':'sh|沪')+')'+code.slice(0,6)+'|'+code.slice(0,6)+'\\.'+(code.endsWith('SH')?'SZ':'SH'),'i').test(text)))return
 return {codes,automatic:when}
}

function complete(response,api,url){
 return response?.source==='Tushare'&&response.api===api&&response.sourceUrl===url&&
  response.timezone===timezone&&Number.isFinite(Date.parse(response.receivedAt))&&
  response.pagination?.offset===0&&response.pagination.possiblyMore===false&&
  Array.isArray(response.records)&&response.records.length>0&&
  response.pagination.returned===response.records.length
}

// Use actual exchange days. Before the close the newest completed
// observation is the previous open day even when a quote exists for today.
export function fundCalendar(calendar,now){
 if(!complete(calendar,'trade_cal',calendarUrl))throw Error('交易日历不完整')
 const day=chinaMarketWindow(now,19).end
 const index=new Map()
 for(const row of calendar.records){
  if(row?.exchange!=='SSE'||!/^20\d{6}$/u.test(row.cal_date)||![1,0].includes(row.is_open)||
    index.has(row.cal_date))throw Error('交易日历范围或状态不一致')
  index.set(row.cal_date,row)
 }
 const current=index.get(day)
 if(!current||chinaMarketWindow(new Date(calendar.receivedAt)).end!==day)
  throw Error('交易日历未覆盖今天')
 const closed=current.is_open&&new Date(+now+8*3600000).getUTCHours()>=15
 const target=closed?day:current.pretrade_date
 if(!index.get(target)?.is_open||!closed&&(target>=day||target<chinaMarketWindow(now,19).start))throw Error('未能核实最近的完整交易日')
 if(!closed){
  for(let n=1;n<20;n++){
   const previous=chinaMarketWindow(now,n).start
   if(previous===target)break
   if(index.get(previous)?.is_open!==0)throw Error('最近开市日不明确')
  }
 }
 return {target,open:current.is_open===1}
}

function instrumentNames(entries,codes){
 const e=entries.find(v=>v.tool==='public_data_query')
 const response=e?.response, symbols=codes.map(toSymbol)
 if(e?.args?.operation!=='query'||e.args.source!=='tencent-quotes'||response?.sourceId!==e.args.source||
    !Array.isArray(response.records)||response.records.length!==codes.length||
    response.missingSymbols?.length||!response.sourceUrl?.startsWith('https://qt.gtimg.cn/?q='))return
 const requested=JSON.parse(e.args.parameters_json)
 if(!Array.isArray(requested?.symbols)||requested.symbols.length!==codes.length||
    !symbols.every(symbol=>requested.symbols.includes(symbol)))return
 const instruments=codes.map((code,i)=>{
  const row=response.records.find(r=>r.symbol===symbols[i])
  if(row?.code===code.slice(0,6)&&typeof row.name==='string'&&/ETF/iu.test(row.name)&&row.name.length<=44&&
    row.currency==='CNY')return {code,name:row.name}
 })
 if(instruments.every(Boolean))return {instruments,identityUrl:response.sourceUrl}
}

// One row per instrument. Keep the unrounded figures as sort keys and
// in the expandable source table. Only the compact visible cells round.
export function closingTable(title,securities,sources,tradeDate){
 const day=tradeDate.slice(0,4)+'-'+tradeDate.slice(4,6)+'-'+tradeDate.slice(6)
 return {version:1,type:'market',variant:'table',title,asOf:day,
  columns:['场内基金','成交额（亿元）','涨跌幅（%）','收盘价（元）','基金代码','交易日','原始成交额'],
  rows:securities.map(({name,record:r})=>[name,Number((r.amount/100000).toFixed(9)),r.pct_chg,r.close,r.ts_code,day,r.amount+' 千元']),
  note:'成交额按千元换算为亿元。涨跌幅相对上一交易日收盘价。点击基金可查原值。',sources}
}

export function materializeFundClose(mapping,responses,now){
 const {instruments,identityUrl}=mapping.observedWorkbench
 if(!Array.isArray(instruments)||instruments.length<2||instruments.length>8||
    instruments.some(i=>!i||!/^(?:5\d{5}\.SH|159\d{3}\.SZ)$/u.test(i.code)||
     typeof i.name!=='string'||i.name.length>44||!/ETF/iu.test(i.name))||
    new Set(instruments.map(i=>i.code)).size!==instruments.length)
  throw Error('场内基金身份不完整，请重新核对代码和简称')
 const identity=new URL(identityUrl)
 const symbols=identity.searchParams.get('q')?.split(',')
 if(identity.origin!=='https://qt.gtimg.cn'||identity.pathname!=='/'||identity.username||identity.password||
    identity.hash||identity.searchParams.size!==1||symbols?.length!==instruments.length||
    instruments.some(i=>!symbols.includes(toSymbol(i.code))))
  throw Error('基金简称来源与对照清单不一致')
 const {target}=fundCalendar(responses.calendar,now)
 const securities=instruments.map(({code,name},i)=>{
  const response=responses['fund'+i]
  const units=response?.fieldInfo
  if(!complete(response,'fund_daily',dailyUrl)||
    chinaMarketWindow(new Date(response.receivedAt)).end!==chinaMarketWindow(now).end||
    compact(units?.amount)!=='成交额(千元)'||compact(units?.close)!=='收盘价(元)'||
    compact(units?.pct_chg)!=='涨跌幅(%)'||response.records.some(r=>r.ts_code!==code))
   throw Error('基金日线不完整或单位有变，保留上次数据')
  const matches=response.records.filter(r=>r.trade_date===target)
  const r=matches[0]
  if(matches.length!==1||![r.amount,r.pct_chg,r.close].every(Number.isFinite)||r.amount<0||r.close<=0)
   throw Error(name+' 的 '+target+' 收盘数据未齐，保留上次数据')
  return {name,record:r}
 })
 securities.sort((a,b)=>b.record.amount-a.record.amount)
 return closingTable(mapping.title,securities,[
  {label:'Tushare · 基金日线',url:dailyUrl},
  {label:'Tushare · 交易日历',url:calendarUrl},
  {label:'腾讯财经 · 基金简称',url:identityUrl}
 ],target)
}

const dateArg=offsetDays=>({$date:{format:'yyyyMMdd',timezone,offsetDays}})
function closingRead(entry,reader,window){
 if(entry?.tool!==reader||entry.purpose)return
 const {api_name:api,params,fields,limit,offset}=entry.args
 if(!['trade_cal','fund_daily'].includes(api)||entry.response?.api!==api||
   !params||Object.keys(params).length!==3||params.end_date!==window.end||params.start_date!==window.start||
   Object.keys(entry.args).some(key=>!['api_name','params','fields','limit','offset'].includes(key))||
   fields!==undefined&&(typeof fields!=='string'||!/^[a-z_, ]+$/u.test(fields))||
   limit!==undefined&&(!Number.isInteger(limit)||limit<20||limit>100)||offset!==undefined&&offset!==0)return
 return api==='trade_cal'?params.exchange==='SSE'&&'calendar':params.ts_code
}

// A trade_date lookup can return only the first page of the whole market.
// It cannot stand in for even one targeted read. Ignore it only when every
// row belongs to another security and the provider confirms partial coverage.
function unrelatedMarketPage(entry,reader,scope,window){
 const {args,response}=entry??{},date=args?.params?.trade_date
 if(entry?.tool!==reader||entry.purpose||args?.api_name!=='fund_daily'||
   typeof date!=='string'||!/^\d{8}$/u.test(date)||date<window.start||date>window.end||
   Object.keys(args.params).length!==1||Object.keys(args).some(k=>!['api_name','params','fields','limit','offset'].includes(k)))return false
 const page=response?.pagination,rows=response?.records
 return response?.source==='Tushare'&&response.api==='fund_daily'&&response.sourceUrl===dailyUrl&&
  response.timezone===timezone&&Number.isFinite(Date.parse(response.receivedAt))&&
  page?.possiblyMore===true&&Array.isArray(rows)&&rows.length>0&&rows.length===page.returned&&
  rows.every(r=>r?.trade_date===date&&/^\d{6}\.(?:SH|SZ)$/u.test(r.ts_code)&&!scope.codes.includes(r.ts_code))
}

// Expose only missing parts of a verified batch. Re-evaluate all
// evidence on creation, including the clock, even after a partial read.
export function remainingFundReads(raw,entries,reader,now=new Date()){
 const scope=fundCloseScope(raw)
 if(!scope||!Array.isArray(entries)||!/^ework__t_[a-f\d]+$/iu.test(reader))return
 const window=chinaMarketWindow(now,19)
 let symbols=scope.codes.map(toSymbol),calendar=true
 const missing=new Set(scope.codes)
 try{
  for(const entry of entries){
   if(entry.tool==='public_data_query'){
    if(!symbols)return
    const names=instrumentNames([entry],scope.codes)
    if(!names||!coversFunds(raw,names.instruments))return
    symbols=undefined
   }else{
    if(unrelatedMarketPage(entry,reader,scope,window))continue
    const key=closingRead(entry,reader,window)
    if(key==='calendar'&&calendar){
     fundCalendar(entry.response,now)
     calendar=false
    }else if(!missing.delete(key)||!complete(entry.response,'fund_daily',dailyUrl))return
   }
  }
  return {window,calendar,symbols,codes:[...missing]}
 }catch{return}
}

// Build from this turn's actual read envelopes only. A model cannot
// supply an arbitrary request, tool name or replacement date window.
export function observedFundClose(request,entries,reader,now=new Date()){
 const scope=fundCloseScope(request)
 if(!scope||!Array.isArray(entries)||!/^ework__t_[a-f\d]+$/iu.test(reader))return
 try{
  const window=chinaMarketWindow(now,19)
  entries=entries.filter(row=>!unrelatedMarketPage(row,reader,scope,window))
  if(entries.length!==scope.codes.length+2)return
  const verified=instrumentNames(entries,scope.codes)
  if(!verified||!coversFunds(request,verified.instruments))return
  const reads=new Map(entries.map(entry=>[closingRead(entry,reader,window),entry]))
  const keys=['calendar',...scope.codes],requests=[],responses={}
  for(const [index,key] of keys.entries()){
   const entry=reads.get(key)
   if(!entry)return
   const id=index?'fund'+(index-1):'calendar'
   const args={...entry.args,params:{...entry.args.params,start_date:dateArg(-19),end_date:dateArg(0)}}
   requests.push({key:id,toolId:reader.slice('ework__'.length),args})
   responses[id]=entry.response
  }
  const title='场内基金成交额与收盘表现'
  const mapping={version:1,type:'market',variant:'table',title,
   observedWorkbench:{kind:'fund-close',...verified}}
  const artifact=materializeFundClose(mapping,responses,now)
  const intervalMinutes=scope.automatic?1440:0
  const description=artifact.asOf+' · '+verified.instruments.map(i=>i.name+' '+i.code).join('、')+
   '。按最近已收盘交易日的成交额原值降序排列。成交额由千元换算为亿元，同一行对照涨跌幅（%）和收盘价（元）。点击查明细与原值。简称来自腾讯财经，交易日历和日线来自 Tushare。'
  return {view:{id:'fund-close',type:'market',description,artifact},
   recipe:{requests,mapping,intervalMinutes},
   suggestion:{board:'场内基金收盘对照',card:title,complete:true}}
 }catch{return}
}

// A valid snapshot alone is not sufficient to promise recurring updates.
// Recheck the complete normalized artifact and the host's read grants.
export function verifiedFundRecipe(batch,panel,tools){
 const {view,recipe}=batch
 if(!recipe.requests.every(r=>tools.has('ework__'+r.toolId)))
  throw Error('基金日线只读授权已变化，请重新核对来源。')
 if(!isDeepStrictEqual(panel.artifact,{...view.artifact,title:panel.title}))
  throw Error('收盘对照与本轮来源不一致，请重新核对共同交易日和原始记录。')
 return {...recipe,mapping:{...recipe.mapping,title:panel.title}}
}
