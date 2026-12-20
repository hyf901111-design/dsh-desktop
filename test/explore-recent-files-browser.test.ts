import { expect, it } from 'vitest'
import { createExploreBrowserFixture } from './helpers/explore-menu-browser-fixture'

const { evidence, fixture, open, uiExpect } = createExploreBrowserFixture()
const names = [
  '白酒行业研究报告.pdf', '三季度投资策略.pptx', '基金行情对比.xlsx', '产品方案说明.docx',
  '客户会议纪要.md', '收益归因分析.xlsx', '项目资料摘要.pdf', '研究看板快照.png'
]
const library = [
  ...names, '市场周报.pdf', '路演资料.pptx', '组合表现.xlsx', '行业研究计划.docx',
  '访谈录音.mp3', '公司调研纪要.md', '配置建议.pdf', '访谈回放.mp4',
  '产品月报.pdf', '策略回顾.pptx', '指数成分.csv', '基金经理访谈.docx',
  '会议记录.md', '路演海报.jpg', '客户资料清单.xlsx', '超出页数的附件.zip'
]
const tab = '#odyssey-explore-recent-tab'
const panel = '#odyssey-explore-recent'
const activeGrid = panel + ' .odyssey-recent-page:not([inert]) .odyssey-recent-grid'
const files = activeGrid + ' .odyssey-recent-file'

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

async function seed(page: any, rows = library) {
  await page.evaluate((names: string[]) => {
    const w = window as any
    w.rowsForRecent = names.map((name, i) => ({
      name, id: 'file-' + i, usedAt: Date.now() - ([0, 1, 2, 24, 25, 26, 240, 260][i] ?? i * 48) * 3600000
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
  }, rows)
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
    const grid = page.locator(activeGrid)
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
    for (const [width, height, columns] of [[900,590,4],[800,640,4],[714,650,3],[420,620,2],[316,570,1]] as const) {
      await page.setViewportSize({ width, height })
      const grid = page.locator(activeGrid)
      const size = await grid.evaluate((el: HTMLElement) => ({
        cols: getComputedStyle(el).gridTemplateColumns.split(' ').length,
        overflow: el.scrollWidth - el.clientWidth, bottom: el.parentElement!.getBoundingClientRect().bottom,
        scroll: getComputedStyle(el.parentElement!).overflowY
      }))
      expect(size.cols).toBe(columns)
      expect(size.overflow).toBeLessThanOrEqual(1)
      expect(size.scroll).toBe('auto')
      expect(size.bottom).toBeLessThanOrEqual(height)
      await page.locator(files).last().focus()
      await uiExpect(page.locator(files).last()).toBeInViewport({ ratio: .99 })
      await uiExpect(page.locator('[data-recent-page-anchor="3"]')).toBeInViewport({ ratio: .99 })
      await uiExpect(page.getByRole('button', { name: 'Open Knowledge Base' })).toBeInViewport()
      await page.screenshot({ path: evidence + '/recent-' + width + '.png' })
    }
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('turns three pages one swipe at a time and uses the last slot to open All files', async () => {
  const f = await fixture({ width: 1380, height: 900, reduced: false })
  const { page } = f
  try {
    await seed(page)
    await open(page)
    await page.locator(tab).click()
    const pages = page.locator('.odyssey-recent-pages')
    const dots = pages.locator('[data-recent-page-anchor]')
    const lastCard = page.getByRole('button', { name: '进入知识库', exact: true })
    await uiExpect(dots).toHaveCount(3)
    await uiExpect(pages.locator('.odyssey-recent-file')).toHaveCount(23)
    async function check(index: number) {
      await uiExpect(pages).toHaveAttribute('data-recent-page', String(index))
      await uiExpect(dots.nth(index - 1)).toHaveAttribute('aria-current', 'page')
      await uiExpect(pages.locator('.odyssey-recent-page[inert][aria-hidden=true]')).toHaveCount(2)
      await uiExpect(page.locator(files).first()).toHaveAttribute('aria-label', library[8 * (index - 1)]!)
      await uiExpect(lastCard).toHaveCount(index === 3 ? 1 : 0)
      await uiExpect(page.locator(files).first()).toBeInViewport({ ratio: .99 })
    }
    await check(1)
    await pages.hover()
    await page.mouse.wheel(180, 0)
    await page.mouse.wheel(0, -180)
    await check(1)
    await page.mouse.wheel(0, 180)
    await page.mouse.wheel(0, 180)
    await check(2)
    await page.waitForTimeout(580)
    await page.mouse.wheel(0, -180)
    await check(1)
    await page.waitForTimeout(580)
    await page.mouse.wheel(0, 160)
    await check(2)
    await page.waitForTimeout(580)
    await page.mouse.wheel(0, 160)
    await check(3)
    await uiExpect(page.locator(activeGrid + ' > :last-child')).toHaveText('进入知识库')
    await page.waitForTimeout(580)
    await page.mouse.wheel(0, 160)
    await check(3)
    await page.screenshot({ path: evidence + '/recent-last-dark.png' })
    await page.locator(panel).screenshot({ path: evidence + '/recent-last-cards.png' })
    await dots.first().click()
    await check(1)
    await dots.last().click()
    await check(3)
    await lastCard.click()
    await uiExpect(page.locator('dialog.odyssey-explore')).toBeHidden()
    expect(await page.evaluate(() => (window as any).calls.filter((c: any) => c.openApp || c.section))).toEqual([
      { openApp: 'knowledge' }, { section: 'home' }
    ])
    await open(page)
    await check(1)
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('keeps the lower rows within reach before paging and supports keyboard navigation across pages', async () => {
  const f = await fixture({ width: 420, height: 620, dark: false })
  const { page } = f
  try {
    await seed(page)
    await open(page)
    await page.locator(tab).click()
    const pages = page.locator('.odyssey-recent-pages')
    const current = page.locator('.odyssey-recent-page:not([inert])')
    const lastCard = page.getByRole('button', { name: '进入知识库', exact: true })
    await uiExpect(pages).toHaveAttribute('data-recent-page', '1')
    await pages.hover()
    await page.mouse.wheel(0, 600)
    await uiExpect(page.locator(files).last()).toBeInViewport({ ratio: .98 })
    await uiExpect(pages).toHaveAttribute('data-recent-page', '1')
    expect(await current.evaluate((el: HTMLElement) => el.scrollTop)).toBeGreaterThan(0)
    await page.waitForTimeout(190)
    await page.mouse.wheel(0, 100)
    await uiExpect(pages).toHaveAttribute('data-recent-page', '2')
    await uiExpect(page.locator(files).first()).toBeInViewport({ ratio: .98 })
    await page.locator(files).first().press('PageDown')
    await uiExpect(page.locator(files).first()).toHaveAttribute('aria-label', library[16]!)
    await uiExpect(page.locator(files).first()).toBeFocused()
    await page.keyboard.press('End')
    await uiExpect(lastCard).toBeFocused()
    await uiExpect(lastCard).toBeInViewport({ ratio: .98 })
    await page.setViewportSize({ width: 1240, height: 800 })
    await uiExpect(lastCard).toBeInViewport({ ratio: .98 })
    await uiExpect(pages).toHaveAttribute('data-recent-page', '3')
    await page.mouse.move(0, 0)
    await page.screenshot({ path: evidence + '/recent-last-light.png' })
    await page.keyboard.press('PageUp')
    await uiExpect(page.locator(files).last()).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await uiExpect(page.locator(files).first()).toBeFocused()
    await page.keyboard.press('Home')
    await uiExpect(page.locator(files).first()).toHaveAttribute('aria-label', library[0]!)
    await page.keyboard.press('End')
    await page.locator(files).last().click()
    await uiExpect(page.locator('dialog.odyssey-explore')).toBeHidden()
    expect(await page.evaluate(() => (window as any).calls.filter((c: any) => c.preview))).toEqual([
      { preview: { id: 'file-22', name: library[22] } }
    ])
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('allows vertical touch swipes and ignores horizontal gestures, taps and pinching', async () => {
  const f = await fixture({ width: 1080, height: 720 })
  const { page } = f
  try {
    await seed(page)
    await open(page)
    await page.locator(tab).click()
    const pages = page.locator('.odyssey-recent-pages')
    await uiExpect(pages).toHaveAttribute('data-recent-page', '1')
    const swipe = async (x: number, y: number, multi = false) => {
      const start = { identifier: 1, clientX: 200, clientY: 370 }
      await pages.dispatchEvent('touchstart', { touches: multi ? [start, { ...start, identifier: 2 }] : [start] })
      await pages.dispatchEvent('touchend', { changedTouches: [{ ...start, clientX: 200 + x, clientY: 370 + y }] })
    }
    await swipe(100, -70)
    await swipe(0, -10)
    await swipe(0, -90, true)
    await uiExpect(pages).toHaveAttribute('data-recent-page', '1')
    await swipe(1, -84)
    await uiExpect(pages).toHaveAttribute('data-recent-page', '2')
    await swipe(-3, 91)
    await uiExpect(pages).toHaveAttribute('data-recent-page', '1')
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30000)

it('uses only populated pages and keeps a file beside the shortcut at exact page boundaries', async () => {
  const f = await fixture()
  const { page } = f
  try {
    await seed(page)
    await open(page)
    await page.locator(tab).click()
    const pages = page.locator('.odyssey-recent-page')
    await uiExpect(pages).toHaveCount(3)
    await page.locator('[data-recent-page-anchor="3"]').click()
    for (const [size, counts] of [[16, [8,7,1]], [8, [7,1]], [7, [7]], [1, [1]]] as const) {
      await page.evaluate((length: number) => {
        ;(window as any).rowsForRecent.length = length
        document.dispatchEvent(new Event('sherlock:knowledge-changed'))
      }, size)
      await uiExpect(page.locator(panel + ' .odyssey-recent-file')).toHaveCount(size)
      expect(await pages.evaluateAll((rows: HTMLElement[]) => rows.map(row => row.querySelectorAll('.odyssey-recent-file').length))).toEqual(counts)
      await uiExpect(page.locator(activeGrid + ' > :last-child')).toHaveText('进入知识库')
      await uiExpect(page.locator(panel + ' .odyssey-recent-pagination')).toHaveJSProperty('hidden', counts.length < 2)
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
    await uiExpect(page.locator(files)).toHaveCount(8)
    await uiExpect(page.locator(files).first()).toHaveAttribute('aria-label', names[1]!)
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
