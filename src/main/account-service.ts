import { deepSeekFlash } from '../../packages/dsh-research-task-runtime/deepseek-flash.js'
import { speechProfile } from '../../services/hosted-ai/speech-profile.js'
import { voicePreference, type TwinSpeech, type TwinSpeechResult } from '../shared/twin-voice'
import { safeStorage } from 'electron'
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import {
  collaborationOrigin,
  collaborationRequestSpec,
  type CollaborationEndpoint
} from './collaboration-client'
import { ResearchBoardsError } from '../shared/research-boards'
import {IntegrationError} from '../shared/integrations'
import type { BrowserSearchResult } from './search/browser-search-controller'
import { requestHostedChat } from './hosted-chat-connection'
import { generateCustomWallpaperImage } from './custom-wallpaper-generation'
import type { CustomWallpaperGeneration } from '../shared/custom-home-wallpaper'
import { connectHostedComposerVoice, type HandshakeRejection, VoiceConnectionBackoff } from './hosted-composer-voice'
import { readFactoryAiStream } from './app-factory-ai-stream'
import type { MessagingCloudRoute } from './messaging/cloud'
import WebSocket from 'ws'

type AccountProfile = { id: string; username: string; createdAt: number; displayName?: string }
type AccountIdentity = { id: string; profile?: AccountProfile }
type HostedCatalog = { models: unknown[]; image: boolean; memory?: boolean; memoryAuto?: boolean; video?: boolean; embeddings?: boolean }
type HostedCatalogResult = HostedCatalog & { status?: 'stale' }
const emptyHostedCatalog: HostedCatalog = { models: [], image: false }
const hostedCatalogTtlMs = 60_000
const hostedCatalogRetryMs = 30_000
const hostedCatalogFirstRetryMs = 2_000
const hostedReadTimeoutMs = 8_000
const retryableCatalogStatuses = new Set([502, 503, 504])
const hostedCatalogStaleMs = hostedCatalogTtlMs + 60_000

function readAccountIdentity(value: unknown): AccountIdentity | undefined {
  const { id, username, createdAt, displayName } = (value ?? {}) as Partial<AccountProfile>
  if (typeof id !== 'string' || !id || id.length > 256) return undefined
  if (
    typeof username === 'string' && username && username.length <= 128 &&
    typeof createdAt === 'number' && Number.isSafeInteger(createdAt) && createdAt >= 0
  ) {
    const label = typeof displayName === 'string' ? displayName.trim() : ''
    return { id, profile: { id, username, createdAt, ...(label ? { displayName: label } : {}) } }
  }
  return { id }
}

export class AccountService {
  private readonly origin: string
  private token?: string
  private identity?: AccountIdentity
  private server?: Server
  private serial: Promise<unknown> = Promise.resolve()
  private sessionRevalidation?: { generation: number; result: Promise<void> }
  private sessionGeneration = 0
  private suspended = false
  private readonly composerVoiceGate = new VoiceConnectionBackoff()
  private readonly speechRequests = new Map<string, Promise<Uint8Array>>()
  private readonly twinPreviews = new Map<TwinSpeech['voice'], { text: string; audio: Uint8Array; until: number }>()
  private sessionAbort = new AbortController()
  private hostedCatalog?: {
    expires: number
    confirmed?: { value: HostedCatalog; at: number }
    result?: HostedCatalogResult
    pending?: Promise<HostedCatalogResult | undefined>
    coldRetries?: number
  }
  private readonly listeners = new Set<() => void>()
  constructor(
    private directory: string,
    private readonly collaborationOptions: {
      origin?: string
      fetch?: typeof fetch
      clientVersion?: string
      onHostedQuotaChanged?: () => void
      onCyclopsOpened?: () => void
    } = {}
  ) {
    this.origin = collaborationOrigin(collaborationOptions.origin)
  }
  get generation() {
    return this.sessionGeneration
  }
  get authenticated() {
    return !!this.token && !this.suspended
  }
  get accountId(): string | undefined {
    return this.authenticated ? this.identity?.id : undefined
  }
  // Before the first directory response (or offline), use only the
  // authenticated account's own profile, never its opaque identifier.
  get messagingDisplayName(): string | undefined {
    const profile = this.authenticated ? this.identity?.profile : undefined
    return profile?.displayName?.trim() || profile?.username
  }
  private async rememberIdentity(user: unknown): Promise<boolean> {
    const identity = readAccountIdentity(user)
    if (!identity || !this.token) return false
    const changed = this.identity?.id !== identity.id
    this.identity = identity
    const data = JSON.stringify({
      ...(identity.profile ?? { id: identity.id }),
      fingerprint: createHash('sha256').update(this.token).digest('hex')
    })
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 })
      const file = join(this.directory, 'account-identity')
      await writeFile(`${file}.tmp`, data, { mode: 0o600 })
      await rename(`${file}.tmp`, file)
    } catch {
      // The current online identity remains valid if the cache write fails.
    }
    return changed
  }
  subscribeSessionChanged(listener: () => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  async theaterAvailable(signal:AbortSignal) {
    // Older update hosts serve a generic 404 on this path. Discover support
    // without sending any login or organization data to that handler.
    const reply=await (this.collaborationOptions.fetch ?? fetch)(`${this.origin}/v1/theater/live`,{
      method:'HEAD',credentials:'omit',redirect:'error',cache:'no-store',
      signal:AbortSignal.any([signal,this.sessionAbort.signal,AbortSignal.timeout(5000)]),
    })
    if (reply.status===404) return false
    if (reply.status!==204 || reply.headers.get('x-ework-theater')!=='1') throw Error('剧院服务暂时不可用。')
    return true
  }
  connectTheater({org,area,generation}:{org:string;area:string;generation:number}) {
    if (!this.authenticated || this.generation!==generation) throw Error('请先登录 EWork。')
    const url = new URL('/v1/theater/live',this.origin)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    return new WebSocket(url, {
      headers: {authorization:`Bearer ${this.token}`, 'x-ework-organization':org,'x-ework-area':area},
      handshakeTimeout:10_000, followRedirects:false, perMessageDeflate:false, maxPayload:2_097_152,
    })
  }
  async messagingRequest(route: MessagingCloudRoute, init: RequestInit, signal: AbortSignal): Promise<Response> {
    if (!this.authenticated) throw Error('请先登录 EWork。')
    const generation = this.generation
    const headers = new Headers(init.headers)
    headers.set('authorization', `Bearer ${this.token}`)
    const response = await (this.collaborationOptions.fetch ?? fetch)(`${this.origin}/v1/messaging${route}`, {
      ...init,
      headers,
      redirect: 'error',
      signal: AbortSignal.any([
        signal,
        this.sessionAbort.signal,
        AbortSignal.timeout((route.startsWith('/attachments/') || route.startsWith('/history/attachments/') ||
          route.startsWith('/cloud-knowledge') || route === '/digital-office/reply' || route === '/digital-office/guard') ? 90_000 : 15_000)
      ])
    })
    if (generation !== this.generation) {
      await response.body?.cancel()
      throw Error('EWork 账号已切换。')
    }
    return response
  }
  async datayesMcpRequest(body:string,signal:AbortSignal):Promise<Response> {
    if(!this.authenticated)throw new IntegrationError('AUTH_REQUIRED','请先登录 EWork 后使用内置通联 MCP')
    const generation=this.generation
    const response=await (this.collaborationOptions.fetch??fetch)(`${this.origin}/v1/datayes/mcp`,{method:'POST',redirect:'error',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:`Bearer ${this.token}`},body,signal:AbortSignal.any([this.sessionAbort.signal,signal,AbortSignal.timeout(58000)])})
    if(generation!==this.generation){await response.body?.cancel();throw new IntegrationError('ACCESS_DENIED','账户已变化，已取消通联请求')}
    if(response.status===429||response.status>=500){
      const upstream=response.headers.get('x-ework-datayes-status')
      const stage=response.headers.get('x-ework-datayes-stage')
      const diagnostic=/^(usage|initialize|initialized|tools\/list|tools\/call)$/.test(stage??'')?stage:undefined
      console.warn('[datayes] service unavailable',{status:response.status,stage:diagnostic,upstreamStatus:/^\d{3}$/.test(upstream??'')?Number(upstream):undefined})
      await response.body?.cancel()
      throw new IntegrationError('RUNTIME_UNAVAILABLE',response.status===429?'通联请求较多，请稍后重试':'通联数据服务暂时不可用，请稍后重新测试')
    }
    return response
  }
  async tushareMcpRequest(body:string,signal:AbortSignal):Promise<Response> {
    if(!this.authenticated)throw new IntegrationError('AUTH_REQUIRED','请先登录 EWork 后使用 Tushare 数据源')
    const generation=this.generation
    const response=await (this.collaborationOptions.fetch??fetch)(`${this.origin}/v1/tushare/mcp`,{method:'POST',redirect:'error',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:`Bearer ${this.token}`},body,signal:AbortSignal.any([this.sessionAbort.signal,signal,AbortSignal.timeout(30000)])})
    if(generation!==this.generation){await response.body?.cancel();throw new IntegrationError('ACCESS_DENIED','账户已变化，已取消 Tushare 请求')}
    return response
  }
  async dataproMcpRequest(body: string, signal: AbortSignal): Promise<Response> {
    return this.volcengineRequest('/v1/datapro/mcp', body, signal, '火山方舟专业数据集', 50_000)
  }
  async searchHosted(query: string, maxResults: number, signal: AbortSignal): Promise<BrowserSearchResult | undefined> {
    signal.throwIfAborted()
    if (!this.authenticated || Array.from(query.trim()).length > 100) return
    const generation = this.generation
    try {
      const response = await this.hostedRequest('quota', signal)
      if (!response.ok) {
        await response.body?.cancel()
        return
      }
      const { quota } = await response.json()
      if (generation !== this.generation || quota?.paused !== false ||
          ![quota.fiveHour?.remaining, quota.week?.remaining].every(value => Number.isFinite(value) && value > 0)) return
      signal.throwIfAborted()
      const result = await this.doubaoSearch(query, maxResults, signal)
      if (generation === this.generation) return result
    } catch {
      signal.throwIfAborted()
      // Missing quota, invalid sessions and provider errors leave the original search path available.
    }
  }
  async doubaoSearch(query: string, maxResults: number, signal: AbortSignal): Promise<BrowserSearchResult> {
    if (Array.from(query.trim()).length > 100)
      throw new IntegrationError('INVALID_CONFIG', '豆包搜索查询最多 100 个字符，请缩短关键词后重试。')
    const response = await this.volcengineRequest(
      '/v1/doubao/search', JSON.stringify({ query, maxResults }), signal, '豆包搜索', 24_000
    )
    if (!response.ok) {
      await response.body?.cancel()
      throw new IntegrationError(
        response.status === 401 ? 'AUTH_REQUIRED' : 'RUNTIME_UNAVAILABLE',
        response.status === 401 ? 'EWork 登录已失效，请重新登录后使用豆包搜索。' : '豆包搜索暂时不可用，请稍后重试。'
      )
    }
    const result: BrowserSearchResult = await response.json()
    if (result?.provider !== 'doubao' || !Array.isArray(result.sources))
      throw new IntegrationError('RUNTIME_UNAVAILABLE', '豆包搜索返回了无效结果。')
    return result
  }
  private async volcengineRequest(
    path: '/v1/datapro/mcp' | '/v1/doubao/search', body: string, signal: AbortSignal,
    name: string, timeout: number
  ): Promise<Response> {
    if (!this.authenticated) throw new IntegrationError('AUTH_REQUIRED', `请先登录 EWork 后使用${name}。`)
    const generation = this.generation
    const combined = AbortSignal.any([this.sessionAbort.signal, signal, AbortSignal.timeout(timeout)])
    const response = await (this.collaborationOptions.fetch ?? fetch)(this.origin + path, {
      method: 'POST', redirect: 'error', body, signal: combined,
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${this.token}` }
    })
    if (generation !== this.generation) {
      await response.body?.cancel()
      throw new IntegrationError('ACCESS_DENIED', 'EWork 账号已切换，本次请求已取消。')
    }
    return response
  }
  private changed() {
    this.sessionGeneration++
    this.twinPreviews.clear()
    this.hostedCatalog = undefined
    this.composerVoiceGate.reset()
    this.sessionAbort.abort()
    this.sessionAbort = new AbortController()
    for (const listener of this.listeners) {
      try {
        listener()
      } catch {}
    }
  }
  async collaborationRequest(
    endpoint: CollaborationEndpoint,
    signal?: AbortSignal
  ): Promise<unknown> {
    const spec = collaborationRequestSpec(endpoint)
    if (!this.authenticated)
      throw new ResearchBoardsError(
        'LOGIN_REQUIRED',
        '请先登录账户。',
        false,
        undefined,
        401
      )
    const generation = this.generation
    const current = () => {
      if (generation !== this.generation)
        throw new ResearchBoardsError('SESSION_CHANGED')
    }
    try {
      const response = await (this.collaborationOptions.fetch ?? fetch)(
        `${collaborationOrigin(this.collaborationOptions.origin)}${spec.path}`,
        {
          method: spec.method,
          redirect: 'error',
          headers: { ...spec.headers, authorization: `Bearer ${this.token}` },
          ...(spec.body === undefined
            ? {}
            : { body: spec.body, duplex: 'half' }),
          signal: AbortSignal.any([
            this.sessionAbort.signal,
            AbortSignal.timeout(
              ['asset.stage', 'asset.add', 'asset.get', 'knowledge.publish', 'knowledge.file'].includes(endpoint.kind) ||
              (endpoint.kind === 'notifications.feedback' && endpoint.images?.length)
                ? 120_000
                : 25_000
            ),
            ...(signal ? [signal] : [])
          ])
        } as RequestInit
      )
      current()
      if (spec.raw && response.ok) return response
      const reader = response.body?.getReader()
      const chunks: Uint8Array[] = []
      let bytes = 0
      if (reader) {
        for (;;) {
          const part = await reader.read()
          current()
          if (part.done) break
          bytes += part.value.byteLength
          if (bytes > 6 * 1024 * 1024) {
            await reader.cancel()
            throw new ResearchBoardsError('RESPONSE_TOO_LARGE')
          }
          chunks.push(part.value)
        }
      }
      const value = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        error?: {
          code: string
          message?: string
          retryable?: boolean
          details?: unknown
        }
      }
      current()
      if (!response.ok) {
        if (response.status === 401 && value.error?.code === 'LOGIN_REQUIRED') {
          // A collaboration worker failure can look like an expired account session.
          // Only the account endpoint can revoke the local session after revalidation.
          await this.revalidateSession(generation)
          current()
          throw new ResearchBoardsError(
            'COLLABORATION_UNAVAILABLE', '协作服务暂时不可用，请稍后重试。', true, undefined, 503
          )
        }
        throw new ResearchBoardsError(
          value.error?.code ?? 'COLLABORATION_UNAVAILABLE',
          value.error?.message,
          value.error?.retryable ?? response.status >= 500,
          value.error?.details,
          response.status
        )
      }
      return value
    } catch (error) {
      if (generation !== this.generation)
        throw new ResearchBoardsError('SESSION_CHANGED')
      if (error instanceof ResearchBoardsError) throw error
      throw new ResearchBoardsError(
        'NETWORK_ERROR',
        '网络暂时不可用，本人的修改已保留。',
        true
      )
    }
  }
  private async hostedRequest(path: string, signal: AbortSignal, body?: Buffer, requestId?: string): Promise<Response> {
    if (!this.authenticated) return Response.json({ error: { code: 'LOGIN_REQUIRED' } }, { status: 401 })
    const chat = path === 'chat/completions'
    const lifetime = AbortSignal.any([signal, this.sessionAbort.signal])
    const send = this.collaborationOptions.fetch ?? fetch
    const url = this.origin + '/v1/hosted-ai/' + path
    const authorization = 'Bearer ' + this.token
    if (chat && body !== undefined) return requestHostedChat({
      send, origin: this.origin, body: body as Uint8Array<ArrayBuffer>, authorization,
      requestId: requestId ?? randomUUID(), signal: lifetime
    })
    return send(url, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', body: body as Uint8Array<ArrayBuffer> | undefined,
      headers: {
        authorization, 'content-type': 'application/json',
        ...(requestId ? { 'x-ework-request-id': requestId } : {})
      },
      signal: AbortSignal.any([lifetime, AbortSignal.timeout(body === undefined ? hostedReadTimeoutMs : 310000)])
    })
  }
  async officeHostedRequest(path: 'catalog' | 'chat/completions', signal: AbortSignal, body?: string, requestId?: string) {
    const generation = this.generation
    try {
      if (path === 'catalog') return await this.hostedRequest('catalog', signal)
      if (path !== 'chat/completions' || typeof body !== 'string' || !requestId) {
        throw Error('办公区模型请求无效。')
      }
      return await this.hostedRequest('chat/completions', signal, Buffer.from(body), requestId)
    } finally {
      if (path === 'chat/completions' && this.authenticated && generation === this.generation)
        this.collaborationOptions.onHostedQuotaChanged?.()
    }
  }
  async factoryAiModel(signal: AbortSignal): Promise<{ id: string; name: string }> {
    if (!this.accountId) throw Error('请登录 EWork 后使用应用的 AI 功能。')
    const generation = this.generation
    const catalog = await this.readHostedCatalog()
    signal.throwIfAborted()
    if (this.generation !== generation) throw Error('账号已切换，请重试。')
    const models = (catalog?.models ?? []).filter((model): model is { id: string; name: string } => {
      const value = model as Record<string, unknown> | null
      return typeof value?.id === 'string' && /^[a-z0-9.-]{1,90}$/i.test(value.id) &&
        typeof value.name === 'string' && value.name.length > 0 && value.name.length <= 120
    })
    const model = models.find(value => value.id === 'doubao-seed-2.0-mini') ?? models[0]
    if (!model) throw Error('当前账号没有可用的 EWork 托管文本模型。')
    return model
  }
  async completeFactoryAi(prompt: string, model: { id: string; name: string }, signal: AbortSignal) {
    return this.completeClientText(prompt,model,signal,768)
  }
  async completeSirenWork(prompt:string, signal:AbortSignal) {
    const model=await this.factoryAiModel(signal)
    return (await this.completeClientText(prompt,model,signal,4096)).text
  }
  private async completeClientText(prompt:string,model:{id:string;name:string},signal:AbortSignal,maxTokens:number) {
    if (!this.accountId) throw Error('请登录 EWork 后使用应用的 AI 功能。')
    signal.throwIfAborted()
    const generation = this.generation
    const requestId = randomUUID()
    try {
      const response = await this.hostedRequest('chat/completions', signal, Buffer.from(JSON.stringify({
        model: model.id, stream: true, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }],
        thinking: { type: 'disabled' }
      })), requestId)
      if (!response.ok) {
        const body = await response.json().catch(() => undefined)
        const message = body?.error?.message
        throw Error(typeof message === 'string' && message.length <= 240 ? message : 'EWork 托管模型暂时不可用。')
      }
      const text = await readFactoryAiStream(response)
      signal.throwIfAborted()
      if (generation !== this.generation) throw Error('账号已切换，请重试。')
      return { text, model: model.name, requestId }
    } finally {
      if (generation === this.generation && this.authenticated) this.collaborationOptions.onHostedQuotaChanged?.()
    }
  }
  async generateHomeWallpaper(input: CustomWallpaperGeneration, signal: AbortSignal): Promise<string> {
    if (!this.authenticated) throw Error('请登录 EWork 后使用提示词生成壁纸。')
    const generation = this.generation
    try {
      const image = await generateCustomWallpaperImage(input, body =>
        this.hostedRequest('images', signal, body, randomUUID()))
      signal.throwIfAborted()
      if (generation !== this.generation) throw Error('账号已切换，请重新生成壁纸。')
      return image
    } finally {
      if (generation === this.generation && this.authenticated) this.collaborationOptions.onHostedQuotaChanged?.()
    }
  }
  get commandVoiceSession(): AbortSignal | undefined {
    return this.accountId ? this.sessionAbort.signal : undefined
  }
  get composerVoiceAvailable(): boolean {
    return !!this.commandVoiceSession && this.composerVoiceGate.ready
  }
  async openComposerVoice(signal: AbortSignal, receive: Parameters<typeof connectHostedComposerVoice>[0]['receive'], retryOpening?: () => boolean) {
    if (!this.composerVoiceAvailable) return undefined
    const lifetime = AbortSignal.any([this.sessionAbort.signal, signal])
    let refusal: HandshakeRejection | undefined
    const voice = await connectHostedComposerVoice({
      rejected: value => { refusal = value },
      retryOpening: retryOpening && (() => !lifetime.aborted && this.composerVoiceAvailable && retryOpening()),
      origin: this.origin, authorization: 'Bearer ' + this.token,
      signal: lifetime, receive: event => {
        receive(event)
        if (event.type === 'final' && this.authenticated) this.collaborationOptions.onHostedQuotaChanged?.()
      }
    })
    if (!lifetime.aborted) this.composerVoiceGate.settled(!!voice, refusal)
    return voice
  }
  async speakTwin(request: TwinSpeech, signal: AbortSignal): Promise<TwinSpeechResult> {
    if (!this.accountId || this.accountId !== request?.owner) return { error: 'login' }
    const { voice, preview } = request
    if (typeof request.text !== 'string' || !request.text.trim() || request.text.length > 600 ||
        typeof preview !== 'boolean' || voicePreference(voice) === 'auto') return { error: 'unavailable' }
    if (signal.aborted) return { error: 'cancelled' }
    const text = request.text.trim()
    // A repeated audition can reuse this account's last greeting per preset.
    // Neither the transcript nor the rendered speech is written to disk.
    const cached = preview && this.twinPreviews.get(voice)
    if (cached && cached.text === text && cached.until > Date.now()) return { audio: cached.audio }
    const generation = this.generation
    const lifetime = AbortSignal.any([signal, this.sessionAbort.signal, AbortSignal.timeout(95000)])
    try {
      const response = await this.hostedRequest('speech', lifetime, Buffer.from(JSON.stringify({ text, voice })), randomUUID())
      if (!response.ok) {
        await response.body?.cancel()
        if (response.status === 401) {
          if (generation === this.generation) await this.revalidateSession(generation)
          return { error: this.authenticated ? 'unavailable' : 'login' }
        }
        if (response.status === 403) return { error: 'denied' }
        return { error: response.status === 429 ? 'limit' : 'unavailable' }
      }
      if (lifetime.aborted || response.headers.get('content-type') !== 'audio/mpeg' ||
          response.headers.get('x-ework-twin-voice') !== voice || Number(response.headers.get('content-length')) > 8_000_000) {
        await response.body?.cancel()
        return { error: lifetime.aborted ? 'cancelled' : 'unavailable' }
      }
      const audio = new Uint8Array(await response.arrayBuffer())
      if (generation !== this.generation || request.owner !== this.accountId || lifetime.aborted) return { error: 'cancelled' }
      if (!audio.length || audio.length > 8_000_000) return { error: 'unavailable' }
      if (preview && audio.length <= 512_000) this.twinPreviews.set(voice, { text, audio, until: Date.now() + 120_000 })
      return { audio }
    } catch {
      return { error: signal.aborted || generation !== this.generation ? 'cancelled' : 'unavailable' }
    } finally {
      if (generation === this.generation && this.authenticated) this.collaborationOptions.onHostedQuotaChanged?.()
    }
  }
  async narratePresentation(owner: string, text: string, signal: AbortSignal): Promise<Uint8Array> {
    if (!this.authenticated || !this.accountId || this.accountId !== owner) throw Error('请登录 EWork 后使用演讲者朗读。')
    signal.throwIfAborted()
    const generation = this.generation
    const session = this.sessionAbort.signal
    const digest = (value: string) => createHash('sha256').update(value).digest('hex')
    const directory = join(this.directory, 'presentation-narration', digest(owner))
    const file = join(directory, digest(JSON.stringify([speechProfile, text])) + '.mp3')
    const key = generation + ':' + file
    let pending = this.speechRequests.get(key)
    if (!pending) {
      pending = this.readOrSynthesizeSpeech(directory, file, text, generation, session)
        .finally(() => this.speechRequests.delete(key))
      this.speechRequests.set(key, pending)
    }
    const bytes = await pending
    session.throwIfAborted()
    signal.throwIfAborted()
    return bytes
  }
  private async readOrSynthesizeSpeech(directory: string, file: string, text: string, generation: number, session: AbortSignal) {
    const cached = await readFile(file).catch(() => undefined)
    session.throwIfAborted()
    if (cached?.length && cached.length <= 8_000_000) return cached
    // Once submitted, finish and cache paid work even if the listener turns the
    // slide. Session invalidation still cancels the upstream request.
    const response = await this.hostedRequest('speech', session, Buffer.from(JSON.stringify({ text })))
    if (!response.ok) {
      const result = await response.json().catch(() => null)
      throw Error(response.status === 401 ? '登录已过期，请重新登录后朗读。' : result?.error?.message || '语音合成暂时不可用，请重试。')
    }
    if (response.headers.get('content-type') !== 'audio/mpeg') throw Error('朗读服务返回的音频格式无效。')
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (this.generation !== generation || !this.authenticated) throw Error('登录状态已变化。')
    if (!bytes.length || bytes.length > 8_000_000) throw Error('未收到有效的朗读音频。')
    this.collaborationOptions.onHostedQuotaChanged?.()
    const temporary = file + '.' + randomBytes(8).toString('hex') + '.tmp'
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 })
      await writeFile(temporary, bytes, { mode: 0o600, flag: 'wx' })
      await rename(temporary, file)
    } catch {
      await rm(temporary, { force: true }).catch(() => {})
      console.warn('[presentation] Could not persist narration audio')
    }
    return bytes
  }
  private async readHostedCatalog(): Promise<HostedCatalogResult | undefined> {
    if (!this.authenticated || !this.accountId) return emptyHostedCatalog
    const generation = this.generation
    const cache = this.hostedCatalog ??= { expires: 0 }
    if (!cache.pending && Date.now() >= cache.expires) {
      cache.pending = this.refreshHostedCatalog(cache, generation).finally(() => { cache.pending = undefined })
    }
    return cache.pending ?? cache.result
  }
  private async refreshHostedCatalog(cache: NonNullable<AccountService['hostedCatalog']>, generation: number): Promise<HostedCatalogResult | undefined> {
    let value: HostedCatalog | undefined
    let retrySoon = true
    try {
      const response = await this.requestHostedCatalog(!cache.confirmed && !cache.coldRetries)
      retrySoon = retryableCatalogStatuses.has(response.status) && !response.headers.has('retry-after')
      if (response.ok) {
        const result = await response.json()
        if (Array.isArray(result?.models) && typeof result.image === 'boolean') {
          // Older catalogs still return the unversioned name for the upgraded alias.
          const models = result.models.map((model: unknown) =>
            model && typeof model === 'object' && 'id' in model && model.id === deepSeekFlash.id &&
              'name' in model && model.name === 'DeepSeek V4.1 Flash'
              ? { ...model, name: deepSeekFlash.name } : model)
          value = { models, image: result.image, ...(result.memory === true ? { memory: true, ...(result.memoryAuto === true ? { memoryAuto: true } : {}) } : {}),
            ...(result.video === true ? { video: true } : {}), ...(result.embeddings === true ? { embeddings: true } : {}) }
        }
      } else {
        await response.body?.cancel()
        if (response.status === 401 || response.status === 403) {
          // Revoke this catalog immediately, and let the account endpoint confirm sign-out.
          cache.confirmed = undefined
          if (response.status === 401) await this.revalidateSession(generation)
          else value = emptyHostedCatalog
        }
      }
    } catch {}
    if (generation !== this.generation) return undefined
    const now = Date.now()
    if (value) {
      cache.confirmed = { value, at: now }
      cache.expires = now + hostedCatalogTtlMs
      return cache.result = value
    }
    const last = cache.confirmed
    const staleUntil = last ? last.at + hostedCatalogStaleMs : 0
    if (last && now < staleUntil) {
      cache.expires = Math.min(now + hostedCatalogRetryMs, staleUntil)
      return cache.result = { ...last.value, status: 'stale' }
    }
    const retries = cache.coldRetries ?? 0
    if (!last && retrySoon && retries < 3) {
      // Only cold transient failures get the short backoff. All local consumers
      // share this deadline and the same pending request for this generation.
      cache.coldRetries = retries + 1
      cache.expires = now + hostedCatalogFirstRetryMs * 2 ** retries
    } else {
      cache.expires = now + hostedCatalogRetryMs
    }
    return cache.result = undefined
  }
  private async requestHostedCatalog(retryFirstLoad: boolean): Promise<Response> {
    const signal = AbortSignal.any([this.sessionAbort.signal, AbortSignal.timeout(hostedReadTimeoutMs)])
    let response: Response | undefined
    try {
      response = await this.hostedRequest('catalog', signal)
    } catch (error) {
      if (!retryFirstLoad || signal.aborted || !(error instanceof TypeError)) throw error
    }
    if (!response || (retryFirstLoad && retryableCatalogStatuses.has(response.status) && !response.headers.has('retry-after'))) {
      await response?.body?.cancel()
      await delay(300, undefined, { signal })
      return this.hostedRequest('catalog', signal)
    }
    return response
  }
  async embedKnowledge(owner: string, texts: string[], signal: AbortSignal): Promise<number[][] | undefined> {
    if (!this.authenticated || this.accountId !== owner) return
    const generation = this.generation
    const catalog = await this.readHostedCatalog()
    signal.throwIfAborted()
    if (!catalog?.embeddings || catalog.status === 'stale' || generation !== this.generation) return
    const operation = AbortSignal.any([signal, this.sessionAbort.signal])
    const response = await this.hostedRequest('embeddings', operation, Buffer.from(JSON.stringify({ texts })))
    if (!response.ok) { await response.body?.cancel(); return }
    const result = await response.json()
    if (generation === this.generation && result?.model === 'doubao-embedding-vision-251215' &&
        Array.isArray(result.vectors) && result.vectors.length === texts.length) return result.vectors
  }
  async openVikingMemory(owner: string, query: string, remember: boolean): Promise<string[]> {
    if (!this.authenticated || this.accountId !== owner) return []
    const generation = this.generation
    try {
      const catalog = await this.readHostedCatalog()
      if (!catalog?.memory || catalog.status === 'stale' || generation !== this.generation) return []
      const response = await this.hostedRequest('memory', AbortSignal.timeout(4000), Buffer.from(JSON.stringify({query,remember})))
      if (!response.ok) { await response.body?.cancel(); return [] }
      const result = await response.json()
      return generation === this.generation && Array.isArray(result?.memories) ?
        result.memories.filter((value: unknown) => typeof value === 'string').slice(0,4) : []
    } catch { return [] }
  }
  async captureOpenVikingMemory(owner: string, evidence: string): Promise<void> {
    if (!this.authenticated || this.accountId !== owner) return
    const generation = this.generation
    const catalog = await this.readHostedCatalog()
    if (!catalog?.memoryAuto || catalog.status === 'stale' || generation !== this.generation) return
    const session = this.sessionAbort.signal
    const request = async (input: object) => {
      const operation = AbortSignal.any([session, AbortSignal.timeout(4000)])
      const response = await this.hostedRequest('memory', operation, Buffer.from(JSON.stringify(input)))
      if (!response.ok) { await response.body?.cancel(); return }
      return await response.json()
    }
    const result = await request({ query: evidence, capture: true })
    const submission = result?.submission
    if (submission?.status !== 'accepted' || typeof submission.taskId !== 'string') return
    // A commit acknowledgement only means extraction was queued. Check a few
    // times in the background, without retrying the write or blocking chat.
    for (const delay of [1200, 3500, 7500]) {
      await new Promise<void>(resolve => { const timer = setTimeout(resolve, delay); timer.unref() })
      if (session.aborted || generation !== this.generation) return
      const status = (await request({ taskId: submission.taskId }))?.task?.status
      if (status === 'completed') return
      if (status === 'failed' || status === 'cancelled') {
        console.warn('[memory] OpenViking extraction did not complete', status)
        return
      }
    }
  }
  private async hostedBridge(req: IncomingMessage, res: ServerResponse, secret: string): Promise<void> {
    const path = req.url?.slice('/hosted-ai/'.length)
    const generation = this.generation
    const equal = (value: string) => {
      const supplied = Buffer.from(req.headers.authorization ?? ''), expected = Buffer.from('Bearer ' + value)
      return supplied.length === expected.length && timingSafeEqual(supplied, expected)
    }
    if (path === 'catalog' && req.method === 'GET' && equal(secret)) {
      if (!this.authenticated || !this.accountId) { res.setHeader('content-type','application/json'); res.end(JSON.stringify(emptyHostedCatalog)); return }
      const result = await this.readHostedCatalog()
      res.setHeader('content-type','application/json')
      res.setHeader('cache-control','no-store')
      if (generation !== this.generation) {
        // Tell the runtime which login superseded this request without returning its catalog.
        res.writeHead(409).end(JSON.stringify({ generation: this.generation, status: 'session-changed' }))
      } else if (result) res.end(JSON.stringify({ ...result, generation }))
      else {
        const retryMs = (this.hostedCatalog?.expires ?? 0) - Date.now()
        if (retryMs > 0 && retryMs <= 8_000) res.setHeader('retry-after', Math.ceil(retryMs / 1000))
        res.writeHead(503).end(JSON.stringify({ generation, status: 'unavailable' }))
      }
      return
    }
    if (!['chat/completions', 'images', 'videos', 'videos/status'].includes(path ?? '') || req.method !== 'POST' || !equal(secret + '.' + generation) || !this.authenticated) {
      res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'LOGIN_REQUIRED', message: '请登录后重新选择云端模型。' } }))
      return
    }
    const signal = new AbortController()
    res.once('close', () => signal.abort())
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of req) {
      if ((bytes += chunk.length) > 12_000_000) {
        const message = path === 'images' ? '参考图过大，请压缩后重试。' : '本次消息和图片过大，请压缩图片或缩短消息后重试。'
        res.writeHead(413, { 'content-type': 'application/json' }).end(JSON.stringify({
          error: { code: 'HOSTED_AI_PAYLOAD_TOO_LARGE', message }
        }))
        return
      }
      chunks.push(chunk)
    }
    if (generation !== this.generation || signal.signal.aborted) { res.writeHead(401).end(); return }
    try {
      const suppliedId = req.headers['x-ework-request-id']
      const idPattern = path === 'images' || path === 'videos' ? /^[0-9a-f]{64}$/ : /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
      const requestId = typeof suppliedId === 'string' && idPattern.test(suppliedId) ? suppliedId : undefined
      const response = await this.hostedRequest(path!, signal.signal, Buffer.concat(chunks), requestId)
      if (generation !== this.generation || signal.signal.aborted) { await response.body?.cancel(); res.writeHead(401).end(); return }
      const responseId = response.headers.get('x-ework-request-id')
      const length = response.headers.get('content-length')
      res.writeHead(response.status, {
        'content-type': response.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store',
        ...(path === 'videos/status' && response.ok && length && /^\d{1,9}$/.test(length) ? { 'content-length': length } : {}),
        ...(responseId && /^[-a-zA-Z0-9_]{1,128}$/.test(responseId) ? { 'x-ework-request-id': responseId } : {})
      })
      if (response.body) await pipeline(Readable.from(response.body as unknown as AsyncIterable<Uint8Array>), res)
      else res.end()
    } catch {
      if (res.destroyed) return
      if (res.headersSent) { res.destroy(); return }
      res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({
        error: { code: 'HOSTED_AI_UNAVAILABLE', message: '暂时无法连接云端模型服务，请稍后重试。' }
      }))
    } finally {
      if (generation === this.generation && this.authenticated) this.collaborationOptions.onHostedQuotaChanged?.()
    }
  }
  private async cyclopsChest(input: unknown): Promise<unknown> {
    const generation = this.generation
    const offline = { error: { code: 'OFFLINE' } }
    if (!this.authenticated) return { error: { code: 'LOGIN_REQUIRED' } }
    try {
      const body = Buffer.from(JSON.stringify(input))
      if (body.length > 256_000) return { error: { code: 'CYCLOPS_INVALID' } }
      const reply = await this.hostedRequest('cyclops', AbortSignal.timeout(12000), body)
      const result = await reply.json()
      if (generation !== this.generation) return { error: { code: 'SESSION_CHANGED' } }
      if (!reply.ok) return result?.error ? result : offline
      if (result?.state === 'opened') {
        if (result.restored > 0) this.collaborationOptions.onHostedQuotaChanged?.()
        this.collaborationOptions.onCyclopsOpened?.()
      }
      return result
    } catch { return offline }
  }
  private async hostedQuota(): Promise<unknown> {
    if (!this.authenticated) return { user: null }
    const generation = this.generation
    try {
      const response = await this.hostedRequest('quota', this.sessionAbort.signal)
      const result = await response.json()
      if (generation !== this.generation) return { user: null }
      if (response.status === 401 && result?.error?.code === 'LOGIN_REQUIRED') {
        // Only the authority for the account can invalidate the local login.
        await this.revalidateSession(generation)
        if (this.authenticated) return { error: { code: 'HOSTED_AI_UNAVAILABLE' } }
      }
      return result
    } catch { return { error: { code: 'HOSTED_AI_UNAVAILABLE' } } }
  }
  async hostedCatalogStatus(): Promise<{ catalogStatus: 'ready' | 'stale' | 'unavailable' | 'inactive' }> {
    const generation = this.generation
    if (!this.authenticated || !this.accountId) return { catalogStatus: 'inactive' }
    const result = await this.readHostedCatalog()
    if (generation !== this.generation) return { catalogStatus: 'inactive' }
    return { catalogStatus: !result ? 'unavailable' : result.status ?? (result.models.length ? 'ready' : 'inactive') }
  }
  async start() {
    try {
      if (safeStorage.isEncryptionAvailable())
        this.token = safeStorage.decryptString(
          await readFile(join(this.directory, 'account-session'))
        )
    } catch {}
    if (this.token) {
      try {
        const identity = JSON.parse(await readFile(join(this.directory, 'account-identity'), 'utf8'))
        if (identity.fingerprint === createHash('sha256').update(this.token).digest('hex'))
          this.identity = readAccountIdentity(identity)
      } catch {}
      this.changed()
    }
    const secret = randomBytes(32).toString('hex')
    this.server = createServer((req, res) => {
      void (async () => {
        if (req.url?.startsWith('/hosted-ai/')) {
          const port = (this.server?.address() as AddressInfo | null)?.port
          if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== '127.0.0.1:' + port ||
              req.headers.origin !== undefined || req.headers['sec-fetch-site'] === 'cross-site' ||
              ['forwarded','x-forwarded-for','x-forwarded-host','x-real-ip'].some(header=>req.headers[header]!==undefined)) {
            res.writeHead(403).end(); return
          }
          await this.hostedBridge(req, res, secret)
          return
        }
        const supplied = Buffer.from(req.headers.authorization ?? '')
        const expected = Buffer.from(`Bearer ${secret}`)
        if (
          req.headers.origin ||
          supplied.length !== expected.length ||
          !timingSafeEqual(supplied, expected) ||
          req.url !== '/fund-research' ||
          req.method !== 'POST'
        ) {
          res.writeHead(403).end()
          return
        }
        if (!this.token) {
          res
            .writeHead(401, { 'content-type': 'application/json' })
            .end(JSON.stringify({ error: { code: 'LOGIN_REQUIRED' } }))
          return
        }
        let size = 0
        const chunks: Buffer[] = []
        for await (const chunk of req) {
          size += chunk.length
          if (size > 16 * 1024) {
            res.writeHead(413).end()
            return
          }
          chunks.push(chunk)
        }
        const response = await fetch(`${this.origin}/v1/fund-research/query`, {
          method: 'POST',
          redirect: 'error',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.token}`
          },
          body: Buffer.concat(chunks),
          signal: AbortSignal.timeout(75000)
        })
        const data = await response.text()
        if (data.length > 128 * 1024) throw Error('Large response')
        res
          .writeHead(response.status, {
            'content-type': 'application/json',
            'cache-control': 'no-store'
          })
          .end(data)
      })().catch(() => {
        if (res.destroyed) return
        if (res.headersSent) { res.destroy(); return }
        res.writeHead(503, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 'FUND_SERVICE_UNAVAILABLE' } }))
      })
    })
    this.server.requestTimeout = 10000
    await new Promise<void>((resolve) =>
      this.server!.listen(0, '127.0.0.1', resolve)
    )
    return {
      url: `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/fund-research`,
      token: secret
    }
  }
  stop() {
    this.sessionAbort.abort()
    this.server?.close()
    this.server?.closeAllConnections()
  }
  invoke(action: string, input: unknown) {
    if (action === 'cyclops-chest') return this.cyclopsChest(input)
    if (action === 'ai-quota') return this.hostedQuota()
    if (action === 'ai-catalog-status') return this.hostedCatalogStatus()
    return this.serialize(() => this.perform(action, input))
  }
  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.serial.then(operation)
    this.serial = result.catch(() => {})
    return result
  }
  private revalidateSession(generation: number): Promise<void> {
    if (this.sessionRevalidation?.generation === generation)
      return this.sessionRevalidation.result
    const result = this.serialize(async () => {
      if (generation === this.generation) await this.perform('me', undefined)
    }).finally(() => {
      if (this.sessionRevalidation?.result === result) this.sessionRevalidation = undefined
    })
    this.sessionRevalidation = { generation, result }
    return result
  }
  private async clear() {
    this.token = undefined
    this.identity = undefined
    this.suspended = false
    this.changed()
    await rm(join(this.directory, 'account-session'), { force: true })
    await rm(join(this.directory, 'account-identity'), { force: true })
  }
  private async perform(action: string, input: unknown): Promise<unknown> {
    if (
      !['me', 'login', 'register', 'password', 'logout', 'usage'].includes(
        action
      )
    )
      return { error: { code: 'INVALID_REQUEST' } }
    if (!this.token && ['me', 'usage'].includes(action)) return { user: null }
    if (!this.token && action === 'logout') return { ok: true }
    const accountFailure = (error = { code: 'ACCOUNT_SERVICE_UNAVAILABLE' }) => {
      const user = action === 'me' ? this.identity?.profile : undefined
      return user ? { user, error } : { error }
    }
    const clientVersion = this.collaborationOptions.clientVersion
    const reportsClientVersion = action === 'me' || action === 'login' || action === 'register'
    const suspend = action === 'logout' || action === 'password'
    if (suspend) {
      this.suspended = true
      this.changed()
    }
    try {
      const response = await (this.collaborationOptions.fetch ?? fetch)(`${this.origin}/v1/account/${action}`, {
        method: ['me', 'usage'].includes(action) ? 'GET' : 'POST',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          ...(clientVersion && reportsClientVersion ? { 'x-ework-client-version': clientVersion } : {}),
          ...(this.token ? { authorization: `Bearer ${this.token}` } : {})
        },
        ...(['me', 'usage'].includes(action)
          ? {}
          : { body: JSON.stringify(input ?? {}) }),
        signal: AbortSignal.timeout(20000)
      })
      const value = (await response.json()) as {
        token?: string
        user?: unknown
        error?: { code: string }
      }
      if (response.status === 401 && value.error?.code === 'LOGIN_REQUIRED') {
        await this.clear()
        if (action === 'logout') return { ok: true }
      }
      if (!response.ok) return accountFailure(value.error)
      if (action === 'me' && !readAccountIdentity(value.user)?.profile) return accountFailure()
      if (action === 'logout' || action === 'password') await this.clear()
      if (value.token) {
        if (!/^[a-f0-9]{64}$/.test(value.token)) throw Error('Invalid session')
        if (!safeStorage.isEncryptionAvailable())
          return { error: { code: 'SECURE_STORAGE_UNAVAILABLE' } }
        await mkdir(this.directory, { recursive: true, mode: 0o700 })
        const file = join(this.directory, 'account-session')
        await writeFile(`${file}.tmp`, safeStorage.encryptString(value.token), {
          mode: 0o600
        })
        await rename(`${file}.tmp`, file)
        this.token = value.token
        this.identity = undefined
        this.suspended = false
        await this.rememberIdentity(value.user)
        this.changed()
      }
      else if(value.user&&await this.rememberIdentity(value.user))this.changed()
      const { token: _token, ...publicValue } = value
      return publicValue
    } catch {
      return accountFailure()
    } finally {
      if (suspend && this.suspended) {
        this.suspended = false
        this.changed()
      }
    }
  }
}
