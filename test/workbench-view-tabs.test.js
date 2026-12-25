import {expect,it} from 'vitest'
import {requestedViewTabs,cleanViewTabs,priceRequestContent} from '../packages/dsh-research-task-runtime/workbench-tabs.js'

it('retains the sequence of internal view requests separately from dashboard pages',()=>{
 for(const [text,tabs] of [
  ['只要一个组件，在组件内用三个页签看下载量排序、累计份额和原始数据。',['rank','share','raw']],
  ['组件内有三个页签，分别看年度对比、走势和原数，时间选择固定放在右侧。',['annual','trace','raw']],
  ['一个面板里两个页签：折线图、年度极值',['trace','peaks']],
  ['一张卡片内的页签依次为原始值 / 排名 / 累计占比',['raw','rank','share']],
  ['组件中用两个标签页切换逐时走势与逐时色阶',['trace','heat']],
  ['一张卡片内三个页签，按顺序看原始报价、涨跌排行、报价对照。',['raw','movement','matrix']],
  ['组件内部三个页签依次是匹配时段、逐时预报和原始数据。',['windows','trace','raw']],
  ['一张卡片里两个页签，分别看出发时段和逐小时对照。',['windows','trace']],
  ['同一个组件内两个标签页，先看原数再看出发时段。',['raw','windows']],
  ['一张卡片内三个页签，先看原数，然后看逐时预报，最后看匹配时段。',['raw','trace','windows']],
  ['同一个组件内的页签依次看年度对比、逐年差距和原数。',['annual','pair','raw']],
  ['同一个组件内的三个页签看事件详情、地图和原表。',['inspect','map','raw']]
 ])expect(requestedViewTabs(text),text).toEqual(tabs)
})

it('separates a complete quote tab list without discarding a security or a time constraint',()=>{
 const start='给我做个银行股研究工作台'
 const views='一张卡片内三个页签，先看原始报价，然后看涨跌排行，最后看报价对照'
 const rest='盯招商银行、兴业银行、平安银行，按最新价相对今开的涨跌幅从高到低排。'
 const ask=start+'，'+views+'。'+rest
 expect(priceRequestContent(ask)).toBe(start+'。'+rest.replace('，',','))
 for(const extra of ['和中国银行','，时间用上周','，时间在右','，还要走势图','，外加光大银行']){
  const mixed=ask.replace(views,views+extra)
  expect(priceRequestContent(mixed)).toBe(mixed)
 }
 for (const suffix of ['再看建设银行。','另取分钟线。','只在交易时段自动刷新。'])
  expect(priceRequestContent(ask+suffix)).toContain(suffix)
 const board=ask.replace('一张卡片内','工作台上')
 expect(priceRequestContent(board)).toBe(board)
})

it('does not shrink a board, swallow an unknown operation or insert a named chart blindly',()=>{
 for(const text of ['在看板里用两个页签看年度对比、走势。','只要一个组件，比较各国数据。',
  '组件内两个页签，分别看排名、原数、累计占比。','组件内两个页签，分别看排名、分析师预测。',
  '在看板上两个页签，匹配时段和原始预报。','组件内两个页签，分别看涨跌停预测和原始报价。',
  '不要在组件内做两个页签看排名、原表。','组件内三个页签看排名、排名和原数。'])
  expect(requestedViewTabs(text),text).toBeUndefined()
 for(const value of [['share','raw','raw'],['unknown','raw'],['rank',{}],['raw'],null])
  expect(cleanViewTabs(value)).toBeUndefined()
})
