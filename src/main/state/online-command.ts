import { HostedCommandStream, maxCommandAudioBytes, type OpenHostedVoice } from '../hosted-composer-voice'

// A pause gives the recognizer a head start, never permission to act.
// Continue measuring actual PCM until the native capture ends. New sound
// moves the sample marker, including audio that arrives on the final tap.
export class OnlineCommandPhrase {
  private readonly first: HostedCommandStream
  private current: HostedCommandStream
  private prefix = ''
  private hold?: { sample: number; tail: Uint8Array[] }
  private bytes = 0
  private pause?: number
  private heardWords = false
  private ended = false
  private done = false
  private resolve!: (text?: string) => void
  readonly result = new Promise<string | undefined>(resolve => { this.resolve = resolve })
  partial?: (text: string) => void

  constructor(private readonly open: OpenHostedVoice) {
    this.first = this.current = this.watch(new HostedCommandStream(open))
  }

  get closed() { return this.done }

  private watch(stream: HostedCommandStream) {
    stream.partial = text => {
      if (this.done || this.ended || this.current !== stream) return
      // A pause after a short filler may yield an empty transcript.
      // Finish early only once this stream has heard actual words.
      // This preview cannot supply a command, target or final result.
      this.heardWords = /[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(text.slice(0, 2000))
      this.partial?.(this.prefix + text)
      this.finishDuringPause()
    }
    void stream.result.then(text => {
      if (!text?.trim() || text.length > 2000) this.complete()
    })
    return stream
  }

  // The first useful partial can arrive between two microphone packets.
  // Start closing the upload on whichever arrives last, voice evidence or
  // a native pause. A later onset invalidates this marker even when the
  // server has already produced its final. Dispatch still waits for end.
  private finishDuringPause() {
    if (this.done || this.ended || !this.pause || !this.heardWords || this.hold || this.current !== this.first) return
    this.hold = { sample: this.pause, tail: [] }
    this.first.finish()
  }

  private complete(text?: string) {
    if (this.done) return
    this.done = true
    this.partial = undefined
    this.hold = undefined
    this.first.cancel()
    if (this.current !== this.first) this.current.cancel()
    this.resolve(text)
  }

  cancel() { this.complete() }

  frame(packet: Uint8Array | undefined, sample: number | undefined, last: boolean) {
    if (this.done || this.ended) return
    if (packet?.byteLength) {
      this.bytes += packet.byteLength
      if (packet.byteLength % 2 || this.bytes > maxCommandAudioBytes) return this.complete()
    }
    if (!this.bytes || (sample !== undefined && (!Number.isSafeInteger(sample) || sample < 0)))
      return this.complete()

    this.pause = sample
    if (this.hold && sample !== this.hold.sample) {
      // Exactly one possible split. Wait for the previous connection to
      // close and upload only the as-yet unsent PCM. Never execute either
      // half alone, even on timeout, logout, or an empty continuation.
      const buffered = this.hold.tail
      this.hold = undefined
      this.current = this.watch(new HostedCommandStream(async (signal, receive) => {
        const first = (await this.first.result)?.trim()
        if (signal.aborted || this.done || !first) return
        this.prefix = first.replace(/[。.!！,，、]+$/u, '') + '，'
        return this.open(signal, receive)
      }))
      for (const part of buffered) this.current.write(part)
    }
    if (packet?.byteLength) {
      if (this.hold) this.hold.tail.push(packet)
      else this.current.write(packet)
    }
    if (last) {
      this.ended = true
      if (!this.hold) this.current.finish()
      void this.current.result.then(text => this.complete(text?.trim() ? this.prefix + text.trim() : undefined))
    } else this.finishDuringPause()
  }
}
