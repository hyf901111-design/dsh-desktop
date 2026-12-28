import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

const boot = `
import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
import { mountResearchBoardNotifications } from './src/preload/research-board-notifications-ui'
import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
const host = new WorkspaceSurfaceHost(document)
const now = Date.now()
const person = { id: 'peer', name: '同事' }
const conversation = { id: 'direct:peer', kind: 'direct', title: person.name, memberIds: ['self','peer'],
  unread: 0, updatedAt: now - 30000 }
let draft = { conversationId: conversation.id, text: '', mentions: [], attachments: [] }
let talks = []
const snapshot = () => structuredClone({
  accountId:'self', status:'online', addedContactIds:[], unread:talks.filter(t => t.unread).length,
  directory:{ self:{ id:'self',name:'我' }, organization:{ id:'org',name:'本地演练' }, contacts:[person],rooms:[] },
  conversations:[conversation], talks, refreshedAt:now
})
window.commands=[]
const app = mountMessagingWorkspace(document, host, {
  filePath:()=>'', copyText:async()=>{},
  async request(command) {
    window.commands.push(command)
    const {action, conversationId} = command
    if (action==='thread') return { conversationId, messages:[], draft }
    if (action==='save-draft') return draft={...draft,text:command.text}
    if (action==='read-talks') {
      for (const item of command.items) {
        const talk = talks.find(t => t.id===item.id && t.revision===item.revision)
        if(talk) talk.unread=false
      }
      app.changed()
    }
    if (action==='set-visible-thread') return {ok:true}
    if (action==='list-reactions') return { messages: [], recent: [] }
    return snapshot()
  }
})
mountResearchBoardNotifications(document,{
  subscribe:()=>()=>{},getSnapshot:async()=>({
    eventSeq:1,account:{ status:'ready',generation:1,user:{ userId:'self', username:'示例用户' } },
    notifications:{ notifications:[],unreadCount:0,pendingCount:0,cursor:0 }
  }),
  invoke:()=>{throw Error('Theater receipts must not be sent to board services')}
},undefined,undefined,app.announcements)
window.openChat = () => app.open()
window.announce = (id, title, kind, revision) => {
  const startsAt = Math.ceil((now / 1000 + 86400 * id) / 3600) * 3600
  talks = [{id,title,kind,revision,organization:'本地演练',updatedAt:Math.floor(now/1000) + revision,
    speaker:'林知夏', startsAt, endsAt:startsAt+3600,unread:true}, ...talks.filter(t => t.id !== id)]
  app.changed()
}
`

it('opens a theater reminder from the bell in one read-only announcement feed and preserves personal chat drafts', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: boot },
    bundle: true,
    format: 'iife',
    write: false,
    loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' },
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 930, height: 668 }, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.setDefaultTimeout(5500)
    page.on('pageerror', (e: Error) => errors.push(e.message))
    await page.route('**/*', (r: any) =>
      r.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html data-odyssey-theme="dark" data-theme="dark">
      <style>
        body{margin:0;display:flex;height:100vh;font:14px system-ui;background:#151515;color:#eee}
        aside{display:flex;flex-direction:column;width:258px;flex:none;padding:15px 8px}
        [data-srb-navigation-scroll]{flex:1;display:flex;min-height:0;flex-direction:column}
        footer{height:36px}main{flex:1;min-width:0;position:relative}
        .workspace-app-title{display:flex;gap:8px;align-items:center}
        .srb-bell{width:32px;height:32px}
        html[data-odyssey-theme=light] body{background:#f7f7f7;color:#262728}
      </style>
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div>
      <footer data-dsh-sidebar-footer><div data-research-board-bell-host></div></footer></aside>
      <main class="pI_x6G_centerCol" data-pane="conversation"></main></html>`,
      }),
    )
    await page.goto('http://localhost/')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const screenshot = async (name: string) => {
      if (!process.env.OFFICE_SHOTS) return
      await mkdir(process.env.OFFICE_SHOTS, { recursive: true })
      await page.screenshot({ path: join(process.env.OFFICE_SHOTS, name + '.png') })
    }
    const alert = (id: number, title: string, kind = 'reserve', revision = 1) =>
      page.evaluate((args: unknown[]) => (window as any).announce(...args), [id, title, kind, revision])
    const bell = page.locator('.srb-bell')
    const system = page.locator('.im-recent button[title="公告"]')
    const peer = page.locator('.im-recent button[title="同事"]')
    const field = page.locator('.im-composer textarea')
    const feed = page.locator('.im-announcements')
    await bell.waitFor()
    await alert(1, '研究交流会')
    await page.locator('.srb-bell[data-unread=true]').waitFor()
    await bell.click()
    const notice = page.locator('[data-theater-talk="1"]')
    await notice.waitFor()
    await screenshot('center')
    await notice.locator('.srb-notification-subtitle').click()
    await feed.getByText('研究交流会').waitFor()
    await page.locator('.srb-bell[data-unread=false]').waitFor()
    expect(await system.count()).toBe(1)
    expect(await page.locator('.im-composer').count()).toBe(0)
    expect(await feed.innerText()).toContain('北京时间')
    await peer.click()
    await field.fill('尚未发送的草稿')
    await alert(2, '交流分享 · 风景摄影')
    await system.locator('.im-session-unread').waitFor()
    expect(await page.locator('.im-recent .im-session').first().getAttribute('title')).toBe('公告')
    await screenshot('unread')
    await system.click()
    await page.locator('.srb-bell[data-unread=false]').waitFor()
    expect(await feed.locator('article').count()).toBe(2)
    await screenshot('chat')
    await alert(1, '研究交流会', 'withdraw', 2)
    await feed.getByText('演讲取消').waitFor()
    expect(await feed.locator('article').count()).toBe(2)
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = document.documentElement.dataset.theme = 'light'
    })
    await page.setViewportSize({ width: 630, height: 540 })
    await page.locator('.im-workspace[data-dark=false]').waitFor()
    await screenshot('narrow')
    await peer.click()
    await expect.poll(() => field.inputValue()).toBe('尚未发送的草稿')
    await alert(2, '研究如何服务于日常决策', 'edit', 2)
    await page.locator('.srb-bell[data-unread=true]').waitFor()
    await bell.click()
    await page.locator('[data-theater-talk="2"] .srb-notification-mark-read').click()
    await page.locator('.srb-bell[data-unread=false]').waitFor()
    expect(await system.locator('.im-session-unread').count()).toBe(0)
    expect(await field.inputValue()).toBe('尚未发送的草稿')
    const commands = await page.evaluate(() => (window as any).commands)
    expect(commands.filter((q: any) => q.action === 'read-talks').map((q: any) => q.items)).toEqual([
      [{ id: 1, revision: 1 }],
      [{ id: 2, revision: 1 }],
      [{ id: 1, revision: 2 }],
      [{ id: 2, revision: 2 }],
    ])
    expect(commands.filter((q: any) => q.conversationId === 'system:announcements' || q.action === 'send')).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 35000)
