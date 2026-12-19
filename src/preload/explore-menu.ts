import {commandNavigating,openCommandPreview} from './command-pointer'
import styles from './explore-menu.css?raw'
import {createExploreApps} from './explore-apps'
import {createExploreRecentFiles, type RecentFileSource} from './explore-recent-files'
import recentStyles from './explore-recent-files.css?raw'
import {createExploreTwin, type TwinSource} from './explore-twin'
import twinStyles from './explore-twin/style.css?raw'
import {homeAppLabel} from './home-apps'
import cyclopsScenes from './cyclops/scenes.png?inline'
import sirensCover from './sirens/cover.png?inline'
import {factoryCatalogChanged} from './app-factory/catalog'
import type {HomeApp} from '../shared/navigation-shortcuts'
import {createExploreOrb} from './explore-orb'
import {readExploreQuota,renderExploreQuota,type ExploreQuota} from './explore-quota'
import {RESEARCH_COMPONENT_DIN_FACES} from '../../packages/dsh-research-task-runtime/html-artifact.js'
import {createHomeOperationsDeck,HOME_OPERATIONS_COPY,HOME_OPERATION_EXAMPLES,type HomeOperationCard,type HomeOperationExample,type HomeOperationActionContext} from './home-operations'
import {createHomeThemeGallery} from './home-theme-gallery'
import type {HomeThemeController} from './home-theme-controls'
import type {ExploreResult} from './explore-search'
import searchIcon from '../../build/brand/odyssey-b-search-20.svg?inline'
import settingsIcon from './explore-assets/settings.svg?inline'
import closeIcon from './explore-assets/close.svg?inline'
import closeGlyph from './explore-assets/close.svg?raw'
import chevronIcon from './explore-assets/chevron.svg?inline'
import boardIcon from './explore-assets/board.svg?inline'
import noteIcon from './explore-assets/notes.svg?inline'
import chatIcon from './explore-assets/chat.svg?inline'
import sunIcon from './explore-assets/sun.svg?inline'
import moonIcon from './explore-assets/moon.svg?inline'

type Options={recentFiles?:RecentFileSource;assistant?:TwinSource;onOpenApp(app:HomeApp,signal:AbortSignal):Promise<void>;themeController:HomeThemeController;onBeforeOpen?():void;onToggleAppearance():Promise<void>;onAction(card:HomeOperationCard,context:HomeOperationActionContext):Promise<void>;onExample(card:HomeOperationExample,context:HomeOperationActionContext):Promise<void>}
const cards:HomeOperationCard[]=['board','note','ppt','report'],examples=HOME_OPERATION_EXAMPLES
const mounted=new WeakMap<Document,()=>void>()
const homeAppearanceIcon=(dark:boolean)=>dark?sunIcon:moonIcon

/** A single global menu; existing native owners retain navigation and preferences. */
export function mountExploreMenu(doc:Document,options:Options){
  if(mounted.has(doc))return mounted.get(doc)!
  const win=doc.defaultView!,reduced=win.matchMedia('(prefers-reduced-motion: reduce)')
  const style=doc.createElement('style');style.dataset.exploreStyle='';style.textContent=RESEARCH_COMPONENT_DIN_FACES+styles+twinStyles+recentStyles;doc.head.append(style)
  const dialog=doc.createElement('dialog');dialog.className='odyssey-explore';dialog.dataset.exploreMenu='';dialog.setAttribute('aria-label','探索')
  const edge=doc.createElement('div');edge.className='odyssey-explore-edge';edge.setAttribute('aria-hidden','true')
  const windowDrag=doc.createElement('div');windowDrag.className='odyssey-explore-window-drag';windowDrag.dataset.exploreWindowDrag='';windowDrag.setAttribute('aria-hidden','true')
  const system=doc.createElement('div');system.className='odyssey-explore-system'
  const body=doc.createElement('section');body.className='odyssey-explore-content'
  const header=doc.createElement('header');header.className='odyssey-explore-header'
  const brand=doc.createElement('div');brand.className='odyssey-explore-brand';const name=doc.createElement('span');brand.append(createExploreOrb(doc),name)
  const tools=doc.createElement('div');tools.className='odyssey-explore-tools'
  const image=(src:string,width=20,height=width)=>{const img=doc.createElement('img');img.src=src;img.alt='';img.width=width;img.height=height;img.draggable=false;return img}
  const button=(label:string,src:string,onClick:()=>void,width=20)=>{const node=doc.createElement('button');node.type='button';node.className='odyssey-explore-tool';node.setAttribute('aria-label',label);node.title=label;node.append(image(src,width));node.onclick=onClick;return node}
  let disposed=false,opened=false,closing:Promise<void>|undefined,caseIndex=0,tab:'quick'|'apps'|'recent'|'twin'|'wallpapers'|'usage'='quick',category='all',searching=false,busy=false,appearanceBusy=false
  let accountOwner:string|null|undefined;let quota:ExploreQuota|undefined,quotaLoading=false;let focusBefore:HTMLElement|null=null,action:AbortController|undefined,requestId='',openRequest='',results:ExploreResult[]=[],activeResult=-1
  let outgoingTab:HTMLElement|undefined,tabAnimations:Animation[]=[],tabMotion=0,ownedDemoClose=false
  let dragOrigin=false,dragRelease:number|undefined,backdropPressed=false
  const foreground = 'button, input, a, .odyssey-explore-brand, .odyssey-operations-usecase, .odyssey-explore-search-control, ' +
    '.odyssey-explore-results, .odyssey-recent-heading, .odyssey-recent-status, .odyssey-twin-info, .odyssey-explore-quota-card, .odyssey-explore-quota-status, .odyssey-explore-feedback, [data-explore-account-menu]'
  const isBackdrop = (target:EventTarget|null) => target instanceof win.Element && dialog.contains(target) &&
    target !== windowDrag && !target.closest(foreground)
  const resetDrag=()=>{dragOrigin=false;backdropPressed=false;if(dragRelease!==undefined){win.clearTimeout(dragRelease);dragRelease=undefined}}
  const dragStart=(event:PointerEvent)=>{
    resetDrag()
    if(!opened||event.button!==0)return
    dragOrigin=event.target===windowDrag
    backdropPressed=isBackdrop(event.target)
  }
  const dragEnd=()=>{if(dragOrigin)dragRelease=win.setTimeout(resetDrag,0)}
  const language=()=>doc.documentElement.dataset.odysseyLocale==='en'?'en':'zh',copy=()=>HOME_OPERATIONS_COPY[language()],english=()=>language()==='en'
  const text=(zh:string,en:string)=>english()?en:zh
  const account=doc.createElement('button');account.type='button';account.className='odyssey-explore-account'
  account.onclick=()=>{
    if(accountOwner)win.dispatchEvent(new win.CustomEvent('sherlock:account-menu-request',{detail:{anchor:account}}))
    else win.dispatchEvent(new win.CustomEvent('sherlock:account-open'))
  }
  const closeButton=doc.createElement('button')
  closeButton.type='button'
  closeButton.className='sherlock-auth-close'
  closeButton.dataset.exploreClose=''
  closeButton.onclick=()=>{void close(!ownedDemoClose,ownedDemoClose)}
  closeButton.innerHTML=closeGlyph
  closeButton.querySelector('svg')?.setAttribute('aria-hidden','true')
  system.append(account,closeButton)
  const searchWrap=doc.createElement('div');searchWrap.className='odyssey-explore-search-control'
  const searchButton=button('搜索会话',searchIcon,()=>setSearch(true));searchButton.setAttribute('aria-expanded','false')
  const input=doc.createElement('input');input.type='search';input.autocomplete='off';input.setAttribute('aria-label','搜索会话');input.tabIndex=-1
  const collapseSearch=button('收起搜索',closeIcon,()=>setSearch(false),26);collapseSearch.tabIndex=-1
  searchWrap.append(searchButton,input,collapseSearch)
  const settings=button('设置',settingsIcon,()=>{void close(false).then(()=>win.dispatchEvent(new win.CustomEvent('sherlock:settings-open')))});tools.append(searchWrap,settings);header.append(brand,tools)
  const tabs=doc.createElement('div');tabs.className='odyssey-explore-tabs';tabs.role='tablist'
  const quickTab=doc.createElement('button'),appsTab=doc.createElement('button'),wallpaperTab=doc.createElement('button'),usageTab=doc.createElement('button')
  const twinTab=doc.createElement('button'),recentTab=doc.createElement('button')
  const tabItems=[[quickTab,'quick'],[appsTab,'apps'],[recentTab,'recent'],[twinTab,'twin'],[wallpaperTab,'wallpapers'],[usageTab,'usage']] as const
  for(const [node,key] of tabItems){
    node.type='button';node.role='tab';node.id='odyssey-explore-'+key+'-tab'
    node.setAttribute('aria-controls','odyssey-explore-'+key);node.onclick=()=>selectTab(key)
    node.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||event.altKey||event.ctrlKey||event.metaKey)return
      const visible=tabItems.map(([button])=>button).filter(button=>!button.hidden),index=visible.indexOf(node)
      const next=event.key==='Home'?visible[0]:event.key==='End'?visible.at(-1):visible[(index+visible.length+(event.key==='ArrowLeft'?-1:1))%visible.length]
      event.preventDefault();next?.click();next?.focus()
    }
    tabs.append(node)
  }
  const appearance=button('切换为浅色',homeAppearanceIcon(false),()=>{if(appearanceBusy)return;appearanceBusy=true;appearance.disabled=true;void options.onToggleAppearance().catch(showError).finally(()=>{appearanceBusy=false;appearance.disabled=false;labels()})});appearance.dataset.exploreAppearance=''
  const navigation=doc.createElement('nav');navigation.className='odyssey-explore-navigation';navigation.append(tabs);tools.prepend(appearance);tools.append(searchWrap)
  const viewport=doc.createElement('div');viewport.className='odyssey-explore-viewport'
  const quick=doc.createElement('div');quick.className='odyssey-explore-quick';quick.id='odyssey-explore-quick';quick.role='tabpanel';quick.setAttribute('aria-labelledby',quickTab.id)
  const deck=createHomeOperationsDeck(doc,quick,{onAction:card=>{void run(card,false)},onExample:kind=>{void run(kind,true)},onSelect:index=>{caseIndex=index;labels()}})
  const showcase=deck.usecase,example=deck.example,createButtons=deck.cards,dots=deck.pages
  showcase.classList.add('odyssey-explore-showcase');example.classList.add('odyssey-explore-example')
  showcase.querySelector('.odyssey-operations-pagination')!.classList.add('odyssey-explore-pages')
  createButtons.forEach((node,index)=>{node.classList.add('odyssey-explore-create');node.dataset.exploreCard=cards[index]!})
  const apps=doc.createElement('div')
  apps.className='odyssey-explore-apps';apps.id='odyssey-explore-apps';apps.role='tabpanel';apps.setAttribute('aria-labelledby',appsTab.id)
  const applications=createExploreApps(apps,app=>{void launchApp(app)})
  const recent=doc.createElement('div')
  recent.className='odyssey-explore-recent';recent.id='odyssey-explore-recent';recent.role='tabpanel';recent.setAttribute('aria-labelledby',recentTab.id)
  const recentFiles=createExploreRecentFiles(recent,options.recentFiles,{
    manage:()=>void launch(async signal=>{
      await options.onOpenApp('knowledge',signal)
      if(!signal.aborted)doc.dispatchEvent(new win.CustomEvent('sherlock:knowledge-show-section',{detail:'home'}))
    }),
    preview:file=>{
      if(tab!=='recent'||searching)return
      void launch(()=>{
        const event=new win.CustomEvent('sherlock:knowledge-preview-file',{detail:{id:file.id,name:file.name},cancelable:true})
        if(doc.dispatchEvent(event))throw Error(text('文件预览暂不可用。','File preview unavailable.'))
      })
    }
  })
  const twin=doc.createElement('div')
  twin.className='odyssey-explore-twin';twin.id='odyssey-explore-twin';twin.role='tabpanel';twin.setAttribute('aria-labelledby',twinTab.id)
  const digitalTwin=createExploreTwin(twin,options.assistant)
  function launchApp(app:HomeApp){return launch(signal=>options.onOpenApp(app,signal))}
  async function launch(open:(signal:AbortSignal)=>Promise<void>|void){
    if(!opened||busy)return
    const controller=new win.AbortController()
    action=controller;busy=true
    try {
      await close(false,true)
      if(!controller.signal.aborted)await open(controller.signal)
    } catch(error){if(!controller.signal.aborted)showError(error)}
    finally {if(action===controller){action=undefined;busy=false;labels()}}
  }
  const wallpapers=doc.createElement('div');wallpapers.className='odyssey-explore-wallpapers';wallpapers.id='odyssey-explore-wallpapers';wallpapers.role='tabpanel';wallpapers.setAttribute('aria-labelledby',wallpaperTab.id)
  const usage=doc.createElement('div');usage.className='odyssey-explore-quota';usage.id='odyssey-explore-usage'
  usage.role='tabpanel';usage.setAttribute('aria-labelledby',usageTab.id)
  // Keep the game button mounted so a quota refresh never steals keyboard focus.
  const details = doc.createElement('div')
  details.className = 'odyssey-explore-quota-details'
  const games = [
    { app: 'odyssey-cyclops', cover: cyclopsScenes },
    { app: 'odyssey-sirens', cover: sirensCover }
  ] as const
  let selectedGame = 0
  const picker = doc.createElement('div')
  picker.className = 'odyssey-quota-picker'
  picker.role = 'group'
  const game = doc.createElement('button')
  game.type = 'button'
  game.className = 'odyssey-quota-game'
  game.dataset.uiPreserve = ''
  game.onclick = () => void launchApp(games[selectedGame]!.app)
  const cover = doc.createElement('span'), title = doc.createElement('strong')
  const reward = doc.createElement('span'), play = doc.createElement('span')
  cover.className = 'odyssey-quota-cover'
  cover.setAttribute('aria-hidden', 'true')
  reward.className = 'odyssey-quota-reward'
  play.className = 'odyssey-quota-play'
  game.append(cover, title, reward, play)
  title.setAttribute('aria-live', 'polite')
  function switchGame(direction: number) {
    selectedGame = (selectedGame + direction + games.length) % games.length
    renderGame()
    if (!reduced.matches) cover.animate([
      { opacity: 0.3, transform: 'translateX(' + direction * 14 + 'px)' },
      { opacity: 1, transform: 'translateX(0)' }
    ], { duration: 180, easing: 'ease-out' })
  }
  function changeButton(direction: number) {
    const arrow = doc.createElement('button')
    arrow.type = 'button'
    arrow.className = 'odyssey-quota-arrow ' + (direction < 0 ? 'previous' : 'next')
    arrow.dataset.uiPreserve = ''
    arrow.onclick = () => switchGame(direction)
    return arrow
  }
  const previousGame = changeButton(-1), nextGame = changeButton(1)
  picker.onkeydown = event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    event.stopPropagation()
    switchGame(event.key === 'ArrowLeft' ? -1 : 1)
  }
  // Trackpad inertia can send many wheel events for one swipe.
  let wheelAt = -Infinity, travel = 0, switched = false
  picker.onwheel = event => {
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
    event.preventDefault()
    if (event.timeStamp - wheelAt > 180) { travel = 0; switched = false }
    wheelAt = event.timeStamp
    travel += event.deltaX * (event.deltaMode === 0 ? 1 : 40)
    if (!switched && Math.abs(travel) >= 32) {
      switched = true
      switchGame(Math.sign(travel))
    }
  }
  picker.append(previousGame, game, nextGame)
  usage.append(picker, details)
  function renderGame() {
    const selected = games[selectedGame]!
    if (cover.dataset.game !== selected.app) {
      cover.dataset.game = selected.app
      cover.style.backgroundImage = 'url("' + selected.cover + '")'
    }
    title.textContent = homeAppLabel(selected.app, english())
    reward.textContent = text('通关开宝箱，补充 5 小时额度', 'Win a chest to refill your 5-hour quota')
    play.textContent = text('开始挑战', 'Play now')
    game.title = text('两款游戏共用宝箱，每 5 小时可开一次', 'Both games share one chest every 5 hours')
    picker.setAttribute('aria-label', game.title)
    previousGame.setAttribute('aria-label', text('上一个游戏', 'Previous game'))
    nextGame.setAttribute('aria-label', text('下一个游戏', 'Next game'))
  }
  function renderUsage() {
    const en = english()
    picker.hidden = !quota || quota.paused
    if (!picker.hidden) renderGame()
    renderExploreQuota(details, quota, quotaLoading ? 'loading' : 'unavailable', en)
  }
  const panels={quick,apps,recent,twin,wallpapers,usage}
  const gallery=createHomeThemeGallery(doc,options.themeController,{fitHeight:true,livePreview:true,paged:true});wallpapers.append(gallery.element)
  const searchPanel=doc.createElement('section');searchPanel.className='odyssey-explore-results';searchPanel.setAttribute('aria-label','搜索结果');searchPanel.hidden=true
  const categories=doc.createElement('div');categories.className='odyssey-explore-categories';categories.role='tablist'
  const categoryButtons=new Map<string,HTMLButtonElement>()
  for(const key of ['all','board','session','note']){const node=doc.createElement('button');node.type='button';node.role='tab';node.onclick=()=>{category=key;activeResult=-1;renderResults()};node.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const nodes=[...categoryButtons.values()],index=nodes.indexOf(node),next=event.key==='Home'?0:event.key==='End'?nodes.length-1:(index+(event.key==='ArrowLeft'?-1:1)+nodes.length)%nodes.length;nodes[next]?.click();nodes[next]?.focus()};categoryButtons.set(key,node);categories.append(node)}
  const list=doc.createElement('div');list.className='odyssey-explore-result-list';list.role='listbox';list.setAttribute('aria-label','会话搜索结果');searchPanel.append(categories,list)
  const feedback=doc.createElement('p');feedback.className='odyssey-explore-feedback';feedback.role='status';feedback.hidden=true
  viewport.append(quick,apps,recent,twin,wallpapers,usage,searchPanel);body.append(header,navigation,viewport,feedback);dialog.append(edge,windowDrag,system,body);doc.body.append(dialog)
  const dark=()=>doc.body.hasAttribute('data-ds-dark-theme')
  let quotaRefreshTimer: number | undefined
  const requestUsage = () => win.dispatchEvent(new win.CustomEvent('sherlock:ai-quota-request'))
  function syncQuotaRefresh() {
    const visible = opened && tab === 'usage' && !searching && !!accountOwner && !doc.hidden
    if (visible && quotaRefreshTimer === undefined) {
      quotaRefreshTimer = win.setInterval(requestUsage, 60_000)
    } else if (!visible && quotaRefreshTimer !== undefined) {
      win.clearInterval(quotaRefreshTimer)
      quotaRefreshTimer = undefined
    }
  }
  const quotaVisibilityChanged = () => {
    syncQuotaRefresh()
    if (quotaRefreshTimer !== undefined) requestUsage()
  }
  function showError(error:unknown){if(disposed)return;const message=error instanceof Error?error.message:text('暂时无法完成，请稍后重试。','Please try again.');if(opened){feedback.hidden=false;feedback.textContent=message}else{const toast=doc.createElement('p');toast.className='odyssey-explore-toast';toast.role='alert';toast.textContent=message;doc.body.append(toast);win.setTimeout(()=>toast.remove(),6000)}}
  function syncTabPanels(){
    for(const [key,panel] of Object.entries(panels)){
      const available=!searching&&(key!=='usage'||!!accountOwner)
      panel.hidden=!available||(tab!==key&&outgoingTab!==panel)
      panel.inert=tab!==key||searching||!available
      panel.setAttribute('aria-hidden',String(panel.inert))
    }
    digitalTwin.sync(opened&&!twin.hidden,accountOwner,english(),dark())
    // Keep the outgoing frame during the close animation, but never start a
    // new history request after closing or clearing the current account.
    if(opened||!dialog.open)recentFiles.sync(opened&&!recent.hidden,english())
  }
  function labels(){
    twinTab.textContent=text('我的分身','My twin')
    recentTab.textContent=text('最近使用','Recent')
    name.textContent=text('探索','Explore');dialog.setAttribute('aria-label',name.textContent);quickTab.textContent=copy().heading;appsTab.textContent=text('应用程序','Applications');wallpaperTab.textContent=copy().wallpapers;usageTab.textContent=text('管理用量','Usage');usageTab.hidden=!accountOwner
    input.hidden=!searching;collapseSearch.hidden=!searching
    searchPanel.setAttribute('aria-label',text('搜索结果','Search results'));list.setAttribute('aria-label',text('会话搜索结果','Conversation search results'))
    for(const [node,label]of [[searchButton,text('搜索会话','Search conversations')],[settings,text('设置','Settings')],[closeButton,text('关闭探索','Close Explore')],[collapseSearch,text('收起搜索','Close search')]]as const){node.title=label;node.setAttribute('aria-label',label)}
    for(const [node,key]of tabItems){node.setAttribute('aria-selected',String(tab===key));node.tabIndex=tab===key?0:-1}
    syncTabPanels()
    applications.setVisible(opened&&tab==='apps'&&!searching)
    gallery.setVisible(opened&&tab==='wallpapers'&&!searching)
    if(tab==='usage'&&!usage.hidden)renderUsage()
    syncQuotaRefresh()
    const appearanceLabel=dark()?copy().light:copy().dark;appearance.title=appearanceLabel;appearance.setAttribute('aria-label',appearanceLabel);appearance.querySelector('img')!.src=homeAppearanceIcon(dark())
    deck.refresh()
    dots.forEach((node,index)=>node.setAttribute('aria-current',String(index===caseIndex)))
    input.placeholder=text('搜索会话…','Search conversations…');input.setAttribute('aria-label',text('搜索会话','Search conversations'));for(const [key,node]of categoryButtons){node.textContent=({all:text('全部','All'),board:text('看板','Boards'),session:text('会话','Chats'),note:text('笔记','Notes')}as Record<string,string>)[key]!}
    deck.setVisible(opened&&tab==='quick'&&!searching,!busy)
    gallery.refresh()
  }
  function settleTabMotion(){tabMotion++;for(const animation of tabAnimations)animation.cancel();tabAnimations=[];outgoingTab=undefined}
  function selectTab(next:typeof tab){
    if(busy||next===tab||next==='usage'&&!accountOwner)return
    const previous=panels[tab],incoming=panels[next],animate=!reduced.matches&&opened&&!searching
    const direction=tabItems.findIndex(([,key])=>key===next)>tabItems.findIndex(([,key])=>key===tab)?1:-1
    const currentFrame=(panel:HTMLElement)=>{
      const {opacity,transform}=win.getComputedStyle(panel)
      return {opacity,transform}
    }
    const from=animate&&tabAnimations.length?currentFrame(previous):{opacity:1,transform:'translateX(0)'}
    const to=animate&&outgoingTab===incoming?currentFrame(incoming):{opacity:0,transform:`translateX(${10*direction}px)`}
    settleTabMotion()
    tab=next;feedback.hidden=true;body.dataset.exploreTab=tab
    if(animate)outgoingTab=previous
    if(next==='usage')requestUsage()
    labels();layout()
    if(!outgoingTab)return
    const epoch=tabMotion
    const timing={easing:'cubic-bezier(.22,.61,.36,1)',fill:'both'} as const
    tabAnimations=[
      previous.animate([from,{opacity:0,transform:`translateX(${-10*direction}px)`}],{...timing,duration:240}),
      incoming.animate([to,{opacity:1,transform:'translateX(0)'}],{...timing,duration:260})
    ]
    void Promise.allSettled(tabAnimations.map(animation=>animation.finished)).then(()=>{if(epoch!==tabMotion)return;settleTabMotion();syncTabPanels()})
  }
  function layout(){
    deck.layout();applications.refresh()
    if(opened&&tab==='wallpapers')gallery.layout(Math.max(1,wallpapers.clientWidth-8),Math.max(1,wallpapers.clientHeight-8))
    if(opened&&!recent.inert&&recent.contains(doc.activeElement))doc.activeElement?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function cancelOpenResult(){if(openRequest)doc.dispatchEvent(new win.CustomEvent('sherlock:explore-search-request',{detail:{requestId:openRequest,action:'cancel'}}));openRequest='';list.removeAttribute('aria-busy')}
  function setSearch(next:boolean,restoreFocus=true){if(!opened||busy)return;settleTabMotion();if(!next)cancelOpenResult();searching=next;body.dataset.exploreSearching=String(next);searchPanel.hidden=!next;searchButton.setAttribute('aria-expanded',String(next));input.tabIndex=next?0:-1;collapseSearch.tabIndex=next?0:-1;brand.hidden=next;settings.inert=next;appearance.inert=next;navigation.inert=next;feedback.hidden=true;labels();if(next){input.focus({preventScroll:true});query()}else{input.value='';results=[];requestId='';if(restoreFocus)searchButton.focus({preventScroll:true})}}
  function query(){if(!opened||!searching)return;const id=win.crypto.randomUUID();requestId=id;doc.dispatchEvent(new win.CustomEvent('sherlock:explore-search-request',{detail:{requestId:id,action:'search',query:input.value}}))}
  function renderResults(){
    if(!opened||!searching)return
    categoryButtons.forEach((node,key)=>{node.setAttribute('aria-selected',String(category===key));node.tabIndex=key===category?0:-1})
    const filtered=results.filter(row=>category==='all'||row.kind===category);list.replaceChildren();activeResult=Math.max(-1,Math.min(activeResult,filtered.length-1))
    filtered.forEach((row,index)=>{const node=doc.createElement('button');node.type='button';node.role='option';node.setAttribute('aria-selected',String(index===activeResult));node.className='odyssey-explore-result';const icon=doc.createElement('i');icon.append(image(row.kind==='board'?boardIcon:row.kind==='note'?noteIcon:chatIcon));const copy=doc.createElement('span'),title=doc.createElement('strong'),location=doc.createElement('small');title.textContent=row.title;title.dataset.uiPreserve='';location.textContent=row.location;copy.append(title,location);node.append(icon,copy);node.onclick=()=>openResult(row);node.onfocus=()=>{activeResult=index;for(const [i,item]of [...list.querySelectorAll('button')].entries())item.setAttribute('aria-selected',String(i===index))};list.append(node)})
    if(!filtered.length){const empty=doc.createElement('p');empty.className='odyssey-explore-search-empty';empty.textContent=text('没有匹配的会话','No matching conversations');list.append(empty)}
  }
  function openResult(row:ExploreResult){if(openRequest||!opened||!searching)return;openRequest=win.crypto.randomUUID();list.setAttribute('aria-busy','true');doc.dispatchEvent(new win.CustomEvent('sherlock:explore-search-request',{detail:{requestId:openRequest,action:'open',key:row.key}}))}
  const searchReply=(event:Event)=>{const data=(event as CustomEvent).detail;if(!opened)return;if(data?.requestId===openRequest){openRequest='';list.removeAttribute('aria-busy');if(data.ok)void close(false).then(()=>doc.dispatchEvent(new win.CustomEvent('sherlock:search-session-opened',{detail:{sessionId:data.sessionId}})));else showError(Error(data.error||text('暂时无法打开','Could not open conversation')));return}if(!searching||data?.requestId!==requestId||!Array.isArray(data.results))return;results=data.results.filter((row:any)=>typeof row.key==='string'&&typeof row.title==='string'&&['board','session','note'].includes(row.kind));renderResults()}
  input.oninput=()=>{activeResult=-1;query()};input.onfocus=()=>{activeResult=-1;for(const item of list.querySelectorAll('button'))item.setAttribute('aria-selected','false')};input.onkeydown=event=>{if(event.isComposing)return;if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setSearch(false);return}const rows=[...list.querySelectorAll<HTMLButtonElement>('button')];if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();activeResult=event.key==='ArrowDown'?0:rows.length-1;rows[activeResult]?.focus()}else if(event.key==='Enter'){event.preventDefault();rows[Math.max(0,activeResult)]?.click()}}
  searchPanel.onkeydown=event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){const rows=[...list.querySelectorAll<HTMLButtonElement>('button')];event.preventDefault();rows[Math.max(0,Math.min(rows.length-1,activeResult+(event.key==='ArrowDown'?1:-1)))]?.focus()}}
  const accountState=(event:Event)=>{const state=(event as CustomEvent).detail;if(!state||typeof state.username!=='string')return;const owner=typeof state.accountId==='string'?state.accountId:null;if(accountOwner!==owner){
    if(accountOwner!==undefined){recentFiles.dispose();void close(false)}
    accountOwner=owner;quota=undefined;quotaLoading=false
    if(!owner&&tab==='usage'){tab='quick';body.dataset.exploreTab=tab}
    labels()
  }
    const displayName = typeof state.displayName === 'string' ? state.displayName.trim() : ''
    const name = owner ? displayName || state.username : text('登录','Sign in')
    account.replaceChildren()
    const avatar = state.avatar instanceof win.HTMLElement && state.avatar.ownerDocument === doc ? state.avatar.cloneNode(true) : undefined
    if (avatar) account.append(avatar)
    const label = doc.createElement('span')
    label.textContent = name
    label.dataset.uiPreserve = ''
    account.append(label)
    account.setAttribute('aria-haspopup',owner?'menu':'dialog')
    account.setAttribute('aria-label',owner?name+text('，打开账户菜单',', open account menu'):name)
    if(owner)account.append(image(chevronIcon,15))
    else account.removeAttribute('aria-expanded')
  }
  const quotaState=(event:Event)=>{
    const state=(event as CustomEvent).detail
    if(!accountOwner||state?.accountId!==accountOwner)return
    quota=readExploreQuota(state.quota);quotaLoading=state.loading===true
    if(tab==='usage'&&!searching)renderUsage()
  }
  function open(){
    if(disposed||opened)return;if(closing){void closing.then(open);return}
    const preview=commandNavigating(doc)
    options.onBeforeOpen?.();opened=true;focusBefore=!preview&&doc.activeElement instanceof win.HTMLElement?doc.activeElement:null
    // Native dialog.close() restores the focus saved by showModal(), even for
    // our close(false) demo handoff. Own restoration explicitly: refocusing the
    // home composer here can select a new session and cancel the armed guide.
    focusBefore?.blur()
    feedback.hidden=true
    if(preview)openCommandPreview(dialog)
    else dialog.showModal()
    doc.body.dataset.exploreOpen='';doc.querySelector('[data-explore-trigger]')?.setAttribute('aria-expanded','true');dialog.dataset.motion='opening';labels();layout()
    if(!preview)tabItems.find(([,key])=>key===tab)![0].focus({preventScroll:true})
    win.dispatchEvent(new win.CustomEvent('sherlock:account-state-request'));if(tab==='usage')requestUsage()
  }
  function close(restoreFocus=true,preserveAction=false):Promise<void>{
    resetDrag()
    if(closing){if(!preserveAction)action?.abort();return closing}if(!opened)return Promise.resolve();opened=false;settleTabMotion();labels();cancelOpenResult();requestId='';win.dispatchEvent(new win.CustomEvent('sherlock:account-menu-close'));if(!preserveAction)action?.abort();deck.setVisible(false);gallery.setVisible(false);dialog.dataset.motion='closing'
    const animations=reduced.matches?[]:[dialog.animate([{opacity:1},{opacity:0}],{duration:180,easing:'ease-out'}),body.animate([{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(8px) scale(.985)'}],{duration:180,easing:'ease-out'})]
    closing=Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{if(dialog.open)dialog.close();animations.forEach(animation=>animation.cancel());delete doc.body.dataset.exploreOpen;doc.querySelector('[data-explore-trigger]')?.setAttribute('aria-expanded','false');delete dialog.dataset.motion;searching=false;body.dataset.exploreSearching='false';searchPanel.hidden=true;brand.hidden=false;input.value='';results=[];settings.inert=false;appearance.inert=false;navigation.inert=false;labels();if(restoreFocus&&focusBefore?.isConnected)focusBefore.focus({preventScroll:true})}).finally(()=>{closing=undefined});return closing
  }
  async function run(card:HomeOperationExample,isExample:boolean){
    if(!opened||busy)return;const controller=new win.AbortController();action=controller;busy=true;feedback.hidden=true;createButtons.forEach(node=>node.disabled=true);example.disabled=true;labels()
    const origin=example.getBoundingClientRect(),description=showcase.querySelector<HTMLElement>('[aria-hidden="false"] .odyssey-operations-description')
    try{
      if(isExample&&description){description.dataset.explorePreparing='';description.dataset.odysseyOperationsIntro='holding';description.textContent=copy().demoIntro}
      if(controller.signal.aborted)return
      const context:HomeOperationActionContext={signal:controller.signal,origin:{x:origin.left+origin.width/2,y:origin.top+origin.height/2},revealComposer:()=>close(false,true),handoff:()=>{},...(isExample?{demoEntry:{closeTarget:closeButton,closeOwned:async()=>{if(controller.signal.aborted||!opened)throw new DOMException('操作已取消。','AbortError');ownedDemoClose=true;try{closeButton.click()}finally{ownedDemoClose=false}await closing}}}:{})}
      if(!isExample)await close(false,true);if(controller.signal.aborted)return
      if(isExample)await options.onExample(card,context);else await options.onAction(card as HomeOperationCard,context)
    }catch(error){if(!controller.signal.aborted&&!disposed)showError(error)}finally{if(action===controller){action=undefined;busy=false;createButtons.forEach(node=>node.disabled=false);example.disabled=false;if(description){delete description.dataset.explorePreparing;delete description.dataset.odysseyOperationsIntro;description.textContent=copy().cases[examples[caseIndex]!][2]}labels()}}
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(searching)setSearch(false);else void close()})
  // Electron handles the native drag without DOM pointer events. Keep the same
  // boundary for platforms that also synthesize a click after the gesture.
  dialog.addEventListener('click',event=>{
    if(!dragOrigin&&event.target!==windowDrag)return
    resetDrag()
    event.preventDefault()
    event.stopPropagation()
  },true)
  dialog.addEventListener('click',event=>{
    const fromBackdrop=backdropPressed
    resetDrag()
    if(isBackdrop(event.target)){
      // Dragging from a card to the background may also dispatch a click on the dialog.
      if(!fromBackdrop)return
      if(searching)setSearch(false,false)
      else void close()
    }else if(searching&&!searchPanel.contains(event.target as Node)&&!searchWrap.contains(event.target as Node))setSearch(false,false)
  })
  const openEvent=(event:Event)=>{
    if((event as CustomEvent).detail?.tab==='usage'&&accountOwner){
      if(opened)selectTab('usage')
      else tab='usage'
    }
    open()
  },closeEvent=(event:Event)=>{void close((event as CustomEvent).detail?.restoreFocus!==false)},changed=(event:Event)=>{if((event as CustomEvent).detail?.ownerChanged){reset();return}if(opened&&searching)query()},reset=()=>{action?.abort();void close(false)}
  win.addEventListener('sherlock:explore-open',openEvent);win.addEventListener('sherlock:explore-close',closeEvent);win.addEventListener('sherlock:account-state',accountState);win.addEventListener('sherlock:ai-quota-state',quotaState);doc.addEventListener('sherlock:explore-search-reply',searchReply);doc.addEventListener('sherlock:explore-search-changed',changed);win.addEventListener('sherlock:skill-menu-reset',reset)
  win.addEventListener('pointerdown',dragStart,true);win.addEventListener('pointerup',dragEnd,true);win.addEventListener('pointercancel',resetDrag,true);win.addEventListener('blur',resetDrag)
  const observer=new win.MutationObserver(()=>{labels();layout()});observer.observe(doc.body,{attributes:true,attributeFilter:['data-ds-dark-theme']});observer.observe(doc.documentElement,{attributes:true,attributeFilter:['data-odyssey-locale']});const resize=new win.ResizeObserver(layout);resize.observe(body)
  const dispose=()=>{if(disposed)return;disposed=true;resetDrag();settleTabMotion();cancelOpenResult();action?.abort();deck.dispose();gallery.dispose();observer.disconnect();resize.disconnect();win.removeEventListener('sherlock:explore-open',openEvent);win.removeEventListener('sherlock:explore-close',closeEvent);win.removeEventListener('sherlock:account-state',accountState);win.removeEventListener('sherlock:ai-quota-state',quotaState);doc.removeEventListener('sherlock:explore-search-reply',searchReply);doc.removeEventListener('sherlock:explore-search-changed',changed);win.removeEventListener('sherlock:skill-menu-reset',reset);win.removeEventListener('pointerdown',dragStart,true);win.removeEventListener('pointerup',dragEnd,true);win.removeEventListener('pointercancel',resetDrag,true);win.removeEventListener('blur',resetDrag);dialog.remove();style.remove();delete doc.body.dataset.exploreOpen;mounted.delete(doc)}
  win.addEventListener(factoryCatalogChanged,applications.refresh)
  doc.addEventListener('visibilitychange', quotaVisibilityChanged)
  const clearRecent=()=>{recentFiles.dispose();if(tab==='recent')reset()}
  doc.addEventListener('sherlock:knowledge-account-changed',clearRecent)
  const cleanup = () => {
    win.clearInterval(quotaRefreshTimer)
    digitalTwin.dispose()
    recentFiles.dispose()
    applications.dispose()
    doc.removeEventListener('sherlock:knowledge-account-changed',clearRecent)
    win.removeEventListener(factoryCatalogChanged,applications.refresh)
    doc.removeEventListener('visibilitychange', quotaVisibilityChanged)
    dispose()
  }
  labels();mounted.set(doc,cleanup);return cleanup
}
