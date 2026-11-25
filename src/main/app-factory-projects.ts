import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
import type { ProjectDraft, ProjectVersion } from '../shared/app-factory-projects'
import { applyAppFactoryStorageChange, type AppFactoryStorageChange } from '../shared/app-factory-storage'
import { isFactoryAppId } from '../shared/navigation-shortcuts'
import { registerTrustedMainWindowHandler, type TrustedWindow } from './ipc-trust'

type SavedVersion = Pick<ProjectVersion, 'createdAt'|'versionId'|'label'> & {publish?:boolean}
type Save = { project:ProjectDraft; expected:number; snapshot?:SavedVersion }
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const decode = (row?: Record<string,unknown>) => row ? JSON.parse(String(row.payload)) : undefined

/** The Harness port changes on restart. Store app documents under Electron's stable
 * userData directory; both the draft and its immutable checkpoint commit together. */
export class FactoryProjectStore {
  private database: DatabaseSync
  constructor(root:string) {
    mkdirSync(root,{recursive:true,mode:0o700})
    this.database=new DatabaseSync(join(root,'projects.sqlite'))
    this.database.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS projects(owner TEXT,id TEXT,name TEXT,updatedAt INTEGER,revision INTEGER,payload TEXT,PRIMARY KEY(owner,id));
      CREATE TABLE IF NOT EXISTS versions(owner TEXT,id TEXT,versionId TEXT,label TEXT,createdAt INTEGER,payload TEXT,PRIMARY KEY(owner,id,versionId));
      CREATE TABLE IF NOT EXISTS app_data(owner TEXT,id TEXT,scope TEXT,payload TEXT,PRIMARY KEY(owner,id,scope));
    `)
  }
  request(method:string,owner:string,id?:string,value?:unknown): unknown {
    const db=this.database
    if(method==='list')return db.prepare('SELECT id,name,updatedAt FROM projects WHERE owner=? ORDER BY updatedAt DESC').all(owner)
    if(!isFactoryAppId(id))throw Error('无效的应用项目。')
    switch(method){
      case 'load':return decode(db.prepare('SELECT payload FROM projects WHERE owner=? AND id=?').get(owner,id))
      case 'versions':return db.prepare("SELECT versionId,label,createdAt,json_extract(payload,'$.releaseNumber') AS releaseNumber FROM versions WHERE owner=? AND id=? ORDER BY createdAt DESC, rowid DESC").all(owner,id)
      case 'version':
        if(typeof value!=='string'||!uuid.test(value))throw Error('无效的应用版本。')
        return decode(db.prepare('SELECT payload FROM versions WHERE owner=? AND id=? AND versionId=?').get(owner,id,value))
      case 'save':return this.save(owner,id,value as Save)
      case 'readData':case 'updateData':{
        const input=value as {scope?:unknown;change?:AppFactoryStorageChange}|null
        if(!input || (input.scope!=='draft' && input.scope!=='published'))throw Error('应用运行数据范围无效。')
        const entries=decode(db.prepare('SELECT payload FROM app_data WHERE owner=? AND id=? AND scope=?').get(owner,id,input.scope))??{}
        if(method==='readData')return entries
        if(!input.change)throw Error('无效的应用运行数据。')
        const next=applyAppFactoryStorageChange(entries,input.change)
        db.prepare('INSERT OR REPLACE INTO app_data VALUES(?,?,?,?)').run(owner,id,input.scope,JSON.stringify(next))
        return
      }
      default: throw Error('未知的应用项目操作。')
    }
  }
  private save(owner:string,id:string,input:Save) {
    const p=input?.project, v=input?.snapshot
    if(!p || p.id!==id || p.owner!==owner || !Number.isSafeInteger(input.expected) || input.expected<0 ||
      typeof p.html!=='string' || typeof p.name!=='string' || p.name.length>128 || typeof p.description!=='string' ||
      p.description.length>4096 || typeof p.icon!=='string' || p.icon.length>32768 ||
      !Array.isArray(p.board?.items) || !p.board.viewport || !Number.isSafeInteger(p.updatedAt) ||
      (v && (!uuid.test(v.versionId) || typeof v.label!=='string' || v.label.length>256 || !Number.isSafeInteger(v.createdAt))))throw Error('项目资料无效。')
    const revision=input.expected+1
    const payload=JSON.stringify({...p,revision})
    if(Buffer.byteLength(payload)>16*1024*1024)throw Error('单个项目过大，请减少画板内容。')
    const db=this.database
    db.exec('BEGIN IMMEDIATE')
    try{
      const stored=db.prepare('SELECT revision FROM projects WHERE owner=? AND id=?').get(owner,id)
      if((stored?.revision??0)!==input.expected)throw Error('项目已在其他窗口更新，请从最近项目重新打开。')
      db.prepare('INSERT OR REPLACE INTO projects VALUES(?,?,?,?,?,?)').run(owner,id,p.name,p.updatedAt,revision,payload)
      if(v) {
        const releaseNumber=v.publish ? Number(db.prepare("SELECT COUNT(*) AS n FROM versions WHERE owner=? AND id=? AND json_extract(payload,'$.releaseNumber') IS NOT NULL").get(owner,id)?.n)+1 : undefined
        const version={...p,createdAt:v.createdAt,versionId:v.versionId,label:v.label,releaseNumber}
        db.prepare('INSERT INTO versions VALUES(?,?,?,?,?,?)').run(owner,id,v.versionId,v.label,v.createdAt,JSON.stringify(version))
      }
      db.exec('COMMIT')
      return revision
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  close(){this.database.close()}
}
export function registerFactoryProjects(ipc:IpcMain,getWindow:()=>TrustedWindow|undefined,userData:string,getProfile:()=>string|null) {
  let store:FactoryProjectStore|undefined
  registerTrustedMainWindowHandler(ipc,'app-factory:project',getWindow,(_e,method:string,owner:string,id?:string,value?:unknown)=>{
    if(!owner || owner!==getProfile())throw Error('当前账户已切换，请重新打开项目。')
    store??=new FactoryProjectStore(join(userData,'app-factory'))
    return store.request(method,owner,id,value)
  })
}
