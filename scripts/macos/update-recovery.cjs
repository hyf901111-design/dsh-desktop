// Loaded before the old application exits. Only macOS system tools are used after
// that point, so replacing/renaming the app cannot invalidate our launch path.
const fs = require('node:fs')
const path = require('node:path')
const { fileURLToPath, pathToFileURL } = require('node:url')
const { execFileSync } = require('node:child_process')
const BUNDLE_ID = 'com.evanarts.sherlock'
const BUNDLE_IDS = [BUNDLE_ID, 'io.dsh.desktop']
const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 })
const plist = file => JSON.parse(run('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file]))
function localBundleURL(value) {
  const url = new URL(value)
  if (url.protocol !== 'file:' || url.host || url.search || url.hash) throw new Error('Invalid update bundle URL')
  const result = path.resolve(fileURLToPath(url))
  if (!result.endsWith('.app')) throw new Error('Invalid application path')
  return result
}
function sameBundle(target, currentApp) {
  if (target === path.resolve(currentApp)) return true
  // ShipIt can record /var while Electron reports the same bundle under /private/var.
  try { return fs.realpathSync(target) === fs.realpathSync(currentApp) } catch { return false }
}
function resolveRenamePlan(state, currentApp, version, readInfo = app => plist(path.join(app, 'Contents/Info.plist'))) {
  if (!BUNDLE_IDS.includes(state.bundleIdentifier) || !sameBundle(localBundleURL(state.targetBundleURL), currentApp)) throw new Error('Installer target does not match this application')
  const staged = localBundleURL(state.updateBundleURL)
  const info = readInfo(staged)
  if (info.CFBundleIdentifier !== state.bundleIdentifier || info.CFBundleShortVersionString !== version) throw new Error('Staged update identity/version mismatch')
  const target = state.useUpdateBundleName === true ? path.join(path.dirname(currentApp), path.basename(staged)) : currentApp
  return target === currentApp ? null : { oldApp: currentApp, targetApp: target, version, bundleId: state.bundleIdentifier }
}
function signatureHash(app) {
  // codesign diagnostic output is on stderr even on success.
  const { spawnSync } = require('node:child_process')
  const result = spawnSync('/usr/bin/codesign', ['-d', '--verbose=4', app], { encoding: 'utf8', timeout: 30000 })
  const hash = /^CDHash=([a-f0-9]+)$/m.exec(result.stderr || '')?.[1]
  if (result.status !== 0 || !hash) throw new Error('Cannot read verified update signature')
  return hash
}
function isExpectedBundle(app, version, hash, bundleId = BUNDLE_ID) {
  try {
    const info = plist(path.join(app, 'Contents/Info.plist'))
    if (!BUNDLE_IDS.includes(bundleId) || info.CFBundleIdentifier !== bundleId || info.CFBundleShortVersionString !== version || signatureHash(app) !== hash) return false
    run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
    return true
  } catch { return false }
}
function migrateDockTiles(tiles, oldApp, targetApp, resolvePath = localBundleURL, targetURL = pathToFileURL(targetApp).href + "/", label = path.basename(targetApp, ".app")) {
  let changed = false
  const next = tiles.map(tile => {
    const data = tile?.['tile-data']
    const url = data?.['file-data']?.['_CFURLString']
    if (typeof url !== 'string') return tile
    let normalized
    try { normalized = resolvePath(url) } catch { return tile }
    if (normalized !== oldApp) return tile
    // Preserve GUID/order and other apps. Stale aliases/bookmarks must be removed
    // or Dock can resolve the old app again despite its new file URL.
    changed = true
    const updated = { ...data, 'file-label': label, 'bundle-identifier': BUNDLE_ID,
      'file-data': { _CFURLString: targetURL, _CFURLStringType: 15 } }
    delete updated.book
    delete updated['file-alias']
    return { ...tile, 'tile-data': updated }
  })
  return { changed, tiles: next }
}
function dockMigrationScript(bundleId = BUNDLE_ID, domain = 'com.apple.dock') {
  return `ObjC.import('Foundation');
const BUNDLE_ID = ${JSON.stringify(bundleId)};
const migrateDockTiles = ${migrateDockTiles.toString()};
function run(argv) {
  const defaults = $.NSUserDefaults.alloc.initWithSuiteName(${JSON.stringify(domain)});
  const original = defaults.objectForKey('persistent-apps');
  if (!original) return 'unchanged';
  const entries = original.mutableCopy;
  const resolvePath = raw => { const url = $.NSURL.URLWithString(raw); if (!url || !url.isFileURL) return null; return ObjC.unwrap(url.path); };
  let changed = false;
  for (let index = 0; index < original.count; index++) {
    const tile = original.objectAtIndex(index);
    const data = tile.objectForKey('tile-data');
    if (!data) continue;
    const file = data.objectForKey('file-data');
    if (!file) continue;
    const url = file.objectForKey('_CFURLString');
    if (!url) continue;
    const result = migrateDockTiles([{'tile-data':{'file-data':{_CFURLString:ObjC.unwrap(url)}}}], argv[0], '', resolvePath, argv[1], argv[2]);
    if (!result.changed) continue;
    // Keep native NSData bookmarks and all unrelated preference objects intact.
    const updatedTile = tile.mutableCopy;
    const updatedData = data.mutableCopy;
    const fields = result.tiles[0]['tile-data'];
    updatedData.setObjectForKey($(fields['file-data']), 'file-data');
    updatedData.setObjectForKey($(fields['file-label']), 'file-label');
    updatedData.setObjectForKey($(fields['bundle-identifier']), 'bundle-identifier');
    updatedData.removeObjectForKey('book');
    updatedData.removeObjectForKey('file-alias');
    updatedTile.setObjectForKey(updatedData, 'tile-data');
    entries.replaceObjectAtIndexWithObject(index, updatedTile);
    changed = true;
  }
  if (changed) { defaults.setObjectForKey(entries, 'persistent-apps'); defaults.synchronize; }
  return changed ? 'changed' : 'unchanged';
}`
}
function repairDock(oldApp, targetApp) {
  if (path.dirname(oldApp) !== path.dirname(targetApp) || fs.existsSync(oldApp)) return false
  const bundleId = plist(path.join(targetApp, 'Contents/Info.plist')).CFBundleIdentifier
  if (!BUNDLE_IDS.includes(bundleId)) return false
  const script = dockMigrationScript(bundleId)
  const result = run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, oldApp, pathToFileURL(targetApp).href + '/', path.basename(targetApp, '.app')]).trim()
  if (result !== 'changed') return false
  // Restart only this user's Dock after a real change, never another user's Dock.
  try { run('/usr/bin/killall', ['-u', String(process.getuid()), 'Dock']) } catch { /* Dock may not be running in this login session. */ }
  return true
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
function processAlive(pid) { try { process.kill(pid, 0); return true } catch { return false } }
function appRunning(target) {
  return run('/bin/ps', ['-wwaxo', 'command=']).split('\n').some(line => line.startsWith(path.join(target, 'Contents/MacOS') + '/'))
}
async function guard(options, dependencies = {}) {
  const now = dependencies.now || Date.now
  const pause = dependencies.sleep || sleep
  const alive = dependencies.processAlive || processAlive
  const expected = dependencies.isExpectedBundle || isExpectedBundle
  const running = dependencies.appRunning || appRunning
  const dock = dependencies.repairDock || repairDock
  const launch = dependencies.launch || (target => run('/usr/bin/open', ['-a', target]))
  const { parentPid, oldApp, targetApp, version, hash, bundleId = BUNDLE_ID } = options
  if (!Number.isInteger(parentPid) || parentPid < 2 || !hash || path.dirname(oldApp) !== path.dirname(targetApp)) throw new Error('Invalid relaunch guard')
  const log = message => { try { fs.appendFileSync(options.logFile, `${new Date().toISOString()} ${message}\n`, { mode: 0o600 }) } catch {} }
  dependencies.ready?.()
  const deadline = now() + 300000
  while (alive(parentPid) && now() < deadline) await pause(500)
  if (alive(parentPid)) { log('Cancelled: original app is still running.'); return }
  while (now() < deadline) {
    if (expected(targetApp, version, hash, bundleId)) {
      // Give ShipIt its normal relaunch window, then use the installed bundle's
      // absolute URL only if no process from that exact bundle has appeared.
      await pause(4000)
      if (!expected(targetApp, version, hash, bundleId)) continue
      try { dock(oldApp, targetApp) } catch (error) { log(`Dock repair deferred: ${error.message}`) }
      if (!running(targetApp)) launch(targetApp)
      log(`Verified renamed update and recovered launch: ${targetApp}`)
      return
    }
    await pause(1000)
  }
  log('Recovery timed out; no unverified application was launched.')
}
module.exports = { BUNDLE_ID, resolveRenamePlan, migrateDockTiles, dockMigrationScript, repairDock, signatureHash, isExpectedBundle, guard }
if (require.main === module) {
  const options = JSON.parse(process.argv[2])
  const action = options.action === 'repair-dock' ? Promise.resolve().then(() => repairDock(options.oldApp, options.targetApp)) : guard(options, { ready: () => { process.send?.({ ready: true }); process.disconnect?.() } })
  action.catch(error => { console.error('[update-recovery]', error.message); process.exitCode = 1 }).finally(() => {
    if (path.basename(__dirname).startsWith('odyssey-update-recovery-')) fs.rmSync(__dirname, { recursive: true, force: true })
  })
}
