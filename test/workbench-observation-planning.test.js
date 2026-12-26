import {readFileSync} from 'node:fs'
import {it,expect} from 'vitest'
import {planningBindings,bindingPlanningContext,initialObservationContext} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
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
