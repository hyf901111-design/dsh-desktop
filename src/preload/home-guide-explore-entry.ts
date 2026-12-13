import {homeGuideTargetPoint,type HomeGuidePointerAction} from './home-guide-pointer'
import type {HomeOperationActionContext} from './home-operations'
import type {HomeGuideKind} from './home-guides'
import {homeGuideMode,homeGuideWelcomeCreate,isSidebarImageEntry,isSidebarNewSessionEntry,isSidebarNewSpreadsheetEntry,isSidebarNewPresentationEntry,sidebarHomeSelector,sidebarMoreItemSelector,type HomeGuideEntryAction} from './home-guide-entry-native'
type Options={homeEmpty?:boolean;context:HomeOperationActionContext;signal:AbortSignal;pointer:{perform(action:HomeGuidePointerAction):Promise<void>};assert():void;beforeWelcome?():Promise<void>|undefined;nativeClick(target:HTMLElement):void;activate(target:HTMLElement,action:HomeGuideEntryAction,click:(onClick?:()=>void)=>Promise<void>):Promise<void>}

export async function closeExploreWithGuidePointer(document: Document, context: HomeOperationActionContext,
 pointer: Options['pointer'], check: () => void) {
 const entry=context.demoEntry
 if(!entry)throw Error('探索演示入口已变化。')
 let closing:Promise<void>|undefined
 await pointer.perform({target:entry.closeTarget,action:'click',hover:'none',onClick:()=>{
  check();homeGuideTargetPoint(document,entry.closeTarget)
  closing=entry.closeOwned();void closing.catch(()=>{})
 }})
 await closing;check()
 if(document.querySelector('dialog[data-explore-menu][open]'))throw Error('探索尚未关闭，未继续操作。')
}

/** Only visible native controls. The final click consumes one prepared-session lease. */
export async function playExploreHomeGuideEntry(document:Document,kind:HomeGuideKind,options:Options){
 const win=document.defaultView!,check=()=>{if(options.signal.aborted||options.context.signal.aborted)throw new DOMException('演示入口已取消。','AbortError');options.assert()}
 const visible=(node:HTMLElement)=>{try{homeGuideTargetPoint(document,node);return true}catch{return false}}
 const unique=<T extends HTMLElement>(nodes:Iterable<T>):T|undefined=>{const all=[...new Set(nodes)].filter(visible);if(all.length>1)throw Error('可见入口不唯一，请重新打开探索。');return all[0]}
 const wait=async<T>(read:()=>T|undefined)=>{const expires=Date.now()+6000;for(;;){check();const value=read();if(value)return value;if(Date.now()>=expires)throw Error('可见入口尚未就绪，请重新打开探索。');await new Promise(resolve=>win.setTimeout(resolve,25))}}
 const click=async(target:HTMLElement)=>{
  check()
  await options.pointer.perform({target,action:'click',hover:'none',onClick:()=>{
   check();homeGuideTargetPoint(document,target);options.nativeClick(target)
  }})
  check()
 }
 const activate=async(target:HTMLElement,action:HomeGuideEntryAction)=>{
  check()
  await options.activate(target,action,onClick=>options.pointer.perform({target,action:'click',hover:'none',onClick:()=>{
   check();homeGuideTargetPoint(document,target);onClick?.()
  }}))
  check()
 }
 await closeExploreWithGuidePointer(document,options.context,options.pointer,check)
 // Settings covers the sidebar. Use its own exit control before navigating.
 const settings=document.querySelector('.VOzbGW_overlay')
 if(settings){
  const back=unique(settings.querySelectorAll<HTMLButtonElement>('button.sherlock-settings-back,button[aria-label="返回应用"],button[aria-label="Back to app"]'))
  if(!back)throw Error('请先返回应用后再播放演示。')
  await click(back);await wait(()=>!document.querySelector('.VOzbGW_overlay')?true:undefined)
 }
 const openMore=async()=>{
  const more=await wait(()=>unique(document.querySelectorAll<HTMLButtonElement>('[data-dsh-sidebar-root] button.st-more')))
  if(more.getAttribute('aria-expanded')!=='true')await click(more)
 }
 const mode=homeGuideMode(kind)
 const imagePoster=kind==='image-poster'
 if(mode!=='chat'||imagePoster){
  const create=()=>{
   const button=homeGuideWelcomeCreate(document,kind)
   return button&&visible(button)?button:undefined
  }
  // The research surface already has its own composer. Consume its native
  // shortcut directly so opening an intermediate Welcome cannot rebind it.
  const activeResearch=mode==='research'&&!document.body.dataset.workspaceSurface&&
   !!document.querySelector('.pI_x6G_centerCol .wSkVaW_root[data-odyssey-page="research"]:not([hidden],[data-odyssey-subagent-panel] *)')
  const welcomeCreate=create()
  // Switching the source session to Notes would rebind its mode-specific draft
  // before the lease can open the isolated demo. Consume the sidebar entry directly.
  const directAction: HomeGuideEntryAction | undefined=imagePoster?'open-images':kind==='spreadsheet'?'new-spreadsheet':
   kind==='presentation-edit'?'new-presentation':activeResearch?'new-research':kind==='note'&&!welcomeCreate?'new-note':undefined
  if(directAction||!welcomeCreate){
   const sidebar=await wait(()=>unique(document.querySelectorAll<HTMLElement>('[data-dsh-sidebar-root]')))
   const isEntry=imagePoster?isSidebarImageEntry:mode==='spreadsheet'?isSidebarNewSpreadsheetEntry:mode==='presentation'?isSidebarNewPresentationEntry:
    (target:HTMLElement)=>isSidebarNewSessionEntry(target,mode==='notes'?'new-note':'new-research')
   const matching=(nodes:Iterable<HTMLButtonElement>)=>unique([...nodes].filter(isEntry))
   let launcher=matching(sidebar.querySelectorAll<HTMLButtonElement>('[data-navigation-rail] button'))??
    matching(sidebar.querySelectorAll<HTMLButtonElement>('button'))
   if(!launcher){
    await openMore()
    launcher=await wait(()=>matching(document.querySelectorAll<HTMLButtonElement>(sidebarMoreItemSelector)))
   }
   if(directAction){
    await activate(launcher,directAction)
    return
   }
   // Opening Welcome unmounts the source editor. Confirm its draft before leaving.
   await options.beforeWelcome?.()
   check()
   await click(launcher)
  }
  // Opening an app from the rail does not create a session. Its Welcome
  // button is the only click that consumes the prepared demo session.
  await activate(await wait(create),'workspace-create')
  return
 }
 const root=document.body.dataset.workspaceSurface?undefined:await wait(()=>unique(document.querySelectorAll<HTMLElement>('.pI_x6G_centerCol .wSkVaW_root')))
 const emptyHome=options.homeEmpty!==false&&root?.dataset.odysseyPage==='home'&&![...root.querySelectorAll<HTMLTextAreaElement>('textarea')].some(input=>input.value.trim())&&!root.querySelector('[data-note-reference-chip],[data-research-inline-reference],[data-input-attachment]')
 const input=emptyHome&&root&&unique([...root.querySelectorAll<HTMLTextAreaElement>('textarea')].filter(node=>!node.readOnly))
 if(input){await activate(input,'home-input');return}
 const home=unique(document.querySelectorAll<HTMLButtonElement>(sidebarHomeSelector))
 if(home){await activate(home,'sidebar-home');return}
 const sidebar=await wait(()=>unique(document.querySelectorAll<HTMLElement>('[data-dsh-sidebar-root]')))
 const matching=(nodes:Iterable<HTMLButtonElement>)=>unique([...nodes].filter(node=>isSidebarNewSessionEntry(node,'new-chat')))
 let target=matching(sidebar.querySelectorAll<HTMLButtonElement>('button'))
 if(!target){
  await openMore()
  target=await wait(()=>matching(document.querySelectorAll<HTMLButtonElement>(sidebarMoreItemSelector)))
 }
 await activate(target,'new-chat')
}

/** Wait for the SDK's target session and mode to own a stable visible root.
 * A header may update before React replaces its former conversation root. */
export async function waitForHomeGuideNativeView(document:Document,sessionId:string,kind:HomeGuideKind,options:{signal:AbortSignal;assert():void}){
 const win=document.defaultView!,mode=homeGuideMode(kind),deadline=Date.now()+6000
 let previous:HTMLElement|undefined,stable=0
 const check=()=>{if(options.signal.aborted)throw new DOMException('演示入口已取消。','AbortError');options.assert()}
 const frame=()=>new Promise<void>((resolve,reject)=>{let raf=0,timer=0;const clean=()=>{win.cancelAnimationFrame(raf);win.clearTimeout(timer);options.signal.removeEventListener('abort',abort)},finish=()=>{clean();resolve()},abort=()=>{clean();reject(new DOMException('演示入口已取消。','AbortError'))};options.signal.addEventListener('abort',abort,{once:true});raf=win.requestAnimationFrame(finish);timer=win.setTimeout(finish,48);if(options.signal.aborted)abort()})
 for(;;){
  check();const candidates=[...document.querySelectorAll<HTMLElement>('.pI_x6G_centerCol .wSkVaW_root')].filter(resident=>{
   if(resident.closest('[data-odyssey-subagent-panel]'))return false
   const header=resident.querySelector<HTMLElement>('[data-srb-session-header][data-ework-notes-session]'),tabs=header?.querySelector('[data-srb-tabs]'),tab=tabs?.querySelector<HTMLElement>('[data-conversation-view-id="'+mode+'"]')
   if(header?.dataset.eworkNotesSession!==sessionId)return false
   // Mode tabs can already belong to the new header while the old editor is still mounted.
   if(resident.dataset.homeGuideViewSession!==undefined&&resident.dataset.homeGuideViewSession!==sessionId)return false
   try{
    homeGuideTargetPoint(document,resident)
    if(kind==='presentation-edit'){
     const view=resident.querySelector<HTMLElement>('[data-ework-presentation-view]')
     if(resident.dataset.odysseyPage!=='presentation'||view?.dataset.eworkPresentationView!==sessionId)return false
     homeGuideTargetPoint(document,view);return true
    }
    if(tabs){if(tab?.getAttribute('aria-selected')!=='true')return false;if(!document.documentElement.hasAttribute('data-navigation-sidebar-only'))homeGuideTargetPoint(document,tab);return true}
    // Dedicated Boards intentionally omit mode tabs. Their ordinary canvas is
    // also suppressed while the guide's transition owns the resident. Read the
    // actual React render's session/mode, not the absence of a tab or canvas.
    if(mode!=='research'||resident.dataset.odysseyPage!=='research'||resident.dataset.homeGuideViewSession!==sessionId||resident.dataset.homeGuideBoardOnly!=='true')return false
    const canvases=[...resident.querySelectorAll<HTMLElement>('[data-research-canvas]')].filter(canvas=>{if(canvas.closest('.wSkVaW_root')!==resident||canvas.closest('[data-odyssey-subagent-panel]'))return false;try{homeGuideTargetPoint(document,canvas);return true}catch{return false}})
    return canvases.length===0||canvases.length===1&&canvases[0]!.dataset.researchPreviewSession===sessionId
   }catch{return false}
  })
  const resident=candidates.length===1?candidates[0]:undefined
  if(resident&&resident===previous)stable++;else{previous=resident;stable=0}
  if(resident&&stable>=2){check();return{resident,center:resident.closest<HTMLElement>('.pI_x6G_centerCol')!}}
  if(Date.now()>deadline)throw Error('示例模式尚未就绪，请重试。')
  await frame()
 }
}
