import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {validateTushareQuery} from '../services/fund-data/tushare-mcp.js'
import {projectFilingResults} from '../packages/dsh-research-task-runtime/workbench-income.js'
import {observedWorkbenchSourceEntries} from '../packages/dsh-research-task-runtime/workbench-source-views.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {
 annualStatementOffer,financialPagesOffer,bindingPlanningContext,statementDiscoveryContext,
 statementOfferReads,verifiedBindingChoice,expandWorkbenchBindings,liveFinancialPages,
} from '../packages/dsh-research-task-runtime/workbench-bindings.js'

// Supply an actual authorized request (request, schemas, events), ending
// with one denied read-only planning step after the original filings.
// Neither account data nor fabricated results are part of the test suite.
const input=process.env.EWORK_VERIFY_FILING_HANDOFF
function receipt(file=input){
 const data=JSON.parse(readFileSync(file,'utf8'))
 const {request,schemas,events}=data
 const messageId=events.find(e=>e.type==='user/message').data.id
 const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=schemas.find(t=>records.some(r=>r.tool===t.name&&r.args.api_name==='income'))
 const reads=events.filter(e=>e.type==='tool/call')
 return {...data,request,records,reader,reads}
}
it.runIf(input)('keeps the authorized readers for the first filing lookup with an explicit exit to full planning',()=>{
 const {request,schemas,reader}=receipt()
 const first=raw=>statementDiscoveryContext({tools:schemas},schemas,raw,reader)
 const initial=first(request)
 expect(initial.tools.map(t=>t.name)).toEqual(['public_data_query',reader.name,'research_workbench_source_catalog'])
 expect(initial.tools[1].parameters.properties.api_name.enum).toEqual(['income'])
 expect(reader.parameters.properties.api_name.enum).toBeUndefined()
 expect(statementDiscoveryContext({},schemas.filter(t=>t!==reader),request,reader)).toBeUndefined()
 for(const extra of ['另导出 CSV','指定来源为附件','利润表和现金流量表都要','还需要成本与费用','给我折线图']){
  expect(first(request+extra)).toBeUndefined()
 }
})
it.runIf(input)('restores precisely one verified filing choice when every call in the last step was denied',()=>{
 const {request,schemas,reader,reads,events,records}=receipt()
 const pages=financialPagesOffer(request,records,reader.name)
 const offer=pages??annualStatementOffer(request,records,reader.name)
 const before=reads.filter(e=>e.data.step<reads.at(-1).data.step)
 const recovered=statementOfferReads(reads,events,reader.name)
 expect(recovered).toEqual(before)
 expect(recovered.length).toBeLessThan(reads.length)
 expect(statementOfferReads(reads,events.slice(0,-1),reader.name)).toBe(reads)
 expect(statementOfferReads(reads,events,undefined)).toBe(reads)
 expect(statementOfferReads(before,events,reader.name)).toBe(before)
 expect(statementOfferReads(reads,events.concat(events.at(-1)),reader.name)).toBe(reads)
 const approved=pages?recovered.every(e=>[reader.name,'public_data_query','skill'].includes(e.data.name)):
  verifiedBindingChoice(request,recovered,offer.views,offer.suggestion)
 const next=bindingPlanningContext({tools:schemas},schemas,offer.views,offer.hint,offer.suggestion,approved)
 expect(next.tools.map(t=>t.name)).toEqual(['research_workbench_create'])
 expect(next.tools[0].parameters.properties.panels.items.properties.binding.enum).toEqual(offer.views.map(v=>v.id))
 for(const row of records){
  const partial=records.filter(r=>r!==row)
  const candidate=pages?financialPagesOffer(request,partial,reader.name):annualStatementOffer(request,partial,reader.name)
  expect(candidate?.views?.length??0).toBe(0)
 }
})

it.runIf(process.env.EWORK_VERIFY_COMPONENT_BRIEF)('starts a real one-component quote board with tools instead of a text-only completion',async()=>{
 const {clientModeTurn}=await import('../packages/dsh-research-task-runtime/client-mode-profile.js')
 const {componentCreationRequest}=await import('../packages/dsh-research-task-runtime/conversation-components-policy.js')
 const {classifyResearchCreationRequest}=await import('../packages/dsh-research-task-runtime/component-delivery-intent.js')
 const {wantsTaskOpening, firstTaskOpening}=await import('../packages/dsh-research-task-runtime/model-task-replies.js')
 const {registerFirstResponseEffort}=await import('../packages/dsh-research-task-runtime/first-response-effort.js')
 const {request,events,schemas}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_COMPONENT_BRIEF,'utf8'))
 const session={events}
 const turn=clientModeTurn(session)
 expect(turn.text).toBe(request)
 expect(classifyResearchCreationRequest(request,'research').kind).toBe('component')
 expect(componentCreationRequest(session)).toMatchObject({target:'workbench',researchComposer:true})
 const apply=registerFirstResponseEffort({on:(_,handler)=>handler})
 const offered=await apply({agent:{session},step:1,supportsTaskOpening:true},()=>({tools:schemas}))
 expect(offered.tools.some(t=>t.name==='public_data_query')).toBe(true)
 expect(firstTaskOpening(session,1)).toBe(false)
 expect(wantsTaskOpening(turn)).toBe(false)
 for(const opt of [{hasFile:true},{offline:true},{workspaceTargets:['research']},{text:request+'等我确认再开始。'}]){
   expect(wantsTaskOpening({...turn,...opt})).toBe(true)
 }
})

it.runIf(process.env.EWORK_VERIFY_SHARED_ISSUERS)('keeps the whole two-page request with the first quote instead of asking again about the trend',async()=>{
 const {clientModeTurn}=await import('../packages/dsh-research-task-runtime/client-mode-profile.js')
 const {wantsTaskOpening}=await import('../packages/dsh-research-task-runtime/model-task-replies.js')
 const {events,request}=receipt(process.env.EWORK_VERIFY_SHARED_ISSUERS)
 const turn=clientModeTurn({events:[events[0]]})
 expect(turn.text).toBe(request)
 expect(turn.mode).toBe('research')
 expect(turn.readOnly).toBe(true)
 expect(turn.simple).toBe(false)
 expect(wantsTaskOpening(turn)).toBe(false)
 for(const suffix of ['先让我确认再取数。','请解释一下如何调整图表。','先别动手。']){
  expect(wantsTaskOpening({...turn,text:request+suffix}),suffix).toBe(true)
 }
 expect(wantsTaskOpening({...turn,hasFile:true})).toBe(true)
 expect(wantsTaskOpening({...turn,offline:true})).toBe(true)
})

const numbered=process.env.EWORK_VERIFY_NUMBERED_REPORTS
const separateReports=process.env.EWORK_VERIFY_SEPARATE_REPORTS
it.runIf(separateReports&&numbered)('continues a live price request through its fixed report page before offering any quote-only shortcut',async()=>{
 const {pricePlanningOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {request,records,reader,events,schemas}=receipt(separateReports)
 const previous=receipt(numbered)
 expect(previous.request).toBe(request)
 expect(records).toHaveLength(13)
 const first=records.slice(0,1)
 const batch=events.slice(0,3)
 expect(pricePlanningOffer(request,[batch[1]],first)).toBeUndefined()
 const {registerFundHandoff}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const hooks=new Map(),handoff=registerFundHandoff({on:(k,v)=>{hooks.set(k,v);return()=>hooks.delete(k)}})
 try{
  const messages=[batch[0].data,batch[2].data.message]
  const ready=statementDiscoveryContext({messages},schemas,request,reader,{
   observed:first,events:batch.slice(1),reads:[batch[1]],messageId:batch[0].data.id,handoff,current:()=>true,
  })
  const queried=[]
  for await(const e of hooks.get('llm/stream')(ready,()=>null))if(e.type==='block-end'&&e.block.type==='tool-call'){
   expect(e.block.name).toBe(reader.name)
   queried.push(e.block)
  }
  const issued=queried.map(v=>JSON.parse(v.arguments))
  expect(issued).toHaveLength(3)
  const tickers=first[0].response.records.map(v=>v.code+'.'+v.symbol.slice(0,2).toUpperCase())
  expect(issued.map(q=>q.params.ts_code)).toEqual(tickers)
  for(const query of issued){
   const {params}=validateTushareQuery(query)
   expect(params).toMatchObject({start_date:'20210101',end_date:'20251231',report_type:'1'})
   expect(params.period).toBeUndefined()
  }
 }finally{handoff.dispose()}
 // The real individual lookups omitted the optional filter. Every
 // returned row, including duplicates, must prove its scope.
 const annual=list=>financialPagesOffer(request,list,reader.name)?.views.find(v=>v.id==='income-ledger')
 expect(records.slice(1).every(r=>!r.args.params.report_type&&r.response.records.every(v=>v.report_type==='1'))).toBe(true)
 const rows=annual(records).artifact.rows
 expect(rows).toHaveLength(12)
 expect(rows).toEqual(annual(previous.records).artifact.rows)
 expect(annual(records.slice(0,-1))).toBeUndefined()
 expect(annual([...records,...records.slice(1)])).toBeUndefined()
})

const annualViews=process.env.EWORK_VERIFY_ANNUAL_VIEWS
it.runIf(annualViews&&numbered)('keeps numeric years out of amounts and reconciles both annual chart shapes to the filings',async()=>{
 const {request,records}=receipt(numbered)
 const {attempts,request:original}=JSON.parse(readFileSync(annualViews,'utf8'))
 expect(original).toBe(request)
 const income=records.filter(v=>v.args.api_name==='income').flatMap(v=>v.response.records)
 const {compileDatasetChart}=await import('../packages/dsh-research-task-runtime/dataset-view-contract.js')
 expect(attempts).toHaveLength(2)
 const variants=[]
 for(const attempt of attempts){
  expect(attempt.dataMode).not.toBe('simulated')
  const snapshot=structuredClone(attempt)
  const plan=validateWorkbench({...attempt,originalRequest:request})
  const dataset=plan.sharedDatasets.find(d=>d.id==='annual')
  expect(dataset.fields.find(f=>f.key==='reportYear').unit).toBeUndefined()
  const charts=plan.panels.filter(p=>p.type==='chart')
  expect(charts.map(p=>p.artifact.variant)).toEqual(['line','groupedBar'])
  variants.push(charts.map(p=>p.artifact.detailRows))
  for(const {artifact} of charts){
   expect(artifact.labels).toEqual(['2021','2022','2023','2024'])
   expect(artifact.series).toHaveLength(3)
   expect(artifact.detailColumns[0]).toBe('报告年度')
   const rate=artifact.unit==='%'
   for(const [i,line] of artifact.series.entries()){
    for(const [j,year] of artifact.labels.entries()){
     const record=dataset.records.find(r=>line.name.startsWith(r.company)&&String(r.reportYear)===year)
     const result=income.find(v=>v.end_date===year+'1231'&&v.ts_code===record.code&&v.report_type==='1'&&
      (v.f_ann_date||v.ann_date)===record.annDate.replaceAll('-',''))
     expect(line.values[j]).toBeCloseTo(rate?result.n_income_attr_p/result.revenue*100:result.revenue/1e8,2)
     expect(artifact.detailRows[j][i+1]).toBe(line.values[j])
    }
   }
  }
  expect(attempt).toEqual(snapshot)
  if(charts[0].view.dataset!=='annual')continue
  const rows=dataset.records
  for(const {view,artifact,title} of charts){
   const compile=records=>compileDatasetChart(view,[{...dataset,records}],title,artifact.variant)
   expect(compile(rows.toReversed()).labels).toEqual(artifact.labels)
   // A subset with a missing subject-year and an overlapping batch
   // are not complete rectangular projections. Never invent a cell.
   expect(()=>compile(rows.slice(1))).toThrow(/缺少组合/u)
   expect(()=>compile([...rows,...rows])).toThrow(/唯一且完整/u)
  }
 }
 expect(variants[1]).toEqual(variants[0])
})

it.runIf(numbered)('limits live tracking after a page ordinal to the verified intraday source',async()=>{
 const {panelTimeScope}=await import('../packages/dsh-research-task-runtime/workbench-refresh-scope.js')
 const {request,schemas,reader,records}=receipt(numbered)
 const plan=(raw,data=records)=>financialPagesOffer(raw,data,reader.name)
 const ask=statementDiscoveryContext({},schemas,request,reader)
 expect(ask.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_source_catalog'])
 expect(panelTimeScope(request,'当前行情')).toBe('tracking')
 expect(panelTimeScope(request,'固定年报')).toBe('fixed')
 const paired=plan(request)
 expect(paired.views.map(v=>v.id)).toEqual(['equity-prices','income-ledger'])
 const {pagesPlan}=paired.suggestion
 expect(pagesPlan.tabs.map(t=>t.panelIndexes)).toEqual([[0],[1]])
 const bound=expandWorkbenchBindings({...pagesPlan,dataMode:'source'},request,records,reader.name)
 const [live,reports]=validateWorkbench({...bound,requestId:'reported-years',originalRequest:request}).panels
 expect(live.publicData.intervalMinutes).toBe(1)
 expect(live.publicData.requests).toEqual(paired.views[0].publicData.requests)
 expect(live.title).toContain('昨收')
 expect(reports.publicData).toBeUndefined()
 expect(reports.artifact.rows.length).toBe(12)
 expect([...new Set(reports.artifact.rows.map(r=>Number(r[1])))].sort()).toEqual([2021,2022,2023,2024])
 for(const s of ['第一页盯一下','第一页只看一次','第一页别盯','第一页不跟踪']){
  const raw=request.replace('第一页盯',s)
  expect(panelTimeScope(raw,'当前行情'),s).not.toBe('tracking')
  expect(plan(raw),s).toBeUndefined()
 }
 for(const extra of ['全局禁止更新。','不要联网。','还想看资产负债率。','补上分红。'])
  expect(plan(request+extra),extra).toBeUndefined()
 for(const r of records)expect(plan(request,records.filter(x=>x!==r))).toBeUndefined()
})

const commonList=process.env.EWORK_VERIFY_SHARED_WATCHLIST
it.runIf(commonList)('keeps a leading company list across two ordered pages and scopes the stop to the dated statement',async()=>{
 const {panelTimeScope}=await import('../packages/dsh-research-task-runtime/workbench-refresh-scope.js')
 const {request,records,reader,schemas}=receipt(commonList)
 const offer=(q,rows=records)=>financialPagesOffer(q,rows,reader.name)
 expect(records).toHaveLength(4)
 expect(panelTimeScope(request,'当日行情')).toBe('tracking')
 expect(panelTimeScope(request,'年报原表')).toBe('fixed')
 const first=statementDiscoveryContext({tools:schemas},schemas,request,reader)
 expect(first.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_source_catalog'])
 const result=offer(request)
 expect(result.views.map(v=>v.id)).toEqual(['equity-prices','income-ledger'])
 const {pagesPlan}=result.suggestion
 expect(pagesPlan.tabs.map(t=>t.panelIndexes)).toEqual([[0],[1]])
 const plan=expandWorkbenchBindings({...pagesPlan,dataMode:'source'},request,records,reader.name)
 const [live,annual]=validateWorkbench({...plan,requestId:'named-pages',originalRequest:request}).panels
 expect(live.publicData.intervalMinutes).toBe(1)
 expect(live.title).toContain('今开')
 expect(annual.publicData).toBeUndefined()
 expect(annual.artifact.rows).toHaveLength(15)
 for(const row of annual.artifact.rows){
  const source=records.slice(1).flatMap(r=>r.response.records).find(r=>r.ts_code===row[8]&&r.end_date===row[1]+'1231'&&r.report_type==='1')
  expect([source.revenue,source.n_income_attr_p,source.n_income]).toEqual(row.slice(2,5))
 }
 for(const r of records)expect(offer(request,records.filter(x=>x!==r))).toBeUndefined()
 const other=request.replace('前一页','第一页').replace('后一页','第二页')
 expect(offer(other)?.views).toHaveLength(2)
 for(const phrase of ['整个看板','两个页面','每页','前一页','所有数据','']){
  const q=request.replace('这页别自动更新',phrase+'别自动更新')
  expect(panelTimeScope(q,'当日行情'),q).toBe('fixed')
  expect(offer(q),q).toBeUndefined()
 }
 for(const q of [request.replace('随时能','只'),request.replace('看盘中','只查一次盘中'),request.replace('家电行业','家电全行业'),
  request.replace('海尔智家。','海尔智家、海信家电。'),request.replace('格力电器、',''),request.replace('美的集团','海尔智家'),
  request.replace('日内高低','日内成交量'),request.replace('这页别','这页也要'),request.replace('按现价','不用腾讯，按现价'),
  request.replace('后一页','第三页'),request+'再加一页分红明细。',request+'不要联网。',request+'也想看现金流。'])
  expect(offer(q),q).toBeUndefined()
})

it.runIf(commonList)('recovers a selectable year from the first submitted shared charts without opening a fixed subset',async()=>{
 const {request,records,submitted}=receipt(commonList)
 const {panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const attempt=structuredClone(submitted)
 const compile=()=>validateWorkbench({...attempt,originalRequest:request})
 const plan=compile()
 expect(attempt).toEqual(submitted)
 expect(plan.panels.map(p=>p.type)).toEqual(['market','chart','chart','view'])
 const receipts=records.slice(1).flatMap(s=>s.response.records)
 for(const [index,panel] of plan.panels.slice(1,3).entries()){
  const {artifact,view}=panel
  expect(artifact.labels).toEqual(['2020','2021','2022','2023','2024'])
  expect(artifact.series).toHaveLength(3)
  expect(artifact.unit).toBe(index?'%':'亿元')
  expect(view.where).toBeUndefined()
  expect(view.filters).toBeUndefined()
  const layout=panelComposition(panel,request,plan.panels)
  expect(layout.first).toBe('composed')
  expect(layout.rows.join(' ')).toMatch(/series: name .*value/u)
  for(const item of artifact.series){
   const code=records[0].response.records.find(r=>r.name===item.name).code
   for(const [i,year] of artifact.labels.entries()){
    const original=receipts.find(r=>r.ts_code.startsWith(code)&&r.end_date===year+'1231'&&r.report_type==='1')
    const value=index?original.n_income_attr_p/original.revenue*100:original.revenue/1e8
    expect(item.values[i]).toBeCloseTo(value,2)
   }
  }
 }
 const raw=attempt.panels[1]
 const original=structuredClone(raw)
 const year=String(plan.panels[1].artifact.labels.at(-1))
 for(const change of [
  p=>{p.view.where[0].values[0]='2023'},
  p=>{p.view.filters.push('company')},
  p=>{p.prompt=p.prompt.replace('默认展示','只看')},
  p=>{p.view.sections[0].fields.push('net_income')},
  p=>{p.view.where.push({field:'company',op:'in',values:[attempt.sharedDatasets[0].records[0].company]})},
 ]){
  attempt.panels[1]=structuredClone(original)
  change(attempt.panels[1])
  expect(()=>compile()).toThrow()
 }
 attempt.panels[1]=original
 for(const instruction of [request.replace('选年份','只查'+year+'年'),request.replace('选年份','不要选年份'),
    request+'营收只保留2023年。',request+'排除2021年的披露。'])
   expect(()=>validateWorkbench({...attempt,originalRequest:instruction})).toThrow()
 attempt.sharedDatasets[0].records.shift()
 expect(()=>compile()).toThrow()
})

const stacked=process.env.EWORK_VERIFY_STACKED_FILINGS
it.runIf(stacked)('rebinds the two real source receipts when the planner copied the latest table next to fixed annual filings',()=>{
 const {request,events}=JSON.parse(readFileSync(stacked,'utf8'))
 const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
 const messageId=events.find(e=>e.type==='user/message').data.id
 const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=observed.find(r=>r.args.api_name==='income').tool
 const entries=observedWorkbenchSourceEntries(observed)
 const attempts=schemas.filter(s=>s.name==='research_workbench_create').map(s=>JSON.parse(s.arguments))
 const offered=financialPagesOffer(request,observed,reader)
 const suggested=offered.suggestion.pagesPlan
 expect(suggested.tabs).toBeUndefined()
 expect(attempts).toHaveLength(2)
 const bind=(args,raw=request,list=observed)=>liveFinancialPages({...args,originalRequest:raw},raw,list,reader,entries)
 const expected=observed.find(r=>r.args.source==='tencent-quotes').response
 for(const draft of attempts){
  const p=bind(draft)
  expect(p?.panels).toEqual(suggested.panels)
  expect(p.dataMode).toBe('source')
  const planned=expandWorkbenchBindings(p,request,observed,reader)
  const [quotes,history]=validateWorkbench({...planned,requestId:'verified-pair',originalRequest:request}).panels
  expect(quotes.publicData.intervalMinutes).toBe(1)
  expect(history.publicData).toBeUndefined()
  expect(history.artifact.rows).toHaveLength(expected.records.length*5)
  expect(bind(draft,request+'另外加一张股息表。')).toBeUndefined()
  expect(bind(draft,request,observed.slice(0,-1))).toBeUndefined()
  const [q,h]=draft.panels
  for(const other of [
   {...draft,panels:[h,q]},{...draft,panels:[q]},{...draft,panels:[q,h,h]},
   {...draft,panels:[{...q,intervalMinutes:0},h]},
   {...draft,panels:[{...q,artifact:{...q.artifact,records:q.artifact.records.slice(1)}},h]},
   {...draft,panels:[{...q,artifact:{...q.artifact,sourceUrl:undefined}},h]},
   {...draft,panels:[{...q,variant:undefined},h]},
   {...draft,panels:[q,{...h,binding:undefined}]},
   {...draft,panels:[q,{...h,compose:['ledger']}]},
  ])expect(bind(other)).toBeUndefined()
 }
})

it.runIf(input)('uses the actual quote refresh and all verified filings if a two-page plan sent source-only tables',()=>{
 const {request,reader,attempts,records}=receipt()
 const offered=financialPagesOffer(request,records,reader.name)
 const entries=observedWorkbenchSourceEntries(records)
 const bind=(args,raw=request,items=entries)=>liveFinancialPages(
   {...args,originalRequest:raw},raw,records,reader.name,items)
 expect(attempts.length).toBeGreaterThan(0)
 if(!offered?.suggestion?.pagesPlan){
  for(const attempt of attempts)expect(bind(attempt)).toBeUndefined()
  return
 }
 const required=offered.views
 const price=required.findIndex(v=>v.id==='equity-prices')
 expect(price).toBeGreaterThanOrEqual(0)
 for(const attempt of attempts){
  const plan=bind(attempt)
  expect(plan.panels.map(p=>p.binding)).toEqual(required.map(v=>v.id))
  const expanded=expandWorkbenchBindings(plan,request,records,reader.name)
  const result=validateWorkbench({...expanded,requestId:plan.requestId,originalRequest:request})
  expect(result.panels[price].publicData.intervalMinutes).toBe(1)
  expect(result.panels[price].publicData.requests).toEqual(required[price].publicData.requests)
  expect(result.panels[1-price].publicData).toBeUndefined()
  expect(result.panels[1-price].artifact.rows).toEqual(required[1-price].artifact.rows)
  expect(bind(attempt,request+'还要每股收益。')).toBeUndefined()
  for(const item of entries)expect(bind(attempt,request,entries.filter(x=>x!==item))).toBeUndefined()
  const incomplete=structuredClone(attempt)
  incomplete.panels[1-price].artifact.sourceRefs.pop()
  expect(bind(incomplete)).toBeUndefined()
  const another=structuredClone(attempt)
  another.panels[price].artifact.sourceRef=entries.find(e=>e.tool===reader.name).sourceRef
  expect(bind(another)).toBeUndefined()
  expect(bind({...attempt,tabs:attempt.tabs.slice().reverse()})).toBeUndefined()
 }
})

// A real prefix ending just after a provider rejected a comma-separated
// period list. Do not manufacture quotes, filings, errors or tool IDs.
const pending=process.env.EWORK_VERIFY_FILING_CONTINUATION
it.runIf(pending)('keeps one range per verified issuer across a split request and a rejected period list',()=>{
 const {schemas,request,events}=JSON.parse(readFileSync(pending,'utf8'))
 const calls=events.filter(e=>e.type==='tool/call')
 const reader=schemas.find(t=>t.name===calls[2].data.name)
 const catalog=schemas.find(t=>t.name===calls[1].data.name)
 const before=JSON.stringify({schemas,events})
 const resume=(prior,question=request,lookup=catalog)=>{
  const observed=captureWorkbenchObservedSources({session:{events:prior},messageId:events[0].data.id,schemas})
  const reads=prior.filter(e=>e.type==='tool/call')
  return statementDiscoveryContext({},schemas,question,reader,{observed,reads,events:prior,catalog:lookup})
 }
 const fields=tool=>tool.parameters.properties.params
 const initial=statementDiscoveryContext({},schemas,request,reader)
 const shape=fields(initial.tools[1])
 expect(shape.required).toEqual(['ts_code','start_date','end_date','report_type'])
 expect(shape.additionalProperties).toBe(false)
 expect(shape.properties).not.toHaveProperty('period')
 const years=[...request.matchAll(/(?:19|20)\d{2}(?=\s*年)/gu)].map(m=>Number(m[0]))
 expect(shape.properties.start_date.enum).toEqual([years[0]+'0101'])
 expect(shape.properties.end_date.enum).toEqual([years[1]+1+'1231'])
 const params=JSON.parse(calls[0].data.arguments)
 const codes=JSON.parse(params.parameters_json).symbols.map(s=>s.slice(2)+'.'+s.slice(0,2).toUpperCase())
 const options=initial.tools[1].parameters.properties
 for(const ts_code of codes){
  const params=Object.fromEntries(Object.entries(shape.properties).map(([k,v])=>[k,v.enum?.[0]]))
  params.ts_code=ts_code
  const actual=validateTushareQuery({api_name:options.api_name.enum[0],params,fields:options.fields.enum[0],limit:options.limit.enum[0]})
  expect(actual.params).toMatchObject(params)
 }
 for(const n of [1,2,3]){
  const prior=events.filter(e=>e.type==='user/message'||e.data.step<=n)
  const next=resume(prior)
  expect(next.tools.map(t=>t.name)).toEqual([reader.name,'research_workbench_source_catalog'])
  const follow=fields(next.tools[0])
  expect(follow.properties.ts_code.enum).toEqual(codes)
  expect(follow.required).toEqual(shape.required)
  expect(resume(prior.slice(0,-1))).toBeUndefined()
  expect(resume([...prior,prior.at(-1)])).toBeUndefined()
  for(const extra of ['，还要现金流','，限定为公开源','，还有另一家公司','，对比最新一期','，只做折线图']){
   expect(resume(prior,request+extra)).toBeUndefined()
  }
 }
 expect(resume(events,request,null)).toBeUndefined()
 expect(resume(events.filter(e=>e.data.step!==1))).toBeUndefined()
 expect(JSON.stringify({schemas,events})).toBe(before)
})

// A real standalone lookup can be interrupted before a create call.
// The creation schema stays visible, but the binding cannot be used
// until the original quote result has passed source checks.
const quotedBatch=process.env.EWORK_VERIFY_QUOTE_CLOCK
it.runIf(quotedBatch)('preserves a simultaneous quote ranking and an optional switch as different requests from actual quotes',async()=>{
 const {pricePlanningOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {panelComposition,composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
 const {acceptArtifactOutput}=await import('../packages/dsh-research-task-runtime/artifact-output.js')
 const {events,schemas}=JSON.parse(readFileSync(quotedBatch,'utf8'))
 const reads=events.filter(e=>e.type==='tool/call')
 const messageId=events.find(e=>e.type==='user/message').data.id
 const source=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 expect(source).toHaveLength(1)
 const records=source[0].response.records
 expect(records.length).toBeGreaterThan(1)
 const intro='做个沪深股票研究看板，跟踪'+records.map(r=>r.name).join('、')+'的最新行情。'
 const ask=q=>pricePlanningOffer(intro+q,reads,source)
 for(const [text,mode,column] of [
  ['并排显示最新价相对昨收和今开的涨跌幅排名。','parallel',4],
  ['把现价相对今开与昨日收盘价的变化率放在一起比较。','parallel',3],
  ['同屏对比最新价分别相对昨日收盘价和今日开盘价的涨跌幅。','parallel',4],
  ['按最新价相对昨收的涨跌幅排序，也能切到相对开盘价看强弱。','alternate',4],
  ['按最新价相对昨收的涨跌幅排序。点开能核对开盘和报价时间。',undefined,4]
 ]){
  const offer=ask(text)
  expect(offer?.suggestion?.complete,text).toBe(true)
  expect(offer.views).toHaveLength(1)
  const [view]=offer.views
  expect(view.publicData.intervalMinutes).toBe(1)
  expect(view.publicData.requests).toHaveLength(1)
  const plan=panelComposition(view,intro+text)
  expect(plan?.priceRanks,text).toBe(mode)
  expect(plan.rows).toEqual(['ratio: 2/'+column+' change'])
  const {data}=measurementProjection({...view,title:offer.suggestion.card},view.publicData,[source[0].response])
  const out=JSON.parse(composeOutput(acceptArtifactOutput(JSON.stringify(data)),plan))
  const model=JSON.parse(out.html.match(/<script[^>]*id="sherlock-template-data"[^>]*>([^<]+)/u)[1])
  expect(model.reading.priceRanks).toBe(mode)
  expect(model.data.rows.map(row=>[row[1],row[2],row[3],row[4],row[7]])).toEqual(
   records.map(r=>[r.code,r.price,r.open,r.previousClose,r.time]))
 }
 for(const text of ['最新价相对今开和昨收的涨跌幅','最新价相对今开和昨收的差额放在一起比较。',
  '同时对比最新价相对今开和昨收的变化率。只按今开。','禁止同时展示最新价相对今开和昨收的涨跌幅排名。',
  '不要并排显示最新价相对昨收和今开的涨跌幅。','并排显示最新价相对昨收和昨日收盘价的涨跌幅。',
  '并排显示最新价相对昨收和今开的涨跌幅。还要换手率。','同屏显示最新价相对今开和日高的变化率。',
  '同屏比较最新价相对今开和昨收的变化率。还要它们的分时走势。']){
  expect(ask(text)?.suggestion?.complete,text).not.toBe(true)
 }
})

it.runIf(quotedBatch)('separates quoted and traded time on a real source batch without dropping the basis switch',async()=>{
 const {priceDiscoveryContext,pricePlanningOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
 const {request,events,schemas}=JSON.parse(readFileSync(quotedBatch,'utf8'))
 const reads=events.filter(e=>e.type==='tool/call')
 const messageId=events.find(e=>e.type==='user/message').data.id
 const original=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 expect(original).toHaveLength(1)
 const offer=q=>pricePlanningOffer(q,reads,original)
 const records=original[0].response.records
 expect(records.length).toBeGreaterThan(1)
 const alternate='我想在研究里做一张能看盘的白酒股对比表，贵州茅台、五粮液、山西汾酒、洋河股份、泸州老窖和古井贡酒这六家，开市后请用最新行情。默认按相对昨收的涨跌幅排序，也能切到相对开盘价看强弱。点开一行要能核对最新价、开盘、昨收、最高、最低和报价时间，原始报价也留着。'
 for(const q of [request,request.replace('成交时间','报价时间'),alternate]){
  const missing=q===request
  const discovery=priceDiscoveryContext({},schemas,q)
  expect(discovery.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_create','research_workbench_source_catalog'])
  const {suggestion,views}=offer(q)
  expect(!!suggestion.complete).toBe(!missing)
  expect(!!suggestion.quoteTimeOnly).toBe(missing)
  expect(suggestion.card).toBe('最新价与涨跌幅（默认较昨收）'+(missing?' · 仅含报价时刻':''))
  const wire=bindingPlanningContext({},schemas,views,'',suggestion,true)
  expect(wire.tools.map(t=>t.name)).toEqual(missing?['research_workbench_create','research_workbench_source_catalog']:['research_workbench_create'])
  if(missing)expect(wire.system).toContain('未提供最后逐笔成交时间')
  const [panel]=views
  expect(panel.publicData.intervalMinutes).toBe(1)
  expect(panelComposition(panel,q).rows).toEqual(['ratio: 2/4 change'])
  const {data}=measurementProjection({...panel,title:suggestion.card},panel.publicData,[original[0].response])
  expect(data.asOf).toContain('腾讯财经报价')
  expect(data.note).toContain('未提供逐笔成交时间')
  expect(data.rows.map(r=>r[7])).toEqual(records.map(r=>r.time))
  expect(data.rows.map(r=>r.slice(1,7))).toEqual(records.map(r=>[r.code,r.price,r.open,r.previousClose,r.high,r.low]))
 }
 for(const ask of [request.replace('这六家','这五家'),request.replace('交易时段用','只在交易时段用'),
   request.replace('成交时间','成交金额'),request.replace('成交时间','最后一笔成交时间'),request+'另列市值。',
   alternate.replace('切到','另列'),alternate+'再补成交额。',alternate.replace('开市后请用','只在开市后用'),
   alternate.replace('这六家','这四家'),alternate.replace('看强弱','看差额'),
   request.replace('能换成','另做一张表'),request.replace('今日开盘价比较','今日开盘价与昨收的差额比较')]){
  const choice=offer(ask)?.suggestion
  expect(choice?.complete||choice?.quoteTimeOnly,ask).toBeFalsy()
 }
})

const standalone=process.env.EWORK_VERIFY_PRICE_HANDOFF
it.runIf(standalone)('retains the creation tool after discovery and projects exactly the verified live quote',async()=>{
 const {projectPriceResults}=await import('../packages/dsh-research-task-runtime/workbench-planning-receipts.js')
 const {priceDiscoveryContext,pricePlanningOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {request,schemas,events}=JSON.parse(readFileSync(standalone,'utf8'))
 const reads=events.filter(e=>e.type==='tool/call')
 const messages=events.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const messageId=messages[0].id
 const before=JSON.stringify(events)
 const original=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const discovery=priceDiscoveryContext({messages:messages.slice(0,1)},schemas,request)
 expect(discovery.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_create','research_workbench_source_catalog'])
 const offer=pricePlanningOffer(request,reads,original)
 expect(offer.suggestion.complete).toBe(true)
 const wire=bindingPlanningContext({messages},schemas,offer.views,'',offer.suggestion,true)
 expect(wire.tools).toHaveLength(1)
 expect(wire.tools[0].parameters).toEqual(discovery.tools[1].parameters)
 const plan={title:offer.suggestion.board,panels:[{binding:offer.views[0].id,type:offer.views[0].type,title:offer.suggestion.card,layout:'wide'}]}
 expect(()=>expandWorkbenchBindings(plan,request,[])).toThrow(/来源绑定/u)
 expect(expandWorkbenchBindings(plan,request,original).panels[0].publicData).toEqual(offer.views[0].publicData)
 const project=(req,prior=events,owner=messageId)=>projectPriceResults(req,offer,reads,prior,owner)
 const result=project(wire)
 expect(result.tools).toBe(wire.tools)
 messages.slice(0,-1).forEach((m,i)=>expect(result.messages[i]).toBe(m))
 const text=result.messages.at(-1).content[0].content[0].text
 expect(JSON.parse(text).workbench.symbols).toEqual(original[0].response.records.map(r=>r.symbol))
 expect(text).not.toContain('"price"')
 expect(text.length).toBeLessThan(messages.at(-1).content[0].content[0].text.length/2)
 expect(project(wire,events.filter(e=>e.type!=='tool/result'))).toBe(wire)
 expect(project(wire,events,messages.at(-1).id)).toBe(wire)
 const duplicated={...wire,messages:[...messages,messages.at(-1)]}
 expect(project(duplicated)).toBe(duplicated)
 expect(JSON.stringify(events)).toBe(before)
})

// Read the same request, public CNINFO list, quotes, and actual invalid
// local-model submission. No generated symbols or prices stand in for them.
const quoteDirectory=process.env.EWORK_VERIFY_ISSUER_DIRECTORY
it.runIf(quoteDirectory)('offers an ordered issuer list but still requires one matching live quote response',async()=>{
 const {priceDiscoveryContext,priceComparison}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {listedSymbols,withIssuerHints}=await import('../packages/dsh-research-task-runtime/workbench-issuer-directory.js')
 const read=name=>JSON.parse(readFileSync(quoteDirectory+'/'+name+'.json','utf8'))
 const {request,schemas}=read('initial')
 const {sequence}=read('observed')
 const list=read('directory-1')
 const live=read('verified')
 const names=live.response.records.map(r=>r.name.replace(/\s/gu,''))
 const symbols=live.response.records.map(r=>r.symbol)
 expect(symbols.length).toBe(6)
 expect(new Set(symbols).size).toBe(symbols.length)
 const discovery=priceDiscoveryContext({},schemas,request)
 const original=JSON.stringify(discovery)
 const offer=await withIssuerHints(discovery,request)
 for(const tool of discovery.tools){
  const subset={...discovery,tools:discovery.tools.filter(t=>t!==tool)}
  expect(await withIssuerHints(subset,request)).toBe(subset)
 }
 expect(offer.tools.slice(1)).toEqual(discovery.tools.slice(1))
 const field=offer.tools[0].parameters.properties.parameters_json
 expect(field.enum).toEqual([live.args.parameters_json])
 expect(JSON.stringify(discovery)).toBe(original)
 expect(listedSymbols(request,list)).toEqual(symbols)
 const group=names.slice(0,-1).join('、')+'和'+names.at(-1)
 expect(request).toContain(group)
 const reverse=names.toReversed()
 expect(listedSymbols(request.replace(group,reverse.join('、')),list)).toEqual(symbols.toReversed())
 const wrong=sequence[0]
 expect(priceComparison(request,[{tool:wrong.name,args:wrong.arguments,response:wrong.result}])?.views).toHaveLength(0)
 expect(priceComparison(request,[])?.views).toHaveLength(0)
 const [view]=priceComparison(request,[live]).views
 expect(view.publicData.requests).toEqual([{source:live.args.source,parameters_json:live.args.parameters_json}])
 expect(view.publicData.intervalMinutes).toBe(1)
 for(const phrase of [
  request.replace(names[2],names[1]),request.replace(names[0],names[0].slice(1)),request.replace(names[1],names[1].slice(0,-1)),
  request.replace('六家','四家'),request.replace('和','或'),request+'另外还要查王府井。',request+'只使用腾讯财经。',request+'不要访问巨潮资讯。',
  request+'核对代码 600859。',request.replace(names[0],names[0]+'B'),request+'以我的券商为准。',
  request+'仅允许使用我上传的数据。',request+'不要接入外部报价。'
 ])expect(listedSymbols(phrase,list),phrase).toBeUndefined()
 expect(listedSymbols(request,{stockList:list.stockList.filter(row=>row.zwjc!==names.at(-1))})).toBeUndefined()
 const cancel=new AbortController()
 cancel.abort()
 await expect(withIssuerHints(discovery,request,cancel.signal)).rejects.toMatchObject({name:'AbortError'})
},12000)

// Compare actual live and static submissions from the same logged turn.
const priceSplit=process.env.EWORK_VERIFY_PRICE_SPLIT
it.runIf(priceSplit)('keeps the verified comparison after a denied guide and joins a split live table and snapshot',async()=>{
 const {bindingOfferReads,pricePlanningOffer,priceDiscoveryContext,livePricePlan}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {projectPriceResults}=await import('../packages/dsh-research-task-runtime/workbench-planning-receipts.js')
 const {request,events,schemas}=JSON.parse(readFileSync(priceSplit,'utf8'))
 const messageId=events.find(e=>e.type==='user/message').data.id
 const original=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const proposed=JSON.parse(events.at(-1).data.arguments)
 expect(original).toHaveLength(1)
 const before=JSON.stringify(events)
 const discovery=priceDiscoveryContext({messages:[]},schemas,request)
 expect(discovery.tools.map(t=>t.name)).toContain('research_workbench_source_catalog')
 expect(discovery.tools.map(t=>t.name)).toContain('research_workbench_create')
 const reads=events.filter(e=>e.type==='tool/call')
 const query=reads.findIndex(e=>e.data.arguments.includes('tencent-quotes')&&e.data.name==='public_data_query')
 const calls=reads.slice(0,query+1)
 const offer=pricePlanningOffer(request,calls,original)
 expect(offer.suggestion.complete).toBe(true)
 const messages=events.slice(0,events.indexOf(reads[query+1])).filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const wire=bindingPlanningContext({messages},schemas,offer.views,'',offer.suggestion,true)
 const shorter=projectPriceResults(wire,offer,calls,events,messageId)
 expect(shorter).not.toBe(wire)
 expect(shorter.messages.slice(0,-1)).toEqual(messages.slice(0,-1))
 if(reads[query+1]?.data.name==='skill'){
  const trial=reads.slice(0,query+2)
  expect(bindingOfferReads(request,trial,events,original)).toEqual(calls)
  expect(bindingOfferReads(request,trial,events.filter(e=>e.type!=='tool/result'),original)).toEqual(trial)
  const more=reads.slice(0,query+3)
  expect(bindingOfferReads(request,more,events,original)).toEqual(more)
 }
 const plan=(raw=request,observed=original,proposal=proposed)=>livePricePlan({...proposal,originalRequest:raw},raw,observed)
 const market=proposed.panels.find(p=>p.type==='market')
 const without=p=>proposed.panels.filter(v=>v!==p)
 const quote={...proposed,panels:[market]}
 expect(plan(request,original,quote)).toBeUndefined()
 expect(plan(request,original,{...proposed,panels:[...proposed.panels,market]})).toBeUndefined()
 if(proposed.sharedDatasets){
  const [batch]=proposed.sharedDatasets
  expect(plan(request,original,{...proposed,panels:without(market)})).toBeUndefined()
  expect(plan(request,original,{...proposed,sharedDatasets:[{...batch,records:batch.records.slice(1)}]})).toBeUndefined()
 }
 expect(plan(request,original,{...proposed,panels:[...without(market),{...market,publicData:{...market.publicData,intervalMinutes:0}}]})).toBeUndefined()
 for(const clause of ['美股','ETF','还要对比行业均值','不要用腾讯行情']){
  expect(priceDiscoveryContext({messages:[]},schemas,request+clause),clause).toBeUndefined()
 }
 const joined=plan()
 expect(joined.panels).toHaveLength(1)
 expect(joined.sharedDatasets).toBeUndefined()
 const resolved=expandWorkbenchBindings(joined,request,original).panels[0]
 expect(resolved.publicData).toEqual(offer.views[0].publicData)
 expect(plan(request,[])).toBeUndefined()
 for(const suffix of ['，额外做一张静态对照','，分成两页','，分开做两张卡','，改成每秒刷新','，还需要行业均值'])
  expect(plan(request+suffix),suffix).toBeUndefined()
 expect(JSON.stringify(events)).toBe(before)
})

// The original trade and income calls were authorized in one turn. Replay
// the quote boundary alone, then compare every generated read to the calls
// that actually returned those filings. Never construct a provider response.
it.runIf(process.env.EWORK_VERIFY_SHARED_ISSUERS)('continues a shared issuer comparison from one verified quote with no duplicate lookups',async()=>{
 const {request,events,reader,schemas,reads}=receipt(process.env.EWORK_VERIFY_SHARED_ISSUERS)
 const original=JSON.stringify(events)
 const batch=events.slice(0,3)
 const messageId=batch[0].data.id
 const observed=captureWorkbenchObservedSources({session:{events:batch},messageId,schemas})
 expect(observed).toHaveLength(1)
 expect(observed[0].args.source).toBe('tencent-quotes')
 const messages=[batch[0].data,batch[2].data.message]
 const lookup=statementDiscoveryContext({messages:messages.slice(0,1)},schemas,request,reader)
 expect(lookup.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_source_catalog'])
 expect(lookup.system).toContain('年报不自动更新')
 const {registerFundHandoff}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const hooks=new Map(),handoff=registerFundHandoff({on:(k,v)=>{hooks.set(k,v);return()=>hooks.delete(k)}})
 const plan=(extra={},history=messages,raw=request)=>statementDiscoveryContext({messages:history},schemas,raw,reader,{
  observed,events:batch.slice(1),reads:[batch[1]],messageId,handoff,current:()=>true,...extra,
 })
 const stream=next=>next&&hooks.get('llm/stream')(next,()=>null)
 try{
  const ready=plan(),calls=[]
  for await(const item of stream(ready))if(item.type==='block-end'&&item.block.type==='tool-call')calls.push(item.block)
  expect(stream(ready)).toBeNull()
  const expected=reads.filter(e=>e.data.name===reader.name).map(e=>JSON.parse(e.data.arguments))
  const submitted=calls.map(c=>JSON.parse(c.arguments))
  expect(calls.every(c=>c.name===reader.name)).toBe(true)
  expect(submitted).toHaveLength(observed[0].response.records.length)
  for(const query of submitted){
   expect(expected).toContainEqual(query)
   expect(validateTushareQuery(query).params).toEqual({...query.params,limit:query.limit,offset:0})
  }
  expect(new Set(submitted.map(q=>q.params.ts_code)).size).toBe(submitted.length)
  // A retry, different request, missing receipt, cancellation or changed
  // request history must all fall back to normal planning.
  for(const denied of [
   plan({reads:reads.slice(0,2)}),plan({events:batch.slice(1,2)}),plan({messageId:messages[1].id}),
   plan({current:()=>false}),plan({},messages.slice(0,1)),plan({},messages,request+'另看毛利率'),
   plan({},messages,request+'先让我确认名单'),plan({observed:[]}),
  ])expect(stream(denied)).toBeFalsy()
  expect(JSON.stringify(events)).toBe(original)
 }finally{handoff.dispose()}
})

// Use a recorded first handoff (including original call IDs and any
// subsequent rejected creates). No rows or source responses are invented.
const pairedBatch=process.env.EWORK_VERIFY_PAIRED_BATCH
it.runIf(pairedBatch)('submits one matched pair with the original page order only while the complete read batch is current',async()=>{
 const {request,schemas,events,reader,reads,records}=receipt(pairedBatch)
 const messages=events.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const before=JSON.stringify(events)
 const quote=records.find(r=>r.args.source==='tencent-quotes').response
 const offer=financialPagesOffer(request,records,reader.name)
 const {pagesPlan}=offer.suggestion
 const ledger=offer.views.find(v=>v.id==='income-ledger').artifact
 const years=[...new Set(ledger.rows.map(r=>r[1]))].sort()
 const discovery=statementDiscoveryContext({},schemas,request,reader)
 expect(discovery.system).toContain(years[0]+'–'+years.at(-1)+' 年合并年报')
 expect(discovery.system).toContain('年报不自动更新')
 const {registerFundHandoff}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const hooks=new Map(),handoff=registerFundHandoff({on:(k,v)=>{hooks.set(k,v);return()=>hooks.delete(k)}})
 const wire=bindingPlanningContext({messages},schemas,offer.views,offer.hint,offer.suggestion,true)
 const stream=plan=>hooks.get('llm/stream')(plan,()=>null)
 const plan=(prior=events,calls=reads,id=messages[0].id,current=()=>true)=>
  projectFilingResults(wire,offer,calls,prior,reader.name,id,{prepare:handoff.prepare,current})
 try{
  const once=plan(),blocks=[]
  for await(const chunk of stream(once))if(chunk.type==='block-end')blocks.push(chunk.block)
  expect(stream(once)).toBeNull()
  expect(blocks).toHaveLength(2)
  expect(blocks[0].text).toContain(quote.dataTime)
  expect(blocks[0].text).toContain(ledger.rows.length+' 份')
  expect(blocks[0].text).not.toMatch(/已创建|已更新|已绑定|已刷新/u)
  expect(blocks[1].name).toBe('research_workbench_create')
  const args=JSON.parse(blocks[1].arguments)
  expect(args).toEqual(pagesPlan)
  const expanded=expandWorkbenchBindings(args,request,records,reader.name)
  const full=validateWorkbench({...expanded,requestId:'verified-pages',originalRequest:request})
  const price=pagesPlan.panels.findIndex(p=>p.binding==='equity-prices')
  expect(full.panels[price].publicData.intervalMinutes).toBeGreaterThan(0)
  expect(full.panels[1-price].publicData).toBeUndefined()
  expect(full.panels[1-price].artifact.rows).toEqual(ledger.rows)
  expect(stream(plan(events.slice(0,-1)))).toBeNull()
  expect(stream(plan(events,reads.slice(1)))).toBeNull()
  expect(stream(plan(events,reads,messages.at(-1).id))).toBeNull()
  expect(stream(plan(events,reads,messages[0].id,()=>false))).toBeNull()
  expect(stream({...plan(),tools:[]})).toBeNull()
  const signal=AbortSignal.abort()
  expect(()=>stream({...plan(),signal})).toThrow()
  expect(financialPagesOffer(request+'再加一页分红明细。',records,reader.name)?.views?.length??0).toBe(0)
  expect(JSON.stringify(events)).toBe(before)
 }finally{handoff.dispose()}
})

const planning=process.env.EWORK_VERIFY_FILING_PROJECTION
it.runIf(planning)('shortens only the matched planning inputs and keeps all original filing evidence',()=>{
 const {request,events,records,reader,schemas,reads}=receipt(planning)
 const create=reads.find(e=>e.data.name==='research_workbench_create')
 const initial=create?events.slice(0,events.indexOf(create)):events
 const calls=initial.filter(e=>e.type==='tool/call')
 const messages=initial.filter(e=>e.type==='user/message'||e.type==='tool/result').map(e=>e.data.message??e.data)
 const id=messages[0].id
 const before=JSON.stringify(events)
 const offer=financialPagesOffer(request,records,reader.name)??annualStatementOffer(request,records,reader.name)
 expect(offer.suggestion.pagesPlan||verifiedBindingChoice(request,calls,offer.views,offer.suggestion)).toBeTruthy()
 const wire=bindingPlanningContext({messages},schemas,offer.views,offer.hint,offer.suggestion,true)
 const project=(req,prior=initial,owner=id)=>projectFilingResults(req,offer,calls,prior,reader.name,owner)
 const short=project(wire)
 expect(short.tools).toBe(wire.tools)
 const size=list=>JSON.stringify(list.map(m=>m.content)).length
 expect(size(short.messages)).toBeLessThan(size(wire.messages)*.4)
 const original=offer.views.find(v=>v.id==='income-ledger').artifact.rows
 const published=[]
 const paired=!!offer.suggestion.pagesPlan
 for(const [i,m] of messages.entries()){
  const call=calls.find(c=>c.data.callId===m.source.callId)
  const filing=call?.data.name===reader.name
  const prices=paired&&call?.data.name==='public_data_query'
  if(!filing&&!prices){
   expect(short.messages[i]).toBe(m)
   continue
  }
  const proof=JSON.parse(short.messages[i].content[0].content[0].text).workbench
  if(prices){
   const original=JSON.parse(m.content[0].content[0].text)
   expect(proof.binding).toBe('equity-prices')
   expect(proof.verified).toBe(original.records.length)
   expect(proof.symbols).toEqual(original.records.map(r=>r.symbol))
   expect(proof.dataTime).toBe(original.dataTime)
   expect(short.messages[i].content[0].content[0].text).not.toContain('"price"')
   expect(short.messages[i].content[0].content[0].text.length).toBeLessThan(m.content[0].content[0].text.length/2)
  }else{
   expect(proof.binding).toBe('income-ledger')
   expect(proof.verified).toBe(proof.years.length)
   for(const year of proof.years)published.push([proof.company,year,proof.ts_code])
  }
  expect(project(wire,initial.filter(e=>e.data.message!==m))).toBe(wire)
  const missing={...wire,messages:messages.filter(x=>x!==m)}
  expect(project(missing)).toBe(missing)
  const repeated={...wire,messages:[...messages,m]}
  expect(project(repeated)).toBe(repeated)
 }
 expect(published.sort()).toEqual(original.map(r=>[r[0],r[1],r[8]]).sort())
 expect(project(wire,initial.filter(e=>e.type!=='tool/result'))).toBe(wire)
 expect(project(wire,initial,messages.at(-1).id)).toBe(wire)
 const broad={...wire,tools:schemas}
 expect(project(broad)).toBe(broad)
 expect(project(short)).toBe(short)
 expect(JSON.stringify(events)).toBe(before)
 const creates=reads.filter(e=>e.data.name==='research_workbench_create')
 if(creates.length>=2){
  const prior=events.slice(0,events.indexOf(creates[1]))
  const first=prior.filter(e=>e.type==='tool/call')
  expect(statementOfferReads(first,prior,reader.name)).toEqual(calls)
  const withoutResult=prior.filter(e=>e.data.message?.source?.callId!==creates[0].data.callId)
  expect(statementOfferReads(first,withoutResult,reader.name)).toBe(first)
  expect(statementOfferReads(reads,events,reader.name)).toBe(reads)
 }
})

// Pass an exported user turn and its authorized source events only.
// Nothing is generated or substituted when a receipt is unavailable.
const datedGroup=process.env.EWORK_VERIFY_DATED_GROUP
it.runIf(datedGroup)('keeps a dated issuer reference bound to the verified prices and closed statements',()=>{
 const {request,rows}=JSON.parse(readFileSync(datedGroup,'utf8'))
 const calls=rows.filter(e=>e.type==='tool/call').map(e=>e.data)
 const observed=captureWorkbenchObservedSources({session:{events:rows},messageId:rows[0].data.id,schemas:calls})
 const reader=observed.find(e=>e.args.api_name==='income').tool
 const plan=(q=request,records=observed)=>financialPagesOffer(q,records,reader)
 const {views,suggestion:{pagesPlan}}=plan()
 const quotes=observed.find(r=>r.args.source==='tencent-quotes').response.records
 const years=new Set(views[1].artifact.rows.map(r=>r[1]))
 expect(views.map(v=>v.id)).toEqual(['equity-prices','income-ledger'])
 expect(views[0].publicData.intervalMinutes).toBeGreaterThan(0)
 expect(views[1].publicData).toBeUndefined()
 expect(pagesPlan.tabs.map(tab=>tab.panelIndexes)).toEqual([[0],[1]])
 expect(pagesPlan.panels[0].title).toContain('今开')
 expect(years.size).toBeGreaterThan(1)
 expect(quotes.length).toBeGreaterThan(1)
 expect(views[1].artifact.rows).toHaveLength(quotes.length*years.size)
 for(const missing of observed){
  expect(plan(request,observed.filter(v=>v!==missing))?.suggestion?.pagesPlan).toBeUndefined()
 }
 for(const extra of ['再加一页股息率。','还要比较经营现金流。','请附股东人数明细。']){
  expect(plan(request+extra)?.suggestion?.pagesPlan).toBeUndefined()
 }
})

const authorizedQuote=process.env.EWORK_VERIFY_QUOTE_CONTINUATION
it.runIf(authorizedQuote)('explains a changed handoff without recording any user or provider data',async()=>{
 const {request,events,schemas,reader}=receipt(authorizedQuote)
 const end=events.findIndex(e=>e.type==='tool/result')
 const batch=events.slice(0,end+1)
 const messages=batch.flatMap(e=>e.type==='user/message'?[e.data]:['assistant/message','tool/result'].includes(e.type)?[e.data.message]:[])
 const messageId=messages[0].id
 const observed=captureWorkbenchObservedSources({session:{events:batch},messageId,schemas})
 expect(observed).toHaveLength(1)
 const reads=batch.filter(e=>e.type==='tool/call')
 const {registerFundHandoff}=await import('../packages/dsh-research-task-runtime/workbench-fund-planning.js')
 const hooks=new Map(),warnings=[]
 const handoff=registerFundHandoff({on:(k,v)=>{hooks.set(k,v);return()=>hooks.delete(k)}},{warn:(...a)=>warnings.push(a)})
 const plan=(current=()=>true)=>statementDiscoveryContext({messages},schemas,request,reader,{
  observed,events:batch,reads,messageId,handoff,current,
 })
 const stream=next=>hooks.get('llm/stream')(next,()=>null)
 try{
  const matched=plan(),calls=[]
  for await(const block of stream(matched))if(block.type==='block-end'&&block.block.type==='tool-call')calls.push(block.block)
  expect(stream(matched)).toBeNull()
  expect(calls).toHaveLength(observed[0].response.records.length)
  expect(calls.every(c=>c.name===reader.name)).toBe(true)
  expect(warnings).toEqual([])
  // Reuse the actual previous request as a reference. It contributes
  // neither a read nor a value to the workbench.
  const {appendMemoryReference}=await import('../packages/dsh-memory-runtime/context.js')
  const {createUserMessage}=await import('@deepseek-ai/dsh-llm')
  const ref=createUserMessage({source:{kind:'plugin',plugin:'dsh-memory-runtime'},content:messages[0].content})
  const job=plan(),extended=appendMemoryReference(job.messages,ref)
  const continued=[]
  for await(const item of stream({...job,messages:extended}))if(item.type==='block-end')continued.push(item.block)
  expect(continued.map(c=>[c.name,c.arguments])).toEqual(calls.map(c=>[c.name,c.arguments]))
  expect(Object.isFrozen(extended)).toBe(true)
  expect(stream(job)).toBeNull()
  for(const extend of [
    m=>[...m,ref],m=>[...appendMemoryReference(m,ref)],m=>appendMemoryReference(m,m[0]),
    m=>appendMemoryReference(m,m.at(-1)),m=>appendMemoryReference(m.slice(1),ref),
    m=>appendMemoryReference(appendMemoryReference(m,ref),ref),()=>extended,
  ]){
    const another=plan()
    expect(stream({...another,messages:extend(another.messages)})).toBeNull()
  }
  expect(warnings).toHaveLength(7)
  warnings.length=0
  expect(stream({...plan(),messages:messages.slice(0,1)})).toBeNull()
  expect(stream({...plan(),tools:[]})).toBeNull()
  expect(stream(plan(()=>false))).toBeNull()
  expect(warnings).toEqual([['[workbench] planning resumed: messages'],['[workbench] planning resumed: tools'],['[workbench] planning resumed: stale']])
 }finally{handoff.dispose()}
})
