import { interfaceFields } from '../../shared/command-interface'

// Match a state and a kind in the same clause before expanding any
// shared modifier. “暂停的全局任务和完成的组件任务” has two answers,
// while “全局任务里暂停和完成的” shares one scope.
const states = {
  enabled: /(?:正在|在|还在)?运行(?:中|的|着|和|[啊呀呢吗？?]|$)|在运行|在跑|开着|开启|启用|进行中|(?:在|处于)工作状态|打开的|生效/u,
  paused: /暂停|已停|停着/u,
  completed: /完成|做完|干完|结束|跑完/u
}
const types = { global: /全局/u, component: /组件/u }
const negative = /(?:(?:没(?:有)?|未|不|非|排除|除去)(?:在|处于|已|正在|再)?(?:暂停|开启|运行|完成|结束|做完|跑完|组件|全局|生效|启用|开着|停着)|以外|除外|除了|之外)/u

function matches<K extends string>(patterns: Record<K,RegExp>, text: string) {
  return (Object.keys(patterns) as K[]).filter(key=>patterns[key].test(text))
}

export function taskFacets(text:string) {
  if(negative.test(text))throw Error('当前列表不支持反选，请指定要查看的状态或类型')
  return {states: matches(states,text), types: matches(types,text)}
}

export function taskGroups(text:string) {
  const all=taskFacets(text)
  if(!all.states.length||!all.types.length)return [...all.states,...all.types]
  const keys=new Set<string>()
  for(const clause of text.split(/[,，、。；;？?]|(?:还有|以及|和|跟|与|对比|相比)/u)){
    const local=taskFacets(clause)
    if(!local.states.length||!local.types.length)continue
    for(const state of local.states)for(const type of local.types)keys.add(state+'.'+type)
  }
  if(all.states.length===1||all.types.length===1){
    for(const state of all.states)for(const type of all.types)keys.add(state+'.'+type)
  }else{
    const pairs=Array.from(keys,key=>key.split('.'))
    if(all.states.some(key=>!pairs.some(([s])=>s===key))||all.types.some(key=>!pairs.some(([,t])=>t===key)))
      throw Error('请分别说明每个任务类型对应的状态')
  }
  return [...keys]
}

export const groupLabels:Record<string,string>={
  ...interfaceFields.status,...interfaceFields.type,on:'已启用',off:'未启用'
}
