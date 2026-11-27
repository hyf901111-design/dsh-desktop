import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { build } from 'esbuild'
import { FinancialCashConversionView, FinancialEarningsView } from '../scripts/lib/financial-fundamentals-comparisons.mjs'

it('renders serialized native charts with signed, zero, and missing points on wide and narrow panels', async () => {
  const [core, charts, dictionary] = await Promise.all([
    readFile('scripts/lib/financial-widget.css', 'utf8'),
    readFile('scripts/lib/financial-fundamentals-comparisons.css', 'utf8'),
    readFile('packages/dsh-research-task-runtime/financial-widget-ui-copy.json', 'utf8')
  ])
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import * as react from 'react';
    import * as jsx from 'react/jsx-runtime';
    import { createRoot } from 'react-dom/client';
    const translation = ${dictionary};
    const t = key => document.documentElement.lang === 'en' ? translation[key] ?? key : key;
    const sources = ${JSON.stringify([FinancialEarningsView.toString(), FinancialCashConversionView.toString()])};
    const [Earnings, Cash] = new Function('react_jsx_runtime', 'workbenchText', 'react', 'return [' + sources.join(',') + ']')(jsx, t, react);
    const rows = [
      ['2026-09-30',183.8,4.5,12.9], ['2026-06-30',122.6,2.2,2.2], ['2026-03-31',51.4,-1.5,null],
      ['2025-12-31',225.1,5.1,8.3], ['2025-09-30',169.5,-3.2,-0.4],
      ['2025-06-30',110.1,0,0], ['2024-09-30',149.2,0,0], ['2023-09-30',null,2.9,4.8]
    ].map(([periodEnd,revenue,netProfit,operatingCashFlow])=>({periodEnd,disclosedAt:'2026-11-17',
      revenue:revenue===null?null:revenue*1e8,netProfit:netProfit*1e8,
      operatingCashFlow:operatingCashFlow===null?null:operatingCashFlow*1e8}));
    const numeral = (value,scale=1,digits=2) => (value/scale).toLocaleString('en-US',{
      minimumFractionDigits:digits,maximumFractionDigits:digits
    });
    const root = createRoot(document.querySelector('#root'));
    window.renderFinancialCharts = (language, theme, period) => {
      document.documentElement.lang = language;
      document.querySelector('#root').dataset.financialTheme = theme;
      const frame = (title,View) => jsx.jsxs('section',{'data-research-node-id':title,children:[
        jsx.jsx('h2',{children:t(title)}),
        jsx.jsx('div',{className:'ew-financial-widget',children:jsx.jsx(View,{period,rows,numeral})})
      ]}, title);
      root.render(jsx.jsxs(react.Fragment,{children:[frame('业绩趋势',Earnings),frame('盈利与现金流',Cash)]}));
    };
  ` }, platform: 'browser', bundle: true, write: false, define: { 'process.env.NODE_ENV': '"production"' } })
  const pw = await import(process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js')
  const browser = await pw.chromium.launch({ headless: true, executablePath: process.env.SHERLOCK_TEST_CHROMIUM ||
    '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 440 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setContent(`<!doctype html><meta charset=utf-8><style>${core}${charts}
      *{box-sizing:border-box}body{margin:0;font:12px/16px system-ui;background:#e9edf3}
      #root{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:12px;background:var(--fw-row)}
      section{min-width:0;border:1px solid var(--fw-border);border-radius:8px;overflow:hidden;background:var(--fw-card)}
      section>h2{font-size:13px;margin:0;padding:10px 12px;color:var(--fw-text);border-bottom:1px solid var(--fw-grid)}
      .ew-financial-widget .ew-fund-compare{margin:8px 0 0}
      .ew-financial-widget{min-height:335px}
      @media(max-width:580px){
        #root{grid-template-columns:1fr}
        .ew-financial-widget:has(.ew-fund-earnings){min-height:265px}
        .ew-financial-widget:has(.ew-fund-cash){min-height:325px}
      }
    </style><main id="root" data-ework-grid></main>`)
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    await page.evaluate(() => window.renderFinancialCharts('zh', 'light', 'reported'))
    const earnings = page.locator('[data-financial-design="earnings"]'), cash = page.locator('[data-financial-design="cash-conversion"]')
    await earnings.waitFor()
    expect(await earnings.locator('.ew-fe-periods time').evaluateAll(times => times.map(t => t.dateTime)))
      .toEqual(['2023-09-30','2024-09-30','2025-09-30','2026-09-30'])
    expect(await earnings.locator('[data-metric="revenue"] strong').textContent()).toBe('183.80')
    expect(await earnings.locator('[data-mark="missing"]').count()).toBe(1)
    expect(await earnings.locator('[data-mark="zero"]').count()).toBe(1)
    expect(await earnings.locator('[data-sign="negative"]').count()).toBe(1)
    expect(await cash.locator('.ew-fc-row').first().locator('.ew-fc-gap').textContent()).toBe('+8.40')
    expect(await cash.locator('.ew-fc-row').nth(2).locator('.ew-fc-point').count()).toBe(1)
    expect(await cash.locator('[data-overlap="true"]').count()).toBe(2)
    if (process.env.SHERLOCK_FUNDAMENTALS_SCREENSHOTS) await page.screenshot({
      path: join(process.env.SHERLOCK_FUNDAMENTALS_SCREENSHOTS, 'financial-comparisons-wide.png'), fullPage: true
    })

    await earnings.getByRole('button', { name: /2025-09-30/ }).focus()
    expect(await earnings.locator('[data-metric="netProfit"] strong').textContent()).toBe('-3.20')
    await cash.getByRole('button', { name: /2026-03-31/ }).click()
    expect(await cash.locator('.ew-fc-value strong').allTextContents()).toEqual(['-1.50', '未披露'])
    await page.setViewportSize({ width: 338, height: 780 })
    await page.evaluate(() => window.renderFinancialCharts('en', 'dark', 'reported'))
    await expect.poll(() => cash.getAttribute('aria-label')).toBe('Earnings and cash flow')
    expect(await page.locator('.ew-fund-compare').evaluateAll(blocks => blocks.every(block =>
      block.scrollWidth <= block.clientWidth + 1))).toBe(true)
    const active = cash.locator('.ew-fc-row[aria-pressed="true"]')
    expect((await active.boundingBox()).height).toBeGreaterThanOrEqual(35)
    expect(await active.evaluate(row => getComputedStyle(row).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    const lastRow = await cash.locator('.ew-fc-row').last().boundingBox()
    const card = await cash.locator('xpath=ancestor::section').boundingBox()
    expect(lastRow.y + lastRow.height).toBeLessThanOrEqual(card.y + card.height)
    if (process.env.SHERLOCK_FUNDAMENTALS_SCREENSHOTS) await page.screenshot({
      path: join(process.env.SHERLOCK_FUNDAMENTALS_SCREENSHOTS, 'financial-comparisons-narrow-dark.png'), fullPage: true
    })

    await page.evaluate(() => window.renderFinancialCharts('en', 'dark', 'annual'))
    await expect.poll(() => earnings.locator('.ew-fe-periods time').allTextContents()).toEqual(['2025'])
    expect(await cash.locator('.ew-fc-row').count()).toBe(1)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 15000)
