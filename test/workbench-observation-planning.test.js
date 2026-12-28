import {readFileSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {it,expect} from 'vitest'
import {planningBindings,bindingPlanningContext,initialObservationContext} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {measurementProjection} from '../packages/dsh-research-task-runtime/workbench-measurements.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {readTemplateModel} from '../packages/dsh-research-task-runtime/component-template-registry.js'

// Read complete local runs including their requested topic, original public
// query arguments and resulting data. No example numbers or replacement API.
it.runIf(process.env.EWORK_VERIFY_OBSERVATION_PLANS)('offers one short creation schema only for covered live observation needs',()=>{
 const [tools,...runs]=JSON.parse(process.env.EWORK_VERIFY_OBSERVATION_PLANS).map(file=>JSON.parse(readFileSync(file,'utf8')))
 const {schemas}=tools
 const create='research_workbench_create',catalog='research_workbench_source_catalog'
 const get=(raw,allowed=schemas)=>initialObservationContext({},allowed,raw,planningBindings(raw).views)
 const types=[]
 for(const {prompt,plan,cards} of runs){
  const {views,note}=planningBindings(prompt)
  const [view]=views
  const source=plan.input.panels[0].publicData
  types.push(source.profile)
  expect(view.publicData).toEqual(source)
  const actual=readTemplateModel(cards[0].output)
  expect(actual.data.rows.length).toBeGreaterThan(1)
  expect(panelComposition(view,prompt)).toEqual(actual.reading)
  const small=get(prompt)
  expect(small.tools.map(t=>t.name)).toEqual([create,catalog])
  expect(small.tools[0].parameters.properties.panels.items.properties.binding.enum).toEqual([source.profile])
  expect(JSON.stringify(small).length).toBeLessThan(JSON.stringify(bindingPlanningContext({},schemas,views,note)).length/2)
  for(const missing of [catalog,create])expect(get(prompt,schemas.filter(t=>t.name!==missing))).toBeUndefined()
  const extra=source.profile==='met-hourly'?['还要风向','按月统计','标识具体路线']:['看上周的提交次数','标出最新正式发布版本','比较贡献者数量']
  for(const clause of [...extra,'另外做个统计摘要','分成两个组件','生成网页','邮件通知','保留我的自定义样式','先查数据，确认后创建']){
   expect(get(prompt+'。'+clause),clause).toBeUndefined()
  }
 }
 expect(new Set(types)).toEqual(new Set(['met-hourly','github-repositories']))
})

// Use the saved request, exact public source responses and tool schemas
// together. A metadata comparison must not become a claim about licensing
// rights, commit history or current maintainership.
it.runIf(process.env.EWORK_VERIFY_REPO_SOURCE_RECEIPT)('keeps project details and push order on the same refreshable source',()=>{
 const {events,schemas,request:q}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_REPO_SOURCE_RECEIPT,'utf8'))
 const {views}=planningBindings(q)
 const [view]=views
 const select=text=>initialObservationContext({},schemas,text,planningBindings(text).views)
 expect(views).toHaveLength(1)
 const source=view.publicData
 expect(source.profile).toBe('github-repositories')
 expect(source.intervalMinutes).toBe(1440)
 expect(select(q).tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 expect(panelComposition(view,q).rows).toEqual(['age','rank: name bar value context | inspect'])
 const messageId=events.find(e=>e.type==='user/message').data.id
 const receipts=captureWorkbenchObservedSources({session:{events},messageId,schemas}).filter(r=>r.args.source==='github-repo')
 const replies=source.requests.map(r=>receipts.find(x=>x.args.parameters_json===r.parameters_json)?.response)
 expect(replies).toHaveLength(4)
 expect(replies.every(r=>r?.records?.length===1)).toBe(true)
 const {data}=measurementProjection({...view,title:'项目维护线索'},source,replies)
 expect(data.rows.map(row=>row.slice(0,8))).toEqual(replies.map(({records:[r]})=>[
  r.name,r.stars,r.forks,r.pushedAt.replace('T',' '),r.license,r.language,r.openIssues,r.description
 ]))
 const refresh=text=>planningBindings(text).views[0].publicData.intervalMinutes
 for(const clause of ['手动刷新。','只需快照。','不要更新。'])expect(refresh(q+clause),clause).toBe(0)
 expect(refresh(q.replace('后续我还会经常打开看。',''))).toBe(0)
 expect(refresh(q+'不要给我静态快照。')).toBe(1440)
 for(const clause of ['还要比较各个许可证能否商用。','请给我最近十次提交。','按提交人列出改动。','也要说明许可证限制。'])
  expect(select(q+clause),clause).toBeUndefined()
})

const liveMaps=process.env.EWORK_VERIFY_USGS_BRIEFS
it.runIf(liveMaps)('retains one global event feed and its exact depth filter for both native map requests',async()=>{
 const {expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
 const [a,b,receipt,rejected,bank]=JSON.parse(liveMaps).map(p=>JSON.parse(readFileSync(p,'utf8')))
 expect(a.request.replace('一张','一个')).toEqual(b.request)
 expect(receipt.prompt).toEqual(a.request)
 expect(rejected.panels).toHaveLength(2)
 const {data,results,plan}=receipt
 expect(plan.dataMode).not.toEqual('simulated')
 expect(results).toHaveLength(1)
 const [{args,data:feed}]=results
 expect(args.source).toEqual('usgs-earthquakes')
 expect(JSON.parse(args.parameters_json)).toEqual({minMagnitude:5,limit:50})
 expect(feed.records.length).toBeGreaterThan(0)
 expect(data.rows.map(r=>[r[6],r[1],r[2],r[7]])).toEqual(feed.records.map(r=>[r.id,r.magnitude,r.depth,r.time]))
 for(const {request,schemas}of [a,b]){
  const {views}=planningBindings(request)
  const compact=initialObservationContext({},schemas,request,views)
  expect(compact.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
  const example=JSON.parse(compact.system.split('\n').find(line=>line.startsWith('{"title"')))
  for(const input of [example,rejected]){
   const expanded=validateWorkbench(expandWorkbenchBindings({...input,requestId:plan.requestId,originalRequest:request},request,[]))
   expect(expanded.panels).toHaveLength(1)
   const [map]=expanded.panels
   expect(map.publicData).toEqual(plan.panels[0].publicData)
   expect(panelComposition(map,request)).toMatchObject({rows:['map'],depthCeiling:70,depthExclusive:true})
  }
 }
 expect(()=>expandWorkbenchBindings(rejected,bank.request,[])).toThrow()
})

const eventHandoffs=process.env.EWORK_VERIFY_MAP_HANDOFFS
it.runIf(eventHandoffs)('preserves real count floors without treating a rolling event limit as required output',async()=>{
 const {workbenchQuantityDeclarations:quantities,workbenchScopeDeficits:deficits}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
 for(const path of JSON.parse(eventHandoffs)){
  const tasks=JSON.parse(readFileSync(path,'utf8'))
  const task=tasks.find(t=>t.recoveryMode==='incomplete-scope')
  expect(task.unmetRequirements[0]).toContain('需要 50条记录，目前仅有 1 项')
  const {workbenchRequest,sourceRequirement:prompt}=task.hostContext
  const {originalRequest}=workbenchRequest
  const artifact=JSON.parse(task.finalOutput)
  const panel={title:artifact.title,prompt,artifact,type:artifact.type}
  expect(quantities(originalRequest)).toEqual([])
  expect(deficits({...workbenchRequest,panels:[panel]})).toEqual([])
  const feed=tasks.find(t=>t.publicData?.profile==='usgs-earthquakes')
  expect(JSON.parse(feed.publicData.requests[0].parameters_json).limit).toBe(50)
  const {data}=readTemplateModel(JSON.parse(feed.finalOutput))
  expect(data.rows.length).toBeGreaterThan(0)
  expect(data.rows.length).toBeLessThan(50)
 }
})
// Quantity parsing only. No component or source data is generated here.
it('does not discard a separate minimum when the same brief caps recent events',async()=>{
 const {workbenchQuantityDeclarations:q}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
 expect(q('最近 50 条')).toMatchObject([{expected:50}])
 expect(q('只保留最近 50 条记录，另列出至少 3 条公告')).toMatchObject([{expected:3,entity:'公告'}])
 expect(q('地震数据仅留最新五十条，最近必须保留至少五十条。')).toMatchObject([{expected:50}])
 expect(q('保留不少于50条记录')).toMatchObject([{expected:50}])
 const retained=new Set()
 q('地震监测，只留最近 50 条。',{retained})
 expect(q('地震地图（最近 50 条）',{inherited:retained})).toEqual([])
 expect(q('新闻（最近 50 条）',{inherited:retained})).toMatchObject([{expected:50}])
 expect(q('地震（最近 20 条）',{inherited:retained})).toMatchObject([{expected:20}])
 expect(q('地震，最新 50 条新闻。',{inherited:retained})).toMatchObject([{expected:50}])
})

// The saved hosted run generated a snapshot summary next to a polling table.
// Both the hourly values and the qualifying span must follow one binding.
const pairedLive=process.env.EWORK_VERIFY_LIVE_RAIN
it.runIf(pairedLive)('keeps colloquial dual-city rainfall thresholds on a single rolling view',()=>{
 const {request:q,sequence}=JSON.parse(readFileSync(pairedLive,'utf8'))
 const {schemas}=JSON.parse(readFileSync(join(dirname(pairedLive),'initial.json'),'utf8'))
 expect(sequence.filter(c=>c.name==='public_data_query'&&c.arguments.operation==='query'&&!c.error)).toHaveLength(2)
 const proposal=text=>initialObservationContext({},schemas,text,planningBindings(text).views)
 for(const [raw,op] of [[q,'lt'],[q.replace('低于','不超过'),'lte']]){
  const {views}=planningBindings(raw)
  expect(views).toHaveLength(1)
  const [v]=views
  expect(v.publicData).toMatchObject({profile:'met-hourly',hourlyFields:['precipitation_1h'],locations:['上海','杭州'],timeZone:'Asia/Shanghai',intervalMinutes:60})
  expect(v.publicData.requests.map(r=>JSON.parse(r.parameters_json).limit)).toEqual([24,24])
  const {rows,rules}=panelComposition(v,raw)
  expect(rows).toEqual(['where'])
  expect(rules.join).toBe('all')
  expect(rules.rows).toEqual(v.publicData.locations.map(city=>({a:['下一小时降水量','mm',city],op,b:1})))
  expect(proposal(raw)?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 }
 for(const unsupported of [q.replace('降水都','降水概率都'),q.replace('毫米','%'),q.replace('上海和杭州','上海、苏州和杭州'),q.replace('上海和杭州','上海机场和杭州'),q.replace('每小时降水','过去三小时降水'),q+'仅限工作日。']){
  expect(proposal(unsupported)).toBeUndefined()
 }
})

// Public city names can have different clocks. Only put them on a
// common timeline here when the request specifies that clock explicitly.
const publicRain=process.env.EWORK_VERIFY_PUBLIC_RAIN
it.runIf(publicRain)('binds two named forecast points abroad on the requested Beijing timeline',()=>{
 const {request:q,sequence}=JSON.parse(readFileSync(publicRain,'utf8'))
 const {schemas}=JSON.parse(readFileSync(join(dirname(publicRain),'initial.json'),'utf8'))
 const source=sequence.filter(c=>c.name==='public_data_query'&&c.arguments?.source==='met-weather'&&!c.error)
 expect(source.length).toBeGreaterThanOrEqual(2)
 expect(source.slice(0,2).every(s=>s.result?.records?.length>=24)).toBe(true)
 const proposal=raw=>initialObservationContext({},schemas,raw,planningBindings(raw).views)
 const {views}=planningBindings(q)
 expect(views).toHaveLength(1)
 const [v]=views
 expect(v.publicData).toMatchObject({profile:'met-hourly',timeZone:'Asia/Shanghai',hourlyFields:['precipitation_1h'],locations:['新加坡','吉隆坡'],intervalMinutes:60})
 expect(v.publicData.requests.map(q=>JSON.parse(q.parameters_json))).toEqual([
  {lat:1.295,lon:103.8539,limit:24},{lat:3.1398,lon:101.6887,limit:24}
 ])
 const {rules}=panelComposition(v,q)
 expect(rules.join).toBe('all')
 expect(rules.rows).toEqual(v.publicData.locations.map(city=>({a:['下一小时降水量','mm',city],op:'lt',b:1})))
 expect(proposal(q)?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 for(const text of [q.replace('北京时间','当地时间'),q.replace('北京时间','各自的时间'),
  q.replace('新加坡','新加坡机场'),q+'不要用北京时间。',q+'也列出当地时刻。',q+'只算白天。',q+'顺便显示时差。']){
  expect(proposal(text),text).toBeUndefined()
 }
})

// Replay only signed client tasks and actual adapter outcomes, including
// GitHub's own 404. A missing address must never acquire a substitute row.
const githubReceipts=process.env.EWORK_VERIFY_REPO_MISSING
const githubPlans=process.env.EWORK_VERIFY_REPO_PLANS
it.runIf(githubReceipts&&githubPlans)('names a missing public repository and refreshes only the verified remainder',async()=>{
 const {preparePublicDataPanel}=await import('../packages/dsh-research-task-runtime/workbench-public-data.js')
 const {measurementRows}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
 const read=file=>JSON.parse(readFileSync(file,'utf8'))
 const [failed,corrected]=JSON.parse(githubPlans).map(file=>read(file)[0])
 const saved=read(githubReceipts)
 const missing=saved.filter(r=>r.status==='rejected')
 expect(missing).toHaveLength(1)
 expect(missing[0].reason.code).toBe('SOURCE_UNAVAILABLE')
 const absent=JSON.parse(missing[0].request.parameters_json).repo
 const receipt=args=>{
  const r=saved.find(r=>r.request.parameters_json===args.parameters_json)
  expect(r?.request).toEqual(args)
  return r
 }
 const replay={query:async args=>{
  const r=receipt(args)
  if(r.status==='rejected')throw r.reason
  return r.value
 }}
 const result=await preparePublicDataPanel(failed,replay)
 expect(result.partial).toContain(absent)
 expect(result.data.note).toContain(absent)
 expect(result.data.exploration.coverage.summary).toContain('2/3')
 expect(result.data.exploration.coverage.detail).toContain(absent)
 expect(result.data.rows).toHaveLength(2)
 expect(result.recipe.intervalMinutes).toBe(1440)
 expect(result.recipe.requests).toHaveLength(2)
 const next=Object.fromEntries(result.recipe.requests.map(({key,args})=>[key,receipt(args).value]))
 expect(measurementRows(result.recipe.mapping,next)).toEqual(result.data)
 expect(result.data.rows.map(r=>r[0])).toEqual(Object.values(next).map(v=>v.records[0].name))
 const all=await preparePublicDataPanel(corrected,replay)
 expect(all.partial).toBeUndefined()
 expect(all.data.rows).toHaveLength(3)
 expect(all.recipe.requests).toHaveLength(3)
 expect(all.data.note).not.toContain(absent)
 const only=failed.publicData.requests.filter(r=>r.parameters_json===missing[0].request.parameters_json)
 await expect(preparePublicDataPanel({...failed,publicData:{...failed.publicData,requests:only}},replay)).rejects.toThrow(absent)
})
