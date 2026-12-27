import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('plays group videos inline and retries after an unavailable attachment without opening a tab', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    const video = { id: 'clip', name: '灯塔.webm', mime: 'video/webm', size: 1000 }
    const retryClip = window.retryClip
    const pdf = { id: 'pdf', name: '说明.pdf', mime: 'application/pdf', size: 1000 }
    const message = { id: 'video-message', conversationId: 'group:qa', status: 'sent', senderId: 'agent',
      senderName: 'Persephone', text: '已生成以下文件。', createdAt: Date.now(), mentions: [], attachments: [video, retryClip, pdf] }
    const snapshot = { status: 'online', accountId: 'self', addedContactIds: [], unread: 0, refreshedAt: Date.now(),
      assistant: { id: 'athena:personal', name: 'Athena', character: 'athena' }, directory: null,
      conversations: [{ id: message.conversationId, title: '视频验收群', kind: 'group',
        memberIds: ['self', 'agent'], updatedAt: Date.now(), unread: 0 }] }
    window.reads = []
    mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath: () => '', copyText: async () => {},
      videoSource: async attachmentId => {
        window.reads.push(attachmentId)
        if (attachmentId === retryClip.id && window.reads.filter(id => id === retryClip.id).length === 1) return undefined
        return attachmentId === retryClip.id ? window.retryUrl : window.clipUrl
      },
      request: async ({ action, conversationId }) => {
        if (action === 'list-reactions') return { messages: [], recent: [] }
        if (action === 'thread') return { conversationId, messages: [message],
          draft: { conversationId, text: '', mentions: [], attachments: [] } }
        return snapshot
      },
    }).open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } })
    page.setDefaultTimeout(3500)
    await page.setContent('<style>body{display:flex;height:100vh}aside{width:245px}main{flex:1;position:relative}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside><main class="pI_x6G_centerCol"></main>')
    const retryName = await page.evaluate(async () => {
      async function record(mimeType: string) {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 32
        const context = canvas.getContext('2d')!
        const stream = canvas.captureStream(12)
        try {
          const recorder = new MediaRecorder(stream, { mimeType })
          const chunks: Blob[] = []
          recorder.ondataavailable = event => chunks.push(event.data)
          const stopped = new Promise<void>(resolve => { recorder.onstop = () => resolve() })
          recorder.start()
          for (let frame = 0; frame < 7; frame++) {
            context.fillStyle = frame % 2 ? 'white' : 'navy'
            context.fillRect(0, 0, 32, 32)
            await new Promise(resolve => setTimeout(resolve, 100))
          }
          recorder.stop()
          await stopped
          return new Uint8Array(await new Blob(chunks).arrayBuffer())
        } finally {
          stream.getTracks().forEach(track => track.stop())
        }
      }
      const h264 = 'video/mp4;codecs=avc1.42001f'
      const format = MediaRecorder.isTypeSupported(h264) ? 'mp4' : 'webm'
      const [clipBytes, retryBytes] = await Promise.all([record('video/webm'), record(format === 'mp4' ? h264 : 'video/webm')])
      const name = `恢复播放.${format}`
      Reflect.set(window, 'clipUrl', URL.createObjectURL(new Blob([clipBytes], { type: 'video/webm' })))
      Reflect.set(window, 'retryUrl', URL.createObjectURL(new Blob([retryBytes], { type: `video/${format}` })))
      Reflect.set(window, 'retryClip', { id: 'retry-clip', name, mime: `video/${format}`, size: retryBytes.length })
      return name
    })
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.getByRole('button', { name: '视频验收群', exact: true }).click()
    const bubble = page.locator('[data-message-id="video-message"]')
    const play = bubble.getByRole('button', { name: '播放 灯塔.webm' })
    await play.waitFor()
    expect(await page.evaluate(() => Reflect.get(window, 'reads'))).toEqual([])
    await play.click()
    const video = bubble.locator('video[controls][playsinline][aria-label="灯塔.webm"]')
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0)
    expect(await page.evaluate(() => Reflect.get(window, 'reads'))).toEqual(['clip'])
    expect(await page.getByRole('tab', { name: '聊天', exact: true }).getAttribute('aria-selected')).toBe('true')
    await bubble.getByRole('button', { name: '预览 说明.pdf' }).waitFor()
    const retryCard = bubble.locator('[data-attachment-id="retry-clip"]')
    await retryCard.getByRole('button', { name: `播放 ${retryName}` }).click()
    await retryCard.getByText('视频暂时无法播放').waitFor()
    await retryCard.getByRole('button', { name: `重试播放 ${retryName}` }).click()
    const retried = retryCard.locator('video[controls][playsinline]')
    await expect.poll(() => retried.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0)
    expect(await page.evaluate(() => Reflect.get(window, 'reads'))).toEqual(['clip', 'retry-clip', 'retry-clip'])
    expect(await page.getByRole('tab', { name: '聊天', exact: true }).getAttribute('aria-selected')).toBe('true')
    await page.getByRole('tab', { name: '文件', exact: true }).click()
    await video.waitFor({ state: 'detached' })
  } finally {
    await browser.close()
  }
}, 15000)

it('previews private directory results before sending them back to their original group', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    const agent = { id: 'athena:personal', name: 'Athena', character: 'athena' }
    const groupPrivateResult = { kind: 'directory', roomId: 'qa', roomName: '验收群', assistantId: 'agent', requestId: 'source',
      directory: { total: 26, counts: { directories: 26, files: 0, applications: 0 }, truncated: false,
        items: Array.from({length:26}, (_,index) => ({name: '文件夹 ' + (index+1), type: 'directory'})) } }
    const message = { id: 'result', conversationId: agent.id, status: 'sent', senderId: agent.id, senderName: agent.name,
      text: '本机目录清单已就绪。', createdAt: Date.now(), mentions: [], attachments: [], groupPrivateResult }
    const snapshot = { status: 'online', accountId: 'self', addedContactIds: [], unread: 0, refreshedAt: Date.now(),
      assistant: agent, directory: null, conversations: [{ id: agent.id, title: agent.name, kind: 'direct',
        memberIds: ['self',agent.id], updatedAt: Date.now(), unread: 0, lastMessage: message }] }
    window.shares = []
    mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath: () => '', copyText: async () => {},
      request: async request => {
        if (request.action === 'share-group-result') { window.shares.push(request); return { status: 'queued' } }
        if (request.action === 'view-group-result') return message
        if (request.action === 'list-reactions') return { messages: [], recent: [] }
        if (request.action === 'thread') return { conversationId: agent.id, messages: [message],
          draft: { conversationId: agent.id, text: '', mentions: [], attachments: [] } }
        return snapshot
      },
    }).open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 600 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    await page.setContent('<style>body{display:flex;height:100vh}aside{width:245px}main{flex:1;position:relative}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside><main class="pI_x6G_centerCol"></main>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.getByRole('button', { name: 'Athena', exact: true }).click()
    await page.getByRole('list', { name: '目录摘要' }).getByText('文件夹 1', { exact: true }).waitFor()
    await page.getByRole('button', { name: '查看完整清单' }).click()
    const preview = page.getByRole('dialog', { name: '本机目录清单' })
    await preview.getByText(/验收群/).waitFor()
    expect(await preview.getByText('文件夹 26', { exact: true }).count()).toBe(0)
    await preview.getByRole('button', { name: '下一页' }).click()
    await preview.getByText('文件夹 26', { exact: true }).waitFor()
    expect(await page.evaluate(() => Reflect.get(window, 'shares'))).toEqual([])
    await preview.getByRole('button', { name: '分享到原群…' }).click()
    expect(await page.evaluate(() => Reflect.get(window, 'shares'))).toEqual([])
    await preview.getByRole('button', { name: '确认分享' }).click()
    await preview.waitFor({ state: 'hidden' })
    expect(await page.evaluate(() => Reflect.get(window, 'shares'))).toEqual([
      { action: 'share-group-result', accountId: 'self', messageId: 'result' }
    ])
  } finally {
    await browser.close()
  }
}, 15000)

it('loads the chat switcher outside Chat when the account is restored or changes', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    let accountId = null
    window.publishAccount = id => {
      accountId = id
      window.dispatchEvent(new CustomEvent('sherlock:account-state', { detail: { accountId: id } }))
    }
    window.actions = []
    mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath: () => '', copyText: async () => {},
      request: async ({ action }) => {
        window.actions.push(action)
        if (action === 'set-visible-thread') return { ok: true }
        const title = accountId === 'first' ? '看板协作群' : '第二个账号的会话'
        return { accountId, status: accountId ? 'online' : 'signed-out', directory: null, addedContactIds: [],
          unread: 0, refreshedAt: Date.now(), conversations: accountId ? [{
            id: 'group:' + accountId, kind: 'group', title, unread: 0, memberIds: [accountId], updatedAt: Date.now()
          }] : [] }
      },
    })
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(2500)
    await page.setContent(`<aside data-dsh-sidebar-root data-dsh-sidebar-wide="false">
      <button data-messaging-entry>聊天</button><div data-srb-navigation-scroll></div>
      </aside><main class="pI_x6G_centerCol"><article data-odyssey-page="research">研究看板</article></main>`)
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.getByRole('button', { name: '聊天' }).press('ArrowDown')
    const panel = page.getByRole('navigation', { name: '切换聊天会话' })
    await panel.getByText('登录后使用聊天').waitFor()

    const publish = (id: string | null) => page.evaluate((value: string | null) => Reflect.get(window, 'publishAccount')(value), id)
    await publish('first')
    const original = panel.getByRole('button', { name: '看板协作群' })
    await original.locator('strong').waitFor()
    await publish('second')
    await panel.getByRole('button', { name: '第二个账号的会话' }).waitFor()
    expect(await original.count()).toBe(0)
    await publish(null)
    await panel.getByText('登录后使用聊天').waitFor()
    expect(await page.getByText('研究看板', { exact: true }).isVisible()).toBe(true)
    expect(await page.locator('.im-workspace').isVisible()).toBe(false)
    expect(await page.evaluate(() => Reflect.get(window, 'actions'))).not.toContain('refresh')
  } finally {
    await browser.close()
  }
}, 15000)

it('offers separate deletion actions for assistant conversations, contacts, and settings', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    import { MESSAGING_ATHENA } from './src/shared/messaging'
    const child = { id: 'athena:12345678-1234-4234-8234-123456789abc', name: 'Apollo', character: 'apollo' }
    const main = { id: MESSAGING_ATHENA, name: 'Athena', character: 'athena' }
    let subAssistants = [child]
    const localHistory = new Map([main, child].map(agent => [agent.id, {
      id: agent.id + '-old', conversationId: agent.id, status: 'sent', senderId: agent.id, senderName: agent.name,
      text: '此前的回复', createdAt: Date.now(), mentions: [], attachments: []
    }]))
    const snapshot = () => ({
      status: 'online', accountId: 'self', addedContactIds: [], unread: 0, refreshedAt: Date.now(),
      assistant: main, subAssistants, directory: null,
      conversations: [main, ...subAssistants].map(agent => ({
        id: agent.id, title: agent.name, kind: 'direct', memberIds: ['self', agent.id],
        updatedAt: Date.now(), unread: 0, lastMessage: localHistory.get(agent.id)
      }))
    })
    const memories = new Map()
    window.deletionActions = []
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath: () => '', copyText: async () => {},
      request: async ({ action, conversationId, assistantId, command }) => {
        if (action === 'remove-conversation') localHistory.delete(conversationId)
        if (action === 'remove-assistant') subAssistants = subAssistants.filter(agent => agent.id !== assistantId)
        if (action.startsWith('remove-')) window.deletionActions.push(action)
        if (action === 'athena-profile') return { ...(assistantId === child.id ? child : main), persona: '' }
        if (action === 'athena-memory') {
          const current = memories.get(assistantId) ?? { enabled: true, hash: 'empty', content: '# 记忆', rows: [] }
          if (command.type === 'document-save') {
            if (command.expectedHash !== current.hash) throw new Error('文档已更新')
            memories.set(assistantId, { ...current, hash: 'written', content: command.content,
              rows: [{ id: 'report', title: '汇报方式', content: command.content, kind: 'preference', lastConfirmedAt: Date.now() }] })
          }
          if (command.type === 'settings') memories.set(assistantId, { ...current, enabled: command.use })
          return memories.get(assistantId) ?? current
        }
        if (action === 'athena-models' || action === 'athena-knowledge-folders') return []
        if (action === 'list-reactions') return { messages: [], recent: [] }
        if (action === 'thread') return { conversationId, messages: [localHistory.get(conversationId)].filter(Boolean),
          draft: { conversationId, text: '', mentions: [], attachments: [] } }
        return snapshot()
      },
    })
    app.open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 525 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    await page.setContent('<style>body{display:flex;height:100vh}aside{width:245px}main{flex:1;position:relative}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside><main class="pI_x6G_centerCol"></main>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    for (const name of ['Apollo', 'Athena']) {
      const row = page.getByRole('button', { name, exact: true })
      await row.click({ button: 'right' })
      const menu = page.getByRole('menu', { name: `${name}会话操作` })
      expect(await menu.getByRole('menuitem').allTextContents()).toEqual(['删除会话'])
      await menu.getByRole('menuitem', { name: '删除会话' }).click()
      const dialog = page.getByRole('dialog', { name: '删除会话' })
      await dialog.getByText(/智能体及其设置会保留/).waitFor()
      await dialog.getByRole('button', { name: '确认删除' }).click()
      await row.waitFor({ state: 'detached' })
    }
    await page.getByRole('tab', { name: '联系人' }).click()
    const child = page.getByRole('button', { name: 'Apollo 子智能体' })
    await child.press('Shift+F10')
    const menu = page.getByRole('menu', { name: 'Apollo智能体操作' })
    expect(await menu.getByRole('menuitem').allTextContents()).toEqual(['删除智能体'])
    await menu.getByRole('menuitem', { name: '删除智能体' }).click()
    const removeDialog = page.getByRole('dialog', { name: '删除智能体' })
    await removeDialog.getByRole('button', { name: '取消' }).click()
    await child.click()
    await page.getByRole('textbox', { name: /输入消息/ }).waitFor()
    expect(await page.getByText('此前的回复', { exact: true }).count()).toBe(0)
    const settings = page.getByRole('dialog', { name: '助手设置', exact: true })
    await page.getByRole('button', { name: 'Athena 主智能体' }).hover()
    await page.getByRole('button', { name: '助手设置', exact: true }).click()
    await settings.getByRole('textbox', { name: '助手名称' }).waitFor()
    expect(await settings.getByRole('button', { name: '删除智能体' }).count()).toBe(0)
    await settings.getByRole('button', { name: '关闭', exact: true }).click()
    await settings.waitFor({ state: 'detached' })

    await child.hover()
    await page.getByRole('button', { name: 'Apollo 的助手设置' }).click()
    const name = settings.getByRole('textbox', { name: '助手名称' })
    await name.fill('未保存的名字')
    const memoryEntry = settings.getByRole('button', { name: '查看与编辑记忆' })
    expect((await settings.getByRole('combobox', { name: '知识库' }).boundingBox())!.x)
      .toBeLessThan((await memoryEntry.boundingBox())!.x)
    await memoryEntry.click()
    const memory = page.getByRole('dialog', { name: '智能体记忆' })
    await memory.getByText('还没有记忆。').waitFor()
    await memory.getByRole('button', { name: '编辑', exact: true }).click()
    await memory.getByRole('textbox', { name: '记忆内容' }).fill('汇报先写结论。')
    await memory.getByRole('button', { name: '保存记忆' }).click()
    await memory.getByText('汇报先写结论。', { exact: true }).waitFor()
    const memorySearch = memory.getByRole('searchbox', { name: '搜索记忆' })
    await memorySearch.fill('别的话题')
    await memory.getByText('没有匹配的记忆。').waitFor()
    await memorySearch.fill('汇报 偏好')
    await memory.getByText('汇报先写结论。', { exact: true }).waitFor()
    const memorySwitch = memory.getByRole('switch', { name: '使用记忆' })
    const thumbInsets = () => memorySwitch.evaluate((button: HTMLButtonElement) => {
      const thumb = getComputedStyle(button, '::after')
      const width = button.getBoundingClientRect().width
      const left = parseFloat(thumb.left)
      return { position: thumb.position, top: parseFloat(thumb.top), left, right: width - left - parseFloat(thumb.width) }
    })
    expect(await thumbInsets()).toEqual({ position: 'absolute', top: 3, left: 17, right: 3 })
    await memorySwitch.click()
    await memory.getByRole('switch', { name: '使用记忆', checked: false }).waitFor()
    expect(await thumbInsets()).toEqual({ position: 'absolute', top: 3, left: 3, right: 17 })
    await memory.getByRole('button', { name: '返回设置' }).click()
    await memoryEntry.click()
    await memory.getByRole('switch', { name: '使用记忆', checked: false }).waitFor()
    await memorySwitch.press('Space')
    await memory.getByRole('switch', { name: '使用记忆', checked: true }).waitFor()
    expect(await thumbInsets()).toEqual({ position: 'absolute', top: 3, left: 17, right: 3 })
    await memory.getByRole('button', { name: '返回设置' }).click()
    expect(await name.inputValue()).toBe('未保存的名字')
    const remove = settings.getByRole('button', { name: '删除智能体' })
    const cancel = settings.getByRole('button', { name: '取消', exact: true })
    expect((await remove.boundingBox())!.x).toBeLessThan((await cancel.boundingBox())!.x)
    await remove.click()
    await removeDialog.getByRole('button', { name: '取消' }).click()
    expect(await name.inputValue()).toBe('未保存的名字')
    await remove.click()
    await removeDialog.getByRole('button', { name: '确认删除' }).click()
    await settings.waitFor({ state: 'detached' })
    await child.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => Reflect.get(window, 'deletionActions')))
      .toEqual(['remove-conversation', 'remove-conversation', 'remove-assistant'])
  } finally {
    await browser.close()
  }
}, 15000)

it('keeps the signed-out messaging login hover neutral in both themes and opens account sign-in', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    window.addEventListener('sherlock:account-open', () => { window.signInRequested = true })
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      request: async () => ({ status: 'signed-out', accountId: null, conversations: [],
        directory: null, addedContactIds: [], unread: 0, refreshedAt: null }),
      filePath: () => '', copyText: async () => {},
    })
    app.open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    await page.setContent('<main class="pI_x6G_centerCol" style="height:100vh"></main>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const workspace = page.locator('.im-workspace')
    const login = workspace.getByRole('button', { name: '登录', exact: true })
    await login.waitFor()
    const background = () => login.evaluate((node: HTMLElement) => getComputedStyle(node).backgroundColor)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value: string) => { document.documentElement.dataset.odysseyTheme = value }, theme)
      await expect.poll(() => workspace.getAttribute('data-dark')).toBe(String(theme === 'dark'))
      await page.mouse.move(0, 0)
      const resting = await background()
      const neutralHover = await login.evaluate((node: HTMLElement) => {
        const probe = document.createElement('span')
        probe.style.backgroundColor = 'color-mix(in srgb, var(--im-ink) 88%, var(--im-panel))'
        node.append(probe)
        const color = getComputedStyle(probe).backgroundColor
        probe.remove()
        return color
      })
      await login.hover()
      await expect.poll(background).toBe(neutralHover)
      expect(neutralHover).not.toBe(resting)
    }
    await login.click()
    expect(await page.evaluate(() => (window as Window & { signInRequested?: boolean }).signInRequested)).toBe(true)
  } finally {
    await browser.close()
  }
}, 15000)

it('jumps to a quoted message, loads earlier pages when needed and handles a missing target', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {mountMessagingWorkspace} from './src/preload/messaging/workspace'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    const now = Date.now()
    const id = 'direct:lin'
    const messages = Array.from({length:202}, (_, index) => ({id:'message-'+index, conversationId:id, recipientId:'self',
      senderId:'lin', senderName:'林知夏', status:'sent', text:'历史消息 '+index, createdAt:now+index*1000, attachments:[], mentions:[]}))
    messages[199].replyTo = 'missing'
    messages[200].replyTo = 'message-180'
    messages[201].replyTo = 'message-0'
    window.checkedTargets = []
    window.earlierPages = []
    const otherId = 'direct:zhou'
    const otherThread = new Promise(resolve => window.finishOtherThread = () => resolve({
      conversationId:otherId, messages:[], draft:{conversationId:otherId,text:'',mentions:[],attachments:[]}
    }))
    const snapshot = {accountId:'self', status:'online', addedContactIds:[], unread:0, refreshedAt:now,
      conversations:[{id, title:'林知夏', kind:'direct', memberIds:['self','lin'], lastMessage:messages.at(-1), updatedAt:now, unread:0},
        {id:otherId, title:'周宁', kind:'direct', memberIds:['self','zhou'], updatedAt:now, unread:0}],
      directory:{self:{id:'self',name:'自己'},organization:{id:'org',name:'测试组织'},contacts:[{id:'lin',name:'林知夏'},{id:'zhou',name:'周宁'}],rooms:[]}}
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath:()=>'', copyText:async()=>{}, request:async command=>{
        if (command.action==='set-visible-thread') return {ok:true}
        if (command.action==='snapshot' || command.action==='refresh' || command.action==='mark-read') return snapshot
        if (command.action==='has-message') {
          window.checkedTargets.push(command.messageId)
          return {exists:command.messageId==='message-0'}
        }
        if (command.action==='thread') {
          if (command.conversationId===otherId) return otherThread
          if (command.before) window.earlierPages.push(command.before.id)
          const end = command.before ? messages.findIndex(message=>message.id===command.before.id) : messages.length
          return {conversationId:id, messages:messages.slice(Math.max(0,end-100),end), draft:{conversationId:id,text:'',mentions:[],attachments:[]}}
        }
        throw Error('Unexpected IPC '+command.action)
      }
    })
    app.open()
  ` }, bundle:true, format:'iife', write:false, loader:{'.png':'dataurl','.webp':'dataurl','.css':'text','.svg':'dataurl'} })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport:{width:900,height:525}, reducedMotion:'reduce' })
    await page.setContent('<style>body{margin:0;display:flex;height:100vh}aside{width:245px}.pI_x6G_centerCol{flex:1;position:relative}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside><main class="pI_x6G_centerCol" data-pane="conversation"></main>')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    await page.getByRole('button',{name:'林知夏',exact:true}).click()
    const row = (index: number) => page.locator(`[data-message-id="message-${index}"]`)
    const quote = (index: number) => row(index).getByRole('button',{name:/定位引用消息/})
    const assertTarget = async (index: number) => {
      const target = row(index)
      await expect.poll(() => target.getAttribute('data-reply-highlight')).toBe('true')
      expect(await target.evaluate((node: HTMLElement) => {
        const row = node.getBoundingClientRect()
        const port = node.closest('.im-messages-scroller')!.getBoundingClientRect()
        return document.activeElement === node && row.top >= port.top && row.bottom <= port.bottom
      })).toBe(true)
    }
    await quote(200).press('Enter')
    await assertTarget(180)
    expect(await page.evaluate(() => Reflect.get(window,'earlierPages'))).toEqual([])
    await quote(199).click()
    await page.getByText('这条引用消息已不在本机记录中。',{exact:true}).waitFor()
    expect(await page.evaluate(() => Reflect.get(window,'earlierPages'))).toEqual([])
    await quote(201).click()
    await assertTarget(0)
    expect(await page.evaluate(() => Reflect.get(window,'checkedTargets'))).toEqual(['missing','message-0'])
    expect(await page.evaluate(() => Reflect.get(window,'earlierPages'))).toEqual(['message-102','message-2'])
    expect(await row(100).count()).toBe(1)

    const scroller = page.getByRole('region', { name:'消息记录' })
    await scroller.hover()
    await page.mouse.wheel(0, 150)
    await expect.poll(() => scroller.evaluate((node: HTMLElement) => node.scrollTop)).toBeGreaterThan(100)
    const offsetOf = (index: number) => row(index).evaluate((node: HTMLElement) =>
      node.getBoundingClientRect().top - node.closest('.im-messages-scroller')!.getBoundingClientRect().top)
    const offset = await offsetOf(8)
    await page.getByRole('button',{name:'周宁',exact:true}).click()
    await row(8).waitFor({ state:'detached' })
    await expect.poll(() => scroller.getAttribute('aria-busy')).toBe('true')
    expect(await scroller.getByText('发一条消息，开始沟通').count()).toBe(0)
    await page.evaluate(() => (window as any).finishOtherThread())
    await scroller.getByText('发一条消息，开始沟通').waitFor()
    await page.getByRole('button',{name:'林知夏',exact:true}).click()
    await expect.poll(() => offsetOf(8)).toBeCloseTo(offset, 0)
    expect(await page.evaluate(() => Reflect.get(window,'earlierPages'))).toEqual(['message-102','message-2'])
  } finally {
    await browser.close()
  }
}, 20000)

it('lets an account without an organization add a personal contact from the frosted plus menu', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {mountMessagingWorkspace} from './src/preload/messaging/workspace'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    const contact = {id:'li',name:'李安'}
    let added = false
    const snapshot = () => ({accountId:'self', status:'organization-required', addedContactIds:[], unread:0, conversations:[],
      directory:{self:{id:'self',name:'我'}, organization:null, contacts:[], rooms:[], personalContacts:added?[contact]:[]}})
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath:()=>'', copyText:async()=>{}, request:async command=>{
        if (['snapshot','refresh'].includes(command.action)) return snapshot()
        if (command.action==='set-visible-thread') return {ok:true}
        if (command.action==='add-contact' && command.publicId==='0000000002' && command.contactId==='li') added=true
        if (['lookup-contact','add-contact'].includes(command.action)) return {contact, external:false, added}
        throw Error('Unexpected IPC '+command.action)
      }
    })
    app.open()
  ` }, bundle:true, format:'iife', write:false, loader:{'.png':'dataurl','.webp':'dataurl','.css':'text','.svg':'dataurl'} })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1020, height: 600 } })
    await page.setContent('<style>body{margin:0;display:flex;height:100vh}aside{width:220px}.pI_x6G_centerCol{flex:1;position:relative}</style>' +
      '<aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside>' +
      '<main class="pI_x6G_centerCol" data-pane="conversation"></main>')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    await page.getByText('可通过左侧加号添加联系人。加入组织后可发起会话。').waitFor()
    await page.getByRole('button',{name:'会话操作'}).click()
    const menu = page.getByRole('menu',{name:'会话操作'})
    await menu.waitFor()
    expect(await menu.evaluate((node: HTMLElement) => ({ topLayer: node.matches(':popover-open'),
      backdrop: getComputedStyle(node).backdropFilter }))).toEqual({ topLayer:true, backdrop:'blur(24px)' })
    expect(await menu.getByRole('menuitem',{name:'创建群组'}).isDisabled()).toBe(true)
    await menu.getByRole('menuitem',{name:'添加联系人'}).click()
    const dialog = page.getByRole('dialog',{name:'添加联系人'})
    const id = dialog.getByRole('textbox',{name:'用户 ID'})
    await id.fill('0000000002')
    await dialog.getByRole('button',{name:'查找',exact:true}).click()
    await dialog.getByText('李安',{exact:true}).waitFor()
    await dialog.getByRole('button',{name:'添加',exact:true}).click()
    await page.getByRole('region',{name:'已添加联系人'}).getByRole('button',{name:'李安'}).waitFor()
  } finally {
    await browser.close()
  }
}, 15000)

it('lets a group member invite contacts and their own assistant and shows the joins in the timeline', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    import { MESSAGING_ATHENA } from './src/shared/messaging'

    const id = 'group:existing'
    const now = Date.now()
    const owner = { id: 'owner', name: '群主沈诺' }
    const contact = { id: 'contact', name: '周宁' }
    const guest = { id: 'guest', name: '林远' }
    const assistant = { id: 'athena:12345678-1234-4234-8234-123456789abc', name: 'Apollo', character: 'apollo' }
    const main = { id: MESSAGING_ATHENA, name: 'Athena', character: 'athena' }
    const twin = { id: 'assistant-22222222-2222-4222-8222-222222222222',
      profileId: MESSAGING_ATHENA, ownerId: contact.id, name: '周宁的数字分身', character: 'athena' }
    const room = { id: 'existing', name: '已有群聊', ownerId: 'owner', memberIds: ['self', 'owner', contact.id], assistants: [twin] }
    const message = { id: 'prior', senderId: owner.id, senderName: owner.name, conversationId: id, roomId: room.id,
      createdAt: now, status: 'sent', text: '邀请前的消息', mentions: [], attachments: [] }
    const messages = [message, { ...message, id: 'reply', senderId: twin.id, senderName: twin.name, createdAt: now + 15, text: '分身回复' }]
    const joinNotices = []
    const snapshot = () => ({ status: 'online', accountId: 'self', assistant: main, subAssistants: [assistant],
      directory: { self: { id: 'self', name: '我' }, organization: { id: 'org', name: '组织' }, contacts: [owner, contact, guest], rooms: [room] },
      conversations: [{ id, kind: 'group', title: room.name, memberIds: room.memberIds, updatedAt: now, unread: 0, lastMessage: messages.at(-1) },
        { id: MESSAGING_ATHENA, kind: 'direct', title: main.name, memberIds: ['self'], updatedAt: 0, unread: 0 }],
      addedContactIds: [], unread: 0, refreshedAt: now })
    window.groupInvites = []
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath: () => '', copyText: async () => {},
      request: async ({ action, conversationId, change }) => {
        if (action === 'manage-group') {
          window.groupInvites.push(change)
          const seat = { id: 'assistant-98765432-1111-4111-8111-0123456789ab',
            profileId: assistant.id, ownerId: 'self', name: '我的Apollo', character: assistant.character }
          room.memberIds = [...room.memberIds, ...change.memberIds]
          room.assistants = [twin, seat]
          joinNotices.push({ id: 'invite-2', createdAt: now + 20, people: [
            guest,
            { id: seat.id, name: seat.name, assistantCharacter: seat.character }
          ] })
          return room
        }
        if (action === 'list-reactions') return { messages: [], recent: [] }
        if (action === 'thread') return { conversationId, messages, joinNotice: [owner], joinNotices,
          draft: { conversationId, text: '', mentions: [], attachments: [] } }
        return snapshot()
      }
    })
    window.addLaterMessage = () => {
      messages.push({ ...message, id: 'later', createdAt: now + 30, text: '邀请后的消息' })
      joinNotices.push({ id: 'removed', createdAt: now + 25, people: [joinNotices[1].people[1]], reason: 'removed' },
        { id: 'deleted', createdAt: now + 35, people: [{ id: 'assistant-98765432-1111-4111-8111-0123456789ac', name: '周宁的助手', assistantCharacter: 'athena' }], reason: 'deleted' })
      app.changed()
    }
    joinNotices.push({ id: 'invite-1', createdAt: now + 10, people: [contact,
      { id: twin.id, name: '周宁的Athena', assistantCharacter: twin.character }] })
    app.open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 750 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    await page.setContent('<style>body{display:flex;height:100vh}aside{width:245px}main{flex:1;position:relative}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside><main class="pI_x6G_centerCol"></main>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.getByRole('button', { name: '已有群聊', exact: true }).waitFor()
    const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    await page.evaluate((image: string) => {
      const avatar = document.createElement('span')
      avatar.append(Object.assign(document.createElement('img'), { src: image }))
      window.dispatchEvent(new CustomEvent('sherlock:account-state', { detail: { accountId: 'self', avatar } }))
    }, photo)
    await page.getByRole('button', { name: '已有群聊', exact: true }).click()
    const history = page.getByRole('region', { name: '消息记录' })
    const timeline = history.locator('.im-message-empty, .im-bubble')
    await expect.poll(() => timeline.allTextContents()).toEqual(['群主沈诺 加入群聊', '邀请前的消息', '周宁、周宁的数字分身 加入群聊', '分身回复'])
    const unframed = async (selector: string) => {
      const face = page.locator(selector + ' .im-digital-avatar')
      await face.waitFor()
      expect(await face.evaluate((node: HTMLElement) => {
        const css = getComputedStyle(node)
        const trigger = node.closest('.im-message-avatar')
        return css.backgroundColor === 'rgba(0, 0, 0, 0)' && css.borderRadius === '0px' && css.boxShadow === 'none' &&
          (!trigger || getComputedStyle(trigger).backgroundColor === 'rgba(0, 0, 0, 0)')
      })).toBe(true)
    }
    const reply = '[data-message-id="reply"] .im-message-avatar'
    await page.locator(reply).hover()
    await unframed(reply)
    await page.locator(reply).click()
    await unframed('.im-profile')
    await unframed(reply)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '群资料和成员' }).click()
    const details = page.getByRole('dialog', { name: '群资料' })
    await unframed('.im-member')
    expect(await details.locator('.im-avatar[data-self="true"] img').getAttribute('src')).toBe(photo)
    expect(await details.locator('.im-avatar[data-self="false"] img').count()).toBe(0)
    await details.getByRole('button', { name: '邀请成员' }).click()
    const invite = page.getByRole('dialog', { name: '邀请成员' })
    expect(await invite.getByRole('button', { name: '周宁', exact: true }).count()).toBe(0)
    await invite.getByRole('button', { name: '林远', exact: true }).click()
    await invite.getByRole('button', { name: 'Apollo', exact: true }).click()
    await invite.getByRole('button', { name: '确认邀请' }).click()
    await details.getByText('我的Apollo', { exact: true }).waitFor()
    await details.getByText('林远', { exact: true }).waitFor()
    expect(await page.evaluate(() => (window as any).groupInvites)).toEqual([
      { operation: 'invite', memberIds: ['guest'], assistantIds: ['athena:12345678-1234-4234-8234-123456789abc'] }
    ])
    await details.getByRole('button', { name: '邀请成员' }).click()
    expect(await invite.getByRole('button', { name: 'Apollo', exact: true }).count()).toBe(0)
    expect(await invite.getByRole('button', { name: '林远', exact: true }).count()).toBe(0)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '提及群成员' }).click()
    await page.locator('.im-mentions').getByRole('button', { name: '我的Apollo', exact: true }).waitFor()
    await unframed('.im-mentions')
    await page.evaluate(() => (window as any).addLaterMessage())
    await expect.poll(() => timeline.allTextContents()).toEqual([
      '群主沈诺 加入群聊', '邀请前的消息', '周宁、周宁的数字分身 加入群聊', '分身回复', '林远、我的Apollo 加入群聊',
      '我的Apollo 已被移出群聊', '邀请后的消息', '周宁的助手 已被删除，退出群聊'
    ])
  } finally { await browser.close() }
}, 20000)

it('uses the native sidebar and routes files and fixed AI chat to the shared right screen', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {mountMessagingWorkspace} from './src/preload/messaging/workspace'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    import {mountNavigationShortcuts} from './src/preload/navigation-shortcuts'
    import {mountSessionWorkspaceViewShortcuts} from './src/preload/workspace-view-shortcuts'
    import {mountWorkspaceTopbarStyles} from './src/preload/workspace-topbar'
    import {installKnowledgeSidebar} from './scripts/lib/knowledge-client.mjs'
    window.dshDesktop={knowledgeFilePreview:async()=>undefined}
    const writeClipboard = navigator.clipboard.write.bind(navigator.clipboard)
    Object.defineProperty(navigator.clipboard,'write',{value:async items=>{
      await writeClipboard(items)
      window.copiedImageSize=(await items[0].getType('image/png')).size
      window.copiedImageCount=(window.copiedImageCount || 0)+1
    }})
    const right=document.querySelector('#odyssey-right-workspace-panel')
    const tabs=new Map()
    const subscriptions=new Set()
    const state={panelOpen:false,splits:{id:'right',kind:'leaf',active:null,tabs:[]}}
    const sync=()=>{
      document.body.dataset.odysseyGlobalRightOpen=String(state.panelOpen)
      right.hidden=!state.panelOpen
      right.replaceChildren(...[...tabs.values()].map(tab=>{
        const button=document.createElement('button')
        button.textContent=tab.title
        button.dataset.tabType=tab.type
        button.dataset.tabPath=tab.path||''
        button.setAttribute('aria-pressed', String(tab.id===state.splits.active))
        button.onclick=()=>{state.splits.active=tab.id;sync()}
        return button
      }))
      state.splits.tabs=[...tabs.values()]
      for(const notify of subscriptions)notify()
    }
    installKnowledgeSidebar({document,service:{
      registerTab:()=>()=>{}, getSnapshot:()=>({state,sessionId:undefined}),
      subscribeState:callback=>{subscriptions.add(callback);return()=>subscriptions.delete(callback)},
      openTab:tab=>{tabs.set(tab.id,tab);state.splits.active=tab.id;sync()},
      closeTab:id=>{tabs.delete(id);if(state.splits.active===id)state.splits.active=[...tabs.keys()].at(-1)??null;sync()},
      activateTab:id=>{state.splits.active=id;sync()},
      setPanelState:next=>{state.panelOpen=next.open;sync()},
      getTab:()=>undefined,
    }})

    const now = Date.now()
    const file = { id:'11111111-2222-4333-8444-666666666666', name:'走查截图.png', size:1024, mime:'image/png' }
    const video = { id:'recording', name:'桌面录屏.webm', size:2048, mime:'video/webm' }
    const annotated = {...file,id:'11111111-2222-4333-8444-777777777777',name:'走查截图（已标注）.png'}
    const pdf = { id:'11111111-2222-4333-8444-555555555555', name:'体验走查清单.pdf', size:2000, mime:'application/pdf' }
    const group = 'group:team'
    const people = [{id:'lin',name:'林知夏'},{id:'chen',name:'陈予安'}]
    const conversations = [{id:group,kind:'group',title:'产品体验小组',memberIds:['self','lin','chen'],updatedAt:now,unread:1},
      {id:'direct:lin',kind:'direct',title:'林知夏',memberIds:['self','lin'],updatedAt:now-15000,unread:0}]
    const rooms = [{id:'team',name:'产品体验小组',ownerId:'lin',memberIds:['self','lin','chen']}]
    const messages = [
      {id:'older',senderId:'lin',senderName:'林知夏',roomId:'team',conversationId:group,text:'这是体验走查的文件和截图。',mentions:[],attachments:[pdf],createdAt:now-10000,status:'sent'},
      {id:'short',senderId:'self',senderName:'我',roomId:'team',conversationId:group,text:'好，清单整理完我发你。',mentions:[],attachments:[file],createdAt:now,status:'sent',recallUntil:now+60000},
    ]
    conversations[0].lastMessage = messages[1]
    messages.unshift({...messages[0],id:'long',text:'较长的消息应该达到可读宽度后自然换行。'.repeat(10),attachments:[],createdAt:now-12000})
    messages.push({...messages[1],id:'direct-message',conversationId:'direct:lin',text:'收到了，谢谢。',attachments:[]})
    const drafts = new Map()
    const addedContactIds = []
    const externalContact = {id:'zhou',name:'周宁'}
    const externalContacts = []
    let recordingPreview
    let refuseMergedForward = true
    window.calls = []
    const snapshot = () => ({ accountId:'self',status:'online',conversations,addedContactIds,recordingPreview,unread:conversations.reduce((n,item)=>n+item.unread,0),refreshedAt:now,
      directory:{self:{id:'self',name:'我'},organization:{id:'org',name:'易沟通验收组织'},contacts:people,externalContacts,rooms} })
    const draft = id => drafts.get(id) ?? {conversationId:id,attachments:[],text:'',mentions:[]}
    const host = new WorkspaceSurfaceHost(document)
    mountWorkspaceTopbarStyles(document)
    window.addEventListener('sherlock:account-state-request', () => window.dispatchEvent(new CustomEvent('sherlock:account-state', {
      detail: { accountId: 'self', username: 'local-tester', displayName: '我' },
    })))
    const app = mountMessagingWorkspace(document,host,{
      copyText: async text=> {window.copied=text},
      filePath:()=> '',
      request: async input => {
        window.calls.push(input)
        const id = input.conversationId
        switch(input.action) {
          case 'set-visible-thread': return {ok:true}
          case 'snapshot': case 'refresh': return snapshot()
          case 'lookup-contact': case 'add-contact': {
            const external = input.publicId === '1000100001'
            if (!external && input.publicId !== '0012345678') throw Error('找不到该用户，请核对用户 ID。')
            const contact = external ? externalContact : people[1]
            if (input.action === 'add-contact') {
              if (external && !externalContacts.length) externalContacts.push({ ...contact, added:true })
              if (!external && !addedContactIds.includes(contact.id)) addedContactIds.push(contact.id)
            }
            return { contact, external, added: external ? externalContacts.length > 0 : addedContactIds.includes(contact.id) }
          }
          case 'mark-read': {
            conversations.find(item=>item.id===id).unread = 0
            return snapshot()
          }
          case 'thread': return {conversationId:id,draft:draft(id),messages:messages.filter(message=>message.conversationId===id),
            joinNotice: id === 'group:qa-room' ? [externalContact, people.find(person=>person.id==='lin')] : undefined}
          case 'create-direct': {
            const contact=[...people,...externalContacts].find(p=>p.id===input.userId)
            const result={id:'direct:'+contact.id,kind:'direct',title:contact.name,memberIds:['self',contact.id],updatedAt:0,unread:0}
            conversations.push(result);return result
          }
          case 'create-group': {
            const room = {id:'qa-room',name:input.title,ownerId:'self',memberIds:['self',...input.userIds],
              externalMembers:externalContacts.filter(person=>input.userIds.includes(person.id))}
            const result = {id:'group:'+room.id,kind:'group',title:room.name,memberIds:room.memberIds,updatedAt:now,unread:0}
            rooms.push(room); conversations.push(result)
            return result
          }
          case 'manage-group': {
            const roomId = id.slice('group:'.length)
            const room = rooms.find(item=>item.id===roomId)
            const item = conversations.find(conversation=>conversation.id===id)
            const change = input.change
            if (change.operation==='leave') {
              rooms.splice(rooms.indexOf(room),1)
              item.readOnly=true
              return null
            }
            if (change.operation==='rename') room.name=item.title=change.name
            if (change.operation==='invite') room.memberIds=[...new Set([...room.memberIds,...change.memberIds])]
            if (change.operation==='remove') room.memberIds=room.memberIds.filter(person=>person!==change.memberId)
            item.memberIds=room.memberIds
            return room
          }
          case 'save-draft': drafts.set(id,{...draft(id),text:input.text,replyTo:input.replyTo,mentions:input.mentions});return draft(id)
          case 'capture-screenshot': drafts.set(id,{...draft(id),attachments:[file]});return draft(id)
          case 'capture-recording': drafts.set(id,{...draft(id),attachments:[video]});return draft(id)
          case 'show-recording-preview': return {ok:true}
          case 'attach-data': drafts.set(id,{...draft(id),attachments:input.files.map(entry=>({...file,name:entry.name}))});return draft(id)
          case 'remove-attachment': drafts.set(id,{...draft(id),attachments:draft(id).attachments.filter(entry=>entry.id!==input.attachmentId)});return draft(id)
          case 'save-attachment': case 'reveal-attachment': return {ok:true}
          case 'recall-message': {
            const index = messages.findIndex(message=>message.id===input.messageId)
            messages[index] = {...messages[index],text:'',attachments:[],mentions:[],replyTo:undefined,recalled:true}
            return snapshot()
          }
          case 'forward': {
            const original=messages.find(message=>message.id===input.messageId)
            const value={...original,id:'forwarded',conversationId:id,senderId:'self',senderName:'我'}
            messages.push(value);return value
          }
          case 'forward-many': {
            if (refuseMergedForward) {
              refuseMergedForward = false
              throw Error('暂时无法合并转发，请重试。')
            }
            const originals=messages.filter(message=>input.messageIds.includes(message.id))
            const value={id:'merged-forwarded',conversationId:id,senderId:'self',senderName:'我',
              text:'聊天记录 · 2 条消息',mentions:[],createdAt:now+10,status:'sent',
              attachments:originals.flatMap(message=>message.attachments),
              forwarded:{title:'产品体验小组',messages:originals.map(message=>({senderName:message.senderName,
                text:message.text,createdAt:message.createdAt,attachmentIds:message.attachments.map(file=>file.id)}))}}
            messages.push(value);return value
          }
          case 'forward-each': {
            const forwarded = messages.filter(message=>input.messageIds.includes(message.id)).map((message,index)=>({
              ...message,id:'separate-forward-'+index,conversationId:id,senderId:'self',senderName:'我',createdAt:now+20+index
            }))
            messages.push(...forwarded);return forwarded
          }
          case 'remove-messages': {
            for(let index=messages.length-1;index>=0;index--)
              if(messages[index].conversationId===id && input.messageIds.includes(messages[index].id))messages.splice(index,1)
            return snapshot()
          }
          case 'remove-conversation': {
            const index=conversations.findIndex(item=>item.id===id)
            if(index>=0)conversations.splice(index,1)
            for(let position=messages.length-1;position>=0;position--)
              if(messages[position].conversationId===id)messages.splice(position,1)
            drafts.delete(id)
            return snapshot()
          }
          case 'retry': {
            const message=messages.find(message=>message.id===input.messageId)
            message.status='sent';return message
          }
          case 'replace-draft-attachment': drafts.set(id,{...draft(id),attachments:[annotated]});return draft(id)
          case 'send': {
            const outgoing={id:messages.some(message=>message.id==='new')?'next':'new',senderId:'self',senderName:'我',
              conversationId:id,status:'sent',text:input.text,replyTo:input.replyTo,mentions:input.mentions,
              attachments:draft(id).attachments,createdAt:now+1,recallUntil:now+60000}
            messages.push(outgoing);drafts.delete(id);return outgoing
          }
          case 'preview-attachment': {
            return {attachment:file,bytes:new Uint8Array(await (await fetch('/fixture.png')).arrayBuffer())}
          }
          default: throw Error('Unexpected IPC '+input.action)
        }
      },
    })
    window.setRecordingPreview = available => {
      recordingPreview = available || undefined
      app.changed()
    }
    window.setLinDisplayName = name => {
      people[0] = { ...people[0], name }
      app.changed()
    }
    window.prepareAiDraft = () => {
      drafts.set(group,{...draft(group),text:'AI 已准备的本机草稿'})
      app.aiDraftReady(null,{conversationId:group})
    }
    window.receiveNewGroupMessage = () => {
      const first = {...messages[1],id:'qa-room-message',roomId:'qa-room',conversationId:'group:qa-room',
        senderId:'lin',senderName:'林知夏',text:'群组验收记录。',attachments:[]}
      messages.push(first,
        {...first,id:'qa-room-next',text:'连续发来的资料。',createdAt:now+5000,attachments:[file,annotated,pdf]},
        {...first,id:'qa-room-later',text:'稍后补充。',createdAt:now+66000})
      app.changed()
    }
    window.failMessage = () => {
      messages.push({...messages[0],id:'failed',senderId:'self',text:'需要重试的消息',status:'failed',attachments:[]})
      app.changed()
    }
    window.previewIncomingNotification = (count) => {
      conversations.find(item=>item.id==='direct:lin').unread=count
      app.changed()
    }
    window.openIncomingNotification = () => app.openConversation(undefined,{accountId:'self',conversationId:'direct:lin'})
    mountNavigationShortcuts(document,{read:()=>({side:['browser','research','spreadsheet'],top:['research','note','spreadsheet','messaging']}),save:()=>true,open:id=>id==='messaging'&&app.open()})
    mountSessionWorkspaceViewShortcuts(document,()=>host.closeAll(),id=>{
      if(id==='messaging')app.open()
      if(id==='new-chat')host.closeAll()
    })
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 840 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(6000)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://messaging.test' })
    const png = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 320; canvas.height = 180
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#d6e0ee'; ctx.fillRect(0, 0, 320, 180)
      ctx.fillStyle = '#edf2fa'; ctx.fillRect(12, 14, 296, 149)
      ctx.fillStyle = '#4b79b6'; ctx.fillRect(26, 35, 125, 14)
      ctx.fillStyle = '#a5b9d0'; ctx.fillRect(26, 65, 220, 9); ctx.fillRect(26, 87, 190, 9)
      return canvas.toDataURL().split(',')[1]!
    }), 'base64')
    await page.route('https://messaging.test/fixture.png', (route: any) => route.fulfill({ contentType: 'image/png', body: png }))
    await page.route('https://messaging.test/', (route: any) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
      <!doctype html><title>易沟通验收</title><link rel="icon" href="data:,">
      <style>body{margin:0;background:#121212;color:#eee;height:100vh;display:flex;gap:8px;padding:10px;box-sizing:border-box}
      [data-dsh-sidebar-root]{width:262px;flex:none}
      [data-dsh-sidebar-wide=false]{width:58px}
      [data-srb-navigation-scroll]{width:100%}
      .hHd-Xa_newSessionGroup{display:flex;align-items:center;gap:8px;margin:52px 0 8px}
      .hHd-Xa_newSessionGroup>button{width:36px;height:36px;flex:none}
      .pI_x6G_centerCol{background:#1f1f1f;flex:1;min-width:0;position:relative}
      #odyssey-right-workspace-panel{width:340px;flex:none;background:#242424;padding:12px;border-radius:16px}
      [data-dsh-sidebar-wide=false] .hHd-Xa_newSessionGroup{flex-direction:column;align-items:flex-start}
      </style>
      <body data-ds-dark-theme data-dsh-frame><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true">
        <div class="hHd-Xa_newSessionGroup">
          <button data-sidebar-home>主页</button><div class="st-more-zone"></div>
        </div><div data-srb-navigation-scroll><div id="native-history">客户端原会话</div></div>
      </aside><main class="pI_x6G_centerCol" data-pane="conversation"><article class="wSkVaW_root" data-odyssey-page="home">现有客户端工作区</article></main><aside id="odyssey-right-workspace-panel" aria-label="客户端右侧屏" hidden></aside></body>` }))
    await page.goto('https://messaging.test/')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const entry = page.locator('button[data-messaging-entry]')
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBe('1')
    expect(await entry.getAttribute('aria-label')).toContain('1 条未读')
    const homeHeader = page.locator('.workspace-home-topbar')
    const toggleOffset = (header: any) => header.evaluate((node: HTMLElement) => {
      const toggle = node.querySelector('.eb-workspace-toggle')!
      const title = node.querySelector('.workspace-app-title')!
      return toggle.getBoundingClientRect().left - title.getBoundingClientRect().right
    })
    const homeOffset = await toggleOffset(homeHeader)
    expect(await entry.evaluate((node: HTMLElement) => node.matches('[data-sidebar-home] + [data-navigation-rail] > :first-child'))).toBe(true)
    const sidebarRail = page.locator('[data-dsh-sidebar-root]')
    const quickSessions = page.getByRole('navigation', { name: '切换聊天会话' })
    await sidebarRail.evaluate((node: HTMLElement) => { node.dataset.dshSidebarWide = 'false' })
    await expect.poll(() => entry.evaluate((node: HTMLElement) => node.matches('[data-sidebar-home] + [data-navigation-rail] > :first-child'))).toBe(true)
    await entry.hover()
    const quickGroup = quickSessions.getByRole('button', { name: '产品体验小组，1 条未读', exact: true })
    await quickGroup.hover()
    const recentRow = (button: typeof quickGroup) => button.evaluate((node: HTMLElement) => ({
      avatar: node.querySelector('.im-avatar')?.outerHTML,
      name: node.querySelector('strong')?.textContent,
      preview: node.querySelector('small')?.textContent,
      time: node.querySelector('time')?.textContent,
      unread: node.querySelector('.im-session-unread')?.textContent,
    }))
    const quickGroupRow = await recentRow(quickGroup)
    const quickDirectRow = await recentRow(quickSessions.getByRole('button', { name: '林知夏', exact: true }))
    expect(quickGroupRow).toMatchObject({ name: '产品体验小组', preview: '我：好，清单整理完我发你。', unread: '1' })
    expect(quickDirectRow).toMatchObject({ name: '林知夏', preview: '开始沟通' })
    for (const row of [quickGroupRow, quickDirectRow]) {
      expect(row.avatar).toContain('im-avatar')
      expect(row.time).toMatch(/^\d{2}:\d{2}$/)
    }
    if (evidence) {
      await mkdir(evidence, { recursive: true })
      await quickSessions.screenshot({ path: join(evidence, 'messaging-quick-sessions.png') })
    }
    await page.mouse.move(920, 28)
    await quickSessions.waitFor({ state: 'detached' })
    await entry.press('ArrowDown')
    await quickGroup.waitFor()
    expect(await quickGroup.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    await page.keyboard.press('Escape')
    await quickSessions.waitFor({ state: 'detached' })
    await sidebarRail.evaluate((node: HTMLElement) => { node.dataset.dshSidebarWide = 'true' })
    await expect.poll(() => entry.getAttribute('aria-controls')).toBeNull()
    await page.evaluate(() => {
      const glyphs = new Set<string>()
      Reflect.set(window, 'welcomeOrbGlyphs', glyphs)
      const context = CanvasRenderingContext2D.prototype
      const draw = context.fillText
      context.fillText = function (...args) {
        if (this.canvas.classList.contains('im-welcome-orbs')) glyphs.add(args[0])
        draw.apply(this, args)
      }
    })
    await entry.click()
    expect(await page.locator('#native-history').isVisible()).toBe(false)
    const unreadGroup = page.getByRole('button', { name: '产品体验小组，1 条未读', exact: true })
    const groupBadge = unreadGroup.locator('.im-session-avatar .im-session-unread')
    expect(await groupBadge.textContent({ timeout: 2500 })).toBe('1')
    expect(await recentRow(unreadGroup)).toEqual(quickGroupRow)
    expect(await recentRow(page.getByRole('button', { name: '林知夏', exact: true }))).toEqual(quickDirectRow)
    expect(await unreadGroup.locator('.im-session-meta > :not(time)').count()).toBe(0)
    expect(await page.getByRole('button', { name: '林知夏', exact: true }).locator('.im-session-unread').count()).toBe(0)
    const welcomeLabel = page.getByText('选择会话开始沟通', { exact: true })
    await welcomeLabel.waitFor()
    await page.evaluate(() => Reflect.get(window, 'setRecordingPreview')(true))
    const reopenPreview = page.getByRole('button', { name: '录屏预览', exact: true })
    await reopenPreview.click()
    expect(await page.evaluate(() => Reflect.get(window, 'calls').some((call: { action: string }) => call.action === 'show-recording-preview'))).toBe(true)
    await page.evaluate(() => Reflect.get(window, 'setRecordingPreview')(false))
    await reopenPreview.waitFor({ state: 'detached' })
    expect(await welcomeLabel.evaluate((label: HTMLElement) => {
      const style = getComputedStyle(label)
      const probe = document.createElement('span')
      probe.style.color = 'var(--im-faint)'
      label.append(probe)
      const faintColor = getComputedStyle(probe).color
      probe.remove()
      return style.color === faintColor && style.color !== getComputedStyle(label.parentElement!).color
    })).toBe(true)
    expect(await page.locator('.im-empty').getByRole('button', { name: '发起会话', exact: true }).count()).toBe(0)
    const welcomeArt = page.locator('.im-empty canvas.im-welcome-orbs')
    await welcomeArt.waitFor()
    const glyphs = (): Promise<string[]> => page.evaluate(() => Array.from(Reflect.get(window, 'welcomeOrbGlyphs') as Set<string>))
    await expect.poll(async () => (await glyphs()).length).toBeGreaterThanOrEqual(4)
    expect((await glyphs()).every(glyph => /^[!-~]$/.test(glyph))).toBe(true)
    const pixels = () => welcomeArt.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    const orbTones = () => welcomeArt.evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
      let tinted = false, maxOpacity = 0, edgeOpacity = 0, peakTone = 0
      for (let offset = 0; offset < data.length; offset += 4) {
        const alpha = data[offset + 3]!
        if (!alpha) continue
        tinted ||= data[offset] !== data[offset + 1] || data[offset] !== data[offset + 2]
        maxOpacity = Math.max(maxOpacity, alpha)
        if (alpha > 100) peakTone = Math.max(peakTone, data[offset]!)
        const x = (offset / 4) % width
        if (Math.min(x, width - x - 1) < 24) edgeOpacity = Math.max(edgeOpacity, alpha)
      }
      return { tinted, maxOpacity, edgeOpacity, peakTone }
    })
    await expect.poll(async () => (await orbTones()).maxOpacity).toBeGreaterThan(150)
    const tone = await orbTones()
    expect(tone.tinted).toBe(false)
    expect(tone.peakTone).toBeGreaterThan(150)
    expect(tone.maxOpacity).toBeLessThan(205)
    expect(tone.edgeOpacity).toBeLessThan(70)
    const initialFrame = await pixels()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await pixels()).toBe(initialFrame)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(pixels).not.toBe(initialFrame)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await welcomeArt.getAttribute('aria-hidden')).toBe('true')
    if (evidence) {
      await mkdir(evidence, { recursive: true })
      await page.locator('.im-empty').screenshot({ path: join(evidence, 'welcome-orbs.png') })
    }
    const imHeader = page.locator('.im-header')
    const toggle = imHeader.getByRole('button', { name: '展开工作区页签' })
    await toggle.waitFor()
    expect(await toggleOffset(imHeader)).toBeCloseTo(homeOffset, 0)
    const dock = page.getByRole('complementary', { name: '客户端右侧屏' })
    expect(await dock.getByRole('button', { name: '工作', exact: true }).getAttribute('aria-pressed')).toBe('true')
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    expect(await page.getByText('易沟通验收组织', { exact: true }).isVisible()).toBe(true)
    const sidebar = page.locator('.im-sidebar')
    const search = sidebar.getByRole('button', { name: '搜索联系人', exact: true })
    const add = sidebar.getByRole('button', { name: '会话操作', exact: true })
    const contacts = sidebar.getByRole('textbox', { name: '搜索联系人' })
    expect(await contacts.count()).toBe(0)
    const [searchBounds, addBounds] = await Promise.all([search.boundingBox(), add.boundingBox()])
    expect(searchBounds!.x + searchBounds!.width).toBeLessThanOrEqual(addBounds!.x)
    await search.press('Enter')
    expect(await search.getAttribute('aria-expanded')).toBe('true')
    expect(await contacts.evaluate((input: HTMLInputElement) => input === input.ownerDocument.activeElement)).toBe(true)
    expect(await contacts.evaluate((input: HTMLInputElement) => getComputedStyle(input.closest('label')!).borderTopWidth)).toBe('0px')
    await contacts.fill('陈')
    expect(await page.getByRole('button', { name: '陈予安', exact: true }).isVisible()).toBe(true)
    expect(await page.getByRole('button', { name: '林知夏', exact: true }).count()).toBe(0)
    await contacts.press('Escape')
    expect(await contacts.count()).toBe(0)
    expect(await search.evaluate((button: HTMLButtonElement) => button === button.ownerDocument.activeElement)).toBe(true)
    expect(await page.getByRole('button', { name: '林知夏', exact: true }).isVisible()).toBe(true)
    await search.click()
    expect(await contacts.inputValue()).toBe('')
    await contacts.fill('陈')
    await page.getByRole('tab', { name: '最近会话' }).click()
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    expect(await search.getAttribute('aria-expanded')).toBe('false')
    expect(await contacts.count()).toBe(0)
    await add.press('Enter')
    const addMenu = sidebar.getByRole('menu', { name: '会话操作' })
    await addMenu.getByRole('menuitem', { name: '创建群组', exact: true }).waitFor()
    expect(await addMenu.getByRole('menuitem', { name: '发起会话', exact: true }).count()).toBe(0)
    await addMenu.getByRole('menuitem', { name: '添加联系人' }).click()
    const addDialog = page.getByRole('dialog', { name: '添加联系人' })
    const contactId = addDialog.getByRole('textbox', { name: '用户 ID' })
    await contactId.fill('123')
    expect(await addDialog.getByRole('button', { name: '查找', exact: true }).isEnabled()).toBe(false)
    await contactId.fill('9999999999')
    await contactId.press('Enter')
    await addDialog.getByRole('alert').getByText('找不到该用户，请核对用户 ID。').waitFor()
    await contactId.fill('0012345678')
    await contactId.press('Enter')
    await addDialog.getByText('陈予安', { exact: true }).waitFor()
    expect(await page.evaluate(() => (window as any).calls.some((call: any) => call.action === 'add-contact'))).toBe(false)
    await addDialog.getByRole('button', { name: '添加', exact: true }).click()
    await addDialog.waitFor({ state: 'detached' })
    await sidebar.getByRole('region', { name: '已添加联系人' }).getByRole('button', { name: '陈予安', exact: true }).waitFor()
    expect(await sidebar.getByRole('button', { name: '陈予安', exact: true }).count()).toBe(1)
    await add.press('Enter')
    await addMenu.getByRole('menuitem', { name: '添加联系人' }).click()
    await contactId.fill('1000100001')
    await contactId.press('Enter')
    await addDialog.getByText('跨组织 · 用户 ID 1000100001', { exact: true }).waitFor()
    await addDialog.getByRole('button', { name: '添加', exact: true }).click()
    await addDialog.waitFor({ state: 'detached' })
    const externalRow = sidebar.getByRole('region', { name: '已添加联系人' }).getByRole('button', { name: '周宁 跨组织' })
    await externalRow.click()
    await page.getByRole('textbox', { name: '输入消息' }).waitFor()
    expect(await page.locator('.im-header').getByText('周宁', { exact: true }).isVisible()).toBe(true)
    await page.getByRole('tab', { name: '最近会话' }).click()
    await sidebar.getByRole('button', { name: '林知夏', exact: true }).click()
    const directMessage = page.locator('[data-message-id=direct-message]')
    await directMessage.waitFor()
    expect(await welcomeArt.count()).toBe(0)
    expect(await directMessage.locator('.im-sender').count()).toBe(0)
    const alignedWithFirstBubble = async (message: typeof directMessage) => {
      const [avatar, firstBubble] = await Promise.all([
        message.locator('.im-message-avatar').boundingBox(),
        message.locator('.im-bubble-stack > :is(.im-file-card,.im-bubble)').first().boundingBox(),
      ])
      expect(avatar!.y).toBeCloseTo(firstBubble!.y, 1)
    }
    await alignedWithFirstBubble(directMessage)
    await imHeader.getByRole('tab', { name: '文件', exact: true }).click()
    const emptyFiles = page.getByRole('region', { name: '会话文件' })
    expect(await emptyFiles.getByText('暂无共享文件', { exact: true }).isVisible()).toBe(true)
    const emptyFileArt = emptyFiles.locator('.im-files-empty-art')
    expect(await emptyFileArt.isVisible()).toBe(true)
    expect(await emptyFiles.getByText('文件名', { exact: true }).count()).toBe(0)
    expect(await emptyFiles.locator('.im-files-empty').evaluate((node: HTMLElement) => {
      const scroller = node.closest('.im-files-scroller')!.getBoundingClientRect()
      const state = node.getBoundingClientRect()
      return Math.abs((state.top + state.bottom) / 2 - (scroller.top + scroller.bottom) / 2) < 2
    })).toBe(true)
    const groupEntry = page.getByRole('button', { name: /产品体验小组/ })
    await groupEntry.click()
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBeNull()

    const heading = imHeader.locator('.workspace-app-title')
    await heading.getByText('产品体验小组', { exact: true }).waitFor()
    const localTabs = imHeader.getByRole('tablist', { name: '会话内容' })
    const chatTab = localTabs.getByRole('tab', { name: '聊天', exact: true })
    const fileTab = localTabs.getByRole('tab', { name: '文件', exact: true })
    expect(await localTabs.getByRole('tab').locator('svg').count()).toBe(0)
    const members = imHeader.getByRole('button', { name: '群资料和成员' })
    const groupIcon = await groupEntry.locator('.im-avatar path[fill="currentColor"]').getAttribute('d')
    expect(groupIcon).toBeTruthy()
    expect(await heading.locator('path[fill="currentColor"]').getAttribute('d')).toBe(groupIcon)
    expect(await members.locator('path[fill="currentColor"]').getAttribute('d')).toBe(groupIcon)
    await members.click()
    const otherGroup = page.getByRole('dialog', { name: '群资料', exact: true })
    await otherGroup.getByText('群主', { exact: true }).waitFor()
    expect(await otherGroup.getByRole('button', { name: '修改群名' }).count()).toBe(0)
    await otherGroup.getByRole('button', { name: '邀请成员' }).waitFor()
    await otherGroup.getByRole('button', { name: '关闭', exact: true }).click()
    const fileAtRight = async () => {
      const [header, files, group] = await Promise.all([imHeader.boundingBox(), fileTab.boundingBox(), members.boundingBox()])
      expect(files!.x).toBeGreaterThan(header!.x + header!.width / 2)
      expect(files!.x + files!.width).toBeLessThanOrEqual(group!.x)
      expect(header!.x + header!.width - group!.x - group!.width).toBeLessThanOrEqual(14)
    }
    await fileAtRight()
    await toggle.click()
    await expect.poll(() => imHeader.getByRole('navigation', { name: '工作区视图' }).getAttribute('aria-hidden')).toBe('false')
    await fileAtRight()
    await imHeader.getByRole('button', { name: '切换到工作', exact: true }).click()
    await homeHeader.getByText('新工作', { exact: true }).waitFor()
    await homeHeader.getByRole('button', { name: '切换到聊天', exact: true }).click()
    await heading.getByText('产品体验小组', { exact: true }).waitFor()
    const thumb = localTabs.locator('.odyssey-segmented-thumb')
    expect((await thumb.boundingBox())!.x).toBeCloseTo((await chatTab.boundingBox())!.x, 1)
    await chatTab.press('End')
    await expect.poll(() => fileTab.getAttribute('aria-selected')).toBe('true')
    expect((await thumb.boundingBox())!.x).toBeCloseTo((await fileTab.boundingBox())!.x, 1)
    await fileTab.press('Home')
    await expect.poll(() => chatTab.getAttribute('aria-selected')).toBe('true')

    const outgoing = page.locator('[data-message-id=short]')
    const bubble = outgoing.locator('.im-bubble')
    await bubble.waitFor()
    expect(await outgoing.locator('.im-avatar').count()).toBe(1)
    expect(await page.locator('[data-message-id=older] .im-bubble').count()).toBe(1)
    expect(await bubble.evaluate((node: HTMLElement) => node.offsetHeight)).toBe(50)
    const longBox = (await page.locator('[data-message-id=long] .im-bubble').boundingBox())!
    expect(longBox.width).toBeLessThanOrEqual(520)
    expect(longBox.height).toBeGreaterThan(50)
    expect((await outgoing.locator('.im-file-card').boundingBox())!.y).toBeLessThan((await bubble.boundingBox())!.y)
    const incoming = page.locator('[data-message-id=long]')
    const incomingContinuation = page.locator('[data-message-id=older]')
    expect(await incoming.locator('.im-sender').textContent()).toBe('林知夏')
    await page.evaluate(() => (window as any).setLinDisplayName('林老师'))
    await expect.poll(() => incoming.locator('.im-sender').textContent()).toBe('林老师')
    expect(await incoming.getByRole('button', { name: '查看林老师的资料' }).count()).toBe(1)
    await page.evaluate(() => (window as any).setLinDisplayName('林知夏'))
    await expect.poll(() => incoming.locator('.im-sender').textContent()).toBe('林知夏')
    expect(await incoming.locator('.im-avatar').evaluate((node: HTMLElement) => getComputedStyle(node).backgroundColor)).toBe('rgb(81, 134, 110)')
    expect(await incomingContinuation.locator('.im-avatar, .im-sender').count()).toBe(0)
    expect((await incomingContinuation.locator('.im-bubble').boundingBox())!.x).toBeCloseTo(longBox.x)
    await alignedWithFirstBubble(incoming)
    await alignedWithFirstBubble(outgoing)
    const actionsAboveMessage = async (message: typeof directMessage, side: 'left' | 'right') => {
      const firstBubble = message.locator('.im-bubble-stack > :is(.im-file-card,.im-bubble)').first()
      const actions = message.getByRole('group', { name: '消息操作', exact: true })
      await firstBubble.hover()
      await expect.poll(() => actions.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('1')
      const [content, toolbar] = await Promise.all([firstBubble.boundingBox(), actions.boundingBox()])
      const alignedEdge = ({ x, width }: { x: number; width: number }) => side === 'right' ? x + width : x
      expect(alignedEdge(toolbar!)).toBeCloseTo(alignedEdge(content!), 1)
      const gap = content!.y - toolbar!.y - toolbar!.height
      expect(gap).toBeGreaterThan(0)
      expect(gap).toBeLessThanOrEqual(6)
    }
    await actionsAboveMessage(incomingContinuation, 'left')
    await actionsAboveMessage(incoming, 'left')
    await actionsAboveMessage(outgoing, 'right')
    expect(await page.locator('.im-session').first().evaluate((node: HTMLElement) => node.offsetHeight)).toBe(56)

    const ownAvatar = outgoing.getByRole('button', { name: '查看我的资料' })
    expect(await ownAvatar.locator('.im-avatar').evaluate((node: HTMLElement) => getComputedStyle(node).textShadow)).toBe('none')
    const incomingAvatar = incoming.getByRole('button', { name: '查看林知夏的资料' })
    const profile = page.getByRole('dialog', { name: '用户资料' })
    await incomingAvatar.click()
    await profile.getByText('林知夏', { exact: true }).waitFor()
    const incomingBounds = (await incomingAvatar.boundingBox())!
    expect((await profile.boundingBox())!.x).toBeGreaterThanOrEqual(incomingBounds.x + incomingBounds.width)
    expect(await profile.getByText('易沟通验收组织', { exact: true }).isVisible()).toBe(true)
    expect(await profile.getByText('local-tester', { exact: true }).count()).toBe(0)
    if (evidence) {
      await page.screenshot({ path: join(evidence, 'message-avatar-profile.png') })
    }
    await ownAvatar.click()
    await profile.getByText('local-tester', { exact: true }).waitFor()
    expect(await profile.locator('.im-avatar').evaluate((node: HTMLElement) => getComputedStyle(node).textShadow)).toBe('none')
    const ownBounds = (await ownAvatar.boundingBox())!
    const profileBounds = (await profile.boundingBox())!
    expect(profileBounds.x + profileBounds.width).toBeLessThanOrEqual(ownBounds.x)
    expect(await profile.getByText('你', { exact: true }).isVisible()).toBe(true)
    await page.keyboard.press('Escape')
    await profile.waitFor({ state: 'hidden' })
    expect(await ownAvatar.evaluate((node: HTMLElement) => node === node.ownerDocument.activeElement)).toBe(true)
    await ownAvatar.press('Enter')
    await profile.waitFor()
    await imHeader.getByText('产品体验小组', { exact: true }).click()
    await profile.waitFor({ state: 'hidden' })

    await bubble.click({ button: 'right' })
    await page.getByRole('menuitem', { name: '复制文字' }).click()
    expect(await page.evaluate(() => (window as any).copied)).toBe('好，清单整理完我发你。')
    const messageActions = outgoing.getByRole('group', { name: '消息操作', exact: true })
    await outgoing.locator('.im-file-card').hover()
    await expect.poll(() => messageActions.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('1')
    expect(await messageActions.getByRole('button').allTextContents()).toEqual(['', '', '', '', ''])
    expect(await messageActions.getByRole('button').evaluateAll((buttons: HTMLElement[]) => buttons.map(button => button.getAttribute('title'))))
      .toEqual(['表情回应', '回复', '复制文字', '转发', '更多消息操作'])
    expect(await messageActions.locator('svg path[fill="currentColor"]').count()).toBe(5)
    const replyPath = messageActions.getByRole('button', { name: '回复', exact: true }).locator('path')
    const forwardPath = messageActions.getByRole('button', { name: '转发', exact: true }).locator('path')
    const replyIcon = await replyPath.getAttribute('d')
    const forwardIcon = await forwardPath.getAttribute('d')
    expect(replyIcon).not.toBe(forwardIcon)
    const iconBounds = (path: typeof replyPath) => path.evaluate((node: SVGPathElement) => {
      const { x, y, width, height } = node.getBBox()
      return { width, height, centerX: x + width / 2, centerY: y + height / 2 }
    })
    const [replyBounds, forwardBounds] = await Promise.all([iconBounds(replyPath), iconBounds(forwardPath)])
    expect(Math.abs(replyBounds.width - forwardBounds.width)).toBeLessThan(0.75)
    expect(Math.abs(replyBounds.height - forwardBounds.height)).toBeLessThan(0.75)
    expect(Math.abs(replyBounds.centerX - forwardBounds.centerX)).toBeLessThan(0.5)
    expect(Math.abs(replyBounds.centerY - forwardBounds.centerY)).toBeLessThan(0.5)
    const strip = (await messageActions.boundingBox())!
    const row = (await outgoing.boundingBox())!
    expect(strip.x).toBeGreaterThanOrEqual(row.x)
    expect(strip.x + strip.width).toBeLessThanOrEqual(row.x + row.width)
    expect(strip.y + strip.height).toBeLessThan(row.y)
    if (evidence) await page.screenshot({ path: join(evidence, 'message-actions-hover.png') })
    const moreActions = messageActions.getByRole('button', { name: '更多消息操作' })
    expect(await moreActions.getAttribute('aria-haspopup')).toBe('menu')
    await moreActions.press('Enter')
    const actionMenu = page.getByRole('menu', { name: '消息操作', exact: true })
    await actionMenu.getByRole('menuitem', { name: '撤回', exact: true }).waitFor()
    expect(await actionMenu.getByRole('menuitem').allTextContents()).toEqual(['多选', '复制', '撤回', '删除'])
    expect(await actionMenu.getByRole('menuitem', { name: '撤回', exact: true }).isEnabled()).toBe(true)
    if (evidence) await actionMenu.screenshot({ path: join(evidence, 'message-more.png') })
    await page.keyboard.press('Escape')
    await actionMenu.waitFor({ state: 'detached' })
    expect(await moreActions.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    await page.mouse.move(4, 4)
    await expect.poll(() => messageActions.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('0')
    await moreActions.press('Enter')
    await actionMenu.getByRole('menuitem', { name: '复制', exact: true }).click()
    await expect.poll(() => page.evaluate(() => (window as any).copiedImageCount)).toBe(1)
    expect(await page.evaluate(() => (window as any).copiedImageSize)).toBeGreaterThan(0)
    await outgoing.getByRole('button', { name: '预览 走查截图.png', exact: true }).click({ button: 'right' })
    expect(await actionMenu.getByRole('menuitem').allTextContents()).toEqual(['回复', '复制', '转发', '多选', '撤回', '删除'])
    await actionMenu.getByRole('menuitem', { name: '复制', exact: true }).click()
    await expect.poll(() => page.evaluate(() => (window as any).copiedImageCount)).toBe(2)
    const incomingMore = page.locator('[data-message-id=long]').getByRole('button', { name: '更多消息操作' })
    await incomingMore.press('Enter')
    expect(await actionMenu.getByRole('menuitem').allTextContents()).toEqual(['多选', '撤回', '删除'])
    expect(await actionMenu.getByRole('menuitem', { name: '撤回', exact: true }).isDisabled()).toBe(true)
    expect(await actionMenu.getByRole('menuitem', { name: '多选', exact: true }).evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    await page.keyboard.press('Escape')
    await bubble.click({ button: 'right' })
    expect(await actionMenu.getByRole('menuitem', { name: '回复', exact: true }).locator('path').getAttribute('d')).toBe(replyIcon)
    expect(await actionMenu.getByRole('menuitem', { name: '转发', exact: true }).locator('path').getAttribute('d')).toBe(forwardIcon)
    await page.keyboard.press('Escape')
    await bubble.hover()
    await messageActions.getByRole('button', { name: '回复', exact: true }).click()
    expect(await page.getByText('回复 我 · 好，清单整理完我发你。', { exact: true }).isVisible()).toBe(true)
    const input = page.getByRole('textbox', { name: '输入消息' })
    const tools = page.getByRole('group', { name: '消息工具' })
    await tools.waitFor()
    expect(await tools.getByRole('button').evaluateAll((buttons: HTMLElement[]) => buttons.map(button => button.getAttribute('aria-label'))))
      .toEqual(['表情', '提及群成员', '截图与录屏', '添加图片或文件', '发送消息'])
    for (const name of ['表情', '提及群成员', '截图与录屏', '添加图片或文件', '发送消息']) {
      const icon = tools.getByRole('button', { name, exact: true })
      expect(await icon.locator('.im-icon path[fill="currentColor"]').count()).toBe(name === '截图与录屏' ? 2 : 1)
      expect(await icon.locator('.im-icon [stroke]').count()).toBe(0)
    }
    const sendButton = tools.getByRole('button', { name: '发送消息' })
    expect(await sendButton.isDisabled()).toBe(true)
    const glyphColors = () => sendButton.evaluate((button: HTMLElement) => ({
      ink: getComputedStyle(button).color,
      fill: getComputedStyle(button.querySelector('path')!).fill,
      background: getComputedStyle(button).backgroundColor,
    }))
    const dark = await glyphColors()
    expect(dark.fill).toBe(dark.ink)
    if (evidence) await tools.screenshot({ path: join(evidence, 'composer-icons-dark.png') })
    await page.evaluate(() => { document.documentElement.dataset.odysseyTheme = 'light' })
    await expect.poll(async () => (await glyphColors()).background).not.toBe(dark.background)
    const light = await glyphColors()
    expect(light.fill).toBe(light.ink)
    if (evidence) await tools.screenshot({ path: join(evidence, 'composer-icons-light.png') })
    await page.evaluate(() => { delete document.documentElement.dataset.odysseyTheme })
    await expect.poll(async () => (await glyphColors()).background).toBe(dark.background)
    const centers = await tools.getByRole('button').evaluateAll((buttons: HTMLElement[]) => buttons.map(button => {
      const box = button.getBoundingClientRect()
      return box.y + box.height / 2
    }))
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1)
    const oneLine = (await input.boundingBox())!.height
    await input.fill('第一行\n第二行\n第三行')
    expect((await input.boundingBox())!.height).toBeGreaterThan(oneLine + 20)
    expect(await sendButton.isEnabled()).toBe(true)
    await input.fill('@林')
    await page.locator('.im-mentions').getByRole('button', { name: '林知夏', exact: true }).click()
    await page.getByRole('button', { name: '截图与录屏', exact: true }).click()
    expect(await page.locator('.im-capture-menu .im-icon path[fill="currentColor"]').count()).toBe(2)
    await page.getByRole('button', { name: '截图', exact: true }).click()
    await page.getByRole('button', { name: '移除 走查截图.png' }).waitFor()
    await page.locator('.im-draft-file').hover()
    await page.getByRole('button', { name: '复制图片', exact: true }).click()
    await page.getByText('已复制图片', { exact: true }).waitFor()
    expect(await page.evaluate(() => (window as any).copiedImageSize)).toBeGreaterThan(0)
    await page.locator('.im-draft-file').hover()
    await page.getByRole('button', { name: '查看图片', exact: true }).click()
    expect(await dock.getByRole('button', { name: '走查截图.png', exact: true }).getAttribute('data-tab-type')).toBe('editor')
    await page.locator('.im-draft-file').hover()
    await page.getByRole('button', { name: '标注图片', exact: true }).click()
    const canvas = page.getByRole('dialog', { name: '标注图片' }).locator('canvas')
    await canvas.waitFor()
    const imageBox = (await canvas.boundingBox())!
    await page.mouse.move(imageBox.x + 20, imageBox.y + 20)
    await page.mouse.down()
    await page.mouse.move(imageBox.x + 170, imageBox.y + 90, { steps: 4 })
    await page.mouse.up()
    await page.getByRole('button', { name: '完成并替换', exact: true }).click()
    await page.getByRole('button', { name: '移除 走查截图（已标注）.png' }).waitFor()
    await page.getByRole('button', { name: '发送消息', exact: true }).click()
    await page.locator('[data-message-id=new] .im-bubble').waitFor()
    expect(await page.evaluate(() => (window as any).calls.find((call: any) => call.action === 'send').mentions)).toEqual(['lin'])
    expect(await page.evaluate(() => (window as any).calls.find((call: any) => call.action === 'send').attachmentIds)).toEqual(['11111111-2222-4333-8444-777777777777'])

    await fileTab.click()
    expect(await page.getByText('文件名', { exact: true }).isVisible()).toBe(true)
    expect(await page.locator('.im-files-empty-art').count()).toBe(0)
    const filePreview = page.getByRole('button', { name: '预览 体验走查清单.pdf' })
    const fileSave = page.getByRole('button', { name: '保存 体验走查清单.pdf' })
    const fileRow = page.locator('.im-file-row').filter({ has: filePreview })
    const backgroundOf = (locator: typeof fileRow) => locator.evaluate((node: HTMLElement) => getComputedStyle(node).backgroundColor)
    await fileTab.hover()
    const restingRow = await backgroundOf(fileRow)
    const restingFile = await backgroundOf(filePreview)
    await filePreview.hover()
    const hoveredRow = await backgroundOf(fileRow)
    expect(hoveredRow).not.toBe(restingRow)
    expect(hoveredRow).toBe(await fileRow.evaluate((row: HTMLElement) => {
      const sample = row.appendChild(document.createElement('span'))
      sample.style.backgroundColor = 'color-mix(in srgb, var(--im-hover) 48%, transparent)'
      const color = getComputedStyle(sample).backgroundColor
      sample.remove()
      return color
    }))
    expect(await backgroundOf(filePreview)).toBe(restingFile)
    expect(await filePreview.evaluate((node: HTMLElement) => getComputedStyle(node).boxShadow)).toBe('none')
    await fileRow.locator('time').hover()
    expect(await backgroundOf(fileRow)).toBe(hoveredRow)
    if (evidence) await fileRow.screenshot({ path: join(evidence, 'file-row-hover.png') })
    await fileTab.hover()
    expect(await backgroundOf(fileRow)).toBe(restingRow)
    await filePreview.press('Tab')
    expect(await fileSave.evaluate((node: HTMLElement) => node.matches(':focus-visible'))).toBe(true)
    expect(await backgroundOf(fileRow)).toBe(hoveredRow)
    await fileSave.click()
    expect(await page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'save-attachment').at(-1)?.attachmentId)).toBe('11111111-2222-4333-8444-555555555555')
    await filePreview.click()
    const editor = dock.getByRole('button', { name: '体验走查清单.pdf', exact: true })
    expect(await editor.getAttribute('data-tab-type')).toBe('editor')
    expect(await editor.getAttribute('aria-pressed')).toBe('true')
    expect(await page.locator('.im-preview').count()).toBe(0)
    expect(await dock.getByRole('button', { name: '工作', exact: true }).count()).toBe(1)
    if (evidence) {
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: join(evidence, 'shared-right-preview-tab.png') })
    }
    await dock.getByRole('button', { name: '工作', exact: true }).click()
    expect(await editor.getAttribute('aria-pressed')).toBe('false')
    await editor.click()
    await sidebar.getByRole('button', { name: '林知夏', exact: true }).click()
    await heading.getByText('林知夏', { exact: true }).waitFor()
    expect(await editor.count()).toBe(0)
    expect(await dock.getByRole('button', { name: '工作', exact: true }).getAttribute('aria-pressed')).toBe('true')
    await sidebar.getByRole('button', { name: '产品体验小组', exact: true }).click()
    await heading.getByText('产品体验小组', { exact: true }).waitFor()
    expect(await editor.count()).toBe(0)
    await fileTab.click()
    await filePreview.click()
    expect(await editor.getAttribute('aria-pressed')).toBe('true')
    await dock.getByRole('button', { name: '工作', exact: true }).click()
    await localTabs.getByRole('tab', { name: '聊天', exact: true }).click()
    if (evidence) await page.screenshot({ path: join(evidence, 'chat.png') })

    await page.getByRole('button', { name: '表情', exact: true }).click()
    await page.getByRole('button', { name: '🎉 庆祝', exact: true }).click()
    expect(await input.inputValue()).toBe('🎉')
    await page.getByRole('button', { name: '截图与录屏', exact: true }).click()
    await page.getByRole('button', { name: '录屏', exact: true }).click()
    await page.getByRole('button', { name: '移除 桌面录屏.webm' }).waitFor()
    await page.getByRole('button', { name: '移除 桌面录屏.webm' }).click()
    await page.getByRole('button', { name: '移除 桌面录屏.webm' }).waitFor({ state: 'detached' })

    await input.evaluate(async (node: HTMLTextAreaElement) => {
      const bytes = await (await fetch('/fixture.png')).arrayBuffer()
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File([bytes], '粘贴图片.png', { type: 'image/png' }))
      node.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    })
    await page.getByRole('button', { name: '移除 粘贴图片.png' }).waitFor()
    await input.press('Enter')
    const outgoingContinuation = page.locator('[data-message-id=next]')
    await outgoingContinuation.getByText('🎉', { exact: true }).waitFor()
    await actionsAboveMessage(outgoingContinuation, 'right')
    for (const id of ['new', 'next']) {
      const continuation = page.locator('[data-message-id=' + id + ']')
      expect(await continuation.getAttribute('data-continued')).toBe('true')
      expect(await continuation.getByRole('button', { name: '查看我的资料' }).count()).toBe(0)
      const original = (await bubble.boundingBox())!
      const next = (await continuation.locator('.im-bubble').boundingBox())!
      expect(next.x + next.width).toBeCloseTo(original.x + original.width)
    }
    expect(await page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'send').length)).toBe(2)

    await page.evaluate(() => (window as any).failMessage())
    await page.getByRole('button', { name: '发送失败 · 重试', exact: true }).click()
    await page.getByRole('button', { name: '发送失败 · 重试', exact: true }).waitFor({ state: 'detached' })
    expect(await page.evaluate(() => (window as any).calls.some((call: any) => call.action === 'retry' && call.messageId === 'failed'))).toBe(true)

    await bubble.click({ button: 'right' })
    await page.getByRole('menuitem', { name: '转发', exact: true }).click()
    const forward = page.getByRole('dialog', { name: '转发消息' })
    await forward.getByRole('button', { name: '陈予安', exact: true }).click()
    await forward.getByRole('button', { name: '转发', exact: true }).click()
    await forward.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => (window as any).calls.find((call: any) => call.action === 'forward'))).toMatchObject({
      conversationId: 'direct:chen', messageId: 'short',
    })

    await page.evaluate(() => (window as any).prepareAiDraft())
    await expect.poll(() => input.inputValue()).toBe('AI 已准备的本机草稿')
    expect(await page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'send').length)).toBe(2)
    await bubble.click({ button: 'right' })
    await actionMenu.getByRole('menuitem', { name: '撤回', exact: true }).click()
    await outgoing.getByText('你撤回了一条消息', { exact: true }).waitFor()
    expect(await outgoing.locator('.im-file-card').count()).toBe(0)
    const editAgain = outgoing.getByRole('button', { name: '重新编辑', exact: true })
    await editAgain.waitFor()
    expect(await outgoing.textContent()).not.toContain('清单整理完')
    expect(await editAgain.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('1')
    expect(await input.inputValue()).toBe('AI 已准备的本机草稿')
    if (evidence) await outgoing.screenshot({ path: join(evidence, 'recalled-edit.png') })
    await editAgain.click()
    const restored = 'AI 已准备的本机草稿\n好，清单整理完我发你。'
    await expect.poll(() => input.inputValue()).toBe(restored)
    expect(await input.evaluate((field: HTMLTextAreaElement) => [document.activeElement === field, field.selectionStart, field.selectionEnd])).toEqual([true, restored.length, restored.length])
    expect(await page.locator('.im-draft-file').count()).toBe(0)
    expect(await page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'send').length)).toBe(2)
    expect(await editAgain.count()).toBe(0)
    await input.fill('AI 已准备的本机草稿')
    await outgoing.getByRole('button', { name: '更多消息操作' }).press('Enter')
    await page.getByRole('menuitem', { name: '删除', exact: true }).click()
    await page.getByRole('dialog', { name: '删除本地消息' }).getByRole('button', { name: '确认删除', exact: true }).click()
    await outgoing.waitFor({ state: 'detached' })

    await page.getByRole('button', { name: '陈予安', exact: true }).click()
    await heading.getByText('陈予安', { exact: true }).waitFor()
    await page.locator('[data-message-id=forwarded]').getByText('好，清单整理完我发你。', { exact: true }).waitFor()
    expect(await page.getByRole('button', { name: '提及群成员', exact: true }).count()).toBe(0)
    expect(await input.inputValue()).toBe('')
    await page.getByRole('button', { name: /产品体验小组/ }).click()
    await expect.poll(() => input.inputValue()).toBe('AI 已准备的本机草稿')

    await add.click()
    await addMenu.getByRole('menuitem', { name: '创建群组', exact: true }).click()
    const createGroup = page.getByRole('dialog', { name: '创建群组' })
    const createSubmit = createGroup.getByRole('button', { name: '创建群组', exact: true })
    expect(await createSubmit.isEnabled()).toBe(false)
    await createGroup.getByRole('textbox', { name: '群组名称' }).fill('设计验收群')
    await createGroup.getByRole('button', { name: '周宁 跨组织' }).click()
    await createGroup.getByRole('button', { name: '林知夏', exact: true }).click()
    await createSubmit.click()
    await heading.getByText('设计验收群', { exact: true }).waitFor()
    expect(await page.evaluate(() => (window as any).calls.find((call: any) => call.action === 'create-group')))
      .toMatchObject({ title: '设计验收群', userIds: ['zhou','lin'] })
    const joinNotice = page.getByRole('region', { name: '消息记录' })
    await joinNotice.getByText('加入群聊', { exact: true }).waitFor({ timeout: 2500 })
    expect(await joinNotice.getByText('发一条消息，开始沟通', { exact: true }).count()).toBe(0)
    const joinedName = joinNotice.getByRole('button', { name: '周宁', exact: true })
    await joinedName.click()
    const joinedProfile = page.getByRole('dialog', { name: '用户资料' })
    await joinedProfile.getByText('周宁', { exact: true }).waitFor()
    expect(await joinedProfile.getByText('所属组织', { exact: true }).count()).toBe(0)
    if (evidence) await joinNotice.screenshot({ path: join(evidence, 'new-group-join.png') })
    await page.keyboard.press('Escape')
    expect(await joinedName.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    await joinNotice.getByRole('button', { name: '林知夏', exact: true }).click()
    await joinedProfile.getByText('易沟通验收组织', { exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.evaluate(() => (window as any).receiveNewGroupMessage())
    await joinNotice.getByText('群组验收记录。', { exact: true }).waitFor()
    expect(await joinNotice.getByText('加入群聊', { exact: true }).count()).toBe(1)
    const burst = page.locator('[data-message-id=qa-room-next]')
    expect(await burst.locator('.im-message-avatar').count()).toBe(0)
    expect(await page.locator('[data-message-id=qa-room-later] .im-message-avatar').count()).toBe(1)
    await burst.getByRole('button', { name: '预览 走查截图（已标注）.png', exact: true }).click({ button: 'right' })
    expect(await actionMenu.getByRole('menuitem', { name: '打开文件所在文件夹' }).count()).toBe(0)
    const copies = await page.evaluate(() => (window as any).copiedImageCount)
    await actionMenu.getByRole('menuitem', { name: '复制', exact: true }).click()
    await expect.poll(() => page.evaluate(() => (window as any).copiedImageCount)).toBe(copies + 1)
    expect(await page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'preview-attachment').at(-1)?.attachmentId))
      .toBe('11111111-2222-4333-8444-777777777777')
    await burst.getByRole('button', { name: '更多消息操作' }).press('Enter')
    await actionMenu.getByRole('menuitem', { name: '复制', exact: true }).click()
    const chooser = page.getByRole('dialog', { name: '选择要复制的图片' })
    expect(await chooser.getByRole('button', { name: '体验走查清单.pdf' }).count()).toBe(0)
    await chooser.getByRole('button', { name: '走查截图.png', exact: true }).click()
    await chooser.waitFor({ state: 'detached' })
    await expect.poll(() => page.evaluate(() => (window as any).copiedImageCount)).toBe(copies + 2)
    await burst.getByRole('button', { name: '更多消息操作' }).press('Enter')
    await actionMenu.getByRole('menuitem', { name: '打开文件所在文件夹' }).click()
    await expect.poll(() => page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'reveal-attachment').at(-1)?.attachmentId))
      .toBe('11111111-2222-4333-8444-555555555555')
    await members.click()
    const details = page.getByRole('dialog', { name: '群资料', exact: true })
    await details.getByText('群主', { exact: true }).waitFor()
    await details.getByText('周宁', { exact: true }).waitFor()
    const memberSearch = details.getByRole('textbox', { name: '搜索群成员' })
    await memberSearch.fill('林')
    expect(await details.getByText('群主', { exact: true }).count()).toBe(0)
    await memberSearch.fill('')
    await details.getByRole('button', { name: '修改群名' }).click()
    const rename = page.getByRole('dialog', { name: '修改群名' })
    await rename.getByRole('textbox', { name: '群组名称' }).fill('设计联调群')
    await rename.getByRole('button', { name: '保存', exact: true }).click()
    await details.getByText('设计联调群', { exact: true }).waitFor()
    await details.getByRole('button', { name: '邀请成员' }).click()
    const invite = page.getByRole('dialog', { name: '邀请成员' })
    expect(await invite.getByRole('button', { name: '林知夏', exact: true }).count()).toBe(0)
    await invite.getByRole('button', { name: '陈予安', exact: true }).click()
    await invite.getByRole('button', { name: '确认邀请' }).click()
    await details.getByText('4 位成员', { exact: true }).waitFor()
    if (evidence) await details.screenshot({ path: join(evidence, 'group-details.png') })
    await details.getByRole('button', { name: '移除 林知夏' }).click()
    await page.getByRole('dialog', { name: '移除成员' }).getByRole('button', { name: '确认移除' }).click()
    await details.getByText('3 位成员', { exact: true }).waitFor()
    expect(await details.getByText('林知夏', { exact: true }).count()).toBe(0)
    await details.getByRole('button', { name: '退出群组', exact: true }).click()
    await page.getByRole('dialog', { name: '退出群组' }).getByRole('button', { name: '确认退出' }).click()
    await page.getByText('仅可查看这台设备上的会话记录', { exact: true }).waitFor()
    expect(await joinNotice.getByRole('button', { name: '林知夏', exact: true }).count()).toBe(1)
    const retained = page.getByText('群组验收记录。', { exact: true })
    await retained.waitFor()
    expect(await input.count()).toBe(0)
    await retained.click({ button: 'right' })
    const archivedActions = page.getByRole('menu', { name: '消息操作', exact: true })
    await archivedActions.getByRole('menuitem', { name: '转发', exact: true }).waitFor()
    expect(await archivedActions.getByRole('menuitem', { name: '回复', exact: true }).count()).toBe(0)
    await page.keyboard.press('Escape')

    const contactsTab = page.getByRole('tab', { name: '联系人', exact: true })
    await contactsTab.click()
    await entry.click()
    expect(await contactsTab.getAttribute('aria-selected')).toBe('true')
    await page.evaluate(() => (window as any).previewIncomingNotification(120))
    const recentWithUnread = page.getByRole('tab', { name: '最近会话，120 条未读消息' })
    await recentWithUnread.locator('.im-recent-unread').waitFor()
    await entry.click()
    await expect.poll(() => page.getByRole('tab', { name: '最近会话', exact: true }).getAttribute('aria-selected')).toBe('true')
    expect(await page.locator('.im-recent-unread').count()).toBe(0)
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBe('99+')
    expect(await entry.getAttribute('aria-label')).toContain('120 条未读')
    const navigationBadge = entry.locator('[data-messaging-badge]')
    await expect.poll(() => navigationBadge.count()).toBe(1)
    expect(await navigationBadge.textContent()).toBe('99+')
    expect(await navigationBadge.evaluate((badge: HTMLElement) => {
      const glyph = badge.parentElement!
      const button = glyph.parentElement!
      const scales = ['0.8', '1', '1.25', '1.5', '2']
      const original = button.style.zoom
      try {
        return scales.map(scale => {
          button.style.zoom = scale
          const range = document.createRange()
          range.selectNodeContents(badge)
          const text = range.getBoundingClientRect()
          const circle = badge.getBoundingClientRect(), icon = glyph.getBoundingClientRect(), hit = button.getBoundingClientRect()
          return circle.right > icon.right && circle.right <= hit.right && circle.top >= hit.top - 1 &&
            Math.abs((text.left + text.right - circle.left - circle.right) / 2) < 1 &&
            Math.abs((text.top + text.bottom - circle.top - circle.bottom) / 2) < 2
        })
      } finally { button.style.zoom = original }
    })).toEqual([true, true, true, true, true])
    const directBadge = page.getByRole('button', { name: '林知夏，120 条未读', exact: true })
      .locator('.im-session-avatar .im-session-unread')
    expect(await directBadge.textContent()).toBe('99+')
    expect(await directBadge.evaluate((badge: HTMLElement) => {
      const avatar = badge.parentElement!.querySelector('.im-avatar')!.getBoundingClientRect()
      const text = badge.closest('.im-session')!.querySelector('.im-session-text')!.getBoundingClientRect()
      const box = badge.getBoundingClientRect()
      return box.top < avatar.top && box.right > avatar.right && box.right < text.left
    })).toBe(true)
    await page.evaluate(() => (window as any).openIncomingNotification())
    await heading.getByText('林知夏', { exact: true }).waitFor()
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBeNull()
    expect(await page.getByRole('button', { name: '林知夏', exact: true }).locator('.im-session-unread').count()).toBe(0)

    await page.evaluate(() => {
      const original = document.hasFocus.bind(document)
      document.hasFocus = () => false
      Reflect.set(window, 'restoreMessagingFocus', original)
      ;(window as any).previewIncomingNotification(3)
    })
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBe('3')
    await page.getByRole('button', { name: '林知夏，3 条未读', exact: true }).click()
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBeNull()
    await page.evaluate(() => (window as any).previewIncomingNotification(2))
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBe('2')
    await page.evaluate(() => {
      document.hasFocus = Reflect.get(window, 'restoreMessagingFocus')
      window.dispatchEvent(new Event('focus'))
    })
    await expect.poll(() => entry.getAttribute('data-messaging-count')).toBeNull()

    const groupRow = page.getByRole('button', { name: '产品体验小组', exact: true })
    await groupRow.click()
    const first = page.locator('[data-message-id=older]')
    const second = page.locator('[data-message-id=long]')
    expect(await page.locator('.im-messages-scroller .im-message-avatar').count()).toBeGreaterThan(0)
    await first.getByRole('button', { name: '更多消息操作' }).press('Enter')
    await actionMenu.getByRole('menuitem', { name: '多选', exact: true }).click()
    const selectionBar = page.getByRole('group', { name: '批量消息操作' })
    await selectionBar.getByText('已选 1 条消息', { exact: true }).waitFor()
    expect(await input.count()).toBe(0)
    expect(await page.locator('.im-selection-content .im-message-avatar').count()).toBe(0)
    expect((await first.locator('.im-message-body').boundingBox())?.x).toBe((await second.locator('.im-message-body').boundingBox())?.x)
    const forwardSelection = selectionBar.getByRole('button', { name: '转发', exact: true })
    expect(await forwardSelection.isDisabled()).toBe(true)
    await page.getByRole('checkbox', { name: /较长的消息/ }).check()
    await selectionBar.getByText('已选 2 条消息', { exact: true }).waitFor()
    await forwardSelection.click()
    const bundledDialog = page.getByRole('dialog', { name: '转发消息', exact: true })
    await bundledDialog.getByText('2 条聊天记录', { exact: true }).waitFor()
    expect(await bundledDialog.getByRole('radio', { name: '合并转发', exact: true }).isChecked()).toBe(true)
    await bundledDialog.getByRole('button', { name: '林知夏', exact: true }).click()
    const sendBundle = bundledDialog.getByRole('button', { name: '发送', exact: true })
    await sendBundle.click()
    await bundledDialog.getByRole('alert').getByText('暂时无法合并转发，请重试。').waitFor()
    await sendBundle.click()
    await bundledDialog.waitFor({ state: 'detached' })
    await selectionBar.waitFor({ state: 'detached' })
    expect(await page.locator('.im-messages-scroller .im-message-avatar').count()).toBeGreaterThan(0)
    expect(await page.evaluate(() => (window as any).calls.filter((call: any) => call.action === 'forward-many').at(-1))).toMatchObject({
      accountId: 'self', conversationId: 'direct:lin', sourceConversationId: 'group:team', messageIds: ['long', 'older'],
    })
    await page.getByRole('button', { name: '林知夏', exact: true }).click()
    await page.locator('[data-message-id=merged-forwarded]').getByRole('button', { name: /产品体验小组.*2 条消息.*查看记录/ }).waitFor()
    await groupRow.click()
    await first.locator('.im-bubble').click({ button: 'right' })
    await actionMenu.getByRole('menuitem', { name: '多选', exact: true }).click()
    await page.getByRole('checkbox', { name: /较长的消息/ }).check()
    await forwardSelection.click()
    await bundledDialog.getByRole('radio', { name: '合并转发', exact: true }).press('ArrowRight')
    expect(await bundledDialog.getByRole('radio', { name: '逐条转发', exact: true }).isChecked()).toBe(true)
    await bundledDialog.getByRole('button', { name: '林知夏', exact: true }).click()
    await sendBundle.click()
    await bundledDialog.waitFor({ state: 'detached' })
    await selectionBar.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => (window as any).calls.find((call: any) => call.action === 'forward-each'))).toMatchObject({
      accountId: 'self', conversationId: 'direct:lin', sourceConversationId: 'group:team', messageIds: ['long', 'older'],
    })
    await page.getByRole('button', { name: '林知夏', exact: true }).click()
    await page.locator('[data-message-id=separate-forward-0] .im-bubble').waitFor()
    await page.locator('[data-message-id=separate-forward-1] .im-bubble').waitFor()
    await groupRow.click()
    await first.locator('.im-bubble').click({ button: 'right' })
    await actionMenu.getByRole('menuitem', { name: '多选', exact: true }).click()
    await page.getByRole('checkbox', { name: /较长的消息/ }).check()
    await selectionBar.getByRole('button', { name: '删除', exact: true }).click()
    const batchConfirm = page.getByRole('dialog', { name: '删除所选消息' })
    await batchConfirm.getByRole('button', { name: '取消', exact: true }).click()
    await selectionBar.getByText('已选 2 条消息', { exact: true }).waitFor()
    await selectionBar.getByRole('button', { name: '删除', exact: true }).click()
    await batchConfirm.getByRole('button', { name: '确认删除' }).click()
    await first.waitFor({ state: 'detached' })
    await second.waitFor({ state: 'detached' })
    await selectionBar.waitFor({ state: 'detached' })
    expect(await input.inputValue()).toBe('AI 已准备的本机草稿')

    await groupRow.click({ button: 'right' })
    const conversationMenu = page.getByRole('menu', { name: '产品体验小组会话操作' })
    await conversationMenu.getByRole('menuitem', { name: '删除会话' }).click()
    const conversationConfirm = page.getByRole('dialog', { name: '删除会话' })
    await conversationConfirm.getByRole('button', { name: '取消', exact: true }).click()
    await groupRow.waitFor()
    await groupRow.press('Shift+F10')
    await conversationMenu.getByRole('menuitem', { name: '删除会话' }).click()
    await conversationConfirm.getByRole('button', { name: '确认删除' }).click()
    await groupRow.waitFor({ state: 'detached' })
    await page.getByText('选择会话开始沟通', { exact: true }).waitFor()
    expect(await page.getByRole('button', { name: '陈予安', exact: true }).count()).toBe(1)
    await sidebarRail.evaluate((node: HTMLElement) => { node.dataset.dshSidebarWide = 'false' })
    await entry.hover()
    await quickSessions.getByRole('button', { name: '林知夏', exact: true }).click()
    await heading.getByText('林知夏', { exact: true }).waitFor()
    await quickSessions.waitFor({ state: 'detached' })
    expect(await sidebarRail.getAttribute('data-dsh-sidebar-wide')).toBe('false')
    expect(await page.evaluate(() => Reflect.get(window, 'calls').some((call: {action: string; conversationId?: string}) =>
      call.action === 'set-visible-thread' && call.conversationId === 'direct:lin'))).toBe(true)
  } finally { await browser.close() }
}, 30000)

it('shows accepted reports and jumps from group progress to the delivered attachment', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { Messages } from './src/preload/messaging/conversation'
    const ids = ['assistant-00000000-0000-4000-8000-000000000001','assistant-00000000-0000-4000-8000-000000000002','assistant-00000000-0000-4000-8000-000000000003']
    const conversationId = 'group:qa'
    const defaults = { conversationId, roomId: 'qa', createdAt: 1, status: 'sent', mentions: [], attachments: [] }
    const [lead, first, second] = ids.map((id, i) => ({ id, name: ['领队', '核对助手', '流程助手'][i] }))
    const dispatch = { ...defaults, id: 'dispatch', senderId: lead.id, senderName: lead.name, text: '已安排分工',
      mentions: [first.id, second.id], groupAssignments: [{ assistantId: first.id, task: '核对编号' }, { assistantId: second.id, task: '给出流程' }] }
    const report = { ...defaults, id: 'report', senderId: first.id, senderName: first.name, replyTo: dispatch.id, text: '编号已核对' }
    const trigger = { ...defaults, id: 'trigger', senderId: second.id, senderName: second.name, replyTo: dispatch.id,
      text: '流程已确认', groupContinuation: 'original', groupReportIds: [report.id, 'trigger'] }
    const final = { ...defaults, id: 'final', senderId: lead.id, senderName: lead.name, replyTo: trigger.id,
      text: '任务已交付', attachments: [{ id: 'artifact', name: '汇总.md', mime: 'text/markdown', size: 100 }] }
    const root = createRoot(document.getElementById('root'))
    window.stage = (stage, failures = 0, absent = '') => root.render(React.createElement(Messages, {
      group:true, accountId:'self', conversationId, people:[lead, first, second].filter(person => person.name !== absent),
      directory:{rooms:[{id:'qa'}], contacts:[]}, active:true, canSend:true,
      messages:[dispatch, { ...report, groupRunFailed: failures === 2 }, ...[
        { ...trigger, groupRunFailed: failures > 0 },
        stage === 4 ? { ...final, text: '@核对助手 请补充编号。', attachments: [] } :
        stage === 3 ? { ...dispatch, id: 'correction', replyTo: trigger.id, text: '@核对助手 请补充编号。@流程助手 请补充流程。' } :
        failures === 2 ? { ...final, text: '两位协作者超时，我先提供一份备选文字。', attachments: [] } : final,
      ].slice(0, stage)],
      canLoadEarlier:false, loadingEarlier:false, load:async()=>({bytes:null}), locateReply:async()=>false
    }))
    window.stage(0)
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(3500)
    await page.setContent('<div id="root"></div>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const progress = page.locator('[aria-label="协作进度"]')
    await progress.getByText('已回报 1/2').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(0, 0, '流程助手'))
    await progress.getByText('协作者已退群').waitFor()
    await progress.getByText('完成 1/2 · 未完成 1 项').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(0, 0, '领队'))
    await progress.getByText('派单智能体已退群').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(0))
    await progress.getByRole('button', { name: /核对助手/ }).click()
    await expect.poll(() => page.locator('[data-message-id="report"]').getAttribute('data-reply-highlight')).toBe('true')
    await page.evaluate(() => Reflect.get(window, 'stage')(1))
    await progress.getByText('已收齐回报 · 等待汇总').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(2))
    await progress.getByText('已交付 · 1 个附件').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(2, 0, '流程助手'))
    await progress.getByText('已交付 · 1 个附件').waitFor()
    await progress.getByRole('button', { name: '定位附件' }).click()
    await page.locator('[data-message-id="final"]').getByRole('button', { name: '预览 汇总.md' }).waitFor()
    await expect.poll(() => page.locator('[data-message-id="final"]').getAttribute('data-reply-highlight')).toBe('true')
    await page.evaluate(() => Reflect.get(window, 'stage')(2, 2))
    await progress.getByText('协作未完成', { exact: true }).waitFor()
    await progress.getByText('完成 0/2 · 未完成 2 项').waitFor()
    await progress.getByRole('button', { name: '查看处理结果' }).waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(2, 1))
    await progress.getByText('部分完成 · 1 个附件').waitFor()
    await progress.getByText('完成 1/2 · 未完成 1 项').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(3))
    await progress.first().getByText('已追加分工').waitFor()
    await progress.first().getByRole('button', { name: '查看追加分工' }).click()
    const correction = page.locator('[data-message-id="correction"]')
    await expect.poll(() => correction.getAttribute('data-reply-highlight')).toBe('true')
    expect(await correction.locator('.im-mentioned').allTextContents()).toEqual(['@核对助手', '@流程助手'])
    await progress.last().getByText('已回报 0/2').waitFor()
    await page.evaluate(() => Reflect.get(window, 'stage')(4))
    await page.getByText('核对助手 未派单，请在群里直接点名重试。').waitFor()
  } finally { await browser.close() }
}, 15000)

it('shows both audiences of a shared assistant thread and lets its owner reply from recents', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    const bot = { id:'assistant-11111111-1111-4111-8111-111111111111', name:'林知夏的数字分身', character:'paris',
      requesterId:'guest', ownerId:'owner' }
    const owner = { id:'owner',name:'林知夏' }, guest = { id:'guest',name:'周宁' }
    const self = window.ownerView ? owner : guest
    const room = { id:'shared', name:window.ownerView ? '周宁与林知夏的数字分身的会话' : '林知夏的数字分身',
      contactAssistant:bot, memberIds:['guest','owner'] }
    const conversationId = 'group:shared'
    const messages = [guest,bot,owner].map((p,i) => ({ id:'msg-'+i, conversationId, status:'sent',
      senderId:p.id, senderName:p===bot ? '林知夏的数字分身' : p.name, replyTo:i===2 ? 'msg-1' : undefined,
      text:['几点？','时间待定','下午三点'][i],
      createdAt:Date.now()+i, mentions:[], attachments:[] }))
    const snapshot = { status:'online', accountId:self.id, addedContactIds:[], unread:0, refreshedAt:Date.now(),
      directory:{ self,organization:{ id:'org',name:'组织' },contacts:[guest,owner],rooms:[room] },
      conversations:[{ id:conversationId, title:room.name, kind:'group', memberIds:room.memberIds,
        lastMessage:messages.at(-1), updatedAt:Date.now(), unread:0 }] }
    if (window.ownerView) {
      const second = { ...room, id:'second', name:'赵云与林知夏的数字分身的会话', memberIds:['visitor','owner'],
        contactAssistant:{...bot,id:'other-seat',requesterId:'visitor'} }
      snapshot.directory.rooms.push(second)
      snapshot.directory.contacts.push({id:'visitor', name:'赵云'})
      snapshot.unread=8
      snapshot.conversations[0].unread=2
      snapshot.conversations.push(
        {...snapshot.conversations[0], id:'group:second',title:second.name,memberIds:second.memberIds,unread:3},
        {id:'direct:guest',kind:'direct',title:'周宁',unread:3,updatedAt:Date.now()})
    }
    window.rename = () => {
      const name = window.ownerView ? '周宁与林海棠的数字分身的会话' : '林海棠的数字分身'
      messages.push({ ...messages[1], id:'msg-3', createdAt:messages[2].createdAt+1, text:'Paris 是旧称' })
      snapshot.directory = { ...snapshot.directory, rooms: [
        { ...room, name, contactAssistant:{ ...bot, name:'林海棠的数字分身', character:'apollo' } },
        ...snapshot.directory.rooms.slice(1)
      ] }
      snapshot.conversations[0] = { ...snapshot.conversations[0], title:name, lastMessage:messages.at(-1) }
      document.dispatchEvent(new Event('sherlock:messaging-changed'))
    }
    mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath:()=>'',copyText:async()=>{},request:async req=>{
        if (req.action==='mark-read') {
          const item = snapshot.conversations.find(c=>c.id===req.conversationId)
          snapshot.unread-=item.unread
          item.unread=0
          return {...snapshot}
        }
        if (req.action==='thread') return { conversationId,messages,draft:{ conversationId,text:'',attachments:[],mentions:[] } }
        if (req.action==='list-reactions') return {messages:[],recent:[]}
        if (req.action==='send') {
          window.sent=req
          return {...messages[2],id:'sent',text:req.text}
        }
        return structuredClone(snapshot)
      }
    }).open()
  ` }, bundle:true, format:'iife', write:false, loader:{'.png':'dataurl','.webp':'dataurl','.css':'text','.svg':'dataurl'} })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    for (const ownerView of [false,true]) {
      const page = await browser.newPage({ viewport:{ width:750, height:625 } })
      page.setDefaultTimeout(3000)
      await page.setContent('<!doctype html><style>body{margin:0;display:flex;height:100vh}aside{width:245px}main{flex:1;position:relative}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><button data-messaging-entry>聊天</button><div data-srb-navigation-scroll></div></aside><main class="pI_x6G_centerCol" data-pane="conversation"></main>')
      await page.evaluate((owner: boolean) => Reflect.set(window,'ownerView',owner), ownerView)
      await page.addScriptTag({content:bundle.outputFiles[0]!.text})
      const reception = page.locator('.im-sidebar').getByRole('button',{name:/^智能体接待/})
      if (ownerView) {
        await reception.waitFor()
        expect(await reception.getAttribute('aria-label')).toBe('智能体接待，2 个会话，5 条未读')
        expect(await page.locator('.im-recent strong').allTextContents()).toEqual(['智能体接待','周宁'])
        expect(await reception.locator('.im-session-text small').textContent()).toContain('下午三点')
        expect(await reception.locator('.im-session-unread').textContent()).toBe('5')
        expect(await reception.locator('.im-reception-icon').count()).toBe(1)
        expect(await reception.locator('time').textContent()).toBeTruthy()
        expect(await page.locator('.im-recent .im-session').evaluateAll((rows: HTMLElement[]) =>
          rows.map(row=>row.offsetHeight))).toEqual([56,56])
        const rail = page.locator('[data-dsh-sidebar-root]')
        await rail.evaluate((node: HTMLElement) => {
          document.documentElement.dataset.sidebarFilter = 'messaging'
          node.dataset.sidebarSessionOrder = 'directory'
          const shared = document.createElement('div')
          shared.dataset.srbSectionHeader = ''
          shared.textContent = '添加工作区'
          node.querySelector('[data-srb-navigation-scroll]')!.append(shared)
        })
        expect(await page.locator('.im-sidebar-section').count()).toBe(0)
        expect(await page.getByText('添加工作区').isVisible()).toBe(false)
        expect(await page.locator('.im-recent strong').allTextContents()).toEqual(['智能体接待','周宁'])
        await rail.evaluate((node: HTMLElement) => { node.dataset.dshSidebarWide='false' })
        await page.locator('[data-messaging-entry]').press('ArrowDown')
        const panel = page.getByRole('navigation',{name:'切换聊天会话'})
        const quickReception = panel.getByRole('button',{name:'智能体接待，5 条未读'})
        await quickReception.locator('strong').waitFor()
        expect(await panel.getByRole('button',{name:'私聊'}).count()).toBe(0)
        expect(await panel.locator('strong').allTextContents()).toEqual(['智能体接待','周宁'])
        await quickReception.press('Enter')
        await panel.getByText('赵云与林知夏的数字分身的会话').waitFor()
        expect(await panel.locator('strong').allTextContents()).toEqual(['周宁与林知夏的数字分身的会话','赵云与林知夏的数字分身的会话'])
        await panel.getByRole('button',{name:'返回最近会话'}).press('Enter')
        await quickReception.waitFor()
        await page.keyboard.press('Escape')
        await panel.waitFor({state:'detached'})
        await rail.evaluate((node: HTMLElement) => {
          node.dataset.dshSidebarWide='true'
        })
        expect(await page.getByText('添加工作区').isVisible()).toBe(false)
        await reception.click()
        const back = page.getByRole('button',{name:'返回最近会话'})
        await back.waitFor()
        expect(await page.getByText('添加工作区').isVisible()).toBe(false)
        await rail.evaluate((node: HTMLElement) => { node.dataset.sidebarSessionOrder='recent' })
        expect(await page.getByText('添加工作区').isVisible()).toBe(false)
        const rowBox = await page.locator('.im-reception-rows .im-session').first().boundingBox()
        expect(await back.boundingBox()).toMatchObject({x:rowBox!.x, width:rowBox!.width, height:44})
        expect(await page.locator('.im-sidebar .im-session strong').allTextContents()).toEqual(['周宁与林知夏的数字分身的会话','赵云与林知夏的数字分身的会话'])
        expect(await page.locator('.im-reception-rows').evaluate((el: HTMLElement)=>getComputedStyle(el).borderBottomWidth)).toBe('0px')
        expect(await page.locator('.im-reception-agent .im-digital-avatar').count()).toBe(2)
        expect(await page.locator('.im-reception-rows .im-session-avatar > .im-avatar').allTextContents()).toEqual(['周','赵'])
        await page.getByRole('button',{name:'周宁与林知夏的数字分身的会话，2 条未读'}).click()
        await page.getByRole('button',{name:'周宁与林知夏的数字分身的会话',exact:true}).waitFor()
        await back.click({position:{x:rowBox!.width - 8, y:36}})
        await reception.waitFor()
        expect(await reception.getAttribute('aria-label')).toBe('智能体接待，2 个会话，3 条未读')
        expect(await page.locator('.im-reception-rows').count()).toBe(0)
        await page.getByText(/以本人身份回复/).waitFor()
        await reception.click()
        expect(await page.getByRole('button',{name:'赵云与林知夏的数字分身的会话，3 条未读'}).count()).toBe(1)
      } else {
        await page.getByRole('button',{name:'林知夏的数字分身',exact:true}).click()
        expect(await reception.count()).toBe(0)
      }
      await page.getByText(ownerView ? /以本人身份回复/ : /智能体主人可查看/).waitFor()
      expect(await page.locator('.im-sender').allTextContents()).toEqual(ownerView ? ['周宁','林知夏的数字分身'] : ['林知夏的数字分身','林知夏'])
      expect(await page.getByRole('button',{name:'群资料和成员'}).count()).toBe(0)
      await page.evaluate(() => Reflect.get(window, 'rename')())
      const title = ownerView ? '周宁与林海棠的数字分身的会话' : '林海棠的数字分身'
      await page.locator('.workspace-app-title').filter({hasText:title}).waitFor()
      const renamed = page.locator('.im-sidebar .im-session').filter({hasText:title})
      expect(await renamed.locator('small').textContent()).toBe('林海棠的数字分身：Paris 是旧称')
      expect(await renamed.locator('.im-digital-avatar').count()).toBe(1)
      await expect.poll(() => page.locator('.im-sender').allTextContents()).toEqual(ownerView
        ? ['周宁','林海棠的数字分身','林海棠的数字分身'] : ['林海棠的数字分身','林知夏','林海棠的数字分身'])
      const old = page.locator('[data-message-id="msg-1"]')
      expect(await old.locator('.im-sender').textContent()).toBe('林海棠的数字分身')
      expect(await old.locator('.im-message-avatar .im-digital-avatar').count()).toBe(1)
      expect(await page.locator('.im-quote').textContent()).toBe('林海棠的数字分身 · 时间待定')
      if (!ownerView) { await page.close(); continue }
      expect(await page.locator('.im-reception-rows .im-session strong').allTextContents()).toEqual([title,'赵云与林知夏的数字分身的会话'])
      const first = page.locator('[data-message-id="msg-0"]')
      await first.locator('.im-bubble').hover()
      const bar = first.locator('.im-hover-actions')
      await expect.poll(() => bar.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('1')
      await first.getByRole('button',{name:'回复',exact:true}).click()
      const input = page.getByRole('textbox',{name:'输入消息'})
      await input.fill('改成四点')
      await input.press('Enter')
      await expect.poll(() => page.evaluate(() => Reflect.get(window,'sent'))).toMatchObject({
        conversationId:'group:shared', text:'改成四点', replyTo:'msg-0'
      })
    }
  } finally { await browser.close() }
}, 15000)

it('opens the contact assistant only from the direct chat header and keeps recent timestamps visible', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { mountFloatingSurfaces } from './src/preload/floating-surfaces'
    import { mountWorkspaceTopbarStyles } from './src/preload/workspace-topbar'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    mountWorkspaceTopbarStyles(document)
    mountFloatingSurfaces(document)
    const bot = {id:'assistant-seat', name:'Athena', character:'athena', ownerId:'lin', requesterId:'me'}
    const room = {id:'shared', memberIds:['me','lin'], name:'林知夏的Athena', contactAssistant:bot}
    const dm = {id:'direct:lin',title:'林知夏',kind:'direct',memberIds:room.memberIds,updatedAt:Date.now(),unread:2}
    const shared = {...dm, id:'group:shared',kind:'group',title:room.name,unread:0}
    const snapshot = {status:'online',accountId:'me',addedContactIds:[],unread:2,refreshedAt:Date.now(),
      conversations:[dm,shared,{...dm,id:'direct:wu',title:'吴青',memberIds:['me','wu'],unread:0}],
      directory:{self:{id:'me',name:'齐安'},organization:{id:'team',name:'设计'},
        contacts:[{id:'lin',name:'林知夏'},{id:'wu',name:'吴青'}],rooms:[room],contactAssistants:[bot]}}
    window.opens = []
    mountMessagingWorkspace(document,new WorkspaceSurfaceHost(document),{
      filePath:()=>'',copyText:async()=>{},request:async req=>{
        if(req.action==='open-contact-assistant'){window.opens.push(req);return shared}
        if(req.action==='thread')return {conversationId:req.conversationId,messages:[],
          draft:{conversationId:req.conversationId,text:'',mentions:[],attachments:[]}}
        if(req.action==='list-reactions')return {messages:[],recent:[]}
        return snapshot
      }
    }).open()
  ` }, bundle:true, format:'iife', write:false, loader:{'.png':'dataurl','.webp':'dataurl','.css':'text','.svg':'dataurl'} })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({viewport:{width:660,height:620}})
    page.setDefaultTimeout(3500)
    await page.setContent(`<!doctype html><style>body{margin:0;display:flex;height:100vh}aside{width:210px}main{flex:1;position:relative}</style>
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside>
      <main class="pI_x6G_centerCol" data-pane="conversation"></main>`)
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    const row = page.getByRole('button',{name:'林知夏，2 条未读'})
    const shortcut = page.locator('.im-recent .im-contact-assistant-shortcut')
    const top = page.locator('.im-header .im-contact-assistant-shortcut')
    const time = row.locator('time')
    await time.waitFor()
    await row.hover()
    expect(await shortcut.count()).toBe(0)
    expect(await time.isVisible()).toBe(true)
    const title = page.locator('.im-header .workspace-app-title')
    await row.click()
    await top.waitFor()
    expect(await top.locator('.im-digital-avatar').count()).toBe(1)
    expect(await top.evaluate((el: Element) => el.getBoundingClientRect().right <= el.nextElementSibling!.getBoundingClientRect().left)).toBe(true)
    await page.getByRole('tab',{name:'文件',exact:true}).click()
    await top.hover()
    await page.getByRole('tooltip',{name:'林知夏的主智能体'}).waitFor()
    await top.click()
    await title.filter({hasText:'林知夏的Athena'}).waitFor()
    const action = {action:'open-contact-assistant',accountId:'me',ownerId:'lin'}
    expect(await page.evaluate(() => Reflect.get(window,'opens'))).toEqual([action])
    await page.getByRole('button',{name:'吴青',exact:true}).click()
    await title.filter({hasText:'吴青'}).waitFor()
    expect(await top.count()).toBe(0)
  } finally { await browser.close() }
}, 15000)
