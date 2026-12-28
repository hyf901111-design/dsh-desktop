import { isHomeLevel, readWallet, homeLevels } from '../shared/town-points'
import { primaryName, readAppearance } from '../../packages/digital-efund/tools/appearance.mjs'
import type { Neighborhood, Resident } from '../../packages/digital-efund/src/resident'
import type { OfficeReply } from '../shared/digital-office'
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
      status === 401 ? '请先登录小镇。' : status === 403 ? '成员关系已变化，请重新进入社区。' : '暂时无法读取社区。',
  },
})

// Read only the public projection of one membership at a time. The host uses
// share ids as a second filter on the viewer's own knowledge-library access.
export async function readTownHomes(
  account: Pick<AccountService, 'messagingRequest' | 'accountId'>,
  input: Record<string, unknown>,
  current: () => boolean,
): Promise<OfficeReply> {
  const { org, resident } = input
  const study = input.action === 'study-catalog'
  if (
    (org !== undefined && !key(org)) ||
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
    { method: 'GET', cache: 'no-store' },
    AbortSignal.timeout(15_000),
  )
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
      if (personal && (id !== account.accountId || lot !== 1)) return fail(502)
      if (blueprint !== undefined && (!Number.isSafeInteger(blueprint) || blueprint < 1)) return fail(502)
      if (
        !key(id) ||
        !title(owner) ||
        users.has(id) ||
        !Number.isSafeInteger(lot) ||
        lot < 1 ||
        lots.has(lot) ||
        typeof character !== 'string' ||
        !/^[a-z-]{0,36}$/u.test(character)
      )
        return fail(502)
      const appearance = readAppearance(row.appearance)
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
        ...(blueprint && { blueprint }),
        ...(level && { level }),
      })
    }
    const wallet = readWallet(body.wallet)
    if (body.wallet !== undefined && (!wallet || homes.some((h) => h.mine && h.level !== wallet.level)))
      return fail(502)
    return {
      status: 200,
      body: { organizations, ...(organization && { organization }), homes, ...(wallet && { wallet }) },
    }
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
