import {readFileSync} from 'node:fs'
import {expect,it,vi} from 'vitest'
import {evaluateMapping} from '../packages/dsh-research-task-runtime/component-data-refresh.js'
import {fundCloseScope,observedFundClose,materializeFundClose} from '../packages/dsh-research-task-runtime/workbench-fund-close.js'

// Opt in with unmodified tool events of a real, completed data read.
// No prices, labels or synthetic calendars are checked into the repo.
const closingReceipt=process.env.EWORK_VERIFY_FUND_CLOSE
async function closingEvidence(file=closingReceipt){
 const {request,rows:events}=JSON.parse(readFileSync(file,'utf8'))
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const reads=events.filter(e=>e.type==='tool/call')
 const messageId=events.find(e=>e.type==='user/message').data.id
 const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas:reads.map(e=>e.data)})
 const bar=observed.find(o=>o.args.api_name==='fund_daily')
 const now=new Date(bar.response.receivedAt)
 const reader=bar.tool
 return {observed,request,now,reader,events,reads,messageId}
}

it.runIf(closingReceipt)('requires exact ETF identities, a complete session and observed fund reads',async()=>{
 const {observed,request,now,reader}=await closingEvidence()
 const result=observedFundClose(request,observed,reader,now)
 const {view,recipe}=result
 const quotes=observed.find(o=>o.args.source==='tencent-quotes').response.records
 const bars=observed.filter(o=>o.args.api_name==='fund_daily')
 const calendar=observed.find(o=>o.args.api_name==='trade_cal')
 expect(view.artifact.rows).toHaveLength(bars.length)
 expect(recipe.intervalMinutes).toBe(1440)
 expect(recipe.requests).toHaveLength(bars.length+1)
 const responses={}
 for(const r of recipe.requests){
  const args=evaluateMapping(r.args,{},now)
  const hit=observed.find(o=>o.args.params?.ts_code===args.params.ts_code&&o.args.api_name===args.api_name)
  expect('ework__'+r.toolId).toBe(hit.tool)
  expect(args).toEqual(hit.args)
  responses[r.key]=hit.response
 }
 expect(materializeFundClose(recipe.mapping,responses,now)).toEqual(view.artifact)
 const day=view.artifact.asOf.replaceAll('-','')
 expect(calendar.response.records.find(r=>r.cal_date===day).is_open).toBe(1)
 let last=Infinity
 for(const [name,amount,pct,close,code,date,source]of view.artifact.rows){
  const found=bars.find(o=>o.args.params.ts_code===code)
  const row=found.response.records.find(r=>r.trade_date===day)
  expect(name).toBe(quotes.find(r=>r.code===code.slice(0,6)).name)
  expect(date).toBe(view.artifact.asOf)
  expect(close).toBe(row.close)
  expect(pct).toBe(row.pct_chg)
  expect(source).toBe(row.amount+' 千元')
  expect(amount).toBeCloseTo(row.amount/100000,9)
  expect(amount).toBeLessThanOrEqual(last)
  last=amount
 }
 for(const item of observed)
  expect(observedFundClose(request,observed.filter(o=>o!==item),reader,now)).toBeUndefined()
 expect(observedFundClose(request,observed,undefined,now)).toBeUndefined()
 expect(observedFundClose(request,[...observed,calendar],reader,now)).toBeUndefined()
 for(const tail of ['只用 Tushare','实时更新','还要净值走势','只看剔除一只后的快照','加一页公告','把日线明细都列出来'])
  expect(fundCloseScope(request+tail),tail).toBeUndefined()
 const {instruments}=recipe.mapping.observedWorkbench
 const reordered={...recipe.mapping,observedWorkbench:{...recipe.mapping.observedWorkbench,instruments:instruments.slice().reverse()}}
 expect(()=>materializeFundClose(reordered,responses,now)).toThrow()
 const repeated={...recipe.mapping,observedWorkbench:{...recipe.mapping.observedWorkbench,instruments:[...instruments,instruments[0]]}}
 expect(()=>materializeFundClose(repeated,responses,now)).toThrow(/身份/)
 for(const key of Object.keys(responses)){
  const partial={...responses}
  delete partial[key]
  expect(()=>materializeFundClose(recipe.mapping,partial,now)).toThrow()
 }
})

const fundVisit=process.env.EWORK_VERIFY_WEEKEND_FUND
it.runIf(fundVisit)('uses a requested last close on non-trading days without treating a weekend as a dated report',async()=>{
 const {observed,request,reader,now}=await closingEvidence(fundVisit)
 const {remainingFundReads}=await import('../packages/dsh-research-task-runtime/workbench-fund-close.js')
 const identity=observed.find(o=>o.args.source==='tencent-quotes')
 const codes=identity.response.records.map(r=>r.code+(r.symbol.startsWith('sh')?'.SH':'.SZ'))
 const clause='周末看上一个交易日就好'
 expect(request).toContain(clause)
 const prompts=[
  request,
  request.replace(clause,'遇到节假日就显示最近的收盘价'),
  request.replace(clause,'非交易日沿用上一交易日的行情'),
  request.replace(clause,'周末和节假日保留最近一个开市日的数据'),
  request.replace('交易日期','交易日').replace('谁最活跃','哪个成交金额最高'),
 ]
 for(const text of prompts){
  expect(fundCloseScope(text),text).toEqual({codes,automatic:true})
  expect(remainingFundReads(text,[identity],reader,now),text).toMatchObject({calendar:true,codes})
 }
 for(const phrase of ['周末也更新','周末看上一个交易日和本周走势','周末只看上个周五','周末显示前两个交易日',
   '节假日看过去五个交易日','仅限节假日','在非交易日统计平均成交额','上一交易日的涨跌幅也单列','加上成交量','按收盘价降序']){
  const text=request.replace(clause,phrase)
  expect(remainingFundReads(text,[identity],reader,now),text).toBeUndefined()
 }
 // This stored first attempt lacks an exchange calendar. Never install
 // a recurring recipe by guessing the last open day from quoted dates.
 expect(observedFundClose(request,observed,reader,now)).toBeUndefined()
})

const creationTrace=process.env.EWORK_VERIFY_FUND_DISCOVERY
const exactBatch=process.env.EWORK_VERIFY_EXACT_FUND_HANDOFF
it.runIf(exactBatch&&creationTrace)('continues only verified fund steps once through ordinary tool calls',async()=>{
 const {request,events,now,reader:name,messageId,observed:all}=await closingEvidence(exactBatch)
 const {schemas}=JSON.parse(readFileSync(creationTrace,'utf8'))
 const reader=schemas.find(t=>t.name===name),catalog=schemas.find(t=>t.name.startsWith('ework__')&&t!==reader)
 const {fundPlanningContext,registerFundHandoff}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const hooks=new Map(),handoff=registerFundHandoff({on:(k,v)=>{hooks.set(k,v);return()=>hooks.delete(k)}})
 const stream=options=>hooks.get('llm/stream')(options,()=>null)
 const blocks=async plan=>{
  const out=[]
  for await(const chunk of stream(plan))if(chunk.type==='block-end')out.push(chunk.block)
  expect(stream(plan)).toBeNull()
  return out
 }
 const plan=(logs,current=()=>true)=>{
  const reads=logs.filter(e=>e.type==='tool/call')
  const observed=captureWorkbenchObservedSources({session:{events:logs},messageId,schemas:reads.map(e=>e.data)})
  const messages=logs.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
  return fundPlanningContext({messages},schemas,request,{reader,catalog,now,reads,observed,events:logs,messageId,handoff,current})
 }
 // Use the recorded receipt clock, including for test runs on other days.
 vi.useFakeTimers({toFake:['Date']})
 try{
  vi.setSystemTime(now)
  const first=events.filter(e=>e.type==='user/message'||e.data.step===1)
  const daily=await blocks(plan(first))
  const bars=all.filter(e=>e.args.api_name==='fund_daily')
  expect(new Set(daily.map(b=>b.id)).size).toBe(bars.length)
  expect(daily.map(b=>[b.name,JSON.parse(b.arguments)])).toEqual(expect.arrayContaining(bars.map(b=>[b.tool,b.args])))
  const [summary,create]=await blocks(plan(events))
  const {view}=observedFundClose(request,all,name,now)
  expect(summary.text).toContain(view.artifact.asOf)
  expect(summary.text).toContain(view.artifact.rows[0][0])
  expect(summary.text).not.toMatch(/已创建|接下来|已刷新|[\p{Script=Han}] 的成交额/u)
 expect(summary.text).toContain(view.artifact.rows[0][1].toFixed(2)+' 亿元')
  expect(create.name).toBe('research_workbench_create')
  expect(JSON.parse(create.arguments).panels).toEqual([{binding:view.id,type:view.type,title:view.artifact.title,layout:'wide'}])
  expect(stream({...plan(first),tools:[]})).toBeNull()
  expect(stream({...plan(events),messages:[]})).toBeNull()
  expect(stream(plan(first,()=>false))).toBeNull()
  expect(stream({...plan(first),purpose:'title'})).toBeNull()
  expect(stream({...plan(events.slice(0,-1))})).toBeNull()
  const controller=new AbortController()
  controller.abort()
  expect(()=>stream({...plan(events),signal:controller.signal})).toThrow()
  const late=plan(first)
  vi.setSystemTime(+now+11000)
  expect(stream(late)).toBeNull()
  vi.setSystemTime(+now+86400000)
  expect(stream(plan(events))).toBeNull()
 }finally{
  vi.useRealTimers()
  handoff.dispose()
 }
})

const orderedBatch=process.env.EWORK_VERIFY_FUND_HANDOFF
it.runIf(orderedBatch&&creationTrace)('switches a verified calendar to daily reads without resending quote prices or calendar rows',async()=>{
 const {request,events,now,reader:name,messageId}=await closingEvidence(orderedBatch)
 const {schemas}=JSON.parse(readFileSync(creationTrace,'utf8'))
 const {fundPlanningContext}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const {fundCalendar}=await import('../packages/dsh-research-task-runtime/workbench-fund-close.js')
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const first=events.filter(e=>e.type==='user/message'||e.data.step===1)
 const reads=first.filter(e=>e.type==='tool/call')
 const observed=captureWorkbenchObservedSources({session:{events:first},messageId,schemas:reads.map(e=>e.data)})
 const calendar=observed.find(e=>e.args.api_name==='trade_cal')
 const target=fundCalendar(calendar.response,now).target
 const quote=observed.find(e=>e.tool==='public_data_query')
 const reader=schemas.find(t=>t.name===name),catalog=schemas.find(t=>t.name.startsWith('ework__')&&t!==reader)
 const messages=first.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const original=JSON.stringify(events)
 const opens=(options={},context=messages)=>fundPlanningContext({messages:context},schemas,request,
   {reader,catalog,reads,observed,events:first,messageId,now,...options})
 const next=opens()
 expect(next.tools.find(t=>t.name===name).parameters.properties.api_name.enum).toEqual(['fund_daily'])
 expect(next.tools.map(t=>t.name)).not.toContain('research_workbench_create')
 expect(next.system).toContain(target)
 const exchange=next.messages.slice(1).map(m=>JSON.parse(m.content[0].content[0].text)).find(v=>v.source==='trade_cal')
 expect(exchange.latestClose).toBe(target)
 expect(exchange.todayOpen).toBe(fundCalendar(calendar.response,now).open)
 expect(next.messages[0]).toBe(messages[0])
 expect(JSON.stringify(next.messages).length).toBeLessThan(JSON.stringify(messages).length/2)
 for(const row of quote.response.records)expect(JSON.stringify(next.messages)).toContain(row.code)
 expect(JSON.stringify(next.messages)).not.toMatch(/changePercent|pretrade_date/)
 expect(JSON.stringify(events)).toBe(original)
 expect(opens({events:first.slice(0,-1)}).messages).toBe(messages)
 expect(opens({},messages.slice(1)).messages).toEqual(messages.slice(1))
 expect(opens({reader:undefined})).toBeUndefined()
})

it.runIf(closingReceipt&&creationTrace)('plans only outstanding reads and closes with the real calendar and the original bars',async()=>{
 const {request,observed,now,reader:name,events,reads,messageId}=await closingEvidence()
 const {schemas}=JSON.parse(readFileSync(creationTrace,'utf8'))
 const reader=schemas.find(t=>t.name===name),catalog=schemas.find(t=>t.name.startsWith('ework__')&&t!==reader)
 const {fundPlanningContext}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const {remainingFundReads}=await import('../packages/dsh-research-task-runtime/workbench-fund-close.js')
 const messages=events.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const first={reader,catalog,now}
 const discovery=(raw=request,evidence=first)=>fundPlanningContext({messages},schemas,raw,evidence)
 const find=f=>f.tools.find(t=>t.name===name)?.parameters.properties
 const opening=discovery()
 const calendar=observed.find(e=>e.args.api_name==='trade_cal')
 const expected=observed.filter(e=>e.args.api_name==='fund_daily').map(e=>e.args.params.ts_code)
 expect(opening.tools.map(t=>t.name)).toEqual(['public_data_query',name,catalog.name,'research_workbench_source_catalog'])
 expect(opening.tools.find(t=>t.name===catalog.name).parameters.properties.api_name.enum).toEqual(['trade_cal'])
 expect(find(opening).api_name.enum).toEqual(['trade_cal'])
 expect(find(opening).params.properties.start_date.enum).toEqual([calendar.args.params.start_date])
 expect(find(opening).params.properties.end_date.enum).toEqual([calendar.args.params.end_date])
 const calls=reads.filter(e=>e.data.name===name||e.data.name==='public_data_query')
 const complete={...first,events,reads:calls,observed,messageId}
 const read=call=>observed.find(r=>r.tool===call.data.name&&JSON.stringify(r.args)===call.data.arguments)
 const prior=calls.slice(0,2)
 const partial=discovery(request,{...complete,reads:prior,observed:prior.map(read)})
 expect(find(partial).params.properties.ts_code.enum).toEqual(expected.slice(1))
 expect(find(partial).api_name.enum).toEqual(['fund_daily'])
 const originals=JSON.stringify(events)
 const result=discovery(request,complete)
 expect(result.tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(result.system).toContain('fund-close')
 expect(JSON.stringify(result.messages).length).toBeLessThan(JSON.stringify(messages).length)
 expect(JSON.stringify(events)).toBe(originals)
 expect(discovery(request,{...complete,reads})).toBeUndefined()
 expect(discovery(request,{...complete,observed:observed.slice(1)})).toBeUndefined()
 expect(discovery(request,{...complete,reader:undefined})).toBeUndefined()
 expect(remainingFundReads(request,observed,name,now).codes).toEqual([])
 const ordinary='做一页场内基金观察工作台，华泰柏瑞沪深300ETF（510300）、华夏上证50ETF（510050）、易方达创业板ETF（159915）。我想看三只基金最近一个交易日谁成交最活跃，用成交金额比较，旁边放各自涨跌幅和最新价。每个交易日收盘后更新，不要盘中刷新，保留来源和日期。'
 expect(find(discovery(ordinary)).api_name.enum).toEqual(['trade_cal','fund_daily'])
 expect(discovery(ordinary).tools.some(t=>t.name===catalog.name)).toBe(false)
 expect(discovery(ordinary,complete).tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(discovery(ordinary.replace('谁成交最活跃','哪一只成交最活跃'),complete)?.tools[0]?.name).toBe('research_workbench_create')
 for(const raw of [ordinary+'只允许用官方数据',ordinary+'只用 Tushare',ordinary+'还要做净值趋势',ordinary+'不要再查公开行情',ordinary+'，下午两点更新',ordinary+'，交易日历用上周的数据',ordinary.replace('510300','510300.SZ')])
  expect(discovery(raw),raw).toBeUndefined()
 for(const raw of [ordinary.replace('华夏上证50','沪深300'),ordinary.replace('三只','四只')]){
  const plan=discovery(raw,complete)
  if(plan)expect(plan.tools.map(t=>t.name)).not.toContain('research_workbench_create')
 }
})

it.runIf(closingReceipt)('schedules a verified fund recipe after the Shanghai close and resolves every captured request exactly',async()=>{
 const {ComponentDataRefresh,materializeComponentMapping}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
 const {nextFundClose,afterFundClose}=await import('../packages/dsh-research-task-runtime/workbench-fund-clock.js')
 const {acceptArtifactOutput}=await import('../packages/dsh-research-task-runtime/artifact-output.js')
 const {readTemplateModel}=await import('../packages/dsh-research-task-runtime/component-template-registry.js')
 const {observed,request,now,reader,messageId}=await closingEvidence()
 const {recipe,view}=observedFundClose(request,observed,reader,now)
 const initial=JSON.parse(acceptArtifactOutput(JSON.stringify(view.artifact)))
 const source=observed.filter(r=>r.tool===reader)
 const responses=Object.fromEntries(recipe.requests.map(r=>[r.key,source.find(s=>JSON.stringify(s.args)===JSON.stringify(evaluateMapping(r.args,{},now)))?.response]))
 expect(materializeComponentMapping(recipe.mapping,responses,now)).toEqual(view.artifact)
 // Derive the trading days from the real calendar. The schedule is
 // exercised at exact boundaries without manufacturing a provider row.
 const days=responses.calendar.records.slice().sort((a,b)=>a.cal_date.localeCompare(b.cal_date))
 const trade=days.find(d=>d.is_open&&new Date(d.cal_date.replace(/^(....)(..)(..)$/,'$1-$2-$3')).getUTCDay()===5)
 expect(trade).toBeDefined()
 const close=Date.parse(trade.cal_date.replace(/^(....)(..)(..)$/,'$1-$2-$3T17:05:00+08:00'))
 expect(afterFundClose(close-1)).toBe(false)
 expect(afterFundClose(close)).toBe(true)
 expect(afterFundClose(close+86400000)).toBe(false)
 expect(nextFundClose(close)).toBe(close+3*86400000)
 expect(nextFundClose(close-1)).toBe(close)
 expect(nextFundClose(close,true)).toBe(close+30*60000)
 let time=close-3600000
 const calls=[]
 const shelf=[]
 const engine=new ComponentDataRefresh({
  now:()=>time,owner:()=>messageId,save:async list=>{shelf.push(list)},load:async()=>shelf.at(-1),
  inspect:async()=>({spec:initial,writable:true}),validateRequest:async r=>r,
  execute:async(b,r,args)=>{
   calls.push(r.key)
   const record=source.find(v=>JSON.stringify(v.args)===JSON.stringify(args))
   if(!record)throw Error('No matching receipt')
   return record.response
  },
  apply:async()=>{throw Error('An identical receipt may not rewrite the card')}
 })
 const config={...recipe,workspaceId:messageId,nodeId:messageId,sessionId:messageId}
 const b=await engine.bind(config,initial)
 expect(b.dataAsOf).toBe(view.artifact.asOf)
 expect(b.lastSuccess).toBeUndefined()
 expect(b.nextRun).toBe(close)
 expect(b.templateId).toBe(readTemplateModel(initial).templateId)
 await expect(engine.configure(b.id,{intervalMinutes:2})).rejects.toThrow(/盘后/)
 time=close+3*86400000-3600000
 await engine.load()
 time+=6000
 engine.setVisible(messageId,true)
 await engine.tick()
 expect(calls).toEqual([])
 expect(engine.list()[0].nextRun).toBe(close+3*86400000)
 time=+now
 const check=await engine.refresh(b.id)
 expect(check.status,check.error).toBe('unchanged')
 expect(check.dataAsOf).toBe(view.artifact.asOf)
 expect(calls.sort()).toEqual(recipe.requests.map(r=>r.key).sort())
 expect(check.nextRun).toBe(nextFundClose(time))
 const manual=await engine.configure(b.id,{intervalMinutes:0})
 expect(manual.nextRun).toBeNull()
 expect(manual.enabled).toBe(false)
 const resumed=await engine.configure(b.id,{intervalMinutes:1440,enabled:true})
 expect(resumed.nextRun).toBe(nextFundClose(time))
})

it.runIf(closingReceipt)('attaches only an authorized exact close and keeps the after-hours rule visible',async()=>{
 const {observed,request,reader,now,messageId}=await closingEvidence()
 const {verifiedFundRecipe}=await import('../packages/dsh-research-task-runtime/workbench-fund-close.js')
 const {createComponentDataStatusStore,componentDataStatusView}=await import('../scripts/lib/component-data-status.mjs')
 const {workbenchProgressState}=await import('../scripts/lib/research-workbench-feedback.mjs')
 // Verify the serialized helper after reinstalling over a previously patched
 // client. The source module alone can pass while this bundle still says daily.
 const {patchResearchWorkbenchFeedback}=await import('../scripts/lib/research-workbench-feedback.mjs')
 const {stripHomeWorkbenchProgress}=await import('../scripts/lib/home-workbench-progress.mjs')
 const installed=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const client=patchResearchWorkbenchFeedback(stripHomeWorkbenchProgress(installed))
 const readStatus=Function(client.slice(client.indexOf('function workbenchProgressState('),client.indexOf('function researchWorkbenchReceiptPlans('))+'\nreturn workbenchProgressState')()
 const batch=observedFundClose(request,observed,reader,now)
 const tools=new Set(observed.map(o=>o.tool))
 const panel={title:batch.view.artifact.title,artifact:batch.view.artifact}
 expect(()=>verifiedFundRecipe(batch,panel,new Set())).toThrow(/授权/)
 const incomplete={...panel,artifact:{...panel.artifact,rows:panel.artifact.rows.slice(1)}}
 expect(()=>verifiedFundRecipe(batch,incomplete,tools)).toThrow(/不一致/)
 const recipe=verifiedFundRecipe(batch,panel,tools)
 expect(recipe).toEqual(batch.recipe)
 const store=createComponentDataStatusStore()
 const row={...recipe,nodeId:messageId,enabled:recipe.intervalMinutes>0}
 const plan=[{id:messageId,count:1}],snapshot={nodes:[{planId:messageId,id:messageId,status:'completed'}]}
 const publish=r=>{
  store.publish(messageId,[r])
  const state=store.snapshotSession(messageId)
  expect(state.rows[0]).not.toHaveProperty('mapping')
  expect(state.rows[0]).not.toHaveProperty('requests')
  const detail=workbenchProgressState(plan,snapshot,false,state).refreshDetail
  expect(readStatus(plan,snapshot,false,state).refreshDetail).toBe(detail)
  return [componentDataStatusView(store.read(messageId,messageId)),detail]
 }
 const [footer,receipt]=publish(row)
 expect(footer.detail).toContain('交易日盘后')
 expect(footer.title).toContain('17:05')
 expect(receipt).toContain('交易日盘后')
 expect(receipt).not.toContain('每天')
 expect(receipt).toContain('等待首次刷新')
 const [dto,pushed]=publish({nodeId:row.nodeId,enabled:row.enabled,intervalMinutes:recipe.intervalMinutes,marketClose:true})
 expect(dto.detail).toBe(footer.detail)
 expect(pushed).toBe(receipt)
 const [manual,user]=publish({...row,enabled:false,intervalMinutes:0})
 expect(manual.detail).toBe('仅手动')
 expect(user).toContain('仅手动刷新')
})

const staleEvidence=process.env.EWORK_VERIFY_STALE_BINDING
it.runIf(staleEvidence)('rechecks every grant on a saved failed binding without copying requests or changing user settings',async()=>{
 const {row,stamps}=JSON.parse(readFileSync(staleEvidence,'utf8'))
 const {ComponentDataRefresh}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
 expect(row.status).toBe('error')
 expect(row.requests).toHaveLength(stamps.length)
 const saved=[],checked=[]
 let owner=row.ownerAccountId
 const engine=new ComponentDataRefresh({
  now:()=>row.lastAttempt,owner:()=>owner,load:async()=>[structuredClone(row)],save:async list=>{saved.push(list)},
  validateRequest:async req=>{
   const stamp=stamps.find(s=>s.key===req.key)
   checked.push(req.key)
   expect(stamp.toolId).toBe(req.toolId)
   return {...req,...stamp}
  },
  execute:async()=>{throw Error('核对绑定时禁止执行数据调用')}
 })
 await engine.load()
 const renew=()=>engine.recheck(row.id,row.revision)
 await expect(engine.recheck(row.id)).rejects.toThrow()
 await expect(engine.recheck(row.id,row.revision+1)).rejects.toThrow()
 expect(checked).toEqual([])
 const last=stamps.at(-1)
 const digest=last.schemaDigest
 delete last.schemaDigest
 await expect(renew()).rejects.toThrow(/定义/)
 last.schemaDigest=digest
 expect(saved).toEqual([])
 expect(engine.list()[0]).toMatchObject(row)
 checked.length=0
 const revoked=renew()
 owner=undefined
 await expect(revoked).rejects.toThrow()
 expect(saved).toEqual([])
 owner=row.ownerAccountId
 checked.length=0
 const next=await renew()
 expect(checked.sort()).toEqual(stamps.map(s=>s.key).sort())
 expect(saved).toHaveLength(1)
 expect(saved[0][0]).toEqual({...row,revision:row.revision+1,requests:row.requests.map((r,i)=>({...r,connectionRevision:stamps[i].connectionRevision}))})
 expect(next.revision).toBe(row.revision+1)
 await expect(renew()).rejects.toThrow()
 await engine.dispose()
})

const repeatedEvidence=process.env.EWORK_VERIFY_FUND_REPEATED
it.runIf(repeatedEvidence&&creationTrace)('accepts repeated authorized calendar results only when both original receipts agree',async()=>{
 const {request,observed,now,reader:name,events,reads,messageId}=await closingEvidence(repeatedEvidence)
 const {schemas}=JSON.parse(readFileSync(creationTrace,'utf8'))
 const reader=schemas.find(t=>t.name===name),catalog=schemas.find(t=>t.name.startsWith('ework__')&&t!==reader)
 const {fundPlanningContext}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const messages=events.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const plan=prior=>fundPlanningContext({messages},schemas,request,{reader,catalog,now,reads,observed,events:prior,messageId})
 const repeated=reads.filter(r=>r.data.name===name&&JSON.parse(r.data.arguments).api_name==='trade_cal')
 expect(repeated).toHaveLength(2)
 expect(observed.filter(x=>x.args.api_name==='trade_cal')).toHaveLength(1)
 const original=JSON.stringify(events)
 const ready=plan(events)
 expect(ready?.tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(ready.system).toContain('fund-close')
 expect(JSON.stringify(ready.messages).length).toBeLessThan(JSON.stringify(messages).length)
 expect(JSON.stringify(events)).toBe(original)
 for(const read of repeated){
  const result=events.find(t=>t.type==='tool/result'&&t.data.message.source.callId===read.data.callId)
  expect(result).toBeDefined()
  expect(plan(events.filter(t=>t!==result))).toBeUndefined()
  expect(plan([...events,result])).toBeUndefined()
  const interrupted=structuredClone(result)
  interrupted.data.message.content[0].isError=true
  expect(plan(events.map(t=>t===result?interrupted:t))).toBeUndefined()
  const missing=structuredClone(result)
  const data=missing.data.message.content[0].content[0]
  const calendar=JSON.parse(data.text)
  calendar.records.pop()
  data.text=JSON.stringify(calendar)
  expect(plan(events.map(t=>t===result?missing:t))).toBeUndefined()
 }
})

const marketPage=process.env.EWORK_VERIFY_FUND_MARKET_PAGE
it.runIf(marketPage&&creationTrace)('keeps unrelated market pagination out of named ETF rows, planning context and scheduled reads',async()=>{
 const {request,observed,now,reader:name,events,reads,messageId}=await closingEvidence(marketPage)
 const {schemas}=JSON.parse(readFileSync(creationTrace,'utf8'))
 const reader=schemas.find(t=>t.name===name),catalog=schemas.find(t=>t.name.startsWith('ework__')&&t!==reader)
 const {fundPlanningContext}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const {remainingFundReads}=await import('../packages/dsh-research-task-runtime/workbench-fund-close.js')
 const page=observed.find(o=>o.args.api_name==='fund_daily'&&o.args.params.trade_date)
 expect(page.response.pagination.possiblyMore).toBe(true)
 const exact=observed.filter(o=>o!==page)
 const selected=observedFundClose(request,exact,name,now)
 expect(selected).toBeDefined()
 const codes=exact.filter(o=>o.args.api_name==='fund_daily').map(o=>o.args.params.ts_code)
 expect(page.response.records.some(r=>codes.includes(r.ts_code))).toBe(false)
 const prefix=observed.slice(0,observed.indexOf(page)+1)
 expect(remainingFundReads(request,prefix,name,now)?.codes).toEqual(codes)
 expect(observedFundClose(request,prefix,name,now)).toBeUndefined()
 for(const row of exact)expect(observedFundClose(request,observed.filter(o=>o!==row),name,now)).toBeUndefined()
 expect(observedFundClose(request,observed,name,now)).toEqual(selected)
 const messages=events.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const original=JSON.stringify(events)
 const plan=fundPlanningContext({messages},schemas,request,{reader,catalog,now,reads,observed,events,messageId})
 expect(plan.tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 const result=JSON.stringify(plan.messages)
 expect(result).toContain('unrelated-page')
 expect(result).not.toContain(page.response.records[0].ts_code)
 expect(JSON.stringify(events)).toBe(original)
})

const secondReceipt=process.env.EWORK_VERIFY_ROLLING_CLOSE
it.runIf(secondReceipt&&creationTrace)('keeps the actual fund denomination and trading date independent of model commentary',async()=>{
 const {observed,request,now,reader,events,reads,messageId}=await closingEvidence(secondReceipt)
 const {fundPlanningContext}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const {expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {schemas}=JSON.parse(readFileSync(creationTrace,'utf8'))
 const tool=schemas.find(t=>t.name===reader)
 const catalog=schemas.find(t=>t.name.startsWith('ework__')&&t!==tool)
 const submit=reads.find(e=>e.data.name==='research_workbench_create')
 const args=JSON.parse(submit.data.arguments)
 const first=reads.slice(0,2)
 const names=first.map(e=>e.data.name)
 const pending=observed.filter(o=>names.includes(o.tool)&&o.args.api_name!=='fund_daily')
 const context={events,messageId,reader:tool,catalog,now,observed:pending,reads:first}
 const plan=fundPlanningContext({},schemas,request,context)
 const directory=plan.tools.find(t=>t.name===catalog.name)
 expect(directory?.parameters.properties.api_name.enum).toEqual(['fund_daily'])
 expect(directory.parameters.properties).not.toHaveProperty('query')
 expect(fundPlanningContext({},schemas,request,{...context,catalog:undefined}).tools.some(t=>t.name===catalog.name)).toBe(false)
 const result=expandWorkbenchBindings(args,request,observed,reader,now)
 const p=result.panels[0]
 const {artifact}=observedFundClose(request,observed,reader,now).view
 expect(p.artifact.rows).toEqual(artifact.rows)
 expect(p.artifact.asOf).toEqual(artifact.asOf)
 expect(p.title).not.toContain(artifact.asOf)
 expect(p.artifact.title).toBe(p.title)
 expect(p.prompt).toContain('千元')
 expect(p.prompt).not.toContain('万元')
 expect(p.prompt.length).toBeLessThan(330)
})
