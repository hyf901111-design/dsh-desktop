import {createHash} from 'node:crypto'
import {readFile,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {brotliDecompress} from 'node:zlib'
import type {IpcMain} from 'electron'
import library from '../../packages/dsh-research-task-runtime/app-factory-preview-library.json'
import {registerTrustedMainWindowHandler,type TrustedWindow} from './ipc-trust'

const decompress=promisify(brotliDecompress)

export class FactoryPreviewLibraryStore {
  private cached?:Promise<string>
  private readonly file:string

  constructor(directory:string) {
    this.file=join(directory,library.file)
  }

  async list(){
    const file=await stat(this.file).catch(()=>undefined)
    return file?.isFile()&&file.size===library.compressedBytes?[{id:library.id,version:library.version}]:[]
  }

  async read(id:unknown):Promise<string>{
    if(id!==library.id)throw Error('当前客户端没有此离线预览库。')
    this.cached??=this.load().catch(error=>{
      this.cached=undefined
      throw error
    })
    return this.cached
  }

  private async load(){
    const installed=await this.list()
    if(!installed.length)throw Error('当前客户端的离线预览库文件无法读取。')
    const packed=await readFile(this.file).catch(()=>{throw Error('当前客户端的离线预览库文件无法读取。')})
    if(packed.length!==library.compressedBytes||createHash('sha256').update(packed).digest('hex')!==library.sha256)
      throw Error('本地预览库文件校验失败。')
    return (await decompress(packed,{maxOutputLength:4*1024*1024})).toString('utf8')
  }
}

export function registerFactoryPreviewLibraries(ipc:IpcMain,getWindow:()=>TrustedWindow|undefined,directory:string) {
  const store=new FactoryPreviewLibraryStore(directory)
  registerTrustedMainWindowHandler(ipc,'app-factory:libraries',getWindow,()=>store.list())
  registerTrustedMainWindowHandler(ipc,'app-factory:library-read',getWindow,(_event,id:unknown)=>store.read(id))
}
