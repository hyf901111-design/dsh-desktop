import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { proposeAssistant } from '../src/main/messaging/assistant-plan'
import { MESSAGING_ATHENA, type MessagingRequest } from '../src/shared/messaging'

let browser: any
let script: string
const child = 'athena:11111111-1111-4111-8111-111111111111'
const folders = [{ id: 'a'.repeat(32), name: '项目复盘' }]
const skills = [
  { id: 'builtin:ppt', name: 'PPT 制作助手', description: '整理汇报材料并生成演示文稿', enabled: true },
  { id: 'notes', name: '会议小结', description: '提取结论和行动项，生成会议纪要', enabled: true, portableInstructions: true },
  { id: 'old', name: '历史报表', description: '旧版工具', enabled: false }
]

beforeAll(async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { AssistantSettings } from './src/preload/messaging/assistant-settings'
    const root = createRoot(document.querySelector('main'))
    const state = window.state
    const request = async command => {
      state.requests.push(command)
      switch (command.action) {
        case 'athena-profile': return state.profile
        case 'athena-skills': return state.skills
        case 'athena-models': return [{ id: 'my-model', name: '个人模型', models: [{ id: 'preview', name: '研究助手模型' }] }]
        case 'athena-knowledge-folders': return state.folders
        case 'plan-assistant':
          if (state.fail) throw Error('暂时无法生成配置。')
          if (state.wait) await new Promise(resolve => window.finish = resolve)
          return window.plan(command)
        case 'athena-memory':
          if (state.memoryFails) { state.memoryFails = false; throw Error('离线') }
          return { enabled: command.command.use, content: '', hash: 'rev', rows: [] }
        case 'create-assistant': return { id: state.child, title: command.profile.name }
        case 'save-athena-profile': return command.profile
        default: throw Error('Unexpected command ' + command.action)
      }
    }
    const done = value => {
      state.result = value
      root.unmount()
    }
    root.render(<AssistantSettings accountId="test" assistantId={state.id} request={request}
      dismiss={() => done('dismissed')} saved={created => done(created?.id || 'saved')}
      primaryAssistantName="Athena" cloudKnowledgeAvailable skillCatalog={{ native: ['builtin:ppt'], instructions: true }} />)
  ` }, write: false, bundle: true, format: 'iife', loader: { '.png': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl', '.css': 'text' } })
  script = bundle.outputFiles[0]!.text
  browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
}, 20000)

afterAll(async () => browser?.close())

async function launch(id?: string, dark = false, onOtherDevice = false) {
  const page = await browser.newPage({ viewport: { width: 940, height: 720 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(error.message))
  page.on('console', (message: any) => { if (['warning','error'].includes(message.type())) errors.push(message.text()) })
  await page.setContent('<!doctype html><style>body{font:14px system-ui}</style><main class="im-workspace" style="inset:0" data-dark="' + dark + '"></main>')
  await page.addStyleTag({ path: 'src/preload/messaging/workspace.css' })
  if (dark) await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.addStyleTag({ path: 'src/preload/desktop-menu-material.css' })
  const state = { id, folders, skills: onOtherDevice ? [] : skills, child, requests: [], profile: {
    character: 'hermes', name: id === MESSAGING_ATHENA ? '李明的数字分身' : '项目小助理', persona: '协助团队整理会议。', groupSharedMemory: '原有的群聊说明', skillIds: onOtherDevice ? [] : ['notes'],
    model: { provider: 'my-model', model: 'preview' },
    instructionSkills: [{ id: 'notes', name: '会议小结', instructions: '私人说明', description: '会议纪要' }]
  } }
  await page.evaluate((value: any) => { (window as any).state = value }, state)
  await page.exposeFunction('plan', (command: MessagingRequest<'plan-assistant'>) => proposeAssistant(
    command.brief, command.draft, { creating: !id, primary: id === MESSAGING_ATHENA, cloudAvailable: true, skills: state.skills, folders,
      memory: { enabled: true, count: id ? 3 : 0 }, published: id ? state.profile.instructionSkills.filter(item =>
        !command.retainedSkillIds || command.retainedSkillIds.includes(item.id)) : [] },
    id ? undefined : { name: '会议助理', knowledge: [], skills: ['会议纪要', '幻灯片'] }))
  await page.addScriptTag({ content: script })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => page.getByRole('textbox', { name, exact: true })
  const stateNow = () => page.evaluate(() => (window as any).state)
  const change = (value: Record<string, unknown>) => page.evaluate((input: any) => Object.assign((window as any).state, input), value)
  const capture = async (label: string) => {
    if (process.env.SHERLOCK_EXPLORE_EVIDENCE) await page.screenshot({ path: process.env.SHERLOCK_EXPLORE_EVIDENCE + '/assistant-' + label + '.png' })
  }
  const close = async () => { await page.close(); expect(errors).toEqual([]) }
  await button('简单模式').waitFor()
  return { page, button, field, stateNow, change, capture, close }
}

it.each([false, true])('uses desktop menus for models, libraries, skills and permissions (dark: %s)', async dark => {
  const { page, button, capture, close } = await launch(MESSAGING_ATHENA, dark)
  try {
    await button('标准模式').click()
    const model = page.getByRole('combobox', { name: '模型' })
    const library = page.getByRole('combobox', { name: '知识库' })
    const options = page.locator('.im-group-permissions:popover-open')
    const theme = dark ? 'dark' : 'light'
    const materials = new Set()
    for (const [name, trigger] of [
      ['model', model], ['permissions', button('设置使用范围')], ['skills', button('设置技能')], ['library', library]
    ]) {
      await trigger.click()
      await options.waitFor()
      await expect.poll(() => trigger.getAttribute('aria-expanded')).toBe('true')
      const style = await options.evaluate((node: HTMLElement) => {
        const css = getComputedStyle(node)
        return [css.backgroundColor, css.backdropFilter, css.borderRadius, css.boxShadow]
      })
      expect(style[1]).toContain('blur(')
      materials.add(JSON.stringify(style))
      const box = (await options.boundingBox())!
      expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('.im-assistant-settings form > footer').boundingBox())!.y)
      await capture('menu-' + name + '-' + theme)
      await page.keyboard.press('Escape')
      await options.waitFor({ state: 'hidden' })
      expect(await trigger.evaluate((node: HTMLElement) => document.activeElement === node)).toBe(true)
    }
    expect(materials.size).toBe(1)
    await model.press('Space')
    await options.waitFor()
    await model.press('Home')
    await model.press('Tab')
    await options.waitFor({ state: 'hidden' })
    expect(await model.innerText()).toBe('研究助手模型')
    expect(await page.getByRole('dialog', { name: '助手设置' }).count()).toBe(1)
  } finally { await close() }
}, 30000)

it('shows all five built-in skills with short searchable uses and keeps the local folder name readable', async () => {
  const { page, button, change, close } = await launch()
  try {
    const bundled = [
      ['efund-ppt-maker', 'PPT制作助手'], ['ework-workbench-components', '工作台组件生成'],
      ['ework-free-data-sources', '基础数据源'], ['ework-finance-analysis', '基础金融分析逻辑'],
      ['ework-equity-research', '研报写作']
    ].map(([slug, name]) => ({ id: 'builtin:' + slug, name, description: '支持按指定格式生成内容。'.repeat(20), enabled: true }))
    await change({ skills: bundled })
    const library = page.getByRole('combobox', { name: '知识库' })
    await library.click()
    await page.getByRole('option', { name: '项目复盘（需主人在线）' }).click()
    expect(await library.innerText()).toBe('项目复盘')
    expect(await page.getByText(/需你的电脑在线/).isVisible()).toBe(true)
    await button('设置技能').click()
    const list = page.locator('.im-assistant-skill-list')
    const search = page.getByLabel('搜索技能')
    await search.waitFor()
    expect(await list.getByRole('switch').count()).toBe(5)
    expect(await list.evaluate((node: HTMLElement) => node.scrollHeight <= node.clientHeight &&
      [...node.querySelectorAll('small')].every(item => item.scrollWidth <= item.clientWidth))).toBe(true)
    await search.fill('图表')
    expect(await list.getByRole('switch').count()).toBe(1)
    expect(await list.innerText()).toContain('工作台组件生成')
    await list.getByRole('switch').click()
    const help = page.locator('.im-assistant-skills p')
    expect(await help.innerText()).toContain('保存后自动同步技能')
    expect(await help.innerText()).not.toMatch(/暂时只能|尚不支持|云端/)
    await search.fill('指定格式')
    expect(await list.getByRole('switch').count()).toBe(5)
    // The fixture service lacks a native report renderer. A file skill
    // cannot silently be replaced by a plain text instruction.
    await list.getByRole('switch', { name: '研报写作' }).click()
    expect(await help.innerText()).toContain('尚不支持「研报写作」')
  } finally { await close() }
}, 12000)

it('uses one skill switch to add instructions on save with no separate cloud control', async () => {
  const { page, button, stateNow, close } = await launch()
  try {
    await button('设置技能').click()
    const row = page.getByRole('switch', { name: '会议小结' })
    await row.click()
    expect(await row.getAttribute('aria-checked')).toBe('true')
    expect(await page.getByRole('group', { name: '智能体技能' }).innerText()).not.toMatch(/云端|仅本机/)
    expect((await stateNow()).requests.some((r: any) => r.action === 'create-assistant')).toBe(false)
    await page.keyboard.press('Escape')
    await button('添加').click()
    await expect.poll(async () => (await stateNow()).result).toBe(child)
    expect((await stateNow()).requests.find((r: any) => r.action === 'create-assistant')).toMatchObject({
      publishSkillIds: ['notes'], profile: { skillIds: ['notes'] }
    })
  } finally { await close() }
}, 12000)

it('uses one skill switch to withdraw a synced skill even without a local package', async () => {
  const { page, button, field, stateNow, close } = await launch(child, false, true)
  try {
    await button('设置技能').click()
    const row = page.getByRole('switch', { name: '会议小结' })
    await row.waitFor()
    for (const expected of ['false', 'true', 'false']) {
      await row.click()
      expect(await row.getAttribute('aria-checked')).toBe(expected)
    }
    await page.keyboard.press('Escape')
    await button('简单模式').click()
    await field('希望它具备的能力').fill('帮我排日程。')
    await button('智能配置').click()
    await button('保存并应用').waitFor()
    expect(await page.locator('dl').innerText()).not.toContain('会议小结')
    await button('保存并应用').click()
    await expect.poll(async () => (await stateNow()).result).toBe('saved')
    expect((await stateNow()).requests.find((r: any) => r.action === 'save-athena-profile')).toMatchObject({
      publishSkillIds: [], profile: { skillIds: [] }
    })
  } finally { await close() }
}, 12000)

it('creates a private agent from only two fields, previews before writing and retries memory without a duplicate', async () => {
  const { page, button, field, stateNow, change, capture, close } = await launch(undefined, true)
  try {
    await button('简单模式').click()
    expect(await page.getByRole('textbox').count()).toBe(2)
    expect(await page.locator('select').count()).toBe(0)
    expect(await button('智能配置').isDisabled()).toBe(true)
    await field('角色设定').fill('你是我的会议助理，先给结论，再列行动项。')
    await field('希望它具备的能力').fill('查阅「项目复盘」文件夹，整理会议纪要，制作 PPT。仅供我使用，不要记住对话。')
    await capture('simple')
    await change({ memoryFails: true })
    await button('智能配置').click()
    await button('确认添加').waitFor()
    expect(await page.locator('dl').innerText()).toMatch(/本机 · 项目复盘/)
    expect(await page.locator('dl').innerText()).toContain('会议小结')
    expect(await page.locator('dl').innerText()).not.toMatch(/云端可用|仅本机|同步到云端/)
    expect(await page.locator('.im-plan-preview').innerText()).toContain('保存后自动同步技能')
    expect(await page.locator('dl').innerText()).toContain('将关闭')
    expect(await page.locator('dl').innerText()).toContain('仅自己')
    await capture('preview')
    expect((await stateNow()).requests.some((r: any) => ['create-assistant', 'athena-memory'].includes(r.action))).toBe(false)
    await button('确认添加').click()
    await button('重试记忆设置').waitFor()
    expect(await page.getByRole('alert').textContent()).toContain('资料已保存')
    await button('重试记忆设置').click()
    await expect.poll(async () => (await stateNow()).result).toBe(child)
    const actions = (await stateNow()).requests
    const created = actions.filter((r: any) => r.action === 'create-assistant')
    expect(created).toHaveLength(1)
    expect(created[0].profile).toMatchObject({ name: '会议助理', knowledgeFolderId: folders[0]!.id, groupMentionEnabled: false, shareGroupKnowledge: false })
    expect(created[0].profile.skillIds.sort()).toEqual(['builtin:ppt', 'notes'])
    expect(created[0].publishSkillIds).toBeUndefined()
    const memory = actions.filter((r: any) => r.action === 'athena-memory')
    expect(memory).toHaveLength(2)
    expect(memory.every((r: any) => r.assistantId === child && r.command.type === 'settings' && !r.command.use)).toBe(true)
  } finally { await close() }
}, 15000)

it.each([MESSAGING_ATHENA, child])('keeps existing identity, instructions and model when refining a preview for %s', async id => {
  const { page, button, field, stateNow, capture, close } = await launch(id)
  try {
    await capture('standard')
    await button('设置技能').click()
    await page.getByLabel('搜索技能').waitFor()
    await capture('skills')
    await page.getByLabel('搜索技能').press('Escape')
    await button('设置使用范围').click()
    await page.locator('.im-assistant-scope summary').waitFor()
    await capture('permissions')
    await page.locator('.im-assistant-scope summary').click()
    const bounds = () => page.locator('.im-assistant-scope').evaluate((element: HTMLElement) => {
      const menu = element.parentElement!.getBoundingClientRect()
      const trigger = element.parentElement!.previousElementSibling!.getBoundingClientRect()
      return menu.top >= 0 && menu.bottom <= innerHeight && (menu.bottom < trigger.top || menu.top > trigger.bottom)
    })
    await expect.poll(bounds).toBe(true)
    await capture('permissions-all')
    await page.keyboard.press('Escape')
    await button('简单模式').click()
    expect(await field('角色设定').inputValue()).toBe('协助团队整理会议。')
    await field('希望它具备的能力').fill('把会议纪要制作成演示文稿。不要使用长期记忆。')
    await button('标准模式').click()
    await button('简单模式').click()
    expect(await field('希望它具备的能力').inputValue()).toContain('制作成演示文稿')
    await button('智能配置').click()
    await button('保存并应用').waitFor()
    expect(await page.getByText(/AI 暂不可用/).isVisible()).toBe(true)
    await button('修改描述').click()
    await field('希望它具备的能力').fill('从项目复盘文件夹查资料，制作 PPT。关闭记忆。')
    await button('智能配置').click()
    await button('保存并应用').waitFor()
    await button('标准模式').click()
    expect(await field('角色设定').inputValue()).toContain('从项目复盘文件夹')
    expect(await page.getByRole('combobox', { name: '知识库' }).getAttribute('value')).toBe(folders[0]!.id)
    expect(await button('设置技能').innerText()).toContain('已选 2 项')
    await button('撤销').click()
    if (id === MESSAGING_ATHENA) {
      expect(await field('助手名称').isEditable()).toBe(false)
      expect(await field('助手名称').inputValue()).toBe('李明的数字分身')
    } else await field('助手名称').fill('会议搭档')
    await button('保存').click()
    await expect.poll(async () => (await stateNow()).result).toBe('saved')
    const { requests, profile } = await stateNow()
    const plans = requests.filter((r: any) => r.action === 'plan-assistant')
    expect(plans).toHaveLength(2)
    expect(JSON.stringify(plans)).not.toMatch(/私人说明|群聊说明|my-model/)
    const saved = requests.find((r: any) => r.action === 'save-athena-profile')
    expect(saved).toMatchObject({ assistantId: id, initialProfile: profile, profile: { character: 'hermes', name: id === MESSAGING_ATHENA ? '李明的数字分身' : '会议搭档',
      groupSharedMemory: profile.groupSharedMemory, model: profile.model, instructionSkills: profile.instructionSkills } })
    expect(requests.some((r: any) => r.action === 'athena-memory')).toBe(false)
  } finally { await close() }
}, 15000)

it('blocks an unknown exclusive folder, supports retry and ignores a late plan after dismissal', async () => {
  const { page, button, field, stateNow, change, capture, close } = await launch(MESSAGING_ATHENA)
  try {
    await page.setViewportSize({ width: 420, height: 540 })
    await button('简单模式').click()
    await field('希望它具备的能力').fill('只能查阅「未知资料」文件夹。')
    await change({ fail: true })
    await button('智能配置').click()
    await page.getByRole('alert').waitFor()
    await change({ fail: false })
    await button('智能配置').click()
    await button('保存并应用').waitFor()
    expect(await button('保存并应用').isDisabled()).toBe(true)
    expect(await page.locator('.im-plan-notices strong').evaluate((node: HTMLElement) => {
      const body = node.closest('.im-assistant-settings-fields')!.getBoundingClientRect()
      return node.getBoundingClientRect().bottom <= body.bottom
    })).toBe(true)
    await capture('narrow')
    await button('修改描述').click()
    await change({ wait: true })
    await button('智能配置').click()
    await page.waitForFunction(() => !!(window as any).finish)
    expect(await button('简单模式').isDisabled()).toBe(true)
    await button('取消').click()
    await page.evaluate(() => (window as any).finish())
    await expect.poll(async () => (await stateNow()).result).toBe('dismissed')
    expect((await stateNow()).requests.some((r: any) => r.action.includes('save'))).toBe(false)
  } finally { await close() }
}, 15000)

it('applies a reviewed change directly to the selected existing agent and only updates its own memory switch', async () => {
  const { button, field, stateNow, close } = await launch(child)
  try {
    await button('简单模式').click()
    await field('希望它具备的能力').fill('只查阅「项目复盘」文件夹，记忆关闭，仅供我使用。')
    await button('智能配置').click()
    await button('保存并应用').click()
    await expect.poll(async () => (await stateNow()).result).toBe('saved')
    const writes = (await stateNow()).requests.filter((item: any) => ['create-assistant', 'save-athena-profile', 'athena-memory'].includes(item.action))
    expect(writes).toHaveLength(2)
    expect(writes[0]).toMatchObject({ action: 'save-athena-profile', accountId: 'test', assistantId: child,
      profile: { name: '项目小助理', knowledgeFolderId: folders[0]!.id, groupMentionEnabled: false, skillIds: ['notes'] } })
    expect(writes[1]).toEqual({ action: 'athena-memory', accountId: 'test', assistantId: child, command: { type: 'settings', use: false } })
  } finally { await close() }
}, 12000)
