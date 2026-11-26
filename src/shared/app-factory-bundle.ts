export const FACTORY_BUNDLE_SCHEME = 'odyssey-factory'
const prefix = '<!--odyssey-factory-bundle-v1:'
const suffix = '-->'

export type FactoryBundleEdit = {path:string; selector:string; tag:string; text?:string; styles?:Record<string,string>}
export type FactoryBundleRef = {repo:string; commit:string; entry:string; edits?:FactoryBundleEdit[]}
export type FactoryBundleScope = 'draft' | 'published'
export type FactoryBundleRequest = {
  owner:string; projectId:string; scope:FactoryBundleScope; ref:FactoryBundleRef
  nonce:string; theme:'dark'|'light'
}
export type FactoryBundleAddress = {origin:string; url:string}

export function validBundlePath(path:unknown): path is string {
  return typeof path==='string' && path.length>0 && path.length<=2048 &&
    path.split('/').every(part=>part!=='.' && part!=='..' && part.length>0 && !/[\\:%?#\u0000-\u001f\u007f]/u.test(part))
}
function normalizeBundleEdit(value:unknown):FactoryBundleEdit|undefined {
  if (!value || typeof value!=='object') return
  const {path,selector,tag,text,styles}=value as Partial<FactoryBundleEdit>
  if (typeof path!=='string' || !path || path.length>2048 || typeof selector!=='string' || !selector || selector.length>1024 ||
      typeof tag!=='string' || !/^[a-z][a-z0-9-]{0,79}$/.test(tag) ||
      (text!==undefined && (typeof text!=='string' || text.length>2000)) ||
      (styles!==undefined && (!styles || typeof styles!=='object' || Array.isArray(styles)))) return
  const entries=Object.entries(styles??{})
  if ((!entries.length && text===undefined) || entries.length>24 ||
      entries.some(([key,val])=>!/^[-a-z][a-z0-9-]{0,63}$/.test(key) || typeof val!=='string' || !val || val.length>500)) return
  return {path,selector,tag,...(text!==undefined && {text}),...(entries.length && {styles:Object.fromEntries(entries)})}
}
export function normalizeFactoryBundle(value:unknown):FactoryBundleRef|undefined {
  if(!value || typeof value!=='object')return
  const {repo,commit,entry='index.html',edits}=value as Partial<FactoryBundleRef>
  if(typeof repo!=='string' || repo.length>141 || !/^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9_.-]{1,100}$/i.test(repo) ||
    ['.','..'].includes(repo.split('/')[1]!) || typeof commit!=='string' || !/^[a-f0-9]{40}$/.test(commit) ||
    !validBundlePath(entry) || !/\.html?$/i.test(entry)) return
  const ref={repo:repo.toLowerCase(),commit,entry}
  if (edits===undefined) return ref
  if (!Array.isArray(edits) || !edits.length || edits.length>64) return
  const normalized:FactoryBundleEdit[]=[]
  for (const edit of edits) {
    const result=normalizeBundleEdit(edit)
    if (!result) return
    normalized.push(result)
  }
  return {...ref,edits:normalized}
}
export function withFactoryBundleEdit(ref:FactoryBundleRef, change:FactoryBundleEdit) {
  const edit=normalizeBundleEdit(change)
  if (!edit) throw Error('标记修改需要明确的元素、文字或 CSS 属性。')
  const edits=[...(ref.edits??[])]
  const index=edits.findIndex(e=>e.path===edit.path && e.selector===edit.selector && e.tag===edit.tag)
  if(index<0) edits.push(edit)
  else edits[index]={...edits[index]!,...edit,...(edit.styles && {styles:{...edits[index]!.styles,...edit.styles}})}
  return serializeFactoryBundle({...ref,edits})
}
export function serializeFactoryBundle(value:Omit<FactoryBundleRef,'entry'>&{entry?:string}) {
  const ref=normalizeFactoryBundle(value)
  if(!ref)throw Error('GitHub 应用引用无效。')
  const html=prefix+encodeURIComponent(JSON.stringify(ref)).replace(/-/g,'%2D')+suffix
  if(html.length>128000)throw Error('当前项目的标记修改过多。')
  return html
}
export function parseFactoryBundle(html:unknown):FactoryBundleRef|undefined {
  if(typeof html!=='string' || html.length>128000 || !html.startsWith(prefix) || !html.endsWith(suffix))return
  try{
    const ref=normalizeFactoryBundle(JSON.parse(decodeURIComponent(html.slice(prefix.length,-suffix.length))))
    if(ref && serializeFactoryBundle(ref)===html)return ref
  }catch{ /* Other content remains an ordinary authored HTML document. */ }
}
