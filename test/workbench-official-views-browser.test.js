import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pathToFileURL } from 'node:url'
import { buildResearchHtmlPreview } from '../packages/dsh-research-task-runtime/html-artifact.js'
import { createPublicDataClient } from '../packages/dsh-research-task-runtime/public-data-client.js'
import { preparePublicDataPanel } from '../packages/dsh-research-task-runtime/workbench-public-data.js'

// Deliberately opt in to actual provider calls. Never build an example with
// placeholder values when the service or the browser is offline.
describe.runIf(process.env.EWORK_VERIFY_OFFICIAL_SOURCES==='1'&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('provider-backed workbench views',()=>{
  let browser
  const client=createPublicDataClient()
  beforeAll(async()=>{
    const {chromium}=await import(/* @vite-ignore */pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT).href)
    browser=await chromium.launch({executablePath:process.env.SHERLOCK_TEST_CHROMIUM,headless:true})
  },20000)
  afterAll(async()=>browser?.close())

  async function verify({data,output},check){
    const html=JSON.parse(output).html
    for(const [width,theme] of [[740,'light'],[354,'dark']]){
      const page=await browser.newPage({viewport:{width,height:416},colorScheme:theme,reducedMotion:'reduce'})
      const errors=[]
      page.setDefaultTimeout(5000)
      page.on('pageerror',e=>errors.push(e.message))
      try{
        // The preview requires a secure context for its interaction IDs.
        const url='http://127.0.0.1/component'
        const body=buildResearchHtmlPreview(html,data.title,theme,{workbench:true,notoFont:'runtime'})
        await page.route(url,r=>r.fulfill({contentType:'text/html',body}))
        await page.goto(url)
        const f=page.frameLocator('iframe#preview')
        await f.locator('body').waitFor()
        await page.evaluate(mode=>{
          const target=document.querySelector('iframe#preview').contentWindow
          target.postMessage({type:'sherlock-interaction-state',state:{events:{}},readOnly:false},'*')
          target.postMessage({type:'sherlock-workbench-style',mode,controlTheme:mode},'*')
        },theme)
        await f.locator('html[data-workbench-style="'+theme+'"]').waitFor({state:'attached'})
        const fits=()=>f.locator('body').evaluate(body=>body.scrollWidth<=innerWidth+1)
        expect(await fits()).toBe(true)
        await check(f,data,width)
        expect(await fits()).toBe(true)
        expect(errors).toEqual([])
      }finally{await page.close()}
    }
  }

  it('navigates World Bank annual differences without detaching the active year from the chart',async()=>{
    const parameters={country:'CHN;USA;JPN',indicator:'NY.GDP.MKTP.KD.ZG',start:2016,end:2024}
    const result=await preparePublicDataPanel({type:'chart',title:'实际 GDP 年增速差距',publicData:{
      profile:'world-bank-gap',requests:[{source:'world-bank',parameters_json:JSON.stringify(parameters)}]}},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data)=>{
      const grid=f.getByRole('grid'),selection=grid.locator('td[aria-selected=true]')
      await grid.waitFor()
      expect(await grid.locator('tbody tr').count()).toBe(data.labels.length)
      expect(await grid.locator('td').count()).toBe(data.labels.length*data.series.length)
      const fills=await grid.locator('td').evaluateAll(cells=>cells.map(el=>getComputedStyle(el).backgroundColor))
      expect(new Set(fills).size).toBeGreaterThan(2)
      await grid.press('End')
      await grid.press('ArrowRight')
      await grid.press('ArrowUp')
      const i=data.labels.length-2
      expect(await selection.getAttribute('id')).toBe('comparison-'+i+'-1')
      expect(await selection.getAttribute('title')).toContain(data.labels[i])
      expect(await f.locator('.comparison-value').textContent()).toContain(data.labels[i])
      await grid.press('Enter')
      await f.locator('svg.template-chart').waitFor()
      expect(await f.locator('.chart-readout-category').textContent()).toBe(data.labels[i])
      await f.getByRole('button',{name:'矩阵',exact:true}).click()
      expect(await selection.getAttribute('id')).toBe('comparison-'+i+'-1')
    })
  },60000)

  it('keeps selected quotes readable while scrolling columns, sorting and filtering a live table',async()=>{
    const pairs=['XBTUSD','ETHUSD','SOLUSD','XRPUSD','XDGUSD']
    const result=await preparePublicDataPanel({type:'market',title:'即时报价',
      publicData:{profile:'crypto-quotes',requests:[{source:'kraken-ticker',parameters_json:JSON.stringify({pairs})}]}},client)
    await verify(result,async(f,data,width)=>{
      const pane=f.locator('.market-table-wrap')
      const rows=pane.locator('tbody tr')
      const row=pane.locator('tbody tr[aria-selected=true]')
      const disclosure=f.locator('details[data-row-reader]')
      const key=disclosure.locator('.table-reading-key')
      const check=async()=>{
        const values=await row.locator('td').allTextContents()
        expect(await key.textContent()).toBe(values[0])
        expect(await disclosure.locator('dd').allTextContents()).toEqual(values.slice(1))
      }
      await disclosure.locator('dd').first().waitFor({state:'attached'})
      expect(await rows.count()).toBe(data.rows.length)
      if(width<400){
        const next=f.locator('button[aria-label="查看右侧列"]')
        await next.waitFor()
        await disclosure.locator('dd').first().waitFor()
        const x=await row.locator('td').first().evaluate(el=>el.getBoundingClientRect().left)
        await next.click()
        expect(await pane.evaluate(el=>el.scrollLeft)).toBeGreaterThan(15)
        expect(await row.locator('td').first().evaluate(el=>el.getBoundingClientRect().left)).toBeCloseTo(x,0)
        await f.locator('button[aria-label="查看左侧列"]').click()
      }
      await rows.first().focus()
      await rows.first().press('ArrowDown')
      await check()
      await pane.locator('th button').nth(1).click()
      await check()
      const search=f.locator('[data-market-search]')
      await search.fill(data.rows.at(-1)[0])
      expect(await pane.locator('tbody tr:not([hidden])').count()).toBe(1)
      await check()
      await search.fill('')
      expect(await pane.locator('tbody tr:not([hidden])').count()).toBe(data.rows.length)
      await check()
    })
  },60000)

  it('keeps currency conversions on aligned rows with a shared zero and the original amounts',async()=>{
    const amounts=['JPY','USD','CHF'].map(currency=>({currency,amount:100}))
    const result=await preparePublicDataPanel({type:'kpi',title:'外币换算',
      publicData:{profile:'ecb-cny-conversion',window:'14d',amounts}},client)
    await verify(result,async(f,data)=>{
      const grid=f.locator('.indicator-grid.conversion')
      const rows=grid.locator('.indicator-tile')
      const max=Math.max(...data.items.map(row=>Math.abs(row.区间涨跌幅)))
      expect(await rows.count()).toBe(amounts.length)
      expect(await grid.locator('details[open]').count()).toBe(0)
      for(const [i,item] of data.items.entries()){
        const row=rows.nth(i)
        expect(await row.evaluate(el=>el.clientWidth/el.parentElement.clientWidth)).toBeGreaterThan(.95)
        expect(await row.locator('.indicator-label').textContent()).toBe(item.label)
        expect(await row.locator('.indicator-change').textContent()).toBe(item.change)
        const bar=await row.locator('.comparison-track').evaluate(el=>
          ['--zero','--from','--length'].map(name=>parseFloat(el.style.getPropertyValue(name))))
        if(max){
          const d=item.区间涨跌幅/max*50
          expect(bar[0]).toBe(50)
          expect(bar[1]).toBeCloseTo(50+Math.min(0,d),2)
          expect(bar[2]).toBeCloseTo(Math.abs(d),2)
        }
        const toggle=row.locator('summary')
        await toggle.click()
        const details=await row.locator('.indicator-fields').innerText()
        expect(details.replaceAll(',','')).toContain(String(item.变动金额)+' 元')
        expect(details).toContain(item.最高日)
        await toggle.press('Enter')
        expect(await grid.locator('details[open]').count()).toBe(0)
      }
    })
  },60000)

  it('places the latest ECB quote inside each verified range with inspectable source fields',async()=>{
    const result=await preparePublicDataPanel({type:'kpi',title:'人民币参考汇率',
      publicData:{profile:'ecb-cny-summary',window:'1m'}},client)
    await verify(result,async(f,data)=>{
      const groups=f.locator('.range-group')
      const heading=await f.locator('.indicator-heading').textContent()
      expect(heading).toContain(data.sources[0].name)
      expect(heading).toContain(data.range)
      expect(await groups.count()).toBe(data.items.length/3)
      for(let i=0;i<data.items.length/3;i++){
        const group=groups.nth(i),quote=data.items[3*i],range=data.items[3*i+1]
        expect(await group.evaluate(el=>el.clientWidth)).toBeGreaterThan(240)
        expect(await group.locator('details[open]').count()).toBe(0)
        expect(await group.locator('.indicator-tile').count()).toBe(3)
        if(range.最高>range.最低){
          const ratio=100*(quote.value-range.最低)/(range.最高-range.最低)
          const marker=group.locator('.range-track i')
          expect(await marker.evaluate(el=>parseFloat(el.style.left))).toBeCloseTo(ratio,3)
        }
        const first=group.locator('summary').first()
        await first.click()
        expect(await group.locator('details[open]').count()).toBe(1)
        await first.press('Enter')
        expect(await group.locator('details[open]').count()).toBe(0)
      }
    })
  },60000)
})
