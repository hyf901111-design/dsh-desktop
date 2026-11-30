import { noteUiText as t } from '../../../packages/dsh-research-task-runtime/notes-locale.js'
import React, { useEffect, useRef, useState } from 'react'
import { SuggestionMenu as SuggestionMenuExtension } from '@blocknote/core/extensions'
import { useBlockNoteEditor, useExtensionState, type SuggestionMenuProps, type DefaultReactSuggestionItem } from '@blocknote/react'
import type { NotesBridge } from '../../shared/workspace-notes'
import type { NoteMenuEvent, NoteMenuItem, NoteMenuState } from '../../shared/notes-menu'
import { createInlineNoteMenu } from '../home-guide-note-menu'

export type NoteSlashItem = DefaultReactSuggestionItem & {key?:string;disabled?:boolean;children?:NoteSlashItem[]}
type OpenSubmenu={parentId:string;categoryId?:string;selectedIndex:number;keyboardActive:boolean}

/** The editor owns every action across both menu rendering paths. */
export function NativeSlashMenu(props: SuggestionMenuProps<NoteSlashItem> & {bridge:NotesBridge;sessionId:string;dark:boolean;inline?:boolean}) {
  const editor = useBlockNoteEditor(), state = useExtensionState(SuggestionMenuExtension)
  const menuId = useRef(crypto.randomUUID()), revision = useRef(0), current = useRef(props), latestRevision = useRef(0), wasShowing = useRef(false)
  const inlineMenu=useRef<ReturnType<typeof createInlineNoteMenu> | undefined>(undefined)
  const [submenu,setSubmenu]=useState<OpenSubmenu>(), sub=useRef(submenu), menuState=useRef(state)
  sub.current=submenu;menuState.current=state
  current.current = props
  const itemId = (item: NoteSlashItem, index:number) => `${(item as any).key || 'item'}-${index}`
  const find=(items:NoteSlashItem[]|undefined,id:string|undefined)=>items?.find((item,index)=>itemId(item,index)===id)
  const branch=(open:OpenSubmenu|undefined,items=current.current.items)=>{
    const parent=find(items,open?.parentId),category=find(parent?.children,open?.categoryId)
    return {parent,category}
  }
  useEffect(()=>{
    if(!props.inline)return
    const lifetime=new AbortController()
    inlineMenu.current=createInlineNoteMenu(document,{sessionId:props.sessionId,signal:lifetime.signal,current:()=>menuState.current?.show===true})
    return()=>{lifetime.abort();inlineMenu.current=undefined}
  },[props.inline,props.sessionId])
  useEffect(() => {
    const cancel = () => editor.getExtension(SuggestionMenuExtension)?.closeMenu()
    const select=(item:NoteSlashItem|undefined)=>{if(item&&!item.disabled&&!item.children){const ext=editor.getExtension(SuggestionMenuExtension);ext?.closeMenu();ext?.clearQuery();item.onItemClick()}}
    const back=(open:OpenSubmenu|undefined,parent:NoteSlashItem|undefined)=>{
      if(open?.categoryId&&parent?.children){setSubmenu({...open,categoryId:undefined,selectedIndex:Math.max(0,parent.children.findIndex((item,index)=>itemId(item,index)===open.categoryId))});return}
      setSubmenu(undefined)
    }
    const receive = (event:Event) => {
      const value = (event as CustomEvent<NoteMenuEvent>).detail
      if (value?.sessionId !== props.sessionId || value.menuId !== menuId.current) return
      if (value.action === 'cancel') { cancel(); return }
      if (value.revision !== latestRevision.current) return
      const open=sub.current,{parent,category}=branch(open)
      if(value.action==='back'){if(value.parentId===open?.parentId&&value.parentId)back(open,parent);else setSubmenu(undefined);return}
      if(value.parentId){
        if(open&&value.parentId===open.parentId){
          const child=find(parent?.children,value.itemId)
          if(value.action==='open'&&child?.children?.length)setSubmenu({...open,categoryId:value.itemId,selectedIndex:0,keyboardActive:false})
          else if(value.action==='select')select(child)
        }else if(value.action==='select'&&value.parentId===open?.categoryId)select(find(category?.children,value.itemId))
        return
      }
      const item = find(current.current.items,value.itemId)
      if(item?.children?.length){setSubmenu({parentId:value.itemId!,selectedIndex:0,keyboardActive:false});return}
      if(item&&!item.disabled)current.current.onItemClick?.(item)
    }
    const surface = (event:Event) => { if ((event as CustomEvent).detail?.surface !== 'notes') cancel() }
    const key=(event:KeyboardEvent)=>{
      if(!menuState.current?.show||event.isComposing)return
      const open=sub.current,{parent,category}=branch(open),root=current.current.items[current.current.selectedIndex??0],children=(category??parent)?.children
      if(open&&children?.length&&['ArrowDown','ArrowUp','Home','End','ArrowLeft','ArrowRight','Enter'].includes(event.key)){
        event.preventDefault();event.stopImmediatePropagation()
        if(event.key==='ArrowLeft'){back(open,parent);return}
        if(event.key==='Enter'||event.key==='ArrowRight'){
          const item=children[open.selectedIndex]
          if(item?.children?.length)setSubmenu({...open,categoryId:itemId(item,open.selectedIndex),selectedIndex:0,keyboardActive:true})
          else if(event.key==='Enter')select(item)
          return
        }
        const count=children.length,index=event.key==='Home'?0:event.key==='End'?count-1:!open.keyboardActive?(event.key==='ArrowDown'?0:count-1):(open.selectedIndex+(event.key==='ArrowDown'?1:-1)+count)%count
        setSubmenu({...open,selectedIndex:index,keyboardActive:true});return
      }
      if(!open&&root?.children?.length&&['Enter','ArrowRight'].includes(event.key)){
        event.preventDefault();event.stopImmediatePropagation();setSubmenu({parentId:itemId(root,current.current.items.indexOf(root)),selectedIndex:0,keyboardActive:true})
      }
    }
    document.addEventListener('keydown',key,true)
    document.addEventListener('sherlock:notes-menu-event',receive)
    document.addEventListener('sherlock:workspace-surface-change',surface)
    return () => {
      document.removeEventListener('keydown',key,true);document.removeEventListener('sherlock:notes-menu-event',receive);document.removeEventListener('sherlock:workspace-surface-change',surface)
      if(!props.inline)void props.bridge.request('menu-close',{sessionId:props.sessionId,menuId:menuId.current}).catch(()=>{})
    }
  },[editor,props.bridge,props.sessionId,props.inline])
  useEffect(()=>setSubmenu(undefined),[state?.query,state?.show])
  useEffect(() => {
    if (!state?.show) {
      if(wasShowing.current){
        if(inlineMenu.current)inlineMenu.current.close(menuId.current)
        else void props.bridge.request('menu-close',{sessionId:props.sessionId,menuId:menuId.current}).catch(()=>{})
        menuId.current=crypto.randomUUID();wasShowing.current=false
      }
      return
    }
    if (!state.referencePos || (!props.items.length && props.loadingState !== 'loaded')) return
    wasShowing.current=true
    const next = ++revision.current;latestRevision.current = next
    const {x,y,width,height} = state.referencePos
    const serialize=(item:NoteSlashItem,index:number):NoteMenuItem=>({id:itemId(item,index),title:item.title,subtext:item.subtext||'',group:item.group||'',badge:item.badge||'',icon:(item as any).iconKey||item.key||'paragraph',...(item.disabled?{disabled:true}:{}),...(item.children?.length?{children:item.children.map(serialize)}:{})})
    const items=props.items.map(serialize)
    const {parent,category}=branch(submenu,props.items)
    const validSubmenu=submenu&&(submenu.categoryId?category:parent)?.children?.[submenu.selectedIndex]?submenu:undefined
    const input:NoteMenuState={sessionId:props.sessionId,menuId:menuId.current,revision:next,dark:props.dark,locale:document.documentElement.dataset.odysseyLocale==='en'?'en':'zh',selectedIndex:props.selectedIndex,anchor:{x,y,width,height},items,submenu:validSubmenu}
    const cancel = () => {
      if(latestRevision.current === next) editor.getExtension(SuggestionMenuExtension)?.closeMenu()
    }
    if(inlineMenu.current){try{inlineMenu.current.sync(input)}catch{cancel()}}
    else void props.bridge.request('menu-sync',input).catch(cancel)
  },[submenu,props.items,props.selectedIndex,props.dark,props.loadingState,state?.referencePos,state?.show,props.bridge,props.sessionId,props.inline,editor])
  // The editor owns the active descendant and Arrow/Enter/IME handling.
  const {parent,category}=branch(submenu,props.items)
  return <div id="bn-suggestion-menu" className="en-native-menu-accessible" role="listbox" aria-label={t("笔记斜杠菜单")}>{props.items.map((item,index)=><div key={itemId(item,index)} id={`bn-suggestion-menu-item-${index}`} role="option" aria-selected={props.selectedIndex===index} aria-haspopup={item.children?'menu':undefined}>{item.title}</div>)}{submenu?<div role="listbox" aria-label={category?.title??t("组件库")}>{(category??parent)?.children?.map((item,index)=><div key={itemId(item,index)} role="option" aria-haspopup={item.children?'menu':undefined} aria-disabled={item.disabled} aria-selected={submenu.keyboardActive&&submenu.selectedIndex===index}>{item.title}</div>)}</div>:null}</div>
}
