import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('shows each shared organization and opens contacts from a secondary organization', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {mountMessagingWorkspace} from './src/preload/messaging/workspace'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'

    const primary = {id:'fund', name:'易方达基金管理有限公司'}
    const secondary = {id:'lab', name:'炸鸡汉堡研究所'}
    const people = [{id:'lin', name:'林知夏', organizationIds:['fund']},
      {id:'chen', name:'陈予安', organizationIds:['lab']}, {id:'qi', name:'齐安', organizationIds:['fund','lab']}]
    const now = Date.now()
    const conversation = {id:'direct:chen', title:'陈予安', kind:'direct', memberIds:['tester','chen'], updatedAt:now, unread:0}
    const snapshot = {status:'online', accountId:'tester', addedContactIds:[], conversations:[], refreshedAt:now, unread:0,
      directory:{self:{id:'tester', name:'本地测试账号'}, organization:primary, organizations:[primary, secondary],
        contacts:people, externalContacts:[], rooms:[]}}
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath:()=>'', copyText:async()=>{}, request:async request => {
        switch (request.action) {
          case 'snapshot': case 'refresh': case 'mark-read': return snapshot
          case 'create-direct':
            if (request.userId !== 'chen') throw Error('Unexpected contact '+request.userId)
            snapshot.conversations = [conversation]
            return conversation
          case 'thread': return {conversationId:conversation.id,
            draft:{conversationId:conversation.id, text:'', attachments:[], mentions:[]},
            messages:[{id:'m1', conversationId:conversation.id, senderId:'chen', senderName:'陈予安',
              text:'你收到第二个组织的消息了。', mentions:[], attachments:[], createdAt:now, status:'sent'}]}
          default: throw Error('Unexpected IPC '+request.action)
        }
      }
    })
    window.previewLegacyOrganizationDirectory = () => {
      snapshot.directory.contacts = people.map(({id, name}) => ({id, name}))
      app.changed()
    }
    app.open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
    await page.setContent(`<!doctype html><style>
      body{display:flex;height:100vh;margin:0}[data-dsh-sidebar-root]{width:262px}.pI_x6G_centerCol{flex:1}
      </style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside>
      <main class="pI_x6G_centerCol" data-pane="conversation"></main>`)
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    await expect.poll(() => page.locator('.im-contacts .im-org-label').allTextContents()).toEqual([
      '易方达基金管理有限公司', '炸鸡汉堡研究所'
    ])
    const primary = page.getByRole('region', { name: '易方达基金管理有限公司', exact: true })
    const secondary = page.getByRole('region', { name: '炸鸡汉堡研究所', exact: true })
    expect(await primary.getByRole('button', { name: '林知夏', exact: true }).count()).toBe(1)
    expect(await primary.getByRole('button', { name: '齐安', exact: true }).count()).toBe(1)
    expect(await primary.getByRole('button').count()).toBe(2)
    expect(await secondary.getByRole('button', { name: '陈予安', exact: true }).count()).toBe(1)
    expect(await secondary.getByRole('button', { name: '齐安', exact: true }).count()).toBe(1)
    expect(await secondary.getByRole('button').count()).toBe(2)

    await page.getByRole('button', { name: '搜索联系人', exact: true }).click()
    await page.getByRole('textbox', { name: '搜索联系人', exact: true }).fill('陈')
    expect(await primary.count()).toBe(0)
    await secondary.getByRole('button', { name: '陈予安', exact: true }).click()
    await page.getByRole('button', { name: '查看陈予安的资料', exact: true }).click()
    const profile = page.getByRole('dialog', { name: '用户资料' })
    expect(await profile.getByText('炸鸡汉堡研究所', { exact: true }).isVisible()).toBe(true)
    expect(await profile.getByText('易方达基金管理有限公司', { exact: true }).count()).toBe(0)

    await page.keyboard.press('Escape')
    await page.evaluate(() => (window as any).previewLegacyOrganizationDirectory())
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    expect(await primary.isVisible()).toBe(true)
    expect(await secondary.isVisible()).toBe(true)
    expect(await secondary.getByRole('button').count()).toBe(0)
    const ungrouped = page.getByRole('region', { name: '组织联系人', exact: true })
    await ungrouped.getByRole('button', { name: '陈予安', exact: true }).waitFor()
    expect(await ungrouped.getByRole('button').count()).toBe(3)
  } finally {
    await browser.close()
  }
}, 15_000)
