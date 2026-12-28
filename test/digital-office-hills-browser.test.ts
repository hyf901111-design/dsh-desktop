import { expect, it } from 'vitest'
import { askGuard } from '../packages/digital-efund/src/hills-directions'
import { plotFor, groundHeight } from '../packages/digital-efund/src/hills-plan'
import { townPoint, valley, overviewLens } from '../packages/digital-efund/src/hills-overview'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { officeFixture } from './digital-office-fixture'
import { boot, shell } from './digital-office-library-fixture'

it('visits a mapped home, reads only its shared shelves, moves between organizations, and returns to town', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const client = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text' },
    define: { 'process.env.NODE_ENV': '"production"' },
    format: 'iife',
    bundle: true,
    write: false,
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const f = officeFixture()
  const read = f.account.messagingRequest.bind(f.account)
  const organizations = [
    { id: 'same', name: '第一组织' },
    { id: 'second', name: '第二组织' },
  ]
  const second = [{ id: 'q12', owner: '兰汀', lot: 3, character: 'helen' }]
  const residents = Array.from({ length: 8 }, (_, i) => ({
    id: i ? 'u' + (i - 1) : 'reader',
    owner: ['演练用户', '小岚', '翎风', '晨风', '小南', '夏山', '小池', '平川'][i]!,
    lot: i + 1,
    character: i % 2 ? 'helen' : 'athena',
  }))
  const upgrades: number[] = []
  const wallet = { level: 1, balance: 20, today: 2 }
  const file = 'b'.repeat(32),
    other = 'd'.repeat(32),
    mine = 'c'.repeat(32)
  let canRead = true,
    overcrowded = false,
    revoked = false,
    solo = false
  const queries: string[] = []
  let releaseReply: (() => void) | undefined
  f.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/guard') {
      const { id, org, text, lastLot } = JSON.parse(String(init.body))
      const roster = (org === 'same' ? residents : second).map((r) => ({ ...r, mine: r.id === 'reader' }))
      const result = askGuard(
        text,
        roster,
        roster.find((r) => r.lot === lastLot),
      )
      if (text === '最后一户')
        await new Promise<void>((resolve) => {
          releaseReply = resolve
        })
      const rules = text.includes('积分')
      return Response.json({
        id,
        text: rules ? '每份有效文档可获得 10 积分。' : result.line,
        model: 'deepseek-v4.1-flash',
        targets: rules ? [] : result.residents.map(({ id, lot }) => ({ id, lot })),
      })
    }
    if (path === '/digital-office/upgrade') {
      const { level } = JSON.parse(String(init.body))
      upgrades.push(level)
      const cost = level === 2 ? 30 : 70
      if (level !== wallet.level + 1 || wallet.balance < cost) return new Response(null, { status: 409 })
      wallet.balance -= cost
      wallet.level = level
      // The receipt is lost on the second upgrade. Only a directory refresh
      // may confirm the outcome; never attempt an automatic second charge.
      if (level === 3) return new Response(null, { status: 502 })
      return Response.json({ spent: cost, wallet })
    }
    if (!path.startsWith('/digital-office/homes')) return read(path, init)
    const params = new URL(path, 'https://fixture.invalid').searchParams
    const org = params.get('org') ?? 'same'
    const resident = params.get('resident')
    if (solo) {
      if (params.has('mine')) return Response.json({ mine: true, shares: [mine] })
      return Response.json({ organizations: [], homes: residents.slice(0, 1) })
    }
    if (revoked) return new Response(null, { status: 403 })
    if (resident) {
      queries.push(org + '/' + resident)
      return Response.json({
        mine: resident === 'reader',
        shares: resident === 'reader' ? [mine] : resident === 'u0' && canRead ? [file] : [],
      })
    }
    const homes =
      org === 'second'
        ? second
        : overcrowded
          ? [
              ...residents,
              ...Array.from({ length: 113 }, (_, i) => ({
                id: 'n' + i,
                owner: '住户' + (9 + i),
                lot: i + 9,
                character: 'zeus',
              })),
            ]
          : residents
    return Response.json({
      organizations,
      organization: organizations.find((o) => o.id === org),
      homes: homes.map((r) => ({ ...r, level: r.id === 'reader' ? wallet.level : 1 + (r.lot % 3) })),
      wallet,
    })
  }
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const tab = await browser.newPage({ viewport: { width: 1320, height: 840 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  tab.on('pageerror', (e: Error) => errors.push(e.message))
  const capture = async (name: string) => {
    if (process.env.OFFICE_CAPTURE)
      await tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, 'hills-' + name + '.png') })
  }
  try {
    tab.setDefaultTimeout(17000)
    await tab.route('**/*', (route: any) =>
      route.request().url() === 'http://localhost/'
        ? route.fulfill({ contentType: 'text/html;charset=utf-8', body: shell })
        : (errors.push('Unexpected network request'), route.abort()),
    )
    await tab.exposeFunction('officeRequest', (data: { action: string }) => f.request(data))
    await tab.exposeFunction('loadCatalog', async () => [
      { id: file, name: '云海观察.pdf', category: '行业研究', owner: '小岚' },
      { id: other, name: '另一份材料.pdf', category: '内部存档', owner: '小岚' },
    ])
    await tab.exposeFunction('loadReceipts', async () => [
      { id: 'local-doc', shareId: mine, name: '微风说明.docx', category: '写作' },
      { id: 'untitled', shareId: other, name: '归档.docx', category: '旧共享' },
    ])
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((pages: any) => (window as any).attach(pages), pages)
    const scene = tab.frameLocator('iframe[data-digital-office="scene"]')
    const landmark = scene.locator('#town-hills')
    const hills = scene.locator('#hills-view[open]')
    const back = hills.locator('#hills-return')
    const study = hills.locator('#hills-study')
    const list = hills.locator('#hills-picker')
    const org = hills.locator('[data-menu="org"]')
    const mineButton = hills.locator('[data-mine]')
    const search = hills.getByRole('button', { name: '查找住户' })
    const pin = hills.locator('.hill-pins button[aria-label*="小岚"]')
    const canvas = hills.locator('.hill-canvas > canvas:not(.hill-patch)')
    await scene.locator('#view[data-ready]').waitFor()
    await landmark.locator('canvas[data-ready]').waitFor()
    const box = await landmark.boundingBox()
    await tab.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await scene.getByText('易方达数字社区', { exact: true }).waitFor()
    await capture('town')
    if (process.env.OFFICE_CAPTURE) {
      for (const theme of ['light', 'dark']) {
        await tab.evaluate((theme: string) => {
          document.documentElement.dataset.odysseyTheme = theme
        }, theme)
        await scene.locator('html[data-odyssey-theme="' + theme + '"]').waitFor()
        await tab.waitForTimeout(740)
        if (theme === 'light') await capture('town-day')
      }
    }
    const approach = scene.locator('#venue-home #hill-name')
    const lot = plotFor(2)
    const roof = townPoint(
      { ...lot, y: groundHeight(lot.x, lot.z) + 1.6 },
      overviewLens(residents.map((r) => plotFor(r.lot))),
    )
    await tab.mouse.move(
      box.x + box.width * (0.5 + (roof.x - valley.x) / valley.width),
      box.y + box.height * (0.5 + (roof.y - valley.y) / valley.height),
    )
    await approach.waitFor()
    expect(await approach.innerText()).toContain('小岚 · 002 号')
    await landmark.locator('canvas.hill-patch[data-open]').waitFor()
    await expect
      .poll(() =>
        landmark
          .locator('canvas.hill-patch[data-open]')
          .evaluate((node: HTMLElement) => getComputedStyle(node).opacity),
      )
      .toBe('1')
    await capture('town-hover')
    await tab.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await approach.waitFor({ state: 'hidden' })
    expect(queries).toEqual([])
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await tab.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await hills.locator('.hill-pins button').first().waitFor({ state: 'attached' })
    if (process.env.OFFICE_CAPTURE) {
      await tab.waitForTimeout(475)
      await capture('approach')
    }
    await scene.locator('#hills-view[data-ready]').waitFor()
    await pin.waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(8)
    expect(await hills.innerText()).not.toContain('兰汀')
    await capture('map')
    const gate = hills.locator('#hills-guard-pin')
    await tab.evaluate(() => {
      for (const action of ['show', 'hide']) {
        document.addEventListener('sherlock:app-factory-' + action + '-chat', () => {
          document.body.dataset.odysseyGlobalRightOpen = String(action === 'show')
          window.dispatchEvent(new CustomEvent('sherlock:global-right-panel-state'))
        })
      }
    })
    const guard = tab.locator('[data-research-conversation-panel][data-office-guard] > #hills-guard')
    const question = guard.getByRole('textbox')
    const go = guard.getByRole('button', { name: /带我过去/ })
    const ask = async (q: string) => {
      await question.fill(q)
      await question.press('Enter')
      await expect.poll(() => guard.locator('[role=log]').getAttribute('aria-busy')).toBe('false')
    }
    await gate.click()
    await question.waitFor()
    expect(await hills.locator('#hills-guard').count()).toBe(0)
    expect(await tab.locator('body').getAttribute('data-odyssey-global-right-open')).toBe('true')
    await guard.getByRole('button', { name: '怎么升级住宅' }).click()
    await guard.getByText(/每份有效文档/).waitFor()
    await ask('请问小岚家怎么走？')
    await go.waitFor()
    expect(await guard.innerText()).toContain('002 号')
    expect(await hills.innerText()).not.toContain('兰汀')
    await tab.waitForTimeout(1000)
    await capture('guard')
    await go.click()
    await hills.locator('.hill-pins button[data-lit][aria-label*="小岚"]').waitFor()
    expect(await study.isVisible()).toBe(false)
    expect(queries).toEqual([])
    expect(await guard.count()).toBe(0)
    expect(await tab.locator('body').getAttribute('data-odyssey-global-right-open')).toBe('false')
    await capture('route')
    await hills.getByRole('button', { name: '回到社区中心' }).click()
    await tab.waitForTimeout(860)
    const market = scene.locator('#hills-market[open]')
    const stall = hills.locator('#hills-market-pin')
    const shop = hills.locator('[data-market]')
    const buildButton = market.locator('#hills-upgrade')
    await stall.waitFor()
    const work = await stall.boundingBox()
    await tab.mouse.click(work.x + work.width / 2, work.y + work.height + 46)
    await market.locator('canvas').waitFor()
    await expect.poll(() => market.locator('canvas').evaluate((el: HTMLCanvasElement) => el.width)).toBeGreaterThan(400)
    expect(await buildButton.isDisabled()).toBe(true)
    expect(await market.innerText()).toContain('再上传 1 份')
    await market.locator('canvas').press('ArrowRight')
    await capture('market-night')
    await tab.keyboard.press('Escape')
    await market.waitFor({ state: 'hidden' })
    expect(await hills.isVisible()).toBe(true)
    expect(upgrades).toEqual([])
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await scene.locator('html[data-odyssey-theme="light"]').waitFor()
    await capture('day')
    const before = await pin.boundingBox()
    await tab.mouse.move(before.x + before.width / 2, before.y + before.height + 74)
    await tab.mouse.down()
    await tab.mouse.move(before.x + before.width / 2 + 20, before.y + before.height + 66, { steps: 5 })
    await tab.mouse.up()
    await expect.poll(async () => Math.abs((await pin.boundingBox()).x - before.x)).toBeGreaterThan(6)
    expect(await study.isVisible()).toBe(false)

    // Tap the actual roof below its label. Neither map hover nor entering
    // a home can fetch file metadata or send a message.
    const point = await pin.boundingBox()
    await tab.mouse.move(point.x + point.width / 2, point.y + point.height + 63)
    const cut = hills.locator('canvas.hill-patch[data-open]')
    await cut.waitFor()
    expect(await hills.locator('.hill-pins button[data-lit]').innerText()).toContain('小岚')
    await expect.poll(() => cut.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('1')
    // Reverse before the roof has fully returned. No floating thumbnail
    // or jump to a different camera, even on rapid re-entry.
    const sameLayer = await cut.elementHandle()
    await tab.mouse.move(point.x + point.width / 2, point.y + point.height + 149)
    await pin.locator('xpath=self::*[not(@data-lit)]').waitFor()
    await tab.mouse.move(point.x + point.width / 2, point.y + point.height + 63)
    await cut.waitFor()
    expect(await sameLayer.evaluate((node: HTMLElement) => node.isConnected && node.hasAttribute('data-open'))).toBe(
      true,
    )
    await expect.poll(() => cut.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('1')
    expect(await study.isVisible()).toBe(false)
    expect(queries).toEqual([])
    await capture('hover')
    await tab.mouse.click(point.x + point.width / 2, point.y + point.height + 63)
    await hills.locator('.hill-patch').waitFor({ state: 'detached' })
    await study.waitFor()
    expect(await study.getAttribute('data-resident')).toBe('u0')
    expect(await hills.locator('#hills-owner').innerText()).toBe('小岚的家 · 山景别墅')
    await capture('house')
    await study.evaluate((button: HTMLButtonElement) => button.click())
    expect(queries).toEqual([])
    await study.click()
    const shelf = tab.getByRole('dialog', { name: '小岚的书房' })
    const folder = shelf.getByRole('button', { name: '行业研究' })
    await folder.waitFor()
    expect(await shelf.innerText()).not.toContain('内部存档')
    expect(await shelf.getByRole('button', { name: /上传共享|我的共享/ }).count()).toBe(0)
    await capture('study')
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'dark'
    })
    await scene.locator('html[data-odyssey-theme="dark"]').waitFor()
    await expect.poll(() => hills.getAttribute('data-level')).toBe('study')
    await folder.click()
    await shelf.getByText('云海观察.pdf').click()
    await expect.poll(() => tab.evaluate(() => (window as any).selected)).toBe('knowledge-file:' + file)
    await capture('files')
    expect(
      await canvas.evaluate(
        () => document.body.innerText.includes('云海观察') || document.body.innerText.includes('行业研究'),
      ),
    ).toBe(false)
    await tab.evaluate(() => {
      ;(window as any).selected = undefined
    })
    canRead = false
    await shelf.getByText('云海观察.pdf').click()
    await shelf.getByText('暂时没有共享文件').waitFor()
    expect(await tab.evaluate(() => (window as any).selected)).toBeUndefined()
    expect(new Set(queries)).toEqual(new Set(['same/u0']))
    await shelf.getByRole('button', { name: '离开书架' }).click()
    await study.waitFor()
    await back.click()
    await mineButton.waitFor()
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    await mineButton.click()
    await study.waitFor()
    expect(await study.getAttribute('data-resident')).toBe('reader')
    await capture('own')
    await study.click()
    const own = tab.getByRole('dialog', { name: '演练用户的书房' })
    await own.getByRole('button', { name: '写作' }).waitFor()
    expect(await own.innerText()).not.toContain('旧共享')
    await own.getByRole('button', { name: '离开书架' }).click()
    await study.waitFor()
    await back.click()

    // A subsequent successful import becomes visible without reentering the town.
    await shop.click()
    wallet.balance = 100
    wallet.today = 10
    await canvas.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(() => buildButton.isEnabled()).toBe(true)
    await buildButton.evaluate((el: HTMLButtonElement) => el.click())
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await scene.locator('html[data-odyssey-theme="light"]').waitFor()
    expect(upgrades).toEqual([])
    await capture('market')
    await buildButton.dblclick()
    await market.getByText('已升级为庭院洋房').waitFor()
    expect(upgrades).toEqual([2])
    expect(await market.locator('.hm-balance strong').textContent()).toBe('70')
    await capture('market-built')
    await market.locator('#hills-go-home').click()
    await study.waitFor()
    expect(await hills.locator('#hills-owner').innerText()).toContain('庭院洋房')
    await capture('renovated')
    await back.click()
    await shop.click()
    await buildButton.click()
    await market.getByText('已升级为山景别墅').waitFor()
    expect(await market.locator('.hm-balance strong').textContent()).toBe('0')
    expect(upgrades).toEqual([2, 3])
    expect(await buildButton.isVisible()).toBe(false)
    await tab.setViewportSize({ width: 725, height: 840 })
    await expect.poll(async () => (await canvas.boundingBox()).width).toBe(385)
    expect(await market.evaluate((el: HTMLElement) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await capture('market-small')
    await market.locator('.hm-close').click()
    await tab.setViewportSize({ width: 1320, height: 840 })
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'dark'
    })
    await scene.locator('html[data-odyssey-theme="dark"]').waitFor()
    await capture('market-after')
    await org.click()
    await list.getByText('第二组织').click()
    await hills.locator('.hill-pins button[aria-label*="兰汀"]').waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(1)
    expect(await hills.innerText()).not.toContain('小岚')
    expect(await mineButton.isVisible()).toBe(false)
    await gate.click()
    await question.waitFor()
    expect(await guard.innerText()).not.toContain('小岚')
    await ask('小岚住在哪里')
    expect(await guard.innerText()).toContain('没找到')
    expect(await go.count()).toBe(0)
    await ask('三号是哪一家')
    expect(await guard.innerText()).toContain('兰汀')
    await question.press('Escape')
    await guard.waitFor({ state: 'hidden' })
    expect(await guard.count()).toBe(0)
    // A host-side panel collapse discards an in-flight reply. Reopening
    // must start a fresh visit, even if the same organization is active.
    await gate.click()
    await question.fill('最后一户')
    await question.press('Enter')
    await expect.poll(() => !!releaseReply).toBe(true)
    await tab.evaluate(() => document.dispatchEvent(new CustomEvent('sherlock:app-factory-hide-chat')))
    await guard.waitFor({ state: 'detached' })
    await tab.evaluate(() => {
      const toggle = document.createElement('button')
      toggle.dataset.odysseyPanelEntry = 'right'
      toggle.setAttribute('aria-expanded', 'false')
      toggle.onclick = () => document.dispatchEvent(new CustomEvent('sherlock:app-factory-show-chat'))
      document.querySelector('header')!.append(toggle)
    })
    await tab.locator('header [data-odyssey-panel-entry="right"]').click()
    expect(await tab.locator('body').getAttribute('data-odyssey-global-right-open')).toBe('true')
    await gate.click()
    await question.waitFor()
    releaseReply?.()
    await ask('三号是哪一家')
    expect(await guard.innerText()).toContain('兰汀')
    expect(await guard.innerText()).not.toContain('最后一户')
    expect(await guard.locator('.tg-reply').count()).toBe(2)
    await guard.getByRole('button', { name: '结束问询' }).click()
    await guard.waitFor({ state: 'detached' })
    expect(await tab.locator('body').getAttribute('data-odyssey-global-right-open')).toBe('true')
    await search.click()
    await list.getByRole('searchbox').fill('003')
    await list.getByText('兰汀').click()
    await study.waitFor()
    expect(await study.getAttribute('data-org')).toBe('second')
    await back.click()
    overcrowded = true
    await org.click()
    await list.getByText('第一组织').click()
    await hills.locator('[data-menu="area"]:visible').waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(120)
    await capture('full')
    await back.click()
    await hills.waitFor({ state: 'hidden' })
    await capture('town-full')
    const farLot = plotFor(111)
    const farRoof = townPoint({ ...farLot, y: groundHeight(farLot.x, farLot.z) + 1.6 })
    const farBox = await landmark.boundingBox()
    const destinationX = farBox.x + farBox.width * (0.5 + (farRoof.x - valley.x) / valley.width)
    const destinationY = farBox.y + farBox.height * (0.5 + (farRoof.y - valley.y) / valley.height)
    await tab.mouse.move(destinationX, destinationY)
    await approach.waitFor()
    expect(await approach.innerText()).toContain('住户111')
    await tab.mouse.click(destinationX, destinationY)
    await scene.locator('#hills-view[data-ready]').waitFor()
    const centered = hills.locator('.hill-pins button[aria-label*="住户111"]')
    await centered.waitFor()
    const nearBox = await canvas.boundingBox()
    const nearPosition = await centered.boundingBox()
    expect(Math.abs(nearPosition.x + nearPosition.width / 2 - nearBox.x - nearBox.width / 2)).toBeLessThan(18)
    await capture('target')
    await back.click()
    await hills.waitFor({ state: 'hidden' })
    await landmark.press('Enter')
    await scene.locator('#hills-view[data-ready]').waitFor()
    await hills.locator('[data-menu="area"]:visible').waitFor()
    await search.click()
    await list.getByRole('searchbox').fill('121')
    await list.getByText('住户121').click()
    await study.waitFor()
    expect(await study.getAttribute('data-resident')).toBe('n112')
    await tab.setViewportSize({ width: 725, height: 840 })
    await expect.poll(async () => (await canvas.boundingBox()).width).toBe(385)
    await capture('narrow')
    await study.click()
    await tab.getByText('暂时没有共享文件').waitFor()
    await tab.getByRole('button', { name: '离开书架' }).click()
    await study.waitFor()
    await back.click()
    await expect.poll(() => hills.locator('[data-menu="area"]').innerText()).toContain('121–240 号')
    expect(await hills.locator('.hill-pins button').count()).toBe(1)
    await gate.click()
    await ask('我家在哪')
    await capture('guard-small')
    await go.click()
    await hills.locator('.hill-pins button[data-lit][data-self]').waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(120)
    await mineButton.click()
    await study.waitFor()
    revoked = true
    await study.click()
    await hills.getByText('组织成员已变化，请重新进入').waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(0)
    expect(await hills.locator('#hills-owner').textContent()).toBe('')
    await back.click()
    await hills.waitFor({ state: 'hidden' })
    await landmark.waitFor()
    await landmark.press('Enter')
    await hills.getByText('组织成员已变化，请重新进入').waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(0)
    await back.click()
    await hills.waitFor({ state: 'hidden' })
    solo = true
    await landmark.press('Enter')
    await mineButton.click()
    await study.waitFor()
    expect(await study.getAttribute('data-org')).toBeNull()
    await study.click()
    await own.getByRole('button', { name: '写作' }).waitFor()
    await own.getByRole('button', { name: '离开书架' }).click()
    await study.waitFor()
    await back.click()
    await mineButton.waitFor()
    expect(await hills.locator('.hill-pins button').count()).toBe(1)
    await back.click()
    await hills.waitFor({ state: 'hidden' })
    expect(errors).toEqual([])
    expect(f.delivered).toHaveLength(0)
  } catch (error) {
    await capture('error')
    if (errors.length) console.error(errors)
    throw error
  } finally {
    await browser.close()
    f.service.dispose()
  }
}, 155000)
