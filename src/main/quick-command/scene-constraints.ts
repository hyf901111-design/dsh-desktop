// A restriction must be a complete, independently addressable clause.
// A bare "别改" is a cancellation, never a removable filler. No label or
// numeric value is guessed here. The owner must prove the requested effect.
const roles = {
  width: /^(?:它的?|该(?:卡片|组件)的?)?宽度?$/u,
  height: /^(?:它的?|该(?:卡片|组件)的?)?高度?$/u,
  left: /^左[侧边](?:栏|边栏|屏|面板)?$/u,
  right: /^右[侧边](?:栏|边栏|屏|面板)?$/u,
  bottom: /^底部(?:面板|栏)?$/u,
  appearance: /^(?:界面|客户端)?(?:主题|外观)$/u,
  recent: /^(?:左[侧边]栏?的?)?(?:(?:会话|列表)的?(?:顺序|排序|显示方式)|最近使用的?(?:会话|列表|顺序)?)$/u,
  tabs: /^(?:右[侧边]的?)?(?:其他|其它|其余|别的)?(?:标签页?|页签|选项卡)$/u,
  sort: /^(?:文件|列表)?排序(?:方式)?$/u,
  sources: /^(?:文件)?来源(?:筛选)?$/u,
  formats: /^(?:文件)?格式(?:筛选)?$/u,
  status: /^(?:任务)?状态(?:筛选)?$/u,
  type: /^(?:任务)?类型(?:筛选)?$/u,
  categories: /^(?:其他|其余|其它|别的)(?:的)?分类$/u,
  list: /^(?:(?:刚才|之前|现有|当前|现在|原来)的?)?(?:筛选|过滤)(?:条件|设置)?$/u,
  query: /^(?:搜索词|搜索内容|关键词|搜索框里的内容)$/u,
  other: /^(?:其他|其它|其余|别的)(?:设置|条件|属性|字段|地方|部分|内容)?$/u,
}
export type Property = keyof typeof roles
const keep = '(?:别|不要|不用|不)(?:动|去动|改动?|去改|更改|乱(?:动|改|碰)|调整|碰|变|变化|换|清空|清掉|重置|管|关闭)'
const same =
  '(?:(?:就|还)?(?:维持|按|保持)(?:现在的?|目前的?|原来(?:的)?|当前的?|不变|原样|现状|原状|原值|原样不变)|照旧|不变)'
const unchanged = '(?:也|都|先|就|暂时|一律|可|千万|那边|这边){0,2}(?:' + same + '(?:' + keep + ')?|' + keep + ')'
const before = new RegExp('^' + unchanged + '(.{1,26})$', 'u')
const after = new RegExp('^(.{1,26}?)' + unchanged + '$', 'u')
export const politeStart = /^(?:现在|先|再|请你?|帮我|给我|顺便|麻烦你?|替我|把|将){0,7}/u
const politeEnd = /(?:吧|哈|呀|啊|呗|呢|哦|就行了?|就好|即可|就可以了|就这么操作|一下|[，,。!！]){1,4}$/u
const forbidden =
  /[？?]|怎么|为何|是否|还是|要不要|能不能|不对|取消|不要了|不弄|先停|撤销|算了|误操作|等会|过会|先等等|的话|如果|假如|要是|他说|她说|说过|说的|说要|建议|想过|本来|刚刚说|意思|同事|朋友|老板|叫我|让我|指令|发送|删除|密码|输入|授权|提交/u

function guards(raw: string): Property[] | undefined {
  const subject = after.exec(raw)?.[1] ?? before.exec(raw)?.[1]
  if (!subject) return
  const names = subject.split(/(?:和|与|以及|还有|、)/u).flatMap((name) => {
    if (/^(?:左右(?:两[边侧])?|两[边侧])的?(?:侧栏|栏|面板|侧边栏)$/u.test(name)) return ['左侧栏', '右侧栏']
    if (/^(?:宽高|高宽|宽度高度|高度宽度|尺寸)$/u.test(name)) return ['宽度', '高度']
    return [name]
  })
  const keys = Object.keys(roles) as Property[]
  const field = (name: string) => keys.find((k) => roles[k].test(name))
  const props = names.map(
    (name) => field(name) ?? field(name.replace(/(?:里的?|的)(?:现有|当前|原来)?(?:筛选|过滤|条件|设置){1,2}$/u, '')),
  )
  if (!props.length || props.length > 4 || props.includes(undefined) || new Set(props).size !== props.length) return
  return (props as Property[]).sort()
}

export function splitConstraint(raw: string) {
  if (raw.length > 106 || !/别|不|维持|原样|照旧|保持/u.test(raw) || forbidden.test(raw)) return
  const text = raw.normalize('NFKC').replace(/\s+/gu, '').replace(politeEnd, '')
  // Speech may arrive without punctuation. Try only complete restrictions
  // in a bounded suffix. The owner must still consume the whole body.
  for (let i = Math.max(2, text.length - 32); i < text.length - 2; i++) {
    const tail = text.slice(i)
    const body = text.slice(0, i).replace(/[,。]$/u, '')
    const keep = guards(tail.replace(/^[,。]?(?:但是?|可是|不过|然后)?/u, ''))
    if (
      !keep ||
      !body ||
      /别(?!的|分类)|不(?!同)|不是|没|保持|维持|照旧|拖到|点击|改名|标题|粘贴|写入|说/u.test(
        body.replace(/类别/gu, '分类'),
      )
    )
      continue
    return { body, keep }
  }
}

export function guardedSize(raw: string) {
  const parsed = splitConstraint(raw)
  if (!parsed) return
  const match =
    /^(.{1,40}?)(宽度?|高度?)(?:一起|分别|都)?(?:调整?|设(?:置)?|改|变|拉|增|缩)(大|小|高|宽|低|长|短)?(?:到|为|成)([1-9][0-9]{1,3}|[零一二三四五六七八九十百千两]{2,9})(?:个?像素|px)?$/u.exec(
      parsed.body.replace(politeStart, ''),
    )
  if (!match || /[,。！？?]|别|点击|先.+再|并且|不|或者|想|可能|想要|换掉/u.test(match[1]!)) return
  const axis: 'width' | 'height' = match[2]!.startsWith('高') ? 'height' : 'width'
  if (axis === 'height' ? match[3] === '宽' : /高|低/u.test(match[3] ?? '')) return
  if (!parsed.keep.every((k) => k === 'other' || k === (axis === 'height' ? 'width' : 'height'))) return
  const direction = match[3] ? (/大|宽|长|高/u.test(match[3]) ? 1 : -1) : 0
  const selected = /^(?:当前|现在)?(?:选中|选着|选好)的?/u
  const label = match[1]!.replace(selected, '').replace(/的$/u, '')
  if (!label || /^(?:这个|那个|当前|选中的?|这张|那张|这个卡片|这个组件|上面|下面|它)$/u.test(label)) return
  return { axis, label, amount: match[4]!, direction, selected: selected.test(match[1]!), keep: parsed.keep }
}
