import {readFileSync} from 'node:fs'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {registerWorkbench} from '../packages/dsh-research-task-runtime/workbench.js'
import {runInNewContext} from 'node:vm'
import {it,expect} from 'vitest'
import {createComponentDataStatusStore,createComponentDataStatusMonitor} from '../scripts/lib/component-data-status.mjs'
import {workbenchScopeDeficits} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {workbenchReadingScopeRestored} from '../packages/dsh-research-task-runtime/workbench-panel-delivery.js'
import {researchWorkbenchFeedbackDefinitions,researchWorkbenchRecoveryDefinitions} from '../scripts/lib/research-workbench-feedback.mjs'

const path=process.env.EWORK_VERIFY_MEASURED_DELIVERY
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const saved=()=>Object.values(read(path)).map(({nodes,archive,bindings})=>{
 const {plan}=read(archive)
 expect(plan.dataMode).not.toBe('simulated')
 expect(nodes.every(n=>n.workbenchId===plan.id)).toBe(true)
 return {nodes,plan,bindings}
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

it.runIf(path)('reports actual coverage separately from generation and update status, without copying the data into events',()=>{
 const {publishResearchWorkbenchProgress,workbenchProgressState}=runInNewContext(
  researchWorkbenchFeedbackDefinitions()+'\n({publishResearchWorkbenchProgress,workbenchProgressState})')
 const delivered=[]
 for(const {plan,nodes,bindings} of saved()){
  const target={},plans=[{id:plan.id,count:plan.panels.length}]
  const snapshot=publishResearchWorkbenchProgress(target,plan.parentSessionId,nodes)
  for(const {delivery} of snapshot.nodes)if(delivery){
   expect(Object.keys(delivery).every(key=>key==='kind'||['count','periods','empty','subjects'].includes(key)&&Number.isSafeInteger(delivery[key]))).toBe(true)
   delivered.push(delivery)
  }
  const store=createComponentDataStatusStore()
  store.publish(plan.parentSessionId,bindings)
  const result=workbenchProgressState(plans,snapshot,false,store.snapshotSession(plan.parentSessionId))
  expect(result.phase).toBe('completed')
  const report=JSON.stringify(result.deliveryLines)
  expect(result.deliveryLines.length).toBeGreaterThan(0)
  expect(report).not.toMatch(/\.OF|\.SH|\.SZ|https?:|GitHub\.com|ThinkFlowLab|贵州茅台|温哥华/u)
  if(snapshot.nodes.some(n=>n.delivery?.kind==='nav')){
   expect(report).toContain('42/63')
   expect(report).toContain('1 只全段缺测')
   expect(JSON.stringify(workbenchProgressState(plans,snapshot,true).deliveryLines)).toContain('1 fund')
  }
  if(snapshot.nodes.some(n=>n.delivery?.kind==='weather')&&bindings.some(b=>b.error?.includes('较早')))
   expect(result.compactRefresh.join()).toContain('来源较早')
  if(nodes.length===2&&report.includes('股票报价')&&report.includes('年报明细')){
   expect(result.compactRefresh.join()).toContain('股票报价 · 每分钟刷新')
   expect(result.compactRefresh.join()).toContain('年报明细 · 静态快照')
  }
  const hidden=workbenchProgressState(plans,{...snapshot,active:false})
  expect(hidden.deliveryLines).toEqual([])
 }
 expect(delivered).toEqual(expect.arrayContaining([
  {kind:'nav',subjects:3,periods:21,count:42,empty:1},
  {kind:'annual',subjects:3,periods:5,count:15},
  {kind:'quotes',count:3},
  {kind:'weather',subjects:2,periods:24},
  {kind:'repositories',count:3}
 ]))
})

const timing=process.env.EWORK_VERIFY_GENERATION_TIMING
it.runIf(timing)('does not label a newly delivered live card as a snapshot when a list read started before its delivery',async()=>{
 const [prior,canvas,following]=JSON.parse(timing).map(read)
 const {nodes}=canvas
 expect(nodes).toHaveLength(1)
 const [card]=nodes
 const binding=following.bindings.find(r=>r.nodeId===card.id)
 expect(binding?.enabled).toBe(true)
 expect(binding.intervalMinutes).toBeGreaterThan(0)
 expect(prior.observedAt).toBeLessThan(card.generationCompletedAt)
 expect(following.observedAt).toBeGreaterThanOrEqual(card.generationCompletedAt)
 const sessionId=binding.sessionId
 const rows=file=>file.bindings.filter(r=>r.sessionId===sessionId)
 expect(rows(prior)).toHaveLength(0)
 const {publishResearchWorkbenchProgress,workbenchProgressState}=runInNewContext(
  researchWorkbenchFeedbackDefinitions()+'\n({publishResearchWorkbenchProgress,workbenchProgressState})')
 const store=createComponentDataStatusStore(),plans=[{id:card.workbenchId,count:1}]
 const target={}
 const through=()=>target.__sherlockWorkbenchGenerationV1?.get(sessionId)?.nodes[0]?.completedAt??0
 let finish
 const received=[]
 const monitor=createComponentDataStatusMonitor({
  sessionId,store,isVisible:()=>true,deliveredThrough:through,
  bridge:{setVisible:()=>{},request:(_,req)=>{
   expect(req.action).toBe('list')
   return new Promise(resolve=>{finish=file=>{received.push(file.observedAt);resolve(rows(file))}})
  }}
 })
 try{
  const snapshot=publishResearchWorkbenchProgress(target,sessionId,nodes)
  expect(through()).toBe(card.generationCompletedAt)
  const state=()=>workbenchProgressState(plans,snapshot,false,store.snapshotSession(sessionId))
  finish(prior)
  await new Promise(resolve=>setImmediate(resolve))
  expect(store.snapshotSession(sessionId)).toMatchObject({ready:true,observed:true,checkedThrough:0})
  expect(state().refreshDetail).toMatch(/^刷新状态待确认/u)
  store.suspend(sessionId)
  expect(state().compactRefresh).toEqual(['刷新状态待确认'])
  expect(state().refreshHistory).toBe('')
  // A follow-up is due immediately, even if the first reply was itself an empty list.
  finish(following)
  await new Promise(resolve=>setImmediate(resolve))
  expect(received).toEqual([prior.observedAt,following.observedAt])
  const current=store.snapshotSession(sessionId)
  expect(current.checkedThrough).toEqual(card.generationCompletedAt)
  expect(state().refreshDetail).toMatch(/^已配置每/u)
  expect(state().refreshHistory).toBe('')
  store.suspend(sessionId)
  expect(state().refreshHistory).toBe('上次观察：')
  expect(state().refreshDetail).not.toMatch(/静态|待确认/u)
  expect(state().compactRefresh[0]).toContain('刷新')
  store.publish(sessionId,rows(following),'research',through())
  const previous=store.snapshotSession(sessionId)
  store.publish(sessionId,rows(following),'research',through())
  expect(store.snapshotSession(sessionId)).toBe(previous)
 }finally{monitor.dispose()}
})
