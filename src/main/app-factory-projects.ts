import { digitalEfundAppId, troyAppId } from '../shared/builtin-workspace-apps'
import type {ChatAppReviews} from './chat-app-reviews'
import {validChatSource, validChatSession, type ChatAppOrigin} from '../shared/chat-app-publication'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import type { FactoryAiProject } from '../shared/app-factory-ai'
import type { IpcMain } from 'electron'
import type { FactoryConversationLocation, ProjectDraft, ProjectVersion } from '../shared/app-factory-projects'
import { applyAppFactoryStorageChange, type AppFactoryStorageChange } from '../shared/app-factory-storage'
import { parseFactoryBundle, serializeFactoryBundle, type FactoryBundleRequest } from '../shared/app-factory-bundle'
import { isFactoryAppId } from '../shared/navigation-shortcuts'
import { registerTrustedMainWindowHandler, type TrustedWindow } from './ipc-trust'
import { factoryPreviewMarkStorage } from './app-factory-preview-marks'
import { factoryAssetId,factoryModelId,glbMimeType,type FactoryAssetMetadata,type FactoryAssetInput,type FactoryAssetReceipt,type FactoryModel,type FactoryModelReceipt } from '../shared/app-factory-models'
import { downloadFactoryAsset,downloadFactoryModel } from './app-factory-models'
import { FactoryConversations } from './app-factory-conversations'
import { DigitalOfficeStore } from './digital-office-store'

type ReleaseDetails = Pick<ProjectDraft, 'name' | 'description' | 'icon'>
type SavedVersion = Pick<ProjectVersion, 'createdAt'|'versionId'|'label'> & {publish?:boolean|'pending'; details?:ReleaseDetails; chatSource?:ChatAppOrigin; previewId?:string}
type Save = { project:ProjectDraft; expected:number; snapshot?:SavedVersion }
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const decode = (row?: Record<string,unknown>) => row ? JSON.parse(String(row.payload)) : undefined
const validDetails = (details: ReleaseDetails) => typeof details.name === 'string' && details.name.length <= 128 &&
  typeof details.description === 'string' && details.description.length <= 4096 && typeof details.icon === 'string' && details.icon.length <= 32768

/** The Harness port changes on restart. Store app documents under Electron's stable
 * userData directory; both the draft and its immutable checkpoint commit together. */
export class FactoryProjectStore {
  private officeStore?: DigitalOfficeStore
  get office() { return this.officeStore ??= new DigitalOfficeStore(this.database) }
  private database: DatabaseSync
  private conversations: FactoryConversations
  constructor(private root:string, checkOwner: (owner: string) => void = () => {}) {
    mkdirSync(root,{recursive:true,mode:0o700})
    this.database=new DatabaseSync(join(root,'projects.sqlite'))
    this.database.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS chat_publications(
        owner TEXT, id TEXT, versionId TEXT, sessionId TEXT, kind TEXT, value TEXT, expected INTEGER, confirmed INTEGER DEFAULT 0,
        PRIMARY KEY(owner,id,versionId));
      CREATE INDEX IF NOT EXISTS chat_publication_session ON chat_publications(owner,sessionId,confirmed);
      CREATE TABLE IF NOT EXISTS projects(owner TEXT,id TEXT,name TEXT,updatedAt INTEGER,revision INTEGER,payload TEXT,PRIMARY KEY(owner,id));
      CREATE TABLE IF NOT EXISTS versions(owner TEXT,id TEXT,versionId TEXT,label TEXT,createdAt INTEGER,payload TEXT,PRIMARY KEY(owner,id,versionId));
      CREATE TABLE IF NOT EXISTS preview_marks(owner TEXT,projectId TEXT,sessionId TEXT,previewKey TEXT,markId TEXT,target TEXT,comment TEXT,removed INTEGER,PRIMARY KEY(owner,projectId,sessionId,previewKey,markId));
      CREATE TABLE IF NOT EXISTS project_models(owner TEXT,projectId TEXT,modelId TEXT,metadata TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(owner,projectId,modelId));
      CREATE TABLE IF NOT EXISTS app_data(owner TEXT,id TEXT,scope TEXT,payload TEXT,PRIMARY KEY(owner,id,scope));
    `)
    this.conversations = new FactoryConversations(this.database, join(dirname(root),'harness','sessions'), checkOwner)
  }
  request(method:string,owner:string,id?:string,value?:unknown,catalogReleaseId?:string): unknown {
    const db=this.database
    // A regular chat can author several apps. It must never acquire a factory
    // workspace binding or be redirected on a later history open.
    if(method==='chatLinks' || method==='pendingChatLinks') {
      if(!validChatSession(id))throw Error('对话来源无效。')
      const rows=db.prepare(`SELECT id, kind, value, versionId FROM chat_publications
        WHERE owner=? AND sessionId=? AND confirmed=? ORDER BY rowid DESC`).all(owner,id,method==='chatLinks'?1:0)
      const seen=new Set<string>()
      return rows.flatMap(row=>{
        const projectId=String(row.id)
        if(method==='chatLinks' && seen.has(projectId))return []
        seen.add(projectId)
        return [{id:projectId,source:{kind:row.kind,value:row.value},versionId:row.versionId}]
      })
    }
    if(method==='conversationLocation')return this.conversations.location(owner,id)
    if(method==='list') {
      const records = db.prepare(`
        SELECT p.id, p.name, p.updatedAt, json_extract(p.payload,'$.description') AS description,
          json_extract(p.payload,'$.icon') AS icon, EXISTS (
          SELECT 1 FROM versions v WHERE v.owner=p.owner AND v.id=p.id AND json_extract(v.payload,'$.releaseNumber') IS NOT NULL
        ) AS hasRelease
        FROM projects p WHERE p.owner=? ORDER BY p.updatedAt DESC
      `).all(owner)
      // Match the draft restore order without opening a session or scanning its history.
      const bindings = new Map<string, string[]>()
      for (const row of db.prepare(`SELECT id, sessionId FROM project_conversations
        WHERE owner=? AND draftActiveAt IS NOT NULL ORDER BY draftActiveAt DESC, sessionId`).all(owner)) {
        const id = String(row.id)
        if (!bindings.has(id)) bindings.set(id, [])
        bindings.get(id)!.push(String(row.sessionId))
      }
      return records.map(record => ({...record, hasRelease: Boolean(record.hasRelease),
        draftSessionIds: bindings.get(String(record.id)) ?? []}))
    }
    if(!isFactoryAppId(id))throw Error('无效的应用项目。')
    // A crash can occur after the catalog's atomic rename but before this SQLite
    // acknowledgement. Its persisted pointer identifies the exact snapshot to recover.
    if (catalogReleaseId && uuid.test(catalogReleaseId)) this.confirmRelease(owner,id,catalogReleaseId)
    switch(method){
      case 'listModels':
        return db.prepare("SELECT modelId AS id,json_extract(metadata,'$.name') AS name,length(bytes) AS bytes FROM project_models WHERE owner=? AND projectId=? AND modelId GLOB 'glb-*' ORDER BY rowid").all(owner,id)
      case 'listAssets':
        return db.prepare(`SELECT modelId AS id,json_extract(metadata,'$.name') AS name,length(bytes) AS bytes,
          coalesce(json_extract(metadata,'$.mimeType'),?) AS mimeType FROM project_models WHERE owner=? AND projectId=? ORDER BY rowid`).all(glbMimeType,owner,id)
      case 'readAsset':case 'readModel': {
        const asset=value as {id?:unknown;releaseId?:unknown}|null
        const allowedId=method==='readModel'?factoryModelId:factoryAssetId
        if(typeof asset?.id!=='string' || !allowedId.test(asset.id))throw Error('无效的项目素材。')
        if(asset.releaseId!==undefined && (typeof asset.releaseId!=='string' || !uuid.test(asset.releaseId) ||
          !db.prepare(`SELECT 1 FROM versions v,json_each(coalesce(json_extract(v.payload,'$.assetIds'),json_extract(v.payload,'$.modelIds'))) m
            WHERE v.owner=? AND v.id=? AND v.versionId=? AND json_extract(v.payload,'$.releaseNumber') IS NOT NULL AND m.value=?`).get(owner,id,asset.releaseId,asset.id)))
          throw Error('此发布版本未包含该素材。')
        const stored=db.prepare("SELECT bytes,json_extract(metadata,'$.name') AS name,coalesce(json_extract(metadata,'$.mimeType'),?) AS mimeType FROM project_models WHERE owner=? AND projectId=? AND modelId=?").get(glbMimeType,owner,id,asset.id)
        if(!stored)throw Error('当前项目没有这个素材。')
        return method==='readModel'?stored.bytes:stored
      }
      case 'previewMarks': return factoryPreviewMarkStorage(db,owner,id,value)
      case 'conversations': return this.conversations.list(owner,id,value)
      case 'bindConversation': return this.conversations.bind(owner,id,value)
      case 'rememberConversationView': return this.conversations.rememberView(owner,id,value)
      case 'release': {
        if(value!=null && (typeof value!=='string'||!uuid.test(value)))throw Error('无效的应用版本。')
        return db.prepare(`SELECT versionId, json_extract(payload,'$.releaseNumber') AS releaseNumber,
          json_extract(payload,'$.name') AS name, json_extract(payload,'$.description') AS description,
          json_extract(payload,'$.icon') AS icon FROM versions
          WHERE owner=? AND id=? AND (? IS NULL OR versionId=?) AND json_extract(payload,'$.releaseNumber') IS NOT NULL
          ORDER BY rowid DESC LIMIT 1`).get(owner,id,value??null,value??null)
      }
      case 'load':return decode(db.prepare('SELECT payload FROM projects WHERE owner=? AND id=?').get(owner,id))
      case 'versions':return db.prepare("SELECT versionId,label,createdAt,json_extract(payload,'$.releaseNumber') AS releaseNumber FROM versions WHERE owner=? AND id=? AND json_extract(payload,'$.pendingReleaseNumber') IS NULL ORDER BY createdAt DESC, rowid DESC").all(owner,id)
      case 'version':
        if(typeof value!=='string'||!uuid.test(value))throw Error('无效的应用版本。')
        return decode(db.prepare('SELECT payload FROM versions WHERE owner=? AND id=? AND versionId=?').get(owner,id,value))
      case 'remove':return this.remove(owner,id,value)
      case 'save':return this.save(owner,id,value as Save)
      case 'confirmRelease':
      case 'discardRelease': {
        if (typeof value !== 'string' || !uuid.test(value)) throw Error('无效的应用版本。')
        if (method === 'confirmRelease') this.confirmRelease(owner,id,value)
        else {
          db.prepare("DELETE FROM versions WHERE owner=? AND id=? AND versionId=? AND json_extract(payload,'$.pendingReleaseNumber') IS NOT NULL").run(owner,id,value)
          db.prepare("DELETE FROM chat_publications WHERE owner=? AND id=? AND versionId=? AND confirmed=0").run(owner,id,value)
        }
        return
      }
      case 'readData':case 'updateData':{
        const input=value as {scope?:unknown;change?:AppFactoryStorageChange}|null
        if(!input || (input.scope!=='draft' && input.scope!=='published'))throw Error('应用运行数据范围无效。')
        const entries=decode(db.prepare('SELECT payload FROM app_data WHERE owner=? AND id=? AND scope=?').get(owner,id,input.scope))??{}
        if(method==='readData')return entries
        if (!(id === troyAppId && input.scope === 'published') && !this.hasProject(owner,id)) throw Error('该项目已删除。')
        if(!input.change)throw Error('无效的应用运行数据。')
        const next=applyAppFactoryStorageChange(entries,input.change)
        db.prepare('INSERT OR REPLACE INTO app_data VALUES(?,?,?,?)').run(owner,id,input.scope,JSON.stringify(next))
        return
      }
      default: throw Error('未知的应用项目操作。')
    }
  }
  hasProject(owner:string,id:string) {
    return !!this.database.prepare('SELECT 1 FROM projects WHERE owner=? AND id=?').get(owner,id)
  }
  // Keep the existing blob table, content hashes and version memberships readable across upgrades.
  putAsset(owner:string,id:string,input:{asset:FactoryAssetMetadata;bytes:Buffer}):FactoryAssetReceipt {
    const db=this.database
    db.exec('BEGIN IMMEDIATE')
    try {
      if(!this.hasProject(owner,id))throw Error('请先打开当前账户的应用草稿。')
      const {asset,bytes}=input
      const prior=db.prepare('SELECT metadata FROM project_models WHERE owner=? AND projectId=? AND modelId=?').get(owner,id,asset.id)
      if(!prior)db.prepare('INSERT INTO project_models VALUES(?,?,?,?,?)').run(owner,id,asset.id,JSON.stringify(asset),bytes)
      const stored:FactoryAssetMetadata=prior?{mimeType:glbMimeType,...JSON.parse(String(prior.metadata))}:asset
      const readExample='const blob = await window.odysseyApp.assets.readAsset('+JSON.stringify(stored.id)+');'
      db.exec('COMMIT')
      return {imported:true,reused:!!prior,asset:stored,readExample}
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  putModel(owner:string,id:string,input:{model:FactoryModel;bytes:Buffer}):FactoryModelReceipt {
    const receipt=this.putAsset(owner,id,{asset:input.model,bytes:input.bytes})
    return {imported:true,reused:receipt.reused,model:receipt.asset as FactoryModel,
      readExample:'const bytes = await window.odysseyApp.assets.readModel('+JSON.stringify(receipt.asset.id)+');'}
  }
  private confirmRelease(owner:string,id:string,versionId:string) {
    const db=this.database
    const pending=db.prepare(`SELECT payload FROM versions WHERE owner=? AND id=? AND versionId=?
      AND json_extract(payload,'$.pendingReleaseNumber') IS NOT NULL`).get(owner,id,versionId)
    if(!pending)return
    db.exec('BEGIN IMMEDIATE')
    try {
      const source=db.prepare('SELECT expected FROM chat_publications WHERE owner=? AND id=? AND versionId=? AND confirmed=0').get(owner,id,versionId)
      if(source) {
        // Don't replace a separate draft that the user edited in App Factory.
        const stored=decode(db.prepare('SELECT payload FROM projects WHERE owner=? AND id=?').get(owner,id))
        const previous=db.prepare(`SELECT json_extract(payload,'$.html') AS html FROM versions WHERE owner=? AND id=?
          AND json_extract(payload,'$.releaseNumber') IS NOT NULL ORDER BY rowid DESC LIMIT 1`).get(owner,id)
        if((stored?.revision??0)===source.expected && (!stored || stored.html===previous?.html)) {
          const {name,description,icon,html,board,updatedAt}=decode(pending)
          const revision=Number(source.expected)+1
          const draft={owner,id,name,description,icon,html,board,updatedAt,revision}
          db.prepare('INSERT OR REPLACE INTO projects VALUES(?,?,?,?,?,?)').run(owner,id,name,updatedAt,revision,JSON.stringify(draft))
        }
        db.prepare('UPDATE chat_publications SET confirmed=1 WHERE owner=? AND id=? AND versionId=?').run(owner,id,versionId)
      }
      db.prepare(`UPDATE versions SET payload = json_remove(
        json_set(payload,'$.releaseNumber',json_extract(payload,'$.pendingReleaseNumber')),'$.pendingReleaseNumber')
        WHERE owner=? AND id=? AND versionId=?`).run(owner,id,versionId)
      db.exec('COMMIT')
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  pendingReleaseNumber(owner:string,id:string,versionId:string): number | undefined {
    const row=this.database.prepare("SELECT json_extract(payload,'$.pendingReleaseNumber') AS n FROM versions WHERE owner=? AND id=? AND versionId=?").get(owner,id,versionId)
    return typeof row?.n === 'number' ? row.n : undefined
  }
  private exclusiveChatBuilds(owner:string,id:string) {
    // Derive paths only from host-validated chat releases. A second app or
    // an edited draft can still reference the same immutable build.
    const builds=new Set<string>()
    const localBuild=(html:unknown)=>{
      const ref=parseFactoryBundle(html)
      return ref && /^odyssey-local\/[0-9a-f]{40}$/.test(ref.repo) ? join('bundles',ref.repo,ref.commit) : undefined
    }
    for(const row of this.database.prepare(`SELECT json_extract(v.payload,'$.html') AS html
      FROM versions v JOIN chat_publications c USING(owner,id,versionId) WHERE v.owner=? AND v.id=?`).iterate(owner,id)) {
      const dir=localBuild(row.html)
      if(dir)builds.add(dir)
    }
    if(builds.size) {
      for(const row of this.database.prepare(`SELECT json_extract(payload,'$.html') AS html FROM versions
        WHERE (owner<>? OR id<>?) AND instr(payload,'odyssey-factory-bundle-v1:')
        UNION ALL SELECT json_extract(payload,'$.html') FROM projects
        WHERE (owner<>? OR id<>?) AND instr(payload,'odyssey-factory-bundle-v1:')`).iterate(owner,id,owner,id)) {
        const dir=localBuild(row.html)
        if(dir)builds.delete(dir)
        if(!builds.size)break
      }
    }
    return builds
  }
  private remove(owner:string,id:string,revision:unknown) {
    const db=this.database
    const assets=(idClause:string)=>db.prepare(`
      SELECT DISTINCT json_extract(item.value,'$.asset.id') AS aid FROM
        (SELECT payload FROM projects WHERE owner=? AND id ${idClause} ?
         UNION ALL SELECT payload FROM versions WHERE owner=? AND id ${idClause} ?) docs,
        json_each(docs.payload,'$.board.items') item
      WHERE json_extract(item.value,'$.asset.id') IS NOT NULL
    `).all(owner,id,owner,id).map(row=>String(row.aid))
    db.exec('BEGIN IMMEDIATE')
    let removable:string[], builds:Set<string>
    try {
      const row=db.prepare('SELECT revision FROM projects WHERE owner=? AND id=?').get(owner,id)
      if(!row){db.exec('COMMIT');return}
      if(row.revision!==revision)throw Error('项目已更新，请重新打开项目后删除。')
      builds=this.exclusiveChatBuilds(owner,id)
      const own=assets('='),other=new Set(own.length?assets('<>'):[])
      removable=own.filter(a=>uuid.test(a)&&!other.has(a))
      db.prepare('DELETE FROM chat_publications WHERE owner=? AND id=?').run(owner,id)
      db.prepare('DELETE FROM preview_marks WHERE owner=? AND projectId=?').run(owner,id)
      db.prepare('DELETE FROM project_models WHERE owner=? AND projectId=?').run(owner,id)
      // Deleting the former local project must not delete progress or chats
      // owned by the installed app under the same published identity.
      if (id === troyAppId || id === digitalEfundAppId) {
        db.prepare("DELETE FROM app_data WHERE owner=? AND id=? AND scope='draft'").run(owner,id)
        db.prepare('DELETE FROM project_conversations WHERE owner=? AND id=? AND publishedActiveAt IS NULL').run(owner,id)
        db.prepare("UPDATE project_conversations SET draftActiveAt=NULL, lastView='run' WHERE owner=? AND id=?").run(owner,id)
      } else {
        db.prepare('DELETE FROM app_data WHERE owner=? AND id=?').run(owner,id)
        db.prepare('DELETE FROM project_conversations WHERE owner=? AND id=?').run(owner,id)
      }
      db.prepare('DELETE FROM legacy_factory_conversation_versions WHERE owner=? AND id=?').run(owner,id)
      db.prepare('DELETE FROM versions WHERE owner=? AND id=?').run(owner,id)
      db.prepare('DELETE FROM projects WHERE owner=? AND id=?').run(owner,id)
      db.exec('COMMIT')
    } catch(e){db.exec('ROLLBACK');throw e}
    const dir=join(this.root,'assets',createHash('sha256').update(owner).digest('hex'))
    for(const asset of removable)rmSync(join(dir,asset.toLowerCase()+'.blob'),{force:true})
    for(const relative of builds) {
      try {
        const path=join(realpathSync(this.root),relative)
        if(existsSync(path) && realpathSync(path)===path)rmSync(path,{recursive:true,force:true})
      } catch {console.warn('未能回收本地应用的构建缓存。')}
    }
  }
  private save(owner:string,id:string,input:Save) {
    const p=input?.project, v=input?.snapshot
    if(!p || p.id!==id || p.owner!==owner || !Number.isSafeInteger(input.expected) || input.expected<0 ||
      typeof p.html!=='string' || !validDetails(p) ||
      !Array.isArray(p.board?.items) || !p.board.viewport || !Number.isSafeInteger(p.updatedAt) ||
      (v && (!uuid.test(v.versionId) || typeof v.label!=='string' || v.label.length>256 || !Number.isSafeInteger(v.createdAt) ||
        (v.details && !validDetails(v.details)))))throw Error('项目资料无效。')
    const source=v?.chatSource
    if(source!==undefined && (v?.publish!=='pending' || !validChatSource(source) || !validChatSession(source.sessionId)))
      throw Error('对话来源无效。')
    const revision=input.expected+1
    const payload=JSON.stringify({...p,revision})
    if(Buffer.byteLength(payload)>16*1024*1024)throw Error('单个项目过大，请减少画板内容。')
    const db=this.database
    db.exec('BEGIN IMMEDIATE')
    try{
      const stored=db.prepare('SELECT revision FROM projects WHERE owner=? AND id=?').get(owner,id)
      if((stored?.revision??0)!==input.expected)throw Error('项目已在其他窗口更新，请从最近项目重新打开。')
      if(v?.publish && db.prepare('SELECT 1 FROM chat_publications WHERE owner=? AND id=? AND confirmed=0').get(owner,id))
        throw Error('上一次对话发布尚未完成，请先回到原对话核对。')
      if(source && v) {
        if(stored && !db.prepare('SELECT 1 FROM chat_publications WHERE owner=? AND id=? AND sessionId=? AND confirmed=1').get(owner,id,source.sessionId))
          throw Error('只能更新从当前对话发布的应用。')
        db.prepare(`INSERT INTO chat_publications(owner,id,versionId,sessionId,kind,value,expected)
          VALUES(?,?,?,?,?,?,?)`).run(owner,id,v.versionId,source.sessionId,source.kind,source.value,input.expected)
      } else db.prepare('INSERT OR REPLACE INTO projects VALUES(?,?,?,?,?,?)').run(owner,id,p.name,p.updatedAt,revision,payload)
      if(v) {
        const releaseNumber=v.publish ? Number(db.prepare("SELECT COUNT(*) AS n FROM versions WHERE owner=? AND id=? AND json_extract(payload,'$.releaseNumber') IS NOT NULL").get(owner,id)?.n)+1 : undefined
        const details = v.details && {name:v.details.name,description:v.details.description,icon:v.details.icon}
        // An unacknowledged snapshot is addressable but absent from release history.
        const number = v.publish === 'pending' ? {pendingReleaseNumber:releaseNumber, releaseNumber:undefined} : {releaseNumber}
        const assetIds=db.prepare('SELECT modelId FROM project_models WHERE owner=? AND projectId=? ORDER BY rowid').all(owner,id).map(row=>String(row.modelId))
        const modelIds=assetIds.filter(value=>factoryModelId.test(value))
        const version={...p,...details,assetIds,modelIds,createdAt:v.createdAt,versionId:v.versionId,label:v.label,...number}
        db.prepare('INSERT INTO versions VALUES(?,?,?,?,?,?)').run(owner,id,v.versionId,v.label,v.createdAt,JSON.stringify(version))
      }
      db.exec('COMMIT')
      return revision
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  allowsBundle({owner, projectId, scope, ref}: FactoryBundleRequest) {
    const marker = serializeFactoryBundle(ref)
    const sql = scope === 'draft'
      ? "SELECT 1 FROM projects WHERE owner=? AND id=? AND json_extract(payload,'$.html')=?"
      : "SELECT 1 FROM versions WHERE owner=? AND id=? AND json_extract(payload,'$.releaseNumber') IS NOT NULL AND json_extract(payload,'$.html')=? LIMIT 1"
    return !!this.database.prepare(sql).get(owner, projectId, marker)
  }
  projectForGoal(owner:string,sessionId:string) {
    const row=this.database.prepare('SELECT c.id FROM project_conversations c JOIN projects p USING(owner,id) WHERE c.owner=? AND c.sessionId=? AND c.confirmed=1').get(owner,sessionId)
    return typeof row?.id==='string'?row.id:undefined
  }
  close(){this.database.close()}
}
export function registerFactoryProjects(ipc:IpcMain,getWindow:()=>TrustedWindow|undefined,userData:string,getProfile:()=>string|null,reviews?:ChatAppReviews,
  onRemoved?:(owner:string,id:string)=>Promise<void>|undefined) {
  let store:FactoryProjectStore|undefined
  const checkOwner = (owner: string) => {
    if(!owner || owner!==getProfile())throw Error('当前账户已切换，请重新打开项目。')
  }
  const projects = () => store ??= new FactoryProjectStore(join(userData,'app-factory'),checkOwner)
  registerTrustedMainWindowHandler(ipc,'app-factory:project',getWindow,(_e,method:string,owner:string,id?:string,value?:unknown,catalogReleaseId?:string)=>{
    checkOwner(owner)
    const save=method==='save' ? value as Save | undefined : undefined
    const snapshot=save?.snapshot
    if (snapshot?.chatSource && !reviews?.canPublish(owner,snapshot.previewId??'',snapshot.chatSource,save!.project?.html))
      throw Error('应用预览已过期，请在原对话重新发布。')
    const result=projects().request(method,owner,id,value,catalogReleaseId)
    if(method==='remove' && id && onRemoved)return onRemoved(owner,id)
    return result
  })
  const imports = new Map<string,AbortController>()
  registerTrustedMainWindowHandler(ipc,'app-factory:model-cancel',getWindow,(_event,id:unknown)=>{
    if(typeof id==='string')imports.get(id)?.abort()
  })
  registerTrustedMainWindowHandler(ipc,'app-factory:model-import',getWindow,async(event,request:{jobId:string;owner:string;projectId:string;input:FactoryAssetInput;operation?:'import_asset'|'import_model'})=>{
    checkOwner(request?.owner)
    const {jobId,owner,projectId,input}=request
    if(!isFactoryAppId(projectId)||typeof jobId!=='string'||!uuid.test(jobId)||imports.has(jobId)||!projects().hasProject(owner,projectId))throw Error('当前应用草稿或导入请求无效。')
    const abort=new AbortController(),contents=event.sender
    const stop=()=>abort.abort()
    const navigate=(details:Electron.Event<Electron.WebContentsDidStartNavigationEventParams>)=>{
      if(details.isMainFrame&&!details.isSameDocument)stop()
    }
    imports.set(jobId,abort)
    contents.once('destroyed',stop)
    contents.on('did-start-navigation',navigate)
    try {
      const file=request.operation==='import_asset'?await downloadFactoryAsset(input,abort.signal):await downloadFactoryModel(input,abort.signal)
      abort.signal.throwIfAborted()
      checkOwner(owner)
      return 'asset' in file?projects().putAsset(owner,projectId,file):projects().putModel(owner,projectId,file)
    }finally{
      contents.removeListener('destroyed',stop)
      contents.removeListener('did-start-navigation',navigate)
      imports.delete(jobId)
    }
  })
  return {
    officeStore: () => projects().office,
    athenaDrafts() {
      const owner = getProfile()
      if (!owner) throw Error('应用工厂账号不可用。')
      return (projects().request('list', owner) as Array<{ id: string; name: string; description: string; hasRelease: boolean }>).slice(0, 30)
        .map(({ id, name, description, hasRelease }) => ({ id, name, description, hasRelease }))
    },
    createAthenaDraft(input: Record<string, unknown>) {
      const owner = getProfile()
      const { name, description = '', html } = input
      if (!owner || typeof name !== 'string' || !name.trim() || name.length > 120 || typeof description !== 'string' || description.length > 1024 ||
          typeof html !== 'string' || !html.trim() || html.length > 100_000) throw Error('应用草稿参数无效。')
      const id = 'factory-app-' + randomUUID()
      const project = { id, owner, name: name.trim(), description, icon: '', html, board: { items: [], viewport: { x: 0, y: 0, zoom: 1 } }, revision: 0, updatedAt: Date.now() }
      const revision = projects().request('save', owner, id, { project, expected: 0 })
      return { id, name: project.name, revision }
    },
    conversationLocation: (owner:string,sessionId:string): FactoryConversationLocation | undefined => {
      checkOwner(owner)
      if (!store && !existsSync(join(userData,'app-factory','projects.sqlite'))) return
      return projects().request('conversationLocation',owner,sessionId) as FactoryConversationLocation | undefined
    },
    goalScope: (sessionId:string) => {
      const owner=getProfile()
      if(!owner || !store && !existsSync(join(userData,'app-factory','projects.sqlite')))return
      const projectId=projects().projectForGoal(owner,sessionId)
      return projectId ? {owner,projectId} : undefined
    },
    pendingReleaseNumber: (owner:string,id:string,versionId:string) => projects().pendingReleaseNumber(owner,id,versionId),
    allowsAi: ({ owner, projectId, releaseId }: FactoryAiProject) => {
      if (owner !== getProfile()) return false
      return releaseId ? !!projects().request('release', owner, projectId, releaseId) : projects().hasProject(owner, projectId)
    },
    allowsBundle: (request:FactoryBundleRequest) => request.owner === getProfile() && projects().allowsBundle(request)
  }
}
