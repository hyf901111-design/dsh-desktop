import {afterAll,beforeAll,expect,it} from 'vitest'
import {build} from 'esbuild'
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
let browser,script,sidebarSource,css
const output=process.env.SHERLOCK_ACCOUNT_RAIL_OUTPUT||'/tmp/sidebar-account-rail-20261026'
beforeAll(async()=>{
 await mkdir(output,{recursive:true})
 sidebarSource=(await readFile('node_modules/@deepseek-ai/dsh-client-ui-sidebar/lib/client.js','utf8')).replace('exports.apply = apply;','exports.apply = apply;exports.__Root=SidebarRoot;')
 const assets='node_modules/@deepseek-ai/dsh-web-frontend/dist/assets',files=await readdir(assets);css=await readFile(join(assets,files.find(name=>/^index-.*\.css$/.test(name))),'utf8')
 css+='\n'+(await Promise.all(['figma-final-shell','figma-refinements','explore-menu'].map(name=>readFile('src/preload/'+name+'.css','utf8')))).join('\n')
 script=(await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {mountFloatingSurfaces} from './src/preload/floating-surfaces'
 import {createCommandButton} from './src/preload/command-mark'
 import commandMark from './src/shared/command-mark.svg?raw'
 import * as React from 'react';import * as jsx from 'react/jsx-runtime';import{createPortal,flushSync}from'react-dom';import{createRoot}from'react-dom/client';import * as primitives from '@deepseek-ai/dsh-client-ui-primitives';import{mountAccountUi}from'./src/preload/account-ui';import{mountResearchBoardNotifications}from'./src/preload/research-board-notifications-ui';import{scheduledStyles}from'./src/preload/scheduled/style';
 let fake;fake=new Proxy(function(){},{get:()=>fake,apply:()=>fake,construct:()=>({})});let descriptor;window.__ModuleLoader__={load:value=>descriptor=value};new Function(window.sidebarSource)();const native=descriptor.factory(id=>id==='react'?React:id==='react/jsx-runtime'?jsx:id==='react-dom'?{createPortal}:id==='@deepseek-ai/dsh-client-ui-primitives'?primitives:fake)
 // The slot supplies its native settings mount point. The account and bell
 // controls themselves come from the real preload helpers below; only I/O is fixed.
 const style=document.createElement('style');style.textContent=scheduledStyles;document.head.append(style)
 let collapsed=true;const root=createRoot(document.getElementById('root'));const render=()=>flushSync(()=>root.render(<div data-sidebar-collapsed={collapsed?'true':undefined} style={{width:collapsed?80:260,height:'100vh'}}><native.__Root collapsed={collapsed} width={260} t={key=>key} toggleSidebar={()=>{collapsed=!collapsed;render()}} startSession={()=>{}} startResearchSession={()=>{}} renderSlot={name=>name==='sidebar.settings'?<div data-slot='sidebar.settings'><button className='VOzbGW_trigger' aria-label='原生设置挂载点'>设置</button></div>:name==='sidebar.workspaces'?<div style={{height:80}}>QA workspace</div>:null}/></div>));render()
 let receiveNotification;const state={eventSeq:1,account:{user:{userId:'qa-account',publicId:'QA12345',username:'H'}},notifications:{unreadCount:0,notifications:[]}},bridge={getSnapshot:async()=>state,subscribe:listener=>{receiveNotification=listener;return()=>{}},invoke:async(action,input)=>{if(action==='notifications.feedbackImage')return {ok:true,value:{image:window.lastNotificationAction.input.images[input.position]}};window.lastNotificationAction={action,input};return {ok:true}}};const offAccount=mountAccountUi(document,async()=>({user:{id:'qa-account',username:'H',createdAt:1}}),bridge,window.withCommand?{explore:true,command:createCommandButton(document,commandMark)}:{}),offBell=mountResearchBoardNotifications(document,bridge)
 const offSurfaces=mountFloatingSurfaces(document)
 window.railFixture={receiveFeedback(){receiveNotification({type:'state',state:{...state,eventSeq:2,notifications:{notifications:[{notificationId:'received-image',eventVersion:1,type:'feedback',boardId:'',boardTitle:'问题反馈',message:'',imageHashes:['hash'],createdAt:1,readAt:2}]}}})},setCollapsed(value){collapsed=value;render()},dispose(){offSurfaces();offBell();offAccount();root.unmount()}};
 `},bundle:true,jsx:'automatic',platform:'browser',format:'iife',write:false,logLevel:'silent',loader:{'.css':'empty','.svg':'dataurl'},plugins:[{name:'raw-assets',setup(b){b.onResolve({filter:/\.css\?inline$/},args=>({path:resolve(args.resolveDir,args.path.split('?')[0]),namespace:'rail-css'}));b.onLoad({filter:/.*/,namespace:'rail-css'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));b.onResolve({filter:/\?(raw|url&inline)$/},args=>({path:resolve(args.resolveDir,args.path.replace(/\?(raw|url&inline)$/,'')),namespace:'rail-assets'}));b.onLoad({filter:/.*/,namespace:'rail-assets'},async args=>{const bytes=await readFile(args.path);return{contents:JSON.stringify(args.path.endsWith('.png')?'data:image/png;base64,'+bytes.toString('base64'):bytes.toString('utf8')),loader:'json'}})}}]})).outputFiles[0].text
 const pw=await import(pathToFileURL('/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href);browser=await(pw.default??pw).chromium.launch({headless:true,executablePath:'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
},30000)
afterAll(()=>browser?.close())
async function fixture(mode,height=720){
 const page=await browser.newPage({viewport:{width:800,height},deviceScaleFactor:2,reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('https://rail.local/**',async route=>{const path=new URL(route.request().url()).pathname;if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><div id="root"></div>'});if(['/figma-self-avatar.png','/figma-sidebar-bell.svg'].includes(path))return route.fulfill({body:await readFile('build/brand'+path),contentType:path.endsWith('.png')?'image/png':'image/svg+xml'});return route.fulfill({status:404,body:''})})
 await page.goto('https://rail.local/');await page.addStyleTag({content:css+'\nhtml,body{margin:0;height:100%;font:14px system-ui;background:#eee;--dsw-specific-sidebar-fill:#f5f5f5;--dsw-alias-label-primary:#252525;--dsw-alias-label-secondary:#777;--dsw-alias-interactive-bg-hover:#0001}body[data-ds-dark-theme]{background:#071a4f;--dsw-specific-sidebar-fill:#101111;--dsw-alias-label-primary:#ddd;--dsw-alias-label-secondary:#999;--dsw-alias-interactive-bg-hover:#fff1}'});await page.evaluate(({source,mode})=>{window.sidebarSource=source;window.withCommand=mode==='command';if(mode==='dark')document.body.setAttribute('data-ds-dark-theme','')},{source:sidebarSource,mode});await page.addScriptTag({content:script});if(mode!=='command')await page.locator('.sherlock-account-button .sherlock-account-avatar[data-authenticated=true]').waitFor();await page.locator('.srb-bell').waitFor();return{page,errors}
}
async function geometry(page){return page.evaluate(()=>{const box=selector=>{const node=document.querySelector(selector),r=node.getBoundingClientRect(),s=getComputedStyle(node);return{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,radius:s.borderRadius,background:s.backgroundColor}};return{account:box('.sherlock-account-button'),avatar:box('.sherlock-account-avatar'),bell:box('.srb-bell'),footer:box('.hHd-Xa_footArea'),viewport:innerHeight}})}
it.each(['light','dark'])('keeps the collapsed native account hover circular and leaves comfortable space below both controls in %s',async mode=>{
 const{page,errors}=await fixture(mode)
 try{
  await page.locator('.sherlock-account-button').hover();const value=await geometry(page);await writeFile(join(output,mode+'-collapsed.json'),JSON.stringify(value,null,2)+'\n');await page.screenshot({path:join(output,mode+'-collapsed.png')})
  expect(value.account.width).toBe(36);expect(value.account.height).toBe(36);expect(value.account.radius).toBe('50%');expect(value.viewport-value.account.bottom).toBeGreaterThanOrEqual(16);expect(value.viewport-value.account.bottom).toBeLessThanOrEqual(22);expect(value.bell.bottom).toBeLessThan(value.account.y);expect(value.account.x+18).toBeCloseTo(value.bell.x+value.bell.width/2,2)
  expect(await page.locator('.sherlock-account-button').evaluate(el=>document.elementFromPoint(el.getBoundingClientRect().x+18,el.getBoundingClientRect().y+18)===el.querySelector('i')||document.elementFromPoint(el.getBoundingClientRect().x+18,el.getBoundingClientRect().y+18)===el)).toBe(true);expect(errors).toEqual([])
 }finally{await page.evaluate(()=>window.railFixture.dispose());await page.close()}
},10000)
it.each(['light','dark'])('keeps the expanded native footer unchanged, preserves both real buttons and opens their existing menus after toggling in %s',async mode=>{
 const{page,errors}=await fixture(mode,620)
 try{
  await page.locator('.hHd-Xa_toggle').click();await page.waitForSelector('[data-dsh-sidebar-wide=true]');const wide=await geometry(page);expect(wide.account.height).toBe(42);expect(wide.account.width).toBeGreaterThan(100);expect(wide.account.radius).toBe('8px');expect(wide.viewport-wide.account.bottom).toBeLessThan(16)
  await page.evaluate(()=>{window.accountNode=document.querySelector('.sherlock-account-button');window.bellNode=document.querySelector('.srb-bell')});await page.locator('.hHd-Xa_toggle').click();await page.waitForSelector('[data-dsh-sidebar-wide=false]');await expect.poll(()=>page.locator('.sherlock-account-button').evaluate(el=>el.getBoundingClientRect().height)).toBe(36);expect(await page.evaluate(()=>window.accountNode===document.querySelector('.sherlock-account-button')&&window.bellNode===document.querySelector('.srb-bell'))).toBe(true)
  await page.locator('.sherlock-account-button').click();await page.locator('.sherlock-account-menu').waitFor();expect(await page.locator('.sherlock-account-button').getAttribute('aria-expanded')).toBe('true');await page.locator('.sherlock-account-button').click();await page.locator('.srb-bell').click();await page.locator('.srb-notifications').waitFor();expect(await page.locator('.srb-bell').getAttribute('aria-expanded')).toBe('true');expect(errors).toEqual([])
 }finally{await page.evaluate(()=>window.railFixture.dispose());await page.close()}
},10000)

it('sizes notification actions to their labels and lets users pick, paste and send feedback screenshots', async () => {
 const {page, errors} = await fixture('dark')
 try {
  await page.getByRole('button', {name:'消息中心'}).click()
  const center = page.locator('.srb-notifications')
  const report = center.getByRole('button', {name:'问题反馈'})
  const header = await report.evaluate(el => {
   const range = document.createRange()
   range.selectNodeContents(el)
   const text = range.getBoundingClientRect()
   const button = el.getBoundingClientRect()
   return { inside: text.left >= button.left && text.right <= button.right,
    gap: el.nextElementSibling.getBoundingClientRect().left - button.right,
    consistent: getComputedStyle(el).fontSize === getComputedStyle(el.nextElementSibling).fontSize }
  })
  expect(header.inside && header.consistent).toBe(true)
  expect(header.gap).toBeGreaterThan(0)
  await report.click()
  expect(await center.textContent()).not.toContain('hyf90')
  const png = await page.evaluate(() => {
   const canvas = document.createElement('canvas')
   return canvas.toDataURL('image/png').split(',')[1]
  })
  await center.locator('input[type=file]').setInputFiles({ name:'桌面.png', mimeType:'image/png', buffer:Buffer.from(png,'base64') })
  await center.getByAltText('附图 1').waitFor()
  await center.locator('textarea').evaluate((el, data) => {
   const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], '截图.png', {type:'image/png'})
   const clipboardData = new DataTransfer()
   clipboardData.items.add(file)
   el.dispatchEvent(new ClipboardEvent('paste', {bubbles:true, cancelable:true, clipboardData}))
  }, png)
  await center.getByAltText('附图 2').waitFor()
  await center.getByRole('button', {name:'移除图片 1'}).click()
  expect(await center.locator('.srb-problem-previews img').count()).toBe(1)
  await center.getByRole('button', {name:'发送反馈'}).click()
  await report.waitFor()
  expect(await page.evaluate(()=>window.lastNotificationAction)).toMatchObject({
   action:'notifications.feedback', input:{message:'',images:['data:image/png;base64,'+png]}
  })
  await page.evaluate(()=>window.railFixture.receiveFeedback())
  await center.getByRole('button', {name:'查看图片 1'}).click()
  const image = page.getByRole('dialog', {name:'查看图片 1'}).locator('.srb-dialog-body img')
  await expect.poll(()=>image.evaluate(el=>el.complete && el.naturalWidth)).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await image.waitFor({state:'detached'})
  expect(errors).toEqual([])
 } finally { await page.close() }
})

it('places the command above notifications when collapsed and between explore and notifications when expanded',async()=>{
 const {page,errors}=await fixture('command')
 try {
  const rect=selector=>page.locator(selector).boundingBox()
  const trigger=page.locator('.odyssey-quick-command')
  await trigger.evaluate(el=>el.setAttribute('aria-pressed','true'))
  await expect.poll(()=>trigger.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  expect(await trigger.evaluate(el=>[getComputedStyle(el).boxShadow,getComputedStyle(el).borderWidth])).toEqual(['none','0px'])
  const command=await rect('.odyssey-quick-command'), bell=await rect('.srb-bell')
  expect(command.y+command.height).toBeLessThanOrEqual(bell.y)
  await page.evaluate(()=>window.railFixture.setCollapsed(false))
  await page.locator('.hHd-Xa_collapsed').waitFor({state:'detached'})
  const expanded=await rect('.odyssey-quick-command')
  expect((await rect('.sherlock-account-button')).x).toBeLessThan(expanded.x)
  expect(expanded.x+expanded.width).toBeLessThanOrEqual((await rect('.srb-bell')).x)
  expect(errors).toEqual([])
 }finally{await page.evaluate(()=>window.railFixture.dispose());await page.close()}
},10000)

it('shows one Siren beta hint on hover or keyboard focus in both rail layouts',async()=>{
 const {page,errors}=await fixture('command')
 try {
  const button=page.getByRole('button',{name:'Siren beta',exact:true})
  const tip=page.locator('[role=tooltip][data-command-tooltip]:popover-open')
  expect(await button.getAttribute('title')).toBeNull()
  for(const collapsed of [true,false]){
   await page.evaluate(value=>window.railFixture.setCollapsed(value),collapsed)
   await page.locator('.hHd-Xa_collapsed').waitFor({state:collapsed?'attached':'detached'})
   await page.evaluate(dark=>{
    document.body.style.setProperty('--odyssey-menu',dark?'rgba(43,43,43,.68)':'rgba(255,255,255,.78)')
    document.body.style.setProperty('--odyssey-text',dark?'#eee':'#292b2f')
   },collapsed)
   await button.hover()
   await tip.waitFor()
   const fill=await tip.evaluate(el=>{
    const ctx=document.createElement('canvas').getContext('2d')
    ctx.fillStyle=getComputedStyle(el).backgroundColor
    ctx.fillRect(0,0,1,1)
    return Array.from(ctx.getImageData(0,0,1,1).data)
   })
   expect(fill).toEqual(collapsed?[43,43,43,255]:[255,255,255,255])
   expect(await tip.textContent()).toBe('Siren beta\n用语音或文字控制奥德赛')
   const box=await tip.boundingBox(), anchor=await button.boundingBox()
   expect(box.x).toBeGreaterThanOrEqual(12)
   expect(box.y+box.height).toBeLessThan(anchor.y)
   await page.screenshot({path:join(output,'siren-'+(collapsed?'collapsed':'expanded')+'.png')})
   await page.mouse.move(680,250)
   await tip.waitFor({state:'hidden'})
  }
  await page.evaluate(()=>document.documentElement.dataset.odysseyLocale='en')
  await button.focus()
  await tip.waitFor()
  expect(await tip.textContent()).toBe('Siren beta\nControl Odyssey by voice or text')
  await page.keyboard.press('Escape')
  await tip.waitFor({state:'hidden'})
  expect(errors).toEqual([])
 }finally{await page.evaluate(()=>window.railFixture.dispose());await page.close()}
},15000)

it('leaves the bell clickable above the footer through open, fade-out and rapid toggles',async()=>{
 const {page,errors}=await fixture('command',520)
 try {
  const bell=page.locator('.srb-bell'),panel=page.locator('.srb-notifications')
  for(const collapsed of [true,false]){
   await page.evaluate(value=>window.railFixture.setCollapsed(value),collapsed)
   await page.emulateMedia({reducedMotion:'no-preference'})
   const frames=await bell.evaluate(el=>{
    const icon=el.querySelector('.srb-bell-icon')
    // Match the branded glyph, which is larger than the base 16px fallback.
    icon.style.width=icon.style.height='20px'
    el.click()
    const panel=document.querySelector('.srb-notifications')
    const swing=icon.getAnimations()[0], b=el.getBoundingClientRect()
    const keyframes=swing.effect.getKeyframes()
    // Sample while rotating, since inspecting only the final frame misses
    // a temporary loss of centering while the animation owns transform.
    const offsets=keyframes.map(frame=>{
     swing.currentTime=frame.computedOffset*swing.effect.getTiming().duration
     const r=icon.getBoundingClientRect()
     return Math.hypot(r.x+r.width/2-b.x-b.width/2,r.y+r.height/2-b.y-b.height/2)
    })
    return [keyframes.map(f=>f.transform),
     panel.getAnimations()[0]?.effect.getKeyframes().map(f=>f.opacity),Math.max(...offsets)]
   })
   expect(frames[0]).toContain('rotate(-16deg)')
   expect(frames[1]).toEqual(['0','1'])
   expect(frames[2]).toBeLessThan(3)
   const b=await bell.boundingBox(),p=await panel.boundingBox()
   expect(p.y).toBeGreaterThanOrEqual(11)
   expect(p.y+p.height).toBeLessThanOrEqual(b.y-9)
   expect(await bell.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})).toBe(true)
   await panel.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)))
   await page.screenshot({path:join(output,'center-'+collapsed+'.png')})
   await bell.click()
   expect(await bell.getAttribute('aria-expanded')).toBe('false')
   await panel.waitFor({state:'detached'})
   expect(await bell.evaluate(el=>{
    el.click();el.click()
    const old=document.querySelector('.srb-notifications[inert]')
    const fading=old?.getAnimations().some(a=>a.effect.getKeyframes().at(-1).opacity==='0')
    el.click()
    return fading
   })).toBe(true)
   await expect.poll(()=>panel.count()).toBe(1)
   await page.keyboard.press('Escape')
   await panel.waitFor({state:'detached'})
   await page.emulateMedia({reducedMotion:'reduce'})
   await bell.click()
   expect(await panel.evaluate(el=>el.getAnimations().length)).toBe(0)
   await bell.click()
   expect(await panel.count()).toBe(0)
  }
  expect(errors).toEqual([])
 }finally{await page.evaluate(()=>window.railFixture.dispose());await page.close()}
},15000)
