type Download = (url: URL, init: RequestInit) => Promise<Response>

const transientCodes = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH'])
const branchName = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/u

function transportIssue(error: unknown): string | undefined {
  if (!(error instanceof Error)) return
  const code = (error as NodeJS.ErrnoException).code
  // The network policy wraps a DNS error. Its origin/IP denials have no such cause.
  const transportCode = code && transientCodes.has(code) ? code :
    error.cause instanceof Error ? (error.cause as NodeJS.ErrnoException).code : undefined
  if (error.name === 'TimeoutError' || transportCode === 'ETIMEDOUT') return '连接超时'
  if (transportCode === 'ENOTFOUND' || transportCode === 'EAI_AGAIN') return '无法解析服务地址'
  if (transportCode && transientCodes.has(transportCode)) return '网络连接失败，' + transportCode
}

function githubFile(url: URL) {
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) return
  const parts = url.pathname.slice(1).split('/')
  const [owner, repository] = parts
  if (!owner || !repository || !/^[A-Za-z0-9-]{1,39}$/u.test(owner) || !branchName.test(repository)) return
  let file
  if (url.hostname === 'raw.githubusercontent.com') file = parts.slice(2)
  else if (url.hostname === 'github.com' && parts[2] === 'raw') file = parts.slice(3)
  else return
  let ref: string | undefined
  let defaultBranch: string | undefined
  if (file[0] === 'refs' && ['heads', 'tags'].includes(file[1] ?? '') && branchName.test(file[2] ?? '')) {
    ref = file.splice(0, 3).join('/')
  } else {
    ref = file.shift()
    if (!ref || !branchName.test(ref)) return
    if (!/^[a-f\d]{40}$/iu.test(ref)) defaultBranch = ref
  }
  if (!file.length || file.some(part => !part || /%(?:2e|2f|5c|00)/iu.test(part))) return
  // For a bare branch, accept this split only after the repository confirms its exact default branch.
  return {repo: owner + '/' + repository, ref, path: file.join('/'), defaultBranch}
}

export async function downloadFactoryFileSource(url: URL, init: RequestInit, download: Download): Promise<Response> {
  init.signal?.throwIfAborted()
  try {
    return await download(url, init)
  } catch (error) {
    init.signal?.throwIfAborted()
    const detail = transportIssue(error)
    if (!detail) throw error
    const file = githubFile(url)
    const retry = '可核对作者发布页，改用同一素材的公开 HTTPS 文件直链重试。'
    if (!file) throw new Error('无法连接素材来源 ' + url.hostname + '（' + detail + '）。' + retry, { cause: error })

    // Use the same bounded, DNS-pinned downloader for both documented public GitHub APIs.
    // Rebuild headers so credentials and signed URL parameters never cross origins.
    const base = 'https://api.github.com/repos/' + file.repo
    const get = (target: URL, accept: string) => download(target, {
      signal: init.signal,
      headers: { Accept: accept, 'Accept-Encoding': 'identity', 'User-Agent': 'EWork-Odyssey-App-Factory' }
    })
    try {
      const repo = await get(new URL(base), 'application/vnd.github+json')
      if (repo.ok) {
        const metadata: unknown = await repo.json()
        if (metadata && typeof metadata === 'object' && 'full_name' in metadata &&
          'private' in metadata && metadata.private === false &&
          typeof metadata.full_name === 'string' && metadata.full_name.toLowerCase() === file.repo.toLowerCase() &&
          (!file.defaultBranch || 'default_branch' in metadata && metadata.default_branch === file.defaultBranch)) {
          const contents = new URL(base + '/contents/' + file.path)
          contents.searchParams.set('ref', file.ref)
          const response = await get(contents, 'application/vnd.github.raw+json')
          const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
          // A contents request for a directory or submodule may succeed with a JSON descriptor.
          if (response.ok && (contentType === 'application/vnd.github.raw+json' || contentType === 'application/octet-stream')) return response
          await response.body?.cancel()
        }
      } else await repo.body?.cancel()
    } catch (officialError) {
      init.signal?.throwIfAborted()
      if (!transportIssue(officialError) && !(officialError instanceof SyntaxError)) throw officialError
    }
    throw new Error('无法连接素材来源 ' + url.hostname + '（' + detail + '），GitHub 官方接口也未取得同一仓库、版本与路径的文件。' + retry, { cause: error })
  }
}
