// These methods run inside the pinned JSONL backend and use its path encoding,
// original file format and directory-sync primitives.
class ArchiveAccess {
  readers = new Set()
  barrier = Promise.resolve()

  shared(operation) {
    const result = this.barrier.then(operation)
    this.readers.add(result)
    const done = () => this.readers.delete(result)
    result.then(done, done)
    return result
  }

  exclusive(operation) {
    const pending = [...this.readers, this.barrier]
    const result = Promise.allSettled(pending).then(operation)
    this.barrier = result.then(() => {}, () => {})
    return result
  }
}

class ArchiveMethods {
  logRoot(id) {
    return this.archivedLogs.has(id) ? this.archiveRoot : this.root
  }

  async listProjectDirs(signal) {
    const roots = await Promise.all([this.root, this.archiveRoot].map(root => this.projectDirsUnder(root, signal)))
    return roots.flat()
  }

  async ensureArchiveDirectory(dir) {
    if (process.platform === 'win32') return ensureDurableDirectoryWin32(dir)
    try {
      await mkdir(dir, { mode: 0o700 })
    } catch (error) {
      if (error.code === 'ENOENT') {
        await this.ensureArchiveDirectory(dirname(dir))
        return this.ensureArchiveDirectory(dir)
      }
      if (error.code !== 'EEXIST' || !(await lstat(dir)).isDirectory()) throw error
    }
    await this.syncDirPosix(dirname(dir))
  }

  // The registry commits only after every rename is durable. If the process
  // stops earlier, startup reconciles either location with the committed ids.
  changeLogLocations(plan, commit) {
    return this.archiveAccess.exclusive(async () => {
      const artifacts = await this.listArtifactsUnlocked()
      const byId = new Map(artifacts.map(row => [row.header.id, row]))
      const headers = artifacts.map(row => row.header)
      const desired = plan(headers)
      const next = new Set(this.archivedLogs)
      const moved = []
      try {
        for (const {header, path} of artifacts) {
          if (dirname(dirname(dirname(path))) === this.archiveRoot) next.add(header.id)
          else next.delete(header.id)
        }
        for (const [id, archive] of desired) {
          const row = byId.get(id)
          if (row && next.has(id) !== archive) {
            const targetRoot = archive ? this.archiveRoot : this.root
            const target = logPath(targetRoot, row.header.cwd, id, this.compression)
            const dir = dirname(target)
            // Verify each level even when the leaf exists. A target left by a
            // previous operation may be empty, but a foreign log is never replaced.
            for (const directory of [targetRoot, dirname(dir), dir]) await this.ensureArchiveDirectory(directory)
            for (const file of [target, logPath(targetRoot, row.header.cwd, id, this.oppositeCompression())]) {
              try {
                await lstat(file)
                throw new Error('Session log destination already exists: ' + file)
              } catch (error) {
                if (error.code !== 'ENOENT') throw error
              }
            }
            await rename(row.path, target)
            moved.push([row.path, target])
            if (process.platform !== 'win32') {
              await this.syncDirPosix(dir)
              await this.syncDirPosix(dirname(row.path))
            }
          }
          if (archive) next.add(id)
          else next.delete(id)
        }
        await commit?.()
      } catch (error) {
        for (const [original, target] of moved.reverse()) {
          await rename(target, original)
          if (process.platform !== 'win32') {
            await this.syncDirPosix(dirname(original))
            await this.syncDirPosix(dirname(target))
          }
        }
        throw error
      }
      this.archivedLogs = next
      return headers
    })
  }
}

export function patchSessionLogArchive(source) {
  const marker = '/* odyssey:session-log-archive:v1 */'
  if (source.includes(marker)) return source
  function replace(before, after, count = 1) {
    if (source.split(before).length !== count + 1) throw Error('JSONL archive anchor drifted: ' + before)
    source = source.split(before).join(after)
  }
  replace('import { link, mkdir,', 'import { lstat, rename, link, mkdir,')
  replace('import { dirname, join,', 'import { basename, dirname, join,')
  replace('this.root = resolve(config.root);', `this.root = resolve(config.root);
    this.archiveRoot = join(dirname(this.root), "archived_" + basename(this.root));
    this.archivedLogs = new Set();
    this.archiveAccess = new ArchiveAccess();`)
  replace('async listProjectDirs(signal) {', 'async projectDirsUnder(root, signal) {')
  replace('readdir(this.root, { withFileTypes: true })', 'readdir(root, { withFileTypes: true })')
  replace('join(this.root, e.name)', 'join(root, e.name)')
  replace('expectedPath = logPath(this.root,', 'expectedPath = logPath(dirname(dirname(dirname(path))) === this.archiveRoot ? this.archiveRoot : this.root,')
  replace('logPath(this.root, meta.cwd, meta.id,', 'logPath(this.logRoot(meta.id), meta.cwd, meta.id,', 4)
  replace('projectDir(this.root, meta.cwd)', 'projectDir(this.logRoot(meta.id), meta.cwd)')
  replace('sessionDir(this.root, meta.cwd, meta.id)', 'sessionDir(this.logRoot(meta.id), meta.cwd, meta.id)')
  replace('logPath(this.root, cwd, id,', 'logPath(this.logRoot(id), cwd, id,')
  replace('mkdir(this.root, {', 'mkdir(dirname(project), {')
  replace('this.syncDirPosix(dirname(this.root))', 'this.syncDirPosix(dirname(dirname(project)))')
  replace('this.syncDirPosix(this.root)', 'this.syncDirPosix(dirname(project))')
  replace('ensureDurableDirectoryWin32(this.root)', 'ensureDurableDirectoryWin32(dirname(project))')
  // Public entry points take one shared lease. Internal calls use the unlocked
  // inventory to avoid nesting leases while a relocation is waiting.
  replace('for (const artifact of await this.listArtifacts(signal))', 'for (const artifact of await this.listArtifactsUnlocked(signal))')
  for (const name of ['listArtifacts', 'listSnapshots', 'loadStored', 'readStoredIdentity', 'readStoredRevision', 'readRaw', 'readListEvents', 'appendBatch', 'commitRepair']) {
    replace('async ' + name + '(', name + '(...args) { return this.archiveAccess.shared(() => this.' + name + 'Unlocked(...args)); }\n async ' + name + 'Unlocked(')
  }
  const methods = ArchiveMethods.toString()
  replace('\n\trootEncodingCheck;', '\n\trootEncodingCheck;\n' + methods.slice(methods.indexOf('{') + 1, methods.lastIndexOf('}')))
  return marker + '\n' + ArchiveAccess.toString() + '\n' + source
}
