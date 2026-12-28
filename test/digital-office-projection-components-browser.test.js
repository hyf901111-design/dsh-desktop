import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { homeWorkbenchStudySpec } from '../packages/dsh-research-task-runtime/home-workbench-study-contract.js'
import { financialWidgetDefaults } from '../packages/dsh-research-task-runtime/financial-widget-contract.js'

it('renders original study components in one column, recycles offscreen frames and keeps the data read-only', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  // Production embeds the original client functions. Vitest's SSR rewriting
  // of function bodies would introduce test-runner imports in the bundle.
  const widget = `<button style="width:100%;height:60px" id="counter" data-workbench-chart-view="{}">41</button>
    <script>
      const button = document.getElementById('counter')
      button.onclick = () => {
        button.dataset.workbenchChartView = JSON.stringify({point:42})
        top.postMessage({answer:42},'*')
      }
      button.addEventListener('sherlock-chart-restore', e => top.postMessage({restored:e.detail.point},'*'))
      top.postMessage({ready:true,bridge:typeof window.theater},'*')
    </script>`
  const [document, widgetHtml] = JSON.parse(execFileSync(process.execPath, ['--input-type=module','-e',
    `import {renderTheaterBoard} from "./scripts/build-theater-board.mjs"
     import {buildResearchHtmlPreview} from "./packages/dsh-research-task-runtime/html-artifact.js"
     process.stdout.write(JSON.stringify([await renderTheaterBoard(),buildResearchHtmlPreview(${JSON.stringify(widget)},
          '组件','dark',{workbench:true,projection:true,notoFont:'runtime'})]))`],
    {encoding:'utf8',maxBuffer:8*1024*1024}))
  const browser = await pw.chromium.launch({ executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport:{width:1120,height:630} })
    const problems = []
    page.on('pageerror', err => problems.push(err.message))
    await page.route('**/*', route => route.request().url() === 'http://localhost/'
      ? route.fulfill({contentType:'text/html; charset=utf-8',body:document}) : route.abort())
    const symbols = Array.from({length:5}, (_, i) => ({market:'SH',code:String(600000+i),name:'样本'+i}))
    const cards = [
      { spec:{type:'chart', variant:'bar', labels:['一','二'], series:[{name:'样本', values:[3,5]}]} },
      { spec:{type:'table', columns:['项目','计数'], rows:Array.from({length:50},(_,i) => ['题目 '+i,i])} },
      { document:widgetHtml },
      { spec:{type:'calendar-tool', version:1, title:'日历'}, events:[] },
      { spec:homeWorkbenchStudySpec('performance') },
      { spec:{...financialWidgetDefaults('quote'), symbols:[symbols[0]], symbolChoices:symbols, selectedSymbol:'SH:600000'} },
    ]
    await page.addInitScript(items => {
      if (window !== top) return
      window.theater = { request:async (index, query) => {
        if (index === undefined) return { dark:true, items:items.map((_,i)=>({title:'功能 '+i, height:430,section:'可视化'})) }
        if (typeof index !== 'number') throw Error('No file or network requests')
        if (query && index === 5) return {quotes:[],bars:[],source:'test'}
        return items[index]
      } }
    }, cards)
    await page.goto('http://localhost/')
    page.setDefaultTimeout(4200)
    const jump = index => page.evaluate(index => window.film.position({index}),index)
    await page.evaluate(() => window.film.ready)
    expect(await page.locator('main > article').count()).toBe(cards.length)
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
        if (event.source === document.querySelector('iframe')?.contentWindow &&
            event.data?.type === 'sherlock-workbench-view' && event.data.state.values.some(([,v]) => v === '{"point":42}'))
          window.signals.push({remembered:true})
      })
    })
    await jump(2)
    const signals = () => page.evaluate(() => window.signals)
    await expect.poll(signals,{timeout:5000}).toContainEqual({ready:true,bridge:'undefined'})
    await page.locator('iframe').evaluate(frame => {
      const rect = frame.getBoundingClientRect()
      frame.dispatchEvent(new MouseEvent('click',{clientX:rect.x+rect.width/2,clientY:rect.y+30}))
    })
    await expect.poll(signals).toContainEqual({answer:42})
    await expect.poll(signals).toContainEqual({remembered:true})
    await jump(3)
    await page.locator('[data-calendar-tool]').waitFor()
    expect(await page.locator('[data-calendar-add]').isVisible()).toBe(false)
    await jump(4)
    const annual = page.locator('[data-hws-period=annual]')
    await annual.click()
    await expect.poll(()=>annual.getAttribute('aria-pressed')).toBe('true')
    await jump(5)
    const week = page.getByRole('button',{name:'周K'})
    await week.click()
    await expect.poll(()=>week.getAttribute('aria-pressed')).toBe('true')
    const ma = page.locator('[data-indicator=MA]')
    await ma.click()
    expect(await ma.getAttribute('aria-pressed')).toBe('false')
    const select = page.getByLabel('切换行情标的')
    await select.click()
    expect((await page.evaluate(() => window.film.position())).menuOpen).toBe(true)
    expect((await page.evaluate(() => window.film.position({dismiss:true}))).menuOpen).toBe(false)
    expect(await select.inputValue()).toBe('SH:600000')
    await select.click()
    await page.getByRole('listbox').getByRole('option',{name:/600002/}).click()
    await expect.poll(()=>select.inputValue()).toBe('SH:600002')
    await jump(0)
    // Like the offscreen renderer's watch, remeasure once React has
    // restored the full height of the preceding table.
    await expect.poll(()=>page.evaluate(async () => {
      await window.film.position()
      return document.querySelectorAll('iframe').length
    })).toBe(0)
    await page.locator('.odyssey-native-chart svg').first().waitFor()
    await jump(2)
    await expect.poll(signals).toContainEqual({restored:42})
    await jump(4)
    await expect.poll(()=>annual.getAttribute('aria-pressed')).toBe('true')
    await jump(5)
    await expect.poll(()=>select.inputValue()).toBe('SH:600002')
    const originals = await page.evaluate(async () => Promise.all([4,5].map(i=>window.theater.request(i))))
    expect(originals).toEqual(cards.slice(4))
    expect(problems).toEqual([])
  } finally { await browser.close() }
},30000)

it('targets the controls inside a projected workbench map, including the event selector', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const html = execFileSync(process.execPath, ['--input-type=module','-e', `
    import {acceptArtifactOutput} from './packages/dsh-research-task-runtime/artifact-output.js'
    import {composeOutput} from './packages/dsh-research-task-runtime/workbench-composition.js'
    import {buildResearchHtmlPreview} from './packages/dsh-research-task-runtime/html-artifact.js'
    const quake = {
      version:1, type:'market', variant:'table', title:'地震地图', asOf:'2026-11-12',
      columns:['位置','震级','深度（km）','发生时间（UTC）','纬度（°）','经度（°）','事件编号','原始时间（UTC）'],
      rows:Array.from({length:10}, (_, i) => {
        const stamp='2026-11-12 0'+(9-i)+':00:00'
        return ['样本'+i,4.5+i/10,30+i*10,stamp,-60+10*i,-120+25*i,'demo'+i,stamp.replace(' ','T')+'Z']
      }),
      exploration:{version:1, fields:[{field:1,name:'震级',unit:''},{field:2,name:'深度',unit:'km'}],
        identity:6,detail:[3,4,5],eventTime:3,link:'原始事件',order:'high',windowEnd:'2026-11-12T10:00:00.000Z'},
      sources:[{label:'测试记录',url:'https://example.org/fixtures'}],
    }
    const saved=acceptArtifactOutput(JSON.stringify(quake))
    const result=composeOutput(saved,{rows:['map'],depthFilter:true,depthCeiling:70,depthExclusive:true,first:'composed'})
    const spec = JSON.parse(result)
    process.stdout.write(buildResearchHtmlPreview(spec.html, spec.title, 'dark', { workbench:true, projection:true, notoFont:'runtime' }))
  `], {encoding:'utf8',maxBuffer:8*1024*1024})
  const browser = await pw.chromium.launch({ executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({viewport:{width:1120,height:630}})
    // Keep the generated #preview sandbox. The fixture's extra wrapper is
    // same-origin so Playwright can consistently attach to the inner frame.
    await page.route('**/*', route => route.request().url() === 'http://localhost/'
      ? route.fulfill({contentType:'text/html; charset=utf-8',body:'<iframe width="1088" height="510"></iframe>'})
      : route.abort())
    await page.goto('http://localhost/')
    await page.locator('iframe').evaluate((el, code) => new Promise(resolve => {
      function ready(event) {
        if (event.source !== el.contentWindow || event.data?.type !== 'sherlock-interaction-ready') return
        window.removeEventListener('message',ready)
        el.contentWindow.postMessage({type:'sherlock-interaction-state',readOnly:false},'*')
        resolve()
      }
      window.addEventListener('message',ready)
      el.srcdoc = code
    }), html)
    page.setDefaultTimeout(4500)
    expect(await page.frameLocator('iframe').locator('#preview').getAttribute('sandbox')).toBe('allow-scripts')
    const content = page.frameLocator('iframe').frameLocator('#preview')
    const controls = content.locator('[data-reading-composition]')
    const button = name => controls.getByRole('button',{name,exact:true})
    const point = async (node,click=true) => {
      const xy = await node.evaluate(el => {
        const box = el.getBoundingClientRect()
        return {x:(box.left+box.width/2)/innerWidth, y:(box.top+box.height/2)/innerHeight}
      })
      await page.locator('iframe').evaluate((el,data) => el.contentWindow[0].postMessage(data,'*'),
        {type:'theater-pointer', ...xy, click})
    }
    const center = controls.locator('[data-key=earth-center]')
    await center.waitFor({timeout:4500})
    const current = await center.textContent()
    await point(center)
    await expect.poll(()=>center.textContent()).not.toBe(current)
    await point(button('原表'))
    const table = content.locator('table:visible').first()
    await table.waitFor({timeout:3500})
    const col = table.locator('th').nth(1)
    const first = table.locator('tbody tr').first()
    const original = await first.textContent()
    await point(col.locator('button'))
    await expect.poll(()=>col.getAttribute('aria-sort')).toBe('ascending')
    await point(col.locator('button'))
    await expect.poll(()=>col.getAttribute('aria-sort')).toBe('descending')
    await expect.poll(()=>first.textContent()).not.toBe(original)
    await point(button('震中分布'))
    await center.waitFor({timeout:3500})
    const mark = controls.locator('.earth-signal[aria-pressed=false]').first()
    const key = await mark.getAttribute('data-key')
    const tooltip = controls.locator('.earth-map .preview')
    await point(mark,false)
    await tooltip.waitFor()
    await page.locator('iframe').evaluate(el => el.contentWindow[0].postMessage({type:'theater-pointer',leave:true},'*'))
    await tooltip.waitFor({state:'hidden'})
    await point(mark)
    await expect.poll(()=>controls.locator('[data-key="'+key+'"]').getAttribute('aria-pressed')).toBe('true')
    const selector = controls.locator('select:visible').first()
    const list = content.locator('[role=listbox]')
    await point(selector)
    await list.waitFor()
    const choice = list.locator('[role=option][aria-selected=false]').nth(2)
    const label = await choice.textContent()
    await point(choice)
    await list.waitFor({state:'hidden'})
    await expect.poll(()=>selector.locator('option:checked').textContent()).toBe(label)
    await point(selector)
    await list.waitFor()
    await point(center)
    await list.waitFor({state:'hidden'})
    expect(await selector.locator('option:checked').textContent()).toBe(label)
    const shallow = controls.locator('.earth-filters button').nth(1)
    await point(shallow)
    await expect.poll(()=>controls.locator('.earth-signal').count()).toBe(4)
    await point(controls.locator('.earth-guide summary'))
    await controls.locator('.earth-guide[open]').waitFor()
  } finally { await browser.close() }
},25000)
