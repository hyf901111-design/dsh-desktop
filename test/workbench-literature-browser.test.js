import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {it,expect} from 'vitest'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'
// Load the user's complete Crossref responses including the 81 author credits.
const saved=process.env.EWORK_VERIFY_JOURNAL_TABLES
const read=file=>{
  const {plan,cards}=JSON.parse(readFileSync(file,'utf8'))
  expect(plan.dataMode).not.toBe('simulated')
  return cards.filter(c=>c.status==='completed').map(c=>c.output)
}
const run=it.runIf(saved&&process.env.SHERLOCK_TEST_PLAYWRIGHT)
async function withBrowser(check){
  const {chromium}=await import(/* @vite-ignore */pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT).href)
  const browser=await chromium.launch({headless:true,executablePath:process.env.SHERLOCK_TEST_CHROMIUM})
  try{
    const page=await browser.newPage({viewport:{width:540,height:760}})
    const open=async (output,theme)=>{
      const preview=buildResearchHtmlPreview(output.html,output.title,theme,{workbench:true,notoFont:'runtime'})
      await page.setContent('<style>body{margin:0}iframe{width:100%;height:600px;border:0}</style><iframe sandbox="allow-scripts"></iframe>')
      await page.evaluate(html=>{
        window.latestSize=null
        const frame=document.querySelector('iframe')
        window.onmessage=e=>{
          if(e.source===frame.contentWindow&&e.data?.type==='sherlock-workbench-content-size')window.latestSize=e.data
        }
        frame.srcdoc=html
      },preview)
      const f=page.frameLocator('iframe').frameLocator('iframe')
      await f.locator('body[data-sherlock-market]').waitFor()
      await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage({
        type:'sherlock-component-context',shared:false,online:true,readOnly:false,userId:'local'
      },'*'))
      await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage({
        type:'sherlock-interaction-state',readOnly:false,state:{events:{}}
      },'*'))
      return f
    }
    await check({page,open})
  }finally{await browser.close()}
}

const original=output=>JSON.parse(output.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/u)[1]).data
const settle=page=>page.waitForTimeout(230)
async function source(f){
  const tab=f.locator('[data-dated-reader="literature"]').getByRole('tab').last()
  if(await tab.count())await tab.click()
}

run('keeps credit groups and every long title searchable and readable at the original source',async()=>{
  await withBrowser(async({page,open})=>{
    for(const [index,theme] of [[1,'light'],[2,'dark']]){
      const output=read(saved)[index],data=original(output)
      expect(data.rows.length).toBe(index===1?81:13)
      const f=await open(output,theme)
      const pane=f.locator('.market-table-wrap'),records=pane.locator('tbody tr')
      await source(f)
      for(const width of [553,336,960,553]){
        await page.setViewportSize({width,height:820})
        await settle(page)
        const info=await pane.evaluate(el=>{
          const shown=[...el.querySelectorAll('tbody tr:not([hidden])')]
          const first=shown[0],last=first.lastElementChild.querySelector('a')
          return {wrap:el.hasAttribute('data-reader-sets')||el.scrollWidth<=el.clientWidth+2,
            rows:shown.length,max:Math.max(...shown.map(r=>r.offsetHeight)),
            title:first.querySelector('[data-reading-clip]').title,doi:last.href,breaks:shown.filter(r=>r.hasAttribute('data-reading-break')).length}
        })
        expect(info.wrap).toBe(true)
        expect(info.max).toBeLessThan(90)
        expect(info.title).toBe(data.rows[0][index===1?2:1])
        expect(info.doi).toBe(data.rows[0].at(-1))
        if(index===1){
          expect(info.rows).toBe(10)
          expect(info.breaks).toBe(3)
        }
      }
      const first=records.first()
      await first.focus()
      await first.press('Enter')
      await settle(page)
      const detail=f.locator('details[data-row-reader]')
      expect(await detail.evaluate(el=>el.open)).toBe(true)
      expect(await detail.locator('dd').allTextContents()).toEqual(data.rows[0].slice(1))
      const search=f.locator('.terminal-table-toolbar input')
      const last=data.rows.at(-1)
      await search.fill(last.at(-1))
      await settle(page)
      const shown=pane.locator('tbody tr:not([hidden])')
      expect(await shown.count()).toEqual(data.rows.filter(r=>r.at(-1)===last.at(-1)).length)
      expect(await shown.last().locator('td').allTextContents()).toEqual(last)
      await search.clear()
      if(index===1){
        const size=f.locator('.terminal-table-pagination select').first()
        await size.selectOption('20')
        await page.setViewportSize({width:394,height:820})
        await settle(page)
        expect(await size.inputValue()).toBe('20')
        expect(await shown.count()).toBe(20)
      }
      expect(await records.evaluateAll(all=>all.map(row=>[...row.cells].map(c=>c.textContent)))).toEqual(data.rows)
    }
  })
},35000)
