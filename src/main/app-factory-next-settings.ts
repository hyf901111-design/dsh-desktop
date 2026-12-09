import {createHash} from 'node:crypto'
import {constants} from 'node:fs'
import {open,realpath,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'

export type FactoryNextSettings = {env:Record<string,string>; socket?:string; scripts?:string[]; frames?:string[]; upstreams?:string[]}

function approvedOrigins(values:unknown):string[] {
  if(values===undefined)return []
  if(!Array.isArray(values) || values.length>12)throw Error('预览资源来源无效。')
  return values.map(value=>{
    const url=new URL(value)
    if(url.protocol!=='https:' || url.origin!==value || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
      /(?:^|\.)(?:localhost|local|internal)$/.test(url.hostname) || url.port)throw Error('资源来源需要完整的公共 HTTPS 域名。')
    return url.origin
  })
}

export async function readFactoryNextSettings(root:string,host:string,commit:string):Promise<FactoryNextSettings> {
  const directory=join(dirname(root),'runtime-settings',host)
  const file=join(directory,commit+'.json')
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW).catch((error:NodeJS.ErrnoException)=>{
    if(error.code!=='ENOENT')throw error
  })
  if(!handle)return {env:{}}
  try {
    const info=await handle.stat()
    if(!info.isFile() || info.size>32768 || (info.mode&0o077)!==0 ||
      info.uid!==process.getuid?.() || await realpath(file)!==file)throw Error('Next.js 项目设置需要当前用户拥有的私有文件（权限 600）。')
    const settings=JSON.parse(await handle.readFile('utf8'))
    if(!settings || typeof settings!=='object' || Array.isArray(settings))throw Error('Next.js 项目设置格式无效。')
    const values=settings.env??{}
    if(!values || typeof values!=='object' || Array.isArray(values) || Object.keys(values).length>64)throw Error('项目服务环境变量无效。')
    const env:Record<string,string>=Object.create(null)
    for(const [key,value] of Object.entries(values)){
      if(!/^[A-Z][A-Z0-9_]{0,99}$/.test(key) || /^(?:NODE_|NEXT_PRIVATE_|DYLD_|LD_|UV_|NPM_|SSL_|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$|NO_PROXY$|PATH$|HOME$|TMPDIR$|PORT$|HOSTNAME$)/.test(key) ||
        typeof value!=='string' || value.includes('\0') || value.length>8192)throw Error('项目服务环境变量名称或内容无效。')
      env[key]=value
    }
    const result:FactoryNextSettings={env,scripts:approvedOrigins(settings.scripts),frames:approvedOrigins(settings.frames),upstreams:approvedOrigins(settings.upstreams)}
    if(settings.localService===true){
      const key=createHash('sha256').update(JSON.stringify([root,host,commit])).digest('hex').slice(0,32)
      const parent=join(process.platform==='linux'?tmpdir():'/private/tmp','ework-service-'+key)
      const socket=join(parent,'service.sock')
      const dir=await stat(parent)
      if(dir.uid!==process.getuid?.() || (dir.mode&0o077)!==0 || await realpath(socket)!==socket ||
        !(await stat(socket)).isSocket())throw Error('该项目的本地数据服务未就绪。')
      result.socket=socket
    }
    return result
  } finally {await handle.close()}
}
