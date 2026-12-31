import { expect, it } from 'vitest'
import { createExploreBrowserFixture, mountTownDesktop } from './helpers/explore-menu-browser-fixture'
import { MESSAGING_ATHENA, type TwinSummary } from '../src/shared/messaging'

const ui = createExploreBrowserFixture(process.env.SHERLOCK_EXPLORE_EVIDENCE ?? '/tmp/sherlock-explore-twin')

async function launch(options: Parameters<typeof ui.fixture>[0] = {}, townDepth = 0) {
  const fixture = await ui.fixture({ width: 1380, height: 900, ...options })
  const { page, errors } = fixture
  page.setDefaultTimeout(4500)
  page.on('console', (message: any) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text())
  })
  await page.addStyleTag({ path: 'src/preload/messaging/workspace.css' })
  await page.evaluate(() => {
    const w = window as any
    const api = w.twin = {
      requests: [] as any[],
      summary: null as TwinSummary | null,
      profile: { name: '林知夏的数字分身', character: 'athena', persona: '作为我的研究助理，先给结论，再列依据。',
        skillIds: ['builtin:docs', 'builtin:data'], groupSharedMemory: '不展示在概览里的群聊内容' },
      memory: { enabled: true, hash: 'rev-1', content: '偏好简洁的中文周报，重要数据保留出处。',
        rows: [{ id: '1', kind: 'preference', title: '周报格式', content: '偏好简洁的中文周报，重要数据保留出处。', lastConfirmedAt: 1000 }] },
      snapshot: { accountId: 'qa-owner', directory: { cloudKnowledge: true }, assistantAccountSync: { status: 'synced', revision: 1 } }
    }
    w.twinSource = {
      getSnapshot: () => api.snapshot,
      subscribe: (notify: () => void) => { w.notifyTwin = notify; return () => { delete w.notifyTwin } },
      async request(input: any) {
        api.requests.push(input)
        if (input.accountId !== 'qa-owner' || (input.assistantId && input.assistantId !== 'athena:personal')) throw Error('Wrong owner or assistant')
        switch (input.action) {
          case 'athena-profile':
            if (w.failProfile) throw Error('offline')
            if (w.holdProfile) await new Promise(resolve => { w.resume = resolve })
            return structuredClone(api.profile)
          case 'athena-twin-summary': {
            if (w.failSummary) throw Error('offline')
            const value = structuredClone(api.summary ?? null)
            if (w.holdSummary) await new Promise(resolve => { w.resumeSummary = resolve })
            return value
          }
          case 'athena-memory':
            if (w.failMemory) throw Error('offline')
            if (input.command.type === 'settings') api.memory.enabled = input.command.use
            if (input.command.type === 'document-save') {
              api.memory.content = api.memory.rows[0]!.content = input.command.content
              api.memory.hash = 'rev-2'
            }
            return structuredClone(api.memory)
          case 'athena-models': return []
          case 'athena-knowledge-folders': return [{ id: 'notes', name: '调研笔记' }]
          case 'athena-skills': return [{ id: 'builtin:docs', name: '文档分析', enabled: true, description: '文档分析' },
            { id: 'builtin:data', name: '数据整理', enabled: true, description: '数据整理' }]
          case 'save-athena-profile': api.profile = input.profile; return api.profile
          default: throw Error('Unexpected action')
        }
      }
    }
    w.fixture.restart()
  })
  if (townDepth) await mountTownDesktop(page, townDepth)
  await ui.open(page)
  const tab = page.getByRole('tab', { name: '我的分身', exact: true })
  const panel = page.locator('#odyssey-explore-twin')
  const card = panel.locator('.odyssey-twin-card')
  const requests = () => page.evaluate(() => (window as any).twin.requests)
  return { ...fixture, tab, panel, card, requests }
}

it('shows the primary agent, live Chat face and branded badge within the Explore viewport', async () => {
  const { page, tab, panel, card, requests, errors, close } = await launch({ reduced: false })
  try {
    expect(await requests()).toEqual([])
    await tab.click()
    await ui.uiExpect(card).toBeVisible()
    await ui.uiExpect(panel).toContainText('文档分析、数据整理')
    await ui.uiExpect(panel).toContainText('重要数据保留出处')
    await ui.uiExpect(panel).not.toContainText('不展示在概览里的群聊内容')
    expect((await requests()).filter((r: any) => ['athena-profile', 'athena-memory'].includes(r.action)).map((r: any) => r.assistantId))
      .toEqual([MESSAGING_ATHENA, MESSAGING_ATHENA])
    const face = card.locator('.im-digital-avatar [data-render=model]')
    await ui.uiExpect(face).toBeVisible()
    await ui.uiExpect(card).toContainText('林知夏的数字分身')
    expect(await face.evaluate((el: HTMLElement) => el.getAnimations({ subtree: true }).map(a => (a as CSSAnimation).animationName)))
      .toContain('im-figure-look')
    await ui.uiExpect(panel.locator('.odyssey-twin-strap img:visible')).toHaveAttribute('src', /^data:image\/svg/)
    await expect.poll(() => card.evaluate((node: HTMLElement) => node.style.getPropertyValue('--twin-light')), { timeout: 5000 }).toBe('45%')
    expect(await panel.locator('img').evaluateAll((imgs: HTMLImageElement[]) => imgs.every(img => img.naturalWidth > 0))).toBe(true)
    await page.screenshot({ path: ui.evidence + '/twin-dark.png' })
    await card.click()
    await ui.uiExpect(card).toHaveAttribute('data-flipped', 'true')
    await card.locator('.odyssey-twin-faces').evaluate((el: HTMLElement) => Promise.allSettled(el.getAnimations().map(a => a.finished)))
    await page.screenshot({ path: ui.evidence + '/twin-back.png' })
    await card.press('Space')
    await ui.uiExpect(card).toHaveAttribute('data-flipped', 'false')
    await expect.poll(() => card.evaluate((node: HTMLElement) => node.style.getPropertyValue('--twin-light')), { timeout: 5000 }).toBe('45%')
    const box = await card.boundingBox()
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(center.x, center.y)
    await page.mouse.down()
    const target = await panel.getByRole('button', { name: '编辑设定' }).boundingBox()
    const grip = { x: target.x + target.width / 2, y: target.y + target.height / 2 }
    await page.mouse.move(grip.x, grip.y, { steps: 18 })
    expect((await card.boundingBox()).x).toBeGreaterThan(box.x + 500)
    expect(await card.evaluate((node: HTMLElement, point: any) =>
      node.contains(document.elementFromPoint(point.x, point.y)), grip)).toBe(true)
    // No more pointer events: the middle of the woven strip should still
    // move, and the two curved paths must meet at the same metal ring.
    await page.waitForFunction(() => {
      const path = document.querySelector<SVGPathElement>('[data-band=front]')!
      const length = path.getTotalLength()
      const a = path.getPointAtLength(0), b = path.getPointAtLength(length)
      return path.getPointAtLength(length / 2).y - (a.y + b.y) / 2 > 36
    })
    const joint = await panel.locator('[data-band]').evaluateAll((paths: SVGPathElement[]) => paths.map(path => {
      const end = path.getPointAtLength(path.getTotalLength())
      return [end.x, end.y]
    }))
    expect(joint).toHaveLength(2)
    expect(joint[0]).toEqual(joint[1])
    await ui.uiExpect(panel.locator('.odyssey-twin-strap img:visible')).toHaveCount(3)
    await page.screenshot({ path: ui.evidence + '/twin-drag.png' })
    await page.mouse.up()
    await ui.uiExpect(card).toHaveAttribute('data-flipped', 'false')
    await ui.uiExpect(page.getByRole('dialog', { name: '角色设定' })).toHaveCount(0)
    await page.waitForFunction(() => !document.querySelector('.odyssey-twin-stage[data-free]'))
    expect(await card.boundingBox()).toEqual(box)
    await ui.uiExpect(panel).toBeVisible()
    expect(errors).toEqual([])
  } finally { await close() }
}, 25000)

it('lets the badge follow a pointer across the entire window without a caption or accidental actions', async () => {
  const { page, tab, panel, card, errors, close } = await launch({ reduced: true })
  try {
    await tab.click()
    await ui.uiExpect(card).toBeVisible()
    await ui.uiExpect(panel).not.toContainText('拖动工卡')
    const box = await card.boundingBox()
    const viewport = await panel.boundingBox()
    const row = panel.locator('[data-twin-section=profile]')
    const original = await row.boundingBox()
    await page.mouse.move(box.x + box.width * .55, box.y + box.height * .55)
    await page.mouse.down()
    for (const [x, y] of [[260, 181], [1170, 706], [105, 719], [693, 241], [1228, 480]] as const) {
      await page.mouse.move(x, y, { steps: 9 })
      const bounds = await card.boundingBox()
      expect(Math.abs(bounds.x + bounds.width / 2 - x)).toBeLessThan(42)
      expect(Math.abs(bounds.y + bounds.height / 2 - y)).toBeLessThan(42)
      expect(await card.evaluate((node: HTMLElement, [x, y]: [number, number]) => node.contains(document.elementFromPoint(x, y)), [x, y])).toBe(true)
      expect(await row.boundingBox()).toEqual(original)
      expect(await panel.boundingBox()).toEqual(viewport)
    }
    await page.mouse.up()
    await ui.uiExpect(card).toHaveAttribute('data-flipped', 'false')
    expect(await card.boundingBox()).toEqual(box)
    await card.click()
    await ui.uiExpect(card).toHaveAttribute('data-flipped', 'true')
    expect(errors).toEqual([])
  } finally { await close() }
}, 15000)

it('centres the three twin editors on the nested computer and restores their triggers', async () => {
  const { page, tab, panel, errors, close } = await launch({}, 2)
  try {
    await tab.click()
    const dialog = page.locator('.odyssey-twin-editor dialog:modal')
    for (const name of ['编辑设定', '管理记忆', '调整能力']) {
      const trigger = panel.getByRole('button', { name, exact: true })
      await trigger.click()
      await dialog.locator('form').waitFor()
      const geometry = await dialog.evaluate(async (node: HTMLElement) => {
        await Promise.all(node.getAnimations().map(animation => animation.finished))
        const box = node.getBoundingClientRect()
        const glass = document.querySelector('#root')!.getBoundingClientRect()
        const veil = getComputedStyle(node, '::backdrop')
        return {
          dx: box.left + box.right - glass.left - glass.right,
          dy: box.top + box.bottom - glass.top - glass.bottom,
          scale: box.width / node.offsetWidth, expected: glass.width / innerWidth,
          veil: Number(veil.scale), clip: veil.clipPath,
          inside: box.height <= glass.height && box.width <= glass.width,
        }
      })
      expect(geometry.inside).toBe(true)
      expect(Math.abs(geometry.dx)).toBeLessThan(1)
      expect(Math.abs(geometry.dy)).toBeLessThan(1)
      expect(geometry.scale).toBeCloseTo(geometry.expected, 2)
      expect(geometry.veil).toBeCloseTo(geometry.expected, 4)
      expect(geometry.clip).toContain('round 15px')
      await page.keyboard.press('Escape')
      await ui.uiExpect(trigger).toBeFocused()
    }
    expect(errors).toEqual([])
  } finally { await close() }
}, 15000)

it('keeps all three summaries intact when dismissing an editor without saving', async () => {
  const { page, tab, panel, requests, errors, close } = await launch()
  try {
    await page.evaluate(() => {
      (window as any).twin.summary = { profile: '先说结论。', memory: '引用保留出处。', capabilities: '我可以制作简报。', updatedAt: Date.now() }
    })
    await tab.click()
    const info = panel.locator('.odyssey-twin-info')
    await ui.uiExpect(info.locator('[data-summary-source=model]')).toHaveCount(3)
    const original = await info.textContent()
    await info.evaluate((node: HTMLElement) => {
      const w = window as any
      w.holdSummary = true
      w.textChanges = []
      new MutationObserver(() => w.textChanges.push(node.textContent)).observe(node, {
        childList: true, characterData: true, subtree: true
      })
    })
    const dialog = page.locator('.odyssey-twin-editor dialog')
    for (const [entry, exit] of [['编辑设定', '关闭'], ['编辑设定', '取消'], ['管理记忆', '返回分身'], ['调整能力', 'Escape']] as const) {
      const trigger = panel.getByRole('button', { name: entry })
      await trigger.click()
      await dialog.locator('form').waitFor()
      if (entry === '编辑设定') await dialog.getByRole('textbox', { name: '角色设定' }).fill('不保存这次编辑')
      if (exit === 'Escape') await page.keyboard.press('Escape')
      else await dialog.getByRole('button', { name: exit, exact: true }).click()
      await ui.uiExpect(trigger).toBeFocused()
      expect(await info.textContent()).toBe(original)
    }
    expect(await page.evaluate(() => (window as any).textChanges)).toEqual([])
    expect((await requests()).filter((r: any) => r.action === 'athena-twin-summary')).toHaveLength(1)
    expect(errors).toEqual([])
  } finally { await close() }
}, 15000)

it('keeps the last report during a saved edit and accepts the replacement even with another editor open', async () => {
  const { page, tab, panel, requests, errors, close } = await launch()
  const dialog = page.locator('.odyssey-twin-editor dialog')
  const generated = panel.locator('[data-summary-source=model]')
  try {
    await page.evaluate(() => {
      (window as any).twin.summary = { profile: '先说结论。', memory: '记得你要标注出处。', capabilities: '我能整理数据。', updatedAt: Date.now() }
    })
    await tab.click()
    await ui.uiExpect(generated).toHaveCount(3)
    const original = await generated.allTextContents()
    await panel.getByRole('button', { name: '编辑设定' }).click()
    await dialog.getByRole('textbox', { name: '角色设定' }).fill('帮我复核调研数据')
    await page.evaluate(() => {
      const w = window as any
      w.holdSummary = true
      w.twin.summary.profile = '我会核对每一项调研数据。'
    })
    await dialog.getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForFunction(() => !!(window as any).resumeSummary)
    expect(await generated.allTextContents()).toEqual(original)
    await panel.getByRole('button', { name: '调整能力' }).click()
    await dialog.locator('form').waitFor()
    await page.evaluate(() => (window as any).resumeSummary())
    await ui.uiExpect(generated.first()).toHaveText('我会核对每一项调研数据。')
    await page.keyboard.press('Escape')
    await ui.uiExpect(dialog).toHaveCount(0)
    expect((await requests()).filter((r: any) => r.action === 'athena-twin-summary')).toHaveLength(2)
    expect(errors).toEqual([])
  } finally { await close() }
}, 15000)

it('removes obsolete memories immediately without clearing role and skills while a new summary is pending', async () => {
  const { page, tab, panel, errors, close } = await launch()
  const dialog = page.locator('.odyssey-twin-editor dialog')
  const generated = panel.locator('[data-summary-source=model]')
  try {
    await page.evaluate(() => {
      (window as any).twin.summary = { profile: '简洁直接。', memory: '你喜欢中文周报。', capabilities: '我会写简报。', updatedAt: Date.now() }
    })
    await tab.click()
    await ui.uiExpect(generated).toHaveCount(3)
    await panel.getByRole('button', { name: '管理记忆' }).click()
    await dialog.getByRole('button', { name: '编辑', exact: true }).click()
    await dialog.getByRole('textbox', { name: '记忆内容' }).fill('请使用英文写月报。')
    await page.evaluate(() => {
      const w = window as any
      w.holdSummary = true
      w.twin.summary.memory = '我记得月报用英文撰写。'
    })
    await dialog.getByRole('button', { name: '保存记忆' }).click()
    await dialog.getByRole('button', { name: '返回分身' }).click()
    await page.waitForFunction(() => !!(window as any).resumeSummary)
    await ui.uiExpect(panel).not.toContainText('中文周报')
    await ui.uiExpect(panel).toContainText('请使用英文写月报')
    expect(await generated.allTextContents()).toEqual(['简洁直接。', '我会写简报。'])
    await page.evaluate(() => (window as any).resumeSummary())
    await ui.uiExpect(panel).toContainText('我记得月报用英文撰写。')
    // A second device can turn memory off while a new summary is being prepared.
    await page.evaluate(() => {
      const w = window as any
      delete w.resumeSummary
      w.twin.memory.enabled = false
      w.twin.snapshot = { ...w.twin.snapshot, assistantAccountSync: { revision: 2 } }
      w.twin.summary.memory = '长期记忆目前没有开启。'
      w.notifyTwin()
    })
    await page.waitForFunction(() => !!(window as any).resumeSummary)
    await ui.uiExpect(panel.locator('[data-twin-section=memory]')).toContainText('记忆已关闭')
    await ui.uiExpect(panel).not.toContainText('月报用英文')
    expect(await generated.allTextContents()).toEqual(['简洁直接。', '我会写简报。'])
    await page.evaluate(() => (window as any).resumeSummary())
    await ui.uiExpect(panel).toContainText('长期记忆目前没有开启。')
    expect(errors).toEqual([])
  } finally { await close() }
}, 15000)

it('updates all three summaries in place after model refreshes, edits and offline recovery', async () => {
  const { page, tab, panel, card, requests, errors, close } = await launch()
  const generated = panel.locator('[data-summary-source=model]')
  try {
    await page.evaluate(() => {
      const w = window as any
      w.holdSummary = true
      w.twin.summary = { profile: '旧角色总结', memory: '旧记忆总结', capabilities: '旧能力总结', updatedAt: Date.now() }
    })
    await tab.click()
    await page.waitForFunction(() => !!(window as any).resumeSummary)
    await ui.uiExpect(card).toBeVisible()
    await ui.uiExpect(panel).toContainText('重要数据保留出处')
    const box = await card.boundingBox()
    await page.evaluate(() => {
      const w = window as any
      w.holdSummary = false
      w.twin.summary = { profile: '我擅长梳理调研线索，先说核心判断。', memory: '我会按你喜欢的格式整理每周动态。',
        capabilities: '我能把调研数据整理成图表，帮你快速对比。', updatedAt: Date.now() }
      w.twin.snapshot = { ...w.twin.snapshot, twinSummaryRevision: 1 }
      w.notifyTwin()
    })
    await ui.uiExpect(generated).toHaveCount(3)
    await page.evaluate(() => (window as any).resumeSummary())
    await ui.uiExpect(panel).toContainText('我擅长梳理调研线索')
    await ui.uiExpect(panel).toContainText('喜欢的格式整理每周动态')
    await ui.uiExpect(panel).toContainText('帮你快速对比')
    await ui.uiExpect(panel).not.toContainText('旧角色总结')
    await ui.uiExpect(generated.first().locator('p')).toHaveAttribute('title', /AI 总结/)
    expect(await card.boundingBox()).toEqual(box)
    await page.screenshot({ path: ui.evidence + '/twin-ai.png' })
    await panel.getByRole('button', { name: '编辑设定' }).click()
    const dialog = page.getByRole('dialog', { name: '角色设定' })
    await dialog.getByRole('textbox', { name: '角色设定' }).fill('请直接标出本周变化。')
    await page.evaluate(() => { (window as any).twin.summary.profile = '我会优先指出本周的重要变化。' })
    await dialog.getByRole('button', { name: '保存', exact: true }).click()
    await ui.uiExpect(panel).toContainText('优先指出本周的重要变化')
    const calls = (await requests()).filter((r: any) => r.action === 'athena-twin-summary')
    expect(calls.at(-1)).toEqual({ action: 'athena-twin-summary', accountId: 'qa-owner', locale: 'zh' })
    await page.evaluate(() => {
      const w = window as any
      w.failSummary = true
      w.twin.snapshot = { ...w.twin.snapshot, twinSummaryRevision: 2 }
      w.notifyTwin()
    })
    await ui.uiExpect(panel.locator('[data-summary-source=local][aria-busy=false]')).toHaveCount(3)
    await ui.uiExpect(panel).toContainText('请直接标出本周变化')
    await page.evaluate(() => {
      const w = window as any
      w.failSummary = false
      w.twin.summary.profile = '我会先列出一周内值得关注的变化。'
      w.twin.snapshot = { ...w.twin.snapshot, twinSummaryRevision: 3 }
      w.notifyTwin()
    })
    await ui.uiExpect(panel).toContainText('一周内值得关注的变化')
    expect(errors).toEqual([])
  } finally { await close() }
}, 15000)

it('keeps two-line AI summaries readable without clipping the last clause in compact Explore', async () => {
  const { page, tab, panel, close } = await launch({ width: 727, height: 582 })
  try {
    await page.evaluate(() => {
      (window as any).twin.summary = {
        profile: '我会把研究结论放在前面，再说明判断依据和需要留意的风险。',
        memory: '我记得你偏爱简短的中文周报，重要数据会附上出处。',
        capabilities: '我能查阅你知识库里的有关资料，结合工具整理文字和生成表格，也能围绕关键数据给出调研报告。',
        updatedAt: Date.now()
      }
    })
    await tab.click()
    const copy = panel.locator('[data-summary-source=model] p')
    await ui.uiExpect(copy).toHaveCount(3)
    const lines = await copy.evaluateAll((nodes: HTMLElement[]) => nodes.map(node => {
      const range = document.createRange()
      range.selectNodeContents(node)
      return Array.from(range.getClientRects(), rect => rect.width)
    }))
    for (const widths of lines) {
      expect(widths.length).toBeGreaterThan(0)
      expect(widths.length).toBeLessThanOrEqual(2)
      expect(Math.min(...widths)).toBeGreaterThan(Math.max(...widths) / 2)
    }
  } finally { await close() }
}, 15000)

it('edits only the requested section, restores focus and refreshes the summary on return', async () => {
  const { page, tab, panel, card, requests, errors, close } = await launch()
  try {
    await tab.click()
    const role = panel.getByRole('button', { name: '编辑设定' })
    const modal = page.locator('.odyssey-twin-editor dialog')
    await role.click()
    await ui.uiExpect(modal).toHaveAccessibleName('角色设定')
    await ui.uiExpect(modal.locator('.im-assistant-resources')).toHaveCount(0)
    expect(await modal.getByLabel('助手名称').isEditable()).toBe(false)
    await modal.getByRole('textbox', { name: '角色设定' }).fill('整理项目会议纪要并注明负责人。')
    await page.screenshot({ path: ui.evidence + '/twin-role.png' })
    await modal.getByRole('button', { name: '保存', exact: true }).click()
    await ui.uiExpect(card).toContainText('林知夏的数字分身')
    await ui.uiExpect(panel).toContainText('并注明负责人')
    await ui.uiExpect(role).toBeFocused()
    await panel.getByRole('button', { name: '管理记忆' }).click()
    await modal.getByRole('switch', { name: '使用记忆' }).click()
    await ui.uiExpect(modal.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    await modal.getByRole('button', { name: '返回分身' }).click()
    await ui.uiExpect(panel).toContainText('记忆已关闭')
    await ui.uiExpect(panel).not.toContainText('重要数据保留出处')
    await panel.getByRole('button', { name: '调整能力' }).click()
    await ui.uiExpect(modal).toHaveAccessibleName('知识与技能')
    await ui.uiExpect(modal.getByLabel('助手名称')).toHaveCount(0)
    const library = modal.getByRole('combobox', { name: '知识库' })
    await library.click()
    const folder = modal.getByRole('option', { name: '调研笔记（需主人在线）' })
    await ui.uiExpect(folder).toBeVisible()
    await page.screenshot({ path: ui.evidence + '/twin-capabilities.png' })
    await folder.click()
    await ui.uiExpect(library).toHaveAttribute('aria-expanded', 'false')
    await ui.uiExpect(library).toHaveText('调研笔记')
    await modal.getByRole('button', { name: '保存', exact: true }).click()
    await ui.uiExpect(panel).toContainText('调研笔记')
    expect((await requests()).filter((r: any) => r.action === 'save-athena-profile').at(-1).profile).toMatchObject({
      name: '林知夏的数字分身', knowledgeFolderId: 'notes', skillIds: ['builtin:docs', 'builtin:data'], groupSharedMemory: '不展示在概览里的群聊内容'
    })
    await role.click()
    await ui.uiExpect(modal).toBeVisible()
    await page.keyboard.press('Escape')
    await ui.uiExpect(modal).toHaveCount(0)
    await ui.uiExpect(panel).toBeVisible()
    expect(errors).toEqual([])
  } finally { await close() }
}, 20000)

it('contains the badge, summaries and actions in the same viewport as Applications at every window size', async () => {
  const { page, tab, panel, card, errors, close } = await launch({ dark: false })
  try {
    await page.getByRole('tab', { name: '应用程序' }).click()
    const viewport = page.locator('.odyssey-explore-viewport')
    const bounds = await viewport.boundingBox()
    await tab.click()
    await ui.uiExpect(card).toBeVisible()
    expect(await panel.boundingBox()).toEqual(bounds)
    await page.screenshot({ path: ui.evidence + '/twin-light.png' })
    await page.evaluate(() => {
      const w = window as any
      w.twin.profile = { ...w.twin.profile, name: '带有较长姓名的验收用户的数字分身', persona: '协助审阅调研记录、分析会议主题和整理日程。'.repeat(25), character: 'hermes' }
      w.twin.snapshot = { ...w.twin.snapshot, assistantAccountSync: { revision: 2 } }
      w.notifyTwin()
    })
    await ui.uiExpect(card.locator('.im-digital-avatar')).toBeVisible()
    expect(await card.locator('.odyssey-twin-identity').evaluate((el: HTMLElement) => {
      const name = el.querySelector('strong')!
      const role = el.querySelector<HTMLElement>(':scope > span')!
      return name.scrollHeight <= name.clientHeight + 1 && name.clientHeight > 1.9 * parseFloat(getComputedStyle(name).lineHeight) &&
        name.offsetTop + name.offsetHeight <= role.offsetTop + 1 && el.offsetTop + el.offsetHeight < .87 * el.parentElement!.offsetHeight
    })).toBe(true)
    for (const [width, height] of [[800,640], [850,600], [600,700], [390,844], [1200,840]] as const) {
      if (width === 600) await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'en' })
      await page.setViewportSize({ width, height })
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      expect(await panel.boundingBox()).toEqual(await viewport.boundingBox())
      const spill = await panel.evaluate((el: HTMLElement) => {
        const box = el.getBoundingClientRect()
        return [...el.querySelectorAll<HTMLElement>('h3,i,p,button,.odyssey-twin-strap img')].filter(node => {
          const r = node.getBoundingClientRect()
          return r.width && (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)
        }).map(node => node.className || node.tagName)
      })
      await page.screenshot({ path: ui.evidence + '/twin-' + width + '.png' })
      expect(spill, 'viewport ' + width).toEqual([])
    }
    await ui.uiExpect(page.getByRole('tab', { name: 'My twin' })).toHaveAttribute('aria-selected', 'true')
    await ui.uiExpect(panel).toContainText('Edit capabilities')
    await ui.uiExpect(card).toHaveAttribute('title', '带有较长姓名的验收用户的数字分身')
    expect(errors).toEqual([])
  } finally { await close() }
}, 20000)

it('isolates errors and discards late responses when the tab closes or the account signs out', async () => {
  const { page, tab, panel, card, requests, errors, close } = await launch()
  try {
    await page.evaluate(() => { (window as any).failProfile = true })
    await tab.click()
    await ui.uiExpect(panel).toContainText('暂时无法读取主智能体')
    await page.evaluate(() => {
      const w = window as any
      w.failProfile = false
      w.failMemory = true
      w.twin.profile.persona = ''
      w.twin.profile.skillIds = []
      w.twin.profile.knowledgeFolderId = 'missing'
    })
    await panel.getByRole('button', { name: '重试' }).click()
    await ui.uiExpect(panel).toContainText('暂时无法读取记忆')
    await ui.uiExpect(panel).toContainText('本机不可用')
    await ui.uiExpect(panel).toContainText('可以写下分身')
    await ui.uiExpect(panel).toContainText('添加常用技能')
    await page.getByRole('tab', { name: '应用程序' }).click()
    await ui.uiExpect(card).toHaveCount(0)
    await page.evaluate(() => { (window as any).holdProfile = true })
    await tab.click()
    await page.waitForFunction(() => !!(window as any).resume)
    await page.getByRole('button', { name: '研究员，打开账户菜单' }).click()
    await page.getByRole('menuitem', { name: '退出登录' }).click()
    await ui.uiExpect(page.locator('dialog.odyssey-explore')).not.toBeVisible()
    await page.evaluate(() => (window as any).resume())
    expect(await page.evaluate(() => !!(window as any).notifyTwin)).toBe(false)
    const before = (await requests()).length
    await ui.open(page)
    await tab.click()
    await ui.uiExpect(panel).toContainText('登录后查看')
    await ui.uiExpect(card).toHaveCount(0)
    expect((await requests()).length).toBe(before)
    expect(errors).toEqual([])
  } finally { await close() }
}, 20000)

it('previews a hosted voice and greets from the front of the badge without flipping or messaging', async () => {
  const { page, tab, panel, card, requests, errors, close } = await launch()
  try {
    await page.evaluate(() => {
      const w = window as any
      w.samples = []
      w.stops = 0
      w.setTwinSpeechPlayer((request: any, signal: AbortSignal, done: () => void) => {
        if (request.owner !== 'qa-owner' || !request.preview) throw Error('Incorrect voice owner')
        const stop = () => { w.stops++ }
        signal.addEventListener('abort', stop, { once: true })
        w.samples.push([request.text, request.voice])
        w.sample = { onend() { signal.removeEventListener('abort', stop); done() } }
      })
    })
    const samples = () => page.evaluate(() => (window as any).samples)
    const stops = () => page.evaluate(() => (window as any).stops)
    const greeting = '你好，我是林知夏的数字分身，很高兴认识你。'
    const edit = panel.getByRole('button', { name: '编辑设定' })
    const dialog = page.locator('.odyssey-twin-editor dialog')
    const combo = dialog.getByRole('combobox', { name: '音色' })
    const play = panel.locator('.im-twin-play')
    await tab.click()
    await ui.uiExpect(play).toHaveAccessibleName('播放自我介绍')
    const checkSeal = async () => {
      const seal = await play.evaluate((button: HTMLElement) => {
        const style = getComputedStyle(button)
        const card = button.parentElement!
        const offsets = style.translate.split(' ').map((value, i) =>
          parseFloat(value) * (value.endsWith('%') ? (i ? button.offsetHeight : button.offsetWidth) / 100 : 1))
        return {
          x: (button.offsetLeft + (offsets[0] || 0) + button.offsetWidth / 2) / card.clientWidth,
          y: (button.offsetTop + (offsets[1] || 0) + button.offsetHeight / 2) / card.clientHeight,
          clear: style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.borderWidth === '0px' &&
            style.boxShadow === 'none' && style.outlineStyle === 'none',
        }
      })
      expect(seal.x).toBeCloseTo(415 / 520, 2)
      expect(seal.y).toBeCloseTo(672 / 780, 2)
      expect(seal.clear).toBe(true)
    }
    await checkSeal()
    await page.screenshot({ path: ui.evidence + '/twin-play-seal.png' })
    await play.click()
    await checkSeal()
    await ui.uiExpect(card).toHaveAttribute('data-flipped', 'false')
    await ui.uiExpect(play).toHaveAccessibleName('停止播放')
    expect(await samples()).toEqual([[greeting, 'female-gentle']])
    await play.press('Space')
    await checkSeal()
    expect(await stops()).toBe(1)
    await play.press('Enter')
    await card.click()
    await ui.uiExpect(play).toHaveCount(0)
    await expect.poll(stops).toBe(2)
    await card.press('Space')
    await edit.click()
    await combo.click()
    await ui.uiExpect(dialog.getByRole('option')).toHaveCount(7)
    await page.screenshot({ path: ui.evidence + '/twin-voices.png' })
    await dialog.getByRole('option', { name: '男声 · 沉稳' }).click()
    await dialog.getByRole('button', { name: '试听音色' }).click()
    expect((await samples()).at(-1)).toEqual([greeting, 'male-calm'])
    await combo.click()
    await dialog.getByRole('option', { name: '女声 · 明快' }).click()
    await expect.poll(stops).toBe(3)
    await dialog.getByRole('button', { name: '试听音色' }).click()
    expect((await samples()).at(-1)).toEqual([greeting, 'female-light'])
    await page.evaluate(() => (window as any).sample.onend())
    await ui.uiExpect(dialog.locator('.im-twin-play')).toHaveAttribute('aria-pressed', 'false')
    await dialog.getByRole('button', { name: '保存', exact: true }).click()
    await ui.uiExpect(dialog).toHaveCount(0)
    await play.click()
    expect((await samples()).at(-1)).toEqual([greeting, 'female-light'])
    await page.screenshot({ path: ui.evidence + '/twin-speaking.png' })
    await play.click()
    await edit.click()
    await ui.uiExpect(combo).toContainText('女声 · 明快')
    await combo.click()
    await dialog.getByRole('option', { name: '男声 · 沉稳' }).click()
    await dialog.getByRole('button', { name: '取消', exact: true }).click()
    await play.click()
    expect((await samples()).at(-1)).toEqual([greeting, 'female-light'])
    await page.getByRole('tab', { name: '应用程序', exact: true }).click()
    await expect.poll(stops).toBe(5)
    expect((await requests()).filter((r: any) => /save|send|plan|chat/.test(r.action))).toEqual([])
    expect(errors).toEqual([])
  } finally { await close() }
}, 45000)
