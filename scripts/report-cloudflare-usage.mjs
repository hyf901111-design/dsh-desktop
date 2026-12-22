import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const day = 86_400_000
const binary = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))

function wrangler(...args) {
  try {
    return JSON.parse(execFileSync(process.execPath, [binary, ...args, '--json'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']
    }))
  } catch {
    throw Error('无法读取 Wrangler 登录状态，请检查登录和网络。')
  }
}

export function summarizeObjects(objects) {
  const windows = objects.filter(o => o.key.startsWith('preview/windows/') ||
    /^(releases\/v[^/]+|download)\/[^/]*windows[^/]*\.exe(?:\.blockmap)?$/i.test(o.key))
  const bytes = items => items.reduce((n, item) => {
    if (!Number.isSafeInteger(item.size) || item.size < 0) throw Error('R2 对象大小无效。')
    return n + item.size
  }, 0)
  return {
    releaseBytes: bytes(objects),
    windowsBytes: bytes(windows),
    windowsInstallers: windows.filter(o => o.key.endsWith('.exe')).length,
    windowsIndexes: windows.filter(o => o.key.endsWith('.exe.blockmap')).length
  }
}

export function summarizeDuration(rows, now) {
  // Exclude today's partial sample from the run rate.
  const today = now.toISOString().slice(0, 10)
  const start = new Date(Date.parse(today) - 7 * day).toISOString().slice(0, 10)
  const totals = { last30DaysGBs: 0, monthToDateGBs: 0, sevenFullDaysGBs: 0 }
  for (const { dimensions: { date }, sum: { duration } } of rows) {
    if (!Number.isFinite(duration) || duration < 0) throw Error('运行时长无效。')
    totals.last30DaysGBs += duration
    if (date.slice(0, 7) === today.slice(0, 7)) totals.monthToDateGBs += duration
    if (date >= start && date < today) totals.sevenFullDaysGBs += duration
  }
  // The rolling query omits part of day one on the 31st.
  if (now.getUTCDate() === 31) totals.monthToDateGBs = null
  return { ...totals, projected30DaysGBs: totals.sevenFullDaysGBs * 30 / 7 }
}

export function usageWarnings(storage, duration) {
  const warnings = []
  if (storage.windowsBytes >= 3_000_000_000) warnings.push('Windows 达到 3 GB。检查过期预览安装包，保留线上版本、回退包和差分索引。')
  if (Math.max(duration.last30DaysGBs, duration.monthToDateGBs, duration.projected30DaysGBs) >= 300_000) {
    warnings.push('Durable Objects 用量或预测达到 30 万 GB·秒。核对实际账期与 40 万 GB·秒包含量。')
  }
  return warnings
}

async function report() {
  const { accounts } = wrangler('whoami')
  const id = process.env.CLOUDFLARE_ACCOUNT_ID || (accounts?.length === 1 && accounts[0].id)
  if (!id || !/^[0-9a-f]{32}$/i.test(id)) throw Error('请指定 CLOUDFLARE_ACCOUNT_ID。')
  const { token } = wrangler('auth', 'token')
  if (!token) throw Error('需要 Wrangler OAuth 或 API token。')
  const now = new Date()
  async function request(route, body) {
    const response = await fetch('https://api.cloudflare.com/client/v4/' + route, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: body && JSON.stringify(body)
    })
    if (!response.ok) throw Error('Cloudflare 用量读取失败，HTTP ' + response.status)
    const data = await response.json()
    if (data.errors?.length || data.success === false) throw Error('Cloudflare 用量数据不完整。')
    return data
  }
  const files = []
  let cursor = ''
  const seen = new Set()
  do {
    const query = new URLSearchParams({ per_page: '1000' })
    if (cursor) query.set('cursor', cursor)
    const page = await request('accounts/' + id + '/r2/buckets/sherlock-releases/objects?' + query)
    files.push(...page.result)
    cursor = page.result_info?.cursor
    if ((page.result.length >= 1000 && !cursor) || (cursor && seen.has(cursor))) throw Error('无法确认 R2 分页完整。')
    if (cursor) seen.add(cursor)
  } while (cursor)
  const end = now.toISOString().split('.')[0] + 'Z'
  const start = new Date(Date.parse(end) - 30 * day).toISOString().split('.')[0] + 'Z'
  const result = await request('graphql', {
    query: `query ($accountTag: String) { viewer { accounts(filter: {accountTag:$accountTag}) {
      durableObjectsPeriodicGroups(limit: 32, filter:{datetime_geq:"${start}", datetime_leq:"${end}"}) {
        dimensions {date} sum {duration}
      }
    } } }`,
    variables: { accountTag: id }
  })
  const storage = summarizeObjects(files)
  const duration = summarizeDuration(result.data.viewer.accounts[0].durableObjectsPeriodicGroups, now)
  console.log(JSON.stringify({
    sampledAt: end, storage, duration, warnings: usageWarnings(storage, duration),
    scope: 'R2 发布桶已完成对象和全账号 Durable Objects 用量。滚动窗口仅供预警，10 美元总预算需核对实际账期及所有订阅。'
  }, null, 2))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  report().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
