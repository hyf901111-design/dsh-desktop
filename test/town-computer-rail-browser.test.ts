import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'

it('keeps pinned apps outside the glass, including overflowed pins and a trusted return to the same town', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountNavigationShortcuts } from './src/preload/navigation-shortcuts'
      import { townComputerChrome } from './src/preload/app-factory/town-computer-chrome'
      import { clientViewport } from './src/preload/client-viewport'
      window.viewport = () => clientViewport(document)
      const app = document.querySelector('[data-sidebar-home]')
      const opened = window.opened = []
      app.onclick = () => opened.push('home')
      const nav = window.manager = mountNavigationShortcuts(document, {
        read: () => ({side: ['${digitalEfundAppId}', 'note', 'browser', 'knowledge'], messagingIndex: 1}),
        save: () => true, open: app => opened.push(app)
      })
      const screen = window.screenView = townComputerChrome(document, destination => {
        opened.push(destination)
        screen.hide()
      })
      screen.show('晨星', 1)
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.svg': 'dataurl', '.css': 'text' }
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const tab = await browser.newPage({ viewport: { width: 1380, height: 900 } })
    tab.setDefaultTimeout(5000)
    const errors: string[] = []
    tab.on('pageerror', (error: Error) => errors.push(error.message))
    await tab.setContent(`<!doctype html><style>
      body{margin:0}#root{background:white}aside{width:220px}
      .hHd-Xa_newSessionGroup{display:flex;align-items:center}
      [data-sidebar-home]{width:36px;height:36px}
    </style><body data-messaging-unread="8"><div id="root">
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div class="hHd-Xa_newSessionGroup">
        <button data-sidebar-home aria-label="主页"></button></div></aside>
      <main class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="home"></div></main>
    </div></body>`)
    await tab.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const rail = tab.locator('#town-computer-rail')
    const button = (app: string) => rail.locator('[data-town-action="' + app + '"]')
    const opened = () => tab.evaluate(() => (window as any).opened)
    await rail.waitFor()
    expect(await rail.locator('button').evaluateAll((buttons: HTMLElement[]) => buttons.map(b => b.dataset.townAction)))
      .toEqual(['home', digitalEfundAppId, 'messaging', 'note', 'browser', 'knowledge'])
    expect(await button('messaging').getAttribute('data-count')).toBe('8')
    expect(await tab.locator('[data-navigation-app="knowledge"]').isVisible()).toBe(false)
    await button('knowledge').click()
    await button('messaging').click()
    await button('home').click()
    expect(await opened()).toEqual(['knowledge', 'messaging', 'home'])
    await tab.evaluate(() => {
      document.body.dataset.messagingUnread = '0'
      ;(window as any).manager.unpinSidebar('note')
      ;(window as any).screenView.show('远山', 2)
    })
    await button('note').waitFor({ state: 'detached' })
    expect(await button('messaging').getAttribute('data-count')).toBeNull()
    expect(await rail.count()).toBe(1)
    for (const width of [1380, 1001, 720]) {
      await tab.setViewportSize({ width, height: 720 })
      await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const bar = tab.locator('#town-computer-topbar')
      await bar.waitFor()
      expect(await bar.innerText()).toContain('远山')
      expect(await bar.boundingBox()).toEqual({ x: 80, y: 10, width: width - 90, height: 44 })
      expect(await tab.locator('#town-computer-frame').evaluate((el: Element) => {
        const css = getComputedStyle(el)
        return [css.borderRadius, css.overflow]
      })).toEqual(['15px', 'hidden'])
      const stage = await tab.locator('#town-computer-stage').boundingBox()
      expect(stage).toEqual({ x: 80, y: 54, width: width - 90, height: 656 })
      for (const target of ['#root', '[data-town-monitor="1"]', '[data-town-monitor="2"]']) {
        const rect = await tab.locator(target).boundingBox()
        expect(rect.x + rect.width / 2).toBeCloseTo(stage.x + stage.width / 2, 1)
        expect(rect.y + rect.height / 2).toBeCloseTo(stage.y + stage.height / 2, 1)
      }
      const alignment = await tab.evaluate(() => {
        const viewport = (window as any).viewport()
        const root = document.getElementById('root')!
        const box = root.getBoundingClientRect()
        return [viewport.localX(box.x), viewport.localY(box.y),
          parseFloat(viewport.left(0)) - box.x, parseFloat(viewport.top(0)) - box.y]
      })
      for (const error of alignment) expect(Math.abs(error)).toBeLessThan(.05)
      const left = await rail.boundingBox()
      expect(left.width).toBeGreaterThanOrEqual(36)
      expect(left.x + left.width).toBeLessThan((await tab.locator('[data-town-monitor="1"]').boundingBox()).x)
      expect(await button('knowledge').evaluate((b: HTMLElement) => {
        const r = b.getBoundingClientRect()
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b
      })).toBe(true)
    }
    await tab.setViewportSize({ width: 480, height: 700 })
    const actions = tab.locator('#town-computer-topbar button')
    expect(await actions.allTextContents().then((labels: string[]) => labels.map(s => s.trim()))).toEqual(['返回上一层', '返回小镇'])
    const previous = (await actions.first().boundingBox())!
    const map = (await actions.last().boundingBox())!
    expect(previous.x).toBeGreaterThan(80)
    expect(previous.x + previous.width).toBeLessThan(map.x)
    expect(map.x + map.width).toBeLessThan(480)
    await actions.last().evaluate((el: HTMLElement) => el.click())
    await button(digitalEfundAppId).evaluate((el: HTMLElement) => el.click())
    expect(await rail.isVisible()).toBe(true)
    await button(digitalEfundAppId).click()
    await rail.waitFor({ state: 'detached' })
    expect(await opened()).toEqual(['knowledge', 'messaging', 'home', 'parent'])
    expect(await tab.locator('[data-sidebar-home]').isVisible()).toBe(true)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 120000)

it('keeps the left shortcuts clear throughout an animated computer handoff, even if Home stalls or cancels', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountNavigationShortcuts } from './src/preload/navigation-shortcuts'
      import { mountTownComputers } from './src/preload/app-factory/town-computer'
      mountNavigationShortcuts(document, {
        read: () => ({ side: ['${digitalEfundAppId}', 'note'], messagingIndex: 1 }),
        save: () => true, open() {}
      })
      const center = document.querySelector('main')
      const scene = document.querySelector('iframe')
      const home = document.createElement('div')
      home.className = 'wSkVaW_root'
      home.dataset.odysseyPage = 'home'
      function showTown() {
        document.body.dataset.workspaceSurface = 'app-factory'
        center.replaceChildren(scene)
      }
      const computers = mountTownComputers(document, () => 'reader', async () => {
        if (window.cancelMap) {
          window.cancelMap = false
          await new Promise(resolve => { window.finishSave = resolve })
          throw new Error('Pending changes')
        }
        const trip = computers.takeReturn()
        showTown()
        trip.mount(scene)
        trip.presented(scene)
      })
      // Supply a real decodable desk photo so the compositor takes the animated path.
      const canvas = document.createElement('canvas')
      canvas.width = 480
      canvas.height = 270
      canvas.getContext('2d').fillRect(0, 0, 480, 270)
      const photo = new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'))
      window.enter = async mode => {
        if (mode === 'nested') showTown()
        document.addEventListener('sherlock:sidebar-show-home', event => {
          event.preventDefault()
          if (mode === 'cancel') {
            setTimeout(() => document.dispatchEvent(new Event('sherlock:conversation-exit-failed')), 80)
            return
          }
          const show = () => {
            delete document.body.dataset.workspaceSurface
            center.replaceChildren(home)
          }
          // Keep Home pending beyond the old 650 ms cutoff.
          if (mode === 'slow') setTimeout(show, 850)
          else show()
        }, { once: true })
        const image = await photo
        const shot = { photo: image, frames: [image], ratio: 16 / 9, aspect: 16 / 9 }
        const owner = mode === 'nested' ? '远山' : '晨星'
        return computers.enter({ id: 'reader', index: 0, lot: 1 }, owner, scene.getBoundingClientRect(), {}, shot)
      }
    ` },
    bundle: true, write: false, format: 'iife', loader: { '.svg': 'dataurl', '.css': 'text' }
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const tab = await browser.newPage({ viewport: { width: 1380, height: 900 }, reducedMotion: 'no-preference' })
    tab.setDefaultTimeout(5000)
    const errors: string[] = []
    tab.on('pageerror', (error: Error) => errors.push(error.message))
    await tab.setContent(`<!doctype html><style>
      body { margin: 0 } #root { display:flex; height:100vh }
      aside { width:80px; padding-top:36px }
      aside, .hHd-Xa_newSessionGroup { display:flex; flex-direction:column; gap:8px; align-items:center }
      [data-sidebar-session-search], [data-sidebar-home] { width:36px; height:36px }
      main { flex:1 } iframe { width:100%; height:100%; border:0 }
    </style><body data-workspace-surface="app-factory"><div id="root">
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="false">
        <button data-sidebar-session-search aria-label="搜索">⌕</button>
        <div class="hHd-Xa_newSessionGroup"><button data-sidebar-home aria-label="主页">⌂</button></div>
      </aside>
      <main class="pI_x6G_centerCol"><iframe></iframe></main>
    </div></body>`)
    await tab.addScriptTag({ content: bundle.outputFiles[0]!.text })
    // The next visit must still work after cancelling a pending navigation.
    for (const mode of ['normal', 'cancel', 'slow']) {
      const entered = await tab.evaluate(async ({ mode, town }: { mode: string; town: string }) => {
        // Use the original buttons' screen positions. Either rail can take
        // over, but a shortcut inside the scaled desktop cannot mask a gap.
        const controls = Object.entries({
          search: '[data-sidebar-session-search], [data-town-action="search"]',
          home: '[data-sidebar-home], [data-town-action="home"]',
          chat: '[data-messaging-entry], [data-town-action="messaging"]',
          town: `[data-navigation-app="${town}"], [data-town-action="${town}"]`,
        }).map(([name, selector]) => {
          const box = document.querySelector(selector)!.getBoundingClientRect()
          return { name, selector, x: box.x + box.width / 2, y: box.y + box.height / 2 }
        })
        let frame = 0, phase = 'enter'
        const animations = new Set<string>()
        const blocked = new Set<string>()
        function sample() {
          if (document.getAnimations().some(a => a.playState === 'running' && a.effect instanceof KeyframeEffect &&
            a.effect.getKeyframes().some(k => k.transform))) animations.add(phase)
          const bezel = document.querySelector('#town-computer-bezel')
          if (bezel) {
            const bar = bezel.querySelector('#town-computer-topbar')?.getBoundingClientRect()
            const scene = bezel.querySelector('#town-computer-stage')
            if (!bar || bar.y !== 10 || bar.x !== 80 || bar.height !== 44 || !scene ||
                getComputedStyle(scene).overflow !== 'hidden' ||
                bezel.querySelector(':is(#town-computer-approach,#town-computer-film):not(#town-computer-stage *)'))
              blocked.add(phase + ' window frame')
          }
          for (const { name, selector, x, y } of controls) {
            const button = document.elementFromPoint(x, y)?.closest('button')
            const box = button?.getBoundingClientRect()
            if (!box || !button?.matches(selector) || box.width < 24 || box.height < 24 ||
              !button.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
              Math.abs(box.x + box.width / 2 - x) > 1 || Math.abs(box.y + box.height / 2 - y) > 1 ||
              [-10, 10].some(dx => document.elementFromPoint(x + dx, y)?.closest('button') !== button))
              blocked.add(phase + ' ' + name)
          }
          frame = requestAnimationFrame(sample)
        }
        sample()
        const entered = await (window as any).enter(mode)
        if (entered && mode === 'normal') {
          phase = 'nested'
          if (!await (window as any).enter('nested')) throw Error('Second computer did not open')
        }
        phase = entered ? 'return' : 'cancel'
        ;(window as any).finishCheck = async () => {
          await new Promise(requestAnimationFrame)
          cancelAnimationFrame(frame)
          return { animations: [...animations], blocked: [...blocked] }
        }
        return entered
      }, { mode, town: digitalEfundAppId })
      expect(entered).toBe(mode !== 'cancel')
      const levels = mode === 'normal' ? ['远山', '晨星'] : entered ? ['晨星'] : []
      if (mode === 'normal') {
        await tab.evaluate(() => {
          (window as any).cancelMap = true
          document.querySelector('[data-sidebar-home]')!.addEventListener('click', () => {
            document.body.dataset.escaped = 'true'
          }, { once: true })
        })
        await tab.locator('#town-computer-map').click()
        await tab.locator('#town-computer-rail [data-town-action=home]').click()
        expect(await tab.locator('body').getAttribute('data-escaped')).toBeNull()
        await tab.evaluate(() => (window as any).finishSave())
        expect(await tab.locator('html').getAttribute('data-town-depth')).toBe('2')
        expect(await tab.locator('#town-computer-film').count()).toBe(0)
      }
      for (const [i, owner] of levels.entries()) {
        expect(await tab.locator('#town-computer-rail').count()).toBe(1)
        expect(await tab.locator('[data-town-monitor]').count()).toBe(levels.length - i)
        const exit = tab.locator('#town-computer-exit')
        expect(await exit.getAttribute('title')).toContain(owner)
        await exit.click()
        await tab.locator('main iframe').click({ trial: true })
      }
      await tab.locator('canvas').first().waitFor({ state: 'detached' })
      await tab.locator('main iframe').click({ trial: true })
      const result = await tab.evaluate(() => (window as any).finishCheck())
      expect.soft(result.animations, mode).toEqual(mode === 'normal' ? ['enter', 'nested', 'return'] :
        entered ? ['enter', 'return'] : ['enter'])
      expect.soft(result.blocked, mode).toEqual([])
      expect(await tab.locator('#town-computer-rail, #town-computer-exit, [data-town-monitor], [data-town-depth]').count()).toBe(0)
    }
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 120000)
