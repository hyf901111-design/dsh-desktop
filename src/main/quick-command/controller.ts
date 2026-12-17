import { randomUUID } from 'node:crypto'
import type { ResearchVoiceController } from '../state/research-voice'
import type { ResearchVoiceEvent, ResearchVoiceRequest, ResearchVoiceState } from '../../shared/research-voice'
import type { CommandExecution } from './execution'
import { cleanSpeech, stopCommand } from './utterance'
import { endListening, VoiceIntent } from './voice-intent'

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
  private readonly intent = new VoiceIntent()
  private pressed = false
  private task?: AbortController
  private pending: string[] = []
  private latest = ''
  private draining?: Promise<void>
  private disposed = false
  private view: CommandView = { partial:'', level:0, running:false, message:'', error:false }

  constructor(private voice: Pick<ResearchVoiceController, 'startCommand' | 'stop' | 'cancel'>,
    private execution: Pick<CommandExecution, 'run' | 'dispose'> & Partial<Pick<CommandExecution, 'steer'>>, private draw: (state: CommandView) => void) {}

  private update(patch: Partial<CommandView>) {
    this.view = { ...this.view, ...patch }
    if (!this.disposed) this.draw(this.view)
  }

  key(down: boolean) {
    if (this.disposed || this.pressed === down) return
    this.pressed = down
    // A chord starts hands-free capture. Key repeat and release never submit.
    if (down) this.microphone()
  }

  microphone() {
    if (this.disposed) return
    if (this.capture) return this.endListening()
    const request = this.capture = {sessionId:this.sessionId, requestId:randomUUID()}
    const result = this.voice.startCommand(request, event => this.receive(request, event))
    if (!result.ok && this.capture === request) this.clearSpeech(result.error || '暂时无法开启麦克风')
  }

  private endListening() {
    const request = this.capture
    this.clearSpeech()
    if (request) this.voice.cancel(request)
  }

  private clearSpeech(error?: string) {
    this.capture = undefined
    this.intent.reset()
    this.update({speech:undefined, partial:'', level:0, ...(error && {message:error, error:true})})
  }

  private receive(request: ResearchVoiceRequest, event: ResearchVoiceEvent) {
    if (this.disposed || request !== this.capture || !('requestId' in event) || event.requestId !== request.requestId) return
    switch (event.type) {
      case 'state': this.update({speech:event.state}); break
      case 'level': this.intent.level(event.level); this.update({level:event.level}); break
      case 'partial': this.update({partial:this.intent.preview(event.text)}); break
      case 'error': this.clearSpeech(event.message); break
      case 'cancelled': this.clearSpeech(); break
      case 'utterance': {
        const text = this.intent.accept(event.text)
        this.update({speech:'listening', partial:'', level:0})
        if (!text) break
        if (endListening(text)) {
          this.endListening()
          return
        }
        this.dispatch(text,true)
        break
      }
      case 'final': {
        const text = cleanSpeech(event.text)
        this.clearSpeech(text ? undefined : '没听清，请再说一次')
        if (text) this.submit(text)
        break
      }
    }
  }

  submit(value: string) {
    if (!this.capture) this.dispatch(value.trim(),false)
  }

  private cancelTasks() {
    this.pending = []
    this.intent.reset()
    this.task?.abort()
  }

  private dispatch(text: string, spoken: boolean) {
    if (this.disposed || !text) return
    if (stopCommand(text)) {
      this.cancelTasks()
      this.update({running:false, message:'已停止', error:false})
      return
    }
    if (text.length > 2000) return this.update({error:true, message:'指令过长，请分段操作'})
    if (!spoken) this.cancelTasks()
    this.latest = text
    this.update({running:true, message:text, error:false})
    this.pending.push(text)
    this.forwardSpeech()
    this.startDrain()
  }

  // While the model is working, send speech straight into its next step.
  // Only setup, a target switch or cancellation needs a separate run.
  private forwardSpeech() {
    if (!this.task || this.task.signal.aborted) return
    while (this.pending.length && this.execution.steer?.(this.pending[0]!)) this.pending.shift()
  }

  private startDrain() {
    if (this.draining || !this.pending.length) return
    this.draining = Promise.resolve().then(async () => {
      while (this.pending.length) {
        const text = this.pending.shift()!
        const task = this.task = new AbortController()
        try {
          const result = await this.execution.run(text, task.signal, label => {
            if (!task.signal.aborted && !this.pending.length) this.update({message:label + ' · ' + this.latest})
          }, () => this.forwardSpeech())
          if (!task.signal.aborted && !this.pending.length) this.update({running:false, message:result, error:false})
        } catch (error) {
          if (!task.signal.aborted) {
            this.cancelTasks()
            this.update({running:false, error:true,
              message:error instanceof Error ? error.message.slice(0, 300) : '操作中断，请检查目标窗口'})
          }
        } finally {
          this.task = undefined
        }
      }
    }).finally(() => {
      this.draining = undefined
      this.startDrain()
    })
  }

  stop() {
    this.endListening()
    this.pressed = false
    this.cancelTasks()
    this.update({running:false, message:'已停止', error:false})
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.execution.dispose()
  }
}
