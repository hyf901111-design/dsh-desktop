-- Older clients skipped uploading the unchanged default primary assistant.
-- Restore only identities attested by ordinary group seats. Private chat seats
-- belong to the caller's membership and cannot identify the assistant's owner.
INSERT INTO yigoutong_assistant_sync (user_id, kind, assistant_id, revision, payload)
SELECT member.user_id, 'profile', 'athena:personal', 1,
       json_object('character', 'athena', 'name', 'Athena', 'persona', '')
FROM yigoutong_room_assistants seat
JOIN yigoutong_organization_members member ON member.membership_id = seat.owner_membership_id
WHERE seat.profile_id = 'athena:personal'
  AND NOT EXISTS (SELECT 1 FROM yigoutong_contact_assistant_rooms chat WHERE chat.room_id = seat.room_id)
GROUP BY member.user_id
HAVING MIN(seat.name = 'Athena' AND seat.character = 'athena') = 1
ON CONFLICT (user_id, kind, assistant_id) DO NOTHING;
