import { expect, it } from 'vitest'
import { normalizeBoundSourceHints, initialReferenceContext, bindingPlanningContext, checkProjectComparison, priceComparison, planningBindings, expandWorkbenchBindings, workbenchBindings } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { conditionIntent } from '../packages/dsh-research-task-runtime/workbench-condition-intent.js'
import { cleanRules } from '../packages/dsh-research-task-runtime/condition-data.js'
import { namedEconomies } from '../packages/dsh-research-task-runtime/workbench-economies.js'
import { registerWorkbench } from '../packages/dsh-research-task-runtime/workbench.js'
import { PUBLIC_DATA_PROFILES } from '../packages/dsh-research-task-runtime/workbench-data-profiles.js'
import { validatePublicDataPanel } from '../packages/dsh-research-task-runtime/workbench-public-data.js'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { cleanComposition, panelComposition } from '../packages/dsh-research-task-runtime/workbench-composition.js'
import { incomeWindow } from '../packages/dsh-research-task-runtime/workbench-income.js'
import { validateWorkbench, workbenchScopeDeficits } from '../packages/dsh-research-task-runtime/workbench-plan.js'

it('keeps authored reading order through binding expansion and panel recovery',()=>{
 const originalRequest='用世界银行做中国、美国、日本 2016–2024 年实际 GDP 增速、差距和原始数据表的工作台'
 const args={title:'跨国增速研究',originalRequest,requestId:'compare-world-annual',panels:[
  {binding:'world-bank-trend',type:'chart',title:'增速比较',compose:['pair','rank: spark value']},
  {binding:'world-bank-gap',type:'chart',title:'差距变化',compose:['shift|gap','heat']},
  {binding:'world-bank-table',type:'table',title:'原始年度明细',compose:['focus','turn']}
 ]}
 const panels=validateWorkbench(expandWorkbenchBindings(args,originalRequest)).panels
 expect(panels[0].compose).toEqual(['pair','rank: name spark value'])
 expect(panels[1].compose).toEqual(['shift | gap','heat'])
 expect(panelComposition({...panels[0]},originalRequest,panels)).toEqual({rows:panels[0].compose,first:'composed'})
 expect(panelComposition({...panels[2]},originalRequest,panels)?.first).toBe('original')
 expect(panelComposition({...panels[0]},'请用折线图',panels)?.first).toBe('original')
 expect(panelComposition({...panels[0]},'我想看三条轨迹和差距',panels)?.first).toBe('original')
 expect(panelComposition({...panels[1]},'我想看三条轨迹和差距',panels)?.first).toBe('composed')
 expect(panelComposition({...panels[0],compose:['focus']},'一张图里看哪年换位，还要自己切换参照',panels)?.rows).toEqual(['pair'])
 const panel={...panels[0],compose:['trace','focus | turn']}
 for(const note of ['并排显示','上下两行','同屏展示','不要切换视图','不要分开看']){
  expect(panelComposition(panel,'三条轨迹与各国高点'+note),note).toMatchObject({rows:panel.compose,together:true,first:'composed'})
 }
 for(const note of ['不要并排','不用同屏，切换看','三条轨迹和高低点','不要切换参照','同一年里比较，不想上下排列']){
  expect(panelComposition(panel,note)?.together,note).toBeUndefined()
 }
})

it('registers the full board schema with the installed tool compiler before a session can start',async()=>{
 const tools=new Map()
 const release=await registerWorkbench({
  tools:{register(tool){tools.set(tool.name,tool);return ()=>tools.delete(tool.name)}},
  webServer:{register:()=>()=>{}}
 },{},{filePath:join(tmpdir(),'workbench-register-'+randomUUID()+'.json')})
 try{
  const params=tools.get('research_workbench_create').parameters.properties.panels.items.properties
  expect(params.compose.items.type).toBe('string')
  expect(params.publicData.properties.amounts.items.properties.amount.type).toBe('integer')
  const supported=new Set(Object.values(PUBLIC_DATA_PROFILES).flatMap(profile=>profile.sources))
  const {source}=params.publicData.properties.requests.items.properties
  expect(new Set(source.enum)).toEqual(supported)
  expect(source.enum).toHaveLength(supported.size)
  const variants=['metrics','table','candlestick']
  expect(params.variant.enum).toEqual(variants)
  const offered=bindingPlanningContext({},[tools.get('research_workbench_create')],[])
  expect(offered.tools[0].parameters.properties.panels.items.properties.variant).toBeUndefined()
  expect(params.variant.enum).toEqual(variants)
  const focus=planningBindings('用 GitHub 跟踪 ggml-org/whisper.cpp 和 openai/whisper 的 Forks 除以 Stars。每天更新。')
  const draft=bindingPlanningContext({},[tools.get('research_workbench_create')],focus.views,focus.note)
  const shape=draft.tools[0].parameters.properties.panels.items.properties
  expect(Object.keys(shape).slice(0,3)).toEqual(['binding','type','title'])
  expect(shape.binding.enum).toEqual(['github-repositories'])
  expect(shape.binding.description).toContain('互斥')
  expect(draft.system).toContain('不要同时传 content')
  expect(draft.system).not.toContain('content:{title,body}')
  for(const key of ['content','view','layout','compose','publicData'])expect(shape[key]).toBeDefined()
  expect(params.binding.enum).toBeUndefined()
  expect(params.variant.enum).toEqual(variants)
  expect(cleanComposition([' '.repeat(98)+'focus'])).toBeUndefined()
 }finally{await release()}
})

it('distinguishes a ratio within each repository from a share of the group or a project identifier',()=>{
 const base='用 GitHub 做个工作台，跟踪 ggml-org/whisper.cpp、k2-fsa/sherpa-onnx 和 FunAudioLLM/SenseVoice。'
 for(const [phrase,recipe] of [
  ['按 Forks/Stars 的比例排序并看详情','ratio: 2/1 %'],
  ['每个项目的 Forks / Stars 之比','ratio: 2/1 1'],
  ['分别看每个项目的 Stars/Forks 是多少倍','ratio: 1/2 1'],
  ['每百个 Star 对应多少个 Fork，哪个项目最多？','ratio: 2/1 100'],
  ['按每 1000 Stars 有几个 Forks 比较','ratio: 2/1 1000'],
  ['Stars 除以 Forks 的倍数','ratio: 1/2 1'],
  ['先看 Stars 和 Forks，再算 Forks / Stars 并按比值排序。','ratio: 2/1 1'],
  ['开放项和星标的比值','ratio: 6/1 1'],
  ['未关闭事项与 Forks 的比例，保留仓库链接','ratio: 6/2 %'],
  ['每百个 Star 对应多少未关闭的事项','ratio: 6/1 100'],
  ['Forks/开放事项 的比值','ratio: 2/6 1'],
  ['比较 Fork 数占 Star 数的百分比','ratio: 2/1 %'],
  ['按 Stars 的累计占比达到 80% 要几个。不要算 Forks/Stars。','share: 80%'],
  ['先看 Stars 和 Forks 各自占比，关注累计贡献。','share'],
 ]){
  const text=base+phrase
  const [panel]=planningBindings(text).views
  expect(panel?.publicData?.requests.map(r=>JSON.parse(r.parameters_json).repo),phrase).toEqual(
    ['ggml-org/whisper.cpp','k2-fsa/sherpa-onnx','FunAudioLLM/SenseVoice'])
  const reading=panelComposition(panel,text)
  expect(reading.rows[0].split(' | ')[0],phrase).toBe(recipe)
  expect(planningBindings(text).note).toContain('已支持 '+recipe)
  expect(cleanComposition(reading.rows)).toEqual(reading.rows)
 }
 for(const phrase of ['Stars 和 Forks 排名相同吗','看 Stars 与 Forks 的名次差','分别看项目，别算 Stars/Forks 是几倍','不用算 Forks/Stars 的比值，只看排名','不要算未关闭事项和 Forks 的比例']){
  const text=base+phrase
  const [panel]=planningBindings(text).views
  expect(panel.publicData.requests).toHaveLength(3)
  expect(panelComposition(panel,text).rows.join(' ')).not.toContain('ratio')
 }
 for(const phrase of ['未关闭事项与 Forks 的比例，不包含 PR','开放项与 Forks 的比例，PR 除外']){
  expect(planningBindings(base+phrase).views.some(v=>v.id==='github-repositories')).toBe(false)
 }
 for(const invalid of ['ratio: 1/1','ratio: 0/1','ratio: 4/6 200','ratio: 6/2 100 %','ratio: 2/1*100','ratio: 2/1 | ratio: 1/2'])
  expect(cleanComposition([invalid])).toBeUndefined()
})

it('contracts the full list of bound identifiers but never shortens a subset or loses the full title',()=>{
 const ids=['ggml-org/whisper.cpp','k2-fsa/sherpa-onnx','modelscope/FunASR','openai/whisper']
 const request='每天用 GitHub 跟踪 '+ids.join('、')+' 的推送时间、Stars 和 Forks。'
 const suffix=' · 上次推送时间、Stars 与 Forks 的相对位置'
 const label=ids.toReversed().join('、')+suffix
 const attempt=title=>expandWorkbenchBindings({title:'语音项目',panels:[{binding:'github-repositories',title}]},request).panels[0]
 expect(label.length).toBeGreaterThan(80)
 const card=attempt(label)
 expect(card.title).toBe('GitHub 4 个仓库'+suffix)
 expect(card.prompt).toContain(label)
 expect(card.publicData.requests.map(q=>JSON.parse(q.parameters_json).repo)).toEqual(ids)
 for(const preserve of ['推送与关注度',label.replace('openai/whisper','openai/whisper.other'),
  label.replace('openai/whisper','modelscope/FunASR'),label.replace('、',' vs ')]){
   expect(attempt(preserve).title).toBe(preserve)
 }
})

it('reads the target and the denominator from the request when a generated heading repeats or changes them',()=>{
 const ask='我想看前端可视化生态，做个工作台盯 npm 里 echarts、d3、chart.js、vega、vega-lite 最近7天的下载量。这五个里按下载量排，凑到总量的 75% 至少要几个？让这个比例能调，能看到累计到哪一个包才够。每天刷新。'
 const [panel]=planningBindings(ask).views
 for(const title of ['前端可视化库近7日下载量与75%集中度','关注度 90%','前2项的累计占比']){
  expect(panelComposition({...panel,title},ask)?.rows).toEqual(['share: 75%'])
 }
 const text='用 GitHub 看 ggml-org/whisper.cpp 和 k2-fsa/sherpa-onnx，每百个 Stars 对应多少个 Forks，按比值排。'
 const [source]=planningBindings(text).views
 expect(panelComposition({...source,title:'每千个 Forks 对应的 Stars'},text)?.rows[0]).toBe('ratio: 2/1 100')
 const split=ask.replace('总量的 75%','总量的 70% 和 90%')
 expect(panelComposition({...panel,title:'下载量集中度 75%'},split)?.rows[0]).not.toMatch(/^share:/)
})

it('separates cumulative goals from package identifiers, absolute filters and comparisons',()=>{
 const intro='用 npm 看 d3、@observablehq/plot、plotly.js 和 vega-lite 最近一周下载量，每天更新。'
 for(const [phrase,view] of [
   ['按下载量降序累加，前几项达到八成？','share: 80%'],
   ['累计占比至少 85% 需要几个包？','share: 85%'],
   ['为凑到总量的 75%，最少要几个包？','share: 75%'],
   ['这些里哪几个加起来够九成？','share: 90%'],
   ['合计要占到这组的八成，选前几个？','share: 80%'],
   ['占到总体的 70% 需要哪几个？','share: 70%'],
   ['哪几个包的下载量合计超过 90%？','share: >90%'],
   ['这组数据里前2个包占比多少？','share: 2'],
   ['看下载量集中度和累计占比','share'],
   ['不要累计占比，我想点选参照看差距','offset'],
 ]){
  const text=intro+phrase
  const [panel]=planningBindings(text).views
  expect(panel?.publicData?.profile,phrase).toBe('npm-downloads')
  expect(panel.publicData.requests.map(r=>JSON.parse(r.parameters_json).package)).toEqual(['d3','@observablehq/plot','plotly.js','vega-lite'])
  expect(panelComposition(panel,text)?.rows[0]).toBe(view)
  if(view.startsWith('share'))expect(planningBindings(text).note).toContain('已支持 '+view)
 }
 for(const excluded of ['每个包占到总量的 20% 就标红','不要按累计贡献，只看单项超过 25%','至少达到全站的 10% 吗？','占到市场份额的 20%','单个包下载量达到 25% 就够了']){
  const text=intro+excluded
  const [panel]=planningBindings(text).views
  if(panel)expect(panelComposition(panel,text)?.rows.join(' ')??'',excluded).not.toContain('share')
 }
 expect(cleanComposition(['share: >85% | inspect'])).toEqual(['share: >85% | inspect'])
 for(const goal of ['-1','0%','>100%','101%','33','1e3','0','5 5','*','12% script']){
   expect(cleanComposition(['share: '+goal])).toBeUndefined()
 }
})

it('never accepts arbitrary content, duplicate atoms or expressions as a composition',()=>{
 for(const program of [[],['unknown'],['heat|low|high'],['lead | low','lead'],['focus: title'],['series: name bar bar'],
     ['rank: value href'],['turn','gap','lead','low','heat'],['<div>'],['shift | 3'],['pair','series: name fetch(...)']]){
  expect(cleanComposition(program)).toBeUndefined()
 }
 expect(cleanComposition(['low|gap','rank: bar change'])).toEqual(['low | gap','rank: name bar change value'])
 expect(cleanComposition(['matrix: 3=dot 2=bar 6=value 7=tint | inspect'])).toEqual(['matrix: 3=dot 2=bar 6=value 7=tint | inspect'])
 for(const mapping of ['matrix: 1=bar','matrix: 1=bar 1=value','matrix: 0=dot 3=bar','matrix: 1=tint 32=bar',
   'matrix: 1=code 2=value','matrix: 1=value 2=url()','matrix: 1=bar 2=tint 3=bar 4=bar 5=bar 6=bar']){
  expect(cleanComposition([mapping]),mapping).toBeUndefined()
 }
})

// Only language, symbol IDs and request configuration here. The public
// projections have separate opt-in live checks. No observation fixtures.
const ids=text=>workbenchBindings(text).map(m=>m.id)

it('distinguishes push recency from total popularity and checks the ordering of two metrics on the same observations',()=>{
 const setup='在 GitHub 跟踪 huggingface/transformers、vllm-project/vllm、sgl-project/sglang、ollama/ollama，每天更新。'
 const start=setup+'看最近一次 push 离现在最久的项目，Star 多的是不是 Fork 也多。'
 const panel=planningBindings(start).views[0]
 const stack=['rank: name bar value context | inspect','scatter','matrix: 1=bar 2=dot 6=value']
 const recipe=(text,compose)=>panelComposition({...panel,compose},text,[panel]).rows
 expect(recipe(start,stack)).toEqual(['age','order','scatter','matrix: 1=bar 2=dot 6=value'])
 expect(recipe(setup+'哪家最久没有推送了？')[0]).toBe('age')
 expect(recipe(setup+'按最后推送时间从新到旧排列。')[0]).toBe('age: recent')
 const names='做个 GitHub 看板，对比 starixs/StarDive 和 saadkamal/opensky，按最后推送时间从新到旧排列。'
 const viewForNames=planningBindings(names).views[0]
 expect(panelComposition(viewForNames,names).rows).toEqual(['age: recent'])
 expect(panelComposition(viewForNames,names+'同时显示 Forks 与开放项。').rows).toEqual(['age: recent','matrix: 2=dot 6=value | inspect'])
 for(const query of ['按最近推送先后看','谁最近 push 了？','最新推送排前面','按上次 push 倒序'])
  expect(recipe(setup+query)[0],query).toBe('age: recent')
 for(const query of ['最近一次推送距今最久的','按最近一次推送从旧到新排序','推送时间升序'])
  expect(recipe(setup+query)[0],query).toBe('age')
 const view=setup+'按最近推送先后看，横向比较 Stars、Forks、开放项，能查看原仓库'
 expect(recipe(view)).toEqual(['age: recent','matrix: 1=bar 2=dot 6=value | inspect'])
 expect(recipe(setup+'按最后推送时间从新到旧排，同时展示 Stars、Forks、未关闭事项和仓库链接。')).toEqual(recipe(view))
 expect(recipe(setup+'按上次推送倒序，同一行列出 Forks 与开放事项。')).toEqual(['age: recent','matrix: 2=dot 6=value | inspect'])
 expect(recipe(setup+'按最近推送先后看，不需要同时展示 Stars 和 Forks。').join(' ')).not.toContain('matrix')
 expect(recipe(view,['matrix: 6=tint 1=bar 2=value'])).toEqual(['age: recent','matrix: 6=tint 1=bar 2=value | inspect'])
 expect(recipe(setup+'看哪家最久没推送，并排看 Forks 和开放项')).toEqual(['age','matrix: 2=dot 6=value | inspect'])
 expect(recipe(setup+'按最近推送先后看，不用横向比较 Stars 和 Forks。').join(' ')).not.toContain('matrix')
 expect(recipe(setup+'Stars 和 Forks 的排名一致吗？')[0]).toBe('order')
 for(const plain of ['最后更新距离现在最久','Star 最多的推送时间','不要比较最近推送时间，给个 Star 排名。','想看 Stars 和 Forks 散点图，附上最后推送时间。'])
  expect(recipe(setup+plain),plain).not.toContain('age')
 expect(recipe(setup+'先看推送时间，请用原表。',['matrix | inspect'])).toEqual(['matrix | inspect'])
 expect(cleanComposition(['age: recent','order'])).toEqual(['age: recent','order'])
 for(const bad of [['age: 3'],['age: recent','age'],['age | order: 2'],['age: asc;alert()']])expect(cleanComposition(bad)).toBeUndefined()
})

it('does not drop a short GitHub project introduced by a repeated provider',()=>{
 const parts=['k2-fsa/sherpa-onnx','ggerganov/whisper.cpp','FunAudioLLM/SenseVoice']
 for(const join of [' 和 GitHub 上的 ','，还有 GitHub 的 ','、GitHub 上 ',' 以及 ']){
  const text='跟踪 GitHub 上 '+parts.join('、')+join+'X-ASR。比较 Stars 和上次推送距今天几天。'
  const plan=planningBindings(text)
  expect(plan.views,join).toEqual([])
  expect(plan.note,join).toContain('X-ASR')
  expect(plan.note,join).toContain('owner/repo')
 }
 const base='比较 GitHub 上 '+parts.join('、')+' 最近一次 push 是什么时候，点开回原仓库。'
 expect(planningBindings(base).views[0].publicData.intervalMinutes).toBe(0)
 expect(planningBindings(base+'最近几天我回头还会看。').views[0].publicData.intervalMinutes).toBe(1440)
 for(const end of ['仅手动刷新','只留一份','不要刷新','这次结果留档'])expect(
  planningBindings(base+'最近几天我回头还会看。'+end).views[0].publicData.intervalMinutes).toBe(0)
})

it('binds explicit city forecasts to an exact point, ordered thresholds, and the actual revisit policy',()=>{
 const plan=s=>planningBindings(s).views[0]?.publicData
 const trip='做一个会更新的工作台。用 MET Norway 看巴黎市区未来两天，每个小时降水量为零、气温在 5 到 15 摄氏度之间，哪几段连续符合？当地时间和北京时间放在一起，我要能调温度上下限。'
 const config=plan(trip)
 expect(planningBindings(trip).note).toContain('当地时间和北京时间')
 expect(config).toMatchObject({locations:['巴黎'],timeZone:'Asia/Shanghai',intervalMinutes:60,hourlyFields:['precipitation_1h','air_temperature']})
 expect(JSON.parse(config.requests[0].parameters_json)).toEqual({lat:48.8581,lon:2.353,limit:48})
 expect(conditionIntent(config,trip)).toEqual({join:'all',rows:[
  {a:['下一小时降水量','mm','巴黎'],op:'eq',b:0},
  {a:['气温','°C','巴黎'],op:'gte',b:5},
  {a:['气温','°C','巴黎'],op:'lte',b:15}
 ]})
 const once=trip.replace('会更新的','临时的').replace('巴黎市区','东京')
 expect(plan(once)).toMatchObject({locations:['东京'],intervalMinutes:0})
 expect(plan(once+'每两小时更新。').intervalMinutes).toBe(120)
 for(const bad of ['巴黎机场','巴黎或柏林','伦敦','巴黎和尼斯','巴黎市区另一处','巴黎近郊','巴黎及周边','大巴黎','巴黎圣母院','巴黎市区公园'])
  expect(plan(trip.replace('巴黎市区',bad)),bad).toBeUndefined()
 for(const s of ['只用其他来源看','不要用 MET Norway 看','用 MET Norway 及高德看','用 MET Norway 或 GitHub 看'])
  expect(plan(trip.replace('用 MET Norway 看',s)),s).toBeUndefined()
 for(const s of ['15 到 5 摄氏度之间','5 到 15 华氏度之间','5 到 15 摄氏度之间不含端点','5 到 15 摄氏度之间，不包含两端','5 至 15 度以外','5 到 15 度或 20 到 30 度'])
  expect(conditionIntent(config,trip.replace('5 到 15 摄氏度之间',s)),s).toBeUndefined()
})

it('resolves a named city only for an unambiguous rolling hourly forecast and respects scope',()=>{
 const task='给我一个出门前看的看板。我在杭州市区，未来一天，挑出无雨、风速还小于四点五米每秒的时段。'
 const plan=text=>planningBindings(text).views[0]?.publicData
 const sample=plan(task)
 expect(sample).toMatchObject({locations:['杭州'],timeZone:'Asia/Shanghai',intervalMinutes:60})
 expect(JSON.parse(sample.requests[0].parameters_json)).toEqual({lat:30.2519,lon:120.1681,limit:24})
 const terms={join:'all',rows:[
  {a:['下一小时降水量','mm','杭州'],op:'eq',b:0},{a:['风速','m/s','杭州'],op:'lt',b:4.5}
 ]}
 expect(conditionIntent(sample,task)).toEqual(terms)
 for(const stop of ['不要自动刷新','只看一次','仅手动刷新']){
  expect(plan(task+stop).intervalMinutes).toBe(0)
  expect(conditionIntent(sample,task+stop)).toEqual(terms)
 }
 expect(plan(task.replace('出门前看的','临时的')).intervalMinutes).toBe(0)
 for(const place of ['杭州市余杭区','杭州萧山机场','杭州和宁波','杭州、建德','杭州附近','杭州湾','我家','杭州东站','具体地址','杭州市区和西湖景区'])
  expect(plan(task.replace('杭州市区',place)),place).toBeUndefined()
 for(const item of ['未来三天','未来50小时','今天','未来两天每天的','过去24小时'])expect(plan(task.replace('未来一天',item)),item).toBeUndefined()
 for(const more of ['只用中国天气','要看阵风','还要降水概率','分钟级雷达','禁止联网','按路线查','另看东京机场','请改成深圳'])
  expect(plan(task+more),more).toBeUndefined()
 const local=task.replace('杭州市区','上海市中心').replace('四点五米每秒','5 m/s')
 expect(plan(local).locations).toEqual(['上海'])
 expect(conditionIntent(plan(local),local).rows.at(-1)).toEqual({a:['风速','m/s','上海'],op:'lt',b:5})
})

it('resolves named and shared hourly limits without confusing the forecast horizon with a sum',()=>{
 const base='用 MET Norway 比较广州(23.1291,113.2644)和深圳(22.5431,114.0579)未来12小时的逐小时气温、风速和降水量，北京时间，每小时更新。'
 const test=rule=>{
  const request=base+'选出'+rule+'的时段'
  const [v]=planningBindings(request).views
  return conditionIntent(v?.publicData,request)
 }
 const stored=planningBindings(base+'优先看雨量').views[0]
 expect(stored?.publicData.hourlyFields).toEqual(['air_temperature','wind_speed','precipitation_1h'])
 expect(panelComposition(stored,base+'优先看雨量',[stored]).metric).toBe(2)
 expect(panelComposition(stored,base+'优先看风速',[stored]).metric).toBe(1)
 expect(test('广州雨量为0且深圳气温不低于10°C')).toEqual({join:'all',rows:[
  {a:['下一小时降水量','mm','广州'],op:'eq',b:0},{a:['气温','°C','深圳'],op:'gte',b:10}
 ]})
 expect(test('深圳降雨量等于0.5毫米')).toEqual({join:'all',rows:[{a:['下一小时降水量','mm','深圳'],op:'eq',b:.5}]})
 for(const [term,metric,unit,op,b] of [
  ['两个城市的雨量均低于2mm','下一小时降水量','mm','lt',2],
  ['两地风速都不超过4米每秒','风速','m/s','lte',4],
  ['两边气温都高于8℃','气温','°C','gt',8]
 ]){
  expect(test(term),term).toEqual({join:'all',rows:['广州','深圳'].map(city=>({a:[metric,unit,city],op,b}))})
 }
 for(const s of ['雨量为0','两边降水量都为1','两边降水量都是0%','广州和深圳气温高于10度','两地雨量都低于2毫米或广州风速高于5米每秒','两边24小时雨量都为0','约等于0毫米'])
  expect(test(s),s).toBeUndefined()
 expect(planningBindings(base.replace('逐小时气温、风速和降水量','雨量，按小时查看')).views[0]?.publicData.hourlyFields).toEqual(['precipitation_1h'])
 for(const purpose of ['每3小时雨量','24小时降雨量','过去一小时雨量','每小时降水概率','24小时累计降雨量']){
  expect(planningBindings(base.replace('逐小时气温、风速和降水量',purpose)).views,purpose).toEqual([])
 }
})

it('distinguishes accumulated precipitation windows from discrete forecasts and separate displays',()=>{
 const request='下周还会用，帮我搭个每小时更新的通勤工作台。用 MET Norway 按北京时间看杭州（30.2741,120.1551）和宁波（29.8683,121.5440）未来24小时的逐小时降水量。两地下一小时降水量都为0毫米时才算可出发。标出最长连续时段，有几个小时，能选一段查每小时数值。缺报空着。'
 const {views,note}=planningBindings(request)
 expect(views.map(v=>v.id)).toEqual(['met-hourly'])
 expect(note).toContain('最长连续时段')
 expect(note).toContain('可选段展开逐小时原值')
 expect(note).toContain('"binding":"met-hourly","type":"market"')
 expect(planningBindings(request+'另做一张独立表格。').note).not.toContain('立即调用')
 const {note:instant}=planningBindings('按 MET Norway 比较广州（23.1291,113.2644）和深圳（22.5431,114.0579）未来24小时，北京时间逐时，找出广州气温低于16℃的时段，保留两地气温和风速原值。每小时更新。')
 expect(instant).toContain('时点')
 expect(instant).not.toContain('无降水')
})

it('plans requested weather measurements and applies a joint next-hour condition only to the named places',()=>{
 const text="我今天要在广州和深圳两地跑，做个通勤小工作台。用 MET Norway 看广州(23.1291,113.2644)、深圳(22.5431,114.0579)未来24小时的逐小时降水量和气温。用北京时间，看哪个时间段两边下一小时预报雨量都是 0，每小时更新；没有观测就标缺测，不推算。"
 const [rain]=planningBindings(text).views
 expect(rain?.publicData).toMatchObject({profile:'met-hourly',locations:['广州','深圳'],timeZone:'Asia/Shanghai',
  intervalMinutes:60,hourlyFields:['precipitation_1h','air_temperature']})
 expect(rain.publicData.requests.map(r=>JSON.parse(r.parameters_json).limit)).toEqual([24,24])
 expect(conditionIntent(rain.publicData,text)).toEqual({join:'all',rows:['广州','深圳'].map(city=>({
  a:['下一小时降水量','mm',city],op:'eq',b:0
 }))})
 for(const clock of ['按北京时间看','按上海时间展示','使用中国标准时间查看','用东八区时间查','使用 UTC 看']){
  const q=text.replace('Norway 看广州','Norway '+clock+'广州').replace('用北京时间，','')
  const [view]=planningBindings(q).views
  expect(view?.publicData?.locations,clock).toEqual(['广州','深圳'])
  expect(view.publicData.timeZone).toBe(clock.includes('UTC')?'UTC':'Asia/Shanghai')
 }
 const reading=panelComposition(rain,text,[rain])
 expect(reading.rows).toEqual(['where'])
 for(const bad of ['两边下一小时预报雨量都是 0.1','两边下一小时预报雨量都是 0 到 2 毫米','某地下一小时预报雨量为 0',
  '两边下一小时雨量全为0或广州气温超过30°C','假设两边下一小时雨量都是0','两边六小时降水量都为0','两边降水量都为0%']){
  expect(conditionIntent(rain.publicData,text.replace('两边下一小时预报雨量都是 0',bad)),bad).toBeUndefined()
 }
 for(const bad of ['降雨概率','逐日累计降水量','最大雨量','雷达降水','每六小时降水量','风向和降水量','降雨天数'])
  expect(planningBindings(text.replace('逐小时降水量',bad)).views,bad).toEqual([])
 const threshold=text.replace('两边下一小时预报雨量都是 0','广州降水量低于 1.2 毫米')
 expect(conditionIntent(rain.publicData,threshold)?.rows).toEqual([{a:['下一小时降水量','mm','广州'],op:'lt',b:1.2}])
 const only=text.replace('和气温','').replace('每小时更新','只取一次')
 const chosen=planningBindings(only).views[0]
 expect(chosen?.publicData?.hourlyFields).toEqual(['precipitation_1h'])
 expect(chosen?.publicData.intervalMinutes).toBe(0)
})

it('limits the hourly comparison to requested series, including a single temperature or wind reading',()=>{
 const base='用 MET Norway 做个天气看板，跟踪呼和浩特(40.8426,111.7492)和乌鲁木齐(43.8256,87.6168)未来8小时的'
 const plan=phrase=>planningBindings(base+phrase+'，北京时间，每小时查一次。').views[0]
 const t='air_temperature',w='wind_speed',r='precipitation_1h'
 for(const [phrase,expected] of [
  ['温度',[t]],['逐小时气温',[t]],['分别查看气温',[t]],['风速',[w]],['风速和气温',[w,t]],['气温、风速',[t,w]],['温度、降水量和风速',[t,r,w]],
  ['温度，不用看风速',[t]],['风速，不看气温',[w]],['温度，风速不需要',[t]],['气温和降水量，风速不需要',[t,r]],
  ['风速，标出风速不超过5米每秒的时刻',[w]]
 ]){
  const v=plan(phrase)
  expect(v?.publicData?.hourlyFields,phrase).toEqual(expected)
  expect(v.publicData.intervalMinutes).toBe(60)
  expect(v.publicData.requests.map(q=>JSON.parse(q.parameters_json).limit)).toEqual([8,8])
  if(!expected.includes(w))expect(v.description).not.toContain('风速')
  if(!expected.includes(t))expect(v.description).not.toContain('气温')
 }
 for(const phrase of ['温度和风力','风速和阵风','风速和气温，别显示风速','体感温度','风速，不要风速','风速和降水概率'])
  expect(plan(phrase),phrase).toBeUndefined()
})

it('honors an explicit one-off in tracking descriptions without silently adding background polling',()=>{
 const single=raw=>workbenchBindings(raw)[0]?.publicData?.intervalMinutes
 const map='跟踪 USGS 最近24小时全球4.5级及以上地震，做个地图看板。'
 const forecast='跟踪 MET Norway 呼和浩特 (40.8426,111.7492) 和乌鲁木齐(43.8256,87.6168)未来8小时温度，北京时间。'
 for(const base of [map,forecast]){
  for(const stop of ['只查这一次。','只看这一次。','查一次就行。','固定快照。','本次快照。','只要一个快照。','把这张板做成固定快照。','只做一次性查询。','仅这次取数。','仅本次查询。'])
   expect(single(base+stop),base+stop).toBe(0)
  for(const conflict of ['每30分钟更新，固定快照。','只查这一次，每15分钟更新。','仅当我打开时才刷新。','每次打开只查一次。','每次打开看板时才刷新。','打开时更新。'])
   expect(single(base+conflict),base+conflict).toBeUndefined()
  for(const [cue,interval] of [['每15分钟查一次就行。',base===map?15:undefined],['每天只查一次。',1440],['每小时查一次。',60],['每2小时查一次就行。',120],['每两小时仅查一次。',120]])
   expect(single(base+cue),base+cue).toBe(interval)
 }
})

it('extracts named measurement requests without substituting the time window for refresh cadence',()=>{
 const single=text=>workbenchBindings(text)[0]?.publicData
 const repos='只用 GitHub 比较 vuejs/core、vitejs/vite 的 Star 和最近一次推送时间，每两小时看一下'
 const forecast='用 MET Norway 比较呼和浩特 (40.8426,111.7492) 和乌鲁木齐(43.8256,87.6168)未来8小时温度，北京时间，每小时更新'
 const quakes='USGS 最近24小时全球≥5级地震，每15分钟刷新'
 const downloads='用 npm 对照 @observablehq/plot 和 vega-lite 的近七天下载次数，每日更新'
 expect(single(repos)).toMatchObject({profile:'github-repositories',intervalMinutes:120})
 expect(single(forecast)).toMatchObject({profile:'met-hourly',locations:['呼和浩特','乌鲁木齐'],intervalMinutes:60,timeZone:'Asia/Shanghai'})
 const wind=forecast.replace('温度','气温和风速，标出风速不超过 5 米每秒的时段')
 expect(single(wind)).toMatchObject({profile:'met-hourly',intervalMinutes:60})
 expect(ids(wind.replace('每小时更新','每秒更新'))).toEqual([])
 expect(ids(wind+'，同时每秒刷新')).toEqual([])
 expect(single(quakes)).toMatchObject({profile:'usgs-earthquakes',intervalMinutes:15})
 expect(single(downloads)).toMatchObject({profile:'npm-downloads',intervalMinutes:1440})
 expect(single(downloads).requests.map(r=>JSON.parse(r.parameters_json).package)).toEqual(['@observablehq/plot','vega-lite'])
 expect(single(downloads.replace('每日更新','仅手动更新')).intervalMinutes).toBe(0)
 expect(single('想看 https://github.com/astral-sh/uv 的主要语言和许可，只查一次').intervalMinutes).toBe(0)
 expect(single(repos.replace('每两小时','每三十分钟')).intervalMinutes).toBe(30)
 expect(single(repos.replace('每两小时','每个小时')).intervalMinutes).toBe(60)
 for(const raw of [repos.replace('vitejs/vite','vitejs/vite 和 React'),forecast.replace('用 MET Norway','不用挪威气象局'),
  quakes.replace('每15分钟刷新','10秒看一次'),repos.replace('每两小时','每两分钟'),repos.replace('Star','Star 增量'),
  repos.replace('只用','不用'),downloads.replace('每日更新','每周更新'),downloads.replace('近七天','上周'),quakes.replace('全球','日本'),
  forecast.replace('未来','与成都未来'),forecast.replace('每小时','整点'),forecast.replace('温度','体感温度')])
  expect(ids(raw),raw).toEqual([])
})
function plan(text,choices){
  const menu=workbenchBindings(text)
  const panels=choices.map(([binding,title])=>({binding,title,type:menu.find(m=>m.id===binding)?.type}))
  const expanded=expandWorkbenchBindings({title:'行情与历史比较',panels,requestId:'archive-window',originalRequest:text},text)
  return validateWorkbench(expanded)
}

it.each([
  '不要用世界银行，看看 2010–2020 年美国与德国的总人口',
  '不要用 Kraken，换个地方看看 BTC 和 ETH 的美元价格',
  '用欧洲央行看美元和欧元兑人民币上一季度的分时汇率',
  '按附件中的上证指数数据离线生成趋势图',
  '每5分钟刷新一次沪深300和中证1000',
  '只使用纽交所数据跟踪上证指数与沪深300',
  '跟踪 BTC/USDT 与 ETH/USDT 的实时价格',
  '比较 2024 年三月到六月的上证指数月度涨跌',
  '每周复盘上证指数 ETF 和沪深300基金持仓',
  '只保留 BTC ETH 最新价格的静态快照，不要持续更新',
  '用世界银行数据比较中美 2018 至 2023 年人均 GDP 增速',
  '世界银行按年度看美国与日本 2010-2020 年实际 GDP 增速和失业率'
])('leaves unsupported evidence and timing to ordinary planning: %s',text=>{
  expect(ids(text)).toEqual([])
})

it('recognizes country names and identifiers while avoiding embedded and duplicate codes',()=>{
  expect(namedEconomies('安哥拉和南苏丹，South Sudan and Egypt')).toEqual(['AGO','SSD','EGY'])
  expect(namedEconomies('中国香港、香港、新加坡')).toEqual(['HKG','SGP'])
  expect(namedEconomies('Germany, Japan AND USA, GDP PER CAPITA')).toEqual(['DEU','JPN','USA'])
})

it('expands one official series and keeps country order across projections',()=>{
  const text='用世界银行的失业率，回看2008 至 2022年丹麦、芬兰、挪威、瑞典的趋势、差异和年度明细。'
  const views=workbenchBindings(text)
  expect(views.map(v=>v.id)).toEqual(['world-bank-trend','world-bank-gap','world-bank-table'])
  for(const {publicData} of views){
    expect(JSON.parse(publicData.requests[0].parameters_json)).toEqual({
      country:'DNK;FIN;NOR;SWE',indicator:'SL.UEM.TOTL.ZS',start:2008,end:2022
    })
  }
})

it('only offers a uniform secondary calendar for unpinned recent completed index years',()=>{
  const year=new Date().getUTCFullYear()-1
  const raw='帮我做个研究看板，按月比较沪深300和创业板指在'+year+'年的涨跌幅，点月份核对上月和本月的收盘点位。'
  const choices=[['index-monthly-returns','按月涨跌']]
  const [panel]=plan(raw,choices).panels
  expect(panel.publicData.alternateIndex).toBe('sina-index-months')
  for(const request of ['用腾讯财经'+raw,raw.replace(String(year),String(year-3))]){
    expect(plan(request,choices).panels[0].publicData.alternateIndex).toBeUndefined()
  }
  for(const alternateIndex of ['sina-news','tencent-history','custom','https://finance.sina.com.cn/']){
    expect(()=>validatePublicDataPanel({...panel.publicData,alternateIndex},'chart')).toThrow()
  }
  const args={originalRequest:'用腾讯财经'+raw,title:'点位',requestId:'pinned-month',panels:[{
    title:'月度变动',type:'chart',publicData:panel.publicData,prompt:'比较月度变动'
  }]}
  expect(validateWorkbench(args).panels[0].publicData.alternateIndex).toBeUndefined()
  expect(panel.publicData.alternateIndex).toBe('sina-index-months')
})

it('keeps a repeated index year and applies one unambiguous month range after reading the source',()=>{
  const charts=[['index-monthly-returns','月度涨跌'],['index-monthly-table','原值']]
  const full='沪深300和中证500在 2024 年12个月的月度涨跌幅和收盘点位，只看2024年'
  for(const request of [full,'上证指数2024年全年按月比较涨跌','看2024年沪深300月涨跌']){
    const {panels}=plan(request,charts)
    expect(panels[0].publicData.monthRange).toBeUndefined()
    expect(JSON.parse(panels[0].publicData.requests[0].parameters_json).monthlyYear).toBe(2024)
  }
  const ranged=['前6个月','后三个月','下半年','上半年','3到8月','三月至七月','2月到2024年5月']
  for(const [i,window] of ranged.entries()){
    const {panels}=plan('按月比较上证50和创业板指在2024年'+window+'的收益和点位',charts)
    for(const {publicData} of panels){
      expect(publicData.monthRange,window).toEqual([[1,6],[10,12],[7,12],[1,6],[3,8],[3,7],[2,5]][i])
      expect(publicData.intervalMinutes).toBe(0)
      for(const r of publicData.requests)expect(Object.keys(JSON.parse(r.parameters_json)).sort()).toEqual(['monthlyYear','symbol'])
    }
  }
  for(const when of ['2023到2024年','2024年7月','2024年1月、4月','2024年上半年和下半年','2024年6个月',
    '2024年1到13月','2024年2月至1月','2024年最近12个月','2024年Q2','2024年全年仅前3个月','2024年上半年前三个月',
    '2024年10月到2025年1月','2024年后十三个月','2024年3月1日至7月15日','2024年3月至4月30日']){
    expect(ids('按月比较沪深300和中证500在'+when+'的涨跌幅'),when).toEqual([])
  }
  const data=plan(full,charts).panels[0].publicData
  for(const monthRange of [null,[],[1],[2,2],[0,12],[12,13],[1,2,3],[2.5,4],['2',4]]){
    expect(()=>validatePublicDataPanel({...data,monthRange},'chart')).toThrow(/月/)
  }
})

it('keeps completed months fixed and separately enables requested quotes',()=>{
  expect(ids('只要2021各月的月末点位，比较中证1000与上证50')).toEqual(['index-monthly-returns','index-monthly-table'])
  const request='把中证1000、上证50和创业板指放到一个看板上，既要日常盯盘，下面也要比较 2021 年各月涨跌和月末点位。'
  const {panels}=plan(request,[['indices','指数行情'],['index-monthly-returns','月收益对照'],['index-monthly-table','月末明细']])
  expect(panels[0].artifact.refreshEnabled).toBe(true)
  expect(panels[0].artifact.symbols.map(s=>s.code)).toEqual(['000852','000016','399006'])
  for(const p of panels.slice(1)){
    expect(p.publicData.intervalMinutes).toBe(0)
    expect(p.publicData.requests.map(r=>JSON.parse(r.parameters_json).monthlyYear)).toEqual([2021,2021,2021])
  }
})

it('retains selectable native OHLC and volume with the authored window',()=>{
  const request='用 Kraken 连续看 ADA、LTC、DOT 和瑞波币的美元现价和成交量，切换币种看近14天日K线。'
  const result=plan(request,[['crypto-quotes','现价与成交量'],['coin-picker','每日 K 线']])
  const chart=result.panels[1].artifact
  expect(chart.title).toContain('近14天')
  expect(chart.widget).toBe('quote')
  expect(chart.period).toBe('1d')
  expect(chart.symbolChoices.map(s=>s.code)).toEqual(['ADA/USD','LTC/USD','DOT/USD','XRP/USD'])
  expect(chart.symbols).toHaveLength(1)
  expect(workbenchScopeDeficits(result)).toEqual([])
})

it('keeps online publication, print and update intent distinct for a journal',()=>{
  const subject='Crossref 看期刊 ISSN 0028-0836 最新上线的 20 篇文章'
  const current=planningBindings(subject).views[0]?.publicData
  expect(current?.intervalMinutes).toBe(0)
  const plan={title:'研究动态',requestId:'journal-dates',originalRequest:subject,
    panels:[{title:'文章',type:'reports',prompt:'期刊最新文章',publicData:current}]}
  expect(validateWorkbench(plan).panels[0].publicData).toEqual(current)
  const print=planningBindings(subject.replace('上线','发表')).views[0].publicData
  expect(()=>validateWorkbench({...plan,panels:[{...plan.panels[0],publicData:print}]})).toThrow(/上线日/)
  expect(JSON.parse(current.requests[0].parameters_json)).toEqual({issn:'0028-0836',limit:20,dateField:'online'})
  expect(planningBindings(subject+'，定期追踪').views[0].publicData.intervalMinutes??1440).toBe(1440)
  expect(ids(subject+'，与纸刊时间并排对比')).toEqual([])
  expect(ids(subject.replace('最新上线','2024 年最后上线'))).toEqual([])
  expect(JSON.parse(planningBindings(subject.replace('上线','发表')).views[0].publicData.requests[0].parameters_json))
    .toEqual({issn:'0028-0836',limit:20})
})

it('separates an ISSN feed, a closed publication year and general literature searches',()=>{
  const journal='Crossref 期刊 ISSN 0885-2308'
  expect(ids(journal+' 每天更新最近的 10 篇文章')).toEqual(['journal-latest'])
  for(const ask of ['按日期浏览，先看第一作者，保留全部署名备查','题名能点进 DOI，展开所有作者',
    '保留全部作者信息，能按作者名字检索',
    '可按作者筛选，支持按月份筛选，附上 DOI','结果内能按署名状态进行筛选，按作者名字筛选']){
    const prompt=journal+' 最近 20 篇正式发表的文章，每天更新，'+ask
    expect(planningBindings(prompt).views.map(v=>v.id)).toEqual(['journal-latest'])
  }
  for(const ask of ['所有文章的作者','全部署名为张三的论文','保留所有作者，但只看主题为声学的文章','全部作者单位','所有作者的引用量',
    '筛选出署名为张三的论文','仅保留张三的论文，可按作者筛选','按第一作者筛选','按作者筛选，去掉无署名论文','按作者筛选张三参与的论文','按月份筛选出 8 月的论文'])
    expect(ids(journal+' 每日最新 10 篇，'+ask),ask).toEqual([])
  expect(ids(journal+' 2023 年最后发表的 12 篇文章')).toEqual(['journal-year'])
  for(const task of ['最新 8 篇只看关键词降噪','最近 10 篇包含全文','2020–2022 年最新 8 篇',
    '最新 50 篇','每周更新最新 12 篇','最新 10 篇，只要静态快照','最新 9 篇，禁止联网',
    '2024 年最后 10 篇，2025 年最新 9 篇','和 ISSN 0378-4371，各 10 篇，持续追踪'])
    expect(ids(journal+task),task).toEqual([])
  expect(ids('不要用 Crossref 跟踪 ISSN 0885-2308 最新的 15 篇')).toEqual([])
  const articles='Crossref 看 Computer Speech & Language（0885-2308）2024 年最后发表的 16 篇文章，按作者或标题检索，按出版月浏览'
  expect(ids(articles)).toEqual(['journal-year'])
  expect(ids('ISSN0885-2308 每天看最近的10篇')).toEqual(['journal-latest'])
  expect(ids('Crossref 看 Physica A (0378‑4371) 最新发表的 12 篇')).toEqual(['journal-latest'])
  expect(ids(articles.replace('2308','2309'))).toEqual([])
  expect(ids(articles.replace('（0885-2308）','图书编号 0885-2308'))).toEqual([])
  expect(ids(articles.replace('最后发表','标题含语音'))).toEqual([])
  expect(ids(articles.replace('0885-2308','0885-2308、0378-4371'))).toEqual([])
})

it('collects complementary lenses from a single observed source without changing the data request',()=>{
 const originalRequest='用 USGS 最近 24 小时全球 4.5 级及以上地震做工作台，最多 50 条。想看最大事件、发生在哪、震级和深度分布，点进原始事件页。每 30 分钟更新。'
 const binding='usgs-earthquakes'
 const panels=[
  {binding,type:'market',title:'最大事件',variant:'metrics'},
  {binding,type:'chart',title:'震级和深度',compose:['bins | scatter']},
  {binding,type:'table',title:'事件明细',variant:'table',compose:['table | inspect']},
 ]
 const args={requestId:'events',title:'全球地震记录',originalRequest,panels}
 const before=structuredClone(args)
 const plan=validateWorkbench(expandWorkbenchBindings(args,originalRequest))
 expect(args).toEqual(before)
 expect(plan.panels).toHaveLength(1)
 const [one]=plan.panels
 expect(one.publicData).toEqual(workbenchBindings(originalRequest)[0].publicData)
 expect(one.compose).toEqual(['inspect','bins | scatter'])
 const detail=expandWorkbenchBindings({...args,panels:[{binding,title:'事件明细',type:'table',variant:'table'}]},originalRequest)
 expect(detail.panels[0].publicData).toEqual(one.publicData)
 expect(detail.panels[0]).not.toHaveProperty('variant')
 expect(panelComposition(one,originalRequest,plan.panels).rows).toEqual(one.compose)
 const locate=originalRequest.replace('想看最大事件','优先用地图看最大事件')
 expect(panelComposition(one,locate,plan.panels).rows).toEqual(['map'])
 const omit=panelComposition({...one,compose:['map']},originalRequest+'不要地图。',plan.panels)
 expect(omit).toMatchObject({rows:['inspect'],noMap:true})
 const nonSpatial=panelComposition(one,originalRequest.replace('发生在哪','震级的频数分布'),plan.panels)
 expect(nonSpatial.rows).toEqual(one.compose)
 const {views,note}=planningBindings(originalRequest)
 const {system}=bindingPlanningContext({},[],views,note)
 expect(system).toContain('一个 panel')
 for(const extra of [{links:[]},{tabs:[]},{sharedDatasets:[]},{dataMode:'simulated'}])
  expect(()=>expandWorkbenchBindings({...args,...extra},originalRequest)).toThrow()
 for(const other of [{variant:'raw-html'},{content:{title:'地点'}},{sourceView:{}},{refresh:true},{publicData:{}},
   {compose:['scatter | fetch']},{compose:['rank: url']},{compose:['rank | inspect | table']}]){
  const changed=panels.map((p,i)=>i===1?{...p,...other}:p)
  expect(()=>expandWorkbenchBindings({...args,panels:changed},originalRequest)).toThrow()
 }
})

it('respects separately requested cards with distinct operations and blocks copies',()=>{
 const raw='用 npm 对照 @observablehq/plot 和 vega-lite 的近七天下载次数，每日更新。分成两张卡分别看排名和差值'
 const {views,note}=planningBindings(raw)
 const binding='npm-downloads'
 const panels=[
  {binding,type:'market',title:'同周下载排名',compose:['rank: name bar value']},
  {binding,type:'market',title:'与选择对象的差距',compose:['offset']},
 ]
 const args={requestId:'totals',title:'工具包下载次数',panels,originalRequest:raw}
 const got=validateWorkbench(expandWorkbenchBindings(args,raw)).panels
 expect(got.map(p=>p.compose)).toEqual(panels.map(p=>p.compose))
 expect(bindingPlanningContext({},[],views,note).system).toContain('分卡')
 expect(()=>expandWorkbenchBindings({...args,panels:[panels[0],{...panels[1],compose:['rank']}]},raw)).toThrow(/重复/)
 const together=raw.replace('分成','不要分成')
 expect(expandWorkbenchBindings(args,together).panels).toHaveLength(1)
})

it('does not accept stale, duplicate or contradictory shortcuts',()=>{
  const request='日常看沪深300实时行情'
  const p={title:'行情',type:'financial-widget',binding:'indices'}
  expect(()=>expandWorkbenchBindings({panels:[p]},'只核对上传的附件')).toThrow(/本轮/)
  expect(()=>expandWorkbenchBindings({panels:[p,p]},request)).toThrow(/重复/)
  expect(()=>expandWorkbenchBindings({panels:[{...p,publicData:{}}]},request)).toThrow(/配置/)
})

it('keeps the original journal name as plain text without interpreting markup',()=>{
  const raw='Computer Speech & Language（ISSN 0885-2308），用 Crossref 每天更新最近的 10 篇文章'
  const title='Computer Speech &amp; Language 期刊追踪'
  const args={title,panels:[{title,type:'reports',binding:'journal-latest'}]}
  const result=expandWorkbenchBindings(args,raw)
  expect(result.title).toBe('Computer Speech & Language 期刊追踪')
  expect(result.panels[0].title).toBe(result.title)
  expect(expandWorkbenchBindings(args,raw.replace('&','&amp;')).title).toBe(title)
  const weather='按 MET Norway 比较广州（23.1291,113.2644）和深圳（22.5431,114.0579）未来24小时，北京时间逐时，找出广州气温低于16℃的时段，保留两地气温和风速原值。每小时更新。'
  const said='气温&lt;16℃，&lt;div&gt;'
  const offer={title:said,panels:[{title:said,binding:'met-hourly',type:'market'}]}
  const step=expandWorkbenchBindings(offer,weather)
  expect(step.title).toBe('气温<16℃，&lt;div&gt;')
  expect(step.panels[0].title).toBe(step.title)
  expect(expandWorkbenchBindings(offer,weather.replace('低于','&lt;')).title).toBe(said)
})

it('only considers a closed, unambiguous annual income request and never binds unobserved reports',()=>{
  const text='复盘美的集团和格力电器 2020 至 2024 年报，比较营业收入增长和归母净利润，列出每年的净利率与出处。'
  expect(incomeWindow(text)?.years).toEqual(['2020','2021','2022','2023','2024'])
  expect(ids(text)).toEqual([])
  for(const other of [text.replace('至','和'),text.replace('年报','半年报'),text.replace('营业收入','营业总收入'),
   text+'附盈利预测',text+'按重述后的口径',text+'每年自动更新',text+'含扣非口径',text+'请用美元表示'])
   expect(incomeWindow(other)).toBeUndefined()
})

it('repairs misplaced source hints only on closed bindings and a covered daily ECB comparison',()=>{
 const raw='出差前想看外币，帮我做个每天查询的汇率研究看板。用欧洲央行最近一个月的每日参考汇率，把100新加坡元、100瑞士法郎、100澳元、100日元都换算成人民币。以第一天为基准看相对涨跌，选日期能核对各币种实际换算结果，还要能翻每天的原始报价。'
 const panel={binding:'ecb-cny-comparison',type:'chart',title:'100外币折合人民币日度对比',layout:'wide',size:'large'}
 const hints={...panel,compose:['相对期初涨跌幅','逐日原始汇率','每日换算明细'],variant:'candlestick',dataMode:'source'}
 const args={title:'外币汇率每日对比看板',panels:[hints]}
 const fixed=normalizeBoundSourceHints(args,raw)
 expect(fixed).toEqual({title:args.title,dataMode:'source',panels:[panel]})
 expect(normalizeBoundSourceHints(fixed,raw)).toBe(fixed)
 expect(args.panels[0].variant).toBe('candlestick')
 const expand=options=>validateWorkbench(expandWorkbenchBindings({...options,originalRequest:raw,requestId:'daily-fx-hints'},raw))
 const [chart]=expand(fixed).panels
 expect(chart.publicData).toMatchObject({profile:'ecb-cny-comparison',intervalMinutes:1440,window:'1m',
  amounts:['SGD','CHF','AUD','JPY'].map(currency=>({currency,amount:100}))})
 expect(chart.publicData.requests.map(r=>[r.source,JSON.parse(r.parameters_json).currency])).toEqual(
  ['SGD','CHF','AUD','JPY','CNY'].map(currency=>['ecb-fx',currency]))
 expect(panelComposition(chart,raw,[chart])?.tabs).toEqual(['trace','rank','fixings'])
 const valid=normalizeBoundSourceHints({...args,panels:[{...hints,compose:['rank']}]},raw)
 expect(valid.panels[0].compose).toEqual(['rank'])
 for(const extra of ['单独放一张明细表','看日K','还要 K 线','用蜡烛图','OHLC','解释风险']){
  expect(normalizeBoundSourceHints(args,raw+extra)).toBe(args)
 }
 for(const conflict of [
   {generationMode:'deferred'},{dataMode:'simulated'},{links:[]},{sharedDatasets:[]},{tabs:[]},{preset:'cn-hot-etf-live'},
   {panels:[hints,panel]},{panels:[{...panel,dataMode:'source'},{type:'table'}]},
   ...[{dataMode:'simulated'},{type:'market'},{title:'人民币K线'},{binding:'world-bank-trend'},
    {publicData:chart.publicData},{prompt:'按收盘价换算'},{compose:['原始报价','计算对冲成本']}].map(over=>({panels:[{...hints,...over}]}))
 ]){
  const unsafe={...args,...conflict}
  expect(normalizeBoundSourceHints(unsafe,raw)).toBe(unsafe)
 }
 const other={type:'chart',title:'年度对照',binding:'world-bank-trend'}
 const moved=normalizeBoundSourceHints({...args,panels:[{...other,dataMode:'source'}]},raw)
 expect(moved).toEqual({title:args.title,dataMode:'source',panels:[other]})
 expect(()=>expand(moved)).toThrow('本轮没有该来源绑定')
})

it('uses one disclosed ECB reference series for dated conversions, rank and the daily record',()=>{
 const raw='经常出国，给我做个日常翻看的汇率看板。现在100美元、100日元、100欧元、100英镑各能折多少人民币？看看最近一个月哪种涨得最多，比较时以区间第一天为基准，点日期能看当天的实际汇率，附每日明细。按官方参考价更新就好。'
 const currencies=['USD','JPY','EUR','GBP']
 const {views}=planningBindings(raw)
 expect(views.map(v=>v.id)).toEqual(['ecb-cny-comparison'])
 const [view]=views
 expect(view.description).toContain('欧洲央行')
 expect(view.publicData).toMatchObject({window:'1m',amounts:currencies.map(currency=>({currency,amount:100}))})
 const tools=[{name:'research_workbench_create'},{name:'research_workbench_source_catalog'}]
 const ask=initialReferenceContext({},tools,raw,views)
 expect(ask.system).toContain('ecb-cny-comparison')
 expect(ask.system).toContain('欧洲央行')
 const args={requestId:'fx-ref',title:'旅行换汇',panels:[{type:'chart',binding:view.id,title:'汇率与换算',layout:'wide'}],originalRequest:raw}
 const [panel]=validateWorkbench(expandWorkbenchBindings(args,raw)).panels
 expect(panel.publicData.intervalMinutes).toBe(1440)
 expect(panel.publicData.requests.map(r=>JSON.parse(r.parameters_json).currency)).toEqual(['USD','JPY','GBP','CNY'])
 expect(panelComposition(panel,raw)).toMatchObject({first:'composed',rows:['trace'],tabs:['trace','rank','fixings']})
 const similar='做一个换算工作台，用欧洲央行参考汇率看最近两周 80 美元、1000 日元和 20 欧元相当于多少人民币，较首日的涨跌幅排名，能看每天明细。每天更新。'
 expect(planningBindings(similar).views.map(v=>v.id)).toEqual([view.id])
 const trip='去亚洲旅行，做个汇率看板，用欧洲央行官方参考价每日更新。10000韩元、1000泰铢分别能换多少人民币？最近一个月哪种涨得更多，跟首个公布日比。点日期查看每日明细。'
 for(const base of ['跟首个公布日比','分别跟区间第一天的汇率比','和区间第一天相比','与期初比较','拿首日作比较']){
  const q=trip.replace('跟首个公布日比',base)
  const options=planningBindings(q).views
  expect(options.map(v=>v.id),base).toEqual([view.id])
  expect(initialReferenceContext({},tools,q,options)?.system).toContain('ecb-cny-comparison')
  expect(options[0].publicData.amounts).toEqual([{currency:'KRW',amount:10000},{currency:'THB',amount:1000}])
  expect(panelComposition(options[0],q)?.tabs).toEqual(['trace','rank','fixings'])
 }
 for(const change of ['不跟首个公布日比','跟上一个公布日比','别与期初相比，按昨天算',
   '跟第一天比，另看每小时的价格','跟第一天比，查一次就好，不用更新','跟第一天比，要实时汇率']){
  const q=trip.replace('跟首个公布日比',change)
  expect(initialReferenceContext({},tools,q,planningBindings(q).views),change).toBeUndefined()
 }
 for(const tail of ['手续费','银行现汇卖出价','中国央行中间价','以海关的牌价为准','中国官方参考价','中行折算价','离岸人民币',
  '按实时汇率','必须用银行的报价','每小时刷新','只查一次，不要更新','不要欧洲央行','按美国财政部公布的汇率','美联储的汇率']){
  expect(workbenchBindings(raw+tail),tail).toEqual([])
 }
 for(const phrase of [raw.replace('100欧元','欧元'),raw.replace('100日元','1.5日元'),raw.replace('人民币','港币'),
   raw.replace('官方参考价','其他报价'),raw.replace('最近一个月','去年12月')]){
  expect(workbenchBindings(phrase),phrase).toEqual([])
 }
 for(const extra of ['分开两张卡看。','另加一张明细表。','加上相对美元的波动率。','而且要做汇率预测。','帮我算旅游开销的预算。','写一份出行建议。']){
  const text=raw+extra
  expect(initialReferenceContext({},tools,text,planningBindings(text).views),extra).toBeUndefined()
 }
})

it('distinguishes the first fixing this month from a rolling month for daily ECB amounts',()=>{
 const raw='做一个差旅汇率工作台，欧洲央行参考汇率每个公布日更新。看本月以来 1000 新加坡元、1000 马来西亚令吉和 100 欧元分别需要多少人民币，按较月初的涨幅从高到低排列。点日期查看每日明细。'
 const tools=[{name:'research_workbench_create'},{name:'research_workbench_source_catalog'}]
 const amounts=[{currency:'SGD',amount:1000},{currency:'MYR',amount:1000},{currency:'EUR',amount:100}]
 for(const name of ['马来西亚林吉特','马来西亚令吉','林吉特','令吉','MYR']){
  const q=raw.replace('马来西亚令吉',name)
  const {views}=planningBindings(q)
  expect(views.map(v=>v.id),q).toEqual(['ecb-cny-comparison'])
  expect(views[0].publicData).toMatchObject({window:'mtd',amounts})
  expect(initialReferenceContext({},tools,q,views)?.system).toContain('本月首个公布日')
  const profile=validatePublicDataPanel(views[0].publicData,'chart')
  expect(profile).toMatchObject({window:'mtd',amounts,intervalMinutes:1440})
  expect(profile.requests.map(r=>JSON.parse(r.parameters_json).currency)).toEqual(['SGD','MYR','CNY'])
  expect(panelComposition(views[0],q)?.tabs).toEqual(['rank','trace','fixings'])
 }
 for(const span of ['从月初到现在','本月迄今','这个月以来','从本月初至今','本月以来']){
  const q=raw.replace('本月以来',span).replace('按较月初的涨幅从高到低排列','对比相对期初的涨跌幅')
  const {views}=planningBindings(q)
  expect(views[0]?.publicData,q).toMatchObject({window:'mtd',amounts})
  expect(panelComposition(views[0],q)?.tabs).toEqual(['trace','rank','fixings'])
 }
 const rolling=raw.replace('本月以来','最近一个月').replace('较月初','较期初')
 expect(planningBindings(rolling).views[0]?.publicData).toMatchObject({window:'1m',amounts})
 for(const q of [raw.replace('本月以来','最近一个月'),raw.replace('本月以来','上月以来'),raw+'改用上个月的汇率。',
  raw.replace('本月以来','最近七个公布日'),raw.replace('本月以来','从去年十二月初到现在'),raw+'不按月初比较。',
  rolling+'改为本月以来',raw.replace('本月以来','本月15日以来'),raw.replace('本月以来','本周以来'),raw.replace('参考汇率','现汇卖出价')]){
  expect(planningBindings(q).views.filter(v=>v.id.startsWith('ecb-cny-')),q).toEqual([])
 }
})

it('keeps the amount, currency and natural-day period of ECB conversions explicit',()=>{
  const prompt='做个看板用欧洲央行日参考汇率跟踪 100 日元、50 英镑和 120 欧元折合多少人民币，最近两周涨跌了多少？'
  const menu=workbenchBindings(prompt)
  expect(menu.map(v=>v.id)).toEqual(['ecb-cny-conversion','ecb-cny-comparison'])
  for(const {publicData} of menu)expect(publicData).toMatchObject({window:'14d',amounts:[
    {currency:'JPY',amount:100},{currency:'GBP',amount:50},{currency:'EUR',amount:120}]})
  for(const text of ['1,000日元','50.5日元','一百日元','100日元和英镑','100日元和200日元','100 JPY 和 200 XYZ',
   '100 日元换美元','100日元和100卢布','100日元和100港币，近一个月的记录',
   '人民币换100日元','100欧元和100美元的实时价格'])
   expect(ids('按欧洲央行最近两周参考价算'+text+'能换多少人民币')).toEqual([])
})

it('offers one daily study with its own raw rows and removes only an equivalent unlinked copy',()=>{
 const raw='按欧洲央行参考汇率追踪最近一个月的美元、英镑、欧元兑人民币，逐日看相对起点的涨跌幅、排名和原始汇率。每天更新。'
 const binding='ecb-cny-comparison'
 const {views,note}=planningBindings(raw)
 expect(views.map(v=>v.id)).toEqual([binding])
 expect(note).toContain('原始参考汇率')
 const first={type:'chart',binding,title:'美元、英镑、欧元同起点变化与每日排名',compose:['heat','rank: name value bar']}
 const amounts=views[0].publicData.amounts
 const conversion={type:'kpi',binding:'ecb-cny-conversion',title:'最新折算和期初差异'}
 const daily={profile:binding,window:'1m',intervalMinutes:1440}
 const copy={type:'table',title:'逐日原始汇率',publicData:daily}
 const run=(extra={},input=raw,part=copy)=>expandWorkbenchBindings({title:'逐日汇率追踪',panels:[first,conversion,part],...extra},input).panels
 for(const part of [copy,{...copy,type:'chart',publicData:{...daily,amounts}}]){
  expect(run({},raw,part)).toEqual([expect.objectContaining({title:first.title,compose:first.compose,publicData:{profile:binding,window:'1m',amounts}})])
 }
 for(const end of ['请分开两张卡','另外还要看现在折合多少人民币','原表单独放','再放最新汇率','并排对比','需要一个指标卡']){
  expect(planningBindings(raw+end).views).toHaveLength(2)
  expect(run({},raw+end)).toHaveLength(3)
 }
 for(const fields of [{tabs:[]},{links:[]},{sharedDatasets:[]}])expect(run(fields)).toHaveLength(3)
 for(const data of [{amounts:amounts.slice(1)},{window:'7d'},{intervalMinutes:0},{requests:[]},{other:'unsupported'}])
  expect(run({},raw,{...copy,publicData:{...daily,...data}})).toHaveLength(3)
 for(const more of [{compose:['slope']},{prompt:'独立口径'},{type:'chart'},{content:{}}])
  expect(run({},raw,{...copy,...more})).toHaveLength(3)
})

it('exposes the requested scatter axes while keeping date axes and distinct panels separate',()=>{
 const text='用世界银行数据对比英国、法国的实际 GDP 增速，2000 至 2024 年，'
 for(const end of ['逐年散点，横轴法国、纵轴英国','一个点代表一年，想看看两国增长是否同步，X 轴法国，Y 轴英国']){
  const request=text+end
  const {views}=planningBindings(request)
  expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
  expect(JSON.parse(views[0].publicData.requests[0].parameters_json).country).toBe('FRA;GBR')
  expect(panelComposition(views[0],request)?.rows).toEqual(['scatter'])
 }
 for(const end of ['不要散点，只要曲线','横轴是年份，纵轴增速，每年一个点','滚动相关系数','一年一个点，连成线','滞后一期散点图']){
  const request=text+end
  const [trend]=planningBindings(request).views
  expect(panelComposition(trend,request)?.rows).not.toEqual(['scatter'])
 }
 expect(planningBindings(text+'用散点图，单独再放逐年明细表').views.length).toBeGreaterThan(1)
})

it('distinguishes independent annual thresholds from a joint filter, a unit mismatch or a pair of tests',()=>{
 const text='世界银行中日韩 1990 到 2023 年中国、日本、韩国粗出生率（每千人）工作台，分别在什么年份首次低于10‰？'
 const reading=q=>panelComposition(planningBindings(q).views[0]??{},q)?.rows[0]
 for(const [op,word] of [['lt','低于'],['lte','不超过'],['gt','高于'],['gte','至少达到']])
  expect(reading(text.replace('低于',word))).toBe('threshold: '+op+' 10')
 expect(reading(text.replace('10‰','千分之十'))).toBe('threshold: lt 10')
 expect(reading(text.replace('粗出生率（每千人）','失业率').replace('10‰','4.5%'))).toBe('threshold: lt 4.5')
 for(const q of [text.replace('分别','同时'),text.replace('分别','日本'),text.replace('低于','连续三年低于'),
   text.replace('10‰','10%'),text.replace('10‰','10‰或高于14‰'),text.replace('10‰','10万'),text.replace('首次','不要看首次')])
  expect(reading(q)?.startsWith('threshold:')??false,q).toBe(false)
 for(const invalid of ['threshold: lt','threshold: lte 10.01x','threshold: gt 10‰','threshold: 5','threshold: lt 2 3','threshold: eq 7'])
  expect(cleanComposition([invalid])).toBeUndefined()
})

it('answers questions about individual annual extrema in one aligned view with the entire history',()=>{
 const source='用世界银行比较英国、法国和德国的 CPI 年通胀率，取 2000 到 2024 年。'
 const actions=[
  ['对比各国分别在哪年见顶、何时回落','peaks'],
  ['各国高点集中在某几年吗？标出最高年份和数值','peaks'],
  ['各国最低点和年份放一起，后来何时反弹？','peaks: low'],
  ['分别标注每个国家的峰值和谷底是哪一年','peaks']
 ]
 for(const [q,op]of actions){
  const text=source+q+'。可以选区间。'
  const {views,note}=planningBindings(text)
  expect(views.map(v=>v.id),q).toEqual(['world-bank-trend'])
  expect(note).toContain('回落')
  const plan=panelComposition(views[0],text)
  expect(plan).toMatchObject({rows:[op],first:'composed',brush:true})
  expect(cleanComposition(plan.rows)).toEqual(plan.rows)
 }
 for(const q of ['哪一年差距最大','不要看各国高点，按年份看三国差距','各国最高点分别列成三张独立的卡片','各国最高值出现在哪一年？另画差距图','看各国最高点的平均数']){
  const text=source+q
  const {views}=planningBindings(text)
  expect(views.length,q).toBeGreaterThan(1)
 }
 expect(cleanComposition(['peaks: sum'])).toBeUndefined()
 expect(cleanComposition(['peaks: low high'])).toBeUndefined()
})

const depthEvidence=process.env.EWORK_VERIFY_EVENT_DEPTH
const creationMenu=process.env.EWORK_VERIFY_EVENT_MENU
it('keeps the requested pull cadence and an exclusive focal depth on one USGS map',async()=>{
 const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {mapDepthCeiling}=await import('../packages/dsh-research-task-runtime/depth-layers.js')
 const {requestedComponentRefreshInterval}=await import('../packages/dsh-research-task-runtime/component-refresh-policy.js')
 const req='海运组想做个研究看板，每小时拉一次美国地质调查局最新地震目录，跟踪最近 72 小时全球 5 级及以上的地震。在地图点震中看详情，想筛选震源小于 50 公里的浅源事件，能查原始出处。'
 const tools=[{name:'research_workbench_create'},{name:'research_workbench_source_catalog'}]
 const offer=raw=>initialObservationContext({},tools,raw,planningBindings(raw).views)
 for(const [word,minutes] of [['每小时拉一次',60],['每隔15分钟抓一次',15],['每两个小时取数一次',120],['每半小时拉取一次',30]]){
  const raw=req.replace('每小时拉一次',word)
  const {views}=planningBindings(raw)
  expect(views).toHaveLength(1)
  expect(views[0].publicData.intervalMinutes,raw).toBe(minutes)
  const [query]=views[0].publicData.requests
  expect(JSON.parse(query.parameters_json)).toMatchObject({days:3,minMagnitude:5})
  expect(panelComposition(views[0],raw)).toMatchObject({rows:['map'],depthCeiling:50,depthExclusive:true,depthFilter:true})
  expect(offer(raw)?.system,raw).toContain('< 50 km')
 }
 expect(requestedComponentRefreshInterval(req)).toBe(60)
 for(const raw of ['“每小时拉一次”只是举例','每小时的雨量','每小时拉一次货','不要每小时抓一次数据',
   '每小时拉一次最新记录，每30分钟刷新','固定快照，每小时取数一次。'])
  expect(requestedComponentRefreshInterval(raw),raw).toBeUndefined()
 for(const phrase of ['距震源小于','距离震源小于','离震源小于','震中半径小于']){
  const raw=req.replace('震源小于',phrase)
  expect(mapDepthCeiling(raw),raw).toBeUndefined()
  expect(offer(raw),raw).toBeUndefined()
 }
 for(const extra of ['只看深圳附近的地震','每半小时更新一次','达到条件时发邮件','只查这一次','另做一个快照'])
  expect(offer(req+extra),extra).toBeUndefined()
 expect(mapDepthCeiling(req.replace('浅源事件','事件'))).toBeUndefined()
})

it('recognizes the Chinese USGS name, map interactions and explicit snapshot or polling scope',async()=>{
 const cases=[
   "给我做个地震工作台，跟踪美国地质调查局最近 24 小时全球 4.5 级及以上的地震。点震中核对发生时间和深度，可以单独看浅源地震，每 15 分钟自动更新。",
   "在研究里建个全球地震看板，用美国地质调查局（USGS）最近 24 小时震级不低于 4.5 的事件，点地图上的震中核对时间、震级和深度。只查这一次。",
   "做个地震工作台，跟踪 USGS 最近 24 小时全球 4.5 级及以上的地震，地图上点震中核对发生时间和深度，能筛出浅源地震，每 15 分钟自动更新。",
   "用美国地质调查局过去 24 小时全球 4.5 级及以上的记录做地震监测工作台，点地图上的震中核对时间和深度，能单独看深度小于 50 公里的事件，每 30 分钟更新。",
   "建个 USGS 全球地震地图工作台，显示最近 24 小时 4.5 级及以上的地震，想看时间和深度，每 15 分钟更新。",
   "用美国地质调查局过去 24 小时全球 4.5 级及以上的记录做地震看板，点震中核对发震时间和深度，按深度筛，固定快照，不要刷新。"
 ]
 for(const [i,interval] of [15,0,15,30,15,0].entries()){
  const raw=cases[i]
  const {views}=planningBindings(raw)
  expect(views,raw).toHaveLength(1)
  const view=views[0]
  expect(view.publicData,raw).toMatchObject({profile:'usgs-earthquakes',intervalMinutes:interval})
  expect(JSON.parse(view.publicData.requests[0].parameters_json)).toEqual({limit:100,minMagnitude:4.5})
  const reading=panelComposition(view,raw)
  expect(reading,raw).toMatchObject({first:'composed',rows:['map']})
  expect(!!reading.depthFilter).toBe([0,2,3,5].includes(i))
  expect(reading.depthCeiling).toBe(i===3?50:undefined)
  if(i===3)expect(reading.depthExclusive).toBe(true)
 }
 for(const raw of [
   cases[0].replace('跟踪','不要用'),cases[0].replace('全球','日本附近'),
   ...['不希望使用','不想接入','避免采用','别走','使用中国地震台网和'].map(word=>cases[0].replace('跟踪',word)),
   cases[0].replace('最近 24 小时','上个月'),cases[0].replace('全球',''),
   cases[0]+'只看半径 100 公里内的事件',cases[0]+'也要纳入世界银行的数据',
   cases[0].replace('15 分钟','秒'),cases[0].replace('跟踪','只用另一家网站，参考'),
   cases[3].replace('美国地质调查局','美国气象局')
 ])expect(planningBindings(raw).views.some(v=>v.id==='usgs-earthquakes'),raw).toBe(false)
})

it.runIf(creationMenu)('offers the linked push and count view for explicit names only when its columns cover the request',async()=>{
 const {readFileSync}=await import('node:fs')
 const {schemas}=JSON.parse(readFileSync(creationMenu,'utf8'))
 const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const direct=raw=>initialObservationContext({},schemas,raw,planningBindings(raw).views)
 const base='做个 GitHub 工作台，对比 saadkamal/opensky、Steelman-Labs/open-skydive、ThinkFlowLab/openSkydive、elreco/opendive，按最近推送时间从新到旧排，同时展示 Stars、Forks、未关闭事项和仓库链接，每天更新。'
 expect(direct(base)?.system).toContain('开放项（含 PR）')
 expect(direct(base)?.system).toContain('并排')
 for(const suffix of ['给个法律意见。','更新频率有多高？','还要计算每周的增量。','顺便对比分支。','PR 除外。','再加个语音识别项目。']){
  expect(direct(base+suffix),suffix).toBeUndefined()
 }
})
it.runIf(creationMenu)('limits the direct event map offer to displayed measures and the actual refresh choice',async()=>{
 const {readFileSync}=await import('node:fs')
 const {schemas}=JSON.parse(readFileSync(creationMenu,'utf8'))
 const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const direct=raw=>initialObservationContext({},schemas,raw,planningBindings(raw).views)
 const live='做个全球地震工作台，跟踪美国地质调查局最近 24 小时全球 4.5 级及以上的地震。点震中核对时间和深度，能单独看浅源地震，每 15 分钟自动更新。'
 const once='用美国地质调查局（USGS）最近 24 小时全球 4.5 级以上的地震做看板，地图上点震中核对时间和震级，只查这一次。'
 expect(direct(live)?.system).toContain('15 分钟')
 expect(direct(live)?.system).toContain('浅源')
 const strict=live.replace('浅源地震','深度小于 50 公里的事件')
 expect(direct(strict)?.system).toContain('< 50 km')
 expect(direct(live.replace('能单独看浅源地震，',''))?.system).toContain('点震中')
 expect(direct(once)?.system).toContain('快照')
 expect(direct(once)?.system).not.toContain('自动刷新')
 const fixed='做个工作台，最近一周全球 4.5 级及以上地震分布，USGS，标在地图上，能点震中看详情。用固定快照。'
 const manual='做个工作台，USGS 近 7 天全球 4.5 级及以上地震，地图筛选震源深度小于 70 公里，手动刷新。'
 for(const prompt of [fixed,manual]){
  expect(direct(prompt)?.system,prompt).toContain('快照')
  expect(planningBindings(prompt).views[0]?.publicData.intervalMinutes).toBe(0)
  for(const poll of ['每30分钟更新一次','每天都要更新','半小时更新一次'])
   expect(planningBindings(prompt+poll).views,poll).toEqual([])
  for(const extra of ['标在东京附近的地图上。','每30分钟更新一次。','再做一张图。','只看日本。','并显示 7 天前的对照地图。']){
   expect(direct(prompt+extra),extra).toBeUndefined()
  }
 }
 expect(direct(manual)?.system).toContain('< 70 km')
 for(const suffix of ['震级超过 6 级就推送通知。','请按国家汇总。','日本海沟附近。','还想知道哪些城市受影响。','再加一个散点图。','并给出解释。','用红点区分震级。','只看浅源事件。','每小时再刷新一次。','再看 6 级。','再看过去 48 小时。','不希望点震中。','别用地图。','再单独做一张图。'])
  expect(direct(live+suffix),suffix).toBeUndefined()
})
it.runIf(creationMenu)('keeps an explicit polling rate on a current USGS catalogue without offering streaming or multiple schedules',async()=>{
 const {readFileSync}=await import('node:fs')
 const {schemas}=JSON.parse(readFileSync(creationMenu,'utf8'))
 const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const raw='帮我搭建地震监测工作台。直接接入 USGS 过去 24 小时全球 4.5 级及以上的实时地震记录，每 15 分钟更新，只留最近 50 条。要能在地图上点开看地点、震级、发震时间、深度、原始事件页，也能筛出深度小于 70 公里的浅源地震。只用真实数据。'
 const direct=text=>initialObservationContext({},schemas,text,planningBindings(text).views)
 for(const [text,minutes,n] of [
  [raw,15,50],
  [raw.replace('只留最近 50 条','保留最新 24 条').replace('15 分钟更新','30 分钟自动刷新').replace('直接接入 USGS','接入美国地质调查局（USGS）'),30,24],
  [raw.replace('实时地震记录','地震记录').replace('只用真实数据。',''),15,50]
 ]){
  const [view]=planningBindings(text).views
  expect(view?.publicData?.intervalMinutes,text).toBe(minutes)
  const [query]=view.publicData.requests
  expect(query.source).toBe('usgs-earthquakes')
  expect(JSON.parse(query.parameters_json)).toEqual({minMagnitude:4.5,limit:n})
  expect(panelComposition(view,text)).toMatchObject({first:'composed',rows:['map'],depthCeiling:70,depthExclusive:true})
  const offer=direct(text)
  expect(offer?.tools.map(t=>t.name),text).toEqual(['research_workbench_create','research_workbench_source_catalog'])
  expect(offer.system).toContain('< 70 km')
 }
 for(const bad of [
  raw.replace('每 15 分钟更新，',''),raw.replace('每 15 分钟更新','只手动刷新'),raw.replace('每 15 分钟更新','实时更新'),
  raw.replace('每 15 分钟更新','每 5 秒推送'),raw.replace('实时地震记录','实时推送地震记录'),raw.replace('直接接入','不要接入'),
  raw.replace('全球','日本周边'),raw.replace('每 15 分钟更新','不要每 15 分钟更新'),raw.replace('每 15 分钟更新','仅在打开时每15分钟更新'),
  ...['每小时再更新。','另外做一个固定快照。','每次都要实时刷新。','再按地区统计数量。','6级以上发提醒。','对比上周。','还需要另一张地图。','另接入中国地震台网。'].map(s=>raw+s)
 ])expect(direct(bad),bad).toBeUndefined()
})

it.runIf(depthEvidence&&creationMenu)('offers one linked event map only for the verified global scope and restores its numeric depth setting',async()=>{
 const {readFileSync}=await import('node:fs')
 const {request,rows}=JSON.parse(readFileSync(depthEvidence,'utf8'))
 const {schemas}=JSON.parse(readFileSync(creationMenu,'utf8'))
 const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {workbenchSourcePolicy,restoreWorkbenchHostContext}=await import('../packages/dsh-research-task-runtime/workbench-source-policy.js')
 const {views}=planningBindings(request)
 const actual=JSON.parse(rows.find(e=>e.type==='tool/call').data.arguments)
 const [view]=views
 expect(view.publicData.requests).toEqual([{source:actual.source,parameters_json:actual.parameters_json}])
 const direct=text=>initialObservationContext({},schemas,text,planningBindings(text).views)
 const response=direct(request)
 expect(response.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 expect(response.tools[0].parameters.properties.panels.items.properties.binding.enum).toEqual([actual.source])
 const panel={...view,title:'震源深度与时间',prompt:request}
 const saved={sourcePolicy:workbenchSourcePolicy(request,panel),sourceRequirement:request,
  workbenchRequest:{originalRequest:request,dataMode:'source'},reading:panelComposition(panel,request)}
 expect(restoreWorkbenchHostContext(JSON.parse(JSON.stringify(saved))).reading).toMatchObject({
  depthFilter:true,depthCeiling:70,rows:['map'],first:'composed'})
 const strict='做个可以每天查看的地震监测工作台。用 USGS 过去 24 小时全球 4.5 级及以上的真实记录，先把震中标在地图上，点击能看地点、发震时间、深度、震级和原始链接。保留最近 50 条，深度小于 70 公里的事件能单独看，每 15 分钟更新。'
 const [map]=planningBindings(strict).views
 expect(map.publicData.intervalMinutes).toBe(15)
 expect(map.separate).toBeFalsy()
 expect(direct(strict).tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const reading=panelComposition(map,strict)
 expect(reading).toMatchObject({depthFilter:true,depthCeiling:70,depthExclusive:true,rows:['map']})
 const roundTrip={...saved,sourceRequirement:strict,workbenchRequest:{originalRequest:strict,dataMode:'source'},reading}
 expect(restoreWorkbenchHostContext(JSON.parse(JSON.stringify(roundTrip))).reading).toMatchObject(reading)
 expect(planningBindings(strict.replace('每 15 分钟更新','只手动刷新')).views[0]?.publicData.intervalMinutes).toBe(0)
 for(const more of ['仅手动刷新。','每小时更新一次。','再做一张表。','另外按国家分组。','日本周边。','半径 30 公里以内。'])
  expect(direct(strict+more),more).toBeUndefined()
 expect(planningBindings(strict+'另做两张图。').views[0]?.separate).toBe(true)
 for(const suffix of ['请统计国家排名。','再做独立明细表。','重点看日本。','超过 6 级时通知我。','再加一张图。'])
  expect(direct(request+suffix),suffix).toBeUndefined()
})

it('treats an explanatory subduction question as context only on a global USGS map',()=>{
 const ask='研究工作台，想从地图上看全球过去一天震级 4.5 以上的地震。'
 const question='海沟附近的深震和浅震有什么区别？'
 const action='能按震源深度筛，点一个震中找回 USGS 的详情页。'
 for(const [base,suffix,minutes] of [
  [ask+question,'',30],
  [ask+'请解释一下俯冲带的浅源震与深源震有何不同？','只查一次',0],
  [ask.replace('震级 4.5','M4.5')+question,'每 15 分钟刷新',15],
  [ask.replace('震级 4.5 以上','震级不低于 4.5 级')+question,'仅手动刷新',0],
  [ask,'不要自动更新',0]
 ]){
  const raw=base+action+suffix
  const {views,note}=planningBindings(raw)
  expect(views,raw).toHaveLength(1)
  const [view]=views
  expect(view.publicData).toMatchObject({profile:'usgs-earthquakes',intervalMinutes:minutes})
  expect(JSON.parse(view.publicData.requests[0].parameters_json)).toEqual({minMagnitude:4.5,limit:100})
  expect(panelComposition(view,raw)).toEqual({rows:['map'],first:'composed',depthFilter:true})
  expect(note).toContain('仅按震源深度')
 }
 for(const restriction of ['只看海沟附近的地震。','重点筛选日本海沟附近的震中。','仅限俯冲带。','限定在半径 200 千米内。','只取一个区域。','不要用USGS。']){
  expect(planningBindings(ask+question+restriction+action).views,restriction).toEqual([])
 }
 expect(planningBindings(ask.replace('震级 4.5 以上','震级大于 4.5')+action).views).toEqual([])
 const text=ask+'不用按深度筛选，直接看 USGS 原始地图。'
 expect(panelComposition(planningBindings(text).views[0],text).depthFilter).toBeUndefined()
})

it('keeps the requested USGS window distinct from cadence and earlier calendar periods',()=>{
 const raw='用美国地质调查局（USGS）做个工作台，查看过去 7 天全球 4.5 级及以上的地震，按深度筛选，点地图上的震中核对事件时间和深度。半小时更新一次。'
 const map=period=>planningBindings(raw.replace('过去 7 天',period)).views[0]
 for(const [period,days] of [['最近 24 小时',1],['近一天',1],['近两天',2],['最近 3 天',3],['过去五日',5],
   ['最近 168 小时',7],['近一周',7],['过去一个星期',7],['滚动 7 天',7]]){
  const result=map(period)
  expect(result?.id,period).toBe('usgs-earthquakes')
  expect(result.publicData.intervalMinutes).toBe(30)
  const q=JSON.parse(result.publicData.requests[0].parameters_json)
  expect(q).toEqual({minMagnitude:4.5,limit:100,...(days>1?{days}:{})})
 }
 for(const invalid of ['上周','最近 0 天','过去 8 天','最近三四天','最近 7 个交易日','过去一周对比上周',
   '过去24小时和过去7天','过去 49 小时','过去两周','过去 7 天及 30 天','前 72 小时与前 144 小时']){
  expect(map(invalid)?.id,invalid).not.toBe('usgs-earthquakes')
 }
 for(const excluded of ['不使用美国地震局','改用中国地震台网，不要再用 USGS']){
   const alt=raw.replace('用美国地质调查局（USGS）',excluded)
   expect(planningBindings(alt).views).toEqual([])
 }
 const once=raw.replace('半小时更新一次','仅手动刷新')
 expect(planningBindings(once).views[0]?.publicData.intervalMinutes).toBe(0)
})

it('enables linked magnitude and depth groups only when the request leaves class boundaries open',()=>{
 const ask='想看近期美国地震局记录的全球 4.5 级及以上地震，把过去 7 天按震级和深度分组，重点标出浅源强震，地图与列表联动，半小时更新一次。'
 const {views,note}=planningBindings(ask)
 expect(views).toHaveLength(1)
 const [view]=views
 expect(view.publicData.intervalMinutes).toBe(30)
 expect(JSON.parse(view.publicData.requests[0].parameters_json)).toEqual({minMagnitude:4.5,limit:100,days:7})
 expect(note).toContain('按深度和震级交叉分组')
 const base={rows:['map'],first:'composed',depthFilter:true,eventGrid:true}
 expect(panelComposition(view,ask)).toEqual(base)
 expect(panelComposition(view,ask.replace('震级和深度分组，重点标出浅源强震','深度与震级交叉分组'))).toEqual(base)
 for(const alt of ['只按深度筛选','不要按震级和深度分组','不要地图，按震级和深度分组','重点标出深度小于 40 km 的浅源强震',
    '震级和深度分组，强震从 M5.6 开始','按震级和深度分组，浅源强震要求 M≥5.5','震级和深度分组，取消浅源标注']){
   const text=ask.replace('按震级和深度分组，重点标出浅源强震',alt)
   expect(panelComposition(view,text)?.eventGrid,alt).toBeUndefined()
 }
})

it('keeps USGS magnitude floors independent of declared depth bands',()=>{
 const base='USGS 最近24小时全球4.5级及以上地震，取50条，'
 const result=planningBindings(base+'看地图').views[0]
 for(const [group,recipe] of [
   ['按深度分成小于70公里、70至不足300公里、300公里及以上三组，组内看震级分布','depth: 70 300'],
   ['深度分组：<20km、20–<100km、≥100km，点组内的震级看位置','depth: 20 100'],
   ['用震源深度以35.5公里和120公里为界分层看震级','depth: 35.5 120'],
   ['按深度分组：小于50、50及以上两组，比较震级','depth: 50']
 ]){
  const text=base+group+'，点选后地图定位。'
  const {views,note}=planningBindings(text)
  expect(views[0]?.publicData).toEqual(result.publicData)
  expect(note).toContain('深度分界')
  const reading=panelComposition(views[0],text)
  expect(reading.rows).toEqual([recipe])
  expect(cleanComposition(reading.rows)).toEqual(reading.rows)
 }
 for(const text of ['按深度分组：小于20、30至不足80、80及以上','按深度分组：小于20、20至不足80、50及以上',
  '按深度分组：小于20米、20米及以上','按深度分成小于70、70以上两组','无需按深度分成小于70、70及以上两组']){
  expect(panelComposition(result,base+text+'，看地图')?.rows[0]).not.toMatch(/^depth/u)
 }
 for(const recipe of ['depth','depth: null','depth: -2','depth: 2.0001','depth: 12 10','depth: 1 2 2','depth: 1 2 3 4 5','depth: 1 1001'])
  expect(cleanComposition([recipe])).toBeUndefined()
})

it('requires a named price basis, a time policy and a fresh source lookup before binding',()=>{
 const subject='搭一张腾讯行情看板，美的集团、格力电器、海尔智家，'
 const move='最新价相对今开涨得多的排在最前面'
 for(const request of [subject+move+'，每分钟更新',subject+'最新价相对上个交易日收盘价涨多少百分比',subject+'最新价相对昨日收盘价的百分比，手动刷新',
  subject+'比较股价较盘中最高价的回撤幅度，每隔五分钟更新',subject+'按（最新价÷今日开盘价−1）×100% 排列']){
  expect(priceComparison(request)?.hint,request).toContain('tencent-quotes')
  expect(workbenchBindings(request),request).toEqual([])
 }
 for(const rest of ['最新价涨幅','开盘和昨收都要','最新价相对今开的价差多少元','开盘后的分时历史',
  move+'，明天',move+'，上个交易日',move+'，交易量和换手率也要',move+'，上周的',move+'，别按今开',move+'，早上9:30的价格',move+'，盘中走势',
  '最新价不要相对今开算涨幅','最新价相对开盘和昨收的涨跌幅','按开盘价÷现价和现价÷开盘价的百分比',move+'，每秒更新',move+'，不要使用腾讯',move+'，使用同花顺',
  '最新价对比昨日收盘价和最新价对比今开涨幅','最新价相对今开多少倍','股价相对今开涨幅和成交量']){
  expect(priceComparison(subject+rest),rest).toBeUndefined()
 }
 expect(cleanComposition(['ratio: 2/3 change'])).toEqual(['ratio: 2/3 change'])
 expect(cleanComposition(['ratio: 3/3 change'])).toBeUndefined()
 const p={type:'market',publicData:{profile:'equity-prices'}}
 for(const [dir,order] of [
  ['哪个跌得最多',' asc'],['按涨跌幅升序排',' asc'],['跌幅最大排在前面',' asc'],['回撤最深的是谁',' asc'],
  ['变化率从低到高',' asc'],['按涨跌幅从高到低排',''],['谁涨得多',''],['先看涨跌幅最大的',''],
  ['不按跌幅最大排序',''],['看涨幅最大和跌幅最大的两头','']
 ]){
   const text=subject+'最新价相对今开的涨跌幅，'+dir
   const token='ratio: 2/3 change'+order
   expect(panelComposition(p,text)?.rows,dir).toEqual([token])
   expect(cleanComposition([token])).toEqual([token])
 }
 for(const invalid of ['ratio: 2/3 100 asc','ratio: 2/3 asc','ratio: 2/3 change asc asc','ratio: 2/3 change low']){
   expect(cleanComposition([invalid])).toBeUndefined()
 }
})

it('binds explicit project pairs without inferring registry identities from repo slugs or list order',()=>{
 const a='在研究里比较 GitHub Star 排名与 npm 最近七天下载量的排名，'
 const input='apache/echarts 对应 echarts、d3/d3 对应 d3、chartjs/Chart.js 对应 chart.js'
 const {views,note}=planningBindings(a+input+'。每天更新。')
 expect(views).toHaveLength(1)
 const v=views[0]
 expect(v.id).toBe('repository-packages')
 expect(note).toContain('反序')
 expect(v.publicData.intervalMinutes).toBe(1440)
 expect(v.publicData.requests.map(r=>JSON.parse(r.parameters_json))).toEqual([
  {repo:'apache/echarts'},{package:'echarts',period:'last-week'},
  {repo:'d3/d3'},{package:'d3',period:'last-week'},
  {repo:'chartjs/Chart.js'},{package:'chart.js',period:'last-week'}
 ])
 expect(validatePublicDataPanel(v.publicData,'market')).toEqual(v.publicData)
 expect(panelComposition(v,a+input)?.rows).toEqual(['order'])
 const list=input.split('、').map(p=>p.replace('对应','↔'))
 const end='：Stars 排名与 npm 最近7天下载量排名对照'
 const card=title=>expandWorkbenchBindings({title:'图表库选型',panels:[{binding:v.id,title}]},a+input+'。每天更新。').panels[0]
 const label=list.join(' · ')+end
 for(const full of [label,list.toReversed().join('、')+end,input+end]){
  expect(full.length).toBeGreaterThan(80)
  expect(card(full).title).toBe('3 组项目'+end)
  expect(card(full).prompt).toContain(full)
  expect(card(full).publicData).toEqual(v.publicData)
 }
 for(const keep of ['排名反转',label.replace('↔ echarts','↔ chart.js').replace('↔ chart.js：','↔ echarts：'),
    label.replace('d3/d3','D3/d3'),label.replace('d3/d3 ↔ d3',list[0]),label.replace('·','vs'),
    'vega/vega ↔ vega · '+label,label.replace('：','、vega：'),label.replace('↔','/')]){
  expect(card(keep).title).toBe(keep)
 }
 const s='看 GitHub 星标和 npm 近30天的下载量有没有反转。vercel/next.js → next，babel/babel ↔ @babel/core。仅手动刷新。'
 const other=planningBindings(s).views[0]?.publicData
 expect(other?.intervalMinutes).toBe(0)
 expect(other?.requests.map(r=>JSON.parse(r.parameters_json))).toEqual([
  {repo:'vercel/next.js'},{package:'next',period:'last-month'},
  {repo:'babel/babel'},{package:'@babel/core',period:'last-month'}
 ])
 for(const rest of [
  'apache/echarts、d3/d3 和 echarts、d3',
  'apache/echarts 对应 echarts，d3/d3',
  input+'、vega/vega',input+'，还要看 vega',input+' 和 @babel/core',
  input+'，加上其他热门项目',input+'，再查 Forks',input+' 再查过去三十天',input+'。每天早上8点刷新',
  input+'，GitHub 每15分钟检查，npm 每天更新',input+' 要两张单独的表',
  input+'、apache/ECharts → vega',input+'、vega/vega → echarts',input+'，不看 d3'
 ])expect(planningBindings(a+rest).views,rest).toEqual([])
 const r=v.publicData.requests
 expect(()=>checkProjectComparison([v],a+input+'。每日更新。')).not.toThrow()
 expect(()=>checkProjectComparison([v],a+input+'。只取一次。')).toThrow()
 expect(()=>checkProjectComparison([v],a+'看一下有哪些库')).toThrow()
 const requests=[r[0],r[3],r[2],r[1],...r.slice(4)]
 expect(()=>checkProjectComparison([{...v.publicData,requests}],a+input+'。每日更新。')).toThrow()
 for(const requests of [r.slice(0,2),r.slice(1),[r[0],r[2],r[1],r[3]],r.concat(other.requests),r.concat(r)]){
  expect(()=>validatePublicDataPanel({...v.publicData,requests},'market')).toThrow()
 }
})

it('keeps the annual detail inside a requested single trend only when it has the same source and no independent use',()=>{
 const request='请按世界银行的年度失业率复盘西班牙 1996 到 2024 年。用一幅图标出最高和最低的年份，能挑选区间，不自动刷新。'
 const chart={type:'chart',binding:'world-bank-trend',title:'西班牙失业率走势与高低点',compose:['turn','focus'],layout:'wide'}
 const table={type:'table',binding:'world-bank-table',title:'西班牙失业率年度明细',size:'medium'}
 const offer=(text,panels=[chart,table],extra={})=>expandWorkbenchBindings({dataMode:'source',title:'失业率回顾',panels,...extra},text).panels
 for(const panels of [[chart,table],[table,chart]]){
  const result=offer(request,panels)
  expect(result).toHaveLength(1)
  expect(result[0]).toMatchObject({type:'chart',publicData:{profile:'world-bank-trend'},compose:chart.compose})
 }
 for(const tail of ['另附一张明细表','另外再给我一份表格','单独保留原表','对照图，原表放右侧','附上年度数据表','顺便导出原表'])
  expect(offer(request+tail)).toHaveLength(2)
 expect(offer(request,[chart,{...table,compose:['rank: name value']}])).toHaveLength(2)
 expect(offer(request,[chart,{...table,title:'指标差距明细'}])).toHaveLength(2)
 expect(offer(request,undefined,{tabs:[{title:'图和表',panels:[0,1]}]})).toHaveLength(2)
})

it('locates high and low years in one published series unless a standalone table is required',()=>{
 const raw='世界银行 CPI 年通胀率，找日本 1995 到 2024 年通胀的低点和高点。直接定位到对应年份，留一个能逐年看的走势和原数。'
 const {views,note}=planningBindings(raw)
 expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
 expect(note).toContain('turn')
 for(const end of ['单独再给一张表','另附明细表','求平均值并说明','分成两张卡'])expect(planningBindings(raw+end).views).toHaveLength(2)
})

it('tells the planner the supported type and fields without echoing arbitrary values',()=>{
 const profile='ecb-cny-comparison'
 expect(()=>validatePublicDataPanel({profile},'table')).toThrow(/type="chart".*原始汇率/u)
 expect(()=>validatePublicDataPanel({profile,dimensions:[]},'chart')).toThrow(/publicData\.dimensions/u)
 expect(()=>validatePublicDataPanel({profile,'<script>':42},'chart')).toThrow(/不支持额外字段/u)
})

it('links an encoding for magnitude and the selected-day rank without requiring a chart name',()=>{
 const raw='欧洲央行参考汇率，近两周的美元、欧元、英镑兑人民币，每天更新。逐日对比相对期初涨跌幅，颜色显示变动大小，点日期看排名和当日原数。'
 const views=planningBindings(raw).views
 const view=views.find(p=>p.id==='ecb-cny-comparison')
 expect(view).toBeDefined()
 const offered={...view,compose:['heat','focus','lead']}
 expect(panelComposition(offered,raw,views)?.rows).toEqual(['heat','rank: name value bar'])
 expect(panelComposition({...view,compose:['trace']},raw.replace('颜色显示','不要用颜色显示'),views)?.rows).toEqual(['trace'])
})

it('retains an explicitly fixed anchor when brushing a rolling reference period',()=>{
 const raw='按欧洲央行参考汇率追踪最近一个月的美元、英镑、欧元兑人民币。把每种货币相对起点的涨跌幅用逐日深浅颜色排起来，能拖选一段时间再看每天的排名和原始汇率。基准日不要随拖动变动。每天更新。'
 const views=planningBindings(raw).views
 const chart=views.find(v=>v.id==='ecb-cny-comparison')
 expect(chart.publicData).toMatchObject({window:'1m'})
 expect(panelComposition(chart,raw,views)).toMatchObject({rows:['heat','rank: name value bar'],brush:true})
 for(const changed of ['基准日为月中','基准日随拖动改变','基准日不要随拖动变动。不要欧元','基准日改为第一天之后两天'])
  expect(ids(raw.replace('基准日不要随拖动变动',changed))).toEqual([])
})

it('separates a forecast horizon before the place from a later hourly cadence and binds only compatible fields',()=>{
 const text='做一个和出行有关的工作台，用 MET Norway 的预报看接下来 24 小时广州（23.1291,113.2644）、深圳（22.5431,114.0579）的气温和风速。按北京时间，想自己拖选一段时间，挑出深圳气温高于广州而且深圳风速不超过 4 米每秒的时段。一小时刷新一次。'
 const views=planningBindings(text).views
 const [weather]=views
 const {publicData}=weather
 expect(publicData).toMatchObject({locations:['广州','深圳'],intervalMinutes:60,timeZone:'Asia/Shanghai'})
 expect(publicData.requests.map(r=>JSON.parse(r.parameters_json).limit)).toEqual([24,24])
 const plan=panelComposition(weather,text,views)
 expect(plan).toMatchObject({rows:['where'],brush:true,rules:{join:'all',rows:[
  {a:['气温','°C','深圳'],op:'gt',b:['气温','°C','广州']},
  {a:['风速','m/s','深圳'],op:'lte',b:4},
 ]}})
 for(const target of ['广州风速','广州湾','广州的风速','广州北部','广州少量']){
  expect(conditionIntent(publicData,text.replace('高于广州','高于'+target)),target).toBeUndefined()
 }
 expect(ids(text.replace('一小时刷新一次','五分钟刷新一次'))).toEqual([])
 expect(ids(text.replace('一小时刷新一次','每秒更新一次'))).toEqual([])
 expect(ids(text.replace('小时广州','小时东莞和广州'))).toEqual([])
})

it('understands a draggable time window without changing the source dates or refresh interval',()=>{
 const q='世界银行2016到2024年中国、美国、日本实际GDP年增速。'
 const trend=text=>planningBindings(q+text).views.find(v=>v.id==='world-bank-trend')
 const baseline=trend('')
 for(const action of ['希望能自己调区间','让人自由选日期范围','想用鼠标拖选几年来看',
   '帮我做个自选时段','我想拖动起止点','日期范围可切换','可以任意挑两年','interactive range selector']){
  const view=trend(action)
  expect(view?.publicData,action).toEqual(baseline.publicData)
  const panel={type:view.type,publicData:view.publicData,title:'增速',compose:['heat','pair']}
  expect(panelComposition(panel,q+action)).toMatchObject({brush:true,rows:panel.compose,first:'composed'})
  expect(planningBindings(q+action).note).toContain('拖选')
  expect(panelComposition(panel,q+action+'，优先看原图').first).toBe('original')
 }
 const plain={type:baseline.type,publicData:baseline.publicData,title:'年增长率',compose:['trace']}
 for(const no of ['按固定区间回顾','我要每年都能选来查','不用拖选一段时间','不要自选区间，留原图',
   '要可以拖动窗口大小','我想自己调整图的位置','能切换参照对象','能不能每天更新']){
  expect(panelComposition(plain,q+no)?.brush,no).toBeUndefined()
 }
 const met='用 MET Norway 比较广州(23.1291,113.2644)和深圳(22.5431,114.0579)未来24小时气温和风速，北京时间，每小时更新'
 const weather=planningBindings(met).views[0]
 const changed=planningBindings(met+'，区间可调整').views[0]
 expect(changed.publicData).toEqual(weather.publicData)
 expect(changed.publicData.intervalMinutes).toBe(60)
 expect(panelComposition(changed,met+'，区间可调整').brush).toBe(true)
})

it('separates the observed USGS query floor from a later view threshold',()=>{
 for(const floor of ['全球≥3级地震','全球震级不低于3.0的地震','全球M>=3级地震']){
  const text='用 USGS 最近24小时'+floor+'做工作台，最近50条。地图标出深度低于30公里的事件，每30分钟更新。'
  const [view]=planningBindings(text).views
  const query=view?.publicData
  expect(query?.profile,floor).toBe('usgs-earthquakes')
  expect(conditionIntent(query,text)?.rows).toEqual([{a:['深度','km',''],op:'lt',b:30}])
  expect(conditionIntent(query,text.replace('3','4'))).toBeUndefined()
  expect(conditionIntent(query,text.replace('。地图','或地图'))).toBeUndefined()
  expect(conditionIntent(query,text.replace('公里','英里'))).toBeUndefined()
 }
})

it('grounds editable conditions only in explicit predicates with verified labels and units',()=>{
 const topic='世界银行 2016 到 2024 年中国、美国、日本实际 GDP 年增速，标出'
 const parse=text=>{
  const {views}=planningBindings(text)
  return views.flatMap(v=>conditionIntent(v.publicData,text)??[])
 }
 const cn=['','%','中国'],us=['','%','美国'],jp=['','%','日本']
 expect(parse(topic+'中国高于美国且日本低于0%的年份')).toEqual([{join:'all',rows:[
  {a:cn,op:'gt',b:us},{a:jp,op:'lt',b:0}
 ]}])
 expect(parse(topic+'美国低于中国或不高于日本的年份')).toEqual([{join:'any',rows:[
  {a:us,op:'lt',b:cn},{a:us,op:'lte',b:jp}
 ]}])
 for(const term of ['中国高于日本且日本低于0%或日本高于美国','中国和日本高于美国','美国高于美国',
  '中国高于美国1个百分点','例如中国高于日本','日本低于0.02','日本低于0%但高于京都']){
  expect(parse(topic+term+'的年份'),term).toEqual([])
 }
 const study='用 GitHub 比较 ggml-org/whisper.cpp、k2-fsa/sherpa-onnx，找出 Stars 超过1万且 Forks 不低于1,000 的项目，每天更新'
 const [view]=planningBindings(study).views
 expect(conditionIntent(view.publicData,study).rows.map(r=>[r.op,r.b])).toEqual([['gt',10000],['gte',1000]])
 for(const limit of ['1,0','1,0000','1.5万次','1000km','1.0.2']){
  expect(conditionIntent(view.publicData,study.replace('1,000',limit))).toBeUndefined()
 }
 expect(cleanRules({join:'all',rows:[{a:cn,op:'gt',b:['','美元','日本']}]})).toBeUndefined()
 expect(cleanRules({join:'all',rows:[{a:cn,op:'gt',b:Infinity}]})).toBeUndefined()
 expect(cleanRules({join:'all',rows:[{a:cn,op:'gt',b:'100'}]})).toBeUndefined()
 expect(cleanRules({join:'all',rows:[{a:cn,op:'==',b:jp}]})).toBeUndefined()
})

it('only proposes comparisons available for the requested series and period',()=>{
  const advice=text=>bindingPlanningContext({},[],workbenchBindings(text)).system
  const one=advice('按世界银行 CPI 年通胀率，找日本 1995 到 2024 年通胀的低点和高点')
  expect(one).toContain('focus')
  expect(one).toContain('turn')
  expect(one).not.toMatch(/\b(?:rank|pair|lead|gap|matrix|scatter)\b|例如/u)
  const three=advice('世界银行 2009–2024 年英国、德国、法国实际 GDP 年增速，比较高低互换与原数')
  expect(three).toMatch(/trace.*pair/u)
  expect(three).not.toMatch(/matrix|scatter|bins|例如/u)
  const fx=advice('按欧洲央行参考汇率追踪美元、英镑、欧元兑人民币的表现，比较最近一个月各自变化')
  expect(fx).toContain('相对期初变化')
  expect(fx).not.toMatch(/ spark change|matrix|bins/u)
  const spot=advice('持续看 BTC、SOL 的美元价格和近 7 天走势')
  expect(spot).toContain('matrix')
  expect(spot).not.toMatch(/turn|focus|lead \||pair |例如/u)
})

it('explains native checks separately from the candle interval',()=>{
  const menu=workbenchBindings('持续看 BTC、SOL 的美元价格和近 7 天走势')
  const {system}=bindingPlanningContext({},[],menu)
  expect(system).toMatch(/coin-picker.*近 7 天日K线及成交量.*看板可见时每 1 分钟检查/u)
  expect(system).toContain('不另加来源说明')
})
