import {editorOpeningLayout, expectEditorLayout} from './helpers/editor-opening-layout'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PNG } from 'pngjs'
import { createServer } from 'vite'
import { expect, it } from 'vitest'
import { ImageFactoryCanvases } from '../src/main/state/image-factory-canvases'

function coloredPoint(png, color, bounds = { x:0, y:0, width:png.width, height:png.height }) {
  const rgb = [1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
  const matches = (x,y) => rgb.every((byte,i)=>png.data[(y*png.width+x)*4+i]===byte) &&
    png.data[(y*png.width+x)*4+3]===255
  for (let y=Math.ceil(bounds.y)+12;y<bounds.y+bounds.height-12;y++) {
    for (let x=Math.ceil(bounds.x)+12;x<bounds.x+bounds.width-12;x++) {
      // Stay clear of resize handles and the anti-aliased boundary of each fill.
      if ([[0,0],[-2,0],[2,0],[0,-2],[0,2]].every(([dx,dy])=>matches(x+dx,y+dy))) return {x,y}
    }
  }
}

// Chromium's native color chooser is OS-owned. Dispatch its normal commit to the
// actual input so React, the undo stack, and the native persistence path all run.
async function chooseColor(input, color) {
  await input.focus()
  await input.evaluate(async (node,value)=>{
    for (const next of ['#264086','#427cb3','#aa75bb',value]) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,next)
      node.dispatchEvent(new Event('input',{bubbles:true}))
      await new Promise(requestAnimationFrame)
    }
    node.dispatchEvent(new Event('change',{bubbles:true}))
    node.blur()
  },color)
}

it('edits the clicked logo or background independently and keeps those colors across undo, reopening and PNG export', async () => {
  const dir = await mkdtemp(join(tmpdir(),'image-brand-color-'))
  const identity = () => ({ owner:'test-owner', generation:1 })
  const scope = 'brand-probe'
  let storage = new ImageFactoryCanvases(join(dir,'canvases'),identity)
  const container = { kind:'brand', id:randomUUID(), asset:'container-left', x:.06, y:.11, width:.42, height:.19 }
  const sibling = { ...container, id:randomUUID(), x:.51 }
  const block = { kind:'shape', id:randomUUID(), x:.08,y:.5,width:.24,height:.18,color:'#bba021' }
  const graphic = { kind:'brand', id:randomUUID(), x:.54,y:.48,width:.27,height:.28,asset:'graphic-top' }
  const imageLayer={kind:'image',id:randomUUID(),assetId:randomUUID(),mediaType:'image/png'}
  const image=PNG.sync.write(new PNG({width:800,height:600,fill:true}))
  const scene = { version:1,id:randomUUID(),width:800,height:600,title:'品牌图形测试',layers:[imageLayer,container,sibling,block,graphic] }
  const server = await createServer({configFile:false,root:process.cwd(),cacheDir:join(dir,'vite'),logLevel:'error',
    server:{host:'127.0.0.1',port:0,hmr:false},esbuild:{jsx:'automatic'},optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']}})
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH ?
    await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  let browser, exported
  try {
    await storage.write({epoch:1,scope,canvas:scene,image})
    await server.listen()
    browser=await playwright.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
    const page=await browser.newPage({viewport:{width:1420,height:920},reducedMotion:'reduce'})
    page.setDefaultTimeout(5000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    let resumeRead
    const pendingRead = new Promise(resolve => {resumeRead = resolve})
    await page.exposeFunction('readCanvas',async id=>{await pendingRead;return storage.read(id)})
    await page.exposeFunction('writeCanvas',value=>storage.write(value))
    await page.exposeFunction('saveImage',bytes=>{exported=PNG.sync.read(Buffer.from(bytes));return {cancelled:false}})
    const url=new URL('brand-colors',server.resolvedUrls.local[0]).href
    await page.route(url,route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`
      <style>body{margin:0}.pI_x6G_centerCol{position:fixed;inset:12px 16px}</style>
      <main class="pI_x6G_centerCol"></main>
      <script type="module">
        import { WorkspaceSurfaceHost } from '/src/preload/workspace-surface-host.ts'
        import { mountImageFactory } from '/src/preload/image-factory/view.tsx'
        const app=mountImageFactory(document,new WorkspaceSurfaceHost(document),{
          storage:{read:window.readCanvas,write:window.writeCanvas,adopt:async()=>false},
          save:({data})=>window.saveImage(Array.from(data))
        })
        document.addEventListener('sherlock:image-factory-request-session',()=>document.dispatchEvent(
          new CustomEvent('sherlock:image-factory-session',{detail:{sessionId:'brand-probe'}})))
        document.addEventListener('sherlock:image-factory-request-task-state',()=>document.dispatchEvent(
          new CustomEvent('sherlock:image-factory-task-state',{detail:{active:'brand-probe',
            tabs:[{scope:'brand-probe',title:'品牌图形测试'}],busy:false}})))
        app.openInSession('brand-probe')
      </script>`}))
    await page.addInitScript(()=>{
      const decode=HTMLImageElement.prototype.decode
      HTMLImageElement.prototype.decode=async function(){
        if(this.src.startsWith('blob:') && !sessionStorage.getItem('held-first-canvas-raster')){
          sessionStorage.setItem('held-first-canvas-raster','true')
          HTMLImageElement.prototype.decode=decode
          await new Promise(resolve=>{window.finishFirstDecode=resolve})
        }
        return decode.call(this)
      }
    })
    await page.goto(url)
    const opening = page.locator('.if-canvas-opening[aria-busy=true] .if-opening-artboard')
    await opening.waitFor()
    const loading=await editorOpeningLayout(page,'image','opening',{tools:page.locator('.if-opening-toolbar'),stage:page.locator('.if-stage'),viewport:page.locator('.if-opening-scroll'),status:page.locator('.if-canvas-status')})
    expect(await page.locator('.if-gallery:visible').count()).toBe(0)
    resumeRead()
    const artwork=opening.locator('.if-opening-artwork')
    await artwork.waitFor()
    const decoding=await editorOpeningLayout(page,'image-decode','opening',{raster:artwork})
    await page.evaluate(()=>window.finishFirstDecode())
    const layer = item => page.locator('[data-brand-layer-id="'+item.id+'"]')
    const screenshot = async item => PNG.sync.read(await layer(item).screenshot())
    const diskLayer = async item => (await storage.read(scope)).canvas.layers.find(layer=>layer.id===item.id)
    const control = name=>page.getByLabel(name,{exact:true})
    await layer(block).waitFor().catch(async error=>{throw Error([error.message,...errors].join('\n'))})
    expect(await opening.count()).toBe(0)
    expectEditorLayout(loading,await editorOpeningLayout(page,'image','ready',{tools:page.locator('.if-toolbar'),stage:page.locator('.if-stage'),viewport:page.locator('.if-stage-scroll'),status:page.locator('.if-canvas-status')}))
    expectEditorLayout(decoding,await editorOpeningLayout(page,'image-decode','ready',{raster:page.locator('.if-raster')}))
    const undo=page.getByRole('button',{name:'上一步',exact:true})
    const redo=page.getByRole('button',{name:'下一步',exact:true})
    await layer(block).click()
    await chooseColor(control('色块填充色'),'#ad355c')
    await expect.poll(async()=>(await diskLayer(block)).color).toBe('#ad355c')

    await undo.click()
    await expect.poll(async()=>(await diskLayer(block)).color).toBe(block.color)
    await redo.click()
    await expect.poll(async()=>(await diskLayer(block)).color).toBe('#ad355c')

    const unmodified=await screenshot(container)
    const mark=coloredPoint(unmodified,'#ffffff'), background=coloredPoint(unmodified,'#005096')
    expect(mark).toBeDefined()
    expect(background).toBeDefined()
    await layer(container).click({position:mark})
    const palette=page.getByRole('group',{name:'品牌配色'})
    expect(await palette.getByRole('button',{name:'标识',exact:true}).getAttribute('aria-pressed')).toBe('true')
    // Dragging back to the opening color should preserve both history branches.
    await chooseColor(control('标识颜色'),'#ffffff')
    await undo.click()
    await expect.poll(async()=>(await diskLayer(block)).color).toBe(block.color)
    await layer(block).click()
    await chooseColor(control('色块填充色'),block.color)
    expect(await redo.isEnabled()).toBe(true)
    await redo.click()
    await expect.poll(async()=>(await diskLayer(block)).color).toBe('#ad355c')
    await layer(container).click({position:mark})
    await chooseColor(control('标识颜色'),'#d6248e')
    await expect.poll(async()=>(await diskLayer(container)).colors).toEqual({mark:'#d6248e'})
    await layer(container).click({position:background})
    expect(await palette.getByRole('button',{name:'背景',exact:true}).getAttribute('aria-pressed')).toBe('true')
    await chooseColor(control('背景颜色'),'#33ad72')
    const colors={mark:'#d6248e',background:'#33ad72'}
    await expect.poll(async()=>(await diskLayer(container)).colors).toEqual(colors)
    await undo.click()
    await expect.poll(async()=>(await diskLayer(container)).colors).toEqual({mark:'#d6248e'})
    await redo.click()
    await expect.poll(async()=>(await diskLayer(container)).colors).toEqual(colors)
    const originalGraphic=await screenshot(graphic)
    const ink=coloredPoint(originalGraphic,'#005096')
    expect(ink).toBeDefined()
    await layer(graphic).click({position:ink})
    await chooseColor(control('图形颜色'),'#7435cc')
    await expect.poll(async()=>(await diskLayer(graphic)).colors).toEqual({mark:'#7435cc'})
    await undo.click()
    await expect.poll(async()=>(await diskLayer(graphic)).colors).toBeUndefined()
    await redo.click()
    await expect.poll(async()=>(await diskLayer(graphic)).colors).toEqual({mark:'#7435cc'})

    storage=new ImageFactoryCanvases(join(dir,'canvases'),identity)
    await page.reload()
    const restored=await screenshot(container)
    for (const color of Object.values(colors)) expect(coloredPoint(restored,color)).toBeDefined()
    expect((await diskLayer(sibling)).colors).toBeUndefined()
    await page.getByRole('button',{name:'导出',exact:true}).click()
    await page.getByRole('menuitem',{name:'PNG',exact:true}).click()
    await expect.poll(()=>exported?.width).toBe(scene.width)
    expect(exported.height).toBe(scene.height)
    for(const [item,palette] of [[container,Object.values(colors)],[sibling,['#ffffff','#005096']],[block,['#ad355c']],[graphic,['#7435cc']]]) {
      const bounds={x:item.x*scene.width,y:item.y*scene.height,width:item.width*scene.width,height:item.height*scene.height}
      for(const color of palette)expect(coloredPoint(exported,color,bounds),'exported '+item.kind+' '+color).toBeDefined()
    }
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
    await server.close()
    await rm(dir,{recursive:true,force:true})
  }
},45000)
