import {it,expect} from 'vitest'
import {validateWorkbenchTabs} from '../packages/dsh-research-task-runtime/workbench-tabs.js'
import {boardTabsApplyWorkbench} from '../packages/dsh-research-task-runtime/board-tabs-contract.js'
const tabs=[{name:'甲',panelIndexes:[0,1]},{name:'乙',panelIndexes:[2]}]
it('要求页签不能被平铺面板静默替代',()=>{
 expect(()=>validateWorkbenchTabs(undefined,6,'创建一个具备3个页签切换的工作台')).toThrow('3 个页签')
 expect(validateWorkbenchTabs(tabs,3,'创建2个页签')).toEqual(tabs)
 expect(validateWorkbenchTabs(undefined,3,'不要页签')).toBeUndefined()
 expect(validateWorkbenchTabs([],3,'主流数字资产行情工作台')).toBeUndefined()
 for(const request of ['分成两个页签','分别用标签页展示','use two tabs','切换选项卡'])
  expect(()=>validateWorkbenchTabs([],3,request)).toThrow('页签数量')
 for(const value of [[{name:'甲',panelIndexes:[0]}],[{name:'甲',panelIndexes:[0,1]},{name:'乙',panelIndexes:[1,2]}],[{name:'甲',panelIndexes:[0,1]},{name:'甲',panelIndexes:[2]}]])expect(()=>validateWorkbenchTabs(value,3)).toThrow()
})
it('卡内视图不占用看板的页签计数',()=>{
 for(const q of [
  '建个工作台，在组件内部用三个页签切换年度、走势和原表',
  '只要一张卡片，卡内分成两个标签页，时间放右侧',
  '在同一个组件里，用 3 个页签分别看，顶部不要再分页面',
  '卡片中有3个页签，每个页签对应一类指标，第二个页签里看趋势',
  '两个页签都放在这张卡片内，日期靠右',
  '给汇率组件加三个内部页签，每次保留已选日期',
  '工作台不要全局页签，组件内放 2 个页签',
  'Use two tabs inside the same widget and keep the dates together.',
 ]){
  expect(validateWorkbenchTabs(undefined,1,q),q).toBeUndefined()
  expect(validateWorkbenchTabs([],1,q),q).toBeUndefined()
  expect(()=>validateWorkbenchTabs(tabs,3,q),q).toThrow(/组件内部/)
 }
})
it('同一句的看板页签和组件内部页签分别处理',()=>{
 for(const q of [
  '工作台分两个页签，各组件内都有三个页签',
  '卡片里有三个页签。看板按公司分为2个页签',
  '组件内部有3个页签，另外用两个页签切换整个看板',
  '第一张卡不要页签，工作台需要两个页签',
  '三个组件，分成两个页签展示，每个页签都有标题',
  '将四张卡片放在两个页签中，采用分组阅读',
  '建个展示两家公司的看板，分别放在2个标签页中',
  '工作台有两个页签，每个页签放一张卡片',
  '第一个页签放总览，工作台一共分成两个页签',
 ]){
  expect(()=>validateWorkbenchTabs(undefined,3,q),q).toThrow('2 个页签')
  expect(validateWorkbenchTabs(tabs,3,q),q).toEqual(tabs)
 }
})
it('新增分页面板保留已有用户内容，复用同名页不覆盖用户归属',()=>{
 const plan={id:'plan',tabs,panels:[{nodeId:'a'},{nodeId:'b'},{nodeId:'c'}]}
 const snapshot={files:[],artifacts:[{id:'old'},...plan.panels.map(p=>({id:p.nodeId}))]}
 const mounted=boardTabsApplyWorkbench(snapshot,plan),nav=mounted.artifacts.at(-1)
 expect(nav.containerSpec.tabs.map(t=>t.nodeIds)).toEqual([['old'],['a','b'],['c']])
 const next=boardTabsApplyWorkbench({...mounted,artifacts:[...mounted.artifacts,{id:'d'}]},{id:'new',tabs:[{name:'甲',panelIndexes:[0]}],panels:[{nodeId:'d'}]})
 expect(next.artifacts.find(n=>n.id===nav.id).containerSpec.tabs.map(t=>t.nodeIds)).toEqual([['old'],['a','b','d'],['c']])
})
