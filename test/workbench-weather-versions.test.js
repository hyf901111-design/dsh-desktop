import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,it} from 'vitest'
import {readTemplateModel} from '../packages/dsh-research-task-runtime/component-template-registry.js'
import {ComponentDataRefresh} from '../packages/dsh-research-task-runtime/component-data-refresh.js'
import {componentDataStatusView,createComponentDataStatusStore} from '../scripts/lib/component-data-status.mjs'

// Use a saved workbench, its actual binding, and unaltered later MET responses.
// Replay isolated from the live account. No writes go back to the board.
const input=process.env.EWORK_VERIFY_FORECAST_REVISIONS
it.runIf(input)('distinguishes an older station edition from a failed query and preserves the newer view',async()=>{
 const {archive,directory}=JSON.parse(input)
 const read=file=>JSON.parse(readFileSync(file,'utf8'))
 const {plan,cards}=read(archive)
 expect(plan.dataMode).not.toBe('simulated')
 const binding=read(join(directory,'stored.json'))
 expect(binding.mapping.observedWorkbench.settings.profile).toBe('met-hourly')
 const spec=cards[0].output
 const {data}=readTemplateModel(spec)
 const samples=binding.requests.map((r,i)=>read(join(directory,i+'.json')))
 expect(samples.every((r,i)=>r.sourceId==='met-weather'&&r.sourceUrl===data.sources[i].url)).toBe(true)
 const index=samples.findIndex((r,i)=>Date.parse(r.dataTime)<Date.parse(data.exploration.published[i]))
 expect(index).toBeGreaterThanOrEqual(0)
 const writes=[]
 const runtime=new ComponentDataRefresh({
   owner:()=>binding.ownerAccountId,load:async()=>[binding],save:async()=>{},
   inspect:async()=>({writable:true,spec}),apply:async(...args)=>{writes.push(args)},
   execute:async(row,request)=>samples[binding.requests.findIndex(r=>r.key===request.key)]
 })
 try{
   await runtime.load()
   const row=await runtime.refresh(binding.id)
   expect(writes).toHaveLength(0)
   expect(row.status).toBe('error')
   expect(row.refreshIssue).toBe('older-forecast')
   expect(row.lastSuccess).toBe(binding.lastSuccess)
   expect(row.successSequence).toBe(binding.successSequence)
   expect(row.dataAsOf).toBe(data.asOf)
   const scope=data.exploration
   const local=iso=>new Date(Date.parse(iso)+(scope.zone==='北京时间'?28800000:0)).toISOString().slice(11,19)
   expect(row.error).toContain(scope.labels[index])
   expect(row.error).toContain(local(samples[index].dataTime))
   expect(row.error).toContain(local(scope.published[index]))
   const store=createComponentDataStatusStore()
   store.publish(row.sessionId,[row])
   const state=store.read(row.sessionId,row.nodeId)
   expect(state.error).toBeUndefined()
   const view=componentDataStatusView(state,null,{containerSpec:spec})
   expect(view.detail).toContain('较早')
   expect(view.time).toContain('预报')
   expect(view.title).toContain(data.rows[0][0])
   expect(view.title).toContain(data.rows.at(-1)[0])
   expect(view.title).toContain(scope.zone)
 }finally{await runtime.dispose()}
})
