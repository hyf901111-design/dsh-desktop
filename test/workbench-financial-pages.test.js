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
it('keeps the initial price basis separate from an optional switch and an execution time',async()=>{
 const {panelTimeScope}=await import('../packages/dsh-research-task-runtime/workbench-refresh-scope.js')
 const base='股票看板，交易时段看最新报价。先按最新价相对昨收的变化率排序，'
 expect(panelTimeScope(base,'盘中行情')).toBe('tracking')
 expect(panelTimeScope(base+'只看快照，不要自动刷新。','盘中行情')).toBe('fixed')
 for(const tail of ['可以切换到相对开盘价的变化率。','换成按今日开盘价比较，附上原始报价。','能切换今开，点开看成交时间。'])
  expect(priceReference(base+tail),tail).toMatchObject({column:4,ascending:false})
 for(const tail of ['同时显示相对今开的变化率。','换成按今日开盘价差额比较。','另看成交额。','再做一张相对今开的排名。'])
  expect(priceReference(base+tail),tail).toBeUndefined()
})

const both='做两个研究看板页签，第一个平时盯三家风电企业的盘中表现，金风科技、明阳智能、运达股份，想知道现价相对开盘价涨跌多少，点开能核对最高最低和最新行情时间。第二个只复盘这三家 2020 到 2024 年年报，看营业收入和归母净利率怎么变化，保留报表原值，历史复盘别自动更新。'

it('binds an explicit two-page heading with short ordinals to two different time policies',()=>{
 for(const ask of [both,both.replaceAll('个',' 个 ').replace('第 一','第一'),both.replace('研究看板页签','研究工作台标签页').replace('第二个','第2个')]){
  const page=financialPageScope(ask)
  expect(page,ask).toMatchObject({priceIndex:0})
  expect(page.prices).toContain('盘中表现')
  expect(page.prices).not.toContain('复盘')
  expect(priceReference(page.prices)?.label).toBe('今开')
  expect(incomeWindow(page.statements)).toMatchObject({start:2020,end:2024,compare:true})
 }
 for(const ask of [
  both.replace('第一个','第二个'),both.replace('两个','三个'),both.replace('两个研究看板页签','一个组件里的两个页签'),
  both+'再加一个页签。',both+'第三个画图。',both.replace('平时盯','盯一下'),both.replace('平时盯','别盯'),
  both.replace('别自动更新','别自动更新，整个看板都别自动更新'),both.replace('平时盯','只查一次'),
  both.replace('开盘价','开盘价和昨收'),both.replace('复盘这三家','复盘这三家最近')
 ])expect(financialPageScope(ask),ask).toBeUndefined()
})

it('keeps an annual level comparison separate from derived growth and split requests',()=>{
 const history=financialPageScope(both).statements
 for(const phrase of ['归母净利润率及营收逐年变动情况','营业收入和归母净利率有何变化'])
  expect(incomeWindow(history.replace('营业收入和归母净利率怎么变化',phrase))?.compare).toBe(true)
 for(const phrase of ['归母净利率何时变化率最高','营业收入和归母净利率的变化额','营业收入和归母净利率分别画折线','不要看营业收入和归母净利率如何变化'])
  expect(incomeWindow(history.replace('营业收入和归母净利率怎么变化',phrase))?.compare).not.toBe(true)
})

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

it('separates a named intraday extreme from a path, an amount or a restricted source',()=>{
 const base='股票盯盘看板，现价按百分比比较，'
 for(const phrase of ['哪只从当天最高价跌下来最多','哪只自今日高点回落最多','比较现价较盘中最高价的回撤幅度，回撤最深排在前面']){
  const request=base+phrase
  expect(priceReference(request),phrase).toMatchObject({column:5,ascending:true})
  expect(priceDiscoveryHint(request),phrase).toContain('tencent-quotes')
 }
 for(const phrase of ['哪只从今天的最低价涨上来最多','哪只自日内低点反弹最大']){
  const request=base+phrase
  expect(priceReference(request),phrase).toMatchObject({column:6,ascending:false})
  expect(priceDiscoveryHint(request),phrase).toContain('tencent-quotes')
 }
 // Inspection may mention both extremes after a completed ranking clause.
 for(const suffix of ['，点一下查看最高价、最低价和现价','。查看最高价与最低价']){
  expect(priceReference('当前价相对日低反弹了多少？用百分比比较'+suffix)).toMatchObject({column:6,ascending:false})
 }
 for(const pair of ['最高价和最低价','今开与昨收','当日最低价、当日最高价'])
  expect(priceReference('按最新价相对'+pair+'的百分比变化排名')).toBeUndefined()
 const fall=base+'哪只从当日高点回落最多'
 for(const tail of ['只从证券公司终端取数','只用我指定的行情源','只从北交所取数','另看上周的价格','加看成交额']){
  expect(priceDiscoveryHint(fall+'，'+tail),tail).toBeUndefined()
 }
 for(const phrase of ['从当天最高价到最低价的跌幅','不要从日内高点回落算起','从当日高点回落多少元',
    '从当日最低价反弹，再从当日最高价回落','从上周高点回落最多','从当天最高价下跌的最大回撤','从日内高点跌到午间价']){
  expect(priceReference(base+phrase),phrase).toBeUndefined()
 }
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

const receipt=process.env.EWORK_VERIFY_QUOTE_AND_FILINGS

const named=process.env.EWORK_VERIFY_NAMED_MARKET_PAGES
it.runIf(named)('checks issuer and ticker pairs before sharing a live ranking with a fixed annual review',async()=>{
 const {readFileSync}=await import('node:fs')
 const {request,events,schemas}=JSON.parse(readFileSync(named,'utf8'))
 const {financialPagesOffer,statementDiscoveryContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const {panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const {pendingIncomeCodes}=await import('../packages/dsh-research-task-runtime/workbench-income.js')
 const {expandReportGroup}=await import('../packages/dsh-research-task-runtime/workbench-financial-pages.js')
 const {observedEquities}=await import('../packages/dsh-research-task-runtime/workbench-equity-selection.js')
 const message=events.find(e=>e.type==='user/message').data
 expect(message.content[0].text).toBe(request)
 const observed=captureWorkbenchObservedSources({session:{events},messageId:message.id,schemas})
 const quotes=observed.filter(o=>o.response?.sourceId==='tencent-quotes')
 const tool=observed.find(o=>o.args?.api_name==='income').tool
 const reader=schemas.find(s=>s.name===tool)
 expect(quotes).toHaveLength(1)
 const records=quotes[0].response.records
 const codes=records.map(r=>r.code+'.'+r.symbol.slice(0,2).toUpperCase())
 expect(records.some(r=>/[Ａ-Ｚ]/u.test(r.name))).toBe(true)
 const first=statementDiscoveryContext({},schemas,request,reader)
 expect(first?.tools.map(t=>t.name)).toEqual(['public_data_query','research_workbench_source_catalog'])
 for(const ask of [request,request.replace('行情页','股价页').replace('另外一页单独','财报页').replace(/（\d+）/gu,''),
  request.replace('盘中追踪','盘中跟踪').replace('日内高低','最高价和最低价').replace('三家','这三家')]){
  const {prices,statements,priceIndex}=financialPageScope(ask)
  const symbols=observedEquities(prices,quotes)
  const names=expandReportGroup(statements,symbols,priceIndex)
  expect(pendingIncomeCodes('比较各年'+names,quotes,tool,prices)).toEqual(codes)
  const offer=financialPagesOffer(ask,observed,tool)
  expect(offer?.views,ask).toHaveLength(2)
  const [live,history]=offer.views
  expect(live.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1})
  expect(history.publicData).toBeUndefined()
  expect(history.artifact.rows).toHaveLength(records.length*4)
  expect(new Set(history.artifact.rows.map(r=>r[8]))).toEqual(new Set(codes))
  expect(offer.suggestion.pagesPlan.tabs.map(t=>t.panelIndexes)).toEqual([[0],[1]])
  expect(panelComposition(live,ask,offer.views)?.rows).toEqual(['ratio: 2/4 change'])
  expect(panelComposition(history,ask,offer.views)?.rows).toEqual(['trends'])
 }
 const [one,two]=records.map(r=>r.code)
 const swapped=request.replace(one,'___').replace(two,one).replace('___',two)
 for(const ask of [swapped,request.replace('盘中追踪','只看一次'),request.replace('三家','两家'),request.replace('行情页','组件内的行情页'),
  request.replace('营收','营业总收入'),request.replace('归母净利润','扣非归母净利润'),request.replace('报价时间','报价时间和成交量'),
  request+'再加一页看市场份额。',request+'再看新能源行业全部股票。',request+'年报每小时更新。']){
  expect(financialPagesOffer(ask,observed,tool)?.views?.length??0,ask).toBe(0)
 }
 expect(financialPagesOffer(request,observed.slice(0,-1),tool)?.views?.length??0).toBe(0)
})

it.runIf(receipt)('links a ranked quote with amount detail to the same issuers on the subsequent annual page',async()=>{
 const {readFileSync}=await import('node:fs')
 const {request,events}=JSON.parse(readFileSync(receipt,'utf8'))
 const {financialPagesOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
 const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
 const {panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
 const message=events.find(e=>e.type==='user/message').data
 expect(message.content[0].text).toBe(request)
 const observed=captureWorkbenchObservedSources({session:{events},messageId:message.id,schemas:events.filter(e=>e.type==='tool/call').map(e=>e.data)})
 const prices=observed.find(o=>o.response?.sourceId==='tencent-quotes').response.records
 const tool=observed.find(o=>o.args?.api_name==='income').tool
 expect(prices).toHaveLength(3)
 for(const ask of [request,request.replace('另开一页','再用一页').replace('涨跌金额也要有','还要显示涨跌额'),
   request.replace('这几家','上述三家').replace('按相对昨收涨跌幅排','按相对昨收的涨跌幅排序')]){
  const offer=financialPagesOffer(ask,observed,tool)
  expect(offer?.views,ask).toHaveLength(2)
  const [live,history]=offer.views
  expect(live.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1})
  expect(history.publicData).toBeUndefined()
  expect(history.artifact.rows).toHaveLength(4*prices.length)
  expect(new Set(history.artifact.rows.map(r=>r[0]))).toEqual(new Set(prices.map(p=>p.name)))
  expect(offer.suggestion.pagesPlan.tabs.map(t=>t.panelIndexes)).toEqual([[0],[1]])
  expect(panelComposition(live,ask,offer.views)?.rows).toEqual(['ratio: 2/4 change'])
  expect(panelComposition(history,ask,offer.views)?.rows).toEqual(['trends'])
  expect(financialPagesOffer(ask,observed.slice(0,-1),tool)?.views?.length??0).toBe(0)
 }
 for(const ask of [request.replace('这几家','这两家'),request.replace('三一重工、',''),request.replace('中联重科','中联重科、格力电器'),
  request.replace('涨跌幅排','涨跌金额排'),request.replace('涨跌金额','成交金额'),request.replace('归母净利润','扣非归母净利润'),
  request.replace('跟踪','只查一次'),request.replace('另开一页','一个组件里的页签'),request+'再开一页看机构预测。',
  request.replace('给工程机械','给格力电器'),request.replace('这几家公司','其中两家'),request+'另开一页展示周线。'])
  expect(financialPagesOffer(ask,observed,tool)?.views?.length??0,ask).toBe(0)
})
