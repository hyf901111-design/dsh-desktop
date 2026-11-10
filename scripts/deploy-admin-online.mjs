import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createCloudflareDatabase} from '../services/admin-console/cloudflare.mjs'

const root=fileURLToPath(new URL('..',import.meta.url)),config=join(root,'services/admin-console/wrangler.jsonc'),cli=join(root,'node_modules/wrangler/bin/wrangler.js')
const status=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'})
if(status.trim())throw Error('源码工作区不干净，请先提交本次改动再部署')
const parsed=JSON.parse(readFileSync(config,'utf8'))
if(parsed.account_id!=='d5e49bcb8e44fb51208bd0023bb9ee01'||parsed.vars.ADMIN_ORIGIN!=='https://admin.evanarts.com'||parsed.routes[0].pattern!=='admin.evanarts.com'||parsed.name!=='ework-odyssey-admin')throw Error('线上管理台配置与已核实目标不一致')
const db=await createCloudflareDatabase()
if(!await db.prepare('SELECT id FROM admin_accounts WHERE username=? AND disabled=0').bind('admin').first())throw Error('独立管理员尚未初始化')
const secrets=join(homedir(),'Library/Application Support/EWork Odyssey Admin/online/worker-secret.json')
if(!/^[a-f0-9]{64}$/.test(JSON.parse(readFileSync(secrets,'utf8')).ADMIN_CSRF_SECRET))throw Error('部署密钥文件无效')
const options={cwd:root,env:{...process.env,CLOUDFLARE_ACCOUNT_ID:parsed.account_id,CI:'true'},stdio:'inherit'}
execFileSync(process.execPath,[cli,'deploy','--config',config],options)
execFileSync(process.execPath,[cli,'secret','bulk',secrets,'--config',config],options)
console.log('管理台部署与私密配置完成；请继续执行公开入口和独立登录验收。')
