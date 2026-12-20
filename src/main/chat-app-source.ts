import {createHash} from 'node:crypto'
import {constants} from 'node:fs'
import {lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm} from 'node:fs/promises'
import {basename, dirname, extname, isAbsolute, join, posix, relative, resolve, sep} from 'node:path'
import {load} from 'cheerio'
import {parseFactoryBundle, serializeFactoryBundle, validBundlePath} from '../shared/app-factory-bundle'
import {validChatSession, validChatSource, type ChatAppCandidate, type ChatAppSource} from '../shared/chat-app-publication'
import {buildLocalFactoryApp, writeLocalAppFiles, type LocalAppBuild} from './app-factory-build'

export type ChatAppEnvironment = {
  sessionId: string
  owner: string
  signal: AbortSignal
  bundleRoot: string
  nodePath?: string
  resolveRoot(): Promise<string | null>
  component(id:string): Promise<{title?:string; html:string}>
  compile?(input:LocalAppBuild): Promise<{title:string}>
  onProgress?(text:string): void
}
const MB = 1024 * 1024
const invalidPath = '只能选择当前对话工作区内的 HTML 或前端项目，不能访问隐藏文件或目录外的内容。'
const unsupportedServer = '此应用依赖后端服务。请在对话里生成可独立运行的前端版本，或使用支持的 Next.js 项目。'
const external = '当前应用包含外部脚本、样式或网络请求。请把依赖和数据保存到项目中，再发布本地版本。'
const webAsset = /\.(?:html?|css|m?js|json|svg|png|ico|jpe?g|gif|webp|avif|woff2?|ttf|otf|mp[34]|wav|ogg|webm|wasm|csv|glb|gltf|webmanifest)$/iu
const sourceAsset = /\.(?:jsx|tsx?|mts|cts|cjs|vue|svelte|less|sass|scss|styl|pcss|mdx?)$/iu
const skipped = /^(?:node_modules|coverage|dist|build|out|vendor|secrets?|credentials?|__tests__|__pycache__|test|tests|private|backup|tmp)$/iu
const secret = /(?:^|[._-])(?:credentials?|secrets?|tokens?|passwords?|auth|keys?|private|service.account)(?:[._-]|$)/iu
const clean = (v:string | undefined, max:number) => v?.replace(/\s+/gu,' ').trim().slice(0,max) || ''

export function resolveChatFile(root:string, file:string) {
  if (!file || file.length>4096 || file.includes('\0') || file.split(/[\\/]/u).includes('..')) throw Error(invalidPath)
  const path = relative(root, resolve(root, file)).split(sep).join('/')
  if (!validChatSource({kind:'file',value:path}) || !validBundlePath(path) || isAbsolute(path)) throw Error(invalidPath)
  return path
}

function safeName(name:string) {
  return validBundlePath(name) && name.split('/').every(part => !part.startsWith('.') &&
    !/^(node_modules|secrets?|credentials?)$/i.test(part)) && !secret.test(basename(name))
}

async function exists(file:string) {
  return lstat(file).then(()=>true, error=>{
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  })
}

async function read(root:string, name:string, signal:AbortSignal) {
  signal.throwIfAborted()
  if (!safeName(name)) throw Error(invalidPath)
  const file = join(root, name)
  if (await realpath(file).catch(()=>null) !== file) throw Error('找不到依赖或文件路径不是普通文件，请检查项目目录中的 '+name)
  const info = await lstat(file)
  if (!info.isFile() || info.nlink!==1 || info.size>32*MB) throw Error('应用文件过大或不是独立文件。')
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.ino!==info.ino || stat.dev!==info.dev || stat.size!==info.size) throw Error(invalidPath)
    const bytes = await handle.readFile({signal})
    if (bytes.length !== info.size) throw Error('应用文件已变化，请刷新后再试。')
    return bytes
  } finally {await handle.close()}
}

function snapshot() {
  const files = new Map<string,Buffer>()
  let total = 0
  return {
    files, add(name:string, data:Buffer) {
      total += data.byteLength
      if(total>160*MB || files.size>=5000) throw Error('项目文件过多或体积过大，请把应用放在独立的项目文件夹里。')
      files.set(name, data)
    }
  }
}

function details(html:string, fallback:string, title?:string) {
  if (!html?.trim() || parseFactoryBundle(html) || html.includes('\0') || Buffer.byteLength(html)>12*MB)
    throw Error('需要有效的 HTML 文件，单页大小不能超过 12 MB。')
  const $ = load(html)
  const name = clean(title, 48) || clean($('title').first().text(), 48) || clean($('h1').first().text(),48) || clean(fallback,48) || '我的应用'
  const description = clean($('meta[name="description"]').attr('content'),160) ||
    clean($('main p, header p, p').first().text(),160) || name + ' · 来自对话的本地应用'
  return {name,description,html}
}

// Static HTML is copied by following concrete references, never by copying a workspace.
function dependencies(name:string, text:string, entry:string) {
  const result = new Set<string>()
  function link(raw:string | undefined, base=name, request=false) {
    const url = raw?.trim()
    if (!url || url.startsWith('#') || /^(?:data|blob):/i.test(url)) return
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) throw Error(external)
    const path = decodeURIComponent(url.split(/[?#]/u)[0]!)
    if (!path) return
    if (/^(?:\/|\.\/)?(?:api|graphql|socket\.io)(?:\/|$)/i.test(path) || /\.(?:py|php|asp|jsp)$/i.test(path))
      throw Error(unsupportedServer)
    const target = posix.normalize(path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(base),path))
    if (!safeName(target)) throw Error(invalidPath)
    if (!webAsset.test(target) || /(?:^|\/)(?:package(-lock)?|tsconfig)\.json$/i.test(target))
      throw Error(request ? unsupportedServer : '未支持的项目依赖，请将资源打包后再试。')
    result.add(target)
  }
  function css(code:string) {
    for(const match of code.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s]+)["']?/giu)) link(match[1])
  }
  function script(code:string) {
    for(const match of code.matchAll(/(?:\bimport\s*(?:\(\s*)?|\bfrom\s+|new\s+URL\(\s*)['"]([^'"\n]+)['"]/gu))
      if (/^(?:\.|\/|https?:)/i.test(match[1]!)) link(match[1])
    for(const match of code.matchAll(/\b(?:fetch|importScripts|new\s+(?:Worker|WebSocket|EventSource))\s*\(\s*["']([^'"\n]+)["']/gu))
      link(match[1],entry,true)
  }
  if (/\.html?$/i.test(name)) {
    const $ = load(text)
    if ($('base[href],iframe[src],object[data],embed[src],meta[http-equiv="refresh" i]').length)
      throw Error('请先把嵌入页面和跳转链接整理成独立的本地应用。')
    $('script[src],img[src],audio[src],video[src],source[src],input[type=image][src]').each((_,node)=>link($(node).attr('src')))
    $('link[rel=stylesheet],link[rel=icon],link[rel=modulepreload],link[rel=preload]').each((_,node)=>link($(node).attr('href')))
    $('video[poster]').each((_,node)=>link($(node).attr('poster')))
    $('a[href]').each((_,node)=>{
      const href = $(node).attr('href')!
      if (!/^(?:[a-z]+:|\/\/)/i.test(href) && /\.html?(?:[?#]|$)/i.test(href)) link(href)
    })
    $('style').each((_,node)=>css($(node).text()))
    $('[style]').each((_,node)=>css($(node).attr('style')!))
    $('script:not([src])').each((_,node)=>script($(node).text()))
  } else if (/\.css$/i.test(name)) css(text)
  else if (/\.m?js$/i.test(name)) script(text)
  return result
}

async function staticFiles(root:string, entry:string, html:string, signal:AbortSignal) {
  const {files,add} = snapshot()
  const pending = new Set([entry])
  for (const name of pending) {
    const bytes = name===entry ? Buffer.from(html) : await read(root,name,signal)
    add(name,bytes)
    if (/\.(?:html?|m?js|css)$/iu.test(name))
      for (const ref of dependencies(name,bytes.toString('utf8'),entry)) pending.add(ref)
  }
  return files
}

async function projectFiles(root:string, signal:AbortSignal) {
  const {files,add} = snapshot()
  async function visit(dir:string) {
    for (const child of await readdir(join(root,dir),{withFileTypes:true})) {
      signal.throwIfAborted()
      const name = posix.join(dir,child.name)
      if (!safeName(name) || skipped.test(child.name) || child.isSymbolicLink()) continue
      if (child.isDirectory()) {
        if(name.split('/').length>18 || await realpath(join(root,name))!==join(root,name)) throw Error(invalidPath)
        await visit(name)
      } else if (child.isFile() && (webAsset.test(name) || sourceAsset.test(name) || name==='pnpm-lock.yaml')) {
        add(name, await read(root,name,signal))
      }
    }
  }
  await visit('')
  return files
}

function reference(env:ChatAppEnvironment, source:ChatAppSource, files:ReadonlyMap<string,Buffer>, entry:string, build:boolean) {
  const key=createHash('sha256').update(JSON.stringify([env.owner,env.sessionId,source,build])).digest('hex').slice(0,40)
  const hash=createHash('sha256')
  for(const name of [...files.keys()].sort()) {
    const file = files.get(name)!
    hash.update(JSON.stringify([name,file.length])).update(file)
  }
  return {repo:'odyssey-local/'+key,commit:hash.digest('hex').slice(0,40),entry}
}

async function saveStatic(env:ChatAppEnvironment, ref:ReturnType<typeof reference>, files:Map<string,Buffer>) {
  const parent=join(env.bundleRoot,ref.repo), dir=join(parent,ref.commit)
  if (await exists(join(dir,'site',ref.entry))) return
  await mkdir(parent,{recursive:true,mode:0o700})
  const stage=await mkdtemp(join(parent,'.staging-'))
  try {
    await writeLocalAppFiles(join(stage,'site'),files,env.signal)
    env.signal.throwIfAborted()
    try {await rename(stage,dir)}
    catch(error) { if (!await exists(join(dir,'site',ref.entry))) throw error }
  } finally {await rm(stage,{force:true,recursive:true})}
}

export async function prepareChatApp(env:ChatAppEnvironment, input:ChatAppSource):Promise<ChatAppCandidate> {
  env.signal.throwIfAborted()
  if (!validChatSession(env.sessionId) || !env.owner || typeof input?.value!=='string') throw Error('当前对话无法发布应用。')
  if (input.kind==='component' && validChatSource(input)) {
    const component = await env.component(input.value)
    if (dependencies('index.html',component.html,'index.html').size) throw Error('请先把组件依赖打包到一个 HTML 文件中。')
    return {source:input,...details(component.html,'对话组件',component.title)}
  }
  if (input.kind!=='file') throw Error(invalidPath)
  const workspace=await env.resolveRoot()
  if (!workspace) throw Error('未找到当前对话的工作区。')
  const path=resolveChatFile(workspace,input.value)
  const root=await realpath(workspace)
  const directory=join(root,dirname(path))
  if (await realpath(directory).catch(()=>null)!==directory) throw Error(invalidPath)
  let entry=basename(path), site=directory
  const source:ChatAppSource={kind:'file',value:path}
  if (/^(package\.json|index\.html?)$/i.test(entry) && await exists(join(directory,'package.json'))) {
    const pkg=JSON.parse((await read(directory,'package.json',env.signal)).toString('utf8'))
    const deps={...pkg.dependencies,...pkg.devDependencies}
    const project=!!(deps?.vite || deps?.next)
    if (project || entry==='package.json') {
      source.value=posix.join(posix.dirname(path),'package.json')
      const locked=await exists(join(directory,'package-lock.json')) || await exists(join(directory,'pnpm-lock.yaml')) || await exists(join(directory,'npm-shrinkwrap.json'))
      if(project && locked) {
        env.onProgress?.('正在准备隔离构建目录')
        const files=await projectFiles(directory,env.signal)
        const ref=reference(env,source,files,'index.html',true)
        const built=await (env.compile??buildLocalFactoryApp)({repository:ref.repo,revision:ref.commit,files,
          bundleRoot:env.bundleRoot,signal:env.signal,nodePath:env.nodePath,onProgress:env.onProgress})
        const name=clean(built.title===basename(ref.repo)?pkg.name:built.title,48) || '我的应用'
        return {source,html:serializeFactoryBundle(ref),name,description:clean(pkg.description,160)||name+' · 本地前端应用'}
      }
      const output = ['dist','build','out']
      const prebuilt = (await Promise.all(output.map(async dir=>
        await exists(join(directory,dir,'index.html'))?dir:undefined))).find(Boolean)
      if(prebuilt) {
        site=join(directory,prebuilt)
        if (await realpath(site)!==site) throw Error(invalidPath)
        entry='index.html'
      } else if(project) throw Error('请在原对话生成 package-lock.json 或 pnpm-lock.yaml，或先构建 dist/index.html。')
      else if(deps.express || deps.fastify || deps.koa || deps['@nestjs/core']) throw Error(unsupportedServer)
      else if (await exists(join(directory,'index.html'))) entry='index.html'
      else throw Error('未检测到可发布的前端。请提供独立 HTML、Vite 或 Next.js 项目。')
    }
  }
  const html=(await read(site,entry,env.signal)).toString('utf8')
  const meta=details(html,/^index\.html?$/i.test(entry) ? basename(site) : basename(entry,extname(entry)))
  const files=await staticFiles(site,entry,html,env.signal)
  if (files.size===1) return {source,...meta}
  const ref=reference(env,source,files,entry,false)
  await saveStatic(env,ref,files)
  return {source,...meta,html:serializeFactoryBundle(ref)}
}
