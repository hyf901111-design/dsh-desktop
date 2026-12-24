import { expect, it } from 'vitest'
import { workbenchQuantityDeclarations, workbenchScopeDeficits } from '../packages/dsh-research-task-runtime/workbench-plan.js'

// Configuration from the live research session, before the native viewer loads
// prices. A single instrument is not evidence of a one-month history.
it('keeps an interval out of entity counts on native price and volume cards', () => {
  const title = '上证指数近三个月走势与成交量'
  const artifact = {
    version: 1, type: 'financial-widget', widget: 'quote', title,
    symbols: [{ code: '000001', market: 'SH', name: '上证指数' }],
    period: '1d', adjustment: 'none', indicators: ['MA', 'VOL'], market: 'all',
    query: '', dataSource: 'backup', visibleBars: 60, refreshMinutes: 1, refreshEnabled: true
  }
  const originalRequest = '再看看上证近三个月的走势和成交量'
  expect(workbenchScopeDeficits({ originalRequest, panels: [{ title, prompt: title, artifact }] })).toEqual([])
})

it.each(['过去 6 个月的趋势', '最近两个季度走势', '近三个月', '三个月内的交易记录', '近12个小时波动'])(
  '%s is a time window, not a minimum number of records', text => {
    expect(workbenchQuantityDeclarations(text)).toEqual([])
  }
)

it.each(['3个月度指标', '3个交易日', '3个月末日期', '3个季度报表', '3个财年', '3个日期', '3个月份', '最近3个季度各列一行'])(
  'keeps explicit coverage for %s', text => {
    expect(workbenchQuantityDeclarations(text)).toMatchObject([{ expected: 3 }])
  }
)

it('preserves a separate requirement in the same clause', () => {
  expect(workbenchQuantityDeclarations('对比3只基金近6个月走势，列出至少20个交易日'))
    .toMatchObject([{ expected: 3 }, { expected: 20 }])
  expect(workbenchQuantityDeclarations('最近6个月内至少列出20个交易日'))
    .toMatchObject([{ expected: 20 }])
  expect(workbenchQuantityDeclarations('最近6个月的20个交易日'))
    .toMatchObject([{ expected: 20 }])
  expect(workbenchQuantityDeclarations('3个月收益率分别比较3只基金'))
    .toMatchObject([{ expected: 3, entity: '基金' }])
})
