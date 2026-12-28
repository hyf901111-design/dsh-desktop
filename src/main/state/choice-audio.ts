import { maxChoiceBytes, type CommandReader } from './siren-reader'
import { pendingPageName } from '../../shared/spoken-navigation'
import { changedSpelling, fixedCategory, fixedChoice, fixedNavigation, fixedTaskFilters, restoredSpelling } from '../quick-command/choice-confirmation'
import { choiceRevision, RevisionTrace, type RevisionHold, revisedPageLead, controlOverlap, correctedTapOverlap, heldRetraction, correctionOverlap, devicePreview, droppedPublicSuffix, heldReplacement, mergedStatusPrefix, overlappingFilter, overlappingRevision, overlappingRequest, restoredRequest, restoredSelection, revisionPrefix, revisionWords, rollingStatus } from '../quick-command/choice-revision'
import { officeQuantity } from '../quick-command/office-numbers'
import { HeaderReview, repeatedHeader } from '../quick-command/table-header-review'
import { needsRowReview, reviewedRow, RowReviewTrace } from '../quick-command/table-row-review'
import { pixelCandidate, PixelReview } from '../quick-command/pixel-unit-review'
import { boxDictation, disputedListSearch, pairedListTerms, reviewListEnding } from '../quick-command/interface-search'
import { searchResetTarget, visibleListSwitch } from '../quick-command/interface-form'
import { sameLabel } from '../quick-command/interface-sounds'
import { fixedSidebars, sidebarCandidate, sidebarWords } from '../quick-command/interface-series'

// An unqualified final 八 can be the particle 吧. Compare only an
// isolated operand after an edit verb. A digit-by-digit reading is useful
// as a veto here, never as an input to a document or canvas operation.
function amount(text: string) {
  if (text.length > 128) return
  const operand = /(?:[改设调变换][为到成]|设置[为成]|调整[为到成]|增加|减少|加上?|减去?)([0-9零〇一二两三四五六七八九十百千]{1,10})(?:[，,]?[啊吧呀哈呗哦])?(?:[，,]?快点儿?)?[。.!！]?$/u
    .exec(text.replace(/ /gu, ''))?.[1]?.replace(/〇/gu, '零')
  if (!operand) return
  if (/^[一二三四五六七八九][零一二三四五六七八九]+$/u.test(operand))
    return Number([...operand].map(ch => '零一二三四五六七八九'.indexOf(ch)).join(''))
  return officeQuantity(operand)
}

// After a spoken quantity, a weak 吧 can turn into 八 in every final.
// Remember only the number shared by the live previews during measured
// silence. More speech invalidates it. This is a veto, never a correction.
export class NumberAtPause {
  private hosted?: number
  private held?: { sample: number; value: number }

  observe(text:string) {
    this.hosted = amount(text)
  }

  pause(sample:number | undefined, last:boolean, text:string) {
    if (sample !== this.held?.sample) this.held = undefined
    if (!last && !this.held && sample && Number.isSafeInteger(sample) && sample > 0 && this.hosted !== undefined) {
      const value = amount(text)
      if (value !== undefined && value > 0 && value === this.hosted) this.held = {sample,value}
    }
  }

  conflict(text:string) {
    if (!this.held || !/[8八][。.!！]?$/u.test(text.trim())) return false
    const before = this.held.value
    const after = amount(text)
    return after === before*10+8 || (before%10===0 && after === before+8)
  }
}

function words(text: string) {
  return text.replace(/[ ，,]/gu, '').replace(/[。.]$/u, '').replace(/mcp/giu,'MCP')
}

// The recognizers can change the case of an unfinished MCP or the
// honorific before an option. Only compare these as previews. The two
// completed requests must still agree on every word, including 你/您.
function prefixWords(text: string) {
  return words(text).replace(/^(麻烦|请)您/u,'$1你').replace(/mc?$/iu, word=>word.toUpperCase())
}

// 关键词 and 关键字 are alternative names of the empty-search field.
// Both complete local readings must independently request the same
// reset with the exact verb, page and qualifiers. No search value is
// allowed. A hosted 清楚 may corroborate but never supply 清除.
function matchingReset(final: string, other: string, remote: string) {
  const scope = searchResetTarget(final)
  if (!scope || searchResetTarget(other) !== scope) return false
  const normalize = (s:string) => words(s).replace('关键字','关键词').replace(/[!！]$/u,'')
  const request = normalize(final)
  if (!/关键词|检索词/u.test(request) || request !== normalize(other)) return false
  const prefix = normalize(remote)
  if (request.startsWith(prefix)) return true
  // A homophone can corroborate just the verb, after the two local
  // recognizers literally agree. Require every remaining word, including
  // the field and page. A partial object cannot supply this evidence.
  const verb = /清[空掉除]/u.exec(request)
  if (!verb || prefix.length !== request.length) return false
  const start = verb.index
  return prefix.slice(0,start) === request.slice(0,start) && prefix.slice(start+2) === request.slice(start+2) &&
    sameLabel(prefix.slice(start,start+2),verb[0])
}

// Only the role may still be arriving. Require the entire request,
// including a fixed public target, before starting a local decode. The
// last syllable is a constraint on the next preview, never supplied text.
const roleEnds = ['按钮','页签','标签','标签页','选项卡','这一栏','那一栏']
function pendingRole(text: string) {
  for (const role of roleEnds) {
    const part = role.slice(0,-1)
    if (text.endsWith(part) && fixedChoice(text.slice(0,-part.length))) return role.at(-1)
  }
}

// This object belongs to one utterance, even if a second socket has
// already started. Partials from either recognizer may veto an early
// result but never replace either of the two full, local readings.
export class ChoiceAudio {
  private frames: Uint8Array[] = []
  private rowReading?: {device:string; whole:string}
  private readonly rowTrace = new RowReviewTrace()
  private readonly header = new HeaderReview()
  headerConfirmed(device:string,hosted:string){
    return this.header.matches(device,hosted)
  }
  private readonly revisionTrace = new RevisionTrace()
  private readonly pixels=new PixelReview()

  pixelsConfirmed(device:string,hosted:string){
    return this.pixels.matches(device,hosted)
  }

  rowConfirmed(device:string,hosted:string) {
    return !!device && device === this.rowReading?.device && this.rowTrace.compatible(device, hosted, this.rowReading.whole) &&
      !!reviewedRow(device,hosted)
  }
  private remote = ''
  private local = ''
  private blocked = false
  private retry?: 'pending' | 'restored' | 'correction'
  private repeatedControl = false
  private revisedPage = false
  private roleEcho = false
  private get needsLiteralPreview() {
    return this.repeatedControl || this.roleEcho
  }
  private correctionWitness?: string
  private requestStem?: string
  private pendingLabel?: string
  private spellingStart?: number
  private prefixReady?: () => void
  private triedDuringPause = false
  private early?: {
    sample: number
    phrase: string
    roleEnd?: string
    pendingPage?: boolean
    abort: AbortController
    result: Promise<string | undefined>
  }

  cancelEarly() {
    this.early?.abort.abort()
    this.early = undefined
  }

  // Compute at most once during silence. No timers, extra streams or
  // actions. The native meter must attest to the same uninterrupted
  // silence on every later frame, including command-end. Old native
  // modules and unmarked frames always use the complete recording.
  pause(sample: number | undefined, last: boolean, phrase: string, reader?: CommandReader) {
    if (this.early && (sample !== this.early.sample || words(phrase) !== this.early.phrase)) this.cancelEarly()
    if (last || !sample || !Number.isSafeInteger(sample) || sample < 1 || this.triedDuringPause || this.repeatedControl ||
        !reader?.ready || !this.frames.length || !phrase || phrase.length > 64) return
    const preview = prefixWords(phrase)
    if (!this.matchesDevice(preview) || !preview.startsWith(this.remote)) return
    const abort = new AbortController()
    try {
      const roleEnd = pendingRole(phrase)
      const pendingPage = !this.retry && this.local === preview && pendingPageName(phrase)
      if (!roleEnd && !pendingPage && !fixedNavigation(phrase) && !fixedChoice(phrase) && !fixedTaskFilters(phrase) &&
          !fixedCategory(phrase) && !searchResetTarget(phrase) && !fixedSidebars(phrase) &&
          !['knowledge','scheduled','integrations'].some(mode => visibleListSwitch(phrase, mode))) return
      // This warms the second reading only. The caller still has to
      // bind the single option to the same visible page before acting.
      const pcm = Buffer.concat(this.frames)
      if (pcm.length < 6400) return
      this.triedDuringPause = true
      const result = reader.decode(pcm, abort.signal).catch(() => undefined)
      this.early = { sample, phrase: words(phrase), roleEnd, pendingPage, abort, result }
    } catch {
      abort.abort()
    }
  }

  push(pcm: Uint8Array, total: number) {
    if (total > maxChoiceBytes) {
      this.frames = []
      return this.block()
    }
    this.frames.push(pcm)
  }

  // The ordinary choice gate remains monotonic and never accepts a
  // blocked preview. For a single disputed sidebar spelling, retain a
  // bounded record of prefixes on both channels, including after a
  // rollback. Every fragment must fit one of the two eventual readings.
  private sidebar?: {local:string[];remote:string[]} = {local:[],remote:[]}
  private observeSidebar(source:'remote'|'local',text:string) {
    if(!this.sidebar)return
    const part=sidebarWords(text),list=this.sidebar[source]
    if(!/^(?:请|先|麻|帮|替|给|把|将|收|折|隐|显|展)\p{Script=Han}{0,30}$/u.test(part)||list.length>=40){
      this.sidebar=undefined
      return
    }
    if(list.at(-1)!==part)list.push(part)
  }

  async confirmSidebar(reader:CommandReader,final:string,hosted:string,signal:AbortSignal) {
    if(!reader.ready||signal.aborted||!this.frames.length||!this.sidebar)return false
    const device=sidebarWords(final),literal=sidebarCandidate(final)
    if(!literal||literal!==sidebarWords(hosted))return false
    // The unaccented 一 in 收起一下 can precede a revised middle
    // syllable. Never discard a direction, a verb or another clause.
    const clipped=device.includes('收集一下')?device.replace('收集一下','收一'):''
    const consistent=()=>{
      const trace=this.sidebar
      if(!trace||(trace.remote.at(-1)?.length??0)<2||!trace.remote.every(s=>literal.startsWith(s)))return false
      // Require the full literal local preview, before it was changed
      // at commit. Both other readers independently supply that wording.
      if(device.startsWith('想开'))return trace.local.at(-1)===literal&&trace.local.every(s=>literal.startsWith(s))
      return (trace.local.at(-1)===device||trace.local.at(-1)===literal)&&
        trace.local.every(s=>device.startsWith(s)||literal.startsWith(s)||s===clipped)
    }
    if(!consistent())return false
    const pcm=Buffer.concat(this.frames)
    this.frames=[]
    const other=await reader.decode(pcm,signal)
    return !!other&&!signal.aborted&&consistent()&&sidebarWords(other)===literal
  }

  observe(source: 'remote' | 'local', text: string) {
    this.rowTrace.observe(text)
    this.header.observe(source,text)
    this.pixels.observe(source,text)
    this.revisionTrace.observe(source,text)
    this.observeSidebar(source,text)
    if (this.blocked) return
    if (source === 'local' && this.correctionWitness !== undefined) this.correctionWitness = revisionWords(text)
    const preview = text.length <= 96 ? prefixWords(source === 'local' ? devicePreview(text) : text) : ''
    const part = source === 'local' ? revisionPrefix(preview) : preview
    if (!part) return this.block()
    const early = this.early
    if (early && source === 'local' && words(text) !== early.phrase) {
      const actual = words(text)
      const continuing = early.pendingPage && pendingPageName(text)
      if (early.pendingPage && actual.startsWith(early.phrase) &&
          (continuing || typeof fixedNavigation(text)?.target === 'string')) {
        early.phrase = actual
        early.pendingPage = continuing
      } else if (early.roleEnd && actual.startsWith(early.phrase) &&
          actual.slice(early.phrase.length) === early.roleEnd && fixedChoice(text)) {
        early.phrase = actual
        early.roleEnd = undefined
      } else this.cancelEarly()
    }
    if (early && source === 'remote' && !prefixWords(early.phrase).startsWith(part)) this.cancelEarly()
    // During a correction Apple can repeat the first character of a
    // label, briefly retract its last character and then restore it.
    // Hold the original label as a constraint. A later partial must
    // restore it before either final can count, even if both agree.
    if (source === 'local') {
      if (this.repeatedControl) {
        if (!part.startsWith(this.local)) return this.block()
        this.local = part
        this.retry = 'restored'
        return
      }
      const filter = overlappingFilter(this.local, part)
      const stem = filter ?? overlappingRequest(this.local, part)
      if (stem) {
        if (this.pendingLabel || this.retry === 'restored' || this.retry === 'correction') return this.block()
        if (this.retry === 'pending' && this.requestStem !== stem &&
            !(filter && this.requestStem && filter.startsWith(this.requestStem))) return this.block()
        this.local = this.requestStem = stem
        this.retry = 'pending'
        return
      }
      if ((!this.retry || this.retry === 'correction') && !part.startsWith(this.local)) {
        const hold = !this.retry && heldRetraction(this.local,part)
        if (hold && this.pendingLabel === this.local) {
          this.cancelEarly()
          this.pendingLabel = hold
          this.correctionWitness = revisionWords(text)
          this.retry = 'correction'
          return
        }
        const tap = correctedTapOverlap(this.pendingLabel ?? this.local,part)
        if (tap && (!this.pendingLabel || tap.prefix.startsWith(this.pendingLabel))) {
          this.cancelEarly()
          this.local = tap.prefix
          this.correctionWitness = revisionWords(text)
          this.pendingLabel = tap.restored ? undefined : tap.prefix
          this.retry = 'correction'
          return
        }
      }
      const rolling = rollingStatus(part,this.pendingLabel)
      if (rolling) {
        if ((this.retry && this.retry !== 'correction') || !rolling.startsWith(this.local) ||
            (this.pendingLabel && !rolling.startsWith(this.pendingLabel))) return this.block()
        this.cancelEarly()
        this.pendingLabel = rolling
        this.retry = 'correction'
        return
      }
      const echo = correctionOverlap(part)
      const status = echo ?? mergedStatusPrefix(part)
      if (status) {
        if (!status.startsWith(this.local) || (this.pendingLabel && !status.startsWith(this.pendingLabel))) return this.block()
        // Every word in an echoed correction has already been heard.
        // A later preview must restore the whole prefix, never less.
        if (echo) this.local = echo
        this.pendingLabel = status
        return
      }
      const merged = overlappingRevision(part, this.local)
      if (merged) {
        if (!merged.startsWith(this.local) || (this.pendingLabel && this.pendingLabel !== merged)) return this.block()
        // A role can be followed by a spoken correction. Keep tracking
        // that path separately, but never let a visible label stand in
        // for a complete hosted preview in an ordinary activation.
        if (/[这那]一栏$/u.test(merged) && part.startsWith(merged)) this.roleEcho = true
        this.pendingLabel = merged
        return
      }
      if (this.pendingLabel) {
        if (part.startsWith(this.pendingLabel)) this.pendingLabel = undefined
        else {
          // The device may restore 文, 文件, then 文件资料 separately,
          // or M, MC, MCP. An initial 已 cannot identify a status.
          // Insist on progress toward the same, already constrained
          // public name. A final alone can never discharge the hold.
          const word = part.startsWith(this.local) && (
            (/(?:文件资料|经验记忆)$/u.test(this.pendingLabel) &&
              (part === this.pendingLabel.slice(0,-2) || part === this.pendingLabel.slice(0,-3))) ||
            (this.pendingLabel.endsWith('MCP') && part===this.pendingLabel.slice(0,-2)))
          if (!word && part !== this.pendingLabel.slice(0,-1)) return this.block()
        }
      }
    }
    if (!part.startsWith(this[source])) {
      // A retracted 页签 can become 页面 before any destination is
      // named. No second revision is allowed. The fast path then needs
      // the entire public page command in all three readings.
      if(source==='local'&&!this.pendingLabel&&!this.requestStem&&!this.roleEcho&&
          (!this.retry||this.retry==='pending')&&revisedPageLead(this.local,part,!!this.retry)){
        this.cancelEarly()
        this.revisedPage=this.repeatedControl=true
        this.retry='restored'
        this.local=part
        return
      }
      // A later preview must restore the entire suffix verbatim.
      if (source === 'local' && !this.retry && droppedPublicSuffix(this.local,part)) {
        this.retry = 'pending'
        return
      }
      if (source === 'local' && !this.retry && !this.pendingLabel) {
        const held = heldReplacement(this.local,part)
        if (held || restoredSelection(this.local,part)) {
          this.cancelEarly()
          if (held) this.pendingLabel = this.local
          else this.local = part
          this.retry = 'correction'
          return
        }
        const overlap = controlOverlap(this.local,part)
        if (overlap) {
          this.cancelEarly()
          this.repeatedControl = true
          this.local = overlap.prefix
          this.retry = overlap.restored ? 'restored' : 'pending'
          return
        }
        const start = changedSpelling(this.local, part)
        if (start !== undefined) {
          // A second change, local revision or search dispute remains
          // ineligible. Only confirm() can use the recovered spelling.
          this.spellingStart = start
          this.local = part
          this.retry = 'restored'
          return
        }
      }
      return this.block()
    }
    if (source === 'local' && this.retry === 'pending' &&
        (!this.requestStem || restoredRequest(this.requestStem,part))) this.retry = 'restored'
    this[source] = part
    if (source === 'remote' && part.length >= 2) this.prefixReady?.()
  }

  private block() {
    this.cancelEarly()
    this.blocked = true
    this.prefixReady?.()
  }

  // A numeric disagreement can veto the edit even after a prefix
  // rollback. No restored spelling can authorize a numeric edit.
  async amountConflict(reader: CommandReader, final: string, signal: AbortSignal) {
    if (signal.aborted || !reader.ready || !this.frames.length) return false
    // Use the numeric review already running alongside the hosted
    // request. A decoded unit stays provisional until its final and
    // the full prefix history have both arrived.
    if(pixelCandidate(final)){
      const pcm=Buffer.concat(this.frames)
      this.frames=[]
      const exact=await reader.decode(pcm,signal)
      if(exact&&!signal.aborted)this.pixels.corroborate(final,exact)
      return false
    }
    if(repeatedHeader(final)){
      const pcm=Buffer.concat(this.frames)
      this.frames=[]
      const other=await reader.decode(pcm,signal)
      if(other&&!signal.aborted)this.header.corroborate(final,other)
      return false
    }
    const n = amount(final)
    const row = needsRowReview(final)
    if (n === undefined || !row && n % 10 !== 8 && !/吧(?:[，,]?快点儿?)?[。.!！]?$/u.test(final)) return false
    const pcm = Buffer.concat(this.frames)
    this.frames = []
    const other = await reader.decode(pcm, signal)
    const peer = other && !signal.aborted ? amount(other) : undefined
    // A complete decode can corroborate the boundary after a row
    // name. It cannot nominate a name, number or change of its own.
    if (row && other && !signal.aborted && peer === n && reviewedRow(final,other))
      this.rowReading = {device:final,whole:other}
    return peer !== undefined && peer !== n
  }

  completeRevision(words:string) {
    return this.revisionTrace.complete(words)
  }

  // Negated options stay local. A hosted prefix, if one already exists,
  // has veto power only. A rollback, a missing tail or a different first
  // choice invalidates the entire turn, even if the last label matches.
  async revise(reader: CommandReader, final: string, signal: AbortSignal, hold?:RevisionHold) {
    const choice = choiceRevision(final)
    if (!choice || !reader.ready || signal.aborted || !this.frames.length) return
    const expected = revisionPrefix(choice.words)
    const consistent = () => (this.blocked || hold)
      ? this.revisionTrace.agrees(choice.words, hold)
      : !this.pendingLabel && !!this.local &&
      (this.correctionWitness === undefined || this.correctionWitness === choice.words) &&
      (this.retry === 'correction' ? expected === revisionWords(this.local) :
        !this.retry && expected.startsWith(revisionWords(this.local))) &&
      choice.words.startsWith(revisionWords(this.remote))
    if (!consistent()) return
    const pending = reader.decode(Buffer.concat(this.frames), signal)
    this.frames = []
    const other = await pending
    if (other && consistent() && !signal.aborted && choiceRevision(other)?.words === choice.words)
      return choice.request
  }

  // For short commands the first hosted partial can arrive after both
  // local results. Keep only the agreement, never delay the hosted final.
  // Its cancellation, timeout or a new contradiction also releases us.
  private waitForPrefix(signal: AbortSignal) {
    return new Promise<void>((resolve) => {
      const finish = () => {
        signal.removeEventListener('abort', finish)
        this.prefixReady = undefined
        resolve()
      }
      this.prefixReady = finish
      signal.addEventListener('abort', finish, { once: true })
    })
  }

  private matchesDevice(preview: string) {
    return !this.blocked && !this.pendingLabel && this.retry !== 'pending' && this.retry !== 'correction' && !!this.local && preview.startsWith(this.local) &&
      !(this.roleEcho && this.retry) && (!this.needsLiteralPreview || preview === this.local) &&
      (this.spellingStart === undefined || restoredSpelling(this.local, this.spellingStart, preview))
  }

  // When the action only became clear after command-end the entire
  // preview must have caught up. No inferred label or repaired prefix.
  lateCandidate(lastPreview: string, final: string) {
    return !this.retry && !this.roleEcho && !this.remote && !this.early && words(lastPreview) === words(final) &&
      this.local === prefixWords(final) && this.matchesDevice(this.local) &&
      (!!fixedNavigation(final) || fixedChoice(final))
  }

  async confirm(reader: CommandReader, final: string, accepted: string, signal: AbortSignal,
                visibleLabel?: (remote: string) => boolean, late = false) {
    if(this.revisedPage&&typeof fixedNavigation(final)?.target!=='string')return false
    const expected = words(final)
    const preview = prefixWords(final)
    if (this.early && this.early.phrase !== expected) this.cancelEarly()
    if (this.early?.pendingPage || (this.early?.roleEnd && !fixedChoice(final))) {
      this.cancelEarly()
      return false
    }
    const early = this.early
    if (
      (!early && !reader.ready) ||
      !this.matchesDevice(preview) ||
      signal.aborted ||
      !this.frames.length ||
      expected !== words(accepted)
    )
      return false
    const pending = early?.result ?? reader.decode(Buffer.concat(this.frames), signal)
    this.frames = []
    const other = await pending
    if (!other || early?.abort.signal.aborted || !this.matchesDevice(preview) || signal.aborted) return false
    const literal = words(other) === expected
    if (late || this.needsLiteralPreview) {
      // Do not use visibility or synonyms for a late or repaired turn.
      // The late stream must cover all but one syllable. After a repeated
      // control word or role require the whole request. Either wait ends as soon
      // as a hosted final, cancellation or contradiction arrives.
      if (!literal || (this.needsLiteralPreview && !(fixedChoice(final) || fixedNavigation(final) ||
          fixedCategory(final) || fixedTaskFilters(final) || fixedSidebars(final)))) return false
      const enough = this.needsLiteralPreview ? preview.length : Math.max(2, preview.length - 1)
      while (this.matchesDevice(preview) && !signal.aborted && preview.startsWith(this.remote) &&
          this.remote.length < enough) await this.waitForPrefix(signal)
      return this.matchesDevice(preview) && !signal.aborted && preview.startsWith(this.remote) &&
        this.remote.length >= enough
    }
    if (!literal && !matchingReset(final, other, this.remote)) return false
    if (this.remote.length < 2) await this.waitForPrefix(signal)
    // A confirmed spelling needs the entire role. If its last syllable
    // is arriving after both local results, keep the agreement alive in
    // the existing race. Never supply that syllable or extend the deadline.
    if (literal && visibleLabel && !this.retry && this.spellingStart === undefined &&
        !preview.startsWith(this.remote) && this.remote.length === preview.length - 1 &&
        roleEnds.some(role=>preview.endsWith(role) && this.remote.endsWith(role.slice(0,-1)))) {
      const before = this.remote
      while (this.matchesDevice(preview) && !signal.aborted && !early?.abort.signal.aborted &&
          this.remote === before) await this.waitForPrefix(signal)
    }
    if (!this.matchesDevice(preview) || early?.abort.signal.aborted || signal.aborted || this.remote.length < 2) return false
    if (literal && (preview.startsWith(this.remote) || (this.spellingStart === undefined && !!visibleLabel?.(this.remote)))) return true
    return !this.retry && this.spellingStart === undefined && matchingReset(final, other, this.remote)
  }

  async matchSearch(reader: CommandReader, final: string, device: string, hosted: string, signal: AbortSignal) {
    const a = words(device), b = words(hosted)
    if (!reader.ready || signal.aborted || !this.frames.length || words(final) !== a) return
    // An extra reading of matching finals can only veto. Never derive a
    // new query from a partial, a shortened spelling or a third reader.
    if (a === b) {
      const ending = reviewListEnding(device, hosted)
      const terms = (this.blocked || this.revisedPage) && this.remote && !a.startsWith(this.remote)
        ? pairedListTerms(device, hosted) : undefined
      const rollback = terms && terms.device.length <= 4 && this.remote.length > a.length - terms.device.length &&
        this.remote.length <= a.length
      if (!ending && !rollback) return
      const pcm = Buffer.concat(this.frames)
      this.frames = []
      const other = await reader.decode(pcm, signal)
      if (!other || signal.aborted) return
      if (ending && words(other) === a.slice(0, -1) + '呗') return 'conflict' as const
      if (rollback && words(other).startsWith(this.remote) && disputedListSearch(device, other))
        return 'conflict' as const
      return
    }
    if (this.blocked || this.retry || this.pendingLabel ||
        !this.local || !a.startsWith(this.local) ||
        this.remote.length < 2 || !b.startsWith(this.remote)) return
    const pending = reader.decode(Buffer.concat(this.frames), signal)
    this.frames = []
    const result = await pending
    if (!result || signal.aborted || this.blocked) return
    // A pause inside a dictated search value is not evidence for a
    // joined spelling. Check the actual third sentence before folding.
    if (boxDictation(device) && (!boxDictation(final) || !boxDictation(result))) return
    const other = words(result)
    return other === a ? 'device' as const : other === b ? 'hosted' as const : undefined
  }
}
