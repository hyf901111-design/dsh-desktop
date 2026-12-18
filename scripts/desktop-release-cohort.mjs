import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readPreviewUpdateConfig } from './lib/windows-preview-update.mjs'
import { createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parse, stringify } from 'yaml'
import { WINDOWS_PREVIEW_INSTALLER } from './desktop-release-channels.mjs'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const buildReceiptPrefix = 'desktop-build-'
const windowsInstaller = 'sherlock-windows-x64-setup.exe'

const targets = {
  'macos-arm64': {
    platform: 'darwin', arch: 'arm64', directory: 'dist-release',
    payloads: [
      'sherlock-mac-arm64.zip', 'sherlock-mac-arm64.zip.blockmap',
      'sherlock-mac-arm64-legacy.zip', 'sherlock-mac-arm64-legacy.zip.blockmap',
      'sherlock-mac-arm64.dmg'
    ],
    feeds: {
      'latest-mac.yml': ['sherlock-mac-arm64-legacy.zip'],
      'latest-mac-notarized.yml': ['sherlock-mac-arm64.zip', 'sherlock-mac-arm64.dmg']
    }
  },
  'windows-x64': {
    platform: 'win32', arch: 'x64', directory: 'dist', command: 'package:win',
    payloads: [windowsInstaller, windowsInstaller + '.blockmap'],
    feeds: { 'latest.yml': [windowsInstaller] }
  },
  'windows-x64-preview': {
    platform: 'win32', arch: 'x64', directory: 'dist-dev', command: 'package:dev:win',
    payloads: [WINDOWS_PREVIEW_INSTALLER], feeds: {}
  },
  'linux-x64': linuxTarget('x64'),
  'linux-arm64': linuxTarget('arm64')
}

function linuxTarget(arch) {
  const name = `sherlock-linux-${arch}`
  const feed = arch === 'x64' ? 'latest-linux.yml' : 'latest-linux-arm64.yml'
  return {
    platform: 'linux', arch, directory: 'dist-linux', command: `package:linux:${arch}`,
    payloads: [name + '.AppImage', name + '.deb'],
    feeds: { [feed]: [name + '.AppImage'] }
  }
}

function receiptFilename(target) {
  return buildReceiptPrefix + target + '.json'
}

export function isDesktopBuildReceipt(name) {
  return name.startsWith(buildReceiptPrefix) && name.endsWith('.json')
}

function git(...args) {
  return execFileSync('git', args, { cwd: projectRoot, encoding: 'utf8' }).trim()
}

export async function requireDesktopReleaseSource(version, commit) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('A desktop release requires a stable version.')
  if (git('rev-parse', 'HEAD') !== commit || git('status', '--porcelain', '--untracked-files=no')) {
    throw new Error('The desktop release must use a clean checkout at its source commit.')
  }
  const packageJson = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'))
  if (packageJson.version !== version) throw new Error('The desktop release version must match the source commit package version.')
  for (const target of ['windows-x64', 'linux-x64', 'linux-arm64']) {
    if (!packageJson.scripts?.[targets[target].command]) {
      throw new Error(`Integrate the ${target} packaging source (${targets[target].command}) before a desktop release.`)
    }
  }
}

export async function releaseFileDigest(filename) {
  const info = await lstat(filename)
  if (!info.isFile() || info.size < 1) throw new Error(`Expected a nonempty regular release file: ${filename}`)
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(filename)) hash.update(chunk)
  return { size: info.size, sha512: hash.digest('base64') }
}

function filenames(target) {
  return [...target.payloads, ...Object.keys(target.feeds)]
}

async function checkFeeds(directory, version, target, digests) {
  for (const [name, expected] of Object.entries(target.feeds)) {
    const feed = parse(await readFile(path.join(directory, name), 'utf8'))
    if (feed?.version !== version || !Array.isArray(feed.files)) throw new Error(`Wrong version or files in ${name}.`)
    const listed = new Set()
    for (const file of feed.files) {
      const artifact = file && digests[file.url]
      if (!artifact || !expected.includes(file.url) || listed.has(file.url) ||
          artifact.sha512 !== file.sha512 || artifact.size !== file.size) {
        throw new Error(`Unexpected or mismatched update payload in ${name}: ${file?.url}.`)
      }
      if (file.url.endsWith('.AppImage') && (!Number.isSafeInteger(file.blockMapSize) || file.blockMapSize <= 0 || file.blockMapSize + 4 >= file.size)) {
        throw new Error(`Missing or invalid embedded AppImage blockmap in ${name}.`)
      }
      listed.add(file.url)
    }
    if (listed.size !== expected.length || feed.path !== expected[0] || feed.sha512 !== digests[feed.path].sha512) {
      throw new Error(`Incomplete update payloads in ${name}.`)
    }
  }
}

export async function verifyDesktopReleaseCohort({ assetDirectory, version, sourceCommit, acceptanceFile, windowsPreview = false }) {
  if (typeof sourceCommit !== 'string' || !/^[a-f0-9]{40}$/.test(sourceCommit)) throw new Error('--source-commit must be a full Git SHA.')
  const dir = path.resolve(assetDirectory)
  const entries = await readdir(dir, { withFileTypes: true })
  const required = ['macos-arm64', windowsPreview ? 'windows-x64-preview' : 'windows-x64', 'linux-x64']
  if (entries.some(entry => /(?:linux-arm64\.|latest-linux-arm64\.yml)/.test(entry.name) || entry.name === receiptFilename('linux-arm64'))) {
    required.push('linux-arm64')
  }
  const acceptance = acceptanceFile && JSON.parse(await readFile(acceptanceFile, 'utf8'))
  if (acceptanceFile && (acceptance?.schemaVersion !== 1 || acceptance.version !== version ||
      acceptance.commit !== sourceCommit || Object.keys(acceptance.targets ?? {}).length !== required.length)) {
    throw new Error('Desktop installation acceptance must cover the exact release version, source commit and targets.')
  }
  const accepted = new Set()
  for (const name of required) {
    const target = targets[name]
    const receiptName = receiptFilename(name)
    const receiptFile = path.join(dir, receiptName)
    if (!(await lstat(receiptFile)).isFile()) throw new Error(`Expected a regular build receipt: ${receiptName}.`)
    const receiptBytes = await readFile(receiptFile)
    const receipt = JSON.parse(receiptBytes)
    if (receipt.schemaVersion !== 1 || receipt.target !== name || receipt.version !== version || receipt.commit !== sourceCommit) {
      throw new Error(`${receiptName} does not match release version ${version} and source commit ${sourceCommit}.`)
    }
    if (acceptanceFile) {
      const result = acceptance.targets[name]
      const receiptHash = createHash('sha512').update(receiptBytes).digest('hex')
      if (result?.outcome !== 'passed' || result.buildReceiptSha512 !== receiptHash ||
          typeof result.evidence !== 'string' || !result.evidence.trim()) {
        throw new Error(`Missing passed installation acceptance for the exact build of ${name}.`)
      }
    }
    if (name === 'windows-x64' && (
      typeof receipt.publisher !== 'string' || !receipt.publisher.trim() || !/^[a-f0-9]{40}$/i.test(receipt.signerThumbprint)
    )) throw new Error('The Windows build receipt must have a trusted Authenticode publisher and certificate thumbprint.')
    if (name === 'windows-x64-preview' && (receipt.channel !== 'development' || receipt.signatureStatus !== 'NotSigned')) {
      throw new Error('The manual Windows preview requires a separate development installer and verified unsigned binaries.')
    }
    const artifactNames = filenames(target)
    if (name === 'windows-x64-preview' && receipt.previewUpdatePublicKey !== undefined) {
      readPreviewUpdateConfig({ publicKey: receipt.previewUpdatePublicKey })
      artifactNames.push(WINDOWS_PREVIEW_INSTALLER + '.blockmap')
    }
    if (!receipt.artifacts || Object.keys(receipt.artifacts).length !== artifactNames.length) {
      throw new Error(`Incomplete artifact inventory in ${receiptName}.`)
    }
    for (const filename of artifactNames) {
      const declared = receipt.artifacts[filename]
      const actual = await releaseFileDigest(path.join(dir, filename))
      if (declared?.sha512 !== actual.sha512 || declared?.size !== actual.size) {
        throw new Error(`${receiptName} does not match the bytes of ${filename}.`)
      }
      accepted.add(filename)
    }
    await checkFeeds(dir, version, target, receipt.artifacts)
    accepted.add(receiptName)
  }
  for (const entry of entries) {
    if (!entry.isDirectory() && !accepted.has(entry.name)) throw new Error(`Unexpected release asset: ${entry.name}.`)
  }
}

async function verifyWindowsInstaller(directory) {
  const publisher = process.env.SHERLOCK_WINDOWS_UPDATE_PUBLISHER?.trim()
  if (!publisher) throw new Error('Set SHERLOCK_WINDOWS_UPDATE_PUBLISHER to the official Authenticode publisher.')
  const config = parse(await readFile(path.join(directory, 'win-unpacked/resources/app-update.yml'), 'utf8'))
  const publishers = [config?.publisherName].flat()
  if (publishers.length !== 1 || publishers[0] !== publisher) {
    throw new Error('The bundled Windows updater must pin the official Authenticode publisher.')
  }
  const { build } = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'))
  const executable = path.join('win-unpacked', (build.win.executableName ?? build.productName) + '.exe')
  const expectedThumbprint = process.env.SHERLOCK_WINDOWS_SIGN_CERT_SHA1?.trim().toUpperCase()
  const [signature, appSignature] = [windowsInstaller, executable].map(artifact => {
    const signature = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', [
      '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
      '$sig = Get-AuthenticodeSignature -LiteralPath $env:SHERLOCK_RELEASE_ARTIFACT',
      '$cert = $sig.SignerCertificate',
      'if ($sig.Status -ne "Valid" -or !$cert -or $cert.Subject -eq $cert.Issuer -or !$sig.TimeStamperCertificate) { throw "Expected a trusted, timestamped Authenticode signature: $env:SHERLOCK_RELEASE_ARTIFACT ($($sig.Status))" }',
      '@{ subject = $cert.Subject; commonName = $cert.GetNameInfo("SimpleName", $false); signerThumbprint = $cert.Thumbprint } | ConvertTo-Json -Compress'
    ].join('\n')], {
      encoding: 'utf8',
      env: { ...process.env, SHERLOCK_RELEASE_ARTIFACT: path.join(directory, artifact) }
    }))
    if (![signature.subject, signature.commonName].includes(publisher) ||
        (expectedThumbprint && signature.signerThumbprint !== expectedThumbprint)) {
      throw new Error(`The Authenticode signer does not match the configured identity: ${artifact}.`)
    }
    return signature
  })
  if (signature.signerThumbprint !== appSignature.signerThumbprint) {
    throw new Error('The Windows installer and bundled app must share the same signing certificate.')
  }
  return { publisher, signerThumbprint: signature.signerThumbprint }
}

async function verifyWindowsPreview(directory) {
  const { productName, win } = createRequire(import.meta.url)('../electron-builder.dev.cjs')
  const executable = path.join('win-unpacked', (win.executableName ?? productName) + '.exe')
  for (const artifact of [WINDOWS_PREVIEW_INSTALLER, executable]) {
    const status = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '(Get-AuthenticodeSignature -LiteralPath $env:SHERLOCK_RELEASE_ARTIFACT).Status.ToString()'
    ], { encoding: 'utf8', env: { ...process.env, SHERLOCK_RELEASE_ARTIFACT: path.resolve(directory, artifact) } }).trim()
    if (status !== 'NotSigned') throw new Error(`Unexpected Windows preview signature for ${artifact}: ${status}`)
  }
  const resource = path.join(directory, 'win-unpacked', 'resources', 'windows-preview-update.json')
  const config = await readFile(resource, 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (config?.testOrigin !== undefined) throw Error('A loopback Windows preview build cannot be released.')
  const previewUpdate = config && readPreviewUpdateConfig(config)
  return { channel: 'development', signatureStatus: 'NotSigned', ...(previewUpdate && { previewUpdatePublicKey: previewUpdate.publicKey }) }
}

async function buildDesktopRelease(targetName, directory) {
  const target = Object.hasOwn(targets, targetName) ? targets[targetName] : undefined
  if (!target || target.platform !== process.platform || target.arch !== process.arch) {
    throw new Error(`Use a native build runner for ${targetName}.`)
  }
  const commit = git('rev-parse', 'HEAD')
  const { version } = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'))
  await requireDesktopReleaseSource(version, commit)
  if (targetName === 'windows-x64' && !process.env.SHERLOCK_WINDOWS_UPDATE_PUBLISHER?.trim()) {
    throw new Error('Set SHERLOCK_WINDOWS_UPDATE_PUBLISHER to the official Authenticode publisher.')
  }
  if (targetName === 'linux-x64' && (!process.env.EWORK_LINUX_VOICE_UOS_SYSROOT ||
      !process.env.EWORK_LINUX_CUA_UOS_ARCHIVE || !/^[a-f0-9]{64}$/.test(process.env.EWORK_LINUX_CUA_UOS_SHA256 ?? ''))) {
    throw new Error('Provide the UOS x64 sysroot and a SHA-256-pinned UOS Cua Driver archive for the official Linux x64 build.')
  }
  await mkdir(directory)
  const started = Date.now()
  const command = { cwd: projectRoot, stdio: 'inherit' }
  if (target.platform === 'darwin') execFileSync('./script/build_and_run.sh', ['--formal'], command)
  else if (target.platform === 'win32') execFileSync('cmd.exe', ['/d', '/c', 'npm', 'run', target.command], command)
  else execFileSync('npm', ['run', target.command], command)
  await requireDesktopReleaseSource(version, commit)
  const sourceDirectory = path.resolve(projectRoot, target.directory)
  let signature = {}
  if (targetName === 'windows-x64') signature = await verifyWindowsInstaller(sourceDirectory)
  if (targetName === 'windows-x64-preview') signature = await verifyWindowsPreview(sourceDirectory)
  const artifacts = {}
  const artifactNames = filenames(target)
  if (signature.previewUpdatePublicKey) artifactNames.push(WINDOWS_PREVIEW_INSTALLER + '.blockmap')
  for (const filename of artifactNames) {
    const source = path.join(sourceDirectory, filename.endsWith('.deb') ? 'deb' : '', filename)
    if ((await lstat(source)).mtimeMs < started) throw new Error(`Build did not regenerate ${filename}.`)
    const output = path.join(directory, filename)
    await copyFile(source, output)
    artifacts[filename] = await releaseFileDigest(output)
  }
  if (Object.keys(target.feeds).length) {
    const notesDocument = await readFile(path.join(projectRoot, 'docs/releases', `sherlock-${version}.md`), 'utf8')
    const sections = notesDocument.split(/^## /m).slice(1)
    const copy = ['中文', 'English'].map(heading => {
      const section = sections.find(item => item.startsWith(heading + '\n'))
      if (!section?.slice(heading.length).trim()) throw new Error('Missing release notes section: ' + heading)
      return '## ' + section.trim()
    }).join('\n\n')
    for (const filename of Object.keys(target.feeds)) {
      const output = path.join(directory, filename)
      const feed = parse(await readFile(output, 'utf8'))
      feed.releaseNotes = copy
      await writeFile(output, stringify(feed))
      artifacts[filename] = await releaseFileDigest(output)
    }
  }
  await checkFeeds(directory, version, target, artifacts)
  await writeFile(path.join(directory, receiptFilename(targetName)), JSON.stringify({
    schemaVersion: 1, target: targetName, version, commit, ...signature, artifacts
  }, null, 2) + '\n', { flag: 'wx' })
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
const modulePath = fileURLToPath(import.meta.url)
const isMain = process.platform === 'win32'
  ? invokedPath.toLowerCase() === modulePath.toLowerCase()
  : invokedPath === modulePath

if (isMain) {
  try {
    const { values } = parseArgs({
      options: { target: { type: 'string' }, output: { type: 'string' }, 'verify-windows': { type: 'string' } }
    })
    if (values['verify-windows'] && !values.target && !values.output) {
      console.log(JSON.stringify(await verifyWindowsInstaller(path.resolve(values['verify-windows']))))
    } else if (values.target && values.output && !values['verify-windows']) {
      await buildDesktopRelease(values.target, path.resolve(values.output))
    } else {
      throw new Error('Specify --target and --output, or --verify-windows.')
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
