import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  listRegisteredWorktrees,
  isAncestor,
  readRepositoryStatus,
  resolveRepositoryContext,
  runGit
} from './lib/sherlock-git-state.mjs'
import { readActiveBatchLease } from './lib/sherlock-active-batch.mjs'

function localBranches(repository) {
  const output = runGit(repository, [
    'for-each-ref',
    '--format=%(refname:short)',
    'refs/heads'
  ]).stdout.trim()
  return output ? output.split(/\r?\n/).filter(Boolean) : []
}

function explicitlyCancelledIntegrationBranches(repository) {
  const context = resolveRepositoryContext(repository)
  const historyRoot = path.join(context.commonDirectory, 'sherlock-integration', 'history')
  const cancelled = new Set()
  if (!existsSync(historyRoot)) return cancelled

  for (const entry of readdirSync(historyRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const match = /^(\d{8}-\d{2})-cancelled-/.exec(entry.name)
    if (!match) continue
    const batchId = match[1]
    const leaseFile = path.join(historyRoot, entry.name, 'lease.json')
    if (!existsSync(leaseFile)) continue

    try {
      const lease = JSON.parse(readFileSync(leaseFile, 'utf8'))
      const branch = `codex/integration/${batchId}`
      if (
        lease?.schemaVersion === 1 &&
        lease?.batchId === batchId &&
        lease?.branch === branch &&
        lease?.currentTip === runGit(repository, ['rev-parse', `refs/heads/${branch}`], { allowFailure: true }).stdout.trim()
      ) {
        cancelled.add(branch)
      }
    } catch {
      // Invalid or stale archives must not weaken the formal source gate.
    }
  }
  return cancelled
}

function readVersion(repository) {
  const packageJson = JSON.parse(readFileSync(path.join(repository, 'package.json'), 'utf8'))
  if (typeof packageJson.version !== 'string') {
    throw new Error('package.json 缺少有效的 version。')
  }
  if (!/^\d+\.\d+\.\d+$/.test(packageJson.version)) {
    throw new Error(`package.json 版本号不是标准三段式 SemVer：${packageJson.version}`)
  }
  return packageJson.version
}

function explicitlyParkedExperimentBranches(repository) {
  const manifestPath = path.join(repository, 'config', 'sherlock-parked-experiments.json')
  if (!existsSync(manifestPath)) return new Set()
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.branches)) {
    throw new Error('实验暂存清单格式无效。')
  }
  const parked = new Set()
  for (const entry of manifest.branches) {
    if (!/^codex\/(?:feat|fix)\/.+/.test(entry?.branch ?? '') || !/^[a-f0-9]{40}$/.test(entry.tip ?? '')) {
      throw new Error('实验暂存清单缺少有效分支或提交。')
    }
    const tip = runGit(repository, ['rev-parse', `refs/heads/${entry.branch}`], { allowFailure: true }).stdout.trim()
    if (tip !== entry.tip) {
      throw new Error(`暂存实验分支已变化，须重新确认取舍：${entry.branch}`)
    }
    if (isAncestor(repository, entry.tip, 'main')) {
      throw new Error(`main 已包含明确排除的实验提交：${entry.branch}`)
    }
    parked.add(entry.branch)
  }
  return parked
}

function verifyMajorTag(repository, version, head) {
  const [major, minor, patchVersion] = version.split('.').map(Number)
  if (major < 1 || minor !== 0 || patchVersion !== 0) return []

  const tag = `V${version}`
  try {
    const tagType = runGit(repository, ['cat-file', '-t', `refs/tags/${tag}`]).stdout.trim()
    const taggedCommit = runGit(repository, ['rev-list', '-n', '1', tag]).stdout.trim()
    if (tagType !== 'tag') {
      return [`大版本 ${version} 必须使用注释标签 ${tag}，不能使用轻量标签。`]
    }
    if (taggedCommit !== head) {
      return [`大版本标签 ${tag} 必须指向当前正式构建提交 ${head}。`]
    }
    return []
  } catch {
    return [`大版本 ${version} 必须先在当前提交创建本地注释标签 ${tag}。`]
  }
}

export function verifyFormalGitState(repository) {
  const context = resolveRepositoryContext(repository)
  const errors = []
  const branch = context.branch ?? ''
  const { trackedChanges, untrackedSources } = readRepositoryStatus(context.worktreeRoot)
  const version = readVersion(context.worktreeRoot)

  if (branch !== 'main') {
    errors.push(`正式构建必须从 main 分支执行，当前分支是 ${branch || '(detached HEAD)'}。`)
  }
  if (trackedChanges.length > 0) {
    errors.push('存在尚未提交的代码改动；请先用中文说明提交后再构建正式版。')
  }
  if (untrackedSources.length > 0) {
    errors.push(`存在未纳入 Git 的源码文件：${untrackedSources.join('、')}`)
  }
  if (readActiveBatchLease(context.worktreeRoot)) {
    errors.push('存在活动集成租约；请先完成晋升或显式取消后再构建正式版。')
  }

  const currentWorktree = realpathSync(context.worktreeRoot)
  for (const worktree of listRegisteredWorktrees(context.worktreeRoot)) {
    if (!existsSync(worktree.path) || realpathSync(worktree.path) === currentWorktree) continue
    const status = readRepositoryStatus(worktree.path)
    if (status.trackedChanges.length > 0 || status.untrackedSources.length > 0) {
      errors.push(
        `另一个 worktree 存在尚未提交的改动：${worktree.branch ?? '(detached HEAD)'}（${worktree.path}）`
      )
    }
  }

  const cancelledIntegrationBranches = explicitlyCancelledIntegrationBranches(context.worktreeRoot)
  const parkedExperimentBranches = explicitlyParkedExperimentBranches(context.worktreeRoot)
  const unmergedBranches = localBranches(context.worktreeRoot)
    .filter((candidate) =>
      candidate !== 'main' &&
      !candidate.startsWith('archive/') &&
      !parkedExperimentBranches.has(candidate) &&
      !cancelledIntegrationBranches.has(candidate)
    )
    .map((candidate) => ({
      name: candidate,
      ahead: Number(
        runGit(context.worktreeRoot, ['rev-list', '--count', `main..${candidate}`]).stdout.trim()
      )
    }))
    .filter((candidate) => candidate.ahead > 0)
  if (unmergedBranches.length > 0) {
    errors.push(
      `以下本地分支仍有提交尚未合并到 main：${unmergedBranches
        .map((candidate) => `${candidate.name}（${candidate.ahead} 个提交）`)
        .join('、')}`
    )
  }

  errors.push(...verifyMajorTag(context.worktreeRoot, version, context.head))
  if (errors.length > 0) throw new Error(errors.join('\n'))

  return { branch, head: context.head, version }
}

function readOption(name) {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${name} 缺少路径参数。`)
  return value
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const result = verifyFormalGitState(readOption('--repo') ?? process.cwd())
    console.log(
      `正式构建源码检查通过：${result.branch} ${result.head.slice(0, 12)}，版本 ${result.version}`
    )
  } catch (error) {
    console.error(`正式构建源码检查失败：\n${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  }
}
