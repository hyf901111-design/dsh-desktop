import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,it} from 'vitest'
import {prepareRequest} from '../skills/ework-free-data-sources/scripts/query.mjs'

import {livePricePlan,priceComparison,priceDiscoveryContext,singleBindingPlan,bindingPlanningContext,expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {measurementProjection,nextMeasurement} from '../packages/dsh-research-task-runtime/workbench-measurements.js'
import {compositionData,compositionStats} from '../packages/dsh-research-task-runtime/composition-data.js'

const dir=process.env.EWORK_VERIFY_TAPE
const read=file=>JSON.parse(readFileSync(join(dir,file),'utf8'))
const raw=file=>new TextDecoder('gb18030').decode(readFileSync(join(dir,file)))
const source=name=>{
 const {url}=read(name+'/qt.json')
 const symbols=new URL(url).searchParams.get('q').split(',')
 const request=prepareRequest('tencent-quotes',{symbols})
 expect(String(request.endpoint)).toBe(url)
 const body=raw(name+'/qt.raw')
 return {body,...request.normalize(body)}
}

// Simultaneous public receipts at the mid-day recess. Compare the gross
// amount and session day before using the independent share counts.
it.runIf(dir)('checks whole-lot volume against two published feeds without applying that scale to another market',()=>{
 const {body,records,units}=source('source-a')
 const shares=new Map([...raw('source-a/sina.raw').matchAll(/hq_str_(\w+)="([^"]*)"/gu)].map(m=>[m[1],m[2].split(',')]))
 const quotes=new Map([...body.matchAll(/v_(\w+)="([^"]*)"/gu)].map(m=>[m[1],m[2].split('~')]))
 expect(records).toHaveLength(6)
 expect(units.volumeLots).toContain('手')
 for(const row of records){
  const other=shares.get(row.symbol),quote=quotes.get(row.symbol)
  expect(row.time.slice(0,10)).toBe(other[30])
  expect(Math.abs(Number(quote[35].split('/')[2])-Number(other[9]))).toBeLessThan(1)
  expect(row.volumeLots).toBe(Math.round(Number(other[8])/100))
  expect(row.volumeUnit).toBe('手')
  expect(row.turnoverCny).toBe(Number(quote[35].split('/')[2]))
  expect(row.turnoverUnit).toBe('元')
  expect(row.change).toBe(Number(quote[31]))
  expect(row.changePercent).toBe(Number(quote[32]))
 }
 const different=source('source-other')
 expect(different.records).toHaveLength(5)
 expect(different.units.volumeLots).toBeUndefined()
 expect(different.units.turnoverCny).toBeUndefined()
 expect(different.records.every(r=>!Object.hasOwn(r,'turnoverCny')&&!Object.hasOwn(r,'turnoverUnit'))).toBe(true)
 expect(different.records.every(r=>!Object.hasOwn(r,'volumeLots')&&!Object.hasOwn(r,'volumeUnit'))).toBe(true)
})


const amounts=process.env.EWORK_VERIFY_MARKET_AMOUNTS
it.runIf(amounts)('preserves each household appliance quote amount in yuan at source precision',()=>{
 const bytes=feed=>new TextDecoder('gb18030').decode(readFileSync(join(amounts,feed+'.raw')))
 const {url}=JSON.parse(readFileSync(join(amounts,'qt.json'),'utf8'))
 const symbols=new URL(url).searchParams.get('q').split(',')
 const {records,units}=prepareRequest('tencent-quotes',{symbols}).normalize(bytes('qt'))
 const independent=new Map([...bytes('sina').matchAll(/hq_str_(\w+)="([^"]*)"/gu)].map(m=>[m[1],m[2].split(',')]))
 expect(records.map(r=>r.symbol)).toEqual(symbols)
 expect(units.turnoverCny).toContain('元')
 for(const row of records){
  const reference=independent.get(row.symbol)
  expect(row.time.slice(0,10)).toBe(reference[30])
  expect(row.price).toBe(Number(reference[3]))
  expect(row.turnoverUnit).toBe('元')
  expect(Math.abs(row.turnoverCny-Number(reference[9]))).toBeLessThan(1)
 }
})

const live=process.env.EWORK_VERIFY_RANK
// The original user request, discovery response and two later public reads
// are recorded independently. Never supply a made-up price, change or volume.
it.runIf(dir&&live)('carries the source change, lot count and timestamp across refresh and ranks by the published percent',()=>{
 const {request,schemas}=read('request.json')
 const [first,second]=JSON.parse(live).map(read)
 expect(first.prompt).toBe(request)
 expect(second.prompt).toBe(request)
 expect(priceComparison(request,[])?.views).toHaveLength(0)
 const {tools}=priceDiscoveryContext({},schemas,request)
 const query=tools.find(t=>t.name==='public_data_query')
 const names=JSON.parse(query.parameters.properties.parameters_json.enum[0]).symbols
 expect(names).toEqual(source('source-a').records.map(r=>r.symbol))
 const render=({observed})=>{
  const {views,suggestion}=priceComparison(request,observed)
  expect(suggestion.complete).toBe(true)
  const [view]=views
  const {tools:choices}=bindingPlanningContext({},schemas,views,'',suggestion,true)
  expect(choices.map(t=>t.name)).toEqual(['research_workbench_create'])
  const form=singleBindingPlan(view,suggestion)
  const {panels}=validateWorkbench(expandWorkbenchBindings({...form,originalRequest:request,requestId:'real-quote-activity'},request,observed))
  expect(panels).toHaveLength(1)
  const [panel]=panels
  expect(panel.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1,quoteActivity:true})
  const {data}=measurementProjection(panel,panel.publicData,observed.map(e=>e.response))
  const readings=compositionData(data)
  const {metric,rows}=panelComposition(panel,request,panels)
  expect(rows).toContain('rank: name bar value')
  const percent=readings[metric]
  expect(percent.unit).toBe('%')
  const {records}=observed[0].response
  expect(compositionStats(percent,0).ranked.map(r=>[r.name,r.level])).toEqual(
   [...records].sort((a,b)=>b.changePercent-a.changePercent).map(r=>[r.name,r.changePercent]))
  for(const [i,r] of records.entries()){
   expect(data.rows[i]).toEqual([r.name,r.code,r.price,r.open,r.previousClose,r.high,r.low,r.time,r.changePercent,r.change,r.volumeLots])
   expect(readings.find(m=>m.name==='涨跌额').series[i].values).toEqual([r.change])
   expect(readings.find(m=>m.name==='成交量').series[i].values).toEqual([r.volumeLots])
  }
  return data
 }
 const a=render(first),b=render(second)
 expect(nextMeasurement(a,b)).toEqual(b)
 expect(()=>nextMeasurement(b,a)).toThrow(/报价早于上次/u)
})

// The hosted planner sent an ordinary equity-prices table even though the
// source receipt also contained the explicitly requested change and volume.
const other=process.env.EWORK_VERIFY_LIVE_QUOTE
it.runIf(other)('upgrades a matching live source table to the verified published ranking without discarding the watchlist',()=>{
 const {request,sequence}=JSON.parse(readFileSync(other,'utf8'))
 const queries=sequence.filter(c=>c.name==='public_data_query'&&!c.error&&c.arguments.operation==='query')
 const observed=queries.map(c=>({tool:c.name,args:c.arguments,response:c.result}))
 const plan=sequence.find(c=>c.name==='research_workbench_create'&&!c.error).arguments
 const args={...plan,originalRequest:request}
 expect(observed).toHaveLength(1)
 const ready=priceComparison(request,observed)
 expect(ready?.suggestion?.complete).toBe(true)
 const bound=livePricePlan(args,request,observed)
 expect(bound?.panels[0]?.binding).toBe('equity-prices')
 const {panels}=validateWorkbench(expandWorkbenchBindings({...bound,requestId:'published-price-fields'},request,observed))
 const panel=panels[0]
 expect(panel.publicData).toEqual({...plan.panels[0].publicData,quoteActivity:true})
 const {data}=measurementProjection(panel,panel.publicData,[observed[0].response])
 const {metric,rows}=panelComposition(panel,request,panels)
 const items=observed[0].response.records
 expect(items).toHaveLength(3)
 expect(rows).toContain('rank: name bar value')
 expect(compositionStats(compositionData(data)[metric],0).ranked.map(r=>r.name)).toEqual(
  [...items].sort((a,b)=>b.changePercent-a.changePercent).map(r=>r.name))
 expect(data.rows).toEqual(items.map(r=>[r.name,r.code,r.price,r.open,r.previousClose,r.high,r.low,r.time,r.changePercent,r.change,r.volumeLots]))
 // Negative intent checks reuse the original receipt. Do not authorize
 // another exchange, another symbol, or a second sort from that batch.
 for(const more of ['另外加上贵州茅台。','再按成交额排。','只在午后更新。','我还要看行业指数。','我需要最后成交时间。']){
  expect(priceComparison(request+more,observed)?.suggestion?.complete).not.toBe(true)
 }
 expect(livePricePlan(args,request,[])).toBeUndefined()
 if(dir&&live)expect(livePricePlan(args,request,read(JSON.parse(live)[0]).observed)).toBeUndefined()
})
