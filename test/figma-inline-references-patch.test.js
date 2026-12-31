import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {stripComposerWorkspaceBar} from '../scripts/lib/patch-figma-final-shell.mjs'
import {stripKnowledgeSharedResearch} from '../scripts/lib/knowledge-shared-research.mjs'
import { it } from 'vitest'
import {deleteInlineReferenceOccurrence,inlineReferenceArrowSelection,patchComposerCaretScroll,patchFigmaInlineReferences,selectedInlineReferenceOccurrenceId,useReferenceProjection} from '../scripts/lib/figma-inline-references-client.mjs'
import {patchResearchCreationProgress} from '../scripts/lib/research-creation-progress.mjs'
import {stripSpreadsheetClient} from '../scripts/lib/spreadsheet-client.mjs'
import {stripResearchBoardHeaderClient} from '../scripts/lib/research-board-header-client.mjs'
import {stripBrowserAppNative} from '../scripts/lib/browser-app-native.mjs'
import {stripConversationPermissionDefault} from '../scripts/lib/conversation-permission-default.mjs'
import {stripKnowledgeConversation} from '../scripts/lib/knowledge-client.mjs'
// Reproduce the install order by removing the later resident patches first.
// These three layers store exact function sources from the native Node loader.
const requireNative=createRequire(import.meta.url)
const {stripSessionFeedbackConversation}=requireNative('../scripts/lib/session-feedback-export.mjs')
const {stripResidentConversationClient}=requireNative('../scripts/lib/resident-conversation-client.mjs')
const {stripTurnModeConversation}=requireNative('../scripts/lib/turn-client-mode.mjs')
const resident = await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
const unwrapped=stripTurnModeConversation(stripResidentConversationClient(stripSessionFeedbackConversation(resident)))
const installed=stripKnowledgeSharedResearch(stripComposerWorkspaceBar(unwrapped))
const source = stripKnowledgeConversation(stripBrowserAppNative(stripResearchBoardHeaderClient(
  stripConversationPermissionDefault(stripSpreadsheetClient(installed))
)))
it('upgrades the installed InputBar scrolling once and rejects a partial caret patch',()=>{
 const installed=patchComposerCaretScroll(resident)
 assert.equal(patchComposerCaretScroll(installed),installed)
 const damaged=installed.replace('(rect.bottom - box.bottom) / scale + line','rect.bottom - box.bottom + line')
 assert.throws(()=>patchComposerCaretScroll(damaged),/caret scroll installation drifted/)
})
it('repairs the rc.7 research tag font in resident bundles and matches the fresh install',async()=>{
 const current=patchFigmaInlineReferences(source)
 const patch=await readFile('patches/@deepseek-ai+dsh-client-ui-conversation+0.1.0-rc.7.patch','utf8')
 const font=/font-family:DshChipCellLarge;src:url\(data:font\/ttf;base64,([^)]+)\)/
 const original=patch.match(font)?.[1]
 assert.ok(original&&original.length===828)
 assert.equal(current.match(font)?.[1],original)
 const truncated=original.replace('AgAHAAsAAwABBAk','AgAHAAsAwABBAk')
 assert.equal(truncated.length,827)
 const legacy=current.replace(original,truncated)
 assert.ok(patchFigmaInlineReferences(legacy)===current)
 assert.ok(patchFigmaInlineReferences(current)===current)
})
it('recovers the real resident orphan and keeps selection helpers inside InputBar through repeated creation passes',()=>{
 const marker='/* sherlock-inline-reference-interactions:v1 */'
 const runtime=marker+'\n'+[selectedInlineReferenceOccurrenceId,inlineReferenceArrowSelection,deleteInlineReferenceOccurrence].map(fn=>fn.toString()).join('\n')+'\n'
 const current=patchFigmaInlineReferences(source)
 for(const ending of ['return null\n','return null;\n'])assert.equal(patchFigmaInlineReferences(current.replace(runtime,runtime.replace(/return null;?\n/,ending))),current,'Node and Vite terminal ASI formatting represent the same installed helpers')
 assert.throws(()=>patchFigmaInlineReferences(current.replace(runtime,runtime.replace('const snapshot = keyboard.snapshot','const snapshot = keyboard.unverifiedSnapshot'))),/runtime anchor drifted/,'helper statement changes must not be hidden by formatting normalization')
 const native=current.replace(runtime,'')
 const legacy=native.replace(/^[\t ]*function InputBar\(\{/m,match=>runtime+match)
 const orphan=patchResearchCreationProgress(legacy)
 if(orphan.includes(marker))assert(orphan.indexOf(marker)<orphan.search(/^[\t ]*function InputBar\(/m),'an orphan retained by the creation pass still lies outside InputBar')
 const repaired=patchFigmaInlineReferences(orphan)
 const start=repaired.search(/^[\t ]*function InputBar\(/m),end=repaired.indexOf('\n\t\t//#endregion',start)
 assert(repaired.indexOf(runtime)>start&&repaired.indexOf(runtime)<end,'runtime ownership must share InputBar’s stable function body')
 for(const fn of [selectedInlineReferenceOccurrenceId,inlineReferenceArrowSelection,deleteInlineReferenceOccurrence])assert.equal(repaired.split('function '+fn.name+'(').length,2)
 assert.equal(patchFigmaInlineReferences(repaired),repaired)
 assert.equal(patchFigmaInlineReferences(patchResearchCreationProgress(repaired)),repaired)
 assert.throws(()=>patchFigmaInlineReferences(orphan.replace('const plainReferenceKey = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;','const plainReferenceKey = unknownPolicy;')),/anchor drifted/,'a partial or modified orphan must fail instead of silently blessing it')
})
it('upgrades the previous inline projection without rendering an additional backdrop caret', () => {
 const current=patchFigmaInlineReferences(source)
 const native='const visibleCaretOffset = null; /* Figma: the native textarea owns the only caret. */'
 const old='const visibleCaretOffset = !locked && !machineBusy && inputCaretOffset !== null ? Math.max(0, Math.min(inputCaretOffset, draft.length)) : null;'
 assert.equal(current.includes(native),true)
 assert.equal(patchFigmaInlineReferences(current.replace(native,old)),current)
 assert.equal(patchFigmaInlineReferences(current),current)
})
it('refreshes the projection hook in an already patched skill-width package without changing native handlers',()=>{
 const current=patchFigmaInlineReferences(source)
 const start=current.indexOf('\nfunction useReferenceProjection('),end=current.indexOf('\n}\n',start)+2
 assert(start>=0&&end>start)
 const previous='function useReferenceProjection() {\n  throw Error("previous packaged hook")\n}'
 const installed=current.slice(0,start+1)+previous+current.slice(end)
 const upgraded=patchFigmaInlineReferences(installed)
 assert.equal(upgraded.includes(previous),false,'an installed skill-width hook must receive the pending-font fix')
 assert.equal(upgraded,current)
 assert(upgraded.includes(useReferenceProjection.toString()))
 assert.equal(patchFigmaInlineReferences(upgraded),upgraded)
})
it('preserves business handlers, exact occurrence deletion and provisional cleanup', () => {
const patched=patchFigmaInlineReferences(source)
new Function(patched)
assert.equal(patchFigmaInlineReferences(patched),patched)
assert.throws(()=>patchFigmaInlineReferences(source.replace('/* sherlock-figma-inline-reference-v1 */', '').replace('const next = e.target.value;', 'const next = unexpectedValue;')),/anchor drifted/)
function namedFunction(name){const start=patched.indexOf('\t\tfunction '+name+'(');const end=patched.indexOf('\n\t\t}',start);assert(start>=0&&end>start);return patched.slice(start,end+5)}
const createDeletion=new Function('CHAT_FILE_REFERENCE_SOURCE','RESEARCH_FILE_REFERENCE_SOURCE','RESEARCH_ARTIFACT_REFERENCE_SOURCE',namedFunction('deleteResearchReferenceOccurrence')+'\n'+namedFunction('deleteProvisionalResearchReferenceOccurrence')+'\nreturn {deleteResearchReferenceOccurrence,deleteProvisionalResearchReferenceOccurrence}')
const delegates=createDeletion('chat','file','artifact')
const start=patched.indexOf('const removeFigmaReference = (occurrenceId, el) => {'),end=patched.indexOf('\n            const onKeyDown',start)
const createRemove=new Function('keyboard','provisionalResearchReferencesRef','publishProvisionalResearchReferences','setSelectedResearchOccurrenceId','restoreCaret','deleteInlineReferenceOccurrence','deleteProvisionalResearchReferenceOccurrence',patched.slice(start,end)+';return removeFigmaReference')
for(const provisional of [false,true]){
 const draft=provisional?'甲\uFFFC乙\uFFFC 尾':'甲\uFFFC乙\uFFFC尾'
 const calls=[]
 const keyboard={snapshot:{draft,occurrences:[{occurrenceId:1,offset:1,source:'file'},{occurrenceId:2,offset:3,source:'file'}]},setDraft(next,edit){calls.push(['set',next,edit]);this.snapshot.draft=next},track(next,caret){calls.push(['track',next,caret])}}
 const ref={current:new Map(provisional?[[2,{trailingSpace:true}],[99,{trailingSpace:false}]]:[])},input={focus(options){calls.push(['focus',options])}}
 const remove=createRemove(keyboard,ref,next=>{ref.current=next},id=>calls.push(['selected',id]),(el,caret)=>calls.push(['restore',el===input,caret]),deleteInlineReferenceOccurrence,delegates.deleteProvisionalResearchReferenceOccurrence)
 remove(2,input)
 assert.equal(keyboard.snapshot.draft,'甲\uFFFC乙尾')
 assert.deepEqual(calls[0],['set','甲\uFFFC乙尾',{start:3,end:provisional?5:4,insertedLength:0}])
 assert.deepEqual(calls.slice(1),[['selected',null],['restore',true,3],['track','甲\uFFFC乙尾',3],['focus',{preventScroll:true}]])
 if(provisional){assert.equal(ref.current.has(2),false);assert.equal(ref.current.has(99),true)}
}
// Subagent row composition retains InputBar but removes its generated indent.
const inputStart=patched.search(/^[\t ]*function InputBar\(/m),inputEnd=patched.indexOf('\n\t\t//#endregion',inputStart)
const actualInput=patched.slice(inputStart,inputEnd)
assert.match(actualInput,/onPaste,/) // Original structured-paste and copy/cut handlers remain installed.
assert.match(actualInput,/onCopyOrCut\(e, false\)/)
assert.match(actualInput,/keyboard\.moveReferenceOccurrence\(occurrenceId, targetOffset\)/)
assert.match(actualInput,/keyboard\.submit\(resolveSubmitMode/)
assert.match(actualInput,/children: figmaReferences.ready \? figmaReferences.projection.text \+ "\\n" : measurement/)
// The packaged tail already includes shell CSS for the remove button. Compare
// it exactly so the patch cannot introduce handlers outside InputBar.
assert.equal(patched.slice(inputEnd),source.slice(source.indexOf('\n\t\t//#endregion',source.search(/^[\t ]*function InputBar\(/m))))

})
