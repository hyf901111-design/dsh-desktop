import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import type { MessagingAttachment, MessagingMessage } from '../src/shared/messaging'
import { messageActions } from '../src/preload/messaging/conversation'
import { summary } from '../src/preload/messaging/components'

const attachment = { id: 'file', mime: 'application/pdf', name: '评审附件.pdf', size: 2048 }
const createdAt = Date.UTC(2026, 11, 6, 2, 30)
const forwarded: MessagingMessage = {
  id: 'forwarded', senderId: 'lin', senderName: '林知夏', conversationId: 'direct:lin',
  text: '兼容客户端备用文本', mentions: [], attachments: [attachment], createdAt, status: 'sent',
  forwarded: {
    title: '设计评审的聊天记录',
    messages: [
      { senderName: '陈予安', text: '第一条\n第二行', createdAt, attachmentIds: [] },
      { senderName: '林知夏', text: '', createdAt: createdAt + 1, attachmentIds: [attachment.id] },
      { senderName: '陈予安', text: '<b>这也是原文</b>', createdAt: createdAt + 2, attachmentIds: [] },
      { senderName: '林知夏', text: '第四条正文\n' + '评审明细\n'.repeat(25), createdAt: createdAt + 3, attachmentIds: [] },
    ],
  },
}
const nested: MessagingMessage = {
  ...forwarded, id: 'nested', createdAt: createdAt + 5000,
  forwarded: { title: '迭代同步的聊天记录', messages: [
    { senderName: '林知夏', text: '这是外层的一条消息', createdAt, attachmentIds: [] },
    { senderName: '陈予安', text: '[聊天记录] 设计评审的聊天记录', createdAt: createdAt + 1, attachmentIds: [attachment.id] },
  ] },
  forwardedChildren: [{ index: 1, forwarded: forwarded.forwarded! }],
}

it('shows the structured title and offers multi-select through both message menus', () => {
  expect(summary(forwarded)).toBe('设计评审的聊天记录')
  for (const menu of ['context', 'more'] as const) {
    expect(messageActions(forwarded, menu, true, 'self').filter(item => item.action === 'select'))
      .toMatchObject([{ label: '多选' }])
  }
})

it('opens forwarded records from a compact message card and previews their original attachments', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
      import React, {useState} from 'react'
      import {createRoot} from 'react-dom/client'
      import {ConversationFiles, Messages} from './src/preload/messaging/conversation'
      import css from './src/preload/messaging/workspace.css'
      const style = document.createElement('style')
      style.textContent = css
      document.head.append(style)
      const message = ${JSON.stringify(forwarded)}
      const messages = [message, ${JSON.stringify(nested)}]
      const load = async () => ({ attachment: message.attachments[0], bytes: null })
      const preview = file => { window.previewedAttachment = file }
      function Fixture() {
        const [files, setFiles] = useState(false)
        return <main className="im-workspace" style={{ inset: 0 }}>
          <button type="button" onClick={() => setFiles(true)}>文件</button>
          <div className="im-conversation-content" style={{ height: 'calc(100% - 32px)' }}>
            {files
              ? <ConversationFiles messages={messages} load={load} preview={preview} save={() => {}} earlier={() => {}} canLoadEarlier={false} />
              : <Messages messages={messages} accountId="self" conversationId={message.conversationId}
                group={false} people={[]} directory={null} active canSend canLoadEarlier={false} loadingEarlier={false}
                toggleMessage={() => {}} load={load} preview={preview} menu={() => {}} perform={() => {}} earlier={() => {}}
                locateReply={async () => false} />}
          </div>
        </main>
      }
      createRoot(document.getElementById('root')).render(<Fixture />)
    ` },
    bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.css': 'text' },
  })
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 460 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    await page.setContent('<!doctype html><div id="root"></div>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const row = page.locator('[data-message-id=forwarded]')
    await row.waitFor()
    expect(await row.textContent()).not.toContain('兼容客户端备用文本')
    expect(await row.getByRole('button', { name: '预览 评审附件.pdf' }).count()).toBe(0)

    const card = row.getByRole('button', { name: /设计评审的聊天记录.*4 条消息.*查看记录/ })
    await card.waitFor()
    const footerInsets = await card.evaluate((node: HTMLElement) => {
      const outer = node.getBoundingClientRect()
      const footer = node.querySelector('.im-forwarded-card-footer')!.getBoundingClientRect()
      return [footer.left - outer.left, outer.right - footer.right]
    })
    expect(footerInsets).toEqual([13, 13])
    expect(await card.textContent()).toContain('评审附件.pdf')
    expect(await card.textContent()).not.toContain('第四条正文')
    const modal = page.getByRole('dialog', { name: '设计评审的聊天记录' })
    await card.press('Enter')
    await modal.waitFor()
    expect(await modal.getByText('第一条 第二行', { exact: true }).count()).toBe(1)
    expect(await modal.getByText('<b>这也是原文</b>', { exact: true }).count()).toBe(1)
    expect(await modal.locator('time').first().getAttribute('datetime')).toBe(new Date(createdAt).toISOString())
    expect(await modal.locator('ol').evaluate((node: HTMLElement) => node.scrollHeight > node.clientHeight)).toBe(true)
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'detached' })
    expect(await card.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)

    await card.click()
    await modal.getByRole('button', { name: '预览 评审附件.pdf' }).click()
    await modal.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => Reflect.get(window, 'previewedAttachment') as MessagingAttachment)).toEqual(attachment)

    const outerCard = page.locator('[data-message-id=nested]').getByRole('button', { name: /迭代同步的聊天记录/ })
    await outerCard.click()
    const outer = page.getByRole('dialog', { name: '迭代同步的聊天记录' })
    await outer.waitFor()
    expect(await outer.locator('.im-forwarded-text').allTextContents()).toEqual(['这是外层的一条消息'])
    expect(await outer.getByRole('button', { name: '预览 评审附件.pdf' }).count()).toBe(0)
    const innerCard = outer.getByRole('button', { name: /设计评审的聊天记录.*4 条消息.*查看记录/ })
    await innerCard.press('Enter')
    await modal.waitFor()
    expect(await modal.getByText('第一条 第二行', { exact: true }).count()).toBe(1)
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'detached' })
    expect(await innerCard.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    await innerCard.click()
    await modal.getByRole('button', { name: '预览 评审附件.pdf' }).click()
    await outer.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => Reflect.get(window, 'previewedAttachment') as MessagingAttachment)).toEqual(attachment)
    await page.getByRole('button', { name: '文件', exact: true }).click()
    expect(await page.getByRole('region', { name: '会话文件' }).getByRole('button', { name: '预览 评审附件.pdf' }).count()).toBeGreaterThanOrEqual(1)
  } finally { await browser.close() }
}, 20000)
