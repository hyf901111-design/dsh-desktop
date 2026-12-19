import type { InterfaceList } from '../../shared/command-interface'
import { spokenOrdinal } from '../../shared/command-navigation'

const ordinal=/(倒数第?|最后|第|头|前)([1-9]\d?|[一二两三四五六七八九十]{1,3})(?:个|项|条|份|名|张|篇)/gu
export function asksPosition(text:string){
  return !!text.match(ordinal)&&/(?:查|看|哪|名字|名称|标题|叫|啥|什么|说说|告诉|报|念|读|列出|分别|是[谁啥哪]|有没有)/u.test(text)
}

// Ordinals in a question are reads, never a request to open or activate.
// Do not infer the last result from a truncated page.
export function positionedNames(text:string,group:InterfaceList){
  if(!asksPosition(text))return
  const positions=new Set<number>()
  for(const match of text.matchAll(ordinal)){
    const count=spokenOrdinal(match[2]!)
    if(!count||count>group.count)throw Error('当前结果只有 '+group.count+' 项，请确认序号')
    if(match[1]==='前'||match[1]==='头'||match[1]==='最后'){
      if(count>6)throw Error('一次最多读取六项，请缩小范围')
      const start=match[1]==='最后'?group.count-count:0
      for(let i=0;i<count;i++)positions.add(start+i)
    }else positions.add(match[1]==='第'?count-1:group.count-count)
  }
  if(positions.size>6)throw Error('一次最多读取六项，请缩小范围')
  if(!positions.size)return
  return [...positions].map(index=>{
    const name=group.names[index]
    if(!name)throw Error('请求的序号不在当前可读范围内，请先缩小筛选范围')
    return '第 '+(index+1)+' 项为'+name
  }).join('，')
}
