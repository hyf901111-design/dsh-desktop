import {afterEach,expect,it} from 'vitest'
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {strToU8,zipSync} from 'fflate'
import {buildFactoryRepository} from '../src/main/app-factory-build'

const sha='1a34567890123456789012345678901234567890', roots:string[]=[]
const npmLock=JSON.stringify({lockfileVersion:3,packages:{'':{name:'fixture'},'node_modules/vite':{resolved:'https://registry.npmjs.org/vite/-/vite-8.0.0.tgz',integrity:'sha512-fixture'}}})
function archive(files:Record<string,string>,comment=sha){
  const input=Object.fromEntries(Object.entries(files).map(([name,value])=>['example-'+sha+'/'+name,strToU8(value)]))
  const raw=Buffer.from(zipSync(input))
  raw.writeUInt16LE(comment.length,raw.length-2)
  return Buffer.concat([raw,Buffer.from(comment)])
}
async function fixture(extra:Record<string,string>={},comment=sha){
  const base=await mkdtemp(join(tmpdir(),'factory-build-test-'));roots.push(base)
  const cli=join(base,'tool','npm','bin','npm-cli.cjs'),bundleRoot=join(base,'bundles')
  await mkdir(join(cli,'..'),{recursive:true})
  await writeFile(cli,`const fs=require('node:fs');if(!process.argv.includes('--ignore-scripts'))process.exit(9);
    if(fs.existsSync('.npmrc'))process.exit(8);
    if(fs.existsSync('pnpm-lock.yaml') && !['--frozen-lockfile','--ignore-pnpmfile','--ignore-workspace'].every(flag=>process.argv.includes(flag)))process.exit(7);
    if(require(process.cwd()+'/package.json').dependencies.next) {
      fs.mkdirSync('node_modules/next/dist/bin',{recursive:true});
      fs.writeFileSync('node_modules/next/package.json','{"version":"15.5.29"}');
      fs.copyFileSync('compiler.cjs','node_modules/next/dist/bin/next');
    } else {
      fs.mkdirSync('node_modules/vite/bin',{recursive:true});
      fs.copyFileSync('compiler.cjs','node_modules/vite/bin/vite.js');
    }`)
  const source={'package.json':JSON.stringify({dependencies:{vite:'8'}}),'package-lock.json':npmLock,'.npmrc':'userconfig=private',
    'sources/index.html':'<!doctype html><title>真实入口</title><script type="module" src="./assets/app.js"></script>',
    'static/app.js':'document.body.dataset.ready="yes"','compiler.cjs':`const fs=require('node:fs'),path=require('node:path');const dest=process.argv.at(-1);
      fs.mkdirSync(path.join(dest,'assets'),{recursive:true});fs.copyFileSync('sources/index.html',path.join(dest,'index.html'));
      fs.copyFileSync('static/app.js',path.join(dest,'assets/app.js'));`,...extra}
  if('pnpm-lock.yaml' in extra)delete (source as Record<string,string>)['package-lock.json']
  const zip=archive(source,comment),urls:string[]=[]
  const request:typeof fetch=async(url)=>{
    urls.push(String(url))
    if(String(url).includes('codeload.github.com'))return new Response(new Uint8Array(zip))
    if(String(url).startsWith('https://api.github.com/'))return new Response('',{status:403})
    const line=sha+' HEAD\0symref=HEAD:refs/heads/main\n',length=(Buffer.byteLength(line)+4).toString(16).padStart(4,'0')
    return new Response('001e# service=git-upload-pack\n0000'+length+line+'0000')
  }
  const input={repository:'Owner/Example',bundleRoot,signal:new AbortController().signal,nodePath:resolve('node_modules/node/bin',process.platform==='win32'?'node.exe':'node')}
  return {bundleRoot,input,opts:{request,npmCliPath:cli,pnpmCliPath:cli},urls,source}
}
afterEach(async()=>{await Promise.all(roots.splice(0).map(path=>rm(path,{recursive:true,force:true})))})
const buildsInNativeSandbox = process.platform === 'darwin' ||
  (process.platform === 'linux' && process.env.EWORK_TEST_LINUX_FACTORY_SANDBOX === '1') ||
  (process.platform === 'win32' && process.env.EWORK_TEST_WINDOWS_FACTORY_SANDBOX === '1')
const sandboxed = it.skipIf(!buildsInNativeSandbox)

sandboxed('resolves public Git refs after a quota response, shares one build and reopens the exact offline multi-file snapshot',async()=>{
  const f=await fixture(),progress:string[]=[]
  const [a,b]=await Promise.all([buildFactoryRepository({...f.input,onProgress:line=>progress.push(line)},f.opts),buildFactoryRepository(f.input,f.opts)])
  expect(a).toEqual(b);expect(a).toMatchObject({repository:'owner/example',commit:sha,entry:'index.html',title:'真实入口',files:2})
  const dir=join(f.bundleRoot,'owner','example',sha)
  expect(await readFile(join(dir,'site','assets','app.js'),'utf8')).toContain('dataset.ready')
  expect(JSON.parse(await readFile(join(dir,'bundle.json'),'utf8'))).toEqual(a)
  expect(f.urls.filter(url=>url.includes('codeload'))).toHaveLength(1)
  expect(f.urls).toContain('https://github.com/owner/example.git/info/refs?service=git-upload-pack')
  expect(progress).toContain('正在离线构建 Vite 静态站点')
  const hit=await buildFactoryRepository({...f.input,revision:sha},{request:async()=>{throw Error('offline')}})
  expect(hit).toEqual(a)
})

sandboxed('keeps a private sentinel and loopback service inaccessible to the offline compiler',async()=>{
  const outside=await mkdtemp(join(tmpdir(),'factory-outside-'));roots.push(outside)
  const secret=join(outside,'sentinel');await writeFile(secret,'isolated fixture')
  let contacts=0;const server=createServer((_req,res)=>{contacts++;res.end('fixture')})
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  try{
    const port=(server.address() as {port:number}).port
    const compiler=`const fs=require('node:fs'),path=require('node:path');(async()=>{
      try{fs.readFileSync(`+JSON.stringify(secret)+`);throw Error('read outside')}catch(e){if(!['EACCES','EPERM','ENOENT'].includes(e.code))throw e}
      const res=await fetch('http://127.0.0.1:`+port+`').catch(()=>null);if(res)throw Error('external request');
      const dest=process.argv.at(-1);fs.mkdirSync(dest);fs.copyFileSync('sources/index.html',path.join(dest,'index.html'));
    })().catch(e=>{console.error(e.message);process.exitCode=1})`
    const f=await fixture({'compiler.cjs':compiler})
    expect((await buildFactoryRepository({...f.input,revision:sha},f.opts)).files).toBe(1)
    expect(contacts).toBe(0)
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()))}
})

sandboxed('rejects altered archive commits, unsafe source paths, output links and unlocked dependencies without publishing partial files',async()=>{
  for(const [extra,comment,message] of [
    [{},'2'.repeat(40),'提交版本'],
    [{'../wrong':'x'},sha,'无效路径'],
    ...(process.platform==='win32'?[[{'aux.txt':'x'},sha,'无效路径']]:[]),
    [{'package-lock.json':'{"lockfileVersion":3,"packages":{"node_modules/vite":{"resolved":"https://third-party.test/x","integrity":"sha512-no"}}}'},sha,'公共 npm'],
    [{'compiler.cjs':"const f=require('node:fs'),p=require('node:path'),o=process.argv.at(-1);f.mkdirSync(o);f[process.platform==='win32'?'linkSync':'symlinkSync'](p.resolve('sources/index.html'),p.join(o,'index.html'))"},sha,'不支持的文件']
  ] as [Record<string,string>,string,string][]){
    const f=await fixture(extra,comment)
    await expect(buildFactoryRepository({...f.input,revision:sha},f.opts)).rejects.toThrow(message)
    expect(await readdir(join(f.bundleRoot,'owner','example')).catch(()=>[])).toEqual([])
  }
})

sandboxed('cancels an active build and permits a clean retry',async()=>{
  const f=await fixture(),stop=new AbortController()
  const result=buildFactoryRepository({...f.input,revision:sha,signal:stop.signal,onProgress:line=>{
    if(line==='正在离线构建 Vite 静态站点')stop.abort()
  }},f.opts)
  await expect(result).rejects.toMatchObject({name:'AbortError'})
  const fresh=await buildFactoryRepository({...f.input,revision:sha},f.opts)
  expect(fresh.files).toBe(2)
})

sandboxed('accepts single-project pnpm v9 locks and validates the npm shrinkwrap when it takes precedence',async()=>{
  const pnpm=await fixture({'pnpm-lock.yaml':"lockfileVersion: '9.0'\nimporters:\n  .: {}\npackages:\n  vite@8.0.0:\n    resolution: {integrity: sha512-fixture}\n"})
  const progress:string[]=[]
  expect((await buildFactoryRepository({...pnpm.input,revision:sha,onProgress:line=>progress.push(line)},pnpm.opts)).files).toBe(2)
  expect(progress).toContain('正在安装锁定的 pnpm 依赖')
  const shrink=await fixture({'npm-shrinkwrap.json':'{"lockfileVersion":1}'})
  await expect(buildFactoryRepository({...shrink.input,revision:sha},shrink.opts)).rejects.toThrow('完整 package-lock')
})

it.skipIf(process.platform !== 'linux' || !buildsInNativeSandbox)(
  'starts the Linux font proxy once when the Next.js compiler forks a worker', async () => {
    const next = await fixture({
      'package.json': JSON.stringify({ dependencies: { next: '15.5.29' } }),
      'package-lock.json': JSON.stringify({
        lockfileVersion: 3,
        packages: {
          '': { name: 'fixture' },
          'node_modules/next': { resolved: 'https://registry.npmjs.org/next/-/next-15.5.29.tgz', integrity: 'sha512-fixture' }
        }
      }),
      'compiler.cjs': `const { fork } = require('node:child_process');
        const fs = require('node:fs');
        fork('./worker.cjs', [], { execArgv: [...process.execArgv] }).on('exit', code => {
          if (code !== 0) { process.exitCode = 1; return; }
          fs.mkdirSync('.next/standalone/.next', { recursive: true });
          fs.writeFileSync('.next/standalone/.next/BUILD_ID', 'next-worker-proof');
          fs.writeFileSync('.next/standalone/server.js', '/* fixture */');
        });`,
      'worker.cjs': 'if (process.execArgv.includes("-e")) process.exitCode = 1;'
    })
    const result = await buildFactoryRepository({ ...next.input, revision: sha }, next.opts)
    expect(result).toMatchObject({ runtime: 'next', files: 2 })
  }
)
