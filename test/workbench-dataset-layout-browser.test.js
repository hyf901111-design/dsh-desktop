import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {it,expect} from 'vitest'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'

// Use a real completed multi-issuer annual filing table with an automatically
// derived ID, period filter and announcement dates, saved by a board session.
const receipt=process.env.EWORK_VERIFY_ANNUAL_DATASET
it.runIf(receipt&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('sizes saved unpaged records to each group, selection and search',async()=>{
  const {plan,cards}=JSON.parse(readFileSync(receipt,'utf8'))
  expect(plan.dataMode).not.toBe('simulated')
  const output=cards.find(c=>c.status==='completed'&&c.output?.html?.includes('data-view-filter="period"')&&c.output.html.includes('data-view-sort="revenue"'))?.output
  const {dataset}=JSON.parse(output.html.match(/<script id="dataset-view-source" type="application\/json">([^<]+)<\/script>/)[1])
  const names=new Set(dataset.records.map(row=>row.name))
  expect(names.size).toBeGreaterThan(1)
  const preview=buildResearchHtmlPreview(output.html,output.title,'light',{workbench:true,notoFont:'runtime'})
  const {chromium}=await import(/* @vite-ignore */pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT).href)
  const browser=await chromium.launch({headless:true,executablePath:process.env.SHERLOCK_TEST_CHROMIUM})
  try{
    const page=await browser.newPage({viewport:{width:650,height:760}})
    await page.setContent('<style>body{margin:0}iframe{width:100%;height:410px;border:0}</style><iframe sandbox="allow-scripts"></iframe>')
    await page.evaluate(html=>{
      const frame=document.querySelector('iframe')
      addEventListener('message',e=>{
        if(e.source===frame.contentWindow&&e.data?.type==='sherlock-workbench-content-size')window.latestSize=e.data
      })
      frame.srcdoc=html
    },preview)
    const f=page.frameLocator('iframe').frameLocator('iframe')
    await f.locator('.dv-shell').waitFor()
    await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage({
      type:'sherlock-component-context',shared:false,online:true,readOnly:false,userId:'local'
    },'*'))
    const search=f.locator('.dv-search:enabled'),key=f.locator('[data-toggle-record-key]')
    await search.waitFor()
    const checkHeight=async()=>{
      await expect.poll(async()=>{
        const report=await page.evaluate(()=>window.latestSize)
        if(!report?.intrinsicTable)return false
        const body=await f.locator('body').boundingBox()
        return Math.abs(body.height-report.height)<=1
      }).toBe(true)
      return page.evaluate(()=>window.latestSize.height)
    }
    const full=await checkHeight()
    expect(await f.locator('[data-view-page-size]').count()).toBe(0)
    expect(await f.locator('tbody tr[data-record-break]').count()).toBe(names.size-1)
    const first=f.locator('tbody tr').first(),id=first.locator('.dv-identity')
    expect(await id.isVisible()).toBe(false)
    await key.click()
    expect(await id.innerText()).toBe(dataset.records[0].id)
    await key.press('Space')
    expect(await id.isVisible()).toBe(false)
    await first.press('Enter')
    await f.locator('.dv-detail dd').first().waitFor()
    expect(await checkHeight()).toBeGreaterThan(full)
    await first.press('Enter')
    await f.locator('.dv-detail dd').first().waitFor({state:'detached'})
    expect(await checkHeight()).toBe(full)
    await search.fill(dataset.records[0].name)
    await expect.poll(()=>f.locator('tbody tr').count()).toBe(dataset.records.filter(r=>r.name===dataset.records[0].name).length)
    expect(await f.locator('tbody tr[data-record-break]').count()).toBe(0)
    expect(await checkHeight()).toBeLessThan(full)
    await search.clear()
    await expect.poll(()=>f.locator('tbody tr[data-record-break]').count()).toBe(names.size-1)
    expect(await checkHeight()).toBe(full)
    for(const width of [360,1100]){
      await page.setViewportSize({width,height:760})
      const period=await f.locator('[data-view-filter="period"]').boundingBox()
      const table=await f.locator('.dv-table-wrap').boundingBox()
      const controls=await f.locator('.dv-toolbar').boundingBox()
      expect(period.x+period.width).toBeCloseTo(table.x+table.width,0)
      expect(table.y-controls.y-controls.height).toBeGreaterThan(6)
      expect(await f.locator('html').evaluate(n=>n.scrollWidth-n.clientWidth)).toBe(0)
    }
  }finally{await browser.close()}
},30000)
