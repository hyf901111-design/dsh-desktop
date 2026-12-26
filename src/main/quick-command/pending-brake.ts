const priority = { cadence: 0, lead: 1, voice: 2, word: 3, clause: 4, revision: 5 } as const
type HoldStage = keyof typeof priority

// A new word can release a pending result or turn into a brake. No
// event here grants a click. Repeated evidence cannot extend the hold.
export class PendingBrake {
  private hold?: {
    promise: Promise<void>
    complete(): void
    timer: ReturnType<typeof setTimeout>
    stage: HoldStage
    started: number
    duration: number
    hesitation?: boolean
    negativeLead?: boolean
  }
  get pending() { return this.hold?.promise }

  // A very fast navigation can otherwise outrun the next audio packet.
  // This is the remaining time after measured silence and the native
  // final, spent concurrently with recognition, never after it.
  cadence(ms: number) {
    if (!this.hold && ms > 0 && ms <= 360) this.wait('cadence', ms)
  }

  // Bridge only the gap to the first eligible audio packet. An
  // isolated sound cannot qualify for the longer speech timeout.
  lead() {
    this.wait('lead', 180)
  }

  onset() {
    this.wait('voice', 540)
  }

  // A device can take about a second to emit the first word of a
  // resumed phrase. Reserve the last 200 ms only for measured voiced
  // frames. Neither signal can start a hold or move the onset clock.
  sustain(source: 'level' | 'speech' = 'level') {
    const current = this.hold
    const budget = source === 'speech' ? 1100 : 900
    if (!current || current.stage !== 'voice' || current.duration >= budget) return
    current.duration = budget
    clearTimeout(current.timer)
    const remaining = Math.max(0, budget - (performance.now() - current.started))
    current.timer = setTimeout(() => this.release(), remaining)
  }

  private wait(stage: HoldStage, ms: number) {
    const current = this.hold
    if (current) {
      // Promote the same promise. A result may already be awaiting it.
      // Repeats and weaker signals must not renew its deadline.
      if (priority[stage] <= priority[current.stage]) return
      if (stage === 'lead') ms = Math.max(ms, current.started + current.duration - performance.now())
      clearTimeout(current.timer)
      current.stage = stage
      current.started = performance.now()
      current.duration = ms
      current.timer = setTimeout(() => this.release(), ms)
      return
    }
    let complete!: () => void
    const promise = new Promise<void>(resolve => { complete = resolve })
    this.hold = { promise, complete, timer: setTimeout(() => this.release(), ms), stage, started: performance.now(), duration:ms }
  }

  // Only an active result with a prior negative onset can be revoked
  // by this unstable connector. A conditional or an object alone
  // provides no such evidence. Never repair text for execution.
  revisedObjection(words: string) {
    return !!this.hold?.negativeLead &&
      /^如果先?(?:别|不要)(?:去|过去|切换?|进|开|打开|跳)了[吧啊呀]?$/u.test(words.replace(/[\s，,。.!！、]/gu,''))
  }

  partial(words: string) {
    const text = words.replace(/[\s，,。.!！、]/gu, '')
    // A vocative and a stop can arrive in separate updates. At the
    // start of a breath 哎 can surface as 爱. It can only keep an
    // existing hold alive. It can never cancel or start an action.
    const call = text.replace(/^(?:哎呀?|嗯|啊|呃|唉|诶|欸|嗳|喂|爱){0,2}(?:(?:麻烦|请)?[你您])?/u, '')
    if (text && !call) {
      if (this.hold) this.wait('word', 1020)
      return
    }
    if (this.hold && call !== text &&
        /^(?:先|先?(?:[别憋鳖]|不[用要]?)(?:再?(?:动|点|做|改|操作?|执行?)了?)?|先?[停等]一?)$/u.test(call))
      return this.wait('clause', 1440)
    if (this.hold && /^先?(?:[别憋鳖]|不[要用])(?:动|点|做|改|操作|执行)了?我(?:改主?|反悔?|自[己]?|说[错反]?|不想?)?$/u.test(call))
      return this.wait('clause', 1440)
    // A repeated wait can arrive as a vocative, a rolling "再等等",
    // then a cancellation. Even an uncertain address may hold an
    // existing result, never cancel it. A concrete object releases it.
    if (this.hold && /^(?:再|先)?(?:等一?等|稍等)(?:先?(?:取(?:消(?:先?别(?:动|做|点|改|执行?|操作?)?了?)?)?|别(?:动|做|点|改|执行?|操作?)?了?)?)?$/u.test(call))
      return this.wait('revision',1840)
    if (this.hold && /^(?:再|先)?(?:等一?|稍)$/u.test(call))
      return this.wait('word',880)
    // A spoken correction may repeat before its object arrives.
    // Keep a single deadline from the first 不对. A named object such
    // as 取消筛选 releases it, and only a final can withdraw the action.
    if (this.hold && /^(?:不对){1,3}(?:不|算了?|先?(?:取(?:消(?:先?别(?:动|做|点|改|执行?|操作?)?了?)?)?|别(?:动|做|点|改|执行?|操作?)了?)?)?$/u.test(call))
      return this.wait('revision', 1840)
    // A decoder may drop the verb while revising a stop. This can
    // neither renew the deadline nor delay an unrelated object.
    if (this.hold?.stage === 'clause' && call === '我' && call !== text) return
    // A hesitation can replace a filler in the next local update. Only
    // bridge an existing pause and release on any unrelated continuation.
    const waiting = /^(?:先?等一?会儿?|(?:先|再)?(?:等一?等|等一下|稍等)(?=我?(?:先|暂时|就|还是)?不))/u
    if (this.hold && waiting.test(call)) {
      this.hold.hesitation = true
      if (!call.replace(waiting,'')) return this.wait('clause',1440)
    }
    // A rolling revision can repeat the end of a hesitation, then
    // temporarily drop the negation. Only tolerate a bare fragment
    // after an observed wait. A subject or a new request releases it.
    // The same clause timer still applies. This cannot veto anything.
    if (this.hold?.hesitation &&
        /^会儿?(?:我?(?:先|暂时|就|还是)?不?(?:去|过去?|切换?|跳|进|打开?|开|看|点|选|改|做|弄|用)?了?)?$/u.test(call.replace(waiting,'')))
      return this.wait('clause',1440)
    const prefix = waiting.test(call) ? call.replace(waiting,'') :
      text.replace(/^(?:哎呀?|嗯|啊|呃|唉|诶|欸|嗳|喂){1,2}/u, '')
    // 不过 and 如果 sometimes exchange places across two live
    // updates. Keep the same deadline while a veto is still forming.
    if (this.hold && /^(?:不|不过)$/u.test(call)) this.hold.negativeLead = true
    if (this.hold?.negativeLead && call === '如果') return
    if (this.hold && (!prefix.startsWith('如果') || this.hold.negativeLead) &&
        /^(?:但是?|不过|可是|还是|如果)先?(?:别|不[要用])(?:去|过去?|切换?|跳|进|打开?|开|看|点|选|改|做|弄|用)?$/u.test(prefix))
      return this.wait('clause', 1020)
    // Do not release the first result one syllable before “不去了”.
    // This is a bounded hold, not a veto. A named object (“先不改标题”)
    // or a distinct next action releases immediately.
    // A bare 不过 is also a conjunction. Keep the short word budget
    // until it actually resolves to 不过去 or a separate instruction.
    if (this.hold && (prefix === '不过' || /^我?(?:暂时?|还[是]?|先|就)$/u.test(prefix)))
      return this.wait('word', 880)
    if (this.hold && /^我?(?:先|暂时|就|还是)?不(?:去|过去?|切换?|跳|进|打开?|开|看|点|选|改|做|弄|用)?$/u.test(prefix)) {
      // 还是 also starts a contrastive clause. Like 但是 and 不过,
      // it cannot buy another interval after its word hold is active.
      if (this.hold.stage === 'word' && prefix.startsWith('还是')) return
      return this.wait('clause', 1020)
    }
    // 取消 can introduce a retraction or an unrelated filter action.
    // Leave room for a pause and four more syllables (保持原样). An
    // overlapping 一 or 下 after a stop may also resolve on the next
    // partial. Hold once, never interpret any of these as a cancellation.
    if (/^先?取消(?:[保维](?:持原?)?|刚(?:才(?:的?[操指命]?)?)?)?$/u.test(prefix))
      return this.wait('clause', 1440)
    // 不 → 不要 can be followed by a long decoder gap before 动了.
    // Hold once at the negation, release on a concrete object such as
    // 不要动原表, and never renew the deadline on repeated partials.
    if (/^(?:请你?|麻烦你?)?(?:暂时|先|还是)?不[要用]再?(?:[动做弄改点]|操作?|执行?)?$/u.test(prefix))
      return this.wait('clause', 1020)
    if (/^先?(?:算[了啦](?:先?不(?:要再?)?|先)|[等停]一下[一下])$/u.test(prefix))
      return this.wait('clause', 880)
    // A speaker can pause after 我 or 刚才. Start the second and last
    // interval when 说 first arrives. A duplicated 说/错/反 is still
    // that same interval, even if the rolling decoder drops the verb
    // and restores it. Only an actual retraction can cancel the action.
    if (/^我?(?:刚才|刚刚|刚)?(?:那个|这个)?说说?(?:[错反]|(?:错错|反反)了?)?$/u.test(prefix))
      return this.wait('clause', 880)
    // A pronoun can precede the first verb by several decoder updates.
    // Only extend once, even when a partial repeats or revises itself.
    // A provisional 憋 can still become 别 on the final. It buys time
    // for clarification only. A literal cancellation or a different
    // word must still go through the normal interruption path.
    // The first partial of 先别动 or 先停一下 may be just 先. It
    // cannot release the prior turn. A distinct verb (先查, 先打开…)
    // releases it immediately. Repeats cannot renew the hold.
    if (/^(?:先(?:停一?|等一?)?|(?:暂时|先|还是)?不)$/u.test(prefix) ||
        /^(?:先)?[别憋鳖](?:再)?(?:(?:做|作|坐|点|动|改|停|执行|操作)了?)?$/u.test(prefix) ||
        /^(?:我|我?刚(?:才|刚)?(?:[那这]个?)?)$/u.test(prefix) ||
        /^(?:但是?|不过|可是|还是)我?(?:先|暂时|就|还是)?(?:不(?:去|过去?|切换?|跳|进|打[开]?|开|看|点|选|改|做|弄|用)?)?$/u.test(prefix))
      this.wait('word', 880)
    else if (/^(?:先)?(?:算|取|别|别点|别做|别改|别执|别执行|停|停一|等|等一)$/u.test(prefix))
      this.wait('word', 540)
    else this.release()
  }

  release() {
    const previous = this.hold
    if (!previous) return
    this.hold = undefined
    clearTimeout(previous.timer)
    previous.complete()
  }
}
