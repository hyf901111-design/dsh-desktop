import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {it,expect} from 'vitest'
import {validateWorkbench} from '../packages/dsh-research-task-runtime/workbench-plan.js'
import {panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {measurementProjection,measurementRows,nextMeasurement} from '../packages/dsh-research-task-runtime/workbench-measurements.js'
import {compositionData} from '../packages/dsh-research-task-runtime/composition-data.js'

import {quoteWindow,nextComponentCheck} from '../packages/dsh-research-task-runtime/workbench-fund-clock.js'
const dir=process.env.EWORK_VERIFY_INDUSTRIAL
const receipt=file=>JSON.parse(readFileSync(join(dir,file+'.json'),'utf8'))
const submitted=()=>{
 const {request,provider,sequence}=receipt('observed')
 expect(provider).toBe('ework-ark')
 const create=sequence.find(s=>s.name==='research_workbench_create')
 return {request,plan:create.arguments}
}
it.runIf(dir)('keeps the turnover column and refresh recipe when a hosted planner submits a mainland table',()=>{
 const {request,plan}=submitted()
 const {args,response}=receipt('quote')
 const actual=plan.panels[0]
 expect(actual.publicData.profile).toBe('quotes-table')
 expect(args.source).toBe('tencent-quotes')
 // Use the original first panel. The second one references a separate
 // shared dataset of annual reports outside this price read.
 const {panels:[panel]}=validateWorkbench({title:plan.title,requestId:plan.requestId,originalRequest:request,panels:[actual]})
 expect(panel.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1,quoteTurnover:true,marketHours:true})
 const {mapping,data}=measurementProjection(panel,panel.publicData,[response])
 const amount=data.columns.indexOf('成交额（元）')
 expect(amount).toBeGreaterThan(0)
 expect(data.rows.map(row=>row[amount])).toEqual(response.records.map(item=>item.turnoverCny))
 expect(data.rows.map(row=>row[7])).toEqual(response.records.map(item=>item.time))
 const measures=compositionData(data)
 expect(measures.find(m=>m.name==='成交额').series.map(s=>s.values[0])).toEqual(response.records.map(item=>item.turnoverCny))
 const reading=panelComposition(panel,request,[panel])
 expect(reading).toBeDefined()
 expect(measures[reading.metric].name).toBe('行情涨跌幅')
 const stamp=s=>Date.parse(s+':00+08:00')
 const tick=s=>nextComponentCheck(mapping,1,stamp(s))
 expect(tick('2026-12-28T09:40')).toBe(stamp('2026-12-28T09:41'))
 expect(tick('2026-12-28T11:29')).toBe(stamp('2026-12-28T11:30'))
 expect(tick('2026-12-28T11:30')).toBe(stamp('2026-12-28T13:00'))
 expect(tick('2026-12-28T15:00')).toBe(stamp('2026-12-29T09:30'))
 expect(tick('2026-12-25T15:00')).toBe(stamp('2026-12-28T09:30'))
 expect(quoteWindow(stamp('2026-12-27T09:31'))).toBe(stamp('2026-12-28T09:30'))
 expect(nextMeasurement(data,measurementRows(mapping,{q0:response})).rows).toEqual(data.rows)
})
