import { choiceSequence, disputedTabSearch, publicTabPair, retryChoiceHint } from './choice-sequence'
import { listCorrection, correctionApplies } from './list-correction'
import { publicPageName } from '../../shared/spoken-navigation'
import type { LiveScene } from '../../shared/command-live'
import { usageAnswer, usageQuestion } from './interface-usage'
import { assertTaskEdits, batchWitness, listBatch, needsTaskLookup, needsCategoryLookup, unresolvedListTail, assertSearchLiteral, assertRetainedQuery } from './interface-batch'
import { confirmPanel, panelPhrase } from './interface-panel'
import { inspectInventoryReading,inventoryReading,toolPredicate } from './interface-inventory'
import { scopedListReading, readCategory } from './interface-scope'
import { fixedSidebars, sidebarTarget, layoutSuggestion, observed } from './interface-series'
import { isolatedOrder, layoutReview } from './interface-shell'
import { sameBinding } from './workspace-intent'
import { onlineFilePort } from './online-files'
import { inspectHiddenName,recordDetails,recordHint,wantsRecordControl } from './scene-records'
import { ListInspection } from './interface-slice'
import { analysisCandidate, analyzeList, descriptiveRead, resolveDescription, statisticQuestion } from './interface-analysis'
import { listReceipt, countAllTasks, taskNameScope } from './interface-list-receipt'
import { resolveControl, controlCandidate, assertDirectoryTarget } from './interface-controls'
import { countedViewSearch } from './interface-query'
import { asksCapabilities, describeCapabilities } from './interface-catalog'
import { asksPosition, positionedNames, readRowAttributes } from './interface-rows'
import { BoardControls } from './interface-board'
import { taskGroups, groupLabels, switchGroups } from './interface-facets'
import {ResultContext,uncertainScope,noDependency} from './result-context'
import { groundQuery, confirmedSearch, requireSearchWord, repeatedFilterQuery } from './scene-query'
import { interfaceFacts, interfaceFields, type InterfaceChange, type InterfaceFact, type InterfaceProbe, type InterfaceSnapshot } from '../../shared/command-interface'
import { clearInCurrentGroup, corroborateQuery, interfaceLabels, protectedInterfaceRead, viewDirective } from './interface-speech'
import { activateControl, controlIntent, railDestination, streamChoicePrefix } from './interface-activation'
import { fixedCategory, fixedTaskFilters } from './choice-confirmation'
import { fixedSearchReset, visibleListSwitch } from './interface-form'
import type { GuideSlot } from '../../shared/command-guide'
import { applyPointedChoice } from './interface-point'
import { guideIntent, guideReference } from './guide-intent'
import { LiteralQuestion } from './literal-question'
import { canvasIntent } from './canvas-intent'
import { draftGuide,showGuide } from './interface-guide'
import { checkListReset, factsFor, interfacePlan, interfaceVeto, rejectedSelection, previousShellFields, type InterfacePlan, type InterfaceNavigation, type ViewNavigation, type InterfaceStep } from './interface-intent'

import {inspectListNames} from './inspect-names'
import { fileQuestion } from './interface-file-fields'
import { boxDictation, checkedSearch, disputedBoxSearch, disputedListSearch, disputedSearchVerb, listSearchReading } from './interface-search'
import { nativeCandidate, runNativeView, type InterfaceCommand, type ViewPort, type LibraryHistory } from './interface-native'
import { appearanceRequest,watchLayout,preserveSnapshot } from './scene-properties'
export type { InterfaceCommand } from './interface-native'
import { classify, selectOption, spokenOption, sameSpokenViewCommand, type Interpret } from './interface-choice'
type Navigate = (target:InterfaceNavigation, signal:AbortSignal)=>Promise<void>

const unknown='没找到对应的客户端控件，请说一下页面或想查看的内容'
const rejected='两次识别的操作或目标不同，请重新指定'
const blocked='当前界面已变化或控件不可用，请重新指定'
const modals=new Set(['dialog','settings','explore','session-search'])
// The renderer reports the active tab or surface. The capability host
// uses the corresponding document mode. Keep every other mismatch closed.
function matchesOrigin(mode: string, surface: string) {
  return mode === surface || (mode === 'conversation' && surface === 'chat') ||
    (mode === 'image' && surface === 'image-factory')
}
function ready(view:InterfaceSnapshot,step:InterfaceStep){
  if('go' in step)return !modals.has(view.surface)
  const fields=view.fields[step.field]
  return !!fields&&(step.field==='search'||fields.includes(step.value))
}
function destination(go:ViewNavigation){
  if(typeof go==='string')return go==='plugin'?'integrations':go
}

function fieldScope(view:InterfaceSnapshot,steps:InterfaceStep[]){
  if(steps.length>4)throw Error('请分开操作不同的页面')
  const first=steps[0]
  const target=first&&'go'in first?destination(first.go):undefined
  for(const step of steps){
    if(steps.length>1&&view.shell&&'go'in step&&typeof step.go!=='string'&&step.go.kind==='panel'&&
        observed(view,step.go)===undefined)throw Error(blocked)
    if(target&&'field'in step){
      const available=target==='scheduled'?['status','type','search']:target==='integrations'?['category','search']:['library','search']
      if(!available.includes(step.field))throw Error(unknown)
    }else if(!ready(view,step))throw Error(unknown)
  }
}

// Apply a read lens locally. Counting paused tasks must not select the
// paused tab, and asking for their names must not include other rows.
function readSubset(view:InterfaceSnapshot,text:string,requested:InterfaceFact[],afterChange=false,remember?:(key:string)=>void,matched?:string){
  if(!view.groups||!requested.some(f=>f==='names'||f==='count'||f==='breakdown'))return
  const groups=view.groups
  const keys:string[]=[]
  if(matched)keys.push(matched)
  else if(view.surface==='scheduled')keys.push(...taskGroups(text))
  else if(view.surface==='integrations'){
    keys.push(...switchGroups(text))
  }
  if(!keys.length){
    const named=groups.results&&requested.includes('names')&&positionedNames(text,groups.results)
    if(named)return [!afterChange&&requested.includes('count')&&view.facts.count,named].filter(Boolean).join('。')
    return
  }
  if(keys.some(key=>!groups[key]))return
  const context=(view.surface==='integrations' && view.selected?.category!=='plugins' && text.includes('插件')) ||
    /(?:当前|刚才|之前|现在)(?:列表|显示|看到|筛选|条件|范围)|(?:当前|这|那)(?:个|一)?(?:分类|栏目|标签页|结果)|(?:搜|筛)出来的(?:结果|项目)/u.test(text)
  const prefix=afterChange?'':(context&&view.facts.filters?view.facts.filters+'。':'')+
    (/总数|一共|总共|合计|总量/u.test(text)&&view.facts.count?view.facts.count+'。':'')
  if(keys.length===1&&!asksPosition(text))remember?.(keys[0]!)
  return prefix+keys.map(key=>{
    const {count,names}=groups[key]!
    const unit=view.surface==='scheduled'?' 条':' 项'
    const heading=key.split('.').map(k=>groupLabels[k]).join('')+' '+count+unit
    const named=requested.includes('names')&&positionedNames(text,groups[key]!)
    if(named)return heading+'，'+named
    const suffix=names.length<count?'，前 '+names.length+' 项为':'，分别为'
    return heading+(requested.includes('names')&&names.length?suffix+names.join('、'):'')
  }).join('。')
}

function reply(view:InterfaceSnapshot,requested:InterfaceFact[]){
  const facts=new Set(requested)
  if(facts.has('names')&&!view.facts.names)facts.add('count')
  const answers=[...facts].map(f=>view.facts[f]).filter(Boolean)
  if(!answers.length)throw Error('当前界面没有显示'+[...facts].map(f=>interfaceFacts[f]).join('和'))
  return answers.join('。')
}

function details(step:InterfaceStep):InterfaceFact[]{
  if(!('go'in step))return step.field==='search'?['search','count']:['filters','count']
  const go=step.go
  if(typeof go==='string')return ['page']
  return [go.kind==='panel'?go.panel:go.kind]
}

// The model maps unfamiliar language to *available fact IDs* only. No DOM,
// document, search terms, result labels or generated answer leaves this
// channel. It has no permission to synthesize a write or invoke another tool.
// A pause may split “I want to see the main view” from the next
// command. A destination alone has no field for the read planner to
// resolve. Keep actual questions and requests for page details intact.
const barePageGoal=new RegExp('^(?:(?:我|咱们?)?(?:现在|就|还)?(?:想要?|要)(?:看[看到]?|看一下))?'+
  '(?:(?:主|当前|这个|本)(?:界面|页面)|'+publicPageName+'(?:界面|页面)?)[吧呀啊]?[。.!！]?$','u')
async function resolveFacts(text:string,view:InterfaceSnapshot,interpret:Interpret|undefined,signal:AbortSignal){
  if(!interpret||!/[?？]|哪|看|几|什么|啥|读|念|查|列|数|报|问|确认|告诉|吗|了解|知道|剩/u.test(text))return []
  if(barePageGoal.test(text.replace(/ /gu,'')))return []
  const ids=(Object.keys(view.facts) as InterfaceFact[]).filter(id=>id!=='names'||/名字|名称|叫|哪些|哪几|列出|念|读/u.test(text))
  const options=ids.map(id=>({id,meaning:interfaceFacts[id]}))
  if(!options.length)return []
  const prompt='你只负责理解奥德赛客户端内的只读问题。把说话人的意思对应到当前可查的字段，选择能回答问题的最少字段。'+
    '用户要执行动作、表达不清、谈论他人或当前页没有答案时返回 []。仅输出 JSON 字符串数组，不能回答问题、编造值、生成指令或调用工具。'+
    JSON.stringify({page:view.surface,options,utterance:text})
  const result=await classify(interpret,prompt,signal)
  if(Array.isArray(result)&&result.length<=5&&result.every(id=>typeof id==='string'&&ids.includes(id as InterfaceFact)))return result as InterfaceFact[]
  return []
}

export class ClientInterface {
  private readonly board:BoardControls
  private readonly list=new ListInspection()
  private readonly results=new ResultContext()
  private retained?:ReturnType<typeof confirmedSearch>
  private readonly library:LibraryHistory={}
  constructor(private probe:InterfaceProbe,private navigate:Navigate,private current:()=>boolean,private interpret?:Interpret,private port?:ViewPort,private live?:LiveScene){this.board=new BoardControls(interpret)}

  // A single cloud reading can navigate and filter public Odyssey
  // controls. Give it a separate dialogue, without a model interpreter,
  // document editing, a free-form target or access to the desktop runner.
  onlineControls() {
    let ticket:{token:string;signal:AbortSignal}|undefined
    const reject=()=>{throw Error('在线单句仅支持打开客户端页面、切换侧栏和筛选列表')}
    const port=this.port&&onlineFilePort(this.port,this.current)
    const safe=(name:string)=>/^(?:category|library|status|type)\.|^(?:home|knowledge|scheduled|plugin|note|spreadsheet|presentation|research|image-factory|messaging|left|right|bottom)$/u.test(name)
    return new ClientInterface(async (request,signal)=>{
      ticket=undefined
      const lookup=request.resolveControl
      if (request.appearance||request.requirePoint||request.reference||request.indicate||
          lookup&&(!('names' in lookup)||lookup.names.length!==1||!safe(lookup.names[0]!)))return reject()
      const view=await this.probe(request,signal)
      if(lookup&&'names'in lookup&&!signal.aborted&&view.token&&view.matches?.length===1&&view.matches[0]?.name===lookup.names[0])
        ticket={token:view.token,signal}
      return view
    },async(target,signal)=>{
      const token=ticket
      ticket=undefined
      if(typeof target==='string' ? !['scheduled','plugin','knowledge'].includes(target)
        :target.kind==='visible'?(!token||target.token!==token.token||signal!==token.signal)
        :!['panel','tab','knowledge','plugin'].includes(target.kind))return reject()
      signal.throwIfAborted()
      return this.navigate(target,signal)
    },this.current,undefined,port,this.live)
  }

  private indicated?:GuideSlot
  private question?:LiteralQuestion
  private layout?:{
    binding:InterfaceCommand['binding']
    surface:InterfaceSnapshot['surface']
    expires:number
    expected:Parameters<typeof observed>[1][]
  }
  hasVisiblePage(name:string) {
    return this.current() && this.live?.targets?.filter(t=>t.name===name&&t.area==='rail').length===1
  }
  unconfirmedList(text:string,binding?:InterfaceCommand['binding']){
    this.results.lost({text,binding})
  }
  clearChoice(retainBoard=false){
    if(!retainBoard)this.indicated=undefined
    if(!retainBoard)this.results.clear()
    this.retained=undefined
    this.question=undefined
    this.layout=undefined
    if(!retainBoard)this.board.forgetTarget()
  }
  acceptsChoice(text:string){
    if(this.layout&&layoutReview(text)&&this.layout.expires>Date.now())return true
    if(!this.question)return false
    if(!this.question.applies(this.port?.current())){
      this.clearChoice()
      return false
    }
    return LiteralQuestion.index(text)!==undefined || this.question.depends(text)
  }
  // A scene token alone never authorizes an action. A later selection
  // must match exactly one live control on this same version.
  listScene(){
    if(this.live?.targets?.length&&this.current())return this.live.listControlsSequence ?? this.live.sequence
  }
  canStreamChoice(text: string, followup = false) {
    const targets = this.live?.targets
    if (!targets?.length || !this.port ||
        !/点|按下|选|状态|类型|下拉|去|到|进|前往|回|调出|打开|展开|折叠|收起|隐藏|显示/u.test(text)) return false
    const mode = this.port.current()?.mode
    return !!mode && this.current() && streamChoicePrefix(text,mode,targets,followup)
  }
  // A colloquial selection can use the local pair only when there is
  // exactly one matching tab or built-in shortcut in the requested area.
  // A page pulse (even a transition away and back) expires the reading.
  visibleChoice(text: string) {
    const scene = this.live
    const mode = this.port?.current()?.mode
    const field = mode === 'scheduled' ? 'status' : mode === 'knowledge' ? 'library' :
      mode === 'integrations' ? 'category' : undefined
    if (!scene?.targets?.length || !mode || !this.current()) return
    const single=sidebarTarget(text)
    if(single){
      const buttons=scene.targets.filter(t=>t.name===single.panel)
      return buttons.length===1&&buttons[0]!.area===(single.panel==='left'?'rail':'right')?scene.sequence:undefined
    }
    if (fixedSidebars(text)) {
      const left = scene.targets.filter(t => t.name === 'left')
      const right = scene.targets.filter(t => t.name === 'right')
      return left.length === 1 && left[0]!.area === 'rail' && right.length === 1 && right[0]!.area === 'right'
        ? scene.sequence : undefined
    }
    const rail = railDestination(text) ?? publicTabPair(text)?.go
    if (rail) return scene.targets.filter(t => t.area === 'rail' && t.name === rail).length === 1 ?
      scene.sequence : undefined
    if (!field) return
    if (fixedSearchReset(text, mode) || (mode!=='knowledge' && (boxDictation(text) || listSearchReading(text))))
      return scene.targets.filter(t => t.area === 'center' && t.name === 'query').length === 1 ? scene.sequence : undefined
    const option = visibleListSwitch(text,mode) ?? (mode === 'integrations' && fixedCategory(text))
    if (option) return scene.targets.filter(t=>t.area==='center' && t.name===option).length===1 ? scene.sequence : undefined
    if (mode === 'scheduled' && fixedTaskFilters(text) &&
        (!text.includes('下拉') || scene.targets.filter(t => t.area === 'center' && t.name === 'type').length === 1) &&
        scene.targets.filter(t => t.area === 'center' && t.name === 'status.all').length === 1) return scene.sequence
    const choice = controlIntent(text)
    if (!choice || !('names' in choice) || choice.names.length !== 1 || (choice.area && choice.area !== 'center')) return
    const name = choice.names[0]!
    if (!name.startsWith(field + '.') || scene.targets.filter(t => t.name === name && t.area === 'center').length !== 1) return
    return scene.sequence
  }
  anticipate(text:string){
    return draftGuide(text,this.live?.targets??[])
  }
  async run(request:InterfaceCommand,signal:AbortSignal,progress:(label:string)=>void){
    if(request.binding?.mode!=='research')this.board.leave()
    if(request.binding?.mode!=='knowledge'||!fileQuestion(request.text)?.previous)this.library.reference=undefined
    const question=this.question
    const previous=this.indicated
    this.indicated=undefined
    this.question=undefined
    if(!layoutReview(request.text))this.layout=undefined
    try {
      if(question&&(LiteralQuestion.index(request.text)!==undefined||
        request.local&&LiteralQuestion.index(request.local)!==undefined))request=question.bind(request)
      else if(question?.applies(request.binding)&&(question.depends(request.text)||request.local&&question.depends(request.local)))throw question
      checkListReset(request.text)
      if(request.local)checkListReset(request.local)
      request=this.results.prepare(request)
      const reply=await this.execute(request,signal,progress,previous)
      if(request.unconfirmedList)return uncertainScope+reply
      return request.confirmed?.field==='list.query'?'已按所选的「'+request.confirmed.term+'」搜索。'+reply:reply
    } catch(error) {
      // A rejected utterance can fail before the board bridge is acquired.
      // Never let a later "the card I just edited" bind to an earlier edit.
      // Explicit old values and names can be revalidated against the
      // entire edit chain. A failed observation does not invalidate
      // those receipts by itself.
      if(error instanceof LiteralQuestion&&!signal.aborted&&this.current()&&error.applies(this.port?.current()))this.question=error
      if(!signal.aborted&&this.current()&&!(error instanceof LiteralQuestion))this.results.lost(request)
      this.layout=undefined
      this.retained=undefined
      this.board.forgetTarget()
      this.library.reference=undefined
      this.list.forget()
      throw error
    }
  }
  private async execute(request:InterfaceCommand,signal:AbortSignal,progress:(label:string)=>void,previous?:GuideSlot){
    // Only the controller can corroborate a replacement on two visible
    // controls. Never let its unverified text reach a single-field match.
    if(rejectedSelection(request.text)||request.local&&rejectedSelection(request.local))
      throw Error('未确认改口后的选项，已保留原选择')
    const correction = listCorrection(request.text)
    const witness = request.local ? listCorrection(request.local) : undefined
    if (correction || witness) {
      // Never trust a detached tail or a different rejected option in
      // another reading. A repaired search is still an ordinary list
      // change, with the same query, focus, scope and receipt checks.
      if (
        !correction ||
        !correctionApplies(correction, request.binding?.mode) ||
        request.confirmed ||
        (request.local &&
          (witness?.original !== correction.original ||
            witness.text !== correction.text ||
            witness.surface !== correction.surface))
      )
        throw Error('两次听到的改口不一致，请只说最后要查的内容')
      request = {
        ...request,
        text: correction.text,
        local: witness?.text,
        readOnly: request.readOnly || correction.kind === 'count',
      }
    }
    const {text,local}=request
    const inspection=this.list.begin(request)
    const check=()=>{
      signal.throwIfAborted()
      if(!this.current())throw Error('当前窗口已切换，已停止客户端操作')
    }
    check()
    if (controlIntent(text) || (local && controlIntent(local))) {
      progress('正在核对目标控件')
      const target=controlIntent(text)
      const bound=target&&'names' in target&&target.names.length===1&&
        /^(?:library|status|category)\./u.test(target.names[0]!)&&request.binding&&this.port
      const guard=bound?()=>{
        check()
        if(!sameBinding(request.binding,bound.current()))throw Error(blocked)
      }:check
      guard()
      let applied=false
      const result=await activateControl(request, previous, this.probe, async(target,abort)=>{
        await this.navigate(target,abort)
        applied=true
      }, signal, guard)
      // Only a single acknowledged filter activation can release the
      // earlier scope. Merely listing several matching controls cannot.
      if(bound && request.voiceFinal && !request.local && applied)this.results.clear()
      return result
    }
    if (
      wantsRecordControl(text) &&
      (!request.binding || ['scheduled', 'integrations'].includes(request.binding.mode)) &&
      !guideReference(text) &&
      (!local || !guideReference(local))
    ) {
      const page = await this.probe({}, signal)
      check()
      if (!request.binding || request.binding.mode === page.surface) {
        const row = recordHint(page, text, local)
        if (row) {
          const { index, operation } = row.hint
          const detail = '第 ' + (index + 1) + ' 项「' + row.name + '」，' + row.details
          if (!row.available) throw Error(detail + '，当前无需或无法这样切换，未作修改')
          const receipt = await this.probe({ token: page.token, indicateRow: row.hint }, signal)
          check()
          if (
            receipt.surface !== page.surface ||
            receipt.indicatedRow?.index !== index ||
            receipt.indicatedRow.operation !== operation
          )
            throw Error('当前开关不可见或已变化，未执行操作')
          const name = { pause: '暂停', resume: '继续', on: '启用', off: '停用' }[operation]
          const answer = detail + '。已标出「' + name + '」按钮，需要你点击确认'
          if (!row.guide) throw Error(answer + '，尚未执行')
          return answer
        }
      }
    }
    const guide = guideIntent(text)
    if (guide || (local && guideIntent(local))) {
      const corroborated=local?guideIntent(local):guide
      if (!guide || !corroborated || (guide==='inventory')!==(corroborated==='inventory')) throw Error('未能确认指路要求，没有动界面')
      progress('正在定位可见控件')
      const kind=guideReference(text)
      if(kind==='ambiguous'||kind!==guideReference(local??text)||kind&&guide==='inventory')throw Error('请说明是鼠标指着的，还是刚才标出的控件')
      const view = await this.probe({ readTargets: true,...(kind?{reference:{kind,heardAt:request.heardAt}}:{}) }, signal)
      check()
      return showGuide(guide, text, local, request.preview, view, this.probe, this.interpret, signal, check,
        slot => { this.indicated = slot })
    }
    if (guideReference(text) || (local && guideReference(local))) {
      progress('正在重新核对指向的控件和选项')
      return applyPointedChoice(request, this.probe, signal, check)
    }
    if (request.binding?.mode === 'research' && (canvasIntent(text) || (local && canvasIntent(local)))) {
      if (!this.port || !canvasIntent(text) || (local && !canvasIntent(local)))
        throw Error('没有确认同一组卡片和操作，未改动画布')
      progress('正在核对画布、选区与参照卡片')
      const view = await this.probe({}, signal)
      check()
      const response = await runNativeView(this.port, request, view, signal, this.board, this.library)
      check()
      return response
    }
    if(interfaceVeto(text)||local&&interfaceVeto(local))throw Error('未确认客户端操作，已跳过')
    if (!request.readOnly && !inspection && !request.confirmed) {
      const hint = retryChoiceHint(text,local)
      if (hint) throw Error(hint)
    }
    const sequence=choiceSequence(text,local)
    if(sequence){
      if(request.readOnly || inspection || (request.confirmed && request.confirmed.field!=='list.query'))
        throw Error(rejected)
      progress('正在核对页面和筛选条件')
      const selection=request.confirmed?.field==='list.query'?request.confirmed:undefined
      let initial=await this.probe(selection?{token:selection.revision}:{},signal)
      check()
      if(!initial.token || initial.busy || modals.has(initial.surface) || (request.binding && !matchesOrigin(request.binding.mode,initial.surface)))throw Error(blocked)
      if(this.port && !sameBinding(request.binding,this.port.current()))throw Error(blocked)
      const {go,change,alternative,report}=sequence
      let query=sequence.query
      const surface=go?destination(go):change.field==='category'?'integrations':change.field==='library'?'knowledge':'scheduled'
      if(!go && initial.surface!==surface)throw Error(blocked)
      // Disputed literals stay on the original page. Revalidate its token
      // before executing either option, never choose by pronunciation.
      if(alternative){
        if(!query || !local || !request.binding || !this.port)throw Error(rejected)
        if (selection) {
          if(selection.term!==query && selection.term!==alternative)throw Error(rejected)
          query=selection.term
        } else {
          const {searchWitness,searchScene}=request
          const terms=searchWitness && searchScene!==undefined && disputedTabSearch(local,text)
          if (!terms || terms.device!==alternative || terms.hosted!==query ||
              (searchWitness!==query && searchWitness!==alternative) || this.visibleChoice(terms.control)!==searchScene)
            throw new LiteralQuestion(request.binding,{field:'list.query',revision:initial.token},
              [text,local],[query,alternative])
          query=searchWitness
        }
      }
      // Knowledge search is available only in the mounted file list.
      // Do not change sections to discover whether an input exists.
      const files = !go && change.field==='library'
      if(files && (change.value!=='files' || initial.selected?.library!=='files' || !query))throw Error(blocked)
      const batch:InterfaceChange[]=files?[]:[change]
      if(query!==undefined)batch.push({field:'search',value:query})
      if (selection?.arrived && (surface!==initial.surface || alternative || !go)) throw Error(blocked)
      const steps:InterfaceStep[]=go&&!selection?.arrived&&(surface!==initial.surface||sequence.rail)?[{go},...batch]:batch
      fieldScope(initial,steps)
      // Both recognizers can agree on a homophone of a visible name.
      // Keep the proposed spelling separate from the utterance and
      // ask before changing even the first filter on the bound page.
      if (!alternative && query && steps===batch && !files && request.binding && this.port) {
        initial=await groundQuery(request,batch,initial,this.probe,signal,check,'literal')
        check()
        if (!sameBinding(request.binding,this.port.current())) throw Error(blocked)
      } else if (!alternative && selection) throw Error(rejected)
      this.retained=undefined
      const checkArrival=!!(steps!==batch && query && !alternative && request.binding && this.port)
      const {view,completed}=await this.applySteps(initial,request,steps,report?[report]:[],signal,check,{batch,sequence:true,rail:sequence.rail,checkArrival})
      if(view.surface!==surface || view.busy)throw Error(blocked)
      if(report && (!view.facts.count || (report==='names' && !view.facts.names && view.groups?.results?.count!==0)))
        throw Error('筛选已执行，尚未确认列表结果')
      const binding=this.port?.current()??request.binding
      if(!binding||binding.mode===surface)this.list.remember({...request,binding},view)
      return reply(view,[...completed,...(report?[report]:[])])
    }
    progress('正在核对当前页面')
    const category=inventoryReading(text)?undefined:readCategory(text,local)
    const locked=request.confirmed?.field==='list.query'?request.confirmed.revision:inspection?.prior?.token
    let view=await this.probe(locked?{token:locked}:category?{readCategory:category}:{},signal)
    check()
    if(correction && (view.busy||view.surface!==request.binding?.mode||!correctionApplies(correction,view.surface)||
      (correction.kind==='term'&&!view.fields.search)))throw Error(blocked)
    const program=watchLayout(text,local,view)
    const scheme = appearanceRequest(text)
    const peer = local ? appearanceRequest(local) : scheme
    if (scheme || peer) {
      if (request.readOnly || !scheme || !peer || JSON.stringify(scheme)!==JSON.stringify(peer))
        throw Error(rejected)
      if (!view.appearance || modals.has(view.surface) || view.busy || (scheme.from && scheme.from !== view.appearance))
        throw Error(blocked)
      const guard = preserveSnapshot(view,scheme.locked)
      const receipt = await this.probe(
        { token: view.token, ...(view.appearance !== scheme.to && { appearance: scheme.to }) },
        signal,
      )
      check()
      if (receipt.surface !== view.surface || receipt.appearance !== scheme.to) throw Error('没有确认客户端主题已切换')
      guard?.(receipt)
      return reply(receipt, ['theme'])
    }
    const ask = usageQuestion(text)
    const secondary = local ? usageQuestion(local) : ask
    if (ask || secondary) {
      if (
        !ask ||
        !secondary ||
        ask.visibleOnly !== secondary.visibleOnly ||
        ask.open !== secondary.open ||
        ask.fiveHour !== secondary.fiveHour ||
        ask.week !== secondary.week ||
        ask.reset !== secondary.reset ||
        (request.readOnly && ask.open && !view.usageVisible)
      )
        throw Error(rejected)
      return usageAnswer(ask, view, this.probe, this.navigate, signal, check,this.live)
    }
    assertDirectoryTarget(view,text)
    if(local)assertDirectoryTarget(view,local)
    if (layoutReview(text) || (local && layoutReview(local))) {
      const receipt = this.layout
      if (
        !layoutReview(text) ||
        (local && !layoutReview(local)) ||
        !receipt ||
        receipt.expires <= Date.now() ||
        receipt.surface !== view.surface ||
        !sameBinding(receipt.binding, request.binding)
      ) {
        throw Error('没有可核对的上一步布局，请直接问现在的面板状态')
      }
      const facts = receipt.expected.flatMap((go) => details({ go }))
      const readings = receipt.expected.map((target) => observed(view, target))
      if (readings.includes(undefined)) throw Error('部分面板状态不可见，无法核实刚才的操作')
      return (readings.includes(false) ? '和上一步要求不一致。' : '已核对，符合上一步要求。') + reply(view, facts)
    }
    const past=previousShellFields(text)
    const priorLocal=local?previousShellFields(local):undefined
    if(past||priorLocal){
      if(past&&priorLocal&&past.join()!==priorLocal.join())throw Error(rejected)
      return reply(view,past??priorLocal!)
    }
    if (!request.binding || request.binding.mode === view.surface) {
      const inventory = inspectInventoryReading(view, text, local, this.probe, signal)
      if (inventory) {
        const answer = await inventory
        check()
        return answer
      }
    }
    if (view.surface === 'integrations' && (toolPredicate(text) || (local && toolPredicate(local))))
      throw Error('没有听清名称和查询条件，已保留当前搜索')
    const reading = inspectListNames(request, view, this.probe, signal, check)
    if (reading) {
      const named=await reading
      if (named.applied) {
        this.results.clear()
        this.list.remember(request,named.receipt,'results')
      }
      return named.message
    }
    // Both original commands must independently resolve to this field.
    // The winning term still goes through query checks and readback.
    const agreedBox=request.searchWitness && local && (boxDictation(local)||disputedSearchVerb(local,text))
      ? this.witnessedBox(request,view,local,request.searchWitness) : undefined
    const spokenLookup=request.voiceFinal===true && !local && request.binding?.mode===view.surface
    const plan=agreedBox ?? listBatch(text, local, view, spokenLookup)
    if (this.retained) {
      if (!this.retained.matches(request, view)) this.retained = undefined
      else if (plan?.expectedQuery) plan.expectedQuery = this.retained.expected(request, plan.expectedQuery)
    }
    const batch=plan?.steps
    if(batch)view=await groundQuery(request,batch,view,this.probe,signal,check)
    const verify=batch&&batchWitness(batch,view)
    if (!batch && !inspection && (!request.binding || request.binding.mode === view.surface)) {
      const named=inspectHiddenName(view,text,local,this.probe,signal)
      if(named){
        const answer=await named
        check()
        return answer
      }
      const details = recordDetails(view, text, local)
      if (details) {
        this.list.rememberPositions(request, view, details.positions)
        return details.answer
      }
    }
    const scoped=!batch&&!inspection&&['scheduled','integrations'].includes(view.surface)&&
      !controlCandidate(text,view.surface)&&scopedListReading(view,text,local)
    if(typeof scoped==='string')return scoped
    if(scoped){
      const {projection,prefix,text:body,witness}=scoped
      if (statisticQuestion(body) && /占|百分|比率|比例|相差|差距|更多|更少|多几|少几/u.test(body)) {
        // A named tab has its own complete, already loaded aggregate.
        // Never combine its numerator with the active filtered list.
        const result = await analyzeList(body, projection, witness, undefined, signal, '该分类')
        if (!result) throw Error('无法确认要统计的分类和范围')
        check()
        await this.probe({ token: view.token }, signal)
        check()
        return prefix + result
      }
      const attrs=readRowAttributes(projection,body,witness)
      if(attrs)return prefix+attrs
      const fields=factsFor(body,projection).filter(f=>f==='names'||f==='count'||f==='breakdown')
      const identify=/(?:启用|开启|开着|关着|停用|禁用)的(?:条目|工具|那个)?(?:是|有)?哪[个项条]/u.test(body)
      if((identify||/念|读|名称|名字|叫什么|哪些|哪几/u.test(body))&&!fields.includes('names'))fields.push('names')
      const summary=identify||/几个|几项|多少|各有|一共|总数|分别|各自|都[是有]|有啥|有什么|哪些|哪几|启用情况/u.test(body)
      if((!summary&&/启用|状态|开着|开没|关着|开关|关闭/u.test(body))||!fields.length)
        throw Error('请指定要核对的分类条目或序号')
      const selected=readSubset(projection,body,fields)
      if(selected&&fields.includes('names')&&projection.groups!.results!.count>6)
        throw Error('该分类超过六项，请切换分类后核对分组名称')
      return prefix+(selected??reply(projection,fields))
    }
    if(!batch&&inspection&&['scheduled','integrations'].includes(view.surface)){
      const answer=await this.list.read(inspection,view,()=>this.probe({token:view.token},signal),this.interpret,signal)
      check()
      return answer
    }
    if(asksCapabilities(text)||local&&asksCapabilities(local)){
      const guide=await describeCapabilities(view,request,this.port,signal)
      check()
      await this.probe({token:view.token},signal)
      check()
      return guide
    }
    if(this.port&&request.binding&&nativeCandidate(text,request.binding.mode)){
      this.library.applied=undefined
      const response=await runNativeView(this.port,request,view,signal,this.board,this.library)
      check()
      if(this.library.applied)this.results.clear()
      return response
    }
    const remember=(key:string)=>this.list.remember(request,view,key)
    const readTaskGroup = taskNameScope(view, text, local)
    if (readTaskGroup) {
      view = await this.probe({ token: view.token, readTaskGroup }, signal)
      check()
      if (view.surface !== 'scheduled' || view.taskPreview?.key !== readTaskGroup)
        throw Error('任务列表已变化，请重新核对')
    }
    const totals=countAllTasks(view,text,local)
    if(totals)return totals
    const readOnly = request.readOnly || protectedInterfaceRead(text) || (local && protectedInterfaceRead(local))
    if (batch && readOnly) throw Error('未确认完整条件，未修改列表')
    const scopedTerms = batch ?? (readOnly
      ? undefined
      : checkedSearch(text, local, view, (a, b) => corroborateQuery(a, b, view, text, local)))
    // A whole, corroborated option has stronger evidence than a
    // partially heard assignment. It is still checked against the plan.
    const option = !readOnly && !scopedTerms && local ? spokenOption(text, local, view) : undefined
    const slot = readOnly || scopedTerms || option ? undefined : resolveControl(text, local, view)
    const query=protectedInterfaceRead(text)??text
    const head=viewDirective(query)
    const followUp=slot?.report??(head===query?'':query.slice(head.length))
    // Give a comparison its own read-only path before word matching can
    // mistake a state for an instruction. A model can select group IDs
    // only. Validate the original snapshot again after an async read.
    // A locator such as “当前页面” is not an answer to a question
    // about data on that page. Never imply a previous jump succeeded.
    if(!slot&&!followUp&&!scopedTerms&&statisticQuestion(query)){
      if(view.surface!=='scheduled'&&/定时任务|全局任务|组件任务|已暂停|已完成|未完成|已开启/u.test(query))
        throw Error('当前页面没有可核对的任务列表，请先打开定时任务')
      if(view.surface!=='integrations'&&/插件|未启用|已启用|MCP/iu.test(query))
        throw Error('当前页面没有可核对的插件列表，请先打开插件')
    }
    if(!scopedTerms&&!slot&&!followUp&&analysisCandidate(query,view.surface)){
      const analysis=await analyzeList(interfaceLabels(query),view,local&&interfaceLabels(protectedInterfaceRead(local)??local),this.interpret,signal)
      if(analysis){
        check()
        await this.probe({token:view.token},signal)
        check()
        return analysis
      }
    }
    const attrs=scopedTerms||slot||followUp?undefined:readRowAttributes(view,query,local)
    if(attrs)return (view.facts.filters?view.facts.filters+'。':'')+attrs
    const counted=!batch&&local&&!request.readOnly&&['scheduled','integrations'].includes(view.surface)&&view.fields.search&&
        countedViewSearch(text,local,view.groups?.results?.names??[])
    const clear=!batch&&local&&!request.readOnly&&clearInCurrentGroup(text,local,view)
    const {steps,facts,needsOption}:InterfacePlan=program?{steps:program.steps,facts:program.facts}:scopedTerms?{steps:scopedTerms,facts:['filters','count','search']}:slot
      ? {steps:slot.then?[slot.change,slot.then]:[slot.change],facts:slot.report?factsFor(interfaceLabels(slot.report),view):[]}
      : counted||clear
      ? {steps:[{field:'search',value:counted||''}],facts:clear?['filters']:[]}
      : interfacePlan(option?.explicit??text,view)
    // A corroborated verb still has to resolve to exactly the agreed
    // on-screen option. The normal planner cannot add a second step.
    if(option&&(steps.length!==1||!('field'in steps[0]!)||steps[0]!.field!==option.change.field||
         steps[0]!.value!==option.change.value||needsOption))throw Error(rejected)
    if(needsOption){
      // Only a positively identified filter request on the already open
      // surface gets this fallback. It cannot redirect a document request.
      if(request.readOnly||!this.interpret||local&&!interfacePlan(local,view).needsOption)throw Error(unknown)
      progress('正在匹配当前列表的筛选选项')
      const change=await selectOption(text,local,view,this.interpret,signal)
      check()
      if(!change)throw Error('没有找到唯一匹配的筛选选项，请再说具体一点')
      steps.push(change)
    }
    let panelConfirmed=false
    if(!steps.length&&!request.readOnly&&!protectedInterfaceRead(text)&&panelPhrase(text)){
      if(!this.interpret||local&&protectedInterfaceRead(local))throw Error(unknown)
      progress('正在核对面板动作')
      const panel=await confirmPanel(text,local,view,this.interpret,signal)
      check()
      if(!panel)throw Error(unknown)
      view=await this.probe({token:view.token},signal)
      check()
      steps.push({go:panel})
      panelConfirmed=true
    }
    if(!steps.length){
      const guide=layoutSuggestion(text,view) || local && layoutSuggestion(local,view)
      if(guide)return guide
      if(facts.length){
        const read=interfaceLabels(query)
        if(facts.some(key=>key==='count'||key==='names')&&descriptiveRead(read,view)){
          progress('正在核对当前列表中的范围')
          const group=await resolveDescription(read,view,this.interpret,signal)
          check()
          view=await this.probe({token:view.token},signal)
          check()
          const answer=readSubset(view,read,facts,false,remember,group)
          if(!answer)throw Error(blocked)
          return answer
        }
        return readSubset(view,read,facts,false,remember)??reply(view,facts)
      }
      const fields=await resolveFacts(text,view,this.interpret,signal)
      if(!fields.length)throw Error(unknown)
      check()
      return reply(await this.probe({token:view.token},signal),fields)
    }
    if(request.readOnly)throw Error(request.unconfirmedList?noDependency:'上一步未确认，已跳过界面变更')
    if(local&&!needsOption&&!option&&!counted&&!clear&&!slot&&!scopedTerms&&!panelConfirmed){
      if(protectedInterfaceRead(local))throw Error(rejected)
      const other=interfacePlan(local,view).steps
      const only=steps.length===1&&steps[0]
      const family=only&&('go'in only ? typeof only.go!=='string'&&only.go.kind==='panel'&&'panel' :
        (only.field==='status'||only.field==='type')&&'option')
      const paired=family&&!other.length&&sameSpokenViewCommand(text,local,family)
      if(!paired&&other.length!==steps.length)throw Error(rejected)
      if(!paired)for(const [i,step] of steps.entries()){
        const second=other[i]!
        if('field'in step&&step.field==='search'&&'field'in second&&second.field==='search'){
          const witness = request.searchWitness
          const terms = witness && disputedListSearch(local, text)
          const witnessed = terms && only && !request.confirmed && !view.busy && view.token &&
            step.value === terms.hosted && second.value === terms.device &&
            (view.surface === 'scheduled' || view.surface === 'integrations') && request.binding?.mode === view.surface &&
            this.port && sameBinding(request.binding, this.port.current()) && (witness === step.value || witness === second.value)
          const resolved = witnessed ? witness : corroborateQuery(step.value,second.value,view,text,local)
          if(resolved===undefined)throw Error(rejected)
          step.value=resolved
        }else if(JSON.stringify(second)!==JSON.stringify(step))throw Error(rejected)
      }
    }
    fieldScope(view,steps)
    const spokenFilters=request.voiceFinal && !request.local && steps.length>1 && steps.length<=3 &&
      steps.every((step,i):step is InterfaceChange=>'field' in step &&
        (i===steps.length-1 ? step.field==='search' && !!step.value : ['category','status','type'].includes(step.field)))
      ? steps : undefined
    const groundedSearch = !batch && !program && (view.surface==='scheduled' || view.surface==='integrations') &&
      request.binding?.mode===view.surface && this.port
      ? steps.length===1 && steps[0] && 'field' in steps[0] && steps[0].field==='search' && steps[0].value
        ? [steps[0]] : spokenFilters ?? repeatedFilterQuery(request,steps)
      : undefined
    if (groundedSearch) {
      view=await groundQuery(request,groundedSearch,view,this.probe,signal,check,'literal')
      check()
      if (!sameBinding(request.binding,this.port?.current())) throw Error(blocked)
    } else if (!batch && request.confirmed?.field==='list.query') throw Error(rejected)
    // A previously protected search belongs to its own tab. Do not claim
    // a clear on the active empty field fulfilled a cross-tab request.
    if (view.surface==='integrations' && view.retainedSearchTabs?.length &&
        view.facts.search==='搜索框为空' && steps.length===1 &&
        steps.some(s=>'field' in s && s.field==='search' && !s.value) &&
        /刚才|刚刚|上次|之前|前面/u.test(text)) {
      const names = view.retainedSearchTabs.map(k=>interfaceFields.category[k]).join('、')
      throw Error('当前搜索框为空。'+names+'分类还保留着搜索，请切回后清空')
    }
    if (view.surface === 'scheduled' || view.surface === 'integrations') {
      if (steps.some(step=>'field' in step && step.field !== 'search')) assertRetainedQuery(text,local,plan?.expectedQuery)
      if(view.surface==='scheduled'&&steps.length){
        const edits=steps.filter(step=>'field' in step)
        // Check the complete spoken pair against the original spelling.
        // Only a picked list alternative, revalidated by groundQuery,
        // may differ. Apply and verify the selected spelling unchanged.
        const picked=request.confirmed?.field==='list.query' ? request.confirmed : undefined
        const heard=picked?.heard
        const spokenEdits=heard ? edits.map(edit=>
          edit.field==='search'&&edit.value===picked.term ? {...edit,value:heard} : edit
        ) : edits
        assertTaskEdits(text,spokenEdits,!!request.voiceFinal&&!local)
        if(local)assertTaskEdits(local,spokenEdits)
      }
      // Check the assembled plan after both exact-batch and corroborated
      // search paths. Neither can silently leave half the request behind.
      const tasks=view.surface==='scheduled'
      const choice=steps.length===1?steps[0]:undefined
      if(request.voiceFinal&&!local&&choice&&'field'in choice&&choice.field!=='search'&&unresolvedListTail(text))
        throw Error('没听清要在列表里做什么，已保留原筛选')
      const required=tasks?needsTaskLookup:needsCategoryLookup
      if (steps.some(step=>'field' in step) && (required(text) || local && required(local)) &&
          (!steps.some(step=>'field' in step && (tasks?step.field==='status'||step.field==='type':step.field==='category')) ||
           !steps.some(step=>'field' in step && step.field==='search' && step.value)))
        throw Error('没有确认完整的筛选和搜索条件，未修改列表')
      for (const step of steps) if ('field' in step && step.field === 'search') assertSearchLiteral(step.value)
    }
    if (plan?.expectedQuery !== undefined) {
      check()
      view = await this.probe({ token: view.token, matchSearch: plan.expectedQuery }, signal)
      check()
      if (!view.searchMatches) throw Error('当前搜索词和要保留的条件不一致，未修改列表')
    }
    const protectOrder = isolatedOrder(text) || (local && isolatedOrder(local))
    const shellBefore = view.shell
    if (
      protectOrder &&
      (!shellBefore?.left ||
        shellBefore.recent === undefined ||
        steps.length !== 1 ||
        !('go' in steps[0]!) ||
        typeof steps[0]!.go === 'string' ||
        steps[0]!.go.kind !== 'order' ||
        steps[0]!.go.recent !== protectOrder.recent)
    )
      throw Error('左侧会话显示方式当前不可核实，未调整布局')
    if(agreedBox && (!local || request.searchScene!==this.visibleChoice(local) ||
        !sameBinding(request.binding,this.port?.current()) || steps.length!==1 || !steps[0] ||
        !('field' in steps[0]) || steps[0].field!=='search' || steps[0].value!==request.searchWitness))
      throw Error(blocked)
    // A direct plan can contain the same route + filters + search as
    // a choice sequence. Wait for the target list, verify all edits
    // there and confirm the actual input before reporting success.
    const first=steps[0],last=steps.at(-1)
    const routed=!program && !batch && request.binding && this.port && first && 'go' in first &&
      (first.go==='plugin'||first.go==='scheduled') && last && 'field' in last && last.field==='search' && last.value
      ? steps.slice(1).filter((s):s is InterfaceChange=>'field' in s) : undefined
    const arrival=routed?.length===steps.length-1 && routed.every((s,i)=>s.field!=='search'||i===routed.length-1)
      ? routed : undefined
    const applied=await this.applySteps(view,request,steps,facts,signal,check,{
      program,batch:batch ?? groundedSearch ?? arrival,verify:verify??(groundedSearch&&batchWitness(groundedSearch,view)),expectedQuery:plan?.expectedQuery,watchSearch:!!slot?.listReceipt,
      ...(arrival && {sequence:true,checkArrival:'routed' as const}),
    })
    view=applied.view
    const {completed,beforeSearch}=applied
    if (
      protectOrder &&
      (['left', 'right', 'bottom', 'tab'] as const).some((key) => shellBefore?.[key] !== view.shell?.[key])
    )
      throw Error('其他面板状态也发生了变化，请核对当前布局')
    const layout = steps.flatMap((step) => ('go' in step && typeof step.go !== 'string' ? [step.go] : []))
    if (layout.length && layout.length === steps.length && layout.every((target) => observed(view, target) === true)) {
      // Record only closed, verified destinations. No selectors, DOM handles,
      // titles or previous command text can be replayed by a follow-up.
      this.layout = { expected: layout, binding: request.binding, surface: view.surface, expires: Date.now() + 30000 }
    }
    if (slot?.verifyNames) {
      // Scheduled search also indexes private task instructions. Never
      // present hits in those instructions as matching title text.
      const rows = view.groups?.results
      const receipt = reply(view, completed)
      if (!rows || rows.names.length !== rows.count || rows.names.some((name) => !name))
        return receipt + '。预览不完整，无法逐项核对名称'
      const term = slot.verifyNames.toLowerCase()
      const n = rows.names.filter((name) => name.toLowerCase().includes(term)).length
      return receipt + (n === rows.count ? '。已按名称核对' : '。搜索还匹配其他内容，名称符合的有 ' + n + ' 项')
    }
    if (plan && 'report' in plan && typeof plan.report === 'string') {
      remember('results')
      return listReceipt(view, plan.report)
    }
    if(slot?.listReceipt&&followUp)return listReceipt(view,followUp,beforeSearch)
    if(followUp && view.groups && steps.some(step=>'field' in step||typeof step.go==='string')){
      const observed=interfaceLabels(followUp)
      const receipt=reply(view,[...completed,...facts.filter(f=>f!=='names'&&f!=='breakdown')])
      try{
        const reads=readRowAttributes(view,followUp)??readSubset(view,observed,facts,true,remember)
        if(reads)return receipt+'。'+reads
      }catch(error){
        throw Error(receipt+'。未确认追问的结果。'+(error instanceof Error?error.message:'请重新指定'))
      }
    }
    if(!followUp&&steps.some(step=>'field' in step)&&completed.includes('count'))remember('results')
    return reply(view,[...completed,...facts])
  }

  private witnessedBox(request:InterfaceCommand,view:InterfaceSnapshot,local:string,witness:string) {
    const verb=disputedSearchVerb(local,request.text)
    const terms=verb?{device:verb.term,hosted:verb.term}:disputedBoxSearch(local,request.text)
    if(!terms || request.readOnly || request.confirmed || request.unconfirmedList ||
       request.searchScene===undefined || request.searchScene!==this.visibleChoice(local) ||
       (witness!==terms.device && witness!==terms.hosted) || !view.token || view.busy || !view.fields.search ||
       (view.surface!=='scheduled' && view.surface!=='integrations') || request.binding?.mode!==view.surface ||
       !this.port || !sameBinding(request.binding,this.port.current())) throw Error(blocked)
    if (verb) return {steps:[{field:'search',value:verb.term} as InterfaceChange],expectedQuery:undefined}
    for(const [raw,value] of [[local,terms.device],[request.text,terms.hosted]] as const){
      const slot=resolveControl(raw,undefined,view)
      if(!slot || slot.then || slot.report || slot.change.field!=='search' || slot.change.value!==value)
        throw Error(blocked)
    }
    return {steps:[{field:'search',value:witness} as InterfaceChange],expectedQuery:undefined}
  }

  private async applySteps(view:InterfaceSnapshot, request:InterfaceCommand, steps:InterfaceStep[],
    facts:InterfaceFact[], signal:AbortSignal, checkFocus:()=>void, options:{
      program?:ReturnType<typeof watchLayout>
      batch?:InterfaceChange[]
      verify?:ReturnType<typeof batchWitness>
      expectedQuery?:string
      watchSearch?:boolean
      sequence?:boolean
      checkArrival?:boolean|'routed'
      rail?:boolean
    }){
    const {program,batch}=options
    // A renderer token protects one control. Keep the destination's
    // workspace identity pinned for the rest of the sequence as well.
    let arrived:InterfaceCommand['binding']
    const check=()=>{
      checkFocus()
      if(arrived&&!sameBinding(arrived,this.port?.current()))throw Error(blocked)
    }
    for (const step of steps)
      if ('field' in step && step.field === 'search' && step.value) requireSearchWord(step.value, request)
    let {verify}=options
    let beforeSearch:InterfaceSnapshot|undefined
    const completed:InterfaceFact[]=[]
    try{
      for(const step of steps){
        check()
        if(!ready(view,step))throw Error(blocked)
        if('go'in step){
          const surface=destination(step.go)
          const shell=typeof step.go==='string'?undefined:step.go
          const owner=view.surface
          let mark=this.live?.sequence
          if(shell&&(steps.length>1||program?.reconfirm)){
            if(!view.shell)throw Error(blocked)
            // A user or another task may have changed the window since
            // the previous confirmation. Never reuse stale handles.
            view=await this.probe({token:view.token},signal)
            check()
            if(view.surface!==owner)throw Error(blocked)
            program?.reconfirm?.(view)
          }
          if(!shell||observed(view,shell)!==true){
            if (options.rail && typeof step.go === 'string') {
              // Resolve again immediately before dispatch. Only the bound
              // renderer token can activate this particular shortcut.
              const name=step.go
              const bound=await this.probe({resolveControl:{names:[name],area:'rail'}},signal)
              check()
              if (!bound.token || bound.busy || bound.surface!==owner || bound.matches?.length!==1 ||
                  bound.matches[0]?.name!==name || bound.matches[0]?.area!=='rail' ||
                  (this.port && !sameBinding(request.binding,this.port.current()))) throw Error(blocked)
              await this.navigate({kind:'visible',token:bound.token},signal)
            } else await this.navigate(step.go,signal)
            check()
            const next=await this.probe({},signal)
            if(shell&&(next.surface!==owner||view.shell&&observed(next,shell)!==true))throw Error(blocked)
            view=next
          }
          if(surface){
            // The shell may acknowledge a surface before its asynchronous
            // list has rendered. Wait for its actual controls, never retry
            // navigation or send an action to the previous page.
            const until=Date.now()+2300
            const next = steps[steps.indexOf(step) + 1]
            const needsRows =
              !!this.live &&
              ['integrations', 'scheduled'].includes(surface) &&
              (facts.some((key) => ['count', 'breakdown', 'names'].includes(key)) || !!next)
            const loading = () => view.busy || (next && !ready(view, next)) || (needsRows && !view.facts.count)
            while (view.surface === surface && loading() && Date.now() < until) {
              if (this.live && mark !== undefined) await this.live.wait(mark, until, signal)
              else await new Promise((resolve) => setTimeout(resolve, 65))
              check()
              mark = this.live?.sequence
              view = await this.probe({}, signal)
              check()
            }
            if(view.surface!==surface)throw Error(blocked)
            if(loading())throw Error('页面尚未就绪，已停止后续操作')
            // Only a confirmed navigation can transfer the search to
            // the newly mounted list. Probe that list before the first
            // filter write. A choice belongs to its new token and must
            // never replay the navigation, including a rail shortcut.
            if (options.checkArrival) {
              const binding=this.port?.current()
              if (!batch || !binding || !request.binding || binding.mode!==surface ||
                  binding.ownerAccountId!==request.binding.ownerAccountId || !view.token) throw Error(blocked)
              arrived={...binding}
              view=await groundQuery({...request,binding:arrived},batch,view,this.probe,signal,check,options.checkArrival==='routed'?'routed':'arrival')
              check()
            }
          }
        }else{
          if(options.watchSearch&&step.field==='search')beforeSearch=view
          if(options.sequence&&!verify){
            if(view.busy || !view.token || !batch || batch.some(item=>!ready(view,item)))throw Error(blocked)
            verify=batchWitness(batch,view)
          }
          const before=view.surface
          const previousTab=step.field==='category' && step.rememberSearch && view.selected?.category
          view=await this.probe({token:view.token,change:step},signal)
          if(previousTab&&!view.retainedSearchTabs?.some(k=>k===previousTab))throw Error(blocked)
          if(view.surface!==before)throw Error(blocked)
          if (verify && !verify(view,step)) throw Error(blocked)
        }
        check()
        program?.verify(view)
        // A later layout operation can implicitly reset an earlier one.
        // Stop at the first divergence and report the observed state.
        if(steps.length>1&&view.shell)for(const prior of steps){
          if(prior===step)break
          if('go' in prior&&typeof prior.go!=='string'&&observed(view,prior.go)!==true)throw Error(blocked)
        }
        completed.push(...details(step))
      }
      if (batch && (!options.sequence || batch.length>1)) {
        check()
        // The renderer compares private input values, committed results
        // and node identities. No search text has to leave the window.
        const matchSearch = options.expectedQuery ?? batch.find(step=>step.field==='search')?.value
        view = await this.probe({ token: view.token, ...(matchSearch!==undefined&&{matchSearch}) }, signal)
        check()
        if(matchSearch!==undefined&&!view.searchMatches)throw Error(blocked)
        if(options.sequence && (!verify || !verify(view,batch[batch.length-1]!)))throw Error(blocked)
        if(matchSearch!==undefined)this.retained=confirmedSearch(request,view)
      }
      if(steps.some(s=>'field'in s))this.results.clear()
    }catch(error){
      if(!completed.length||signal.aborted)throw error
      const confirmed = completed.some(field=>view.facts[field]) ? reply(view,completed) : '无法确认列表当前状态'
      throw Error('只完成部分操作，已停止。'+confirmed)
    }
    return {view,completed,beforeSearch}
  }
}
