import { it, expect } from 'vitest'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { outerLots } from '../packages/digital-efund/tools/home-lots.mjs'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { boot, shell } from './digital-office-library-fixture'
import { officeFixture } from './digital-office-fixture'

it('选地只在本人确认后建房，冲突时更新空地，屋主可在书房上传、分类和撤回个人共享', () => exercise(false), 120000)

it('从小镇总图选外圈空地，取消不占地，重查后可经社区换地建房、悬停去顶和进入书房', () => exercise(true), 120000)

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
  const homes: { id: string; owner: string; character: string; lot: number; level: number }[] = []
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
      const { lot, org } = JSON.parse(String(init.body))
      expect(org).toBe(organization.id)
      claims.push(lot)
      if (claims.length === 1) {
        homes.push({ id: 'other', owner: '白鹭', character: 'helen', lot, level: 1 })
        return new Response(null, { status: 409 })
      }
      homes.push({ id: 'reader', owner: '演练用户', character: 'athena', lot, level: 1 })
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
          .concat(park ? outerLots.map((p) => p.lot) : [])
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
    const lot = (n: number) => hills.locator('.hill-sites path[data-lot="' + n + '"]')
    const own = hills.getByRole('button', { name: '我的家' })
    const leave = hills.locator('#hills-return')
    await town.locator('canvas[data-ready]').waitFor()
    const outside = scene.locator('[data-outer-lot]')
    const parcel = (n: number) => scene.locator('[data-outer-lot="' + outerLots[n - 1]!.lot + '"]')
    const place = hills.getByRole('button', { name: '切换门牌范围' })
    if (park) {
      const ninth = parcel(9)
      await ninth.waitFor()
      expect(await outside.count()).toBe(12)
      await ninth.click()
      await confirm.waitFor()
      expect(await sheet.innerText()).toContain('外圈 09 号地块')
      await capture('direct')
      await sheet.getByRole('button', { name: '取消' }).click()
      expect(await vacant.count()).toBe(12)
      await leave.click()
      await scene.locator('#hills-view[open]').waitFor({ state: 'hidden' })
      expect(claims).toEqual([])
      // The vacant marker went stale. Don't claim it or take the visitor to
      // an unrelated house even if the address hasn't changed.
      homes.push({ id: 'moved', owner: '林间', character: 'helen', lot: outerLots[8]!.lot, level: 1 })
      await ninth.click()
      await hills.getByText(/地块信息已变化/).waitFor()
      expect(await sheet.count()).toBe(0)
      expect(await vacant.count()).toBe(11)
      expect(claims).toEqual([])
      await place.click()
      await hills.getByText('001–120 号', { exact: true }).click()
    } else await town.click()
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
    await lot(2).click()
    await confirm.click()
    await hills.getByText(/已被选走/).waitFor()
    expect(await vacant.count()).toBe(119)
    expect(await lot(2).count()).toBe(0)
    expect(claims).toEqual([2])
    await hills.getByRole('button', { name: '选地建房' }).click()
    const search = hills.getByRole('searchbox', { name: '搜索可建地块' })
    await search.fill(park ? '外圈4号' : '087')
    await search.press('Enter')
    await confirm.waitFor()
    expect(await sheet.innerText()).toContain(park ? '外圈 04 号地块' : '087 号地块')
    await confirm.click()
    await own.waitFor()
    expect(claims).toEqual([2, park ? outerLots[3]!.lot : 87])
    expect(await vacant.count()).toBe(0)
    await leave.click()
    await hills.waitFor({ state: 'hidden' })
    if (park) {
      await scene.locator('#hills-view[open]').waitFor({ state: 'hidden' })
      const mine = parcel(4)
      await mine.hover()
      await mine.locator('canvas[data-ready]').waitFor()
      await scene
        .locator('#venue-pin')
        .filter({ hasText: /演练用户/ })
        .waitFor()
      expect(await outside.count()).toBe(2)
      await capture('occupied')
      await mine.click()
    } else {
      await town.click()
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
