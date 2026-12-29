import {validateNoteMenu,noteMenuPresentation,noteMenuDocumentHtml} from '../shared/note-menu-presentation'
import {noteMenuItem,type NoteMenuState,type NoteMenuEvent} from '../shared/notes-menu'
import {noteMenuBounds,noteSubmenuBounds} from '../shared/note-menu-geometry'
type InlineMenuOptions={sessionId:string;signal:AbortSignal;current():boolean}

export function createHomeGuideNoteMenu(document:Document,options:InlineMenuOptions&{runId:string}) {
 return createInlineNoteMenu(document,options)
}

/** Paint the existing Notes panels over the editor in the same document. */
export function createInlineNoteMenu(document:Document,options:InlineMenuOptions&{runId?:string}){
 const win=document.defaultView!,host=document.createElement('div'),ticket=crypto.randomUUID(),retired=new Set<string>()
 const {runId}=options,owner=runId?'home-guide:'+runId:'notes-renderer',scope=runId?'[data-home-guide-note-menu]':'[data-note-slash-menu]'
 if(runId)host.dataset.homeGuideNoteMenu=runId
 else{host.dataset.noteSlashMenu='';host.setAttribute('aria-hidden','true')}
 host.dataset.eworkExpandedCommand='';host.setAttribute('popover','manual');host.style.cssText='position:fixed;inset:auto;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:'+(runId?'auto':'none')
 const rawCss=noteMenuDocumentHtml.match(/<style>([\s\S]*?)<\/style>/)![1]!
 // Keep the highlight on the guide's expanded branch even if a panel
 // opens under the stationary system pointer.
 const menuCss=runId?rawCss.replace('a:hover,',''):rawCss
 const css=menuCss.replace(/html,body/g,':scope').replace(/body\.dark/g,':scope.guide-menu-dark').replace(/body\.native-material/g,':scope.guide-native-material').replace(/\bbody\{/g,':scope{')
 let state:NoteMenuState|undefined,closed=false,revoked=false,rootScrollTop=0,childScrollTop=0
 const moved=(records:MutationRecord[])=>{if(runId&&(records.some(record=>record.oldValue!==runId)||document.documentElement.dataset.homeGuidePointerRun!==runId))revoked=true}
 const observer=runId?new win.MutationObserver(records=>{moved(records);if(revoked)dispose()}):undefined
 observer?.observe(document.documentElement,{attributes:true,attributeFilter:['data-home-guide-pointer-run'],attributeOldValue:true})
 const current=()=>{if(observer)moved(observer.takeRecords());return !revoked&&!closed&&!options.signal.aborted&&options.current()}
 const emit=(value:Omit<NoteMenuEvent,'owner'|'sessionId'|'menuId'|'revision'>)=>{if(!state||!current())return;document.dispatchEvent(new CustomEvent('sherlock:notes-menu-event',{detail:{...value,owner,sessionId:options.sessionId,menuId:state.menuId,revision:state.revision}}))}
 const close=(menuId?:string,cancel=false)=>{if(!state||menuId&&state.menuId!==menuId)return;const previous=state;if(cancel)emit({action:'cancel'});retired.add(previous.menuId);if(retired.size>64)retired.delete(retired.values().next().value!);state=undefined;if(host.matches(':popover-open'))host.hidePopover();host.remove();host.replaceChildren()}
 const route=(link:HTMLAnchorElement,hover=false)=>{
  if(!state||!current()||!host.contains(link))return
  let value:URL;try{value=new URL(link.href)}catch{return}
  const [,action,id]=value.pathname.split('/'),revision=Number(value.searchParams.get('revision')),parentId=value.searchParams.get('parent')||undefined
  if(value.protocol!=='ework-note-menu:'||value.hostname!==ticket||revision!==state.revision)return
  const item=noteMenuItem(state,id,parentId)
  if(!item||item.disabled||!['open','select'].includes(action!))return
  if(action==='open'&&item.children?.length){if((parentId?state.submenu?.categoryId:state.submenu?.parentId)!==id)emit({action:'open',itemId:id,...parentId?{parentId}:{}});return}
  if(!hover&&action==='select'&&!item.children){const detail={owner,sessionId:options.sessionId,menuId:state.menuId,revision:state.revision,action:'select',itemId:id,...parentId?{parentId}:{}};close(state.menuId);document.dispatchEvent(new CustomEvent('sherlock:notes-menu-event',{detail}))}
 }
 host.addEventListener('pointerdown',event=>event.preventDefault())
 host.addEventListener('pointerover',event=>{
  // Chromium emits trusted pointerover again when a submenu is repainted.
  // During playback the guide dispatches its own hover after each cue.
  // Real clicks still pass through to the normal handoff and command paths.
  if(runId&&event.isTrusted)return
  const link=(event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
  if(link?.hasAttribute('data-submenu'))route(link,true)
  else if(!runId&&link&&state?.submenu){
   if(link.closest('.root-menu'))emit({action:'back'})
   else if(link.closest('.child-menu')&&state.submenu.categoryId)emit({action:'back',parentId:state.submenu.parentId,itemId:state.submenu.categoryId})
  }
 })
 host.addEventListener('click',event=>{event.preventDefault();const link=(event.target as HTMLElement).closest<HTMLAnchorElement>('a');if(link)route(link)})
 // Keep its own scrolling out of BlockNote's document capture listener,
 // otherwise restoring scrollTop repaints the menu in an endless loop.
 const scroll=(event:Event)=>{
  if(!current())return
  const list=host.querySelector<HTMLElement>('.root-menu>[role=listbox]'),child=host.querySelector<HTMLElement>('.child-menu>[role=listbox]'),leaf=host.querySelector('.grandchild-menu>[role=listbox]')
  if(event.target!==list&&event.target!==child&&event.target!==leaf)return
  event.stopPropagation()
  if(event.target===list&&list&&list.scrollTop!==rootScrollTop){rootScrollTop=list.scrollTop;if(state?.submenu)emit({action:'back'})}
  if(event.target===child&&child&&child.scrollTop!==childScrollTop){childScrollTop=child.scrollTop;if(state?.submenu?.categoryId)emit({action:'back',parentId:state.submenu.parentId,itemId:state.submenu.categoryId})}
 }
 win.addEventListener('scroll',scroll,true)
 const outside=(event:Event)=>{if(state&&!host.contains(event.target as Node))close(undefined,true)}
 document.addEventListener('pointerdown',outside,true)
 const blur=()=>{if(!document.hasFocus())close(undefined,true)},surface=(event:Event)=>{if((event as CustomEvent).detail?.surface!=='notes')close(undefined,true)}
 const resize=()=>close(undefined,true)
 win.addEventListener('blur',blur);document.addEventListener('sherlock:workspace-surface-change',surface)
 if(!runId)win.addEventListener('resize',resize)
 const dispose=()=>{if(closed)return;close(undefined,true);closed=true;observer?.disconnect();document.removeEventListener('pointerdown',outside,true);win.removeEventListener('blur',blur);win.removeEventListener('resize',resize);win.removeEventListener('scroll',scroll,true);document.removeEventListener('sherlock:workspace-surface-change',surface);options.signal.removeEventListener('abort',dispose)}
 options.signal.addEventListener('abort',dispose,{once:true});if(options.signal.aborted)dispose()
 return{sync(input:NoteMenuState){validateNoteMenu(input);if(!current()||input.sessionId!==options.sessionId||retired.has(input.menuId))throw new DOMException('笔记菜单已结束。','AbortError');if(state&&(state.menuId!==input.menuId||input.revision<state.revision))throw Error('组件库菜单已变化。')
   const previous=state,sameRows=(a:NoteMenuState['items']|undefined,b:NoteMenuState['items'])=>!!a&&a.map(item=>item.id).join(',')===b.map(item=>item.id).join(',')
   const rootScroll=sameRows(previous?.items,input.items)?host.querySelector<HTMLElement>('.root-menu>[role=listbox]')?.scrollTop||0:0
   const previousParent=previous&&noteMenuItem(previous,previous.submenu?.parentId),nextParent=noteMenuItem(input,input.submenu?.parentId)
   const previousCategory=previous&&noteMenuItem(previous,previous.submenu?.categoryId,previousParent?.id),nextCategory=noteMenuItem(input,input.submenu?.categoryId,nextParent?.id)
   const childScroll=previous?.submenu?.parentId===input.submenu?.parentId&&sameRows(previousParent?.children,nextParent?.children||[])?host.querySelector<HTMLElement>('.child-menu>[role=listbox]')?.scrollTop||0:0
   const leafScroll=previousCategory?.id===nextCategory?.id&&sameRows(previousCategory?.children,nextCategory?.children||[])?host.querySelector<HTMLElement>('.grandchild-menu>[role=listbox]')?.scrollTop||0:0
   const restore=(selector:string,top:number,reveal:boolean)=>{const list=host.querySelector<HTMLElement>(selector+'>[role=listbox]');if(list){list.scrollTop=top;if(reveal)list.querySelector<HTMLElement>('[aria-selected=true]')?.scrollIntoView({block:'nearest'})}}
   state=input
   const limits={height:win.innerHeight-24,width:win.innerWidth-24,shadowInset:0}
   const desired=noteMenuPresentation(input,ticket,limits)
   const work={x:0,y:0,width:win.innerWidth,height:win.innerHeight},rootBounds=noteMenuBounds(input.anchor,work,desired.root.height,1,desired.root.width,0)
   const presentation=noteMenuPresentation(input,ticket,{...limits,rootHeight:rootBounds.height})
   host.dataset.noteMenuId=input.menuId;host.dataset.noteMenuRevision=String(input.revision);host.className=(input.dark?'guide-menu-dark ':'')+(runId?'guide-native-material':'');host.innerHTML='<style>@scope ('+scope+'){'+css+'main{padding:0}.menu{pointer-events:auto}}</style><main>'+presentation.root.html+(presentation.child?.html||'')+(presentation.grandchild?.html||'')+'</main>'
   if(!runId)for(const row of host.querySelectorAll('a'))row.tabIndex=-1
   // Match the native panels: opening a child must never reposition its root.
   const root=host.querySelector<HTMLElement>('.root-menu')!,child=host.querySelector<HTMLElement>('.child-menu'),leaf=host.querySelector<HTMLElement>('.grandchild-menu')
   const place=(node:HTMLElement,x:number,y:number)=>{node.style.position='absolute';node.style.left=x+'px';node.style.top=y+'px';node.style.margin='0'}
   const bounds=(left:number,top:number,width:number,height:number)=>{for(const [key,value] of Object.entries({width:width+'px',height:height+'px',background:'transparent','box-shadow':'none','backdrop-filter':'none'}))host.style.setProperty(key,value,'important');host.style.left=left+'px';host.style.top=top+'px'}
   bounds(rootBounds.x,rootBounds.y,rootBounds.width,rootBounds.height);place(root,0,0)
   if(!host.isConnected)document.body.append(host);if(!host.matches(':popover-open'))host.showPopover()
   restore('.root-menu',rootScroll,!input.submenu&&previous?.selectedIndex!==input.selectedIndex);rootScrollTop=host.querySelector<HTMLElement>('.root-menu>[role=listbox]')?.scrollTop||0
   if(child&&presentation.child){
    const rowBounds=(element:HTMLElement|null,pane:typeof rootBounds,index:number)=>{
     const row=element?.getBoundingClientRect()
     return row&&row.width&&row.height?row:{x:pane.x,y:pane.y+6+Math.max(0,index)*32,width:pane.width,height:32}
    }
    const panes=[{element:root,rect:rootBounds}]
    const layout=()=>{
     const left=Math.min(...panes.map(({rect})=>rect.x)),top=Math.min(...panes.map(({rect})=>rect.y))
     const right=Math.max(...panes.map(({rect})=>rect.x+rect.width)),bottom=Math.max(...panes.map(({rect})=>rect.y+rect.height))
     bounds(left,top,right-left,bottom-top);for(const {element,rect} of panes)place(element,rect.x-left,rect.y-top)
    }
    const parentIndex=input.items.indexOf(nextParent!),parent=root.querySelector<HTMLElement>('#item-root-'+parentIndex)
    const childBounds=noteSubmenuBounds(rootBounds,rowBounds(parent,rootBounds,parentIndex),work,presentation.child.height,presentation.child.width,1,0)
    panes.push({element:child,rect:childBounds});layout()
    const reveal=input.submenu?.keyboardActive!==false&&(previous?.submenu?.parentId!==input.submenu?.parentId||previousCategory?.id!==nextCategory?.id||previous?.submenu?.selectedIndex!==input.submenu?.selectedIndex||previous?.submenu?.keyboardActive===false)
    restore('.child-menu',childScroll,!nextCategory&&reveal);childScrollTop=child.querySelector<HTMLElement>('[role=listbox]')?.scrollTop||0
    if(leaf&&presentation.grandchild&&nextCategory){
     const item=child.querySelector<HTMLElement>('[data-note-menu-item="'+nextCategory.id+'"]'),index=nextParent?.children?.indexOf(nextCategory)??0
     panes.push({element:leaf,rect:noteSubmenuBounds(childBounds,rowBounds(item,childBounds,index),work,presentation.grandchild.height,presentation.grandchild.width,1,0,rootBounds)})
     layout();restore('.grandchild-menu',leafScroll,reveal)
    }
   }

  },close,dispose,element:()=>state&&current()?host:undefined}
}
