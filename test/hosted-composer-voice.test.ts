import { once } from 'node:events'
import { createServer } from 'node:http'
import { afterEach, expect, it, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { connectHostedComposerVoice, transcribeCommand, HostedCommandStream } from '../src/main/hosted-composer-voice'
import { canGrantComposerMicrophone } from '../src/main/security-policy'

const cleanup: Array<() => void> = []
afterEach(() => { for (const close of cleanup.splice(0).reverse()) close() })
const origin = 'http://127.0.0.1:8000'
it('admits microphone permission only for the current shell frame and one live capture', () => {
  expect(canGrantComposerMicrophone(origin + '/sessions', origin, true, true, ['audio'])).toBe(true)
  expect(canGrantComposerMicrophone(origin, origin, false, true, ['audio'])).toBe(false)
  expect(canGrantComposerMicrophone(origin, origin, true, false, ['audio'])).toBe(false)
  expect(canGrantComposerMicrophone(origin, origin, true, true, ['audio', 'video'])).toBe(false)
  expect(canGrantComposerMicrophone('http://127.0.0.1:8001', origin, true, true, ['audio'])).toBe(false)
  expect(canGrantComposerMicrophone('https://example.invalid', origin, true, true, ['audio'])).toBe(false)
})

async function socketFixture(allow: boolean, interrupt?: 'stall' | 'stall-both' | 'reset' | 'always') {
  const server = createServer()
  const sockets = new WebSocketServer({ noServer: true })
  const headers = vi.fn()
  server.on('upgrade', (request, socket, head) => {
    headers(request.headers)
    if (interrupt === 'always' || (interrupt === 'reset' && headers.mock.calls.length === 1)) return socket.destroy()
    if (interrupt === 'stall-both' || (interrupt === 'stall' && headers.mock.calls.length === 1)) {
      cleanup.push(() => socket.destroy())
      return
    }
    if (!allow) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return }
    sockets.handleUpgrade(request, socket, head, connection => { sockets.emit('connection', connection) })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(() => { for (const client of sockets.clients) client.terminate(); sockets.close(); server.close() })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('No test listener')
  return { sockets, headers, url: 'http://127.0.0.1:' + address.port }
}

it.each(['reset','stall'] as const)('recovers one unopened online command socket on %s and uploads its buffered audio once',async interrupt=>{
  const server=await socketFixture(true,interrupt)
  const current=vi.fn(()=>true)
  const sent: Array<string | Buffer>=[]
  server.sockets.on('connection',socket=>socket.on('message',(payload,binary)=>{
    sent.push(binary?Buffer.from(payload as Buffer):payload.toString())
    if(!binary)socket.send(JSON.stringify({type:'final',text:'打开首页'}))
  }))
  const stream=new HostedCommandStream((signal,receive)=>connectHostedComposerVoice({
    origin:server.url,authorization:'Bearer test',signal,receive,retryOpening:current
  }))
  const data=new Uint8Array([2,7,1,8,2,8])
  stream.write(data)
  stream.finish()
  await expect(stream.result).resolves.toBe('打开首页')
  expect(server.headers).toHaveBeenCalledTimes(2)
  expect(current).toHaveBeenCalledOnce()
  expect(sent).toEqual([Buffer.from(data),'finish'])
},8000)

it('reserves a full second handshake window even if the first upgrade stalls', async () => {
  const server = await socketFixture(true, 'stall')
  const current = vi.fn(() => true)
  const owner = new AbortController()
  // The transport still uses real loopback sockets. Advance only the
  // application timer, independently of Node's socket inactivity timer.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  try {
    const stalled = new Promise<void>(resolve => server.headers.mockImplementationOnce(() => resolve()))
    const opening = connectHostedComposerVoice({
      origin: server.url, authorization: 'Bearer test', signal: owner.signal, receive: vi.fn(), retryOpening: current
    })
    await stalled
    await vi.advanceTimersByTimeAsync(2199)
    expect(current).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(current).toHaveBeenCalledOnce()
    const connection = await opening
    expect(connection).toBeDefined()
    expect(server.headers).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(3000)
    // Expiring the opening timer cannot tear down an accepted socket.
    expect(() => connection!.write(new Uint8Array([1, 2]))).not.toThrow()
    connection!.close()
  } finally {
    owner.abort()
    vi.useRealTimers()
  }
})

it('spends at most one shared deadline on two unanswered online upgrades', async () => {
  const server=await socketFixture(true,'stall-both')
  const owner=new AbortController(), receive=vi.fn(), active=vi.fn(()=>true)
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
  try{
    const first=new Promise<void>(resolve=>server.headers.mockImplementationOnce(()=>resolve()))
    const next=new Promise<void>(resolve=>server.headers.mockImplementationOnce(()=>resolve()))
    const done=vi.fn()
    const opening=connectHostedComposerVoice({
      origin:server.url,authorization:'Bearer test',signal:owner.signal,receive,retryOpening:active
    }).then(done)
    await first
    await vi.advanceTimersByTimeAsync(2200)
    await next
    await vi.advanceTimersByTimeAsync(2599)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await opening
    expect(done).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(active).toHaveBeenCalledOnce()
    expect(server.headers).toHaveBeenCalledTimes(2)
    expect(receive).not.toHaveBeenCalled()
  } finally {
    owner.abort()
    vi.useRealTimers()
  }
})

it('stops at two failed handshakes, one stale window, or a refusal and never recovers a connected socket',async()=>{
  for(const test of ['always','stale','refused','closed','ordinary'] as const){
    const server=await socketFixture(test!=='refused',test==='always'?'always':test==='stale'||test==='ordinary'?'reset':undefined)
    const current=vi.fn(()=>test!=='stale')
    const received=vi.fn()
    server.sockets.on('connection',socket=>socket.on('message',()=>socket.terminate()))
    const voice=await connectHostedComposerVoice({
      origin:server.url,authorization:'Bearer test',signal:new AbortController().signal,
      receive:received,retryOpening:test==='ordinary'?undefined:current
    })
    if(test==='closed'){
      expect(voice).toBeDefined()
      voice!.write(new Uint8Array([9,2]))
      await vi.waitFor(()=>expect(received).toHaveBeenCalledWith(expect.objectContaining({type:'error'})))
    }else expect(voice).toBeUndefined()
    expect(server.headers,test).toHaveBeenCalledTimes(test==='always'?2:1)
    expect(current,test).toHaveBeenCalledTimes(test==='always'||test==='stale'?1:0)
  }
})

it('does not retry a stalled handshake after the voice session ends',async()=>{
  const server=await socketFixture(true,'stall')
  const owner=new AbortController(),current=vi.fn(()=>true)
  const opening=connectHostedComposerVoice({origin:server.url,authorization:'Bearer test',
    signal:owner.signal,receive:vi.fn(),retryOpening:current})
  await vi.waitFor(()=>expect(server.headers).toHaveBeenCalledOnce())
  owner.abort()
  await expect(opening).resolves.toBeUndefined()
  expect(server.headers).toHaveBeenCalledOnce()
  expect(current).not.toHaveBeenCalled()
})

it('handles cloud partial, finish and final messages over a real authenticated socket', async () => {
  const server = await socketFixture(true)
  const messages = vi.fn()
  server.sockets.on('connection', socket => socket.on('message', (frame, binary) => {
    messages(binary ? Buffer.from(frame as Buffer) : frame.toString())
    socket.send(JSON.stringify(binary ? { type: 'partial', text: '研究' } : { type: 'final', text: '研究报告' }))
  }))
  const receive = vi.fn()
  const voice = await connectHostedComposerVoice({ origin: server.url, authorization: 'Bearer fixture', signal: new AbortController().signal, receive })
  expect(voice).toBeDefined()
  expect(server.headers.mock.calls[0]?.[0]).toMatchObject({ authorization: 'Bearer fixture', 'x-ework-request-id': expect.any(String) })
  voice!.write(new Uint8Array([0, 1]))
  await expect.poll(() => receive.mock.calls.at(-1)?.[0]).toEqual({ type: 'partial', text: '研究' })
  voice!.finish()
  await expect.poll(() => receive.mock.calls.at(-1)?.[0]).toEqual({ type: 'final', text: '研究报告' })
  expect(messages.mock.calls).toEqual([[Buffer.from([0, 1])], ['finish']])
})

it('permits a clean local fallback on denial and closes the socket on account invalidation', async () => {
  const denied = await socketFixture(false)
  const deniedReceive = vi.fn()
  expect(await connectHostedComposerVoice({ origin: denied.url, authorization: 'Bearer fixture', signal: new AbortController().signal, receive: deniedReceive })).toBeUndefined()
  expect(deniedReceive).not.toHaveBeenCalled()

  const server = await socketFixture(true)
  const abort = new AbortController(), receive = vi.fn()
  const voice = await connectHostedComposerVoice({ origin: server.url, authorization: 'Bearer fixture', signal: abort.signal, receive })
  expect(voice).toBeDefined()
  abort.abort()
  expect(receive).toHaveBeenCalledExactlyOnceWith({ type: 'cancelled' })
  await expect.poll(() => server.sockets.clients.size).toBe(0)
})

it('sends one complete bounded clip in order, ignores partials and resolves on the final transcript', async () => {
  const server = await socketFixture(true)
  const audio: Buffer[] = []
  const source = Buffer.alloc(16000)
  for(let i=0;i<source.length;i++) source[i]=i%255
  server.sockets.on('connection', socket=>socket.on('message',(frame,binary)=>{
    if(binary) {
      audio.push(Buffer.from(frame as Buffer))
      socket.send(JSON.stringify({type:'partial',text:'打开浏览器'}))
    } else if (frame.toString()==='finish') {
      socket.send(JSON.stringify({type:'state',state:'transcribing'}))
      socket.send(JSON.stringify({type:'final',text:'打开笔记'}))
    }
  }))
  const text=await transcribeCommand(source,(signal,receive)=>connectHostedComposerVoice({
    origin:server.url,authorization:'Bearer fixture',signal,receive
  }),new AbortController().signal)
  expect(text).toBe('打开笔记')
  expect(audio.map(frame=>frame.length)).toEqual([6400,6400,3200])
  expect(Buffer.concat(audio).equals(source)).toBe(true)
  await expect.poll(()=>server.sockets.clients.size).toBe(0)
})

it('keeps a spoken document brief intact and never transcribes a suffix past the command limit',async()=>{
  const write=vi.fn(), close=vi.fn()
  const signal=new AbortController().signal
  const audio=new Uint8Array(32_000*30)
  const text=await transcribeCommand(audio,async(_,receive)=>({write,close,
    finish:()=>receive({type:'final',text:'新建一份演示并按顺序写三页'})}),signal)
  expect(text).toContain('按顺序')
  expect(write).toHaveBeenCalledTimes(150)
  const connect=vi.fn()
  await expect(transcribeCommand(new Uint8Array(audio.length+2),connect,signal)).resolves.toBeUndefined()
  expect(connect).not.toHaveBeenCalled()
})

it('allows fallback for unavailable or stalled service but never after cancellation or an empty final',async()=>{
  const pcm=new Uint8Array(6400), capture=new AbortController()
  const close=vi.fn(), write=vi.fn()
  await expect(transcribeCommand(pcm,async()=>undefined,capture.signal)).resolves.toBeUndefined()
  await expect(transcribeCommand(pcm,async(_,receive)=>({write,close,
    finish:()=>receive({type:'final',text:' '})}),capture.signal)).resolves.toBe('')
  vi.useFakeTimers()
  try {
    const pending=transcribeCommand(pcm,async()=>({write,close,finish:vi.fn()}),capture.signal)
    await vi.advanceTimersByTimeAsync(5001)
    await expect(pending).resolves.toBeUndefined()
    const next=transcribeCommand(pcm,async()=>({write,close,finish:vi.fn()}),capture.signal)
    capture.abort()
    await expect(next).resolves.toBe('')
    expect(write).toHaveBeenCalledTimes(2)
    expect(close).toHaveBeenCalledTimes(3)
  } finally {vi.useRealTimers()}
})


it('bounds the handshake and gives an idle preconnection five seconds from readiness',async()=>{
  vi.useFakeTimers()
  try {
    const close = vi.fn()
    const stream = new HostedCommandStream(async()=>{
      await new Promise(resolve=>setTimeout(resolve,1500))
      return {write:vi.fn(),finish:vi.fn(),close}
    })
    await vi.advanceTimersByTimeAsync(5100)
    expect(stream.closed).toBe(false)
    await vi.advanceTimersByTimeAsync(1401)
    await expect(stream.result).resolves.toBeUndefined()
    expect(close).toHaveBeenCalledTimes(1)
    const stalled = new HostedCommandStream(()=>new Promise(()=>{}))
    await vi.advanceTimersByTimeAsync(5001)
    await expect(stalled.result).resolves.toBeUndefined()
  } finally {vi.useRealTimers()}
})

it('reserves one quiet window for speech without extending a pending handshake or sending silence',async()=>{
  vi.useFakeTimers()
  try {
    const write = vi.fn(), close = vi.fn()
    const ready = new HostedCommandStream(async()=>({write,close,finish:vi.fn()}))
    const stalled = new HostedCommandStream(()=>new Promise(()=>{}))
    await vi.advanceTimersByTimeAsync(4200)
    ready.reserveForSpeech()
    stalled.reserveForSpeech()
    await vi.advanceTimersByTimeAsync(1600)
    expect(stalled.closed).toBe(true)
    expect(ready.closed).toBe(false)
    ready.reserveForSpeech()
    await vi.advanceTimersByTimeAsync(3401)
    expect(ready.closed).toBe(true)
    expect(write).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledTimes(1)
  } finally { vi.useRealTimers() }
})

it('renders a live WebSocket partial before finish and drains all PCM before requesting the final',async()=>{
  const server = await socketFixture(true)
  const received: number[] = []
  server.sockets.on('connection',socket=>socket.on('message',(frame,binary)=>{
    if (binary) {
      received.push((frame as Buffer).length)
      socket.send(JSON.stringify({type:'partial',text:'打开'}))
    } else if (frame.toString()==='finish') {
      received.push(-1)
      socket.send(JSON.stringify({type:'final',text:'打开笔记'}))
    }
  }))
  const stream = new HostedCommandStream((signal,receive)=>connectHostedComposerVoice({
    origin:server.url,authorization:'Bearer fixture',signal,receive
  }))
  const partial = stream.partial = vi.fn()
  stream.write(Buffer.alloc(3200))
  await vi.waitFor(()=>expect(partial).toHaveBeenCalledWith('打开'))
  expect(received).toEqual([3200])
  stream.write(Buffer.alloc(7100))
  stream.finish()
  await expect(stream.result).resolves.toBe('打开笔记')
  expect(received).toEqual([3200,6400,700,-1])
  expect(partial).toHaveBeenCalledOnce()
})
