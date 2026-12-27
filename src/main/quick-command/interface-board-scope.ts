import { spokenOrdinal } from '../../shared/command-navigation'
import type {
  CanvasInspection as Board,
  CanvasNodeSummary as Card,
} from '../../../packages/dsh-research-task-runtime/canvas-actions.js'

const words = (raw: string) => raw.normalize('NFKC').replace(/[\s,。!、]/gu, '')
const request =
  /^(?:哎|嗯|啊|[哎诶爱]?对了|那个|请问|麻烦你?|请你?|帮我|给我|我想知道|看看|看一?下|查一?下|说一?下|告诉我|核对一?下|确认一?下|现在|目前|这会儿){0,6}/u
const rank =
  /^(?:(?:这个|当前|整[个张]|这张|我的)?(?:研究)?(?:看板|画板|画布)[里中上]?的?)?(选中|圈选)?(?:的)?(?:这|那|全部|所有|一共)?(?:些|([一二两三四五六七八九十1-9]\d?)?[块张个])?(?:组件|卡片|卡块)?(?:里[面头]?|离|中|当中|里面的)?(?:哪一?[个张块]|谁)(?:组件|卡片|卡)?(?:是|的)?(宽度|高度|占地|面积)?(最宽|最窄|最高|最矮|面积最大|面积最小|最大|最小)(?:的)?(?:它|他|这张|那张)?(?:还有|以及|顺便|跟我说|告诉我)?(?:它|他|这张|那张)?(?:具体|到底|实际)?(?:是|有|占|的|多少|多|宽|高|大小|面积|尺寸|像素|几个|几|叫|什么|名字|名称|度|来着|呢|啊|呀|哈){0,14}$/u
// Rank a closed set of live nodes. Keep ties for reads. This projection
// deliberately exposes neither a write address nor a generated selector.
export function boardRanking(raw: string) {
  if (raw.length > 92) return
  const body = words(raw).replace(/[?]/gu, '').replace(request, '')
  if (!/卡片|看板|组件|卡块|画布|选中|圈选|哪一?张/u.test(body)) return
  const m = rank.exec(
    body.replace(
      /((?:宽度|高度|占地|面积)?(?:最宽|最窄|最高|最矮|面积最大|面积最小|最大|最小))的?(?:那一?张)?(?:卡片|组件)?是(哪一?[个张块]|谁)(?:卡片|组件|卡)?/u,
      '$2$1',
    ),
  )
  if (!m) return
  const label = m[4]!
  const metric = (m[3] ?? '') + label
  const keys = [/宽|窄/u.test(metric), /高|矮/u.test(metric), /面积|占地/u.test(metric)]
  if (keys.filter(Boolean).length !== 1) return
  const axis = keys[0] ? 'width' : keys[1] ? 'height' : 'area'
  return { selection: !!m[1], count: m[2] ? spokenOrdinal(m[2]) : undefined, axis, least: /窄|矮|小/u.test(label) }
}

export function projectRank(view: Board, raw: string, local: string | undefined, name: (n: Card) => string) {
  const intent = boardRanking(raw)
  if (!intent) return
  const peer = local ? boardRanking(local) : intent
  if (
    !peer ||
    peer.selection !== intent.selection ||
    peer.axis !== intent.axis ||
    intent.least !== peer.least ||
    peer.count !== intent.count
  )
    throw Error('没有确认比较的范围和项目，请指定要比较的卡片')
  const nodes = intent.selection ? view.nodes.filter((n) => view.selectedIds.includes(n.id)) : view.nodes
  if (
    !nodes.length ||
    (intent.selection && nodes.length !== view.selectedIds.length) ||
    (intent.count !== undefined && intent.count !== nodes.length)
  )
    throw Error('当前可核实的卡片数量与所说的不符，请说明比较范围')
  const measure = ({ bounds: b }: Card) =>
    intent.axis === 'width' ? b.width : intent.axis === 'height' ? b.height : b.width * b.height
  const value = (intent.least ? Math.min : Math.max)(...nodes.map(measure))
  const winners = nodes.filter((n) => measure(n) === value)
  const property = intent.axis === 'width' ? '宽度' : intent.axis === 'height' ? '高度' : '面积'
  const size = value + (intent.axis === 'area' ? ' 平方像素' : ' 像素')
  const titles = winners.slice(0, 6).map(name).join('、') + (winners.length > 6 ? '等 ' + winners.length + ' 张' : '')
  return (
    (intent.selection ? '选中的 ' : '这 ') +
    nodes.length +
    ' 张卡片中，' +
    property +
    (intent.least ? '最小' : '最大') +
    '的是' +
    titles +
    (winners.length > 1 ? '，并列' : '') +
    '，' +
    size
  )
}

// An immediately preceding multi-card edit is a valid referent for
// "those N". Its actual membership is checked by the receipt owner.
export function receiptQuestion(raw: string) {
  if (raw.length > 96) return
  const text = words(raw).replace(/\?/gu, '').replace(request, '')
  const m =
    /^((?:刚才|刚刚|刚|上一步|上次)(?:你|我)?(?:调整?|修改|改|设置?)(?:完|好|过|了)?的?)?(?:这|那)([一二两三四五六1-6]?)(?:张|块|个)(?:卡片|卡块|组件|卡)?的?(?:现在|目前|当前|分别|各自)?(?:是|的)?(宽度?|高度?|尺寸|大小|多大|多高|多宽|标题|名称|名字)(?:跟|和|还有|与|及)?(高度?|宽度?)?(?:各自|分别|各|个)?(?:是|有|为)?(?:多少|什么|啥|几个像素|多大|多高|多宽)?(?:来着|哈|啊|呀|呢)?(?:还|也|顺便|另外|再|帮我|看看|查下|看下){0,3}((?:会不会|是否|有没(?:有)?|会)?(?:跟|和|与)?(?:旁边|相邻|别的|其他)?(?:的)?(?:卡片|组件)?(?:重叠|遮挡|盖住|挡住|压到|压住)(?:旁边|相邻|其他|别的)?的?(?:卡片|组件)?(?:了|没|吗|啊|呀)?)?$/u.exec(
      text,
    )
  if (!m || (!m[1] && (!m[2] || spokenOrdinal(m[2]) < 2))) return
  if (!/多少|啥|什么|多[大宽高]|会不会|是否|有没有|吗|呢|[？?]/u.test(raw)) return
  const title = /名字|名称|标题/u.test(m[3]!)
  return '刚才修改的那' + (m[2] ?? '') + '张卡片的' + (title ? '标题' : '尺寸') + '是多少' + (m[5] ? '有没有重叠' : '')
}

// A check of a named field does not assert that its value is correct.
// Read back the current value. Leave an explicit number or an edit for
// the precise equality question and edit parsers.
export function boardFieldCheck(raw: string) {
  if (raw.length > 96) return
  const text = words(raw).replace(/[?]/gu, '').replace(request, '')
  if (!text.endsWith('对不对')) return
  if (
    !/^(?:[左右][上下](?:角|方|边)?的?(?:那|这)?一?[块张个]?(?:卡片|组件|卡)?的?(?:现在|目前)?(?:标题|名称|名字|宽度?|高度?|尺寸|大小|叫啥|叫什么)(?:是多少|叫什么|是啥)?(?:以及|跟|还有|和|再|另外)?){1,4}对不对$/u.test(
      text,
    )
  )
    return
  return text.slice(0, -3) + '是多少'
}

// Consume a keep-other-fields clause only after one fully delimited
// board title assignment. The original spelling (including spaces in
// quotes) goes back to the existing title validator and two-read check.
export function boundedTitle(raw: string) {
  if (raw.length > 140) return
  const body = raw.trim().replace(/[。!！]+$/u, '')
  const suffix =
    /[\s，,。]?(?:别的|其[他它余])(?:的)?(?:卡片|组件|内容|地方|部分|设置|尺寸|字段)?(?:也|都|先|一律)?(?:别动|不用动|别碰|别改|不变|保留|不动|保持不变|照旧|不要改|不要动)[啊哦哈呀吧]?$/u.exec(
      body,
    )
  if (!suffix) return
  const head = body.slice(0, suffix.index).trim()
  const cleaned = head.replace(/\s+/gu, '')
  const match =
    /^(?:请你?|帮我|就|给我|先|只|把|将){0,6}(?:[左右][上下](?:角|方|边)?|(?:当前|正|已经?)?(?:选中|圈选)|第[一二两三四五六七八九十0-9]{1,2})(?:的)?(?:那|这)?(?:一?[个张块])?(?:卡片|卡块|组件|卡)?的?(?:标题|名称|名字)(?:改成|改为|换成|设为|改叫|设置为)[：:]?(?:“[^”]+”|「[^」]+」|"[^"]+"|《[^》]+》|[\p{L}\p{N}·_-]{1,54})$/u.exec(
      cleaned,
    )
  if (
    !match ||
    /如果|假如|不对|算了|等等|改口|不要|先别|别[动碰改]|取消|撤[销回]|然后|并且|同时|先停|暂停|停一下|执行|删除|发送|支付|打开|关闭|密码/u.test(
      cleaned,
    )
  )
    return
  return head
}

// An undo with an explicit cardinality is a constraint on a single
// receipt. It may never pop multiple operations to satisfy that count.
export function groupUndo(raw: string) {
  if (raw.length > 96) return
  const s = words(raw)
    .replace(/^(?:麻烦你?|请你?|先|帮我|给我|只|把|将|就){0,6}/u, '')
    .replace(
      /(?:之前|前面|原来|先前)(?:的)?(?:标题|改名|更名|重命名)(?:那一?步|操作|的操作)?(?:都|先|就)?(?:别碰|别动|不变|保留|保留着|留着|不要动|不用改)[哈啊哦吧]?$/u,
      '',
    )
  const m =
    /^(撤[销回掉消]|还原)?(?:一下)?(?:刚才|刚刚|刚|上一步|上次)(?:的)?(?:给|把|将)?(?:那|这)?([两二三四五六2-6])(?:张|个|块)(?:卡片|组件)?(?:的)?(?:一起|同时|都|一并|批量)(?:做的)?(调整?|修改|改|设|设置|掉)(宽度?|高度?)(?:的)?(?:那一?步|那一?次)?(?:操作|改动|设置|修改)?(?:给我)?(撤[销回掉消]|还原)?(?:一下|哈|啊|哦|吧)?$/u.exec(
      s,
    )
  if (!m || !!m[1] === !!m[5]) return
  return {
    count: spokenOrdinal(m[2]!),
    field: m[4]!.startsWith('宽') ? ('width' as const) : ('height' as const),
    exact: m[3] !== '掉',
  }
}

// Treat a role and its value separately. Literal titles are never sent
// through the homophone or numeric normalization used for geometry.
// Keep the name verb separate from 名称/名字 when ASR omits the
// pause after 改改. Preserve the whole field, title and any veto.
export function cornerTitlePhrase(raw:string) {
  if(raw.length>136||/[\r\n?？]/u.test(raw))return
  const phrase=/^((?:[嗯诶哎嘿哦啊喂欸](?:对[了啦]?)?[，,。]?)?(?:赶紧|马上|快点?|赶快|直接)?(?:请你?|麻烦你?|帮我|替我|给我)?[把将])(([左右][上下](?:角|方|边)?)的?[这那]?(?:[一1]?[张个块])?(?:卡片|组件|卡块))(?:(改改|改一改|改一下|改下)[，,]?((?:主?标题|名称|名字)[，,]?(?:改成|改为|换成|设为).+)|(改一?个名字?)[，,]?叫(?:做|作)?(.+))$/u.exec(raw)
  if(!phrase||phrase[4])return phrase
  // In a spoken 改个名叫… the naming verb implies 标题. Keep the
  // full address and the verb for live-title collision checks, and
  // leave the literal value to the ordinary two-reading validator.
  return [...phrase.slice(0,4),phrase[6],'标题改为'+phrase[7]]
}
export function boardRename(raw:string) {
  if(raw.length>116||/[?？吗呢]/u.test(raw))return
  const split=cornerTitlePhrase(raw)
  if(split)return split[1]!+split[2]!+split[4]+'，'+split[5]
  const subject=/^(?:请你?|麻烦你?|帮我|给我|现在|先|就|只|直接|把|将|给){0,7}((?:(?:我|已经?|正|当前|刚才|被){0,3}(?:选中|圈选)(?:项)?|[左右][上下](?:角|方|边)?|(?:倒数)?第[一二两三四五六七八九十0-9]{1,3})(?:的|这个|那个|那张|这张|块|张|个){0,3}(?:卡片|卡块|组件|卡)?)\s*(?:改名|更名|重命名)(?:成|为|叫做?|叫作|改成|到)\s*[:：]?\s*(.{1,84})$/u.exec(raw.trim().replace(/[。！!]+$/u,'').replace(/^[,，]/u,''))
  if(!subject||/刚才|之前|改名|附带|还有|也改|不要|别|其实|反悔|然后|算了|等[等下]|改口|撤|停一|不对|再[给把将]|没说|说了|先不|的样子|如果|取消|顺便|并且|执行|例如|复制|启动|一键|确认|新建|还是|的时候|建议|已经|不行|算啦|正在|完了|算不算/u.test(subject[2]!))return
  const part=subject[1]!.replace(/^已经/u,'已')
  return part+'的标题改为'+subject[2]!
}
