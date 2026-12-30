// A throwing service must not leave a cancelled Quit waiting forever.
export function releaseQuitService(dispose: () => unknown, warn: (message: string) => void): void {
  const failed = () => warn('A service failed to close during shutdown.')
  try {
    void Promise.resolve(dispose()).catch(failed)
  } catch {
    failed()
  }
}

// Keep service teardown in registration order behind a single listener.
// A startup step that resolves after shutdown must release its resource too.
export function createQuitDisposers(
  app: { once(event: 'before-quit', listener: () => void): unknown },
  warn: (message: string) => void
): (dispose: () => unknown) => void {
  const services: Array<() => unknown> = []
  let stopped = false
  app.once('before-quit', () => {
    stopped = true
    services.splice(0).forEach(dispose => releaseQuitService(dispose, warn))
  })
  return dispose => {
    if (stopped) releaseQuitService(dispose, warn)
    else services.push(dispose)
  }
}

export async function finishQuitCleanup(
  tasks: Array<() => unknown | Promise<unknown>>,
  quit: () => void,
  warn: (message: string) => void,
  timeoutMs = 15_000
): Promise<void> {
  let timer: NodeJS.Timeout | undefined
  try {
    const result = await Promise.race([
      Promise.allSettled(tasks.map(task => Promise.resolve().then(task))),
      new Promise<'timeout'>(resolve => { timer = setTimeout(() => resolve('timeout'), timeoutMs) })
    ])
    if (result === 'timeout') warn('Shutdown cleanup timed out; continuing application quit.')
    else if (result.some(item => item.status === 'rejected')) warn('Some shutdown cleanup tasks failed; continuing application quit.')
  } finally {
    if (timer) clearTimeout(timer)
    quit()
  }
}
