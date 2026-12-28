import {it,expect} from 'vitest'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {financialClientFixture} from './helpers/financial-widget-client-fixture.js'
const receipts=process.env.EWORK_VERIFY_SAVED_HOURS
// Use the unedited task and the persisted binding from the same signed client.
// No source response or component HTML is constructed in this test.
it.runIf(receipts)('shows the next local or Beijing check on the actual journal, including after a language change',async()=>{
 const {tasks,bindings}=JSON.parse(receipts)
 const read=path=>JSON.parse(readFileSync(path,'utf8'))
 const rows=read(bindings)
 let binding
 const f=await financialClientFixture({componentData:{setVisible:async()=>{},request:async(_session,args)=>args.action==='list'?[binding]:binding}},{refreshState:true})
 try{
  for(const [dir,time,zone,zh,en] of [[tasks[0],'08:00','local','本机时间','local time'],[tasks[1],'09:30','Asia/Shanghai','北京时间','Beijing time']]){
   const [task]=read(join(dir,'native.json'))
   binding=rows.find(row=>row.nodeId===task.canvasNodeId&&row.sessionId===task.parentSessionId)
   expect(binding.mapping.observedWorkbench.dailyCheck).toEqual({time,zone})
   const asTime=ms=>new Date(ms).toLocaleTimeString('en-GB',{hourCycle:'h23',hour:'2-digit',minute:'2-digit',...(zone==='local'?{}:{timeZone:zone})})
   expect(asTime(binding.nextRun)).toBe(time)
   const spec=JSON.parse(task.finalOutput)
   await f.act(async()=>{
    f.document.documentElement.dataset.odysseyLocale='zh'
    const node=f.workspace.createFinancialWidget('watchlist')
    f.workspace.setArtifacts([{...node,id:binding.nodeId,title:task.title,containerPrompt:task.prompt,containerSpec:spec}])
   })
   await f.event('click',f.host.querySelector('[data-workbench-more]'))
   await f.event('click',f.document.querySelector('[role=menu] [aria-label="组件设置"]'))
   const source=[...f.document.querySelectorAll('[role=menu][aria-label="组件设置"] [role=menuitem]')].find(el=>el.textContent.includes('数据源与自动更新'))
   await f.event('click',source)
   const panel=f.document.querySelector('.odyssey-data-settings')
   const label=()=>panel.querySelector('option[value="1440"]')?.textContent
   expect(label()).toBe('每天 '+time+' · '+zh)
   expect(panel.textContent).toContain('错过当天的时间')
   expect(panel.textContent).toContain('下次检查')
   await f.act(async()=>{f.document.documentElement.dataset.odysseyLocale='en';await new Promise(resolve=>setTimeout(resolve,10))})
   expect(label()).toBe('Daily '+time+' · '+en)
   expect(panel.textContent).toContain('Next check')
   expect(panel.querySelector('[data-ui-preserve]').textContent).toBe(task.title)
   await f.event('click',panel.querySelector('.odyssey-data-close'))
   expect(f.workspace.getSnapshot().artifacts[0].containerSpec.html).toBe(spec.html)
  }
 }finally{await f.dispose()}
},45000)
