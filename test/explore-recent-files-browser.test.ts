import { expect, it } from 'vitest'
import { createExploreBrowserFixture } from './helpers/explore-menu-browser-fixture'

const { evidence, fixture, open, uiExpect } = createExploreBrowserFixture()
const names = [
  '白酒行业研究报告.pdf', '三季度投资策略.pptx', '基金行情对比.xlsx', '产品方案说明.docx',
  '客户会议纪要.md', '收益归因分析.xlsx', '项目资料摘要.pdf', '研究看板快照.png'
]
const tab = '#odyssey-explore-recent-tab'
const files = '#odyssey-explore-recent .odyssey-recent-file'

async function checkCards(page: any, theme: 'dark' | 'light') {
  const surfaces = await page.locator(files).evaluateAll((cards: HTMLElement[]) => cards.map(card => {
    const style = getComputedStyle(card)
    return [style.backgroundColor, style.backgroundImage, style.boxShadow]
  }))
  const background = theme === 'dark' ? 'rgb(39, 39, 39)' : 'rgb(247, 247, 247)'
  expect(surfaces).toEqual(names.map(() => [background, 'none', 'none']))
  await page.locator('#odyssey-explore-recent').screenshot({ path: evidence + '/recent-' + theme + '-cards.png' })
  const first = page.locator(files).first(), bounds = await first.boundingBox()
  await first.hover()
  await uiExpect(first).toHaveCSS('background-color', theme === 'dark' ? 'rgb(51, 51, 51)' : 'rgb(255, 255, 255)')
  expect(await first.boundingBox()).toEqual(bounds)
  await page.mouse.move(0, 0)
}

async function seed(page: any) {
  await page.evaluate((names: string[]) => {
    const w = window as any
    w.rowsForRecent = names.map((name, i) => ({
      name, id: 'file-' + i, usedAt: Date.now() - [0, 1, 2, 24, 25, 26, 240, 260][i]! * 3600000
    }))
    w.recentRequests = 0
    w.recentSource = {
      list() { w.recentRequests++; return w.rowsForRecent },
      resolve(id: string) { return w.rowsForRecent.find((row: any) => row.id === id) ?? null }
    }
    document.addEventListener('sherlock:knowledge-preview-file', event => {
      event.preventDefault()
      w.calls.push({ preview: (event as CustomEvent).detail })
    })
    document.addEventListener('sherlock:knowledge-show-section', event => {
      w.calls.push({ section: (event as CustomEvent).detail })
    })
  }, names)
}

it('opens the resolved file in the right pane and keeps management one click away', async () => {
  const f = await fixture({ width: 1380, height: 900 })
  const { page } = f
  try {
    await seed(page)
    await open(page)
    expect(await page.evaluate(() => (window as any).recentRequests)).toBe(0)
    expect((await page.locator('.odyssey-explore-tabs button').allTextContents()).slice(1, 4)).toEqual(['应用程序', '最近使用', '我的分身'])
    await page.locator('#odyssey-explore-apps-tab').focus()
    await page.keyboard.press('ArrowRight')
    await uiExpect(page.locator(tab)).toHaveAttribute('aria-selected', 'true')
    await uiExpect(page.locator(files)).toHaveCount(8)
    const grid = page.locator('.odyssey-recent-grid')
    expect(await grid.locator('.odyssey-recent-name').allTextContents()).toEqual(names)
    await uiExpect(grid.locator('time').first()).toHaveText(/^今天 \d\d:\d\d$/)
    await uiExpect(grid.locator('time').nth(3)).toHaveText(/^昨天 \d\d:\d\d$/)
    await checkCards(page, 'dark')
    await page.screenshot({ path: evidence + '/recent-dark.png' })
    const geometry = await page.locator(files).evaluateAll((cards: HTMLElement[]) => cards.map(card => {
      const rect = card.getBoundingClientRect(), panel = card.closest('[role=tabpanel]')!.getBoundingClientRect()
      return { x: rect.left - panel.left, y: rect.top - panel.top, w: rect.width, h: rect.height,
        images: Array.from(card.querySelectorAll('svg'), image =>
          [image.viewBox.baseVal.width, image.viewBox.baseVal.height, image.clientWidth, image.clientHeight, image.ariaHidden]) }
    }))
    for (const [i, card] of geometry.entries()) {
      expect(card.x).toBeCloseTo(20 + i % 4 * (186 + 80 / 3), 1)
      expect(card.y).toBeCloseTo(60 + Math.floor(i / 4) * 126.286, 1)
      expect(card.w).toBeCloseTo(186, 1)
      expect(card.h).toBeCloseTo(106.286, 1)
      expect(card.images).toEqual([[24,24,24,24,'true']])
    }
    expect(await page.locator('.odyssey-recent-heading img').evaluate((el: HTMLImageElement) =>
      [el.naturalWidth, el.naturalHeight, el.offsetWidth, el.offsetHeight])).toEqual([14,14,14,14])
    await page.evaluate(() => { (window as any).rowsForRecent[1].name = '新的策略名称.pptx' })
    await page.locator(files).nth(1).click()
    await uiExpect(page.locator('dialog.odyssey-explore')).toBeHidden()
    expect(await page.evaluate(() => (window as any).calls.filter((c: any) => c.preview))).toEqual([
      { preview: { id: 'file-1', name: '新的策略名称.pptx' } }
    ])
    await open(page)
    await uiExpect(grid.locator('.odyssey-recent-name').nth(1)).toHaveText('新的策略名称.pptx')
    await page.getByRole('button', { name: '打开知识库', exact: true }).click()
    await uiExpect(page.locator('dialog.odyssey-explore')).toBeHidden()
    expect(await page.evaluate(() => (window as any).calls.filter((c: any) => c.openApp || c.section))).toEqual([
      { openApp: 'knowledge' }, { section: 'home' }
    ])
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('uses the same folded page and distinct marks for every file type including media and unknown types', async () => {
  const f = await fixture()
  const { page } = f
  try {
    await seed(page)
    await open(page)
    await page.locator(tab).click()
    await uiExpect(page.locator(files)).toHaveCount(8)
    const shapes = () => page.locator(files).evaluateAll((buttons: HTMLElement[]) => buttons.map(button => {
      const [body, fold, mark] = button.querySelectorAll('svg path')
      return { format: button.dataset.format, body: body!.getAttribute('d'), fold: fold!.getAttribute('d'),
        mark: mark!.getAttribute('d'), stroke: mark!.getAttribute('stroke-width'), color: body!.getAttribute('fill') }
    }))
    const initial = await shapes()
    await page.evaluate(() => {
      const w = window as any
      ;['音乐.mp3', '视频.mp4', '附件.zip'].forEach((name, i) => { w.rowsForRecent[i].name = name })
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    await uiExpect(page.locator(files).first()).toHaveText(/音乐/)
    const all = [...initial, ...await shapes()]
    expect(new Set(all.map(row => row.format)).size).toBe(9)
    expect(new Set(all.map(row => row.color)).size).toBe(9)
    expect(new Set(all.map(row => row.mark)).size).toBe(9)
    expect(new Set(all.map(row => row.body)).size).toBe(1)
    expect(new Set(all.map(row => row.fold)).size).toBe(1)
    expect(new Set(all.map(row => row.stroke))).toEqual(new Set(['1.6']))
    await page.locator('#odyssey-explore-recent').screenshot({ path: evidence + '/recent-media.png' })
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('adapts the file grid to narrow and short windows, search, theme and language', async () => {
  const f = await fixture({ dark: false, reduced: false, width: 1250, height: 850 })
  const { page } = f
  try {
    await seed(page)
    await page.evaluate(() => { (window as any).rowsForRecent[1].name = '用户的会议纪要与风险归因分析'.repeat(10) + '.PPTX' })
    await open(page)
    await page.locator(tab).click()
    await uiExpect(page.locator(files)).toHaveCount(8)
    await page.waitForFunction(() => !document.querySelector('#odyssey-explore-recent')!.getAnimations().length)
    await checkCards(page, 'light')
    await page.screenshot({ path: evidence + '/recent-light.png' })
    const title = page.locator('.odyssey-recent-name').nth(1)
    expect(await title.evaluate((el: HTMLElement) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
    await page.getByRole('button', { name: '搜索会话', exact: true }).click()
    await uiExpect(page.locator(files)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await uiExpect(page.locator(files)).toHaveCount(8)
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'en' })
    await uiExpect(page.locator(tab)).toHaveText('Recent')
    await uiExpect(page.getByRole('button', { name: 'Open Knowledge Base' })).toBeVisible()
    await uiExpect(page.locator('.odyssey-recent-name').first()).toHaveText(names[0])
    for (const [width, height, columns] of [[900,590,4],[714,650,3],[420,620,2],[316,570,1]] as const) {
      await page.setViewportSize({ width, height })
      const grid = page.locator('.odyssey-recent-grid')
      const size = await grid.evaluate((el: HTMLElement) => ({
        cols: getComputedStyle(el).gridTemplateColumns.split(' ').length,
        overflow: el.scrollWidth - el.clientWidth, bottom: el.getBoundingClientRect().bottom
      }))
      expect(size.cols).toBe(columns)
      expect(size.overflow).toBeLessThanOrEqual(1)
      expect(size.bottom).toBeLessThanOrEqual(height)
      await page.locator(files).last().focus()
      await uiExpect(page.locator(files).last()).toBeInViewport()
      await uiExpect(page.getByRole('button', { name: 'Open Knowledge Base' })).toBeInViewport()
      await page.screenshot({ path: evidence + '/recent-' + width + '.png' })
    }
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('handles unavailable files, errors and account changes without leaking older results', async () => {
  const f = await fixture()
  const { page } = f
  try {
    await open(page)
    await page.locator(tab).click()
    await uiExpect(page.getByText('暂无最近使用的文件')).toBeVisible()
    await page.evaluate(() => {
      ;(window as any).recentSource = { list() { throw Error('failure') } }
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
    })
    await uiExpect(page.getByText('暂时无法读取最近文件')).toBeVisible()
    await seed(page)
    await page.getByRole('button', { name: '重试', exact: true }).click()
    await uiExpect(page.locator(files)).toHaveCount(8)
    await page.evaluate(() => { (window as any).rowsForRecent.shift() })
    await page.locator(files).first().click()
    await uiExpect(page.getByText('此文件已不可用')).toBeVisible()
    await uiExpect(page.locator(files)).toHaveCount(7)
    await page.evaluate(() => {
      const w = window as any
      w.recentSource.list = () => new Promise(resolve => { w.resolveOldFiles = resolve })
      document.dispatchEvent(new Event('sherlock:knowledge-changed'))
      document.dispatchEvent(new Event('sherlock:knowledge-account-changed'))
    })
    await uiExpect(page.locator('dialog.odyssey-explore')).toBeHidden()
    await page.evaluate(() => {
      const w = window as any
      w.recentSource.list = () => []
      w.resolveOldFiles(w.rowsForRecent)
    })
    await open(page)
    await uiExpect(page.getByText('暂无最近使用的文件')).toBeVisible()
    await uiExpect(page.locator(files)).toHaveCount(0)
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)
