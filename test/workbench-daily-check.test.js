import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {nextComponentCheck} from '../packages/dsh-research-task-runtime/workbench-fund-clock.js'
import {componentCheckSchedule,dailyCheckFor,readDailyCheck} from '../packages/dsh-research-task-runtime/workbench-daily-check.js'
import {createPublicDataClient} from '../packages/dsh-research-task-runtime/public-data-client.js'
import {preparePublicDataPanel} from '../packages/dsh-research-task-runtime/workbench-public-data.js'
import {ComponentDataRefresh} from '../packages/dsh-research-task-runtime/component-data-refresh.js'
import {continuePublicBindings,journalDiscoveryContext,verifiedBindingChoice} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {workbenchProgressState} from '../scripts/lib/research-workbench-feedback.mjs'
import {createComponentDataStatusStore,componentDataStatusView} from '../scripts/lib/component-data-status.mjs'
const receipt=process.env.EWORK_VERIFY_JOURNAL_TIME
const read=file=>JSON.parse(readFileSync(join(receipt,file+'.json'),'utf8'))

it.runIf(receipt)('takes one daily wall time from an explicit check, never a reading habit, quote, prototype or conflicting instruction',()=>{
 const {request}=read('observed')
 const [panel]=read('native')
 const forText=(text,size=1)=>dailyCheckFor(text,panel.publicData,size)
 const slot='每天早上八点查一次'
 const when=words=>forText(request.replace(slot,words))
 expect(forText(request)).toEqual({time:'08:00',zone:'local'})
 expect(when('每天早上8点半刷新')).toEqual({time:'08:30',zone:'local'})
 expect(when('北京时间每日 07:15 检查')).toEqual({time:'07:15',zone:'Asia/Shanghai'})
 expect(when('每天晚上十点十五分自动更新')).toEqual({time:'22:15',zone:'local'})
 expect(when('每天 UTC 00:00 更新')).toEqual({time:'00:00',zone:'UTC'})
 expect(when('每天 16:30 重新获取')).toEqual({time:'16:30',zone:'local'})
 for(const value of ['每天早上八点看','每天八点以前查一次','不需要每天八点更新','每个工作日八点刷新',
   '每天八点提醒我','每隔 8 小时刷新','每天 07:60 刷新','每天 24:00 刷新','每天 8:30 或 9:30 检查',
   '巴黎时间每天八点检查','每天 CET 08:00 检查','纽约时间每天八点检查','每天早上八点查一次，晚上六点再查','每天八点查一次，仅手动','“每天八点查一次”是标题',
   '每天零点五十分到六点半更新','每天八点更新，其实不用自动刷新','每天上午八点半查一次，改到次日','周末除外，每天八点更新']){
  expect(when(value),value).toBeUndefined()
 }
 expect(forText(request,2)).toBeUndefined()
 expect(dailyCheckFor(request,{...panel.publicData,intervalMinutes:0},1)).toBeUndefined()
 expect(dailyCheckFor(request,{...panel.publicData,intervalMinutes:60},1)).toBeUndefined()
 expect(readDailyCheck({time:'09:60',zone:'local'})).toBeUndefined()
 expect(readDailyCheck({time:'23:10',zone:'Asia/Tokyo'})).toBeUndefined()
})

it.runIf(receipt&&process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')('pins a real daily Crossref binding to the requested clock across refresh, suspension and restart',async()=>{
 const {request,session,model,provider}=read('observed')
 expect(provider).toBe('ework-ark')
 expect(model).toBeTruthy()
 const [panel]=read('native')
 const dailyCheck=dailyCheckFor(request,panel.publicData,1)
 const client=createPublicDataClient()
 const {recipe,output,data}=await preparePublicDataPanel({...panel,dailyCheck},client)
 expect(data.items).toHaveLength(10)
 expect(recipe.mapping.observedWorkbench.dailyCheck).toEqual({time:'08:00',zone:'local'})
 const day=(offset,h=8,m=0)=>+new Date(2026,11,28+offset,h,m)
 const tick=(time=day(0),min=1440)=>nextComponentCheck(recipe.mapping,min,time)
 expect(tick(day(0)-1)).toBe(day(0))
 expect(tick()).toBe(day(1))
 expect(tick(day(0,14,12))).toBe(day(1))
 expect(tick(day(0,15),60)).toBe(day(0,16))
 const china={...recipe.mapping,observedWorkbench:{...recipe.mapping.observedWorkbench,dailyCheck:{...dailyCheck,zone:'Asia/Shanghai'}}}
 const midnight=Date.UTC(2026,11,29)
 expect(nextComponentCheck(china,1440,midnight-1)).toBe(midnight)
 expect(nextComponentCheck(china,1440,midnight)).toBe(midnight+86400000)

 let now=day(0,7),stored,calls=0
 const initial=JSON.parse(output)
 const engine=new ComponentDataRefresh({
  now:()=>now,owner:()=>session,save:async rows=>{stored=structuredClone(rows)},load:async()=>structuredClone(stored),
  inspect:async()=>({spec:initial,writable:true}),validateRequest:async r=>r,
  execute:async(_binding,_r,args)=>{calls++;return client.query(args)},
  apply:async()=>{}
 })
 const binding=await engine.bind({...recipe,sessionId:session,workspaceId:session,nodeId:panel.canvasNodeId},initial)
 expect(binding.nextRun).toBe(day(0))
 await engine.load()
 now=day(0,9,43)
 await engine.tick()
 expect(calls).toBe(0)
 engine.setVisible(session,true)
 now+=6000
 await engine.tick()
 await expect.poll(()=>engine.list()[0].nextRun,{timeout:25000}).toBe(day(1))
 expect(calls).toBe(1)
 expect(engine.list()[0].status).not.toBe('error')
 now=day(0,12)
 expect((await engine.refresh(binding.id)).nextRun).toBe(day(1))
 const disabled=await engine.configure(binding.id,{intervalMinutes:0,enabled:false})
 expect(disabled.nextRun).toBeNull()
 const resumed=await engine.configure(binding.id,{intervalMinutes:1440,enabled:true})
 expect(resumed.nextRun).toBe(day(1))
 const store=createComponentDataStatusStore()
 store.publish(session,[resumed])
 expect(componentDataStatusView(store.read(session,binding.nodeId)).detail).toContain('08:00')
 const [clock]=store.snapshotSession(session).rows
 expect(clock.dailyCheck).toEqual(dailyCheck)
 expect(clock).not.toHaveProperty('mapping')
 expect(clock).not.toHaveProperty('requests')
 const {mapping,requests,...summary}=resumed
 const wire={...summary,...componentCheckSchedule({mapping})}
 store.publish(session,[wire])
 expect(componentDataStatusView(store.read(session,binding.nodeId)).title).toContain('每天 08:00 · 本机时间')
 const feedback=english=>workbenchProgressState([{id:session,count:1}],{nodes:[{planId:session,id:binding.nodeId,status:'completed'}]},english,store.snapshotSession(session)).refreshDetail
 expect(feedback(false)).toContain('每天 08:00 本机时间')
 expect(feedback(true)).toContain('daily 08:00 local time')
 // Closing overnight and opening before today's check must not advance
 // the provider window, or trigger a second request a few minutes later.
 engine.setVisible(session,false)
 now=day(2,7,30)
 await engine.load()
 engine.setVisible(session,true)
 now+=6000
 const before=calls
 await engine.tick()
 await expect.poll(()=>engine.list()[0].nextRun).toBe(day(2))
 expect(calls).toBe(before)
},60000)

const captured=process.env.EWORK_VERIFY_JOURNAL_CLOCK
it.runIf(captured)('offers a single time-aware live reader only after an exact online journal match',()=>{
 const file=key=>JSON.parse(readFileSync(join(captured,key+'.json'),'utf8'))
 const {request,sequence}=file('observed'),{schemas}=file('initial')
 const lookup=sequence.find(e=>e.name==='public_data_query'&&e.arguments.operation==='query'&&e.result?.sourceId==='crossref')
 expect(lookup?.result.records).toHaveLength(10)
 expect(journalDiscoveryContext({},schemas,request)).toBeDefined()
 const observed=[{tool:lookup.name,args:lookup.arguments,response:lookup.result}]
 const reads=[{type:'tool/call',data:lookup}]
 const plan=continuePublicBindings(request,reads,observed)
 expect(plan.views.map(v=>v.id)).toEqual(['journal-latest'])
 expect(plan.suggestion.handoff).toContain('08:00（本机时间）')
 expect(verifiedBindingChoice(request,reads,plan.views,plan.suggestion)).toBe(true)
 for(const text of [request.replace('PLOS ONE','PLOS Genetics'),request+'另做共同署名关系图。',request.replace('文章名','文章名包含医学'),request+'再单独加一张表。']){
  const offer=continuePublicBindings(text,reads,observed)
  expect(verifiedBindingChoice(text,reads,offer?.views,offer?.suggestion),text).toBe(false)
 }
})
