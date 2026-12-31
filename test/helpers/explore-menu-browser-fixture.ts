import {afterAll,beforeAll,expect} from 'vitest'
import {build} from 'esbuild'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)

// Register this suite's lifecycle only when explicitly requested by a test file.
export function createExploreBrowserFixture(evidence=process.env.SHERLOCK_EXPLORE_EVIDENCE??'/tmp/sherlock-explore-hover-20261031/browser',siren=false){
let browser:any,script:string
let uiExpect:any
beforeAll(async()=>{
 await mkdir(evidence,{recursive:true})
 const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 ${siren?"import './test/fixtures/siren-usage'":''}
 import { setTwinSpeechPlayer } from './src/preload/twin-speech'
 window.setTwinSpeechPlayer=setTwinSpeechPlayer
 import { townComputerChrome } from './src/preload/app-factory/town-computer-chrome'
 window.townComputerChrome=townComputerChrome
 import{mountUiLocalization}from'./src/preload/ui-localization';mountUiLocalization(document);
 import{mountDesktopMenuMaterial}from'./src/preload/desktop-menu-material';mountDesktopMenuMaterial(document);
 import{prepareWallpaperArtwork,createCustomWallpaperSurface}from'./src/preload/custom-wallpaper-renderer';
 import {setFactoryProfile,writeFactoryApp,unpublishFactoryApp,factoryManagementIcon,factoryPlusIcon} from './src/preload/app-factory/catalog';
 window.testAppCatalog={setFactoryProfile,writeFactoryApp,unpublishFactoryApp,factoryManagementIcon,factoryPlusIcon};
 import{mountExploreMenu}from'./src/preload/explore-menu';import{mountHomeOperations}from'./src/preload/home-operations';import{mountDesktopShellStyles}from'./src/preload/shell-style';mountDesktopShellStyles(document);import{mountAccountUi}from'./src/preload/account-ui';import{mountResearchBoardNotifications}from'./src/preload/research-board-notifications-ui';import{installExploreSearch}from'./src/preload/explore-search';import{mountHomeThemes,getHomeThemeController}from'./src/preload/home-themes';import{createHomeOperationsActions}from'./src/preload/home-operations-actions';import{installHomeOperationsNavigation}from'./src/preload/home-operations-navigation';
 let durable='default',user={id:'qa-owner',username:'研究员',createdAt:1,...window.initialAccountProfile},generation=0;window.calls=[];window.opened=[];window.rows=[{key:'board:b',title:'中际旭创研究工作台',area:'boards',boardId:'b',sessionId:'board-session',time:3,kind:'board',location:'个人看板'},{key:'session:n',title:'中际旭创现金流笔记',area:'workspaces',sessionId:'n',time:2,kind:'note',location:'研究工作区'},{key:'session:c',title:'中际旭创收入分析',area:'workspaces',sessionId:'c',time:1,kind:'session',location:'研究工作区'}];window.holdOpen=false;window.cancelled=0;let searchNavigation=0,sourceRefresh=()=>{};
 window.copied=[];window.copyFailure=false;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{if(window.copyFailure)throw Error('clipboard unavailable');window.copied.push(value)}}});window.actionHold=false;const original=document.querySelector('.VOzbGW_trigger');original.onclick=()=>{if(document.querySelector('.VOzbGW_panel'))return;const panel=document.createElement('div');panel.className='VOzbGW_panel';panel.innerHTML='<nav><div class="VOzbGW_navList"><button data-settings-section-id="general">通用设置</button></div></nav><button class="VOzbGW_close">关闭设置</button><div class="VOzbGW_content"><div class="VOzbGW_options"></div></div>';panel.querySelector('.VOzbGW_close').onclick=()=>panel.remove();document.body.append(panel)};
 window.testAccountProfile=profile=>{user={...user,...profile}};
 let avatar=null;const accountBridge={getSnapshot:async()=>({account:{user:{userId:'qa-owner',publicId:'1234567890'}}})};const disposeAccount=mountAccountUi(document,async(action,input)=>{window.calls.push({action});if(action==='logout'){user=null;generation++}if(action==='ai-quota')return{quota:window.quotaFixture};
  if(action==='avatar-set'){if(window.avatarSaveFailure)return{error:{code:'AVATAR_STORAGE_ERROR'}};window.avatarTarget=input.accountId;const png=new DataView(input.png.buffer,input.png.byteOffset);window.avatarSize=[png.getUint32(16),png.getUint32(20)];avatar='data:image/png;base64,'+btoa(String.fromCharCode(...input.png));return {avatar}}
  if(action==='avatar-reset')avatar=null;
  if(action==='avatar'||action==='avatar-reset')return {avatar};
  return{user}},accountBridge,{explore:true});
 const offBell=mountResearchBoardNotifications(document,{getSnapshot:async()=>({version:1,eventSeq:1,account:{status:'ready',generation:1,user:{userId:'qa-owner',username:'研究员',publicId:'1234567890'}},favorites:[],boards:[],current:null,recoveries:[],notifications:{cursor:0,unreadCount:0,pendingCount:0,notifications:[]}}),subscribe:()=>()=>{}});
 const offSearch=installExploreSearch(document,{generation:()=>generation,results:query=>window.rows.filter(row=>row.title.toLowerCase().includes(query.trim().toLowerCase())),subscribe:fn=>{sourceRefresh=fn;return()=>{}},cancelOpen:()=>{window.cancelled++;searchNavigation++},open:async row=>{const navigation=searchNavigation;if(window.holdOpen)await new Promise(resolve=>window.releaseOpen=resolve);if(navigation===searchNavigation)window.opened.push(row.key)}});
 const snapshot={current:'current',byId:{current:{id:'current',title:'保留会话'}},ids:['current']};const offNavigation=installHomeOperationsNavigation({document,sessions:{list:{getSnapshot:()=>snapshot,subscribe:()=>()=>{}},binding:()=>({session:{getSnapshot:()=>({})}}),subagentAddress:()=>undefined,open:()=>{}},workspaces:{list:{getSnapshot:()=>({items:[]})},connectWorkspace:async()=>''},inputHub:{shell:()=>({snapshot:{phase:'plain',draftRev:0}})},composerBlocks:{storeFor:()=>({getSnapshot:()=>undefined})}});
 const actions=createHomeOperationsActions(document,{request:async()=>({type:'snapshot',snapshot:{rows:[{kind:'skill',id:'builtin:efund-ppt-maker',name:'PPT',enabled:true,revision:1},{kind:'skill',id:'builtin:ework-equity-research',name:'研报',enabled:true,revision:1}]}}),useSkill:async input=>window.calls.push({skill:input.id,prefill:input.prefill.text})});
 window.wallpaperCalls=[];
 if(window.enableCustomWallpapers) window.wallpaperRenderer={prepareWallpaperArtwork,createCustomWallpaperSurface};
 const savedWallpapers=new Map();
 const wallpaperStorage=window.enableCustomWallpapers?{
  list:async()=>[...savedWallpapers.values()].map(({image,...entry})=>entry),
  read:async id=>savedWallpapers.get(id)?.image??null,
  generate:async ({prompt,image},signal)=>{
   signal.throwIfAborted();window.wallpaperCalls.push({prompt,hasReference:image?.startsWith('data:image/jpeg;base64,')??false});
   if(window.holdWallpaper) await new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    window.finishWallpaper=error=>error?reject(Error(error)):resolve();
   });
   signal.throwIfAborted();return image??window.wallpaperGeneratedImage;
  },
  save:async value=>{const entry={...value,id:'custom-'+crypto.randomUUID()};savedWallpapers.set(entry.id,entry);const {image,...summary}=entry;return summary},
  remove:async id=>savedWallpapers.delete(id)
 }:undefined;
 let offTheme,offExplore;const mount=()=>{offTheme=mountHomeThemes(document,{get:()=>durable,set:theme=>{durable=theme;window.calls.push({theme});return true}},wallpaperStorage);offExplore=mountExploreMenu(document,{assistant:window.twinSource,
  recentFiles:{list:async()=>window.recentSource?.list()??[],resolve:async id=>window.recentSource?.resolve(id)??null},
  onOpenApp:async app=>window.calls.push({openApp:app}),themeController:getHomeThemeController(document),onToggleAppearance:async()=>{window.calls.push({appearance:true});document.body.toggleAttribute('data-ds-dark-theme')},onAction:async(card,context)=>{window.actionSignal=context.signal;if(window.actionHold)await new Promise(resolve=>window.releaseAction=resolve);if(!context.signal.aborted)await actions.run(card,context)},onExample:async(kind,context)=>{window.exampleContext=context;window.exampleWasOpen=document.querySelector('dialog.odyssey-explore').open;if(window.exampleHold)await new Promise(resolve=>window.releaseExample=resolve);if(context.signal.aborted)return;await context.demoEntry.closeOwned();window.calls.push({example:kind,aborted:context.signal.aborted})}})};mount();
 let offLegacy;window.fixture={legacyStart(){offLegacy=mountHomeOperations(document)},legacyStop(){offLegacy?.();offLegacy=undefined},restart(){offExplore();offTheme();mount()},generation(){generation++;sourceRefresh()},selected:()=>getHomeThemeController(document).getSelected(),dispose(){offExplore();offTheme();offSearch();offBell();disposeAccount();offNavigation();actions.dispose()}};
 `},bundle:true,format:'iife',platform:'browser',write:false,logLevel:'silent',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'production-assets',setup(builder){
  builder.onResolve({filter:/\?(?:inline|raw|url&inline)$/},args=>({path:args.path.startsWith('.')?resolve(args.resolveDir,args.path.replace(/\?(?:inline|raw|url&inline)$/, '' )):require.resolve(args.path.replace(/\?(?:inline|raw|url&inline)$/, '' )),namespace:args.path.endsWith('?raw')?'raw':'asset'}))
  builder.onLoad({filter:/.*/,namespace:'raw'},async args=>({contents:'export default '+JSON.stringify(await readFile(args.path,'utf8')),loader:'js'}))
  builder.onLoad({filter:/.*/,namespace:'asset'},async args=>{const mime=args.path.endsWith('.svg')?'image/svg+xml':args.path.endsWith('.png')?'image/png':args.path.endsWith('.webp')?'image/webp':'image/jpeg';return{contents:'export default '+JSON.stringify('data:'+mime+';base64,'+(await readFile(args.path)).toString('base64')),loader:'js'}})
 }}]});script=result.outputFiles[0]!.text
 const playwright=pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH || '/Users/heyafeng/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js')
 const runtime=await import(/* @vite-ignore */playwright.href)
 uiExpect=(await import(/* @vite-ignore */new URL('./test.mjs',playwright).href)).expect
 // SwiftShader software rasterization makes the real GL previews dominate the
 // suite deadline on macOS. Use the same local Metal path as the client, while
 // retaining the existing software fallback on other platforms.
 browser=await(runtime.default??runtime).chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || '/Users/heyafeng/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell',args:['--enable-unsafe-swiftshader',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
 const probe=await browser.newPage()
 try{const renderer=await probe.evaluate(()=>{const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2');if(!gl)return{available:false};const debug=gl.getExtension('WEBGL_debug_renderer_info');gl.clearColor(.125,.25,.375,1);gl.clear(gl.COLOR_BUFFER_BIT);const pixel=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return{available:true,vendor:debug?gl.getParameter(debug.UNMASKED_VENDOR_WEBGL):null,renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null,pixel:[...pixel]}});await writeFile(evidence+'/browser-renderer.json',JSON.stringify({platform:process.platform,...renderer},null,2))}finally{await probe.close()}
},60000)
afterAll(()=>browser?.close())
async function fixture({dark=true,width=1600,height=1000,deviceScaleFactor=1,reduced=true,collapsed=false,clock=false,customWallpapers=false,quotaFixture=undefined as unknown,accountProfile=undefined as {username:string,displayName?:string|null}|undefined}={}){
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,reducedMotion:reduced?'reduce':'no-preference'}),page=await context.newPage(),errors:string[]=[]
 page.on('pageerror',(error:Error)=>errors.push(error.message))
 await page.route('https://explore.test/**',(route:any)=>route.fulfill({contentType:'text/html',body:`<!doctype html><html data-odyssey-locale="zh"><meta charset="UTF-8"><style>body{--dsw-alias-interactive-bg-hover:rgba(150,150,150,.18);margin:0;background:linear-gradient(140deg,#10161d,#243b52);font:16px system-ui;color:#ddd}#sidebar{position:fixed;left:0;top:0;bottom:0;width:${collapsed?80:250}px;background:#151719;padding:16px;box-sizing:border-box}#footer{position:absolute;bottom:16px;left:16px;right:16px}.pI_x6G_centerCol{margin-left:260px;padding:20px}textarea{width:650px;height:130px;background:#333;color:#ddd;border:0;border-radius:20px;padding:16px;font:16px system-ui}.wSkVaW_root{height:100vh;box-sizing:border-box}.wSkVaW_header{height:40px}.wSkVaW_composerHero{margin-top:22vh}h1{font-weight:500;font-size:28px}button{font:inherit}body:not([data-ds-dark-theme]){background:linear-gradient(130deg,#dde2e7,#aac5d6);color:#27333e}body:not([data-ds-dark-theme]) #sidebar{background:#eee;color:#27333e}</style><body ${dark?'data-ds-dark-theme':''} ${collapsed?'data-sidebar-collapsed="true"':''}><aside id="sidebar" class="hHd-Xa_root ${collapsed?'hHd-Xa_collapsed':''}"><b>EWork Odyssey</b><p>看板区</p><p>中际旭创研究工作台</p><p>工作区</p><p>专业研究笔记</p><footer id="footer"><button class="VOzbGW_trigger">设置</button></footer></aside><main class="pI_x6G_centerCol"><section class="wSkVaW_root" data-odyssey-page="home"><header class="wSkVaW_header" data-srb-session-header data-ework-notes-session="current"><span>保留会话</span><div data-srb-tabs><button data-conversation-view-id="chat" aria-selected="true">对话</button><button data-conversation-view-id="research" aria-selected="false" onclick="this.setAttribute('aria-selected','true')">研究</button><button data-conversation-view-id="notes" aria-selected="false" onclick="this.setAttribute('aria-selected','true')">笔记</button></div></header><div class="wSkVaW_composerHero"><h1>探索更远，洞见更深</h1><textarea aria-label="保留的原输入框" data-odyssey-file-reference-session="current">原草稿必须保留</textarea></div></section></main></body></html>`}))
 await page.route('https://explore.test/figma-self-avatar.png',(route:any)=>route.fulfill({contentType:'image/png',path:resolve('build/brand/figma-self-avatar.png')}));await page.route('https://explore.test/fonts/NotoSansSC.woff2',(route:any)=>route.fulfill({contentType:'font/woff2',path:resolve('build/fonts/NotoSansSC.woff2')}));await page.goto('https://explore.test/');if(clock)await page.clock.install({time:new Date('2026-10-30T00:00:00Z')});await page.evaluate((value:unknown)=>{(window as any).quotaFixture=value},quotaFixture);await page.evaluate((value:boolean)=>{(window as any).enableCustomWallpapers=value},customWallpapers);await page.evaluate((value: unknown)=>{(window as any).initialAccountProfile=value},accountProfile);await page.addScriptTag({content:script});await page.getByRole('button',{name:'探索',exact:true}).waitFor();await uiExpect(page.locator('.sherlock-account-button')).toHaveAttribute('data-explore-trigger','');await page.evaluate(()=>document.fonts.ready);expect(errors).toEqual([])
 return{page,context,errors,async close(){await context.close()}}
}
async function open(page:any){await page.getByRole('button',{name:'探索',exact:true}).click();await uiExpect(page.getByRole('dialog',{name:'探索',exact:true})).toBeVisible();await page.locator('.odyssey-explore-content').evaluate((node:HTMLElement)=>Promise.all(node.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished)))}
async function clickExploreControl(page:any,selector:string){const node=page.locator('dialog.odyssey-explore '+selector),box=await node.boundingBox();expect(box).not.toBeNull();const point={x:box.x+box.width/2,y:box.y+box.height/2};expect(await node.evaluate((node:HTMLElement,point:any)=>node.contains(document.elementFromPoint(point.x,point.y)),point)).toBe(true);await page.mouse.click(point.x,point.y)}

 return{evidence,fixture,open,clickExploreControl,uiExpect:(...args:any[])=>uiExpect(...args)}
}

// Use the real chrome, which reserves room for the rail and the title bar.
// A centred scale alone misses the extra offset from the display's chin.
export async function mountTownDesktop(page:any, depth = 1) {
  await page.evaluate((count:number) => {
    const root = document.createElement('div')
    root.id = 'root'
    const sidebar = document.getElementById('sidebar')!
    sidebar.style.zIndex = '1'
    root.append(sidebar, document.querySelector('main')!)
    document.body.prepend(root)
    const chrome = (window as any).townComputerChrome(document, () => chrome.hide())
    for (let level = 1; level <= count; ++level) chrome.show('砚秋', level, {
      aspect: innerWidth / innerHeight, ratio: 1.121 / .631,
      bezel: {width: 1.182 / 1.121, height: .699 / .631, dx: 0, dy: .008 / .631},
    })
  }, depth)
}
