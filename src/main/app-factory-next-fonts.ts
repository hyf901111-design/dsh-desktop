// next/font downloads public font files at compile time. Keep the compiler offline
// except for this short-lived tunnel to Google's two font origins.
import {createServer} from 'node:http'
import {connect, type Socket} from 'node:net'

const fontOrigins = new Set(['fonts.googleapis.com:443', 'fonts.gstatic.com:443'])

export async function openFactoryFontProxy() {
  const sockets = new Set<Socket>()
  const server = createServer((_req, res) => { res.writeHead(403).end() })
  function track(socket:Socket) {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
    socket.setTimeout(30000, () => socket.destroy())
  }
  server.on('connection', track)
  server.on('connect', (req, client, head) => {
    if (!fontOrigins.has(req.url ?? '')) { client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return }
    if (sockets.size > 512) { client.end('HTTP/1.1 503 Busy\r\nConnection: close\r\n\r\n'); return }
    const upstream = connect(443, req.url!.split(':')[0])
    track(upstream)
    client.once('close', () => upstream.destroy())
    upstream.once('close', () => client.destroy())
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      client.pipe(upstream).pipe(client)
    })
  })
  await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok) })
  const port = (server.address() as {port:number}).port
  return {port, close() { server.close(); for (const socket of sockets) socket.destroy() }}
}
