// A pause after reported speech can produce two native utterances. Keep
// only the scope of the quotation, never its text, audio or a proposed
// action. A plain stop and an ordinary pause are not quote introductions.
const preamble = /^(?:嗯|那|你先别动|先?别动|不要操作|先?别操作|别执行|不要执行){0,2}/u
const introductions = [
  /^我(?:这边)?(?:只是|就是|只|就|来|现在|正在)?(?:在|来|给你)?(?:念|读|复述|引用|转述)(?:一下|一遍|下)?(?:这|那|下面这|接下来这|下一?)?(?:一?[句条个])?(?:话|指令|命令|例子|原话|内容)?/u,
  /^(?:(?:我(?:只是|就是|就|来)?(?:给你)?)?举(?:个|一个)例子|比如说|(?:假如|如果|假设)我说)/u,
  /^(?:下面|接下来|下一)(?:这|的)?(?:一?[句条个])(?:话|指令|命令)?(?:只是|就是|是)(?:示例|例子|举例|转述)/u,
  /^(?:同事|朋友|有人|别人|[他她]们?)(?:刚才|刚刚|刚|之前)?(?:说|让|叫|建议)(?:的是|要|我|你)?/u,
]
const scopeMs = 3200

export class CommandQuotation {
  private nextUntil = -Infinity
  private introductionOnly = false
  private inside = false

  get held() { return this.inside }

  observe(raw: string, now = performance.now()) {
    const words = raw.slice(0, 256).replace(/[\s，,。！!？?：:、；;.“”"'‘’]/gu, '')
    if (!words) return this.inside
    if (now <= this.nextUntil) this.inside = true
    this.nextUntil = -Infinity
    const body = words.replace(preamble, '')
    const marker = introductions.find(re => re.test(body))?.exec(body)?.[0]
    if (marker) this.inside = true
    this.introductionOnly = marker === body
    return this.inside
  }

  finish(raw: string, now = performance.now()) {
    const blocked = this.observe(raw, now)
    // Decide on the first words of the following utterance. Once it
    // starts in scope, a long quote cannot age back into an instruction.
    if (this.introductionOnly) this.nextUntil = now + scopeMs
    this.inside = this.introductionOnly = false
    return blocked
  }
}
