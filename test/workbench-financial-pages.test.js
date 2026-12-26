import { expect, it } from 'vitest'
import { priceDiscoveryHint } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { priceReference } from '../packages/dsh-research-task-runtime/workbench-price-reference.js'
import { annualMovement, incomeWindow } from '../packages/dsh-research-task-runtime/workbench-income.js'
import { financialPageScope } from '../packages/dsh-research-task-runtime/workbench-financial-pages.js'

it('keeps the shared composition path usable by the sandboxed preload',async()=>{
 const {build}=await import('esbuild')
 const {outputFiles}=await build({
  entryPoints:['packages/dsh-research-task-runtime/workbench-composition.js'],
  bundle:true,platform:'browser',format:'esm',write:false,logLevel:'silent',
 })
 expect(outputFiles).toHaveLength(1)
})

// Remaining tests cover request language only. End-to-end checks use the user's
// authorized sources and their original records, never generated quotes.
it('scopes identity checks to current price comparisons and rolling close studies',()=>{
 const compare='做个银行股行情工作台，盯招商银行、兴业银行的最新价相对今开的涨跌幅。'
 const study='想看宁德时代最近八十个交易日的日线，收盘价最大回撤是多少？'
 for(const text of [compare,study]){
  expect(priceDiscoveryHint(text)).toContain('tencent-quotes')
  for(const suffix of ['只看港股。','还要年报。','单独列公告。','不要用腾讯。','用美元换算。','每秒刷新。'])
   expect(priceDiscoveryHint(text+suffix),suffix).toBeUndefined()
 }
 expect(priceDiscoveryHint(compare.replace('银行股',''))).toBeUndefined()
 expect(priceDiscoveryHint(study.replace('交易日','自然日'))).toBeUndefined()
})

it('distinguishes relative movement from an amount or a different intraday period',()=>{
 expect(priceReference('盘中行情和相对今开的变化')?.label).toBe('今开')
 expect(priceReference('最新价相对昨收的变动')?.label).toBe('昨收')
 for(const request of ['开盘价相对今开的变化金额','盘中行情相对昨收变了多少元','盘中行情和相对今开的差价','不要看现价相对今开变化','最新价相对今开和昨收的变化','比较价格相对今开的振幅'])
  expect(priceReference(request),request).toBeUndefined()
})

it('scopes separate named pages to the price comparison and the closed report period',()=>{
 const first='看盘中行情和相对今开的变化，希望行情能自己更新。'
 const second='只复盘2020至2024年的年报，比较各年营业收入和归母净利率，点一下核对原数，年报部分不要刷新。'
 const request='研究应用里请做两个看板页签。第一页'+first+'第二页'+second
 expect(incomeWindow(second)?.compare).toBe(true)
 expect(financialPageScope(request)).toMatchObject({prices:first.normalize('NFKC'),statements:second.normalize('NFKC'),priceIndex:0})
 expect(financialPageScope('第1页：'+second+'第2页：'+first)?.priceIndex).toBe(1)
 for(const t of [request+'第三页看公司简介',request.replace('第二页','同时'),request.replace('第一','第二'),
   request.replace('2024年','2020年'),request.replace('比较','算同比并比较'),request.replace('今开','总市值'),
   request.replace('看板页签','组件内的页签'),request.replace('自己更新','只做快照')])
  expect(financialPageScope(t),t).toBeUndefined()
})

it('scopes an explicit pair of board pages and keeps the negative rolling directive on closed reports',()=>{
 const quote='打开就看今天相对开盘谁涨得多，点一下能查最新价和今开。'
 const report='看这三家公司2019到2023年的营业收入、归母净利润和归母净利率，定稿年报这部分不要滚动更新。'
 const text='我想看沪深汽车的跟踪和过往表现，建个研究工作台。一页'+quote+'另一个页面'+report
 const parts=financialPageScope(text)
 expect(parts?.priceIndex).toBe(0)
 expect(parts?.prices).toContain('跟踪')
 expect(incomeWindow(parts?.statements)).toMatchObject({start:2019,end:2023,compare:true})
 for(const other of [
  text.replace('不要滚动','每年滚动'),text.replace('不要滚动','需要滚动'),
  text.replace('不要滚动','不要滚动更新还要显示最新数据及'),
  text.replace('研究工作台','组件内的页签'),text.replace('跟踪','快照'),
  text.replace('另一个页面','同时'),text+'第三页再看资金流。',
  text.replace('今天','只看快照今天'),text.replace('沪深汽车','所有汽车公司'),
  text.replace('归母净利润','归母净利润同比增长'),
  '研究工作台。第一页'+report+'第二页跟踪'+quote,
 ])expect(financialPageScope(other),other).toBeUndefined()
})

it('distinguishes a reported level by year from a change in amounts or a calculated rate',()=>{
 const topic='给我一个工作台核对2020至2024年报的营业收入变化，逐年看归母净利润和净利率。'
 expect(annualMovement(topic)).toBe('营业收入')
 expect(annualMovement(topic.replace('营业收入','归母净利润'))).toBe('归母净利润')
 expect(annualMovement(topic.replace('营业收入变化','营收的年度变动情况'))).toBe('营业收入')
 for(const extra of ['变化率','变化量','变动额','变化幅度','变化和归母净利润变化','同比变化','复合增长率'])
  expect(annualMovement(topic.replace('变化',extra)),extra).toBeUndefined()
 for(const extra of ['先看原表。','不要变化。','不需要展示营业收入变化。','另算同比。'])
  expect(annualMovement(topic+extra)).toBeUndefined()
})
