import {expect,it} from 'vitest'
import {requestedViewTabs,cleanViewTabs} from '../packages/dsh-research-task-runtime/workbench-tabs.js'

it('retains the sequence of internal view requests separately from dashboard pages',()=>{
 for(const [text,tabs] of [
  ['只要一个组件，在组件内用三个页签看下载量排序、累计份额和原始数据。',['rank','share','raw']],
  ['组件内有三个页签，分别看年度对比、走势和原数，时间选择固定放在右侧。',['annual','trace','raw']],
  ['一个面板里两个页签：折线图、年度极值',['trace','peaks']],
  ['一张卡片内的页签依次为原始值 / 排名 / 累计占比',['raw','rank','share']],
  ['组件中用两个标签页切换逐时走势与逐时色阶',['trace','heat']],
  ['同一个组件内的三个页签看事件详情、地图和原表。',['inspect','map','raw']]
 ])expect(requestedViewTabs(text),text).toEqual(tabs)
})

it('does not shrink a board, swallow an unknown operation or insert a named chart blindly',()=>{
 for(const text of ['在看板里用两个页签看年度对比、走势。','只要一个组件，比较各国数据。',
  '组件内两个页签，分别看排名、原数、累计占比。','组件内两个页签，分别看排名、分析师预测。',
  '不要在组件内做两个页签看排名、原表。','组件内三个页签看排名、排名和原数。'])
  expect(requestedViewTabs(text),text).toBeUndefined()
 for(const value of [['share','raw','raw'],['unknown','raw'],['rank',{}],['raw'],null])
  expect(cleanViewTabs(value)).toBeUndefined()
})
