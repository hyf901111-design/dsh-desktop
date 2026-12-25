import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {verifiedBindingChoice,annualStatementOffer,bindingPlanningContext,expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {compositionData} from '../packages/dsh-research-task-runtime/composition-data.js'

// Opt in with a local JSON export containing the original user event,
// public quotes and consolidated income tool calls and results (events),
// plus a level-comparison request for those same entities and years
// (request). No provider data or account session is checked into git.
const receipt=process.env.EWORK_VERIFY_INCOME_RECEIPT
it.runIf(receipt)('indexes every annual comparison cell back to the received amount and filing date',()=>{
 const {events,request}=JSON.parse(readFileSync(receipt,'utf8'))
 const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
 const tool=schemas.find(s=>s.name.startsWith('ework__')&&JSON.parse(s.arguments).api_name==='income'&&JSON.parse(s.arguments).params?.ts_code).name
 const messageId=events.find(e=>e.type==='user/message').data.id
 const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const offer=items=>annualStatementOffer(request,items,tool).views
 const views=offer(records)
 expect(views.map(v=>v.id)).toEqual(['income-ledger'])
 const [panel]=views
 const {suggestion}=annualStatementOffer(request,records,tool)
 const {system}=bindingPlanningContext({},[],views,'',suggestion)
 const suggested=JSON.parse(system.match(/改写：(\{.*\})/u)[1])
 expect(suggested.panels).toEqual([{binding:'income-ledger',type:'market',title:suggestion.card,layout:'wide'}])
 const prepared=expandWorkbenchBindings(suggested,request,records,tool)
 const plan=validateWorkbench({...prepared,requestId:messageId,originalRequest:request})
 expect(plan.panels[0].artifact.rows).toEqual(panel.artifact.rows)
 const reads=events.filter(e=>e.type==='tool/call')
 const direct=raw=>verifiedBindingChoice(raw,reads,views,suggestion)
 expect(direct(request+'。还要每股收益。')).toBe(false)
 expect(direct(request+'。画两张图表。')).toBe(false)
 expect(verifiedBindingChoice(request,[...reads,{type:'tool/call',data:{name:'research_workbench_source_catalog'}}],views,suggestion)).toBe(false)
 // A rate comparison can name the requested measure without changing the
 // panel or the underlying records. Check both net income definitions.
 for(const [measure,index] of [['净利率',3],['归母净利率',4]]){
  const choice=panelComposition(panel,'比较两家'+measure,views)
  expect(choice).toEqual({rows:['ledger'],first:'composed',metric:index})
  expect(panel.artifact.columns[choice.metric+2]).toBe(measure+'（%）')
 }
 expect(panelComposition(panel,request,views)).toMatchObject({rows:['ledger'],first:'composed'})
 const data=panel.artifact
 const original=JSON.stringify(data)
 const metrics=compositionData(data)
 expect(metrics).toHaveLength(5)
 for(const m of metrics){
  expect(m.ticks.length*m.series.length).toBe(data.rows.length)
  for(const s of m.series)for(const [i,year] of m.ticks.entries()){
   const row=data.rows[m.ledger.members.get(s.name).get(year)]
   expect(row[0]).toBe(s.name)
   expect(row[m.ledger.when]).toBe(year)
   const report=records.find(r=>r.args.params?.ts_code===row[m.ledger.code]).response.records
    .find(r=>r.end_date===year+'1231'&&String(r.report_type)==='1')
   expect(row[data.columns.indexOf('披露日')].replaceAll('-','')).toBe(report.f_ann_date||report.ann_date)
   const margin=value=>Math.round(value/report.revenue*100*1e4)/1e4
   const amounts=[report.revenue,report.n_income_attr_p,report.n_income,margin(report.n_income),margin(report.n_income_attr_p)]
   expect(s.values[i]).toBe(amounts[m.column-2])
  }
 }
 expect(JSON.stringify(data)).toBe(original)
 for(const r of records){
  const partial=records.filter(item=>item!==r)
  expect(offer(partial)).toEqual([])
  expect(annualStatementOffer(request,partial,tool).suggestion).toBeUndefined()
 }
})
