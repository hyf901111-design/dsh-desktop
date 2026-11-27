export function FinancialFundamentalsPanel({
 reports, visibleReports, dividends, spec, busy, failed, status, canRefresh, readOnly, onPeriod, onRefresh
}) {
 useWorkbenchLocale()
 const { jsx, jsxs } = react_jsx_runtime
 const t = workbenchText, type = spec.widget
 const readingDividends = type === 'dividends'
 const available = readingDividends ? dividends.length : reports.length

 if (!available) {
  const message = !spec.symbols.length
   ? (spec.linkedSourceId ? '等待上游选择有效的A股标的' : '在标题栏搜索并选择个股')
   : busy ? '正在读取财务数据…'
   : failed ? status
   : readingDividends ? '暂无分红记录' : '暂无财务报告数据'
  return jsx(FinancialEmptyState, {
   message: t(message), busy, onRetry: failed && canRefresh && spec.symbols.length ? onRefresh : null
  })
 }

 const numeral = (value, scale = 1, digits = 2) => Number.isFinite(value)
  ? (value / scale).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  : '—'
 if (readingDividends) return jsx(FinancialDividendTimeline, { dividends, numeral })
 if (type === 'disclosure') return jsx(FinancialReleaseSummary, { reports, numeral })

 const period = spec.fundamentalPeriod ?? 'reported'
 const cash = type === 'cashflow'
 const columns = cash
  ? [['netProfit', '归母净利润'], ['operatingCashFlow', '经营活动现金流净额']]
  : [['revenue', '营业收入'], ['netProfit', '归母净利润']]
 const headings = ['报告期', ...columns.map(([, label]) => label), '披露日期']
 const View = cash ? FinancialCashConversionView : FinancialEarningsView

 return jsxs('div', { className: 'ew-fundamental-body', children: [
  jsxs('div', { className: 'ew-fundamental-tools', children: [
   jsx('div', { role: 'group', 'aria-label': t('报告期筛选'), children: [
    ['reported', '全部报告期'], ['annual', '年报']
   ].map(([id, label]) => jsx('button', {
    type: 'button', 'aria-pressed': period === id, disabled: readOnly, onClick: () => onPeriod(id), children: t(label)
   }, id)) }),
   cash && jsx('p', { className: 'ew-fundamental-basis', children: t(period === 'annual' ? '年报 · 亿元' : '报告期累计 · 亿元') })
  ] }),
  visibleReports.length ? jsx(View, { rows: visibleReports, period, numeral }) : jsx(FinancialEmptyState, { message: t('暂无年报数据') }),
  visibleReports.length > 0 && jsxs('details', { className: 'ew-fundamental-details', children: [
   jsx('summary', { children: t('查看报告期明细') }),
   jsx('div', { className: 'ew-fundamental-table-scroll', tabIndex: 0, 'aria-label': t('报告期财务数据'), children:
    jsxs('table', { className: 'ew-fundamental-table', children: [
     jsx('thead', { children: jsx('tr', { children: headings.map(label =>
      jsx('th', { scope: 'col', children: t(label) }, label)
     ) }) }),
     jsx('tbody', { children: visibleReports.map(row => jsxs('tr', { children: [
      jsx('th', { scope: 'row', children: row.periodEnd }),
      ...columns.map(([key]) => jsx('td', { children: numeral(row[key], 1e8) }, key)),
      jsx('td', { children: row.disclosedAt || '—' })
     ] }, row.periodEnd)) })
    ] })
   })
  ] })
 ] })
}
