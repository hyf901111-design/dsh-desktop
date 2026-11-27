// Maintainer rebuild: node scripts/build-app-factory-three.mjs /path/to/three-0.180.0.tgz
// Normal builds use the checked-in Brotli bundle and need no Three.js installation or network.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,writeFile,mkdir,rm,copyFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {brotliCompressSync,constants} from 'node:zlib'
import {build} from 'esbuild'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=join(root,'build','app-factory-libraries')
const manifest=join(root,'packages','dsh-research-task-runtime','app-factory-preview-library.json')
const library=JSON.parse(await readFile(manifest,'utf8'))
const archive=process.argv[2]
if(!archive)throw Error('请提供 npm 发布的 three-'+library.version+'.tgz。')
const digest=createHash('sha512').update(await readFile(archive)).digest('base64')
if(digest!==library.archiveSha512)throw Error('Three.js 归档校验不符。')
const work=await mkdtemp(join(tmpdir(),'odyssey-three-build-'))
try{
  const packageDir=join(work,'node_modules','three')
  await mkdir(packageDir,{recursive:true})
  execFileSync('tar',['-xzf',archive,'-C',packageDir,'--strip-components=1'])
  const {version}=JSON.parse(await readFile(join(packageDir,'package.json'),'utf8'))
  if(version!==library.version)throw Error('Three.js 版本不符。')
  const source=await readFile(join(directory,'three-entry.mjs'),'utf8')
  const {outputFiles}=await build({stdin:{contents:source,sourcefile:'three-entry.mjs',resolveDir:work},bundle:true,
    write:false,format:'iife',platform:'browser',target:'es2022',minify:true,legalComments:'inline'})
  const compressed=brotliCompressSync(outputFiles[0].contents,{params:{[constants.BROTLI_PARAM_QUALITY]:11}})
  library.sha256=createHash('sha256').update(compressed).digest('hex')
  library.compressedBytes=compressed.byteLength
  await writeFile(join(directory,library.file),compressed)
  await copyFile(join(packageDir,'LICENSE'),join(directory,'THREE-LICENSE.txt'))
  await writeFile(manifest,JSON.stringify(library,null,2)+'\n')
}finally{await rm(work,{recursive:true,force:true})}
