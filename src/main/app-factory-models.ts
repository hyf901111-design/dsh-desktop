import {createHash} from 'node:crypto'
import {maximumFactoryAssetBytes} from '../shared/app-factory-assets'
import type {FactoryModel,FactoryModelInput,ModelNames} from '../shared/app-factory-models'
import {networkFetch} from './integrations/adapters/network-policy'

type Entry = Record<string,any>
const record=(value:unknown):value is Entry=>typeof value==='object' && value!==null && !Array.isArray(value)
const nonnegative=(value:unknown):value is number=>typeof value==='number' && Number.isSafeInteger(value) && value>=0
function invalid(message:string):never {throw Error('GLB 模型无效：'+message)}
function table(doc:Entry,key:string):Entry[]{
  if(doc[key]===undefined)return []
  if(!Array.isArray(doc[key]) || !doc[key].every((v:unknown)=>record(v) && (v.name===undefined || typeof v.name==='string')))invalid(key+' 格式错误')
  return doc[key]
}
function index(rows:unknown[],n:unknown,field:string){
  if(!nonnegative(n)||n>=rows.length)invalid(field+' 引用了不存在的项目')
  return n
}
function names(rows:Entry[]):ModelNames {
  const named=rows.flatMap(row=>typeof row.name==='string'&&row.name?[row.name]:[])
  // Keep tool replies bounded; omit oversize names rather than rewriting a real name.
  const listed=named.filter(name=>name.length<=256).slice(0,128)
  return {count:rows.length,names:listed,...(listed.length<named.length && {omittedNames:named.length-listed.length})}
}
function embedded(uri:unknown){
  if(typeof uri!=='string'||!/^data:[^,]*;base64,/i.test(uri))invalid('文件引用了外部资源，需要把贴图和缓冲区嵌入 GLB')
  const data=uri.slice(uri.indexOf(',')+1)
  const padding=data.indexOf('=')
  if(!data.length || data.length%4 || /[^A-Za-z0-9+/=]/.test(data) ||
    padding!==-1 && !['=','=='].includes(data.slice(padding)))invalid('内嵌资源的编码错误')
  return Buffer.byteLength(data,'base64')
}
const componentWidths:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
const shapes:Record<string,[number,number]>={SCALAR:[1,1],VEC2:[1,2],VEC3:[1,3],VEC4:[1,4],MAT2:[2,2],MAT3:[3,3],MAT4:[4,4]}
function validateAccessor(accessor:Entry,views:Entry[]) {
  const {count,type,componentType}=accessor
  if(!nonnegative(count)||!count||typeof componentType!=='number'||typeof type!=='string'||!Object.hasOwn(componentWidths,componentType)||!Object.hasOwn(shapes,type))invalid('accessor 类型或数量错误')
  const componentWidth=componentWidths[componentType]!
  const [columns,rows]=shapes[type]!
  const columnBytes=rows*componentWidth
  const columnStride=columns===1?columnBytes:Math.ceil(columnBytes/4)*4
  const stride=columns*columnStride,span=(columns-1)*columnStride+columnBytes
  function range(viewIndex:unknown,offset:unknown,n:number,lastSize:number,defaultStride:number,alignment:number) {
    const view=views[index(views,viewIndex,'accessor.bufferView')]!
    const step=view.byteStride??defaultStride
    if(!nonnegative(offset)||offset%alignment||((view.byteOffset??0)+offset)%alignment||step<lastSize ||
      offset+(n-1)*step+lastSize>view.byteLength)invalid('accessor 超出缓冲区边界或未对齐')
  }
  if(accessor.bufferView!==undefined)range(accessor.bufferView,accessor.byteOffset??0,count,span,stride,componentWidth)
  if(accessor.sparse!==undefined){
    const sparse=accessor.sparse
    if(!record(sparse)||!nonnegative(sparse.count)||!sparse.count||sparse.count>count ||
      !record(sparse.indices)||!record(sparse.values)||![5121,5123,5125].includes(sparse.indices.componentType))invalid('稀疏 accessor 无效')
    const width=componentWidths[sparse.indices.componentType]!
    range(sparse.indices.bufferView,sparse.indices.byteOffset??0,sparse.count,width,width,width)
    range(sparse.values.bufferView,sparse.values.byteOffset??0,sparse.count,span,stride,componentWidth)
  }
}
export function inspectFactoryGlb(bytes:Buffer) {
  if(bytes.length<20||bytes.length>maximumFactoryAssetBytes||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)invalid('文件头、版本或长度错误')
  let metadata:unknown,binaryLength:number|undefined,chunk=0
  for(let offset=12;offset<bytes.length;chunk++){
    if(offset+8>bytes.length)invalid('数据块不完整')
    const size=bytes.readUInt32LE(offset),type=bytes.readUInt32LE(offset+4),start=offset+8
    if(size%4 || start+size>bytes.length)invalid('数据块长度错误')
    if(type===0x4e4f534a){
      if(chunk!==0)invalid('JSON 块顺序错误')
      try{metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(start,start+size)))}catch{invalid('模型说明无法解析')}
    }else if(type===0x004e4942){
      if(chunk!==1||binaryLength!==undefined)invalid('二进制块顺序错误')
      binaryLength=size
    }else if(!chunk)invalid('首个数据块不是 JSON')
    offset=start+size
  }
  if(!record(metadata)||!record(metadata.asset)||metadata.asset.version!=='2.0')invalid('需要 glTF 2.0 资产')
  const doc=metadata,buffers=table(doc,'buffers'),views=table(doc,'bufferViews'),accessors=table(doc,'accessors'),images=table(doc,'images')
  const nodes=table(doc,'nodes'),meshes=table(doc,'meshes'),materials=table(doc,'materials'),skins=table(doc,'skins'),animations=table(doc,'animations'),scenes=table(doc,'scenes')
  const requiredExtensions=doc.extensionsRequired??[]
  if(!Array.isArray(requiredExtensions)||requiredExtensions.some(key=>typeof key!=='string'||!key||key.length>256))invalid('extensionsRequired 格式错误')
  const meshoptKey=requiredExtensions.find(key=>key==='EXT_meshopt_compression'||key==='KHR_meshopt_compression')
  const placeholders=new Set<number>()
  buffers.forEach((buffer,i)=>{
    if(!nonnegative(buffer.byteLength)||!buffer.byteLength)invalid('buffer.byteLength 错误')
    if(buffer.uri!==undefined){if(embedded(buffer.uri)!==buffer.byteLength)invalid('内嵌缓冲区长度不符')}
    else if(i===0&&binaryLength!==undefined){
      if(binaryLength<buffer.byteLength||binaryLength-buffer.byteLength>3)invalid('二进制缓冲区长度不符')
    }else if(meshoptKey)placeholders.add(i)
    else invalid('缺少内嵌二进制缓冲区')
  })
  for(const view of views){
    const buffer=buffers[index(buffers,view.buffer,'bufferView.buffer')]!
    // Meshopt GLBs may reserve a virtual buffer for decoded views. Verify their actual compressed bytes separately.
    const compression=meshoptKey&&view.extensions?.[meshoptKey]
    if(placeholders.has(view.buffer)&&!record(compression))invalid('缺少压缩缓冲区的二进制来源')
    if(compression){
      const source=buffers[index(buffers,compression.buffer,'meshopt.buffer')]!
      if(placeholders.has(compression.buffer)||!nonnegative(compression.byteOffset??0)||!nonnegative(compression.byteLength)||!compression.byteLength ||
        (compression.byteOffset??0)+compression.byteLength>source.byteLength)invalid('压缩数据超出缓冲区边界')
    }
    if(view.byteStride!==undefined && (!nonnegative(view.byteStride)||view.byteStride<4||view.byteStride>252||view.byteStride%4))invalid('bufferView.byteStride 错误')
    if(!nonnegative(view.byteOffset??0)||!nonnegative(view.byteLength)||!view.byteLength||(view.byteOffset??0)+view.byteLength>buffer.byteLength)invalid('bufferView 超出缓冲区边界')
  }
  for(const item of accessors)validateAccessor(item,views)
  for(const image of images){
    if(image.uri!==undefined){if(image.bufferView!==undefined)invalid('贴图数据源重复');embedded(image.uri)}
    else {index(views,image.bufferView,'image.bufferView');if(typeof image.mimeType!=='string'||!image.mimeType.startsWith('image/'))invalid('贴图格式错误')}
  }
  // Extensions may contain URI-based resources as well. extras holds author metadata, never runtime content.
  const pending:unknown[]=[doc]
  while(pending.length){
    const next=pending.pop()
    if(!record(next)&&!Array.isArray(next))continue
    for(const [key,value] of Object.entries(next)){
      if(key==='uri' && (typeof value!=='string'||!value.startsWith('data:')))invalid('模型需要其他外部文件')
      if(key!=='extras'&&value&&typeof value==='object')pending.push(value)
    }
  }
  const references=(rows:Entry[],values:unknown,field:string)=>{
    if(!Array.isArray(values))invalid(field+' 不是索引列表')
    return values.map(n=>index(rows,n,field))
  }
  if(doc.scene!==undefined)index(scenes,doc.scene,'scene')
  for(const scene of scenes)if(scene.nodes!==undefined)references(nodes,scene.nodes,'scene.nodes')
  for(const node of nodes){
    if(node.children!==undefined)references(nodes,node.children,'node.children')
    if(node.mesh!==undefined)index(meshes,node.mesh,'node.mesh')
    if(node.skin!==undefined)index(skins,node.skin,'node.skin')
  }
  for(const mesh of meshes){
    if(!Array.isArray(mesh.primitives)||!mesh.primitives.length)invalid('mesh.primitives 为空')
    for(const primitive of mesh.primitives){
      if(!record(primitive)||!record(primitive.attributes)||!Object.keys(primitive.attributes).length)invalid('primitive.attributes 格式错误')
      for(const n of Object.values(primitive.attributes))index(accessors,n,'primitive.attributes')
      const draco=primitive.extensions?.KHR_draco_mesh_compression
      if(draco)index(views,draco.bufferView,'draco.bufferView')
      if(primitive.indices!==undefined)index(accessors,primitive.indices,'primitive.indices')
      if(primitive.material!==undefined)index(materials,primitive.material,'primitive.material')
    }
  }
  const joints=new Set<number>()
  for(const skin of skins){
    if(!Array.isArray(skin.joints)||!skin.joints.length)invalid('skin.joints 为空')
    for(const n of references(nodes,skin.joints,'skin.joints'))joints.add(n)
    if(skin.skeleton!==undefined)index(nodes,skin.skeleton,'skin.skeleton')
    if(skin.inverseBindMatrices!==undefined)index(accessors,skin.inverseBindMatrices,'skin.inverseBindMatrices')
  }
  for(const animation of animations){
    const channels=table(animation,'channels'),samplers=table(animation,'samplers')
    if(!channels.length||!samplers.length)invalid('动画采样器或通道为空')
    for(const sampler of samplers){index(accessors,sampler.input,'animation.input');index(accessors,sampler.output,'animation.output')}
    for(const channel of channels){
      index(samplers,channel.sampler,'animation.sampler')
      if(!record(channel.target)||typeof channel.target.path!=='string')invalid('动画目标错误')
      if(channel.target.node!==undefined)index(nodes,channel.target.node,'animation.target.node')
    }
  }
  return {nodes:names(nodes),meshes:names(meshes),skins:names(skins),joints:names([...joints].map(i=>nodes[i]!)),animations:names(animations),
    ...(requiredExtensions.length && {requiredExtensions:requiredExtensions.slice(0,64)}),
    ...(typeof doc.asset.copyright==='string'&&doc.asset.copyright.trim()&&{copyright:doc.asset.copyright.slice(0,1000)})}
}

function httpsUrl(input:unknown) {
  if(typeof input!=='string'||input.length>8192)throw Error('请提供公开模型的 HTTPS 下载地址。')
  let url:URL
  try{url=new URL(input)}catch{throw Error('模型地址无效。')}
  if(url.protocol!=='https:'||url.username||url.password)throw Error('模型需要不含登录凭据的 HTTPS 地址。')
  return url
}
const creditUrl=(url:URL)=>url.origin+url.pathname
type ModelDownload=(url:URL,init:RequestInit)=>Promise<Response>
const fetchModel:ModelDownload=(url,init)=>networkFetch(url,init,{},{
  timeoutMs:90000,
  maxResponseBytes:maximumFactoryAssetBytes
})

export async function downloadFactoryModel(input:FactoryModelInput,signal:AbortSignal,download:ModelDownload=fetchModel) {
  signal.throwIfAborted()
  const url=httpsUrl(input?.url)
  const sourceUrl=input.sourceUrl===undefined?undefined:creditUrl(httpsUrl(input.sourceUrl))
  if(input.name!==undefined&&(typeof input.name!=='string'||input.name.length>160))throw Error('模型名称限 160 个字符。')
  if(input.license!==undefined&&(typeof input.license!=='string'||input.license.length>600))throw Error('模型许可说明限 600 个字符。')
  const response=await download(url,{signal,headers:{
    Accept:'model/gltf-binary, application/octet-stream;q=0.9',
    'Accept-Encoding':'identity'
  }})
  if(!response.ok||Number(response.headers.get('content-length'))>maximumFactoryAssetBytes){
    await response.body?.cancel()
    throw Error(response.ok?'模型超过附件大小限制。':'模型下载返回 HTTP '+response.status)
  }
  const bytes=Buffer.from(await response.arrayBuffer())
  signal.throwIfAborted()
  const info=inspectFactoryGlb(bytes)
  const sha256=createHash('sha256').update(bytes).digest('hex')
  const name=input.name?.trim()||url.pathname.split('/').filter(Boolean).at(-1)?.slice(0,160)||'GLB'
  const license=input.license?.trim()
  const model:FactoryModel={
    id:'glb-'+sha256,sha256,name,url:creditUrl(url),bytes:bytes.length,
    ...(sourceUrl&&{sourceUrl}),...(license&&{license}),...info
  }
  return {model,bytes}
}
