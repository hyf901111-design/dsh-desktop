import { expect, it, vi } from 'vitest'
import { createPublicFinancialWidgetData } from '../src/main/financial/public-widget-data'

const sh = { market: 'SH', code: '600519', name: '贵州茅台' }
const sz = { market: 'SZ', code: '000858', name: '五粮液' }
const request = (view: string, symbol = sh) => ({
  action: 'fundamentals', view, source: 'eastmoney', symbols: [symbol]
})
const report = (period: string, disclosure: string, fields = {}) => ({
  SECUCODE: '600519.SH', SECURITY_CODE: '600519', REPORT_DATE: period, NOTICE_DATE: disclosure,
  TOTALOPERATEREVE: 260, PARENTNETPROFIT: -15, EPSJB: '0.10', ROEJQ: null, NETCASH_OPERATE_PK: 0,
  ...fields
})
const reply = (rows: unknown[]) => Response.json({ success: true, result: { data: rows } })

it('reuses one filings request across financial cards and validates report identity and disclosure date', async () => {
  const fetch = vi.fn(async (_input: string | URL) => reply([
    report('2024-12-31 00:00:00', '2025-04-02 00:00:00'),
    report('2025-03-31', '2025-04-25', { PARENTNETPROFIT: null }),
    report('2025-03-31', '2025-04-06', { PARENTNETPROFIT: 42 }),
    report('2025-06-30', '2025-07-05', { SECUCODE: '600519.SZ' }),
    report('2025-02-30', '2025-04-01'),
    report('9999-12-31', '9999-12-31')
  ]))
  const service = createPublicFinancialWidgetData({ identity: () => null, fetch })
  const [summary, trend, cash] = await Promise.all(
    ['disclosure', 'performance', 'cashflow'].map(view => service.query(request(view)))
  )
  expect(fetch).toHaveBeenCalledTimes(1)
  const url = new URL(fetch.mock.calls[0]![0])
  expect(url.origin).toBe('https://datacenter-web.eastmoney.com')
  expect(url.searchParams.get('filter')).toBe('(SECUCODE="600519.SH")')
  expect(summary).toMatchObject({
    source: '东方财富', asOf: '2025-03-31',
    fundamentals: {
      reports: [
        { periodEnd: '2025-03-31', disclosedAt: '2025-04-25', revenue: 260, netProfit: null, eps: 0.1, roe: null, operatingCashFlow: 0 },
        { periodEnd: '2024-12-31', disclosedAt: '2025-04-02', revenue: 260, netProfit: -15 }
      ],
      dividends: []
    }
  })
  expect(summary).toEqual(trend)
  expect(summary).toEqual(cash)
  summary.fundamentals.reports.length = 0
  expect(cash.fundamentals.reports).toHaveLength(2)
})

it('keeps dividend proposals and implementation distinct and converts the cash amount to yuan per share', async () => {
  const fetch = vi.fn(async () => reply([
    { SECUCODE: '600519.SH', SECURITY_CODE: '600519', REPORT_DATE: '2024-12-31',
      PLAN_NOTICE_DATE: '2025-03-30', NOTICE_DATE: '2025-06-12', PRETAX_BONUS_RMB: 15.3,
      ASSIGN_PROGRESS: '实施方案', IMPL_PLAN_PROFILE: '10派15.3元(含税)', EQUITY_RECORD_DATE: '2025-06-09', EX_DIVIDEND_DATE: '2025-06-10' },
    { SECUCODE: '600519.SH', SECURITY_CODE: '600519', REPORT_DATE: '2025-03-31',
      PLAN_NOTICE_DATE: '2025-05-01', PRETAX_BONUS_RMB: null, ASSIGN_PROGRESS: '预披露', IMPL_PLAN_PROFILE: '预披露方案' },
    { SECUCODE: '600519.SZ', SECURITY_CODE: '600519', REPORT_DATE: '2025-06-30', PRETAX_BONUS_RMB: 999 }
  ]))
  const service = createPublicFinancialWidgetData({ identity: () => null, fetch })
  const result = await service.query(request('dividends'))
  expect(result).toMatchObject({
    source: '东方财富', sourceUrl: 'https://data.eastmoney.com/yjfp/detail/600519.html', asOf: '2025-06-12',
    fundamentals: {
      reports: [], dividends: [
        { periodEnd: '2024-12-31', announcedAt: '2025-03-30', lastAnnouncedAt: '2025-06-12', status: '实施方案', recordDate: '2025-06-09', exDate: '2025-06-10', amountPerShare: 1.53 },
        { periodEnd: '2025-03-31', announcedAt: '2025-05-01', lastAnnouncedAt: '2025-05-01', status: '预披露', recordDate: null, exDate: null, amountPerShare: null }
      ]
    }
  })
})

it('rejects incompatible symbols, views and sources, and replaces stale data only for the same stock', async () => {
  const fetch = vi.fn(async (_input: string | URL) => reply([report('2024-12-31', '2025-04-02')]))
  const service = createPublicFinancialWidgetData({ identity: () => null, fetch })
  for (const input of [
    request('unknown'),
    request('cashflow', { market: 'US', code: 'AAPL', name: 'Apple' }),
    request('disclosure', { market: 'SZ', code: '399006', name: '创业板指数' }),
    { ...request('disclosure'), source: 'default' },
    { ...request('performance'), url: 'https://example.com' }
  ]) await expect(service.query(input)).rejects.toThrow('财务组件请求参数无效')
  expect(fetch).not.toHaveBeenCalled()
  const previous = await service.query(request('disclosure'))
  fetch.mockRejectedValue(new Error('offline'))
  expect(await service.query({ ...request('cashflow'), refresh: true })).toMatchObject({
    receivedAt: previous.receivedAt, stale: true, error: expect.any(String), fundamentals: previous.fundamentals
  })
  await expect(service.query(request('performance', sz))).rejects.toThrow('公开数据源暂不可用')
  fetch.mockImplementation(async () => reply([]))
  expect(await service.query(request('performance', sz))).toMatchObject({ fundamentals: { reports: [], dividends: [] } })
})
