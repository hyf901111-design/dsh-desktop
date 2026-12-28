import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {it,expect} from 'vitest'
import {buildResearchHtmlPreview} from '../packages/dsh-research-task-runtime/html-artifact.js'
import {renderTimelineArtifact} from '../packages/dsh-research-task-runtime/timeline-artifact.js'
import {refineStoredTemplateHtml} from '../packages/dsh-research-task-runtime/stored-template-refinements.js'
import {timelineOrder} from '../packages/dsh-research-task-runtime/timeline-template-contract.js'
import {readTemplateModel} from '../packages/dsh-research-task-runtime/component-template-registry.js'
import {acceptArtifactOutput} from '../packages/dsh-research-task-runtime/artifact-output.js'
import {composeOutput,panelComposition} from '../packages/dsh-research-task-runtime/workbench-composition.js'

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
      await f.locator('body[data-research-kind],body[data-sherlock-market]').waitFor()
      await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage({
        type:'sherlock-component-context',shared:false,online:true,readOnly:false,userId:'local'
      },'*'))
      return f
    }
    await check({page,open})
  }finally{await browser.close()}
}

// Opt in with a completed GitHub workbench asking for latest pushes and
// Stars, Forks and open items side by side. Retain all rows and links.
const recent=process.env.EWORK_VERIFY_REPOSITORY_RECENCY
it.runIf(recent&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('keeps the newest push and aligned sortable repository counts linked to the same selection',async()=>{
 const {prompt,plan}=JSON.parse(readFileSync(recent,'utf8'))
 const [saved]=read(recent)
 const {data}=readTemplateModel(saved)
 const reading=panelComposition(plan.panels[0],prompt,plan.panels)
 expect(reading.rows).toEqual(['age: recent','matrix: 1=bar 2=dot 6=value | inspect'])
 const output=JSON.parse(composeOutput(acceptArtifactOutput(JSON.stringify(data)),reading))
 expect(readTemplateModel(output).data).toEqual(data)
 const {rows,rowLinks}=data
 const latest=rows.map((_,i)=>i).sort((a,b)=>Date.parse(rows[b][3])-Date.parse(rows[a][3]))
 await withBrowser(async({page,open})=>{
  for(const theme of ['light','dark']){
   const f=await open(output,theme)
   page.setDefaultTimeout(4400)
   // Initialize the client interaction channel in addition to the shared
   // component channel. Until this arrives the preview is read-only.
   await page.evaluate(()=>document.querySelector('iframe').contentWindow.postMessage({
    type:'sherlock-interaction-state',state:{events:{}},readOnly:false
   },'*'))
   const host=f.locator('[data-reading-composition]')
   const key=id=>host.locator('[data-key="'+id+'"]')
   const ids=selector=>host.locator(selector).evaluateAll(ns=>ns.map(n=>n.dataset.key))
   await key('age-recent').waitFor({timeout:5000})
   expect(await key('age-recent').getAttribute('aria-pressed')).toBe('true')
   expect(await ids('.activity-line')).toEqual(latest.map(i=>'push-'+i))
   for(const width of [832,680,677,538,478,461,382,354,270,205]){
    await page.setViewportSize({width,height:790})
    const lines=await host.locator('.activity-rows').evaluate(async group=>{
     for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
     const rect=e=>e.getBoundingClientRect()
     return Array.from(group.querySelectorAll('button.activity-line'),row=>{
      const stats=row.querySelector('.push-counts')
      const cells=Array.from(stats.children)
      const cols=group.querySelector('.push-columns .push-counts')
      const time=row.querySelector('time')
      return {
       timestamp:time.dateTime,values:cells.map(c=>c.lastChild.data),labels:cells.map(c=>c.title),
       fits:[group,row,stats,...cells].every(n=>n.scrollWidth<=n.clientWidth+1),
       aligned:cols.offsetWidth?cells.every((c,i)=>Math.abs(rect(c).right-rect(cols.children[i]).right)<1):
        rect(stats).top>=rect(time).bottom&&cells.every(c=>c.firstChild.offsetHeight>0)
      }
     })
    })
    expect(lines,theme+' '+width).toEqual(latest.map(i=>({
     timestamp:rows[i][3].replace(' ','T'),fits:true,aligned:true,
     values:[1,2,6].map(field=>rows[i][field].toLocaleString('en-US')),
     labels:[1,2,6].map(field=>data.columns[field])
    })))
   }
   await page.setViewportSize({width:740,height:790})
   await key('push-'+latest[1]).click()
   await key('angle-matrix').click()
   await key('item-'+latest[1]).waitFor()
   const chosen=async i=>{
    expect(await key('item-'+i).getAttribute('aria-pressed')).toBe('true')
    expect(await host.locator('.point-picker>span').textContent()).toBe(rows[i][0])
    expect(await host.locator('a[slot]').getAttribute('href')).toBe(rowLinks[i])
   }
   await chosen(latest[1])
   for(const width of [832,704,612,416,374,320,254,205]){
    await page.setViewportSize({width,height:790})
    const issues=await host.locator('.project-columns').evaluate(async group=>{
     for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
     const bad=[]
     const rect=e=>e.getBoundingClientRect()
     const headers=Array.from(group.querySelectorAll('.field-head button'),e=>rect(e.firstElementChild))
     if(group.scrollWidth>group.clientWidth+1)bad.push('overflow')
     for(const row of group.querySelectorAll('button.field-row')){
      if(row.scrollWidth>row.clientWidth+1)bad.push('wide row')
      for(const [i,cell] of Array.from(row.querySelectorAll('.field-value')).entries()){
       const number=rect(cell.querySelector('b'))
       const meter=cell.querySelector('.field-meter')
       if(meter&&number.bottom>rect(meter).top-(cell.classList.contains('dot')?2:0))bad.push('covered value')
       if(Math.abs(headers[i].right-number.right)>1)bad.push('column '+i)
       if(rect(cell.querySelector('.field-short')).height>0)bad.push('repeated label')
      }
     }
     const detail=group.closest('.band').querySelector('.inspect-slot')
     const css=getComputedStyle(detail)
     if(rect(detail).left>rect(group).right?parseFloat(css.borderLeftWidth)<1:parseFloat(css.borderTopWidth)<1)bad.push('separator')
     return bad
    })
    expect(issues,theme+' '+width).toEqual([])
   }
   for(const col of [2,6,1]){
    for(const direction of [-1,1]){
     await key('sort-'+col).click()
     const order=rows.map((_,i)=>i).sort((a,b)=>direction*(rows[a][col]-rows[b][col]))
     expect(await ids('.field-row')).toEqual(order.map(i=>'item-'+i))
     await key('item-'+order[0]).click()
     await key('select-record-next').click()
     await chosen(order[1])
     await key('select-record-prev').click()
     await chosen(order[0])
    }
   }
  }
 })
},60000)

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

run('pans a wide record view around the pinned id and move controls without losing a source link',async()=>{
  await withBrowser(async({page,open})=>{
    const output=read(local).find(o=>o.html.includes('class="dv-actions"'))
    const f=await open(output,'dark')
    const pane=f.locator('.dv-table-wrap'),control=f.locator('[data-record-columns]')
    const buttons=control.locator('button'),previous=buttons.first(),next=buttons.last()
    const action=f.locator('tbody td.dv-actions').first()
    const link=f.locator('tbody td a[href^="https://github.com/"]').first()
    await link.waitFor()
    const source=await link.getAttribute('href')
    const left=()=>pane.evaluate(el=>el.scrollLeft)
    for(const width of [348,720]){
      await page.setViewportSize({width,height:760})
      await control.waitFor()
      expect(await buttons.count()).toBe(2)
      const styles=await action.evaluate(el=>{
        const style=getComputedStyle(el)
        return [style.position,style.backgroundColor,style.boxShadow]
      })
      expect(styles[0]).toBe('sticky')
      expect(styles[1]).toMatch(/^rgb\(/)
      expect(styles[2]).toContain('inset')
      for(const [button,direction] of [[next,1],[previous,-1]]){
        let steps=0
        while(await button.isEnabled()&&steps++<24){
          const before=await left()
          await button.click()
          await expect.poll(async()=>direction*((await left())-before)).toBeGreaterThan(0)
        }
        expect(steps).toBeGreaterThan(0)
        expect(steps).toBeLessThan(24)
        if(direction>0){
          expect(await pane.evaluate(el=>el.scrollWidth-el.clientWidth-el.scrollLeft)).toBeLessThan(2)
        }else expect(await left()).toBeLessThan(2)
      }
      // Native tab focus should scroll the target out from behind fixed cells.
      await link.focus()
      const area=await link.boundingBox(),key=await f.locator('tbody td.dv-identity').first().boundingBox()
      const actions=await action.boundingBox()
      expect(area.x).toBeGreaterThanOrEqual(key.x+key.width-1)
      if(width>=720)expect(area.x+area.width).toBeLessThanOrEqual(actions.x+1)
      expect(await link.getAttribute('href')).toBe(source)
      await f.locator('[data-view-sort="id"]').focus()
      await pane.evaluate(el=>{el.scrollLeft=0})
      await expect.poll(()=>previous.isDisabled()).toBe(true)
    }
    await page.setViewportSize({width:1900,height:760})
    await control.waitFor({state:'hidden',timeout:2000})
    expect(await pane.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2)
  })
},30000)

run('keeps values whole between fixed controls and navigates measured column groups without losing manual widths',async()=>{
  await withBrowser(async({page,open})=>{
    const output=read(local).find(o=>o.html.includes('class="dv-actions"'))
    const spec=JSON.parse(output.html.match(/<script id="dataset-view-source"[^>]*>([^<]+)/u)[1])
    const data=spec.dataset.records
    expect(data.length).toBeGreaterThan(1)
    for(const theme of ['dark','light']){
      await page.setViewportSize({width:416,height:760})
      const f=await open(output,theme)
      const table=f.locator('.dv-records'),selector=f.locator('[data-record-page-picker]')
      await selector.waitFor()
      const column=f.locator('[data-view-sort="stars"]')
      const check=async()=>table.evaluate(t=>{
        const heads=Array.from(t.tHead.rows[0].cells),pane=t.parentElement.getBoundingClientRect()
        const pinned=t.hasAttribute('data-fixed-record-rank')
        const left=pinned?heads[1].getBoundingClientRect().right:pane.left
        const right=heads.at(-1).getBoundingClientRect().left
        const visible=[]
        const defects=[]
        for(const [i,cell] of heads.entries()){
          const rect=cell.getBoundingClientRect()
          if(i===heads.length-1||pinned&&i<=1)continue
          if(Math.min(rect.right,right)-Math.max(rect.left,left)<2)continue
          visible.push(i)
          if(rect.left<left-1||rect.right>right+1)defects.push([i,'covered'])
          for(const row of t.tBodies[0].rows){
            const c=row.cells[i]
            if(c.scrollWidth>c.clientWidth+1)defects.push([i,'overflow'])
          }
        }
        if(pinned)for(const row of [t.tHead.rows[0],t.tBodies[0].rows[0]])for(const i of [0,1,heads.length-1]){
          const c=row.cells[i],r=c.getBoundingClientRect()
          if(!c.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))defects.push([i,'layer'])
          if(!getComputedStyle(c).backgroundColor.startsWith('rgb('))defects.push([i,'translucent'])
        }
        return {defects,visible,count:heads.length-(pinned?3:1)}
      })
      await expect.poll(async()=>(await check()).visible.includes(3)).toBe(true)
      const values=await table.locator('tbody tr').evaluateAll(rows=>rows.map(r=>[r.dataset.recordId,r.cells[3].textContent]))
      for(const [id,value] of values)expect(value).toContain(String(data.find(r=>r.id===id).stars))
      const pages=await selector.locator('option').count()
      const seen=new Set()
      for(let i=pages-1;i>=0;i--){
        await selector.selectOption({index:i})
        await expect.poll(async()=>selector.evaluate(s=>s.parentElement.getAttribute('data-record-page-label'))).toBe((i+1)+' / '+pages)
        const {visible,defects}=await check()
        expect(defects).toEqual([])
        for(const key of visible)seen.add(key)
      }
      expect(seen.size).toBe((await check()).count)
      await column.click()
      await expect.poll(()=>column.evaluate(c=>c.parentElement.getAttribute('aria-sort'))).toBe('ascending')
      const handle=f.locator('th [data-workbench-column-resize="3"]')
      const before=Number(await handle.getAttribute('aria-valuenow'))
      await handle.press('ArrowRight')
      await expect.poll(()=>handle.getAttribute('aria-valuenow')).toBe(String(before+10))
      await selector.waitFor({state:'hidden'})
      await handle.press('Home')
      await selector.waitFor()
      expect((await check()).defects).toEqual([])
    }
  })
},45000)

// Two different records layouts captured from GitHub, one with manually
// ordered priorities and local clock values, the other with UTC instants.
const records=process.env.EWORK_VERIFY_REPOSITORY_RECORDS
it.runIf(records&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('groups repository units and timestamps, retaining each source and the original signed cells',async()=>{
  await withBrowser(async({page,open})=>{
    for(const file of JSON.parse(records)){
      const output=read(file).find(o=>o.html?.includes('data-view-sort="stars"')&&o.html.includes('class="dv-records"'))
      const original=output.html.match(/<script id="dataset-view-source"[^>]*>([^<]+)/u)[1]
      const {dataset,view}=JSON.parse(original)
      const rows=dataset.records
      const stamp=dataset.fields.find(f=>/^最后推送/u.test(f.label)).key
      const f=await open(output,view.reorder?'light':'dark')
      const table=f.locator('.dv-records'),search=f.locator('.dv-search:enabled')
      await search.waitFor()
      expect(await table.locator('[data-record-stamp]').count()).toBe(rows.length)
      const header=table.locator('[data-view-sort="openIssues"]')
      expect(await header.innerText()).toMatch(/含\s*PR/u)
      const snapshot=async()=>table.evaluate(t=>[...t.tBodies[0].rows].map(row=>{
        const link=row.querySelector('[data-record-source]')
        const time=row.querySelector('time[data-record-stamp]')
        return {id:row.dataset.recordId,href:link?.getAttribute('href'),original:link?.textContent,
          title:link?.title,time:time?.textContent,raw:time?.getAttribute('datetime'),
          units:[...row.querySelectorAll('[data-record-unit]')].map(x=>x.textContent.trim())}
      }))
      const check=async()=>{
        const rendered=await snapshot()
        expect(rendered).toHaveLength(rows.length)
        for(const s of rendered){
          const row=rows.find(r=>r.id===s.id)
          expect([s.href,s.original,s.title]).toEqual([row.url,row.url,row.url])
          expect([s.time,s.raw]).toEqual([row[stamp],row[stamp]])
          for(const key of ['stars','forks','openIssues'])
            expect(s.units).toContain(dataset.fields.find(f=>f.key===key).unit)
        }
      }
      await check()
      if(!view.reorder){
        expect(await f.locator('[data-record-tools] [data-view-search]').count()).toBe(1)
        expect(await f.locator('.dv-meta').first().innerText()).toContain('UTC')
      }
      for(const width of [832,416,296,205,190]){
        await page.setViewportSize({width,height:760})
        await expect.poll(()=>page.evaluate(()=>window.latestSize?.width)).toBe(width)
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
        const metrics=await table.evaluate(t=>{
          const controls=[...document.querySelectorAll('.dv-shell :is(input,button,output,select)')].filter(e=>e.offsetWidth&&!e.closest('table'))
          return {wide:document.documentElement.scrollWidth>innerWidth+1,
            control:controls.some(el=>el.getBoundingClientRect().right>innerWidth+1),
            cells:[...t.rows].some(r=>[...r.cells].some(c=>c.scrollWidth>c.clientWidth+1)),
            brokenTime:[...t.querySelectorAll('[data-record-stamp]')].some(el=>el.offsetHeight>36)}
        })
        expect(metrics,String(width)).toEqual({wide:false,control:false,cells:false,brokenTime:false})
      }
      await page.setViewportSize({width:832,height:760})
      await search.fill(rows[0].name)
      await expect.poll(()=>table.locator('tbody tr').count()).toBe(1)
      await search.fill('')
      await expect.poll(()=>table.locator('tbody tr').count()).toBe(rows.length)
      await table.locator('[data-view-sort="stars"]').click()
      await check()
      const link=table.locator('[data-record-source]').first()
      await link.focus()
      const href=await link.getAttribute('href')
      await page.evaluate(()=>addEventListener('message',e=>{
        if(e.source===document.querySelector('iframe').contentWindow&&e.data?.type==='sherlock-source-request')window.sourceRequest=e.data.url
      }))
      await link.press('Enter')
      await expect.poll(()=>page.evaluate(()=>window.sourceRequest)).toBe(href)
      expect(await table.locator('tr[aria-selected=true]').count()).toBe(0)
      expect(await f.locator('#dataset-view-source').textContent()).toBe(original)
    }
  })
},45000)

// Two saved reports have a security code between the issuer and period.
// The identifier alone cannot distinguish two years for the same issuer.
const fullAmounts=process.env.EWORK_VERIFY_ANNUAL_DATASET
it.runIf(fullAmounts&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('groups large monetary amounts without losing the issuer, exact digits or user-selected page',async()=>{
  const output=read(fullAmounts).find(o=>o.html?.includes('class="dv-records"')&&o.html.includes('data-view-sort="revenue"'))
  const original=output.html.match(/<script id="dataset-view-source"[^>]*>([^<]+)/u)[1]
  const {dataset,view}=JSON.parse(original)
  const [issuer,code,period,revenue,profit]=view.sections[0].fields
  const rows=dataset.records
  expect(new Set(rows.map(r=>String(r[revenue]).split('.')[1]?.length)).size).toBeGreaterThan(1)
  await withBrowser(async({page,open})=>{
    await page.setViewportSize({width:354,height:760})
    const f=await open(output,'light'),table=f.locator('.dv-records'),picker=f.locator('[data-record-page-picker]')
    const columns=()=>table.evaluate(t=>{
      const pane=t.parentElement.getBoundingClientRect()
      const heads=[...t.tHead.rows[0].cells]
      const left=heads.filter(h=>h.hasAttribute('data-fixed-record-key')).reduce((n,h)=>n+h.offsetWidth,0)
      return heads.filter(h=>{
        const b=h.getBoundingClientRect()
        return h.offsetWidth && (h.hasAttribute('data-fixed-record-key')||b.left>=pane.left+left-1&&b.right<=pane.right+1)
      }).map(h=>h.querySelector('[data-view-sort]').dataset.viewSort)
    })
    await expect.poll(columns).toEqual([issuer,revenue,profit])
    const measured=await table.locator('tbody tr').evaluateAll(items=>items.map(tr=>{
      const cells=[...tr.querySelectorAll('[data-record-amount]')]
      return {id:tr.dataset.recordId,period:tr.querySelector('[data-record-peer]').dataset.recordPeer,
        values:cells.map(s=>s.textContent),aligned:cells.map(s=>s.querySelector('[data-record-decimal]').getBoundingClientRect().left),
        gap:cells[1].getBoundingClientRect().left-cells[0].getBoundingClientRect().right}
    }))
    expect(measured).toHaveLength(rows.length)
    for(const sample of measured){
      const source=rows.find(r=>r.id===sample.id)
      expect(sample.period).toBe(source[period])
      expect(sample.values).toEqual([String(source[revenue]),String(source[profit])])
      expect(sample.aligned).toEqual(measured[0].aligned)
      expect(sample.gap).toBeGreaterThanOrEqual(9)
    }
    await table.locator('[data-view-sort="'+revenue+'"]').click()
    await expect.poll(()=>table.locator('tbody tr').evaluateAll(nodes=>nodes.map(n=>n.dataset.recordId)))
      .toEqual([...rows].sort((a,b)=>a[revenue]-b[revenue]).map(r=>r.id))
    await picker.selectOption({index:0})
    await expect.poll(columns).toEqual([issuer,code,period])
    await page.setViewportSize({width:358,height:760})
    await expect.poll(columns).toEqual([issuer,code,period])
    const search=f.locator('[data-view-search]')
    await search.fill(String(rows[0][revenue]))
    await expect.poll(()=>table.locator('tbody tr').count()).toBe(1)
    expect(await table.locator('tbody tr').getAttribute('data-record-id')).toBe(rows[0].id)
    expect(await f.locator('#dataset-view-source').textContent()).toBe(original)
    await page.setViewportSize({width:205,height:760})
    const narrow=await open(output,'dark')
    await expect.poll(columns).toEqual([issuer,revenue])
    const issues=await narrow.locator('tbody tr').evaluateAll(items=>items.filter(tr=>{
      const a=tr.querySelector('[data-record-amount]'),peer=tr.querySelector('td[data-record-peer]')
      return !peer||tr.offsetHeight>47||a.parentElement.scrollWidth>a.parentElement.clientWidth+1
    }).map(tr=>tr.dataset.recordId))
    expect(issues).toEqual([])
  })
},30000)

const annualContext=process.env.EWORK_VERIFY_ANNUAL_CONTEXT
it.runIf(annualContext&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('retains the issuer and the correct period while paging and sorting full precision results',async()=>{
  await withBrowser(async({page,open})=>{
    for(const file of JSON.parse(annualContext)){
      const output=read(file).find(o=>o.html?.includes('class="dv-records"')&&/data-view-sort="revenue(?:Yi)?"/u.test(o.html))
      const original=output.html.match(/<script id="dataset-view-source"[^>]*>([^<]+)/u)[1]
      const {dataset,view}=JSON.parse(original)
      const [issuer,code,period]=view.sections[0].fields
      const values=new Map(dataset.records.map(r=>[r.id,String(r[period])]))
      expect(new Set(values.values()).size).toBeGreaterThan(1)
      expect(new Set(dataset.records.map(r=>r[issuer])).size).toBeGreaterThan(1)
      await page.setViewportSize({width:416,height:760})
      const f=await open(output,period==='period'?'dark':'light'),table=f.locator('table.dv-records')
      const picker=f.locator('[data-record-page-picker]')
      const fixed=table.locator('thead [data-fixed-record-key] [data-view-sort]')
      const prefix=()=>fixed.evaluateAll(nodes=>nodes.map(n=>n.dataset.viewSort))
      await picker.waitFor()
      await expect.poll(prefix).toEqual([issuer,code,period])
      await page.setViewportSize({width:328,height:760})
      await expect.poll(prefix).toEqual([issuer])
      const pages=await picker.locator('option').count()
      expect(pages).toBeGreaterThan(1)
      const check=async()=>{
        await expect.poll(()=>table.evaluate(t=>t.hasAttribute('data-peer-needed'))).toBe(true)
        const pairs=await table.locator('tbody tr').evaluateAll(nodes=>nodes.map(r=>[
          r.dataset.recordId,r.cells[1].dataset.recordPeer,getComputedStyle(r.cells[1],'::after').content
        ]))
        expect(pairs).toHaveLength(values.size)
        for(const [id,peer,value]of pairs){
          expect(peer).toBe(values.get(id))
          expect(value).toBe(JSON.stringify(peer))
        }
      }
      for(let i=1;i<pages;i++){
        await picker.selectOption({index:i})
        await check()
        const split=await table.locator('tbody td.dv-number').evaluateAll(cells=>cells.filter(c=>{
          if(!c.offsetWidth)return false
          const group=c.querySelector('[data-record-amount]')
          if(group)return group.offsetHeight>24||c.scrollWidth>c.clientWidth+1
          if(c.firstChild?.nodeType!==3)return false
          const range=document.createRange()
          range.selectNodeContents(c.firstChild)
          return range.getClientRects().length>1||c.scrollWidth>c.clientWidth+1
        }).map(c=>c.textContent))
        expect(split).toEqual([])
      }
      await table.locator('[data-view-sort="'+issuer+'"]').click()
      await picker.selectOption({index:1})
      await check()
      await picker.selectOption({index:0})
      await expect.poll(()=>table.evaluate(t=>t.hasAttribute('data-peer-needed'))).toBe(false)
      const handle=table.locator('[data-workbench-column-resize="1"]')
      await handle.press('ArrowRight')
      expect(await table.locator('[data-record-peer]').count()).toBe(0)
      await handle.press('Home')
      await expect.poll(prefix).toEqual([issuer])
      await picker.selectOption({index:1})
      await check()
      expect(await f.locator('#dataset-view-source').textContent()).toBe(original)
    }
  })
},45000)

const plain=process.env.EWORK_VERIFY_ANNUAL_COLUMNS
it.runIf(plain&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('paginates a non-reorderable annual table by whole fields and regroups the current rows',async()=>{
  const output=read(plain).find(o=>o.html?.includes('class="dv-records"')&&o.html.includes('data-view-filter="reportYear"'))
  const spec=JSON.parse(output.html.match(/<script id="dataset-view-source"[^>]*>([^<]+)/u)[1])
  const rows=spec.dataset.records
  expect(spec.view.reorder).toBeFalsy()
  expect(new Set(rows.map(row=>row.company)).size).toBeGreaterThan(1)
  await withBrowser(async({page,open})=>{
    await page.setViewportSize({width:356,height:760})
    const f=await open(output,'light'),table=f.locator('.dv-records')
    const picker=f.locator('[data-record-page-picker]')
    await picker.waitFor()
    const fixed=table.locator('thead [data-fixed-record-key]')
    expect(await fixed.locator('[data-view-sort]').evaluateAll(nodes=>nodes.map(n=>n.dataset.viewSort))).toEqual(['reportYear','company'])
    const matches=async()=>{
      const groups=await table.locator('tbody tr').evaluateAll(nodes=>nodes.map(n=>[n.dataset.recordId,n.hasAttribute('data-record-break')]))
      const company=new Map(rows.map(row=>[row.id,row.company]))
      for(const [i,[id,split]] of groups.entries()){
        expect(company.has(id)).toBe(true)
        expect(split).toBe(i>0&&company.get(groups[i-1][0])!==company.get(id))
      }
    }
    await matches()
    const visible=new Set()
    const count=await picker.locator('option').count()
    for(let k=0;k<count;k++){
      await picker.selectOption({index:k})
      await expect.poll(()=>table.evaluate((t)=>{
        const bounds=t.parentElement.getBoundingClientRect()
        const fixed=Array.from(t.tHead.querySelectorAll('[data-fixed-record-key]'))
        const left=fixed.at(-1).getBoundingClientRect().right
        const scroll=t.parentElement.scrollLeft
        const page=Math.round(scroll/(bounds.right-left))
        const gate=Array.from(t.tHead.rows[0].cells).every(h=>{
          const b=h.getBoundingClientRect()
          return h.hasAttribute('data-fixed-record-key')||b.right<=left+1||b.left>=bounds.right-1||
            b.left>=left-1&&b.right<=bounds.right+1
        })
        return gate?page:-1
      })).toBe(k)
      const fields=await table.evaluate(t=>{
        const right=t.parentElement.getBoundingClientRect().right
        const left=t.tHead.querySelectorAll('[data-fixed-record-key]')[1].getBoundingClientRect().right
        return Array.from(t.tHead.rows[0].cells).filter(h=>{
          const b=h.getBoundingClientRect()
          return h.hasAttribute('data-fixed-record-key')||b.left>=left-1&&b.right<=right+1
        }).map(h=>h.querySelector('button').dataset.viewSort)
      })
      fields.forEach(name=>visible.add(name))
    }
    expect([...visible]).toEqual(spec.view.sections[0].fields)
    expect(await picker.locator('option').last().textContent()).toContain('报告期')
    await f.locator('[data-toggle-record-key]').click()
    await expect.poll(()=>table.locator('tbody td.dv-identity').first().isVisible()).toBe(true)
    await f.locator('[data-toggle-record-key]').click()
    await f.locator('[data-view-filter="company"]').selectOption({index:1})
    await expect.poll(()=>table.locator('tbody tr').count()).toBeLessThan(rows.length)
    expect(await table.locator('tr[data-record-break]').count()).toBe(0)
    expect(await table.locator('tbody tr').count()).toBeGreaterThan(1)
    await f.locator('[data-view-filter="company"]').selectOption({index:0})
    await expect.poll(()=>table.locator('tbody tr').count()).toBe(rows.length)
    await matches()
    const row=table.locator('tbody tr').nth(1)
    await row.focus()
    await row.press('Enter')
    await f.locator('.dv-detail dl').waitFor()
    expect(await f.locator('.dv-detail h3').textContent()).toContain(rows[1].id)
    const meta=f.locator('.dv-shell>.dv-meta')
    expect(await meta.getAttribute('title')).toBe(spec.dataset.asOf)
    expect(await meta.innerText()).not.toContain('annDate')
    const disclosure=spec.dataset.fields.find(x=>x.key==='annDate').label
    expect(await meta.locator('[title="annDate"]').getAttribute('data-record-field')).toBe(disclosure)
    expect((await meta.innerText()).split(disclosure)).toHaveLength(2)
    expect(await meta.innerText()).toContain('明细')
    const dates=spec.dataset.asOf.match(/\d{4}-\d\d-\d\d/g)
    expect(await meta.locator('time').allTextContents()).toEqual(dates)
    expect(await meta.locator('time').evaluateAll(nodes=>nodes.every(node=>node.getClientRects().length===1))).toBe(true)
    // Frozen cells should look selected even after paging to the right.
    for (const index of [0,count-1]) {
      await picker.selectOption({index})
      const colors=await row.evaluate(r=>[...r.cells].filter(c=>c.offsetWidth).map(c=>getComputedStyle(c).backgroundColor))
      expect(new Set(colors).size).toBe(1)
      expect(colors[0]).not.toBe(await row.evaluate(r=>getComputedStyle(r.previousElementSibling.cells[1]).backgroundColor))
    }
    const detail=f.locator('.dv-detail')
    expect(await detail.locator('h3').textContent()).toContain(rows[1].company)
    expect(await detail.locator('dd').count()).toBe(spec.view.details.length)
    expect(await detail.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true)
  })
},45000)

it.runIf(process.env.EWORK_VERIFY_REORDER_ANNUAL&&process.env.SHERLOCK_TEST_PLAYWRIGHT)('folds only exactly repeated year IDs and keeps both annual filters together at small widths',async()=>{
  const outputs=read(process.env.EWORK_VERIFY_REORDER_ANNUAL)
  const annual=outputs.filter(o=>o.html?.includes('class="dv-actions"'))
  expect(annual).toHaveLength(2)
  await withBrowser(async({page,open})=>{
    await page.setViewportSize({width:416,height:760})
    for(const output of annual){
      const spec=JSON.parse(output.html.match(/<script id="dataset-view-source"[^>]*>([^<]+)/u)[1])
      const f=await open(output,'dark')
      const search=f.locator('.dv-search:enabled'),table=f.locator('.dv-records')
      await search.waitFor()
      const year=table.locator('tbody tr').first().locator('td').nth(2)
      const key=f.locator('[data-toggle-record-key]'),id=table.locator('tbody td.dv-identity').first()
      if(spec.dataset.records.every(r=>r.id===r.year)){
        await key.waitFor()
        expect(await id.isVisible()).toBe(false)
        const measure=table.locator('tbody tr').first().locator('td').nth(3)
        const box=await measure.boundingBox(),edge=await table.locator('tbody td.dv-actions').first().boundingBox()
        expect(box.x+box.width).toBeLessThanOrEqual(edge.x+1)
        expect(await year.innerText()).toBe(spec.dataset.records[0].year)
        const field=spec.view.sections[0].fields[1]
        const unit=spec.dataset.fields.find(f=>f.key===field).unit
        const label=await table.locator('th').nth(3).innerText()
        expect(label.split(unit)).toHaveLength(2)
        const original=spec.dataset.records[0][field]
        expect(await measure.getAttribute('title')).toBe(String(original)+' '+unit)
        expect(await measure.textContent()).toBe(String(original)+' '+unit)
        expect(await measure.evaluate(c=>c.firstChild.nodeValue)).toBe(String(original))
        await key.click()
        await id.waitFor()
        expect(await id.innerText()).toBe(await year.innerText())
        await key.click()
        await id.waitFor({state:'hidden'})
        expect(await table.locator('tbody tr').count()).toBe(spec.dataset.records.length)
      }else{
        expect(await key.count()).toBe(0)
        expect(await id.isVisible()).toBe(true)
        const order=await f.locator('.dv-toolbar select').evaluateAll(items=>items.map(el=>{
          const {x,y}=el.getBoundingClientRect();return [el.dataset.viewFilter,x,y]
        }))
        expect(order).toHaveLength(2)
        expect(Math.abs(order[0][2]-order[1][2])).toBeLessThan(1)
        expect(order.find(r=>r[0]==='year')[1]).toBeGreaterThan(order.find(r=>r[0]!=='year')[1])
        // Narrow reordering retains the original ID at the opposite edge.
        for(const width of [274,320,352,356]){
          await page.setViewportSize({width,height:760})
          await expect.poll(()=>table.evaluate(t=>t.hasAttribute('data-fixed-record-rank'))).toBe(true)
          await expect.poll(()=>table.locator('thead button').evaluateAll(nodes=>nodes.every(b=>b.scrollWidth<=b.clientWidth+1))).toBe(true)
          const picker=f.locator('[data-record-page-picker]')
          await picker.selectOption({index:(await picker.locator('option').count())-1})
          await expect.poll(()=>table.evaluate(t=>t.parentElement.scrollLeft>0)).toBe(true)
          expect(await id.evaluate(c=>{
            const rank=c.previousElementSibling,actions=c.parentElement.lastElementChild
            return Math.abs(c.getBoundingClientRect().left-rank.getBoundingClientRect().right)<1&&
              actions.getBoundingClientRect().left-c.getBoundingClientRect().right>70
          })).toBe(true)
        }
        await page.setViewportSize({width:416,height:760})
      }
    }
  })
},30000)
