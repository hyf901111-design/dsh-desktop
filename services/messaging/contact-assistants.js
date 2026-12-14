export const primaryAssistant = 'athena:personal'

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
