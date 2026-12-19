export type ChatAppSource = {kind:'file'|'component'; value:string}
export type ChatAppOrigin = ChatAppSource & {sessionId:string}
export type ChatAppPublication = {intent:'publish'|'update'|'new'; sources:ChatAppSource[]}
export type ChatAppLink = {id:string; source:ChatAppSource; versionId:string}
export type ChatAppCandidate = {
  source:ChatAppSource
  name:string
  description:string
  html:string
  warning?:string
}

export function validChatSession(id:unknown):id is string {
  return typeof id==='string' && /^[\w-]{1,256}$/u.test(id) && !/^(athena|scheduled|quick-command)-/.test(id)
}
export function validChatSource(value:unknown):value is ChatAppSource {
  const source=value as Partial<ChatAppSource>|undefined, name=source?.value
  if (typeof name!=='string' || !name.trim() || /[\x00-\x1f\x7f]/u.test(name)) return false
  if (source?.kind==='component') return name.length<=256
  return source?.kind==='file' && name.length<=2048 && !/[\\:]/.test(name) &&
    /(?:\.html?|(?:^|\/)package\.json)$/iu.test(name) &&
    name.split('/').every(part=>part && !part.startsWith('.') && !/^node_modules$/i.test(part))
}
export function validChatPublication(value:unknown):value is ChatAppPublication {
  const request=value as Partial<ChatAppPublication>|undefined
  return !!request && ['publish','new','update'].includes(request.intent ?? '') &&
    Array.isArray(request.sources) && request.sources.length<=16 && request.sources.every(validChatSource)
}
export function sameChatSource(left:ChatAppSource,right:ChatAppSource) {
  return left.kind===right.kind && left.value===right.value
}
