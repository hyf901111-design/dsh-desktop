import path from 'node:path'
import { cp, readFile, writeFile } from 'node:fs/promises'
import { renderTroy } from './build-odyssey-troy.mjs'
import builderUtil from 'builder-util'
import { pruneMacArm64Prebuilds } from './lib/prune-macos-arm64-prebuilds.mjs'
import { installBundledTaskPython } from './lib/bundled-task-python.mjs'
import { syncProfileRuntimePatches, verifyProfileRuntimePatches } from './lib/profile-runtime-patches.mjs'
import { verifyResearchRuntimeParity } from './lib/research-runtime-parity.mjs'
import { readPreviewUpdateConfig } from './lib/windows-preview-update.mjs'

// electron-builder can deduplicate a nested registry copy over the patched
// top-level package. Restore only version-matched entries before signing.
export default async function afterPack(context) {
  const { appOutDir, electronPlatformName, packager } = context
  const runtimeRoot = electronPlatformName === 'darwin'
    ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents/Resources/app')
    : path.join(appOutDir, 'resources/app')
  // All desktop targets must contain the same complete offline campaign.
  if ((await readFile(path.join(runtimeRoot, 'out/main/odyssey-troy.html'), 'utf8')) !== renderTroy()) {
    throw new Error('The packaged Troy campaign does not match the built-in source.')
  }
  if (electronPlatformName === 'darwin') verifyResearchRuntimeParity(path.dirname(runtimeRoot))
  await syncProfileRuntimePatches(packager.projectDir, runtimeRoot)
  await verifyProfileRuntimePatches(packager.projectDir, path.join(runtimeRoot, 'node_modules'))
  if (electronPlatformName === 'win32' || electronPlatformName === 'linux') {
    const { prepareAlignedBundles } = await import('./lib/align-update-assets.mjs')
    await prepareAlignedBundles(runtimeRoot)
  }
  if (electronPlatformName === 'win32' && packager.config?.appId === 'io.dsh.desktop.dev') {
    const publicKey = process.env.EWORK_WINDOWS_PREVIEW_UPDATE_PUBLIC_KEY
    const testOrigin = process.env.EWORK_WINDOWS_PREVIEW_TEST_ORIGIN
    if (publicKey || testOrigin) {
      const config = { publicKey, ...(testOrigin && { testOrigin }) }
      readPreviewUpdateConfig(config)
      const resources = path.dirname(runtimeRoot)
      await writeFile(path.join(resources, 'windows-preview-update.json'), JSON.stringify(config) + '\n')
      await writeFile(path.join(resources, 'app-update.yml'), 'updaterCacheDirName: sherlock-dev-updater\nverifyUpdateCodeSignature: false\n')
    }
  }
  // Restrict this to our single-architecture output. Universal packaging also
  // runs this hook on an arm64 intermediate in a separate *-arm64-temp folder.
  if (electronPlatformName === 'darwin' && context.arch === builderUtil.Arch.arm64 &&
      path.basename(appOutDir) === 'mac-arm64') {
    await pruneMacArm64Prebuilds(path.dirname(runtimeRoot))
  }
  if (['darwin', 'linux', 'win32'].includes(electronPlatformName)) {
    // The factory installer runs with read access to this CLI directory. Preserve
    // npm's own bundled dependencies even when the packager hoists a shared copy.
    const npm = path.join('node_modules', 'npm')
    await cp(path.join(packager.projectDir, npm), path.join(runtimeRoot, npm), {recursive:true, verbatimSymlinks:true})
  }
  if (electronPlatformName === 'darwin' || electronPlatformName === 'linux') {
    await installBundledTaskPython(packager.projectDir, path.dirname(runtimeRoot), builderUtil.Arch[context.arch], electronPlatformName)
  }
}
