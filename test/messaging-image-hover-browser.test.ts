import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('fits image message buttons and hover actions to the thumbnails, including in narrow panes', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
      import React from 'react'
      import { createRoot } from 'react-dom/client'
      import { Messages } from './src/preload/messaging/conversation'
      import css from './src/preload/messaging/workspace.css'

      const style = document.createElement('style')
      style.textContent = css
      document.head.append(style)
      const sources = [
        { id: 'landscape', width: 1280, height: 480, senderId: 'self', text: '' },
        { id: 'portrait', width: 420, height: 1250, senderId: 'other', text: '这是一条比竖图更宽的附图说明，用来检查图片旁边的空白。' },
        { id: 'small', width: 90, height: 52, senderId: 'self', text: '' }
      ]
      const assets = new Map(sources.map(({id, width, height}) => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#41688c'
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle = '#d6e2ef'
        ctx.fillRect(width / 14, height / 5, width / 2, height / 9)
        return [id, canvas.toDataURL('image/png')]
      }))
      const messages = sources.map(({id, senderId, text}, index) => ({
        id, senderId, text, senderName: senderId === 'self' ? '我' : '林知夏',
        conversationId: 'direct:other', createdAt: 1765000000000 + index * 3500,
        status: 'sent', mentions: [], attachments: [{id, name: id + '.png', mime: 'image/png', size: 1024}]
      }))
      assets.set('portrait-detail', assets.get('landscape'))
      messages[1].attachments.push({id:'portrait-detail', name:'portrait-detail.png', mime:'image/png', size:1024})
      const load = async id => ({bytes: new Uint8Array(await (await fetch(assets.get(id))).arrayBuffer())})
      const revoke = URL.revokeObjectURL.bind(URL)
      window.revokedPreviewUrls = []
      URL.revokeObjectURL = url => { window.revokedPreviewUrls.push(url); revoke(url) }
      const reactionState = new Map()
      const reactions = {
        list: async ids => ({ messages: ids.map(id => ({id, reactions: reactionState.get(id) ?? []})), recent: [] }),
        set: async (id, emoji, active) => {
          const current = active ? [{emoji, userId: 'self', name: '我'}] : []
          reactionState.set(id, current)
          return {reactions: current, recent: [emoji]}
        }
      }
      function Fixture() {
        const [selectedMenu, setMenu] = React.useState(undefined)
        return <main className="im-workspace" data-dark="true" style={{inset: 0}}>
          <div className="im-conversation-content" style={{height: '100%'}}>
            <Messages messages={messages} accountId="self" conversationId="direct:other" group={false}
              people={[]} directory={null} active canSend canLoadEarlier={false} loadingEarlier={false}
              selectedMenu={selectedMenu} toggleMessage={() => {}} load={load} preview={file => { window.previewed = file.id }}
              save={file => { window.savedPreview = { id: file.id, name: file.name } }}
              reactionApi={reactions}
              menu={message => setMenu(message.id)} perform={(message, action) => { window.performed = [message.id, action] }}
              earlier={() => {}} locateReply={async () => false} />
          </div>
        </main>
      }
      createRoot(document.getElementById('app')).render(<Fixture />)
    ` },
    bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.css': 'text' }
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 760 }, reducedMotion: 'reduce' })
    await page.setContent('<!doctype html><div id="app"></div>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const row = (id: string) => page.locator(`[data-message-id="${id}"]`)
    const thumbnail = (id: string) => row(id).locator('.im-file-card img').first()
    const actions = (id: string) => row(id).getByRole('group', { name: '消息操作', exact: true })
    const opacity = async (id: string) => actions(id).evaluate((node: HTMLElement) => getComputedStyle(node).opacity)
    const measurements = (id: string) => thumbnail(id).evaluate((image: HTMLImageElement) => {
      const card = image.closest('button')!
      const img = image.getBoundingClientRect()
      const hit = card.getBoundingClientRect()
      const style = getComputedStyle(card)
      return { image: { x: img.x, y: img.y, width: img.width, height: img.height },
        card: { x: hit.x, y: hit.y, width: hit.width, height: hit.height },
        background: style.backgroundColor, shadow: style.boxShadow, aspect: image.naturalWidth / image.naturalHeight }
    })
    for (const width of [900, 345]) {
      await page.setViewportSize({ width, height: 760 })
      for (const id of ['landscape', 'portrait', 'small']) {
        await thumbnail(id).waitFor()
        await thumbnail(id).evaluate((image: HTMLImageElement) => image.decode())
        await thumbnail(id).hover()
        await expect.poll(() => opacity(id)).toBe('1')
        const { image, card, aspect, background, shadow } = await measurements(id)
        expect(card, id + ' thumbnail click and hover area').toEqual(image)
        expect(image.width / image.height).toBeCloseTo(aspect, 2)
        expect(image.width).toBeLessThanOrEqual(360)
        expect(image.height).toBeLessThanOrEqual(230)
        expect(background).toBe('rgba(0, 0, 0, 0)')
        expect(shadow).toBe('none')
        const toolbar = (await actions(id).boundingBox())!
        if (id === 'portrait') expect(toolbar.x).toBeCloseTo(image.x, 1)
        else expect(toolbar.x + toolbar.width).toBeCloseTo(image.x + image.width, 1)
        expect(image.y - toolbar.y - toolbar.height).toBeCloseTo(3, 1)
      }
    }
    await page.setViewportSize({ width: 900, height: 760 })
    await thumbnail('portrait').hover()
    await expect.poll(() => opacity('portrait')).toBe('1')
    const portrait = (await measurements('portrait')).image
    const mixedBody = (await row('portrait').locator('.im-message-body').boundingBox())!
    expect(mixedBody.x + mixedBody.width).toBeGreaterThan(portrait.x + portrait.width + 16)
    await page.mouse.move(portrait.x + portrait.width + 12, portrait.y + portrait.height / 2)
    await expect.poll(() => opacity('portrait')).toBe('0')

    const caption = row('portrait').locator('.im-bubble')
    await caption.click()
    await page.mouse.move(4, 4)
    await expect.poll(() => opacity('portrait')).toBe('0')
    await caption.hover()
    const copy = actions('portrait').getByRole('button', { name: '复制文字' })
    await copy.click()
    await thumbnail('small').hover()
    await expect.poll(() => opacity('portrait')).toBe('0')
    await expect.poll(() => opacity('small')).toBe('1')
    await page.mouse.move(4, 4)
    await page.keyboard.press('Tab')
    await expect.poll(() => opacity('portrait')).toBe('1')
    await expect.poll(() => opacity('small')).toBe('0')

    await thumbnail('landscape').hover()
    await expect.poll(() => opacity('landscape')).toBe('1')
    const react = actions('landscape').getByRole('button', { name: '表情回应', exact: true })
    await react.waitFor({ timeout: 3000 })
    expect(await actions('landscape').textContent()).toBe('')
    expect(await react.getAttribute('title')).toBe('表情回应')
    await react.click()
    const emojis = page.getByRole('dialog', { name: '表情回应' })
    await emojis.getByRole('button', { name: '👍 点赞', exact: true }).click()
    const reaction = row('landscape').getByRole('button', { name: /点赞.*我/ })
    await expect.poll(() => reaction.getAttribute('aria-pressed')).toBe('true')
    await reaction.click()
    await expect.poll(() => reaction.count()).toBe(0)
    await thumbnail('landscape').hover()
    await react.click()
    await emojis.getByRole('region', { name: '最近使用' }).getByRole('button', { name: '👍 点赞', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await expect.poll(() => emojis.count()).toBe(0)
    await thumbnail('landscape').hover()
    const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if (evidence) await page.screenshot({ path: join(evidence, 'messaging-image-hover.png') })
    await actions('landscape').getByRole('button', { name: '回复', exact: true }).click()
    expect(await page.evaluate(() => Reflect.get(window, 'performed'))).toEqual(['landscape', 'reply'])
    const portraitButton = row('portrait').getByRole('button', { name: '预览 portrait.png', exact: true })
    await portraitButton.press('Enter')
    const overlay = page.getByRole('dialog', { name: '图片预览', exact: true })
    await expect.poll(() => overlay.count()).toBe(1)
    const preview = overlay.locator('[data-image-preview-image]')
    await expect.poll(() => preview.getAttribute('alt')).toBe('portrait.png')
    const firstUrl = (await preview.getAttribute('src'))!
    expect(await overlay.locator('[data-image-preview-counter]').textContent()).toBe('1 / 2')
    expect(await page.evaluate(() => Reflect.get(window, 'previewed'))).toBeUndefined()
    await preview.evaluate((image: HTMLImageElement) => image.decode())
    const zoom = overlay.locator('[data-image-preview-zoom]')
    const zoomIn = overlay.getByRole('button', { name: '放大', exact: true })
    const stage = overlay.locator('[data-image-preview-viewport]')
    const fit = (await preview.boundingBox())!
    await expect.poll(() => zoom.textContent()).toBe('51%')
    for (const level of [75, 100, 150, 200]) {
      await zoomIn.click()
      await expect.poll(() => zoom.textContent()).toBe(level + '%')
    }
    await expect.poll(async () => Math.round((await preview.boundingBox())!.width)).toBe(840)
    const enlarged = (await preview.boundingBox())!
    const frame = (await stage.boundingBox())!
    const from = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + 28, from.y + 94, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => {
      const { x, y } = (await preview.boundingBox())!
      return [Math.round(x - enlarged.x), Math.round(y - enlarged.y)]
    }).toEqual([28, 94])
    await overlay.getByRole('button', { name: '适应窗口', exact: true }).click()
    await expect.poll(() => preview.boundingBox()).toEqual(fit)
    await overlay.getByRole('button', { name: '下载原图', exact: true }).click()
    expect(await page.evaluate(() => Reflect.get(window, 'savedPreview'))).toEqual({ id: 'portrait', name: 'portrait.png' })
    await zoomIn.click()
    await overlay.getByRole('button', { name: '下一张图片' }).click()
    await expect.poll(() => preview.getAttribute('alt')).toBe('portrait-detail.png')
    expect(await overlay.getByRole('button', { name: '适应窗口', exact: true }).count()).toBe(0)
    await overlay.getByRole('button', { name: '下载原图', exact: true }).click()
    expect(await page.evaluate(() => Reflect.get(window, 'savedPreview'))).toEqual({ id: 'portrait-detail', name: 'portrait-detail.png' })
    const secondUrl = (await preview.getAttribute('src'))!
    expect(await overlay.locator('[data-image-preview-counter]').textContent()).toBe('2 / 2')
    await page.keyboard.press('Escape')
    await expect.poll(() => overlay.count()).toBe(0)
    expect(await portraitButton.evaluate((button: HTMLButtonElement) => button === document.activeElement)).toBe(true)
    expect(await page.evaluate(() => Reflect.get(window, 'revokedPreviewUrls'))).toEqual(expect.arrayContaining([firstUrl, secondUrl]))
  } finally {
    await browser.close()
  }
}, 15000)
