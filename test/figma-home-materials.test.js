import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { afterAll, beforeAll, expect, it } from 'vitest'
import sharp from 'sharp'

// Use the actual stylesheet order: empty-home glass must survive the reading
// stylesheet while ordinary conversation and side-panel inputs stay opaque.
let browser, shellRuntime, nativeControlsCss
beforeAll(async () => {
  const require = createRequire(import.meta.url)
  const native = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const inputCss = [...native.matchAll(/const css(?:\$\d+)? = ("(?:[^"\\]|\\.)*");/g)].map(match => JSON.parse(match[1])).find(css => css.includes('.uV2eYG_add{'))
  const filePlugin = await readFile('test/fixtures/dsh-file-drop-1.0.0-client.js', 'utf8')
  nativeControlsCss = (await readFile(require.resolve('@deepseek-ai/dsh-client-ui-theme/styles/design-platform.css'), 'utf8')) + inputCss + filePlugin.match(/const CSS = `([\s\S]*?)`/)[1]
  const result = await build({
    stdin: { contents: "import {mountDesktopShellStyles} from './src/preload/shell-style'; mountDesktopShellStyles(document)", resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'browser', format: 'iife', write: false,
    plugins: [{ name: 'raw-css', setup(b) {
      b.onResolve({ filter: /\.css\?raw$/ }, a => ({ path: a.path.startsWith('.') ? resolve(a.resolveDir, a.path.slice(0, -4)) : require.resolve(a.path.slice(0, -4)), namespace: 'raw' }))
      b.onLoad({ filter: /.*/, namespace: 'raw' }, async a => ({ contents: 'export default ' + JSON.stringify(await readFile(a.path, 'utf8')), loader: 'js' }))
    } }]
  })
  shellRuntime = result.outputFiles[0].text
  const runtime = process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js'
  const { chromium } = await import(/* @vite-ignore */ pathToFileURL(runtime).href)
  browser = await chromium.launch({ headless: true, executablePath: process.env.SHERLOCK_TEST_CHROMIUM || '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
})
afterAll(async () => { await browser?.close() })
async function setContent(page, html) {
  await page.setContent(html)
  await page.addScriptTag({ content: shellRuntime })
}

it.each(['research', 'presentation', 'spreadsheet-after-presentation'])('keeps an offscreen slide measurement from restyling the whole %s workspace', async view => {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  try {
    const presentation = view !== 'research'
    await setContent(page, `<style>
      /* The browser workspace can mount this rule alongside the desktop shell. */
      .eb-root:has(>.eb-overlay-layer>*) { --eb-titlebar-region:no-drag }
      ${presentation ? await readFile('src/preload/presentation/view.css', 'utf8') : ''}
    </style><body ${presentation ? 'data-ework-presentation-session="deck"' : ''}>
      <main class="pI_x6G_frame">
        <div class="wSkVaW_root" data-odyssey-page="${presentation ? 'presentation' : 'research'}"><header class="wSkVaW_header"></header></div>
        <section>${'<div>内容</div>'.repeat(300)}</section>
      </main>
      <aside data-dsh-panel-host data-odyssey-panel-right="open"><div class="t8lSSG_panel">
        ${presentation ? `<div data-research-composer-host><div data-input-scroll><div class="uV2eYG_grow">
          <div data-input-backdrop></div><textarea placeholder="请输入"></textarea>
        </div></div></div>` : ''}
      </div></aside>
      <div id="measure" style="position:fixed;visibility:hidden;left:-10000px;width:1240px;contain:layout style paint"></div>
    </body>`)
    if (presentation) {
      const colors = await page.evaluate(switchBack => {
        const field = document.querySelector('textarea')
        const backdrop = document.querySelector('[data-input-backdrop]')
        const placeholder = () => getComputedStyle(field, '::placeholder').color
        const before = placeholder()
        backdrop.innerHTML = '<span data-reference-source="presentation-reference">第一页</span>'
        const selected = placeholder()
        backdrop.replaceChildren()
        const after = placeholder()
        if (switchBack) {
          delete document.body.dataset.eworkPresentationSession
          document.querySelector('[data-odyssey-page]').dataset.odysseyPage = 'spreadsheet'
        }
        return { before, selected, after }
      }, view === 'spreadsheet-after-presentation')
      expect(colors.selected).toBe('rgba(0, 0, 0, 0)')
      expect(colors.before).not.toBe(colors.selected)
      expect(colors.after).toBe(colors.before)
    }
    await page.evaluate(() => document.fonts.ready.then(() => document.body.offsetWidth))
    const session = await page.context().newCDPSession(page)
    const counts = []
    session.on('Tracing.dataCollected', ({ value }) => {
      for (const event of value) {
        if (event.name === 'UpdateLayoutTree' && Number.isFinite(event.args?.elementCount)) counts.push(event.args.elementCount)
      }
    })
    const complete = new Promise(resolve => session.once('Tracing.tracingComplete', resolve))
    await session.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' })
    try {
      const width = await page.evaluate(() => {
        const host = document.getElementById('measure')
        const child = document.createElement('div')
        child.textContent = '幻灯片'
        host.append(child)
        const size = child.clientWidth
        child.remove()
        void host.clientWidth
        return size
      })
      expect(width).toBe(1240)
    } finally {
      await session.send('Tracing.end')
      await complete
      await session.detach()
    }
    // Count elements, not milliseconds, so a slow machine has the same budget.
    expect(counts.length).toBeGreaterThan(0)
    expect(Math.max(...counts)).toBeLessThan(100)
  } finally { await page.close() }
})

it('research header keeps its vertical fade at both edges and covers the top-right cutout', async () => {
  const page = await browser.newPage({ viewport: { width: 720, height: 160 }, deviceScaleFactor: 1 })
  try {
    await setContent(page, `<style>
      body { margin:0 }
      .tile { position:absolute; top:0; width:30px; height:140px; background:#00c880 }
      .tile.left { left:85px }
      .tile.right { right:10px }
    </style><body data-ds-dark-theme>
      <main class="pI_x6G_centerCol" style="width:720px;height:160px;margin:0">
        <div class="wSkVaW_root" data-odyssey-page="research" style="display:flex;height:160px">
          <header class="wSkVaW_header" data-srb-session-header></header>
          <div class="wSkVaW_scrollBody" data-research-center style="position:relative;flex:1">
            <i class="tile left"></i><i class="tile right"></i>
          </div>
        </div>
      </main>
    </body>`)
    const bar = await page.locator('header').boundingBox()
    const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const green = (x, y) => data[(Math.round(y) * info.width + Math.round(x)) * info.channels + 1]
    const left = green(bar.x + 100, bar.y + bar.height * .8)
    const right = green(bar.x + bar.width - 25, bar.y + bar.height * .8)
    expect(Math.abs(left - right)).toBeLessThan(6)
    expect(left).toBeGreaterThan(green(bar.x + 100, bar.y + 8) + 20)
    expect(green(bar.x + bar.width - 5, bar.y + 8)).toBeLessThan(80)
  } finally { await page.close() }
})

for (const dark of [false, true]) {
  it(`${dark ? 'dark' : 'light'} homepage command and attachment controls use translucent rest and hover fills`, async () => {
    const page = await browser.newPage({ viewport: { width: 720, height: 700 } })
    try {
      await page.route('**/*', route => route.abort())
      const buttons = prefix => `<button id="${prefix}-command" class="uV2eYG_add" aria-label="命令"><svg width="16" height="16"></svg></button><button id="${prefix}-attachment" class="dsh-paperclip" aria-label="上传文件"><svg width="16" height="16"></svg></button>`
      await setContent(page, `<style>${nativeControlsCss}</style><body ${dark ? 'data-ds-dark-theme' : ''}>
        <main class="pI_x6G_centerCol" style="position:absolute;left:40px;top:20px;width:500px;height:220px;margin:0">
          <div class="wSkVaW_root" data-odyssey-page="home"><div class="uV2eYG_card" style="position:relative;top:54px;display:flex;gap:16px">${buttons('home')}</div></div>
          <section data-odyssey-subagent-panel style="position:absolute;inset:140px 0 auto;height:80px"><div class="wSkVaW_root" data-odyssey-page="home"><div class="uV2eYG_card">${buttons('child')}</div></div></section>
        </main>
        <aside class="sRp_composer" style="position:absolute;left:40px;top:400px"><div class="uV2eYG_card">${buttons('side')}</div></aside>
      </body>`)
      const fill = locator => locator.evaluate(node => getComputedStyle(node).backgroundColor)
      const shadow = locator => locator.evaluate(node => getComputedStyle(node).boxShadow)
      const rest = dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.04)'
      const hover = dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.075)'
      for (const type of ['command', 'attachment']) {
        const button = page.locator('#home-' + type)
        await expect.poll(() => fill(button), { timeout: 1500 }).toBe(rest)
        await button.hover({ timeout: 1500 })
        await expect.poll(() => fill(button), { timeout: 1500 }).toBe(hover)
        const rect = await button.boundingBox()
        expect(rect.width).toBe(30)
        expect(rect.height).toBe(30)
        expect(await button.evaluate(node => getComputedStyle(node).borderRadius)).toBe('50%')
        expect(await shadow(button)).toBe('none')
        expect(await button.locator('svg').evaluate(node => node.getBoundingClientRect().width)).toBe(14)
        expect(await button.evaluate(node => { const r = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })).toBe(true)
        await page.mouse.move(700, 650)
        await expect.poll(() => fill(button), { timeout: 1500 }).toBe(rest)
        expect(await fill(page.locator('#side-' + type))).toMatch(/^rgb\(/)
        expect(await fill(page.locator('#child-' + type))).toMatch(/^rgb\(/)
      }
      expect(await shadow(page.locator('#home-command').locator('..'))).toBe('none')
      expect(await shadow(page.locator('#side-command').locator('..'))).toBe('none')
      expect(await shadow(page.locator('#child-command').locator('..'))).toBe('none')
    } finally { await page.close() }
  }, 12000)

  it(`${dark ? 'dark' : 'light'} homepage panel entry stays readable over bright and dark backgrounds`, async () => {
    const page = await browser.newPage({ viewport: { width: 720, height: 400 } })
    try {
      await page.route('**/*', route => route.abort())
      await setContent(page, `<style>body{margin:0}button{border:0;width:28px;height:28px}.t8lSSG_toggleCluster{position:absolute;z-index:20}.t8lSSG_toggleButton{color:#a0a0a0;background:transparent}</style><body ${dark ? 'data-ds-dark-theme' : ''}>
        <main class="pI_x6G_centerCol" style="width:720px;height:400px;margin:0"><div class="wSkVaW_root" data-odyssey-page="home"></div></main>
        <aside data-dsh-panel-host data-odyssey-panel-right="closed"><div class="t8lSSG_toggleCluster"><button class="t8lSSG_toggleButton" aria-label="展开侧边栏"><svg data-odyssey-panel-toggle width="16" height="16" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor"/><path d="M10 2v12" stroke="currentColor"/></svg></button></div></aside>
      </body>`)
      const button = page.locator('.t8lSSG_toggleButton')
      const expected = dark ? 'rgba(38, 39, 45, 0.78)' : 'rgba(255, 255, 255, 0.8)'
      expect(await button.evaluate(node => getComputedStyle(node).backgroundColor)).toBe(expected)
      expect(await button.evaluate(node => getComputedStyle(node).backdropFilter)).toBe('blur(12px)')
      expect(await button.locator('svg').evaluate(node => getComputedStyle(node).color)).toBe(dark ? 'rgb(245, 245, 245)' : 'rgb(37, 37, 37)')
      await button.hover()
      expect(await button.evaluate(node => getComputedStyle(node).backgroundColor)).toBe(dark ? 'rgba(54, 56, 64, 0.88)' : 'rgba(255, 255, 255, 0.95)')
      await page.mouse.move(360, 200)
      for (const fill of ['#fff', '#090909']) {
        await page.locator('main').evaluate((node, fill) => node.style.setProperty('background', fill, 'important'), fill)
        const rect = await button.boundingBox()
        const {data, info} = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true})
        const at = (Math.round(rect.y + 3) * info.width + Math.round(rect.x + 3)) * info.channels
        const lightness = data[at] * .2126 + data[at + 1] * .7152 + data[at + 2] * .0722
        expect(dark ? lightness < 100 : lightness > 190).toBe(true)
      }
      await page.locator('.wSkVaW_root').evaluate(node => node.dataset.odysseyPage = 'conversation')
      expect(await button.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    } finally { await page.close() }
  })

  it(`${dark ? 'dark' : 'light'} research header overlays the canvas within the compact 44 px bar`, async () => {
    const page = await browser.newPage()
    try {
      await setContent(page, `<body ${dark ? 'data-ds-dark-theme' : ''}>
        <main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="research" style="display:flex;flex-direction:column;height:400px">
          <header class="wSkVaW_header" data-srb-session-header data-odyssey-header-layout="regular"></header>
          <div class="wSkVaW_scrollBody" data-research-center style="flex:1;position:relative"></div>
        </div></main>
      </body>`)
      const result = await page.evaluate(() => {
        const header = document.querySelector('header')
        const canvas = document.querySelector('[data-research-center]')
        const bar = header.getBoundingClientRect()
        return {
          height: bar.height,
          canvasTop: canvas.getBoundingClientRect().top,
          barTop: bar.top,
          barBottom: bar.bottom,
          blur: getComputedStyle(header, '::before').backdropFilter,
          mask: getComputedStyle(header, '::before').maskImage,
          canvasOverlay: getComputedStyle(canvas, '::after').content,
          topHit: document.elementFromPoint(bar.left + 5, bar.top + 5)?.closest('header') === header,
          belowHit: document.elementFromPoint(bar.left + 5, bar.bottom + 5)?.closest('header') === header,
        }
      })
      expect(result.height).toBe(44)
      expect(result.canvasTop).toBe(result.barTop)
      expect(result.barBottom - result.canvasTop).toBe(44)
      expect(result.canvasOverlay).toBe('none')
      expect(result.topHit).toBe(true)
      expect(result.belowHit).toBe(false)
      expect(result.blur).toBe('blur(8px)')
      expect(result.mask).toContain('linear-gradient')
    } finally { await page.close() }
  })

  it(`${dark ? 'dark' : 'light'} home material survives the full cascade and leaves reading surfaces intact`, async () => {
    const page = await browser.newPage()
    try {
      await page.route('**/*', route => route.abort())
      // These display:contents slots and the #root/frame/data-pane ancestry
      // are present in the native app; CSS child combinators still see them.
      await setContent(page, `<body ${dark ? 'data-ds-dark-theme' : ''}>
        <div id="root"><div data-slot="root" style="display:contents">
          <div class="pI_x6G_frame" data-dsh-frame="true">
            <main class="pI_x6G_centerCol" data-pane="conversation">
              <div data-slot="conversation" style="display:contents"><div class="wSkVaW_root" data-odyssey-page="home">
                <div data-slot="conversation.session.header" style="display:contents"><header class="wSkVaW_header" data-srb-session-header data-odyssey-home-header="true" data-odyssey-header-layout="regular"></header></div>
                <div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div>
              </div></div>
              <section data-odyssey-subagent-panel><div class="wSkVaW_root" data-odyssey-page="conversation">
                <div data-slot="conversation.session.header" style="display:contents"><header class="wSkVaW_header" data-srb-session-header data-odyssey-home-header="false"></header></div>
                <div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div>
              </div></section>
            </main>
          </div>
        </div></div>
        <div data-dsh-panel-host data-odyssey-panel-right="closed"><aside class="sRp_composer"><div class="uV2eYG_card"></div></aside></div>
      </body>`)

      const results = await page.evaluate(() => {
        const main = document.querySelector('main'), root = document.querySelector('main .wSkVaW_root'), card = root.querySelector('.uV2eYG_card'), header = root.querySelector('header')
        const measure = () => ({ color: getComputedStyle(card).backgroundColor, blur: getComputedStyle(card).backdropFilter, headerBlur: getComputedStyle(header).backdropFilter, radius: getComputedStyle(main).borderRadius })
        const home = { ...measure(), glassBlur: getComputedStyle(card, '::before').backdropFilter }
        const compactHomeBlurs = ['compact', 'narrow'].map(layout => { header.dataset.odysseyHeaderLayout = layout; return measure().headerBlur })
        header.dataset.odysseyHeaderLayout = 'regular'
        const childBlur = getComputedStyle(document.querySelector('[data-odyssey-subagent-panel] header')).backdropFilter
        document.querySelector('[data-odyssey-panel-right]').setAttribute('data-odyssey-panel-right', 'open')
        const openRadius = measure().radius
        const reading = ['conversation', 'research'].flatMap(page => ['open', 'closed'].map(state => { root.setAttribute('data-odyssey-page', page); document.querySelector('[data-odyssey-panel-right]').setAttribute('data-odyssey-panel-right', state); return measure() }))
        root.setAttribute('data-odyssey-page', 'conversation')
        document.querySelector('[data-odyssey-subagent-panel] .wSkVaW_root').setAttribute('data-odyssey-page', 'home')
        const childHomeParent = measure()
        const childCard = getComputedStyle(document.querySelector('[data-odyssey-subagent-panel] .uV2eYG_card'))
        return { home, openRadius, reading, compactHomeBlurs, childHomeParent, childBlur, childColor: childCard.backgroundColor, childCardBlur: childCard.backdropFilter, sideColor: getComputedStyle(document.querySelector('aside .uV2eYG_card')).backgroundColor }
      })
      expect(results.home).toEqual({
        color: dark ? 'rgba(12, 12, 12, 0.76)' : 'rgba(250, 250, 250, 0.77)',
        blur: 'none', glassBlur: 'blur(18px) saturate(1.12)', headerBlur: 'none', radius: '12px'
      })
      expect(results.openRadius).toBe('16px')
      expect(results.childBlur).toBe('blur(32px)')
      expect(results.compactHomeBlurs).toEqual(['none', 'none'])
      expect(results.childHomeParent).toMatchObject({ headerBlur: 'blur(32px)', radius: '16px' })
      results.reading.forEach((reading, index) => expect(reading).toEqual({ color: dark ? 'rgb(41, 41, 41)' : 'rgb(249, 249, 249)', blur: 'none', headerBlur: index < 2 ? 'blur(32px)' : 'none', radius: '16px' }))
      expect(results.sideColor).toBe(dark ? 'rgb(54, 54, 54)' : 'rgb(255, 255, 255)')
      expect(results.childColor).toBe(dark ? 'rgb(41, 41, 41)' : 'rgb(249, 249, 249)')
      expect(results.childCardBlur).toBe('none')
    } finally { await page.close() }
  })

  it(`${dark ? 'dark' : 'light'} homepage glass stays neutral over gray and preserves gold and blue backdrops`, async () => {
    const page = await browser.newPage({ viewport: { width: 720, height: 360 }, deviceScaleFactor: 1 })
    try {
      await page.route('**/*', route => route.abort())
      await setContent(page, `<style>
        body { margin:0 }
        .pattern { position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 2px,#ffffff99 2px 4px),linear-gradient(90deg,#204273 50%,#406c9b 50%) }
      </style><body ${dark ? 'data-ds-dark-theme' : ''}>
        <main class="pI_x6G_centerCol" style="position:relative;width:720px;height:360px;margin:0;isolation:isolate;overflow:hidden">
          <div data-odyssey-home-theme-background><div class="pattern"></div></div>
          <div class="wSkVaW_root" data-odyssey-page="home" style="position:relative;height:360px">
            <div class="wSkVaW_composerHero" style="position:absolute;left:48px;top:120px;width:624px;padding:0;margin:0">
              <div data-odyssey-composer-project>
                <div class="wSkVaW_heroWorkspaceRow" data-odyssey-composer-workspace>
                  <button data-odyssey-work-location>此电脑</button>
                  <button class="pXSMma_workspace" data-odyssey-project-selected>工作区</button>
                </div>
                <div class="uV2eYG_card" style="height:126px"><textarea aria-label="首页输入" style="position:absolute;left:17px;top:15px;background:transparent;border:0;color:inherit">清晰的输入内容</textarea></div>
              </div>
            </div>
          </div>
        </main>
      </body>`)
      const card = page.locator('.uV2eYG_card')
      const glass = page.locator('[data-odyssey-composer-project]')
      const image = async () => sharp(await glass.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      const stats = ({ data, info }) => {
        const channel = (x, y, c) => data[(y * info.width + x) * info.channels + c]
        const mean = (from, to, top, bottom) => [0, 1, 2].map(c => {
          let total = 0
          for (let y = top; y < bottom; y++) for (let x = from; x < to; x++) total += channel(x, y, c)
          return total / ((to - from) * (bottom - top))
        })
        let edges = 0
        for (let y = 88; y < 124; y++) for (let x = 40; x < 240; x++) for (let c = 0; c < 3; c++) edges += Math.abs(channel(x + 1, y, c) - channel(x, y, c))
        return {
          outer: mean(160, 240, 10, 20),
          innerLeft: mean(40, 240, 88, 124),
          innerRight: mean(400, 600, 88, 124),
          texture: edges / (36 * 200 * 3)
        }
      }
      const wallpaper = page.locator('.pattern')
      await wallpaper.evaluate(node => { node.style.background = 'linear-gradient(90deg, #343434 50%, #626262 50%)' })
      const neutral = stats(await image())
      for (const region of [neutral.outer, neutral.innerLeft, neutral.innerRight]) {
        expect(Math.max(...region) - Math.min(...region)).toBeLessThan(3)
      }
      await wallpaper.evaluate(node => { node.style.background = '#af843a' })
      const gold = stats(await image()).outer
      expect(gold[0] - gold[2]).toBeGreaterThan(dark ? 103 : 85)
      expect(await page.getByRole('button', { name: '此电脑' }).evaluate(node => getComputedStyle(node).textShadow)).not.toBe('none')
      await wallpaper.evaluate(node => node.style.removeProperty('background'))
      const blurred = stats(await image())
      await page.addStyleTag({ content: '[data-odyssey-composer-project]::before { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }' })
      const unblurred = stats(await image())
      expect(blurred.outer[2] - blurred.outer[0]).toBeGreaterThan(10)
      expect(blurred.innerLeft[2] - blurred.innerLeft[0]).toBeGreaterThan(2)
      const brightness = ([red, green, blue]) => red * 0.2126 + green * 0.7152 + blue * 0.0722
      expect(brightness(blurred.innerRight) - brightness(blurred.innerLeft)).toBeGreaterThan(3)
      expect(unblurred.texture).toBeGreaterThan(4)
      expect(blurred.texture).toBeLessThan(unblurred.texture * .2)
      expect(await page.locator('textarea').inputValue()).toBe('清晰的输入内容')
      expect(await card.evaluate(node => getComputedStyle(node).filter)).toBe('none')
    } finally { await page.close() }
  })
}

it('paints the opaque conversation panel without a full-height backdrop layer while status text moves', async () => {
  const page = await browser.newPage({ viewport: { width: 800, height: 640 } })
  const cdp = await page.context().newCDPSession(page)
  try {
    await setContent(page, `<html data-odyssey-motion-ready="true"><head><style>
      .t8lSSG_panel{position:fixed;right:10px;top:10px;width:288px;height:600px}
      .t8lSSG_panelBody{padding:20px;color:#555}
      [data-test-motion]{display:inline-block;animation:test-move 3s linear infinite alternate}
      @keyframes test-move{from{transform:translateX(0)}to{transform:translateX(-30px)}}
      </style></head><body><main class="wSkVaW_root" data-odyssey-page="conversation"></main>
      <div data-dsh-panel-host data-odyssey-panel-right="open"><section class="t8lSSG_panel">
      <div class="t8lSSG_tabBar">对话</div><div class="t8lSSG_panelBody">
      <div class="sRp_messages"><div class="gdEzaW_bubble">请创建一个打砖块游戏。</div>
      <div>处理中… <span data-test-motion>核对游戏的得分和重新开始逻辑。</span></div></div></div></section></div></body></html>`)
    let layers = []
    cdp.on('LayerTree.layerTreeDidChange', event => {
      if (event.layers) layers = event.layers
    })
    await cdp.send('DOM.enable')
    await cdp.send('LayerTree.enable')
    const { root } = await cdp.send('DOM.getDocument')
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.t8lSSG_panel' })
    const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: 1 })
    const paneSurface = node.pseudoElements.find(element => element.pseudoType === 'after')
    const panelHasBackdrop = async () => {
      for (const layer of layers.filter(layer => layer.backendNodeId === paneSurface.backendNodeId)) {
        try {
          const { compositingReasonIds } = await cdp.send('LayerTree.compositingReasons', { layerId: layer.layerId })
          if (compositingReasonIds.includes('BackdropFilter')) return true
        } catch (error) {
          // A transition may remove the layer between the tree event and this lookup.
          if (!/no layer matching given id/i.test(error.message)) throw error
        }
      }
      return false
    }

    // Recreate the former cascade to verify this browser actually detects the backdrop layer.
    const legacy = await page.addStyleTag({
      content: 'body:has([data-odyssey-page]) .t8lSSG_panel::after{backdrop-filter:blur(32px)!important}',
    })
    await expect.poll(panelHasBackdrop, { timeout: 4000 }).toBe(true)
    const user = page.locator('.gdEzaW_bubble')
    const before = await user.screenshot()
    await legacy.evaluate(tag => tag.remove())
    await expect.poll(panelHasBackdrop, { timeout: 4000 }).toBe(false)
    expect(await user.screenshot()).toEqual(before)

    for (const pageName of ['conversation', 'research', 'app-factory']) {
      for (const dark of [false, true]) {
        const material = await page.evaluate(({ pageName, dark }) => {
          document.querySelector('main').dataset.odysseyPage = pageName
          document.body.toggleAttribute('data-ds-dark-theme', dark)
          const surface = getComputedStyle(document.querySelector('.t8lSSG_panel'), '::after')
          return [surface.backgroundColor, surface.backdropFilter]
        }, { pageName, dark })
        expect(material).toEqual([dark ? 'rgb(36, 36, 36)' : 'rgb(238, 238, 238)', 'none'])
      }
    }
  } finally {
    await cdp.detach()
    await page.close()
  }
}, 12000)
