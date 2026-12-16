import {EventEmitter} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'

const host=vi.hoisted(()=>({latest:'1.3.3',userData:'',native:undefined as any,updater:undefined as any,states:[] as any[],cancelRecovery:vi.fn(),armRecovery:vi.fn(),powerOn:vi.fn(),handlers:new Map(),window:{isDestroyed:()=>false,webContents:{mainFrame:{processId:7,routingId:3}}}}))
vi.mock('electron',()=>({get autoUpdater(){return host.native},app:{getVersion:()=> '1.3.2',getName:()=> 'EWork Odyssey',getPath:()=>host.userData,isPackaged:true,isReady:()=>false},BrowserWindow:{getAllWindows:()=>[{isDestroyed:()=>false,webContents:{send:(_channel:string,status:unknown)=>host.states.push(status)}}]},ipcMain:{handle:(channel:string,fn:unknown)=>host.handlers.set(channel,fn)},powerMonitor:{on:host.powerOn,removeListener:vi.fn()}}))
vi.mock('electron-updater',()=>({default:{get autoUpdater(){return host.updater}}}))
vi.mock('../src/main/update/mac-update-recovery',()=>({armMacRenameRecovery:(...args:unknown[])=>host.armRecovery(...args),repairRenamedMacDock:async()=>{}}))
let manager:typeof import('../src/main/update/update-manager')
beforeEach(async()=>{
 vi.resetModules();host.handlers.clear();host.powerOn.mockClear();host.cancelRecovery.mockClear();host.armRecovery.mockReset().mockResolvedValue(host.cancelRecovery);host.latest='1.3.3';host.states=[];host.userData=await mkdtemp(join(tmpdir(),'ework-background-update-'))
 host.native=Object.assign(new EventEmitter(),{checkForUpdates:vi.fn(),quitAndInstall:vi.fn()})
 host.updater=Object.assign(new EventEmitter(),{autoDownload:true,autoInstallOnAppQuit:true,allowPrerelease:true,logger:undefined,
  checkForUpdates:vi.fn(async()=>{host.updater.emit('checking-for-update');host.updater.emit('update-available',{version:host.latest})}),
  downloadUpdate:vi.fn(async()=>{const version=host.latest;host.updater.emit('download-progress',{percent:50,transferred:500,total:1000});host.updater.emit('update-downloaded',{version});return ['/verified/update.zip']}),quitAndInstall:vi.fn()})
 // MacUpdater forwards every native error through its own permanent listener.
 host.native.on('error',(error:Error)=>host.updater.emit('error',error))
 manager=await import('../src/main/update/update-manager');manager.startUpdateManager();manager.setUpdateRestartPreparation(async()=>{})
})
afterEach(async()=>{await manager.stopUpdateManager();vi.useRealTimers();await rm(host.userData,{recursive:true,force:true})})
async function preparing(manual=false){await manager.checkForUpdates(manual);await vi.waitFor(()=>{expect(manager.getUpdateStatus().phase).toBe('preparing');expect(host.native.checkForUpdates).toHaveBeenCalledOnce()})}
async function ready(){await preparing();host.native.emit('update-downloaded');await vi.waitFor(()=>expect(manager.getUpdateStatus().phase).toBe('downloaded'))}

it('checks every 15 minutes after startup and avoids a duplicate automatic check after wake or a manual check', async () => {
  await manager.stopUpdateManager()
  vi.useFakeTimers()
  const jitter = vi.spyOn(Math, 'random').mockReturnValue(0)
  try {
    vi.resetModules()
    manager = await import('../src/main/update/update-manager')
    host.updater.checkForUpdates.mockImplementation(async () => host.updater.emit('update-not-available'))
    manager.startUpdateManager()
    const resume = powerListener('resume')
    const interval = 15 * 60 * 1_000
    await vi.advanceTimersByTimeAsync(15_000)
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(interval - 1)
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    resume()
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(interval / 2)
    await manager.checkForUpdates(true)
    await vi.advanceTimersByTimeAsync(interval - 1)
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(4)
    vi.setSystemTime(Date.now() + 2 * interval)
    resume()
    await vi.advanceTimersByTimeAsync(0)
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(5)
  } finally {
    jitter.mockRestore()
  }
})

it('automatically downloads and extracts a discovered update, but never quits until the prepared update is explicitly installed',async()=>{
 await preparing();expect(host.updater.downloadUpdate).toHaveBeenCalledOnce();expect(host.native.checkForUpdates).toHaveBeenCalledOnce()
 expect(manager.getUpdateStatus().manual).toBe(false);expect(host.native.quitAndInstall).not.toHaveBeenCalled()
 await manager.installDownloadedUpdate();expect(host.native.quitAndInstall).not.toHaveBeenCalled()
 host.native.emit('update-downloaded');await vi.waitFor(()=>expect(manager.getUpdateStatus().phase).toBe('downloaded'))
 const checks=host.updater.checkForUpdates.mock.calls.length;await manager.installDownloadedUpdate();await manager.installDownloadedUpdate()
 expect(host.native.quitAndInstall).toHaveBeenCalledOnce();expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(checks)
 expect(manager.getUpdateStatus()).toMatchObject({phase:'installing',installStage:'restarting'})
})
it('promotes an in-flight background transfer to manual status when About checks without starting a second transfer',async()=>{
 await preparing();await manager.checkForUpdates(true)
 expect(manager.getUpdateStatus()).toMatchObject({phase:'preparing',manual:true});expect(host.updater.downloadUpdate).toHaveBeenCalledOnce()
 host.native.emit('update-downloaded');await vi.waitFor(()=>expect(manager.getUpdateStatus()).toMatchObject({phase:'downloaded',manual:true}))
})
it('keeps the client running after extraction failure and retries preparation using the same verified archive',async()=>{
 await preparing();host.native.emit('error',Error('extract failed'))
 await vi.waitFor(()=>expect(manager.getUpdateStatus()).toMatchObject({phase:'error',errorStage:'install'}))
 expect(host.native.quitAndInstall).not.toHaveBeenCalled()
 await manager.checkForUpdates(true);await vi.waitFor(()=>expect(host.native.checkForUpdates).toHaveBeenCalledTimes(2))
 host.native.emit('update-downloaded');await vi.waitFor(()=>expect(manager.getUpdateStatus().phase).toBe('downloaded'))
 expect(host.updater.downloadUpdate).toHaveBeenCalledOnce()
})
it('refreshes a release that changed during extraction before offering a restart',async()=>{
 await preparing();host.latest='1.3.4';host.native.emit('update-downloaded')
 await vi.waitFor(()=>expect(host.native.checkForUpdates).toHaveBeenCalledTimes(2))
 expect(host.updater.downloadUpdate).toHaveBeenCalledTimes(2);expect(manager.getUpdateStatus()).toMatchObject({phase:'preparing',availableVersion:'1.3.4'})
 host.native.emit('update-downloaded');await vi.waitFor(()=>expect(manager.getUpdateStatus()).toMatchObject({phase:'downloaded',availableVersion:'1.3.4'}))
 expect(host.native.quitAndInstall).not.toHaveBeenCalled()
})
it('saves the latest edits only on the explicit restart action and refuses to quit when saving fails',async()=>{
 const save=vi.fn(async()=>{throw Error('changes not saved')});manager.setUpdateRestartPreparation(save)
 await ready();expect(save).not.toHaveBeenCalled();await manager.installDownloadedUpdate()
 expect(manager.getUpdateStatus()).toMatchObject({phase:'error',errorStage:'install',message:'changes not saved'});expect(host.native.quitAndInstall).not.toHaveBeenCalled()
 manager.setUpdateRestartPreparation(async()=>{});await manager.checkForUpdates(true);await vi.waitFor(()=>expect(manager.getUpdateStatus().phase).toBe('downloaded'))
 await manager.installDownloadedUpdate();expect(host.native.quitAndInstall).toHaveBeenCalledOnce();expect(host.native.checkForUpdates).toHaveBeenCalledOnce()
})
it('cancels pending preparation on shutdown and ignores a late native completion',async()=>{
 await preparing();await manager.stopUpdateManager();host.native.emit('update-downloaded');await Promise.resolve()
 expect(host.native.quitAndInstall).not.toHaveBeenCalled();expect(manager.getUpdateStatus().phase).not.toBe('downloaded')
})
it('does not quit after an installer error arrives while final edit saving is still pending',async()=>{
 await ready();let finish!:()=>void
 manager.setUpdateRestartPreparation(()=>new Promise<void>(resolve=>{finish=resolve}))
 const installing=manager.installDownloadedUpdate();host.updater.emit('error',Error('native installer failed'));finish();await installing
 expect(host.native.quitAndInstall).not.toHaveBeenCalled();expect(manager.getUpdateStatus()).toMatchObject({phase:'error',errorStage:'install'})
})
it('keeps the explicitly chosen installer stable if an older periodic check discovers another release during final saving',async()=>{
 await ready();let finishCheck!:()=>void,finishSave!:()=>void
 host.updater.checkForUpdates.mockImplementationOnce(()=>new Promise<void>(resolve=>{finishCheck=()=>{host.updater.emit('update-available',{version:'1.3.4'});resolve()}}))
 const check=manager.checkForUpdates()
 manager.setUpdateRestartPreparation(()=>new Promise<void>(resolve=>{finishSave=resolve}))
 const install=manager.installDownloadedUpdate();host.latest='1.3.4';finishCheck();await check
 expect(host.updater.downloadUpdate).toHaveBeenCalledOnce();expect(host.native.checkForUpdates).toHaveBeenCalledOnce()
 finishSave();await install
 expect(host.native.quitAndInstall).toHaveBeenCalledOnce()
 expect(manager.getUpdateStatus()).toMatchObject({phase:'installing',availableVersion:'1.3.3'})
})
it('cancels the restart receipt and recovery guard if native installation fails asynchronously after the restart request returns',async()=>{
 await ready();await manager.installDownloadedUpdate()
 expect(host.cancelRecovery).not.toHaveBeenCalled()
 host.updater.emit('error',Error('native restart refused'))
 expect(host.cancelRecovery).toHaveBeenCalledOnce()
 const {consumeUpdateRestartReceipt}=await import('../src/main/update/restart-receipt')
 expect(consumeUpdateRestartReceipt(host.userData,'1.3.3')).toBeUndefined()
 expect(manager.getUpdateStatus()).toMatchObject({phase:'error',errorStage:'install'})
})
it('cancels a recovery guard that finishes arming after an asynchronous installer error',async()=>{
 await ready();let finishArm!:(cancel:()=>void)=>void
 host.armRecovery.mockImplementationOnce(()=>new Promise<()=>void>(resolve=>{finishArm=resolve}))
 const install=manager.installDownloadedUpdate();await vi.waitFor(()=>expect(finishArm).toBeTypeOf('function'))
 host.updater.emit('error',Error('native installer unavailable'));finishArm(host.cancelRecovery);await install
 expect(host.cancelRecovery).toHaveBeenCalledOnce();expect(host.native.quitAndInstall).not.toHaveBeenCalled()
})

it('retries a timed-out preparation by waiting for the existing native command',async()=>{
 vi.useFakeTimers()
 const first=manager.checkForUpdates()
 await vi.advanceTimersByTimeAsync(0);await first
 expect(host.native.checkForUpdates).toHaveBeenCalledOnce()
 await vi.advanceTimersByTimeAsync(120_000)
 expect(manager.getUpdateStatus()).toMatchObject({phase:'error',errorStage:'install'})
 await manager.checkForUpdates(true);await vi.advanceTimersByTimeAsync(0)
 expect(host.native.checkForUpdates).toHaveBeenCalledOnce()
 host.native.emit('update-downloaded');await vi.advanceTimersByTimeAsync(0)
 expect(manager.getUpdateStatus().phase).toBe('downloaded')
 expect(host.native.quitAndInstall).not.toHaveBeenCalled()
})
it('waits for an old timed-out native command before replacing its feed with a newer archive',async()=>{
 vi.useFakeTimers()
 await manager.checkForUpdates();await vi.advanceTimersByTimeAsync(0)
 await vi.advanceTimersByTimeAsync(120_000)
 host.latest='1.3.4'
 await manager.checkForUpdates(true);await vi.advanceTimersByTimeAsync(0)
 expect(host.updater.downloadUpdate).toHaveBeenCalledOnce()
 // Repeated wait timeouts must not discard the original pending operation.
 await vi.advanceTimersByTimeAsync(120_000)
 await manager.checkForUpdates(true);await vi.advanceTimersByTimeAsync(0)
 expect(host.updater.downloadUpdate).toHaveBeenCalledOnce()
 expect(host.native.checkForUpdates).toHaveBeenCalledOnce()
 host.native.emit('update-downloaded');await vi.advanceTimersByTimeAsync(0)
 expect(host.updater.downloadUpdate).toHaveBeenCalledTimes(2)
 expect(host.native.checkForUpdates).toHaveBeenCalledTimes(2)
 expect(manager.getUpdateStatus()).toMatchObject({phase:'preparing',availableVersion:'1.3.4'})
 host.native.emit('update-downloaded');await vi.advanceTimersByTimeAsync(0)
 expect(manager.getUpdateStatus()).toMatchObject({phase:'downloaded',availableVersion:'1.3.4'})
 expect(host.native.quitAndInstall).not.toHaveBeenCalled()
})
it('invalidates remembered readiness after a native install error before retrying',async()=>{
 await ready()
 host.native.emit('error',Error('native installer unavailable'))
 expect(manager.getUpdateStatus()).toMatchObject({phase:'error',errorStage:'install'})
 await manager.checkForUpdates(true)
 await vi.waitFor(()=>expect(host.native.checkForUpdates).toHaveBeenCalledTimes(2))
 expect(manager.getUpdateStatus().phase).toBe('preparing')
 host.native.emit('update-downloaded')
 await vi.waitFor(()=>expect(manager.getUpdateStatus().phase).toBe('downloaded'))
 expect(host.native.quitAndInstall).not.toHaveBeenCalled()
})
it('disposes a timed-out native preparation on shutdown and ignores late native events',async()=>{
 vi.useFakeTimers()
 await manager.checkForUpdates();await vi.advanceTimersByTimeAsync(0)
 await vi.advanceTimersByTimeAsync(120_000)
 await manager.stopUpdateManager()
 const stopped=manager.getUpdateStatus()
 expect(host.native.listenerCount('update-downloaded')).toBe(0)
 expect(()=>host.native.emit('error',Error('late native error'))).not.toThrow()
 host.native.emit('update-downloaded');await vi.advanceTimersByTimeAsync(0)
 expect(manager.getUpdateStatus()).toEqual(stopped)
 expect(host.native.quitAndInstall).not.toHaveBeenCalled()
})

function powerListener(event: 'resume' | 'unlock-screen'): () => void {
  return [...host.powerOn.mock.calls].reverse().find(([name]) => name === event)![1]
}

function userActivity() {
  manager.registerUpdateHandlers(() => host.window)
  return () => host.handlers.get('updates:activity')({ sender: host.window.webContents, senderFrame: host.window.webContents.mainFrame })
}

it('backs off failed metadata checks, resets after success and never duplicates native error + rejection', async () => {
  vi.useFakeTimers()
  const check = host.updater.checkForUpdates
  const offline = async () => {
    const error = Error('offline')
    host.updater.emit('error', error)
    throw error
  }
  check.mockImplementationOnce(offline).mockImplementationOnce(offline).mockImplementation(async () => host.updater.emit('update-not-available'))
  await manager.checkForUpdates()
  await vi.advanceTimersByTimeAsync(59_999)
  expect(check).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1)
  expect(check).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(180_000)
  expect(check).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(15 * 60_000 - 1)
  expect(check).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(1)
  expect(check).toHaveBeenCalledTimes(4)
})

it('checks on foreground or reconnect after the cooldown, coalesces wake events and ignores them after shutdown', async () => {
  vi.useFakeTimers()
  const activity = userActivity()
  const check = host.updater.checkForUpdates
  check.mockRejectedValueOnce(Error('offline')).mockImplementation(async () => host.updater.emit('update-not-available'))
  await manager.checkForUpdates(true)
  await vi.advanceTimersByTimeAsync(15_000)
  activity()
  activity()
  await vi.advanceTimersByTimeAsync(0)
  expect(check).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(299_999)
  activity()
  expect(check).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  activity()
  powerListener('resume')()
  powerListener('unlock-screen')()
  await vi.advanceTimersByTimeAsync(0)
  expect(check).toHaveBeenCalledTimes(3)
  await vi.advanceTimersByTimeAsync(300_000)
  powerListener('unlock-screen')()
  await vi.advanceTimersByTimeAsync(0)
  expect(check).toHaveBeenCalledTimes(4)
  await manager.stopUpdateManager()
  await vi.advanceTimersByTimeAsync(60 * 60_000)
  activity()
  expect(check).toHaveBeenCalledTimes(4)
})
