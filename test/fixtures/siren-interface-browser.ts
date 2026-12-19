import { sampleLibrary } from './siren-library'
import { sampleViews } from './siren-interface'
import { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'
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
Object.assign(window,{
  async inspect(request:InterfaceRequest){
    const task=new AbortController()
    if(!input.begin(task))return
    try{return await ui.inspect(request,task.signal)}finally{input.end(task)}
  },
  land:(target:string)=>target==='knowledge'?knowledge():target==='scheduled'?tasksView.open():integrations.open(),
  state:()=>({violations,focus:document.activeElement?.id,hovered:send.matches(':hover'),
    text:guard.value,visible:!!document.querySelector('[data-siren-pointer]'),
    filter:document.querySelector<HTMLElement>('.st-center button[aria-selected=true]')?.dataset.filter})
})
