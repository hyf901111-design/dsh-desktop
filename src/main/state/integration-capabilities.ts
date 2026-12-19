import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import type {CapabilityHandler, CapabilityReceipt, ClientCapabilityArguments} from '../../../packages/dsh-research-task-runtime/client-capabilities'
import {emptyConnectionDraft, type ConnectionDraft, type IntegrationCommand, type IntegrationReply, type IntegrationRow,
  type IntegrationSnapshot,type MarketEntry, type MarketKind, type UiOperation} from '../../shared/integration-ui'
import {connectionOutline,type ConnectionFields,type IntegrationWorkspaceCommand,type IntegrationWorkspaceState,
  type ManagementReview} from '../../shared/management-workspace'
import {canChange,requireTarget,reviewAction,type ManagementDependencies} from './management-helpers'
import {checkConnectionEdit,configuredTools,connectionPatch,connectionReview,pluginDocument,skillDocument} from './integration-authoring'

type Handlers={
  listIntegrations:CapabilityHandler<'integrations.list'>
  toggleIntegration:CapabilityHandler<'integrations.set_enabled'>
  inspectIntegration:CapabilityHandler<'integrations.inspect'>
  integrationWorkspace:CapabilityHandler<'integrations.workspace'>
  integrationMarket:CapabilityHandler<'integrations.market'>
  saveConnection:CapabilityHandler<'integrations.save_connection'>
  savePlugin:CapabilityHandler<'integrations.save_plugin'>
  saveSkill:CapabilityHandler<'integrations.save_skill'>
  manageIntegration:CapabilityHandler<'integrations.manage'>
}
type ManagedAction=ClientCapabilityArguments['integrations.manage']
const create=/新建|添加|增加|创建|建立|接入|配置|设置|开发|制作|写一|做一|生成|接上|搭建|保存|\b(?:add|new|create|make|build|set up|connect|configure|save|write)\b/iu
const update=/更新|修订|修改|调整|配置|编辑|设置|改为|改成|换成|更改|替换|补充|增加|重命名|重写|改名|改到|保存|升级|\b(?:update|change|edit|configure|rename|save|upgrade|revise)\b/iu
const draftIntent=/填|配置|预览|表单|编辑|起草|草稿|录入|写入|新建|创建|添加|修改|导入|改为|打开|设置|\b(?:open|draft|prepare|create|add|fill|configure|edit|import)\b/iu
const normalize=(s:string)=>s.normalize('NFKC').trim().toLocaleLowerCase()
const meta=(expectedRevision:number)=>({requestId:randomUUID(),expectedRevision})
const succeeded=(data:unknown):CapabilityReceipt=>({status:'succeeded',data})
const cancelled:CapabilityReceipt={status:'cancelled',message:'已取消，未提交修改。'}
function summary(row:IntegrationRow) {
  const {id,kind,tab,name,status,enabled,toggleable,revision,connectionType,editableContent,ownerPluginId,localPackageId}=row
  return {id,kind,tab,name,status,enabled,toggleable,revision,connectionType,editableContent,ownerPluginId,localPackageId}
}
function find(snapshot:IntegrationSnapshot,id:string|undefined){
  const row=snapshot.rows.find(item=>item.id===id)
  if(!row)throw Error('找不到此项目，请刷新列表。')
  return row
}
function sourceUrl(url?:string) {
  let address:URL
  try{address=new URL(url??'')}catch{throw Error('请提供有效的目录地址。')}
  if(address.protocol!=='https:'||address.username||address.password||address.search||address.hash)throw Error('请使用不含凭据和查询参数的 HTTPS 目录地址。')
  return address.href
}
function marketSummary(entry:MarketEntry){
  const {id,kind,name,description,publisher,version,installed,available,permissions}=entry
  return {id,entryId:id,kind,name,description:description.slice(0,600),publisher,version,installed,available,permissions,connectionType:entry.blueprint?.type}
}
const formName=(state:IntegrationWorkspaceState)=>state.draft?.name??state.pluginName??state.preview?.name??state.sourceOrigin??'当前项目'
const opBrief=({id,status,cancellable,entityId}:UiOperation)=>({operationId:id,status,cancellable,entityId})

export function integrationCapabilities(deps:ManagementDependencies,instruction:string,current:()=>boolean):Handlers {
  const check=(signal?:AbortSignal)=>{
    signal?.throwIfAborted()
    if(!current())throw Error('应用或会话已切换，请重新选择。')
  }
  const request=async <K extends IntegrationReply['type']>(command:IntegrationCommand,type:K,signal?:AbortSignal)=>{
    check(signal)
    const reply=await deps.integrations(command).catch((error:unknown)=>{
      if((error as {code?:string})?.code==='VERSION_CONFLICT')throw Error('内容已更新，请重新查看版本。')
      if((error as {code?:string})?.code==='ACCESS_DENIED')throw Error('当前账号或项目不支持此操作。')
      // Adapter errors may carry credential-bearing addresses or process output.
      throw Error('插件服务未完成请求，请在插件页面检查配置或状态。')
    })
    check(signal)
    if(reply.type!==type)throw Error('插件服务未确认操作。')
    return reply as Extract<IntegrationReply,{type:K}>
  }
  const snapshot=async(signal?:AbortSignal)=>(await request({type:'snapshot'},'snapshot',signal)).snapshot
  const workspace=async(command:IntegrationWorkspaceCommand,signal?:AbortSignal)=>{
    check(signal)
    if(!deps.workspace)throw Error('当前插件工作区不可用。')
    const result=await deps.workspace({...command,app:'integrations'},signal) as IntegrationWorkspaceState
    check(signal)
    return result
  }
  const inspect=(signal?:AbortSignal)=>workspace({action:'inspect'},signal)
  const requireIntent=(pattern:RegExp)=>{
    if(!canChange(instruction,pattern))throw Error('请明确要执行的操作。')
  }
  const review=(options:ManagementReview,signal?:AbortSignal)=>reviewAction(deps,current,signal,options)
  const reviewWrite=async(options:ManagementReview,signal?:AbortSignal)=>{
    const before=deps.workspace?await inspect(signal):undefined
    if(before?.dirty)throw Error('中间区有尚未保存的更改，请核对表单并用 save-form 保存。')
    if(!await review(options,signal))return false
    if(before && (await inspect(signal)).revision!==before.revision)throw Error('确认期间工作区已变化，请核对后重试。')
    return true
  }
  const target=async(list:IntegrationSnapshot,id:string|undefined,revision:number|undefined,signal?:AbortSignal)=>{
    const item=find(list,id)
    if(item.revision!==revision)throw Error('项目版本已变化，请先刷新列表。')
    const selected=deps.workspace && /当前|选中|这个|这项|此应用|该插件|此插件|该连接|此连接|该技能|此技能|\b(?:current|this|selected)\b/iu.test(instruction)
      ?(await inspect(signal)).selectedId:undefined
    requireTarget(instruction,item.id,list.rows.filter(row=>row.kind===item.kind).map(row=>({id:row.id,title:row.name})),selected)
    return item
  }
  const awaitOperation=async(operation:UiOperation,signal?:AbortSignal)=>{
    let op=operation
    for(let i=0;i<160 && (op.status==='pending'||op.status==='running');i++) {
      await delay(i<5?40:125,undefined,{signal})
      op=(await request({type:'operation',id:op.id},'operation',signal)).operation
    }
    return op
  }
  const finish=async(operation:UiOperation,signal?:AbortSignal,options:{expectRow?:boolean;removed?:string;focus?:boolean;fallbackId?:string}={}):Promise<CapabilityReceipt>=>{
    const op=await awaitOperation(operation,signal)
    check(signal)
    if(op.status==='failed')throw Error('操作未完成。请检查配置、名称冲突或版本后重试。')
    if(op.status==='cancelled')return cancelled
    if(op.status!=='succeeded')return {status:'pending',message:'正在处理，请按 operationId 查看结果。',data:opBrief(op)}
    const id=op.entityId??options.fallbackId
    const row=id?(await snapshot(signal)).rows.find(item=>item.id===id):undefined
    if(options.removed && row?.id===options.removed)throw Error('未能确认移除，请刷新列表。')
    if(options.expectRow&&!row)throw Error('操作已返回，请检查插件列表中的实际结果。')
    deps.changed('integrations',options.focus&&row?{id:row.id}:undefined)
    return succeeded({...opBrief(op),...(row?summary(row):{}),...(options.removed&&{removed:true,id:options.removed})})
  }
  const perform=async(command:IntegrationCommand,signal?:AbortSignal,options?:Parameters<typeof finish>[2])=>
    finish((await request(command,'operation',signal)).operation,signal,options)
  const market=async(kind:MarketKind,signal?:AbortSignal)=>(await request({type:'market',kind},'market',signal)).entries
  const entry=async(kind:MarketKind,entryId:string,signal?:AbortSignal)=>{
    const item=(await market(kind,signal)).find(candidate=>candidate.id===entryId)
    if(!item?.available)throw Error('当前市场条目不可用，请重新查找。')
    return item
  }
  const dependencyInfo=async(row:IntegrationRow,signal?:AbortSignal)=>
    (await request({type:'dependencies',kind:row.kind,id:row.id},'dependencies',signal)).descriptions
  const getDraft=async(row:IntegrationRow,signal?:AbortSignal)=>{
    if(row.kind!=='connection'||row.configurable===false)throw Error('此项目不支持编辑连接配置。')
    return (await request({type:'connection-draft',id:row.id},'draft',signal)).draft
  }
  const patch=async(fields:ConnectionFields,signal?:AbortSignal)=>{
    const changes=connectionPatch(fields)
    if(fields.openApiDocument && fields.toolsJson!==undefined)throw Error('请只提供 OpenAPI 文档或工具列表中的一项。')
    if(fields.openApiDocument){
      const parsed=await request({type:'compile-openapi',document:fields.openApiDocument},'compiled',signal)
      changes.toolsJson=parsed.toolsJson
    }
    return changes
  }
  const prepare=async(fields:ConnectionFields,row?:IntegrationRow,entryId?:string,signal?:AbortSignal)=>{
    if(row && entryId)throw Error('编辑已有连接时不能套用其他市场条目。')
    const previous=row?await getDraft(row,signal):undefined
    const preset=entryId?(await entry(fields.type?.startsWith('mcp')?'tool':'app',entryId,signal)).blueprint:undefined
    if(entryId&&!preset?.type)throw Error('市场条目缺少可配置的连接。')
    const type=previous?.type??preset?.type??fields.type
    if(!type)throw Error('请选择应用或 MCP 类型。')
    if(fields.type && type!==fields.type)throw Error('连接类型不匹配。')
    const draft:ConnectionDraft={...emptyConnectionDraft(type),...preset,...previous,...await patch(fields,signal),secret:''}
    if(previous)checkConnectionEdit(previous,draft)
    return draft
  }
  const openDraft=async(draft:ConnectionDraft,row:IntegrationRow|undefined,signal?:AbortSignal,showTools?:boolean,revision?:string)=>{
    const {secret:_,...data}=draft
    return workspace({action:'connection',draft:data,entityRevision:row?.revision,showTools,revision},signal)
  }
  const readManifest=async(row:IntegrationRow,signal?:AbortSignal)=>{
    if(row.kind!=='plugin'||!row.editableContent)throw Error('请选中当前账号创建的插件。')
    return (await request({type:'plugin-manifest',id:row.id,revision:row.revision},'plugin-manifest',signal)).manifest
  }
  const readSkill=async(row:IntegrationRow,signal?:AbortSignal)=>
    (await request({type:'skill-detail',id:row.id,revision:row.revision},'skill-detail',signal)).content

  return {
    async listIntegrations({kind,tab,query},_context,signal){
      const {rows}=await snapshot(signal)
      const needle=normalize(query??'')
      return succeeded(rows.filter(row=>(!kind||row.kind===kind)&&(!tab||row.tab===tab)&&
        (!needle||normalize(row.name+' '+row.description).includes(needle))).map(summary))
    },
    async inspectIntegration({id,includeContent},_context,signal){
      const list=await snapshot(signal)
      const state=deps.workspace?await inspect(signal):undefined
      const selected=id??state?.selectedId
      if(!selected)return succeeded({workspace:state,snapshotRevision:list.revision})
      const row=find(list,selected)
      const {description,configurable,removable,canRollback,toolsReadonly}=row
      const details:Record<string,unknown>={...summary(row),description,configurable,removable,canRollback,toolsReadonly,
        workspace:state,snapshotRevision:list.revision,dependencies:await dependencyInfo(row,signal)}
      if(row.kind==='connection') {
        details.auth=row.connectionSummary?.authLabel
        details.workspaceLabel=row.connectionSummary?.workspaceLabel
        details.tools=row.tools?.map(({id,name,description,allowed})=>({id,name,description:description.slice(0,300),allowed}))
        if(configurable!==false)details.connection=connectionOutline(await getDraft(row,signal))
      }
      if(includeContent && row.kind==='skill')details.content=(await readSkill(row,signal)).slice(0,120000)
      if(includeContent && row.kind==='plugin' && row.editableContent){
        const content=await readManifest(row,signal)
        if(content.length<=120000)details.manifest=content
        else details.contentNotice='清单较大，可按字段修改名称、说明或工具绑定，其余资源会保留。'
      }
      return succeeded(details)
    },
    async integrationMarket({kind,query},_context,signal){
      const needle=normalize(query??'')
      const entries=(await market(kind,signal)).filter(item=>!needle||normalize([item.name,item.description,item.publisher].join(' ')).includes(needle))
      return succeeded({kind,entries:entries.map(marketSummary)})
    },
    async integrationWorkspace(args,_context,signal){
      const {action,tab,id,entryId,revision,query,showTools,fields,manifest}=args
      if(action==='inspect')return succeeded(await inspect(signal))
      if(['list','detail','market'].includes(action))return succeeded(await workspace({action,tab,id,query,entryId,showTools,revision},signal))
      const text=instruction.replace(/(?:先不|不要|不必|无需|暂不|别)(?:直接)?(?:保存|提交|发布|连接)|\b(?:without saving|don'?t save|do not save)\b/giu,'')
      if(!canChange(text,draftIntent))throw Error('请明确要打开或填写的表单。')
      if(action==='skill-import'){
        requireIntent(/导入|选择|预览|import|choose/iu)
        const before=await inspect(signal)
        if(before.dirty)throw Error('请先处理当前未保存的修改。')
        const {preview}=await request({type:'preview-skill'},'preview',signal)
        if(!preview)return cancelled
        return succeeded(await workspace({action,preview,revision:before.revision},signal))
      }
      if(action==='connection'){
        const row=id?find(await snapshot(signal),id):undefined
        const draft=await prepare(fields??{},row,entryId,signal)
        return succeeded(await openDraft(draft,row,signal,showTools,revision))
      }
      const url=args.sourceUrl?sourceUrl(args.sourceUrl):undefined
      if(action==='fill'){
        const state=await inspect(signal)
        if(!revision||revision!==state.revision)throw Error('中间表单已变化，请重新读取。')
        const draft=fields?await patch(fields,signal):undefined
        if(draft && (state.draft?.secretEntered||state.draft?.envNames.length||state.selectedId)){
          if(['url','command','args','cwd','clientId','headerName','env'].some(key=>Object.hasOwn(draft,key)))
            throw Error('请保留已有凭据的目标地址、命令和变量，在本机表单中核对后修改。')
        }
        return succeeded(await workspace({action,draft,manifest,sourceUrl:url,revision,showTools},signal))
      }
      return succeeded(await workspace({action,manifest,sourceUrl:url,tab,revision},signal))
    },
    async toggleIntegration({id,kind,revision,enabled},_context,signal){
      requireIntent(enabled?/启用|开启|打开|恢复|\b(?:enable|resume|turn on)\b/iu:/停用|禁用|暂停|关闭|关掉|\b(?:disable|pause|turn off)\b/iu)
      const row=await target(await snapshot(signal),id,revision,signal)
      if(row.kind!==kind||row.toggleable===false)throw Error('该项目不可切换。')
      if(row.enabled!==enabled) {
        const result=await perform({type:'set-enabled',kind,id,enabled,meta:meta(revision)},signal,{expectRow:true,fallbackId:id})
        if(result.status!=='succeeded')return result
      }
      const saved=find(await snapshot(signal),id)
      if(saved.enabled!==enabled)throw Error('开关未生效，请刷新列表。')
      return succeeded(summary(saved))
    },
    async saveSkill(input,_context,signal){
      requireIntent(input.id?update:create)
      const list=await snapshot(signal)
      const row=input.id?await target(list,input.id,input.revision,signal):undefined
      if(row && (row.kind!=='skill'||!row.editableContent))throw Error('只能直接修改个人技能。插件技能请更新所属插件，内置技能可另建个人副本。')
      const skill=skillDocument(input,row?await readSkill(row,signal):undefined)
      if(!await reviewWrite({title:row?'保存技能修改？':'创建个人技能？',
        detail:[skill.name,skill.description,skill.text.slice(0,650)].join('\n\n'),accept:row?'保存修改':'创建技能'},signal))return cancelled
      return perform({type:'save-skill',id:row?.id,content:skill.content,meta:meta(row?.revision??list.revision)},signal,{expectRow:true,focus:true})
    },
    async savePlugin(input,_context,signal){
      requireIntent(input.id?update:create)
      const list=await snapshot(signal)
      const row=input.id?await target(list,input.id,input.revision,signal):undefined
      const {manifest,content}=pluginDocument(input,row?await readManifest(row,signal):undefined)
      if(!row && list.rows.some(item=>item.localPackageId===manifest.id))throw Error('已有相同标识的插件，请用原插件 id 和版本更新。')
      const details=[manifest.name+' · '+manifest.version,manifest.description,'技能  '+(manifest.skills.map(skill=>skill.name).join('、')||'无'),
        '工具  '+(manifest.toolBindings.join('、')||'无'),...manifest.permissions]
      if(!await reviewWrite({title:row?'更新个人插件？':'创建个人插件？',detail:details.join('\n'),accept:row?'更新插件':'创建插件'},signal))return cancelled
      return perform({type:'create-plugin',manifest:content,meta:meta(list.revision)},signal,{expectRow:true,focus:true})
    },
    async saveConnection({id,revision,fields,entryId},_context,signal){
      requireIntent(id?update:create)
      const list=await snapshot(signal)
      const row=id?await target(list,id,revision,signal):undefined
      const draft=await prepare(fields,row,entryId,signal)
      const reason=!draft.name.trim()?'填写连接名称':
        (draft.type==='api'||draft.type==='mcp-http')&&!draft.url?'填写服务地址':
        draft.type==='mcp-stdio'&&!draft.command?'填写启动命令':
        draft.type==='api'&&!configuredTools(draft).length?'补全 API 工具定义':
        (draft.type==='notion'||(draft.type!=='google-calendar'&&draft.authType!=='none'))&&(!row||fields.authType!==undefined)?'填写认证凭据':
        fields.envNames?.length?'填写环境变量值':undefined
      if(reason){
        return {status:'pending',message:'已在中间区打开表单，请在本机'+reason+'后保存。',
          data:await openDraft(draft,row,signal,reason.includes('API'))}
      }
      if(!await reviewWrite({title:row?'保存连接修改？':'添加应用或 MCP 连接？',detail:connectionReview(draft),accept:'保存连接',
        danger:draft.allowPrivateNetwork||draft.type==='mcp-stdio'},signal))return cancelled
      return perform({type:'save-connection',draft,meta:meta(row?.revision??list.revision)},signal,{expectRow:true,focus:true})
    },
    async manageIntegration(args,_context,signal){return manage(args,signal)}
  }

  async function manage(args:ManagedAction,signal?:AbortSignal):Promise<CapabilityReceipt>{
    const {action,id,revision,operationId}=args
    if(action==='operation'||action==='cancel-operation'){
      if(!operationId)throw Error('请提供操作回执中的 operationId。')
      if(action==='cancel-operation')requireIntent(/取消|停止|中止|cancel|stop/iu)
      const {operation}=await request({type:action,id:operationId},'operation',signal)
      if(action==='cancel-operation'||operation.status==='succeeded')deps.changed('integrations')
      return succeeded(opBrief(operation))
    }
    if(action==='legacy-preview') {
      const {eligibleCount,items}=await request({type:'legacy-preview'},'legacy-preview',signal)
      return succeeded({eligibleCount,items:items.map(({name,status,kind,diagnostic})=>({name,status,kind,issue:diagnostic?.code}))})
    }
    if(action==='save-form'){
      requireIntent(/提交|保存|确认|导入|创建|接入|添加|安装|生效|应用修改|\b(?:save|submit|confirm|install|import|apply)\b/iu)
      const state=await inspect(signal)
      if(!args.draftRevision||state.revision!==args.draftRevision)throw Error('中间表单已变化，请核对新内容。')
      if(!state.draft && !state.preview && !state.pluginName && !state.sourceOrigin && !state.selectedToolIds)throw Error('请先填写要保存的表单。')
      const detail=[formName(state),'将提交中间区当前显示的内容。']
      if(state.draft){
        if(state.draft.origin)detail.push(state.draft.origin)
        if(state.draft.type==='mcp-stdio')detail.push('请核对启动命令和参数，测试连接或使用时会在本机启动程序。')
        if(state.draft.allowPrivateNetwork)detail.push('允许访问本机或局域网。')
        detail.push('工作区  '+(state.draft.workspaceIds.join('、')||'当前账号的所有工作区'))
      }
      if(state.preview)detail.push(...state.preview.warnings,args.mode==='replace'?'替换同一来源的版本':'另存为个人副本')
      if(args.mode==='replace')requireIntent(/替换|覆盖|replace|overwrite/iu)
      if(state.selectedToolIds)detail.push('允许 '+state.selectedToolIds.length+' 项工具，未选中的工具将停用。')
      if(!await review({title:'提交当前表单？',detail:detail.join('\n'),accept:'确认提交',danger:true},signal))return cancelled
      const response=await workspace({action:'submit',revision:state.revision,mode:args.mode??'copy'},signal)
      if(!response.operationId)throw Error('表单尚未提交，请检查页面提示。')
      const receipt=await request({type:'operation',id:response.operationId},'operation',signal)
      return finish(receipt.operation,signal)
    }
    const list=await snapshot(signal)
    if(action==='migrate-legacy-skills'){
      requireIntent(/接入|迁移|导入|migrate|import/iu)
      const {eligibleCount}=await request({type:'legacy-preview'},'legacy-preview',signal)
      if(!eligibleCount)return succeeded({eligibleCount})
      if(!await review({title:'接入旧技能？',detail:'复制 '+eligibleCount+' 项个人技能。原文件会保留。',accept:'确认接入'},signal))return cancelled
      return perform({type:action,meta:meta(list.revision)},signal)
    }
    if(action==='add-source'){
      requireIntent(/添加|接入|新增|订阅|add|subscribe/iu)
      const url=sourceUrl(args.url)
      if(!await review({title:'添加插件目录来源？',detail:url+'\n客户端会访问并信任该目录。',accept:'添加来源',danger:true},signal))return cancelled
      return perform({type:action,url,meta:meta(list.revision)},signal)
    }
    if(action==='install'){
      requireIntent(/安装|添加|升级|更新|接入|\b(?:install|upgrade|update|add)\b/iu)
      if(!args.marketKind||!args.entryId)throw Error('请先在市场查找目标条目。')
      const item=await entry(args.marketKind,args.entryId,signal)
      if(item.installed)throw Error('已安装相同或更新的版本。')
      if(item.kind==='app'||item.kind==='tool'){
        if(!item.blueprint?.type)throw Error('此条目尚无连接模板。')
        const draft={...emptyConnectionDraft(item.blueprint.type),...item.blueprint,secret:''}
        return {status:'pending',message:'已打开应用连接模板，保存后生效。',data:await openDraft(draft,undefined,signal)}
      }
      const detail=[item.name+' · '+item.version,item.publisher,item.description,...item.permissions].join('\n')
      if(!await reviewWrite({title:'安装市场项目？',detail,accept:'确认安装'},signal))return cancelled
      return perform({type:action,entryId:item.id,meta:meta(list.revision)},signal,{focus:true})
    }
    const row=await target(list,id,revision,signal)
    const mutation=meta(row.revision)
    if(action==='uninstall'||action==='disconnect'){
      const remove=action==='uninstall'
      requireIntent(remove?/卸载|删除|移除|uninstall|remove|delete/iu:/断开|解除授权|撤销授权|disconnect|revoke/iu)
      if(row.removable===false || (!remove&&row.kind!=='connection'))throw Error('此项目不支持该操作。')
      const impact=await dependencyInfo(row,signal)
      const verb=remove?'移除':'断开'
      if(!await reviewWrite({title:verb+'「'+row.name+'」？',detail:impact.join('\n'),accept:'确认'+verb,danger:true},signal))return cancelled
      return perform(remove?{type:action,id:row.id,kind:row.kind,meta:mutation}:{type:action,id:row.id,meta:mutation},signal,
        remove?{removed:row.id}:{expectRow:true})
    }
    if(action==='rollback-plugin'){
      requireIntent(/回退|回滚|还原|退回|恢复上一|rollback|roll back|restore/iu)
      if(row.kind!=='plugin'||!row.canRollback)throw Error('没有可回退的插件版本。')
      if(!await reviewWrite({title:'回退插件版本？',detail:row.name+'\n插件和所含技能将恢复到上一版本。',accept:'回退版本',danger:true},signal))return cancelled
      return perform({type:action,id:row.id,meta:mutation},signal,{expectRow:true,focus:true})
    }
    if(row.kind!=='connection')throw Error('请选择应用或 MCP 连接。')
    if(action==='probe'){
      requireIntent(/测试|检查连接|检测|验证连接|发现工具|刷新工具|探测|\b(?:probe|check|test|discover|refresh)\b/iu)
      const local=row.connectionType==='mcp-stdio'
      const detail=local?connectionReview(await getDraft(row,signal)):row.name+'\n客户端将访问服务以检查连接和可用工具。'
      if(!await review({title:'测试连接？',detail,accept:'测试连接',danger:local},signal))return cancelled
      if(find(await snapshot(signal),row.id).revision!==row.revision)throw Error('连接已变化，请重新检查。')
      const result=await request({type:action,id:row.id},'probe',signal)
      const saved=find(await snapshot(signal),row.id)
      deps.changed('integrations')
      return succeeded({...summary(saved),probe:result.status,toolCount:saved.tools?.length??0})
    }
    if(action==='authorize'){
      requireIntent(/授权|登录|连接账号|authorize|sign in|log in/iu)
      if(row.configurable===false)throw Error('此内置服务不支持单独授权。')
      if(!await review({title:'开始连接授权？',detail:row.name+'\n请在服务商页面完成账号授权。',accept:'开始授权'},signal))return cancelled
      return perform({type:action,id:row.id,meta:mutation},signal,{expectRow:true})
    }
    requireIntent(/允许|授权|权限|勾选|收回|撤销|禁用|启用|停用|grant|allow|revoke|disable|enable/iu)
    const toolIds=args.toolIds
    if(action!=='grant-tools'||!toolIds||row.toolsReadonly||toolIds.some(id=>!row.tools?.some(tool=>tool.id===id)))throw Error('请从此连接的工具列表中选择可配置的工具。')
    const enabled=new Set(toolIds)
    const tools=row.tools??[]
    const names=(allow:boolean)=>tools.filter(tool=>enabled.has(tool.id)===allow).map(tool=>tool.name).join('、')||'无'
    if(!await reviewWrite({title:'更新工具权限？',detail:[row.name,'允许  '+names(true),'停用  '+names(false)].join('\n'),accept:'保存权限',danger:true},signal))return cancelled
    const result=await perform({type:action,id:row.id,toolIds,meta:mutation},signal,{expectRow:true})
    if(result.status==='succeeded' && find(await snapshot(signal),row.id).tools?.some(tool=>tool.allowed!==enabled.has(tool.id)))throw Error('未确认全部工具权限，请刷新详情。')
    return result
  }
}
