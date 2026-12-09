import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('shows a static layer cue with reduced motion and clears it when leaving the canvas', async () => {
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  const browser = await playwright.chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page = await browser.newPage({reducedMotion:'reduce'})
    await page.setContent('<body data-workspace-surface="image-factory"><div id="app"></div></body>')
    await page.addStyleTag({path:resolve('src/preload/image-factory/style.css')})
    const bundle = await build({
      stdin:{resolveDir:process.cwd(), loader:'jsx', contents:`
        import {createRoot} from 'react-dom/client'
        import {flushSync} from 'react-dom'
        import {LiveLayerHighlight, useLiveLayerHighlights} from './src/preload/image-factory/live-layer-highlights'
        const root = createRoot(document.getElementById('app'))
        function Board({scene}) {
          const {listeners, highlightLiveLayers} = useLiveLayerHighlights(document, 'owner', scene)
          window.flash = (...args) => flushSync(() => highlightLiveLayers(...args))
          return <div className="if-raster">
            <button id="layer" style={{position:'relative',width:100,height:40}}>Title<LiveLayerHighlight listeners={listeners} layerId="title"/></button>
            <LiveLayerHighlight listeners={listeners} layerId="image" imageStyle={{left:120,top:0,width:50,height:40}}/>
          </div>
        }
        window.openScene = scene => flushSync(() => root.render(<Board scene={scene}/>))
        window.unmountBoard = () => flushSync(() => root.unmount())
        window.openScene('one')
      `}, jsx:'automatic', bundle:true,write:false,format:'iife',platform:'browser',
    })
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const observed = await page.evaluate(() => {
      const title = document.querySelector('#layer')
      const marker = () => title.querySelector('[data-live-layer-highlight]')
      title.focus()
      window.flash('other','one',['title'])
      const wrongOwner = !!marker()
      window.flash('owner','one',['title','image'], 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
      const first = marker(), style = getComputedStyle(first)
      const reduced = [style.animationName, style.outlineStyle, style.pointerEvents]
      const before = document.querySelector('[data-live-layer-highlight="image"] img')
      const imageHidden = before === null
      const rect = first.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.x + 5, rect.y + 5) === title
      window.flash('owner','one',['title'])
      const restarted = !!marker() && marker() !== first && document.activeElement === title
      window.openScene('two')
      return {wrongOwner, reduced, imageHidden, hit, restarted, afterSwitch:!!marker()}
    })
    expect(observed).toEqual({wrongOwner:false,reduced:['none','solid','none'],imageHidden:true,hit:true,restarted:true,afterSwitch:false})
    await page.evaluate(() => {
      window.flash('owner','two',['title'])
      document.body.dataset.workspaceSurface = 'conversation'
      document.dispatchEvent(new Event('sherlock:workspace-surface-change'))
    })
    await page.waitForFunction(() => !document.querySelector('[data-live-layer-highlight]'))
    await page.evaluate(() => {
      document.body.dataset.workspaceSurface = 'image-factory'
      window.flash('owner','two',['title'])
      window.unmountBoard()
    })
    expect(await page.locator('[data-live-layer-highlight]').count()).toBe(0)
  } finally { await browser.close() }
})
