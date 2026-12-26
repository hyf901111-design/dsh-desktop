import {execFileSync} from 'node:child_process'
import {expect,it} from 'vitest'

it('constructs a workbench preview inside the shipped client closure rather than the source-module import closure',()=>{
 // A plain Node child preserves production function.toString() serialization;
 // Vitest's transformed imports would otherwise introduce its own SSR bindings.
 const result=execFileSync(process.execPath,['--input-type=module','-e',String.raw`
  import {readFile} from 'node:fs/promises';
  import {runInNewContext} from 'node:vm';
  import {Window} from 'happy-dom';
  import {componentTypographyPatch,patchLegacyDashboardPreview} from './scripts/lib/patch-research-board-client.mjs';
  import {MAX_RESEARCH_HTML_BYTES,parseResearchHtmlArtifact} from './packages/dsh-research-task-runtime/html-artifact.js';
  const shipped=process.env.EWORK_VERIFY_PREVIEW_CLIENT;
  const raw=await readFile(shipped||'node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8');
  const source=shipped?raw:patchLegacyDashboardPreview(componentTypographyPatch(raw));
  if(!shipped&&patchLegacyDashboardPreview(source)!==source)throw Error('Preview patch changed a second time');
  let module;
  const window=new Window({url:'http://127.0.0.1/'});
  window.__ModuleLoader__={load:value=>{module=value}};
  const fallback=new Proxy(function(){},{get:()=>fallback,apply:()=>undefined,construct:()=>({})});
  if(!source.includes('exports.apply = apply;'))throw Error('Client export anchor missing');
  runInNewContext(source.replace('exports.apply = apply;','exports.__preview=buildResearchHtmlPreview;\nexports.apply = apply;'),{window,document:window.document,navigator:window.navigator,localStorage:window.localStorage,sessionStorage:window.sessionStorage,CustomEvent:window.CustomEvent,URL,AbortController,TextEncoder,TextDecoder,console,setTimeout,clearTimeout,queueMicrotask});
  const exports=module.factory(()=>fallback);
  for(const size of [301859,MAX_RESEARCH_HTML_BYTES,MAX_RESEARCH_HTML_BYTES+1]){
   const spec={version:1,type:'html',title:'产品明细',html:'<p>'+'x'.repeat(size-7)+'</p>'};
   if(Boolean(exports.parseResearchContainerSpec(spec))!==Boolean(parseResearchHtmlArtifact(spec)))throw Error('Client and runtime disagree at '+size+' bytes');
  }
  for(const workbench of [false,true]){
   const preview=exports.__preview('<p>完整业务内容</p>','依赖验收','dark',{workbench,notoFont:'runtime'});
   if(!preview.includes('完整业务内容'))throw Error('Original content missing');
   if(workbench&&(!preview.includes('function installWorkbenchStructureReading(')||!preview.includes('getScreenCTM')))throw Error('Reading guard missing');
  }
  // Optional, local provider receipts from the real workbench run. Exercise
  // the serialized table-reader dependencies that plain HTML cannot reach.
  const receipts=process.env.EWORK_VERIFY_WORKBENCH_RECEIPTS;
  if(receipts){
   for(const {file,index,reader} of JSON.parse(receipts)){
    const run=JSON.parse(await readFile(file,'utf8'));
    const card=run.cards[index];
    if(run.plan.dataMode==='simulated'||card?.status!=='completed')throw Error('Missing provider receipt '+file);
    const spec=typeof card.output==='string'?JSON.parse(card.output):card.output;
    const preview=exports.__preview(spec.html,spec.title,'light',{workbench:true,notoFont:'runtime'});
    if(!preview.includes('sherlock-template-data'))throw Error('Template data missing in '+file);
    const table=preview.includes('data-period-reader-style');
    if(table!==(reader!=='composition')||table&&preview.includes('dataset.datedReader')!==(reader==='dated'))
      throw Error('Wrong table reader in '+file);
    if(!table&&!preview.includes('data-reading-composition'))throw Error('Composition missing in '+file);
   }
  }
  for(const path of JSON.parse(process.env.EWORK_VERIFY_SAVED_ACTIONS||'[]')){
   const spec=JSON.parse(await readFile(path,'utf8'));
   if(!spec.html.includes('<div data-action-overview>'))throw Error('Missing old corporate action receipt');
   const preview=exports.__preview(spec.html,spec.title,'light',{workbench:true,notoFont:'runtime'});
   if(!preview.includes('data-action-overview-style')||!preview.includes('action-state-heading')||
     !preview.includes('data-action-events')||!preview.includes('data-action-item='))throw Error('Corporate action reader missing');
  }
  await window.happyDOM.abort();
  console.log('client closure preview passed');
 `],{encoding:'utf8',timeout:30000});
 expect(result).toContain('client closure preview passed')
})
