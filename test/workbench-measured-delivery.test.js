import {readFileSync} from 'node:fs'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {registerWorkbench} from '../packages/dsh-research-task-runtime/workbench.js'
import {runInNewContext} from 'node:vm'
import {it,expect} from 'vitest'
import {workbenchScopeDeficits} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {workbenchReadingScopeRestored} from '../packages/dsh-research-task-runtime/workbench-panel-delivery.js'
import {researchWorkbenchRecoveryDefinitions} from '../scripts/lib/research-workbench-feedback.mjs'

const path=process.env.EWORK_VERIFY_MEASURED_DELIVERY
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const saved=()=>Object.values(read(path)).map(({nodes,archive})=>{
 const {plan}=read(archive)
 expect(plan.dataMode).not.toBe('simulated')
 expect(nodes.every(n=>n.workbenchId===plan.id)).toBe(true)
 return {nodes,plan}
})

// The original, accepted multi-page plan miscounted three securities as three
// years. Check both the host's table and the saved canvas's market.table.
it.runIf(path)('checks every requested year per issuer before clearing a saved annual scope warning',()=>{
 const {nodes,plan}=saved().find(({plan})=>plan.scopeDeficits?.some(s=>s.entity==='年度报告'))
 const [previous]=plan.scopeDeficits
 expect(previous).toMatchObject({expected:5,actual:3,reason:'missing-records'})
 const panel=plan.panels.find(p=>p.title===previous.panel)
 const node=nodes.find(n=>n.title===panel.title)
 expect(panel.artifact.rows).toHaveLength(15)
 expect(panel.artifact.sources.some(s=>new URL(s.url).hostname==='tushare.pro')).toBe(true)
 expect(workbenchScopeDeficits(plan)).toEqual([])
 expect(workbenchScopeDeficits({...plan,originalRequest:panel.prompt,panels:[panel]})).toEqual([])
 expect(workbenchReadingScopeRestored(panel.artifact,panel)).toBe(true)
 const recover=runInNewContext(researchWorkbenchRecoveryDefinitions()+'\nresearchWorkbenchRecoveryMode')
 expect(recover(node)).toBeNull()
 // Omit just one actual report. All five years and three issuers still occur.
 // A count of rows or distinct years alone would accept the incomplete table.
 const shorter={...panel.artifact,rows:panel.artifact.rows.slice(0,-1)}
 expect(workbenchReadingScopeRestored(shorter,panel)).toBe(false)
 const omitted={...panel.artifact,rows:panel.artifact.rows.slice(0,-5)}
 expect(workbenchReadingScopeRestored(omitted,panel)).toBe(false)
 expect(workbenchScopeDeficits({...plan,panels:[{...panel,artifact:omitted}]}))
  .toMatchObject([{reason:'scope-validation',message:expect.stringContaining('公司')}])
 expect(recover({...node,containerSpec:shorter})).toBe('incomplete-scope')
 expect(workbenchScopeDeficits({...plan,panels:[{...panel,artifact:shorter}]}))
  .toMatchObject([{reason:'scope-validation',message:expect.stringContaining('2024')}])
})

// Only the obsolete quantity warning may change when the saved plan reopens.
it.runIf(path)('reconciles the stored plan without regenerating or editing any panel contents',async()=>{
 const {plan}=saved().find(({plan})=>plan.scopeDeficits?.some(s=>s.entity==='年度报告'))
 const directory=await mkdtemp(join(tmpdir(),'ework-delivery-'))
 const filePath=join(directory,'plans.json')
 let handler,dispose
 try{
  await writeFile(filePath,JSON.stringify([plan]),{mode:0o600,flag:'wx'})
  dispose=await registerWorkbench({tools:{register:()=>()=>{}},webServer:{register:route=>{handler=route.handler;return ()=>{}}}},{},
   {filePath,isTrustedRequest:()=>true,readJsonBody:async()=>({parentSessionId:plan.parentSessionId,acknowledged:[plan.id]})})
  let status
  await handler({method:'POST'},{writeHead:code=>{status=code},end:()=>{}})
  expect(status).toBe(200)
  const [reopened]=read(filePath)
  expect(reopened.scopeDeficits).toBeUndefined()
  expect(reopened.panels.map(p=>p.artifact)).toEqual(plan.panels.map(p=>p.artifact))
  expect(reopened.panels.find(p=>p.title===plan.scopeDeficits[0].panel)?.deliveryStatus).toBeUndefined()
 }finally{await dispose?.();await rm(directory,{recursive:true,force:true})}
})
