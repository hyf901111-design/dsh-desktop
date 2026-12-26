import { primaryName } from '../../packages/digital-efund/tools/appearance.mjs'
import { primaryIntroduction } from '../../packages/dsh-research-task-runtime/primary-identity.js'

export const primaryAssistant = 'athena:personal'

// The private room's delivery seat belongs to the requester. Its actual
// owner and the name shown on the contact card come from the live profile.
export function contactIdentity(task) {
  if (!task.contactChat || task.profileId !== primaryAssistant) return
  const owner = task.ownerName?.trim() || task.ownerUsername
  return {
    assistant: primaryName(owner),
    owner,
    requester: task.requesterName?.trim() || task.requesterUsername
  }
}

// Simple identity questions have an authoritative answer and need no skills,
// knowledge lookup or model call. Multi-part requests still go to the model.
export function contactIntroduction(identity, question) {
  if (!identity) return
  const text = question.trim().replace(/[?？。！!]+$/u, '')
    .replace(/^(?:你好[，, ]*)?(?:请问(?:一下)?[，, ]*)?/u, '').trim()
  const { assistant, requester } = identity
  if (/^(?:你是我的(?:数字分身|分身|主?智能体|助手|助理|agent)|我是你的主人)吗$/iu.test(text)) return `不是。我是${assistant}。`
  if (/^我是谁[呀呢啊]?$/u.test(text)) return `你是${requester}，正在和${assistant}聊天。`
  return primaryIntroduction(assistant, question)
}

// Office meetings reuse a contact room for delivery. The current message
// already carries the approved brief and any allowed prior digest. Replaying
// the room here would mix in unrelated chats or assignments from other sessions.
export function isOfficeMeetingTurn(task) {
  return !!task.contactChat && /^【(?:会议讨论|会后分工)】/.test(task.question) &&
    task.question.includes('\n\n全组任务（背景）\n') && task.question.includes('\n\n你的唯一分工\n')
}

export function contactHistory(identity, task, { senderId, sender, text }) {
  if (!identity) return { sender, text }
  const speaker = senderId === task.assistant_id ? 'assistant' : senderId === task.ownerId ? 'owner'
    : senderId === task.requesterId ? 'requester' : undefined
  return { speaker, sender: speaker ? identity[speaker] : sender, text }
}

export const sharesOrganization = (from, to) => `EXISTS (
  SELECT 1 FROM yigoutong_org_assignments from_assignment
  JOIN yigoutong_org_assignments to_assignment ON to_assignment.organization_id = from_assignment.organization_id
  WHERE from_assignment.user_id = ${from}.user_id AND to_assignment.user_id = ${to}.user_id
)`

export const addedExternalContact = (from, to) => `EXISTS (
  SELECT 1 FROM yigoutong_external_contacts contact
  WHERE contact.owner_membership_id = ${from}.membership_id AND contact.contact_membership_id = ${to}.membership_id
)`

export const canChatWithContactAssistant = (actor, owner) => `(
  ${actor}.user_id <> ${owner}.user_id AND (
    ${sharesOrganization(actor, owner)} OR ${addedExternalContact(actor, owner)} OR ${addedExternalContact(owner, actor)} OR
    EXISTS (SELECT 1 FROM yigoutong_room_members mine JOIN yigoutong_room_members theirs ON theirs.room_id=mine.room_id
      LEFT JOIN yigoutong_contact_assistant_rooms chat ON chat.room_id=mine.room_id
      WHERE chat.room_id IS NULL AND mine.membership_id=${actor}.membership_id AND theirs.membership_id=${owner}.membership_id) OR
    EXISTS (SELECT 1 FROM yigoutong_personal_contacts contact
      WHERE contact.owner_user_id=${actor}.user_id AND contact.contact_user_id=${owner}.user_id)
  )
)`

export const contactAssistantEnabled = `profile.payload IS NOT NULL AND coalesce(json_extract(profile.payload, '$.groupMentionEnabled'), 1) <> 0`

export const regularRoom = id => `NOT EXISTS (SELECT 1 FROM yigoutong_contact_assistant_rooms private_chat WHERE private_chat.room_id=${id})`
