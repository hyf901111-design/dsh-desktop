import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {it,expect} from 'vitest'
import {acceptArtifactOutput} from '../packages/dsh-research-task-runtime/artifact-output.js'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'

// Use completed research receipts. Keep all labels, units, missing values and
// source items exactly as the original providers returned them.
const annual=process.env.EWORK_VERIFY_GDP_COMPARISON
const withPlot=async(file,variant,check,regenerate=null)=>{
  const {plan,cards}=JSON.parse(readFileSync(file,'utf8'))
  expect(plan.dataMode).not.toBe('simulated')
  const {html,title}=cards.find(c=>c.status==='completed'&&c.output?.html?.includes('data-chart-template="'+variant+'"')).output
  const {data}=JSON.parse(html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/)[1])
  const content=regenerate?JSON.parse(acceptArtifactOutput(JSON.stringify(regenerate==='source'?data:{...data,highlight:regenerate}))).html:html
  const preview=buildResearchHtmlPreview(content,title,regenerate?'dark':'light',{workbench:true,notoFont:'runtime'})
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

const matrixSeries=process.env.EWORK_VERIFY_LONG_MATRIX
it.runIf(matrixSeries&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('keeps whole observations below the sticky matrix header on Home, End and resize',async()=>{
  await withPlot(matrixSeries,'line',async({page,f,fit,data})=>{
    const map=f.locator('.comparison-map')
    const table=map.locator('[role=grid]')
    await page.locator('iframe').evaluate(el=>el.contentWindow.postMessage({
      type:'sherlock-workbench-selection',selected:true
    },'*'))
    await f.locator('html[data-workbench-selected="true"]').waitFor({state:'attached',timeout:3000})
    await f.locator('.comparison-switch button').last().click()
    const geometry=()=>map.evaluate(el=>{
      const tab=el.querySelector('table')
      const head=tab.tHead.rows[0].cells[0].getBoundingClientRect()
      const box=el.getBoundingClientRect()
      const bottom=box.top+el.clientTop+el.clientHeight
      const cell=tab.querySelector('td[aria-selected=true]')
      const active=cell.getBoundingClientRect()
      const straddles=y=>[...tab.tBodies[0].rows].some(tr=>{
        const r=tr.getBoundingClientRect()
        return r.top<y-.5&&r.bottom>y+.5
      })
      return {
        partial:straddles(head.bottom)||straddles(bottom),
        // A stale template padding can land the first row 12px under a
        // shorter sticky heading even when the viewport exactly fits.
        snap:Math.abs(parseFloat(getComputedStyle(el).scrollPaddingTop)-head.height)<.51&&
          parseFloat(getComputedStyle(el).scrollPaddingBottom)===0,
        index:cell.parentNode.sectionRowIndex,
        visible:active.top>=head.bottom-.5&&active.bottom<=bottom+.5&&active.left>=head.right-.5,
        separated:getComputedStyle(tab.tBodies[0].rows[0].cells[1]).boxShadow!=='none',
        scroll:el.scrollHeight>el.clientHeight
      }
    })
    for(const width of [832,320,480]){
      await page.setViewportSize({width,height:850})
      await fit()
      await expect.poll(geometry).toMatchObject({visible:true,snap:true,partial:false})
      await table.press('Home')
      await map.hover()
      await page.mouse.wheel(0,81)
      await expect.poll(()=>map.evaluate(el=>el.scrollTop)).toBeGreaterThan(20)
      await expect.poll(geometry).toMatchObject({partial:false})
      const last=data.labels.length-1
      for(const [key,index] of [['End',last],['Home',0],['ArrowDown',1],['End',last],['ArrowUp',last-1]]){
        await table.press(key)
        await expect.poll(geometry).toMatchObject({index,visible:true,scroll:true,partial:false,separated:true})
      }
    }
  },'source')
},30000)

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

const seismic=process.env.EWORK_VERIFY_DEPTH_SCATTER
it.runIf(seismic&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('keeps coincident USGS events and reapplies a declared depth cutoff to the actual observations',async()=>{
  const rule={axis:'y',op:'lt',value:30}
  for(const regeneration of [null,rule]){
    await withPlot(seismic,'scatter',async({page,f,data,fit})=>{
      const svg=f.locator('svg.special-chart')
      const text=f.locator('.chart-summary')
      const cutoff=f.locator('.scatter-condition input')
      const op=f.locator('.scatter-condition select')
      const reset=f.locator('.scatter-condition button')
      await cutoff.waitFor()
      const {points}=data
      expect(points.length).toBe(17)
      expect(points.filter(p=>p.y<rule.value).length).toBe(9)
      const table=f.locator('.chart-table tbody tr')
      const matches=async predicate=>{
        const hits=points.filter(predicate)
        await expect.poll(()=>text.textContent()).toBe('符合 '+hits.length+' / '+points.length+' 条')
        expect(await svg.locator('.point').count()).toBe(points.length)
        expect(await svg.locator('.scatter-match').count()).toBe(hits.length)
        expect(await table.count()).toBe(points.length)
        const actual=await f.locator('.chart-table tbody tr[data-match] td:first-child').allTextContents()
        expect(actual).toEqual(hits.map(p=>p.label))
        const counts=new Map()
        for(const row of points){
          const key=row.x+','+row.y
          counts.set(key,(counts.get(key)||0)+1)
        }
        expect((await svg.locator('.scatter-tally').allTextContents()).map(Number).sort())
          .toEqual([...counts.values()].filter(n=>n>1).sort())
      }
      for(const width of [206,306,377,665]){
        await page.setViewportSize({width,height:850})
        await fit()
        const label=await text.boundingBox()
        const controls=await f.locator('.scatter-condition').boundingBox()
        expect(controls.x+controls.width).toBeCloseTo(width-10,0)
        expect(controls.height).toBeLessThanOrEqual(30)
        const ticks=await svg.locator('.scatter-x-tick').evaluateAll(nodes=>nodes.map(t=>{
          const b=t.getBoundingClientRect();return [b.left,b.right]
        }))
        expect(ticks.length).toBeGreaterThanOrEqual(width>=650?8:3)
        for(const [j,[left,right]] of ticks.entries()){
          expect(left).toBeGreaterThan(j?ticks[j-1][1]+4:0)
          expect(right).toBeLessThan(width)
        }
        const zone=await svg.locator('.scatter-zone').boundingBox()
        const boundary=await svg.locator('.scatter-guide').boundingBox()
        expect(zone.y).toBeCloseTo(boundary.y+boundary.height/2,1)
        expect(zone.height).toBeGreaterThan(0)
        expect(await svg.locator('.scatter-outlier').textContent()).toContain(String(Math.max(...points.map(p=>p.y))))
        expect(label.x).toBeCloseTo(10,0)
        expect(controls.y+2>=label.y+label.height||controls.x>label.x+label.width).toBe(true)
        await matches(p=>p.y<rule.value)
      }
      const stable=await svg.boundingBox()
      await svg.press('Home')
      expect(await f.locator('.chart-method').textContent()).toContain(points[0].label)
      await matches(p=>p.y<rule.value)
      expect((await svg.boundingBox()).y).toBe(stable.y)
      const twin=points.findIndex((p,i)=>i>0&&p.x===points[0].x&&p.y===points[0].y)
      expect(twin).toBeGreaterThan(0)
      await svg.press('Enter')
      const detail=f.locator('.chart-method.scatter-inspection')
      expect(await detail.locator('strong').textContent()).toBe(points[twin].label)
      expect(await detail.locator('.scatter-index').textContent()).toContain('2/2')
      const first=await svg.locator('[data-inspect="0"] .point').boundingBox()
      await svg.click({position:{x:first.x+first.width/2-stable.x,y:first.y+first.height/2-stable.y}})
      expect(await detail.locator('strong').textContent()).toBe(points[0].label)
      expect(await detail.locator('.scatter-index').textContent()).toContain('1/2')
      await svg.press('Escape')
      const mode=points.map(p=>p.y).sort((a,b)=>points.filter(p=>p.y===b).length-points.filter(p=>p.y===a).length)[0]
      await cutoff.fill(String(mode))
      await cutoff.press('Enter')
      await matches(p=>p.y<mode)
      await op.selectOption('lte')
      await matches(p=>p.y<=mode)
      await op.selectOption('gt')
      await matches(p=>p.y>mode)
      await reset.click()
      await matches(p=>p.y<rule.value)
      expect(await reset.isDisabled()).toBe(true)
      const summary=f.locator('details summary').first()
      const before=await fit()
      await summary.click()
      expect(await fit()).toBeGreaterThan(before)
      await summary.click()
      expect(await fit()).toBe(before)
    },regeneration)
  }
},42000)

const repositoryChart=process.env.EWORK_VERIFY_PROJECT_BARS
it.runIf(repositoryChart&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('keeps repository labels, selected values and the legend readable on a narrow saved chart',async()=>{
  await withPlot(repositoryChart,'horizontal',async({page,f,data,fit})=>{
    const svg=f.locator('svg.template-chart')
    const selected=f.locator('.chart-readout-category')
    expect(data.labels.every(v=>v.includes('/'))).toBe(true)
    const labels=async()=>svg.evaluate(el=>{
      const box=el.getBoundingClientRect()
      const titles=[...el.querySelectorAll('text > title')].map(t=>t.parentElement)
      const field=el.parentElement
      const rect=s=>field.querySelector(s).getBoundingClientRect()
      const unit=rect('.chart-context'),legend=rect('.legend')
      const name=rect('.chart-readout-category'),value=rect('.chart-readout-series')
      return {
        text:titles.map(t=>[...t.childNodes].slice(1).map(n=>n.textContent).join('')),
        spill:titles.some(t=>t.getBoundingClientRect().left<box.left-1),
        scale:Math.abs(box.width-el.viewBox.baseVal.width),
        top:Math.abs(unit.top+unit.height/2-legend.top-legend.height/2),
        row:Math.min(name.bottom,value.bottom)-Math.max(name.top,value.top)
      }
    })
    for(const width of [228,320,582]){
      await page.setViewportSize({width,height:730})
      await fit()
      const layout=await labels()
      expect(layout.text).toEqual(data.labels)
      expect(layout.scale).toBeLessThan(2)
      expect(layout.spill).toBe(false)
      expect(layout.top).toBeLessThan(3)
      expect(layout.row).toBeGreaterThan(5)
      for(const [index,label] of data.labels.entries()){
        await svg.press(index?'ArrowDown':'Home')
        expect(await selected.textContent()).toBe(label)
        expect(await f.locator('.chart-amount strong').textContent()).toBe(String(data.series[0].values[index]))
      }
    }
  })
},30000)
