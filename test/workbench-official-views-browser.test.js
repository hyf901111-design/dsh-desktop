import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import { observationComparison } from '../packages/dsh-research-task-runtime/workbench-observation-page.js'
import { prepareWorkbenchWebpages } from '../packages/dsh-research-task-runtime/workbench-webpage.js'
import { buildResearchHtmlPreview } from '../packages/dsh-research-task-runtime/html-artifact.js'
import { acceptArtifactOutput } from '../packages/dsh-research-task-runtime/artifact-output.js'
import { compileDatasetChart } from '../packages/dsh-research-task-runtime/dataset-view-contract.js'
import { componentDataStatusDefinitions } from '../scripts/lib/component-data-status.mjs'
import { createPublicDataClient } from '../packages/dsh-research-task-runtime/public-data-client.js'
import { preparePublicDataPanel } from '../packages/dsh-research-task-runtime/workbench-public-data.js'
import { worldBankObservedCoverage } from '../packages/dsh-research-task-runtime/workbench-world-bank.js'
import { readTemplateModel } from '../packages/dsh-research-task-runtime/component-template-registry.js'
import { compositionData, compositionStats, observationBins } from '../packages/dsh-research-task-runtime/composition-data.js'
import { planningBindings, workbenchBindings, pricePlanningOffer, continuePublicBindings, bindingOfferReads } from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import { panelComposition } from '../packages/dsh-research-task-runtime/workbench-composition.js'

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

  const publishedCurve='看美国财政部最近两天公布的美债名义收益率曲线，请按 10 年减 2 年列利差变化，每天刷新。'
  const releaseWatch='给我个能一直用的看板，每周都要看 GitHub 上 k2-fsa/sherpa-onnx、ggml-org/whisper.cpp 和 SYSTRAN/faster-whisper 最近一次稳定版的发版时间、版本号和距今天数，突出超过 30 天的。不要用 push 时间替代，一天查一次就够了。'
  // The same authorized turn must include all stock identities and the original income reports.
  async function pairedEvidence(){
    const {events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FINANCIAL_PAIR,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
    const messageId=events.find(e=>e.type==='user/message').data.id
    const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    const reader=observed.find(r=>r.args.api_name==='income').tool
    const quote=observed.find(r=>r.args.source==='tencent-quotes')
    const companies=quote.response.records.map(r=>r.name)
    return {observed,reader,quote,companies}
  }

  it.runIf(process.env.EWORK_VERIFY_QUOTE_CLOCK)('keeps the stock when switching the order of two quote bases on an observed session',async()=>{
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {events,schemas}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_QUOTE_CLOCK,'utf8'))
    const messageId=events.find(e=>e.type==='user/message').data.id
    const source=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    const {records}=source[0].response
    const intro='做个沪深股票研究看板，跟踪'+records.map(r=>r.name).join('、')+'的最新行情。'
    const valid=records.filter(r=>r.price>0&&r.open>0&&r.previousClose>0)
    expect(valid.length).toBeGreaterThan(1)
    const order=key=>valid.slice().sort((a,b)=>b.price/b[key]-a.price/a[key])
    for(const [request,pairFirst] of [
      ['并排显示最新价相对昨收和今开的涨跌幅排名。',true],
      ['按最新价相对昨收的涨跌幅排序，也能切到相对开盘价看强弱。',false]
    ]){
      const offer=pricePlanningOffer(intro+request,events.filter(e=>e.type==='tool/call'),source)
      const [view]=offer.views
      const {data}=measurementProjection({...view,title:offer.suggestion.card},view.publicData,[source[0].response])
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(view,intro+request))
      await verify({data,output},async(f,_,width)=>{
        const host=f.locator('[data-reading-composition]')
        const button=key=>host.locator('[data-key="'+key+'"]')
        const pair=button('angle-bases')
        expect(await pair.getAttribute('aria-pressed')).toBe(String(pairFirst))
        if(!pairFirst)await pair.click()
        const compact=host.locator('.qr-compact')
        const side=i=>host.locator('.qr-side').nth(i)
        const small=width<500
        expect(await compact.isVisible()).toBe(small)
        const labels=async i=>(small?compact:side(i)).locator('.qr-stock').allTextContents()
        const names=key=>order(key).map(row=>row.name)
        expect(await labels(0)).toEqual(names('previousClose'))
        if(!small)expect(await labels(1)).toEqual(names('open'))
        const row=(small?compact:side(0)).locator('.qr-option').nth(1)
        const item=order('previousClose')[1]
        const label=await row.getAttribute('aria-label')
        expect(label).toContain(item.name)
        if(!small){
          await row.press('ArrowRight')
          expect(await side(1).locator(':focus').getAttribute('aria-label')).toEqual(label)
        }
        await row.press('Enter')
        const details=host.locator('.qr-details')
        expect(await details.textContent()).toContain(item.code)
        expect(await details.textContent()).toContain(item.time.slice(-8))
        await button('qr-swap').click()
        expect(await labels(0)).toEqual(names('open'))
        expect(await details.textContent()).toContain(item.code)
        const state=JSON.parse(await host.getAttribute('data-workbench-chart-view'))
        expect(state).toMatchObject({angle:'angle-bases',priceFirst:1})
        await button('qr-swap').click()
        await button('analysis').click()
        expect(await host.locator('.price-moves').isVisible()).toBe(true)
        await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),state)
        expect(await labels(0)).toEqual(names('open'))
        expect(await details.textContent()).toContain(item.code)
        expect(await host.locator('.qr-option:visible').evaluateAll(rows=>rows.every(el=>el.scrollWidth<=el.clientWidth+1))).toBe(true)
      })
    }
  },60000)

  it.runIf(process.env.EWORK_VERIFY_FUND_CLOSE)('keeps a real closing comparison aligned and its disclosure inside the card',async()=>{
    const {request,rows:events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FUND_CLOSE,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {observedFundClose}=await import('../packages/dsh-research-task-runtime/workbench-fund-close.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const reads=events.filter(e=>e.type==='tool/call')
    const messageId=events.find(e=>e.type==='user/message').data.id
    const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas:reads.map(e=>e.data)})
    const bar=observed.find(o=>o.args.api_name==='fund_daily')
    const {view}=observedFundClose(request,observed,bar.tool,new Date(bar.response.receivedAt))
    const data=view.artifact,reading=panelComposition(view,request)
    expect(reading.rows).toEqual(['matrix: 1=bar 2=value 3=value'])
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const rows=host.locator('.field-row')
      const date=host.locator('.source-period')
      const named=key=>host.locator('[data-key="'+key+'"]')
      expect(await date.textContent()).toBe(data.asOf)
      expect(await rows.count()).toBe(data.rows.length)
      const names=()=>rows.locator('.field-object .hint').allTextContents()
      const order=()=>data.rows.map(r=>r[4])
      expect(await names()).toEqual(order())
      await named('sort-1').click()
      expect(await names()).toEqual(order().reverse())
      await named('sort-2').click()
      expect(await names()).toEqual([...data.rows].sort((a,b)=>b[2]-a[2]).map(r=>r[4]))
      await named('sort-1').click()
      for(const w of width>500?[486,730,1100]:[228,410]){
        await page.setViewportSize({width:w,height:570})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        const height=await page.evaluate(()=>window.latestReadingSize.height)
        await page.setViewportSize({width:w,height})
        const grid=host.locator('.quote-columns .column-scroll')
        await expect.poll(()=>grid.evaluate(scroll=>Math.abs(scroll.getBoundingClientRect().bottom-innerHeight))).toBeLessThan(14)
        expect(await grid.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
        expect(await grid.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1)
        const rightEdges=await rows.evaluateAll(rs=>rs.map(row=>[...row.querySelectorAll('.field-raw')].map(v=>v.getBoundingClientRect().right)))
        for(const xs of rightEdges)for(const [i,x]of xs.entries())expect(Math.abs(x-rightEdges[0][i])).toBeLessThan(1)
        await rows.last().click()
        const detail=host.locator('.field-receipt')
        expect(await detail.locator('dd').allTextContents()).toEqual(data.rows.at(-1).slice(1).map(String))
        const fields=await detail.evaluate(dl=>{
          const cells=[...dl.children].map(el=>el.getBoundingClientRect())
          const edges=cells.filter(c=>c.top===cells[0].top)
          return {
            columns:edges.length,
            gaps:edges.slice(1).map((c,i)=>c.left-edges[i].right),
            overflow:[...dl.querySelectorAll('dd,dt')].some(v=>v.scrollWidth>v.clientWidth+1),
            inline:[...dl.children].every(c=>Math.abs(c.firstElementChild.getBoundingClientRect().top-c.lastElementChild.getBoundingClientRect().top)<4)
          }
        })
        const columns=w>=900?6:w>=410?3:2
        expect(fields.columns).toBe(columns)
        expect(fields.overflow).toBe(false)
        expect(fields.gaps.every(x=>Math.abs(x-1)<.51)).toBe(true)
        expect(fields.inline).toBe(w===730)
        await expect.poll(()=>grid.evaluate(scroll=>{
          const rect=s=>scroll.querySelector(s).getBoundingClientRect()
          return scroll.scrollWidth<=scroll.clientWidth+1&&scroll.getBoundingClientRect().top>=0&&
            rect('.field-row[aria-expanded=true]').top>=rect('.field-head').bottom-1&&
            rect('.field-receipt').bottom<=innerHeight+1&&window.scrollY===0
        })).toBe(true)
        expect((await date.boundingBox()).y).toBeGreaterThanOrEqual(0)
        await rows.last().click()
        await expect.poll(()=>grid.evaluate(scroll=>scroll.scrollTop)).toBe(0)
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize.height)).toBe(height)
      }
      await named('angle-rank').click()
      expect(await host.locator('button.row').count()).toBe(data.rows.length)
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_REBOUND)('binds one current ranking when high and low are inspection fields',async()=>{
    const {request,events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_REBOUND,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {pricePlanningOffer,workbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
    const reads=events.filter(e=>e.type==='tool/call')
    const schemas=reads.map(e=>e.data)
    const messageId=events.find(e=>e.type==='user/message').data.id
    const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    expect(observed.map(x=>x.response.sourceId)).toEqual(['tencent-quotes'])
    const quote=observed[0].response
    const offer=pricePlanningOffer(request,reads,observed)
    expect(offer?.suggestion?.complete).toBe(true)
    const panel={...offer.views[0],title:offer.suggestion.card}
    expect(panel.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:2})
    expect(workbenchBindings(request,observed).map(v=>v.id)).toContain(panel.id)
    for(const tail of ['，同时比较相对昨收的涨幅','，再做一页走势','，再看另一家公司','，每秒刷新','，只看全行业前十名'])
      expect(pricePlanningOffer(request+tail,reads,observed)?.suggestion?.complete,tail).not.toBe(true)
    const {data}=measurementProjection(panel,panel.publicData,[quote])
    const reading=panelComposition(panel,request)
    expect(reading.rows).toEqual(['ratio: 2/6 change'])
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async f=>{
      const host=f.locator('[data-reading-composition]')
      const ranked=[...quote.records].sort((x,y)=>y.price/y.low-x.price/x.low)
      const rows=host.locator('.move-item')
      expect(await rows.count()).toBe(ranked.length)
      for(const [i,record] of ranked.entries()){
        const row=rows.nth(i)
        expect(await row.getAttribute('aria-label')).toContain(record.name)
        const number=await row.locator('.move-pct').innerText()
        expect(Number(number.replace('%',''))).toBeCloseTo((record.price/record.low-1)*100,2)
        await row.click()
        expect(await host.locator('.move-detail').innerText()).toContain(record.time.slice(-8))
      }
    })
  },50000)

  const reviewPages=process.env.EWORK_VERIFY_REVIEW_PAGES
  it.runIf(reviewPages)('shows the selected absolute price change beside its percentage for all live quote bases',async()=>{
    const {cards,plan}=JSON.parse(readFileSync(reviewPages,'utf8'))
    expect(plan.dataMode).not.toBe('simulated')
    expect(plan.panels[0].publicData.profile).toBe('equity-prices')
    const artifact=cards[0].output
    const {data}=readTemplateModel(artifact)
    expect(data.sources.some(s=>['gu.qq.com','qt.gtimg.cn'].includes(new URL(s.url).hostname))).toBe(true)
    await verify({data,output:JSON.stringify(artifact)},async(f,_d,_w,page)=>{
      const host=f.locator('[data-reading-composition]')
      const number=s=>Number(s.replace(/,/gu,'').replace('−','-'))
      const button=key=>host.locator('[data-key="'+key+'"]')
      for(const col of [3,4,5,6]){
        await button('move-base-'+col).click()
        for(const [i,row] of data.rows.entries()){
          await button('move-'+i).click()
          const result=host.locator('.move-formula')
          expect(await result.locator('.move-amount').count()).toBe(1)
          const difference=await result.locator('.move-amount').innerText()
          expect(difference).toContain('元')
          expect(number(difference.replace('元',''))).toBeCloseTo(row[2]-row[col],5)
          expect(number((await result.locator('b').innerText()).replace('%',''))).toBeCloseTo((row[2]/row[col]-1)*100,2)
          expect(await result.locator('.equation').textContent()).toContain('÷')
          expect(await result.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
          expect(await host.locator('.move-name').innerText()).toContain(row[7].slice(-8))
        }
      }
      for(const width of [252,308,471,532,590,882]){
        await page.setViewportSize({width,height:510})
        expect(await host.locator('.move-formula').evaluate(el=>{
          const blocks=[el.querySelector('.move-amount'),el.querySelector('b'),el.querySelector('.equation')]
          const [a,p,t]=blocks.map(b=>b.getBoundingClientRect())
          return blocks.every(b=>b.scrollWidth<=b.clientWidth+1)&&a.bottom<=t.top+1&&p.bottom<=t.top+1&&a.right<=p.left+1
        })).toBe(true)
      }
    })
  },45000)

  it.runIf(reviewPages)('opens a paired annual review before the audit table and preserves a saved table preference',async()=>{
    const {cards,plan,prompt}=JSON.parse(readFileSync(reviewPages,'utf8'))
    expect(plan.dataMode).not.toBe('simulated')
    const {panels}=plan,history=panels[1]
    expect(history.publicData).toBeUndefined()
    const data=history.artifact
    expect(data.sources.some(s=>new URL(s.url).hostname==='tushare.pro')).toBe(true)
    const show=q=>panelComposition(history,q,panels)
    const planView=show(prompt)
    expect(planView).toMatchObject({rows:['trends'],first:'composed'})
    for(const constraint of ['先看原表','只要明细','比较两家公司差距','按年计算同比变化率','分开画两张图']){
      expect(show(prompt+constraint+'。')?.rows).not.toEqual(['trends'])
    }
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const fresh=composeOutput(acceptArtifactOutput(JSON.stringify(data)),planView)
    const prior=JSON.stringify(cards[1].output)
    for(const output of [fresh,prior]){
      await verify({data,output},async f=>{
        const host=f.locator('[data-reading-composition]')
        if(output===prior){
          expect(await host.locator('[data-key="original"]').getAttribute('aria-pressed')).toBe('true')
          await host.locator('[data-key="angle-trends"]').click()
        }
        expect(await host.locator('.filing-ticks span[aria-current=true]').allTextContents()).toEqual([data.rows.at(-1)[1],data.rows.at(-1)[1]])
        await host.locator('.ledger-audit summary').click()
        const audit=await host.locator('.ledger-audit').innerText()
        const income=data.columns.indexOf('归母净利润（元）')
        for(const row of data.rows.filter(r=>r[1]===data.rows.at(-1)[1])){
          expect(audit).toContain(row[0])
          expect(audit.replace(/,/gu,'')).toContain(String(row[income]))
        }
      })
    }
  },40000)

  it.runIf(process.env.EWORK_VERIFY_DAY_RANGE)('binds an actual daily range receipt without hand-copied prices',async()=>{
    const {request,events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_DAY_RANGE,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {pricePlanningOffer,priceDiscoveryHint}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
    const reads=events.filter(e=>e.type==='tool/call'),schemas=reads.map(e=>e.data)
    const messageId=events.find(e=>e.type==='user/message').data.id
    const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    expect(observed.map(x=>x.response.sourceId)).toEqual(['tencent-quotes'])
    const quote=observed[0].response
    expect(priceDiscoveryHint(request)).toContain('tencent-quotes')
    const offer=pricePlanningOffer(request,reads,observed)
    expect(offer?.suggestion?.complete).toBe(true)
    const panel={...offer.views[0],title:offer.suggestion.card}
    expect(panel.publicData).toMatchObject({profile:'equity-prices',intervalMinutes:1})
    expect(pricePlanningOffer(request,reads,[])).toBeUndefined()
    for(const tail of ['，再加上另一家公司','，再做一张公告日历','，只在交易时段更新','，只从指定来源取数']){
      expect(pricePlanningOffer(request+tail,reads,observed)?.suggestion?.complete,tail).not.toBe(true)
    }
    const {data}=measurementProjection(panel,panel.publicData,[quote])
    expect(data.rows).toHaveLength(quote.records.length)
    const reading=panelComposition(panel,request)
    expect(reading.rows).toEqual(['ratio: 2/5 change asc'])
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const ranked=[...quote.records].sort((x,y)=>x.price/x.high-y.price/y.high)
      const rows=host.locator('.move-item')
      for(const [i,entry] of ranked.entries()){
        const item=rows.nth(i)
        expect(await item.locator('.ticker').textContent()).toBe(entry.code)
        const pct=Number((await item.locator('.move-pct').textContent()).replace('−','-').replace('%',''))
        expect(pct).toBeCloseTo((entry.price/entry.high-1)*100,2)
      }
      expect(await host.locator('.move-detail').innerText()).toContain(ranked[0].time.slice(-8))
      if(ranked.length!==6)return
      // A wide price must not push the second number underneath a
      // neighbouring row. Test both sides of the compact breakpoint.
      for(const w of width>500?[566,748]:[209,228,312]){
        await page.setViewportSize({width:w,height:520})
        await expect.poll(()=>host.locator('.move-grid').evaluate(grid=>{
          const pairs=Array.from(grid.querySelectorAll('.quote-pair')).filter(p=>p.clientWidth)
          const range=grid.nextElementSibling.querySelector('.day-values')
          const bars=Array.from(grid.querySelectorAll('.move-item .move-track')).filter(t=>t.clientWidth)
          const contained=bars.length && bars.every(t=>{
            const row=t.closest('.move-item').getBoundingClientRect()
            return [t,...t.querySelectorAll('i')].every(el=>{
              const {top,bottom,height}=el.getBoundingClientRect()
              return height>0&&top>=row.top-1&&bottom<=row.bottom+1
            })
          })
          return grid.clientWidth>=innerWidth-32&&grid.scrollWidth<=grid.clientWidth+1&&
            contained&&pairs.every(p=>p.scrollWidth<=p.clientWidth+1&&p.scrollHeight<=p.clientHeight+1&&
             p.getBoundingClientRect().bottom<=p.parentElement.getBoundingClientRect().bottom+1)&&
            (!range?.clientWidth||range.clientHeight<24)
        })).toBe(true)
      }
      for(const w of width>500?[586,748]:[267,312]){
        await page.setViewportSize({width:w,height:254})
        await host.locator('.move-pager').waitFor({state:'visible'})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        const suggested=await page.evaluate(()=>window.latestReadingSize.height)
        expect(suggested).toBeGreaterThan(254)
        await page.setViewportSize({width:w,height:suggested})
        await expect.poll(()=>host.locator('.move-grid').evaluate(grid=>grid.scrollHeight-grid.clientHeight)).toBeLessThanOrEqual(1)
        expect(await host.locator('.move-pager').isVisible()).toBe(false)
        // No second growth after pagination disappears. A long price must
        // keep its formula and selected quote inside the detail area.
        await rows.last().click()
        expect(await host.locator('.move-detail').innerText()).toContain(ranked.at(-1).time.slice(-8))
        expect(await host.locator('.move-detail').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
        expect(await host.locator('.move-formula .equation').evaluate(el=>el.getBoundingClientRect().height<
          1.5*parseFloat(getComputedStyle(el).lineHeight))).toBe(true)
        await rows.first().click()
      }
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_FINANCIAL_PAIR)('orders actual quote moves by distance from the named price without losing their sign',async()=>{
    const {observed,quote,companies}=await pairedEvidence()
    const request=companies.join('、')+'，最新价相对昨收变化最大的是谁，能点开核对报价时间和昨收。行情自动更新。'
    const {priceComparison}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
    const offer=priceComparison(request,observed)
    expect(offer?.suggestion?.complete).toBe(true)
    const panel={...offer.views[0],title:offer.suggestion.card}
    const {data}=measurementProjection(panel,panel.publicData,[quote.response])
    const reading=panelComposition(panel,request)
    expect(reading.rows).toEqual(['ratio: 2/4 change abs'])
    for(const [word,rule] of [['涨得最多',''],['跌得最多',' asc'],['变动幅度最大',' abs'],['变化率从高到低','']]){
      expect(panelComposition(panel,request.replace('变化最大',word)).rows).toEqual(['ratio: 2/4 change'+rule])
    }
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async f=>{
      const host=f.locator('[data-reading-composition]')
      const button=k=>host.locator('[data-key="'+k+'"]')
      const sort=button('move-sort')
      const check=async(col,order)=>{
        const list=data.rows.map((r,i)=>({i,v:(r[2]/r[col]-1)*100})).sort((a,b)=>order*(Math.abs(b.v)-Math.abs(a.v)))
        const items=host.locator('.move-item')
        expect(await items.evaluateAll(els=>els.map(el=>el.dataset.key))).toEqual(list.map(p=>'move-'+p.i))
        for(const [j,{v}] of list.entries()){
          const displayed=await items.nth(j).locator('.move-pct').innerText()
          expect(Number(displayed.replace('−','-').replace('%',''))).toBeCloseTo(v,2)
        }
        expect(await sort.getAttribute('aria-label')).toContain('绝对值')
        expect(await sort.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
        return list[0].i
      }
      const first=await check(4,1)
      expect(await button('move-'+first).getAttribute('aria-pressed')).toBe('true')
      expect(await host.locator('.move-detail').innerText()).toContain(data.rows[first][7].slice(-8))
      await sort.click()
      await check(4,-1)
      await button('move-base-3').click()
      await check(3,-1)
      await sort.press('Enter')
      await check(3,1)
    })
  },30000)

  it.runIf(process.env.EWORK_VERIFY_FINANCIAL_PAIR)('fits whole annual rows below the sticky heading and keeps free scrolling',async()=>{
    const {request}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FINANCIAL_PAIR,'utf8'))
    const {observed,reader}=await pairedEvidence()
    const {annualStatementOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const panel=annualStatementOffer(request,observed,reader).views.find(v=>v.id==='income-ledger')
    const data={...panel.artifact,title:panel.description.slice(0,26)}
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),{rows:['ledger'],first:'original'})
    await verify({data,output},async(f,_,width,page)=>{
      const pane=f.locator('body>.market-table-wrap')
      const settle=()=>pane.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))))
      for(const height of [458,327,550,410]){
        await page.setViewportSize({width,height})
        await settle()
        const edges=await pane.evaluate(node=>{
          const rect=el=>el.getBoundingClientRect()
          const a=rect(node.querySelector('th')).bottom,b=rect(node).bottom
          const rows=[...node.querySelectorAll('tbody tr:not([hidden])')].map(rect).filter(r=>r.top<b-1&&r.bottom>a+1)
          const selected=rect(node.querySelector('tr[aria-selected="true"]'))
          return [Math.abs(a-rows[0].top),Math.abs(b-rows.at(-1).bottom),a-selected.top,selected.bottom-b]
        })
        expect(Math.max(...edges),JSON.stringify({width,height,edges})).toBeLessThanOrEqual(1)
      }
      await pane.evaluate(node=>{node.scrollTop=11})
      await settle()
      expect(await pane.evaluate(node=>node.scrollTop)).toBe(11)
      const body=pane.locator('tbody')
      const year=data.columns.indexOf('年报')
      const revenue=data.columns.indexOf('营业收入（元）')
      const column=()=>body.locator('tr:not([hidden])').evaluateAll((rs,i)=>rs.map(r=>r.cells[i].textContent),revenue)
      const breaks=()=>body.locator('tr[data-reading-break]:not([hidden])').count()
      const numbers=data.rows.map(r=>String(r[revenue]))
      const years=new Set(data.rows.map(r=>r[year]))
      expect(await breaks()).toBe(years.size-1)
      expect(await column()).toEqual(numbers)
      const cell=body.locator('td:has(.filing-triad)').first()
      const original=await cell.evaluate(cell=>{
        const range=document.createRange()
        range.selectNodeContents(cell)
        const selection=window.getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        const value=selection.toString()
        selection.removeAllRanges()
        return value
      })
      expect(numbers).toContain(original)
      // Period and company must still identify every row on the last
      // page. Test the stacked and pinned alternatives on one selection.
      const summary=f.locator('.table-reading-key')
      const selected=body.locator('tr[aria-selected=true]')
      const key=(await selected.locator('td').allTextContents())
      const amount=f.locator('details[data-row-reader] dd').nth(revenue-1)
      await expect.poll(()=>summary.textContent()).toBe(key[0]+' · '+key[year])
      expect(await amount.textContent()).toBe(key[revenue])
      expect(await amount.locator('.filing-triad').first().evaluate(el=>getComputedStyle(el,'::before').content)).toBe('","')
      // A narrow table can inherit insets measured on a previously
      // compact table. Check the actual text line boxes after each return.
      for(const w of [931,312,931,312]){
        await page.setViewportSize({width:w,height:565})
        await settle()
        await expect.poll(()=>pane.evaluate((el,i)=>{
          const th=el.querySelector('thead tr').cells[i]
          const td=el.querySelector('tbody tr:not([hidden])').cells[i]
          const range=document.createRange()
          range.selectNodeContents(th.querySelector('button'))
          return [getComputedStyle(th).paddingRight===getComputedStyle(td).paddingRight,
            [...range.getClientRects()].filter(r=>r.width).length]
        },year)).toEqual([true,1])
      }
      for(const w of [312,230,600]){
        await page.setViewportSize({width:w,height:515})
        await settle()
        await pane.evaluate(el=>el.scrollLeft=el.scrollWidth)
        await settle()
        await expect.poll(()=>pane.evaluate((el,i)=>{
          const left=el.getBoundingClientRect().left
          return el.scrollLeft>0&&[...el.querySelectorAll('tbody tr:not([hidden])')].every(r=>{
            const key=r.cells[0],when=r.cells[i]
            const anchor=key.getBoundingClientRect(),period=when.getBoundingClientRect()
            const stacked=getComputedStyle(key,'::after').content===JSON.stringify(when.textContent)
            return Math.abs(anchor.left-left)<=1&&key.scrollWidth<=key.clientWidth+1&&
              (innerWidth<250?stacked:Math.abs(period.left-anchor.right)<=1&&!stacked)
          })
        },year)).toBe(true)
        expect(await summary.textContent()).toBe(key[0]+' · '+key[year])
        const detail=f.locator('details[data-row-reader]')
        if(!await detail.evaluate(el=>el.open))await detail.locator('summary').click()
        await settle()
        expect(await amount.evaluate(el=>{
          const range=document.createRange()
          range.selectNodeContents(el)
          const selection=window.getSelection()
          selection.removeAllRanges()
          selection.addRange(range)
          const value=selection.toString()
          selection.removeAllRanges()
          return [value,el.scrollWidth<=el.clientWidth+1&&el.offsetHeight<=22]
        })).toEqual([key[revenue],true])
        await detail.locator('summary').click()
      }
      await page.setViewportSize({width,height:410})
      await pane.evaluate(el=>el.scrollLeft=0)
      await settle()
      const sort=pane.locator('thead th button')
      await sort.nth(revenue).click()
      await settle()
      const sorted=await column()
      const asc=numbers.slice().sort((a,b)=>Number(a)-Number(b))
      expect([asc,asc.slice().reverse()]).toContainEqual(sorted)
      expect(await breaks()).toBe(0)
      await sort.nth(year).click()
      await settle()
      expect(await breaks()).toBe(years.size-1)
      const search=f.locator('[data-market-search]')
      await search.fill(original)
      await settle()
      expect(await column()).toEqual([original])
      expect(await breaks()).toBe(0)
    })
  },30000)

  it.runIf(process.env.EWORK_VERIFY_FINANCIAL_PAIR)('links both filing charts and separates the latest price clock from a frozen report page',async()=>{
    const {observed,reader,companies}=await pairedEvidence()
    const {financialPagesOffer,expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const request='做两个研究看板页签，第一个平时盯三家汽车企业的盘中表现，'+companies.join('、')+'，想知道现价相对开盘价涨跌多少，点开能核对最高最低和最新行情时间。第二个只复盘这三家 2020 到 2024 年年报，看营业收入和归母净利率怎么变化，保留报表原值，历史复盘别自动更新。'
    const get=(s,list=observed)=>financialPagesOffer(s,list,reader)?.suggestion?.pagesPlan
    for(const other of [
      request.replace('三家汽车','四家汽车'),request.replace('这三家','这两家'),
      request.replace('盘中表现','盘中表现和成交量'),request.replace('怎么变化','怎么变化和现金流'),
      request.replace('别自动更新','每年自动更新'),request.replace('平时盯','只查一次'),
      request.replace('最高最低','盘中最高到最低的回撤')
    ])expect(get(other),other).toBeUndefined()
    const plan=get(request)
    expect(plan?.tabs?.map(t=>t.panelIndexes)).toEqual([[0],[1]])
    expect(get(request,observed.slice(0,-1))).toBeUndefined()
    const {panels}=validateWorkbench({...expandWorkbenchBindings(plan,request,observed,reader),originalRequest:request,requestId:'annual-changes'})
    const [quote,history]=panels
    expect(quote.publicData.intervalMinutes).toBe(1)
    expect(panelComposition(quote,request,panels).rows).toEqual(['ratio: 2/3 change'])
    expect(history.publicData).toBeUndefined()
    const data=history.artifact
    const reading=panelComposition(history,request,panels)
    expect(reading.rows).toEqual(['trends'])
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    const fields=compositionData(data)
    const ordered=['营业收入','归母净利率'].map(name=>fields.find(m=>m.name===name))
    const reverse=panelComposition(history,request.replace('营业收入和归母净利率','归母净利率和营业收入'),panels)
    expect(fields[reverse.metric].name).toBe('归母净利率')
    await verify({data,output},async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const paths=host.locator('.filing-path')
      const rows=host.locator('.filing-values button')
      const [revenue,margin]=ordered
      const numeric=s=>Number(s.replace(/,/gu,'').replace('−','-'))
      async function check(j){
        expect(await host.locator('.filing-ticks span[aria-current=true]').allTextContents()).toEqual(Array(2).fill(revenue.ticks[j]))
        expect(await rows.count()).toBe(companies.length)
        for(const [i,s] of revenue.series.entries()){
          const line=rows.nth(i)
          const values=await line.locator('b').allTextContents()
          expect(values.map(numeric)).toEqual([Number((s.values[j]/1e8).toFixed(2)),margin.series[i].values[j]])
          const change=await line.locator('.previous').allTextContents()
          if(!j)expect(change).toEqual(['—','—'])
          else{
            expect(numeric(change[0])).toBeCloseTo((s.values[j]-s.values[j-1])/1e8,2)
            expect(numeric(change[1])).toBeCloseTo(margin.series[i].values[j]-margin.series[i].values[j-1],4)
          }
        }
      }
      await check(4)
      const readout=host.locator('.filing-plot-title .filing-label')
      const sameIssuer=async i=>{
        const name=revenue.series[i].name
        expect(await readout.locator('span').allTextContents()).toEqual([name,name])
        expect(await readout.locator('strong').allTextContents()).toEqual(await rows.nth(i).locator('.current').allTextContents())
        expect(await rows.nth(i).evaluate(r=>r.classList.contains('highlight'))).toBe(true)
      }
      await sameIssuer(0)
      // Use actual screen positions. Hovering over a point must not change
      // the stored report or the selected row until the user clicks it.
      const mark=paths.first().locator('i[data-shape="2"]').nth(2)
      await paths.first().scrollIntoViewIfNeeded()
      const p=await mark.boundingBox()
      const x=p.x+p.width/2,y=p.y+p.height/2
      await page.mouse.move(x,y)
      await sameIssuer(2)
      await check(2)
      expect(await rows.nth(0).getAttribute('aria-pressed')).toBe('true')
      expect(await paths.first().getAttribute('aria-valuenow')).toBe(revenue.ticks[4])
      await page.mouse.move(5,5)
      await sameIssuer(0)
      await check(4)
      await page.mouse.click(x,y)
      await sameIssuer(2)
      await check(2)
      expect(await rows.nth(2).getAttribute('aria-pressed')).toBe('true')
      await page.mouse.move(5,5)
      await paths.first().press('ArrowUp')
      await sameIssuer(1)
      await paths.first().press('ArrowUp')
      await sameIssuer(0)
      await check(2)
      await paths.first().press('Home')
      await check(0)
      await paths.last().press('ArrowRight')
      await check(1)
      await rows.nth(1).click()
      expect(await rows.nth(1).getAttribute('aria-pressed')).toBe('true')
      await host.locator('.ledger-audit summary').click()
      const source=host.locator('.ledger-source').nth(1)
      expect(await source.textContent()).toContain(revenue.series[1].name)
      expect(numeric(await source.locator('.operands span span').first().textContent())).toBe(revenue.series[1].values[1])
      await control('angle-ledger').click()
      await control('analysis').click()
      await check(1)
      await control('original').click()
      await control('analysis').click()
      await check(1)
      for(const size of [225,246,271,299,318,390,498,593,607,625,640,760,975,width]){
        await page.setViewportSize({width:size,height:582})
        const ok=await host.locator('.ledger').evaluate(root=>{
          const box=e=>e.getBoundingClientRect()
          const fields=e=>[...e.querySelectorAll('.current,.previous')].filter(t=>t.offsetWidth>0)
          const head=fields(root.querySelector('.filing-key'))
          const paths=[...root.querySelectorAll('.filing-path')].map(box)
          const keys=[...root.querySelectorAll('.filing-values .filing-label')]
          const labels=[...root.querySelectorAll('.filing-plot-title')]
          return root.scrollWidth<=root.clientWidth+1&&(paths[0].top===paths[1].top||Math.abs(paths[0].left-paths[1].left)<1)&&
           labels.every(t=>t.scrollWidth<=t.clientWidth+1)&&keys.every(k=>k.textContent.length>4||box(k).height<24)&&
           [...root.querySelectorAll('.filing-values button')].every(row=>fields(row).every((v,k)=>
            Math.abs(box(v).right-box(head[k]).right)<1&&getComputedStyle(head[k]).textAlign!=='left'&&v.scrollWidth<=v.clientWidth+1))
        })
        expect(ok,'size '+size).toBe(true)
      }
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_FINANCIAL_PAIR)('keeps a live price ranking and a fixed annual margin on one page with the same real subjects',async()=>{
    const {observed,reader,companies}=await pairedEvidence()
    const {financialPagesOffer,expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {panelTimeScope}=await import('../packages/dsh-research-task-runtime/workbench-refresh-scope.js')
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const rows=companies.join('、')
    const request='做个能每天打开看的汽车行业工作台，'+rows+'放在同一页。上面一眼看出最新价相对昨收变化最大的是谁，能点开核对报价时间和昨收。下面比较三家 2020 至 2024 年的年报归母净利率，想切换年份看差距和原始金额。行情自动更新，年报就用当时披露的数字，不用重复拉取。'
    const get=(s,list=observed)=>financialPagesOffer(s,list,reader)?.suggestion?.pagesPlan
    const plan=get(request)
    expect(plan?.panels.map(p=>p.binding)).toEqual(['equity-prices','income-ledger'])
    expect(plan.tabs).toBeUndefined()
    expect(plan.panels.every(p=>p.layout==='wide')).toBe(true)
    const {panels}=validateWorkbench({...expandWorkbenchBindings(plan,request,observed,reader),originalRequest:request,requestId:'stock-filing'})
    const [prices,filings]=panels
    expect(prices.publicData.intervalMinutes).toBe(1)
    expect(filings.publicData).toBeUndefined()
    expect(filings.artifact.rows).toHaveLength(companies.length*5)
    expect(panelTimeScope(request,prices.prompt)).toBe('tracking')
    expect(panelTimeScope(request,filings.prompt)).toBe('fixed')
    expect(panelComposition(prices,request,panels).rows).toEqual(['ratio: 2/4 change abs'])
    const study=panelComposition(filings,request,panels)
    expect(study.rows).toEqual(['ledger'])
    expect(compositionData(filings.artifact)[study.metric].name).toBe('归母净利率')
    expect(get(request,observed.slice(1))).toBeUndefined()
    expect(get(request,observed.slice(0,-1))).toBeUndefined()
    for(const other of [
      request.replace('三家','两家'),request.replace('行情自动更新','行情也只看一次'),
      request.replace('年报归母','半年报归母'),request.replace('最新价','股价差额和最新价'),
      request.replace('一眼看出','只看港股，'),request.replace(rows,rows+'、宁德时代'),
      request+'整个看板不要更新。',request+'第三行还要成交量。',request+'另外看现金流。',request+'再加走势。',
    ])expect(get(other),other).toBeUndefined()
    const reversed='研究看板。上方对比'+rows+'2020年至2024年年报的营业收入和归母净利率，切换年份核对披露日，年报不更新。下方跟踪'+rows+'的最新价相对今开的涨跌幅。'
    expect(get(reversed)?.panels.map(p=>p.binding)).toEqual(['income-ledger','equity-prices'])
    const split=reversed.replace('上方','第一页').replace('下方','第二页')
    expect(get(split)?.tabs.map(t=>t.panelIndexes)).toEqual([[0],[1]])
  })

  it.runIf(process.env.EWORK_VERIFY_RELEASE_ACTIVITY)('pairs repository activity with release dates only for the same verified GitHub project',async()=>{
    const batch=JSON.parse(readFileSync(process.env.EWORK_VERIFY_RELEASE_ACTIVITY,'utf8'))
    const repos=batch.filter(v=>v.args.source==='github-repo').map(v=>JSON.parse(v.args.parameters_json).repo)
    expect(repos.length).toBeGreaterThan(1)
    const prompt='做一页跟踪 GitHub 的 '+repos.join('、')+'。分开看它们最后一次推送离今天多久、各有多少 Stars，最新稳定版是哪一版，发布时间和推送时间差几天。保留到仓库和 Release 的链接，每天更新。'
    const pick=raw=>planningBindings(raw).views.find(v=>v.id==='github-release-activity')
    const binding=pick(prompt)
    expect(binding?.publicData).toMatchObject({intervalMinutes:1440,timeZone:'UTC'})
    expect(pick(prompt.replace('每天更新','本次只看一次，固定快照')).publicData.intervalMinutes).toBe(0)
    for(const extra of ['再加一个未确定的仓库','也列最近十次提交','请给我发布说明','再对比下载量','不要用推送时间','用 GitLab 交叉核对','加上 npm']){
      expect(pick(prompt+extra),extra).toBeUndefined()
    }
    const {measurementPanel,measurementProjection,measurementRows}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
    const settings=measurementPanel(binding.publicData)
    expect(settings.requests).toHaveLength(repos.length*2)
    const requests=settings.requests.slice()
    ;[requests[1],requests[3]]=[requests[3],requests[1]]
    expect(()=>measurementPanel({...settings,requests})).toThrow()
    const responses=settings.requests.map(q=>batch.find(v=>q.source===v.args.source&&q.parameters_json===v.args.parameters_json).response)
    expect(responses.every(r=>r.quality==='source-response')).toBe(true)
    const title='仓库推送与稳定版'
    const {data,mapping}=measurementProjection({type:'market',title},settings,responses)
    const store=Object.fromEntries(responses.map((r,i)=>['q'+i,r]))
    expect(measurementRows(mapping,store)).toEqual(data)
    expect(()=>measurementRows(mapping,{...store,q1:store.q3,q3:store.q1})).toThrow()
    const output=acceptArtifactOutput(JSON.stringify(data))
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-dated-reader="activity"]')
      const rows=host.locator('.activity-item:visible')
      expect(await rows.count()).toBe(repos.length)
      for(const [i,name] of repos.entries()){
        const repo=responses[i*2].records[0],version=responses[i*2+1].records[0]
        expect(repo.repositoryId).toBe(version.repositoryId)
        const day=stamp=>Date.parse(stamp.slice(0,10))/86400000
        const diff=day(repo.pushedAt)-day(version.time)
        const row=rows.nth(i)
        expect(await row.locator('.project').getAttribute('href')).toBe(repo.url)
        expect(await row.locator('.tag').getAttribute('href')).toBe(version.url)
        expect(await row.innerText()).toContain(version.version)
        expect(await row.innerText()).toContain(repo.pushedAt.slice(0,10))
        expect(await row.innerText()).toContain(version.time.slice(0,10))
        expect(await row.locator('.difference').innerText()).toContain(diff?'晚 '+Math.abs(diff)+' 天':'同日')
        expect(data.rows[i][0]).toBe(name)
        expect(data.rows[i][6]).toBe(diff)
      }
      for(const w of [225,320,342,416,492,510,578,805]){
        await page.setViewportSize({width:w,height:562})
        for(const label of ['最近推送','发版对照']){
          await host.getByRole('tab',{name:label}).click()
          const fits=await host.evaluate(el=>[...el.shadowRoot.querySelectorAll('.activity-item,.bar,a,.difference')].every(n=>
            n.scrollWidth<=n.clientWidth+1&&(!n.clientWidth||n.localName!=='a'||n.offsetHeight>=24)))
          expect(fits,w+'px '+label).toBe(true)
          const tracks=rows.locator('.window:visible')
          expect(await tracks.count(),w+'px '+label).toBe(w<320?0:repos.length)
          if(w>=320&&w<510){
            const aligned=await rows.evaluateAll(list=>list.every(row=>{
              const box=sel=>row.querySelector(sel).getBoundingClientRect()
              const recent=!!row.querySelector('.stars')
              const [first,last]=[box('.project'),box(recent?'.stars':'.difference')]
              const [left,range,right]=[box(recent?'.pushed':'.tag'),box('.window'),box(recent?'.since':'.pushed')]
              const middle=range.top+range.height/2
              return first.right+7<=last.left&&first.bottom<=left.top&&last.bottom<=right.top&&
                left.right+7<=range.left&&range.right+7<=right.left&&range.width>=40&&
                middle>=Math.max(left.top,right.top)&&middle<=Math.min(left.bottom,right.bottom)&&
                Math.abs(left.left-first.left)<1&&Math.abs(right.right-last.right)<1
            }))
            expect(aligned,w+'px '+label).toBe(true)
          }
          if(label==='发版对照'&&w<510){
            const offsets=await rows.evaluateAll(list=>list.map(row=>{
              const left=sel=>row.querySelector(sel).getBoundingClientRect().left
              const right=sel=>row.querySelector(sel).getBoundingClientRect().right
              return [left('.project')-left('.tag'),right('.pushed')-row.getBoundingClientRect().right]
            }))
            expect(offsets.flat().every(x=>Math.abs(x)<1)).toBe(true)
          }
          if(label==='最近推送'){
            const sorted=data.rows.slice().sort((a,b)=>b[4].localeCompare(a[4]))
            const links=await rows.locator('.project').evaluateAll(items=>items.map(x=>x.href))
            expect(links).toEqual(sorted.map(r=>'https://github.com/'+r[0]))
            expect(await rows.first().innerText()).toContain(sorted[0][7].toLocaleString('en-US'))
          }
        }
      }
      await host.getByRole('tab',{name:'原表'}).click()
      expect(await f.locator('.market-table-wrap table').isVisible()).toBe(true)
    })
  },45000)

  it('distinguishes dated publication requests from additional and conflicting series',()=>{
    const pick=text=>planningBindings(text).views.filter(v=>['treasury-curve','github-releases'].includes(v.id)).map(v=>v.publicData)
    expect(pick(publishedCurve)[0]).toMatchObject({intervalMinutes:1440,profile:'treasury-curve'})
    expect(pick(publishedCurve.replace('每天刷新','本次只看一次，固定快照'))[0].intervalMinutes).toBe(0)
    expect(pick(releaseWatch.replace('一天查一次','每两小时检查一次'))[0]).toMatchObject({intervalMinutes:120,thresholdDays:30})
    expect(pick('用北京时间看 GitHub 上 ggml-org/whisper.cpp 最近一次稳定版本。只查一次。')[0]).toMatchObject({intervalMinutes:0,timeZone:'Asia/Shanghai'})
    for(const s of ['不要用美国财政部','用美联储和美国财政部','不用美国财政部','请别采用美国财政部'])expect(pick(publishedCurve.replace('美国财政部',s))).toEqual([])
    for(const s of ['最近五天','最近一周','最近三个月'])expect(pick(publishedCurve.replace('最近两天',s))).toEqual([])
    expect(pick(publishedCurve.replace('名义','实际'))).toEqual([])
    for(const s of ['2 年减 10 年','10 年减 2 年和 30 年减 5 年'])expect(pick(publishedCurve.replace('10 年减 2 年',s))).toEqual([])
    expect(pick(releaseWatch.replace('不要用','还要看'))).toEqual([])
    for(const s of ['还要比较最近三次版本','平均有多久发一次','历史版本'])expect(pick(releaseWatch+s)).toEqual([])
    expect(pick(releaseWatch.replace('超过','至少'))).toEqual([])
    expect(pick(releaseWatch.replace('SYSTRAN/',''))).toEqual([])
  })

  async function datedPublication(text,title){
    const {materializeComponentMapping}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
    const {datedView,checkDatedProgress}=await import('../packages/dsh-research-task-runtime/dated-measurements.js')
    const [v]=planningBindings(text).views
    const panel={title,type:v.type,publicData:v.publicData}
    const receipts={}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},{
      ...client,query:async(args,signal)=>{
        const response=await client.query(args,signal)
        receipts[args.parameters_json]=response
        return response
      }
    })
    const {data,recipe}=result
    expect(recipe.intervalMinutes).toBe(1440)
    const responses=Object.fromEntries(recipe.requests.map(({key,args})=>[key,receipts[args.parameters_json]]))
    const replay=materializeComponentMapping(recipe.mapping,responses)
    expect(replay).toEqual(data)
    checkDatedProgress(data,replay)
    return {result,view:datedView(data)}
  }

  it('replays verified dates and release links from the official publication receipts',async()=>{
    const curve=await datedPublication(publishedCurve,'美国国债收益率')
    expect(curve.view.kind).toBe('curve')
    expect(curve.result.data.rows).toHaveLength(14)
    const release=await datedPublication(releaseWatch,'语音依赖发布')
    expect(release.view).toMatchObject({kind:'releases',zone:'UTC',limit:30})
    expect(release.result.data.rows).toHaveLength(3)
    for(const [i,[name,tag,time,days,over]] of release.result.data.rows.entries()){
      expect(release.result.data.rowLinks[i]).toBe('https://github.com/'+name+'/releases/tag/'+tag)
      expect(days).toBe((Date.parse(release.view.today)-Date.parse(time.slice(0,10)))/86400000)
      expect(over).toBe(days>30?'是':'否')
    }
  },60000)


  async function datedReader({result,view},inspect){
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-dated-reader]')
      await host.waitFor()
      const tab=i=>host.getByRole('tab').nth(i)
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const original=await f.locator('#sherlock-template-data').textContent()
      const check=async()=>{
        const {offset,end,used,scroll}=await host.evaluate(el=>{
          const box=selector=>el.shadowRoot.querySelector(selector).getBoundingClientRect()
          const bar=box('.bar'),controls=box('.views'),date=box('.time')
          const s=getComputedStyle(el.ownerDocument.body)
          const plot=el.shadowRoot.querySelector('.plot')?.getBoundingClientRect()
          let extra=plot?plot.height-Math.max(142,Math.min(202,.30*plot.width)):0
          if(el.dataset.datedReader==='releases'){
            extra=el.getBoundingClientRect().bottom-box('.coverage').bottom
            for(const slot of el.shadowRoot.querySelectorAll('.release-slot:not([hidden])')){
              extra+=slot.clientHeight-slot.firstElementChild.offsetHeight
            }
          }
          return {offset:Math.abs(controls.left-bar.left),end:bar.right-date.right,
            used:el.getBoundingClientRect().height+parseFloat(s.paddingTop)+parseFloat(s.paddingBottom)-extra,
            scroll:el.scrollWidth-el.clientWidth}
        })
        expect(offset).toBeLessThanOrEqual(6)
        expect(end).toBeCloseTo(0,0)
        expect(scroll).toBeLessThanOrEqual(1)
        await expect.poll(async()=>Math.abs((await page.evaluate(()=>window.latestReadingSize?.height??0))-used)).toBeLessThanOrEqual(2)
        expect(await page.evaluate(()=>window.latestReadingSize.intrinsicTable)).toBe(true)
        expect(await f.locator('.market-table-wrap').isVisible()).toBe(false)
      }
      await check()
      await inspect({f,data,width,page,host,tab,state,check})
      const saved=await state()
      await tab(2).click()
      expect(await f.locator('.market-table-wrap').isVisible()).toBe(true)
      expect(await f.locator('[data-market-search]').isVisible()).toBe(true)
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
      expect(await state()).toEqual(saved)
      await check()
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
    },view.kind==='releases'?[[556,'light'],[316,'dark']]:[])
  }

  it('follows an actual Treasury tenor from level to daily change, inspection, restore and source',async()=>{
    const current=await datedPublication(publishedCurve,'美债利差')
    await datedReader(current,async({data,host,tab,check,state,page,width})=>{
      const r=data.rows
      const leg=name=>r.find(row=>row[0]===name)
      const spread=i=>Math.round(leg('10年')[i]*100)-Math.round(leg('2年')[i]*100)
      const change=spread(2)-spread(1)
      expect(await host.locator('.metric .value').first().textContent()).toBe(spread(2)+' 基点')
      expect(await host.locator('.prior').allTextContents()).toEqual([
        '前值 '+spread(1)+' 基点',...['2年','10年'].map(key=>'前值 '+leg(key)[1].toFixed(2)+'%')
      ])
      expect(await host.locator('.prior').first().isVisible()).toBe(width>640)
      expect(await host.locator('.metric').first().getAttribute('title')).toContain(spread(1)+' 基点 →')
      expect(await host.locator('.metric .delta').first().textContent()).toBe(
        !change?'持平':(change>0?'走阔 ':'收窄 ')+Math.abs(change)+' 基点')
      const slider=host.getByRole('slider')
      expect(await slider.locator('polyline').count()).toBe(2)
      await slider.press('Home')
      await slider.press('ArrowRight')
      expect((await state()).tenor).toBe(r[1][0])
      await tab(0).press('ArrowRight')
      expect(await state()).toMatchObject({view:1,tenor:r[1][0]})
      expect(await slider.locator('rect.up, rect.down, .level').count()).toBe(14)
      for(const [i,[name,before,after,diff]] of r.entries()){
        await host.locator('select').selectOption(String(i))
        expect((await state()).tenor).toBe(name)
        expect(await host.locator('.pair').textContent()).toContain(before.toFixed(2)+'%')
        expect(await host.locator('.pair b').textContent()).toBe(after.toFixed(2)+'%')
        expect(await host.locator('.movement').textContent()).toBe((diff>0?'+':'')+diff+' 基点')
      }
      // Changing only the height must not change Arrange's suggested
      // height. Use the room below the tabs for the plot, keep both
      // selected rates visible and retain the keyboard position.
      const initial=await host.evaluate(h=>h.shadowRoot.querySelector('.plot').clientHeight)
      const suggested=await page.evaluate(()=>window.latestReadingSize.height)
      for(const height of [528,328,416]){
        await page.setViewportSize({width,height})
        await expect.poll(()=>host.evaluate(h=>{
          const root=h.shadowRoot
          const plot=root.querySelector('.plot')
          const svg=root.querySelector('svg')
          const box=root.querySelector('.detail').getBoundingClientRect()
          const style=getComputedStyle(document.body)
          return [innerHeight,Math.round(innerHeight-box.bottom-parseFloat(style.paddingBottom)),
            plot.clientHeight===svg.viewBox.baseVal.height,document.body.scrollHeight<=innerHeight+1]
        })).toEqual([height,0,true,true])
        const used=await host.evaluate(h=>h.shadowRoot.querySelector('.plot').clientHeight)
        expect(used).toBeCloseTo(initial+height-416,0)
        expect(await page.evaluate(()=>window.latestReadingSize.height)).toBe(suggested)
        expect(await state()).toMatchObject({view:1,tenor:r.at(-1)[0]})
      }
      await check()
    })
  },60000)

  it('keeps a dated version filter strict and each direct release link trusted in the preview',async()=>{
    const current=await datedPublication(releaseWatch,'稳定版发布')
    await datedReader(current,async({host,data,width,page,check,tab,state})=>{
      await page.evaluate(()=>addEventListener('message',e=>{
        if(e.source===document.querySelector('#preview').contentWindow&&e.data?.type==='sherlock-source-request')window.lastRelease=e.data.url
      }))
      for(const [i,url] of data.rowLinks.entries()){
        const link=host.getByRole('link').nth(i)
        expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(24)
        await link.click()
        await expect.poll(()=>page.evaluate(()=>window.lastRelease)).toBe(url)
      }
      const ages=data.rows.map(r=>r[3])
      if(Math.max(...ages)>Math.min(...ages)){
        const lengths=await host.locator('.progress').evaluateAll(nodes=>nodes.map(n=>{
          const {width,top,left}=n.getBoundingClientRect()
          const age=n.parentElement.querySelector('.age').getBoundingClientRect()
          const date=n.parentElement.querySelector('.published').getBoundingClientRect()
          return [width,parseFloat(n.style.getPropertyValue('--mark')),top>=age.bottom&&top>=date.bottom,left>=date.right&&left+width<=age.left]
        }))
        expect(lengths).toHaveLength(ages.length)
        lengths.forEach(([w,percentage,below,beside],i)=>{
          expect(w).toBeGreaterThan(145)
          expect(width>=700?beside:below).toBe(true)
          expect(w).toBe(lengths[0][0])
          expect(percentage).toBeCloseTo(100*ages[i]/Math.max(...ages),4)
        })
      }
      const natural=await page.evaluate(()=>window.latestReadingSize.height)
      const previous=page.viewportSize()
      await page.setViewportSize({width,height:680})
      await expect.poll(()=>host.evaluate(el=>el.clientHeight)).toBeGreaterThan(610)
      await check()
      expect(await page.evaluate(()=>window.latestReadingSize.height)).toBe(natural)
      await page.setViewportSize(previous)
      const input=host.getByRole('spinbutton')
      const count=await host.locator('.filter .count').boundingBox()
      expect(count.x+count.width).toBeLessThan((await input.boundingBox()).x)
      const items=host.locator('.release:not(.heading):visible')
      const limit=data.rows.map(r=>r[3]).sort((a,b)=>a-b).find(n=>n>0&&n<=3650)??1
      await input.fill(String(limit))
      await input.press('Enter')
      await tab(1).click()
      expect(await state()).toEqual({view:1,days:limit})
      expect(await items.count()).toBe(data.rows.filter(r=>r[3]>limit).length)
      await check()
      await tab(0).click()
      expect(await items.count()).toBe(data.rows.length)
      if(limit!==30)await host.getByRole('button',{name:'还原'}).click()
      expect(await input.inputValue()).toBe('30')
      await tab(1).click()
      expect(await items.count()).toBe(data.rows.filter(r=>r[3]>30).length)
      await check()
    })
  },60000)

  it('places the term selector before the two Treasury dates and keeps the exact curve readable at card widths',async()=>{
    const text=readFileSync(new URL('./fixtures/workbench-yield-comparison.tsv.txt',import.meta.url),'utf8').trimEnd()
    const data=observationComparison(text)
    const {pages}=prepareWorkbenchWebpages({panels:[{title:'年末收益率',type:'files',
      htmlFile:{name:'期限利差.html',observationComparison:true}}]},'treasury',text)
    const page=await browser.newPage()
    const external=[]
    await page.route('**/*',r=>{external.push(r.request().url());return r.abort()})
    try{
      await page.setContent(pages[0].html)
      expect(await page.locator('footer a').getAttribute('href')).toBe(data.source)
      for(const width of [740,270,354,580]){
        await page.setViewportSize({width,height:520})
        const curve=page.getByRole('slider')
        await page.waitForFunction(()=>document.querySelector('svg').viewBox.baseVal.width===
          document.querySelector('.chart').clientWidth)
        const row=await page.locator('[data-workbench-controls]').evaluate(el=>{
          const box=q=>document.querySelector(q).getBoundingClientRect(),group=el.getBoundingClientRect()
          const dates=box('[data-workbench-time]'),left=box('[name=pair]')
          return {fits:document.body.scrollWidth<=innerWidth,starts:left.left===group.left,
            ends:dates.right===group.right,pair:box('[name=observation]').top===box('[name=baseline]').top,
            space:box('.metrics').top-group.bottom,wrap:dates.top>=left.bottom,
            font:Math.min(...Array.from(document.querySelectorAll('svg text'),n=>n.getBoundingClientRect().height))}
        })
        expect(row).toMatchObject({fits:true,starts:true,ends:true,pair:true,wrap:width===270})
        expect(row.space).toBeGreaterThanOrEqual(10)
        expect(row.font).toBeGreaterThanOrEqual(10)
        await curve.press('Home')
        for(const [i,field] of data.fields.entries()){
          if(i)await curve.press('ArrowRight')
          expect(await curve.getAttribute('aria-valuenow')).toBe(String(i+1))
          const labels=await page.locator('[data-observation-detail]>*').allTextContents()
          expect(labels.slice(0,3)).toEqual([field,data.rows[0][i+1]+'%',data.rows.at(-1)[i+1]+'%'])
        }
        await page.locator('g[data-series=observed] circle').nth(1).hover()
        expect(await curve.getAttribute('aria-valuenow')).toBe('2')
      }
      expect(external).toEqual([])
    }finally{await page.close()}
  },30000)

  // Use a complete, sourced price history for all three renderers. The
  // candle compares the current open and close. The daily figure instead
  // compares adjacent closes, including across market holidays.
  it.runIf(process.env.EWORK_VERIFY_PRICE_SERIES)('keeps actual price candles, volume and prior close distinct from business status colors',async()=>{
    const actual=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PRICE_SERIES,'utf8'))
    const {version,type,title,asOf,sources,variant,...series}=actual
    expect(variant).toBe('price-performance')
    expect(sources.some(s=>s.url?.startsWith('https://'))).toBe(true)
    const {candles}=series
    expect(candles.some(c=>c.close>c.open)).toBe(true)
    expect(candles.some(c=>c.close<c.open)).toBe(true)
    const common={version,type,title,asOf,sources}
    for(const data of [
      actual,
      {...common,variant:'candlestick',candles},
      {...common,variant:'charting',datasets:[{...series,id:series.symbol}],indicators:[],initialRange:'all'},
    ]){
      const saved=process.env.EWORK_VERIFY_SAVED_PRICE_DIR
      const output=saved?readFileSync(saved+'/'+data.variant+'-0.json','utf8'):acceptArtifactOutput(JSON.stringify(data))
      if(saved){
        const original=JSON.parse(output)
        const {refineStoredTemplateHtml}=await import('../packages/dsh-research-task-runtime/stored-template-refinements.js')
        const html=refineStoredTemplateHtml(original.html)
        expect(refineStoredTemplateHtml(html)).toBe(html)
        expect(readTemplateModel({...original,html}).data).toEqual(data)
      }
      await verify({data,output},async(f,source,width,page)=>{
        const chart=f.locator(source.variant==='charting'?'[data-technical-plot]':'canvas').first()
        await chart.waitFor()
        const palette=await chart.evaluate(async node=>{
          await document.fonts.ready
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
          const root=getComputedStyle(document.documentElement)
          const read=s=>root.getPropertyValue('--sherlock-'+s).trim()
          return ['price-up','price-down','muted','market-positive','market-negative'].map(read)
        })
        const [up,down,flat]=palette
        expect(palette.slice(3),source.variant+' '+width).toEqual([up,down])
        expect(parseInt(up.slice(1,3),16)).toBeGreaterThan(parseInt(up.slice(3,5),16))
        expect(parseInt(down.slice(1,3),16)).toBeLessThan(parseInt(down.slice(3,5),16))
        if(source.variant==='charting'){
          const volumes=await chart.locator('rect[width="4"][fill]').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fill))
          const wicks=await chart.locator('line[stroke][stroke-width="1"]').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).stroke))
          const rgb=key=>'rgb('+key.slice(1).match(/../gu).map(x=>parseInt(x,16)).join(', ')+')'
          const direction=c=>rgb(c.close===c.open?flat:c.close>c.open?up:down)
          expect(wicks).toEqual(candles.map(direction))
          expect(volumes).toEqual(candles.filter(c=>c.volume!==null).map(direction))
          return
        }
        const painted=await chart.evaluate((el,keys)=>{
          const ctx=el.getContext('2d'),pixels=ctx.getImageData(0,0,el.width,el.height).data
          const hits=keys.map(()=>0)
          const rgb=keys.map(key=>parseInt(key.slice(1),16))
          for(let i=0;i<pixels.length;i+=4){
            const at=rgb.indexOf((pixels[i]<<16)+(pixels[i+1]<<8)+pixels[i+2])
            if(at>=0&&pixels[i+3]>0)hits[at]++
          }
          return hits
        },[up,down])
        expect(painted.every(n=>n>0),source.variant+' '+width).toBe(true)
        if(source.variant!=='price-performance')return
        const change=f.locator('[data-price-change]')
        const check=async index=>{
          const last=candles[index],prior=candles[index-1]
          const delta=(last.close-prior.close)/prior.close*100
          expect(await change.getAttribute('data-move')).toBe(delta>0?'up':delta<0?'down':'same')
          expect(await change.innerText()).toContain((delta>0?'+':'')+delta.toFixed(2)+'%')
          expect(await change.getAttribute('aria-label')).toContain(prior.date)
          expect(await change.evaluate(el=>getComputedStyle(el,'::before').content)).toContain('较前收')
        }
        await chart.press('End')
        await check(candles.length-1)
        await chart.press('ArrowLeft')
        await check(candles.length-2)
        // A longer close or an OpenTerminal font must not push the
        // daily change onto a third line or detach the date picker.
        await page.setViewportSize({width:198,height:448})
        await expect.poll(()=>change.evaluate(el=>{
          const q=selector=>document.querySelector(selector).getBoundingClientRect()
          const price=q('[data-price-close]'),delta=el.getBoundingClientRect()
          const views=q('[data-price-views]'),range=q('[data-price-dates]')
          return innerWidth<=198&&views.right<=range.left&&range.top<views.bottom&&
            delta.top<price.bottom&&price.top<delta.bottom&&delta.left>=price.right&&
            delta.right<=innerWidth&&range.right<=innerWidth
        })).toBe(true)
        await chart.press('Home')
        expect(await change.innerText()).toBe('')
        expect(await change.evaluate(el=>getComputedStyle(el,'::before').content)).not.toContain('较前收')
      })
    }
  },40000)

  it.runIf(process.env.EWORK_VERIFY_MARKET_HEAT)('preserves reported weight, direction and legible quotes across heatmap selection and resize',async()=>{
    const data=JSON.parse(readFileSync(process.env.EWORK_VERIFY_MARKET_HEAT,'utf8'))
    expect(data.variant).toBe('heatmap')
    expect(data.sources.some(s=>s.url?.startsWith('https://'))).toBe(true)
    const {items}=data,total=items.reduce((n,item)=>n+item.weight,0)
    const outputs=[acceptArtifactOutput(JSON.stringify(data))]
    if(process.env.EWORK_VERIFY_STORED_HEAT)outputs.push(readFileSync(process.env.EWORK_VERIFY_STORED_HEAT,'utf8'))
    for(const output of outputs){
      const old=JSON.parse(output)
      const {refineStoredTemplateHtml}=await import('../packages/dsh-research-task-runtime/stored-template-refinements.js')
      const html=refineStoredTemplateHtml(old.html)
      expect(refineStoredTemplateHtml(html)).toBe(html)
      expect(readTemplateModel({...old,html}).data).toEqual(data)
      await verify({data,output},async(f,_,width,page)=>{
        const chart=f.locator('.market-heatmap'),tiles=chart.locator('.market-tile')
        const rows=f.locator('.market-heat-data tbody tr')
        expect(await tiles.count()).toBe(items.length)
        const inspect=async()=>{
          const bounds=await chart.boundingBox()
          const cells=await tiles.evaluateAll(nodes=>nodes.map(e=>{
            const r=e.getBoundingClientRect()
            const labels=[...e.children].filter(x=>x.clientHeight&&x.clientWidth)
            const clipped=labels.some(x=>{
              const b=x.getBoundingClientRect()
              return b.left<r.left-1||b.right>r.right+1||b.top<r.top-1||b.bottom>r.bottom+1||
               (x.tagName!=='STRONG'&&(x.scrollWidth>x.clientWidth+1||x.getClientRects().length>1))
            })
            return {area:r.width*r.height,clipped,color:getComputedStyle(e).backgroundColor}
          }))
          return {cells,error:Math.max(...cells.map((c,i)=>Math.abs(c.area/(bounds.width*bounds.height)-items[i].weight/total)))}
        }
        for(const w of [width,198,306,575,710]){
          await page.setViewportSize({width:w,height:416})
          await expect.poll(async()=>(await inspect()).error).toBeLessThan(.001)
          const {cells}=await inspect()
          expect(cells.every(c=>!c.clipped)).toBe(true)
          expect(await f.locator('body').evaluate(b=>b.scrollWidth<=innerWidth+1)).toBe(true)
          expect(await rows.evaluateAll(list=>list.every(r=>[...r.cells].slice(1).every(c=>
            c.clientWidth>=c.scrollWidth-1&&getComputedStyle(c).whiteSpace==='nowrap')))).toBe(true)
        }
        const size=async height=>{
          await page.setViewportSize({width:268,height})
          return f.locator('.market-heat-layout').evaluate(async layout=>{
            await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
            return layout.getBoundingClientRect().height
          })
        }
        expect(Math.abs(await size(278)-await size(624))).toBeLessThan(1)
        // The host must be able to shrink the card as well as grow it.
        const actualHeight=()=>f.locator('.market-heat-layout').evaluate(e=>
          Math.ceil(e.getBoundingClientRect().bottom+scrollY+parseFloat(getComputedStyle(document.body).paddingBottom)))
        const reported=()=>page.evaluate(()=>window.latestReadingSize?.intrinsicMetrics&&
          window.latestReadingSize.width===innerWidth?window.latestReadingSize.height:null)
        const summary=f.locator('.market-heat-data summary')
        if(!await rows.first().isVisible())await summary.click()
        const expanded=await actualHeight()
        await expect.poll(reported).toBe(expanded)
        await summary.click()
        expect(await rows.first().isVisible()).toBe(false)
        const compact=await actualHeight()
        expect(compact).toBeLessThan(expanded)
        await expect.poll(reported).toBe(compact)
        await summary.click()
        expect(await rows.first().isVisible()).toBe(true)
        await expect.poll(reported).toBe(expanded)
        const colors=async()=>(await inspect()).cells.map(c=>c.color)
        const before=await colors()
        await tiles.first().press('End')
        expect(await tiles.last().getAttribute('aria-pressed')).toBe('true')
        expect(await colors()).toEqual(before)
        const status=f.locator('.market-heat-readout')
        for(const [i,item] of items.entries()){
          const row=rows.nth(i)
          const tone=item.change===0?'neutral':item.change>0?'positive':'negative'
          expect(await row.locator('td').last().getAttribute('data-tone')).toBe(tone)
          await row.locator('td').first().click()
          expect(await status.textContent()).toContain(item.label)
          expect(await tiles.nth(i).getAttribute('aria-pressed')).toBe('true')
          expect(await row.getAttribute('aria-current')).toBe('true')
        }
        expect(await colors()).toEqual(before)
        await rows.last().press('Home')
        expect(await tiles.first().getAttribute('aria-pressed')).toBe('true')
        await rows.first().press('ArrowDown')
        expect(await status.textContent()).toContain(items[1].label)
        for(const group of [rows,tiles]){
          expect(await group.evaluateAll(nodes=>nodes.filter(node=>node.tabIndex===0).length)).toBe(1)
        }
      })
    }
  },50000)

  it.runIf(process.env.EWORK_VERIFY_BREADTH)('keeps sourced breadth totals, individual observations and methodology in separate bands',async()=>{
    const data=JSON.parse(readFileSync(process.env.EWORK_VERIFY_BREADTH,'utf8'))
    expect(data.variant).toBe('breadth')
    expect(data.sources.some(s=>s.url?.startsWith('https://'))).toBe(true)
    const total=data.advancing+data.flat+data.declining
    expect(total).toBeGreaterThan(0)
    const output=acceptArtifactOutput(JSON.stringify(data))
    await verify({data,output},async(f,_,width,page)=>{
      const figure=f.locator('.market-breadth')
      expect(await figure.locator('.market-participation').innerText()).toBe((data.advancing/total*100).toFixed(1)+'%')
      expect(await figure.locator('.market-metric .market-value').allTextContents()).toEqual(data.metrics.map(m=>m.value))
      expect(await figure.locator('.market-distribution>.market-detail').textContent()).toBe(data.note)
      const check=async(w,h)=>{
        await page.setViewportSize({width:w,height:h})
        const measured=await figure.evaluate(async root=>{
          await document.fonts.ready
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
          const rect=selector=>root.querySelector(selector).getBoundingClientRect()
          const top=rect('.market-participation'),counts=rect('.market-counts'),items=rect('.market-metrics')
          const note=rect('.market-distribution>.market-detail')
          const labels=[...root.querySelectorAll('.market-metric,.market-counts span')]
          const first=[...root.querySelectorAll('.market-metric')].map(e=>e.getBoundingClientRect())
          const columns=first.filter(p=>Math.abs(p.top-first[0].top)<1).length
          const padding=parseFloat(getComputedStyle(document.body).paddingBottom)
          return {columns,order:top.top<46&&items.top>=Math.max(top.bottom,counts.bottom)+5&&note.top>=items.bottom+4,
            overflow:document.body.scrollWidth>innerWidth+1||labels.some(n=>n.scrollWidth>n.clientWidth+1),
            height:Math.ceil(root.getBoundingClientRect().bottom+scrollY+padding)}
        })
        expect(measured.order).toBe(true)
        expect(measured.overflow).toBe(false)
        if(w>=268&&data.metrics.length>=2)expect(measured.columns).toBeGreaterThanOrEqual(2)
        // A glyph's ink can extend a fractional pixel beyond the layout box.
        await expect.poll(()=>page.evaluate(height=>{
          const reported=window.latestReadingSize
          return !!reported?.intrinsicMetrics&&reported.width===innerWidth&&
            reported.height>=height&&reported.height<=height+1
        },measured.height)).toBe(true)
        return measured.height
      }
      for(const w of [width,198,268,416,740])expect(await check(w,280)).toBe(await check(w,640))
    })
  },38000)

  it.runIf(process.env.EWORK_VERIFY_TICKER)('tracks each actual ticker price at the rendered point and keeps the current quote visible above history',async()=>{
    const data=JSON.parse(readFileSync(process.env.EWORK_VERIFY_TICKER,'utf8'))
    expect(data.variant).toBe('ticker-information')
    expect(data.sources.some(s=>s.url?.startsWith('https://'))).toBe(true)
    const {labels,values}=data.sparkline
    const history=labels.map((date,i)=>[date,values[i]])
    const known=history.filter(([,value])=>value!==null)
    const outputs=[acceptArtifactOutput(JSON.stringify(data))]
    if(process.env.EWORK_VERIFY_SAVED_TICKER)outputs.push(readFileSync(process.env.EWORK_VERIFY_SAVED_TICKER,'utf8'))
    for(const output of outputs){
      const old=JSON.parse(output)
      const {refineStoredTemplateHtml}=await import('../packages/dsh-research-task-runtime/stored-template-refinements.js')
      const html=refineStoredTemplateHtml(old.html)
      expect(refineStoredTemplateHtml(html)).toBe(html)
      expect(readTemplateModel({...old,html}).data).toEqual(data)
      await verify({data,output},async(f,_,width,page)=>{
        const chart=f.locator('[data-ticker-spark]'),rows=f.locator('.ticker-history tbody tr')
        const latest=f.locator('.ticker-quotes')
        const quote=await latest.textContent()
        expect(await rows.count()).toBe(labels.length)
        for(const w of [width,198,268,308,416,620,740]){
          await page.setViewportSize({width:w,height:420})
          const observed=await chart.evaluate(async svg=>{
            await document.fonts.ready
            await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
            const readout=document.querySelector('[data-ticker-readout]')
            const dots=[...svg.querySelectorAll('circle')]
            return dots.map(point=>{
              const {x,y,width,height}=point.getBoundingClientRect()
              svg.dispatchEvent(new PointerEvent('pointermove',{clientX:x+width/2,clientY:y+height/2,bubbles:true}))
              return readout.textContent
            })
          })
          expect(observed).toEqual(known.map(([date,value])=>date+' · '+value+' '+data.priceUnit))
          const shown=await f.locator('.ticker-summary').evaluate(s=>{
            const rect=sel=>s.querySelector(sel).getBoundingClientRect()
            const intact=[...s.querySelectorAll('.ticker-quotes dd')].every(d=>
              d.scrollWidth<=d.clientWidth+1&&d.clientHeight<=parseFloat(getComputedStyle(d).lineHeight)*2.1)
            return intact&&rect('.ticker-quotes').top<70&&rect('.ticker-info').bottom<=rect('.ticker-history').top&&
              document.body.scrollWidth<=innerWidth+1
          })
          expect(shown).toBe(true)
        }
        const check=async index=>{
          expect(await f.locator('[data-ticker-readout]').textContent()).toContain(labels[index])
          expect(await rows.nth(index).getAttribute('aria-current')).toBe('true')
          expect(await latest.textContent()).toBe(quote)
        }
        await chart.press('Home')
        await check(0)
        await chart.press('ArrowRight')
        await check(1)
        if(!await rows.first().isVisible())await f.locator('.ticker-history summary').click()
        await rows.last().click()
        await check(labels.length-1)
        await rows.last().press('ArrowUp')
        await check(labels.length-2)
      })
    }
  },42000)

  // Exercise the exact provider receipts through the host preview. Retain
  // both the date window and axis limits until the user picks a new range.
  for(const [profile,source,params,layoutProfile] of [
    ['candlestick','tencent-history',{symbol:'sh600519',limit:100}],
    ['price-volume','kraken-candles',{pair:'ETHUSD',interval:60,limit:72}],
    ['price-volume','kraken-candles',{pair:'XBTUSD',interval:60,limit:96},'openterminal'],
  ])it('keeps the period group at the right and reads the selected source values in '+(layoutProfile||profile),async()=>{
    const candle=profile==='candlestick',n=candle?5:15
    const panel={type:'market',title:params.symbol||params.pair,publicData:{
      profile,requests:[{source,parameters_json:JSON.stringify(params)}],
      intervalMinutes:candle?1440:60,...(layoutProfile?{layoutProfile}:{})
    }}
    const result=await preparePublicDataPanel(panel,client)
    await verify(result,async(f,data,width,page)=>{
      if(width===354)await page.setViewportSize({width:270,height:446})
      const chart=f.locator(candle?'canvas':'.price-volume svg').first()
      const attr=candle?'data-candle-range':'data-price-volume-range'
      const range=count=>f.locator('['+attr+'="'+count+'"]')
      const state=async()=>JSON.parse(await chart.getAttribute('data-workbench-chart-view'))
      const read=f.locator(candle?'.market-ohlc':'.price-volume-readout')
      const when=()=>read.locator('time').evaluate(e=>e.dateTime||e.textContent)
      const dates=candle?data.candles.map(r=>r.date):data.labels
      await range(n).click()
      const controls=f.locator(candle?'.market-candle-controls':layoutProfile?'.ot-price-volume-toolbar':'.price-volume-controls')
      const toolRect=await controls.boundingBox(),last=await controls.locator('button:visible').last().boundingBox()
      expect(Math.abs(last.x+last.width-toolRect.x-toolRect.width)).toBeLessThanOrEqual(1)
      expect((await read.boundingBox()).y-toolRect.y-toolRect.height).toBeGreaterThanOrEqual(5)
      const view=await state()
      expect(view).toMatchObject({start:dates.at(-n),end:dates.at(-1)})
      expect(await when()).toBe(view.end)
      if(candle){
        const ma=data.candles.slice(-60).reduce((sum,r)=>sum+r.close,0)/60
        expect(view.lo).toBeLessThan(ma)
        expect(view.hi).toBeGreaterThan(ma)
        expect(await f.locator('.market-ma').innerText()).toContain('MA60 '+Number(ma.toFixed(3)))
        expect(await f.locator('.market-candle-coverage').innerText()).toContain(n+' 个交易日')
      }else{
        expect(await read.locator('b').last().textContent()).toBe(String(data.volumes.at(-1)))
        if(layoutProfile){
          expect(await f.locator('.ot-record-scroll tbody tr:visible').count()).toBe(n)
          const values=data.prices.slice(-n)
          expect(await f.locator('.ot-chart-extremes dd').allTextContents()).toEqual([Math.max(...values),Math.min(...values)].map(String))
          expect(await f.locator('.ot-price-volume-toolbar time').evaluateAll(ts=>ts.map(t=>t.dateTime))).toEqual([view.start,view.end])
        }else expect(await f.locator('details tbody tr').count()).toBe(dates.length)
      }
      await chart.press('Home')
      expect(await when()).toBe(view.start)
      await chart.press('End')
      expect(await when()).toBe(view.end)
      await range('all').click()
      expect((await state()).start).toBe(dates[0])
      await chart.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),view)
      expect(await state()).toEqual(view)
      expect(await range(n).getAttribute('aria-pressed')).toBe('true')
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_REPO_RANK)('groups repository metrics, preserves full names and walks the displayed rank after sorting',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const file of JSON.parse(process.env.EWORK_VERIFY_REPO_RANK)){
      const {plan,cards,prompt}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      expect(cards[0].status).toBe('completed')
      const {data}=readTemplateModel(cards[0].output)
      expect(data.rows.length).toBeGreaterThanOrEqual(3)
      expect(data.rows.every((r,i)=>data.rowLinks[i]==='https://github.com/'+r[0])).toBe(true)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(plan.panels[0],prompt,plan.panels))
      await verify({data,output},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const control=key=>host.locator('[data-key="'+key+'"]')
        await control('angle-rank').click()
        const names=host.locator('button.with-context .name>span')
        const chosen=host.locator('.inspect .point-picker>span')
        const label=i=>String(model.rows[i][0])
        for(const [metric,field] of model.exploration.fields.entries()){
          await control('measure').selectOption(String(metric))
          const ranked=model.rows.map((_,i)=>i).sort((a,b)=>model.rows[b][field.field]-model.rows[a][field.field])
          expect(await names.allTextContents()).toEqual(ranked.map(label))
          const lead=ranked[0]
          await control('row-rank-'+lead).click()
          expect(await chosen.textContent()).toBe(label(lead))
          expect(await control('select-record-prev').isDisabled()).toBe(true)
          await control('select-record-next').press('Enter')
          const second=ranked[1]
          expect(await chosen.textContent()).toBe(label(second))
          expect(await control('row-rank-'+second).getAttribute('aria-pressed')).toBe('true')
          expect(await host.locator('a[slot]').getAttribute('href')).toBe(model.rowLinks[second])
          await control('select-record').selectOption({index:2})
          expect(await chosen.textContent()).toBe(label(ranked[2]))
          for(const w of [width,242,416,661,832]){
            await page.setViewportSize({width:w,height:492})
            await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
            const check=await host.evaluate(n=>{
              const all=q=>[...n.shadowRoot.querySelectorAll(q)],one=q=>n.shadowRoot.querySelector(q)
              const list=one('.repository-list'),detail=one('.inspect-slot')
              const rect=el=>el.getBoundingClientRect()
              const id=all('button.row .name')
              const head=rect(list)
              return {
                scroll:list.scrollHeight-list.clientHeight,
                names:id.every(e=>e.querySelector('.repo-title')&&e.querySelector('.repo-namespace')),
                clipped:all('.name,.context,.bar,.value,.point-picker,.measures,.facts,.description,.record-list').some(e=>e.scrollWidth>e.clientWidth+1),
                grouped:head.right<=rect(detail).left?parseFloat(getComputedStyle(detail).borderLeftWidth)>0:head.bottom<=rect(detail).top,
                meta:parseFloat(getComputedStyle(one('.inspect dl.facts')).borderTopWidth)>0
              }
            })
            expect(check).toEqual({scroll:0,names:true,clipped:false,grouped:true,meta:true})
          }
        }
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_REPO_COLUMNS)('keeps the settings target beside the tabs and sizes rows for the visible columns',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {plan,cards,prompt}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_REPO_COLUMNS,'utf8'))
    expect(plan.dataMode).not.toBe('simulated')
    const {data}=readTemplateModel(cards[0].output)
    expect(data.sources.some(s=>/github\.com$/u.test(new URL(s.url).hostname))).toBe(true)
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(plan.panels[0],prompt,plan.panels))
    await verify({data,output},async(f,model,width,page)=>{
      const host=f.locator('[data-reading-composition]'),buttons=host.locator('header .switches>.mode')
      const first=host.locator('header .switches>.link')
      const steady=()=>host.evaluate(async()=>{
        await document.fonts.ready
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      })
      const table=f.locator('.market-table-wrap:visible')
      const heights=()=>table.locator('tbody tr:visible').evaluateAll(rows=>rows.map(r=>r.offsetHeight))
      for(const w of [784,416,872]){
        await page.setViewportSize({width:w,height:630})
        const positions=[]
        expect(await buttons.count()).toBeGreaterThan(2)
        for(let i=0;i<await buttons.count();i++){
          await buttons.nth(i).click()
          await steady()
          positions.push((await first.boundingBox()).x)
        }
        expect(Math.max(...positions)-Math.min(...positions)).toBeLessThan(w===416?30:3)
        await expect.poll(async()=>new Set(await heights()).size).toBe(1)
        const before=await heights()
        expect(before).toHaveLength(model.rows.length)
        expect(before[0]).toBeLessThan(35)
        const details=f.locator('[data-row-reader]')
        if(!await details.evaluate(d=>d.open))await details.locator('summary').click()
        const clocks=details.locator('[data-reading-time] dd')
        await expect.poll(()=>clocks.count()).toBe(2)
        const ticks=await clocks.evaluateAll(values=>values.map(v=>[v.getBoundingClientRect().top,v.textContent]))
        expect(ticks[0][0]).toBeCloseTo(ticks[1][0],0)
        expect(model.rows.some(r=>ticks.every(([,t])=>r.includes(t)))).toBe(true)
        const prose=table.locator('[data-reading-clip]').first()
        const original=await prose.textContent()
        // The description may be in a middle group on a narrow viewport.
        const next=f.getByRole('button',{name:'查看右侧列',exact:true})
        for(let page=0;page<data.columns.length;page++){
          if(!await table.evaluate(el=>el.hasAttribute('data-reader-offpage')))break
          await next.click()
          await steady()
        }
        await expect.poll(()=>prose.evaluate(p=>{
          const bounds=p.closest('.market-table-wrap').getBoundingClientRect(),rect=p.getBoundingClientRect()
          return rect.left>=bounds.left&&rect.right<=bounds.right+1
        })).toBe(true)
        await expect.poll(async()=>Math.max(...await heights())).toBeGreaterThan(before[0])
        expect(await prose.textContent()).toBe(original)
        await table.evaluate(el=>el.scrollLeft=0)
        await expect.poll(heights).toEqual(before)
      }
    })
  },50000)

  it.runIf(process.env.EWORK_VERIFY_TOOLBAR_SPACE)('uses spare tab space without moving the time group or wrapping the settings action',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const [file,index] of JSON.parse(process.env.EWORK_VERIFY_TOOLBAR_SPACE)){
      const {plan,cards,prompt}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      expect(cards[index].status).toBe('completed')
      const {data}=readTemplateModel(cards[index].output)
      expect(data.rows.length).toBeGreaterThan(1)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(plan.panels[index],prompt,plan.panels))
      await verify({data,output},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const tabs=host.locator('header .switches>.mode')
        expect(await tabs.count()).toBeGreaterThan(2)
        for(const w of [416,205,222,354,570,618,width,416]){
          await page.setViewportSize({width:w,height:438})
          const geometry=()=>host.evaluate(async element=>{
            await document.fonts.ready
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
            const head=element.shadowRoot.querySelector('header')
            const rect=n=>n.getBoundingClientRect()
            const [first,next]=head.querySelectorAll('.switches>.mode')
            const menu=head.querySelector('.switches>.link')
            const controls=head.querySelector('.controls:not([hidden])')
            const padding=(e,side)=>parseFloat(getComputedStyle(e)['paddingInline'+side])
            const gap=rect(next).left-rect(first).right+padding(next,'Start')+padding(first,'End')
            return {line:rect(menu).top<rect(first).bottom,
              left:Math.abs(rect(first).left-rect(head).left)<1,
              right:!controls||Math.abs(rect(controls).right-rect(head).right)<1,
              clear:!controls||(head.hasAttribute('data-stacked')?rect(menu).bottom<=rect(controls).top:rect(menu).right<=rect(controls).left),
              roomy:innerWidth!==416||gap>=parseFloat(getComputedStyle(head).fontSize),
              read:[...head.querySelectorAll('.mode[data-brief]')].every(b=>b.getAttribute('aria-label')===b.textContent)}
          })
          await expect.poll(geometry,{timeout:2200}).toEqual({line:true,left:true,right:true,clear:true,roomy:true,read:true})
        }
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_QUOTE_MATRIX)('compares prices in aligned columns and keeps the selected quote and source fields together',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const file of JSON.parse(process.env.EWORK_VERIFY_QUOTE_MATRIX)){
      const {plan,cards,prompt}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      expect(cards[0].status).toBe('completed')
      const {data}=readTemplateModel(cards[0].output)
      expect(data.rows.length).toBeGreaterThanOrEqual(3)
      expect(data.columns).toContain('最后报价（北京时间）')
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(plan.panels[0],prompt,plan.panels))
      await verify({data,output},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const control=key=>host.locator('[data-key="'+key+'"]')
        await control('angle-matrix').click()
        const grid=host.locator('.column-view.session-prices')
        expect(await grid.count()).toBe(1)
        const buttons=grid.locator('.field-head button')
        const ids=await buttons.evaluateAll(bs=>bs.map(b=>Number(b.dataset.key.slice(5))))
        expect(ids.length).toBe(5)
        const list=grid.locator('.field-row')
        const prices=await list.evaluateAll(rs=>rs.map(r=>[Number(r.dataset.key.slice(5)),
          r.querySelector('.field-object .hint')?.textContent,...Array.from(r.querySelectorAll('.field-raw'),m=>m.textContent)]))
        for(const [i,code,...display] of prices){
          expect(code).toBe(model.rows[i][1])
          expect(display).toEqual(ids.map(j=>Number(model.rows[i][j]).toFixed(2)))
        }
        for(const w of [416,205,315,354,548,832,width]){
          await page.setViewportSize({width:w,height:438})
          const geometry=()=>grid.evaluate(async el=>{
            await document.fonts.ready
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
            const rect=n=>n.getBoundingClientRect(),q=s=>el.querySelector(s),all=s=>Array.from(el.querySelectorAll(s))
            const heading=rect(q('.field-head')),viewport=rect(q('.column-scroll')),rows=all('.field-row')
            const buttons=all('.field-head button')
            const raw=q('.field-receipt')
            const paired=el.dataset.layout==='paired'
            return {
              room:!all('.field-head,.field-row,.field-row b,.field-object,.field-value,.field-receipt dd')
                .some(c=>c.scrollWidth>c.clientWidth+1),
              complete:!rows.some(row=>{
                const r=rect(row)
                return [heading.bottom,viewport.bottom].some(edge=>r.top<edge-1&&r.bottom>edge+1)
              }),
              visible:rows.length>3||q('.column-scroll').scrollHeight<=q('.column-scroll').clientHeight+1,
              aligned:paired||rows.every(row=>[...row.querySelectorAll('.field-value')]
                .every((c,i)=>Math.abs(rect(c).right-rect(buttons[i]).right)<=1)),
              linked:!raw||rect(raw).bottom<=viewport.bottom+1&&
                rect(raw.previousElementSibling).top>=heading.bottom-1&&
                Math.abs(rect(raw.previousElementSibling).bottom-rect(raw).top)<=1,
              grouped:!raw||innerWidth<740||new Set([...raw.children].map(c=>Math.round(rect(c).top))).size===2&&
                [...raw.children].filter(c=>rect(c).top===rect(raw.firstElementChild).top).length===4
            }
          })
          const check=()=>expect.poll(geometry,{timeout:2300,message:'width '+w}).toEqual({
            room:true,complete:true,visible:true,aligned:true,linked:true,grouped:true
          })
          await check()
          if(model.rows.length===6){
            const pane=grid.locator('.column-scroll')
            const range=grid.locator('.quote-window')
            const scrolled=()=>pane.evaluate(el=>el.scrollHeight>el.clientHeight+1)
            if(w===832){
              await expect.poll(scrolled).toBe(false)
              expect(await range.isVisible()).toBe(false)
            }
            if(w===315){
              await expect.poll(scrolled).toBe(true)
              await expect.poll(()=>range.textContent()).toMatch(/^1–\d+ \/ 6$/)
              await control('quotes-next').click()
              await expect.poll(()=>range.textContent()).not.toMatch(/^1–/)
              await control('quotes-prev').click()
              await expect.poll(()=>range.textContent()).toMatch(/^1–/)
              await list.first().press('End')
              await expect.poll(()=>range.textContent()).toMatch(/–6 \/ 6$/)
              await list.last().press('Home')
              await expect.poll(()=>range.textContent()).toMatch(/^1–/)
              expect(await grid.locator('.field-receipt').count()).toBe(0)
              await check()
            }
          }
          const target=list.nth(2)
          const key=Number((await target.getAttribute('data-key')).slice(5))
          await target.click()
          expect(await grid.locator('.field-receipt dd').allTextContents()).toEqual(model.rows[key].slice(1).map(String))
          await check()
          await target.click()
          await buttons.nth(1).click()
          const ordered=await list.evaluateAll(rs=>rs.map(r=>Number(r.dataset.key.slice(5))))
          const column=ids[1]
          const levels=model.rows.map(row=>Number(row[column]))
          const expected=[...levels].sort((a,b)=>b-a)
          if((await buttons.nth(1).getAttribute('aria-label')).includes('当前升序'))expected.reverse()
          expect(ordered.map(i=>levels[i])).toEqual(expected)
        }
      })
    }
  },65000)

  it.runIf(process.env.EWORK_VERIFY_SCATTER_GROUPS)('groups axis controls, selected point values and event details at the actual card width',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const file of JSON.parse(process.env.EWORK_VERIFY_SCATTER_GROUPS)){
      const {plan,prompt,cards}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      expect(cards[0].status).toBe('completed')
      const {data}=readTemplateModel(cards[0].output)
      expect(data.rows.length).toBeGreaterThan(1)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(plan.panels[0],prompt,plan.panels))
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const button=key=>host.locator('[data-key="'+key+'"]')
        await button('angle-scatter').click()
        const event=await host.locator('.inspect-slot').isVisible()
        const control=button(event?'select-record':'point-record')
        await control.waitFor()
        const measure=host.locator('.scatter-caption .x-measure')
        expect(await measure.isVisible()).toBe(true)
        for(const w of [width,222,416,620,621,862]){
          await page.setViewportSize({width:w,height:584})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
          const r=await host.evaluate(node=>{
            const get=s=>node.shadowRoot.querySelector(s), box=e=>e.getBoundingClientRect()
            const field=get('.scatter .field'),axes=get('.scatter-caption'),graph=get('.scatter-slot')
            const card=get('.inspect-slot'),paired=get('.point-selection')
            const edge=(el,axis)=>parseFloat(getComputedStyle(el)[axis])
            const layout=card?(box(graph).right<=box(card).left?
              edge(card,'borderLeftWidth')>0&&edge(card,'paddingLeft')>=10:
              box(graph).bottom<=box(card).top&&edge(card,'borderTopWidth')>0&&edge(card,'paddingTop')>=6):
              paired&&box(paired).top>=box(field).bottom&&edge(paired,'borderTopWidth')>0&&paired.contains(get('.stepper'))&&paired.contains(get('.point-details'))
            const items=[...node.shadowRoot.querySelectorAll('.scatter-caption,.observations,.point-selection,.point-details,.stepper,.facts,.analysis')]
            const aligned=!card||box(graph).right>box(card).left||
              Math.abs(box(axes).bottom-box(card.querySelector('.stepper')).bottom)<1
            return {layout:!!layout,aligned,axes:box(axes).bottom<=box(field).top,overflow:items.some(e=>e.scrollWidth>e.clientWidth+1)}
          })
          expect(r).toEqual({layout:true,aligned:true,axes:true,overflow:false})
        }
        await control.selectOption('0')
        await expect.poll(()=>control.inputValue()).toBe('0')
        await button(event?'select-record-next':'point-record-next').press('Enter')
        await expect.poll(()=>control.inputValue()).toBe('1')
        const selected=event?'.record-heading strong':'.point-picker>span'
        expect(await host.locator(selected).textContent()).toBe(String(data.rows[1][0]))
        expect(await button('scatter-1').getAttribute('aria-pressed')).toBe('true')
        if(event){
          const source=host.locator('a[slot]').first()
          expect(await source.getAttribute('href')).toBe(data.rowLinks[1])
          // Only compare observed events. The same two values can identify
          // different times, places and source URLs.
          const byPosition=new Map()
          data.rows.forEach((row,i)=>{
            const xy=JSON.stringify([row[1],row[2]])
            if(!byPosition.has(xy))byPosition.set(xy,[])
            byPosition.get(xy).push(i)
          })
          for(const ids of byPosition.values()){
            if(ids.length<2)continue
            const group=button('coincident-'+ids[0])
            await control.selectOption(String(ids[0]))
            await expect.poll(()=>group.isVisible()).toBe(true)
            expect(await group.textContent()).toContain(String(ids.length))
            for(const i of ids.slice(1)){
              await group.click()
              expect(await control.inputValue()).toBe(String(i))
              expect(await source.getAttribute('href')).toBe(data.rowLinks[i])
              expect(await button('scatter-'+i).getAttribute('aria-pressed')).toBe('true')
            }
            await group.press('Enter')
            expect(await source.getAttribute('href')).toBe(data.rowLinks[ids[0]])
            await expect.poll(()=>group.evaluate(b=>b.matches(':focus'))).toBe(true)
            await page.keyboard.press('Enter')
            expect(await source.getAttribute('href')).toBe(data.rowLinks[ids[1]])
          }
        }else{
          expect(await host.locator('.point-details b').count()).toBe(2)
          const axis=button('scatter-measure')
          if(await axis.isVisible()){
            const first=await axis.inputValue()
            await axis.selectOption(first==='0'?'1':'0')
            expect(await axis.inputValue()).not.toBe(first)
            expect(await control.inputValue()).toBe('1')
          }
        }
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_SPARSE_PLOTS)('keeps sparse scatter labels beside real observations and switches between near-coincident records',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const file of JSON.parse(process.env.EWORK_VERIFY_SPARSE_PLOTS)){
      const {plan,prompt,cards}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      const original=cards[0].output
      const model=JSON.parse(original.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/u)[1])
      const data=model.data
      const output=composeOutput(JSON.stringify(original),panelComposition(plan.panels[0],prompt,plan.panels))
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        await host.locator('[data-key="angle-scatter"]').click()
        const labels=host.locator('.point-label:visible')
        const compare=()=>host.locator('.scatter .field').evaluate(plot=>{
          const list=[...plot.querySelectorAll('.point-label:not([hidden])')]
          const rect=x=>x.getBoundingClientRect()
          const area=rect(plot),boxes=list.map(rect)
          const dots=[...plot.querySelectorAll('.plot-dot')].map(rect)
          const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1
          return boxes.every((a,i)=>a.left>=area.left-1&&a.top>=area.top-1&&a.right<=area.right+1&&a.bottom<=area.bottom+1&&
            !boxes.slice(i+1).some(b=>overlap(a,b))&&!dots.some(b=>overlap(a,b)))
        })
        for(const w of [width,301,832,416]){
          await page.setViewportSize({width:w,height:620})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
          await expect.poll(()=>labels.count()).toBe(data.rows.length)
          await expect.poll(compare).toBe(true)
          for(const item of await labels.allTextContents())expect(data.rows.some(r=>r[0]===item)).toBe(true)
        }
        for(const row of data.rows){
          const name=row[0]
          const chip=labels.filter({hasText:name})
          await chip.click()
          expect(await chip.getAttribute('aria-pressed')).toBe('true')
          const readouts=await host.locator('.point-details b').allTextContents()
          if(data.columns[1]==='证券代码'){
            expect(data.columns[2]).toBe('最新价（元）')
            expect(data.columns[8]).toBe('相对昨收涨跌幅（%）')
            expect(readouts).toEqual([row[2]+' 元',row[8]+'%'])
          }else expect(readouts.map(s=>s.replaceAll(',',''))).toContain(String(row[1]))
        }
        await host.locator('[data-key="original"]').click()
        expect(await f.locator('.market-table-wrap tbody tr').count()).toBe(data.rows.length)
      })
    }
  },45000)

  async function verify({data,output},check,extraSizes=[]){
    const html=JSON.parse(output).html
    for(const [width,theme] of [[740,'light'],[354,'dark'],...extraSizes]){
      const page=await browser.newPage({viewport:{width,height:416},colorScheme:theme,reducedMotion:'reduce'})
      const errors=[]
      page.setDefaultTimeout(5000)
      page.on('pageerror',e=>errors.push(e.message))
      try{
        // The preview requires a secure context for its interaction IDs.
        const url='http://127.0.0.1/component'
        const body=buildResearchHtmlPreview(html,data.title,theme,{workbench:true,notoFont:'runtime'})
        await page.addInitScript(()=>{
          if(self!==top)return
          addEventListener('message',({source,data})=>{
            if(source===document.querySelector('#preview')?.contentWindow&&data?.type==='sherlock-workbench-content-size')window.latestReadingSize=data
          })
        })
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
        await check(f,data,width,page)
        expect(await fits()).toBe(true)
        expect(errors).toEqual([])
      }finally{await page.close()}
    }
  }

  it.runIf(process.env.EWORK_VERIFY_SHARED_WATCHLIST)('aligns selected annual levels and all reported trend points across real statement views',async()=>{
    const {request,submitted}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_SHARED_WATCHLIST,'utf8'))
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {panels}=validateWorkbench({...submitted,originalRequest:request})
    for (const panel of panels.filter(p=>p.type==='chart')){
      const data=panel.artifact
      const bars=data.unit==='亿元'
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(panel,request,panels))
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const control=k=>host.locator('[data-key="'+k+'"]')
        const row=i=>control('row-series-'+i)
        expect(await control('analysis').textContent()).toBe(bars?'年度对照':'逐项走势')
        expect(await control('date').inputValue()).toBe('4')
        const source=await f.locator('#sherlock-template-data').textContent()
        if(!bars){
          const dots=await row(0).locator('.mini-point').count()
          expect(dots).toBe(data.labels.length-1)
        }
        for(const i of [0,1,2]){
          await row(i).locator('.name').click()
          const line=data.series[i]
          for(const [key,fn] of [['min',Math.min],['max',Math.max]]){
            const step=line.values.indexOf(fn(...line.values))
            const label=await control(key).locator('.when').textContent()
            expect(label).toBe(data.labels[step])
            await control(key).click()
            expect(await control('date').inputValue()).toBe(String(step))
            expect(await row(i).getAttribute('aria-pressed')).toBe('true')
            for (const [j,series] of data.series.entries()){
              const value=await row(j).locator('.value b').textContent()
              expect(Number(value.replaceAll(',',''))).toBe(series.values[step])
              expect(value).toMatch(/\.\d{2}$/u)
            }
          }
        }
        for(const w of width>700?[931,602,489,416]:[391,354,312,263]){
          await page.setViewportSize({width:w,height:520})
          const layout=await host.locator('.trend-facts').evaluate(el=>{
            const children=[...el.children].map(c=>c.getBoundingClientRect())
            const clash=children.some((a,i)=>children.slice(i+1).some(b=>a.right>b.left+.8&&a.left<b.right-.8&&a.bottom>b.top+.8&&a.top<b.bottom-.8))
            const root=el.getRootNode()
            const overflow=[el,...el.children,root.querySelector('.record-list')].some(c=>c.scrollWidth>c.clientWidth+1)
            const ends=[...root.querySelectorAll('.row button.value,button.row .value b')].map(n=>n.getBoundingClientRect().right)
            return {clash,overflow,skew:Math.max(...ends)-Math.min(...ends)}
          })
          expect(layout.clash).toBe(false)
          expect(layout.overflow).toBe(false)
          expect(layout.skew).toBeLessThan(1)
        }
        expect(await f.locator('#sherlock-template-data').textContent()).toBe(source)
      })
    }
  },60000)

  it.runIf(process.env.EWORK_VERIFY_ANNUAL_COVERAGE)('uses one observed range for all annual rank rows and keeps missing dates selectable',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_ANNUAL_COVERAGE,'utf8'))
    const {panel,raw}=saved
    expect(saved.fixedHistory).toBe(true)
    expect(panel.publicData.profile).toBe('world-bank-trend')
    const artifact=saved.cards[0].output
    const {data}=readTemplateModel(artifact)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(JSON.stringify(artifact),panelComposition(panel,raw))
    const {series,labels}=data
    const count=labels.map((_,j)=>series.filter(r=>Number.isFinite(r.values[j])).length)
    const first=count.findIndex(n=>n>0),last=count.findLastIndex(n=>n>0)
    const gap=first>0?first-1:last+1
    const comparable=count.map((n,j)=>n>=2?j:-1).filter(j=>j>=0)
    const nearest=comparable.slice().sort((a,b)=>Math.abs(a-gap)-Math.abs(b-gap))[0]
    expect(first).toBeGreaterThanOrEqual(0)
    expect(last).toBeGreaterThan(first)
    expect(count[gap]).toBe(0)
    expect(comparable.length).toBeGreaterThan(1)
    await verify({data,output},async(f,_data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=k=>host.locator('[data-key="'+k+'"]')
      const date=key('date'),heading=host.locator('.trend-rows .labels .spark span')
      const chart=key('row-rank-0').locator('svg.mini')
      expect(await date.locator('option').count()).toBe(labels.length)
      expect(await heading.allTextContents()).toEqual([labels[first],labels[last]])
      expect(await date.inputValue()).toBe(String(comparable.at(-1)))
      expect(await host.locator('.rank-coverage').textContent()).toContain(labels[gap])
      if(data.unit==='%'&&series.every(r=>Number.isFinite(r.values[comparable.at(-1)]))){
        const j=comparable.at(-1)
        for(const [i,r] of series.entries()){
          const cell=key('row-rank-'+i).locator('.value b')
          expect(await cell.textContent()).toBe(r.values[j].toFixed(2))
          expect(await cell.getAttribute('title')).toContain(String(r.values[j])+'%')
        }
      }
      for(const size of [222,width,790]){
        await page.setViewportSize({width:size,height:636})
        await date.selectOption(String(gap))
        expect(await date.inputValue()).toBe(String(gap))
        expect(await host.locator('.summary').count()).toBe(0)
        expect(await host.locator('.ordinal').count()).toBe(0)
        expect(await host.locator('.rank-coverage').textContent()).toContain(labels[gap])
        expect(await chart.locator('line[stroke-dasharray]').count()).toBe(0)
        expect(await key('rank-nearest').textContent()).toContain(labels[nearest])
        await key('rank-nearest').press('Enter')
        expect(await date.inputValue()).toBe(String(nearest))
        expect(await date.evaluate(e=>e.matches(':focus'))).toBe(true)
        expect(await host.locator('.rank-totals .answer').count()).toBe(3)
        for(const k of [last,first,Math.round((first+last)/2)]){
          const box=await chart.boundingBox()
          const x=k===first?1:k===last?box.width-1:box.width*(k-first)/(last-first)
          await chart.hover({position:{x,y:box.height/2}})
          expect(await key('row-rank-0').locator('.spark').getAttribute('title')).toContain(labels[k])
          if(data.unit==='%'&&Number.isFinite(series[0].values[k]))
            expect(await key('row-rank-0').locator('.spark').getAttribute('title')).toContain(String(series[0].values[k])+'%')
          await chart.click({position:{x,y:box.height/2}})
          expect(await date.inputValue()).toBe(String(k))
        }
        expect(await f.locator('body').evaluate(b=>b.scrollWidth<=innerWidth+1)).toBe(true)
        expect(await host.locator('.rank-coverage').evaluate(b=>b.scrollWidth<=b.clientWidth+1)).toBe(true)
      }
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_ANNUAL_COMPARISON)('ties annual sparklines, dates and ranked extremes to the same observed rows',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_ANNUAL_COMPARISON,'utf8'))
    const {panels}=saved.plan
    expect(saved.plan.dataMode).not.toBe('simulated')
    expect(panels[0].publicData).toMatchObject({profile:'world-bank-trend',intervalMinutes:0})
    expect(saved.cards[0].status).toBe('completed')
    const raw=saved.cards[0].output
    const data=readTemplateModel(typeof raw==='string'?JSON.parse(raw):raw).data
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(typeof raw==='string'?raw:JSON.stringify(raw),panelComposition(panels[0],saved.prompt,panels))
    const {series,labels}=data
    const readings=series.flatMap(r=>r.values).filter(Number.isFinite)
    const bottom=Math.min(...readings),top=Math.max(...readings)
    expect(series.length).toBeGreaterThan(1)
    expect(labels.length).toBeGreaterThan(8)
    await verify({data,output},async(f,_data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const button=k=>host.locator('[data-key="'+k+'"]')
      const row=i=>button('row-rank-'+i)
      const head=host.locator('.trend-rows .labels .spark')
      const current=async(i,j)=>{
        expect(await row(i).getAttribute('aria-pressed')).toBe('true')
        expect(await button('date').inputValue()).toBe(String(j))
        expect(await host.locator('.trend-facts>div .when').textContent()).toBe(labels[j])
        const names=series.slice().sort((a,b)=>b.values[j]-a.values[j]).map(r=>r.name)
        expect(await host.locator('.trend-rows button .name span').allTextContents()).toEqual(names)
      }
      await head.waitFor()
      expect(await head.textContent()).toContain('同一刻度')
      expect(await head.locator('span').allTextContents()).toEqual([labels[0],labels.at(-1)])
      for(const [i,{values}] of series.entries()){
        const graphic=row(i).locator('svg.mini')
        // Independently check each point on the common vertical scale.
        const path=await graphic.locator('path').first().getAttribute('d')
        const ordinates=Array.from(path.matchAll(/(?:M|L)[\d.]+ ([\d.]+)/gu),m=>Number(m[1]))
        expect(ordinates).toHaveLength(values.filter(Number.isFinite).length)
        values.filter(Number.isFinite).forEach((n,j)=>expect(ordinates[j]).toBeCloseTo(28-25*(n-bottom)/(top-bottom),1))
        for(const [step,which] of [['min',Math.min],['max',Math.max]]){
          await row(i).locator('.name').click()
          const j=values.indexOf(which(...values.filter(Number.isFinite)))
          expect(await button(step).locator('.when').textContent()).toBe(labels[j])
          await button(step).click()
          await current(i,j)
        }
      }
      const target=1, index=Math.floor(labels.length/3)
      const graph=row(target).locator('svg.mini'), rect=await graph.boundingBox()
      await graph.click({position:{x:rect.width*(3+112*index/(labels.length-1))/118,y:rect.height/2}})
      await current(target,index)
      await row(0).press('ArrowRight')
      await current(0,index+1)
      expect(await row(0).evaluate(el=>el.matches(':focus'))).toBe(true)
      for(const size of [230,286,312,354,390,411,415,491,512,561,620,748,940]){
        await page.setViewportSize({width:size,height:568})
        await page.waitForFunction(w=>innerWidth===w,size)
        const layout=await host.evaluate(el=>{
          const root=el.shadowRoot
          const r=k=>root.querySelector('[data-key="'+k+'"]').getBoundingClientRect()
          const containers=[...root.querySelectorAll('.trend-rows,.trend-facts,.trend-facts>*')]
          const endpoints=root.querySelectorAll('.trend-rows .labels .spark span')
          const visible=[...endpoints].every(n=>n.offsetWidth>0&&n.offsetHeight>0)
          return {equal:Math.abs(r('min').top-r('max').top)<1,inline:r('min').right<=r('max').left+1,
            fits:visible&&containers.every(c=>c.scrollWidth<=c.clientWidth+1)&&document.body.scrollWidth<=innerWidth+1}
        })
        expect(layout,String(size)).toEqual({equal:true,inline:true,fits:true})
      }
    })
  },35000)

  it.runIf(process.env.EWORK_VERIFY_PAIRED_STATEMENT)('keeps exact filing values beside both companies and scales only the current measure',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PAIRED_STATEMENT,'utf8'))
    expect(saved.plan.dataMode).not.toBe('simulated')
    const artifact=saved.cards.filter(c=>c.status==='completed').map(c=>typeof c.output==='string'?JSON.parse(c.output):c.output)
      .find(o=>readTemplateModel(o)?.data.columns?.includes('营业总收入（元）'))
    const {rows,columns}=readTemplateModel(artifact).data
    const periods=[...new Set(rows.map(r=>String(r[0])))].sort()
    const companies=[...new Set(rows.map(r=>r[1]))]
    const amounts=columns.flatMap((label,i)=>i>1&&rows.every(r=>Number.isFinite(r[i]))?[i]:[])
    expect(companies.length).toBe(2)
    expect(amounts.length).toBeGreaterThan(3)
    await verify({data:artifact,output:JSON.stringify(artifact)},async(f,_data,width,page)=>{
      const host=f.locator('[data-period-reader]')
      const picker=host.locator('select')
      const lines=host.locator('.comparison .line.amount')
      await lines.first().waitFor()
      const check=async stamp=>{
        const entries=companies.map(name=>rows.find(r=>r[1]===name&&String(r[0])===stamp))
        expect(await picker.inputValue()).toBe(stamp)
        expect(await lines.count()).toBe(amounts.length)
        for(const [j,col] of amounts.entries()){
          const figures=entries.map(r=>r[col])
          const extent=Math.max(0,...figures)-Math.min(0,...figures)
          const selected=lines.nth(j)
          expect((await selected.locator('b').allTextContents()).map(t=>t.replaceAll(',',''))).toEqual(figures.map(String))
          const fractions=await selected.locator('.range i').evaluateAll(items=>items.map(i=>parseFloat(i.style.width)))
          for(const [i,v] of figures.entries())expect(fractions[i]).toBeCloseTo(extent?Math.abs(v)/extent*100:0,2)
        }
        expect(await host.locator('.meta .range').count()).toBe(0)
      }
      await check(periods.at(-1))
      await picker.selectOption(periods[0])
      await check(periods[0])
      for(const w of [225,250,266,278,298,312,345,432,475,525,710,735,760,955]){
        await page.setViewportSize({width:w,height:580})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        const height=await page.evaluate(()=>window.latestReadingSize.height)
        await page.setViewportSize({width:w,height})
        const problems=await host.locator('.comparison').evaluate(root=>{
          const errors=[]
          const box=e=>e.getBoundingClientRect()
          const mid=e=>box(e).y+box(e).height/2
          if(document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+2)errors.push('outside')
          const heads=root.querySelectorAll('.heading strong')
          const right=[]
          for(const row of root.querySelectorAll('.line:not(.heading)')){
            const ids=row.querySelectorAll('.identity'),cells=row.querySelectorAll('.figure')
            cells.forEach((cell,i)=>{
              if(cell.scrollWidth>cell.clientWidth+1)errors.push('clipped')
              if(heads[i].offsetWidth){
                if(Math.abs(box(cell).right-box(heads[i]).right)>1)errors.push('heading')
              }else if(row.classList.contains('amount')){
                if(Math.abs(mid(ids[i])-mid(cell))>1||box(ids[i]).right>=box(cell).left)errors.push('pair')
                right.push(box(cell).right)
              }
            })
          }
          if(right.length&&Math.max(...right)-Math.min(...right)>1)errors.push('alignment')
          return errors
        })
        expect(problems,String(w)).toEqual([])
      }
      await host.getByRole('tab',{name:'原表'}).click()
      await f.locator('.market-table-wrap').waitFor()
      await host.getByRole('tab',{name:'对比'}).click()
      await check(periods[0])
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_DAILY_QUOTES)('keeps same-day measures paired with the exact security through paging and source sort',async()=>{
    for(const file of JSON.parse(process.env.EWORK_VERIFY_DAILY_QUOTES)){
      const saved=JSON.parse(readFileSync(file,'utf8'))
      expect(saved.plan.dataMode).not.toBe('simulated')
      const artifact=saved.cards.map(c=>typeof c.output==='string'?JSON.parse(c.output):c.output)
        .find(o=>readTemplateModel(o)?.data.rows?.length>20&&readTemplateModel(o)?.data.columns?.includes('收盘价(元)'))
      const {data}=readTemplateModel(artifact)
      expect(data.sources.some(s=>/tushare.*fund_daily/i.test(s.label))).toBe(true)
      const {rows,columns}=data
      const days=[...new Set(rows.map(r=>r[0]))].sort()
      const amount=columns.indexOf('成交额(亿元)')>=0?columns.indexOf('成交额(亿元)'):columns.indexOf('成交额(千元)')
      await verify({data,output:JSON.stringify(artifact)},async(f,model,width,page)=>{
        const host=f.locator('[data-dated-reader="daily-quotes"]')
        const tabs=host.locator('[role=tab]'),sel=host.locator('.time select')
        await page.setViewportSize({width:312,height:467})
        await sel.waitFor({state:'visible'})
        expect(await tabs.first().getAttribute('aria-selected')).toBe('true')
        await page.setViewportSize({width:1140,height:568})
        await f.locator('.market-table-wrap').waitFor({state:'visible'})
        const pane=f.locator('.market-table-wrap')
        const size=f.locator('.terminal-table-pagination select').first()
        const pages=f.locator('.terminal-table-pagination select').last()
        const perDay=rows.filter(row=>row[0]===days[0]).length
        expect(Number(await size.inputValue())%perDay).toBe(0)
        // Return across the compact threshold without changing the user's view.
        for(const x of [931,1180,948,935,931,1140]){
          await page.setViewportSize({width:x,height:x===1140?568:790})
          const result=await pane.evaluate(async p=>{
            const frames=[]
            for(let step=0;step<9;step++){
              await new Promise(requestAnimationFrame)
              const rows=p.querySelectorAll('tbody tr:not([hidden])')
              const last=rows[rows.length-1]
              frames.push([p.clientWidth,p.offsetHeight,last?.offsetHeight,
                last?.getBoundingClientRect().bottom,document.body.scrollHeight])
            }
            const row=p.querySelector('tbody tr:not([hidden])')
            return [new Set(frames.slice(-4).map(String)).size,p.clientWidth>0,
              p.scrollWidth<=p.clientWidth+1,document.body.scrollHeight<=innerHeight+1,
              row.offsetHeight-(Number(p.dataset.readerNatural)||row.offsetHeight)]
          })
          expect(result.slice(0,4),'at '+x).toEqual([1,true,true,true])
          if(x===931&&Number(await size.inputValue())===18){
            expect(result[4]).toBeGreaterThan(0)
            expect(result[4]).toBeLessThanOrEqual(6)
          }
        }
        const price=columns.findIndex(h=>/^(?:开盘|收盘)价/u.test(h))
        const activity=columns.findIndex(h=>/^成交[量额]/u.test(h))
        const visible=pane.locator('tbody tr:not([hidden])')
        const seen=[]
        for(const option of await pages.locator('option').evaluateAll(entries=>entries.map(o=>o.value))){
          await pages.selectOption(option)
          const batch=await visible.evaluateAll(rs=>rs.map(r=>[...r.cells].map(c=>c.textContent)))
          const sections=new Set(batch.map(row=>row[0]))
          for(const day of sections)expect(batch.filter(r=>r[0]===day)).toHaveLength(perDay)
          expect(await pane.locator('tbody tr[data-reading-repeat]:not([hidden])').count()).toBe(batch.length-sections.size)
          expect(await pane.locator('tbody tr[data-reading-break]:not([hidden])').count()).toBe(sections.size-1)
          seen.push(...batch)
        }
        expect(seen).toEqual(rows.map(r=>r.map(String)))
        const groups=await pane.locator('tbody tr:not([hidden])').first().evaluate(r=>[...r.cells].flatMap((cell,i)=>
          getComputedStyle(cell).boxShadow.includes('inset')?[i]:[]))
        expect(groups).toEqual([price,activity])
        expect(await pane.locator('thead [data-reading-group]').evaluateAll(head=>head.map(c=>
          [c.dataset.readingGroup,c.cellIndex]))).toEqual([['key',1],['caption',2]])
        const offsets=await pane.locator('thead th').evaluateAll(head=>head.flatMap(h=>{
          if(h.dataset.columnAlign!=='right')return []
          const b=h.querySelector('button')
          const text=document.createRange()
          text.selectNodeContents(b)
          const tr=h.closest('table').querySelector('tbody tr:not([hidden])')
          const td=tr.cells[h.cellIndex]
          return [Math.abs(td.getBoundingClientRect().right-parseFloat(getComputedStyle(td).paddingRight)-text.getBoundingClientRect().right)]
        }))
        expect(offsets.length).toBeGreaterThan(2)
        expect(Math.max(...offsets)).toBeLessThanOrEqual(1)
        await size.selectOption('20')
        expect(await visible.count()).toBe(20)
        await pane.locator('thead button[data-column]').nth(1).click()
        expect(await pane.locator('tbody tr[data-reading-repeat]:not([hidden])').count()).toBe(0)
        await pane.locator('thead button[data-column]').first().click()
        await pane.locator('thead button[data-column]').first().click()
        expect(await size.inputValue()).toBe('20')
        await page.setViewportSize({width,height:416})
        await tabs.first().click()
        expect(await sel.locator('option').allTextContents()).toEqual(days)
        const check=async(day)=>{
          expect(await sel.inputValue()).toBe(day)
          const a=rows.filter(r=>r[0]===day)
          const b=await host.locator('.quote').evaluateAll(items=>items.map(r=>
            ['code','name','close','change','amount'].map(k=>r.querySelector('.'+k).textContent)))
          expect(b).toEqual(a.map(r=>[r[1],r[2],r[columns.indexOf('收盘价(元)')],r[columns.indexOf('涨跌幅(%)')],r[amount]].map(String)))
        }
        await check(days.at(-1))
        const plot=host.locator('.plot button')
        expect(await plot.count()).toBe(days.length)
        await plot.last().press('Home')
        await check(days[0])
        await tabs.last().click()
        const table=f.locator('.market-table-wrap')
        const chosen=table.locator('tbody tr[aria-selected=true]')
        expect((await chosen.locator('td').allTextContents())[0]).toBe(days[0])
        await tabs.first().click()
        await plot.first().press('End')
        await check(days.at(-1))
        await host.locator('.time button').first().click()
        await check(days.at(-2))
        await sel.selectOption(days[0])
        await check(days[0])
        expect(await host.locator('.time button').first().isDisabled()).toBe(true)
        for(const x of [216,274,312,344,401,455,493,532,699,957,width]){
          await page.setViewportSize({width:x,height:481})
          const dims=await host.evaluate(el=>{
            const root=el.shadowRoot
            const rect=k=>root.querySelector(k).getBoundingClientRect()
            const box=rect('.bar')
            return [rect('.views').left-box.left,box.right-rect('.time').right,
              ...[...root.querySelectorAll('.quote,.name,.code,.amount,.change,.close,.bar,.fields')].map(n=>n.scrollWidth-n.clientWidth)]
          })
          expect(Math.max(...dims.map(Math.abs)),'width '+x).toBeLessThanOrEqual(1)
        }
        await sel.selectOption(days.at(-1))
        await host.locator('.quote').last().click()
        const entry=rows.filter(r=>r[0]===days.at(-1)).at(-1)
        await tabs.first().press('ArrowRight')
        const list=f.locator('.market-table-wrap')
        const selected=list.locator('tbody tr[aria-selected=true]')
        expect(await selected.locator('td').allTextContents()).toEqual(entry.map(String))
        await list.locator('thead button[data-column]').nth(amount).click()
        const target=list.locator('tbody tr:visible').nth(1)
        const original=await target.locator('td').allTextContents()
        await target.locator('td').first().click()
        await tabs.last().press('ArrowLeft')
        await check(original[0])
        expect(await host.locator('.quote[aria-pressed=true] .code').textContent()).toBe(original[1])
        await tabs.last().click()
        for(const x of [216,222,312]){
          await page.setViewportSize({width:x,height:534})
          await expect.poll(()=>pane.evaluate(p=>p.hasAttribute('data-reader-sets'))).toBe(true)
          const names=pane.locator('tbody tr:not([hidden]) td[data-reading-group=caption]')
          expect(await names.count()).toEqual(await visible.count())
          await expect.poll(()=>names.evaluateAll(nodes=>Math.max(...nodes.map(n=>n.scrollWidth-n.clientWidth)))).toBeLessThanOrEqual(1)
        }
      })
    }
  },60000)

  it.runIf(process.env.EWORK_VERIFY_EXCHANGE_CALENDARS)('uses only the reported session days and previous sessions in calendar and table views',async()=>{
    for(const file of JSON.parse(process.env.EWORK_VERIFY_EXCHANGE_CALENDARS)){
      const saved=JSON.parse(readFileSync(file,'utf8'))
      expect(saved.plan.dataMode).not.toBe('simulated')
      const artifact=saved.cards.map(c=>typeof c.output==='string'?JSON.parse(c.output):c.output)
        .find(o=>readTemplateModel(o)?.data.columns?.some(k=>['is_open','是否开市'].includes(k)))
      const {data}=readTemplateModel(artifact)
      expect(data.sources.some(s=>/tushare.*trade_cal/i.test(s.label))).toBe(true)
      const idx=(a,b)=>data.columns.findIndex(c=>c===a||c===b)
      const d=idx('日期','cal_date'),s=idx('是否开市','is_open'),p=idx('上一交易日','pretrade_date')
      const day=value=>String(value).replace(/^(\d{4})(\d\d)(\d\d)$/u,'$1-$2-$3')
      const records=data.rows.map(r=>[day(r[d]),[1,'1','开市'].includes(r[s]),day(r[p])]).sort()
      await verify({data,output:JSON.stringify(artifact)},async(f,model,width,page)=>{
        const host=f.locator('[data-dated-reader="trading-calendar"]'),tabs=host.locator('[role=tab]')
        const days=host.locator('.days button'),selected=days.and(host.locator('[aria-pressed=true]'))
        const last=records.at(-1)
        expect(await days.count()).toBe(records.length)
        const labels=await days.evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')))
        expect(labels).toEqual(records.map(([date,open])=>date+' · '+(open?'开市':'休市')))
        expect(await host.locator('.prior button').innerText()).toBe(last[2])
        const following=host.locator('.following button')
        expect(await following.innerText()).toBe('样本未覆盖')
        expect(await following.isDisabled()).toBe(true)
        // A closure is a real observation, not a missing row. Only
        // navigate forwards to a session proven by this same calendar.
        const pause=records.findIndex(([,open],i)=>!open&&records.slice(i+1).some(row=>row[1]))
        const reopen=records.slice(pause+1).find(row=>row[1])
        expect(pause).toBeGreaterThan(0)
        expect(reopen[2]).toBe(records[pause][2])
        await days.nth(pause).click()
        expect(await host.locator('.prior button').innerText()).toBe(records[pause][2])
        expect(await following.innerText()).toBe(reopen[0])
        await following.click()
        expect(await selected.getAttribute('aria-label')).toContain(reopen[0])
        expect(await selected.evaluate(b=>b.matches(':focus'))).toBe(true)
        await selected.press('End')
        await host.locator('.prior button').click()
        expect(await selected.getAttribute('aria-label')).toContain(last[2])
        await selected.press('Home')
        expect(await host.locator('.prior button').isDisabled()).toBe(true)
        expect(await selected.getAttribute('aria-label')).toContain(records[0][0])
        await selected.press('ArrowRight')
        expect(await selected.getAttribute('aria-label')).toContain(records[1][0])
        for(const w of [width,312,230,463]){
          await page.setViewportSize({width:w,height:550})
          const layout=await host.evaluate(el=>{
            const box=sel=>el.shadowRoot.querySelector(sel).getBoundingClientRect()
            return {edge:Math.abs(box('.bar').right-box('.time').right),gap:box('.totals').top-box('.bar').bottom,
             over:document.documentElement.scrollWidth-innerWidth}
          })
          expect(layout.edge).toBeLessThanOrEqual(1)
          expect(layout.gap).toBeGreaterThanOrEqual(0)
          expect(layout.over).toBeLessThanOrEqual(1)
        }
        // Fill a shared row without turning its height into a larger
        // minimum on the next pass through automatic grid arrangement.
        const cell=()=>days.first().evaluate(b=>b.getBoundingClientRect().height)
        const at=async(w,h)=>{
          await page.setViewportSize({width:w,height:h})
          await page.waitForFunction(width=>window.latestReadingSize?.width===width,w)
          return page.evaluate(()=>window.latestReadingSize.height)
        }
        for(const w of width>600?[934,680,580]:[680,308,227]){
          const natural=await at(w,280)
          await at(w+1,650)
          const tall=await at(w,650)
          expect(Math.abs(tall-natural),String(w)).toBeLessThanOrEqual(1)
          await at(w+1,300)
          await at(w,tall)
          const layout=await host.evaluate(el=>{
            const rect=s=>el.shadowRoot.querySelector(s).getBoundingClientRect()
            const dates=rect('.days'),labels=rect('.week'),detail=rect('.detail')
            return {wide:detail.left>=dates.right+10,under:detail.top>=dates.bottom+6,
              gap:Math.abs(labels.left-dates.left)+Math.abs(labels.right-dates.right),
              over:document.documentElement.scrollWidth-innerWidth,clip:document.documentElement.scrollHeight-innerHeight}
          })
          expect(layout.gap).toBeLessThanOrEqual(1)
          expect(layout.wide,String(w)).toBe(w>=680)
          expect(layout.under).toBe(w<680)
          expect(layout.over).toBeLessThanOrEqual(1)
          expect(layout.clip,String(w)).toBeLessThanOrEqual(2)
        }
        const short=await at(316,268),initial=await cell()
        await at(438,540)
        const tall=await at(316,546)
        expect(await cell()).toBeGreaterThan(initial+7)
        expect(Math.abs(tall-short)).toBeLessThanOrEqual(1)
        await at(431,468)
        const back=await at(316,short)
        expect(Math.abs(back-short)).toBeLessThanOrEqual(1)
        expect(Math.abs(await cell()-initial)).toBeLessThanOrEqual(1)
        await tabs.first().press('ArrowRight')
        const rows=f.locator('.market-table-wrap tbody tr')
        await rows.first().waitFor({state:'visible'})
        const selectedRow=f.locator('.market-table-wrap tbody tr[aria-selected=true]')
        expect(day(await selectedRow.locator('td').nth(d).textContent())).toBe(records[1][0])
        const index=3
        await rows.nth(index).locator('td').nth(d).click()
        await tabs.first().click()
        expect(await selected.getAttribute('aria-label')).toContain(day(model.rows[index][d]))
        const source=await f.locator('#sherlock-template-data').evaluate(s=>JSON.parse(s.textContent).data)
        expect(source).toEqual(data)
      })
    }
  },60000)

  it.runIf(process.env.EWORK_VERIFY_EXCHANGE_CALENDARS)('leads with the measured ranking in ordered exports and links the retained source by name',async()=>{
    for(const file of JSON.parse(process.env.EWORK_VERIFY_EXCHANGE_CALENDARS)){
      const board=JSON.parse(readFileSync(file,'utf8'))
      expect(board.plan.dataMode).not.toBe('simulated')
      const card=board.cards[0]
      const artifact=typeof card.output==='string'?JSON.parse(card.output):card.output
      const {data}=readTemplateModel(artifact)
      const primary=data.columns.indexOf('成交额(亿元)'),key=data.columns.indexOf('证券简称')
      const measures=compositionData(data)
      expect(measures[0].column).toBe(primary)
      expect(measures[0].ranking.subject).toBe(key)
      expect(measures[0].series.map(s=>s.name)).toEqual(data.rows.map(row=>row[key]))
      // Real rows reordered or stripped of their authoritative caption
      // cannot establish which (if any) metric supports the ordinal.
      expect(compositionData({...data,rows:data.rows.slice().reverse()})).toEqual([])
      expect(compositionData({...data,title:''})).toEqual([])
      await verify({data,output:JSON.stringify(artifact)},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const byKey=key=>host.locator('[data-key="'+key+'"]')
        const rows=host.locator('.quote-columns .field-row')
        expect(await rows.count()).toBe(data.rows.length)
        expect(await host.locator('.mode').count()).toBe(3)
        expect(await rows.locator('.field-value.bar b').allTextContents()).toEqual(data.rows.map(r=>r[primary].toFixed(2)))
        const summary=f.locator('[data-component-body] [data-component-narrative] summary')
        const method=f.locator('[data-component-body] [data-reading-method]')
        expect(await method.isVisible()).toBe(false)
        expect(await summary.textContent()).toBe('分析与口径')
        const chrome=await summary.evaluate(n=>{
          const body=n.closest('[data-component-body]'),box=n.closest('details')
          return [getComputedStyle(box).borderTopWidth,getComputedStyle(box).marginTop,
            getComputedStyle(body).marginBottom,n.getBoundingClientRect().height]
        })
        expect(chrome.slice(0,3)).toEqual(['0px','0px','0px'])
        expect(chrome[3]).toBeGreaterThanOrEqual(26)
        expect(chrome[3]).toBeLessThanOrEqual(30)
        await summary.focus()
        await page.keyboard.press('Enter')
        expect(await method.isVisible()).toBe(true)
        expect(await method.textContent()).toBe(data.note)
        expect(await f.locator('[data-component-body]').textContent()).toContain(data.body)
        expect(await method.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
        await page.keyboard.press('Enter')
        expect(await method.isVisible()).toBe(false)
        const next=data.rows[1]
        await rows.nth(1).click()
        expect(await host.locator('.field-receipt dd').allTextContents()).toEqual(next.filter((_,i)=>i!==key).map(String))
        await byKey('original').click()
        const pane=f.locator('.market-table-wrap')
        await expect.poll(()=>pane.locator('tr[aria-selected=true]').textContent()).toContain(next[key])
        await pane.locator('th button[data-column]').first().click()
        await pane.locator('tbody tr').filter({hasText:data.rows[0][key]}).locator('td').first().click()
        await byKey('analysis').click()
        expect(await host.locator('.field-row[aria-pressed=true]').textContent()).toContain(data.rows[0][key])
        for(const w of [width,276,224,460]){
          await page.setViewportSize({width:w,height:654})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
          expect(await host.locator('.column-scroll').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
        }
      })
    }
  },30000)

  it.runIf(process.env.EWORK_VERIFY_FUND_TIMELINE)('keeps audit actions above short and long provider tables and identifies the selected row',async()=>{
    const board=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FUND_TIMELINE,'utf8'))
    expect(board.plan.dataMode).not.toBe('simulated')
    const tables=board.cards.map(c=>typeof c.output==='string'?JSON.parse(c.output):c.output)
      .filter(o=>readTemplateModel(o)?.data.type==='table')
    expect(tables.length).toBeGreaterThan(1)
    for(const artifact of tables){
      const {data}=readTemplateModel(artifact)
      expect(data.sources.some(s=>new URL(s.url).hostname==='tushare.pro')).toBe(true)
      await verify({data,output:JSON.stringify(artifact)},async(f,model,width,page)=>{
        const reader=f.locator('[data-dated-reader="trading-calendar"],[data-dated-reader="daily-quotes"]')
        if(await reader.count())await reader.locator('[role=tab]').last().click()
        const raw=f.locator('[data-reading-composition] [data-key="original"]')
        if(await raw.count())await raw.click()
        const pane=f.locator('.market-table-wrap')
        const read=()=>pane.evaluate(el=>{
          const rect=sel=>document.querySelector(sel).getBoundingClientRect()
          const area=el.getBoundingClientRect(),tools=rect('.terminal-table-toolbar')
          return {space:area.top-tools.bottom,edge:tools.left-area.left,height:tools.height,
            over:document.documentElement.scrollWidth-innerWidth}
        })
        for(const w of [width,312,254,642]){
          await page.setViewportSize({width:w,height:510})
          await expect.poll(async()=>(await read()).space).toBeGreaterThanOrEqual(3)
          const d=await read()
          expect(d.space).toBeLessThanOrEqual(10)
          expect(Math.abs(d.edge)).toBeLessThanOrEqual(1)
          expect(d.height).toBeLessThanOrEqual(34)
          expect(d.over).toBeLessThanOrEqual(1)
        }
        const name=model.columns.indexOf('证券简称')
        if(name<0)return
        if(model.columns[0]==='交易日'){
          const rows=pane.locator('tbody tr:not([hidden])')
          const dates=()=>rows.evaluateAll(rs=>rs.map(r=>r.cells[0].textContent))
          const dividers=()=>pane.locator('tbody tr[data-reading-break]:not([hidden])').count()
          const count=new Set(await dates()).size
          expect(count).toBeGreaterThan(1)
          expect(await dividers()).toBe(count-1)
          const sort=pane.locator('th button[data-column]')
          await sort.nth(model.columns.indexOf('代码')).click()
          expect(await dividers()).toBe(0)
          await sort.first().click()
          expect(await dividers()).toBe(new Set(await dates()).size-1)
          await sort.first().click()
          // Sorting is stable within the day. Select by identity, not row index.
        }
        const row=pane.locator('tbody tr:not([hidden])').filter({hasText:model.rows[1][name]}).first()
        await row.locator('td').first().click()
        const key=f.locator('.table-reading-key')
        const label=await key.textContent()
        expect(label).toContain(model.rows[1][name])
        await page.setViewportSize({width:312,height:618})
        await expect.poll(()=>key.evaluate(e=>Math.max(e.scrollHeight-e.clientHeight,e.scrollWidth-e.clientWidth))).toBeLessThanOrEqual(1)
        const byDate=model.columns[0]==='交易日'
        const columns=()=>pane.evaluate(el=>{
          const first=el.querySelector('tbody tr:not([hidden])')
          const [day,...cells]=first.cells
          const a=day.getBoundingClientRect().right,b=el.getBoundingClientRect().left+el.clientWidth
          return cells.filter(cell=>{
            const rect=cell.getBoundingClientRect()
            return rect.left>=a-1&&rect.right<=b+1&&cell.scrollWidth<=cell.clientWidth+1
          }).map(cell=>cell.cellIndex)
        })
        if(byDate){
          await pane.evaluate(el=>el.scrollLeft=0)
          await expect.poll(columns).toEqual(expect.arrayContaining([model.columns.indexOf('代码'),name]))
        }
        const shift=f.locator('button[aria-label="查看右侧列"]')
        if(await shift.isVisible()){
          await shift.click()
          expect(await pane.evaluate(el=>el.scrollLeft)).toBeGreaterThan(1)
          expect(await key.textContent()).toBe(label)
          if(byDate){
            const index=model.columns.indexOf('代码')
            const identity=()=>pane.locator('tbody tr:not([hidden])').evaluateAll((rows,i)=>rows.every(row=>{
              const cell=row.cells[0]
              return cell.dataset.readingCode===row.cells[i].textContent&&
                getComputedStyle(cell,'::after').content!=='none'&&cell.scrollWidth<=cell.clientWidth+1
            }),index)
            await expect.poll(identity).toBe(true)
            await page.setViewportSize({width:862,height:618})
            await expect.poll(()=>pane.getAttribute('data-reader-sets')).toBe('')
            await pane.evaluate(el=>el.scrollLeft=el.scrollWidth)
            await expect.poll(async()=>(await columns()).length).toBeGreaterThanOrEqual(3)
            await page.setViewportSize({width:965,height:618})
            await expect.poll(()=>pane.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(2)
            expect(await shift.isVisible()).toBe(false)
            await page.setViewportSize({width:312,height:618})
            await expect.poll(()=>pane.getAttribute('data-reader-sets')).toBe('')
            expect(await key.textContent()).toBe(label)
          }
        }
        const detail=f.locator('details[data-row-reader]')
        if(!await detail.evaluate(el=>el.open))await detail.locator('summary').click()
        const cells=await detail.locator('dd').allTextContents()
        expect(cells).toEqual(model.rows[1].slice(1).map(String))
        const filter=f.locator('input[data-market-search]')
        await filter.fill(model.rows[1][name])
        expect(await pane.locator('tbody tr:visible').count()).toBe(model.rows.filter(r=>r[name]===model.rows[1][name]).length)
      })
    }
  },40000)

  it.runIf(process.env.EWORK_VERIFY_FORECAST_FIELDS)('aligns forecast headings, units and place values for real time series in different orders',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const file of JSON.parse(process.env.EWORK_VERIFY_FORECAST_FIELDS)){
      const {cards}=JSON.parse(readFileSync(file,'utf8'))
      const {data}=readTemplateModel(cards[0].output)
      expect(data.sources.some(s=>new URL(s.url).hostname==='api.met.no')).toBe(true)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),{rows:['trace'],first:'composed'})
      await verify({data,output},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const head=host.locator('.trace-grid div.reading-label')
        const measure=host.locator('[data-key="measure"]')
        const count=(data.columns.length-1)/2
        expect([2,3]).toContain(count)
        for(const w of [...new Set([width,222,287,331,356,451,476])]){
          await page.setViewportSize({width:w,height:572})
          const timeBar=host.locator('.time-tools')
          await head.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
          const before=await timeBar.boundingBox()
          await measure.selectOption(String(w%count))
          await head.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
          const after=await timeBar.boundingBox()
          expect(Math.abs(after.y-before.y)).toBeLessThan(2)
          expect(Math.abs(after.x-before.x)).toBeLessThan(2)
          expect(Math.abs((await measure.boundingBox()).y-after.y),String(w)).toBeLessThan(3)
          const layout=await head.evaluate(node=>{
            const cells=[...node.children],values=[...node.nextElementSibling.children]
            const rect=n=>n.getBoundingClientRect()
            return {height:rect(node).height,aligned:cells.every((e,i)=>!i||Math.abs(rect(e).right-rect(values[i]).right)<=1),
              wide:cells.concat(values).some(e=>e.scrollWidth-e.clientWidth>1),
              strong:values.findIndex(e=>e.tagName==='B')-1,
              lines:cells.map(e=>e.innerText.split('\n'))}
          })
          expect(layout.height,String(w)).toBeLessThan(44)
          expect(layout.wide,String(w)).toBe(false)
          expect(layout.aligned,String(w)).toBe(true)
          expect(layout.strong).toBe(w%count)
          if(w<300){
            expect(layout.lines.every(h=>h.length===2)).toBe(true)
            expect(layout.lines[0][1]).toMatch(/^(?:北京时间|UTC)$/u)
            expect(layout.lines.slice(1).map(h=>h[1])).toEqual(data.columns.slice(1,1+count).map(k=>k.match(/（(.+)）$/u)[1]))
          }
        }
      })
    }
  },60000)

  it.runIf(process.env.EWORK_VERIFY_HOURLY_CITIES)('groups a shared forecast issue date and keeps a single metric out of time controls',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_HOURLY_CITIES,'utf8'))
    const {data}=readTemplateModel(cards[0].output)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    expect(data.sources.some(s=>new URL(s.url).hostname==='api.met.no')).toBe(true)
    expect(data.exploration.published).toHaveLength(2)
    const hours=data.rows.map(r=>r[0])
    expect(data.rows[0]).toHaveLength(3)
    const issue=data.asOf.match(/\d{4}-\d{2}-\d{2} \d\d:\d\d/gu)
    expect(issue).toHaveLength(2)
    expect(issue[0].slice(0,10)).toBe(issue[1].slice(0,10))
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),{rows:['trace'],first:'composed'})
    await verify({data,output},async(f,model,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=k=>host.locator('[data-key="'+k+'"]')
      for(const w of [width,222,290,412]){
        await page.setViewportSize({width:w,height:600})
        await host.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
        const stamp=host.locator('.instrument-time')
        expect(await stamp.textContent()).toBe(data.asOf)
        expect(await stamp.locator('.published-at').allTextContents()).toEqual(issue)
        expect(await stamp.locator('.publication').getAttribute('data-shared-day')).toBe(issue[0].slice(0,10))
        expect(await host.locator('header .metric:visible,header [data-key="measure"]').count()).toBe(0)
        const layout=await host.evaluate(el=>{
          const box=sel=>el.shadowRoot.querySelector(sel).getBoundingClientRect()
          const h=box('header'),tabs=box('.switches'),timer=box('.time-tools'),info=box('.instrument-time')
          return {tabs:tabs.left-h.left,time:h.right-timer.right,gap:info.top-h.bottom,
            over:el.scrollWidth-el.clientWidth,lines:h.height,info:info.height}
        })
        expect(Math.abs(layout.tabs)).toBeLessThan(2)
        expect(Math.abs(layout.time)).toBeLessThan(2)
        expect(layout.over).toBeLessThanOrEqual(1)
        expect(layout.gap).toBeGreaterThanOrEqual(4)
        expect(layout.lines).toBeLessThan(79)
        expect(layout.info).toBeLessThan(42)
        await key('date').selectOption(String(hours.length-1))
        expect(await key('date').inputValue()).toBe(String(hours.length-1))
        await key('prev').click()
        expect(await key('date').inputValue()).toBe(String(hours.length-2))
      }
    })
  },30000)

  it.runIf(process.env.EWORK_VERIFY_DATE_BREAKS)('marks visible changes of forecast day and city without changing original timestamps',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    for(const file of JSON.parse(process.env.EWORK_VERIFY_DATE_BREAKS)){
      const {plan,cards,prompt}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      const {data}=readTemplateModel(cards[0].output)
      expect(data.sources.some(s=>new URL(s.url).hostname==='api.met.no')).toBe(true)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(plan.panels[0],prompt,plan.panels))
      await verify({data,output},async(f,model,width,page)=>{
        const pane=f.locator('.market-table-wrap')
        if(!await pane.isVisible())await f.locator('[data-reading-composition] [data-key="original"]').click()
        await pane.waitFor()
        const rows=()=>pane.evaluate(pane=>{
          const ordered=[...pane.querySelectorAll('tbody tr:not([hidden])')]
          return ordered.map(row=>({
            date:row.cells[0].textContent,
            line:row.hasAttribute('data-reading-break'),
            visible:getComputedStyle(row.cells[0]).backgroundImage.includes('linear-gradient'),
            local:row.cells[1].hasAttribute('data-local-break'),
            localVisible:getComputedStyle(row.cells[1]).backgroundImage.includes('linear-gradient'),
            second:row.cells[1].textContent,
            muted:row.cells[0].hasAttribute('data-hour-repeat')
          }))
        })
        const check=async(chronological=true)=>{
          const list=await rows()
          expect(list.length).toBeGreaterThan(0)
          for(const [i,cell] of list.entries()){
            const ref=model.rows.find(row=>row[0]===cell.date)
            expect(ref).toBeDefined()
            expect(cell.second).toBe(String(ref[1]))
            const previous=list[i-1]
            const different=chronological&&i>0&&cell.date.slice(0,10)!==previous.date.slice(0,10)
            expect(cell.line).toBe(different)
            if(different)expect(cell.visible).toBe(true)
            expect(cell.muted).toBe(chronological&&i>0&&!different)
            const local=chronological&&i>0&&!!model.exploration.locationClock&&cell.second.slice(0,10)!==previous.second.slice(0,10)
            expect(cell.local).toBe(local)
            if(local)expect(cell.localVisible).toBe(true)
          }
          return list
        }
        if(model.rows.length>30){
          await check()
          await f.locator('select[aria-label="每页显示数量"]').selectOption('50')
        }
        const list=await check()
        expect(list.some(row=>row.line)).toBe(true)
        if(model.exploration.locationClock)expect(list.some(row=>row.local&&!row.line)).toBe(true)
        if(model.exploration.labels.length>1&&model.exploration.fields.length>1){
          const column=model.exploration.fields[0].fields[1]
          expect(await pane.locator('th').nth(column).getAttribute('data-reading-group')).toBe('measure')
          // A two-city, four-measurement forecast should not make a
          // reader page sideways between cities on a small card.
          if(model.columns.length===5){
            for(const w of [416,354,363,width]){
              await page.setViewportSize({width:w,height:600})
              await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
              await expect.poll(()=>pane.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
              const buttons=pane.locator('th button')
              expect(await buttons.evaluateAll(nodes=>nodes.every(b=>
                b.scrollWidth<=b.clientWidth+1&&b.scrollHeight<=b.clientHeight+1))).toBe(true)
            }
          }
        }
        const search=f.locator('input[data-market-search]')
        const day=list[0].date.slice(0,10)
        await search.fill(day)
        // Search covers both clocks. A Paris date may also match the
        // following day in Beijing, and both dates must stay visible.
        const filtered=await check()
        expect(filtered.map(cell=>cell.date)).toEqual(list.filter(cell=>
          cell.date.startsWith(day)||cell.second.startsWith(day)).map(cell=>cell.date))
        await search.fill('')
        if(width<600)await page.setViewportSize({width:930,height:650})
        const last=pane.locator('th button').last()
        await last.click()
        await check(false)
        const first=pane.locator('th button').first()
        await first.click()
        await check()
        await first.click()
        const descending=await check()
        // The reader can follow the selected hour onto another page.
        // Compare all visible keys to that slice of the actual source.
        const reverse=model.rows.map(row=>String(row[0])).reverse()
        const start=reverse.indexOf(descending[0].date)
        expect(start).toBeGreaterThanOrEqual(0)
        expect(descending.map(row=>row.date)).toEqual(reverse.slice(start,start+descending.length))
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_HOURLY_TABLE)('fits complete two-line forecast records before the pagination divider',async()=>{
    const board=JSON.parse(readFileSync(process.env.EWORK_VERIFY_HOURLY_TABLE,'utf8'))
    expect(board.plan.dataMode).not.toBe('simulated')
    const card=board.cards[0]
    const {data}=readTemplateModel(typeof card.output==='string'?JSON.parse(card.output):card.output)
    expect(data.sources.some(s=>new URL(s.url).hostname==='api.met.no')).toBe(true)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(board.plan.panels[0],board.prompt,board.plan.panels))
    await verify({data,output},async(f,model,width,page)=>{
      const pane=f.locator('.market-table-wrap')
      // A board may open on matching time slots instead of its raw rows.
      if(!await pane.isVisible())await f.locator('[data-reading-composition] [data-key="original"]').click()
      await pane.waitFor({state:'visible'})
      const inspect=()=>pane.evaluate(async el=>{
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
        const top=el.getBoundingClientRect().top+el.querySelector('thead').offsetHeight
        const bottom=el.getBoundingClientRect().top+el.clientHeight
        const rows=[...el.querySelectorAll('tbody tr:not([hidden])')].map(r=>r.getBoundingClientRect()).filter(r=>r.top<bottom-1&&r.bottom>top+1)
        return [top-rows[0].top,rows.at(-1).bottom-bottom,rows.length]
      })
      for(const [w,h] of [[312,767],[358,609],[291,642],[width,719]]){
        await page.setViewportSize({width:w,height:h})
        await expect.poll(async()=>Math.max(...(await inspect()).slice(0,2))).toBeLessThanOrEqual(1)
        expect((await inspect())[2]).toBeGreaterThan(4)
      }
      const next=f.locator('button[aria-label="下一页"]')
      const size=Number(await f.locator('select[aria-label="每页显示数量"]').inputValue())
      await next.click()
      expect((await pane.locator('tr:visible td').first().innerText()).trim()).toContain(String(model.rows[size][0]).slice(-5))
      expect(Math.max(...(await inspect()).slice(0,2))).toBeLessThanOrEqual(1)
    })
  },30000)

  it.runIf(process.env.EWORK_VERIFY_FUND_TIMELINE)('keeps dated lines, the comparison matrix and the untouched daily receipt in sync',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FUND_TIMELINE,'utf8'))
    expect(saved.plan.dataMode).not.toBe('simulated')
    const artifact=saved.cards.map(c=>typeof c.output==='string'?JSON.parse(c.output):c.output)
      .find(o=>readTemplateModel(o)?.data.variant==='line')
    const {data}=readTemplateModel(artifact)
    expect(data.sources.some(s=>new URL(s.url).hostname==='tushare.pro')).toBe(true)
    const days=[...data.labels].sort()
    expect(data.labels).toEqual(days.slice().reverse())
    await verify({data,output:JSON.stringify(artifact)},async(f,model,width,page)=>{
      const chooser=f.locator('.chart-dates select')
      const date=async day=>{
        expect(await chooser.inputValue()).toBe(day)
        const values=await f.locator('.chart-readout-series strong').allTextContents()
        expect(values.map(Number)).toEqual(model.series.map(s=>s.values[model.labels.indexOf(day)]))
      }
      await expect.poll(()=>chooser.count()).toBe(1)
      await date(days.at(-1))
      const original=await f.locator('#sherlock-template-data').evaluate(s=>JSON.parse(s.textContent).data)
      expect(original).toEqual(model)
      for(const w of [width,312,282,530,855]){
        await page.setViewportSize({width:w,height:317})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        const size=await page.evaluate(()=>window.latestReadingSize)
        expect(size.intrinsicMetrics).toBe(true)
        await page.setViewportSize({width:w,height:size.height})
        const dimensions=await chooser.evaluate(async el=>{
          await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
          const rect=selector=>document.querySelector(selector).getBoundingClientRect()
          const nav=rect('.chart-dates'),tabs=rect('.comparison-switch'),plot=rect('svg.template-chart')
          return [Math.ceil(document.documentElement.scrollHeight-innerHeight),innerWidth-plot.width,
            tabs.left,innerWidth-nav.right,document.documentElement.scrollWidth-innerWidth,
            rect('.component-reading-toggle').bottom<=innerHeight&&tabs.bottom<=plot.top&&nav.bottom<=plot.top]
        })
        const [gap,margin,left,right,over,aligned]=dimensions
        expect(gap).toBeLessThanOrEqual(2)
        expect(margin).toBeLessThanOrEqual(26)
        expect(Math.abs(left-right)).toBeLessThanOrEqual(2)
        expect(over).toBeLessThanOrEqual(1)
        expect(aligned).toBe(true)
      }
      const plot=f.locator('svg.template-chart')
      await plot.press('Home')
      await date(days[0])
      await f.locator('.chart-dates button').last().click()
      await date(days[1])
      await f.locator('.comparison-switch button').last().click()
      const cell=f.locator('.comparison-map td[aria-selected=true]')
      expect(await cell.getAttribute('title')).toContain(days[1])
      await chooser.selectOption(days.at(-1))
      expect(await cell.getAttribute('title')).toContain(days.at(-1))
      await f.locator('.comparison-map [role=grid]').press('ArrowUp')
      await date(days.at(-2))
      await f.locator('.comparison-switch button').first().click()
      await date(days.at(-2))
      const amountOn=(i,day)=>String(model.series[i].values[model.labels.indexOf(day)])
      const legend=f.locator('.legend button[data-chart-series]')
      const readings=f.locator('.chart-readout')
      for(const w of [222,260,282,298]){
        await page.setViewportSize({width:w,height:493})
        await expect.poll(()=>plot.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.viewBox.baseVal.width))).toBeLessThan(2)
        await expect.poll(()=>readings.evaluate(el=>el.offsetHeight)).toBe(1)
        const lines=await legend.evaluateAll(buttons=>buttons.map(b=>{
          const r=b.getBoundingClientRect()
          return [r.left,r.right,r.top,r.bottom,Math.max(b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight),getComputedStyle(b,'::after').content]
        }))
        expect(lines.length).toBe(3)
        expect(lines.every(([l,r,t,b,x,value],i)=>l===lines[0][0]&&r===lines[0][1]&&
          (!i||t>=lines[i-1][3]-1)&&b-t>=24&&x<=1&&value.includes(amountOn(i,days.at(-2))))).toBe(true)
      }
      await legend.nth(1).click()
      expect(await legend.nth(1).getAttribute('aria-pressed')).toBe('false')
      expect(await legend.nth(1).getAttribute('data-date-value')).toBeNull()
      expect(await legend.nth(1).getAttribute('title')).toBeNull()
      expect(await legend.nth(1).getAttribute('aria-describedby')).toBeNull()
      await chooser.selectOption(days[2])
      expect(await legend.first().getAttribute('data-date-value')).toContain(amountOn(0,days[2]))
      await legend.nth(1).click()
      await date(days[2])
      expect(await legend.nth(1).getAttribute('data-date-value')).toContain(amountOn(1,days[2]))
      expect(await legend.nth(1).getAttribute('title')).toContain(days[2])
      expect(await legend.nth(1).evaluate(b=>document.getElementById(b.getAttribute('aria-describedby')).textContent)).toContain(amountOn(1,days[2]))
      for(const w of [350,416,530,670,740,855]){
        await page.setViewportSize({width:w,height:430})
        await expect.poll(()=>plot.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.viewBox.baseVal.width))).toBeLessThan(2)
        const row=await legend.evaluateAll(buttons=>buttons.map(b=>{
          const r=b.getBoundingClientRect()
          return [r.top,r.bottom,r.left,r.right,Math.max(b.scrollWidth-b.clientWidth,b.scrollHeight-b.clientHeight),getComputedStyle(b,'::after').content]
        }))
        expect(row.every(([t,b,l,r,x,value],i)=>t===row[0][0]&&b===row[0][1]&&
          (!i||l>=row[i-1][3]-1)&&x<=1&&value.includes(amountOn(i,days[2])))).toBe(true)
        expect(await readings.evaluate(el=>el.offsetHeight)).toBe(1)
      }
      expect(await f.locator('#sherlock-template-data').evaluate(s=>JSON.parse(s.textContent).data)).toEqual(original)
      await f.locator('.component-reading-toggle').click()
      expect(await f.locator('body>details tbody tr').first().locator('td').first().textContent()).toBe(model.labels[0])
    })
  },30000)

  // A real close-of-day ranking with a companion price table. Keep the
  // private execution receipt outside the repository.
  it.runIf(process.env.EWORK_VERIFY_FUND_RANKING)('keeps the same rank scale, closing precision and selected record at narrow widths',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FUND_RANKING,'utf8'))
    expect(saved.plan.dataMode).not.toBe('simulated')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {panels}=saved.plan
    expect(saved.cards.length).toBe(2)
    for(const [i,card] of saved.cards.entries()){
      const {data}=readTemplateModel(typeof card.output==='string'?JSON.parse(card.output):card.output)
      expect(data.sources.some(source=>new URL(source.url).hostname==='tushare.pro')).toBe(true)
      const reading=panelComposition(panels[i],saved.prompt,panels)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
      await verify({data,output},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const list=host.locator('.rank-board button.row')
        await list.first().waitFor()
        const table=Array.isArray(model.rows)
        if(table){
          const idx=compositionData(model).findIndex(m=>/最新价|收盘价/u.test(m.name))
          expect(idx).toBeGreaterThanOrEqual(0)
          await host.locator('[data-key="measure"]').selectOption(String(idx))
        }
        const levels=table?model.rows.map(r=>r[model.columns.findIndex(s=>s.includes('最新价'))]):model.series[0].values
        const sorted=[...levels].sort((a,b)=>b-a)
        expect(sorted.length).toBeGreaterThan(1)
        for(const w of [width,258,434,817,1130]){
          await page.setViewportSize({width:w,height:535})
          await host.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))))
          const rows=await list.evaluateAll(nodes=>nodes.map(node=>{
            const track=node.querySelector('.track').getBoundingClientRect()
            const value=node.querySelector('.value b')
            return {start:track.left,end:track.right,right:value.getBoundingClientRect().right,
              fill:node.querySelector('.fill').getBoundingClientRect().width,
              value:Number(value.textContent.replaceAll(',',''))}
          }))
          expect(rows.map(r=>r.value)).toEqual(sorted)
          for(const row of rows){
            for(const k of ['start','end','right'])expect(Math.abs(row[k]-rows[0][k])).toBeLessThan(1)
            expect(Math.abs(row.fill-row.value*(row.end-row.start)/sorted[0])).toBeLessThan(.1)
          }
          await list.nth(1).click()
          expect(await host.locator('.details strong').textContent()).toBe(await list.nth(1).locator('.name span').textContent())
        }
      })
    }
  },45000)

  // Reopen the real comparison with and without a leading ordinal. Neither
  // the field order nor the number format is inferred from screen position.
  it.runIf(process.env.EWORK_VERIFY_QUOTE_RANKS)('keeps quote times out of the price comparison and follows every ranked issuer',async()=>{
    for(const [file,index] of JSON.parse(process.env.EWORK_VERIFY_QUOTE_RANKS)){
      const {plan,cards}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).not.toBe('simulated')
      const raw=cards[index].output
      const artifact=typeof raw==='string'?JSON.parse(raw):raw
      const {data}=readTemplateModel(artifact)
      expect(data.sources.some(s=>['gu.qq.com','qt.gtimg.cn'].includes(new URL(s.url).hostname))).toBe(true)
      const time=data.columns.findIndex(k=>/报价|行情时间/u.test(k))
      expect(time).toBeGreaterThan(1)
      // Render the original, verified table with the current comparison reader.
      const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),readTemplateModel(artifact).reading)
      expect(readTemplateModel(JSON.parse(output)).data).toEqual(data)
      await verify({data,output},async(f,_model,width)=>{
        const host=f.locator('[data-reading-composition]')
        const rows=host.locator('button.row')
        if(!await rows.count())await host.locator('button').filter({hasText:/^排名$/u}).click()
        await rows.first().waitFor()
        const details=host.locator('.details')
        for(let i=0;i<data.rows.length;i++){
          await rows.nth(i).click()
          const name=await rows.nth(i).locator('.name span').textContent()
          const selected=data.rows.find(r=>r[0]===name)
          expect(await details.locator('strong').textContent()).toBe(name)
          const fields=await details.locator('[data-field]').evaluateAll(nodes=>nodes.map(n=>
            [Number(n.dataset.field),n.querySelector('dt').textContent,n.querySelector('dd').textContent]
          ).sort(([a],[b])=>a-b))
          expect(fields).toEqual(selected.slice(1).map((v,k)=>[k+1,data.columns[k+1],String(v??'—')]))
          expect(await details.locator('.quote-meta [data-field="'+time+'"] dd').textContent()).toBe(selected[time])
          expect(await details.locator('.quote-facts .measured').count()).toBe(1)
        }
        const chooser=host.locator('[data-key="measure"]')
        const measures=compositionData(data)
        for(const [idx,m] of measures.entries()){
          await chooser.selectOption(String(idx))
          const selected=await rows.locator('.name span').allTextContents()
          expect(await details.locator('.quote-facts .measured dt').textContent()).toBe(data.columns[m.column])
          const read=v=>Number(String(v).replace(/[%％,]/gu,''))
          const levels=selected.map(name=>read(data.rows.find(r=>r[0]===name)[m.column]))
          expect(levels).toEqual([...levels].sort((a,b)=>b-a))
          expect(await details.locator('strong').textContent()).toBe(await host.locator('.row[aria-pressed=true] .name span').textContent())
        }
        const layout=await details.evaluate(el=>{
          const rank=el.parentElement.querySelector('.row-list-bars').getBoundingClientRect()
          const detail=el.getBoundingClientRect()
          const cells=[...el.querySelectorAll('dd,dt')]
          return {x:detail.left-rank.right,y:detail.top-rank.bottom,
            clipped:cells.some(c=>c.scrollWidth>c.clientWidth+1),
            unbalanced:[...el.querySelectorAll('.quote-facts')].some(g=>{
              const ys=[...g.querySelectorAll('dd')].map(dd=>dd.getBoundingClientRect().top)
              return ys.length>=3&&new Set(ys).size!==1
            }),
            rules:[...el.querySelectorAll('.quote-facts,.quote-meta')].map(c=>getComputedStyle(c).borderTopWidth)}
        })
        expect(layout.clipped).toBe(false)
        expect(layout.unbalanced).toBe(false)
        expect(layout.rules).toEqual(['1px','1px','1px'])
        if(width>=740)expect(layout.x).toBeGreaterThanOrEqual(12)
        else expect(layout.y).toBeGreaterThanOrEqual(8)
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_RANK_FIELDS)('groups identifiers apart from aligned original amounts in a saved ranking',async()=>{
    for(const file of JSON.parse(process.env.EWORK_VERIFY_RANK_FIELDS)){
      const board=JSON.parse(readFileSync(file,'utf8'))
      expect(board.plan.dataMode).not.toBe('simulated')
      const raw=board.cards[0].output
      const artifact=typeof raw==='string'?JSON.parse(raw):raw
      const {data}=readTemplateModel(artifact)
      expect(data.sources.some(s=>new URL(s.url).hostname==='tushare.pro')).toBe(true)
      const measures=compositionData(data)
      const subject=measures[0].ranking?.subject??0
      await verify({data,output:JSON.stringify(artifact)},async(f,model,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        await host.locator('[data-key="angle-rank"]').click()
        const row=host.locator('button.row').nth(1)
        await row.click()
        const who=await host.locator('.details strong').textContent()
        const selected=data.rows.find(r=>r[subject]===who)
        const context=data.columns.flatMap((label,i)=>/代码|交易日/u.test(label)?[i]:[])
        const facts=data.columns.flatMap((label,i)=>i&&i!==subject&&!context.includes(i)?[i]:[])
        const meta=host.locator('.scalar-context'),detail=host.locator('.scalar-facts')
        expect(await meta.locator('dd').allTextContents()).toEqual(context.map(i=>String(selected[i])))
        expect(await detail.locator('dt').allTextContents()).toEqual(facts.map(i=>data.columns[i]))
        expect(await detail.locator('dd').allTextContents()).toEqual(facts.map(i=>String(selected[i])))
        const active=Number(await host.locator('[data-key="measure"]').inputValue())
        expect(await detail.locator('.measured dt').textContent()).toBe(data.columns[measures[active].column])
        for(const w of [width,258,354,411,538,736,832,1097]){
          await page.setViewportSize({width:w,height:631})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
          const layout=await detail.evaluate(el=>{
            const cells=[...el.children].map(col=>{
              const name=col.querySelector('dt').getBoundingClientRect()
              const n=col.querySelector('dd').getBoundingClientRect()
              return {row:col.offsetTop,y:n.top,gap:n.top-name.bottom,align:Math.abs(n.left-name.left),
                clip:col.scrollWidth-col.clientWidth,rule:getComputedStyle(col,'::before').borderInlineStartWidth}
            })
            return {rule:getComputedStyle(el).borderTopWidth,overflow:document.documentElement.scrollWidth-innerWidth,cells}
          })
          expect(layout.rule).toBe('1px')
          expect(layout.overflow).toBeLessThanOrEqual(1)
          for(const cell of layout.cells){
            expect(cell.align).toBeLessThan(1)
            expect(cell.gap).toBeGreaterThanOrEqual(2.9)
            expect(cell.clip).toBeLessThanOrEqual(1)
            expect(cell.rule).toBe('1px')
            expect(layout.cells.filter(c=>c.row===cell.row).every(c=>Math.abs(c.y-cell.y)<1)).toBe(true)
          }
        }
        const other=measures.findIndex(m=>m.column!==measures[active].column)
        await host.locator('[data-key="measure"]').selectOption(String(other))
        expect(await detail.locator('.measured dt').textContent()).toBe(data.columns[measures[other].column])
      })
    }
  },45000)

  // Go through the production capability resolver, receipt validation and
  // preview. These tests intentionally have no offline rows or stubs.
  it.runIf(process.env.EWORK_VERIFY_EVENT_PULL)('keeps the hourly pull and strict shallow filter together on a recorded 72-hour USGS map',async()=>{
    const path=process.env.EWORK_VERIFY_EVENT_PULL
    const {request,schemas}=JSON.parse(readFileSync(path+'/initial.json','utf8'))
    const native=JSON.parse(readFileSync(path+'/native.json','utf8')).find(item=>item.type==='market')
    const {data}=readTemplateModel(JSON.parse(native.finalOutput))
    const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {views}=planningBindings(request)
    expect(views).toHaveLength(1)
    const {publicData}=views[0]
    expect(publicData).toMatchObject({profile:'usgs-earthquakes',intervalMinutes:60})
    expect(JSON.parse(publicData.requests[0].parameters_json)).toEqual({limit:100,minMagnitude:5,days:3})
    expect(initialObservationContext({},schemas,request,views)?.tools.map(t=>t.name)).toEqual([
      'research_workbench_create','research_workbench_source_catalog'])
    const reading=panelComposition(views[0],request)
    expect(reading).toMatchObject({rows:['map'],depthFilter:true,depthCeiling:50,depthExclusive:true})
    const url=new URL(data.sources[0].url)
    expect(url.hostname).toBe('earthquake.usgs.gov')
    const low=Date.parse(url.searchParams.get('starttime')),high=Date.parse(url.searchParams.get('endtime'))
    expect(high-low).toBe(72*3600000)
    const all=data.rows.map((_,i)=>i)
    const shallow=all.filter(i=>data.rows[i][2]>=0&&data.rows[i][2]<50)
    expect(shallow.length).toBeGreaterThan(0)
    for(const [i,row] of data.rows.entries()){
      expect(row[1]).toBeGreaterThanOrEqual(5)
      const instant=Date.parse(row[data.columns.indexOf('原始时间（UTC）')])
      expect(instant>=low&&instant<=high).toBe(true)
      expect(data.rowLinks[i]).toContain(row[data.exploration.identity])
    }
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_data,width)=>{
      const root=f.locator('[data-reading-composition]')
      const control=key=>root.locator('[data-key="'+key+'"]')
      const points=root.locator('.earth-signal')
      expect(await control('earth-within').textContent()).toContain('< 50 km')
      expect(await control('earth-beyond').textContent()).toContain('≥ 50 km')
      for(const [key,rows] of [['within',shallow],['all',all]]){
        await control('earth-'+key).click()
        expect(await points.evaluateAll(es=>es.map(el=>Number(el.dataset.row)))).toEqual(rows)
        const index=rows[rows.length-1]
        await points.last().press('Enter')
        expect(await root.locator('a[slot="source-link-inspect"]').getAttribute('href')).toBe(data.rowLinks[index])
        expect(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width)).toBe(true)
      }
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_EVENT_HOURS)('connects a rolling USGS catalogue to the same hour chart, map, inspector and original records',async()=>{
    const path=process.env.EWORK_VERIFY_EVENT_HOURS
    const {request,schemas}=JSON.parse(readFileSync(path+'/initial.json','utf8'))
    const native=JSON.parse(readFileSync(path+'/native.json','utf8')).find(item=>item.type==='market')
    const {data}=readTemplateModel(JSON.parse(native.finalOutput))
    const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const getPlan=ask=>{
      const {views}=planningBindings(ask)
      const tools=initialObservationContext({},schemas,ask,views)?.tools.map(t=>t.name)
      return {views,tools}
    }
    const {views,tools}=getPlan(request)
    expect(views).toHaveLength(1)
    expect(views[0].publicData).toMatchObject({profile:'usgs-earthquakes',intervalMinutes:30})
    expect(JSON.parse(views[0].publicData.requests[0].parameters_json)).toEqual({limit:100,minMagnitude:4.5})
    const reading=panelComposition(views[0],request)
    expect(reading).toMatchObject({rows:['map'],eventHours:true})
    expect(tools).toEqual(['research_workbench_create','research_workbench_source_catalog'])
    for(const extra of ['另外实时推送。','只看日本周边。','分地区比较次数。','每晚更新。','不要按小时统计。','预测明天。','显示每小时平均震级。'])
      expect(getPlan(request+extra).tools,extra).toBeUndefined()
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    const url=new URL(data.sources[0].url)
    expect(url.hostname).toBe('earthquake.usgs.gov')
    const low=Date.parse(url.searchParams.get('starttime'))
    const end=Date.parse(url.searchParams.get('endtime'))
    const size=3600000
    expect(end-low).toBe(24*size)
    const first=Math.floor(low/size)
    const expected=Array.from({length:Math.ceil(end/size)-first},()=>[])
    for(const [i,row] of data.rows.entries()){
      const time=Date.parse(row[data.columns.indexOf('原始时间（UTC）')])
      expect(time>=low&&time<=end).toBe(true)
      expected[Math.min(expected.length-1,Math.floor(time/size)-first)].push(i)
      expect(data.rowLinks[i]).toContain(row[data.exploration.identity])
    }
    const counts=expected.map(bin=>bin.length)
    const peak=counts.indexOf(Math.max(...counts))
    expect(counts[peak]).toBeGreaterThan(0)
    const fromEarlier=new Map()
    await verify({data,output},async(f,_data,width)=>{
      const root=f.locator('[data-reading-composition]')
      const chart=root.locator('.event-hours')
      const columns=chart.locator('button[data-count]')
      const marks=()=>root.locator('.earth-signal').evaluateAll(items=>items.map(el=>Number(el.dataset.row)).sort((a,b)=>a-b))
      const all=data.rows.map((_,i)=>i)
      expect(await columns.evaluateAll(items=>items.map(el=>Number(el.dataset.count)))).toEqual(counts)
      expect(await marks()).toEqual(all)
      const scales=await root.locator('.event-scale').evaluateAll(es=>es.map(el=>el.getBoundingClientRect().height))
      expect(scales).toEqual([2,2])
      const label=await chart.innerText()
      expect(label).toContain('北京时间')
      expect(label).toContain('峰值')
      expect(await chart.evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width)).toBe(true)
      await columns.nth(peak).press('Enter')
      const state=JSON.parse(await root.getAttribute('data-workbench-chart-view'))
      expect(state.occurrence).toEqual([first+peak,first+peak])
      fromEarlier.set(width,state)
      expect(await marks()).toEqual(expected[peak])
      const name=data.rows[expected[peak][0]][0]
      expect(await root.locator('.record-heading').textContent()).toContain(name)
      await root.locator('[data-key="earth-center"]').click()
      expect(await marks()).toEqual(expected[peak])
      await chart.getByLabel('开始时刻').selectOption('0')
      expect(await marks()).toEqual(expected.slice(0,peak+1).flat().sort((a,b)=>a-b))
      await chart.getByLabel('结束时刻').selectOption(String(expected.length-1))
      expect(await marks()).toEqual(all)
      const empty=counts.indexOf(0)
      if(empty>=0){
        await columns.nth(empty).click()
        expect(await marks()).toEqual([])
        expect(await root.locator('.earth-detail').innerText()).not.toContain(name)
        expect(await root.locator('.earth-detail').innerText()).toContain('无记录')
      }
      await chart.getByRole('button',{name:'恢复全部时段'}).click()
      expect(await marks()).toEqual(all)
      expect(JSON.parse(await f.locator('script#sherlock-template-data').textContent()).data.rows).toEqual(data.rows)
    })
    if(process.env.EWORK_VERIFY_EVENT_FOLLOWUP){
      const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_EVENT_FOLLOWUP,'utf8')).find(t=>t.type==='market')
      const next=readTemplateModel(JSON.parse(saved.finalOutput))
      const scope=JSON.parse(saved.publicData.requests[0].parameters_json)
      expect(scope).toEqual({minMagnitude:4.5,limit:100})
      expect(saved.publicData.intervalMinutes).toBe(30)
      expect(saved.reading).toMatchObject({eventHours:true})
      const at=Date.parse(next.data.exploration.windowEnd)
      expect(at).toBeGreaterThan(end)
      expect(at-end).toBeGreaterThan(size/2)
      // A time selection is a real clock interval. A different latest
      // reported event, order, timezone label or window start cannot
      // silently turn it into the same numbered column in the new view.
      await verify({data:next.data,output:saved.finalOutput},async(f,_,width)=>{
        const root=f.locator('[data-reading-composition]')
        const state=fromEarlier.get(width)
        await root.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),state)
        const expected=next.data.rows.flatMap((row,i)=>{
          const stamp=Date.parse(row[next.data.columns.indexOf('原始时间（UTC）')])
          return Math.floor(stamp/size)===first+peak?[i]:[]
        })
        const selected=await root.locator('.earth-signal').evaluateAll(es=>es.map(a=>Number(a.dataset.row)))
        expect(selected).toEqual(expected)
        expect(await root.locator('.event-hours').innerText()).toContain('UTC')
        const kept=JSON.parse(await root.getAttribute('data-workbench-chart-view'))
        expect(kept.occurrence).toEqual(state.occurrence)
        if(expected.some(i=>next.data.rows[i][next.data.exploration.identity]===state.s))expect(kept.s).toBe(state.s)
      })
    }
  })

  it.runIf(process.env.EWORK_VERIFY_PAIR_TEMPERATURE)('checks the warmer city against two different boundaries on real hourly temperatures',async()=>{
    const {request,schemas}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PAIR_TEMPERATURE,'utf8'))
    const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const plan=raw=>{
      const {views}=planningBindings(raw)
      return {views,tools:initialObservationContext({},schemas,raw,views)?.tools.map(t=>t.name)}
    }
    const {views,tools}=plan(request)
    expect(views).toHaveLength(1)
    const config=views[0].publicData
    expect(config).toMatchObject({profile:'met-hourly',timeZone:'Asia/Shanghai',intervalMinutes:60,
      hourlyFields:['air_temperature'],locations:['广州','深圳']})
    expect(config.requests.map(x=>JSON.parse(x.parameters_json))).toEqual([
      {lat:23.1247,lon:113.2618,limit:24},{lat:22.5481,lon:114.0612,limit:24}])
    const reading=panelComposition(views[0],request)
    expect(reading).toMatchObject({rows:['where'],rules:{weatherPair:{other:'深圳',basis:'max'},
      rows:[{op:'gte',b:26},{op:'lt',b:30}]}})
    expect(tools).toEqual(['research_workbench_create','research_workbench_source_catalog'])
    for(const change of ['只有一个地方','刚好有一个地方','另一个地方','广州','有可能','有一个地方不'])
      expect(plan(request.replace('有一个地方',change)).tools,change).toBeUndefined()
    for(const extra of ['仅白天有效。','也要风速。','再加佛山。','需要逐小时降水。','两地指机场。','另外画湿度。','推送给我。','至少连续三小时。','只看日最高气温。','不要用挪威气象局。'])
      expect(plan(request+extra).tools,extra).toBeUndefined()
    const cold=request.replace('都低于 30 摄氏度、有一个地方达到 26 摄氏度','都高于 8 度，至少一地不超过 16 度')
    const alt=plan(cold).views[0]
    expect(panelComposition(alt,cold)).toMatchObject({rules:{weatherPair:{basis:'min'},rows:[{op:'gt',b:8},{op:'lte',b:16}]}})
    if(process.env.EWORK_VERIFY_COOLER_PAIR){
      const actual=JSON.parse(readFileSync(process.env.EWORK_VERIFY_COOLER_PAIR,'utf8')).find(t=>t.type==='market')
      const {data,reading}=readTemplateModel(JSON.parse(actual.finalOutput))
      expect(actual.publicData).toMatchObject({locations:['上海','杭州'],intervalMinutes:60,hourlyFields:['air_temperature']})
      expect(reading.rules.weatherPair.basis).toBe('min')
      expect(data.rows).toHaveLength(36)
      const qualifying=data.rows.map(([,x,y])=>x>2&&y>2&&(x<=11||y<=11))
      const onlyOne=data.rows.findIndex(([,x,y],i)=>qualifying[i]&&(x<=11)!==(y<=11))
      expect(onlyOne).toBeGreaterThanOrEqual(0)
      await verify({data,output:actual.finalOutput},async f=>{
        const root=f.locator('[data-reading-composition]')
        const plot=root.locator('.band-plot')
        expect(await root.locator('.band-heading').innerText()).toContain(String(qualifying.filter(Boolean).length))
        await plot.press('Home')
        for(let i=0;i<onlyOne;i++)await plot.press('ArrowRight')
        expect(await root.locator('.band-focus strong').innerText()).toBe('符合')
        expect(await root.locator('.band-place b').allTextContents()).toEqual(data.rows[onlyOne].slice(1).map(v=>v+' °C'))
      })
    }
    await observation(request,'双城逐时气温',async({data,host,control,view})=>{
      expect(data.rows.length).toBe(24)
      expect(data.sources.some(s=>s.label.includes('Natural Earth'))).toBe(true)
      expect(data.sources.filter(s=>s.url.startsWith('https://api.met.no/'))).toHaveLength(2)
      const plot=control('band-plot')
      const hits=(a,b)=>data.rows.flatMap(([,x,y],i)=>
        Number.isFinite(x)&&Number.isFinite(y)&&x<b&&y<b&&(x>=a||y>=a)?[i]:[])
      async function check(a,b){
        const hr=hits(a,b)
        const runs=[]
        for(const i of hr){
          if(!runs.length||runs.at(-1).at(-1)+1!==i)runs.push([])
          runs.at(-1).push(i)
        }
        expect(await host.locator('.band-buckets button .points').allTextContents()).toEqual(runs.map(g=>g.length+' 个整点'))
        expect(await host.locator('.band-rule').innerText()).toContain('至少一地')
        expect(await host.locator('.band-rule').innerText()).toContain('两地')
        expect(await host.locator('.band-place .rain').count()).toBe(0)
        expect(await host.locator('.band-inspect').innerText()).not.toContain('mm')
        expect(await host.locator('.band-heading').innerText()).toContain(String(hr.length))
        for(const key of ['Home','ArrowRight','End']){
          await plot.press(key)
          const i=Number(await plot.getAttribute('aria-valuenow'))-1
          const row=data.rows[i]
          expect(await host.locator('.band-place b').allTextContents()).toEqual(row.slice(1).map(v=>String(v)+' °C'))
          expect(await host.locator('.band-focus strong').textContent()).toBe(hr.includes(i)?'符合':'未满足')
        }
      }
      await check(26,30)
      const maxes=data.rows.filter(r=>r.slice(1).every(Number.isFinite)).map(([,a,b])=>Math.max(a,b)).sort((a,b)=>a-b)
      const a=maxes[Math.floor(maxes.length/3)],b=maxes.at(-1)
      expect(a).toBeLessThan(b)
      await control('band-low').fill(String(a))
      await control('band-high').fill(String(b))
      await control('band-apply').click()
      await check(a,b)
      expect((await view()).q.weatherPair.basis).toBe('max')
    })
  },55000)

  async function observation(text,title,inspect){
    const [view]=planningBindings(text).views
    expect(view?.type).toBe('market')
    const panel={type:view.type,title,publicData:view.publicData}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const view=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const original=await f.locator('#sherlock-template-data').textContent()
      const check=async()=>{
        expect(await f.locator('.market-table-wrap').isVisible()).toBe(false)
        expect(await f.locator('.terminal-table-pagination:visible').count()).toBe(0)
        const period=data.columns?.[0]==='包名'||await host.locator('.earth-catalogue').count()?'.controls .source-period':'.instrument-time'
        expect(await host.locator(period).textContent()).toBe(data.asOf)
        expect(await host.locator('.analysis').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
      }
      await check()
      await inspect({f,data,host,control,view,width,page})
      const selected=await view()
      await control('original').click()
      expect(await f.locator('.market-table-wrap').isVisible()).toBe(true)
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),selected)
      expect(await view()).toEqual(selected)
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
      await check()
    })
  }

  it('keeps rolling daily npm totals, shares and source selection aligned in the same card',async()=>{
    const raw='做一页工作台。比较 echarts、d3、highcharts、plotly.js 在 npm 最近四周的下载趋势和总量，显示各自占这四个包下载量的比例，点开看按天的真实记录。希望每天自动刷新。'
    const [view]=planningBindings(raw).views
    const panel={...view,title:'技术选型 · npm'}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,raw)},client)
    expect(result.recipe.intervalMinutes).toBe(1440)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const source=f.locator('#sherlock-template-data')
      const before=await source.textContent()
      const chart=host.locator('.download-entry')
      const rows=data.rows,labels=data.columns.slice(1)
      const check=async(j,a=0,b=27,daily=false)=>{
        const totals=labels.map((_,i)=>rows.slice(a,b+1).reduce((sum,row)=>sum+row[i+1],0))
        const all=totals.reduce((a,b)=>a+b,0)
        const entries=await chart.evaluateAll(nodes=>nodes.map(el=>{
          const read=sel=>el.querySelector(sel).textContent
          return [read('.pkg-name strong'),Number(read('.pkg-level b').replaceAll(',','')),
           Number(read('.pkg-total b').replaceAll(',','')),read('.pkg-share b'),el.querySelector('.is-day').dataset.day]
        }))
        expect(entries).toEqual(labels.map((name,i)=>[name,rows[j][i+1],totals[i],(100*totals[i]/all).toFixed(2)+'%',String(j-a)])
          .sort((x,y)=>y[daily?1:2]-x[daily?1:2]))
        expect(await host.locator('.window-total b').textContent()).toBe(all.toLocaleString('zh-CN')+' 次')
        expect(await control('date').inputValue()).toBe(String(j-a))
      }
      await check(27)
      for(const w of width>700?[1076,776,698,581,515]:[441,368,318,283]){
        await page.setViewportSize({width:w,height:620})
        await headerGroup(host,'.time-tools')
        const bad=await host.locator('.downloads').evaluate(el=>{
          const edges=node=>['level','total','share'].map(key=>node.querySelector('.pkg-'+key).getBoundingClientRect().right)
          const base=edges(el.querySelector('.download-labels'))
          return [...el.querySelectorAll('.download-entry')].some(row=>edges(row).some((x,i)=>Math.abs(x-base[i])>1))||
           [el,...el.querySelectorAll('b,strong,button')].some(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+1)
        })
        expect(bad,'width '+w).toBe(false)
      }
      await page.setViewportSize({width,height:620})
      await control('pkg-1').locator('[data-day="9"]').click()
      await check(9)
      await control('pkg-1').press('ArrowLeft')
      await check(8)
      await control('downloads-level').click()
      await control('date-range').click()
      await control('date-from').selectOption('3')
      await control('date-to').selectOption('19')
      await check(8,3,19,true)
      await control('date-range').click()
      const saved=await state()
      await control('angle-trace').click()
      expect((await state()).s).toBe(labels[1])
      await control('original').click()
      const selected=f.locator('tbody tr[aria-selected="true"]')
      expect(await selected.locator('td').first().textContent()).toBe(rows[8][0])
      await control('date').selectOption('1')
      expect(await selected.locator('td').first().textContent()).toBe(rows[4][0])
      await control('analysis').click()
      await check(4,3,19,true)
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
      await check(8,3,19,true)
      await control('max').click()
      const levels=rows.slice(3,20).map(row=>row[2])
      await check(3+levels.indexOf(Math.max(...levels)),3,19,true)
      expect(await source.textContent()).toBe(before)
    })
  },90000)

  it.runIf(process.env.EWORK_VERIFY_COLUMN_PAGES)('keeps the date and whole metric columns visible across real original table pages',async()=>{
    const samples=JSON.parse(readFileSync(process.env.EWORK_VERIFY_COLUMN_PAGES,'utf8'))
    expect(samples.length).toBeGreaterThan(1)
    for(const sample of samples){
      await verify(sample,async(f,data,width,page)=>{
        const source=f.locator('#sherlock-template-data')
        const original=await source.textContent()
        const table=f.locator('.market-table-wrap')
        const toggle=f.locator('button:visible').filter({hasText:/^(?:原表|原始表|逐日明细)$/u}).first()
        if(!await table.isVisible()&&await toggle.isVisible())await toggle.click()
        await table.waitFor({state:'visible'})
        for(const w of width<500?[316,375,282,284]:[1040,915,675]){
          await page.setViewportSize({width:w,height:548})
          const state=await table.evaluate(async pane=>{
            const wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
            await document.fonts.ready
            await wait()
            pane.scrollLeft=0
            await wait()
            const headings=[...pane.querySelectorAll('thead th')]
            const cells=[...pane.querySelectorAll('thead th button,td[data-column-align="right"]')]
            const labels=new Set(),partial=[]
            const next=document.querySelector('.table-move button:last-of-type')
            for(let page=0;page<headings.length;page++){
              const l=pane.getBoundingClientRect().left+pane.clientLeft,r=l+pane.clientWidth
              let edge=l
              for(const [i,h] of headings.entries()){
                const rect=h.getBoundingClientRect()
                if(!rect.width)continue
                const width=Math.min(r,rect.right)-Math.max(edge,rect.left)
                if(width>1.5&&rect.width-width>1.5)partial.push(h.textContent)
                if(width>=rect.width-1.5)labels.add(i)
                if(getComputedStyle(h).left!=='auto')edge=Math.max(edge,rect.right)
              }
              if(!next?.offsetWidth||next.disabled)break
              next.click()
              await wait()
            }
            return {partial,columns:labels.size,
              over:cells.filter(c=>c.clientWidth&&c.scrollWidth>c.clientWidth+1).map(c=>c.textContent),
              title:headings.map(n=>n.textContent.trim())}
          })
          expect(state,data.title+' · '+w).toEqual({partial:[],columns:data.columns.length,over:[],title:data.columns})
        }
        expect(await source.textContent()).toBe(original)
      })
    }
  },90000)

  it.runIf(process.env.EWORK_VERIFY_MONTH_FIXINGS)('keeps the calendar month on replay and checks each dated amount against ECB fixings',async()=>{
    const dir=process.env.EWORK_VERIFY_MONTH_FIXINGS
    const board=JSON.parse(readFileSync(dir+'/execution.json','utf8'))
    const published=JSON.parse(readFileSync(dir+'/published.json','utf8'))
    const {mapping,requests,intervalMinutes}=board.recipe
    const {amounts,window}=mapping.observedWorkbench
    expect(window).toBe('mtd')
    expect(intervalMinutes).toBe(1440)
    const replies=Object.fromEntries(requests.map(({key,args})=>{
      const archive=published[JSON.parse(args.parameters_json).currency]
      expect(archive.args).toEqual(args)
      expect(archive.result.sourceId).toBe('ecb-fx')
      return [key,archive.result]
    }))
    const {materializeObservedWorkbenchRefresh}=await import('../packages/dsh-research-task-runtime/workbench-observed-refresh.js')
    const data=materializeObservedWorkbenchRefresh(mapping,replies,new Date(board.receivedAt))
    expect(data.detailRows).toEqual(readTemplateModel(board.cards[0].output).data.detailRows)
    const month=data.asOf.slice(0,7)
    const dates=published.CNY.result.records.map(r=>r.time).sort()
    expect(dates[0].slice(0,7)<month).toBe(true)
    expect(data.labels).toEqual(dates.filter(d=>d.startsWith(month)))
    const price=(currency,date)=>published[currency].result.records.find(row=>row.time===date).value
    const quoted=({currency,amount},day)=>amount*price('CNY',day)/(currency==='EUR'?1:price(currency,day))
    for(const [index,date] of data.labels.entries()){
      for(const [i,item] of amounts.entries()){
        const value=quoted(item,date)
        expect(data.detailRows[index][1+amounts.length+i]).toBeCloseTo(value,7)
        expect(data.series[i].values[index]).toBeCloseTo((value/quoted(item,data.labels[0])-1)*100,3)
      }
    }
    const reading=panelComposition(board.panel,board.raw)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async f=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      const summary=host.locator('.fix-order-caption strong')
      const baseline=host.locator('.fix-order-caption .fix-basis')
      for(const [j] of data.labels.entries()){
        await key('date').selectOption(String(j))
        const rank=data.series.map((row,i)=>({i,value:row.values[j]})).sort((a,b)=>b.value-a.value)
        const order=await host.locator('button.fix-order-line').evaluateAll(rows=>rows.map(r=>r.dataset.key))
        expect(order).toEqual(rank.map(({i})=>'fix-order-'+i))
        expect(await baseline.textContent()).toContain(data.labels[0])
        const headline=await summary.textContent()
        if(!j)expect(headline).toContain('基准日')
        else if(rank[0].value<0)expect(headline).toContain('全部下跌')
        else if(rank[0].value>0&&rank[0].value!==rank[1].value)expect(headline).toContain('涨幅最大')
        if(rank[0].value!==rank[1].value&&rank[0].value)
          expect(headline).toContain(amounts[rank[0].i].currency)
      }
      await key('angle-trace').click()
      await key('angle-fixings').click()
      expect(await host.locator('.fixing-report tbody tr').count()).toBe(data.labels.length)
    })
  },65000)

  it('sorts dated FX changes, reconciles all daily cross rates and follows keyboard selection through a brush',async()=>{
    const raw='经常出国，给我做个日常翻看的汇率看板。现在100美元、100日元、100欧元、100英镑各能折多少人民币？看看最近一个月哪种涨得最多，比较时以区间第一天为基准，点日期能看当天的实际汇率，附每日明细。按官方参考价更新就好。'
    const [view]=planningBindings(raw).views
    const panel={...view,title:'旅行 · 官方参考价换算'}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,raw)},client)
    expect(result.recipe.intervalMinutes).toBe(1440)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const action=key=>host.locator('[data-key="'+key+'"]')
      const {labels,detailRows,detailColumns,series}=data
      const last=labels.length-1
      const source=f.locator('#sherlock-template-data')
      const before=await source.textContent()
      expect(last).toBeGreaterThan(7)
      await headerGroup(host,'.time-tools')
      expect(await host.locator('.switches button[aria-pressed]').allTextContents()).toEqual(['汇率走势','涨跌排名','逐日明细'])
      await action('trace-2').click()
      await action('angle-fixings').click()
      expect(await action('fx-currency').inputValue()).toBe('2')
      const current=host.locator('.fixing-scroll tr[aria-current]')
      const rows=host.locator('.fixing-scroll tbody tr')
      for(const [i,{currency,amount}] of panel.publicData.amounts.entries()){
        await action('fx-currency').selectOption(String(i))
        const values=await rows.evaluateAll(list=>list.map(row=>[...row.cells].map(el=>el.textContent)).reverse())
        expect(values).toHaveLength(labels.length)
        const field=(j,name)=>detailRows[j][detailColumns.indexOf(name)]
        const unit=j=>field(j,'EUR/CNY')/(currency==='EUR'?1:field(j,'EUR/'+currency))
        for(const [j,cells] of values.entries()){
          expect(cells[0]).toBe(labels[j])
          expect(Number(cells.at(-3))).toBeCloseTo(unit(j),5)
          expect(Number(cells.at(-2))).toBeCloseTo(amount*unit(j),3)
          expect(Number.parseFloat(cells.at(-1))).toBeCloseTo((unit(j)/unit(0)-1)*100,3)
        }
      }
      await action('fx-currency').selectOption('1')
      await action('date').selectOption('0')
      const visible=()=>current.evaluate(row=>{
        const pane=row.closest('.fixing-scroll')
        const y=row.getBoundingClientRect()
        return y.top>=pane.querySelector('thead').getBoundingClientRect().bottom-1&&y.bottom<=pane.getBoundingClientRect().bottom+1
      })
      const bounds=()=>host.locator('.fixing-scroll').evaluate(pane=>{
        const top=pane.getBoundingClientRect().top+pane.clientTop
        const first=top+pane.querySelector('thead').getBoundingClientRect().height
        const bottom=top+pane.clientHeight
        const visible=[...pane.querySelectorAll('tbody tr')].filter(row=>{
          const b=row.getBoundingClientRect()
          return b.bottom>first+1&&b.top<bottom-1
        })
        const range=pane.parentElement.querySelector('.fix-window')?.textContent
        return {count:visible.length,whole:visible.every(row=>{
          const b=row.getBoundingClientRect()
          return b.top>=first-1&&b.bottom<=bottom+1
        }),range:range===visible[0].rowIndex+'–'+visible.at(-1).rowIndex+' / '+pane.querySelectorAll('tbody tr').length}
      })
      await expect.poll(visible).toBe(true)
      await expect.poll(bounds).toMatchObject({whole:true,range:true})
      const {count}=await bounds()
      await action('fix-date-0').press('PageUp')
      expect(await action('date').inputValue()).toBe(String(count))
      await expect.poll(visible).toBe(true)
      await action('fix-date-'+count).press('PageDown')
      expect(await action('date').inputValue()).toBe('0')
      await expect.poll(bounds).toMatchObject({whole:true,range:true})
      await action('fix-date-0').press('ArrowUp')
      expect(await action('date').inputValue()).toBe('1')
      expect(await current.locator('button').evaluate(el=>el.getRootNode().activeElement===el)).toBe(true)
      await action('fix-date-1').press('Home')
      await expect.poll(visible).toBe(true)
      expect(await action('date').inputValue()).toBe(String(last))
      await rows.nth(2).locator('.fix-amount').click()
      expect(await action('date').inputValue()).toBe(String(last-2))
      await action('angle-rank').click()
      const checkRank=async j=>{
        const info=await host.locator('button.fix-order-line').evaluateAll(list=>list.map(el=>[
          el.dataset.key,Number(el.querySelector('.fix-name .hint').textContent),
          Number.parseFloat(el.querySelector('.fix-relative').textContent),Number(el.querySelector('.fix-now').textContent)]))
        const expected=series.map((v,i)=>['fix-order-'+i,series.filter(w=>w.values[j]>v.values[j]).length+1,v.values[j],
          Number(detailRows[j][detailColumns.indexOf('100 '+v.name.split('/')[0]+' 折合（元）')].toFixed(4))])
        expect(info).toEqual(expected.sort((a,b)=>b[2]-a[2]))
        const bars=await host.locator('button.fix-order-line .fix-rail').evaluateAll(rails=>rails.map(el=>{
          const line=el.getBoundingClientRect(),bar=el.querySelector('i').getBoundingClientRect()
          return {left:bar.left-line.left,right:bar.right-line.left,width:bar.width,span:line.width}
        }))
        const low=Math.min(...series.map(s=>s.values[j])),high=Math.max(...series.map(s=>s.values[j]))
        const limit=Math.max(Math.abs(low),Math.abs(high))
        const twoSided=low<0&&high>0
        for(const [i,bar] of bars.entries()){
          const value=info[i][2],zero=twoSided||!limit ? .5 : high>0 ? 0 : 1
          const length=limit?Math.abs(value)/limit*(twoSided ? .5 : 1):0
          expect(Math.abs(bar.width-bar.span*length)).toBeLessThan(.1)
          expect(Math.abs((value<0?bar.right:bar.left)-bar.span*zero)).toBeLessThan(.1)
        }
      }
      await checkRank(last-2)
      for(const j of labels.keys()){
        await action('date').selectOption(String(j))
        await checkRank(j)
      }
      for(const tab of ['angle-rank','angle-fixings']){
        await action(tab).click()
        for(const w of width>700?[1060,668,620,573,461]:[430,395,328,285,256,228]){
          await page.setViewportSize({width:w,height:624})
          await headerGroup(host,'.time-tools')
          if(tab==='angle-fixings')await expect.poll(bounds).toMatchObject({whole:true,range:true})
          const bad=await host.locator('.analysis').evaluate(el=>[el,...el.querySelectorAll('button,th,td,.fixing-scroll,.fix-relative,.fix-name,.fix-now')]
            .some(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+1))
          expect(bad,tab+' at '+w).toBe(false)
        }
        await page.setViewportSize({width,height:568})
      }
      await action('date-range').click()
      await action('date-from').selectOption('3')
      await action('date-range').click()
      await action('date').selectOption('1')
      expect(await rows.count()).toBe(labels.length-3)
      expect(await current.locator('.fix-date').textContent()).toBe(labels[4])
      expect(await host.locator('.fixing-options .hint').textContent()).toContain(labels[0])
      const saved=JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      await action('angle-rank').click()
      await checkRank(4)
      await action('fix-order-3').click()
      await action('analysis').click()
      expect(await action('trace-3').getAttribute('aria-pressed')).toBe('true')
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
      expect(await action('fx-currency').inputValue()).toBe('1')
      expect(await current.locator('.fix-date').textContent()).toBe(labels[4])
      expect(await source.textContent()).toBe(before)
    })
  },90000)

  // Check the delivered toolbar against the actual source-specific fields.
  // A narrow card can wrap the controls without reversing their order.
  async function headerGroup(host,selector){
    await expect.poll(()=>host.locator('header').evaluate((section,selector)=>{
      const modes=section.querySelector('.switches')
      const tools=section.querySelector(selector)
      if(!modes||!tools)return false
      const top=section.getBoundingClientRect()
      const tabs=modes.getBoundingClientRect(),box=tools.getBoundingClientRect()
      const buttons=[...tools.querySelectorAll('button,select')]
      return tabs.left<=top.left+2&&box.right>=top.right-2&&box.bottom<top.bottom&&
        (Math.abs(tabs.top-box.top)<2?tabs.right<=box.left:tabs.bottom<=box.top)&&
        buttons.length>=2&&buttons.every(n=>{
          const r=n.getBoundingClientRect()
          return r.width>=24&&r.height>=24&&r.left>=top.left-1&&r.right<=top.right+1
        })
    },selector)).toBe(true)
  }

  it('keeps the denominator of a real GitHub ratio local to each project when reversing and restoring',async()=>{
    const text='研究工作台跟踪 GitHub 的 huggingface/transformers、vllm-project/vllm、ollama/ollama。按 Forks/Stars 的比例排序，能切换分母、看详情并回原仓库，每天更新。'
    await observation(text,'仓库内比值',async({data,host,control,view})=>{
      expect(data.rows).toHaveLength(3)
      const verifyRatio=async(left,right,factor)=>{
        const key=await host.locator('.ratio-entry[aria-pressed="true"]').getAttribute('data-key')
        const i=Number(key.split('-').at(-1))
        expect((await view()).s).toBe(data.rows[i][data.exploration.identity])
        expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[i])
        const entries=await host.locator('.ratio-entry').evaluateAll(ns=>ns.map(n=>[Number(n.dataset.key.slice(10)),n.querySelector('b').textContent]))
        const order=data.rows.map((row,j)=>({j,value:row[left]/row[right]*factor})).sort((a,b)=>b.value-a.value)
        expect(entries.map(a=>a[0])).toEqual(order.map(r=>r.j))
        entries.forEach(([,value],j)=>expect(parseFloat(value.replaceAll(',',''))).toBeCloseTo(order[j].value,2))
        expect(await control('ratio-math').textContent()).toContain(
          data.rows[i][left].toLocaleString('zh-CN')+' ÷ '+data.rows[i][right].toLocaleString('zh-CN'))
        return order
      }
      await headerGroup(host,'.quotient-form')
      const sorted=await verifyRatio(2,1,100)
      const rankedRow=rank=>control('ratio-row-'+sorted[rank].j)
      await rankedRow(0).press('ArrowDown')
      expect(await rankedRow(1).getAttribute('aria-pressed')).toBe('true')
      expect(await rankedRow(1).evaluate(button=>button.matches(':focus'))).toBe(true)
      await rankedRow(1).press('End')
      expect(await rankedRow(2).getAttribute('aria-pressed')).toBe('true')
      expect(await rankedRow(2).getAttribute('aria-label')).toContain('当前参照')
      await verifyRatio(2,1,100)
      await rankedRow(2).press('Home')
      expect(await rankedRow(0).getAttribute('aria-pressed')).toBe('true')
      await rankedRow(2).click()
      const marked=(await view()).s
      await control('ratio-swap').click()
      await verifyRatio(1,2,100)
      expect((await view()).s).toBe(marked)
      await control('ratio-a').selectOption({index:1})
      await control('ratio-scale').selectOption({index:3})
      await verifyRatio(6,2,1000)
      expect((await view()).s).toBe(marked)
      expect((await view()).ratio).toBe('ratio: 6/2 1000')
    })
  },65000)

  it('links a selected real repository to its current cumulative rank across metrics',async()=>{
    const text='用 GitHub 看 huggingface/transformers、vllm-project/vllm 和 ollama/ollama 的 Stars 和 Forks。先看 Stars 集中度，累计占比达到 80% 至少要几项？能切换指标，看选中项目详情并去原仓库。每天更新。'
    await observation(text,'仓库占比与详情',async({data,host,control,view})=>{
      const rows=data.rows
      for(const metric of [1,0]){
        await control('measure').selectOption({index:metric})
        const rank=rows.map((_,i)=>i).sort((a,b)=>rows[b][1+metric]-rows[a][1+metric])
        const check=async n=>{
          const i=rank[n-1]
          expect(await control('cover-row-'+n).getAttribute('aria-pressed')).toBe('true')
          expect((await view()).s).toBe(rows[i][data.exploration.identity])
          expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[i])
        }
        await control('cover-row-1').click()
        await check(1)
        await control('select-record').selectOption({index:rank[1]})
        await check(2)
        await control('highest').click()
        await check(1)
      }
    })
  },65000)

  it('recognizes a transferred project after an owner lookup and verifies the canonical link and identity',async()=>{
    // Recorded lookup and repository paths from the live planning turn.
    // All content, counts, links and stable ids come from fresh receipts.
    const text='GitHub 上的 FunASR、whisper.cpp、sherpa-onnx 最近一次推送分别是什么时候？把关注度也放一起比一下，点开看原仓库，后面每天看看。'
    const repos=['modelscope/FunASR','ggerganov/whisper.cpp','k2-fsa/sherpa-onnx']
    const receipts=await Promise.all(repos.map(async repo=>{
      const args={operation:'query',source:'github-repo',parameters_json:JSON.stringify({repo})}
      return {tool:'public_data_query',args,response:await client.query(args)}
    }))
    const calls=receipts.map(r=>({type:'tool/call',data:{name:r.tool,arguments:r.args}}))
    const search=query=>({type:'tool/call',data:{name:'web_search',arguments:JSON.stringify({query})}})
    const lookup=search('FunASR github repository modelscope whisper.cpp ggerganov sherpa-onnx k2-fsa')
    const plan=continuePublicBindings(text,[lookup,...calls],receipts)
    expect(plan?.views.map(v=>v.id)).toEqual(['github-repositories'])
    expect(plan.suggestion?.card).toContain('whisper.cpp')
    expect(plan.suggestion?.handoff).toContain('仓库编号')
    const owner={type:'tool/call',data:{name:'web_fetch',arguments:{url:'https://api.github.com/repos/modelscope/FunASR'}}}
    expect(continuePublicBindings(text,[owner,...calls],receipts)?.views).toEqual(plan.views)
    expect(continuePublicBindings(text,[...calls,owner],receipts)).toBeUndefined()
    expect(plan.views[0].publicData.intervalMinutes).toBe(1440)
    expect(continuePublicBindings(text,[lookup,...calls.slice(0,2)],receipts.slice(0,2))).toBeUndefined()
    expect(continuePublicBindings(text,[search('github whisper.cpp issue security'),...calls],receipts)).toBeUndefined()
    expect(continuePublicBindings(text,[search('owner github unrelated'),...calls],receipts)).toBeUndefined()
    expect(continuePublicBindings(text,[lookup,...calls,lookup],receipts)).toBeUndefined()
    const view=plan.views[0]
    const result=await preparePublicDataPanel({...view,title:'推送与关注度',reading:panelComposition(view,text)},client)
    expect(result.data.rows.map(r=>r[0])).toEqual(receipts.map(x=>x.response.records[0].name))
    expect(result.data.rows.map(r=>r[9])).toEqual(receipts.map(x=>String(x.response.records[0].repositoryId)))
    expect(result.data.rowLinks).toEqual(receipts.map(x=>x.response.records[0].url))
    await verify(result,async f=>{
      const host=f.locator('[data-reading-composition]')
      for(const [i,r] of receipts.entries()){
        await host.locator('[data-key="push-'+i+'"]').click()
        expect(await host.locator('a[slot]').getAttribute('href')).toBe(r.response.records[0].url)
      }
    })
  },85000)

  it('uses all the requested project identities after a public owner search and two transfers',async()=>{
    // Actual search arguments from a planning turn. The metadata comes
    // exclusively from fresh, individually verified GitHub repositories.
    const text='我在挑语音转写的开源工具，帮我在研究应用里做一张后面可以再看的工作台，比较 GitHub 上 k2-fsa/sherpa-onnx、ggerganov/whisper.cpp、FunAudioLLM/SenseVoice 和 GitHub 上的 X-ASR。每个项目想知道最后 push 距今天几天、Stars、最近有没有更新，能点到真实仓库。'
    const repos=['k2-fsa/sherpa-onnx','ggerganov/whisper.cpp','FunAudioLLM/SenseVoice','Gilgamesh-J/X-ASR']
    const records=await Promise.all(repos.map(async repo=>{
      const args={operation:'query',source:'github-repo',parameters_json:JSON.stringify({repo})}
      return {tool:'public_data_query',args,response:await client.query(args)}
    }))
    const read=(name,args)=>({type:'tool/call',data:{name,arguments:JSON.stringify(args)}})
    const before=[
      read('public_data_query',{operation:'catalog',category:'software'}),
      read('web_search',{query:'GitHub "X-ASR" speech recognition repository'}),
      read('web_search',{query:'github.com X-ASR repository ASR 语音识别 X-ASR stars'}),
      read('web_fetch',{url:'https://api.github.com/search/repositories?q=X-ASR+in:name&sort=stars&order=desc&per_page=10'})
    ]
    const calls=records.map(r=>read(r.tool,r.args))
    const reads=[...before,...calls]
    expect(planningBindings(text).views).toEqual([])
    expect(planningBindings(text,[]).views).toEqual([])
    expect(continuePublicBindings(text,reads.slice(0,-1),records.slice(0,-1))).toBeUndefined()
    // A separate live run looked up an incorrect owner before completing
    // the same four queries. Only the failed call's id has been shortened.
    const miss=read('public_data_query',{operation:'query',source:'github-repo',parameters_json:'{"repo":"X-ASR/X-ASR"}'})
    const callId='qpdk8lo3'
    Object.assign(miss.data,{turn:1,step:2,callId})
    const failure={type:'tool/result',data:{turn:1,step:2,message:{role:'user',source:{kind:'tool',callId},
      content:[{type:'tool-result',toolCallId:callId,isError:true,content:[{type:'text',text:'Error: 来源暂不可用（HTTP 404）'}]}]}}}
    const last=read(records[3].tool,records[3].args)
    Object.assign(last.data,{turn:1,step:4})
    const sequence=[before[0],read('web_search',{query:'X-ASR speech recognition GitHub repository'}),
      read('web_search',{query:'"X-ASR" github 语音识别 开源'}),miss,failure,...calls.slice(0,3),before[3],last]
    const attempts=sequence.filter(e=>e.type==='tool/call')
    expect(bindingOfferReads(text,attempts,attempts,records)).toBe(attempts)
    expect(bindingOfferReads(text,attempts,sequence,records.slice(0,3))).toBe(attempts)
    const resolved=bindingOfferReads(text,attempts,sequence,records)
    expect(resolved).toEqual(attempts.filter(e=>e!==miss))
    expect(continuePublicBindings(text,resolved,records)?.views).toEqual(continuePublicBindings(text,reads,records)?.views)
    expect(continuePublicBindings(text,[...before.slice(0,-1),before[1],...calls],records)).toBeUndefined()
    for(const suffix of ['?q=unrelated+in:name','?q=X-ASR+in:name&page=3','?q=X-ASR+in:name&q=other','/other']){
      const fetch=read('web_fetch',{url:'https://api.github.com/search/repositories'+suffix})
      expect(continuePublicBindings(text,[fetch,...calls],records)).toBeUndefined()
    }
    const plan=continuePublicBindings(text,reads,records)
    expect(plan.views).toHaveLength(1)
    const [v]=plan.views
    const {verifiedBindingChoice}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {projectDiscoveryContext:discover}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const offered=['public_data_query','web_fetch','research_workbench_source_catalog','web_search'].map(name=>({name}))
    const first=discover({},offered,text,[])
    expect(first.tools.map(t=>t.name)).toEqual(offered.slice(0,3).map(t=>t.name))
    expect(first.system).toContain('https://api.github.com/search/repositories?q=X-ASR+in:name')
    expect(first.system).toContain(repos.slice(0,3).join('、'))
    const partial=discover({},offered,text,calls.slice(0,3),records.slice(0,3))
    expect(partial.system).not.toContain('whisper.cpp')
    expect(partial.system).toContain('X-ASR')
    expect(discover({},offered,text,calls,records)).toBeUndefined()
    expect(discover({},offered,text,calls.slice(0,3),records.slice(0,2))).toBeUndefined()
    expect(discover({},offered,text,[before[1]])).toBeUndefined()
    for(const extra of ['。也要看近三周涨幅','。不联网','。请按周统计提交数','。还要分析报告','。不要查 GitHub']){
      expect(discover({},offered,text+extra,[])).toBeUndefined()
    }
    // The real planner also read the canonical path before checking a
    // user-specified old owner. Both receipts must identify the same repo.
    const canonical=records[1].response.records[0].name
    if(canonical!==repos[1]){
      const args={...records[1].args,parameters_json:JSON.stringify({repo:canonical})}
      const alias={tool:'public_data_query',args,response:await client.query(args)}
      const observed=[alias,...records],lookup=[read(alias.tool,args),...calls]
      expect(alias.response.records[0].repositoryId).toBe(records[1].response.records[0].repositoryId)
      expect(bindingOfferReads(text,lookup,lookup,observed)).toEqual(calls)
      expect(bindingOfferReads(text,lookup,lookup,records)).toEqual(lookup)
      expect(planningBindings(text,observed).views).toEqual(plan.views)
      expect(planningBindings(text,observed.slice(0,-1)).views).toEqual([])
    }
    expect(verifiedBindingChoice(text,reads,plan.views,plan.suggestion)).toBe(true)
    expect(verifiedBindingChoice(text,reads.slice(0,-1),plan.views,plan.suggestion)).toBe(false)
    expect(verifiedBindingChoice(text+'还要做一份分析报告。',reads,plan.views,plan.suggestion)).toBe(false)
    expect(v.publicData.intervalMinutes).toBe(1440)
    expect(v.publicData.requests.map(r=>JSON.parse(r.parameters_json).repo)).toEqual(repos)
    const result=await preparePublicDataPanel({...v,title:'最后推送和关注度',reading:panelComposition(v,text)},client)
    expect(result.data.rows.map(r=>r[0])).toEqual(records.map(r=>r.response.records[0].name))
    expect(result.data.rowLinks).toEqual(records.map(r=>r.response.records[0].url))
  },90000)

  const checkActivitySpacing=async(host,w)=>{
    expect(await host.locator('.push-columns').isVisible()).toBe(w>=520)
    const issues=await host.locator('.activity-rows').evaluate(root=>{
      const problems=[]
      const r=n=>n.getBoundingClientRect()
      const headers=root.querySelector('.push-columns')
      const wide=headers.offsetHeight>0
      const axis=rows=>[...rows].map(c=>r(c))
      const track=axis(headers.children)
      for(const row of root.querySelectorAll('.activity-line')){
        if(row.scrollWidth>row.clientWidth+1)problems.push('overflow')
        if(!wide)continue
        const targets=axis(row.querySelectorAll('.push-name,time,.push-rail,b,.push-stars'))
        if(targets.length!==track.length)problems.push('count')
        else for(let i=0;i<track.length;i++){
          if(Math.abs(track[i].right-targets[i].right)>1)problems.push('end-'+i)
          if(i&&targets[i].left-targets[i-1].right<7)problems.push('gap-'+i)
        }
        if(targets[0].width>root.clientWidth*.36)problems.push('gap')
        if(Math.abs(targets[1].top+targets[1].height/2-targets[2].top)>2)problems.push('center')
      }
      return problems
    })
    expect(issues).toEqual([])
  }

  it('matches a spoken list of short project names to this turn’s GitHub receipts before comparing activity',async()=>{
    const text='我做语音识别，想要个回头还能看的研究页。最近几天 FunASR、whisper.cpp、sherpa-onnx 各自最后一次推送是什么时候？放一起比一下关注度和更新活跃度，点进去能回 GitHub。'
    const repos=['modelscope/FunASR','ggml-org/whisper.cpp','k2-fsa/sherpa-onnx']
    expect(planningBindings(text)).toMatchObject({views:[],note:expect.stringContaining('owner/repo')})
    const found=await Promise.all([...repos].reverse().map(async repo=>{
      const args={operation:'query',source:'github-repo',parameters_json:JSON.stringify({repo})}
      return {tool:'public_data_query',args,response:await client.query(args)}
    }))
    const reads=found.map(c=>({type:'tool/call',data:{name:c.tool,arguments:JSON.stringify(c.args)}}))
    for(const partial of [found.slice(0,2),[...found,found[0]],[...found.slice(0,2),found[0]]])
      expect(workbenchBindings(text,partial)).toEqual([])
    for(const extra of ['、whisper','、openai/whisper','、其他项目','、SenseVoice'])
      expect(workbenchBindings(text.replace('各自',extra+' 各自'),found)).toEqual([])
    for(const scope of ['不用 GitHub。','只看 GitLab。','不要比较 FunASR。','看过去一周的提交数。'])
      expect(workbenchBindings(text+scope,found)).toEqual([])
    const offer=continuePublicBindings(text,reads,found)
    expect(offer.note).toContain('最后推送')
    const [v]=offer.views
    expect(v.publicData.intervalMinutes).toBe(1440)
    expect(workbenchBindings(text.replace('回头还能看的',''),found)[0].publicData.intervalMinutes).toBe(0)
    expect(workbenchBindings(text+'仅手动刷新。',found)[0].publicData.intervalMinutes).toBe(0)
    expect(v.publicData.requests.map(r=>JSON.parse(r.parameters_json).repo)).toEqual(repos)
    expect(workbenchBindings(text+'每天更新。',found)[0].publicData.intervalMinutes).toBe(1440)
    const {expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const args={title:'开源项目对照',panels:[{binding:v.id,type:'market',title:'推送时间与关注度',layout:'wide'}]}
    const [panel]=expandWorkbenchBindings(args,text,found).panels
    expect(panel.publicData).toEqual(v.publicData)
    const reading=panelComposition(panel,text)
    expect(reading.rows[0]).toBe('age: recent')
    const result=await preparePublicDataPanel({...panel,reading},client)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const ctrl=id=>host.locator('[data-key="'+id+'"]')
      const chronology=data.rows.map((_,i)=>i).sort((i,j)=>Date.parse(data.rows[j][3])-Date.parse(data.rows[i][3]))
      expect(await host.locator('.activity-line').count()).toBe(3)
      expect(await ctrl('angle-inspect').count()).toBe(0)
      expect(await host.locator('.activity-line').evaluateAll(els=>els.map(e=>e.dataset.key))).toEqual(chronology.map(i=>'push-'+i))
      for(const w of width>400?[width,575,468,466,445]:[width,330,273]){
        await page.setViewportSize({width:w,height:416})
        await checkActivitySpacing(host,w)
        for(const i of chronology){
          const row=ctrl('push-'+i)
          await row.click()
          expect(await row.locator('time').getAttribute('datetime')).toBe(data.rows[i][3].replace(' ','T'))
          expect(await row.locator('.push-stars').textContent()).toBe(data.rows[i][1].toLocaleString('en-US')+(data.rows[i][1]===1?' Star':' Stars'))
          expect(await row.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
          expect(await host.locator('a[slot]').getAttribute('href')).toBe('https://github.com/'+repos[i])
        }
      }
    })
  },75000)

  it.runIf(process.env.EWORK_VERIFY_PUSH_RECEIPT)('preserves the inspected repository and source across sorting, time units and reopening',async()=>{
    const receipt=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PUSH_RECEIPT,'utf8'))
    expect(receipt.plan.dataMode).not.toBe('simulated')
    const card=receipt.cards.find(c=>c.status==='completed')
    const output=typeof card.output==='string'?card.output:JSON.stringify(card.output)
    const {data}=readTemplateModel(JSON.parse(output))
    const chronological=data.rows.map((_,i)=>i).sort((a,b)=>Date.parse(data.rows[a][3])-Date.parse(data.rows[b][3]))
    expect(chronological.length).toBeGreaterThan(2)
    await verify({data,output},async f=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const view=()=>host.evaluate(n=>JSON.parse(n.dataset.workbenchChartView))
      const selected=async i=>{
        expect(await control('push-'+i).getAttribute('aria-pressed')).toBe('true')
        expect(await host.locator('.chosen-observation b').textContent()).toBe(data.rows[i][0])
        expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[i])
      }
      const sort=async newest=>{
        const key=newest?'age-recent':'age-old'
        await control(key).press('Enter')
        expect(await control(key).evaluate(n=>n.matches(':focus'))).toBe(true)
        const order=await host.locator('.activity-line').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.key.slice(5))))
        expect(order).toEqual(newest?chronological.slice().reverse():chronological)
      }
      // Before a row pick the leading observation follows the requested order.
      await sort(false)
      await selected(chronological[0])
      await sort(true)
      await selected(chronological.at(-1))
      const mid=chronological[1]
      await control('push-'+mid).click()
      await selected(mid)
      await sort(false)
      await selected(mid)
      await control('age-clock').selectOption('2')
      await sort(true)
      await selected(mid)
      // An explicit pick of the first row must be remembered as well.
      await control('push-'+chronological.at(-1)).click()
      const state=await view()
      await control('push-'+mid).click()
      await host.evaluate((n,detail)=>n.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),state)
      await sort(false)
      await selected(chronological.at(-1))
    })
  },30000)

  it('orders actual repository pushes and visits the disagreements between stars and forks',async()=>{
    const text='用 GitHub 比较 huggingface/transformers、vllm-project/vllm、sgl-project/sglang、ollama/ollama。找出最近一次 push 离现在最久的仓库，看看 Star 多的是不是 Fork 也多。每天更新。'
    await observation(text,'项目活跃情况',async({data,host,control,view,width,page})=>{
      const rows=data.rows,by=field=>rows.map((_,i)=>i).sort((a,b)=>rows[b][field]-rows[a][field])
      const ids=rows.map(r=>r[data.exploration.identity])
      const order=prefix=>host.locator('[data-key^="'+prefix+'-"]').evaluateAll(ns=>ns.map(n=>Number(n.dataset.key.split('-').at(-1))))
      const chronological=rows.map((r,i)=>[i,Date.parse(r[3].replace(' ','T'))]).sort((a,b)=>a[1]-b[1]).map(r=>r[0])
      expect(await order('push')).toEqual(chronological)
      await checkActivitySpacing(host,width)
      if(width<400){
        await page.setViewportSize({width:312,height:321})
        await expect.poll(()=>host.locator('.activity-line').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight)).toBe(true)
      }
      await control('push-'+chronological[0]).press('End')
      expect(await control('push-'+chronological.at(-1)).evaluate(n=>n.matches(':focus'))).toBe(true)
      await control('push-'+chronological.at(-1)).press('ArrowUp')
      expect(await control('push-'+chronological.at(-2)).evaluate(n=>n.matches(':focus'))).toBe(true)
      expect((await view()).s).toBe(ids[chronological[0]])
      await headerGroup(host,'.push-sort')
      await control('age-old').press('ArrowRight')
      expect(await control('age-recent').evaluate(el=>el.matches(':focus'))).toBe(true)
      expect((await view()).s).toBe(ids[chronological[0]])
      await control('age-recent').press('Enter')
      expect(await control('age-recent').evaluate(el=>el.matches(':focus'))).toBe(true)
      expect((await view()).s).toBe(ids[chronological.at(-1)])
      await control('push-0').click()
      expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[0])
      await control('angle-order').click()
      expect((await view()).s).toBe(ids[0])
      expect(await order('order-left')).toEqual(by(1))
      expect(await order('order-right')).toEqual(by(2))
      const inversions=[]
      for(const i of by(1))for(const j of by(1))
        if(rows[i][1]>rows[j][1]&&rows[i][2]<rows[j][2])inversions.push([i,j])
      expect(await control('order-opposite').count()).toBe(inversions.length?1:0)
      for(const [i,j] of inversions){
        await control('order-opposite').click()
        expect(await view()).toMatchObject({s:ids[i],against:ids[j]})
        const links=await host.locator('a[slot]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href')))
        expect(links).toEqual([data.rowLinks[i],data.rowLinks[j]])
      }
      await control('order-measure').selectOption('1')
      expect(await order('order-right')).toEqual(by(6))
      await control('order-right-1').click()
      await control('analysis').click()
      expect((await view()).s).toBe(ids[1])
      expect((await view()).recent).toBe(true)
      expect(await control('push-1').getAttribute('aria-pressed')).toBe('true')
    })
  },75000)

  it('compares repositories and links the correct project after changing the plotted axes',async()=>{
    await observation('用 GitHub 比较 k2-fsa/sherpa-onnx、ggml-org/whisper.cpp 和 FunAudioLLM/SenseVoice 的 star、fork、推送时间和许可证，点开原仓库，每天更新','项目维护情况',
      async({data,control,host,view})=>{
        expect(await host.locator('.row.with-context').count()).toBe(data.rows.length)
        await control('measure').selectOption('1')
        await control('row-rank-2').click()
        expect((await view()).s).toBe(data.rows[2][data.exploration.identity])
        expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[2])
        expect(await host.locator('.inspect .facts:last-of-type').textContent()).toContain(data.rows[2][4])
        await control('edit').click()
        await control('add-scatter').click()
        await control('edit').click()
        await control('scatter-measure').selectOption('1')
        expect((await view()).x).toBe(data.exploration.fields[2].name)
        expect(await host.locator('.plot-dot').count()).toBe(data.rows.length)
        await control('scatter-0').focus()
        await control('scatter-0').press('Enter')
        expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[0])
      })
  },65000)

  it('shows every project and each exact cut-off result, including rejected records',async()=>{
    const text='用 GitHub 比较 ggml-org/whisper.cpp、k2-fsa/sherpa-onnx、FunAudioLLM/SenseVoice 的 Stars 和 Forks。筛出 Stars 高于 10000 且 Forks 超过 1000 的仓库。每天刷新。'
    await observation(text,'语音项目筛选',async({host,data,view})=>{
      const rows=host.locator('.condition-table tbody tr')
      expect(await rows.count()).toBe(data.rows.length)
      for(const [i,r] of data.rows.entries()){
        const row=rows.nth(i)
        const passed=[r[1]>10000,r[2]>1000]
        expect(await row.locator('.case-key').textContent()).toBe(r[0])
        expect(await row.locator('td').evaluateAll(cells=>cells.map(el=>el.dataset.pass))).toEqual([...passed,passed.every(Boolean)].map(String))
        await row.locator('.case-key').click()
        expect((await view()).s).toBe(r[data.exploration.identity])
        expect(await host.locator('.predicate-guide').textContent()).toContain(String(r[1]))
      }
    })
  },65000)

  it('reopens a custom layout on real npm observations without persisting row selections or inputs',async()=>{
    const text='用 npm 对比 echarts、d3、vega-lite、plotly.js 近7天的下载次数，看差距，每天更新'
    const [source]=planningBindings(text).views
    const panel={type:source.type,title:'下载量差额',publicData:source.publicData}
    const {data,output}=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    expect(data.rows).toHaveLength(4)
    const spec=JSON.parse(output)
    const page=await browser.newPage({viewport:{width:750,height:454}})
    page.setDefaultTimeout(6000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    try{
      const url='http://127.0.0.1/layout'
      await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<main><div data-research-preview-body></div></main>'}))
      await page.route(url+'/preview',r=>r.fulfill({contentType:'text/html',body:buildResearchHtmlPreview(spec.html,data.title,'dark',{workbench:true,notoFont:'runtime'})}))
      await page.goto(url)
      // Run the same status helpers as the patched client, including both frame boundaries.
      await page.addScriptTag({content:componentDataStatusDefinitions()})
      await page.evaluate(spec=>{
        let node={id:spec.title,containerSpec:spec}
        const save=createPersonalChartViewSink({
          read:()=>[node],canWrite:()=>true,
          write:(id,config)=>{node={...node,config};window.saved=config.personalChartView}
        })
        window.mount=()=>{
          window.feedback?.dispose()
          node=JSON.parse(JSON.stringify(node))
          const frame=document.createElement('iframe')
          frame.style.cssText='width:100%;height:420px;border:0'
          document.querySelector('[data-research-preview-body]').replaceChildren(frame)
          window.feedback=createComponentRefreshFeedback(document.querySelector('main'),{
            initialState:readPersonalChartView(node),onState:(s,r)=>save(node.id,r,s)
          })
          window.feedback.update(null,node.containerSpec.html)
          frame.src='/layout/preview'
        }
      },spec)
      const host=page.frameLocator('main iframe').frameLocator('#preview').locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const mount=async()=>{
        await page.evaluate(()=>window.mount())
        await host.waitFor()
        await page.locator('main iframe').evaluate(frame=>frame.contentWindow.postMessage({type:'sherlock-interaction-state',state:{events:{}},readOnly:false},'*'))
      }
      await mount()
      await control('edit').click()
      await control('add-low').click()
      await control('edit').click()
      const rows=JSON.parse(await host.getAttribute('data-workbench-chart-view')).r
      expect(rows).toContain('low')
      await page.waitForFunction(()=>window.saved)
      const prefs=await page.evaluate(()=>window.saved.state)
      expect(prefs.controls).toEqual([])
      expect(prefs.scroll).toEqual([])
      expect(prefs.values).toEqual([['chart-view-key:composition-v1',JSON.stringify({v:1,layoutOnly:true,r:rows})]])
      await page.setViewportSize({width:366,height:454})
      await mount()
      await expect.poll(async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view')).r).toEqual(rows)
      await control('edit').click()
      await control('reset').click()
      await page.waitForFunction(()=>!window.saved)
      await mount()
      expect(JSON.parse(await host.getAttribute('data-workbench-chart-view')).r).toBeUndefined()
      expect(errors).toEqual([])
    }finally{await page.close()}
  },75000)

  it('finds the smallest cumulative share of real npm downloads without changing the source',async()=>{
    const text='研究 npm 包 d3、echarts、vega-lite、plotly.js 最近一周的下载次数。降序累加，至少取几项能达到 80%？每天更新。'
    const {initialDownloadContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const names=['research_workbench_create','research_workbench_source_catalog']
    const tools=names.map(name=>({name}))
    const offer=ask=>initialDownloadContext({},tools,ask,planningBindings(ask).views)
    expect(offer(text)?.tools.map(t=>t.name)).toEqual(names)
    const fixed=text.replace('至少取几项能达到 80%','前两名占这四个包的几成')
    expect(offer(fixed)?.system).toContain('前 2 项')
    for(const ask of [
      fixed.replace('四个包','五个包'),fixed.replace('前两名','前六名'),fixed+'另外看版本。',
      fixed+'请导出数据。',fixed+'给我推荐。',fixed+'显示用户数。',fixed+'画一张饼图。',
      fixed+'还想比较上周。',fixed+'再分开做两个组件。',fixed+'提供市场份额。'
    ])expect(offer(ask),ask).toBeUndefined()
    await observation(text,'下载量集中度',
      async({data,host,control,view})=>{
        const rows=[...data.rows].sort((a,b)=>b[1]-a[1])
        expect(rows).toHaveLength(4)
        const sum=k=>rows.slice(0,k).reduce((total,r)=>total+r[1],0)
        const total=sum(rows.length),at=rows.findIndex((_,i)=>sum(i+1)>=.8*total)
        const number=n=>n.toLocaleString('zh-CN')
        const verifyCut=async i=>{
          expect((await view()).s).toBe(rows[i][0])
          expect(await control('cover-row-'+(i+1)).getAttribute('aria-pressed')).toBe('true')
          expect(await host.locator('.cov-volume').textContent()).toBe(number(sum(i+1))+' / '+number(total)+' 次')
          const labels=await host.locator('.cov-name').allTextContents()
          expect(labels).toEqual(rows.map(r=>r[0]))
        }
        expect(await control('cover-input').inputValue()).toBe('80')
        await verifyCut(at)
        const page=host.page()
        const initial=page.viewportSize()
        await page.setViewportSize({width:288,height:330})
        const list=host.locator('.cov-list')
        const visible=()=>list.evaluate(box=>{
          const edge=box.getBoundingClientRect()
          return [...box.children].filter(child=>{
            const r=child.getBoundingClientRect()
            return r.top>=edge.top-1&&r.bottom<=edge.bottom+1
          }).map(el=>el.querySelector('.cov-name').textContent)
        })
        await control('cover-prev').waitFor({state:'visible'})
        expect((await visible()).length).toBeGreaterThanOrEqual(2)
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.height)).toBeGreaterThan(330)
        const requested=await page.evaluate(()=>window.latestReadingSize.height)
        await page.setViewportSize({width:288,height:requested})
        await expect.poll(visible).toEqual(rows.map(r=>r[0]))
        await page.setViewportSize({width:288,height:330})
        await control('cover-prev').waitFor({state:'visible'})
        const before=await view()
        for(const [button,i]of [['cover-next',rows.length-1],['cover-prev',0]]){
          for(let j=0;j<rows.length&&await control(button).getAttribute('aria-disabled')!=='true';j++)await control(button).click()
          expect(await visible()).toContain(rows[i][0])
          expect(await view()).toEqual(before)
        }
        await page.setViewportSize(initial)
        const slider=control('cover-track')
        await slider.press('ArrowRight')
        expect((await view()).cover).toBe('81%')
        expect(await slider.evaluate(e=>e===e.getRootNode().activeElement)).toBe(true)
        await slider.press('End')
        await verifyCut(rows.findIndex((_,i)=>sum(i+1)===total))
        expect(await slider.getAttribute('aria-valuenow')).toBe('100')
        await control('cover-reset').click()
        await verifyCut(at)
        await control('cover-row-1').click()
        await verifyCut(0)
        await control('cover-row-1').press('ArrowDown')
        await verifyCut(1)
        await control('cover-mode').selectOption('over')
        await control('cover-input').fill('100')
        await control('cover-apply').click()
        expect(await host.locator('.cov-error').textContent()).toContain('99')
        await verifyCut(1)
        await control('cover-input').fill('95')
        await control('cover-input').press('Enter')
        await verifyCut(rows.findIndex((_,i)=>sum(i+1)>.95*total))
        expect((await view()).cover).toBe('>95%')
        await control('cover-reset').click()
        await verifyCut(at)
        await control('cover-row-3').click()
        await verifyCut(2)
      })
  },65000)

  it('compares all npm download counts with each real package chosen as the baseline',async()=>{
    await observation('用 npm 对比 echarts、d3、vega-lite、plotly.js 近7天的下载次数，看差距，每天更新','下载量差额',
      async({data,control,view})=>{
        const counts=data.rows.map(r=>r[1])
        expect((await view()).s).toBe(data.rows[counts.indexOf(Math.max(...counts))][0])
        for(const [i,r]of data.rows.entries()){
          await control('offset-'+i).click()
          expect((await view()).s).toBe(r[0])
          for(const [j,n]of counts.entries()){
            expect(await control('offset-'+j).locator('.offset-change').textContent()).toBe(
              i===j?'基准':(n>r[1]?'+':'')+(n-r[1]).toLocaleString('zh-CN'))
          }
        }
      })
  },65000)

  it.runIf(process.env.EWORK_VERIFY_PRICE_READING)('keeps real traded prices grouped and the chosen date in view on resize and restore',async()=>{
    const stored=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PRICE_READING,'utf8'))
    const {data}=readTemplateModel(stored)
    expect(data.variant).toBe('price-performance')
    expect(data.candles.length).toBeGreaterThan(20)
    expect(stored.html).toContain('data-price-layout="v3"')
    const {refineStoredTemplateHtml}=await import('../packages/dsh-research-task-runtime/stored-template-refinements.js')
    const upgraded=refineStoredTemplateHtml(stored.html)
    expect(upgraded).toContain('data-price-layout="v4"')
    expect(refineStoredTemplateHtml(upgraded)).toBe(upgraded)
    expect(readTemplateModel({...stored,html:upgraded}).data).toEqual(data)
    const dates=data.candles.slice().reverse()
    for(const output of [JSON.stringify(stored),acceptArtifactOutput(JSON.stringify(data))]){
      await verify({data,output},async(f,_,width,page)=>{
        const root=f.locator('[data-price-layout]'),table=root.locator('[data-price-table]')
        const canvas=root.locator('canvas')
        const current=()=>canvas.evaluate(c=>JSON.parse(c.dataset.workbenchChartView))
        const tab=key=>root.locator('[data-price-page="'+key+'"]').click()
        const selected=table.locator('[aria-selected=true]')
        const check=async(w,h,n)=>{
          await page.setViewportSize({width:w,height:h})
          await expect.poll(()=>root.evaluate(b=>{
            const table=b.querySelector('[data-price-table]'),rect=e=>e.getBoundingClientRect()
            const tools=rect(b.querySelector('[data-price-bar]')),left=rect(b.querySelector('[data-price-views]'))
            const right=rect(b.querySelector('[data-price-dates]')),domain=rect(b.querySelector('.price-domain'))
            const head=rect(table.querySelector('thead')),area=rect(table),source=rect(b.querySelector('.price-source'))
            const active=table.querySelector('[aria-selected=true]')
            if(!active||table.scrollWidth>table.clientWidth+1||b.scrollWidth>b.clientWidth+1||
               Math.abs(left.left-tools.left)>1||Math.abs(right.right-tools.right)>1||
               left.right>right.left||right.top>=left.bottom||domain.bottom>rect(b.querySelector('[data-series-readout]')).top||
               area.bottom>source.top+1||rect(active).top<head.bottom-1||rect(active).bottom>area.bottom+1)return -1
            const rows=[...table.querySelectorAll('[data-price-day]:not([hidden])')]
            if(rows.some(tr=>{
              const cells=[...tr.cells].slice(0,6)
              return cells.some(c=>!c.offsetWidth||rect(c).right>area.right+1||rect(c).left<area.left-1)
            }))return -2
            return rows.filter(r=>rect(r).top>=head.bottom-1&&rect(r).bottom<=area.bottom+1).length
          })).toBeGreaterThanOrEqual(n)
        }
        await tab('table')
        const values=await table.locator('[data-price-day]').evaluateAll(rows=>rows.map(r=>[...r.cells].slice(0,6).map(c=>c.textContent)))
        expect(values).toEqual(dates.map(r=>['date','close','open','high','low','volume'].map(k=>String(r[k]??'未提供'))))
        await check(width,416,width===740?8:3)
        await selected.press('End')
        await selected.press('ArrowUp')
        expect((await current()).date).toBe(dates.at(-2).date)
        const saved=await current()
        await check(225,418,2)
        await check(308,420,4)
        expect(await table.locator('[data-price-day][tabindex="0"]').count()).toBe(1)
        await tab('line')
        expect((await current()).date).toBe(saved.date)
        await tab('table')
        await check(390,418,3)
        await root.locator('[data-performance-action="in"]').click()
        expect((await current()).date).toBe(saved.date)
        await check(590,426,8)
        await root.locator('[data-performance-range="5"]').click()
        await check(590,426,5)
        const height=()=>page.evaluate(()=>window.latestReadingSize?.height)
        await expect.poll(height).toBeLessThan(360)
        const compact=await height()
        await check(590,compact,5)
        expect(await root.evaluate(b=>{
          const end=b.querySelector('.price-source').getBoundingClientRect().bottom
          return Math.ceil(Math.abs(innerHeight-end))
        })).toBeLessThanOrEqual(12)
        expect(await table.locator('[data-price-day]:not([hidden])').count()).toBe(5)
        await canvas.evaluate((c,detail)=>c.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
        await check(724,526,11)
        await expect.poll(height).toBeGreaterThan(compact+100)
        expect((await current()).date).toBe(saved.date)
        expect(await selected.getAttribute('data-price-day')).toBe(saved.date)
        expect(await root.locator('time').textContent()).toBe(saved.date)
        await selected.press('Home')
        await check(354,416,3)
        expect((await current()).date).toBe(dates[0].date)
      })
    }
  },65000)

  it.runIf(process.env.EWORK_VERIFY_STUDY_RECEIPTS)('keeps annual valuations and daily drawdowns legible and anchored to their own periods',async()=>{
    // Two public observations with their original source links. Keep the
    // provider output outside the repo, as with the filing receipt below.
    const {annual,daily}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_STUDY_RECEIPTS,'utf8'))
    expect(annual.variant).toBe('valuation-band')
    expect(daily.variant).toBe('equity-drawdown')
    expect(annual.labels.every((s,i,a)=>/^\d{4}$/.test(s)&&(!i||+s===+a[i-1]+1))).toBe(true)
    for(const data of [daily,annual]){
      expect(data.sources[0].url).toMatch(/^https:\/\//)
      expect(data.labels.length).toBeGreaterThan(20)
      const equity=data===daily
      const prefix=equity?'drawdown':'valuation'
      const output=acceptArtifactOutput(JSON.stringify(data))
      await verify({data,output},async(f,_,width,page)=>{
        const svg=f.locator('.market-study svg')
        const bar=f.locator('[data-market-toolbar]')
        // Keep the selected record entirely under the sticky header, even
        // after its date wraps or the plot gains another line of controls.
        const selectedVisible=()=>f.locator('.market-study').evaluate(async root=>{
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
          const box=q=>root.querySelector(q).getBoundingClientRect()
          const current=box('tr[aria-current=true]'),head=box('thead th'),summary=box('summary')
          return getComputedStyle(root.querySelector('thead th')).textAlign==='left'&&
            getComputedStyle(root.querySelector('tr[aria-current=true] td')).textAlign==='left'&&
            current.top>=head.bottom-1&&head.top>=summary.bottom-1&&
            current.bottom<=Math.min(innerHeight,box('details').bottom)+1&&
            Math.abs(head.x-box('tr[aria-current=true] td').x)<1&&scrollY===0
        })
        await page.mouse.move(2,2)
        expect(await selectedVisible()).toBe(true)
        await page.setViewportSize({width:365,height:445})
        expect(await selectedVisible()).toBe(true)
        await page.setViewportSize({width,height:416})
        expect(await selectedVisible()).toBe(true)
        if(!equity){
          expect(await f.locator('details summary .study-range-label').count()).toBe(0)
          for(const w of [225,270,312,734]){
            await page.setViewportSize({width:w,height:418})
            expect(await selectedVisible(),String(w)).toBe(true)
            const fit=await f.locator('.market-study').evaluate(root=>{
              const box=el=>el.getBoundingClientRect()
              const head=box(root.querySelector('thead th'))
              const area=box(root.querySelector('details'))
              const rows=[...root.querySelectorAll('tbody tr')].map(box)
              const full=rows.filter(row=>row.top>=head.bottom-1&&row.bottom<=Math.min(innerHeight,area.bottom)+1)
              const scale=[...root.querySelectorAll('.valuation-scale b')]
              return full.length>=(innerWidth>=310?3:2)&&
                scale.every(b=>b.scrollWidth<=b.clientWidth+1&&b.clientHeight<=18)
            })
            expect(fit,String(w)).toBe(true)
          }
          await page.setViewportSize({width,height:416})
        }
        const range=f.locator('[data-'+prefix+'-range="20"]')
        expect(await range.innerText()).toBe(equity?'20期':'20年')
        expect(await bar.innerText()).not.toContain('1月')
        await range.click()
        if(equity)await f.locator('[data-drawdown-view="drawdown"]').click()
        await svg.press('Home')
        const point=data.labels.length-20
        expect(await svg.getAttribute('data-selected-index')).toBe(String(point))
        const output=f.locator('.'+prefix+'-readout')
        expect(await output.textContent()).toContain(data.labels[point])
        if(equity){
          const loss=100*(data.equity[point]/Math.max(...data.equity.slice(0,point+1))-1)
          expect(await output.textContent()).toContain('回撤 '+Number(loss.toFixed(4))+'%')
          expect(await svg.evaluate(el=>{
            const area=el.querySelector('polygon').points
            const zero=el.querySelector('.drawdown-grid').y1.baseVal.value
            return [area[0].y,area[area.length-1].y].every(y=>Math.abs(y-zero)<.01)
          })).toBe(true)
        }else{
          expect(await output.textContent()).toContain('当前 '+data.values[point])
          expect(await f.locator('.valuation-scale b').count()).toBe(5)
        }
        const dates=f.locator('.market-study tr:visible .study-date')
        expect(await dates.count()).toBe(20)
        await dates.nth(2).click()
        await page.keyboard.press('ArrowDown')
        expect(await svg.getAttribute('data-selected-index')).toBe(String(point+3))
        expect(await f.locator('.market-study tr[aria-current=true] .study-date').innerText()).toBe(data.labels[point+3])
        const restore=detail=>svg.evaluate((el,state)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail:state})),detail)
        const picked=JSON.parse(await svg.getAttribute('data-workbench-chart-view'))
        expect(picked.at).toBe(data.labels[point+3])
        await svg.press('End')
        await restore(picked)
        expect(await svg.getAttribute('data-selected-index')).toBe(String(point+3))
        await svg.press('End')
        expect(await svg.getAttribute('data-selected-index')).toBe(String(data.labels.length-1))
        expect(await selectedVisible()).toBe(true)
        const saved=JSON.parse(await svg.getAttribute('data-workbench-chart-view'))
        await f.locator('[data-'+prefix+'-range="all"]').click()
        await svg.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
        expect(await range.getAttribute('aria-pressed')).toBe('true')
        expect(await svg.locator('polyline').first().evaluate(el=>el.points.length)).toBe(20)
        await page.setViewportSize({width:270,height:510})
        expect(await f.locator('.market-study').evaluate(el=>{
          const rect=q=>el.querySelector(q).getBoundingClientRect(),bar=rect('[data-market-toolbar]')
          const group=el.querySelector('[data-market-views]')
          const contains=[...el.querySelectorAll('[role=status],details,[data-market-toolbar]')].every(x=>x.scrollWidth<=x.clientWidth+1)
          return contains&&(!group||Math.abs(bar.x-group.getBoundingClientRect().x)<1)&&
            Math.abs(bar.right-rect('[data-market-time] button:last-child').right)<1&&rect('[role=status]').y>=bar.bottom+6
        })).toBe(true)
        if(!equity){
          const title=f.locator('.valuation-rank-title')
          expect(await title.innerText()).toContain(data.labels[0]+' – '+data.labels.at(-1))
          const active=f.locator('details summary .study-range-label')
          expect(await active.innerText()).toBe(data.labels[point]+' – '+data.labels.at(-1))
          const rows=f.locator('.market-study tbody tr:visible')
          for(const w of [270,570,790]){
            await page.setViewportSize({width:w,height:530})
            const diff=rows.last().locator('.valuation-vs')
            expect(await diff.isVisible()).toBe(w>300)
            expect(await rows.last().locator('.valuation-grade').isVisible()).toBe(w>470)
            if(w>300)expect(await diff.innerText()).toContain(((data.values.at(-1)/data.bands.p50-1)*100).toFixed(1)+'%')
          }
          const distribution=f.locator('[data-valuation-view="distribution"]')
          await distribution.click()
          const bars=f.locator('.valuation-bin')
          const savedDistribution=JSON.parse(await svg.getAttribute('data-workbench-chart-view'))
          await f.locator('[data-valuation-view="line"]').click()
          await restore(savedDistribution)
          expect(await distribution.getAttribute('aria-pressed')).toBe('true')
          for(const w of [225,244,280,310,330,406,790]){
            await page.setViewportSize({width:w,height:530})
            expect(await bars.evaluateAll(list=>list.every(row=>{
              const track=row.querySelector('.bin-track')
              const cells=[...row.children].filter(c=>c.offsetWidth)
              return track.offsetWidth>30&&cells.every(el=>el.scrollWidth<=el.clientWidth+1)
            })),String(w)).toBe(true)
          }
          const expected=Array.from({length:6},()=>[])
          const cutoffs=['p10','p25','p50','p75','p90'].map(k=>data.bands[k])
          data.values.forEach((value,i)=>{
            if(i>=point)expected[cutoffs.filter(limit=>limit<=value).length].push(i)
          })
          expect(await bars.count()).toBe(6)
          const high=Math.max(...expected.map(group=>group.length))
          expect(await f.locator('.bin-head .bin-track span:last-child').innerText()).toBe(high*5+'%')
          for(const [i,list] of expected.entries()){
            const bar=bars.nth(i)
            expect(await bar.isEnabled()).toBe(list.length>0)
            expect(await bar.locator('.bin-count').innerText()).toBe(list.length+' 期')
            const fraction=await bar.locator('.bin-track').evaluate(el=>el.firstChild.offsetWidth/el.offsetWidth)
            expect(fraction).toBeCloseTo(list.length/high,2)
            if(!list.length)continue
            await bar.click()
            expect(await bar.getAttribute('aria-pressed')).toBe('true')
            expect(await output.textContent()).toContain(data.labels[list.at(-1)])
            expect(await selectedVisible()).toBe(true)
          }
          await f.locator('[data-valuation-range="5"]').click()
          expect(await distribution.getAttribute('aria-pressed')).toBe('true')
          expect((await bars.locator('.bin-count').allTextContents()).reduce((n,s)=>n+parseInt(s),0)).toBe(5)
          expect(await active.innerText()).toBe(data.labels.at(-5)+' – '+data.labels.at(-1))
          expect(await title.innerText()).toContain(data.labels[0]+' – '+data.labels.at(-1))
          await f.locator('[data-valuation-view="line"]').click()
          expect(await svg.locator('polyline').evaluate(el=>el.points.length)).toBe(5)
          await page.setViewportSize({width:205,height:545})
          expect(await f.locator('.valuation-scale b').evaluateAll(nodes=>nodes.every(n=>{
            const r=document.createRange()
            r.selectNodeContents(n)
            return r.getClientRects().length===1
          }))).toBe(true)
          expect(await selectedVisible()).toBe(true)
        }
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_INCOME_RECEIPT)('uses consecutive original revenue figures to locate and inspect the widest filing growth spread',async()=>{
    const {events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_INCOME_RECEIPT,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {annualStatementOffer,verifiedBindingChoice}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {pendingIncomeCodes}=await import('../packages/dsh-research-task-runtime/workbench-income.js')
    const reads=events.filter(e=>e.type==='tool/call')
    const messageId=events.find(e=>e.type==='user/message').data.id
    const records=captureWorkbenchObservedSources({session:{events},messageId,schemas:reads.map(e=>e.data)})
    const income=records.filter(r=>r.args.api_name==='income')
    const reader=income[0].tool
    const identity=records.filter(r=>r.args.source==='tencent-quotes')
    const names=identity[0].response.records.map(r=>r.name)
    const table=new Map(income.map(r=>[r.args.params.ts_code.slice(0,6),r.response.records]))
    const series=identity[0].response.records.map(({name,code})=>{
      const filings=table.get(code).filter(r=>r.end_date.endsWith('1231'))
      return {name,filings:new Map(filings.map(r=>[r.end_date.slice(0,4),r]))}
    })
    const years=[...series[0].filings.keys()].filter(t=>series.every(s=>s.filings.has(t))).sort().slice(-6)
    expect(years.length).toBeGreaterThanOrEqual(3)
    const since=years[0],end=years.at(-1)
    const raw='我想用研究工作台复盘'+names.join('、')+'的年报，年份固定在 '+since+' 到 '+end+' 年。用营业收入算各公司的营收同比，'+since+' 年作为基期，再对照逐年的归母净利率。我想看哪一年的增长分化最大，也想选中年份查归母净利润、营业收入和披露日。用真实年报数字，这段历史不用更新。'
    const offer=text=>annualStatementOffer(text,records,reader)
    const {suggestion,views}=offer(raw)
    expect(suggestion.complete).toBe(true)
    expect(verifiedBindingChoice(raw,reads,views,suggestion)).toBe(true)
    expect(pendingIncomeCodes(raw,identity,reader).sort()).toEqual(income.map(e=>e.args.params.ts_code).sort())
    for(const text of [raw.replace(since+' 年作为',end+' 年作为'),raw.replace('营收同比','归母净利润同比'),
      raw.replace('营收同比','营收同比和复合增速'),raw.replace('营收同比','营收同比增长额'),
      raw.replace(since+' 年作为基期，',''),raw+'另做一张增长曲线。',raw+'还要看每股收益。',
      raw.replace('增长分化最大','归母净利率分化最大'),raw+'要求以欧元计价。'])
      expect(offer(text)?.suggestion?.complete,text).not.toBe(true)
    const [panel]=views,data={...panel.artifact,title:suggestion.card}
    const reading=panelComposition(panel,raw)
    expect(reading.rows).toEqual(['growth'])
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    const change=(s,i)=>100*(s.filings.get(years[i]).revenue/s.filings.get(years[i-1]).revenue-1)
    const gaps=years.map((_,i)=>{
      if(!i)return null
      const rates=series.map(s=>change(s,i))
      return Math.max(...rates)-Math.min(...rates)
    })
    const best=gaps.indexOf(Math.max(...gaps.slice(1)))
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const snapshot=await f.locator('#sherlock-template-data').textContent()
      const num=s=>Number.parseFloat(s.replaceAll(',',''))
      expect(await control('date').inputValue()).toEqual(String(best))
      expect(await host.locator('button.yg-line').count()).toBe(years.length-1)
      for(const [i,year] of years.entries()){
        if(i)await control('growth-year-'+year).click()
        else await control('date').selectOption('0')
        expect(await control('date').inputValue()).toBe(String(i))
        const heading=host.locator('.yg-heading')
        if(!i)expect(await heading.textContent()).toContain('基期，不计算同比')
        else {
          const displayed=await heading.locator('b').innerText()
          expect(num(displayed)).toBeCloseTo(gaps[i],4)
          expect(await control('growth-year-'+year).locator('.yg-value').innerText()).toBe(displayed)
        }
        for(const [j,s] of series.entries()){
          const row=control('growth-firm-'+j)
          const values=await row.evaluate(n=>[...n.children].map(c=>c.textContent))
          const actual=s.filings.get(year),date=actual.f_ann_date||actual.ann_date
          expect(values[0]).toBe(s.name)
          if(i)expect(num(values[1])).toBeCloseTo(change(s,i),2)
          else expect(values[1]).toBe('基期')
          expect(num(values[2])).toBeCloseTo(actual.n_income_attr_p/actual.revenue*100,2)
          expect(values[5].replaceAll('-','')).toBe(date)
        }
      }
      if(best===years.length-1)await control('date').selectOption('0')
      await control('growth-peak').click()
      await control('growth-firm-1').click()
      const audit=host.locator('details.yg-audit'),toggle=audit.locator('summary')
      expect(await toggle.textContent()).toContain('来源')
      expect(await toggle.locator('.ledger-asof span').allTextContents()).toEqual(data.asOf.split(/\s*·\s*/u))
      const links=host.locator('a[slot^="ledger-link-"]')
      expect(await links.count()).toBeGreaterThan(0)
      expect(await links.first().isVisible()).toBe(false)
      const footprint=()=>page.evaluate(()=>window.latestReadingSize)
      const waitForFootprint=async open=>{
        const height=await f.locator('body').evaluate(el=>Math.ceil(el.getBoundingClientRect().height))
        await expect.poll(async()=>{
          const size=await footprint()
          return size?.width===width&&!!size.disclosureOpen===open&&Math.abs(size.height-height)<=1
        }).toBe(true)
        return height
      }
      const collapsed=await waitForFootprint(false)
      await toggle.press('Enter')
      expect(await waitForFootprint(true)).toBeGreaterThan(collapsed)
      expect(await links.first().isVisible()).toBe(true)
      const hrefs=await links.evaluateAll(items=>items.map(a=>a.getAttribute('href')))
      expect(hrefs).toEqual(data.sources.map(s=>s.url))
      await control('date').selectOption('0')
      expect(await audit.evaluate(node=>node.open)).toBe(true)
      await control('date').selectOption(String(best))
      expect(await links.first().isVisible()).toBe(true)
      await toggle.click()
      expect(await waitForFootprint(false)).toBe(collapsed)
      await toggle.click()
      const saved=await state()
      const source=series[1].filings.get(years[best])
      const amounts=await host.locator('.yg-amounts b').allTextContents()
      expect(amounts.map(num)).toEqual([source.revenue,source.n_income_attr_p,series[1].filings.get(years[best-1]).revenue])
      for(const size of [229,312,390,521,635,740,width]){
        await page.setViewportSize({width:size,height:530})
        await expect.poll(()=>host.locator('.yg').evaluate(grid=>{
          if(grid.scrollWidth>grid.clientWidth+1)return false
          const rect=node=>node.getBoundingClientRect()
          const header=Array.from(grid.querySelector('.yg-labels').children)
          const aligned=[...grid.querySelectorAll('button.yg-row')].every(button=>
            [...button.children].every((c,i)=>Math.abs(rect(c).right-rect(header[i]).right)<1))
          return aligned&&[...grid.querySelectorAll('.yg-band')].every(b=>{
            const dots=[...b.querySelectorAll('i.yg-point')].map(rect)
            return dots.every((d,i)=>d.left>=rect(b).left-1&&d.right<=rect(b).right+1&&
              dots.slice(0,i).every(other=>Math.hypot(other.x-d.x,other.y-d.y)>=Math.min(other.width,d.width)))
          })
        })).toBe(true)
      }
      await control('angle-trace').click()
      expect((await state()).m).toBe('归母净利率')
      const history=host.locator('.trace-reports')
      expect(await history.count()).toBe(1)
      expect(await history.locator('div.reading-label').textContent()).toContain('百分点')
      const metric=compositionData(data).find(m=>m.name==='归母净利率')
      for(const [j,line] of metric.series.entries()){
        const row=control('trace-'+j)
        expect(num(await row.locator('.report-before').textContent())).toBe(line.values[best-1])
        expect(num(await row.locator('.report-value').textContent())).toBe(line.values[best])
        expect(num(await row.locator('.report-change').textContent())).toBeCloseTo(line.values[best]-line.values[best-1],4)
        const record=data.rows[metric.ledger.members.get(line.name).get(years[best])]
        expect(await row.locator('.report-date').textContent()).toBe(record[data.columns.indexOf('披露日')])
      }
      for(const size of [224,312,382,485,540,610,786,width]){
        await page.setViewportSize({width:size,height:430})
        await expect.poll(()=>history.evaluate(el=>{
          const [header,...rows]=el.children
          const rect=n=>n.getBoundingClientRect()
          return el.scrollWidth<=el.clientWidth+1&&rows.every(row=>[...row.children].every((c,i)=>
            Math.abs(rect(c).right-rect(header.children[i]).right)<1&&c.scrollWidth<=c.clientWidth+1))
        })).toBe(true)
      }
      await control('date').selectOption('0')
      expect(await history.locator('.report-change').count()).toBe(0)
      await control('date').selectOption(String(best))
      await control('original').click()
      const selected=f.locator('.market-table-wrap tr[aria-selected=true]')
      expect(await selected.locator('td').nth(0).textContent()).toBe(series[1].name)
      expect(await selected.locator('td').nth(1).textContent()).toBe(years[best])
      await control('analysis').click()
      expect((await state()).s).toBe(saved.s)
      expect(await control('date').inputValue()).toBe(String(best))
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(snapshot)
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_YEARLY_CHART)('fits the unit, annual legend and selected readings without a stranded value',async()=>{
    const {submitted,request}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_YEARLY_CHART,'utf8'))
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {panels}=validateWorkbench({...submitted,originalRequest:request})
    const panel=panels.find(p=>p.type==='chart'&&p.artifact.variant==='groupedBar'&&p.artifact.series.length===3)
    const data=panel.artifact
    const original=acceptArtifactOutput(JSON.stringify(data))
    const output=composeOutput(original,panelComposition(panel,request,panels))
    await verify({data,output},async(f,_,w,page)=>{
      await f.locator('[data-reading-composition] [data-key="original"]').click()
      const plot=f.locator('svg.template-chart')
      await plot.waitFor({state:'visible'})
      const buttons=f.locator('.legend button[data-chart-series]')
      const labels=f.locator('.chart-readout .chart-name')
      const layout=()=>plot.evaluate(svg=>{
        const bounds=e=>e.getBoundingClientRect()
        const legend=Array.from(document.querySelectorAll('.legend button'),bounds)
        const unit=bounds(document.querySelector('.chart-context'))
        const rows=Array.from(document.querySelectorAll('.chart-readout-series'),bounds)
        const ticks=Array.from(svg.querySelectorAll('text')).filter(e=>getComputedStyle(e).visibility==='visible')
        const overlaps=(a,b)=>Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1&&Math.min(a.right,b.right)>Math.max(a.left,b.left)+1
        return {
          // Row/column readouts should not leave a single item under a pair.
          rows:new Set(rows.map(t=>Math.round(t.y))).size,
          lines:new Set(legend.map(t=>Math.round(t.y))).size,
          collides:legend.some(t=>overlaps(unit,t))||ticks.some((t,i)=>ticks.slice(i+1).some(u=>overlaps(bounds(t),bounds(u)))),
          scale:Math.abs(bounds(svg).width-svg.viewBox.baseVal.width)
        }
      })
      for(const width of w>500?[368,416,522,740]:[222,248,289,334]){
        await page.setViewportSize({width,height:450})
        await expect.poll(()=>plot.evaluate(()=>innerWidth)).toBe(width)
        await expect.poll(async()=>{
          const {rows,lines,collides,scale}=await layout()
          return !collides&&scale<2&&(width<305||lines===1)&&[1,3].includes(rows)
        }).toBe(true)
        const before=await labels.allTextContents()
        expect(before).toHaveLength(3)
        await buttons.nth(1).click()
        await expect.poll(()=>labels.count()).toBe(2)
        expect((await layout()).collides).toBe(false)
        await buttons.nth(1).click()
        await expect.poll(()=>labels.allTextContents()).toEqual(before)
      }
    })
  })

  it.runIf(process.env.EWORK_VERIFY_INCOME_RECEIPT)('ties both margin definitions, fixed peers and yearly gaps to real annual filings',async()=>{
    const {events,request}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_INCOME_RECEIPT,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {annualStatementOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
    const messageId=events.find(e=>e.type==='user/message').data.id
    const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    const reader=records.find(r=>r.args.api_name==='income').tool
    const panel=annualStatementOffer(request,records,reader).views.find(v=>v.id==='income-ledger')
    const data={...panel.artifact,title:panel.description.slice(0,26)}
    const metrics=compositionData(data)
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),panelComposition(panel,request))
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const movement=await control('angle-ledger').count()>0
      const ledger=movement?'angle-ledger':'analysis'
      if(movement)await control(ledger).click()
      const labels=host.locator('.ledger-name>span')
      const names=metrics[0].series.map(s=>s.name)
      if(names.length>2){
        // Opening the annual comparison must expose every filing, even
        // when the saved request did not name a particular pair.
        const overview=host.locator('.filing-entry')
        const pick=control('filing-metric')
        const change=control('filing-switch')
        expect(await overview.count()).toBe(names.length)
        const first=await pick.inputValue()
        const num=s=>Number.parseFloat(s.replaceAll(',',''))
        for(const column of [2,5,6]){
          const j=metrics.findIndex(m=>m.column===column),m=metrics[j]
          await pick.selectOption(String(j))
          const i=m.ticks.length-1
          const levels=m.series.map(s=>s.values[i])
          const order=names.map((name,index)=>({name,index,value:levels[index]})).sort((a,b)=>b.value-a.value)
          expect(await overview.locator('.filing-name').allTextContents()).toEqual(order.map(r=>r.name))
          for(const r of order){
            const entry=control('filing-'+r.index)
            const source=data.rows[m.ledger.members.get(r.name).get(m.ticks[i])]
            const actual=num(await entry.locator('.filing-primary').textContent())
            const diff=num(await entry.locator('.filing-change').textContent())
            const factor=m.unit==='元'?1e8:1
            expect(actual).toBeCloseTo(r.value/factor,m.rate?4:2)
            expect(diff).toBeCloseTo((r.value-m.series[r.index].values[i-1])/factor,m.rate?4:2)
            expect(await entry.locator('.filing-date').textContent()).toBe(source[data.columns.indexOf('披露日')])
          }
          expect(await host.locator('.filing-gap strong').textContent()).toContain(m.rate?'百分点':'亿元')
        }
        await control('filing-2').click()
        for(const size of [220,312,366,514,660,width]){
          await page.setViewportSize({width:size,height:416})
          await expect.poll(()=>overview.evaluateAll(nodes=>nodes.every(n=>{
            const root=n.getRootNode()
            const box=q=>q.getBoundingClientRect()
            const cols=[...root.querySelectorAll('.filing-cols>span')]
            const fields=[...n.children]
            const ok=fields.every((e,j)=>!e.offsetHeight||e.scrollWidth<=e.clientWidth+1&&
              (!cols[j].offsetHeight||Math.abs(box(e).right-box(cols[j]).right)<1))
            return ok&&(!cols.at(-1).offsetHeight||cols.at(-1).querySelector('small').offsetHeight>0)
          }))).toBe(true)
          expect(await control('filing-2').getAttribute('aria-pressed')).toBe('true')
        }
        await change.click()
        expect(await labels.first().textContent()).toBe(names[2])
        await change.click()
        expect(await control('filing-2').getAttribute('aria-pressed')).toBe('true')
        await pick.selectOption(first)
        await control('filing-0').click()
        await change.click()
        await control('ledger-b').selectOption('1')
      }
      for(const size of [230,285,312,385,521,381,width]){
        await page.setViewportSize({width:size,height:416})
        // Preserve complete names when they fit. On narrow cards keep a
        // single left-aligned strip, with a separate right-aligned time group.
        await expect.poll(()=>host.locator('header').evaluate((bar,size)=>{
          const buttons=[...bar.querySelectorAll('.switches button')]
          const timing=bar.querySelector('.ledger-years:not([hidden]),.time-tools')
          if(!timing||!buttons.length)return false
          const bounds=bar.getBoundingClientRect(),a=buttons[0].getBoundingClientRect()
          const dates=timing.getBoundingClientRect()
          // Once abbreviated, the controls must fit on the same line,
          // stay distinguishable and retain the full accessible names.
          const labels=buttons.map(b=>{
            const shortened=parseFloat(getComputedStyle(b).fontSize)===0
            if(!shortened)return b.textContent||b.title
            if(!b.title||b.getAttribute('aria-label')!==b.title)return ''
            return getComputedStyle(b,'::before').content
          })
          if(labels.some(s=>!s||s==='none')||new Set(labels).size!==buttons.length)return false
          if(size===521&&timing.children.length<=6&&buttons.length<=6&&Math.abs(dates.top-a.top)>2)return false
          return Math.abs(a.left-bounds.left)<1&&Math.abs(dates.right-bounds.right)<1&&
            buttons.every(b=>{
              const v=b.getBoundingClientRect()
              return Math.abs(v.top-a.top)<2&&v.height>=28&&v.width>=28&&
               (size<312||!b.dataset.brief||parseFloat(getComputedStyle(b).fontSize)>0||Math.abs(dates.top-a.top)<2)
            })&&bounds.bottom>=dates.bottom+3&&bar.scrollWidth<=bar.clientWidth+1
        },size)).toBe(true)
        const years=host.locator('.ledger-years:visible button')
        if(await years.count()){
          expect(await years.evaluateAll(nodes=>{
            const first=nodes[0].getBoundingClientRect()
            return nodes.every(b=>Math.abs(b.getBoundingClientRect().top-first.top)<1&&b.clientHeight>=28&&b.scrollWidth<=b.clientWidth+1)
          })).toBe(true)
        }else expect(await control('date').isVisible()).toBe(true)
        expect(await labels.allTextContents()).toEqual(names.slice(0,2))
        expect(await labels.evaluateAll(nodes=>nodes.every(n=>{
          const box=n.getBoundingClientRect(),cell=n.parentElement.getBoundingClientRect()
          const select=n.parentElement.querySelector('select')
          return box.width>0&&box.left>=cell.left-1&&box.right<=cell.right+1&&
            n.scrollWidth<=n.clientWidth+1&&(!select||select.clientHeight>=28&&select.selectedOptions[0].text===n.textContent)
        }))).toBe(true)
      }
      if(names.length>2){
        const peer=control('ledger-b')
        await peer.focus()
        expect(await peer.evaluate(n=>n.matches(':focus-visible')||n.matches(':focus'))).toBe(true)
        await peer.selectOption('2')
        expect(await labels.allTextContents()).toEqual([names[0],names[2]])
        await control('ledger-swap').press('Enter')
        expect(await labels.allTextContents()).toEqual([names[2],names[0]])
        await control('ledger-swap').click()
        await control('ledger-b').selectOption('1')
        expect(await labels.allTextContents()).toEqual(names.slice(0,2))
      }
      const audit=host.locator('details.ledger-audit')
      const fields=host.locator('.ledger-field small')
      const unitNames=await fields.allTextContents()
      expect(new Set(unitNames.slice(0,3)).size).toBe(1)
      const factor={'元':1,'万元':1e4,'亿元':1e8}[unitNames[0]]
      expect(factor).toBeGreaterThan(0)
      const money=host.locator('.ledger-value')
      for(const [column,profit] of [[5,'合并净利润'],[6,'归母净利润']]){
        const formula=profit+' ÷ 营业收入'
        const metric=metrics.find(m=>m.column===column)
        expect(metric.rate).toMatchObject({profit,label:'营业收入'})
        await audit.locator('summary').click()
        expect(await audit.locator('.ledger-sources').isVisible()).toBe(true)
        await control('ledger-row-'+column).click()
        expect(await host.locator('.ledger-basis').textContent()).toBe(formula+' × 100%')
        for(const [i,year] of metric.ticks.entries()){
          await control('year-'+i).click()
          expect(await audit.locator('summary').textContent()).toContain(year)
          expect(await audit.evaluate(n=>n.open)).toBe(true)
          const amounts=(await money.allTextContents()).slice(0,6).map(s=>Number(s.replaceAll(',','')))
          for(let line=0;line<3;line++)for(let side=0;side<2;side++){
            const amount=metrics.find(m=>m.column===line+2).series[side].values[i]
            if(Number.isFinite(amount)){
              expect(Math.abs(amounts[line*2+side]-amount/factor)).toBeLessThanOrEqual(.005000001)
            }
          }
          const delta=await control('ledger-row-'+column).locator('.ledger-delta').innerText()
          const values=metric.series.map(s=>s.values[i])
          const cells=await control('ledger-row-'+column).locator('.ledger-value').allTextContents()
          const numeric=s=>Number.parseFloat(s.replaceAll(',',''))
          expect(cells.map(numeric)).toEqual(values.slice(0,2))
          expect(numeric(delta)).toBeCloseTo(numeric(cells[0])-numeric(cells[1]),5)
        }
        await control('angle-pair').click()
        expect(await host.locator('.rate-basis').textContent()).toBe(formula)
        const amountsShown=await host.locator('.peers .peer b').allTextContents()
        const levels=metric.series.slice(0,2).map(s=>s.values.at(-1))
        expect(amountsShown.map(str=>Number.parseFloat(str.replaceAll(',','')))).toEqual(levels)
        if(levels[0]!==levels[1]){
          const compare=await host.locator('.difference strong').textContent()
          const gap=Number(compare.replaceAll(',','').match(/([\d.]+)\s*百分点/u)?.[1])
          expect(gap).toBeCloseTo(Math.abs(levels[0]-levels[1]),5)
        }
        const names=metric.series.map(s=>s.name)
        if(names.length===2){
          expect(await host.locator('.peer select').count()).toBe(0)
          expect(await host.locator('.fixed-name').allTextContents()).toEqual(names)
          await control('swap').click()
          expect(await host.locator('.fixed-name').allTextContents()).toEqual(names.slice().reverse())
          await control('swap').click()
        }
        if(panelComposition(panel,request).tabs?.join(',')==='annual,pair,raw'){
          expect(await host.locator('.switches .mode').evaluateAll(nodes=>nodes.map(n=>n.dataset.key)))
            .toEqual(['analysis','angle-pair','original'])
        }else{
          for(const tab of [movement?'analysis':'angle-trace','angle-heat']){
            await control(tab).click()
            expect(await host.locator('.rate-basis').textContent()).toContain(formula)
            if(tab==='angle-heat'){
              const matrix=host.locator('.heat .matrix')
              const aligned=await matrix.evaluate(node=>{
                const all=name=>[...node.querySelectorAll(name)].map(n=>n.getBoundingClientRect())
                const names=all('.category'),values=all('.num'),rows=all('.tiles')
                const labels=all('.years span').filter(r=>r.width)
                const tiles=[...node.querySelector('.tiles').children].map(n=>n.getBoundingClientRect())
                const mid=r=>r.y+r.height/2
                return {count:labels.length,
                  aligned:names.length===values.length&&names.length===rows.length&&names.every((r,i)=>
                    Math.abs(mid(r)-mid(rows[i]))<1&&Math.abs(mid(r)-mid(values[i]))<1),
                  dates:labels.length===tiles.length?labels.every((r,i)=>
                    Math.abs(r.x+r.width/2-tiles[i].x-tiles[i].width/2)<1):labels.length===2}
              })
              expect(aligned.aligned&&aligned.dates).toBe(true)
              if(width>=700&&metric.ticks.length<=9)expect(aligned.count).toBe(metric.ticks.length)
              for(const [company,name] of names.entries())for(const [tick,year] of metric.ticks.entries()){
                const action=control('heat-'+company+'-'+tick)
                await action.click()
                const row=data.rows.find(r=>r[0]===name&&String(r[metric.ledger.when])===year)
                const box=host.locator('.details')
                expect(await box.locator(':scope > strong').textContent()).toBe(name)
                if(!row){
                  expect(await box.textContent()).toContain('缺少该期记录')
                  expect(await box.locator('dd').count()).toBe(0)
                  continue
                }
                const facts=await box.locator('.record > div').evaluateAll(nodes=>Object.fromEntries(
                  nodes.map(n=>[n.querySelector('dt').textContent,n.querySelector('dd').textContent])))
                for(let j=1;j<row.length;j++){
                  const raw=row[j]
                  const value=facts[data.columns[j]]
                  expect(typeof raw==='number'?value?.replaceAll(',',''):value,name+' '+year+' '+data.columns[j]).toBe(String(raw??'缺测'))
                }
              }
              if(metric.ticks.length>3){
                const range=control('date-range')
                if(await range.getAttribute('aria-expanded')==='false')await range.click()
                await control('date-from').selectOption('1')
                await control('date-to').selectOption(String(metric.ticks.length-2))
                await control('heat-0-0').click()
                const details=host.locator('.details')
                expect(await details.locator('.source-meta dd').first().textContent()).toBe(metric.ticks[1])
                await control('heat-0-0').press('End')
                expect(await details.locator('.source-meta dd').first().textContent()).toBe(metric.ticks.at(-2))
                await control('date-clear').click()
              }
              await control('heat-0-'+(metric.ticks.length-1)).click()
              await control('original').click()
              const table=f.locator('.market-table-wrap table')
              const picked=()=>table.locator('tbody tr[aria-selected=true]').evaluateAll(rows=>
                rows.map(row=>[row.cells[0].textContent,row.cells[1].textContent]))
              const target=[[names[0],metric.ticks.at(-1)]]
              expect(await picked()).toEqual(target)
              const sort=table.locator('thead th button').nth(column)
              await sort.click()
              expect(await picked()).toEqual(target)
              const search=f.locator('[data-market-search]')
              await search.fill(names[1])
              expect(await host.locator('.clock-hidden').isVisible()).toBe(true)
              await search.fill('')
              expect(await picked()).toEqual(target)
              await search.fill(names[1])
              const row=table.locator('tbody tr:visible').first()
              const year=await row.locator('td').nth(1).textContent()
              await row.focus()
              expect(await picked()).toEqual([[names[1],year]])
              expect(await host.locator('.clock-hidden').count()).toBe(0)
              await control('angle-heat').click()
              expect(await control('heat-1-'+metric.ticks.indexOf(year)).getAttribute('aria-current')).toBe('true')
              await control('original').click()
              expect(await search.inputValue()).toBe(names[1])
              await search.fill('')
              await control('angle-heat').click()
              await control('heat-0-'+(metric.ticks.length-1)).click()
            }
          }
        }
        await control(ledger).click()
        // Selecting the opposite peer in a chart swaps the two roles.
        // Compare against the visible names before restoring the test pair.
        const shown=await labels.allTextContents()
        expect(shown[0]).toBe(names[0])
        expect(names.slice(1)).toContain(shown[1])
        const amounts=shown.map(name=>metric.series.find(s=>s.name===name).values.at(-1))
        const gap=await control('ledger-row-'+column).locator('.ledger-delta').innerText()
        expect(Math.abs(parseFloat(gap)-(amounts[0]-amounts[1]))).toBeLessThan(.00501)
        if(names.length>2)await control('ledger-b').selectOption('1')
      }
      await page.setViewportSize({width:240,height:400})
      await control('angle-pair').click()
      expect(await host.locator('.peers').evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
      await page.setViewportSize({width,height:416})
    })
  },45000)

  // Feed both original, published corporate-action receipts through the
  // renderer. In particular, the OS appearance and the canvas can differ.
  it.runIf(process.env.EWORK_VERIFY_ACTION_RECEIPTS)('uses only the styles of the requested financial component',()=>{
    for(const path of JSON.parse(process.env.EWORK_VERIFY_ACTION_RECEIPTS)){
      const {html}=JSON.parse(acceptArtifactOutput(readFileSync(path,'utf8')))
      expect(html).toContain('body .snapshot-table-wrap{')
      expect(html).toContain('.action-legend')
      for(const selector of ['body .financial-series{','body .records-table-wrap','body .financial-statements{','body .ownership-table-wrap'])
        expect(html.includes(selector)).toBe(false)
    }
  })

  for(const saved of [false,true])it.runIf(saved?process.env.EWORK_VERIFY_SAVED_ACTIONS:process.env.EWORK_VERIFY_ACTION_RECEIPTS)(
    'aligns the calendar, event column and visible count across board and desktop themes'+(saved?' on saved cards':''),async()=>{
    const paths=JSON.parse(saved?process.env.EWORK_VERIFY_SAVED_ACTIONS:process.env.EWORK_VERIFY_ACTION_RECEIPTS)
    const records=paths.map(p=>{
      const output=readFileSync(p,'utf8')
      if(!saved)return {data:JSON.parse(output),output:acceptArtifactOutput(output)}
      const {html}=JSON.parse(output)
      expect(html).toContain('<div data-action-overview>')
      const {data}=JSON.parse(html.match(/<script id="sherlock-template-data" type="application\/json">([^<]*)<\/script>/)[1])
      return {data,output}
    })
    expect(records.map(a=>a.data.variant).sort()).toEqual(['dividends','stock-splits'])
    for(const {data,output} of records){
      expect(data.sources.every(s=>new URL(s.url).protocol==='https:')).toBe(true)
      const dates=data.events.map(r=>r[data.variant==='dividends'?'exDate':'date']).sort()
      expect(dates[0]).not.toBe(dates.at(-1))
      await verify({data,output},async(f,_,width,page)=>{
        const appearance=width>540?'dark':'light'
        await page.evaluate(colorScheme=>{
          document.querySelector('#preview').contentWindow.postMessage({type:'sherlock-theme',colorScheme},'*')
        },appearance)
        await f.locator('html[data-sherlock-theme="'+appearance+'"]').waitFor({state:'attached'})
        const from=f.locator('[data-action-from]'),period=f.locator('[data-action-period]')
        expect(await from.evaluate(n=>getComputedStyle(n).colorScheme)).toBe(appearance==='dark'?'light':'dark')
        const count=f.locator('[data-action-count]')
        expect(await count.textContent()).toBe(dates.length+' 条')
        const check=async()=>{
          const layout=await f.locator('.corporate-actions').evaluate(el=>{
            const get=s=>el.querySelector(s)
            const edge=s=>get(s).getBoundingClientRect().right
            const left=s=>{
              const r=document.createRange()
              r.selectNodeContents(get(s).firstChild)
              return r.getBoundingClientRect().left
            }
            return [
              left('[data-action-order]')-left('[data-action-item]:not([hidden]) .action-day'),
              edge('.action-legend span:last-child')-edge('[data-action-item]:not([hidden]) .action-amount'),
              edge('[data-action-count]')-edge('.action-scope'),
              document.body.scrollWidth-innerWidth
            ]
          })
          layout.forEach(n=>expect(Math.abs(n)).toBeLessThanOrEqual(1))
        }
        await check()
        const visual=f.locator('.action-legend .action-scale')
        expect(await visual.count()).toBe(1)
        expect(await visual.isVisible()).toBe(width>540)
        await page.setViewportSize({width:750,height:505})
        const div=data.variant==='dividends'
        const magnitude=r=>div?r.amount:r.to/r.from
        const max=Math.max(...data.events.map(magnitude))
        const rows=f.locator('[data-action-item]')
        const checkScale=async()=>{
          const bars=await rows.evaluateAll(items=>items.map(item=>{
            const rect=node=>node.getBoundingClientRect()
            const get=sel=>item.querySelector(sel)
            const track=rect(get('.action-scale')),mark=rect(get('.action-mark'))
            return {id:item.dataset.actionItem,width:track.width,left:track.left,
              status:rect(get('[data-payment]')).left,
              point:(mark.right-track.left)/track.width}
          }))
          const head=await visual.boundingBox()
          for(const bar of bars){
            const event=data.events.find(r=>r.id===bar.id)
            expect(Math.abs(bar.left-head.x)).toBeLessThanOrEqual(1)
            expect(Math.abs(bar.width-head.width)).toBeLessThanOrEqual(1)
            expect(bar.status).toBeCloseTo(bars[0].status,1)
            expect(bar.point).toBeCloseTo(magnitude(event)/max,3)
          }
        }
        await checkScale()
        await f.locator('[data-action-order]').click()
        await checkScale()
        await rows.first().click()
        const readout=f.locator('[data-action-readout]')
        expect(await readout.isVisible()).toBe(true)
        const selectedId=await rows.first().getAttribute('data-action-item')
        const selected=data.events.find(e=>e.id===selectedId)
        expect(await readout.locator('a').getAttribute('href')).toBe(selected.link)
        for(const w of [750,556]){
          await page.setViewportSize({width:w,height:505})
          const details=await readout.evaluate(el=>{
            const rect=node=>node.getBoundingClientRect()
            const grid=el.querySelector('dl')
            const values=[...el.querySelectorAll('dd')].filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v.textContent))
            return {width:rect(grid).width,note:rect(grid.lastChild).width,
              headline:rect(el.querySelector('strong')).top-rect(el.querySelector('a')).top,
              dates:values.map(v=>{
                const r=document.createRange()
                r.selectNodeContents(v)
                return new Set([...r.getClientRects()].map(box=>box.top)).size
              })}
          })
          if(!div)expect(Math.abs(details.width-details.note)).toBeLessThan(1)
          expect(Math.abs(details.headline)).toBeLessThanOrEqual(2)
          expect(details.dates.length).toBeGreaterThan(0)
          expect(details.dates.every(n=>n===1)).toBe(true)
        }
        await f.locator('[data-action-page="table"]').click()
        expect(await f.locator('[data-action-id][aria-selected=true]').getAttribute('data-action-date')).toBe(dates[0])
        await f.locator('[data-action-page="overview"]').click()
        expect(await rows.first().getAttribute('aria-pressed')).toBe('true')
        await rows.first().click()
        await page.setViewportSize({width:220,height:456})
        expect(await visual.isVisible()).toBe(false)
        await period.waitFor({state:'visible'})
        await check()
        await period.click()
        await from.fill(dates.at(-1))
        const n=dates.filter(d=>d===dates.at(-1)).length
        expect(await count.textContent()).toBe(n+' / '+dates.length+' 条')
        await period.click()
        expect(await f.locator('[data-applied-dates]').isVisible()).toBe(true)
        await check()
        await f.locator('[data-action-reset]').click()
        expect(await count.textContent()).toBe(dates.length+' 条')
        await check()
      })
    }
  },60000)

  it.runIf(process.env.EWORK_VERIFY_INCOME_RECEIPT)('keeps the filing date and unabridged amounts usable at narrow statement widths',async()=>{
    const {events,request}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_INCOME_RECEIPT,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {annualStatementOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
    const messageId=events.find(e=>e.type==='user/message').data.id
    const records=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    const reader=records.find(r=>r.args.api_name==='income').tool
    const {rows,sources,asOf}=annualStatementOffer(request,records,reader).views.find(v=>v.id==='income-ledger').artifact
    const datasets=[...new Set(rows.map(r=>r[8]))].map(symbol=>{
      const company=rows.filter(r=>r[8]===symbol)
      return {symbol,name:company[0][0],periodType:'annual',statement:'income',currency:'CNY',unit:'元',basis:'合并年报',
        periods:company.map(r=>({label:r[1],endDate:r[1]+'-12-31',disclosedAt:r[7]})),
        rows:[{id:'revenue',label:'营业收入',values:company.map(r=>r[2])},{id:'parent',label:'归母净利润',values:company.map(r=>r[3])}]}
    })
    const data={version:1,title:'年度利润表',type:'market',variant:'financial-statements',asOf,sources,datasets}
    const output=acceptArtifactOutput(JSON.stringify(data))
    await verify({data,output},async(f,_,width,page)=>{
      const date=f.locator('[data-statement-window]')
      const statement=f.locator('.financial-statements')
      const d=datasets[1]
      expect(await date.inputValue()).toBe(width>540?'':datasets[0].periods.at(-1).endDate)
      await date.selectOption(d.periods.at(-1).endDate)
      await f.locator('[data-statement-prev]').click()
      const tabs=f.locator('[data-statement-tabs] button')
      if(await tabs.count())await tabs.nth(1).click()
      else await f.locator('[data-statement-symbol]').selectOption(d.symbol)
      await page.evaluate(()=>{
        window.statementSizes=[]
        addEventListener('message',({data})=>{
          if(data?.type==='sherlock-workbench-content-size'&&data.width===270&&data.intrinsicMetrics)
            window.statementSizes.push(data.height)
        })
      })
      const height=()=>page.evaluate(()=>window.statementSizes.at(-1))
      await page.setViewportSize({width:270,height:446})
      await expect.poll(height).toBeGreaterThan(100)
      const compact=await height()
      await page.setViewportSize({width:270,height:compact})
      const raw=f.locator('[data-statement-row]').last()
      await raw.focus()
      await page.keyboard.press('Enter')
      const next=d.periods.at(-2)
      const snapshot=JSON.parse(await statement.getAttribute('data-workbench-chart-view'))
      expect(snapshot).toMatchObject({symbol:d.symbol,endDate:next.endDate,selected:'parent'})
      expect(await f.locator('th:visible').last().textContent()).toContain(next.disclosedAt)
      expect(await f.locator('[data-report-end]').count()).toBe(d.periods.length)
      await expect.poll(height).toBeGreaterThan(compact)
      const expanded=await height()
      await page.setViewportSize({width:270,height:expanded})
      // The first fit must include all of the history on a short filing.
      await expect.poll(()=>statement.evaluate(el=>{
        const history=el.querySelector('[data-statement-readout]')
        return history.offsetHeight>0&&history.scrollHeight<=history.clientHeight+1&&
          history.getBoundingClientRect().bottom<=innerHeight+1
      })).toBe(true)
      await f.locator('[data-report-end]').first().click()
      expect(await date.inputValue()).toBe(d.periods[0].endDate)
      expect(await f.locator('[data-statement-prev]').isDisabled()).toBe(true)
      await statement.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),snapshot)
      expect(await date.inputValue()).toBe(next.endDate)
      const value=raw.locator('td:visible').last()
      expect(Number((await value.textContent()).replaceAll(',',''))).toBe(d.rows.at(-1).values.at(-2))
      expect(await value.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
      expect(await height()).toBe(expanded)
      await raw.press('Enter')
      await expect.poll(height).toBe(compact)
      // A mid-width card used to show only the left half of the most
      // recent figure. Inspect the inner scroll box and the last date.
      for (const w of [220,354,545,680,1104]){
        await page.setViewportSize({width:w,height:420})
        await expect.poll(()=>statement.evaluate((el,w)=>{
          const box=el.querySelector('.company-financial-table-wrap')
          const columns=[...el.querySelectorAll('thead th')].filter(c=>!c.hidden).slice(1)
          const right=columns.at(-1)
          return innerWidth===w && (w<545||columns.length>=2) && box.scrollWidth<=box.clientWidth+1 &&
            right?.hasAttribute('data-current-report') && right.getBoundingClientRect().right<=box.getBoundingClientRect().right+1 &&
            [...el.querySelectorAll('tbody td:not(:first-child):not([hidden])')].every(td=>{
              const range=document.createRange()
              range.selectNodeContents(td.firstChild)
              return td.scrollWidth<=td.clientWidth+1&&range.getClientRects().length===1
            })
        },w)).toBe(true)
        expect(await date.inputValue()).toBe(next.endDate)
        const actual=await raw.locator('td:not(:first-child):visible').allTextContents()
        expect(actual.map(x=>Number(x.replaceAll(',','')))).toEqual(d.rows.at(-1).values.slice(-1-actual.length,-1))
      }
      await f.locator('[data-statement-next]').click()
      expect(await date.inputValue()).toBe(d.periods.at(-1).endDate)
      expect(await f.locator('[data-statement-next]').isDisabled()).toBe(true)
    })
  },30000)

  // Use a saved USGS execution with long names and millisecond timestamps.
  const quakeFile=process.env.EWORK_VERIFY_LOCATION_TABLE
  it.runIf(quakeFile)('fits complete linked location rows and keeps geographic pairs and timestamps legible across pages',async()=>{
    const {plan,cards}=JSON.parse(readFileSync(quakeFile,'utf8'))
    expect(plan.dataMode).not.toBe('simulated')
    const saved=cards.find(c=>c.status==='completed'&&readTemplateModel(c.output)?.data?.columns?.includes('位置')).output
    const {data,reading}=readTemplateModel(saved)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      await host.locator('[data-key="original"]').click()
      const pane=f.locator('.market-table-wrap')
      const next=f.locator('.table-move button').last()
      const rows=pane.locator('tbody tr:not([hidden])')
      const table=pane.locator('table')
      const inspect=()=>pane.evaluate(el=>{
        const rect=e=>e.getBoundingClientRect(),box=rect(el)
        const t=el.querySelector('table'),head=t.tHead
        const keys=Array.from(head.rows[0].cells,rect),edge=keys[0].right
        const top=box.top+el.clientTop+head.offsetHeight,end=box.top+el.clientTop+el.clientHeight
        const cuts=[...t.querySelectorAll('tbody tr:not([hidden])')].filter(r=>{
          const b=rect(r)
          return [top,end].some(y=>b.top<y-.75&&b.bottom>y+.75)
        })
        const current=t.querySelector('tr[aria-selected=true]:not([hidden])')
        const shown=keys.flatMap((r,i)=>r.left>=edge-1&&r.right<=box.right+1?[i]:[])
        return {
          shown,x:Math.round(keys[0].left-box.left),cut:cuts.length,
          overflow:[...t.querySelectorAll('tbody tr:not([hidden]) td')].some(cell=>cell.scrollWidth>cell.clientWidth+1),
          visible:!!current&&rect(current).top>=top-1&&rect(current).bottom<=end+1,
        }
      })
      const aligned={x:0,cut:0,overflow:false,visible:true}
      for(const w of width>400?[832,416,205]:[354,328,255]){
        await page.setViewportSize({width:w,height:726})
        await pane.evaluate(el=>{el.scrollLeft=0})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        await expect.poll(inspect).toMatchObject({...aligned,shown:expect.arrayContaining([1])})
        const pages=[]
        for(let i=0;i<data.columns.length;i++){
          const result=await inspect()
          expect(result,'width '+w+' page '+i).toMatchObject(aligned)
          pages.push(result.shown)
          if(await next.isDisabled())break
          await next.click()
          await expect.poll(async()=>(await inspect()).shown).not.toEqual(result.shown)
        }
        expect(pages.flat()).toEqual(data.columns.slice(1).map((_,i)=>i+1))
        if(w>=328)expect(pages.some(ids=>ids.includes(4)&&ids.includes(5))).toBe(true)
        await pane.evaluate(el=>{el.scrollLeft=0})
      }
      await page.setViewportSize({width:416,height:530})
      await table.locator('th button[data-column]').nth(1).click()
      await expect.poll(inspect).toMatchObject(aligned)
      const last=rows.last()
      await last.locator('td').nth(1).click()
      await expect.poll(inspect).toMatchObject(aligned)
      await f.locator('[data-row-reader]>summary').click()
      await expect.poll(inspect).toMatchObject(aligned)
      const search=f.locator('input[data-market-search]')
      await search.fill(data.rows[0][6])
      await expect.poll(()=>rows.count()).toBe(1)
      expect(await rows.locator('td').last().textContent()).toBe(data.rows[0].at(-1))
      expect(await rows.locator('td a').first().getAttribute('href')).toBe(data.rowLinks[0])
      await search.fill('')
      await expect.poll(()=>rows.count()).toBe(data.rows.length)
      await expect.poll(inspect).toMatchObject(aligned)
    })
  },50000)

  it('separates the short source label from the full list of verified USGS references on shared charts',async()=>{
    const result=await client.query({operation:'query',source:'usgs-earthquakes',parameters_json:JSON.stringify({minMagnitude:1,limit:12})})
    expect(result.quality).toBe('source-response')
    const source=result.source, links=result.records.map(r=>r.url).join('、')
    expect(links.length).toBeGreaterThan(256)
    for(const [note,label] of [[source+'。逐条核查 '+links,source],[links,'USGS 地震记录']]){
      const data={id:'earthquakes',label:'USGS 地震记录',note,asOf:result.receivedAt,
        sourceUrl:result.documentation,fields:[{key:'id',label:'事件编号'},{key:'magnitude',label:'震级'}],
        records:result.records.map(r=>({id:r.id,magnitude:r.magnitude}))}
      const chart=compileDatasetChart({dataset:data.id,sections:[{kind:'records',label:'id',fields:['magnitude']}]},
        [data],'各次地震震级','bar')
      expect(chart.sources).toEqual([{label,url:result.documentation}])
      expect(chart.note).toBe(note)
      expect(chart.series[0].values).toEqual(result.records.map(r=>r.magnitude))
      expect(acceptArtifactOutput(JSON.stringify(chart))).toBeTruthy()
    }
  },60000)

  it('keeps full USGS event rows, filter state and the date selector on the trailing edge',async()=>{
    const result=await client.query({operation:'query',source:'usgs-earthquakes',parameters_json:JSON.stringify({minMagnitude:1,limit:12})})
    expect(result.quality).toBe('source-response')
    expect(result.records.length).toBeGreaterThan(6)
    const items=result.records.map(r=>({
      object:r.place||r.id,date:r.time,event:'震级 '+r.magnitude,
      focus:r.id+' · '+r.latitude+'°, '+r.longitude+'°',window:'最近 24 小时',
      status:Number.isFinite(r.depth)?(r.depth<70?'浅源':'70 km 及以上'):'深度未知'
    }))
    const data={version:1,type:'market',variant:'events',title:'USGS · 事件记录',asOf:result.receivedAt,
      sources:[{label:result.source,url:result.documentation}],items}
    const output=acceptArtifactOutput(JSON.stringify(data))
    expect(output).toBeTruthy()
    await verify({data,output},async f=>{
      const agenda=f.locator('.event-agenda')
      const rows=agenda.locator('[data-event-row]:not([hidden])')
      expect(await rows.count()).toBe(items.length)
      for(const [i,source] of items.entries()){
        const line=await rows.nth(i).textContent()
        for(const value of Object.values(source))expect(line).toContain(value)
      }
      const date=agenda.locator('[data-event-date-filter]')
      const box=await date.boundingBox(),bar=await agenda.locator('[data-market-toolbar]').boundingBox()
      expect(Math.abs(box.x+box.width-bar.x-bar.width)).toBeLessThan(2)
      await date.selectOption(items[0].date)
      const count=items.filter(r=>r.date===items[0].date).length
      expect(await rows.count()).toBe(count)
      const detail=JSON.parse(await agenda.getAttribute('data-workbench-chart-view'))
      await agenda.locator('[data-event-reset]').click()
      expect(await rows.count()).toBe(items.length)
      await agenda.evaluate((node,detail)=>node.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),detail)
      expect(await date.inputValue()).toBe(items[0].date)
      expect(await rows.count()).toBe(count)
    })
  },60000)

  it('positions every USGS event on the full rolling week without confusing it with a half-hour refresh',async()=>{
    const request='用美国地质调查局（USGS）做个工作台，查看过去 7 天全球 4.5 级及以上的地震，按深度筛选，点地图上的震中核对事件时间和深度。半小时更新一次。'
    const [binding]=planningBindings(request).views
    expect(binding?.publicData?.intervalMinutes).toBe(30)
    expect(JSON.parse(binding.publicData.requests[0].parameters_json)).toEqual({days:7,limit:100,minMagnitude:4.5})
    await observation(request,'地震 · 近七天',async({data,host,control,view})=>{
      const {windowStart,windowEnd}=data.exploration
      const start=Date.parse(windowStart),end=Date.parse(windowEnd)
      expect(end-start).toBe(7*86400000)
      expect(data.asOf).toContain('近 7 天')
      const source=new URL(data.sources[0].url)
      expect(source.searchParams.get('starttime')).toBe(windowStart)
      expect(source.searchParams.get('endtime')).toBe(windowEnd)
      expect(source.searchParams.get('minmagnitude')).toBe('4.5')
      expect(await host.locator('.earth-limits time').evaluateAll(els=>els.map(e=>e.dateTime))).toEqual([windowStart,windowEnd])
      const marks=await host.locator('.earth-time i').evaluateAll(els=>els.map(e=>parseFloat(e.style.left)))
      expect(marks.length).toBe(data.rows.length)
      for(const [i,r] of data.rows.entries()){
        expect(r[1]).toBeGreaterThanOrEqual(4.5)
        const at=Date.parse(r[7])
        expect(at).toBeGreaterThanOrEqual(start)
        expect(at).toBeLessThanOrEqual(end)
        expect(marks[i]).toBeCloseTo(100*(at-start)/(end-start),3)
        expect(data.rowLinks[i]).toContain(r[data.exploration.identity])
      }
      const last=data.rows.length-1
      if(last>=0){
        await control('earth-pin-'+last).evaluate(e=>e.click())
        expect((await view()).s).toBe(data.rows[last][data.exploration.identity])
      }
    })
  },65000)

  it('cross-filters a rolling USGS week by magnitude and depth, preserving true event IDs and links',async()=>{
    await observation('想看近期美国地震局记录的全球 4.5 级及以上地震，把过去 7 天按震级和深度分组，重点标出浅源强震，地图与列表联动，半小时更新一次。','全球地震分布与浅源强震',async({host,data,view,control})=>{
      const {windowStart,windowEnd,identity}=data.exploration
      const times=await host.locator('.earth-limits time').evaluateAll(nodes=>nodes.map(t=>Date.parse(t.dateTime)))
      expect(times).toEqual([Date.parse(windowStart),Date.parse(windowEnd)])
      expect(times[1]-times[0]).toBe(7*86400000)
      const events=data.rows.map((r,i)=>({i,group:!Number.isFinite(r[2])||r[2]<0?'other':
        r[2]<70?'shallow':r[2]<300?'middle':'deep',bin:r[1]<5?0:r[1]<6?1:2}))
      const check=async(list)=>{
        const ids=list.map(e=>e.i)
        expect(await host.locator('.earth-signal').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.row)))).toEqual(ids)
        expect(await host.locator('.earth-time i').count()).toBe(ids.length)
        const row=Number(await host.locator('.earth-signal[aria-pressed=true]').getAttribute('data-row'))
        expect(ids).toContain(row)
        expect(await host.locator('.event-item[aria-pressed=true]').getAttribute('data-key')).toBe('event-'+row)
        expect((await view()).s).toBe(data.rows[row][identity])
        const link=host.locator('a[slot="source-link-mobile-event"]')
        expect(await link.getAttribute('href')).toBe(data.rowLinks[row])
        expect(await link.isVisible()).toBe(true)
        return row
      }
      await check(events)
      const focus=events.filter(e=>e.group==='shallow'&&e.bin===2)
      expect(await host.locator('.event-grid-focus b').textContent()).toBe('浅源强震 '+focus.length+' 起')
      for(const group of ['shallow','middle','deep','other']){
        const rows=events.filter(e=>e.group===group)
        if(!rows.length&&group==='other')continue
        for(const bin of [0,1,2]){
          const subset=rows.filter(e=>e.bin===bin)
          const key=group+'-m'+bin
          const cell=control('grid-'+key)
          expect(await cell.textContent()).toBe(String(subset.length))
          expect(await cell.isDisabled()).toBe(!subset.length)
          if(!subset.length)continue
          await cell.click()
          expect((await view()).depthBand).toBe(key)
          await check(subset)
          await control('earth-map').press('Home')
          expect(await check(subset)).toBe(subset.at(-1).i)
          await cell.click()
          await check(events)
        }
      }
      await control('earth-map').press('End')
      if(await control('grid-next').isEnabled()){
        await control('grid-next').click()
        expect(await check(events)).toBeGreaterThan(0)
        await control('grid-prev').click()
        expect(await check(events)).toBe(0)
      }
      const target=events[Math.min(events.length-1,1)]
      await control('event-'+target.i).click()
      await control('earth-center').click()
      expect(await check(events)).toBe(target.i)
      await control('grid-'+target.group+'-m'+target.bin).click()
      expect(await check(events.filter(e=>e.group===target.group&&e.bin===target.bin))).toBe(target.i)
    })
  },65000)

  it('groups verified USGS events by depth and keeps the selected magnitude linked across map projections',async()=>{
    await observation('用 USGS 做个地震工作台，最近 24 小时全球 4.5 级及以上，最多 50 条。按深度分成小于70公里、70至不足300公里、300公里及以上三组，组内看震级分布，点选后在地图定位，能查原始事件页。每半小时更新。','分层震级',
      async({data,host,control,view})=>{
        const labels=data.rows.map(row=>row[data.exploration.identity])
        const check=async(cuts)=>{
          const counts=Array(cuts.length+1).fill(0)
          let unknown=0
          for(const row of data.rows){
            if(!Number.isFinite(row[2]))unknown++
            else counts[cuts.filter(n=>row[2]>=n).length]++
          }
          if(unknown)counts.push(unknown)
          expect(await host.locator('.dep-count').allTextContents()).toEqual(counts.map(String))
          const groups=await host.locator('.dep-point').evaluateAll(nodes=>nodes.flatMap(el=>el.dataset.events.split(' ').map(Number)).sort((a,b)=>a-b))
          expect(groups).toEqual(labels.map((_,i)=>i))
          const i=labels.indexOf((await view()).s)
          expect(i).toBeGreaterThanOrEqual(0)
          expect(await control('earth-pin-'+i).getAttribute('aria-pressed')).toBe('true')
          const mark=host.locator('.dep-point[aria-pressed=true]')
          expect((await mark.getAttribute('data-events')).split(' ')).toContain(String(i))
          expect(await host.locator('a[slot="source-link-layer"]').getAttribute('href')).toBe(data.rowLinks[i])
          return i
        }
        await check([70,300])
        await host.locator('.dep-point').last().click()
        const selected=await check([70,300])
        const compact=await control('depth-map').isVisible()
        if(compact)await control('depth-map').click()
        await control('earth-center').click()
        expect(await check([70,300])).toBe(selected)
        if(compact)await control('depth-map').click()
        await control('depth-edit').click()
        await control('depth-value-0').fill('301')
        await control('depth-apply').click()
        expect(await host.locator('.dep-error').textContent()).toContain('从小到大')
        await control('depth-value-0').fill('10')
        await control('depth-value-1').fill('100')
        await control('depth-value-1').press('Enter')
        expect(await check([10,100])).toBe(selected)
        expect((await view()).depth).toBe('depth: 10 100')
      })
  },65000)

  it('browses occurrence bins with the exact USGS identifier and a link to that event',async()=>{
    await observation('USGS 近24小时全球≥3级地震，最近50条。找最大事件并看震级与深度分布，点开原始事件页，每30分钟更新。','地震事件审阅',
      async({data,control,view,host})=>{
        const identity=data.exploration.identity
        const winner=data.rows.reduce((a,b)=>a[1]>=b[1]?a:b)
        expect((await view()).s).toBe(winner[identity])
        for(const [index,d] of compositionData(data).entries()){
          const old=await view()
          await control('measure').selectOption(String(index))
          expect((await view()).s).toBe(old.s)
          const {people,ranked}=compositionStats(d,0)
          const bins=observationBins(people)
          expect(bins.flatMap(b=>b.items).sort((a,b)=>a-b)).toEqual(ranked.map(r=>r.i).sort((a,b)=>a-b))
          for(const [j,bin] of bins.entries()){
            const hit=control('frequency-'+j)
            expect(Number(await hit.locator('strong').textContent())).toBe(bin.items.length)
            if(!bin.items.length)continue
            await hit.click()
            const current=await view()
            const chosen=data.rows.findIndex(r=>r[identity]===current.s)
            expect(bin.items).toContain(chosen)
            const reported=await host.locator('.inspect-slot .measures b').allTextContents()
            expect(reported.map(v=>Number(v.replaceAll(',','')))).toEqual(data.rows[chosen].slice(1,3))
            expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[chosen])
            if(bin.items.length>1){
              const peers=host.locator('.bin-peer')
              const ids=await peers.evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.key.slice('bin-peer-'.length))))
              expect(ids).toContain(chosen)
              expect(ids.every(i=>bin.items.includes(i))).toBe(true)
              expect(await control('bin-peer-'+chosen).getAttribute('aria-pressed')).toBe('true')
              const visible=host.locator('.bin-peer:visible')
              if(await visible.count()){
                expect(await visible.count()).toBeGreaterThanOrEqual(2)
                const item=host.locator('.bin-peer[aria-pressed=false]:visible').first()
                const row=Number((await item.getAttribute('data-key')).slice('bin-peer-'.length))
                expect(await item.getAttribute('aria-label')).toContain(data.rows[row][0])
                expect(await item.getAttribute('aria-label')).toContain(data.rows[row][3])
                await item.click()
                expect((await view()).s).toBe(data.rows[row][identity])
                expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks[row])
              }
            }
          }
        }
      })
  },65000)

  it('keeps an inclusive depth ceiling and the requested quarter-hour cadence on the live USGS map',async()=>{
    const request='想用 USGS 做个研究工作台，每隔一刻钟看看过去 24 小时里全球 4.5 级及以上地震。最多列最新 50 条，先从地图上看分布，点一下核对震级、深度和发生时间，有原始事件链接。能单独筛出深度在 10 公里以内的地震。'
    const {views,note}=planningBindings(request)
    expect(views).toHaveLength(1)
    expect(views[0].publicData.intervalMinutes).toBe(15)
    expect(panelComposition(views[0],request)).toMatchObject({rows:['map'],depthFilter:true,depthCeiling:10})
    expect(note).toContain('≤ 10 km')
    for(const more of ['限半径 30 公里以内。','东京周边 20 公里。','海沟附近。','另按 300 公里以内筛一次。'])
      expect(planningBindings(request+more).views,more).toEqual([])
    const manual=request.replace('每隔一刻钟','仅手动刷新，')
    expect(planningBindings(manual).views[0].publicData.intervalMinutes).toBe(0)
    const strict=request.replace('在 10 公里以内','小于 10 公里')
    expect(panelComposition(planningBindings(strict).views[0],strict)).toMatchObject({
      rows:['map'],depthFilter:true,depthCeiling:10,depthExclusive:true})
    const table=strict.replace('先从地图上看分布','只看原表')
    expect(panelComposition(planningBindings(table).views[0],table).rules.rows[0].op).toBe('lt')
    for(const current of [request,strict]){
      const exclusive=current===strict
      await observation(current,'震源深度筛选',async({data,control,host,view})=>{
        const within=[],beyond=[]
        expect(await control('earth-within').textContent()).toContain(exclusive?'< 10 km':'≤ 10 km')
        expect(await control('earth-beyond').textContent()).toContain(exclusive?'≥ 10 km':'> 10 km')
        data.rows.forEach((row,i)=>{
          const z=row[2]
          if(Number.isFinite(z)&&z>=0)((exclusive?z<10:z<=10)?within:beyond).push(i)
        })
        for(const [group,indices] of [['within',within],['beyond',beyond],['all',data.rows.map((_,i)=>i)]]){
          const button=control('earth-'+group)
          expect(await button.locator('b').textContent()).toBe(String(indices.length))
          if(!indices.length){expect(await button.isDisabled()).toBe(true);continue}
          await button.click()
          const actual=await host.locator('.earth-signal').evaluateAll(arr=>arr.map(a=>Number(a.dataset.row)))
          expect(actual).toEqual(indices)
          expect(await host.locator('.earth-time i').count()).toBe(indices.length)
          const selected=await view()
          expect(selected.depthBand).toBe(group==='all'?undefined:group)
          const index=data.rows.findIndex(row=>row[data.exploration.identity]===selected.s)
          expect(indices).toContain(index)
          expect(await host.locator('a[slot="source-link-inspect"]').getAttribute('href')).toBe(data.rowLinks[index])
        }
      })
    }
  },65000)

  it('filters USGS epicentres by depth without losing event indices, the active article or keyboard order',async()=>{
    const request='工作台从地图看全球过去一天震级 4.5 以上的地震。海沟附近的深震和浅震有什么区别？按震源深度筛，点震中看 USGS 详情。'
    await observation(request,'全球地震与深度',async({data,control,view,host,width})=>{
      const {identity}=data.exploration
      const bands={all:[],shallow:[],middle:[],deep:[],other:[]}
      for(const [i,r]of data.rows.entries()){
        const z=r[2]
        bands.all.push(i)
        bands[!Number.isFinite(z)||z<0?'other':z<70?'shallow':z<300?'middle':'deep'].push(i)
      }
      const link=host.locator('a[slot="source-link-inspect"]')
      const mobile=host.locator('a[slot="source-link-mobile-event"]')
      const ends=await host.locator('.earth-limits time').evaluateAll(nodes=>nodes.map(n=>Date.parse(n.dateTime)))
      const end=Date.parse(data.exploration.windowEnd)
      expect(ends).toEqual([end-86400000,end])
      // The compact caption is a replacement, not a second rendering
      // of the time and both values that are visible below the map.
      expect(await host.locator('.earth-selected .hint').isVisible()).toBe(false)
      const nav=host.locator('.earth-detail .stepper')
      if(await nav.count()){
        const [previous,next]=await nav.locator('button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().x))
        expect(next-previous).toBeLessThan(210)
      }
      if(width===354){
        const cells=await host.locator('.earth-detail dl.facts>div').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()))
        expect(cells).toHaveLength(3)
        expect(new Set(cells.map(c=>c.y)).size).toBe(1)
        const depth=await host.locator('.earth-detail .measures>div:nth-child(2) .hint').first().boundingBox()
        expect(Math.abs(cells[1].x-depth.x)).toBeLessThan(1)
      }
      const compare=async(indices,index)=>{
        const marks=await host.locator('.earth-detail .measures>div').evaluateAll(nodes=>nodes.map(box=>{
          const dot=box.querySelector('.event-scale[role=img]>i')
          return {x:box.getBoundingClientRect().x,at:dot?parseFloat(dot.style.left):null,
            label:dot?.parentElement.getAttribute('aria-label')}
        }))
        expect(marks).toHaveLength(2)
        expect(marks[0].x).toBeLessThan(marks[1].x)
        for(const [j,mark] of marks.entries()){
          const col=j+1
          const values=indices.map(i=>data.rows[i][col]).filter(Number.isFinite)
          const low=Math.min(...values),high=Math.max(...values),value=data.rows[index][col]
          if(!Number.isFinite(value)||!(high>low))expect(mark.at).toBeNull()
          else{
            expect(mark.label).toContain(j===0?'震级':'深度')
            expect(mark.at).toBeCloseTo(100*(value-low)/(high-low),3)
          }
        }
      }
      const check=async index=>{
        expect((await view()).s).toBe(data.rows[index][identity])
        expect(await link.getAttribute('href')).toBe(data.rowLinks[index])
        expect(await mobile.getAttribute('href')).toBe(data.rowLinks[index])
        expect(await mobile.isVisible()).toBe(width<599)
        expect(await link.isVisible()).toBe(width>=599)
        expect(await host.locator('.earth-signal[aria-pressed=true]').getAttribute('data-row')).toBe(String(index))
      }
      const active=host.locator('.earth-signal')
      for(const [name,indices] of Object.entries(bands)){
        if(name==='other'&&!indices.length)continue
        const target=control('earth-'+name)
        expect(await target.locator('b').textContent()).toBe(String(indices.length))
        if(!indices.length){expect(await target.isDisabled()).toBe(true);continue}
        await target.click()
        expect(await target.getAttribute('aria-pressed')).toBe('true')
        expect(await active.evaluateAll(arr=>arr.map(a=>Number(a.dataset.row)))).toEqual(indices)
        expect(await host.locator('.earth-time i').count()).toBe(indices.length)
        await control('earth-map').press('Home')
        await check(indices.at(-1))
        await compare(indices,indices.at(-1))
        if(indices.length>1){
          expect(await host.locator('.earth-pick>span').innerText()).toContain('事件 '+indices.length+' / '+indices.length)
          expect(await control('select-record').locator('option').count()).toBe(indices.length)
          await control('select-record').selectOption({index:0})
          await check(indices[0])
          await compare(indices,indices[0])
          await control('earth-map').press('Home')
          await control('earth-map').press('ArrowRight')
          await check(indices.at(-2))
          await control('select-record-next').click()
          await check(indices.at(-1))
        }
        await control('earth-map').press('End')
        await check(indices[0])
        await control('earth-center').click()
        await check(indices[0])
        expect((await view()).depthBand).toBe(name==='all'?undefined:name)
      }
      await control('earth-guide').click()
      expect(await host.locator('.earth-guide').innerText()).toContain('俯冲')
      expect(await host.locator('a[slot="source-link-depth"]').getAttribute('href')).toBe('https://www.usgs.gov/faqs/what-depth-do-earthquakes-occur-what-significance-depth')
      await control('earth-center').click()
      expect(await host.locator('.earth-guide[open]').count()).toBe(1)
    })
  },65000)

  it('locates only observed USGS events and keeps their coordinates, time, depth and link through a change of view',async()=>{
    const text='用 USGS 最近24小时全球≥3级地震做一页工作台，最近50条。地图标出深度低于30公里的事件，调整条件并点开事件页，每30分钟更新。'
    await observation(text,'震中位置与深度',async({data,control,view,host,page,width})=>{
      const {identity,windowEnd}=data.exploration
      const signals=host.locator('.earth-signal')
      const times=host.locator('.earth-time i')
      const check=async(pacific,limit)=>{
        const points=await signals.evaluateAll(items=>items.map(i=>[Number(i.dataset.row),
          parseFloat(i.style.left),parseFloat(i.style.top),i.dataset.hit]))
        const instants=await times.evaluateAll(items=>items.map(i=>parseFloat(i.style.left)))
        expect(points).toHaveLength(data.rows.length)
        expect(instants).toHaveLength(data.rows.length)
        for(const [i,r] of data.rows.entries()){
          const [index,x,y,status]=points[i]
          expect(index).toBe(i)
          expect(x).toBeCloseTo((r[5]+(pacific?360:180))%360/3.6,3)
          expect(y).toBeCloseTo((90-r[4])/1.8,3)
          expect(instants[i]).toBeCloseTo(100-(Date.parse(windowEnd)-Date.parse(r[7]))/864000,3)
          expect(status).toBe(Number.isFinite(r[2])?String(r[2]<limit):'unknown')
        }
      }
      await check(true,30)
      const before=await view()
      await control('earth-center').click()
      expect((await view()).s).toBe(before.s)
      await check(false,30)
      await control('earth-map').press('End')
      expect((await view()).s).toBe(data.rows[0][identity])
      await control('earth-map').press('Home')
      expect((await view()).s).toBe(data.rows.at(-1)[identity])
      expect(await host.locator('a[slot]').getAttribute('href')).toBe(data.rowLinks.at(-1))
      await control('where-edit').click()
      const limit=data.rows.find(r=>Number.isFinite(r[2]))[2]
      await control('where-value-0').fill(String(limit))
      await control('where-apply').click()
      await check(false,limit)
      const chosen=await view()
      await control('angle-bins').click()
      expect((await view()).s).toBe(chosen.s)
      const columns=host.locator('.band:has(>.inspect-slot+.bins-slot)')
      for(const w of [350,575,827,width]){
        await page.setViewportSize({width:w,height:568})
        await expect.poll(()=>columns.evaluate(band=>{
          const detail=band.querySelector('.inspect-slot'),bins=band.querySelector('.bins-slot')
          const rect=node=>node.getBoundingClientRect()
          const header=detail.querySelector('.stepper'),title=bins.querySelector('.frequency-title')
          const side=rect(detail).right<=rect(bins).left
          const edge=side?'borderLeftWidth':'borderTopWidth'
          const records=[...bins.querySelectorAll('.frequency strong')]
          const count=records.reduce((sum,item)=>sum+Number(item.textContent),0)
          const shares=records.every(item=>{
            const share=item.parentElement.querySelector('.bin-share')
            return share&&Math.abs(parseFloat(share.textContent)-100*Number(item.textContent)/count)<=.05001&&
              (rect(bins).width<340||rect(share).width>0)
          })
          return {side,count,shares,aligned:!side||!header||Math.abs(rect(header).bottom-rect(title).bottom)<1,
            divided:parseFloat(getComputedStyle(bins)[edge])>0,
            grouped:parseFloat(getComputedStyle(detail.querySelector('dl.event-facts')).borderTopWidth)>0}
        })).toMatchObject({...(w===350||w>=575?{side:w>=575}:{}),shares:true,aligned:true,divided:true,grouped:true,count:data.rows.length})
      }
      expect((await view()).s).toBe(chosen.s)
      await control('analysis').click()
      expect(await view()).toEqual(chosen)
    })
  },65000)

  it.runIf(process.env.EWORK_VERIFY_CITY_RAIN)('keeps the common hourly limit, cumulative values and longest run on one live forecast',async()=>{
    const {measurementProjection}=await import('../packages/dsh-research-task-runtime/workbench-measurements.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {initialObservationContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const load=path=>JSON.parse(readFileSync(path,'utf8'))
    const [turn,first,second]=JSON.parse(process.env.EWORK_VERIFY_CITY_RAIN)
    const {request,schemas}=load(turn)
    const scenarios=[
      [request,first,.5,false],
      ['厦门和海口未来48小时的逐小时预报，按北京时间看，两地每小时降水量都小于0.2毫米，最长连续时段从几点到几点，想随时能打开看。',second,.2,false],
      ['做个日常看的看板，未来48小时厦门与海口分别累计降水量多少？按北京时间，两地每小时降水量均不超过0.2毫米，连续最长有多久？',second,.2,true]
    ]
    for(const [ask,paths,limit,inclusive] of scenarios){
      const {views}=planningBindings(ask)
      expect(views,ask).toHaveLength(1)
      const [view]=views
      const settings=view.publicData
      expect(settings).toMatchObject({profile:'met-hourly',intervalMinutes:60,hourlyFields:['precipitation_1h']})
      const tools=initialObservationContext({},schemas,ask,views)?.tools.map(t=>t.name)
      expect(tools).toEqual(['research_workbench_create','research_workbench_source_catalog'])
      const sources=paths.map(load)
      const {data}=measurementProjection({...view,title:'降水时段'},settings,sources)
      expect(data.rows.length).toBe(JSON.parse(settings.requests[0].parameters_json).limit)
      const groups=[]
      for(const [i,row] of data.rows.entries()){
        const values=sources.map(s=>s.records[i].precipitation_1h)
        expect(row.slice(1)).toEqual(values)
        if(!values.every(v=>Number.isFinite(v)&&(inclusive?v<=limit:v<limit)))continue
        if(groups.at(-1)?.at(-1)!==i-1)groups.push([])
        groups.at(-1).push(i)
      }
      const longest=groups.reduce((a,b)=>b.length>a.length?b:a,[])
      expect(longest.length).toBeGreaterThan(0)
      const sums=sources.map(s=>Number(s.records.reduce((sum,x)=>sum+x.precipitation_1h,0).toFixed(6))+' mm')
      const reading=panelComposition(view,ask)
      expect(reading.rules.rows.map(r=>r.op)).toEqual(Array(2).fill(inclusive?'lte':'lt'))
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        await host.locator('.rain-ledger').waitFor()
        const total=host.locator('.rain-total b')
        expect(await total.allTextContents()).toEqual(sums)
        const button=host.locator('[data-key="hour-first"]')
        expect(await button.innerText()).toContain(longest.length+' 小时')
        await button.click()
        expect(await host.locator('.hour-slots [data-run]').count()).toBe(longest.length)
        expect(await host.locator('.rain-audit').evaluate(n=>n.open)).toBe(false)
        await host.locator('.rain-audit summary').click()
        const displayed=await host.locator('.rain-audit tbody tr').evaluateAll(list=>list.map(r=>
          [...r.querySelectorAll('td')].map(cell=>cell.textContent)))
        expect(displayed).toEqual(longest.map(i=>data.rows[i].slice(1).map(v=>v+' mm')))
        await host.locator('.rain-audit summary').click()
        await host.locator('.rain-ledger').press('End')
        expect(await host.locator('.rain-main').allTextContents()).toEqual(data.rows.at(-1).slice(1).map(x=>x+' mm'))
        expect(await total.allTextContents()).toEqual(sums)
        for(const w of [width,416,285,205]){
          await page.setViewportSize({width:w,height:582})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
          const facts=await host.locator('.rain-limits').evaluate(n=>{
            const a=[...n.querySelectorAll('.rain-total b')].map(x=>x.getBoundingClientRect())
            return {fits:![...n.querySelectorAll('div,b,span')].some(e=>e.scrollWidth>e.clientWidth+1),
              aligned:Math.abs(a[0].top-a[1].top)<1||Math.abs(a[0].right-a[1].right)<1}
          })
          expect(facts).toEqual({fits:true,aligned:true})
        }
        // The raw table navigates the same records, including hours
        // on a later page. Neither sort order nor filters change the scale.
        await page.setViewportSize({width:416,height:582})
        await host.locator('[data-key="original"]').click()
        const table=f.locator('.market-table-wrap table')
        const totals=data.rows.flatMap(row=>row.slice(1))
        const wet=data.rows.filter(r=>r.slice(1).some(v=>v>0))
        if(!wet.length){
          expect(await f.locator('.table-uniform').innerText()).toContain('降水均为 0 mm')
          expect(await table.locator('td[data-hour-value]').count()).toBe(0)
        }else if(wet.length<=data.rows.length/2){
          const jump=f.locator('.table-wet')
          await jump.waitFor()
          expect(await jump.innerText()).toContain(wet.length+' 行')
          const check=async()=>{
            const expected=await table.evaluate(t=>{
              const rows=Array.from(t.tBodies[0].rows)
              const here=rows.findIndex(r=>r.getAttribute('aria-selected')==='true')
              const hit=r=>[...r.cells].slice(1).some(td=>Number(td.textContent)>0)
              return (rows.find((r,i)=>i>here&&hit(r))??rows.find(hit)).cells[0].textContent
            })
            await jump.click()
            const tr=table.locator('tr[aria-selected=true]:visible')
            expect(await tr.locator('td').first().textContent()).toBe(expected)
          }
          await check()
          await table.locator('th button[data-column]').nth(1).click()
          await check()
          const endpoints=await table.locator('td[data-hour-value]').evaluateAll(nodes=>nodes.map(td=>
            [+td.textContent,parseFloat(td.style.getPropertyValue('--bar-end'))]))
          expect(endpoints).toHaveLength(totals.filter(v=>v>0).length)
          for(const [value,end] of endpoints)expect(end).toBeCloseTo(value*100/Math.max(...totals),4)
          await f.locator('[data-market-search]').fill(wet[0][0])
          await expect.poll(()=>jump.isVisible()).toBe(false)
          await f.locator('[data-market-search]').clear()
          await check()
        }
        await page.setViewportSize({width:354,height:582})
        await expect.poll(()=>table.locator('tr:visible .hour-time').first().evaluate(n=>
          Math.abs(n.getBoundingClientRect().top-n.previousElementSibling.getBoundingClientRect().top))).toBeLessThan(2)
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_DRY_FORECAST)('groups a dry forecast by city without unfolding repeated zeros',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_DRY_FORECAST,'utf8'))
    const {data,reading}=readTemplateModel(cards[0].output)
    expect(data.sources.some(s=>s.label.startsWith('MET Norway'))).toBe(true)
    expect(data.rows.length).toBeGreaterThan(8)
    expect(data.rows.every(row=>row.length===3&&row[1]===0&&row[2]===0)).toBe(true)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]'),audit=host.locator('.rain-audit')
      await audit.waitFor()
      expect(await audit.evaluate(n=>n.open)).toBe(false)
      expect(await host.locator('.rain-main').allTextContents()).toEqual(['0 mm','0 mm'])
      for(const w of [832,416,205]){
        await page.setViewportSize({width:w,height:582})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        const {aligned,across,down,joined}=await host.locator('.rain-places').evaluate(el=>{
          const [a,b]=[...el.children].map(e=>e.getBoundingClientRect())
          const second=getComputedStyle(el.children[1])
          const hour=el.parentNode.querySelector('.hour-focus').getBoundingClientRect()
          return {aligned:Math.abs(a.left-b.left)<1,across:second.borderLeftWidth,
            down:second.borderTopWidth,joined:hour.right<=a.left}
        })
        expect(aligned).toBe(w===205)
        expect(w===205?down:across).toBe('1px')
        expect(joined).toBe(w===832)
      }
      await page.setViewportSize({width,height:582})
      await audit.locator('summary').click()
      expect(await audit.locator('tbody tr').count()).toBe(data.rows.length)
      await audit.locator('tbody button').last().click()
      expect(await audit.evaluate(n=>n.open)).toBe(true)
      expect(await host.locator('.hour-focus b').textContent()).toContain(data.rows.at(-1)[0].slice(5))
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_LIVE_WINDOWS)('opens the longest verified rain window and keeps explicit hour changes',async()=>{
    const [task]=JSON.parse(readFileSync(process.env.EWORK_VERIFY_LIVE_WINDOWS,'utf8'))
    const output=task.finalOutput
    const {data,reading}=readTemplateModel(JSON.parse(output))
    expect(task.publicData.profile).toBe('met-hourly')
    const endpoints=data.sources.filter(s=>s.label.startsWith('MET Norway')).map(s=>new URL(s.url))
    expect(endpoints).toHaveLength(2)
    for(const [i,url] of endpoints.entries()){
      expect(url.origin).toBe('https://api.met.no')
      const {lat,lon}=JSON.parse(task.publicData.requests[i].parameters_json)
      expect([Number(url.searchParams.get('lat')),Number(url.searchParams.get('lon'))]).toEqual([lat,lon])
    }
    expect(reading.rules.join).toBe('all')
    const [first,other]=reading.rules.rows
    expect(first.op).toBe('lt')
    expect(other).toMatchObject({b:first.b,op:first.op})
    const windows=[]
    const records=data.rows
    for(const [i,[stamp,...values]] of records.entries()){
      if(!values.every(x=>Number.isFinite(x)&&x<first.b))continue
      const last=windows.at(-1)?.at(-1)
      if(last!==i-1||Date.parse(stamp)-Date.parse(records[last][0])!==3600000)windows.push([])
      windows.at(-1).push(i)
    }
    expect(windows.length).toBeGreaterThan(1)
    const best=windows.reduce((a,b)=>a.length>=b.length?a:b)
    expect(best[0]).not.toBe(windows[0][0])
    await verify({data,output},async f=>{
      const host=f.locator('[data-reading-composition]')
      const date=host.locator('[data-key="date"]')
      expect(await date.inputValue()).toBe(String(best[0]))
      expect(await host.locator('.hour-slots [data-run]').count()).toBe(best.length)
      const choices=host.locator('.rain-windows')
      if(windows.length<=4)expect(await choices.evaluate(n=>n.scrollHeight<=n.clientHeight+1)).toBe(true)
      for(const [i,group] of windows.entries()){
        await choices.locator('button').nth(i).click()
        expect(await date.inputValue()).toBe(String(group[0]))
        expect(await host.locator('.hour-slots [data-run]').count()).toBe(group.length)
      }
      await host.locator('[data-key="hour-first"]').click()
      await host.locator('.rain-audit summary').click()
      expect(await host.locator('.rain-audit tbody tr').count()).toBe(best.length)
      await host.locator('[data-key="rain-row-'+best.at(-1)+'"]').click()
      expect(await date.inputValue()).toBe(String(best.at(-1)))
    })
  })

  it.runIf(process.env.EWORK_VERIFY_RAIN_WINDOW)('retains the real rainfall scale and explains an empty overlap across locations',async()=>{
    const source=JSON.parse(readFileSync(process.env.EWORK_VERIFY_RAIN_WINDOW,'utf8'))
    const archived=source.cards?.find(c=>c.status==='completed'&&c.output?.html?.includes('下一小时降水量'))?.output??source.output
    const {data,reading}=readTemplateModel(archived)
    expect(data.sources.some(s=>s.label.startsWith('MET Norway'))).toBe(true)
    expect(data.columns).toHaveLength(3)
    expect(data.rows.every(r=>Number.isFinite(r[1])&&Number.isFinite(r[2])&&r[1]+r[2]>0)).toBe(true)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=k=>host.locator('[data-key="'+k+'"]')
      const note=await host.locator('.rain-check').textContent()
      expect(note).toContain('0 / '+data.rows.length)
      const continuous=[1,2].filter(i=>data.rows.every(row=>row[i]>0))
      for(const i of continuous)expect(note).toContain(data.columns[i].split(' 下一小时')[0])
      expect(note).toContain(continuous.length?'全程有降水':'时段未重合')
      await page.setViewportSize({width:248,height:420})
      await host.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
      const top=await host.locator('.rain-title').evaluate(head=>{
        const title=head.querySelector('strong').getBoundingClientRect(),edit=head.querySelector('button').getBoundingClientRect()
        return [Math.abs((title.top+title.bottom-edit.top-edit.bottom)/2),head.scrollWidth-head.clientWidth]
      })
      expect(top[0]).toBeLessThan(2)
      expect(top[1]).toBeLessThanOrEqual(1)
      await page.setViewportSize({width,height:416})
      await key('angle-trace').click()
      expect(await host.locator('.dry-trace').count()).toBe(0)
      expect(await host.locator('.plot-axis:visible').count()).toBe(1)
      const seen=await host.locator('.field>svg>rect').evaluateAll(list=>list.map(r=>Number(r.getAttribute('height'))))
      expect(seen.length).toBe(data.rows.length*2)
      expect(seen.filter(h=>h===2).length).toBe(data.rows.flatMap(r=>r.slice(1)).filter(v=>v===0).length)
      await key('angle-pair').click()
      expect(await host.locator('.bridge.level').count()).toBe(0)
      const peer=host.locator('.fixed-peers').first()
      const sep=await peer.evaluate(head=>{
        const css=getComputedStyle(head.nextElementSibling)
        return [css.borderTopWidth,css.borderInlineStartWidth]
      })
      expect(sep).toEqual(width>600?['0px','1px']:['1px','0px'])
      await key('swap').click()
      expect(await peer.locator('.peer').first().innerText()).toContain(data.columns[2].split(' 下一小时')[0])
    })
  },45000)

  // The two paths must contain the rejected tool call and a completed
  // online client receipt for the same request. Never fill in missing rates.
  it.runIf(process.env.EWORK_VERIFY_REJECTED_FX&&process.env.EWORK_VERIFY_RECOVERED_FX)('replays a rejected ECB binding against its real online chart and dated quotes',async()=>{
    const read=path=>JSON.parse(readFileSync(path,'utf8'))
    const {request,sequence}=read(process.env.EWORK_VERIFY_REJECTED_FX)
    const rejected=sequence.find(t=>t.name==='research_workbench_create'&&t.message?.includes('来源模式只填写'))
    expect(rejected).toBeDefined()
    const dir=process.env.EWORK_VERIFY_RECOVERED_FX
    expect(read(dir+'/observed.json').request).toBe(request)
    const [saved]=read(dir+'/native.json')
    expect(saved.state).toBe('completed')
    const {normalizeBoundSourceHints,expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const fixed=normalizeBoundSourceHints(rejected.arguments,request)
    const plan=validateWorkbench(expandWorkbenchBindings({...fixed,originalRequest:request,requestId:'ecb-replay'},request))
    expect(plan.panels).toHaveLength(1)
    const [panel]=plan.panels
    expect(panel.publicData).toEqual(saved.publicData)
    expect(panel.publicData.intervalMinutes).toBe(1440)
    const reading=panelComposition(panel,request,[panel])
    expect(reading).toEqual(saved.reading)
    const {data}=readTemplateModel(JSON.parse(saved.finalOutput))
    expect(data.sources.some(s=>new URL(s.url).hostname.endsWith('.ecb.europa.eu'))).toBe(true)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    const {amounts}=panel.publicData
    const quote=(currency,j)=>data.detailRows[j][data.detailColumns.indexOf('EUR/'+currency)]
    const value=({amount,currency},j)=>amount*quote('CNY',j)/quote(currency,j)
    expect(data.labels.length).toBeGreaterThan(1)
    await verify({data,output},async f=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      const date=key('date')
      const entries=host.locator('.trace-fixings button')
      await entries.first().waitFor()
      expect(await entries.count()).toBe(amounts.length)
      for(const [j,day] of data.labels.entries()){
        await date.selectOption(String(j))
        expect(data.detailRows[j][0]).toBe(day)
        const values=await entries.locator('.converted').allTextContents()
        for(const [i,item] of amounts.entries()){
          const amount=value(item,j)
          expect(values[i]).toBe(amount.toFixed(4))
          expect(data.detailRows[j][1+amounts.length+i]).toBeCloseTo(amount,7)
          expect(data.series[i].values[j]).toBeCloseTo(100*(amount/value(item,0)-1),3)
        }
      }
      const j=Math.floor(data.labels.length/2)
      await date.selectOption(String(j))
      await key('angle-rank').click()
      const order=data.series.map((s,i)=>({i,n:s.values[j]})).sort((a,b)=>b.n-a.n)
      expect(await host.locator('button.fix-order-line').evaluateAll(rows=>rows.map(r=>r.dataset.key))).toEqual(order.map(r=>'fix-order-'+r.i))
      await key('angle-fixings').click()
      expect(await host.locator('.fixing-report tbody tr').count()).toBe(data.labels.length)
      expect(await host.locator('.fixing-scroll tr[aria-current]').textContent()).toContain(data.labels[j])
      await host.getByRole('button',{name:'汇率走势',exact:true}).click()
      expect(await date.inputValue()).toBe(String(j))
      await f.locator('button.component-reading-toggle').click()
      await f.locator('button[data-source-day]').click()
      expect(await f.locator('.source-calendar select').inputValue()).toBe(data.labels[j])
      expect(await f.locator('.source-fixing .source-base').textContent()).toContain(quote('CNY',j)+' CNY')
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_DAILY_FX)('keeps genuine ECB labels, amounts and codes together across the table breakpoints',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_DAILY_FX,'utf8'))
    const {output}=cards.find(c=>c.type==='chart'&&c.status==='completed')
    const {data}=readTemplateModel(output)
    expect(data.sources.some(s=>new URL(s.url).hostname.endsWith('ecb.europa.eu'))).toBe(true)
    const columns=data.detailColumns.filter(name=>/^\d+ [A-Z]{3} 折合/u.test(name))
    expect(columns.length).toBeGreaterThan(1)
    await verify({data,output:JSON.stringify(output)},async(f,_,width,page)=>{
      const trace=f.locator('[data-reading-composition] .trace-fixings')
      await trace.locator('button').first().waitFor()
      for(const w of width<400?[206,237,270,335,463,472]:[562,575,595,732]){
        await page.setViewportSize({width:w,height:680})
        const info=await trace.evaluate(async grid=>{
          await document.fonts.ready
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
          const rows=[...grid.querySelectorAll('button')]
          const label=row=>row.querySelector('.series-label')
          const edges=row=>[...row.children].filter(n=>n.offsetWidth).map(n=>Math.round(n.getBoundingClientRect().right))
          const oneLine=node=>{
            const range=document.createRange()
            range.selectNodeContents(node)
            const boxes=[...range.getClientRects()]
            return boxes.every(b=>Math.abs(b.top-boxes[0].top)<2)
          }
          return {
            fits:grid.scrollWidth<=grid.clientWidth+1&&rows.every(r=>r.scrollWidth<=r.clientWidth+1&&
              edges(r).join()===edges(grid.firstElementChild).join()&&label(r).scrollWidth<=label(r).clientWidth+1),
            names:rows.map(r=>label(r).innerText.replace(/\s+/gu,' ')),
            intact:rows.every(r=>[...label(r).querySelectorAll(':scope > span')].every(oneLine)),
            heights:rows.map(r=>r.offsetHeight)
          }
        })
        expect(info.fits,w+'px').toBe(true)
        expect(info.intact,w+'px').toBe(true)
        expect(Math.max(...info.heights)-Math.min(...info.heights)).toBeLessThanOrEqual(1)
        for(const [i,name]of columns.entries())expect(info.names[i]).toContain(name.split(' 折合')[0])
      }
    })
  },30000)

  it.runIf(process.env.EWORK_VERIFY_FOCUS_RATES)('keeps the selected ECB amount and percentage with their dates and the cursor off the axis',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FOCUS_RATES,'utf8'))
    const card=cards.find(c=>c.status==='completed'&&c.type==='chart')
    const {data}=readTemplateModel(card.output)
    expect(data.sources.some(s=>new URL(s.url).hostname.endsWith('ecb.europa.eu'))).toBe(true)
    const {labels,detailRows,detailColumns}=data
    await verify({data,output:JSON.stringify(card.output)},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      await host.locator('[data-key="angle-focus"]').click()
      const panel=host.locator('.focus:not(.with-extremes)')
      const plot=panel.locator('.plot'),field=panel.locator('.focus-field')
      const read=async(i,j)=>{
        const currency=data.series[i].name.split('/')[0]
        const amount=detailColumns.find(s=>s.endsWith(' '+currency+' 折合（元）')).split(' ')[0]
        const row=detailRows[j],get=k=>row[detailColumns.indexOf(k)]
        const value=Number(amount)*get('EUR/CNY')/(currency==='EUR'?1:get('EUR/'+currency))
        expect(await plot.getAttribute('aria-valuenow')).toBe(String(j+1))
        expect(await panel.locator('.focus-at .hint').textContent()).toBe(labels[j])
        const shown=await panel.locator('.focus-at b').textContent()
        expect(Number.parseFloat(shown.replaceAll(',',''))).toBeCloseTo(value,4)
        expect(await panel.locator('.focus-rate .hint').textContent()).toContain(labels[0])
        expect(parseFloat(await panel.locator('.focus-rate b').textContent())).toBeCloseTo(data.series[i].values[j],2)
      }
      for(const [i] of data.series.entries()){
        await panel.locator('[data-key="subject"]').selectOption(String(i))
        await plot.press('Home')
        await read(i,0)
        await plot.press('ArrowRight')
        await read(i,1)
        await plot.press('End')
        await read(i,labels.length-1)
      }
      for(const w of width<500?[width,330,206]:[width,462]){
        await page.setViewportSize({width:w,height:416})
        const graph=field.locator('svg.trace')
        await graph.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
        const box=await graph.boundingBox()
        await graph.hover({position:{x:box.width/2,y:box.height/2}})
        const m=await panel.evaluate(root=>{
          const box=e=>e.getBoundingClientRect()
          const dates=root.querySelector('.focus-dates')
          const ticks=[...dates.children].filter(t=>getComputedStyle(t).visibility==='visible').map(box)
          const cursor=root.querySelector('.peak-cursor')
          const rules=[...root.querySelectorAll('svg.trace line[x1="0"]')].map(line=>box(line).top)
          const labels=[...root.querySelectorAll('.range span')]
          const aligned=labels.every(node=>{
            const range=document.createRange()
            range.selectNodeContents(node)
            const {top,bottom}=range.getBoundingClientRect()
            return rules.some(y=>Math.abs(y-(top+bottom)/2)<1.6)&&node.textContent.endsWith('%')
          })
          return {aligned,shown:!cursor.hidden,stops:box(cursor).bottom<=box(dates).top,
            count:ticks.length,separate:ticks.every((t,i)=>!i||t.left>=ticks[i-1].right+4),
            fits:root.scrollWidth<=root.clientWidth+1}
        })
        expect(m.count).toBeGreaterThanOrEqual(w>400?5:2)
        expect(m).toMatchObject({aligned:true,shown:true,stops:true,separate:true,fits:true})
      }
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_CONVERSION_FEED)('keeps a single synchronized date above daily ECB lines and groups visible amounts',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_CONVERSION_FEED,'utf8'))
    const card=saved.cards.find(c=>c.type==='chart'&&c.status==='completed')
    const {data}=readTemplateModel(card.output)
    expect(data.sources.some(s=>new URL(s.url).hostname.endsWith('ecb.europa.eu'))).toBe(true)
    await verify({data,output:JSON.stringify(card.output)},async(f,model,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=name=>host.locator('[data-key="'+name+'"]')
      await control('original').click()
      const date=control('date'),chart=f.locator('svg.template-chart')
      const items=f.locator('.chart-readout-series'),legend=f.locator('.legend button[data-chart-series]')
      expect(await date.count()).toBe(1)
      expect(await f.locator('.chart-dates:visible').count()).toBe(0)
      const at=async i=>{
        expect(await date.inputValue()).toBe(String(i))
        expect(await date.getAttribute('title')).toContain(data.labels[i])
        expect(await f.locator('.chart-readout-category').textContent()).toBe(data.labels[i])
        expect(await control('next').isDisabled()).toBe(i===data.labels.length-1)
        expect(await control('prev').isDisabled()).toBe(i===0)
      }
      await date.selectOption('0')
      await at(0)
      await chart.focus()
      await page.keyboard.press('ArrowRight')
      await at(1)
      await page.keyboard.press('End')
      await at(data.labels.length-1)
      await control('prev').click()
      await at(data.labels.length-2)
      await control('original-matrix').click()
      expect(await date.inputValue()).toBe(String(data.labels.length-2))
      await control('original').click()
      await at(data.labels.length-2)
      const ratios=await chart.evaluate(svg=>{
        const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
        const lum=color=>{
          ctx.fillStyle=color;ctx.fillRect(0,0,1,1)
          const c=Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3),v=>v/255)
            .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
          return c[0]*.2126+c[1]*.7152+c[2]*.0722
        }
        const bg=lum(getComputedStyle(document.body).backgroundColor)
        return [...svg.querySelectorAll('.plot-line')].map((line,i)=>{
          const key=document.querySelectorAll('.legend button[data-chart-series] i')[i]
          const stroke=getComputedStyle(line).stroke
          const n=lum(stroke)
          return [(Math.max(bg,n)+.05)/(Math.min(bg,n)+.05),n,lum(getComputedStyle(key).backgroundColor)]
        })
      })
      expect(ratios.length).toBe(model.series.length)
      for(const [ratio,n,key] of ratios){
        expect(n).toBeCloseTo(key,4)
        expect(ratio).toBeGreaterThanOrEqual(3)
      }
      for(const w of [width,228,295,351,416,688,851]){
        await page.setViewportSize({width:w,height:580})
        await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
        expect(await items.count()).toBe(model.series.length)
        const layout=await legend.evaluateAll(els=>els.map(el=>{
          const x=el.getBoundingClientRect(),a=getComputedStyle(el,'::after')
          return {dx:document.documentElement.scrollWidth-innerWidth,over:Math.max(el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight),
            text:a.content,height:x.height,top:x.top,bottom:x.bottom,left:x.left,right:x.right,
            rule:getComputedStyle(el,'::before').borderInlineStartWidth}
        }))
        const values=await items.locator('.chart-amount').allTextContents()
        expect(layout).toHaveLength(values.length)
        for(const [i,b] of layout.entries()){
          expect(Math.max(b.dx,b.over)).toBeLessThanOrEqual(1)
          expect(b.rule).toBe('1px')
          expect(b.height).toBeGreaterThanOrEqual(24)
          expect(b.text).toContain(values[i])
          expect(layout.filter(c=>Math.abs(c.top-b.top)<1).every(c=>Math.abs(c.bottom-b.bottom)<1)).toBe(true)
          expect(layout.slice(i+1).every(c=>c.top>=b.bottom-1||c.left>=b.right-1)).toBe(true)
        }
        expect(await f.locator('.chart-readout').evaluate(el=>el.offsetHeight)).toBe(1)
        await legend.nth(1).click()
        expect(await items.count()).toBe(model.series.length-1)
        await legend.nth(1).click()
        await at(data.labels.length-2)
      }
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_ORIGINAL_CHART)('refits original plot and matrix after changing an analysis tab without keeping the previous height',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_ORIGINAL_CHART,'utf8'))
    const card=saved.cards[Number(process.env.EWORK_VERIFY_ORIGINAL_INDEX??0)]
    expect(card.status).toBe('completed')
    const {data,reading}=readTemplateModel(card.output)
    expect(data.type).toBe('chart')
    expect(reading.rows.length).toBeGreaterThan(0)
    const output=JSON.stringify(card.output)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=name=>host.locator('.switches [data-key="'+name+'"]')
      const ready=()=>host.evaluate(async()=>{
        await document.fonts.ready
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
        // Include a complete 180 ms measurement cycle after the final
        // ResizeObserver notification, including an unchanged size.
        await new Promise(r=>setTimeout(r,220))
      })
      const reports=()=>page.evaluate(()=>window.latestReadingSize)
      const geometry=()=>host.evaluate(()=>({content:Math.ceil(document.body.getBoundingClientRect().height),height:innerHeight,width:innerWidth}))
      const select=async name=>{
        await key(name).click()
        await ready()
        expect(await key(name).getAttribute('aria-pressed')).toBe('true')
        const size=await reports()
        expect(size?.intrinsicMetrics).toBe(true)
        expect(size.width).toBe(width)
        expect(size.height).toBeGreaterThan(120)
        return size.height
      }
      for(const tab of ['original','original-matrix']){
        const heights=[]
        for(const previous of [602,252]){
          await page.setViewportSize({width,height:previous})
          await host.locator('.switches .mode:not([data-key^=original])').first().click()
          await ready()
          const target=await select(tab)
          heights.push(target)
          await page.setViewportSize({width,height:target})
          await ready()
          const {content,height}=await geometry()
          expect(Math.abs(content-height),tab+' visual gap').toBeLessThanOrEqual(6)
          expect(Math.abs((await reports()).height-target),tab+' height drift').toBeLessThanOrEqual(1)
          expect(await f.locator(tab==='original'?'svg.template-chart':'.comparison-map').isVisible()).toBe(true)
        }
        expect(Math.abs(heights[0]-heights[1]),tab+' height depends on previous tab').toBeLessThanOrEqual(1)
        const toggle=f.locator('button.component-reading-toggle')
        await toggle.click()
        await ready()
        expect(await toggle.getAttribute('aria-expanded')).toBe('true')
        const open=await reports()
        expect(open.height).toBeGreaterThan(heights[0])
        await page.setViewportSize({width,height:open.height})
        await ready()
        expect(Math.abs((await geometry()).content-open.height),tab+' expanded gap').toBeLessThanOrEqual(6)
        expect(Math.abs((await reports()).height-open.height),tab+' expanded drift').toBeLessThanOrEqual(1)
        await toggle.click()
        await ready()
        expect(Math.abs((await reports()).height-heights[0]),tab+' collapse').toBeLessThanOrEqual(1)
      }
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_DRY_HOURS)('keeps every dry forecast hour selectable without an empty scale or oversized zero-difference plot',async()=>{
    const board=JSON.parse(readFileSync(process.env.EWORK_VERIFY_DRY_HOURS,'utf8'))
    const archived=board.cards.find(c=>c.status==='completed'&&c.output?.html?.includes('下一小时降水量'))
    const {data,reading}=readTemplateModel(archived.output)
    expect(data.sources.some(s=>s.label.startsWith('MET Norway'))).toBe(true)
    expect(data.rows.length).toBeGreaterThan(12)
    expect(data.columns).toHaveLength(3)
    expect(data.rows.every(row=>row[1]===0&&row[2]===0)).toBe(true)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=value=>host.locator('[data-key="'+value+'"]')
      const last=data.rows.length-1
      const time=async i=>{
        expect(await key('date').inputValue()).toBe(String(i))
        expect(await key('trace-reader').getAttribute('aria-valuetext')).toContain(data.rows[i][0])
      }
      await key('angle-trace').click()
      const band=host.locator('.dry-trace .field')
      expect(await host.locator('.dry-trace .plot-axis:visible').count()).toBe(0)
      expect(await host.locator('.dry-slot').count()).toBe(data.rows.length)
      expect(await band.evaluate(el=>el.clientHeight)).toBeLessThanOrEqual(44)
      expect(await host.locator('.dry-note').textContent()).toContain('无降水')
      const slider=key('trace-reader')
      await slider.press('End')
      await time(last)
      await slider.press('ArrowLeft')
      await time(last-1)
      const box=await slider.boundingBox()
      await slider.click({position:{x:box.width*5.5/data.rows.length,y:box.height/2}})
      await time(5)
      await key('angle-pair').click()
      expect(await host.locator('.mark[aria-pressed=true]').getAttribute('data-key')).toBe('bridge-5')
      expect(await host.locator('.bridge').evaluate(el=>el.clientHeight)).toBeLessThanOrEqual(52)
      await key('bridge-7').click()
      await key('angle-trace').click()
      await time(7)
      await page.setViewportSize({width:248,height:364})
      await host.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
      expect(await host.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0)
      await time(7)
      await page.setViewportSize({width,height:416})
      await key('original').click()
      expect(await f.locator('table:visible tbody tr:visible').count()).toBeGreaterThan(0)
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_HOURLY_ROLL)('restores the selected hour and edited thresholds after the forecast window actually advances',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const [before,after]=JSON.parse(process.env.EWORK_VERIFY_HOURLY_ROLL).map(file=>{
      const model=readTemplateModel(JSON.parse(readFileSync(file,'utf8')))
      const {data,reading}=model
      return {data,reading,output:composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)}
    })
    expect(after.data.rows[0][0]>before.data.rows[0][0]).toBe(true)
    expect(after.reading).toEqual(before.reading)
    const stamps=data=>data.rows.map(r=>r[0])
    const next=stamps(after.data)
    const prior=stamps(before.data)
    const common=prior.filter(t=>next.includes(t)).at(-2)
    expect(common).toBeTruthy()
    const saved=new Map()
    const state=host=>host.evaluate(n=>JSON.parse(n.dataset.workbenchChartView))
    await verify(before,async(f,data,width)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      await control('band-weekend').click()
      const low=control('band-low'),newLow=String(Number(await low.inputValue())-1)
      await low.fill(newLow)
      await low.press('Enter')
      await control('date').selectOption(String(prior.indexOf(common)))
      const selection=await state(host)
      expect(selection.t).toBe(common)
      expect(selection.q.weatherPair.weekendsOnly).toBe(false)
      await control('latest').click()
      const start=await state(host)
      expect(start.t).toBe('')
      saved.set(width,{selection,start,newLow})
    })
    await verify(after,async(f,data,width)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const restore=detail=>host.evaluate((el,state)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail:state})),detail)
      const {selection,start,newLow}=saved.get(width)
      for(const [view,tick] of [[start,next[0]],[selection,common]]){
        await restore(view)
        expect(await control('date').inputValue()).toBe(String(next.indexOf(tick)))
        expect(await control('band-low').inputValue()).toBe(newLow)
        expect(await control('band-weekend').getAttribute('aria-pressed')).toBe('false')
        const row=data.rows[next.indexOf(tick)]
        expect(await host.locator('.band-place b').allTextContents()).toEqual([row[2],row[4]].map(v=>v+' °C'))
        expect((await state(host)).q).toEqual(view.q)
        const rules=view.q.rows
        const floor=rules.find(r=>r.op==='gte').b,cap=rules.find(r=>r.op==='lte').b
        const count=data.rows.filter(([,p1,a,p2,b])=>!p1&&!p2&&[a,b].every(v=>Number.isFinite(v)&&floor<=v&&v<=cap)).length
        const groups=await host.locator('.band-buckets button .points').allTextContents()
        expect(groups.reduce((n,s)=>n+parseInt(s),0)).toBe(count)
        expect(await host.locator('.instrument-time').textContent()).toBe(data.asOf)
      }
    })
  },40000)

  it('checks both urban forecasts on the same clock and edits one common temperature band',async()=>{
    const text='我在上海和杭州之间选周末跑步的时间，帮我搭个以后也能看的研究看板。接 MET Norway 对照两个市中心未来 48 小时的天气，哪几个连续时段两边下一小时降水都是 0 毫米，气温都在 3 至 12 度？能自己调整温度条件，时间统一按北京时间。'
    const {views,note}=planningBindings(text)
    expect(views).toHaveLength(1)
    const [v]=views
    expect(note).toContain('周末')
    expect(v.publicData).toMatchObject({locations:['上海','杭州'],timeZone:'Asia/Shanghai',intervalMinutes:60,
      hourlyFields:['precipitation_1h','air_temperature']})
    expect(v.publicData.requests.map(q=>JSON.parse(q.parameters_json))).toEqual([
      {lat:31.2184,lon:121.4346,limit:48},{lat:30.2519,lon:120.1681,limit:48}])
    await observation(text,'两地出发时点',async({data,host,control,view,page})=>{
      expect(data.sources.some(s=>s.label.includes('Natural Earth'))).toBe(true)
      expect(data.rows).toHaveLength(48)
      const low=control('band-low'),high=control('band-high'),weekend=control('band-weekend')
      const check=async(a,b,only)=>{
        expect(await low.inputValue()).toBe(String(a))
        expect(await high.inputValue()).toBe(String(b))
        expect(await weekend.getAttribute('aria-pressed')).toBe(String(only))
        const hits=data.rows.flatMap(([t,p1,v1,p2,v2],i)=>{
          const dow=new Date(t.replace(' ','T')+'Z').getUTCDay()
          return (!only||dow===0||dow===6)&&p1===0&&p2===0&&[v1,v2].every(x=>Number.isFinite(x)&&a<=x&&x<=b)?[i]:[]
        })
        const runs=[]
        for(const i of hits){
          if(!runs.length||runs.at(-1).at(-1)+1!==i)runs.push([])
          runs.at(-1).push(i)
        }
        expect(await host.locator('.band-buckets button .points').allTextContents()).toEqual(runs.map(r=>r.length+' 个整点'))
        const marks=await host.locator('.band-plot [data-hit]').evaluateAll(els=>els.flatMap((e,i)=>e.dataset.hit==='true'?[i]:[]))
        expect(marks).toEqual(hits)
        expect(await host.locator('.band-place').count()).toBe(2)
        const ranges=runs.flatMap(run=>[2,4].map(col=>{
          const values=run.map(i=>data.rows[i][col]),lo=Math.min(...values),hi=Math.max(...values)
          return (lo===hi?'':lo+' – ')+hi+' °C'
        }))
        expect(await host.locator('.band-buckets button .band-extent').allTextContents()).toEqual(ranges)
        expect(await host.locator('.instrument-time').textContent()).toBe(data.asOf)
        expect(await host.locator('.publication .published-at').count()).toBe(data.asOf.split('；').length)
        const layout=await host.locator('.analysis').evaluate(n=>{
          const box=sel=>n.querySelector(sel).getBoundingClientRect()
          const [min,max,save,filter,stamp]=['.band-inputs input','.band-inputs label:last-of-type input','[data-key=band-apply]','[data-key=band-weekend]','.published-at'].map(box)
          const frame=n.getBoundingClientRect()
          const values=[...n.querySelectorAll('.band-place b')].map(e=>e.getBoundingClientRect())
          const caption=box('.publication>span:first-child')
          const limits=[...n.querySelectorAll('.band-buckets button .band-extent')]
          const cols=[...n.querySelectorAll('.band-columns .band-extent')]
          const align=limits.every((item,i)=>!item.offsetWidth||
            item.scrollWidth<=item.clientWidth+1&&Math.abs(item.getBoundingClientRect().right-cols[i%2].getBoundingClientRect().right)<=1)
          return {align,gap:Math.abs(caption.top-stamp.top)>3?0:stamp.left-caption.right,
            width:n.scrollWidth-n.clientWidth,allFit:[min,max,save,filter,stamp].every(b=>b.left>=frame.left-1&&b.right<=frame.right+1),
            stamp:stamp.height,range:Math.abs(min.top-max.top),actions:Math.abs(save.top-filter.top),
            degrees:Math.abs(values[1].top-values[0].top)<2||Math.abs(values[0].right-values[1].right)<2}
        })
        expect(layout.width).toBeLessThanOrEqual(1)
        expect(layout.allFit).toBe(true)
        expect(layout.stamp).toBeLessThan(22)
        expect(layout.align).toBe(true)
        expect(layout.gap).toBeLessThan(92)
        expect(layout.range).toBeLessThan(2)
        expect(layout.actions).toBeLessThan(2)
        expect(layout.degrees).toBe(true)
      }
      await check(3,12,true)
      await weekend.click()
      await check(3,12,false)
      await low.fill('-12')
      await high.fill('20')
      await high.press('Enter')
      await check(-12,20,false)
      await control('band-plot').press('Home')
      const first=data.rows[0]
      for(const [i,name]of ['上海','杭州'].entries()){
        const item=host.locator('.band-place').nth(i)
        const text=await item.textContent()
        expect(text).toContain(name)
        expect(text).toContain(String(first[i*2+1]))
        expect(text).toContain(String(first[i*2+2]))
      }
      const original=await view()
      await low.fill('23')
      expect(await control('band-apply').isDisabled()).toBe(true)
      await low.press('Escape')
      expect(await view()).toEqual(original)
      for(const width of [225,241,274,292,300,304,312,321,370,389,402,488,522,671,1008]){
        await page.setViewportSize({width,height:624})
        await check(-12,20,false).catch(error=>{error.message+=' (width '+width+')';throw error})
      }
    })
  },60000)

  it('recomputes departure groups from real next-hour precipitation and instantaneous wind during direct edits',async()=>{
    const text='给我搭个下班前看的看板。我在上海市中心，接下来两天想骑车，哪几个连续的小时不会下雨、风速还小于 5 米每秒？把能出门的时段挑出来，我想随手改这个上限。'
    const {views,note}=planningBindings(text)
    expect(views).toHaveLength(1)
    const [v]=views
    expect(note).toContain('起点风速')
    expect(v.publicData).toMatchObject({locations:['上海'],timeZone:'Asia/Shanghai',intervalMinutes:60,hourlyFields:['precipitation_1h','wind_speed']})
    expect(JSON.parse(v.publicData.requests[0].parameters_json)).toEqual({lat:31.2184,lon:121.4346,limit:48})
    await observation(text,'出发时点',async({data,host,control,view,width,page})=>{
      expect(data.sources[0].url).toContain('lat=31.2184&lon=121.4346')
      expect(data.asOf).toContain('上海市区代表点')
      expect(data.rows.length).toBe(48)
      const input=control('wind-limit')
      const check=async value=>{
        const good=data.rows.flatMap(([,rain,wind],i)=>rain===0&&Number.isFinite(wind)&&wind<value?[i]:[])
        expect(await host.locator('.hour-slots i').evaluateAll(nodes=>nodes.flatMap((n,i)=>n.dataset.hit==='true'?[i]:[]))).toEqual(good)
        const groups=[]
        for(const i of good){
          if(!groups.length||groups.at(-1).at(-1)+1!==i)groups.push([])
          groups.at(-1).push(i)
        }
        expect(await host.locator('.departure-list button').count()).toBe(groups.length)
        expect((await view()).q.rows.map(r=>r.b)).toEqual([0,value])
        expect(Number(await input.inputValue())).toBe(value)
        const choose=control('departure-run')
        if(groups.length>1&&await choose.isVisible()){
          await choose.selectOption(String(groups.at(-1)[0]))
          expect(await control('date').inputValue()).toBe(String(groups.at(-1)[0]))
        }
        if(groups.length&&await control('hour-first').isVisible()){
          await control('hour-first').click()
          const first=groups.reduce((a,b)=>a.length>=b.length?a:b)[0]
          expect(await control('date').inputValue()).toBe(String(first))
        }
        expect(await host.locator('.analysis').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
      }
      expect(await host.locator('.hour-rule').count()).toBe(data.rows.every(r=>r[1]===0)?1:2)
      await check(5)
      await control('wind-down').click()
      await check(4.5)
      await input.press('ArrowUp')
      await check(5)
      await input.fill('0')
      await input.press('Enter')
      await check(0)
      await input.fill('-2')
      expect(await input.getAttribute('aria-invalid')).toBe('true')
      await input.press('Escape')
      await check(0)
      await input.fill('3.5')
      await input.press('Tab')
      await check(3.5)
      await input.fill('')
      await input.pressSequentially('4.55')
      await check(4.55)
      await page.setViewportSize({width:width>400?524:270,height:321})
      await control('original').click()
      await control('analysis').click()
      await check(4.55)
      await control('where-edit').click()
      await control('where-reset').click()
      await check(5)
    })
  },60000)

  it('evaluates editable predicates from the requested units on each actual forecast hour',async()=>{
    await observation('用 MET Norway 比较广州(23.1291,113.2644)和深圳(22.5431,114.0579)未来24小时气温和风速，北京时间。标出广州气温低于16℃且深圳风速不超过5米每秒的时段，每小时更新','通勤条件',
      async({data,control,view,host})=>{
        const hits=()=>host.locator('.predicate-matches button').evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.key.split('-').pop())))
        const times=f=>data.rows.flatMap((r,i)=>f(r[1],r[4])?[i]:[])
        expect((await view()).q).toMatchObject({join:'all',rows:[
          {a:['气温','°C','广州'],op:'lt',b:16},{a:['风速','m/s','深圳'],op:'lte',b:5}
        ]})
        expect(await hits()).toEqual(times((t,w)=>t<16&&w<=5))
        await control('where-edit').click()
        await control('where-join').selectOption('1')
        await control('where-value-0').fill('bad')
        await control('where-apply').click()
        expect(await control('where-value-0').getAttribute('aria-invalid')).toBe('true')
        await control('where-value-0').fill(String(data.rows[0][1]))
        await control('where-op-0').selectOption('1')
        await control('where-apply').click()
        const chosen=times((t,w)=>t>=data.rows[0][1]||w<=5)
        expect(await hits()).toEqual(chosen)
        const marks=()=>host.locator('.hour-slots i').evaluateAll(list=>list.flatMap((v,i)=>v.dataset.hit==='true'?[i]:[]))
        expect(await marks()).toEqual(chosen)
        const runs=[]
        for(const j of chosen){
          const at=k=>Date.parse(data.rows[k][0].replace(' ','T')+'Z')
          if(!runs.length||at(j)-at(runs.at(-1).at(-1))!==3600000)runs.push([])
          runs.at(-1).push(j)
        }
        const first=runs.reduce((a,b)=>a.length>=b.length?a:b)[0]
        await control('hour-first').click()
        expect(await control('date').inputValue()).toBe(String(first))
        await control('original').click()
        await control('analysis').click()
        expect(await marks()).toEqual(chosen)
        expect(await host.locator('.hour-focus b').textContent()).toContain(data.rows[first][0])
        await control('where-hit-'+chosen.at(-1)).click()
        expect(await control('date').inputValue()).toBe(String(chosen.at(-1)))
        await control('where-ledger').press('Home')
        expect(await control('date').inputValue()).toBe('0')
        await control('where-ledger').press('ArrowRight')
        expect(await control('date').inputValue()).toBe('1')
        await control('where-edit').click()
        await control('where-reset').click()
        expect(await hits()).toEqual(times((t,w)=>t<16&&w<=5))
      })
  },65000)

  it.runIf(process.env.EWORK_VERIFY_PORTS)('shows actual annual coverage before offering comparable endpoints on the extra view',async()=>{
    const board=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PORTS,'utf8'))
    expect(board.plan.dataMode).toBe('source')
    const {data,reading}=readTemplateModel(board.cards[0].output)
    expect(data.sources[0].url).toContain('IS.SHP.GOOD.TU')
    const common=data.labels.flatMap((t,i)=>data.series.every(s=>Number.isFinite(s.values[i]))?[i]:[])
    const a=common[0],b=common.at(-1)
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      await key('angle-slope').click()
      const period=()=>key('end-from').locator('option:checked').textContent()
      expect(await period()).toBe(data.labels[0])
      expect(await host.locator('.end-gap span').getAttribute('data-period')).toBe(data.labels[0]+'–'+data.labels[a-1])
      expect(await host.locator('.end-strip svg circle').count()).toBe(data.series[0].values.filter(Number.isFinite).length)
      const gaps=data.series.map(s=>s.values[b]-s.values[a])
      expect(Math.min(...gaps)).toBeGreaterThan(0)
      await key('end-common').click()
      expect(await period()).toBe(data.labels[a])
      expect(await host.locator('.end-gap').count()).toBe(0)
      for(const [i,gap] of gaps.entries()){
        const bar=key('end-row-'+i).locator('.end-bar i')
        const position=await bar.evaluate(v=>[parseFloat(v.style.left),parseFloat(v.style.width)])
        expect(position[0]).toBe(0)
        expect(position[1]).toBeCloseTo(gap/Math.max(...gaps)*100,4)
      }
      for(const w of [width,205,233,302]){
        await page.setViewportSize({width:w,height:416})
        await expect.poll(()=>host.locator('.end-years').evaluate(g=>
          g.firstElementChild.offsetTop-g.lastElementChild.offsetTop)).toBe(0)
        await expect.poll(()=>host.locator('header').evaluate(n=>n.offsetHeight)).toBeLessThan(75)
        expect(await host.evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1)
      }
      await key('date-clear').click()
      expect(await period()).toBe(data.labels[0])
      expect(await host.locator('.end-gap').count()).toBe(1)
      // A leading run of absent records must keep its calendar width.
      // The missing-period annotation is not a zero or an input blocker.
      await key('original').click()
      const svg=f.locator('svg.template-chart')
      const gap=svg.locator('.period-gap')
      const hits=svg.locator('.hit')
      const header=f.locator('.chart-readout-category')
      const values=f.locator('.chart-amount strong')
      expect(data.series.every(s=>s.values.slice(0,a).every(v=>v===null))).toBe(true)
      for(const w of [width,204,222,238,285,326,368,378,411,499]){
        await page.setViewportSize({width:w,height:468})
        await expect.poll(()=>svg.evaluate(()=>innerWidth)).toBe(w)
        await gap.waitFor({state:'visible',timeout:2000})
        expect(await gap.locator('title').textContent()).toContain(data.labels[0]+'–'+data.labels[a-1])
        expect(await gap.locator('text').textContent()).toContain('无数据')
        await expect.poll(()=>svg.evaluate((svg,index)=>{
          const rect=e=>e.getBoundingClientRect()
          const column=i=>rect(svg.querySelector('.hit[data-point="'+i+'"]'))
          const area=rect(svg.querySelector('.period-gap rect')),label=rect(svg.querySelector('.period-gap text'))
          const bars=[...svg.querySelectorAll('g[data-series] rect[data-point]')]
          return Math.abs(area.left-column(0).left)<1&&Math.abs(area.right-column(index).left)<1&&
            label.left>=area.left&&label.right<=area.right&&bars.length>0&&bars.every(el=>{
              const group=column(Number(el.dataset.point)),bar=rect(el)
              return bar.left>=group.left&&bar.right<=group.right&&bar.width>=group.width*.21
            })
        },a)).toBe(true)
        await hits.nth(a-1).click()
        expect(await header.innerText()).toBe(data.labels[a-1])
        expect(await values.allTextContents()).toEqual(data.series.map(()=>'—'))
        await hits.nth(a).click()
        expect(await header.innerText()).toBe(data.labels[a])
        expect(await values.allTextContents()).toEqual(data.series.map(s=>s.values[a].toLocaleString('en-US')))
        expect(await values.evaluateAll(nodes=>nodes.every(n=>{
          const row=n.closest('.chart-readout-series'),amount=n.parentElement,rect=n.getBoundingClientRect()
          return rect.width>0&&row.scrollWidth<=row.clientWidth+1&&amount.scrollWidth<=amount.clientWidth+1&&
            rect.height<parseFloat(getComputedStyle(n).lineHeight)*1.5
        })),String(w)).toBe(true)
      }
      const hide=f.locator('.legend button[data-chart-series]').first()
      await hide.click()
      await expect.poll(()=>values.count()).toBe(data.series.length-1)
      expect(await gap.count()).toBe(1)
      await hits.nth(a-1).click()
      expect(await values.allTextContents()).toEqual(data.series.slice(1).map(()=>'—'))
      await hide.click()
      await expect.poll(()=>values.count()).toBe(data.series.length)
      expect(await header.innerText()).toBe(data.labels[a-1])
    })
  },35000)

  it.runIf(process.env.EWORK_VERIFY_PER_CAPITA)('shows the high, low and same-year gap on one cursor for actual annual per-capita amounts',async()=>{
    const board=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PER_CAPITA,'utf8'))
    const {data}=readTemplateModel(board.cards[0].output)
    const {views}=planningBindings(board.raw)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    expect(views[0].publicData.requests).toEqual(board.panel.publicData.requests)
    expect(data.sources[0].url).toContain('NY.GDP.PCAP.CD')
    const reading=panelComposition(board.panel,board.raw)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      const summary=kind=>key('answer-'+kind)
      for(const [j] of data.labels.entries()){
        await key('date').selectOption(String(j))
        const rank=data.series.filter(v=>Number.isFinite(v.values[j])).sort((a,b)=>b.values[j]-a.values[j])
        const hi=rank[0],lo=rank.at(-1)
        expect(await summary('lead').locator('.owner').textContent()).toBe(hi.name)
        expect(await summary('low').locator('.owner').textContent()).toBe(lo.name)
        const val=async kind=>Number.parseFloat((await summary(kind).locator('.big').textContent()).replaceAll(',',''))
        expect(await val('lead')).toBeCloseTo(hi.values[j],2)
        expect(await val('low')).toBeCloseTo(lo.values[j],2)
        expect(await val('gap')).toBeCloseTo(hi.values[j]-lo.values[j],2)
        await summary('low').click()
        expect(await host.locator('.trend-facts>div').innerText()).toContain(lo.name)
      }
      for(const w of [width,832,564,430,304,266,222]){
        await page.setViewportSize({width:w,height:550})
        const bad=await host.locator('.analysis').evaluate(node=>{
          const labels=[...node.querySelectorAll('.rank-totals .answer,.trend-facts>b,.trend-facts b')]
          return labels.some(b=>b.scrollWidth>b.clientWidth+1||b.innerText.split('\n').some(line=>line.trim()==='人'))
        })
        expect(bad,'amounts at '+w).toBe(false)
      }
    })
  },65000)

  it('sorts published population endpoints independently from the inspected country and restores both choices',async()=>{
    const raw='做个研究工作台，用世界银行数据对比中国、美国、日本、印度 2019–2024 年人口总数。按末年排名，再看比 2019 年增长多少人。固定历史区间。'
    const {views}=planningBindings(raw)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const panel={...views[0],title:'总人口'}
    const reading=panelComposition(panel,raw,[panel])
    expect(reading?.rows).toEqual(['endpoints: last'])
    const result=await preparePublicDataPanel({...panel,reading},client,AbortSignal.timeout(45000))
    expect(result.fixedHistory).toBeTruthy()
    const {data}=result
    expect(data.sources[0].url).toContain('SP.POP.TOTL')
    expect(data.labels).toHaveLength(6)
    expect(data.series).toHaveLength(4)
    const people=(name,j)=>data.detailRows.at(j)[data.detailColumns.indexOf(name+'（人）')]
    const names=data.series.map(s=>s.name)
    const ranked=fn=>[...names].sort((a,b)=>fn(b)-fn(a))
    await verify(result,async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="end-'+id+'"]')
      const order=()=>host.locator('.end-name').allTextContents()
      const active=()=>host.locator('.end-row[aria-pressed=true] .end-name').textContent()
      expect(await order()).toEqual(ranked(n=>people(n,-1)))
      await key('sort-base').press('Enter')
      expect(await order()).toEqual(ranked(n=>people(n,0)))
      expect(await active()).toBe((await order())[0])
      await host.locator('.end-row').nth(1).click()
      const pinned=await active()
      await key('sort-change').click()
      await key('from').selectOption({index:1})
      const net=n=>people(n,-1)-people(n,1)
      expect(await order()).toEqual(ranked(net))
      expect(await active()).toBe(pinned)
      expect(await host.locator('.end-net').innerText()).toContain(Math.abs(net(pinned)).toLocaleString('zh-CN')+' 人')
      await key('sort-change').press('Space')
      const state=await host.evaluate(node=>JSON.parse(node.dataset.workbenchChartView))
      await key('sort-level').click()
      await host.evaluate((node,detail)=>node.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),state)
      expect(await order()).toEqual(ranked(net).reverse())
      expect(await active()).toBe(pinned)
      expect(await key('from').locator('option:checked').textContent()).toBe(data.labels[1])
      for(const w of [width,265,319,460,461,530]){
        await page.setViewportSize({width:w,height:570})
        await host.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
        expect(await host.locator('.end-num,.end-sort,.end-grid,.end-result').evaluateAll(nodes=>
          nodes.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.className)),String(w)).toEqual([])
      }
    })
  },70000)

  it.runIf(process.env.EWORK_VERIFY_ANNUAL_RATES)('orders reported annual rates by the requested point decrease and selected years',async()=>{
    const board=JSON.parse(readFileSync(process.env.EWORK_VERIFY_ANNUAL_RATES,'utf8'))
    const {data}=readTemplateModel(board.cards[0].output)
    const {views}=planningBindings(board.raw)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    expect(views[0].publicData.requests).toEqual(board.panel.publicData.requests)
    expect(data.sources[0].url).toContain('SL.UEM.TOTL.ZS')
    const reading=panelComposition(board.panel,board.raw)
    expect(reading?.rows).toEqual(['endpoints: down'])
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      const check=async(a,b)=>{
        const deltas=data.series.map(r=>[r.name,r.values[b]-r.values[a]]).sort((l,r)=>l[1]-r[1])
        expect(await key('end-from').locator('option:checked').textContent()).toBe(data.labels[a])
        expect(await key('end-to').locator('option:checked').textContent()).toBe(data.labels[b])
        expect(await host.locator('.end-name').allTextContents()).toEqual(deltas.map(([name])=>name))
        expect(await host.locator('.end-result').innerText()).toContain(deltas[0][0]+'下降最多')
        expect(await host.locator('.end-total').textContent()).toContain('个百分点')
        const values=await host.locator('.end-row > b.end-num').allTextContents()
        expect(values).toHaveLength(deltas.length)
        values.forEach((v,i)=>expect(Number(v)).toBeCloseTo(deltas[i][1],2))
      }
      const start=data.labels.indexOf('2020'),last=data.labels.length-1
      expect(start).toBeGreaterThan(0)
      const placement=()=>host.locator('header').evaluate(bar=>{
        const tabs=bar.querySelector('.switches').getBoundingClientRect()
        const dates=bar.querySelector('.end-tools').getBoundingClientRect()
        return {compact:tabs.right+8<=dates.left&&Math.abs(tabs.top-dates.top)<=1,
          controls:[...bar.querySelectorAll('button,select')].map(b=>[b.offsetLeft,b.offsetTop,b.offsetWidth])}
      })
      for(const w of [width,383,416]){
        await page.setViewportSize({width:w,height:416})
        await check(0,last)
        const before=await placement()
        if(w>=416)expect(before.compact).toBe(true)
        await key('end-from').selectOption({label:'2020'})
        await check(start,last)
        expect(await placement()).toEqual(before)
        await key('date-clear').click()
        await check(0,last)
      }
    })
  },65000)

  it.runIf(process.env.EWORK_VERIFY_WDI_RECOVERY)('keeps transport units on one line and offers a common period without silently replacing missing years',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {initialAnnualContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    for(const name of ['tarmac','aviation','rail']){
      const load=file=>JSON.parse(readFileSync(process.env.EWORK_VERIFY_WDI_RECOVERY+'/h131-'+name+'/'+file+'.json','utf8'))
      const [task]=load('native')
      const {data,reading}=readTemplateModel(JSON.parse(task.finalOutput))
      const {request,schemas}=load('initial')
      const offer=q=>initialAnnualContext({},schemas,q,planningBindings(q).views)
      expect(offer(request)?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
      if(name==='rail'){
        expect(offer(request.replace('只用世界银行','只用欧洲央行'))).toBeUndefined()
        for(const suffix of ['只用最后三年。','再做一张铁路网地图。','只看法国。'])
          expect(offer(request+suffix)).toBeUndefined()
      }
      expect(reading.rows).toEqual(['endpoints: magnitude'])
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
      const complete=data.labels.flatMap((t,j)=>data.series.every(s=>Number.isFinite(s.values[j]))?[j]:[])
      const a=complete[0],b=complete.at(-1)
      const answers=data.series.map(s=>({name:s.name,net:s.values[b]-s.values[a]}))
        .sort((l,r)=>Math.abs(r.net)-Math.abs(l.net))
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const key=id=>host.locator('[data-key="'+id+'"]')
        if(name==='rail'){
          expect(task.deliveryStatus).toBe('partial')
          expect(data.series.flatMap(s=>s.values).filter(v=>v===null)).toHaveLength(7)
          expect(await host.locator('.end-result').textContent()).toContain('无法计算变化')
          expect(await host.locator('.end-row .end-name').allTextContents()).toEqual(data.series.map(s=>s.name))
          expect(await key('end-common').textContent()).toBe('改用 '+data.labels[a]+'–'+data.labels[b])
          await key('end-common').click()
        }
        expect(await host.locator('.end-result strong').textContent()).toContain(answers[0].name)
        expect(await host.locator('.end-total').textContent()).toContain(answers[0].net<0?'净减':'净增')
        for(const w of width===740?[740,460,374,318,312,286,266,246,740]:[width]){
          await page.setViewportSize({width:w,height:416})
          await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
          const check=await host.locator('.annual-change').evaluate(e=>{
            const unit=e.querySelector('.end-fields>span:first-child')
            const range=document.createRange()
            range.selectNodeContents(unit)
            const overflow=Array.from(e.querySelectorAll('.end-num,.end-sort,.end-total,.end-name')).filter(n=>n.scrollWidth>n.clientWidth+1)
            return [range.getClientRects().length,...overflow.map(n=>n.textContent)]
          })
          expect(check,name+' at '+w).toEqual([1])
        }
        if(name==='rail'){
          await key('date-clear').click()
          expect(await key('end-common').count()).toBe(1)
          expect(await host.locator('.end-total').count()).toBe(0)
        }
      })
    }
  },65000)

  it.runIf(process.env.EWORK_VERIFY_PORT_INTENT)('ranks physical changes by magnitude while retaining their signs and exact WDI amounts',async()=>{
    const path=process.env.EWORK_VERIFY_PORT_INTENT
    const {request,schemas}=JSON.parse(readFileSync(path+'/initial.json','utf8'))
    const observed=JSON.parse(readFileSync(path+'/observed.json','utf8')).sequence
    const {initialAnnualContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {views}=planningBindings(request)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const magnitude='endpoints: magnitude'
    const reading=panelComposition(views[0],request)
    expect(reading.rows).toEqual([magnitude])
    const offer=q=>initialAnnualContext({},schemas,q,planningBindings(q).views)
    expect(offer(request)?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
    expect(offer(request)?.system).toContain('绝对值')
    for(const term of ['变化量的绝对值','绝对变动','净增减的绝对值']){
      const q=request.replace('绝对变化',term)
      expect(panelComposition(views[0],q)?.rows,term).toEqual([magnitude])
      expect(offer(q)?.tools,term).toHaveLength(2)
    }
    for(const term of ['净变化','变化量','净增减'])
      expect(panelComposition(views[0],request.replace('绝对变化',term))?.rows).toEqual(['endpoints'])
    for(const term of ['相对变化','绝对变化率','绝对变化和同比','绝对变化占比','绝对变化的年均值','绝对变化和年增长率','变化排名','绝对变化再画地图']){
      const q=request.replace('绝对变化',term)
      expect(offer(q),term).toBeUndefined()
    }
    for(const q of [request.replace('想对比','不想对比'),request.replace('不要自动','每月自动'),
      request+'再跟踪 2024 年。',request+'另做一个摘要。',request+'也要一个分组控件。'])
      expect(offer(q),q).toBeUndefined()
    const [{publicData,type}]=views
    const result=await preparePublicDataPanel({type,title:'港口集装箱吞吐量',publicData,reading},client)
    expect(result.fixedHistory).toBe(true)
    expect(result.recipe).toBeUndefined()
    const {data}=result
    expect(data.unit).toBe('TEU')
    const receipts=observed.filter(item=>item.arguments?.source==='world-bank'&&!item.error).flatMap(item=>item.result.records)
    for(const [i,id] of ['NLD','BEL','DEU'].entries()){
      const records=receipts.filter(r=>r.countryCode===id&&r.indicatorCode==='IS.SHP.GOOD.TU')
      expect(records).toHaveLength(13)
      for(const row of records){
        const j=data.labels.indexOf(row.time)
        expect(data.series[i].values[j]).toBe(row.value)
        expect(data.detailRows[j][i+1]).toBe(row.value)
      }
    }
    await verify(result,async(f,_,width)=>{
      const host=f.locator('[data-reading-composition]')
      const key=name=>host.locator('[data-key="'+name+'"]')
      const order=()=>host.locator('.end-row .end-name').allTextContents()
      for(const [a,b]of [[0,12],[3,10]]){
        await key('end-from').selectOption({label:data.labels[a]})
        await key('end-to').selectOption({label:data.labels[b]})
        const ranked=data.series.map((s,i)=>({name:s.name,i,delta:s.values[b]-s.values[a]}))
          .sort((l,r)=>Math.abs(r.delta)-Math.abs(l.delta))
        expect(await order()).toEqual(ranked.map(r=>r.name))
        expect(await host.locator('.end-result').innerText()).toContain(ranked[0].name+'变动最大')
        expect(await key('end-sort-magnitude').getAttribute('aria-label')).toContain('绝对值')
        for(const {name,i,delta} of ranked){
          expect(Number(await key('end-row-'+i).locator('b').textContent())).toBeCloseTo(delta/10000,2)
          await key('end-row-'+i).click()
          expect(await host.locator('.end-title strong').textContent()).toBe(name)
          expect(await host.locator('.end-net').textContent()).toContain((delta>0?'净增 ':'净减 ')+Math.abs(delta).toLocaleString('zh-CN')+' TEU')
        }
        await key('end-sort-magnitude').click()
        expect(await order()).toEqual(ranked.map(r=>r.name).reverse())
        await key('end-sort-level').click()
        await key('end-sort-magnitude').click()
        expect(await order()).toEqual(ranked.map(r=>r.name))
        expect(await host.evaluate(e=>e.scrollWidth<=e.clientWidth+1),String(width)).toBe(true)
      }
    },[[312,'dark']])
  },65000)

  it.runIf(process.env.EWORK_VERIFY_HOUSEHOLD_WDI)('checks the disclosed household and NPISH consumption basis and compares the repeated endpoint years',async()=>{
    const path=process.env.EWORK_VERIFY_HOUSEHOLD_WDI
    const {request,schemas}=JSON.parse(readFileSync(path+'/initial.json','utf8'))
    const observed=JSON.parse(readFileSync(path+'/observed.json','utf8')).sequence
    const {initialAnnualContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {views}=planningBindings(request)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const offer=q=>initialAnnualContext({},schemas,q,planningBindings(q).views)
    expect(offer(request)?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
    for(const q of ['2010 比 2024','2023 比 2010','2024 比 2012','2024 相对 2011'])
      expect(offer(request.replace('2024 比 2010',q)),q).toBeUndefined()
    for(const term of ['政府最终消费支出','居民最终消费支出总额','居民最终消费支出（不含非营利机构）','食品支出',
      '居民消费同比增速','人均居民最终消费支出','居民最终消费支出和政府支出'])
      expect(offer(request.replace('居民最终消费支出',term)),term).toBeUndefined()
    for(const suffix of ['只用我上次查到的数据。','只用附件。','导入全部自定义数据源。','另外做一张排名表。'])
      expect(offer(request+suffix),suffix).toBeUndefined()
    expect(offer(request.replace('分别变了','别计算变化了'))).toBeUndefined()
    const [{publicData,type}]=views
    expect(JSON.parse(publicData.requests[0].parameters_json)).toEqual({
      indicator:'NE.CON.PRVT.ZS',country:'CHN;JPN;KOR',start:2010,end:2024})
    const reading=panelComposition(views[0],request)
    expect(reading.rows).toEqual(['endpoints'])
    const result=await preparePublicDataPanel({type,title:'居民最终消费占比',publicData,reading},client)
    expect(result.fixedHistory).toBe(true)
    expect(result.recipe).toBeUndefined()
    const {data}=result
    expect(data.unit).toBe('%')
    expect(data.note).toContain('非营利机构')
    expect(data.note).toContain('NE.CON.PRVT.ZS')
    const receipts=observed.filter(item=>item.arguments?.source==='world-bank'&&!item.error).flatMap(item=>item.result.records)
    for(const [i,id] of ['CHN','JPN','KOR'].entries()){
      const series=receipts.filter(r=>r.countryCode===id&&r.indicatorCode==='NE.CON.PRVT.ZS')
      expect(series).toHaveLength(15)
      for(const row of series)expect(data.series[i].values[data.labels.indexOf(row.time)]).toBe(row.value)
    }
    await verify(result,async(f,_,width)=>{
      const host=f.locator('[data-reading-composition]')
      const key=name=>host.locator('[data-key="'+name+'"]')
      for(const [a,b]of [[0,14],[3,12]]){
        await key('end-from').selectOption({label:data.labels[a]})
        await key('end-to').selectOption({label:data.labels[b]})
        for(const [i,s] of data.series.entries()){
          const change=Number(await key('end-row-'+i).locator('b').textContent())
          expect(change).toBeCloseTo(s.values[b]-s.values[a],1)
        }
        expect(await host.locator('.end-fields').innerText()).toContain('百分点')
        expect(await host.evaluate(e=>e.scrollWidth<=e.clientWidth+1),String(width)).toBe(true)
      }
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_SELECTED_YEARS)('compares two selected years in signed points with the recorded WDI series and original table',async()=>{
    const path=process.env.EWORK_VERIFY_SELECTED_YEARS
    const {request,schemas}=JSON.parse(readFileSync(path+'/initial.json','utf8'))
    const native=JSON.parse(readFileSync(path+'/native.json','utf8')).find(item=>item.publicData?.profile==='world-bank-trend')
    const {data}=readTemplateModel(JSON.parse(native.finalOutput))
    const {initialAnnualContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput,annualEndpoints}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const {views}=planningBindings(request)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    expect(views[0].publicData.requests).toEqual(native.publicData.requests)
    expect(native.publicData.intervalMinutes).toBe(0)
    expect(JSON.parse(native.publicData.requests[0].parameters_json)).toEqual({
      country:'IDN;VNM;PHL',indicator:'EG.ELC.RNEW.ZS',start:2012,end:2021})
    const tools=raw=>initialAnnualContext({},schemas,raw,planningBindings(raw).views)?.tools.map(t=>t.name)
    expect(tools(request)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
    for(const dates of ['选择任意两个年份','调整起止年份','切换2个年份','选取两个年份'])
      expect(annualEndpoints(views[0],request.replace('选两个年份',dates))).toBe('endpoints')
    for(const part of ['选两个年份，比较各国的年度增长率','不要选两个年份，比较各国提高了多少个百分点',
      '选两个年份，看每年各国提高多少个百分点','选两个年份，看各国相对变化了多少个百分点',
      '选两个年份，看各国之间的差距提高了多少个百分点','选两个年份，看各国提高了多少千分点',
      '选两个年份，看各国相对于 2016 年提高了多少个百分点']){
      const raw=request.replace('选两个年份，比较各国提高了多少个百分点',part)
      expect(annualEndpoints(views[0],raw),part).toBeUndefined()
      expect(tools(raw),part).toBeUndefined()
    }
    for(const extra of ['另列一张数据表。','再做一份报告。','推断原因。','每天更新。'])
      expect(tools(request+extra),extra).toBeUndefined()
    const reading=panelComposition(views[0],request)
    expect(reading.rows).toEqual(['endpoints'])
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    await verify({data,output},async(f,_data,width)=>{
      const host=f.locator('[data-reading-composition]')
      const key=name=>host.locator('[data-key="'+name+'"]')
      const from=key('end-from'),to=key('end-to')
      const order=async()=>host.locator('.end-row').evaluateAll(nodes=>nodes.map(n=>n.dataset.key))
      const read=async(a,b)=>{
        expect(await from.locator('option:checked').textContent()).toBe(data.labels[a])
        expect(await to.locator('option:checked').textContent()).toBe(data.labels[b])
        const rows=data.series.map((s,i)=>({i,delta:s.values[b]-s.values[a]})).sort((x,y)=>y.delta-x.delta)
        expect(await order()).toEqual(rows.map(r=>'end-row-'+r.i))
        for(const {i,delta} of rows)
          expect(Number(await key('end-row-'+i).locator('b').textContent())).toBeCloseTo(delta,1)
        expect(await host.locator('.end-fields').innerText()).toContain('百分点')
        expect(await host.evaluate(el=>el.scrollWidth<=el.clientWidth+1),String(width)).toBe(true)
      }
      await read(0,data.labels.length-1)
      await from.selectOption({label:data.labels[2]})
      await to.selectOption({label:data.labels[7]})
      await read(2,7)
      await key('original-matrix').click()
      const original=await f.locator('.comparison-map').innerText()
      for(const year of data.labels)expect(original).toContain(year)
      await key('analysis').click()
      await read(2,7)
    })
  },60000)

  it('keeps signed annual changes, missing endpoints and intermediate year selection distinct',async()=>{
    const text='在研究里建一个电力看板，比较挪威、瑞典和芬兰 2000 至 2022 年来自世界银行的可再生能源发电占比，比较两端相差几个百分点，看谁上升最多。'
    const {views}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const panel={type:'chart',title:'可再生能源发电占比',publicData:views[0].publicData}
    const reading=panelComposition(panel,text)
    expect(reading?.rows).toEqual(['endpoints'])
    const result=await preparePublicDataPanel({...panel,reading},client)
    expect(result.fixedHistory).toBe(true)
    const values=result.data.detailRows.flatMap(row=>row.slice(1))
    const observed=values.filter(Number.isFinite).length
    if(observed<values.length){
      const spec=JSON.parse(result.output)
      const receipt={deliveryStatus:'partial',recoveryMode:'incomplete-scope',unmetRequirements:[result.partial]}
      expect(worldBankObservedCoverage(spec,receipt)).toEqual({observed,total:values.length})
      // A missing delivery receipt cannot be inferred from the note.
      expect(worldBankObservedCoverage(spec)).toBeUndefined()
    }
    await verify(result,async(f,data,width,page)=>{
      expect(data.unit).toBe('%')
      const host=f.locator('[data-reading-composition]')
      const key=name=>host.locator('[data-key="'+name+'"]')
      const first=key('end-from'),end=key('end-to')
      await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.intrinsicMetrics)).toBe(true)
      const actual=await f.locator('body').evaluate(el=>el.getBoundingClientRect().height)
      await expect.poll(async()=>Math.abs(await page.evaluate(()=>window.latestReadingSize.height)-actual)).toBeLessThanOrEqual(2)
      const selected=async loc=>loc.locator('option:checked').textContent()
      expect(await selected(first)).toBe(data.labels[0])
      expect(await selected(end)).toBe(data.labels.at(-1))
      const common=data.labels.flatMap((year,j)=>data.series.every(s=>Number.isFinite(s.values[j]))?[j]:[])
      expect(common.length).toBeGreaterThan(2)
      const toolbar=async()=>host.locator('header').evaluate(el=>{
        const bounds=selector=>{
          const r=el.querySelector(selector).getBoundingClientRect()
          return [r.left,r.top,r.right,r.bottom].map(Math.round)
        }
        const tabs=bounds('.switches'),time=bounds('.end-tools'),bar=el.getBoundingClientRect()
        return {left:Math.abs(tabs[0]-bar.left)<1,right:Math.abs(time[2]-bar.right)<1,
          apart:time[0]-tabs[2]>=8||time[1]-tabs[3]>=3,
          height:bar.height,positions:[...el.querySelectorAll('button,select')].map(b=>[b.offsetLeft,b.offsetTop])}
      })
      const initialToolbar=await toolbar()
      expect(initialToolbar).toMatchObject({left:true,right:true,apart:true})
      expect(await host.locator('.switches .mode').first().evaluate(tab=>{
        const bar=tab.closest('header').getBoundingClientRect()
        const text=document.createRange()
        text.selectNodeContents(tab)
        return Math.abs(text.getBoundingClientRect().left-bar.left)<1&&
          parseFloat(getComputedStyle(tab).fontSize)>=12
      })).toBe(true)
      const a=common[0],b=common.at(-1),replacement=key('end-common')
      if(a!==0||b!==data.labels.length-1){
        expect(await host.locator('.end-result').innerText()).toContain('缺测')
        // Check the actual publication gap, when present. A reference
        // value is not a zero delta or a substitute for the end date.
        if(data.series.every(s=>!Number.isFinite(s.values.at(-1)))){
          const fields=host.locator('.end-fields')
          expect(await fields.innerText()).toContain(data.labels.at(-1))
          expect(await fields.innerText()).not.toContain('变化')
          for(const [i,s] of data.series.entries()){
            const row=key('end-row-'+i)
            const valid=s.values.filter(Number.isFinite)
            expect(await row.locator('.end-bar').innerText()).toContain(valid.length+' / '+data.labels.length)
            expect(await row.locator('.end-samples .reported').count()).toBe(valid.length)
            expect(Number(await row.locator('.end-reference b').textContent())).toBeCloseTo(valid.at(-1),1)
            expect(await row.getAttribute('aria-label')).toContain(data.labels.at(-1)+' 年 缺测')
          }
          expect(await host.locator('.end-bar').first().isVisible()).toBe(width>500)
          const nearby=key('end-nearby')
          const ref=data.series[0].values.findLastIndex(Number.isFinite)
          expect(await nearby.textContent()).toContain(data.labels[ref])
          await nearby.click()
          expect(await selected(key('end-at'))).toBe(data.labels[ref])
          expect(await selected(end)).toBe(data.labels.at(-1))
          expect(await selected(first)).toBe(data.labels[0])
          expect(await key('end-at').evaluate(el=>el.getRootNode().activeElement===el)).toBe(true)
          expect(await nearby.count()).toBe(0)
          const plot=key('end-point')
          await plot.press('Home')
          expect(await selected(key('end-at'))).toBe(data.labels[0])
          const box=await plot.boundingBox()
          await plot.click({position:{x:box.width-3,y:box.height/2}})
          expect(await selected(key('end-at'))).toBe(data.labels.at(-1))
          expect(await nearby.count()).toBe(1)
          await plot.press('ArrowLeft')
          expect(await selected(key('end-at'))).toBe(data.labels.at(-2))
          expect(await toolbar()).toEqual(initialToolbar)
        }
        await replacement.click()
        expect(await host.locator('.end-reference').count()).toBe(0)
      }
      const expected=data.series.map((s,i)=>({i,delta:s.values[b]-s.values[a]})).sort((a,b)=>b.delta-a.delta)
      const order=async()=>host.locator('.end-row').evaluateAll(nodes=>nodes.map(n=>n.dataset.key))
      expect(await order()).toEqual(expected.map(r=>'end-row-'+r.i))
      expect(await toolbar()).toEqual(initialToolbar)
      const selectedRow=async()=>host.locator('.end-row[aria-pressed="true"]').getAttribute('data-key')
      expect(await selectedRow()).toBe('end-row-'+expected[0].i)
      const inspected='end-row-'+expected.at(-1).i
      await key(inspected).click()
      expect(await selectedRow()).toBe(inspected)
      for(const {i,delta} of expected){
        const row=key('end-row-'+i)
        expect(Number((await row.locator('b').textContent()).replaceAll(',',''))).toBeCloseTo(delta,1)
      }
      const date=key('end-at')
      await date.selectOption('1')
      expect(await selected(date)).toBe(data.labels[a+1])
      expect(await selected(first)).toBe(data.labels[a])
      expect(await selected(end)).toBe(data.labels[b])
      expect(await order()).toEqual(expected.map(r=>'end-row-'+r.i))
      expect(await host.locator('.end-num').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1&&n.clientHeight<parseFloat(getComputedStyle(n).lineHeight)+2))).toBe(true)
      await key('original-matrix').click()
      await key('analysis').click()
      expect(await selected(end)).toBe(data.labels[b])
      if(a!==0||b!==data.labels.length-1)await key('date-clear').click()
      expect(await selected(end)).toBe(data.labels.at(-1))
      expect(await selectedRow()).toBe(inspected)
      expect(await toolbar()).toEqual(initialToolbar)
    })
  },65000)

  it('keeps the first qualifying year, exact boundary and raw country cell together across the full archive',async()=>{
    const text='做一个研究工作台。我只想复盘 1990 到 2023 年世界银行的中国、日本、韩国出生率（每千人），看各自在什么年份首次低于 10，点开看当年差多少。以后不要自动更新。'
    const {views,note}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    expect(note).toContain('首次')
    const panel={type:'chart',title:'粗出生率首次低于 10‰',publicData:views[0].publicData}
    const reading=panelComposition(panel,text)
    expect(reading).toMatchObject({rows:['threshold: lt 10']})
    const prepared=await preparePublicDataPanel({...panel,reading},client)
    expect(prepared.fixedHistory).toBe(true)
    await verify(prepared,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const c=k=>host.locator('[data-key="'+k+'"]')
      const row=i=>c('first-row-'+i)
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const years=async(test,start=0,end=data.labels.length-1)=>{
        for(const [i,series] of data.series.entries()){
          const j=series.values.findIndex((n,k)=>k>=start&&k<=end&&Number.isFinite(n)&&test(n))
          const value=await row(i).locator('.first-year').textContent()
          if(j<0)expect(['待核','未达到']).toContain(value)
          else expect(value.replace('*','')).toBe(data.labels[j])
        }
      }
      await years(v=>v<10)
      for(const [i,series] of data.series.entries()){
        const index=series.values.findIndex(n=>Number.isFinite(n)&&n<10)
        await row(i).click()
        expect((await state()).t).toBe(data.labels[index])
        const gap=Number((10-series.values[index]).toPrecision(12))
        expect(await host.locator('.first-detail').textContent()).toContain(gap+' 个千分点')
        await c('original').click()
        expect(await f.locator('.chart-readout').innerText()).toContain(data.labels[index])
        await c('original-matrix').click()
        const active=f.locator('.comparison-map td[aria-selected=true]')
        expect(await active.evaluate(td=>td.parentNode.sectionRowIndex)).toBe(index)
        expect(await f.locator('.comparison-value').textContent()).toContain(series.name)
        await c('analysis').click()
      }
      await row(2).press('ArrowUp')
      expect(await row(1).getAttribute('aria-pressed')).toBe('true')
      const first=Number(await c('date').inputValue())
      await row(1).press('ArrowRight')
      expect(await c('date').inputValue()).toBe(String(first+1))
      await c('first-return').click()
      expect(await c('date').inputValue()).toBe(String(first))
      await c('first-op').selectOption('1')
      await years(v=>v<=10)
      await c('first-bound').fill('8')
      await c('first-bound').press('Enter')
      await years(v=>v<=8)
      const saved=await state()
      expect(saved.threshold).toBe('threshold: lte 8')
      await c('first-bound').fill('x')
      await c('first-apply').click()
      expect(await c('first-bound').getAttribute('aria-invalid')).toBe('true')
      expect(await state()).toEqual(saved)
      await c('first-reset').click()
      await years(v=>v<10)
      await c('date-range').click()
      await c('date-from').selectOption('16')
      await years(v=>v<10,16)
      await c('date-to').selectOption('21')
      await years(v=>v<10,16,21)
      await host.evaluate((n,detail)=>n.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
      expect(await state()).toEqual(saved)
      await years(v=>v<=8)
      for(const w of width>500?[742,508,461]:[354,322,270]){
        await page.setViewportSize({width:w,height:321})
        expect(await host.locator('.first-list').evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
        expect(await host.locator('.first-options').evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
      }
    })
  },70000)

  it('exposes actual WDI transport units and distinguishes empty years from zeros on one cursor',async()=>{
    const text='复盘世界银行 2000 到 2023 年中国、韩国和日本的港口集装箱吞吐量，三国按年对照，标明缺口，点年份核对各自的数值。'
    const {views}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    for(const other of ['机场吞吐量','人均港口集装箱吞吐量','高速铁路运营里程','航空客运量与铁路运营里程','港口集装箱吞吐量 NY.GDP.MKTP.CD']){
      expect(workbenchBindings(text.replace('港口集装箱吞吐量',other)),other).toEqual([])
    }
    const panel={type:'chart',title:'港口集装箱吞吐量',publicData:views[0].publicData,compose:['trace']}
    const query=panel.publicData.requests[0]
    expect(JSON.parse(query.parameters_json)).toMatchObject({indicator:'IS.SHP.GOOD.TU',country:'CHN;KOR;JPN'})
    const receipt=await client.query({operation:'query',...query})
    const out=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    expect(out.fixedHistory).toBe(true)
    expect(out.recipe).toBeUndefined()
    expect(out.data.unit).toBe('TEU')
    expect(out.data.detailRows).toHaveLength(24)
    for(const r of receipt.records){
      const j=Number(r.time)-2000,i=['CHN','KOR','JPN'].indexOf(r.countryCode)
      expect(out.data.detailRows[j][i+1]).toBe(r.value)
      expect(out.data.series[i].values[j]).toBe(r.value)
    }
    await verify(out,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const reader=host.locator('[data-key="trace-reader"]')
      const gaps=[]
      for(let j=0;j<data.labels.length;j++){
        if(data.series.some(s=>Number.isFinite(s.values[j])))continue
        const start=j
        while(j+1<data.labels.length&&data.series.every(s=>s.values[j+1]===null))j++
        gaps.push(data.labels[start]+(start===j?'':'–'+data.labels[j])+'，全部序列缺测')
      }
      const shaded=()=>host.locator('.trace-gap').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')))
      expect(await shaded()).toEqual(gaps)
      const first=data.series.reduce((j,s)=>{
        const n=s.values.findIndex(Number.isFinite)
        return n<0?j:Math.min(n,j)
      },data.labels.length)
      const axis=()=>host.locator('.trace .x-axis span').allTextContents()
      const toggle=host.locator('[data-key="trace-focus"]')
      if(first>=3&&first>=data.labels.length/5&&data.labels.length-first>=4){
        expect((await axis())[0]).toBe(data.labels[first])
        expect(await toggle.getAttribute('aria-expanded')).toBe('false')
        await toggle.click()
        expect((await axis())[0]).toBe(data.labels[0])
        await toggle.click()
        await reader.click({position:{x:1,y:16}})
        expect(await reader.getAttribute('aria-valuetext')).toContain(data.labels[first])
        await reader.press('ArrowLeft')
        expect(await reader.getAttribute('aria-valuetext')).toContain(data.labels[first-1])
        expect((await axis())[0]).toBe(data.labels[0])
        await toggle.click()
        expect((await axis())[0]).toBe(data.labels[first])
        expect(await reader.getAttribute('aria-valuetext')).toContain(data.labels[first])
      }
      const grid=host.locator('.trace-grid.context-lines')
      expect(await grid.count()).toBe(1)
      expect(await grid.locator('.trace-local').first().textContent()).toContain('独立纵轴')
      expect(await grid.locator('button .trace-local .mini').count()).toBe(data.series.length)
      const reported=[]
      for(const height of [310,548]){
        await page.setViewportSize({width,height})
        await reader.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))})
        reported.push(await reader.evaluate(el=>el.getBoundingClientRect().height))
      }
      expect(reported[1]).toBe(reported[0])
      for(const j of [0,10,23]){
        await host.locator('[data-key="date"]').selectOption(String(j))
        const read=await reader.getAttribute('aria-valuetext')
        expect(read).toContain(data.labels[j])
        expect(await host.locator('div.reading-label span').allInnerTexts()).toEqual([data.labels[j],'TEU'])
        for(const [i,s] of data.series.entries()){
          const n=s.values[j]
          const value=n===null?'缺测':n.toLocaleString('zh-CN',{maximumFractionDigits:2})
          const label=n===null?value:value+' TEU'
          expect(read).toContain(s.name+' '+label)
          const row=host.locator('[data-key="trace-'+i+'"]')
          const prev=s.values[j-1]
          const change=Number.isFinite(n)&&Number.isFinite(prev)?(n>prev?'+':'')+(n-prev).toLocaleString('zh-CN',{maximumFractionDigits:2}):'—'
          expect(await row.locator('.trace-delta').textContent()).toBe(change)
          expect(await row.locator('b').innerText()).toBe(value)
          expect(await row.getAttribute('aria-label')).toContain(label)
        }
      }
    })
  },60000)

  it('keeps every annual observation and both original queries when fixed history crosses a source page',async()=>{
    const text='用世界银行做中日韩的粗出生率工作台，中国、日本、韩国 1990 至 2023 年，每千人，固定复盘，不自动更新。'
    const views=workbenchBindings(text)
    const {worldBankHistory,worldBankBatches}=await import('../packages/dsh-research-task-runtime/workbench-world-bank.js')
    const params={country:'CHN;JPN;KOR',indicator:'SP.DYN.CBRT.IN',start:1990,end:2023}
    const batches=worldBankBatches(params)
    expect(batches).toHaveLength(2)
    const pages=await Promise.all(batches.map(r=>client.query({operation:'query',...r})))
    expect(pages.map(p=>p.records.length)).toEqual([90,12])
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend','world-bank-gap','world-bank-table'])
    for(const v of views){
      const out=await preparePublicDataPanel({title:'粗出生率（每千人）',type:v.type,publicData:v.publicData},client)
      expect(out.fixedHistory).toBe(true)
      expect(out.recipe).toBeUndefined()
      expect(out.data.sources.map(s=>s.url)).toEqual(pages.map(p=>p.sourceUrl))
      const rows=out.data.detailRows??out.data.rows
      expect(rows.length).toBe(34)
      for(const p of pages)for(const r of p.records){
        const row=rows[Number(r.time)-1990],column=params.country.split(';').indexOf(r.countryCode)+1
        expect(row[0]).toBe(r.time)
        expect(row[column]).toBe(r.value??(v.type==='table'?'来源缺失':null))
      }
      if(v.type==='chart')expect(out.data.unit).toBe(v.id.endsWith('gap')?'千分点':'‰')
    }
    for(const wrong of [pages.slice(1),pages.slice().reverse(),[pages[0],pages[0]]])
      expect(()=>worldBankHistory('出生率','trend',params,wrong)).toThrow()
    for(const metric of ['生育率','粗出生率增长率','出生率与死亡率','出生率百分比'])
      expect(workbenchBindings(text.replace('粗出生率',metric))).toEqual([])
  },60000)

  it('compares two observed economies and a numeric target over the same historical years',async()=>{
    const text='世界银行 2016 到 2024 年中国、美国、日本实际 GDP 年增速。找出中国高于美国且日本低于0%的年份，保留原数。'
    const {views}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const panel={type:views[0].type,publicData:views[0].publicData,title:'周期交叉'}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const hits=()=>host.locator('.predicate-matches button').allTextContents()
      const match=predicate=>data.detailRows.flatMap(([year,c,u,j])=>[c,u,j].every(Number.isFinite)&&predicate(c,u,j)?[year]:[])
      const selected=host.locator('.condition-table tr[aria-current=true]')
      const visible=()=>selected.evaluate(tr=>{
        const body=tr.closest('.condition-table'),box=tr.getBoundingClientRect()
        return box.top>=body.querySelector('thead').getBoundingClientRect().bottom-1&&box.bottom<=body.getBoundingClientRect().bottom+1
      })
      await expect.poll(visible).toBe(true)
      for(const i of [0,data.labels.length-1]){
        await control('date').selectOption(String(i))
        expect(await selected.locator('.case-key').textContent()).toBe(data.labels[i])
        expect(await visible()).toBe(true)
      }
      expect(await hits()).toEqual(match((c,u,j)=>c>u&&j<0))
      await control('date-range').click()
      await control('date').selectOption('3')
      for(const end of ['3','2']){
        await control('date-to').selectOption(end)
        await control('date-clear').click()
        expect(await control('date').inputValue()).toBe('3')
      }
      await control('date-to').selectOption('2')
      await control('date').selectOption('1')
      await control('date-clear').click()
      expect(await control('date').inputValue()).toBe('1')
      await control('date-range').click()
      expect(await hits()).toEqual(match((c,u,j)=>c>u&&j<0))
      await control('where-edit').click()
      // China remains the left operand. Switch its peer to Japan.
      await control('where-peer-0').selectOption('2')
      await control('where-apply').click()
      expect(await hits()).toEqual(match((c,u,j)=>c>j&&j<0))
      await control('where-edit').click()
      await control('where-remove-1').click()
      await control('where-apply').click()
      expect(await hits()).toEqual(match((c,u,j)=>c>j))
      const mark=host.locator('svg.predicate-scope')
      await mark.click({position:{x:3,y:10}})
      expect(await control('date').inputValue()).toBe('0')
      expect(await host.locator('.predicate-current b').textContent()).toBe(data.labels[0])
      await host.locator('.predicate-guide summary').click()
      expect(await host.locator('.predicate-guide').textContent()).toContain(String(data.detailRows[0][1]))
    })
  },65000)

  it('compares observed annual volumes with the same series in a fixed base year outside the new window',async()=>{
    const text='取世界银行 2015 到 2023 年中国、日本、韩国每年的航空客运量（人次）。看各自从低谷恢复了多少，以 2019 年为基准比较恢复比例，点年份看人次、占 2019 年的百分比，也能翻每年原数。历史区间固定，不用定时刷新。'
    const {views}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const panel={type:'chart',title:'航空客运量',publicData:views[0].publicData}
    const reading=panelComposition(panel,text)
    expect(reading.rows).toEqual(['baseline: 2019'])
    const result=await preparePublicDataPanel({...panel,reading},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const raw=data.detailRows
      expect(raw).toHaveLength(9)
      expect(raw.every(row=>row.length===4&&row.slice(1).every(Number.isFinite))).toBe(true)
      const ratio=(i,j)=>(raw[j][i+1]/raw[4][i+1]*100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})+'%'
      const amount=(i,j)=>raw[j][i+1].toLocaleString('zh-CN')
      expect(await control('original').textContent()).toBe('年度走势')
      expect(await control('original-matrix').textContent()).toBe('逐年原数')
      for(let j=0;j<raw.length;j++){
        await control('basis-tick-'+j).click()
        expect(await control('date').inputValue()).toBe(String(j))
        expect(await host.locator('.base-point[aria-pressed=true]').evaluate(b=>{
          const r=b.getBoundingClientRect()
          return r.left>=0&&r.right<=innerWidth+1
        })).toBe(true)
        for(let i=0;i<3;i++){
          const row=control('basis-row-'+i)
          expect(await row.locator('.base-rate').textContent()).toBe(ratio(i,j))
          expect(await row.locator('.base-level').textContent()).toBe(amount(i,j))
        }
      }
      await control('basis-row-1').click()
      await control('basis-row-1').press('ArrowDown')
      const low=Math.min(...raw.slice(5).map(row=>row[3]))
      expect(await host.locator('.base-title').textContent()).toContain(amount(2,8))
      const stats=await host.locator('.base-stats').textContent()
      expect(stats).toContain(low.toLocaleString('zh-CN'))
      expect(stats).toContain((raw[8][3]-low).toLocaleString('zh-CN'))
      await control('date-range').click()
      await control('date-from').selectOption('5')
      expect(await host.locator('.base-point').count()).toBe(4)
      await control('basis-tick-0').click()
      await control('basis-tick-0').press('ArrowRight')
      expect(await host.locator('.base-title').textContent()).toContain(amount(2,6))
      expect(await control('basis-row-2').locator('.base-rate').textContent()).toBe(ratio(2,6))
      expect(await host.locator('.base-stats').textContent()).toContain(amount(2,4))
      await control('original-matrix').click()
      await control('original').click()
      expect(await f.locator('svg.template-chart').isVisible()).toBe(true)
    })
  },60000)

  it('keeps one coordinated chart per question and carries the observed year across comparisons',async()=>{
    const text='比较2016到2024年中国、美国和日本的实际 GDP 年度增速。用世界银行数据，想看三条轨迹和各年差距，保留原始明细可以核对，只复盘这段历史。'
    const offer=planningBindings(text).views.find(v=>v.id==='world-bank-trend')
    const panel={type:'chart',title:'实际 GDP 年增速',publicData:offer.publicData,compose:['trace','focus','turn']}
    const reading=panelComposition(panel,text)
    expect(reading.first).toBe('original')
    const result=await preparePublicDataPanel({...panel,reading},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const current=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const svg=f.locator('svg.template-chart')
      expect(await control('original').textContent()).toBe('年度走势')
      expect(await control('angle-trace').count()).toBe(0)
      await svg.press('Home')
      await svg.press('ArrowRight')
      expect((await current()).t).toBe(data.labels[1])
      await control('analysis').click()
      expect(await host.locator('.analysis .slot').count()).toBe(1)
      expect(await host.locator('.extreme-field').count()).toBe(1)
      expect(await control('date').inputValue()).toBe('1')
      await control('subject').selectOption({index:2})
      const j=data.series[2].values.indexOf(Math.min(...data.series[2].values))
      await control('turn-low').click()
      expect(await control('date').inputValue()).toBe(String(j))
      await control('angle-pair').click()
      expect(await control('subject-a').inputValue()).toBe('2')
      expect(await control('date').inputValue()).toBe(String(j))
      await control('original-matrix').click()
      const cell=f.locator('.comparison-map [aria-selected=true]')
      const position=async()=>cell.evaluate(td=>[td.parentNode.sectionRowIndex,td.cellIndex-1])
      expect(await position()).toEqual([j,2])
      expect(await f.locator('.comparison-value').textContent()).toContain(data.series[2].name)
      await control('analysis').click()
      expect(await control('date').inputValue()).toBe(String(j))
      expect(await control('subject').inputValue()).toBe('2')
      await control('original-matrix').click()
      await f.locator('.comparison-map table').press('ArrowLeft')
      expect(await position()).toEqual([j,1])
      await control('angle-pair').click()
      expect(await control('subject-a').inputValue()).toBe('1')
      expect(await control('subject-b').inputValue()).toBe('2')
      await control('original-matrix').click()
      await f.locator('.comparison-map tbody tr').first().locator('td').first().click()
      expect(await position()).toEqual([0,0])
      await control('analysis').click()
      expect(await control('date').inputValue()).toBe('0')
      expect(await control('subject').inputValue()).toBe('0')
    })
  },65000)

  it('locates published rows after sorting and lets the dated source drive the same comparison',async()=>{
    const text='世界银行 1996 到 2024 年中国、美国和日本的实际 GDP 年度增速，能拖选区间、查看原始明细与差距。'
    const offer=planningBindings(text).views.find(v=>v.id==='world-bank-trend')
    const panel={type:'chart',title:'年度增速',publicData:offer.publicData,compose:['focus','turn']}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const last=data.labels.length-1
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const toggle=f.locator('button.component-reading-toggle')
      const pane=f.locator('body>details .data-scroll')
      expect(await toggle.getAttribute('data-source-rows')).toBe(String(data.labels.length))
      expect(await toggle.getAttribute('data-source-columns')).toBe(String(data.series.length+1))
      expect(await toggle.evaluate(el=>{
        const style=getComputedStyle(el)
        return style.borderTopWidth==='0px'&&el.clientHeight>=28&&
          Math.abs(el.clientWidth-el.parentElement.clientWidth)<=1
      })).toBe(true)
      const date=pane.locator('button[aria-current=date]')
      const source=await f.locator('#sherlock-template-data').textContent()
      const visible=()=>date.evaluate(b=>{
        const pane=b.closest('.data-scroll')
        const rect=b.getBoundingClientRect(),clip=pane.getBoundingClientRect()
        return rect.top>=pane.querySelector('th').getBoundingClientRect().bottom-1&&rect.bottom<=clip.bottom+1&&
          rect.left>=clip.left-1&&rect.right<=clip.right+1
      })
      await control('subject').selectOption({index:2})
      await toggle.click()
      expect(await date.textContent()).toBe(data.labels[last])
      await expect.poll(visible).toBe(true)
      expect(await pane.locator('tbody [data-reading-value]').textContent()).toBe(String(data.series[2].values[last]))
      const sort=pane.locator('thead th button').nth(1)
      await sort.click()
      expect(await date.textContent()).toBe(data.labels[last])
      await expect.poll(visible).toBe(true)
      const order=await pane.locator('tbody tr td:first-child').allTextContents()
      expect(order).toEqual(data.labels.toSorted((a,b)=>data.series[0].values[data.labels.indexOf(a)]-data.series[0].values[data.labels.indexOf(b)]))
      const first=pane.locator('tbody tr').first()
      await first.locator('button').click()
      expect(await date.textContent()).toBe(order[0])
      await date.press('ArrowDown')
      expect(await date.textContent()).toBe(order[1])
      expect(await control('date').inputValue()).toBe(String(data.labels.indexOf(order[1])))
      await control('angle-pair').click()
      expect(await control('subject-a').inputValue()).toBe('2')
      expect(await control('date').inputValue()).toBe(String(data.labels.indexOf(order[1])))
      await control('date').selectOption({index:2})
      await pane.evaluate(p=>{p.scrollLeft=p.scrollWidth})
      expect(await date.textContent()).toBe(data.labels[2])
      await expect.poll(visible).toBe(true)
      const plot=host.locator('.period-scrub'),box=await plot.boundingBox()
      const x=i=>box.x+box.width*i/last,y=box.y+box.height/2
      await page.mouse.move(x(4),y)
      await page.mouse.down()
      await page.mouse.move(x(last-3),y,{steps:4})
      await page.mouse.up()
      expect((await state()).span).toBeDefined()
      await pane.locator('tbody button').filter({hasText:data.labels[0]}).click()
      expect((await state()).span).toBeUndefined()
      expect(await control('date').inputValue()).toBe('0')
      await control('original').click()
      expect(await f.locator('.chart-readout').innerText()).toContain(data.labels[0])
      await f.locator('svg.template-chart').press('End')
      expect(await date.textContent()).toBe(data.labels[last])
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(source)
    })
  },80000)

  it('keeps a requested shared screen intact instead of splitting a planned stack',async()=>{
    const text='世界银行中国、美国、日本实际 GDP 年增速 2016 到 2024，三条轨迹和单个国家带高低点的图同屏展示。'
    const offer=planningBindings(text).views.find(v=>v.id==='world-bank-trend')
    const panel={type:'chart',title:'增速走势和单项极值',publicData:offer.publicData,compose:['trace','focus | turn']}
    const reading=panelComposition(panel,text)
    expect(reading).toMatchObject({first:'composed',together:true,rows:panel.compose})
    const result=await preparePublicDataPanel({...panel,reading},client)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      expect(await control('analysis').textContent()).toBe('同屏查看')
      expect(await host.locator('.analysis .slot').count()).toBe(3)
      await control('subject').selectOption({index:1})
      await control('turn-high').click()
      const values=data.series[1].values
      expect(await control('date').inputValue()).toBe(String(values.indexOf(Math.max(...values))))
    })
  },65000)

  it('aligns annual extrema and the first adjacent reversal from actual World Bank observations',async()=>{
    const text='用世界银行比较英国、法国和德国的 CPI 年通胀率，取 2000 到 2024 年，想知道各国最高点集中在哪些年份，点进去看从哪一年开始回落。做成可以选区间的历史看板，不用更新。'
    const offer=planningBindings(text).views[0]
    const panel={type:'chart',title:'三国年通胀率',publicData:offer.publicData}
    const reading=panelComposition(panel,text)
    expect(reading).toMatchObject({rows:['peaks'],brush:true})
    const result=await preparePublicDataPanel({...panel,reading},client)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const original=await f.locator('#sherlock-template-data').textContent()
      const years=data.labels
      const values=data.series.map(r=>r.values)
      expect(values.length).toBe(3)
      const check=async(start,end,low=false)=>{
        const samples=values.map(row=>row.slice(start,end+1))
        const hits=samples.map(row=>row.indexOf((low?Math.min:Math.max)(...row.filter(Number.isFinite))))
        expect(await host.locator('.ex-year').allTextContents()).toEqual(hits.map(j=>years[start+j]))
        return hits
      }
      const hits=await check(0,years.length-1)
      const saved=await state()
      // Even at minimum card width the plot has its own horizontal
      // scale. Neither endpoint should read as part of the next heading.
      for(const w of [222,270,315,416,510,width]){
        await page.setViewportSize({width:w,height:620})
        const sizes=await host.evaluate(async node=>{
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
          const d=node.shadowRoot,rect=q=>d.querySelector(q).getBoundingClientRect()
          const plot=rect('.ex-axis'),a=rect('.ex-ends>:first-child'),b=rect('.ex-ends>:last-child')
          const when=rect('.ex-label>:nth-child(3)'),v=rect('.ex-value'),stamp=rect('.ex-year')
          return {plot:plot.width,offset:[Math.abs(a.left-plot.left),Math.abs(b.right-plot.right)],
            height:Math.max(a.height,b.height),gap:when.width?when.left-b.right:null,
            crowded:!!stamp.width&&Math.min(v.bottom,stamp.bottom)>Math.max(v.top,stamp.top)&&v.left-stamp.right<5,
            overflow:document.documentElement.scrollWidth-innerWidth}
        })
        expect(sizes.plot,w).toBeGreaterThan(72)
        expect(Math.max(...sizes.offset),w).toBeLessThan(1)
        expect(sizes.height,w).toBeLessThan(23)
        if(sizes.gap!==null)expect(sizes.gap,w).toBeGreaterThanOrEqual(10)
        expect(sizes.crowded,w).toBe(false)
        expect(sizes.overflow,w).toBeLessThanOrEqual(1)
      }
      expect(await state()).toEqual(saved)
      const axis=control('ext-row-1').locator('.ex-axis')
      const box=await axis.boundingBox()
      await page.mouse.move(box.x+box.width*8/(years.length-1),box.y+box.height*.5)
      expect(await host.locator('.ex-year').allTextContents()).toEqual(values.map(()=>years[8]))
      expect(await state()).toEqual(saved)
      await page.mouse.down()
      await page.mouse.up()
      expect(await state()).toMatchObject({s:data.series[1].name,t:years[8]})
      const high=hits[1]
      await control('ext-first').click()
      expect((await state()).t).toBe(years[high])
      expect(values[1][high+1]).toBeLessThan(values[1][high])
      await control('ext-after').click()
      expect((await state()).t).toBe(years[high+1])
      await control('date-to').selectOption(String(high))
      expect(await control('ext-after').count()).toBe(0)
      await control('date-to').selectOption('18')
      await control('date-from').selectOption('1')
      await check(1,18)
      await control('ext-low').click()
      await check(1,18,true)
      const current=await state()
      await control('original-matrix').click()
      await host.evaluate((e,detail)=>e.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),current)
      expect(await state()).toEqual(current)
      await check(1,18,true)
      // Both handles cover more than one tick on a short timeline.
      // A press off-centre must neither jump a date nor grab its neighbour.
      for(const w of [222,354]){
        await page.setViewportSize({width:w,height:660})
        const start=control('date-from'),end=control('date-to')
        const track=host.locator('.period-scrub')
        const drag=async(a,b,x=0)=>{
          const box=await track.boundingBox()
          const point=j=>box.x+box.width*j/(years.length-1)+x
          const y=box.y+box.height/2
          await page.mouse.move(point(a),y)
          await page.mouse.down()
          if(b!==a)await page.mouse.move(point(b),y,{steps:4})
          await page.mouse.up()
        }
        await control('date-clear').click()
        await start.selectOption('11')
        await end.selectOption('12')
        await drag(11,5)
        expect(await start.inputValue()).toBe('5')
        expect(await end.inputValue()).toBe('12')
        await drag(5,5,4)
        expect(await start.inputValue()).toBe('5')
        await drag(12,19,-4)
        expect(await end.inputValue()).toBe('19')
        expect((await track.boundingBox()).width).toBeGreaterThan(110)
      }
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
    })
  },90000)

  it.runIf(process.env.EWORK_VERIFY_QUOTE_OPENING)('distinguishes pending session prices from flat moves on observed quotes',async()=>{
    const {composeOutput,panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    let missing=0,flat=0
    for(const path of JSON.parse(process.env.EWORK_VERIFY_QUOTE_OPENING)){
      const archive=JSON.parse(readFileSync(path,'utf8'))
      const spec=archive.spec??archive.cards.find(c=>c.type==='market').output
      const {data,reading}=readTemplateModel(typeof spec==='string'?JSON.parse(spec):spec)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
      const values=data.rows
      if(archive.plan&&values.every(r=>r[3]===0)){
        const {panels}=archive.plan
        const prompt='做个研究看板，跟踪'+values.map(r=>r[0]).join('、')+'的最新行情，把现价相对今开与昨日收盘价的变化率放在一起比较。'
        const pending=panelComposition(panels[0],prompt,panels)
        expect(pending.rows).toEqual(['ratio: 2/3 change'])
        const waiting=composeOutput(acceptArtifactOutput(JSON.stringify(data)),pending)
        await verify({data,output:waiting},async f=>{
          const host=f.locator('[data-reading-composition]')
          expect(await host.locator('.move-waiting .move-item').count()).toBe(values.length)
          expect(await host.locator('.move-track,.move-ruler').count()).toBe(0)
          expect(await host.locator('.move-waiting').textContent()).toContain(values[0][7].slice(-8))
          await host.locator('[data-key="move-base-4"]').click()
          expect(await host.locator('.move-track').count()).toBe(values.length)
        })
      }
      missing+=values.filter(r=>r[3]===0).length
      flat+=values.filter(r=>r[2]>0&&r[2]===r[4]).length
      await verify({data,output},async f=>{
        const host=f.locator('[data-reading-composition]')
        const control=key=>host.locator('[data-key="'+key+'"]')
        if(await control('angle-bases').count())await control('analysis').click()
        for(const j of [3,4,5,6]){
          const available=values.some(r=>r[2]>0&&r[j]>0)
          const target=control('move-base-'+j)
          expect(await target.isDisabled()).toBe(!available)
          if(!available)expect(await target.getAttribute('title')).toContain('暂无')
        }
        await control('move-base-4').click()
        const same=values.findIndex(r=>r[2]>0&&r[2]===r[4])
        if(same>=0)expect(await control('move-'+same).locator('.move-pct').textContent()).toBe('0.00%')
        const gap=values.findIndex(r=>r[3]===0)
        if(gap>=0){
          await control('move-'+gap).click()
          expect(await host.locator('.move-facts b').first().textContent()).toBe('—')
          expect(await host.locator('.price-meta').textContent()).toContain('暂无')
        }
        await control('angle-matrix').click()
        const items=host.locator('.column-view.session-prices')
        const fields=await items.locator('.field-head button').evaluateAll(bs=>bs.map(b=>Number(b.dataset.key.slice(5))))
        const shown=await items.locator('.field-row').evaluateAll(rs=>rs.map(r=>[Number(r.dataset.key.slice(5)),
          ...Array.from(r.querySelectorAll('.field-raw'),n=>n.textContent)]))
        expect(shown).toHaveLength(values.length)
        for(const [i,...prices]of shown)expect(prices).toEqual(fields.map(j=>values[i][j]>0?values[i][j].toFixed(2):'—'))
        const source=JSON.parse(await f.locator('#sherlock-template-data').textContent())
        expect(source.data.rows).toEqual(values)
      })
    }
    expect(missing).toBeGreaterThan(0)
    expect(flat).toBeGreaterThan(0)
  },90000)

  it.runIf(process.env.EWORK_VERIFY_QUOTE_AXES)('uses the full shared axis for a one-sided batch without moving zero between open and prior close',async()=>{
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const directions=new Set()
    for(const path of JSON.parse(process.env.EWORK_VERIFY_QUOTE_AXES)){
      const {cards}=JSON.parse(readFileSync(path,'utf8'))
      const raw=cards.find(c=>c.type==='market').output
      const {data,reading}=readTemplateModel(typeof raw==='string'?JSON.parse(raw):raw)
      const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
      const rates=data.rows.flatMap(row=>[3,4].map(b=>row[2]>0&&row[b]>0?row[2]/row[b]-1:0))
      const edge=Math.min(...rates)>=0?0:Math.max(...rates)<=0?1:null
      directions.add(edge)
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const range=async()=>host.locator('.move-grid').evaluate(grid=>{
          const track=grid.querySelector('.move-track')
          const bar=track.getBoundingClientRect()
          const origin=parseFloat(getComputedStyle(track,'::before').left)
          const ticks=[...grid.querySelectorAll('.move-ruler span')].map(e=>e.getBoundingClientRect())
          const gridBox=grid.getBoundingClientRect()
          const visible=ticks.filter(t=>t.width>0)
          const inside=visible.every(t=>t.left>=gridBox.left-1&&t.right<=gridBox.right+1)
          const apart=visible.every((t,i)=>i===0||t.left>=visible[i-1].right+2)
          const bars=[...grid.querySelectorAll('.move-track i')].map(e=>e.getBoundingClientRect())
          const price=[...grid.querySelectorAll('.move-heading .quote-now,.move-heading .quote-pair')]
            .find(el=>el.getClientRects().length)
          const text=document.createRange()
          text.selectNodeContents(price)
          const rects=[...text.getClientRects()]
          return {priceLines:rects.length,spacing:bar.left-rects[0].right,inside,apart,
            ownLine:bar.top>=grid.querySelector('.move-item .stock').getBoundingClientRect().bottom,
            fraction:origin/bar.width,origin:origin+bar.left,label:ticks[1].x+ticks[1].width/2,
            left:bar.left,right:bar.right,bars:bars.map(b=>[b.left,b.right]),peak:Math.max(...bars.map(b=>b.width))/bar.width}
        })
        for (const w of (width>700?[width,611,488]:[width,355,313,280,276,206])){
          await page.setViewportSize({width:w,height:416})
          let first
          for (const base of [3,4]){
            await host.locator('[data-key="move-base-'+base+'"]').click()
            const s=await range()
            expect(s.priceLines).toBe(1)
            if(w>=480)expect(s.spacing).toBeGreaterThanOrEqual(17)
            expect(s.inside&&s.apart).toBe(true)
            if(w<=276){
              expect(s.ownLine).toBe(true)
              expect(s.right-s.left).toBeGreaterThanOrEqual(w-32)
            }else{
              expect(s.ownLine).toBe(false)
              expect(s.right-s.left).toBeGreaterThanOrEqual(54)
            }
            expect(Math.abs(s.origin-s.label)).toBeLessThan(1)
            expect(s.fraction).toBeCloseTo(first?.fraction??s.fraction,3)
            if(edge!==null)expect(s.fraction).toBeCloseTo(edge,3)
            else expect(s.fraction).toBeGreaterThan(0)
            expect(s.bars.length).toBe(data.rows.length)
            for(const [left,right] of s.bars){
              expect(left).toBeGreaterThanOrEqual(s.left-1)
              expect(right).toBeLessThanOrEqual(s.right+1)
            }
            if(first&&edge!==null)expect(Math.max(s.peak,first.peak)).toBeGreaterThan(.9)
            first=s
          }
        }
      })
    }
    expect(directions).toEqual(new Set([0,1,null]))
  },60000)

  it('changes the basis on real Tencent quotes without substituting the published daily percentage',async()=>{
    const text='做一张腾讯行情工作台，美的集团、格力电器、海尔智家，最新价相对今开的涨幅共用零点；列出两边原价，每分钟更新。'
    const args={operation:'query',source:'tencent-quotes',parameters_json:JSON.stringify({symbols:['sz000333','sz000651','sh600690']})}
    const response=await client.query(args)
    const observed=[{tool:'public_data_query',args,response}]
    const [v]=workbenchBindings(text,observed)
    expect(v?.id).toBe('equity-prices')
    const {managedSkillInvocationName}=await import('../packages/dsh-integration-runtime/skill-policy.js')
    const call=(name,args)=>({type:'tool/call',data:{name,arguments:JSON.stringify(args)}})
    const reads=[
      call('public_data_query',{operation:'catalog'}),
      call('skill',{name:managedSkillInvocationName({id:'builtin:ework-finance-analysis'})})
    ]
    expect(pricePlanningOffer(text,reads,[])?.hint).toContain('tencent-quotes')
    expect(pricePlanningOffer(text,reads,observed)).toBeUndefined()
    reads.push(call('public_data_query',args))
    expect(pricePlanningOffer(text,reads,observed)?.views).toEqual([v])
    const watch='做个工作台盯美的集团、格力电器和海尔智家，开盘以后跌得最多的是谁？点公司名核对今开、现价、昨收和时间。'
    expect(pricePlanningOffer(watch,[],[])).toBeUndefined()
    const verified=pricePlanningOffer(watch,reads,observed)
    expect(verified?.views[0]?.id).toBe('equity-prices')
    expect(verified?.views[0]?.publicData.intervalMinutes).toBe(1)
    expect(panelComposition({type:'market',publicData:verified.views[0].publicData},watch)?.rows).toEqual(['ratio: 2/3 change asc'])
    expect(pricePlanningOffer(watch+'只在今天查一次，不要自动刷新。',reads,observed)?.views[0]?.publicData.intervalMinutes).toBe(0)
    for(const raw of [
      watch.replace('海尔智家','海尔智家、海信家电'),watch.replace('开盘以后','开盘后十分钟'),
      watch.replace('开盘以后','开盘后曾经'),watch.replace('开盘以后','开盘到中午'),
      watch.replace('开盘以后','开盘之后相对昨收'),watch.replace('盯','盯港股'),
      watch.replace('跌得最多','跌了多少元'),watch+'我想看分时走势。',watch+'只用同花顺。'
    ])expect(pricePlanningOffer(raw,reads,observed),raw).toBeUndefined()
    expect(pricePlanningOffer(text,reads,[])).toBeUndefined()
    expect(pricePlanningOffer(text,[...reads,reads.at(-1)],observed)).toBeUndefined()
    expect(pricePlanningOffer(text,[...reads,call('research_workbench_create',{})],observed)).toBeUndefined()
    expect(workbenchBindings(text.replace('海尔智家','宁德时代'),observed)).toEqual([])
    expect(workbenchBindings(text.replace('海尔智家','海尔智家、宁德时代'),observed)).toEqual([])
    for(const extra of ['，另外也查宁德时代','，再看看比亚迪','，这四只股票都要','，今天9:30的价格']){
      expect(workbenchBindings(text+extra,observed),extra).toEqual([])
    }
    const panel={type:'market',title:'家电盘中表现',publicData:v.publicData}
    // The market may move after the identity lookup. Check the exact
    // response consumed by the renderer, including its later timestamp.
    let quote
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},{
      ...client,query:async(...params)=>{quote=await client.query(...params);return quote}
    })
    expect(result.recipe.intervalMinutes).toBe(1)
    expect(result.recipe.requests).toHaveLength(1)
    expect(result.data.rows).toHaveLength(3)
    const {JsonResearchTaskStorage,ResearchTaskRuntime}=await import('../packages/dsh-research-task-runtime/index.js')
    const {mkdtemp,rm}=await import('node:fs/promises')
    const {join}=await import('node:path')
    const {tmpdir}=await import('node:os')
    const dir=await mkdtemp(join(tmpdir(),'ework-quote-view-'))
    let restored
    try{
      const storage=new JsonResearchTaskStorage(join(dir,'tasks.json'))
      // Exercise both the render just produced and the data-only table
      // an earlier client would have persisted from that very same quote.
      const expected=readTemplateModel(JSON.parse(result.output))
      expect(expected.reading.rows).toContain('ratio: 2/3 change')
      const prior=acceptArtifactOutput(JSON.stringify(expected.data))
      expect(readTemplateModel(JSON.parse(prior)).reading).toBeUndefined()
      for(const finalOutput of [result.output,prior]){
        const now=Date.now()
        await storage.save({version:1,tasks:[{...panel,finalOutput,taskId:'quote-view',parentSessionId:'quotes',
          canvasNodeId:'prices',kind:'container',state:'completed',createdAt:now,completedAt:now,
          prompt:text,reading:panelComposition(panel,text),lastSeq:1}]})
        for(let restart=0;restart<2;restart++){
          const runtime=new ResearchTaskRuntime({storage,adapter:{start(){throw Error('unexpected task restart')}}})
          await runtime.restore()
          restored=runtime.inspect({parentSessionId:'quotes',taskId:'quote-view',afterSeq:0}).finalOutput
          expect(readTemplateModel(JSON.parse(restored))).toEqual(expected)
          expect((await storage.load()).tasks[0].finalOutput).toBe(result.output)
          await runtime.dispose()
        }
      }
    }finally{await rm(dir,{recursive:true,force:true})}
    await verify({...result,output:restored},async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const original=await f.locator('#sherlock-template-data').textContent()
      const view=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const rows=data.rows
      for(const row of rows){
        const t=quote.records.find(r=>r.code===row[1])
        expect(row).toEqual([t.name,t.code,t.price??null,t.open??null,t.previousClose??null,t.high??null,t.low??null,t.time,t.changePercent??null])
      }
      await headerGroup(host,'.price-bases')
      if(width>700){
        for(const [w,h] of [[640,400],[589,275],[574,251],[868,270]]){
          await page.setViewportSize({width:w,height:h})
          await expect.poll(()=>host.locator('.move-grid').evaluate(grid=>{
            const viewport=grid.getBoundingClientRect(),top=grid.firstElementChild.getBoundingClientRect().bottom
            const rows=[...grid.querySelectorAll('.move-item')]
            const visible=rows.filter(row=>{
              const b=row.getBoundingClientRect()
              return b.bottom>top+1&&b.top<viewport.bottom-1
            })
            const whole=visible.filter(row=>{
              const b=row.getBoundingClientRect()
              return b.top>=top-1&&b.bottom<=viewport.bottom+1
            })
            const inset=rows.map(row=>row.querySelector('strong').getBoundingClientRect().top-row.getBoundingClientRect().top)
            const detail=grid.nextElementSibling.getBoundingClientRect()
            return whole.length>=2&&whole.length===visible.length&&
              Math.max(...inset)-Math.min(...inset)<1&&detail.bottom<=innerHeight+1
          })).toBe(true)
        }
        await page.setViewportSize({width,height:416})
      }
      await control('move-base-3').press('End')
      expect(await control('move-base-6').evaluate(el=>el.matches(':focus'))).toBe(true)
      await control('move-base-6').press('Home')
      expect(await control('move-base-3').evaluate(el=>el.matches(':focus'))).toBe(true)
      await control('move-1').click()
      expect(await host.locator('.move-detail').evaluate(el=>{
        const box=s=>el.querySelector(s).getBoundingClientRect()
        const facts=box('.move-facts'),label=box('.move-name'),math=box('.move-formula')
        const split=label.right<math.left&&Math.abs(label.top-math.top)<6
        return label.bottom<=facts.top+1&&(innerWidth>540?split:math.top>=facts.bottom)&&
          el.scrollWidth<=el.clientWidth+1
      })).toBe(true)
      let pairedZero,pairedPixels,extremePixels
      for(const col of [3,4,5,6]){
        let zero,pixelsPerPoint
        await control('move-base-'+col).click()
        const facts=await host.locator('.move-facts>span').evaluateAll(els=>els.map(e=>
          [e.firstChild.textContent,e.lastChild.textContent]))
        expect(facts).toEqual(['今开','现价','昨收'].map((name,i)=>{
          const value=rows[1][[3,2,4][i]]
          return [name,Number.isFinite(value)?value.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:8}):'—']
        }))
        expect(await host.locator('.move-detail').innerText()).toContain(rows[1][7].slice(-8))
        expect((await view()).s).toBe(rows[1][1])
        const [, ,last,,,high,low]=rows[1]
        const hasRange=[last,high,low].every(n=>Number.isFinite(n)&&n>0)&&low<high&&last>=low&&last<=high
        const range=host.locator('.move-range')
        expect(await range.count()).toBe(Number(hasRange))
        expect(await range.isVisible()).toBe(hasRange)
        if(await range.isVisible()){
          const scale=await range.locator('.day-scale').boundingBox()
          const marker=await range.locator('i').boundingBox()
          expect(Math.abs(marker.x+marker.width/2-scale.x-scale.width*(last-low)/(high-low))).toBeLessThan(1)
          const label=await range.getAttribute('aria-label')
          expect(label).toContain(rows[1][0])
          expect(label).toContain('日内最低')
          const day=await range.boundingBox()
          const facts=await host.locator('.move-facts').boundingBox()
          const equation=await host.locator('.move-formula').boundingBox()
          if(width>570){
            expect(day.x).toBeGreaterThan(facts.x+facts.width)
            expect(day.x+day.width).toBeLessThan(equation.x)
          }else{
            expect(day.y).toBeGreaterThanOrEqual(facts.y+facts.height)
            expect(day.y+day.height).toBeLessThanOrEqual(equation.y)
            const [left,right]=await range.locator('.day-values b').evaluateAll(els=>els.map(el=>el.getBoundingClientRect()))
            expect(left.right).toBeLessThan(scale.x)
            expect(right.left).toBeGreaterThan(scale.x+scale.width)
            expect(Math.abs(left.top-right.top)).toBeLessThan(1)
          }
        }
        const list=rows.map((r,i)=>({i,v:r[col]>0&&r[2]>0?(r[2]/r[col]-1)*100:null})).sort((a,b)=>
          a.v===null||b.v===null?Number(a.v===null)-Number(b.v===null):b.v-a.v)
        const changes=rows.flatMap(r=>[3,4].map(j=>r[2]>0&&r[j]>0?r[2]/r[j]-1:0))
        const edge=col===5&&list.every(r=>!(r.v>0))?1:col===6&&list.every(r=>!(r.v<0))?0:null
        for(const [rank,{i,v}] of list.entries()){
          const item=host.locator('.move-item').nth(rank)
          expect(await item.getAttribute('data-key')).toBe('move-'+i)
          const label=await item.locator('.move-pct').textContent()
          if(v===null)expect(label).toBe('—')
          else expect(Number(label.replace('−','-').replace('%',''))).toBeCloseTo(v,2)
          const bar=await item.locator('.move-track').evaluate(el=>{
            const {x,width}=el.getBoundingClientRect()
            const start=parseFloat(getComputedStyle(el,'::before').left)
            const mark=el.querySelector('i')?.getBoundingClientRect()
            const tick=el.closest('.move-grid').querySelector('.move-ruler span:nth-child(2)').getBoundingClientRect()
            return {zero:x+start,fraction:start/width,tick:tick.x+tick.width/2,
              mark:mark&&{width:mark.width,start:mark.left,end:mark.right}}
          })
          zero??=bar.zero
          expect(bar.zero).toBeCloseTo(zero,1)
          expect(Math.abs(bar.tick-zero)).toBeLessThan(1)
          if(edge!==null)expect(bar.fraction).toBeCloseTo(edge,3)
          else{
            if(changes.some(n=>n>0)&&changes.every(n=>n>=0))expect(bar.fraction).toBeCloseTo(0,3)
            else if(changes.some(n=>n<0)&&changes.every(n=>n<=0))expect(bar.fraction).toBeCloseTo(1,3)
            else{
              expect(bar.fraction).toBeGreaterThan(.249)
              expect(bar.fraction).toBeLessThan(.751)
            }
            pairedZero??=bar.zero
            expect(bar.zero).toBeCloseTo(pairedZero,1)
          }
          if(v===null)expect(bar.mark).toBeUndefined()
          else if(v!==0){
            expect(Math.abs((v>0?bar.mark.start:bar.mark.end)-zero)).toBeLessThan(1)
            if(bar.mark.width>1){
              // Highs and lows each use the entire axis, with zero at
              // opposite ends. Within either pair the scale stays fixed.
              pixelsPerPoint??=bar.mark.width/Math.abs(v)
              if(edge!==null)extremePixels??=pixelsPerPoint
              else pairedPixels??=pixelsPerPoint
              const pixels=edge!==null?extremePixels:pairedPixels
              expect(Math.abs(bar.mark.width-pixels*Math.abs(v))).toBeLessThan(1)
            }
          }
          expect(await item.getAttribute('aria-label')).toContain(rows[i][7])
        }
      }
      const lowFirst=async j=>{
        const list=rows.map((r,i)=>({i,v:r[j]>0&&r[2]>0?(r[2]/r[j]-1)*100:null}))
          .sort((a,b)=>a.v===null||b.v===null?Number(a.v===null)-Number(b.v===null):a.v-b.v)
        expect(await host.locator('.move-item').evaluateAll(els=>els.map(el=>el.dataset.key))).toEqual(list.map(r=>'move-'+r.i))
        expect(await control('move-sort').getAttribute('aria-label')).toContain('变化率由低到高')
        expect((await view()).ratio).toBe('ratio: 2/'+j+' change asc')
        expect((await view()).s).toBe(rows[1][1])
      }
      await control('move-sort').press('Enter')
      await lowFirst(6)
      await control('move-base-3').click()
      await lowFirst(3)
      const rising=await view()
      await control('original').click()
      // Verify every original quote and resize preference in the same
      // provider-backed table, including the last timestamp and percentage.
      if(width<400){
        const pane=f.locator('.market-table-wrap')
        const next=f.locator('button[aria-label="查看右侧列"]')
        const previous=f.locator('button[aria-label="查看左侧列"]')
        // The whole heading is a click target. A short table and its
        // optional readout share the available height without a blank band.
        await page.setViewportSize({width:390,height:492})
        const rowReader=f.locator('details[data-row-reader]')
        await expect.poll(()=>rowReader.evaluate(el=>el.open)).toBe(true)
        const inspect=async()=>pane.evaluate(el=>{
          const t=el.querySelector('table'),details=document.querySelector('[data-row-reader]')
          const rect=o=>o.getBoundingClientRect()
          const header=t.querySelector('thead'),selected=t.querySelector('tbody tr[aria-selected=true]')
          return {
            hit:Math.min(...[...header.querySelectorAll('th button')].map(b=>b.offsetHeight)),
            overflow:details.scrollHeight-details.clientHeight,
            gap:rect(details).top-rect(t).bottom,
            visible:!!selected&&rect(selected).top>=rect(el).top+header.offsetHeight-1&&rect(selected).bottom<=rect(el).bottom+1
          }
        })
        await expect.poll(async()=>Math.abs((await inspect()).gap)).toBeLessThanOrEqual(8)
        expect((await inspect()).hit).toBeGreaterThanOrEqual(24)
        expect((await inspect()).overflow).toBeLessThanOrEqual(1)
        // The selected row must not absorb the rest of a tall card in
        // its measured margins. Check the size actually sent to the grid.
        for(const [width,height] of [[720,664],[721,1150]]){
          await page.setViewportSize({width,height})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(width)
          const report=await page.evaluate(()=>window.latestReadingSize)
          const edge=await rowReader.evaluate(el=>el.getBoundingClientRect().bottom)
          expect(report.intrinsicTable).toBe(true)
          expect(report.height).toBeGreaterThanOrEqual(Math.floor(edge))
          expect(report.height).toBeLessThanOrEqual(Math.ceil(edge)+28)
        }
        // Measure from a tall frame, apply the reported height once, and
        // check the actual fields. The surrounding details box can fit
        // while a viewport-relative inner scroller hides the last quote.
        for(const w of [220,306,388,815]){
          await page.setViewportSize({width:w,height:700})
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.width)).toBe(w)
          const height=await page.evaluate(()=>window.latestReadingSize.height)
          await page.setViewportSize({width:w,height})
          const details=async()=>rowReader.evaluate(el=>{
            const list=el.querySelector('dl'),items=[...list.children]
            const x=n=>Math.round(n.getBoundingClientRect().left)
            return el.open&&items.length>1&&new Set(items.map(x)).size>=2&&
              list.scrollHeight<=list.clientHeight+1&&list.scrollWidth<=list.clientWidth+1&&
              items.at(-1).getBoundingClientRect().bottom<=innerHeight+1&&
              items.every(pair=>pair.querySelector('dd').textContent.trim().length>0)
          })
          await expect.poll(details).toBe(true)
        }
        await page.setViewportSize({width:230,height:237})
        const summary=rowReader.locator('summary')
        await expect.poll(()=>rowReader.evaluate(el=>el.open)).toBe(false)
        await summary.click()
        await expect.poll(async()=>(await inspect()).visible).toBe(true)
        await summary.click()
        await page.setViewportSize({width:390,height:492})
        expect(await rowReader.evaluate(el=>el.open)).toBe(false)
        const groups=async()=>pane.evaluate(el=>{
          const headers=[...el.querySelectorAll('th')],bound=el.getBoundingClientRect()
          const first=headers[0].getBoundingClientRect(),visible=[],partial=[]
          for(const [i,header] of headers.entries()){
            const box=header.getBoundingClientRect()
            if(i===0||box.right<=first.right+1||box.left>=bound.left+el.clientWidth-1)continue
            visible.push(i)
            if(box.left<first.right-1||box.right>bound.left+el.clientWidth+1)partial.push(i)
          }
          return {visible,partial,pinned:Math.round(first.left-bound.left)}
        })
        for(const w of [205,212,230,312,364]){
          await page.setViewportSize({width:w,height:362})
          await pane.locator('table').waitFor()
          await expect.poll(()=>pane.getAttribute('data-reader-sets')).toBe('')
          await pane.evaluate(el=>el.scrollLeft=0)
          await expect.poll(()=>previous.isDisabled()).toBe(true)
          const visited=[]
          for(let i=0;i<data.columns.length;i++){
            const {visible,partial,pinned}=await groups()
            expect(pinned).toBe(0)
            expect(partial).toEqual([])
            expect(visible.length).toBeGreaterThan(0)
            const time=data.columns.findIndex(k=>k.includes('最后报价'))
            if(visible.includes(time)){
              const cells=pane.locator('tr:not([hidden])>td:nth-child('+(time+1)+')')
              expect(await cells.count()).toBe(data.rows.length)
              expect(await cells.evaluateAll(ns=>ns.every(n=>n.scrollWidth<=n.clientWidth+1))).toBe(true)
            }
            visited.push(...visible)
            if(await next.isDisabled())break
            await next.click()
          }
          expect(visited).toEqual(data.columns.slice(1).map((_,i)=>i+1))
        }
        const handle=pane.locator('th [data-workbench-column-resize]').nth(1)
        await handle.focus()
        await expect.poll(()=>previous.isDisabled()).toBe(true)
        const prior=(await pane.locator('th').nth(1).boundingBox()).width
        await handle.press('ArrowRight')
        await expect.poll(()=>pane.getAttribute('data-reader-sets')).toBeNull()
        const resized=await pane.locator('th').nth(1).boundingBox()
        expect(resized.width).toBeCloseTo(prior+10,0)
        await page.setViewportSize({width:310,height:368})
        expect((await pane.locator('th').nth(1).boundingBox()).width).toBeCloseTo(resized.width,0)
        await handle.press('Home')
        await expect.poll(()=>pane.getAttribute('data-reader-sets')).toBe('')
        expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
      }
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),rising)
      await lowFirst(3)
      await control('move-sort').click()
      await control('move-base-6').click()
      if(width<400){
        await page.setViewportSize({width:312,height:321})
        await expect.poll(()=>host.locator('.move-grid').evaluate(grid=>{
          const box=grid.getBoundingClientRect(),first=grid.children[0].getBoundingClientRect().bottom
          return [...grid.querySelectorAll('.move-item')].filter(el=>{
            const r=el.getBoundingClientRect()
            return r.top>=first-1&&r.bottom<=box.bottom+1
          }).length
        })).toBe(rows.length)
        expect(await control('move-next').isVisible()).toBe(false)
        expect((await control('move-math').boundingBox()).y).toBeLessThan(300)
        // Once all three can no longer fit, the selected quote follows the pager.
        await page.evaluate(()=>addEventListener('message',({data})=>{
          if(data?.type==='sherlock-workbench-content-size'&&data.width===288&&data.intrinsicTable)
            window.quoteHeight=data.height
        }))
        await page.setViewportSize({width:288,height:269})
        await control('move-next').waitFor()
        await expect.poll(async()=>{
          const math=await control('move-math').boundingBox()
          return math.y+math.height
        }).toBeLessThanOrEqual(269)
        const items=host.locator('.move-item')
        await items.first().click()
        for(let i=1;i<rows.length;i++){
          await control('move-next').press('Enter')
          expect(await items.nth(i).getAttribute('aria-pressed')).toBe('true')
          await expect.poll(()=>items.nth(i).evaluate(el=>{
            const body=el.parentElement,box=el.getBoundingClientRect()
            return box.top>=body.firstElementChild.getBoundingClientRect().bottom-1&&
              box.bottom<=body.getBoundingClientRect().bottom+1
          })).toBe(true)
        }
        expect(await control('move-next').getAttribute('aria-disabled')).toBe('true')
        // Applying the suggested Arrange height must bring every row back.
        await expect.poll(()=>page.evaluate(()=>window.quoteHeight)).toBeGreaterThan(269)
        await page.setViewportSize({width:288,height:await page.evaluate(()=>window.quoteHeight)})
        await expect.poll(()=>host.locator('.move-grid').evaluate(grid=>
          grid.scrollHeight<=grid.clientHeight+1)).toBe(true)
        expect(await control('move-next').isVisible()).toBe(false)
      }
      const saved=await view()
      expect(saved.ratio).toBe('ratio: 2/6 change')
      await control('original').click()
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
      expect(await view()).toEqual(saved)
      expect(await control('move-base-6').getAttribute('aria-pressed')).toBe('true')
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
    })
  },90000)

  it('joins real GitHub and npm records only by explicit pair and keeps both destinations operable',async()=>{
    const text='给我做个研究看板，GitHub Stars 和 npm 最近一周下载次数按排名连线。apache/echarts ↔ echarts，chartjs/Chart.js ↔ chart.js，d3/d3 ↔ d3。每天更新。'
    await observation(text,'仓库和包的排名对照',async({f,data,host,control,view,width,page})=>{
      const rows=data.rows
      expect(rows.map(r=>[r[0].toLowerCase(),r[2]])).toEqual([['apache/echarts','echarts'],['chartjs/chart.js','chart.js'],['d3/d3','d3']])
      expect(data.sources).toHaveLength(rows.length*2)
      expect(new Set(rows.map(r=>r[4]+' '+r[5])).size).toBe(1)
      const sorted=column=>rows.map((_,i)=>i).sort((a,b)=>rows[b][column]-rows[a][column])
      const reversals=sorted(1).flatMap(i=>sorted(1).filter(j=>rows[i][1]>rows[j][1]&&rows[i][3]<rows[j][3]).map(j=>[i,j]))
      const original=await view()
      const verify=async reversed=>{
        for(const side of ['left','right']){
          const prefix='order-'+side+'-'
          const pkg=(side==='right')!==reversed
          const list=await host.locator('button[data-key^="'+prefix+'"]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.key.split('-').at(-1))))
          expect(list).toEqual(sorted(pkg?3:1))
          for(const i of list){
            const full=rows[i][pkg?2:0]
            const link=host.locator('a[slot="source-link-'+prefix+i+'"]')
            expect(await link.getAttribute('href')).toBe((pkg?'https://www.npmjs.com/package/':'https://github.com/')+full)
            expect(await link.getAttribute('aria-label')).toContain(full)
            await link.click({trial:true})
            expect((await control(prefix+i).textContent()).replaceAll(',','')).toBe(String(rows[i][pkg?3:1]))
          }
        }
        expect(await host.locator('.order-lines path').count()).toBe(rows.length)
        expect(await host.locator('.order-grid').evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
        expect(await f.locator('.market-table-wrap a[href]').count()).toBe(rows.length*2)
      }
      if(width<400){
        await page.setViewportSize({width:270,height:321})
        await expect.poll(()=>host.locator('.switches').evaluate(el=>el.clientHeight<=36&&el.scrollWidth<=el.clientWidth+1)).toBe(true)
        const firstMode=host.locator('.switches .mode').first()
        const lastMode=host.locator('.switches .mode').last()
        await firstMode.press('ArrowLeft')
        expect(await lastMode.evaluate(n=>n.matches(':focus'))).toBe(true)
        await lastMode.press('Home')
        expect(await firstMode.evaluate(n=>n.matches(':focus'))).toBe(true)
        expect(await view()).toEqual(original)
        await page.setViewportSize({width:312,height:321})
        await expect.poll(()=>host.evaluate(h=>{
          const rows=[...h.shadowRoot.querySelectorAll('.order-node')]
          const links=[...h.querySelectorAll('a[slot^="source-link-order-"]')]
          const visible=rows.every(r=>r.getBoundingClientRect().bottom<=innerHeight)
          return visible&&links.length===6&&links.every(a=>{
            const label=a.querySelector('span')
            const r=document.createRange()
            r.selectNodeContents(label)
            return r.getBoundingClientRect().width<=label.getBoundingClientRect().width+.01
          })
        })).toBe(true)
      }
      await verify(false)
      if(reversals.length){
        const [i,j]=reversals[0]
        expect(original).toMatchObject({s:rows[i][6],against:rows[j][6]})
        const summary=(await host.locator('.order-verdict').textContent()).replaceAll(',','').replaceAll(' ','')
        expect(summary).toContain('Stars多'+(rows[i][1]-rows[j][1]))
        expect(summary).toContain('下载量少'+(rows[j][3]-rows[i][3]))
      }
      await control('order-swap').click()
      await verify(true)
      await control('order-swap').click()
      expect(await view()).toEqual(original)
      const [first,next]=sorted(1)
      await control('order-left-'+first).press('ArrowDown')
      expect(await control('order-left-'+next).evaluate(n=>n.matches(':focus'))).toBe(true)
      await control('order-left-'+next).press('Enter')
      expect((await view()).s).toBe(rows[next][6])
      for(const i of sorted(3)){
        await control('order-right-'+i).click()
        expect((await view()).s).toBe(rows[i][6])
        expect(await control('order-left-'+i).getAttribute('aria-pressed')).toBe('true')
      }
      if(width<500)expect(await host.locator('.order-verdict').isVisible()).toBe(true)
    })
  },120000)

  it('pins the published extrema to their own years and recomputes them in a narrow selection',async()=>{
    const text='想在一张图里看世界银行 1995 到 2024 年日本的消费价格通胀率，标出最高、最低的年份，区间可调。'
    const offer=planningBindings(text).views.find(v=>v.id==='world-bank-trend')
    expect(offer?.publicData?.profile).toBe('world-bank-trend')
    const panel={type:'chart',title:'日本年度通胀与转折',publicData:offer.publicData,compose:['turn','focus']}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const action=key=>host.locator('[data-key="'+key+'"]')
      const years=data.labels,values=data.series[0].values
      const check=async(left,right)=>{
        const observed=values.slice(left,right+1).filter(Number.isFinite)
        expect(observed.length).toBeGreaterThan(1)
        const box=await host.locator('.extreme-field').boundingBox()
        const scale=await host.locator('.with-extremes').evaluate(panel=>{
          const labels=[...panel.querySelectorAll('.range span')].filter(l=>l.getClientRects().length)
          const lines=[...panel.querySelectorAll('svg.trace line[x1="0"]')].map(l=>l.getBoundingClientRect().top)
          const bounds=labels.map(l=>{
            const selection=document.createRange()
            selection.selectNodeContents(l)
            return selection.getBoundingClientRect()
          }).sort((a,b)=>a.top-b.top)
          return {
            aligned:bounds.every(b=>lines.some(y=>Math.abs((b.top+b.bottom)/2-y)<1.6)),
            separate:bounds.every((b,i)=>!i||b.top-bounds[i-1].bottom>=3),
            ticks:labels.map(l=>l.textContent),rules:lines.length,
            grouped:!!panel.querySelector('.focal .focus-sample .hint+b')
          }
        })
        expect(scale).toMatchObject({aligned:true,separate:true,grouped:true})
        expect(scale.rules).toBeGreaterThanOrEqual(3)
        if(scale.ticks.length){
          expect(new Set(scale.ticks).size).toBe(scale.ticks.length)
          expect(scale.ticks.every(label=>label.endsWith('%'))).toBe(true)
          expect(scale.ticks.length).toBeGreaterThanOrEqual(3)
        }
        for(const name of ['low','high']){
          const v=(name==='low'?Math.min:Math.max)(...observed)
          const year=values.findIndex((n,i)=>i>=left&&i<=right&&n===v)
          const mark=action('turn-'+name)
          expect(await mark.getAttribute('aria-label')).toContain(years[year])
          const stem=await host.locator('.peak-stem.'+name).boundingBox()
          const x=box.x+box.width*(7+486*(year-left)/(right-left))/500
          expect(Math.abs(stem.x-x)).toBeLessThan(1.2)
          await mark.click()
          expect(await action('date').locator('option:checked').textContent()).toContain(years[year])
        }
      }
      await check(0,years.length-1)
      await action('inspect').press('Home')
      await action('inspect').press('ArrowRight')
      expect(await action('date').locator('option:checked').textContent()).toContain(years[1])
      if(!await action('date-from').count())await action('date-range').click()
      await action('date-to').selectOption('9')
      await action('date-from').selectOption('2')
      await check(2,9)
      await action('date-to').selectOption('3')
      await check(2,3)
      await action('date-clear').click()
      await check(0,years.length-1)
    })
  },90000)

  it('brushes one real date window across ranks, relative changes, heat, crossings and the original',async()=>{
    const text='世界银行 2016 到 2024 年中国、美国、日本实际 GDP 年增速。我要自己拖选一段时间看换位、日期色阶和相对各自起点的变化。'
    const [v]=planningBindings(text).views
    expect(v?.id).toBe('world-bank-trend')
    const panel={type:v.type,publicData:v.publicData,title:'换位与增速',compose:['pair','heat','rank: name value change']}
    const reading=panelComposition(panel,text)
    expect(reading.brush).toBe(true)
    const result=await preparePublicDataPanel({...panel,reading},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=k=>host.locator('[data-key="'+k+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const before=await f.locator('#sherlock-template-data').textContent()
      const last=data.labels.length-1
      const drag=async(a,b)=>{
        const plot=host.locator('.period-scrub')
        await plot.scrollIntoViewIfNeeded()
        const box=await plot.boundingBox()
        const point=i=>box.x+box.width*i/last
        const y=box.y+box.height/2
        await page.mouse.move(point(a),y)
        await page.mouse.down()
        await page.mouse.move(point(b),y,{steps:5})
        await page.mouse.up()
      }
      const check=async(left,right)=>{
        expect((await state()).span).toEqual([data.labels[left],data.labels[right]])
        expect(await control('date').locator('option').allTextContents()).toEqual(data.labels.slice(left,right+1))
        const n=right-left+1
        expect(await host.locator('.tile').count()).toBe(n*data.series.length)
        const values=data.series[0].values
        const delta=values[right]-values[left]
        expect(await host.locator('.period-info b').textContent()).toContain(delta.toLocaleString('zh-CN',{maximumFractionDigits:2})+' 百分点')
        const differences=values.map((v,i)=>v-data.series[1].values[i]).slice(left,right+1)
        const flips=differences.slice(1).filter((v,t)=>v*differences[t]<0).length
        expect(await host.locator('.events').textContent()).toContain(flips?'互换 '+flips+' 次':'未见高低互换')
        expect(await control('date-from').locator('option').nth(right).isDisabled()).toBe(true)
        expect(await control('date-to').locator('option').nth(left).isDisabled()).toBe(true)
      }
      await drag(last-1,2)
      await check(2,last-1)
      await drag(2,1)
      await check(1,last-1)
      await control('date-from').selectOption('3')
      await check(3,last-1)
      await control('date-range').click()
      await control('original').click()
      expect((await state()).o).toBe(true)
      await control('analysis').click()
      expect((await state()).span).toEqual([data.labels[3],data.labels[last-1]])
      await control('date').selectOption({label:data.labels[4]})
      await control('angle-trace').click()
      expect((await state()).t).toBe(data.labels[4])
      await control('original').click()
      expect(await f.locator('.chart-readout').innerText()).toContain(data.labels[4])
      await control('original-matrix').click()
      const active=f.locator('.comparison-map td[aria-selected=true]')
      expect(await active.evaluate(td=>td.parentNode.sectionRowIndex)).toBe(4)
      const grid=f.locator('.comparison-map tbody tr')
      await grid.nth(3).locator('td').first().click()
      await control('analysis').click()
      expect((await state()).t).toBe(data.labels[3])
      expect((await state()).span).toEqual([data.labels[3],data.labels[last-1]])
      await control('original').click()
      await f.locator('svg.template-chart').press('Home')
      await control('analysis').click()
      expect((await state()).t).toBe(data.labels[0])
      expect((await state()).span).toBeUndefined()
      await control('date-range').click()
      await drag(2,last-1)
      await control('date-clear').click()
      expect((await state()).span).toBeUndefined()
      expect(await control('date').locator('option').count()).toBe(data.labels.length)
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(before)
    })
  },65000)

  it('matches intervals against real next-hour precipitation totals, including the exclusive end',async()=>{
    await observation('用 MET Norway 比较广州(23.1291,113.2644)和深圳(22.5431,114.0579)未来24小时的逐小时降水量和气温，找出两地降水量均为零的时段。北京时间，每小时更新。','无雨时段',
      async({data,control,view,host})=>{
        const rows=data.rows
        expect(rows.length).toBe(24)
        expect(data.exploration.fields.map(f=>f.name)).toEqual(['下一小时降水量','气温'])
        const pass=rows.map(r=>[r[1],r[3]].some(n=>Number.isFinite(n)&&n!==0)?'false':
          r[1]===0&&r[3]===0?'true':'unknown')
        const slots=host.locator('.hour-slots i')
        expect(await slots.evaluateAll(ns=>ns.map(n=>n.dataset.hit))).toEqual(pass)
        expect(await control('measure').count()).toBe(0)
        const windows=[]
        for(const [i,hit] of pass.entries()){
          if(hit!=='true')continue
          if(!i||pass[i-1]!=='true')windows.push([])
          windows.at(-1).push(i)
        }
        const options=host.locator('.window-list button')
        expect(await options.count()).toBe(windows.length>1?windows.length:0)
        if(windows.length){
          const longest=windows.reduce((a,b)=>a.length>=b.length?a:b)
          if(windows.length>1){
            for(const [k,group] of windows.entries()){
              await options.nth(k).click()
              expect(await control('date').inputValue()).toBe(String(group[0]))
            }
          }
          await control('hour-first').click()
          expect(await control('date').inputValue()).toBe(String(longest[0]))
          expect(await control('hour-first').textContent()).toContain(longest.length+' 小时')
          const audit=host.locator('.rain-audit'),table=audit.locator('tbody tr')
          expect(await host.locator('.hour-slots [data-run]').count()).toBe(longest.length)
          if(!await audit.evaluate(a=>a.open))await audit.locator('summary').click()
          const originals=await table.evaluateAll(trs=>trs.map(tr=>[...tr.querySelectorAll('td')].map(td=>td.firstChild.textContent)))
          expect(originals).toEqual(longest.map(i=>[rows[i][1]+' mm',rows[i][3]+' mm']))
          await control('rain-row-'+longest.at(-1)).click()
          expect(await control('date').inputValue()).toBe(String(longest.at(-1)))
          expect(await audit.evaluate(a=>a.open)).toBe(true)
          await audit.locator('summary').click()
          await slots.first().hover()
          expect(await control('date').inputValue()).toBe(String(longest.at(-1)))
          expect(await host.locator('.hour-focus b').textContent()).toContain(rows[0][0].slice(5))
          await control('where-ledger').press('Home')
          expect(await audit.evaluate(a=>a.open)).toBe(false)
          if(longest.length===rows.length&&new Set(rows.map(r=>r[2])).size>1)
            expect(await host.locator('.rain-caption').innerText()).toContain('气温')
        }
        await control('where-ledger').press('End')
        const until=new Date(Date.parse(rows.at(-1)[0].replace(' ','T')+'Z')+3600000).toISOString().slice(11,16)
        expect(await host.locator('.hour-focus b').textContent()).toContain('– '+until)
        await control('angle-trace').click()
        expect((await view()).t).toBe(rows.at(-1)[0])
        expect(await host.locator('.field svg rect').count()).toBe(rows.flatMap(r=>[r[1],r[3]]).filter(Number.isFinite).length)
        expect(await host.locator('.field svg path').count()).toBe(0)
        await control('measure').selectOption('1')
        expect((await view()).m).toBe('气温')
        expect(await host.locator('.field svg path').count()).toBe(2)
        await control('analysis').click()
        expect(await slots.evaluateAll(ns=>ns.map(n=>n.dataset.hit))).toEqual(pass)
      })
  },65000)

  it('keeps the requested internal tabs for one public query and lets incomplete scopes exit',async()=>{
    const {initialTabContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const names=['research_workbench_create','research_workbench_source_catalog']
    const tools=names.map(name=>({name}))
    const cases=[
      ['建一个研究工作台。只要一个组件，在组件内用三个页签看下载量排序、累计份额和原始数据。看 npm 上的 vue、react、svelte、solid-js、preact 最近七天下载量。前几名包合起来能占到这里面 80%？这个比例我想自己改。之后还会回来复查。',
        '包下载量与累计占比',['下载排序','累计份额','原数'],['rank','share','raw']],
      ['研究中帮我新建一个历史工作台。只要一个组件，组件内有三个页签，分别看年度对比、走势和原数，时间选择固定放在右侧。用世界银行的 CPI 年通胀率，比较西班牙、葡萄牙、意大利 2005 年至 2024 年的变化，只复盘这个区间。',
        '南欧通胀率年度对比',['年度对比','走势','原数'],['annual','trace','raw']]
    ]
    for(const [raw,title,labels,keys] of cases){
      const {views}=planningBindings(raw)
      const scope=initialTabContext({},tools,raw,views)
      expect(scope?.tools.map(t=>t.name)).toEqual(names)
      expect(initialTabContext({},tools.slice(0,1),raw,views)).toBeUndefined()
      for(const text of [raw+'另外导出表格。',raw.replace('原数','地图').replace('原始数据','地图')]){
        expect(initialTabContext({},tools,text,planningBindings(text).views)).toBeUndefined()
      }
      const [view]=views,reading=panelComposition(view,raw)
      expect(reading.tabs).toEqual(keys)
      const result=await preparePublicDataPanel({...view,title,reading},client)
      if(view.id==='npm-downloads'){
        expect(result.data.rows).toHaveLength(5)
        expect(view.publicData.intervalMinutes).toBe(1440)
      }else{
        expect(result.data.labels).toHaveLength(20)
        expect(result.data.series).toHaveLength(3)
        expect(view.publicData.intervalMinutes??0).toBe(0)
      }
      await verify(result,async f=>{
        const toggles=f.locator('.switches .mode')
        if(view.id==='npm-downloads'){
          expect(await f.locator('.source-period').innerText()).toBe(result.data.asOf)
          const packages=[...result.data.rows].sort((a,b)=>b[1]-a[1])
          const bars=f.locator('.row-list-bars .row:not(.labels)')
          for(const i of [0,2,1,4]){
            await bars.nth(i).click()
            const info=f.locator('.package-facts')
            expect(await info.locator('.pkg-fact').count()).toBe(3)
            expect(await info.innerText()).toContain(packages[i][0])
            expect(await info.innerText()).toContain(Math.abs(packages[i][1]-packages[i===0?1:i-1][1]).toLocaleString('zh-CN'))
            expect(await info.innerText()).not.toContain('统计开始')
          }
        }
        expect(await toggles.allTextContents()).toEqual(labels)
        for(const i of [1,2,0]){
          await toggles.nth(i).click()
          expect(await toggles.nth(i).getAttribute('aria-pressed')).toBe('true')
          expect(await toggles.allTextContents()).toEqual(labels)
        }
      })
    }
  },90000)

  it('keeps view navigation first and date navigation together above the live observations',async()=>{
    await observation('用 MET Norway 对比北京(39.9042,116.4074)和上海(31.2304,121.4737)未来24小时逐小时气温和风速，北京时间，每小时更新。','逐时预报',
      async({data,host,control,view,page,width})=>{
        const viewport=page.viewportSize()
        const geometry=()=>host.evaluate(async element=>{
          await document.fonts.ready
          const pane=element.shadowRoot
          const bounds=selector=>pane.querySelector(selector).getBoundingClientRect()
          const top=bounds('header'),tab=bounds('.switches .mode'),group=bounds('.time-tools')
          const first=bounds('[data-key="prev"]'),date=bounds('[data-key="date"]'),last=bounds('[data-key="next"]')
          const editor=bounds('.time-range'),info=bounds('.instrument-time')
          const active=pane.querySelector('.switches .mode[aria-pressed=true]')
          const underline=getComputedStyle(active,'::after')
          const center=r=>r.y+r.height/2
          const flat=node=>{
            const style=getComputedStyle(node)
            return style.boxShadow==='none'&&style.borderBottomWidth==='0px'
          }
          return {
            flat:[active,pane.querySelector('.dates'),pane.querySelector('.dates select')].every(flat),
            marked:parseFloat(underline.height)>=2&&parseFloat(underline.width)<active.offsetWidth,
            touch:[tab,date,first,last].every(r=>r.height>=28&&r.width>=24),
            centered:[first,last].every(r=>Math.abs(center(r)-center(date))<1),
            left:Math.abs(tab.left-top.left),right:Math.abs(group.right-top.right),
            ordered:Boolean(pane.querySelector('.switches').compareDocumentPosition(pane.querySelector('.time-tools'))&Node.DOCUMENT_POSITION_FOLLOWING),
            together:first.right<=date.left+1&&last.left>=date.right-1&&Math.abs(first.y-last.y)<1,
            separated:info.top>=Math.max(top.bottom,editor.height?editor.bottom:0)+3,
            overflow:pane.querySelector('header').scrollWidth>top.width+1||document.documentElement.scrollWidth>innerWidth+1,
            stable:[date.x,date.y,date.width,top.height].map(Math.round)
          }
        })
        const check=async()=>{
          const box=await geometry()
          expect(box.left).toBeLessThanOrEqual(1)
          expect(box.right).toBeLessThanOrEqual(1)
          expect(box).toMatchObject({ordered:true,together:true,separated:true,overflow:false,flat:true,marked:true,touch:true,centered:true})
          return box.stable
        }
        try{
          for(const w of [width,width>600?548:270]){
            await page.setViewportSize({width:w,height:321})
            const initial=await check()
            await control('next').click()
            expect((await view()).t).toBe(data.rows[1][0])
            expect(await check()).toEqual(initial)
            await control('date-range').click()
            await check()
            expect(await host.locator('.period-editor').isVisible()).toBe(true)
            await control('date-range').click()
            await control('latest').click()
            // An empty cursor follows the start of the next forecast after refresh.
            expect((await view()).t).toBe('')
            expect(await control('date').inputValue()).toBe('0')
            expect(await control('date').locator('option:checked').textContent()).toBe(data.rows[0][0])
            expect(await check()).toEqual(initial)
          }
        }finally{await page.setViewportSize(viewport)}
      })
  },90000)

  it('reads actual MET forecasts along one time cursor with synchronized values',async()=>{
    await observation('用 MET Norway 比较广州(23.1291,113.2644)和深圳(22.5431,114.0579)未来24小时气温和风速，北京时间，每小时更新','两地通勤预报',
      async({data,control,view,host})=>{
        expect(await control('date').inputValue()).toBe('0')
        expect(await host.locator('.field svg path').count()).toBe(data.exploration.labels.length)
        const reader=control('trace-reader')
        const bounds=await reader.boundingBox()
        const frame=await host.boundingBox()
        expect(bounds.width).toBeGreaterThan(frame.width/2)
        await reader.click({position:{x:bounds.width*.6,y:bounds.height/2}})
        expect((await view()).t).toBe(data.rows[Math.round((data.rows.length-1)*.6)][0])
        await control('latest').click()
        await control('next').click()
        await control('measure').selectOption('1')
        await control('trace-1').click()
        await control('trace-reader').press('ArrowRight')
        expect(await view()).toMatchObject({s:'深圳',m:'风速',t:data.rows[2][0]})
        for(const j of [2,13,data.rows.length-1]){
          await control('date').selectOption(String(j))
          expect((await view()).t).toBe(data.rows[j][0])
          for(const [i,v]of data.rows[j].slice(1).entries()){
            expect(await control('trace-'+Math.floor(i/2)).locator(':scope > *').nth(i%2+1).textContent()).toBe(v.toLocaleString('zh-CN'))
          }
        }
        await control('latest').click()
        expect(await control('date').inputValue()).toBe('0')
        await control('date-range').click()
        await control('date-from').selectOption('3')
        await control('date-to').selectOption('9')
        expect((await view()).span).toEqual([data.rows[3][0],data.rows[9][0]])
        await control('trace-reader').press('End')
        expect((await view()).t).toBe(data.rows[9][0])
        for(const [i,v] of data.rows[9].slice(1).entries()){
          const td=control('trace-'+Math.floor(i/2)).locator(':scope > *').nth(i%2+1)
          expect(await td.textContent()).toBe(v.toLocaleString('zh-CN'))
        }
        await control('date-clear').click()
        expect((await view()).t).toBe(data.rows[9][0])
      })
  },65000)

  it('resolves redundant dataset labels from real receipts without copying model dates or records',async()=>{
    const {observedSourceViews}=await import('../packages/dsh-research-task-runtime/workbench-source-views.js')
    const {resolveObservedWorkbenchDatasets}=await import('../packages/dsh-research-task-runtime/workbench-observed-refresh.js')
    const args={operation:'query',source:'crossref',parameters_json:JSON.stringify({issn:'0885-2308',limit:20})}
    const response=await client.query(args)
    const observed=[{tool:'public_data_query',args,response}]
    const [{sourceRef}]=observedSourceViews(observed)
    const id='publications',label=response.records[0].journal
    const fields=[{key:'title',label:'论文标题'},{key:'authors',label:'原署名'},{key:'time',label:'出版日'},{key:'doi',label:'DOI'}]
    const reference={id,label,fields,identity:'doi',sourceRef}
    const resolve=extra=>resolveObservedWorkbenchDatasets({sharedDatasets:[{...reference,...extra}]},observed)
    const expected=resolve({})
    const result=resolve({asOf:response.receivedAt.slice(0,10),note:response.timeMeaning})
    expect(result.plan).toEqual(expected.plan)
    expect(result.references.get(id)).toEqual(reference)
    const [dataset]=result.plan.sharedDatasets
    expect(dataset.records.map(r=>r.id)).toEqual(response.records.map(r=>r.doi))
    expect(dataset.records.map(r=>r.time)).toEqual(response.records.map(r=>r.time))
    expect(dataset.asOf).toContain('获取于 '+response.receivedAt.slice(0,16).replace('T',' '))
    expect(dataset.asOf).toContain('未提供统一数据时点')
    expect(()=>resolve({records:response.records})).toThrow('sourceRef')
    expect(()=>resolve({asOf:response.records})).toThrow('sourceRef')
    expect(()=>resolveObservedWorkbenchDatasets({sharedDatasets:[reference]},[])).toThrow('sourceRef')
  },55000)

  it.runIf(process.env.EWORK_VERIFY_PARTIAL_JOURNAL)('recognizes an interactive scheduled reading request sent from Research without capturing searches or advice',async()=>{
    const {request}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PARTIAL_JOURNAL,'utf8'))
    const {classifyResearchCreationRequest:classify}=await import('../packages/dsh-research-task-runtime/component-delivery-intent.js')
    const {journalDiscoveryContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const names=['public_data_query','web_search','research_workbench_source_catalog']
    const tools=[...names,'research_workbench_create','bash'].map(name=>({name}))
    const begin=(text,set=tools)=>journalDiscoveryContext({},set,text)
    expect(classify(request,'creation')).toBeNull()
    for(const t of [request,request.replace('想在研究里跟踪','请在研究应用中帮我持续追踪'),
      request.replace('每天检查一次','每周自动更新').replace('按作者看','按作者筛选')]){
      expect(classify(t,'research')).toMatchObject({kind:'workbench',request:t})
      expect(begin(t)?.tools.map(tool=>tool.name)).toEqual(names)
      expect(begin(t)?.system).toContain('sciencedirect-online')
    }
    for(const text of [request.replace('在研究里跟踪','查询'),request.replace('每天检查一次','今天检查一次'),
      request.replace('能按作者看本批共同署名的文章','给我论文标题'),request.replace('在研究里','在当前研究看板里'),
      request+'应该怎么做？',request+'只想咨询。',request+'别建看板。',request+'请发提醒。',
      '他们刚才说，'+request,'有人说，'+request,'假设'+request,
      request+'今天先别做。',request+'请修改已有阅读台。']){
      expect(classify(text,'research'),text).toBeNull()
    }
    for(const text of [request+'另做一张作者关系图。',request+'还要统计影响因子。',request+'另查跨刊作品。',
      request+'只用 Crossref。',request+'对比两本期刊。',request+'不联网。']){
      expect(begin(text)).toBeUndefined()
    }
    expect(begin(request,tools.slice(1))).toBeUndefined()
  })

  it.runIf(process.env.EWORK_VERIFY_JOURNAL_PROGRESS)('counts a real partially covered journal and its refresh separately from a failed component',async()=>{
    const {node,row,plan,sessionId}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_JOURNAL_PROGRESS,'utf8'))
    const feedback=await import('../scripts/lib/research-workbench-feedback.mjs')
    const {data}=readTemplateModel(node.containerSpec)
    expect(data.items.length).toBeGreaterThan(0)
    expect(data.items.every(x=>x.date&&x.url)).toBe(true)
    expect(row.lastSuccess).toBeGreaterThan(0)
    const runtime=Function(feedback.researchWorkbenchFeedbackDefinitions()+'\nreturn {publishResearchWorkbenchProgress,workbenchProgressState}')()
    for(const api of [feedback,runtime]){
      const snapshot=api.publishResearchWorkbenchProgress({},sessionId,[node])
      const available=api.workbenchProgressState([plan],snapshot,false,{rows:[row],ready:true})
      expect(available).toMatchObject({phase:'partial',available:1,completed:0,partial:1,failed:0,gaps:1})
      expect(available.title).toContain('已生成 1 个组件')
      const total=Number(node.unmetRequirements[0].match(/\/ (\d+) 篇/u)[1])
      expect(available.detail).toContain(data.items.length+'/'+total+' 篇')
      expect(available.detail).not.toContain('已生成 0')
      expect(available.refreshDetail).toContain('每天刷新，最近刷新成功')
      expect(api.workbenchProgressState([plan],snapshot,true).detail).toContain('articles')
      expect(JSON.stringify(snapshot)).not.toContain(data.items[0].title)
      expect(JSON.stringify(snapshot)).not.toContain(data.items[0].url)
      // Incomplete saved evidence must retain the ordinary warning, with no inferred coverage.
      const {unmetRequirements,...noReceipt}=node
      expect(api.publishResearchWorkbenchProgress({},sessionId,[noReceipt]).nodes[0].coverage).toBeUndefined()
    }
  })

  it.runIf(process.env.EWORK_VERIFY_ISSUE_FEED)('aligns the journal query and issue controls without detaching identifiers from titles',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_ISSUE_FEED,'utf8'))
    const card=cards.find(c=>c.type==='reports'&&c.status==='completed')
    const {data}=readTemplateModel(card.output)
    expect(data.sources[0].label).toMatch(/^Crossref · /)
    const counts=new Map()
    for(const item of data.items){
      const month=item.date.slice(0,7)
      counts.set(month,1+(counts.get(month)||0))
    }
    const [month,n]=[...counts].sort((a,b)=>b[1]-a[1])[0]
    expect(counts.size).toBeGreaterThan(1)
    await verify({data,output:JSON.stringify(card.output)},async(f,_,width,page)=>{
      const host=f.locator('body[data-publications]')
      const visor=async w=>{
        await page.setViewportSize({width:w,height:416})
        await expect.poll(()=>host.evaluate(b=>{
          const box=(s,p=b)=>p.querySelector(s).getBoundingClientRect()
          const input=box('#search'),issue=box('.journal-window'),tools=box('.journal-tools')
          const dates=[...b.querySelectorAll('.months > button,#category')].filter(el=>el.offsetWidth)
          const last=dates.at(-1)?.getBoundingClientRect()
          if(!last||Math.abs(last.right-tools.right)>1||Math.abs(input.left-tools.left)>1||
             document.documentElement.scrollWidth>innerWidth+1||tools.height>82)return false
          if(innerWidth<800)return issue.top>=input.bottom&&last.height>=28
          if(input.width<180||Math.abs(input.top-last.top)>2||tools.height>40||
             issue.left<box('.journal-index').right+8)return false
          return [...b.querySelectorAll('article:not([hidden]) .feed-copy')].every(row=>{
            const title=box('h2',row),names=box('.journal-names',row),doi=box('.journal-doi',row)
            if(doi.width&&(Math.abs(doi.left-title.left)>=1||doi.top<title.bottom||doi.top-title.bottom>=6))return false
            if(row.hasAttribute('data-roster')){
              return Math.abs(names.left-title.left)<1&&Math.abs(names.right-title.right)<1&&
                names.top>=Math.max(title.bottom,doi.bottom)
            }
            return names.left>=title.right+20&&Math.abs(names.top-title.top)<1
          })
        })).toBe(true)
      }
      await visor(945)
      await host.locator('.months > button').nth([...counts.keys()].sort().reverse().indexOf(month)+1).click()
      await host.locator('#expand').click()
      for(const w of [800,225,799,945]){
        await visor(w)
        expect(await host.locator('#category').inputValue()).toBe(month)
        expect(await host.locator('.journal-doi:visible').count()).toBe(n)
        await host.evaluate(()=>window.scrollTo(0,160))
        await expect.poll(()=>host.evaluate(b=>{
          const top=s=>b.querySelector(s).getBoundingClientRect()
          return scrollY>0&&Math.abs(top('.journal-tools').top)<1&&
            Math.abs(top('.journal-period:not([hidden])').top-top('.journal-tools').bottom)<1
        })).toBe(true)
        await host.evaluate(()=>window.scrollTo(0,0))
      }
      const shown=host.locator('article:visible')
      const scope=data.items.filter(x=>x.date.startsWith(month))
      expect(await shown.locator('h2 a').evaluateAll(nodes=>nodes.map(node=>node.href))).toEqual(scope.map(x=>x.url))
      expect(await shown.locator('.journal-doi').allTextContents()).toEqual(scope.map(x=>'DOI '+x.summary.split(' · DOI ')[1]))
      await visor(width)
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_LARGE_BYLINE)('steps through a real journal by complete rows and returns to the same article',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_LARGE_BYLINE,'utf8'))
    const card=cards.find(c=>c.type==='reports'&&c.status==='completed')
    const {data}=readTemplateModel(card.output)
    const links=data.items.map(a=>a.url)
    expect(links.length).toBeGreaterThan(10)
    await verify({data,output:JSON.stringify(card.output)},async(f,_,width,page)=>{
      const host=f.locator('body[data-publications]')
      const next=host.getByRole('button',{name:'下一屏'})
      const back=host.getByRole('button',{name:'上一屏'})
      const foot=host.locator('.journal-pages')
      const w=width<500?312:931
      await page.setViewportSize({width:w,height:526})
      await expect.poll(()=>next.isVisible()).toBe(true)
      const frame=()=>host.evaluate(async b=>{
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
        const rail=b.querySelector('.journal-pages')
        const top=b.querySelector('.journal-matches').getBoundingClientRect().bottom
        const bottom=rail.getBoundingClientRect().top-(parseFloat(rail.style.getPropertyValue('--overlap'))||0)
        const shown=[...b.querySelectorAll('article')].filter(r=>{
          const h=r.querySelector('h2').getBoundingClientRect()
          return h.top>=top-1&&r.querySelector('.journal-names').getBoundingClientRect().bottom<=bottom+1
        })
        return {y:scrollY,visible:shown.map(r=>r.querySelector('h2 a').href)}
      })
      const seen=new Set(),visited=[]
      for(let i=0;i<links.length;i++){
        const now=await frame()
        expect(now.visible.length).toBeGreaterThan(0)
        now.visible.forEach(url=>seen.add(url))
        expect(now.y).toBeGreaterThan(visited.at(-1)??-1)
        if(await next.isDisabled())break
        visited.push(now.y)
        await next.click()
      }
      expect(visited.length).toBeGreaterThan(0)
      expect([...seen]).toEqual(links)
      for(const y of visited.reverse()){
        await back.click()
        await expect.poll(async()=>Math.abs((await frame()).y-y)).toBeLessThanOrEqual(2)
      }
      expect(await back.isDisabled()).toBe(true)
      await host.locator('#search').fill(data.items[0].summary.split(' · DOI ').at(-1))
      await expect.poll(()=>foot.isVisible()).toBe(false)
      expect(await host.locator('article:visible h2 a').getAttribute('href')).toBe(links[0])
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_LARGE_BYLINE)('lays out a verified long byline below its title with a reachable collapse action',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_LARGE_BYLINE,'utf8'))
    const card=cards.find(c=>c.type==='reports'&&c.status==='completed')
    const {data}=readTemplateModel(card.output)
    expect(data.sources[0].label).toMatch(/^Crossref · /)
    const people=data.items.map(r=>r.summary.split(' · DOI ')[0].split('、'))
    const i=people.findIndex(list=>list.length>30)
    expect(i).toBeGreaterThanOrEqual(0)
    await verify({data,output:JSON.stringify(card.output)},async(f,_,width,page)=>{
      const host=f.locator('body[data-publications]')
      const article=host.locator('article').nth(i)
      const names=article.locator('.journal-person button:visible')
      const toggle=article.locator('button.more')
      const check=async w=>{
        await page.setViewportSize({width:w,height:414})
        await expect.poll(()=>article.evaluate(row=>{
          const box=s=>row.querySelector(s).getBoundingClientRect()
          const title=box('h2'),head=box('.byline-heading'),list=box('.byline-people'),action=box('button.more')
          const cells=[...row.querySelectorAll('.journal-person button')].map(b=>b.getBoundingClientRect())
          return list.top>=title.bottom&&Math.abs(title.left-list.left)<1&&Math.abs(title.right-list.right)<1&&
            action.top>=head.top-1&&action.bottom<=head.bottom+1&&action.right<=list.right+1&&
            cells.every(r=>r.left>=list.left-1&&r.right<=list.right+1&&r.top>=list.top-1)&&
            (innerWidth<810||cells[3].top===cells[0].top)&&document.documentElement.scrollWidth<=innerWidth+1
        })).toBe(true)
        expect(await names.allTextContents()).toEqual(people[i])
        expect(await article.locator('h2 a').getAttribute('href')).toBe(data.items[i].url)
      }
      await toggle.click()
      // A last row sitting behind the sticky rail cannot be reached by
      // checking only the DOM or the unobstructed first button.
      for(const w of [784,412]){
        await page.setViewportSize({width:w,height:526})
        await host.evaluate(b=>b.ownerDocument.defaultView.scrollTo(0,0))
        const read=()=>article.evaluate(async row=>{
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))
          const rail=document.querySelector('.journal-pages')
          const floor=rail.getBoundingClientRect().top-(parseFloat(rail.style.getPropertyValue('--overlap'))||0)
          const ceiling=row.querySelector('.byline-heading').getBoundingClientRect().bottom
          const seen=[],clipped=[]
          for(const btn of row.querySelectorAll('.journal-person button')){
            const range=document.createRange()
            range.selectNodeContents(btn)
            const {top,bottom}=range.getBoundingClientRect()
            if(bottom<=ceiling+1||top>=floor-1)continue
            if(top<ceiling-1||bottom>floor+1)clipped.push(btn.textContent)
            else seen.push(btn.textContent)
          }
          return {seen,clipped}
        })
        const all=new Set()
        for(let p=0;p<12;p++){
          const {seen,clipped}=await read()
          expect(clipped).toEqual([])
          expect(seen.length).toBeGreaterThan(0)
          seen.forEach(x=>all.add(x))
          if(w===784||all.size===people[i].length)break
          await host.getByRole('button',{name:'下一屏'}).click()
        }
        expect([...all]).toEqual(people[i])
      }
      await host.evaluate(()=>window.scrollTo(0,0))
      for(const w of [928,620,230,312])await check(w)
      await article.evaluate(row=>window.scrollBy(0,row.getBoundingClientRect().top+244))
      await expect.poll(()=>toggle.evaluate(node=>{
        const box=node.getBoundingClientRect()
        return box.top>=document.querySelector('.controls').getBoundingClientRect().bottom&&
          document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)===node
      })).toBe(true)
      await toggle.click()
      expect(await names.allTextContents()).toEqual([people[i][0]])
      await expect.poll(()=>article.evaluate(row=>row.querySelector('h2').getBoundingClientRect().top>=
        document.querySelector('.controls').getBoundingClientRect().bottom-1)).toBe(true)
      const expand=host.locator('#expand')
      await expand.click()
      await check(911)
      await toggle.click()
      expect(await names.count()).toBe(1)
      expect(await article.locator('.journal-doi').innerText()).toBe('DOI '+data.items[i].summary.split(' · DOI ')[1])
      await expand.click()
      await host.locator('input#search').fill(people[i].at(-1))
      expect(await names.allTextContents()).toEqual(people[i])
      expect(await names.last().getAttribute('aria-pressed')).toBe('true')
      await page.setViewportSize({width,height:416})
    })
  },45000)

  it.runIf(process.env.EWORK_VERIFY_PUBLICATION_FEED)('fits the real short online bylines without losing focus, links or the reader choice on resize',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PUBLICATION_FEED,'utf8'))
    const card=cards.find(c=>c.type==='reports'&&c.status==='completed')
    const {data}=readTemplateModel(card.output)
    expect(data.sources[0].label).toMatch(/^ScienceDirect RSS · /)
    expect(data.items).toHaveLength(2)
    const names=data.items[0].summary.split(' · PII ')[0].split('、')
    expect(names.length).toBeGreaterThan(2)
    await verify({data,output:JSON.stringify(card.output)},async(f,_,width,page)=>{
      const host=f.locator('body[data-publications]')
      const first=host.locator('article .journal-names').first()
      const more=first.locator('.more')
      const shown=first.locator('button:not(.more):visible')
      const fit=async(w,n)=>{
        await page.setViewportSize({width:w,height:413})
        await expect.poll(()=>shown.count()).toBe(n)
        expect(await host.evaluate(el=>{
          const rect=k=>el.querySelector(k).getBoundingClientRect()
          const input=rect('#search'),action=rect('.journal-index'),head=rect('.journal-period'),article=rect('article h2')
          return document.documentElement.scrollWidth<=innerWidth+1&&input.width<481&&
            Math.abs(input.left-article.left)<1&&Math.abs(head.left-article.left)<1&&
            Math.abs(input.top-action.top)<2&&head.top>=input.bottom+5&&article.top>=head.bottom+8
        })).toBe(true)
      }
      await fit(960,names.length)
      expect(await first.evaluate(n=>{
        const title=n.closest('article').querySelector('h2').getBoundingClientRect()
        const credits=n.getBoundingClientRect()
        return credits.left-title.right>=20&&Math.abs(credits.top-title.top)<2
      })).toBe(true)
      await fit(760,names.length)
      expect(await first.evaluate(n=>n.getBoundingClientRect().top>=n.closest('article').querySelector('h2').getBoundingClientRect().bottom)).toBe(true)
      expect(await shown.allTextContents()).toEqual(names)
      expect(await first.getAttribute('data-workbench-chart-view')).toBe('false')
      await shown.last().focus()
      await fit(225,1)
      await expect.poll(()=>more.evaluate(n=>n===document.activeElement)).toBe(true)
      await fit(740,names.length)
      expect(await shown.first().evaluate(n=>n===document.activeElement)).toBe(true)
      await fit(238,1)
      await more.press('Enter')
      expect(await first.getAttribute('data-workbench-chart-view')).toBe('true')
      await fit(820,names.length)
      await fit(225,names.length)
      await more.click()
      expect(await shown.count()).toBe(1)
      await host.locator('#search').fill(names.at(-1))
      expect(await shown.allTextContents()).toEqual(names)
      await host.locator('#search').fill('')
      await page.setViewportSize({width,height:416})
      expect(await host.locator('article h2 a').evaluateAll(links=>links.map(a=>a.href))).toEqual(data.items.map(d=>d.url))
    })
  },30000)

  it.runIf(process.env.EWORK_VERIFY_PARTIAL_JOURNAL)('distinguishes a shortfall disclosure and a print exclusion from extra journal windows',async()=>{
    const {request,sources}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PARTIAL_JOURNAL,'utf8'))
    const {verifiedBindingChoice}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {journalDateKind,journalLimit}=await import('../packages/dsh-research-task-runtime/workbench-journals.js')
    const [online,empty,printed]=sources
    const {issn,limit,total}=online.response.coverage
    expect(online.response.quality).toBe('source-response')
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThan(limit)
    expect(empty.response.quality).toBe('empty-result')
    expect(printed.response.coverage.limit).toBeLessThan(limit)
    const plan=(text,list=[online])=>{
      const calls=list.map(r=>({type:'tool/call',data:{name:r.tool,arguments:r.args}}))
      const offer=continuePublicBindings(text,calls,list)
      if(!offer?.suggestion||!verifiedBindingChoice(text,calls,offer.views,offer.suggestion))return
      return offer
    }
    expect(planningBindings(request)?.note).toContain('核对刊名')
    for(const t of [request,request.replace('别拿纸刊日期补','不要用印刷日期代替'),
      request.replace('不够','不足').replace('别拿纸刊日期补','不用纸刊出版日补齐')]){
      expect(journalDateKind(t)).toBe('online')
      expect(journalLimit(t)).toBe(limit)
      for(const list of [[online],[printed,online],[online,empty,printed]]){
        const offer=plan(t,list)
        expect(offer?.views).toHaveLength(1)
        expect(offer.views[0].publicData.requests).toEqual([{source:'sciencedirect-online',parameters_json:JSON.stringify({issn,limit})}])
        expect(offer.suggestion.handoff).toContain('仅有 '+total+' 篇')
        expect(offer.suggestion.handoff).toContain('不足 '+limit+' 篇')
      }
    }
    for(const text of [request.replace('不够 20','不够 10'),request.replace('不够','另找'),request.replace('不够','至少'),
      request.replace('别拿','也拿'),request.replace('别拿纸刊日期补','需要纸刊和上线两个日期'),
      request.replace('别拿纸刊日期补','还要补齐缺少的论文'),request+'另查作者在其他期刊上的文章。',
      request+'不要按上线日期。',request+'只看 2024 年的。'])expect(plan(text),text).toBeUndefined()
    expect(plan(request,[printed])).toBeUndefined()
  })

  it('keeps a parallel publication query out of the real available-online window',async()=>{
    const text='追踪学术期刊 Computer Speech & Language 最新上线的 20 篇论文，想顺着一位作者找他合作的其他文章，保留论文链接，定期有新文章时更新。'
    const params={issn:'0885-2308',limit:20}
    const query=async(source,parameters)=>{
      const args={operation:'query',source,parameters_json:JSON.stringify(parameters)}
      return {tool:'public_data_query',args,response:await client.query(args)}
    }
    const online=await query('sciencedirect-online',params)
    const published=await query('crossref',params)
    const earlier=await query('crossref',{...params,year:2024})
    const plan=(sources,request=text)=>continuePublicBindings(request,sources.map(r=>({
      type:'tool/call',data:{name:r.tool,arguments:r.args}
    })),sources)
    const actual=plan([online,published])
    expect(actual?.views).toEqual(plan([online]).views)
    expect(plan([published,online]).views).toEqual(actual.views)
    expect(plan([published])).toBeUndefined()
    expect(plan([online,earlier])).toBeUndefined()
    expect(plan([online,published],text.replace('上线','出版'))).toBeUndefined()
    expect(plan([online,published],text+'同时查 Crossref 的出版日。')).toBeUndefined()
    const [v]=actual.views
    expect(v.publicData.requests).toEqual([{source:'sciencedirect-online',parameters_json:JSON.stringify(params)}])
    const result=await preparePublicDataPanel({type:'reports',title:'本批上线论文',publicData:v.publicData},client)
    expect(result.data.items.map(r=>r.url)).toEqual(online.response.records.map(r=>r.url))
    if(online.response.records.length<params.limit){
      expect(actual.suggestion.handoff).toContain('不足 20 篇')
      expect(result.data.items.length).toBeLessThan(params.limit)
    }
  },90000)

  it('shows the limits of an online subscription and follows exact shared bylines within the real batch',async()=>{
    const params={issn:'0957-4174',limit:20}
    const args={operation:'query',source:'sciencedirect-online',parameters_json:JSON.stringify(params)}
    const q=await client.query(args)
    const prompt='追踪期刊 '+q.coverage.journal+' 最新上线的 20 篇论文，点作者看共同署名并定期更新。'
    const observed=[{tool:'public_data_query',args,response:q}]
    expect(planningBindings(prompt).views).toEqual([])
    expect(planningBindings(prompt).note).toContain('核对刊名')
    const resolve=raw=>continuePublicBindings(raw,[{type:'tool/call',data:{name:'public_data_query',arguments:args}}],observed)
    const offer=resolve(prompt)
    const view=offer?.views[0]
    const probe=query=>continuePublicBindings(prompt,[
      {type:'tool/call',data:{name:'web_search',arguments:{query}}},
      {type:'tool/call',data:{name:'public_data_query',arguments:args}}
    ],observed)
    const recorded=[{type:'tool/call',data:{name:'public_data_query',arguments:args}}]
    const {verifiedBindingChoice}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    expect(verifiedBindingChoice(prompt,recorded,offer.views,offer.suggestion)).toBe(true)
    for(const more of ['另查作者主页','按机构分类','包括跨刊文章','导出 Excel','翻译标题']){
      expect(verifiedBindingChoice(prompt+more,recorded,offer.views,offer.suggestion),more).toBe(false)
    }
    const subjectLookup=q.coverage.journal+' journal ISSN '+params.issn+' ScienceDirect'
    expect(probe(subjectLookup)?.suggestion?.card).toContain(q.coverage.journal)
    for(const other of [subjectLookup+' DOI',subjectLookup+' other journal',subjectLookup+' machine learning',
      subjectLookup.replace(params.issn,'0885-2308'),subjectLookup.replace('ISSN','downloads')]){
      expect(probe(other),other).toBeUndefined()
    }
    expect(offer?.suggestion?.card).toContain(q.coverage.journal)
    expect(offer?.suggestion?.card).not.toContain('20 篇')
    if(q.records.length<params.limit)expect(offer.suggestion.handoff).toContain('不足 20 篇')
    expect(resolve(prompt+'另查其他期刊。')?.suggestion).toBeUndefined()
    const {bindingPlanningContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const card=bindingPlanningContext({},[],offer.views,offer.note,offer.suggestion).system
    expect(card).toContain('"binding":"journal-latest"')
    expect(card).toContain('本刊这批')
    expect(view?.id).toBe('journal-latest')
    expect(view.publicData.requests[0]).toEqual({source:args.source,parameters_json:args.parameters_json})
    for(const raw of [prompt.replace('上线','出版'),prompt.replace(q.coverage.journal,q.coverage.journal+' Letters'),
      prompt.replace(q.coverage.journal,q.coverage.journal+' 和 Nature'),prompt+'只看包含金融的题名。',
      prompt+'只用 Crossref。',prompt.replace('20 篇','30 篇')])expect(resolve(raw),raw).toBeUndefined()
    // A wider preview proves identity only. Materialise and refresh with
    // the requested top five, never pass the 20-record receipt as five.
    const shorter=resolve(prompt.replace('20 篇','5 篇'))
    expect(shorter.note).toContain('较短范围')
    expect(shorter.suggestion.handoff).not.toContain('不足 20 篇')
    const scoped=shorter.views[0].publicData
    expect(JSON.parse(scoped.requests[0].parameters_json)).toEqual({...params,limit:5})
    const five=await preparePublicDataPanel({type:'reports',title:'本批新文',publicData:scoped},client)
    expect(five.recipe.mapping.observedWorkbench.parameters.limit).toBe(5)
    expect(five.data.items.length).toBeGreaterThan(0)
    expect(five.data.items.length).toBeLessThanOrEqual(5)
    const result=await preparePublicDataPanel({type:'reports',title:'最新线上发表',
      publicData:{profile:'journal-latest',requests:[{source:args.source,parameters_json:args.parameters_json}]}},client)
    const {materializeComponentMapping}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
    expect(result.recipe.intervalMinutes).toBe(1440)
    expect(()=>materializeComponentMapping(five.recipe.mapping,{q})).toThrow()
    expect(materializeComponentMapping(result.recipe.mapping,{q})).toEqual(result.data)
    expect(q.coverage.total).toBeLessThanOrEqual(q.coverage.feedSize)
    expect(q.records).toHaveLength(Math.min(q.coverage.total,params.limit))
    expect(result.data.items.map(r=>r.date)).toEqual(q.records.map(r=>r.time))
    if(q.coverage.total<params.limit)expect(result.data.asOf).toContain('不足 20 篇')
    await verify(result,async(f,data)=>{
      const host=f.locator('body[data-publications]')
      const visible=host.locator('article:visible h2 a')
      expect(await visible.evaluateAll(els=>els.map(el=>el.href))).toEqual(q.records.map(r=>r.url))
      const article=q.records.findIndex(r=>r.authors.length>1)
      expect(article).toBeGreaterThanOrEqual(0)
      const a=q.records[article].authors[0]
      await host.locator('article').nth(article).locator('.journal-first').click()
      await host.locator('.journal-index').click()
      const dialog=host.locator('.journal-directory')
      const buttons=dialog.locator('.journal-index-row')
      const tabs=dialog.getByRole('tab')
      expect(await tabs.first().getAttribute('aria-selected')).toBe('true')
      const partners=new Map()
      for(const r of q.records)if(r.authors.includes(a))
        for(const name of new Set(r.authors))if(a!==name)partners.set(name,1+(partners.get(name)||0))
      const read=async()=>new Map(await buttons.evaluateAll(ns=>ns.map(n=>[n.firstChild.textContent,parseInt(n.lastChild.textContent)])))
      expect(await read()).toEqual(partners)
      await tabs.first().press('End')
      expect(await tabs.last().getAttribute('aria-selected')).toBe('true')
      expect((await read()).size).toBe(new Set(q.records.flatMap(r=>r.authors)).size)
      await buttons.first().press('End')
      expect(await buttons.last().evaluate(n=>n===document.activeElement&&n.getBoundingClientRect().bottom<=n.parentNode.getBoundingClientRect().bottom+1)).toBe(true)
      await tabs.last().press('Home')
      const first=await buttons.first().locator('span').textContent()
      await buttons.first().click()
      const also=q.records.filter(x=>x.authors.includes(first))
      expect(await visible.evaluateAll(els=>els.map(el=>el.href))).toEqual(also.map(r=>r.url))
      await host.locator('#search').fill(data.items[article].url)
      expect(await visible.count()).toBe(1)
      expect(await visible.first().getAttribute('href')).toBe(data.items[article].url)
    })
  },60000)

  it('reads online dates separately and never accepts an issue month as an online date',async()=>{
    const subject={issn:'0028-0836',limit:12}
    const params={...subject,dateField:'online'}
    const result=await preparePublicDataPanel({type:'reports',title:'最近上线的文章',
      publicData:{profile:'journal-latest',intervalMinutes:0,
        requests:[{source:'crossref',parameters_json:JSON.stringify(params)}]}},client)
    const req=result.recipe.requests[0]
    const original=await client.query(req.args)
    const url=new URL(original.sourceUrl)
    expect(url.searchParams.get('sort')).toBe('published-online')
    expect(url.searchParams.get('filter')).toContain('until-online-pub-date:')
    expect(result.recipe.intervalMinutes).toBe(0)
    expect(result.data.items.map(a=>a.date)).toEqual(original.records.map(r=>r.time))
    const {materializeComponentMapping}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
    expect(materializeComponentMapping(result.recipe.mapping,{q:original})).toEqual(result.data)
    const print=await client.query({...req.args,parameters_json:JSON.stringify(subject)})
    expect(()=>materializeComponentMapping(result.recipe.mapping,{q:print})).toThrow(/Crossref/)
    await verify(result,async(f,data)=>{
      const host=f.locator('body[data-publications]')
      expect(await host.locator('.journal-issue summary').innerText()).toContain('线上发表')
      expect(await host.locator('article:visible h2 a').evaluateAll(els=>els.map(el=>el.href)))
        .toEqual(data.items.map(r=>r.url))
      await host.locator('#search').fill(original.records[0].doi)
      expect(await host.locator('article:visible h2 a').first().getAttribute('href')).toBe(data.items[0].url)
    })
  },65000)

  it('browses a publication archive by month, author and DOI without rewriting the source links',async()=>{
    const params={issn:'0885-2308',year:2024,limit:16}
    const result=await preparePublicDataPanel({type:'reports',title:'期刊归档',
      publicData:{profile:'journal-year',requests:[{source:'crossref',parameters_json:JSON.stringify(params)}]}},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('body[data-publications]')
      const search=host.locator('#search')
      const visible=host.locator('article:visible h2 a')
      const periods=Array.from(new Set(data.items.map(r=>r.date.slice(0,7))))
      const headings=host.locator('.journal-period:visible time')
      const months=()=>headings.evaluateAll(nodes=>nodes.map(el=>el.dateTime.slice(0,7)))
      expect(await months()).toEqual(periods)
      const links=await visible.evaluateAll(els=>els.map(el=>el.href))
      expect(links).toEqual(data.items.map(r=>r.url))
      await visible.first().press('ArrowDown')
      expect(await visible.nth(1).evaluate(el=>el===document.activeElement)).toBe(true)
      await visible.nth(1).press('ArrowUp')
      expect(await visible.first().evaluate(el=>el===document.activeElement)).toBe(true)
      const tab=host.locator('.months > button')
      expect(await tab.count()).toBe(periods.length+1)
      const alignment=()=>host.evaluate(el=>{
        const rect=s=>el.querySelector(s).getBoundingClientRect()
        const bar=rect('.journal-window'),month=rect('.months > button:last-child')
        return month.right<=bar.right+1&&month.right>=bar.right-1&&
          rect('.journal-matches').right<=rect('.months').left&&
          rect('.research-feed').top>=bar.bottom+3
      })
      expect(await alignment()).toBe(true)
      const docked=await host.evaluate(async body=>{
        window.scrollTo(0,180)
        await new Promise(requestAnimationFrame)
        const rect=s=>body.querySelector(s).getBoundingClientRect()
        const search=rect('.controls'),months=rect('.journal-window')
        const period=[...body.querySelectorAll('.journal-period')].map(el=>el.getBoundingClientRect())
          .find(r=>r.bottom>months.bottom&&r.top<innerHeight)
        const fits=scrollY>0&&Math.abs(search.top)<1&&Math.abs(search.bottom-months.top)<1&&
          !!period&&period.top>=months.bottom-1
        window.scrollTo(0,0)
        return fits
      })
      expect(docked).toBe(true)
      await tab.first().press('End')
      expect(await tab.last().evaluate(n=>n===document.activeElement)).toBe(true)
      await tab.last().press('Home')
      expect(await tab.first().evaluate(n=>n===document.activeElement)).toBe(true)
      expect(await visible.count()).toBe(data.items.length)
      const current=data.items[0],outside=periods.find(t=>!current.date.startsWith(t))
      expect(outside).toBeTruthy()
      const monthTab=tab.nth(periods.indexOf(outside)+1)
      await monthTab.click()
      await monthTab.focus()
      const periodPicker=host.locator('#category')
      const resize=async size=>{
        await page.setViewportSize({width:size,height:416})
        await expect.poll(()=>host.evaluate(root=>{
          const at=s=>root.querySelector(s).getBoundingClientRect()
          const filters=at('.journal-window')
          const tools=['#search','#expand','.journal-index'].map(at)
          const dates=[...root.querySelectorAll('.months > button,#category')].filter(e=>e.offsetWidth>0)
          return dates.length>0&&Math.abs(dates.at(-1).getBoundingClientRect().right-filters.right)<1&&
            new Set(dates.map(b=>b.offsetTop)).size===1&&
            Math.max(...tools.map(b=>b.top))-Math.min(...tools.map(b=>b.top))<2&&
            tools.every(b=>b.height>=28)&&Math.abs(tools[0].left-filters.left)<1&&
            Math.abs(tools[2].right-filters.right)<1&&
            at('.research-feed').top>=filters.bottom+3
        })).toBe(true)
      }
      await resize(230)
      expect(await periodPicker.inputValue()).toBe(outside)
      expect(await months()).toEqual([outside])
      const focused=n=>n===document.activeElement
      expect(await ((await periodPicker.isVisible())?periodPicker:monthTab).evaluate(focused)).toBe(true)
      await resize(width)
      await expect.poll(()=>monthTab.evaluate(focused)).toBe(true)
      expect(await months()).toEqual([outside])
      const term=current.summary.split(' · DOI ').at(-1)
      await search.fill(term)
      expect(await visible.count()).toBe(0)
      expect(await alignment()).toBe(true)
      await host.locator('.journal-other').click()
      expect(await search.inputValue()).toBe(term)
      expect(await visible.allTextContents()).toEqual([current.title])
      expect(await tab.first().getAttribute('aria-pressed')).toBe('true')
      await host.locator('.journal-reset').click()
      for(const [i,t] of periods.entries()){
        await tab.nth(i+1).click()
        const articles=data.items.filter(r=>r.date.startsWith(t))
        expect(await months()).toEqual([t])
        expect(await visible.allTextContents()).toEqual(articles.map(r=>r.title))
        expect(await visible.evaluateAll(els=>els.map(e=>e.href))).toEqual(articles.map(r=>r.url))
      }
      await tab.first().click()
      const author=host.locator('.journal-names button:not(.more)').first()
      const name=await author.innerText()
      await author.click()
      expect(await search.inputValue()).toBe(name)
      expect(await visible.count()).toBeGreaterThan(0)
      await host.locator('.journal-scope button').click()
      expect(await search.inputValue()).toBe('')
      expect(await visible.count()).toBe(data.items.length)
      const item=data.items.at(-1)
      const doi=item.summary.split(' · DOI ').at(-1)
      await search.fill(doi)
      expect(await visible.allTextContents()).toEqual([item.title])
      expect(await host.locator('.journal-doi:visible').first().innerText()).toContain(doi)
      await search.fill(doi+' '+data.items[0].title)
      expect(await months()).toEqual([])
      expect(await host.locator('#empty').isVisible()).toBe(true)
      await host.locator('.journal-reset').click()
      await host.locator('#expand').click()
      expect(await host.locator('.journal-doi:visible').count()).toBe(data.items.length)
      expect(await host.locator('article details').count()).toBe(0)
      const remember=el=>el.getAttribute('data-workbench-chart-view')
      const restore=(el,text)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail:JSON.parse(text)}))
      const expand=host.locator('#expand')
      const open=await expand.evaluate(remember)
      await expand.click()
      expect(await host.locator('.journal-doi:visible').count()).toBe(0)
      const more=host.locator('.journal-names:has(.more)').first()
      const row=more.locator('..')
      const title=await row.locator('h2 a').textContent()
      const itemWithAuthors=data.items.find(x=>x.title===title)
      const sourceNames=itemWithAuthors.summary.split(' · DOI ')[0].replace(/ 等（来源共 \d+ 人）$/u,'').split('、')
      expect(await more.locator('button:not(.more):visible').allTextContents()).toEqual([sourceNames[0]])
      expect(await more.locator('button:not(.more)').allTextContents()).toEqual(sourceNames)
      const coauthor=sourceNames.at(-1)
      await search.fill(coauthor)
      expect(await more.locator('button:not(.more):visible').allTextContents()).toEqual(sourceNames)
      await more.locator('.more').click()
      expect(await more.locator('button:not(.more):visible').allTextContents()).toEqual([sourceNames[0]])
      await host.locator('.journal-reset').click()
      const key=await more.getAttribute('data-workbench-view-key')
      const doiUrl=await more.locator('..').locator('h2 a').getAttribute('href')
      expect(key).toBe('publication-byline:'+decodeURIComponent(new URL(doiUrl).pathname.slice(1)).toLowerCase())
      const toggle=more.locator('.more')
      await toggle.click()
      const expanded=await more.evaluate(remember)
      await toggle.click()
      expect(await toggle.getAttribute('aria-expanded')).toBe('false')
      await more.evaluate(restore,expanded)
      expect(await toggle.getAttribute('aria-expanded')).toBe('true')
      await expand.evaluate(restore,open)
      expect(await host.locator('.journal-doi:visible').count()).toBe(data.items.length)
      await expand.click()
      expect(await toggle.getAttribute('aria-expanded')).toBe('true')
      // Use the actual returned bylines, including anonymous metadata.
      const trigger=host.locator('.journal-index')
      const directory=host.locator('.journal-directory')
      const entries=directory.locator('.journal-index-row')
      const byline=r=>{
        const full=r.summary.split(' · DOI ')[0].replace(/ 等（来源共 \d+ 人）$/u,'')
        return full==='来源未列作者'?[]:full.split('、')
      }
      const census=new Map()
      for(const r of data.items)for(const key of new Set(byline(r)))census.set(key,1+(census.get(key)||0))
      const prior=data.items.find(r=>r.url.includes('%'))||item
      await search.fill(prior.url)
      expect(await visible.evaluateAll(els=>els.map(e=>e.href))).toEqual([prior.url])
      await trigger.click()
      expect(await entries.count()).toEqual(census.size)
      const sorted=await entries.evaluateAll(nodes=>nodes.map(el=>[el.firstChild.textContent,parseInt(el.lastChild.textContent)]))
      expect(new Map(sorted)).toEqual(census)
      expect(sorted[0][1]).toBe(Math.max(...census.values()))
      const ratio=await directory.evaluate(root=>{
       const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
       const luminance=color=>{
        ctx.clearRect(0,0,1,1)
        ctx.fillStyle=color
        ctx.fillRect(0,0,1,1)
        const [r,g,b]=[...ctx.getImageData(0,0,1,1).data].map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
        return .2126*r+.7152*g+.0722*b
       }
       return [...root.querySelectorAll('.journal-close,.journal-facets button,.journal-index-note,.journal-index-row:first-child,.journal-index-row:first-child b')].map(el=>{
        const st=getComputedStyle(el),bg=st.backgroundColor
        const L=luminance(st.color),B=luminance(bg==='rgba(0, 0, 0, 0)'?getComputedStyle(root).backgroundColor:bg)
        return (Math.max(L,B)+.05)/(Math.min(L,B)+.05)
       })
      })
      expect(Math.min(...ratio)).toBeGreaterThanOrEqual(4.5)
      const chosen=sorted[0][0]
      const selected=data.items.filter(r=>byline(r).includes(chosen))
      const find=directory.locator('input')
      await find.fill(chosen.normalize('NFKD').replace(/\p{M}+/gu,''))
      await find.press('ArrowDown')
      await entries.first().press('Enter')
      expect(await search.inputValue()).toBe(chosen)
      expect(await visible.evaluateAll(els=>els.map(e=>e.href))).toEqual(selected.map(r=>r.url))
      expect(await tab.locator('b').allTextContents()).toEqual(['',...periods].map(t=>String(selected.filter(r=>r.date.startsWith(t)).length)))
      const indexState=await trigger.evaluate(remember)
      // Browse months in the author directory without losing the list.
      // All expected names, partner counts and links come from Crossref.
      const month=directory.locator('.journal-time')
      const order=directory.locator('.journal-perspectives [role=tab]')
      const display=host.locator('select#category')
      const focusPeriod=selected[0].date.slice(0,7)
      const monthly=data.items.filter(r=>r.date.startsWith(focusPeriod))
      const authors=new Set(monthly.flatMap(byline))
      const partners=new Set(monthly.filter(r=>byline(r).includes(chosen)).flatMap(byline))
      partners.delete(chosen)
      await trigger.click()
      expect(await month.isVisible()).toBe(true)
      expect(await directory.evaluate(root=>{
        const box=s=>root.querySelector(s).getBoundingClientRect()
        const bar=box('.journal-directory-controls'),tabs=box('.journal-perspectives')
        const time=box('.journal-time'),list=box('.journal-directory-list')
        return Math.abs(bar.left-tabs.left)<2 && Math.abs(bar.right-time.right)<2 &&
          (tabs.right<=time.left || tabs.bottom<=time.top) && bar.bottom<list.top &&
          root.scrollWidth<=root.clientWidth+1
      })).toBe(true)
      await month.selectOption(focusPeriod)
      expect(await display.inputValue()).toBe('')
      expect(await entries.count()).toBe(partners.size)
      const anchor=await order.first().boundingBox()
      await order.first().press('ArrowRight')
      const switched=await order.first().boundingBox()
      expect(Math.abs(anchor.x-switched.x)+Math.abs(anchor.y-switched.y)).toBeLessThan(2)
      expect(await entries.count()).toBe(authors.size)
      expect(new Set(await entries.locator('span').allTextContents())).toEqual(authors)
      await directory.locator('.journal-close').click()
      expect(await display.inputValue()).toBe('')
      expect(await search.inputValue()).toBe(chosen)
      await trigger.click()
      expect(await month.inputValue()).toBe('')
      await month.selectOption(focusPeriod)
      await order.last().click()
      const picked=await entries.first().locator('span').textContent()
      await entries.first().click()
      expect(await display.inputValue()).toEqual(focusPeriod)
      expect(await search.inputValue()).toBe(picked)
      expect(await visible.evaluateAll(els=>els.map(e=>e.href))).toEqual(monthly.filter(r=>byline(r).includes(picked)).map(r=>r.url))
      await tab.first().click()
      await search.press('Escape')
      expect(await search.inputValue()).toBe(prior.url)
      await search.fill(chosen)
      await trigger.evaluate(restore,indexState)
      await host.locator('.journal-scope button').click()
      expect(await search.inputValue()).toBe(prior.url)
      await search.fill('')
      const unsigned=data.items.filter(r=>!byline(r).length)
      if(unsigned.length){
        await trigger.click()
        await directory.locator('.journal-facets button').filter({hasText:'未列署名'}).click()
        expect(await visible.evaluateAll(els=>els.map(e=>e.href))).toEqual(unsigned.map(r=>r.url))
        await host.locator('.journal-scope button').click()
        expect(await visible.count()).toBe(data.items.length)
      }
    })
  },65000)

  it('matches same-year observations by the requested axes and keeps those years when swapping views',async()=>{
    const text='按世界银行数据做美国和加拿大 2001 到 2023 年实际 GDP 增速的同期散点，横轴加拿大，纵轴美国。每年一个点，想切换到折线。'
    const {views}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    const panel={type:views[0].type,title:'两国历年实际增速',publicData:views[0].publicData}
    expect(JSON.parse(panel.publicData.requests[0].parameters_json).country).toBe('CAN;USA')
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    expect(result.fixedHistory).toBe(true)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const original=await f.locator('#sherlock-template-data').textContent()
      const [x,y]=data.series
      const matched=data.labels.flatMap((t,i)=>[x.values[i],y.values[i]].every(Number.isFinite)?
        [{t,i,x:x.values[i],y:y.values[i],gap:Math.abs(x.values[i]-y.values[i])}]:[])
      const count=new Set(matched.map(z=>z.x+' '+z.y)).size
      expect(await host.locator('.matched-dot').count()).toBe(count)
      const far=[...matched].sort((a,b)=>b.gap-a.gap)[0]
      expect(await control('date').inputValue()).toBe(String(far.i))
      const mean=k=>matched.reduce((acc,q)=>acc+q[k],0)/matched.length
      const sum=(a,b)=>matched.reduce((t,z)=>t+(z[a]-mean(a))*(z[b]-mean(b)),0)
      const r=sum('x','y')/Math.sqrt(sum('x','x')*sum('y','y'))
      expect(await host.locator('.matched-facts').textContent()).toContain(r.toFixed(3))
      const scrub=control('matched-strip')
      const answer=host.locator('.matched-insight')
      expect(await answer.evaluate(el=>el.getBoundingClientRect().bottom<innerHeight)).toBe(true)
      expect(await answer.textContent()).toContain(data.labels[far.i])
      expect(await host.locator('.matched-metric').count()).toBe(2)
      expect(await scrub.getAttribute('aria-valuenow')).toBe(String(far.i))
      const cursor=matched.find(q=>q.i!==far.i)
      const slot=scrub.locator('i').nth(cursor.i)
      const initial=await state()
      for(const w of [417,495,521,538,552]){
        await page.setViewportSize({width:w,height:660})
        await expect.poll(()=>host.locator('.matched-cloud').evaluate(el=>{
          const box=s=>el.querySelector(s).getBoundingClientRect()
          const plot=box('.matched-plot svg'),axes=box('.matched-fields')
          return axes.left-plot.right>=8&&axes.top<plot.bottom&&axes.bottom>plot.top&&
            plot.width>=205&&el.scrollWidth<=el.clientWidth+1&&el.clientHeight<430&&
            box('.matched-facts').bottom<box('.matched-strip').top
        })).toBe(true)
      }
      expect(await state()).toEqual(initial)
      await page.setViewportSize({width,height:416})
      if(width<400){
        await page.setViewportSize({width:312,height:321})
        const plot=control('matched-plot')
        await expect.poll(()=>plot.evaluate(svg=>{
          const r=svg.getBoundingClientRect(),p=svg.getRootNode()
          const axes=p.querySelector('.matched-fields').getBoundingClientRect()
          return r.bottom<innerHeight&&axes.bottom<innerHeight&&axes.left>r.right&&
            p.querySelector('.matched-key')?.getAttribute('visibility')==='visible'
        })).toBe(true)
        // Tap just outside a small, isolated marker. The readout should
        // preview without moving the pin until the tap is committed.
        const left=matched.reduce((a,b)=>a.x<=b.x?a:b)
        const right=matched.reduce((a,b)=>a.x>=b.x?a:b)
        const [outer,side]=left.i===far.i?[right,1]:[left,-1]
        const box=await control('matched-'+outer.i).boundingBox()
        const x=box.x+(side>0?box.width+4:-4),y=box.y+box.height/2
        await page.mouse.move(x,y)
        expect(await host.locator('.matched-year>b').textContent()).toBe(data.labels[outer.i])
        expect(await state()).toEqual(initial)
        await page.mouse.click(x,y)
        expect((await state()).t).toBe(data.labels[outer.i])
        await control('matched-far').click()
        expect(await state()).toEqual(initial)
      }
      await slot.hover()
      expect(await answer.textContent()).toContain(data.labels[cursor.i])
      expect(await host.locator('.matched-dot[data-preview]').count()).toBe(1)
      expect(await state()).toEqual(initial)
      await slot.click()
      expect((await state()).t).toBe(data.labels[cursor.i])
      await scrub.press('End')
      expect(await scrub.getAttribute('aria-valuenow')).toBe(String(data.labels.length-1))
      expect(await host.locator('.matched-year>b').textContent()).toBe(data.labels.at(-1))
      await scrub.press('ArrowLeft')
      expect((await state()).t).toBe(data.labels.at(-2))
      await control('matched-far').click()
      expect((await state()).t).toBe(data.labels[far.i])
      await control('matched-plot').press('Home')
      await control('matched-plot').press('ArrowRight')
      expect((await state()).t).toBe(data.labels[1])
      await control('matched-far').click()
      await host.locator('.matched-raw summary').click()
      const values=host.locator('.matched-raw div')
      expect(await values.first().textContent()).toContain(String(far.x))
      expect(await values.last().textContent()).toContain(String(far.y))
      await control('matched-swap').click()
      expect(await values.first().textContent()).toContain(String(far.y))
      expect(await values.last().textContent()).toContain(String(far.x))
      expect(await state()).toMatchObject({s:y.name,p:x.name})
      const saved=await state()
      await control('angle-pair').click()
      expect((await state()).p).toBe(x.name)
      await control('original').click()
      expect(await f.locator('svg.template-chart').isVisible()).toBe(true)
      await control('analysis').click()
      expect(await state()).toEqual(saved)
      await control('matched-'+matched[0].i).dispatchEvent('click')
      expect(await control('date').inputValue()).toBe(String(matched[0].i))
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),saved)
      expect(await state()).toEqual(saved)
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
    })
  },65000)

  it('lets readers change the question without changing published values, identity or the source chart',async()=>{
    const params={country:'CHN;USA;JPN',indicator:'NY.GDP.MKTP.KD.ZG',start:2016,end:2024}
    const rows=['pair','heat','rank: name spark value change']
    const result=await preparePublicDataPanel({type:'chart',title:'中美日增速对照',reading:{rows},
      publicData:{profile:'world-bank-trend',requests:[{source:'world-bank',parameters_json:JSON.stringify(params)}]}},client)
    expect(result.fixedHistory).toBe(true)
    const model=readTemplateModel(JSON.parse(result.output))
    expect(model.data).toEqual(result.data)
    expect(model.reading.rows).toEqual(rows)
    const [metric]=compositionData(result.data)
    expect(metric.ticks).toEqual(result.data.labels)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const original=await f.locator('script#sherlock-template-data').textContent()
      expect(await host.locator('.tile').count()).toBe(data.labels.length*data.series.length)
      const bands=await host.locator('.tiles').evaluateAll(nodes=>nodes.map(n=>{
        const r=n.getBoundingClientRect()
        return [r.x,r.width]
      }))
      expect(new Set(bands.map(JSON.stringify)).size).toBe(1)
      await control('swap').click()
      expect((await state()).s).toBe(data.series[1].name)
      await control('subject-b').selectOption({index:2})
      await control('bridge-0').click()
      await control('bridge-0').press('ArrowRight')
      expect((await state()).t).toBe(data.labels[1])
      const values=data.series[1].values.map((v,i)=>v-data.series[2].values[i])
      const signChanges=values.slice(1).filter((v,i)=>v*values[i]<0).length
      expect(await host.locator('.events').textContent()).toContain(signChanges?'互换 '+signChanges+' 次':'未见高低互换')
      const j=values.length-1
      const stats=compositionStats(metric,j)
      expect(stats.gap).toBe(Math.max(...data.series.map(s=>s.values[j]))-Math.min(...data.series.map(s=>s.values[j])))
      expect(stats.differenceUnit).toBe('百分点')
      await control('heat-1-2').click()
      await control('heat-1-2').press('ArrowDown')
      expect((await state()).s).toBe(data.series[2].name)
      expect((await state()).t).toBe(data.labels[2])
      await control('edit').click()
      await control('order-0-1').click()
      await control('chip-rank-spark').click()
      await control('edit').click()
      const edited=await state()
      expect(edited.r).toEqual(['heat','pair','rank: name value change'])
      await control('original').click()
      expect(await f.locator('figure').isVisible()).toBe(true)
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),edited)
      expect(await state()).toEqual(edited)
      expect(await f.locator('figure').isVisible()).toBe(false)
      expect(await f.locator('script#sherlock-template-data').textContent()).toBe(original)
    })
  },55000)

  it('keeps the three annual freight observations together when only the repeated units are too wide',async()=>{
    const parameters={indicator:'IS.AIR.GOOD.MT.K1',country:'CHN;JPN;KOR',start:2010,end:2023}
    const result=await preparePublicDataPanel({type:'table',title:'三国年度航空货运周转量',publicData:{
      profile:'world-bank-table',requests:[{source:'world-bank',parameters_json:JSON.stringify(parameters)}]}},client)
    await verify(result,async(f,data,width,page)=>{
      const box=f.locator('.market-table-wrap'),heads=box.locator('thead th>button[data-column]')
      const labels=f.locator('.table-visible-columns')
      const fits=()=>box.evaluate(el=>el.scrollWidth<=el.clientWidth+1)
      const noClip=()=>box.evaluate(el=>[...el.querySelectorAll('th,td,th>button')].every(c=>c.scrollWidth<=c.clientWidth+2))
      expect(data.columns.slice(1).every(name=>name.endsWith('（百万吨公里）'))).toBe(true)
      await page.setViewportSize({width:354,height:520})
      await expect.poll(fits).toBe(true)
      expect(await heads.allTextContents()).toEqual(data.columns)
      expect(await noClip()).toBe(true)
      const heading=f.getByRole('button',{name:'按日本（百万吨公里）排序'})
      await heading.click()
      const first=box.locator('tbody tr:visible').first().locator('td')
      expect(await first.nth(2).textContent()).toBe(String(Math.min(...data.rows.map(r=>r[2]))))
      await f.getByRole('button',{name:'显示原数'}).click()
      await page.setViewportSize({width:230,height:520})
      await expect.poll(()=>labels.innerText()).toBe('2/4 列')
      expect(await noClip()).toBe(true)
      await f.getByRole('button',{name:'查看右侧列'}).click()
      await expect.poll(()=>labels.innerText()).toBe('3/4 列')
      await f.getByRole('button',{name:'查看右侧列'}).click()
      await expect.poll(()=>labels.innerText()).toBe('4/4 列')
      expect(await labels.getAttribute('title')).toContain('第 4 列，共 4 列')
      await page.setViewportSize({width:206,height:520})
      await expect.poll(()=>labels.innerText()).toBe('4/4')
      const row=f.locator('.terminal-table-toolbar')
      expect(await row.evaluate(n=>n.clientHeight<=42&&n.scrollWidth<=n.clientWidth+1)).toBe(true)
      await f.getByRole('button',{name:'显示约数'}).click()
      await page.setViewportSize({width:284,height:520})
      await expect.poll(()=>labels.innerText()).toContain('/4 列')
      const back=f.getByRole('button',{name:'查看左侧列'})
      const anchor=await back.boundingBox()
      await back.click()
      await expect.poll(()=>labels.innerText()).toMatch(/^2.*\/4 列$/u)
      expect(await back.boundingBox()).toEqual(anchor)
      expect(await row.evaluate(n=>n.clientHeight<=42&&n.scrollWidth<=n.clientWidth+1)).toBe(true)
      await page.setViewportSize({width,height:416})
      if(width>=600)await expect.poll(fits).toBe(true)
      expect(await heads.allTextContents()).toEqual(data.columns)
      expect(await noClip()).toBe(true)
    })
  },55000)

  it('keeps exact values for sorting and inspection when narrowing long decimals',async()=>{
    const parameters={country:'CHN;USA;JPN',indicator:'NY.GDP.MKTP.KD.ZG',start:2016,end:2024}
    const result=await preparePublicDataPanel({type:'table',title:'三国年度增速明细',publicData:{
      profile:'world-bank-table',requests:[{source:'world-bank',parameters_json:JSON.stringify(parameters)}]}},client)
    await verify(result,async(f,data,width,page)=>{
      const compact=f.getByRole('button',{name:'显示原数'})
      const table=f.locator('.market-table-wrap table')
      const bars=f.getByRole('button',{name:'隐藏数据条'})
      const values=data.rows.flatMap(r=>r.slice(1)).filter(Number.isFinite)
      const low=Math.min(0,...values),high=Math.max(0,...values)
      expect(low).toBeLessThan(0)
      expect(high).toBeGreaterThan(0)
      const position=v=>100*(v-low)/(high-low)
      const endpoints=await table.locator('tbody td[data-wdi-value]').evaluateAll(cells=>
        cells.map(td=>parseFloat(td.style.getPropertyValue('--bar-end'))))
      expect(endpoints).toHaveLength(values.length)
      endpoints.forEach((v,i)=>expect(v).toBeCloseTo(position(values[i]),4))
      const origin=()=>table.evaluate(t=>parseFloat(t.style.getPropertyValue('--bar-origin')))
      expect(await origin()).toBeCloseTo(position(0),4)
      await expect.poll(()=>bars.isVisible()).toBe(width>=600)
      if(width>=600){
        const sizes=await table.locator('tbody td[data-wdi-value]').evaluateAll(cells=>cells.map(td=>{
          const style=getComputedStyle(td,'::before')
          return [style.backgroundImage!=='none',parseFloat(style.width),parseFloat(style.right),td.clientWidth]
        }))
        expect(new Set(sizes.map(s=>s[1])).size).toBe(1)
        expect(sizes.every(([visible,bar,gap,cell])=>visible&&bar>=48&&gap>30&&bar+gap<cell)).toBe(true)
        await bars.click()
        expect(await table.getAttribute('data-show-bars')).toBe(null)
        await f.getByRole('button',{name:'显示数据条'}).click()
        expect(await table.getAttribute('data-show-bars')).toBe('')
      }
      const tbody=f.locator('.market-table-wrap tbody')
      const first=tbody.locator('tr').first().locator('td').nth(1)
      const raw=data.rows[0][1]
      const abbr=raw.toFixed(2)
      expect(await first.getAttribute('data-short-number')).toBe(abbr)
      expect(await first.evaluate(td=>getComputedStyle(td,'::after').content)).toBe(JSON.stringify(abbr))
      expect(await first.textContent()).toBe(String(raw))
      await compact.click()
      expect(await first.innerText()).toBe(String(raw))
      await f.getByRole('button',{name:'显示约数'}).click()
      await f.getByRole('button',{name:'按中国（%）排序'}).click()
      const expected=data.rows.toSorted((a,b)=>a[1]-b[1])[0]
      expect(await first.textContent()).toBe(String(expected[1]))
      const search=f.locator('[data-market-search]')
      for(const token of [String(raw),abbr]){
        await search.fill(token)
        expect(await tbody.locator('tr:visible').allTextContents()).toContainEqual(expect.stringContaining(String(raw)))
      }
      await search.fill(String(raw))
      expect(await origin()).toBeCloseTo(position(0),4)
      expect(await tbody.locator('tr:visible').first().locator('td').nth(1)
        .evaluate(td=>parseFloat(td.style.getPropertyValue('--bar-end')))).toBeCloseTo(position(raw),4)
      await tbody.locator('tr:visible').first().focus()
      expect(await f.locator('.table-reading-row').textContent()).toContain(String(raw))
      if(width<600){
        await search.fill('')
        await page.setViewportSize({width:230,height:416})
        await expect.poll(()=>compact.innerText()).toBe('原数')
        const row=f.locator('.terminal-table-toolbar')
        await expect.poll(()=>row.evaluate(n=>n.clientHeight<=42&&n.scrollWidth<=n.clientWidth+1)).toBe(true)
        expect(await bars.isVisible()).toBe(false)
        await compact.click()
        expect(await first.innerText()).toBe(String(expected[1]))
      }
    })
  },60000)

  it('uses weight-distance units to plan one real WDI chart with a shared yearly cursor',async()=>{
    const text='用世界银行的航空货运量（百万吨公里），逐年对比中国、日本、韩国 2010 到 2023 年的情况，按年份查看三国具体数值，缺数据的别当作零。历史区间就保留这段。'
    const {views,note}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['world-bank-trend'])
    expect(note).toContain('["trace"]')
    for(const bad of ['航空货运量','航空货运量（吨）','航空货物运输量（万吨）','航空货运量（百万吨公里/人）',
      '机场货运量（百万吨公里）','航空货运量（百万吨公里），按季显示',
      '航空货运周转量（公吨）','航空货运周转量（亿吨公里）','航空货运周转量，按吨来算','航空货运量（百万吨公里），同比增速']){
      expect(workbenchBindings(text.replace('航空货运量（百万吨公里）',bad)),bad).toEqual([])
    }
    for(const other of ['分成两张卡','另做原始明细表','再看各国差距','按排名显示','左右分栏']){
      expect(planningBindings(text+other).views.length,other).toBeGreaterThan(1)
    }
    const panel={type:'chart',title:'航空货运周转量',publicData:views[0].publicData,compose:['trace']}
    const query=panel.publicData.requests[0]
    expect(JSON.parse(query.parameters_json)).toEqual({indicator:'IS.AIR.GOOD.MT.K1',country:'CHN;JPN;KOR',start:2010,end:2023})
    const receipt=await client.query({operation:'query',...query})
    const out=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    expect(out.fixedHistory).toBe(true)
    expect(out.recipe).toBeUndefined()
    expect(out.data.unit).toBe('百万吨公里')
    expect(out.data.detailRows).toHaveLength(14)
    expect(receipt.records.length).toBeGreaterThan(0)
    for(const row of receipt.records){
      const year=Number(row.time)-2010,i=['CHN','JPN','KOR'].indexOf(row.countryCode)
      expect(out.data.detailRows[year][i+1]).toBe(row.value)
      expect(out.data.series[i].values[year]).toBe(row.value)
    }
    await verify(out,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const date=host.locator('[data-key="date"]')
      for(const j of [0,10,13]){
        await date.selectOption(String(j))
        const spoken=await host.locator('[data-key="trace-reader"]').getAttribute('aria-valuetext')
        expect(spoken).toContain(String(j+2010))
        expect(await host.locator('div.reading-label span').allInnerTexts()).toEqual([data.labels[j],'百万吨公里'])
        for(const [i,s] of data.series.entries()){
          const n=s.values[j]
          const value=n===null?'缺测':n.toLocaleString('zh-CN',{maximumFractionDigits:2})
          const label=n===null?value:value+' 百万吨公里'
          expect(spoken).toContain(s.name+' '+label)
          const row=host.locator('[data-key="trace-'+i+'"]')
          expect(await row.locator('b').innerText()).toBe(value)
          expect(await row.getAttribute('aria-label')).toContain(label)
        }
      }
    })
  },60000)

  it('keeps shared freight units, extrema and both operands legible as the card narrows',async()=>{
    const params={country:'CHN;JPN;KOR',indicator:'IS.AIR.GOOD.MT.K1',start:2010,end:2023}
    const requests=[{source:'world-bank',parameters_json:JSON.stringify(params)}]
    for(const peaks of [true,false]){
      const profile=peaks?'world-bank-table':'world-bank-gap'
      const result=await preparePublicDataPanel({
        type:peaks?'table':'chart',title:'航空货运周转量',publicData:{profile,requests},
        reading:peaks?{rows:['lead','rank: name bar value'],first:'original'}:{rows:['shift','heat'],first:'composed'}
      },client)
      await verify(result,async(f,data,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const control=id=>host.locator('[data-key="'+id+'"]')
        // Annual gaps open on all subjects. The saved 'analysis' tab
        // keeps the two comparators, just as it opens extrema on tables.
        if(!peaks)expect(await control('angle-spread').getAttribute('aria-pressed')).toBe('true')
        await control('analysis').click()
        for(const size of [230,285,312,454,width]){
          await page.setViewportSize({width:size,height:480})
          await host.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))})
          const labels=host.locator(peaks?'.peak-note':'.peer b')
          expect(await labels.count()).toBe(2)
          expect(await labels.evaluateAll(nodes=>nodes.every(n=>{
            const rect=n.getBoundingClientRect()
            return rect.left>=-1&&rect.right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1
          }))).toBe(true)
          const values=host.locator('.range>span:visible')
          expect(await values.evaluateAll(nodes=>nodes.every(n=>n.offsetHeight<=parseFloat(getComputedStyle(n).lineHeight)+1))).toBe(true)
          if(!peaks){
            const tops=await labels.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top))
            expect(Math.abs(tops[1]-tops[0])).toBeLessThan(1)
            expect(await host.locator('.difference').innerText()).toContain('百万吨公里')
          }
        }
        if(peaks){
          await control('turn-low').click()
          expect(await control('turn-low').getAttribute('aria-pressed')).toBe('true')
        }else{
          await control('angle-trace').click()
          expect(await host.locator('div.reading-label').innerText()).toContain('百万吨公里')
          expect(await control('trace-0').getAttribute('aria-label')).toContain('百万吨公里')
        }
        const rendered=JSON.parse(await f.locator('script#sherlock-template-data').textContent()).data
        expect(rendered).toEqual(peaks?{...data,type:'market',variant:'table'}:data)
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_ANNUAL_SPREADS)('ranks the full set for each reported year and keeps the selected pair separate',async()=>{
    const saved=JSON.parse(readFileSync(process.env.EWORK_VERIFY_ANNUAL_SPREADS,'utf8'))
    expect(saved.plan.dataMode??'source').toBe('source')
    const i=saved.plan.panels.findIndex(p=>p.publicData?.profile==='world-bank-gap')
    expect(saved.plan.panels[i]?.publicData?.requests.map(req=>req.source)).toEqual(['world-bank'])
    expect(i).toBeGreaterThanOrEqual(0)
    expect(saved.plan.panels[i].publicData.intervalMinutes).toBe(0)
    const raw=saved.cards[i].output
    const {data,reading}=readTemplateModel(typeof raw==='string'?JSON.parse(raw):raw)
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    expect(data.sources.some(s=>s.url.startsWith('https://api.worldbank.org/'))).toBe(true)
    const [d]=compositionData(data)
    expect(d.pairedSource).toBe(true)
    expect(d.series.length).toBeGreaterThan(2)
    // Cross-check the extrema via the provider's signed pair columns,
    // independently of the rendering path based on the raw levels.
    const gaps=data.labels.map((_,j)=>Math.max(...data.series.map(r=>Math.abs(r.values[j]))))
    const hi=gaps.indexOf(Math.max(...gaps)),lo=gaps.indexOf(Math.min(...gaps))
    const n=v=>v.toLocaleString('zh-CN',{maximumFractionDigits:6})
    const compact=v=>v.toLocaleString('zh-CN',v!==0&&Math.abs(v)<.1?{maximumSignificantDigits:3}:
      {minimumFractionDigits:2,maximumFractionDigits:2})
    const ranked=j=>d.series.slice().sort((a,b)=>b.values[j]-a.values[j])
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const action=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const check=async j=>{
        expect(await action('bridge-'+j).getAttribute('aria-pressed')).toBe('true')
        expect(await action('date').inputValue()).toBe(String(j))
        const order=ranked(j),table=host.locator('.gap-ranks')
        expect(await table.locator('th span:last-child').allTextContents()).toEqual(order.map(r=>r.name))
        const cells=table.locator('td:last-child')
        expect(await cells.allTextContents()).toEqual(order.map(r=>compact(r.values[j])+d.unit))
        expect(await cells.evaluateAll(values=>values.map(e=>e.title))).toEqual(order.map(r=>n(r.values[j])+d.unit))
        expect(await host.locator('.gap-reading').textContent()).toContain(compact(gaps[j])+' 百分点')
        expect(await host.locator('.gap-reading .hint').getAttribute('title')).toBe(n(gaps[j])+' 百分点')
        const delta=host.locator('.gap-change')
        if(j>0){
          const change=gaps[j]-gaps[j-1]
          expect(await delta.locator('.hint').innerText()).toContain(d.ticks[j-1])
          expect(await delta.locator('span:last-child').innerText()).toBe(!change?'持平':
            (change>0?'扩大 ':'收窄 ')+compact(Math.abs(change))+' 百分点')
        }else expect(await delta.count()).toBe(0)
      }
      const original=await f.locator('script#sherlock-template-data').textContent()
      await action('gap-widest').waitFor()
      await check(hi)
      expect(panelComposition(saved.plan.panels[i],saved.prompt,saved.plan.panels)).toMatchObject({rows:['gap'],first:'composed'})
      expect(await action('angle-spread').getAttribute('aria-pressed')).toBe('true')
      for(const [key,j] of [['gap-widest',hi],['gap-closest',lo]]){
        const label=await action(key).textContent()
        expect(label).toContain(data.labels[j])
        expect(label).toContain(compact(gaps[j]))
        expect(await action(key).locator('b').getAttribute('title')).toBe(n(gaps[j])+' 百分点')
        await action(key).click()
        await check(j)
      }
      for(let j=0;j<data.labels.length;j++){
        await action('bridge-'+j).click()
        await check(j)
      }
      await action('bridge-'+(data.labels.length-1)).press('Home')
      await check(0)
      await action('bridge-0').press('ArrowRight')
      await check(1)
      await action('gap-widest').click()
      const endpoints=[ranked(hi)[0],ranked(hi).at(-1)]
      const global=await state()
      await action('gap-endpoints').click()
      const pair=await state()
      expect(pair).toMatchObject({s:endpoints[0].name,p:endpoints[1].name,t:global.t})
      expect(await host.locator('.difference strong').innerText()).toContain(n(gaps[hi]))
      if(width>720){
        const [left,right]=await host.locator('.multi-pair .peers,.multi-pair .difference').evaluateAll(els=>els.map(el=>{
          const r=el.getBoundingClientRect()
          return r.top+r.height/2
        }))
        expect(Math.abs(left-right)).toBeLessThan(1)
      }
      expect(await action('analysis').getAttribute('aria-pressed')).toBe('true')
      expect(await action('bridge-'+hi).getAttribute('aria-pressed')).toBe('true')
      for(const w of [230,278,312,456,580,623,673,740,935]){
        await page.setViewportSize({width:w,height:520})
        await action('angle-spread').click()
        await check(hi)
        const tops=await host.locator('.switches .mode,.switches .link').evaluateAll(els=>
          els.filter(el=>el.getClientRects().length).map(el=>Math.round(el.getBoundingClientRect().top)))
        expect(new Set(tops).size).toBe(1)
        const [plot,ranks]=await host.locator('.gap-plot,.gap-inspect').evaluateAll(els=>els.map(el=>{
          const {top,left,bottom,right}=el.getBoundingClientRect()
          return {top,left,bottom,right,fits:el.scrollWidth<=el.clientWidth+1}
        }))
        expect(plot.fits&&ranks.fits).toBe(true)
        if(w>=623)expect(ranks.left-plot.right).toBeGreaterThan(8)
        else expect(ranks.top-plot.bottom).toBeGreaterThan(6)
        await action('analysis').click()
        expect(await host.locator('.multi-pair').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
        const right=await host.locator('.alternative b').evaluateAll(els=>els.map(el=>Math.round(el.getBoundingClientRect().right)))
        expect(new Set(right).size).toBe(w>=490?3:w<=278?1:2)
      }
      await action('swap').click()
      for(const view of [global,pair]){
        await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),view)
        if(view===global)await check(hi)
        else expect(await action('subject-a').inputValue()).toBe(String(d.series.indexOf(endpoints[0])))
      }
      expect(await f.locator('script#sherlock-template-data').textContent()).toBe(original)
    })
  },60000)

  it('reconciles annual gaps against every operand before switching references',async()=>{
    const params={country:'CHN;USA;JPN',indicator:'NY.GDP.MKTP.KD.ZG',start:2016,end:2024}
    const result=await preparePublicDataPanel({type:'chart',title:'增速差距',reading:{rows:['lead | low','gap','pair']},
      publicData:{profile:'world-bank-gap',requests:[{source:'world-bank',parameters_json:JSON.stringify(params)}]}},client)
    const {data}=result
    expect(readTemplateModel(JSON.parse(result.output)).data).toEqual(data)
    const [measure]=compositionData(data)
    expect(measure.pairedSource).toBe(true)
    expect(measure.unit).toBe('%')
    const absent={...data,detailRows:data.detailRows.slice(1)}
    expect(compositionData(absent)[0].alreadyDifferenced).toBe(true)
    await verify(result,async(f,data,width)=>{
      const host=f.locator('[data-reading-composition]')
      const action=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const original=await f.locator('script#sherlock-template-data').textContent()
      expect(await host.locator('.alternative').count()).toBe(3)
      expect(await host.locator('.summary').count()).toBe(0)
      if(width>600)expect(await host.locator('.tick:visible').allTextContents()).toEqual(data.labels)
      for(const [a,b] of [[1,2],[0,2],[0,1]]){
        await action('spread-'+a+'-'+b).click()
        const [left,right]=[measure.series[a],measure.series[b]]
        expect(await state()).toMatchObject({s:left.name,p:right.name})
        const deltas=data.detailRows.map(r=>r[a+1]-r[b+1])
        expect(deltas).toEqual(data.series.find(s=>s.name===left.name+' − '+right.name).values)
        for(const [jump,select] of [['nearest',Math.min],['furthest',Math.max]]){
          const index=deltas.map(Math.abs).lastIndexOf(select(...deltas.map(Math.abs)))
          await action(jump).click()
          expect((await state()).t).toBe(index===deltas.length-1?'':data.labels[index])
          expect(await host.locator('.difference').innerText()).toContain('百分点')
          expect(await host.locator('.difference').innerText()).toContain((deltas[index]>0?left:right).name+'高出')
          expect(await action('bridge-'+index).getAttribute('aria-pressed')).toBe('true')
        }
        await action('swap').click()
        expect(await state()).toMatchObject({s:right.name,p:left.name})
      }
      expect(await f.locator('script#sherlock-template-data').textContent()).toBe(original)
    })
  },60000)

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

  it('changes the visual encoding and order of verified quote fields without changing the prices',async()=>{
    const pairs=['XBTUSD','ETHUSD','SOLUSD','XRPUSD','XDGUSD']
    const reading={rows:['matrix: 1=value 2=bar 4=dot']}
    const result=await preparePublicDataPanel({type:'market',title:'美元报价与日内涨跌',reading,
      publicData:{profile:'crypto-quotes',requests:[{source:'kraken-ticker',parameters_json:JSON.stringify({pairs})}]}},client)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const control=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      const visible=()=>host.locator('.field-head button').evaluateAll(list=>list.map(b=>b.dataset.key))
      const raw=()=>f.locator('#sherlock-template-data').textContent()
      const source=await raw()
      expect(await visible()).toEqual(['sort-1','sort-2','sort-4'])
      const fields=compositionData(data)
      const columns=host.locator('.field-row .field-value.dot')
      expect(await columns.count()).toBe(data.rows.length)
      expect(await columns.evaluateAll(items=>items.every(el=>{
        const box=el.getBoundingClientRect()
        const row=el.closest('.field-row').getBoundingClientRect()
        return box.width>row.width*.17 && box.left>=row.left-1 && box.right<=row.right+1 &&
          box.top>=row.top-1 && box.bottom<=row.bottom+1 && el.scrollWidth<=el.clientWidth+1
      }))).toBe(true)
      expect(fields.some(m=>m.column===5)).toBe(false) // asset-specific units
      for(const k of [4,2,1]){
        const m=fields.find(m=>m.column===k)
        const value=i=>m.series[i].values[0]
        for(let j=0;j<2;j++){
          await control('sort-'+k).click()
          const sort=await state()
          const ids=await host.locator('.field-row').evaluateAll(list=>list.map(b=>Number(b.dataset.key.slice(5))))
          const expected=data.rows.map((_,i)=>i).sort((a,b)=>{
            if(!Number.isFinite(value(a))||!Number.isFinite(value(b)))
              return Number(Number.isFinite(value(b)))-Number(Number.isFinite(value(a)))
            return (value(a)-value(b))*(sort.asc?1:-1)
          })
          expect(ids).toEqual(expected)
          expect(sort.m).toBe(m.name)
          for(const i of ids)expect(await control('item-'+i).locator('.field-raw').first().textContent()).toBe(data.rows[i][1])
        }
      }
      await control('item-1').click()
      expect(await host.locator('.field-receipt dd').allTextContents()).toEqual(data.rows[1].slice(1))
      await control('item-1').click()
      expect(await host.locator('.field-receipt').count()).toBe(0)
      await control('edit').click()
      await control('form-1').selectOption({label:'深浅'})
      await control('move-1-1').click()
      await control('hide-4').click()
      await control('show-3').click()
      await control('edit').click()
      expect(await visible()).toEqual(['sort-2','sort-1','sort-3'])
      expect(await host.locator('.field-row .tint').count()).toBe(data.rows.length)
      await control('item-2').click()
      const changed=await state()
      await control('original').click()
      expect(await f.locator('.market-table-wrap').isVisible()).toBe(true)
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),changed)
      expect(await state()).toEqual(changed)
      expect(await host.locator('.field-receipt dd').allTextContents()).toEqual(data.rows[2].slice(1))
      await control('edit').click()
      await control('reset').click()
      await control('edit').click()
      expect(await visible()).toEqual(['sort-1','sort-2','sort-4'])
      expect(await raw()).toBe(source)
    })
  },65000)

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

  it.runIf(process.env.EWORK_VERIFY_FUND_NAV)('keeps the daily NAV selection and all observations visible when sorting or paging a real fund history',async()=>{
    const {request,rows:events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FUND_NAV,'utf8'))
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {fundNavScope,fundNavPages}=await import('../packages/dsh-research-task-runtime/workbench-fund-nav.js')
    const {singleBindingPlan,expandWorkbenchBindings}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
    const messageId=events.find(e=>e.type==='user/message').data.id
    const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
    const reader=observed[0].tool
    const scope=fundNavScope(request)
    const {view,suggestion}=fundNavPages(scope,observed,reader)
    const bound=expandWorkbenchBindings(singleBindingPlan(view,suggestion),request,observed,reader)
    const data=bound.panels[0].artifact
    // Verify the saved result when available, including any generic reading
    // attached after binding. Otherwise exercise the full composition pass.
    const {composeOutput,panelComposition}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const layout=panelComposition(bound.panels[0],request,bound.panels)
    let output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),layout)
    if(process.env.EWORK_VERIFY_SAVED_NAV){
      const archived=JSON.parse(readFileSync(process.env.EWORK_VERIFY_SAVED_NAV,'utf8'))
      expect(archived.prompt).toBe(request)
      expect(archived.cards[0].status).toBe('completed')
      output=JSON.stringify(archived.cards[0].output)
    }
    const quotes=observed.filter(x=>x.args.api_name==='fund_nav').flatMap(x=>x.response.records)
    const date=s=>s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6)
    const dates=[...new Set(quotes.map(q=>date(q.nav_date)))].sort()
    const live=scope.codes.filter(code=>quotes.some(q=>q.ts_code===code))
    const absent=scope.codes.filter(code=>!live.includes(code))
    const expected=dates.map(day=>live.map(code=>{
      const q=quotes.find(x=>x.ts_code===code&&date(x.nav_date)===day)
      return [String(q?.unit_nav??'—'),!q?.ann_date&&q?.unit_nav==null?'当日无记录':'公告 '+(q?.ann_date?date(q.ann_date):'—')]
    }))
    await verify({data,output},async(f,model,width,page)=>{
      const nav=f.locator('[data-dated-reader=fund-nav]')
      expect(await nav.locator('.lane').count()).toBe(live.length)
      expect(await nav.locator('.gap').count()).toBe(absent.length?1:0)
      for(const code of absent)expect(await nav.locator('.gap').textContent()).toContain(code)
      expect(await nav.locator('.ticks').count()).toBe(1)
      const range=nav.locator('input[type=range]').last()
      const picker=nav.locator('.time select')
      const tabs=nav.getByRole('tab')
      const pane=f.locator('.market-table-wrap')
      const table=pane.locator('table')
      const settle=()=>nav.evaluate(async()=>{await document.fonts.ready;await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))})
      expect(await picker.inputValue()).toBe(dates.at(-1))
      expect(await picker.evaluate(input=>[...input.options].map(o=>o.value))).toEqual(dates)
      const seen=await nav.evaluate(n=>{
        const root=n.shadowRoot,select=root.querySelector('select')
        return Array.from(select.options,option=>{
          select.value=option.value
          select.dispatchEvent(new Event('change',{bubbles:true}))
          return [...root.querySelectorAll('.lane')].map(row=>[row.querySelector('strong').textContent,row.querySelector('.announced').textContent])
        })
      })
      expect(seen).toEqual(expected)
      await range.press('Home')
      expect(await picker.inputValue()).toBe(dates[0])
      await nav.getByRole('button',{name:'下个净值日'}).click()
      expect(await picker.inputValue()).toBe(dates[1])
      await tabs.first().press('ArrowRight')
      expect(await tabs.last().getAttribute('aria-selected')).toBe('true')
      const selected=table.locator('tbody tr[aria-selected=true] td:first-child')
      expect(await selected.textContent()).toBe(dates[1])
      for(const code of absent){
        const i=1+scope.codes.indexOf(code)
        for(const n of [i,i+scope.codes.length]){
          const cells=await table.locator('tbody tr td:nth-child('+(n+1)+')').allTextContents()
          expect(cells).toEqual(dates.map(()=>''))
        }
      }
      // A page can have zero document overflow while the first price is
      // completely outside the scrollport. Verify every column at its stop.
      for(const w of [...new Set([width,1150,308,216])]){
        await page.setViewportSize({width:w,height:475})
        await settle()
        if(w>=1150)expect(await pane.evaluate(p=>p.scrollWidth-p.clientWidth)).toBeLessThanOrEqual(2)
        const covered=new Set()
        for(let i=0;i<data.columns.length;i++){
          await table.locator('th button[data-column="'+i+'"]').focus()
          await settle()
          const {visible,lines}=await pane.evaluate(p=>{
            const {left,right}=p.getBoundingClientRect()
            const cells=p.querySelector('tr[aria-selected=true]').cells
            const visible=[]
            for(const cell of cells){
              const r=cell.getBoundingClientRect()
              if(r.left>=(cell.cellIndex?cells[0].getBoundingClientRect().right:left)-1.5&&r.right<=right+1.5&&cell.scrollWidth<=cell.clientWidth+1)visible.push(cell.cellIndex)
            }
            const controls=[...document.querySelectorAll('.terminal-table-pagination :is(select,button)')]
            return {visible,lines:new Set(controls.map(b=>Math.round(b.getBoundingClientRect().top))).size}
          })
          expect(visible).toContain(0)
          expect(visible,'width '+w+' column '+i).toContain(i)
          expect(lines).toBeLessThanOrEqual(1)
          visible.forEach(k=>covered.add(k))
        }
        expect(covered.size).toBe(data.columns.length)
      }
      const grip=table.locator('th [data-workbench-column-resize]').nth(1)
      const colWidth=async()=>(await table.locator('th').nth(1).boundingBox()).width
      await grip.focus()
      const before=await colWidth()
      await grip.press('ArrowRight')
      await expect.poll(colWidth).toBeCloseTo(before+10,0)
      await page.setViewportSize({width:371,height:438})
      await settle()
      expect(await colWidth()).toBeCloseTo(before+10,0)
      await grip.press('Home')
      await expect.poll(()=>pane.getAttribute('data-reader-sets')).toBe('')
      expect(await selected.textContent()).toBe(dates[1])
      await page.setViewportSize({width,height:416})
      await settle()
      await table.locator('th button[data-column="0"]').click()
      await table.locator('th button[data-column="0"]').click()
      expect(await table.locator('th').first().getAttribute('aria-sort')).toBe('descending')
      const row=table.locator('tbody tr:not([hidden])').nth(2)
      const day=await row.locator('td').first().textContent()
      await row.locator('td').first().click()
      await tabs.first().click()
      expect(await picker.inputValue()).toBe(day)
      await nav.locator('.name').first().click()
      expect(await selected.textContent()).toBe(day)
      await tabs.first().click()
      await picker.selectOption(dates[0])
      await tabs.last().click()
      expect(await selected.textContent()).toBe(dates[0])
      expect(await selected.isVisible()).toBe(true)
    })
  },60000)

  it.runIf(process.env.EWORK_VERIFY_PAGED_TABLE)('keeps the selected record and footer above the floating toolbar on a real paged table',async()=>{
    const {createWorkbenchGridState}=await import('../scripts/lib/research-grid-state.mjs')
    const {plan,cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_PAGED_TABLE,'utf8'))
    const card=cards.find(c=>c.status==='completed'&&c.output?.type==='html')
    const {data}=readTemplateModel(card.output)
    const panel=plan.panels.find(p=>p.title===card.title)
    const {nodeId:id}=panel
    const output=acceptArtifactOutput(JSON.stringify(data))
    const containerSpec=JSON.parse(output)
    expect(data.rows.length).toBeGreaterThan(40)
    await verify({data,output},async(f,model,width,page)=>{
      const nav=f.locator('[data-dated-reader=fund-nav]')
      const tabs=nav.getByRole('tab')
      const ready=async()=>await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))))
      await tabs.first().waitFor()
      await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.intrinsicTable)).toBe(true)
      expect(await page.evaluate(()=>window.latestReadingSize.scrollableRows)).toBeUndefined()
      const day=await nav.locator('.time select').inputValue()
      await tabs.last().click()
      const active=f.locator('tbody tr[aria-selected=true] td:first-child')
      expect(await active.textContent()).toBe(day)
      await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.scrollableRows)).toBe(true)
      await ready()
      const size=await page.evaluate(()=>window.latestReadingSize)
      const grid=createWorkbenchGridState(null,plan.parentSessionId)
      grid.enable(width+24)
      const node={id,kind:'generated-container',workbenchId:plan.id,x:panel.x,y:panel.y,
        width:panel.width,height:panel.height,containerSpec}
      let snap=grid.reconcile({files:[],artifacts:[node],viewport:{y:0}})
      const original=grid.document(snap)
      const report={html:containerSpec.html,layoutFit:true,width:snap.artifacts[0].width,height:size.height+58,scrollableRows:true}
      expect(grid.contentHeight(id,report)).toBe(true)
      snap=grid.reconcile(snap)
      const full=snap.artifacts[0].height
      expect(full).toBeGreaterThanOrEqual(report.height)
      const limit=full-48
      expect(grid.toolbarLimit(limit)).toBe(true)
      snap=grid.reconcile(snap)
      const shown=snap.artifacts[0]
      expect(shown.y+shown.height/2).toBeLessThanOrEqual(limit)
      expect(shown.height).toBeGreaterThan(limit-44)
      await page.setViewportSize({width,height:Math.floor(shown.height-58)})
      await ready()
      const pane=f.locator('.market-table-wrap')
      await expect.poll(()=>pane.evaluate(p=>{
        const row=p.querySelector('tbody tr[aria-selected=true]').getBoundingClientRect()
        const inspector=document.querySelector('[data-row-reader]').getBoundingClientRect()
        return row.bottom<=p.getBoundingClientRect().bottom+1&&row.top>=p.querySelector('thead').getBoundingClientRect().bottom-1&&inspector.bottom<=innerHeight+1
      })).toBe(true)
      expect(await active.textContent()).toBe(day)
      expect(grid.document(snap).artifacts[0].height).toBe(original.artifacts[0].height)
      const resize=()=>{snap=grid.reconcile(snap);return snap.artifacts[0].height}
      grid.toolbarLimit(full+80)
      expect(resize()).toBe(full)
      grid.toolbarLimit(limit)
      expect(resize()).toBeCloseTo(shown.height)
      grid.contentHeight(id,{...report,scrollableRows:false})
      expect(resize()).toBe(full)
      grid.contentHeight(id,{...report,disclosureOpen:true})
      expect(resize()).toBe(full)
      grid.contentHeight(id,report)
      resize()
      grid.set(grid.get().map(c=>({...c,h:c.h+7})))
      const manual=resize()
      grid.toolbarLimit(limit-40)
      expect(resize()).toBe(manual)
      const sizeMenu=f.locator('.terminal-table-pagination select').first()
      await sizeMenu.selectOption('50')
      await expect.poll(()=>page.evaluate(()=>window.latestReadingSize.scrollableRows)).toBeUndefined()
      expect(await f.locator('tbody tr:not([hidden])').count()).toBe(Math.min(50,data.rows.length))
      await sizeMenu.selectOption('20')
      await expect.poll(()=>page.evaluate(()=>window.latestReadingSize.scrollableRows)).toBe(true)
      await tabs.first().click()
      await expect.poll(()=>page.evaluate(()=>window.latestReadingSize.scrollableRows)).toBeUndefined()
      expect(await nav.locator('.time select').inputValue()).toBe(day)
    })
  },45000)

  // These are completed source-backed cards, including their original
  // column names, metric scales, quote times and signed table markup.
  it.runIf(process.env.EWORK_VERIFY_ORIGINAL_HEIGHT)('fits the original table after switching from a taller reading and back',async()=>{
    for(const file of JSON.parse(process.env.EWORK_VERIFY_ORIGINAL_HEIGHT)){
      const {plan,cards}=JSON.parse(readFileSync(file,'utf8'))
      expect(plan.dataMode).toBe('source')
      const {output}=cards.find(c=>c.status==='completed'&&c.output?.html?.includes('data-sherlock-market="table"'))
      const {data}=readTemplateModel(output)
      await verify({data,output:JSON.stringify(output)},async(f,model,width,page)=>{
        const mode=id=>f.locator('[data-reading-composition] .switches [data-key="'+id+'"]')
        const readout=f.locator('details[data-row-reader]')
        const fit=async()=>{
          await expect.poll(()=>page.evaluate(()=>window.latestReadingSize?.intrinsicTable)).toBe(true)
          const height=await page.evaluate(()=>window.latestReadingSize.height)
          if(page.viewportSize().height!==height)await page.setViewportSize({width,height})
          await page.waitForTimeout(360)
        }
        await mode('analysis').click()
        await fit()
        const adjacent=f.locator('[data-reading-composition] .switches .mode').nth(1)
        await adjacent.focus()
        await adjacent.press('Enter')
        await fit()
        await fit()
        await mode('original').click()
        await readout.waitFor()
        await fit()
        await fit()
        const bounds=()=>readout.evaluate(n=>({
          bottom:Math.round(innerHeight-n.getBoundingClientRect().bottom),padding:parseFloat(getComputedStyle(document.body).paddingBottom),
          scroll:document.querySelector('.market-table-wrap').scrollHeight-document.querySelector('.market-table-wrap').clientHeight,
          overflow:document.documentElement.scrollWidth-innerWidth,
        }))
        const end=await bounds()
        expect(end.overflow).toBeLessThanOrEqual(1)
        expect(end.scroll).toBeLessThanOrEqual(1)
        expect(Math.abs(end.bottom-end.padding)).toBeLessThanOrEqual(2)
        const summary=readout.locator('summary')
        if(!await readout.evaluate(n=>n.open)){
          const closed=page.viewportSize().height
          await summary.focus()
          await summary.press('Enter')
          await fit()
          await fit()
          expect(page.viewportSize().height).toBeGreaterThan(closed)
          await summary.press('Enter')
          await fit()
          await fit()
          expect(Math.abs(page.viewportSize().height-closed)).toBeLessThanOrEqual(2)
        }
        await mode('analysis').click()
        await expect.poll(()=>readout.isVisible()).toBe(false)
      })
    }
  },45000)

  it.runIf(process.env.EWORK_VERIFY_CONVERSION_FEED)('keeps a saved ECB conversion, its dates and both quotations together in the workbench',async()=>{
    const {cards}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_CONVERSION_FEED,'utf8'))
    const card=cards.find(c=>c.status==='completed'&&c.type==='kpi')
    const chart=cards.find(c=>c.status==='completed'&&c.type==='chart')
    const {data}=readTemplateModel(card.output),series=readTemplateModel(chart.output).data
    const {refineStoredTemplateHtml}=await import('../packages/dsh-research-task-runtime/stored-template-refinements.js')
    const saved=card.output.html
    expect(saved).toContain('indicator-grid compare-groups conversion')
    const revised=refineStoredTemplateHtml(saved)
    expect(revised).toContain('class="conversion-guide"')
    expect(refineStoredTemplateHtml(revised)).toBe(revised)
    expect(revised.match(/<script[^>]*>[^]*?<\/script>/gu)).toEqual(saved.match(/<script[^>]*>[^]*?<\/script>/gu))
    // Preserve edited markup even if the retained template still describes the old grid.
    const customized=saved.replace('class="indicator-tile"','class="indicator-tile" lang="zh"')
    if(!saved.includes('class="conversion-guide"')){
      expect(refineStoredTemplateHtml(customized)).not.toContain('class="conversion-guide"')
      const styled=saved.replace('</style></head>','.indicator-grid{gap:10px}</style></head>')
      expect(refineStoredTemplateHtml(styled)).not.toContain('class="conversion-guide"')
    }
    await verify({data,output:JSON.stringify(card.output)},async(f,data,width,page)=>{
      const rows=f.locator('.conversion summary.indicator-summary')
      expect(await rows.count()).toBe(data.items.length)
      for(const w of width>500?[931,806,570]:[350,312,216]){
        await page.setViewportSize({width:w,height:526})
        const state=await rows.evaluateAll(items=>{
          const width=innerWidth
          const boxes=items.map(item=>['.indicator-value','.comparison-delta','.indicator-change','.comparison-track']
            .map(s=>item.querySelector(s).getBoundingClientRect()))
          return boxes.every(row=>row.every((box,i)=>box.right<=width+1&&box.left>=-1&&
            box.height<31&&Math.abs(box.right-boxes[0][i].right)<=1))
        })
        expect(state,w+'px').toBe(true)
        expect(await f.locator('.conversion-guide').isVisible()).toBe(w>570)
        expect(await rows.first().locator('.conversion-range').isVisible()).toBe(w>=806)
      }
      await rows.first().press('Enter')
      const details=f.locator('.conversion details[open] .indicator-fields')
      for(const label of ['最低','最高']){
        const date=details.locator('time[datetime="'+data.items[0][label+'日']+'"]').first()
        expect(await date.locator('..').innerText()).toContain(label)
      }
      await rows.first().press('Enter')
      expect(await details.isVisible()).toBe(false)
    })
    await verify({data:series,output:JSON.stringify(chart.output)},async(f,s,width,page)=>{
      await page.setViewportSize({width:width<500?312:931,height:416})
      const host=f.locator('[data-reading-composition]')
      const field=k=>host.locator('[data-key="'+k+'"]')
      const {labels,detailRows,detailColumns}=s
      expect(s.sources[0].label).toContain('欧洲央行')
      expect(labels.length).toBeGreaterThan(5)
      for(const [i,item] of data.items.entries()){
        const currency=item.币种
        const key=item.外币金额+' '+currency+' 折合（元）'
        await field('subject').selectOption(String(i))
        const check=async j=>{
          const cells=detailRows[j]
          const rates=[cells[detailColumns.indexOf('EUR/CNY')]]
          if(currency!=='EUR')rates.push(cells[detailColumns.indexOf('EUR/'+currency)])
          const expected=item.外币金额*rates[0]/(rates[1]??1)
          expect(cells[detailColumns.indexOf(key)]).toBeCloseTo(expected,7)
          expect(await field('date').inputValue()).toBe(String(j))
          const shown=await host.locator('.fx-fixing .converted').innerText()
          expect(Number(shown.replace(/[, 元]/gu,''))).toBeCloseTo(expected,item.minimumFractionDigits)
          expect(await host.locator('.fx-quote strong').allTextContents()).toEqual(rates.map(String))
          expect(await field('inspect').getAttribute('aria-valuetext')).toBe(labels[j]+' '+shown)
        }
        const mid=Math.floor(labels.length/2)
        await field('date').selectOption(String(mid))
        await check(mid)
        await field('inspect').press('ArrowLeft')
        await check(mid-1)
        await field('turn-high').click()
        await check(labels.indexOf(item.最高日))
        await field('turn-low').click()
        await check(labels.indexOf(item.最低日))
      }
    })
  },45000)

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

  it.runIf(process.env.EWORK_VERIFY_AMOUNT_FILINGS)('keeps every reported amount aligned with its company, year and actual release',async()=>{
    const read=file=>JSON.parse(readFileSync(process.env.EWORK_VERIFY_AMOUNT_FILINGS+'/'+file+'.json','utf8'))
    const {financialPagesOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {captureWorkbenchObservedSources}=await import('../packages/dsh-research-task-runtime/workbench-observed-sources.js')
    const {request,events,schemas}=read('filings')
    const observed=captureWorkbenchObservedSources({session:{events},messageId:events[0].data.id,schemas})
    const filings=observed.filter(r=>r.args?.api_name==='income')
    const {views}=financialPagesOffer(request,observed,filings[0].tool)
    await checkAmounts(read,request,views,filings,false)
  },30000)

  for(const variable of ['EWORK_VERIFY_AMOUNT_SHARE','EWORK_VERIFY_INCOME_RATIO']){
    it.runIf(process.env[variable])('checks the annual share against both original amounts and the selected company · '+variable,async()=>{
      const read=file=>JSON.parse(readFileSync(process.env[variable]+'/'+file+'.json','utf8'))
      const {financialPagesOffer}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
      const {request,sequence}=read('observed')
      const quote=sequence.find(call=>call.name==='public_data_query')
      const filings=read('income-verified')
      const observed=[{tool:quote.name,args:quote.arguments,response:quote.result},...filings]
      const resolve=(raw,events=observed)=>financialPagesOffer(raw,events,filings[0].tool)
      const {views}=resolve(request)
      expect(views.map(v=>v.id)).toEqual(['equity-prices','income-ledger'])
      expect(views[1].artifact.columns).toEqual(['公司','年报','营业收入（元）','归母净利润（元）','归母净利率（%）','披露日','证券代码'])
      for(const other of [
        request.replace('两家','三家'),request.replace(/(?:归母)?净利(?:润)?占/u,'合并净利润占'),
        request.replace(/占(?:营业收入|营收)/u,'占总资产'),request+'也要经营现金流。',
        request.replace(/交易时段|盘中/u,'盘后'),request+'行情只用交易所原文。',
        request.replace(views[1].artifact.rows[0][0],'宁德时代')
      ])expect(resolve(other)?.suggestion?.pagesPlan,other).toBeUndefined()
      for(const part of [filings,observed.slice(0,2),[...observed.slice(0,2),filings[0]]]){
        expect(resolve(request,part)?.suggestion?.pagesPlan).toBeUndefined()
      }
      await checkAmounts(read,request,views,filings,true)
    },30000)
  }

  async function checkAmounts(read,request,views,filings,share){
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const original=read('native')
    expect(original[0].publicData).toMatchObject({profile:'equity-prices',quoteTurnover:true,marketHours:true,intervalMinutes:1})
    expect(original[1].publicData).toBeUndefined()
    const data=read('model-1').data
    expect(views[1].artifact.rows).toEqual(data.rows)
    for(const record of data.rows){
      const [,year,sales,profit]=record
      const [day,code]=record.slice(-2)
      const source=filings.find(r=>r.args.params.ts_code===code)
      const entry=source.response.records.find(v=>v.end_date===year+'1231'&&String(v.report_type)==='1')
      if(share)expect(record[4]).toBeCloseTo(entry.n_income_attr_p/entry.revenue*100,4)
      expect([entry.revenue,entry.n_income_attr_p,entry.f_ann_date||entry.ann_date]).toEqual([sales,profit,day.replaceAll('-','')])
    }
    const plan=panelComposition(views[1],request,views)
    expect(plan).toMatchObject({rows:['ledger'],first:'composed',tabs:['annual','trace','raw']})
    const output=composeOutput(original[1].finalOutput,plan)
    const format=value=>value.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:20})
    const names=[...new Set(data.rows.map(r=>r[0]))]
    const years=[...new Set(data.rows.map(r=>r[1]))].sort()
    await verify({data,output},async(f,_,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      await key('fy-firm-0').waitFor()
      const rows=host.locator('.fy-year')
      const source=async()=>{
        const raw=await f.locator('#sherlock-template-data').textContent()
        return JSON.parse(raw).data
      }
      expect(await source()).toEqual(data)
      for(let i=0;i<names.length;i++){
        const firm=key('fy-firm-'+i)
        await firm.press('Enter')
        expect(await firm.getAttribute('aria-pressed')).toBe('true')
        expect(await host.locator('.fy-heading strong').innerText()).toBe(names[i])
        expect(await rows.count()).toBe(years.length)
        for(const [j,year] of years.entries()){
          const original=data.rows.find(r=>r[0]===names[i]&&r[1]===year)
          const row=key('fy-year-'+j)
          const values=original.slice(2,4).map(format)
          if(share)values.push(original[4].toFixed(4)+'%')
          expect(await row.locator('.fy-raw>span').allTextContents()).toEqual(values)
          expect(await row.locator('.fy-date').innerText()).toEqual(original.at(-2))
          expect(await row.locator('.fy-date').isVisible()).toBe(true)
        }
      }
      await key('fy-year-1').press('Space')
      expect(await key('year-1').getAttribute('aria-pressed')).toBe('true')
      await key('year-0').click()
      expect(await key('fy-year-0').getAttribute('aria-pressed')).toBe('true')
      expect(await key('fy-firm-0').getAttribute('aria-label')).toContain(format(data.rows.find(r=>r[0]===names[0]&&r[1]===years[0])[3]))
      const disclosure=host.locator('.ledger-audit summary')
      const sources=host.locator('a[slot^="ledger-link-"]')
      await disclosure.click()
      await sources.first().waitFor()
      expect(await sources.evaluateAll(items=>items.map(a=>a.getAttribute('href')))).toEqual(data.sources.map(s=>s.url))
      await key('angle-trace').click()
      await key('original').click()
      await key('analysis').click()
      expect(await key('fy-year-0').getAttribute('aria-pressed')).toBe('true')
      expect(await source()).toEqual(data)
      for(const size of width>500?[844,704,680,584,556,532,510]:[470,430,355,314,288]){
        await page.setViewportSize({width:size,height:416})
        if(share){
          const basis=host.locator('.fy-heading .fy-basis')
          expect(await basis.textContent()).toBe('归母净利率 = 归母净利润 ÷ 营业收入 × 100%')
          const unit=host.locator('.fy-heading .fy-currency')
          expect(await unit.textContent()).toBe('金额单位为元')
          if(size<=470){
            const info=await basis.boundingBox(),amount=await unit.boundingBox()
            expect(info.y,'separate formula at '+size).toBeGreaterThanOrEqual(amount.y+amount.height-1)
            expect(info.height,'unbroken formula at '+size).toBeLessThan(24)
          }
        }
        const fits=await host.locator('.fy-heading,.fy-list,.fy-rows,.fy-firm,.fy-year,.fy-raw').evaluateAll(items=>
          items.every(n=>n.scrollWidth<=n.clientWidth+1))
        expect(fits,'width '+size).toBe(true)
        const edges=async sel=>host.locator(sel).first().evaluate(el=>
          [...el.children].filter(s=>s.offsetWidth>0).map(s=>Math.round(s.getBoundingClientRect().right)))
        if(await host.locator('.fy-cols').isVisible()){
          const top=await edges('.fy-cols')
          expect((await edges('.fy-firm')).slice(0,top.length),'header at '+size).toEqual(top)
        }
        if(await host.locator('.fy-labels').isVisible()){
          expect(await edges('.fy-firm')).toEqual(await edges('.fy-year'))
        }
        expect(await key('fy-year-0').locator('.fy-date').isVisible()).toBe(true)
      }
      await disclosure.press('Enter')
      expect(await sources.first().isVisible()).toBe(true)
    })
  }

  it.runIf(process.env.EWORK_VERIFY_INDUSTRIAL)('aligns prices, published moves and turnover with their own quote times',async()=>{
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const evidence=file=>JSON.parse(readFileSync(process.env.EWORK_VERIFY_INDUSTRIAL+'/'+file+'.json','utf8'))
    const {request,sequence}=evidence('observed')
    const plan=sequence.find(s=>s.name==='research_workbench_create').arguments
    const {args,response}=evidence('quote')
    const {panels:[panel]}=validateWorkbench({title:plan.title,originalRequest:request,requestId:plan.requestId,panels:[plan.panels[0]]})
    panel.reading=panelComposition(panel,request,[panel])
    const result=await preparePublicDataPanel(panel,{query:async call=>{
      expect(call.source).toBe(args.source)
      expect(JSON.parse(call.parameters_json)).toEqual(JSON.parse(args.parameters_json))
      return response
    }})
    expect(result.recipe.intervalMinutes).toBe(1)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const key=id=>host.locator('[data-key="'+id+'"]')
      const first=key('qt-pick-0')
      await first.waitFor()
      const amount=data.columns.indexOf('成交额（元）')
      const list=host.locator('.qt-select')
      const symbols=()=>list.locator('.qt-id small').allTextContents()
      for(const size of width<400?[354,334,316,480]:[740,560,854]){
        await page.setViewportSize({width:size,height:416})
        await key('qt-sort-0').click()
        expect(await symbols()).toEqual(data.rows.map(row=>row[1]))
        const positions=()=>first.evaluate(b=>b.getBoundingClientRect().y)
        const top=await positions()
        await key('qt-sort-'+amount).click()
        const rows=data.rows.slice().sort((a,b)=>b[amount]-a[amount])
        expect(await symbols()).toEqual(rows.map(r=>r[1]))
        await key('qt-sort-'+amount).click()
        expect(await symbols()).toEqual(rows.reverse().map(r=>r[1]))
        expect(await list.first().evaluate(b=>b.getBoundingClientRect().y)).toBeCloseTo(top,1)
        await list.first().click()
        await list.first().press('ArrowDown')
        const detail=host.locator('.qt-detail')
        expect(await detail.innerText()).toContain(rows[1][amount].toLocaleString('zh-CN'))
        expect(await host.locator('.qt-meta').innerText()).toContain(rows[1][7].slice(11))
        expect(await host.locator('.qt-select[aria-pressed=true] small').innerText()).toBe(rows[1][1])
        expect(await host.locator('.qt-grid,.qt-detail,.qt-grid>*').evaluateAll(nodes=>
          nodes.every(e=>e.scrollWidth<=e.clientWidth+1))).toBe(true)
        expect(await detail.evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(416)
      }
      await key('analysis').click()
      await host.locator('.quote-activity').waitFor()
      await key('original').click()
      await key('angle-tape').click()
      const selected=data.rows.slice().sort((a,b)=>a[amount]-b[amount])[1]
      expect(await host.locator('.qt-select[aria-pressed=true] small').innerText()).toBe(selected[1])
    })
  },45000)

  for(const [variable,names] of [['EWORK_VERIFY_EXPO_BUDGET',['场地','机票','交通']],['EWORK_VERIFY_PARTS_BUDGET',['显示器','支架','线材']]]){
    it.runIf(process.env[variable])('keeps named outlays and highlights the largest absolute change on the real daily budget · '+variable,async()=>{
      const read=file=>JSON.parse(readFileSync(process.env[variable]+'/'+file+'.json','utf8'))
      const {request,provider}=read('observed')
      expect(provider).toBe('ework-ark')
      const [native]=read('native')
      const {amounts}=native.publicData
      const {data}=readTemplateModel(JSON.parse(native.finalOutput))
      const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
      const entries=q=>panelComposition(native,q,[native])
      const plan=entries(request)
      expect(plan.expenses).toEqual(amounts.map((item,i)=>({...item,label:names[i]})))
      expect(entries(request.replace(names[1],''))?.expenses).toBeUndefined()
      expect(entries(request.replace(names[1],names[0]))?.expenses).toBeUndefined()
      const output=composeOutput(native.finalOutput,plan)
      expect(composeOutput(output,plan)).toBe(output)
      const cents=n=>n.toFixed(2)
      const money=n=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
      const signed=n=>Math.abs(n)<.005?'0.00':(n<0?'−':'+')+money(Math.abs(n))
      const costs=data.detailRows.map(row=>{
        const rate=code=>code==='EUR'?1:row[data.detailColumns.indexOf('EUR/'+code)]
        return amounts.map(a=>a.amount*rate('CNY')/rate(a.currency))
      })
      const sum=xs=>xs.reduce((a,b)=>a+b,0)
      await verify({data,output},async(f,_,width,page)=>{
        const host=f.locator('[data-reading-composition]')
        const key=k=>host.locator('[data-key="'+k+'"]')
        const lines=host.locator('button.bill-row')
        await key('bill-line-0').waitFor()
        expect(await lines.locator('.bill-item').allTextContents()).toEqual(names)
        for(const [i,values] of costs.entries()){
          await key('date').selectOption(String(i))
          const changes=values.map((v,j)=>v-costs[0][j])
          const peak=Math.max(...changes.map(Math.abs))
          const winners=names.filter((_,j)=>peak>=.005&&cents(Math.abs(changes[j]))===cents(peak))
          expect(await host.locator('.bill-totals b').textContent()).toBe(money(sum(values))+'元')
          expect(await host.locator('.bill-compared strong').textContent()).toBe(signed(sum(values)-sum(costs[0])))
          expect(await lines.locator('.bill-delta').allTextContents()).toEqual(changes.map(signed))
          expect(await host.locator('.bill-driver').textContent()).toContain(winners.join('、')||'无变化')
          expect(await host.locator('.bill-row[data-largest] .bill-item').allTextContents()).toEqual(winners)
        }
        for(const [i,name]of names.entries()){
          const active=key('bill-line-'+i)
          expect(await active.getAttribute('aria-label')).toContain(name)
          await active.press('Enter')
          expect(await host.locator('.bill-equation').textContent()).toContain(amounts[i].currency)
          await key('angle-fixings').click()
          expect(await host.locator('.fixing-report table').getAttribute('aria-label')).toContain(amounts[i].currency)
          await key('analysis').click()
          expect(await active.getAttribute('aria-pressed')).toBe('true')
        }
        for(const size of width>500?[886,732,642,532,497]:[445,399,376,358,315,283]){
          await page.setViewportSize({width:size,height:462})
          expect(await host.locator('.bill-row,.bill-name,.bill-driver,.bill-totals,.bill-summary,.bill-delta').evaluateAll(nodes=>
            nodes.length>3&&nodes.every(n=>n.scrollWidth<=n.clientWidth+1)),'width '+size).toBe(true)
        }
      })
    },60000)
  }

  it.runIf(process.env.EWORK_VERIFY_PURCHASES)('separates alternative payments from opposite changes on one recorded ECB order',async()=>{
    const path=process.env.EWORK_VERIFY_PURCHASES
    const {request,schemas}=JSON.parse(readFileSync(path+'/initial.json','utf8'))
    const native=JSON.parse(readFileSync(path+'/native.json','utf8')).find(c=>c.publicData?.profile==='ecb-cny-comparison')
    const {data}=readTemplateModel(JSON.parse(native.finalOutput))
    const {initialReferenceContext}=await import('../packages/dsh-research-task-runtime/workbench-bindings.js')
    const {composeOutput}=await import('../packages/dsh-research-task-runtime/workbench-composition.js')
    const offer=raw=>initialReferenceContext({},schemas,raw,planningBindings(raw).views)
    const {views}=planningBindings(request)
    expect(views.map(v=>v.id)).toEqual(['ecb-cny-comparison'])
    const {amounts}=native.publicData
    expect(views[0].publicData).toMatchObject({amounts,window:'1m'})
    expect(native.publicData.intervalMinutes).toBe(1440)
    expect(amounts.map(a=>[a.currency,a.amount])).toEqual([['HKD',2400],['CAD',350],['THB',6000]])
    expect(offer(request)?.tools.map(t=>t.name)).toEqual(['research_workbench_create','research_workbench_source_catalog'])
    for(const variant of ['少付还是多付了几元','多支付或者少支付了多少','少花了或多花了多少'])
      expect(offer(request.replace('多花或少花多少',variant))?.system,variant).toContain('逐笔核对差额')
    expect(offer(request.replace('按欧洲央行每天公布的参考价更新','随ECB每日发布的参考汇率刷新'))).toBeDefined()
    for(const raw of [request.replace('港元、','港元或'),request.replace('多花或少花','多花或多花'),
      request.replace('参考价更新','参考价'),request.replace('多花或少花','多付或少花'),
      ...['包含手续费','加上一笔 600 元的税','再做一张日本央行的对照表','只要固定快照','改成按小时更新'].map(extra=>request+extra)])
      expect(offer(raw),raw).toBeUndefined()
    const reading=panelComposition(views[0],request)
    expect(reading).toMatchObject({rows:['outlay: total'],tabs:['outlay','trace','fixings']})
    const output=composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading)
    const rate=(row,code)=>row[data.detailColumns.indexOf('EUR/'+code)]
    const costs=data.detailRows.map(row=>amounts.map(a=>a.amount*rate(row,'CNY')/rate(row,a.currency)))
    const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2,minimumFractionDigits:2})
    const delta=n=>Math.abs(n)<.005?'0.00':(n<0?'−':'+')+fmt(Math.abs(n))
    await verify({data,output},async(f)=>{
      const host=f.locator('[data-reading-composition]')
      const key=k=>host.locator('[data-key="'+k+'"]')
      for(const [i,values] of costs.entries()){
        await key('date').selectOption(String(i))
        expect(await key('bill-trace').getAttribute('aria-valuetext')).toContain(data.detailRows[i][0])
        expect(await host.locator('.bill-totals b').textContent()).toBe(fmt(values.reduce((a,b)=>a+b,0))+'元')
        expect(await host.locator('.bill-table strong').allTextContents()).toEqual(values.map(fmt))
        expect(await host.locator('.bill-table .bill-delta').allTextContents()).toEqual(values.map((v,j)=>delta(v-costs[0][j])))
      }
      await key('bill-line-1').click()
      await key('angle-fixings').click()
      expect(await host.locator('.fixing-report tbody tr').count()).toBe(costs.length)
      expect(await host.locator('.fixing-report table').getAttribute('aria-label')).toContain(amounts[1].currency)
      await key('analysis').click()
      expect(await key('bill-line-1').getAttribute('aria-pressed')).toBe('true')
    })
  },60000)

  it('reconciles a combined trip budget and separate FX amounts against every official fixing',async()=>{
    const {materializeComponentMapping}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
    const cases=[
      ['按欧洲央行最近 30 天的参考价，2500 英镑、12 万日元和 3500 美元分别折合成人民币，预算合计多少？显示每笔比期初的增减。按公布日更新。',true],
      ['安排行程用的工作台，1000 美元、1500 欧元、100000 日元近 30 天折合人民币的金额变动，按欧洲央行参考汇率，每个工作日收盘后更新一次。',false]
    ]
    for(const [raw,total] of cases){
      const {views}=planningBindings(raw)
      expect(views.map(x=>x.id)).toEqual(['ecb-cny-comparison'])
      const panel={...views[0],title:total?'预算合计':'各笔换算'}
      const reading=panelComposition(panel,raw)
      expect(reading.rows).toEqual([total?'outlay: total':'outlay'])
      const rates={}
      const result=await preparePublicDataPanel({...panel,reading},{
        ...client,query:async(args,signal)=>{
          const data=await client.query(args,signal)
          rates[JSON.parse(args.parameters_json).currency]=data
          return data
        }
      })
      const {data,recipe}=result
      expect(recipe.intervalMinutes).toBe(1440)
      const responses=Object.fromEntries(recipe.requests.map(({key,args})=>[key,rates[JSON.parse(args.parameters_json).currency]]))
      expect(materializeComponentMapping(recipe.mapping,responses)).toEqual(data)
      const {amounts}=recipe.mapping.observedWorkbench
      const rate=(day,c)=>c==='EUR'?1:rates[c].records.find(r=>r.time===day).value
      const quoted=(i,date)=>amounts[i].amount*rate(date,'CNY')/rate(date,amounts[i].currency)
      const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2,minimumFractionDigits:2})
      const delta=n=>Math.abs(n)<.005?'0.00':(n<0?'−':'+')+fmt(Math.abs(n))
      const first=data.labels[0],last=data.labels.at(-1)
      await verify(result,async(f,_data,width)=>{
        const host=f.locator('[data-reading-composition]')
        const key=k=>host.locator('[data-key="'+k+'"]')
        const check=async(index,person)=>{
          const date=data.labels[index]
          const rows=amounts.map((_,i)=>quoted(i,date))
          const sum=d=>amounts.reduce((a,_,i)=>a+quoted(i,d),0)
          const price=d=>total?sum(d):quoted(person,d)
          expect(await host.locator('.bill-totals b').textContent()).toBe(fmt(price(date))+'元')
          expect(await host.locator('.bill-compared strong').textContent()).toBe(delta(price(date)-price(first)))
          expect(await key('bill-trace').getAttribute('aria-valuetext')).toContain(date)
          for(const [i,item] of amounts.entries()){
            const row=key('bill-line-'+i)
            expect(await row.locator('strong').textContent()).toBe(fmt(rows[i]))
            expect(await row.locator('.bill-delta').textContent()).toBe(delta(rows[i]-quoted(i,first)))
            expect(await row.getAttribute('aria-pressed')).toBe(String(person===i))
            expect(await row.textContent()).toContain(item.currency)
          }
        }
        await check(data.labels.length-1,0)
        await key('bill-line-1').click()
        await check(data.labels.length-1,1)
        await key('bill-line-1').press('ArrowDown')
        await check(data.labels.length-1,2)
        await key('bill-trace').press('Home')
        await check(0,2)
        await key('bill-trace').press('ArrowRight')
        await check(1,2)
        for(const [i,date] of data.labels.entries()){
          await key('date').selectOption(String(i))
          const values=await host.locator('.bill-table strong').allTextContents()
          expect(values).toEqual(amounts.map((_,j)=>fmt(quoted(j,date))))
          expect(await key('bill-trace').getAttribute('aria-valuetext')).toContain(date)
        }
        await key('angle-fixings').click()
        expect(await host.locator('.fixing-report tbody tr').count()).toBe(data.labels.length)
        expect(await host.locator('.fixing-report table').getAttribute('aria-label')).toContain(amounts[2].currency)
        await key('angle-trace').click()
        await key('analysis').click()
        await check(data.labels.indexOf(last),2)
        expect(await host.locator('.bill-plot').evaluate(node=>node.getBoundingClientRect().width)).toBeGreaterThan(width*.35)
      })
    }
  },95000)

  it('uses the last requested ECB fixings across the plot, selected conversion, source and refresh',async()=>{
    const text="建一个跟踪汇率的研究工作台，欧洲央行最近 30 个有报价的日子，按人民币算 100 美元、100 英镑、100 日元分别值多少，哪种相对第一天升得最多？把三条相对涨跌放在一起，能点选任一天核对当日交叉汇率和原始欧元报价，每个工作日跟着新数据更新。"
    const {validateWorkbench}=await import('../packages/dsh-research-task-runtime/workbench-plan.js')
    const {materializeComponentMapping}=await import('../packages/dsh-research-task-runtime/component-data-refresh.js')
    const {validatePublicDataPanel}=await import('../packages/dsh-research-task-runtime/workbench-public-data.js')
    const {namedEcbAmounts}=await import('../packages/dsh-research-task-runtime/workbench-ecb-currencies.js')
    const pick=raw=>planningBindings(raw).views
    const views=pick(text)
    const amounts=['USD','GBP','JPY'].map(currency=>({currency,amount:100}))
    expect(views.map(v=>v.id)).toEqual(['ecb-cny-comparison'])
    expect(namedEcbAmounts(text.replace('100 美元','100 欧元、100 美元'))).toEqual([{currency:'EUR',amount:100},...amounts])
    expect(namedEcbAmounts(text.replace('100 英镑','英镑'))).toBeUndefined()
    expect(pick(text.replace('有报价的日子','工作日'))).toHaveLength(0)
    expect(pick(text.replace('有报价的日子','交易日'))).toHaveLength(0)
    expect(pick(text.replace('30 个有报价的日子','30 天'))[0].publicData.window).toBe('30d')
    expect(pick(text.replace('30 个有报价的日子','一个月'))[0].publicData.window).toBe('1m')
    expect(pick(text+'另外单独做一张最新换算卡。')).toHaveLength(2)
    const publicData=views[0].publicData
    expect(publicData).toMatchObject({observations:30,amounts})
    expect(publicData.window).toBeUndefined()
    const check=data=>validatePublicDataPanel(data,'chart')
    for(const overrides of [{observations:'30'},{observations:0},{observations:1},{observations:30.5},{observations:101},{window:'1m'}])
      expect(()=>check({...publicData,...overrides})).toThrow()
    const title='三种外币的人民币价值与相对涨跌'
    const plan=validateWorkbench({requestId:'audit-ecb',title,originalRequest:text,panels:[{type:'chart',title,publicData}]})
    const [panel]=plan.panels
    expect(panel.prompt).toBe('variant: line；'+title)
    expect(panel.publicData.observations).toBe(30)
    expect(panelComposition(panel,text).rows).toEqual(['trace'])
    // The live planner also returned this nested suggestion. Reopen it
    // without losing its observation count or plotting USD twice.
    const proposed={...panel,compose:['trace | focus']}
    const reading=panelComposition(proposed,text)
    expect(panelComposition(proposed,text+'并排放置对比图和单项走势。').together).toBe(true)
    const receipts={}
    const result=await preparePublicDataPanel({...panel,reading},{
      ...client,query:async(args,signal)=>{
        const response=await client.query(args,signal)
        receipts[args.parameters_json]=response
        return response
      }
    })
    const {recipe,data}=result
    expect(recipe.intervalMinutes).toBe(1440)
    expect(recipe.requests).toHaveLength(4)
    const responses=Object.fromEntries(recipe.requests.map(({key,args})=>[key,receipts[args.parameters_json]]))
    expect(materializeComponentMapping(recipe.mapping,responses)).toEqual(data)
    const labels=responses.cny.records.map(r=>r.time)
    expect(labels).toHaveLength(30)
    expect(data.labels).toEqual(labels)
    for(const {records} of Object.values(responses))expect(records.map(r=>r.time)).toEqual(labels)
    const quoted=(c,j)=>responses[c.toLowerCase()].records[j].value
    const cross=(c,j)=>quoted('CNY',j)/quoted(c,j)
    for(const [i,{amount,currency}] of amounts.entries()){
      const first=cross(currency,0)
      for(const [j,row] of data.detailRows.entries()){
        expect(row[data.detailColumns.indexOf(amount+' '+currency+' 折合（元）')]).toBeCloseTo(amount*cross(currency,j),7)
        expect(data.series[i].values[j]).toBeCloseTo((cross(currency,j)/first-1)*100,3)
      }
    }
    await verify(result,async(f,model,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      if(width<400){
        for(const w of [205,213,250]){
          await page.setViewportSize({width:w,height:505})
          await expect.poll(()=>host.locator('header').evaluate(el=>{
            const switches=el.querySelector('.switches')
            const first=switches.firstElementChild.getBoundingClientRect()
            const edit=switches.lastElementChild.getBoundingClientRect()
            const controls=el.querySelector('.time-tools').getBoundingClientRect()
            const day=el.querySelector('select[data-key="date"]')
            const style=getComputedStyle(day)
            const ctx=document.createElement('canvas').getContext('2d')
            ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily
            const textWidth=ctx.measureText(day.selectedOptions[0].label).width
            const needed=textWidth+parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+(style.appearance==='none'?0:17)
            return first.left===el.getBoundingClientRect().left&&Math.abs(first.top-edit.top)<2&&
              [...switches.children].every(n=>n.offsetHeight>=24&&n.offsetWidth>=24)&&
              Math.abs(controls.right-el.getBoundingClientRect().right)<1&&day.offsetWidth>=needed-1
          })).toBe(true)
        }
        await page.setViewportSize({width,height:416})
      }
      expect(await host.locator('[data-key=trace-0]').isVisible()).toBe(true)
      expect(await host.locator('.trace-slot').count()).toBe(1)
      expect(await host.locator('.focus-slot').count()).toBe(0)
      expect(await host.locator('[data-key=angle-focus]').count()).toBe(1)
      expect(await f.locator('.component-reading-toggle').getAttribute('data-source-columns')).toBe(String(model.detailColumns.length))
      const trace=host.locator('.trace-fixings')
      expect(await trace.locator('button').count()).toBe(3)
      const cursor=host.locator('.trace-reader')
      for(const [key,j] of [['Home',0],['ArrowRight',1],['End',29]]){
        await cursor.press(key)
        expect(await cursor.getAttribute('aria-valuenow')).toBe(String(j+1))
        for(const [i,{amount,currency}] of amounts.entries()){
          const entry=trace.locator('button').nth(i)
          await entry.click()
          expect(await entry.getAttribute('aria-pressed')).toBe('true')
          expect(await entry.innerText()).toContain(amount+' '+currency)
          expect(await entry.locator('.converted').textContent()).toBe((amount*cross(currency,j)).toFixed(4))
          expect(await entry.locator('.relative').textContent()).toBe((model.series[i].values[j]>0?'+':'')+model.series[i].values[j].toFixed(4)+'%')
          const leg=await host.locator('.trace-basis').textContent()
          expect(leg).toContain('EUR/CNY '+quoted('CNY',j))
          expect(leg).toContain('EUR/'+currency+' '+quoted(currency,j))
          expect(leg).toContain(labels[0])
        }
        expect(await trace.evaluate(node=>{
          const rows=[...node.children]
          const stops=row=>[...row.children].filter(c=>c.offsetWidth).map(c=>Math.round(c.getBoundingClientRect().right))
          return rows.every(n=>n.scrollWidth<=n.clientWidth+1&&stops(n).join()===stops(rows[0]).join())
        })).toBe(true)
      }
      await host.locator('[data-key=angle-heat]').click()
      await host.locator('[data-key=heat-2-14]').click()
      expect(await host.locator('.dated-body').count()).toBe(3)
      await f.locator('button.component-reading-toggle').click()
      const source=f.locator('table[data-dated-rows]')
      expect(await source.locator('thead th:visible').count()).toBe(model.detailColumns.length)
      const order=source.locator('thead th:visible').nth(4).locator('button')
      await order.click()
      const cells=source.locator('tbody tr').first().locator('td:visible')
      const firstIndex=labels.indexOf(await cells.nth(0).textContent())
      expect(firstIndex).toBeGreaterThanOrEqual(0)
      expect(Number(await cells.nth(4).textContent())).toBe(model.detailRows[firstIndex][4])
      await f.locator('button[data-source-day]').click()
      const calendar=f.locator('.source-calendar'),fixing=f.locator('.source-fixing')
      expect(await calendar.locator('select').inputValue()).toBe(labels[14])
      for(const j of [0,17,29]){
        await calendar.locator('select').selectOption(labels[j])
        expect(await fixing.locator('.source-base').textContent()).toContain(quoted('CNY',j)+' CNY')
        for(const [i,{amount,currency}] of amounts.entries()){
          const row=fixing.locator('dl').nth(i)
          expect(await row.locator('.source-leg').textContent()).toBe('EUR/'+currency+' '+quoted(currency,j))
          expect(Number(await row.locator('.source-unit').textContent())).toBeCloseTo(cross(currency,j),7)
          expect(Number.parseFloat(await row.locator('strong').textContent())).toBeCloseTo(amount*cross(currency,j),7)
          expect(Number.parseFloat(await row.locator('dd:last-child').textContent())).toBe(model.series[i].values[j])
        }
      }
      const layout=await fixing.evaluate(async el=>{
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        const header=el.querySelector('.source-caption')
        const rows=Array.from(el.querySelectorAll('dl'))
        const box=el.getBoundingClientRect(),bar=document.querySelector('.component-reading-tabs').getBoundingClientRect()
        return [el.scrollWidth<=el.clientWidth+1,bar.top>=-1,box.top>=bar.bottom+7,box.bottom<=innerHeight+1,
          rows.every(r=>Math.abs(r.querySelector('dd').getBoundingClientRect().right-header.children[1].getBoundingClientRect().right)<1)]
      })
      expect(layout).toEqual([true,true,true,true,true])
    })
  },90000)

  it('ties daily ranks to the original denominations and the dated ECB observations through a brush',async()=>{
    const text='欧洲央行最近两周的美元、日元、英镑和欧元兑人民币，每天更新。逐日对比相对期初涨跌幅，颜色显示变动大小，点日期看当期排名与原始汇率。'
    const amounts=['USD','JPY','GBP','EUR'].map((currency,i)=>({currency,amount:i===1?100:1}))
    const panel={type:'chart',title:'各币种相对变化与当期原数',compose:['heat','trace','rank: name value bar'],
      publicData:{profile:'ecb-cny-comparison',window:'14d',amounts}}
    const result=await preparePublicDataPanel({...panel,reading:panelComposition(panel,text)},client)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const action=key=>host.locator('[data-key="'+key+'"]')
      const raw=await f.locator('#sherlock-template-data').textContent()
      const {labels,detailRows,detailColumns,series}=data
      expect(labels.length).toBeGreaterThan(3)
      const check=async j=>{
        const rows=await host.locator('.dated-body').evaluateAll(rows=>rows.map(el=>
          ['.dated-place','.dated-end','.dated-raw'].map(c=>el.querySelector(c).textContent)))
        expect(rows).toHaveLength(series.length)
        for(const [i,{currency,amount}] of amounts.entries()){
          const field=name=>detailRows[j][detailColumns.indexOf(name)]
          const value=series[i].values[j]
          expect(Number(rows[i][0])).toBe(1+series.filter(s=>s.values[j]>value).length)
          expect(Number.parseFloat(rows[i][1])).toBe(value)
          expect(rows[i][2]).toBe(String(field(amount+' '+currency+' 折合（元）')))
          const rate=amount*field('EUR/CNY')/(currency==='EUR'?1:field('EUR/'+currency))
          expect(Number(rows[i][2])).toBeCloseTo(rate,7)
        }
        expect(await host.locator('.dated-proof').innerText()).toContain(labels[0])
        expect(await action('date').locator('option:checked').textContent()).toContain(labels[j])
      }
      await check(labels.length-1)
      await action('heat-1-0').click()
      await check(0)
      await action('heat-1-0').press('ArrowRight')
      await check(1)
      await action('angle-trace').click()
      expect(await action('trace-1').getAttribute('aria-pressed')).toBe('true')
      expect(await action('trace-1').textContent()).toContain(series[1].values[1]===0?'0%':series[1].values[1].toFixed(4)+'%')
      await action('analysis').click()
      if(!await action('date-from').count())await action('date-range').click()
      await action('date-from').selectOption('1')
      await check(1)
      await action('heat-3-1').click()
      await check(2)
      const pane=f.locator('body>details .data-scroll')
      const mode=f.locator('button[data-source-day]')
      await f.locator('button.component-reading-toggle').click()
      await mode.click()
      const ledger=pane.locator('.source-fixing')
      const tools=f.locator('.component-reading-tabs')
      const calendar=tools.locator('.source-calendar')
      const date=calendar.locator('select')
      expect(await mode.getAttribute('aria-pressed')).toBe('true')
      const geometry=await tools.evaluate(el=>{
        const box=el.getBoundingClientRect(), views=el.querySelector('.source-switch').getBoundingClientRect()
        const time=el.querySelector('.source-calendar').getBoundingClientRect()
        const toggle=el.querySelector('.component-reading-toggle').getBoundingClientRect()
        const content=document.querySelector('.source-fixing').getBoundingClientRect()
        return {gap:views.left-toggle.right,right:box.right-time.right,after:time.top>=views.bottom||time.left>=views.right+8,
          below:content.top-Math.max(time.bottom,views.bottom),overflow:el.scrollWidth-el.clientWidth}
      })
      expect(geometry.gap).toBeGreaterThanOrEqual(4)
      expect(geometry.right).toBeLessThanOrEqual(2)
      expect(geometry.after).toBe(true)
      expect(geometry.below).toBeGreaterThanOrEqual(8)
      expect(geometry.overflow).toBeLessThanOrEqual(1)
      expect(await tools.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.source-fixing'))&
        Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true)
      await mode.focus()
      await mode.press('Tab')
      expect(await calendar.evaluate(el=>el.contains(document.activeElement))).toBe(true)
      expect(await date.inputValue()).toBe(labels[2])
      expect(await pane.locator('table').isVisible()).toBe(false)
      await date.selectOption(labels[0])
      await check(0)
      await calendar.locator('button[aria-label="下一公布日"]').click()
      await check(1)
      const audit=await ledger.locator('dl').evaluateAll(rows=>rows.map(r=>[
        r.querySelector('dt').textContent,r.querySelector('strong').textContent,r.querySelector('small').textContent,
        r.querySelector('span').textContent]))
      const field=k=>detailRows[1][detailColumns.indexOf(k)]
      for(const [i,{currency,amount}] of amounts.entries()){
        expect(audit[i][0]).toBe(amount+' '+currency)
        expect(audit[i][1]).toBe(String(field(amount+' '+currency+' 折合（元）'))+' 元')
        expect(audit[i][2]).toContain(String(field('EUR/CNY')))
        if(currency!=='EUR')expect(audit[i][2]).toContain('÷ '+field('EUR/'+currency))
        expect(Number.parseFloat(audit[i][3])).toBe(series[i].values[1])
      }
      expect(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
      await tools.locator('[data-source-table]').click()
      expect(await calendar.isVisible()).toBe(false)
      expect(await mode.getAttribute('aria-pressed')).toBe('false')
      expect(await pane.locator('button[aria-current=date]').textContent()).toBe(labels[1])
      expect(await pane.locator('tbody tr').count()).toBe(labels.length)
      expect(await f.locator('#sherlock-template-data').textContent()).toBe(raw)
    })
  },90000)

  it('locates each ECB amount on its own raw price interval and moves to the actual publication dates',async()=>{
    const text='用欧洲央行参考汇率做换汇工作台，日元、美元和欧元兑人民币在近一个月的哪个位置？切换币种看最高最低日，每天更新。'
    const {views}=planningBindings(text)
    expect(views.map(v=>v.id)).toEqual(['ecb-cny-comparison'])
    const panel={type:'chart',title:'各币种区间位置',publicData:views[0].publicData}
    const reading=panelComposition(panel,text,[panel])
    expect(reading.rows).toEqual(['position'])
    const result=await preparePublicDataPanel({...panel,reading},client)
    await verify(result,async(f,data,width,page)=>{
      const host=f.locator('[data-reading-composition]')
      const c=k=>host.locator('[data-key="'+k+'"]')
      const date=()=>c('date').inputValue().then(Number)
      const original=await f.locator('#sherlock-template-data').textContent()
      const {detailRows:rows,detailColumns:cols}=data
      const amount=cols.indexOf('EUR/CNY')
      expect(amount).toBeGreaterThan(0)
      const frame=page.viewportSize()
      try{
        if(width<400)await page.setViewportSize({width:270,height:321})
        expect(await host.locator('.fx-line[aria-pressed]').count()).toBe(3)
        expect(await host.locator('.fx-window').evaluate(el=>{
          const rect=s=>el.querySelector(s).getBoundingClientRect()
          const levels=rect('.fx-values'),chart=rect('.fx-detail'),bounds=rect('.fx-extrema')
          const audit=rect('.fx-formula')
          if(el.clientWidth<620)return levels.bottom<chart.top&&chart.bottom<bounds.top&&bounds.bottom<audit.top
          return Math.abs(levels.top-chart.top)<1&&levels.right+10<=chart.left&&bounds.top>levels.bottom&&
            Math.abs(bounds.bottom-chart.bottom)<1&&audit.top>bounds.bottom
        })).toBe(true)
        for(const [i,{currency,amount:units}] of panel.publicData.amounts.entries()){
          const j=cols.indexOf('EUR/'+currency)
          const values=rows.map(row=>units*row[amount]/(currency==='EUR'?1:row[j]))
          const low=Math.min(...values),high=Math.max(...values)
          const pick=c('fx-pick-'+i)
          await pick.click()
          expect(await pick.getAttribute('aria-pressed')).toBe('true')
          const level=k=>pick.locator('.fx-meter').evaluate(n=>parseFloat(n.style.getPropertyValue('--position')))
            .then(r=>expect(r).toBeCloseTo((values[k]-low)/(high-low)*100,5))
          if(high>low)await level(await date())
          for(const [key,bound] of [['fx-low',low],['fx-high',high]]){
            await c(key).click()
            const idx=await date()
            expect(values[idx]).toBe(bound)
            expect(await c(key).textContent()).toContain(data.labels[idx])
            expect(await c('fx-plot').getAttribute('aria-valuenow')).toBe(String(idx+1))
            if(high>low)await level(idx)
          }
          await c('fx-plot').press('Home')
          expect(await date()).toBe(0)
          await c('fx-plot').press('ArrowRight')
          expect(await date()).toBe(1)
          const plotted=await c('fx-plot').boundingBox()
          await c('fx-plot').click({position:{x:plotted.width-2,y:8}})
          expect(await date()).toBe(rows.length-1)
          const before=await date()
          await c('fx-plot').hover({position:{x:12,y:8}})
          expect(await host.locator('.fx-top [data-preview]').isVisible()).toBe(true)
          expect(await date()).toBe(before)
          expect(await host.evaluate(n=>n.shadowRoot.querySelector('.fx-window').scrollWidth<=n.clientWidth+1)).toBe(true)
        }
        await c('fx-pick-2').press('ArrowDown')
        expect(await c('fx-pick-0').evaluate(n=>n===n.getRootNode().activeElement)).toBe(true)
        const applied=await c('date-range').getAttribute('aria-expanded')
        if(applied!=='true')await c('date-range').click()
        await c('date-from').selectOption('2')
        await c('fx-low').click()
        expect(await c('date-from').inputValue()).toBe('2')
        await c('fx-formula').click()
        expect(await host.locator('.fx-formula').innerText()).toContain(data.labels[2])
        await c('fx-pick-1').click()
        expect(await host.locator('.fx-formula[open]').innerText()).toContain('USD')
        expect(await f.locator('#sherlock-template-data').textContent()).toBe(original)
      }finally{await page.setViewportSize(frame)}
    })
  },90000)

  it('carries the selected fixing between single-series inspection and a pair comparison',async()=>{
    const rows=['focus','turn','pair']
    const result=await preparePublicDataPanel({type:'chart',title:'相对期初涨跌',reading:{rows},
      publicData:{profile:'ecb-cny-comparison',window:'1m'}},client)
    await verify(result,async(f,data)=>{
      const host=f.locator('[data-reading-composition]')
      const action=key=>host.locator('[data-key="'+key+'"]')
      const state=async()=>JSON.parse(await host.getAttribute('data-workbench-chart-view'))
      await action('prev').click()
      const fixed=(await state()).t
      expect(fixed).toBe(data.labels.at(-2))
      expect(await host.locator('.bridge').count()).toBe(0)
      await action('view-pair').click()
      await action('swap').click()
      const chosen=await state()
      expect(chosen).toMatchObject({s:data.series[1].name,pair:true,t:fixed})
      await action('view-trace').click()
      await action('angle-trace').click()
      expect(await state()).toMatchObject({s:chosen.s,p:chosen.p,t:fixed})
      expect(await host.locator('.trace-reader').isVisible()).toBe(true)
      await action('analysis').click()
      expect(await state()).toMatchObject({s:chosen.s,t:fixed})
      await host.evaluate((el,detail)=>el.dispatchEvent(new CustomEvent('sherlock-chart-restore',{detail})),chosen)
      expect(await state()).toEqual(chosen)
      expect(await action('view-pair').getAttribute('aria-pressed')).toBe('true')
      await action('edit').click()
      await action('order-0-1').click()
      await action('edit').click()
      expect(await host.locator('.perspectives').count()).toBe(0)
      expect(await host.locator('.bridge').isVisible()).toBe(true)
      expect(await host.locator('.trace').first().isVisible()).toBe(true)
    })
  },55000)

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
