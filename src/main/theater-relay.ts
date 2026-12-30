import type { MessagePortMain } from 'electron'
import type WebSocket from 'ws'
import { isCinemaSeat } from '../../packages/digital-efund/tools/seating.mjs'

export type TheaterScope = { org: string; area: string; generation: number }
const controls = new Set(['take', 'ask', 'cancel', 'grant', 'decline', 'release', 'clear', 'ack'])

// One private port per mounted scene. No route, token, member or room selection
// originates in the WebGL document. Lost sessions never replay a claim or slide.
export function relayTheater(
  port: MessagePortMain,
  scope: () => TheaterScope | undefined,
  connect: (entry: TheaterScope) => WebSocket,
  unsubscribeOnChange: (close: () => void) => () => void,
  available?: (signal: AbortSignal) => Promise<boolean>,
) {
  const lifetime = new AbortController()
  let current: WebSocket | undefined
  let stopped = false,
    attempt = 0,
    last = 0,
    publishing = false,
    generation = 0
  let present = Date.now()
  let retry: ReturnType<typeof setTimeout> | undefined
  const initial = scope()
  const valid = () => {
    const active = scope()
    return (
      !!active &&
      active.org === initial?.org &&
      active.area === initial.area &&
      active.generation === initial.generation
    )
  }
  const watch = setInterval(() => {
    if (!valid() || Date.now() - present > 20_000) return close()
    if (current?.readyState !== 1) return
    if (Date.now() - last > 16000) current.terminate()
    else current.send('{"op":"ping"}')
  }, 5000)
  function close() {
    finish()
  }
  const unsubscribe = unsubscribeOnChange(close)
  function finish(reason?: 'login' | 'access') {
    if (stopped) return
    stopped = true
    lifetime.abort()
    unsubscribe()
    clearTimeout(retry)
    clearInterval(watch)
    current?.terminate()
    current = undefined
    try {
      port.postMessage({ type: 'offline', ended: true, ...(reason && { reason }) })
    } catch {
      /* detached */
    }
    port.close()
  }
  function reopen() {
    if (stopped || retry) return
    publishing = false
    port.postMessage({ type: 'offline' })
    retry = setTimeout(
      () => {
        retry = undefined
        start()
      },
      Math.min(12_000, 750 * 2 ** Math.min(5, attempt++)),
    )
  }
  async function start() {
    if (!initial || !valid()) return close()
    if (initial.org.startsWith('private:')) {
      // Unaffiliated users have a personal screening without an audience.
      port.postMessage({ type: 'personal' })
      return
    }
    let socket: WebSocket
    try {
      if (available) {
        const exists = await available(lifetime.signal)
        if (stopped || !valid()) return close()
        if (!exists) {
          if (generation) return reopen()
          port.postMessage({ type: 'personal' })
          return
        }
      }
      socket = connect(initial)
    } catch {
      reopen()
      return
    }
    current = socket
    socket.binaryType = 'arraybuffer'
    socket.on('open', () => {
      last = Date.now()
    })
    socket.on('unexpected-response', (_request, response) => {
      response.resume()
      if (stopped || current !== socket) return
      const code = response.statusCode
      if (code === 401 || code === 403) finish(code === 401 ? 'login' : 'access')
      else socket.terminate()
    })
    socket.on('message', (raw, binary) => {
      if (stopped || current !== socket) return
      if (!valid()) return close()
      last = Date.now()
      if (binary) {
        if (!publishing && raw instanceof ArrayBuffer) port.postMessage(raw)
        return
      }
      if (raw instanceof ArrayBuffer || raw.length > 32768) return
      try {
        const data = JSON.parse(raw.toString())
        if (data?.type === 'pong') return
        if (data?.type === 'stage') {
          attempt = 0
          publishing = data.mine === true
          generation = data.epoch
        }
        port.postMessage(data)
      } catch {
        socket.terminate()
      }
    })
    socket.on('error', () => socket.terminate())
    socket.on('close', (code) => {
      if (current !== socket || stopped) return
      current = undefined
      if (code === 4003) close()
      else reopen()
    })
  }
  port.on('close', close)
  port.on('message', ({ data }) => {
    if (stopped) return
    if (data?.op === 'exit') return close()
    if (data?.op === 'present') {
      present = Date.now()
      return
    }
    if (!valid()) return close()
    const socket = current
    if (socket?.readyState !== 1) return
    if (data instanceof ArrayBuffer) {
      if (
        !publishing ||
        data.byteLength < 7 ||
        data.byteLength > 2_097_152 ||
        new DataView(data).getUint32(1) !== generation
      )
        return
      if (socket.bufferedAmount > 400_000 && new Uint8Array(data)[0] !== 1) return
      socket.send(data)
    } else if ((data?.op === 'seat' || data?.op === 'seated') && generation && data.epoch === generation) {
      if (!publishing && isCinemaSeat(data.seat))
        socket.send(JSON.stringify({ op: data.op, epoch: generation, seat: data.seat }))
    } else if (controls.has(data?.op) && data.epoch === generation) {
      const { op, epoch, id } = data
      const request = typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) ? id : undefined
      socket.send(JSON.stringify({ op, epoch, id: request }))
    }
  })
  port.start()
  start()
  return close
}
