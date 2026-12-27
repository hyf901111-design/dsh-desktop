import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'

it('renders original study components in one column, recycles offscreen frames and keeps the data read-only', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  // Production embeds the original client functions. Vitest's SSR rewriting
  // of function bodies would introduce test-runner imports in the bundle.
  const [document, widgetHtml] = JSON.parse(execFileSync(process.execPath, ['--input-type=module','-e',
    `import {renderTheaterBoard} from "./scripts/build-theater-board.mjs"; import {buildResearchHtmlPreview} from "./packages/dsh-research-task-runtime/html-artifact.js"; process.stdout.write(JSON.stringify([await renderTheaterBoard(),buildResearchHtmlPreview('<button style="width:100%;height:60px" id="counter">41</button><script>top.postMessage({ready:true,bridge:typeof window.theater},"*");document.getElementById("counter").onclick=e=>top.postMessage({answer:42},"*")</script>',
          '组件','dark',{workbench:true,projection:true,notoFont:'runtime'})]))`],
    {encoding:'utf8',maxBuffer:8*1024*1024}))
  const browser = await pw.chromium.launch({ executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport:{width:1120,height:630} })
    const problems = []
    page.on('pageerror', err => problems.push(err.message))
    await page.route('**/*', route => route.request().url() === 'http://localhost/'
      ? route.fulfill({contentType:'text/html; charset=utf-8',body:document}) : route.abort())
    const cards = [
      { spec:{type:'chart', variant:'bar', labels:['一','二'], series:[{name:'样本', values:[3,5]}]} },
      { spec:{type:'table', columns:['项目','计数'], rows:Array.from({length:50},(_,i) => ['题目 '+i,i])} },
      { document:widgetHtml },
      { spec:{type:'calendar-tool', version:1, title:'日历'}, events:[] },
    ]
    await page.addInitScript(items => {
      if (window !== top) return
      window.theater = { request:async index => {
        if (index === undefined) return { dark:true, items:items.map((_,i)=>({title:'功能 '+i, height:430,section:'可视化'})) }
        if (typeof index !== 'number') throw Error('No file or network requests')
        return items[index]
      } }
    }, cards)
    await page.goto('http://localhost/')
    page.setDefaultTimeout(4200)
    const jump = index => page.evaluate(index => window.film.position({index}),index)
    await page.evaluate(() => window.film.ready)
    expect(await page.locator('main > article').count()).toBe(4)
    await page.locator('.odyssey-native-chart svg').first().waitFor()
    await jump(1)
    await page.getByText('题目 49',{ exact:true }).waitFor({state:'attached'})
    const first = await page.evaluate(() => window.film.position({delta:0.75}))
    expect(first.index).toBe(1)
    expect(first.top).toBeGreaterThan(0)
    await page.evaluate(() => {
      window.signals=[]
      window.addEventListener('message', event => {
        if (event.source === document.querySelector('iframe')?.contentWindow?.[0])
          window.signals.push(event.data)
      })
    })
    await jump(2)
    const signals = () => page.evaluate(() => window.signals)
    await expect.poll(signals,{timeout:5000}).toContainEqual({ready:true,bridge:'undefined'})
    await page.locator('iframe').evaluate(frame => {
      frame.contentWindow[0].postMessage({type:'theater-pointer',x:0.50,y:0.075,click:true},'*')
    })
    await expect.poll(signals).toContainEqual({answer:42})
    await jump(3)
    await page.locator('[data-calendar-tool]').waitFor()
    expect(await page.locator('[data-calendar-add]').isVisible()).toBe(false)
    await jump(0)
    expect(await page.locator('iframe').count()).toBe(0)
    await page.locator('.odyssey-native-chart svg').first().waitFor()
    expect(problems).toEqual([])
  } finally { await browser.close() }
},30000)
