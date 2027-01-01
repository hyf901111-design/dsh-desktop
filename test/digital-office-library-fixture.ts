export const shell = `<!doctype html><html data-odyssey-theme="dark"><head><style>
html {color-scheme:dark;font:14px -apple-system,sans-serif}
html[data-odyssey-theme="light"] {color-scheme:light}
body {margin:0;background:light-dark(#eee,#262626)}
main {width:calc(100vw - 340px);height:750px;display:flex;position:relative}
header {height:48px;display:flex;align-items:center}
aside {width:340px;position:fixed;right:0;top:0}
aside section {display:flex;height:798px}
</style></head><body data-app-factory-chat-session="session-00000000-0000-0000-0000-000000000001">
<header></header><main></main>
<aside id="odyssey-right-workspace-panel"><section data-research-conversation-panel data-research-active="true"></section></aside>
</body></html>`
export const boot = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { mountLibraryCatalog } from './src/preload/app-factory/library-catalog'
import { installKnowledgeSidebar } from './scripts/lib/knowledge-client.mjs'
window.dshDesktop = { knowledgeFilePreview(){} }
const service = {
  registerTab(){return ()=>{}}, getSnapshot(){return {sessionId:document.body.dataset.appFactoryChatSession}},
  openTab(tab,scope){window.opened = {tab,scope}}, activateTab(id){window.selected=id},
  setPanelState(state){window.revealed=state.open}
}
installKnowledgeSidebar({service})
window.addEventListener('sherlock:knowledge-open', event => window.management=event.detail.section)
window.attach=pages=>{window.office=mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
},window.theater,(node,active)=>mountLibraryCatalog(node, active, {
    received: window.loadCatalog,
    receipts: window.loadReceipts,
    withdraw: window.withdrawShare,
    add: file => window.addShare(file.name, file.size),
    publish: window.publishShare,
  }))}
`
