import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('projects Shift + arrows from the native workbook into the chat and restores whole-workbook scope on collapse', async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import {mountSpreadsheet} from './src/preload/spreadsheet/view'
      import {blankWorkbook,applyOperations} from './src/shared/spreadsheet/workbook'
      import {installSpreadsheetReferences} from './scripts/lib/spreadsheet-inline-references.mjs'
      const sessionId='keyboard-reference'
      const setCells=(book,range,cells)=>applyOperations(book,[{op:'write',sheetId:'sheet-1',range,cells}])
      let record={revision:1,workbook:setCells(blankWorkbook('book'),'B3:C3',[[43,{formula:'=B3*2'}]])}
      window.saved=[]
      const shell={snapshot:{draft:'',draftRev:0,phase:'plain',occurrences:[]}}
      const sessions={list:{getSnapshot:()=>({current:sessionId}),subscribe:()=>()=>{}}}
      installSpreadsheetReferences({win:window,doc:document,sessions,getInput:()=>shell})
      window.sheetView=mountSpreadsheet(document,{
        request:async (method,args)=>{
          if(method==='load')return {owner:'test',generation:'1',editable:true,recent:[],record}
          if(['save','refresh-calculations'].includes(method)){
            const row=args.workbook.sheets['sheet-1'].cellData[2]
            window.saved.push({method,revision:args.revision,input:row?.[1]?.v,total:row?.[2]?.v})
          }
          return record
        },
        subscribe:(key,fn)=>{
          if(key!=='changed')return
          window.updateValue=()=>{
            record={revision:2,lastAction:'test',workbook:setCells(record.workbook,'B3',[[51]])}
            fn({owner:'test',sessionId,record})
          }
          window.refreshGrid=()=>{
            record={...record,revision:3,lastAction:undefined}
            fn({owner:'test',sessionId,record})
          }
          return ()=>{}
        }
      })
    ` },
    bundle: true, write: false, platform: 'browser', format: 'iife', target: 'chrome140',
    define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.svg': 'dataurl' },
    plugins: [{
      name: 'inline-css',
      setup(builder) {
        builder.onResolve({ filter: /\?raw$/ }, async args => ({
          path: (await builder.resolve(args.path.slice(0, -4), { resolveDir: args.resolveDir, kind: args.kind })).path,
          namespace: 'inline-css'
        }))
        builder.onLoad({ filter: /.*/, namespace: 'inline-css' }, async args => ({
          contents: await readFile(args.path, 'utf8'), loader: 'text'
        }))
      }
    }]
  })
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  const browser = await playwright.chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('http://127.0.0.1/spreadsheet-fixture', route => route.fulfill({ contentType: 'text/html',
      body: `<!doctype html><main data-odyssey-page="spreadsheet" style="position:fixed;inset:0 330px 0 0">
      <header data-ework-spreadsheet-actions style="height:42px"></header><section style="position:absolute;inset:42px 0 0"><div data-ework-spreadsheet-view="keyboard-reference"></div></section></main>
      <aside data-research-composer-host style="position:fixed;inset:0 0 0 auto;width:320px">
        <div data-composer-card><div data-sheet-context-anchor>参考当前表格内容</div>
          <div><div data-input-backdrop></div><textarea data-odyssey-file-reference-session="keyboard-reference"></textarea></div>
        </div>
      </aside>` }))
    await page.goto('http://127.0.0.1/spreadsheet-fixture')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    expect(errors).toEqual([])
    const grid = page.locator('.ew-sheet-grid canvas:visible').first()
    const reference = page.locator('.ew-sheet-pending-reference')
    const wholeWorkbook = page.locator('[data-sheet-context-anchor]')
    await wholeWorkbook.waitFor()
    const editLock=page.locator('[data-action="view-mode"]')
    expect(await editLock.getAttribute('aria-pressed')).toBe('false')
    const openPath=await editLock.locator('path').getAttribute('d')
    await editLock.click()
    await expect.poll(()=>editLock.getAttribute('aria-pressed')).toBe('true')
    expect(await editLock.locator('path').getAttribute('d')).not.toBe(openPath)
    expect(await page.locator('[data-field="formula"]').getAttribute('readonly')).not.toBeNull()
    await editLock.press('Space')
    await expect.poll(()=>editLock.getAttribute('aria-pressed')).toBe('false')
    expect(await page.locator('[data-field="formula"]').getAttribute('readonly')).toBeNull()
    await grid.click({ position: { x: 65, y: 45 } })
    const readCursor = () => page.evaluate(() => window.sheetView.sirenPosition('keyboard-reference', '1'))
    const start = await readCursor()
    expect(start.range).toBe('A1')
    // Deliberately leave the active cell elsewhere. No cell selection,
    // keypress, or clipboard operation should be needed to read a hover.
    await page.evaluate(() => { window.sheetView.sirenWatch(true); window.beforeSpot=document.activeElement })
    const point = { x: 179, y: 102 }
    const inspect = (probe) => page.evaluate(probe => window.sheetView.sirenPosition('keyboard-reference', '1',probe),probe)
    await grid.hover({position:point})
    const pointer = { source:'point', heardAt:Date.now()+5 }
    const first = await inspect(pointer)
    expect(first.range).toBe('A1')
    expect(first.spot?.key).toMatch(/^[B-Z][2-9]$/)
    const shown = await inspect({...pointer,expected:first.spot,indicate:true})
    expect(shown.spot).toEqual(first.spot)
    expect(shown.selectionVersion).toBe(start.selectionVersion)
    await expect.poll(() => page.locator('[data-siren-pointer=office]').count()).toBe(1)
    expect(await page.evaluate(() => document.activeElement===window.beforeSpot)).toBe(true)
    await grid.hover({position:{x:70,y:50}})
    expect((await inspect({...pointer,expected:first.spot})).spot).toBeUndefined()
    const previous={ source:'mark', heardAt:Date.now()+5, expected:first.spot }
    expect((await inspect(previous)).spot).toEqual(first.spot)
    await grid.hover({position:point})
    expect((await inspect({...pointer,expected:first.spot})).spot).toBeUndefined()
    // A value-only revision must not dispose the native grid or enqueue
    // a second user save. Check the actual recalculated formula on it.
    const before = await inspect({source:'point',heardAt:Date.now()+5})
    expect(before.spot.key).toBe('B3')
    const canvas = await grid.elementHandle()
    await page.evaluate(() => window.updateValue())
    await expect.poll(async () => (await readCursor())?.revision).toBe(2)
    const current = await inspect({source:'point',heardAt:Date.now()+5})
    expect(current.range).toBe('A1')
    expect(current.spot?.key).toBe('B3')
    expect(current.spot?.token).not.toBe(before.spot.token)
    expect(await canvas.evaluate(el => el.isConnected)).toBe(true)
    expect(await page.evaluate(() => document.activeElement===window.beforeSpot)).toBe(true)
    expect((await inspect(previous)).spot).toBeUndefined()
    await expect.poll(() => page.evaluate(() => window.saved.some(x=>x.method==='refresh-calculations'&&x.revision===2&&x.input===51&&x.total===102))).toBe(true)
    expect(await page.evaluate(() => window.saved.some(x=>x.method==='save'))).toBe(false)
    // A persisted edit can replace the canvas while the mouse is still
    // over B3. Do not reuse a pre-save contact or require another move.
    await page.evaluate(() => window.refreshGrid())
    await expect.poll(() => canvas.evaluate(el => el.isConnected)).toBe(false)
    await expect.poll(async () => (await inspect({source:'point',heardAt:Date.now()+5}))?.spot?.key).toBe(first.spot.key)
    expect((await inspect({...pointer,expected:first.spot})).spot).toBeUndefined()
    expect((await inspect(previous)).spot).toBeUndefined()
    // Independent ground truth from a subsequent ordinary selection.
    await grid.click({position:point})
    await expect.poll(async () => (await readCursor()).range).toBe(first.spot.key)
    expect((await inspect(previous)).spot).toBeUndefined()
    await page.evaluate(() => window.sheetView.sirenWatch(false))
    await grid.click({ position: { x: 65, y: 45 } })
    await page.keyboard.down('Shift')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => reference.textContent({ timeout: 1000 })).toBe('Sheet1!A1:B1')
    expect(await wholeWorkbook.isVisible()).toBe(false)
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => reference.textContent({ timeout: 1000 })).toBe('Sheet1!A1:B2')
    await page.keyboard.press('ArrowUp')
    await expect.poll(() => reference.textContent({ timeout: 1000 })).toBe('Sheet1!A1:B1')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.up('Shift')
    await wholeWorkbook.waitFor()
    expect(await reference.count()).toBe(0)
    const restored=await readCursor()
    expect(restored.range).toBe(start.range)
    expect(restored.selectionVersion).toBeGreaterThan(start.selectionVersion)
    expect(await readCursor()).toEqual(restored)
    expect(errors).toEqual([])
    await page.keyboard.press('Shift+ArrowRight')
    await reference.waitFor()
    await page.keyboard.press('ArrowRight')
    await wholeWorkbook.waitFor()
    expect(await reference.count()).toBe(0)
  } finally {
    await browser.close()
  }
}, 30000)
