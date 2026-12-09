import {describe,expect,it,vi} from 'vitest'
import {downloadFactoryFileSource} from '../src/main/app-factory-file-source'
import {IntegrationError} from '../src/shared/integrations'

const sha='f'.repeat(40)
const repo='Example-Org/Public.Assets'
const metadata=()=>Response.json({full_name:repo,default_branch:'main',private:false})
const raw=(path:string)=>new URL('https://raw.githubusercontent.com/'+repo+'/'+path)
const dns=()=>new IntegrationError('NETWORK_BLOCKED','无法解析服务地址',{cause:Object.assign(new Error('lookup'),{code:'ENOTFOUND'})})
const init={signal:new AbortController().signal,headers:{Accept:'model/gltf-binary',Authorization:'secret',Cookie:'session=secret'}}
const contents='https://api.github.com/repos/'+repo+'/contents/items/Character%20One.glb?ref='

describe('公开项目文件的来源',()=>{
  it.each([
    [raw('main/items/Character%20One.glb'),'main'],
    [raw(sha+'/items/Character%20One.glb'),sha],
    [new URL('https://github.com/'+repo+'/raw/refs/heads/dev/items/Character%20One.glb'),'refs%2Fheads%2Fdev'],
    [raw('refs/tags/v2/items/Character%20One.glb'),'refs%2Ftags%2Fv2']
  ])('连接失败后仅向 GitHub 请求同一仓库、引用和文件',async(url,ref)=>{
    const asset=new Response(Uint8Array.of(1,2,3),{headers:{'Content-Type':'application/vnd.github.raw+json; charset=utf-8'}})
    const get=vi.fn().mockRejectedValueOnce(dns()).mockResolvedValueOnce(metadata()).mockResolvedValueOnce(asset)
    expect(await downloadFactoryFileSource(url as URL,init,get)).toBe(asset)
    expect(get.mock.calls.map(([u])=>u.href)).toEqual([url.toString(),'https://api.github.com/repos/'+repo,contents+ref])
    for(const [,opts] of get.mock.calls.slice(1)){
      const headers=new Headers(opts.headers)
      expect(opts.signal).toBe(init.signal);expect(headers.has('Authorization')).toBe(false);expect(headers.has('Cookie')).toBe(false)
    }
    expect(new Headers(get.mock.calls[2]![1].headers).get('Accept')).toBe('application/vnd.github.raw+json')
  })
  it('按仓库的真实默认分支解析简写，不猜测带斜杆的其他分支',async()=>{
    const url=raw('development/path/item.glb'),defaultRepo={full_name:repo,private:false,default_branch:'development'}
    const bytes=new Response('bytes',{headers:{'Content-Type':'application/octet-stream'}})
    const get=vi.fn().mockRejectedValueOnce(dns()).mockResolvedValueOnce(Response.json(defaultRepo)).mockResolvedValueOnce(bytes)
    expect(await downloadFactoryFileSource(url,init,get)).toBe(bytes)
    expect(get.mock.calls[2]![0].searchParams.get('ref')).toBe('development')
    const unknown=vi.fn().mockRejectedValueOnce(dns()).mockResolvedValueOnce(Response.json(defaultRepo))
    await expect(downloadFactoryFileSource(raw('feature/team/item.glb'),init,unknown)).rejects.toThrow('同一仓库')
    expect(unknown).toHaveBeenCalledTimes(2)
  })
  it('保留正常响应、HTTP 拒绝、网络策略拒绝与用户取消',async()=>{
    const url=raw('main/asset.png')
    for(const status of [200,401,403,404,503]){
      const response=new Response('',{status}),request=vi.fn().mockResolvedValue(response)
      expect(await downloadFactoryFileSource(url,init,request)).toBe(response);expect(request).toHaveBeenCalledTimes(1)
    }
    const policy=new IntegrationError('NETWORK_BLOCKED','禁止访问本地网络'),denied=vi.fn().mockRejectedValue(policy)
    await expect(downloadFactoryFileSource(url,init,denied)).rejects.toBe(policy);expect(denied).toHaveBeenCalledTimes(1)
    const abort=new AbortController();abort.abort();const canceled=vi.fn().mockRejectedValue(dns())
    await expect(downloadFactoryFileSource(url,{signal:abort.signal},canceled)).rejects.toBe(abort.signal.reason);expect(canceled.mock.calls.length).toBeLessThanOrEqual(1)
  })
  it.each([
    raw('main/items/a%2Fb.glb'),raw('main/a.glb?token=private'),
    new URL('https://example.org/path/name.glb?token=private'),new URL('https://github.com.evil.example/'+repo+'/raw/main/file'),
    new URL('https://github.com/'+repo+'/blob/main/name.glb'),new URL('https://user:secret@raw.githubusercontent.com/'+repo+'/main/file')
  ])('歧义引用、私密查询及其它来源保留可操作错误',async url=>{
    const get=vi.fn().mockRejectedValue(dns())
    const error=await downloadFactoryFileSource(url,init,get).catch((e:Error)=>e) as Error
    expect(error.message).toContain('无法解析服务地址');expect(error.message).toContain('HTTPS 文件直链')
    expect(error.message).not.toMatch(/secret|private/);expect(get).toHaveBeenCalledTimes(1)
  })
  it('官方仓库重命名、默认分支不符或文件未找到时不接受替代内容',async()=>{
    const url=raw('main/items/Character%20One.glb')
    for(const body of [{full_name:'Elsewhere/Assets',default_branch:'main',private:false},{full_name:repo,default_branch:'other',private:false},{full_name:repo,default_branch:'main',private:true}]){
      const get=vi.fn().mockRejectedValueOnce(dns()).mockResolvedValueOnce(Response.json(body))
      await expect(downloadFactoryFileSource(url,init,get)).rejects.toThrow('同一仓库')
      expect(get).toHaveBeenCalledTimes(2)
    }
    const directory=vi.fn().mockRejectedValueOnce(dns()).mockResolvedValueOnce(metadata()).mockResolvedValueOnce(Response.json([{name:'file.glb',type:'file'}]))
    await expect(downloadFactoryFileSource(url,init,directory)).rejects.toThrow('未取得同一仓库')
    const missing=vi.fn().mockRejectedValueOnce(dns()).mockResolvedValueOnce(metadata()).mockResolvedValueOnce(new Response(null,{status:404}))
    await expect(downloadFactoryFileSource(url,init,missing)).rejects.toThrow('无法解析服务地址')
  })
})
