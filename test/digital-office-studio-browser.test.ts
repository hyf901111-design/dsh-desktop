import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { createDigitalOffice } from '../src/main/digital-office'
import { officeFixture } from './digital-office-fixture'
import { shell } from './digital-office-library-fixture'

// Exercise the same trusted-click bridge, workspace handoff and fresh sandbox
// on return as the ordinary home computer. Only the desktop shell is synthetic.
const boot = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { mountTownComputers } from './src/preload/app-factory/town-computer'
import { mountLibraryCatalog } from './src/preload/app-factory/library-catalog'
import { officeTwin } from './src/preload/messaging/office-twin'
import css from './src/preload/messaging/workspace.css?raw'
document.head.appendChild(document.createElement('style')).textContent = css
const snapshot = { accountId: 'reader', assistant: { character: 'athena', name: '我的分身' } }
const personal = officeTwin({
  getSnapshot: () => snapshot,
  subscribe: () => () => {},
  request: window.settingsRequest
})
const rail = document.querySelector('header')
rail.dataset.dshSidebarRoot = ''
const pane = document.querySelector('main')
const root = document.createElement('div')
root.id = 'root'
root.className = 'pI_x6G_centerCol'
pane.before(root)
const home = document.createElement('div')
home.className = 'wSkVaW_root'
home.dataset.odysseyPage = 'home'
let office, pages
const computers = mountTownComputers(document, () => 'reader', async () => openTown())
function openTown() {
  home.remove()
  document.body.dataset.workspaceSurface = 'app-factory'
  office = mountDigitalOffice(pane, pages, () => true, window.officeRequest, undefined,
    { topbar: rail, mount: personal.mount }, undefined,
    (node, active) => mountLibraryCatalog(node, active, { received: async () => [], receipts: async () => [] }),
    computers)
}
rail.addEventListener('sherlock:sidebar-show-home', event => {
  event.preventDefault()
  office.dispose()
  delete document.body.dataset.workspaceSurface
  pane.replaceChildren()
  root.append(home)
})
window.attach = value => { pages = value; openTown() }
`

it('keeps studio desks, characters and Odyssey screens in sync with the visited home', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const host = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text', '.svg': 'dataurl', '.webp': 'dataurl', '.png': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const fixture = officeFixture()
  fixture.service.dispose()
  const read = fixture.account.messagingRequest.bind(fixture.account)
  const organization = { id: 'same', name: '易方达' }
  const homes = [
    { id: 'reader', owner: '演练用户', lot: 1, character: 'athena', level: 1 },
    { id: 'u0', owner: '小岚', lot: 2, character: 'helen', level: 3 },
  ]
  const agents = ['晨星', '砚秋', '远山', '望舒', '木棉', '飞白', '青岚', '小满'].map((name, i) => ({
    id: 'athena:00000000-0000-4000-8000-00000000000' + i,
    name,
    character: ['athena', 'odysseus', 'circe', 'zeus', 'penelope', 'hermes', 'apollo', 'artemis'][i]!,
  }))
  let mine = agents.slice(0, 3)
  const peer = agents.slice(7)
  const requested = new Set<string>()
  fixture.account.messagingRequest = async (path, init) => {
    if (!path.startsWith('/digital-office/homes')) return read(path, init)
    const params = new URL(path, 'https://fixture.invalid').searchParams
    if (params.has('studio')) {
      if (params.get('org') !== organization.id || params.get('resident') !== 'u0') return new Response(null, { status: 403 })
      return Response.json({ resident: 'u0', agents: peer })
    }
    if (params.has('resident')) return Response.json({ mine: params.get('resident') === 'reader', shares: [] })
    return Response.json({ organization, organizations: [organization], homes })
  }
  const service = createDigitalOffice(fixture.account, () => 'fixture', undefined, undefined, undefined,
    id => id === 'reader' ? mine : undefined)
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const tab = await browser.newPage({ viewport: { width: 1440, height: 852 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  tab.on('pageerror', (error: Error) => errors.push(error.message))
  const scene = tab.frameLocator('iframe[data-digital-office="scene"]')
  const hills = scene.locator('#hills-view[open][data-ready]')
  const door = hills.locator('#hills-studio')
  const studio = scene.locator('#hills-view[open][data-studio]')
  const screens = studio.locator('button[data-computer]:visible')
  const editors = studio.locator('button[data-studio-edit]:visible')
  const create = studio.locator('button[data-studio-create]:visible')
  const labels = studio.locator('#studio-agents button:visible')
  const capture = async (name: string) => {
    if (process.env.STUDIO_SHOTS)
      await tab.locator('iframe[data-digital-office="scene"]').screenshot({
        path: resolve(process.env.STUDIO_SHOTS, name + '.png'),
      })
  }
  const changed = () => tab.evaluate(() => document.dispatchEvent(new Event('sherlock:messaging-changed')))
  async function houseTargets() {
    await hills.locator('#hills-study:enabled').waitFor()
    await expect.poll(() => door.locator('small').textContent()).toBe(String(mine.length))
    const result = await hills.evaluate((house: HTMLElement) => {
      const study = house.querySelector<HTMLButtonElement>('#hills-study')!
      const studio = house.querySelector<HTMLButtonElement>('#hills-studio')!
      const computer = house.querySelector<HTMLButtonElement>('button[data-computer]:not([hidden])')!
      const issues: string[] = []
      const owners = (x: number, y: number) => new Set(document.elementsFromPoint(x, y)
        .map(element => element.closest('button')).filter(button => button === study || button === studio))
      const check = (x: number, y: number, target: HTMLButtonElement) => {
        const count = owners(x, y).size
        if (count !== (target === computer ? 0 : 1) || document.elementFromPoint(x, y)?.closest('button') !== target)
          issues.push(`${target.id || 'computer'} at ${x},${y}`)
      }
      for (const button of [study, studio]) {
        const box = button.querySelector('span')!.getBoundingClientRect()
        for (const x of [box.left + 5, box.left + box.width / 2, box.right - 5])
          check(x, box.top + box.height / 2, button)
      }
      const { clientWidth: w, clientHeight: h } = house
      // Real landmarks in this fixed three-desk cottage, independent of the
      // clickable overlays: leftmost exposed books and the middle monitor.
      const scale = Math.min(w, h)
      const books = { x: w / 2 - scale * 0.24, y: h / 2 - scale * 0.08 }
      const desks = { x: w / 2, y: h / 2 - scale * 0.19 }
      check(books.x, books.y, study)
      check(desks.x, desks.y, studio)
      const screen = computer.getBoundingClientRect()
      check(screen.left + screen.width / 2, screen.top + screen.height / 2, computer)
      // Check every CSS pixel where the projected surfaces or their badges could
      // coincide. A topmost element alone would hide a second active button.
      const bounds = (button: HTMLButtonElement) => {
        const box = button.getBoundingClientRect()
        const path = button.querySelector('.hill-target path')?.getBoundingClientRect() ?? box
        return {
          left: Math.min(box.left, path.left), right: Math.max(box.right, path.right),
          top: Math.min(box.top, path.top), bottom: Math.max(box.bottom, path.bottom),
        }
      }
      const a = bounds(study), b = bounds(studio)
      const left = Math.ceil(Math.max(a.left, b.left)), right = Math.min(a.right, b.right)
      const top = Math.ceil(Math.max(a.top, b.top)), bottom = Math.min(a.bottom, b.bottom)
      for (let x = left; x < right && !issues.length; x++) {
        for (let y = top; y < bottom; y++) {
          if (owners(x, y).size < 2) continue
          issues.push('both rooms at ' + x + ',' + y)
          break
        }
      }
      return { books, desks, issues }
    })
    expect(result.issues).toEqual([])
    return result
  }
  async function checkLabelsClearOfGlass() {
    // Sample inside the actual tilted glass, not the empty corners of its
    // axis-aligned bounds. The screen may receive clicks even under a label.
    const covered = await screens.locator('polygon').evaluateAll((panels: SVGPolygonElement[]) => {
      const names = [...document.querySelectorAll('#studio-agents button:not([hidden])')].map(n => n.getBoundingClientRect())
      return panels.flatMap(panel => {
        const box = panel.getBoundingClientRect()
        const transform = panel.getScreenCTM()!
        for (let i = 0; i < 24; i++) {
          const p = panel.getPointAtLength(panel.getTotalLength() * i / 24).matrixTransform(transform)
          const x = p.x * 0.86 + (box.x + box.width / 2) * 0.14
          const y = p.y * 0.86 + (box.y + box.height / 2) * 0.14
          if (names.some(r => x > r.left && x < r.right && y > r.top && y < r.bottom))
            return [panel.closest('button')?.dataset.screenOwner]
        }
        return []
      })
    })
    expect(covered).toEqual([])
  }
  async function checkRoom(list: typeof agents) {
    await studio.waitFor()
    await expect.poll(() => labels.evaluateAll((nodes: HTMLElement[]) => nodes.map(n => {
      const avatar = n.querySelector('img')
      return [n.textContent?.trim(), n.dataset.character, !!avatar && avatar.naturalWidth > 0]
    })), { timeout: 9000 }).toEqual(list.map(a => [a.name, a.character, true]))
    await expect.poll(() => screens.evaluateAll((nodes: HTMLElement[]) => nodes
      .sort((a, b) => Number(a.dataset.computer) - Number(b.dataset.computer))
      .map(n => n.dataset.screenOwner)))
      .toEqual(list.map(a => a.name))
    // A monitor behind another desk or under a label is not a usable monitor.
    expect(await screens.evaluateAll((nodes: HTMLElement[]) => nodes.every(node => {
      const r = node.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === node
    }))).toBe(true)
  }
  try {
    tab.setDefaultTimeout(17000)
    await tab.route('**/*', (route: any) =>
      route.request().url() === 'http://localhost/'
        ? route.fulfill({ contentType: 'text/html;charset=utf-8', body: shell })
        : route.abort(),
    )
    await tab.exposeFunction('officeRequest', (data: { action: string; org?: string; resident?: string }) => {
      if (data.action === 'home-studio') requested.add(data.org + '/' + data.resident)
      return service.request('fixture', data)
    })
    const reads: string[] = [], saves: string[] = [], creates: string[] = []
    await tab.exposeFunction('settingsRequest', (data: {
      action: string; accountId: string; assistantId: string; profile?: { name: string; character: string; groupMentionEnabled: boolean }
    }) => {
      expect(data.accountId).toBe('reader')
      if (['athena-knowledge-folders', 'athena-skills', 'athena-models'].includes(data.action)) return []
      if (data.action === 'create-assistant' && data.profile) {
        expect(data.assistantId).toBeUndefined()
        expect(data.profile.groupMentionEnabled).toBe(false)
        const { name, character } = data.profile
        const id = agents[mine.length]!.id
        creates.push(name)
        mine.push({ id, name, character })
        return { id, title: name }
      }
      const agent = mine.find(a => a.id === data.assistantId)!
      if (data.action === 'athena-profile') {
        reads.push(data.assistantId)
        return { name: agent.name, character: agent.character, persona: '私有指令' }
      }
      if (data.action !== 'save-athena-profile' || !data.profile) throw Error('Unexpected request')
      saves.push(data.assistantId)
      agent.name = data.profile.name
    })
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: host.outputFiles[0]!.text })
    await tab.evaluate((value: unknown) => (window as any).attach(value), pages)
    await scene.locator('#town-hills canvas[data-ready]').first().waitFor()
    await scene.locator('#town-hills').press('Enter')
    await hills.locator('[data-mine]').click()
    await door.waitFor()
    const shelf = tab.getByRole('dialog', { name: '演练用户的书房' })
    for (const width of [780, 990, 1440]) {
      await tab.setViewportSize({ width, height: 852 })
      await expect.poll(async () => (await hills.boundingBox())?.width).toBe(width - 340)
      if (width === 780) await capture('compact-house')
      if (width === 990) await capture('narrow-house')
      const { books, desks } = await houseTargets()
      if (width === 990) await hills.click({ position: books })
      else await hills.locator('#hills-study span').click()
      await shelf.getByRole('button', { name: '我的共享' }).waitFor()
      await expect.poll(() => hills.getAttribute('data-level')).toBe('study')
      expect(await studio.count()).toBe(0)
      await shelf.getByRole('button', { name: '离开书架' }).click()
      await door.waitFor()
      if (width === 990) {
        await hills.click({ position: desks })
        await checkRoom(mine)
        expect(await shelf.count()).toBe(0)
        await hills.press('Escape')
        await door.waitFor()
      }
    }
    await capture('house')
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await door.click()
    await checkRoom(mine)
    await capture('studio')
    await expect.poll(() => editors.count()).toBe(mine.length)
    const portrait = editors.nth(1)
    const editor = tab.locator('.im-office-editor .im-assistant-settings')
    const name = editor.locator('.im-assistant-identity input').first()
    await create.evaluate((button: HTMLButtonElement) => button.click())
    await scene.locator('html').evaluate(() => (window as any).digitalOffice.request({ action: 'home-studio', org: 'same', resident: 'reader' }))
    expect(await editor.count()).toBe(0)
    await create.press('Enter')
    await name.waitFor()
    expect(await editor.innerText()).toContain('创建智能体')
    await name.fill('未保存')
    await editor.getByRole('button', { name: '取消', exact: true }).click()
    await editor.waitFor({ state: 'detached' })
    expect(creates).toEqual([])
    expect(reads).toEqual([])
    await checkRoom(mine)
    await portrait.evaluate((button: HTMLButtonElement) => button.click())
    expect(await editor.count()).toBe(0)
    await portrait.click()
    await name.waitFor()
    expect(await name.inputValue()).toBe('砚秋')
    await name.fill('砚秋测试')
    await editor.locator('button[type="submit"]').click()
    await editor.waitFor({ state: 'detached' })
    await expect.poll(() => labels.nth(1).innerText()).toBe('砚秋测试')
    expect(reads).toEqual([mine[1]!.id])
    expect(saves).toEqual(reads)
    expect(await studio.innerText()).not.toContain('私有指令')
    mine[1]!.name = '砚秋'
    await changed()
    await checkRoom(mine)
    const monitor = studio.locator('button[data-screen-owner="砚秋"]')
    const width = async () => (await monitor.boundingBox())?.width ?? 0
    const before = await width()
    await labels.filter({ hasText: '砚秋' }).click()
    await expect.poll(width, { timeout: 6000 }).toBeGreaterThan(before * 1.35)
    await capture('desk')
    await expect.poll(() => editors.count()).toBe(1)
    expect(await create.count()).toBe(0)
    await editors.first().press('Enter')
    await name.waitFor()
    expect(await name.inputValue()).toBe('砚秋')
    await editor.getByRole('button', { name: '取消', exact: true }).click()
    await editor.waitFor({ state: 'detached' })
    expect(saves).toHaveLength(1)
    await labels.first().focus()
    await tab.keyboard.press('Escape')
    await checkRoom(mine)
    await expect.poll(width).toBeCloseTo(before, 0)
    await tab.emulateMedia({ reducedMotion: 'reduce' })

    // Reuse the same ID and name first. A roster keyed only by ID or name
    // would leave the wrong figure behind after an avatar-only change.
    mine[1] = { ...mine[1]!, character: 'poseidon' }
    await changed()
    await checkRoom(mine)
    mine[1] = { ...mine[1]!, name: '砚秋 · 研报' }
    mine.push(...agents.slice(3, 6))
    await changed()
    await checkRoom(mine.slice(0, 6))
    await capture('six')
    const add = async (title: string, clickRobot = false) => {
      if (clickRobot) {
        // Aim above the label at the robot on the 3D cart.
        const box = (await create.boundingBox())!
        const scale = await create.evaluate((el: HTMLElement) => parseFloat(el.style.getPropertyValue('--cart-size')))
        await tab.mouse.click(box.x + box.width / 2, box.y - scale * 0.8)
      } else await create.click()
      await name.waitFor()
      expect(await name.inputValue()).not.toBe('未保存')
      await name.fill(title)
      if (process.env.STUDIO_SHOTS)
        await tab.screenshot({ path: resolve(process.env.STUDIO_SHOTS, 'create.png') })
      await editor.getByRole('button', { name: '添加', exact: true }).click()
      await editor.waitFor({ state: 'detached' })
      await expect.poll(() => labels.first().innerText()).toBe(title)
    }
    // A newly created seventh agent should bring us straight to the new floor.
    await add(agents[6]!.name)
    expect(creates).toEqual(['青岚'])
    await checkRoom(mine.slice(6))
    await create.waitFor()
    await studio.locator('#studio-prev').click()
    await checkRoom(mine.slice(0, 6))
    await studio.locator('#studio-next').click()
    await checkRoom(mine.slice(6))
    await capture('seventh')
    await editors.first().click()
    await name.waitFor()
    expect(await name.inputValue()).toBe(mine[6]!.name)
    await editor.getByRole('button', { name: '取消', exact: true }).click()
    await editor.waitFor({ state: 'detached' })
    await studio.locator('#studio-prev').click()
    await checkRoom(mine.slice(0, 6))

    const backRow = studio.locator('button[data-computer="1"]')
    const small = (await backRow.boundingBox())!.width
    await labels.nth(1).click()
    await expect.poll(async () => (await backRow.boundingBox())?.width ?? 0).toBeGreaterThan(small * 1.35)
    expect(await screens.count()).toBe(1)
    await capture('back-row')
    await hills.locator('#hills-return').click()
    await checkRoom(mine.slice(0, 6))

    // A name-only edit retains the same 3D layout and screen indices.
    mine[0] = { ...mine[0]!, name: '晨星 · 长期行业研究与宏观经济数据分析小助手' }
    await changed()
    await checkRoom(mine.slice(0, 6))
    await capture('long')
    await checkLabelsClearOfGlass()
    await tab.setViewportSize({ width: 990, height: 852 })
    await tab.evaluate(() => { document.documentElement.dataset.odysseyTheme = 'light' })
    await scene.locator('html[data-odyssey-theme="light"]').waitFor()
    await checkRoom(mine.slice(0, 6))
    await capture('narrow')
    await checkLabelsClearOfGlass()
    await tab.setViewportSize({ width: 1440, height: 852 })
    await studio.locator('button[data-computer="1"] polygon').click()
    const exit = tab.locator('#town-computer-exit')
    await exit.waitFor()
    expect(await exit.getAttribute('title')).toContain('砚秋 · 研报')
    expect(await tab.locator('iframe[data-digital-office]').count()).toBe(0)
    await exit.click()
    await checkRoom(mine.slice(0, 6))
    mine = []
    await changed()
    await checkRoom([])
    await capture('empty')
    await add('新伙伴', true)
    await checkRoom(mine)
    expect(creates).toEqual(['青岚', '新伙伴'])
    await capture('first-agent')
    await hills.press('Escape')
    await door.waitFor()
    await hills.locator('#hills-return').click()
    await hills.locator('[data-menu="lookup"]').click()
    await hills.locator('#hills-picker button').filter({ hasText: '小岚' }).click()
    await door.click()
    await checkRoom(peer)
    await capture('guest')
    expect(await editors.count()).toBe(0)
    expect(await create.count()).toBe(0)
    // A forged guest button, even with a genuine click and a known own
    // assistant ID, must never mount the host editor.
    await studio.evaluate((el: HTMLElement, id: string) => {
      const button = document.createElement('button')
      button.dataset.studioEdit = id
      button.style.cssText = 'position:absolute;left:90px;top:160px;z-index:40'
      button.textContent = 'forged'
      el.append(button)
    }, agents[0]!.id)
    await editors.first().click()
    await editors.first().evaluate((button: HTMLButtonElement) => {
      delete button.dataset.studioEdit
      button.dataset.studioCreate = ''
    })
    await create.click()
    await scene.locator('html').evaluate(() => (window as any).digitalOffice.request({ action: 'home-studio', org: 'same', resident: 'u0' }))
    expect(await editor.count()).toBe(0)
    expect(reads).toEqual([agents[1]!.id, agents[1]!.id, agents[6]!.id])
    await hills.press('Escape')
    await door.waitFor()
    expect(await hills.locator('#hills-study').getAttribute('data-resident')).toBe('u0')
    expect(requested).toEqual(new Set(['same/reader', 'same/u0']))
    expect(fixture.delivered).toEqual([])
    expect(errors).toEqual([])
  } finally {
    service.dispose()
    await browser.close()
  }
}, 90000)
