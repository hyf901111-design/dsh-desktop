import { parseAssistantSyncMemory } from '../../src/shared/assistant-memory-sync.ts'
import { nativeSkills } from './cloud-skills.js'
import { normalizeAthenaProfile } from '../../src/shared/athena-profile.ts'

const primaryAssistant = 'athena:personal'
const childAssistant = /^athena:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u
const maxAssistantProfiles = 2048
const objectWithKeys = (value, keys) =>
  value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key))

export function assistantSyncRoute(path) {
  if (path === '/assistant-sync') return { kind: 'index' }
  const match = path.match(/^\/assistant-sync\/(profile|memory)\/([^/]+)(.*)$/u)
  if (!match) return
  const [, kind, encodedId, suffix] = match
  try {
    const assistantId = decodeURIComponent(encodedId)
    if (assistantId !== primaryAssistant && !childAssistant.test(assistantId)) return
    if (!suffix) return { kind, assistantId }
    if (kind !== 'memory') return
    if (suffix === '/commit') return { kind, assistantId, operation: 'commit' }
    const page = suffix.match(/^\/parts\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/(0|[1-9]\d*)$/u)
    if (page && Number.isSafeInteger(Number(page[2])))
      return { kind, assistantId, operation: 'stage', uploadId: page[1], part: Number(page[2]) }
  } catch { /* Invalid paths are handled by the normal messaging 404. */ }
}

export function readAssistantSyncValue(kind, assistantId, value) {
  if (kind === 'memory') return parseAssistantSyncMemory(value)
  if (value === null && assistantId !== primaryAssistant) return null
  if (!objectWithKeys(value, ['name', 'character', 'appearance', 'voice', 'persona', 'model', 'knowledgeFolderId', 'groupMentionEnabled',
    'cloudKnowledge', 'shareGroupKnowledge', 'shareContactCloudKnowledge', 'groupSharedMemory', 'skillIds', 'instructionSkills']) ||
      (value.skillIds !== undefined && (!Array.isArray(value.skillIds) || !value.skillIds.every(id => nativeSkills.includes(id)))) ||
      ((value.appearance !== undefined || value.voice !== undefined) && assistantId !== primaryAssistant) ||
      (value.shareContactCloudKnowledge === true && assistantId !== primaryAssistant) ||
      (value.model !== undefined && !objectWithKeys(value.model, ['provider', 'model']))) return
  try {
    const profile = normalizeAthenaProfile(value)
    if (value.instructionSkills !== undefined && !Array.isArray(value.instructionSkills)) return
    if (value.instructionSkills?.length === 0) profile.instructionSkills = []
    if (value.skillIds?.length === 0) profile.skillIds = []
    return profile
  } catch { /* Reject invalid or unknown profile fields. */ }
}

export async function listAssistantSync(db, userId) {
  const { results } = await db.prepare(`
    SELECT assistant_id AS assistantId, kind, revision, payload IS NULL AS deleted
    FROM yigoutong_assistant_sync WHERE user_id = ? ORDER BY kind, assistant_id
  `).bind(userId).all()
  return results.map(row => ({ ...row, deleted: Boolean(row.deleted) }))
}

export async function loadAssistantSync(db, userId, { kind, assistantId }) {
  const row = await db.prepare(`
    SELECT revision, payload FROM yigoutong_assistant_sync
    WHERE user_id = ? AND kind = ? AND assistant_id = ?
  `).bind(userId, kind, assistantId).first()
  return row && { revision: row.revision, value: row.payload === null ? null : JSON.parse(row.payload) }
}

export function writeAssistantSync(db, userId, { kind, assistantId }, revision, value) {
  const payload = value === null ? null : JSON.stringify(value)
  // This predicate is evaluated in the write statement, so a concurrent child
  // deletion either rejects the write or purges the winning write in its trigger.
  const memoryAllowed = `(?2 = 'profile' OR ?3 = 'athena:personal' OR EXISTS (
    SELECT 1 FROM yigoutong_assistant_sync
    WHERE user_id = ?1 AND kind = 'profile' AND assistant_id = ?3 AND payload IS NOT NULL
  ))`
  if (!revision) return db.prepare(`
    INSERT INTO yigoutong_assistant_sync (user_id, kind, assistant_id, payload, revision)
    SELECT ?1, ?2, ?3, ?4, 1 WHERE ${memoryAllowed} AND
      (?2 = 'memory' OR ?3 = 'athena:personal' OR (
        SELECT COUNT(*) FROM yigoutong_assistant_sync
        WHERE user_id = ?1 AND kind = 'profile' AND assistant_id <> 'athena:personal'
      ) < ?5)
    ON CONFLICT (user_id, kind, assistant_id) DO NOTHING
    RETURNING revision
  `).bind(userId, kind, assistantId, payload, maxAssistantProfiles).first()
  return db.prepare(`
    UPDATE yigoutong_assistant_sync SET payload = CASE
      WHEN ?2 = 'profile' AND ?4 IS NOT NULL THEN json_patch(json_patch('{}', json_object(
        'appearance', json(payload -> '$.appearance'),
        'voice', json(payload -> '$.voice'),
        'instructionSkills', json(payload -> '$.instructionSkills'),
        'skillIds', json(payload -> '$.skillIds'),
        'groupMentionEnabled', json(payload -> '$.groupMentionEnabled'),
        'groupSharedMemory', json(payload -> '$.groupSharedMemory'),
        'cloudKnowledge', CASE WHEN json_extract(payload, '$.knowledgeFolderId') IS json_extract(?4, '$.knowledgeFolderId')
          THEN json(payload -> '$.cloudKnowledge') END,
        'shareContactCloudKnowledge', CASE WHEN json_extract(payload, '$.cloudKnowledge') = 1
          AND json_extract(?4, '$.knowledgeFolderId') IS NULL AND coalesce(json_extract(?4, '$.cloudKnowledge'), 1) = 1
          THEN json(payload -> '$.shareContactCloudKnowledge') END,
        'shareGroupKnowledge', CASE WHEN json_extract(payload, '$.knowledgeFolderId') IS json_extract(?4, '$.knowledgeFolderId')
          AND (json_type(?4, '$.cloudKnowledge') IS NULL OR
            coalesce(json_extract(payload, '$.cloudKnowledge'), 0) = json_extract(?4, '$.cloudKnowledge'))
          THEN json(payload -> '$.shareGroupKnowledge') END
      )), ?4)
      ELSE ?4 END, revision = revision + 1
    WHERE user_id = ?1 AND kind = ?2 AND assistant_id = ?3 AND revision = ?5 AND payload IS NOT NULL
      AND (?2 = 'profile' OR json_type(payload, '$.uploadId') IS NULL) AND ${memoryAllowed}
    RETURNING revision
  `).bind(userId, kind, assistantId, payload, revision).first()
}
