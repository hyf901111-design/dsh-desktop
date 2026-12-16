import { randomUUID } from 'node:crypto'
import type { ResearchVoiceController } from '../state/research-voice'
import type { ResearchVoiceEvent, ResearchVoiceRequest, ResearchVoiceState } from '../../shared/research-voice'
import type { CommandExecution } from './execution'
import { cleanSpeech, stopCommand } from './utterance'

export type CommandView = {
  speech?: ResearchVoiceState
  partial: string
  level: number
  running: boolean
  message: string
  error: boolean
}

export class CommandController {
  private readonly sessionId = randomUUID()
  private capture?: ResearchVoiceRequest
  private pressed?: number
  private current?: AbortController
  private queue = Promise.resolve()
  private disposed = false
  private view: CommandView = { partial:'', level:0, running:false, message:'', error:false }

  constructor(private voice: Pick<ResearchVoiceController, 'startCommand' | 'stop' | 'cancel'>,
    private execution: Pick<CommandExecution, 'run' | 'dispose'>, private draw: (state: CommandView) => void) {}

  private update(patch: Partial<CommandView>) {
    this.view = { ...this.view, ...patch }
    if (!this.disposed) this.draw(this.view)
  }

  key(down: boolean) {
    if (this.disposed) return
    if (down) {
      if (this.pressed !== undefined) return
      this.pressed = Date.now()
      this.microphone()
    } else if (this.pressed !== undefined) {
      const held = Date.now() - this.pressed
      this.pressed = undefined
      // Tap toggles dictation, hold is push-to-talk. Do not leave a microphone
      // running when the key is released during a system permission dialog.
      if (held >= 300 && this.capture) this.finish()
    }
  }

  microphone() {
    if (this.disposed) return
    if (this.capture) return this.finish()
    const request = this.capture = {sessionId:this.sessionId, requestId:randomUUID()}
    const result = this.voice.startCommand(request, event => this.receive(request, event))
    if (!result.ok && this.capture === request) this.clearSpeech(result.error || '暂时无法开启麦克风')
  }

  private finish() {
    if (!this.capture || this.view.speech === 'transcribing') return
    const result = this.voice.stop(this.capture)
    if (!result.ok) this.clearSpeech(result.error || '录音结束失败')
    else if (this.capture) this.update({speech:'transcribing'})
  }

  private clearSpeech(error?: string) {
    this.capture = undefined
    this.update({speech:undefined, partial:'', level:0, ...(error && {message:error, error:true})})
  }

  private receive(request: ResearchVoiceRequest, event: ResearchVoiceEvent) {
    if (this.disposed || request !== this.capture || !('requestId' in event) || event.requestId !== request.requestId) return
    switch (event.type) {
      case 'state': this.update({speech:event.state}); break
      case 'level': this.update({level:event.level}); break
      case 'partial': this.update({partial:event.text}); break
      case 'error': this.clearSpeech(event.message); break
      case 'cancelled': this.clearSpeech(); break
      case 'final': {
        const text = cleanSpeech(event.text)
        this.clearSpeech(text ? undefined : '没听清，请再说一次')
        if (text) this.submit(text)
        break
      }
    }
  }

  submit(value: string) {
    const text = value.trim()
    if (this.disposed || !text || this.capture) return
    if (stopCommand(text)) return this.stop()
    if (text.length > 2000) return this.update({error:true, message:'指令过长，请分段操作'})
    this.current?.abort()
    const task = this.current = new AbortController()
    this.update({running:true, message:'正在准备 · ' + text, error:false})
    // Await cancellation and lease cleanup before dispatching any correction.
    this.queue = this.queue.then(async () => {
      if (task.signal.aborted) return
      try {
        const result = await this.execution.run(text, task.signal, label => {
          if (!task.signal.aborted) this.update({message:label + ' · ' + text})
        })
        if (!task.signal.aborted) this.update({running:false, message:result, error:false})
      } catch (error) {
        if (!task.signal.aborted) this.update({running:false, error:true,
          message:error instanceof Error ? error.message.slice(0, 300) : '操作中断，请检查目标窗口'})
      } finally {
        if (this.current === task) this.current = undefined
      }
    })
  }

  stop() {
    const request = this.capture
    this.capture = undefined
    this.pressed = undefined
    if (request) this.voice.cancel(request)
    this.current?.abort()
    this.current = undefined
    this.update({running:false, speech:undefined, partial:'', level:0, error:false, message:'已停止'})
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.execution.dispose()
  }
}
