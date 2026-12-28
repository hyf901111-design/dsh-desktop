import { interfaceFields, type InterfaceField } from '../../shared/command-interface'
import { sameLabel } from './interface-sounds'

export const fields = {status:'状态',category:'分类',library:'页签',type:'类型'} as const
const modes = {status:'scheduled',category:'integrations',library:'knowledge',type:'scheduled'} as const
export const tabs = (Object.keys(interfaceFields) as InterfaceField[]).flatMap(field =>
  Object.values(interfaceFields[field]).map(label => ({label,field,mode:modes[field]})))
  .sort((a,b)=>b.label.length-a.label.length)

// A separate spoken step can arrive on the old page after navigation
// failed. Both admission and the missed-step guard must agree on the
// owning page. Only the verb may be a homophone. The role and the
// whole option must be literal members of exactly one public selector.
const choices = tabs.map(x=>x.label).join('|')
const linked = new RegExp(
  '^(?:然后再?|接着再?|再|下一步|接下来|随后)(?:请你?|帮我|给我|替我)?(?:在|把|将)?' +
  '(状态|类型|分类|页签|标签页?)(?:筛选[栏框]?)?(?:里面?|中|内)?' +
  '(选[择中]?|点选|切换?到|设为|设成|改成|改为|换成|[\\p{Script=Han}])(?:一下)?' +
  '('+choices+')(?:哈|啊|哦|吧|啦|呀|呗)?$', 'iu',
)

export function continuedSelection(raw:string){
  if(raw.length>50||/[\r\n?？]/u.test(raw))return
  const match=linked.exec(raw.replace(/[ ，,]/gu,'').replace(/[。.！!]$/u,''))
  if(!match)return
  const [,role,verb,label]=match
  if(verb!.length===1&&!sameLabel(verb!,'选'))return
  const field=role!.startsWith('标签')?'页签':role
  return tabs.find(t=>fields[t.field]===field&&t.label.toLowerCase()===label!.toLowerCase())
}
