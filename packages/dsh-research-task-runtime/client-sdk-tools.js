import {renderToolsSdk,renderToolsSdkPy} from '@deepseek-ai/dsh-tools'
import {directWorkspaceAttachmentScope} from './workspace-attachment-scope.js'
import {publicWebTools,workspaceAttachmentTool} from './client-web-scope.js'

export const clientSdkTools = Symbol('client-scoped-sdk-tools')

// Code Mode collapses the scoped registry into run_code before the app modes
// filter their tools. Route the underlying schemas through those same policies,
// then render just the resulting SDK at the boundary closest to the provider.
export function registerClientSdkTools(ctx) {
  const assemblies = new WeakMap(), dispatch = new WeakMap()
  const assembly = ctx.on('system-prompt/assemble', async (_assembly, {agent}, next) => {
    const result = await next()
    if (!agent || agent.session?.header?.origin === 'subagent' || agent.session?.header?.delegationDepth > 0) return result
    assemblies.delete(agent)
    const section = result.sections.find(section => section.name === 'tools:sdk')
    if (!section?.text || !result.tools.some(tool => tool.name === 'run_code')) return result
    const tools = ctx.tools.schemas(agent).filter(tool => tool.name !== 'run_code')
    const outputs = new Map(tools.map(tool => [tool.name,ctx.tools.get(tool.name,agent).output.schema]))
    const render = ctx.get('codeRuntime')?.language === 'python' ? renderToolsSdkPy : renderToolsSdk
    assemblies.set(agent,{section:section.text,tools,outputs,render,mode:ctx.tools.modeFor(agent)})
    return result
  })
  // Registered after the app policies so they receive an ordinary callable
  // tool list on unwind, including special steps which intentionally use none.
  const expand = ctx.on('agent/request-context',async ({agent},next) => {
    const request=await next(), source=assemblies.get(agent)
    const transport=request.tools?.find(tool=>tool.name==='run_code')
    if (!source || !transport || !request.messages?.some(m=>m.role==='user' && ['user','goal'].includes(m.source?.kind))) return request
    const live=new Set(ctx.tools.schemas(agent).map(tool=>tool.name))
    const tools=(source.mode==='code' ? source.tools : request.tools.filter(tool=>tool!==transport)).filter(tool=>live.has(tool.name))
    return {...request,tools,[clientSdkTools]:{source,transport}}
  })
  const collapse = ctx.on('agent/request-context',async ({agent,turn,step,signal},next) => {
    const request=await next()
    signal?.throwIfAborted()
    dispatch.delete(agent)
    const context=request[clientSdkTools]
    if (!context) {
      if (agent && agent.session?.header?.origin!=='subagent' && !(agent.session?.header?.delegationDepth>0) &&
          request.messages?.some(m=>m.role==='user' && ['user','goal'].includes(m.source?.kind))) {
        const names=new Set(request.tools?.map(tool=>tool.name))
        dispatch.set(agent,{names,transport:names.has('run_code'),turn,step})
      }
      return request
    }
    const {source,transport}=context
    const allowed=(request.tools??[]).filter(tool=>source.outputs.has(tool.name))
    const names=new Set(allowed.map(tool=>tool.name))
    dispatch.set(agent,{names,transport:names.size>0,turn,step})
    const sdk=allowed.length ? source.render(allowed.map(tool=>({...tool,output:source.outputs.get(tool.name)}))) : ''
    const system=request.system??''
    const scopedSystem=system.includes(source.section) ? system.replace(source.section,()=>sdk) : [system,sdk].filter(Boolean).join('\n\n')
    const tools=source.mode==='code' ? [] : [...allowed]
    if (allowed.length) tools.push(transport)
    const {[clientSdkTools]:_scope,...wire}=request
    return {...wire,tools,system:scopedSystem}
  },{prepend:true})
  // The worker uses the live registry for each nested call. Guessing an
  // omitted SDK member must not grant it, even if it is registered globally.
  const guard=ctx.tools.guard?.(exec=>{
    if((exec.name==='run_code'||exec.name===workspaceAttachmentTool||publicWebTools.includes(exec.name))&&directWorkspaceAttachmentScope(exec.agent))return
    const scope=dispatch.get(exec.agent)
    if (!scope || (exec.name==='run_code' ? scope.transport : scope.names.has(exec.name))) return
    if (exec.parent!==undefined || exec.name==='run_code') return '该工具不在本轮已授权的范围内。'
    // A model can return an unadvertised native name. Match its actual call
    // receipt so separate host-initiated operations keep their own scope.
    for(let i=exec.agent.session.events.length-1;i>=0;i--){
      const event=exec.agent.session.events[i]
      if(event.type==='turn/start' || event.type==='turn/end') break
      if(event.type==='tool/call' && event.data.callId===exec.callId && event.data.turn===scope.turn && event.data.step===scope.step)
        return '该工具不在本轮已授权的范围内。'
    }
  })
  return ()=>{guard?.();collapse();expand();assembly()}
}
