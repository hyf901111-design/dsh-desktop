import {readFileSync} from 'node:fs'
import {webcrypto} from 'node:crypto'
import {expect,it} from 'vitest'
import {createRequire} from 'node:module'
import {archivedTableReadings,recoverableWorkbench} from '../packages/dsh-research-task-runtime/workbench.js'
import {restoredWorkbenchTable,uncomposedWorkbenchTable} from '../scripts/lib/board-tabs-workspace.mjs'

// The deployed renderer embeds function sources verbatim. Use the Node
// module here so the test bundler cannot reformat the saved table HTML.
const require=createRequire(import.meta.url)
const {readTemplateModel}=require('../packages/dsh-research-task-runtime/component-template-registry.js')
const {ResearchTaskRuntime}=require('../packages/dsh-research-task-runtime/index.js')

// Opt in with an export of a single completed private workbench: its plan,
// tasks and saved canvas artifacts before repair, and its original outputs.
// Keep all session IDs and financial records outside the repository.
const receipt=process.env.EWORK_VERIFY_TABLE_RECOVERY
it.runIf(receipt)('reattaches the validated view only to its exact original table or narrated chart, across restarts',async()=>{
 const {plan,tasks,artifacts,outputs}=JSON.parse(readFileSync(receipt,'utf8'))
 expect(plan.dataMode).not.toBe('simulated')
 expect(tasks.every(t=>t.publicData?.requests?.length||t.hostContext?.workbenchRequest?.dataMode==='source')).toBe(true)
 let saved={version:1,tasks}
 for(let pass=0;pass<2;pass++){
  const runtime=new ResearchTaskRuntime({
   storage:{load:()=>saved,save:value=>{saved=value}},
   adapter:{start(){throw Error('Recovery may not rerun a model')}}
  })
  await runtime.restore()
  const prior=recoverableWorkbench([plan],plan.parentSessionId,runtime.tasks,plan.createdAt+1)
  expect(prior).toBe(plan)
  const info=archivedTableReadings(prior,runtime.tasks)
  expect(JSON.stringify(info)).not.toContain('sherlock-template-data')
  // Include narrated charts. Their separate body causes the renderer
  // to rebuild them just like tables, even when no refresh took place.
  const eligible=artifacts.filter(uncomposedWorkbenchTable)
  for(const [i,panel] of plan.panels.entries()){
   const original=readTemplateModel(outputs[i])
   const node=artifacts.find(n=>n.id===panel.nodeId)
   if(!original?.reading||original.data.type!=='chart'||!original.data.body||!node)continue
   const task=runtime.tasks.get(panel.taskId)
   expect(readTemplateModel(JSON.parse(task.finalOutput))).toEqual(original)
   if(!readTemplateModel(node.containerSpec)?.reading)expect(eligible).toContain(node)
  }
  expect(eligible.length).toBeGreaterThan(0)
  for(const node of eligible){
   const original=outputs[plan.panels.findIndex(p=>p.nodeId===node.id)]
   const restore=item=>restoredWorkbenchTable(item,info,webcrypto.subtle)
   const result=await restore(node)
   expect(result).toEqual(original)
   expect(await restore({...node,containerSpec:result})).toBeUndefined()
   for(const other of artifacts.filter(n=>n!==node)){
    for(const key of ['title','id','generationTaskId','containerSpec']){
     if(node[key]!==other[key])expect(await restore({...node,[key]:other[key]})).toBeUndefined()
    }
   }
   // A local edit outside the inert payload must be preserved as well.
   const edited={...node.containerSpec,html:node.containerSpec.html+'\n'}
   expect(await restore({...node,containerSpec:edited})).toBeUndefined()
   expect(await restore(node)).toEqual(original)
  }
  await runtime.persist()
  await runtime.dispose()
 }
})

// Use actual public source workbench receipts and the corresponding jobs.
// Reopen the plan store with a fresh task store, as after history eviction.
// The renderer must not relaunch a model or a network request on a read.
const publicReceipts=process.env.EWORK_VERIFY_PUBLIC_RECEIPTS
it.runIf(publicReceipts)('keeps delivered public readings across task eviction and restricts retries to the original node',async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises')
 const {join}=await import('node:path')
 const {tmpdir}=await import('node:os')
 const {JsonResearchTaskStorage}=require('../packages/dsh-research-task-runtime/index.js')
 const {registerWorkbench}=require('../packages/dsh-research-task-runtime/workbench.js')
 const {retainPublicResults,savedPublicResult}=require('../packages/dsh-research-task-runtime/workbench-public-retention.js')
 const {plans,tasks,expired}=JSON.parse(readFileSync(publicReceipts,'utf8'))
 const ids=new Set(expired)
 expect(ids.size).toBeGreaterThan(0)
 expect(tasks.length).toBeGreaterThan(0)
 expect(plans.every(p=>p.dataMode!=='simulated'&&!p.canvasSessionId)).toBe(true)
 const expected=new Map(tasks.map(t=>[t.taskId,t]))
 const dir=await mkdtemp(join(tmpdir(),'workbench-reopen-'))
 const filePath=join(dir,'plans.json')
 const forbidden=()=>{throw Error('Reading a saved panel must not generate new content')}
 const open=async storage=>{
  const runtime=new ResearchTaskRuntime({adapter:{start:forbidden},storage,publicDataClient:{query:forbidden}})
  await runtime.restore()
  let route
  const stop=await registerWorkbench({tools:{register:()=>()=>{}},webServer:{register:r=>{route=r;return ()=>{}}}},
    runtime,{filePath,isTrustedRequest:()=>true,readJsonBody:r=>r.body})
  const request=async body=>{
   let output
   await route.handler({method:'POST',body},{writeHead:code=>expect(code).toBe(200),end:s=>{output=JSON.parse(s)}})
   return output
  }
  return {runtime,request,dispose:async()=>{await stop();await runtime.dispose()}}
 }
 try{
  await writeFile(filePath,JSON.stringify(plans),{mode:0o600})
  const prior=new JsonResearchTaskStorage(join(dir,'prior.json'))
  await prior.save({version:1,tasks})
  const previous=await open(prior)
  try{expect(previous.runtime.tasks.size).toBe(tasks.length)}finally{await previous.dispose()}
  const saved=JSON.parse(readFileSync(filePath,'utf8'))
  let checked=0,retried=0,delivered=0
  const fresh=await open(new JsonResearchTaskStorage(join(dir,'after.json')))
  try{
   expect(fresh.runtime.tasks.size).toBe(0)
   for(const plan of saved){
    const parentSessionId=plan.parentSessionId
    const {plans:offered}=await fresh.request({parentSessionId})
    const offer=offered.find(p=>p.id===plan.id)
    if(plan.applied)expect(offer).toBeUndefined()
    else{
     expect(offer).toBeDefined()
     expect(offer).not.toHaveProperty('publicResults')
    }
    for(const panel of plan.panels){
     const job=expected.get(panel.taskId)
     if(!job)continue
     const restored=savedPublicResult(plan,panel)
     const original=readTemplateModel(JSON.parse(job.finalOutput))
     expect(readTemplateModel(JSON.parse(restored.preparedOutput))).toEqual(original)
     expect(plan.publicResults[panel.nodeId].model).not.toHaveProperty('html')
     expect(restored.preparedDelivery?.deliveryStatus).toBe(job.deliveryStatus)
     if(offer){
      const card=offer.panels.find(p=>p.nodeId===panel.nodeId)
      expect(card.preparedOutput).toBe(restored.preparedOutput)
      expect(card.error).toBeUndefined()
      delivered++
     }
     // Even another valid node, plan or real instruction is not a match.
     const other=plans.find(p=>p.id!==plan.id&&p.parentSessionId!==parentSessionId)
     expect(savedPublicResult({...plan,parentSessionId:other.parentSessionId},panel)).toBeUndefined()
     expect(savedPublicResult(plan,{...panel,prompt:other.originalRequest})).toBeUndefined()
     expect(savedPublicResult(plan,{...panel,taskId:other.panels[0].taskId})).toBeUndefined()
     checked++
    }
    if(!plan.applied&&plan.panels.some(p=>ids.has(p.nodeId))){
     await fresh.request({parentSessionId,acknowledged:[plan.id]})
    }
    for(const panel of plan.panels.filter(p=>ids.has(p.nodeId))){
     const retry=fresh.runtime.expiredPublicRequest
     const r=retry(parentSessionId,panel.nodeId,panel.prompt)
     expect(r.publicData).toEqual(panel.publicData)
     expect(r.publicDataPrompt).toBe(panel.prompt)
     const other=plans.find(p=>p.id!==plan.id&&p.parentSessionId!==parentSessionId)
     expect(retry(other.parentSessionId,panel.nodeId,panel.prompt)).toBeUndefined()
     expect(retry(parentSessionId,panel.nodeId,other.originalRequest)).toBeUndefined()
     expect(retry(parentSessionId,other.panels[0].nodeId,panel.prompt)).toBeUndefined()
     retried++
    }
   }
   expect(checked).toBe(tasks.length)
   expect(delivered).toBeGreaterThan(0)
   expect(retried).toBe(ids.size)
   expect(fresh.runtime.tasks.size).toBe(0)
   expect(retainPublicResults(saved,expected)).toBe(false)
  }finally{await fresh.dispose()}
 }finally{await rm(dir,{recursive:true,force:true})}
},60000)
