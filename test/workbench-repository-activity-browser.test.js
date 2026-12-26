import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {it,expect} from 'vitest'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'
import {renderTimelineArtifact} from '../packages/dsh-research-task-runtime/timeline-artifact.js'
import {refineStoredTemplateHtml} from '../packages/dsh-research-task-runtime/stored-template-refinements.js'
import {timelineOrder} from '../packages/dsh-research-task-runtime/timeline-template-contract.js'

// Saved GitHub API snapshots with local wall times and UTC instants.
const local=process.env.EWORK_VERIFY_REPOSITORY_ACTIVITY
const utc=process.env.EWORK_VERIFY_REPOSITORY_UTC
const read=file=>{
  const {plan,cards}=JSON.parse(readFileSync(file,'utf8'))
  expect(plan.dataMode).not.toBe('simulated')
  return cards.filter(c=>c.status==='completed').map(c=>c.output)
}
const run=it.runIf(local&&utc&&process.env.SHERLOCK_TEST_PLAYWRIGHT)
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
      await f.locator('body[data-research-kind]').waitFor()
      await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage({
        type:'sherlock-component-context',shared:false,online:true,readOnly:false,userId:'local'
      },'*'))
      return f
    }
    await check({page,open})
  }finally{await browser.close()}
}

run('restores source times and measures the separated event rail, details and notes',async()=>{
  await withBrowser(async({page,open})=>{
    for(const file of [local,utc]){
      const output=read(file).find(o=>o.html.includes('data-sherlock-template="timeline"'))
      const {data}=JSON.parse(output.html.match(/<script id="sherlock-template-data" type="application\/json">([^<]+)<\/script>/)[1])
      const restored=refineStoredTemplateHtml(output.html)
      expect(refineStoredTemplateHtml(restored)).toBe(restored)
      expect(timelineOrder(data).sortable).toBe(file===utc)
      expect(renderTimelineArtifact(data).html).not.toContain('>时间待定</time>')
      const f=await open(output,file===local?'dark':'light')
      const rows=f.locator('.activity-row')
      expect(await rows.count()).toBe(data.items.length)
      expect(await f.locator('.activity-heading').isVisible()).toBe(false)
      expect(await f.locator('#activity-latest').isVisible()).toBe(file===utc)
      const ordered=timelineOrder(data).items
      for(const [i,row] of ordered.entries()){
        expect(await rows.nth(i).getAttribute('data-event-id')).toBe(row.id)
        const stamp=await rows.nth(i).locator('time').textContent()
        expect(stamp).toContain(row.time.slice(0,10))
        expect(stamp).toContain(row.time.slice(11,16))
        if(file===utc)expect(stamp).toContain('Z')
      }
      const height=async()=>{
        await expect.poll(async()=>{
          const report=await page.evaluate(()=>window.latestSize)
          if(!report?.intrinsicMetrics)return false
          const body=await f.locator('body').boundingBox()
          return Math.abs(body.height-report.height)<=1
        }).toBe(true)
        return page.evaluate(()=>window.latestSize.height)
      }
      for(const width of [347,648]){
        await page.setViewportSize({width,height:760})
        const before=await height()
        expect(await f.locator('html').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0)
        const geometry=await rows.first().evaluate(node=>{
          const box=el=>el.getBoundingClientRect()
          const summary=node.querySelector('summary')
          return [
            box(node.nextElementSibling).top-box(node).bottom,
            box(summary).left-box(node.querySelector('time')).right,
            parseFloat(getComputedStyle(summary,'::before').left)-summary.clientWidth,
            parseFloat(getComputedStyle(node.querySelector('details'),'::after').height),
            parseFloat(getComputedStyle(document.querySelector('.activity-footer')).borderTopWidth)
          ]
        })
        expect(geometry[0]).toBeGreaterThan(12)
        expect(geometry[1]).toBeGreaterThanOrEqual(20)
        expect(geometry[2]).toBeGreaterThanOrEqual(-17)
        expect(geometry.slice(-2)).toEqual([1,1])
        const summary=rows.first().locator('summary')
        await summary.click()
        await rows.first().locator('details[open]').waitFor()
        expect(await height()).toBeGreaterThan(before)
        expect(await rows.first().locator('.activity-fields').textContent()).toContain(ordered[0].time)
        await summary.click()
        await rows.first().locator('details:not([open])').waitFor()
        expect(await height()).toBe(before)
      }
    }
  })
},30000)
