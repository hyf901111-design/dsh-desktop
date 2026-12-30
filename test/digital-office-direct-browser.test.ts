import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'

// Both workspaces use the real preload components. Only account and transport
// are fixtures, so no test traffic can escape to a colleague.
const client = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { officeTwin } from './src/preload/messaging/office-twin'
import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'

const self = {id:'reader',name:'顾明'}
const contacts = [{id:'lin',name:'林知夏'},{id:'chen',name:'陈越'}]
const people = [self,...contacts].map((person,i)=>({
  id:person.id,owner:person.name,name:person.name+'的数字分身',mine:!i,character:['athena','helen','apollo'][i]
}))
const rooms = contacts.map(({id},i)=>({
  id:'visit-'+id,memberIds:[self.id,id],name:people[i+1].name,
  contactAssistant:{...people[i+1],ownerId:id,id:'assistant-'+crypto.randomUUID(),requesterId:self.id}
}))
const conversations = rooms.map(r=>({
  id:'group:'+r.id,title:r.name,kind:'group',memberIds:r.memberIds,unread:0,updatedAt:Date.now()
}))
const threads = new Map(conversations.map(({id})=>[id,{
  conversationId:id,messages:[],draft:{conversationId:id,attachments:[],mentions:[],text:''}
}]))
const snapshot = {accountId:self.id,unread:0,refreshedAt:Date.now(),status:'online',conversations,addedContactIds:[],
  directory:{self,organization:{id:'org',name:'易方达'},contacts,rooms,contactAssistants:rooms.map(r=>r.contactAssistant)}}
const host = new WorkspaceSurfaceHost(document)
const log = window.actions = []
function append(index,sender,text) {
  const conversation = conversations[index], conversationId = conversation.id
  const thread = threads.get(conversationId)
  const message = {conversationId,id:conversationId+'-'+thread.messages.length,senderId:sender.id,senderName:sender.name,
    status:'sent',text,createdAt:Date.now(),mentions:[],attachments:[]}
  thread.messages.push(message)
  conversation.lastMessage = message
}
append(0,rooms[0].contactAssistant,'这条消息来自聊天应用')
append(1,rooms[1].contactAssistant,'陈越的历史消息')
const im = mountMessagingWorkspace(document,host,{
  filePath:()=>'',copyText:async()=>{},request:async req=>{
    log.push(req)
    const id = req.conversationId, thread = threads.get(id)
    if(req.action==='open-contact-assistant'){
      if (req.ownerId==='lin' && window.waitForLin) await new Promise(r=>window.releaseLin=r)
      if (window.rejectOnce) { window.rejectOnce=false; throw Error('暂时无法打开对话') }
      return structuredClone(conversations.find(c=>c.memberIds.includes(req.ownerId)))
    }
    if(req.action==='thread') return structuredClone(thread)
    if(req.action==='save-draft') thread.draft.text=req.text
    if(req.action==='send') {
      const index=conversations.findIndex(v=>v.id===id)
      append(index,self,req.text)
      thread.draft.text=''
      setTimeout(()=>{append(index,rooms[index].contactAssistant,'收到，稍后发给你。');im.changed()},90)
    }
    if(req.action==='list-reactions')return {messages:[],recent:[]}
    if(req.action==='mark-read') conversations.find(c=>c.id===id).unread=0
    return structuredClone(snapshot)
  }
})
const panel = document.querySelector('#odyssey-right-workspace-panel')
const tab = () => panel.querySelector('section')
document.addEventListener('sherlock:app-factory-hide-chat',e=>{
  if (e.detail.sessionId==='room') panel.hidden=true
})
document.addEventListener('sherlock:app-factory-show-chat',()=>{
  panel.hidden=false
  tab().dataset.researchActive='true'
})
const container=document.getElementById('scene')
host.register('app-factory',container)
const topbar=document.getElementById('bar')
const home=()=>host.current()?.surface==='app-factory'
const office=async data=>{
  window.officeActions.push(data.action)
  if(data.action==='community')return {status:200,body:{visitors:people.slice(1)}}
  if(data.action==='homes')return {status:200,body:{
    viewer:{id:self.id,character:people[0].character},
    organization:snapshot.directory.organization,organizations:[snapshot.directory.organization],
    homes:[{...people[1],lot:2,level:1}]}}
  const venue=data.venue || localStorage.getItem('ework.digital-efund.venue') || 'office'
  return {status:200,body:{venue,selfId:self.id,me:self.name,session:'room',organization:'易方达',
    // On initial load neither map contact has a seat in the preloaded room.
    agents:venue==='office' && data.action!=='attach'?people:[people[0]],version:'a',jobs:[],changed:1}}
}
let app
window.officeActions=[]
window.enter=(venue='office')=>{
  localStorage.setItem('ework.digital-efund.venue',venue)
  container.hidden=false
  document.body.dataset.appFactoryChatSession='room'
  host.open('app-factory','office','visit')
  app=mountDigitalOffice(container,window.pages,home,office,undefined,
    {topbar,...officeTwin(im.assistant,im.openCommunityChat)})
}
window.chat=()=>{app.dispose();container.hidden=true;im.open()}
window.incoming=()=>{append(0,contacts[0],'主人也能参与');conversations[0].unread++;im.changed()}
window.enter()
`
const shell = `<!doctype html><html lang="zh" data-odyssey-theme="dark"><head><style>
  body{margin:0;background:#141416}
  main{position:absolute;left:0;right:348px;height:800px;top:0}
  body:has(#odyssey-right-workspace-panel[hidden]) main{right:0}
  #scene{position:fixed}
  #bar{position:fixed;top:4px;left:4px;z-index:2}
  #odyssey-right-workspace-panel{position:absolute;right:0;top:0;width:334px;height:800px;background:#242424}
  :root[data-odyssey-theme=light] #odyssey-right-workspace-panel{background:#f6f6f6}
  [data-research-conversation-panel]{display:grid;height:100%;min-height:0;grid-template-columns:minmax(0,1fr)}
  [data-research-active=false]{display:none}
  [data-dsh-sidebar-root]{position:absolute;width:0;overflow:hidden}
  [data-workspace-surface=messaging].im-workspace{inset:0 348px 0 0}
</style></head><body>
<div data-dsh-sidebar-root><div data-srb-navigation-scroll></div></div>
<main class="pI_x6G_centerCol"></main><div id="bar"></div><div id="scene"></div>
<aside id="odyssey-right-workspace-panel"><section data-research-conversation-panel data-research-active="false"></section></aside>
</body></html>`

it('opens the existing peer thread on the right, synchronizes both ways and keeps private messages out of the scene', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const bundle = await build({
    stdin: { contents: client, resolveDir: process.cwd() },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    loader: { '.css': 'text', '.png': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' },
  })
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1310, height: 836 }, reducedMotion: 'reduce' })
  const errors: string[] = []
  const capture = async (name: string) => {
    if (process.env.OFFICE_CAPTURE)
      await page.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, 'direct-' + name + '.png') })
  }
  page.on('pageerror', (e: Error) => errors.push(e.message))
  page.setDefaultTimeout(11000)
  try {
    await page.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html;charset=utf-8', body: shell })
        : r.abort(),
    )
    await page.goto('http://localhost/')
    await page.evaluate((pages: unknown) => {
      ;(window as any).pages = pages
    }, pages)
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const scene = page.frameLocator('iframe[data-digital-office=scene]')
    const peer = (id: string) => scene.locator('[data-peer="' + id + '"] canvas')
    const dock = page.locator('.im-community-chat')
    const field = dock.locator('.im-composer textarea')
    const classic = page.locator('section[data-workspace-surface=messaging]')
    const left = peer('lin')
    await left.waitFor()
    const sidebar = page.locator('#odyssey-right-workspace-panel')
    expect(await sidebar.isVisible()).toBe(false)
    expect(await page.locator('iframe[data-digital-office=conversation]').count()).toBe(0)
    // On a cold launch the shell can restore a previously open panel
    // after the map has mounted. A later manual expansion must still win.
    const restorePanel = () => page.evaluate(() => {
      document.getElementById('odyssey-right-workspace-panel')!.hidden = false
      document.body.dataset.odysseyGlobalRightOpen = 'true'
      window.dispatchEvent(new Event('sherlock:global-right-panel-state'))
    })
    await restorePanel()
    await sidebar.waitFor({ state: 'hidden', timeout: 2000 })
    await page.evaluate(() => {
      const button = document.createElement('button')
      button.dataset.odysseyPanelEntry = 'right'
      button.setAttribute('aria-expanded', 'false')
      document.querySelector<HTMLElement>('[data-research-conversation-panel]')!.dataset.researchActive = 'true'
      document.body.append(button)
      button.click()
      button.remove()
    })
    await restorePanel()
    expect(await sidebar.isVisible()).toBe(true)
    const side = page.frameLocator('iframe[data-digital-office=conversation]')
    const welcome = side.locator('#empty')
    await welcome.getByText('点击地图上的分身开始对话', { exact: true }).waitFor()
    expect(await welcome.locator('strong').innerText()).toBe('想和谁聊聊？')
    const faces = welcome.locator('.team-faces svg[data-figure]')
    await expect.poll(() => faces.evaluateAll((nodes: SVGElement[]) =>
      nodes.filter(node => getComputedStyle(node).backgroundImage !== 'none').length)).toBe(3)
    expect(await faces.evaluateAll((nodes: SVGElement[]) => {
      const centers = nodes.map(node => {
        const rect = node.getBoundingClientRect()
        return rect.top + rect.height / 2
      })
      return Math.max(...centers) - Math.min(...centers) < 1 && nodes.every(node => {
        const style = getComputedStyle(node)
        return style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.borderWidth === '0px'
      })
    })).toBe(true)
    await capture('map-welcome')
    await page.evaluate(() => {
      document.getElementById('odyssey-right-workspace-panel')!.hidden = true
      document.body.dataset.odysseyGlobalRightOpen = 'false'
      window.dispatchEvent(new Event('sherlock:global-right-panel-state'))
    })
    expect(await scene.locator('[data-peer=reader]').count()).toBe(0)
    const box = await left.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 36, box.y + box.height / 2 + 7, { steps: 4 })
    await page.mouse.up()
    expect(await dock.count()).toBe(0)
    expect(await sidebar.isVisible()).toBe(false)
    await left.click()
    await field.waitFor()
    expect(await dock.getByText('这条消息来自聊天应用').count()).toBe(1)
    expect(await dock.locator('.im-message-avatar .im-digital-avatar').count()).toBe(1)
    expect(await page.locator('.im-office-composer').isVisible()).toBe(false)
    expect(await field.evaluate((n: HTMLElement) => n === document.activeElement)).toBe(true)
    await field.fill('明天的资料准备好了吗？')
    await field.press('Enter')
    await dock.getByText('收到，稍后发给你。').waitFor()
    await field.fill('留给林知夏的草稿')
    await capture('scene')
    await page.evaluate(
      () =>
        (document.querySelector<HTMLElement>('[data-research-conversation-panel]')!.dataset.researchActive = 'false'),
    )
    await field.waitFor({ state: 'hidden' })
    await page.waitForFunction(
      () =>
        (window as any).actions.filter((a: any) => a.action === 'set-visible-thread').at(-1)?.conversationId === null,
    )
    await page.evaluate(() => (window as any).incoming())
    await page.evaluate(
      () =>
        (document.querySelector<HTMLElement>('[data-research-conversation-panel]')!.dataset.researchActive = 'true'),
    )
    await dock.getByText('主人也能参与').waitFor()
    await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-research-conversation-panel]')!
      panel.replaceWith(panel.cloneNode(false))
    })
    await field.waitFor()
    expect(await field.inputValue()).toBe('留给林知夏的草稿')
    await page.evaluate(() => (window as any).chat())
    const chat = classic.locator('textarea')
    await chat.waitFor()
    expect(await chat.inputValue()).toBe('留给林知夏的草稿')
    expect(await classic.getByText('明天的资料准备好了吗？').count()).toBe(1)
    expect(await classic.getByText('收到，稍后发给你。').count()).toBe(1)
    await chat.fill('从聊天应用继续')
    await chat.press('Enter')
    await classic.getByText('从聊天应用继续').waitFor()
    await capture('chat')
    await page.evaluate(() => (window as any).enter('library'))
    await left.waitFor()
    await left.click()
    await dock.getByText('从聊天应用继续').waitFor()
    await field.fill('个人草稿')
    await peer('chen').click()
    await dock.getByText('陈越的历史消息').waitFor()
    expect(await field.inputValue()).toBe('')
    await page.evaluate(() => {
      ;(window as any).waitForLin = true
    })
    await left.click()
    await page.waitForFunction(() => !!(window as any).releaseLin)
    await peer('chen').click()
    await dock.getByText('陈越的历史消息').waitFor()
    await page.evaluate(() => {
      ;(window as any).releaseLin()
      ;(window as any).waitForLin = false
    })
    expect(await dock.locator('strong').textContent()).toBe('陈越的数字分身')
    expect(await field.inputValue()).toBe('')
    await dock.getByRole('button', { name: '关闭对话' }).click()
    await page.evaluate(() => {
      ;(window as any).rejectOnce = true
    })
    await scene.locator('[data-peer=lin]').press('Enter')
    await dock.getByRole('button', { name: '重试' }).click()
    await field.waitFor()
    expect(await field.inputValue()).toBe('个人草稿')
    await field.press('Escape')
    await dock.waitFor({ state: 'detached' })
    await scene.locator('[data-peer=lin]').press('Space')
    await field.waitFor()
    expect(await field.inputValue()).toBe('个人草稿')
    await capture('library')
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await expect.poll(() => dock.getAttribute('data-dark')).toBe('false')
    expect(await field.inputValue()).toBe('个人草稿')
    await scene.locator('button[data-venue=library]').click()
    await scene.locator('#venue-home').waitFor({ state: 'hidden' })
    await sidebar.waitFor({ state: 'hidden' })
    expect(await dock.count()).toBe(0)
    expect(await page.locator('.im-office-composer textarea').inputValue()).toBe('')
    await scene.getByRole('button', { name: '返回小镇' }).click()
    await scene.locator('button[data-venue=office]').click()
    await scene.locator('#venue-home').waitFor({ state: 'hidden' })
    const draft = scene.locator('#message')
    await draft.fill('给大家的草稿')
    const canvas = scene.locator('#view')
    // Find the actual moving character via the same hover hit-test as the
    // user, then click through the real canvas with a trusted pointer.
    const findPerson = () => canvas.evaluate((el: HTMLCanvasElement) => {
      const hint = document.getElementById('hint')!
      for (let y = 20; y < el.clientHeight - 50; y += 12) {
        for (let x = 12; x < el.clientWidth; x += 12) {
          el.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y }))
          if (!hint.hidden && hint.textContent?.includes('林知夏')) return { x, y }
        }
      }
    })
    let person: { x: number; y: number } | undefined
    await expect.poll(async () => person = await findPerson()).toBeDefined()
    expect(await sidebar.isVisible()).toBe(false)
    await canvas.click({ position: person })
    await field.waitFor()
    expect(await field.inputValue()).toBe('个人草稿')
    expect(await draft.inputValue()).toBe('给大家的草稿')
    await capture('in-room')
    await dock.getByRole('button', { name: '关闭对话' }).click()
    await expect.poll(() => page.locator('.im-office-composer textarea').inputValue()).toBe('给大家的草稿')
    await scene.getByRole('button', { name: '返回小镇' }).click()
    await left.waitFor()
    expect(await sidebar.isVisible()).toBe(false)
    // The guest has no house or desk here. The host and the viewer
    // must both be visible, with distinct actions after the pane resizes.
    const map = scene.locator('#town-hills')
    await map.press('Enter')
    const hills = scene.locator('#hills-view[open][data-ready]')
    await hills.locator('.hill-pins button[aria-label*="林知夏"]').click()
    const resident = hills.getByRole('button', { name: '与林知夏的分身对话' })
    const guest = hills.locator('#hills-self')
    await resident.waitFor()
    await guest.waitFor()
    await capture('home-visit')
    await resident.evaluate((el: HTMLButtonElement) => el.click())
    await guest.click()
    await hills.locator('#hills-self[aria-pressed=true]').waitFor()
    expect(await sidebar.isVisible()).toBe(false)
    await guest.click()
    await hills.locator('#hills-self[aria-pressed=false]').waitFor()
    const study = hills.locator('#hills-study')
    await study.evaluate((el: HTMLElement) => { el.dataset.org = 'other' })
    await resident.click()
    await study.evaluate((el: HTMLElement) => { el.dataset.org = 'org' })
    expect(await sidebar.isVisible()).toBe(false)
    await resident.click()
    await field.waitFor()
    expect(await sidebar.isVisible()).toBe(true)
    expect(await field.inputValue()).toBe('个人草稿')
    await capture('home-conversation')
    await guest.click()
    await hills.locator('#hills-self[aria-pressed=true]').waitFor()
    expect(await field.inputValue()).toBe('个人草稿')
    await guest.click()
    await hills.locator('#hills-self[aria-pressed=false]').waitFor()
    await dock.getByRole('button', { name: '关闭对话' }).click()
    await sidebar.waitFor({ state: 'hidden' })
    await resident.press('Enter')
    await field.waitFor()
    await dock.getByRole('button', { name: '关闭对话' }).click()
    await hills.locator('#hills-return').click()
    await hills.locator('.hill-pins button').first().waitFor()
    await hills.locator('#hills-return').click()
    await hills.waitFor({ state: 'hidden' })
    const checks = await page.evaluate(() => ({
      sends: (window as any).actions.filter((a: any) => a.action === 'send').map((a: any) => a.conversationId),
      first: (window as any).actions.find((a: any) => a.action === 'open-contact-assistant'),
      actions: (window as any).officeActions,
    }))
    expect(checks.sends).toEqual(['group:visit-lin', 'group:visit-lin'])
    expect(checks.first).toEqual({ action: 'open-contact-assistant', ownerId: 'lin', accountId: 'reader' })
    expect(checks.actions).not.toContain('post')
    expect(errors).toEqual([])
  } catch (error) {
    await capture('error')
    console.error(errors)
    throw error
  } finally {
    await browser.close()
  }
}, 130000)
