import { it, expect } from 'vitest'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { type FloorPlan, readFloor } from '../src/shared/town-floor'
import { type HomeLook, findItem, tryItem, itemPrice } from '../src/shared/town-decor'
import { boot, shell } from './digital-office-library-fixture'
import { officeFixture } from './digital-office-fixture'

it('在市场试搭和购买，另一位住户在地图和房间中看到变更，荣誉柜只显示已陈列的荣誉', async () => {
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
  const owner = officeFixture(),
    guest = officeFixture()
  guest.account.accountId = 'u0'
  const awards = [
    { id: 'f30f2fd7-95d8-4931-b172-1fdaf10389a2', title: '年度优秀员工', period: '2026', kind: 'cup', note: '' },
    {
      id: '6166b850-67dd-406a-acfd-6355f20d2f88',
      title: '尚未公开的个人荣誉',
      period: '2026',
      kind: 'medal',
      note: '',
    },
  ]
  const org = { id: 'same', name: '第一组织' },
    wallet = { level: 1, balance: 100, today: 10 }
  const closet = { version: 0, starter: 'bauhaus', owned: [] as string[] }
  let look: HomeLook = { style: 'bauhaus' }
  let floor: FloorPlan = { pieces: [{ kind: 'cabinet', x: 9, y: 0, turn: 0 }], display: [] }
  const orders: string[] = []
  const errors: string[] = []
  let honorWall = true
  let saves = 0,
    unchanged = 0
  for (const f of [owner, guest]) {
    const mine = f === owner
    const original = f.account.messagingRequest.bind(f.account)
    f.account.messagingRequest = async (path, init) => {
      if (path.startsWith('/digital-office/homes')) {
        const params = new URL(path, 'https://fixture.invalid').searchParams
        if (params.has('studio')) return Response.json({ resident: params.get('resident'), agents: [] })
        const etag = '"' + String(closet.version * 2 + Number(honorWall)).padStart(64, '0') + '"'
        if (new Headers(init.headers).get('if-none-match') === etag) {
          if (!mine) unchanged++
          return new Response(null, { status: 304, headers: { etag } })
        }
        const grants = awards.filter((a) => floor.display.some((d) => d.grant === a.id))
        return Response.json(
          {
            organization: org,
            organizations: [org],
            homes: [
              {
                id: 'reader',
                lot: 1,
                level: 1,
                owner: '演练用户',
                character: 'athena',
                look,
                honorWall,
                floor,
                awards: grants,
              },
            ],
            ...(mine && { wallet, closet, awards }),
          },
          { headers: { etag } },
        )
      }
      if (path === '/digital-office/decor' || path === '/digital-office/floor') {
        const body = JSON.parse(String(init.body))
        if (!mine || body.org !== org.id || body.lot !== 1 || body.version !== closet.version)
          return new Response(null, { status: 403 })
        if (path === '/digital-office/floor') {
          const plan = readFloor(body.floor)
          if (!plan) return new Response(null, { status: 400 })
          floor = plan
          saves++
          return Response.json({ version: ++closet.version })
        }
        const item = findItem(body.sku)
        if (!item || body.price !== itemPrice(item, closet) || wallet.balance < body.price)
          return new Response(null, { status: 409 })
        orders.push(item.sku)
        closet.version++
        wallet.balance -= body.price
        if (body.price) closet.owned.push(body.sku)
        look = tryItem(look, item)
        // Apply the finish but lose the receipt. A read, not a second debit,
        // must recover the authoritative balance and selection.
        if (item.slot === 'yard') return new Response(null, { status: 502 })
        return Response.json({ sku: body.sku, spent: body.price })
      }
      return original(path, init)
    }
  }
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const mount = async (f: ReturnType<typeof officeFixture>) => {
    const tab = await browser.newPage({ viewport: { width: 1380, height: 840 }, reducedMotion: 'reduce' })
    tab.setDefaultTimeout(20000)
    tab.on('pageerror', (e: Error) => errors.push(e.message))
    await tab.route('**/*', (route: any) =>
      route.request().url() === 'http://localhost/'
        ? route.fulfill({ contentType: 'text/html;charset=utf-8', body: shell })
        : (errors.push('Unexpected network request'), route.abort()),
    )
    await tab.exposeFunction('officeRequest', (data: object) => f.request(data))
    await tab.exposeFunction('loadCatalog', async () => [])
    await tab.exposeFunction('loadReceipts', async () => [])
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((p: any) => (window as any).attach(p), pages)
    const scene = tab.frameLocator('iframe[data-digital-office="scene"]')
    const town = scene.locator('#town-hills')
    await town.locator('canvas[data-ready]').waitFor()
    const hills = scene.locator('#hills-view[data-ready]')
    const edit = scene.locator('#hills-editor[open]')
    return { tab, scene, town, hills, edit }
  }
  try {
    const peer = await mount(guest)
    const mapImage = () => peer.town.locator('canvas[data-ready]').evaluate((c: HTMLCanvasElement) => c.toDataURL())
    const before = await mapImage()
    const first = await mount(owner)
    const market = first.scene.locator('#hills-market[open]')
    const buy = market.locator('#hills-decorate')
    await first.scene.locator('#town-market').click()
    let latest = before
    for (const [slot, sku, cost] of [
      ['style', 'timber', 30],
      ['roof', 'slate', 10],
      ['yard', 'pergola', 20],
      ['room', 'linen', 20],
      ['furniture', 'concert', 20],
    ] as const) {
      // Enter one stall, then compare other categories directly without leaving the preview.
      if (slot === 'style') await market.locator('[data-counter=style]').click()
      const category = market.locator('[data-category=' + slot + ']')
      if (slot !== 'style') await category.click()
      expect(await category.getAttribute('aria-pressed')).toBe('true')
      await market.locator('.hm-options [data-sku=' + sku + ']').click()
      await market.locator('.hm-desk canvas').press('ArrowRight')
      expect(await market.locator('.hm-result').innerText()).toBe('')
      expect(await buy.getAttribute('data-price')).toBe(String(cost))
      expect(await buy.innerText()).toContain(cost + ' 积分')
      if (slot === 'style') {
        if (process.env.OFFICE_CAPTURE)
          await first.tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, 'market-preview.png') })
        await first.tab.setViewportSize({ width: 725, height: 760 })
        expect(await market.evaluate((el: HTMLElement) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
        expect(await market.locator('[data-category]:visible').count()).toBe(6)
        if (process.env.OFFICE_CAPTURE)
          await first.tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, 'market-preview-small.png') })
        await first.tab.setViewportSize({ width: 1380, height: 840 })
      }
      await buy.evaluate((b: HTMLButtonElement) => b.click())
      expect(orders).not.toContain(sku)
      await buy.dblclick()
      await market
        .locator('.hm-result')
        .filter({ hasText: /已换用|已解锁/ })
        .waitFor()
      expect(await market.locator('.hm-balance strong').textContent()).toBe(String(wallet.balance))
      if (slot === 'style' || slot === 'roof' || slot === 'yard') {
        await expect.poll(async () => (await mapImage()) !== latest, { timeout: 18000, interval: 520 }).toBe(true)
        latest = await mapImage()
      }
      if (slot === 'roof') {
        await market.locator('.hm-back').click()
        await market.locator('[data-counter=roof]').click()
        expect(await market.locator('.hm-options [data-sku=slate]').getAttribute('aria-pressed')).toBe('true')
        expect(await buy.isVisible()).toBe(false)
      }
    }
    expect(orders).toEqual(['timber', 'slate', 'pergola', 'linen', 'concert'])
    expect(wallet.balance).toBe(0)
    await peer.town.press('Enter')
    await peer.hills.locator('.hill-pins button[aria-label*="演练用户"]').click()
    await peer.hills.locator('#hills-study').waitFor()
    expect(await peer.hills.locator('#hills-arrange').isVisible()).toBe(false)
    await peer.hills.locator('#hills-awards').click()
    await peer.edit.getByText('尚未陈列荣誉', { exact: true }).waitFor()
    expect(await peer.edit.innerText()).not.toContain('年度优秀员工')
    await market.locator('#hills-go-home').click()
    await first.edit.locator('[data-kind=piano]').click()
    await first.edit.locator('nav button').nth(3).click()
    await first.edit.locator('.he-grants button').first().click()
    await first.edit.locator('#hills-save').click()
    await first.edit.waitFor({ state: 'hidden' })
    expect(saves).toBe(1)
    expect(floor.pieces.some((p) => p.kind === 'piano')).toBe(true)
    // The visitor stays in the house. An unchanged directory is cheap and
    // a changed version has to refresh the open, read-only room as well.
    await peer.edit.getByText('年度优秀员工', { exact: true }).waitFor()
    expect(await peer.edit.innerText()).toContain('组织颁发')
    expect(await peer.edit.innerText()).not.toContain('尚未公开的个人荣誉')
    expect(await peer.edit.locator('#hills-save').isVisible()).toBe(false)
    // A quick save can change the version on every poll up to this point.
    // Allow the next conditional read to confirm the now-stable directory.
    await expect.poll(() => unchanged, { timeout: 12500 }).toBeGreaterThan(0)
    // Revoke while the visitor is looking at the actual case and the
    // owner has unsaved work. A previous draft cannot restore the case.
    await first.hills.locator('#hills-arrange').click()
    await first.edit.locator('[data-kind=lamp]').click()
    const cabinet = first.edit.locator('[data-kind=cabinet]')
    await cabinet.waitFor()
    const save = first.edit.locator('#hills-save')
    const draft = async () => JSON.parse((await save.getAttribute('data-floor'))!)
    const beforeChange = await draft()
    expect(beforeChange.pieces.some((p: any) => p.kind === 'cabinet')).toBe(true)
    honorWall = false
    await peer.edit.waitFor({ state: 'hidden', timeout: 18000 })
    await cabinet.waitFor({ state: 'detached', timeout: 18000 })
    expect(await peer.hills.locator('#hills-awards').isVisible()).toBe(false)
    expect(await first.edit.locator('nav button:visible').count()).toBe(3)
    expect((await draft()).pieces).toEqual(beforeChange.pieces.filter((p: any) => p.kind !== 'cabinet'))
    await first.edit.locator('.he-undo').click()
    expect(JSON.stringify(await draft())).not.toContain('cabinet')
    expect((await draft()).display).toEqual([])
    await first.edit.locator('nav button').nth(2).click()
    await first.edit.locator('.he-cards button').first().click()
    expect(JSON.stringify(await draft())).not.toContain('cabinet')
    honorWall = true
    await cabinet.waitFor({ timeout: 18000 })
    expect(await first.edit.locator('nav button:visible').count()).toBe(4)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    owner.service.dispose()
    guest.service.dispose()
  }
}, 180000)
