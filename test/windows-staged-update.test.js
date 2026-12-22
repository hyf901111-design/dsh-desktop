import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
require('app-builder-lib') // initialize the platform packagers before the NSIS target
const { NsisTarget } = require('app-builder-lib/out/targets/nsis/NsisTarget')
const { Arch } = require('builder-util')
const { CancellationToken } = require('builder-util-runtime')
const templates = join(dirname(require.resolve('app-builder-lib/package.json')), 'templates/nsis')
const appId = 'io.dsh.desktop.dev'

function script(root, id = appId, install = true) {
  const packager = {
    appInfo:{id,version:'2.0.1'}, info:{cancellationToken:new CancellationToken()},
    getResource:async()=>null, resourceList:[], fileAssociations:[]
  }
  return NsisTarget.prototype.computeFinalScript.call({
    options:{}, packager, getPreCompressedFileExtensions:()=>[]
  }, 'fixture', install, new Map([[Arch.x64,root]]))
}

it('binds Windows Dev startup to the exact packaged files, including prepackaged installs', async()=>{
  const root = await mkdtemp(join(tmpdir(),'ework-nsis-'))
  try {
    const files = {
      'package.json':JSON.stringify({version:'2.0.1',main:'./out/main/index.js'}),
      'out/main/index.js':'main Windows entry', 'out/preload/index.cjs':'preload', 'node_modules/node/bin/node.exe':'node'
    }
    const file = name=>join(root,'resources/app',name)
    for (const [name,body] of Object.entries(files)) {
      await mkdir(dirname(file(name)),{recursive:true})
      await writeFile(file(name),body)
    }
    const generated = await script(root)
    for (const body of Object.values(files)) expect(generated).toContain(createHash('sha512').update(body).digest('hex'))
    await writeFile(file('out/main/index.js'),'')
    await expect(script(root)).rejects.toThrow(/Empty Windows startup file/)
    await rm(file('out/main/index.js'))
    await expect(script(root)).rejects.toThrow(/ENOENT/)
    await writeFile(file('package.json'),'{}')
    await expect(script(root)).rejects.toThrow(/entry or version mismatch/)
    expect(await script(root,'io.dsh.desktop')).not.toContain('DshCheckStartup')
    expect(await script(root,appId,false)).not.toContain('DshCheckStartup')
  } finally { await rm(root,{recursive:true,force:true}) }
})

it('skips the destructive uninstall for staged upgrades and verifies the final path before registry and launch',async()=>{
  const section=await readFile(join(templates,'installSection.nsh'),'utf8')
  const extract=await readFile(join(templates,'include/extractAppPackage.nsh'),'utf8')
  const installer=await readFile(join(templates,'include/installer.nsh'),'utf8')
  const hooks=await readFile('build/installer.nsh','utf8')
  const order=(source,...steps)=>{
    let index=-1
    for(const step of steps){
      const next=source.indexOf(step,index+1)
      expect(next,step).toBeGreaterThan(index)
      index=next
    }
  }
  order(section,'!insertmacro DshPrepareInstall','$DshWork == ""','!insertmacro uninstallOldVersion SHELL_CONTEXT',
    '!insertmacro installApplicationFiles','!insertmacro DshCommitInstall','!insertmacro registryAddInstallInfo','!insertmacro StartApp')
  order(extract,'File /oname=$DshArchive', 'APP_64_HASH', 'Nsis7z::Extract "$DshArchive', 'Goto DoneExtract7za', 'CopyFiles /SILENT')
  order(installer,'!ifmacrondef DshCacheInstaller','!insertmacro copyFile "$EXEPATH"')
  order(hooks,'!macro DshCacheInstaller','GetDiskFreeSpaceExW','!insertmacro copyFile',
    'DshInstallReady:', '!insertmacro DshCacheInstaller')
  order(hooks,'GetDiskFreeSpaceExW','!macro DshCommitInstall','!insertmacro DshCheckInstalled',
    'DshMoveTree Backup "$DshLive" "$DshWork\\old"', 'IfErrors DshInstallFailed',
    'DshMoveTree Activate "$DshWork\\new" "$DshLive"', 'IfErrors DshRollback', '!insertmacro DshCheckInstalled',
    'RMDir /r "$DshWork"', 'DshMoveTree Withdraw "$DshLive" "$DshWork\\new"', 'IfErrors DshKeepBackup',
    'DshRollback:', 'DshMoveTree Restore "$DshWork\\old" "$DshLive"', 'IfErrors DshKeepBackup',
    'DshKeepBackup:', 'StrCpy $DshWork ""', 'SetErrorLevel 2')
})

it('retries only transient Win32 move failures with a finite budget and never overwrites a competing tree', async()=>{
  const hooks=await readFile('build/installer.nsh','utf8')
  const move=hooks.split('!macro DshMoveTree ')[1].split('!macroend')[0]
  expect(move).toContain('MoveFileW(w R4, w R5) i.r6 ?e')
  expect(move).toContain('Pop $DshMoveError')
  expect(Array.from(move.matchAll(/StrCmp \$DshMoveError (\d+) DshWait/g),m=>Number(m[1]))).toEqual([5,32,33])
  expect(move).toMatch(/StrCpy \$R6 40[\s\S]+IntCmp \$R6 0 DshFailed[\s\S]+IntOp \$R6 \$R6 - 1\s+Sleep 350\s+Goto DshMove/)
  expect(move).toMatch(/Windows \$DshMoveError\)"\s+SetErrors[\s\S]+DshMoved.*:\s+ClearErrors/)
  expect(move).not.toMatch(/RMDir|Delete|MoveFileEx|REBOOTOK/i)
})
