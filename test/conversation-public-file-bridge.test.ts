import {expect,it,vi} from 'vitest'
import {LocalSearchBridge} from '../src/main/search/local-search-bridge'
import {readPublicAttachment} from '../src/main/search/public-file-attachment'

it('transfers native file bytes over the authenticated loopback bridge and preserves the published filename and MIME',async()=>{
  const bytes=Buffer.from('%PDF-1.7\nfixture')
  const source=vi.fn(async()=>new Response(bytes,{headers:{'content-type':'application/octet-stream','content-disposition':"attachment; filename*=UTF-8''%E5%85%AC%E5%BC%80%20report.pdf"}}))
  const download=vi.fn((url:unknown,signal:AbortSignal)=>readPublicAttachment(url,signal,source))
  const bridge=new LocalSearchBridge({search:async()=>({sources:[],truncated:false}),downloadFile:download})
  const endpoint=await bridge.start()
  const send=(token:string)=>fetch(endpoint.url+'/download',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({url:'https://example.org/files/document?sig=not-for-audit'})})
  try{
    expect((await send('wrong')).status).toBe(401)
    expect(download).not.toHaveBeenCalled()
    const result=await send(endpoint.token)
    expect(result.status).toBe(200)
    expect(decodeURIComponent(result.headers.get('x-odyssey-file-name')!)).toBe('公开 report.pdf')
    expect(result.headers.get('x-odyssey-file-type')).toBe('application/pdf')
    expect(decodeURIComponent(result.headers.get('x-odyssey-file-source')!)).toBe('https://example.org/files/document')
    expect(result.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await result.arrayBuffer())).toEqual(bytes)
  }finally{await bridge.stop()}
})

it('rejects an HTML landing page masquerading as a file, invalid public addresses, empty or oversized files',async()=>{
  for(const response of [new Response('<html><body>Sign in</body></html>',{headers:{'content-type':'application/octet-stream'}}),
    new Response('login',{headers:{'content-type':'text/html'}}),new Response(''),new Response('x',{headers:{'content-length':String(64*1024*1024+1)}})]){
    await expect(readPublicAttachment('https://public.example/test.glb',AbortSignal.timeout(3000),async()=>response)).rejects.toThrow()
  }
  const noRequest=vi.fn()
  for(const address of ['file:///tmp/private','https://test:secret@example.org/test','http://example.org/test'])await expect(readPublicAttachment(address,AbortSignal.timeout(3000),noRequest)).rejects.toThrow()
  expect(noRequest).not.toHaveBeenCalled()
})

it('keeps the extension and complete UTF-8 characters in published names and honors a named HTML file download',async()=>{
  const actualName='调查📊'.repeat(80)+'.html'
  const file=await readPublicAttachment('https://example.org/file',AbortSignal.timeout(3000),async()=>new Response('<html>report</html>',{
    headers:{'content-type':'text/html','content-disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(actualName)}
  }))
  expect(Buffer.byteLength(file.name)).toBeLessThanOrEqual(160)
  expect(decodeURIComponent(encodeURIComponent(file.name))).toBe(file.name)
  expect(file.name).toMatch(/^调查.+\.html$/u)
  expect(file.mimeType).toBe('text/html')
})
