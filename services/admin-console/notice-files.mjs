import { AdminError } from './repository.mjs'
import { maxNoticeBytes, maxNoticeFiles, validSeconds, matchesMediaHeader, noticeMediaResponse } from '../../packages/digital-efund/tools/notice-media.mjs'

export const maxNoticeForm = maxNoticeBytes + 64 * 1024

export async function readNoticeForm(request) {
  const length = Number(request.headers.get('content-length'))
  if (!Number.isSafeInteger(length) || length < 1 || length > maxNoticeForm) throw new AdminError('轮播素材总计不能超过 32 MB。', 413)
  try {
    const form = await request.formData()
    const input = JSON.parse(form.get('notice'))
    const files = form.getAll('file')
    if (files.length > maxNoticeFiles || !input || typeof input !== 'object' || Array.isArray(input)) throw Error()
    return { input, files }
  } catch { throw new AdminError('无法读取轮播素材。') }
}

export async function adminPoster(repo, bucket, params) {
  const org = await repo.organization(params.get('organizationId'))
  const ref = /^([1-9]\d{0,15})-([1-9]\d{0,15})-(\d)$/.exec(params.get('media'))
  if (!ref || !ref.slice(1).every(v => Number.isSafeInteger(Number(v)))) throw new AdminError('无效的素材编号。')
  const row = await repo.first('SELECT media FROM digital_office_notices WHERE organization_id=? AND id=? AND revision=?',
    org.id, Number(ref[1]), Number(ref[2]))
  const response = await noticeMediaResponse(bucket, row, Number(ref[3]))
  if (!response) throw new AdminError('素材已更新，请刷新公告列表。', 404)
  return response
}

// Only indices into this notice's current revision may be reused. All new keys
// are generated on the server. No submitted object name is ever looked up.
export async function preparePlaylist(previous, media, files) {
  const old = previous ? JSON.parse(previous).items : []
  const invalid = new AdminError('请重新核对轮播顺序和素材。')
  if (media === undefined && !files.length) return { value: previous, uploads: [], obsolete: [] }
  if (media === null && !files.length) return { value: null, uploads: [], obsolete: old }
  if (!validSeconds(media?.seconds) || !Array.isArray(media.items) || !media.items.length || media.items.length > maxNoticeFiles)
    throw invalid
  const items = [], uploads = []
  for (const slot of media.items) {
    if (Number.isInteger(slot?.keep) && slot.keep >= 0 && old[slot.keep] && !items.includes(old[slot.keep])) {
      items.push(old[slot.keep])
    } else if (slot?.upload === uploads.length) {
      const file = files[uploads.length]
      if (!file || typeof file.stream !== 'function' || !file.size || file.size > maxNoticeBytes ||
          !matchesMediaHeader(file.type, new Uint8Array(await file.slice(0, 12).arrayBuffer())))
        throw new AdminError('图片或视频格式无效。')
      const key = 'town/' + crypto.randomUUID()
      items.push({ key, type: file.type, size: file.size })
      uploads.push({ key, file })
    } else throw invalid
  }
  if (uploads.length !== files.length) throw invalid
  if (items.reduce((sum, item) => sum + item.size, 0) > maxNoticeBytes) throw new AdminError('轮播素材总计不能超过 32 MB。', 413)
  return { value: JSON.stringify({ seconds: media.seconds, items }), uploads, obsolete: old.filter(item => !items.includes(item)) }
}

export async function publishWithFiles(bucket, playlist, commit) {
  const { uploads, obsolete } = playlist
  if (uploads.length && !bucket) throw new AdminError('电子屏存储暂不可用，请稍后重试。', 503)
  const uploaded = []
  async function remove(items) {
    for (const { key } of items) {
      try { await bucket.delete(key) } catch { console.warn('Could not remove obsolete town media') }
    }
  }
  let writing = false
  try {
    for (const {key, file} of uploads) {
      await bucket.put(key, file.stream(), {httpMetadata: {contentType:file.type}})
      uploaded.push({key})
    }
    writing = true
    await commit()
  } catch (error) {
    // An ambiguous D1 error may have committed already. Only roll back files
    // when the write did not start or a rejected operation is confirmed.
    if (!writing || (error instanceof AdminError && error.status < 500)) await remove(uploaded)
    throw error
  }
  if (bucket) await remove(obsolete)
}
