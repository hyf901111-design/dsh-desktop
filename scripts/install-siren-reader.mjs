// Install only pinned data files from an already extracted export.
// No network access, optional packages, copying of executable code or updates
// to a running client. See docs/siren-voice-benchmark-2026-12-23.md.
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const alternate = process.argv[2] === '--x-asr'
const manifest = alternate ? 'siren-zipformer.json' : 'siren-model.json'
const spec = JSON.parse(readFileSync(new URL('../src/main/state/' + manifest, import.meta.url), 'utf8'))
const parent = join(homedir(), 'Library', 'Caches', 'com.evanarts.sherlock', 'siren')
const dest = join(parent, spec.folder)
function verifyFiles(dir, stage) {
  for (const [name, { size, sha256 }] of Object.entries(spec.files)) {
    const path = join(dir, name)
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size !== size) throw Error('文件格式或长度不符 ' + name)
    const bytes = readFileSync(path)
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('文件校验失败 ' + name)
    if (stage) writeFileSync(join(stage, name), bytes, { flag: 'wx', mode: 0o600 })
  }
}
function install() {
  if (process.platform !== 'darwin' || process.argv.length !== (alternate ? 4 : 3))
    throw Error('请在 macOS 运行 node scripts/install-siren-reader.mjs [--x-asr] <模型解压目录>')
  if (existsSync(dest)) {
    verifyFiles(dest)
    console.log('Siren 本机语音模型已就绪')
    return
  }
  mkdirSync(parent, { recursive: true, mode: 0o700 })
  const stage = mkdtempSync(join(parent, 'install-'))
  try {
    verifyFiles(process.argv[alternate ? 3 : 2], stage)
    renameSync(stage, dest)
    console.log('已安装并校验 Siren 本机语音模型')
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
try {
  install()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
