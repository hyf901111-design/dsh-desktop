import { expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { podiumPoint } from './digital-office-theater-point'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { officeFixture } from './digital-office-fixture'

const shell = `<!doctype html><html data-odyssey-theme="dark"><head>
<style>body{margin:0;background:#222;color:#eee;font:15px system-ui}
header{display:flex;height:50px;align-items:center;color-scheme:dark;--af-muted:#d0d0d0}
main{width:calc(100vw - 350px);height:762px;display:flex}
aside{width:330px;position:fixed;right:0;top:50px;height:762px}
.knowledge-panel-name{display:flex;align-items:center;padding:14px;border:0;border-radius:10px;background:#333;color:#ddd;font:inherit;width:100%}
.knowledge-pointer-drag-preview{position:fixed;left:0;top:0;pointer-events:none;z-index:2692;opacity:.65}
</style></head>
<body data-app-factory-chat-session="projection-scope"><header></header><main></main><aside id="odyssey-right-workspace-panel">
<section data-research-conversation-panel data-research-active="false" hidden></section>
<section data-knowledge-panel-host data-knowledge-panel-session="projection-scope"><h3>知识库</h3>
<div id="material" data-knowledge-file-id="e002215c-c038-4d08-9089-a319e1dd9074" draggable="true">
<button class="knowledge-panel-name"><span title="放映测试.pdf">放映测试.pdf</span></button></div></section></aside></body></html>`

const boot = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { mountKnowledgePointerDrag } from './src/preload/knowledge/pointer-drag'
import { openTheaterBook } from './src/preload/app-factory/theater-render'
const row = document.getElementById('material')
const file={ id:row.dataset.knowledgeFileId, label:row.querySelector('span').title }
row.ondragstart=e=>e.dataTransfer.setData('application/x-ework-knowledge-file',JSON.stringify(file))
row.querySelector('button').onclick=()=>row.dataset.previews=String(1+Number(row.dataset.previews||0))
row.onpointerdown=e=>row.dataset.captured=String(e.target.hasPointerCapture(e.pointerId))
mountKnowledgePointerDrag(document)
const item=(id,title,group,kind)=>({id,title,group,kind,updatedAt:Date.now()})
const sessions=[
  item('first','周一例会','笔记','notes'),item('second','展映安排','表格','spreadsheet'),
  item('third','映后交流','对话','conversation'),item('pending','准备中的会话','演示','presentation'),
  item('project','剧院使用说明','工作台','research'),item('digital','放映讨论','易方达小镇','digital-office')
]
const files=[item(file.id,file.label,'PDF','knowledge'),item('invalid','损坏图片.png','图片','knowledge')]
if (window.filmSource) files.push(item('film','剧院测试片.mp4','视频','knowledge'))
window.reads=[]
window.boardActions=[]
window.attach=({pages,pdf})=>{
let index = 0
const collection={
 async list(source){return {items:source==='sessions'?sessions:source==='knowledge'?files:[]}},
 async board(token, action){
   if(token!=='local')throw Error('unknown board')
   window.boardActions.push(action.type)
   if(action.type==='close')return
   if(action.type==='jump')index=action.index
   if(action.type==='scroll')index=action.delta>0?1:0
   const position={index,top:index/2,fraction:0.5}
   if(action.type==='watch'||action.type==='move')return {position}
   const c=document.createElement('canvas')
   c.width=720;c.height=405
   const g=c.getContext('2d')
   g.fillStyle=index?'#125f68':'#264b70';g.fillRect(0,0,720,405)
   g.fillStyle='#abcfe0'
   for(let n=0;n<5;n++)g.fillRect(70+n*120,300-(n+1)*40,80,(n+1)*40)
   const jpg=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg'))
   return {position,jpeg:new Uint8Array(await jpg.arrayBuffer())}
 },
 async read({id}){
   window.reads.push(id)
   if(id==='project')return {kind:'research',token:'local',count:2}
   if(id==='pending')await new Promise(resolve=>window.resume=resolve)
   if(id===file.id)return {kind:'pdf',name:file.label,bytes:new Uint8Array(pdf),...window.authoredNotes}
   if(id==='film')return {kind:'media',name:'剧院测试片.mp4',bytes:Uint8Array.from(atob(await window.filmSource()),c=>c.charCodeAt(0))}
   if(id==='invalid')return {kind:'media',name:'broken.png',bytes:new Uint8Array([1,2,3])}
   if(id==='second')return {kind:'document',blocks:[{label:'排片表',rows:Array.from({length:18},(_,r)=>
     Array.from({length:14},(_,c)=>r===0?'第 '+(c+1)+' 场':(c?'下午 '+(c+1)+' 点':'第 '+r+' 天')))}]}
   return {kind:'document',blocks:Array.from({length:32},(_,i)=>({label:'议题 '+(i+1),
    text:'观影前可以先选好座位。打开右侧的知识库，将文件拖至银幕，松开即可开始放映。'}))}
 }
}
window.app=mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
},{collection:()=>collection,open:openTheaterBook})
}
`

it('selects sessions, turns pages, and targets the projected screen from the knowledge panel in both views', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const client = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text' },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const f = officeFixture([], undefined, undefined, true)
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const tab = await browser.newPage({ viewport: { width: 1320, height: 922 }, reducedMotion: 'reduce' })
  const scene = tab.frameLocator('[data-digital-office="scene"]')
  const shots = async (s: string) => {
    if (process.env.OFFICE_SHOTS)
      await tab.screenshot({
        clip: { x: 0, y: 0, width: 1320, height: 812 },
        path: resolve(process.env.OFFICE_SHOTS, 'projection-' + s + '.png'),
      })
  }
  const errors: string[] = []
  tab.on('pageerror', (err: Error) => errors.push(err.message))
  tab.on('console', (m: any) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 180))
  })
  tab.setDefaultTimeout(9000)
  const media = scene.getByRole('button', { name: '选择放映内容', exact: true })
  const page = (n: number) => scene.locator('#cinema[data-page="' + n + '"]').waitFor()
  const pick = (name: string) => scene.locator('.projection-item').filter({ hasText: name }).click()
  const reads = () => tab.evaluate(() => (window as any).reads)
  // In Electron a coalesced first move may already be on the other side
  // of the iframe. No intermediate pointermove near the source is guaranteed.
  const sceneFrame = tab.locator('[data-digital-office="scene"]')
  const frameReceivesPointer = (x: number, y: number) =>
    sceneFrame.evaluate((el: Element, point: number[]) => document.elementFromPoint(point[0]!, point[1]!) === el, [x, y])
  const material = tab.locator('[data-knowledge-file-id]')
  const pressFile = async () => {
    const box = await material.boundingBox()
    await tab.mouse.move(box.x + 60, box.y + 18)
    await tab.mouse.down()
    return box
  }
  const drag = async (mode: 'miss' | 'inside' | 'overview') => {
    const box = await pressFile()
    await tab.mouse.move(box.x + 20, box.y + 30, { steps: 6 })
    const label = tab.locator('[data-theater-drop] span')
    await label.waitFor()
    const target = await label.boundingBox()
    if (mode === 'miss') await tab.mouse.move(48, 125, { steps: 15 })
    else {
      await tab.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 18 })
      await tab.locator('[data-theater-drop][data-over]').waitFor()
      await shots('drag-' + mode)
    }
    await tab.mouse.up()
    await label.waitFor({ state: 'detached' })
    if (mode !== 'miss') {
      await scene.locator('#playing-title').filter({ hasText: '放映测试.pdf' }).waitFor()
      await page(1)
      expect(await scene.locator('#page-total').textContent()).toBe('/ 3')
    }
    const center = { x: target.x + target.width / 2, y: target.y + target.height / 2 }
    expect(await frameReceivesPointer(center.x, center.y)).toBe(true)
    return center
  }
  try {
    let pdf: Buffer
    if (process.env.OFFICE_PDF) pdf = await readFile(process.env.OFFICE_PDF)
    else {
      const draft = await browser.newPage()
      await draft.setContent(
        '<style>body{margin:0}div{height:9in;break-after:page}</style>' +
          ['navy', 'green', 'maroon']
            .map((c, i) => '<div style="background:' + c + '">' + (i + 1) + '</div>')
            .join(''),
      )
      pdf = await draft.pdf({ width: '16in', height: '9in', printBackground: true })
      await draft.close()
    }
    await tab.route('**/*', (r: any) => {
      const url = new URL(r.request().url())
      if (url.href === 'http://localhost/')
        return r.fulfill({ contentType: 'text/html; charset=utf-8', body: shell })
      if (url.origin === 'http://localhost' && url.pathname.startsWith('/sherlock-pdfjs/'))
        return r.fulfill({
          path: resolve('node_modules/@deepseek-ai/dsh-web-frontend/dist', url.pathname.slice(1)),
        })
      errors.push('unexpected request ' + url.pathname.slice(0, 90))
      return r.abort()
    })
    await tab.exposeFunction('officeRequest', (data: object) => f.request(data))
    const movie = process.env.OFFICE_FILM
    if (movie) await tab.exposeFunction('filmSource', async () => (await readFile(movie)).toString('base64'))
    await tab.goto('http://localhost/')
    await tab.evaluate(() => localStorage.setItem('ework.digital-efund.venue', 'theater'))
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((data: unknown) => (window as any).attach(data), { pages, pdf: Array.from(pdf) })
    await scene.locator('#view[data-ready]').waitFor({ timeout: 27000 })
    await scene.locator('#venue-home[data-selected=theater] button[data-venue=theater]').waitFor()
    const source = await pressFile()
    await tab.mouse.move(source.x + 34, source.y + 19, { steps: 3 })
    expect(await material.getAttribute('data-captured')).toBe('false')
    expect(await tab.locator('[data-theater-drop]').count()).toBe(0)
    await tab.mouse.up()
    expect(await reads()).toEqual([])
    await scene.locator('#community-map button[data-venue=theater]').click()
    await scene.getByRole('button', { name: '上台放映', exact: true }).waitFor()
    // The idle screen must accept files before any camera movement, picker
    // or reading mode has caused the renderer to send a second set of bounds.
    await tab.locator('[data-digital-office="scene"][title$="方达剧院"]').waitFor()
    const fileId = await material.getAttribute('data-knowledge-file-id')
    await material.locator('span').click()
    expect(await material.getAttribute('data-previews')).toBe('1')
    expect(await material.getAttribute('data-captured')).toBe('true')
    await drag('overview')
    const podiumView = scene.locator('#view[data-presenter][data-projection=inside]')
    await podiumView.waitFor()
    const panel = scene.getByRole('region',{name:'演讲台'})
    await panel.waitFor()
    await shots('present')
    expect(await panel.locator('#page-deck').isVisible()).toBe(true)
    const cues = panel.locator('#cue-text')
    expect(await cues.isVisible()).toBe(true)
    await expect.poll(()=>cues.inputValue()).toBe('')
    expect(await panel.evaluate((n:HTMLElement)=>Array.from(n.querySelectorAll('*')).every(node=>
      !/Songti|SimSun|宋体|Georgia|(^|[ ,])serif/i.test(getComputedStyle(node).fontFamily)))).toBe(true)
    const idle = await drag('miss')
    expect(await reads()).toEqual([fileId])
    // No intermediate movement or paint between file press and release.
    await scene.locator('#page-next').click()
    await page(2)
    await pressFile()
    await tab.mouse.move(idle.x, idle.y)
    await tab.mouse.up()
    await page(1)
    expect(await material.getAttribute('data-previews')).toBe('1')
    expect(await reads()).toEqual([fileId, fileId])
    // Reproduce Chromium delivering the entire jump to the remote frame
    // before the host's pointer capture and compositor update take effect.
    const releaseInFrame = async (x: number, y: number) => {
      await material.evaluate((row: HTMLElement) => {
        row.addEventListener('pointerdown', (event) => {
          const from = event.target as Element
          from.releasePointerCapture(event.pointerId)
          document.querySelector<HTMLIFrameElement>('[data-digital-office="scene"]')!.style.pointerEvents = 'auto'
        }, { once: true })
      })
      await pressFile()
      await tab.mouse.move(x, y)
      await tab.mouse.up()
      await tab.waitForFunction(() =>
        document.querySelector<HTMLIFrameElement>('[data-digital-office="scene"]')?.style.pointerEvents === '',
      )
    }
    await scene.locator('#page-next').click()
    await page(2)
    await releaseInFrame(48, 125)
    await page(2)
    expect(await reads()).toEqual([fileId, fileId])
    await releaseInFrame(idle.x, idle.y)
    await page(1)
    const initialReads = [fileId, fileId, fileId]
    expect(await reads()).toEqual(initialReads)
    await scene.locator('#page-end').click()
    await scene.locator('#page-deck').waitFor({ state: 'hidden' })
    await scene.locator('#speaker-exit').click()
    const view = scene.locator('#view')
    await scene.locator('#view[data-projection=overview]').waitFor()
    const hint = scene.locator('#cinema-hint')
    // Exiting restores the owner's crop. Reset to the full house before
    // checking the absolute canvas coordinates from the floor plan.
    await view.press('0')
    // Empty floor outside the seating area must not open the projector.
    await view.click({ position: { x: 686, y: 573 } })
    expect(await scene.locator('#film-list').isVisible()).toBe(false)
    const podium = { position: podiumPoint(await view.boundingBox()) }
    await view.hover(podium)
    await hint.filter({ hasText: '演讲台' }).waitFor()
    await shots('lectern')
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await view.click(podium)
    await scene.getByRole('region', { name: '放映内容' }).waitFor()
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    expect(await media.getAttribute('aria-expanded')).toBe('true')
    const search = scene.locator('.projection-sources input')
    await scene.locator('.projection-item').first().waitFor()
    await shots('sessions')
    const filter = panel.getByRole('button',{name:'按应用筛选'})
    await filter.click()
    await panel.getByRole('button',{name:'笔记',exact:true}).click()
    expect(await scene.locator('.projection-item').count()).toBe(1)
    await panel.getByRole('button',{name:'全部',exact:true}).click()
    await filter.click()
    expect(await reads()).toEqual(initialReads)
    await search.fill('周一')
    expect(await scene.locator('.projection-item').count()).toBe(1)
    await search.press('Enter')
    await page(1)
    expect(await reads()).toEqual([...initialReads, 'first'])
    await expect.poll(()=>cues.inputValue()).toBe('')
    const narrate = panel.locator('#cue-narrate')
    expect(await narrate.innerText()).toBe('自动朗读')
    expect(await panel.locator('#cue-play').innerText()).toBe('滚动')
    expect(await narrate.isDisabled()).toBe(true)
    expect(await scene.locator('#page-prev').isDisabled()).toBe(true)
    // A private note must never change the image on the silver screen,
    // leak to the resident conversation, or return on another page.
    const mirror = panel.locator('#confidence')
    const frame = () => mirror.evaluate((c:HTMLCanvasElement)=>c.toDataURL())
    const projected = await frame()
    const privateCopy = Array.from({length:20},(_,n)=>'仅演讲人可见的笔记 '+n).join('\n')
    await cues.fill(privateCopy)
    expect(await narrate.isEnabled()).toBe(true)
    await cues.press('End')
    await cues.press('Space')
    await cues.press('f')
    expect(await cues.inputValue()).toContain(' f')
    await cues.fill(privateCopy)
    await panel.locator('#cue-reset').click()
    await panel.locator('#cue-faster').click()
    expect(await panel.locator('#cue-speed').textContent()).toBe('1.25×')
    await panel.locator('#cue-play').click()
    expect(await panel.locator('#cue-play').innerText()).toBe('暂停滚动')
    await expect.poll(()=>cues.evaluate((n:HTMLElement)=>n.scrollTop)).toBeGreaterThan(8)
    await panel.locator('#cue-play').click()
    await panel.locator('#cue-reset').click()
    expect(await cues.evaluate((n:HTMLElement)=>n.scrollTop)).toBe(0)
    expect((await frame())===projected).toBe(true)
    expect(await tab.locator('aside').innerText()).not.toContain('仅演讲人可见的笔记')
    await scene.locator('#page-next').click()
    await page(2)
    await expect.poll(()=>cues.inputValue()).toBe('')
    expect(await cues.inputValue()).not.toContain('仅演讲人可见的笔记')
    await scene.locator('#page-prev').click()
    await expect.poll(()=>cues.inputValue()).toBe(privateCopy)
    expect(await narrate.isEnabled()).toBe(true)
    await scene.locator('#page-next').click()
    await page(2)
    await cues.fill('欢迎来到方达剧院。\n今天我们先看一段短片，\n随后一起讨论。')
    await panel.locator('#cue-reset').click()
    await panel.locator('#cue-play').click()
    await expect.poll(()=>cues.evaluate((n:HTMLElement)=>n.scrollTop)).toBeGreaterThan(3)
    await panel.locator('#cue-reset').click()
    await shots('notes')
    const jump = scene.locator('#page-jump')
    await jump.fill('3')
    await jump.press('Enter')
    await page(3)
    await tab.keyboard.press('ArrowLeft')
    await page(2)
    await scene.locator('#page-expand').click()
    await scene.locator('#screen-reader img').waitFor()
    await shots('reading')
    await tab.keyboard.press('Escape')
    await scene.locator('#screen-reader').waitFor({ state: 'hidden' })
    await media.click()
    await search.fill('')
    await pick('剧院使用说明')
    await scene.locator('#cinema[data-research-board][data-page="1"]').waitFor()
    const actions = (): Promise<string[]> => tab.evaluate(() => (window as any).boardActions)
    await scene.locator('#monitor-preview').click()
    await expect.poll(async () => (await actions()).filter(type=>type==='click').length).toBe(1)
    expect(await scene.locator('#screen-reader').isVisible()).toBe(false)
    await tab.mouse.wheel(0,300)
    await page(2)
    await scene.locator('#page-prev').click()
    await page(1)
    await scene.locator('#page-expand').click()
    await scene.locator('#screen-reader img').click()
    await expect.poll(async () => (await actions()).filter(type=>type==='click').length).toBe(2)
    await expect.poll(actions).toContain('leave')
    await tab.keyboard.press('PageDown')
    await page(2)
    await tab.keyboard.press('Escape')
    await scene.locator('#page-end').click()
    await expect.poll(actions).toContain('close')
    expect(await scene.locator('#cinema[data-research-board]').count()).toBe(0)
    await media.click()
    await pick('准备中')
    await scene.locator('#project-opening button').click()
    await tab.evaluate(() => (window as any).resume())
    await media.click()
    await pick('展映')
    await scene.locator('#playing-title').filter({ hasText: '展映安排' }).waitFor()
    await expect.poll(()=>cues.inputValue()).toBe('')
    expect(await cues.inputValue()).not.toContain('仅演讲人可见的笔记')
    await page(1)
    await scene.locator('#page-expand').click()
    await shots('sheet')
    await tab.keyboard.press('Escape')
    const target = await drag('miss')
    await pressFile()
    expect(await frameReceivesPointer(target.x, target.y)).toBe(false)
    expect(await tab.locator('[data-theater-drop]').count()).toBe(0)
    await tab.keyboard.press('Escape')
    expect(await frameReceivesPointer(target.x, target.y)).toBe(true)
    await tab.mouse.up()
    expect(await material.getAttribute('data-previews')).toBe('1')
    expect(await reads()).toEqual([...initialReads, 'first', 'project', 'pending', 'second'])
    await pressFile()
    // The remote iframe and the host have separate hit-test surfaces. Start the
    // single jump once Chromium presents the pressed frame (no dragover yet).
    await tab.evaluate(() => new Promise<void>((ready) =>
      requestAnimationFrame(() => requestAnimationFrame(() => ready())),
    ))
    expect(await frameReceivesPointer(target.x, target.y)).toBe(false)
    await tab.mouse.move(target.x, target.y)
    await tab.mouse.up()
    await scene.locator('#playing-title').filter({ hasText: '放映测试.pdf' }).waitFor()
    await page(1)
    expect(await frameReceivesPointer(target.x, target.y)).toBe(true)
    expect(await reads()).toEqual([...initialReads, 'first', 'project', 'pending', 'second', fileId])
    expect(await scene.locator('#cue-text').inputValue()).toBe('')
    expect(await scene.locator('#cue-narrate').isDisabled()).toBe(true)
    await scene.locator('#page-next').click()
    await page(2)
    expect(await scene.locator('#cue-text').inputValue()).toBe('')
    await drag('overview')
    await shots('pdf')
    await scene.locator('#page-next').click()
    await page(2)
    await scene.locator('#page-expand').click()
    await shots('pdf-read')
    await tab.keyboard.press('End')
    await page(3)
    expect(await scene.locator('#cue-text').inputValue()).toBe('')
    expect(await scene.locator('#page-next').isDisabled()).toBe(true)
    await tab.keyboard.press('Escape')
    await scene.locator('#speaker-seat').click()
    await scene.locator('#view[data-seat=cinema-2-4][data-projection=inside]').waitFor({ timeout: 55000 })
    await shots('seat')
    await scene.locator('#page-end').click()
    expect(await scene.locator('#cue-text').inputValue()).toBe('')
    expect(await scene.locator('#cue-narrate').isVisible()).toBe(false)
    expect(await scene.locator('#confidence').evaluate((c:HTMLCanvasElement)=>c.width)).toBe(1)
    // A presentation exported to a three-page PDF can carry a matching
    // visible-slide script. Never shift a hidden slide's note onto page 1.
    await tab.evaluate(() => { (window as any).authoredNotes = {
      notes:['隐藏页', '开场讲稿', '', '结束语'], visibleNotes:['开场讲稿', '', '结束语'],
    } })
    await drag('inside')
    await podiumView.waitFor()
    await expect.poll(()=>cues.inputValue()).toBe('开场讲稿')
    expect(await narrate.isEnabled()).toBe(true)
    await tab.evaluate(() => { delete (window as any).authoredNotes })
    await media.click()
    await scene.locator('[data-source=knowledge]').click()
    await scene.locator('.projection-item').first().waitFor()
    await shots('knowledge')
    // A failed replacement should not strand a still-visible page.
    await pick('损坏图片')
    await scene.locator('#cinema-status').filter({ hasText: '图片格式' }).waitFor()
    await scene.locator('#page-next').click()
    await page(2)
    await jump.fill('3')
    await jump.press('Escape')
    expect(await jump.inputValue()).toBe('2')
    await scene.locator('#view[data-projection=inside]').waitFor()
    await media.click()
    await pick('放映测试')
    await page(1)
    await scene.locator('#page-next').click()
    await page(2)
    await scene.locator('#page-end').click()
    await scene.locator('#cinema:not([data-page])').waitFor()
    if (movie) {
      await media.click()
      await pick('剧院测试片')
      await scene.locator('#cinema[data-loaded] #transport:not([hidden])').waitFor({ timeout: 18000 })
      await scene.locator('#film-end').click()
      await scene.locator('#transport').waitFor({ state: 'hidden' })
      await media.click()
      await scene.locator('[data-source=local]').click()
      expect(await scene.locator('#cinema-queue').innerText()).not.toContain('剧院测试片')
      await tab.keyboard.press('Escape')
    }
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
      Object.assign(document.querySelector('main')!.style, { width: '386px', height: '456px' })
    })
    await media.click()
    await scene.locator('[data-source=sessions]').click()
    await scene.locator('.projection-item').first().waitFor()
    const compact = async (id: string) => {
      const spot = await scene.locator('#' + id).boundingBox()
      expect(spot.x).toBeGreaterThanOrEqual(0)
      expect(spot.x + spot.width).toBeLessThanOrEqual(386.5)
      expect(spot.y + spot.height).toBeLessThanOrEqual(506.5)
      if (process.env.OFFICE_SHOTS)
        await tab.locator('main').screenshot({
          path: resolve(process.env.OFFICE_SHOTS, 'projection-compact-' + id + '.png'),
        })
    }
    await compact('film-list')
    await panel.locator('#prompt-key').click()
    expect(await cues.isVisible()).toBe(true)
    await media.click()
    expect(await panel.locator('#film-list').isVisible()).toBe(true)
    await pick('映后交流')
    await page(1)
    await compact('page-deck')
    expect(await cues.isVisible()).toBe(false)
    await panel.locator('#prompt-key').click()
    expect(await cues.isVisible()).toBe(true)
    expect(await panel.locator('#page-deck').isVisible()).toBe(false)
    await cues.fill('只留在当前演讲')
    await compact('prompt-bay')
    await panel.locator('#monitor-key').click()
    await scene.locator('#page-expand').click()
    await tab.keyboard.press('Space')
    await page(2)
    await compact('screen-reader')
    await tab.evaluate(() => (window as any).app.switchSession('different-session'))
    await scene.locator('#page-deck').waitFor({ state: 'hidden' })
    expect(await scene.locator('#screen-reader img').count()).toBe(0)
    expect(await scene.locator('#cue-text').inputValue()).toBe('')
    expect(await panel.isVisible()).toBe(false)
    expect(errors).toEqual([])
  } catch (err) {
    await shots('failure')
    console.error(
      'Projection state',
      errors,
      await reads().catch(() => []),
      await scene
        .locator('#cinema')
        .innerText({ timeout: 1200 })
        .catch(() => ''),
    )
    throw err
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 135000)
