import { expect, it } from 'vitest'
import { createExploreBrowserFixture } from './helpers/explore-menu-browser-fixture'

const { evidence, fixture, open, uiExpect } = createExploreBrowserFixture('/tmp/odyssey-custom-wallpaper')

it('creates, previews, applies, restores and removes a custom wallpaper', async () => {
  const f = await fixture({ customWallpapers: true, width: 1440, height: 900, reduced: false })
  try {
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    const add = f.page.getByRole('button', { name: '添加自定义壁纸', exact: true })
    await uiExpect(add).toBeVisible()
    expect(await add.evaluate((node: HTMLElement) => node.previousElementSibling?.getAttribute('aria-label'))).toBe('随机壁纸')
    await add.click()
    const editor = f.page.getByRole('dialog', { name: '添加自定义壁纸', exact: true })
    const save = editor.getByRole('button', { name: '保存壁纸', exact: true })
    await uiExpect(save).toBeDisabled()
    await editor.locator('input[type=file]').setInputFiles('src/preload/home-theme-assets/contour-tide-dark.png')
    await editor.getByRole('textbox', { name: '壁纸名称' }).fill('像素潮汐')
    await editor.getByRole('textbox', { name: '提示词' }).fill('保留潮汐轮廓，改成冷蓝色')
    await editor.getByRole('combobox', { name: '风格与动效' }).selectOption('ascii')
    await f.page.evaluate(() => { (window as any).holdWallpaper = true })
    const status = editor.getByRole('status')
    const generate = editor.getByRole('button', { name: '生成预览', exact: true })
    await generate.click()
    await uiExpect(status).toHaveText('正在云端生成壁纸…')
    await uiExpect(status).toHaveAttribute('data-loading', '')
    expect(await status.evaluate((node: HTMLElement) => getComputedStyle(node, '::before').animationName))
      .toBe('odyssey-custom-wallpaper-loading')
    const preview = editor.getByRole('region', { name: '壁纸预览' })
    await uiExpect(preview).toHaveAttribute('aria-busy', 'true')
    await uiExpect(generate).toBeDisabled()
    await uiExpect(save).toBeDisabled()
    await f.page.screenshot({ path: evidence + '/editor-generating.png' })
    await f.page.evaluate(() => (window as any).finishWallpaper('生图暂时不可用'))
    await uiExpect(status).toHaveText('生图暂时不可用')
    await uiExpect(status).not.toHaveAttribute('data-loading', '')
    await uiExpect(generate).toBeEnabled()
    await generate.click()
    await uiExpect(status).toHaveText('正在云端生成壁纸…')
    await status.evaluate((node: HTMLElement) => {
      const stages: string[] = []
      ;(window as any).wallpaperStages = stages
      const observer = new MutationObserver(() => {
        stages.push(node.textContent ?? '')
        if (!node.hasAttribute('data-loading')) observer.disconnect()
      })
      observer.observe(node, { childList: true })
      ;(window as any).finishWallpaper()
    })
    await uiExpect(save).toBeEnabled()
    await uiExpect(status).toHaveText('预览已生成')
    await uiExpect(preview).not.toHaveAttribute('aria-busy', 'true')
    expect(await f.page.evaluate(() => (window as any).wallpaperStages)).toEqual([
      '正在合成壁纸动效…', '正在渲染预览…', '预览已生成'
    ])
    await uiExpect(editor.locator('canvas[data-custom-wallpaper-effect=ascii]')).toBeVisible()
    const calls = await f.page.evaluate(() => (window as any).wallpaperCalls)
    expect(calls).toEqual([
      { prompt: '保留潮汐轮廓，改成冷蓝色', hasReference: true },
      { prompt: '保留潮汐轮廓，改成冷蓝色', hasReference: true }
    ])
    await f.page.screenshot({ path: evidence + '/editor.png' })
    const presets = editor.getByRole('combobox', { name: '风格与动效' })
    await presets.selectOption('glow')
    await uiExpect(editor.locator('canvas[data-custom-wallpaper-effect=glow]')).toBeVisible()
    await presets.selectOption('ascii')
    await uiExpect(editor.locator('canvas[data-custom-wallpaper-effect=ascii]')).toBeVisible()
    expect(await f.page.evaluate(() => (window as any).wallpaperCalls)).toEqual(calls)
    await save.click()
    const card = f.page.getByRole('button', { name: '像素潮汐', exact: true })
    await uiExpect(editor).not.toBeVisible()
    await uiExpect(card).toBeVisible()
    await card.click()
    await uiExpect(card).toHaveAttribute('aria-pressed', 'true')
    await f.page.evaluate(() => (window as any).fixture.restart())
    await uiExpect(f.page.locator('[data-odyssey-home-theme-background] canvas[data-custom-wallpaper-effect=ascii]')).toBeVisible()
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    await card.hover()
    const remove = f.page.getByRole('button', { name: '删除像素潮汐', exact: true })
    await uiExpect(remove).toHaveCSS('opacity', '1')
    await f.page.screenshot({ path: evidence + '/saved-card.png' })
    await remove.click()
    const confirmation = f.page.getByRole('dialog', { name: '删除壁纸', exact: true })
    await confirmation.getByRole('button', { name: '取消', exact: true }).click()
    await uiExpect(card).toBeVisible()
    await card.hover()
    await remove.click()
    await confirmation.getByRole('button', { name: '确认删除', exact: true }).click()
    await uiExpect(card).toHaveCount(0)
    expect(await f.page.evaluate(() => (window as any).fixture.selected())).toBe('default')
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 30_000)

it('makes animated presets locally and respects reduced motion at narrow widths', async () => {
  const f = await fixture({ customWallpapers: true, width: 630, height: 740, dark: false, reduced: false })
  try {
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    await f.page.getByRole('button', { name: '添加自定义壁纸', exact: true }).click()
    const editor = f.page.getByRole('dialog', { name: '添加自定义壁纸', exact: true })
    await editor.locator('input[type=file]').setInputFiles('src/preload/home-theme-assets/contour-tide-light.png')
    await uiExpect(editor.getByRole('button', { name: '生成预览' })).toBeEnabled()
    await editor.getByRole('combobox', { name: '风格与动效' }).selectOption('glow')
    const canvas = editor.locator('canvas[data-custom-wallpaper-effect=glow]')
    await uiExpect(canvas).toBeVisible()
    const pixels = () => canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL())
    const initial = await pixels()
    await expect.poll(pixels).not.toBe(initial)
    await f.page.emulateMedia({ reducedMotion: 'reduce' })
    const stable = await pixels()
    await f.page.waitForTimeout(150)
    expect(await pixels()).toBe(stable)
    await f.page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(pixels).not.toBe(stable)
    await uiExpect(editor.getByRole('button', { name: /播放动效|暂停动效/ })).toHaveCount(0)
    expect(await f.page.evaluate(() => (window as any).wallpaperCalls)).toEqual([])
    await f.page.screenshot({ path: evidence + '/editor-light-narrow.png' })
    expect(await editor.evaluate((node: HTMLDialogElement) => ({
      horizontalOverflow: node.scrollWidth - node.clientWidth,
      footerClipped: node.querySelector('footer')!.getBoundingClientRect().bottom > node.getBoundingClientRect().bottom
    }))).toEqual({ horizontalOverflow: 0, footerClipped: false })
    await f.page.keyboard.press('Escape')
    await uiExpect(f.page.getByRole('dialog', { name: '探索', exact: true })).toBeVisible()
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 20_000)

it('applies the selected style and keeps its animation after saving and reopening the home view', async () => {
  const f = await fixture({ customWallpapers: true, width: 1350, height: 900, reduced: false })
  try {
    const editor = f.page.getByRole('dialog', { name: '添加自定义壁纸', exact: true })
    const explore = f.page.getByRole('dialog', { name: '探索', exact: true })
    const presets = editor.getByRole('combobox', { name: '风格与动效' })
    const motion = (canvas: any) => canvas.evaluate(async (node: HTMLCanvasElement) => {
      const sample = document.createElement('canvas')
      sample.width = 96
      sample.height = 54
      const context = sample.getContext('2d')!
      const pixels = () => {
        context.drawImage(node, 0, 0, sample.width, sample.height)
        return context.getImageData(0, 0, sample.width, sample.height).data
      }
      const first = pixels()
      await new Promise(resolve => setTimeout(resolve, 1600))
      const later = pixels()
      return first.reduce((difference, pixel, index) => difference + Math.abs(pixel - later[index]!), 0) / (first.length * .75)
    })
    for (const effect of ['drift', 'ascii', 'glow']) {
      await open(f.page)
      await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
      await f.page.getByRole('button', { name: '添加自定义壁纸', exact: true }).click()
      await editor.locator('input[type=file]').setInputFiles('src/preload/image-factory/gallery-art/efund-mountain-sunrise.jpg')
      const generate = editor.getByRole('button', { name: '生成预览' })
      await uiExpect(generate).toBeEnabled()
      await editor.getByRole('textbox', { name: '壁纸名称' }).fill(`预设动效 ${effect}`)
      if (effect === 'drift') await generate.click()
      else await presets.selectOption(effect)
      const preview = editor.locator(`canvas[data-custom-wallpaper-effect=${effect}]`)
      await uiExpect(preview).toBeVisible()
      expect(await motion(preview)).toBeGreaterThan(1.6)
      await editor.getByRole('button', { name: '保存壁纸' }).click()
      await explore.getByRole('button', { name: `预设动效 ${effect}`, exact: true }).click()
      await f.page.keyboard.press('Escape')
      await uiExpect(explore).not.toBeVisible()
      await f.page.evaluate(() => (window as any).fixture.restart())
      const background = f.page.locator(`[data-odyssey-home-theme-background] canvas[data-custom-wallpaper-effect=${effect}]`)
      await uiExpect(background).toBeVisible()
      expect(await motion(background)).toBeGreaterThan(1.6)
    }
    expect(await f.page.evaluate(() => (window as any).wallpaperCalls)).toEqual([])
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 40_000)

it.each(['flat', 'portrait'] as const)('previews local %s artwork without obscuring its content', async (kind) => {
  const f = await fixture({ customWallpapers: true, width: 1300, height: 850, reduced: true })
  try {
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    await f.page.getByRole('button', { name: '添加自定义壁纸', exact: true }).click()
    const editor = f.page.getByRole('dialog', { name: '添加自定义壁纸', exact: true })
    const encoded: string = await f.page.evaluate((shape: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = shape === 'flat' ? 640 : 300
      canvas.height = shape === 'flat' ? 360 : 600
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#7e9bb0'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      if (shape === 'portrait') {
        ctx.fillStyle = '#ee573f'
        ctx.fillRect(65, 28, 170, 110)
        ctx.fillStyle = '#236aec'
        ctx.fillRect(65, 462, 170, 110)
      }
      return canvas.toDataURL('image/png').split(',')[1]!
    }, kind)
    await editor.locator('input[type=file]').setInputFiles({
      name: kind + '.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64')
    })
    const generate = editor.getByRole('button', { name: '生成预览' })
    await uiExpect(generate).toBeEnabled()
    await editor.getByRole('combobox', { name: '风格与动效' }).selectOption(kind === 'flat' ? 'ascii' : 'glow')
    const canvas = editor.locator('canvas[data-custom-wallpaper-effect]')
    await uiExpect(canvas).toBeVisible()
    const sample = () => canvas.evaluate((node: HTMLCanvasElement) => {
      const { width: w, height: h } = node
      const pixels = node.getContext('2d')!.getImageData(0, 0, w, h).data
      const center = (Math.floor(h / 2) * w + Math.floor(w / 2)) * 4
      let variation = 0, count = 0, red = 0, blue = 0
      for (let y = Math.floor(h * .06); y < h * .94; y++) {
        for (let x = Math.floor(w * .21); x < w * .79; x++) {
          const p = (y * w + x) * 4
          variation += Math.abs(pixels[p]! - pixels[p + 4]!)
          count++
          if (pixels[p]! - pixels[p + 2]! > 45 && y < h * .3) red++
          if (pixels[p + 2]! - pixels[p]! > 65 && y > h * .7) blue++
        }
      }
      return { variation: variation / count, red, blue, center: pixels[center + 2]! }
    })
    await expect.poll(async () => (await sample()).center).toBeGreaterThan(60)
    const pixels = await sample()
    if (kind === 'flat') expect(pixels.variation).toBeLessThan(2)
    else {
      expect(pixels.red).toBeGreaterThan(150)
      expect(pixels.blue).toBeGreaterThan(150)
    }
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 20_000)
