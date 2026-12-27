import {expect,it} from 'vitest'
import {createQueryClient,prepareRequest} from '../skills/ework-free-data-sources/scripts/query.mjs'
import {measurementPanel,measurementProjection,measurementRows} from '../packages/dsh-research-task-runtime/workbench-measurements.js'

const source='npm-downloads'
const live=it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1')
const ask=(name,days=28)=>({package:name,period:'last-month',dailyDays:days})
const request=(name,days)=>({source,parameters_json:JSON.stringify(ask(name,days))})
const settings=(...requests)=>measurementPanel({profile:'npm-daily',requests})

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
