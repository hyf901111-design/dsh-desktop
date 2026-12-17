import { randomUUID } from 'node:crypto'
import type { ChildProcessWithoutNullStreams, SpawnOptionsWithoutStdio } from 'node:child_process'
import { createWriteStream, existsSync, type WriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import type { RuntimePhase, RuntimeSnapshot } from '../../shared/contracts'
import { ensureDshFileDropResearchCanvasCompatibility } from '../state/dsh-file-drop-compat'

export interface HarnessRuntimeOptions {
  dshEntryPath: string
  nodeExecutablePath: string
  nodeEntryPath: string
  dshPatchPath: string
  bundledSkillDirectory: string
  bundledWebSearchEntry: string
  bundledMarketInstallerEntry: string
  bundledResearchTaskEntry: string
  bundledFundResearchEntry?: string
  bundledIntegrationEntry?: string
  imageSubjectsBinary?: string
  computerUseBinary?: string
  computerUseExecutables?: Record<string, string>
  integrationEndpoint?: {url:string;token:string}
  bundledMemoryEntry?: string
  memoryEndpoint?: {url:string;token:string}
  localSearchUrl: string
  accountEndpoint?: { url: string; token: string }
  localSearchToken: string
  researchContext?: { url: string; token: string; boardsToken?:string }
  dshHome: string
  logPath: string
  launchProcess(
    executablePath: string,
    args: string[],
    options: SpawnOptionsWithoutStdio
  ): ChildProcessWithoutNullStreams
  startupTimeoutMs?: number
  startupProfile?: { upgraded: boolean; installed: boolean; durationMs: number }
  onChanged(snapshot: RuntimeSnapshot): void
}

export function buildHarnessArguments(port: number, patchPath?: string): string[] {
  return [
    'web',
    ...(patchPath ? ['--patch', patchPath] : []),
    '--host',
    '127.0.0.1',
    '--port',
    String(port)
  ]
}

export function buildHarnessSpawnOptions(
  launchDirectory: string,
  dshHome: string,
  platform: NodeJS.Platform = process.platform,
  environment: NodeJS.ProcessEnv = process.env,
  bundledSkillDirectory?: string,
  bundledWebSearchEntry?: string,
  localSearch?: { url: string; token: string },
  bundledMarketInstallerEntry?: string,
  bundledResearchTaskEntry?: string,
  researchContext?: { url: string; token: string; boardsToken?:string },
  bundledFundResearchEntry?: string
): SpawnOptionsWithoutStdio {
  const { ELECTRON_RUN_AS_NODE: _runAsNode, ...parentEnvironment } = environment
  const pathKey = platform === 'win32' ? 'Path' : 'PATH'

  return {
    cwd: launchDirectory,
    env: {
      ...parentEnvironment,
      DSH_HOME: dshHome,
      SHERLOCK_DESKTOP_PARENT_PID: String(process.pid),
      ...(bundledSkillDirectory
        ? { DSH_BUNDLED_SKILL_DIR: bundledSkillDirectory }
        : {}),
      ...(bundledWebSearchEntry
        ? { DSH_DESKTOP_WEB_SEARCH_ENTRY: bundledWebSearchEntry }
        : {}),
      ...(bundledMarketInstallerEntry
        ? { DSH_DESKTOP_MARKET_INSTALLER_ENTRY: bundledMarketInstallerEntry }
        : {}),
      ...(bundledResearchTaskEntry
        ? { DSH_DESKTOP_RESEARCH_TASK_ENTRY: bundledResearchTaskEntry }
        : {}),
      ...(bundledFundResearchEntry
        ? { DSH_DESKTOP_FUND_RESEARCH_ENTRY: bundledFundResearchEntry }
        : {}),
      ...(localSearch
        ? {
            SHERLOCK_LOCAL_SEARCH_URL: localSearch.url,
            SHERLOCK_LOCAL_SEARCH_TOKEN: localSearch.token,
            DSH_WEB_FETCH_PROVIDER: process.env.DSH_WEB_FETCH_PROVIDER ?? 'sherlock-browser'
          }
        : {}),
      ...(researchContext
        ? {
            SHERLOCK_RESEARCH_CONTEXT_URL: researchContext.url,
            SHERLOCK_RESEARCH_CONTEXT_TOKEN: researchContext.token,
            SHERLOCK_RESEARCH_BOARDS_TOKEN: researchContext.boardsToken
          }
        : {}),
      NO_COLOR: '1',
      [pathKey]: environment[pathKey] ?? environment.PATH ?? ''
    },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  }
}

export function buildNodeArguments(
  nodeEntryPath: string,
  dshEntryPath: string,
  port: number,
  patchPath?: string
): string[] {
  return [
    '--expose-internals',
    nodeEntryPath,
    dshEntryPath,
    ...buildHarnessArguments(port, patchPath)
  ]
}

export function updateReadyStability(
  readySince: number | undefined,
  healthy: boolean,
  now: number,
  stabilityWindowMs = 500
): { readySince: number | undefined; ready: boolean } {
  if (!healthy) return { readySince: undefined, ready: false }
  const stableSince = readySince ?? now
  return {
    readySince: stableSince,
    ready: now - stableSince >= stabilityWindowMs
  }
}

export function harnessStartupTimeout(platform: NodeJS.Platform, upgraded: boolean): number {
  if (platform === 'win32') return 120_000
  if (platform === 'darwin' && upgraded) return 90_000
  return 45_000
}

export class HarnessRuntime {
  private generation = 0
  private firstLaunch = true
  private stopping?: Promise<boolean>
  private child?: ChildProcessWithoutNullStreams
  private logStream?: WriteStream
  private phase: RuntimePhase = 'idle'
  private message = 'Harness is not running.'
  private launchDirectory?: string
  private url?: string
  private readonly logLines: string[] = []

  constructor(private readonly options: HarnessRuntimeOptions) {}

  snapshot(): RuntimeSnapshot {
    return {
      phase: this.phase,
      message: this.message,
      launchDirectory: this.launchDirectory,
      url: this.url,
      logs: [...this.logLines]
    }
  }

  async start(launchDirectory: string): Promise<void> {
    const stopped = this.stop()
    const generation = this.generation
    await stopped
    if (generation !== this.generation || this.child) return
    this.launchDirectory = launchDirectory
    this.url = undefined

    if (!existsSync(this.options.dshEntryPath)) {
      this.setState('failed', `Harness entry was not found: ${this.options.dshEntryPath}`)
      return
    }
    if (!existsSync(this.options.nodeExecutablePath)) {
      this.setState('failed', `Bundled Node.js runtime was not found: ${this.options.nodeExecutablePath}`)
      return
    }
    if (!existsSync(this.options.nodeEntryPath)) {
      this.setState('failed', `Harness diagnostic entry was not found: ${this.options.nodeEntryPath}`)
      return
    }
    if (!existsSync(this.options.dshPatchPath)) {
      this.setState('failed', `EWork Odyssey runtime patch was not found: ${this.options.dshPatchPath}`)
      return
    }

    await mkdir(this.options.dshHome, { recursive: true })
    await mkdir(dirname(this.options.logPath), { recursive: true })
    if (generation !== this.generation) return
    this.logStream = createWriteStream(this.options.logPath, { flags: 'a' })

    try {
      const compatibility = await ensureDshFileDropResearchCanvasCompatibility(
        this.options.dshHome
      )
      if (compatibility.status === 'patched') {
        this.writeLog('[desktop] applied dsh-file-drop Research canvas compatibility')
      } else if (compatibility.status === 'unsupported') {
        this.writeLog(`[desktop] skipped dsh-file-drop compatibility: ${compatibility.reason}`)
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.writeLog(`[desktop] failed to apply dsh-file-drop compatibility: ${message}`)
    }

    if (generation !== this.generation) return
    const profile = this.firstLaunch ? this.options.startupProfile : undefined
    this.firstLaunch = false
    await this.startAttempt(launchDirectory, generation, profile)
  }

  private async startAttempt(
    launchDirectory: string,
    generation: number,
    profile?: HarnessRuntimeOptions['startupProfile'],
    previousPort?: number
  ): Promise<void> {
    let port = await reservePort()
    if (port === previousPort) port = await reservePort()
    if (generation !== this.generation) return
    if (port === previousPort) {
      this.setState('failed', 'Could not reserve a different local port for Harness.')
      return
    }
    const url = `http://127.0.0.1:${port}`
    const args = buildNodeArguments(
      this.options.nodeEntryPath,
      this.options.dshEntryPath,
      port,
      this.options.dshPatchPath
    )
    const startupTimeoutMs =
      this.options.startupTimeoutMs ?? harnessStartupTimeout(process.platform, !!profile?.upgraded)

    this.writeLog(`\n[desktop] starting ${new Date().toISOString()}`)
    const startedAt = Date.now()
    if (profile) {
      this.writeLog(`[desktop] profile ${profile.installed ? 'installed' : 'reused'} in ${profile.durationMs}ms, upgrade=${profile.upgraded}`)
    }
    this.writeLog(`[desktop] attempt=${previousPort ? 2 : 1} timeout=${startupTimeoutMs}ms`)
    this.writeLog(`[desktop] launch directory ${launchDirectory}`)
    this.writeLog(`[desktop] endpoint ${url}`)
    this.setState('starting', 'Starting EWork Odyssey…')

    let child: ChildProcessWithoutNullStreams
    try {
      child = this.options.launchProcess(
        this.options.nodeExecutablePath,
        args,
        buildHarnessSpawnOptions(
          launchDirectory,
          this.options.dshHome,
          process.platform,
          { ...process.env, SHERLOCK_ACCOUNT_BRIDGE: this.options.accountEndpoint ? JSON.stringify(this.options.accountEndpoint) : undefined,
            EWORK_IMAGE_SUBJECTS_BINARY: this.options.imageSubjectsBinary,
            EWORK_COMPUTER_USE_BINARY:this.options.computerUseBinary,
            EWORK_COMPUTER_USE_EXECUTABLES: this.options.computerUseExecutables ? JSON.stringify(this.options.computerUseExecutables) : undefined,
            EWORK_INTEGRATION_BRIDGE:this.options.integrationEndpoint?JSON.stringify(this.options.integrationEndpoint):undefined,
            EWORK_MEMORY_BRIDGE:this.options.memoryEndpoint?JSON.stringify(this.options.memoryEndpoint):undefined,
            DSH_DESKTOP_MEMORY_ENTRY:this.options.bundledMemoryEntry,
            DSH_DESKTOP_INTEGRATION_ENTRY:this.options.bundledIntegrationEntry },
          this.options.bundledSkillDirectory,
          this.options.bundledWebSearchEntry,
          {
            url: this.options.localSearchUrl,
            token: this.options.localSearchToken
          },
          this.options.bundledMarketInstallerEntry,
          this.options.bundledResearchTaskEntry,
          this.options.researchContext,
          this.options.bundledFundResearchEntry
        )
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.writeLog(`[utility] launch failed: ${message}`)
      this.setState('failed', `Harness could not start: ${message}`)
      return
    }
    this.child = child

    child.stdout.on('data', (chunk: Buffer) => {
      if (this.child === child) this.writeChunk('stdout', chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      if (this.child === child) this.writeChunk('stderr', chunk)
    })
    child.once('spawn', () => this.writeLog('[desktop] Bundled Node.js Harness process started'))
    child.once('error', (error) => {
      this.writeLog(`[node] ${error.stack ?? error.message}`)
      if (this.child !== child || this.stopping) return
      this.child = undefined
      this.setState('failed', `Harness could not start: ${error.message}`)
    })
    child.once('exit', (code, signal) => {
      const detail = signal ? `signal ${signal}` : formatExitCode(code ?? -1)
      this.writeLog(`[node] Harness process exited (${detail})`)
      if (this.child !== child || this.stopping) return
      this.child = undefined
      const cause = extractFailureCause(this.logLines)
      this.setState(
        'failed',
        cause
          ? `Harness stopped unexpectedly (${detail}).
${cause}`
          : `Harness stopped unexpectedly (${detail}).`
      )
    })

    const stages = new Set<string>()
    const recordStage = (stage: string) => {
      if (generation !== this.generation || stages.has(stage)) return
      stages.add(stage)
      this.writeLog(`[desktop] ${stage} +${Date.now() - startedAt}ms`)
    }
    const progressTimer = setInterval(
      () => this.writeLog(`[desktop] waiting for Harness (${Math.round((Date.now() - startedAt) / 1000)}s)`),
      10_000
    )
    const ready = await waitUntilReady(
      url,
      () => generation === this.generation && this.child === child && child.exitCode === null,
      startupTimeoutMs,
      recordStage
    ).finally(() => clearInterval(progressTimer))

    if (generation !== this.generation || this.child !== child) return
    if (ready) {
      recordStage('Harness ready')
      this.url = url
      this.setState('ready', 'Harness is ready.')
      return
    }

    recordStage('Harness startup timed out')
    const fatal = latestHarnessAttemptLogs(this.logLines).some(line =>
      /^\[stderr\] \[harness-node\] (?:DSH entry failed|startup error|uncaught exception):/.test(line)
    )
    const cause = fatal ? extractFailureCause(this.logLines) : undefined
    await this.stopChild(child)
    if (generation !== this.generation || this.child) return
    if (!previousPort && !cause) {
      this.writeLog('[desktop] retrying timed-out Harness once on a new port')
      await this.startAttempt(launchDirectory, generation, undefined, port)
      return
    }
    this.setState('failed', cause ?? `Harness did not become ready within ${Math.round(startupTimeoutMs / 1000)} seconds.`)
  }

  async stop(): Promise<void> {
    const generation = ++this.generation
    const child = this.child
    if (child) {
      this.setState('stopping', 'Stopping Harness…')
      await this.stopChild(child)
    }
    if (generation !== this.generation || this.child) return
    this.closeLog()
    this.url = undefined
    if (this.phase !== 'failed') this.setState('idle', 'Harness is not running.')
  }

  // Quit and timeout can race. Both must wait for the same exit before
  // another process may open the profile, including after a forced kill.
  private async stopChild(child: ChildProcessWithoutNullStreams): Promise<void> {
    if (this.stopping) {
      await this.stopping
      return
    }
    this.stopping = Promise.resolve().then(() => terminateHarness(child))
    const exited = await this.stopping
    this.stopping = undefined
    if (exited) this.child = undefined
    else this.setState('failed', 'Harness did not exit. Restart was cancelled to protect the existing session.')
  }

  private setState(phase: RuntimePhase, message: string): void {
    this.phase = phase
    this.message = message
    this.options.onChanged(this.snapshot())
  }

  private writeChunk(source: 'stdout' | 'stderr', chunk: Buffer): void {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) {
      if (line.length > 0) this.writeLog(`[${source}] ${line}`)
    }
  }

  private writeLog(line: string): void {
    this.logLines.push(line)
    if (this.logLines.length > 200) this.logLines.splice(0, this.logLines.length - 200)
    this.logStream?.write(`${line}\n`)
  }

  private closeLog(): void {
    this.logStream?.end()
    this.logStream = undefined
  }
}

async function terminateHarness(child: ChildProcessWithoutNullStreams): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode != null) return true
  return new Promise(resolve => {
    const finish = (exited: boolean) => {
      clearTimeout(timer)
      child.off('exit', onExit)
      resolve(exited)
    }
    const onExit = () => finish(true)
    child.once('exit', onExit)
    let timer = setTimeout(() => {
      timer = setTimeout(() => finish(false), 4_000)
      child.kill('SIGKILL')
    }, 4_000)
    child.kill('SIGTERM')
  })
}

function latestHarnessAttemptLogs(logLines: readonly string[]): readonly string[] {
  for (let index = logLines.length - 1; index >= 0; index -= 1) {
    if (logLines[index]?.trimStart().startsWith('[desktop] starting ')) {
      return logLines.slice(index + 1)
    }
  }
  return logLines
}

export function extractFailureCause(logLines: readonly string[]): string | undefined {
  const stderrLines: string[] = []
  let dshEntryError: string | undefined
  let uncaughtError: string | undefined

  for (const line of latestHarnessAttemptLogs(logLines)) {
    if (!line.startsWith('[stderr] ')) continue
    const text = line.slice(8)
    stderrLines.push(text)

    if (dshEntryError === undefined) {
      const m = text.match(/DSH entry failed:\s*(.+)/)
      if (m && m[1]) dshEntryError = m[1].trim()
    }

    if (uncaughtError === undefined) {
      const m1 = text.match(/uncaught exception:\s*(.+)/)
      if (m1 && m1[1]) {
        uncaughtError = m1[1].trim()
      } else {
        const m2 = text.match(/unhandled rejection:\s*(.+)/)
        if (m2 && m2[1]) uncaughtError = m2[1].trim()
      }
    }
  }

  if (dshEntryError) return dshEntryError
  if (uncaughtError) return uncaughtError

  for (let i = stderrLines.length - 1; i >= 0; i--) {
    const line = stderrLines[i]?.trim()
    if (!line) continue
    if (line.length < 200 && /\b(error|Error|ERROR|failed|Failed|FAILED)\b/.test(line)) {
      return line
    }
  }

  if (stderrLines.length > 0) {
    const last = stderrLines[stderrLines.length - 1]?.trim()
    if (last && last.length < 200) return last
  }

  return undefined
}

const CORE_BUNDLES = new Set(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dshmarket'])
const PACKAGE_REFERENCE_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i

function isPackageReference(value: string): boolean {
  const candidate = value.trim()
  if (!candidate || candidate.includes(':')) return false
  return PACKAGE_REFERENCE_PATTERN.test(candidate)
}

function isActionablePluginReference(value: string): boolean {
  const candidate = value.trim()
  return (
    isPackageReference(candidate) &&
    !CORE_BUNDLES.has(candidate) &&
    !candidate.startsWith('@deepseek-ai/')
  )
}

function extractPluginReferences(
  logLines: readonly string[],
  accepts: (value: string) => boolean
): string[] {
  const plugins = new Set<string>()

  for (const line of latestHarnessAttemptLogs(logLines)) {
    if (!line.startsWith('[stderr] ')) continue
    const text = line.slice(8)

    const m1 = text.match(/failed to apply loader entry [^\s]+ \((@[^)]+|[^)]+)\)/i)
    if (m1 && m1[1] && accepts(m1[1])) {
      plugins.add(m1[1].trim())
    }

    const m2 = text.match(/cannot resolve profile bundle ["']([^"']+)["']/i)
    if (m2 && m2[1] && accepts(m2[1])) {
      plugins.add(m2[1].trim())
    }

    const m3 = text.match(/profile bundle ["']([^"']+)["'] declares no dsh\.bundle/i)
    if (m3 && m3[1] && accepts(m3[1])) {
      plugins.add(m3[1].trim())
    }

    const m4 = text.match(/failed to import loader entry [^\s]+ \((@[^)]+|[^)]+)\)/i)
    if (m4 && m4[1] && accepts(m4[1])) {
      plugins.add(m4[1].trim())
    }

    const m5 = text.match(/plugin\(s\) failed to load:\s*([a-zA-Z0-9@/_-]+)/i)
    if (m5 && m5[1] && accepts(m5[1])) {
      plugins.add(m5[1].trim())
    }

    const bootFailureLines = text.split(/\r?\n/).map((value) => value.trim())
    const bootFailureTitle = bootFailureLines.findIndex((value) => value === 'Failed to load plugins')
    if (bootFailureTitle >= 0) {
      for (const candidate of bootFailureLines.slice(bootFailureTitle + 1)) {
        if (accepts(candidate)) plugins.add(candidate)
      }
    }
  }

  return [...plugins]
}

export function extractPluginFailureReferences(logLines: readonly string[]): string[] {
  return extractPluginReferences(logLines, isPackageReference)
}

export function extractOffendingPlugins(logLines: readonly string[]): string[] {
  return extractPluginReferences(logLines, isActionablePluginReference)
}

export function extractDuplicateLoaderEntryId(
  logLines: readonly string[]
): string | undefined {
  for (const line of latestHarnessAttemptLogs(logLines)) {
    if (!line.startsWith('[stderr] ')) continue
    const match = line.slice(8).match(/duplicate loader entry id:\s*["']?([^\s"']+)["']?/i)
    if (match?.[1]) return match[1].trim()
  }
  return undefined
}

export function extractSlotConflictName(
  logLines: readonly string[]
): string | undefined {
  for (const line of latestHarnessAttemptLogs(logLines)) {
    if (!line.startsWith('[stderr] ')) continue
    const match = line.slice(8).match(/single slot\s+["']([^"']+)["']\s+already has a registration/i)
    if (match?.[1]) return match[1].trim()
  }
  return undefined
}

export function extractOffendingPlugin(logLines: readonly string[]): string | undefined {
  return extractOffendingPlugins(logLines)[0]
}

export function formatExitCode(code: number): string {
  const unsigned = code >>> 0
  const hexadecimal = `0x${unsigned.toString(16).padStart(8, '0').toUpperCase()}`
  if (unsigned === 0xffff7003) {
    return `exit code ${unsigned} (${hexadecimal}, Crashpad handler unavailable)`
  }
  return `exit code ${code} (${hexadecimal})`
}

async function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.once('error', reject)
    server.listen({ host: '127.0.0.1', port: 0 }, () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Could not reserve a local port.'))
        return
      }
      const { port } = address
      server.close((error) => (error ? reject(error) : resolve(port)))
    })
  })
}

// The web server listens before the frontend and RPC routes are registered.
export async function probeHarnessReady(
  url: string,
  request: typeof fetch = fetch,
  recordStage?: (stage: string) => void
): Promise<boolean> {
  const signal = AbortSignal.timeout(2_000)
  const page = await request(url, { redirect: 'manual', signal })
  recordStage?.('HTTP responding')
  await page.body?.cancel()
  if (!page.ok || !/^text\/html\b/i.test(page.headers.get('content-type') ?? '')) return false

  recordStage?.('HTML ready')
  const method = 'host.describe'
  const rpcId = randomUUID()
  const response = await request(new URL('/api/' + method, url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId, method, payload: {} }),
    redirect: 'manual',
    signal
  })
  if (!response.ok || !/^application\/json\b/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel()
    return false
  }
  const reply = await response.json()
  return reply?.type === 'server-response' && reply.rpcId === rpcId &&
    reply.result?.ok === true && typeof reply.result.value?.version === 'string'
}

async function waitUntilReady(
  url: string,
  isAlive: () => boolean,
  timeoutMs: number,
  recordStage: (stage: string) => void
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  const stabilityWindowMs = 500
  let readySince: number | undefined
  while (Date.now() < deadline && isAlive()) {
    try {
      const healthy = await probeHarnessReady(url, fetch, recordStage)
      if (healthy) recordStage('host.describe ready')
      const stability = updateReadyStability(
        readySince,
        healthy,
        Date.now(),
        stabilityWindowMs
      )
      readySince = stability.readySince
      if (stability.ready) return true
    } catch {
      // The server is expected to reject connections while it is booting.
      readySince = updateReadyStability(readySince, false, Date.now()).readySince
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return false
}
