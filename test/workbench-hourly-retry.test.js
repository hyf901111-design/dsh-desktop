import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {bindingPlanningContext,expandWorkbenchBindings,rejectedBindingPlan} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'

// Opt in with the unmodified request and event slice from a real failed
// forecast + htmlFile submission. Do not ship records or session ids.
const receipt=process.env.EWORK_VERIFY_HOURLY_RECEIPT
it.runIf(receipt)('retains the exact hourly forecast after public lookups and a rejected webpage submission',()=>{
 const {events,request}=JSON.parse(readFileSync(receipt,'utf8'))
 const reads=events.filter(e=>e.type==='tool/call')
 const messageId=events.find(e=>e.type==='user/message'&&e.data.source?.kind==='user').data.id
 const schemas=reads.map(e=>e.data)
 const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 expect(records.length).toBeGreaterThan(1)
 const plan=rejectedBindingPlan(request,reads,events,records)
 expect(plan.views.map(v=>v.id)).toEqual(['met-hourly'])
 const {system}=bindingPlanningContext({},[],plan.views,plan.note)
 expect(system).toContain('此前提交没有创建组件')
 expect(system).toContain('逐小时原值')
 const draft=JSON.parse(system.match(/改写：(\{.*\})/u)[1])
 const expanded=expandWorkbenchBindings({...draft,requestId:messageId},request,records)
 const {panels}=validateWorkbench({...expanded,originalRequest:request})
 expect(panels).toHaveLength(1)
 const {publicData}=panels[0]
 expect(publicData.intervalMinutes).toBe(60)
 for(const r of publicData.requests){
  const expected=JSON.parse(r.parameters_json)
  expect(expected.limit).toBe(24)
  expect(records.some(item=>{
   const actual=JSON.parse(item.args.parameters_json)
   return item.response.records.length>=expected.limit&&actual.lat===expected.lat&&actual.lon===expected.lon
  })).toBe(true)
 }
 const reading=panelComposition(panels[0],request,panels)
 expect(reading.rows).toEqual(['where'])
 expect(reading.rules.rows.map(r=>r.a[2])).toEqual(publicData.locations)
 expect(rejectedBindingPlan(request,reads,events.slice(0,-1),records)).toBeUndefined()
 expect(rejectedBindingPlan(request,reads,events,records.slice(1))).toBeUndefined()
 expect(rejectedBindingPlan(request,reads.slice(0,-1),events,records)).toBeUndefined()
})
