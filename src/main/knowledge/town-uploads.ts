import type { AccountService } from '../account-service'
import { limitedResponse } from '../messaging/attachments'
import { uploadPoints, dailyUploads } from '../../shared/town-points'

export type ImportOwner = { owner: string; generation: number }
export type ReportImports = (identity: ImportOwner, receipts: string[]) => Promise<void>

// No renderer IPC for this endpoint. Only the native library can originate
// receipts from the stream it just saved, including the town library kiosk.
export function reportTownImports(
  account: Pick<AccountService, 'authenticated' | 'accountId' | 'generation' | 'messagingRequest'>,
): ReportImports {
  return async ({ owner, generation }, receipts) => {
    const current = () => account.authenticated && account.accountId === owner && account.generation === generation
    if (!current()) throw Error('当前账号已变化。')
    const result = await account.messagingRequest(
      '/digital-office/credits',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ receipts }),
      },
      AbortSignal.timeout(5000),
    )
    if (!result.ok || !current()) {
      await result.body?.cancel().catch(() => {})
      throw Error('积分等待同步。')
    }
    const { credited } = JSON.parse(new TextDecoder().decode(await limitedResponse(result, 1024)))
    if (
      !current() ||
      !Number.isSafeInteger(credited) ||
      credited < 0 ||
      credited % uploadPoints ||
      credited > Math.min(receipts.length, dailyUploads) * uploadPoints
    )
      throw Error('积分等待同步。')
  }
}
