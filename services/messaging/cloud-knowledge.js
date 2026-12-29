import { townUpload } from '../../src/shared/town-upload.ts'
import { earnUploads } from './town-points.js'
import { authError } from '../accounts/auth.js'
import { cloudKnowledgeFileLimit, cloudKnowledgePageSize, cloudKnowledgeQueryLimit, cloudKnowledgeTextLimit,
  validCloudKnowledgeName } from '../../src/shared/cloud-knowledge.ts'

const prefix = '/cloud-knowledge'
const keyFor = (owner, id) => `cloud-knowledge/${encodeURIComponent(owner)}/${id}`
const summary = 'id, name, folder, size, updated_at AS updatedAt, content <> \'\' AS indexed'
const document = row => ({ id: row.id, name: row.name, folder: row.folder, size: row.size,
  updatedAt: row.updatedAt, indexed: !!row.indexed })
const fileScope = 'owner_id = ? AND id = ?'
const folderName = value => value === '' || validCloudKnowledgeName(value)

export function cloudKnowledgeRoute(path) {
  if (path === prefix) return { methods: ['GET', 'POST'] }
  const item = /^\/cloud-knowledge\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(\/file)?$/u.exec(path)
  if (item) return { id: item[1], binary: !!item[2], methods: item[2] ? ['GET'] : ['GET', 'PATCH', 'DELETE'] }
}

export async function handleCloudKnowledge(request, { db, bucket, owner, route, search, requireRequest, readBody, readJson, json }) {
  const { id, binary } = route
  const { method } = request
  if (!id && method === 'GET') {
    const query = (search.get('q') ?? '').trim()
    const offset = search.get('offset') ?? '0'
    requireRequest(query.length <= cloudKnowledgeQueryLimit && /^\d{1,7}$/u.test(offset) &&
      [...search.keys()].every(key => ['q', 'offset'].includes(key) && search.getAll(key).length === 1))
    const words = query.toLowerCase().split(/\s+/u).filter(Boolean).slice(0, 12)
    const filter = words.map(() => " AND instr(lower(name || ' ' || folder || ' ' || content), ?) > 0").join('')
    const { results } = await db.prepare(`SELECT ${summary} FROM ework_cloud_knowledge_files
      WHERE owner_id = ? AND state = 'ready'${filter} ORDER BY updated_at DESC, id LIMIT ? OFFSET ?`)
      .bind(owner, ...words, cloudKnowledgePageSize + 1, Number(offset)).all()
    return json({ items: results.slice(0, cloudKnowledgePageSize).map(document),
      nextOffset: results.length > cloudKnowledgePageSize ? Number(offset) + cloudKnowledgePageSize : null })
  }
  if (!id) {
    const contentType = request.headers.get('content-type')
    requireRequest(contentType?.toLowerCase().startsWith('multipart/form-data;'), 'INVALID_CONTENT_TYPE', 415)
    const bytes = await readBody(request, cloudKnowledgeFileLimit + 1024 * 1024, 75_000)
    let form
    try { form = await new Response(bytes, { headers: { 'content-type': contentType } }).formData() }
    catch { requireRequest(false) }
    const file = form.get('file')
    const text = form.get('text') ?? ''
    const truncated = form.get('truncated') === '1'
    requireRequest(file instanceof File && validCloudKnowledgeName(file.name) && file.size > 0 && file.size <= cloudKnowledgeFileLimit &&
      typeof text === 'string' && text.length <= cloudKnowledgeTextLimit)
    const item = { id: crypto.randomUUID(), name: file.name.trim(), folder: '', size: file.size, updatedAt: Date.now(), indexed: !!text.trim() }
    const key = keyFor(owner, item.id)
    await db.prepare(`INSERT INTO ework_cloud_knowledge_files
      (owner_id, id, name, size, content, truncated, updated_at, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'uploading')`)
      .bind(owner, item.id, item.name, item.size, text.trim(), Number(truncated), item.updatedAt).run()
    try {
      await bucket.put(key, file)
      const ready = db.prepare(`UPDATE ework_cloud_knowledge_files SET state = 'ready' WHERE ${fileScope}`)
        .bind(owner, item.id)
      const receipt = townUpload(owner,item.name)
      if (receipt) {
        for await (const chunk of file.stream()) receipt.update(chunk)
        await db.batch([ready,earnUploads(db,owner,[receipt.digest('hex')])])
      } else await ready.run()
    } catch (error) {
      await removeCloudKnowledgeFile(db, bucket, owner, item.id, false).catch(() => {})
      throw error
    }
    return json({ document: item }, 201)
  }
  if (method === 'DELETE') {
    return await removeCloudKnowledgeFile(db, bucket, owner, id) ? json({ ok: true }) : authError('CLOUD_KNOWLEDGE_NOT_FOUND', 404)
  }
  if (method === 'PATCH') {
    const { name, folder } = await readJson(request, 4096)
    requireRequest(validCloudKnowledgeName(name) && folderName(folder))
    const row = await db.prepare(`UPDATE ework_cloud_knowledge_files SET name = ?, folder = ?, updated_at = ?
      WHERE ${fileScope} AND state = 'ready' RETURNING ${summary}`).bind(name.trim(), folder.trim(), Date.now(), owner, id).first()
    return row ? json({ document: document(row) }) : authError('CLOUD_KNOWLEDGE_NOT_FOUND', 404)
  }
  const row = await db.prepare(`SELECT ${summary}${binary ? '' : ', content, truncated'} FROM ework_cloud_knowledge_files
    WHERE ${fileScope} AND state = 'ready'`).bind(owner, id).first()
  if (!row) return authError('CLOUD_KNOWLEDGE_NOT_FOUND', 404)
  if (!binary) return json({ document: document(row), text: row.content, truncated: !!row.truncated })
  const object = await bucket.get(keyFor(owner, id))
  if (!object) return authError('CLOUD_KNOWLEDGE_NOT_FOUND', 404)
  return new Response(object.body, { headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
    'content-type': 'application/octet-stream', 'content-length': String(object.size), 'content-disposition': 'attachment' } })
}

async function removeCloudKnowledgeFile(db, bucket, owner, id, readyOnly = true) {
  const row = await db.prepare(`UPDATE ework_cloud_knowledge_files SET state = 'deleting', content = '', updated_at = ?
    WHERE ${fileScope} AND (${readyOnly ? "state IN ('ready', 'deleting')" : "state <> 'ready'"}) RETURNING id`)
    .bind(Date.now(), owner, id).first()
  if (!row) return false
  await bucket.delete(keyFor(owner, id))
  await db.prepare(`DELETE FROM ework_cloud_knowledge_files WHERE ${fileScope} AND state = 'deleting'`).bind(owner, id).run()
  return true
}

export async function pruneCloudKnowledge(db, bucket, now) {
  const { results } = await db.prepare(`SELECT owner_id AS owner, id FROM ework_cloud_knowledge_files
    WHERE state <> 'ready' AND updated_at < ? LIMIT 30`).bind(now - 60 * 60 * 1000).all()
  await Promise.all(results.map(({ owner, id }) => removeCloudKnowledgeFile(db, bucket, owner, id, false)))
}
