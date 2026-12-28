// Only the host's public-data client supplies a cooldown. No provider
// content, error URL, response headers or tool arguments reach the planner.
const prefix='公开数据源拒绝或限制了请求。请至少等待 '
const suffix=' 秒后再查询。不要反复重试或改查同一来源的网页。'

export function publicWaitMessage(seconds){
  return prefix+seconds+suffix
}

export function publicWaitSeconds(text){
  if(typeof text!=='string'||text.length>160)return
  const message=text.replace(/^Error: /u,'')
  if(!message.startsWith(prefix)||!message.endsWith(suffix))return
  const seconds=Number(message.slice(prefix.length,-suffix.length))
  if(Number.isSafeInteger(seconds)&&seconds>0&&seconds<=86400&&message===publicWaitMessage(seconds))return seconds
}

export function publicWaitError(api,error){
  if(typeof api.PublicDataError!=='function'||!(error instanceof api.PublicDataError)||error.code!=='RATE_LIMITED')return error
  const seconds=error.retryAfterSeconds
  if(!Number.isSafeInteger(seconds)||seconds<1||seconds>86400)return error
  return new api.PublicDataError(error.code,publicWaitMessage(seconds),seconds)
}

export function wasPublicWait(text){
  // Earlier clients recorded either of these two fixed host errors without
  // a delay. Report the cause on old boards but never invent a retry time.
  return publicWaitSeconds(text)!==undefined ||
    text==='Error: 来源拒绝或限制请求，请稍后重试或换用适用来源' ||
    text==='Error: 来源暂时限流，请在退避期结束后再查询'
}
