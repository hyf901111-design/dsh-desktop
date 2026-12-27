import { it, expect } from 'vitest'
import { panelTimeScope } from '../packages/dsh-research-task-runtime/workbench-refresh-scope.js'

it('recognises a publication schedule without turning a closing price into a timer',()=>{
 const scope=s=>panelTimeScope('过去30天的外币折算，'+s,'折合人民币')
 for(const q of ['按公布日刷新','每个工作日收盘后更新一次','每个发布日更新'])expect(scope(q),q).toBe('tracking')
 for(const q of ['按公布日比较','不要每个工作日收盘后更新','收盘价对照','只按公布日手动刷新'])
  expect(scope(q),q).not.toBe('tracking')
})

// Language routing only. Data and rendering checks use the live adapters.
it('distinguishes a single retrieval from a cadence and a rejected snapshot in a tracking request',()=>{
 const lookup=clause=>panelTimeScope('建个看板跟踪最近 24 小时的记录。'+clause,'最新数据')
 for(const s of ['只查这一次。','仅查看这一次','查一次就行','取一次即可','这次只看一次','固定快照','本次快照。','仅此一次','请保留这次的快照。'])
  expect(lookup(s),s).toBe('fixed')
 for(const s of ['每次打开只查一次。','每天只查一次。','每小时查一次就行','每15分钟看一次即可。',
  '不要只查这一次。','别只看一次。','不要这次的快照。','不要固定快照。','标题叫“只查一次”。','先查一次，之后持续更新。','每天把本次快照存档。'])
  expect(lookup(s),s).toBe('tracking')
})

it('does not treat a rejected snapshot as a stop or start instruction',()=>{
 const moving='把最近一个月的汇率走势放一起，后续我还会经常打开看。'
 const day='建个随时能打开看的看板，比较未来 24 小时的逐时预报。'
 const use=text=>panelTimeScope(text,'最新数据')
 for(const text of [moving,day]){
  expect(use(text)).toBe('tracking')
  expect(use(text+'不要给我静态快照。')).toBe('tracking')
  for(const fixed of ['仅看一次。','这次先别自动刷新。','只用快照。','每次由我手动刷新。'])
   expect(use(text+fixed)).not.toBe('tracking')
 }
 expect(use('不要静态快照。')).not.toBe('tracking')
 expect(use('做个随时能打开看的读书清单。')).not.toBe('tracking')
 expect(use('这些是过去一周的资料，我不想随时能打开看。')).not.toBe('tracking')
})

it('classifies a mixed board per card instead of copying the history window to all cards', () => {
  for (const request of [
    '平时盯着沪深300和中证500指数现在什么水平，再放一块回顾 2024 年各自的月度变化。',
    '每天都要看指数，2024 年记录只用快照。',
    '每5分钟自动刷新指数，另做 2024 年逐月回顾。',
    'Track current indices and monitor prices, plus a 2024 historical review.'
  ]) {
    expect(panelTimeScope(request, '指数实时盯盘')).toBe('tracking')
    expect(panelTimeScope(request, '2024年逐月收盘点位与涨跌幅明细')).toBe('fixed')
    expect(panelTimeScope(request, '回顾上年度月度变化')).toBe('fixed')
  }
})

it('keeps restrictions and historical requests even if the card title suggests live data', () => {
  for (const request of [
    '仅需静态快照', '只复盘2016到2024年的历史', '只看一次今天的行情',
    '禁止联网，只看附件', '不要持续更新', '平时盯盘，但所有卡片不要自动刷新',
    '全部定格成快照，不要刷新', '使用本地文件，offline only'
  ]) expect(panelTimeScope(request, '最新报价')).toBe('fixed')
})

it('recognises recurring use without a timer, preserves ambiguity without one', () => {
  for (const request of ['我想每天看汇率', '这块白天就要一直看', '持续看这些交易对的价格', '监控最近一个月汇率波动']) {
    expect(panelTimeScope(request, '价格变化')).toBe('tracking')
  }
  expect(panelTimeScope('放一张多国对比图', '经济指标比较')).toBe('unspecified')
  expect(panelTimeScope('做一个看板盯这几家公司的报价','现价')).toBe('tracking')
  expect(panelTimeScope('盯住盘中报价，其他卡片只回顾去年年报','当日行情')).toBe('tracking')
  expect(panelTimeScope('帮我盯这几个行业，这次只看一次','当前')).toBe('fixed')
  for(const request of ['不用盯这些股票了','不用盯盘','停止盯着这几家公司']) {
    expect(panelTimeScope(request,'现价')).toBe('fixed')
  }
  expect(panelTimeScope('帮我盯一下这三家的报价','价格变化')).toBe('unspecified')
  expect(panelTimeScope('复盘去年年报，讲讲如何盯行业','价格变化')).toBe('fixed')
})

it('assigns a page-local stop only to a dated report after an explicit intraday watch',()=>{
 const pages='分成两页，前一页看盘中，随时能查现价。后一页对比 2020 到 2024 年的年报，这页别自动更新。'
 expect(panelTimeScope(pages,'盘中报价')).toBe('tracking')
 expect(panelTimeScope(pages,'年报')).toBe('fixed')
 for(const r of ['只查一次盘中，随时能查现价。','年报和盘中行情留档，随时能查现价。',
  '复盘2023年，随时能查盘中行情。',pages.replace('年报','公告'),pages.replace('这页','整个看板'),
  pages.replace('后一页','第三页'),pages+'这次不要联网。',pages+'所有页都别自动更新。'])
  expect(panelTimeScope(r,'盘中报价'),r).not.toBe('tracking')
})

it('refreshes an explicitly reusable rolling window without turning a saved reading into a subscription',()=>{
  for(const prompt of [
    '搭一个长期能看的工作台，比较这几款工具近 7 天的下载量。',
    '建一个可以长期使用的看板，看最近一个月的汇率。',
    '过去两周的下载排行，希望能长期反复查看。',
    '想长期用来比较过去七天的下载量。'
  ])expect(panelTimeScope(prompt,'最新数据'),prompt).toBe('tracking')
  for(const prompt of [
    '这几款工具近 7 天的下载量，结果长期保存。',
    '搭一个长期能看的工作台，收录这些链接。',
    '近7天的数字，不需要长期看。',
    '不希望这是个长期使用的看板，只看近一周。',
    '近7天的汇总，请勿长期用来监控。',
    '这是过去7天的报告，长期收藏方便查阅。',
    '过去一周的下载排行，长期能看，手动刷新。',
    '想长期看 2023 年 5 月归档的近 7 天榜单。',
    '最近7天的排名，请把标题改为“长期能看的工作台”。'
  ])expect(panelTimeScope(prompt,'最新数据'),prompt).not.toBe('tracking')
})

it('refreshes rolling measurements on recurring visits and respects a separate fixed page', () => {
  for (const request of [
    '过去七天的下载数，之后还会回来复查。',
    '做一个会更新的工作台，用未来48小时预报。',
    '近30个交易日的价格，明天还要看',
    '下周再打开要能看到新数。',
    '盘中行情能自己更新，第二页只复盘年报，年报不要刷新。'
  ]) expect(panelTimeScope(request,'最新数据'), request).toBe('tracking')
  expect(panelTimeScope('希望报价能自己更新，另有年报复盘','年报原始值')).toBe('fixed')
  for (const request of [
    '最近7天的排名，只看一次，下周还想看',
    '近一周，之后不会回来复查',
    '过去三天，明天再看这份留样',
    '过几天再看这份报告',
    '以后还想看看',
    '最近七天，明天只想手动刷新',
    '近30天的下载数，之后还会回来复查，禁止联网',
    '最近一周，数据不用自己更新',
    '近30天的原始记录，记录中有“明天再看”这句话'
  ]) expect(panelTimeScope(request,'最新数据'), request).not.toBe('tracking')
})
