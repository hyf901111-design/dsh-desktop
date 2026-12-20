import { createInterface } from 'node:readline'
import { createBackend, resultForHost } from './index.js'

const controller = new AbortController()
let backend, commandOnly, busy = false
const output = value => process.stdout.write(JSON.stringify(value) + '\n')
const close = async () => { controller.abort(); await backend?.close().catch(() => {}); process.exit(0) }
process.on('SIGTERM', () => void close())
process.on('SIGINT', () => void close())
const lines = createInterface({ input: process.stdin })
lines.on('close', () => void close())
for await (const line of lines) {
  let message
  try {
    message = JSON.parse(line)
    if (message.op === 'close') { await close(); break }
    if (busy) throw Error('桌面操作正在进行')
    busy = true
    const command = message.agentSessionId?.startsWith('quick-command-') || message.warmCommand === true
    // A prewarmed Siren connection cannot donate a foreground-capable
    // driver (or its old observations) to a different kind of session.
    if (backend && (commandOnly !== command || backend.connected === false && message.op === 'tools')) {
      await backend.close().catch(() => {})
      backend = undefined
    }
    commandOnly = command
    backend ??= await createBackend(message.backend, { commandOnly, nativeDirectory: process.argv[2], hostPid: Number(process.argv[3]), signal: controller.signal })
    const result = message.op === 'tools' ? { data: { tools: backend.tools, guidance: backend.guidance } }
      : resultForHost(await backend.call(message.name, message.arguments, controller.signal, {
        command, commandRpcId:message.commandRpcId,
        scrollTarget:message.scrollTarget, webControl:message.webControl
      }))
    output({ id: message.id, result })
  } catch (error) { output({ id: message?.id, error: String(error.message ?? error) }) }
  finally { busy = false }
}
