import {ipcRenderer} from 'electron'
import {sameFactoryListing} from '../../shared/app-factory-catalog'
import {isFactoryAppId, type FactoryAppId} from '../../shared/navigation-shortcuts'
import {sameChatSource, validChatPublication, validChatSession, type ChatAppCandidate, type ChatAppLink,
  type ChatAppPublication, type ChatAppSource} from '../../shared/chat-app-publication'
import {emptyFactoryBoard} from './board'
import {factoryCatalogChanged, getFactoryIconAssignments, getFactoryProfile, normalizeFactoryIcon, publishFactoryRelease,
  listFactoryApps, readFactoryReleaseListing, removeFactoryAppListing, saveFactoryAppListing, type FactoryAppListing} from './catalog'
import {describedFactoryIcon} from './described-icon'
import {displayFactoryIcon} from './display-icon'
import {factoryIconLibrary} from './icon-library'
import {factoryProjects as projects, type ProjectDraft} from './projects'
import {mountAppFactoryPreview} from './runtime'
import {openFactoryBundle, readFactoryPreviewLibrary} from './deployment'
import styles from './chat-publication.css?raw'

type Destination = {link:ChatAppLink; listing:FactoryAppListing; version:number}
type ReviewRequest = ChatAppPublication & {sessionId:string; owner:string}
const errorText=(error:unknown) => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'').slice(0,400)

async function destinations(owner:string,sessionId:string) {
  // Reconcile catalog commits interrupted between the atomic pointer change
  // and acknowledgement. A preview never produces a pending release.
  for (const link of await projects.chatLinks(owner,sessionId,true)) {
    const current = readFactoryReleaseListing(link.id,owner)
    if (current?.releaseId===link.versionId) await projects.confirmRelease(owner,link.id,link.versionId)
    else await projects.discardRelease(owner,link.id,link.versionId)
  }
  const entries:Destination[]=[]
  for (const link of await projects.chatLinks(owner,sessionId)) {
    const listing = readFactoryReleaseListing(link.id,owner)
    if (!listing?.releaseId) continue
    const release=await projects.release(owner,link.id,listing.releaseId)
    if(release) entries.push({listing,link,version:release.releaseNumber})
  }
  return entries
}

export function mountChatAppPublication(doc:Document, openApp:(id:FactoryAppId)=>void) {
  const win=doc.defaultView!
  let dismiss:(()=>void)|undefined
  let busy=false
  const style=doc.createElement('style')
  style.textContent=styles
  doc.head.append(style)
  function show({sessionId,owner,sources,intent,targetName,addToPanel}:ReviewRequest) {
    if (busy || !owner || owner!==getFactoryProfile() || !validChatSession(sessionId)) return
    dismiss?.()
    const english = doc.documentElement.dataset.odysseyLocale==='en'
    const t=(zh:string,en:string)=>english?en:zh
    const dialog=doc.createElement('dialog')
    dialog.dataset.chatPublication=''
    dialog.setAttribute('aria-label',t('发布为应用','Publish as app'))
    dialog.innerHTML=`
      <header><h2>${t('发布为应用','Publish as app')}</h2><button type="button" class="cp-close" aria-label="${t('关闭','Close')}"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m3 3 10 10M13 3 3 13"/></svg></button></header>
      <div class="cp-main">
        <section class="cp-preview"><div class="cp-toolbar"><strong>${t('预览','Preview')}</strong><select name="source" aria-label="${t('应用来源','App source')}"></select></div>
          <div class="cp-content"><div class="cp-frame"></div><div class="cp-loading" role="status"></div></div></section>
        <form><div class="cp-fields">
          <label class="cp-destination">${t('发布目标','Destination')}<select name="target"></select></label>
          <div class="cp-identity"><i></i><label>${t('应用名称','App name')}<input name="name" required maxlength="128" autocomplete="off"></label></div>
          <label>${t('应用说明','Description')}<textarea name="description" rows="3" required maxlength="4096"></textarea></label>
          <div class="cp-icon-choice"><strong>${t('应用图标','App icon')}</strong><div class="cp-icons" role="group" aria-label="${t('选择图标','Choose icon')}"></div></div>
          <label class="cp-panel"><input type="checkbox" name="rightPanel">${t('添加到右侧「＋」菜单','Add to the right panel’s + menu')}</label>
          <p class="cp-hint"></p></div>
          <p class="cp-error" role="alert" hidden></p>
          <footer><button type="button" class="cp-cancel">${t('取消','Cancel')}</button><button type="submit" disabled>${t('发布到我的应用','Publish to My Apps')}</button></footer>
        </form>
      </div>`
    const pick=<T extends HTMLElement=HTMLElement>(selector:string)=>dialog.querySelector<T>(selector)!
    const selector=pick<HTMLSelectElement>('select[name=source]'), target=pick<HTMLSelectElement>('select[name=target]')
    const name=pick<HTMLInputElement>('input[name=name]'), description=pick<HTMLTextAreaElement>('textarea')
    const rightPanel=pick<HTMLInputElement>('input[name=rightPanel]')
    const avatar=pick('i'), icons=pick('.cp-icons'), hint=pick('.cp-hint'), frameHost=pick('.cp-frame')
    const form=pick<HTMLFormElement>('form'), submit=pick<HTMLButtonElement>('button[type=submit]')
    const status=pick('.cp-loading'), error=pick('.cp-error')
    const cancel=pick<HTMLButtonElement>('.cp-cancel'), closeButton=pick<HTMLButtonElement>('.cp-close')
    const newId=()=>'factory-app-'+win.crypto.randomUUID() as FactoryAppId
    let entries:Destination[]=[]
    const options=[...sources]
    let preview:ReturnType<typeof mountAppFactoryPreview>|undefined
    let previewId:string|undefined, candidate:ChatAppCandidate|undefined, icon=''
    let destination:Destination|undefined, closed=false, finished=false
    let committed:{id:FactoryAppId;versionId:string}|undefined
    const current=()=>!closed && getFactoryProfile()===owner
    const releasePreview=()=>{
      preview?.dispose()
      preview=undefined
      if(previewId) void ipcRenderer.invoke('app-factory:chat-cancel',previewId).catch(()=>{})
      previewId=undefined
    }
    const profileChanged=()=>{if(!current())close()}
    const progress=(_event:unknown,id:string,text:string)=>{if(id===previewId && !candidate)status.textContent=text}
    const close=()=>{
      if(closed)return
      closed=true
      releasePreview()
      ipcRenderer.removeListener('app-factory:chat-progress',progress)
      win.removeEventListener(factoryCatalogChanged,profileChanged)
      doc.removeEventListener('sherlock:history-session-selected',close)
      doc.removeEventListener('sherlock:workspace-surface-change',close)
      if(dialog.open)dialog.close()
      dialog.remove()
      if(dismiss===close)dismiss=undefined
    }
    dismiss=close
    ipcRenderer.on('app-factory:chat-progress',progress)
    win.addEventListener(factoryCatalogChanged,profileChanged)
    doc.addEventListener('sherlock:history-session-selected',close)
    doc.addEventListener('sherlock:workspace-surface-change',close)
    dialog.addEventListener('cancel',event=>{event.preventDefault(); if(!busy)close()})
    cancel.onclick=closeButton.onclick=()=>{if(!busy)close()}
    doc.body.append(dialog)
    dialog.showModal()

    const setIcon=(value:string)=>{
      icon=value
      avatar.style.setProperty('--app-icon','url("'+displayFactoryIcon(value)+'")')
      for(const button of icons.querySelectorAll('button'))
        button.setAttribute('aria-pressed',String(button.value===value))
    }
    function confirmLabel() {
      submit.textContent=rightPanel.checked&&!rightPanel.disabled ? t('发布并添加到右侧','Publish and add to panel') :
        destination?t('发布新版本','Publish update'):t('发布到我的应用','Publish to My Apps')
    }
    rightPanel.onchange=confirmLabel
    function identity() {
      if(!candidate)return
      destination=entries.find(entry=>entry.listing.id===target.value)
      const details=destination?.listing??candidate
      name.value=details.name
      description.value=details.description
      name.readOnly=description.readOnly=!!destination
      pick('.cp-icon-choice').hidden=!!destination
      const installed=!!destination?.listing.rightPanel
      pick('.cp-panel').hidden=destination?.listing.listed===false
      rightPanel.checked=installed || ((intent==='panel-add' || addToPanel===true) && !pick('.cp-panel').hidden)
      rightPanel.disabled=installed
      confirmLabel()
      if(destination) {
        setIcon(destination.listing.icon)
        const n=destination.version
        hint.textContent=t('将从 v'+n+' 更新为 v'+(n+1)+'，保留应用入口和已保存的数据。'+
          (destination.listing.listed?'':'此应用将保持下架。'),
          'Update v'+n+' to v'+(n+1)+' and keep this app’s entry and saved data.'+
          (destination.listing.listed?'':' The app will stay unlisted.'))
      } else {
        const used=getFactoryIconAssignments().otherIcons
        const available=factoryIconLibrary.filter(item=>!used.has(item.icon))
        const choices=(available.length?available:factoryIconLibrary).slice(0,14)
        const suggested=describedFactoryIcon(name.value,used)
        if(suggested&&!choices.some(item=>item.icon===suggested))choices.unshift({icon:suggested,label:name.value})
        icons.replaceChildren()
        for(const item of choices.slice(0,14)) {
          const button=doc.createElement('button')
          button.type='button'
          button.value=item.icon
          button.title=item.label
          button.setAttribute('aria-label',item.label)
          button.style.setProperty('--app-icon','url("'+item.icon+'")')
          button.onclick=()=>setIcon(button.value)
          icons.append(button)
        }
        setIcon(suggested??choices[0]!.icon)
        hint.textContent=t('仅发布到本机「我的应用」。你可以回到这段对话继续修改，再发布新版本。',
          'Saved to My Apps on this device. Return to this chat to edit and publish updates.')
      }
    }
    function report(reason:unknown) {
      error.textContent=errorText(reason)
      error.hidden=false
    }
    async function prepare() {
      const input=options[selector.selectedIndex]
      if(!input || busy || !current())return
      releasePreview()
      candidate=undefined
      submit.disabled=target.disabled=true
      form.querySelector<HTMLElement>('.cp-fields')!.inert=true
      status.textContent=t('正在检查应用和依赖…','Checking the app and its dependencies…')
      status.hidden=false
      error.hidden=true
      const id=previewId=newId()
      try {
        const result:ChatAppCandidate=await ipcRenderer.invoke('app-factory:chat-prepare',owner,sessionId,id,input)
        if(!current() || previewId!==id)return
        status.textContent=t('正在打开预览…','Opening preview…')
        preview=mountAppFactoryPreview(frameHost,result.html,{initial:{},apply(){}},
          {owner,projectId:id,scope:'draft',open:openFactoryBundle},undefined,readFactoryPreviewLibrary)
        await preview.displayReady
        if(!current() || previewId!==id)return
        const problem=frameHost.querySelector('[role=alert]')
        if(problem)throw Error(problem.textContent||t('无法打开预览','Preview failed'))
        candidate=result
        const exact=entries.filter(entry=>sameChatSource(entry.link.source,result.source))
        const selected=intent==='new' ? undefined : exact.length===1 ? exact[0] :
          intent==='update' && entries.length===1 ? entries[0] : undefined
        target.value=selected?.listing.id??''
        status.hidden=true
        identity()
        pick('.cp-fields').inert=false
        submit.disabled=target.disabled=false
      } catch(reason) {
        if(current() && previewId===id) {
          status.textContent=t('暂时无法预览','Preview unavailable')
          report(reason)
        }
      }
    }

    async function manage() {
      const adding=intent==='panel-add', removing=intent==='panel-remove'
      const normalize=(value:string)=>value.normalize('NFKC').trim().toLowerCase()
      let choices=entries.map(entry=>entry.listing)
      if(targetName) {
        const matching=listFactoryApps().filter(app=>normalize(app.name)===normalize(targetName))
        for(const app of matching)if(!choices.some(item=>item.id===app.id)){
          const listing=readFactoryReleaseListing(app.id,owner)
          if(listing?.releaseId)choices.push(listing)
        }
        choices=choices.filter(app=>normalize(app.name)===normalize(targetName))
      }
      // New output in the same conversation may belong to another app.
      // Never publish or delete it just because the first result has a similar name.
      if(adding && !choices.length && (!targetName || sources.length))return false
      if(adding && !targetName && sources[0] && !entries.some(entry=>sameChatSource(entry.link.source,sources[0]!)))return false
      if(removing)choices=choices.filter(item=>item.rightPanel)
      const title=adding?t('添加到右侧「＋」菜单','Add to right panel'):removing?t('移除右侧入口','Remove from right panel'):t('删除应用','Delete app')
      pick('h2').textContent=title
      dialog.setAttribute('aria-label',title)
      dialog.dataset.done=''
      const section=doc.createElement('section'), notice=doc.createElement('p'), footer=doc.createElement('footer')
      section.dataset.chatManagement=intent
      const select=doc.createElement('select'), confirm=doc.createElement('button')
      select.setAttribute('aria-label',t('选择应用','Select app'))
      if(choices.length>1)select.add(new win.Option(t('请选择要操作的应用','Choose an app'),''))
      for(const app of choices) {
        const entry=entries.find(item=>item.listing.id===app.id)
        select.add(new win.Option(app.name+(entry?' · v'+entry.version:'')+(choices.filter(item=>item.name===app.name).length>1?' · '+app.id.slice(-6):''),app.id))
      }
      select.hidden=!choices.length
      confirm.dataset.chatConfirm=''
      confirm.className=adding||removing?'cp-primary':'cp-danger'
      confirm.type='button'
      footer.append(cancel,confirm)
      section.append(select,notice,error,footer)
      pick('.cp-main').replaceWith(section)
      let revision:number|undefined
      const selection=()=>choices.find(app=>app.id===select.value)
      const changed=async()=>{
        const selected=selection()
        confirm.disabled=true
        error.hidden=true
        revision=undefined
        if(!selected) {
          confirm.hidden=true
          notice.textContent=choices.length ? t('选定应用后再确认。','Select the app you want to manage.') :
            t('没有找到对应的应用。请回到发布它的对话，或用引号写出完整应用名。','No matching app. Use the original chat or quote the full app name.')
          return
        }
        const already=adding && selected.rightPanel && selected.listed
        confirm.hidden=!!already
        confirm.textContent=adding ? selected.listed ? t('确认添加','Add') : t('重新上架并添加','Relist and add') :
          removing ? t('确认移除','Remove') : t('永久删除','Delete permanently')
        notice.textContent=already?t('已在右侧「＋」菜单中，可以直接打开。','Already in the right panel’s + menu.') :
          adding?t('确认后，可从右侧「＋」菜单打开此应用，与「我的应用」共用版本和数据。','Open this app from the right panel’s + menu with the same version and data as My Apps.') :
          removing?t('仅移除右侧菜单入口。应用、版本和运行数据都会保留。','Only the right panel shortcut will be removed. The app, versions and data will be kept.') :
          t('将永久删除此应用的草稿、所有版本、专属附件、运行数据和全部入口。原对话和工作区源文件会保留。此操作无法撤销。','Permanently delete all drafts, releases, app attachments, saved data and shortcuts. Your chat and workspace files will remain. This cannot be undone.')
        if(intent==='delete') {
          const project=await projects.load(owner,selected.id)
          if(!current()||selection()!==selected)return
          if(!project)throw Error(t('未找到项目，请重新打开。','Reopen this chat to refresh the project.'))
          revision=project.revision
        }
        confirm.disabled=!!already
      }
      select.onchange=()=>void changed().catch(report)
      confirm.onclick=async()=>{
        const selected=selection()
        if(!selected || !current() || busy || confirm.disabled || confirm.hidden)return
        busy=true
        cancel.disabled=confirm.disabled=select.disabled=closeButton.disabled=true
        try {
          if(!sameFactoryListing(selected,readFactoryReleaseListing(selected.id,owner)))throw Error(t('应用已变化，请重新确认。','The app changed. Please review it again.'))
          if(intent==='delete') {
            if(revision===undefined)throw Error('请重新确认应用版本。')
            await projects.remove(owner,selected.id,revision)
            if(getFactoryProfile()===owner)removeFactoryAppListing(selected.id,owner)
          } else {
            saveFactoryAppListing({...selected,rightPanel:adding},adding || selected.listed,selected,owner)
          }
          close()
        } catch(reason) {
          report(reason)
          cancel.disabled=select.disabled=closeButton.disabled=false
        } finally {busy=false}
      }
      cancel.focus()
      await changed()
      return true
    }

    async function init() {
      status.textContent=t('正在读取发布记录…','Reading releases…')
      entries=await destinations(owner,sessionId)
      if(!current())return
      if((intent==='panel-add'||intent==='panel-remove'||intent==='delete') && await manage())return
      if(!current())return
      if(!options.length)for(const entry of entries) {
        if(!options.some(s=>sameChatSource(s,entry.link.source)))options.push(entry.link.source)
      }
      if(!options.length) options.push({kind:'file',value:'index.html'},{kind:'file',value:'package.json'})
      options.forEach((item,i)=>{
        const label=item.kind==='file' ? item.value : t('对话组件 ','Chat component ')+(i+1)
        selector.add(new win.Option(label,String(i)))
      })
      selector.disabled=options.length===1
      target.add(new win.Option(t('作为新应用发布','Publish as a new app'),''))
      for(const entry of entries)target.add(new win.Option(entry.listing.name+'  ·  v'+entry.version,entry.listing.id))
      pick('.cp-destination').hidden=!entries.length
      selector.onchange=()=>void prepare()
      target.onchange=identity
      await prepare()
    }
    form.onsubmit=async event=>{
      event.preventDefault()
      if(!current() || !candidate || !previewId || busy || finished || submit.disabled)return
      const expected=destination?.listing
      const normalized=normalizeFactoryIcon(icon,win)
      if(!normalized || !name.value.trim() || !description.value.trim()) {
        report(t('请补全应用名称、说明和图标。','Enter a name, description and icon.'))
        return
      }
      busy=true
      closeButton.disabled=cancel.disabled=submit.disabled=selector.disabled=true
      pick('.cp-fields').inert=true
      error.hidden=true
      const id=committed?.id??expected?.id??newId()
      const versionId=committed?.versionId??win.crypto.randomUUID()
      const details={name:name.value.trim(),description:description.value.trim(),icon:normalized}
      const listed=expected?.listed??true
      try {
        if(!committed) {
          const stored=expected && await projects.load(owner,id)
          if(expected&&!stored)throw Error(t('找不到原应用，请重新打开。','App no longer exists. Reopen the review.'))
          if(!current())return
          const project:ProjectDraft={...details,owner,id,board:stored?.board??emptyFactoryBoard(),html:candidate.html,
            updatedAt:Date.now(),revision:stored?.revision??0}
          await projects.stageRelease(project,project.revision,versionId,details,{previewId,chatSource:{sessionId,...candidate.source}})
          if(!current()) { await projects.discardRelease(owner,id,versionId); return }
          try {
            publishFactoryRelease({id,...details,releaseId:versionId,rightPanel:rightPanel.checked},listed,expected,owner)
          } catch(reason) {
            if (readFactoryReleaseListing(id,owner)?.releaseId!==versionId) {
              await projects.discardRelease(owner,id,versionId)
              throw reason
            }
          }
          committed={id,versionId}
        }
        await projects.confirmRelease(owner,id,versionId)
        if(!current())return
        finished=true
        releasePreview()
        const success=doc.createElement('section')
        success.dataset.chatSuccess=''
        const title=doc.createElement('h3'), text=doc.createElement('p'), footer=doc.createElement('footer')
        title.textContent=details.name+' · v'+((destination?.version??0)+1)+t(' 已发布',' published')
        text.textContent=listed && rightPanel.checked?t('可从右侧「＋」菜单及「我的应用」打开，回到原对话即可继续修改。','Available in the right panel’s + menu and My Apps. Continue editing in this chat.') : listed?t('已添加到「我的应用」，可以在原对话继续修改。','Available in My Apps. Continue editing in this chat.')
          :t('已保存新版本，应用保持下架。','The new version is saved and remains unlisted.')
        cancel.textContent=t('完成','Done')
        footer.append(cancel)
        if(listed) {
          const open=doc.createElement('button')
          open.className='cp-primary'
          open.textContent=t('打开应用','Open app')
          open.onclick=()=>{close();openApp(id)}
          footer.append(open)
        }
        success.append(avatar,title,text,footer)
        pick('.cp-main').replaceWith(success)
        dialog.dataset.done=''
        pick('h2').textContent=t('发布完成','Published')
        cancel.disabled=false
        cancel.focus()
      } catch(reason) {
        if(current()) {
          report(reason)
          submit.disabled=false
          selector.disabled=!!committed || options.length===1
          pick('.cp-fields').inert=!!committed
          if(committed)submit.textContent=t('重试确认','Retry confirmation')
        }
      } finally {
        busy=false
        closeButton.disabled=cancel.disabled=false
      }
    }
    void init().catch(report)
  }
  const receive=(_event:unknown,req:ReviewRequest)=>{
    if(!req)return
    const {owner,sessionId,...publication}=req
    if(validChatPublication(publication))show({owner,sessionId,...publication})
  }
  ipcRenderer.on('app-factory:chat-review',receive)
  return {
    publish(sessionId:string,source:ChatAppSource) {
      const owner=getFactoryProfile()
      if(!owner||!validChatSession(sessionId))return
      show({owner,sessionId,intent:'publish',sources:[source]})
    },
    dispose() {dismiss?.();style.remove();ipcRenderer.removeListener('app-factory:chat-review',receive)}
  }
}
