import {authoredInstruction} from './client-web-scope.js'

const remoteOperations = new Set(['repository','import','deploy','import_model'])
const readOperations = new Set(['observe','read_source','repository'])
const runOperations = new Set(['observe','click','input','select','repository'])
const modelParameters = new Set(['url','name','sourceUrl','license'])

export function validFactoryModelList(models) {
  return models === undefined || Array.isArray(models) && models.length <= 128 && models.every(model =>
    model && Object.keys(model).length === 3 && typeof model.id === 'string' && /^glb-[0-9a-f]{64}$/u.test(model.id) &&
    typeof model.name === 'string' && model.name.trim().length > 0 && model.name.length <= 160 &&
    Number.isSafeInteger(model.bytes) && model.bytes > 0 && model.bytes <= 64*1024*1024)
}

export function factoryReadOnlyRequest(text) {
  const instruction=authoredInstruction(text)
  const readOnly=/只读(?:模式)?(?:[，。；;,.!！\s]|$)|只(?:查|看|读)(?:看)?[，,\s]*(?:别|不)改|(?:只|仅)(?:需|要)?(?:调研|查资料|查找资料|提供链接|讨论|分析|预览)(?:即可|就好|[，。；;,.!！\s]|$)/u
  const keepProject=/(?:请勿|不要|无需|不用|不必|别|暂不|不)(?:实际|直接|再)?(?:改动|修改|写入|保存|编辑|操作|动)(?:(?:当前|这个|现有|我的|任何)?(?:应用|草稿|项目|文件|内容))?(?:[，。；;,.!！\s]|$)|(?:保留|保持)(?:当前|现有|原有)(?:应用)?草稿(?:不变|[，。；;,.!！\s]|$)/u
  const english=/\b(?:read[ -]only|research only|(?:do not|don't) (?:edit|change|write|modify) (?:the |this |my )?(?:app|project|draft|files)|leave (?:the |this |my )?(?:app|project|draft) unchanged)\b/iu
  return readOnly.test(instruction) || keepProject.test(instruction) || english.test(instruction)
}

export function factoryOperationIssue(turn,op) {
  if (turn.offline && remoteOperations.has(op)) return '本轮仅可操作本地应用草稿。'
  if (turn.readOnly && !readOperations.has(op)) return '本轮仅可查阅，保留当前应用和草稿。'
  if (turn.context.mode === 'run' && !runOperations.has(op)) return '只有编辑模式可以修改应用草稿或项目素材。'
}

export function scopedFactoryTool(tool,turn) {
  const op=tool.parameters?.properties?.op
  if (!op?.enum) return tool
  const operations=op.enum.filter(name => !factoryOperationIssue(turn,name) &&
    (name !== 'deploy' || turn.deployable.length) &&
    (!['repository','import'].includes(name) || turn.repositories.length))
  const description='对当前绑定的应用执行 '+operations.join('、')+'。'+
    (operations.includes('repository') ? 'repository 读取已授权 GitHub 仓库的目录或文本。' : '')+
    (operations.includes('import_model') ? 'import_model 从 HTTPS 文件直链保存 GLB 到此项目，返回素材 id、骨骼与动画信息。' : '')
  const properties=Object.fromEntries(Object.entries(tool.parameters.properties).filter(([name])=>
    operations.includes('import_model') || !modelParameters.has(name)))
  return {...tool,description,parameters:{...tool.parameters,properties:{...properties,op:{...op,enum:operations}}}}
}

export function factoryModelImportGuidance(operations,text) {
  return operations?.includes('import_model') && /(?:3d|三维|骨骼|角色|人物|模型文件)|\b(?:glb|gltf|rigged|skinned|character model)\b/iu.test(text) ?
    '选中与用途及许可相符的 GLB 后，调用 app_factory 的 import_model，以 url 提供实际 HTTPS 文件直链。宿主把模型保存到当前项目。根据导入回执中的 id、骨骼与动画，用 window.odysseyApp.assets.readModel(id) 读取 ArrayBuffer，按项目源码绑定替换并验证实际可见角色。' : ''
}
