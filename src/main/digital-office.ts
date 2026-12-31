import { askTownGuard, buildTownHome, decorateTownHome, furnishTownHome, readHomeStudio, readTownHomes, upgradeHome } from './town-homes'
import { readAppearance } from '../../packages/digital-efund/tools/appearance.mjs'
import { requestTalks } from './theater-talks'
import { limitedResponse } from './messaging/attachments'
import { matchesMediaHeader, maxNoticeBytes, maxNoticeFiles, validMediaId, validPlayback } from '../../packages/digital-efund/tools/notice-media.mjs'
import { isVenue, type VenueId, type OfficeRoom } from '../../packages/digital-efund/tools/seating.mjs'
import { EWork, Notice, type OfficeTransport } from '../../packages/digital-efund/tools/ework.mjs'
import { Office } from '../../packages/digital-efund/tools/tasks.mjs'
import type { OfficeReply, StudioAgent } from '../shared/digital-office'
import type { AccountService } from './account-service'
import type { MessagingCloudRoute } from './messaging/cloud'
import type { DigitalOfficeStore } from './digital-office-store'

type Account = Pick<
  AccountService,
  | 'accountId'
  | 'generation'
  | 'authenticated'
  | 'messagingRequest'
  | 'officeHostedRequest'
  | 'subscribeSessionChanged'
>
const actions = new Set([
  'attach',
  'sidebar',
  'session-empty',
  'archive',
  'save-draft',
  'resume',
  'status',
  'community',
  'homes',
  'ask-guard',
  'build-home',
  'upgrade-home',
  'decorate-home',
  'furnish-home',
  'study-catalog',
  'home-studio',
  'notices',
  'notice-screen',
  'notice-media',
  'talks',
  'talk-members',
  'reserve-talk',
  'cancel-talk',
  'refresh',
  'enter-venue',
  'set-presence',
  'set-desk',
  'release-desk',
  'post',
  'plan',
  'suggest',
  'send',
  'whisper',
  'feedback',
  'advance',
  'stop',
  'retry',
  'summarize',
])
const loggedOut = () => new Notice('请在客户端登录 EWork 后重新打开易方达小镇。', 401)
const failure = (status: number, error: string): OfficeReply => ({ status, body: { error } })

// Reading the square's bulletin must not enter a room or open a chat. The
// service derives membership from the account, not from the map or its seats.
async function readTownNotices(account: Account, input: Record<string, unknown>, current: () => boolean): Promise<OfficeReply> {
  const {action, before, id, revision, index} = input
  let path: MessagingCloudRoute
  if (action === 'notice-screen') path = '/digital-office/notices?screen=1'
  else if (action === 'notice-media') {
    if (!validMediaId(id) || !validMediaId(revision) || typeof index !== 'number' ||
        !Number.isInteger(index) || index < 0 || index >= maxNoticeFiles) return failure(400, '无效的素材编号。')
    path = `/digital-office/notices?media=${id}-${revision}-${index}`
  } else {
    if (before !== undefined && !validMediaId(before)) return failure(400, '无效的公告页码。')
    path = before === undefined ? '/digital-office/notices' : `/digital-office/notices?before=${before}`
  }
  const response = await account.messagingRequest(path, { method: 'GET', cache: 'no-store' },
    AbortSignal.timeout(action === 'notice-media' ? 60_000 : 15_000))
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    if (response.status === 401 || !current()) throw loggedOut()
    return failure(response.status, '暂时无法读取公告。')
  }
  const invalid = new Notice('暂时无法读取公告。', 502)
  if (action === 'notice-media') {
    const type = response.headers.get('content-type') ?? ''
    const bytes = await limitedResponse(response,maxNoticeBytes).catch(() => { throw invalid })
    if (!current()) throw loggedOut()
    if (!matchesMediaHeader(type, bytes)) throw invalid
    // Never transfer the whole backing buffer of a pooled Node allocation.
    return { status:200, body:{ type, bytes:Uint8Array.from(bytes).buffer } }
  }
  const page = await response.json()
  if (!current()) throw loggedOut()
  function metadata(value: unknown) {
    if (!validPlayback(value)) throw invalid
    const { revision, seconds, types } = value
    return { revision, seconds, types }
  }
  if (action === 'notice-screen') {
    if (page?.id === null) return {status:200,body:{id:null}}
    if (!validMediaId(page?.id)) throw invalid
    return {status:200,body:{id:page.id, media:metadata(page.media)}}
  }
  if (!Array.isArray(page?.items) || page.items.length > 8) throw invalid
  let cursor = typeof before === 'number' ? before : Number.MAX_SAFE_INTEGER
  const items = page.items.map((row: Record<string, unknown>) => {
    const { id, title, body, organization, publishedAt, updatedAt } = row ?? {}
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1 || id >= cursor ||
        typeof title !== 'string' || typeof body !== 'string' || typeof organization !== 'string' ||
        !Number.isSafeInteger(publishedAt) || !Number.isSafeInteger(updatedAt)) throw invalid
    cursor = id
    return { id, title, body, organization, publishedAt, updatedAt, ...(row.media == null ? {} : {media:metadata(row.media)}) }
  })
  if (page.before !== null && (!items.length || page.before !== cursor)) throw invalid
  return { status: 200, body: { items, before: page.before } }
}

// Only the local collaboration engine selects a route. Credentials, private
// profiles, account history and hosted-model streams stay in the main process.
function transport(account: Account, current: () => boolean): OfficeTransport {
  return async (url, init) => {
    if (!current()) throw loggedOut()
    const parsed = new URL(url)
    if (parsed.origin !== 'https://updates.evanarts.com' || parsed.hash) throw new Notice('无效的组织服务。')
    const route = parsed.pathname + parsed.search
    const { method, signal, body } = init
    const send = async () => {
      if (route === '/v1/hosted-ai/catalog' && method === 'GET') return account.officeHostedRequest('catalog', signal)
      if (route === '/v1/hosted-ai/chat/completions' && method === 'POST' && typeof body === 'string') {
        const requestId = new Headers(init.headers).get('x-ework-request-id')
        if (requestId) return account.officeHostedRequest('chat/completions', signal, body, requestId)
      }
      if (route.startsWith('/v1/messaging/')) {
        const path = route.slice('/v1/messaging'.length)
        const read =
          path === '/directory' ||
          path === '/assistant-sync/profile/athena%3Apersonal' ||
          /^\/history\?after=\d{1,16}$/.test(path)
        const write = path === '/contacts/assistant-chat' || path === '/digital-office/messages' ||
          path === '/digital-office/presence' || path === '/digital-office/desk' || path === '/digital-office/reply'
        if ((read && method === 'GET') || (write && method === 'POST' && typeof body === 'string'))
          return account.messagingRequest(path as MessagingCloudRoute, init, signal)
      }
      throw new Notice('该操作不可用。', 403)
    }
    const response = await send()
    if (current()) return response
    await response.body?.cancel().catch(() => {})
    throw loggedOut()
  }
}

type DeskLease = {
  deskId: string
  revision: number
  org: string
  area: string
  timer: ReturnType<typeof setInterval>
}

type Session = {
  owner: string
  generation: number
  link: EWork
  ready: Promise<Office>
  office?: Office
  auditorium?: string
  loaded: Map<string, Set<OfficeRoom>>
  activeScope?: string
  lease?: DeskLease
  deskChange?: Promise<Record<string, unknown>>
}

// One coordination session per signed-in account generation. Detaching a
// tab must not discard replies or send again. Logout immediately aborts work.
export function createDigitalOffice(
  account: Account,
  profile: () => string | null,
  primaryAvatar?: (accountId: string) => { character: string; appearance?: unknown } | undefined,
  storage?: () => DigitalOfficeStore,
  syncUploads?: () => Promise<void>,
  studioAgents?: (accountId: string) => StudioAgent[] | undefined,
) {
  let session: Session | undefined
  let disposed = false
  function stopLease(value: Session) {
    if (value.lease) clearInterval(value.lease.timer)
    value.lease = undefined
  }
  function ownedDesk(value: Session) {
    const { office, lease } = value
    if (!lease) return
    const presence = office?.directory.presence
    if (session === value && !disposed && account.authenticated && profile() === value.owner &&
        account.generation === value.generation && office && !office.expired && office.venue === 'office' &&
        account.accountId === office.directory.accountId && office.directory.orgId === lease.org &&
        office.directory.area?.id === lease.area && presence?.venue === 'office' &&
        presence.revision === lease.revision && presence.flex?.current === lease.deskId) return lease
    stopLease(value)
  }
  // A directory read can observe a seat held by a different device. Only a
  // successful local selection starts a heartbeat, pinned to that exact move.
  function keepDesk(value: Session, office: Office) {
    stopLease(value)
    const { presence, orgId: org, area } = office.directory
    const deskId = presence?.flex?.current
    if (!deskId || !presence || !area) return
    const lease: DeskLease = {
      deskId, revision: presence.revision, org, area: area.id,
      timer: setInterval(async () => {
        if (ownedDesk(value) !== lease) return
        try {
          await value.link.setDesk(lease.deskId, lease.revision, lease.org, lease.area, true)
        } catch (error) {
          if (ownedDesk(value) !== lease || !(error instanceof Notice)) return
          if (error.status === 401) return close()
          if (error.status !== 409 && error.status !== 403) return
          stopLease(value)
          // Refresh the visible roster, but never retry as a new selection.
          await office.refresh(undefined, true).catch(() => {})
        }
      }, 4 * 60_000),
    }
    lease.timer.unref()
    value.lease = lease
  }
  async function changeDesk(value: Session, office: Office, input: {officeSession?:unknown; deskId?:unknown}) {
    if (value.deskChange || input.officeSession !== value.activeScope)
      throw new Notice('工位操作或会话已变化，请重新选择。', 409)
    const previous = office.directory
    try {
      value.deskChange = office.command(input)
      const result = await value.deskChange
      const { area, presence } = office.directory
      if (session === value && previous.presence && area?.id === previous.area?.id &&
          presence?.revision === previous.presence.revision + 1 &&
          (presence.flex?.current ?? null) === input.deskId) keepDesk(value, office)
      return result
    } finally {
      value.deskChange = undefined
    }
  }
  async function releaseDesk(value: Session, input: {officeSession?:unknown; version?:unknown}) {
    if ((input.officeSession !== undefined && input.officeSession !== value.activeScope) ||
        (input.version !== undefined && input.version !== value.office?.version)) return false
    // A close can race the acknowledgement for the user's last click.
    const scope = value.activeScope
    if (value.deskChange) await value.deskChange.catch(() => {})
    if (scope !== value.activeScope || value.deskChange) return false
    const lease = ownedDesk(value)
    if (!lease || !value.office) return false
    stopLease(value)
    try {
      await value.office.command({ action:'set-desk', deskId:null, version:value.office.version })
      return true
    } catch (error) {
      if (error instanceof Notice && (error.status === 403 || error.status === 409)) return false
      throw error
    }
  }
  function close() {
    const old = session
    session = undefined
    if (old) {
      stopLease(old)
      void (old.office ?? old.link).close().catch(() => {})
    }
  }
  const unsubscribe = account.subscribeSessionChanged(close)
  function open(owner: string, id: string, venue: VenueId) {
    const generation = account.generation
    const current = () =>
      !disposed &&
      session === value &&
      account.authenticated &&
      account.generation === generation &&
      account.accountId === id &&
      profile() === owner
    const link = new EWork(transport(account, current))
    const value: Session = {
      owner,
      generation,
      link,
      loaded: new Map(),
      ready: Promise.resolve().then(async () => {
        const directory = await link.attach(id, venue)
        if (!current()) throw loggedOut()
        const office = new Office(link, directory)
        if (storage) office.checkpoint = (entry, active) => {
          if (current()) storage().checkpoint(owner,office.directory.orgId,entry,active)
        }
        return (value.office = office)
      }),
    }
    session = value
    return value
  }
  function theaterScope(owner: unknown, id: unknown) {
    const office = session?.office
    if (
      !session || disposed || !office || office.expired || owner !== session.owner ||
      account.generation !== session.generation || !account.authenticated || profile() !== owner ||
      typeof id !== 'string' || !session.loaded.get(id)?.has(office.room) || office.venue !== 'theater'
    ) return
    const { orgId, area, presence, accountId } = office.directory
    if (!accountId || accountId !== account.accountId) return
    // A legacy directory or a local-only visit has no shared auditorium.
    // The relay handles this scope offline, without probing or joining a server.
    if (!presence?.allowed.includes('theater') || orgId.startsWith('private:')) {
      return { org: 'private:' + accountId, area: 'private', generation: session.generation }
    }
    if (presence.venue !== 'theater' || !area?.id) return
    const room = presence.theaters?.find(t => t.org === session!.auditorium)
    if (room && room.org === office.directory.theaterOrg && room.org === presence.theaterOrg)
      return { org: room.org, area: room.area, generation: session.generation }
    // Losing membership must stop the link. Never redirect a running show.
    if (presence.theaters || (session.auditorium && session.auditorium !== orgId)) return
    return { org: orgId, area: area.id, generation: session.generation }
  }
  return {
    theaterScope,
    dispose() {
      const old = session
      const lease = old && ownedDesk(old)
      if (old && lease) {
        // will-quit cannot wait. Give the release its own signal so closing
        // pending office requests does not abort it. Logout never uses it.
        const link = new EWork(transport(account, () => account.generation === old.generation &&
          account.authenticated && account.accountId === old.office?.directory.accountId && profile() === old.owner))
        void link.setDesk(null, lease.revision, lease.org, lease.area).catch(() => {})
      }
      disposed = true
      unsubscribe()
      close()
    },
    async request(owner: unknown, data: unknown): Promise<OfficeReply> {
      let used: Session | undefined
      try {
        const id = account.accountId
        if (disposed || !id || !account.authenticated || typeof owner !== 'string' || !owner || profile() !== owner)
          throw loggedOut()
        const action = (data as { action?: unknown } | null)?.action
        if (
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data) ||
          typeof action !== 'string' ||
          !actions.has(action) ||
          JSON.stringify(data).length > 1048576
        )
          return failure(400, '请求不完整。')
        if (
          session &&
          (session.generation !== account.generation || owner !== session.owner || session.office?.expired)
        )
          close()
        if (['talks','talk-members','reserve-talk','cancel-talk'].includes(action)) {
          const input = data as Record<string,unknown>
          const scope = input.officeSession
          return await requestTalks(account, input, () => theaterScope(owner,scope))
        }
        if (action === 'ask-guard' || action === 'homes' || action === 'home-studio' || action === 'study-catalog' || action === 'build-home' || action === 'upgrade-home' || action === 'decorate-home' || action === 'furnish-home') {
          const generation = account.generation
          const current = () => !disposed && account.authenticated && account.accountId === id &&
            account.generation === generation && profile() === owner
          const input = data as Record<string,unknown>
          if (action === 'home-studio') return await readHomeStudio(account, input, current, studioAgents)
          if (action === 'ask-guard') return await askTownGuard(account,input,current)
          if (action === 'build-home') return await buildTownHome(account,input,current)
          if (action === 'upgrade-home') return await upgradeHome(account,input,current)
          if (action === 'furnish-home') return await furnishTownHome(account,input,current)
          if (action === 'decorate-home') return await decorateTownHome(account,input,current)
          if (action === 'homes' && !input.stamp) await syncUploads?.()
          if (!current()) throw loggedOut()
          const result = await readTownHomes(account,input,current)
          // Visiting a home or the market does not move the account into a
          // staffed venue. Project just this device's authenticated twin.
          if (action === 'homes' && (result.status === 200 || result.status === 304) && current()) {
            const avatar = primaryAvatar?.(id)
            if (avatar) {
              const appearance = readAppearance(avatar.appearance)
              result.body.viewer = { id, character: avatar.character, ...(appearance && { appearance }) }
            }
          }
          return result
        }
        if (action === 'notices' || action === 'notice-screen' || action === 'notice-media') {
          const generation = account.generation
          return await readTownNotices(account, data as Record<string,unknown>, () =>
            !disposed && account.authenticated && account.accountId === id && account.generation === generation && profile() === owner)
        }
        if (action === 'session-empty') {
          const scope = (data as {officeSession?:unknown}).officeSession
          return {status:200, body:{empty:storage?.()?.isUnused(owner,scope) === true}}
        }
        if (action === 'sidebar') {
          const venue = (data as {venue?:unknown}).venue ?? session?.office?.venue ?? 'office'
          if (!isVenue(venue)) return failure(400,'场景无效。')
          const db = storage?.()
          const org = session?.office?.directory.orgId
          const room = session?.office?.venue === venue ? session.office.room : venue
          const rows = (data as {nativeSidebar?:unknown}).nativeSidebar === true
            ? db?.sidebar(owner,org,room) : db?.list(owner,org,room)
          return { status:200, body:{ rows:rows ?? [], venue } }
        }
        if (action === 'release-desk') {
          used = session
          const released = used ? await releaseDesk(used, data) : false
          return {status:200,body:{released}}
        }
        if (!session && action !== 'attach') throw loggedOut()
        // Reopening a resident office must not remount a former member
        // from the cached session. Concurrent first loads share one request.
        const input = data as {
          officeSession?:unknown; version?:unknown; draft?:unknown; switching?:boolean; venue?:unknown; fromVenue?:unknown
          nativeSidebar?:unknown; theaterOrg?:unknown; deskId?:unknown
        }
        const venue = input.venue === undefined
          ? (action === 'attach' ? 'office' : session?.office?.venue ?? 'office')
          : input.venue
        if (!isVenue(venue)) return failure(400, '场景无效。')
        const reopening = action === 'attach' && !!session?.office && !input.switching
        used = session ?? open(owner, id, venue)
        const office = await used.ready
        if (used !== session || profile() !== owner || account.generation !== used.generation) throw loggedOut()
        const opening = action === 'attach' || action === 'enter-venue'
        if (input.fromVenue !== undefined && input.fromVenue !== office.venue && !opening)
          return failure(409,'场景已切换，请重新打开。')
        const db = storage?.()
        const org = office.directory.orgId
        const entering = opening || action === 'refresh'
        const current = entering ? venue : office.venue
        const changedVenue = current !== office.venue
        // Never create a blank history slot from a late draft, receipt or
        // action for an unopened session. Entry may move the account's twin,
        // so it must also originate from an attached native session.
        const loaded = typeof input.officeSession === 'string' && used.loaded.get(input.officeSession)
        if (db && ((!entering && (!loaded || !loaded.has(office.room))) || (action === 'enter-venue' && !loaded)))
          return failure(409,'请先打开对应的办公室会话。')
        if (action === 'community') {
          const visitors = await used.link.community(org)
          if (used !== session || profile() !== owner || !account.authenticated || account.generation !== used.generation)
            throw loggedOut()
          if (current !== office.venue || org !== office.directory.orgId) return failure(409,'场景已切换。')
          return { status: 200, body: { visitors } }
        }
        if (action === 'enter-venue') {
          const chosen = input.theaterOrg
          const validChoice = () => {
            const rooms = current === 'theater' && office.directory.presence?.theaters
            return rooms ? rooms.some(t => t.org === chosen) : chosen === undefined
          }
          if (!validChoice()) return failure(403,'请选择当前所属组织的剧院。')
          await office.command(data)
          if (!validChoice() || (chosen !== undefined &&
              (office.directory.theaterOrg !== chosen || office.directory.presence?.theaterOrg !== chosen)))
            return failure(409,'所属组织已更新，请重新进入剧院。')
          used.auditorium = typeof chosen === 'string' ? chosen : undefined
        } else if (reopening || action === 'refresh' || changedVenue) await office.refresh(current)
        if (used !== session || profile() !== owner || account.generation !== used.generation) throw loggedOut()
        if (current !== office.venue) return failure(409,'场景已切换，请重新打开。')
        const room = office.room
        const scope = db?.bind(owner,org,input.officeSession,room)
        if (db && scope) {
          const rooms = used.loaded.get(scope) ?? new Set<OfficeRoom>()
          if (!rooms.has(room)) {
            office.restore(scope,db.history(owner,org,scope,room))
            rooms.add(room)
            used.loaded.set(scope,rooms)
          }
        }
        if (opening) used.activeScope = typeof input.officeSession === 'string' ? input.officeSession : undefined
        if (action === 'archive') return {status:200,body:{archive:db?.archive(owner,org) ?? []}}
        if (action === 'save-draft') {
          if (office.version !== input.version) return failure(409,'成员已变化，请刷新后重新选择。')
          if (db && scope)
            db.write(owner,org,scope,room,input.draft,{version:office.version,agents:office.directory.agents})
          return {status:200,body:{}}
        }
        if (primaryAvatar) office.setLocalAppearance(id, primaryAvatar(id)?.appearance)
        const body = opening || changedVenue ? {
          ...office.snapshot(), session:'client',
          ...(db && scope && { rows:input.nativeSidebar === true ? db.sidebar(owner,org,room) : db.list(owner,org,room),
            savedDraft:db.draft(owner,org,scope,room),
            hasLegacy:db.hasLegacy(owner,org) })
        } : action === 'refresh' ? office.snapshot()
          : action === 'set-desk' ? await changeDesk(used, office, input) : await office.command(data)
        if (current !== office.venue || room !== office.room) return failure(409,'场景已切换，请重新打开。')
        if (
          used !== session ||
          !account.authenticated ||
          profile() !== owner ||
          account.generation !== used.generation
        )
          throw loggedOut()
        return { status: 200, body }
      } catch (error) {
        if (used && used !== session) return failure(401, '账号已切换。')
        if (used && (!used.office || (error instanceof Notice && error.status === 401))) close()
        if (error instanceof Notice) return failure(error.status, error.message)
        return failure(503, '暂时无法连接办公室，请稍后重试。')
      } finally {
        if (used?.lease) ownedDesk(used)
      }
    },
  }
}
