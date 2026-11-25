// Explicit repository URLs in the user's request authorize read-only GitHub API
// access. No archives are installed and no repository code runs in the host.
export function appFactoryRepositories(text) {
  return [...new Set([...text.matchAll(/https:\/\/github\.com\/([a-z0-9-]{1,39})\/([\w.-]{1,100})/gi)]
    .map(match => match[1] + '/' + match[2].replace(/(?:\.git)?[.]+$|\.git$/i, ''))
    .filter(slug => !slug.split('/').some(part => !part || part === '.' || part === '..')))].slice(0,8)
}

export async function fetchAppRepositoryEntry({repository, path = '', revision}, allowed, signal, request = fetch) {
  if (!allowed.includes(repository) || typeof path !== 'string' || path.length > 480 ||
      path && path.split('/').some(part => !part || part === '.' || part === '..' || /[\\\x00-\x1f]/u.test(part))) throw Error('请使用本轮提供的 GitHub 仓库和有效文件路径。')
  const url = 'https://api.github.com/repos/' + repository + '/contents' + (path ? '/' + path.split('/').map(encodeURIComponent).join('/') : '') + (revision ? '?ref=' + encodeURIComponent(revision) : '')
  const response = await request(url, {redirect:'error', signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
    headers:{accept:'application/vnd.github+json','user-agent':'EWork-Odyssey-App-Factory'}})
  if (!response.ok) { await response.body?.cancel(); throw Error('GitHub 项目读取失败（HTTP ' + response.status + '）。') }
  let bytes = 0
  const chunks = []
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 360000) throw Error('该目录或文件过大，请选择较小的源文件。')
    chunks.push(Buffer.from(chunk))
  }
  const item = JSON.parse(Buffer.concat(chunks).toString())
  return item
}

export async function readAppRepository(args, allowed, signal, request) {
  const {repository, path = ''} = args
  const item = await fetchAppRepositoryEntry(args, allowed, signal, request)
  if (Array.isArray(item)) return {repository,path,entries:item.slice(0,200).map(entry => ({type:entry.type,path:entry.path})),truncated:item.length>200}
  if (item.type !== 'file' || item.encoding !== 'base64' || item.size > 160000) throw Error('请选择较小的文本文件。')
  const content = Buffer.from(item.content, 'base64')
  if (content.includes(0)) throw Error('请选择文本文件。')
  return {repository,path,text:content.toString('utf8').slice(0,32000),truncated:content.toString('utf8').length>32000}
}
