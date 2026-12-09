import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { canOpen, canPreview, packageAttachment, recordingFormat } from '../src/main/messaging/attachments'
import { captureSelection, recordingBarBounds, recordingMaskAreas, type CaptureSelection } from '../src/main/messaging/capture-geometry'
import { recordingMaskPage, recordingPage, recordingPreviewPage, regionSelectionPage } from '../src/main/messaging/capture-page'

const url = (html: string) => `data:text/html;charset=UTF-8,${encodeURIComponent(html)}`

it.each([
  { mode: 'default encoding', forceWebM: false },
  { mode: 'WebM fallback', forceWebM: true },
])('records and previews the actual selected crop with $mode', async ({ forceWebM }) => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser = await playwright.chromium.launch({
    headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--autoplay-policy=no-user-gesture-required']
  })
  const previewDirectory = await mkdtemp(join(tmpdir(), 'ework-preview-test-'))
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
    await page.goto(url(regionSelectionPage('recording')))
    expect(await page.getByText('拖动选取录屏区域 · 右键或 Esc 取消').isVisible()).toBe(true)
    await page.mouse.click(100, 100, { button: 'right' })
    expect(await page.evaluate(() => Reflect.get(window, 'messagingResult'))).toBeNull()
    await page.goto(url(regionSelectionPage('recording')))
    await page.mouse.move(450, 50)
    await page.mouse.down()
    await page.mouse.move(710, 355, { steps: 5 })
    await page.mouse.up()
    await page.mouse.move(710, 355)
    await page.mouse.down()
    await page.mouse.move(700, 350, { steps: 4 })
    await page.mouse.up()
    const startRecording = page.getByRole('button', { name: '开始录屏', exact: true })
    expect((await startRecording.boundingBox())?.height).toBeGreaterThanOrEqual(32)
    await startRecording.click()
    const selection = captureSelection(await page.evaluate(() => Reflect.get(window, 'messagingResult')))
    expect(selection).toEqual({ x: 450, y: 50, width: 250, height: 300, viewportWidth: 800, viewportHeight: 600 })

    const areas = recordingMaskAreas({ x: 0, y: 0, width: 800, height: 600 }, selection)
    const at = (x: number, y: number) => areas.filter(({ bounds }) =>
      x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + bounds.height).length
    expect([at(550, 150), at(5, 150), at(799, 150), at(550, 1), at(550, 500)]).toEqual([0, 1, 1, 1, 1])
    expect(areas.reduce((area, { bounds }) => area + bounds.width * bounds.height, 0)).toBe(800 * 600 - 250 * 300)
    const upper = areas[0]!
    await page.setViewportSize({ width: upper.bounds.width, height: upper.bounds.height })
    await page.goto(url(recordingMaskPage(upper.edge)))
    const mask = await page.screenshot({ omitBackground: true })
    const opacity = await page.evaluate(async (base64: string) => {
      const bitmap = new Image()
      bitmap.src = 'data:image/png;base64,' + base64
      await bitmap.decode()
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      return ([[550, 40], [100, 49], [550, 49]] as const)
        .map(([x, y]) => context.getImageData(x, y, 1, 1).data[3])
    }, mask.toString('base64'))
    expect(opacity).toEqual([131, 131, 255])

    await page.setViewportSize({ width: 300, height: 48 })
    await page.goto(url(recordingPage))
    await page.evaluate((selection: CaptureSelection) => {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getDisplayMedia: () => new Promise(() => {}) }
      })
      void Reflect.get(window, 'startRecording')(selection)
    }, selection)
    const stopRecording = page.getByRole('button', { name: '结束录屏', exact: true })
    expect(await stopRecording.isEnabled()).toBe(true)
    expect((await stopRecording.boundingBox())?.height).toBeGreaterThanOrEqual(32)
    await stopRecording.click({ button: 'right' })
    expect(await page.evaluate(() => Reflect.get(window, 'messagingResult'))).toBeNull()

    await page.goto(url(recordingPage))
    const supportsMP4 = await page.evaluate(() => MediaRecorder.isTypeSupported('video/mp4;codecs=avc1'))
    const extension = !forceWebM && supportsMP4 ? 'mp4' : 'webm'
    await page.evaluate(async ({ selection, forceWebM }: { selection: CaptureSelection; forceWebM: boolean }) => {
      if (forceWebM) {
        const supported = MediaRecorder.isTypeSupported.bind(MediaRecorder)
        MediaRecorder.isTypeSupported = mime => !mime.startsWith('video/mp4') && supported(mime)
      }
      const source = document.createElement('canvas')
      source.width = 158
      source.height = 120
      const context = source.getContext('2d')!
      let frame = 0
      const draw = () => {
        context.fillStyle = '#eb1515'; context.fillRect(0, 0, 80, 120)
        context.fillStyle = '#1122ed'; context.fillRect(80, 0, 80, 120)
        context.fillStyle = frame++ % 2 ? '#ffd030' : '#aaff4a'
        context.fillRect(94, 13, 3, 3)
      }
      draw()
      const stream = source.captureStream(24)
      const timer = setInterval(draw, 42)
      window.addEventListener('pagehide', () => clearInterval(timer), { once: true })
      Object.defineProperty(navigator, 'mediaDevices', { value: { getDisplayMedia: async ({ audio }: { audio: boolean }) => {
        if (audio) throw Error('Desktop recording should not request audio')
        return stream
      } } })
      await Reflect.get(window, 'startRecording')(selection)
    }, { selection, forceWebM })
    await page.getByRole('button', { name: '结束录屏', exact: true }).click()
    await page.getByText('录屏 0:01', { exact: true }).waitFor()
    await page.evaluate(() => {
      const now = Date.now.bind(Date)
      Date.now = () => now() + 61_000
    })
    await page.getByText(/^录屏 1:0[2-9]$/).waitFor()
    await page.getByRole('button', { name: '结束录屏', exact: true }).click()
    const encoded = await page.evaluate(async () => {
      const { data, error } = await Reflect.get(window, 'messagingResult')
      if (!data) throw Error(error)
      return btoa(String.fromCharCode(...data))
    })

    const bytes = Buffer.from(encoded, 'base64')
    if (extension === 'mp4') expect(bytes.toString('ascii', 4, 8)).toBe('ftyp')
    else expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    const format = recordingFormat(bytes)
    expect(format.extension).toBe(extension)
    const attachment = packageAttachment(`录屏.${format.extension}`, bytes)
    expect(attachment.attachment.mime).toBe(`video/${extension}`)
    expect(canOpen(attachment)).toBe(true)
    expect(canPreview(attachment)).toBe(true)
    const previewPath = join(previewDirectory, 'preview.html')
    await Promise.all([
      writeFile(previewPath, recordingPreviewPage(format.extension)),
      writeFile(join(previewDirectory, `recording.${format.extension}`), bytes)
    ])
    await page.setViewportSize({ width: 350, height: 310 })
    await page.goto(pathToFileURL(previewPath).href)
    const close = page.getByRole('button', { name: '关闭录屏预览' })
    expect(await close.evaluate((button: HTMLButtonElement) => {
      const { width, height } = button.getBoundingClientRect()
      return { width, height, radius: getComputedStyle(button).borderRadius }
    })).toEqual({ width: 40, height: 40, radius: '50%' })
    expect(await page.locator('body').evaluate((body: HTMLBodyElement) => getComputedStyle(body).backgroundColor))
      .toBe('rgba(0, 0, 0, 0)')
    await page.locator('video').evaluate((video: HTMLVideoElement) => video.play())
    await page.waitForFunction(() => document.querySelector('video')!.readyState >= 2)
    const dimensions = await page.locator('video').evaluate((video: HTMLVideoElement) => ({
      width: video.videoWidth, height: video.videoHeight
    }))
    expect(dimensions).toEqual({ width: 52, height: 60 })
    const rendered = await page.locator('video').screenshot()
    const pixel = await page.evaluate(async (base64: string) => {
      const frame = new Image()
      frame.src = 'data:image/png;base64,' + base64
      await frame.decode()
      const canvas = document.createElement('canvas')
      canvas.width = frame.width
      canvas.height = frame.height
      const context = canvas.getContext('2d')!
      context.drawImage(frame, 0, 0)
      return Array.from(context.getImageData(Math.floor(frame.width / 2), Math.floor(frame.height / 2), 1, 1).data)
    }, rendered.toString('base64'))
    expect(pixel[0]).toBeLessThan(45)
    expect(pixel[2]).toBeGreaterThan(195)
    for (const [label, result] of [['复制视频', 'copy'], ['下载视频', 'save'], ['插入会话', 'insert']]) {
      const action = page.getByRole('button', { name: label })
      const bounds = (await action.boundingBox())!
      expect(bounds.height).toBeGreaterThanOrEqual(32)
      expect(bounds.x + bounds.width).toBeLessThan(350)
      expect(bounds.y + bounds.height).toBeLessThan(310)
      await action.click()
      expect(await page.evaluate(() => Reflect.get(window, 'nextRecordingAction')())).toBe(result)
      await page.evaluate((label: string) => Reflect.get(window, 'recordingActionResult')(label), label)
    }
    await close.click()
    expect(await page.evaluate(() => Reflect.get(window, 'nextRecordingAction')())).toBeNull()
  } finally {
    await browser.close()
    await rm(previewDirectory, { recursive: true, force: true })
  }
}, 20000)

it('keeps the recording bar outside a selection when work area permits on a display with negative coordinates', () => {
  const display = { x: -1440, y: -200, width: 1440, height: 900 }
  const workArea = { x: -1440, y: -175, width: 1440, height: 850 }
  const selection = captureSelection({ x: 250, y: 400, width: 1200, height: 500, viewportWidth: 1450, viewportHeight: 900 })
  expect(recordingBarBounds(display, workArea, selection)).toEqual({ x: -746, y: 144, width: 300, height: 48 })
  const small = captureSelection({ x: 500, y: 250, width: 500, height: 300, viewportWidth: 1440, viewportHeight: 900 })
  expect(recordingBarBounds(display, workArea, small)).toEqual({ x: -840, y: 358, width: 300, height: 48 })
  const tall = captureSelection({ x: 120, y: 0, width: 550, height: 900, viewportWidth: 1440, viewportHeight: 900 })
  expect(recordingBarBounds(display, workArea, tall)).toEqual({ x: -762, y: 226, width: 300, height: 48 })
})
