import {parse} from '@babel/parser'
import {EworkImageLightbox,EworkGalleryImage,IMAGE_PREVIEW_CSS as CSS} from '../../src/shared/image-lightbox.mjs'

const START='/* ework:image-preview-gallery:v1 */',END='/* ework:image-preview-gallery:end */'

function EworkImageGallery({images,load,align,labels,runtime}) {
 const {react,MessageImage,ImageLightbox,GalleryImage}=runtime,h=react.createElement,[selected,setSelected]=react.useState(null)
 const key=(image,index)=>image.attachment.attachmentId+':'+index
 const index=selected?images.findIndex((image,i)=>key(image,i)===selected.key):-1
 const close=react.useCallback(()=>setSelected(null),[])
 react.useEffect(()=>{if(selected&&index<0)close()},[selected,index,close])
 if(images.length===0)return null
 const move=delta=>{const next=index+delta;if(next>=0&&next<images.length)setSelected({key:key(images[next],next)})}
 return h(react.Fragment,null,
  h('div',{className:runtime.gallery,'data-align':align},images.map((image,i)=>h(MessageImage,{...image,load,variant:images.length===1?'single':'tile',labels,key:key(image,i),onOpen:src=>setSelected({key:key(image,i),src})}))),
  index>=0&&h(ImageLightbox,{labels:labels.lightbox,onClose:close,index,total:images.length,onPrevious:()=>move(-1),onNext:()=>move(1),
   downloadName:images[index].attachment.name},h(GalleryImage,{key:selected.key,attachment:images[index].attachment,load,initialSrc:selected.src,labels,runtime})))
}

function once(source,before,after){if(source.split(before).length!==2)throw Error('Image gallery anchor drifted: '+before.slice(0,90));return source.replace(before,after)}
function replaceFunction(source,name,replacement){
 const ast=parse(source,{sourceType:'module'}),node=ast.program.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name===name)
 if(!node)throw Error('Image gallery function missing: '+name)
 return source.slice(0,node.start)+replacement+source.slice(node.end)
}
export function patchImagePreviewGallery(source,web=false){
 if(source.includes(START)){
  const a=source.indexOf(START),b=source.indexOf(END,a)
  if(source.split(START).length!==2||b<a)throw Error('Image gallery owner boundary drifted')
  const runtime=source.slice(a,b).match(/const eworkImagePreviewRuntime=([^\n]+);/)
  if(!runtime)throw Error('Image gallery runtime missing')
  return source.slice(0,a)+definition(runtime[1],web)+source.slice(b+END.length)
 }
 const lightbox=web?'Nc':'ImageLightbox',gallery=web?'Im':'ImageGallery',message=web?'Rc':'MessageImage'
 // Fail closed if the frozen frontend renames its native attachment exports.
 if(web&&!source.includes('ImageGallery:Im,ImageLightbox:Nc,MessageImage:Rc'))throw Error('Image gallery frontend exports drifted')
 source=replaceFunction(source,lightbox,`function ${lightbox}(props){return eworkImagePreviewRuntime.react.createElement(EworkImageLightbox,{...props,runtime:eworkImagePreviewRuntime})}`)
 source=replaceFunction(source,gallery,`function ${gallery}(props){return eworkImagePreviewRuntime.react.createElement(EworkImageGallery,{...props,runtime:eworkImagePreviewRuntime})}`)
 if(web){source=once(source,'function Rc({attachment:n,load:r,variant:i,labels:s})','function Rc({attachment:n,load:r,variant:i,labels:s,onOpen:eworkOpen})');source=once(source,'u!==null&&C(!0)','u!==null&&(eworkOpen?eworkOpen(u):C(!0))')}
 else{source=once(source,'function MessageImage({ attachment, load, variant, labels })','function MessageImage({ attachment, load, variant, labels, onOpen })');source=once(source,'if (src !== null) setOpen(true);','if (src !== null) { if(onOpen)onOpen(src);else setOpen(true); }')}
 const runtime=web?'{react:R,portal:ln.createPortal,MessageImage:Rc,ImageLightbox:Nc,gallery:Wo.gallery}':'{react:{createElement:jsxElement,Fragment,useRef,useEffect,useState,useCallback},portal:createPortal,MessageImage,ImageLightbox,gallery:MessageImage_module_css_default.gallery}'
 // Runtime is read only after module initialization; keep function declarations hoisted.
 const at=web?source.indexOf('const $m='):source.indexOf('export { AttachmentRail,')
 if(at<0)throw Error('Image gallery insertion missing')
 return source.slice(0,at)+definition(runtime,web)+source.slice(at)
}
function definition(runtime,web=true){return START+'\n'+(!web?'const jsxElement=(type,props,...children)=>jsx(type,{...props,...(children.length?{children:children.length===1?children[0]:children}:{})});\n':'')+[EworkImageLightbox,EworkGalleryImage,EworkImageGallery].map(fn=>fn.toString()).join('\n')+'\nconst eworkImagePreviewRuntime='+runtime+';\neworkImagePreviewRuntime.GalleryImage=EworkGalleryImage;\neworkImagePreviewRuntime.css='+JSON.stringify(CSS)+';\n'+END}
