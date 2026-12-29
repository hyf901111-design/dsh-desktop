import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'
import {preserveWorkbenchRefreshPreference} from '../packages/dsh-research-task-runtime/component-refresh-policy.js'
import {worldBankHistory} from '../packages/dsh-research-task-runtime/workbench-world-bank.js'
import {annualSpreads} from '../packages/dsh-research-task-runtime/annual-spreads.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {journalWindow} from '../packages/dsh-research-task-runtime/workbench-journals.js'
import {
 expandWorkbenchBindings,initialAnnualContext,journalDiscoveryContext,continuePublicBindings,planningBindings,verifiedBindingChoice,bindingPlanningContext
} from '../packages/dsh-research-task-runtime/workbench-bindings.js'

// Unedited submissions and source receipts stay on the machine that ran
// the private board. Don't substitute a generated series or a fake tool.
function readReceipt(file){
 const {events,request,schemas,submitted}=JSON.parse(readFileSync(file,'utf8'))
 const messageId=events.find(e=>e.type==='user/message').data.id
 const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=schemas.find(t=>t.name==='public_data_query')
 const expand=(value=submitted)=>({...expandWorkbenchBindings(value,request,observed,reader),originalRequest:request})
 return {submitted,request,observed,reader,schemas,events,expand}
}
// One small local model returned a financial quote configuration for an
// explicit USGS request. Read the actual failed submission and the same
// client's tool directory, without manufacturing prices or event rows.
const independentDaily=process.env.EWORK_VERIFY_INDEPENDENT_DAILY
it.runIf(independentDaily)('keeps both independent daily series on the requested board, with no duplicate snapshots',async()=>{
 const {request:raw,schemas}=JSON.parse(readFileSync(independentDaily,'utf8'))
 const {initialDailyPairContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const context=text=>initialDailyPairContext({},schemas,text,planningBindings(text).views)
 const expected=['treasury-curve','ecb-cny-comparison']
 expect(planningBindings(raw).views.map(o=>o.id)).toEqual(expected)
 const offer=context(raw)
 expect(offer.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const next=JSON.parse(offer.system.split('\n').at(-1))
 expect(next.panels.map(p=>p.binding)).toEqual(expected)
 expect(next.panels.map(p=>p.type)).toEqual(['market','chart'])
 const {panels}=expandWorkbenchBindings(next,raw)
 expect(panels.map(p=>p.publicData.profile)).toEqual(expected)
 expect(panels[0].publicData.intervalMinutes).toBe(1440)
 expect(panels[1].publicData.amounts).toEqual([{currency:'USD',amount:100},{currency:'EUR',amount:100}])
 expect(panels[1].publicData.window).toBe('1m')
 expect(()=>expandWorkbenchBindings({...next,panels:next.panels.slice(0,1)},raw)).toThrow()
 const create=next.panels
 expect(()=>expandWorkbenchBindings({...next,panels:[create[0],create[0]]},raw)).toThrow()
 expect(()=>expandWorkbenchBindings({...next,panels:[...create].reverse()},raw)).toThrow()
 const blocks=raw.split('。')
 const reversed=[blocks[0],blocks[2].replace('下面','上面'),blocks[1].replace('上面','下面'),...blocks.slice(3)].join('。')
 const swap=JSON.parse(context(reversed).system.split('\n').at(-1))
 expect(swap.panels.map(p=>p.binding)).toEqual([...expected].reverse())
 expect(expandWorkbenchBindings(swap,reversed).panels.map(p=>p.type)).toEqual(['chart','market'])
 for(const change of ['改成周更','一次性快照','每个工作日更新','每天早上八点自动同步','上面每天更新，下面这次不再刷新',
    '固定到昨天','每天同步，额外导出文件','每天同步，联动筛选','每天同步，另查昨天的黄金报价']){
  const text=raw.replace('每天同步',change)
  expect(context(text),text).toBeUndefined()
 }
 for(const [before,after]of [
  ['上面是','上面不要用'],['最近两个公布日','最近三个公布日'],['10 年减 2 年','2 年减 10 年'],
  ['每日参考汇率','每小时即期牌价'],['100 美元','可调整金额的美元'],['按第一天比较','按昨天比较'],
  ['按第一天比较','不按第一天比较'],['按第一天比较','按昨天的收盘价比较'],
  ['下面用','下面不用'],['下面用','下面再用美联储和'],['独立','需要相关性分析'],['独立','合并成同一张图'],
  ['下面用','下面在新的页签用'],['跟进海外','导入附件跟进海外']
 ]){
  const text=raw.replace(before,after)
  expect(text).not.toBe(raw)
  expect(context(text),text).toBeUndefined()
 }
})

const eventHandoff=process.env.EWORK_VERIFY_EVENT_HANDOFF
it.runIf(eventHandoff)('keeps a USGS catalogue out of quote widgets and recovers one authorized global map',async()=>{
 const {request,submitted}=JSON.parse(readFileSync(eventHandoff,'utf8'))
 const {schemas}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_EVENT_MENU,'utf8'))
 const {catalogueMapPlan}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
 const args={...submitted,originalRequest:request,requestId:'observed-event'}
 // The generic fallback used to schedule a table that could never
 // resolve these options. Reject the full submission before any child.
 expect(()=>validateWorkbench(args)).toThrow(/USGS/)
 const plan=catalogueMapPlan(args,schemas)
 expect(plan?.panels).toEqual([{type:'market',title:submitted.panels[0].title,binding:'usgs-earthquakes',layout:'wide'}])
 const ready=validateWorkbench(expandWorkbenchBindings(plan,request,[]))
 expect(ready.panels).toHaveLength(1)
 const [panel]=ready.panels
 expect(panel.publicData).toMatchObject({profile:'usgs-earthquakes',intervalMinutes:15})
 expect(panel.publicData.requests.map(r=>JSON.parse(r.parameters_json))).toEqual([{limit:50,minMagnitude:4.5}])
 expect(panelComposition({...panel,id:panel.publicData.profile},request)).toMatchObject({rows:['map'],depthCeiling:70,depthExclusive:true})
 for(const tool of ['public_data_query','research_workbench_create','research_workbench_source_catalog'])
  expect(catalogueMapPlan(args,schemas.filter(t=>t.name!==tool))).toBeUndefined()
 const [card]=args.panels
 for(const overrides of [
  {originalRequest:request+'日本周边。'},{originalRequest:request+'请再生成一张地图。'},
  {originalRequest:request+'还要有在美上市公司的股价。'}, {originalRequest:request.replace('15 分钟','30 分钟')},
  {title:'日本地震看板'},{panels:[{...card,title:'美国地震地图'}]},
  {panels:[card,card]}, {panels:[{...card,prompt:'另外分析成交量'}]},
  ...['code','name','market'].map(k=>{
   const {options}=card.library,[s]=options.symbols
   return {panels:[{...card,library:{...card.library,options:{...options,symbols:[{...s,[k]:[s[k]]}]}}}]}
  }),
  {panels:[{...card,library:{...card.library,options:{...card.library.options,indicators:['MA']}}}]},
  {panels:[{...card,library:{...card.library,options:{...card.library.options,symbols:[]}}}]},
  {links:[]},{tabs:[]},{generationMode:'deferred'}
 ])expect(catalogueMapPlan({...args,...overrides},schemas)).toBeUndefined()
})

const annual=process.env.EWORK_VERIFY_ANNUAL_HANDOFF
it.runIf(annual)('keeps the complete reported annual commentary with three bound panels and never starts a child for prose',()=>{
 const {submitted,request,observed,expand}=readReceipt(annual)
 expect(observed).toHaveLength(1)
 const index=submitted.panels.findIndex(p=>p.type==='markdown')
 const source=submitted.panels[index]
 const text=source.content.text
 const input=preserveWorkbenchRefreshPreference(expand(),request)
 const plan=validateWorkbench(input,{recoverPreparedArtifacts:true})
 expect(plan.panels.filter(p=>p.publicData)).toHaveLength(3)
 expect(plan.panels[index].artifact).toMatchObject({type:'markdown',content:text})
 expect(plan.panels[index].prompt).toContain(source.title)
 expect(plan.panels[index].prompt).not.toContain('undefined')
 const {content,...empty}=source
 const withoutBody=preserveWorkbenchRefreshPreference({...input,panels:[empty]},request)
 expect(()=>validateWorkbench(withoutBody)).toThrow(/prompt/u)
 expect(text.match(/^\|\s*20\d{2}\s*\|/gmu)).toHaveLength(13)
 const compile=content=>validateWorkbench({...input,panels:input.panels.map((p,i)=>i===index?{...p,content}:p)}).panels[index].artifact
 for(const alias of ['body','markdown','text'])expect(compile({[alias]:text}).content).toBe(text)
 for(const other of ['body','markdown','rows','metrics','visualization','unrecognized']){
  expect(()=>compile({text,[other]:text})).toThrow()
 }
 expect(()=>compile({text:'  '})).toThrow()
})

it.runIf(annual)('offers one closed-year index calendar with a source escape for unsupported requests',()=>{
 const {schemas,reader,submitted}=readReceipt(annual)
 const initial=raw=>initialAnnualContext({},schemas,raw,planningBindings(raw).views)
 const raw='做一个研究看板，比较中证500、沪深300和上证指数在2024年后六个月的月度涨跌幅，点月份核对上个月和当月的收盘点数。只看2024年。'
 const context=initial(raw)
 expect(context?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const proposal=JSON.parse(context.system.split('\n').at(-1))
 const args=expandWorkbenchBindings({...proposal,requestId:submitted.requestId},raw,[],reader)
 const {panels}=validateWorkbench({...args,originalRequest:raw})
 expect(panels).toHaveLength(1)
 const [p]=panels
 expect(p.publicData).toMatchObject({profile:'index-monthly-returns',monthRange:[7,12],intervalMinutes:0})
 expect(p.publicData.requests.map(r=>JSON.parse(r.parameters_json).symbol)).toEqual(['sh000905','sh000300','sh000001'])
 expect(panelComposition(p,raw,panels)).toMatchObject({rows:['heat'],first:'composed'})
 expect(panelComposition({...p,compose:['pair']},raw)?.rows).toEqual(['pair'])
 for(const part of ['另放一张原始数据表','还要恒生科技','每分钟刷新实时行情','附上季度复盘','解释上涨原因','用折线图','对比超额收益','加一张估值分布','点位用人民币','查换手率']){
   expect(initial(raw+part),part).toBeUndefined()
 }
 for(const part of ['2024年1月至4月','2024年上半年','2024年前九个月','2024年12个月']){
   expect(initial(raw.replace('2024年后六个月',part))?.tools).toHaveLength(2)
 }
})

it.runIf(annual)('offers a bounded annual comparison without requiring a catalogue or copied numbers',()=>{
 const {request,schemas,observed,reader,submitted}=readReceipt(annual)
 const initial=raw=>initialAnnualContext({},schemas,raw,planningBindings(raw).views)
 const context=initial(request)
 expect(context?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const proposal=JSON.parse(context.system.split('\n').at(-1))
 const accepted=expandWorkbenchBindings({...proposal,requestId:submitted.requestId},request,[],reader)
 const {panels}=validateWorkbench({...accepted,originalRequest:request})
 expect(panels.map(p=>p.publicData.profile)).toEqual(['world-bank-trend','world-bank-gap','world-bank-table'])
 const parameters=JSON.parse(observed[0].args.parameters_json)
 const result=panels.map(p=>{
  const {requests,profile,intervalMinutes}=p.publicData
  expect(intervalMinutes).toBe(0)
  expect(requests).toHaveLength(1)
  expect(JSON.parse(requests[0].parameters_json)).toEqual(parameters)
  const view=profile.replace('world-bank-','')
  return worldBankHistory(p.title,view,parameters,observed[0].response).data
 })
 const [trend,,table]=result
 expect(table.rows.length).toBe(parameters.end-parameters.start+1)
 expect(trend.series.map(s=>s.values)).toEqual(table.columns.slice(1).map((_,i)=>table.rows.map(r=>r[i+1])))
 const spread=annualSpreads({ticks:trend.labels,series:trend.series})
 expect(spread.high[0].year).toBe('2013')
 expect(spread.high[0].v).toBeCloseTo(20.778,6)
 expect(panelComposition(panels[1],request,panels)).toMatchObject({first:'composed',rows:['gap']})
 expect(panelComposition(panels[0],request,panels).rows.join(' ')).toContain('rank:')
 for(const clause of ['要求每周更新','只要青年失业率','另列出两两差值','要一个散点图','顺便做预测','单独分析原因','请导出原始文件','还要一个国家分组','请分两个页签']){
  expect(initial(request+clause),clause).toBeUndefined()
 }
})

const nativeTurns=process.env.EWORK_VERIFY_PUBLIC_TURNS
it.runIf(nativeTurns)('recovers only an empty public planning step after fully accounted catalogues or preflight rejection',async()=>{
 const {workbenchCreationRequest,emptyPublicStep}=await import('../packages/dsh-research-task-runtime/workbench-execution-policy.js')
 const files=JSON.parse(nativeTurns)
 const outcomes=[]
 for(const file of files){
  const events=JSON.parse(readFileSync(file,'utf8'))
  const human=workbenchCreationRequest({events})
  expect(human?.researchComposer).toBe(true)
  const start=events.find(e=>e.type==='turn/start').data.turn
  const check=(past,turn=start,id=human.messageId)=>emptyPublicStep(past,turn,id)
  // All incomplete prefixes are negative controls, including a submitted
  // creation without a result, and an empty message before step/end.
  for(let i=0;i<events.length;i++)expect(check(events.slice(0,i)),file+' '+i).toBeUndefined()
  expect(check(events,start+1)).toBeUndefined()
  expect(check(events,start,'')).toBeUndefined()
  const last=check(events)
  outcomes.push(last)
  if(!last)continue
  expect(last).toBe(events.at(-1).data.step)
  for(const [i,e]of events.entries()){
   if(!['assistant/message','assistant/chunk','tool/result','tool/call','step/start','step/end','user/message'].includes(e.type))continue
   expect(check(events.filter((_,j)=>j!==i)),e.type+' '+i).toBeUndefined()
  }
 }
 expect(outcomes).toEqual([2,3,undefined,undefined,undefined])
})

const metBrief=process.env.EWORK_MET_BRIEF
it.runIf(metBrief)('submits the two real sites and the evolving rain window as one covered observation',async()=>{
 const {request,schemas}=JSON.parse(readFileSync(metBrief,'utf8'))
 const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const offer=text=>initialObservationContext({},schemas,text,planningBindings(text).views)
 const brief=offer(request)
 expect(brief.system).toContain('重叠')
 const args=JSON.parse(brief.system.split('\n').find(s=>s.startsWith('{"title":')))
 expect(args.panels).toEqual([{binding:'met-hourly',type:'market',title:expect.stringContaining('降水'),layout:'wide'}])
 const plan=validateWorkbench(expandWorkbenchBindings({...args,originalRequest:request,requestId:'met-board'},request,[]))
 expect(plan.panels[0].publicData.locations).toEqual(['广州','深圳'])
 expect(plan.panels[0].publicData.intervalMinutes).toBe(60)
 expect(panelComposition(plan.panels[0],request).rules.rows.map(r=>[r.a[2],r.op,r.b])).toEqual([['广州','lt',.5],['深圳','lt',.5]])
 for(const more of ['请存档所有版本','保留历次预报供回看','把每次预报都留着','给出实际观测和预报对照','另外做一个小时气温图','导出预约行程']){
  expect(offer(request+more+'。'),more).toBeUndefined()
 }
})

const metPrior=process.env.EWORK_MET_PRIOR
const metNext=process.env.EWORK_MET_REFRESH
it.runIf(metPrior&&metNext)('compares only published overlapping rain slots from two measured MET responses',async()=>{
 const {nextMeasurement}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
 const {rainChanges}=await import('../packages/dsh-research-task-runtime/rain-schedule.js')
 const {acceptArtifactOutput}=await import('../packages/dsh-research-task-runtime/artifact-output.js')
 const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const {readTemplateModel}=await import('../packages/dsh-research-task-runtime/component-template-registry.js')
 const earlier=JSON.parse(readFileSync(metPrior,'utf8'))
 const {prompt,results,pc,data,recipe}=JSON.parse(readFileSync(metNext,'utf8'))
 const prior=Object.values(earlier.plan.publicResults)[0].model.data
 expect(prompt).toBe(earlier.prompt)
 expect(recipe.intervalMinutes).toBe(60)
 expect(results.map(r=>r.data.dataTime)).toEqual(data.exploration.published)
 expect(data.rows).toHaveLength(24)
 for(const [i,row]of data.rows.entries()){
  const observations=results.map(r=>r.data.records[i])
  for(const record of observations)expect(Date.parse(record.time)).toBe(Date.parse(row[0].replace(' ','T')+'+08:00'))
  expect(row.slice(1)).toEqual(observations.map(r=>r.precipitation_1h??'缺测'))
 }
 const fresh=nextMeasurement(prior,data)
 expect(fresh.exploration.previousRain).toEqual({published:prior.exploration.published,rows:prior.rows})
 expect(data.exploration.previousRain).toBeUndefined()
 const output=composeOutput(acceptArtifactOutput(JSON.stringify(fresh)),pc)
 const measured=readTemplateModel(JSON.parse(output)).data
 expect(measured.exploration).toEqual(fresh.exploration)
 const sites=pc.rules.rows.map(r=>r.a[2]),{op,b}=pc.rules.rows[0]
 const report=d=>rainChanges(d,sites,op,b,d.rows.map(r=>r[0]))
 const shared=data.rows.filter(row=>prior.rows.some(old=>old[0]===row[0]))
 expect(shared.length).toBeGreaterThan(0)
 expect(shared.length).toBeLessThan(data.rows.length)
 expect(report(data)).toBeUndefined()
 const change=report(measured)
 expect(change.overlap).toBe(shared.length)
 expect(change.period.map(i=>data.rows[i][0])).toEqual(shared.map(r=>r[0]))
 const pass=row=>row.slice(1).every(value=>Number.isFinite(value)&&value<b)
 expect(change.gained).toEqual(change.period.filter(i=>pass(data.rows[i])&&!pass(prior.rows.find(r=>r[0]===data.rows[i][0]))))
 expect(change.lost).toEqual(change.period.filter(i=>!pass(data.rows[i])&&pass(prior.rows.find(r=>r[0]===data.rows[i][0]))))
 expect(report(nextMeasurement(measured,data))).toEqual(change)
 expect(report(nextMeasurement(data,data))).toBeUndefined()
 expect(()=>nextMeasurement(data,prior)).toThrow(/预报发布较早/)
 expect(rainChanges(measured,sites,'gt',b,data.rows.map(r=>r[0]))).toBeUndefined()
})

const referenceDelivery=process.env.EWORK_VERIFY_ECB_DAILY
it.runIf(referenceDelivery)('reconciles every date, cross-rate and relative return with the observed ECB feed',()=>{
 const {plan,recipe,data,results}=JSON.parse(readFileSync(referenceDelivery,'utf8'))
 expect(plan.dataMode).not.toBe('simulated')
 expect(recipe.intervalMinutes).toBe(1440)
 const currencies=plan.panels[0].publicData.amounts
 const fixings=new Map()
 for(const {data:source} of results){
  expect(new URL(source.sourceUrl).hostname).toBe('www.ecb.europa.eu')
  expect(source.sourceId).toBe('ecb-fx')
  for(const {time,currency,value,base} of source.records){
   expect(base).toBe('EUR')
   expect(value).toBeGreaterThan(0)
   fixings.set(time+currency,value)
  }
 }
 expect(data.labels.length).toBeGreaterThan(10)
 expect(data.labels).toEqual([...new Set(data.detailRows.map(r=>r[0]))].sort())
 expect(data.asOf).toBe(data.labels.at(-1))
 const n=currencies.length
 expect(data.series.map(s=>s.name)).toEqual(currencies.map(c=>c.currency+'/CNY'))
 const yuan=(date,i)=>currencies[i].amount*fixings.get(date+'CNY')/fixings.get(date+currencies[i].currency)
 for(const [index,row] of data.detailRows.entries()){
  const date=data.labels[index]
  expect(row[0]).toBe(date)
  expect(row.slice(1+n*2)).toEqual([...currencies.map(c=>fixings.get(date+c.currency)),fixings.get(date+'CNY')])
  for(let i=0;i<n;i++){
   const amount=yuan(date,i)
   expect(row[1+n+i]).toBeCloseTo(amount,7)
   expect(row[1+i]).toBeCloseTo((amount/yuan(data.labels[0],i)-1)*100,4)
   expect(data.series[i].values[index]).toBe(row[1+i])
  }
 }
})

const expenses=process.env.EWORK_VERIFY_TRAVEL_RATES
it.runIf(expenses)('binds repeated dated expense lookups to one changing reference and retains each currency',async()=>{
 const {request,schemas}=JSON.parse(readFileSync(expenses,'utf8'))
 const {initialReferenceContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const offer=q=>initialReferenceContext({},schemas,q,planningBindings(q).views)
 const ctx=offer(request)
 expect(ctx?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const plan=JSON.parse(ctx.system.split('\n').at(-1))
 const args=expandWorkbenchBindings({...plan,requestId:'verified-expense-references'},request,[])
 const {panels}=validateWorkbench({...args,originalRequest:request})
 expect(panels).toHaveLength(1)
 expect(panels[0].publicData).toMatchObject({profile:'ecb-cny-comparison',intervalMinutes:1440,
  amounts:[{currency:'USD',amount:125},{currency:'GBP',amount:60},{currency:'CAD',amount:240}]})
 expect(panelComposition(panels[0],request,panels)).toEqual({rows:['outlay'],first:'composed',tabs:['outlay','trace','fixings']})
 for(const extra of ['这次要计算手续费。','留一份快照。','不需要自动更新。','另外算汇率风险。','仅限今天查一次。','要包含银行卖出价。'])
  expect(offer(request+extra),extra).toBeUndefined()
})

const nativeReference=process.env.EWORK_VERIFY_ECB_BRIEF
it.runIf(nativeReference)('offers the daily reference table inside the observed exchange comparison without dropping new work',async()=>{
 const {request,schemas}=JSON.parse(readFileSync(nativeReference,'utf8'))
 const {initialReferenceContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const context=text=>initialReferenceContext({},schemas,text,planningBindings(text).views)
 const offer=context(request)
 expect(offer?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const panel=offer.tools[0].parameters.properties.panels.items
 expect(panel.additionalProperties).toBe(false)
 expect(Object.keys(panel.properties).sort()).toEqual(['binding','layout','title','type'])
 expect(panel.properties.binding.enum).toEqual(['ecb-cny-comparison'])
 expect(offer.system).toContain('欧洲央行')
 expect(offer.system).toContain('原表')
 expect(JSON.stringify(offer.tools).length).toBeLessThan(JSON.stringify(schemas).length/8)
 const base=request.slice(0,request.lastIndexOf('，'))
 for(const label of ['还想查原始参考汇率','顺便看每日的换算明细','还要可以核对逐日原始报价']){
  expect(context(base+'，'+label+'。')?.tools[0].name,label).toBe('research_workbench_create')
 }
 for(const more of ['还要能翻每天的原始报价并计算均值','还要能翻每天的原始报价和手续费','还要能翻银行卖出价',
   '还要显示每日汇率预测','还要单独一张原始报价表','顺便看每日的换算明细，另外生成风险报告','还要导出原始报价']){
  expect(context(base+'，'+more+'。'),more).toBeUndefined()
 }
})

it.runIf(annual)('binds only explicitly requested ECB budget totals and retains the three original denominations',async()=>{
 const {schemas,submitted,reader}=readReceipt(annual)
 const {initialReferenceContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {namedEcbAmounts}=await import('../packages/dsh-research-task-runtime/workbench-ecb-currencies.js')
 const total='给我做个预算看板。用欧洲央行最近30天公布的数据，2500 英镑、12 万日元和 3500 美元分别折合成人民币。每笔比期初多付多少，算算合计多少。按公布日自动更新。'
 const each='做个安排行程用的工作台，比较 1000 美元、1500 欧元、100000 日元近 30 天折合人民币的金额变动，按欧洲央行参考汇率，每个工作日收盘后更新一次。'
 const offer=q=>initialReferenceContext({},schemas,q,planningBindings(q).views)
 for(const [text,expected,reading] of [
   [total,[['GBP',2500],['JPY',120000],['USD',3500]],'outlay: total'],
   [each,[['USD',1000],['EUR',1500],['JPY',100000]],'outlay']
 ]){
  const ctx=offer(text)
  expect(ctx?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
  const plan=JSON.parse(ctx.system.split('\n').at(-1))
  const args=expandWorkbenchBindings({...plan,requestId:submitted.requestId},text,[],reader)
  const {panels}=validateWorkbench({...args,originalRequest:text})
  expect(panels).toHaveLength(1)
  expect(panels[0].publicData).toMatchObject({profile:'ecb-cny-comparison',window:'30d',intervalMinutes:1440,
    amounts:expected.map(([currency,amount])=>({currency,amount}))})
  expect(panelComposition(panels[0],text,panels)).toEqual({rows:[reading],first:'composed',tabs:['outlay','trace','fixings']})
 }
 for(const extra of ['12.5 万','-12 万','一万二千','5万3千','110万','1,200','0万','20%']){
  const q=total.replace('12 万',extra)
  expect(namedEcbAmounts(q),q).toBeUndefined()
  expect(offer(q)).toBeUndefined()
 }
 for(const q of [total.replace('30天','30天和最近7天'),each.replace('参考汇率','收盘价'),
    total.replace('英镑','英镑或者5000英镑'),total.replace('3500 美元','3500 美元、3500 美元'),
    total.replace('合计','不要合计'),total.replace('合计','额外还有320加币，合计'),
    total+'银行现钞手续费另列',total+'再做一页汇率风险分析',total+'换算金额可改',
    each+'并排两张卡',each+'按收盘价计',each+'另给汇率分组排行',
    total.replace('按公布日自动更新','只用这一次不刷新'),total.replace('按公布日自动更新','每小时更新')]){
  expect(offer(q),q).toBeUndefined()
 }
})

it.runIf(annual)('offers one fixed change view only when it covers the countries, period and exact rate',()=>{
 const {schemas,submitted,reader}=readReceipt(annual)
 const offer=q=>initialAnnualContext({},schemas,q,planningBindings(q).views)
 for(const [raw,indicator,country] of [
   ['用世界银行的实际统计做个研究看板，比较中国、日本、韩国 2014 至 2024 年 65 岁及以上人口占总人口的比例。显示各国期末水平和十年变动的百分点，保留逐年数据和原始来源。只做这一段历史，不自动刷新。','SP.POP.65UP.TO.ZS','CHN;JPN;KOR'],
   ['建一个美国、日本、中国、德国、韩国 2000 到 2024 年城市化率的对比工作台，使用世界银行城镇人口占比，每个国家都要能看期末值和累计变化的百分点，按增幅排序。','SP.URB.TOTL.IN.ZS','USA;JPN;CHN;DEU;KOR'],
 ]){
  const first=offer(raw)
  expect(first?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
  const proposal=JSON.parse(first.system.split('\n').at(-1))
  const args=expandWorkbenchBindings({...proposal,requestId:submitted.requestId},raw,[],reader)
  const {panels}=validateWorkbench({...args,originalRequest:raw})
  expect(panels).toHaveLength(1)
  const [{publicData}]=panels
  expect(publicData).toMatchObject({profile:'world-bank-trend',intervalMinutes:0})
  expect(JSON.parse(publicData.requests[0].parameters_json)).toMatchObject({indicator,country})
  expect(panelComposition(panels[0],raw,panels)?.rows).toEqual(['endpoints'])
  for(const extra of ['按月自动更新','分成两个组件','请列出六个国家','另列首年最高值','同步展示总人口','按平均值排序',
   '另加世界平均值。','按期末值排序','只保留增幅前三名','和上一年环比','按性别细分','分析原因','并做预测',
   '另列按年两两差值','附上可下载的数据文件','给一张饼图','加上2018年为对照','以韩国为基准','降幅排序','按劳动力占比计算']){
   expect(offer(raw+extra),extra).toBeUndefined()
  }
 }
})

it.runIf(annual)('keeps the end level separate from a signed change, another reference year and an extra view',()=>{
 const {schemas,submitted,reader}=readReceipt(annual)
 const offer=q=>initialAnnualContext({},schemas,q,planningBindings(q).views)
 const start='做个研究工作台，用世界银行数据对比中国、美国、日本、印度 2019–2024 年人口总数。'
 const order='按末年排名，再看比 2019 年增长多少人。'
 for(const clause of [order,'按期末值降序排序，比较首尾增减人数。','按最后一年人口总数从高到低排名，再看相比期初减少多少人。']){
  const text=start+clause
  const ctx=offer(text)
  expect(ctx?.tools.map(t=>t.name),clause).toEqual(['research_workbench_create','research_workbench_source_catalog'])
  const plan=JSON.parse(ctx.system.split('\n').at(-1))
  const args=expandWorkbenchBindings({...plan,requestId:submitted.requestId},text,[],reader)
  const {panels}=validateWorkbench({...args,originalRequest:text})
  expect(panels).toHaveLength(1)
  expect(panels[0].publicData.intervalMinutes).toBe(0)
  expect(JSON.parse(panels[0].publicData.requests[0].parameters_json)).toEqual({
   country:'CHN;USA;JPN;IND',start:2019,end:2024,indicator:'SP.POP.TOTL'})
  expect(panelComposition(panels[0],text,panels)?.rows).toEqual(['endpoints: last'])
 }
 for(const clause of [order.replace('2019','2022'),order.replace('2019','2024'),order.replace('增长多少人','增长率'),
   order.replace('按末年','不要按末年'),order.replace('排名','升序排名'),order+'平均每年增加多少人？',
   order+'按减少人数再排名。',order+'按月自动刷新。',order+'再分成两个组件。',order+'加上世界平均值。',order+'补一张两两差距表。']){
  expect(offer(start+clause),clause).toBeUndefined()
 }
})

const prices=process.env.EWORK_VERIFY_INFLATION_HISTORY
it.runIf(prices)('keeps complete observed CPI series with the widest spread, annual order and source table in a single submission',()=>{
 const {request,schemas,observed,reader,submitted}=readReceipt(prices)
 const context=q=>initialAnnualContext({},schemas,q,planningBindings(q).views)
 const start=context(request)
 expect(start?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
 const proposal=JSON.parse(start.system.split('\n').at(-1))
 const args=expandWorkbenchBindings({...proposal,requestId:submitted.requestId},request,[],reader)
 const {panels}=validateWorkbench({...args,originalRequest:request})
 expect(panels.map(p=>p.publicData.profile)).toEqual(['world-bank-trend','world-bank-gap','world-bank-table'])
 const receipt=observed.find(e=>e.args.source==='world-bank')
 const input=JSON.parse(receipt.args.parameters_json)
 const [trend,,sheet]=panels.map(p=>{
  expect(p.publicData.intervalMinutes).toBe(0)
  expect(JSON.parse(p.publicData.requests[0].parameters_json)).toEqual(input)
  return worldBankHistory(p.title,p.publicData.profile.slice(11),input,receipt.response).data
 })
 expect(panelComposition(panels[1],request,panels)).toMatchObject({rows:['gap'],first:'composed'})
 expect(panelComposition(panels[0],request,panels).rows.join(' ')).toContain('rank:')
 const spread=annualSpreads({ticks:trend.labels,series:trend.series})
 const byYear=sheet.rows.map(([year,...values])=>({year,v:Math.max(...values)-Math.min(...values)}))
 expect(spread.high[0]).toMatchObject(byYear.sort((a,b)=>b.v-a.v)[0])
 for(const addition of ['另外单列对比表。','还想解释通胀成因。','还想查看各国核心 CPI。','请每月更新。','要两两差距。','分两页。'])
  expect(context(request+addition),addition).toBeUndefined()
 for(const s of ['核心 CPI','累计 CPI','食品 CPI','月度 CPI'])
  expect(planningBindings(request.replace('CPI',s)).views?.length??0,s).toBe(0)
 for(const q of [request.replace('三国','四国'),request.replace('从高到低','从低到高'),request.replace('最悬殊','最接近')])
  expect(context(q),q).toBeUndefined()
})

const climate=process.env.EWORK_VERIFY_JOURNAL_NAVIGATION
it.runIf(climate)('resolves combined month and title navigation without treating all bylines as all article history',()=>{
 const {request,schemas,observed,events,expand}=readReceipt(climate)
 const first=q=>journalDiscoveryContext({},schemas,q)
 expect(first(request)?.tools.map(t=>t.name)).toEqual(['public_data_query','web_search','research_workbench_source_catalog'])
 const reads=events.filter(e=>e.type==='tool/call')
 const actual=continuePublicBindings(request,reads,observed)
 expect(actual?.views.map(p=>p.id)).toEqual(['journal-latest'])
 expect(verifiedBindingChoice(request,reads,actual.views,actual.suggestion)).toBe(true)
 const [{publicData}]=validateWorkbench({...expand(),requestId:events[0].data.id}).panels
 expect(publicData.intervalMinutes).toBe(1440)
 expect(publicData.requests).toEqual(actual.views[0].publicData.requests)
 const receipt=observed.find(e=>e.args.source==='crossref')
 expect(JSON.parse(publicData.requests[0].parameters_json)).toEqual(JSON.parse(receipt.args.parameters_json))
 for(const text of ['并按月统计','和搜索标题中的排放','和查找所有作者的历史论文','和检索关键词','和按月份汇总']){
  const q=request.replace('和搜索标题',text)
  expect(first(q),q).toBeUndefined()
 }
 for(const goal of ['所有作者的其他论文','全部年份','所有合作机构','所有合作者网络'])
  expect(first(request.replace('所有作者',goal)),goal).toBeUndefined()
})

const journal=process.env.EWORK_VERIFY_JOURNAL_HANDOFF
const extended=process.env.EWORK_VERIFY_JOURNAL_EXTENDED
for(const [i,file] of [journal,extended].entries()){
 it.runIf(file)('uses the verified online journal window for title search and month navigation, receipt '+(i+1),()=>{
  const {observed,reader,request,schemas,events,submitted,expand}=readReceipt(file)
  const initial=journalDiscoveryContext({},schemas,request)
  expect(initial?.tools.map(t=>t.name)).toEqual(['public_data_query','web_search','research_workbench_source_catalog'])
  const live=submitted.panels.find(p=>p.publicData?.profile==='journal-latest')
  const query=live.publicData.requests[0]
  const params=JSON.parse(query.parameters_json)
  expect(initial.system).toContain('limit='+params.limit)
  expect(initial.system).toContain('dateField="online"')
  expect(planningBindings(request).note).toBeTruthy()
  // Stop at the original provider reads, before the redundant file work.
  const calls=events.filter(e=>e.type==='tool/call')
  const firstFile=calls.findIndex(e=>e.data.name==='bash')
  const reads=calls.slice(0,firstFile<0?undefined:firstFile)
  const lookup=reads.findIndex(x=>x.data.name==='web_search')
  const nextRead=journalDiscoveryContext({},schemas,request,reads.slice(0,lookup+1))
  expect(nextRead?.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_source_catalog'])
  expect(nextRead.system).toContain('limit='+params.limit)
  expect(journalDiscoveryContext({},schemas,request,reads)).toBeUndefined()
  const result=continuePublicBindings(request,reads,observed)
  expect(result?.views.map(v=>v.id)).toEqual(['journal-latest'])
  const {views,suggestion,note}=result
  const actual=views[0].publicData
  expect(JSON.parse(actual.requests[0].parameters_json)).toEqual(params)
  expect(actual.requests[0].source).toBe('crossref')
  expect(suggestion?.handoff).toContain('月份')
  expect(verifiedBindingChoice(request,reads,views,suggestion)).toBe(true)
  const next=bindingPlanningContext({},schemas,views,note,suggestion,true)
  expect(next.tools[0].name).toBe('research_workbench_create')
  expect(next.tools.some(t=>t.name==='bash')).toBe(false)
  expect(next.system).toContain('journal-latest')
  const plan=expand({title:submitted.title,panels:[{binding:views[0].id,type:'reports',title:suggestion.card,layout:'wide'}]})
  expect(plan.panels[0].publicData.requests).toEqual(actual.requests)
  expect(reader.name).toBe('public_data_query')
  expect(continuePublicBindings(request,reads,[])).toBeUndefined()
  if(firstFile>=0)expect(continuePublicBindings(request,calls,observed)).toBeUndefined()
  for(const constraint of ['只收录标题包含电池的文章','另查跨刊作者','按月统计篇数','另做一份摘要','还要导出文件']){
   const extra=request+constraint
   expect(journalDiscoveryContext({},schemas,extra)).toBeUndefined()
   const other=continuePublicBindings(extra,reads,observed)
   expect(verifiedBindingChoice(extra,reads,other?.views,other?.suggestion)).toBe(false)
  }
  expect(()=>journalWindow(JSON.parse(observed.at(-1).args.parameters_json),false)).toThrow()
 })
}
