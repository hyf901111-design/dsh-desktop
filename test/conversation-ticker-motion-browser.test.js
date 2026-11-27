import {afterAll, beforeAll, expect, it} from 'vitest'
import {build} from 'esbuild'
import {pathToFileURL} from 'node:url'
import {activityTickerCss} from '../scripts/lib/conversation-activity-ticker.mjs'
import {statusPresentationCss} from '../scripts/lib/conversation-status-presentation.mjs'

let browser, fixture
beforeAll(async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  browser = await (pw.default??pw).chromium.launch({headless:true, executablePath:process.env.SHERLOCK_TEST_CHROMIUM})
  fixture = (await build({stdin:{resolveDir:process.cwd(), contents:`
    import * as react from 'react'; import {createRoot} from 'react-dom/client'; import {flushSync} from 'react-dom';
    import {ConversationActivityTicker, ConversationOwnerActivityText} from './scripts/lib/conversation-activity-ticker.mjs';
    window.react = react;
    const root = createRoot(document.querySelector('main'));
    window.show = ({owner, ...props}) => flushSync(() => {
      const line = react.createElement(owner ? ConversationOwnerActivityText : ConversationActivityTicker,props);
      root.render(owner ? react.createElement('div',{'data-response-progress':'','data-state':'running',className:'Md3f7G_executionGroup'},
        react.createElement('button',{className:'Md3f7G_executionTrigger'},line)) : line);
    });
  `}, bundle:true, write:false, platform:'browser', format:'iife', define:{'process.env.NODE_ENV':'"production"'}})).outputFiles[0].text
})
afterAll(async () => browser?.close())

const detail = '正在核对游戏角色的动作、碰撞范围和光照表现，确认每一项测试结果。'
async function open(width, reducedMotion = 'no-preference') {
  const page = await browser.newPage({viewport:{width,height:320}, reducedMotion})
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.route('http://ticker.test/', route => route.fulfill({contentType:'text/html', body:'<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>对话处理状态</title></head><body><main></main></body></html>'}))
  await page.goto('http://ticker.test/')
  await page.addStyleTag({content:statusPresentationCss+activityTickerCss+'\nbody{margin:20px;font:15px/22px system-ui,sans-serif}main{width:100%;max-width:480px}'})
  await page.addScriptTag({content:fixture})
  expect(await page.title()).toBe('对话处理状态')
  return {page,errors}
}
const show = (page, props) => page.evaluate(props => window.show(props), {prefix:'处理中…', kind:'thinking', ...props})
const geometry = page => page.locator('[data-activity-viewport]').evaluate(frame => {
  const copy = frame.querySelector('[data-activity-copy]').getBoundingClientRect(), bounds = frame.getBoundingClientRect()
  return {start:copy.left-bounds.left, end:copy.right-bounds.right, mask:getComputedStyle(frame).maskImage}
})
async function finishMotion(page) {
  await page.evaluate(async () => {
    for (const animation of document.querySelector('[data-activity-viewport]').getAnimations({subtree:true})) animation.finish()
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

it('shows only the prefix while empty and only the supplied detail inside a native progress owner', async () => {
  const {page,errors} = await open(900)
  try {
    await show(page, {detail:''})
    expect(await page.locator('[data-activity-line]').innerText()).toBe('处理中…')
    expect(await page.locator('[data-activity-viewport]').count()).toBe(0)
    const owner = {owner:true, children:'系统生成的旧任务说明', className:'Md3f7G_executionText native-status'}
    await show(page, owner)
    expect(await page.locator('.native-status').innerText()).toBe('处理中…')
    await show(page, {...owner, streamKey:'a', detail:'许可已核对'})
    expect(await page.locator('[data-activity-copy]').innerText()).toBe('许可已核对')
    expect(await page.locator('main').innerText()).not.toContain('旧任务')
    const short=await geometry(page)
    expect(short.start).toBeCloseTo(0,0)
    expect(short.end).toBeLessThan(1)
    expect(errors).toEqual([])
  } finally { await page.close() }
})

it('moves appended text left from its current position and stops at the newest characters', async () => {
  const {page,errors} = await open(345)
  try {
    await show(page, {streamKey:'lookup',detail})
    await expect.poll(async () => (await geometry(page)).start).toBeLessThan(-18)
    const before = (await geometry(page)).start
    await show(page, {streamKey:'lookup',detail:detail+'已找到原始文档。'})
    const after = await geometry(page)
    expect(after.start).toBeLessThanOrEqual(before+1)
    expect(after.mask).toMatch(/linear-gradient/)
    await expect.poll(async () => (await geometry(page)).start).toBeLessThan(after.start-5)
    await finishMotion(page)
    expect(Math.abs((await geometry(page)).end)).toBeLessThan(1)
    const settled = (await geometry(page)).start
    await page.waitForTimeout(180)
    expect((await geometry(page)).start).toBeCloseTo(settled,1)
    expect(await page.locator('[data-activity-viewport]').evaluate(node => node.getAnimations({subtree:true}).filter(a=>a.playState==='running').length)).toBe(0)
    await show(page, {streamKey:'lookup',detail:detail+'已找到原始文档。来源已确认。'})
    expect((await geometry(page)).start).toBeLessThanOrEqual(settled+1)
    expect(errors).toEqual([])
  } finally { await page.close() }
})

it('brings a new entry in from the right, keeps short text legible, and follows the latest tail with reduced motion', async () => {
  const {page,errors} = await open(340)
  try {
    await show(page, {detail,streamKey:'search'})
    await finishMotion(page)
    await show(page, {detail:'原文已打开',streamKey:'read'})
    const entering = (await geometry(page)).start
    expect(entering).toBeGreaterThan(3)
    await expect.poll(async () => (await geometry(page)).start).toBeLessThan(entering-2)
    await finishMotion(page)
    const short = await geometry(page)
    expect(Math.abs(short.start)).toBeLessThan(1)
    expect(short.end).toBeLessThan(0)
    await page.emulateMedia({reducedMotion:'reduce'})
    await show(page, {detail,streamKey:'checks'})
    expect(Math.abs((await geometry(page)).end)).toBeLessThan(1)
    await show(page, {detail:detail+'复查完成。',streamKey:'checks'})
    expect(Math.abs((await geometry(page)).end)).toBeLessThan(1)
    await page.setViewportSize({width:250,height:320})
    await expect.poll(async () => Math.abs((await geometry(page)).end)).toBeLessThan(1)
    expect(await page.locator('[data-activity-viewport]').evaluate(node => node.getAnimations({subtree:true}).length)).toBe(0)
    await show(page, {detail:'',streamKey:'cleared'})
    expect(await page.locator('[data-activity-line]').innerText()).toBe('处理中…')
    expect(errors).toEqual([])
  } finally { await page.close() }
})

it('keeps moving while a token arrives on every rendered frame', async () => {
  const {page,errors} = await open(360)
  try {
    await show(page, {detail,streamKey:'answer'})
    const positions = await page.evaluate(async initial => {
      const frame = document.querySelector('[data-activity-viewport]'), copy = frame.querySelector('[data-activity-copy]')
      const positions = []
      for (let i=0;i<32;i++) {
        await new Promise(requestAnimationFrame)
        window.show({prefix:'处理中…',kind:'thinking',streamKey:'answer',detail:initial+'文'.repeat(i+1)})
        positions.push(copy.getBoundingClientRect().left-frame.getBoundingClientRect().left)
      }
      return positions
    },detail)
    expect(positions[0]-positions.at(-1)).toBeGreaterThan(12)
    expect(positions.every((x,i)=>i===0 || x<=positions[i-1]+0.5)).toBe(true)
    await page.emulateMedia({reducedMotion:'reduce'})
    await expect.poll(async () => Math.abs((await geometry(page)).end)).toBeLessThan(1)
    expect(errors).toEqual([])
  } finally { await page.close() }
})
