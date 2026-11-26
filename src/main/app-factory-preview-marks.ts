import type { DatabaseSync } from 'node:sqlite'
import { readFactoryMarkTarget } from '../../packages/dsh-research-task-runtime/app-factory-marks.js'
import type { FactorySavedPreviewMark, FactoryPreviewMarkStorageRequest } from '../shared/app-factory-preview-marks'

const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
export function factoryPreviewMarkStorage(db:DatabaseSync,owner:string,projectId:string,value:unknown): FactorySavedPreviewMark[] | void {
  const input=value as FactoryPreviewMarkStorageRequest
  if (!input || typeof input.sessionId!=='string' || !input.sessionId.startsWith('session-') || !uuid.test(input.sessionId.slice(8)) ||
      typeof input.previewKey!=='string' || !/^[a-f0-9]{64}$/.test(input.previewKey))
    throw Error('应用标记的会话或预览版本无效。')
  const relation=db.prepare('SELECT 1 FROM project_conversations WHERE owner=? AND id=? AND sessionId=?').get(owner,projectId,input.sessionId)
  if (!relation) throw Error('项目已删除或当前对话不属于这个应用。')
  const key=[owner,projectId,input.sessionId,input.previewKey]
  const scope='owner=? AND projectId=? AND sessionId=? AND previewKey=?'
  if (input.op==='read') {
    const rows=db.prepare('SELECT markId,target,comment FROM preview_marks WHERE '+scope+' AND removed=0 ORDER BY rowid').all(...key)
    return rows.map(row=>({id:String(row.markId),target:JSON.parse(String(row.target)),comment:String(row.comment)}))
  }
  if(typeof input.id!=='string'||!uuid.test(input.id))throw Error('应用标记无效。')
  if (input.op==='add') {
    const target=readFactoryMarkTarget(input.target)
    db.prepare('INSERT INTO preview_marks(owner,projectId,sessionId,previewKey,markId,target,comment,removed) VALUES(?,?,?,?,?,?,?,0) ON CONFLICT DO NOTHING')
      .run(...key,input.id,JSON.stringify(target),'')
  } else if (input.op==='comment') {
    if(typeof input.comment!=='string'||input.comment.length>16000||input.comment.includes('\0'))throw Error('标记备注过长或无效。')
    db.prepare('UPDATE preview_marks SET comment=? WHERE '+scope+' AND markId=? AND removed=0').run(input.comment,...key,input.id)
  } else if (input.op==='remove'||input.op==='restore') {
    // The same insertion order is retained when authors undo a mark deletion.
    db.prepare('UPDATE preview_marks SET removed=? WHERE '+scope+' AND markId=?').run(input.op==='remove'?1:0,...key,input.id)
  } else throw Error('未知的应用标记操作。')
}
