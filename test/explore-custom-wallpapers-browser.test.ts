import { expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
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
    const asciiPreview = editor.locator('canvas[data-custom-wallpaper-effect=ascii]')
    const cornerLightness = (canvas: any) => canvas.evaluate((node: HTMLCanvasElement) =>
      node.getContext('2d')!.getImageData(0, 0, 1, 1).data[1])
    await f.page.emulateMedia({ reducedMotion: 'reduce' })
    await f.page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
    await expect.poll(() => cornerLightness(asciiPreview)).toBeGreaterThan(215)
    await f.page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
    await expect.poll(() => cornerLightness(asciiPreview)).toBeLessThan(65)
    await f.page.emulateMedia({ reducedMotion: 'no-preference' })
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
    const applied = f.page.locator('[data-odyssey-home-theme-background] canvas[data-custom-wallpaper-effect=ascii]')
    await uiExpect(applied).toBeVisible()
    await f.page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
    await expect.poll(() => cornerLightness(applied)).toBeGreaterThan(215)
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    await f.page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
    await uiExpect(card.locator('img')).toHaveCSS('filter', /invert/)
    await f.page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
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

it('generates from a prompt without a reference and reuses the result when changing presets', async () => {
  const f = await fixture({ customWallpapers: true, reduced: false })
  try {
    const fixtureImage = await readFile('src/preload/image-factory/gallery-art/efund-mountain-sunrise.jpg')
    await f.page.evaluate((image: string) => { (window as any).wallpaperGeneratedImage = image },
      'data:image/jpeg;base64,' + fixtureImage.toString('base64'))
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    await f.page.getByRole('button', { name: '添加自定义壁纸', exact: true }).click()
    const editor = f.page.getByRole('dialog', { name: '添加自定义壁纸', exact: true })
    const generate = editor.getByRole('button', { name: '生成预览' })
    const save = editor.getByRole('button', { name: '保存壁纸' })
    await uiExpect(generate).toBeDisabled()
    await editor.getByRole('textbox', { name: '提示词' }).fill('山巅上空的蓝紫色晨曦')
    const presets = editor.getByRole('combobox', { name: '风格与动效' })
    await presets.selectOption('ascii')
    expect(await f.page.evaluate(() => (window as any).wallpaperCalls)).toEqual([])
    await generate.click()
    await uiExpect(editor.locator('canvas[data-custom-wallpaper-effect=ascii]')).toBeVisible()
    await uiExpect(save).toBeEnabled()
    await presets.selectOption('glow')
    await uiExpect(editor.locator('canvas[data-custom-wallpaper-effect=glow]')).toBeVisible()
    expect(await f.page.evaluate(() => (window as any).wallpaperCalls)).toEqual([
      { prompt: '山巅上空的蓝紫色晨曦', hasReference: false }
    ])
    await f.page.screenshot({ path: evidence + '/editor-prompt-only.png' })
    await save.click()
    await uiExpect(f.page.getByRole('button', { name: '我的壁纸', exact: true })).toBeVisible()
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 20_000)

it('builds the image from ASCII ink and loops the light without moving or redrawing glyphs', async () => {
  const f = await fixture({ customWallpapers: true, reduced: true, deviceScaleFactor: 2 })
  try {
    const sample = await f.page.evaluate(async () => {
      const renderer = (window as any).wallpaperRenderer
      const source = document.createElement('canvas')
      source.width = 480
      source.height = 270
      const original = source.getContext('2d')!
      const sky = original.createLinearGradient(0, 0, 480, 270)
      sky.addColorStop(0, '#527fa9')
      sky.addColorStop(1, '#f7c77c')
      original.fillStyle = sky
      original.fillRect(0, 0, 480, 270)
      original.fillStyle = '#18334d'
      original.beginPath()
      original.moveTo(0, 270); original.lineTo(170, 90); original.lineTo(410, 270)
      original.fill()
      const characters = new Set<string>()
      let impressions = 0
      let smallestGap = Infinity
      let lastGlyph: { x: number; y: number; right: number } | undefined
      let mosaic: HTMLCanvasElement | undefined
      const prototype = CanvasRenderingContext2D.prototype
      const fillText = prototype.fillText
      prototype.fillText = function (text, ...args) {
        characters.add(text)
        impressions++
        mosaic = this.canvas
        const [x, y] = args
        const box = this.measureText(text)
        if (lastGlyph && x > lastGlyph.x && Math.abs(y - lastGlyph.y) < 3) {
          smallestGap = Math.min(smallestGap, x - box.actualBoundingBoxLeft - lastGlyph.right)
        }
        lastGlyph = { x, y, right: x + box.actualBoundingBoxRight }
        fillText.call(this, text, ...args)
      }
      try {
        const draft = await renderer.prepareWallpaperArtwork(document, source.toDataURL(), 'ascii')
        const drawn = impressions
        const uncompressed = mosaic!.getContext('2d')!.getImageData(0, 0, mosaic!.width, 180).data
        const baseColor = uncompressed.slice(0, 3)
        let uniformBackdrop = 0
        for (let i = 0; i < uncompressed.length; i += 4) {
          if (baseColor.every((value, channel) => uncompressed[i + channel] === value)) uniformBackdrop++
        }
        const image = document.createElement('img')
        image.src = draft.image
        await image.decode()
        const imageCanvas = document.createElement('canvas')
        imageCanvas.width = image.naturalWidth; imageCanvas.height = image.naturalHeight
        const imageContext = imageCanvas.getContext('2d')!
        imageContext.drawImage(image, 0, 0)
        const skyPixels = imageContext.getImageData(0, 0, imageCanvas.width, 180).data
        let spaces = 0, ink = 0
        for (let i = 0; i < skyPixels.length; i += 4) {
          if (skyPixels[i + 1]! < 45) spaces++
          if (skyPixels[i + 1]! > 105) ink++
        }
        const surface = renderer.createCustomWallpaperSurface(document, draft.image, 'ascii', 1280, draft.asciiLayout)
        surface.resize(640, 360)
        await surface.ready
        const sampler = document.createElement('canvas')
        sampler.width = 320
        sampler.height = 180
        const samplingContext = sampler.getContext('2d', { willReadFrequently: true })!
        const frame = (seconds: number, dark = true) => {
          surface.render(seconds, dark)
          samplingContext.drawImage(surface.canvas, 0, 0, sampler.width, sampler.height)
          return samplingContext.getImageData(0, 0, sampler.width, sampler.height).data
        }
        const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
          a.reduce((sum, value, index) => sum + Math.abs(value - b[index]!), 0) / (.75 * a.length)
        const start = frame(0), middle = frame(3), end = frame(14), beforeWrap = frame(13.98)
        const passes = [2.24, 8.26].map(time => difference(frame(time - .01), frame(time + .01)))
        const frames = [0, 2, 4, 6, 8, 10, 12].map(time => frame(time))
        let visibleLight = 0, visibleInk = 0
        for (let i = 1; i < start.length; i += 4) {
          const greens = frames.map(pixels => pixels[i]!)
          const brightest = Math.max(...greens)
          if (brightest < 95) continue
          visibleInk++
          if (brightest - Math.min(...greens) >= 14) visibleLight++
        }
        const screenWidth = surface.canvas.width
        const lightStart = frame(0, false), lightMiddle = frame(3, false), lightEnd = frame(14, false)
        let lightBackground = 0, darkInk = 0
        for (let i = 1; i < lightStart.length; i += 4) {
          if (lightStart[i]! >= 220) lightBackground++
          if (lightStart[i]! < 175) darkInk++
        }
        const area = start.length / 4
        surface.dispose()
        return { drawn, impressions, smallestGap, uniformBackdrop: uniformBackdrop / (uncompressed.length / 4),
          storedWidth: image.naturalWidth, storedHeight: image.naturalHeight, screenWidth,
          visibleLight: visibleLight / visibleInk, lightBackground: lightBackground / area, darkInk: darkInk / area,
          lightMotion: difference(lightStart, lightMiddle), lightSeam: difference(lightStart, lightEnd),
          ascii: [...characters].every(value => /^[!-~]$/.test(value)),
          unique: characters.size, spaces: spaces / (skyPixels.length / 4), ink: ink / (skyPixels.length / 4),
          motion: difference(start, middle), seam: difference(start, end), nearSeam: difference(start, beforeWrap), passes }
      } finally { prototype.fillText = fillText }
    })
    expect.soft(sample.storedWidth).toBe(3200)
    expect.soft(sample.storedHeight).toBe(1800)
    expect.soft(sample.screenWidth).toBe(1280)
    expect.soft(sample.visibleLight).toBeGreaterThan(.25)
    expect.soft(sample.lightBackground).toBeGreaterThan(.80)
    expect.soft(sample.darkInk).toBeGreaterThan(.018)
    expect.soft(sample.lightMotion).toBeGreaterThan(.28)
    expect.soft(sample.lightSeam).toBe(0)
    expect.soft(sample.smallestGap).toBeGreaterThan(17)
    expect.soft(sample.drawn).toBeGreaterThan(850)
    expect.soft(sample.drawn).toBeLessThan(1550)
    expect(sample.impressions).toBe(sample.drawn)
    expect(sample.ascii).toBe(true)
    expect(sample.unique).toBeGreaterThan(8)
    expect(sample.uniformBackdrop).toBeGreaterThan(.55)
    expect(sample.spaces).toBeGreaterThan(.35)
    expect(sample.ink).toBeGreaterThan(.032)
    expect(sample.motion).toBeGreaterThan(.35)
    expect(sample.seam).toBe(0)
    expect(sample.nearSeam).toBeLessThan(.3)
    for (const pass of sample.passes) expect(pass).toBeLessThan(.3)
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 20_000)

it('draws the subject boundary when the foreground and background share the same luminance', async () => {
  const f = await fixture({ customWallpapers: true })
  try {
    const result = await f.page.evaluate(async () => {
      const source = document.createElement('canvas')
      source.width = 640
      source.height = 360
      const context = source.getContext('2d')!
      context.fillStyle = '#20567d'
      context.fillRect(0, 0, 640, 360)
      context.fillStyle = '#a63720'
      context.beginPath()
      context.moveTo(120, 255)
      context.lineTo(320, 72)
      context.lineTo(520, 255)
      context.closePath()
      context.fill()
      const { image } = await (window as any).wallpaperRenderer.prepareWallpaperArtwork(document, source.toDataURL(), 'ascii')
      const picture = document.createElement('img')
      picture.src = image
      await picture.decode()
      context.drawImage(picture, 0, 0, 640, 360)
      const pixels = context.getImageData(0, 0, 640, 360).data
      let nearOutline = 0, awayFromOutline = 0
      const hits = new Set<string>()
      for (let y = 0; y < 360; y++) {
        for (let x = 0; x < 640; x++) {
          const i = (y * 640 + x) * 4
          if (Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) < 85) continue
          const onLeft = x >= 110 && x <= 327 && Math.abs(y - (72 + (320 - x) * .915)) < 11
          const onRight = x >= 313 && x <= 530 && Math.abs(y - (72 + (x - 320) * .915)) < 11
          const onBase = x >= 110 && x <= 530 && Math.abs(y - 255) < 11
          if (onLeft || onRight || onBase) nearOutline++
          else awayFromOutline++
          if (onLeft) hits.add('left')
          if (onRight) hits.add('right')
          if (onBase) hits.add('base')
        }
      }
      return { nearOutline, awayFromOutline, sides: hits.size }
    })
    expect(result.sides).toBe(3)
    expect(result.nearOutline).toBeGreaterThan(120)
    expect(result.awayFromOutline).toBeLessThan(result.nearOutline * .25)
  } finally { await f.close() }
}, 20_000)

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
    const thumbnails = new Set<string>()
    const motion = (canvas: any) => canvas.evaluate(async (node: HTMLCanvasElement) => {
      const sample = document.createElement('canvas')
      sample.width = 320
      sample.height = 180
      const context = sample.getContext('2d')!
      const pixels = () => {
        context.drawImage(node, 0, 0, sample.width, sample.height)
        return context.getImageData(0, 0, sample.width, sample.height).data
      }
      const first = pixels()
      await new Promise(resolve => setTimeout(resolve, 1600))
      if (!node.isConnected) return 0
      const later = pixels()
      const effect = node.dataset.customWallpaperEffect
      if (effect === 'ascii' || effect === 'ink' || effect === 'neon' || effect === 'stardust') {
        // Measure local movement without averaging it away in still regions.
        const differences = []
        for (let i = 0; i < first.length; i += 4) {
          if (effect === 'ascii' && Math.max(first[i + 1]!, later[i + 1]!) < 36) continue
          differences.push(Math.max(Math.abs(first[i]! - later[i]!),
            Math.abs(first[i + 1]! - later[i + 1]!), Math.abs(first[i + 2]! - later[i + 2]!)))
        }
        differences.sort((a, b) => a - b)
        return differences[Math.floor(differences.length * .975)] ?? 0
      }
      return first.reduce((difference, pixel, index) => difference + Math.abs(pixel - later[index]!), 0) / (first.length * .75)
    })
    for (const effect of ['ink', 'neon', 'stardust', 'drift', 'ascii', 'glow']) {
      await open(f.page)
      await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
      await f.page.getByRole('button', { name: '添加自定义壁纸', exact: true }).click()
      await uiExpect(presets.locator(`option[value=${effect}]`)).toHaveCount(1, { timeout: 1500 })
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
      const card = explore.getByRole('button', { name: `预设动效 ${effect}`, exact: true })
      await uiExpect(card.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
      thumbnails.add((await card.locator('img').getAttribute('src'))!)
      await f.page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
      await uiExpect(card.locator('img')).toHaveCSS('filter', /invert/, { timeout: 1500 })
      await card.hover()
      const hoverPreview = card.locator('canvas[data-home-theme-preview]')
      await uiExpect(hoverPreview).toBeVisible()
      await expect.poll(() => hoverPreview.evaluate((node: HTMLCanvasElement) =>
        node.getContext('2d')!.getImageData(0, 0, 1, 1).data[1])).toBeGreaterThan(180)
      await f.page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
      await uiExpect(card.locator('img')).toHaveCSS('filter', 'none')
      await card.click()
      await f.page.keyboard.press('Escape')
      await uiExpect(explore).not.toBeVisible()
      await f.page.evaluate(() => (window as any).fixture.restart())
      const background = f.page.locator(`[data-odyssey-home-theme-background] canvas[data-custom-wallpaper-effect=${effect}]`)
      await uiExpect(background).toBeVisible()
      // A restored wallpaper can first use the thumbnail canvas while its full
      // image is being read. Measure movement on the currently visible canvas.
      await expect.poll(() => motion(background), { message: `${effect} on the restored home view`, timeout: 8000 })
        .toBeGreaterThan(1.6)
      await f.page.screenshot({ path: evidence + `/${effect}-home.png` })
    }
    await f.page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'))
    await open(f.page)
    await f.page.getByRole('tab', { name: '主题壁纸', exact: true }).click()
    await uiExpect(f.page.locator('[data-odyssey-custom-thumbnail]')).toHaveCount(6)
    await f.page.locator('.odyssey-explore-content').evaluate(async (node: HTMLElement) => {
      await Promise.allSettled(node.getAnimations({ subtree: true })
        .filter(animation => animation.effect?.getTiming().iterations !== Infinity)
        .map(animation => animation.finished))
    })
    await f.page.screenshot({ path: evidence + '/custom-wallpaper-cards-light.png' })
    expect(thumbnails.size).toBe(6)
    expect(await f.page.evaluate(() => (window as any).wallpaperCalls)).toEqual([])
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 75_000)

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
    await expect.poll(async () => (await sample()).center).toBeGreaterThan(kind === 'flat' ? 15 : 60)
    const pixels = await sample()
    if (kind === 'flat') expect(pixels.variation).toBeLessThan(2)
    else {
      expect(pixels.red).toBeGreaterThan(150)
      expect(pixels.blue).toBeGreaterThan(150)
    }
    expect(f.errors).toEqual([])
  } finally { await f.close() }
}, 20_000)
