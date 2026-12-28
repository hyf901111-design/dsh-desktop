import { ChoiceAudio, NumberAtPause } from './choice-audio'
import { topicAssignment } from '../quick-command/table-request'
import { reportedCommand } from './command-quotation'
import { choiceRevision, devicePreview, echoedStatus, holdRevision, type RevisionHold, pendingRevision, pendingStatusRevision, revisionPrefix, revisionWords } from '../quick-command/choice-revision'
import type { CommandReader } from './siren-reader'
import { HostedCommandStream, maxCommandAudioBytes, transcribeCommand, type CommandTranscriber, type OpenHostedVoice } from '../hosted-composer-voice'
import { finishesInspection, inspectionProof, pendingInspection } from '../quick-command/editor-inspection'
import { assignmentProof } from '../quick-command/spoken-assignment'
import { recentText } from '../quick-command/recent-text'
import { slideRequest } from '../quick-command/slide-request'
import { officeReference } from '../quick-command/office-reference'
import {listEnvelope, finishesListGuard} from '../quick-command/list-envelope'
import { continuesListLocation } from '../quick-command/interface-search'
import { listAssignmentKey, pendingListAssignment } from '../quick-command/interface-batch'
import { canvasIntent, canvasHistoryRead, pendingCanvasGuard } from '../quick-command/canvas-intent'
import { pointedChoice } from '../quick-command/interface-point'
import { guideIntent, guideReference, pendingGuideQualifier } from '../quick-command/guide-intent'
import { preservesOtherFields, protectedCover } from '../quick-command/workspace-fields'
import { controlWords, unfinishedQualification } from '../quick-command/workspace-speech'
import { calculationQuestion, pendingTableRead, protectedTableRead, recentMeasure } from '../quick-command/workspace-questions'
import { guardedListInspection, DirectionEvidence, qualifiedInterface, pendingViewQualifier, completedViewGuard, implicitBoardUndo } from '../quick-command/interface-speech'
import { completeCardUndo, continuesCardUndo, endsCardUndo, pendingCardUndo, protectedBoardUndo, singleBoardUndo } from '../quick-command/recent-edit'
import { layoutProgram } from '../quick-command/scene-properties'
import { layoutReview, shellFacts } from '../quick-command/interface-shell'
import { cancelledControl, withdrawnRequest } from '../../shared/spoken-navigation'
import { navigationQuestion, withoutAddress } from '../quick-command/voice-intent'
import { listNamePrefix, listNameQuestion } from '../../shared/spoken-list-name'

// All audio stays in the main process until the local prefix and level checks
// pass. A less certain phrase is held for the normal final intent check.
const veto = /不|(?<![分差类级特区识个])别(?!太|$|的(?:都)?(?:照旧|保持原样|不变|原封不动|照?$))|取消|等等|算了|说|刚才|如何|怎么|假如|如果|禁止|[?？吗呢]|密码|验证码|转账|付款|支付|提交|删除|授权|发送|确认|停止|结束监听/u

// A complete layout observation can acquire a second subject while ASR
// rewrites the boundary. Retain the already established *kind* of turn,
// not its text. No replay, transport or mutation is allowed by this latch.
function observation(text:string, partial=false) {
  const query=canvasHistoryRead(text,partial)
  if(query)return query
  if(guardedListInspection(text,partial))return 'constrained-list'
  if(layoutReview(text))return 'review'
  if(shellFacts(text))return 'layout'
}
function possibleRevision(text:string) {
  const plain=text.replace(/[\s,，。！？!?]/gu,'')
  return plain.length<=96&&!withdrawnRequest(plain)&&
    !/别|不要|不必|不用|不想|先不|没让|稍等|等下|暂停|打住|停一|算了|取消|撤回|说|转述|有人|如果|假如|切换|换成|改成|发给|提交|支付|密码|授权|点击|删除|写入|输入/u.test(plain)&&
    !/不对/u.test(plain.replace(/对不对/gu,''))
}

// Bare 看表呢 can be a question, or a location followed by 把 and a
// named edit or batch. Keep later audio local until the complete topic,
// axis, names and values are all present on the original sheet.
const tableTopic = /^(看(?:这张)?表)格?呢[,，]?$/u
function continuesTopic(lead: string, text: string) {
  const parts = /^(看(?:这张)?表)格?呢[,，]?([把将].*)?$/u.exec(text.replace(/ /gu, ''))
  return parts?.[1] === lead && !veto.test(parts[2] ?? '') && !withdrawnRequest(text)
}
function topicProof(lead: string, text: string) {
  if (!continuesTopic(lead, text)) return
  const topic = topicAssignment(text)
  if (topic && 'framed' in topic && topic.framed) return JSON.stringify(topic.plan)
}

function extendedRole(words: string) {
  if (words.endsWith('标签')) return words + '页'
  if (words.endsWith('选项')) return words + '卡'
}

function namedListProof(raw: string, atPause = false) {
  const phrase = listNamePrefix(raw)
  if (!phrase) return
  // A pause can precede the closing particle. Treat this only as a
  // constraint. Both final readings must contain the whole question.
  const expected = atPause && !phrase.endsWith('的') ? phrase + '的' : phrase
  if (listNameQuestion(expected)?.kind === 'sameName' && !withdrawnRequest(expected)) return 'named:' + expected
}

// Keep the actual words, including the preservation clause. Only the
// active board can decide whether a fresh, matching undo receipt exists.
// A bare 撤回 can cancel speech and must never qualify here.
function editProof(raw: string) {
  const single = singleBoardUndo(raw)
  if (single) return 'recent-edit:' + single
  if (!raw.includes('撤') || !/刚才|刚刚/u.test(raw) || /[\r\n?？]/u.test(raw)) return
  if (!protectedBoardUndo(raw) && !(/编辑|修改|更改|改动/u.test(raw) && raw.includes('撤回') && implicitBoardUndo(raw))) return
  return 'recent-edit:' + raw.replace(/[ ，,]/gu,'').replace(/[。！!.]$/u,'')
}

// A provisional objection is binding. Only a fully parsed, bounded
// observation or assignment with an explicit untouched region can prove
// that the apparent objection belongs to a property of the scene. Do not
// admit open dictation, document edits or control names supplied by a model.
function sceneProof(raw: string) {
  if (typeof raw !== 'string' || !raw || raw.length > 120) return
  const edit = editProof(raw)
  if (edit) return edit
  const name = namedListProof(raw)
  if (name) return name
  // A user who explicitly keeps control and asks where to click
  // can receive a hint only. A later click must be a separate turn.
  if (
    guideIntent(raw) === 'locate' &&
    /我自己|自己来/u.test(raw) &&
    !/说|问我|转述|说过|等一|不要指|不要标|别指|撤回|不对|停止|取消|算了|密码|密钥|验证码|上传|授权|删除|提交/u.test(
      raw,
    )
  )
    return 'guide:' + String(guideReference(raw))
  // Only a complete two-slot assignment can account for the caution
  // syllable in 分别. Every witness must agree on page, slots and all
  // literal words. No unparsed modifier may reach this exception.
  const pair = assignmentProof(raw)
  if (pair) return pair
  const inspection=inspectionProof(raw)
  if(inspection)return inspection
  const check=recentText(raw,true)
  if(check)return JSON.stringify(check)
  const point=numberedRead(raw)
  if(point)return JSON.stringify(point)
  const guardedList=listEnvelope(raw)
  if(guardedList?.keep.length)return JSON.stringify(guardedList)
  const layout = layoutProgram(raw)
  if (layout?.keep.length) return JSON.stringify(layout)
  const facts = shellFacts(raw)
  if (facts?.length && possibleRevision(raw)) return JSON.stringify(facts)
}
// The short on-device reading may end just before a question tag.
// This can only corroborate an actual, closed observation in the other
// recognizer. Never append words or allow a truncated action.
function reviewProof(witness:string, peer:string){
  if(!witness||witness.length>120 || peer.length>120)return
  const first=sceneProof(witness), other=sceneProof(peer)
  if (!peer && first?.startsWith('pair:')) return
  if(!peer || first===other)return first
  // Only the newer on-device reading can finish a pending noun. Both
  // parses must already be closed, addressed, read-only questions. Keep
  // the longer proof for exact equality with both final transcripts.
  if (first && other) {
    const a = numberedRead(witness)
    const b = numberedRead(peer)
    if (
      a?.topic && b?.topic && a.topic.length >= 2 && b.topic.length === a.topic.length + 1 &&
      b.topic.startsWith(a.topic) && a.index === b.index && a.page === b.page && a.area === b.area &&
      !veto.test(b.topic) && !withdrawnRequest(b.topic) &&
      !/隐私|密钥|口令|保密|停|等|再|删|发|改|写|退|撤|给|打|否|算|转|换|问|点|付|做|关|填|传/u.test(b.topic) &&
      witness.replace(/\s/gu, '').endsWith(a.topic) &&
      peer.replace(/[\s？?。]/gu, '') === witness.replace(/\s/gu, '') + b.topic.slice(-1)
    ) return other
  }
  const complete=finishesInspection(witness,peer)
  if(complete && !first) return complete
  const [short,long]=first?[peer,witness]:[witness,peer]
  if(!(first&&other)&&finishesListGuard(short,long))return first||other
  if(first&&other || !shellFacts(long) || !possibleRevision(short))return
  const plain=(s:string)=>s.replace(/[\s，,。？！!?]/gu,'')
  if(!plain(long).startsWith(plain(short)) || !/^(?:吗|呢|吧|呀|啊|嘛|对吧|是吧|对吗|对不对)$/u.test(plain(long).slice(plain(short).length)))return
  return first || other
}
function numberedRead(text: string) {
  if (!/页.*第.*[条点项]/u.test(text)) return
  const req = slideRequest(text)
  return req?.kind === 'readPoint' ? req : undefined
}
function vetoTail(text:string,partial=false){
  if (namedListProof(text)) return false
  if(numberedRead(text)||recentText(text,true)||inspectionProof(text)||assignmentProof(text))return false
  if(officeReference(text)||guideIntent(text)||canvasIntent(text)||partial&&(pendingCanvasGuard(text)||canvasHistoryRead(text,true))||qualifiedInterface(text,partial)||partial&&pendingViewQualifier(text))return false
  if(protectedTableRead(text)||recentMeasure(text)||partial&&pendingTableRead(text))return false
  if(withdrawnRequest(text))return true
  if(partial&&(unfinishedQualification(text)||protectedCover(text,true)))return false
  if (pointedChoice(text)) return false
  // "Just now" describes the previous highlight. Only hold an unfinished
  // extension locally. Any other veto (including a late retraction) wins.
  const body = controlWords(text) ?? text
  const guarded = partial && guideReference(text) === 'highlight' ? body.replace('刚才', '') : body
  return veto.test(guarded) && !calculationQuestion(text, partial) && !preservesOtherFields(text, partial)
}

// Never wait for a future frame. When the prefix check has already held
// several frames, let the transport re-packetize that backlog into 200 ms
// chunks instead of awaiting a separate socket callback for each 100 ms.
function writeReady(stream: HostedCommandStream, frames: Uint8Array[]) {
  if (frames.length > 2) stream.write(Buffer.concat(frames))
  else for (const frame of frames) stream.write(frame)
}

export type CommandAdmission = (text: string, scope?: 'recent-board-edit' | 'sheet-topic') => boolean

export class CommandVoice {
  private readonly sockets = new Set<HostedCommandStream>()
  private spare?: HostedCommandStream
  private current?: HostedCommandStream
  private prefix = ''
  private approvedPrefix = ''
  private directions = new DirectionEvidence()
  private numberAtPause = new NumberAtPause()
  // A detached stream may still update this turn after listening resumes.
  private attribution = { reported: false }
  private choice?: ChoiceAudio
  private revision?: {words: string; hold?: RevisionHold; awaitingPreview: boolean; clippedRole: boolean; exactPreviews?: readonly string[]}
  private frames: Uint8Array[] = []
  private bytes = 0
  private ended = false
  private held = false
  private questionHeld = false
  private listQuestion?: string
  private assignmentTail?: string
  private tableLead?: string
  private changedPrefix = false
  private undoHeld = false
  private guard?: string
  private guideHold?: ReturnType<typeof pendingGuideQualifier>
  private reading?: ReturnType<typeof observation>
  private listLead?: string
  private proof?: string
  private pairedReview = false
  // A missing final question mark can be reconsidered only on an
  // already held, two-witness document question. A terminal withdrawal,
  // revision, ordinary voice clip or local-only command has no proof.
  matchesInspection(text: string) {
    return !!(this.pairedReview && this.ended && this.held && !this.invalid && !this.vetoed &&
      this.proof && this.proof === inspectionProof(text) && this.active() && this.canStream(text))
  }
  private approvedGuide(text: string) {
    if (this.reading && observation(text) !== this.reading) {
      // "在插件" can be the start of a location, not yet a question.
      // Only allow the same, fully named list and a complete query to
      // continue. The list owner and both final verbs are checked again.
      if (!this.listLead || !continuesListLocation(this.listLead, text)) return false
    }
    if (this.guideHold === 'input-control')
      return guideIntent(text) === 'locate' && /(?:输入|搜索|检索)框/u.test(text.replace(/\s+/gu, ''))
    return !this.guideHold || (guideReference(text) === this.guideHold && guideIntent(text) === 'explain')
  }
  private invalid = false
  private vetoed = false
  private liveText = ''

  constructor(
    private open: OpenHostedVoice,
    private active: () => boolean,
    private canConnect: () => boolean,
    private canStream: CommandAdmission,
    private preview: (text: string) => void,
    private reader?: CommandReader,
  ) {}

  // At most one silent preconnection. Never renew it on an idle timer.
  prepare() {
    // Backoff after a failed spare handshake only gates new connections.
    // Each authenticated stream is already cancelled on account changes.
    if (!this.active()) return
    // A previous local decode can time out while the next socket is
    // already warm. Check the local worker independently on speech.
    this.reader?.prepare()
    if ((this.spare && !this.spare.closed) || this.sockets.size >= 2 || !this.canConnect()) return
    const stream = (this.spare = new HostedCommandStream(this.open))
    this.sockets.add(stream)
    void stream.result.then(() => {
      this.sockets.delete(stream)
      if (this.spare === stream) this.spare = undefined
      if (this.current === stream) this.liveText = ''
    })
  }

  private discardAgedSpare(allowance: number) {
    if (this.spare?.idleExpired(allowance)) {
      this.sockets.delete(this.spare)
      this.spare.cancel()
      this.spare = undefined
    }
  }

  private take() {
    this.discardAgedSpare(0)
    this.prepare()
    const stream = this.spare?.closed ? undefined : this.spare
    this.spare = undefined
    return stream
  }

  partial(text: string) {
    // A later ASR rollback can drop the question or cancellation
    // entirely. Veto this utterance even if no stream has started.
    if (navigationQuestion(text) || cancelledControl(withoutAddress(text,true),true)) {
      this.reset(true)
      this.invalid = true
      return false
    }
    if (!text.startsWith(this.prefix) && !continuesCardUndo(this.prefix, text)) this.changedPrefix = true
    if (this.tableLead && !continuesTopic(this.tableLead, text)) {
      this.reset(true)
      this.invalid = true
      return false
    }
    const pending = pendingListAssignment(this.prefix,text)
    this.prefix = text
    this.choice?.observe('local', text)
    // The recognizer can temporarily drop 词, or render it as 字.
    // Hold the tail locally. Any later change to the imperative, literal
    // or question must cancel it, including changes after command-end.
    if (this.assignmentTail || (pending && pending !== listAssignmentKey(text))) {
      if (!pending || (this.assignmentTail && pending !== this.assignmentTail) ||
          this.reading || this.questionHeld || this.listQuestion || this.guard || this.guideHold ||
          this.vetoed || this.invalid || this.revision || this.proof) {
        this.reset(true)
        this.invalid = true
        return false
      }
      this.assignmentTail = pending
      this.held = true
      return false
    }
    const name = listNamePrefix(text)
    if (this.listQuestion && !name?.startsWith(this.listQuestion)) {
      this.reset(true)
      this.invalid = true
      return false
    }
    if (name) this.listQuestion = name
    // “是不是” can temporarily end in a bare negative. Keep the
    // unapproved audio local. Only a verified, read-only question can
    // release this turn, even if the recognizer drops the qualifier.
    if (!this.questionHeld && pendingInspection(text)) this.questionHeld = true
    if (this.questionHeld && !inspectionProof(text) && !pendingInspection(text)) {
      this.reset(true)
      this.invalid = true
      return false
    }
    // A partial document question can temporarily also name the app
    // (e.g. its mode label). Do not latch a new UI subject over a held
    // document read. Keep any pre-existing UI guard and the final proofs.
    if (!this.questionHeld && !this.reading) {
      this.reading = observation(text, true)
      if (this.reading === 'layout' && /^(?:(?:请你?|麻烦你?|帮我|给我|替我|先|再|就)[，,]?){0,4}在(?:插件|定时任务)$/u.test(text))
        this.listLead = text
    }
    if (this.listLead && (!text.startsWith(this.listLead) || veto.test(text) ||
        /哪|怎么|谁|什么|还在|是否|看看|查看|问|了没|对吧|有没有|确定|算了|放弃|撤回/u.test(text))) this.listLead = undefined
    this.guard = this.directions.localGuard(this.guard, text)
    this.guideHold ??= pendingGuideQualifier(text)
    if (
      this.ended &&
      this.held &&
      !this.questionHeld && !this.listQuestion && !(this.reading && possibleRevision(text)) &&
      !pendingGuideQualifier(text) &&
      vetoTail(text, true)
    )
      this.current?.cancel()
    this.flush()
    if (!this.liveText) return false
    // Local recognition may be a few syllables ahead of the cloud. Extend
    // a matching preview, but leave corrections to the next cloud update.
    if (text.length > this.liveText.length && text.startsWith(this.liveText)) {
      this.liveText = text
      this.preview(text)
    }
    return true
  }

  private admitsProof(proof: string, text: string, waiting = false) {
    if (!proof.startsWith('recent-edit:')) return this.canStream(text)
    // Recheck at both the pause and the final. A different board,
    // dropped preview or held question invalidates this proof.
    return !this.changedPrefix && (waiting ? endsCardUndo(this.prefix, text) : editProof(this.prefix) === proof) &&
      !this.reading && !this.questionHeld && !this.guard && !this.guideHold &&
      this.canStream(text, 'recent-board-edit')
  }

  review(witness: string, peer: string, tail?: Uint8Array) {
    if (this.assignmentTail || this.tableLead) return this.reset(true)
    const named = namedListProof(witness,true)
    if (this.listQuestion || named) {
      if (!named || (this.listQuestion && !named.startsWith('named:' + this.listQuestion)) ||
          (peer && namedListProof(peer,true) !== named) || this.vetoed || this.invalid || this.ended ||
          this.questionHeld || this.guard || this.guideHold || (!tail?.length && !this.bytes)) return this.reset(true)
      this.proof = named
      this.held = true
      this.frame(tail,true)
      return
    }
    const preview = devicePreview(witness)
    const complete = choiceRevision(preview)
    const other = peer ? choiceRevision(peer) : undefined
    // The peer can already have the last syllable of a tab role at
    // the pause. Hold its precise reading, without filling in a label,
    // an objection or an incomplete verb on the device's behalf.
    const longer = complete && other && revisionWords(witness) === complete.words &&
      other.words === extendedRole(complete.words) && other.page === complete.page &&
      other.request === complete.request
    const status = !complete && !peer ? pendingStatusRevision(preview) : undefined
    const echo = !complete && other && echoedStatus(witness, other.words) ? other.words : undefined
    const hold = !peer && (this.guard || !complete) ? holdRevision(witness, this.guard) : undefined
    const changed = hold?.expected ?? echo ?? (longer ? other.words : complete?.words ?? status?.prefix ?? pendingRevision(preview))
    if (changed && this.choice && this.reader?.ready && this.bytes && !this.ended && !this.invalid &&
        !this.vetoed && !this.questionHeld && (!this.guard || hold?.kind==='objection') && !this.reading && !this.guideHold &&
        (!peer || other?.words === changed)) {
      this.current?.cancel()
      // Only the control role may still lack its second syllable.
      // The first choice, the objection and the replacement must
      // already be present literally, including the start of the role.
      const clippedRole = !complete && !peer && /(?:标签|选项)$/u.test(changed) &&
        revisionWords(witness) === changed.slice(0,-1)
      this.revision = {words: changed, hold, awaitingPreview: !complete || !!longer, clippedRole,
        exactPreviews: hold ? [hold.expected] : longer || echo ? [changed] : status?.allowed}
      this.held = true
      this.frame(tail, true)
      return
    }
    // Keep the tail local. Only this pause may use the newer reading.
    // Recheck the complete preview and active board at detach.
    const waiting = this.prefix === witness && endsCardUndo(witness, peer)
    const proof = waiting ? editProof(peer) : reviewProof(witness, peer)
    if (
      !proof ||
      (proof.startsWith('recent-edit:') && !!peer && editProof(peer) !== proof) ||
      this.vetoed ||
      this.invalid ||
      this.ended ||
      (!tail?.length && !this.bytes) ||
      !this.admitsProof(proof,proof===sceneProof(witness) ? witness : peer,waiting)
    )
      return this.reset(true)
    this.pairedReview = !!witness && !!peer
    this.proof = proof
    this.held = true
    this.frame(tail, true)
  }

  frame(pcm: Uint8Array | undefined, last: boolean, quietAfterSample?: number) {
    if (this.invalid || this.ended) return
    if (pcm?.length && !last) this.vetoed = false
    if (
      (!last || pcm !== undefined) &&
      (!(pcm instanceof Uint8Array) || !pcm.length || pcm.length % 2 || this.bytes + pcm.length > maxCommandAudioBytes)
    ) {
      this.reset()
      this.invalid = true
      return
    }
    if (!this.bytes) {
      // Slow local prefixes can take just over three seconds to qualify.
      // Replace the silent spare only at speech onset while connections
      // are allowed. No idle renewal, audio or change to the intent gate.
      if (pcm && !last && this.spare && this.canConnect()) this.discardAgedSpare(3400)
      this.prepare()
      if (pcm && !last) this.spare?.reserveForSpeech()
      // The previous utterance may still be decoding as this one starts.
      // Keep this phrase's evidence from its first frame, just as during
      // warm-up. Decoding still requires an idle reader and never queues.
      if (!this.proof && (this.reader?.ready || this.reader?.loadingModel || this.reader?.model)) {
        this.choice = new ChoiceAudio()
        if (this.prefix) this.choice.observe('local', this.prefix)
      }
    }
    if (pcm) {
      this.frames.push(pcm)
      this.bytes += pcm.length
      this.choice?.push(pcm, this.bytes)
    }
    if (!this.proof && !this.revision) this.flush()
    const canOverlap = this.current && !this.current.closed && !this.held && !this.invalid &&
      !this.vetoed && !this.guard && !this.reading && !this.proof && !this.questionHeld &&
      !this.guideHold && !this.attribution.reported && this.prefix === this.approvedPrefix
    this.numberAtPause.pause(quietAfterSample, last, this.prefix)
    this.choice?.pause(canOverlap ? quietAfterSample : undefined, last, this.prefix, this.reader)
    this.ended = last
    if (last && this.current && !this.held && !this.current.closed) {
      this.current.finish()
      // Start the next connection at the pause. Its five-second silent
      // lifetime must cover the next utterance's local prefix, not the
      // duration of the one we are still sending. This also avoids a
      // spare for vetoed or interrupted speech.
      this.prepare()
    }
  }

  private flush() {
    if (this.ended || !this.bytes || this.invalid) return
    if (!this.active()) {
      this.reset()
      this.invalid = true
      return
    }
    if (this.current && !this.current.closed && pendingCardUndo(this.prefix)) this.undoHeld = true
    if (this.undoHeld || this.questionHeld || this.listQuestion || this.assignmentTail || this.tableLead) {
      this.held=true
      return
    }
    if (this.current?.closed) {
      this.frames = []
      return
    }
    if (
      !this.prefix ||
      !this.approvedGuide(this.prefix) ||
      !this.canStream(this.prefix) ||
      (this.guard && !completedViewGuard(this.guard, this.prefix))
    ) {
      if (this.current) {
        this.liveText = ''
        // A revised syllable or a new, unfinished clause may no longer
        // match a command prefix. Buffer locally until re-approved, never
        // send the held tail on a pause, and never revive a withdrawal.
        if (
          (this.reading && possibleRevision(this.prefix)) ||
          pendingGuideQualifier(this.prefix) ||
          !vetoTail(this.prefix, true)
        ) {
          this.held = true
          return
        }
        const lead = tableTopic.exec(this.prefix.replace(/ /gu,''))?.[1]
        if (lead && !this.reading && !this.guard && !this.guideHold && !this.vetoed) {
          this.tableLead = lead
          this.held = true
          return
        }
        this.current.cancel()
        this.frames = []
      }
      return
    }
    if (!this.current) {
      const stream = this.take()
      if (!stream) return
      this.current = stream
      const evidence = this.directions
      const numbers = this.numberAtPause
      const attribution = this.attribution
      const choice = this.choice
      stream.observe = (text) => {
        if (reportedCommand(text)) attribution.reported = true
        evidence.observe(text)
        numbers.observe(text)
        choice?.observe('remote', text)
      }
      stream.partial = (text) => {
        if (text && this.current === stream && this.prefix === this.approvedPrefix && !this.ended && this.active()) {
          const previous = this.liveText || this.prefix
          this.liveText = previous.startsWith(text) ? previous : text
          this.preview(this.liveText)
        }
      }
    }
    this.approvedPrefix = this.prefix
    this.held = false
    writeReady(this.current, this.frames)
    this.frames = []
  }

  // Detach before the next utterance. Only the controller can consume the
  // result, in utterance order, after accepting the local final transcript.
  detach(finalText: string, clip?: Uint8Array): CommandTranscriber | undefined {
    const lead = this.tableLead
    const sheet = lead && topicProof(lead, finalText)
    if (lead && (!sheet || sheet !== topicProof(lead, this.prefix) || !this.ended ||
        !this.current || this.current.closed || this.reading || this.questionHeld || this.guideHold ||
        this.guard || this.listQuestion || this.assignmentTail || this.revision || this.proof ||
        !this.canStream(finalText, 'sheet-topic'))) {
      this.reset(true)
      return async () => ''
    }
    if (this.assignmentTail && (listAssignmentKey(this.prefix,true) !== this.assignmentTail ||
        listAssignmentKey(finalText) !== this.assignmentTail ||
        !this.ended || !this.current || this.current.closed || !this.canStream(finalText))) {
      this.reset(true)
      return async () => ''
    }
    // The OS can deliver a fully spoken objection as a normal pause.
    // Keep it local and require the complete precursor, an independent
    // read of the whole clip and two controls on the same live selector.
    // A stream, attribution, reset, question, guard or cut-off never qualifies.
    const paused = !this.revision && this.ended && this.bytes && !this.current && !this.invalid &&
      !this.vetoed && !this.proof && !this.attribution.reported && !this.guard && !this.guideHold &&
      !this.reading && !this.questionHeld && !this.listQuestion && this.choice && this.reader?.ready
      ? choiceRevision(finalText) : undefined
    if (paused && this.choice?.completeRevision(paused.words))
      this.revision = {words:paused.words,awaitingPreview:false,clippedRole:false,exactPreviews:[paused.words]}
    if (this.revision) {
      const { choice, reader } = this
      const {words,hold,awaitingPreview,clippedRole,exactPreviews} = this.revision
      const final = choiceRevision(finalText)
      const restored = choiceRevision(this.prefix)?.words
      // A complete 标签 or 选项 may still acquire its last syllable
      // between the native pause and the local final. Permit only those
      // two public role extensions with an observed full preview. The
      // independent decoder must still match the final word for word.
      const extended = (!awaitingPreview || clippedRole) && final && final.words === extendedRole(words) &&
        restored === final.words && choiceRevision(words)?.request === final.request
      // 请选 and 请选择 can alternate in a preview. The original
      // objection, the final and the independent reading remain literal.
      // A held status or a longer peer role must be seen literally on
      // the device before the final and the independent local read.
      const valid = this.ended && !this.invalid && !this.vetoed && (exactPreviews ?
        !!restored && restored === final?.words && exactPreviews.includes(restored) : extended ||
        (words === final?.words && (!awaitingPreview || (!!restored && revisionPrefix(words) === revisionPrefix(restored)))))
      this.reset()
      const read: CommandTranscriber = async signal => {
        if (!valid || !choice || !reader || signal.aborted || !this.active()) return ''
        const request = await choice.revise(reader, finalText, signal, hold)
        return this.active() && !signal.aborted ? request ?? '' : ''
      }
      read.localRevision = paused ? 'visible-pair' : true
      return read
    }
    // A native reset can be followed by the (revised) same-phrase
    // transcript. It is a withdrawn clip, not a network failure. Returning
    // no transcriber would silently grant it local execution instead.
    const proof = this.proof ?? (this.undoHeld ? editProof(finalText) : this.questionHeld ? inspectionProof(finalText) :
      this.listQuestion ? namedListProof(finalText) : undefined)
    if (
      (this.undoHeld && (!completeCardUndo(finalText) || !proof?.startsWith('recent-edit:') ||
        !this.ended || !this.current || this.current.closed)) ||
      (this.listQuestion && (!proof || !proof.startsWith('named:' + this.listQuestion))) ||
      (this.questionHeld && (!proof || proof !== inspectionProof(finalText))) ||
      this.vetoed ||
      this.invalid ||
      (proof && (proof !== sceneProof(finalText) || !this.admitsProof(proof,finalText)))
    ) {
      this.reset()
      return async () => ''
    }
    // Native builds predating live frames only attach PCM to the final event.
    const legacy =
      !this.bytes &&
      clip instanceof Uint8Array &&
      clip.length &&
      !(clip.length % 2) &&
      clip.length <= maxCommandAudioBytes
    const stream = this.current,
      frames = legacy ? [clip] : this.frames
    const valid = (legacy || (this.ended && this.bytes > 0)) && !this.invalid
    // Native command-end precedes the final local transcript. Check it
    // before the controller consumes the level samples, but keep the tail
    // private until the accepted utterance actually requests its result.
    // A dropped objection cancels even when the provider already
    // returned or only a legacy clip is available.
    if (!this.approvedGuide(finalText) || (this.guard && !completedViewGuard(this.guard, finalText))) {
      this.reset()
      return async () => ''
    }
    const choice = !this.held && !this.guard && !this.reading && !this.guideHold && !proof && !this.questionHeld
      ? this.choice : undefined
    const lateChoice = !stream && !legacy && valid && this.reader?.ready && choice?.lateCandidate(this.prefix, finalText)
    let witness = stream
    const attribution = this.attribution
    const held = this.held,
      evidence = this.directions
    const assignment = this.assignmentTail
    const lateEight = this.numberAtPause.conflict(finalText)
    if (held && (!finalText || (!assignment && !sheet && vetoTail(finalText)) || !this.canStream(finalText))) stream?.cancel()
    if (valid) this.current = undefined
    if (valid && choice && stream && !stream.closed) this.choice = undefined
    this.reset()
    if (!valid) return
    const verified = (text?: string) => {
      if (lead && (!text || topicProof(lead, text) !== sheet)) return ''
      if (assignment && (!text || listAssignmentKey(text) !== assignment)) return ''
      if (attribution.reported || (text && reportedCommand(text))) return ''
      return proof && (!text || sceneProof(text) !== proof) ? '' : text
    }
    const read: CommandTranscriber = async (signal, pending) => {
      if (pending !== 'verify-choice' || signal.aborted) choice?.cancelEarly()
      if (signal.aborted) {
        stream?.cancel()
        return ''
      }
      if (stream) {
        if (held) {
          if (stream.closed) return ''
          writeReady(stream, frames)
          stream.finish()
        }
        try {
          return verified(evidence.reconcile(await stream.read(signal), finalText))
        } finally {
          choice?.cancelEarly()
        }
      }
      if (!this.active()) return verified()
      const late = this.take()
      if (!late) return verified()
      // This is the same single upload the controller already requested.
      // Never take a socket, start decoding or send audio from detach().
      if (pending === 'verify-choice' && lateChoice && choice) {
        witness = late
        late.observe = text => {
          if (reportedCommand(text)) attribution.reported = true
          choice.observe('remote', text)
        }
      }
      return verified(await transcribeCommand(frames.length === 1 ? frames[0]! : Buffer.concat(frames), late, signal))
    }
    const reader = this.reader
    if (lateEight) {
      read.amountConflict = async () => true
    } else if (choice && reader && stream) {
      read.amountConflict = async signal => this.active() && choice.amountConflict(reader, finalText, signal)
      read.rowConfirmed = (device,hosted) => this.active() && stream.closed && !attribution.reported &&
        device === finalText && choice.rowConfirmed(device,hosted)
      read.headerConfirmed = (device,hosted) => this.active() && stream.closed && !attribution.reported &&
        device === finalText && choice.headerConfirmed(device,hosted)
      read.pixelsConfirmed = (device,hosted) => this.active() && stream.closed && !attribution.reported &&
        device === finalText && choice.pixelsConfirmed(device,hosted)
    }
    if (choice && reader && stream && !stream.closed) {
      read.confirmSidebar = async (hosted, signal) => {
        if (signal.aborted || !stream.closed || !this.active() || attribution.reported) return false
        const exact = await choice.confirmSidebar(reader, finalText, hosted, signal)
        return exact && this.active() && !signal.aborted && !attribution.reported
      }
      read.matchSearch = async (device, hosted, signal) => {
        if (signal.aborted || !stream.closed || !this.active()) return
        const match = await choice.matchSearch(reader, finalText, device, hosted, signal)
        return this.active() && !signal.aborted ? match : undefined
      }
    }
    if (choice && reader && (lateChoice || (stream && !stream.closed))) {
      read.confirmChoice = async (accepted, signal, visibleLabel) => {
        const current = witness
        if (!current || signal.aborted || current.closed || !this.active() || attribution.reported) return false
        const same = await choice.confirm(reader, finalText, accepted, signal, visibleLabel, !stream)
        return same && !current.closed && !signal.aborted && !attribution.reported && this.active()
      }
    }
    return read
  }

  reset(vetoed = false) {
    this.choice?.cancelEarly()
    this.choice = undefined
    this.revision = undefined
    this.vetoed = vetoed
    this.current?.cancel()
    this.current = undefined
    this.frames = []
    this.bytes = 0
    this.guard = undefined
    this.guideHold = undefined
    this.reading = undefined
    this.listLead = undefined
    this.pairedReview = false
    this.proof = undefined
    this.questionHeld = false
    this.listQuestion = undefined
    this.assignmentTail = undefined
    this.tableLead = undefined
    this.changedPrefix = false
    this.undoHeld = false
    this.prefix = this.approvedPrefix = ''
    this.directions = new DirectionEvidence()
    this.numberAtPause = new NumberAtPause()
    this.attribution = { reported: false }
    this.ended = this.held = this.invalid = false
    this.liveText = ''
  }

  dispose() {
    this.reset()
    this.reader?.dispose()
    for (const stream of this.sockets) stream.cancel()
    this.spare = undefined
    this.sockets.clear()
  }
}
