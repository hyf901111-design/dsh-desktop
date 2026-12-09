import { existsSync } from 'node:fs'
import { join } from 'node:path'

const bundledSandbox = process.resourcesPath && join(process.resourcesPath, 'linux-bubblewrap', 'bwrap')
export const factoryLinuxSandbox = bundledSandbox && existsSync(bundledSandbox) ? bundledSandbox : '/usr/bin/bwrap'

export function factoryLinuxSandboxArguments(
  cwd: string,
  executable: string,
  writable: string,
  readonlyPaths: string[],
  online = false
): string[] {
  const mounts = ['/usr', '/bin', '/lib', '/lib64'].flatMap(path => ['--ro-bind-try', path, path])
  return [
    '--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
    '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', ...mounts,
    ...[...new Set([executable, ...readonlyPaths])].filter(path => path !== writable)
      .flatMap(path => ['--ro-bind', path, path]),
    '--bind', writable, writable,
    ...(online ? [
      '--share-net',
      ...['/etc/resolv.conf', '/etc/hosts', '/etc/nsswitch.conf', '/etc/ssl/certs']
        .flatMap(path => ['--ro-bind-try', path, path])
    ] : []),
    '--chdir', cwd, '--', executable
  ]
}
