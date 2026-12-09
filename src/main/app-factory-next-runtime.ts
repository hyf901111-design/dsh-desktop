import type {CookieJar} from 'tough-cookie'
import {openFactoryHttpsProxy,forwardFactoryLinuxProxy} from './app-factory-next-proxy'
import type {FactoryNextSettings} from './app-factory-next-settings'
import {spawn, type ChildProcess, type ChildProcessWithoutNullStreams} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdir, mkdtemp, realpath, rm} from 'node:fs/promises'
import {request as httpRequest} from 'node:http'
import {tmpdir} from 'node:os'
import {join, dirname} from 'node:path'
import {Readable, Transform} from 'node:stream'
import {factoryProcessSandbox} from './app-factory-build'
import {factoryLinuxSandbox,factoryLinuxSandboxArguments} from './app-factory-linux-sandbox'
import {FactoryWindowsSandbox,factoryWindowsSandboxPath,stageFactoryWindowsTools,stopFactoryWindowsProcess} from './app-factory-windows-sandbox'

// Serialized into a restricted Node process. Only the main process owns the
// enclosing directory. No HTTP port or Electron API is exposed to the site.
async function serveNext() {
  // Forked server workers must not replay this bootstrap or bind its socket.
  process.execArgv = []
  const fs = process.getBuiltinModule('fs') as typeof import('node:fs')
  const http = process.getBuiltinModule('http') as typeof import('node:http')
  const dir = process.cwd()
  const config = JSON.parse(fs.readFileSync('.next/required-server-files.json','utf8')).config
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config)
  const modules=process.getBuiltinModule('module') as typeof import('node:module')
  const app = modules.createRequire(dir+'/package.json')('next')({dev:false,dir,conf:config,hostname:'localhost',port:3000})
  await app.prepare()
  const handler = app.getRequestHandler()
  const pipeToken = process.argv[2]
  const server = http.createServer((req,res)=>{
    if(pipeToken && req.headers['x-ework-private-pipe']!==pipeToken) {
      req.resume()
      res.writeHead(403).end()
      return
    }
    delete req.headers['x-ework-private-pipe']
    return handler(req,res)
  })
  if(pipeToken) {
    server.listen(process.argv[1],()=>process.stdout.write('EWORK_FACTORY_READY '+pipeToken+'\n'))
  } else {
    process.stdin.resume()
    process.stdin.once('end', () => process.exit(0))
    server.listen(process.argv[1], () => fs.writeSync(3, 'ready'))
  }
}

type Instance = {socket:string; child:ChildProcess; stop:()=>void; pipeToken?:string}
type Slot = {site:string; instance:Promise<Instance>; touched:number; active:number; close:()=>void}
const startupLimit = 45000
const bodyLimit = 16 * 1024 * 1024
const responseLimit = 80 * 1024 * 1024

async function launch(site:string,node:string,signal:AbortSignal,settings:FactoryNextSettings):Promise<Instance> {
  if(process.platform==='win32')return launchWindows(site,node,signal,settings)
  const linux=process.platform==='linux'
  if(!linux && process.platform!=='darwin')throw Error('此系统尚未提供受隔离的 Next.js 本地预览。')
  const scratch=await realpath(await mkdtemp(join(linux?tmpdir():'/private/tmp','ework-next-')))
  const socket=join(scratch,'preview.sock')
  let child:ChildProcess|undefined
  let proxy:Awaited<ReturnType<typeof openFactoryHttpsProxy>>|undefined
  const stop=()=>{if(child?.pid)try{process.kill(-child.pid,'SIGKILL')}catch{}}
  try {
    signal.throwIfAborted()
    if(settings.upstreams?.length)proxy=await openFactoryHttpsProxy(settings.upstreams,linux?join(scratch,'upstream.sock'):undefined)
    signal.throwIfAborted()
    const endpoint=proxy?'http://127.0.0.1:'+proxy.port:undefined
    const prefix=linux
      ? factoryLinuxSandboxArguments(site,node,scratch,[site,...(settings.socket?[settings.socket]:[])])
      : ['-p',factoryProcessSandbox(site,node,site,false,scratch,[
        ...(proxy?['(allow network-outbound (remote tcp "localhost:'+proxy.port+'"))']:[]),
        ...(settings.socket?['(allow network-outbound (literal '+JSON.stringify(settings.socket)+'))']:[]),
        '(deny file-write* (require-all (subpath '+JSON.stringify(scratch)+') (require-not (literal '+JSON.stringify(socket)+'))))',
        '(allow network-bind network-inbound (literal '+JSON.stringify(socket)+'))'
      ]),node]
    const start=proxy?.socketPath
      ? `(${forwardFactoryLinuxProxy.toString()})(${JSON.stringify(proxy.socketPath)}, ${proxy.port}).then(${serveNext.toString()})`
      : `(${serveNext.toString()})()`
    child=spawn(linux?factoryLinuxSandbox:'/usr/bin/sandbox-exec',[...prefix,'-e',start+'.catch(e=>{console.error(e);process.exit(1)})',socket],{
      cwd:site,detached:true,stdio:['pipe','ignore','pipe','pipe'],
      env:{...settings.env,...(endpoint && {HTTPS_PROXY:endpoint,HTTP_PROXY:endpoint,NODE_USE_ENV_PROXY:'1'}),HOME:scratch,TMPDIR:scratch,PATH:dirname(node),NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}
    })
    child.once('close',()=>{proxy?.close();stop();void rm(scratch,{recursive:true,force:true}).catch(()=>{})})
    let tail=''
    child.stderr!.on('data',data=>{
      tail=(tail+data.toString()).slice(-1200)
      for(const value of Object.values(settings.env))if(value)tail=tail.split(value).join('***')
    })
    await new Promise<void>((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('Next.js 服务启动超时。')),startupLimit)
      const cancel=()=>fail(Error('Next.js 预览已关闭。'))
      const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
      signal.addEventListener('abort',cancel,{once:true})
      child!.once('error',e=>{cleanup();fail(e)})
      child!.once('exit',()=>{cleanup();fail(Error('Next.js 服务停止。'+tail))})
      ;(child!.stdio[3] as Readable).once('data',data=>{cleanup();data.toString()==='ready'?ok():fail(Error('Next.js 服务启动响应异常。'))})
    })
    signal.throwIfAborted()
    return {socket,child,stop}
  } catch(e) {
    proxy?.close();stop();if(!child?.pid)await rm(scratch,{recursive:true,force:true})
    throw e
  }
}

async function launchWindows(site:string,node:string,signal:AbortSignal,settings:FactoryNextSettings):Promise<Instance> {
  if(settings.socket || settings.upstreams?.length)throw Error('Windows Next.js 本地预览暂不支持项目服务连接。')
  const sandbox = new FactoryWindowsSandbox(factoryWindowsSandboxPath())
  const scratch = await realpath(await mkdtemp(join(tmpdir(),'ework-next-')))
  const home = join(scratch,'home')
  const stem = 'EWork-Next-'+randomBytes(16).toString('hex')
  const pipeToken = randomBytes(32).toString('hex')
  let child: ChildProcessWithoutNullStreams | undefined
  let siteGranted=false
  const cleanup = async () => {
    await Promise.allSettled([rm(scratch,{recursive:true,force:true,maxRetries:4}),...(siteGranted?[sandbox.revoke(site)]:[])])
  }
  const stop=()=>{if(child)stopFactoryWindowsProcess(child)}
  try {
    signal.throwIfAborted()
    await sandbox.grant(scratch,'read')
    await mkdir(home)
    await sandbox.grant(home,'write')
    const staged = await stageFactoryWindowsTools(join(scratch,'runtime'),node)
    signal.throwIfAborted()
    await sandbox.grant(site,'read')
    siteGranted=true
    signal.throwIfAborted()
    child=sandbox.run(site,staged.node,[
      '-e','('+serveNext.toString()+')().catch(e=>{console.error(e);process.exit(1)})',
      '\\\\.\\pipe\\LOCAL\\'+stem,pipeToken
    ], {...settings.env,HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TMPDIR:home,TEMP:home,TMP:home,
      NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}, {pipe:stem})
    child.once('close',()=>void cleanup())
    let tail=''
    child.stderr.on('data',data=>{
      tail=(tail+data.toString()).slice(-1200)
      for(const value of Object.values(settings.env))if(value)tail=tail.split(value).join('***')
      tail=tail.split(pipeToken).join('***')
    })
    const socket=await new Promise<string>((resolve,reject)=>{
      const process=child!
      let pending='', found:string|undefined
      const pipePrefix='EWORK_FACTORY_PIPE '
      const status='EWORK_FACTORY_READY '+pipeToken
      const onData=(chunk:Buffer)=>{
        const lines=(pending+chunk.toString()).split('\n')
        pending=lines.pop()!.slice(-1024)
        for(const line of lines) {
          const value=line.trimEnd()
          if(!found && value.startsWith(pipePrefix)) {
            const path=value.slice(pipePrefix.length)
            if(!/^\\\\\.\\pipe\\Sessions\\\d+\\AppContainerNamedObjects\\S-1-15-2-(?:\d+-){6}\d+\\EWork-Next-[a-f0-9]{32}$/.test(path) || !path.endsWith('\\'+stem)) {
              finish(Error('Next.js Windows 私有管道地址无效。'))
              return
            }
            found=path
          }
          if(value===status) {
            finish(found?undefined:Error('Next.js Windows 私有管道未就绪。'))
            return
          }
        }
      }
      const onError=(error:Error)=>finish(error)
      const onExit=()=>finish(Error('Next.js 服务停止。'+tail))
      const onAbort=()=>finish(Error('Next.js 预览已关闭。'))
      const timer=setTimeout(()=>finish(Error('Next.js 服务启动超时。')),startupLimit)
      function finish(error?:Error) {
        clearTimeout(timer)
        process.stdout.off('data',onData)
        process.stdout.resume()
        process.off('error',onError)
        process.off('exit',onExit)
        signal.removeEventListener('abort',onAbort)
        if(error)reject(error)
        else resolve(found!)
      }
      signal.addEventListener('abort',onAbort,{once:true})
      process.once('error',onError)
      process.once('exit',onExit)
      process.stdout.on('data',onData)
    })
    signal.throwIfAborted()
    return {socket,child,stop,pipeToken}
  } catch(error) {
    if(child)stop()
    else await cleanup()
    throw error
  }
}

const requestHeaders=['accept','accept-language','content-type','cookie','if-none-match','if-modified-since','range',
  'next-action','next-router-state-tree','next-router-prefetch','next-router-segment-prefetch','next-url','rsc']
const responseHeaders=['content-type','content-language','etag','last-modified','content-range','accept-ranges','vary','x-action-redirect','x-nextjs-redirect']

function limitBytes(limit:number) {
  let total=0
  return new Transform({transform(chunk,_encoding,done){
    total+=chunk.length
    if(total>limit)done(Error('Next.js 预览数据超出限制。'))
    else done(null,chunk)
  }})
}

export class FactoryNextRuntime {
  private slots=new Map<string,Slot>()
  private timer:ReturnType<typeof setInterval>
  constructor(private nodePath:string,private isActive:(host:string)=>boolean) {
    this.timer=setInterval(()=>{
      for(const [key,slot] of this.slots)
        if(!this.isActive(key) || (!slot.active && Date.now()-slot.touched>10*60*1000))this.close(key)
    },30000)
    this.timer.unref()
  }
  close(key:string) {
    const slot=this.slots.get(key)
    if(slot){this.slots.delete(key);slot.close()}
  }
  dispose(){clearInterval(this.timer);for(const key of this.slots.keys())this.close(key)}
  private slot(key:string,site:string,settings:FactoryNextSettings) {
    const existing=this.slots.get(key)
    if(existing?.site===site)return existing
    this.close(key)
    if(this.slots.size>=8){
      const idle=[...this.slots].filter(([,s])=>s.active===0).sort((a,b)=>a[1].touched-b[1].touched)[0]
      if(!idle)throw Error('已达到同时运行的 Next.js 预览数量。')
      this.close(idle[0])
    }
    const abort=new AbortController()
    const instance=realpath(this.nodePath).then(node=>launch(site,node,abort.signal,settings))
    const slot={instance,site,touched:Date.now(),active:0,close:()=>{
      abort.abort();void instance.then(service=>service.stop(),()=>{})
    }}
    this.slots.set(key,slot)
    const drop=()=>{if(this.slots.get(key)===slot)this.slots.delete(key)}
    void instance.then(s=>s.child.once('exit',drop),drop)
    return slot
  }
  async prepare(key:string,site:string,settings:FactoryNextSettings) {await this.slot(key,site,settings).instance}
  async forward(key:string,site:string,url:URL,req:Request,settings:FactoryNextSettings,cookies?:CookieJar):Promise<Response> {
    const slot=this.slot(key,site,settings)
    slot.active++
    let finished=false
    const done=()=>{if(!finished){finished=true;slot.active--;slot.touched=Date.now()}}
    try{
      const server=await slot.instance
      if(!this.isActive(key) || this.slots.get(key)!==slot)throw Error('应用预览已关闭。')
      const headers:Record<string,string>={host:'localhost:3000','accept-encoding':'identity'}
      for(const name of requestHeaders){const value=req.headers.get(name);if(value)headers[name]=value}
      if(server.pipeToken)headers['x-ework-private-pipe']=server.pipeToken
      if(req.headers.has('origin'))headers.origin='http://localhost:3000'
      // Chromium does not persist cookies for an embedded custom-scheme document.
      // The registry grants a private jar only to the verified project frame.
      const cookieUrl='https://localhost'+url.pathname
      if(cookies) {
        const saved=cookies.getCookieStringSync(cookieUrl)
        if(saved)headers.cookie=saved
      }
      const path=url.pathname+url.search
      if(path.startsWith('//') || path.includes('\\'))throw Error('预览请求路径无效。')
      return await new Promise<Response>((resolve,reject)=>{
        const upstream=httpRequest({socketPath:server.socket,path,method:req.method,headers,signal:req.signal},res=>{
          res.once('close',done)
          try {
            const status=res.statusCode??502
            const outgoing=new Headers()
            for(const name of responseHeaders){const value=res.headers[name];if(typeof value==='string')outgoing.set(name,value)}
            if(res.headers.location){
              const target=new URL(res.headers.location,'http://localhost:3000')
              if(target.origin!=='http://localhost:3000'){res.resume();resolve(new Response(null,{status:403}));return}
              outgoing.set('location',target.pathname+target.search+target.hash)
            }
            for(const cookie of res.headers['set-cookie']??[])cookies?.setCookieSync(cookie,cookieUrl,{ignoreError:true})
            const empty=req.method==='HEAD'||[204,205,304].includes(status)
            if(empty)res.resume()
            const stream=limitBytes(responseLimit)
            if(!empty){res.on('error',e=>stream.destroy(e));stream.once('close',()=>res.destroy());res.pipe(stream)}
            resolve(new Response(empty?null:Readable.toWeb(stream) as ReadableStream<Uint8Array>,{status,headers:outgoing}))
          }catch(error){res.destroy();reject(error)}
        })
        upstream.setTimeout(45000,()=>upstream.destroy(Error('Next.js 服务响应超时。')))
        upstream.on('error',reject)
        if(req.body){
          const source=Readable.fromWeb(req.body as Parameters<typeof Readable.fromWeb>[0])
          const bounded=limitBytes(bodyLimit)
          source.on('error',e=>upstream.destroy(e));bounded.on('error',e=>upstream.destroy(e))
          upstream.once('close',()=>{source.destroy();bounded.destroy()})
          source.pipe(bounded).pipe(upstream)
        } else upstream.end()
      })
    }catch(e){done();throw e}
  }
}
