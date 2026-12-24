// Wait only when speech has actually resumed before a pending result.
// A new word can release the result or turn into a brake. No time is
// added to a command followed by silence. Neither event grants a click.
export class PendingBrake {
  private hold?: {
    promise: Promise<void>
    complete(): void
    timer: ReturnType<typeof setTimeout>
    ambiguous: boolean
    started: number
    sustained?: boolean
  }
  get pending() { return this.hold?.promise }

  onset() {
    this.wait(false, 540)
  }

  // A continuing voice can precede the first device partial by more
  // than half a second. The meter may lengthen an existing hold once
  // only, never create one or renew it on background noise.
  sustain() {
    const current = this.hold
    if (!current || current.ambiguous || current.sustained) return
    current.sustained = true
    clearTimeout(current.timer)
    const remaining = Math.max(0, 900 - (performance.now() - current.started))
    current.timer = setTimeout(() => this.release(), remaining)
  }

  private wait(ambiguous: boolean, ms: number) {
    const current = this.hold
    // Only the first possible stop syllable can extend an onset. Never
    // keep a result waiting for repeated partials or a missing decoder.
    if (current && (!ambiguous || current.ambiguous)) return
    if (current) {
      clearTimeout(current.timer)
      current.ambiguous = true
      current.timer = setTimeout(() => this.release(), ms)
      return
    }
    let complete!: () => void
    const promise = new Promise<void>(resolve => { complete = resolve })
    this.hold = { promise, complete, timer: setTimeout(() => this.release(), ms), ambiguous, started: performance.now() }
  }

  partial(words: string) {
    const text = words.replace(/[\s，,。.!！、]/gu, '')
    const prefix = text.replace(/^(?:哎呀?|嗯|啊|呃|唉|诶|喂){1,2}/u, '')
    // “嗯…等等” may still be in the same breath. A filler on its own
    // is not an instruction and cannot stop or revive a pending turn.
    if (text && !prefix) {
      if (this.hold) this.wait(true, 1020)
      return
    }
    // A pronoun can precede the first verb by several decoder updates.
    // Only extend once, even when a partial repeats or revises itself.
    // A provisional 憋 can still become 别 on the final. It buys time
    // for clarification only. A literal cancellation or a different
    // word must still go through the normal interruption path.
    // The first partial of 先别动 or 先停一下 may be just 先. It
    // cannot release the prior turn. A distinct verb (先查, 先打开…)
    // releases it immediately. Repeats cannot renew the hold.
    if (/^先(?:停一?|等一?)?$/u.test(prefix) ||
        /^(?:先)?[别憋鳖](?:再)?(?:(?:做|作|坐|点|动|改|停|执行|操作)了?)?$/u.test(prefix) ||
        // A rolling window can briefly duplicate 错/反 before the
        // recognizer restores 说错了. Never release on that overlap.
        /^(?:我|我?刚(?:才|刚)?(?:[那这]个?)?|我?(?:刚才|刚刚|刚)?(?:那个|这个)?说说?(?:[错反]|(?:错错|反反)了?)?)$/u.test(prefix) ||
        /^(?:但是?|不过|可是|还是)我?(?:先|暂时|就|还是)?(?:不(?:去|过去?|切换?|跳|进|打[开]?|开|看|点|选|改|做|弄|用)?)?$/u.test(prefix))
      this.wait(true, 880)
    else if (/^(?:先)?(?:算|取|取消|取消刚才的?|取消保(?:持原?)?|别|别点|别做|别改|别执|别执行|停|停一|等|等一|不|不用|不要)$/u.test(prefix))
      this.wait(true, 540)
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
