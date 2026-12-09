import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('opens both named packs and compresses an uploaded sticker for repeated sending', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { Composer } from './src/preload/messaging/composer'
    import css from './src/preload/messaging/workspace.css'
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    const saved = [], sent = []
    window.sent = sent
    function Fixture() {
      const [draft,setDraft] = React.useState({conversationId:'direct:self',text:'原草稿',mentions:[],attachments:[]})
      return <main className="im-workspace" data-dark="true" style={{inset:0}}><section className="im-composer-wrap" style={{position:'absolute',left:25,bottom:25,width:530}}>
        <Composer draft={draft} busy={false} group={false} people={[]} change={next=>setDraft(current=>({...current,...next}))}
          report={message=>{throw Error(message)}} stickers={{ list:async()=>[...saved], save:async image=>{
            const entry={...image,id:'upload'};saved.unshift(entry);return entry
          }, remove:async()=>{}, send:image=>sent.push({ name:image.name, bytes:image.bytes.length }) }} />
      </section></main>
    }
    createRoot(document.getElementById('app')).render(<Fixture />)
  ` }, bundle: true, format: 'iife', write: false, loader: { '.css': 'text', '.png': 'dataurl', '.webp': 'dataurl' } })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 620 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(3000)
    await page.setContent('<!doctype html><div id="app"></div>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const open = page.getByRole('button', { name: '表情', exact: true })
    const lion = page.getByRole('tab', { name: '狮零闪耀' })
    const ape = page.getByRole('tab', { name: '猿力觉醒' })
    const custom = page.getByRole('tab', { name: '自定义' })
    await open.click()
    const activePanel = page.getByRole('tabpanel')
    const menuBounds = () => page.locator('.im-emojis').boundingBox()
    const bounds = await menuBounds()
    await activePanel.getByRole('button', { name: '🫡 收到', exact: true }).waitFor()
    for (const tab of [lion, ape]) {
      await tab.locator('img').evaluate((image: HTMLImageElement) => image.decode())
      await tab.click()
      expect(await activePanel.getByRole('button', { name: '摸鱼', exact: true }).count()).toBe(1)
      expect(await activePanel.getByRole('button', { name: '自信', exact: true }).count()).toBe(1)
      expect(await menuBounds()).toEqual(bounds)
    }
    await activePanel.getByRole('button', { name: '狂喜', exact: true }).waitFor()
    expect(await activePanel.getByRole('button', { name: '谢谢', exact: true }).count()).toBe(0)
    await activePanel.getByRole('button', { name: 'CIO 万岁', exact: true }).waitFor()
    const motion = activePanel.locator('.im-sticker-grid')
    expect(await motion.evaluate((node: HTMLElement) => getComputedStyle(node).animationName)).toBe('none')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await lion.click()
    expect(await motion.evaluate((node: HTMLElement) => {
      const entry = node.getAnimations()[0]!
      entry.pause()
      entry.currentTime = 0
      return new DOMMatrixReadOnly(getComputedStyle(node).transform).m41
    })).toBe(-12)
    await ape.click()
    expect(await motion.evaluate((node: HTMLElement) => {
      const entry = node.getAnimations()[0]!
      entry.pause()
      entry.currentTime = 0
      const start = new DOMMatrixReadOnly(getComputedStyle(node).transform).m41
      entry.finish()
      return [start, new DOMMatrixReadOnly(getComputedStyle(node).transform).m41]
    })).toEqual([12, 0])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await activePanel.getByRole('button', { name: '摸鱼', exact: true }).click()
    const sent = () => page.evaluate(() => Reflect.get(window, 'sent'))
    await expect.poll(sent).toMatchObject([{ name: '摸鱼', bytes: expect.any(Number) }])
    await open.click()
    await custom.click()
    expect(await menuBounds()).toEqual(bounds)
    const canvasData = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 600; canvas.height = 300
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#6826ac'; ctx.fillRect(0, 0, 600, 300)
      return canvas.toDataURL('image/png').split(',')[1]!
    })
    await activePanel.locator('input[type=file]').setInputFiles({ name: '测试印章.png', mimeType: 'image/png', buffer: Buffer.from(canvasData, 'base64') })
    const sticker = activePanel.getByRole('button', { name: '测试印章', exact: true })
    expect(await sticker.locator('img').evaluate(async (image: HTMLImageElement) => {
      await image.decode()
      return [image.naturalWidth, image.naturalHeight]
    })).toEqual([144, 72])
    expect(await menuBounds()).toEqual(bounds)
    await sticker.click()
    await open.click()
    await custom.click()
    await sticker.click()
    expect((await sent()).map((item: { name: string }) => item.name)).toEqual(['摸鱼', '测试印章', '测试印章'])
    expect(await page.getByRole('textbox', { name: '输入消息' }).inputValue()).toBe('原草稿')
  } finally {
    await browser.close()
  }
}, 12000)
