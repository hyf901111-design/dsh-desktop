import {canvasCommitHeader} from './sidebar-session-recency.mjs'
import {readFileSync} from 'node:fs'
import {closeDrawdown,confirmedDailyCloses,nextMainlandCloseCheck,FinancialClosePlot,FinancialCloseWindow} from './financial-close-drawdown.mjs'
import {FinancialDocumentPanel} from './financial-document-panel.mjs'
import {FinancialFundamentalsPanel} from './financial-fundamentals-panel.mjs'
import {FinancialEarningsView,FinancialCashConversionView} from './financial-fundamentals-comparisons.mjs'
import {FinancialReleaseSummary,FinancialDividendTimeline} from './financial-fundamentals-reading.mjs'
import {FinancialFuturesPanel} from './financial-futures-panel.mjs'
import {financialIndexStudy,FinancialIndexComparison} from './financial-index-comparison.mjs'
import {FinancialFuturesDirectory} from './financial-futures-directory.mjs'
import {validFuturesDirectory} from '../../packages/dsh-research-task-runtime/futures-directory.js'
import {installResearchContainerChart} from './research-native-interactivity.mjs'
import {financialWidgetDefaults,financialWidgetSpec,changeWatchlist,financialSelectedSymbol,financialLinkSourceId,financialCanLink,financialNewsQuery,synchronizeFinancialLinks,financialWidgetDimensions,financialIndicators,financialPeriodBars} from '../../packages/dsh-research-task-runtime/financial-widget-contract.js'
import {FinancialConnectionPort,FinancialConnections} from './financial-widget-link.mjs'
import {financialCryptoCodes,financialBitfinexCodes} from '../../packages/dsh-research-task-runtime/financial-crypto-catalog.js'
import {historyCapabilities,financialCryptoSources,financialMainlandSources,financialNewsSources,financialDocumentWidgets,financialFundamentalWidgets,financialFundamentalSymbol} from '../../packages/dsh-research-task-runtime/financial-widget-contract.js'
import {financialIndexCatalog} from '../../packages/dsh-research-task-runtime/financial-index-catalog.js'
import {financialWidgetSources,financialWidgetSourceId} from '../../packages/dsh-research-task-runtime/financial-widget-sources.js'
import {workbenchStylePalette} from '../../packages/dsh-research-task-runtime/workbench-style.js'
import {componentLibraryBuiltins,componentLibraryCategories,componentLibraryMenuCategories} from '../../packages/dsh-research-task-runtime/component-library-catalog.js'
import * as customLibrary from './custom-component-library.mjs'
import {financialCandlestickSnapshot,FinancialCandlestickSnapshot,financialCandlestickSnapshotCss} from './financial-candlestick-snapshot.mjs'

// Resolve the enterprise presentation from the same palette as generated cards.
// Portals are outside the board and therefore need these variables on their own scope.
export function financialEnterpriseCss(){
 const p=workbenchStylePalette('enterprise'),tokens={card:p.surface,text:p.text,muted:p.muted,border:p.border,row:p['row-alternate'],alternate:p.surface,heading:p['table-heading'],'heading-text':p['table-heading-text'],control:p['control-bg'],menu:p.surface,grid:p['chart-grid'],accent:p.link,positive:p['market-negative'],negative:p['market-positive'],'volume-up':p['market-negative'],'volume-down':p['market-positive'],sparkline:p['chart-1'],'ma-1':p['chart-1'],'ma-2':p['chart-2'],'ma-3':p['chart-3'],'ma-4':p['chart-4'],'kpi-1':p['chart-1'],'kpi-2':p['chart-5'],'kpi-3':p['chart-4']}
 return 'body [data-ework-grid][data-workbench-style=enterprise],[data-financial-theme=enterprise]{'+Object.entries(tokens).map(([k,v])=>'--fw-'+k+':'+v).join(';')+'}'
}
export function financialOpenTerminalCss(){
 const p=workbenchStylePalette('openterminal'),tokens={card:p.surface,text:p.text,muted:p.muted,border:p.border,row:p['row-alternate'],alternate:p.surface,heading:p['surface-muted'],'heading-text':p.muted,control:p['control-bg'],menu:p['surface-muted'],grid:p['chart-grid'],accent:p.link,positive:p['market-positive'],negative:p['market-negative'],'positive-fill':p['market-positive'],'negative-fill':p['market-negative'],'volume-up':'#145b31','volume-down':'#681e1e',sparkline:p['chart-1'],'ma-1':p['chart-1'],'ma-2':p['chart-2'],'ma-3':p['chart-3'],'ma-4':p['chart-4'],'kpi-1':p['chart-1'],'kpi-2':p['chart-2'],'kpi-3':p['chart-3']}
 return 'body [data-ework-grid][data-workbench-style=openterminal],[data-financial-theme=openterminal]{'+Object.entries(tokens).map(([k,v])=>'--fw-'+k+':'+v).join(';')+'}'
}
export function financialObserveTheme(element,listener){
 const grid=element?.closest?.('[data-ework-grid],[data-financial-theme]'),observer=new MutationObserver(listener)
 if(grid)observer.observe(grid,{attributes:true,attributeFilter:['data-workbench-style','data-financial-theme']})
 observer.observe(document.body,{attributes:true,attributeFilter:['data-ds-dark-theme']})
 return ()=>observer.disconnect()
}

export function financialPopoverPosition(anchor,size,bounds,below=true){
 const gap=8,left=bounds.left+gap,right=bounds.right-gap,top=bounds.top+gap,bottom=bounds.bottom-gap,width=Math.max(1,Math.min(size.width,right-left)),after=Math.max(0,bottom-anchor.bottom-gap),before=Math.max(0,anchor.top-gap-top)
 const down=below?(after>=Math.min(size.height,96)||after>=before):!(before>=Math.min(size.height,96)||before>=after),maxHeight=Math.max(1,Math.min(size.height,down?after:before))
 return {left:Math.max(left,Math.min(right-width,anchor.left)),top:Math.max(top,Math.min(bottom-maxHeight,down?anchor.bottom+gap:anchor.top-gap-maxHeight)),width,maxHeight}
}
export function financialCanvasBounds(element){
 const grid=element?.closest?.('[data-ework-grid]'),r=grid?.getBoundingClientRect(),width=window.innerWidth,height=window.innerHeight
 return {left:Math.max(0,r?.left||0),right:Math.min(width,r?.right||width),top:Math.max(0,r?.top||0),bottom:Math.min(height,r?.bottom||height)}
}
export function financialMessage(value){
 const message=String(value?.message??value??'').replace(/^Error invoking remote method ['"][^'"]+['"]:\s*/,'').replace(/^Error:\s*/,'').split('\n')[0].trim().slice(0,400)
 return /通联|DataYes|wmcloud|额度|订单|quota|credits?|HTTP\s*402|payment required/i.test(message)?'数据源暂不可用，请检查连接配置或稍后重试':message||'获取失败，请重试'
}
export function FinancialEmptyState({message,busy,onRetry}){
 const {jsx,jsxs}=react_jsx_runtime
 return jsxs('div',{className:'ew-financial-empty',role:'status',children:[jsx('p',{children:message}),!busy&&onRetry&&jsx('button',{className:'ew-financial-retry',type:'button',onClick:onRetry,children:'重试'})]})
}

export function FinancialLibraryIcon({name='library'}){
 const jsx=react_jsx_runtime.jsx
 if(name!=='library')return jsx('span',{className:'ew-financial-icon','data-financial-icon':name==='futures'?'indices':name,'aria-hidden':true})
 return jsx('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true,children:[...[[3,3],[14,3],[3,14]].map(([x,y])=>jsx('rect',{x,y,width:7,height:7,rx:1.3},x+':'+y)),jsx('path',{d:'M14 17.5h7M17.5 14v7'},'plus')]})
}
export function FinancialLibrary({rootRef,workspace,sessionId}){
 useWorkbenchLocale();
 const notice=useCustomLibraryFeedback(sessionId);
 const {jsx,jsxs}=react_jsx_runtime
 const [open,setOpen]=react.useState(false),[position,setPosition]=react.useState(null),[items,setItems]=react.useState([])
 const [error,setError]=react.useState(''),[busy,setBusy]=react.useState(false)
 const [category,setCategory]=react.useState(null),[submenuPosition,setSubmenuPosition]=react.useState(null)
 const trigger=react.useRef(null),menu=react.useRef(null),submenu=react.useRef(null),customMenu=react.useRef(null)
 const focusChild=react.useRef(false)
 const builtins=componentLibraryBuiltins()
 const categories=componentLibraryMenuCategories
 const focusSubmenu=()=>(submenu.current?.querySelector('[role=menuitem]:not(:disabled)')??submenu.current)?.focus({preventScroll:true})
 const categoryButton=id=>menu.current?.querySelector('[data-financial-category="'+id+'"]')
 const enterCategory=(id,keyboard=false)=>{
  focusChild.current=keyboard
  if(id!==category)setSubmenuPosition(null)
  setCategory(id)
  if(id===category&&keyboard)focusSubmenu()
 }
 const leaveCategory=()=>{
  categoryButton(category)?.focus({preventScroll:true})
  setCategory(null)
  setSubmenuPosition(null)
 }
 const close=()=>{
  setOpen(false)
  setCategory(null)
  setSubmenuPosition(null)
 }
 const readOnly=sherlockShared(sessionId)&&sherlockBoardsAdapter?.getView(sessionId)?.permissions.edit!==true
 const load=react.useCallback(async()=>{if(!window.dshDesktop?.componentLibrary?.request)return;try{const rows=await customLibraryRequest({action:'list'});setItems(rows);setError('')}catch(e){setError(customLibraryError(e))}},[])
 react.useEffect(()=>{if(!open)return;load();window.addEventListener('ework-component-library-changed',load);return()=>window.removeEventListener('ework-component-library-changed',load)},[open,load])
 react.useLayoutEffect(()=>{
  if(!open)return
  const place=()=>{
   const r=trigger.current?.getBoundingClientRect(),popup=menu.current
   if(!r||!popup)return
   const bounds=financialCanvasBounds(rootRef.current),width=240
   const height=Math.max(1,popup.scrollHeight+popup.offsetHeight-popup.clientHeight)
   const before=r.top-bounds.top-16,after=bounds.bottom-r.bottom-16
   const next=financialPopoverPosition({left:r.left+r.width/2-width/2,top:r.top,bottom:r.bottom},{width,height},bounds,before<height&&after>before)
   setPosition(previous=>previous&&Object.keys(next).every(key=>previous[key]===next[key])?previous:next)
  }
  place()
  const observer=new ResizeObserver(place)
  for(const element of [rootRef.current,trigger.current,menu.current])if(element)observer.observe(element)
  window.addEventListener('resize',place)
  return()=>{observer.disconnect();window.removeEventListener('resize',place)}
 },[open])
 react.useLayoutEffect(()=>{
  if(!open||!category)return
  const place=()=>{
   const anchor=categoryButton(category)?.getBoundingClientRect(),parent=menu.current?.getBoundingClientRect(),popup=submenu.current
   if(!anchor||!parent||!popup)return
   const bounds=financialCanvasBounds(rootRef.current),boundsLeft=Math.max(8,bounds.left+8),boundsRight=Math.min(window.innerWidth-8,bounds.right-8)
   const width=Math.min(222,Math.max(1,window.innerWidth-16)),height=Math.max(1,popup.scrollHeight+popup.offsetHeight-popup.clientHeight)
   const right=parent.right-1,left=parent.left-width+1
   const side=right+width<=boundsRight?'right':left>=boundsLeft?'left':right+width<=window.innerWidth-8?'right':left>=8?'left':'overlay'
   const x=side==='right'?right:side==='left'?left:Math.min(Math.max(8,parent.left),window.innerWidth-8-width)
   const top=Math.min(Math.max(bounds.top+8,anchor.top-5),Math.max(bounds.top+8,bounds.bottom-height-8))
   const next={left:x,top,width,maxHeight:Math.max(1,bounds.bottom-top-8),side}
   setSubmenuPosition(previous=>previous&&Object.keys(next).every(key=>previous[key]===next[key])?previous:next)
  }
  place()
  const observer=new ResizeObserver(place)
  for(const element of [rootRef.current,menu.current,submenu.current])if(element)observer.observe(element)
  menu.current?.addEventListener('scroll',place)
  window.addEventListener('resize',place)
  const parent=menu.current
  return()=>{observer.disconnect();parent?.removeEventListener('scroll',place);window.removeEventListener('resize',place)}
 },[open,category,position,items?.length,error])
 react.useLayoutEffect(()=>{
  if(!submenuPosition||!focusChild.current)return
  focusChild.current=false
  focusSubmenu()
 },[submenuPosition])
 react.useEffect(()=>{
  if(!open)return
  const outside=e=>{
   if(!menu.current?.contains(e.target)&&!submenu.current?.contains(e.target)&&!customMenu.current?.contains(e.target)&&!trigger.current?.contains(e.target))close()
  }
  const key=e=>{
   if(e.key!=='Escape'||customMenu.current||submenu.current?.querySelector('[data-custom-rename-input]'))return
   e.preventDefault();e.stopPropagation()
   if(category)leaveCategory()
   else{close();trigger.current?.focus({preventScroll:true})}
  }
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',key,true)
  document.addEventListener('sherlock:workspace-surface-change',close)
  return()=>{
   document.removeEventListener('pointerdown',outside,true)
   document.removeEventListener('keydown',key,true)
   document.removeEventListener('sherlock:workspace-surface-change',close)
  }
 },[open,category])
 react.useLayoutEffect(()=>{if(open&&position)menu.current?.focus({preventScroll:true})},[open,Boolean(position)])
 const moveFocus=(event,element)=>{
  if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return
  const options=[...element.querySelectorAll('[role=menuitem]:not(:disabled)')].filter(item=>item.closest('[role=menu]')===element)
  if(!options.length)return
  const i=options.indexOf(document.activeElement)
  const next=event.key==='Home'?0:event.key==='End'?options.length-1:event.key==='ArrowDown'?(i+1)%options.length:(i<0?options.length-1:(i+options.length-1)%options.length)
  event.preventDefault()
  options[next]?.focus({preventScroll:true})
 }
 const place=widget=>{const root=rootRef.current;if(!root||readOnly)return;const node=widget==='calendar'?workspace.createCalendarTool():workspace.createFinancialWidget(widget);if(node){workspace.updateSelection([node.id],'replace');revealWorkbenchNode(root,workspace,node.id)}close();trigger.current?.focus()}
 const placeCustom=async item=>{
  if(readOnly||busy)return;close();setBusy(true);setError('');trigger.current?.focus();
  try{
   const saved=await customLibraryRequest({action:'read',id:item.id}),point=researchCanvasViewportPlacement(workspace.getSnapshot(),'generated-container',0);
   if(!point)throw Error('画布暂时无法添加组件，请整理后重试。');
   const ids=await workspace.insertClipboardNodes({kind:'components',nodes:[saved.node]},point,{active:()=>rootRef.current?.isConnected});
   revealWorkbenchNode(rootRef.current,workspace,ids[0]);
   // Data restoration is optional to placement. A missing connector must not
   // remove the saved content or hold the library menu open. The normal card
   // footer reports unbound data until a usable connection is configured.
   if(saved.recipe&&!sherlockShared(sessionId))void(async()=>{
    const request=window.dshDesktop?.componentData?.request;if(!request)return;
    try{await request(sessionId,{action:'bind-generated',nodeId:ids[0],recipe:saved.recipe,initialSpec:saved.node.containerSpec});if(!saved.recipe.enabled)await request(sessionId,{action:'configure',nodeId:ids[0],settings:{enabled:false}})}catch{}
   })();
  }catch(e){window.dispatchEvent(new CustomEvent('ework-component-library-place-failed',{detail:{sessionId,message:customLibraryError(e)}}))}finally{setBusy(false)}
 }
 const activeCategory=categories.find(item=>item.id===category)
 return jsxs(react.Fragment,{children:[
  jsx('button',{type:'button',ref:trigger,'data-financial-library':'','data-library-saved':notice?.kind==='saved'?notice.sequence:undefined,
   'data-tool-tooltip':'组件库','aria-label':'组件库','aria-expanded':open,'aria-pressed':open,'aria-haspopup':'menu',disabled:readOnly,
   onPointerDown:e=>e.stopPropagation(),onClick:()=>{if(open)close();else{setPosition(null);setError('');setItems(window.dshDesktop?.componentLibrary?.request?null:[]);setOpen(true)}},children:jsx(FinancialLibraryIcon,{},notice?.sequence||0)}),
  notice&&jsx(WorkbenchToolbar,{rootRef,sessionId,availableWidth:workspace.getSnapshot().canvasSize.availableWidth,bottomOffset:86,role:notice.kind==='error'?'alert':'status','aria-live':'polite','data-workbench-notice':'','data-library-save-notice':'','data-financial-theme':rootRef.current?.dataset.workbenchStyle,children:[notice.kind==='saved'&&jsx(FinancialLibraryIcon,{name:'check'},'check'),jsx('span',{children:workbenchText(notice.message)},notice.sequence)]}),
  open&&react_dom.createPortal(jsxs('div',{
   ref:menu,role:'menu',tabIndex:-1,'aria-label':'组件库',className:'ew-grid-menu ew-financial-library','data-workspace-background-portal':'',
   style:{left:position?.left,top:position?.top,'--fw-popover-width':position?position.width+'px':undefined,'--fw-popover-max-height':position?position.maxHeight+'px':undefined,visibility:position?'visible':'hidden'},
   onKeyDown:e=>{
    if(e.target?.closest?.('input,form,[data-custom-library-menu]'))return
    const id=e.target?.closest?.('[data-financial-category]')?.dataset.financialCategory
    if(e.key==='ArrowRight'&&id){e.preventDefault();enterCategory(id,true)}
    else{
     if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)&&category){setCategory(null);setSubmenuPosition(null)}
     moveFocus(e,menu.current)
    }
   },children:[
    jsxs('div',{className:'ew-financial-library-heading',children:[
     jsx('strong',{children:'组件库'}),
     jsx('button',{type:'button','aria-label':'关闭组件库',onClick:()=>{close();trigger.current?.focus()},children:jsx(FinancialLibraryIcon,{name:'close'})})
    ]}),
    ...categories.map(({id,name,icon,widgets})=>jsxs('button',{
     type:'button',role:'menuitem','data-financial-category':id,'data-financial-category-items':widgets.join(' '),
     'aria-haspopup':'menu','aria-expanded':id===category,onPointerEnter:e=>{if(e.pointerType==='mouse')enterCategory(id)},
     onClick:e=>enterCategory(id,e.detail===0),children:[
      jsx(FinancialLibraryIcon,{name:icon}),jsx('span',{children:workbenchText(name)}),jsx(FinancialLibraryIcon,{name:'chevron'})
     ]
    },id))
   ]
  }),document.body),
  open&&activeCategory&&react_dom.createPortal(jsxs('div',{
   ref:submenu,role:'menu',tabIndex:-1,'aria-label':workbenchText(activeCategory.name),className:'ew-grid-menu ew-financial-library ew-financial-submenu',
   'data-financial-submenu':category,'data-workspace-background-portal':'',
   style:{left:submenuPosition?.left,top:submenuPosition?.top,'--fw-popover-width':submenuPosition?submenuPosition.width+'px':undefined,'--fw-popover-max-height':submenuPosition?submenuPosition.maxHeight+'px':undefined,visibility:submenuPosition?'visible':'hidden'},
   onKeyDown:e=>{
    if(e.target?.closest?.('input,form,[data-custom-library-menu]'))return
    if(e.key==='ArrowLeft'){e.preventDefault();leaveCategory()}else moveFocus(e,submenu.current)
   },
   children:[
    submenuPosition?.side==='overlay'&&jsx('button',{type:'button',role:'menuitem',onClick:leaveCategory,children:workbenchText('返回组件分类')}),
    category==='custom'&&jsxs(react.Fragment,{children:[
     items?.length>0&&jsx(CustomLibrarySection,{items,rootRef,popupRef:customMenu,readOnly:readOnly||busy,onChanged:load,onPlace:placeCustom}),
     error?jsx('p',{role:'alert',className:'ew-custom-library-error',children:error}):
      !items?.length&&jsx('p',{role:'status',className:'ew-custom-library-status',children:workbenchText(items?'暂无自定义组件':'正在加载组件…')})
    ]}),
    ...builtins.filter(item=>item.category===category).map(({widget})=>jsxs('button',{
     role:'menuitem',type:'button','data-financial-place':widget,disabled:busy,onClick:()=>place(widget),children:[
      jsx(FinancialLibraryIcon,{name:widget}),jsx('span',{children:widget==='calendar'?'日历':financialWidgetDefaults(widget).title}),
      jsx('span',{className:'ew-financial-place-action',children:jsx(FinancialLibraryIcon,{name:'plus'})})
     ]
    },widget))
   ]
  }),document.body)
 ]})
}
export function FinancialIndicesSettings({node,sessionId,rootRef,readOnly,onClose,onChange}){
 const {jsx,jsxs}=react_jsx_runtime,key=s=>s.market+':'+s.code,catalog=financialIndexCatalog(),[selected,setSelected]=react.useState(()=>node.containerSpec.symbols),[query,setQuery]=react.useState(''),[group,setGroup]=react.useState('全部'),[position,setPosition]=react.useState(null),[error,setError]=react.useState(''),panel=react.useRef(null),input=react.useRef(null)
 const trigger=()=>rootRef.current?.querySelector('[data-research-node-id="'+CSS.escape(node.id)+'"] [data-workbench-more]')
 const close=()=>{onClose();trigger()?.focus({preventScroll:true})}
 react.useLayoutEffect(()=>{
  const place=()=>{const r=trigger()?.getBoundingClientRect();if(!r)return;const bounds=financialCanvasBounds(rootRef.current),next=financialPopoverPosition({left:r.right-320,top:r.top,bottom:r.bottom},{width:320,height:432},bounds,bounds.bottom-r.bottom>=r.top-bounds.top);setPosition({...next,theme:rootRef.current?.dataset.workbenchStyle||(document.body.hasAttribute('data-ds-dark-theme')?'dark':'light')})}
  place();input.current?.focus({preventScroll:true});window.addEventListener('resize',place);document.addEventListener('scroll',place,true);const observer=new ResizeObserver(place);if(rootRef.current)observer.observe(rootRef.current);const stopTheme=financialObserveTheme(rootRef.current,place)
  return()=>{observer.disconnect();stopTheme();window.removeEventListener('resize',place);document.removeEventListener('scroll',place,true)}
 },[node.id])
 react.useEffect(()=>{const outside=e=>{if(!panel.current?.contains(e.target))onClose()},key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}};document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true)}},[onClose,node.id])
 const needle=query.trim().toLocaleLowerCase(),matches=row=>!needle||(row.symbol.name+' '+row.symbol.code+' '+row.keywords).toLocaleLowerCase().includes(needle),rows=group==='已选'?selected.map(symbol=>catalog.find(row=>key(row.symbol)===key(symbol))||{symbol,group:'其他',keywords:''}).filter(matches):catalog.filter(row=>(group==='全部'||row.group===group)&&matches(row))
 const toggle=s=>{if(readOnly)return;setSelected(current=>current.some(x=>key(x)===key(s))?current.filter(x=>key(x)!==key(s)):[...current,s]);setError('')},move=(s,delta)=>setSelected(current=>{const at=current.findIndex(x=>key(x)===key(s)),to=at+delta;if(readOnly||at<0||to<0||to>=current.length)return current;const next=[...current];[next[at],next[to]]=[next[to],next[at]];return next})
 const apply=()=>{if(readOnly||!selected.length)return;if((onChange?onChange(node.containerSpec,{...node.containerSpec,symbols:selected}):financialWidgetSinks.get(sessionId)?.(node.id,node.containerSpec,{...node.containerSpec,symbols:selected})))close();else setError('保存失败，请重试')}
 return react_dom.createPortal(jsxs('div',{ref:panel,role:'dialog','aria-label':'配置指数',className:'ew-grid-menu ew-financial-indices-settings','data-financial-theme':position?.theme,style:{left:position?.left,top:position?.top,width:position?.width,height:position?.maxHeight,visibility:position?'visible':'hidden'},onPointerDown:e=>e.stopPropagation(),children:[
  jsxs('div',{className:'ew-financial-library-heading',children:[jsx('strong',{children:'配置指数'}),jsx('button',{type:'button','aria-label':'关闭指数配置',onClick:close,children:jsx(FinancialLibraryIcon,{name:'close'})})]}),
  jsxs('div',{className:'ew-financial-index-search',children:[jsx(FinancialLibraryIcon,{name:'search'}),jsx('input',{ref:input,type:'search',placeholder:'搜索指数名称或代码','aria-label':'搜索指数',value:query,onInput:e=>setQuery(e.target.value)})]}),
  jsx('div',{className:'ew-financial-index-groups',role:'tablist','aria-label':'指数市场',children:['全部','已选','A股','港股','美股','亚太','欧洲','其他'].map(value=>jsx('button',{type:'button',role:'tab','aria-selected':group===value,onClick:()=>setGroup(value),children:value==='已选'?'已选 '+selected.length:value},value))}),
  jsxs('div',{className:'ew-financial-index-options',role:'menu','aria-label':'可选指数',children:[...rows.map(row=>{const s=row.symbol,at=selected.findIndex(x=>key(x)===key(s)),checked=at>=0;return jsxs('div',{className:'ew-financial-index-option',children:[jsxs('button',{type:'button',role:'menuitemcheckbox','aria-checked':checked,disabled:readOnly,onClick:()=>toggle(s),children:[jsx('span',{className:'ew-financial-index-check',children:checked&&jsx(FinancialLibraryIcon,{name:'check'})}),jsxs('span',{children:[jsx('span',{children:s.name}),jsx('small',{children:s.code})]})]}),group==='已选'&&jsxs('span',{className:'ew-financial-index-order',children:[jsx('button',{type:'button','aria-label':'上移'+s.name,disabled:readOnly||at===0,onClick:()=>move(s,-1),children:jsx('svg',{viewBox:'0 0 16 16',width:14,height:14,fill:'none',stroke:'currentColor',strokeWidth:1.4,children:jsx('path',{d:'m4 10 4-4 4 4'})})}),jsx('button',{type:'button','aria-label':'下移'+s.name,disabled:readOnly||at===selected.length-1,onClick:()=>move(s,1),children:jsx('svg',{viewBox:'0 0 16 16',width:14,height:14,fill:'none',stroke:'currentColor',strokeWidth:1.4,children:jsx('path',{d:'m4 6 4 4 4-4'})})})]})]},key(s))}),!rows.length&&jsx('p',{role:'status',children:group==='已选'&&!needle?'暂无已选指数':'无匹配结果'})]}),
  error&&jsx('p',{role:'alert',className:'ew-financial-index-error',children:error}),
  jsxs('div',{className:'ew-financial-index-actions',children:[jsx('button',{type:'button',disabled:readOnly,onClick:()=>{setSelected(financialWidgetDefaults('indices').symbols);setError('')},children:'恢复默认'}),jsx('span',{children:selected.length+' 项'}),jsx('button',{type:'button',className:'ew-financial-index-apply',disabled:readOnly||!selected.length,onClick:apply,children:'应用'})]})
 ]}),document.body)
}
export function FinancialSymbolSearch({onPick,onClose,readOnly=false,variant='watchlist',symbols=[],displayValue=null}){
 const includeCrypto=arguments[0].includeCrypto??(variant==='quote'),mainlandOnly=arguments[0].mainlandOnly===true,dualExchange=arguments[0].shanghaiShenzhenOnly===true
 const {jsx,jsxs}=react_jsx_runtime,[query,setQuery]=react.useState(displayValue===null?'':null),[rows,setRows]=react.useState([]),[active,setActive]=react.useState(0),[status,setStatus]=react.useState(''),[position,setPosition]=react.useState(null),input=react.useRef(null),root=react.useRef(null),popup=react.useRef(null),generation=react.useRef(0),id=react.useId()
 const persistent=displayValue!==null,text=query??'',finish=()=>{if(persistent){setQuery(null);input.current?.blur()}else onClose()}
 react.useEffect(()=>{if(!persistent)input.current?.focus()},[])
 react.useLayoutEffect(()=>{const place=()=>{const el=root.current,r=el?.getBoundingClientRect();if(!r)return;const grid=el.closest('[data-ework-grid]'),theme=grid?.dataset.workbenchStyle||(document.body.hasAttribute('data-ds-dark-theme')?'dark':'light'),height=Math.min(220,popup.current?.scrollHeight?popup.current.scrollHeight+2:(rows.length?rows.length*36+10:42)),next={...financialPopoverPosition(r,{width:variant==='quote'?296:300,height},financialCanvasBounds(el)),theme};setPosition(old=>old&&Object.keys(next).every(k=>old[k]===next[k])?old:next)};place();window.addEventListener('resize',place);document.addEventListener('scroll',place,true);const observer=new ResizeObserver(place);if(root.current){observer.observe(root.current);const grid=root.current.closest('[data-ework-grid]');if(grid)observer.observe(grid)}const stopTheme=financialObserveTheme(root.current,place);return()=>{stopTheme();observer.disconnect();window.removeEventListener('resize',place);document.removeEventListener('scroll',place,true)}},[variant,rows,status])
 react.useEffect(()=>{const outside=e=>{if(!root.current?.contains(e.target)&&!popup.current?.contains(e.target))finish()};document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside)}},[onClose,persistent])
 react.useEffect(()=>{const own=++generation.current;setRows([]);setActive(0);if(!text.trim()){setStatus('');return}setStatus('搜索中…');const timer=setTimeout(async()=>{try{const r=await window.dshDesktop?.financialWidget?.request({action:'search',query:text.trim(),...(includeCrypto?{includeCrypto:true}:{})});if(own!==generation.current)return;if(!r)throw Error('数据服务暂不可用');const symbols=(r.symbols??[]).filter(symbol=>!mainlandOnly||financialFundamentalSymbol(symbol)&&(!dualExchange||symbol.market!=='BJ'));setRows(symbols);setStatus(symbols.length?'':'无匹配结果')}catch(e){if(own===generation.current)setStatus(financialMessage(e))}},200);return()=>{clearTimeout(timer);generation.current++}},[query,includeCrypto,mainlandOnly,dualExchange])
 const pick=s=>{if(variant==='watchlist'&&symbols.some(x=>x.code===s.code&&x.market===s.market))return;if(onPick(s)!==false&&persistent)finish()}
 const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish()}if(e.nativeEvent?.isComposing||e.isComposing||e.keyCode===229)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setActive(n=>(n+(e.key==='ArrowDown'?1:-1)+Math.max(1,rows.length))%Math.max(1,rows.length))}if(e.key==='Enter'&&rows[active]){e.preventDefault();pick(rows[active])}}
 return jsxs('div',{ref:root,className:'ew-financial-symbol-search','data-search-variant':variant,onPointerDown:e=>e.stopPropagation(),onKeyDown:key,children:[jsxs('div',{className:'ew-financial-search-line',children:[jsx(FinancialLibraryIcon,{name:'search'}),jsx('input',{ref:input,type:'search',maxLength:100,role:'combobox','aria-label':'搜索个股代码或名字','aria-expanded':Boolean(text.trim()),'aria-controls':text.trim()?id:undefined,'aria-activedescendant':rows.length?id+'-'+active:undefined,placeholder:'搜索代码或名字',value:query??displayValue,title:query===null?displayValue:undefined,disabled:readOnly,onFocus:e=>{if(persistent&&query===null)e.target.select()},onInput:e=>setQuery(e.target.value)}),(!persistent||Boolean(text))&&jsx('button',{type:'button','aria-label':persistent?'清除搜索':'收起搜索',onPointerDown:e=>e.preventDefault(),onClick:()=>{if(persistent){setQuery('');input.current?.focus()}else finish()},children:jsx(FinancialLibraryIcon,{name:'close'})})]}),position&&Boolean(text.trim())&&react_dom.createPortal(jsxs('div',{ref:popup,id,role:'listbox','aria-label':'匹配标的','aria-busy':status==='搜索中…'||undefined,className:'ew-financial-suggestions','data-financial-theme':position.theme,style:{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight},onPointerDown:e=>e.stopPropagation(),onKeyDown:key,children:[!rows.length&&jsx('p',{role:'status',children:status}),...rows.map((s,i)=>{const selected=symbols.some(x=>x.code===s.code&&x.market===s.market);return jsxs('button',{type:'button',role:'option',id:id+'-'+i,'aria-selected':i===active,disabled:readOnly||variant==='watchlist'&&selected,onPointerDown:e=>e.preventDefault(),onMouseEnter:()=>setActive(i),onClick:()=>pick(s),children:[jsx('small',{children:s.market}),jsxs('span',{children:[jsx('strong',{children:s.name}),jsx('small',{children:s.code})]}),selected&&jsx(FinancialLibraryIcon,{name:'check'})]},s.market+':'+s.code)})]}),document.body)]})
}
// Resolve a rolling range against the last reported observation, including after
// holidays or a delayed feed. Never infer a date from the viewer's wall clock.
export function financialQuoteRange(bars,period,title,visibleBars){
 if(!bars.length||!['1d','1w','1mo','1y'].includes(period)||period==='1d'&&visibleBars!==undefined)return visibleBars
 const windows=[...String(title??'').matchAll(/(?:最近|过去|近|过去的|last\s+|past\s+)\s*(\d{1,4}|[一二两三四五六七八九十]+)\s*个?\s*(交易日|自然日|日|天|周|星期|月|年|trading days?\b|days?\b|weeks?\b|months?\b|years?\b)/gi)]
 if(windows.length!==1)return visibleBars
 const [,raw,unit]=windows[0],digit=s=>'〇一二三四五六七八九'.indexOf(s.replace('两','二')),parts=raw.split('十')
 const amount=/^\d+$/.test(raw)?Number(raw):parts.length===2&&parts.every(v=>v.length<=1)?(parts[0]?digit(parts[0]):1)*10+(parts[1]?digit(parts[1]):0):raw.length===1?digit(raw):0
 if(amount<=0)return visibleBars
 if(/交易日|trading/i.test(unit))return period==='1d'?Math.min(bars.length,amount):visibleBars
 const floor=new Date(bars.at(-1).date.slice(0,10)+'T00:00:00Z')
 if(!Number.isFinite(floor.getTime()))return visibleBars
 if(/月|年|month|year/i.test(unit)){
  const day=floor.getUTCDate()
  floor.setUTCMonth(floor.getUTCMonth()-amount*(/年|year/i.test(unit)?12:1),1)
  const end=new Date(floor)
  end.setUTCMonth(end.getUTCMonth()+1,0)
  floor.setUTCDate(Math.min(day,end.getUTCDate()))
 }else floor.setUTCDate(floor.getUTCDate()+1-amount*(/周|星期|week/i.test(unit)?7:1))
 const since=floor.toISOString().slice(0,10)
 const index=bars.findIndex(b=>b.date.slice(0,10)>=since)
 return index<0?visibleBars:bars.length-index
}

export function financialTurnoverDisplay(yuan,maximum,english=false){
 if(!Number.isFinite(yuan)||yuan<0)return {text:'—',title:english?'Turnover unavailable':'未取得成交额'}
 const [unit,label]=english?yuan>=1e9?[1e9,'B']:yuan>=1e6?[1e6,'M']:yuan>=1e3?[1e3,'K']:[1,'']:
  yuan>=1e8?[1e8,'亿']:yuan>=1e4?[1e4,'万']:[1,'']
 const text=(yuan/unit).toLocaleString('en-US',{maximumFractionDigits:2})+label
 const title=(english?'Turnover · CNY ':'成交额 · 人民币 ')+yuan.toLocaleString('en-US',{maximumFractionDigits:2})+(english?'':' 元')
 return {text,title,ratio:maximum>0?Math.min(1,yuan/maximum):0}
}
export function financialPriceDigits(price,market){
 const minimum=market==='HK'?3:2
 if(!Number.isFinite(price)||price<=0||price>=10)return minimum
 // Preserve small price moves in the price line, hover readout and axis.
 return Math.min(8,Math.max(minimum,5-Math.floor(Math.log10(price))))
}

// A pinned bar uses its own close and the previous bar in this series.
// A leading observation has no comparison, even if a current quote exists.
export function financialBarQuote(bars,index){
 const price=bars[index]?.close,previous=bars[index-1]?.close
 const priceChange=Number.isFinite(price)&&previous>0?price-previous:undefined
 return {price,priceChange,changePercent:priceChange===undefined?undefined:priceChange/previous*100}
}

export function FinancialQuoteDetails({last,period,quoteFormat,volumeText,pulse,fullDate=false,unlock}){
 const {jsx,jsxs}=react_jsx_runtime
 const date=last?.date?.slice(0,10),time=last?.date?.slice(11,16)
 const fields=period==='1m'?[['现价',last?.close]]:[['开',last?.open],['高',last?.high],['低',last?.low],['收',last?.close]]
 const stamp=jsx('time',{dateTime:last?.date,title:last?.date,children:date?((fullDate?date:date.slice(5).replace('-','/'))+(time?' '+time:'')):'—'})
 return jsxs('div',{className:'ew-quote-ohlc',children:[
  unlock?jsxs('button',{type:'button',className:'ew-quote-pinned',onClick:unlock,title:workbenchText('取消选中日期'),'aria-label':workbenchText('取消选中日期')+' '+last?.date,children:[stamp,jsx('span',{'aria-hidden':true,children:'×'})]}):stamp,
  jsx('div',{className:'ew-quote-fields',children:fields.map(([label,value])=>jsxs('span',{children:[
   jsx('span',{children:workbenchText(label+' ')}),jsx('span',{children:quoteFormat(value)})]},label))}),
  jsx('span',{className:'ew-quote-volume',children:workbenchText('成交量 '+volumeText)}),
  jsx(FinancialDataPulse,{marker:pulse?.chart})]})
}

export function FinancialQuoteChoices({spec,readOnly,onChange}){
 const jsx=react_jsx_runtime.jsx,choices=spec.symbolChoices,active=spec.symbols[0]
 if(!choices?.length||!active)return null
 const id=s=>s.market+':'+s.code
 const select=s=>{if(!readOnly&&s&&id(s)!==id(active))onChange({...spec,symbols:[s],selectedSymbol:id(s)})}
 const label=s=>s.code+' · '+s.name
 if(choices.length>4)return jsx('div',{className:'ew-quote-choices',children:jsx('select',{
  'aria-label':'切换行情标的',value:id(active),disabled:readOnly,
  onChange:e=>select(choices.find(s=>id(s)===e.target.value)),
  children:choices.map(s=>jsx('option',{value:id(s),children:label(s)},id(s)))
 })})
 return jsx('div',{className:'ew-quote-choices',role:'group','aria-label':'切换行情标的',
  children:choices.map(s=>jsx('button',{type:'button',disabled:readOnly,'aria-pressed':id(active)===id(s),
   'aria-label':label(s),title:label(s),onClick:()=>select(s),children:s.market==='CRYPTO'?s.code.split('/')[0]:
    choices.some(other=>other.market!==s.market&&other.code===s.code)?s.market+' '+s.code:s.code},id(s)))
 })
}
export function FinancialQuoteSelector({node,sessionId,readOnly,onSpecChange}){
 const jsx=react_jsx_runtime.jsx,spec=node.containerSpec,symbol=spec.symbols[0],quote=spec.widget==='quote'
 const pick=s=>{
  const next={...spec,symbols:[s]}
  if(spec.symbolChoices){
   const saved=spec.symbolChoices.find(item=>item.code===s.code&&item.market===s.market)
   if(saved)next.symbols=[saved]
   else delete next.symbolChoices
  }
  if(quote){
   next.selectedSymbol=s.market+':'+s.code
   if(s.market==='CRYPTO'&&spec.dataSource!=='kraken'&&!(spec.dataSource==='bitfinex'&&financialBitfinexCodes.includes(s.code))){
    next.dataSource='kraken';next.period='1d';next.adjustment='none'
   }else if(s.market!=='CRYPTO'&&(['kraken','bitfinex'].includes(spec.dataSource)||['tushare','datapro'].includes(spec.dataSource)&&!['SH','SZ','BJ'].includes(s.market))){
    next.dataSource='backup';next.period='1d';next.adjustment='none'
   }
  }
  delete next.linkedWatchlistId
  delete next.linkedSourceId
  return Boolean(onSpecChange?onSpecChange(spec,next):financialWidgetSinks.get(sessionId)?.(node.id,spec,next))
 }
 return jsx('div',{className:'ew-financial-header-selector',onPointerDown:e=>e.stopPropagation(),children:jsx(FinancialSymbolSearch,{readOnly,variant:'quote',includeCrypto:quote&&!spec.study,mainlandOnly:financialFundamentalWidgets.includes(spec.widget)||spec.study==='close-drawdown',shanghaiShenzhenOnly:spec.study==='close-drawdown',symbols:spec.symbols,displayValue:symbol?symbol.code+' · '+symbol.name:'',onPick:pick})})
}
export function FinancialNewsSearch({node,sessionId,readOnly,onSpecChange,surface='research'}){
 const {jsx,jsxs}=react_jsx_runtime,spec=node.containerSpec,value=surface==='research'?financialNewsQuery(spec):spec.query,[query,setQuery]=react.useState(value)
 react.useEffect(()=>setQuery(value),[value])
 const search=value=>{if(readOnly)return;const next={...spec,query:value.trim()};delete next.linkedSourceId;if(onSpecChange)onSpecChange(spec,next);else financialWidgetSinks.get(sessionId)?.(node.id,spec,next)}
 return jsx('form',{className:'ew-financial-header-selector',onPointerDown:e=>e.stopPropagation(),onSubmit:e=>{e.preventDefault();search(query)},children:jsxs('div',{className:'ew-financial-search-line',children:[jsx(FinancialLibraryIcon,{name:'search'}),jsx('input',{type:'search',maxLength:100,'aria-label':'搜索相关新闻',placeholder:'搜索新闻',value:query,title:value||undefined,disabled:readOnly,onInput:e=>setQuery(e.target.value),onKeyDown:e=>{if(e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(e.nativeEvent?.isComposing||e.isComposing||e.keyCode===229||readOnly)return;search(e.currentTarget.value)}})]})})
}
export async function financialOpenArticle(event){
 const open=window.dshDesktop?.financialWidget?.openExternal
 if(typeof open!=='function')return
 const url=event.currentTarget.href
 event.preventDefault();event.stopPropagation()
 try{await open(url)}catch{window.open(url,'_blank','noopener,noreferrer')}
}
export function FinancialDataPulse({marker}){
 return marker?react_jsx_runtime.jsx('span',{'aria-hidden':true,className:'ew-financial-data-pulse','data-refresh-direction':marker.direction},marker.sequence):null
}
export function financialNewsTime(value){
 const input=String(value||'');if(/^\d{2}:\d{2}$/.test(input))return {clock:input,day:'',dateTime:undefined}
 const timestamp=Date.parse(input.replace(/([+-]\d{2})(\d{2})$/,'$1:$2'));if(!Number.isFinite(timestamp))return {clock:'—',day:'',dateTime:undefined}
 const date=new Date(timestamp),options={timeZone:'Asia/Shanghai'};return {clock:date.toLocaleTimeString('zh-CN',{...options,hour:'2-digit',minute:'2-digit',hour12:false}),day:date.toLocaleDateString('en-US',{...options,month:'2-digit',day:'2-digit'}),dateTime:date.toISOString()}
}
export function financialQuoteInfo(quotes,now=new Date(),fallbackSource=''){
 const rows=(quotes||[]).map(q=>{
  const zone=q.timeZone||(q.market==='US'?'America/New_York':'Asia/Shanghai'),options={timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',weekday:'short'},parts=date=>Object.fromEntries(new Intl.DateTimeFormat('en-US',options).formatToParts(date).map(p=>[p.type,p.value]))
  const current=parts(now),minute=+current.hour*60+ +current.minute,stamp=Date.parse(q.quotedAt||''),time=Number.isFinite(stamp)?parts(new Date(stamp)):null,weekend=['Sat','Sun'].includes(current.weekday),mainland=['SH','SZ','BJ'].includes(q.market),known=mainland||['HK','US'].includes(q.market)
  const start=mainland?555:570,end=mainland?900:q.market==='HK'?970:960,lunch=mainland?690:q.market==='HK'?720:null
  // Weekday holidays and halted securities cannot be inferred from a clock.
  // During scheduled hours, only a recent upstream timestamp counts as updating.
  let state=!known?'时效待确认':weekend?'休市':minute<start?'盘前':minute>=end?'休市':lunch!==null&&minute>=lunch&&minute<780?'午间休市':time&&time.year===current.year&&time.month===current.month&&time.day===current.day&&now.getTime()-stamp>=-60000&&now.getTime()-stamp<=180000?'更新中':'时效待确认'
  if(q.quality==='收盘日线')state='收盘日线'
  if(q.market==='CRYPTO')state=time&&now.getTime()-stamp>=-60000&&now.getTime()-stamp<=180000?'更新中':'时效待确认'
  if(q.market==='INDEX')state=q.marketState==='closed'?'休市':q.marketState==='open'&&time&&now.getTime()-stamp>=-60000&&now.getTime()-stamp<=180000?'更新中':'时效待确认'
  const day=time?time.month+'/'+time.day:q.asOf?.slice(5).replace('-','/')||'',clock=time?time.hour+':'+time.minute:'',full=time?`${time.year}-${time.month}-${time.day} ${clock}:${time.second}`:(q.asOf||'日期未提供')+' · 时刻未提供'
  return {key:q.market+':'+q.code,zone,state,day,clock,stamp,source:q.source||fallbackSource,title:`${q.name||q.code} ${q.code||''} · ${q.source||fallbackSource} · 行情 ${full} (${zone}) · ${state}${q.seriesSource?' · 走势来源：'+q.seriesSource:''}`}
 })
 const sources=[...new Set(rows.map(r=>r.source).filter(Boolean))].join(' / ')||fallbackSource,states=[...new Set(rows.map(r=>r.state))],zones=new Set(rows.map(r=>r.zone)),oldest=rows.filter(r=>Number.isFinite(r.stamp)).sort((a,b)=>a.stamp-b.stamp)[0]||rows[0],state=states.length===1?states[0]:states.length?'分市场':''
 const time=zones.size>1?'各市场时刻':oldest?.clock?oldest.day+' '+oldest.clock:oldest?.day?oldest.day+' · 时刻未确认':'时刻未确认'
 return {state,text:sources?`${sources} · 行情 ${time}`:'未取得数据',title:rows.map(r=>r.title).join('\n'),rows}
}
export function FinancialNewsItem({news,pulse}){
 const {jsx,jsxs}=react_jsx_runtime,[expanded,setExpanded]=react.useState(false),time=financialNewsTime(news.time),summary=String(news.summary||'').trim()
 return jsxs('article',{children:[jsxs('time',{title:news.time||'时间未提供',dateTime:time.dateTime,children:[jsx('span',{children:time.clock}),time.day&&jsx('span',{className:'ew-news-date',children:time.day})]}),jsxs('div',{children:[news.url?jsx('a',{className:'ew-news-title',title:news.title,href:news.url,target:'_blank',rel:'noopener noreferrer',onClick:financialOpenArticle,children:news.title}):jsx('strong',{className:'ew-news-title',children:news.title}),summary&&(summary.length>100?jsx('button',{type:'button',className:'ew-news-summary','aria-expanded':expanded,'aria-label':expanded?'收起新闻摘要':'展开新闻摘要',onClick:()=>setExpanded(v=>!v),children:summary}):jsx('p',{className:'ew-news-summary',children:summary})),news.source&&jsx('small',{className:'ew-news-source',children:news.source})]}),jsx(FinancialDataPulse,{marker:pulse})]})
}
export function FinancialAnnouncementItem({announcement,pulse}){
 const {jsx,jsxs}=react_jsx_runtime,date=announcement.date
 return jsxs('article',{children:[jsxs('time',{title:date,dateTime:date,children:[jsx('span',{children:date.slice(5).replace('-','/')}),jsx('span',{className:'ew-announcement-year',children:date.slice(0,4)})]}),jsxs('div',{children:[jsx('a',{className:'ew-news-title',title:announcement.title,href:announcement.url,target:'_blank',rel:'noopener noreferrer',onClick:financialOpenArticle,children:announcement.title}),announcement.category&&jsx('small',{className:'ew-news-source',title:announcement.category,children:announcement.category})]}),jsx(FinancialDataPulse,{marker:pulse})]})
}
export function financialMergeWidgetData(previous,result,symbols){
 const next={...result},hasQuotes=result.quotes?.some(p=>Number.isFinite(p.price)),hasBars=Boolean(result.bars?.length),hasFeed=Boolean(result.news?.length||result.announcements?.length||result.futuresReport?.products?.length)
 if(Array.isArray(result.quotes)){
  const rows=new Map((previous?.quotes||[]).map(p=>[p.market+':'+p.code,{...p,retainedQuote:true,source:p.source||previous.source}]))
  for(const p of result.quotes)if(Number.isFinite(p.price)){
   const id=p.market+':'+p.code,old=rows.get(id),quote={...p,source:p.source||result.source}
   if(old?.series?.length>1&&!(p.series?.length>1)){quote.series=old.series;quote.seriesDates=old.seriesDates;quote.retainedSeries=true;quote.seriesSource=old.seriesSource||old.source}
   rows.set(id,quote)
  }
  next.quotes=symbols.flatMap(s=>rows.has(s.market+':'+s.code)?[rows.get(s.market+':'+s.code)]:[])
  next.source=[...new Set(next.quotes.map(p=>p.source).filter(Boolean))].join(' / ')||result.source
 }
 if(!hasBars&&previous?.bars?.length)for(const field of ['bars','basis','volumeUnit','nativePeriod','historySource','historyReceivedAt'])next[field]=previous[field]
 if(result.error&&previous){
  for(const field of ['news','announcements'])if(!result[field]?.length&&previous[field]?.length){next[field]=previous[field];next.source=previous.source}
 }
 if(!hasQuotes&&!hasBars&&!hasFeed&&previous)next.receivedAt=previous.receivedAt
 return next
}
export function FinancialWidget({node,sessionId,visible,onSpecChange}){
 useWorkbenchLocale()
 // Preserve the shared native patch signature while accepting optional surface adapters.
 const {surface='research',dataProvider,hostReadOnly=false,footerExtra}=arguments[0]
 const {jsx,jsxs}=react_jsx_runtime,rawSpec=node.containerSpec,spec=surface==='research'?rawSpec:{...rawSpec},root=react.useRef(null),[search,setSearch]=react.useState(false),[context,setContext]=react.useState(null),drag=react.useRef(null),[target,setTarget]=react.useState(null),[moving,setMoving]=react.useState(null),[storedData,setData]=react.useState(null),[lastResult,setLastResult]=react.useState(null),[pulse,setPulse]=react.useState(null),pulseHistory=react.useRef({loaded:false,quotes:new Map(),sequence:0}),[status,setStatus]=react.useState(''),[busy,setBusy]=react.useState(false),refresh=react.useRef(null),[hovered,setHovered]=react.useState(null),sequence=react.useRef(0),dataKey=react.useRef(null),loadedRequest=react.useRef(null),contextMenu=react.useRef(null),dragClick=react.useRef(0),[settings,setSettings]=react.useState(null),[settingsError,setSettingsError]=react.useState(''),[nextRun,setNextRun]=react.useState(null),[pageVisible,setPageVisible]=react.useState(()=>document.visibilityState!=='hidden')
 if(surface!=='research'){delete spec.linkedWatchlistId;delete spec.linkedSourceId}
 const hostLocked=hostReadOnly||surface==='research'&&sherlockShared(sessionId)&&sherlockBoardsAdapter?.getView(sessionId)?.permissions.edit!==true
 const canSave=!hostLocked&&(surface==='research'||typeof onSpecChange==='function'),readOnly=!canSave,canRefresh=!hostLocked&&typeof(surface==='conversation'?dataProvider:window.dshDesktop?.financialWidget)?.request==='function'
 const save=next=>canSave&&(onSpecChange?onSpecChange(rawSpec,surface==='research'?next:{...rawSpec,...next}):surface==='research'&&financialWidgetSinks.get(sessionId)?.(node.id,rawSpec,next))
 const fundamental=financialFundamentalWidgets.includes(spec.widget),documentView=financialDocumentWidgets.includes(spec.widget),announcement=spec.widget==='announcements',feed=announcement||spec.widget==='news',newsQuery=financialNewsQuery(spec),signature=JSON.stringify([spec.widget,spec.widget==='watchlist'?[...spec.symbols].sort((a,b)=>(a.market+':'+a.code).localeCompare(b.market+':'+b.code)):spec.symbols,spec.period,spec.adjustment,spec.widget==='news'?newsQuery:spec.query,fundamental?null:spec.linkedSourceId]),format=v=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:3,minimumFractionDigits:2}):'—',percent=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'—'
 const selectedSource=financialWidgetSourceId(spec,newsQuery),source=spec.widget==='quote'?selectedSource:spec.dataSource||'default',minutes=spec.refreshMinutes??(fundamental?60:1),enabled=spec.refreshEnabled!==false&&minutes>0,shown=visible!==false&&pageVisible,requestSignature=JSON.stringify([signature,source,spec.study])
 // Do not paint the prior symbol's candles under a new quote while the
 // next effect is waiting to run. Failed refreshes retain the same feed only.
 const data=fundamental&&storedData?.fundamentalRequest!==requestSignature||
  spec.widget==='quote'&&storedData?.quoteRequest!==requestSignature?null:storedData
 react.useEffect(()=>{const change=()=>setPageVisible(document.visibilityState!=='hidden');document.addEventListener('visibilitychange',change);return()=>document.removeEventListener('visibilitychange',change)},[])
 react.useEffect(()=>{const open=e=>{const value=e.detail,owner=root.current?.closest('[data-research-node-id]');if(value?.sessionId!==sessionId||value.nodeId!==node.id||value.kind!=='financial-widget'||(value.surface??'research')!==surface||!owner||value.owner!==owner||value.trigger&&value.trigger.closest?.('[data-research-node-id]')!==owner||!['settings','refresh'].includes(value.action))return;if(value.action==='refresh'){if(canRefresh)void refresh.current?.();return}setSettings({...e.detail,trigger:e.detail.trigger||root.current?.querySelector('.ew-financial-provenance')});setSettingsError('')};window.addEventListener('sherlock:component-data-open',open);return()=>window.removeEventListener('sherlock:component-data-open',open)},[sessionId,node.id,surface,canRefresh])
 react.useEffect(()=>{setSearch(false);setContext(null);setPulse(null)},[signature,sessionId,node.id])
 react.useEffect(()=>{if(!pulse)return;const timer=setTimeout(()=>setPulse(current=>current?.sequence===pulse.sequence?null:current),1200);return()=>clearTimeout(timer)},[pulse])
 react.useEffect(()=>{
  const own=++sequence.current,loadKey=JSON.stringify([sessionId,node.id,requestSignature]),willLoad=enabled||loadedRequest.current!==loadKey||!data;let dead=false,attempt=0;setContext(null);setBusy(false);if(willLoad)setStatus('');const key=JSON.stringify([sessionId,node.id,spec.widget==='watchlist'?'watchlist':signature]);if(dataKey.current!==key||spec.widget==='watchlist'&&!spec.symbols.length){dataKey.current=key;if(fundamental||spec.widget==='quote')setLastResult(null);pulseHistory.current={loaded:false,quotes:new Map(),sequence:0};setData(null)}
  if(!shown)return
  const load=async(force=false)=>{if(dead)return {error:'组件已关闭'};loadedRequest.current=loadKey;const request=++attempt;setPulse(null);setBusy(true);setStatus('正在获取数据…');try{
   if(spec.widget==='indices'&&!spec.symbols.length){setData(null);setLastResult(null);setStatus('尚未选择市场指数，请在标题栏配置指数');return {message:'尚未选择市场指数，请在标题栏配置指数'}}
   if(fundamental&&!spec.symbols.length){setLastResult(null);setStatus('');return {message:'尚未选择个股'}}
   const bridge=window.dshDesktop?.financialWidget;const provider=surface==='conversation'?dataProvider:bridge;if(typeof provider?.request!=='function')throw Error('数据服务暂不可用')
   if(feed&&spec.linkedSourceId&&!spec.symbols.length){setData(null);setStatus('等待上游选择个股');return {message:'等待上游选择个股'}}
   if(['watchlist','quote','announcements'].includes(spec.widget)&&!spec.symbols.length)throw Error(spec.widget==='watchlist'?'点击 + 添加自选股':'在标题栏搜索并选择个股')
   let result
   if(spec.widget==='quote'&&(spec.study==='close-drawdown'||['tushare','datapro'].includes(source))){
    const history=await provider.request({action:'history',symbols:spec.symbols,period:spec.period,adjustment:spec.adjustment,source,refresh:force})
    const bars=spec.study==='close-drawdown'?confirmedDailyCloses(history.bars,
     history.receivedAt?Date.parse(history.receivedAt):Date.now()):history.bars
    if(spec.study==='close-drawdown'&&!closeDrawdown(bars,spec.visibleBars))throw Error(history.error||'已收盘日线不足或交易日顺序异常，暂无法计算回撤')
    result={...history,bars,historySource:history.source,historyReceivedAt:history.receivedAt}
   }else if(spec.widget==='quote'){const requests=[provider.request({action:'quotes',symbols:spec.symbols,source,refresh:force}),provider.request({action:'history',symbols:spec.symbols,period:spec.period,adjustment:spec.adjustment,source,refresh:force})];const [prices,history]=surface==='conversation'?(await Promise.allSettled(requests)).map((part,index)=>part.status==='fulfilled'?part.value:{[index===0?'quotes':'bars']:[],error:financialMessage(part.reason)}):await Promise.all(requests);result={...history,...prices,historySource:history.source,historyReceivedAt:history.receivedAt,stale:history.stale===true||prices.stale===true,error:[history.error,prices.error].filter(Boolean).join('；')}}
   else if(spec.widget==='futures')result=await provider.request({action:'futures',source,refresh:force})
   else if(spec.widget==='news')result=await provider.request({action:'news',query:newsQuery,source,refresh:force})
   else if(fundamental)result=await provider.request({action:'fundamentals',symbols:spec.symbols,view:spec.widget,source:'eastmoney',refresh:force})
   else if(announcement)result=await provider.request({action:'announcements',symbols:spec.symbols,source,refresh:force})
   else{
    const indices=spec.widget==='indices',initial=indices&&!force&&request===1
    const quotes=refresh=>provider.request({action:'quotes',symbols:spec.symbols,source,refresh,...(indices?{asset:'index'}:{})})
    try{result=await quotes(force)}
    catch(error){if(!initial)throw error}
    if(initial&&(result?.stale||!result?.quotes?.some(row=>Number.isFinite(row.price)))){
     if(dead||own!==sequence.current||request!==attempt)return {error:'配置已变化，取消旧请求'}
     // Keep genuine cached prices visible while retrying the cold request once.
     if(result?.stale&&result.quotes?.length){
      const stale=result
      setData(previous=>financialMergeWidgetData(previous,stale,spec.symbols))
     }
     await new Promise(resolve=>setTimeout(resolve,750))
     if(dead||own!==sequence.current||request!==attempt)return {error:'配置已变化，取消旧请求'}
     try{
      const fresh=await quotes(true)
      if(!result?.quotes?.length||fresh.quotes?.some(row=>Number.isFinite(row.price)))result=fresh
     }catch(error){if(!result?.quotes?.length)throw error}
    }
   }
   if(dead||own!==sequence.current||request!==attempt)return {error:'配置已变化，取消旧请求'}
   // Pulse only the valid data received by this completed request. Retained old
   // values and superseded requests must never look like a successful update.
   const fetchedQuotes=(result.quotes??[]).filter(p=>Number.isFinite(p.price)),fetchedNews=result.announcements??result.news??[],hasUpdated=result.stale!==true&&(fetchedQuotes.length||result.bars?.length||fetchedNews.length||result.futuresReport?.products?.length),history=pulseHistory.current
   if(spec.widget==='futures'&&!result.futuresReport?.products?.length)throw Error(result.error||'暂未取得日结算数据')
   if(spec.widget==='indices'&&!fetchedQuotes.length)result={...result,error:result.error||'未取得所选指数行情，请重试',receivedAt:undefined}
   if(hasUpdated){
    const next=++history.sequence,markers=Object.fromEntries(fetchedQuotes.map(p=>{const id=p.market+':'+p.code,previous=history.quotes.get(id);return [id,{sequence:next,direction:Number.isFinite(previous)&&p.price!==previous?p.price>previous?'up':'down':'flat'}]}))
    if(history.loaded&&(force||result.receivedAt!==history.receivedAt))setPulse({sequence:next,quotes:markers,chart:result.bars?.length?{sequence:next,direction:'flat'}:null,news:Object.fromEntries(fetchedNews.map(n=>[n.id,{sequence:next,direction:'flat'}]))})
    history.loaded=true;history.receivedAt=result.receivedAt;for(const p of fetchedQuotes)history.quotes.set(p.market+':'+p.code,p.price)
   }else setPulse(null)
   // A visibility reset or retained data is not a completed refresh. Only a
   // current request's settled result may replace the last success/failure.
   const error=result.error?financialMessage(result.error):result.errors?.map(e=>e.code+'：'+financialMessage(e.error)).join('；')||'';setData(previous=>{
    if(spec.widget==='quote'){
     const retained=previous?.quoteRequest===requestSignature?previous:null
     return {...financialMergeWidgetData(retained,result,spec.symbols),quoteRequest:requestSignature}
    }
    if(!fundamental)return financialMergeWidgetData(previous,result,spec.symbols)
    const hasRows=result.fundamentals?.reports?.length||result.fundamentals?.dividends?.length||result.documents?.length
    if(error&&!hasRows&&previous?.fundamentalRequest===requestSignature)return previous
    return {...result,fundamentalRequest:requestSignature}
   });setLastResult({status:error?'error':'success',error});setStatus(error||(!fetchedNews.length&&feed?announcement?'暂无相关公告':'暂无相关新闻':''));return error?{error}:{message:'已刷新数据'}
  }catch(e){if(!dead&&own===sequence.current&&request===attempt){const error=financialMessage(e);setStatus(error);if(spec.symbols.length||!['watchlist','quote','announcements'].includes(spec.widget))setLastResult({status:'error',error})}return {error:financialMessage(e)}}finally{if(!dead&&own===sequence.current&&request===attempt)setBusy(false)}}
  refresh.current=()=>load(true);if(willLoad)void load();return()=>{dead=true;sequence.current++;refresh.current=null}
 },[requestSignature,shown,sessionId,node.id,surface,dataProvider])
 const checkAfterClose=spec.study==='close-drawdown'&&minutes===1440
 react.useEffect(()=>{
  if(!shown||!enabled){setNextRun(null);return}
  if(checkAfterClose){
   let timer
   const arm=()=>{
    const next=nextMainlandCloseCheck(Date.now())
    setNextRun(next)
    timer=setTimeout(()=>{
     // Realign after sleep or a change of the host clock.
     if(Date.now()>=next)void refresh.current?.()
     arm()
    },Math.max(1,next-Date.now()))
   }
   arm()
   return()=>clearTimeout(timer)
  }
  const delay=minutes*60000
  setNextRun(Date.now()+delay)
  const timer=setInterval(()=>{setNextRun(Date.now()+delay);void refresh.current?.()},delay)
  return()=>clearInterval(timer)
 },[requestSignature,shown,enabled,checkAfterClose,minutes,sessionId,node.id])
 react.useLayoutEffect(()=>{const el=root.current;if(!el)return;el.__eworkRefreshFinancial=()=>canRefresh?(refresh.current?.()??Promise.resolve({error:'组件尚未就绪'})):Promise.resolve({error:'当前组件不可手动刷新'});return()=>delete el.__eworkRefreshFinancial},[canRefresh])
 react.useEffect(()=>{if(!context)return;const close=e=>{if(!contextMenu.current?.contains(e.target))setContext(null)},key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setContext(null);context.trigger?.focus({preventScroll:true})}},reflow=e=>{if(!contextMenu.current?.contains(e.target))setContext(null)};document.addEventListener('pointerdown',close,true);document.addEventListener('keydown',key,true);document.addEventListener('scroll',reflow,true);window.addEventListener('resize',reflow);const stopTheme=financialObserveTheme(root.current,()=>setContext(value=>value?{...value,theme:root.current.closest('[data-financial-theme]')?.dataset.financialTheme||root.current.closest('[data-ework-grid]')?.dataset.workbenchStyle}:value));return()=>{stopTheme();document.removeEventListener('pointerdown',close,true);document.removeEventListener('keydown',key,true);document.removeEventListener('scroll',reflow,true);window.removeEventListener('resize',reflow)}},[context])
 const reports=data?.fundamentals?.reports??[],dividends=data?.fundamentals?.dividends??[],documents=data?.documents??[]
 const visibleReports=spec.fundamentalPeriod==='annual'?reports.filter(row=>row.periodEnd.endsWith('-12-31')):reports
 const fundamentalContent=Boolean(documentView?documents.length:spec.widget==='dividends'?dividends.length:reports.length)
 const reportAsOf=!fundamental?null:documentView?documents[0]?.date:spec.widget==='dividends'?dividends[0]?.lastAnnouncedAt??dividends[0]?.announcedAt:visibleReports[0]?.periodEnd
 const entries=(announcement?data?.announcements:data?.news)??[],newsTime=financialNewsTime(entries.find(n=>Number.isFinite(Date.parse(n.time)))?.time),quotes=new Map((data?.quotes??[]).map(s=>[s.market+':'+s.code,s])),info=financialQuoteInfo(data?.quotes,new Date(),spec.widget==='indices'&&!data?.quotes?.length?'':data?.source),hasContent=['watchlist','indices'].includes(spec.widget)?spec.symbols.length>0:Boolean(data?.bars?.length||data?.futuresReport||entries.length||fundamentalContent),failed=!busy&&status&&!['暂无相关新闻','暂无相关公告','等待上游选择个股','点击 + 添加自选股','在标题栏搜索并选择个股','尚未选择市场指数，请在标题栏配置指数'].includes(status),errorCount=data?.errors?.length,retained=failed&&Boolean(data?.quotes?.length||data?.bars?.length||data?.futuresReport||entries.length||fundamentalContent),summary=retained?'刷新失败，保留上次数据':errorCount?errorCount+' 个标的未取得行情':financialMessage(status)
 const historical=data?.snapshotDate,daily=spec.study==='close-drawdown'?data?.bars?.at(-1)?.date:null;
 const barDate=data?.bars?.at(-1)?.date
 const barOrigin=data?.historySource&&barDate?[data.historySource,barDate,data.basis,data.volumeUnit?'成交量单位为'+data.volumeUnit:''].filter(Boolean).join(' · '):''
 const mixed=spec.widget==='quote'&&!daily&&barOrigin&&data?.historySource!==data?.source
 const fetched=historical?workbenchText('历史快照'):data?.receivedAt?'获取 '+new Date(data.receivedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'尚未刷新',provenance=historical?workbenchText('腾讯证券')+' · '+historical+(document.documentElement.dataset.odysseyLocale==='en'?' close':'收盘'):busy?'正在刷新':failed&&hasContent&&surface!=='conversation'?summary:daily?[data.source,'日线截至 '+daily].filter(Boolean).join(' · '):fundamental?[workbenchText(data?.source),reportAsOf&&workbenchText(documentView?'发布日期':spec.widget==='dividends'?'最新公告日':'报告期')+' '+reportAsOf].filter(Boolean).join(' · '):spec.widget==='futures'?[data?.source,data?.futuresReport?.date].filter(Boolean).join(' · '):announcement?(data?.source||'未取得数据')+(entries[0]?.date?' · 公告 '+entries[0].date:''):spec.widget==='news'?(data?.source?data.source+(newsTime.day?' · 资讯 '+newsTime.day+' '+newsTime.clock:' · 资讯时点未确认'):entries.length?'来源未标注':'未取得数据'):mixed?'图表 '+data.historySource+' · '+info.text:info.text
 const sourceDetails=typeof getComponentSourceInfo==='function'?getComponentSourceInfo({containerSpec:{sources:[{label:data?.source||'来源未标注',url:data?.sourceUrl},...(data?.historySource&&data.historySource!==data.source?[{label:data.historySource}]:[])],items:documentView?documents:entries,asOf:historical||daily||reportAsOf||newsTime.day||'',note:[daily?[data.basis,data.volumeUnit?'成交量单位为'+data.volumeUnit:''].filter(Boolean).join(' · '):fundamental?'':info.title,!daily&&barOrigin?'图表来源：'+barOrigin:'',failed?financialMessage(status):'',data?.receivedAt?'最近获取：'+new Date(data.receivedAt).toLocaleString('zh-CN',{hour12:false}):'尚未刷新'].filter(Boolean).join('\n')}}):null
 const footer=jsxs('footer',{className:'ew-financial-footer',children:[surface==='research'&&!spec.study&&(fundamental||['quote','news','announcements'].includes(spec.widget))&&jsx(FinancialConnectionPort,{node,side:'input',readOnly,surface}),jsxs('button',{type:'button',className:'ew-financial-provenance','aria-label':'数据源与自动更新',onClick:e=>{e.stopPropagation();openComponentData(sessionId,node,'settings',e.currentTarget,surface)},onKeyDown:e=>e.stopPropagation(),title:[failed?financialMessage(status):'',historical?workbenchText('历史日终快照')+' · '+historical+' · '+workbenchText('不接入实时更新'):feed||fundamental||daily?provenance:info.title,barOrigin?'图表来源：'+barOrigin:'',historical?workbenchText('固定历史数据'):enabled?checkAfterClose?'看板可见时每天北京时间 15:10 检查收盘数据':minutes===1?'每60秒刷新':'每 '+minutes+' 分钟刷新':minutes?'已暂停自动更新':'仅手动刷新',data?.receivedAt?'最近获取：'+new Date(data.receivedAt).toLocaleString('zh-CN',{hour12:false}):'尚未刷新'].filter(Boolean).join('\n'),children:[!historical&&!busy&&!failed&&!feed&&!fundamental&&!daily&&spec.widget!=='futures'&&info.state&&jsx('span',{className:'ew-financial-market-state',children:info.state}),jsx('span',{className:'ew-financial-source-time',role:failed&&hasContent?'status':undefined,title:failed?financialMessage(status):undefined,children:data?.source||busy||(failed&&hasContent)?provenance:'未取得数据'})]}),failed&&hasContent&&surface!=='conversation'&&canRefresh?jsx('button',{className:'ew-financial-retry',type:'button','aria-label':'重试获取数据',onClick:()=>refresh.current?.(),children:'重试'}):jsx('span',{title:data?.receivedAt?'最近获取：'+new Date(data.receivedAt).toLocaleString('zh-CN',{hour12:false}):'尚未刷新',children:fetched}),sourceDetails&&jsx('button',{type:'button',className:'ew-financial-source-details','aria-label':'查看来源信息',title:'查看来源信息',onClick:e=>{e.stopPropagation();openComponentSource(sessionId,node,'details',e.currentTarget,sourceDetails)},children:footerExtra?jsx(WorkbenchIcon,{name:'data'}):'查看来源信息'}),footerExtra,surface==='research'&&['watchlist','quote'].includes(spec.widget)&&jsx(FinancialConnectionPort,{node,side:'output',readOnly,surface})]})
 const notice=surface==='conversation'&&failed&&(retained||['watchlist','indices'].includes(spec.widget))?jsx('div',{className:'ew-financial-retained-error',role:'status',children:summary}):null
 let content
 if(spec.widget==='watchlist'){
  const rows=spec.symbols.filter(s=>spec.market==='all'||s.market===spec.market),selected=financialSelectedSymbol(spec),select=s=>{if(!readOnly&&s&&spec.selectedSymbol!==s.market+':'+s.code)save(changeWatchlist(spec,{op:'select',...s}))}
  const english=document.documentElement.dataset.odysseyLocale==='en'
  const turnover=rows.map(s=>quotes.get(s.market+':'+s.code)?.turnoverCny).filter(Number.isFinite)
  const maximum=Math.max(0,...turnover),showTurnover=turnover.length>0
  const amountCell=quote=>{
   const cell=financialTurnoverDisplay(quote?.turnoverCny,maximum,english)
   return jsx('span',{className:'ew-watch-turnover',title:cell.title,'aria-label':cell.title,style:{'--turnover-ratio':cell.ratio??0},children:cell.text})
  }
  content=jsxs(react.Fragment,{children:[jsxs('div',{className:'ew-watch-meta',children:search?[jsx(FinancialSymbolSearch,{readOnly,symbols:spec.symbols,onClose:()=>setSearch(false),onPick:s=>{if(save(changeWatchlist(spec,{op:'add',symbol:s}))){setSearch(false);root.current.querySelector('.ew-watch-rows')?.scrollTo?.({top:0})}}})]:[jsx('span',{'aria-live':'polite',children:'我的自选 · '+spec.symbols.length}),jsx('select',{'aria-label':'市场范围',value:spec.market,disabled:readOnly,onChange:e=>save({...spec,market:e.target.value}),children:[['all','全部市场'],['SH','沪市'],['SZ','深市'],['BJ','北交所'],['HK','港股'],['US','美股']].map(([v,t])=>jsx('option',{value:v,children:t},v))}),jsx('button',{type:'button','aria-label':'添加自选股','data-financial-watchlist-add':'',disabled:readOnly,onClick:()=>setSearch(true),children:jsx(FinancialLibraryIcon,{name:'plus'})})]}),jsxs('div',{className:'ew-watch-table','data-with-turnover':showTurnover||undefined,children:[jsxs('div',{className:'ew-watch-columns',children:[jsx('span',{children:'名称 / 代码'}),jsx('span',{children:'最新价'}),jsx('span',{children:'涨跌幅'}),showTurnover&&jsx('span',{title:english?'Turnover (CNY)':'成交额（人民币）',children:english?'Turnover':'成交额'})]}),jsxs('div',{className:'ew-watch-rows',role:'listbox','aria-label':'自选股列表',children:[...rows.map(s=>{const p=quotes.get(s.market+':'+s.code),index=spec.symbols.indexOf(s);return jsxs('div',{className:'ew-watch-row',role:'option','aria-selected':selected?.code===s.code&&selected?.market===s.market,onClick:e=>{e.stopPropagation();if(Date.now()>=dragClick.current)select(s)},'data-stock-code':s.code,'data-stock-market':s.market,'data-insertion':target===index||undefined,'data-moving':moving===s.market+':'+s.code||undefined,tabIndex:0,'aria-label':s.name+' '+s.code+'；右键移除，拖动排序',title:readOnly?undefined:'拖动名称排序 · 右键移除 · Alt + ↑↓ 调整顺序',onContextMenu:e=>{if(readOnly)return;e.preventDefault();e.stopPropagation();const anchor={left:e.clientX,right:e.clientX,top:e.clientY,bottom:e.clientY};setContext({symbol:s,trigger:e.currentTarget,...financialPopoverPosition(anchor,{width:176,height:46},financialCanvasBounds(root.current)),theme:root.current.closest('[data-financial-theme]')?.dataset.financialTheme||root.current.closest('[data-ework-grid]')?.dataset.workbenchStyle})},onKeyDown:e=>{if(readOnly)return;e.stopPropagation();if(['Enter',' '].includes(e.key)){e.preventDefault();select(s)}if(!e.altKey&&['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();const at=rows.indexOf(s),next=rows[e.key==='Home'?0:e.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,at+(e.key==='ArrowUp'?-1:1)))];select(next);[...root.current.querySelectorAll('[data-stock-code]')].find(row=>row.dataset.stockCode===next?.code&&row.dataset.stockMarket===next?.market)?.focus({preventScroll:true})}if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();save(changeWatchlist(spec,{op:'remove',...s}))}if(e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();save(changeWatchlist(spec,{op:'move',from:index,to:index+(e.key==='ArrowUp'?-1:1)}))}},onDragOver:e=>{if(drag.current===null||readOnly)return;e.preventDefault();setTarget(index)},onDrop:e=>{e.preventDefault();e.stopPropagation();if(drag.current!==null&&!readOnly){const from=spec.symbols.findIndex(x=>x.code===drag.current.code&&x.market===drag.current.market);if(from>=0)save(changeWatchlist(spec,{op:'move',from,to:index}));}drag.current=null;setTarget(null);setMoving(null)},children:[jsxs('div',{className:'ew-watch-name',draggable:false,onPointerDown:e=>{if(readOnly||e.button!==0)return;e.preventDefault();e.stopPropagation();drag.current={code:s.code,market:s.market,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,to:null};e.currentTarget.setPointerCapture?.(e.pointerId)},onPointerMove:e=>{const own=drag.current;if(!own||own.pointerId!==e.pointerId||Math.hypot(e.clientX-own.startX,e.clientY-own.startY)<4)return;e.preventDefault();e.stopPropagation();own.moved=true;setMoving(own.market+':'+own.code);const row=root.current.ownerDocument.elementFromPoint(e.clientX,e.clientY)?.closest?.('[data-stock-code]');if(!row||!root.current.contains(row))return;own.to={code:row.dataset.stockCode,market:row.dataset.stockMarket};setTarget(spec.symbols.findIndex(x=>x.code===own.to.code&&x.market===own.to.market))},onPointerUp:e=>{const own=drag.current;if(!own||own.pointerId!==e.pointerId)return;e.stopPropagation();drag.current=null;setTarget(null);setMoving(null);if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture?.(e.pointerId);if(own.moved)dragClick.current=Date.now()+250;else{select(s);e.currentTarget.closest('[data-stock-code]')?.focus({preventScroll:true})}if(own.to&&!readOnly){const from=spec.symbols.findIndex(x=>x.code===own.code&&x.market===own.market),to=spec.symbols.findIndex(x=>x.code===own.to.code&&x.market===own.to.market);if(from>=0&&to>=0&&from!==to)save(changeWatchlist(spec,{op:'move',from,to}))}},onPointerCancel:()=>{drag.current=null;setTarget(null);setMoving(null)},onDragStart:e=>{e.stopPropagation();drag.current={code:s.code,market:s.market};e.dataTransfer?.setData('text/x-ework-watch-stock',s.market+':'+s.code)},onDragEnd:()=>{drag.current=null;setTarget(null);setMoving(null)},children:[jsx('small',{className:'ew-watch-market',children:s.market}),jsxs('span',{children:[jsx('strong',{title:s.name,children:s.name}),jsx('small',{children:s.code})]})]}),jsx('span',{className:'ew-watch-price',children:Number.isFinite(p?.price)?p.price.toLocaleString('en-US',{minimumFractionDigits:s.market==='HK'?3:2,maximumFractionDigits:s.market==='HK'?3:2}):'—',title:p?.asOf?(p.quality||'行情')+' '+p.asOf:'行情时点未确认'}),jsx('span',{className:'ew-watch-percent','data-direction':Number.isFinite(p?.changePercent)?p.changePercent>0?'up':p.changePercent<0?'down':'flat':undefined,children:percent(p?.changePercent)}),showTurnover&&amountCell(p),jsx(FinancialDataPulse,{marker:pulse?.quotes[s.market+':'+s.code]})]},s.market+':'+s.code)}),!rows.length&&jsx('div',{className:'ew-financial-empty',children:spec.symbols.length?'此市场暂无自选股':'点击右上角 + 搜索并添加自选股'})]})]}),context&&react_dom.createPortal(jsx('div',{ref:contextMenu,role:'menu','aria-label':'自选股操作',className:'ew-grid-menu ew-financial-row-menu','data-financial-theme':context.theme,style:{left:context.left,top:context.top,width:context.width,maxHeight:context.maxHeight},onKeyDown:e=>{if(e.key==='Escape')setContext(null)},children:jsxs('button',{type:'button',role:'menuitem',autoFocus:true,onClick:()=>{save(changeWatchlist(spec,{op:'remove',...context.symbol}));setContext(null)},children:[jsx(FinancialLibraryIcon,{name:'remove'}),jsx('span',{children:'从自选中移除'})]})}),document.body),notice,footer]})
 }else if(spec.widget==='quote'){
  const capabilities=historyCapabilities[source]??historyCapabilities.default
  const s=spec.symbols[0],p=quotes.get(s?.market+':'+s?.code),bars=financialPeriodBars(data?.bars??[],spec.period,data?.nativePeriod),selected=hovered?.signature===signature?hovered:null
  const i=selected?bars.findIndex(b=>b.date===selected.date):-1,last=bars[i]??bars.at(-1),volume=last?.volume
  const pinned=!!selected?.pinned&&i>=0,quote=pinned?financialBarQuote(bars,i):p
  const priceDigits=financialPriceDigits(quote?.price??bars.at(-1)?.close,s?.market),quoteFormat=v=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:s?.market==='HK'?3:2,maximumFractionDigits:priceDigits}):'—',volumeText=Number.isFinite(volume)?(volume>=1e8?(volume/1e8).toFixed(2)+' 亿':volume>=1e4?(volume/1e4).toFixed(2)+' 万':format(volume)+' ')+(data?.volumeUnit||'原始单位'):'—'
  if(spec.study==='close-drawdown'){
   const analysis=closeDrawdown(bars,spec.visibleBars)
   content=jsxs(react.Fragment,{children:[analysis?
    jsx(FinancialCloseWindow,{analysis,count:spec.visibleBars,volumeUnit:data.volumeUnit,basis:data.basis},signature):
    jsx(FinancialEmptyState,{message:busy?'正在载入日线…':status?financialMessage(status):'等待日线数据',busy,onRetry:!busy&&canRefresh?()=>refresh.current?.():null}),notice,footer]})
  }else content=jsxs(react.Fragment,{children:[spec.symbolChoices&&jsx(FinancialQuoteChoices,{spec,readOnly,onChange:save}),jsxs('div',{className:'ew-quote-price-line',children:[jsx('strong',{'data-direction':quote?.changePercent>0?'up':quote?.changePercent<0?'down':undefined,children:quoteFormat(quote?.price??bars.at(-1)?.close)}),jsx('span',{className:'ew-quote-change',title:pinned?workbenchText('与上一根收盘价相比'):quote?.changeBasis,'data-direction':quote?.changePercent>0?'up':quote?.changePercent<0?'down':undefined,children:(Number.isFinite(quote?.priceChange)?(quote.priceChange>0?'+':'')+quote.priceChange.toFixed(priceDigits)+'  ':'')+percent(quote?.changePercent)}),jsx('small',{'data-ui-preserve':s?true:undefined,children:s?s.name+' · '+s.market:'尚未选择个股'}),jsx('small',{className:'ew-quote-market',children:s?.market==='CRYPTO'?'USD · 现货':s?.market==='HK'?'HKD · 香港':s?.market==='US'?'USD · 美国':s?'CNY · 中国':'—'}),!pinned&&jsx(FinancialDataPulse,{marker:p?pulse?.quotes[s?.market+':'+s?.code]:pulse?.chart})]}),jsx(FinancialQuoteDetails,{last,period:spec.period,quoteFormat,volumeText,pulse,unlock:pinned?()=>setHovered(null):null}),jsxs('div',{className:'ew-quote-controls',children:[
   jsx('div',{className:'ew-quote-indicators',role:'group','aria-label':workbenchText('图表指标'),children:['VOL','MACD','MA'].map(v=>jsx('button',{type:'button',title:workbenchText(({VOL:'成交量',MA:'移动平均线',MACD:'指数平滑异同移动平均线'})[v]),'data-indicator':v,disabled:readOnly,'aria-pressed':spec.indicators.includes(v),onClick:()=>save({...spec,indicators:spec.indicators.includes(v)?spec.indicators.filter(x=>x!==v):[...spec.indicators,v]}),children:v},v))}),
   jsx('div',{className:'ew-quote-periods',role:'group','aria-label':workbenchText('行情周期'),children:[['1m','分时'],['1h','小时K'],['1d','日K'],['1w','周K'],['1mo','月K'],['1y','年K']].filter(([period])=>capabilities.periods.includes(period)).map(([v,t])=>jsx('button',{type:'button',disabled:readOnly||(historical&&v==='1m'),title:historical&&v==='1m'?'历史用例仅包含日K及以上周期':undefined,'aria-pressed':spec.period===v,onClick:()=>save({...spec,period:v}),children:t},v))}),
   capabilities.adjustments.length>1&&jsx('select',{'aria-label':'复权方式',value:spec.adjustment,disabled:readOnly||!!historical,title:historical?'历史快照：不复权':capabilities.adjustments.length===1?'当前数据源仅支持不复权':undefined,onChange:e=>{if(capabilities.adjustments.includes(e.target.value))save({...spec,adjustment:e.target.value})},children:[['none','不复权'],['forward','前复权'],['backward','后复权']].map(([v,t])=>jsx('option',{value:v,disabled:!capabilities.adjustments.includes(v),children:t},v))})
  ]}),bars.length?jsx(FinancialPriceChart,{bars,market:s?.market,period:spec.period,initialCount:financialQuoteRange(bars,spec.period,spec.title,spec.visibleBars),nativePeriod:true,indicators:spec.indicators,volumeUnit:data.volumeUnit??'原始单位',pulse:pulse?.chart,selected,onFocusBar:pick=>setHovered(pick?{signature,...pick}:null)}):jsx(FinancialEmptyState,{message:busy?'正在载入行情…':status?financialMessage(status):'请选择个股以载入行情',busy,onRetry:!busy&&canRefresh&&spec.symbols.length?()=>refresh.current?.():null}),notice,footer]})
 }else if(documentView)content=jsxs(react.Fragment,{children:[
  jsx(FinancialDocumentPanel,{documents,spec,busy,failed,status,canRefresh,onRefresh:()=>refresh.current?.()},requestSignature),footer
 ]})
 else if(fundamental)content=jsxs(react.Fragment,{children:[jsx(FinancialFundamentalsPanel,{reports,visibleReports,dividends,spec,busy,failed,status,canRefresh,readOnly,onPeriod:fundamentalPeriod=>save({...spec,fundamentalPeriod}),onRefresh:()=>refresh.current?.()}),notice,footer]})
 else if(spec.widget==='futures')content=jsxs(react.Fragment,{children:[data?.futuresReport?jsx(spec.directory?FinancialFuturesDirectory:FinancialFuturesPanel,{report:data.futuresReport,initialProduct:spec.query,directory:spec.directory}):jsx(FinancialEmptyState,{message:busy?'正在读取交易所结算日报…':status||'暂未取得日结算数据',busy,onRetry:!busy&&canRefresh?()=>refresh.current?.():null}),notice,footer]})
 else if(spec.widget==='indices'){
  const emptyMessage=!spec.symbols.length?workbenchText('尚未选择市场指数，请在标题栏配置指数')
   :busy||shown&&!status?workbenchText('正在载入指数行情…')
   :status?workbenchText(financialMessage(status)):workbenchText('指数行情将在组件可见时加载')
  const quoteTimes=new Map(info.rows.map(row=>[row.key,row]))
  const tiles=spec.symbols.map(symbol=>{
   const key=symbol.market+':'+symbol.code,quote=quotes.get(key),time=quoteTimes.get(key)
   const date=[time?.day,time?.clock].filter(Boolean).join(' ')
   const state=workbenchText(time?.state??'暂无报价')
   return jsxs('div',{children:[
    jsx('span',{title:symbol.name,children:symbol.name}),
    jsxs('div',{className:'ew-index-price',children:[
     jsx('strong',{children:format(quote?.price)}),
     jsx('small',{'data-direction':quote?.changePercent>0?'up':quote?.changePercent<0?'down':undefined,children:percent(quote?.changePercent)}),
    ]}),
    jsxs('small',{className:'ew-index-quote-meta',title:time?.title,children:[date&&jsx('span',{children:date}),jsx('span',{children:state})]}),
    quote?.series?.length>1?jsx(FinancialSparkline,{values:quote.series,change:quote.changePercent}):jsx('small',{children:workbenchText('暂无走势')}),
    jsx(FinancialDataPulse,{marker:pulse?.quotes[key]})]},key)
  })
  content=jsxs(react.Fragment,{children:[!spec.symbols.length||!data?.quotes?.length
   ?jsx(FinancialEmptyState,{message:emptyMessage,busy,onRetry:failed&&canRefresh&&spec.symbols.length?()=>refresh.current?.():null})
   :jsx(FinancialIndexComparison,{spec,quotes,info,tiles,format,percent,pulse}),notice,footer]})
 }
 else if(announcement)content=jsxs(react.Fragment,{children:[jsx('div',{className:'ew-news-list ew-announcement-list',children:entries.length?entries.map(n=>jsx(FinancialAnnouncementItem,{announcement:n,pulse:pulse?.news[n.id]},n.id)):jsx(FinancialEmptyState,{message:busy?'正在获取公告…':status?financialMessage(status):'暂无相关公告',busy,onRetry:failed&&canRefresh?()=>refresh.current?.():null})}),notice,footer]})
 else content=jsxs(react.Fragment,{children:[jsx('div',{className:'ew-news-list',children:data?.news?.length?data.news.map(n=>jsx(FinancialNewsItem,{news:n,pulse:pulse?.news[n.id]},n.id)):jsx(FinancialEmptyState,{message:busy?'正在获取新闻…':status?financialMessage(status):'暂无相关新闻',busy,onRetry:failed&&canRefresh?()=>refresh.current?.():null})}),notice,footer]})
 const dataAsOf=daily|| (fundamental?reportAsOf:spec.widget==='futures'?data?.futuresReport?.date:feed?announcement?entries[0]?.date:entries[0]?.time:[info.text,data?.historySource?'图表：'+data.historySource+' · '+(data.bars?.at(-1)?.date||'时点未提供')+(data.basis?' · '+data.basis:''):''].filter(Boolean).join('；'))
 const binding={sourceId:selectedSource,sources:financialWidgetSources(spec),intervalMinutes:minutes,enabled,status:busy?'refreshing':failed?'error':!enabled?'paused':lastResult?.status||'idle',viewPaused:!shown,lastSuccess:data?.receivedAt,nextRun,dataAsOf,error:failed?financialMessage(status):lastResult?.error||''}
 react.useEffect(()=>()=>componentDataStatusStore.clearNative?.(sessionId,node.id,surface),[sessionId,node.id,surface])
 react.useEffect(()=>{componentDataStatusStore.publishNative?.(sessionId,node.id,binding,surface)},[sessionId,node.id,surface,source,minutes,enabled,busy,failed,shown,data?.receivedAt,nextRun,dataAsOf,status,lastResult])
 const change=settings=>{if(!canSave)return false;setSettingsError('');const chosen=settings.sourceId
  const daily=spec.widget==='quote'&&['tushare','datapro'].includes(chosen)
  if(!save({...spec,...(chosen!==undefined?{dataSource:chosen}:{}),...(daily?{period:['1d','1w'].includes(spec.period)?spec.period:'1d',adjustment:'none',...(spec.refreshMinutes===undefined?{refreshMinutes:60}:{})}:{}),...(chosen==='doubao'&&spec.refreshMinutes===undefined?{refreshMinutes:15}:{}),...(settings.intervalMinutes!==undefined?{refreshMinutes:settings.intervalMinutes}:{}),...(settings.enabled!==undefined?{refreshEnabled:settings.enabled}:{})}))setSettingsError('组件设置未保存，请重试')}
 return jsxs(react.Fragment,{children:[jsx('section',{ref:root,'data-research-preview-interactive':'',onPointerDown:e=>e.stopPropagation(),'data-financial-widget':spec.widget,'data-financial-surface':surface,className:'ew-financial-widget ew-financial-'+spec.widget,children:content}),settings&&jsx(ComponentDataSettingsPanel,{title:node.title||'组件',binding,surface,error:settingsError,onChange:canSave?change:undefined,onRefresh:canRefresh?()=>refresh.current?.():undefined,onClose:()=>setSettings(null),trigger:settings.trigger,theme:settings.theme,readOnly:hostLocked})]})
}
export function FinancialSparkline({values,change}){
 const {jsx,jsxs}=react_jsx_runtime,series=values.filter(Number.isFinite).slice(-60);if(series.length<2)return null
 const min=Math.min(...series),max=Math.max(...series),range=Math.max(max-min,max*.001),points=series.map((v,i)=>(i*140/(series.length-1)).toFixed(2)+','+(48-(v-min)/range*40).toFixed(2)).join(' '),color='var(--fw-sparkline,'+(change>0?'var(--fw-positive)':change<0?'var(--fw-negative)':'var(--fw-muted)')+')'
 return jsxs('svg',{'data-financial-sparkline':'',viewBox:'0 0 140 56',preserveAspectRatio:'none',role:'img','aria-label':'近期收盘走势',children:[jsx('polygon',{points:'0,56 '+points+' 140,56',fill:color,opacity:.12}),jsx('polyline',{points,fill:'none',stroke:color,strokeWidth:1.2,vectorEffect:'non-scaling-stroke'})]})
}
export function FinancialPriceChart({bars,market,period,nativePeriod=false,indicators,volumeUnit,pulse,selected,onFocusBar,initialCount}){
 const {jsx,jsxs}=react_jsx_runtime,root=react.useRef(null),pan=react.useRef(null),wheelHandler=react.useRef(null),[panning,setPanning]=react.useState(false),chartId=react.useId().replace(/:/g,''),[size,setSize]=react.useState({width:684,height:452}),[view,setView]=react.useState({count:initialCount??(period==='1m'?500:96),end:0})
 react.useLayoutEffect(()=>{const el=root.current;if(!el)return;const measure=()=>{const r=el.getBoundingClientRect();if(r.width>0&&r.height>0)setSize({width:r.width,height:r.height})};measure();const observer=new ResizeObserver(measure);observer.observe(el);return()=>observer.disconnect()},[])
 react.useEffect(()=>{setView({count:initialCount??(period==='1m'?500:96),end:0});onFocusBar?.(null);pan.current=null;setPanning(false)},[period,initialCount])
 // React delegates wheel listeners as passive; a native listener keeps chart
 // gestures from also scrolling the canvas or zooming the browser.
 react.useEffect(()=>{const element=root.current;if(!element)return;const wheel=e=>wheelHandler.current?.(e);element.addEventListener('wheel',wheel,{passive:false});return()=>element.removeEventListener('wheel',wheel)},[])
 const grouped=financialPeriodBars(bars,period,nativePeriod),count=Math.max(1,Math.min(view.count,grouped.length,Math.max(24,initialCount??0,Math.floor(size.width/(period==='1m'?1:4))))),end=Math.max(count,grouped.length-Math.min(view.end,Math.max(0,grouped.length-count))),series=grouped.slice(end-count,end),computed=financialIndicators(grouped),offset=end-count,shown=Object.fromEntries(Object.entries(computed).map(([k,v])=>[k,v.slice(offset,end)])),n=series.length,w=Math.max(140,size.width),h=Math.max(48,size.height),left=0,priceDigits=financialPriceDigits(series.at(-1).close,market),axisWidth=Math.max(58,series.at(-1).close.toFixed(priceDigits).length*7+14),right=w-axisWidth,step=(right-left)/Math.max(1,n),x=i=>left+(i+.5)*step,compact=h<180||w<340
 // Keep a legible primary plot. If there is only room for a readout,
 // a selected indicator still follows pointer and keyboard navigation.
 const vol=indicators.includes('VOL')&&h>=130,macd=indicators.includes('MACD')&&h>=130
 const panes=Number(vol)+Number(macd),legendRows=indicators.includes('MA')&&h>=158?(w>=406?1:2):0
 const top=legendRows?legendRows*18+13:11,foot=h>=100?24:6
 const budget=panes?Math.floor((h-foot-top-63)/panes):0
 const paneHeight=budget>=50?Math.min(76,budget):panes?23:0
 const priceBottom=h-foot-panes*paneHeight,lo=Math.min(...series.map(b=>b.low)),hi=Math.max(...series.map(b=>b.high)),pad=Math.max((hi-lo)*.06,hi*.003)
 const rawStep=(hi-lo+2*pad)/Math.min(4,Math.max(1,Math.floor((priceBottom-top)/19))),power=10**Math.floor(Math.log10(Math.max(rawStep,.000001))),tick=[1,2,2.5,5,10].find(v=>v*power>=rawStep)*power,min=Math.floor((lo-pad)/tick)*tick,max=Math.max(min+tick,Math.ceil((hi+pad)/tick)*tick),y=v=>top+(max-v)/(max-min)*(priceBottom-top),last=series.at(-1),colors=['var(--fw-ma-1)','var(--fw-ma-2)','var(--fw-ma-3)','var(--fw-ma-4)'],maKeys=['ma5','ma10','ma20','ma30'],index=selected?series.findIndex(b=>b.date===selected.date):-1,focus=index<0?n-1:index,current=series[focus],fmt=v=>Number.isFinite(v)?v.toFixed(priceDigits):'—',path=(values,mapY)=>values.map((v,i)=>Number.isFinite(v)?(i===0||!Number.isFinite(values[i-1])?'M':'L')+x(i).toFixed(2)+','+mapY(v).toFixed(2):'').join(' '),rows=[]
 const text=(key,value,X,Y,color='var(--fw-muted)',anchor='start')=>jsx('text',{x:X,y:Y,textAnchor:anchor,fill:color,fontSize:11,children:value},key)
 const marked=selected?.pinned?current:last
 let labelY=-Infinity
 for(let v=max,i=0;v>=min-tick/100&&i<8;v-=tick,i++){
  const Y=y(v)
  rows.push(jsx('line',{x1:left,x2:right,y1:Y,y2:Y,stroke:'var(--fw-grid)',strokeWidth:.7},'g'+i))
  if(h>=110&&Y-labelY>=16&&Math.abs(Y-y(marked.close))>=18){
   rows.push(text('t'+i,fmt(v),w,Y+4,undefined,'end'))
   labelY=Y
  }
 }
 const timed=['1m','1h','1d'].includes(period)&&series.some(b=>b.date.includes('T')),sameDay=series[0].date.slice(0,10)===last.date.slice(0,10),dateTicks=h>=100?Math.min(4,n,Math.max(timed&&!sameDay&&right<165?1:2,Math.floor(right/(timed&&!sameDay?110:80)))):0;
 for(let i=0;i<dateTicks;i++){const I=dateTicks===1?n-1:Math.round(i*(n-1)/(dateTicks-1)),date=series[I].date,label=timed?(sameDay?'':date.slice(5,10).replace('-','/')+' ')+date.slice(11,16):series[0].date.slice(0,4)!==last.date.slice(0,4)||['1mo','1y'].includes(period)?date.slice(0,7):date.slice(5,10).replace('-','/');rows.push(jsx('line',{x1:x(I),x2:x(I),y1:top,y2:h-24,stroke:'var(--fw-grid)',strokeDasharray:'1 4',strokeWidth:.5},'v'+i),text('d'+i,label,dateTicks===1?right/2:x(I),h-9,undefined,dateTicks===1?'middle':i===0?'start':i===dateTicks-1?'end':'middle'))}
 const candleWidth=Math.min(12,Math.max(1,step*.56))
 if(period==='1m')rows.push(jsx('path',{'data-chart-series':'intraday',d:path(series.map(b=>b.close),y),fill:'none',stroke:'var(--fw-ma-1)',strokeWidth:1.2,clipPath:'url(#'+chartId+')'},'intraday-price'));else series.forEach((b,i)=>{const color=b.close>=b.open?'var(--fw-positive)':'var(--fw-negative)';rows.push(jsx('line',{x1:x(i),x2:x(i),y1:y(b.high),y2:y(b.low),stroke:color,strokeWidth:1,clipPath:'url(#'+chartId+')'},'wick'+i),jsx('rect',{x:x(i)-candleWidth/2,y:Math.min(y(b.open),y(b.close)),width:candleWidth,height:Math.max(.8,Math.abs(y(b.close)-y(b.open))),fill:color,clipPath:'url(#'+chartId+')'},'body'+i))})
 if(indicators.includes('MA'))maKeys.forEach((key,i)=>rows.push(jsx('path',{d:path(shown[key],y),fill:'none',stroke:colors[i],strokeWidth:1.2,clipPath:'url(#'+chartId+')'},key)))
 const lastY=Math.min(priceBottom,Math.max(top,y(marked.close))),priceColor=marked.close>=marked.open?'var(--fw-positive)':'var(--fw-negative)'
 rows.push(jsx('line',{x1:left,x2:right,y1:lastY,y2:lastY,stroke:priceColor,strokeDasharray:'2 3',strokeWidth:.6},'lastLine'),jsx('rect',{x:right+6,y:lastY-10,width:axisWidth-6,height:20,rx:2,fill:priceColor},'lastBox'),text('lastValue',fmt(marked.close),right+(axisWidth+6)/2,lastY+4,'#fff','middle'))
 let base=priceBottom+12
 if(vol){const volTop=base+18,volBottom=base+paneHeight-14,maxVolume=Math.max(1,...series.map(b=>b.volume??0)),scale=maxVolume>=1e8?1e8:maxVolume>=1e4?1e4:1,unit=(scale===1e8?'亿':scale===1e4?'万':'')+volumeUnit,vy=v=>volBottom-v/maxVolume*(volBottom-volTop),vfmt=v=>Number.isFinite(v)?(v/scale).toFixed(2):'—'
 rows.push(text('vol-label','VOL(5,10)  '+vfmt(current.volume)+' '+unit,left,base+8),...(w>=520?[text('vol-ma5','MA5 '+vfmt(shown.volume5[focus]),right*.33,base+8,colors[0]),text('vol-ma10','MA10 '+vfmt(shown.volume10[focus]),right*.62,base+8,colors[2])]:[]))
 if(paneHeight>=50){
 rows.push(jsx('line',{x1:left,x2:right,y1:volTop,y2:volTop,stroke:'var(--fw-grid)',strokeWidth:.7},'vol-grid-top'),jsx('line',{x1:left,x2:right,y1:volBottom,y2:volBottom,stroke:'var(--fw-grid)',strokeWidth:.7},'vol-grid'),text('vol-high',vfmt(maxVolume),w,volTop+4,undefined,'end'),text('vol-zero','0',w,volBottom+3,undefined,'end'))
 series.forEach((b,i)=>{if(Number.isFinite(b.volume))rows.push(jsx('rect',{x:x(i)-candleWidth/2,y:vy(b.volume),width:candleWidth,height:Math.max(0,volBottom-vy(b.volume)),fill:b.close>=b.open?'var(--fw-volume-up)':'var(--fw-volume-down)'},'volume-bar-'+i))})
 ;['volume5','volume10'].forEach((key,i)=>rows.push(jsx('path',{d:path(shown[key],vy),fill:'none',stroke:i?colors[2]:colors[0],strokeWidth:1},'volume-ma-'+key)))}
 base+=paneHeight}
 if(macd){const amplitude=Math.max(0,(paneHeight-32)/2),mid=base+18+amplitude,magnitude=Math.max(.0001,...shown.macd.flatMap(v=>[Math.abs(v.dif),Math.abs(v.dea),Math.abs(v.histogram)])),my=v=>mid-v/magnitude*amplitude
 const active=shown.macd[focus],detailed=w>=430,offset=detailed?112:0
 if(detailed)rows.push(text('macd-label','MACD(12,26,9)',left,base+8))
 rows.push(text('histogram-label','MACD '+fmt(active.histogram),offset,base+8,active.histogram>=0?'var(--fw-positive)':'var(--fw-negative)'))
 if(w-offset>=296)rows.push(text('dif-label','DIF '+fmt(active.dif),offset+(w-offset)*.37,base+8,colors[0]),text('dea-label','DEA '+fmt(active.dea),offset+(w-offset)*.69,base+8,colors[2]))
 if(paneHeight>=50){
 for(const v of amplitude>=16?[-magnitude,0,magnitude]:[0])rows.push(jsx('line',{x1:left,x2:right,y1:my(v),y2:my(v),stroke:'var(--fw-grid)',strokeWidth:.7},'macd-grid'+v),text('macd-axis'+v,fmt(v),w,my(v)+4,undefined,'end'))
 shown.macd.forEach((v,i)=>rows.push(jsx('rect',{x:x(i)-candleWidth/2,y:Math.min(mid,my(v.histogram)),width:candleWidth,height:Math.max(.5,Math.abs(my(v.histogram)-mid)),fill:v.histogram>=0?'var(--fw-positive)':'var(--fw-negative)'},'macd'+i)))
 ;['dif','dea'].forEach((key,i)=>rows.push(jsx('path',{d:path(shown.macd.map(v=>v[key]),my),fill:'none',stroke:i?colors[2]:colors[0],strokeWidth:1},key)))}}
 // Resolve a selected date against each new price response, never the
 // previous array index or stale OHLC values.
 react.useLayoutEffect(()=>{if(selected&&index<0)onFocusBar?.(null)},[index,selected?.date])
 if(selected?.pinned)rows.push(jsx('circle',{'data-chart-close':current.close,cx:x(focus),cy:lastY,r:3.6,stroke:'var(--fw-card)',strokeWidth:1.25,fill:'var(--fw-accent)'},'pinned-price'))
 if(index>=0)rows.push(jsx('line',{x1:x(focus),x2:x(focus),y1:top,y2:h-24,stroke:'var(--fw-muted)',strokeDasharray:'3 3',strokeWidth:.7},'crosshair'),!selected?.pinned&&jsx('line',{x1:left,x2:right,y1:y(current.close),y2:y(current.close),stroke:'var(--fw-muted)',strokeDasharray:'3 3',strokeWidth:.7},'crosshair-horizontal'))
 const focusBar=(position,pinned=false)=>{
  const date=series[Math.max(0,Math.min(n-1,position))]?.date
  if(date&&(selected?.date!==date||selected?.pinned!==pinned))onFocusBar?.({date,pinned})
 }
 const release=()=>{pan.current=null;setPanning(false)}
 const reset=()=>{setView({count:initialCount??(period==='1m'?500:96),end:0});onFocusBar?.(null);release()}
 const maximum=Math.max(24,initialCount??0,Math.floor(size.width/(period==='1m'?1:4)))
 wheelHandler.current=e=>{
  if(root.current.closest('[data-research-node-id]')?.getAttribute('data-selected')!=='true')return
  e.preventDefault();e.stopPropagation();const r=root.current.getBoundingClientRect(),factor=e.deltaMode===1?16:e.deltaMode===2?r.height||size.height:1,dx=(e.deltaX||0)*factor,dy=(e.deltaY||0)*factor,horizontal=!e.ctrlKey&&(e.shiftKey||Math.abs(dx)>Math.abs(dy)),fraction=Math.min(1,Math.max(0,((Number.isFinite(e.clientX)?e.clientX:r.left+right/2)-r.left-left)/(right-left)))
  onFocusBar?.(null)
  setView(v=>{const current=Math.max(1,Math.min(v.count,grouped.length,maximum)),oldEnd=Math.min(v.end,Math.max(0,grouped.length-current))
   if(horizontal){const delta=e.shiftKey&&Math.abs(dy)>=Math.abs(dx)?dy:dx;return {count:current,end:Math.min(grouped.length-current,Math.max(0,oldEnd-Math.round(delta/(right-left)*current)))}}
   if(!dy)return v
   const next=Math.min(grouped.length,maximum,Math.max(Math.min(12,grouped.length),Math.round(current*Math.exp(Math.min(300,Math.max(-300,dy))*.0015))))
   return {count:next,end:Math.min(grouped.length-next,Math.max(0,Math.round(oldEnd+(current-next)*(1-fraction))))}
  })
 }
 const barAt=event=>Math.floor((event.clientX-root.current.getBoundingClientRect().left-left)/step)
 const pointerDown=e=>{
  if(e.button!==0||pan.current)return
  e.preventDefault()
  e.stopPropagation()
  pan.current={x:e.clientX,y:e.clientY,end:Math.min(view.end,grouped.length-count),pointerId:e.pointerId}
  e.currentTarget.setPointerCapture?.(e.pointerId)
  e.currentTarget.dataset.pointerFocus='true'
  e.currentTarget.querySelector('svg')?.focus({preventScroll:true})
 }
 const pointerMove=e=>{
  const gesture=pan.current
  if(!gesture){if(!selected?.pinned&&!e.buttons)focusBar(barAt(e));return}
  if(gesture.pointerId!==e.pointerId)return
  const delta=e.clientX-gesture.x
  if(!gesture.moved){
   if(Math.abs(delta)<4&&Math.abs(e.clientY-gesture.y)<4)return
   gesture.moved=true
   setPanning(true)
   onFocusBar?.(null)
  }
  const nextEnd=Math.min(grouped.length-count,Math.max(0,gesture.end+Math.round(delta/step)))
  setView(v=>v.end===nextEnd?v:{...v,end:nextEnd})
 }
 const pointerUp=e=>{
  const gesture=pan.current
  if(!gesture||gesture.pointerId!==e.pointerId)return
  if(!gesture.moved&&Math.abs(e.clientX-gesture.x)<4&&Math.abs(e.clientY-gesture.y)<4){
   const i=barAt(e)
   if(i>=0&&i<n){
    if(selected?.pinned&&i===index)onFocusBar?.(null)
    else focusBar(i,true)
   }
  }
  release()
  if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
 }
 const onKeyDown=e=>{
  delete root.current.dataset.pointerFocus
  const move=['ArrowLeft','ArrowRight','Home','End'].includes(e.key)
  if(!move&&!['Enter',' '].includes(e.key)&&!(e.key==='Escape'&&selected))return
  e.preventDefault()
  e.stopPropagation()
  if(move)focusBar(e.key==='Home'?0:e.key==='End'?n-1:focus+(e.key==='ArrowLeft'?-1:1),!!selected?.pinned)
  else if(e.key==='Escape'||selected?.pinned)onFocusBar?.(null)
  else focusBar(focus,true)
 }
 return jsxs('div',{ref:root,className:'ew-price-chart','data-financial-chart':'','data-from':series[0].date,'data-through':last.date,
  'data-bars':n,'data-chart-compact':compact||undefined,'data-chart-panning':panning||undefined,
  'data-chart-pinned':selected?.pinned?selected.date:undefined,
  onMouseLeave:()=>{if(!pan.current&&selected&&!selected.pinned)onFocusBar?.(null)},
  onDoubleClick:reset,onPointerDown:pointerDown,onPointerMove:pointerMove,onPointerUp:pointerUp,
  onPointerCancel:release,onLostPointerCapture:release,children:[
   jsx('svg',{width:'100%',height:'100%',viewBox:'0 0 '+w+' '+h,tabIndex:0,role:'img',
    'aria-keyshortcuts':'ArrowLeft ArrowRight Home End Enter Space Escape',
    'aria-description':workbenchText('单击选中日期，再次单击或按 Esc 取消'),
    'aria-label':[period==='1m'?'分时价格':'K线',indicators.includes('MA')&&'均线',vol&&'成交量',macd&&'MACD'].filter(Boolean).join('、')+'行情图，'+series[0].date+' 至 '+last.date+'；方向键查看，滚轮缩放，拖动浏览，双击复位',
    onKeyDown,onBlur:()=>{if(root.current)delete root.current.dataset.pointerFocus},children:[jsx('defs',{children:jsx('clipPath',{id:chartId,children:jsx('rect',{x:left,y:top,width:right-left,height:Math.max(1,priceBottom-top)})})},'price-clip'),...rows]}),legendRows>0&&jsx('div',{className:'ew-chart-legend','data-rows':legendRows,children:maKeys.map((key,i)=>jsxs('span',{style:{'--ma-color':colors[i]},children:[jsx('span',{children:key.toUpperCase()}),fmt(shown[key][focus])]},key))}),jsx(FinancialDataPulse,{marker:pulse})]})
}
export function financialWidgetDefinitions(){
 const start='/* EWORK_FINANCIAL_WIDGET_V1 */',end='/* EWORK_FINANCIAL_WIDGET_END */'
 const styles=['financial-widget.css','financial-close-drawdown.css','financial-fundamentals-comparisons.css','financial-fundamentals-reading.css','financial-document-panel.css','custom-component-library.css']
 const css=styles.map(file=>readFileSync(new URL(file,import.meta.url),'utf8'))
  .concat(financialEnterpriseCss(),financialOpenTerminalCss(),financialCandlestickSnapshotCss).join('\n')
 const fundamentalViews=[FinancialReleaseSummary,FinancialEarningsView,FinancialCashConversionView,FinancialDividendTimeline,FinancialFundamentalsPanel,FinancialDocumentPanel]
 const icons=Object.fromEntries(['watchlist','quote','indices','news','announcements','calendar','search','chevron','check','plus','close','remove','custom','rename','dots'].map(name=>[name,'data:image/svg+xml;base64,'+Buffer.from(readFileSync(new URL('../../build/'+(['plus','close','remove','rename'].includes(name)?'figma-workbench-icons/':'figma-component-library/')+name+'.svg',import.meta.url),'utf8')).toString('base64')]))
 const iconAliases={disclosure:'announcements',performance:'quote',cashflow:'indices',dividends:'calendar','research-reports':'news','financial-filings':'announcements'}
 const iconCss=Object.entries({...icons,...Object.fromEntries(Object.entries(iconAliases).map(([name,icon])=>[name,icons[icon]]))}).map(([name,url])=>'.ew-financial-icon[data-financial-icon='+name+']{mask-image:url("'+url+'");-webkit-mask-image:url("'+url+'")}').join('\n')
 const sourceContracts={historyCapabilities,financialCryptoSources,financialMainlandSources,financialNewsSources,financialCryptoCodes,financialBitfinexCodes,financialDocumentWidgets,financialFundamentalWidgets,componentLibraryCategories,componentLibraryMenuCategories}
 const definitions=start+'\nconst financialWidgetSinks=new Map(),financialLinkSinks=new Map();\n'+Object.entries(sourceContracts).map(([name,value])=>'const '+name+'='+JSON.stringify(value)+';').join('\n')+'\n'+[...Object.values(customLibrary),componentLibraryBuiltins,financialFundamentalSymbol,...fundamentalViews,financialWidgetSources,financialWidgetSourceId,financialMergeWidgetData,financialQuoteRange,financialTurnoverDisplay,financialPriceDigits,financialBarQuote,FinancialQuoteDetails,financialIndexCatalog,FinancialIndicesSettings,financialPopoverPosition,financialCanvasBounds,financialObserveTheme,financialMessage,FinancialEmptyState,financialWidgetDefaults,financialWidgetSpec,changeWatchlist,financialSelectedSymbol,financialLinkSourceId,financialCanLink,financialNewsQuery,synchronizeFinancialLinks,financialWidgetDimensions,financialIndicators,financialPeriodBars,financialCandlestickSnapshot,FinancialCandlestickSnapshot,FinancialLibraryIcon,FinancialLibrary,FinancialSymbolSearch,FinancialQuoteSelector,FinancialQuoteChoices,FinancialNewsSearch,financialOpenArticle,FinancialDataPulse,financialNewsTime,financialQuoteInfo,FinancialNewsItem,FinancialAnnouncementItem,FinancialConnectionPort,FinancialConnections,FinancialFuturesDirectory,validFuturesDirectory,FinancialFuturesPanel,financialIndexStudy,FinancialIndexComparison,closeDrawdown,confirmedDailyCloses,nextMainlandCloseCheck,FinancialClosePlot,FinancialCloseWindow,FinancialWidget,FinancialSparkline,FinancialPriceChart].map(fn=>fn.toString()).join('\n')+'\nif(typeof document!=="undefined"){let style=document.getElementById("ework-financial-widget-style");if(!style){style=document.createElement("style");style.id="ework-financial-widget-style";document.head.appendChild(style)}style.textContent='+JSON.stringify(css+'\n'+iconCss+'\n.ew-financial-widget{--fw-chevron:url(\"'+icons.chevron+'\")}')+';}\n'+end
 return {start,end,definitions}
}
export function patchFinancialWidgetClient(source){
 source=installResearchContainerChart(source)
 const {start,end,definitions}=financialWidgetDefinitions()
 if(source.includes(start)){const a=source.indexOf(start),b=source.indexOf(end,a);if(b<0)throw Error('Financial widget boundary missing');source=source.slice(0,a)+definitions+source.slice(b+end.length)}else{const a='function createResearchWorkspaceSession(storage, sessionId) {';if(source.split(a).length!==2)throw Error('Financial workspace missing');source=source.replace(a,definitions+'\n'+a)}
 source=source.replace(/createFinancialWidget\(widget\)\{[\s\S]*?\},\s*(?=createContainerDraft\(placement)/, '');
 source=source.replace(/if\(node\.containerSpec\?\.type==='financial-widget'\)return \([\s\S]*?\)\[node\.containerSpec\.widget\];/, "if(node.containerSpec?.type==='financial-widget')return financialWidgetDimensions(node.containerSpec);");
 const once=(a,b)=>{if(source.includes(b))return;if(source.split(a).length!==2)throw Error('Financial widget anchor missing: '+a.slice(0,100));source=source.replace(a,b)}
 const types=/const RESEARCH_CONTAINER_TYPES = (?:\/\* @__PURE__ \*\/ )?new Set\(\[[^\]]+\]/
 if(!source.match(types))throw Error('Financial container types missing');if(!source.match(types)[0].includes('"financial-widget"'))source=source.replace(types,s=>s.replace('new Set([','new Set(["financial-widget",'))
 once('if (value.type === "web") {','if(value.type==="financial-widget")return financialWidgetSpec(value);\nif (value.type === "web") {')
 once("if (spec.type === 'html') return researchHtmlText(spec.html) || spec.title;","if(spec.type==='financial-widget')return [spec.title,...spec.symbols.map(s=>s.name+' '+s.code)].join('\\n');\nif (spec.type === 'html') return researchHtmlText(spec.html) || spec.title;")
 const body='function ResearchContainerBody({ node, sessionId, visible, officePreview, onHtmlSize, preserveHeading = false }) {'
 const nativeBody="if(node.containerSpec.type==='financial-widget')return react_jsx_runtime.jsx(FinancialWidget,{node,sessionId,visible,surface:'research'});",snapshotBody="const candleSnapshot=financialCandlestickSnapshot(node.containerSpec);if(candleSnapshot)return react_jsx_runtime.jsx(FinancialCandlestickSnapshot,{model:candleSnapshot});"
 for(const registered of [nativeBody,nativeBody.replace(",surface:'research'",""),snapshotBody])source=source.replaceAll(registered+'\n','').replaceAll(registered,'');
 once(body,body+'\n'+nativeBody+'\n'+snapshotBody)
 // Other component patches share this anchor. Reconcile our registrations as
 // one block rather than appending them every time postinstall runs.
 source=source.replace(/financialWidgetSinks\.set\(sessionId,\(nodeId,expected,next\)=>\{[^\n]*\}\);\n/g,'').replace(/financialLinkSinks\.set\(sessionId,\(sourceId,targetId(?:,previousTargetId=null)?\)=>\{[\s\S]*?\n \}\);\n/g,'')
 once('const htmlFitStates = new Map();',`financialWidgetSinks.set(sessionId,(nodeId,expected,next)=>{if(!collaborationCanWrite())return false;const node=snapshot.artifacts.find(n=>n.id===nodeId),spec=financialWidgetSpec(next);if(node?.containerSpec?.type!=='financial-widget'||JSON.stringify(node.containerSpec)!==JSON.stringify(expected)||!spec||spec.widget!==node.containerSpec.widget)return false;const updated=snapshot.artifacts.map(n=>n.id===nodeId?{...n,containerSpec:spec}:n);return commitUpdate({artifacts:typeof synchronizeHomeWorkbenchStudies==='function'?synchronizeHomeWorkbenchStudies(updated,nodeId):updated},true)!==false;});\nfinancialLinkSinks.set(sessionId,(sourceId,targetId,previousTargetId=null)=>{
  if(!collaborationCanWrite())return false;
  const source=snapshot.artifacts.find(n=>n.id===sourceId),target=snapshot.artifacts.find(n=>n.id===targetId),previous=snapshot.artifacts.find(n=>n.id===previousTargetId);
  if(targetId!==null&&target?.containerSpec?.type!=='research-study'&&(!['quote','news','announcements',...financialFundamentalWidgets].includes(target?.containerSpec?.widget)||target.containerSpec.type!=='financial-widget'))return false;
  if(sourceId!==null&&(!source||targetId!==null&&(sourceId===targetId||!financialCanLink(source.containerSpec,target.containerSpec))))return false;
  if(previousTargetId!==null&&financialLinkSourceId(previous?.containerSpec)!==sourceId)return false;
  if(sourceId===null&&targetId===null)return false;
  const artifacts=snapshot.artifacts.map(n=>{
   const spec=n.containerSpec,detach=n.id===previousTargetId&&n.id!==targetId||sourceId===null&&n.id===targetId||targetId===null&&financialLinkSourceId(spec)===sourceId;
   if(!detach&&n.id!==targetId)return n;
   const next={...spec};if(detach){if(spec.type==='research-study'){delete next.linkedSourceId;next.security=null;}else if(spec.widget==='news'){next.query=financialNewsQuery(spec);delete next.linkedSourceId}else if(financialFundamentalWidgets.includes(spec.widget)){delete next.linkedSourceId;next.symbols=[];}else if(spec.widget==='announcements')delete next.linkedSourceId;else delete next.linkedWatchlistId;}else if(spec.type==='research-study'||['news','announcements',...financialFundamentalWidgets].includes(spec.widget))next.linkedSourceId=sourceId;else next.linkedWatchlistId=sourceId;
   return JSON.stringify(spec)===JSON.stringify(next)?n:{...n,containerSpec:next};
  });
  if(artifacts.every((n,i)=>n===snapshot.artifacts[i]))return true;
  return commitUpdate({artifacts},true)!==false;
 });\nconst htmlFitStates = new Map();`)
 const commitHeader=canvasCommitHeader(source)
 once(commitHeader,commitHeader+'\nif(patch.artifacts)patch={...patch,artifacts:synchronizeFinancialLinks(patch.artifacts)};')
 const graph='(0,react_jsx_runtime.jsx)(FinancialConnections,{rootRef,workspace,sessionId,snapshot,readOnly:sharedReadOnly';source=source.replaceAll(graph+'}),','').replaceAll(graph+",surface:'research'}),",'')
 once('(0,react_jsx_runtime.jsx)(ResearchCanvasDotGrid,{viewport,canvasSize:snapshot.canvasSize})',graph+",surface:'research'}),"+'(0,react_jsx_runtime.jsx)(ResearchCanvasDotGrid,{viewport,canvasSize:snapshot.canvasSize})')
 once('createContainerDraft(placement = null, draftKind = "container") {',`createFinancialWidget(widget){
 if(!collaborationCanWrite())return null;const spec=financialWidgetDefaults(widget);if(!spec)return null;
 const dimensions=financialWidgetDimensions(spec,true),id=createResearchCanvasArtifactId(),point=researchCanvasViewportPlacement(snapshot,'generated-container',0);if(!point)return null;
 const width=Math.min(dimensions.width,Math.max(240,(snapshot.canvasSize.availableWidth||snapshot.canvasSize.width||1000)-24));
 const node=canonicalResearchCanvasArtifactNode({id,messageId:id,kind:'generated-container',title:spec.title,excerpt:spec.title,containerPrompt:'固定金融组件',containerSpec:spec,generationStatus:'completed',generationLastSeq:0,refreshMinutes:0,sizeMode:'manual',...point,width,height:dimensions.height});if(!node)return null;
 const artifacts=boundedResearchCanvasArtifactNodes([...snapshot.artifacts,node]);if(!artifacts.some(n=>n.id===id))return null;commitUpdate({artifacts,selection:{selectedNodeIds:[id],orderedFileIds:[]}},true);return snapshot.artifacts.find(n=>n.id===id);
 },\ncreateContainerDraft(placement = null, draftKind = "container") {`)
 once('const isInteractiveTarget = (target) => typeof target?.closest === "function" && (','const isInteractiveTarget = (target) => typeof target?.closest === "function" && (target.closest("[data-financial-widget]") !== null || ')
 once('function researchCanvasExportDescriptor(node, sessionId) {',"function researchCanvasExportDescriptor(node, sessionId) {\nif(node?.containerSpec?.type==='financial-widget')return {kind:'text',format:'txt',suggestedName:researchCanvasExportFileName(node.title,'txt'),content:JSON.stringify(node.containerSpec,null,2)+'\\n'};")
 once('function researchOptimalDimensions(node = {}, measured = null) {',"function researchOptimalDimensions(node = {}, measured = null) {\nif(node.containerSpec?.type==='financial-widget')return financialWidgetDimensions(node.containerSpec);")
 return source
}
