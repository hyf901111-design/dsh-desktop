import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('opens contacts and old messages from global search and searches from the Chat recents header', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import { mountMessagingWorkspace } from './src/preload/messaging/workspace'
    import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
    import { showSidebarSessionSearch } from './src/preload/sidebar-session-search'
    const conversationId='direct:bob'
    const person={id:'bob',name:'小明'}
    const conv={id:conversationId,title:'小明',kind:'direct',memberIds:['self','bob'],updatedAt:500,unread:0}
    const state={status:'online',accountId:'self',unread:0,directory:{self:{id:'self',name:'本人'},
      contacts:[person],organization:{id:'a',name:'组织'},rooms:[]},conversations:[conv],addedContactIds:[],refreshedAt:0}
    const msg=(i)=>({id:'m'+i, conversationId,status:'sent',text:i === 1 ? '之前的月报':'消息 '+i,senderName:'小明',
      senderId:'bob',createdAt:i,mentions:[],attachments:[]})
    const history=Array.from({length:100},(_,i)=>msg(i+2))
    window.calls=[]
    const im=mountMessagingWorkspace(document,new WorkspaceSurfaceHost(document),{
      filePath:()=>'',copyText:async()=>{},request:async req=>{
        window.calls.push(req)
        switch(req.action){
          case 'search-chat':
            if(req.query==='慢')await new Promise(resolve=>setTimeout(resolve,650))
            if(req.query==='小明'&&req.contacts)return {items:[{kind:'contact',accountId:'self',id:'bob',title:'小明',createdAt:0}]}
            if(req.query==='月报')return {items:[{kind:'message',accountId:'self',id:req.before?'m2':'m1',
              title:'小明',conversationId,createdAt:10,snippet:req.before?'更早月报':'之前的月报'}],before:req.before?undefined:{id:'m1',createdAt:10}}
            return {items:[]}
          case 'create-direct':return conv
          case 'has-message':return {exists:true}
          case 'thread':return {conversationId,messages:req.before?[msg(1)]:history,draft:{conversationId,text:'保留草稿',attachments:[]}}
          case 'list-reactions':return {messages:[],recent:[]}
          case 'set-visible-thread':return {ok:true}
          default:return state
        }
      }
    })
    window.im=im
    window.globalSearch=()=>showSidebarSessionSearch(document,{
      messaging:im.search,results:()=>[],subscribe:()=>()=>{},searchHistory:async q=>{
        if(q==='月报')throw Error('history offline')
        return {rows:[],indexing:false}
      },open:async()=>{throw Error('should not route chat through a workspace')}
    })
    document.getElementById('open').onclick=window.globalSearch
    document.addEventListener('sherlock:search-session-opened',()=>{window.openedWrongSurface=true})
    ` }, bundle: true, write: false, loader: {'.png':'dataurl','.webp':'dataurl','.svg':'dataurl','.css':'text'}, define:{'process.env.NODE_ENV':'"production"'} })
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page = await browser.newPage({viewport:{width:1100,height:740}})
    page.setDefaultTimeout(5000)
    const errors: string[]=[]
    page.on('pageerror',(error:Error)=>errors.push(error.message))
    await page.route('https://chat.test/', (route:any) => route.fulfill({contentType:'text/html',body:`<!doctype html>
      <style>body{margin:0;display:flex;height:100vh}aside{width:300px}main{flex:1;position:relative}</style>
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><button id="open">全局搜索</button><div data-srb-navigation-scroll></div></aside>
      <main class="pI_x6G_centerCol" data-pane="conversation"></main>`}))
    await page.goto('https://chat.test/')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    const dialog=page.locator('.srb-session-search')
    const input=dialog.locator('input')
    await page.locator('#open').click()
    await input.fill('小明')
    await dialog.locator('[data-session-result="contact:bob"]').click()
    await page.locator('[data-message-id=m101]').waitFor()
    expect(await page.evaluate(()=>(window as any).calls.some((r:any)=>r.action==='create-direct'&&r.accountId==='self'&&r.userId==='bob'))).toBe(true)
    const button=page.locator('.im-sidebar-actions button[aria-label="搜索聊天记录"]')
    await button.click()
    await input.fill('慢')
    await expect.poll(()=>page.evaluate(()=>(window as any).calls.some((r:any)=>r.query==='慢'))).toBe(true)
    await input.fill('月报')
    await dialog.locator('[data-session-result="message:m1"]').waitFor()
    await dialog.getByRole('button',{name:'显示更多聊天记录'}).click()
    await dialog.locator('[data-session-result="message:m2"]').waitFor()
    await page.waitForTimeout(550)
    expect(await dialog.locator('[data-session-result]').count()).toBe(2)
    await dialog.locator('[data-session-result="message:m1"]').click()
    await page.locator('[data-message-id=m1][data-reply-highlight=true]').waitFor()
    expect(await page.locator('.im-composer textarea').inputValue()).toBe('保留草稿')
    expect(await page.evaluate(()=>(window as any).calls.some((r:any)=>r.query==='月报'&&r.contacts===false))).toBe(true)
    await page.evaluate(()=>{(window as any).globalSearch()})
    await input.fill('月报')
    await dialog.locator('[data-session-result="message:m1"]').waitFor()
    await input.press('Enter')
    await dialog.waitFor({state:'detached'})
    expect(await page.evaluate(()=>document.body.dataset.workspaceSurface)).toBe('messaging')
    expect(await page.evaluate(()=>(window as any).openedWrongSurface)).toBeUndefined()
    await button.click()
    await input.fill('月报')
    await dialog.locator('[data-session-result="message:m1"]').waitFor()
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('sherlock:account-state',{detail:{accountId:'other'}})))
    await dialog.waitFor({state:'detached'})
    expect(errors).toEqual([])
  } finally { await browser.close() }
})
