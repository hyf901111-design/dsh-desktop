// Each sandbox can connect only to its own proxy port. Pin the resolved IP on
// every connection and leave TLS, including provider credentials, end-to-end.
import {lookup} from 'node:dns/promises'
import {isPublicNetworkAddress} from './public-network-address'
import {createServer} from 'node:http'
import {connect, type Socket} from 'node:net'

export const fontOrigins = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']

export async function openFactoryHttpsProxy(origins:string[], socketPath?:string) {
  const endpoints=new Set(origins.map(origin=>new URL(origin).hostname+':443'))
  const sockets = new Set<Socket>()
  const server = createServer((_req, res) => { res.writeHead(403).end() })
  function track(socket:Socket) {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
    socket.setTimeout(30000, () => socket.destroy())
  }
  server.on('connection', track)
  server.on('connect', async (req, client, head) => {
    if (!endpoints.has(req.url ?? '')) { client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return }
    if (sockets.size > 512) { client.end('HTTP/1.1 503 Busy\r\nConnection: close\r\n\r\n'); return }
    const addresses=await lookup(req.url!.split(':')[0]!,{all:true}).catch(()=>[])
    if(client.destroyed)return
    if(!addresses.length || !addresses.every(a=>isPublicNetworkAddress(a.address))) {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return
    }
    const dest=addresses.find(a=>a.family===4)??addresses[0]!
    const upstream = connect({port:443,host:dest.address,family:dest.family})
    track(upstream)
    client.once('close', () => upstream.destroy())
    upstream.once('close', () => client.destroy())
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      client.pipe(upstream).pipe(client)
    })
  })
  await new Promise<void>((ok, fail) => {
    server.once('error', fail)
    if(socketPath) server.listen(socketPath, ok)
    else server.listen(0, '127.0.0.1', ok)
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 31280
  return {port, socketPath, close() { server.close(); for (const socket of sockets) socket.destroy() }}
}

// Runs inside the Linux sandbox's private network namespace. The only outbound
// path leads to this project's allowlisted host proxy through a Unix socket.
export async function forwardFactoryLinuxProxy(socketPath:string, port:number) {
  const net = process.getBuiltinModule('net') as typeof import('node:net')
  const local = net.createServer(client => {
    const upstream = net.createConnection(socketPath)
    client.on('error', () => upstream.destroy())
    upstream.on('error', () => client.destroy())
    client.once('close', () => upstream.destroy())
    upstream.once('close', () => client.destroy())
    client.pipe(upstream).pipe(client)
  })
  await new Promise<void>((ok, fail) => {
    local.once('error', fail)
    local.listen(port, '127.0.0.1', ok)
  })
  local.unref()
}
