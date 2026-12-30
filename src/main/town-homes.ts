import { readAwards, readFloor, withoutHonorWall } from '../shared/town-floor'
import { findItem, isHouseStyle, readCloset, readLook } from '../shared/town-decor'
import { validLot } from '../../packages/digital-efund/tools/home-lots.mjs'
import { deepSeekFlash } from '../../packages/dsh-research-task-runtime/deepseek-flash.js'
import { isHomeLevel, readWallet, homeLevels } from '../shared/town-points'
import { primaryName, readAppearance } from '../../packages/digital-efund/tools/appearance.mjs'
import type { Neighborhood, Resident } from '../../packages/digital-efund/src/resident'
import type { OfficeReply, StudioAgent } from '../shared/digital-office'
import { ATHENA_NAME_LIMIT, athenaCharacter } from '../shared/athena-profile'
import { isMessagingAssistant, MESSAGING_ATHENA } from '../shared/messaging'
import type { AccountService } from './account-service'
import type { MessagingCloudRoute } from './messaging/cloud'
import { limitedResponse } from './messaging/attachments'

const key = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,128}$/.test(value)
const title = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && value.length <= 256 && !/[\p{Cc}\p{Bidi_Control}]/u.test(value)
const fail = (status: number): OfficeReply => ({
  status,
  body: {
    error:
      status === 401
        ? '请先登录小镇。'
        : status === 403
          ? '成员关系已变化，请重新进入住宅用地。'
          : '暂时无法读取住宅信息。',
  },
})

// The signed-in owner sees edits immediately, including offline changes that
// have not reached assistant sync. Never substitute local agents for a guest.
export async function readHomeStudio(
  account: Pick<AccountService, 'messagingRequest' | 'accountId'>,
  input: Record<string, unknown>,
  current: () => boolean,
  local?: (accountId: string) => StudioAgent[] | undefined,
): Promise<OfficeReply> {
  const { org, resident } = input
  if (!key(resident) || (org !== undefined && !key(org)) || (!org && resident !== account.accountId) ||
      Object.keys(input).some(k => !['action', 'org', 'resident'].includes(k))) return fail(400)
  if (!current()) return fail(401)
  try {
    let rows: unknown
    if (resident === account.accountId) {
      rows = local?.(resident)
      if (rows === undefined) return fail(503)
    } else {
      const response = await account.messagingRequest(
        `/digital-office/homes?org=${org}&resident=${resident}&studio=1`,
        { method: 'GET', cache: 'no-store' },
        AbortSignal.timeout(15_000),
      )
      if (!current() || !response.ok) {
        await response.body?.cancel().catch(() => {})
        return fail(current() ? response.status : 401)
      }
      const body = JSON.parse(new TextDecoder().decode(await limitedResponse(response, 1024 * 1024)))
      if (body.resident !== resident) return fail(502)
      rows = body.agents
    }
    if (!current()) return fail(401)
    if (!Array.isArray(rows)) return fail(502)
    const agents: StudioAgent[] = []
    const ids = new Set<string>()
    for (const { id, name, character } of rows) {
      if (!isMessagingAssistant(id) || id === MESSAGING_ATHENA || ids.has(id) ||
          !title(name) || name.length > ATHENA_NAME_LIMIT || !athenaCharacter(character)) return fail(502)
      ids.add(id)
      agents.push({ id, name, character })
    }
    return { status: 200, body: { agents } }
  } catch {
    return fail(current() ? 502 : 401)
  }
}

// Read only the public projection of one membership at a time. The host uses
// share ids as a second filter on the viewer's own knowledge-library access.
export async function readTownHomes(
  account: Pick<AccountService, 'messagingRequest' | 'accountId'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  const { org, resident, stamp } = input
  const study = input.action === 'study-catalog'
  if (
    (org !== undefined && !key(org)) ||
    (stamp !== undefined && (study || typeof stamp !== 'string' || !/^"[a-f0-9]{64}"$/.test(stamp))) ||
    (study ? !key(resident) || (!org && resident !== account.accountId) : resident !== undefined)
  )
    return fail(400)
  const path: MessagingCloudRoute =
    org === undefined
      ? study
        ? '/digital-office/homes?mine=1'
        : '/digital-office/homes'
      : `/digital-office/homes?org=${org}${study ? '&resident=' + resident : ''}`
  const response = await account.messagingRequest(
    path,
    { method: 'GET', cache: 'no-store', ...(typeof stamp === 'string' && { headers: { 'if-none-match': stamp } }) },
    AbortSignal.timeout(15_000),
  )
  const tag = response.headers.get('etag')
  if (response.status === 304) {
    if (!current()) return fail(401)
    return stamp && stamp === tag ? { status: 304, body: {} } : fail(502)
  }
  if (!response.ok || !current()) {
    await response.body?.cancel().catch(() => {})
    return fail(current() ? response.status : 401)
  }
  try {
    const bytes = await limitedResponse(response, 8 * 1024 * 1024)
    if (!current()) return fail(401)
    const body = JSON.parse(new TextDecoder().decode(bytes))
    if (study) {
      const mine = resident === account.accountId
      if (
        body.mine !== mine ||
        !Array.isArray(body.shares) ||
        !body.shares.every((s: unknown) => typeof s === 'string' && /^[a-f0-9]{32}$/.test(s))
      )
        return fail(502)
      return { status: 200, body: { mine, shares: body.shares } }
    }
    if (!Array.isArray(body.organizations) || !Array.isArray(body.homes)) return fail(502)
    const organizations: Neighborhood[] = []
    const groups = new Set<string>()
    for (const { id, name } of body.organizations) {
      if (!key(id) || !title(name) || groups.has(id)) return fail(502)
      groups.add(id)
      organizations.push({ id, name })
    }
    const organization = organizations.find((o) => o.id === body.organization?.id)
    const personal = !org && !organizations.length && !body.organization
    if (!personal && (!organization || (org !== undefined && org !== organization.id))) return fail(502)
    if (personal && body.homes.length > 1) return fail(502)
    const lots = new Set<number>(),
      users = new Set<string>(),
      homes: Resident[] = []
    for (const row of body.homes) {
      const { id, owner, character, lot, blueprint, level } = row
      if (level !== undefined && !isHomeLevel(level)) return fail(502)
      if (personal && id !== account.accountId) return fail(502)
      if (blueprint !== undefined && (!Number.isSafeInteger(blueprint) || blueprint < 1)) return fail(502)
      if (
        !key(id) ||
        !title(owner) ||
        users.has(id) ||
        !validLot(lot, personal ? 1 : undefined) ||
        lots.has(lot) ||
        typeof character !== 'string' ||
        !/^[a-z-]{0,36}$/u.test(character)
      )
        return fail(502)
      const appearance = readAppearance(row.appearance)
      const look = readLook(row.look)
      if (row.honorWall !== undefined && typeof row.honorWall !== 'boolean') return fail(502)
      const honorWall = !personal && row.honorWall === true
      const floor = readFloor(row.floor)
      const awards = readAwards(row.awards)
      const selected = floor?.display.flatMap((e) => (e.grant ? [e.grant] : [])) ?? []
      if (
        (row.floor !== undefined && !floor) ||
        (row.awards !== undefined && !awards) ||
        (awards?.length ?? 0) !== selected.length ||
        awards?.some((a) => !selected.includes(a.id)) ||
        (personal && selected.length)
      )
        return fail(502)
      if (row.look !== undefined && !look) return fail(502)
      lots.add(lot)
      users.add(id)
      homes.push({
        id,
        owner,
        name: primaryName(owner),
        mine: id === account.accountId,
        lot,
        character,
        ...(appearance && { appearance }),
        ...(look && { look }),
        ...(honorWall && { honorWall }),
        ...(floor && { interior: honorWall ? floor : withoutHonorWall(floor) }),
        ...(honorWall && awards?.length && { awards }),
        ...(blueprint && { blueprint }),
        ...(level && { level }),
      })
    }
    const { vacantLots } = body
    if (
      vacantLots !== undefined &&
      (!Array.isArray(vacantLots) ||
        (homes.some((h) => h.mine) && vacantLots.length > 0) ||
        !vacantLots.every(
          (lot: number, i: number) =>
            validLot(lot, personal ? 1 : undefined) && lot > (i ? vacantLots[i - 1] : 0) && !lots.has(lot),
        ))
    )
      return fail(502)
    const closet = readCloset(body.closet)
    const awards = readAwards(body.awards)
    if (body.awards !== undefined && (!awards || !closet || personal)) return fail(502)
    if (body.closet !== undefined && (!closet || !homes.some((h) => h.mine))) return fail(502)
    const wallet = readWallet(body.wallet)
    if (body.wallet !== undefined && (!wallet || homes.some((h) => h.mine && h.level !== wallet.level)))
      return fail(502)
    return {
      status: 200,
      body: {
        organizations,
        ...(organization && { organization }),
        homes,
        ...(vacantLots && { vacantLots }),
        ...(wallet && { wallet }),
        ...(closet && { closet }),
        ...(awards && homes.some((h) => h.mine && h.honorWall) && { awards }),
        ...(tag && /^"[a-f0-9]{64}"$/.test(tag) && { stamp: tag }),
      },
    }
  } catch {
    return fail(current() ? 502 : 401)
  }
}

export async function buildTownHome(
  account: Pick<AccountService, 'messagingRequest'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  const { lot, org, style } = input
  if (!current()) return fail(401)
  if (
    typeof lot !== 'number' ||
    !validLot(lot, org === undefined ? 1 : undefined) ||
    (org !== undefined && !key(org)) ||
    (style !== undefined && !isHouseStyle(style)) ||
    Object.keys(input).some((k) => !['action', 'org', 'lot', 'style'].includes(k))
  )
    return fail(400)
  const response = await account.messagingRequest(
    '/digital-office/build',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ org, lot, style }),
    },
    AbortSignal.timeout(12_000),
  )
  if (!response.ok || !current()) {
    await response.body?.cancel().catch(() => {})
    return fail(current() ? response.status : 401)
  }
  try {
    const receipt = JSON.parse(new TextDecoder().decode(await limitedResponse(response, 1024)))
    if (!current()) return fail(401)
    if (receipt.lot !== lot) return fail(502)
    return { status: 200, body: { lot } }
  } catch {
    return fail(current() ? 502 : 401)
  }
}

export async function decorateTownHome(
  account: Pick<AccountService, 'messagingRequest'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  const { org, lot, sku, price, version } = input
  const item = findItem(sku)
  if (!current()) return fail(401)
  if (
    !item ||
    (org !== undefined && !key(org)) ||
    typeof lot !== 'number' ||
    !validLot(lot, org === undefined ? 1 : undefined) ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    (price !== 0 && price !== item.cost) ||
    Object.keys(input).some((k) => !['action', 'org', 'lot', 'sku', 'price', 'version'].includes(k))
  )
    return fail(400)
  const response = await account.messagingRequest(
    '/digital-office/decor',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ org, lot, sku, price, version }),
    },
    AbortSignal.timeout(12000),
  )
  if (!response.ok || !current()) {
    await response.body?.cancel().catch(() => {})
    return fail(current() ? response.status : 401)
  }
  try {
    const receipt = JSON.parse(new TextDecoder().decode(await limitedResponse(response, 1024)))
    if (!current()) return fail(401)
    if (receipt.sku !== sku || (receipt.spent !== 0 && receipt.spent !== price)) return fail(502)
    return { status: 200, body: { sku, spent: receipt.spent } }
  } catch {
    return fail(current() ? 502 : 401)
  }
}

export async function furnishTownHome(
  account: Pick<AccountService, 'messagingRequest'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  if (!current()) return fail(401)
  const { org, lot, version } = input
  const floor = input.floor === null ? null : readFloor(input.floor)
  if (
    floor === undefined ||
    (org !== undefined && !key(org)) ||
    typeof lot !== 'number' ||
    !validLot(lot, org === undefined ? 1 : undefined) ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    Object.keys(input).some((k) => !['action', 'org', 'lot', 'version', 'floor'].includes(k))
  )
    return fail(400)
  const response = await account.messagingRequest(
    '/digital-office/floor',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ org, lot, version, floor }),
    },
    AbortSignal.timeout(12000),
  )
  if (!response.ok || !current()) {
    await response.body?.cancel().catch(() => {})
    return fail(current() ? response.status : 401)
  }
  try {
    const receipt = JSON.parse(new TextDecoder().decode(await limitedResponse(response, 1024)))
    if (!current()) return fail(401)
    if (receipt.version !== version + 1) return fail(502)
    return { status: 200, body: { version: receipt.version } }
  } catch {
    return fail(current() ? 502 : 401)
  }
}

export async function upgradeHome(
  account: Pick<AccountService, 'messagingRequest'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  const { level } = input
  if (!current()) return fail(401)
  if ((level !== 2 && level !== 3) || Object.keys(input).length !== 2) return fail(400)
  const response = await account.messagingRequest(
    '/digital-office/upgrade',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ level }),
    },
    AbortSignal.timeout(12_000),
  )
  if (!response.ok || !current()) {
    await response.body?.cancel().catch(() => {})
    return fail(current() ? response.status : 401)
  }
  try {
    const body = JSON.parse(new TextDecoder().decode(await limitedResponse(response, 2048)))
    const wallet = readWallet(body.wallet)
    if (!current()) return fail(401)
    if (!wallet || wallet.level !== level || (body.spent !== 0 && body.spent !== homeLevels[level - 1]!.cost))
      return fail(502)
    return { status: 200, body: { wallet, spent: body.spent } }
  } catch {
    return fail(current() ? 502 : 401)
  }
}

export async function askTownGuard(
  account: Pick<AccountService, 'messagingRequest'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  const { org, text, previous, lastLot } = input
  const safe = (s: unknown, n: number): s is string =>
    typeof s === 'string' &&
    s.trim().length > 0 &&
    s.length <= n &&
    !/[\p{Bidi_Control}\p{Cc}]/u.test(s.replace(/[\n\t]/g, ''))
  if (!current()) return fail(401)
  if (
    Object.keys(input).some((k) => !['action', 'org', 'text', 'previous', 'lastLot'].includes(k)) ||
    (org !== undefined && !key(org)) ||
    !safe(text, 600) ||
    (previous !== undefined && !safe(previous, 320)) ||
    (lastLot !== undefined && (typeof lastLot !== 'number' || !Number.isSafeInteger(lastLot) || lastLot <= 0))
  )
    return fail(400)
  const id = crypto.randomUUID()
  const response = await account.messagingRequest(
    '/digital-office/guard',
    {
      method: 'POST',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ org, id, text: text.trim(), previous, lastLot }),
    },
    AbortSignal.timeout(30_000),
  )
  if (!current() || !response.ok) {
    await response.body?.cancel().catch(() => {})
    return fail(current() ? response.status : 401)
  }
  try {
    const data = JSON.parse(new TextDecoder().decode(await limitedResponse(response, 512 * 1024)))
    if (!current()) return fail(401)
    if (
      data.id !== id ||
      !safe(data.text, 1600) ||
      (data.model !== null && data.model !== deepSeekFlash.id) ||
      !Array.isArray(data.targets)
    )
      return fail(502)
    const targets: { id: string; lot: number }[] = []
    const owners = new Set<string>(),
      lots = new Set<number>()
    for (const { id, lot } of data.targets) {
      if (!key(id) || !Number.isSafeInteger(lot) || lot <= 0 || owners.has(id) || lots.has(lot)) return fail(502)
      owners.add(id)
      lots.add(lot)
      targets.push({ id, lot })
    }
    return { status: 200, body: { text: data.text.trim(), model: data.model, targets } }
  } catch {
    return fail(current() ? 502 : 401)
  }
}
