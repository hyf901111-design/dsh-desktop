import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'
import { officeFixture } from './digital-office-fixture'

const html = `<!doctype html><html lang="zh"><body style="margin:0">
  <aside data-dsh-sidebar-root style="width:60px"></aside>
  <main class="pI_x6G_centerCol" style="position:absolute;left:60px;right:400px;top:6px;height:888px">
    <article class="wSkVaW_root" data-odyssey-page="home"><div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></article>
  </main>
  <aside id="odyssey-right-workspace-panel" style="position:fixed;right:0;top:0;width:390px;height:900px;background:white">
    <button id="tab">对话</button><button id="other">资料</button><button id="fold">收起</button>
    <section data-research-conversation-panel data-research-active="true" style="height:calc(100% - 34px);display:flex">
      <div data-conversation-scroll><div data-research-conversation-host>原有对话</div>
        <div data-research-composer-host><textarea id="original">原来的草稿</textarea></div>
      </div>
    </section>
  </aside></body></html>`
const main = `
import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
import { setFactoryProfile } from './src/preload/app-factory/catalog'
import { mountAppFactory } from './src/preload/app-factory/workspace'
setFactoryProfile('fixture')
const host = new WorkspaceSurfaceHost(document)
mountAppFactory(document, host, () => '')
const container = document.getElementById('odyssey-right-workspace-panel')
const resident = () => container.querySelector('[data-research-conversation-panel]')
const show = () => {
  container.hidden=false
  resident().dataset.researchActive='true'
  resident().inert=false
}
document.addEventListener('sherlock:app-factory-show-chat', e => { if(e.detail?.ensureTab) show() })
document.getElementById('tab').onclick = show
document.getElementById('fold').onclick = () => container.hidden=true
document.getElementById('other').onclick = () => { resident().dataset.researchActive='false';resident().inert=true }
window.backHome=()=>host.close('app-factory')
window.openOffice = () => window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:'${digitalEfundAppId}'}}))
window.openOffice()
`
it('links the installed 3D scene, participant messages and feedback exclusively to the resident conversation tab', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const client = await build({
    stdin: { contents: main, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    write: false,
    format: 'iife',
    target: 'chrome120',
    plugins: [
      {
        name: 'fixture',
        setup(ctx) {
          ctx.onResolve({ filter: /\?(raw|inline)$/ }, (a) => ({
            path: resolve(a.resolveDir, a.path.split('?')[0]!),
            namespace: a.path.endsWith('?raw') ? 'raw' : 'inline',
          }))
          ctx.onLoad({ filter: /.*/, namespace: 'raw' }, async (a) => ({
            loader: 'text',
            contents: await readFile(a.path, 'utf8'),
          }))
          ctx.onLoad({ filter: /.*/, namespace: 'inline' }, async (a) => ({
            loader: 'text',
            contents: 'data:image/svg+xml,' + encodeURIComponent(await readFile(a.path, 'utf8')),
          }))
          ctx.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'ipc' }))
          ctx.onLoad({ filter: /.*/, namespace: 'ipc' }, () => ({
            contents: 'export const ipcRenderer={invoke:async(channel,...args)=>window.native(channel,args)}',
          }))
        },
      },
    ],
  })
  const f = officeFixture()
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  // Reserve browser chrome space below the 1550 × 900 client fixture.
  // macOS Chromium clips OOPIF hit testing to the native content height.
  const page = await browser.newPage({ viewport: { width: 1550, height: 1000 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', (e: Error) => errors.push(e.message))
  page.on('console', (m: any) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 170))
  })
  const capture = async (name: string) => {
    if (process.env.OFFICE_SHOTS)
      await page.screenshot({
        clip: { x: 0, y: 0, width: 1550, height: 900 },
        path: resolve(process.env.OFFICE_SHOTS, 'od-' + name + '.png'),
      })
  }
  page.setDefaultTimeout(12500)
  const scene = page.frameLocator('iframe[data-digital-office=scene]')
  const pane = page.frameLocator(
    '#odyssey-right-workspace-panel [data-research-conversation-panel] > iframe[data-digital-office=conversation]',
  )
  const thread = pane.locator('#panel')
  try {
    await page.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
        : (errors.push('unexpected request'), r.abort()),
    )
    await page.exposeFunction('native', (channel: string, args: unknown[]) => {
      if (channel === 'app-factory:digital-office') return pages
      if (channel === 'app-factory:digital-office-request') return f.service.request(args[0], args[1])
      if (channel === 'app-factory:project' && args[0] === 'conversations') return []
      throw Error('Unexpected IPC ' + channel)
    })
    // A light system and a dark client at midday should still show the night office.
    await page.emulateMedia({ colorScheme: 'light' })
    await page.clock.setFixedTime(new Date(2026, 11, 25, 12))
    await page.goto('http://localhost/')
    await page.evaluate(() => (document.documentElement.dataset.odysseyTheme = 'dark'))
    await page.addScriptTag({ content: client.outputFiles[0]!.text })
    await scene.locator('#view[data-ready][data-projection=overview]').waitFor()
    await scene.getByText('全体 3', { exact: true }).waitFor()
    expect(await scene.locator('#meeting,#panel,#room-feed,#speech-balloon').count()).toBe(0)
    expect(await page.locator('#original').isVisible()).toBe(false)
    expect(await page.locator('iframe[data-digital-office=scene]').getAttribute('sandbox')).toBe('allow-scripts')
    await pane.locator('#opinion').waitFor()
    const theme = async (value: string) => {
      await expect.poll(() => scene.locator('html').getAttribute('data-odyssey-theme')).toBe(value)
      await expect.poll(() => pane.locator('html').getAttribute('data-odyssey-theme')).toBe(value)
    }
    // Read the actual WebGL output, not just a marker on the surrounding page.
    const brightness = async () => {
      const bounds = await scene.locator('#view').boundingBox()
      const bitmap = await page.screenshot({ clip: bounds })
      return page.evaluate(
        async (data: string) => {
          const image = await createImageBitmap(await (await fetch(data)).blob())
          const canvas = document.createElement('canvas')
          canvas.width = 60
          canvas.height = 52
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(image, 0, 0, 60, 52)
          image.close()
          function luminance(x: number, y: number, w: number, h: number) {
            const pixels = ctx.getImageData(x, y, w, h).data
            let sum = 0
            for (let i = 0; i < pixels.length; i += 4)
              sum += pixels[i] * 0.21 + pixels[i + 1] * 0.72 + pixels[i + 2] * 0.07
            return sum / (w * h)
          }
          return { background: luminance(0, 0, 4, 4), office: luminance(23, 15, 15, 14) }
        },
        'data:image/png;base64,' + bitmap.toString('base64'),
      )
    }
    await theme('dark')
    await scene.locator('#view').press('Space')
    await capture('dark')
    const night = await brightness()
    expect(night.background).toBeLessThan(56)
    const text = scene.locator('#message')
    const send = scene.locator('#send')
    expect(await send.isDisabled()).toBe(true)
    await text.fill('只验证主题切换时草稿保留')
    expect(await send.isEnabled()).toBe(true)
    const body = await scene.locator('#composer').boundingBox()
    const button = await send.boundingBox()
    const input = await text.boundingBox()
    const who = await scene.locator('#recipient').boundingBox()
    expect(body.height).toBe(126)
    expect(button.width).toBe(30)
    expect(input.y + input.height).toBeLessThanOrEqual(who.y)
    expect(Math.abs(who.y + who.height / 2 - button.y - button.height / 2)).toBeLessThan(1)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.clock.setFixedTime(new Date(2026, 11, 25, 0, 20))
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await theme('light')
    await expect.poll(async () => (await brightness()).background).toBeGreaterThan(184)
    expect((await brightness()).office).toBeGreaterThan(night.office + 10)
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    await capture('light')
    await page.evaluate(() => {
      delete document.documentElement.dataset.odysseyTheme
      document.body.setAttribute('data-ds-dark-theme', '')
    })
    await theme('dark')
    await expect.poll(async () => (await brightness()).background).toBeLessThan(56)
    expect(await text.inputValue()).toBe('只验证主题切换时草稿保留')
    await text.fill('')
    await scene.locator('#view').press('Space')
    await capture('start')
    await page.click('#other')
    await scene.locator('#view').press('m')
    await pane.getByRole('button', { name: '回到办公室' }).waitFor()
    await pane.getByRole('button', { name: '回到办公室' }).click()
    await pane.getByRole('button', { name: '查看会议现场' }).waitFor()
    await scene.locator('#recipient').click()
    await thread.locator('[data-peer=reader]').click()
    await pane.locator('#direct-text').fill('个人任务')
    await expect.poll(() => scene.locator('#message').inputValue()).toBe('个人任务')
    await pane.locator('#direct button').click()
    await thread.locator('[data-act=confirm]').waitFor()
    expect(f.delivered).toEqual([])
    await thread.locator('[data-act=confirm]').click()
    await pane.getByText('已收到，请继续。', { exact: true }).waitFor()
    await capture('direct')
    await thread.locator('[data-act=all]').click()
    await scene.locator('#message').fill('请整理一份演示议程')
    await scene.locator('#send').click()
    await thread.locator('[data-act=confirm]').waitFor()
    await thread.locator('textarea.brief').nth(1).fill('演练需求与环节')
    expect(f.delivered).toEqual([])
    await capture('preview')
    await thread.locator('[data-act=confirm]').click()
    await pane.getByText('本轮协作成果', { exact: true }).first().waitFor({ timeout: 30000 })
    expect(f.delivered).toHaveLength(4)
    expect(f.delivered.join('')).toContain('演练需求与环节')
    await capture('report')
    await pane.locator('#opinion').fill('调整到 20 分钟')
    await page.click('#fold')
    expect(await scene.locator('#meeting,#panel,#room-feed,#speech-balloon').count()).toBe(0)
    await scene.locator('#view').press('m')
    await pane.locator('#opinion').waitFor()
    expect(await pane.locator('#opinion').inputValue()).toBe('调整到 20 分钟')
    await pane.locator('#adjust').click()
    await pane.locator('#assignments textarea').nth(1).fill('只负责收尾')
    await capture('assign')
    await pane.locator('#speak').click()
    await pane.locator('.amendment').getByText('只负责收尾').first().waitFor()
    await expect.poll(() => f.delivered.length, { timeout: 22000 }).toBe(8)
    await pane.getByText('本轮协作成果', { exact: true }).last().waitFor({ timeout: 22000 })
    expect(f.delivered.slice(4).every((q) => q.includes('调整到 20 分钟'))).toBe(true)
    expect(await scene.locator('body').innerText()).not.toMatch(/只负责收尾|协作成果|会议反馈/)
    await capture('changes')
    await page.evaluate(() => {
      const p = document.querySelector('[data-research-conversation-panel]')!
      const clone = p.cloneNode(true) as HTMLElement
      clone.querySelector('iframe')?.remove()
      p.replaceWith(clone)
    })
    await pane.locator('.amendment').first().waitFor()
    await theme('dark')
    await page.evaluate(() => (window as any).backHome())
    await page.locator('#original').waitFor()
    expect(await page.locator('#original').inputValue()).toBe('原来的草稿')
    expect(await page.locator('iframe[data-digital-office]').count()).toBe(0)
    await page.evaluate(() => (window as any).openOffice())
    await pane.locator('.amendment').first().waitFor()
    expect(f.delivered).toHaveLength(8)
    expect(errors).toEqual([])
  } catch (e) {
    await capture('error')
    console.error(errors, f.routes.slice(0, 10), f.delivered.length)
    throw e
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 105000)
