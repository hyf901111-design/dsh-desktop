import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { patchFigmaMenuPlacement } from '../scripts/lib/figma-menu-placement.mjs'

it('aligns the shared Menu in settings and body portals without scaling either twice', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const fixture = await build({
    stdin: { resolveDir: process.cwd(), loader: 'jsx', contents: `
      import React, {useState} from 'react'
      import {createRoot} from 'react-dom/client'
      import {Menu} from '@deepseek-ai/dsh-client-ui-primitives'
      function Language() {
        const [open,setOpen] = useState(false)
        return <Menu open={open} portal align="end" className="trigger"
          anchor={<button onClick={()=>setOpen(!open)}>语言</button>}
          items={[{id:'zh',label:'中文'},{id:'en',label:'English'}]}
          onSelect={()=>setOpen(false)} onClose={()=>setOpen(false)} />
      }
      createRoot(document.getElementById('slot')).render(<Language/>)
    ` },
    bundle: true, write: false, loader: {'.css':'empty'},
    plugins: [{name: 'menu-placement', setup(builder) {
      builder.onLoad({filter: /dsh-client-ui-primitives\/lib\/index\.js$/}, ({path}) => ({
        contents: patchFigmaMenuPlacement(readFileSync(path, 'utf8'))
      }))
    }}]
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: {width: 1380, height: 900} })
    page.setDefaultTimeout(3000)
    for (const settings of [true, false]) for (const scale of [1, .72, .55]) {
      const town = scale === 1 ? '' : `data-town-depth="1" style="--town-scale:${scale};--town-offset-x:35px;--town-offset-y:16px"`
      await page.setContent(`<!doctype html><html ${town}><style>
        ${readFileSync('src/preload/app-factory/town-computer-viewport.css','utf8')}
        ${readFileSync('src/preload/figma-settings.css','utf8')}
        body{margin:0}.VOzbGW_overlay{position:fixed;inset:0}
        .trigger{position:absolute;display:inline-flex;left:1020px;top:${settings ? 540 : 772}px}
        .trigger button{width:112px;height:30px}
        [role=menu]{position:fixed;width:240px;height:100px}
      </style><body><div id="root">${settings
        ? '<div class="VOzbGW_overlay"><div class="VOzbGW_panel" aria-modal="true" role="dialog"><div id="slot"></div></div></div>'
        : '<div id="slot"></div>'}</div></body></html>`)
      await page.addScriptTag({content: fixture.outputFiles[0].text})
      const trigger = page.locator('.trigger button')
      await trigger.click()
      const menu = page.locator(settings ? '.VOzbGW_panel > [role=menu]' : 'body > [role=menu]')
      await menu.waitFor()
      const a = await trigger.boundingBox(), b = await menu.boundingBox()
      expect(b.width).toBeCloseTo(240 * scale, 1)
      expect(b.x + b.width).toBeCloseTo(a.x + a.width, 1)
      // The body portal has insufficient space below the button and must flip.
      const gap = settings ? b.y - a.y - a.height : a.y - b.y - b.height
      expect(gap).toBeCloseTo(8 * scale, 1)
      await menu.getByText('English').click()
      await menu.waitFor({state:'detached'})
    }
  } finally { await browser.close() }
}, 20_000)
