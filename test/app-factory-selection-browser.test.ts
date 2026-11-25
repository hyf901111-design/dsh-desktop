import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {expect, it} from 'vitest'

const orders = `<!doctype html><main class="od-app">
  <table role="grid" aria-label="订单"><tbody>
    <tr aria-selected="false"><td><button>订单甲</button></td><td>已发货</td></tr>
    <tr aria-selected="false"><td><button>订单乙</button></td><td>待发货</td></tr>
  </tbody></table></main><script>
  for (const button of document.querySelectorAll('td button')) button.onclick = () => {
    for (const row of document.querySelectorAll('tbody tr')) {
      const selected = row.contains(button)
      row.classList.toggle('od-selected', selected)
      row.setAttribute('aria-selected', String(selected))
    }
  }
  </script>`

it('highlights the selected order across the row in either client theme and keeps keyboard focus visible', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({entryPoints:['src/preload/app-factory/runtime.ts'], bundle:true, format:'iife',
    globalName:'factory', loader:{'.css':'text'}, write:false})
  const browser = await playwright.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page = await browser.newPage()
    await page.route('https://factory.test/', (route:any) => route.fulfill({contentType:'text/html',body:'<main></main>'}))
    await page.goto('https://factory.test/')
    await page.addScriptTag({content:source.outputFiles[0]!.text})
    await page.evaluate((html:string) => { (window as any).factory.mountAppFactoryPreview(document.querySelector('main'),html) },orders)
    const frame = page.frameLocator('iframe')
    const selected = frame.getByRole('row',{selected:true})
    const first = frame.getByRole('button',{name:'订单甲'})
    await first.press('Enter')
    expect(await selected.textContent()).toContain('订单甲')
    expect(await first.evaluate((button:HTMLElement) => button.matches(':focus-visible') && getComputedStyle(button).outlineStyle !== 'none')).toBe(true)

    for (const theme of ['light','dark']) {
      await page.evaluate((value:string) => { document.documentElement.dataset.odysseyTheme = value },theme)
      await frame.locator('html[data-odyssey-theme="' + theme + '"]').waitFor()
      expect(await selected.evaluate((row:HTMLElement) => {
        const swatch = document.createElement('span')
        swatch.style.color = 'var(--od-accent-soft)'
        document.body.append(swatch)
        const fill = getComputedStyle(swatch).color
        swatch.remove()
        const style = getComputedStyle(row)
        return {
          nativeFill:style.backgroundColor === fill,
          cellsShowFill:[...row.children].every(cell => getComputedStyle(cell).backgroundColor === 'rgba(0, 0, 0, 0)'),
          edgesMatch:style.borderLeft === style.borderRight,
          shadow:style.boxShadow, before:getComputedStyle(row,'::before').content, after:getComputedStyle(row,'::after').content
        }
      })).toEqual({nativeFill:true,cellsShowFill:true,edgesMatch:true,shadow:'none',before:'none',after:'none'})
    }
    await frame.getByRole('button',{name:'订单乙'}).click()
    expect(await selected.textContent()).toContain('订单乙')
    expect(await first.evaluate((button:HTMLElement) => button.closest('tr')!.classList.contains('od-selected'))).toBe(false)
    await page.emulateMedia({forcedColors:'active'})
    await expect.poll(() => selected.evaluate((row:HTMLElement) => getComputedStyle(row).outlineStyle)).toBe('solid')
  } finally { await browser.close() }
})
