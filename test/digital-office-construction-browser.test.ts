import { it, expect } from 'vitest'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { outerLots, outerAddresses } from '../packages/digital-efund/tools/home-lots.mjs'
import { plan, project } from '../packages/digital-efund/src/community'
import { residentialAreas } from '../packages/digital-efund/src/hills-plan'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { boot, shell } from './digital-office-library-fixture'
import { officeFixture } from './digital-office-fixture'

it('选地只在本人确认后建房，冲突时更新空地，屋主可在书房上传、分类和撤回个人共享', () => exercise(false), 120000)

it('从总图拉近外圈地块，悬停选址、取消、重查、分步建房和进入书房', () => exercise(true), 120000)

async function exercise(park: boolean) {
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
  const organization = { id: 'east', name: '东海' }
  const homes: {
    id: string
    owner: string
    character: string
    lot: number
    level: number
    look?: { style: string }
  }[] = []
  const claims: number[] = []
  const shareId = '8'.repeat(32)
  let published = false
  let allowed = true
  let attempt = 0
  const operations: string[] = []
  const name = '春日散步.txt'
  const share = { id: 'local-doc', shareId, name, category: '写作模板' }
  const wallet = { level: 1, balance: 20, today: 2 }
  f.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/build') {
      expect(init.method).toBe('POST')
      const { lot, org, style } = JSON.parse(String(init.body))
      expect(style).toBe(claims.length ? 'timber' : 'bauhaus')
      expect(org).toBe(organization.id)
      claims.push(lot)
      if (claims.length === 1) {
        homes.push({ id: 'other', owner: '白鹭', character: 'helen', lot, level: 1 })
        return new Response(null, { status: 409 })
      }
      homes.push({ id: 'reader', owner: '演练用户', character: 'athena', lot, level: 1, look: { style } })
      // Deliberately lose the successful receipt. A refresh should show the
      // chosen home without a second claim.
      return new Response(null, { status: 502 })
    }
    if (!path.startsWith('/digital-office/homes')) return read(path, init)
    const resident = new URL(path, 'https://fixture.invalid').searchParams.get('resident')
    if (resident) {
      if (!allowed) return new Response(null, { status: 403 })
      return Response.json({ mine: resident === 'reader', shares: resident === 'reader' && published ? [shareId] : [] })
    }
    const vacantLots = homes.some((h) => h.id === 'reader')
      ? []
      : Array.from({ length: 120 }, (_, i) => i + 1)
          .concat(park ? outerAddresses : [])
          .filter((lot) => !homes.some((h) => h.lot === lot))
    return Response.json({ organization, organizations: [organization], homes, vacantLots, wallet })
  }
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const tab = await browser.newPage({ viewport: { width: 1400, height: 840 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  tab.on('pageerror', (e: Error) => errors.push(e.message))
  const capture = async (key: string) => {
    if (process.env.OFFICE_CAPTURE)
      await tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, (park ? 'outside-' : 'sites-') + key + '.png') })
  }
  try {
    tab.setDefaultTimeout(15000)
    await tab.route('**/*', (route: any) =>
      route.request().url() === 'http://localhost/'
        ? route.fulfill({ contentType: 'text/html;charset=utf-8', body: shell })
        : (errors.push('Unexpected network request'), route.abort()),
    )
    await tab.exposeFunction('officeRequest', (data: { action: string }) => f.request(data))
    await tab.exposeFunction('loadCatalog', async () => [])
    await tab.exposeFunction('loadReceipts', async () => (published ? [share] : []))
    await tab.exposeFunction('addShare', (filename: string, size: number) => {
      operations.push('add:' + filename)
      return { id: share.id, name: filename, size }
    })
    await tab.exposeFunction('publishShare', (id: string, category: string) => {
      operations.push('publish:' + id + ':' + category)
      if (!attempt++) throw Error('请重试')
      wallet.today++
      wallet.balance += 10
      published = true
    })
    await tab.exposeFunction('withdrawShare', (id: string, code: string) => {
      operations.push('withdraw:' + id + ':' + code)
      published = false
    })
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((pages: any) => (window as any).attach(pages), pages)
    const scene = tab.frameLocator('iframe[data-digital-office="scene"]')
    const town = scene.locator('#town-hills')
    const hills = scene.locator('#hills-view[data-ready]')
    const sheet = scene.locator('#hills-build[open]')
    const confirm = sheet.getByRole('button', { name: '确认建房' })
    const vacant = hills.locator('.hill-sites path')
    const vacancy = () =>
      vacant.evaluateAll((paths: SVGPathElement[]) => ({
        lots: paths.length,
        lit: paths.filter((p) => getComputedStyle(p).strokeDasharray !== 'none').length,
      }))
    const lot = (n: number) => hills.locator('.hill-sites path[data-lot="' + n + '"]')
    const own = hills.getByRole('button', { name: '我的家' })
    const leave = hills.locator('#hills-return')
    await town.locator('canvas[data-ready]').waitFor()
    const outside = scene.locator('[data-outer-lot]')
    const parcel = (n: number) => scene.locator('[data-outer-lot="' + outerLots[n - 1]!.lot + '"]')
    const place = hills.getByRole('button', { name: '切换住宅用地' })
    if (park) {
      const ninth = parcel(9)
      await ninth.waitFor()
      expect(await outside.count()).toBe(12)
      expect(await scene.locator('.residential-marker:visible').count()).toBe(13)
      await scene.locator('#town-market').click()
      await scene.locator('#hills-market[open]').getByRole('button', { name: '选地建房' }).click()
      await hills.waitFor()
      expect(await vacancy()).toEqual({ lots: 120, lit: 0 })
      expect(await sheet.count()).toBe(0)
      await leave.click()
      await scene.locator('#hills-view[open]').waitFor({ state: 'hidden' })
      const idle = scene.locator('.park-addresses polygon')
      expect(
        await idle.evaluateAll((paths: SVGPolygonElement[]) => paths.every((p) => getComputedStyle(p).opacity === '0')),
      ).toBe(true)
      const marker = ninth.locator('.residential-marker')
      await marker.hover({ position: { x: 8, y: 2 } })
      await expect
        .poll(() => ninth.locator('polygon').evaluate((p: SVGPolygonElement) => getComputedStyle(p).opacity))
        .toBe('1')
      await marker.click({ position: { x: 8, y: 2 } })
      await hills.waitFor()
      expect(await vacancy()).toEqual({ lots: 24, lit: 0 })
      expect(await sheet.count()).toBe(0)
      const target = lot(outerLots[8]!.lots[0]!)
      const frontage = await target.boundingBox()
      await target.hover()
      await hills.locator('.hill-lot-pin').filter({ hasText: '免费建房' }).waitFor()
      expect(await vacancy()).toEqual({ lots: 24, lit: 1 })
      await capture('hover')
      // Jump directly across the sandbox boundary, then re-enter the
      // same lot. There is no intermediate move over empty ground.
      for (let pass = 0; pass < 2; pass++) {
        if (pass) await target.hover()
        await expect.poll(vacancy).toEqual({ lots: 24, lit: 1 })
        await tab.mouse.move(4, 4)
        await expect.poll(vacancy).toEqual({ lots: 24, lit: 0 })
      }
      await target.click()
      await confirm.waitFor()
      await tab.mouse.move(4, 4)
      expect(await target.getAttribute('data-hover')).not.toBeNull()
      expect(await sheet.innerText()).toContain('09-01 号地块')
      await capture('direct')
      await sheet.getByRole('button', { name: '取消' }).click()
      expect(await vacant.count()).toBe(24)
      await leave.click()
      await scene.locator('#hills-view[open]').waitFor({ state: 'hidden' })
      expect(claims).toEqual([])
      // The vacant marker went stale. Don't claim it or take the visitor to
      // an unrelated house even if the address hasn't changed.
      homes.push({ id: 'moved', owner: '林间', character: 'helen', lot: outerLots[8]!.lot, level: 1 })
      await ninth.click()
      await hills.waitFor()
      // At street scale distant names stay hidden until the roof is hovered.
      // Aim at the old lot to verify the newly occupied address didn't move.
      await tab.mouse.move(frontage.x + frontage.width / 2, frontage.y + frontage.height * 0.38)
      await hills.locator('.hill-pins button[aria-label*="林间"]').waitFor()
      expect(await lot(outerLots[8]!.lot).count()).toBe(0)
      expect(await sheet.count()).toBe(0)
      expect(await vacant.count()).toBe(23)
      expect(claims).toEqual([])
      await place.click()
      await hills.getByText('001–120 号', { exact: true }).click()
    } else {
      // The closer plaza camera can put the residential canvas centre below the viewport.
      await town.press('Enter')
    }
    await hills.waitFor()
    await lot(2).waitFor()
    await capture('empty')
    expect(await vacant.count()).toBe(120)
    expect(await hills.locator('.hill-pins button').count()).toBe(0)
    expect(await own.count()).toBe(0)
    const rect = await lot(2).boundingBox()
    await tab.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await tab.mouse.down()
    await tab.mouse.move(rect.x + rect.width / 2 + 22, rect.y + rect.height / 2, { steps: 3 })
    await tab.mouse.up()
    expect(await sheet.count()).toBe(0)
    await lot(2).click()
    await sheet.getByText('确定在此处建设房屋吗？').waitFor()
    expect(await sheet.innerText()).toContain('002 号地块')
    expect(await sheet.locator('.hill-home-types button').count()).toBe(6)
    expect(await sheet.locator('.hill-home-types [data-style=bauhaus]').getAttribute('aria-pressed')).toBe('true')
    await capture('confirm')
    await confirm.evaluate((el: HTMLButtonElement) => el.click())
    await sheet.getByRole('button', { name: '取消' }).click()
    expect(claims).toEqual([])
    await lot(2).click()
    await confirm.waitFor()
    await tab.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })
    expect(await hills.isVisible()).toBe(true)
    expect(claims).toEqual([])
    const building = hills.locator('canvas[data-construction]')
    if (park) await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await lot(2).click()
    await confirm.click()
    await hills.getByText(/已被选走/).waitFor()
    expect(await building.count()).toBe(0)
    if (park) await tab.emulateMedia({ reducedMotion: 'reduce' })
    expect(await vacant.count()).toBe(119)
    expect(await lot(2).count()).toBe(0)
    expect(claims).toEqual([2])
    await hills.getByRole('button', { name: '选地建房' }).click()
    const search = hills.getByRole('searchbox', { name: '搜索可建地块' })
    await search.fill(park ? '04-24' : '087')
    await search.press('Enter')
    await confirm.waitFor()
    expect(await sheet.innerText()).toContain(park ? '04-24 号地块' : '087 号地块')
    await sheet.getByRole('button', { name: '木质山居' }).click()
    expect(await confirm.getAttribute('data-style')).toBe('timber')
    expect(await sheet.locator('.hill-home-types [data-style=timber]').getAttribute('aria-pressed')).toBe('true')
    // Keep the entire claim/re-read path, including a lost build receipt.
    // Observe the UI even on a slow WebGL device where a screenshot can
    // take longer than the current phase.
    if (park) await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await hills.evaluate((el: HTMLElement) => {
      const changes: string[] = []
      const observer = new MutationObserver(() => {
        const label = el.querySelector('canvas[data-construction]')?.getAttribute('data-construction')
        if (label && label !== changes.at(-1)) changes.push(label)
      })
      observer.observe(el, { attributes: true, subtree: true, attributeFilter: ['data-construction'] })
      Object.assign(el, {
        phases: () => {
          observer.disconnect()
          return changes
        },
      })
    })
    await confirm.click()
    if (park) {
      await hills.getByRole('button', { name: '跳过' }).waitFor()
      expect(await own.isVisible()).toBe(false)
      expect(await leave.isVisible()).toBe(true)
      await capture('construction')
    }
    await own.waitFor()
    expect(await building.count()).toBe(0)
    const phases = await hills.evaluate((el: HTMLElement & { phases: () => string[] }) => el.phases())
    expect(phases).toEqual(park ? ['铺设地基', '搭建梁柱', '安装墙体和门窗', '铺设屋顶', '布置庭院'] : [])
    if (park) await tab.emulateMedia({ reducedMotion: 'reduce' })
    expect(claims).toEqual([2, park ? outerLots[3]!.lots[23] : 87])
    expect(await vacant.count()).toBe(0)
    await leave.click()
    await hills.waitFor({ state: 'hidden' })
    await scene.locator('#hills-view[open]').waitFor({ state: 'hidden' })
    expect(await scene.locator('.residential-marker:visible').count()).toBe(0)
    expect(await scene.locator('#community-map [data-vacant]').count()).toBe(0)
    if (park) {
      const mine = parcel(4)
      // Locate the newly built house from the park's world coordinates.
      // A visible but blank or offset atlas must not pass this check.
      const district = residentialAreas[3]!
      const site = district.plots[23]!
      const pt = district.town(site)
      const roof = project(pt.x, pt.z, 0.155 + (district.level(site.x, site.z) + 1.85) * district.scale)
      const tile = mine.locator('[data-outer-home="' + site.lot + '"]')
      const atlas = tile.locator('canvas.park-roofs')
      await atlas.waitFor()
      const pixel = await atlas.evaluate(
        (canvas: HTMLCanvasElement, p: { u: number; v: number }) => {
          const box = canvas.getBoundingClientRect()
          const map = canvas.closest('#community-map')!.getBoundingClientRect()
          const x = map.left + p.u * map.width
          const y = map.top + p.v * map.height
          const u = Math.floor(((x - box.left) * canvas.width) / box.width)
          const v = Math.floor(((y - box.top) * canvas.height) / box.height)
          return {
            alpha: canvas.getContext('2d')!.getImageData(u, v, 1, 1).data[3],
            area: document.elementFromPoint(x, y)?.closest('button')?.dataset.outerLot,
          }
        },
        { u: 0.5 + roof.x / plan.width, v: 0.5 + roof.y / plan.height },
      )
      expect(pixel.alpha).toBeGreaterThan(175)
      expect(pixel.area).toBe(String(district.area.lot))
      // Hover opens just this home. The door, shadow and neighbours stay
      // anchored while the outer roof fades, just as on the south bank.
      await tile.hover()
      await scene.locator('#hill-name').filter({ hasText: '演练用户 · 04-24 号' }).waitFor()
      await tile.locator('canvas.hill-patch[data-open]').waitFor()
      expect(await atlas.evaluate((el: Element) => getComputedStyle(el).opacity)).toBe('0')
      expect(await scene.locator('canvas.park-roofs').count()).toBe(2)
      await tab.mouse.move(4, 4)
      await tile.locator('canvas.hill-patch').waitFor({ state: 'detached' })
      expect(await atlas.evaluate((el: Element) => getComputedStyle(el).opacity)).toBe('1')
      await mine.hover()
      await scene
        .locator('#venue-pin')
        .filter({ hasText: /住宅用地 04/ })
        .waitFor()
      expect(await outside.count()).toBe(12)
      await capture('occupied')
      await tile.click()
      await hills.waitFor()
      expect(await building.count()).toBe(0)
      expect(await hills.locator('.hill-pins button').count()).toBe(1)
      expect(await vacant.count()).toBe(0)
      await own.click()
    } else {
      await town.press('Enter')
      await own.click()
    }
    const study = hills.locator('#hills-study')
    await study.click()
    const shelf = tab.getByRole('dialog', { name: '演练用户的书房' })
    const upload = shelf.getByRole('button', { name: '上传共享' })
    await upload.waitFor()
    await capture('study-empty')
    await upload.click()
    const panel = tab.getByRole('dialog', { name: '上传共享' })
    await panel.getByText(/包括其他组织/).waitFor()
    await panel.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('三月') })
    await panel.getByRole('button', { name: '写作模板' }).click()
    expect(operations).toEqual([])
    await capture('upload')
    const publish = panel.getByRole('button', { name: '共享文件', exact: true })
    await publish.click()
    await panel.getByText(/重试/).first().waitFor()
    await publish.click()
    await panel.getByRole('button', { name: '完成' }).click()
    const folder = shelf.getByRole('button', { name: '写作模板' })
    await folder.waitFor()
    expect(operations).toEqual(['add:' + name, 'publish:local-doc:写作模板', 'publish:local-doc:写作模板'])
    await folder.click()
    await shelf.getByText(name).waitFor()
    await shelf.getByRole('button', { name: '返回书架' }).click()
    await shelf.getByRole('button', { name: '我的共享' }).click()
    const register = tab.getByRole('dialog', { name: '我的共享' })
    await register.getByText(name).first().click()
    await capture('manage')
    await register.getByRole('button', { name: '撤回共享' }).click()
    await register.getByText(/已撤回共享/).waitFor()
    await register.getByRole('button', { name: '返回书房' }).click()
    await shelf.getByText(/上传共享文件后/).waitFor()
    expect(operations.at(-1)).toBe('withdraw:local-doc:' + shareId)
    await upload.click()
    await panel.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('三月') })
    await panel.getByRole('button', { name: '写作模板' }).click()
    allowed = false
    await publish.click()
    await panel.waitFor({ state: 'hidden' })
    await hills.getByText(/组织成员已变化/).waitFor()
    expect(operations).toHaveLength(4)
    expect(await outside.count()).toBe(0)
    expect(errors).toEqual([])
  } catch (error) {
    await capture('error')
    console.error({ errors, claims, operations })
    throw error
  } finally {
    await browser.close()
    f.service.dispose()
  }
}
