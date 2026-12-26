import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('groups names by initial, independently collapses organizations and finds contacts in a collapsed organization', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {mountMessagingWorkspace} from './src/preload/messaging/workspace'
    import {mountFloatingSurfaces} from './src/preload/floating-surfaces'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'

    const primary = {id:'fund', name:'易方达基金管理有限公司'}
    const secondary = {id:'lab', name:'炸鸡汉堡研究所'}
    const people = [{id:'lin', name:'林知夏', organizationIds:['fund']},
      {id:'chen', name:'陈予安', organizationIds:['lab']}, {id:'qi', name:'齐安', organizationIds:['fund','lab']},
      {id:'numeric', name:'42号', organizationIds:['fund']}, {id:'shan', name:'单小满', organizationIds:['fund']},
      {id:'ling', name:'林知果', organizationIds:['fund']}, {id:'emile', name:'Émile', organizationIds:['fund']}]
    const now = Date.now()
    const athena = {id:'athena:personal', title:'Athena', kind:'direct', memberIds:['tester','athena:personal'], updatedAt:0, unread:0}
    let assistantProfile = { character:'athena', name:'本地测试账号的数字分身', persona:'' }
    const childId = 'athena:11111111-1111-4111-8111-111111111111'
    const roomAssistantId = 'assistant-22222222-2222-4222-8222-222222222222'
    const groupId = 'group:room-test'
    let childProfile
    let personalMessages = []
    let athenaPending = false
    let finishAthenaReply
    let groupAssistantTyping = []
    let groupMessages = [{id:'group-reply', conversationId:groupId, senderId:roomAssistantId, senderName:'本地测试账号的资料助手',
      text:'## 方案\\n\\n1. **群里可见的回复**，见 [资料](https://example.com/reference)。', mentions:[], attachments:[], createdAt:now, status:'sent'}]
    const conversation = {id:'direct:chen', title:'陈予安', kind:'direct', memberIds:['tester','chen'], updatedAt:now, unread:0}
    const newContactChat = {id:'direct:lin', title:'林知夏', kind:'direct', memberIds:['tester','lin'], updatedAt:now, unread:0}
    const selfChat = {id:'direct:tester', title:'本地测试账号', kind:'direct', memberIds:['tester'], updatedAt:now, unread:0}
    const selfMessages = []
    let contactPicture
    const snapshot = {status:'online', accountId:'tester', assistant: assistantProfile, addedContactIds:[], conversations:[athena], refreshedAt:now, unread:0,
      directory:{self:{id:'tester', name:'本地测试账号'}, organization:primary, organizations:[primary, secondary], cloudKnowledge:true,
        assistantCloudSkills:true, assistantSkillCatalog:{ native:['builtin:report'], instructions:true },
        contacts:people, externalContacts:[], rooms:[], contactAssistants:[{ ownerId:'lin', name:'Athena', character:'athena' }]}}
    window.addEventListener('sherlock:account-state-request', () => {
      window.dispatchEvent(new CustomEvent('sherlock:account-state', { detail: { accountId: 'tester' } }))
      window.accountListening = true
    })
    const app = mountMessagingWorkspace(document, new WorkspaceSurfaceHost(document), {
      filePath:()=>'', copyText:async()=>{}, request:async request => {
        switch (request.action) {
          case 'snapshot': case 'refresh': case 'mark-read': return { ...snapshot }
          case 'athena-profile': return request.assistantId === childId ? childProfile : assistantProfile
          case 'athena-models': return [
            {id:'ework-ark', name:'EWork', models:[{id:'deepseek-v4.1-flash',name:'DeepSeek V4.1 Flash'},{id:'doubao-test',name:'豆包验收模型'}]},
            {id:'custom/provider', name:'本地模型', models:[{id:'doubao-test',name:'自定义聊天模型'}]}
          ]
          case 'athena-skills': return [
            { id:'builtin:report', name:'报告制作', description:'生成报告', enabled:true },
            { id:'builtin:analysis', name:'数据分析', description:'核对数据', enabled:true },
            { id:'skill-notes', name:'会议小结', description:'整理会议纪要', enabled:true, portableInstructions:true },
            { id:'builtin:disabled', name:'已停用技能', description:'', enabled:false }]
          case 'athena-knowledge-folders': return [{ id:'33333333-3333-4333-8333-333333333333', name:'群用参考资料' }]
          case 'save-athena-profile':
            if (request.accountId !== snapshot.accountId) throw Error('Account has changed')
            if (request.assistantId === childId) {
              childProfile = request.profile
              for (const room of snapshot.directory.rooms) {
                const seat = room.assistants.find(item => item.profileId === childId)
                if (seat) seat.groupMentionEnabled = childProfile.groupMentionEnabled === false ? false : undefined
              }
              return childProfile
            }
            assistantProfile = request.profile
            athena.title = assistantProfile.name
            snapshot.assistant = { character: assistantProfile.character, name: assistantProfile.name, appearance: assistantProfile.appearance }
            return assistantProfile
          case 'create-assistant': {
            childProfile = request.profile
            snapshot.subAssistants = [{ id: childId, name: childProfile.name, character: childProfile.character }]
            const child = { ...athena, id: childId, title: childProfile.name, memberIds: ['tester', childId], lastMessage: undefined }
            snapshot.conversations = [...snapshot.conversations, child]
            return child
          }
          case 'remove-assistant':
            if (request.assistantId !== childId) throw Error('Only the synthetic child can be removed')
            snapshot.subAssistants = []
            snapshot.conversations = snapshot.conversations.filter(item => item.id !== childId)
            childProfile = undefined
            return { ...snapshot }
          case 'create-group': {
            if (request.userIds.join() !== 'chen' || request.assistantIds.join() !== childId) throw Error('Wrong room roster')
            const room = { id:'room-test', name:request.title, memberIds:['tester','chen'], ownerId:'chen',
              assistants:[{ id:roomAssistantId, name:'本地测试账号的'+childProfile.name, profileId:childId, character:childProfile.character, ownerId:'tester' }] }
            snapshot.directory = { ...snapshot.directory, rooms:[room] }
            const group = { id:groupId, title:room.name, kind:'group', memberIds:room.memberIds, ownerId:room.ownerId, updatedAt:now, unread:0 }
            snapshot.conversations = [...snapshot.conversations, group]
            return group
          }
          case 'manage-group': {
            if (request.change.operation !== 'remove' || request.change.memberId !== roomAssistantId)
              throw Error('Expected removal of own assistant only')
            const room = { ...snapshot.directory.rooms[0], assistants:[] }
            snapshot.directory = { ...snapshot.directory, rooms:[room] }
            return room
          }
          case 'contact-avatar':
            if (request.accountId !== 'tester' || request.personId !== 'chen' || request.revision !== people[1].avatarRevision) return {}
            return { image: contactPicture }
          case 'create-direct':
            const direct = { chen: conversation, lin: newContactChat, tester: selfChat }[request.userId]
            if (!direct) throw Error('Unexpected contact '+request.userId)
            snapshot.conversations = [...snapshot.conversations.filter(item => item.id !== direct.id), direct]
            return direct
          case 'save-draft': case 'set-visible-thread': return { ok:true }
          case 'send': {
            if (request.conversationId === selfChat.id) {
              const outgoing = { id:'self-1', senderId:'tester', senderName:selfChat.title, text:request.text,
                createdAt:now, conversationId:selfChat.id, status:'sent', mentions:[], attachments:[] }
              selfMessages.push(outgoing)
              return outgoing
            }
            if (request.conversationId === groupId) {
              if (request.replyTo !== 'group-reply') throw Error('Expected a reply to the group assistant')
              const outgoing = {id:'group-follow-up', conversationId:groupId, senderId:'tester', senderName:selfChat.title,
                text:request.text, replyTo:request.replyTo, mentions:[], attachments:[], createdAt:now+1, status:'sent'}
              groupMessages = [...groupMessages, outgoing]
              groupAssistantTyping = [roomAssistantId]
              app.changed()
              return outgoing
            }
            if (request.conversationId !== athena.id) throw Error('Expected a local Athena conversation')
            const message = (id, senderId, senderName, text, createdAt) =>
              ({id,senderId,senderName,text,createdAt,conversationId:athena.id,status:'sent',mentions:[],attachments:[]})
            const outgoing = message('a1','tester','测试用户',request.text,now)
            personalMessages = [outgoing]
            athenaPending = true
            athena.lastMessage = outgoing
            finishAthenaReply = () => {
              const reply = message('a2',athena.id,'Athena','找到了合成资料。',now+1)
              personalMessages = [outgoing,reply]
              athenaPending = false
              athena.lastMessage = reply
              snapshot.conversations = [...snapshot.conversations]
              app.changed()
            }
            app.changed()
            return outgoing
          }
          case 'thread':
            if (request.conversationId === newContactChat.id) return {
              conversationId:newContactChat.id, draft:{conversationId:newContactChat.id, text:'', attachments:[], mentions:[]}, messages:[]
            }
            if (request.conversationId === groupId) return {
              conversationId:groupId, draft:{conversationId:groupId, text:'', attachments:[], mentions:[]},
              messages:groupMessages, groupAssistantTyping
            }
            if (request.conversationId === childId) return {
              conversationId:childId, draft:{conversationId:childId, text:'', attachments:[], mentions:[]}, messages:[]
            }
            if (request.conversationId === selfChat.id) return {
              conversationId:selfChat.id, draft:{conversationId:selfChat.id, text:'', attachments:[], mentions:[]}, messages:selfMessages
            }
            if (request.conversationId === athena.id) return {
              conversationId:athena.id, draft:{conversationId:athena.id, text:'', attachments:[], mentions:[]},
              messages:personalMessages, athenaPending
            }
            return {conversationId:conversation.id,
            draft:{conversationId:conversation.id, text:'', attachments:[], mentions:[]},
            messages:[{id:'m1', conversationId:conversation.id, senderId:'chen', senderName:'陈予安',
              text:'你收到第二个组织的消息了。', mentions:[], attachments:[], createdAt:now, status:'sent'}]}
          default: throw Error('Unexpected IPC '+request.action)
        }
      }
    })
    window.finishAthenaReply = () => finishAthenaReply()
    window.renameGroupAssistant = (name, character) => {
      snapshot.directory = { ...snapshot.directory, rooms:snapshot.directory.rooms.map(room => ({
        ...room, assistants:room.assistants.map(seat => ({ ...seat, name:'本地测试账号的'+name, character }))
      })) }
      app.changed()
    }
    window.finishGroupReply = () => {
      groupAssistantTyping = []
      groupMessages = [...groupMessages, {...groupMessages[0], id:'group-answer', replyTo:'group-follow-up', text:'**收到引用回复。**', createdAt:now+2}]
      app.changed()
    }
    window.setContactPortrait = (revision, image) => {
      people[1].avatarRevision = revision
      contactPicture = image
      snapshot.directory = { ...snapshot.directory, contacts: [...people] }
      app.changed()
    }
    window.previewLegacyOrganizationDirectory = () => {
      snapshot.directory.contacts = people.map(({id, name}) => ({id, name}))
      app.changed()
    }
    mountFloatingSurfaces(document)
    app.open()
  ` }, bundle: true, format: 'iife', write: false, loader: { '.png': 'dataurl', '.webp': 'dataurl', '.css': 'text', '.svg': 'dataurl' } })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, args: ['--enable-unsafe-swiftshader','--use-angle=swiftshader'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })
    await page.setContent(`<!doctype html><style>
      body{display:flex;height:100vh;margin:0}[data-dsh-sidebar-root]{width:262px}.pI_x6G_centerCol{flex:1}
      </style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div data-srb-navigation-scroll></div></aside>
      <main class="pI_x6G_centerCol" data-pane="conversation"></main>`)
    page.setDefaultTimeout(12000)
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const publishAvatar = (color: string | null) => page.evaluate((fill: string | null) => {
      const avatar = document.createElement('span')
      const image = document.createElement('img')
      if (fill) {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 16
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = fill
        ctx.fillRect(0, 0, 16, 16)
        image.src = canvas.toDataURL('image/png')
        avatar.append(image)
      }
      window.dispatchEvent(new CustomEvent('sherlock:account-state', { detail: { accountId: 'tester', avatar } }))
      return image.getAttribute('src')
    }, color)
    await page.waitForFunction(() => Reflect.get(window, 'accountListening') === true)
    const firstAvatar = await publishAvatar('#675c91')
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    await expect.poll(() => page.locator('.im-contacts .im-org-label').allTextContents()).toEqual([
      '我的智能体', '易方达基金管理有限公司', '炸鸡汉堡研究所'
    ])
    const shortcut = page.getByRole('button', { name: '林知夏的主智能体', exact: true })
    await page.getByRole('button', { name: '林知夏', exact: true }).hover()
    await shortcut.hover()
    const tooltip = page.getByRole('tooltip', { name: '林知夏的主智能体', exact: true })
    await tooltip.waitFor()
    await page.keyboard.press('Escape')
    await tooltip.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '林知夏', exact: true }).click()
    await page.getByRole('button', { name: '查看林知夏的资料', exact: true }).click()
    const newContactProfile = page.getByRole('dialog', { name: '用户资料' })
    await newContactProfile.getByRole('button', { name: '与 Athena 聊天', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    const athena = page.locator('.im-athena-contact').filter({ hasText: '主智能体' })
    await expect.poll(() => athena.innerText()).toContain('本地测试账号的数字分身')
    const selfChat = page.locator('.im-contacts').getByRole('button', { name: '本地测试账号 自己' })
    const myAssistants = page.locator('.im-contacts').getByRole('region', { name: '我的智能体', exact: true })
    const collapse = myAssistants.getByRole('button', { name: '我的智能体', exact: true })
    expect((await selfChat.boundingBox())!.y).toBeLessThan((await collapse.boundingBox())!.y)
    await collapse.click()
    expect(await collapse.getAttribute('aria-expanded')).toBe('false')
    expect(await athena.count()).toBe(0)
    await collapse.click()
    expect(await collapse.getAttribute('aria-expanded')).toBe('true')
    expect(await selfChat.locator('img').getAttribute('src')).toBe(firstAvatar)
    await selfChat.click()
    await page.locator('.im-composer textarea').fill('给自己的消息')
    await page.locator('.im-composer textarea').press('Enter')
    await page.getByRole('region', { name: '消息记录' }).getByText('给自己的消息', { exact: true }).waitFor()
    const recentAvatar = page.locator('.im-recent').getByRole('button', { name: '本地测试账号', exact: true }).locator('.im-avatar img')
    await expect.poll(() => recentAvatar.count()).toBe(1)
    expect(await recentAvatar.getAttribute('src')).toBe(firstAvatar)
    const changedAvatar = await publishAvatar('#418284')
    await expect.poll(() => recentAvatar.getAttribute('src')).toBe(changedAvatar)
    expect(await page.getByRole('button', { name: '查看我的资料', exact: true }).locator('img').getAttribute('src')).toBe(changedAvatar)
    await publishAvatar(null)
    await expect.poll(() => recentAvatar.count()).toBe(0)
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    expect(await selfChat.getAttribute('aria-current')).toBe('true')
    await athena.click()
    await page.locator('.im-composer textarea').fill('查找合成资料')
    await page.locator('.im-composer textarea').press('Enter')
    const messages = page.getByRole('region', { name: '消息记录' })
    const pending = messages.getByRole('status', { name: '本地测试账号的数字分身 正在回复' })
    await expect.poll(() => pending.count()).toBe(1)
    expect(await pending.locator('.im-digital-avatar img').count()).toBe(1)
    expect(await messages.locator('.im-message[data-message-id="a1"] + .im-athena-typing').count()).toBe(1)
    const dots = pending.locator('.im-bubble > span')
    expect(await dots.count()).toBe(3)
    expect(await dots.first().evaluate((dot: HTMLElement) => getComputedStyle(dot).animationName)).toBe('none')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    expect(await dots.evaluateAll((items: HTMLElement[]) => items.map(dot => getComputedStyle(dot).animationDelay)))
      .toEqual(['0s', '0.15s', '0.3s'])
    expect(await dots.first().evaluate((dot: HTMLElement) => getComputedStyle(dot).animationName)).toBe('im-athena-dot')
    const head = athena.locator('.im-digital-avatar [data-render="model"] img')
    await head.waitFor()
    expect(await head.evaluate((img: HTMLImageElement) => img.naturalWidth / img.naturalHeight)).toBe(6)
    await page.evaluate(() => (window as any).finishAthenaReply())
    await messages.getByText('找到了合成资料。', { exact: true }).waitFor()
    expect(await pending.count()).toBe(0)
    expect(await messages.locator('.im-message .im-digital-avatar img').count()).toBe(1)
    await messages.getByRole('button', { name: '查看本地测试账号的数字分身的资料', exact: true }).click()
    const athenaProfile = page.getByRole('dialog', { name: '用户资料' })
    const portrait = athenaProfile.locator('.im-digital-avatar [data-loop=true] img')
    await portrait.waitFor()
    await expect.poll(() => portrait.evaluate((img: HTMLImageElement) =>
      img.getAnimations().some(action => action.effect!.getComputedTiming().iterations === Infinity))).toBe(true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await portrait.evaluate((img: HTMLImageElement) => img.getAnimations().length)).toBe(0)
    await expect.poll(() => athenaProfile.getByText('检索知识库、记忆和聊天记录，生成图片或视频，打开应用或新建文档。').count()).toBe(1)
    await page.keyboard.press('Escape')
    const gear = page.getByRole('button', { name: '助手设置', exact: true })
    const detail = athena.getByText('主智能体', { exact: true })
    const name = athena.locator(':scope > span:nth-child(2)')
    const opacity = (node: HTMLElement) => getComputedStyle(node).opacity
    expect(await detail.evaluate(opacity)).toBe('1')
    const nameBox = await name.boundingBox()
    await expect.poll(() => gear.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)).toBe('0')
    await athena.hover()
    expect(await detail.evaluate(opacity)).toBe('1')
    expect(await gear.evaluate(opacity)).toBe('1')
    expect(await name.boundingBox()).toEqual(nameBox)
    expect(await gear.locator('path').getAttribute('fill')).toBe('currentColor')
    expect(await gear.locator('path').getAttribute('stroke')).toBeNull()
    await page.mouse.move(600, 80)
    expect(await detail.evaluate(opacity)).toBe('1')
    expect(await gear.evaluate(opacity)).toBe('0')
    await athena.hover()
    await gear.click()
    const settings = page.getByRole('dialog', { name: '助手设置' })
    expect(await settings.getByRole('button', { name: '更换头像' }).count()).toBe(0)
    const edit = settings.getByRole('button', { name: '编辑形象' })
    await edit.click()
    const editor = page.getByRole('dialog', { name: '编辑数字形象' })
    await editor.getByRole('button', { name: '高挑' }).click()
    await editor.getByRole('button', { name: '保存形象' }).click()
    await editor.waitFor({ state: 'detached' })
    await athena.hover()
    await gear.click()
    const library = settings.getByRole('combobox', { name: '知识库', exact: true })
    const ownerOnly = '全部知识库（仅限本人私聊）'
    const privacyHint = '仅你与智能体私聊时可查阅全部知识库。联系人私聊和群聊均无法查阅。'
    expect(await settings.locator('select').count()).toBe(0)
    expect(await library.getAttribute('title')).toBe(ownerOnly)
    expect(await library.getAttribute('value')).toBe('')
    const libraries = settings.getByRole('listbox', { name: '知识库' })
    const cloudName = '本地测试账号的数字分身的知识库'
    const ownerLibrary = libraries.getByRole('option', { name: ownerOnly })
    await library.click()
    await ownerLibrary.waitFor()
    expect(await ownerLibrary.getAttribute('aria-selected')).toBe('true')
    expect(await ownerLibrary.locator('svg').count()).toBe(1)
    expect(await libraries.getByText('需主人在线').isVisible()).toBe(true)
    await library.press('End')
    expect(await library.getAttribute('aria-activedescendant')).toBe(await libraries.getByRole('option').last().getAttribute('id'))
    await library.press('Escape')
    await libraries.waitFor({ state: 'hidden' })
    expect(await library.evaluate((node: HTMLElement) => document.activeElement === node)).toBe(true)
    expect(await library.getAttribute('value')).toBe('')
    expect(await settings.getByText(privacyHint, { exact: true }).isVisible()).toBe(true)
    expect(await library.getAttribute('aria-describedby')).toBe(await settings.getByText(privacyHint).getAttribute('id'))
    const permissionEntry = settings.getByRole('button', { name: '设置使用范围' })
    const memoryEntry = settings.getByRole('button', { name: '查看与编辑记忆' })
    const caption = library.locator('.im-assistant-select-caption')
    expect(await caption.innerText()).toBe('全部知识库')
    expect(await caption.evaluate((node: HTMLElement) => node.scrollWidth <= node.clientWidth)).toBe(true)
    const libraryBox = (await library.boundingBox())!
    const skillEntry = settings.getByRole('button', { name: '设置技能' })
    const skillList = settings.getByRole('group', { name: '智能体技能' })
    const stage = settings.locator('.im-figure-stage')
    const preview = (await stage.boundingBox())!
    expect(preview.height).toBeGreaterThan(320)
    let y = preview.y
    for (const control of [permissionEntry, memoryEntry, skillEntry, library]) {
      const box = (await control.boundingBox())!
      expect(box.x).toBeGreaterThan(preview.x + preview.width)
      expect(box.y).toBeGreaterThan(y)
      expect(box.x + box.width).toBeCloseTo(libraryBox.x + libraryBox.width, 0)
      y = box.y + box.height
    }
    expect(await settings.getByRole('switch').count()).toBe(0)
    const permissions = settings.getByRole('group', { name: '使用范围' })
    const permissionSwitches = permissions.getByRole('switch')
    const knowledgePermission = permissions.getByRole('switch', { name: '群成员', exact: true })
    const contactKnowledge = permissions.getByRole('switch', { name: '私聊的联系人' })
    const localActions = permissions.locator('summary')
    const screenshotPermission = permissions.getByRole('switch', { name: '截图并私聊预览' })
    const settingsSpacing = await settings.evaluate((node: HTMLElement) => {
      const fields = node.querySelector('.im-assistant-settings-fields')!
      const footer = node.querySelector('footer')!
      const dropdowns = [...fields.querySelectorAll('.im-assistant-select')].map(wrapper => {
        const select = wrapper.querySelector('[role=combobox]')!
        const icon = select.querySelector('svg')!
        return {
          appearance: getComputedStyle(select).appearance,
          inset: select.getBoundingClientRect().right - icon.getBoundingClientRect().right
        }
      })
      return {
        gap: fields.getBoundingClientRect().right - fields.querySelector('textarea')!.getBoundingClientRect().right,
        divider: getComputedStyle(footer).borderTopWidth,
        dropdowns
      }
    })
    expect(settingsSpacing.gap).toBeGreaterThanOrEqual(5)
    expect(settingsSpacing.divider).toBe('0px')
    expect(settingsSpacing.dropdowns).toEqual([{ appearance: 'none', inset: 12 },{ appearance: 'none', inset: 5 }])
    const dialogBounds = () => settings.evaluate((node: HTMLElement) => {
      const dialog = node.getBoundingClientRect()
      const header = node.querySelector('header')!.getBoundingClientRect()
      const footer = node.querySelector('footer')!.getBoundingClientRect()
      return { top: dialog.top, bottom: innerHeight - dialog.bottom, header: header.top, footer: footer.bottom }
    })
    const normalBounds = await dialogBounds()
    expect(Math.min(normalBounds.top, normalBounds.bottom)).toBeGreaterThan(40)
    await page.setViewportSize({ width: 960, height: 540 })
    const shortBounds = await dialogBounds()
    expect(Math.min(shortBounds.top, shortBounds.bottom)).toBeGreaterThan(30)
    expect(shortBounds.footer).toBeLessThan(540 - shortBounds.bottom)
    const beforeScroll = await stage.boundingBox()
    await library.scrollIntoViewIfNeeded()
    expect(await stage.boundingBox()).toEqual(beforeScroll)
    expect(await settings.locator('.im-assistant-settings-fields').evaluate((node: HTMLElement) => node.scrollTop)).toBeGreaterThan(0)
    expect(await dialogBounds()).toEqual(shortBounds)
    await page.setViewportSize({ width: 510, height: 600 })
    await library.click()
    await ownerLibrary.waitFor()
    const libraryBounds = (await libraries.boundingBox())!
    expect(libraryBounds.x).toBeGreaterThanOrEqual(8)
    expect(libraryBounds.x + libraryBounds.width).toBeLessThanOrEqual(502)
    expect(libraryBounds.y + libraryBounds.height).toBeLessThanOrEqual(592)
    await skillEntry.click()
    await skillList.getByLabel('搜索技能').waitFor()
    await libraries.waitFor({ state: 'hidden' })
    const narrowBox = (await skillList.boundingBox())!
    expect(narrowBox.x).toBeGreaterThanOrEqual(0)
    expect(narrowBox.x + narrowBox.width).toBeLessThanOrEqual(510)
    expect(narrowBox.y + narrowBox.height).toBeLessThanOrEqual(600)
    await skillList.getByLabel('搜索技能').press('Escape')
    await page.setViewportSize({ width: 1200, height: 800 })
    expect(await settings.getByLabel('助手名称').isEditable()).toBe(false)
    const model = settings.getByRole('combobox', { name: '模型', exact: true })
    expect(await model.getAttribute('value')).toBe('')
    await model.press('ArrowDown')
    const models = settings.getByRole('listbox', { name: '模型' })
    await models.getByText('本地模型').waitFor()
    expect(await models.getByText('默认').isVisible()).toBe(true)
    await model.press('End')
    await model.press('Enter')
    await models.waitFor({ state: 'hidden' })
    expect(await model.getAttribute('value')).toBe(JSON.stringify(['custom/provider', 'doubao-test']))
    const persona = settings.getByLabel('角色设定')
    const saveSettings = settings.getByRole('button', { name: '保存', exact: true })
    const settingsFields = settings.locator('.im-assistant-settings-fields')
    await persona.fill('先给结论，再列证据。')
    await permissionEntry.scrollIntoViewIfNeeded()
    const settingsLayout = () => Promise.all([
      persona.boundingBox(), saveSettings.boundingBox(),
      settingsFields.evaluate((node: HTMLElement) => node.scrollTop)
    ])
    await skillEntry.click()
    const report = skillList.getByRole('switch', { name: '报告制作' })
    expect(await report.innerText()).not.toContain('云端')
    const notes = skillList.getByRole('switch', { name: '会议小结' })
    await notes.click()
    expect(await notes.getAttribute('aria-checked')).toBe('true')
    expect(await skillList.innerText()).not.toMatch(/云端可用|仅本机|同步到云端/)
    expect(await skillList.innerText()).toContain('能与它聊天的人也可以调用')
    await notes.click()
    expect(await notes.getAttribute('aria-checked')).toBe('false')
    await report.click()
    expect(await skillList.getByRole('switch', { name: /已停用技能/ }).isDisabled()).toBe(true)
    await skillList.getByLabel('搜索技能').fill('核对')
    expect(await skillList.getByRole('switch').count()).toBe(1)
    await skillList.getByRole('switch', { name: '数据分析' }).click()
    await page.keyboard.press('Escape')
    await skillList.waitFor({ state: 'hidden' })
    expect(await skillEntry.innerText()).toContain('已选 2 项')
    const layoutBefore = await settingsLayout()
    await permissionEntry.click()
    await permissions.waitFor()
    expect(await permissionEntry.getAttribute('aria-expanded')).toBe('true')
    expect(await page.getByRole('dialog').count()).toBe(1)
    expect(await settingsLayout()).toEqual(layoutBefore)
    const entryBounds = (await permissionEntry.boundingBox())!
    const permissionBounds = (await permissions.boundingBox())!
    expect(permissionBounds.y > entryBounds.y + entryBounds.height ||
      permissionBounds.y + permissionBounds.height < entryBounds.y).toBe(true)
    expect(permissionBounds.x + permissionBounds.width).toBeCloseTo(entryBounds.x + entryBounds.width, 0)
    expect(await permissionSwitches.count()).toBe(3)
    await localActions.click()
    expect(await permissionSwitches.allTextContents()).toEqual([
      '群成员可以 @，联系人可以私聊', '群成员', '私聊的联系人', '读取文件和文件夹', '操作电脑和应用', '截图并私聊预览', '确认后分享结果到群'
    ])
    expect(await permissionSwitches.evaluateAll((nodes: HTMLElement[]) => nodes.every(row => {
      const [label, toggle] = Array.from(row.children, node => node.getBoundingClientRect())
      return !!label && !!toggle && toggle.x > label.right &&
        Math.abs(label.y + label.height / 2 - toggle.y - toggle.height / 2) < 1
    }))).toBe(true)
    expect(await permissionSwitches.evaluateAll((nodes: HTMLElement[]) =>
      nodes.map(node => node.getAttribute('aria-checked')))).toEqual(['true', 'false', 'false', 'true', 'true', 'true', 'true'])
    expect(await knowledgePermission.isDisabled()).toBe(true)
    expect(await contactKnowledge.isDisabled()).toBe(true)
    await screenshotPermission.press('Space')
    expect(await screenshotPermission.getAttribute('aria-checked')).toBe('false')
    await screenshotPermission.press('Escape')
    await permissions.waitFor({ state: 'hidden' })
    expect(await permissionEntry.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    await permissionEntry.click()
    await localActions.click()
    expect(await screenshotPermission.getAttribute('aria-checked')).toBe('false')
    await settings.getByLabel('助手名称').click({ position: { x: 8, y: 10 } })
    await permissions.waitFor({ state: 'hidden' })
    await library.click()
    await libraries.getByRole('option', { name: cloudName }).click()
    expect(await settings.getByText(privacyHint).count()).toBe(0)
    expect(await caption.innerText()).toBe(cloudName)
    await permissionEntry.click()
    expect(await knowledgePermission.isEnabled()).toBe(true)
    expect(await knowledgePermission.getAttribute('aria-checked')).toBe('false')
    await knowledgePermission.click()
    expect(await knowledgePermission.getAttribute('aria-checked')).toBe('true')
    expect(await contactKnowledge.getAttribute('aria-checked')).toBe('false')
    await contactKnowledge.click()
    await knowledgePermission.press('Escape')
    expect(await persona.inputValue()).toBe('先给结论，再列证据。')
    await saveSettings.click()
    await expect.poll(() => athena.innerText()).toContain('本地测试账号的数字分身')
    await expect.poll(() => messages.getByRole('button', { name: '查看本地测试账号的数字分身的资料' })
      .locator('.im-digital-avatar').count()).toBe(1)
    await athena.focus()
    await page.keyboard.press('Tab')
    expect(await gear.evaluate((node: HTMLElement) => node === document.activeElement)).toBe(true)
    expect(await gear.evaluate(opacity)).toBe('1')
    await gear.press('Enter')
    await settings.getByLabel('角色设定').waitFor()
    expect(await settings.getByLabel('角色设定').inputValue()).toBe('先给结论，再列证据。')
    await expect.poll(() => model.innerText()).toBe('自定义聊天模型')
    expect(await library.innerText()).toBe('本地测试账号的数字分身的知识库')
    await edit.click()
    expect(await editor.getByRole('button', { name: '高挑' }).getAttribute('aria-pressed')).toBe('true')
    await page.keyboard.press('Escape')
    await skillEntry.click()
    await report.waitFor()
    expect(await skillList.getByRole('switch', { checked: true }).count()).toBe(2)
    await report.click()
    await report.press('Escape')
    await permissionEntry.click()
    await localActions.click()
    expect(await screenshotPermission.getAttribute('aria-checked')).toBe('false')
    expect(await knowledgePermission.getAttribute('aria-checked')).toBe('true')
    expect(await contactKnowledge.getAttribute('aria-checked')).toBe('true')
    await screenshotPermission.press('Escape')
    await library.click()
    await libraries.getByRole('option', { name: cloudName }).click()
    await permissionEntry.click()
    for (const toggle of [knowledgePermission, contactKnowledge]) expect(await toggle.getAttribute('aria-checked')).toBe('true')
    await permissionEntry.press('Escape')
    await library.click()
    await ownerLibrary.click()
    expect(await settings.getByText(privacyHint).isVisible()).toBe(true)
    await permissionEntry.click()
    for (const toggle of [knowledgePermission, contactKnowledge]) {
      expect(await toggle.getAttribute('aria-checked')).toBe('false')
      expect(await toggle.isDisabled()).toBe(true)
    }
    await localActions.press('Escape')
    await settings.getByRole('button', { name: '取消', exact: true }).click()
    await page.getByRole('button', { name: '会话操作', exact: true }).click()
    await page.getByRole('menuitem', { name: '创建智能体', exact: true }).click()
    const create = page.getByRole('dialog', { name: '创建智能体', exact: true })
    expect(await create.getByRole('button', { name: '设置技能' }).innerText()).toContain('设置技能')
    const avatars = create.getByRole('button', { name: '更换头像' })
    await avatars.click()
    const roles = create.getByRole('group', { name: '角色头像' })
    const previousAvatars = create.getByRole('button', { name: '上一页头像' })
    const nextAvatars = create.getByRole('button', { name: '下一页头像' })
    await expect.poll(() => roles.getByRole('button').count()).toBe(12)
    expect(await roles.getByRole('button', { name: 'Athena', exact: true }).getAttribute('aria-pressed')).toBe('true')
    await previousAvatars.click()
    expect(await previousAvatars.isDisabled()).toBe(true)
    expect(await roles.evaluate((node: HTMLElement) => getComputedStyle(node).overflowY)).toBe('clip')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const expressions = roles.locator('.im-athena-face')
    const frames = await expressions.evaluate((face: HTMLElement) => {
      const animations = face.getAnimations({ subtree: true })
      if (!animations.length) throw new Error('Athena expression loop is missing')
      const sample = (progress: number) => {
        for (const loop of animations) {
          if (!loop.effect) continue
          loop.pause()
          loop.currentTime = Number(loop.effect.getComputedTiming().duration) * progress
        }
      }
      const getPart = (selector: string) => face.querySelector<HTMLElement>(selector)!
      const pose = () => new DOMMatrixReadOnly(getComputedStyle(face).transform)
      const gaze = () => new DOMMatrixReadOnly(getComputedStyle(getPart('.im-athena-gaze'), '::after').transform)

      sample(0)
      const neutral = Number(getComputedStyle(getPart('.im-athena-lid')).opacity)
      sample(.145)
      const blink = Number(getComputedStyle(getPart('.im-athena-lid')).opacity)
      sample(.57)
      const smile = Number(getComputedStyle(getPart('.im-athena-smile')).opacity)
      sample(.27)
      const thinking = { pitch: pose().m23, eyes: gaze().m42 }
      sample(.70)
      const left = { yaw: pose().m13, eyes: gaze().m41 }
      sample(.84)
      const right = { yaw: pose().m13, eyes: gaze().m41 }
      return {
        neutral, blink, smile, thinking, left, right,
        loops: animations.every(loop => loop.effect?.getComputedTiming().iterations === Infinity)
      }
    })
    expect(frames).toMatchObject({ neutral: 0, blink: 1, smile: 1, loops: true })
    expect(frames.thinking.pitch).toBeGreaterThan(0.1)
    expect(frames.thinking.eyes).toBeLessThan(0)
    expect(Math.abs(frames.left.yaw)).toBeGreaterThan(0.1)
    expect(Math.abs(frames.right.yaw)).toBeGreaterThan(0.1)
    expect(frames.left.yaw * frames.right.yaw).toBeLessThan(0)
    expect(frames.left.eyes).toBeLessThan(0)
    expect(frames.right.eyes).toBeGreaterThan(0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await expressions.evaluate((face: HTMLElement) => face.getAnimations({ subtree: true }).length)).toBe(0)
    const expressionCoverage = await roles.locator('[data-character]').evaluateAll((avatars: HTMLElement[]) =>
      avatars.map(avatar => ({ role: avatar.dataset.character, eyes: avatar.querySelectorAll('.im-assistant-eye, .im-athena-gaze').length })))
    expect(expressionCoverage).toHaveLength(30)
    for (const { role, eyes } of expressionCoverage) expect(eyes).toBe(role === 'polyphemus' || role === 'trojan-horse' ? 1 : 2)
    await nextAvatars.click()
    await nextAvatars.click()
    expect(await nextAvatars.isDisabled()).toBe(true)
    expect(await roles.getByRole('button', { name: 'Trojan Horse', exact: true }).count()).toBe(1)
    await previousAvatars.click()
    const achilles = roles.getByRole('button', { name: 'Achilles', exact: true })
    await achilles.click()
    expect(await create.getByLabel('助手名称').inputValue()).toBe('Achilles')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const animatedFace = achilles.locator('.im-assistant-face')
    const motion = await animatedFace.evaluate((face: HTMLElement) => {
      const parts = face.getAnimations({ subtree: true })
      const reading = (selector: string) => getComputedStyle(face.querySelector<HTMLElement>(selector)!)
      const first = (name: string) => '[data-eye="first"] ' + name
      const second = (name: string) => '[data-eye="second"] ' + name
      const matrix = (style: CSSStyleDeclaration) => new DOMMatrixReadOnly(style.transform)
      const sample = (progress: number) => {
        for (const part of parts) {
          part.pause()
          part.currentTime = Number(part.effect!.getComputedTiming().duration) * progress
        }
        const head = matrix(getComputedStyle(face))
        const pupil = matrix(reading(first('.im-assistant-pupil')))
        return {
          yaw: head.m13, pitch: head.m23, gazeX: pupil.m41, gazeY: pupil.m42,
          blink: matrix(reading(first('.im-assistant-eye-opening'))).m22,
          wink: matrix(reading(second('.im-assistant-eye-opening'))).m22,
          mouth: Number(reading('.im-assistant-mouth').opacity)
        }
      }
      return {
        left: sample(.22), right: sample(.85), up: sample(.52), blink: sample(.39), smile: sample(.67),
        loops: parts.length > 5 && parts.every(part => part.effect?.getComputedTiming().iterations === Infinity)
      }
    })
    expect(motion.loops).toBe(true)
    expect(motion.left.yaw * motion.right.yaw).toBeLessThan(0)
    expect(motion.left.gazeX).toBeLessThan(0)
    expect(motion.right.gazeX).toBeGreaterThan(0)
    expect(motion.up.pitch).toBeGreaterThan(.1)
    expect(motion.up.gazeY).toBeLessThan(motion.left.gazeY)
    expect(motion.blink.blink).toBeLessThan(.1)
    expect(motion.smile.blink).toBeGreaterThan(.8)
    expect(motion.smile.wink).toBeLessThan(.1)
    expect(motion.smile.mouth).toBeGreaterThan(.8)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await animatedFace.evaluate((face: HTMLElement) => face.getAnimations({ subtree: true }).length)).toBe(0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await create.getByRole('button', { name: 'Apollo', exact: true }).click()
    expect(await create.getByLabel('助手名称').inputValue()).toBe('Apollo')
    await create.getByLabel('助手名称').fill('资料助手')
    await create.getByLabel('角色设定').fill('查找资料并注明出处')
    await create.getByRole('combobox', { name: '模型' }).click()
    await create.getByRole('option', { name: '豆包验收模型' }).click()
    const childLibrary = create.getByRole('combobox', { name: '知识库' })
    expect(await childLibrary.getAttribute('title')).toBe(ownerOnly)
    expect(await create.getByText(privacyHint).isVisible()).toBe(true)
    await childLibrary.click()
    await create.getByRole('option', { name: '群用参考资料（需主人在线）' }).click()
    await create.getByRole('button', { name: '设置使用范围' }).click()
    const enableGroupChat = create.getByRole('switch', { name: '群成员可以 @ 它' })
    expect(await enableGroupChat.getAttribute('aria-checked')).toBe('false')
    await enableGroupChat.click()
    await enableGroupChat.press('Escape')
    await create.getByRole('button', { name: '添加', exact: true }).click()
    const child = page.getByRole('button', { name: '资料助手 子智能体', exact: true })
    await expect.poll(() => child.getAttribute('aria-current')).toBe('true')
    expect(await child.getByText('子智能体').getAttribute('data-main')).toBe('false')
    expect(await detail.getAttribute('data-main')).toBe('true')
    expect(await child.locator('[data-character="apollo"]').count()).toBe(1)
    await child.hover()
    await page.getByRole('button', { name: '资料助手 的助手设置', exact: true }).click()
    await expect.poll(() => settings.getByLabel('角色设定').inputValue()).toBe('查找资料并注明出处')
    await expect.poll(() => model.innerText()).toBe('豆包验收模型')
    await expect.poll(() => library.getAttribute('title')).toBe('群用参考资料（需主人在线）')
    await settings.getByRole('button', { name: '取消', exact: true }).click()
    await page.getByRole('button', { name: '会话操作', exact: true }).click()
    await page.getByRole('menuitem', { name: '创建群组', exact: true }).click()
    const group = page.getByRole('dialog', { name: '创建群组', exact: true })
    await group.getByRole('textbox', { name: '群组名称' }).fill('智能体群聊验收')
    await group.getByRole('region', { name: '我的智能体' }).getByRole('button', { name: '资料助手', exact: true }).click()
    await group.getByRole('button', { name: '陈予安', exact: true }).click()
    await group.getByRole('button', { name: '创建群组', exact: true }).click()
    await page.getByRole('button', { name: '群资料和成员' }).click()
    const roomDetails = page.getByRole('dialog', { name: '群资料' })
    expect(await roomDetails.getByText('3 位成员').count()).toBe(1)
    expect(await roomDetails.getByText('本地测试账号的资料助手', { exact: true }).count()).toBe(1)
    await page.keyboard.press('Escape')
    const groupSpeaker = page.getByRole('button', { name: '查看本地测试账号的资料助手的资料' })
    expect(await groupSpeaker.locator('[data-character="apollo"]').count()).toBe(1)
    const groupAnswer = page.locator('[data-message-id="group-reply"]')
    const groupText = await groupAnswer.locator('.im-bubble').textContent()
    expect(groupText).toBe('方案\n\n1. 群里可见的回复，见 资料 (https://example.com/reference)。')
    await groupAnswer.click({ button: 'right' })
    await page.getByRole('menuitem', { name: '回复', exact: true }).click()
    await page.locator('.im-composer textarea').fill('补充 **两点**')
    await page.locator('.im-composer textarea').press('Enter')
    const groupPending = messages.getByRole('status', { name: '本地测试账号的资料助手 正在回复' })
    await expect.poll(() => groupPending.count()).toBe(1)
    expect(await groupPending.locator('[data-character="apollo"]').count()).toBe(1)
    expect(await groupPending.locator('.im-bubble > span').count()).toBe(3)
    const followUp = page.locator('[data-message-id="group-follow-up"] .im-bubble')
    expect(await followUp.textContent()).toContain('补充 **两点**')
    expect(await followUp.locator('.im-quote').textContent()).not.toContain('**')
    await page.evaluate(() => Reflect.get(window, 'finishGroupReply')())
    await expect.poll(() => groupPending.count()).toBe(0)
    expect(await page.locator('[data-message-id="group-answer"] .im-bubble').textContent()).toContain('收到引用回复。')
    await page.getByRole('button', { name: '提及群成员', exact: true }).click()
    await page.getByRole('button', { name: '本地测试账号的资料助手', exact: true }).click()
    expect(await page.locator('.im-composer textarea').inputValue()).toBe('@本地测试账号的资料助手 ')
    for (const [name, character] of [['Paris', 'paris'], ['资料助手', 'apollo']] as const) {
      await page.evaluate(([name, character]: [string, string]) => Reflect.get(window, 'renameGroupAssistant')(name, character), [name, character])
      await expect.poll(() => page.locator('.im-composer textarea').inputValue()).toBe('@本地测试账号的' + name + ' ')
      const avatar = page.getByRole('button', { name: '查看本地测试账号的' + name + '的资料' })
      expect(await avatar.locator('[data-character="' + character + '"]').count()).toBeGreaterThan(0)
    }
    await page.locator('.im-composer textarea').fill('')
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    await child.hover()
    await page.getByRole('button', { name: '资料助手 的助手设置', exact: true }).click()
    await permissionEntry.click()
    const mentionPermission = permissions.getByRole('switch', { name: '群成员可以 @ 它' })
    await mentionPermission.click()
    expect(await mentionPermission.getAttribute('aria-checked')).toBe('false')
    await mentionPermission.press('Escape')
    await saveSettings.click()
    await page.getByRole('button', { name: '提及群成员', exact: true }).click()
    expect(await page.getByRole('button', { name: '本地测试账号的资料助手 已关闭 @', exact: true }).isDisabled()).toBe(true)
    await page.locator('.im-composer textarea').press('Enter')
    expect(await page.locator('.im-composer textarea').inputValue()).toBe('@陈予安 ')
    await page.getByRole('button', { name: '群资料和成员' }).click()
    expect(await roomDetails.getByRole('button', { name: '移除 陈予安' }).count()).toBe(0)
    const removeSeat = roomDetails.getByRole('button', { name: '将本地测试账号的资料助手移出群聊' })
    const ownLabel = roomDetails.getByText('我的智能体', { exact: true })
    const memberName = roomDetails.getByText('本地测试账号的资料助手', { exact: true })
    const removeStyle = () => removeSeat.evaluate((button: HTMLElement) => {
      const { opacity, pointerEvents } = getComputedStyle(button)
      return { opacity, pointerEvents }
    })
    await roomDetails.getByRole('textbox').hover()
    await expect.poll(removeStyle).toEqual({ opacity: '0', pointerEvents: 'none' })
    // The dialog itself slides in. Measure the stationary label after that transition.
    await roomDetails.evaluate((dialog: HTMLElement) => Promise.all(dialog.getAnimations().map(animation => animation.finished)))
    const labelBox = await ownLabel.boundingBox()
    const otherLabel = await roomDetails.getByText('我', { exact: true }).boundingBox()
    expect(labelBox.x + labelBox.width).toBeCloseTo(otherLabel.x + otherLabel.width, 0)
    await memberName.hover()
    await expect.poll(removeStyle).toEqual({ opacity: '1', pointerEvents: 'auto' })
    expect(await removeSeat.locator('svg').count()).toBe(1)
    expect(await ownLabel.boundingBox()).toEqual(labelBox)
    await roomDetails.getByRole('textbox').hover()
    await expect.poll(removeStyle).toEqual({ opacity: '0', pointerEvents: 'none' })
    await roomDetails.getByRole('textbox').focus()
    await page.keyboard.press('Tab')
    expect(await removeSeat.evaluate((button: HTMLElement) => button.matches(':focus-visible'))).toBe(true)
    await expect.poll(removeStyle).toEqual({ opacity: '1', pointerEvents: 'auto' })
    await ownLabel.hover()
    await removeSeat.click()
    const removeConfirm = page.getByRole('dialog', { name: '移出智能体' })
    expect(await removeSeat.count()).toBe(0)
    expect(await removeConfirm.locator('.im-group-heading strong').textContent()).toBe('本地测试账号的资料助手')
    expect(await removeConfirm.locator('.im-group-heading small').textContent()).toBe('智能体群聊验收')
    expect(await removeConfirm.locator('[data-character="apollo"]').count()).toBe(1)
    await removeConfirm.getByRole('button', { name: '取消' }).click()
    await memberName.hover()
    await removeSeat.click()
    await removeConfirm.getByRole('button', { name: '移出群聊' }).click()
    await expect.poll(() => roomDetails.getByText('2 位成员').count()).toBe(1)
    expect(await removeSeat.count()).toBe(0)
    await roomDetails.getByRole('button', { name: '邀请成员' }).click()
    const invite = page.getByRole('dialog', { name: '邀请成员' })
    expect(await invite.getByRole('button', { name: '资料助手', exact: true }).count()).toBe(1)
    await page.keyboard.press('Escape')
    expect(await child.count()).toBe(1)
    await child.click({ button: 'right' })
    await page.getByRole('menuitem', { name: '删除智能体', exact: true }).click()
    const deletion = page.getByRole('dialog', { name: '删除智能体', exact: true })
    expect(await deletion.innerText()).toContain('退出所有已加入的群聊，已发送的群消息会保留')
    await deletion.getByRole('button', { name: '取消', exact: true }).click()
    expect(await child.count()).toBe(1)
    await child.press('Shift+F10')
    await page.getByRole('menuitem', { name: '删除智能体', exact: true }).click()
    await deletion.getByRole('button', { name: '确认删除', exact: true }).click()
    await expect.poll(() => child.count()).toBe(0)
    expect(await athena.innerText()).toContain('本地测试账号的数字分身')
    const primary = page.getByRole('region', { name: '易方达基金管理有限公司', exact: true })
    const secondary = page.getByRole('region', { name: '炸鸡汉堡研究所', exact: true })
    const peer = secondary.getByRole('button', { name: '陈予安', exact: true })
    const setContactPortrait = (revision?: string, image?: string | null) => page.evaluate(({ revision, image }: { revision?: string; image?: string | null }) => {
      Reflect.get(window, 'setContactPortrait')(revision, image)
    }, { revision, image })
    await setContactPortrait('a'.repeat(64), firstAvatar)
    await expect.poll(() => peer.locator('img').getAttribute('src')).toBe(firstAvatar)
    expect(await primary.getByRole('button', { name: '林知夏', exact: true }).count()).toBe(1)
    expect(await primary.getByRole('button', { name: '齐安', exact: true }).count()).toBe(1)
    expect(await secondary.getByRole('button', { name: '陈予安', exact: true }).count()).toBe(1)
    expect(await secondary.getByRole('button', { name: '齐安', exact: true }).count()).toBe(1)
    expect(await primary.locator('.im-contact-letter').allTextContents()).toEqual(['E', 'L', 'Q', 'S', '#'])
    expect(await secondary.locator('.im-contact-letter').allTextContents()).toEqual(['C', 'Q'])
    expect(await primary.locator('.im-person-row > span:nth-child(2)').allTextContents()).toEqual([
      'Émile', '林知果', '林知夏', '齐安', '单小满', '42号'
    ])

    const foldPrimary = primary.getByRole('button', { name: '易方达基金管理有限公司', exact: true })
    const foldSecondary = secondary.getByRole('button', { name: '炸鸡汉堡研究所', exact: true })
    await foldPrimary.press('Enter')
    expect(await foldPrimary.getAttribute('aria-expanded')).toBe('false')
    expect(await primary.locator('.im-person-row').count()).toBe(0)
    expect(await secondary.locator('.im-person-row').count()).toBe(2)
    await foldSecondary.click()
    expect(await foldSecondary.getAttribute('aria-expanded')).toBe('false')

    await page.getByRole('button', { name: '搜索联系人', exact: true }).click()
    await page.getByRole('textbox', { name: '搜索联系人', exact: true }).fill('陈')
    expect(await primary.count()).toBe(0)
    await secondary.getByRole('button', { name: '陈予安', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    expect(await foldSecondary.getAttribute('aria-expanded')).toBe('false')
    expect(await secondary.locator('.im-person-row').count()).toBe(0)
    await page.getByRole('button', { name: '搜索联系人', exact: true }).click()
    await page.getByRole('textbox', { name: '搜索联系人', exact: true }).fill('陈')
    await secondary.getByRole('button', { name: '陈予安', exact: true }).click()
    await page.getByRole('button', { name: '查看陈予安的资料', exact: true }).click()
    const profile = page.getByRole('dialog', { name: '用户资料' })
    expect(await profile.getByText('炸鸡汉堡研究所', { exact: true }).isVisible()).toBe(true)
    expect(await profile.getByText('易方达基金管理有限公司', { exact: true }).count()).toBe(0)
    const recentPeer = page.locator('.im-recent').getByRole('button', { name: '陈予安', exact: true }).locator('img')
    const replyPeer = page.getByRole('button', { name: '查看陈予安的资料', exact: true }).locator('img')
    expect(await recentPeer.getAttribute('src')).toBe(firstAvatar)
    expect(await replyPeer.getAttribute('src')).toBe(firstAvatar)
    expect(await profile.locator('img').getAttribute('src')).toBe(firstAvatar)
    await setContactPortrait('b'.repeat(64), changedAvatar)
    await expect.poll(() => recentPeer.getAttribute('src')).toBe(changedAvatar)
    expect(await replyPeer.getAttribute('src')).toBe(changedAvatar)
    await setContactPortrait()
    await expect.poll(() => recentPeer.count()).toBe(0)
    expect(await replyPeer.count()).toBe(0)
    await page.keyboard.press('Escape')
    await page.evaluate(() => (window as any).previewLegacyOrganizationDirectory())
    await page.getByRole('tab', { name: '联系人', exact: true }).click()
    expect(await primary.isVisible()).toBe(true)
    expect(await secondary.isVisible()).toBe(true)
    expect(await secondary.locator('.im-person-row').count()).toBe(0)
    const ungrouped = page.getByRole('region', { name: '组织联系人', exact: true })
    await ungrouped.getByRole('button', { name: '陈予安', exact: true }).waitFor()
    expect(await ungrouped.locator('.im-person-row').count()).toBe(7)
  } finally {
    await browser.close()
  }
}, 120_000)
