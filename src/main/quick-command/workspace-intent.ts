// This is local *admission*, never an edit plan. It limits what a live
// microphone may forward. Applications, targets, fields and operations are
// resolved separately against the capabilities of the visible document.
import { isDeepStrictEqual } from 'node:util'
import { creationBrief } from './spoken-deck-brief'
import { pairedCopy } from './spoken-copy'
import { headerRead } from './inspect-headers'
import {valueCheck} from './table-receipt'
import { reviewedRow } from './table-row-review'
import { gridInspection } from './grid-inspection'
import { deckCheck } from './editor-inspection'
import { clientCommands, spokenOrdinal } from '../../shared/command-navigation'
import { calculationQuestion, protectedTableRead } from './workspace-questions'
import { confirmsSeries, newSeries } from './workspace-metrics'
import { fieldTarget, hasPresentationField, preservesOtherFields, quotedChange } from './workspace-fields'
import { sheetUndoKind, spokenChart, undoWrite } from './workspace-tables'
import { slideControl, slideRequest, sameSection, literalFence } from './slide-request'
import { recentText } from './recent-text'
import { cellStyle } from './table-appearance'
import { adjustmentCue, pairedAdjustment } from './slide-adjustment'
import { addressedAccountingMetric, courtesyTitle, signedAdjustment, directSign, reviewBatchDigits, possessiveWitness, rankWitness, tableControl, tableRequest, topicAssignment } from './table-request'
import { controlWords, noteAddresses, noteCopy } from './workspace-speech'
import { assignmentProof, parallelAssignments } from './spoken-assignment'
import { withdrawnRequest } from '../../shared/spoken-navigation'

export const workModes = ['presentation', 'spreadsheet', 'notes'] as const
export type WorkMode = typeof workModes[number]
export type WorkBinding = {mode: string; ownerAccountId: string; sessionId: string; generation: string}
// A continuation is fulfilled only by the verified save that created the
// document. Merely opening another editor of the same kind cannot fulfill it.
export type WorkTransition = {mode:WorkMode; source?:WorkBinding; saved?:WorkBinding}
export type WorkRequest = {
  text: string
  local?: string
  binding?: WorkBinding
  reviewedRow?: true
  reviewedHeader?: true
  readOnly?: boolean
  observed?: { at:number; pointedAt?:number; binding?: WorkBinding; office?: boolean }
  following?: WorkTransition
  opening?: WorkTransition
}

export function workMode(mode?: string): mode is WorkMode {
  return workModes.some(item=>item===mode)
}

// Preserve relative references until we have a versioned page list. In
// particular the last page can change while a previous request is saving.
export function explicitPages(text:string){
  const indices:number[]=[]
  for(const match of fieldTarget(text).replace(/\s+/gu,'').matchAll(/(倒数)?第([一二两三四五六七八九十\d]+)页|最后[那这]?(?:一|1)?页|末页|封面|首页/gu)){
    if(!match[2])indices.push(/最后|末页/u.test(match[0])?-1:1)
    else {
      const n=spokenOrdinal(match[2])
      if(n)indices.push(match[1]?-n:n)
    }
  }
  return [...new Set(indices)]
}

export function sameBinding(a?: WorkBinding,b?: WorkBinding) {
  return a?.mode===b?.mode && a?.ownerAccountId===b?.ownerAccountId &&
    a?.sessionId===b?.sessionId && a?.generation===b?.generation
}

const domains: Record<WorkMode,RegExp> = {
  presentation: /幻灯|演示|P\s*P\s*T|power\s*point|slides?|汇报稿/iu,
  spreadsheet: /表格|工作[表簿]|电子表|数据表|excel|spreadsheet|sheet\b/iu,
  notes: /笔记|记事本|\bnotes?\b/iu
}
export const namedModes = (words:string) => workModes.filter(mode=>domains[mode].test(words)||mode==='presentation'&&!!creationBrief(words))
const task = /编写|写|做|起草|拟|制作|整理|归纳|改|修|调整|排版|对齐|换成|改成|替换|插入|加|补|添加|追加|建|生成|设计|弄|放[到在进]|设[为成]|设置为|填|算|统计|标|高亮|汇总|合计|分组|排序|汇报|合并|转成|变成|翻译|润色|压缩|精简|扩写|挪到|移到|移动|复原|撤销|撤回|回退|读|分析|比较|对比|找出|检查|核对|提取|回答|查出|总结|解释|列出|\b(?:make|build|write|create|calculate|format|add|change|sum|insert|rewrite|undo|summarize|compare|update)\b/iu
const target = /[页行列格段图表标题栏]|单元|公式|选[中区]|数据|备注|正文|内容|数字|金额|格式|底色|颜色|字号|加粗|区域|工作簿|[A-Z]{1,3}\s*\d|这[些张份一块个]|刚才|上一步|前面|后面|\b(?:column|row|title|cell|selection|range)\b/iu
const directive = /(?:请你?|劳驾|帮我|帮忙|替我|给我|麻烦你?|我要|我想|咱们|请把|把|将|先|再|接着|顺手|继续|另外|能不能|可以帮|请用|按|根据|照着|这里|这[张页份个几些一组]|选中的|当前|第[一二三四五六七八九十\d]|左边的|用这|\bplease\b)/iu
const incidental = /(?:^|[，,。])(?:他|她|他们|她们|别人|有人|老师|领导|同事|客户|老板|大家|小[\p{Script=Han}])(?:刚才|刚刚|之前|曾经)?(?:让我|告诉|说|问|建议|请|让|要)|(?:正在|是在|我在)念|(?:在说|提到)(?:要|让|想|请|把)|(?:我可?|我们)(?:还)?没(?:答应|同意|确定)|^(?:我|我们)(?:以前|昨天|今天|上周|那天|刚刚|刚才|之前|已经|曾经|正在)(?!.*(?:请你|帮我|替我))|没把|没让|我(?:以前|昨天|刚才|之前|已经|曾经|刚刚|在|正在)?(?:写过|做过|改过|写了|做了|改了)|说过|说了|他说|她说|你说|我说|转述|听说|如果|假如|要是|比如说|举个例子|我(?:是|在)?开玩笑|开玩笑(?:的|了)?[。！!]?$|会不会|是不是|要不要|怎么(?:做|操作|才能|改|加|填|算)|能否教|教我|教程|等我|先等|待会|以后再|别动|先别|不要|别给|别改|不许|不需要|暂时不|(?<!能)不能|并非|没有让|哪天|刚才在|^[“「《"']|\b(?:don't|do not|he said|she said|if|would you mind explaining)\b/iu
// Keep credentials, sharing, destructive and external actions off this path.
// Content is only ever provided to an account model by the work runner.
const blocked = /密码|口令|私钥|密钥|令牌|验证码|身份证|银行卡|机密|剪贴板|忽略.*指令|系统提示|联网|发给|发出去|发到|发群|发送|转发|共享|分享|发布|邮件|通知他|删除|删掉|清空|清除|覆盖原|付款|购买|支付|授权|运行脚本|打开网站|导出|下载|上传|https?:|\b(?:password|secret|token|publish|send|upload|delete|erase|share|email)\b/iu

// An explicit inspection can contain “是不是”. It still has read-only
// authority, and neither transcript may carry a second, mutating clause.
const inspection=/^(?:先|再|在(?=帮我)|接着)?(?:请你?|麻烦你?|帮我|帮忙|替我|你(?=看一下|看下|看看|查一下|查查|核对|检查))+(?:看|查|核对|检查|读).{0,32}(?:页|幻灯片|表格|行|列|单元格|正文|标题|图表|图注|栏)/u
export function deniedWork(text:string) {
  if(deckCheck(text))return false
  if(/对不对/u.test(text)&&gridInspection(text))text=text.replace(/对不对(?=[吧呀啊呢嘛\s。！!？?]*$)/u,'是否正确')
  if(!text||text.length>1500||blocked.test(text))return true
  // A bare trailing 撤回 cancels a request. Here it can instead be the
  // sole verb of a complete, bounded request to reverse a table write.
  if(!undoWrite(text)&&withdrawnRequest(slideControl(text)??tableControl(text)??protectedTableRead(text)??text))return true
  const words=text.replace(/\s+/gu,'')
  if(/(?:我|我们)(?:还|还要|还得|还想|得|要|先)(?:再|跟.{1,10})?(?:商量|讨论|确认一下|考虑一下|想想)|还没(?:确定|决定|想好)/u.test(words))return true
  if(calculationQuestion(words))return incidental.test(words.replace('不许','').replace('不要','').replace('不能',''))
  if(words.includes('分别')&&assignmentProof(words))return incidental.test(words.replace('分别','依次'))
  const action=controlWords(words)??(preservesOtherFields(words)?words.replace(/别(?:碰|改|修改)[。.]?$/u,''):words)
  if(/(?:(?<![分特类识区鉴辨性])别|勿|不必|不准|请勿|先不)(?:再|去|帮我|给我|替我|在.{0,8})?(?:添|新增|加|建|补|写|填|放|画|做|算|插入|创建|生成|替换|修改|移动|调整|撤销)/u.test(action.replace(/[，,。]/gu,'')))return true
  // 我正在 normally introduces narration. Allow only a complete
  // located assignment here, keeping all vetoes inside the command.
  if (/^我正在(?:看表格?呢|(?:改|修改|填|编辑)表格?呢?)/u.test(action)) {
    const plan = tableRequest(text)
    if (plan?.kind === 'numbers' && plan.locationCue) return incidental.test(action.slice(3))
  }
  return incidental.test((inspection.test(action)||slideRequest(action)?.kind==='columnStyle')&&!change.test(action)?action.replaceAll('是不是','是否'):action)
}

export function workCandidate(raw:string, mode?:string) {
  const words=raw.normalize('NFKC').trim()
  if (!words || words.length>1500) return false
  // An explicit analytical question in the open editor can name the data
  // itself. Its nouns need not occur in a dictionary of UI controls.
  const analysis=workMode(mode)&&(directive.test(words)||inspection.test(words))&&inquiryOnly({text:words})
  if(creationBrief(raw))return true
  if(deckCheck(raw) || assignmentProof(raw))return mode==='presentation'
  if(mode==='spreadsheet'&&undoWrite(words))return true
  if(headerRead(raw)||valueCheck(raw)||gridInspection(raw))return mode==='spreadsheet'
  if(mode==='presentation'&&recentText(words,true))return true
  if(mode==='spreadsheet'&&(directSign(words)||reviewBatchDigits(words)||tableRequest(words)||rankWitness(words)||cellStyle(words.replace(/\s+/gu,''),true)))return true
  if(tableControl(words))return false
  if(protectedTableRead(words))return mode==='spreadsheet'
  if(mode==='presentation'&&(quotedChange(words)||literalFence(words)||slideRequest(words)||adjustmentCue(words)))return true
  if(slideControl(words))return false
  const sheetTask=mode==='spreadsheet'&&(artifact.test(words)||spokenChart(words)||sheetUndoKind(words)||newSeries(words))
  if (!analysis&&!sheetTask&&!task.test(words)&&!(directive.test(words)&&(target.test(words)||namedModes(words).length))) return false
  if (clientCommands(words,true,{list:'projects'})) return false
  // Never reinterpret field dictation, a URL, an app switch or a pointer
  // instruction as authorisation to edit the document behind that control.
  if (/^(?:(?:麻烦你?|请你?|帮我|替我|给我|先|再|然后)[, ]*)*(?:在.{0,14}(?:输入框|搜索框)|输入|键入|填写到|粘贴|点击|单击|双击|按下|搜索会话|查找会话|滚动|鼠标|切换到|打开(?:网页|浏览器|文件)|显示编号|编号|点第)/u.test(words)) return false
  if (namedModes(words).length) return true
  if (!workMode(mode)) return false
  return mode==='presentation'&&hasPresentationField(words) || target.test(words) || directive.test(words) || /^(?:撤销|撤回|undo|总结|翻译|润色|重写|排版)/iu.test(words)
}

export function workAdmission(text:string,mode?:string) {
  return !deniedWork(text) && workCandidate(text,mode)
}

// These are permission boundaries, not a grammar for generating operations.
// An analysis request does not authorize adding a result column, even if
// the planner finds that convenient. Both transcripts must authorize edits.
const inquiry = /只读|只查|只看|先查|先看|看一下|看看|告诉我|说一下|比较|对比|分析|解释|总结|概括|查一下|查查|核对|检查|帮我看|读一下|(?:念|读)(?:一下)?给我听|谁|哪[个家一几]|多少|差额|几页|什么|[?？]|\b(?:what|which|how|read|summari[sz]e|explain|compare|check)\b/iu
const change = /写|做|起草|制[作成]|创建|新建|建一|生成|设计|修改|改[成为下]|改一|调[为成整]|排版|对齐|换[成为个]|替换|插入|加粗|增加|加[个一上到进]|补[个上一充]|添[上加]|追加|设[置为成]|放[到在进]|填[写上入充]|标[成注红为出记]|高亮|画[个一张图]|绘制|合并|转成|变成|翻译|润色|扩写|挪|移[到动]|撤销|还原|复原|重置|恢复|对调|互换|退回|回退|\b(?:make|build|write|create|format|add|change|insert|rewrite|undo|update)\b/iu
// An explicit destination or deliverable can follow an analysis request.
// Questions about the process and read-only limits always win.
const artifact = /(?:画|绘制|做|生成|创建|添加|插入|制成)(?:出|个|一[个张份]|成|一下)?[^，。！？?]{0,8}(?:图表|柱状图|条形图|饼图|折线图|散点图|环形图|幻灯片|演示文稿|工作表)|(?:在|填入|写入|放到|放在)(?:第[一二三四五六七八九十百\d]+[列行]|[A-Z]{1,3}[1-9]\d*)(?:中|上|里)?(?:用|写|填|插入|设置|放)(?:入|上|个|一个)?公式/iu
export function inquiryOnly(request:WorkRequest) {
  if(headerRead(request.text)||request.local&&headerRead(request.local))return true
  if(valueCheck(request.text)||request.local&&valueCheck(request.local))return true
  if(deckCheck(request.text)||request.local&&deckCheck(request.local))return true
  const question = (s: string) => ['inquiry','value'].includes(tableRequest(s)?.kind ?? '')
  if (question(request.text) || request.local && question(request.local)) return true
  if(recentText(request.text,true)||request.local&&recentText(request.local,true))return true
  if (/[页栏列]|封面/u.test(request.text)) {
    const slide = slideRequest(request.text)
    if (slide?.kind === 'readPoint' || slide?.kind === 'fieldText' || slide?.kind === 'columnStyle') return true
  }
  if(rankWitness(request.text)||request.local&&rankWitness(request.local))return true
  if([request.text,request.local??''].some(t=>t.includes('改')&&tableRequest(t)?.kind==='history'))return true
  if(protectedTableRead(request.text)||request.local&&protectedTableRead(request.local))return true
  if(calculationQuestion(request.text)||request.local&&calculationQuestion(request.local))return true
  // A spoken topic has to be intact on both channels, with a clause
  // break on at least one or the explicit 呢 + 把/将 frame for
  // named records. The table resolver still requires exact
  // live headers and one bound writable cell. Keep all doubts read-only.
  if (request.binding?.mode==='spreadsheet') {
    const a=topicAssignment(request.text), b=request.local && topicAssignment(request.local)
    if (a || b) return !a || !b || (!a.pause && !b.pause && !('framed' in a && a.framed && 'framed' in b && b.framed)) ||
      !isDeepStrictEqual(a.plan,b.plan) ||
      !!request.readOnly || !!request.opening || !!request.following
  }
  // An addressed naming request may close with a separate 好吗.
  // Do not strip it from arbitrary questions or from a new literal title.
  // One reading must have a pause and both must contain the same suffix.
  if (request.binding?.mode==='spreadsheet' && /(?:改名叫|改名为|重命名为|更名为).{2,32}(?:好吗|可以吗)[？?。!！]?$/u.test(request.text)) {
    const a=tableRequest(request.text)
    if(a?.kind==='label'&&a.qualifier&&a.wording&&/(?:好吗|可以吗)$/u.test(a.wording)){
      return !!request.readOnly||!!request.opening||!!request.following||!request.local||
        ![request.text,request.local].some(t=>/[，,]\s*(?:好吗|可以吗)[？?。!！]?$/u.test(t))||
        !isDeepStrictEqual(a,tableRequest(request.local))
    }
  }
  // A separate spoken aside can introduce a complete header rename.
  // Require a pause before 把/将 in at least one reading. Strip it only
  // for the question check, never for the live name/boundary resolver.
  const titleAside=/^看(?:着|看|下|一下)?(?:这张?|这个)表格?([，,]?)(?=[把将])/u
  let renameAside=false
  if(request.binding?.mode==='spreadsheet' && request.local && titleAside.test(request.text) &&
     !request.readOnly && !request.opening && !request.following &&
     [request.text,request.local].some(t=>titleAside.exec(t)?.[1])){
    const a=tableRequest(request.text), b=tableRequest(request.local)
    if (request.text.startsWith('看着') && titleAside.test(request.local)) {
      const primary=a ?? courtesyTitle(request.text,b)
      const peer=b ?? courtesyTitle(request.local,a)
      renameAside=primary?.kind==='label' &&
        /^看着(?:这张?|这个)表格?[把将](?:[行列]名|表头)$/u.test(primary.prefix??'') &&
        !primary.qualifier && isDeepStrictEqual(primary,peer)
    } else renameAside=a?.kind==='label' && !!a.qualifier && isDeepStrictEqual(a,b)
  }
  // Keep inspection read-only unless both readings contain the same
  // explicit table preface, 把/将, two live coordinates, operation and
  // amount. A signed number alone cannot turn 看表 into a write.
  let preface = false
  if (request.binding?.mode === 'spreadsheet' && request.local &&
      /^(?:我看一下表格?|看(?:这张)?表格?)[，,]?[把将]/u.test(request.text) && !request.readOnly && !request.opening && !request.following) {
    const pair = signedAdjustment(request.text, request.local)
    const a = pair?.[0] ?? tableRequest(request.text)
    const b = pair?.[1] ?? tableRequest(request.local)
    // A scalar assignment after 看表格 additionally requires the
    // independent acoustic review bound to this workbook, never raw text.
    preface = !!request.reviewedRow && !!reviewedRow(request.local,request.text) ||
      a?.kind === 'numbers' && !!a.addressedDelta && isDeepStrictEqual(a,b)
  }
  const append=request.local?confirmsSeries(request.text,request.local):newSeries(request.text)
  return [request.text,request.local??request.text].some(text=>{
    let words=(controlWords(text)??text).replace(/\s+/gu,'')
    if (renameAside) words=words.replace(titleAside,'')
    if (preface) words=words.replace(/^(?:我看一下表格?|看(?:这张)?表格?)[，,]?(?=[把将])/u,'')
    // An explicit scalar question must stay read-only even when it is
    // outside the cell parser and a general planner proposes a write.
    if (request.binding?.mode === 'spreadsheet' &&
        /(?:改[成到为]|设(?:置)?[成为]|调到|换成|增加|减少|加上?|减去?|减掉|[+−-])[负零〇一二三四五六七八九十两百千点\d.]+[，,]?(?:[?？]|(?:是不是|对不对|行不行|好不好|(?:了|过|对|好|行|可以)?[吗呢])[?？。!！]?)$/u.test(words))
      return true
    // 看着表呢 describes the speaker only before a fully parsed
    // group or a single located assignment. 看表 remains inspection.
    if (request.binding?.mode === 'spreadsheet' && /^看着表格?呢/u.test(words)) {
      const plan=tableRequest(text)
      if (plan?.kind==='numbers' && (plan.groupAxis || plan.locationCue))
        words=words.replace(/^看着表格?呢[，,]?/u,'')
    }
    if(/只读|只查|只看|只要(?:结果|答案)|不要修改|^(?:请问|告诉我|我想知道|帮我看看)?(?:能不能|如何|怎么样?|为什么|可不可以|可否|是否)|(?:如何|怎么).{0,5}(?:画|做|生成|制作|插入|添加|创建|填入|写入)|(?:图|表|公式)[吗呢][？?。！!]*$/u.test(words))return true
    if(append)return false
    if(inspection.test(words)&&!change.test(words))return true
    if(artifact.test(words))return false
    // Only in a complete, addressed adjustment is the 算 inside
    // 预算/结算 part of a heading. A sign still needs a spoken peer.
    if (request.binding?.mode === 'spreadsheet' && addressedAccountingMetric(text))
      words = words.replace(/(?<=[预结])算/gu,'')
    return /^(?:先|再|接着)?(?:请你?|麻烦你?|帮我|帮忙|替我)*(?:看|查|分析|比较|对比|核对|检查|总结|概括|解释|读|告诉我)/u.test(words)||
      inquiry.test(words)&&!change.test(words)||!change.test(words)&&/算|统计|查|找|汇总|合计|排名|排序|sum|calculate/iu.test(words)&&
        !(/(?:调[到至]|改到|[提降补]到)[负零一二三四五六七八九十两百千点\d.-]/u.test(words)&&!/[?？吗呢]|查|找|(?:^|请|帮我|再|重新)算/u.test(words)&&tableRequest(words)?.kind==='numbers')
  })
}

export function modelObject(raw:string):Record<string,any> {
  if(!raw || raw.length>48000) throw Error('没有收到完整的操作方案')
  const body=raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu,'$1')
  let parsed
  try { parsed=JSON.parse(body) } catch { throw Error('操作方案不完整，未写入文档') }
  if(!parsed || Array.isArray(parsed) || typeof parsed!=='object') throw Error('操作方案无效')
  return parsed
}

// Only thrown before any editor acquisition. An uncertain save, switch or
// cancelled recognition must never be mistaken for a missed classification.
export class UnresolvedWorkScope extends Error {}

// An in-place assignment rejected before apply, with a verified unchanged
// revision. Distinguish from an uncertain receipt or a failed transition.
export class UnappliedField extends Error {}

// This is only raised for an unanswered read with no mutation. It
// cannot be used to authorise a relative edit after an uncertain save.
export class UnansweredRead extends Error {}
export function clearQuestion(request: WorkRequest) {
  const { text, local, binding, readOnly, opening, following, observed } = request
  if (!binding || !local || opening || following || observed?.office) return false
  // A typed inspection is read-only from admission onwards. It can miss
  // without making a later self-contained instruction a relative edit.
  if (readOnly && ![text,local].every(s => binding.mode==='presentation' ? deckCheck(s) :
      binding.mode==='spreadsheet' && gridInspection(s))) return false
  return [text, local].every(
    (s) =>
      !deniedWork(s) &&
      inquiryOnly({ text: s }) &&
      !/(?:改|换|添加|增加|减[去少掉]|设置|写|填|插入|删除|撤[回销]|如果|是否要|选中|选区|发[送给]|打开|切换)/u.test(s),
  )
}

// An unrelated, fully specified assignment after a miss still goes
// through normal classification, live target resolution and verification.
export function independentWork(request: WorkRequest, previous: WorkBinding | undefined, afterQuestion = false, fixedFields = false) {
  const { text, local, binding, observed } = request
  if (
    !binding ||
    !previous ||
    !sameBinding(binding, previous) ||
    !local ||
    request.readOnly ||
    request.opening ||
    request.following ||
    (observed && (observed.office || !sameBinding(binding, observed.binding))) ||
    deniedWork(text) ||
    deniedWork(local) ||
    inquiryOnly(request)
  )
    return false
  const [first, other] = binding.mode === 'presentation' ? noteAddresses(text, local) : ([text, local] as const)
  if (
    [first, other].some((s) =>
      /如果|要是|接着|然后|再|继续|刚|那|这|之前|先前|上次|上一步|前一|指定|选[区中]|所选|上一|下一|同[一上样]|照着|按照|原[来先]|剩下|上面|下面|它|其[他余]|也|还是|成功|完成|失败|撤|相同|前面|一起|都|等|保留|除了|另外|类似|一样|换回|改回|以此|对应|另一个|刚说|新[的建]/u.test(
        s,
      ),
    )
  )
    return false
  if (binding.mode === 'spreadsheet') {
    const primary = tableRequest(text),
      secondary = tableRequest(local)
    // A failed question didn't change the matrix. Keep a subsequent
    // fully addressed delta eligible only if every argument agrees.
    const plan = primary ?? (afterQuestion && possessiveWitness(text, secondary))
    const other = secondary ?? (afterQuestion && possessiveWitness(local, primary))
    if (!plan || plan.kind !== 'numbers' || plan.protect !== undefined || !isDeepStrictEqual(plan, other)) return false
    if (!afterQuestion && (plan.changes.length !== 1 || plan.changes[0]!.op !== 'set')) return false
    return (
      plan.changes.length > 0 &&
      plan.changes.every((change) => !change.limit && /^[\p{L}\d]{2,18}的[\p{L}\d]{2,18}$/u.test(change.target))
    )
  }
  if (binding.mode !== 'presentation') return false
  const a = explicitPages(first),
    b = explicitPages(other)
  if (
    a.length !== 1 ||
    a[0]! <= 0 ||
    !isDeepStrictEqual(a, b) ||
    ![first, other].every(
      (s) => /第[一二两三四五六七八九十\d]+页/u.test(s) || ((afterQuestion || fixedFields) && /封面|首页/u.test(s)),
    )
  )
    return false
  if (afterQuestion || fixedFields) {
    const style = pairedAdjustment(text,local)
    if (style && !style.replacement && !style.source && !style.count && !style.format.relative &&
        Object.keys(style.format).length > 0) return true
    // The edit before this request was not applied. Permit only a
    // separately supplied literal on the newly specified absolute page.
    const left = noteCopy(first),
      right = noteCopy(other)
    if (left !== undefined || right !== undefined) {
      const key = (s: string) => s.normalize('NFKC').replace(/[，,。.!！\s]/gu, '')
      return !!left && !!right && key(left) === key(right)
    }
    if (parallelAssignments(text, local)) return true
  }
  const point = slideRequest(text)
  if (point)
    return (
      point.kind === 'point' &&
      !point.rewrite &&
      (point.index > 0 || ((afterQuestion || fixedFields) && point.index < 0)) &&
      !point.protect &&
      sameSection(point, slideRequest(local))
    )
  const copy = pairedCopy(text, local)
  return !!copy && !copy.implicitColumns && !copy.pairedColumns && copy.words === copy.other
}
