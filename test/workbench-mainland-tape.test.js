import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {it,expect} from 'vitest'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {measurementProjection,measurementRows,nextMeasurement} from '../packages/dsh-research-task-runtime/workbench-measurements.js'
import {compositionData} from '../packages/dsh-research-task-runtime/composition-data.js'

import {quoteWindow,nextComponentCheck} from '../packages/dsh-research-task-runtime/workbench-fund-clock.js'
const courier=process.env.EWORK_VERIFY_COURIER
it.runIf(courier)('respects a spoken one-minute trading window in an online two-source submission',async()=>{
 const {request,provider,sequence}=JSON.parse(readFileSync(join(courier,'observed.json'),'utf8'))
 expect(provider).toBe('ework-ark')
 const {marketHoursRequested}=await import('../packages/dsh-research-task-runtime/workbench-refresh-scope.js')
 const {title,requestId,panels:[card]}=sequence.find(s=>s.name==='research_workbench_create').arguments
 const quote=sequence.find(s=>s.arguments?.source==='tencent-quotes').result
 const {panels:[panel]}=validateWorkbench({title,requestId,originalRequest:request,panels:[card]})
 expect(panel.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1,marketHours:true})
 const {mapping,data}=measurementProjection(panel,panel.publicData,[quote])
 expect(data.note).toContain('09:30')
 const instant=s=>Date.parse('2026-12-28T'+s+':00+08:00')
 expect(nextComponentCheck(mapping,1,instant('11:30'))).toBe(instant('13:00'))
 expect(nextComponentCheck(mapping,1,instant('15:00'))).toBe(instant('09:30')+86_400_000)
 for(const pace of ['交易时段内每隔 1 分钟自动刷新','交易时间内一分钟刷一次','盘中1分钟同步一次','开盘时，每分钟更新','盘中按分钟检查']){
  expect(marketHoursRequested(request.replace('交易时段一分钟更新一次',pace)),pace).toBe(true)
 }
 for(const pace of ['盘中每五分钟检查','交易日开盘更新一次','非交易时段每分钟更新','不要盘中每分钟刷新',
    '交易时段只刷新一次','交易时间内十分钟更新一次','交易时段一分钟内更新','盘中每分钟更新，盘后继续','交易时段每分钟更新，但不限交易时间']){
  expect(marketHoursRequested(request.replace('交易时段一分钟更新一次',pace)),pace).toBe(false)
 }
})

const dir=process.env.EWORK_VERIFY_INDUSTRIAL
const receipt=file=>JSON.parse(readFileSync(join(dir,file+'.json'),'utf8'))
const submitted=()=>{
 const {request,provider,sequence}=receipt('observed')
 expect(provider).toBe('ework-ark')
 const create=sequence.find(s=>s.name==='research_workbench_create')
 return {request,plan:create.arguments}
}
it.runIf(dir)('keeps the turnover column and refresh recipe when a hosted planner submits a mainland table',()=>{
 const {request,plan}=submitted()
 const {args,response}=receipt('quote')
 const actual=plan.panels[0]
 expect(actual.publicData.profile).toBe('quotes-table')
 expect(args.source).toBe('tencent-quotes')
 // Use the original first panel. The second one references a separate
 // shared dataset of annual reports outside this price read.
 const {panels:[panel]}=validateWorkbench({title:plan.title,requestId:plan.requestId,originalRequest:request,panels:[actual]})
 expect(panel.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1,quoteTurnover:true,marketHours:true})
 const {mapping,data}=measurementProjection(panel,panel.publicData,[response])
 const amount=data.columns.indexOf('成交额（元）')
 expect(amount).toBeGreaterThan(0)
 expect(data.rows.map(row=>row[amount])).toEqual(response.records.map(item=>item.turnoverCny))
 expect(data.rows.map(row=>row[7])).toEqual(response.records.map(item=>item.time))
 const measures=compositionData(data)
 expect(measures.find(m=>m.name==='成交额').series.map(s=>s.values[0])).toEqual(response.records.map(item=>item.turnoverCny))
 const reading=panelComposition(panel,request,[panel])
 expect(reading).toBeDefined()
 expect(measures[reading.metric].name).toBe('行情涨跌幅')
 const stamp=s=>Date.parse(s+':00+08:00')
 const tick=s=>nextComponentCheck(mapping,1,stamp(s))
 expect(tick('2026-12-28T09:40')).toBe(stamp('2026-12-28T09:41'))
 expect(tick('2026-12-28T11:29')).toBe(stamp('2026-12-28T11:30'))
 expect(tick('2026-12-28T11:30')).toBe(stamp('2026-12-28T13:00'))
 expect(tick('2026-12-28T15:00')).toBe(stamp('2026-12-29T09:30'))
 expect(tick('2026-12-25T15:00')).toBe(stamp('2026-12-28T09:30'))
 expect(quoteWindow(stamp('2026-12-27T09:31'))).toBe(stamp('2026-12-28T09:30'))
 expect(nextMeasurement(data,measurementRows(mapping,{q0:response})).rows).toEqual(data.rows)
})

it.runIf(dir)('starts a split intraday and annual report with one verified batch and one fiscal range per issuer',async()=>{
 const {statementDiscoveryContext,priceComparison}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {financialPageScope,expandReportGroup}=await import('../packages/dsh-research-task-runtime/workbench-financial-pages.js')
 const {observedEquities}=await import('../packages/dsh-research-task-runtime/workbench-equity-selection.js')
 const {pendingIncomeCodes}=await import('../packages/dsh-research-task-runtime/workbench-income.js')
 const {request,events,schemas}=receipt('income')
 const call=events.find(e=>e.type==='tool/call'&&JSON.parse(e.data.arguments).params?.ts_code)
 const reader=schemas.find(t=>t.name===call.data.name)
 const scope=financialPageScope(request)
 expect(scope).toMatchObject({priceIndex:0,stacked:true})
 const first=statementDiscoveryContext({},schemas,request,reader)
 expect(first?.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_source_catalog'])
 const quotes=[{tool:'public_data_query',...receipt('quote')}]
 const price=priceComparison(scope.prices,quotes)
 expect(price?.suggestion?.complete).toBe(true)
 expect(price.views[0].publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1,quoteTurnover:true,marketHours:true})
 const symbols=observedEquities(scope.prices,quotes)
 const detail=expandReportGroup(scope.statements,symbols,0)
 const annual='比较各年'+detail
 expect(pendingIncomeCodes(annual,quotes,reader.name,scope.prices)).toEqual(quotes[0].response.records.map(row=>
  row.code+'.'+row.symbol.slice(0,2).toUpperCase()))
 expect(pendingIncomeCodes(annual+'和每股收益',quotes,reader.name,scope.prices)).toBeUndefined()
 expect(expandReportGroup(scope.statements.replace('三家','四家'),symbols,0)).toBeUndefined()
 for(const bad of ['换手率','成交额占行业比例','人民币资金流向']){
  expect(priceComparison(scope.prices.replace('成交额',bad),quotes)?.suggestion?.complete).not.toBe(true)
 }
 for(const changed of ['归母净利润和现金流','归母净利润同比','归母净利润和每股收益']){
  expect(statementDiscoveryContext({},schemas,request.replace('归母净利润',changed),reader)).toBeUndefined()
 }
})

it.runIf(dir)('retains the annual amounts reported by each authorized issuer without inferring missing profit bases',async()=>{
 const {financialPagesOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {incomeWindow,incomeRangeReader}=await import('../packages/dsh-research-task-runtime/workbench-income.js')
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const {financialPageScope}=await import('../packages/dsh-research-task-runtime/workbench-financial-pages.js')
 const {request,events,schemas}=receipt('income')
 const annual=captureWorkbenchObservedSources({session:{events},messageId:events[0].data.id,schemas})
 expect(annual).toHaveLength(3)
 const tool=annual[0].tool,reader=schemas.find(s=>s.name===tool)
 const scope=incomeWindow(financialPageScope(request).statements)
 expect(scope.amountsOnly).toBe(true)
 const fields=incomeRangeReader(reader,scope).parameters.properties.fields.enum[0].split(',')
 expect(fields).toContain('n_income_attr_p')
 expect(fields).not.toContain('n_income')
 // Inspect only the authorized report receipts and raw price response from
 // the same board. Do not create new call events or claim a joint handoff.
 const quote={tool:'public_data_query',...receipt('quote')}
 const readings=[quote,...annual]
 const plans=(text,data=readings)=>financialPagesOffer(text,data,tool)
 const offer=plans(request)
 expect(offer?.suggestion.pagesPlan.tabs).toBeUndefined()
 expect(offer.suggestion.pagesPlan.panels.map(p=>p.binding)).toEqual(['equity-prices','income-ledger'])
 const [tape,ledger]=offer.views
 expect(tape.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1,marketHours:true,quoteTurnover:true})
 expect(ledger.publicData).toBeUndefined()
 expect(ledger.artifact.columns).toEqual(['公司','年报','营业收入（元）','归母净利润（元）','披露日','证券代码'])
 expect(ledger.artifact.rows).toHaveLength(12)
 for(const [name,year,sales,profit,release,code] of ledger.artifact.rows){
  const report=annual.find(s=>s.args.params.ts_code===code).response
  expect(report.fields).not.toContain('n_income')
  const row=report.records.find(d=>d.end_date===year+'1231')
  expect([sales,profit,release.replaceAll('-','')]).toEqual([row.revenue,row.n_income_attr_p,row.f_ann_date||row.ann_date])
  expect(quote.response.records.some(q=>q.code===code.slice(0,6)&&q.name===name)).toBe(true)
 }
 expect(compositionData(ledger.artifact).map(m=>m.name)).toEqual(['营业收入','归母净利润'])
 expect(plans(request,readings.slice(0,-1))).toBeUndefined()
 for(const extra of ['、合并净利润','及净利率','与每股收益','和归母净利润率','，换算美元','，利润分部拆解','，查现金流']){
  expect(plans(request.replace('归母净利润','归母净利润'+extra)),extra).toBeUndefined()
 }
})
