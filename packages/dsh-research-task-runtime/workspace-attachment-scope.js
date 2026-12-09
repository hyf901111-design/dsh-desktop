import {AsyncLocalStorage} from 'node:async_hooks'

// A direct model conversation has its own native request lifecycle. Bind its
// authority only while that host dispatches a tool on behalf of this agent.
const scopes = new AsyncLocalStorage()

export function withWorkspaceAttachmentScope(ctx, agent, scope, dispatch) {
  if (agent?.session !== scope.session || ctx.agents?.get(agent.id) !== agent || typeof scope.assertCurrent !== 'function') {
    throw Error('会话附件的请求已失效。')
  }
  scope.assertCurrent()
  const binding = {agent, scope, active:true}
  return scopes.run(binding, async () => {
    try { return await dispatch() }
    finally { binding.active = false }
  })
}

export function directWorkspaceAttachmentScope(agent) {
  const binding = scopes.getStore()
  if (!binding || binding.agent !== agent) return
  if (!binding.active || agent.session !== binding.scope.session) throw Error('会话附件的请求已失效。')
  binding.scope.signal?.throwIfAborted()
  binding.scope.assertCurrent()
  return binding.scope
}
