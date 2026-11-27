import {maximumFactoryAssetBytes} from '../shared/app-factory-assets'
import {downloadFactoryFileSource} from './app-factory-file-source'
import {networkFetch} from './integrations/adapters/network-policy'

export function publicFileUrl(input:unknown) {
  if(typeof input!=='string'||input.length>8192)throw Error('请提供公开素材的 HTTPS 下载地址。')
  let url:URL
  try{url=new URL(input)}catch{throw Error('素材地址无效。')}
  if(url.protocol!=='https:'||url.username||url.password)throw Error('素材需要不含登录凭据的 HTTPS 地址。')
  return url
}
export const creditUrl=(url:URL)=>url.origin+url.pathname
export type PublicFileDownload=(url:URL,init:RequestInit)=>Promise<Response>
const fetchPublicFile:PublicFileDownload=(url,init)=>networkFetch(url,init,{},{
  timeoutMs:90000,
  maxResponseBytes:maximumFactoryAssetBytes
})

export async function readPublicFileBytes(url:URL,signal:AbortSignal,accept='*/*',download:PublicFileDownload=fetchPublicFile) {
  signal.throwIfAborted()
  const response=await downloadFactoryFileSource(url,{signal,headers:{
    Accept:accept,
    'Accept-Encoding':'identity'
  }},download)
  if(!response.ok||Number(response.headers.get('content-length'))>maximumFactoryAssetBytes){
    await response.body?.cancel()
    throw Error(response.ok?'素材超过附件大小限制。':'素材下载返回 HTTP '+response.status+'。请核对作者发布的公开 HTTPS 文件直链。需要登录时，请选用已获许可的公开下载来源。')
  }
  const bytes=Buffer.from(await response.arrayBuffer())
  signal.throwIfAborted()
  if(!bytes.length||bytes.length>maximumFactoryAssetBytes)throw Error('素材为空或超过附件大小限制。')
  const declared=response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()??''
  return {bytes,declared,disposition:response.headers.get('content-disposition')}
}
