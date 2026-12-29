import { expect,it } from 'vitest'
import { nextReferenceCheck } from '../packages/dsh-research-task-runtime/workbench-reference-clock.js'
import { nextComponentCheck } from '../packages/dsh-research-task-runtime/workbench-fund-clock.js'
import { readFileSync } from 'node:fs'

// Dates published by the ECB. Only *marked TARGET closures* suppress
// fixings. In particular the Christmas Eve fixing is a trading day.
it('respects TARGET closures, both daylight time transitions and published Christmas Eve',()=>{
 for(const [at,next] of [
  ['2026-03-27T16:05','2026-03-30T15:05'],['2026-04-02T15:06','2026-04-07T15:05'],
  ['2026-04-30T15:05','2026-05-04T15:05'],['2026-05-13T15:05','2026-05-14T15:05'],
  ['2026-10-23T15:06','2026-10-26T16:05'],['2026-12-24T15:59','2026-12-24T16:05'],
  ['2026-12-24T16:05','2026-12-28T16:05'],['2026-12-31T16:06','2027-01-04T16:05'],
  ['2027-03-25T16:09','2027-03-30T15:05']
 ])expect(nextReferenceCheck(Date.parse(at+'Z')),at).toBe(Date.parse(next+'Z'))
 const due=Date.parse('2026-12-24T16:08Z')
 expect(nextReferenceCheck(due,true)).toBe(due+1800000)
 expect(nextReferenceCheck(due+3*3600000,true)).toBe(Date.parse('2026-12-28T16:05Z'))
})

const clockBoard=process.env.EWORK_VERIFY_FX_BUDGET
it.runIf(clockBoard)('keeps a dated choice distinct from a choice of expense and a daily check distinct from a price',async()=>{
 const {request,schemas}=JSON.parse(readFileSync(clockBoard+'/initial.json','utf8'))
 const {planningBindings,initialReferenceContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {dailyCheckFor}=await import('../packages/dsh-research-task-runtime/workbench-daily-check.js')
 const {panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const [source]=JSON.parse(readFileSync(clockBoard+'/native.json','utf8'))
 const offer=q=>initialReferenceContext({},schemas,q,planningBindings(q).views)
 const clock='每天早上九点按北京时间刷新'
 expect(request).toContain(clock)
 expect(dailyCheckFor(request,source.publicData,1)).toEqual({time:'09:00',zone:'Asia/Shanghai'})
 expect(dailyCheckFor(request,source.publicData,2)).toBeUndefined()
 for(const [period,time]of [[clock,'09:00'],['每天北京时间 09:30 刷新','09:30'],['按北京时间每天早上八点半检查一次','08:30']]){
  const q=request.replace(clock,period)
  const {views}=planningBindings(q)
  expect(views.map(v=>v.id),period).toEqual(['ecb-cny-comparison'])
  expect(views[0].publicData.amounts).toEqual(source.publicData.amounts)
  expect(offer(q).system).toContain(time)
  expect(panelComposition(views[0],q,views)).toMatchObject({rows:['outlay: total'],tabs:['outlay','trace','fixings']})
 }
 for(const label of ['选一个日期','点选一个公布日','挑一天']){
  expect(offer(request.replace('选一天',label)),label).toBeDefined()
 }
 for(const q of [request.replace('选一天','选一笔'),request.replace('选一天','三选一'),request.replace('机票','或者选机票'),
  request+'还要加上服务费用。',request+'另加 8600 元。',request+'新增一笔税款。',request+'年化波动率最高的是哪一笔？',
  request.replace(clock,'每天早上九点看一眼'),request.replace(clock,'每天北京时间 27:40 刷新'),request.replace(clock,'每隔九小时更新'),
  request.replace(clock,clock+'，晚上七点也检查一次'),request.replace(clock,'每天早上九点按东京时间刷新'),
  request.replace(clock,'只保留静态快照'),request.replace(clock,'每天九点更新，周末不用刷新')]){
  expect(offer(q),q).toBeUndefined()
 }
})

it.runIf(clockBoard&&process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')('runs the selected clock on a live ECB recipe and preserves the publication fallback',async()=>{
 const {request}=JSON.parse(readFileSync(clockBoard+'/initial.json','utf8'))
 const [panel]=JSON.parse(readFileSync(clockBoard+'/native.json','utf8'))
 const {dailyCheckFor,componentCheckSchedule}=await import('../packages/dsh-research-task-runtime/workbench-daily-check.js')
 const {createPublicDataClient}=await import('../packages/dsh-research-task-runtime/public-data-client.js')
 const {preparePublicDataPanel}=await import('../packages/dsh-research-task-runtime/workbench-public-data.js')
 const dailyCheck=dailyCheckFor(request,panel.publicData,1)
 const {recipe,data}=await preparePublicDataPanel({...panel,dailyCheck},createPublicDataClient())
 expect(data.detailRows.length).toBeGreaterThan(10)
 const at=Date.parse('2026-12-25T01:00Z')
 const {mapping,intervalMinutes}=recipe
 expect(componentCheckSchedule(recipe)).toEqual({dailyCheck:{time:'09:00',zone:'Asia/Shanghai'}})
 expect(nextComponentCheck(mapping,intervalMinutes,at-1)).toBe(at)
 expect(nextComponentCheck(mapping,intervalMinutes,at)).toBe(at+86400000)
 expect(nextComponentCheck(mapping,60,at)).toBe(at+3600000)
 delete mapping.observedWorkbench.dailyCheck
 expect(nextComponentCheck(mapping,intervalMinutes,at)).toBe(Date.parse('2026-12-28T16:05Z'))
},30000)


// Reload the actual saved bindings at the completion time recorded for
// each task. They predate clock-aware scheduling in the desktop process.
// No requests, prices, workspace identities or schedules are fabricated.
const savedClocks=process.env.EWORK_VERIFY_ECB_TIMERS
it.runIf(savedClocks)('restores the saved daily clock without fetching or editing a workbench',async()=>{
 const {ComponentDataRefresh}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
 const read=file=>JSON.parse(readFileSync(file,'utf8'))
 const cases=JSON.parse(savedClocks)
 expect(cases.some(x=>!x.label)).toBe(true)
 expect(cases.filter(x=>x.label).length).toBeGreaterThanOrEqual(2)
 for(const {record,bindings,label} of cases){
  const [task]=read(record)
  expect(task.state).toBe('completed')
  const row=read(bindings).find(r=>r.sessionId===task.parentSessionId&&r.nodeId===task.canvasNodeId)
  const plan=row.mapping.observedWorkbench
  expect(plan.kind).toBe('ecb-cross-rate')
  expect(plan.dailyCheck?.time??null).toBe(label)
  const now=task.completedAt
  expect(row.nextRun).toBeGreaterThan(now+5000)
  const unexpected=()=>{throw Error('Opening an existing session must not trigger a write or request')}
  const service=new ComponentDataRefresh({owner:()=>row.ownerAccountId,now:()=>now,
   load:async()=>[structuredClone(row)],save:unexpected,execute:unexpected,apply:unexpected})
  try{
   await service.load()
   const [loaded]=service.list(row.sessionId)
   if(!label)expect(loaded.nextRun).toBe(row.nextRun)
   else {
    const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    expect(time.format(loaded.nextRun)).toBe(label)
    expect(loaded.nextRun).toBeGreaterThan(now)
    expect(loaded.nextRun).toBeLessThanOrEqual(now+86400000)
   }
   expect(loaded.viewPaused).toBe(true)
   expect(loaded.revision).toBe(row.revision)
   expect(loaded.mapping).toEqual(row.mapping)
   expect(loaded.requests).toEqual(row.requests)
  }finally{await service.dispose()}
 }
})

const file=process.env.EWORK_VERIFY_REFERENCE_BOARD
it.runIf(file)('uses the saved source recipe only for the daily ECB cadence',()=>{
 const {recipe}=JSON.parse(readFileSync(file,'utf8'))
 expect(recipe.intervalMinutes).toBe(1440)
 expect(recipe.mapping.observedWorkbench.kind).toBe('ecb-cross-rate')
 const now=Date.parse('2026-12-24T16:05Z')
 expect(nextComponentCheck(recipe.mapping,recipe.intervalMinutes,now)).toBe(Date.parse('2026-12-28T16:05Z'))
 for(const manual of [0,30,120,2880])
  expect(nextComponentCheck(recipe.mapping,manual,now)).toBe(now+manual*60000)
})
