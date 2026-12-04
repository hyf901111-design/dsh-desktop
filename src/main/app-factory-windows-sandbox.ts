import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, copyFile, mkdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'

const grants = new Map<string, Promise<void>>()

export function factoryWindowsSandboxPath() {
  const helper = process.resourcesPath && !process.defaultApp
    ? join(process.resourcesPath, 'native', 'app-factory-sandbox.exe')
    : join(process.cwd(), 'build', 'native', 'app-factory-sandbox.exe')
  if (process.arch !== 'x64' || !existsSync(helper)) throw Error('此客户端缺少 Windows x64 应用工坊隔离组件。')
  return helper
}

export class FactoryWindowsSandbox {
  readonly identity = 'EWork.Factory.' + randomBytes(16).toString('hex')
  private readonly roots = new Set<string>()

  constructor(private helper: string) {}

  private directoryAccess(command: 'grant' | 'revoke', path: string, mode: 'read' | 'write') {
    const key = path.toLowerCase()
    const previous = grants.get(key) ?? Promise.resolve()
    const update = previous.catch(() => {}).then(() => new Promise<void>((resolve, reject) => {
      const child = spawn(this.helper, [command, this.identity, mode, path], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
      let error = ''
      child.stderr.on('data', chunk => { error = (error + chunk.toString()).slice(-1024) })
      child.once('error', reject)
      child.once('close', code => code === 0 ? resolve() : reject(Error('配置 Windows 应用工坊隔离目录失败。' + error.trim())))
    }))
    grants.set(key, update)
    const release = () => { if (grants.get(key) === update) grants.delete(key) }
    void update.then(release, release)
    return update
  }

  async grant(path: string, mode: 'read' | 'write') {
    await this.directoryAccess('grant', path, mode)
    this.roots.add(path)
  }

  revoke(path: string) {
    return this.directoryAccess('revoke', path, 'read')
  }

  run(cwd: string, node: string, args: string[], env: Record<string, string>, options: { online?: boolean; pipe?: string } = {}) {
    const prefix = 'EWORK_FACTORY_CHILD_'
    const launcherEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith(prefix)))
    const childEnv = Object.fromEntries(Object.entries({
      ...env, PATH: dirname(node),
      NODE_OPTIONS: '--preserve-symlinks --preserve-symlinks-main --require="' + join(dirname(node),'factory-paths.cjs').replace(/\\/g,'/') + '"',
      NODE_DISABLE_COMPILE_CACHE: '1', EWORK_FACTORY_ACCESS_ROOTS: JSON.stringify([...this.roots]),
      SystemRoot: process.env.SystemRoot ?? 'C:\\Windows',
      WINDIR: process.env.WINDIR ?? process.env.SystemRoot ?? 'C:\\Windows'
    }).map(([key, value]) => [prefix + key, value]))
    return spawn(this.helper, [
      'run', this.identity, options.online ? 'install' : 'offline', String(process.pid), options.pipe ?? '-', cwd, node, ...args
    ], { env: { ...launcherEnv, ...childEnv }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  }
}

export async function stageFactoryWindowsTools(root: string, node: string, cli?: string) {
  await mkdir(root)
  const stagedNode = join(root, 'node.exe')
  await Promise.all([copyFile(node, stagedNode), writeFile(join(root, 'factory-paths.cjs'), String.raw`
const fs = require('node:fs')
const path = require('node:path')
const {fileURLToPath} = require('node:url')
const roots = JSON.parse(process.env.EWORK_FACTORY_ACCESS_ROOTS)
const original = fs.realpath.native
const originalSync = fs.realpathSync.native

// Win32 canonicalization needs access to ancestors outside the AppContainer.
// For an explicitly granted directory, verify each component is a plain entry.
function resolveAllowed(file, options, error) {
  if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error
  const full = path.resolve(file instanceof URL ? fileURLToPath(file) : Buffer.isBuffer(file) ? file.toString() : file)
  for (const root of roots) {
    const relative = path.relative(root, full)
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) continue
    let current = root
    if (fs.lstatSync(current).isSymbolicLink()) throw error
    for (const component of relative ? relative.split(path.sep) : []) {
      current = path.join(current, component)
      if (fs.lstatSync(current).isSymbolicLink()) throw error
    }
    const encoding = typeof options === 'string' ? options : options?.encoding
    return encoding === 'buffer' ? Buffer.from(current) : current
  }
  throw error
}

function realpathSync(file, options) {
  try { return originalSync(file, options) } catch (error) { return resolveAllowed(file, options, error) }
}
function realpath(file, options, callback) {
  if (typeof options === 'function') { callback = options; options = undefined }
  original(file, options, (error, result) => {
    if (!error) { callback(null, result); return }
    try { result = resolveAllowed(file, options, error) } catch (fallback) { callback(fallback); return }
    callback(null, result)
  })
}
fs.realpathSync = Object.assign(realpathSync, {native: realpathSync})
fs.realpath = Object.assign(realpath, {native: realpath})
const originalPromise = fs.promises.realpath
fs.promises.realpath = async (file, options) => {
  try { return await originalPromise(file, options) } catch (error) { return resolveAllowed(file, options, error) }
}
require('node:module').syncBuiltinESMExports()
`)])

  if (!cli) return { node: stagedNode }
  const cliDir = dirname(dirname(cli))
  const stagedCliDir = join(root, basename(cliDir))
  await cp(cliDir, stagedCliDir, { recursive: true, dereference: true })
  return { node: stagedNode, cli: join(stagedCliDir, relative(cliDir, cli)) }
}

export function stopFactoryWindowsProcess(child: ChildProcessWithoutNullStreams) {
  // The launcher stops the Job and removes its profile on stdin EOF. A stuck
  // launcher still loses its non-inheritable Job handle when terminated.
  if (child.exitCode !== null || child.signalCode !== null || !child.pid || child.stdin.destroyed || child.stdin.writableEnded) return
  child.stdin.end()
  const force = setTimeout(() => child.kill(), 12000)
  force.unref()
  child.once('close', () => clearTimeout(force))
}
