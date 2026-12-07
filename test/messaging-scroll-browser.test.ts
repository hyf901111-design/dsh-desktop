import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('follows late image layout at the bottom and restores each chat’s manual reading position on reopen', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const { outputFiles } = await build({
    stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
      import React, {useState} from 'react'
      import {createRoot} from 'react-dom/client'
      import {Messages} from './src/preload/messaging/conversation'
      import css from './src/preload/messaging/workspace.css'
      document.head.append(Object.assign(document.createElement('style'), {textContent: css}))
      const message = n => ({ id: 'message-' + n, text: '消息 ' + n, status: 'sent', conversationId: 'direct:test',
        attachments: n === 20 ? [{ id: 'tall', mime: 'image/png', name: '长图.png', size: 1000 }] : [],
        senderName: '测试', senderId: 'test', createdAt: 1765000000000 + n * 67000, mentions: [] })
      let image
      window.delayImage = () => {
        image = new Promise(resolve => window.finishImage = () => {
          const canvas = document.createElement('canvas')
          canvas.width = 300; canvas.height = 430
          canvas.toBlob(async blob => resolve({bytes: new Uint8Array(await blob.arrayBuffer())}))
        })
      }
      window.delayImage()
      const load = () => image
      const positions = new Map()
      const thumbnailSizes = new Map()
      function Fixture() {
        const [messages, setMessages] = useState(Array.from({length:20}, (_, i) => message(i+1)))
        const [active, setActive] = useState(true)
        const [conversation, setConversation] = useState('direct:test')
        const [files, setFiles] = useState(false)
        window.toggleChat = () => setActive(current => !current)
        window.toggleFiles = () => setFiles(current => !current)
        window.switchChat = () => setConversation(current => current === 'direct:test' ? 'direct:second' : 'direct:test')
        window.pushMessage = () => setMessages(current => [...current, message(21)])
        return <main className="im-workspace" style={{inset:0}}>
          <div className="im-conversation-content" style={{height: '100%', display: active ? 'flex' : 'none'}}>
            {files ? null : <Messages key={conversation} messages={conversation === 'direct:test' ? messages : messages.map(message => ({ ...message, attachments: [] }))}
              accountId="self" conversationId={conversation} active={active} group={false}
              people={[]} directory={null} canSend canLoadEarlier loadingEarlier={false} toggleMessage={() => {}} load={load}
              preview={() => {}} menu={() => {}} perform={() => {}} locateReply={async () => false}
              readingPosition={positions.get(conversation)} onReadingPosition={position => positions.set(conversation, position)} thumbnailSizes={thumbnailSizes}
              earlier={() => setMessages(current => [message(-1), message(0), ...current])}/>}
          </div>
        </main>
      }
      createRoot(document.getElementById('app')).render(<Fixture />)
    ` },
    bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.css': 'text' }
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 680, height: 430 } })
    await page.setContent('<!doctype html><div id="app"></div>')
    await page.addScriptTag({ content: outputFiles[0]!.text })
    const pane = page.getByRole('region', { name: '消息记录' })
    const gap = () => pane.evaluate((node: HTMLElement) => node.scrollHeight - node.clientHeight - node.scrollTop)
    const top = () => pane.evaluate((node: HTMLElement) => node.scrollTop)
    await expect.poll(gap).toBeLessThan(2)
    await page.evaluate(() => (window as any).finishImage())
    await pane.getByRole('img', { name: '长图.png' }).evaluate((image: HTMLImageElement) => image.decode())
    await expect.poll(gap).toBeLessThan(2)

    await pane.hover()
    await page.mouse.wheel(0, -480)
    await expect.poll(gap).toBeGreaterThan(300)
    const readingPosition = await top()
    await page.evaluate(() => (window as any).pushMessage())
    await pane.getByText('消息 21', { exact: true }).waitFor({ state: 'attached' })
    expect(await top()).toBe(readingPosition)

    await page.evaluate(() => (window as any).toggleChat())
    await pane.waitFor({ state: 'hidden' })
    await page.evaluate(() => (window as any).toggleChat())
    await expect.poll(top).toBe(readingPosition)

    await page.evaluate(() => (window as any).toggleFiles())
    await pane.waitFor({ state: 'detached' })
    await page.evaluate(() => (window as any).toggleFiles())
    await expect.poll(top).toBe(readingPosition)

    await page.evaluate(() => (window as any).switchChat())
    await expect.poll(gap).toBeLessThan(2)
    await page.evaluate(() => (window as any).switchChat())
    await expect.poll(top).toBe(readingPosition)

    await pane.hover()
    await page.mouse.wheel(0, 1400)
    await expect.poll(gap).toBeLessThan(2)
    const latestPosition = await top()
    await page.evaluate(() => { (window as any).delayImage(); (window as any).switchChat() })
    const imageCard = pane.getByRole('button', { name: '预览 长图.png' })
    await imageCard.waitFor({ state: 'detached', timeout: 3000 })
    await expect.poll(gap).toBeLessThan(2)
    await page.evaluate(() => (window as any).switchChat())
    await imageCard.waitFor({ timeout: 3000 })
    await expect.poll(top).toBe(latestPosition)
    await page.evaluate(() => (window as any).finishImage())
    await pane.getByRole('img', { name: '长图.png' }).evaluate((image: HTMLImageElement) => image.decode())
    expect(await top()).toBe(latestPosition)
    await expect.poll(gap).toBeLessThan(2)
  } finally { await browser.close() }
}, 15000)
