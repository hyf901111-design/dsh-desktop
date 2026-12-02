import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import type { ResearchVoiceNativeEvent } from '../../shared/research-voice'
import type { ResearchVoiceNative } from './research-voice'

type VoiceChild = ChildProcessByStdio<Writable, Readable, null>
type Capture = {
  id: string
  child: VoiceChild
  output: string
  timer?: ReturnType<typeof setTimeout>
  listening: boolean
  stopRequested: boolean
}

const errors = {
  'microphone-unavailable': '无法打开默认麦克风。请检查系统声音设置中的输入设备，然后重试。',
  'model-unavailable': '无法载入本地语音模型。请重新安装 EWork Odyssey 后重试。',
  'empty-input': '没有识别到语音，请再试一次。',
  'recognition-failed': '本地语音识别失败，请重试。'
} as const
type ErrorCode = keyof typeof errors

/** The helper owns its microphone and runs recognition on-device with no audio files. */
export function createResearchVoiceHelper(root: string, platform: 'linux' | 'win32'): ResearchVoiceNative {
  const windows = platform === 'win32'
  const executable = join(root, windows ? 'sherlock-research-voice.exe' : 'sherlock-research-voice')
  const model = join(root, 'ggml-base-q5_1.bin')
  try {
    accessSync(executable, constants.X_OK)
    accessSync(model, constants.R_OK)
  } catch {
    throw new Error('缺少可执行的语音模块或本地语音模型，请检查安装包')
  }

  let capture: Capture | undefined
  let listener: ((event: ResearchVoiceNativeEvent) => void) | undefined

  function release(value: Capture): void {
    if (capture !== value) return
    capture = undefined
    clearTimeout(value.timer)
    value.child.kill('SIGKILL')
    value.child.stdin.destroy()
    value.child.stdout.destroy()
  }

  function fail(value: Capture, code: ErrorCode): void {
    if (capture !== value) return
    release(value)
    const message = windows && code === 'microphone-unavailable'
      ? '无法打开默认麦克风。请检查 Windows 的输入设备和「隐私和安全性 > 麦克风」中的桌面应用访问权限。'
      : errors[code]
    listener?.({ type: 'error', requestId: value.id, code, message })
  }

  function handleLine(value: Capture, line: string): void {
    const separator = line.indexOf('\t')
    if (separator < 0) return
    const type = line.slice(0, separator)
    const body = line.slice(separator + 1)
    const requestId = value.id
    if (type === 'state' && body === 'listening') {
      value.listening = true
      clearTimeout(value.timer)
      value.timer = setTimeout(() => fail(value, 'recognition-failed'), 100_000)
      if (!value.stopRequested) listener?.({ type: 'state', state: body, requestId })
    } else if (type === 'state' && body === 'transcribing') {
      clearTimeout(value.timer)
      value.timer = setTimeout(() => fail(value, 'recognition-failed'), 120_000)
      listener?.({ type: 'state', state: body, requestId })
    } else if (type === 'level' && body && !value.stopRequested) {
      const level = Number(body)
      if (Number.isFinite(level)) listener?.({ type, level, requestId })
    } else if (type === 'partial' && !value.stopRequested) {
      listener?.({ type, text: body, requestId })
    } else if (type === 'final') {
      release(value)
      listener?.({ type, text: body, requestId })
    } else if (type === 'error') {
      fail(value, Object.hasOwn(errors, body) ? body as ErrorCode : 'recognition-failed')
    }
  }

  return {
    init(callback) { listener = callback },
    setEnabled() { /* The focused BrowserWindow handles shortcuts for this helper. */ },
    start(id, locale) {
      if (capture) throw new Error('Voice capture is already active')
      const language = /^([a-z]{2,3})(?:-|$)/i.exec(locale)?.[1]?.toLowerCase() || 'zh'
      const child = spawn(executable, [model, language], { stdio: ['pipe', 'pipe', 'ignore'], shell: false, windowsHide: true })
      const value: Capture = { id, child, output: '', listening: false, stopRequested: false }
      capture = value
      value.timer = setTimeout(() => fail(value, 'microphone-unavailable'), 15_000)
      child.on('error', () => fail(value, 'model-unavailable'))
      child.stdin.on('error', () => fail(value, 'recognition-failed'))
      child.on('close', () => fail(value, 'recognition-failed'))
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (text: string) => {
        if (capture !== value) return
        value.output += text
        if (value.output.length > 65_536) {
          fail(value, 'recognition-failed')
          return
        }
        let newline = value.output.indexOf('\n')
        while (capture === value && newline >= 0) {
          const line = value.output.slice(0, newline)
          value.output = value.output.slice(newline + 1)
          handleLine(value, line)
          newline = value.output.indexOf('\n')
        }
      })
    },
    stop(id) {
      if (!capture || capture.id !== id || capture.stopRequested) return
      if (!capture.listening) {
        release(capture)
        listener?.({ type: 'cancelled', requestId: id })
        return
      }
      capture.stopRequested = true
      capture.child.stdin.write('s')
    },
    cancel(id) {
      if (capture?.id === id) release(capture)
    },
    dispose() {
      if (capture) release(capture)
      listener = undefined
    }
  }
}
