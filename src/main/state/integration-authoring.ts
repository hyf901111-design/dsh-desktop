import {parseDocument} from 'yaml'
import type {ClientCapabilityArguments} from '../../../packages/dsh-research-task-runtime/client-capabilities'
import type {ConnectionDraft} from '../../shared/integration-ui'
import type {ConnectionFields} from '../../shared/management-workspace'
import {compareVersions, validateManifest, type DeclarativeManifest} from '../integrations/manifest'

type SkillInput=ClientCapabilityArguments['integrations.save_skill']
type PluginInput=ClientCapabilityArguments['integrations.save_plugin']
function splitDocument(content:string){
  const match=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/u.exec(content)
  if(!match)throw Error('请填写完整的 SKILL.md，包含 YAML 名称、说明和正文。')
  const header=parseDocument(match[1]!,{schema:'core',uniqueKeys:true})
  if(header.errors.length || header.warnings.length || !header.contents)throw Error('请检查技能的 YAML 元信息。')
  return {header,body:match[2]!.trim()}
}
function required(value:unknown,label:string){
  if(typeof value!=='string' || !value.trim())throw Error('请填写'+label+'。')
  return value.trim()
}
export function skillDocument(input:SkillInput,previous?:string){
  if(input.content!==undefined && [input.name,input.description,input.body,input.dependencies].some(v=>v!==undefined))
    throw Error('完整文档和部分字段请分开提交。')
  const original=input.content??previous
  const {header,body}=original!==undefined?splitDocument(original):{header:parseDocument('{}'),body:''}
  if(input.name!==undefined)header.set('name',input.name.trim())
  if(input.description!==undefined)header.set('description',input.description.trim())
  if(input.dependencies)header.set('dependencies',input.dependencies)
  const name=required(header.get('name'),'技能名称'),description=required(header.get('description'),'技能说明')
  const text=required(input.body??body,'技能正文')
  const content=input.content??('---\n'+header.toString({lineWidth:0,collectionStyle:'block'})+'---\n'+text+'\n')
  return {content,name,description,text}
}

function parseManifest(value:string) {
  let parsed:unknown
  try{parsed=JSON.parse(value)}catch{throw Error('请填写有效的插件 JSON 清单。')}
  validateManifest(parsed)
  return parsed as DeclarativeManifest
}
function bump(version:string) {
  const [major,minor,patch]=version.split('-')[0]!.split('.')
  return [major,minor,Number(patch)+1].join('.')
}
export function pluginDocument(input:PluginInput,previous?:string){
  const old=previous?parseManifest(previous):undefined
  let definition:DeclarativeManifest
  if(input.manifest!==undefined){
    if([input.name,input.description,input.body,input.dependencies,input.toolBindings,input.version,input.packageId].some(v=>v!==undefined))
      throw Error('完整清单和部分字段请分开提交。')
    definition=parseManifest(input.manifest)
  }else{
    const name=required(input.name??old?.name,'插件名称')
    const description=required(input.description??old?.description,'插件说明')
    const skills=old?.skills??[]
    if(input.body!==undefined) {
      if(skills.length>1)throw Error('多技能插件请读取清单后修改对应技能并提交完整清单。')
      const prior=skills[0]
      const authored=skillDocument({name:prior?.name??name,description:prior?.description??description,body:input.body},prior?.files['SKILL.md'])
      skills[0]={id:prior?.id??'main',name:authored.name,description:authored.description,
        files:{...prior?.files,'SKILL.md':authored.content},connectionRequirements:prior?.connectionRequirements??[]}
    }
    definition={schemaVersion:1,id:required(input.packageId??old?.id,'英文插件标识'),name,description,
      version:input.version??(old?bump(old.version):'1.0.0'),skills,permissions:old?.permissions??[],
      connectionRequirements:input.dependencies??old?.connectionRequirements??[],toolBindings:input.toolBindings??old?.toolBindings??[]}
  }
  const manifest=validateManifest(definition)
  if(old && (old.id!==manifest.id || compareVersions(manifest.version,old.version)<=0))
    throw Error('请保留原插件标识并提高版本号。')
  return {manifest,content:JSON.stringify(definition)}
}

export function connectionPatch(fields:ConnectionFields):Partial<Omit<ConnectionDraft,'secret'|'id'>> {
  const {args,envNames,workspaceIds,...patch}=fields
  if(fields.url){
    let url:URL
    try{url=new URL(fields.url)}catch{throw Error('请提供完整的服务地址。')}
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)
      throw Error('服务地址请使用 HTTP 或 HTTPS，不含凭据、查询参数和片段。')
  }
  return {...patch,...(args && {args:JSON.stringify(args)}),
    ...(envNames && {env:envNames.map(name=>name+'=').join('\n')}),...(workspaceIds && {workspaceIds:workspaceIds.join('\n')})}
}
export function checkConnectionEdit(previous:ConnectionDraft, draft:ConnectionDraft){
  if(previous.type!==draft.type)throw Error('不能修改已有连接的类型，请添加新连接。')
  if(previous.authType!=='none' || previous.env || previous.secret){
    if(['url','command','args','cwd','clientId','headerName'].some(key=>previous[key as keyof ConnectionDraft]!==draft[key as keyof ConnectionDraft]))
      throw Error('已有凭据的连接不能直接换用其他服务地址或启动命令。请在中间区新建连接并单独授权。')
  }
}
export function configuredTools(draft:ConnectionDraft) {
  if(draft.type!=='api')return []
  let tools:unknown
  try{tools=JSON.parse(draft.toolsJson||'[]')}catch{throw Error('请提供有效的 JSON 工具列表。')}
  if(!Array.isArray(tools))throw Error('工具定义需要使用 JSON 数组。')
  return tools.map(tool=>{
    if(typeof tool?.id!=='string' || typeof tool?.method!=='string')throw Error('每个 API 工具需要 id 和 method。')
    return {id:tool.id,method:tool.method,effect:tool.effect??'unknown'}
  })
}
export function connectionReview(draft:ConnectionDraft) {
  const toolNames=configuredTools(draft).map(tool=>tool.method+' '+tool.id)
  const detail=[draft.name+' · '+draft.type]
  if(draft.url)detail.push('服务地址  '+draft.url)
  if(draft.type==='mcp-stdio')detail.push('本机命令  '+draft.command,'参数  '+draft.args,
    ...(draft.cwd?['工作目录  '+draft.cwd]:[]),'测试连接或使用时会在本机启动程序。')
  if(draft.allowPrivateNetwork)detail.push('允许访问本机或局域网。')
  if(toolNames.length)detail.push('接口  '+toolNames.join('、'))
  detail.push('工作区  '+(draft.workspaceIds.replace(/\n/g,'、')||'当前账号的所有工作区'),'新发现的工具默认可用，可在详情中调整权限。')
  return detail.join('\n')
}
