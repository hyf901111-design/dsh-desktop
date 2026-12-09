import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { it, expect } from 'vitest'
import { WORKBENCH_DISCLOSURE_CSS } from '../packages/dsh-research-task-runtime/workbench-presentation.js'
import { FinancialReleaseSummary, FinancialDividendTimeline } from '../scripts/lib/financial-fundamentals-reading.mjs'

it('renders the serialized reports and dividend disclosure timeline at desktop and narrow widths', async () => {
 const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
 const browser = await playwright.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
 try {
  const page = await browser.newPage({viewport:{width:960,height:820}})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  await page.setContent('<main data-financial-theme="light"></main>')
  const css = await Promise.all(['financial-widget.css','financial-fundamentals-reading.css'].map(name=>readFile(new URL('../scripts/lib/'+name,import.meta.url),'utf8')))
  await page.addStyleTag({content:css.join('\n')+WORKBENCH_DISCLOSURE_CSS+'\nmain {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.ew-financial-widget {height:370px!important;border:1px solid var(--fw-border)}@media(max-width:660px){main{grid-template-columns:minmax(0,1fr)}}'})
  const fixture = await build({stdin:{resolveDir:process.cwd(),contents:`
   import {createRoot} from 'react-dom/client'
   import * as runtime from 'react/jsx-runtime'
   const copy={
    '报告期':'Period ending','披露日期':'Disclosed','累计':'Cumulative','未披露':'Not disclosed','对比报告期':'Comparison period','同比':'YoY',
    '营业收入':'Revenue','归母净利润':'Net profit attributable to shareholders','基本每股收益':'Basic earnings per share',
    '加权净资产收益率':'Weighted return on equity','经营活动现金流净额':'Net cash from operating activities','亿元':'CNY 100M','元 / 股':'CNY / share',
    '按最新公告日排列 · 每股现金分红为税前金额':'By latest announcement date · Cash dividends per share before tax','公告日未披露':'Announcement date unavailable',
    '预案公告日':'Proposal announcement date',
    '来源状态':'Reported status','股权登记日':'Record date','除权除息日':'Ex-dividend date','分红方案':'Distribution plan',
    '财务摘要':'Financial summary','分红记录':'Dividend history','董事会决议通过':'Approved by the board','实施分配':'Distribution implementation'
   }
   const render=source=>new Function('react_jsx_runtime','workbenchText','return '+source)(runtime,key=>copy[key]??key)
   const FinancialReleaseSummary=render(${JSON.stringify(FinancialReleaseSummary.toString())})
   const FinancialDividendTimeline=render(${JSON.stringify(FinancialDividendTimeline.toString())})
   const {jsx,jsxs}=runtime
   const wrap=child=>jsx('div',{className:'ew-financial-widget',children:child})
   const report=(periodEnd,revenue,netProfit)=>({periodEnd,disclosedAt:null,revenue,netProfit,eps:0,roe:null,operatingCashFlow:-2.4e9})
   const reports=[report('2026-09-30',5e9,1.8e8),report('2026-06-30',5e8,14e8),report('2025-09-30',4e9,-1e8)]
   const event=(periodEnd,announcedAt,status,amountPerShare,recordDate=null,exDate=null,plan='',lastAnnouncedAt=null)=>({periodEnd,announcedAt,status,amountPerShare,recordDate,exDate,plan,lastAnnouncedAt})
   const dividends=[
    event('2025-12-31','2026-06-10','实施分配',1.29,'2026-06-14','2026-06-15','已登记'),
    event('2024-12-31','2026-05-30','董事会决议通过',0,'2026-07-26',null,'编辑','2026-06-15'),
    event('2023-12-31','2026-06-15','来源原状态',.15),
    event('2022-12-31',null,null,null)
   ]
   const numeral=(value,scale=1,digits=2)=>Number.isFinite(value)?(value/scale).toFixed(digits):'—'
   createRoot(document.querySelector('main')).render(jsxs(runtime.Fragment,{children:[
    wrap(jsx(FinancialReleaseSummary,{reports,numeral})),wrap(jsx(FinancialDividendTimeline,{dividends,numeral}))
   ]}))
  `},bundle:true,write:false,format:'iife'})
  await page.addScriptTag({content:fixture.outputFiles[0].text})
  const release=page.getByRole('region',{name:'Financial summary'})
  const timeline=page.getByRole('region',{name:'Dividend history'})
  await release.waitFor()
  expect(await release.locator('.ew-release-change').allTextContents()).toEqual(['YoY+25.0%'])
  expect(await release.locator('.ew-release-change').getAttribute('title')).toBe('Comparison period 2025-09-30')
  expect(await release.locator('.ew-release-meta').textContent()).toContain('Not disclosed')
  expect(await release.locator('.ew-release-secondary').textContent()).toContain('0.0000')
  const heroRows=await release.locator('.ew-release-major .ew-release-value').evaluateAll(elements=>elements.map(el=>el.getBoundingClientRect().top))
  expect(Math.abs(heroRows[0]-heroRows[1])).toBeLessThanOrEqual(1)
  expect(await timeline.locator('.ew-dividend-day-stamp').allTextContents()).toEqual(['2026-06-15','2026-06-10','Announcement date unavailable'])
  const proposal=timeline.locator('summary').first()
  expect(await proposal.textContent()).toContain('Reported statusApproved by the board')
  expect(await proposal.textContent()).toContain('0.0000')
  const alignment=await proposal.evaluate(el=>{
   const day=el.closest('.ew-dividend-day'),stamp=day.querySelector('time').getBoundingClientRect()
   const firstLine=el.querySelector('.ew-dividend-sum').getBoundingClientRect(),dot=getComputedStyle(day,'::after')
   return {
    marker:getComputedStyle(el,'::before').content,padding:getComputedStyle(el).paddingInlineStart,
    stampOffset:Math.abs(stamp.top+stamp.height/2-firstLine.top-firstLine.height/2),
    dotOffset:Math.abs(day.getBoundingClientRect().top+parseFloat(dot.top)+parseFloat(dot.height)/2-firstLine.top-firstLine.height/2),
    rowHeight:el.getBoundingClientRect().height
   }
  })
  expect(alignment).toMatchObject({marker:'none',padding:'8px'})
  expect(alignment.stampOffset,JSON.stringify(alignment)).toBeLessThanOrEqual(2)
  expect(alignment.dotOffset).toBeLessThanOrEqual(2)
  expect(alignment.rowHeight).toBeLessThan(60)
  expect(await timeline.locator('.ew-dividend-status strong[data-ui-preserve]').textContent()).toBe('来源原状态')
  await proposal.focus()
  await page.keyboard.press('Enter')
  expect(await timeline.locator('details').first().getAttribute('open')).not.toBeNull()
  expect(await timeline.locator('.ew-dividend-plan [data-ui-preserve]').first().textContent()).toBe('编辑')
  expect(await timeline.getByText('2026-07-26',{exact:true}).isVisible()).toBe(true)
  expect(await timeline.getByText('2026-05-30',{exact:true}).isVisible()).toBe(true)
  expect(await timeline.getByText('Proposal announcement date',{exact:true}).isVisible()).toBe(true)
  await proposal.click()
  expect(await timeline.locator('details').first().getAttribute('open')).toBeNull()
  if(process.env.SHERLOCK_FUNDAMENTAL_DESIGN_EVIDENCE)await page.screenshot({path:process.env.SHERLOCK_FUNDAMENTAL_DESIGN_EVIDENCE+'-wide.png'})
  await page.setViewportSize({width:310,height:820})
  await page.locator('main').evaluate(el=>el.dataset.financialTheme='dark')
  const fits=async card=>card.evaluate(el=>el.scrollWidth<=el.clientWidth+1)
  expect(await fits(release)).toBe(true)
  expect(await fits(timeline)).toBe(true)
  await proposal.click()
  expect(await fits(timeline)).toBe(true)
  expect(await timeline.getByText('2026-07-26',{exact:true}).isVisible()).toBe(true)
  if(process.env.SHERLOCK_FUNDAMENTAL_DESIGN_EVIDENCE)await page.screenshot({path:process.env.SHERLOCK_FUNDAMENTAL_DESIGN_EVIDENCE+'-narrow.png'})
  expect(errors).toEqual([])
 } finally { await browser.close() }
},20000)
