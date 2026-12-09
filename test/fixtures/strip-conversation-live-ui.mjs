import {createRequire} from 'node:module'

// Use production Node bytes for strict function-toString installation records.
const require=createRequire(import.meta.url)
const {stripSessionFeedbackConversation}=require('../../scripts/lib/session-feedback-export.mjs')
const {patchResearchBoardCardLoading}=require('../../scripts/lib/research-board-card-loading.mjs')
const {stripConversationMaintenanceStatus}=require('../../scripts/lib/conversation-maintenance-status.mjs')
const {stripResidentConversationClient}=require('../../scripts/lib/resident-conversation-client.mjs')
const {stripTurnModeConversation}=require('../../scripts/lib/turn-client-mode.mjs')
const {stripConversationLiveActivity}=require('../../scripts/lib/conversation-live-activity.mjs')
const {stripComposerVoice}=require('../../scripts/lib/composer-voice.mjs')
const {stripMessageEditClient}=require('../../scripts/lib/message-edit.mjs')
const {stripBrowserAppNative}=require('../../scripts/lib/browser-app-native.mjs')
const {stripKnowledgeConversation}=require('../../scripts/lib/knowledge-client.mjs')
const {stripKnowledgeSharedResearch}=require('../../scripts/lib/knowledge-shared-research.mjs')
const {stripConversationPermissionDefault}=require('../../scripts/lib/conversation-permission-default.mjs')
const {stripResearchBoardHeaderClient}=require('../../scripts/lib/research-board-header-client.mjs')
import {stripComposerWorkspaceBar} from '../../scripts/lib/patch-figma-final-shell.mjs'
const {stripSpreadsheetClient}=require('../../scripts/lib/spreadsheet-client.mjs')

// These resident wrappers are outside the submission/progress and grid layers.
// Match patch-web-frontend-loading.mjs without weakening any inverse guard.
export const stripConversationLiveUi=source=>{
 const outer=[
  stripSessionFeedbackConversation,source=>patchResearchBoardCardLoading(source,true),stripConversationMaintenanceStatus,
  stripResidentConversationClient,stripTurnModeConversation,stripComposerWorkspaceBar,stripKnowledgeSharedResearch,stripSpreadsheetClient,
 ].reduce((bundle,strip)=>strip(bundle),source)
 const workspace=stripKnowledgeConversation(stripBrowserAppNative(stripResearchBoardHeaderClient(stripConversationPermissionDefault(outer))))
 return stripComposerVoice(stripConversationLiveActivity(stripMessageEditClient(workspace)))
}
