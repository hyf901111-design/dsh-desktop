import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {fundCalendar,fundCloseScope,observedFundClose,remainingFundReads} from './workbench-fund-close.js'
import {bindingPlanningContext,singleBindingPlan} from './workbench-bindings.js'
import {fundNavPages} from './workbench-fund-nav.js'
import {planningReceipt,projectDailyReadResults,projectPlanningResults,quoteGuide,componentGuide} from './workbench-planning-receipts.js'

const identity='public_data_query'
const fields={trade_cal:'exchange,cal_date,is_open,pretrade_date',fund_daily:'ts_code,trade_date,close,pct_chg,amount'}
const one=values=>({type:'string',enum:values})
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})

// Exact repeats can have a different fetch timestamp. Never discard
// differences in records, units, pagination or any other source metadata.
function sameRead(expected,actual){
 if(isDeepStrictEqual(expected,actual))return true
 return expected?.source==='Tushare'&&Object.hasOwn(fields,expected.api)&&
  Number.isFinite(Date.parse(actual?.receivedAt))&&Number.isFinite(Date.parse(expected.receivedAt))&&
  isDeepStrictEqual(expected,{...actual,receivedAt:expected.receivedAt})
}

// Match only the current turn's authorized read results. A request for
// the full directory, another API or a failed read restores normal planning.
function matchCalls(reads,entries,reader,catalog,events){
 const matched=new Map(),repeated=new Set()
 const calls=[]
 for(const call of reads){
  if(call.type!=='tool/call')return
  const {name,arguments:raw}=call.data
  const args=typeof raw==='string'?JSON.parse(raw):raw
  if(name==='skill'&&quoteGuide(args))continue
  if(catalog&&name===catalog.name&&Object.hasOwn(fields,args.api_name)&&
     Object.keys(args).length===1)continue
  if(![reader.name,identity].includes(name))return
  const row=entries.find(v=>v.tool===name&&isDeepStrictEqual(v.args,args))
  if(!row||!call.data.callId||calls.some(c=>c.data.callId===call.data.callId))return
  const prior=matched.get(row)
  if(prior){
   if(name!==reader.name||!Object.hasOwn(fields,args.api_name))return
   repeated.add(row)
   for(const r of [prior,call]){
    const receipt=planningReceipt(r,events)
    if(!receipt||!sameRead(row.response,receipt.source))return
   }
  }
  matched.set(row,call)
  calls.push(call)
 }
 if(matched.size===entries.length&&calls.length<=10)return {calls,repeated}
}

function planRead(request,tools,raw,reader,remaining,catalog){
 const quote=tools.find(t=>t.name===identity)
 const fallback=tools.find(t=>t.name==='research_workbench_source_catalog')
 if(!quote||!fallback)return
 const {window,codes,calendar,symbols}=remaining
 const offers=[],guide=[]
 if(symbols){
  const args={operation:one(['query']),source:one(['tencent-quotes']),parameters_json:one([JSON.stringify({symbols})])}
  offers.push({...quote,description:'一次核对这批 ETF 名称及代码。不将实时价用作收盘数据。',parameters:object(args)})
  guide.push('用 public_data_query 一次核实名单，按给定的 symbols 查询腾讯行情。')
 }
 // If the user specifies a sequence, verify the exchange calendar before
 // asking for fund bars. Otherwise these independent reads can run together.
 const first=calendar&&/先(?:用|查|核对|确认)[^，。,；]{0,20}(?:trade_cal|日历|开市日|交易日)/iu.test(raw)
 const daily=!first&&codes.length
 if(calendar||daily){
  const params={start_date:one([window.start]),end_date:one([window.end])}
  const apis=[]
  if(calendar){
   params.exchange=one(['SSE'])
   apis.push('trade_cal')
   guide.push('一次 trade_cal，params 另填 exchange="SSE"，不填 ts_code。')
  }
  if(daily){
   params.ts_code=one(codes)
   apis.push('fund_daily')
   guide.push('对 '+codes.join('、')+' 逐只并行读取 fund_daily，各一次。每次都带一个 ts_code 和起止日期，不用全市场的 trade_date，不填 exchange。')
  }
  const required=apis.length===1?Object.keys(params):['start_date','end_date']
  offers.push({...reader,description:'核实交易日及基金收盘记录。'+apis.map(api=>api+' 的 fields="'+fields[api]+'"').join('。'),
   parameters:object({api_name:one(apis),params:object(params,required),fields:one(apis.map(api=>fields[api]))})})
  // Offer the existing read-only field directory for explicitly named
  // provider queries. Limit it to the APIs still needed by this step.
  if(catalog&&tools.includes(catalog)&&catalog.parameters?.properties?.api_name&&
     /Tushare|fund_daily|trade_cal/iu.test(raw)){
   offers.push({...catalog,description:'仅当需要确认字段定义或单位时读取对应接口目录。',parameters:object({api_name:one(apis)})})
  }
  guide.push('参数和单位已按接口定义提供，直接取数。调用 '+reader.name+' 时每次在 params 内填 start_date="'+window.start+'"、end_date="'+window.end+'"，fields 取对应接口的完整字段串。')
 }
 if(!offers.length)return
 offers.push({...fallback,description:'需要其他指标、来源、时间范围或自定义设计时回到完整规划。'})
 return {...request,tools:offers,system:[request.system,
  '先核实场内 ETF 收盘数据，随后再创建工作台。'+guide.join(''),
  '本步各项查询同时发出，不拆日期，不重复已完成项。'+(first?'日历核验后下一步再查各基金日线。':'')+
  '宿主将核对开市日、单位、名称、显示列和更新时点。无需运行脚本、抄写金额或编写网页。范围不一致就调用 research_workbench_source_catalog。'
 ].filter(Boolean).join('\n')}
}

// Register an opaque, single-use continuation only for an exact match on
// the current tool receipts. The normal loop owns tool dispatch, approvals,
// durable results, cancellation and any recovery after a rejected call.
export function registerFundHandoff(ctx,logger=console){
 // Use only fixed reason codes. Do not include prompts, tools, source
 // fields, account data or the contents of any injected reference.
 const resumed=reason=>logger.warn('[workbench] planning resumed: '+reason)
 const key=Symbol('verifiedFundStep'),pending=new WeakMap()
 const dispose=ctx.on('llm/stream',(request,next)=>{
  const token=request[key],job=pending.get(token)
  if(!job)return next()
  pending.delete(token)
  request.signal?.throwIfAborted()
  const reason=request.purpose?'auxiliary':Date.now()>job.until?'expired':!job.current()?'stale':
   !isDeepStrictEqual(request.tools,job.tools)?'tools':!isDeepStrictEqual(request.messages,job.messages)?
    appendedReference(job.messages,request.messages)?'memory':'messages':undefined
  if(reason){resumed(reason);return next()}
  return streamStep(job.blocks,request.signal)
 },{global:true})
 return {dispose,unverified:()=>resumed('receipt'),prepare:(request,calls,current,text)=>{
  if(request.purpose||!calls.length||calls.some(c=>!request.tools?.some(t=>t.name===c.name)))return request
  const token={},blocks=calls.map(c=>({type:'tool-call',id:randomUUID(),name:c.name,arguments:JSON.stringify(c.args)}))
  if(text)blocks.unshift({type:'text',text})
  pending.set(token,{blocks,current,until:Date.now()+10000,tools:request.tools,messages:request.messages})
  return {...request,[key]:token}
 }}
}

function appendedReference(before,after){
 if(!Array.isArray(before)||!Array.isArray(after)||after.length!==before.length+1)return false
 const source=after.at(-1)?.source
 return source?.kind==='plugin'&&source.plugin==='dsh-memory-runtime'&&isDeepStrictEqual(before,after.slice(0,-1))
}

async function* streamStep(blocks,signal){
 for(const [index,block] of blocks.entries()){
  signal?.throwIfAborted()
  yield {type:'block-start',index,blockType:block.type}
  yield block.type==='text'?{type:'text-delta',index,text:block.text}:
   {type:'tool-call-delta',index,id:block.id,name:block.name,argumentsDelta:block.arguments}
  signal?.throwIfAborted()
  yield {type:'block-end',index,block}
 }
 yield {type:'finish',reason:{kind:'tool-calls'}}
}

function closingSummary({asOf,rows}){
 // Report observed facts only. Whether the board was created or an
 // automatic update was registered is known only from its later receipt.
 const [first,second]=rows
 const name=/^[\p{L}\p{N}·（）() -]+$/u.test(first[0])?first[0]:first[4]
 const amount=first[1]===0?'0 元':first[1]<0.01?first[6]:first[1].toFixed(2)+' 亿元'
 const top=first[1]>second[1]?'成交额最高的是'+name+'（'+amount+'）':'最高成交额为 '+amount
 return asOf+' 收盘，这 '+rows.length+' 只基金中'+top+'。日线来自 Tushare，简称来自腾讯财经。'
}

export function fundPlanningContext(request,tools,raw,{reader,catalog,reads=[],observed=[],events=[],messageId,now=new Date(),handoff,current}){
 const scope=fundCloseScope(raw)
 if(!scope||!reader||!tools.includes(reader)||!reader.parameters?.properties?.api_name||
    !reader.parameters.properties.params||!reader.parameters.properties.fields||
    !Array.isArray(observed)||reads.length>14||!tools.some(t=>t.name==='research_workbench_create'))return
 let matched
 try{matched=matchCalls(reads,observed,reader,catalog,events)}catch{return}
 if(!matched)return
 const {calls,repeated}=matched
 const pending=remainingFundReads(raw,observed,reader.name,now)
 if(!pending)return
 if(pending.symbols||pending.calendar||pending.codes.length){
  const next=planRead(request,tools,raw,reader,pending,catalog)
  // Only reduce the handoff when both prerequisites have passed the
  // source checks above and no fund bars or unrelated pages were read.
  if(!next||pending.symbols||pending.calendar||observed.length!==2)return next
  const calendar=observed.find(e=>e.tool===reader.name&&e.args.api_name==='trade_cal')
  if(!calendar)return next
  const {target,open}=fundCalendar(calendar.response,now)
  const compact=projectDailyReadResults(next,calls,events,messageId,reader.name,(args,response,call)=>{
   const entry=observed.find(e=>e.tool===call.data.name&&isDeepStrictEqual(e.args,args))
   if(!entry||!sameRead(entry.response,response))return
   if(entry===calendar)return {source:'trade_cal',exchange:'SSE',window:pending.window,latestClose:target,todayOpen:open}
   if(entry.tool===identity)return {source:args.source,instruments:response.records.map(({code,name})=>({code,name}))}
  })
  if(compact===next)return next
  const guided={...compact,system:[compact.system,
   '本步可用接口已切换。代码与最近完整开市日 '+target+' 已核实，直接用 '+reader.name+
   ' 调用 fund_daily。trade_cal 是上一步的选项。先完成各只基金的区间查询，拿到日线回执再创建工作台。'
  ].join('\n')}
  if(!handoff||repeated.size)return guided
  const {start:start_date,end:end_date}=pending.window
  const daily=pending.codes.map(ts_code=>({name:reader.name,args:{api_name:'fund_daily',
   params:{start_date,end_date,ts_code},fields:fields.fund_daily}}))
  return handoff.prepare(guided,daily,()=>current()&&stillClosed(calendar.response,target))
 }
 const closed=observedFundClose(raw,observed,reader.name,now)
 if(!closed)return
 const {view,suggestion}=closed
 const planned=bindingPlanningContext(request,tools,[view],
  scope.automatic?'盘后按交易日历检查，休市保留最近收盘数据，以组件绑定和实际刷新状态为准。':'保留本次收盘结果，不启用自动更新。',
  suggestion,true)
 // Only shorten the outbound model context. Keep every durable source
 // record for the actual table, date verification and refresh recipe.
 const result=projectPlanningResults(planned,calls,events,messageId,(args,response,call)=>{
  const receipt=observed.find(e=>e.tool===call.data.name&&isDeepStrictEqual(e.args,args))
  if(!receipt)return
  const agrees=repeated.has(receipt)?sameRead:isDeepStrictEqual
  if(!agrees(receipt.response,response))return
  if(args.api_name==='fund_daily'&&args.params?.trade_date)
   return {source:args.api_name,excluded:'unrelated-page'}
  return {source:args.api_name??args.source,verified:args.params?.ts_code??response.records.length,
   session:view.artifact.asOf,binding:view.id}
 })
 if(!handoff||result===planned||repeated.size||observed.length!==scope.codes.length+2)return result
 const calendar=observed.find(row=>row.args.api_name==='trade_cal')
 const call={name:'research_workbench_create',args:singleBindingPlan(view,suggestion)}
 return handoff.prepare(result,[call],()=>current()&&stillClosed(calendar.response,view.artifact.asOf.replaceAll('-','')),
  closingSummary(view.artifact))
}


// A dated comparison needs one verified identity and one complete NAV
// history per fund. Keep the general catalog available until all arrive.
export function navPlanningContext(request,tools,scope,{reader,catalog,reads,observed,events,messageId,handoff,current}){
 const fallback=tools.find(t=>t.name==='research_workbench_source_catalog')
 if(!scope||!reader?.parameters?.properties?.api_name||!reader.parameters.properties.params||
    !reader.parameters.properties.fields||!reader.parameters.properties.limit||!fallback||
    !tools.includes(reader)||!tools.some(t=>t.name==='research_workbench_create')||!Array.isArray(observed))return
 const calls=[]
 try{
  for(const event of reads){
   if(event.type!=='tool/call')return
   const {name,arguments:input}=event.data
   const args=typeof input==='string'?JSON.parse(input):input
   if(name==='skill'&&(quoteGuide(args)||componentGuide(args)))continue
   if(catalog&&name===catalog.name&&Object.keys(args).length===1&&['fund_nav','fund_basic'].includes(args.api_name))continue
   if(name!==reader.name||!observed.some(t=>t.tool===name&&isDeepStrictEqual(t.args,args)))return
   calls.push(event)
  }
 }catch{return}
 if(calls.length!==observed.length)return
 const proposal=fundNavPages(scope,observed,reader.name)
 if(!proposal)return
 const {pending,view,suggestion}=proposal
 if(pending){
  const fields=[...new Set(pending.map(r=>r.fields))],identifiers=[...new Set(pending.map(r=>r.params.ts_code))]
  const types=[...new Set(pending.map(r=>r.api_name))],values=pending.map(r=>JSON.stringify(r))
  const params={ts_code:one(identifiers)}
  if(types.includes('fund_nav'))Object.assign(params,{start_date:one([scope.start]),end_date:one([scope.end])})
  if(types.includes('fund_basic'))params.market=one(['O'])
  const read={...reader,description:'按指定代码查基金名称或区间内全部单位净值，日期只用净值日期。每个参数组合读取一次。',
   parameters:object({api_name:one(types),params:object(params,types.length===1?Object.keys(params):['ts_code']),
    fields:one(fields),limit:{type:'integer',enum:[...new Set(pending.map(r=>r.limit))]}})}
  return {...request,tools:[read,fallback],system:[request.system,
   '这是已结束的基金净值区间。逐个并行调用 '+reader.name+'，仅余以下参数组合，各一次：',
   ...values,
   '宿主核对当轮净值与基金代码后直接按日对齐，保留空值、名称、公告日和原表。无需另写网页或转抄数据。范围不符时用 research_workbench_source_catalog 恢复完整规划。'
  ].filter(Boolean).join('\n')}
 }
 const planned=bindingPlanningContext(request,tools,[view],'只读历史快照，不启用刷新。',suggestion,true)
 const compact=projectPlanningResults(planned,calls,events,messageId,(args,response,call)=>{
  const source=observed.find(e=>e.tool===call.data.name&&isDeepStrictEqual(e.args,args))
  if(source&&isDeepStrictEqual(source.response,response))
   return {source:args.api_name,code:args.params.ts_code,rows:response.records.length,binding:view.id}
 })
 if(!handoff||compact===planned||!current)return compact
 const action={name:'research_workbench_create',args:singleBindingPlan(view,suggestion)}
 return handoff.prepare(compact,[action],current)
}

function stillClosed(calendar,target){
 try{return fundCalendar(calendar,new Date()).target===target}catch{return false}
}
