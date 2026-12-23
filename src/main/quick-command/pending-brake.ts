// Wait only when speech has actually resumed before a pending result.
// A new word can release the result or turn into a brake. No time is
// added to a command followed by silence. Neither event grants a click.
export class PendingBrake {
  private hold?: { promise: Promise<void>; complete(): void; timer: ReturnType<typeof setTimeout>; ambiguous: boolean }
  get pending() { return this.hold?.promise }

  onset(ambiguous = false) {
    const current = this.hold
    // Only the first possible stop syllable can extend an onset. Never
    // keep a result waiting for repeated partials or a missing decoder.
    if (current && (!ambiguous || current.ambiguous)) return
    if (current) {
      clearTimeout(current.timer)
      current.ambiguous = true
      current.timer = setTimeout(() => this.release(), 540)
      return
    }
    let complete!: () => void
    const promise = new Promise<void>(resolve => { complete = resolve })
    this.hold = { promise, complete, timer: setTimeout(() => this.release(), 540), ambiguous }
  }

  partial(words: string) {
    if (/^(?:哎呀?|嗯|唉|诶|喂)?(?:先)?(?:算|取|取消|取消刚才的?|别|别点|别执|别执行|停|停一|等|等一|不|不用|不要)$/u.test(words.replace(/[\s，,。.!！]/gu,'')))
      this.onset(true)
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
