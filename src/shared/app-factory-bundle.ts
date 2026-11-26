export const FACTORY_BUNDLE_SCHEME = 'odyssey-factory'
const prefix = '<!--odyssey-factory-bundle-v1:'
const suffix = '-->'

export type FactoryBundleRef = {repo:string; commit:string; entry:string}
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
export function normalizeFactoryBundle(value:unknown):FactoryBundleRef|undefined {
  if(!value || typeof value!=='object')return
  const {repo,commit,entry='index.html'}=value as Partial<FactoryBundleRef>
  if(typeof repo!=='string' || repo.length>141 || !/^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9_.-]{1,100}$/i.test(repo) ||
    ['.','..'].includes(repo.split('/')[1]!) || typeof commit!=='string' || !/^[a-f0-9]{40}$/.test(commit) ||
    !validBundlePath(entry) || !/\.html?$/i.test(entry)) return
  return {repo:repo.toLowerCase(),commit,entry}
}
export function serializeFactoryBundle(value:Omit<FactoryBundleRef,'entry'>&{entry?:string}) {
  const ref=normalizeFactoryBundle(value)
  if(!ref)throw Error('GitHub 应用引用无效。')
  return prefix+encodeURIComponent(JSON.stringify(ref)).replace(/-/g,'%2D')+suffix
}
export function parseFactoryBundle(html:unknown):FactoryBundleRef|undefined {
  if(typeof html!=='string' || html.length>8192 || !html.startsWith(prefix) || !html.endsWith(suffix))return
  try{
    const ref=normalizeFactoryBundle(JSON.parse(decodeURIComponent(html.slice(prefix.length,-suffix.length))))
    if(ref && serializeFactoryBundle(ref)===html)return ref
  }catch{ /* Other content remains an ordinary authored HTML document. */ }
}
