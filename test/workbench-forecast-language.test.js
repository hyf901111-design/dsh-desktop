import {expect,it} from 'vitest'
import {workbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {conditionIntent} from '../packages/dsh-research-task-runtime/workbench-condition-intent.js'

const request='英国伦敦出差想挑个出门时间。建一个会更新的研究工作台，用 MET Norway 英国伦敦市中心未来 48 小时的预报，下一小时降水为 0 毫米且气温在 2 到 10 摄氏度之间，哪些整点连续符合？当地时间和北京时间都要有，温度范围能调。同一个组件里三个页签，依次看原数、逐时预报和匹配时段。'
const config=text=>workbenchBindings(text).find(v=>v.id==='met-hourly')?.publicData

it('separates hourly departure times, view switches and refresh cadence',()=>{
 const c=config(request)
 expect(c).toMatchObject({locations:['英国伦敦'],intervalMinutes:60,hourlyFields:['precipitation_1h','air_temperature']})
 expect(conditionIntent(c,request)?.rows.map(({op,b})=>[op,b])).toEqual([['eq',0],['gte',2],['lte',10]])
 expect(config(request.replace('会更新的','只手动更新的'))?.intervalMinutes).toBe(0)
 expect(config(request.replace('会更新的','每两小时更新的'))?.intervalMinutes).toBe(120)
 expect(config(request+'整点刷新。')).toBeUndefined()
})

it('keeps ambiguous places, source exclusions and incomplete view lists out of the single-city shortcut',()=>{
 for(const ask of [
  request.replaceAll('英国伦敦','伦敦'),
  request.replaceAll('英国伦敦','加拿大伦敦'),
  request.replace('市中心','机场'),
  request.replace('市中心','市中心附近'),
  request.replace('用 MET','别用 MET'),
  request.replace('匹配时段','匹配时段和巴黎'),
  request+'再加上巴黎。'
 ])expect(config(ask),ask).toBeUndefined()
})
