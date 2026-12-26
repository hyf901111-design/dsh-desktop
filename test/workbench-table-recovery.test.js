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
