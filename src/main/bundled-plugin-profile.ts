import { createHash } from 'node:crypto'
import {
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { cp, rm, symlink } from 'node:fs/promises'
import path from 'node:path'
import { tryCopyMacProfile } from './macos-profile-copy'
import { copyWindowsProfile, createPrivateWindowsProfileRoot } from './windows-profile-copy'

const RECEIPT_FILENAME = 'bundled-plugin-profile.json'
const CONTENT_FINGERPRINT_FILENAME = 'sherlock-profile-content.sha256'

export interface BundledPluginProfileInstallOptions {
  userDataPath: string
  bundledProfilePath: string
  appVersion: string
  signal?: AbortSignal
  now?: Date
}

export interface WindowsProfilePreparation {
  signal: AbortSignal
  showStartupWindow(): Promise<void>
  installationDirectory?: string
}

export interface BundledPluginProfileInstallResult {
  installed: boolean
  plugins: string[]
  backupDirectory?: string
}

interface ProfileManifest {
  dependencies?: Record<string, string>
  dsh?: {
    profile?: { bundles?: string[] }
    sherlock?: { plugins?: string[]; retiredPlugins?: string[] }
  }
}

interface InstallReceipt {
  version: 1
  appVersion: string
  fingerprint: string
  installedAt: string
  plugins: string[]
  backupDirectory?: string
}

function readJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T
}

function safeTimestamp(date: Date): string {
  return date.toISOString().replaceAll(':', '-').replaceAll('.', '-')
}

function hashProfileTree(hash: ReturnType<typeof createHash>, root: string, relative = ''): void {
  for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  )) {
    const childRelative = path.join(relative, entry.name)
    const childPath = path.join(root, childRelative)
    const stat = lstatSync(childPath)
    hash.update(`${childRelative}\0`)
    if (stat.isSymbolicLink()) {
      hash.update(`link\0${readlinkSync(childPath)}\0`)
    } else if (stat.isDirectory()) {
      hash.update('directory\0')
      hashProfileTree(hash, root, childRelative)
    } else if (stat.isFile()) {
      hash.update('file\0')
      hash.update(readFileSync(childPath))
      hash.update('\0')
    }
  }
}

function profileFingerprint(profilePath: string, appVersion: string): string {
  const hash = createHash('sha256')
  hash.update(`sherlock:${appVersion}\n`)
  for (const name of [
    'package.json',
    'pnpm-lock.yaml',
    'cordis.patch.yml',
    CONTENT_FINGERPRINT_FILENAME
  ]) {
    const filePath = path.join(profilePath, name)
    hash.update(`${name}\0`)
    if (existsSync(filePath)) hash.update(readFileSync(filePath))
    hash.update('\0')
  }
  if (!existsSync(path.join(profilePath, CONTENT_FINGERPRINT_FILENAME))) {
    for (const directory of ['vendor', 'modules']) {
      const root = path.join(profilePath, directory)
      if (!existsSync(root)) continue
      hash.update(`${directory}\0`)
      hashProfileTree(hash, root)
    }
  }
  return hash.digest('hex')
}

// A matching receipt describes the shipped tree, not necessarily what remains
// on disk after a repair or a partial removal. Only inspect direct dependencies
// and their top-level launchers, never walk the whole package at startup.
function hasInstalledModules(source: string, target: string, dependencies: string[]): boolean {
  if (process.platform !== 'win32' && hasRelocatedLaunchers(source, target)) return false
  return dependencies.every(name => {
    const bundled = path.join(source, 'modules', name)
    const installed = path.join(target, 'node_modules', name)
    if (!statSync(installed, { throwIfNoEntry: false })?.isDirectory()) return false
    return ['package.json', 'index.js', 'client.js', 'lib/index.js', 'lib/client.js'].every(file => {
      const expected = statSync(path.join(bundled, file), { throwIfNoEntry: false })
      if (!expected?.isFile()) return true
      const actual = statSync(path.join(installed, file), { throwIfNoEntry: false })
      return actual?.isFile() && (expected.size === 0 || actual.size > 0)
    })
  })
}

// Earlier Node copies rewrote relative .bin launchers into absolute paths
// inside the app. If the app moves, those point to an obsolete installation.
// Only recognize that exact layout, never a custom launcher or local override.
function hasRelocatedLaunchers(source: string, target: string): boolean {
  const bundled = path.join(source, 'modules', '.bin')
  const installed = path.join(target, 'node_modules', '.bin')
  if (!lstatSync(bundled, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(installed, { throwIfNoEntry: false })?.isDirectory()) return false
  return readdirSync(bundled, { withFileTypes: true }).some(entry => {
    if (!entry.isSymbolicLink()) return false
    const launcher = path.join(installed, entry.name)
    if (!lstatSync(launcher, { throwIfNoEntry: false })?.isSymbolicLink()) return false
    const destination = readlinkSync(launcher)
    if (!path.isAbsolute(destination)) return false
    const expected = path.resolve(bundled, readlinkSync(path.join(bundled, entry.name)))
    const suffix = path.join(path.sep, path.basename(source), path.relative(source, expected))
    if (destination === expected || !destination.endsWith(suffix)) return false
    // A symlink in the path to the app can give the same file two names.
    // Only follow a legacy link after recognizing a shipped launcher.
    const previous = statSync(launcher, { throwIfNoEntry: false })
    if (!previous) return true
    const current = statSync(expected, { throwIfNoEntry: false })
    return !current || previous.dev !== current.dev || previous.ino !== current.ino
  })
}

// Recovery and local installs may deliberately remove a bundled dependency.
// Never replace their edited configuration just to repair a matching release.
function hasLocalProfileChanges(source: string, target: string): boolean {
  return ['package.json', 'pnpm-lock.yaml', 'cordis.patch.yml'].some(name => {
    const file = path.join(target, name)
    const bundled = path.join(source, name)
    if (!existsSync(file)) return false
    return !existsSync(bundled) || !readFileSync(file).equals(readFileSync(bundled))
  })
}

function currentReceipt(receiptPath: string): InstallReceipt | undefined {
  if (!existsSync(receiptPath)) return undefined
  try {
    const receipt = readJson<InstallReceipt>(receiptPath)
    return receipt.version === 1 ? receipt : undefined
  } catch {
    return undefined
  }
}

function writeProfileReceipt(destination: string, receipt: InstallReceipt): void {
  writeFileSync(destination, `${JSON.stringify(receipt, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
}

export function bundledPluginProfileVersion(userDataPath: string): string | undefined {
  const appVersion = currentReceipt(path.join(userDataPath, 'harness', RECEIPT_FILENAME))?.appVersion
  return typeof appVersion === 'string' ? appVersion : undefined
}

function retiredPluginPath(customPluginsPath: string, packageName: string): string {
  if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/iu.test(packageName)) {
    throw new Error(`Invalid retired EWork Odyssey plugin name: ${packageName}`)
  }
  const candidate = path.resolve(customPluginsPath, ...packageName.split('/'))
  const relative = path.relative(customPluginsPath, candidate)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Retired EWork Odyssey plugin escapes the custom plugin directory: ${packageName}`)
  }
  return candidate
}

function removeRetiredCustomPlugins(harnessPath: string, retiredPlugins: string[]): void {
  const customPluginsPath = path.join(harnessPath, 'custom-plugins')
  for (const packageName of retiredPlugins) {
    const pluginPath = retiredPluginPath(customPluginsPath, packageName)
    rmSync(pluginPath, { recursive: true, force: true })

    if (packageName.startsWith('@')) {
      const scopePath = path.dirname(pluginPath)
      if (existsSync(scopePath) && readdirSync(scopePath).length === 0) {
        rmSync(scopePath, { recursive: true, force: true })
      }
    }
  }
}

async function stageWindowsProfile(
  source: string,
  stageRoot: string,
  stagedProfile: string,
  profilesPath: string,
  { signal, installationDirectory, showStartupWindow }: WindowsProfilePreparation
): Promise<string | undefined> {
  await showStartupWindow()
  try {
    await copyWindowsProfile(source, stagedProfile, signal)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOSPC') throw error
    await rm(stagedProfile, { recursive: true, force: true, maxRetries: 3 })
    let alternateRoot: string | undefined
    try {
      if (installationDirectory) {
        alternateRoot = await createPrivateWindowsProfileRoot(installationDirectory, stageRoot, signal)
      }
      if (alternateRoot) {
        const alternateProfile = path.join(alternateRoot, 'web')
        await copyWindowsProfile(source, alternateProfile, signal)
        signal.throwIfAborted()
        // Node searches from a module's real path. Keep the same parent-level
        // dependency fallback that Harness maintains beside profiles/web.
        const sharedModules = path.join(profilesPath, 'node_modules')
        mkdirSync(sharedModules, { recursive: true })
        await symlink(sharedModules, path.join(alternateRoot, 'node_modules'), 'junction')
        await symlink(alternateProfile, stagedProfile, 'junction')
        return alternateRoot
      }
    } catch (fallbackError) {
      if (alternateRoot) await rm(alternateRoot, { recursive: true, force: true, maxRetries: 3 })
      signal.throwIfAborted()
      console.warn('[desktop] Unable to prepare the Windows plugin profile on the installation volume.', fallbackError)
    }
    throw new Error('用户数据盘空间不足，安装盘也无法准备内置插件。请释放磁盘空间后重新打开 EWork Odyssey。', { cause: error })
  }
}

/**
 * Install the product-owned plugin profile before Harness starts.
 *
 * Only the profile directory is replaced. Credentials, model settings,
 * workspaces, sessions, and every other Harness path remain user-owned.
 * An older profile is renamed into a timestamped backup before the packaged
 * profile is made live so a failed copy can always be rolled back.
 */
export async function installBundledPluginProfile(
  options: BundledPluginProfileInstallOptions,
  windowsPreparation?: WindowsProfilePreparation
): Promise<BundledPluginProfileInstallResult> {
  const bundledManifestPath = path.join(options.bundledProfilePath, 'package.json')
  if (!existsSync(bundledManifestPath)) return { installed: false, plugins: [] }

  const manifest = readJson<ProfileManifest>(bundledManifestPath)
  const dependencies = Object.keys(manifest.dependencies ?? {})
  const plugins = manifest.dsh?.sherlock?.plugins ?? dependencies
  const retiredPlugins = manifest.dsh?.sherlock?.retiredPlugins ?? []
  const bundles = manifest.dsh?.profile?.bundles
  if (!Array.isArray(bundles) || !bundles.includes('dsh-file-drop')) {
    throw new Error('The packaged EWork Odyssey plugin profile is missing its attachment bundle.')
  }
  if (plugins.some((packageName) => retiredPlugins.includes(packageName))) {
    throw new Error('The packaged EWork Odyssey plugin profile includes a retired plugin.')
  }

  const harnessPath = path.join(options.userDataPath, 'harness')
  removeRetiredCustomPlugins(harnessPath, retiredPlugins)
  const profilesPath = path.join(harnessPath, 'profiles')
  const targetProfilePath = path.join(profilesPath, 'web')
  const receiptPath = path.join(harnessPath, RECEIPT_FILENAME)
  const fingerprint = profileFingerprint(options.bundledProfilePath, options.appVersion)
  const receipt = currentReceipt(receiptPath)
  // Older receipts salt the content fingerprint with their app version.
  // Only probe installed files if the shipped profile is actually unchanged.
  if (
    receipt &&
    typeof receipt.appVersion === 'string' &&
    existsSync(path.join(targetProfilePath, 'package.json')) &&
    receipt.fingerprint === (receipt.appVersion === options.appVersion
      ? fingerprint
      : profileFingerprint(options.bundledProfilePath, receipt.appVersion)) &&
    (hasInstalledModules(options.bundledProfilePath, targetProfilePath, dependencies) ||
      hasLocalProfileChanges(options.bundledProfilePath, targetProfilePath))
  ) {
    if (receipt.appVersion !== options.appVersion) {
      windowsPreparation?.signal.throwIfAborted()
      options.signal?.throwIfAborted()
      const directory = mkdtempSync(path.join(harnessPath, '.bundled-plugin-profile-receipt-'))
      const draft = path.join(directory, RECEIPT_FILENAME)
      try {
        writeProfileReceipt(draft, { ...receipt, appVersion: options.appVersion, fingerprint })
        renameSync(draft, receiptPath)
      } finally {
        await rm(directory, { recursive: true, force: true, maxRetries: 3 })
      }
    }
    return { installed: false, plugins }
  }

  mkdirSync(harnessPath, { recursive: true })
  mkdirSync(profilesPath, { recursive: true })
  const stageRoot = mkdtempSync(path.join(harnessPath, '.bundled-plugin-profile-stage-'))
  const stagedProfilePath = path.join(stageRoot, 'web')
  const backupRoot = path.join(harnessPath, 'profile-sync-backups')
  let backupDirectory: string | undefined
  let alternateRoot: string | undefined
  let oldProfileMoved = false
  let newProfileInstalled = false

  try {
    if (windowsPreparation) {
      const { signal } = windowsPreparation
      alternateRoot = await stageWindowsProfile(options.bundledProfilePath, stageRoot, stagedProfilePath, profilesPath, windowsPreparation)
      // Cancellation may arrive while the final file is being copied. The
      // live profile and its receipt are committed together on the main thread.
      signal.throwIfAborted()
    } else {
      const copied = process.platform === 'darwin' &&
        await tryCopyMacProfile(options.bundledProfilePath, stagedProfilePath, options.signal)
      if (!copied) {
        await cp(options.bundledProfilePath, stagedProfilePath, {
          recursive: true,
          preserveTimestamps: true,
          verbatimSymlinks: true,
          mode: constants.COPYFILE_FICLONE,
          filter: () => {
            options.signal?.throwIfAborted()
            return true
          }
        })
      }
      options.signal?.throwIfAborted()
    }
    const packagedModulesPath = path.join(stagedProfilePath, 'modules')
    const installedModulesPath = path.join(stagedProfilePath, 'node_modules')
    if (!existsSync(packagedModulesPath) || existsSync(installedModulesPath)) {
      throw new Error('The packaged EWork Odyssey plugin profile is missing its offline modules.')
    }
    renameSync(packagedModulesPath, installedModulesPath)

    if (existsSync(targetProfilePath)) {
      mkdirSync(backupRoot, { recursive: true })
      const backupContainer = mkdtempSync(
        path.join(backupRoot, `${safeTimestamp(options.now ?? new Date())}-bundled-`)
      )
      backupDirectory = path.join(backupContainer, 'web')
      renameSync(targetProfilePath, backupDirectory)
      oldProfileMoved = true
    }

    renameSync(stagedProfilePath, targetProfilePath)
    newProfileInstalled = true

    const nextReceipt: InstallReceipt = {
      version: 1,
      appVersion: options.appVersion,
      fingerprint,
      installedAt: (options.now ?? new Date()).toISOString(),
      plugins,
      ...(backupDirectory ? { backupDirectory } : {})
    }
    const receiptDestination = path.join(stageRoot, RECEIPT_FILENAME)
    writeProfileReceipt(receiptDestination, nextReceipt)
    renameSync(receiptDestination, receiptPath)
    return { installed: true, plugins, ...(backupDirectory ? { backupDirectory } : {}) }
  } catch (error) {
    if (newProfileInstalled) {
      renameSync(targetProfilePath, stagedProfilePath)
    }
    if (oldProfileMoved && backupDirectory && existsSync(backupDirectory)) {
      renameSync(backupDirectory, targetProfilePath)
    }
    if (alternateRoot) await rm(alternateRoot, { recursive: true, force: true, maxRetries: 3 })
    throw error
  } finally {
    await rm(stageRoot, { recursive: true, force: true, maxRetries: 3 })
  }
}
