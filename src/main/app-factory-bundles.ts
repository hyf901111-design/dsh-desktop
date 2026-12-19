import {readFactoryNextSettings,type FactoryNextSettings} from './app-factory-next-settings'
import {FactoryNextRuntime} from './app-factory-next-runtime'
import {CookieJar} from 'tough-cookie'
import {createHash} from 'node:crypto'
import {constants} from 'node:fs'
import {open,readFile,realpath,stat} from 'node:fs/promises'
import {extname,isAbsolute,join,relative,resolve,sep} from 'node:path'
import {Readable} from 'node:stream'
import type {IpcMain,Protocol} from 'electron'
import {FACTORY_BUNDLE_SCHEME,normalizeFactoryBundle,validBundlePath,type FactoryBundleAddress,type FactoryBundleRequest} from '../shared/app-factory-bundle'
import {isFactoryAppId} from '../shared/navigation-shortcuts'
import {installPreviewMarkInspection} from '../preload/app-factory/preview-mark-frame'
import {installFactoryBundleEdits} from '../preload/app-factory/bundle-edits'
import {createPreviewLibraries} from '../preload/app-factory/preview-library'
import {installPreviewControls,installPreviewTheme} from '../preload/app-factory/preview-frame'
import {registerTrustedMainWindowHandler,type TrustedWindow} from './ipc-trust'

const mime:Record<string,string>={
  '.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json',
  '.map':'application/json','.wasm':'application/wasm','.gltf':'model/gltf+json','.glb':'model/gltf-binary',
  '.ktx':'image/ktx','.ktx2':'image/ktx2','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg',
  '.svg':'image/svg+xml','.webp':'image/webp','.avif':'image/avif','.gif':'image/gif','.ico':'image/x-icon',
  '.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.ogg':'audio/ogg',
  '.mp3':'audio/mpeg','.wav':'audio/wav','.mp4':'video/mp4','.webm':'video/webm','.txt':'text/plain; charset=utf-8',
  '.webmanifest':'application/manifest+json','.hdr':'image/vnd.radiance','.xml':'application/xml'
}
// Emscripten decoders shipped with 3D apps generate bindings at runtime.
// Their isolated app origin can execute its own code and read its own static assets.
const policy = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "form-action 'none'"
].join('; ')
const noncePattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
type Binding={cookies?:CookieJar;settings:FactoryNextSettings;next:boolean;owner:string;site:string;request:FactoryBundleRequest;origin:string}
type Authorize=(request:FactoryBundleRequest)=>boolean|Promise<boolean>

function byteRange(header:string,size:number):[number,number]|undefined {
  const match=/^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if(!match || !size || !match[1] && !match[2])return
  const first=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
  const last=match[1] && match[2]?Math.min(size-1,Number(match[2])):size-1
  if(Number.isSafeInteger(first)&&Number.isSafeInteger(last)&&first>=0&&first<size&&last>=first)return [first,last]
}

function withBridge(html:string,request:FactoryBundleRequest) {
  const code='('+installPreviewControls.toString()+')("",'+installPreviewMarkInspection.toString()+','+createPreviewLibraries.toString()+',true);('+installPreviewTheme.toString()+')('+JSON.stringify(request.theme)+')'
  const edits=request.ref.edits
  const customization=edits?.length?';('+installFactoryBundleEdits.toString()+')('+JSON.stringify(edits).replace(/</g,'\\u003c')+')':''
  const tag='<script>'+(code+customization).replace(/<\/script/gi,'<\\/script')+'<\/script>'
  // Insert in the document head without wrapping or replacing authored html/body attributes.
  const prologue=/^(?:\s+|<!--[^]*?-->|<!doctype\b[^>]*>|<html\b[^>]*>)*(?:<head\b[^>]*>)?/i.exec(html)![0]
  // The iframe supplies the preferred theme. Opt the child viewport and native
  // controls into it when the bundled page hasn't declared its own color scheme.
  const scheme='<style>@layer{:where(:root:not(:has(meta[name="color-scheme" i]))){color-scheme:light dark}}</style>'
  return prologue+tag+scheme+html.slice(prologue.length)
}

export class FactoryBundleRegistry {
  private bindings=new Map<string,Binding>()
  private runtime?:FactoryNextRuntime
  constructor(private root:string,private currentOwner:()=>string|null|undefined,private authorize?:Authorize,nodePath?:string) {
    if(nodePath)this.runtime=new FactoryNextRuntime(nodePath,host=>this.bindings.get(host)?.owner===this.currentOwner() && this.bindings.has(host))
  }
  dispose(){this.runtime?.dispose();this.bindings.clear()}
  releaseDraft(owner:string, projectId:string) {
    for (const [host, binding] of this.bindings) {
      if (binding.owner!==owner || binding.request.projectId!==projectId || binding.request.scope!=='draft') continue
      this.runtime?.close(host)
      this.bindings.delete(host)
    }
  }
  async open(value:FactoryBundleRequest):Promise<FactoryBundleAddress> {
    const ref=normalizeFactoryBundle(value?.ref)
    if(!ref || !isFactoryAppId(value.projectId) || typeof value.owner!=='string' || !value.owner || value.owner!==this.currentOwner() ||
      !['draft','published'].includes(value.scope) || !['dark','light'].includes(value.theme) || !noncePattern.test(value.nonce))throw Error('应用部署来源无效。')
    const request={...value,ref}
    if(this.authorize && !await this.authorize(request))throw Error('当前项目无权打开此部署。')
    const root=await realpath(this.root).catch(()=>undefined)
    if(!root)throw Error('此设备缺少本地应用部署。')
    const deployment=join(root,...ref.repo.split('/'),ref.commit)
    const metadataPath=join(deployment,'bundle.json')
    let next=false
    // Earlier static bundles may have no manifest. Only a host-created build record
    // can opt into server execution; the serialized draft cannot choose a command.
    if(await realpath(metadataPath).catch(()=>undefined)===metadataPath) {
      const manifest=JSON.parse(await readFile(metadataPath,'utf8'))
      next=manifest.runtime==='next' && manifest.repository===ref.repo && manifest.commit===ref.commit
    }
    const directory=join(deployment,next?'server':'site')
    const site=await realpath(directory).catch(()=>undefined)
    if(site!==directory)throw Error('应用部署目录无效。')
    const entry=await this.file(site,next?'server.js':ref.entry).catch(()=>undefined)
    if(!entry || !(await stat(entry).catch(()=>undefined))?.isFile())throw Error('应用部署入口不可用。')
    if(value.owner!==this.currentOwner())throw Error('当前账户已切换。')
    const host='app-'+createHash('sha256').update(JSON.stringify([value.owner,value.projectId,value.scope])).digest('hex').slice(0,48)
    const origin=FACTORY_BUNDLE_SCHEME+'://'+host
    if(next && !this.runtime)throw Error('此客户端缺少 Next.js 运行环境。')
    if(this.bindings.get(host)?.site!==site)this.runtime?.close(host)
    const settings=next?await readFactoryNextSettings(root,host,ref.commit):{env:{}}
    if(next && JSON.stringify(this.bindings.get(host)?.settings)!==JSON.stringify(settings))this.runtime?.close(host)
    const prior=this.bindings.get(host)
    const cookies=next?(prior?.site===site && prior.cookies ? prior.cookies : new CookieJar()):undefined
    this.bindings.set(host,{cookies,settings,next,site,owner:value.owner,origin,request})
    if(next)await this.runtime!.prepare(host,site,settings)
    if(value.owner!==this.currentOwner())throw Error('当前账户已切换。')
    return {origin,url:next?origin+'/':origin+'/'+ref.entry.split('/').map(encodeURIComponent).join('/')}
  }
  private binding(address:string) {
    let url:URL
    try{url=new URL(address)}catch{return}
    if(url.protocol!==FACTORY_BUNDLE_SCHEME+':' || url.port || url.username || url.password)return
    const binding=this.bindings.get(url.hostname)
    if(binding && binding.owner===this.currentOwner())return {url,binding}
  }
  allowsNavigation=(address:string)=>!!this.binding(address)
  allowsWidget=(parent:string,target:string)=>{
    const active=this.binding(parent)
    if(!active?.binding.next)return false
    try{const url=new URL(target);return !url.username && !url.password && active.binding.settings.frames?.includes(url.origin)===true}catch{return false}
  }
  private async file(site:string,name:string) {
    if(!validBundlePath(name))return
    const full=await realpath(resolve(site,...name.split('/')))
    const rel=relative(site,full)
    if(!rel || isAbsolute(rel) || rel==='..' || rel.startsWith('..'+sep) || resolve(site,rel)!==full)return
    return full
  }
  handle=async(request:Request):Promise<Response>=>{
    const active=this.binding(request.url)
    if(!active)return new Response(null,{status:403})
    const {url,binding}=active
    const source=request.headers.get('origin')
    const navigation=request.mode==='navigate' || request.headers.get('sec-fetch-mode')==='navigate' ||
      ['document','iframe'].includes(request.destination || request.headers.get('sec-fetch-dest') || '')
    if(source && source!==binding.origin && !navigation)return new Response(null,{status:403})
    if(binding.next) {
      const read=request.method==='GET'||request.method==='HEAD'
      if(!read && (!['POST','PUT','PATCH','DELETE','OPTIONS'].includes(request.method)||source!==binding.origin))return new Response(null,{status:403})
      try {
        const response=await this.runtime!.forward(url.hostname,binding.site,url,request,binding.settings,source===binding.origin?binding.cookies:undefined)
        const headers=new Headers(response.headers)
        let nextPolicy=policy.replace("form-action 'none'","form-action 'self'")
        if(binding.settings.scripts?.length)nextPolicy=nextPolicy.replace("script-src 'self'", "script-src "+binding.settings.scripts.join(' ')+" 'self'")
        if(binding.settings.frames?.length)nextPolicy=nextPolicy.replace("frame-src 'none'",'frame-src '+binding.settings.frames.join(' '))
        headers.set('content-security-policy',nextPolicy)
        headers.set('referrer-policy','no-referrer')
        headers.set('cross-origin-resource-policy','same-origin')
        headers.set('x-content-type-options','nosniff')
        headers.set('cache-control','no-store')
        if(request.method!=='HEAD' && headers.get('content-type')?.startsWith('text/html') && response.status<400)
          return new Response(withBridge(await response.text(),binding.request),{status:response.status,headers})
        return new Response(response.body,{status:response.status,headers})
      }catch(error){
        return new Response('Next.js 服务请求失败。'+(error instanceof Error?error.message:''),{status:502,headers:{'content-type':'text/plain; charset=utf-8'}})
      }
    }
    if(request.method!=='GET' && request.method!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
    let name:string
    try{
      const pieces=url.pathname.slice(1).split('/').map(decodeURIComponent)
      if(pieces.some(part=>part.includes('/') || part.includes('\\')))return new Response(null,{status:403})
      name=pieces.join('/')
      if(!name)name=binding.request.ref.entry
      else if(name.endsWith('/'))name+='index.html'
    }catch{return new Response(null,{status:400})}
    let file
    try{
      const path=await this.file(binding.site,name)
      if(!path)return new Response(null,{status:403})
      file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW)
      const info=await file.stat()
      if(!info.isFile()){await file.close();return new Response(null,{status:404})}
      const type=mime[extname(path).toLowerCase()]||'application/octet-stream'
      const headers:Record<string,string>={'content-type':type,'x-content-type-options':'nosniff','cache-control':'no-store',
        'referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin','content-security-policy':policy,
        'cross-origin-embedder-policy':'require-corp','accept-ranges':'bytes'}
      // Electron's protocol Request omits destination/mode for frame navigations.
      // This fixed bridge contains no registration token or account data.
      if(type.startsWith('text/html')) {
        const html=withBridge(await file.readFile('utf8'),binding.request)
        await file.close()
        headers['content-length']=String(Buffer.byteLength(html))
        return new Response(request.method==='HEAD'?null:html,{headers})
      }
      const range=request.headers.get('range')
      const part=range?byteRange(range,info.size):undefined
      if(range && !part){await file.close();headers['content-range']='bytes */'+info.size;return new Response(null,{status:416,headers})}
      if(part)headers['content-range']='bytes '+part[0]+'-'+part[1]+'/'+info.size
      headers['content-length']=String(part?part[1]-part[0]+1:info.size)
      const status=part?206:200
      if(request.method==='HEAD'||!info.size){await file.close();return new Response(null,{status,headers})}
      const stream=file.createReadStream(part?{start:part[0],end:part[1]}:undefined)
      return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>,{status,headers})
    }catch{await file?.close().catch(()=>{});return new Response(null,{status:404})}
  }
}

export function registerFactoryBundles(ipc:IpcMain,protocol:Protocol,getWindow:()=>TrustedWindow|undefined,root:string,
  getProfile:()=>string|null|undefined,authorize?:Authorize,nodePath?:string) {
  const registry=new FactoryBundleRegistry(root,getProfile,authorize,nodePath)
  registerTrustedMainWindowHandler(ipc,'app-factory:bundle-open',getWindow,(_event,request:FactoryBundleRequest)=>registry.open(request))
  protocol.handle(FACTORY_BUNDLE_SCHEME,registry.handle)
  return registry
}
