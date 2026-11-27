// This callback stays on the local SDK request. Only a provider's explicitly
// public summary field can call it, never a generic reasoning block or replay.
export function registerPublicModelSummary(ctx) {
 return ctx.on('agent/request-context',async({agent,turn,step,signal},next)=>{
  const request=await next(),session=agent?.session
  if(!session || session.header?.origin==='subagent' || session.header?.delegationDepth>0 || !Number.isSafeInteger(turn) || !Number.isSafeInteger(step) || turn<0 || step<0)return request
  return {...request,[Symbol.for('ework.public-model-summary')](part,delta){
   if(signal?.aborted || typeof delta!=='string' || !delta || typeof part!=='string' || !/^\d{1,8}:\d{1,8}$/u.test(part))return
   session.append('ework/model-summary',{turn,step,part,delta:delta.slice(-1600)})
  }}
 })
}
