import { HostedCommandStream, transcribeCommand, type CommandTranscriber, type OpenHostedVoice } from '../hosted-composer-voice'

// All audio stays in the main process until the local prefix and level checks
// pass. A less certain phrase is held for the normal final intent check.
export class CommandVoice {
  private readonly sockets = new Set<HostedCommandStream>()
  private spare?: HostedCommandStream
  private current?: HostedCommandStream
  private prefix = ''
  private frames: Uint8Array[] = []
  private bytes = 0
  private ended = false
  private invalid = false
  private liveText = ''

  constructor(
    private open: OpenHostedVoice,
    private available: () => boolean,
    private canStream: (text: string) => boolean,
    private preview: (text: string) => void
  ) {}

  // At most one silent preconnection. Never renew it on an idle timer.
  prepare() {
    if ((this.spare && !this.spare.closed) || this.sockets.size >= 2 || !this.available()) return
    const stream = this.spare = new HostedCommandStream(this.open)
    this.sockets.add(stream)
    void stream.result.then(() => {
      this.sockets.delete(stream)
      if (this.spare === stream) this.spare = undefined
      if (this.current === stream) this.liveText = ''
    })
  }

  private take() {
    this.prepare()
    const stream = this.spare?.closed ? undefined : this.spare
    this.spare = undefined
    return stream
  }

  partial(text: string) {
    this.prefix = text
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

  frame(pcm: Uint8Array | undefined, last: boolean) {
    if (this.invalid || this.ended) return
    if ((!last || pcm !== undefined) && (!(pcm instanceof Uint8Array) || !pcm.length || pcm.length%2 ||
        this.bytes+pcm.length > 12*32_000)) {
      this.reset()
      this.invalid = true
      return
    }
    if (!this.bytes) this.prepare()
    if (pcm) {
      this.frames.push(pcm)
      this.bytes += pcm.length
    }
    this.flush()
    this.ended = last
    if (last) this.current?.finish()
  }

  private flush() {
    if (this.ended || !this.bytes || !this.prefix || this.invalid) return
    if (!this.available()) { this.reset(); this.invalid = true; return }
    if (!this.canStream(this.prefix)) {
      // A local revision may turn an imperative into a question. Stop the
      // upload and never treat a partial cloud transcript as confirmation.
      if (this.current) {
        this.current.cancel()
        this.liveText = ''
        this.frames = []
      }
      return
    }
    if (!this.current) {
      const stream = this.take()
      if (!stream) return
      this.current = stream
      stream.partial = text => {
        if (text && this.current === stream && !this.ended && this.available()) {
          const previous = this.liveText || this.prefix
          this.liveText = previous.startsWith(text) ? previous : text
          this.preview(this.liveText)
        }
      }
      this.prepare()
    }
    for (const frame of this.frames) this.current.write(frame)
    this.frames = []
  }

  // Detach before the next utterance. Only the controller can consume the
  // result, in utterance order, after accepting the local final transcript.
  detach(clip?: Uint8Array): CommandTranscriber | undefined {
    // Native builds predating live frames only attach PCM to the final event.
    const legacy = !this.bytes && clip instanceof Uint8Array && clip.length && !(clip.length%2) && clip.length <= 12*32_000
    const stream = this.current, frames = legacy ? [clip] : this.frames
    const valid = (legacy || (this.ended && this.bytes > 0)) && !this.invalid
    if (valid) this.current = undefined
    this.reset()
    if (!valid) return
    return async signal => {
      if (signal.aborted) { stream?.cancel(); return '' }
      if (stream) return stream.read(signal)
      if (!this.available()) return undefined
      const late = this.take()
      if (!late) return undefined
      return transcribeCommand(frames.length === 1 ? frames[0]! : Buffer.concat(frames), late, signal)
    }
  }

  reset() {
    this.current?.cancel()
    this.current = undefined
    this.frames = []
    this.bytes = 0
    this.prefix = ''
    this.ended = this.invalid = false
    this.liveText = ''
  }

  dispose() {
    this.reset()
    for (const stream of this.sockets) stream.cancel()
    this.spare = undefined
    this.sockets.clear()
  }
}
