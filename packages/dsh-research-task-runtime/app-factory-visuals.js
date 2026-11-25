import {createHash} from 'node:crypto'
import sharp from 'sharp'

const dataImage=/data:image\/(?:jpeg|png|webp|gif);base64,[a-z\d+/=]{320,}/gi
const imageToken=/factory-image:[a-f0-9]{24}\b|factory-crop:\d+,\d+,\d+,\d+,\d+/g

export function validFactoryVisuals(images) {
  return images===undefined || Array.isArray(images) && images.length<=8 && images.every(image=>
    image && typeof image.name==='string' && image.name.length<=256 && ['image/jpeg','image/png'].includes(image.mediaType) &&
    typeof image.data==='string' && image.data.length>0 && image.data.length<=900000 && /^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) &&
    images.reduce((n,image)=>n+image.data.length,0)<=900000
}

// Offline images stay in the saved artifact. Stored assets use compact local
// references on the model wire, so subsequent edits never have to copy Base64.
export function projectFactorySource(html) {
  const assets=new Map()
  const source=html.replace(dataImage,url=>{
    const ref='factory-image:'+createHash('sha256').update(url).digest('hex').slice(0,24)
    assets.set(ref,url)
    return ref
  })
  return {source,assets}
}

export async function embedFactoryVisuals(html,previousHtml,images,signal) {
  const refs=[...new Set(html.match(imageToken)??[])]
  if(!refs.length)return html
  const {assets}=projectFactorySource(previousHtml)
  if(refs.filter(ref=>ref.startsWith('factory-crop:')).length>12)throw Error('请仅裁取少量独立视觉素材。')
  const resolved=new Map()
  for(const ref of refs) {
    signal.throwIfAborted()
    let url=assets.get(ref)
    if(ref.startsWith('factory-crop:')) {
      const [index,x,y,w,h]=ref.slice('factory-crop:'.length).split(',').map(Number)
      const image=images[index-1]
      if(!image||w<1||h<1||x+w>1000||y+h>1000||w*h>400000)throw Error('裁图范围无效。坐标以千分比表示，请只裁取插画或其他静态素材。')
      const bytes=Buffer.from(image.data,'base64')
      const options={limitInputPixels:12000000}
      const size=await sharp(bytes,options).metadata()
      if(!['jpeg','png'].includes(size.format)||!size.width||!size.height)throw Error('画板图像无法解码。')
      const left=Math.min(size.width-1,Math.round(size.width*x/1000)),top=Math.min(size.height-1,Math.round(size.height*y/1000))
      const width=Math.max(1,Math.min(size.width-left,Math.round(size.width*(x+w)/1000)-left))
      const height=Math.max(1,Math.min(size.height-top,Math.round(size.height*(y+h)/1000)-top))
      const crop=await sharp(bytes,options).extract({left,top,width,height}).resize({width:800,height:800,fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer()
      url='data:image/webp;base64,'+crop.toString('base64')
    }
    if(!url)throw Error('原应用已没有这个图片素材，请重新读取源码。')
    resolved.set(ref,url)
  }
  // Account for repeated references before allocating the final string.
  let size=Buffer.byteLength(html)
  for (const match of html.matchAll(imageToken)) {
    size+=Buffer.byteLength(resolved.get(match[0]))-Buffer.byteLength(match[0])
    if(size>260000)throw Error('嵌入图像后的应用超过 260 KB，请缩小裁区或减少素材。')
  }
  return html.replace(imageToken,ref=>resolved.get(ref))
}
