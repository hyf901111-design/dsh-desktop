import {openFactoryHttpsProxy,fontOrigins,forwardFactoryLinuxProxy} from './app-factory-next-proxy'
import {factoryLinuxSandbox,factoryLinuxSandboxArguments} from './app-factory-linux-sandbox'
import {spawn} from 'node:child_process'
import {FactoryWindowsSandbox,factoryWindowsSandboxPath,stageFactoryWindowsTools,stopFactoryWindowsProcess} from './app-factory-windows-sandbox'
import {closeSync, mkdirSync, openSync, writeSync} from 'node:fs'
import {lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, statfs, writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {basename, dirname, isAbsolute, join, resolve} from 'node:path'
import {Unzip, UnzipInflate} from 'fflate'
import {parse as parseYaml} from 'yaml'

const MiB = 1024 * 1024
const archiveLimit = 640 * MiB, sourceLimit = 1280 * MiB, siteLimit = 640 * MiB, fileLimit = 128 * MiB
const filesLimit = 18000
const shaPattern = /^[a-f\d]{40}$/
const registry = 'https://registry.npmjs.org'
const headers = {accept:'application/vnd.github.sha','user-agent':'EWork-Odyssey-App-Factory'}

export interface FactoryRepositoryBuild {
  repository:string
  commit:string
  runtime?:'next'
  entry:'index.html'
  title:string
  files:number
  bytes:number
}
export interface FactoryBuildInput {
  repository:string
  revision?:string
  bundleRoot:string
  signal:AbortSignal
  onProgress?:(line:string)=>void
  nodePath?:string
}
type BuildTools = {request?:typeof fetch; npmCliPath?:string; pnpmCliPath?:string}
const windowsPathPart = (part: string) =>
  !/[<>:"|?*]|[ .]$|^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:\.|$)/i.test(part)
const missing = (e:unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'
const present = async (file:string) => lstat(file).then(()=>true,e=>{if(missing(e))return false;throw e})

function repositoryName(value:string) {
  if (typeof value!=='string' || !/^[a-z\d][a-z\d-]{0,38}\/[a-z\d_.-]{1,100}$/i.test(value) || ['.','..'].includes(value.split('/')[1]!)) throw Error('GitHub 仓库地址无效。')
  return value.toLowerCase()
}

async function responseBytes(response:Response,limit:number) {
  if(!response.body)throw Error('GitHub 返回的数据为空。')
  const reader=response.body.getReader(),parts:Buffer[]=[]
  let bytes=0
  try {
    for(;;){
      const {done,value}=await reader.read();if(done)break
      bytes+=value.length
      if(bytes>limit)throw Error('GitHub 版本信息过大。')
      parts.push(Buffer.from(value))
    }
    return Buffer.concat(parts)
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}

async function resolveCommit(repository:string,ref:string,request:typeof fetch,signal:AbortSignal) {
  if(shaPattern.test(ref))return ref // codeload confirms the commit in both its directory and archive comment.
  const api=await request('https://api.github.com/repos/'+repository+'/commits/'+encodeURIComponent(ref),{headers,signal,redirect:'error'}).catch(()=>undefined)
  signal.throwIfAborted()
  if(api?.ok){
    const sha=(await responseBytes(api,80)).toString('ascii').trim()
    if(!shaPattern.test(sha))throw Error('GitHub 返回的提交版本无效。')
    return sha
  }
  await api?.body?.cancel()
  if(api && api.status!==403 && api.status!==429 && api.status<500)throw Error('GitHub 版本读取失败（HTTP '+api.status+'）。')
  // Public Git transport is independent of the REST quota and uses no account credentials.
  const git=await request('https://github.com/'+repository+'.git/info/refs?service=git-upload-pack',{signal,redirect:'error',headers:{'user-agent':headers['user-agent'],accept:'application/x-git-upload-pack-advertisement'}})
  if(!git.ok){await git.body?.cancel();throw Error('GitHub 公开版本读取失败（HTTP '+git.status+'）。')}
  const bytes=await responseBytes(git,6*MiB),refs=new Map<string,string>()
  for(let at=0;at<bytes.length;){
    const prefix=bytes.toString('ascii',at,at+4)
    if(!/^[0-9a-f]{4}$/i.test(prefix))break
    const size=parseInt(prefix,16);at+=4
    if(!size)continue
    if(size<4 || at+size-4>bytes.length)break
    const line=bytes.toString('utf8',at,at+size-4).split('\0',1)[0]!.trim()
    at+=size-4
    const space=line.indexOf(' '), sha=line.slice(0,space)
    if(shaPattern.test(sha))refs.set(line.slice(space+1),sha)
  }
  const tag=ref.startsWith('refs/tags/')?ref:'refs/tags/'+ref
  const sha=refs.get(tag+'^{}')??refs.get(ref)??refs.get('refs/heads/'+ref)??refs.get(tag)
  if(!sha)throw Error('未找到此 GitHub 分支或标签。')
  return sha
}
async function cached(dir:string,repository:string,commit:string):Promise<FactoryRepositoryBuild|undefined> {
  try {
    const result=JSON.parse(await readFile(join(dir,'bundle.json'),'utf8'))
    if(result.repository!==repository || result.commit!==commit || result.entry!=='index.html' ||
      typeof result.title!=='string' || !Number.isSafeInteger(result.files) || !Number.isSafeInteger(result.bytes) ||
      !(await lstat(result.runtime==='next'?join(dir,'server','.next','BUILD_ID'):join(dir,'site','index.html'))).isFile()) throw Error('本地构建记录不完整。')
    return result
  } catch(error) {if(missing(error))return;throw error}
}

async function download(repository:string,commit:string,src:string,request:typeof fetch,signal:AbortSignal,progress:(line:string)=>void) {
  const response=await request('https://codeload.github.com/'+repository+'/zip/'+commit,{signal,redirect:'error',headers:{'user-agent':headers['user-agent']}})
  if(!response.ok || !response.body)throw Error('GitHub 源码下载失败（HTTP '+response.status+'）。')
  if(Number(response.headers.get('content-length'))>archiveLimit){await response.body.cancel();throw Error('源码压缩包过大。')}
  const root=repository.split('/')[1]+'-'+commit
  let bytes=0, expanded=0, count=0, nextNotice=16*MiB, tail=Buffer.alloc(0)
  const handles=new Set<number>()
  const zip=new Unzip(file=>{
    const parts=file.name.split('/'), top=parts.shift()
    if(top?.toLowerCase()!==root || file.name.length>1100 || ++count>filesLimit)throw Error('源码压缩包的目录或文件数量无效。')
    const dir=parts.at(-1)===''
    if(dir)parts.pop()
    if(parts.some(p=>!p || p==='.' || p==='..' || p.length>255 || /[\\:\x00-\x1f]/.test(p) || (process.platform==='win32' && !windowsPathPart(p))))throw Error('源码压缩包含有无效路径。')
    if(!parts.length)return
    const omit=parts.some(p=>['.git','node_modules','.npmrc','.pnpmfile.cjs','pnpmfile.cjs','.yarnrc.yml'].includes(p.toLowerCase()))
    const path=join(src,...parts)
    if(dir){if(!omit)mkdirSync(path,{recursive:true,mode:0o700});return}
    if((file.originalSize??0)>fileLimit)throw Error('源码中有超过大小限制的文件。')
    let fd:number|undefined, written=0
    if(!omit){mkdirSync(dirname(path),{recursive:true,mode:0o700});fd=openSync(path,'wx',0o600);handles.add(fd)}
    file.ondata=(error,chunk,done)=>{
      if(error)throw error
      written+=chunk.length;expanded+=chunk.length
      if(written>fileLimit || expanded>sourceLimit)throw Error('源码展开后超出大小限制。')
      if(fd!==undefined) {
        let at=0
        while(at<chunk.length)at+=writeSync(fd,chunk,at,chunk.length-at)
        if(done){closeSync(fd);handles.delete(fd);fd=undefined}
      }
    }
    file.start()
  })
  zip.register(UnzipInflate)
  const reader=response.body.getReader()
  try {
    for (;;) {
      signal.throwIfAborted()
      const {done,value}=await reader.read()
      if(done)break
      bytes+=value.length
      if(bytes>archiveLimit)throw Error('源码压缩包过大。')
      for(let at=0;at<value.length;at+=16384)zip.push(value.subarray(at,at+16384))
      tail=Buffer.concat([tail,value]).subarray(-62)
      if(bytes>=nextNotice){progress('已下载源码 '+Math.floor(bytes/MiB)+' MiB');nextNotice=bytes+16*MiB}
    }
    zip.push(new Uint8Array(),true)
    // git archive embeds its exact commit in the ZIP end-of-central-directory comment.
    if(!count || handles.size || tail.length!==62 || tail.readUInt32LE(0)!==0x06054b50 ||
       tail.readUInt16LE(10)!==count || tail.readUInt16LE(20)!==40 || tail.toString('ascii',22)!==commit)
      throw Error('GitHub 源码归档不完整或提交版本不符。')
  } finally {
    await reader.cancel().catch(()=>{});reader.releaseLock()
    for(const fd of handles)closeSync(fd)
  }
}

async function jsonFile(file:string,max:number) {
  if((await stat(file)).size>max)throw Error('项目依赖清单过大。')
  return JSON.parse(await readFile(file,'utf8'))
}

// The installer can contact the public registry. No project lifecycle scripts,
// project npmrc, git transports, arbitrary tarball URLs, or workstation configs participate.
async function packageManager(src:string) {
  const pkg=await jsonFile(join(src,'package.json'),MiB)
  const next=typeof (pkg.dependencies?.next??pkg.devDependencies?.next)==='string'
  if(!next && typeof (pkg.devDependencies?.vite??pkg.dependencies?.vite)!=='string')throw Error('此仓库未声明 Next.js 或 Vite 前端依赖。')
  const lockName=await present(join(src,'npm-shrinkwrap.json'))?'npm-shrinkwrap.json':'package-lock.json'
  if(await present(join(src,lockName))) {
    const lock=await jsonFile(join(src,lockName),16*MiB)
    if(![2,3].includes(lock.lockfileVersion)||!lock.packages||Object.keys(lock.packages).length>filesLimit)throw Error('需要 npm v2/v3 的完整 package-lock.json。')
    for(const [path,entry] of Object.entries(lock.packages) as [string,{resolved?:string;integrity?:string;inBundle?:boolean;link?:boolean}][]) {
      if(!path)continue
      if(!path.startsWith('node_modules/') || path.split('/').some(p=>!p || p==='.' || p==='..' || p.includes('\\')) ||
        entry.link || (!entry.inBundle && (!entry.resolved?.startsWith(registry+'/') || !/^sha(?:256|384|512)-/.test(entry.integrity??''))))
        throw Error('仅支持锁定在公共 npm registry、附带完整性校验的依赖。')
    }
    return {manager:'npm',next} as const
  }
  const pnpm=join(src,'pnpm-lock.yaml')
  if(await present(pnpm)){
    if((await stat(pnpm)).size>16*MiB)throw Error('项目依赖清单过大。')
    const lock=parseYaml(await readFile(pnpm,'utf8'),{maxAliasCount:0})
    if(!lock || Number(lock.lockfileVersion)!==9 || Object.keys(lock.importers??{}).length!==1 ||
       !lock.importers['.'] || !lock.packages || Object.keys(lock.packages).length>filesLimit || pkg.pnpm?.configDependencies)
      throw Error('需要单项目的 pnpm v9 完整锁文件。')
    for(const entry of Object.values(lock.packages) as {resolution?:{integrity?:string;tarball?:string}}[]) {
      const resolved=entry.resolution
      if(!/^sha(?:256|384|512)-/.test(resolved?.integrity??'') || (resolved?.tarball && !resolved.tarball.startsWith(registry+'/')))
        throw Error('pnpm 依赖需要公共 npm registry 和完整性校验。')
    }
    return {manager:'pnpm',next} as const
  }
  throw Error('此仓库需要提交 npm 或 pnpm 的依赖锁文件才能构建。')
}

export function factoryProcessSandbox(work:string,node:string,cliDir:string,online:boolean,writeRoot:string,extra:string[] = []) {
  const quote=JSON.stringify
  // sandbox-exec applies these permissions to the compiler and every descendant,
  // including native Vite/Rolldown plugins. No home directory or parent process environment is exposed.
  return [
    '(version 1)','(deny default)','(import "system.sb")','(allow file-read-metadata)','(allow sysctl-read)',
    '(allow process-fork)','(allow signal (target same-sandbox))',
    '(deny syscall-unix (syscall-number SYS_setsid) (syscall-number SYS_setpgid))',
    '(allow file-read* (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random") (subpath '+quote(work)+') (literal '+quote(node)+') (subpath '+quote(cliDir)+'))',
    '(allow file-read* (subpath '+quote(writeRoot)+'))',
    '(allow file-write* (literal "/dev/null") (subpath '+quote(writeRoot)+'))',
    '(allow file-map-executable (literal '+quote(node)+') (subpath '+quote(work)+'))',
    '(allow process-exec (literal '+quote(node)+')'+(online?'':' (subpath '+quote(work)+')')+')',
    ...extra,
    ...(online?['(allow file-read* (literal "/private/etc/hosts") (literal "/private/etc/resolv.conf") (literal "/private/var/run/resolv.conf"))',
      '(allow system-socket)','(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.dnssd.service") (global-name "com.apple.SystemConfiguration.DNSConfiguration") (global-name "com.apple.SystemConfiguration.configd"))',
      '(allow network-outbound (remote tcp "*:443") (remote udp "*:53") (remote tcp "*:53") (literal "/private/var/run/mDNSResponder"))']:[])
  ].join('\n')
}

async function command(work:string,src:string,node:string,cliDir:string,args:string[],online:boolean,signal:AbortSignal,progress:(line:string)=>void,writeRoot=work,options:{extra?:string[];env?:Record<string,string>;label?:string;linuxProxy?:{socketPath:string;port:number};windows?:FactoryWindowsSandbox}={}) {
  signal.throwIfAborted()
  const env={PATH:dirname(node)+':/usr/bin:/bin',HOME:join(work,'home'),TMPDIR:join(work,'tmp'),
    ...(options.windows && {USERPROFILE:join(work,'home'),TEMP:join(work,'tmp'),TMP:join(work,'tmp'),
      LOCALAPPDATA:join(work,'home'),APPDATA:join(work,'home')}),
    ...options.env,CI:'1',NO_COLOR:'1',NPM_CONFIG_USERCONFIG:join(work,'home','user.npmrc'),NPM_CONFIG_GLOBALCONFIG:join(work,'home','global.npmrc')}
  const linux = process.platform === 'linux'
  const executable = linux ? factoryLinuxSandbox : '/usr/bin/sandbox-exec'
  const prefix = linux ? factoryLinuxSandboxArguments(src,node,writeRoot,[cliDir,work],online)
    : ['-p',factoryProcessSandbox(work,node,cliDir,online,writeRoot,options.extra),node]
  const proxy = options.linuxProxy
  // Next.js copies execArgv to forked workers. The private proxy belongs to
  // the parent process and its entry point must run only once.
  const program = proxy
    ? ['-e', `(${forwardFactoryLinuxProxy.toString()})(${JSON.stringify(proxy.socketPath)}, ${proxy.port})
      .then(() => {
        process.execArgv = []
        return import(process.getBuiltinModule('url').pathToFileURL(process.argv[1]).href)
      })
      .catch(error => { console.error(error); process.exitCode = 1 })`, ...args]
    : args
  const freeSpace = async () => {
    const volume = await statfs(work)
    return volume.bavail * volume.bsize
  }
  const initialSpace = options.windows ? await freeSpace() : 0
  signal.throwIfAborted()
  const windowsChild = options.windows?.run(src,node,program,env,{online})
  const child=windowsChild??spawn(executable,[...prefix,...program],{cwd:src,env,stdio:['ignore','pipe','pipe'],detached:true})
  const kill=()=>{
    if(windowsChild)stopFactoryWindowsProcess(windowsChild)
    else if(child.pid)try{process.kill(-child.pid,'SIGKILL')}catch{}
  }
  let checking:ReturnType<typeof spawn>|undefined, measuring=false, tooLarge=false, stopped=false
  const quota=setInterval(()=>{
    if(options.windows) {
      if(measuring)return
      measuring=true
      void freeSpace().then(free=>{
        if(!stopped && (initialSpace-free>2.5*1024*MiB || free<512*MiB)){tooLarge=true;kill()}
      }).catch(()=>{}).finally(()=>{measuring=false})
      return
    }
    if(checking)return
    const usage=spawn('/usr/bin/du',['-skx',work],{stdio:['ignore','pipe','ignore']})
    checking=usage
    let line=''
    usage.stdout.on('data',part=>{line=(line+part).slice(0,100)})
    usage.on('error',()=>{checking=undefined})
    usage.on('close',()=>{checking=undefined;if(parseInt(line,10)>2.5*1024*1024){tooLarge=true;kill()}})
  },2500)
  quota.unref()
  signal.addEventListener('abort',kill,{once:true})
  let tail='',last=0
  function output(chunk:Buffer) {
    const value=chunk.toString('utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g,'').replace(/[^\S\n]+/g,' ')
    tail=(tail+value).slice(-3200)
    const line=value.split(/[\r\n]/).map(s=>s.trim()).filter(Boolean).at(-1)
    if(line && Date.now()-last>800){progress(line.slice(0,160));last=Date.now()}
  }
  child.stdout.on('data',output);child.stderr.on('data',output)
  try {
    const code=await new Promise<number|null>((ok,fail)=>{child.once('error',fail);child.once('close',ok)})
    signal.throwIfAborted()
    if(tooLarge)throw Error('临时构建文件超出 2.5 GiB。')
    if(code!==0)throw Error((options.label??(online?'安装依赖失败':'Vite 构建失败'))+'。'+tail.trim().slice(-1400))
  } finally {stopped=true;clearInterval(quota);checking?.kill();signal.removeEventListener('abort',kill);kill()}
}

// This trusted function runs in a second, networkless Node process. It is the
// only process permitted to write the publication staging directory. Even if a
// build plugin changes an output path during traversal, the exporter cannot
// read workstation files and the compiler cannot alter the published snapshot.
function exportSite() {
  const fs=process.getBuiltinModule('fs') as typeof import('node:fs')
  const path=process.getBuiltinModule('path') as typeof import('node:path')
  const [source,stage,byteLimit,singleLimit,countLimit]=process.argv.slice(1) as [string,string,string,string,string]
  let bytes=0,files=0,entries=0
  function visit(from:string,to:string) {
    if(++entries>Number(countLimit))throw Error('静态产物文件数过多。')
    const info=fs.lstatSync(from)
    if(info.isDirectory()) {
      fs.mkdirSync(to,{mode:0o700})
      for(const name of fs.readdirSync(from))visit(path.join(from,name),path.join(to,name))
    }else{
      if(!info.isFile() || info.nlink!==1 || info.size>Number(singleLimit))throw Error('构建产物包含不支持的文件。')
      bytes+=info.size;files++
      if(bytes>Number(byteLimit))throw Error('静态产物超过大小限制。')
      fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL)
    }
  }
  const target=path.join(stage,'site')
  visit(source,target)
  const index=path.join(target,'index.html')
  if(fs.lstatSync(index).size>4*1024*1024)throw Error('构建入口过大。')
  const html=fs.readFileSync(index,'utf8')
  if(!/<(?:!doctype\s+html|html)\b/i.test(html))throw Error('构建目录缺少有效的 index.html。')
  const title=html.match(/<title\b[^>]*>([^<]*)<\/title\s*>/i)?.[1]?.trim().slice(0,128)
  fs.writeFileSync(path.join(stage,'bundle.json'),JSON.stringify({bytes,files,title}),{mode:0o600})
}

// Runs after every compiler descendant has exited, in a separate read-confined
// process. Relocate only traced links whose targets stay in the standalone tree.
function exportNextSite() {
  const fs=process.getBuiltinModule('fs') as typeof import('node:fs')
  const path=process.getBuiltinModule('path') as typeof import('node:path')
  const [src,stage]=process.argv.slice(1) as [string,string]
  const built=path.join(src,'.next'), standalone=path.join(built,'standalone')
  const target=path.join(stage,'server')
  if(!fs.existsSync(path.join(standalone,'server.js')))throw Error('需要根目录的 Next.js standalone 服务产物。')
  let bytes=0,files=0,entries=0
  function copy(from:string,to:string,base:string,destination:string) {
    const real=fs.realpathSync(from)
    if(real!==base && !real.startsWith(base+path.sep))throw Error('Next.js 产物引用了项目外的文件。')
    if(++entries>85000)throw Error('Next.js 产物文件数过多。')
    const info=fs.lstatSync(from)
    if(process.platform==='win32' && info.nlink!==1 && !info.isDirectory())throw Error('Next.js 产物包含不支持的文件链接。')
    if(info.isSymbolicLink()){
      if(from===base || process.platform==='win32')throw Error('Next.js 产物根目录无效。')
      const relocated=path.join(destination,path.relative(base,real))
      fs.symlinkSync(path.relative(path.dirname(to),relocated),to)
      return
    }
    const st=fs.statSync(real)
    if(st.isDirectory()){
      fs.mkdirSync(to,{recursive:true,mode:0o700})
      for(const item of fs.readdirSync(real))copy(path.join(real,item),path.join(to,item),base,destination)
    } else {
      if(!st.isFile() || st.size>200*1024*1024 || (bytes+=st.size)>1200*1024*1024)throw Error('Next.js 服务产物过大或无效。')
      files++
      fs.copyFileSync(real,to)
    }
  }
  copy(standalone,target,standalone,target)
  for(const [from,to] of [[path.join(built,'static'),path.join(target,'.next/static')],[path.join(src,'public'),path.join(target,'public')]] as const){
    if(fs.existsSync(from)) {
      if(fs.existsSync(to) && fs.realpathSync(to)!==to)throw Error('Next.js 静态资源目录无效。')
      copy(from,to,from,to)
    }
  }
  if(!fs.statSync(path.join(target,'.next','BUILD_ID')).isFile())throw Error('缺少 Next.js 构建标识。')
  fs.writeFileSync(path.join(stage,'bundle.json'),JSON.stringify({bytes,files}))
}

async function buildFactoryWindowsNext() {
  const modules=process.getBuiltinModule('node:module') as typeof import('node:module')
  const urls=process.getBuiltinModule('node:url') as typeof import('node:url')
  const projectRequire=modules.createRequire(process.cwd()+'/package.json')
  const replace=(modulePath:string,key:string,value:unknown)=>{
    const descriptors=Object.getOwnPropertyDescriptors(projectRequire(modulePath))
    descriptors[key]={value,enumerable:true}
    projectRequire.cache[modulePath]!.exports=Object.defineProperties({},descriptors)
  }
  // The bundled libuv still uses a global namespace for forked IPC pipes.
  // Next's built-in thread workers keep its build workers in this AppContainer.
  const workerPath=projectRequire.resolve('next/dist/lib/worker')
  const {Worker}=projectRequire(workerPath)
  replace(workerPath,'Worker',class extends Worker {
    constructor(file:string,options:{enableWorkerThreads?:boolean;exposedMethods?:string[]}) {
      super(file,options)
      if(!options.enableWorkerThreads)return
      const methods=this as Record<string,(...args:unknown[])=>unknown>
      for(const name of options.exposedMethods??[]) {
        const run=methods[name]
        // Forked workers use JSON. Thread messages need the same serialization
        // for Next configuration objects that still contain callbacks.
        if(typeof run==='function')methods[name]=(...args)=>run.apply(this,JSON.parse(JSON.stringify(args)))
      }
    }
  })
  const configPath=projectRequire.resolve('next/dist/server/config')
  const {default:loadConfig}=projectRequire(configPath)
  replace(configPath,'default',async(...args:unknown[])=>{
    const config=await loadConfig(...args)
    if(args[0]==='phase-production-build')config.experimental={
      ...config.experimental,workerThreads:true,webpackBuildWorker:false
    }
    return config
  })
  process.execArgv=[]
  await import(urls.pathToFileURL(process.argv[1]!).href)
}

async function build(input:FactoryBuildInput,tools:BuildTools,repository:string,commit:string,dir:string,signal:AbortSignal,progress:(s:string)=>void,local?:ReadonlyMap<string,Buffer>) {
  const windowsHelper=process.platform==='win32'?factoryWindowsSandboxPath():undefined
  const compiler=windowsHelper?new FactoryWindowsSandbox(windowsHelper):undefined
  const exporter=windowsHelper?new FactoryWindowsSandbox(windowsHelper):undefined
  if(process.platform==='linux') {
    if(!(await present(factoryLinuxSandbox)))throw Error('从 GitHub 构建应用需要系统安装 Bubblewrap（bubblewrap）。')
  } else if(!windowsHelper && process.platform!=='darwin')throw Error('此系统尚未提供受隔离的前端构建环境。')
  const work=await realpath(await mkdtemp(join(tmpdir(),'odyssey-app-build-')))
  let stage:string|undefined
  try {
    const src=join(work,'source'),out=compiler?join(work,'tmp','output'):join(work,'output')
    const privateDirs = ['source','home','tmp',...(compiler?['cache']:[])]
    if(compiler && exporter) {
      await compiler.grant(work,'read')
      await exporter.grant(work,'read')
    }
    await Promise.all(privateDirs.map(p=>mkdir(join(work,p),{mode:0o700})))
    if(compiler) await Promise.all(privateDirs.map(p=>compiler.grant(join(work,p),'write')))
    signal.throwIfAborted()
    if (local) await writeLocalAppFiles(src, local, signal)
    else {
      progress('正在下载 '+repository+' @ '+commit.slice(0,8))
      await download(repository,commit,src,tools.request??fetch,signal,progress)
    }
    const {manager,next}=await packageManager(src)
    const require=createRequire(join(process.cwd(),'package.json'))
    let node=await realpath(input.nodePath??join(dirname(require.resolve('node/package.json')),'bin',windowsHelper?'node.exe':'node'))
    const modules=join(dirname(node),'..','..')
    let cli=await realpath(manager==='npm'?(tools.npmCliPath??join(modules,'npm','bin','npm-cli.js')):(tools.pnpmCliPath??join(modules,'pnpm','bin','pnpm.cjs')))
    if(compiler) {
      const staged=await stageFactoryWindowsTools(join(work,'runtime'),node,cli)
      node=staged.node
      cli=staged.cli!
    }
    const cliDir=dirname(dirname(cli))
    // Use the project's documented public, scalar defaults without importing
    // URLs, workstation files, or secrets into the browser's build environment.
    const example=join(src,'.env.example')
    if(!(await present(join(src,'.env'))) && await present(example) && (await stat(example)).size<64*1024) {
      const rows=(await readFile(example,'utf8')).split(/\r?\n/).filter(l=>/^VITE_[A-Z\d_]+=(?:[\d.-]+|true|false)?$/.test(l))
      if(rows.length)await writeFile(join(src,'.env'),rows.join('\n')+'\n',{flag:'wx',mode:0o600})
    }
    progress('正在安装锁定的 '+manager+' 依赖')
    const install=manager==='npm'?['ci','--ignore-scripts','--legacy-peer-deps','--no-audit','--no-fund','--update-notifier=false','--registry='+registry,'--cache='+join(work,'cache'),...(compiler?['--prefix='+src,'--workspaces=false']:[])]:
      ['install','--frozen-lockfile','--ignore-scripts','--ignore-pnpmfile','--ignore-workspace','--config.manage-package-manager-versions=false','--config.registry='+registry,'--store-dir='+join(work,'cache'),...(compiler?['--config.node-linker=hoisted']:[])]
    await command(work,src,node,cliDir,[cli,...install],true,signal,progress,work,{windows:compiler})
    if(next) {
      const manifest=await jsonFile(join(src,'node_modules','next','package.json'),MiB)
      const args=[join(src,'node_modules','next','dist','bin','next'),'build',
        ...(parseInt(manifest.version,10)>=16?['--webpack']:[])]
      const env={NEXT_TELEMETRY_DISABLED:'1',NEXT_PRIVATE_STANDALONE:'true'}
      progress('正在构建 Next.js 服务端与浏览器资源')
      if(compiler) {
        const start='('+buildFactoryWindowsNext.toString()+')().catch(error=>{console.error(error);process.exitCode=1})'
        await command(work,src,node,cliDir,['-e',start,...args],false,signal,progress,work,{
          windows:compiler,label:'Next.js 构建失败',env
        })
      } else {
        const socketPath=process.platform==='linux'?join(work,'font-proxy.sock'):undefined
        const fonts=await openFactoryHttpsProxy(fontOrigins,socketPath)
        const proxy='http://127.0.0.1:'+fonts.port
        try {
          await command(work,src,node,cliDir,args,false,signal,progress,work,{
            label:'Next.js 构建失败',extra:['(allow network-outbound (remote tcp "localhost:'+fonts.port+'"))'],
            env:{...env,HTTPS_PROXY:proxy,HTTP_PROXY:proxy},
            ...(socketPath && {linuxProxy:{socketPath,port:fonts.port}})
          })
        } finally {fonts.close()}
      }
    } else {
      progress('正在离线构建 Vite 静态站点')
      await command(work,src,node,cliDir,[join(src,'node_modules','vite','bin','vite.js'),'build','--mode','production','--base','./','--outDir',out],false,signal,progress,work,{windows:compiler})
    }
    signal.throwIfAborted()
    await mkdir(dirname(dir),{recursive:true,mode:0o700})
    stage=await realpath(await mkdtemp(join(dirname(dir),'.build-')))
    if(exporter)await exporter.grant(stage,'write')
    if(next) {
      progress('正在保存 Next.js 独立服务与静态资源')
      await command(work,src,node,cliDir,['-e','('+exportNextSite.toString()+')()',src,stage],false,signal,progress,stage,{label:'保存 Next.js 服务失败',windows:exporter})
    } else {
      progress('正在检查并保存静态产物')
      await command(work,src,node,cliDir,['-e','('+exportSite.toString()+')()',out,stage,String(siteLimit),String(fileLimit),String(filesLimit)],false,signal,progress,stage,{windows:exporter})
    }
    const site=await jsonFile(join(stage,'bundle.json'),4096)
    const result:FactoryRepositoryBuild={repository,commit,...(next && {runtime:'next' as const}),entry:'index.html',title:site.title||basename(repository),files:site.files,bytes:site.bytes}
    await writeFile(join(stage,'bundle.json'),JSON.stringify(result),{mode:0o600})
    signal.throwIfAborted()
    try{await rename(stage,dir);stage=undefined}catch(error){
      const winner=await cached(dir,repository,commit)
      if(winner)return winner
      throw error
    }
    progress('已构建 '+result.files+(next?' 个 Next.js 服务文件':' 个静态文件'))
    return result
  } finally {
    const cleanup={recursive:true,force:true,maxRetries:compiler?4:0}
    await Promise.all([rm(work,cleanup),...(stage?[rm(stage,cleanup)]:[])])
  }
}

export async function writeLocalAppFiles(root: string, files: ReadonlyMap<string, Buffer>, signal: AbortSignal) {
  for (const [name, data] of files) {
    signal.throwIfAborted()
    if (name.split('/').some(part => !part || part.startsWith('.') || part.includes('\\') || !windowsPathPart(part)))
      throw Error('应用项目包含无效的文件路径。')
    const file = join(root, name)
    await mkdir(dirname(file), {recursive:true, mode:0o700})
    await writeFile(file, data, {flag:'wx',mode:0o600,signal})
  }
}

export type LocalAppBuild = FactoryBuildInput & {revision:string; files:ReadonlyMap<string,Buffer>}

export async function buildLocalFactoryApp(input: LocalAppBuild, tools:BuildTools = {}) {
  const {repository, revision, files} = input
  if (!/^odyssey-local\/[a-f0-9]{40}$/.test(repository) || !shaPattern.test(revision) || !isAbsolute(input.bundleRoot))
    throw Error('本地应用构建标识无效。')
  const signal = AbortSignal.any([input.signal,AbortSignal.timeout(25*60*1000)])
  signal.throwIfAborted()
  const dir = join(input.bundleRoot, repository, revision)
  return await cached(dir, repository, revision) ??
    build(input, tools, repository, revision, dir, signal, input.onProgress ?? (()=>{}), files)
}

type BuildJob={controller:AbortController;listeners:Set<(s:string)=>void>;result:Promise<FactoryRepositoryBuild>}
const builds=new Map<string,BuildJob>()
export async function buildFactoryRepository(input:FactoryBuildInput,tools:BuildTools={}):Promise<FactoryRepositoryBuild> {
  const repository=repositoryName(input.repository),revision=input.revision??'HEAD'
  if(typeof revision!=='string'||!revision||revision.length>180||!/^[\w./-]+$/.test(revision)||revision.includes('..')||revision.startsWith('/'))throw Error('GitHub 版本无效。')
  if(!isAbsolute(input.bundleRoot))throw Error('本地应用存储路径无效。')
  const signal=AbortSignal.any([input.signal,AbortSignal.timeout(25*60*1000)])
  signal.throwIfAborted()
  const repoDir=resolve(input.bundleRoot,repository)
  if(shaPattern.test(revision)) {
    const hit=await cached(join(repoDir,revision),repository,revision)
    if(hit){input.onProgress?.('已复用相同提交的本地构建');return hit}
  }
  input.onProgress?.('正在解析 GitHub 提交')
  const commit=await resolveCommit(repository,revision,tools.request??fetch,signal)
  const dir=join(repoDir,commit),hit=await cached(dir,repository,commit)
  if(hit){input.onProgress?.('已复用相同提交的本地构建');return hit}
  signal.throwIfAborted()
  let job=builds.get(dir)
  if(!job || job.controller.signal.aborted) {
    const controller=new AbortController(),listeners=new Set<(s:string)=>void>()
    const result=build(input,tools,repository,commit,dir,controller.signal,line=>{for(const fn of listeners)fn(line)})
    job={controller,listeners,result}; builds.set(dir,job)
    void result.finally(()=>{if(builds.get(dir)===job)builds.delete(dir)}).catch(()=>{})
  }
  const current=job,update=(line:string)=>input.onProgress?.(line)
  current.listeners.add(update)
  return new Promise((ok,fail)=>{
    const stop=()=>{detach();fail(signal.reason);if(!current.listeners.size)current.controller.abort()}
    const detach=()=>{signal.removeEventListener('abort',stop);current.listeners.delete(update)}
    signal.addEventListener('abort',stop,{once:true})
    current.result.then(value=>{detach();ok(value)},error=>{detach();fail(error)})
  })
}
