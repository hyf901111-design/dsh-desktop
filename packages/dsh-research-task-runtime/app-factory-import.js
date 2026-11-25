import {load} from 'cheerio'
import {parse} from '@babel/parser'
import {posix} from 'node:path'
import {fetchAppRepositoryEntry} from './app-factory-repository.js'

const media = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',ico:'image/x-icon',avif:'image/avif',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf',mp3:'audio/mpeg',mp4:'video/mp4'}
const maxBytes=260000
const dataUrl=(type,data)=>'data:'+type+';base64,'+Buffer.from(data).toString('base64')
const encodeJs=source=>dataUrl('text/javascript',source)

function localPath(from, value) {
  if (typeof value!=='string' || !value.trim() || /^(?:[a-z][\w+.\-]*:|\/\/)|[\\\x00-\x1f]/iu.test(value)) throw Error('该入口依赖外部地址或非静态资源：'+String(value).slice(0,120))
  const url=new URL(value,'https://app.invalid/'+from)
  const target=decodeURIComponent(url.pathname.slice(1))
  if (!target || target.split('/').some(s=>!s||s==='.'||s==='..')) throw Error('项目资源路径不受支持。')
  return target
}

async function replaceAsync(source, pattern, replacement) {
  const matches=[...source.matchAll(pattern)]
  let result='', consumed=0
  for(const match of matches) {
    result+=source.slice(consumed,match.index)+await replacement(match)
    consumed=match.index+match[0].length
    if(Buffer.byteLength(result)>maxBytes) throw Error('静态入口的资源超出应用大小限制。')
  }
  return result+source.slice(consumed)
}

export async function importStaticApp({repository,path='index.html',revision}, allowed, signal, request) {
  if (!allowed.includes(repository) || !/\.html?$/i.test(path)) throw Error('请指定本轮 GitHub 项目中的静态 HTML 入口。')
  if (revision!==undefined && (typeof revision!=='string' || !/^[\w./-]{1,120}$/u.test(revision))) throw Error('Git 版本无效。')
  const files=new Map()
  let total=0
  async function file(target) {
    signal.throwIfAborted()
    if(files.has(target)) return files.get(target)
    if(files.size>=45) throw Error('静态入口资源过多，请选择独立的示例或已构建页面。')
    const item=await fetchAppRepositoryEntry({repository,path:target,revision},allowed,signal,request)
    if(item.type!=='file'||item.encoding!=='base64'||item.size>180000) throw Error('文件缺失、未构建或过大：'+target)
    const bytes=Buffer.from(item.content,'base64')
    total+=bytes.length
    if(total>maxBytes) throw Error('项目资源合计超过 260 KB。')
    files.set(target,bytes)
    return bytes
  }
  async function asset(from,src) {
    if(src.startsWith('#') || /^data:/iu.test(src)) return src
    const target=localPath(from,src)
    const mime=media[posix.extname(target).slice(1).toLowerCase()]
    if(!mime) throw Error('静态项目包含暂不支持的资源：'+target)
    return dataUrl(mime,await file(target))
  }
  async function stylesheet(from,css,stack=[]) {
    if(stack.includes(from)||stack.length>10) throw Error('不支持循环 CSS 引用。')
    // Resolve URLs before embedding imports so each file uses its own base.
    css=await replaceAsync(css,/url\(\s*(?:(["'])(.*?)\1|([^'"()\s]+))\s*\)/gisu,async m=>{
      const value=m[2]??m[3]
      if (/\.css(?:[?#].*)?$/iu.test(value)) return 'url("'+value+'")'
      return 'url("'+await asset(from,value)+'")'
    })
    css=await replaceAsync(css,/@import\s+(?:url\(\s*)?(["'])([^"']+)\1\s*\)?\s*([^;]*);/giu,async m=>{
      const target=localPath(from,m[2]), body=await stylesheet(target,(await file(target)).toString(),[...stack,from])
      return m[3]?.trim()?'@media '+m[3].trim()+'{'+body+'}':body
    })
    if(/@import\s/iu.test(css)) throw Error('此 CSS 导入方式尚不支持。')
    return css
  }
  const modules=new Map()
  async function moduleSource(from,source,stack) {
    if(stack.includes(from)||stack.length>15) throw Error('不支持具有循环依赖的模块，请使用已打包页面。')
    const ast=parse(source,{sourceType:'module',createImportExpressions:true})
    const specs=[]
    function visit(node) {
      if(!node || typeof node!=='object')return
      if(['ImportDeclaration','ExportNamedDeclaration','ExportAllDeclaration','ImportExpression'].includes(node.type)&&node.source) specs.push(node.source)
      for(const value of Object.values(node)) if(Array.isArray(value)) value.forEach(visit); else if(value&&typeof value==='object'&&value.type)visit(value)
    }
    visit(ast.program)
    for(const spec of specs.sort((a,b)=>b.start-a.start)) {
      if(spec.type!=='StringLiteral'||!/^\.{0,2}\//u.test(spec.value)) throw Error('模块依赖需要预先打包：'+String(spec.value??'动态路径').slice(0,100))
      const target=localPath(from,spec.value)
      if(!modules.has(target)) modules.set(target,encodeJs(await moduleSource(target,(await file(target)).toString(),[...stack,from])))
      source=source.slice(0,spec.start)+JSON.stringify(modules.get(target))+source.slice(spec.end)
      if(Buffer.byteLength(source)>maxBytes)throw Error('静态模块超出大小限制。')
    }
    return source
  }
  const $=load((await file(path)).toString())
  if($('base[href],iframe,object,embed,script[type=importmap]').length) throw Error('工程包含嵌入页面、导入映射或自定义站点根路径，请选择独立静态入口。')
  for(const el of $('script').toArray()) {
    const node=$(el), type=node.attr('type')?.toLowerCase()
    if(type&&!['module','text/javascript','application/javascript'].includes(type)) {
      if(node.attr('src'))throw Error('该脚本类型需要构建后才能运行。')
      continue
    }
    const src=node.attr('src'), from=src?localPath(path,src):path
    let code=src?(await file(from)).toString():node.text()
    if(type==='module')code=await moduleSource(from,code,[])
    if(src||type==='module')node.attr('src',encodeJs(code)).removeAttr('integrity').removeAttr('crossorigin').empty()
  }
  for(const el of $('link[href]').toArray()) {
    const node=$(el),rel=(node.attr('rel')||'').toLowerCase(),href=node.attr('href')
    if(rel.split(/\s+/u).includes('stylesheet')) {
      const target=localPath(path,href)
      const css=await stylesheet(target,(await file(target)).toString())
      node.attr('href',dataUrl('text/css',css)).removeAttr('integrity').removeAttr('crossorigin')
    } else if(rel.includes('icon'))node.attr('href',await asset(path,href))
    else if(['preconnect','dns-prefetch','preload','modulepreload','manifest','canonical'].includes(rel))node.remove()
  }
  for(const el of $('style').toArray())$(el).text(await stylesheet(path,$(el).text()))
  for(const el of $('[style]').toArray())$(el).attr('style',await stylesheet(path,$(el).attr('style')))
  for(const attr of ['src','poster'])for(const el of $('img['+attr+'],source['+attr+'],video['+attr+'],audio['+attr+'],input[type=image]['+attr+']').toArray()) {
    $(el).attr(attr,await asset(path,$(el).attr(attr)))
  }
  for(const el of $('[srcset]').toArray()) {
    const parts=$(el).attr('srcset').split(',').map(s=>s.trim().split(/\s+/u))
    const entries=[]
    for(const [url,size] of parts)entries.push(await asset(path,url)+(size?' '+size:''))
    $(el).attr('srcset',entries.join(', '))
  }
  const html=$.html()
  if(Buffer.byteLength(html)>maxBytes)throw Error('内联后的应用超过 260 KB，请选择较小的入口。')
  return {html,title:$('title').first().text().trim().slice(0,128)||repository.split('/')[1],fileCount:files.size}
}
