import {isDeepStrictEqual} from 'node:util'
import {projectPlanningResults,projectIncomeReadResults,quoteReceiptSummary} from './workbench-planning-receipts.js'
import {annualMovement,annualRequestContent} from './workbench-tabs.js'
import {incomeWindow,annualLevels,amountColumns,shareColumns} from './workbench-income-scope.js'
import {observedEquities} from './workbench-equity-selection.js'

export {annualMovement,incomeWindow}

const documentation='https://tushare.pro/document/2?doc_id=33'
const required=['revenue','n_income','n_income_attr_p']
const incomeFields=['ts_code','ann_date','f_ann_date','end_date','report_type',...required]
const reportedAmounts=['revenue','n_income_attr_p']
const fromAmounts=scope=>!!(scope?.amountsOnly||scope?.parentShare)
const fieldsFor=scope=>fromAmounts(scope)?incomeFields.filter(f=>f!=='n_income'):incomeFields
const amount=value=>Math.round(value*1e4)/1e4
const ratio=(newer,older)=>amount((newer/older-1)*100)
const date=value=>{
 if(typeof value!=='string'||!/^\d{8}$/u.test(value))return
 const iso=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(-2)
 if(Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso)return iso
}

export function incomeReadHint(scope,tool,sharedQuote=false){
 const {start,end}=scope
 const identities=sharedQuote?'本次同一批腾讯报价也用于核对各公司的证券简称。只按年报部分明确要求的公司读取报表。':
  '本轮若是 2 至 4 家沪深 A 股公司的固定年报对比，宿主可以直接从原表计算。先核实各证券代码，使用一次 public_data_query，operation="query", source="tencent-quotes", parameters_json 为含 symbols 数组的 JSON 字符串，用小写 sh 或 sz 加六位数字，仅核对名称，不展示或使用当前行情。'
 return identities+'同时通过当轮可用的 Tushare 读取工具 '+tool+' 逐家公司查询 api_name="income"，params 含 ts_code（六位代码.SH 或 .SZ）、start_date="'+start+'0101"、end_date="'+(end+1)+'1231"、report_type="1"，fields="'+fieldsFor(scope).join(',')+'"，limit=200。日期覆盖区间后的年报披露。'+
  (scope.parentShare?'本次“净利占营收”按点名的归母净利润除以营业收入计算，保留两个原值和披露日，不与合并净利率混用。':
   scope.amountsOnly?'原样核对逐年营业收入、归母净利润和披露日。两项金额均用人民币元。':
   scope.growth?'宿主按相邻年原始营业收入计算营收同比，以首年为基期，标出各公司同比相差最多的年份，并联动归母净利率、原始金额和披露日。':
   scope.compare?'若已取得完整原表，宿主提供能切换年份、看各科目差额和利润率差、核对原数与披露日的对照视图。':
   '若已取得完整原表，宿主提供增长、利润率、逐年对账等视图。')+'不必重抄数据或编写脚本。遇到同名、代码有疑问、授权或字段不足时按常规查证。'
}

// A complete source alone does not prove that the native comparison answers
// the whole question. Consume only the entities, interval, measures and
// interactions actually available. Any unknown clause keeps the open planner.
export function coversAnnualComparison(text,panel){
 if(panel?.id!=='income-ledger'||typeof text!=='string'||text.length>350)return false
 const scope=incomeWindow(text),rows=panel.artifact?.rows
 if(!scope?.compare||!rows?.length)return false
 if(!!scope.amountsOnly!==isDeepStrictEqual(panel.artifact.columns,amountColumns)||
    !!scope.parentShare!==isDeepStrictEqual(panel.artifact.columns,shareColumns))return false
 const names=new Map(rows.map(r=>[r[0],r.at(-1)]))
 if(names.size<2||names.size>4||rows.length!==names.size*scope.years.length)return false
 return coversAnnualRequest(text,names,scope)
}

function coversAnnualRequest(text,names,scope){
 const count=scope.years.length
 // Only an exact restatement of this period is redundant.
 let rest=annualRequestContent(scope.growth?.remaining??text).normalize('NFKC').replace(/\s+/gu,'')
  .replace(new RegExp('(?:就)?(?:只)?(?:保留|需要)这(?:'+count+'|'+('〇一二三四五六七八九十'[count])+')年','u'),'')
  .replace(/^(?:我在|我想要?)(?=复盘)/u,'')
  .replace(/(?:^|[,。;])(?:保留|附上|带上)(?:能|可以?|可供)(?:核对|核查|查看)((?:归母净利润|营业收入|营收|合并净利润)(?:原数|原值|原始金额))的明细(?=$|[,。;])/gu,',$1')
  .replace(/(?:^|[,。;])我在(?=比较|对比|核对)/gu,',')
  .replace(/(?:^|[,。;])(?:我)?想知道(?=每年|各年|逐年)/gu,',')
  .replace(/(?:只做|只要|仅做|只需)一(?:张卡片|个组件)/u,'')
  .replace(/(?:这|上述)?([两二三四234])家(?=公司|企业|的|归母|营业收入|营收|(?:19|20)\d{2}年)/gu,(word,n)=>
    names.size===(({两:2,二:2,三:3,四:4})[n]??Number(n))?'':word)
  .replace(/(?:这)?几家(?:生物医药|医药|消费|家电|制造业|汽车|半导体|新能源|上市)?(?:公司|企业)(?=的?(?:营业收入|归母净利|营收))/gu,'')
  .replace(/(?:^|[,。;])(?:允许|可以)(?:从|按|根据)原始披露(?:查证|核对)(?=$|[,。;])/gu,',')
  .replace(/(?:^|[,。;])(?:不需要|不用|无需)(?:展示|显示|列出|做)?(?:实时)?行情(?=$|[,。;])/gu,',')
 if(scope.parentShare)rest=rest.replace(scope.parentShare,'归母净利率')
 if(fromAmounts(scope)){
  rest=rest.replace(/(?:用|按)已(?:经)?披露的年报/gu,'年报')
   .replace(/(?:财务|年报)数据只保留这一次查到的结果/gu,'年报固定')
   .replace(/(?:可以|能)?(?:切)?换公司(?=核对)/gu,'切换公司')
   .replace(/原始数值/gu,'原始值')
   .replace(/(?:^|[。;,])来源(?=$|[。;,])/gu,',')
   .replace(/(?:能|可)?看见数据来源和日期/gu,'披露日期')
 }
 if(scope.growth){
  rest=rest.replace(/(?:用|以)营业收入(?:计算|算)(?:各家|各公司|各家公司)?的?/gu,'')
   .replace(/年报(?:数据|数字|原数)/gu,'年报')
   .replace(/(?:也|还)?(?:我)?(?:想|希望|能|可以|支持)?(?:自己|手动|直接)?(?:选中|点选|点击|选择|切换)(?:任意|不同)?(?:年份|年度|报告期|财年)(?:后|来)?/gu,'')
   .replace(/(?:年份|年度)(?=固定)/gu,'')
   .replace(/(?:这段|这份|这部分|这批|上述|该)?历史(?:记录|数据|区间)?(?=(?:不用|不需要|无需|不必|不要)(?:更新|刷新))/gu,'')
   .replace(/再(?=对照|比较|对比|核对)/gu,'')
 }
 const levels=annualLevels(text)
 if(levels)rest=rest.replace(levels.phrase,levels.names.join('和'))
 if(annualMovement(text))rest=rest.replace(/(营业收入|营收|归母净利润|归母净利率|合并净利润|净利率)(?:的)?(?:逐年|历年|年度)?(?:变化|变动)(?:情况)?/u,'$1')
 for(const [name,code] of [...names].sort(([a],[b])=>b.length-a.length)){
  if(typeof name!=='string'||!name||typeof code!=='string'||!/^\d{6}\.(SH|SZ)$/u.test(code))return false
  const number=code.slice(0,6)
  if(!rest.includes(name)&&!rest.includes(number))return false
  rest=rest.replaceAll(name,' ').replaceAll(code,' ').replaceAll(number,' ')
 }
 // These are anchored tokens, not substring deletion. In particular a
 // third issuer, an extra number or an unrecognised field cannot disappear.
 const vocabulary=[
  /^[\s，。！？、,.?;:()（）–—~-]+/u,
  /^(?:年度报告|年度财报|年度利润表|年报|营业收入|营收|归属于母公司|归母|合并|净利润率|净利率|净利润|净利|百分(?:点|比))/u,
  /^(?:报告期|披露日期?|公告日期?|财年|年份|每一年|每年|各年|逐年|历年|年度|年|一直到|截至|到|至|从)/u,
  /^(?:分别|各自|各|同一|同期|公司|和|与|跟|及|并|对比|对照|比较|相差|差多少|差距|差额|差值|差|几个|多少|哪家|更高|更低|高|低|是多少|是什么)/u,
  /^(?:只留(?=\s*(?:年报|到|至))|(?:保留)?(?:原始)?(?:报表)?原值|原始数据|原始数字|原始金额|原始值|原数|原值|原表|查阅|查看|核对|核查|查到(?=归母净利|营收|营业收入|披露日)|查|切换|选(?=年份|年度|报告期|财年)|选择|点击|点开|点一下|公开|真实|数据)/u,
  /^(?:研究|工作台|看板|页面|表格|一张|一个|个|创建|搭建|生成|建立|做|建|搭)/u,
  /^(?:请|帮我|给我|我想|我要|想要|想|看看|看|也要(?=能查|能看|查看)|能|可以|按|把|用|来|在|有|的|了|吗|呢)/u,
  /^(?:定稿|这个|这段|这|时间|区间|范围|定住|固定|静态|快照|保持|就|为|部分|历史复盘|只复盘|复盘|(?:不要|别|不用|无需|不需要|不)(?:自动|滚动)?(?:刷新|更新))/u
 ]
 rest=rest.replaceAll(String(scope.start),' ').replaceAll(String(scope.end),' ')
 while(rest){
  const match=vocabulary.find(r=>r.test(rest))?.exec(rest)
  if(!match)return false
  rest=rest.slice(match[0].length)
 }
 return true
}

function ledgerRow(name,code,r,columns){
 if(columns===shareColumns)return [name,r.year,r.revenue,r.n_income_attr_p,amount(r.n_income_attr_p/r.revenue*100),r.release,code]
 if(columns===amountColumns)return [name,r.year,r.revenue,r.n_income_attr_p,r.release,code]
 return [name,r.year,r.revenue,r.n_income_attr_p,r.n_income,r.margin,r.parentMargin,r.release,code]
}

export function projectFilingResults(request,offer,reads,events,tool,messageId,continuation){
 const ledger=offer?.views?.find(v=>v.id==='income-ledger')
 const {pagesPlan,complete}=offer?.suggestion??{}
 if(!ledger?.artifact?.rows?.length||!tool||
    !(complete===true&&offer.views.length===1||pagesPlan&&offer.views.length===2))return request
 const filings=reads.filter(e=>e.type==='tool/call'&&e.data.name===tool)
 const all=ledger.artifact.rows
 const columns=[shareColumns,amountColumns].find(key=>isDeepStrictEqual(ledger.artifact.columns,key))
 const remaining=new Set(all.map(row=>row.at(-1)))
 if(filings.length!==remaining.size||remaining.size<2||remaining.size>4)return request
 const quotes=pagesPlan?reads.filter(e=>e.type==='tool/call'&&e.data.name==='public_data_query'):[]
 if(pagesPlan&&quotes.length!==1)return request
 let matchedQuote
 const next=projectPlanningResults(request,[...filings,...quotes],events,messageId,(args,source,call)=>{
  if(call===quotes[0]){
   const view=offer.views.find(v=>v.id==='equity-prices')?.publicData
   const summary=quoteReceiptSummary(args,source,view,true)
   if(summary)matchedQuote=source
   return summary
  }
  const code=args?.params?.ts_code
  if(typeof code!=='string'||!remaining.delete(code))return
  const rows=all.filter(row=>row.at(-1)===code)
  const years=rows.map(row=>row[1])
  const series=seriesFor({args,response:source},{code:code.slice(0,6),market:code.slice(7)},years,!!columns)
  if(!series||columns===shareColumns&&series.rows.some(r=>r.revenue<=0)||
     !isDeepStrictEqual(rows,series.rows.map(r=>ledgerRow(rows[0][0],code,r,columns))))return
  return {
   source:source.source,api:source.api,sourceUrl:source.sourceUrl,
   workbench:{binding:ledger.id,company:rows[0][0],ts_code:code,years,scope:'合并年报',
    verified:rows.length,originalRows:source.records.length,
    note:'完整原表已保留，组件直接读取核实的金额和披露日。'}
  }
 })
 if(remaining.size||next===request)return request
 // Both views were selected by the complete-scope checks. Continue
 // only an exact batch with the same issuers on both sides, never a
 // partial, extra, retried or implicitly added tool call.
 if(!continuation||!pagesPlan||!matchedQuote||reads.length!==filings.length+1)return next
 const companies=new Set(all.map(row=>row.at(-1)))
 const dates=new Set(all.map(row=>row[1]))
 const {dataTime,records}=matchedQuote
 if(records.length!==companies.size||dates.size*companies.size!==all.length||
    !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/u.test(dataTime)||
    !records.some(r=>r.time===dataTime)||records.some(r=>r.timezone!=='Asia/Shanghai'||typeof r.time!=='string'||r.time>dataTime||
      !companies.has(r.symbol.slice(2)+'.'+r.symbol.slice(0,2).toUpperCase())))return next
 const years=[...dates].sort()
 const summary='腾讯财经最近报价时间为 '+dataTime+'（北京时间）。已通过 Tushare 核对 '+
  companies.size+' 家公司 '+years[0]+'–'+years.at(-1)+' 年的 '+all.length+' 份合并年报。'
 return continuation.prepare(next,[{name:'research_workbench_create',args:pagesPlan}],continuation.current,summary)
}

function seriesFor(entry,symbol,years,amountsOnly=false){
 const values=amountsOnly?reportedAmounts:required
 const {args,response}=entry
 const code=symbol.code+'.'+symbol.market
 // A query without a report filter can still return a complete, uniform
 // consolidated series. Verify every row below, including other dates.
 const consolidated=v=>v===1||v==='1'
 if(args?.api_name!=='income'||args.params?.ts_code!==code||
    args.params.report_type!==undefined&&!consolidated(args.params.report_type)||
    response?.api!=='income'||response.source!=='Tushare'||response.sourceUrl!==documentation||
    response.pagination?.possiblyMore!==false||!Array.isArray(response.records)||
    response.records.length!==response.pagination.returned||!Array.isArray(response.fields)||!fieldsFor({amountsOnly}).every(f=>response.fields.includes(f)))return
 const byYear=new Map()
 for(const row of response.records){
  if(row?.ts_code!==code||!date(row.end_date)||!consolidated(row.report_type))return
  const year=row.end_date.slice(0,4)
  if(!years.includes(year)||!row.end_date.endsWith('1231'))continue
  const release=date(row.f_ann_date||row.ann_date)
  if(!release||release<date(row.end_date)||!values.every(f=>Number.isFinite(row[f]))||!amountsOnly&&row.revenue<=0)return
  const prev=byYear.get(year)
  // Provider pages may repeat a filing. Drop only exact copies. The source
  // task must investigate conflicting figures or different disclosure dates.
  if(prev&&(prev.release!==release||values.some(f=>prev[f]!==row[f])))return
  const original={release,year,revenue:row.revenue,n_income_attr_p:row.n_income_attr_p}
  byYear.set(year,amountsOnly?original:{...original,n_income:row.n_income,
   margin:amount(row.n_income/row.revenue*100),parentMargin:amount(row.n_income_attr_p/row.revenue*100)})
 }
 if(byYear.size!==years.length)return
 const rows=years.map(y=>byYear.get(y))
 return {code,name:symbol.name,rows}
}

// A provider can return one fully specified filing per call instead of
// a multi-year range. Do not join partial columns, pagination or releases.
// Each of the requested fiscal years must have its own complete receipt.
function separateFilings(group,symbol,years,amountsOnly){
 if(group.length!==years.length)return
 const rows=[]
 for(const year of years){
  const end=year+'1231'
  const entry=group.find(item=>item.args?.params?.period===end)
  // A period lookup may omit the optional report type. As for a
  // range, seriesFor must still verify the consolidated type on every
  // source row, as well as the complete page, identity and filing date.
  if(!entry||!Array.isArray(entry.response?.records)||!entry.response.records.every(row=>row?.end_date===end))return
  const filing=seriesFor(entry,symbol,[year],amountsOnly)
  if(!filing)return
  rows.push(filing.rows[0])
 }
 return {code:symbol.code+'.'+symbol.market,name:symbol.name,rows}
}

// A narrower follow-up may check a single amount in the same filings.
// It can corroborate a full statement, never replace any missing column,
// company, report period or disclosure date in the primary evidence.
function agreesWith(entry,company,amountsOnly){
 const values=amountsOnly?reportedAmounts:required
 const {args,response:r}=entry
 const fields=r?.fields
 if(args?.api_name!=='income'||args.params?.ts_code!==company.code||!['1',1].includes(args.params.report_type)||
    r?.api!=='income'||r.source!=='Tushare'||r.sourceUrl!==documentation||
    r.pagination?.possiblyMore!==false||!Array.isArray(r.records)||r.records.length!==r.pagination.returned||
    !Array.isArray(fields)||!fields.includes('ts_code')||!fields.includes('end_date')||
    !fields.some(f=>f==='ann_date'||f==='f_ann_date'))return false
 const amounts=values.filter(f=>fields.includes(f))
 if(!amounts.length)return false
 const matched=new Set()
 for(const row of r.records){
  if(row?.ts_code!==company.code||!date(row.end_date)||
     ((fields.includes('report_type')||row.report_type!==undefined)&&!['1',1].includes(row.report_type)))return false
  const item=company.rows.find(d=>d.year+'1231'===row.end_date)
  if(!item)continue
  if(item.release!==date(row.f_ann_date||row.ann_date)||
     values.some(k=>(fields.includes(k)||Object.hasOwn(row,k))&&item[k]!==row[k]))return false
  matched.add(item.year)
 }
 return matched.size===company.rows.length
}

const reportingPeriod=scope=>({
 start_date:scope.start+'0101',end_date:(scope.end+1)+'1231',report_type:'1',
})

// Request one consolidated date range per ticker. These restrictions
// shape planning only. Receipts still go through seriesFor and incomeViews.
export function incomeRangeReader(tool,scope,codes){
 const original=tool.parameters,keys=original?.properties
 if(!['api_name','params','fields','limit'].every(k=>keys?.[k]))return
 const fields=fieldsFor(scope).join(',')
 const fixed=value=>({type:'string',enum:[value]})
 const properties={
  ts_code:codes?{type:'string',enum:codes}:{type:'string',description:'六位证券代码加 .SH 或 .SZ'},
  ...Object.fromEntries(Object.entries(reportingPeriod(scope)).map(([key,value])=>[key,fixed(value)])),
 }
 return {...tool,description:'合并利润表。每个证券一次查询全部年度，按披露日范围取数。不传 period。',parameters:{
  ...original,required:['api_name','params','fields','limit'],additionalProperties:false,properties:{
   api_name:fixed('income'),params:{type:'object',required:Object.keys(properties),properties,additionalProperties:false},
   fields:fixed(fields),limit:{type:'integer',enum:[200]},
  },
 }}
}

// A paired board may refer to the same companies once. Read the filings
// only after every issuer matches the original, current quote response.
// Dispatch goes through the ordinary tool loop and its permission checks.
export function continueSharedIncome(request,follow,reader,view,codes,scope){
 const {observed,reads,events,messageId,handoff,current}=follow
 if(!handoff||typeof current!=='function'||reads.length!==1||observed.length!==1||
    reads[0].data.name!=='public_data_query'||!view||!codes?.length)return request
 const quote=observed[0]
 const compact=projectIncomeReadResults(request,reads,events,messageId,reader.name,(args,source)=>{
  if(!isDeepStrictEqual(quote.args,args)||!isDeepStrictEqual(quote.response,source))return
  const receipt=quoteReceiptSummary(args,source,view,true)
  if(!receipt)return
  const verified=receipt.workbench.symbols.map(s=>s.slice(2)+'.'+s.slice(0,2).toUpperCase())
  if(!isDeepStrictEqual(verified,codes))return
  return {source:args.source,verified,dataTime:receipt.workbench.dataTime}
 })
 if(compact===request){handoff.unverified?.();return request}
 const calls=codes.map(ts_code=>({name:reader.name,args:{
  api_name:'income',params:{ts_code,...reportingPeriod(scope)},
  fields:fieldsFor(scope).join(','),limit:200,
 }}))
 return handoff.prepare(compact,calls,current)
}

function incomeSelection(raw,observed,tool,quotePage){
 const all=observedEquities(quotePage??raw,observed)
 const names=raw.replace(/\s/gu,'')
 const symbols=quotePage?all?.filter(s=>names.includes(s.name)||
  new RegExp('(?<![0-9])'+s.code+'(?![0-9])').test(raw)):all
 const entries=observed.filter(e=>e.tool===tool&&e.args?.api_name==='income')
 if(!symbols||symbols.length<2||symbols.length>4||
    entries.some(e=>!symbols.some(s=>e.args?.params?.ts_code===s.code+'.'+s.market)))return
 return {symbols,entries}
}

// Continue only from an exact identity match. A partial statement, a
// duplicate request or an unfamiliar metric requires ordinary planning.
export function pendingIncomeCodes(raw,observed,tool,quotePage){
 const scope=incomeWindow(raw)
 if(!scope?.compare||!observed?.length)return
 const selection=incomeSelection(raw,observed,tool,quotePage)
 if(!selection||observed.length!==selection.entries.length+1)return
 const {symbols,entries}=selection
 const names=new Map(symbols.map(s=>[s.name,s.code+'.'+s.market]))
 if(names.size!==symbols.length||!coversAnnualRequest(raw,names,scope))return
 const codes=[]
 for(const symbol of symbols){
  const code=names.get(symbol.name)
  const matches=entries.filter(e=>e.args.params.ts_code===code)
  if(matches.length>1||matches.length&&!seriesFor(matches[0],symbol,scope.years,fromAmounts(scope)))return
  if(!matches.length)codes.push(code)
 }
 return codes.length?codes:undefined
}

// The read tool name comes from the parent's authorized built-in registry,
// never from a model field. Retain all companies or fall back as a group.
export function incomeViews(raw,observed,tool,quotePage){
 const scope=incomeWindow(raw)
 if(!scope||!tool||!Array.isArray(observed))return []
 // In a mixed board the quote page can include additional companies.
 // First verify its complete batch, then narrow by *explicit* report names.
 // The page planner also rejects any unconsumed report clause.
 const selection=incomeSelection(raw,observed,tool,quotePage)
 if(!selection)return []
 const {symbols,entries}=selection
 const companies=symbols.map(symbol=>{
  const group=entries.filter(e=>e.args.params.ts_code===symbol.code+'.'+symbol.market)
  for(const entry of group){
   const company=seriesFor(entry,symbol,scope.years,fromAmounts(scope))
   if(company&&group.every(e=>e===entry||agreesWith(e,company,fromAmounts(scope))))return company
  }
  return separateFilings(group,symbol,scope.years,fromAmounts(scope))
 })
 if(!companies.every(Boolean))return []
 const {start,end,years}=scope,period=start+'–'+end+' 年报'
 const subject=companies.map(s=>s.name).join('、')
 const maxRelease=companies.flatMap(c=>c.rows.map(d=>d.release)).sort().at(-1)
 const provider='Tushare · 合并利润表'
 const basis='合并利润表采用营业收入。净利率的分子包含少数股东损益，归母净利率的分子只计归属母公司股东的净利润。'
 const base={version:1,asOf:period+' · 历史快照 · 末次披露 '+maxRelease,
  sources:[{label:provider,url:documentation},{label:'腾讯财经 · 仅核对证券简称',url:'https://gu.qq.com/'}]}
 const parent=/归母(?:净利率|净利润率)/u.test(raw)&&!/合并净利率|含少数股东/u.test(raw)
 const column=parent?'parentMargin':'margin'
 const view=(id,description,artifact)=>({id,type:artifact.type,description:period+' · '+subject+' · '+description,artifact})
 if(scope.parentShare){
  if(companies.some(c=>c.rows.some(row=>row.revenue<=0||!Number.isFinite(amount(row.n_income_attr_p/row.revenue*100)))))return []
  return [view('income-ledger','逐年营业收入、归母净利润及由两项原值计算的归母净利率，含证券代码、披露日与来源',{
   ...base,type:'market',variant:'table',note:'归母净利率 = 归母净利润 ÷ 营业收入 × 100%。金额为合并年报原值，单位为人民币元。披露日优先采用实际公告日。',
   columns:[...shareColumns],rows:years.flatMap((_,i)=>companies.map(c=>ledgerRow(c.name,c.code,c.rows[i],shareColumns)))
  })]
 }
 if(scope.amountsOnly)return [view('income-ledger','逐年营业收入与归母净利润原值，含证券代码、披露日与来源',{
  ...base,type:'market',variant:'table',note:'合并年报原值，单位为人民币元。披露日优先采用实际公告日，其次采用公告日期。',
  columns:[...amountColumns],rows:years.flatMap((_,i)=>companies.map(c=>ledgerRow(c.name,c.code,c.rows[i],amountColumns)))
 })]
 const growth=companies.map(c=>({name:c.name,values:c.rows.slice(1).map((row,i)=>ratio(row.revenue,c.rows[i].revenue))}))
 const profile=companies.flatMap(c=>{
  const first=c.rows[0],last=c.rows.at(-1)
  const annual=amount((Math.pow(last.revenue/first.revenue,1/(years.length-1))-1)*100)
  return [
   {label:c.name+' · 营收复合增速',value:annual,unit:'%',change:years.length-1+' 年复合',
    '期初营业收入（元）':first.revenue,'期末营业收入（元）':last.revenue,'累计增长（%）':ratio(last.revenue,first.revenue)},
   {label:c.name+' · '+(parent?'归母净利率':'合并净利率'),value:last[column],unit:'%',change:end+' 年报',
    '合并净利润（元）':last.n_income,'归母净利润（元）':last.n_income_attr_p,'营业收入（元）':last.revenue}
  ]
 })
 const views=[
  view('income-summary','各公司营收复合年增长率和末年'+(parent?'归母':'合并')+'净利率',{
   ...base,type:'kpi',subject,range:period,items:profile,sources:base.sources.map(({label,url})=>({name:label,url})),
   note:basis+'营收复合年增长率按首末年营业收入之比的 '+(end-start)+' 次方根减一。'
  }),
  view('income-growth','区间内各年营收同比，首年为基期，分组柱形图',{
   ...base,type:'chart',variant:'groupedBar',unit:'%',labels:years.slice(1),series:growth,
   detailColumns:['报告期',...companies.map(c=>c.name+' 营业收入（元）')],
   detailRows:years.slice(1).map((year,i)=>[year,...companies.map(c=>c.rows[i+1].revenue)]),
   note:'本年营业收入除以上年营业收入减一。以 '+start+' 年为基期，不引入区间外报告。'
  }),
  view('income-margin','各年'+(parent?'归母':'合并')+'净利率走势，支持矩阵核对',{
   ...base,type:'chart',variant:'line',unit:'%',labels:years,note:basis,
   series:companies.map(c=>({name:c.name,values:c.rows.map(r=>r[column])})),
   detailColumns:['报告期',...companies.flatMap(c=>[c.name+(parent?' 归母净利润（元）':' 合并净利润（元）'),c.name+' 营业收入（元）'])],
   detailRows:years.map((year,i)=>[year,...companies.flatMap(c=>[c.rows[i][parent?'n_income_attr_p':'n_income'],c.rows[i].revenue])])
  }),
  view('income-ledger',scope.growth?'以首年为基期的营收同比及最高与最低增速之差，联动逐年归母净利率、原始金额与披露日，建议宽卡':'可切换年份的同期对照，含金额差和百分点差。逐年营业收入、归母净利润、合并净利润、两种净利率和披露日原始明细，建议宽卡',{
   ...base,type:'market',variant:'table',note:basis+'币种为人民币。披露日取实际公告日，若未披露该字段则用公告日期。',
   columns:['公司','年报','营业收入（元）','归母净利润（元）','合并净利润（元）','净利率（%）','归母净利率（%）','披露日','证券代码'],
   rows:years.flatMap((_,i)=>companies.map(c=>ledgerRow(c.name,c.code,c.rows[i])))
  })
 ]
 return scope.compare?views.filter(v=>v.id==='income-ledger'):views
}
