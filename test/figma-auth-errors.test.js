import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { build } from 'esbuild'
import { PNG } from 'pngjs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

let browser, page, script
beforeAll(async () => {
  const result = await build({
    stdin: { contents: `import { mountAccountUi } from './src/preload/account-ui'; import {mountHomeThemes} from './src/preload/home-themes';import {mountUiLocalization} from './src/preload/ui-localization';
      window.startAuth = ({ user, theme, customWallpaper }) => {
        window.accountCalls = [];
        mountHomeThemes(document, { get: () => theme, set: () => true }, customWallpaper && {
          list: async () => [customWallpaper], read: async () => customWallpaper.thumbnail
        });
        mountUiLocalization(document);
        return mountAccountUi(document, async (action, input) => {
          window.accountCalls.push({action, input});
          if (action === 'login' && window.deferLogin) return new Promise(resolve => { window.finishLogin = resolve });
          if (action === 'logout') {
            if (window.failLogout) throw new Error('offline');
            user = null; return {user:null};
          }
          return action === 'me' ? {user} : action === 'usage' ? {usage:[]} : {error:{code:'INVALID_CREDENTIALS'}};
        });
      };`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, platform: 'browser', format: 'iife', write: false,
    plugins: [{ name: 'real-auth-assets', setup(b) {
      b.onResolve({ filter: /\?(raw|url|inline)/ }, a => ({ path: resolve(a.resolveDir, a.path.split('?')[0]), namespace: a.path.includes('raw') ? 'raw' : 'image' }))
      b.onLoad({ filter: /.*/, namespace: 'raw' }, async a => ({ contents: 'export default ' + JSON.stringify(await readFile(a.path, 'utf8')), loader: 'js' }))
      b.onLoad({ filter: /.*/, namespace: 'image' }, async a => {
        const mime = a.path.endsWith('.svg') ? 'image/svg+xml' : a.path.endsWith('.jpg') ? 'image/jpeg' : 'image/png'
        return { contents: 'export default ' + JSON.stringify('data:' + mime + ';base64,' + (await readFile(a.path)).toString('base64')), loader: 'js' }
      })
    } }]
  })
  script = result.outputFiles[0].text
  // Same configured isolated browser runtime as test-research-boards-browser.mjs.
  const runtime = process.env.SHERLOCK_TEST_PLAYWRIGHT || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js'
  const { chromium } = await import(/* @vite-ignore */ pathToFileURL(runtime).href)
  browser = await chromium.launch({ headless: true, executablePath: process.env.SHERLOCK_TEST_CHROMIUM || '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
})
afterEach(async () => { await page?.context().close() })
afterAll(async () => { await browser?.close() })

async function open({ dark = false, register = false, short = false, user = null, theme = 'default', customWallpaper } = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: short ? { width: 840, height: 640 } : { width: 1380, height: 900 } })
  page = await context.newPage()
  page.setDefaultTimeout(1500)
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: `<html><head></head><body ${dark ? 'data-ds-dark-theme' : ''}><main class="pI_x6G_centerCol" style="width:800px;height:640px;position:relative;isolation:isolate"><section class="wSkVaW_root" data-odyssey-page="home"></section></main><div style="position:fixed;left:12px;bottom:12px;width:240px"><button class="VOzbGW_trigger">设置</button></div>${user ? '<div class="VOzbGW_overlay"><div class="VOzbGW_panel"><nav class="VOzbGW_nav"><div class="VOzbGW_navList"></div></nav><div class="VOzbGW_content"></div></div></div>' : ''}</body></html>` }))
  await page.goto('http://auth-fixture.test/')
  await page.addScriptTag({ content: script })
  await page.evaluate(options => window.startAuth(options), { user, theme, customWallpaper })
  if (user) await page.locator('[data-account-nav]').click()
  else {
    await page.locator('.sherlock-account-button').click()
    await page.locator('.sherlock-account-menu button').first().click()
  }
  if (register) await page.locator('.sherlock-auth-switch').click()
  if (user) await page.locator('.sherlock-account-security button').click()
}
const authBackground = () => page.locator('.sherlock-auth-dialog [data-odyssey-home-theme-background]')
async function measurements() {
  return page.evaluate(() => ({
    cardHeight: document.querySelector('.sherlock-auth-frame')?.getBoundingClientRect().height,
    fields: [...document.querySelectorAll('form input')].map(input => {
      const rect = input.getBoundingClientRect(), style = getComputedStyle(input)
      const error = document.getElementById(input.getAttribute('aria-describedby'))
      return { name: input.name, width: rect.width, height: rect.height, radius: style.borderRadius, letterSpacing: style.letterSpacing,
        value: input.value, invalid: input.getAttribute('aria-invalid'), shadow: style.boxShadow,
        error: error.textContent, errorColor: getComputedStyle(error).color, live: error.getAttribute('aria-live'), errorVisible: getComputedStyle(error).display !== 'none',
        afterInput: input.nextElementSibling === error, belowInput: error.getBoundingClientRect().top >= rect.bottom,
        labelHeight: input.closest('label').getBoundingClientRect().height,
        errorInHeading: error.parentElement.classList.contains('sherlock-field-heading') }
    })
  }))
}

describe('auth field errors in the real form and browser layout', () => {
  it.each([false, true])('uses body color during login and error color only on failure (dark=%s)', async dark => {
    await open({ dark })
    await page.evaluate(() => { window.deferLogin = true })
    await page.locator('input[name=username]').fill('fixture_user')
    await page.locator('input[name=password]').fill('fixture-password-only')
    await page.locator('button[type=submit]').click()
    const status = page.locator('form [role=status]')
    expect(await status.textContent()).toBe('正在处理…')
    const colors = await status.evaluate(el => ({ status: getComputedStyle(el).color, body: getComputedStyle(el.closest('.sherlock-account-page')).color }))
    expect(colors.status).toBe(colors.body)
    await page.evaluate(() => window.finishLogin({ error: { code: 'ACCOUNT_SERVICE_UNAVAILABLE' } }))
    await status.getByText('账户服务暂时不可用，请稍后重试。').waitFor()
    expect(await status.evaluate(el => getComputedStyle(el).color)).toBe('rgb(188, 87, 79)')
    await page.locator('button[type=submit]').click()
    expect(await status.evaluate(el => getComputedStyle(el).color)).toBe(colors.body)
  })
  it('signs out from account settings and returns to login', async () => {
    await open({ user: { id: 'fixture-account', username: 'fixture_user', createdAt: 1 } })
    expect(await page.locator('.sherlock-settings-list > .sherlock-account-security + .sherlock-account-actions button').count()).toBe(1)
    await page.locator('.sherlock-account-actions button').click()
    await page.locator('.sherlock-auth-dialog').waitFor()
    expect((await page.locator('.sherlock-account-button').textContent()).trim()).toBe('登录')
    expect(await page.evaluate(() => window.accountCalls.filter(call => call.action === 'logout').length)).toBe(1)
  })
  it('keeps the account signed in and allows retry after logout fails', async () => {
    await open({ user: { id: 'fixture-account', username: 'fixture_user', createdAt: 1 } })
    await page.evaluate(() => { window.failLogout = true })
    await page.locator('.sherlock-account-actions button').click()
    await page.locator('[data-account-logout-status]').getByText('退出未完成，请稍后重试。').waitFor()
    expect(await page.locator('.sherlock-account-button').textContent()).toBe('Ffixture_user')
    expect(await page.locator('.sherlock-account-actions button').isEnabled()).toBe(true)
    await page.evaluate(() => { window.failLogout = false })
    await page.locator('.sherlock-account-actions button').click()
    await page.locator('.sherlock-auth-dialog').waitFor()
  })

  it.each([
    ['light login', false, false, 440, 'rgb(198, 88, 80)'],
    ['dark login', true, false, 440, 'rgb(239, 147, 139)'],
    ['light registration', false, true, 612, 'rgb(198, 88, 80)'],
    ['dark registration', true, true, 612, 'rgb(239, 147, 139)']
  ])('%s preserves normal geometry, then puts errors below unchanged inputs', async (_name, dark, register, normalHeight, stroke) => {
    await open({ dark, register })
    const shell = await page.evaluate(() => {
      const scene = document.querySelector('.sherlock-auth-scene').getBoundingClientRect()
      const footer = document.querySelector('.sherlock-auth-signature').getBoundingClientRect()
      const switcher = document.querySelector('.sherlock-auth-switch').getBoundingClientRect()
      const card = document.querySelector('.sherlock-auth-frame').getBoundingClientRect()
      return { sceneX: scene.x, sceneY: scene.y, sceneBottom: scene.bottom,
        footerTop: footer.top, footerHeight: footer.height, footerBottom: footer.bottom,
        switchBottom: switcher.bottom, cardBottom: card.bottom, switchHeight: switcher.height }
    })
    expect(shell).toMatchObject({ sceneX: 0, sceneY: 0, footerHeight: 50, footerBottom: 900, switchHeight: 58 })
    expect(shell.sceneBottom).toBe(shell.footerTop)
    expect(shell.switchBottom).toBe(shell.cardBottom)
    if (process.env.AUTH_SCREENSHOTS) await page.screenshot({ path: `${process.env.AUTH_SCREENSHOTS}/${dark ? 'dark' : 'light'}-${register ? 'register' : 'login'}.png` })
    expect(await authBackground().locator('canvas[data-home-theme-canvas="default"]').count()).toBe(1)
    const before = await measurements()
    expect(before.cardHeight).toBe(normalHeight)
    expect(before.fields).toHaveLength(register ? 4 : 2)
    for (const field of before.fields) expect(field).toMatchObject({ width: 344, height: 44, radius: '9px', labelHeight: 70, errorVisible: false, live: 'polite' })
    expect(before.fields.filter(field => ['password', 'confirmPassword'].includes(field.name)).map(field => field.letterSpacing))
      .toEqual(register ? ['-1px', '-1px'] : ['-1px'])
    await page.locator('button[type=submit]').click()
    const invalid = await measurements()
    expect(invalid.cardHeight).toBeGreaterThan(before.cardHeight)
    for (const field of invalid.fields) {
      expect(field.shadow).toContain(stroke)
      expect(field).toMatchObject({ width: 344, height: 44, radius: '9px', invalid: 'true', errorVisible: true, errorColor: 'rgb(188, 87, 79)', afterInput: true, belowInput: true, value: '' })
    }
    await page.locator('input[name=username]').fill('验收_local')
    const corrected = await measurements()
    expect(corrected.fields[0]).toMatchObject({ value: '验收_local', invalid: null, error: '', errorVisible: false, labelHeight: 70 })
    expect(corrected.fields.slice(1).every(field => field.invalid === 'true' && field.errorVisible)).toBe(true)
    expect(await page.evaluate(() => window.accountCalls.filter(call => call.action !== 'me'))).toEqual([])
  })
  it.each([
    [760, 640, 1], [2400, 1200, 1], [1100, 800, 0.75], [1100, 800, 1.5]
  ])('paints the theme at all window edges at %d×%d with zoom %s', async (width, height, zoom) => {
    await open({ dark: true, theme: 'galaxy' })
    const background = authBackground()
    expect(await background.getAttribute('data-home-theme-id')).toBe('galaxy')
    expect(await background.locator('canvas[data-home-theme-canvas="galaxy"]').count()).toBe(1)
    await page.setViewportSize({ width, height })
    // CSS zoom plus inverse viewport dimensions models Electron content zoom.
    await page.evaluate(({ width, height, zoom }) => {
      Object.assign(document.querySelector('dialog').style, {
        zoom: String(zoom), width: `${width / zoom}px`, height: `${height / zoom}px`
      })
    }, { width, height, zoom })
    // Give the wallpaper layer a flat color so even a one-pixel gap is visible.
    await page.addStyleTag({ content: '.sherlock-auth-dialog [data-odyssey-home-theme-background]{background:red !important}.sherlock-auth-dialog canvas{visibility:hidden}' })
    const shot = PNG.sync.read(await page.screenshot())
    const pixel = (x, y) => [...shot.data.subarray((y * shot.width + x) * 4, (y * shot.width + x) * 4 + 3)]
    for (const [x, y] of [[70, 16], [width / 2, 0], [0, height / 2], [width - 1, height / 2], [width / 4, height - 1]]) {
      const [red, green, blue] = pixel(x, y)
      // Fractional CSS zoom can blend a small part of the edge pixel.
      expect(red, `wallpaper at ${x},${y}`).toBeGreaterThan(230)
      expect(Math.max(green, blue)).toBeLessThan(8)
    }
  })
  it('uses the saved custom wallpaper in login and returns it to the homepage on close', async () => {
    const id = 'custom-632fbf0e-0620-468a-9967-ac8c5690e8d8'
    const thumbnail = 'data:image/jpeg;base64,' + (await readFile('src/preload/home-theme-assets/react-bits/dither-light.jpg')).toString('base64')
    await open({ theme: id, customWallpaper: { id, name: 'Custom', effect: 'drift', thumbnail } })
    const canvas = authBackground().locator(`canvas[data-home-theme-canvas="${id}"]`)
    await expect.poll(() => canvas.evaluate(element => {
      const ctx = element.getContext('2d')
      const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].join(',')
      return new Set([pixel(0, 0), pixel(element.width - 1, 0), pixel(0, element.height - 1)]).size
    })).toBeGreaterThan(1)
    await page.locator('.sherlock-auth-switch').click()
    expect(await canvas.count()).toBe(1)
    await page.locator('.sherlock-auth-close').click()
    expect(await authBackground().count()).toBe(0)
    expect(await page.locator(`main canvas[data-home-theme-canvas="${id}"]`).count()).toBe(1)
  })
  it.each([false, true])('shows and operates the circular close control (dark=%s)', async dark => {
    await open({ dark })
    const close = page.getByRole('button', { name: '关闭登录' })
    const appearance = await close.evaluate(button => {
      const style = getComputedStyle(button)
      const icon = button.querySelector('svg')
      const iconBounds = icon.getBoundingClientRect()
      const bounds = button.getBoundingClientRect()
      const frame = button.closest('.sherlock-auth-frame').getBoundingClientRect()
      return {
        width: button.offsetWidth, height: button.offsetHeight, radius: style.borderRadius,
        topInset: bounds.top - frame.top, rightInset: frame.right - bounds.right,
        background: style.backgroundColor, border: style.borderTopWidth, borderColor: style.borderTopColor,
        iconWidth: iconBounds.width, iconHeight: iconBounds.height,
        iconStroke: getComputedStyle(icon.querySelector('path')).stroke
      }
    })
    expect(appearance).toMatchObject({
      width: 40, height: 40, radius: '50%', topInset: 16, rightInset: 16,
      border: '1px', iconWidth: 24, iconHeight: 24,
      background: dark ? 'rgba(175, 195, 225, 0.09)' : 'rgba(45, 59, 78, 0.09)',
      borderColor: dark ? 'rgba(175, 195, 225, 0.14)' : 'rgba(45, 59, 78, 0.14)',
      iconStroke: dark ? 'rgb(150, 159, 175)' : 'rgb(98, 109, 126)'
    })
    await page.locator('.sherlock-auth-switch').click()
    await close.click()
    expect(await page.getByRole('dialog').count()).toBe(0)
  })
  it('retains entered credentials across validation and service errors, clearing only the edited field', async () => {
    await open()
    await page.locator('input[name=username]').fill('验收_local')
    await page.locator('input[name=password]').fill('short')
    await page.locator('button[type=submit]').click()
    await page.locator('#sherlock-field-error-password').getByText('用户名或密码不正确。').waitFor()
    expect(await page.evaluate(() => window.accountCalls.filter(call => call.action === 'login').length)).toBe(1)
    await page.locator('input[name=password]').fill('fixture-password-only')
    expect((await measurements()).fields[1]).toMatchObject({ invalid: null, errorVisible: false })
    await page.locator('button[type=submit]').click()
    await page.locator('#sherlock-field-error-password').getByText('用户名或密码不正确。').waitFor()
    expect((await measurements()).fields.map(field => field.value)).toEqual(['验收_local', 'fixture-password-only'])
    expect((await measurements()).fields[1]).toMatchObject({ afterInput: true, belowInput: true, invalid: 'true' })
  })
  it('rejects a seven-character registration password and submits a matching eight-character password', async () => {
    await open({ register: true })
    await page.locator('input[name=username]').fill('验收_local')
    await page.locator('input[name=invite]').fill('fixture-invitation-code')
    for (const field of ['password', 'confirmPassword']) await page.locator(`input[name=${field}]`).fill('T3st7xy')
    await page.locator('button[type=submit]').click()
    expect((await measurements()).fields[1]).toMatchObject({ error: '至少 8 位', afterInput: true })
    expect(await page.evaluate(() => window.accountCalls.filter(call => call.action === 'register').length)).toBe(0)
    for (const field of ['password', 'confirmPassword']) await page.locator(`input[name=${field}]`).fill('T3st8xyz')
    await page.locator('button[type=submit]').click()
    await expect.poll(() => page.evaluate(() => window.accountCalls.filter(call => call.action === 'register').length)).toBe(1)
  })
  it('allows the expanded registration errors to scroll to submit, switch and close at 840×640', async () => {
    await open({ dark: true, register: true, short: true })
    await page.locator('button[type=submit]').click()
    const sizes = await page.locator('.sherlock-auth-scene').evaluate(el => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }))
    expect(sizes.scrollHeight).toBeGreaterThan(sizes.clientHeight)
    expect(sizes.scrollWidth).toBe(sizes.clientWidth)
    for (const selector of ['button[type=submit]', '.sherlock-auth-switch', '.sherlock-auth-close']) {
      await page.locator(selector).scrollIntoViewIfNeeded()
      const box = await page.locator(selector).boundingBox()
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(640)
    }
    expect((await measurements()).fields.every(field => field.height === 44 && field.afterInput)).toBe(true)
  })
  it('keeps account password change errors in their existing heading outside the auth dialog', async () => {
    await open({ user: { id: 'local-account', username: '验收_local', createdAt: 1 } })
    await page.locator('button[type=submit]').click()
    expect(await page.locator('.sherlock-auth-dialog').count()).toBe(0)
    const fields = (await measurements()).fields
    expect(fields).toHaveLength(3)
    for (const field of fields) expect(field).toMatchObject({ errorInHeading: true, afterInput: false, invalid: 'true' })
  })
})

it('fully covers the underlying client and localizes login and registration live',async()=>{
 await open()
 await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='en'})
 await expect.poll(()=>page.locator('h1').textContent()).toBe('Welcome back')
 expect(await authBackground().boundingBox()).toEqual({x:0,y:0,width:1380,height:900})
 await page.locator('.sherlock-auth-switch').click()
 await expect.poll(()=>page.locator('h1').textContent()).toBe('Create an account')
 expect(await page.locator('input[name=invite]').getAttribute('placeholder')).toBe('Enter your invitation code')
 await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='zh'})
 await expect.poll(()=>page.locator('h1').textContent()).toBe('创建账户')
})
