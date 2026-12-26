import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {it,expect} from 'vitest'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'

// Use completed research receipts. Keep all labels, units, missing values and
// source items exactly as the original providers returned them.
const annual=process.env.EWORK_VERIFY_GDP_COMPARISON
const withPlot=async(file,variant,check)=>{
  const {plan,cards}=JSON.parse(readFileSync(file,'utf8'))
  expect(plan.dataMode).not.toBe('simulated')
  const {html,title}=cards.find(c=>c.status==='completed'&&c.output?.html?.includes('data-chart-template="'+variant+'"')).output
  const {data}=JSON.parse(html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/)[1])
  const preview=buildResearchHtmlPreview(html,title,'light',{workbench:true,notoFont:'runtime'})
  const {chromium}=await import(/* @vite-ignore */pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT).href)
  const browser=await chromium.launch({headless:true,executablePath:process.env.SHERLOCK_TEST_CHROMIUM})
  try{
    const page=await browser.newPage({viewport:{width:540,height:850}})
    page.setDefaultTimeout(4500)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('http://127.0.0.1/board',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'}))
    await page.goto('http://127.0.0.1/board')
    await page.setContent('<style>body{margin:0}iframe{width:100%;height:650px;border:0}</style><iframe sandbox="allow-scripts"></iframe>')
    await page.evaluate(source=>{
      const frame=document.querySelector('iframe')
      window.sizes=[]
      window.onmessage=e=>{
        if(e.source!==frame.contentWindow||e.data?.type!=='sherlock-workbench-content-size'||!e.data.intrinsicMetrics)return
        window.sizes.push(e.data)
        frame.style.height=e.data.height+'px'
      }
      frame.srcdoc=source
    },preview)
    const f=page.frameLocator('iframe').frameLocator('iframe')
    await f.locator('body[data-chart-template]').waitFor()
    await page.locator('iframe').evaluate(el=>el.contentWindow.postMessage({
      type:'sherlock-interaction-state',state:{events:{}},readOnly:false
    },'*'))
    const fit=async()=>{
      // A stable target allows the host to resize once rather than repeatedly
      // reclaiming the height of its previous viewport.
      let previous=-1
      await expect.poll(async()=>{
        const sizes=await page.evaluate(()=>window.sizes)
        const same=previous===sizes.length
        previous=sizes.length
        if(!same||!sizes.length||sizes.at(-1).width!==page.viewportSize().width)return false
        return f.locator('body').evaluate((el,h)=>Math.abs(innerHeight-h)<=1&&
          Math.abs(el.getBoundingClientRect().height-innerHeight)<=3&&
          document.documentElement.scrollWidth<=innerWidth+1,sizes.at(-1).height)
      },{interval:260,timeout:4600}).toBe(true)
      return page.evaluate(()=>window.sizes.at(-1).height)
    }
    await check({page,f,data,fit})
    expect(errors).toEqual([])
  }finally{await browser.close()}
}

it.runIf(annual&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('fits the same saved annual series as a chart, matrix and expanded table',async()=>{
  await withPlot(annual,'groupedBar',async({page,f,data,fit})=>{
    const mode=f.locator('.comparison-switch button')
    const plot=f.locator('svg.template-chart')
    const labels=f.locator('.chart-amount')
    for(const width of [322,376,560,904]){
      await page.setViewportSize({width,height:850})
      await plot.waitFor()
      const before=await fit()
      expect(await labels.count()).toBe(data.series.length)
      const year=await f.locator('.chart-readout-category').textContent()
      const at=data.labels.indexOf(year)
      expect(at).toBeGreaterThanOrEqual(0)
      for(const [i,series]of data.series.entries()){
        const amount=labels.nth(i)
        expect(await amount.textContent()).toBe(series.values[at]+' '+data.unit)
        expect(await amount.evaluate(el=>el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)+3)).toBe(true)
      }
      await mode.last().click()
      await f.locator('.comparison-map').waitFor({timeout:2500})
      await fit()
      await mode.first().click()
      await plot.waitFor()
      expect(await fit()).toBe(before)
      const table=f.locator('.component-reading-tabs .component-reading-toggle')
      await table.click()
      const expanded=await fit()
      expect(expanded).toBeGreaterThan(before)
      await table.click()
      expect(await fit()).toBe(before)
    }
  })
},40000)
