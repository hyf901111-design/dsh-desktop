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

function fileSize(bytes:number){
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
