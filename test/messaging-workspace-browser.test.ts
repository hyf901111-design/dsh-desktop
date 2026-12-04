import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('uses the native sidebar and routes files and fixed AI chat to the shared right screen', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {mountMessagingWorkspace} from './src/preload/messaging/workspace'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    import {mountNavigationShortcuts} from './src/preload/navigation-shortcuts'
    import {installKnowledgeSidebar} from './scripts/lib/knowledge-client.mjs'
    window.dshDesktop={knowledgeFilePreview:async()=>undefined}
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
      activateTab:id=>{state.splits.active=id;sync()},
      setPanelState:next=>{state.panelOpen=next.open;sync()},
      getTab:()=>undefined,
    }})

    const now = Date.now()
    const file = { id:'image', name:'走查截图.png', size:1024, mime:'image/png' }
    const annotated = {...file,id:'annotated',name:'走查截图（已标注）.png'}
    const pdf = { id:'11111111-2222-4333-8444-555555555555', name:'体验走查清单.pdf', size:2000, mime:'application/pdf' }
    const group = 'group:team'
    const people = [{id:'lin',name:'林知夏'},{id:'chen',name:'陈予安'}]
    const conversations = [{id:group,kind:'group',title:'产品体验小组',memberIds:['self','lin','chen'],updatedAt:now,unread:1}]
    const messages = [
      {id:'older',senderId:'lin',senderName:'林知夏',roomId:'team',conversationId:group,text:'这是体验走查的文件和截图。',mentions:[],attachments:[pdf],createdAt:now-10000,status:'sent'},
      {id:'short',senderId:'self',senderName:'我',roomId:'team',conversationId:group,text:'好，清单整理完我发你。',mentions:[],attachments:[file],createdAt:now,status:'sent'},
    ]
    conversations[0].lastMessage = messages[1]
    const drafts = new Map()
    window.calls = []
    const snapshot = () => ({ accountId:'self',status:'online',conversations,unread:conversations[0].unread,refreshedAt:now,
      directory:{self:{id:'self',name:'我'},organization:{id:'org',name:'易沟通验收组织'},contacts:people,rooms:[{id:'team',name:'产品体验小组',memberIds:['self','lin','chen']}]} })
    const draft = id => drafts.get(id) ?? {conversationId:id,attachments:[],text:'',mentions:[]}
    const host = new WorkspaceSurfaceHost(document)
    const app = mountMessagingWorkspace(document,host,{
      copyText: async text=> {window.copied=text},
      filePath:()=> '',
      request: async input => {
        window.calls.push(input)
        const id = input.conversationId
        switch(input.action) {
          case 'snapshot': case 'refresh': return snapshot()
          case 'mark-read': conversations[0].unread=0;return snapshot()
          case 'thread': return {conversationId:id,draft:draft(id),messages:id===group ? messages : []}
          case 'create-direct': {
            const contact=people.find(p=>p.id===input.userId)
            const result={id:'direct:'+contact.id,kind:'direct',title:contact.name,memberIds:['self',contact.id],updatedAt:0,unread:0}
            conversations.push(result);return result
          }
          case 'save-draft': drafts.set(id,{...draft(id),text:input.text,replyTo:input.replyTo,mentions:input.mentions});return draft(id)
          case 'capture-screenshot': drafts.set(id,{...draft(id),attachments:[file]});return draft(id)
          case 'replace-draft-attachment': drafts.set(id,{...draft(id),attachments:[annotated]});return draft(id)
          case 'send': {
            const outgoing={...messages[1],id:'new',text:input.text,replyTo:input.replyTo,mentions:input.mentions,
              attachments:draft(id).attachments,createdAt:now+1}
            messages.push(outgoing);drafts.delete(id);return outgoing
          }
          case 'preview-attachment': {
            return {attachment:file,bytes:new Uint8Array(await (await fetch('/fixture.png')).arrayBuffer())}
          }
          default: throw Error('Unexpected IPC '+input.action)
        }
      },
    })
    mountNavigationShortcuts(document,{read:()=>({side:['browser','research','spreadsheet']}),save:()=>true,open:id=>id==='messaging'&&app.open()})
  ` }, bundle: true, format: 'iife', write: false, loader: { '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 840 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(6000)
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
      [data-srb-navigation-scroll]{width:100%}
      .hHd-Xa_newSessionGroup{display:flex;align-items:center;gap:8px;margin:52px 0 8px}
      .hHd-Xa_newSessionGroup>button{width:36px;height:36px;flex:none}
      .pI_x6G_centerCol{background:#1f1f1f;flex:1;min-width:0}
      #odyssey-right-workspace-panel{width:340px;flex:none;background:#242424;padding:12px;border-radius:16px}
      [data-dsh-sidebar-wide=true] [data-sidebar-home],[data-dsh-sidebar-wide=false] [data-sidebar-chat-entry]{display:none}
      [data-dsh-sidebar-wide=false] .hHd-Xa_newSessionGroup{flex-direction:column;align-items:flex-start}
      </style>
      <body data-ds-dark-theme><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true">
        <div class="hHd-Xa_newSessionGroup">
          <button data-sidebar-home>主页</button><button data-sidebar-chat-entry>新建</button><div class="st-more-zone"></div>
        </div><div data-srb-navigation-scroll><div id="native-history">客户端原会话</div></div>
      </aside><main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="home">现有客户端工作区</article></main><aside id="odyssey-right-workspace-panel" aria-label="客户端右侧屏" hidden></aside></body>` }))
    await page.goto('https://messaging.test/')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const entry = page.getByRole('button', { name: '易沟通', exact: true })
    expect(await entry.evaluate((node: HTMLElement) => node.previousElementSibling?.hasAttribute('data-sidebar-chat-entry'))).toBe(true)
    await page.locator('[data-dsh-sidebar-root]').evaluate((node: HTMLElement) => { node.dataset.dshSidebarWide = 'false' })
    await expect.poll(() => entry.evaluate((node: HTMLElement) => node.previousElementSibling?.hasAttribute('data-sidebar-home'))).toBe(true)
    await page.locator('[data-dsh-sidebar-root]').evaluate((node: HTMLElement) => { node.dataset.dshSidebarWide = 'true' })
    await entry.click()
    expect(await page.locator('#native-history').isVisible()).toBe(false)
    const dock = page.getByRole('complementary', { name: '客户端右侧屏' })
    expect(await dock.getByRole('button', { name: '对话', exact: true }).getAttribute('aria-pressed')).toBe('true')
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    expect(await page.getByText('易沟通验收组织', { exact: true }).isVisible()).toBe(true)
    await page.getByRole('tab', { name: '最近会话' }).click()
    await page.getByRole('button', { name: /产品体验小组/ }).click()

    const outgoing = page.locator('[data-message-id=short]')
    const bubble = outgoing.locator('.im-bubble')
    await bubble.waitFor()
    expect(await outgoing.locator('.im-avatar').count()).toBe(1)
    expect(await page.locator('[data-message-id=older] .im-bubble').count()).toBe(1)
    expect(await bubble.evaluate((node: HTMLElement) => node.offsetHeight)).toBe(50)
    expect((await outgoing.locator('.im-file-card').boundingBox())!.y).toBeLessThan((await bubble.boundingBox())!.y)
    expect(await page.locator('.im-session').first().evaluate((node: HTMLElement) => node.offsetHeight)).toBe(56)

    await bubble.click({ button: 'right' })
    await page.getByRole('menuitem', { name: '复制文字' }).click()
    expect(await page.evaluate(() => (window as any).copied)).toBe('好，清单整理完我发你。')
    await bubble.hover()
    await outgoing.getByRole('button', { name: '回复', exact: true }).click()
    expect(await page.getByText('回复 我 · 好，清单整理完我发你。', { exact: true }).isVisible()).toBe(true)
    const input = page.getByRole('textbox', { name: '输入消息' })
    const oneLine = (await input.boundingBox())!.height
    await input.fill('第一行\n第二行\n第三行')
    expect((await input.boundingBox())!.height).toBeGreaterThan(oneLine + 20)
    await input.fill('@林')
    await page.getByRole('button', { name: '林知夏', exact: true }).click()
    await page.getByRole('button', { name: '截图与录屏', exact: true }).click()
    await page.getByRole('button', { name: '截图', exact: true }).click()
    await page.getByRole('button', { name: '移除 走查截图.png' }).waitFor()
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
    expect(await page.evaluate(() => (window as any).calls.find((call: any) => call.action === 'send').attachmentIds)).toEqual(['annotated'])

    await page.getByRole('tab', { name: '文件', exact: true }).click()
    expect(await page.getByText('文件名', { exact: true }).isVisible()).toBe(true)
    await page.getByRole('button', { name: '预览 体验走查清单.pdf' }).click()
    const editor = dock.getByRole('button', { name: '体验走查清单.pdf', exact: true })
    expect(await editor.getAttribute('data-tab-type')).toBe('editor')
    expect(await editor.getAttribute('aria-pressed')).toBe('true')
    expect(await page.locator('.im-preview').count()).toBe(0)
    expect(await dock.getByRole('button', { name: '对话', exact: true }).count()).toBe(1)
    const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if (evidence) {
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: join(evidence, 'shared-right-preview-tab.png') })
    }
    await dock.getByRole('button', { name: '对话', exact: true }).click()
    expect(await editor.getAttribute('aria-pressed')).toBe('false')
    await page.getByRole('tab', { name: '对话', exact: true }).click()
    if (evidence) await page.screenshot({ path: join(evidence, 'chat.png') })
  } finally { await browser.close() }
}, 30000)
