import {editorOpeningLayout, expectEditorLayout} from './helpers/editor-opening-layout'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { build } from 'esbuild'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { KnowledgeStore } from '../src/main/knowledge/store'
import { authoredDeckChange,recordMeasuredTextSize,resetMeasuredTextSizes } from '../packages/presentation-editor/overlay/measured-text-sizes.js'
import { blankDeck, PresentationStore } from '../src/main/presentation/store'
import { readDroppedPresentation } from '../src/main/presentation/import-file'
import { handleEditorAsset } from '../src/main/presentation/protocol'

const title = '人工智能周期与资产配置.pptx'
const editor = 'http://127.0.0.1:31995', app = 'http://localhost:31996'
let browser, bundle, library, decks, file, root, original
beforeAll(async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  root = await mkdtemp(join(tmpdir(), 'presentation-drop-'))
  library = new KnowledgeStore(root, () => ({ owner: 'reader', generation: 1 }), () => {})
  decks = new PresentationStore(root)
  original = await readFile(resolve('packages/dsh-research-task-runtime/assets/home-presentation/company-research-briefing.pptx'))
  file = await library.ensurePresentationGuideSource(title, original, true)
  const result = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountKnowledgePanels } from './src/preload/knowledge/panel'
      import { mountPresentation } from './src/preload/presentation/view'
      import { preparePresentationGuideDrop } from './src/preload/presentation/knowledge-drop'
      const ipc = { async invoke(channel, method, args) {
        const result = await window.invokeMain(channel, method, args)
        if (result?.encoded) result.bytes = Uint8Array.from(atob(result.encoded), c => c.charCodeAt(0))
        return result
      }, on() {}, removeListener() {} }
      window.presentation = mountPresentation(document, ipc)
      mountKnowledgePanels(document, { snapshot: () => ipc.invoke('knowledge:request', 'snapshot') })
      window.prepare = async session => window.guide = await preparePresentationGuideDrop(document, session, ipc, {
        async waitFor(check, message) {
          for (let i=0; i<200; i++) { if (check()) return; await new Promise(resolve=>setTimeout(resolve, 25)) }
          throw Error(message)
        }, async cue() {}
      })
    ` }, bundle: true, write: false, format: 'iife', platform: 'browser',
    plugins: [{ name: 'inline-assets', setup(builder) {
      builder.onResolve({filter: /\?(raw|inline)$/}, args => ({ path: resolve(args.resolveDir, args.path.split('?')[0]), namespace: 'inline-assets' }))
      builder.onLoad({ filter: /.*/, namespace: 'inline-assets' }, async args => ({ contents: await readFile(args.path, 'utf8'), loader: 'text' }))
    } }]
  })
  bundle = result.outputFiles[0].text.replaceAll('odyssey-presentation://editor', editor)
}, 20000)
afterAll(async () => { await browser?.close(); decks?.close(); if (root) await rm(root, { recursive: true, force: true }) })

async function openPage(session, editable, locale = 'zh', control = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  const key = { owner: 'reader', sessionId: session }
  await page.exposeFunction('invokeMain', async (channel, action, args) => {
    if (channel === 'knowledge:presentation-guide-source') return file
    if (action === 'snapshot') return library.snapshot()
    if (action === 'presentation-drop-file') {
      const source = await library.file(args.id)
      const { bytes, name } = await readDroppedPresentation(source.document, args.label, source.path)
      return { encoded: bytes.toString('base64'), name }
    }
    if (action === 'load') {
      if (control.load) await control.load(args.sessionId)
      return { record: decks.read({...key, sessionId: args.sessionId}), recent: [], generation: '1', owner: 'reader', editable }
    }
    if (action === 'save') {
      if (!editable) throw Error('只读')
      if (control.failSave) throw Error('文稿保存失败')
      return decks.save(key, args.revision, args.deck, args.create)
    }
    if (action === 'position') return
    throw Error('Unexpected method: ' + action)
  })
  await page.route(app + '/**', route => route.fulfill({ contentType: 'text/html', body: `<style>
    .pI_x6G_centerCol{position:relative;width:770px;height:700px}#odyssey-right-workspace-panel{position:absolute;left:790px;top:10px;width:350px;height:680px}
    [data-knowledge-panel-host]{height:100%}</style><button data-odyssey-panel-entry="right" aria-expanded="true"></button>
    <div class="pI_x6G_centerCol"><main data-odyssey-page="presentation"><div data-ework-presentation-view="${session}"></div></main></div>
    <aside id="odyssey-right-workspace-panel"><div data-knowledge-panel-host data-knowledge-panel-session="${session}"></div></aside>` }))
  await page.route(editor + '/**', async route => {
    const response = await handleEditorAsset(process.env.SHERLOCK_TEST_PRESENTATION_ROOT || process.cwd(), new Request('odyssey-presentation://editor' + new URL(route.request().url()).pathname))
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) })
  })
  await page.goto(app)
  await page.evaluate(locale => { document.documentElement.dataset.odysseyLocale = locale }, locale)
  await page.addScriptTag({ content: bundle })
  if (!control.load) await page.locator(decks.read(key).deck ? '[data-presentation-displayed-document]' : '[data-presentation-empty-ready=true]').waitFor()
  return { page, key, frame: page.frameLocator('[data-ework-presentation-view] > iframe') }
}

it('holds the slide skeleton through the iframe handshake and ignores an old open after switching decks', async () => {
  const slow = 'opening-slow', next = 'opening-next'
  for (const id of [slow,next]) decks.save({owner:'reader',sessionId:id},0,blankDeck(id),true)
  let releaseLoad, started = false
  const gate = new Promise(resolve => {releaseLoad = resolve})
  const {page} = await openPage(slow,true,'zh',{load:async id=>{if (id===slow) {started=true;await gate}}})
  try {
    await expect.poll(()=>started).toBe(true)
    const host = page.locator('[data-ework-presentation-view]')
    const opening = host.locator('iframe')
    const shell=await readFile('src/preload/figma-panels.css','utf8')
    await page.addStyleTag({content:shell+'\n.pI_x6G_centerCol{width:100%} body{margin:0} #odyssey-right-workspace-panel{display:none}'})
    expect(await host.getAttribute('aria-busy')).toBe('true')
    const slideShape=await host.locator('.presentation-opening-stage i').evaluate(node=>{
      const style=getComputedStyle(node)
      return [style.backgroundColor,style.borderTopLeftRadius,style.animationName,style.backgroundAttachment]
    })
    expect(slideShape[0]).not.toBe('rgba(0, 0, 0, 0)')
    expect(slideShape.slice(1)).toEqual(['8px','none','fixed'])
    expect(await opening.evaluate(node=>getComputedStyle(node).opacity)).toBe('0')
    const loading=await editorOpeningLayout(page,'presentation','opening',{
      ribbon:host.locator('.presentation-opening-ribbon'), info:host.locator('.presentation-opening-info'),
      pages:host.locator('.presentation-opening-pages'), stage:host.locator('.presentation-opening-stage'),
      notes:host.locator('.presentation-opening-notes'), footer:host.locator('.presentation-opening-footer'),
      thumb:host.locator('.presentation-opening-thumb').first(), slide:host.locator('.presentation-opening-stage i')
    })
    await page.frames().find(frame=>frame.url().startsWith(editor)).evaluate(()=>
      parent.postMessage({channel:'odyssey-presentation',type:'painted',documentId:null},'*'))
    await page.evaluate(()=>new Promise(requestAnimationFrame))
    expect(await host.getAttribute('aria-busy')).toBe('true')
    await host.evaluate((node,id)=>{node.dataset.eworkPresentationView=id},next)
    const expectedId = decks.read({owner:'reader',sessionId:next}).deck.id
    await expect.poll(()=>host.getAttribute('data-presentation-displayed-document')).toBe(expectedId)
    await expect.poll(()=>host.getAttribute('aria-busy')).toBeNull()
    releaseLoad()
    await page.evaluate(()=>new Promise(requestAnimationFrame))
    expect(await host.getAttribute('data-presentation-displayed-document')).toBe(expectedId)
    expect(await opening.evaluate(node=>getComputedStyle(node).opacity)).toBe('1')
    const viewer=page.frameLocator('[data-ework-presentation-view] iframe')
    const ready=await editorOpeningLayout(page,'presentation','ready',{
      ribbon:viewer.locator('.ribbon'), info:viewer.locator('.doc-line'), pages:viewer.locator('.pages'),
      stage:viewer.locator('.canvas-slot'), notes:viewer.locator('.notes'), footer:viewer.locator('.deck-app > footer'),
      thumb:viewer.locator('.pages .thumb').first(), slide:viewer.locator('.slide-area .viewport')
    })
    expectEditorLayout(loading,ready)
  } finally {releaseLoad();await page.close()}
})

it('reveals the real iframe read error after all restore attempts finish', async () => {
  const {page,frame} = await openPage('opening-error',true,'zh',{load:()=>{throw Error('读取演示失败样本')}})
  try {
    await frame.getByRole('status').filter({hasText:'读取演示失败样本'}).waitFor({timeout:10000})
    const host=page.locator('[data-ework-presentation-view]')
    await expect.poll(()=>host.getAttribute('aria-busy')).toBeNull()
    expect(await host.getAttribute('data-presentation-empty-ready')).toBe('false')
    expect(await host.locator('iframe').evaluate(node=>getComputedStyle(node).opacity)).toBe('1')
  } finally {await page.close()}
},15000)

it('distinguishes automatic sizes from simultaneous authored changes and preserves the exact outgoing deck',()=>{
  const deck={slides:[{id:'slide',elements:[{id:'text',height:60,content:'初稿'}]}]}
  const element=deck.slides[0].elements[0],baseline=JSON.stringify(deck)
  try{
    recordMeasuredTextSize('slide','text','height',60,48)
    recordMeasuredTextSize('slide','text','height',48,42)
    element.height=42
    expect(authoredDeckChange(deck,baseline)).toBe(false)
    expect(element.height).toBe(42)
    element.content='本地修改'
    expect(authoredDeckChange(deck,baseline)).toBe(true)
    element.content='初稿';element.height=81
    expect(authoredDeckChange(deck,baseline)).toBe(true)
    expect(element.height).toBe(81)
  }finally{resetMeasuredTextSizes()}
})

it('uses the host language for the presentation editor and updates labels on the open deck', async () => {
  const { page, key, frame } = await openPage('language', true, 'en')
  try {
    await frame.getByRole('heading', { name: 'Start creating a presentation' }).waitFor({ timeout: 3000 })
    expect(await page.locator('iframe').getAttribute('title')).toBe('Presentation editor')
    expect(await frame.locator('html').getAttribute('lang')).toBe('en')
    await frame.getByRole('button', { name: 'Create blank presentation' }).click()
    const notes = frame.getByRole('textbox', { name: 'Speaker notes' })
    await notes.waitFor()
    expect(await notes.getAttribute('placeholder')).toBe('Click to add notes')
    const activity=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sherlock.sidebar.activity.v2')||'{}'))
    expect(await activity()).toEqual({})
    await notes.fill('保留原备注')
    await expect.poll(activity).toMatchObject({language:expect.any(Number)})
    const edited=await activity()
    await frame.getByRole('button', { name: 'Play presentation' }).click()
    await frame.getByRole('navigation', { name: 'Slideshow controls' }).getByRole('button', { name: 'Next slide' }).waitFor()
    await frame.getByRole('button', { name: 'Exit slideshow' }).click()
    for (const label of ['Zoom out', 'Fit to window', 'Zoom in']) await frame.locator('footer').getByRole('button', { name: label }).waitFor()
    await expect.poll(() => frame.locator('footer').getByRole('status').textContent()).toBe('Saved')
    const saved = decks.read(key)

    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'zh' })
    await frame.getByRole('textbox', { name: '演讲者备注' }).waitFor()
    expect(await frame.getByRole('textbox', { name: '演讲者备注' }).inputValue()).toBe('保留原备注')
    expect(await frame.locator('footer').getByRole('status').textContent()).toBe('已保存')
    expect(await frame.locator('html').getAttribute('lang')).toBe('zh-CN')
    expect(await page.locator('iframe').getAttribute('title')).toBe('演示文稿编辑器')
    expect(decks.read(key)).toEqual(saved)
    expect(await activity()).toEqual(edited)
  } finally { await page.close() }
}, 20000)

it('retains an intermediate slide change for Siren even after returning to the original slide', async () => {
  const session = 'slide-clock', key = { owner: 'reader', sessionId: session }, deck = blankDeck('页码核查')
  deck.slides.push({ ...deck.slides[0], id: 'second' })
  decks.save(key, 0, deck, true)
  const { page, frame } = await openPage(session, true, 'en')
  const position = () => page.evaluate(id => window.presentation.sirenPosition(id, '1'), session)
  try {
    const one = await position()
    expect(one.slideId).toBe(deck.slides[0].id)
    await frame.locator('.page-detail .thumb').nth(1).click()
    await expect.poll(async () => (await position())?.slideId).toBe('second')
    await frame.locator('.page-detail .thumb').first().click()
    await expect.poll(async () => (await position())?.slideId).toBe(one.slideId)
    const returned = await position()
    expect(returned.selectionVersion).toBeGreaterThan(one.selectionVersion)
    expect(await position()).toEqual(returned)
    expect(returned.revision).toBe(one.revision)
  } finally { await page.close() }
})

it('does not promote opening an automatically migrated legacy deck or a failed next user edit', async () => {
  const session='migration',key={owner:'reader',sessionId:session},deck=blankDeck('旧文稿'),control={}
  deck.slides[0].elements.push({id:'text-old',type:'text',left:30,top:30,width:250,height:90,rotate:0,
    content:'<ul><li>旧文稿<ul><li data-pptx-level="1"></li></ul></li></ul>',defaultFontName:'Arial',defaultColor:'#222222'})
  const initial=decks.save(key,0,deck,true)
  const {page,frame}=await openPage(session,true,'en',control)
  try{
    await expect.poll(()=>decks.read(key).revision).toBeGreaterThan(initial)
    expect(decks.read(key).deck.slides[0].elements[0].content).not.toContain('data-pptx-level')
    const activity=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sherlock.sidebar.activity.v2')||'{}'))
    expect(await activity()).toEqual({})
    control.failSave=true
    await frame.getByRole('textbox',{name:'Speaker notes'}).fill('本地失败编辑')
    await expect.poll(()=>frame.locator('footer').getByRole('status').textContent()).toContain('文稿保存失败')
    expect(await activity()).toEqual({})
  }finally{await page.close()}
},15000)

it('imports the actual company deck through both native mouse drag and guide drag as independent editable documents', async () => {
  const ids = []
  for (const session of ['manual', 'guide']) {
    const { page, key, frame } = await openPage(session, true)
    try {
      if (session === 'manual') {
        const row = page.locator('[data-knowledge-file-id="' + file.fileId + '"]')
        const rect = await row.boundingBox()
        await page.mouse.move(rect.x + 9, rect.y + 9)
        await page.mouse.down()
        await page.mouse.move(rect.x + 28, rect.y + 9, { steps: 5 })
        await page.locator('[data-presentation-knowledge-drop]:visible').waitFor()
        await page.mouse.move(380, 380, { steps: 10 })
        await page.mouse.move(380, 381)
        await page.locator('[data-presentation-knowledge-drop][data-over=true]').waitFor({ timeout: 5000 })
        await page.mouse.up()
      } else {
        await page.evaluate(async () => {
          await window.prepare('guide')
          await window.guide.play('presentation-test', async action => {
            const zone=action.target.querySelector('[data-presentation-knowledge-drop]')
            const center=node=>{const box=node.getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2}}
            const start=center(action.fromTarget), end=center(action.target)
            action.onFrame({...start,phase:'pressed'})
            if(!zone.hidden)throw Error('Drop hint appeared before pickup')
            action.onFrame({...start,phase:'dragging'})
            if(!zone.hidden)throw Error('Drop hint appeared outside the workspace')
            action.onFrame({...end,phase:'dragging'})
            if(zone.hidden||zone.dataset.over!=='true')throw Error('Drop hint did not appear over the workspace')
            action.onFrame({...end,phase:'released'})
          }, () => {})
        })
      }
      await frame.locator('.slide-area .viewport').waitFor()
      const record = decks.read(key)
      expect(record.deck.title).toBe(title.replace('.pptx', ''))
      expect(record.deck.slides).toHaveLength(20)
      const times=await page.evaluate(()=>JSON.parse(localStorage.getItem('sherlock.sidebar.activity.v2')||'{}'))
      if (session === 'manual') expect(times[key.sessionId]).toEqual(expect.any(Number))
      else expect(times[key.sessionId]).toBeUndefined()
      ids.push(record.deck.id)
      expect(await readFile((await library.file(file.fileId)).path)).toEqual(original)
    } finally { await page.close() }
  }
  expect(new Set(ids).size).toBe(2)
}, 60000)

it('keeps a read-only blank session untouched and rejects an invalid PowerPoint source', async () => {
  const { page, frame, key } = await openPage('read-only', false)
  try {
    const error = await page.evaluate(async () => {
      await window.prepare('read-only')
      try { await window.guide.play('readonly-test', undefined, () => {}) } catch (err) { return err.message }
    })
    expect(error).toContain('只读')
    expect(await frame.locator('.empty-notice').textContent()).toContain('只读')
    expect(decks.read(key).deck).toBeNull()
    await expect(readDroppedPresentation({ name: title, size: 16 }, title, Buffer.from('PK unrelated archive'))).rejects.toThrow('损坏')
  } finally { await page.close() }
}, 20000)

it('reads a pointed slide text box without touching the editor selection or a matching thumbnail', async () => {
  const session='office-spot',key={owner:'reader',sessionId:session},deck=blankDeck('应急演练')
  deck.slides[0].elements=['原先选中','月度演练时间表'].map((label,i)=>({
    id:'text-'+i,type:'text',left:80,top:65+i*150,width:480,height:70,rotate:0,
    content:'<p style="font-size:28px">'+label+'</p>',defaultFontName:'Arial',defaultColor:'#222222'
  }))
  decks.save(key,0,deck,true)
  const {page,frame}=await openPage(session,true,'zh')
  const spot=probe=>page.evaluate(([id,probe])=>window.presentation.sirenPosition(id,'1',probe),[session,probe])
  const node=i=>frame.locator('.slide-area .viewport [data-pptx-node-id="text-'+i+'"] .element-content')
  try{
    await page.evaluate(()=>window.presentation.sirenWatch(true))
    page.setDefaultTimeout(2500)
    await node(0).click()
    await expect.poll(async()=>(await spot()).element?.id).toBe('text-0')
    const original=await spot()
    await frame.locator('.page-detail .thumb').first().hover()
    expect((await spot({source:'point',heardAt:Date.now()+5})).spot).toBeUndefined()
    await node(1).hover()
    const request={source:'point',heardAt:Date.now()+5}
    const pointed=await spot(request)
    expect(pointed.spot?.key).toBe('text-1')
    expect(pointed.element).toEqual(original.element)
    const indicate={...request,expected:pointed.spot,indicate:true}
    expect((await spot(indicate)).spot).toEqual(pointed.spot)
    expect(await frame.locator('[data-siren-pointer=office]').count()).toBe(1)
    await node(0).hover({force:true})
    const mark={source:'mark',expected:pointed.spot,heardAt:Date.now()+5}
    expect((await spot(mark)).spot).toEqual(pointed.spot)
    const cover=await page.evaluateHandle(()=>{
      const cover=document.createElement('div')
      cover.style.cssText='position:fixed;inset:0;z-index:9999999'
      document.body.append(cover)
      return cover
    })
    expect((await spot(mark)).spot).toBeUndefined()
    await cover.evaluate(el=>el.remove())
    await page.evaluate(()=>window.presentation.sirenWatch(false))
    expect((await spot(mark)).spot).toBeUndefined()
    expect(await spot()).toEqual(original)
  }finally{await page.close()}
},20000)
