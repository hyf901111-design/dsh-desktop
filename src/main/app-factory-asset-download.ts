import {createHash} from 'node:crypto'
import {DOMParser} from '@xmldom/xmldom'
import {glbMimeType,type FactoryAssetInput,type FactoryAssetMetadata} from '../shared/app-factory-models'
import {creditUrl,publicFileUrl,readPublicFileBytes,type PublicFileDownload} from './public-file-download'
import {detectBinaryMediaType} from './state/research-file-preview'

export type FactoryAssetDownload=PublicFileDownload

function staticSvg(bytes:Buffer) {
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml))throw Error('SVG 需为独立静态图片。')
  const root=new DOMParser({onError:()=>{throw Error('SVG 格式无效。')}}).parseFromString(xml,'image/svg+xml').documentElement
  if(!root||root.localName!=='svg'||root.namespaceURI!=='http://www.w3.org/2000/svg')throw Error('SVG 根元素无效。')
  const elements=[root]
  const localReference=(value:string)=>value.trim().startsWith('#') || /^data:(?:image\/(?:png|jpeg|gif|webp|avif)|font\/(?:woff2?|ttf|otf));base64,[A-Za-z0-9+/=]+$/i.test(value)
  const staticStyle=(value:string)=>{
    if(/@import|javascript:/i.test(value))throw Error('SVG 样式含有外部内容。')
    for(const match of value.matchAll(/url\(\s*(['"]?)([^)]+?)\1\s*\)/gi))if(!localReference(match[2]!))throw Error('SVG 样式需要外部资源。')
  }
  while(elements.length){
    const el=elements.pop()!
    const name=el.localName??el.tagName
    if(el.namespaceURI!==root.namespaceURI||/^(?:script|foreignObject|iframe|animate.*|set|discard)$/i.test(name))throw Error('SVG 含有非静态内容。')
    if(name==='metadata')continue
    if(name==='style')staticStyle(el.textContent??'')
    for(const attr of Array.from(el.attributes)){
      const key=attr.localName??attr.name
      if(/^on/i.test(key)||key==='href'&&!localReference(attr.value))throw Error('SVG 含有外部引用或事件。')
      if(key==='style'||attr.value.includes('url('))staticStyle(attr.value)
    }
    for(const child of Array.from(el.childNodes))if(child.nodeType===1)elements.push(child as typeof el)
  }
}
function contentType(bytes:Buffer,declared:string,path:string) {
  if(bytes.subarray(0,4).equals(Buffer.from('glTF')))return glbMimeType
  const start=bytes.subarray(0,12).toString('hex')
  if(start==='ab4b5458203131bb0d0a1a0a'&&bytes.length>=64)return 'image/ktx'
  if(start==='ab4b5458203230bb0d0a1a0a'&&bytes.length>=80)return 'image/ktx2'
  if(bytes.length>=128&&bytes.toString('ascii',0,4)==='DDS '&&bytes.readUInt32LE(4)===124)return 'image/vnd-ms.dds'
  if(bytes.length>42&&bytes.toString('ascii',0,4)==='fLaC')return 'audio/flac'
  if(/^#\?(?:RADIANCE|RGBE)\r?\n/.test(bytes.toString('ascii',0,16)))return 'image/vnd.radiance'
  if(bytes.length>=8 && bytes[0]===0xff && (bytes[1]! & 0xf6)===0xf0)return 'audio/aac'
  if(bytes.toString('ascii',4,12).startsWith('ftypM4A '))return 'audio/mp4'
  const mime=detectBinaryMediaType(bytes,declared,path)
  if(!mime)throw Error('文件内容不是支持的图片、音视频、纹理、字体或 GLB 素材。请使用实际文件的下载地址。')
  if((mime==='font/woff'||mime==='font/woff2')&&(bytes.length<44||bytes.readUInt32BE(8)!==bytes.length))throw Error('字体文件长度无效。')
  if(mime==='image/png'&&(bytes.length<33||bytes.toString('ascii',12,16)!=='IHDR'||!bytes.readUInt32BE(16)||!bytes.readUInt32BE(20)))throw Error('PNG 图片头无效。')
  if(mime==='audio/wav'&&(bytes.length<44||bytes.readUInt32LE(4)>bytes.length-8))throw Error('WAV 容器长度无效。')
  if(mime==='image/svg+xml')staticSvg(bytes)
  return mime
}
export async function downloadProjectAssetFile(input:FactoryAssetInput,signal:AbortSignal,modelOnly:boolean,download?:FactoryAssetDownload) {
  signal.throwIfAborted()
  const url=publicFileUrl(input?.url)
  const sourceUrl=input.sourceUrl===undefined?undefined:creditUrl(publicFileUrl(input.sourceUrl))
  if(input.name!==undefined&&(typeof input.name!=='string'||input.name.length>160))throw Error('素材名称限 160 个字符。')
  if(input.license!==undefined&&(typeof input.license!=='string'||input.license.length>600))throw Error('素材许可说明限 600 个字符。')
  const {bytes,declared}=await readPublicFileBytes(url,signal,modelOnly?'model/gltf-binary, application/octet-stream;q=0.9':'*/*',download)
  const mimeType=modelOnly?glbMimeType:contentType(bytes,declared,url.pathname)
  const sha256=createHash('sha256').update(bytes).digest('hex')
  const name=input.name?.trim()||url.pathname.split('/').filter(Boolean).at(-1)?.slice(0,160)||'素材'
  const license=input.license?.trim()
  const metadata:FactoryAssetMetadata={
    id:(mimeType===glbMimeType?'glb-':'asset-')+sha256,sha256,name,url:creditUrl(url),bytes:bytes.length,mimeType,
    ...(sourceUrl&&{sourceUrl}),...(license&&{license})
  }
  return {metadata,bytes}
}

