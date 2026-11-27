import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
// Rebuild the affected native serializers in memory. Never write resident SDK
// files, and preserve strict production strip order and exact Node function bytes.
export function workbenchPreviewProductionSource(){
 const source=readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const script=`
  import {readFileSync} from 'node:fs'
  import {createRequire} from 'node:module'
  import {stripConversationGridOverlays} from './test/fixtures/strip-conversation-transient-ui.mjs'
  const require=createRequire(import.meta.url)
  const grid=require('./scripts/lib/research-grid-workbench.mjs')
  let source=stripConversationGridOverlays(readFileSync(0,'utf8'))
  source=require('./scripts/lib/home-guide-presentation-native.mjs').stripHomeGuidePresentationNative(source)
  source=require('./scripts/lib/home-guide-native.mjs').stripHomeGuideNative(source)
  source=grid.restoreResearchGridWorkbench(source)
  source=require('./scripts/lib/canvas-draft-templates.mjs').patchCanvasDraftTemplates(source)
  source=require('./scripts/lib/component-data-refresh.mjs').patchComponentDataRefresh(source)
  source=require('./scripts/lib/financial-widget-client.mjs').patchFinancialWidgetClient(source)
  source=require('./scripts/lib/calendar-tool-client.mjs').patchCalendarToolClient(source)
  source=grid.patchResearchGridWorkbench(source)
  source=require('./scripts/lib/home-guide-native.mjs').patchHomeGuideNative(source)
  source=require('./scripts/lib/home-guide-presentation-native.mjs').patchHomeGuidePresentationNative(source)
  source=require('./scripts/lib/home-workbench-client.mjs').patchHomeWorkbenchClient(source)
  source=require('./scripts/lib/home-guide-workbench-native.mjs').patchHomeGuideWorkbenchNative(source)
  source=require('./scripts/lib/board-tabs-client.mjs').patchBoardTabsClient(source)
  process.stdout.write(source)`
 return execFileSync(process.execPath,['--input-type=module','-e',script],{input:source,encoding:'utf8',maxBuffer:64*1024*1024})
}
