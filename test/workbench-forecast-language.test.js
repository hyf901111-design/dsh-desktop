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

it('keeps one common interval for two city centres and separates display dates from automatic updates',()=>{
 const look='做个日常看的研究看板，用 MET Norway 查北京和天津市中心未来 24 小时的天气。根据北京时间，找出两地下一小时降水量均为 0 mm，气温均在零下 10 到零上 5 度之间的连续时段。'
 const c=config(look)
 expect(c).toMatchObject({locations:['北京','天津'],intervalMinutes:60,timeZone:'Asia/Shanghai'})
 expect(conditionIntent(c,look)?.weatherPair).toEqual({other:'天津',weekendsOnly:false})
 expect(conditionIntent(c,look)?.rows.map(r=>r.b)).toEqual([0,-10,5])
 expect(config(look+'不要自动更新。')?.intervalMinutes).toBe(0)
 expect(config(look+'每两小时自动更新。')?.intervalMinutes).toBe(120)
 const reversed='广州和深圳市区未来一天的天气按北京时间，哪些连续时段两地气温均在 5 到 18 摄氏度，且下一小时降雨量均为 0 毫米？只要一个快照。'
 const shot=config(reversed)
 expect(shot).toMatchObject({locations:['广州','深圳'],intervalMinutes:0,hourlyFields:['air_temperature','precipitation_1h']})
 expect(conditionIntent(shot,reversed)?.rows.map(r=>r.b)).toEqual([0,5,18])
 expect(conditionIntent(shot,look)).toBeUndefined()
 const weekend='帮我查重庆和成都市中心未来 24 小时预报，两地下一小时降水 都等于0mm，并且气温都在1至8°C之间的时段，按北京时间找出周末的整点。'
 expect(conditionIntent(config(weekend),weekend)?.weatherPair).toEqual({other:'成都',weekendsOnly:true})
 expect(config(weekend.replace('的整点。','的整点自动更新。'))).toBeUndefined()
 const single='用 MET Norway 看上海市中心未来 48 小时哪些时段下一小时降水量为 0 mm 且气温在 3 至 12 度？按北京时间。'
 expect(conditionIntent(config(single),single)?.rows.map(r=>r.b)).toEqual([0,3,12])
})

it('refuses to silently change the clock, cities, predicates or source for an hourly comparison',()=>{
 const request='做个日常看的研究看板，用 MET Norway 查北京和天津市中心未来 24 小时的天气。根据北京时间，找出两地下一小时降水量均为 0 mm，气温均在零下 10 到零上 5 度之间的连续时段。'
 for(const [from,to] of [
  ['天津','天津和青岛'], ['天津','巴黎'], ['天津','天津以及嘉兴'],
  ['市中心','机场'], ['市中心','市中心附近'], ['市中心','公园'],
  ['下一小时','下一天'],['两地','任意一地'],['0 mm','0 mm 到 2 mm'],
  ['0 mm，','0 mm，或者'], ['均在','分别在'], ['未来','过去'],
  ['之间','之间，不含边界'], ['零上 5','零下 15'],
  ['北京时间','当地时间'],['用 MET','别用 MET'],['用 MET','不用 MET'],
  ['日常','只在周末刷新时'],['的连续时段','的连续时段，只看周五上午'],
  ['的连续时段','的连续时段，还要风速'],['的连续时段','的连续时段，另外加上嘉兴']
 ]){
  const ask=request.replace(from,to)
  expect(config(ask),ask).toBeUndefined()
 }
})

it('uses one forecast point for an explicitly named clock pair and keeps both sides of a subzero band',()=>{
 const walk='建个日常看的研究看板。奥斯陆市中心未来两天，哪些连续时段是下一小时降水 0 毫米、气温在零下 5.5 度到零上 8 度？比较奥斯陆和北京的钟点。请接 MET Norway。'
 for(const ask of [walk,walk.replace('比较奥斯陆和北京的钟点','并排显示北京与奥斯陆时间').replace('零下 5.5 度到零上 8 度','−5.5 至 8 摄氏度之间')]){
  const c=config(ask)
  expect(c).toMatchObject({locations:['奥斯陆'],intervalMinutes:60,timeZone:'Asia/Shanghai'})
  const {join,rows}=conditionIntent(c,ask)
  expect(join).toBe('all')
  expect(rows.map(({op,b,a})=>[op,b,a[2]])).toEqual([['eq',0,'奥斯陆'],['gte',-5.5,'奥斯陆'],['lte',8,'奥斯陆']])
 }
 for(const pair of ['比较苏黎世和北京的钟点','比较奥斯陆和北京的气温','比较奥斯陆和北京的钟点和温差','比较北京和东京的时间','不要比较奥斯陆和北京的钟点'])
  expect(config(walk.replace('比较奥斯陆和北京的钟点',pair)),pair).toBeUndefined()
 for(const [from,to] of [
  ['零下 5.5 度到零上 8 度','零下 5 度到零下 8 度'],
  ['零下 5.5 度到零上 8 度','零下 5 度到零上 8 度之间，不含边界'],
  ['零下 5.5 度到零上 8 度','零下 5 度到 8 华氏度'],
  ['降水 0 毫米','降水 0 毫米到 3 毫米'],
  ['降水 0 毫米','降水不是 0 毫米']
 ]){
  const ask=walk.replace(from,to)
  expect(conditionIntent(config(ask),ask),ask).toBeUndefined()
 }
})
