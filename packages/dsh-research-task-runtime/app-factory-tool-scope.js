import library from './app-factory-preview-library.json' with {type:'json'}
import {authoredInstruction} from './client-web-scope.js'

const remoteOperations = new Set(['repository','import','deploy','import_asset','import_model'])
const readOperations = new Set(['observe','read_source','repository','list_libraries'])
const runOperations = new Set(['observe','click','input','select','repository','list_libraries'])
const assetParameters = new Set(['url','name','sourceUrl','license'])
export const prototypeOperations = ['read_prototype','edit_prototype']
const prototypeActions = ['add','update','remove']
const prototypeKinds = ['frame','rect','text','button','input','checkbox']
const prototypeGeometry = ['x','y','width','height']
const prototypeEditableFields = [...prototypeGeometry,'text','checked']

export const factoryPrototypeChanges = {
  type:'array',description:'原型的 1–40 项修改，最多移除 10 项。add 需要 kind、x、y；update 和 remove 使用读取到的 id。',
  items:{type:'object',additionalProperties:false,properties:{
    action:{type:'string',enum:prototypeActions,required:true},
    id:{type:'string',description:'仅用于 update 或 remove 的现有图层编号'},
    kind:{type:'string',enum:prototypeKinds},
    x:{type:'number'},y:{type:'number'},width:{type:'number'},height:{type:'number'},
    text:{type:'string',description:'图层文案，最多 1000 字符'},checked:{type:'boolean'}
  }}
}

function validPrototypeChange(change) {
  const {action,id,kind,x,y,text,checked}=change
  if(action==='add' && (id!==undefined || kind===undefined || x===undefined || y===undefined))return false
  if(action!=='add' && (typeof id!=='string' || id.length<1 || id.length>128))return false
  if(action==='remove')return Object.keys(change).length===2
  if(action==='update' && !prototypeEditableFields.some(field=>change[field]!==undefined))return false
  if((text!==undefined && (text.length>1000 || kind==='rect')) || (checked!==undefined && kind!==undefined && kind!=='checkbox'))return false
  return prototypeGeometry.every(field=>{
    const value=change[field]
    const coordinate=field==='x'||field==='y'
    return value===undefined || Number.isFinite(value) && (coordinate ? Math.abs(value)<=1_000_000 : value>=1 && value<=10_000)
  })
}

// The tool schema validates types and nested keys before execution. Enforce
// operation-specific fields and size bounds before crossing the native bridge.
export function factoryPrototypePacket(args) {
  if(args.op==='read_prototype') {
    const {offset=0}=args
    if(Object.keys(args).some(key=>key!=='op' && key!=='offset') || !Number.isSafeInteger(offset) || offset<0)
      throw Error('原型读取位置须为非负整数。')
    return {op:args.op,offset}
  }
  const {changes}=args
  if(Object.keys(args).some(key=>key!=='op' && key!=='changes') || !changes?.length || changes.length>40 ||
      changes.filter(change=>change.action==='remove').length>10 || !changes.every(validPrototypeChange))
    throw Error('原型修改参数无效。请提交 1–40 项有效更改，一次最多移除 10 项。')
  return {op:args.op,changes}
}

const mediaType=/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/u
const modelId=/^glb-[0-9a-f]{64}$/u
const assetId=/^(?:asset|glb)-[0-9a-f]{64}$/u
function validSummary(value,idPattern) {
  return value && typeof value.id==='string' && idPattern.test(value.id) && typeof value.name==='string' &&
    value.name.trim().length>0 && value.name.length<=160 && Number.isSafeInteger(value.bytes) && value.bytes>0 && value.bytes<=64*1024*1024
}
export function validFactoryModelList(models) {
  return models===undefined || Array.isArray(models) && models.length<=128 &&
    models.every(item=>validSummary(item,modelId)&&Object.keys(item).length===3)
}
export function validFactoryAssetList(assets) {
  return assets===undefined || Array.isArray(assets) && assets.length<=128 &&
    assets.every(item=>validSummary(item,assetId)&&Object.keys(item).length===4&&typeof item.mimeType==='string'&&item.mimeType.length<=127&&mediaType.test(item.mimeType))
}
export function applyFactoryAssetReceipt(turn,op,value) {
  const legacy=op==='import_model',item=legacy?value?.model:value?.asset
  if(value?.imported!==true||typeof value.reused!=='boolean'||typeof value.readExample!=='string'||!validSummary(item,legacy?modelId:assetId))
    throw Error('素材导入尚未获得项目保存回执。')
  const isModel=modelId.test(item.id)
  const mimeType=item.mimeType??(legacy?'model/gltf-binary':'')
  if(!mediaType.test(mimeType)||isModel!==(mimeType==='model/gltf-binary')||item.id!==(isModel?'glb-':'asset-')+item.sha256)
    throw Error('素材导入回执的类型或标识无效。')
  if(isModel&&!['nodes','meshes','skins','joints','animations'].every(key=>{
    const group=item[key]
    return Number.isSafeInteger(group?.count)&&group.count>=0&&Array.isArray(group.names)&&group.names.length<=group.count&&group.names.every(name=>typeof name==='string')
  }))throw Error('模型导入回执的结构资料无效。')
  const {id,name,bytes}=item
  function remember(key,entry){
    const list=turn.context[key]??=[]
    if(list.some(prior=>prior.id===id))return
    list.push(entry)
    if(list.length>128)list.shift()
  }
  remember('assets',{id,name,bytes,mimeType})
  if(isModel)remember('models',{id,name,bytes})
  return value
}

export function validFactoryLibraries(list) {
  return list===undefined || Array.isArray(list)&&list.length<=16&&list.every(item=>item&&
    typeof item.id==='string'&&item.id.length<=80&&typeof item.version==='string'&&item.version.length<=40)
}

export function availableFactoryLibraries(context) {
  if(!context.libraries?.some(item=>item.id===library.id&&item.version===library.version))return []
  return [{id:library.id,version:library.version,exports:['THREE','GLTFLoader'],
    loadExample:"const { THREE, GLTFLoader } = await window.odysseyApp.libraries.load('three');",
    parseExample:"const gltf = await new GLTFLoader().parseAsync(await (await window.odysseyApp.assets.readAsset(id)).arrayBuffer(), '');",
    animationExample:'const mixer = new THREE.AnimationMixer(gltf.scene); if (gltf.animations.length) mixer.clipAction(gltf.animations[0]).play();',
    usage:'按需创建 THREE.WebGLRenderer，逐帧用秒数更新 mixer.update(delta) 并渲染场景。PNG/JPEG 等内嵌贴图可离线读取。此包未附加 Draco/KTX2 等独立解码器。'}]
}

export function factoryReadOnlyRequest(text,surface) {
  const instruction=authoredInstruction(text)
  const readOnly=/只读(?:模式)?(?:[，。；;,.!！\s]|$)|只(?:查|看|读)(?:看)?[，,\s]*(?:别|不)改|(?:只|仅)(?:需|要)?(?:调研|查资料|查找资料|提供链接|讨论|分析|预览)(?:即可|就好|[，。；;,.!！\s]|$)/u
  const keepProject=/(?:请勿|不要|无需|不用|不必|别|暂不|不)(?:实际|直接|再)?(?:改动|修改|写入|保存|编辑|操作|动)(?:(?:当前|这个|现有|我的|任何)?(?:应用|草稿|项目|文件|内容))?(?:[，。；;,.!！\s]|$)|(?:保留|保持)(?:当前|现有|原有)(?:应用)?草稿(?:不变|[，。；;,.!！\s]|$)/u
  const english=/\b(?:read[ -]only|research only|(?:do not|don't) (?:edit|change|write|modify) (?:the |this |my )?(?:app|project|draft|files)|leave (?:the |this |my )?(?:app|project|draft) unchanged)\b/iu
  if(readOnly.test(instruction) || keepProject.test(instruction) || english.test(instruction))return true
  if(surface!=='prototype')return false
  const onlyView=/(?:只|仅)(?:看|查看|阅读|读取|检查|审阅)(?:当前|现有|这个)?(?:原型|画板)(?:即可|就好|[，。；;,.!！\s]|$)/u
  const noEdit=/(?:请勿|不要|无需|不用|不必|别|暂不|不)(?:实际|直接|再)?(?:改|改动|修改|写入|保存|编辑|操作|动)(?:当前|现有|这个|我的)?(?:原型|画板)(?:[，。；;,.!！\s]|$)/u
  const keepBoard=/\b(?:(?:do not|don't) (?:edit|change|write|modify) (?:the |this |my )?(?:prototype|board|canvas)|leave (?:the |this |my )?(?:prototype|board|canvas) unchanged)\b/iu
  return onlyView.test(instruction) || noEdit.test(instruction) || keepBoard.test(instruction)
}

export function factoryOperationIssue(turn,op) {
  if(turn.context.surface==='prototype') {
    if(turn.context.mode!=='author' || turn.goal || !prototypeOperations.includes(op)) return '当前原型界面仅允许读取或编辑原型画板。'
    if(turn.readOnly && op==='edit_prototype') return '本轮仅可查阅，保留当前原型画板。'
    return
  }
  if(prototypeOperations.includes(op)) return '只有当前原型界面可以读取或编辑原型画板。'
  if (op==='list_libraries' && !availableFactoryLibraries(turn.context).length) return '当前客户端没有可用的离线预览库。'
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
  if(turn.context.surface==='prototype') {
    const {offset,changes}=tool.parameters.properties
    const properties={op:{...op,enum:operations},offset:{...offset,type:'integer',description:'仅 read_prototype。按图层顺序读取，从 0 开始；有 nextOffset 时可继续读取。'},
      ...(operations.includes('edit_prototype') && {changes})}
    return {...tool,description:'读取当前原型画板及可见范围。'+(operations.includes('edit_prototype')?'按用户要求增删改原生图层。':''),
      parameters:{...tool.parameters,additionalProperties:false,properties}}
  }
  const description='对当前绑定的应用执行 '+operations.join('、')+'。'+
    (operations.includes('list_libraries') ? 'list_libraries 列出当前桌面预览可直接调用的离线库及用法。' : '')+
    (operations.includes('repository') ? 'repository 读取已授权 GitHub 仓库的目录或文本。' : '')+
    (operations.includes('import_asset') ? 'import_asset 从 HTTPS 文件地址将图片、音视频、纹理、字体或 GLB 保存到项目，返回素材 id、MIME 类型和读取示例。' : '')
  const properties=Object.fromEntries(Object.entries(tool.parameters.properties).filter(([name])=>
    name!=='changes' && (operations.some(op=>op==='import_asset'||op==='import_model') || !assetParameters.has(name))))
  return {...tool,description,parameters:{...tool.parameters,properties:{...properties,op:{...op,enum:operations}}}}
}

export function factoryAssetImportGuidance(operations) {
  if(operations?.includes('import_asset'))return '用户需要外部文件时，根据用途核对来源和使用许可，取得真实 HTTPS 文件地址后调用 app_factory 的 import_asset。宿主按账户和项目保存文件。用回执中的 id 调用 window.odysseyApp.assets.readAsset(id) 获取带 MIME 类型和项目文件名的 Blob。按用户用途使用素材并在预览中核验。需要展示名称或可用内容时，从项目文件或元数据动态读取。单页预览使用客户端列出的本地库、已嵌入的依赖或浏览器原生 API，网络 CDN 模块在沙箱中不可加载。GLB 回执包含实际结构及动画，需要读取二进制时使用 blob.arrayBuffer()。'
  if(operations?.includes('import_model'))return '公开 GLB 可通过 import_model 保存到此项目。按回执使用 window.odysseyApp.assets.readModel(id) 读取模型，并验证用户要求的效果。'
  return ''
}
