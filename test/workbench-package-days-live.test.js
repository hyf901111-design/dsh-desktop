import {expect,it} from 'vitest'
import {createQueryClient,prepareRequest} from '../skills/ework-free-data-sources/scripts/query.mjs'
import {measurementPanel,measurementProjection,measurementRows} from '../packages/dsh-research-task-runtime/workbench-measurements.js'

import {initialDownloadContext,planningBindings,expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {compositionData} from '../packages/dsh-research-task-runtime/composition-data.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'

const source='npm-downloads'
const live=it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')
const ask=(name,days=28)=>({package:name,period:'last-month',dailyDays:days})
const request=(name,days)=>({source,parameters_json:JSON.stringify(ask(name,days))})
const settings=(...requests)=>measurementPanel({profile:'npm-daily',requests})

const comparison='给我做一页用来选技术方案的工作台。比较 echarts、d3、highcharts、plotly.js 在 npm 最近四周的下载趋势和总量，显示各自占这四个包下载量的比例，点开看按天的真实记录。希望每天自动刷新。'
const tools=[{name:'research_workbench_create'},{name:'research_workbench_source_catalog'}]
it('keeps a four-week comparison, its share and inspectable dates on one rolling panel',()=>{
 const {views}=planningBindings(comparison)
 expect(views.map(v=>v.id)).toEqual(['npm-daily'])
 const [view]=views
 expect(view.publicData).toEqual(settings(...['echarts','d3','highcharts','plotly.js'].map(name=>request(name))))
 const resolved=initialDownloadContext({},tools,comparison,views)
 expect(resolved?.system).toContain('npm-daily')
 const args={requestId:'packages',title:'下载统计',panels:[{binding:view.id,type:view.type,title:'四周下载量',layout:'wide'}],originalRequest:comparison}
 const [panel]=validateWorkbench(expandWorkbenchBindings(args,comparison)).panels
 expect(panel.publicData).toEqual(view.publicData)
 expect(panelComposition(panel,comparison)).toMatchObject({rows:['rank: name spark value'],first:'composed'})
})

it.runIf(process.env.EWORK_VERIFY_DOWNLOAD_TIMING)('separates a review purpose and date picker from the live npm window',async()=>{
 const {readFileSync}=await import('node:fs')
 const dir=process.env.EWORK_VERIFY_DOWNLOAD_TIMING
 const {request,schemas}=JSON.parse(readFileSync(dir+'/initial.json','utf8'))
 const [source]=JSON.parse(readFileSync(dir+'/native.json','utf8')).filter(card=>card.publicData?.profile==='npm-daily')
 const bind=text=>{
  const {views}=planningBindings(text)
  if(!initialDownloadContext({},schemas,text,views))return
  return views[0].publicData
 }
 expect(source.publicData.requests.map(item=>JSON.parse(item.parameters_json).dailyDays)).toEqual([28,28,28])
 expect(source.publicData.intervalMinutes).toBe(1440)
 expect(bind(request)).toEqual(source.publicData)
 expect(bind(request.replace('选一天','选择某日').replace('每周复盘','每月复盘'))).toEqual(source.publicData)
 expect(bind(request.replace('28 个完整自然日','四周').replace('选一天','点选任意一天'))).toEqual(source.publicData)
 for(const more of ['还要制作网页','再做一张折线图','上周的变化','前一天的对比','每周平均下载量','每周刷新一次','以北京时间汇总']){
  expect(bind(request+more),more).toBeUndefined()
 }
})

it('distinguishes daily values from checking for updates and preserves the requested window',()=>{
 const daily=text=>planningBindings(text).views.find(v=>v.id==='npm-daily')?.publicData
 expect(daily(comparison.replace('四个包','4个包'))).toEqual(daily(comparison))
 const words='按天查看 npm 的 @vue/shared、d3 近两周下载量'
 expect(daily(words)).toEqual({...settings(request('@vue/shared',14),request('d3',14)),intervalMinutes:0})
 expect(daily(words.replace('两周','9天')+'，每小时更新。')?.intervalMinutes).toBe(60)
 expect(daily(words.replace('两周','28天')+'，只查一次。')?.intervalMinutes).toBe(0)
 expect(daily('看一下 npm 包 vue 最近七天每日的下载趋势。')?.intervalMinutes).toBe(0)
 for(const text of [words.replace('两周','三个月'),words.replace('两周','上周'),words.replace('两周','31天'),
    words+'，统计行业占比',words+'，算全站占比',words+'，按天统计在 npm 的市场占有率',words+'，忽略d3',words+'，对比这3个包',words.replace('近两周','过去14天和过去30天'),words+'，与近7天对照',words+'，也看GitHub的stars',words+'，不要用npm',
    words+'，只查私有包',words+'，每五分钟刷新',comparison.replace('四个包','五个包'),words+'，并按北京时间汇总',
    words+'，环比上个周期',words+'，逐周汇总',words+'，不要d3',words+'，同时要每日活跃人数',
    words+'，还要最近四周的下载量',words.replace('近两周','过去1.5周')]){
  expect(daily(text),text).toBeUndefined()
 }
})

it('only accepts a uniform rolling UTC window on the npm registry',()=>{
  expect(prepareRequest(source,ask('@vue/shared')).endpoint)
    .toBe('https://api.npmjs.org/downloads/range/last-month/%40vue%2Fshared')
  for(const dailyDays of [null,'28',1,7.5,31])expect(()=>prepareRequest(source,ask('vue',dailyDays))).toThrow()
  for(const period of ['last-week','last-day'])expect(()=>prepareRequest(source,{...ask('d3'),period})).toThrow()
  for(const key of ['.', '..','@vue/..','@./vue'])expect(()=>prepareRequest(source,ask(key))).toThrow()
  expect(()=>settings(request('vue'),request('d3',7))).toThrow()
  expect(()=>settings(request('d3'),request('d3'))).toThrow()
  expect(()=>measurementPanel({profile:'npm-downloads',requests:[request('d3')]})).toThrow()
  expect(settings(request('vue'),request('d3')).intervalMinutes).toBe(1440)
})

live('reads aligned official daily downloads, checks the published totals and refuses incomplete refreshes',async()=>{
  const client=createQueryClient(),names=['d3','echarts','highcharts','plotly.js']
  const params=settings(...names.map(name=>request(name)))
  const read=parameters=>client.query({source,parameters})
  const reports=await Promise.all(names.map(name=>read(ask(name))))
  const {data,mapping}=measurementProjection({type:'market',title:'下载记录'},params,reports)
  expect(data.columns).toEqual(['日期（UTC）',...names])
  expect(data.rows).toHaveLength(28)
  const [daily]=compositionData(data)
  expect(daily?.downloads).toBe(true)
  expect(daily.ticks).toEqual(data.rows.map(row=>row[0]))
  expect(daily.series.map(s=>s.values)).toEqual(reports.map(r=>r.records.map(d=>d.downloads)))
  expect(compositionData({...data,rows:data.rows.slice(1).toReversed()})).toEqual([])
  expect(data.sources.map(v=>v.url)).toEqual(reports.map(v=>v.sourceUrl))
  expect(data.exploration.through).toBe(data.rows.at(-1)[0])
  for(const [i,{records}] of reports.entries()){
    expect(data.rows.map(row=>[row[0],row[i+1]])).toEqual(records.map(r=>[r.day,r.downloads]))
    for(let j=1;j<records.length;j++)expect(Date.parse(records[j].day)-Date.parse(records[j-1].day)).toBe(86400000)
  }
  const full=await read(ask(names[0],30))
  const month=await read({package:names[0],period:'last-month'})
  expect(full.records.slice(-28)).toEqual(reports[0].records)
  expect(month.dataTime).toBe(full.dataTime)
  expect(month.records[0].downloads).toBe(full.records.reduce((n,row)=>n+row.downloads,0))
  const group=Object.fromEntries(reports.map((r,i)=>['q'+i,r]))
  expect(measurementRows(mapping,group)).toEqual(data)
  const [a,b]=reports
  for(const q0 of [b,full,{...a,records:a.records.slice(1)},{...a,records:a.records.toReversed()},
    {...a,records:[...a.records.slice(0,-1),a.records[0]]}]){
    expect(()=>measurementRows(mapping,{...group,q0})).toThrow()
  }
},60000)
