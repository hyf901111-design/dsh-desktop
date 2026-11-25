import type { WorkspaceSurfaceHost } from '../workspace-surface-host'
import { bindAppFactoryAgent, requestFactoryIcon } from './agent'
import { emptyFactoryBoard, describeFactoryBoard, mountFactoryBoard } from './board'
import { readFactoryDocument } from './attachments'
import { factoryPlusIcon, factoryCatalogChanged, getFactoryProfile, getFactoryApp, writeFactoryApp, unpublishFactoryApp, normalizeFactoryIcon } from './catalog'
import type { ManagedFactoryApp } from '../../shared/app-factory-projects'
import { isFactoryAppId } from '../../shared/navigation-shortcuts'
import { factoryProjects as projects, type ProjectDraft, type ProjectVersion } from './projects'
import { defaultFactoryIcon, showFactoryPublish } from './publish-dialog'
import { mountAppFactoryPreview } from './runtime'
import styles from './workspace.css?raw'

type EditorView = 'home' | 'board' | 'preview' | 'run'

export function mountAppFactory(doc: Document, host: WorkspaceSurfaceHost, filePath: (file: File) => string) {
  const win = doc.defaultView!
  const el = (tag: string, className = '', text = '') => {
    const node = doc.createElement(tag)
    node.className = className
    node.textContent = text
    return node
  }
  const style = el('style', '', styles)
  doc.head.append(style)
  const root = el('section', 'od-app-factory')
  root.setAttribute('aria-label', '应用工厂')
  const header = el('header', 'af-header'), content = el('div', 'af-content'), status = el('div', 'af-status')
  status.setAttribute('role', 'status')
  root.append(header, content, status)
  host.register('app-factory', root)
  let project: ProjectDraft | undefined
  let profile = getFactoryProfile()
  let view: EditorView = 'home'
  let epoch = 0
  let queue: Promise<void> = Promise.resolve()
  let storageQueue: Promise<void> = Promise.resolve()
  let pendingPreview: Promise<void> = Promise.resolve()
  let clearBoard: (() => void) | undefined
  let preview: ReturnType<typeof mountAppFactoryPreview> | undefined
  let dismiss: (() => void) | undefined
  const active = () => getFactoryProfile() === profile && !!profile && host.current()?.surface === 'app-factory'
  const current = (p: ProjectDraft) => active() && project === p
  function report(error: unknown) {
    if (host.current()?.surface === 'app-factory') status.textContent = error instanceof Error ? error.message : String(error)
  }
  function button(label: string, action: () => unknown, cls = '') {
    const b = doc.createElement('button')
    b.type = 'button'; b.className = cls; b.textContent = label
    b.onclick = () => { try { Promise.resolve(action()).catch(report) } catch (error) { report(error) } }
    return b
  }
  function blank(): ProjectDraft {
    if (!profile || profile !== getFactoryProfile()) throw Error('当前账户尚未就绪。')
    return {owner:profile, id:'factory-app-' + win.crypto.randomUUID(), name:'未命名原型', description:'', icon:defaultFactoryIcon(),
      board:emptyFactoryBoard(), html:'', revision:0, updatedAt:Date.now()}
  }
  // Capture the edit immediately. Serialize writes per window; each transaction also
  // compares revisions so a second window cannot overwrite a newer edit.
  function persist(p: ProjectDraft, label?: string, publish=false) {
    p.updatedAt = Date.now()
    const edit = {...p}
    const snapshot: ProjectVersion | undefined = label ? {...edit, versionId:win.crypto.randomUUID(), createdAt:p.updatedAt, label} : undefined
    const done = queue.then(async () => { p.revision = await projects.save(edit, p.revision, snapshot, publish); return snapshot })
    queue = done.then(()=>{},()=>{})
    return done
  }
  function closeDialog() { const hide = dismiss; dismiss = undefined; hide?.() }
  function clearWorkspace() {
    closeDialog()
    clearBoard?.(); clearBoard = undefined
    preview?.dispose(); preview = undefined
    header.replaceChildren(); content.replaceChildren(); status.textContent = ''
  }
  function dialog(title: string) {
    closeDialog()
    const layer = el('div','af-shade'), box = el('section','af-dialog')
    box.setAttribute('role','dialog'); box.setAttribute('aria-label', title); box.setAttribute('aria-modal','false')
    const previousInert=[header.inert,content.inert] as const
    header.inert=true;content.inert=true
    const row = el('div','af-dialog-title')
    const close = button('关闭',closeDialog)
    row.append(el('h2','',title),close); box.append(row); layer.append(box); root.append(layer)
    layer.onclick = e => {if (e.target === layer) closeDialog()}
    const before = doc.activeElement as HTMLElement | null
    const key = (e: KeyboardEvent) => { if(e.key==='Escape') {e.preventDefault();closeDialog()} }
    layer.addEventListener('keydown',key)
    dismiss = () => { layer.remove(); [header.inert,content.inert]=previousInert; if(before?.isConnected)before.focus() }
    close.focus()
    return box
  }
  function makeIcon(uri: string) {
    const icon=el('span','af-app-glyph')
    icon.setAttribute('aria-hidden','true')
    icon.style.maskImage='url("'+uri.replaceAll('"','%22')+'")'
    return icon
  }
  function plus() {
    const glyph=el('span','af-plus')
    glyph.setAttribute('aria-hidden','true')
    glyph.style.maskImage='url("'+factoryPlusIcon+'")'
    return glyph
  }
  function change(next: EditorView, p?: ProjectDraft) {
    epoch++; clearWorkspace(); project=p; view=next
    delete doc.body.dataset.appFactoryAppId
    if(next==='run' && p) doc.body.dataset.appFactoryAppId = p.id
    if(next==='run' && p) {
      const title = el('span','af-project-name',p.name)
      header.append(makeIcon(p.icon),title)
      const back=button('返回首页',returnHome,'af-home-return')
      header.append(button('应用管理',manage,'af-manage-link'),back)
    } else {
      const brand=button('应用工厂',()=>change('home'),'af-brand')
      brand.prepend(plus())
      header.append(brand)
      if(p) header.append(el('span','af-divider','›'), el('span','af-project-name',p.name))
    }
    if(next==='home'){
      header.append(button('应用管理',manage,'af-manage-link'))
      const welcome=el('div','af-welcome')
      const glyph=el('div','af-welcome-icon');glyph.append(plus());welcome.append(glyph,el('h1','','应用工厂'),el('p','','在右侧对话中描述你想做的应用，或先画一张原型。'))
      const actions=el('div','af-buttons')
      actions.append(button('新建原型',async()=>{const draft=blank();change('board',draft);await persist(draft)},'af-primary'),button('最近项目',recent))
      welcome.append(actions);content.append(welcome)
      return
    }
    if(!p) return
    if(next!=='run') {
      const tabs=el('div','af-tabs')
      for(const [key,label] of [['board','原型'],['preview','应用预览']] as const){
        const b=button(label,()=>change(key,p));b.setAttribute('aria-pressed',String(next===key));b.disabled=key==='preview'&&!p.html;tabs.append(b)
      }
      const tools=el('div','af-tools')
      const publish=button('发布应用',()=>publication(p),'af-primary');publish.disabled=!p.html
      tools.append(button('版本管理',()=>history(p)),publish)
      header.append(tabs,tools)
    }
    if(next==='board'){
      clearBoard=mountFactoryBoard(content,p.board,board=>{
        if(!current(p))return
        p.board=board; void persist(p).catch(e=>{if(current(p)) report(e)})
      },{filePath,readDocument:readFactoryDocument})
    } else if(p.html){
      const scope=next==='run'?'published':'draft', mark=epoch
      pendingPreview=storageQueue.then(async()=>{
        const initial=await projects.readData(p.owner,p.id,scope)
        if(mark!==epoch || !current(p))return
        preview=mountAppFactoryPreview(content,p.html,{initial,apply:change=>{
          const write=storageQueue.then(()=>projects.updateData(p.owner,p.id,scope,change))
          storageQueue=write.catch(e=>{if(current(p))report(e)})
        }})
      })
      void pendingPreview.catch(e=>{if(current(p))report(e)})
    }
  }
  async function recent() {
    const box=dialog('最近项目')
    if(!profile)throw Error('当前账户尚未就绪。')
    await queue
    const records=await projects.list(profile)
    if(!box.isConnected)return
    if(!records.length)box.append(el('p','','还没有项目。'))
    for(const r of records){
      const owner=profile
      const b=button(r.name,async()=>{
        const result=await projects.load(owner,r.id)
        if(box.isConnected && result && active())change(result.html?'preview':'board',result)
      },'af-list-row')
      b.append(el('small','',new Date(r.updatedAt).toLocaleString()));box.append(b)
    }
  }
  async function history(p: ProjectDraft) {
    const box=dialog('版本管理')
    box.append(button('保存当前版本',async()=>{await persist(p,'手动保存');if(current(p)&&box.isConnected)await history(p)}))
    await queue
    const versions=await projects.versions(p.owner,p.id)
    if(!box.isConnected)return
    if(!versions.length)box.append(el('p','','保存版本后，可以在这里恢复。'))
    for(const entry of versions){
      const b=button((entry.releaseNumber?'v'+entry.releaseNumber+'　':'')+entry.label,async()=>{
        const snapshot=await projects.version(p.owner,p.id,entry.versionId)
        if(!snapshot || !current(p)||!box.isConnected)return
        const confirm=dialog('恢复为草稿')
        confirm.append(el('p','','恢复此版本前会保存当前草稿。已发布的应用继续使用发布版本。'),
          button('恢复此版本',async()=>{
            await persist(p,'恢复前的草稿')
            if(!current(p)||!confirm.isConnected)return
            Object.assign(p,{name:snapshot.name,description:snapshot.description,icon:snapshot.icon,board:snapshot.board,html:snapshot.html})
            await persist(p,'已恢复的版本')
            if(current(p))change(p.html?'preview':'board',p)
          },'af-primary'))
      },'af-list-row')
      b.append(el('small','',new Date(entry.createdAt).toLocaleString()));box.append(b)
    }
  }
  async function manage() {
    const owner=profile
    const box=dialog('应用管理')
    box.classList.add('af-manager')
    if(!owner)throw Error('当前账户尚未就绪。')
    await queue
    const rows=await projects.managed(owner)
    if(!box.isConnected || !active() || profile!==owner)return
    if(!rows.length)box.append(el('p','','发布后的应用会出现在这里。'))
    for(const row of rows) {
      if(!isFactoryAppId(row.id))continue
      const manifest=getFactoryApp(row.id)
      const entry=el('article','af-managed-row')
      const summary=el('div','af-managed-name')
      summary.append(makeIcon(manifest?.icon??row.icon),el('strong','',manifest?.name??row.releasedName),
        el('small','',manifest?'已上架':'已下架'))
      const actions=el('div','af-buttons')
      if(manifest)actions.append(button('打开',()=>open(row.id)))
      actions.append(button('编辑',async()=>{
        const p=await projects.load(owner,row.id)
        if(p && box.isConnected && active())change(p.html?'preview':'board',p)
      }))
      if(manifest)actions.append(button('下架',()=>confirmManagement(row,owner,'unpublish')))
      else actions.append(button('重新上架',async()=>{
        const release=await projects.version(owner,row.id,row.releaseId)
        if(!release || !box.isConnected || !active() || profile!==owner)return
        writeFactoryApp({id:row.id,releaseId:row.releaseId,name:release.name,icon:release.icon,description:release.description})
        await manage()
      }))
      actions.append(button('删除',()=>confirmManagement(row,owner,'delete'),'af-destructive'))
      entry.append(summary,actions);box.append(entry)
    }
  }
  function confirmManagement(row:ManagedFactoryApp,owner:string,operation:'unpublish'|'delete') {
    const removing=operation==='delete'
    const box=dialog(removing?'删除应用':'下架应用')
    box.append(el('h3','',row.releasedName),el('p','',removing?
      '将永久删除这个应用的草稿、全部版本、专属附件和运行数据，同时移除所有快捷入口。':
      '应用将从首页和已固定的快捷入口移除。草稿、发布版本和运行数据会保留，可以重新上架。'))
    const actions=el('div','af-buttons')
    const submit=button(removing?'永久删除':'确认下架',async()=>{
      if(profile!==owner || !active())throw Error('当前账户已切换。')
      submit.disabled=true
      try {
        await queue; await storageQueue
        if(!box.isConnected || profile!==owner || !active())return
        if(removing) {
          const latest=await projects.load(owner,row.id)
          if(latest && latest.revision!==row.revision)throw Error('项目已更新，请重新打开应用管理后删除。')
          if(!box.isConnected || profile!==owner || !active())return
        }
        unpublishFactoryApp(row.id,owner)
        if(removing) {
          try { await projects.remove(owner,row.id,row.revision) }
          catch(error) { throw Error('应用已下架。'+(error instanceof Error ? error.message : String(error))) }
        }
        if(profile!==owner || !active())return
        if(project?.id===row.id && (removing||view==='run'))change('home')
        await manage()
      } catch(error) {submit.disabled=false;throw error}
    },removing?'af-destructive':'af-primary')
    actions.append(button('取消',manage),submit);box.append(actions)
  }
  function returnHome() {
    const home=doc.querySelector<HTMLElement>('[data-sidebar-home]')
    if(home)home.click()
    else doc.dispatchEvent(new win.Event('sherlock:app-factory-return-home'))
    host.close('app-factory')
  }
  function publication(p: ProjectDraft) {
    closeDialog()
    dismiss=showFactoryPublish(root,p,async details=>{
      if(!current(p)||!p.html)throw Error('请先打开可运行的应用预览。')
      const validIcon=normalizeFactoryIcon(details.icon)
      if(!validIcon)throw Error('请选择有效的应用图标。')
      Object.assign(p,{...details,icon:validIcon})
      const release=await persist(p,'发布 · '+p.name,true)
      if(!release || !current(p))throw Error('当前项目已切换。')
      writeFactoryApp({id:p.id,...details,icon:validIcon,releaseId:release.versionId})
      change('preview',p)
      const box=dialog('应用已发布')
      box.append(el('h3','',p.name),el('p','','应用已添加到首页输入框下方的应用栏，也可以加入顶栏和左侧快捷入口。'))
      const actions=el('div','af-buttons')
      actions.append(button('应用管理',manage),button('返回首页查看',returnHome),button('打开应用',()=>open(p.id),'af-primary'));box.append(actions)
    },async description=>{
      const svg=await requestFactoryIcon(doc,description)
      return svg
    })
  }
  async function open(appId?: string) {
    const mark=++epoch
    clearWorkspace(); project=undefined; view='home'; delete doc.body.dataset.appFactoryAppId
    profile=getFactoryProfile()
    host.open('app-factory',appId)
    doc.dispatchEvent(new win.CustomEvent('sherlock:app-factory-show-chat'))
    if(!appId){change('home');return}
    if(!profile || !isFactoryAppId(appId))throw Error('此应用无法打开。')
    const manifest=getFactoryApp(appId)
    if(!manifest?.releaseId)throw Error('未找到此应用的发布版本。')
    await queue
    const snapshot=await projects.version(profile,appId,manifest.releaseId)
    if(mark!==epoch || !active())return
    if(!snapshot)throw Error('此应用的发布版本无法读取。')
    change('run',{...snapshot,revision:0,updatedAt:snapshot.createdAt})
    if(snapshot.releaseNumber)header.querySelector('.af-home-return')?.before(el('small','af-version','v'+snapshot.releaseNumber))
  }
  const agent=bindAppFactoryAgent(doc,{
    getContext:()=>{
      if(!project||!active())return
      return {id:project.id,title:project.name,html:project.html,mode:view==='run'?'run':'author',
        description:view==='run'?project.description:[project.description,describeFactoryBoard(project.board)].filter(Boolean).join('\n')}
    },
    getBoard:()=>active() && view!=='run'?project?.board:undefined,
    onArtifact:async(id,artifact)=>{
      const p=project
      if(!p||p.id!==id||!current(p)||view==='run')throw Error('项目已切换。')
      const updated={...p, html:artifact.html, name:artifact.title?.trim() || p.name}
      if(artifact.iconSvg)updated.icon=normalizeFactoryIcon('data:image/svg+xml,'+encodeURIComponent(artifact.iconSvg))||p.icon
      const previous={html:p.html,name:p.name,icon:p.icon}
      Object.assign(p,{html:updated.html,name:updated.name,icon:updated.icon})
      try { await persist(p,'对话修改 · '+p.name) }
      catch(e){Object.assign(p,previous);throw e}
      if(current(p))change('preview',p)
    },
    observe:async()=>{await pendingPreview;return preview?.observe()},
    onControl:async(_id,action)=>{await pendingPreview;if(!preview)throw Error('请先打开应用预览。');return preview.control(action)}
  })
  const activate=(e:Event)=>{void open((e as CustomEvent).detail?.appId).catch(report)}
  const deactivate=()=>{if(host.current()?.surface!=='app-factory'){epoch++;clearWorkspace();project=undefined;view='home';delete doc.body.dataset.appFactoryAppId}}
  const identity=()=>{if(profile!==getFactoryProfile()){host.close('app-factory');profile=getFactoryProfile()}}
  win.addEventListener('odyssey:open-app-factory',activate)
  win.addEventListener(factoryCatalogChanged,identity)
  doc.addEventListener('sherlock:workspace-surface-change',deactivate)
  return {
    async prepare(sessionId:string,prompt:string){
      if(!active())throw Error('请先打开应用工厂。')
      if(!project){const p=blank();change('board',p);await persist(p);if(!current(p))throw Error('当前项目已切换。')}
      return agent.prepare(sessionId,prompt)
    },
    cancel:agent.cancel,
    dispose(){
      epoch++; clearWorkspace();agent.dispose();win.removeEventListener('odyssey:open-app-factory',activate)
      win.removeEventListener(factoryCatalogChanged,identity);doc.removeEventListener('sherlock:workspace-surface-change',deactivate)
      delete doc.body.dataset.appFactoryAppId;root.remove();style.remove()
    }
  }
}
