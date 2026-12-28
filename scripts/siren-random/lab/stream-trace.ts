// One per socket. A spare can outlive its warm-up row. Only the row
// which began writing gets the outcome, including a late cancellation.
type Outcome = 'write-error' | 'finish-error' | 'receive-error' | 'cancelled' | 'final' | 'early-final'
type Phase = 'upload' | 'finish' | 'result'
type Summary = {
  outcome: Outcome
  phase: Phase
  attemptedBytes: number
  completedBytes: number
}

export class StreamTrace {
  private owner?: object
  private done = false
  private phase: Phase = 'upload'
  private attemptedBytes = 0
  private completedBytes = 0

  constructor(
    private readonly row: () => object,
    private readonly report: (summary: Summary) => void,
  ) {}

  begin(bytes: number) {
    this.owner ??= this.row()
    this.attemptedBytes += bytes
  }

  // Count successful WebSocket callbacks, not acknowledgements by the ASR.
  sent(bytes: number) {
    this.completedBytes += bytes
  }

  finishing() {
    this.phase = 'finish'
  }

  finished() {
    this.phase = 'result'
  }

  receive(type: 'error' | 'cancelled' | 'final' | 'partial' | 'state') {
    const current = !this.done && this.owner === this.row()
    if (type === 'error') this.end('receive-error')
    if (type === 'cancelled') this.end('cancelled')
    if (type === 'final') this.end(this.phase === 'upload' ? 'early-final' : 'final')
    return current
  }

  end(outcome: Outcome) {
    if (this.done) return
    this.done = true
    if (this.owner !== this.row()) return
    const { phase, attemptedBytes, completedBytes } = this
    this.report({ outcome, phase, attemptedBytes, completedBytes })
  }
}
