export function FinancialEarningsView({ rows, period, numeral }) {
  const { jsx, jsxs } = react_jsx_runtime;
  const t = workbenchText;
  const [selected, setSelected] = react.useState();
  const annual = period === 'annual';
  const eligible = annual ? rows.filter(row => row.periodEnd.endsWith('-12-31')) : rows;
  const cutoff = eligible[0]?.periodEnd.slice(5);
  const matched = annual ? eligible : eligible.filter(row => row.periodEnd.slice(5) === cutoff);
  const sameCutoff = !annual && matched.length > 1;
  const recent = (sameCutoff ? matched : eligible).slice(0, 6);
  const active = recent.find(row => row.periodEnd === selected) ?? recent[0];
  if (!active) return null;

  const chronological = [...recent].reverse();
  const metrics = [['revenue', '营业收入'], ['netProfit', '归母净利润']];
  const unit = t('亿元');
  const formatted = value => Number.isFinite(value) ? numeral(value, 1e8) : t('未披露');
  const layout = { '--fe-columns': chronological.length };

  return jsxs('figure', {
    className: 'ew-fund-compare ew-fund-earnings', 'data-financial-design': 'earnings',
    'data-financial-fundamental-chart': '', 'aria-label': t('报告期财务走势'),
    style: layout, children: [
      jsxs('figcaption', { className: 'ew-fe-caption', children: [
        jsx('span', { children: (annual ? '' : t('累计') + ' · ') + unit + ' · ' + t('独立刻度') }),
        sameCutoff && jsx('span', { children: t('同报告期截止日') + ' ' + cutoff })
      ] }),
      ...metrics.map(([field, label]) => {
        const values = chronological.map(row => row[field]).filter(Number.isFinite);
        const low = Math.min(0, ...values), high = Math.max(0, ...values);
        const extent = high - low;
        const toY = value => extent ? (high - value) * 100 / extent : 100;
        const zero = toY(0);
        const tick = value => numeral(value, 1e8, value === 0 || Math.abs(value) >= 1e11 ? 0 : Math.abs(value) < 1e8 ? 2 : 1);
        return jsxs('div', { className: 'ew-fe-metric', 'data-metric': field, children: [
          jsxs('div', { className: 'ew-fe-metric-head', children: [
            jsx('span', { children: t(label) }),
            jsx('strong', { title: active.periodEnd, children: formatted(active[field]) })
          ] }),
          jsxs('div', { className: 'ew-fe-plot', 'aria-hidden': true, children: [
            jsxs('div', { className: 'ew-fe-axis', children: [
              high !== low && jsx('span', { children: tick(high) }),
              zero > 19 && zero < 81 && jsx('span', { className: 'ew-fe-inner-zero', style: { top: zero + '%' }, children: '0' }),
              jsx('span', { className: 'ew-fe-axis-low', children: tick(low) })
            ] }),
            jsx('div', {
              className: 'ew-fe-bars', style: { '--fe-zero': zero + '%' },
              children: chronological.map(row => {
                const value = row[field], missing = !Number.isFinite(value);
                const state = missing ? 'missing' : value === 0 ? 'zero' : 'value';
                return jsx('div', {
                  className: 'ew-fe-column', 'data-current': row === active,
                  'data-mark': state, 'data-sign': value < 0 ? 'negative' : undefined,
                  onClick: () => setSelected(row.periodEnd),
                  title: row.periodEnd + ' · ' + formatted(value),
                  children: jsx('i', {
                    style: missing ? { top: '50%' } : {
                      top: Math.min(zero, toY(value)) + '%', height: Math.abs(zero - toY(value)) + '%'
                    },
                    children: missing ? '—' : undefined
                  })
                }, row.periodEnd);
              })
            })
          ] })
        ] }, field);
      }),
      jsx('div', { className: 'ew-fe-periods', role: 'group', 'aria-label': t('报告期'),
        children: chronological.map(row => jsx('button', {
          type: 'button', className: 'ew-fe-period', 'aria-pressed': row === active,
          'aria-label': [row.periodEnd, ...metrics.map(([field, label]) => t(label) + ' ' + formatted(row[field]))].join(' · ') + ' · ' + unit,
          onClick: () => setSelected(row.periodEnd), onFocus: () => setSelected(row.periodEnd),
          children: jsxs('time', { dateTime: row.periodEnd, children: [
            jsx('span', { children: row.periodEnd.slice(0, 4) }),
            !annual && !sameCutoff && jsx('small', { children: row.periodEnd.slice(5) })
          ] })
        }, row.periodEnd))
      })
    ]
  });
}

export function FinancialCashConversionView({ rows, period, numeral }) {
  const { jsx, jsxs } = react_jsx_runtime;
  const t = workbenchText;
  const [selected, setSelected] = react.useState();
  const annual = period === 'annual';
  const recent = (annual ? rows.filter(row => row.periodEnd.endsWith('-12-31')) : rows).slice(0, 6);
  const active = recent.find(row => row.periodEnd === selected) ?? recent[0];
  if (!active) return null;

  const fields = [['netProfit', '归母净利润', 'profit'], ['operatingCashFlow', '经营活动现金流净额', 'cash']];
  const values = recent.flatMap(row => fields.map(([field]) => row[field])).filter(Number.isFinite);
  const low = Math.min(0, ...values), high = Math.max(0, ...values);
  const extent = high - low;
  const toX = value => extent ? 100 * (value - low) / extent : 50;
  const zero = toX(0), unit = t('亿元');
  const formatted = value => Number.isFinite(value) ? numeral(value, 1e8) : t('未披露');
  const tick = value => numeral(value, 1e8, value === 0 || Math.abs(value) >= 1e11 ? 0 : Math.abs(value) < 1e8 ? 2 : 1);
  const gapLabel = t('现金流减净利润');

  return jsxs('figure', {
    className: 'ew-fund-compare ew-fund-cash', 'data-financial-design': 'cash-conversion',
    'data-financial-fundamental-chart': '', 'aria-label': t('盈利与现金流'),
    style: { '--fc-zero': zero + '%' }, children: [
      jsx('figcaption', { className: 'ew-fc-values', children: fields.map(([field, label, kind]) =>
        jsxs('div', { className: 'ew-fc-value', children: [
          jsx('i', { className: 'ew-fc-symbol', 'data-series': kind, 'aria-hidden': true }),
          jsx('span', { children: t(label) }),
          jsx('strong', { title: active.periodEnd, children: formatted(active[field]) })
        ] }, field))
      }),
      jsxs('div', { className: 'ew-fc-axis', children: [
        jsx('small', { children: unit }),
        jsxs('div', { className: 'ew-fc-ticks', 'aria-hidden': true, children: [
          extent !== 0 && jsx('span', { children: tick(low) }),
          zero > 16 && zero < 84 && jsx('span', { className: 'ew-fc-inner-zero', children: '0' }),
          extent !== 0 && jsx('span', { children: tick(high) })
        ] }),
        jsx('small', { className: 'ew-fc-gap-label', children: gapLabel })
      ] }),
      jsx('div', { className: 'ew-fc-rows', role: 'group', 'aria-label': t('报告期'), children: recent.map(row => {
        const pair = Number.isFinite(row.netProfit) && Number.isFinite(row.operatingCashFlow);
        const gap = pair ? row.operatingCashFlow - row.netProfit : null;
        const points = fields.flatMap(([field, , kind]) =>
          Number.isFinite(row[field]) ? [{ kind, x: toX(row[field]) }] : []);
        const overlap = pair && Math.abs(points[0].x - points[1].x) < 4;
        const gapText = pair ? (gap > 0 ? '+' : '') + formatted(gap) : '—';
        const description = [row.periodEnd, ...fields.map(([field, label]) => t(label) + ' ' + formatted(row[field])), gapLabel + ' ' + (pair ? gapText : t('未披露'))].join(' · ') + ' · ' + unit;
        return jsxs('button', {
          type: 'button', className: 'ew-fc-row', 'aria-pressed': row === active,
          'aria-label': description, onClick: () => setSelected(row.periodEnd), onFocus: () => setSelected(row.periodEnd),
          children: [
            jsxs('time', { dateTime: row.periodEnd, children: [
              jsx('span', { children: row.periodEnd.slice(0, 4) }),
              !annual && jsx('small', { children: row.periodEnd.slice(5) })
            ] }),
            jsxs('span', { className: 'ew-fc-track', 'data-overlap': overlap, 'aria-hidden': true, children: [
              pair && jsx('i', { className: 'ew-fc-connector', style: {
                left: Math.min(points[0].x, points[1].x) + '%', width: Math.abs(points[0].x - points[1].x) + '%'
              } }),
              ...points.map(({ kind, x }) => jsx('i', {
                className: 'ew-fc-point ew-fc-symbol', 'data-series': kind, style: { left: x + '%' }
              }, kind))
            ] }),
            jsx('strong', { className: 'ew-fc-gap', 'data-missing': !pair, children: gapText })
          ]
        }, row.periodEnd);
      }) })
    ]
  });
}
