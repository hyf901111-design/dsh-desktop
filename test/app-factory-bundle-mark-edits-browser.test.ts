import {randomUUID} from 'node:crypto'
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {expect, it} from 'vitest'
import {FactoryBundleRegistry} from '../src/main/app-factory-bundles'
import {parseFactoryBundle, serializeFactoryBundle, withFactoryBundleEdit} from '../src/shared/app-factory-bundle'

it('applies marked edits only on their route and project version, preserving source, nested icons and native handlers', async () => {
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const directory=await mkdtemp(join(tmpdir(),'odyssey-mark-edits-'))
  try {
    const original={repo:'example/game',commit:'a'.repeat(40),entry:'index.html'}
    const site=join(directory,'example','game',original.commit,'site')
    const html='<!doctype html><html><head></head><body><button id="first" onclick="this.dataset.pressed=1"><svg></svg><span>提交</span></button><button id="second">提交</button></body></html>'
    await mkdir(site,{recursive:true})
    await writeFile(join(site,original.entry),html)
    const target={path:'index.html?tab=game#details',selector:'#first',tag:'button'}
    const textOnly=withFactoryBundleEdit(original,{...target,text:'保存草稿'})
    const final=withFactoryBundleEdit(parseFactoryBundle(textOnly)!,{...target,styles:{color:'rgb(12, 34, 56)'}})
    const ref=parseFactoryBundle(final)!
    expect(ref).toMatchObject({...original,edits:[{...target,text:'保存草稿',styles:{color:'rgb(12, 34, 56)'}}]})
    const registry=new FactoryBundleRegistry(directory,()=> 'author',request=>serializeFactoryBundle(request.ref)===(request.scope==='draft'?final:serializeFactoryBundle(original)))
    const project={owner:'author',projectId:'factory-app-'+randomUUID(),nonce:randomUUID(),theme:'light' as const}
    const draft=await registry.open({...project,scope:'draft',ref})
    await expect(registry.open({...project,scope:'published',ref})).rejects.toThrow('无权')
    const published=await registry.open({...project,scope:'published',ref:original})
    const page=await browser.newPage()
    const errors:string[]=[]
    page.on('pageerror',(error:Error)=>errors.push(error.message))
    for(const [host,version] of [['draft',draft],['published',published]] as const){
      const response=await registry.handle(new Request(version.url))
      await page.route('http://'+host+'.test/**',async(route:any)=>route.fulfill({contentType:response.headers.get('content-type')!,body:await response.clone().text()}))
    }
    await page.goto('http://draft.test/'+target.path)
    const first=page.locator('#first'), second=page.locator('#second')
    await expect.poll(()=>first.textContent()).toBe('保存草稿')
    expect(await first.evaluate((el:Element)=>getComputedStyle(el).color)).toBe('rgb(12, 34, 56)')
    expect(await first.locator('svg').count()).toBe(1)
    expect(await second.textContent()).toBe('提交')
    await first.click()
    expect(await first.getAttribute('data-pressed')).toBe('1')
    await page.evaluate(()=>history.pushState(null,'','?tab=other#details'))
    await expect.poll(()=>first.textContent()).toBe('提交')
    expect(await first.evaluate((el:Element)=>getComputedStyle(el).color)).not.toBe('rgb(12, 34, 56)')
    await page.goBack()
    await expect.poll(()=>first.textContent()).toBe('保存草稿')
    await first.locator('span').evaluate((el:Element)=>{el.textContent='重绘'})
    await expect.poll(()=>first.textContent()).toBe('保存草稿')
    await page.reload()
    await expect.poll(()=>first.textContent()).toBe('保存草稿')
    await page.goto('http://published.test/'+target.path)
    expect(await first.textContent()).toBe('提交')
    expect(await readFile(join(site,original.entry),'utf8')).toBe(html)
    expect(errors).toEqual([])
  } finally {
    await browser.close()
    await rm(directory,{recursive:true,force:true})
  }
})

