import {watchlistSelectionRequest} from './workbench-library.js'

// Scope one explicitly linked daily chart. Ambiguous windows, other markets,
// fixed studies and alternate sources keep the general planning flow.
export function equitySelectionScope(text){
 if(!watchlistSelectionRequest(text)||!/(?:自选股|个股|股票|[沪深]市|A股)/iu.test(text)||
    !/(?:日\s*K|日线|K\s*线)/iu.test(text)||
    /(?:复权|分时|分钟|小时|周\s*[K线]|月\s*[K线]|逐笔|叠加|同图|折线|均线|技术指标|RSI|BOLL|KDJ|MACD|指定|来源|固定|快照|指数|港股|美股|北交所|ETF|基金|期货|加密|报价源|腾讯|新浪|[A-Z]{3,}\b)/iu.test(text))return
 const windows=[...text.matchAll(/(?:近|过去的?|最近|前)\s*(\d+|[一二两三四五六七八九十]+)\s*(?:个\s*)?(交易日|自然日|日|天|周|月|年)/gu)]
 if(windows.length!==1||windows[0][2]!=='交易日')return
 const bars=Number(windows[0][1])
 if(!Number.isInteger(bars)||bars<1||bars>320)return
 return {bars,window:windows[0][0]}
}

// Use only the identities from one complete, host-observed response. Never
// persist the model's guesses, a historical price or a foreign key to a
// prior turn. Name-only aliases and partial results need ordinary resolution.
export function observedEquities(text,observed){
 const readings=observed?.filter(entry=>entry.tool==='public_data_query'&&entry.args?.source==='tencent-quotes')
 if(readings?.length!==1)return
 const {args,response}=readings[0]
 if(args.operation!=='query'||response?.sourceId!=='tencent-quotes'||!Array.isArray(response.records)||response.missingSymbols?.length)return
 let requested
 try{requested=JSON.parse(args.parameters_json).symbols}catch{return}
 if(!Array.isArray(requested)||!requested.length||requested.length>12||requested.length!==response.records.length||
    new Set(requested).size!==requested.length)return
 const symbols=[],compact=text.replace(/\s/gu,'')
 for(const symbol of requested){
  if(typeof symbol!=='string'||!/^(?:sh6|sz[03])\d{5}$/u.test(symbol))return
  const row=response.records.find(item=>item?.symbol===symbol)
  if(!row||row.code!==symbol.slice(2)||row.currency!=='CNY'||!Number.isFinite(row.price)||row.price<=0||
     typeof row.name!=='string'||!/^[\p{Script=Han}A-Za-z\d* -]{2,24}$/u.test(row.name))return
  const name=row.name.replace(/\s/gu,'')
  if(name.length<2||!compact.includes(name)&&!new RegExp('(?<![0-9])'+row.code+'(?![0-9])').test(text))return
  symbols.push({market:symbol.slice(0,2).toUpperCase(),code:row.code,name})
 }
 // A ticker explicitly supplied by the user must not disappear from the pair.
 if([...text.matchAll(/(?<!\d)([036]\d{5})(?!\d)/gu)].some(m=>!symbols.some(s=>s.code===m[1])))return
 // If an unresolved neighbor remains in a named enumeration, do not turn
 // a successful subset into a complete list. A normal source lookup can
 // still confirm abbreviations, renames and mixed markets.
 let unverified=compact
 for(const {name,code} of symbols)unverified=unverified.replaceAll(name,'\u0001').replaceAll(code,'\u0001')
 if(/(?:\u0001[、和及与/][^\u0001]|[^\u0001][、和及与/]\u0001)/u.test(unverified))return
 return symbols
}
