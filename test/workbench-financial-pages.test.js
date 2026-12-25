import { expect, it } from 'vitest'
import { priceDiscoveryHint } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { priceReference } from '../packages/dsh-research-task-runtime/workbench-price-reference.js'
import { incomeWindow } from '../packages/dsh-research-task-runtime/workbench-income.js'
import { financialPageScope } from '../packages/dsh-research-task-runtime/workbench-financial-pages.js'

// This suite tests request language only. End-to-end checks use the user's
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
