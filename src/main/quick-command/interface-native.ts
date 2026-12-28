import { fileInquiry, fileProjection, projectionCandidate, projectionReply } from './interface-projection'
import {mentionsNameTest,namePredicate} from './name-predicate'
import {noDependency} from './result-context'
import { fileNameFilter, fileSearchComplement } from './name-filter'
import { batchCandidate, libraryBatch, constrainedFiles } from './interface-batch'
import { canvasIntent } from './canvas-intent'
import { unsupportedFileSource, beginsAssignment, formCandidate, formFilter, knowledgeFormPreview, retainedSortUndo, undoSortField, viewForm } from './interface-form'
import { fileCountComparison,fileQuestion,fileRead,type FileReference } from './interface-file-fields'
import { boardRequest } from './interface-spatial'
import { scopedSearch } from './interface-search'
import { spokenKeyword } from './interface-list-action'
import { explicitSearch, searchLiteral, searchTail } from './interface-clauses'
import { analysisCandidate } from './interface-analysis'
import { boardRename } from './interface-board-scope'
import { boardCandidate, type BoardControls } from './interface-board'
import { sameSpokenViewCommand } from './interface-choice'
import { extractQuery, spokenQuery } from './interface-query'
import { fileNameScope, fileFacets, fileGroups, filePositions, positiveFileScope } from './interface-files'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { knowledgeCategories, knowledgeFormat, knowledgeFormats, knowledgeSources, type KnowledgeSubset, type KnowledgeRank, type KnowledgeFilter } from '../../shared/knowledge-library'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import { safeInterfaceQuery, type InterfaceSnapshot } from '../../shared/command-interface'
import type { WorkLease,WorkPort } from './workspace'
import { sameBinding,type WorkBinding } from './workspace-intent'
import { singleBoardUndo } from './recent-edit'
import { similarSearchTerms, fileFilterStatus, fileField, undoTarget, clearOnly, protectedInterfaceRead, onlyFormats, undoFileFilter, undoSearchChange, viewDirective } from './interface-speech'

export type ViewPort=Pick<WorkPort,'current'|'acquire'>
export type InterfaceCommand={text:string;voiceFinal?:true;pixelUnits?:true;heardAt?:number;unscopedSearchAt?:number;confirmed?:import('./literal-question').LiteralTarget;preview?:import('../../shared/command-guide').GuideSlot;local?:string;readOnly?:boolean;binding?:WorkBinding;unconfirmedList?:boolean;searchWitness?:string;searchScene?:number}
const changed='当前会话或视图已变更，请重新指定'
const conflict='两次识别结果不同，没有更改当前内容'
const documents=/知识库|文件|文档|资料|目录|文件夹|格式|PDF|PPT|Word|Excel|图片|表格|视频|音频|报告|Markdown|收藏|星标|筛选|排序|当前列表|搜索框|关键词|搜索词|搜|查找/iu
const control=/右[侧边手]|左[侧边手]|底[部下]|会话列表|页签|面板|主题|侧栏|搜索会话|定时任务|任务中心|插件中心|切到|切换到|打开|经验记忆|记忆库/u
const question=/统计|核对|读|盘点|总大小|只读|只问|查查|只查|想知道|看看现在|目前是|查一下|告诉我|问一下|多少|哪|几[份个项条种类]|什么|啥|怎么|是不是|是否|有没有|还剩|名称|名字|列出|读出|念|没[呀啊]?$|吗|呢|[？?]/u
const concern=/如果|假如|会不会|要不要|建议|应该|可能|要是|怎么做|听说|记得|据说|先不|别再|不对|算了|假设|一会儿|等会儿|先等等|说过|当时|之前(?:曾|把|已经|让)|[昨前]天|以前|假使|打算|口误|点击|新建|添加|创建|上传(?!的|过的|来源|文件)|删除|粘贴|复制|重命名|改名|移动到|发[给送到]|转发|转账|短信|支付|密码|验证码|共享给/u
const cmd=/限定|限制|缩小范围|筛|只[看留要]|仅[看显]|就留|排|排序|搜|查找|显示|清[空除掉理]|还原|恢复|重置|按.{0,12}(?:大小|名称|时间)|从[大小新旧]到/u
const draft=/草稿/u
const draftAction=/写|追加|加上|补上|填入|起草|改成|改为|改写|替换|修改/u

// Only the page that owns this lease may interpret an elliptical query.
// A file name or a control name on another page cannot opt it into editing.
export function nativeCandidate(text:string,mode?:string){
  if(mode==='research')return !!canvasIntent(text)||boardCandidate(text)
  if(mode==='messaging')return draft.test(text)&&(draftAction.test(text)||question.test(text))
  if(mode!=='knowledge')return false
  // A field assignment stays with this page, including when the
  // option label is also a document type or its transcript is incomplete.
  if(batchCandidate(text,mode)||beginsAssignment(text,mode)||formCandidate(text,mode)||fileField(text)||/(?:切换|切|改|设)(?:为|到|成)[a-z]{2,12}(?:文件)?格式/iu.test(text))return true
  if(control.test(text))return false
  if(unsupportedFileSource(text)||fileInquiry(text)||projectionCandidate(text)&&question.test(text)||fileCountComparison(text)||namePredicate(text,'knowledge')||fileQuestion(text)||fileNameScope(text)||fileFilterStatus(text)||undoFileFilter(text)||onlyFormats(text)||analysisCandidate(text,mode))return true
  return (documents.test(text)||/剩[多几下]|匹配|只看|有几份|多少份|大到小|小到大|最新的/u.test(text))&&(cmd.test(text)||question.test(text)||filterAction.test(text)||orderBy.test(text)||undoFileFilter(text))
}

const filterAction=/(?:限定|限制)(?:到|为|在)|(?:仅|只|光)(?:想|要|让我|给我|帮我)?(?:显示|留下?|看|保留|筛|要)|筛(?:出|选出|一下|一下子)|显示.{0,9}(?:文件|资料|文档)|筛选(?!条件|器|项|是|怎么|了|的)|过滤出/u
const reset=/重置|清[空除掉理]|取消筛选|去掉|显示全部|(?:恢复|还原)(?:成|到)?(?:全部|默认)|^(?:请你?|先|暂时|把|帮我|替我|给我){0,4}(?:恢复|还原)(?:成|到)?所有(?:格式|类型|来源)(?:的?筛选)?(?:吧|呗|哈|哦|就好|一下|[，,。!！]){0,4}$/u
const orderBy=/按(?:照)?(?:文件的?|最后)?(?:大小|体积|文件名|名称|名字|修改时间|更新时间|时间|日期)|从[大小新旧]到[小大旧新]|(?:最新|最近更新|最大的?|最小的?)(?:的)?(?:排|放|在|靠)(?:在|到|最)?前|升序|降序/u
const words=(raw:string)=>raw.normalize('NFKC').replace(/\s+/gu,'')
// The only relaxed match is a reversible file-list filter. The cloud
// final must name a visible format and both transcriptions must specify
// the same field. An uncertain spelling can corroborate one unique
// multi-letter ending, never a different known type, search or filename.
function sameFormatChoice(text:string,local:string){
  const target=fileField(text),heard=fileField(local)
  if(!target||!heard||target.field==='来源'||target.field!==heard.field)return false
  const options=Object.values(knowledgeFormats).filter(label=>/^[a-z]{3,}$/iu.test(label)).map(s=>s.toUpperCase())
  const word=heard.value.toUpperCase()
  if(!/^[A-Z]{3,12}$/u.test(word)||fileFacets(word).selected.length||!options.includes(target.value.toUpperCase()))return false
  // A full-length alternative (e.g. ODF vs PDF) could itself be a
  // different file type. Only tolerate a letter split into two sounds.
  const matches=options.filter(label=>word.length===label.length+1&&word.endsWith(label.slice(1)))
  return matches.length===1&&matches[0]===target.value.toUpperCase()
}

function filterPlan(raw:string,base:KnowledgeFilter){
  const text=words(raw)
  const protect=!!protectedInterfaceRead(text)
  if(undoFileFilter(text))return 'undo'
  const phrase = !protect && scopedSearch(raw)
  if (phrase) {
    if ((phrase.scope && phrase.scope !== 'knowledge') || phrase.reset.length)
      throw Error('当前是知识库，请确认搜索范围')
    return { ...base, query: phrase.literal }
  }
  const choice=fileField(text)
  if(choice&&!protect){
    const {selected,sources}=fileFacets(choice.value)
    if(choice.field==='来源'&&sources.length===1)return {...base,sources}
    if(selected.length===1&&/^(?:PDF|PPTX?|PowerPoint|DOCX?|Word|Excel|XLSX?|Markdown|图片|视频|音频|表格|演示文稿)$/iu.test(choice.value))
      return {...base,formats:selected}
    throw Error('这个文件选项没有匹配到当前的来源或格式')
  }
  const scoped=clearOnly(text)
  if(scoped&&scoped!=='清空搜索词')throw Error('请说明要清除的文件筛选条件')
  const directive=spokenQuery(viewDirective(scoped??onlyFormats(text)??text))
  // “名称” belongs to the sort key in an ordering command. Remove only
  // that role for question detection. Requests about the existing order
  // and questions about file names still keep the original read path.
  const sortCommand=/^(?:请你?|帮我|替我|给我|先|把|将|这[个些批]|当前|的|列表|文件|资料|结果|再){0,10}按(?:照)?(?:文件的?)?(?:名(?:字|称)?|大小|体积|修改时间|更新时间|时间|日期)(?:(?:升|降)序)?(?:排(?:一?下|序|列|一排)|升序|降序)(?:吧|哈|呀|一下)?/u.exec(directive)
  const reason=sortCommand&&directive.slice(sortCommand[0].length)
  // A reason is not a second search or a file predicate. Keep mixed
  // actions out of this shortcut and never skip a cancellation.
  const body=reason&&/^[，,。]?(?:以便|方便|这样方便|便于)(?:我|大家|自己)?(?:比对|对比|查找|找|查看|核对).{0,28}$/u.test(reason)&&
    !/[,，。].+[,，。].+|不要|别|缓|等等|算了|不[用对]|再|并|顺便|然后|取消|接着|撤|或|改成|修改|筛选|[？?吗呢]/u.test(reason)?sortCommand[0]:directive
  const context=sortCommand?body.replace(/(按(?:照)?(?:文件的?)?)(?:名称|名字)/u,'$1文件名'):body
  const read=protect||analysisCandidate(body,'knowledge')||question.test(context)||/(?:看看|看一下|看下|检查).{0,10}(?:有|是|现在|当前)/u.test(body)
  if(read)return
  if(/(?:恢复|还原|退回)(?:到)?(?:刚才|上一步|上一组|上次)(?:的)?(?:文件)?筛选/u.test(body))return 'undo'
  if(/撤|(?:恢复|还原).{0,10}(?:之前|原先|刚才|原来)|(?:恢复|还原).{0,6}(?:搜|查找)|不要|别(?!的)|只读|别动|无需|不用|不变|除了|而非|不看|去掉.{1,8}(?:文件|资料|文档)|(?:标为|设为|设成|标成)/u.test(body))throw Error('请明确要保留和调整的文件条件')
  const filter={...base}
  const keyword=/^(?:请你?|再|在|这里|接着|然后|帮我|给我|替我|先|在知识库里){0,5}(?:搜(?:索)?|查找)(?:一?个)(.+)$/u.exec(body)
  if(keyword){
    const query=spokenKeyword(keyword[1]!)
    if(!query)throw Error('没有确认完整的文件关键词')
    return {...filter,query}
  }
  if(reset.test(body)){
    if(/关键词|搜索|关键字/u.test(body))delete filter.query
    else if(/格式|类型/u.test(body))delete filter.formats
    else if(/来源/u.test(body))delete filter.sources
    else if(/排序/u.test(body)){delete filter.sort;delete filter.ascending}
    else if(/筛选|条件|过滤|所有文件|全部文件/u.test(body)){
      delete filter.query;delete filter.formats;delete filter.sources;delete filter.savedOnly
      if(/(?:还原|恢复|回到|重置)(?:到|为|成)?(?:最开始|初始|默认|最初)(?:的)?(?:列表|视图|状态|样子|页面)/u.test(body)){
        delete filter.sort;delete filter.ascending
      }
    }else return
    return filter
  }
  const literal=/(?:[“‘「'"]|(?:带(?:有|着)?|含有?|包含).+的(?:文件|结果)?[。.!！]*$)/u.test(body)?searchLiteral(body):undefined
  const search=/(?:搜索框(?:里|中)?(?:填入|写入|输入|搜)?|搜(?:索|一搜|搜)?|查找)/u.exec(body)
  const object=search?body.slice(0,search.index):body
  if(search){
    const tail=searchTail(body.slice(search.index+search[0].length).replace(/[。.!！]+$/u,''),body.slice(0,search.index+search[0].length))
    const word=/^(?:关键[字词](?:为|是)?|名字里有)?[，,:：]*["“「]?([^，,。!?？“”」"]{1,60}?)["”」]?(?:相关的文件|的文件|这个词|吧|就行)?$/u.exec(tail)
    const query=/这(?:[一二两三四五六七八九1-9]个|俩)字/u.test(body)?extractQuery(body):literal??word?.[1]
    if(!query||!safeInterfaceQuery(query)||/排序|然后|筛选|并且|接着|切到|设置|搜一下|打开|只看|转到|带我|再把|只要/u.test(query))throw Error('没有确认文件关键词')
    filter.query=query
  }
  const filtering=filterAction.test(object)
  const sort=orderBy.test(object)
  if(filtering){
    const {selected,sources,saved}=fileFacets(positiveFileScope(object))
    if(selected.length)filter.formats=selected
    if(sources.length)filter.sources=sources
    if(saved)filter.savedOnly=true
    if(!selected.length&&!sources.length&&!saved&&!search)throw Error('请说明想筛选的文件格式、来源或搜索词')
  }
  if(sort){
    // This fallback only understands ordering a list. A file description
    // must have been consumed in full by the form or batch reader. Never
    // widen an unrecognised subset into "sort everything".
    const facets = fileFacets(object)
    const formats =
      filtering &&
      /^(?:请你?|帮我|给我|先){0,4}[只仅](?:看|留|显示|保留)(.{2,50}?)(?:的?文件)?[，,]*(?:再|然后)?按(?:照)?(?:文件)?(?:大小|名称|更新时间|文件名)(?:从[小大新旧]到[大小旧新]|[升降]序)?(?:排(?:序|列)?)?[。!！]*$/u.exec(
        object,
      )
    const offered = [
      ...Object.values(knowledgeFormats),
      '表格',
      '演示文稿',
      '幻灯片',
      'PowerPoint',
      'XLSX',
      'DOCX',
      'PPTX',
    ]
    const complete =
      formats &&
      formats[1]!
        .split(/和|跟|以及|与|[、，,]/u)
        .every((value) => offered.some((k) => k.toLowerCase() === value.toLowerCase()))
    if (
      !complete &&
      (filtering ||
        facets.sources.length ||
        facets.selected.length ||
        facets.saved ||
        /找出|挑出|调出|列出|选出|属于|符合|来源|包含|匹配|标[红记]|范围|关键[词字]/u.test(object))
    )
      throw Error('没有核实要排序的完整文件范围，已保留原列表')
    const size = /大小|体积|从[大小]到|最大|最小/u.test(object)
    const name = /文件名|名称|名字/u.test(object)
    const date = /时间|日期|[从由][新旧早晚]到|最新|最近更新/u.test(object)
    const ascending = /升序|小到大|旧到新|早到晚|最小/u.test(object)
    const descending = /降序|大到小|新到旧|晚到早|最大|最近更新|最新/u.test(object)
    if (Number(size) + Number(name) + Number(date) > 1 || (ascending && descending))
      throw Error('请明确一个文件排序方式')
    filter.sort = size ? 'size' : name ? 'name' : date ? 'updatedAt' : (base.sort ?? 'updatedAt')
    filter.ascending = ascending || (!descending && filter.sort === 'name')
  }
  if(search||filtering||sort)return filter
}

function fileReply(state:KnowledgeViewResult,text:string,inspecting=false,witness?:string){
  const f=state.filter
  const sort=f.sort??'updatedAt'
  const sections=[
    f.folderId?'当前文件夹':knowledgeCategories[f.category??'all'],
    f.formats?.map(format=>knowledgeFormats[format]).join('、'),
    f.sources?.map(source=>knowledgeSources[source]).join('、'),
    f.savedOnly?'仅收藏':'', f.query?'有搜索词':'',
    '按'+({size:'大小',name:'名称',updatedAt:'更新时间'})[sort]+((f.ascending??sort==='name')?'升序':'降序')
  ]
  const top=/(?:排(?:在)?|开头|最前面)?(?:第[一1](?![0-9一二三四五六七八九十])|首(?=[份个项条名])|头一|最前面(?:那)?[一1]?)(?:[份个项条名]|的)?(?:文件|文档|资料|结果|叫)|第一个/u.test(text)
  const first=/(?:前|头)(?:面|头)?的?那?([一二两三四五1-5])(?:个|份|项|条|名)/u.exec(text)?.[1]
  const limit=first?(Number(first)||'〇一二三四五'.indexOf(first.replace('两','二'))):top?1:5
  const names=state.documents.slice(0,limit).map(row=>row.name.replace(/[\p{C}]+/gu,' ').slice(0,62))
  const list=top||first||/读出|读给|念(?!一?下?(?:现在|目前|当前|所选|排序|筛选|过滤|条件))|叫什么|哪些|哪几|名字|名称|文件名(?:是|为|叫)|列出|标题|排在前|有哪些/u.test(text)
  const questionText=inspecting?text:(fileField(text)?.report??text.slice(viewDirective(text).length))
  if(questionText&&/(?:什么|啥|哪[种类些])(?:文件)?(?:类型|格式)|(?:类型|格式).{0,5}(?:是什么|是啥|分别|列出)/u.test(questionText)&&
      /前|头|第[一1]|最[大小新旧]/u.test(questionText)){
    const header=sections.filter(Boolean).join('，')+'。共 '+state.count+' 个文件'
    if(!state.count)return header
    const ascending=f.ascending??sort==='name'
    const maximum=/最大|最新/u.test(questionText)
    const minimum=/最小|最旧/u.test(questionText)
    if(/最大|最小/u.test(questionText)&&sort!=='size'||/最新|最旧/u.test(questionText)&&sort!=='updatedAt'||maximum&&ascending||minimum&&!ascending)
      return header+'。当前排序无法从首屏确认这些文件的类型'
    const entries=names.map((name,i)=>name+'（'+knowledgeFormats[knowledgeFormat(state.documents[i]!.name)]+'）')
    return header+(entries.length?'，前 '+entries.length+' 个为'+entries.join('、'):'，没有可读的文件名')
  }
  const subset=questionText&&fileGroups(state,questionText,list?limit:0,witness)
  if(subset)return sections.filter(Boolean).join('，')+'。当前列表共 '+state.count+' 个文件。'+subset
  const selected=questionText&&filePositions(questionText,state.documents,state.count)
  if(selected)return sections.filter(Boolean).join('，')+'。共 '+state.count+' 个文件，'+selected
  return sections.filter(Boolean).join('，')+'。共 '+state.count+' 个文件'+(list&&names.length?
    (top&&!first?'，第一项为':names.length<state.count?'，前 '+names.length+' 个为':'，分别为')+names.join('、'):'')
}

// Keep only the handle for our own verified change. An intervening
// manual/assistant update, account change or another session invalidates it.
export type LibraryHistory = {
  applied?: string
  reference?: FileReference
  last?: { binding: WorkBinding; revision: string; sortOnly: boolean; queryOnly: boolean; priorOrder?:Pick<KnowledgeFilter,'sort'|'ascending'> }
}
function queryChange(before: KnowledgeFilter, after: KnowledgeFilter) {
  const { query: first, ...left } = before
  const { query: second, ...right } = after
  return first !== second && isDeepStrictEqual(left, right)
}
function order(filter: KnowledgeFilter) {
  const { sort, ascending } = filter
  return { ...(sort !== undefined && { sort }), ...(ascending !== undefined && { ascending }) }
}
function withoutOrder(filter:KnowledgeFilter){
  const {sort,ascending,...rest}=filter
  return rest
}
async function files(lease:WorkLease,command:InterfaceCommand,signal:AbortSignal,history:LibraryHistory){
  const read=async(nameContains?:string,rank?:KnowledgeRank,compareCounts=false,subset?:KnowledgeSubset)=>{
    const state=await lease.invoke('knowledge.inspect',{...(subset?{subset}:{}),...(nameContains?{nameContains}:{}),...(rank?{rank}:{}),...(compareCounts?{compareCounts:true}:{})}) as KnowledgeViewResult
    if(!state?.revision||!state.filter||!Array.isArray(state.documents)||!Number.isSafeInteger(state.count)||state.section!=='files')
      throw Error('请先打开知识库文件资料列表')
    return state
  }
  const {text,local}=command
  const unavailable = unsupportedFileSource(text) ?? (local && unsupportedFileSource(local))
  if (unavailable) throw Error(unavailable)
  const projection = fileProjection(text)
  if (projection || (local && fileProjection(local))) {
    if (!projection || (local && !isDeepStrictEqual(projection, fileProjection(local)))) throw Error(conflict)
    const result = await read(projection.nameContains, undefined, false, projection.subset)
    history.reference = undefined
    return projectionReply(projection, result)
  }
  const compare = fileCountComparison(text)
  if (compare || (local && fileCountComparison(local))) {
    if (!compare || (local && !fileCountComparison(local))) throw Error(conflict)
    const { fileCounts, count } = await read(undefined, undefined, true)
    if (
      !fileCounts ||
      ![fileCounts.scope, fileCounts.visible].every(Number.isSafeInteger) ||
      fileCounts.visible < 0 ||
      fileCounts.visible > count ||
      fileCounts.scope < fileCounts.visible
    )
      throw Error('无法核对当前范围内筛选前后的文件数量')
    history.reference = undefined
    return (
      '相差 ' +
      (fileCounts.scope - fileCounts.visible) +
      ' 份，筛选前 ' +
      fileCounts.scope +
      ' 份，筛选后 ' +
      fileCounts.visible +
      ' 份'
    )
  }
  const scope=fileNameScope(text)
  const device=local?fileNameScope(local):scope
  if(scope||device){
    if(!scope||!device||!scope.exact&&!device.exact||scope.limit!==device.limit||scope.value.toLowerCase()!==device.value.toLowerCase())throw Error('请确认要核对的文件名片段')
    const result=await read(scope.value)
    if(result.nameContains!==scope.value||result.count<result.documents.length||
      result.documents.some(d=>!d.name.normalize('NFKC').toLowerCase().includes(scope.value.toLowerCase())))throw Error('未核实文件名筛选范围')
    const names=result.documents.slice(0,scope.limit).map(d=>d.name.replace(/\p{C}/gu,' ').slice(0,62))
    return '当前列表里文件名含“'+scope.value+'”的共 '+result.count+' 份'+(names.length?
      (names.length===result.count?'，分别为':'，前 '+names.length+' 份为')+names.join('、'):'')
  }
  // Never answer a qualified count with the total if the restriction
  // can't be resolved. An exact file title may itself contain a command.
  if([text,local].some(t=>t&&/(?:文件名(?:称)?|文件的名[称字])(?:里[面头]?|中)?(?:含|包含|带|叫).{1,48}(?:多少|几份|几项|几条|哪些|哪几)/u.test(words(t))))
    throw Error('未核实文件名范围，请说明名称里要包含哪些字')
  const query=fileQuestion(text)
  const last = history.reference
  const previous =
    query?.previous &&
    last &&
    sameBinding(last.binding, command.binding) &&
    Date.now() - last.at >= 0 &&
    Date.now() - last.at <= 60000
      ? last
      : undefined
  const term = query?.term ?? previous?.term
  if (local && fileQuestion(local)?.term !== query?.term) throw Error(conflict)
  const readScope = async (rank?: KnowledgeRank) => {
    const result = await read(term, rank)
    if (term) {
      const key = term.toLowerCase()
      const names = result.documents.map((d) => d.name)
      if (result.ranked) names.push(result.ranked.document.name)
      if (
        result.nameContains !== term ||
        result.count < result.documents.length ||
        names.some((n) => !n.normalize('NFKC').toLowerCase().includes(key))
      )
        throw Error('未核实文件名筛选范围')
    }
    return result
  }
  const before = await readScope(query?.previous ? previous?.rank : query?.rank)
  const byName=await fileNameFilter(command,before,read)
  const observation=!byName&&query?.other?{...before,paired:await readScope(query.other)}:before
  const addressed=byName?undefined:fileRead(observation,command.binding,text,local,history.reference)
  history.reference=addressed?.next
  if(addressed)return (command.unconfirmedList?fileReply(before,'')+'。':'')+(term?'文件名含“'+term+'”的结果中，':'') + addressed.reply
  if(term)throw Error(conflict)
  if(fileFilterStatus(text)){
    const f=before.filter
    const missing=[f.formats?.length?'':'不限格式',f.sources?.length?'':'不限来源'].filter(Boolean)
    return [fileReply(before,''),...missing].join('，')
  }
  if(local&&fileFilterStatus(local))throw Error(conflict)
  const batch=byName?.filter??libraryBatch(text,local,before.filter)
  const form=batch||local&&sameFormatChoice(text,local)?undefined:viewForm(text,local,'knowledge')
  const paired=local&&sameSpokenViewCommand(text,local,'library')
  const respond=(state:KnowledgeViewResult)=>form?.report?fileReply(state,form.report,true):fileReply(state,text)
  let plan:KnowledgeFilter|'undo'|undefined=batch??(form?formFilter(before.filter,form.cells):filterPlan(paired?text.replace(/[?？]$/u,''):text,before.filter))
  if(!plan){
    if([text,local].some(s=>s&&mentionsNameTest(s)))throw Error('未核实文件名范围，请说明名称里要包含哪些字')
    if(beginsAssignment(text,'knowledge')||local&&beginsAssignment(local,'knowledge'))throw Error(conflict)
    if(!question.test(text)&&!protectedInterfaceRead(text)&&!analysisCandidate(text,'knowledge'))throw Error('请明确要查阅或调整的文件条件')
    if(!before.filter.query&&/(?:刚才|现在|刚|目前|刚刚)?搜(?:索)?(?:出来|到了?|出的)(?:的)?(?:有|还|剩|一共|总共|多少|几|那|这|结果)/u.test(words(text)))
      throw Error('搜索框现在为空，请先确认想搜索的关键词')
    return fileReply(before,text,true,local)
  }
  if(command.readOnly)throw Error(command.unconfirmedList?noDependency:conflict)
  if(local&&!batch&&!form&&!paired&&!sameFormatChoice(text,local)){
    const device=filterPlan(local,before.filter)
    if(!isDeepStrictEqual(plan,device)){
      // Only corroborate a query by name on the same unsearched view.
      // A preview cannot disprove a match on a later page. Ask the view
      // for both exact counts without applying either candidate.
      if(!device||device==='undo'||plan==='undo'||!device.query||!plan.query||before.filter.query||
        !isDeepStrictEqual(plan,{...before.filter,query:plan.query})||
        !isDeepStrictEqual(device,{...before.filter,query:device.query}))throw Error(conflict)
      const candidates=[plan.query,device.query]
      if(explicitSearch.test(text)||explicitSearch.test(local)||!similarSearchTerms(plan.query,device.query))throw Error(conflict)
      const matches:string[]=[]
      for(const term of candidates){
        const subset=await read(term)
        if(subset.revision!==before.revision||!isDeepStrictEqual(subset.filter,before.filter)||
          subset.nameContains!==term||subset.count<subset.documents.length||
          subset.count>0&&!subset.documents.length||subset.documents.some(d=>!d.name.normalize('NFKC').includes(term)))throw Error(conflict)
        if(subset.count)matches.push(term)
      }
      if(matches.length!==1)throw Error('两次识别的关键词无法从当前文件名中唯一确认，已保留筛选')
      plan.query=matches[0]!
    }
  }
  if(plan!=='undo' && plan.query?.startsWith('出') && isDeepStrictEqual(plan,{...before.filter,query:plan.query}))
    plan = {...plan,query:await fileSearchComplement(command,before,plan.query,read)}
  const undoing=plan==='undo'
  if(plan==='undo'){
    const previous=history.last
    const field=undoTarget(text)
    const justQuery=undoSearchChange(text)
    if((local&&justQuery!==undoSearchChange(local))||(justQuery&&!previous?.queryOnly))
      throw Error('上次操作未确认只调整了搜索词，已保留当前列表')
    const requested=undoSortField(text)
    if((requested&&before.filter.sort!==requested)||(local&&requested!==undoSortField(local)))
      throw Error('当前排序字段和指定的不符，已保留筛选与顺序')
    if(!previous||!sameBinding(previous.binding,command.binding)||previous.revision!==before.revision||
        local&&undoTarget(local)!==field)
      throw Error('没有可核对的上一次 Siren 文件操作，当前筛选保持不变')
    if (field === 'sort' && !previous.sortOnly) {
      // A compound change is a single native undo entry. A scoped
      // inverse must not pop it, which would widen the file results.
      // Retain only the previous order, and read all other facets live.
      if (!previous.priorOrder) throw Error('上次操作没有更改排序，当前筛选保持不变')
      if (!retainedSortUndo(text) || (local && !retainedSortUndo(local)))
        throw Error('上次同时修改了文件范围，请明确是否只撤回排序并保留筛选')
      plan = { ...withoutOrder(before.filter), ...previous.priorOrder }
    }
  }
  if (isDeepStrictEqual(before.filter, plan)) {
    history.applied = before.revision
    return respond(before)
  }
  history.last=undefined
  signal.throwIfAborted()
  // The client bridge applies all fields in one revision-checked update.
  // Never widen the current directory, sharing scope or account by default.
  const receipt=await lease.invoke(plan==='undo'?'knowledge.filter.undo':'knowledge.filter',{
    revision:before.revision,...plan==='undo'?{}:{filter:plan}
  })
  const after=await read()
  if(byName&&(after.count!==byName.count||after.documents.some(d=>!d.name.normalize('NFKC').toLowerCase().includes(byName.filter.query.toLowerCase()))))throw Error('文件名与搜索结果不一致，请核对当前列表')
  if(receipt.revision!==after.revision||receipt.count!==after.count||!isDeepStrictEqual(receipt.filter,after.filter)||
    plan!=='undo'&&(!receipt.applied||!isDeepStrictEqual(after.filter,plan)))throw Error('筛选回执与当前视图不一致，请检查文件列表')
  if(plan==='undo'&&undoSearchChange(text)&&!queryChange(before.filter,after.filter))
    throw Error('无法核实恢复后的搜索范围，请检查文件列表')
  if(!undoing&&plan!=='undo'&&command.binding&&before.revision!==after.revision){
    history.last={binding:command.binding,revision:after.revision,
      priorOrder:!isDeepStrictEqual(order(before.filter),order(after.filter))?order(before.filter):undefined,
      queryOnly:queryChange(before.filter,after.filter),
      sortOnly:isDeepStrictEqual(withoutOrder(before.filter),withoutOrder(after.filter))}
  }
  history.applied=after.revision
  return respond(after)
}

function draftPlan(text:string){
  // The payload must be explicitly dictated. Never lift text from the
  // transcript history, a contact, a quoted message or model-generated prose.
  const target=text.indexOf('草稿')
  if(target<0||target>32)return
  const header=text.slice(0,target).trim()
  const writing=/(?:写(?:一条|一段|个|一份)?|起草(?:一条|一段|个|一份)?|追加|补上)(?:回复|消息|聊天)?$/u.exec(header)
  // Reject third-party targets, quoted commands and requests to send.
  const prefix=writing?header.slice(0,writing.index):header
  if(prefix.replace(/请你?|帮我|给我|麻烦你?|替我|在|给|往|向|把|到|再|这[条个]|目前|当前|这个|聊天|会话|对话|的|里|上|已有|原有/gu,''))return
  const rest=text.slice(target+2).trim()
  const action=/^(?:里|中|上|末尾|后面)?(?:再)?(改成|替换为|修改为|追加|加上|写(?:上|入)?|补(?:上|一句)|加一句)/u.exec(rest)
  if(!writing&&!action)return
  const value=action?rest.slice(action[0].length):rest.replace(/^(?:写道|内容是|就写|为|是)/u,'')
  const payload=value.replace(/^[，,:：\s]+/u,'').replace(/^[“「"](.+)[”」"][。.]?$/u,'$1')
  if(!payload||payload.length>200||/[<>]|\p{C}|^(?:什么|啥|哪个|是不是|吗|好吗|怎么|可以|要不要)|(?:可以|好吗|行吗|吗)[？?]?$|发送|寄出|转给|提交|换到|然后再|打开|收起来|切到|帮我|点击|密钥|支付|密码|验证码|@/iu.test(payload))throw Error('没有确认草稿原文')
  return {operation:/改成|替换为|修改为/u.test(action?.[1]??'')?'replace':'append',text:payload}
}
async function chat(lease:WorkLease,command:InterfaceCommand,signal:AbortSignal){
  const {text,local}=command
  const edit=draftPlan(text)
  if(!edit){
    if(!question.test(text)||draftAction.test(text))throw Error('请直接口述要写入的草稿文字')
    const current=await lease.invoke('messaging.draft.inspect',{})
    return '当前草稿有 '+Array.from(current.text.trim()).length+' 个字符、'+current.attachments.length+' 个附件'
  }
  if(local){
    const witness=draftPlan(local)
    const literal=(str:string)=>str.normalize('NFKC').replace(/[\s，,。.！!？?、；;：:]+/gu,'')
    if(!witness||edit.operation!==witness.operation||literal(edit.text)!==literal(witness.text))throw Error(conflict)
  }
  if(command.readOnly)throw Error('没有确认写入草稿的请求')
  const previous=await lease.invoke('messaging.draft.inspect',{})
  const next=edit.operation==='append'&&previous.text.trim()?previous.text+'\n'+edit.text:edit.text
  signal.throwIfAborted()
  const result=await lease.invoke('messaging.draft.write',{...edit,revision:previous.revision})
  const verified=await lease.invoke('messaging.draft.inspect',{})
  if(!result.savedDraft||!result.requiresUserSend||verified.revision!==result.revision||verified.text!==next||
    !isDeepStrictEqual(previous.attachments,verified.attachments))throw Error('草稿状态已改变，请核对输入框')
  return '已'+(edit.operation==='append'&&previous.text?'追加到':'写入')+'当前聊天草稿，未发送'
}

// Reuse the current conversation's capability catalog, actor and revision
// checks. No generic RPC, desktop, clipboard or "send" operation exists here.
export async function runNativeView(port:ViewPort,command:InterfaceCommand,view:InterfaceSnapshot,signal:AbortSignal,board:BoardControls,history:LibraryHistory){
  const binding=port.current()
  const {text,local}=command
  if(!binding||binding.mode!==view.surface||!sameBinding(command.binding,binding))throw Error(changed)
  if(view.surface==='messaging'&&view.busy)throw Error('聊天输入框正在编辑，请先完成手动输入')
  const paired=binding.mode==='knowledge'&&local&&sameSpokenViewCommand(text,local,'library')
  // An objection by itself cancels a request. Only when both complete
  // readings name the same single reversal may BoardControls check the
  // still-current field receipt. Leave all other cautions in force.
  const reversal=binding.mode==='research' && text.includes('不对') && singleBoardUndo(text)
  const confirmed=reversal && local && reversal===singleBoardUndo(local)
  for (const words of [text,local]) {
    if (!words) continue
    if (binding.mode==='research'&&canvasIntent(words)) continue
    const checked=binding.mode==='research'&&undoTarget(words)?'':protectedInterfaceRead(words)??(binding.mode==='research'?boardRename(words)??boardRequest(words)?.head:undefined)??(binding.mode==='knowledge'?constrainedFiles(words)??knowledgeFormPreview(words)??fileField(words)?.checked??onlyFormats(words)??words:words)
    if (concern.test(confirmed?checked.replace('不对',''):checked)||(!nativeCandidate(words,binding.mode)&&!(paired&&words===local)))
      throw Error('没有确认当前页面的操作')
  }
  const lease=await port.acquire(binding,text,randomUUID(),signal)
  try{
    const result=binding.mode==='research'?await board.run(lease,command,signal):binding.mode==='knowledge'?await files(lease,command,signal,history):await chat(lease,command,signal)
    signal.throwIfAborted()
    if(!sameBinding(binding,port.current()))throw Error(changed)
    return result
  }finally{lease.close()}
}
