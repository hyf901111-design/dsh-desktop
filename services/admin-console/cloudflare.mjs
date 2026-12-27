import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run=promisify(execFile)
const configUrl=new URL('../fund-data/wrangler.jsonc',import.meta.url)
function quotaConflict(errors) {
  for(const error of errors||[]){
    const code=error?.message?.match(/\bAI_QUOTA_(?:SETTINGS_)?STALE\b/)?.[0]
    if(code)throw Error(code)
  }
}

export async function createCloudflareDatabase() {
  const config=JSON.parse(await readFile(configUrl,'utf8'))
  const accountId=config.account_id,binding=config.d1_databases.find(d=>d.binding==='ACCOUNTS_DB')
  if(accountId!=='d5e49bcb8e44fb51208bd0023bb9ee01'||binding?.database_name!=='sherlock-accounts'||binding.database_id!=='1a60b58b-7926-4287-b6ff-c6e84e12827d')throw Error('生产数据库配置与已核实目标不一致')
  const authPaths=[join(homedir(),'Library/Preferences/.wrangler/config/default.toml'),join(homedir(),'.config/.wrangler/config/default.toml'),join(homedir(),'.wrangler/config/default.toml')]
  async function token() {
    if(process.env.CLOUDFLARE_API_TOKEN)return process.env.CLOUDFLARE_API_TOKEN
    for(const path of authPaths){try{const data=await readFile(path,'utf8'),t=data.match(/^oauth_token\s*=\s*"([^"\r\n]+)"/m)?.[1];if(t)return t}catch{}}
    throw Error('未找到本机 Cloudflare 登录，请先运行 wrangler login')
  }
  async function api(path,body,retry=true) {
    const response=await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}${path}`,{method:body?'POST':'GET',headers:{authorization:`Bearer ${await token()}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000),redirect:'error'})
    if((response.status===401||response.status===403)&&retry&&!process.env.CLOUDFLARE_API_TOKEN){
      await run(process.execPath,[new URL('../../node_modules/wrangler/bin/wrangler.js',configUrl).pathname,'whoami','--config',configUrl.pathname],{timeout:45000,maxBuffer:128*1024})
      return api(path,body,false)
    }
    const data=await response.json()
    if(!response.ok||!data.success){quotaConflict(data.errors);throw Error('Cloudflare 数据库请求失败，请检查本机登录或稍后重试')}
    return data.result
  }
  const info=await api(`/d1/database/${binding.database_id}`)
  if(info.name!=='sherlock-accounts')throw Error('数据库归属校验失败')
  async function query(statements) {
    const result=await api(`/d1/database/${binding.database_id}/query`,{batch:statements.map(s=>({sql:s.sql,params:s.params}))})
    if(!Array.isArray(result)||result.some(r=>!r.success))throw Error('数据库查询未能确认完成')
    return result
  }
  class Statement {
    constructor(sql,params=[]){this.sql=sql;this.params=params}
    bind(...params){return new Statement(this.sql,params)}
    async all(){return (await query([this]))[0]}
    async run(){return this.all()}
    async first(){return (await this.all()).results[0]??null}
  }
  // The loopback admin uses the same private objects as the hosted console.
  // Never accept a caller-selected bucket, origin or arbitrary object path.
  async function object(key,method,body,type) {
    if(!/^town\/[a-f0-9-]{36}$/.test(key))throw Error('无效的电子屏素材')
    const url=`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/ework-town-media/objects/${key}`
    const res=await fetch(url,{method,body,headers:{authorization:'Bearer '+await token(),...(type&&{'content-type':type})}})
    if(method==='GET' && res.status===404)return null
    if(!res.ok)throw Error('无法访问电子屏素材')
    if(method==='GET'){
      const blob=await res.blob()
      return {body:blob.stream(),size:blob.size}
    }
    await res.body?.cancel()
  }
  const townMedia={
    get:key=>object(key,'GET'),
    put:async(key,body,options)=>object(key,'PUT',await new Response(body).blob(),options.httpMetadata.contentType),
    delete:key=>object(key,'DELETE'),
  }
  return {prepare:sql=>new Statement(sql),batch:query,exec:sql=>query([new Statement(sql)]),environment:'production',label:'生产数据库',name:binding.database_name,townMedia}
}
