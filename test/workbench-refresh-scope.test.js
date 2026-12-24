import { it, expect } from 'vitest'
import { panelTimeScope } from '../packages/dsh-research-task-runtime/workbench-refresh-scope.js'

// Language routing only. Data and rendering checks use the live adapters.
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
})
