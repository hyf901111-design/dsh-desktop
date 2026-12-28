import { renderExploreQuota } from '../../src/preload/explore-quota'
import { showSidebarSessionSearch } from '../../src/preload/sidebar-session-search'
import { mountWorkspaceAppWelcome } from '../../src/preload/workspace-welcome'
import { sampleLibrary } from './siren-library'
import { sampleViews } from './siren-interface'
import { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'
import { runClientControl } from '../../src/preload/command-navigation'
import { commandInterface } from '../../src/preload/command-interface'
import { watchCommandInput } from '../../src/preload/command-pointer'
import type { InterfaceRequest } from '../../src/shared/command-interface'

document.body.innerHTML='<main class="pI_x6G_centerCol" style="width:890px;height:750px"></main>'+
  '<aside style="position:fixed;right:10px;top:20px" data-dsh-sidebar-root data-dsh-sidebar-wide="true">'+
  '<button data-sidebar-session-view aria-pressed="false">分组</button>'+
  '<textarea id="draft">保留原稿</textarea><button id="send">发送</button></aside>'
const host=new WorkspaceSurfaceHost(document)
const {tasksView,integrations,violations}=sampleViews(document,host)
const knowledge=sampleLibrary(host)
const ui=commandInterface(document,host)
const input=watchCommandInput(document,ui.invalidate)
const guard=document.querySelector<HTMLTextAreaElement>('#draft')!
const send=document.getElementById('send')!
guard.focus()
send.onclick=()=>violations.push('sent')
function directory(surface:string){
  const task=new AbortController()
  if(!input.begin(task))throw Error('busy')
  const rows=Array.from({length:57},(_,i)=>({
    area:'workspaces' as const,key:'r'+i,title:i===1||i===3?'秋季项目':'海港'+(i+1),
    snippet:'hidden-search-body',time:200000-i
  }))
  try{
    if(surface==='session-search'){
      showSidebarSessionSearch(document,{results:()=>rows,subscribe:()=>()=>{},open:async()=>{violations.push('opened')}})
    }else{
      const welcome=mountWorkspaceAppWelcome(document,host,{create:async()=>{violations.push('created')},flush:async()=>{}})
      window.addEventListener('sherlock:workspace-app-projects-request',(event:any)=>{
        window.dispatchEvent(new CustomEvent('sherlock:workspace-app-projects-reply',{detail:{requestId:event.detail.requestId,loading:false,
          projects:rows.map(r=>({id:r.key,title:r.title,updatedAt:r.time,workspace:'未公开目录'}))}}))
      })
      welcome.open('presentation')
      document.querySelector<HTMLButtonElement>('[data-workspace-app-recent]')!.click()
    }
  }finally{input.end(task)}
}
Object.assign(window,{
  meters(phase:'delayed'|'hidden'|'paused'|'ready'|'english'){
    let dialog=document.querySelector<HTMLDialogElement>('dialog[data-explore-menu]')
    if(!dialog){
      dialog=document.createElement('dialog')
      dialog.setAttribute('data-explore-menu','')
      dialog.innerHTML='<div class="odyssey-explore-tabs"><button id="odyssey-explore-usage-tab" aria-selected="true">管理用量</button></div>'+
        '<div id="odyssey-explore-usage" role="tabpanel"><div class="odyssey-explore-quota-details"></div></div>'
      document.body.append(dialog)
      dialog.open=true
    }
    document.querySelector<HTMLElement>('#odyssey-explore-usage')!.inert=phase==='hidden'
    const details=dialog.querySelector<HTMLElement>('.odyssey-explore-quota-details')!
    const fill=()=>renderExploreQuota(details,{paused:phase==='paused',fiveHour:{limit:2000000,remaining:947601,resetAt:null},
      week:{limit:1000,remaining:999,resetAt:Math.ceil(Date.now()/1000)+7260}},'loading',phase==='english')
    if(phase==='delayed'){
      renderExploreQuota(details,undefined,'loading',false)
      window.setTimeout(fill,165)
    }else fill()
  },
  listen: ui.references,
  async route(action: Extract<Parameters<typeof runClientControl>[1], {kind:'knowledge'|'plugin'}>){
    const task=new AbortController()
    if(!input.begin(task))return
    try{
      return await runClientControl(document,action,task.signal,async (app,page)=>{
        if(app==='knowledge')knowledge()
        else if(app==='plugin')await integrations.open(page)
        else throw Error('Unsupported route')
      })
    }finally{input.end(task)}
  },
  async activate(action: Parameters<typeof ui.control>[0]){
    const task=new AbortController()
    if(!input.begin(task))return
    try{return await ui.control(action,task.signal)}finally{input.end(task)}
  },
  async inspect(request:InterfaceRequest){
    const task=new AbortController()
    if(!input.begin(task))return
    try{return await ui.inspect(request,task.signal)}finally{input.end(task)}
  },
  land:(target:string)=>target==='projects'||target==='session-search'?directory(target):target==='knowledge'?knowledge():target==='scheduled'?tasksView.open():integrations.open(),
  state:()=>({violations,focus:document.activeElement?.id,hovered:send.matches(':hover'),
    text:guard.value,visible:!!document.querySelector('[data-siren-pointer]'),
    filter:document.querySelector<HTMLElement>('.st-center button[aria-selected=true]')?.dataset.filter})
})
