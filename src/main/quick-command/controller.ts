import { randomUUID } from 'node:crypto'
import type { CommandTranscriber } from '../hosted-composer-voice'
import type { ResearchVoiceController } from '../state/research-voice'
import type { ResearchVoiceEvent, ResearchVoiceRequest, ResearchVoiceState } from '../../shared/research-voice'
import type { CommandExecution } from './execution'
import { agreeOnNavigation } from './voice-labels'
import { onlineControl, onlinePageCandidate, onlineQueryReset, onlineRevision } from './online-control'
import { deterministicClientPlan, canPlanClient, clientSpeechAttempt, clientPlanPrompt, parseClientPlan } from './client-plan'
import { clientCommands } from '../../shared/command-navigation'
import { cleanSpeech, stopCommand } from './utterance'
import { confirmedTranscript, finalSpeechHint, unfinishedStep, focusedNavigation, endListening, sendRequestKey, VoiceIntent, withoutAddress, type PrefixSyntax } from './voice-intent'
import { GameControls, type GameTarget } from './game'
import { gridInspection } from './grid-inspection'
import { alignTableNames } from './table-agreement'
import { creationBrief } from './spoken-deck-brief'
import { inspectionProof, sameDeckCheck } from './editor-inspection'
import { tableRequest } from './table-request'
import { needsRowReview } from './table-row-review'
import { clearQuestion, independentWork, UnansweredRead, UnappliedField, UnresolvedWorkScope, deniedWork, inquiryOnly, namedModes, sameBinding, workAdmission, workCandidate, type WorkRequest, type WorkTransition } from './workspace-intent'
import { preservesOtherFields } from './workspace-fields'
import { matchingSeriesCue, reviewSeriesCue } from './workspace-metrics'
import { matchesTopic, recentMeasure, tableSubjects } from './workspace-questions'
import type { ClientInterface, InterfaceCommand } from './client-interface'
import { boxDictation, disputedBoxSearch, disputedSearchVerb, listSearchReading, pairedListTerms, repeatedLookup, reviewListEnding } from './interface-search'
import { disputedTabSearch, namedTabSearch, namesDestinationQuery, publicTabPair } from './choice-sequence'
import { confirmChoiceFirst, fixedCategory, fixedChoice, fixedNavigation, fixedTaskFilters, localPair, matchingDecision, pageReview, repeatedDecision, samePageRequest, type FixedNavigation } from './choice-confirmation'
import { fixedSearchReset, listedSpelling, pairedFilterRequest, visibleListSwitch } from './interface-form'
import { controlIntent, librarySpelling, pairedControl, railDestination } from './interface-activation'
import { choiceRevision, priorRevisionTarget, replacementSelection } from './choice-revision'
import { pointedChoice } from './interface-point'
import { officeAttempt, officeAgreement, officeReference } from './office-reference'
import { guideIntent,guideReference,interruptPrefix } from './guide-intent'
import { PendingBrake } from './pending-brake'
import { fixedSidebars, lostSidebarScope, pairedPanel, sidebarCandidate, sidebarWords } from './interface-series'
import { pairedInspection, protectedInterfaceRead } from './interface-speech'
import { canvasIntent } from './canvas-intent'
import { interfaceCandidate, interfaceVeto, rejectedSelection } from './interface-intent'
import type { WorkspaceControl } from './workspace'
import type { ReplyNotice, ReplySink } from './reply'

export class ManualTakeover extends Error {}

// A delayed result can arrive after the user has moved on to another
// control. Bound the wait from the pause (including the queue), cancel
// only this recording, and never replay an expired local hypothesis.
const recognitionWindow = 3000

export type PlanNavigation = (prompt:string, signal:AbortSignal)=>Promise<string>

export type CommandView = {
  speech?: ResearchVoiceState
  onlineOnly?: boolean
  partial: string
  speechHint?: string
  recognition?: 'waiting' | 'cloud' | 'fallback' | 'local' | 'paired'
  cloudResults?: number
  cloudTurn?: number
  turn?: number
  streaming?: boolean
  level: number
  running: boolean
  message: string
  workResults?: readonly string[]
  error: boolean
}

// A failed navigation invalidates clicks, ordinals, document creation and
// desktop automation that assumed it had worked. A separately spoken,
// self-contained navigation can still run, even if its ASR final is late.
function independentNavigation({text,preferClient}: {text:string;preferClient?:boolean}) {
  return preferClient && clientCommands(text,true)?.every(({target}) => typeof target === 'string' ||
    ['panel','explore','tab','order','settings','knowledge','plugin'].includes(target.kind))
}

// A partial can revoke permission but never grant it. Short prefixes
// like “停”, “取消”, “暂停” can start ordinary filter questions. Dictation,
// quoted text and negative qualifiers later in the same sentence are data.
function interruptAtStart(raw: string, final: boolean) {
  const s=withoutAddress(cleanSpeech(raw),true).normalize('NFKC').trim()
  return interruptPrefix(s,final)
}

// A pause can put the destination and the search into different clips.
// This is a veto only. Never infer a navigation, keyword or authorization
// from a partial or from a failed command.
const listLead=/^(?:(?:麻烦你?|请你?|你|帮我|给我|替我|先|赶紧|现在|马上|快点?|再|然后|接着|嗯|哎|嘿)[，,。]?){0,5}/u
function spokenDestination(text:string) {
  if(text.length>160)return
  const s=text.replace(/\s/gu,'').replace(listLead,'').replace(/^(?:直接|立刻|带我)/u,'')
  // “到…里去” and “去把…打开” can precede an unintelligible
  // filter. Keep only the requested list, never the filter or a verb.
  const route=/^(?:去|切换?到|打开|前往|回到|进(?:入|到)|转到|点开)(?:一下|下)?(?:左(?:侧|边)(?:栏)?的?)?(知识库|插件中心|定时任务|计划任务|任务中心)/u.exec(s) ??
    /^到(知识库|插件中心|定时任务|计划任务|任务中心)(?:里(?:头|面)?|那边|那儿|那)?(?:去|来|看|选|筛|[，,。]|$)/u.exec(s) ??
    /^(?:去)?把(知识库|插件中心|定时任务|计划任务|任务中心)(?:给我|先)?(?:打开|点开)/u.exec(s)
  if(!route||/[?？]|(?:吗|么|不对|算了|不要|别|取消|先等|说错)/u.test(s))return
  return route[1]==='知识库'?'knowledge':route[1]==='插件中心'?'integrations':'scheduled'
}
function detachedSearch(text:string){
  if(text.length>160)return false
  return /^(?:(?:在|从)?(?:这个|当前)?列表(?:里(?:面)?|中|内)?|往?搜索框(?:里|中)?)?(?:搜(?:索|搜|一搜|一下)?|查找|查一下|检索)|^(?:把|将)?(?:搜索词|检索词|关键[词字]|搜索框)(?:更?[换改]|设|输入|清)/u
    .test(text.replace(/\s/gu,'').replace(listLead,''))
}

type LiveHearing=NonNullable<WorkRequest['observed']>&{
  // A navigation can finish while the next utterance is still being
  // heard. Keep this receipt on that utterance only, never as a default
  // page for a later search or an editor command.
  arrival?:{binding:NonNullable<WorkRequest['binding']>;turn:number;scene:number;at:number}
}
const listMode=(mode?:string)=>mode==='knowledge'||mode==='integrations'||mode==='scheduled'

function singleListTarget(text:string){
  const words=text.replace(/\s/gu,'').replace(listLead,'').replace(/[。！!]$/u,'')
  if(!/^(?:去|切换?到|打开|前往|回到|进(?:入|到)|转到|点开)(?:一下|下)?(?:左(?:侧|边)(?:栏)?的?)?(知识库|插件中心|定时任务|计划任务|任务中心)(?:吧|呗)?$/u.test(words))return
  const actions=clientCommands(words,true)
  const target=actions?.length===1?actions[0]?.target:undefined
  return target==='plugin'?'integrations':target==='knowledge'||target==='scheduled'?target:undefined
}

function listOption(text:string,mode:string) {
  if(!fixedChoice(text)||interfaceVeto(text)||protectedInterfaceRead(text)||/[?？\r\n]/u.test(text))return
  const click=controlIntent(text)
  if(!click||!('names' in click)||click.names.length!==1||click.area&&click.area!=='center')return
  const name=click.names[0]!
  const field=mode==='knowledge'?'library':mode==='integrations'?'category':'status'
  if(name.startsWith(field+'.'))return name
}

type ConfirmedNavigation = FixedNavigation & { origin: WorkRequest['binding'] }

export class CommandController {
  private readonly sessionId = randomUUID()
  private capture?: ResearchVoiceRequest
  private onlineOrigin?: {binding:WorkRequest['binding']}
  private onlineUI?:ClientInterface
  private readonly intent = new VoiceIntent()
  private readonly brake = new PendingBrake()
  private recognition?: { abort: AbortController; tail: Promise<void>; lanes: Promise<void>[]; count: number; candidate?:WorkTransition }
  private utterance: 'onset' | 'partial' | 'interrupted' | 'cancelled' | undefined
  private get hearingCommand() { return this.utterance === 'onset' || this.utterance === 'partial' }
  private cue?:InterfaceCommand['preview']
  private heardAt?:number
  private editorAtSpeech?:LiveHearing
  private markedAt?:number
  private failureRevision = 0
  private scopeMiss?:{revision:number; question:boolean; fields:boolean; binding:WorkRequest['binding']}
  private previewRevision = 0
  private pressed = false
  private previewTimer?: ReturnType<typeof setTimeout>
  private loudFrames = 0
  private lastSend = ''
  private task?: AbortController
  private pending: { text: string; online?:boolean; preferClient?: boolean; work?: WorkRequest; ui?:InterfaceCommand; navigation?:ConfirmedNavigation;
    voice?: { capture:ResearchVoiceRequest; turn:number } }[] = []
  private recentList?: { binding:NonNullable<WorkRequest['binding']>; turn:number; expires:number }
  private listGoal?:{mode:string;expires:number}
  private planning = new AbortController()
  private activeWork?: WorkRequest
  private activeUI=false
  private tableTopic?: { binding:WorkRequest['binding']; subjects:string[]; expires:number }
  private latest = ''
  private draining?: Promise<void>
  private disposed = false
  private readonly game:GameControls
  private view: CommandView = { partial:'', level:0, running:false, message:'', error:false }

  constructor(private voice: Pick<ResearchVoiceController, 'startCommand' | 'stop' | 'cancel'> & Partial<Pick<ResearchVoiceController,'startOnlineCommand'>>,
    private execution: Pick<CommandExecution, 'run' | 'dispose'> & Partial<Pick<CommandExecution, 'steer' | 'clientFocused' | 'clearContext' | 'control'>>, private draw: (state: CommandView) => void,
    bindGame:()=>GameTarget|undefined=()=>undefined, private onStop:()=>void=()=>{},
    private planNavigation?: PlanNavigation, private workspace?:WorkspaceControl,
    private clientUI?:Pick<ClientInterface,'run'>&Partial<Pick<ClientInterface,'onlineControls'|'canStreamChoice'|'visibleChoice'|'listScene'|'anticipate'|'acceptsChoice'|'clearChoice'|'unconfirmedList'>>,
    private reply?:ReplySink) {
    this.game=new GameControls(bindGame,message=>this.update({message}))
  }

  private feedback(notice?:ReplyNotice){
    if(this.disposed)return
    // The floating reply is optional. A display failure cannot change an operation's result.
    try{this.reply?.(notice)}catch{ /* the command capsule still has the complete receipt */ }
  }

  private update(patch: Partial<CommandView>) {
    this.view = { ...this.view, ...patch }
    if (!this.disposed) this.draw(this.view)
  }

  // While an explicit request to make a new document is waiting on the
  // model, the speaker can already refer to that document. Don't let these
  // words leak out to desktop automation or to an unrelated open document.
  private workContext(){
    const binding=this.workspace?.current()
    const opening=this.activeWork?.opening??this.pending[0]?.work?.opening
    const following=opening&&sameBinding(opening.source,binding)?opening:undefined
    const candidate=this.recognition?.candidate
    const tentative=candidate&&sameBinding(candidate.source,binding)?candidate.mode:undefined
    return {binding,following,mode:following?.mode??tentative??binding?.mode}
  }

  private followsTable(text:string,mode?:string){
    const topic=this.tableTopic
    if(!topic||mode!=='spreadsheet'||Date.now()>=topic.expires||!sameBinding(topic.binding,this.workspace?.current()))return false
    return matchesTopic(text,topic.subjects)&&!deniedWork(text)&&inquiryOnly({text})
  }
  private admitsUI(text: string, mode?: string, allowSimple = false, syntax: PrefixSyntax = {}) {
    if (!this.clientUI || officeAttempt(text) || (this.workspace && creationBrief(text))) return false
    if (this.clientUI.acceptsChoice?.(text)) return true
    if(mode==='spreadsheet'){
      const q=tableRequest(text)
      if (q && ['cellStyle','numbers','inquiry','match','whichMatch','countedSum','lookup'].includes(q.kind)) return false
    }
    return (syntax.ui ??=
      !!controlIntent(text) ||
      !!guideIntent(text) ||
      !!pointedChoice(text) ||
      (mode === 'research' && !!canvasIntent(text)) ||
      (interfaceCandidate(text, mode, allowSimple) && !interfaceVeto(text)))
  }
  private admitsWork(text: string, mode?: string, syntax: PrefixSyntax = {}) {
    if (recentMeasure(text)) return this.followsTable(text, mode)
    if (officeAttempt(text)) return !!mode && officeReference(text)?.mode === mode
    return (
      (syntax.work ??= workAdmission(text, mode)) ||
      !!this.workspace?.acceptsChoice?.(text) ||
      this.followsTable(text, mode)
    )
  }
  private unconfirmedEdit(text:string,mode?:string){
    this.workspace?.clearChoice?.()
    // A discarded aside cannot change which card was just renamed.
    // Failed/missing edit references and manual takeover still revoke it.
    const unrelated = mode === 'research' && !!text.trim() &&
      !/标题|改名|名字|名称|宽|高|尺寸|大小|增大|缩小|拉长|改[为成]|调整|布局|撤|移动|选中|切换|位置|上一步|停一下|停一停|取消|我来|接管/u.test(text)
    this.clientUI?.clearChoice?.(unrelated)
    this.clientUI?.unconfirmedList?.(text,this.workspace?.current())
    if ((workAdmission(text, mode) && !inquiryOnly({text})) ||
      (mode === 'presentation' && preservesOtherFields(text))) this.workspace?.invalidateUndo?.()
  }

  // Keep only receipts, in memory, for the current burst. A later queued
  // command must not swallow an answer or turn an earlier failure into success.
  private workResult(result:string,error=false){
    const remaining=this.pending.length
    const line=(error?'未完成 · ':'')+result
    const workResults=[line,...(this.view.workResults??[])].slice(0,6)
    const message=remaining?'还有 '+remaining+' 项 · '+line:result
    this.update({running:!!remaining,message,error,workResults})
  }

  key(down: boolean) {
    if (this.disposed || this.pressed === down) return
    this.pressed = down
    // A chord starts hands-free capture. Key repeat and release never submit.
    if (down) this.microphone()
  }

  private runningOnline=false
  get handlingOnline() {
    return !!this.onlineOrigin || this.runningOnline || this.pending.some(item=>item.online)
  }

  onlinePhrase() {
    if(this.disposed)return
    if(this.capture){
      if(this.onlineOrigin && this.view.speech==='listening'){
        const result=this.voice.stop(this.capture)
        if(!result.ok && this.capture)this.endListening()
      }
      return
    }
    if(this.task||this.pending.length||this.game.active)return
    if(!this.voice.startOnlineCommand||!this.execution.clientFocused?.()){
      this.update({message:'请在 EWork 窗口打开在线单句',error:true})
      return
    }
    const request=this.capture={sessionId:this.sessionId,requestId:randomUUID()}
    const binding=this.workspace?.current()
    this.onlineOrigin={binding:binding && {...binding}}
    this.onlineUI??=this.clientUI?.onlineControls?.()
    this.update({onlineOnly:true,speech:'authorizing',recognition:'waiting',message:'',error:false,workResults:undefined})
    const result=this.voice.startOnlineCommand(request,event=>this.receive(request,event))
    if(!result.ok&&this.capture===request)this.clearSpeech(result.error||'在线语音暂不可用')
  }

  private onlineResult(raw:string) {
    const binding=this.onlineOrigin?.binding
    const words=withoutAddress(cleanSpeech(raw),true)
    if(this.utterance==='cancelled'||this.utterance==='interrupted'||!this.execution.clientFocused?.()||
        !sameBinding(binding,this.workspace?.current()))return this.clearSpeech('当前窗口或页面已变化，未执行指令')
    // The only exception for a spoken retraction is an exact, fully
    // specified replacement between two controls in one live selector.
    const repair=onlineRevision(words,binding?.mode)
    const scene=repair&&this.onlineUI?.visibleChoice(repair.before)
    if(repair && (scene===undefined||scene!==this.onlineUI?.visibleChoice(repair.after)))
      return this.clearSpeech('请重新说要选的那一项')
    const instruction=repair?.after??onlineQueryReset(words,binding?.mode)??words
    const hint=instruction?finalSpeechHint(instruction):'没听清，请再说一次'
    if(hint||interfaceVeto(instruction)||this.game.recognizes(instruction)||officeAttempt(instruction))
      return this.clearSpeech(hint||'未确认客户端操作，已跳过')
    const answer=this.onlineUI?.acceptsChoice(instruction)
    const text=answer||repair ? instruction : onlineControl(instruction,binding?.mode)
    const exact=fixedNavigation(text)
    const heard=!exact&&!answer&&!repair ? onlinePageCandidate(instruction) : undefined
    const route=exact??(heard&&typeof heard.target==='string'&&this.onlineUI?.hasVisiblePage(heard.target)?heard:undefined)
    const list=this.onlineUI && (answer || controlIntent(text) || interfaceCandidate(text,binding?.mode,true))
    if(!route&&!list){
      this.clearSpeech('在线单句可打开页面、切换侧栏和筛选列表')
      this.onlineUI?.unconfirmedList(text,binding)
      return
    }
    // Preserve a missed filter as well as a spelling question until the
    // next independent instruction. A new recording is not a new page.
    const continuing=!!list && !route
    this.clearSpeech(undefined,continuing)
    this.cancelTasks(false,continuing)
    const navigation=route?{...route,origin:binding}:undefined
    const ui:InterfaceCommand|undefined=route?undefined:{text,binding,voiceFinal:true}
    this.latest=text
    this.update({running:true,message:text,error:false,workResults:undefined})
    this.pending.push({text,preferClient:true,navigation,ui,online:true})
    this.startDrain()
  }

  microphone() {
    if (this.disposed) return
    if (this.capture) return this.endListening()
    const request = this.capture = {sessionId:this.sessionId, requestId:randomUUID()}
    const result = this.voice.startCommand(
      request,
      (event, transcribe) => this.receive(request, event, transcribe),
      (text, scope) =>
        this.utterance !== 'cancelled' &&
        (!scope || (!!this.workspace && !!this.execution.clientFocused?.() && !this.editorAtSpeech?.office &&
          ((scope === 'recent-board-edit' && !!this.clientUI && this.editorAtSpeech?.binding?.mode === 'research') ||
           (scope === 'sheet-topic' && this.editorAtSpeech?.binding?.mode === 'spreadsheet')) &&
          sameBinding(this.editorAtSpeech.binding, this.workspace.current()) &&
          !this.activeWork && !this.pending.length && !this.task && !this.recognition?.count)) &&
        !this.game.active &&
        !this.game.recognizes(text) &&
        this.intent.canStream(text, this.execution.clientFocused?.(), (words, syntax) => {
          const { binding,mode } = this.workContext()
          if (syntax.mode !== mode) {
            syntax.mode = mode
            syntax.ui = syntax.work = undefined
          }
          // This must run on every frame, even if the words are identical.
          // A scene pulse can revoke the visible prefix independently of syntax.
          const prior = this.recentList
          const followup = !!prior && prior.turn === this.view.turn && Date.now() < prior.expires &&
            !this.task && !this.pending.length && sameBinding(prior.binding,binding)
          return this.clientUI?.canStreamChoice?.(words,followup) || pageReview(words) || this.admitsUI(words, mode, false, syntax) || (!!this.workspace && this.admitsWork(words, mode, syntax))
        }),
    )
    if (result.ok && this.capture === request) this.update({recognition:result.source === 'cloud' ? 'waiting' : 'local', cloudResults:0, turn:0, cloudTurn:0})
    if (!result.ok && this.capture === request) this.clearSpeech(result.error || '暂时无法开启麦克风')
  }

  private endListening() {
    const request = this.capture
    this.clearSpeech()
    if (request) this.voice.cancel(request)
  }

  private clearSpeech(error?: string, keepAnswer=false) {
    this.onlineOrigin=undefined
    if(!keepAnswer)this.onlineUI?.clearChoice()
    this.listGoal=undefined
    this.recentList=undefined
    this.workspace?.clearChoice?.()
    this.clientUI?.clearChoice?.()
    if (this.game.active) {
      this.game.close()
      this.update({message:''})
    }
    this.capture = undefined
    this.utterance = undefined
    this.cue=undefined
    this.heardAt=this.markedAt=undefined
    this.editorAtSpeech=undefined
    this.abortRecognition()
    this.intent.reset()
    this.loudFrames = 0
    clearTimeout(this.previewTimer)
    this.update({speech:undefined, onlineOnly:undefined, streaming:false, recognition:undefined, cloudResults:undefined, turn:undefined, cloudTurn:undefined, speechHint:undefined, partial:'', level:0, ...(error && {message:error, error:true})})
  }

  private displaySpeech(partial: string, speechHint?: string, duration?: number, streaming = false) {
    this.previewRevision++
    clearTimeout(this.previewTimer)
    // Repeated previews still advance the turn fence and refresh the timer.
    // Coalesce only the drawing, after the live scene and brake checks.
    if (partial !== this.view.partial || speechHint !== this.view.speechHint || streaming !== this.view.streaming)
      this.update({partial, speechHint, streaming})
    if (duration) this.previewTimer = setTimeout(() => {
      this.update({partial:'',speechHint:undefined})
    }, duration)
  }

  private receive(request: ResearchVoiceRequest, event: ResearchVoiceEvent, transcribe?: CommandTranscriber) {
    if (this.disposed || request !== this.capture || !('requestId' in event) || event.requestId !== request.requestId) return
    switch (event.type) {
      case 'state': this.update({speech:event.state}); break
      case 'command-lead':
        if (this.recognition && !this.utterance && !this.game.active && this.execution.clientFocused?.())
          this.brake.lead()
        break
      case 'command-onset':
        // A quiet voice can precede the first word by a second. A
        // manual takeover already owns that interval. Onset alone
        // never approves audio or provides a target for an action.
        if (!this.utterance && !this.game.active && this.execution.clientFocused?.()) {
          this.utterance = 'onset'
          // A pointer reference must already have been under the pointer
          // when speaking began. The first transcript can be much later.
          // Keep the timestamp only, never a coordinate or a control.
          this.heardAt ??= Date.now()
          if (this.recognition) {
            this.brake.onset()
            if (this.loudFrames >= 2) this.brake.sustain()
          }
        }
        break
      case 'command-sustained':
        if (this.recognition && this.utterance === 'onset' && !this.game.active && this.execution.clientFocused?.())
          this.brake.sustain('speech')
        break
      case 'input-stalled':
      case 'input-restored':
      case 'input-incomplete':
        this.recentList=undefined
        this.brake.release()
        // A disconnected but idle microphone did not interrupt a command.
        if(event.type==='input-incomplete'||this.hearingCommand)this.workspace?.invalidateUndo?.()
        this.utterance = undefined
        this.cue=undefined
        this.heardAt=this.markedAt=undefined
        this.editorAtSpeech=undefined
        this.game.release()
        if (event.type !== 'input-incomplete') this.abortRecognition()
        this.intent.reset()
        this.loudFrames = 0
        this.update({level:0})
        if (event.type==='input-incomplete') this.displaySpeech('', '没听清，请再说一遍', 1600)
        else this.displaySpeech('',event.type==='input-stalled' ? '未收到声音，请检查麦克风' : undefined)
        break
      case 'level':
        this.intent.level(event.level)
        this.loudFrames = event.level >= .19 ? this.loudFrames+1 : 0
        if (this.loudFrames === 2) this.brake.sustain()
        if (this.loudFrames === 2 && (!this.view.partial || this.view.speechHint))
          this.displaySpeech('', '正在聆听…', 1200)
        this.update({level:event.level})
        break
      case 'partial':
        if (this.utterance === 'cancelled') return
        if (this.utterance !== 'interrupted' && this.brakeOnSpeech(event.text)) return
        if (this.recognition && !this.game.active && this.execution.clientFocused?.() && event.source !== 'cloud')
          this.brake.partial(event.text)
        if (this.heardAt===undefined || this.utterance==='onset') {
          const at=Date.now()
          this.heardAt ??= at
          if(this.execution.clientFocused?.()&&this.workspace) {
            const origin = this.workspace.current()
            // Editor transitions, selections and a just-created mark keep
            // their own timing. Only physical pointing uses the earlier cut.
            this.editorAtSpeech={at,pointedAt:this.heardAt,binding:origin && {...origin}}
          }
        }
        // A previous turn may finish marking a control during a filler
        // such as “嗯，那…”. Bind to the first actual reference to the
        // mark, while a moving mouse stays bound to the entire utterance.
        if(this.editorAtSpeech&&officeAttempt(event.text))this.editorAtSpeech.office=true
        if(this.markedAt===undefined&&guideReference(event.text)==='highlight')this.markedAt=Date.now()
        if (this.utterance !== 'interrupted') this.utterance = 'partial'
        // While listening, narrow only against the visible, fixed-role index.
        // This hint can veto a changed target, never authorize a click.
        this.cue = this.execution.clientFocused?.() ? this.clientUI?.anticipate?.(event.text) : undefined
        this.displaySpeech(this.intent.preview(event.text),undefined,undefined,event.source === 'cloud'); break
      case 'error': this.clearSpeech(event.message); break
      case 'cancelled': this.clearSpeech(); break
      case 'utterance': {
        const preview = this.cue
        const observed=this.editorAtSpeech
        const heardAt=(guideReference(event.text)==='highlight'?this.markedAt:this.heardAt)??Date.now()
        const cancelled =
          this.utterance === 'cancelled' ||
          ((this.utterance === 'interrupted' || this.brakeOnSpeech(event.text,true)) &&
            !(this.execution.clientFocused?.() && this.clientUI && guideIntent(event.text)))
        this.brake.release()
        this.utterance = undefined
        this.cue=undefined
        this.heardAt=this.markedAt=undefined
        this.editorAtSpeech=undefined
        if ((cancelled || event.quoted) && !stopCommand(event.text) && !endListening(event.text)) {
          this.loudFrames = 0
          this.update({speech:'listening',level:0})
          transcribe?.discard?.()
          if (event.quoted) {
            this.intent.reset()
            this.displaySpeech('', '听到转述，未执行', 1500)
          }
          return
        }
        let ignored: string | undefined
        const preferClient = this.execution.clientFocused?.() ?? false
        // A missed local transcription may be reviewed by the authenticated
        // stream. It is never a license for desktop automation or dictation.
        // Mark only requests admitted by the fallback. A partial client
        // phrase can also match an ordinary desktop or website command.
        let reviewOnly = false
        const review = preferClient && transcribe ? (words:string) => {
          const mode=this.workContext().mode
          const replacement=mode && rejectedSelection(words) && replacementSelection(words)?.page===mode
          reviewOnly = (replacement || pageReview(words) || this.admitsUI(words,mode) || clientSpeechAttempt(words) || canPlanClient(words) ||
            !!this.workspace && (this.admitsWork(words,mode)||
              mode==='spreadsheet'&&!deniedWork(words)&&reviewSeriesCue(words))) &&
            (!clientCommands(words,true,{list:'projects'})||!!guideIntent(words))
          return reviewOnly
        } : undefined
        const revision = transcribe?.localRevision ? choiceRevision(event.text) : undefined
        if (transcribe?.localRevision && (!revision || !preferClient || this.game.active || !this.clientUI ||
            transcribe.localRevision === 'visible-pair' && !this.clientUI.visibleChoice ||
            !this.workspace || !observed || observed.office || revision.page !== observed.binding?.mode ||
            !sameBinding(observed.binding, this.workspace.current()))) {
          transcribe.discard?.()
          this.displaySpeech('', '没能确认改口后的选项，请直接说要选的标签', 1800)
          return
        }
        const text = this.intent.accept(revision?.request ?? event.text,Date.now(),message=>{ignored=message},event.clearSpeech,
          speech=>this.game.recognizes(speech) ? true : this.game.active ? false : undefined, preferClient, review)
        this.loudFrames = 0
        this.update({speech:'listening', level:0, turn:(this.view.turn ?? 0)+1})
        if (!text) {
          const mode = preferClient && this.workspace ? this.workContext().mode : undefined
          if(preferClient&&this.workspace)this.unconfirmedEdit(event.text,mode)
          transcribe?.discard?.()
          // A complete but vetoed assignment must not appear to have
          // succeeded. Keep unconfirmed copy and sensitive words off HUD.
          const fenced = mode === 'presentation' && preservesOtherFields(event.text)
          this.displaySpeech('',fenced ? '未修改演示。请只说页码、字段和新文字' : ignored,fenced ? 3000 : 1400)
          break
        }
        if (endListening(text)) {
          transcribe?.discard?.()
          this.endListening()
          return
        }
        // Stop, cancel and game commands must not wait for a network turn.
        if (stopCommand(text) || this.game.active || this.game.recognizes(text)) {
          transcribe?.discard?.()
          this.abortRecognition()
          this.executeSpoken(text,preferClient)
        } else if (observed?.office && (!preferClient || !transcribe)) {
          transcribe?.discard?.()
          this.unconfirmedEdit(text,observed.binding?.mode)
          this.displaySpeech('','未确认当前文档对象，已跳过',1800)
        } else if (transcribe || this.recognition) {
          if (preferClient && transcribe && !reviewOnly && focusedNavigation(text) &&
              !clientCommands(text,true,{list:'projects'})) reviewOnly = true
          this.recognize(text, preferClient, transcribe, reviewOnly,preview,heardAt,observed,event.continuationMs,revision?.words)
        } else if(preferClient&&officeAttempt(text)){
          this.unconfirmedEdit(text,this.workContext().mode)
          this.displaySpeech('','请登录后用语音确认所指内容',1800)
        } else if(preferClient&&this.admitsUI(text,this.workContext().mode)){
          this.dispatch(text,true,true,undefined,{text,readOnly:true,preview,heardAt,binding:this.workspace?.current()})
        } else if(preferClient&&this.workspace&&(workCandidate(text,this.workContext().mode)||this.workspace.acceptsChoice?.(text))){
          this.unconfirmedEdit(text,this.workContext().mode)
          this.displaySpeech('','文档操作需要登录后的语音确认',1800)
        } else {
          if (this.view.recognition !== 'local') this.update({recognition:'fallback'})
          this.executeSpoken(text, preferClient)
        }
        break
      }
      case 'final': {
        if(this.onlineOrigin)return this.onlineResult(event.text)
        const text = this.utterance === 'cancelled'||this.utterance==='interrupted' ? '' : cleanSpeech(event.text)
        const hint = text ? finalSpeechHint(text) : '没听清，请再说一次'
        this.clearSpeech(hint)
        if (text && !hint) this.submit(text,true)
        break
      }
    }
  }

  private brakeOnSpeech(words:string, final = false) {
    if (this.game.active || !(this.task || this.recognition || this.pending.length) ||
        !this.execution.clientFocused?.() || !(interruptAtStart(words,final) || this.brake.revisedObjection(words,final))) return false
    this.utterance='interrupted'
    this.cue=undefined
    this.heardAt=this.markedAt=undefined
    this.editorAtSpeech=undefined
    this.workspace?.invalidateUndo?.()
    this.tableTopic=undefined
    this.cancelTasks()
    this.onStop()
    this.feedback({line:'已停止',client:true})
    this.update({running:false,message:'已停止',error:false})
    this.displaySpeech('','已停止，继续聆听',1400)
    return true
  }

  private abortRecognition() {
    this.brake.release()
    this.tableTopic=undefined
    this.recognition?.abort.abort()
    this.recognition = undefined
  }

  private recognize(local: string, preferClient: boolean, transcribe?: CommandTranscriber, reviewOnly = false,preview?:InterfaceCommand['preview'],heardAt?:number,observed?:LiveHearing,continuationMs?:number,revisionWords?:string) {
    const workspace=preferClient?this.workspace:undefined
    const initial=workspace?this.workContext():undefined
    // Some ports update their current state in place. Keep an immutable
    // snapshot of the four primitive identifiers across async recognition.
    const binding=initial?.binding && {...initial.binding}
    // Overlap at most two commands, but always consume final results
    // in speech order. Cancellation applies to both sockets and waiting clips.
    const queue = this.recognition ??= {abort:new AbortController(), tail:Promise.resolve(),
      lanes:[Promise.resolve(), Promise.resolve()], count:0}
    // A quick follow-up can start before the prior final arrives. This
    // provisional mode only admits audio, never authorizes a document.
    const names=namedModes(local)
    if(workspace&&names.length===1&&workAdmission(local,binding?.mode))
      this.recognition.candidate={mode:names[0]!,source:binding}
    if (queue.count >= 5) {
      transcribe?.discard?.()
      this.displaySpeech('', '语音识别繁忙，请稍后再说', 1400)
      return
    }
    this.displaySpeech(local)
    const revision = this.previewRevision
    const failureRevision = this.failureRevision
    const turn = this.view.turn
    queue.count++
    const signal = queue.abort.signal
    const expires = new AbortController()
    // A bound inspection may use the rest of the hosted stream's 5 s
    // deadline. A result in that grace period cannot drive the UI or write.
    const topicRead=this.followsTable(local,initial?.mode)
    // A fully specified left-rail shortcut is not asking about the
    // contents of a spreadsheet or deck merely because it names that app.
    const rail = railDestination(local)
    const inspection=!rail&&workspace&&binding&&(topicRead||workAdmission(local,binding.mode))&&inquiryOnly({text:local})
    // A complete selection may be admitted for review rather than treated
    // as a general command. Keep it tied to the one visible list option.
    const visibleOption = transcribe?.confirmChoice && visibleListSwitch(local, binding?.mode)
    const switchSound = visibleOption ? listedSpelling(local,binding?.mode) : undefined
    const form = transcribe?.confirmChoice && (fixedSearchReset(local, binding?.mode) ||
      !!visibleOption ||
      (binding?.mode === 'scheduled' && fixedTaskFilters(local)) ||
      (binding?.mode === 'integrations' && !!fixedCategory(local)))
    const library = transcribe?.confirmChoice && binding?.mode === 'knowledge' ? librarySpelling(local) : undefined
    const boundChoice = form || rail || (transcribe?.confirmChoice && fixedSidebars(local))
    const replacement=preferClient&&rejectedSelection(local)&&!inspection&&!observed?.office&&
      !initial?.following&&binding&&observed&&sameBinding(binding,observed.binding)&&replacementSelection(local)
    // The local correction has two complete readings but no hosted
    // fallback. Bind both options to one unchanged native selector.
    const checkRevision=!!revisionWords && !!this.clientUI?.visibleChoice
    const priorChoice=checkRevision ? priorRevisionTarget(revisionWords!, local) : undefined
    const priorScene=priorChoice ? this.clientUI?.visibleChoice?.(priorChoice) : undefined
    const stableRevision=()=>!checkRevision || (priorScene!==undefined && !!priorChoice &&
      this.clientUI?.visibleChoice?.(priorChoice)===priorScene && this.clientUI?.visibleChoice?.(local)===priorScene)
    const priorTab=replacement&&replacement.page===binding?.mode ? this.clientUI?.visibleChoice?.(replacement.before):undefined
    const targetTab=replacement&&priorTab!==undefined ? this.clientUI?.visibleChoice?.(replacement.after):undefined
    const reaffirmed = !!binding && !!observed && !observed.office && repeatedDecision(local)
    const pageAndTab = transcribe?.confirmChoice && publicTabPair(local)
    const scene = transcribe?.confirmChoice && binding && observed && !observed.office &&
      (boundChoice || library || reaffirmed || pageAndTab || reviewOnly && !focusedNavigation(local)) ? this.clientUI?.visibleChoice?.(local) : undefined
    const route = transcribe?.confirmChoice && this.execution.control && !reviewOnly ? fixedNavigation(local) : undefined
    const mayConfirm = (transcribe?.confirmChoice || transcribe?.localRevision) && preferClient && this.clientUI && !observed?.office &&
      (!visibleOption || scene !== undefined) &&
      (!pageAndTab || !this.clientUI.visibleChoice || scene !== undefined) &&
      (!reviewOnly || scene !== undefined || focusedNavigation(local)) && !inspection && !initial?.following && queue.count === 1 && !this.task && !this.pending.length &&
      !this.game.active && (!workspace || (observed && sameBinding(binding, observed.binding))) &&
      !interfaceVeto(local) && !protectedInterfaceRead(local) &&
      (route || ((fixedChoice(local) || (boundChoice && scene !== undefined)) && this.admitsUI(local,initial?.mode,true)))
    const tabPause = continuationMs && preferClient && scene !== undefined &&
      (visibleOption || fixedChoice(local))
    if (continuationMs && (tabPause || (mayConfirm && (route || (rail && scene !== undefined)))))
      this.brake.cadence(continuationMs, !!route)
    const paused=Date.now()
    const timeout = setTimeout(()=>expires.abort(),inspection?5000:recognitionWindow)
    const reading = AbortSignal.any([signal,expires.signal])
    const namedTab = transcribe?.matchSearch && namedTabSearch(local)
    const box = transcribe?.matchSearch && boxDictation(local)
    const searchControl = namedTab?.control ?? (box ? local : undefined)
    const searchScene = searchControl ? this.clientUI?.visibleChoice?.(searchControl) : undefined
    const verbScene = !searchControl && transcribe?.matchSearch && listSearchReading(local)
      ? this.clientUI?.visibleChoice?.(local) : undefined
    const mayCheckQuery = () => preferClient && this.clientUI && !this.game.active && !inspection && !initial?.following &&
      (!searchControl || (searchScene !== undefined && this.clientUI.visibleChoice?.(searchControl) === searchScene)) &&
      binding && (binding.mode === 'scheduled' || binding.mode === 'integrations') && observed && !observed.office &&
      sameBinding(observed.binding, binding) && sameBinding(binding, workspace?.current()) &&
      this.execution.clientFocused?.() && !this.task && !this.pending.length && this.view.turn === turn &&
      queue.count === 1 && failureRevision === this.failureRevision && revision === this.previewRevision
    const sidebar=transcribe?.confirmSidebar&&preferClient?sidebarCandidate(local):undefined
    const anchor=sidebar?this.clientUI?.visibleChoice?.(sidebar):undefined
    const stableSidebar=()=>!!sidebar&&anchor!==undefined&&this.clientUI?.visibleChoice?.(sidebar)===anchor&&
      binding&&observed&&!observed.office&&sameBinding(observed.binding,binding)&&sameBinding(binding,workspace?.current())&&
      !inspection&&!initial?.following&&!!this.execution.clientFocused?.()&&!this.game.active&&
      queue.count===1&&!this.task&&!this.pending.length&&this.view.turn===turn&&
      failureRevision===this.failureRevision&&revision===this.previewRevision
    let matchedSidebar=false
    let searchWitness: string | undefined
    let corroboratedVerb: string | undefined
    let disputedQuery = false
    let disputedAmount = false
    const result = queue.lanes.shift()!.then(async () => {
      if (reading.aborted || this.disposed) { transcribe?.discard?.(); return }
      if (!transcribe) return
      // A transport which ignores abort must not block the next sentence.
      let cancel!: () => void
      const stopped = new Promise<undefined>(resolve => { cancel = () => resolve(undefined) })
      reading.addEventListener('abort',cancel,{once:true})
      try {
        if (transcribe.localRevision) {
          if (!mayConfirm || !stableRevision()) { transcribe.discard?.(); return '' }
          return await Promise.race([transcribe(reading), stopped]) === local ? localPair : ''
        }
        if (mayConfirm) {
          const accepts = library && switchSound ? (s:string)=>library(s)||switchSound(s) : library ?? switchSound
          return await confirmChoiceFirst(transcribe,local,reading,stopped,scene !== undefined ? accepts : undefined)
        }
        const transcript = transcribe(reading)
        // A “看表格，把…” prefix keeps the read-only timeout. For a
        // complete row assignment on the same sheet, also gather the
        // independent numeric reading. Late results stay read-only.
        const reviewRow = inspection && !topicRead && !observed?.office &&
          binding?.mode === 'spreadsheet' && needsRowReview(local)
        const check = transcribe.amountConflict && (!inspection || reviewRow) && !initial?.following &&
          (binding?.mode === 'research' || binding?.mode === 'spreadsheet') &&
          observed && sameBinding(binding, observed.binding) && !this.game.active && this.execution.clientFocused?.()
          ? transcribe.amountConflict(reading).catch(() => false) : undefined
        const hosted = await Promise.race([transcript.catch(() => undefined),stopped])
        if (check && await Promise.race([check,stopped])) {
          disputedAmount = true
          return ''
        }
        if (sidebar && transcribe.confirmSidebar && hosted && sidebarWords(hosted)===sidebar &&
            !reading.aborted && stableSidebar() && !interfaceVeto(local) && !interfaceVeto(hosted) &&
            !protectedInterfaceRead(local) && !protectedInterfaceRead(hosted)) {
          const yes = await Promise.race([transcribe.confirmSidebar(hosted,reading).catch(()=>false),stopped])
          matchedSidebar=!!yes&&!reading.aborted
        }
        if (hosted && transcribe.matchSearch && !reading.aborted &&
            (searchControl || verbScene!==undefined || /搜|查找/u.test(local)) && mayCheckQuery()) {
          const verb = verbScene!==undefined && disputedSearchVerb(local,hosted)
          const terms = namedTab ? disputedTabSearch(local,hosted) :
            box ? disputedBoxSearch(local,hosted) : pairedListTerms(local,hosted)
          if ((terms || verb || reviewListEnding(local,hosted)) && !interfaceVeto(local) && !interfaceVeto(hosted) &&
              !protectedInterfaceRead(local) && !protectedInterfaceRead(hosted)) {
            const matched = await Promise.race([transcribe.matchSearch(local,hosted,reading).catch(() => undefined), stopped])
            if (matched === 'conflict') disputedQuery = true
            else if (matched && !reading.aborted && mayCheckQuery()) {
              if (verb && matched===verb.canonical) corroboratedVerb=verb.term
              else if (terms && terms.device!==terms.hosted) searchWitness=terms[matched]
            }
          }
        }
        return hosted
      }
      catch { return undefined }
      finally { reading.removeEventListener('abort',cancel) }
    })
    queue.lanes.push(result.then(() => {}))
    queue.tail = queue.tail.then(async () => {
      const cloud = await result
      const objection = this.brake.pending
      if (objection) await objection
      if (signal.aborted || this.disposed) return
      // A commanded destination may have been lost before dispatch. Only
      // the next unqualified lookup depends on it. Check in speech order,
      // after queued navigation, and never run past the recognition deadline.
      const previousList=this.listGoal
      this.listGoal=undefined
      if(preferClient&&binding&&!observed?.office&&this.clientUI){
        const other=typeof cloud==='string'?cloud:''
        const a=spokenDestination(local),b=spokenDestination(other)
        const mode=a&&b&&a!==b?'unresolved':a??b
        if(mode&&mode!==binding.mode&&['scheduled','integrations','knowledge'].includes(binding.mode)){
          this.listGoal={mode,expires:Date.now()+7000}
        }else if(!mode&&previousList&&previousList.expires>(heardAt??paused)&&
            (detachedSearch(local)||detachedSearch(other))&&!(other&&(stopCommand(other)||endListening(other)))){
          const active=this.activeUI&&this.draining
          if(active&&!reading.aborted)await new Promise<void>(resolve=>{
            const done=()=>{reading.removeEventListener('abort',done);resolve()}
            reading.addEventListener('abort',done,{once:true})
            active.then(done,done)
          })
          if(signal.aborted||this.disposed)return
          if(this.workspace?.current()?.mode!==previousList.mode){
            this.failureRevision++
            if(revision===this.previewRevision)this.displaySpeech('','目标列表还没打开，请说清页面和搜索词',2300)
            return
          }
        }
      }
      const opening=this.activeWork?.opening??this.pending[0]?.work?.opening
      const following=initial?.following??(opening&&sameBinding(opening.source,binding)?opening:undefined)
      const mode=following?.mode??initial?.mode
      if (expires.signal.aborted) {
        if(workspace)this.unconfirmedEdit(local,mode)
        this.execution.clearContext?.()
        this.failureRevision++
        if (revision===this.previewRevision) this.displaySpeech('', '识别超时，已跳过这句话', 1800)
        return
      }
      clearTimeout(timeout)
      if (disputedQuery) {
        this.execution.clearContext?.()
        this.failureRevision++
        if (revision === this.previewRevision) this.displaySpeech('', '没听清关键词，已保留原搜索。请再说一遍', 2200)
        return
      }
      if (disputedAmount) {
        this.unconfirmedEdit(local, mode)
        this.failureRevision++
        if (revision === this.previewRevision) this.displaySpeech('', '末尾数字没听准，未操作。请重说完整数值，尺寸请带上像素', 2800)
        return
      }
      if (cloud === localPair) {
        // Never redirect an early result to a desktop task, office command,
        // previous clarification, or a newly focused session.
        if (!this.clientUI || !this.execution.clientFocused?.() || following || this.game.active ||
            this.task || this.pending.length || this.view.turn !== turn || this.failureRevision !== failureRevision ||
            !stableRevision() || (scene !== undefined && scene !== this.clientUI.visibleChoice?.(local)) ||
            !sameBinding(binding,workspace?.current()) || (!route && !this.admitsUI(local,mode,true))) {
          this.failureRevision++
          if (revision===this.previewRevision) this.displaySpeech('', '页面或任务已变化，请重新说一遍', 1800)
          return
        }
        this.update({recognition:'paired'})
        if (revision===this.previewRevision) this.displaySpeech(local,undefined,240)
        if (route) this.dispatch(local,true,true,undefined,undefined,{...route,origin:binding})
        else this.dispatch(local,true,true,undefined,{text:local,local,preview,heardAt,binding,readOnly:false})
        return
      }
      if (transcribe?.localRevision) {
        this.failureRevision++
        if (revision === this.previewRevision) this.displaySpeech('', '没有听清改口，请只说最终要选的标签', 1800)
        return
      }
      if (cloud === undefined) this.update({recognition:this.view.recognition === 'local' ? 'local' : 'fallback'})
      else if (cloud) this.update({recognition:'cloud',cloudTurn:turn,cloudResults:(this.view.cloudResults ?? 0)+1})
      const spoken=cloud&&withoutAddress(cleanSpeech(cloud),preferClient)
      // A refused tab must never reach the one-label matcher. A late
      // fallback, a missing peer or a page pulse cannot select either.
      if(preferClient&&!observed?.office&&(rejectedSelection(local)||spoken&&rejectedSelection(spoken))){
        const peer=spoken&&replacementSelection(spoken)
        if(!replacement||!peer||replacement.words!==peer.words||targetTab===undefined||targetTab!==priorTab||
            !this.clientUI||!this.execution.clientFocused?.()||following||this.game.active||
            this.task||this.pending.length||this.view.turn!==turn||this.failureRevision!==failureRevision||
            revision!==this.previewRevision||!sameBinding(binding,workspace?.current())||
            priorTab!==this.clientUI.visibleChoice?.(replacement.before)||targetTab!==this.clientUI.visibleChoice?.(replacement.after)||
            !this.admitsUI(replacement.after,mode,true)){
          this.failureRevision++
          if(revision===this.previewRevision)this.displaySpeech('','没有确认改口后的选项，已保留原选择',1800)
          return
        }
        const text=replacement.after
        this.dispatch(text,true,true,undefined,{text,local:text,preview,heardAt,binding,readOnly:false})
        return
      }
      if (preferClient && spoken && unfinishedStep(spoken)) {
        this.failureRevision++
        this.unconfirmedEdit(local,mode)
        if (revision===this.previewRevision) this.displaySpeech('', '后半句没听完整，请重新说一遍', 1800)
        return
      }
      if (preferClient && spoken && !observed?.office && lostSidebarScope(local, spoken) &&
          !stopCommand(spoken) && !endListening(spoken)) {
        this.failureRevision++
        if (revision===this.previewRevision) this.displaySpeech('', '左右两侧的指令没听全，保留原状', 1800)
        return
      }
      // A disputed sidebar reading has no fallback to the model,
      // desktop execution, another window or the preceding utterance.
      if (sidebar) {
        if (!matchedSidebar || following || !stableSidebar() || !this.admitsUI(sidebar,mode,true)) {
          this.failureRevision++
          if (revision===this.previewRevision) this.displaySpeech('', '没能核对侧栏和动作，已保留原状',1800)
          return
        }
        this.displaySpeech(sidebar,undefined,240)
        this.dispatch(sidebar,true,true,undefined,{text:sidebar,local:sidebar,preview,heardAt,binding,readOnly:false})
        return
      }
      const lateRead=!!inspection&&Date.now()-paused>=recognitionWindow
      if(lateRead&&(!spoken||!sameBinding(binding,workspace.current())||!this.admitsWork(spoken,mode)||
         !inquiryOnly({text:spoken})||following)){
        if(revision===this.previewRevision)this.displaySpeech('','未确认只读请求，已跳过',1800)
        return
      }
      // A referenced document object cannot fall through to a toolbar,
      // the editor's unrelated selection or external desktop automation.
      if(observed?.office||preferClient&&(officeAttempt(local)||officeAttempt(spoken||''))){
        const work:WorkRequest={text:spoken||'',local,binding,observed,readOnly:lateRead||failureRevision!==this.failureRevision}
        if(!workspace||!observed||!spoken||!this.execution.clientFocused?.()||following||
          !sameBinding(binding,workspace.current())||!officeAgreement(work)){
          this.unconfirmedEdit(local,mode)
          this.failureRevision++
          if(revision===this.previewRevision)this.displaySpeech('','未确认同一个文档对象或内容，已跳过',1800)
          return
        }
        if(revision===this.previewRevision)this.displaySpeech(spoken,undefined,240)
        this.dispatch(spoken,true,true,work)
        return
      }
      if (preferClient && (pageReview(local) || (spoken && pageReview(spoken)))) {
        const match = spoken && samePageRequest(local, spoken, binding?.mode)
        // “从…转到表格里看一下” can sound like a spreadsheet question.
        // Only the complete pair of named pages, confirmed on both paths
        // with the actual source, can settle that ambiguity.
        if (match && observed && binding && !following && !lateRead &&
            (!inspection || match.from === binding.mode) && !this.game.active &&
            this.execution.control && this.execution.clientFocused?.() && sameBinding(observed.binding,binding) &&
            sameBinding(binding, workspace?.current()) && !this.task && !this.pending.length && queue.count === 1 &&
            this.failureRevision === failureRevision && this.view.turn === turn && this.previewRevision === revision) {
          this.displaySpeech(match.exact,undefined,240)
          this.dispatch(match.exact,true,true,undefined,undefined,{...match.route,origin:binding})
        } else {
          this.failureRevision++
          if (revision === this.previewRevision) this.displaySpeech('','未确认要打开的页面，请重新指定',1800)
        }
        return
      }
      // An addressed office question is restricted to the same visible
      // document. A different intent on either path cannot turn it into a click.
      const check = preferClient && inspectionProof(local)
      if (check || (preferClient && spoken && inspectionProof(spoken))) {
        const sheet = mode==='spreadsheet' && gridInspection(local)
        const other = sheet && spoken && gridInspection(spoken)
        const agreement = sheet && other && alignTableNames(other,sheet)
        if (!workspace || !spoken || !this.execution.clientFocused?.() ||
            !sameBinding(binding,workspace.current()) || (!check || check !== inspectionProof(spoken)) && !sameDeckCheck(spoken,local) && !agreement ||
            !this.admitsWork(local, mode) || !this.admitsWork(spoken, mode)) {
          if (revision===this.previewRevision) this.displaySpeech('','未确认同一个文档问题，请重说',1800)
          return
        }
        this.dispatch(spoken,true,true,{text:spoken,local,binding,following,observed,readOnly:true})
        return
      }
      // Keep UI queries out of the document and external desktop planners.
      // Both readings are independently parsed against the same live view.
      const verb = preferClient && spoken && (mode==='scheduled'||mode==='integrations') &&
        disputedSearchVerb(local,spoken)
      if (verb) {
        // This evidence can only fill the local query. Never route an
        // uncertain verb to navigation, general desktop or document actions.
        if (corroboratedVerb!==verb.term || verbScene===undefined || following || !mayCheckQuery() ||
            this.clientUI?.visibleChoice?.(local)!==verbScene || interfaceVeto(local) || interfaceVeto(spoken) ||
            protectedInterfaceRead(local) || protectedInterfaceRead(spoken)) {
          this.failureRevision++
          if (revision===this.previewRevision) this.displaySpeech('','未确认搜索操作，保留当前列表',1800)
          return
        }
        const original=verb.canonical==='device'?local:spoken
        this.displaySpeech(original,undefined,240)
        this.dispatch(original,true,true,undefined,{text:spoken,local,preview,binding,
          searchWitness:verb.term,searchScene:verbScene,readOnly:false})
        return
      }
      const guiding=!!(guideIntent(local)||spoken&&guideIntent(spoken))
      const pointing=!!(controlIntent(local)||guideReference(local)||spoken&&(controlIntent(spoken)||guideReference(spoken)))
      const repeat = reaffirmed && scene !== undefined && spoken && matchingDecision(local,spoken) &&
        !following && this.view.turn === turn && !this.task && !this.pending.length &&
        failureRevision === this.failureRevision && sameBinding(observed?.binding,binding) &&
        sameBinding(binding,workspace?.current()) && this.clientUI?.visibleChoice?.(local) === scene
      const spelling = spoken && switchSound?.(spoken)
      if (spelling && (!preferClient || guiding || following || lateRead || inspection || !binding || !observed ||
          scene === undefined || this.clientUI?.visibleChoice?.(local) !== scene ||
          !sameBinding(binding,observed.binding) || !sameBinding(binding,workspace?.current()) ||
          this.task || this.pending.length || this.view.turn !== turn || this.failureRevision !== failureRevision ||
          interfaceVeto(local) || interfaceVeto(spoken) || protectedInterfaceRead(local) || protectedInterfaceRead(spoken))) {
        this.failureRevision++
        if (revision === this.previewRevision) this.displaySpeech('', '未确认原来的列表和选项，未切换', 1800)
        return
      }
      const confirmedFilter = !pointing && !guiding && !following && !lateRead && preferClient && spoken &&
        binding && observed && sameBinding(observed.binding,binding) && sameBinding(binding,workspace?.current()) &&
        !this.task && !this.pending.length && failureRevision === this.failureRevision && this.view.turn === turn &&
        pairedFilterRequest(local,spoken,mode)
      const paired=!guiding&&this.clientUI&&preferClient&&!lateRead&&spoken&&
        !interfaceVeto(spoken)&&!interfaceVeto(local)&&(repeat || spelling ? local : confirmedFilter || pairedControl(local,spoken) || (!pointing && pairedPanel(spoken,local)))
      if(this.clientUI&&preferClient&&!lateRead&&!(spoken&&(stopCommand(spoken)||endListening(spoken)))&&
          (paired||this.admitsUI(local,mode)||spoken&&this.admitsUI(spoken,mode))){
            const read = !guiding && !pointing && spoken && pairedInspection(spoken, local, mode)
            const lookup = !guiding && !pointing && spoken && (mode === 'integrations' || mode === 'scheduled') &&
              observed && sameBinding(observed.binding,binding) && !interfaceVeto(local) && !interfaceVeto(spoken) &&
              repeatedLookup(local,spoken)
            const arrival=observed?.arrival
            const afterNavigation=!!(arrival&&binding&&spoken&&!observed?.office&&!following&&!guiding&&!inspection&&
              arrival.turn+1===turn&&turn===this.view.turn&&Date.now()-arrival.at<4500&&
              !this.task&&!this.pending.length&&failureRevision===this.failureRevision&&
              sameBinding(arrival.binding,binding)&&sameBinding(binding,workspace?.current())&&
              this.clientUI.listScene?.()===arrival.scene&&
              this.clientUI.visibleChoice?.(local)!==undefined&&this.clientUI.visibleChoice?.(spoken)!==undefined&&
              listOption(local,binding.mode)&&listOption(local,binding.mode)===listOption(spoken,binding.mode))
            if (
              !spoken ||
              !this.execution.clientFocused?.() ||
              (observed && !sameBinding(observed.binding,binding) && !following && !afterNavigation && (rail || fixedChoice(local))) ||
              (!lookup && (!this.admitsUI(paired || local, mode, true) ||
                !this.admitsUI(paired || read || spoken, mode, true)))
            ) {
              this.failureRevision++
              this.clientUI.unconfirmedList?.(local,binding)
              if (revision === this.previewRevision) this.displaySpeech('', '未确认客户端操作，已跳过', 1800)
              return
            }
            const witness = searchWitness && mayCheckQuery() ? searchWitness : undefined
            if (revision === this.previewRevision) this.displaySpeech(spoken, undefined, 240)
            // Carry the stricter intent across every executor, including the
            // native document and canvas paths which run before list planning.
            const readOnly =
              guiding ||
              !!read ||
              !!protectedInterfaceRead(spoken) ||
              !!protectedInterfaceRead(local) ||
              failureRevision !== this.failureRevision
            const pixels=mode==='research'&&!readOnly&&!paired&&!pointing&&!following&&
              observed&&!observed.office&&workspace&&sameBinding(observed.binding,binding)&&
              sameBinding(binding,workspace.current())&&transcribe?.pixelsConfirmed?.(local,spoken)
            this.dispatch(spoken, true, true, undefined, {
              ...(pixels?{pixelUnits:true as const}:{}),
              text: paired || read || spoken,
              local: paired || local,
              ...(witness && !readOnly && !paired && !pointing ? {searchWitness: witness, searchScene} : {}),
              preview,
              ...(guiding||pointing?{heardAt}:{}),
              // A lookup can start before the previous filter returns, yet
              // its transcript arrives after the failure. Keep the onset
              // for a veto only, separate from any pointing reference.
              ...(!guiding&&!pointing&&heardAt!==undefined&&
                (detachedSearch(local)||detachedSearch(spoken))?{unscopedSearchAt:heardAt}:{}),
              readOnly,
              binding,
            })
            return
          }
      // A withdrawn or incomplete page search belongs to the UI only.
      // Do not reinterpret its words as a document edit or app name.
      if (preferClient && !(spoken && (stopCommand(spoken) || endListening(spoken))) &&
          (namesDestinationQuery(local) || (spoken && namesDestinationQuery(spoken)))) {
        if (revision === this.previewRevision) this.displaySpeech('', '没有确认完整的页面和搜索条件，未操作', 1800)
        return
      }
      if(workspace&&!(spoken&&(stopCommand(spoken)||endListening(spoken)))&&
          (topicRead||workCandidate(local,mode)||mode==='spreadsheet'&&reviewSeriesCue(local)||workspace.acceptsChoice?.(local)||spoken&&(this.followsTable(spoken,mode)||workCandidate(spoken,mode)||workspace.acceptsChoice?.(spoken)))){
        // Content cannot fall through to generic desktop automation, even
        // after a failed recognition, a changed target or a disputed verb.
        const corroborated=spoken&&mode==='spreadsheet'&&binding?.mode===mode&&!following&&!lateRead&&
          !deniedWork(local)&&sameBinding(binding,workspace.current())&&matchingSeriesCue(spoken,local)
        if(!spoken||!this.execution.clientFocused?.()||
            (!this.admitsWork(local,mode)&&!corroborated)||!this.admitsWork(spoken,mode)){
          this.unconfirmedEdit(local,mode)
          if(!deniedWork(local))this.failureRevision++
          if(revision===this.previewRevision)this.displaySpeech('','未确认文档操作，已跳过',1800)
          return
        }
        if(revision===this.previewRevision)this.displaySpeech(spoken,undefined,240)
        if(topicRead&&(!this.followsTable(spoken,mode)||!sameBinding(binding,workspace.current())))return
        if(!topicRead&&binding?.mode==='spreadsheet'&&sameBinding(binding,workspace.current())){
          const subjects=[...new Set([...tableSubjects(spoken),...tableSubjects(local)])]
          this.tableTopic=subjects.length?{binding,subjects,expires:Date.now()+30_000}:undefined
        }
        const modes=namedModes(spoken)
        const opening:WorkTransition|undefined=!following&&modes.length===1&&modes[0]!==binding?.mode?
          {mode:modes[0]!,source:binding}:undefined
        const next:WorkRequest={text:spoken,local,binding,opening,following,observed,readOnly:!!(topicRead||lateRead)}
        if(mode==='spreadsheet'&&!opening&&!following&&!next.readOnly&&observed&&!observed.office&&
           sameBinding(observed.binding,binding)&&sameBinding(binding,workspace.current())&&
           this.failureRevision===failureRevision){
          if(transcribe?.rowConfirmed?.(local,spoken))next.reviewedRow=true
          else if(transcribe?.headerConfirmed?.(local,spoken))next.reviewedHeader=true
        }
        if(failureRevision!==this.failureRevision&&
           !(this.scopeMiss?.revision===this.failureRevision&&failureRevision+1===this.failureRevision&&
             sameBinding(binding,workspace.current())&&independentWork(next,this.scopeMiss.binding,this.scopeMiss.question,this.scopeMiss.fields)))next.readOnly=true
        this.dispatch(spoken,true,true,next)
        return
      }
      let text = cloud === undefined ? (reviewOnly ? undefined : local) : confirmedTranscript(local,cloud,preferClient)
      // A complete local and hosted reading can still disagree about
      // the side or direction after the fast acoustic check abstains.
      // Neither reading may redirect the other to a different panel.
      if(preferClient&&route&&typeof route.target==='object'&&spoken){
        const peer=fixedNavigation(spoken)?.target
        if(peer){
          if(typeof peer!=='object'||route.target.panel!==peer.panel||route.target.open!==peer.open){
            this.failureRevision++
            if(revision===this.previewRevision)this.displaySpeech('','面板或展开方向不一致，已保留原状',1800)
            return
          }
          if(mayConfirm&&text){
            if(!binding||!observed||following||!stableRevision()||!this.execution.clientFocused?.()||
                this.game.active||this.task||this.pending.length||!sameBinding(observed.binding,binding)||
                !sameBinding(binding,workspace?.current())||this.failureRevision!==failureRevision||
                this.view.turn!==turn||revision!==this.previewRevision){
              this.failureRevision++
              if(revision===this.previewRevision)this.displaySpeech('','当前界面已变化，请重新指定面板',1800)
              return
            }
            this.displaySpeech(text,undefined,240)
            this.dispatch(text,true,true,undefined,undefined,{...route,origin:binding})
            return
          }
        }
      }
      const resolved = text && (stopCommand(text) || endListening(text) || clientCommands(text,preferClient))
      if (cloud && preferClient && !resolved && this.execution.clientFocused?.()) {
        // A broad verb can also look like an external desktop task. If both
        // readings agree on explicit Odyssey controls, resolve those before
        // handing the user's words to a general-purpose agent.
        // ASR sometimes inserts a question mark after the imperative
        // particle 吧/呗. Require the other reading to independently
        // resolve it. Never strip a question word or relax creation.
        const reading = cloud.replace(/(?<=[吧呗])[?？]/gu,'，').replace(/，$/u,'')
        const agreed = agreeOnNavigation(local,reading) ?? deterministicClientPlan(local,reading)
        if (agreed && independentNavigation({text:agreed,preferClient})) text = agreed
        else if (reviewOnly) {
          text = await this.resolveNavigation(local,cloud,revision,signal)
          if (signal.aborted || this.disposed) return
        }
      }
      if (reviewOnly && text && !stopCommand(text) && !endListening(text) &&
          (!this.execution.clientFocused?.() || !clientCommands(text,true))) text = undefined
      const current = revision === this.previewRevision
      if (!text) {
        // Briefly show the disputed reading in the panel so the user can
        // rephrase it. Never overwrite newer live speech or save it as a task.
        if (current) this.displaySpeech('', cloud ? '未执行 · ' + cleanSpeech(cloud).slice(0,64) : '未确认指令，未执行', 2200)
        return
      }
      if (stopCommand(text) || endListening(text)) this.abortRecognition()
      if (endListening(text)) return this.endListening()
      if (failureRevision !== this.failureRevision && !stopCommand(text) && !independentNavigation({text,preferClient})) {
        if (current) this.displaySpeech('', '上一步未完成，请重新指定目标', 1800)
        return
      }
      this.executeSpoken(text,preferClient,current)
    }).catch(() => {
      // The tail is also the starting point for later utterances. Reject
      // just this turn, make queued edits ineligible, and never retry it as
      // desktop automation. Do not expose the transcript or provider error.
      if (signal.aborted || this.disposed) return
      this.failureRevision++
      this.tableTopic = undefined
      this.workspace?.invalidateUndo?.()
      this.workspace?.clearChoice?.()
    this.clientUI?.clearChoice?.()
      this.execution.clearContext?.()
      if (revision === this.previewRevision) this.displaySpeech('', '未能核对这条指令，已跳过。可以继续说话', 2200)
    }).finally(() => {
      clearTimeout(timeout)
      queue.count--
      if (!queue.count && this.recognition === queue) this.recognition = undefined
    })
  }

  // A planner can only select commands grounded in both readings. The
  // answer itself must never reach the execution or desktop control path.
  private async resolveNavigation(local:string, cloud:string, revision:number, signal:AbortSignal) {
    const prompt = clientPlanPrompt(cloud)
    if (!prompt || !canPlanClient(local) || !this.planNavigation || !this.execution.clientFocused?.()) return
    if (revision === this.previewRevision) this.update({partial:'',speechHint:'正在理解操作…'})
    const limit = AbortSignal.any([signal, AbortSignal.timeout(2500)])
    try {
      const answer = await this.planNavigation(prompt, limit)
      if (limit.aborted || !this.execution.clientFocused?.()) return
      const command = parseClientPlan(cloud,answer)
      if (command && command === parseClientPlan(local,answer)) return command
    } catch { /* An unavailable planner is not permission to guess. */ }
  }

  private executeSpoken(text: string, preferClient: boolean, preview = true) {
    const send = sendRequestKey(text)
    if (send && this.view.running && send === this.lastSend) {
      if (preview) this.displaySpeech('', '正在处理，未重复发送', 1600)
      return
    }
    this.lastSend = send
    if (preview) this.displaySpeech(stopCommand(text) ? '' : text,undefined,240)
    this.dispatch(text,true,preferClient)
  }

  submit(value: string, voiceFinal=false) {
    if (!this.capture) this.dispatch(withoutAddress(value.trim(),this.execution.clientFocused?.()??false),voiceFinal?'final':false)
  }

  // Manual input owns the client. Cancel late cloud finals, queued steps
  // and list references together, but continue listening for a new request.
  sceneChanged(reason: 'obscured'|'moved') {
    this.clientUI?.clearChoice?.()
    if(this.onlineOrigin)return this.takeOver('当前页面已切换，请重新指定目标')
    if (!this.task && !this.pending.length && !this.recognition && !this.hearingCommand &&
      this.view.speech !== 'transcribing' && this.loudFrames < 2) return
    this.takeOver(reason==='obscured'?'检测到弹窗，已停止操作':'当前页面已切换，请重新指定目标')
  }

  takeOver(hint = '检测到手动操作，已让出控制') {
    if(this.onlineOrigin){
      this.endListening()
      this.update({message:hint,error:false})
    }
    this.onlineUI?.clearChoice()
    this.clientUI?.clearChoice?.()
    // A short command can reach the end-of-speech state before its first
    // partial. Its delayed transcript still belongs to the old interaction.
    const phrase = this.hearingCommand || this.utterance==='interrupted'|| this.loudFrames>=2 ||
      (this.view.speech === 'transcribing' && this.utterance !== 'cancelled')
    const busy = this.task || this.pending.length || this.recognition || phrase
    if (phrase) this.utterance = 'cancelled'
    if (this.game.active) this.game.release()
    this.execution.clearContext?.()
    this.workspace?.invalidateUndo?.()
    if(this.view.workResults)this.update({message:'',workResults:undefined,error:false})
    if (!busy) {this.feedback();return}
    this.cancelTasks()
    this.feedback({line:hint,client:true})
    this.onStop()
    this.displaySpeech('', hint, 1600)
    this.update({running:false,error:false,message:''})
  }

  gameRejected() {
    if (this.game.active) {
      this.game.release()
      this.update({message:'当前游戏状态不支持该动作'})
    }
  }

  private cancelTasks(keepVoiceReference = false, keepChoice=false, retainBoard=false) {
    this.listGoal=undefined
    this.recentList=undefined
    if(this.task)this.feedback()
    if(!keepChoice)this.clientUI?.clearChoice?.(retainBoard)
    if(!keepChoice)this.onlineUI?.clearChoice()
    this.pending = []
    this.planning.abort()
    this.planning = new AbortController()
    this.abortRecognition()
    this.lastSend = ''
    if (!keepVoiceReference) this.intent.reset()
    this.task?.abort()
    if(this.view.workResults)this.update({workResults:undefined,message:''})
  }

  private dispatch(text: string, source: boolean|'final', preferClient = this.execution.clientFocused?.(), work?: WorkRequest,ui?:InterfaceCommand,navigation?:ConfirmedNavigation) {
    // Terminal microphone submissions share the typed command queue, but
    // only speech may request a spelling check against visible results.
    const spoken=source===true
    if (this.disposed || !text) return
    if (this.game.active || this.game.recognizes(text)) {
      // Keep the speaker's level reference across a run of game commands.
      this.cancelTasks(true)
      const message=this.game.handle(text)
      this.update({running:false,message:message ?? '',error:false})
      return
    }
    if (stopCommand(text)) {
      this.cancelTasks()
      this.onStop()
      this.feedback({line:'已停止',client:false})
      this.update({running:false, message:'已停止', error:false})
      return
    }
    if (text.length > 2000) return this.update({error:true, message:'指令过长，请分段操作'})
    if (!spoken) this.cancelTasks(false,!!preferClient&&!!this.clientUI?.acceptsChoice?.(text),!!preferClient && !this.task)
    this.latest = text
    // Keep the window context at the end of dictation. An earlier task may
    // move focus before a queued Odyssey command gets its turn.
    if(!spoken && preferClient && this.admitsUI(text,this.workContext().mode))ui={text,binding:this.workspace?.current(),...(source==='final'&&{voiceFinal:true})}
    if(!spoken && preferClient && this.workspace && !ui) {
      const binding=this.workspace.current()
      if(officeAttempt(text)||workCandidate(text,binding?.mode)||this.workspace.acceptsChoice?.(text))work={text,binding}
    }
    if(!work)this.workspace?.clearChoice?.()
    if(!ui)this.clientUI?.clearChoice?.()
    const chained=(work||ui)&&(this.activeWork||this.activeUI)&&!this.task?.signal.aborted
    const message=chained?'已排队 · '+(this.pending.length+1)+' 项 · '+text:text
    this.update({running:true,message,error:false,workResults:chained?this.view.workResults:undefined})
    this.recentList=undefined
    const voice=spoken && preferClient && this.capture && this.view.turn && !work && (ui || navigation || fixedNavigation(text) || singleListTarget(text))
      ? {capture:this.capture,turn:this.view.turn} : undefined
    this.pending.push({ text, preferClient, work, ui, navigation, voice })
    if(work && this.activeWork && this.pending.length<=2)this.workspace?.prepare?.(work,this.planning.signal)
    this.forwardSpeech()
    this.startDrain()
  }

  // While the model is working, send speech straight into its next step.
  // Only setup, a target switch or cancellation needs a separate run.
  private forwardSpeech() {
    if (!this.task || this.task.signal.aborted || this.activeWork || this.activeUI) return
    while (this.pending.length) {
      const { text, preferClient, work, ui } = this.pending[0]!
      if (work || ui || preferClient && this.clientUI || clientCommands(text, preferClient) || !this.execution.steer?.(text,preferClient)) break
      this.pending.shift()
    }
  }

  private async navigateConfirmed(route: ConfirmedNavigation, signal: AbortSignal) {
    // Pass a typed destination directly to the renderer acknowledgement
    // path. Never reinterpret this utterance through the desktop planner.
    if (!this.execution.control || !sameBinding(route.origin, this.workspace?.current()))
      throw Error('页面已变化，请重新指定目标')
    await this.execution.control(route.target, signal)
    return route.message
  }

  private startDrain() {
    if (this.draining || !this.pending.length) return
    this.draining = Promise.resolve().then(async () => {
      while (this.pending.length) {
        const { text, preferClient, work, ui, navigation, voice, online } = this.pending.shift()!
        const task = this.task = new AbortController()
        this.activeWork = work
        this.activeUI=!!(ui || navigation)
        this.runningOnline=!!online
        const client = !!(ui || work || preferClient)
        const slow = this.reply
          ? setTimeout(() => {
              if (this.task === task && !task.signal.aborted && !this.pending.length)
                this.feedback({ line: '正在核对…', client, progress: true })
            }, 450)
          : undefined
        const next = this.pending[0]?.work
        if(work && next)this.workspace?.prepare?.(next,this.planning.signal)
        try {
          const progress = (label:string) => {
            if (!task.signal.aborted && !this.pending.length) this.update({message:label + ' · ' + this.latest})
          }
          const from=voice&&this.clientUI?.listScene?this.workspace?.current():undefined
          const origin=from&&listMode(from.mode)?{...from}:undefined
          const previousScene=origin&&this.clientUI?.listScene?.()
          if(online && ((!navigation&&!ui)||!this.execution.clientFocused?.()))throw Error('当前页面已切换，未执行在线指令')
          const result = navigation ? await this.navigateConfirmed(navigation,task.signal)
            : ui ? await (online?this.onlineUI!:this.clientUI!).run(ui,task.signal,progress)
            : work ? await this.workspace!.run(work,task.signal,progress)
            : await this.execution.run(text, task.signal, progress, () => this.forwardSpeech(), preferClient)
          if(!task.signal.aborted){
            if (voice && voice.capture === this.capture && voice.turn === this.view.turn &&
                !this.pending.length && this.execution.clientFocused?.()) {
              const current=this.workspace?.current()
              const next=this.editorAtSpeech
              if(next&&!next.office&&origin&&current&&current.mode!==origin.mode&&listMode(origin.mode)&&
                  sameBinding(next.binding,origin)&&origin.ownerAccountId===current.ownerAccountId&&
                  !ui?.readOnly&&current.mode===singleListTarget(text)&&
                  (!ui?.local||current.mode===singleListTarget(ui.local))){
                const scene=this.clientUI?.listScene?.()
                if(scene!==undefined&&previousScene!==undefined&&scene!==previousScene)next.arrival={binding:{...current},scene,turn:voice.turn,at:Date.now()}
              }
              if (current && (current.mode === 'knowledge' || current.mode === 'integrations'))
                this.recentList={binding:{...current},turn:voice.turn,expires:Date.now()+12000}
            }
            this.feedback({line:result,client})
            if(work||ui)this.workResult(result)
            else if(!this.pending.length)this.update({running:false,message:result,error:false,workResults:undefined})
          }
        } catch (error) {
          if (!task.signal.aborted) {
            if (error instanceof ManualTakeover) { this.takeOver(); continue }
            if(online&&navigation)this.onlineUI?.unconfirmedList(text,navigation.origin)
            this.failureRevision++
            // Only a scope miss or verified, unchanged field/read may leave a
            // separately addressed assignment eligible. Never release an
            // existing read-only restriction or a failed save/transition.
            this.scopeMiss = (error instanceof UnresolvedWorkScope || error instanceof UnansweredRead || error instanceof UnappliedField) && work?.binding &&
              (!work.readOnly || (error instanceof UnansweredRead && clearQuestion(work))) &&
              !work.opening && !work.following && !work.observed?.office &&
              sameBinding(work.binding,this.workspace?.current())
              ? {revision:this.failureRevision,binding:work.binding,question:error instanceof UnansweredRead,fields:error instanceof UnappliedField} : undefined
            this.pending = this.pending.filter(item=>{
              if(item.ui){item.ui.readOnly=true;return true}
              if(work && item.work){
                if(!this.scopeMiss||!independentWork(item.work,this.scopeMiss.binding,this.scopeMiss.question,this.scopeMiss.fields))item.work.readOnly=true
                return true
              }
              return independentNavigation(item)
            })
            this.lastSend = ''
            this.intent.reset()
            task.abort()
            const message=error instanceof Error ? error.message.slice(0, 300) : '操作中断，请检查目标窗口'
            this.feedback({line:message,client,error:true})
            if(work||ui){
              this.workResult(message,true)
              continue
            }
            if (this.pending.length) {
              this.update({running:true, error:false, message:this.pending[0]!.text})
              continue
            }
            this.update({running:false,error:true,message,workResults:undefined})
          }
        } finally {
          clearTimeout(slow)
          this.activeWork = undefined
          this.activeUI=false
          this.runningOnline=false
          this.task = undefined
        }
      }
    }).finally(() => {
      this.draining = undefined
      this.startDrain()
    })
  }

  stop() {
    this.endListening()
    this.pressed = false
    this.cancelTasks()
    this.onStop()
    this.feedback({line:'已停止',client:false})
    this.update({running:false, message:'已停止', error:false})
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.execution.dispose()
  }
}
