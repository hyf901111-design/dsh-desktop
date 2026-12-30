import {editorOpeningLayout, expectEditorLayout} from './helpers/editor-opening-layout'
import {afterAll, beforeAll, expect, it, vi} from 'vitest'
import {build} from 'esbuild'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {installSpreadsheet} from '../src/main/spreadsheet/ipc'
import {createCashFlowGuideWorkbook} from '../src/shared/spreadsheet/cash-flow-guide'

vi.mock('electron', () => ({clipboard: {}, dialog: {}}))
const local = {id: 'a0000000-1111-4222-8333-abababababab', name: '国债曲线.xlsx'}
const received = {id: 'ab'.repeat(16), name: '价格.CSV', received: {owner: '同事', category: '数据分析'}}
const other = {id: 'b0000000-1111-4222-8333-abababababab', name: '说明.pdf'}
const sample = resolve('test/fixtures/treasury-rate-curve-december-2024.xlsx')
const key = {owner: 'user', sessionId: 'sheet'}
let browser, script, root

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'sherlock-sheet-drop-'))
  const {chromium} = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const result = await build({
    stdin: {resolveDir: process.cwd(), contents: `
      import {mountSpreadsheet} from './src/preload/spreadsheet/view'
      import {mountKnowledgePanels} from './src/preload/knowledge/panel'
      import {mountWorkspaceAppWelcome} from './src/preload/workspace-welcome'
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
      import {historyOpeningPreview} from './src/preload/history-opening-preview'
      import {installBoardUiStyles} from './src/preload/research-board-dialogs'
      import {createHomeGuidePointer} from './src/preload/home-guide-pointer'
      import {installSpreadsheetReferences} from './scripts/lib/spreadsheet-inline-references.mjs'
      const spreadsheet = mountSpreadsheet(document,{request:window.requestSheet,subscribe:()=>()=>{}},()=>window.initialOfficeProject)
      window.openWorkbookHistory = () => {
        installBoardUiStyles(document)
        historyOpeningPreview(document,()=> 'sheet').begin('sheet','spreadsheet')
      }
      window.applyGuideStep = async step => {
        await spreadsheet.cashFlowGuideView('sheet').applyCashFlowGuide(step,()=>{})
      }
      window.selectGuideRange = async target => {
        const pointer = createHomeGuidePointer(document,{runId:'range-guide',signal:new AbortController().signal,waitUntilPlaying:async()=>{},wait:async()=>{}})
        const view = spreadsheet.cashFlowGuideView('sheet')
        let beforePress
        try {
          await view.dragCashFlowGuideRange(target,action=>{
            beforePress=document.querySelector('[data-field=address]').value
            return pointer.perform(action)
          },()=>{})
          return beforePress
        }
        finally { pointer.dispose() }
      }
      window.insertGuideComponent = async () => {
        const view = spreadsheet.cashFlowGuideView('sheet')
        if (!view.cashFlowGuideInsertButton()) view.cashFlowGuideMenuButton().click()
        view.cashFlowGuideInsertButton().click()
        view.cashFlowGuideSmartButton().click()
        const { input } = view.cashFlowGuideComponentForm()
        input.value = '按框选的数据生成现金流拆解台'
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await view.insertCashFlowGuideComponent(async () => {})
      }
      installSpreadsheetReferences({win:window,doc:document,
        sessions:{list:{getSnapshot:()=>({current:'sheet'}),subscribe:()=>()=>{}}},
        getInput:()=>({snapshot:{phase:'plain',draft:'',occurrences:[]}})})
      window.openOfficeWelcome = mode => {
        const host = new WorkspaceSurfaceHost(document)
        const welcome = mountWorkspaceAppWelcome(document,host,{
          create: (...args) => {window.welcomeFile=args[2];window.welcomeApp=args[0]},
          flush:async()=>{}
        })
        welcome.open(mode)
      }
      mountKnowledgePanels(document,{snapshot:window.snapshot,received:window.received})
      document.addEventListener('dragover',e=>{if(e.target.closest('.ew-sheet'))e.preventDefault()})
      document.addEventListener('drop',e=>{if(e.target.closest('.ew-sheet'))window.otherDrops++})
      window.otherDrops=0`},
    bundle: true, write: false, platform: 'browser', format: 'iife', target: 'chrome140',
    define: {'process.env.NODE_ENV': '"production"'}, loader: {'.svg': 'dataurl'},
    plugins: [{name: 'raw-css', setup(builder) {
      builder.onResolve({filter: /\?raw$/}, async args => {
        const file = await builder.resolve(args.path.slice(0,-4), {resolveDir: args.resolveDir, kind: args.kind})
        return {path: file.path, namespace: 'raw-css'}
      })
      builder.onLoad({filter: /.*/, namespace: 'raw-css'}, async args => ({contents: await readFile(args.path,'utf8'), loader: 'text'}))
    }}]
  })
  script = result.outputFiles[0].text
}, 30000)
afterAll(async () => { await browser?.close(); if (root) await rm(root, {force:true,recursive:true}) })

function fixture(name, library) {
  const frame = {processId: 1, routingId: 2}, contents = {mainFrame: frame}
  const handlers = new Map()
  const context = {ownerAccountId: key.owner, sessionId: key.sessionId, generation: 'view', mode: 'spreadsheet'}
  const state = {writable: true, beforeRead: () => {}}
  const service = installSpreadsheet({
    ipcMain: {handle: (channel, fn) => handlers.set(channel,fn)}, dataPath: join(root,name),
    canWrite: () => state.writable, visible: () => context, getWindow: () => ({isDestroyed: () => false, webContents: contents}),library,
    canPlayCashFlowGuide: () => name === 'guide-selection',
    knowledgeFile: async id => {
      state.beforeRead()
      if (id === local.id) return {document:local, path:sample}
      if (id === received.id) return {document:received, data:Buffer.from('代码,价格\n000001,12.5')}
      throw Error('File unavailable')
    }
  })
  const request = (action, input) => handlers.get('spreadsheet:request')({senderFrame:frame,sender:contents},action,input)
  return {request, store:service.store, context, state}
}

it('uses the shared component categories in the spreadsheet Insert menu and inserts into the saved selection',async()=>{
 const {request,store}=fixture('categorized-library',()=>({list:()=>[{id:'real-saved',name:'团队原始名称'}]}))
 await request('create',{sessionId:'sheet',owner:key.owner,generation:'view',revision:0,name:'组件分类验收'})
 const page=await browser.newPage({viewport:{width:1250,height:750}})
 page.setDefaultTimeout(6000)
 try{
  await page.exposeFunction('requestSheet',request)
  await page.exposeFunction('snapshot',()=>({folders:[],documents:[]}))
  await page.exposeFunction('received',()=>[])
  await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:`<style>body{margin:0}main{height:100vh;display:flex;flex-direction:column}main>header{flex:0 0 40px}</style><main data-odyssey-page="spreadsheet"><header><div data-ework-spreadsheet-actions="sheet"></div></header><div data-ework-spreadsheet-view="sheet"></div></main>`}))
  await page.goto('http://localhost/');await page.addScriptTag({content:script})
  await page.locator('.ew-sheet-grid canvas:visible').first().waitFor()
  await page.locator('[data-field=address]').fill('B3');await page.locator('[data-field=address]').press('Enter')
  await page.locator('.ew-sheet-ribbon [data-value=insert]').click()
  const insert=page.locator('.ew-sheet-menu[data-menu=insert]'),categories=page.locator('.ew-sheet-menu[data-menu=component-library]')
  await insert.locator('[data-value=component-library]').hover()
  await categories.waitFor()
  expect(await categories.locator('[role=menuitem]').allTextContents()).toEqual(['市场行情','资讯与研报','公司财务','画布工具','自定义'])
  await categories.locator('[data-value=component-library-market]').hover()
  const market=page.locator('.ew-sheet-menu[data-menu=component-library-market]')
  await market.locator('[data-action=component-add][data-value=builtin-quote]').waitFor()
  expect(await market.locator('[data-action=component-add]').count()).toBeGreaterThan(1)
  const search=categories.locator('[data-field=component-search]')
  await search.fill('行情面板')
  await market.waitFor({state:'hidden'})
  const quote=categories.locator('[data-action=component-add][data-value=builtin-quote]')
  await quote.waitFor()
  expect(await categories.locator('[data-action=component-add]').count()).toBe(1)
  expect(await search.evaluate(el=>document.activeElement===el)).toBe(true)
  await search.press('ArrowLeft')
  expect(await search.evaluate(el=>el.selectionStart)).toBe(3)
  await search.fill('不存在的组件')
  await categories.getByText('没有匹配的组件').waitFor()
  await search.fill('团队原始')
  await categories.locator('[data-action=component-add][data-value=real-saved]').waitFor()
  await search.fill('')
  await categories.locator('[data-value=component-library-market]').waitFor()
  await search.fill('builtin-quote')
  await quote.click()
  await expect.poll(()=>store.load(key).workbook?.components?.length).toBe(1)
  expect(store.load(key).workbook.components[0]).toMatchObject({range:'B3',sheetId:'sheet-1',node:{containerSpec:{widget:'quote'}}})
  expect(await categories.isVisible()).toBe(false)
 }finally{await page.close()}
},24000)

it('updates the right composer coordinate chip for both cash flow guide selections', async () => {
  const {request,store}=fixture('guide-selection')
  const workbook=createCashFlowGuideWorkbook('cash-flow-guide-selection')
  store.create(key,0,workbook)
  const page=await browser.newPage({viewport:{width:1250,height:750},reducedMotion:'reduce'})
  try {
    await page.exposeFunction('requestSheet',request)
    await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:`<style>
      body{margin:0;display:flex;height:100vh}main{width:74%;display:flex;flex-direction:column}aside{flex:1}
      </style><main data-odyssey-page="spreadsheet"><header><div data-ework-spreadsheet-actions="sheet"></div></header>
      <div data-conversation-scroll><div data-ework-spreadsheet-view="sheet"></div></div></main><aside data-research-composer-host>
      <textarea data-odyssey-file-reference-session="sheet"></textarea><div data-input-backdrop></div></aside>`}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content:script})
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor({timeout:6000})
    for (const step of ['analysis','trend']) {
      const tabs = await page.evaluate(async step => {
        const changes = []
        const observer = new MutationObserver(list => {
          for (const record of list) for (const node of record.addedNodes) {
            if (node.classList?.contains('ew-sheet-tabs')) changes.push(node.querySelector('[aria-selected=true]')?.textContent)
          }
        })
        observer.observe(document.querySelector('.ew-sheet-foot'), {childList:true})
        try { await window.applyGuideStep(step) }
        finally { observer.disconnect() }
        return changes
      },step)
      expect(tabs).toEqual(['季度分析'])
      expect(await page.locator('[data-field=address]').inputValue()).toBe(step==='analysis'?'G16':'A1')
    }
    await page.getByRole('tab',{name:'原始数据'}).click({timeout:6000})
    await page.getByRole('tab',{name:'季度分析'}).click({timeout:6000})
    const chip=page.locator('[data-input-backdrop] [data-reference-source="spreadsheet-range"]')
    for (const [range, label] of [['trend','季度分析!A1:C5'],['component','季度分析!A35:E41']]) {
      const previous=await page.locator('[data-field=address]').inputValue()
      expect(await page.evaluate(range=>window.selectGuideRange(range),range)).toBe(previous)
      expect(await chip.textContent({timeout:1500})).toBe(label)
    }
    await page.evaluate(()=>window.insertGuideComponent())
    expect(store.load(key).workbook.components).toMatchObject([{componentId:'cash-flow-guide-bridge',range:'A35:E41'}])
    expect(await page.locator('[data-component-footer-range]').textContent({timeout:1500})).toContain('A35:E41')
    expect(await page.locator('[data-field=address]').inputValue()).toBe('A35')
    expect(await chip.textContent({timeout:1500})).toBe('季度分析!A35:E41')
  } finally { await page.close() }
}, 20000)

it('opens a local Excel file and a received CSV by mouse drag, then restores the original workbook from the menu', async () => {
  const {request,store,context} = fixture('mouse')
  const page = await browser.newPage({viewport:{width:1250,height:750}})
  page.setDefaultTimeout(6000)
  const row = id => page.locator('[data-knowledge-file-id="'+id+'"]')
  const drag = (source,target) => row(source).dragTo(page.locator(target).first(), {sourcePosition:{x:8,y:8}})
  try {
    await page.exposeFunction('requestSheet',request)
    const documentRow = doc => ({source:'upload',updatedAt:1,size:100,saved:false,starred:false,...doc})
    await page.exposeFunction('snapshot',()=>({folders:[],documents:[local,other].map(documentRow)}))
    await page.exposeFunction('received',()=>[documentRow(received)])
    await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:`<style>body{display:flex;height:95vh}
      main{width:75%;display:flex;flex-direction:column;min-height:0}main>header{position:relative;z-index:5;flex:0 0 40px;display:flex;align-items:center;justify-content:flex-end}aside{width:24%}</style><main data-odyssey-page="spreadsheet">
      <header><div data-ework-spreadsheet-actions="sheet"></div></header>
      <div data-conversation-scroll><div data-ework-spreadsheet-view="sheet"></div></div></main>
      <aside id="odyssey-right-workspace-panel"><div data-knowledge-panel-host data-knowledge-panel-session="sheet"></div></aside>`}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content:script})
    await page.locator('body[data-ework-spreadsheet-session=sheet]').waitFor()
    const activity=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sherlock.sidebar.activity.v2')||'{}'))
    expect(await activity()).toEqual({})
    await drag(other.id,'.ew-sheet-empty')
    await page.locator('.ew-workspace-drop-toast:not([hidden])').waitFor()
    expect(await page.locator('.ew-workspace-drop-toast').textContent()).toBe('此处不支持该文件格式。')
    expect(await page.evaluate(()=>window.otherDrops)).toBe(0)
    expect(store.load(key).workbook).toBeNull()
    await page.locator('.ew-workspace-drop-toast').waitFor({state:'hidden'})
    const toolbarMounts = await page.locator('.ew-sheet-chrome').evaluateHandle(root => {
      const ribbons = []
      let loadingFrame = false
      const observer = new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (!node.classList?.contains('ew-sheet-ribbon')) continue
          ribbons.push(node)
          requestAnimationFrame(() => {
            const grid = root.parentElement?.querySelector('.ew-sheet-grid[aria-busy=true]')
            if (grid?.querySelector('.ew-sheet-opening-grid')?.getClientRects().length && !grid.querySelector('canvas')) loadingFrame = true
          })
        }
      })
      observer.observe(root,{childList:true})
      return () => {
        observer.disconnect()
        return {loadingFrame, count:ribbons.length, retained:ribbons[0] === root.querySelector('.ew-sheet-ribbon')}
      }
    })
    await drag(local.id,'.ew-sheet-empty')
    await page.locator('.ew-sheet-tab [data-value=sheet-2]').waitFor()
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor()
    expect(await toolbarMounts.evaluate(finish => finish())).toEqual({loadingFrame:true,count:1,retained:true})
    await toolbarMounts.dispose()
    expect(await page.locator('.ew-sheet-tab [aria-selected=true]').getAttribute('data-value')).toBe('sheet-1')
    expect(await page.locator('[data-field=address]').inputValue()).toBe('A1')
    const visibleTools = page.locator('.ew-sheet-ribbon-tools button:visible')
    const initialTools = await visibleTools.count()
    await page.setViewportSize({width:720,height:750})
    await expect.poll(() => visibleTools.count()).toBeLessThan(initialTools)
    const toolbar = await page.locator('.ew-sheet-ribbon').boundingBox()
    const side = await page.locator('#odyssey-right-workspace-panel').boundingBox()
    expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(side.x)
    await page.locator('.ew-sheet-ribbon [data-value=overflow]').click()
    await page.locator('.ew-sheet-menu [data-value=functions]').waitFor()
    await page.keyboard.press('Escape')
    await page.setViewportSize({width:1250,height:750})
    await expect.poll(() => visibleTools.count()).toBe(initialTools)
    const original = store.load(key).workbook
    const imported=await activity();expect(imported.sheet).toEqual(expect.any(Number))
    expect(original.sheets['sheet-1'].cellData[21][3].v).toBe(4.58)
    const secondSheet = page.locator('.ew-sheet-tab [data-value=sheet-2]')
    await secondSheet.click()
    await page.waitForFunction(() => document.querySelector('.ew-sheet-tab [data-value=sheet-2]')?.getAttribute('aria-selected') === 'true')
    const setMode = mode => page.locator('main').evaluate((root, next) => { root.dataset.odysseyPage = next }, mode)
    await setMode('chat')
    await page.locator('.ew-sheet').waitFor({state:'detached'})
    await setMode('spreadsheet')
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor()
    expect(await secondSheet.getAttribute('aria-selected')).toBe('true')
    expect(await activity()).toEqual(imported)
    await page.locator('.ew-sheet-tab [data-value=sheet-1]').click()
    await page.locator('.knowledge-panel-location-label').click()
    await page.getByRole('button',{name:'他人共享',exact:true}).click()
    await page.locator('.knowledge-panel-directory').filter({hasText:'全部文件'}).click()
    const lock = page.locator('[data-ework-spreadsheet-actions] [data-action=view-mode]')
    await lock.click()
    await drag(received.id,'.ew-sheet-grid canvas:visible')
    await page.waitForFunction(()=>document.querySelector('.ew-sheet-status-text')?.textContent.includes('只读'))
    expect(store.load(key).workbook.id).toBe(original.id)
    await lock.click()
    await page.locator('[data-field=formula]').fill('拖入前的编辑')
    await drag(received.id,'.ew-sheet-grid canvas:visible')
    await page.waitForFunction(()=>document.querySelector('[data-action=sheet]')?.textContent==='Sheet1')
    expect(store.load(key).workbook.sheets['sheet-1'].cellData[1]).toMatchObject({0:{v:'000001'},1:{v:12.5}})
    const edited=await activity();expect(edited.sheet).toBeGreaterThan(imported.sheet)
    await page.locator('[data-ework-spreadsheet-actions] [data-value=book]').click()
    await page.locator('[data-value=recent-books]').click()
    await page.getByRole('menuitemradio',{name:local.name}).click()
    await page.locator('.ew-sheet-tab [data-value=sheet-2]').waitFor()
    expect(store.load(key).workbook.id).toBe(original.id)
    expect(store.load(key).workbook.sheets['sheet-1'].cellData[0][0].v).toBe('拖入前的编辑')
    expect(await activity()).toEqual(edited)
    expect(await page.evaluate(()=>window.otherDrops)).toBe(0)
    await page.locator('[data-knowledge-panel-host]').evaluate(host=>{host.dataset.knowledgePanelSession='different'})
    await drag(received.id,'.ew-sheet-grid canvas:visible')
    expect(store.load(key).workbook.id).toBe(original.id)
    expect(await page.evaluate(()=>window.otherDrops)).toBe(1)
    // The conversation slot may reuse its host element when switching sessions.
    context.sessionId='different'
    await page.locator('[data-ework-spreadsheet-view]').evaluate(host=>{host.dataset.eworkSpreadsheetView='different'})
    await page.locator('body[data-ework-spreadsheet-session=different] .ew-sheet-empty').waitFor()
    await row(received.id).evaluate(element=>{element.dataset.homeGuideFileSource='test-guide'})
    await drag(received.id,'.ew-sheet-empty')
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor()
    expect((await activity()).different).toBeUndefined()
    expect(store.load({...key,sessionId:'different'}).workbook.name).toBe(received.name)
    expect(store.load(key).workbook.id).toBe(original.id)
  } finally { await page.close() }
}, 30000)

it('checks the source metadata, active session, lock, and revision before committing', async () => {
  const {request,store,context,state} = fixture('guards')
  const input = {...key,generation:context.generation,revision:0,id:received.id,label:received.name}
  const drop = fields => request('import-knowledge',{...input,...fields})
  await expect(drop({label:'wrong.xlsx'})).rejects.toThrow('文件已变化')
  await expect(drop({id:'invalid'})).rejects.toThrow('知识库')
  state.beforeRead=()=>{context.sessionId='other'}
  await expect(drop()).rejects.toThrow('已切换')
  context.sessionId=key.sessionId
  state.beforeRead=()=>{state.writable=false}
  await expect(drop()).rejects.toThrow('只读')
  expect(store.load(key)).toMatchObject({revision:0,workbook:null})
  state.writable=true
  state.beforeRead=()=>{}
  await request('create',{...input,name:'当前编辑'})
  await expect(drop()).rejects.toThrow('工作簿已变化')
  expect(store.load(key).workbook.name).toBe('当前编辑')
})

it('shows the workbook skeleton, exposes a failed load for retry, and restores the saved grid', async () => {
  const {request}=fixture('opening-workbook')
  await request('create',{...key,generation:'view',revision:0,name:'恢复原有数据'})
  const page = await browser.newPage()
  let release, reads=0
  const gate = new Promise(resolve => {release=resolve})
  try {
    await page.exposeFunction('requestSheet',async(action,input)=>{
      if(action==='load' && ++reads===1){await gate;throw Error('工作簿恢复失败样本')}
      return request(action,input)
    })
    await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:'<main style="position:relative;height:600px" data-odyssey-page="spreadsheet"><div data-ework-spreadsheet-view="sheet"></div></main>'}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content:script})
    const opening=page.locator('.ew-sheet-opening[aria-busy=true] .ew-sheet-opening-grid')
    const areas=(root,grid,prefix='.ew-sheet-')=>({tools:root.locator(prefix+'ribbon'),formula:root.locator(prefix+'formula'),grid,tabs:root.locator(prefix+'tabs'),status:root.locator(prefix+'status')})
    await opening.waitFor()
    const loading=await editorOpeningLayout(page,'spreadsheet','opening',areas(page.locator('.ew-sheet-opening'),opening,'.ew-sheet-opening-'))
    expect(await page.getByRole('button',{name:'新建空白工作簿'}).count()).toBe(0)
    release()
    await page.getByRole('alert').filter({hasText:'工作簿恢复失败样本'}).waitFor()
    expect(await opening.count()).toBe(0)
    await page.getByRole('button',{name:'重试'}).click()
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor()
    expect(await page.locator('.ew-sheet-grid').getAttribute('aria-busy')).toBeNull()
    expectEditorLayout(loading,await editorOpeningLayout(page,'spreadsheet','ready',areas(page.locator('.ew-sheet'),page.locator('.ew-sheet-grid'))))
    expect(reads).toBe(2)
  } finally {release();await page.close()}
})

it('removes the history cover once the saved workbook opens, even with an unrelated busy child',async()=>{
  const {request}=fixture('history-workbook')
  await request('create',{...key,generation:'view',revision:0,name:'历史工作簿'})
  const page=await browser.newPage({viewport:{width:940,height:660}})
  let finish
  const gate=new Promise(resolve=>{finish=resolve})
  try {
    await page.exposeFunction('requestSheet',async(action,input)=>{
      if(action==='load')await gate
      return request(action,input)
    })
    await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',body:
      '<main class="pI_x6G_centerCol" style="position:relative;height:600px" data-odyssey-page="spreadsheet"><div data-ework-spreadsheet-view="sheet"></div></main>'}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content:script})
    await page.evaluate(()=>{
      window.openWorkbookHistory()
      document.querySelector('.ew-sheet-components').setAttribute('aria-busy','true')
    })
    const cover=page.locator('[data-session-opening-id="sheet"]')
    await cover.waitFor()
    expect(await page.locator('.ew-sheet-empty .ew-sheet-opening').count()).toBe(1)
    finish()
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor()
    await cover.waitFor({state:'detached',timeout:1800})
    expect(await page.locator('.ew-sheet-empty .ew-sheet-opening').count()).toBe(0)
    expect(await page.locator('.ew-sheet-components').getAttribute('aria-busy')).toBe('true')
    await page.getByRole('textbox',{name:'单元格地址'}).click()
  }finally{finish();await page.close()}
})

it('opens a new workbook without painting the editor’s empty welcome while creation is pending', async () => {
  const {request,store} = fixture('new-workbook')
  const page = await browser.newPage()
  let finishCreate
  const gate = new Promise(resolve => {finishCreate = resolve})
  try {
    await page.exposeFunction('requestSheet', async (action, input) => {
      if (action === 'create') await gate
      return request(action,input)
    })
    await page.route('http://localhost/**',route=>route.fulfill({contentType:'text/html',
      body:'<main style="height:600px" data-odyssey-page="spreadsheet"><div data-ework-spreadsheet-view="sheet"></div></main>'}))
    await page.goto('http://localhost/')
    await page.evaluate(() => {window.initialOfficeProject = {}})
    await page.addScriptTag({content:script})
    const opening=page.getByRole('status',{name:'正在打开表格…'})
    await opening.waitFor()
    expect(await opening.innerText()).toBe('')
    expect(await page.getByRole('button',{name:'新建空白工作簿',exact:true}).count()).toBe(0)
    expect(store.load(key).workbook).toBeNull()
    finishCreate()
    await page.locator('.ew-sheet-grid canvas:visible').first().waitFor({timeout:6000})
    expect(await page.getByRole('button',{name:'新建空白工作簿',exact:true}).count()).toBe(0)
    expect(store.recent(key)).toHaveLength(1)
  } finally {finishCreate();await page.close()}
})

it.each([
  ['spreadsheet',{...local},'normal'],
  ['presentation',{...local,name:'投委会研究简报.pptx'},'normal'],
  ['spreadsheet',{...local},'interrupted'],
  ['presentation',{...local,name:'投委会研究简报.pptx'},'interrupted']
])('accepts a Knowledge file in the %s welcome (%s, %s OS drag)', async (mode,file,platformDrag) => {
  const page = await browser.newPage({viewport:{width:1200,height:800}})
  try {
    await page.exposeFunction('snapshot',()=>({folders:[],documents:[{source:'upload',updatedAt:1,size:200,saved:false,starred:false,...file}]}))
    await page.exposeFunction('received',()=>[])
    await page.setContent('<div class="pI_x6G_centerCol" style="width:800px;height:700px"></div><aside style="position:absolute;left:810px;right:10px;top:20px;height:740px" id="odyssey-right-workspace-panel"><div data-knowledge-panel-host></div></aside>')
    await page.addScriptTag({content:script})
    await page.evaluate(app=>window.openOfficeWelcome(app),mode)
    const row = page.locator('[data-knowledge-file-id="'+file.id+'"] .knowledge-panel-name')
    const target = page.locator('#ew-app-welcome-title')
    if (platformDrag === 'interrupted') {
      // macOS can deliver a real press and movement without producing a drop.
      await page.evaluate(() => document.addEventListener('dragstart', event => {
        if (event.isTrusted) event.preventDefault()
      }, true))
      const source = await row.boundingBox()
      const destination = await target.boundingBox()
      await page.mouse.move(source.x + 8, source.y + 9)
      await page.mouse.down()
      await page.mouse.move(destination.x + 12, destination.y + 12)
      await page.mouse.up()
    } else {
      await row.dragTo(target)
    }
    expect(await page.evaluate(()=>({app:window.welcomeApp,file:window.welcomeFile}))).toEqual({app:mode,file:{id:file.id,label:file.name}})
  } finally {await page.close()}
})
