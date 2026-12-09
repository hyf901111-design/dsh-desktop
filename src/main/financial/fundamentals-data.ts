const origin = 'https://datacenter-web.eastmoney.com'
export const financialFundamentalsOrigin = origin

const reportColumns = [
  'SECUCODE', 'SECURITY_CODE', 'REPORT_DATE', 'NOTICE_DATE', 'TOTALOPERATEREVE',
  'PARENTNETPROFIT', 'EPSJB', 'ROEJQ', 'NETCASH_OPERATE_PK'
]
const dividendColumns = [
  'SECUCODE', 'SECURITY_CODE', 'REPORT_DATE', 'PLAN_NOTICE_DATE', 'NOTICE_DATE',
  'EQUITY_RECORD_DATE', 'EX_DIVIDEND_DATE', 'PRETAX_BONUS_RMB', 'ASSIGN_PROGRESS', 'IMPL_PLAN_PROFILE'
]
type Equity = { market: string; code: string }
type Row = Record<string, unknown>
type ReadJson = (url: URL) => Promise<unknown>

function row(value: unknown): Row | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Row
}

function day(value: unknown): string | null {
  const iso = typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}(?=$|[ T])/.exec(value)?.[0] : undefined
  if (!iso || !Number.isFinite(Date.parse(iso))) return null
  return new Date(iso).toISOString().startsWith(iso) ? iso : null
}

function number(value: unknown): number | null {
  if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value)
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function displayText(value: unknown, size: number) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, size) : ''
}

export async function readFinancialFundamentals(symbol: Equity, dividends: boolean, json: ReadJson) {
  const { market, code } = symbol
  const secucode = `${code}.${market}`
  const url = new URL('/api/data/v1/get', origin)
  url.search = new URLSearchParams({
    reportName: dividends ? 'RPT_SHAREBONUS_DET' : 'RPT_F10_FINANCE_MAINFINADATA',
    columns: (dividends ? dividendColumns : reportColumns).join(','),
    filter: `(SECUCODE="${secucode}")`, pageNumber: '1', pageSize: '24',
    sortColumns: dividends ? 'NOTICE_DATE,REPORT_DATE' : 'REPORT_DATE',
    sortTypes: dividends ? '-1,-1' : '-1', source: 'WEB', client: 'WEB'
  }).toString()
  const payload = row(await json(url))
  const responseRows = row(payload?.result)?.data
  const confirmedEmpty = payload?.success === false && payload.code === 9201 && payload.result === null
  if (!confirmedEmpty && (payload?.success !== true || !Array.isArray(responseRows))) {
    throw Error('公开财务数据暂不可用，请稍后重试')
  }
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  const actual = (Array.isArray(responseRows) ? responseRows : []).flatMap((raw: unknown) => {
    const value = row(raw)
    if (!value || value.SECUCODE !== secucode || value.SECURITY_CODE !== code) return []
    const periodEnd = day(value.REPORT_DATE)
    return periodEnd ? [{ periodEnd, value }] : []
  })
  const reports = []
  const distributions = []
  const seen = new Set<string>()
  if (dividends) {
    for (const { periodEnd, value } of actual) {
      const notice = day(value.NOTICE_DATE)
      const announcedAt = day(value.PLAN_NOTICE_DATE) ?? notice
      if (announcedAt && announcedAt > today) continue
      const lastAnnouncedAt = notice && notice <= today && (!announcedAt || notice >= announcedAt) ? notice : announcedAt
      const status = displayText(value.ASSIGN_PROGRESS, 80)
      const plan = displayText(value.IMPL_PLAN_PROFILE, 500)
      const recordDate = day(value.EQUITY_RECORD_DATE)
      const exDate = day(value.EX_DIVIDEND_DATE)
      const perTenShares = number(value.PRETAX_BONUS_RMB)
      const amountPerShare = perTenShares !== null && perTenShares >= 0 ? perTenShares / 10 : null
      const key = JSON.stringify([periodEnd, announcedAt, lastAnnouncedAt, status, plan, recordDate, exDate])
      if (!seen.has(key) && (status || plan || amountPerShare !== null)) {
        seen.add(key)
        distributions.push({ periodEnd, announcedAt, lastAnnouncedAt, recordDate, exDate, amountPerShare, status, plan })
      }
    }
    distributions.sort((a, b) => (b.lastAnnouncedAt ?? '').localeCompare(a.lastAnnouncedAt ?? '') ||
      b.periodEnd.localeCompare(a.periodEnd))
  } else {
    const filings = actual.flatMap(({ periodEnd, value }) => {
      const disclosedAt = day(value.NOTICE_DATE)
      if (periodEnd > today || disclosedAt && (disclosedAt < periodEnd || disclosedAt > today)) return []
      const metrics = {
        revenue: number(value.TOTALOPERATEREVE), netProfit: number(value.PARENTNETPROFIT),
        eps: number(value.EPSJB), roe: number(value.ROEJQ), operatingCashFlow: number(value.NETCASH_OPERATE_PK)
      }
      return Object.values(metrics).some(metric => metric !== null) ? [{ periodEnd, disclosedAt, ...metrics }] : []
    }).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) ||
      (b.disclosedAt ?? '').localeCompare(a.disclosedAt ?? ''))
    for (const filing of filings) {
      if (seen.has(filing.periodEnd)) continue
      seen.add(filing.periodEnd)
      reports.push(filing)
    }
  }
  return {
    source: '东方财富',
    sourceUrl: dividends
      ? `https://data.eastmoney.com/yjfp/detail/${code}.html`
      : `https://emweb.securities.eastmoney.com/NewFinanceAnalysis/Index?code=${market}${code}&type=web`,
    asOf: dividends ? distributions[0]?.lastAnnouncedAt ?? undefined : reports[0]?.periodEnd,
    fundamentals: { reports, dividends: distributions }
  }
}
