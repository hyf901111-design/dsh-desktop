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
  private pressed = false
  private readonly tasks = new Set<AbortController>()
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
      case 'utterance': {
        const text = cleanSpeech(event.text)
        this.update({speech:'listening', partial:'', level:0})
        if (/^(?:请)?(?:停止监听|退出监听|关闭麦克风|停止聆听|关闭语音控制|停止录音|别听了)[。！!]*$/u.test(text)) {
          this.endListening()
          return
        }
        if (text) this.enqueue(text,true)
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
    if (!this.capture) this.enqueue(value.trim(),false)
  }

  private cancelTasks() {
    for (const task of this.tasks) task.abort()
    this.tasks.clear()
  }

  private enqueue(text: string, spoken: boolean) {
    if (this.disposed || !text) return
    if (stopCommand(text)) {
      this.cancelTasks()
      this.update({running:false, message:'已停止', error:false})
      return
    }
    if (text.length > 2000) return this.update({error:true, message:'指令过长，请分段操作'})
    if (!spoken) this.cancelTasks()
    if (this.tasks.size >= 5) return this.update({error:true, message:'待执行的指令较多，请稍后再说'})
    const task = new AbortController()
    this.tasks.add(task)
    this.update({running:true, message:(this.tasks.size>1 ? '已排队 · ' : '正在准备 · ') + text, error:false})
    // Voice follow-ups wait for the preceding result and lease cleanup.
    // Typed corrections and stop commands can still interrupt immediately.
    this.queue = this.queue.then(async () => {
      if (task.signal.aborted) return
      try {
        const result = await this.execution.run(text, task.signal, label => {
          if (!task.signal.aborted) this.update({message:label + ' · ' + text})
        })
        if (!task.signal.aborted) this.update({running:this.tasks.size>1, message:result, error:false})
      } catch (error) {
        if (!task.signal.aborted) {
          // A queued click may depend on a page which failed to open.
          this.cancelTasks()
          this.update({running:false, error:true,
            message:error instanceof Error ? error.message.slice(0, 300) : '操作中断，请检查目标窗口'})
        }
      } finally {
        this.tasks.delete(task)
      }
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
