import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import type { FactoryBoardData } from '../src/preload/app-factory/board'
import type { ProjectDraft } from '../src/shared/app-factory-projects'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

async function launchBoardBrowser() {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const entry = await build({
    entryPoints: ['src/preload/app-factory/board.ts'], bundle: true, write: false, format: 'iife',
    globalName: 'factoryBoard',
    plugins: [{ name: 'raw-css', setup(ctx) {
      ctx.onResolve({ filter: /\.css\?raw$/ }, args => ({ path: resolve(args.resolveDir, args.path.replace(/\?raw$/, '')), namespace: 'raw' }))
      ctx.onLoad({ filter: /.*/, namespace: 'raw' }, async args => ({ loader: 'text', contents: await readFile(args.path, 'utf8') }))
    } }]
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  return { browser, entry }
}

async function clickBoardTool(page: any, action: string) {
  const bar = page.getByRole('toolbar', {name:'原型画板工具'})
  const button = bar.locator('[data-action="'+action+'"]')
  if (await button.isVisible()) await button.click()
  else {
    await bar.getByRole('button', {name:'更多工具'}).click()
    await page.getByRole('menu', {name:'更多工具'}).locator('[data-action="'+action+'"]').click()
  }
}

it('reads and saves native prototype batches with stable layers, a single undo, and an optimistic revision', async () => {
  const { browser, entry } = await launchBoardBrowser()
  try {
    const page = await browser.newPage()
    await page.route('http://localhost/**', (route: any) => route.fulfill({ contentType: 'text/html',
      body: '<body style="margin:0"><main style="width:800px;height:600px"></main></body>' }))
    await page.goto('http://localhost/')
    await page.addScriptTag({ content: entry.outputFiles[0]!.text })
    await page.evaluate(() => {
      const scope = window as any
      const viewport = { x: -40, y: -20, zoom: 2 }
      const geometry = { x: 0, y: 30, width: 100, height: 40 }
      scope.started = 0
      scope.nativeBoard = scope.factoryBoard.mountFactoryBoard(document.querySelector('main'), {
        viewport, items: [
          { ...geometry, id: 'send', kind: 'button', text: '发送' },
          { ...geometry, x: 220, id: 'remove', kind: 'rect' },
          { ...geometry, id: 'attachment', kind: 'document',
            asset: { id: 'asset-id', name: '需求.pdf', mime: 'application/pdf', size: 123,
              path: '/private/attachment.pdf', excerpt: 'private document contents' } },
          { ...geometry, id: 'line', kind: 'connector', style: 'straight',
            start: { x: 100, y: 50, anchor: { itemId: 'send', side: 'right', fraction: 0.5 } },
            end: { x: 220, y: 50, anchor: { itemId: 'remove', side: 'left', fraction: 0.5 } } },
          ...Array.from({ length: 41 }, (_, i) => ({ ...geometry, x: i * 20, id: `layer-${i}`, kind: 'rect' }))
        ]
      }, async (data: FactoryBoardData, edited: boolean, rollback: boolean) => {
        scope.currentBoard = data
        if (rollback) return
        if (edited) scope.started++
        if (scope.nextSave && edited) {
          await scope.nextSave
          scope.nextSave = undefined
        }
        localStorage.setItem('native-board', JSON.stringify(data))
      })
    })
    const stored = (): Promise<FactoryBoardData | null> => page.evaluate(() => JSON.parse(localStorage.getItem('native-board') || 'null'))
    const read = (offset = 0) => page.evaluate((index: number) => (window as any).nativeBoard.readPrototype(index), offset)
    const prototype = await read()
    expect(prototype).toMatchObject({ total: 45, nextOffset: 40, visible: { x: 20, y: 10, width: 400 } })
    expect(prototype.items[0]).toMatchObject({ id: 'send', kind: 'button', editable: true, text: '发送', x: 0 })
    expect(prototype.items[2]).toMatchObject({ id: 'attachment', editable: false, name: '需求.pdf' })
    expect(JSON.stringify(prototype)).not.toMatch(/private document contents|\/private\/|asset-id/)
    expect((await read(prototype.nextOffset)).items.map((item: any) => item.id)).toEqual([
      'layer-36', 'layer-37', 'layer-38', 'layer-39', 'layer-40'
    ])
    const save = page.evaluate(async () => {
      const scope = window as any
      scope.basis = scope.nativeBoard.prototypeRevision()
      try {
        await scope.nativeBoard.editPrototype([
          { action: 'update', id: 'send', text: '不应显示' }, { action: 'remove', id: 'attachment' }
        ], scope.basis)
        throw Error('locked layer was changed')
      } catch (error) {
        if (String(error).includes('locked layer was changed')) throw error
      }
      scope.nextSave = new Promise<void>((resolve, reject) => { scope.resolveSave = resolve; scope.rejectSave = reject })
      return scope.nativeBoard.editPrototype([
        { action: 'update', id: 'send', text: '提交', x: 45 },
        { action: 'remove', id: 'remove' },
        { action: 'add', kind: 'checkbox', x: 200, y: 200, text: '保存', checked: true }
      ], scope.basis).then((receipt: unknown) => { scope.receipt = receipt; return receipt })
    })
    await page.waitForFunction(() => (window as any).started === 1)
    const item = (id: string) => page.locator(`[data-item="${id}"]`)
    await item('send').getByText('提交').waitFor({ state: 'attached' })
    expect(await stored()).toBeNull()
    expect(await page.evaluate(() => (window as any).receipt)).toBeUndefined()
    await page.evaluate(() => (window as any).resolveSave())
    const receipt = await save
    expect(receipt).toMatchObject({ saved: true, updated: 1, removed: 1, revision: 1 })
    expect(receipt.created).toHaveLength(1)
    expect(receipt.created[0]).toMatch(/^[0-9a-f-]{36}$/i)
    await expect.poll(async () => (await stored())?.items.find(layer => layer.id === 'line')).toMatchObject({
      start: { x: 145, y: 50, anchor: { itemId: 'send', side: 'right' } }
    })
    expect((await read()).items.find((layer: any) => layer.id === 'line').end).toEqual({ x: 220, y: 50 })
    expect(await item(receipt.created[0]).getAttribute('data-checked')).toBe('true')
    expect(await item('remove').count()).toBe(0)
    await clickBoardTool(page, 'undo')
    expect(await item(receipt.created[0]).count()).toBe(0)
    expect(await item('remove').count()).toBe(1)
    expect((await read()).items[0]).toMatchObject({ text: '发送', x: 0 })
    expect((await read()).items.find((layer: any) => layer.id === 'line').end.anchor.itemId).toBe('remove')
    expect(await page.evaluate(async () => {
      const scope = window as any
      try {
        await scope.nativeBoard.editPrototype([{ action: 'update', id: 'send', text: '过期的修改' }], scope.receipt.revision)
        return false
      } catch { return true }
    })).toBe(true)
    expect(await page.evaluate(async () => {
      const scope = window as any
      const basis = scope.nativeBoard.prototypeRevision()
      document.querySelector<HTMLButtonElement>('[data-action="plus"]')!.click()
      if (scope.nativeBoard.prototypeRevision() !== basis) return false
      scope.nextSave = Promise.reject(Error('save failed'))
      try {
        await scope.nativeBoard.editPrototype([{ action: 'update', id: 'send', text: '失败的修改' }], basis)
        return false
      } catch { return true }
    })).toBe(true)
    expect((await read()).items[0]).toMatchObject({ text: '发送' })
    expect((await stored())?.items[0]).toMatchObject({ text: '发送' })
    await clickBoardTool(page, 'redo')
    expect((await read()).items[0]).toMatchObject({ text: '提交' })
  } finally { await browser.close() }
}, 20000)

it('fits a single toolbar to the center pane and keeps overflow, its submenus and keyboard focus usable', async () => {
  const {browser, entry} = await launchBoardBrowser()
  try {
    const page = await browser.newPage({viewport:{width:1200,height:700}})
    page.setDefaultTimeout(3500)
    await page.route('http://localhost/**',(route:any)=>route.fulfill({contentType:'text/html; charset=utf-8',body:`
      <style>html{--left:64px;--right:0px}main{position:fixed;inset:8px var(--right) 8px var(--left)}
      aside{position:fixed;right:0;top:300px;width:var(--right);overflow:hidden}textarea{width:95%}</style>
      <main class="od-app-factory" data-dark="false"></main><aside><textarea aria-label="对话"></textarea></aside>`}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content:entry.outputFiles[0]!.text})
    await page.evaluate(()=>{
      const scope=window as any, model=scope.factoryBoard.emptyFactoryBoard()
      scope.factoryBoard.mountFactoryBoard(document.querySelector('main'),model,(value:FactoryBoardData, edited:boolean)=>{scope.data=value;scope.edited=edited})
    })
    const bar=page.getByRole('toolbar'), stage=page.getByRole('region',{name:'原型画板'})
    const more=bar.getByRole('button',{name:'更多工具'})
    const popup=page.getByRole('menu',{name:'更多工具'})
    async function panes(left:number,right:number) {
      await page.evaluate(([a,b]:number[])=>{
        document.documentElement.style.setProperty('--left',a+'px')
        document.documentElement.style.setProperty('--right',b+'px')
      },[left,right])
      await expect.poll(()=>bar.evaluate((node:HTMLElement)=>node.clientWidth)).toBe(1200-left-right)
    }
    const hidden=()=>bar.locator('.af-board-group button[hidden]').evaluateAll((rows:HTMLElement[])=>rows.map(row=>row.dataset.action))
    const focused=()=>page.evaluate(()=>document.activeElement?.getAttribute('aria-label'))

    expect(await more.isVisible()).toBe(false)
    await bar.getByRole('button',{name:'放大'}).focus()
    await panes(240,370)
    await expect.poll(focused).toBe('更多工具')
    await more.press('ArrowDown')
    const hiddenAt590=await hidden()
    expect(await popup.locator('button[data-action]').evaluateAll((rows:HTMLElement[])=>rows.map(row=>row.dataset.action))).toEqual(hiddenAt590)
    expect(await popup.getByRole('menuitem',{name:'撤销'}).isDisabled()).toBe(true)
    expect(await popup.getByRole('menuitem',{name:'重置为 100%'}).innerText()).toContain('100%')
    await popup.getByRole('menuitem',{name:'放大',exact:true}).click()
    expect(await page.evaluate(()=>[(window as any).data.viewport.zoom,(window as any).edited])).toEqual([1.25,false])
    await more.click()
    await panes(64,370)
    await expect.poll(async()=>(await hidden()).length).toBeLessThan(hiddenAt590.length)
    expect(await popup.locator('button[data-action]').evaluateAll((rows:HTMLElement[])=>rows.map(row=>row.dataset.action))).toEqual(await hidden())
    await popup.press('Escape')
    expect(await focused()).toBe('更多工具')

    await panes(240,630)
    await more.press('ArrowDown')
    const components=popup.getByRole('menuitem',{name:'组件',exact:true})
    await components.press('ArrowRight')
    const child=page.getByRole('menu',{name:'组件',exact:true})
    expect(await focused()).toBe('按钮')
    await child.press('ArrowLeft')
    expect(await focused()).toBe('组件')
    await components.press('Enter')
    await child.getByRole('menuitemradio',{name:'输入框'}).click()
    expect(await stage.getAttribute('data-tool')).toBe('input')
    await clickBoardTool(page,'connections')
    const connections=page.getByRole('menu',{name:'连接线',exact:true})
    await connections.getByRole('menuitemradio',{name:'折线'}).focus()
    await page.keyboard.press('Escape')
    expect(await focused()).toBe('更多工具')
    await more.click()
    await popup.getByRole('menuitem',{name:'连接线',exact:true}).click()
    await connections.getByRole('menuitem',{name:'返回更多工具'}).click()
    expect(await focused()).toBe('连接线')
    await popup.press('End')
    expect(await focused()).toBe('放大')
    await page.keyboard.press('Home')
    await more.click()
    expect(await popup.isVisible()).toBe(false)
    await more.click()
    await page.getByRole('textbox',{name:'对话'}).click()
    expect(await popup.isVisible()).toBe(false)
    expect(await focused()).toBe('对话')
    await stage.press('p')
    expect(await stage.getAttribute('data-tool')).toBe('pen')
    await more.click()
    expect(await popup.getByRole('menuitemradio',{name:'画笔'}).getAttribute('aria-checked')).toBe('true')
    await panes(64,0)
    await expect.poll(()=>more.isVisible()).toBe(false)
    expect(await popup.isVisible()).toBe(false)
    expect(await focused()).toBeTruthy()
    expect(await hidden()).toEqual([])
    await clickBoardTool(page,'rect')
    await stage.click({position:{x:220,y:180}})
    expect(await page.evaluate(()=>(window as any).edited)).toBe(true)
    expect(await bar.evaluate((node:HTMLElement)=>[node.scrollWidth,node.clientWidth])).toEqual([1136,1136])
  } finally { await browser.close() }
},20000)

it('edits prototype controls and keeps straight and elbow ports attached across movement, copies and reload', async () => {
  const {browser,entry}=await launchBoardBrowser()
  const directory=await mkdtemp(resolve(tmpdir(),'board-connections-'))
  let store=new FactoryProjectStore(directory)
  try {
    const page=await browser.newPage({viewport:{width:1024,height:720}})
    page.setDefaultTimeout(3500)
    const owner='prototype-test',id='factory-app-'+crypto.randomUUID()
    const oldArrow={id:'legacy-arrow',kind:'arrow' as const,x:870,y:470,width:50,height:12,originalWidth:50,originalHeight:12,
      points:[{x:0,y:0},{x:50,y:12}]}
    const seed:ProjectDraft={id,owner,name:'控件原型',description:'',icon:'',html:'',revision:0,updatedAt:1,
      board:{items:[oldArrow],viewport:{x:0,y:0,zoom:1}}}
    store.request('save',owner,id,{project:seed,expected:0})
    const read=()=>store.request('load',owner,id) as ProjectDraft
    await page.exposeFunction('loadBoard',()=>read().board)
    await page.exposeFunction('saveBoard',(board:FactoryBoardData)=>{
      const previous=read()
      store.request('save',owner,id,{project:{...previous,board},expected:previous.revision})
    })
    await page.route('http://localhost/**',(r:any)=>r.fulfill({contentType:'text/html; charset=utf-8',
      body:'<body style="margin:0"><main style="height:680px"></main></body>'}))
    const model=():Promise<FactoryBoardData>=>page.evaluate(()=>(window as any).currentBoard)
    async function mount() {
      await page.goto('http://localhost/')
      await page.addScriptTag({content:entry.outputFiles[0]!.text})
      await page.evaluate(async()=>{
        const scope=window as any
        scope.currentBoard=await scope.loadBoard()
        scope.saving=Promise.resolve()
        scope.factoryBoard.mountFactoryBoard(document.querySelector('main'),scope.currentBoard,(data:FactoryBoardData)=>{
          scope.currentBoard=data
          scope.saving=scope.saving.then(()=>scope.saveBoard(data))
        })
      })
    }
    await mount()
    const stage=page.locator('.af-board-stage'), base=await stage.boundingBox()
    const move=(x:number,y:number)=>page.mouse.move(base.x+x,base.y+y)
    const click=(x:number,y:number)=>page.mouse.click(base.x+x,base.y+y)
    const drag=async(x:number,y:number,tx:number,ty:number)=>{await move(x,y);await page.mouse.down();await move(tx,ty);await page.mouse.up()}
    const choose=async(group:string,tool:string)=>{
      await page.getByRole('button',{name:group,exact:true}).click()
      await page.getByRole('menuitemradio',{name:tool,exact:true}).click()
    }
    const find=(kind:string)=>stage.locator('[data-kind="'+kind+'"]')
    for(const [kind,tool,label,text,x,y] of [
      ['button','按钮','按钮标签','提交申请',100,92],['input','输入框','输入框占位文字','请输入工号',400,190],
      ['checkbox','复选框','复选框标签','保存副本',670,365]
    ] as const) {
      await choose('组件',tool);await click(x,y)
      const original = kind === 'button' ? await find(kind).evaluate((button: HTMLElement) => {
        const box = button.getBoundingClientRect(), style = getComputedStyle(button)
        return { x: box.x, y: box.y, width: box.width, height: box.height, background: style.backgroundColor, color: style.color }
      }) : undefined
      await find(kind).dblclick()
      const editor=page.getByRole('textbox',{name:label})
      if (original) expect(await editor.evaluate((input: HTMLElement) => {
        const box = input.getBoundingClientRect(), style = getComputedStyle(input)
        return { x: box.x, y: box.y, width: box.width, height: box.height, background: style.backgroundColor, color: style.color }
      })).toEqual(original)
      await editor.fill(text);await editor.press('Enter')
      expect(await find(kind).innerText()).toContain(text)
    }
    await find('checkbox').click({button:'right'})
    await page.getByRole('menuitem',{name:'设为勾选'}).click()
    expect(await find('checkbox').getAttribute('data-checked')).toBe('true')
    const controls=(await model()).items
    const button=controls.find(i=>i.kind==='button')!,input=controls.find(i=>i.kind==='input')!,checkbox=controls.find(i=>i.kind==='checkbox')!
    expect([button.width,button.height,input.width,input.height]).toEqual([112,38,204,38])
    await choose('连接线','直线')
    await move(213,111)
    expect(await stage.locator('.af-board-port-hint').isVisible()).toBe(true)
    await drag(213,111,399,209)
    await choose('连接线','折线')
    await click(502,228);await move(670,381);await click(670,381)
    const connectors=async()=>(await model()).items.filter(i=>i.kind==='connector')
    let [line,elbow]=await connectors()
    expect(line).toMatchObject({style:'straight',start:{x:212,y:111,anchor:{itemId:button.id,side:'right',fraction:.5}},
      end:{x:400,y:209,anchor:{itemId:input.id,side:'left',fraction:.5}}})
    expect(elbow).toMatchObject({style:'elbow',start:{anchor:{itemId:input.id,side:'bottom'}},end:{anchor:{itemId:checkbox.id,side:'left'}}})
    const lineId=line!.id,elbowId=elbow!.id
    const lineNode=stage.locator('[data-item="'+lineId+'"]')
    const renderedStart=()=>lineNode.locator('[data-connector-part=line]').evaluate((el:SVGPolylineElement)=>{
      const p=el.getPointAtLength(0).matrixTransform(el.getScreenCTM()!),r=el.closest('.af-board-stage')!.getBoundingClientRect()
      return [Math.round(p.x-r.left),Math.round(p.y-r.top)]
    })
    await move(156,110);await page.mouse.down();await move(186,126)
    expect(await renderedStart()).toEqual([242,127])
    await page.mouse.up()
    const handle=await find('button').locator('[data-resize]').boundingBox()
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down()
    await page.mouse.move(handle.x+handle.width/2+40,handle.y+handle.height/2+12)
    expect(await renderedStart()).toEqual([282,133])
    await page.mouse.up()
    line=(await connectors()).find(i=>i.id===lineId)!
    expect(line.start).toMatchObject({x:282,y:133,anchor:{itemId:button.id}})
    const description=await page.evaluate(()=>(window as any).factoryBoard.describeFactoryBoard((window as any).currentBoard))
    expect(description).toContain('输入占位文字「请输入工号」')
    expect(description).toMatch(/复选框.*已勾选/)
    expect(description).toMatch(/直线，从图层 \d+ 按钮「提交申请」的右边连接到图层 \d+ 输入框「请输入工号」的左边/)

    await page.keyboard.press('Control+a');await page.keyboard.press('Control+d')
    const copies=(await model()).items.filter(i=>!controls.some(c=>c.id===i.id) && i.id!==lineId && i.id!==elbowId)
    const copyLine=copies.filter(i=>i.kind==='connector').find(i=>i.style==='straight')!
    expect(copyLine.start.anchor?.itemId).toBe(copies.find(i=>i.kind==='button')!.id)
    expect(copyLine.end.anchor?.itemId).toBe(copies.find(i=>i.kind==='input')!.id)
    expect(copyLine.start.x).toBe(line.start.x+16)
    await page.keyboard.press('Control+z')
    await drag(175,133,195,145)
    const movedGroup=(await connectors()).find(i=>i.id===lineId)!
    expect(movedGroup.start).toMatchObject({x:302,y:145,anchor:{itemId:button.id}})
    expect(movedGroup.end).toMatchObject({x:420,y:221,anchor:{itemId:input.id}})
    await page.keyboard.press('Control+z')
    await click(32,500)
    await find('input').click()
    await page.keyboard.press('Delete')
    const detached=(await connectors()).find(i=>i.id===lineId)!
    expect(detached.end).toEqual({x:400,y:209})
    await page.keyboard.press('Control+z')
    expect((await connectors()).find(i=>i.id===lineId)!.end.anchor?.itemId).toBe(input.id)
    // Select the painted line, move its end to a different port, then reopen the persisted document.
    await click(341,171)
    const endpoint=await lineNode.locator('[data-connector-end=end]').boundingBox()
    await page.mouse.move(endpoint.x+endpoint.width/2,endpoint.y+endpoint.height/2);await page.mouse.down()
    await move(734,365);await page.mouse.up()
    expect((await connectors()).find(i=>i.id===lineId)!.end.anchor).toEqual({itemId:checkbox.id,side:'top',fraction:.5})
    await clickBoardTool(page,'plus')
    const before=await model()
    const expected=[Math.round(before.viewport.x+282*before.viewport.zoom),Math.round(before.viewport.y+133*before.viewport.zoom)]
    expect(await renderedStart()).toEqual(expected)
    await page.evaluate(()=>(window as any).saving)
    store.close()
    store=new FactoryProjectStore(directory)
    await mount()
    expect(await model()).toEqual(before)
    expect((await model()).items.find(i=>i.id===oldArrow.id)).toEqual(oldArrow)
    expect(await find('connector').count()).toBe(2)
    expect(await renderedStart()).toEqual(expected)
    expect(await find('checkbox').getAttribute('data-checked')).toBe('true')
  } finally {await browser.close();store.close();await rm(directory,{recursive:true,force:true})}
},30000)

it('retains taps, short and interrupted pen strokes with their real endpoints across a reload', async () => {
  const { browser, entry } = await launchBoardBrowser()
  try {
    const page = await browser.newPage({viewport: {width: 920, height: 700}})
    await page.route('http://localhost/**', (route: any) => route.fulfill({contentType: 'text/html',
      body: '<body style="margin:0"><main style="width:850px;height:550px"></main></body>'}))
    async function mount() {
      await page.goto('http://localhost/')
      await page.addScriptTag({content: entry.outputFiles[0]!.text})
      await page.evaluate(() => {
        const scope = window as any
        const initial = JSON.parse(localStorage.getItem('ink') || 'null') ?? scope.factoryBoard.emptyFactoryBoard()
        scope.writes = 0
        scope.factoryBoard.mountFactoryBoard(document.querySelector('main'), initial, (board: FactoryBoardData) => {
          scope.writes++
          localStorage.setItem('ink', JSON.stringify(board))
        })
      })
    }
    await mount()
    const model = () => page.evaluate(() => JSON.parse(localStorage.getItem('ink')!) as FactoryBoardData)
    const stage = page.locator('.af-board-stage')
    const pen = page.getByRole('button', {name:'画笔 (P)'})
    const select = page.getByRole('button', {name:'选择 (V)'})
    const selectedItems = stage.locator('[data-selected]')
    const begin = async (x: number, y: number) => { await page.mouse.move(x, y); await page.mouse.down() }
    await pen.click()
    for (const [x,y,dx,dy] of [[100,120,0,0], [130,150,3,-2], [150,180,45,0], [180,210,0,38]]) {
      await begin(x!,y!)
      expect(await selectedItems.count()).toBe(0)
      await page.mouse.move(x!+dx!,y!+dy!,{steps:2})
      expect(await selectedItems.count()).toBe(0)
      await page.mouse.up()
      expect(await selectedItems.count()).toBe(0)
    }
    let ink: FactoryBoardData['items'] = (await model()).items
    expect(ink.map(item => [item.width,item.height])).toEqual([[1,1],[3,2],[45,1],[1,38]])
    expect(ink[0]).toMatchObject({points:[{x:0,y:0}]})
    expect(await stage.locator('polyline').first().getAttribute('points')).toBe('0,0 0,0')
    const cdp = await page.context().newCDPSession(page)
    await begin(210,250)
    await cdp.send('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:257,y:254})
    await cdp.detach()
    expect((await model()).items.at(-1)).toMatchObject({width:47,height:4,points:[{x:0,y:0},{x:47,y:4}]})

    await begin(250,270)
    await page.mouse.move(270,280)
    await stage.evaluate((el: HTMLElement) => el.releasePointerCapture(1))
    await page.mouse.move(310,290)
    await page.mouse.move(890,575)
    await page.mouse.up()
    expect((await model()).items.at(-1)).toMatchObject({width:640,height:305})

    await begin(215,300)
    await page.mouse.move(250,310)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.mouse.up()
    expect((await model()).items).toHaveLength(7)
    expect((await model()).items.at(-1)).toMatchObject({width:35,height:10})
    expect(await page.evaluate(() => (window as any).writes)).toBe(7)
    await page.keyboard.press('Control+z')
    expect((await model()).items).toHaveLength(6)
    expect(await selectedItems.count()).toBe(0)
    await page.keyboard.press('Control+Shift+z')
    expect((await model()).items).toHaveLength(7)
    expect(await selectedItems.count()).toBe(0)

    for (const cancel of ['escape','pointercancel']) {
      await begin(240,320)
      await page.mouse.move(280,335)
      if (cancel === 'escape') await page.keyboard.press('Escape')
      else await stage.dispatchEvent('pointercancel', {bubbles:true,pointerId:1,pointerType:'mouse'})
      await page.mouse.up()
      expect((await model()).items).toHaveLength(7)
      expect(await stage.locator('[data-kind="pen"]').count()).toBe(7)
    }
    // A single hardware update may contain more vertices than the AI's textual summary.
    await begin(110,380)
    await stage.evaluate((el: HTMLElement) => {
      const samples = Array.from({length:160}, (_,i) => ({clientX:110+i*2,clientY:380+i%9}))
      const move = new PointerEvent('pointermove', {bubbles:true,buttons:1,pointerId:1,clientX:428,clientY:386})
      Object.defineProperty(move,'getCoalescedEvents',{value:()=>samples})
      el.dispatchEvent(move)
    })
    await page.mouse.move(430,389)
    await page.mouse.up()
    ink = (await model()).items
    expect(ink.at(-1)).toMatchObject({width:320,height:9})
    expect((ink.at(-1) as {points:unknown[]}).points.length).toBeGreaterThan(150)
    const summary = await page.evaluate(() =>
      (window as any).factoryBoard.describeFactoryBoard(JSON.parse(localStorage.getItem('ink')!)).split('\n').at(-1))
    expect(summary.split(' → ').length).toBeLessThanOrEqual(41)
    await mount()
    expect((await model()).items).toEqual(ink)
    expect(await stage.locator('polyline').count()).toBe(ink.length)
    expect(await stage.locator('polyline').first().getAttribute('points')).toBe('0,0 0,0')
    await pen.click()
    await begin(130,410)
    await page.mouse.move(180,420)
    await mount()
    await page.mouse.up()
    expect((await model()).items.at(-1)).toMatchObject({kind:'pen',width:50,height:10})
    expect(await stage.locator('polyline').count()).toBe(ink.length+1)

    await pen.click()
    await select.click()
    expect(await selectedItems.count()).toBe(0)
    const lastStroke = stage.locator('[data-kind="pen"]').last()
    await lastStroke.click()
    expect(await lastStroke.getAttribute('data-selected')).toBe('')
    expect(await lastStroke.evaluate((element: Element) => getComputedStyle(element).outlineColor)).toBe('rgb(36, 155, 250)')
    await pen.click()
    expect(await selectedItems.count()).toBe(0)
    await select.click()
    expect(await selectedItems.count()).toBe(0)
  } finally { await browser.close() }
}, 30000)

it('draws, edits, moves, zooms and restores prototype objects and dropped files', async () => {
  const { browser, entry } = await launchBoardBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 760 } })
    await page.route('http://localhost/**', (route: any) => route.fulfill({ contentType: 'text/html',
      body: '<body style="margin:0"><main style="width:1000px;height:640px"></main></body>' }))
    async function mount() {
      await page.goto('http://localhost/')
      await page.addScriptTag({ content: entry.outputFiles[0]!.text })
      await page.evaluate(() => {
        const scope = window as any
        scope.factoryBoard.configureFactoryAssetStorage(scope.factoryBoard.createBrowserFactoryAssetStorage())
        const model = JSON.parse(localStorage.getItem('board') || 'null') || scope.factoryBoard.emptyFactoryBoard()
        scope.release = scope.factoryBoard.mountFactoryBoard(document.querySelector('main'), model,
          (value: FactoryBoardData) => localStorage.setItem('board', JSON.stringify(value)))
      })
    }
    await mount()
    const model = () => page.evaluate(() => JSON.parse(localStorage.getItem('board') || '{}') as FactoryBoardData)
    const item = (kind: string) => page.locator('[data-kind="' + kind + '"]')
    const action = (name: string) => clickBoardTool(page, name)
    async function drag(x: number, y: number, endX: number, endY: number) {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(endX, endY, { steps: 4 })
      await page.mouse.up()
    }
    await action('frame')
    await drag(80, 100, 550, 430)
    await action('rect')
    await drag(140, 160, 240, 230)
    await drag(171, 180, 192, 195)
    expect((await model()).items[1]).toMatchObject({ kind: 'rect', x: 161, width: 100, height: 70 })
    const handle = await item('rect').locator('[data-resize]').boundingBox()
    await drag(handle.x + handle.width / 2, handle.y + handle.height / 2, handle.x + 34, handle.y + 24)
    expect((await model()).items[1].width).toBeCloseTo(130, 0)
    await action('text')
    await page.mouse.click(300, 188)
    await page.getByRole('textbox').fill('首页标题')
    await page.getByRole('textbox').press('Control+Enter')
    expect(await item('text').innerText()).toBe('首页标题')
    await item('text').dblclick()
    await page.getByRole('textbox').fill('产品首页')
    await page.getByRole('textbox').press('Control+Enter')
    for (const kind of ['pen', 'arrow']) {
      await action(kind)
      await drag(385, 300, 320, 240)
      expect(await item(kind).locator('polyline').getAttribute('points')).toContain('0,0')
    }
    await action('undo')
    expect(await item('arrow').count()).toBe(0)
    await action('redo')
    expect(await item('arrow').count()).toBe(1)
    await action('pan')
    await drag(730, 490, 760, 510)
    expect((await model()).viewport.x).toBe(30)
    await action('plus')
    expect((await model()).viewport.zoom).toBe(1.25)
    await action('select')
    await page.evaluate(() => {
      const data = new DataTransfer()
      data.items.add(new File(['表单需要姓名和编号'], '需求.md', { type: 'text/markdown' }))
      document.querySelector('.af-board-stage')!.dispatchEvent(new DragEvent('drop', {
        dataTransfer: data, bubbles: true, cancelable: true, clientX: 560, clientY: 280
      }))
    })
    await item('document').waitFor()
    expect(await item('document').innerText()).toContain('表单需要姓名和编号')
    await page.locator('input[type=file]').setInputFiles({
      name: 'icon.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    })
    await item('image').waitFor()
    const saved:FactoryBoardData = await model()
    expect(JSON.stringify(saved)).not.toContain('base64')
    await mount()
    expect(await item('text').innerText()).toBe('产品首页')
    await expect.poll(() => item('image').locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
    await item('document').dblclick()
    expect(await page.locator('dialog pre').innerText()).toBe('表单需要姓名和编号')
    await page.getByRole('button', { name: '关闭预览' }).click()
    const description = await page.evaluate(() => (window as any).factoryBoard.describeFactoryBoard(JSON.parse(localStorage.getItem('board')!)))
    expect(description).toMatch(/文字〔画框 1 内〕[^\n]+产品首页/u)
    expect(description).toMatch(/文档〔跨画框边界〕[^\n]+需求.md/u)
    expect(description).toContain('需求.md')
    expect(description).toContain('表单需要姓名和编号')
    const reopened = await model()
    // Opening the document selects its layer and brings it in front of the image.
    expect(reopened.items).toEqual([...saved.items.filter(i => i.kind !== 'document'), saved.items.find(i => i.kind === 'document')])
    expect(reopened.viewport).toEqual(saved.viewport)
  } finally { await browser.close() }
}, 30000)

it('keeps old, newly drawn and selected frames below overlapping content', async () => {
  const { browser, entry } = await launchBoardBrowser()
  try {
    const page = await browser.newPage({viewport:{width:1080,height:640}})
    await page.route('http://localhost/**',(route:any)=>route.fulfill({contentType:'text/html',
      body:'<main class="od-app-factory" style="height:600px"></main>'}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content:entry.outputFiles[0]!.text})
    await page.evaluate(() => {
      const w = window as any
      // Older projects may have raised a frame after drawing its contents.
      const board: FactoryBoardData = {viewport:{x:0,y:0,zoom:1},items:[
        {id:'control',kind:'button',text:'启动',x:120,y:110,width:120,height:40},
        {id:'old',kind:'frame',text:'旧画框',x:40,y:40,width:240,height:180}
      ]}
      w.description = w.factoryBoard.describeFactoryBoard(board)
      w.factoryBoard.mountFactoryBoard(document.querySelector('main'),board,(next: FactoryBoardData) => { w.board = next })
    })
    const stage = page.getByRole('region',{name:'原型画板'})
    const origin = await stage.boundingBox()
    const move = (x:number,y:number) => page.mouse.move(origin.x+x,origin.y+y)
    const hit = () => stage.evaluate((el:HTMLElement) => {
      const {left,top} = el.getBoundingClientRect()
      return document.elementFromPoint(left+150,top+130)?.closest<HTMLElement>('[data-item]')?.dataset.item
    })
    const order = () => page.evaluate(() => (window as any).board.items.map((item: {id:string}) => item.id))
    expect(await hit()).toBe('control')
    expect(await page.evaluate(() => (window as any).description)).toMatch(/1\. 画框[\s\S]*2\. 按钮〔画框 1 内〕/)
    await clickBoardTool(page,'frame')
    await move(70,70); await page.mouse.down(); await move(315,195)
    expect(await hit()).toBe('control')
    await page.mouse.up()
    const newer = await stage.locator('[data-kind=frame][data-selected]').getAttribute('data-item')
    expect(await order()).toEqual(['old',newer,'control'])
    await move(41,90); await page.mouse.down(); await move(49,96)
    expect(await hit()).toBe('control')
    await page.mouse.up()
    expect(await stage.locator('[data-item=old]').getAttribute('data-selected')).toBe('')
    expect(await order()).toEqual(['old',newer,'control'])
    const handle = await stage.locator('[data-item=old] [data-resize]').boundingBox()
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2)
    await page.mouse.down(); await move(340,260); await page.mouse.up()
    expect(await stage.locator('[data-item=old]').evaluate((el:HTMLElement)=>el.offsetWidth)).toBeGreaterThan(260)
    expect(await hit()).toBe('control')
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+Shift+z')
    expect(await order()).toEqual(['old',newer,'control'])
    await move(150,130); await page.mouse.down(); await page.mouse.up()
    expect(await stage.locator('[data-kind=button]').getAttribute('data-selected')).toBe('')
  } finally { await browser.close() }
})

it.each(['drag','marquee'])('finishes a %s from inside a frame when capture changes before release', async kind => {
  const {browser,entry} = await launchBoardBrowser()
  try {
    const page = await browser.newPage({viewport:{width:850,height:600}, deviceScaleFactor:2.2})
    await page.route('http://localhost/**',(route:any)=>route.fulfill({contentType:'text/html',
      body:'<main class="od-app-factory" style="width:580px;height:460px"></main><aside>对话</aside>'}))
    async function mount() {
      await page.goto('http://localhost/')
      await page.addScriptTag({content:entry.outputFiles[0]!.text})
      await page.evaluate(() => {
        const board = JSON.parse(localStorage.getItem('board') || 'null') ?? {viewport:{x:13,y:20,zoom:1.25},items:[
          {id:'frame',kind:'frame',text:'画框',x:15,y:18,width:280,height:175},
          {id:'rect',kind:'rect',x:52,y:56,width:74,height:45}
        ]}
        ;(window as any).factoryBoard.mountFactoryBoard(document.querySelector('main'),board,
          (next:FactoryBoardData)=>localStorage.setItem('board', JSON.stringify(next)))
      })
    }
    await mount()
    const stage=page.locator('.af-board-stage'), frame=stage.locator('[data-item=frame]'), rect=stage.locator('[data-item=rect]')
    const start=await stage.boundingBox()
    const point=(x:number,y:number)=>({x:start.x+13+1.25*x,y:start.y+20+1.25*y})
    const mouse=async (x:number,y:number)=>{const p=point(x,y);await page.mouse.move(p.x,p.y)}
    const loseCapture=()=>stage.evaluate((el:HTMLElement)=>el.releasePointerCapture(1))
    const selected=()=>stage.locator('[data-selected]').evaluateAll((ns:HTMLElement[])=>ns.map(n=>n.dataset.item))
    if(kind==='drag'){
      const original=await rect.boundingBox()
      await mouse(80,75); await page.mouse.down(); await mouse(100,83); await loseCapture()
      const end=point(520,135) // outside the board, in the same client window
      await page.mouse.move(end.x,end.y,{steps:4}); await page.mouse.up()
      const saved=await rect.boundingBox()
      expect(saved.x-original.x).toBeCloseTo(550,0)
      expect(saved.y-original.y).toBeCloseTo(75,0)
      await mount()
      expect((await rect.boundingBox()).x).toBeCloseTo(saved.x,0)
    }else{
      // A small wobble on clicking blank frame space still selects the frame.
      await mouse(32,31);await page.mouse.down();await mouse(32.8,31.8);await page.mouse.up()
      expect(await selected()).toEqual(['frame'])
      const original=await frame.boundingBox()
      await mouse(36,42);await page.mouse.down();await mouse(74,78)
      await expect.poll(selected).toEqual(['rect'])
      await loseCapture();await mouse(154,115);await page.mouse.up()
      expect(await selected()).toEqual(['rect'])
      expect(await frame.boundingBox()).toEqual(original)
      await mouse(168,125);await page.mouse.down();await mouse(44,46);await page.mouse.up()
      expect(await selected()).toEqual(['rect'])
    }
  }finally{await browser.close()}
})

it('keeps a drawn rectangle after pointer capture moves, persists it, and respects cancellation', async () => {
  const {browser, entry} = await launchBoardBrowser()
  const directory = await mkdtemp(resolve(tmpdir(), 'board-rectangle-'))
  const store = new FactoryProjectStore(directory)
  const owner = 'rectangle-test', id = 'factory-app-' + crypto.randomUUID()
  const draft: ProjectDraft = {owner, id, name:'草稿', description:'', icon:'', html:'', revision:0, updatedAt:1,
    board:{items:[], viewport:{x:0, y:0, zoom:1}}}
  const read = () => store.request('load', owner, id) as ProjectDraft | undefined
  try {
    const page = await browser.newPage({viewport:{width:960, height:620}})
    const errors: string[] = []
    page.on('pageerror', (error: Error) => errors.push(error.message))
    await page.route('http://localhost/**', (route: any) => route.fulfill({contentType:'text/html; charset=utf-8',
      body:'<style>body{margin:0}main{width:760px;height:520px}</style><main class="od-app-factory"></main><aside>对话</aside>'}))
    await page.exposeFunction('loadBoard', () => read()?.board ?? draft.board)
    await page.exposeFunction('saveBoard', (board: FactoryBoardData) => {
      const current = read() ?? draft
      store.request('save', owner, id, {project:{...current, board}, expected:current.revision})
    })
    async function open() {
      await page.goto('http://localhost/')
      await page.addScriptTag({content:entry.outputFiles[0]!.text})
      await page.evaluate(async () => {
        const scope = window as any
        scope.factoryBoard.mountFactoryBoard(document.querySelector('main'), await scope.loadBoard(), scope.saveBoard)
      })
    }
    await open()
    const stage = page.getByRole('region', {name:'原型画板'})
    const bounds = await stage.boundingBox()
    const point = (x: number, y: number) => page.mouse.move(bounds.x+x, bounds.y+y, {steps:3})
    const begin = async (x: number, y: number) => {
      await clickBoardTool(page, 'rect')
      await point(x,y)
      await page.mouse.down()
    }
    const shapes = stage.locator('[data-kind=rect]')
    await begin(274,203)
    await point(198,151)
    expect(await shapes.count()).toBe(1)
    await stage.evaluate((el: HTMLElement) => el.releasePointerCapture(1))
    await point(104,84)
    await page.mouse.up()
    await expect.poll(() => read()?.board.items).toEqual([expect.objectContaining({kind:'rect', x:104, y:84, width:170, height:119})])
    await clickBoardTool(page, 'undo')
    await expect.poll(() => read()?.board.items.length).toBe(0)
    await clickBoardTool(page, 'redo')
    await expect.poll(() => read()?.board.items.length).toBe(1)
    await open()
    expect(await shapes.count()).toBe(1)
    await begin(680,250)
    await point(710,275)
    await stage.evaluate((el: HTMLElement) => el.releasePointerCapture(1))
    await point(800,315)
    await page.mouse.up()
    await expect.poll(() => read()?.board.items.at(-1)).toMatchObject({x:680, y:250, width:120, height:65})
    await begin(300,300)
    await point(350,348)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await begin(300,300)
    await point(350,348)
    await stage.dispatchEvent('pointercancel', {bubbles:true, pointerId:1, pointerType:'mouse'})
    await page.mouse.up()
    expect(await shapes.count()).toBe(2)
    await begin(300,300)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.mouse.up()
    expect(await shapes.count()).toBe(2)
    await begin(300,300)
    await point(352,340)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await page.mouse.up()
    await expect.poll(() => read()?.board.items.at(-1)).toMatchObject({x:300, y:300, width:52, height:40})
    await open()
    expect(await shapes.count()).toBe(3)
    expect(errors).toEqual([])
  } finally {await browser.close(); store.close(); await rm(directory, {recursive:true, force:true})}
})

it('selects across a frame, moves a mixed selection as one edit, and pans independently of the tools', async () => {
  const { browser, entry } = await launchBoardBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 650 } })
    await page.route('http://localhost/**', (route: any) => route.fulfill({ contentType: 'text/html',
      body: '<body style="margin:0"><main class="od-app-factory" data-dark="true" style="width:100%;height:600px"></main>' }))
    await page.goto('http://localhost/')
    await page.addScriptTag({ content: entry.outputFiles[0]!.text })
    const initial: FactoryBoardData = { viewport: { x: 0, y: 0, zoom: 1 }, items: [
      { id: 'frame', kind: 'frame', x: 20, y: 25, width: 410, height: 170, text: '原型' },
      { id: 'rect', kind: 'rect', x: 65, y: 70, width: 65, height: 38 },
      { id: 'text', kind: 'text', x: 160, y: 70, width: 70, height: 36, text: '标题' },
      { id: 'image', kind: 'image', x: 270, y: 70, width: 60, height: 40,
        asset: { id: 'picture', name: '示意图.svg', mime: 'image/svg+xml', size: 92 } },
      { id: 'doc', kind: 'document', x: 485, y: 60, width: 150, height: 80,
        asset: { id: 'brief', name: '说明.md', mime: 'text/markdown', size: 6, excerpt: '资料' } }
    ] }
    await page.evaluate((board: FactoryBoardData) => {
      const w = window as any
      w.factoryBoard.configureFactoryAssetStorage({ read: async () => undefined, write: async () => {} })
      w.board = board
      w.writes = 0
      w.factoryBoard.mountFactoryBoard(document.querySelector('main'), board,
        (next: FactoryBoardData) => { w.board = next; w.writes++ })
    }, initial)
    const stage = page.getByRole('region', { name: '原型画板' })
    const toolbar = page.getByRole('toolbar', { name: '原型画板工具' })
    const model = (): Promise<FactoryBoardData> => page.evaluate(() => (window as any).board)
    const writes = (): Promise<number> => page.evaluate(() => (window as any).writes)
    const selected = (): Promise<string[]> => stage.locator('[data-selected]').evaluateAll((nodes: HTMLElement[]) => nodes.map(n => n.dataset.item!))
    const pointer = async (x: number, y: number) => {
      const rect = await stage.boundingBox()
      const { viewport } = await model()
      await page.mouse.move(rect.x + viewport.x + x * viewport.zoom, rect.y + viewport.y + y * viewport.zoom)
    }
    async function drag(x: number, y: number, endX: number, endY: number) {
      await pointer(x, y)
      await page.mouse.down()
      await pointer(endX, endY)
    }
    const names = await toolbar.locator('.af-board-group button').allTextContents()
    expect(names).toEqual(['菜单', '选择', '平移', '画框', '矩形', '文字', '组件', '连接线', '箭头', '画笔', '图片', '文档', '撤销', '重做', '缩小', '100%', '放大'])
    for (const [dark, background, active] of [['true','rgb(27, 27, 27)','rgb(72, 72, 72)'], ['false','rgb(248, 248, 248)','rgb(220, 220, 220)']]) {
      await page.locator('main').evaluate((el: HTMLElement, value: string) => { el.dataset.dark = value }, dark)
      expect(await stage.evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)).toBe(background)
      expect(await toolbar.locator('[aria-pressed=true]').evaluate((el: HTMLElement) => getComputedStyle(el).backgroundColor)).toBe(active)
    }
    // Start on the empty interior of the frame. Its children, including a
    // partially intersected rectangle, are selectable independently of it.
    await drag(40, 55, 205, 95)
    const marquee = stage.locator('.af-board-marquee')
    expect(await marquee.isVisible()).toBe(true)
    expect(await marquee.evaluate((el: HTMLElement) => getComputedStyle(el).borderTopStyle)).toBe('dashed')
    expect(new Set(await selected())).toEqual(new Set(['rect','text']))
    await page.mouse.up()
    expect(new Set(await selected())).toEqual(new Set(['rect','text']))
    expect(await marquee.isVisible()).toBe(false)
    expect(await stage.locator('[data-item=rect]').evaluate((el: HTMLElement) => getComputedStyle(el).outline)).toBe('rgb(36, 155, 250) solid 2px')
    expect(await writes()).toBe(1)
    expect((await model()).items.slice(-2).map(i => i.id)).toEqual(['rect','text'])
    await page.keyboard.down('Shift')
    await stage.locator('[data-item=text]').click()
    expect(new Set(await selected())).toEqual(new Set(['rect']))
    await stage.locator('[data-item=text]').click()
    await stage.locator('[data-item=image]').click()
    await page.keyboard.up('Shift')
    expect(new Set(await selected())).toEqual(new Set(['rect','text','image']))
    await page.keyboard.down('Meta')
    await drag(247, 136, 154, 62)
    await page.mouse.up()
    await page.keyboard.up('Meta')
    expect(new Set(await selected())).toEqual(new Set(['rect','image']))
    await page.keyboard.down('Meta')
    await stage.locator('[data-item=image]').click()
    await page.keyboard.up('Meta')
    expect(new Set(await selected())).toEqual(new Set(['rect']))
    await page.keyboard.down('Shift')
    await drag(245, 147, 356, 65)
    await page.mouse.up()
    await stage.locator('[data-item=text]').click()
    await page.keyboard.up('Shift')
    expect(new Set(await selected())).toEqual(new Set(['rect','text','image']))

    const beforeDrag = await model(), beforeWrites = await writes()
    await drag(85, 81, 111, 98)
    expect(await writes()).toBe(beforeWrites)
    expect(await stage.locator('[data-item=image]').evaluate((el: HTMLElement) => el.style.translate)).toBe('26px 17px')
    await page.mouse.up()
    const moved = await model()
    for (const item of initial.items) {
      const moving = ['rect','text','image'].includes(item.id)
      expect(moved.items.find(i => i.id === item.id)).toEqual({ ...item, x: item.x + (moving ? 26 : 0), y: item.y + (moving ? 17 : 0) })
    }
    expect(await writes()).toBe(beforeWrites + 1)
    expect(moved.items.at(-1)?.id).toBe('rect')
    await page.keyboard.press('Control+z')
    expect((await model()).items).toEqual(beforeDrag.items)
    await page.keyboard.press('Control+Shift+z')
    expect((await model()).items).toEqual(moved.items)
    await page.keyboard.press('Control+d')
    const copies = (await model()).items.slice(initial.items.length)
    expect(copies.map(item => item.kind)).toEqual(moved.items.slice(-3).map(item => item.kind))
    expect(copies.find(item => item.kind === 'image')).toMatchObject({ asset: { id: 'picture' } })
    expect(new Set(await selected())).toEqual(new Set(copies.map(item => item.id)))
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Delete')
    expect((await model()).items.map(item => item.id)).toEqual(['frame','doc'])
    await page.keyboard.press('Control+z')
    expect((await model()).items).toEqual(moved.items)
    expect(new Set(await selected())).toEqual(new Set(['rect','text','image']))

    const count = await writes()
    await drag(114, 104, 180, 150)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(await stage.locator('[data-item=image]').evaluate((el: HTMLElement) => el.style.translate)).toBe('')
    expect(new Set(await selected())).toEqual(new Set([]))
    await drag(55, 57, 346, 145)
    await page.mouse.up()
    await page.keyboard.down('Shift')
    await drag(435, 210, 330, 119)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.keyboard.up('Shift')
    expect(new Set(await selected())).toEqual(new Set(['rect','text','image']))
    await drag(435, 210, 330, 119)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(new Set(await selected())).toEqual(new Set([]))
    expect(await writes()).toBe(count)
    await page.keyboard.down('Space')
    await drag(114, 104, 145, 122)
    await page.mouse.up()
    await page.keyboard.up('Space')
    expect((await model()).viewport).toMatchObject({ x: 31, y: 18, zoom: 1 })
    await pointer(114, 104)
    await page.mouse.down({ button: 'middle' })
    await pointer(94, 95)
    await page.mouse.up({ button: 'middle' })
    expect((await model()).viewport).toMatchObject({ x: 11, y: 9, zoom: 1 })
    expect((await model()).items).toEqual(moved.items)
    await page.mouse.wheel(20, 30)
    await expect.poll(async () => (await model()).viewport).toMatchObject({ x: -9, y: -21, zoom: 1 })
    const anchor = { x: 360, y: 180 }
    await pointer(anchor.x, anchor.y)
    await page.keyboard.down('Meta')
    await page.mouse.wheel(0, -36)
    await page.keyboard.up('Meta')
    await expect.poll(async () => (await model()).viewport.zoom).toBeCloseTo(Math.exp(.072), 5)
    const zoomed = (await model()).viewport
    expect(zoomed.x + anchor.x * zoomed.zoom).toBeCloseTo(-9 + anchor.x, 4)
    expect(zoomed.y + anchor.y * zoomed.zoom).toBeCloseTo(-21 + anchor.y, 4)
    await page.keyboard.press('Control+a')
    expect(new Set(await selected())).toEqual(new Set(initial.items.map(item => item.id)))
    await page.keyboard.press('Escape')
    expect(new Set(await selected())).toEqual(new Set([]))
    // After a pan and zoom, both the hit-test and the delta still use scene coordinates.
    await drag(55, 57, 346, 145)
    await page.mouse.up()
    expect(new Set(await selected())).toEqual(new Set(['rect','text','image']))

    await page.setViewportSize({ width: 335, height: 650 })
    await toolbar.getByRole('button', {name:'更多工具'}).waitFor()
    const narrow = await toolbar.evaluate((el: HTMLElement) => ({
      width: el.clientWidth, content: el.scrollWidth,
      y: new Set([...el.querySelectorAll('button:not([hidden])')].map(b => Math.round(b.getBoundingClientRect().top))).size
    }))
    expect(narrow.content).toBe(narrow.width)
    expect(narrow.y).toBe(1)
    await toolbar.hover()
    await page.mouse.wheel(0, 1200)
    expect(await toolbar.evaluate((el: HTMLElement) => el.scrollLeft)).toBe(0)
    await clickBoardTool(page,'plus')
    expect((await model()).viewport.zoom).toBeCloseTo(zoomed.zoom * 1.25)
  } finally { await browser.close() }
}, 30000)

it('offers pointer and keyboard menus for the canvas, individual objects and a multi-selection', async () => {
  const {browser, entry} = await launchBoardBrowser()
  try {
    const page = await browser.newPage({viewport: {width: 940, height: 640}})
    page.setDefaultTimeout(5000)
    await page.route('http://localhost/**', (route: any) => route.fulfill({contentType: 'text/html',
      body: '<meta charset="utf-8"><body><main class="od-app-factory" data-dark="false" style="position:absolute;left:40px;top:20px;width:700px;height:460px"></main><button style="position:absolute;top:510px">外部</button></body>'}))
    await page.goto('http://localhost/')
    await page.addScriptTag({content: entry.outputFiles[0]!.text})
    await page.evaluate(() => {
      const api = (window as any).factoryBoard
      api.configureFactoryAssetStorage(api.createBrowserFactoryAssetStorage())
      const data = {viewport: {x: 12, y: 8, zoom: 1.25}, items: [
        {id: 'a', kind: 'rect', x: 35, y: 40, width: 50, height: 40},
        {id: 'b', kind: 'text', x: 180, y: 50, width: 120, height: 40, text: '旧标题'}
      ]}
      ;(window as any).board = data
      api.mountFactoryBoard(document.querySelector('main'), data, (next: unknown) => { (window as any).board = next })
    })
    const model = (): Promise<FactoryBoardData> => page.evaluate(() => (window as any).board)
    const stage = page.getByRole('region', {name:'原型画板'})
    const menu = page.getByRole('menu', {name:'原型画板操作'})
    const row = (name: string) => menu.getByRole('menuitem', {name, exact:true})
    const selection = () => stage.locator('[data-selected]').evaluateAll((nodes: HTMLElement[]) => nodes.map(n => n.dataset.item))
    await page.getByRole('button', {name:'画笔 (P)',exact:true}).click()
    await page.mouse.click(735, 474, {button:'right'})
    expect(await row('插入图片…').isVisible()).toBe(true)
    expect(await row('删除对象').count()).toBe(0)
    expect(await row('撤销').isDisabled()).toBe(true)
    const bounds = await menu.boundingBox()
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(728)
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(468)
    await page.keyboard.press('Escape')
    expect(await menu.count()).toBe(0)
    expect((await model()).items.length).toBe(2)
    await page.getByRole('button', {name:'选择 (V)',exact:true}).click()
    const a = stage.locator('[data-item=a]'), b = stage.locator('[data-item=b]')
    await a.click()
    await b.click({modifiers:['Shift']})
    await a.click({button:'right'})
    expect(new Set(await selection())).toEqual(new Set(['a','b']))
    await row('创建所选对象的副本').click()
    expect((await model()).items.length).toBe(4)
    await stage.press('Control+z')
    await stage.press('Shift+F10')
    await row('删除所选对象').click()
    expect((await model()).items).toEqual([])
    await stage.press('Control+z')
    expect(new Set(await selection())).toEqual(new Set(['a','b']))
    await a.click({modifiers:['Shift']})
    await a.click({button:'right'})
    expect(new Set(await selection())).toEqual(new Set(['a']))
    expect(await row('创建副本').isVisible()).toBe(true)
    await page.getByRole('button',{name:'外部'}).click()
    expect(await menu.count()).toBe(0)
    await b.click({button:'right'})
    await row('编辑文字').click()
    await page.getByRole('textbox').fill('新标题')
    await page.getByRole('textbox').press('Control+Enter')
    expect(await b.innerText()).toBe('新标题')
    const box = await stage.boundingBox()
    const x = box.x + 327, y = box.y + 208
    await page.mouse.click(x, y, {button:'right'})
    expect(new Set(await selection())).toEqual(new Set([]))
    const chooser = page.waitForEvent('filechooser')
    await row('插入文档…').click()
    await (await chooser).setFiles({name:'需求.md', mimeType:'text/markdown', buffer:Buffer.from('画布参考')})
    await expect.poll(async () => (await model()).items.length).toBe(3)
    expect((await model()).items[2]).toMatchObject({kind:'document', x:(327-12)/1.25, y:(208-8)/1.25})
    await stage.locator('[data-kind=document]').click({button:'right'})
    await row('预览文档').click()
    await page.getByRole('dialog').getByText('画布参考').waitFor()
    await page.getByRole('button',{name:'关闭预览'}).click()
    const trigger = page.getByRole('button',{name:'画板菜单'})
    await trigger.focus()
    await trigger.press('ArrowDown')
    await page.getByRole('menu',{name:'画板菜单'}).waitFor()
    await page.keyboard.press('End')
    expect(await page.evaluate(()=>document.activeElement?.textContent)).toContain('缩放至全部内容')
    await page.keyboard.press('Escape')
    expect(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'))).toBe('画板菜单')
  } finally { await browser.close() }
}, 30000)

it('brings the last picked layer forward and restores its order after undo or reopening the draft', async () => {
  const {browser, entry} = await launchBoardBrowser()
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    await page.route('http://localhost/**',(r:any)=>r.fulfill({contentType:'text/html',body:'<body style="margin:0"><main style="width:680px;height:420px"></main></body>'}))
    async function mount() {
      await page.goto('http://localhost/')
      await page.addScriptTag({content:entry.outputFiles[0]!.text})
      await page.evaluate(()=>{
        const w=window as any
        const board = JSON.parse(localStorage.getItem('layers') || 'null') ?? {
          viewport:{x:0,y:0,zoom:1}, items:[35,85,135].map((x,i)=>({
            id:['a','b','c'][i], kind:'rect', x, y:60, width:170, height:80
          }))
        }
        localStorage.setItem('layers',JSON.stringify(board))
        w.factoryBoard.mountFactoryBoard(document.querySelector('main'),board,
          (value:FactoryBoardData)=>localStorage.setItem('layers',JSON.stringify(value)))
      })
    }
    await mount()
    const stage=page.getByRole('region',{name:'原型画板'})
    const bounds=await stage.boundingBox(), y=bounds.y+100
    const top=()=>page.evaluate((y:number)=>document.elementFromPoint(161,y)?.closest<HTMLElement>('[data-item]')?.dataset.item,y)
    const order=()=>page.evaluate(()=>(JSON.parse(localStorage.getItem('layers')!) as FactoryBoardData).items.map(i=>i.id))
    expect(await top()).toBe('c')
    await page.mouse.move(55,y);await page.mouse.down()
    expect(await top()).toBe('a')
    await page.keyboard.press('Escape');await page.mouse.up()
    expect(await top()).toBe('c')
    expect(await order()).toEqual(['a','b','c'])
    await page.mouse.click(55,y)
    expect(await order()).toEqual(['b','c','a'])
    expect(await top()).toBe('a')
    await stage.press('Control+z')
    expect(await top()).toBe('c')
    await page.mouse.click(55,y)
    await page.keyboard.down('Shift');await page.mouse.click(285,y);await page.keyboard.up('Shift')
    expect(await order()).toEqual(['b','a','c'])
    await page.mouse.click(161,y,{button:'right'})
    const menu=page.getByRole('menu',{name:'原型画板操作'})
    await menu.getByRole('menuitem',{name:'选择重叠对象…'}).click()
    await menu.getByRole('menuitem',{name:'矩形 · 图层 1',exact:true}).click()
    expect(await top()).toBe('b')
    expect(await order()).toEqual(['a','c','b'])
    await mount()
    expect(await top()).toBe('b')
    expect(await order()).toEqual(['a','c','b'])
  } finally {await browser.close()}
},30000)
