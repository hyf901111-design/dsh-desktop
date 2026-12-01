import path from 'node:path'
import { lstat, readFile, realpath, unlink } from 'node:fs/promises'

// Only artifacts from the audited dependency versions. A new package version,
// platform, architecture or filename stays in the bundle until verified.
const packages = [
  {
    name: 'onnxruntime-node',
    versions: ['1.31.1'],
    prebuilds: 'bin/napi-v6',
    binding: 'darwin/arm64/onnxruntime_binding.node',
    foreignFiles: [
      [['linux/arm64', 'linux/x64'], ['libonnxruntime.so.1', 'onnxruntime_binding.node']],
      [['win32/arm64', 'win32/x64'], ['DirectML.dll', 'dxcompiler.dll', 'onnxruntime.dll', 'onnxruntime_binding.node']]
    ]
  },
  {
    name: 'node-pty',
    versions: ['1.1.0', '1.2.0-beta.15'],
    prebuilds: 'prebuilds',
    binding: 'darwin-arm64/pty.node',
    foreignFiles: [
      [['darwin-x64'], ['pty.node', 'spawn-helper']],
      [['linux-arm64', 'linux-x64'], ['pty.node']],
      [['win32-arm64', 'win32-x64'], [
        'conpty.node', 'conpty.pdb', 'conpty_console_list.node', 'conpty_console_list.pdb',
        'pty.node', 'pty.pdb', 'winpty-agent.exe', 'winpty-agent.pdb', 'winpty.dll', 'winpty.pdb',
        'conpty/OpenConsole.exe', 'conpty/conpty.dll'
      ]]
    ]
  }
]

export async function pruneMacArm64Prebuilds(resourcesPath) {
  const resources = await realpath(resourcesPath)
  for (const modules of ['app/node_modules', 'sherlock-plugin-profile/modules']) {
    for (const { name, versions, prebuilds, binding, foreignFiles } of packages) {
      const root = path.join(resources, modules, name)
      const manifest = path.join(root, 'package.json')
      // electron-builder sometimes emits a subset of the dependencies. Reject
      // linked ancestors as well as linked files before removing anything.
      if (!await isPhysicalFile(manifest)) continue
      const pkg = JSON.parse(await readFile(manifest, 'utf8'))
      if (pkg.name !== name || !versions.includes(pkg.version)) continue
      if (!await isPhysicalFile(path.join(root, prebuilds, binding))) continue
      for (const [targets, names] of foreignFiles) {
        for (const target of targets) {
          for (const filename of names) {
            const file = path.join(root, prebuilds, target, filename)
            if (await isPhysicalFile(file)) await unlink(file)
          }
        }
      }
    }
  }
}

async function isPhysicalFile(file) {
  try {
    return (await realpath(file)) === file && (await lstat(file)).isFile()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}
