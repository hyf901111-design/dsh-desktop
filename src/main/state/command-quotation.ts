import { sameLabel, syllables } from '../quick-command/interface-sounds'
import { casualMention, pastPreamble, recalledSpeech, reportedAfterthought, reportedSpeaker } from '../../shared/spoken-navigation'

// A pause after reported speech can produce two native utterances. Keep
// only the scope of the quotation, never its text, audio or a proposed
// action. A plain stop and an ordinary pause are not quote introductions.
// The timing word in a no-action lead can vary or be misheard
// (真的 / 正在). It has no effect without both a literal negation
// and action verb, and a separate introduction to reported speech.
const preamble = /^(?:嗯|那(?!时|会|阵|个)|哎呀?|(?:请你?|你)?(?:先)?(?:别|不要|不用)(?:真的?|正在|现在|立刻|马上|立即|直接|急着)?(?:动|操作|执行|做)){0,3}/u
const introductions = [
  casualMention,
  recalledSpeech,
  pastPreamble,
  /^(?:唉)?(?:我们?|咱们)?(?:只是|就是|是说|只|就)?(?:想|先|来)?(?:(?:假设|设想|想象)一?下|(?:假如|假设)说|(?:做|作|提|举|说)一?个假设|打一?个比方|比方说)(?:啊|吧|哈)?/u,
  /^我(?:这边)?(?:只是|就是|只|就|来|现在|正在|先)?(?:在|再|来|给你)?(?:照着)?(?:念|读|复述|引用|转述)(?:一下|一遍|下)?(?:这|那|下面这|接下来这|下一?)?(?:一?[句条个])?(?:话|指令|命令|例子|原话|内容)?/u,
  /^(?:我?(?:只是|就是|就|来|只)?(?:给你)?举(?:个|一个)例子|比如说|(?:假如|如果|假设)我说)/u,
  /^(?:下面|接下来|以下)(?:这句话|这段话|这条指令)?是(?:同事|朋友|别人|[他她]们?)(?:刚才|刚刚|之前)?(?:说的|的原话|的建议)/u,
  /^(?:下面|接下来|下一)(?:这|的)?(?:一?[句条个])(?:话|指令|命令)?(?:只是|就是|是)(?:示例|例子|举例|转述)/u,
  reportedSpeaker,
]
const scopeMs = 3200
// The first on-device partial can arrive over a second after a qualified
// voice frame. Bound that lag without delaying any normal command.
const firstWordMs = 1500

// Veto only, downstream of an explicit no-action lead. When 原话
// loses its initial, do not rely on the rhyme alone. Require a reading
// verb and a spoken measure immediately before the two final syllables.
function readingCue(verb: string, subject: string) {
  const reading = /读|说|念|讲|照着|转述|复述/u.test(verb)
  if (reading && sameLabel(subject,'原话')) return true
  const sounds = syllables(verb)
  const measure = /(?:^|\.)yi\.(?:bian|xia|shang|ci|ju|duan|sheng)$/u
  if (!measure.test(sounds)) return false
  if (sameLabel(subject,'原话')) return true
  return /^(?:[bpmfdtnlgkhjqxryw]|zh?|ch?|sh?)?uan\.hua$/u.test(syllables(subject)) &&
    (reading || /(?:^|\.)(?:[nl]ian|du|jiang|fu\.shu|zhuan\.shu)$/u.test(sounds.replace(measure, '')))
}

function quotation(words: string) {
  let body = words.replace(preamble, '')
  // A reported question often ends in a request not to act, followed
  // by the example after a pause. Carry the veto for that one example.
  // Finding the cue inside a dictated value or an ordinary stop is not
  // sufficient. A completed example consumes the scope immediately.
  const inquiry = /^(?:刚才|刚刚|之前)?(?:同事|朋友|有人|别人|对方|[他她]们?)(?:刚才|刚刚?|之前|在|也)?问(?:我|你|我们)?(?:应该|要|该)?(?:怎么|如何)(?:操作|用|做|说|控制|使用|切换)/u.exec(body)
  const handsOff = /^(?:请你?|你)?(?:先|暂时)?(?:别|不要|不用)(?:真的?|直接|立刻)?(?:动|操作|执行|做)了?$/u
  if (inquiry) {
    const rest = body.slice(inquiry[0].length)
    return {found:true,intro:!rest || handsOff.test(rest)}
  }
  const report = reportedSpeaker.exec(body)
  if (report && handsOff.test(body.slice(report[0].length))) return {found:true,intro:true}
  // After an explicit no-action request, a single unreliable syllable
  // following "我照着…" must not turn a quotation into a fresh command.
  const lead = words.slice(0, words.length - body.length)
  // With an explicit no-action lead, even a distorted “我…一遍原话”
  // can announce a quote. The sound match is only a veto. An art search,
  // dictation, a plain stop or a quote already under way cannot carry it.
  if (/(?:别|不要|不用)/u.test(lead)) {
    // A complete explicit no-action lead followed by “I'm practising”
    // protects one following utterance, even if a pause split off the
    // words “this command”. A named practice activity does not qualify.
    if (/^我(?:只?是|就|现在|这边)?(?:在|再|正在)练习(?:一?下)?$/u.test(body))
      return {found:true,intro:true}
    // 念 may arrive as 练. Carry the veto across the pause only if
    // the speaker names a sentence or instruction and has not yet
    // spoken it. A practice activity or a bare stop is not a quote.
    if (/^我(?:这边)?(?:只是|就是|只|就|先|现在|正在)?[在再]?练习?(?:一下|一遍)?[这那](?:一?句(?:话|台词)?|个句子|一?条(?:指令|命令|口令))$/u.test(body))
      return { found: true, intro: true }
    const cue = /^我(\p{Script=Han}{1,8})(\p{Script=Han}{2})$/u.exec(body)
    if (cue && !/看|画|图|搜|找|查|要|打开|进入|指向|切|选|点|改|输入|填写|粘贴|写|复制|删|发给/u.test(cue[1]!) &&
        readingCue(cue[1]!,cue[2]!)) {
      return { found: true, intro: true }
    }
  }
  if (/(?:别|不要|不用)/u.test(lead) &&
      /^我(?:就是|只是|就|只|现在)?在?(?:照着|跟着)\p{Script=Han}?$/u.test(body)) {
    return { found: true, intro: true }
  }
  let found = false
  // "Just an example" and "I'll read the original" may be adjacent.
  // Only carry the scope across a pause if nothing was quoted yet.
  for (let i = 0; i < 3 && body; i++) {
    const marker = introductions.find(re => re.test(body))?.exec(body)?.[0]
    if (!marker) break
    found = true
    body = body.slice(marker.length)
  }
  return { found: found || reportedAfterthought(words), intro: found && !body }
}

const compact = (raw: string) => raw.slice(0,256).replace(/[\s，,。！!？?：:、；;.“”"'‘’]/gu, '')
export function reportedCommand(raw: string) {
  return quotation(compact(raw)).found
}

export class CommandQuotation {
  private nextUntil = -Infinity
  private started?: number
  private introductionOnly = false
  private inside = false

  get held() { return this.inside }

  onset(now = performance.now()) {
    if (now <= this.nextUntil) this.started ??= now
  }

  interrupted() { this.started = undefined }

  observe(raw: string, now = performance.now()) {
    const words = compact(raw)
    if (!words) return this.inside
    if (now <= this.nextUntil || (this.started !== undefined && now - this.started <= firstWordMs))
      this.inside = true
    this.started = undefined
    this.nextUntil = -Infinity
    const { found, intro } = quotation(words)
    if (found) this.inside = true
    this.introductionOnly = intro
    return this.inside
  }

  finish(raw: string, now = performance.now()) {
    // A bare hypothesis can announce a command after a pause. Check
    // it only on the final: a partial 假设 may still become 假设检验.
    // Permit the repeated 想 after an explicit 想假设 only as a veto.
    const lead = compact(raw).replace(preamble, '')
    const hypothetical = /^(?:唉)?(?:我们?|咱们)?(?:只是|就是|是说|只|就)?(?:(?:想|先)?(?:假设|假如)|想假设想)$/u.test(lead)
    const blocked = this.observe(raw, now) || hypothetical
    this.started = undefined
    // Once it starts in scope, a long quote cannot age back into an instruction.
    if (this.introductionOnly || hypothetical) this.nextUntil = now + scopeMs
    this.inside = this.introductionOnly = false
    return blocked
  }
}
