import {basename,extname} from 'node:path'
import {detectBinaryMediaType} from '../state/research-file-preview'
import {creditUrl,publicFileUrl,readPublicFileBytes,type PublicFileDownload} from '../public-file-download'

function sourceName(url:URL,disposition:string|null) {
  const encoded=disposition?.match(/(?:^|;)\s*filename\*=UTF-8''([^;\s]+)/i)?.[1]
  const plain=disposition?.match(/(?:^|;)\s*filename=(?:"([^"]+)"|([^;\s]+))/i)
  const fromUrl=basename(url.pathname)
  let name=plain?.[1]??plain?.[2]??fromUrl
  try{if(encoded || !plain)name=decodeURIComponent(encoded??fromUrl)}catch{}
  const clean=basename(name.replaceAll('\\','/')).replace(/[\p{Cc}\p{Cf}]/gu,'').trim()
  if(Buffer.byteLength(clean)<=160)return clean
  const extension=extname(clean)
  const suffix=extension.length<=16?extension:''
  let base=''
  for(const char of clean.slice(0,clean.length-suffix.length)){
    if(Buffer.byteLength(base+char+suffix)>160)break
    base+=char
  }
  return base+suffix
}

/** Return bytes to the authenticated Harness. Its active session owns the filesystem destination. */
export async function readPublicAttachment(input:unknown,signal:AbortSignal,download?:PublicFileDownload) {
  const url=publicFileUrl(input)
  const {bytes,declared,disposition}=await readPublicFileBytes(url,signal,'*/*',download)
  const prefix=bytes.subarray(0,512).toString('utf8').trimStart()
  const name=sourceName(url,disposition)
  const htmlFile=/^attachment(?:;|$)/i.test(disposition??'')&&/\.x?html?$/i.test(name)
  if(!htmlFile&&(declared==='text/html'||declared==='application/xhtml+xml'||/^(?:<!doctype\s+html|<html(?:\s|>))/i.test(prefix)))
    throw Error('此地址返回网页。请读取作品或资料页面，找到实际公开文件的 HTTPS 下载地址。')
  const mime=bytes.subarray(0,5).toString('ascii')==='%PDF-'?'application/pdf':
    bytes.subarray(0,4).toString('ascii')==='glTF'?'model/gltf-binary':
    detectBinaryMediaType(bytes,declared,name)||(declared!=='application/vnd.github.raw+json'&&/^[\w.+-]+\/[\w.+-]+$/.test(declared)?declared:'application/octet-stream')
  return {name,mimeType:mime,source:creditUrl(url),bytes}
}
