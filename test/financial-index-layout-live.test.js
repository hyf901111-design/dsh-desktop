import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { expect, it, vi } from 'vitest'
import { createPublicFinancialWidgetData } from '../src/main/financial/public-widget-data'
import { starterWatchlistDocument } from '../packages/dsh-research-task-runtime/watchlist-board.js'
import { financialIndexCatalog } from '../packages/dsh-research-task-runtime/financial-index-catalog.js'
import { financialClientFixture } from './helpers/financial-widget-client-fixture.js'

const live = it.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES === '1' &&
  process.env.SHERLOCK_TEST_PLAYWRIGHT && process.env.SHERLOCK_TEST_CHROMIUM)

// The default research board combines six domestic and four US indices.
// Render the actual widget with live quotes, then measure that same response
// across resizes so a market tick cannot disguise a layout regression.
live('keeps market names, quote times and sparklines in their own rows', async () => {
 const symbols = financialIndexCatalog().map(s => s.symbol)
  .filter(s => ['000300','000001','399001','399006','000688','000016','^GSPC','^IXIC','^NDX','^RUT'].includes(s.code))
 expect(symbols).toHaveLength(10)
 const provider = createPublicFinancialWidgetData({identity: () => null})
 const client = await financialClientFixture({financialWidget: {request: q => provider.query(q)}}, {refreshState: true})
 let html, comparison
 try {
  await client.act(async () => {
   const node = client.workspace.createFinancialWidget('indices')
   client.workspace.setArtifacts([{...node, containerSpec: {...node.containerSpec, symbols}}])
  })
  const card = client.host.querySelector('[data-financial-widget="indices"]')
  await vi.waitFor(() => expect(card.querySelectorAll('.ew-indices-grid svg')).toHaveLength(symbols.length), {timeout: 45000})
  html = card.outerHTML
  const views = () => [...card.querySelectorAll('.ew-idx-controls button')]
  expect(views()[0].getAttribute('aria-pressed')).toBe('true')
  await client.event('click', views()[1])
  expect(card.querySelectorAll('[data-index-row]')).toHaveLength(symbols.length)
  const range = card.querySelector('.ew-idx-options')
  if(range.children.length > 1) {
   await client.event('click', range.children[1])
   expect(range.children[1].getAttribute('aria-pressed')).toBe('true')
  }
  comparison = card.outerHTML
  await client.event('click', views()[0])
  expect(card.querySelectorAll('.ew-indices-grid svg')).toHaveLength(symbols.length)
  expect(views()[0].getAttribute('aria-pressed')).toBe('true')
 } finally { await client.dispose() }

 const {chromium} = await import(/* @vite-ignore */pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT).href)
 const browser = await chromium.launch({executablePath: process.env.SHERLOCK_TEST_CHROMIUM})
 try {
  const page = await browser.newPage({viewport: {width: 1200, height: 720}})
  await page.route('**/*', r => r.abort())
  await page.setContent(`<main data-ework-grid>${html}</main>`)
  await page.addStyleTag({content: readFileSync('scripts/lib/financial-widget.css', 'utf8')})
  for(const [width, height, theme] of [[705,224,'dark'], [980,315,'light'], [542,215,'dark'],
    [705,224,'enterprise'], [312,420,'light'], [291,420,'enterprise'], [240,230,'dark']]) {
   const result = await page.locator('main').evaluate((root, [w,h,t]) => {
    root.style.width = w+'px'
    root.style.height = h+'px'
    root.dataset.workbenchStyle = t
    const grid = root.querySelector('.ew-indices-grid')
    const rect = e => e.getBoundingClientRect()
    const errors = []
    for(const tile of grid.children) {
     const name = tile.querySelector(':scope>span')
     const box = rect(tile)
     for(const element of tile.querySelectorAll('span,strong,small,svg')) {
      const r = rect(element)
      if(r.height < 12 || element.scrollWidth > element.clientWidth+1 || r.top < box.top-1 || r.bottom > box.bottom+1 ||
         r.left < box.left-1 || r.right > box.right+1 || element.scrollHeight > element.clientHeight+1)
       errors.push([name.textContent,element.tagName,r.height])
     }
     const chart = rect(tile.querySelector('svg'))
     if([...tile.querySelectorAll('span,strong,small')].some(v => {
      const r = rect(v)
      return r.right > chart.left+1 && r.left < chart.right-1 && r.bottom > chart.top+1 && r.top < chart.bottom-1
     })) errors.push([name.textContent,'overlap'])
    }
    return {errors, horizontal: grid.scrollWidth-grid.clientWidth, vertical: grid.scrollHeight-grid.clientHeight,
     columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length}
   },[width,height,theme])
   expect(result.errors, width+' '+theme).toEqual([])
   expect(result.horizontal).toBeLessThanOrEqual(1)
   if(width === 705 && theme === 'dark') {
    expect(result.columns).toBe(5)
    expect(result.vertical).toBeLessThanOrEqual(1)
   }
  }
  await page.locator('main').evaluate((root, body) => {root.innerHTML=body}, comparison)
  for (const [width, height] of [[312,420],[705,224],[980,315]]) {
   const edges = await page.locator('main').evaluate((root, [w,h]) => {
    root.style.width=w+'px'
    root.style.height=h+'px'
    const box=selector=>root.querySelector(selector).getBoundingClientRect()
    const bar=box('.ew-idx-top')
    const study=box('.ew-idx-study')
    const graph=box('.ew-idx-chart,.ew-idx-missing')
    const list=root.querySelector('.ew-idx-ranking')
    return {
     start: box('.ew-idx-controls').left-bar.left,
     end: bar.right-box('.ew-idx-options').right,
     gap: box('.ew-idx-summary').top-bar.bottom,
     graphHeight: graph.height,
     below: graph.bottom-study.bottom,
     horizontal: list.scrollWidth-list.clientWidth,
     overlaps: [...list.querySelectorAll('.ew-idx-name')].some(n =>
      n.getBoundingClientRect().height > n.parentElement.getBoundingClientRect().height+1)
    }
   },[width,height])
   expect(edges.start).toBeCloseTo(0)
   expect(edges.end).toBeCloseTo(0)
   expect(edges.gap).toBeGreaterThan(0)
   expect(edges.horizontal).toBeLessThanOrEqual(1)
   expect(edges.graphHeight).toBeGreaterThan(60)
   expect(edges.below).toBeLessThanOrEqual(1)
   expect(edges.overlaps).toBe(false)
  }
 } finally { await browser.close() }
}, 70000)

// Use the same symbols, turnover availability and linked selection as a new
// research board. A response without turnover cannot exercise the four fields.
live('keeps the watchlist amounts visible and the linked quote periods right-aligned', async () => {
 const {artifacts} = starterWatchlistDocument('financial-test')
 const provider = createPublicFinancialWidgetData({identity: () => null})
 const client = await financialClientFixture({financialWidget: {request: q => provider.query(q)}}, {refreshState:true})
 let markup
 try {
  const pair = artifacts.filter(a => ['quote','watchlist'].includes(a.containerSpec.widget))
  await client.act(async () => client.workspace.setArtifacts(pair))
  const watch = client.host.querySelector('[data-financial-widget="watchlist"]')
  const quote = client.host.querySelector('[data-financial-widget="quote"]')
  await vi.waitFor(() => {
   expect([...watch.querySelectorAll('.ew-watch-turnover')].some(n=>/\d/.test(n.textContent))).toBe(true)
   expect(quote.querySelector('.ew-price-chart svg')).toBeTruthy()
  }, {timeout:45000})
  expect(quote.querySelector('.ew-quote-controls select')).toBeTruthy()
  markup = [watch.outerHTML,quote.outerHTML]
  const week = [...quote.querySelectorAll('.ew-quote-periods button')].find(n=>n.textContent==='周K')
  await client.event('click',week)
  expect(quote.querySelector('.ew-quote-periods button[aria-pressed=true]').textContent).toBe('周K')
  // Switching periods can replace the plot while fetching the new bars.
  await vi.waitFor(()=>expect(quote.querySelector('.ew-price-chart svg')).toBeTruthy(), {timeout:28000})
 } finally { await client.dispose() }

 const {chromium} = await import(/* @vite-ignore */pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT).href)
 const browser = await chromium.launch({executablePath:process.env.SHERLOCK_TEST_CHROMIUM})
 try {
  const page = await browser.newPage({viewport:{width:1200,height:900}})
  await page.route('**/*',r=>r.abort())
  await page.setContent('<main data-ework-grid>'+markup.map(s=>'<article data-research-node-id>'+s+'</article>').join('')+'</main>')
  await page.addStyleTag({content:readFileSync('scripts/lib/financial-widget.css','utf8')})
  for (const [w,h] of [[240,224],[253,380],[264,263],[284,320],[285,330],[294,403],[345,255],[401,403],[550,450],[900,370]]) {
   const result = await page.evaluate(([w,h])=>{
    const find = s=>document.querySelector(s)
    const rect = s=>{
     const node=find(s)
     if(!node) throw Error('Missing '+s)
     return node.getBoundingClientRect()
    }
    for (const node of document.querySelectorAll('article')) node.style.cssText='width:'+w+'px;height:'+h+'px'
    const table = find('.ew-watch-table'), rows = find('.ew-watch-rows')
    const periods=rect('.ew-quote-periods'), controls=rect('.ew-quote-controls')
    const targets=['.ew-watch-columns','.ew-watch-row'].map(s=>[...find(s).children].map(n=>n.getBoundingClientRect()))
    const overlaps = targets.some(line=>line.some((a,i)=>line.slice(i+1).some(b=>
     Math.min(a.right,b.right)>Math.max(a.left,b.left)+1 && Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1)))
    return {
     overflow:Math.max(table.scrollWidth-table.clientWidth,rows.scrollWidth-rows.clientWidth),
     clipped:[...rows.querySelectorAll('.ew-watch-price,.ew-watch-percent,.ew-watch-turnover')].some(n=>n.clientWidth<1||n.scrollWidth>n.clientWidth+1),
     overlaps,
     end:controls.right-periods.right,
     start:h>240?rect('.ew-quote-indicators').left-controls.left:0,
     chart:rect('.ew-price-chart').height,
     below:rect('.ew-price-chart').bottom-rect('.ew-financial-quote').bottom
    }
   },[w,h])
   expect(result.overflow).toBeLessThanOrEqual(1)
   expect(result.clipped||result.overlaps).toBe(false)
   expect(result.end).toBeCloseTo(0)
   expect(result.start).toBeCloseTo(0)
   expect(result.chart).toBeGreaterThanOrEqual(98)
   expect(result.below).toBeLessThanOrEqual(1)
  }
 } finally { await browser.close() }
}, 70000)
