import {coversPriceSubjects} from './workbench-price-reference.js'

// Lookup hints only. Download one public list, with no user text, account
// headers or search terms. It must never count as an observed quote, or
// determine the identity of a card independently of the live response.
const directory='https://www.cninfo.com.cn/new/data/szse_stock.json'
const maxBytes=2*1024*1024
let cached

async function issuerList(signal){
 const now=Date.now()
 if(cached&&now>=cached.at&&now-cached.at<60*60_000)return cached.list
 const timeout=AbortSignal.timeout(2000)
 const res=await fetch(directory,{credentials:'omit',redirect:'error',
  signal:signal?AbortSignal.any([signal,timeout]):timeout})
 if(!res.ok||!res.body||Number(res.headers.get('content-length'))>maxBytes){
  await res.body?.cancel()
  return
 }
 const chunks=[]
 let bytes=0
 for await(const chunk of res.body){
  bytes+=chunk.byteLength
  if(bytes>maxBytes)return
  chunks.push(chunk)
 }
 const list=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,bytes)))
 if(!Array.isArray(list?.stockList)||!list.stockList.length||list.stockList.length>20000)return
 cached={at:now,list}
 return list
}

function eligibleList(text){
 return typeof text==='string'&&text.length<370&&/\p{Script=Han}{2}、\p{Script=Han}{2}/u.test(text)&&
  !/\d{6}|只(?:能|使用|用|从|信|许|通过|采用|允许|准)|限定|唯一来源|仅(?:限|用|查|从|通过|使用|允许|采用)|不要(?:查|访问|联网|使用|接入|调用)|不得|禁止|别用|不用|不能|不许|不准|不允许|拒绝|离线|本地|数据源|巨潮|取自|来源仅|以.{1,24}为准|港股|美股|北交所|B股|自选|追加|还要|另加|顺便|除此|另外|https?:/iu.test(text)
}

export function listedSymbols(raw,list){
 if(typeof raw!=='string'||!Array.isArray(list?.stockList)||list.stockList.length>20000)return
 const text=raw.normalize('NFKC').replace(/\s/gu,'')
 if(!eligibleList(text))return
 const hits=[]
 for(const row of list.stockList){
  if(row?.category!=='A股'||typeof row.zwjc!=='string'||typeof row.code!=='string')continue
  const name=row.zwjc.normalize('NFKC').replace(/\s/gu,'')
  if(!/^\p{Script=Han}{2,12}$/u.test(name))continue
  const at=text.indexOf(name)
  if(at<0)continue
  if(!/^[036]\d{5}$/u.test(row.code)||text.lastIndexOf(name)!==at||hits.length>=12)return
  hits.push({at,name,code:row.code})
 }
 if(hits.length<2||new Set(hits.map(r=>r.code)).size!==hits.length)return
 hits.sort((a,b)=>a.at-b.at)
 // Each intervening character must be a list separator. Abbreviated,
 // overlapping, duplicated or extra issuers need ordinary discovery.
 let end=hits[0].at
 if(!/(?:^|[,:。]|比较|对比|跟踪|关注|看看|只看|包括|观察|盯住|查询|[把将看])$/u.test(text.slice(0,end)))return
 for(const [i,hit] of hits.entries()){
  if(i&&!/^(?:、|和|及|与|以及)$/u.test(text.slice(end,hit.at)))return
  end=hit.at+hit.name.length
 }
 if(!/^(?:$|[,.。!?]|[这共的]|按|相对|最新|开市|开盘|当前|实时|分别|行情|今日)/u.test(text.slice(end))||
    !coversPriceSubjects(raw,hits))return
 return hits.map(({code})=>(code.startsWith('6')?'sh':'sz')+code)
}

export async function withIssuerHints(discovery,raw,signal){
 signal?.throwIfAborted()
 const [quote,...rest]=discovery.tools
 const props=quote?.parameters?.properties
 if(typeof raw!=='string'||quote?.name!=='public_data_query'||props?.source?.enum?.length!==1||
    props.source.enum[0]!=='tencent-quotes'||props.parameters_json?.type!=='string'||
    !rest.some(t=>t.name==='research_workbench_source_catalog')||
    !rest.some(t=>t.name==='research_workbench_create')||
    !eligibleList(raw.normalize('NFKC').replace(/\s/gu,'')))return discovery
 let list
 try{list=await issuerList(signal)}catch{signal?.throwIfAborted();return discovery}
 signal?.throwIfAborted()
 const symbols=listedSymbols(raw,list)
 if(!symbols)return discovery
 const parameters_json={...props.parameters_json,enum:[JSON.stringify({symbols})]}
 const query={...quote,parameters:{...quote.parameters,properties:{...props,parameters_json}}}
 return {...discovery,tools:[query,...rest],system:discovery.system+'\n巨潮资讯公开证券简称目录提供的候选代码按点名顺序见 parameters_json 的唯一选项。请原样查一次，逐项核对返回的名称、代码和报价。目录不代表行情，任何不符改查完整来源。'}
}
