// Wait only when speech has actually resumed before a pending result.
// A new word can release the result or turn into a brake. No time is
// added to a command followed by silence. Neither event grants a click.
export class PendingBrake {
  private hold?: { promise: Promise<void>; complete(): void; timer: ReturnType<typeof setTimeout>; ambiguous: boolean }
  get pending() { return this.hold?.promise }

  onset() {
    this.wait(false, 540)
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
    this.hold = { promise, complete, timer: setTimeout(() => this.release(), ms), ambiguous }
  }

  partial(words: string) {
    const prefix = words.replace(/[\s，,。.!！、]/gu, '').replace(/^(?:哎呀?|嗯|唉|诶|喂)/u, '')
    // A pronoun can precede the first verb by several decoder updates.
    // Only extend once, even when a partial repeats or revises itself.
    // A provisional 憋 can still become 别 on the final. It buys time
    // for clarification only. A literal cancellation or a different
    // word must still go through the normal interruption path.
    if (/^(?:先)?[别憋鳖](?:再)?(?:(?:做|作|坐|点|动|改|停|执行|操作)了?)?$/u.test(prefix) ||
        /^(?:我|我?刚(?:才|刚)?(?:[那这]个?)?|我?(?:刚才|刚刚|刚)?(?:那个|这个)?说说?[错反]?)$/u.test(prefix) ||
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
