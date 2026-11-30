import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, copyFile, chmod, mkdtemp, rm, rename } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const macCandidates = [
  { id: 'peekaboo', version: '4.9.8', file: 'peekaboo', output: 'peekaboo',
    url: 'https://github.com/openclaw/Peekaboo/releases/download/v4.9.8/peekaboo-macos-arm64.tar.gz',
    sha256: '5b82b246cd7b257b68d15e136a8234848a8e70a5999cdf5526993fb860685bfe' }
]

const linuxVersion = '0.67.0'
const linuxSourceCommit = '7ee02b7b435102e2d7f9088ac2e5208885a57b7e'
const linuxArchives = {
  x64: { arch: 'x86_64', sha256: '1271252f549111658f1156b854411ca55e981e87a38d037ea2c31e2489552aa8' },
  arm64: { arch: 'arm64', sha256: 'c5b8dffb508a1f14fd95991254597d3eabad1d5d6d3376f13286e46cc9441f37' }
}
const linuxCandidates = Object.fromEntries(Object.entries(linuxArchives).map(([arch, release]) => {
  const archive = `cua-driver-rs-${linuxVersion}-linux-${release.arch}-binary.tar.gz`
  return [arch, {
    id: 'cua-linux', version: linuxVersion, file: 'cua-driver', output: 'cua-driver-linux', archive,
    url: `https://github.com/trycua/cua/releases/download/cua-driver-rs-v${linuxVersion}/${archive}`,
    sha256: release.sha256, platform: 'linux', arch
  }]
}))

const uosArchive = process.env.EWORK_LINUX_CUA_UOS_ARCHIVE
const uosSha256 = process.env.EWORK_LINUX_CUA_UOS_SHA256
if (uosArchive || uosSha256) {
  if (process.platform !== 'linux' || process.arch !== 'x64' || !uosArchive || !/^[a-f0-9]{64}$/.test(uosSha256 ?? '')) {
    throw Error('The UOS Cua Driver requires an archive and its SHA-256 on a Linux x64 build host.')
  }
}
const linuxCandidate = linuxCandidates[process.arch]
const uosCandidate = uosArchive && {
  id: linuxCandidate.id, version: linuxCandidate.version, file: linuxCandidate.file, output: linuxCandidate.output,
  platform: 'linux', arch: 'x64', sourceCommit: linuxSourceCommit, glibc: '2.28', sha256: uosSha256
}
export const candidates = process.platform === 'darwin' ? macCandidates
  : process.platform === 'linux' && linuxCandidate ? [uosCandidate || linuxCandidate] : []

if (candidates.length) {
  if (process.platform === 'darwin' && process.arch !== 'arm64') throw Error('电脑控制目前仅验证 macOS arm64')
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const cacheRoot = process.platform === 'darwin' ? join(homedir(), 'Library/Caches')
    : process.env.XDG_CACHE_HOME || join(homedir(), '.cache')
  const cache = join(cacheRoot, 'ework-computer-candidates')
  const native = join(root, 'build/native')
  await mkdir(cache, { recursive: true }); await mkdir(native, { recursive: true })
  for (const candidate of candidates) {
    const archive = uosArchive || join(cache, candidate.archive ?? `${candidate.id}-${candidate.version}.tgz`)
    let data = await readFile(archive).catch(() => null)
    if (!data || createHash('sha256').update(data).digest('hex') !== candidate.sha256) {
      if (uosArchive) throw Error('UOS Cua Driver archive checksum verification failed.')
      const response = await fetch(candidate.url, { signal: AbortSignal.timeout(600000) })
      if (!response.ok) throw Error(`下载 ${candidate.id}: ${response.status}`)
      data = Buffer.from(await response.arrayBuffer())
      if (createHash('sha256').update(data).digest('hex') !== candidate.sha256) throw Error(`${candidate.id} 校验失败`)
      await writeFile(archive, data)
    }
    const temporary = await mkdtemp(join(tmpdir(), 'ework-candidate-'))
    try {
      const entries = execFileSync('/usr/bin/tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split('\n')
      const entry = entries.find(name => name === candidate.file || name.endsWith('/' + candidate.file))
      if (!entry || entry.startsWith('/') || entry.split('/').includes('..')) throw Error('发行包入口无效')
      execFileSync('/usr/bin/tar', ['-xzf', archive, '-C', temporary, entry])
      // Never rewrite pages of an executable that a local acceptance run may use.
      const staged = join(native, `${candidate.output}.${process.pid}.pending`)
      try {
        await copyFile(join(temporary, entry), staged)
        await chmod(staged, 0o755)
        if (candidate.id === 'cua-linux') {
          const version = execFileSync(staged, ['--version'], { encoding: 'utf8' }).trim()
          if (version !== `cua-driver ${candidate.version}`) throw Error('Linux Cua Driver 版本不匹配')
        }
        await rename(staged, join(native, candidate.output))
      } finally { await rm(staged, { force: true }) }
      console.log(`${candidate.id} ${candidate.version}: checksum verified`)
    } finally { await rm(temporary, { recursive: true, force: true }) }
  }
  if (process.platform === 'linux') {
    await copyFile(join(root, 'docs/licenses/cua-driver-MIT.txt'), join(native, 'cua-driver-linux-MIT.txt'))
  }
  await writeFile(join(native, 'computer-candidates.json'), JSON.stringify(candidates, null, 2) + '\n')
}
