import {beforeAll,afterAll,it,expect} from 'vitest'
import {build} from 'esbuild'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
let browser,script,css,runtimeSource
beforeAll(async()=>{
 const result=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
 import{playExploreHomeGuideEntry}from'./src/preload/home-guide-explore-entry';import{createHomeGuidePointer}from'./src/preload/home-guide-pointer';import{installResidentEntryFixture}from'./test/fixtures/home-guide-resident-entry-browser';window.installResidentEntryFixture=installResidentEntryFixture;
 import{WorkspaceSurfaceHost}from'./src/preload/workspace-surface-host';
 window.presentationDragProbe=async()=>{
  document.querySelector('dialog')?.close()
  const row=document.createElement('div')
  row.style.cssText='position:fixed;top:200px;left:850px;width:140px;height:32px'
  row.className='knowledge-panel-row'
  row.dataset.homeGuideFileSource='ppt-file-drag'
  row.innerHTML='<span class="knowledge-file-icon">PDF</span><span class="knowledge-panel-name">参考.pdf</span>'
  document.body.append(row)
  const input=document.querySelector('textarea')
  const controller=new AbortController(),frames=[]
  const pointer=createHomeGuidePointer(document,{runId:'ppt-file-drag',signal:controller.signal,wait:()=>Promise.resolve(),waitUntilPlaying:()=>Promise.resolve()})
  try{
   let label
   await pointer.perform({target:input,fromTarget:row,action:'drag',onFrame:frame=>{
    frames.push(frame.phase)
    const preview=document.querySelector('[data-home-guide-drag-file="ppt-file-drag"]')
    if(preview)label=preview.textContent
   }})
   return {frames,label}
  }finally{pointer.dispose();row.remove()}
 };

 window.entryFixture=(page,kind)=>{
  const moreButton='<button class="st-more" aria-label="更多" aria-haspopup="menu" aria-expanded="false">更多</button>';
  document.body.innerHTML='<nav data-dsh-sidebar-root><button aria-label="新建对话">新建对话</button><button aria-label="新建研究">新建研究</button><button data-sidebar-new-note aria-label="新建笔记">新建笔记</button>'+moreButton+'</nav><main class="pI_x6G_centerCol"><div class="wSkVaW_root"><div data-srb-tabs><button data-conversation-view-id="chat">对话</button><button data-conversation-view-id="research">研究</button><button data-conversation-view-id="notes">笔记</button><button data-conversation-view-id="spreadsheet">表格</button></div><textarea></textarea><article>原有正文</article></div></main><button id="other-session">用户切换会话</button><dialog data-explore-menu><button data-explore-close>关闭探索</button><p>当前探索用例菜单</p></dialog>';
  const root=document.querySelector('.wSkVaW_root'),sidebar=document.querySelector('nav'),input=document.querySelector('textarea'),dialog=document.querySelector('dialog'),close=document.querySelector('[data-explore-close]'),controller=new AbortController(),actions=[];let owner='source',activated=false;
  delete document.body.dataset.workspaceSurface;root.dataset.odysseyPage=page.startsWith('home')?'home':page==='notes'?'conversation':page==='research-draft'?'research':page;input.value=page.startsWith('home')&&page!=='home-draft'?'':'用户原有草稿';root.querySelector('article').hidden=page.startsWith('home');if(page==='notes'){document.body.dataset.workspaceSurface='notes';root.style.display='none'}
  const originalDraft=input.value
  if(page==='collapsed-browser-over-image'||page==='knowledge-collapsed')sidebar.innerHTML='<button data-sidebar-home aria-label="主页">主页</button>'+moreButton;
  if(page==='collapsed-note')sidebar.querySelector('[data-sidebar-new-note]').hidden=true;
  for(const tab of root.querySelectorAll('[data-conversation-view-id]')){tab.setAttribute('aria-selected',String(tab.dataset.conversationViewId===(page==='home-research'?'research':page==='home-notes'?'notes':page.startsWith('home')?'chat':page==='notes'?'notes':page==='research'?'research':'chat')));tab.onclick=()=>{actions.push('tab:'+tab.dataset.conversationViewId)}}
  const nativeClicks=[];
  const welcomeMode=label=>({
   '新建研究':'research','新建笔记':'notes','新笔记':'notes','新建表格':'spreadsheet','演示':'presentation'
  })[label];
  const openWelcome=label=>{
   const mode=welcomeMode(label);if(!mode)return;
   actions.push('welcome:'+mode);
   const welcome=document.createElement('section');welcome.dataset.workspaceSurface='app-welcome';
   document.body.dataset.workspaceSurface='app-welcome';
   if(page==='research-draft'&&mode==='notes')input.value='笔记模式的草稿';
   welcome.style.cssText='position:fixed;inset:30px 80px 100px 220px;background:white;z-index:10';
   welcome.innerHTML='<header data-workspace-welcome-view="'+mode+'"></header><button style="margin:80px" data-workspace-app-create>新建</button>';
   welcome.querySelector('button').onclick=()=>{actions.push('create:'+mode);welcome.remove();delete document.body.dataset.workspaceSurface};
   document.body.append(welcome);
  };
  for(const node of sidebar.querySelectorAll('button'))node.addEventListener('click',event=>{
   const label=node.getAttribute('aria-label');nativeClicks.push(label);if(!event.defaultPrevented)openWelcome(label);
  });
  const more=sidebar.querySelector('.st-more');if(more)more.onclick=()=>{
   actions.push('more');const menu=document.createElement('div');menu.className='st-menu';menu.dataset.sidebarMore='true';
   menu.setAttribute('popover','manual');menu.setAttribute('role','menu');
   const collapsed=sidebar.querySelector('[data-sidebar-home]');
   menu.innerHTML=(collapsed?'<button role="menuitem">新建对话</button><button role="menuitem">新建研究</button>':'')+'<button role="menuitem">新笔记</button><button role="menuitem">新建表格</button><button role="menuitem">演示</button>';
   document.body.append(menu);menu.showPopover();more.setAttribute('aria-expanded','true');
   for(const button of menu.querySelectorAll('button'))button.onclick=event=>{nativeClicks.push(button.textContent);menu.remove();more.setAttribute('aria-expanded','false');if(!event.defaultPrevented)openWelcome(button.textContent)};
  };
  close.onclick=()=>{actions.push('close');dialog.close()};document.querySelector('#other-session').onclick=()=>owner='foreign';dialog.showModal();
  const pointer=createHomeGuidePointer(document,{runId:'entry-'+kind,signal:controller.signal,initialPosition:{x:430,y:260},wait:ms=>new Promise(resolve=>setTimeout(resolve,ms)),waitUntilPlaying:()=>Promise.resolve()});
  const frames=[];const drawn={perform:action=>pointer.perform({...action,onFrame:frame=>frames.push({target:action.target.dataset.conversationViewId||action.target.getAttribute('aria-label')||action.target.tagName,phase:frame.phase})})};
  const context={signal:controller.signal,revealComposer:async()=>{throw Error('programmatic reveal forbidden')},demoEntry:{closeTarget:close,closeOwned:async()=>close.click()}};
  window.entryProbe={controller,actions,nativeClicks,pointer,frames,preparing:false,snapshot:()=>({owner,draft:input.value,body:root.querySelector('article').textContent,activated}),start:()=>playExploreHomeGuideEntry(document,kind,{homeEmpty:window.entryHomeEmpty,context,signal:controller.signal,pointer:drawn,assert:()=>{if(owner!=='source'||page==='research-draft'&&input.value!==originalDraft)throw new DOMException('source changed','AbortError')},nativeClick:node=>node.click(),activate:async(node,action,click)=>{
   let opening
   await click(()=>{
    window.entryProbe.preparing=true
    window.entryProbe.preparePhase=frames.at(-1)?.phase
    opening=(async()=>{
     await window.entryPrepareGate
     actions.push('activate:'+action)
     if(action==='new-spreadsheet'||action==='new-presentation'||action==='new-research'||action==='new-note'){const event=new MouseEvent('click',{bubbles:true,cancelable:true});event.preventDefault();node.dispatchEvent(event);delete document.body.dataset.workspaceSurface}
     else node.click()
     if(node===input)node.focus()
     activated=true
    })()
   })
   await opening
  }}).finally(()=>pointer.dispose())};
  if(page==='surface'||page.startsWith('knowledge-')){document.body.dataset.workspaceSurface=page==='surface'?'plugin':'knowledge';root.style.display='none';const back=document.createElement('button');const label=page==='surface'?'返回应用':'返回工作区';back.className='workspace-back-button';back.setAttribute('aria-label',label);back.textContent=label;back.onclick=()=>{actions.push('back');delete document.body.dataset.workspaceSurface;root.style.display=''};document.body.append(back)}
  if(page.endsWith('browser-over-image')||page==='settings-over-browser'){
   const host=new WorkspaceSurfaceHost(document)
   for(const surface of ['image-factory','browser']){
    const layer=document.createElement('section');layer.style.cssText='position:absolute;left:200px;top:30px;width:800px;height:650px'
    const back=document.createElement('button');back.className='workspace-back-button';back.setAttribute('aria-label','返回工作区');back.textContent='返回工作区'
    back.onclick=()=>{actions.push('back:'+surface);host.back()};layer.append(back);host.register(surface,layer);host.open(surface)
   }
  }
  if(page==='settings-over-browser'||page==='unsupported'){
   const settings=document.createElement('div');settings.className='VOzbGW_overlay';settings.style.cssText='position:fixed;inset:0;z-index:200';
   if(page==='settings-over-browser'){
    const back=document.createElement('button');back.className='sherlock-settings-back';back.textContent='返回应用';
    back.onclick=()=>{actions.push('close-settings');settings.remove()};settings.append(back)
   }
   document.body.append(settings)
  }
 };
 `},bundle:true,format:'iife',platform:'browser',write:false,logLevel:'silent',plugins:[{name:'raw-css',setup(build){build.onResolve({filter:/\.css\?raw$/},args=>({path:args.resolveDir+'/'+args.path.slice(0,-4),namespace:'raw-css'}));build.onLoad({filter:/.*/,namespace:'raw-css'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}))}}]});script=result.outputFiles[0].text;css=await readFile('src/preload/home-guides.css','utf8');runtimeSource=await readFile('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js','utf8')
 const p=await import(pathToFileURL(process.env.SHERLOCK_TEST_PLAYWRIGHT||'/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js').href);browser=await(p.chromium??p.default.chromium).launch({headless:true,executablePath:process.env.SHERLOCK_TEST_CHROMIUM||'/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'})
})
afterAll(()=>browser?.close())
async function fixture(start,kind,reduced=true){const context=await browser.newContext({viewport:{width:1100,height:800},reducedMotion:reduced?'reduce':'no-preference'}),page=await context.newPage();await page.route('http://127.0.0.1/guide-entry-ready',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));await page.goto('http://127.0.0.1/guide-entry-ready');await page.setContent('<style>body{margin:0}nav{position:fixed;left:0;top:0;width:180px;height:780px}nav button{display:block;margin:10px}main{position:absolute;left:200px;top:30px;width:800px;height:650px}.wSkVaW_root{width:100%;height:100%}textarea{width:650px;height:100px}dialog{width:650px;height:400px;margin:100px auto}[data-explore-close]{position:absolute;right:10px;top:10px}[data-sidebar-more]{position:fixed;left:10px;top:180px}#other-session{position:fixed;left:10px;bottom:0}</style>');await page.addStyleTag({content:css});await page.addScriptTag({content:script});await page.evaluate(([start,kind])=>window.entryFixture(start,kind),[start,kind]);return{context,page}}

it('opens the notes demo from a research session without swapping its input draft',async()=>{
 const {context,page}=await fixture('research-draft','note')
 try{
  const before=await page.evaluate(()=>window.entryProbe.snapshot())
  await page.evaluate(()=>window.entryProbe.start())
  expect(await page.evaluate(()=>({actions:window.entryProbe.actions,state:window.entryProbe.snapshot()})))
   .toEqual({actions:['close','activate:new-note'],state:{...before,activated:true}})
 }finally{await context.close()}
})
it.each(['board','note','ppt','report','workbench'].flatMap(kind=>['home','chat','research','notes'].map(start=>[kind,start])))('navigates %s from visible %s through one Explore close and native route without changing source content',async(kind,start)=>{
 const{context,page}=await fixture(start,kind);try{const before=await page.evaluate(()=>window.entryProbe.snapshot());await page.evaluate(()=>window.entryProbe.start());const result=await page.evaluate(()=>({actions:window.entryProbe.actions,clicks:window.entryProbe.nativeClicks,state:window.entryProbe.snapshot()}));expect(result.actions.filter(x=>x==='close')).toHaveLength(1);expect(result.actions[0]).toBe('close');const research=['board','workbench'].includes(kind);expect(result.actions).toEqual(kind==='note'?['close','activate:new-note']:research&&start==='research'?['close','activate:new-research']:research?['close','welcome:research','activate:workspace-create','create:research']:['close','activate:'+(start==='home'?'home-input':'new-chat')]);expect(result.state).toMatchObject({...before,activated:true});expect(result.clicks.length).toBe(kind==='note'||research||start!=='home'?1:0)}finally{await context.close()}
})
it.each([['board','新建研究','research'],['note','新笔记','notes'],['workbench','新建研究','research']])('uses the named More menu entry for collapsed %s playback',async(kind,label,mode)=>{
 const {context,page}=await fixture('collapsed-browser-over-image',kind);try{
  const before=await page.evaluate(()=>window.entryProbe.snapshot())
  await page.evaluate(()=>window.entryProbe.start())
  const result=await page.evaluate(()=>({actions:window.entryProbe.actions,clicks:window.entryProbe.nativeClicks,state:window.entryProbe.snapshot()}))
  expect(result.actions).toEqual(kind==='note'?['close','more','activate:new-note']:['close','more','welcome:'+mode,'activate:workspace-create','create:'+mode])
  expect(result.clicks).toEqual(['更多',label])
  expect(result.state).toMatchObject({...before,activated:true})
 }finally{await context.close()}
})
it.each(['ppt','report'])('uses the visible Home button for %s with a collapsed sidebar',async kind=>{
 const{context,page}=await fixture('collapsed-browser-over-image',kind)
 try{
  const before=await page.evaluate(()=>window.entryProbe.snapshot())
  await page.evaluate(()=>window.entryProbe.start())
  const result=await page.evaluate(()=>({actions:window.entryProbe.actions,clicks:window.entryProbe.nativeClicks,state:window.entryProbe.snapshot()}))
  expect(result.actions).toEqual(['close','activate:sidebar-home'])
  expect(result.clicks).toEqual(['主页'])
  expect(result.state).toMatchObject({...before,activated:true})
 }finally{await context.close()}
})
it.each(['ppt','report'])('starts %s from the visible home composer when the mode tabs are collapsed',async kind=>{
 const{context,page}=await fixture('home',kind)
 try{
  await page.locator('[data-srb-tabs]').evaluate(el=>el.hidden=true)
  await page.evaluate(()=>window.entryProbe.start())
  expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close','activate:home-input'])
 }finally{await context.close()}
})
it('animates the PPT reference PDF ghost into the real composer hit target',async()=>{
 const{context,page}=await fixture('home','ppt')
 try{
  const result=await page.evaluate(()=>window.presentationDragProbe())
  expect(result).toMatchObject({label:'PDF参考.pdf'})
  expect(result.frames).toEqual(expect.arrayContaining(['pressed','dragging','released']))
 }finally{await context.close()}
})
it('uses collapsed More then its actual Note menu item and keeps the pointer above both top layers',async()=>{
 const{context,page}=await fixture('collapsed-note','note',false);try{await page.evaluate(()=>{window.entryRun=window.entryProbe.start();window.pointerSamples=[];window.entrySampling=setInterval(()=>{const node=document.querySelector('[data-home-guide-pointer]');if(node&&!node.hidden)window.pointerSamples.push({top:node.matches(':popover-open'),state:node.dataset.state,run:node.dataset.homeGuidePointer})},8)});await page.evaluate(()=>window.entryRun);const result=await page.evaluate(()=>{clearInterval(window.entrySampling);return{actions:window.entryProbe.actions,samples:window.pointerSamples,clicks:window.entryProbe.nativeClicks}});expect(result.actions).toEqual(['close','more','activate:new-note']);expect(result.clicks).toEqual(['更多','新笔记']);expect(result.samples.length).toBeGreaterThan(15);expect(result.samples.every(x=>x.top&&x.run==='entry-note')).toBe(true);expect(result.samples.some(x=>x.state==='moving')).toBe(true)}finally{await context.close()}
})
it.each(['surface','knowledge-surface','browser-over-image'])('uses the visible New Chat entry directly from %s',async start=>{const{context,page}=await fixture(start,'report');try{await page.evaluate(()=>window.entryProbe.start());expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close','activate:new-chat'])}finally{await context.close()}})
it('stops if settings has no visible exit control',async()=>{const{context,page}=await fixture('unsupported','report');try{const result=await page.evaluate(async()=>{try{await window.entryProbe.start();return'ok'}catch(error){return error.message}});expect(result).toContain('返回应用');expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close'])}finally{await context.close()}})
it.each(['home','chat','knowledge-collapsed'])('opens the presentation editor from the visible More menu on %s',async start=>{
 const {context,page}=await fixture(start,'presentation-edit')
 try{
  const before=await page.evaluate(()=>window.entryProbe.snapshot())
  await page.evaluate(()=>window.entryProbe.start())
  expect(await page.evaluate(()=>({actions:window.entryProbe.actions,clicks:window.entryProbe.nativeClicks,state:window.entryProbe.snapshot()})))
   .toEqual({actions:['close','more','activate:new-presentation'],clicks:['更多','演示'],state:{...before,activated:true}})
 }finally{await context.close()}
})
it.each(['knowledge-collapsed','knowledge-surface','home','chat'])('uses sidebar More to create the spreadsheet demo from %s',async start=>{
 const {context,page}=await fixture(start,'spreadsheet')
 try{
  const before=await page.evaluate(()=>window.entryProbe.snapshot())
  await page.evaluate(()=>window.entryProbe.start())
  const result=await page.evaluate(()=>({actions:window.entryProbe.actions,clicks:window.entryProbe.nativeClicks,state:window.entryProbe.snapshot()}))
  expect(result.actions).toEqual(['close','more','activate:new-spreadsheet'])
  expect(result.clicks).toEqual(['更多','新建表格'])
  expect(result.state).toMatchObject({...before,activated:true})
  expect(await page.locator('[data-sidebar-more]').count()).toBe(0)
 }finally{await context.close()}
})
it.each(['browser-over-image','settings-over-browser'])('uses More and New Spreadsheet with Browser on top of Images from %s', async start => {
 const {context,page}=await fixture(start,'spreadsheet')
 try{
  const before=await page.evaluate(()=>window.entryProbe.snapshot())
  await page.evaluate(()=>window.entryProbe.start())
  const result=await page.evaluate(()=>({actions:window.entryProbe.actions,clicks:window.entryProbe.nativeClicks,state:window.entryProbe.snapshot(),surface:document.body.dataset.workspaceSurface}))
  expect(result.actions).toEqual(['close',...start==='settings-over-browser'?['close-settings']:[],'more','activate:new-spreadsheet'])
  expect(result.clicks).toEqual(['更多','新建表格'])
  expect(result.state).toMatchObject({...before,activated:true})
  expect(result.surface).toBeUndefined()
 }finally{await context.close()}
},12000)
it.each(['cancel','navigate'])('stops before dismissal or activation on %s during the visible opening motion',async action=>{const{context,page}=await fixture('chat','ppt',false);try{await page.evaluate(()=>{window.entryRun=window.entryProbe.start().then(()=>({ok:true}),e=>({ok:false,name:e.name}))});await page.waitForTimeout(60);if(action==='cancel')await page.evaluate(()=>window.entryProbe.controller.abort());else await page.locator('#other-session').evaluate(button=>button.click());const result=await page.evaluate(()=>window.entryRun);expect(result.ok).toBe(false);expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual([]);expect(await page.evaluate(()=>window.entryProbe.snapshot().activated)).toBe(false)}finally{await context.close()}})

it.each([['ppt','home'],['report','home']])('uses already selected %s homepage input without clicking a selected tab',async(kind,start)=>{const{context,page}=await fixture(start,kind);try{await page.evaluate(()=>window.entryProbe.start());expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close','activate:home-input'])}finally{await context.close()}})
it.each([['board','research'],['workbench','research']])('opens the %s welcome before creating when the old composer is absent',async(kind,mode)=>{
 const {context,page}=await fixture('home',kind)
 try{
  await page.locator('textarea').evaluate(node=>node.remove())
  await page.evaluate(()=>{window.entryPrepareGate=new Promise(resolve=>window.releaseEntryPreparation=resolve);window.entryRun=window.entryProbe.start()})
  await page.waitForFunction(()=>window.entryProbe.preparing)
  expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close','welcome:'+mode])
  expect(await page.locator('[data-workspace-app-create]').isVisible()).toBe(true)
  await page.evaluate(()=>window.releaseEntryPreparation())
  await page.evaluate(()=>window.entryRun)
  expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close','welcome:'+mode,'activate:workspace-create','create:'+mode])
 }finally{await context.close()}
})
it('preserves a nonempty homepage draft by using the visible New route',async()=>{const{context,page}=await fixture('home-draft','ppt');try{const before=await page.evaluate(()=>window.entryProbe.snapshot());await page.evaluate(()=>window.entryProbe.start());expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(['close','activate:new-chat']);expect(await page.evaluate(()=>window.entryProbe.snapshot())).toMatchObject({...before,activated:true})}finally{await context.close()}})
it('starts preparation at pointer release and keeps the native entry single-use',async()=>{
 const{context,page}=await fixture('chat','ppt',false)
 try{
  await page.evaluate(()=>{window.entryPrepareGate=new Promise(resolve=>window.releaseEntryPreparation=resolve);window.entryRun=window.entryProbe.start()})
  await page.waitForFunction(()=>window.entryProbe.preparing)
  expect(await page.evaluate(()=>window.entryProbe.preparePhase)).toBe('released')
  expect(await page.evaluate(()=>window.entryProbe.frames.filter(frame=>frame.target==='新建对话'&&frame.phase==='pressed').length)).toBe(1)
  expect(await page.evaluate(()=>window.entryProbe.nativeClicks)).toEqual([])
  await page.evaluate(()=>window.releaseEntryPreparation())
  await page.evaluate(()=>window.entryRun)
  expect(await page.evaluate(()=>window.entryProbe.nativeClicks)).toEqual(['新建对话'])
 }finally{await context.close()}
})

it.each([['board','home-research'],['note','home-notes']])('uses the sidebar for selected %s home mode without a composer',async(kind,start)=>{const{context,page}=await fixture(start,kind);try{await page.locator('textarea').evaluate(node=>node.remove());await page.evaluate(()=>window.entryProbe.start());expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(kind==='note'?['close','activate:new-note']:['close','welcome:research','activate:workspace-create','create:research'])}finally{await context.close()}})

it.each(['note','board','ppt'])('uses real New when the native %s source has hidden attachments or references',async kind=>{const{context,page}=await fixture('home',kind);try{await page.evaluate(()=>window.entryHomeEmpty=false);await page.evaluate(()=>window.entryProbe.start());expect(await page.evaluate(()=>window.entryProbe.actions)).toEqual(kind==='board'?['close','welcome:research','activate:workspace-create','create:research']:['close',kind==='note'?'activate:new-note':'activate:new-chat'])}finally{await context.close()}})

async function residentFixture(hold=false){const f=await fixture('home','board');await f.page.evaluate(()=>{window.__ModuleLoader__={load:descriptor=>window.residentRuntimeDescriptor=descriptor}});await f.page.addScriptTag({content:runtimeSource});await f.page.evaluate(async hold=>{window.residentProbe=await window.installResidentEntryFixture(window.residentRuntimeDescriptor,hold)},hold);return f}
it('waits for the target SDK session and keyed Research resident before mounting a guide',async()=>{const{context,page}=await residentFixture();try{await page.evaluate(()=>{window.residentRun=window.residentProbe.start().then(()=>({ok:true}),error=>({ok:false,message:error.message}))});const result=await page.evaluate(()=>window.residentRun);expect(result).toEqual({ok:true});await page.waitForTimeout(80);expect(await page.evaluate(()=>({selected:window.residentProbe.sessions.list.getSnapshot().current,replaced:window.residentProbe.replaced,oldConnected:window.residentProbe.sourceRoot.isConnected,resident:document.querySelector('[data-home-guide-resident]')?.dataset.residentId,guide:!!document.querySelector('[data-home-guide]'),steps:window.residentProbe.steps}))).toMatchObject({selected:'prepared',replaced:true,oldConnected:false,resident:'prepared',guide:true,steps:['mount-board','board-library']})}finally{await page.evaluate(()=>window.residentProbe.dispose());await context.close()}})
it.each(['navigation','keyboard'])('still cancels real %s while the SDK target root is awaiting its mode commit',async action=>{const{context,page}=await residentFixture(true);try{await page.evaluate(()=>{window.residentRun=window.residentProbe.start().then(()=>({ok:true}),error=>({ok:false,name:error.name}))});await page.waitForFunction(()=>window.residentProbe.opened);if(action==='navigation')await page.evaluate(()=>window.residentProbe.sessions.open('foreign'));else {await page.locator('textarea').focus();await page.keyboard.press('A')}const result=await page.evaluate(()=>window.residentRun);expect(result.ok).toBe(false);expect(await page.locator('[data-home-guide]').count()).toBe(0);expect(await page.evaluate(()=>window.residentProbe.steps)).toEqual([])}finally{await page.evaluate(()=>window.residentProbe.dispose());await context.close()}})
it('accepts SDK textarea reuse after selection without changing the source draft',async()=>{const{context,page}=await residentFixture({reuseTextarea:true});try{const result=await page.evaluate(()=>window.residentProbe.start().then(()=>({ok:true}),error=>({ok:false,message:error.message})));expect(result).toEqual({ok:true});expect(await page.evaluate(()=>({selected:window.residentProbe.sessions.list.getSnapshot().current,reused:window.residentProbe.reusedTextarea,sourceDraft:window.residentProbe.inputs.source.snapshot.draft,targetDraft:window.residentProbe.inputs.prepared.snapshot.draft,resident:document.querySelector('[data-home-guide-resident]')?.dataset.residentId}))).toEqual({selected:'prepared',reused:true,sourceDraft:'原会话尚未发送的草稿',targetDraft:'',resident:'prepared'})}finally{await page.evaluate(()=>window.residentProbe.dispose());await context.close()}})
it.each(['navigation','typing'])('still cancels actual %s after SDK textarea reuse while the target view waits',async action=>{const{context,page}=await residentFixture({reuseTextarea:true,holdRoot:true});try{await page.evaluate(()=>{window.residentRun=window.residentProbe.start().then(()=>window.residentOutcome={ok:true},error=>window.residentOutcome={ok:false,name:error.name})});await page.waitForFunction(()=>window.residentProbe.reusedTextarea);await page.waitForTimeout(35);expect(await page.evaluate(()=>window.residentOutcome)).toBeUndefined();if(action==='navigation')await page.evaluate(()=>window.residentProbe.sessions.open('foreign'));else{await page.locator('textarea').evaluate(node=>node.focus());await page.keyboard.type('用户继续输入')}expect((await page.evaluate(()=>window.residentRun)).ok).toBe(false);expect(await page.locator('[data-home-guide]').count()).toBe(0);expect(await page.evaluate(()=>({draft:window.residentProbe.inputs.source.snapshot.draft,steps:window.residentProbe.steps}))).toEqual({draft:'原会话尚未发送的草稿',steps:[]})}finally{await page.evaluate(()=>window.residentProbe.dispose());await context.close()}})
