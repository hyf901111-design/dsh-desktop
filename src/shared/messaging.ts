import type { AssistantSkill, AthenaIdentity, AthenaProfile } from './athena-profile'
import type { TalkAnnouncement, TalkReceipt } from './theater-talks'
import type { AssistantBrief, AssistantPlan, AssistantPlanDraft } from './assistant-plan'
import type { ModelProviderGroup } from '@deepseek-ai/dsh-host-apiproxy/api'
import type { KnowledgeFolder } from './knowledge-library'
import type { MemoryKind } from './memory'

export const MESSAGING_ATHENA = 'athena:personal'
export const ATHENA_PERSON = { id: MESSAGING_ATHENA, name: 'Athena' } as const
export function isMessagingAssistant(id: unknown): id is `athena:${string}` {
  return typeof id === 'string' && (id === MESSAGING_ATHENA || /^athena:[a-f0-9-]{36}$/u.test(id))
}
export function isMessagingGroupAssistant(id: unknown): id is `assistant-${string}` {
  return typeof id === 'string' && /^assistant-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)
}
export const ATHENA_APPS = ['browser', 'knowledge', 'image-factory', 'research', 'note', 'spreadsheet', 'presentation', 'scheduled', 'app-factory', 'plugin'] as const
export type AthenaApp = typeof ATHENA_APPS[number]
export const MESSAGING_REQUEST = 'messaging:request'
export const MESSAGING_CHANGED = 'messaging:changed'
export const MESSAGING_OPEN_CONVERSATION = 'messaging:open-conversation'
export const MESSAGING_ATTACHMENT_LIMIT = 20 * 1024 * 1024
export const MESSAGING_ATTACHMENT_COUNT = 4
export const MESSAGING_TEXT_LIMIT = 8000
export const MESSAGING_GROUP_MEMBER_LIMIT = 30
export const MESSAGING_GROUP_TASK_LIMIT = 600
export const MESSAGING_REACTION_LIMIT = 8
export const MESSAGING_REACTION_BATCH = 100
export const MESSAGING_FORWARD_LIMIT = 30
export const MESSAGING_FORWARD_BYTES = 64 * 1024

export type MessagingPerson = { id: string; name: string; avatarRevision?: string; assistantCharacter?: string; assistantOwnerId?: string; appearance?: AthenaIdentity['appearance']; groupMentionEnabled?: false }
export type MessagingContactAssistant = AthenaIdentity & { ownerId: string }
export type MessagingContactAssistantChat = AthenaIdentity & { id: string; ownerId: string | null; requesterId?: string; unavailable?: true }
export type MessagingOrganizationContact = MessagingPerson & { organizationIds?: string[] }
export type MessagingContactMatch = { contact: MessagingPerson; external: boolean; added: boolean }
export type MessagingExternalContact = MessagingPerson & { added: boolean }
export type MessagingRoomAssistantInput = { id: string; profileId: string; name: string; character: string }
export type MessagingRoomAssistant = MessagingRoomAssistantInput & { ownerId: string; appearance?: AthenaIdentity['appearance']; groupMentionEnabled?: false }
export type MessagingGroupJoinNotice = { id: string; createdAt: number; people: MessagingPerson[] }
export type MessagingGroupMemberNotice = MessagingGroupJoinNotice & { reason?: 'removed' | 'deleted' }
export type MessagingRoom = {
  id: string; name: string; memberIds: string[]; ownerId?: string; externalMembers?: MessagingPerson[];
  assistants?: MessagingRoomAssistant[]; joinNotices?: MessagingGroupJoinNotice[];
  assistantDepartures?: Required<MessagingGroupMemberNotice>[]
  contactAssistant?: MessagingContactAssistantChat;
}
export function messagingRoomAssistantPeople(room: MessagingRoom | undefined): MessagingPerson[] {
  return (room?.assistants ?? []).map(({ id, name, character, groupMentionEnabled, profileId, ownerId, appearance }) =>
    ({ id, name, assistantCharacter: character, ...(profileId === MESSAGING_ATHENA && {
      assistantOwnerId: ownerId, ...(appearance && { appearance }),
    }), ...(groupMentionEnabled === false && { groupMentionEnabled }) }))
}
export function ownsRoomAssistant(room: MessagingRoom, userId: string, memberId: string) {
  return isMessagingGroupAssistant(memberId) && !!room.assistants?.some(seat => seat.id === memberId && seat.ownerId === userId)
}

export type MessagingGroupChange =
  | { operation: 'rename'; name: string }
  | { operation: 'invite'; memberIds: string[]; assistantIds?: string[] }
  | { operation: 'remove'; memberId: string }
  | { operation: 'leave' }
export type MessagingDirectory = {
  self: MessagingPerson
  historySync?: true
  assistantSync?: true
  assistantAppearance?: true
  assistantOutfitCount?: number
  assistantVoice?: true
  assistantMemoryPages?: true
  assistantCloudSkills?: true
  assistantSkillCatalog?: { native: string[]; instructions: true }
  cloudKnowledge?: true
  organization: MessagingPerson | null
  organizations?: MessagingPerson[]
  contacts: MessagingOrganizationContact[]
  externalContacts?: MessagingExternalContact[]
  personalContacts?: MessagingPerson[]
  contactParticipation?: true
  contactAssistants?: MessagingContactAssistant[]
  rooms: MessagingRoom[]
}

export type MessagingAttachment = { id: string; name: string; mime: string; size: number }
export type MessagingForwardedEntry = {
  senderName: string
  text: string
  createdAt: number
  attachmentIds: string[]
}
export type MessagingForwardedBundle = { title: string; messages: MessagingForwardedEntry[] }
// Keep each bundle readable by existing clients. New clients use the children
// to open the original records behind those entries.
export type MessagingForwardedRecord = {
  forwarded: MessagingForwardedBundle
  forwardedChildren?: MessagingForwardedChild[]
}
export type MessagingForwardedChild = MessagingForwardedRecord & { index: number }
export type MessagingGroupAssignment = { assistantId: string; task: string }
export type MessagingReaction = { emoji: string; userId: string; name: string }
export type MessagingReactionState = { id: string; reactions: MessagingReaction[] }
export type MessagingDirectoryResult = {
  items: Array<{ name: string; type: 'directory' | 'file' | 'application' }>
  counts: { directories: number; files: number; applications: number }
  total: number
  truncated: boolean
}
export type MessagingGroupPrivateResult = {
  roomId: string
  roomName: string
  assistantId: string
  requestId: string
  shareAllowed?: boolean
} & ({ kind: 'directory'; directory: MessagingDirectoryResult }
  | { kind: 'screenshot' }
  | { kind: 'work' }
  | { kind: 'file-choice'; candidates: string[] })

export type MessagingWireMessage = {
  id: string
  senderId: string
  senderName: string
  recipientId?: string
  roomId?: string
  text: string
  mentions: string[]
  groupAssignments?: MessagingGroupAssignment[]
  groupKnowledgeAssignments?: string[]
  groupContinuation?: string
  groupReportIds?: string[]
  groupRunFailed?: true
  attachments: MessagingAttachment[]
  replyTo?: string
  forwarded?: MessagingForwardedBundle
  forwardedChildren?: MessagingForwardedChild[]
  createdAt: number
  recallUntil?: number
}
export type MessagingMessage = MessagingWireMessage & {
  conversationId: string
  status: 'queued' | 'sent' | 'failed'
  error?: string
  recalled?: boolean
  forwardBatchId?: string
  groupKnowledgeScope?: string
  groupPrivateResult?: MessagingGroupPrivateResult
}
export type MessagingDraft = {
  conversationId: string | null
  text: string
  attachments: MessagingAttachment[]
  replyTo?: string
  mentions: string[]
}
// Only update selected, unambiguous mention tokens in editable drafts. Leave
// quoted examples, unselected names and already-sent message text intact.
export function refreshDraftMentions(draft: MessagingDraft, before: MessagingPerson[], after: MessagingPerson[]) {
  const labels = before.filter(person => isMessagingGroupAssistant(person.id) && draft.mentions.includes(person.id))
    .sort((a, b) => b.name.length - a.name.length)
  if (!labels.length) return draft.text
  let text = ''
  let end = 0
  for (const marker of draft.text.matchAll(/\x60{3}[\s\S]*?(?:\x60{3}|(?![\s\S]))|^[\t ]*>[^\n]*$|\x60[^\x60\n]*\x60|(@)/gmu)) {
    if (!marker[1] || marker.index < end) continue
    const tail = draft.text.slice(marker.index + 1)
    const old = labels.find(item => tail.startsWith(item.name) && !/^[\w-]/u.test(tail.slice(item.name.length)))
    if (!old || labels.some(item => item.id !== old.id && item.name === old.name)) continue
    const current = after.find(item => item.id === old.id)
    if (!current || current.name === old.name) continue
    text += draft.text.slice(end, marker.index + 1) + current.name
    end = marker.index + 1 + old.name.length
  }
  text += draft.text.slice(end)
  return text.length <= MESSAGING_TEXT_LIMIT ? text : draft.text
}

export type MessagingConversation = {
  id: string
  kind: 'direct' | 'group'
  title: string
  memberIds: string[]
  ownerId?: string
  readOnly?: boolean
  unread: number
  updatedAt: number
  lastMessage?: MessagingMessage
}
export type MessagingSnapshot = {
  talks?: TalkAnnouncement[]
  status: 'signed-out' | 'connecting' | 'online' | 'offline' | 'organization-required'
  accountId: string | null
  directory: MessagingDirectory | null
  addedContactIds: string[]
  conversations: MessagingConversation[]
  unread: number
  refreshedAt: number | null
  assistant?: AthenaIdentity
  twinSummaryRevision?: number
  subAssistants?: Array<AthenaIdentity & { id: string }>
  assistantAccountSync?: { status: 'pending' | 'synced'; revision: number }
  recording?: true
  recordingPreview?: true
  error?: string
}
export type MessagingThread = {
  conversationId: string | null
  messages: MessagingMessage[]
  draft: MessagingDraft
  athenaPending?: true
  groupHistorySyncIncomplete?: true
  groupAssistantTyping?: string[]
  groupAssistantProgress?: { assistantId: string; label: string }
  groupAssistantProgressById?: Record<string, string>
  joinNotice?: MessagingPerson[]
  joinNotices?: MessagingGroupMemberNotice[]
  recalledIds?: string[]
  removedIds?: string[]
}
export type MessagingPreview = { attachment: MessagingAttachment; bytes: Uint8Array | null }
export type MessagingTarget = { conversationId?: string | null }
export type MessagingNotificationTarget = { accountId: string; conversationId: string; talkId?: number }
export type MessagingSearchCursor = { createdAt: number; id: string }
export type MessagingSearchHit = {
  accountId: string
  id: string
  title: string
  snippet?: string
  createdAt: number
} & ({ kind: 'contact' } | { kind: 'conversation' | 'message'; conversationId: string })
export type MessagingSearchPage = { items: MessagingSearchHit[]; before?: MessagingSearchCursor }
export type MessagingSearchBridge = {
  search(query: string, before?: MessagingSearchCursor): Promise<MessagingSearchPage>
  open(hit: MessagingSearchHit): Promise<void>
}
export const MESSAGING_STICKER_SIZE = 144
export const MESSAGING_STICKER_COUNT = 60
export const MESSAGING_STICKER_BYTES = 96 * 1024
export type MessagingStickerImage = { name: string; bytes: Uint8Array }
export type MessagingSticker = MessagingStickerImage & { id: string }

export type AssistantMemoryCommand =
  | { type: 'document-read' }
  | { type: 'document-save'; content: string; expectedHash: string }
  | { type: 'settings'; use: boolean }

export type AssistantMemoryDocument = {
  enabled: boolean
  content: string
  hash: string
  error?: string
  rows: { id: string; title: string; content: string; kind: MemoryKind; lastConfirmedAt: number }[]
}

export type TwinSummary = {
  profile: string
  memory: string
  capabilities: string
  updatedAt: number
}

export type MessagingRequests = {
  snapshot: [{}, MessagingSnapshot]
  'primary-assistant-identity': [{}, AthenaIdentity | null]
  refresh: [{}, MessagingSnapshot]
  'athena-profile': [{ accountId: string; assistantId?: string }, AthenaProfile]
  'athena-twin-summary': [{ accountId: string; locale: 'zh' | 'en' }, TwinSummary | null]
  'athena-models': [{ accountId: string }, ModelProviderGroup[]]
  'athena-skills': [{ accountId: string }, AssistantSkill[]]
  'athena-knowledge-folders': [{ accountId: string }, KnowledgeFolder[]]
  'athena-memory': [{ accountId: string; assistantId: string; command: AssistantMemoryCommand }, AssistantMemoryDocument]
  'plan-assistant': [{ accountId: string; assistantId?: string; brief: AssistantBrief; draft: AssistantPlanDraft; retainedSkillIds?: string[] }, AssistantPlan]
  'save-athena-profile': [{ accountId: string; assistantId?: string; profile: AthenaProfile; publishSkillIds?: string[]; initialProfile?: AthenaProfile }, AthenaProfile]
  'create-assistant': [{ accountId: string; profile: AthenaProfile; publishSkillIds?: string[] }, MessagingConversation]
  'remove-assistant': [{ accountId: string; assistantId: string }, MessagingSnapshot]
  directory: [{ query?: string }, MessagingDirectory | null]
  'contact-avatar': [{ accountId: string; personId: string; revision: string }, { image?: string }]
  'lookup-contact': [{ publicId: string }, MessagingContactMatch]
  'add-contact': [{ publicId: string; contactId: string }, MessagingContactMatch]
  'create-direct': [{ userId: string; accountId?: string }, MessagingConversation]
  'search-chat': [{ accountId: string; query: string; contacts: boolean; before?: MessagingSearchCursor }, MessagingSearchPage]
  'open-contact-assistant': [{ accountId: string; ownerId: string }, MessagingConversation]
  'create-group': [{ title: string; userIds: string[]; assistantIds?: string[] }, MessagingConversation]
  'manage-group': [{ conversationId: string; change: MessagingGroupChange }, MessagingRoom | null]
  thread: [MessagingTarget & { before?: { createdAt: number; id: string }; reconcileSince?: number; reconcileIds?: string[] }, MessagingThread]
  'has-message': [{ conversationId: string; messageId: string }, { exists: boolean }]
  'list-reactions': [{ accountId: string; conversationId: string; messageIds: string[] }, { messages: MessagingReactionState[]; recent: string[] }]
  'set-reaction': [{ accountId: string; conversationId: string; messageId: string; emoji: string; active: boolean }, { reactions: MessagingReaction[]; recent: string[] }]
  'set-visible-thread': [{ conversationId: string | null }, { ok: true }]
  'mark-read': [{ conversationId: string }, MessagingSnapshot]
  'read-talks': [{ accountId: string; items: TalkReceipt[] }, MessagingSnapshot]
  'save-draft': [MessagingTarget & { text: string; replyTo?: string | null; mentions?: string[] }, MessagingDraft]
  send: [{ conversationId: string; text: string; attachmentIds?: string[]; replyTo?: string | null; mentions?: string[] }, MessagingMessage]
  'view-group-result': [{ accountId: string; messageId: string }, MessagingMessage | null]
  'choose-group-result-file': [{ accountId: string; messageId: string }, MessagingMessage | null]
  'share-group-result': [{ accountId: string; messageId: string }, MessagingMessage]
  'list-stickers': [{ accountId: string }, MessagingSticker[]]
  'save-sticker': [{ accountId: string; image: MessagingStickerImage }, MessagingSticker]
  'remove-sticker': [{ accountId: string; stickerId: string }, { ok: true }]
  'send-sticker': [{ accountId: string; conversationId: string; image: MessagingStickerImage }, MessagingMessage]
  forward: [{ conversationId: string; messageId: string }, MessagingMessage]
  'forward-many': [{ accountId: string; sourceConversationId: string; conversationId: string; messageIds: string[] }, MessagingMessage]
  'forward-each': [{ accountId: string; sourceConversationId: string; conversationId: string; messageIds: string[] }, MessagingMessage[]]
  retry: [{ messageId: string }, MessagingMessage]
  'recall-message': [{ messageId: string }, MessagingSnapshot]
  'remove-message': [{ messageId: string }, MessagingSnapshot]
  'remove-messages': [{ accountId: string; conversationId: string; messageIds: string[] }, MessagingSnapshot]
  'remove-conversation': [{ accountId: string; conversationId: string }, MessagingSnapshot]
  'choose-files': [MessagingTarget, MessagingDraft]
  'attach-files': [MessagingTarget & { paths: string[] }, MessagingDraft]
  'attach-knowledge-file': [{ conversationId: string; fileId: string }, MessagingDraft]
  'attach-data': [MessagingTarget & { files: { name: string; bytes: Uint8Array }[] }, MessagingDraft]
  'remove-attachment': [MessagingTarget & { attachmentId: string }, MessagingDraft]
  'replace-draft-attachment': [MessagingTarget & { attachmentId: string; name: string; bytes: Uint8Array }, MessagingDraft]
  'preview-attachment': [{ attachmentId: string }, MessagingPreview]
  'open-attachment': [{ attachmentId: string }, { ok: true }]
  'reveal-attachment': [{ attachmentId: string }, { ok: true }]
  'save-attachment': [{ attachmentId: string }, { ok: boolean }]
  'capture-screenshot': [MessagingTarget, MessagingDraft]
  'capture-recording': [MessagingTarget, MessagingDraft]
  'stop-recording': [{}, { ok: true }]
  'show-recording-preview': [{}, { ok: true }]
}
export type MessagingAction = keyof MessagingRequests
export type MessagingRequest<Action extends MessagingAction = MessagingAction> = {
  [Key in Action]: { action: Key } & MessagingRequests[Key][0]
}[Action]
export type MessagingResult<Action extends MessagingAction> = MessagingRequests[Action][1]

export function messagingOrganizations(directory: MessagingDirectory | null): MessagingPerson[] {
  if (directory?.organizations?.length) return directory.organizations
  return directory?.organization ? [directory.organization] : []
}

export function messagingContactOrganizations(contact: MessagingOrganizationContact, organizations: MessagingPerson[]): MessagingPerson[] {
  const { organizationIds } = contact
  if (organizationIds) return organizations.filter(organization => organizationIds.includes(organization.id))
  return organizations.length === 1 ? organizations : []
}

export function messagingDirectContacts(directory: MessagingDirectory | null): MessagingPerson[] {
  return directory ? [...directory.contacts, ...(directory.externalContacts ?? [])] : []
}

export function messagingGroupContacts(directory: MessagingDirectory | null): MessagingPerson[] {
  return directory ? [...directory.contacts, ...(directory.externalContacts ?? []).filter(person => person.added)] : []
}

export function messagingConversationId(kind: 'direct' | 'group', id: string): string {
  return `${kind}:${id}`
}

export function isMessagingPublicId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{10}$/.test(value)
}

export function canRecallMessagingMessage(message: MessagingMessage, accountId: string | null) {
  return message.senderId === accountId && message.status === 'sent' && !message.recalled &&
    (message.recallUntil ?? 0) > Date.now()
}

const PROACTIVE_AGENT_PREFIX = /^【(?:由\s*)?([^\n【】]{1,48}?)\s*代发】(?:\r?\n|\s+)/u

export function formatProactiveAgentMessage(text: string, assistantName?: string): string {
  const body = text.trim()
  if (PROACTIVE_AGENT_PREFIX.test(body)) return body
  const label = (assistantName ?? '').trim().replace(/[【】\r\n]/gu, '').slice(0, 48) || '智能体'
  return `【由 ${label} 代发】\n${body}`
}

export function parseProactiveAgentMessage(text: string): { agentName?: string; body: string } {
  const match = PROACTIVE_AGENT_PREFIX.exec(text)
  if (!match) return { body: text }
  return { agentName: match[1]!.trim(), body: text.slice(match[0].length) }
}

export function recalledMessagingMessage(message: MessagingMessage): MessagingMessage {
  return { ...message, text: '', mentions: [], groupAssignments: undefined, groupKnowledgeAssignments: undefined,
    groupContinuation: undefined, groupReportIds: undefined, groupRunFailed: undefined,
    attachments: [], replyTo: undefined, forwarded: undefined, forwardedChildren: undefined, recallUntil: undefined,
    recalled: true, status: 'sent', error: undefined }
}
