import {namePredicate} from './name-predicate'
import { safeInterfaceQuery } from '../../shared/command-interface'
import {
  knowledgeFormat, knowledgeFormats, knowledgeSources, knowledgeTotals,
  type KnowledgeDocument, type KnowledgeFormat, type KnowledgeSource, type KnowledgeTotals
} from '../../shared/knowledge-library'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import { compareBuckets, statisticQuestion, type Bucket } from './interface-analysis'
import { positionedNames } from './interface-rows'
import { sameLabel } from './interface-speech'

const formats:Record<KnowledgeFormat,RegExp>={
  pdf:/PDF|便携文档/iu,ppt:/PPTX?|PowerPoint|演示(?:文稿)?|幻灯片/iu,
  markdown:/Markdown|MD格式/iu,word:/Word|DOCX?/iu,excel:/Excel|XLSX?|表格/iu,
  image:/图片|图像|照片/u,audio:/音频|录音/u,video:/视频|影片/u,other:/其他格式/u
}

// Exclusions describe a constraint, not an extra checked box. Refuse
// negative-only requests or a contradiction, even in the presence of
// another valid format or search condition.
// A question about file names is a projection of the active list, not
// permission to overwrite its search box. Metadata predicates are parsed
// separately so “手动上传的资料” cannot become a literal name filter.
export function fileNameScope(raw:string) {
  const named=namePredicate(raw,'knowledge')
  if(named?.kind==='inspect')return {value:named.term,limit:named.limit,exact:true}
  const text=raw.normalize('NFKC').replace(/\s+/gu,'')
    .replace(/[!?。啊呀嘛呗吗呢吧哈哦]+$/u,'')
    .replace(/[,。!?啊哈哦呀]*(?:请|先|也|就)?(?:别|不用|不要)(?:动|改|改动|修改)(?:当前|这[个儿])?(?:页面|界面|列表|筛选(?:条件)?|搜索框)$/u,'')
  if(text.length>144||/改|切换|不要|转述|取消|算了|搜索|撤销|输入|筛|创建|删除|点开|打开|写入|发送|清空|只看|只留|同事|说过|然后|顺便|再把|点击|另存|保存|重命名/u.test(text))return
  const subject = text.replace(
    /^(?:请你?|先|再|帮我|麻烦你?|告诉我|统计(?:一?下)?|数数|报一下|看一下|看下|看看|核对一下|念一下|读一下|列出|数一下|目前|现在|当前|列表[里中]?|这些|结果[里中]?|知识库[中里]?|,){0,8}/u,
    '',
  )
  // The field and comparator may supply the noun in “文件名含 X 的有几份”.
  // Align only the closed label in a second reading. Never spell-correct X.
  const kind = ['文件名带', '文件名含', '文件名有', '文件名叫'].find((label) =>
    sameLabel(subject.slice(0, label.length), label),
  )
  const term = kind ? kind + subject.slice(kind.length) : subject
  const explicit = /^(?:文件名(?:称)?|名字|名称|标题)(?:里面?|中)?(?:含|包含|带|有|叫)/u.test(term)
  const name =
    /^(?:(?:前|头)([一二两三四五1-5])(?:个|份|项|条|名))?(?:文件名(?:称)?|名字|名称|标题)?(?:里面?|中)?(含有?|包含|带有?|有|叫|关于|有关)?[“「《"']?([\p{L}\d_.&+-]{1,48}?)[”」》"']?(?:这[一二三四五六两1-6]个字)?(?:相关)?的((?:文件|文档|资料)(?:名(?:字|称)?|标题)?)?(?:,)?((?:(?:总共|一共|合计|现在|目前)?(?:还)?(?:有|剩下?)?(?:多少|几)[份个条项]?|分别叫(?:什么|啥)|有?哪些|有?哪几[份个项]))?$/iu.exec(
      term,
    )
  if (
    !name ||
    (!name[4] && !explicit) ||
    (!name[1] && !name[5]) ||
    (!name[2] && !name[5]) ||
    (!name[2] && name[3]!.length < 2)
  )
    return
  const value=name[3]!
  if(!safeInterfaceQuery(value)||/^(?:那|这|第|当前|最新|刚|上次|有|几个|还有|已选|列表)|[、或]|以及|还有|另一个|前[一二两三四五1-5]|[一二两三四五1-5][份个]|筛选|全[部选]|显示|最近|手动|匹配|来源|类型|结果|格式|会话|共享|收藏|所有|更新|排序|大小|上传|生成|保存|打开/u.test(value))return
  const {selected,sources}=fileFacets(value)
  if(!name[2]&&(selected.length||sources.length))return
  const requested=name[1]?Number(name[1])||'〇一二三四五'.indexOf(name[1].replace('两','二')):0
  const limit=requested||(/哪|叫/u.test(name[5]??'')?5:0)
  return {value,limit,exact:subject===term}
}

export function positiveFileScope(text:string){
  const tail=/[，,]?(?:其中|那些)?((?:手动)?上传|我传|(?:会话|对话|绘画)?生成)(?:的|过的)?(?:文件|那些)?(?:都|就|一律)?(?:不算|不包括|不计入|不包含)(?:了|哈|啊|吧|呀|就行)?[。!！]*$/u.exec(text)
  const include=tail?text.slice(0,tail.index):text
  if(/排除|不算|不包括|不计入|不包含|不含|除去|除外|以外|之外|未收藏|没(?:有)?收藏|非(?:PDF|PPT|Excel|Word)/iu.test(include))
    throw Error('请说明要保留的文件范围')
  if(tail){
    const excluded=tail[1]!.includes('生成')?'generated':'upload'
    const {sources}=fileFacets(include)
    if(sources.length!==1||sources.includes(excluded))throw Error('请明确一个要保留的文件来源')
  }
  return include
}

export function fileFacets(text:string){
  const selected=(Object.keys(formats) as KnowledgeFormat[]).filter(key=>formats[key].test(text))
  const generated=/会话生成|对话生成|(?:生成|产出)的|生成文件/u.test(text)
  const upload=/手动上传|上传的|我传的|本地导入/u.test(text)||Array.from(text.matchAll(/(?:自己|亲自|手动)(\p{Script=Han})(?=的|过的|上来)/gu),m=>m[1]!).some(word=>sameLabel(word,'传'))
  const sources: KnowledgeSource[]=[]
  if(generated)sources.push('generated')
  if(upload)sources.push('upload')
  return {selected,sources,saved:/收藏(?:过|的|文件)|已收藏/u.test(text)}
}

export function fileSize(bytes:number){
  const unit=['字节','KB','MB','GB','TB']
  let scale=0
  while(bytes>=1024 && scale<unit.length-1){bytes/=1024;scale++}
  return Number(bytes.toFixed(2))+' '+unit[scale]
}
const describeBytes=(n:number)=>'，共 '+fileSize(n)

// Inspect subsets of the visible result without changing the view, undo
// history, or the library scope. Use the preview for *names only*. For
// quantities the source is the aggregate over all matching documents.
export function filePositions(text:string,documents:KnowledgeDocument[],count:number){
  // Preserve the compact “前 N 项” answer but handle a set of distinct
  // positions explicitly, including a last row outside the preview.
  if(!/第(?![一1](?:个|份|项|条|名))|倒数|最后|开头.{0,6}(?:结尾|末尾)|第.{1,10}第/u.test(text))return
  return positionedNames(text,{count,names:documents.map(row=>row.name.replace(/[\p{C}]+/gu,' ').slice(0,62))})
}

export function fileGroups(view:KnowledgeViewResult,text:string,limit:number,witness?:string){
  const {selected,sources,saved}=fileFacets(text)
  if(/来源|各有|分别/u.test(text)&&/手动(?:的|和|与|及|、|这|$)/u.test(text)&&!sources.includes('upload'))sources.push('upload')
  // A read-only comparison may lose one acronym to ASR. Count the
  // explicitly heard alternatives separately, never infer a write or
  // expose additional names. A change in source or saved scope is not
  // a spelling difference.
  if(witness&&!limit&&/各|分别|对比|每[一种类]|多少|几份/u.test(text)){
    const other=fileFacets(witness)
    if(other.saved===saved&&other.sources.join()===sources.join()&&
      (selected.every(key=>other.selected.includes(key))||other.selected.every(key=>selected.includes(key)))){
      for(const key of other.selected)if(!selected.includes(key))selected.push(key)
    }
  }
  const analysis=statisticQuestion(text)&&!/排序|升序|降序|放最?[前后]|排(?:到|在)/u.test(text)
  const sizeComparison=analysis&&/体积|空间|容量|大小|字节|占地/u.test(text)&&!/份数|数量|几份/u.test(text)
  const bySize=sizeComparison||/占(?:用|了)|多大|(?:各自|分别|总|合计|共计|各)的?(?:体积|大小)|合计.{0,6}(?:大小|多大)|加起来.{0,6}多大|总体积/u.test(text)
  const byFormat=analysis&&/格式|文件类型/u.test(text)||/(?:各|每|不同).{0,3}(?:格式|类型)|按(?:文件)?格式|(?:各|每)类文件/u.test(text)
  const bySource=analysis&&/来源/u.test(text)||/(?:各|每|不同).{0,3}来源|按来源/u.test(text)
  if(!selected.length&&!sources.length&&!saved&&!bySize&&!byFormat&&!bySource)return
  if(/排除|除了|以外|不含|除外|未收藏|没(?:有)?收藏|不算|不是|非(?:PDF|PPT|Excel|Word)/iu.test(text))
    throw Error('请说明想统计的文件格式、来源或收藏范围')
  const totals=view.totals??(view.count===view.documents.length?knowledgeTotals(view.documents):undefined)
  if(!totals||totals.reduce((n,b)=>n+b.count,0)!==view.count)throw Error('未读到完整列表的分类数，请稍后再试')
  if(byFormat&&!selected.length)selected.push(...new Set(totals.map(row=>row.format)))
  if(bySource&&!sources.length)sources.push(...new Set(totals.map(row=>row.source)))
  if(selected.length>1&&sources.length>1&&!/交叉|分别按|分来源|分格式/u.test(text))
    throw Error('请说明希望分别统计哪些格式和来源')
  const details:string[]=[]
  const buckets:Bucket[]=[]
  // A list-wide total and per-format counts are independent projections.
  // The preview page alone cannot supply either value for large lists.
  if(bySize&&(selected.length||sources.length||saved)&&
    /(?:统计|核对|计算|报|读|查看|列表|全部|整体|一共|所有|总体|合计)(?:里|中|的|文件|的文件)?(?:总大小|总体积|占用|加起来多大)/u.test(text))
    details.push('整个列表'+describeBytes(totals.reduce((sum,item)=>sum+item.bytes,0)))
  const match=(row:KnowledgeTotals|KnowledgeDocument,format?:KnowledgeFormat,source?:KnowledgeSource)=>
    (!saved||row.saved)&&(!format||('name' in row?knowledgeFormat(row.name):row.format)===format)&&(!source||row.source===source)
  for(const format of selected.length?selected:[undefined]){
    for(const source of sources.length?sources:[undefined]){
      const groups=totals.filter(row=>match(row,format,source))
      const count=groups.reduce((sum,bucket)=>sum+bucket.count,0)
      const bytes=groups.reduce((sum,bucket)=>sum+bucket.bytes,0)
      const title=[saved?'已收藏':'',source&&knowledgeSources[source],format&&knowledgeFormats[format]].filter(Boolean).join('')||'当前结果'
      buckets.push({label:title,count:sizeComparison?bytes:count})
      let label=title+' '+count+' 份'
      if(bySize)label+=describeBytes(bytes)
      if(limit&&count){
        const visible=view.documents.filter(row=>match(row,format,source))
        const selectedNames=filePositions(text,visible,count)
        if(selectedNames){details.push(label+'，'+selectedNames);continue}
        const rows=visible.slice(0,limit)
        const names=rows.map(row=>row.name.replace(/[\p{C}]+/gu,' ').slice(0,62))
        if(names.length)label+=(names.length===count?'，分别为':'，前 '+names.length+' 份为')+names.join('、')
        if(rows.length<Math.min(count,limit))label+='，其余名称不在当前预览中'
      }
      details.push(label)
    }
  }
  if(analysis){
    // “上传的文件中 PDF 占比” is relative to uploads. A conjunction
    // (“上传的 PDF 占全部多少”) still uses all current results.
    const within=/(?:^|[，,])(?:在|从)?([^，,。？?]{2,32}?)(?:当中|里面|里|中)(?=.{1,42}(?:占|比例|百分))/u.exec(text)?.[1]
    const scope=within&&!/(?:全部|列表|当前结果|所有)(?:的)?(?:比|百分|数量|总数)/u.test(text)?fileFacets(within):undefined
    const source=scope?.sources.length===1&&sources.length===1&&selected.length?scope.sources[0]:undefined
    const format=scope?.selected.length===1&&selected.length===1&&sources.length?scope.selected[0]:undefined
    const inside=!!source!==!!format
    const base=inside?totals.filter(row=>(!scope?.saved||row.saved)&&(!source||row.source===source)&&(!format||row.format===format)):totals
    const label=inside?(source?knowledgeSources[source]:knowledgeFormats[format!]):'当前结果'
    const total=base.reduce((sum,item)=>sum+(sizeComparison?item.bytes:item.count),0)
    const summary=compareBuckets(text,buckets,{label:label+(sizeComparison?'占用空间':''),count:total},
      sizeComparison?fileSize:n=>n+' 份')
    if(summary)details.push(summary)
  }
  return details.join('。')
}
