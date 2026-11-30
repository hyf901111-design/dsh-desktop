import path from 'node:path'
import { cp } from 'node:fs/promises'
import builderUtil from 'builder-util'
import { installBundledTaskPython } from './lib/bundled-task-python.mjs'
import { syncProfileRuntimePatches, verifyProfileRuntimePatches } from './lib/profile-runtime-patches.mjs'

// electron-builder can deduplicate a nested registry copy over the patched
// top-level package. Restore only version-matched entries before signing.
export default async function afterPack(context) {
  const { appOutDir, electronPlatformName, packager } = context
  const runtimeRoot = electronPlatformName === 'darwin'
    ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents/Resources/app')
    : path.join(appOutDir, 'resources/app')
  await syncProfileRuntimePatches(packager.projectDir, runtimeRoot)
  await verifyProfileRuntimePatches(packager.projectDir, path.join(runtimeRoot, 'node_modules'))
  if (electronPlatformName === 'darwin' || electronPlatformName === 'linux') {
    // The factory installer runs with read access to this CLI directory. Preserve
    // npm's own bundled dependencies even when the packager hoists a shared copy.
    const npm = path.join('node_modules', 'npm')
    await cp(path.join(packager.projectDir, npm), path.join(runtimeRoot, npm), {recursive:true, verbatimSymlinks:true})
    await installBundledTaskPython(packager.projectDir, path.dirname(runtimeRoot), builderUtil.Arch[context.arch], electronPlatformName)
  }
}
