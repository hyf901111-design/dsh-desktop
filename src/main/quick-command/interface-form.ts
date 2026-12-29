import { interfaceFields, type InterfaceChange } from '../../shared/command-interface'
import { knowledgeFormats, knowledgeSources, type KnowledgeFilter } from '../../shared/knowledge-library'
import { safeViewReport, splitReadback } from './interface-clauses'
import { sameLabel, syllables } from './interface-sounds'

// The only fast search operation has a fixed empty value. Do not
// reinterpret a keyword, a filter reset or an editor instruction here.
const searchScope = '(?:当前(?:列表)?|插件中心|定时任务|任务列表)的?'
const searchBox = '(?:' + searchScope + '(?:关键[字词]|检索词)|(?:' + searchScope + ')?搜索(?:词|关键[字词]|[框栏]' +
  '(?:[里中]?(?:(?:刚刚?|之前)?(?:输入|填入?|打)的|的?)(?:文字|字|内容|关键[字词]))?))'
const emptySearch = new RegExp('^(?:请你?|麻烦你?|帮我|给我|替我|劳驾|顺手|先|再|现在){0,3}(?:清[空除掉]' + searchBox +
  '|(?:把|将)?' + searchBox + '都?(?:给我|帮我)?清(?:[空除掉了]|干净))(?:吧|呗|哈|就行)?[。.!！]?$', 'u')
// The only deletable object is text inside the current input. No
// names, search results, stored keywords or history may be targeted.
export function eraseCurrentInput(raw:string) {
  return raw.length<=40&&/^(?:好了?[，,]?)?(?:请你?|麻烦你?|帮我|给我|替我)?(?:把|将)(?:搜索词|搜索[框栏](?:里|中)(?:的)?(?:字|文字|内容|搜索词|关键字|关键词))(?:删掉|清掉|抹掉|擦掉)(?:吧|呗|就行)?[。.!！]?$/u.test(raw.replace(/ /gu,''))
}
export function searchResetTarget(raw: string) {
  if(eraseCurrentInput(raw))return 'current'
  if (raw.length > 48 || !/搜|关键[字词]|检索词/u.test(raw)) return
  const text = raw.replace(/ /gu, '')
  // A deictic reference to the previous search has no new keyword.
  // Require a directive or a separate instruction to retain the filters.
  const prior=/^((?:请你?|帮我|给我|替我|麻烦你?|把|将){0,3})(?:刚才|刚刚|先前|之前|上次)我?搜(?:索)?(?:过|了)?的(?:那|这)?(?:个?词|个关键[字词]|几个字|些字|关键[字词]|搜索词)(?:都|给我|帮我)?(?:清[了掉除空]|擦掉|抹掉|去掉)(?:吧|就行|呗)?([，,]?(?:其他|其它|别的|剩下的)(?:的)?(?:选项|条件|筛选|筛选条件)(?:都|给我|帮我|先)?(?:留着|保留|照旧|不动|保持不变))?[。.!！]?$/u.exec(text)
  if(prior&&(prior[1]||prior[2]))return 'current'
  if (!emptySearch.test(text)) return
  return text.includes('插件中心') ? 'integrations' : /定时任务|任务列表/u.test(text) ? 'scheduled' : 'current'
}
export function fixedSearchReset(raw: string, mode?: string) {
  const target = searchResetTarget(raw)
  return (mode === 'scheduled' || mode === 'integrations') && (target === 'current' || target === mode)
}

// The vocabulary is provided by the client, not learned from the current
// document, a row title or a model response. Each positive assignment
// must resolve to one field and an offered value. The parser consumes
// the entire edit prefix; optional readback cannot supply a missing field.
type Option = { name: string; id: string }
type Field = { roles: string[]; values: Option[]; clear?: boolean }
type Schema = Record<string, Field>
function options(labels: Record<string, string>) {
  return Object.entries(labels).map(([id, name]) => ({ id, name }))
}
const all = [
  { id: 'all', name: '全部' },
  { id: 'all', name: '所有' },
  { id: 'all', name: '不限' },
]
const tasks = {
  type: {
    roles: ['筛选类型', '任务类型', '类型筛选', '类型'],
    values: [...options(interfaceFields.type), ...options({ component: '组件', global: '全局' }), ...all],
  },
  status: { roles: ['筛选状态', '任务状态', '状态筛选', '状态'], values: options(interfaceFields.status) },
}
const integrations = {
  category: { roles: ['分类', '标签页', '选项卡', '页签', '栏目', '分区'], values: options(interfaceFields.category) },
}
const knowledge = {
  sources: {
    roles: ['文件来源', '来源筛选项', '来源筛选', '来源'],
    values: [...options(knowledgeSources), ...all],
    clear: true,
  },
  formats: {
    roles: ['文件格式', '格式筛选项', '格式筛选', '格式'],
    values: [...options(knowledgeFormats), ...options({ excel: '表格', ppt: '演示文稿' }), {id:'ppt',name:'演示文档'}, {id:'ppt',name:'幻灯片'}, ...all],
    clear: true,
  },
  sort: {
    roles: ['排序方式', '排序条件', '排序'],
    values: options({ updatedAt: '更新时间', size: '文件大小', name: '文件名' }),
    clear: true,
  },
}
const schemas: Record<string, Schema> = { scheduled: tasks, integrations, knowledge }
export function spokenFields(surface: string) {
  return Object.hasOwn(schemas, surface) ? schemas[surface] : undefined
}
const fillers =
  /^(?:请你?|先|再|麻烦你?|劳驾|顺手|帮忙|帮我|替我|给我|现在|当前|在|这[里儿]|这个|列表里|那|嗯|把|将|把这|任务列表里|知识库里|的|[，,。]){0,8}/u
const unsafe =
  /如果|假如|假设|[他她我你]说|之前|建议|怎么|教我|比如|不想|不要|先不|禁止|算了|取消|撤[回销]|等等|等下|(?<![分特识区级差])别(?!的)|删|执行|[发转][出去给到送]|打开|创建|修改|启用一下|暂停一下|安装|下载|更新一下|添加|密码|验证码|支付|授权|运行一下|提交|桌面|屏幕/u
const effect =
  /^(?:[,，。!?！;；、]*)(?:然后|之后|再|顺[便带]|并且|并|也|帮我|给我|替我|接着|请|最后){0,5}(?:读|看|查|数|念|报|说说|列|听|统计|告[诉知]|检查|核实|核对|确认|盘点|汇总|比较|显示|还有多少|有多少|多少|几[个份条项]|剩[几多]|是否|是不是)/u
const followEdit =
  /[改换切调](?:动|成|为|到|下|回|排序|来源|格式|分类)|设为|选[择到上]|重置|恢复|撤|搜|排序为|只看|只留|筛出|筛选出|清除|清空|点击|输入|调整|开启一下|下载|上传|写入|同步|打开|运行一下|创建|删除|暂停一下|[关开]掉|把.+?设/u
type Cell = { field: string; id: string; direction?: string }
type Reading = { cells: Cell[]; report: string; exact: boolean; witness?: AssignmentWitness; from?: string; requiresPeerConnector?: boolean; verifiedOption?:string }
const verbs = ['筛选', '筛', '切换', '换', '调', '切', '改', '设', '设置', '调整', '选择', '选']
const prepare = /^(?:(?:至|成|到|回|为)(?:(?:只|仅)(?:选择?|看|保留|留下?))?|选到|改为|换成|设为|切到|切回|调成|选择|选)/u
// A homophone may corroborate the same complete action from the other
// transcript. It can never authorize a change on its own.
function at(text: string, offset: number, name: string) {
  const actual = text.slice(offset, offset + name.length)
  if (actual.toUpperCase() === name.toUpperCase()) return { end: offset + name.length, exact: true }
  if (name.length >= 2 && actual.length === name.length && sameLabel(actual, name))
    return { end: offset + name.length, exact: false }
}

// In a radio group, a literal option can itself identify the field. Keep
// this proof separate from an exact match. It cannot authorize a typed
// command, a reset, a compound instruction or a dictated string.
type AssignmentWitness = { literal: string; explicit: boolean }
type Match = { cell: Cell; end: number; exact: boolean; witness?: AssignmentWitness }

function next(text: string, schema: Schema) {
  const matches: Match[] = []
  for (const [field, { roles, values, clear }] of Object.entries(schema)) {
    for (const role of roles) {
      if (clear && text.startsWith('重置' + role)) {
        matches.push({ cell: { field, id: 'all' }, end: role.length + 2, exact: true })
      }
      const first = at(text, 0, role)
      for (const word of verbs) {
        const posAfterRole = first?.end ?? 0
        const verb = at(text, first && text.startsWith('先', posAfterRole) ? posAfterRole + 1 : posAfterRole, word)
        if (!verb) continue
        const middle = first ? undefined : at(text, verb.end, role)
        const pos = middle?.end ?? verb.end
        const literal = text.slice(pos).match(prepare)?.[0]
        const prep = literal ?? ['为', '成', '到'].find((token) => sameLabel(text.slice(pos, pos + 1), token))
        // "改格式为 PDF", "格式选 PDF", "切到 PDF 格式".
        if (!prep && !/选|切/u.test(word)) continue
        for (const { name, id } of values) {
          const value = at(text, pos + (prep?.length ?? 0), name)
          if (!value) continue
          const trailing = first || middle ? undefined : at(text, value.end, role)
          const bound = first ?? middle ?? trailing
          if (!bound) continue
          let end = trailing?.end ?? value.end
          const direction =
            field === 'sort'
              ? text.slice(end).match(/^(?:升序|降序|从大到小|从小到大|从新到旧|从旧到新)/u)?.[0]
              : undefined
          if (
            direction &&
            ((/大小|小到大|大到小/u.test(direction) && id !== 'size') ||
              (/新|旧/u.test(direction) && id !== 'updatedAt'))
          )
            continue
          if (direction) end += direction.length
          const identifiesField =
            !bound.exact &&
            verb.exact &&
            value.exact &&
            !!prep &&
            !direction &&
            id !== 'all' &&
            name.length >= 2 &&
            !Object.entries(schema).some(
              ([other, group]) => other !== field && group.values.some((option) => sameLabel(option.name, name)),
            )
          matches.push({
            ...(identifiesField && { witness: { literal: [role, first ? 'before' : middle ? 'after' : 'last', word, prep, name].join(':'), explicit: !!literal } }),
            cell: { field, id, ...(direction ? { direction } : {}) },
            end,
            exact: verb.exact && bound.exact && value.exact && prep === literal,
          })
        }
      }
    }
  }
  const top = matches.sort((a, b) => b.end - a.end || Number(b.exact) - Number(a.exact))[0]
  if (!top || matches.some((m) => m.end === top.end && (m.cell.id !== top.cell.id || m.cell.field !== top.cell.field)))
    return
  return top
}
// Resolve an option by a literal label in the closed set exposed by
// the view, optionally qualified by a field. Bare "全部" is ambiguous.
function enumValue(raw: string, schema: Schema) {
  const text = raw.toUpperCase()
  const matches: { cell: Cell; exact: boolean }[] = []
  for (const [field, { roles, values }] of Object.entries(schema)) {
    if (field === 'sort') continue
    for (const { id, name } of values) {
      if (id === 'all') continue
      const literal = name.toUpperCase()
      const cell = { field, id }
      if (text === literal) matches.push({ cell, exact: true })
      // A role can be corroborated phonetically by the other reading.
      // The option itself must be literal. Neither transcript may invent
      // a source, a filter or a value beyond the schema.
      for (const role of roles) {
        const suffix = text.startsWith(literal) ? text.slice(literal.length).replace(/^的/u, '') : ''
        const prefix = text.endsWith(literal) ? text.slice(0, -literal.length) : ''
        if (sameLabel(suffix, role) || sameLabel(prefix, role))
          matches.push({ cell, exact: suffix === role || prefix === role })
      }
    }
  }
  return matches.length === 1 ? matches[0] : undefined
}

function replacement(text: string) {
  return /^(?:去掉|除去|排除|撤掉)(.{1,16}?)(?:的?任务|筛选)?(?:改成|再|然后)?(?:仅|只)(?:显示|看|保留|留下?)(.{1,16}?)(?:的?任务)?(?:吧|就行)?$/u.exec(
    text.replace(/[,，。]/gu, ''),
  )
}

const jointSelection =
  /^(?:(?:同时|一起|一并)[,，。]?)?(?:选[择中]?|筛选|筛出|勾选)(.{1,55}?)(?:来筛选?|来过滤|进行筛选|进行过滤|作为筛选条件|筛选出来|一起筛选?)$/u

const formatAndSource =
  /^(?:(?:同时|一起|一并)[,，。]?)?(?:筛选?|过滤)(?:成|为|出(?!来?的))(.{1,55}?)(?:的(?:资料|文件)?|文件)?$/u

// A task type and a state are independent radio groups on a single page.
// Permit connectors between them only inside an explicit filter command.
// A sounded label requires its literal counterpart on the other transcript.
function taskSelection(text: string): Reading | undefined {
  const target = /^(?:切换|切|换)(.{0,3}?)到(.{4,11})$/u.exec(text)
  if (target && ['', '功能页', '页面', '列表'].some((key) => sameLabel(target[1]!, key))) {
    for (const label of ['视图界面', '视图', '列表', '页面']) {
      const tail = target[2]!.slice(-label.length)
      if (!sameLabel(tail, label)) continue
      const option = enumValue(target[2]!.slice(0, -label.length).replace(/的$/u, ''), tasks)
      if (option)
        return {
          cells: [option.cell],
          report: '',
          exact: option.exact && ['', '功能页', '页面', '列表'].includes(target[1]!) && label === tail,
        }
    }
  }
  const match =
    /^(?:筛选出?|筛出|只看|只显示|仅显示|过滤出)(.{2})(?:类(?:别)?|任务)?(\p{Script=Han})(?:面|的)?(?:现在|目前|当前)?(?:处于|是|为|在)?(?:已)?(开启|暂停|完成)(?:状态)?(?:的)?(?:定时)?任务$/u.exec(
      text,
    )
  if (!match) return
  const type = tasks.type.values.find(({ id, name }) => id !== 'all' && sameLabel(match[1]!, name))
  const status = tasks.status.values.find(({ name }) => name === '已' + match[3])
  if (!type || !status || !['里', '中', '内'].some((key) => sameLabel(match[2]!, key))) return
  return {
    cells: [
      { field: 'type', id: type.id },
      { field: 'status', id: status.id },
    ],
    report: '',
    exact: type.name === match[1],
    requiresPeerConnector: !['里', '中', '内'].includes(match[2]!),
  }
}

function enumSelection(text: string, schema: Schema): Reading | undefined {
  // Removing an old radio choice and making a new one is a single
  // assignment. Never simulate it by clearing unrelated fields.
  const replace = schema === tasks && replacement(text)
  if (replace) {
    const before = enumValue(replace[1]!, schema),
      after = enumValue(replace[2]!, schema)
    if (!before || !after || before.cell.field !== after.cell.field || before.cell.id === after.cell.id) return
    return { cells: [after.cell], from: before.cell.id, report: '', exact: before.exact && after.exact }
  }
  if (schema === integrations) return
  if (schema === tasks) {
    const selection = taskSelection(text)
    if (selection) return selection
  }
  const joint = jointSelection.exec(text) ?? (schema === knowledge ? formatAndSource.exec(text) : null)
  if (!joint) return
  // Prefer list separators. Only collapse ASR pauses inside a single
  // closed-set operand when they cannot delineate separate options.
  const cells: Cell[] = []
  let exact = true
  for (const operand of joint[1]!.split(/、|以及|还有|并且|跟|和|与|加上/u)) {
    let parts = operand.split(/[,，。]/u).map((p) => enumValue(p, schema))
    if (parts.length > 1 && parts.some((p) => !p)) parts = [enumValue(operand.replace(/[,，。]/gu, ''), schema)]
    for (const part of parts) {
      if (
        !part ||
        cells.length === 6 ||
        cells.some((c) => c.field === part.cell.field && (schema !== knowledge || c.id === part.cell.id))
      )
        return
      cells.push(part.cell)
      exact = exact && part.exact
    }
  }
  return { cells, exact, report: '' }
}

const sortFields = {
  updatedAt: ['更新时间', '更新日期', '修改时间', '日期', '时间'],
  size: ['文件大小', '大小', '文件体积', '体积'],
  name: ['文件名称', '文件名', '名称'],
}
const sortDirections = {
  updatedAt: ['从早到晚', '从晚到早', '从旧到新', '从新到旧', '由早到晚', '由晚到早'],
  size: ['从小到大', '从大到小', '由小到大', '由大到小'],
  name: [] as string[],
}
// A spoken "keep the rest" is an invariant on one field assignment,
// not a global retraction. Parse a complete order and direction, never
// remove the suffix from a general instruction.
// Resolve a relative priority ("smallest last", "newer first") to one
// existing field and direction. A stated key has to agree with the
// comparison. Any extra predicate, question or action invalidates it.
export function relativeOrder(text:string): Reading | undefined {
  const match=/^(?:文件|列表)?(?:(?:排序|顺序)(?:方式)?(?:调一?下|调整一?下|换一?换|改一?改)?)?(?:按(?:照)?(?:文件)?(大小|体积|更新(?:时间)?|日期)(?:排序|排列|排)?)?(?:让|把|给我)?(?:文件)?(?:最|比较|更|较)?([大小新旧])(?:的)?(?:文件|资料|文档)?(?:优先)?(?:排|放|摆|靠)(?:在|到)?(?:最)?([前后])(?:面|边|头)?(?:去)?(?:[哈哦吧啊])?(?:(?:别的|其[他它余])(?:的)?(?:限制|筛选(?:条件)?|条件|选项)(?:都|先|也)?(?:不动|不变|保持不变|别动|别改|不要动|不用动|照旧|保留))?(?:哈|哦|啊|就好|就行)?$/u.exec(text)
  if(!match||!/文件|文档|资料|排序|顺序|按/u.test(text))return
  const size=/大|小/u.test(match[2]!)
  if(match[1]&&/大小|体积/u.test(match[1])!==size)return
  const ascending=/小|旧/u.test(match[2]!)===(match[3]==='前')
  return {cells:[{field:'sort',id:size?'size':'updatedAt',direction:ascending?'升序':'降序'}],exact:true,report:''}
}
export function retainedOrder(raw: string): Reading | undefined {
  const text = raw
    .normalize('NFKC')
    .replace(/[\s，,。！!]/gu, '')
    .replace(fillers, '')
  const relative=relativeOrder(text)
  if(relative)return relative
  const m =
    /^(?:文件|列表)?(?:(?:排序|顺序)(?:方式)?(?:换成|改成|改为|换乘|调成|切到)(?:按(?:照)?)?|按(?:照)?)(.{2,6}?)(.序|从.到.|由.到.)(?:排(?:序|列|一下)?)?(?:别的|其[他它](?:的|条件|筛选|设置)?|剩下的)(?:都|先|保持)?(?:不动|不变|保持不变|照旧|保留|别动)(?:哈|哦|啊|就好|就行)?$/u.exec(
      text,
    )
  if (!m) return
  const direction = ['升序', '降序'].find((label) => sameLabel(m[2]!, label)) ?? m[2]!
  const result = ordered('改为按' + m[1] + direction + '排序')
  return result && { ...result, exact: m[2] === direction && !text.includes('换乘') }
}

// A scoped undo is independent of the sort key. Reversible only when
// the current revision still matches a receipt with a verified prior order.
export function retainedSortUndo(raw: string) {
  if (raw.length > 96) return false
  const text = raw
    .normalize('NFKC')
    .replace(/[\s，,。！!]/gu, '')
    .replace(fillers, '')
  // Both verb-first “撤回上一步的排序” and object-first “把上一步的排序撤掉”
  // refer to a single field. No other words may be removed from the guard.
  const normalized=text.replace(/^(?:把|将)?((?:上一步|上次|刚才|刚刚|最近)的?(?:文件|列表)?(?:排序|顺序)(?:调整|动作|操作|变动|改动)?)(?:给我|先|只)?(撤[销掉回]|还原|恢复)(?:掉)?/u,'$2$1')
  const undo =
    /^(.)?(?:撤[销掉回]|还原|恢复)(?:一下)?(?:最近|刚才|刚刚|刚|上次|上一步)(?:改|换|切|调|设置|调整)?(?:过|好|完)?的?(?:文件|列表)?(?:排序|顺序)(?:调整|动作|操作|变动|改动)?/u.exec(
      normalized,
    )
  if (!undo || (undo[1] && undo[1] !== '就' && !sameLabel(undo[1], '只'))) return false
  const guard = normalized
    .slice(undo[0].length)
    .replace(/^(?:就行|即可|就好)/u, '')
    .replace(/^(?:之前|刚才|原先|现有|目前)的?(?=筛选|过滤|格式|来源|搜索词)/u, '')
    .replace(/[呀哦哈啊呗吧]$/u, '')
  const keep =
    /^(?:把)?((?:其[他它]|别的|原来|当前)?(?:选[好中]的?)?(?:条件|筛选条件|筛选|范围|格式|来源|类型|搜索词)(?:.(?:格式|来源|类型|搜索词))?)(?:的?(?:筛选)?条件)?(?:的|要|得|都|给我|继续|先){0,3}(.+)$/u.exec(
      guard,
    )
  if (!keep) return false
  const fields = keep[1]!.match(/(?:筛选条件|筛选|格式|来源|类型|搜索词)(.)(?:格式|来源|类型|搜索词)/u)
  if (fields && !['和', '与', '及', '跟', '、'].some((s) => sameLabel(s, fields[1]!))) return false
  if (!fields && /(?:条件|筛选|范围).+(?:格式|来源|类型|搜索词)/u.test(keep[1]!)) return false
  return /^(?:不动|不变|保持不变|照旧|保留|留着|别动)$/u.test(keep[2]!) || sameLabel(keep[2]!, '留着')
}

// The sort key in an undo is a precondition on the last receipt,
// never an instruction to choose a new direction.
export function undoSortField(raw:string){
  const text=raw.normalize('NFKC').replace(/[\s，,。！!]/gu,'')
  const m=/^(?:请你?|麻烦你?|帮我|给我|把|将|就|先){0,5}(?:上次|刚才|刚刚|上一步)的?按(?:照)?(.{2,6}?)(?:排序|排列)(?:的)?(?:操作|那步|那一步|调整)?(?:给我|给)?(?:撤销|撤回|撤掉|还原)(?:掉|一下)?(?:哈|吧|哦|呀)?$/u.exec(text)
  return m&&(Object.keys(sortFields) as (keyof typeof sortFields)[]).find(field=>sortFields[field].includes(m[1]!))
}

function ordered(text: string): Reading | undefined {
  const sort =
    /^(?:换|改|切换|调|选择|采用|使用)(?:一?个|为|成|到)?(.)照?(.{1,9})(从.{1,2}到.|由.到.|升序|降序)(?:的)?(?:排(?:序|列)|顺序)(?:方式)?$/u.exec(
      text,
    )
  if (!sort || !sameLabel(sort[1]!, '按')) return
  for (const id of Object.keys(sortFields) as (keyof typeof sortFields)[]) {
    if (!sortFields[id].includes(sort[2]!)) continue
    const direction = sort[3]!
    if (!/^[升降]序$/u.test(direction) && !sortDirections[id].includes(direction)) return
    const ascending = /升序|早到晚|旧到新|小到大/u.test(direction)
    return {
      cells: [{ field: 'sort', id, direction: ascending ? '升序' : '降序' }],
      exact: sort[1] === '按',
      report: '',
    }
  }
}

// A filtering verb followed by a visible radio label is a field
// assignment even without a spoken field name. A trailing count is a
// postcondition, never permission to skip the assignment.
// Partial ASR and the recording gate share this parser. An unbound field
// is data, not a thrown exception until execution validates the full turn.
function directFilter(raw:string,schema:Schema):Reading|'unbound'|undefined{
  if(schema===integrations||!raw.includes('筛'))return
  const parts=splitReadback(raw)
  if(parts&&(followEdit.test(parts.report)||!safeViewReport(parts.report)))return
  const head=(parts?.head??raw).replace(/[\s,，。！!]/gu,'').replace(fillers,'')
  const match=/^(.{0,1})(?:筛选出|筛选|筛出|筛)(.+?)(?:哈|啊|哦|呀|就好|就行)?$/u.exec(head)
  if(!match)return
  const prefix=match[1]!
  const exact=['','只','仅','就'].includes(prefix)
  if(!exact&&!sameLabel(prefix,'只'))return
  if(schema===knowledge) {
    // "All files where X is Y" quantifies matching rows, it does not
    // request clearing the other facet or selecting the "all" option.
    // Roles and values must belong to the same client field.
    const descriptor = match[2]!
      .replace(/^(?:所有|全部)(?:的)?/u, '')
      .replace(/的?(?:知识库(?:中的?|里面?的?)?)?(?:文件|文档|资料)$/u, '')
    const eq = /^(.*?)(?:为|是|等于|属于)(.+)$/u.exec(descriptor)
    const term = enumValue(eq?.[2] ?? descriptor, schema)
    if (term?.exact && (!eq || !eq[1] || schema[term.cell.field]!.roles.includes(eq[1])))
      return { cells: [term.cell], exact, report: parts?.report ?? '' }
    // A long spoken option can land on the same homophone twice. Only
    // compare whole labels in a closed choice with an explicit predicate.
    // Require a literal connector and the same full second reading. Short
    // media nouns, keywords, and free-form fields are never corrected here.
    if (exact && /的(?:知识库)?(?:文件|文档|资料)$/u.test(match[2]!)) {
      const matches = Object.entries(schema).flatMap(([field, definition]) =>
        field === 'sort'
          ? []
          : definition.values.flatMap(({ id, name }) => {
              if (name.length < 4 || !/^\p{Script=Han}+$/u.test(name)) return []
              const spoken = descriptor.slice(-name.length),
                connector = descriptor.at(-name.length - 1)
              const role = descriptor.slice(0, -name.length - 1)
              if (
                !connector ||
                (role && !definition.roles.includes(role)) ||
                !['是', '为'].some((c) => sameLabel(c, connector)) ||
                !name.endsWith(spoken.slice(-2)) ||
                !sameLabel(name, spoken)
              )
                return []
              return [{ field, id, spoken, connector }]
            }),
      )
      if (matches.length === 1) {
        const { field, id, spoken, connector } = matches[0]!
        return {
          cells: [{ field, id }],
          exact: false,
          verifiedOption: spoken,
          requiresPeerConnector: !['是', '为'].includes(connector),
          report: parts?.report ?? '',
        }
      }
    }
    if (eq && eq[1]) return 'unbound'
    // Two different facets can qualify one noun. Bind both independently
    // to literal menu choices, regardless of their order in speech.
    const words = match[2]!
      .replace(/(?:(?:所有|两个|这两个|全部)?(?:过滤|筛选)条件(?:都|一起|同时)?(?:给我|要)?(?:生效|用上|应用))$/u, '')
      .replace(/(?:的?文件|文档)$/u, '')
    const pair = words.split(/的|和|以及|跟|与/u)
    if (pair.length !== 2) return
    const values = pair.map((word) => enumValue(word, schema))
    const cells = values.flatMap((v) => (v?.exact ? [v.cell] : []))
    if (cells.length !== 2 || cells[0]!.field === cells[1]!.field) {
      if (words.includes('的') && cells.length) return 'unbound'
      return
    }
    return { cells: cells.sort((a, b) => a.field.localeCompare(b.field)), exact, report: parts?.report ?? '' }
  }
  const label=match[2]!.replace(/^(已开启|已完成|已暂停)的?任务$/u,'$1')
  const bound=enumValue(label,schema)
  if(!bound||bound.cell.id==='all'||!bound.exact)return
  return {cells:[bound.cell],exact,report:parts?.report??''}
}
// Only remove a filter when the object is explicitly a filter, the
// surviving dimension is different, and its value is a known option.
// No file operation can be represented in the returned cells.
function replaceFacet(raw: string): Reading | undefined {
  if (raw.length > 100) return
  const text = raw.normalize('NFKC').replace(/\s+/gu, '').replace(fillers, '')
  const match =
    /^(?:删掉|去掉|移除|清除|重置|撤掉)(?:文件)?(来源|格式)(?:的)?(?:筛选(?:条件)?|条件|过滤器?),?(?:再|然后)?(?:仅|只|就)(?:保留|留下?|看)(?:文件)?(来源|格式)(?:是|为|等于)([\p{L}]{2,14}?)(?:的?(?:条件|筛选))?(?:吧|呗|就好|就行)?[。!]?$/u.exec(
      text,
    )
  if (!match || match[1] === match[2]) return
  const dimension = match[2] === '格式' ? 'formats' : 'sources'
  const entry = enumValue(match[3]!, knowledge)
  if (!entry?.exact || entry.cell.field !== dimension) return
  const reset = { field: dimension === 'formats' ? 'sources' : 'formats', id: 'all' }
  return { cells: [entry.cell, reset].sort((a, b) => a.field.localeCompare(b.field)), exact: true, report: '' }
}

// An unsupported source is a request for clarification, even when a
// later part of the utterance would be a perfectly valid sort.
export function unsupportedFileSource(raw: string) {
  if (raw.length > 116) return
  const text = raw.normalize('NFKC').replace(/\s+/gu, '').replace(fillers, '')
  const match =
    /^(?:加(?:一个|上|个)|选(?:择|中)?|限定)?(?:文件)?来源(?:筛选)?(?:是|为|用|改成|设为|选为|换成)([\p{L}\d_-]{1,24}?)(?=,|然后|接着|再按|[。!]|$)/u.exec(
      text,
    )
  if (!match) return
  const value = match[1]!.replace(/(?:的?文件|吧|呗|就行)$/u, '')
  if (
    !value ||
    /^(?:全部|不限|所有|上传|生成|自己上传|用户上传|对话生成|我上传的)$/u.test(value) ||
    enumValue(value, knowledge)?.cell.field === 'sources'
  )
    return
  return '文件来源可选' + Object.values(knowledgeSources).join('、') + '，当前筛选和排序已保留'
}

// These short forms omit the field name. They may use the local pair
// only with the exact option visible on the already selected page. The
// original utterance still has to pass the normal UI planner on commit.
export function visibleListSwitch(raw: string, mode?: string) {
  const option = literalListSwitch(raw,mode)
  return option && option.field + '.' + option.value
}

// Field-first and item-first commands inside the plugin center.
// Match the entire request against a visible category, never the name
// of a plugin to launch or an unrelated option on another page.
function addressedCategory(body: string) {
  const text = body.replace(/^(?:(?:嗯|哎|嘿|你|请你?|麻烦你?|快(?:一?点)?吧?|帮我|赶紧|直接|现在就?),?){0,4}/u, '')
    .replace(/(?:吧|呗|呀|啦)$/u, '')
  const label =
    /^(?:把|将)?插件中心(?:里|中|内)?的?(?:分类|类别)(?:切换?[到回]|换[到成]|改[为成]|选中?|调[到成])(.+)$/u.exec(text)?.[1] ??
    /^(?:我(?:想要?|要))?(?:在|从)?(?:分类|类别)(?:里面?|那里|那边|这里|下|中|内)?[,]?(?:我(?:想要?|要))?(?:给我|帮我|请你?|帮忙|直接|就){0,3}(?:选(?:上|中|择)?|点(?:开|选)?|看)(?:一下)?(?:那个|这个)?[,]?(.+)$/u.exec(text)?.[1] ??
    /^(.+?)[这那]一?[类项栏][,]?(?:给我|帮我|替我|直接)?选(?:上|中)$/u.exec(text)?.[1]
  if (label) return Object.entries(interfaceFields.category)
    .find(([id, title]) => id !== 'all' && title.toLowerCase() === label)?.[0]
}

// Reuse the exact same field/value on final resolution. Otherwise the
// generic “标签” readback can mistake a list tab for the right side pane.
type ListSwitch = Extract<InterfaceChange,{field:'status'|'type'|'category'|'library'}>
const resetMenu = /^(?:把|将)?(?:任务)?(状态|类型|来源|类别|分类|优先级),?(?:先|现在|直接)?(?:你?[帮给替]我)?(?:显示|换成|改成|恢复[到成]|切回)(全部(?:状态|类型)?)[吧呀呗]?$/u

function optionBody(raw: string) {
  return raw.normalize('NFKC').replace(/ /gu,'').toLowerCase()
    .replace(/^(?:(?:请你?|帮我|帮忙|替我|给我|麻烦你?|劳驾|先|再|然后|现在|接着|接下来|顺手|来吧|赶紧),?){0,4}/u,'')
    .replace(/[。.!]$/u,'')
}

export function mismatchedTaskReset(raw: string) {
  const body=raw.length<=48 && optionBody(raw)
  return !!body && resetMenu.test(body) && !displayedTaskOption(body)
}

// Match the entire option on the scheduled list. "全部" without
// its owner is ambiguous between two different menus.
function displayedTaskOption(body: string): ListSwitch | undefined {
  const reset=resetMenu.exec(body)
  if (reset) {
    if (reset[1]==='状态' && reset[2]!=='全部类型') return {field:'status',value:'all'}
    if (reset[1]==='类型' && reset[2]==='全部类型') return {field:'type',value:'all'}
    return
  }
  // “类型就用组件任务” selects an option on the current list.
  const assignment=/^(?:把|将)?(?:任务)?(状态|类型),?(?:就用|放在|先用)(已完成|已开启|已暂停|全部|全局任务|组件任务|全部类型)[吧呀呗]?$/u.exec(body)
  if (assignment) {
    const field=assignment[1]==='类型'?'type':'status'
    const option=Object.entries(interfaceFields[field]).find(([,label])=>label===assignment[2])
    if (option) return {field,value:option[0]} as ListSwitch
    return
  }
  const front=/^(已(?:经)?(?:完成|暂停|开启))的(?:那些|这几条|那几条|任务)?,?(?:请你?|给我|帮我|替我)(?:筛选?出来|看看|看一下|显示出来)[呀吧呗]?$/u.exec(body)
    ?? /^(?:我)?只想看(已(?:经)?(?:完成|暂停|开启))的(?:那些|那几条|任务)?[呀吧呗]?$/u.exec(body)
  if (front) return taskStatusLabel(front[1]!)
  const show=/^(?:快点?|赶紧|麻烦你?)?(?:帮我|给我)?(?:只?看(?:看|一?下)?|只显示|只留)(已(?:经)?(?:完成|暂停|开启))的(?:那些|这几条|那几条|任务)[吧呀呗]?$/u.exec(body)
  if(show) return taskStatusLabel(show[1]!)
}

export function taskStatusLabel(label: string) {
  const name = label.replace(/^已经/u,'已')
  for(const value of ['enabled','paused','completed'] as const)
    if(interfaceFields.status[value]===name) return {field:'status' as const,value}
}

export function literalListSwitch(raw: string, mode?: string): ListSwitch | undefined {
  if (raw.length > 48 || /[\r\n?？]/u.test(raw)) return
  const field = mode === 'scheduled' ? 'status' : mode === 'knowledge' ? 'library' :
    mode === 'integrations' ? 'category' : undefined
  if (!field) return
  const body = optionBody(raw)
  if (field === 'status') {
    const option = displayedTaskOption(body)
    if (option) return option
  }
  if (field === 'category') {
    const value = addressedCategory(body)
    if (value) return { field, value } as ListSwitch
  }
  const direct = /^(切换?[到回]|换[到回]|选回|调成|我要看),?(.+)$/u.exec(body)
  const object = /^(?:把|将)(.+?),?打开$/u.exec(body)?.[1]
  const target = direct?.[2] ?? object
  const status = field === 'status' && /^(?:筛选|只看)(.+)的任务$/u.exec(body)?.[1]
  if (!target && !status) return
  for (const [value,title] of Object.entries(interfaceFields[field])) {
    const label = title.toLowerCase()
    if (value !== 'all' && status === label) return {field,value} as ListSwitch
    if (!target?.startsWith(label)) continue
    // "打开全部" or a bare file/category name can refer to arbitrary
    // content. Require a literal tab or column for those word orders.
    const role = target.slice(label.length)
    const explicit = /^(?:[这那](?:一?个|一)?)?(?:标签页?|选项卡|页签)$|^[这那]一?(?:栏|页)$/u.test(role)
    if (!explicit) {
      if (value === 'all' || object || direct?.[1] === '我要看') continue
      if (!role && direct?.[1] === '选回') continue
      if (role && !/^[这那](?:一?个)?选项$|^[这那]一?项$/u.test(role) &&
          !(field === 'category' && role === '分类')) continue
    }
    return {field,value} as ListSwitch
  }
}

// A literal device instruction and the exact public label are required.
// A second reading may differ in one verb syllable OR the redundant tab
// role, never both. Only the caller can attest to the live list and slot.
export function listedSpelling(local: string, mode?: string) {
  const choice = literalListSwitch(local,mode)
  if (!choice) return
  const compact = (text:string) => text.normalize('NFKC').toLowerCase().replace(/[ ,]/gu,'').replace(/[。.!]$/u,'')
  const text = compact(local)
  const label = Object.entries(interfaceFields[choice.field]).find(([id])=>id===choice.value)?.[1].toLowerCase()
  if (!label) return
  const at = text.indexOf(label)
  if (at <= 0) return
  const before=text.slice(0,at), end=at+label.length
  const after=text.slice(end)
  const postfix=after.endsWith('打开')?'打开':''
  const role=after.slice(0,after.length-postfix.length)
  if (!/^(?:[这那](?:一?个|一)?)?(?:标签页?|选项卡?|页签|分类)$|^[这那]一?[栏项页]$/u.test(role)) return
  const verb=/(?:切换?[到回]|换[到回]|选回)$/u.exec(before)?.[0]
  const corroborates=(a:string,b:string,limit:number)=> a!==b &&
    !/[别不没停算撤退发问谁哪吗呢么改删关再等搜]/u.test(b) &&
    [...a].filter((ch,i)=>ch!==b[i]).length<=limit && sameLabel(a,b)
  return (peer:string)=>{
    if (peer.length>50 || /[\r\n?？]/u.test(peer)) return false
    const other=compact(peer)
    if (text.length!==other.length || other.slice(at,end)!==label) return false
    if (other.startsWith(before) && other.endsWith(postfix))
      return corroborates(role,other.slice(end,other.length-postfix.length),2)
    if (!verb || !other.endsWith(after)) return false
    const from=at-verb.length
    return other.startsWith(text.slice(0,from)) && corroborates(verb,other.slice(from,at),1)
  }
}

// Within the plugin center a switch can name the tab without saying
// 分类. An explicit launch, location or page name still belongs to navigation.
export function categorySwitch(raw: string) {
  if (raw.length > 44 || /[\r\n?？]/u.test(raw)) return
  const hit = /^(?:(?:请你?|麻烦你?|帮我|给我|替我|先|再|然后|现在|接着|顺手),?){0,4}(?:切换?[到回]|换到|换回)(插件|技能|应用|mcp)(?:吧|呗)?[。.!]?$/iu.exec(
    raw.normalize('NFKC').replace(/ /gu,''),
  )
  if (!hit) return
  const label = hit[1]!.toLowerCase()
  const keys = Object.keys(interfaceFields.category) as (keyof typeof interfaceFields.category)[]
  return keys.find(key => interfaceFields.category[key].toLowerCase() === label)
}

// A visible dropdown is enough to start recognition. Only an explicit
// type field and an entire known option qualify for the fixed form.
function typeMenuWords(raw: string) {
  if (!raw.includes('下拉') || raw.length > 56 || /[\r\n?？]/u.test(raw)) return
  const words = raw.normalize('NFKC').replace(/ /gu,'').replace(/[。.!]$/u,'')
    .replace(/^(?:(?:请你?|麻烦你?|帮我|给我|替我|顺手|先|再|接下来|然后|现在)[,。]?){0,4}/u,'')
  const match = /^(?:在|从)((?:任务)?类型)?(?:[这那]个)?下拉(?:框|菜单)(?:里(?:面)?|中|内)(?:选择|选中|选|挑)(?:一下)?(\p{Script=Han}{0,4})$/u.exec(words)
    // The field itself can head the imperative. Dropping 把 must
    // still leave a named type menu, never just "那个下拉框".
    ?? /^(?:把|将|(?=(?:任务)?类型))((?:任务)?类型)?(?:[这那]个)?下拉(?:框|菜单)(?:切换?[到成]|改[为成]|调整?[到成为]|设(?:置)?[为成]|换成)(\p{Script=Han}{0,4})$/u.exec(words)
    ?? /^(?:我(?:这边)?(?:得|想|要)(?:看全|看全部),?)?[把将]?((?:任务)?类型),?(?:[这那]个)?下拉(?:框|菜单)?(?:切换?[回到]|换[回成]|改[成为]|调[回到])(全部类型|组件任务|全局任务)$/u.exec(words)
  if (match) return {named:!!match[1], value:match[2]!, phrase:match[1] ? words.replace(match[1],'') : words}
}
export function typeMenuPrefix(phrase: string) {
  const menu = typeMenuWords(phrase)
  return !!menu && Object.values(interfaceFields.type).some(label => label.startsWith(menu.value))
}

const filterLabels = (['status','type','category'] as const)
  .flatMap(field => options(interfaceFields[field]).map(({name,id}) => ({name,field,id})))
  .sort((a,b) => b.name.length - a.name.length)
function selectorField(role: string) {
  return role.endsWith('类型') ? 'type' : role.endsWith('状态') ? 'status' : 'category'
}
// In “全局任务，类型那一栏就选这个”, 这个 refers back to the sole
// literal option in this utterance. Never fill the slot from a prior
// turn, the current selection, a row name or a detached second sentence.
function frontedFilter(words: string): Cell | null | undefined {
  if (!/(?:这一?[个项]|选[上中])$/u.test(words)) return
  const text = words.replace(/^mcp/iu,'MCP')
  const option = filterLabels.find(({name}) => text.startsWith(name))
  if (!option) return
  const rest = text.slice(option.name.length)
  const suffix = /^(?:的?[那这]一?个)?((?:任务)?类型|(?:任务)?状态|分类|类别),?(?:直接|帮我|给我?|替我)?选[上中]$/u.exec(rest)
  if (suffix) {
    const field = selectorField(suffix[1]!)
    return option.field === field ? {field,id:option.id} : null
  }
  const head = /^,?(?:麻烦你?|请你?|帮我|给我|替我)?(?:把|在|从)?((?:任务)?类型|(?:任务)?状态|分类|类别),?(.+)$/u.exec(rest)
  if (!head) return
  const field = selectorField(head[1]!)
  const noun = /^(?:[那这]一?[栏项]|[这那]边|筛选[栏框]|(?:[那这]个)?下拉(?:框|菜单))/u.exec(head[2]!)?.[0] ?? ''
  if (option.field !== field || (noun.includes('下拉') && field !== 'type')) return null
  const tail = head[2]!.slice(noun.length)
  if (!/^(?:里(?:面)?|中|内)?,?(?:请|帮我|给我|替我)?(?:就|直接)?(?:选择?|选中|挑|改成|换成|设为)这一?[个项]$/u.test(tail)) return
  return {field,id:option.id}
}

// Two readings may punctuate a particle followed by an immediate
// imperative differently. Keep both sides of that boundary until they
// have been compared. A final question, a task action or another
// selector is not part of this single-field request.
const urgentChoice=/([吧呗])(?:现在就|马上就?|立刻|立即)(?:做|办|切换?|切过去|换过去)$/u
const selectorLead=/^[你您](?=[把将]|帮我|给我|替我)/u
export function urgentTaskChoice(raw:string) {
  const text=raw.replace(/[ ，,]/gu,'').replace(/[。!！]$/u,'')
  if(!urgentChoice.test(text))return
  const command=text.replace(urgentChoice,'').replace(selectorLead,'')
  if(literalTaskAssignments(command)?.length===1)return command
}
function confirmedTaskSelector(device:string,hosted:string) {
  if(!/[?？]/u.test(device)&&device===hosted.replace(/([吧呗])\?/u,'$1')){
    const command=urgentTaskChoice(device)
    if(command)return command
  }
  if(device!==hosted)return
  const all=/^(?:现在|先)?(?:(?:帮我看|给我看|我想看|我要看|让我看)(?:所有|全部)的?|我(?:想要?|要)(?:全看看|全看一看|看全))(?:[把将])?(?=任务(?:状态|类型))/u
  // A spoken menu can be followed by a restatement of the one value.
  // Require two literal readings and a field-specific option. Never
  // infer a second selector or clear the user's query.
  const display=/^((?:任务)?(?:状态|类型))(?:给我?|帮我)?筛选?一?下(?:吧|呗|嘛)?我(?:现在|这次)?只(?:想|要)看(\p{Script=Han}{2,4})$/u.exec(device)
  const imperative=/^我(?:想要?|要)在((?:任务)?(?:状态|类型))筛选(?:里|中)(?:选|选择|选中)(\p{Script=Han}{2,4})你(?:直接|现在就|马上)?(?:帮我|给我)(?:做|切过去|换过去)吧?$/u.exec(device)
  const stated=display??imperative
  if(stated){
    const command=stated[1]+'选'+stated[2]
    if(literalTaskAssignments(command)?.length===1)return command
    return
  }
  const target=device.replace(all,'')
  const body=target.replace(/[啦呀]$/u,'')
  const command=body.replace(selectorLead,'')
  if(device===command)return
  const cells=literalTaskAssignments(command)
  if(cells?.length===1&&(target===device||cells[0]!.id==='all'))return command
}

// Read conversational choices as complete assignments to the selector
// actually named in this turn. No inferred field, row, search, toggle
// or action survives a missing value. A second clause must consume a
// different task selector on the same screen.
function spokenMenuChoice(words:string, mode:string) {
  const prefix=/^(?:嗯|哦|啊|好|嘿|喂|哎|嗨|对了|助手|搭档|请[你您]?|麻烦[你您]?|[你您]?(?:帮我|给我|替我)|快点儿?[啊呀]?|快|赶紧|现在|直接|立刻|先|顺手){0,5}/u
  const tag=/(?:吧|呗|嘛|呀|啊|哈)?(?:好[了啦]|就[好行][了啦嘞]?|即可|麻烦一起选好)?$/u
  const role=/^(?:在|从|把|将)?((?:任务)?(?:类型|状态)|分类|类别)(?:筛选[栏框]?|[这那](?:一?[栏项]|[边儿里]|个)|下拉(?:框|菜单)?|里(?:面)?|中|内)?/u
  const choose=/^(?:先|就|只|还|也|直接|麻烦[你您]?|[你您]?(?:给我|帮我|替我)){0,3}(?:选[择上中]?|点|挑|筛选?|改[成为到]|切换?[为成到]|换[成到]|设(?:置)?[为成]|调整?[为成到])(?:一下|下|一?个|成|为|到)?/u
  let rest=words.replace(prefix,'').replace(tag,'')
  const result:string[]=[]
  const seen=new Set<string>()
  while(rest && seen.size<2){
    if(seen.size)rest=rest.replace(/^(?:啊|嘛|呀)?(?:再|然后再?|同时|并且|接着)?/u,'')
    const field=role.exec(rest)
    if(!field)return
    const key=selectorField(field[1]!)
    if(seen.has(key)||(mode==='integrations')!==(key==='category'))return
    const verb=choose.exec(rest.slice(field[0].length))
    if(!verb)return
    rest=rest.slice(field[0].length+verb[0].length)
    const matches=filterLabels.filter(o=>o.field===key&&rest.startsWith(o.name))
    if(matches.length!==1)return
    const label=matches[0]!.name
    rest=rest.slice(label.length).replace(/^[这那]一?[项个]/u,'')
    result.push((key==='category'?'分类':key==='status'?'状态':'类型')+'选'+label)
    seen.add(key)
  }
  if(!rest&&result.length)return result.join('，')
}

// A single public selector has a closed set of values. Keep this grammar
// independent of row names and search strings. A null result means a
// selector was explicitly assigned but its value belongs to no such field.
// The same speaker can frame a field change as a polite question, or
// restate the urgency after a pause. Compare the complete action and
// tag on both channels. Never remove a question from free text, a
// report, an ambiguous status edit or a request to launch something.
export function pairedFilterRequest(local: string, hosted: string, mode?: string) {
  if (mode !== 'scheduled' && mode !== 'integrations' || !local || !hosted ||
      local.length > 55 || hosted.length > 55 || /[\r\n]/u.test(local+hosted)) return
  // The agent may hear a z/zh variation across the object/verb
  // boundary. Never repair a query or a field name. The other transcript
  // must literally request clearing this search input, including the suffix.
  const form = (s: string) => s.normalize('NFKC').replace(/[ ,]/gu,'').replace(/[。!]$/u,'')
  const aForm=form(local), bForm=form(hosted)
  if(aForm===bForm&&![local,hosted].some(s=>/[,，]\s*$/u.test(s))){
    const menu=spokenMenuChoice(aForm,mode)
    if(menu)return menu
  }
  const clear = /^(?:请你?|麻烦你?|帮我|给我|替我|先|再|现在){0,3}[把将](?:搜索|检索|查找)(?:框|栏)(?:里面?|中|内)的字清(?:空|了|掉|除)(?:一下)?(?:吧|呗)?$/u
  for(const [exact,heard] of [[aForm,bForm],[bForm,aForm]] as const){
    if(exact===heard||exact.length!==heard.length||!clear.test(exact))continue
    const start=exact.indexOf('字清')
    if(exact.slice(0,start)===heard.slice(0,start)&&exact.slice(start+2)===heard.slice(start+2)&&
       /^zh?i\.qing$/u.test(syllables(heard.slice(start,start+2))))return '清空搜索词'
  }
  // A repeated request for the full list is unambiguous only with
  // both role names and both explicit values. Do not clear a search.
  if(mode==='scheduled'){
    const single=confirmedTaskSelector(aForm,bForm)
    if(single)return single
    const both=/^我(?:想|要)看到?(?:所有|全部)任务状态选(?:成|为)?全部类型也?选(?:成|为)?全部类型吧?$/u
    if(both.test(aForm)&&aForm===bForm.replace(/(?<=吧)\?$/u,''))
      return '状态选全部，类型选全部类型'
    const filter=/^(?:请你?|麻烦你?|帮我|给我|替我){0,3}[把将]任务(状态|类型)(?:选成|选为|切到|切换到|换成)(全部|全部类型|已完成|已暂停|已开启|组件任务|全局任务)给我看下$/u
    const normalize=(s: string)=>s.replace('任务的','任务').replace(/看一下$/u,'看下')
    const x=normalize(aForm),y=normalize(bForm)
    const m=filter.exec(x)
    if(m&&x===y&&(m[1]==='状态'?/^(?:全部|已完成|已暂停|已开启)$/u:/^(?:全部类型|组件任务|全局任务)$/u).test(m[2]!))
      return '把任务'+m[1]+'切换到'+m[2]
  }
  const request = (raw: string, device: boolean) => {
    const normalized = raw.normalize('NFKC').replace(/ /gu, '')
    const polite = /^((?:麻烦[你您]?|请[你您]?|(?:你|您)?(?:帮我|给我|替我))(?:帮我)?)([把将].{4,21}?)([吧呗]?)(?:,|(?<=[吧呗])\?)?(可以吗|好不好|行不行|好吗|行吗)[?。.!]?$/u.exec(normalized)
    const urgent = !polite && /^((?:麻烦你?|请你?|帮我|给我|替我|你?(?:快点?|赶紧|赶快|马上|立刻)){0,3})([把将].{4,21}?)([吧呗把]?),?((?:现在就|马上|立刻)(?:做|切换?|切过去|换过去|弄))[。.!]?$/u.exec(normalized)
    const parts = polite || urgent
    if (!parts) return
    const [,lead,change,tail,tag] = parts
    if (!change || tail==='把' && (!urgent || !device)) return
    const ok = mode==='integrations'
      ? /^[把将](?:分类|类别)(?:改[成为]|换[成到]|切换?[为成到]|选[中择]?|筛选?[成为到])(?:插件|技能|应用|MCP)$/iu.test(change)
      : /^[把将](?:任务)?(?:状态|类型)(?:筛选?[成为到]|切换?[为成到])(?:全部|已开启|已完成|已暂停|全部类型|组件任务|全局任务)$/u.test(change)
    if (!ok) return
    const cell=literalFilter(change)
    if (!cell || (mode==='integrations') !== (cell.field==='category')) return
    return {change,lead,tail:tail==='把'?'吧':tail,tag}
  }
  const a = request(local,true), b = request(hosted,false)
  if (!a || !b || a.change!==b.change || a.lead!==b.lead || a.tail!==b.tail || a.tag!==b.tag) return
  return a.change
}

// Only for a closed selector with a fully consumed label. Never strip
// greetings or trailing speech from a row name, a query or a button.
export function selectorSpeech(words: string) {
  return words
    .replace(/^(?:(?:嘿|嗨|喂),?)?(?:助手|搭档|搭子),?/u,'')
    .replace(/^快点儿?[啊呀]?,?(?=(?:在)?(?:分类|类别|(?:任务)?状态|(?:任务)?类型)[这那])/u,'')
    .replace(/^(?:啊对了|行|好[的了]),?(?=现在|快|你|请|帮|把|将|在|换|选|任务|分类)/u,'')
    .replace(/(?:吧|呗|嘛|呀|啊|哈)?,?(?:就[这那](?:一(?:步|个(?:操作)?))?(?:,?快点儿?)?|就行|就好|马上执行)$/u,'')
}

export function literalFilter(raw: string): Cell | null | undefined {
  if (raw.length > 64 || /[\r\n?？]/u.test(raw) || !/分类|类别|状态|类型/u.test(raw)) return
  const menu = typeMenuWords(raw)
  if (menu?.named) {
    const id = Object.entries(interfaceFields.type).find(([,name])=>name===menu.value)?.[0]
    return id ? {field:'type',id} : null
  }
  const words = selectorSpeech(raw.normalize('NFKC').replace(/ /gu,'').replace(/[。.!]$/u,''))
    .replace(/^(?:(?:哎|诶|嘿|嗯|来|你(?=快|赶紧|帮我|请)|请你?|劳驾|麻烦你?|帮我|给我|替我|快点?|赶紧|先|再|然后|接着|现在(?:就)?),?){0,5}(?:把|将)?/u,'')
    .replace(/(?:吧|呗|呀|啊)?,?(?:快点儿?|(?:现在就|立刻|马上)(?:做|办|弄|改|切换?|切过去|换过去))[啊呀]?$/u,'')
    .replace(/[吧呗呀啊]$/u,'')
  const located = /^([a-zA-Z\p{Script=Han}]{2,5}?)[这那]一?栏,?(?:帮我|给我|替我)(?:点|选)(?:一下|下|中),?在(分类|类别|任务状态|任务类型)(?:里面?|中|内)$/u.exec(words)
  if (located) {
    const field = selectorField(located[2]!)
    const option = filterLabels.find(v=>v.field===field && v.name.toLowerCase()===located[1]!.toLowerCase())
    return option ? {field,id:option.id} : null
  }
  const topic = frontedFilter(words)
  if (topic !== undefined) return topic
  // A speaker can announce a change of field before giving its value.
  // Require both verbs in this turn. Never infer the field from a
  // previous “换一下” or treat a bare “我想选…” as an assignment.
  const hit = /^(分类|类别|(?:任务)?类型|(?:任务)?状态)(?:就|先|直接)?(?:改[成为]|调整?[到成为]|换[为成到]|切换?[到成为]|设(?:置)?[为成]|选[中为成择]?|筛选?[成为到])([a-zA-Z\p{Script=Han}]{2,5})$/u.exec(words)
    // 'Current' qualifies the category control only with an explicit
    // assignment. Current task status can mean the task itself.
    ?? /^当前(?:的)?(分类|类别)(?:改[成为]|替换成|换[为成到]|调整?[到成为]|设(?:置)?[为成]|切换?[到成为])([a-zA-Z\p{Script=Han}]{2,5})$/u.exec(words)
    ?? /^((?:任务)?状态|分类|类别)筛选(?:栏|框|条件)?(?:改[成为]|换成|调整?[到成为]|切换?[为成到]|设(?:置)?[为成])([a-zA-Z\p{Script=Han}]{2,5})$/u.exec(words)
    // A checkbox-like verb must name the status selector and one
    // complete option. Apply only a list filter, never toggle a task.
    ?? /^(?:在|从)?((?:任务)?状态)(?:里面?|中|内)(?:把|将)?(?:[那这]个)?(\p{Script=Han}{2,5}?)(?:[那这]个)?,?(?:给我|帮我|替我|给)(?:选上|选中|勾上|勾选)$/u.exec(words)
    // Require an explicit selector location and a complete display request.
    // A row or a report about the current selection is not a field setter.
    ?? /^(?:在)?((?:任务)?类型|(?:任务)?状态)(?:[这那]一?栏|筛选[栏框]|[这那]边),?(?:(?:给我|帮我|替我)?(?:只看|只显示|筛出)|给我看)(\p{Script=Han}{2,5}?)的?$/u.exec(words)
    ?? /^(?:[这那]个)?(分类|类别),?(?:咱们?|我们|我)?(?:先|现在|直接|就)(?:用|选[中择]?|切换?到)([a-zA-Z\p{Script=Han}]{2,5})$/u.exec(words)
    ?? /^(分类|类别)(?:里[面头]?|中|内)(?:的|的?[那这]个)([a-zA-Z\p{Script=Han}]{2,5}?)(?:给我|帮我|替我)?(?:点开|选中|选上)(?:嘛)?$/u.exec(words)
    // A spoken location can precede the selection verb, or follow a
    // specific column name. Bind both parts to this one field.
    ?? /^(?:在)?(分类|类别|(?:任务)?类型|(?:任务)?状态)(?:[这那](?:一?栏|儿|边)|里面?|中|内|筛选[栏框]),?(?:请你?|帮我|给我|替我|就|直接)?(?:选[中择]?|点[击选]?|挑选?)(?:一?下)?([a-zA-Z\p{Script=Han}]{2,5}?)(?:[这那](?:个|一?项))?$/u.exec(words)
    ?? /^(?:选|切换?)(分类|类别|任务类型|任务状态)(?:这儿|这里|这边),?我(?:就)?(?:想要?|要)([a-zA-Z\p{Script=Han}]{2,5})$/u.exec(words)
    ?? /^(分类|类别|(?:任务)?状态)筛选(?:改[成为]|设[为成]|切换?到)([a-zA-Z\p{Script=Han}]{2,5})$/u.exec(words)
    ?? /^(?:换(?:一?下|一?个)|调(?:整)?一?下|改一?下)(分类|类别|(?:任务)?类型|(?:任务)?状态),?(?:我想|我要|就|直接)?选[中择]?([a-zA-Z\p{Script=Han}]{2,5}?)(?:[这那]个)?$/u.exec(words)
    ?? /^(分类|类别|(?:任务)?类型|(?:任务)?状态)(?:[这那](?:一?项|个))?,?(?:麻烦你?|帮我|给我|请你?)?(?:改|换|调|切换?)(?:一下|下)(?:呀|啊|吧)?,?(?:我(?:这次|这回)?(?:要|用)|就?选[择中]?)([\p{Script=Han}a-zA-Z]{2,5})$/u.exec(words)
    ?? /^(?:改|换|切换?)(?:一?个|一下)(分类|类别|(?:任务)?类型|(?:任务)?状态),?我(?:这次|这回)?(?:用|要|选)([\p{Script=Han}a-zA-Z]{2,5})$/u.exec(words)
    ?? /^(分类|类别|(?:任务)?类型|(?:任务)?状态)(?:就)?(?:点|选|切换?)成([\p{Script=Han}a-zA-Z]{2,5}?)(?:,?我(?:想|要)看[这那](?:一?块儿?|边|里))?$/u.exec(words)
    // ASR often removes the comma. Parse both verbs before a single
    // 挑 can mistake “选一下全部” for a five-character option name.
    ?? /^(?:在|从)?((?:任务)?类型|(?:任务)?状态)(?:里(?:面)?|中|内|[这那]边)(?:挑|找)一下,?(?:就|直接|帮我|给我)?(?:选择|选中|选)(?:一下)?(\p{Script=Han}{2,5})$/u.exec(words)
    ?? /^(?:在|从)?(分类|类别|(?:任务)?类型|(?:任务)?状态)(?:里(?:面)?|中|内)(?:挑一挑|选一选|(?:挑|选择|选中|选)(?:一下)?)([a-zA-Z\p{Script=Han}]{2,5}?)(?:[那这]个)?$/u.exec(words)
  if (!hit) return
  const field = selectorField(hit[1]!)
  const label = hit[2]!.replace(/^mcp$/iu,'MCP')
  const id = Object.entries(interfaceFields[field]).find(([,name])=>name===label)?.[0]
  return id ? {field,id} : null
}

function parse(raw: string, surface: string): Reading | undefined {
  const schema = spokenFields(surface)
  if (!schema || raw.length > 125) return
  const single = schema !== knowledge && literalFilter(raw)
  if (single && Object.hasOwn(schema,single.field)) return {cells:[single],exact:true,report:''}
  if (schema === tasks) {
    const cells = literalTaskAssignments(raw)
    if (cells) return { cells, exact:true, report:'' }
  }
  // A fully parsed order ending in "其他条件别动" is a constraint.
  // Do not exempt that suffix from the general veto in any other case.
  if (schema === knowledge) {
    const pinned = retainedOrder(raw) ?? replaceFacet(raw)
    if (pinned) return pinned
  }
  if (unsafe.test(raw) || !/切|调|改|设|选|重置|换|筛|过滤|排|去掉|除去|撤掉/u.test(raw)) return
  const filter=directFilter(raw,schema)
  if(filter)return filter==='unbound'?undefined:filter
  let text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[。.!！]+$/u, '')
    .replace(fillers, '')
  text = text.replace(/(?:的)?(?:试试(?:看)?|试一下|试试看|就行|就好|吧|哈|呗|哦|啊|呀|一下)$/u, '').replace(/[。.!！,，]+$/u, '')
  const selection = enumSelection(text, schema) ?? (schema === knowledge ? ordered(text) : undefined)
  if (selection) return selection
  if (!text || !/分类|标签页|页签|选项卡|栏目|分区|类型|状态|来源|格式|排序|文件|PDF|PPT|手动|会话|演示/iu.test(text))
    return
  const cells: Cell[] = []
  let exact = true
  let witness: AssignmentWitness | undefined
  while (text && cells.length < Object.keys(schema).length) {
    if (cells.length && effect.test(text)) break
    text = text.replace(/^(?:[，,。、;；]|然后|接着|同时|还有|并且|以及|再|之后|和|也|把|将|先){0,6}/u, '')
    // ASR may insert a break between the role and the assignment.
    // This normalization is confined to a closed, enumerated grammar.
    const segment = text.replace(/[,，。]/gu, '')
    const top = next(segment, schema)
    if (!top || cells.some((c) => c.field === top.cell.field)) return
    cells.push(top.cell)
    exact = exact && top.exact
    witness = top.witness
    let offset = 0
    for (let i = 0; i < top.end; i++) {
      while (/[,，。]/u.test(text[offset]!)) offset++
      offset++
    }
    text = text.slice(offset)
    // A readback after a complete assignment has no write authority.
    // A homophone at that boundary is only evidence for the other reading.
    const cue = text.match(/^[,，。!?！;；、]*/u)![0]
    const lead = text.slice(cue.length, cue.length + 2)
    if (!effect.test(text) && /^(?:一下|下|[这那]|现|当|总|剩|第|前|有几)/u.test(text.slice(cue.length + 2))) {
      const word = ['核对', '确认', '检查', '查看', '核实'].find((w) => at(lead, 0, w))
      if (word) {
        text = cue + word + text.slice(cue.length + 2)
        exact = false
        witness = undefined
      }
    }
    if (!text || effect.test(text)) break
  }
  if (!cells.length || (text && (!effect.test(text) || followEdit.test(text) || !safeViewReport(text)))) return
  return { cells, exact, report: text, ...(cells.length === 1 && witness && { witness }) }
}

// A question about a completed filter is not a request to apply it.
// Do not assume the preceding action succeeded. The response is derived
// from current filters and current totals, even if the speaker says it did.
export function previousFileCount(raw: string) {
  const text = raw.normalize('NFKC').replace(/[\s,，。！!]/gu, '')
  const match =
    /^(?:请(?:问)?|那|看一下|看看|帮我看一下){0,3}(?:刚才|刚刚|之前|上次)(?:[筛塞晒]选?|选|过滤)(?:过|完)(.{1,16}?)(?:以后|之后|后|还?剩下?的?|现在|当前|列表里|结果里|的|文件|资料|列表){0,6}(?:还有|一共|总共|共有|共|是|有){0,3}(?:多少|几)(?:个|份|项)?(?:文件|资料)?[啊呢呀吗]?\??$/u.exec(
      text,
    )
  if (!match) return
  const requested = enumValue(match[1]!, knowledge)
  if (!requested?.exact) return
  const { field, id } = requested.cell
  if (field !== 'formats' && field !== 'sources') return
  const label = (field === 'formats' ? knowledgeFormats : knowledgeSources) as Record<string, string>
  return '当前文件列表里' + label[id] + (field === 'sources' ? '的文件' : '文件') + '有多少份'
}

export function beginsAssignment(raw: string, surface: string) {
  if (raw.length > 190 || !Object.hasOwn(schemas, surface)) return false
  const start = raw
    .normalize('NFKC')
    .replace(/[\s,，。]/gu, '')
    .replace(fillers, '')
  return !!next(start, schemas[surface]!)
}

export function formCandidate(raw: string, surface?: string) {
  if(surface==='scheduled'||surface==='integrations'){
    const option=addressedSelection(raw)
    if(option&&Object.hasOwn(surface==='scheduled'?tasks:integrations,option.field))return true
  }
  return !!surface && (!!parse(raw, surface) || (surface === 'scheduled' && !!literalTaskAssignments(raw)))
}

// "手动上传" is a source label in this specific position. Keep the
// complete follow-up for the normal risk and cancellation checks.
export function knowledgeFormPreview(raw: string) {
  if(replaceFacet(raw))return '调整文件来源和格式筛选'
  if(raw.length<=125&&retainedOrder(raw))return '调整文件排序'
  if (!raw.includes('手动上传')) return
  const form = parse(raw, 'knowledge')
  if (form?.cells.some((c) => c.field === 'sources' && c.id === 'upload'))
    return '选择文件来源为手动上传的文件' + form.report
}
// A local recognizer can spell a final unstressed particle as a noun.
// Accept the echo only after the authenticated reading consumed one exact
// enumerated assignment and both retained the complete same stem. It may
// not corroborate a question, search, report, or a free-form value.
function assignmentEcho(raw:string,local:string,surface:string,authoritative?:Reading){
  if(!authoritative?.exact||authoritative.cells.length!==1||authoritative.report||/[?？]/u.test(raw+local))return
  const strip=(s:string)=>s.normalize('NFKC').replace(/[\s,，。！!]/gu,'')
  const a=strip(raw), b=strip(local)
  if(a.length!==b.length||a.slice(0,-1)!==b.slice(0,-1)||!/[吧呗啊哈哦呀]$/u.test(a))return
  const last=b.at(-1)!
  if(!/^[啊呀哦哇阿压亚丫哈巴八贝喂位]$/u.test(last))return
  // In sentence-final position 呗 is bei, not the dictionary's
  // standalone reading bài.
  const vowel=(s:string)=>(s==='呗'?'bei':syllables(s)).replace(/^[bwhy]/u,'')
  if(vowel(last)!==vowel(a.at(-1)!))return
  const echo=parse(b.slice(0,-1),surface)
  return echo?.exact?echo:undefined
}

// 筛选 is part of the control in “类型筛选改成…”, but is itself
// the verb in “类型筛选成…”. Keep the role even on failed parses so
// that a status label cannot silently redirect a type assignment.
const taskRole = /(状态|类型)(?:[这那](?:[里儿边]|一?[栏项])|筛选[栏框]|筛选(?=(?:就|先|直接|[你您]?(?:帮我|给我|替我))?[切改换调设选]))?/u
const taskVerb = /(?:就|先|直接|[你您]?(?:帮我|给我|替我))?(筛选?(?:[成为到]|出来)|切换?[成到为回]|改[成为到]|换[成到]|调整?[到为成]|设(?:置)?[为成]|选[成到择中]?)/u
const taskSelector = new RegExp(taskRole.source + taskVerb.source, 'u')
// Use the same verb and menu as the completed assignment. Before a
// value exists, require an explicit preposition and a complete verb.
// This hint can start recognition but cannot produce a filter change.
const taskPrefix = new RegExp('^(?:把|将)(?:任务)?' + taskRole.source + taskVerb.source +
  '(\\p{Script=Han}{0,4})$', 'u')
export function taskFilterPrefix(phrase: string) {
  const parts = taskPrefix.exec(phrase)
  if (!parts || (!parts[3] && parts[2]!.startsWith('选'))) return false
  const menu = interfaceFields[parts[1] === '状态' ? 'status' : 'type']
  return Object.values(menu).some(label => label.startsWith(parts[3]!))
}
const spokenSelector = new RegExp(
  '^(?:请你?|麻烦你?|劳驾|替我|给我|帮我|先|现在|顺手|帮忙){0,4}(?:把|将)?(?:任务)?' +
    taskRole.source + '(?:' + taskVerb.source + ')?', 'u',
)

// A repeated verb may disappear between two named selector assignments.
// Both transcripts must retain the two field names and their literal
// values in the same order. At least one must contain *every* verb.
function spokenTaskAssignment(raw:string, strict = false) {
  if(raw.length>88 || /[\r\n]|[，,]\s*$/u.test(raw))return
  let text=raw.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'').replace(/^(?:嘿|嗨|哎)?(?:助手|搭档)/u,'')
  if (!strict) text = text
    .replace(/^(?:哎|诶|嘿|嗯|哦)?(?:[你您]?帮我看(?:一下|下|看)|我看看)?(?=把|将|任务|类型|状态)/u,'')
    .replace(/(?:就行|就好|即可|(?:行不|行吗|好吗|好不好|可以吗)[?？]?)$/u,'')
  text = text.replace(/^来?(?:在?(?:定时)?任务列表(?:里面|里|中|上))?/u,'').replace(/[吧呗]$/u,'')
  if(strict)text=text.replace(/^(?:(?:快点?|立刻|马上|赶紧|直接)[你您]?|[你您])(?=[把将])/u,'')
  const cells:Cell[]=[]
  let complete=true
  while(text && cells.length<2){
    if(cells.length)text=text.replace(/^(?:然后再?|接着|再|同时|并且)/u,'')
    const hit=spokenSelector.exec(text)
    if(!hit||((strict||!cells.length)&&!hit[2]))return
    const field=hit[1]==='状态'?'status':'type'
    // A pause can disappear in “状态选全部，类型选…”. Only the active
    // field may consume a value, leaving the second field name intact.
    text=text.slice(hit[0].length)
    const values=Object.entries(interfaceFields[field]).filter(([,label])=>text.startsWith(label))
    if(values.length!==1||cells.some(c=>c.field===field))return
    const [id,label]=values[0]!
    if(!hit[2])complete=false
    cells.push({field,id})
    text=text.slice(label.length)
  }
  if(!text&&cells.length)return {cells,complete}
}

// Closed grammar for this list's public menus. Hesitation may occur
// around a field name; do not remove characters from an option or query.
// In "已暂停，类型选全局任务" the first option can belong only to
// the status menu. An ambiguous 全部 must always have its own role.
export function spokenMenuEdits(raw:string) {
  if (raw.length>80 || /[\r\n?？]|[,，]\s*$/u.test(raw)) return
  const normalized=raw.normalize('NFKC').replace(/[ \t]/gu,'').replace(/[。.!]$/u,'')
    .replace(/^(?:嗯|呃|哎|哦),?/u,'')
    .replace(/^烦请/u,'请')
    .replace(/(状态|类型),?(?:嗯|呃|嘛|还是),?/gu,'$1')
    .replace(/(状态|类型),?(?:挑选?|选择)(?=,?(?:已|全|组件))/gu,'$1选')
    .replace(/^(已(?:开启|暂停|完成)),?(?=(?:任务)?类型)/u,'状态选$1')
    .replace(/,?(?:好了|就好|就行|即可)[吧呀]?$/u,'')
  return literalTaskAssignments(normalized)
}

export function literalTaskAssignments(raw:string) {
  return spokenTaskAssignment(raw,true)?.cells
}

// The batch layer splits clauses before viewForm runs. A misheard field
// can otherwise turn a complete, corroborated pair into half a command.
// Require a whole literal reading and exactly one changed syllable in
// the field name. Never repair a value, verb, query or either boundary.
export function echoedTaskField(raw: string, peer: string) {
  if ([raw, peer].some(s => s.length > 88 || /[\r\n?？]|[，,]\s*$/u.test(s))) return
  const compact = (s: string) => s.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'')
  const a = compact(raw), b = compact(peer)
  if (a.length !== b.length || a === b) return
  const offset = a.split('').findIndex((c,i) => c !== b[i])
  if (a.slice(offset + 1) !== b.slice(offset + 1)) return
  for (const [text, other] of [[a,b],[b,a]] as const) {
    const cells = literalTaskAssignments(text)
    if (cells?.length !== 2) continue
    for (const match of text.matchAll(namedSelectors)) {
      const role = match[1]!, start = match.index!
      if (offset >= start && offset < start + role.length &&
          sameLabel(role, other.slice(start,start + role.length))) return cells
    }
  }
}

// Two final readings can have complementary spelling errors. Every
// corrected character must be present verbatim at the same offset in the
// peer. Consume both named selectors, including their verbs, to the end.
// This is never evidence for a partial result, a search or a task action.
function pairedTaskSelectors(raw: string, local: string): Reading | undefined {
  const compact = (s: string) => s.replace(/[ ，,]/gu, '').replace(/[。.!！]$/u, '')
  if ([raw, local].some(s => s.length > 88 || /[\r\n?？]|[，,]\s*$/u.test(s))) return
  const a = compact(raw), b = compact(local)
  if (a === b || a.length !== b.length) return
  // At the verb/value boundary 选已 can be transcribed as one word.
  // Require the other *whole* command verbatim. This cannot be chained
  // with repairs to the second selector, a query or a row name.
  const joined = /状态悬疑(?=暂停|完成|开启)/u
  if (joined.test(a) || joined.test(b)) {
    const literal = a.replace(joined,'状态选已') === b ? b : b.replace(joined,'状态选已') === a ? a : undefined
    const cells = literal && literalTaskAssignments(literal)
    return cells ? { cells, exact: false, report: '' } : undefined
  }
  const align = (s: string) => s
    // Only a one-syllable verb in its own slot may align with 选.
    // Every restored character still needs a literal peer below.
    .replace(/((?:状态|类型)(?:就|先|直接)?)(\p{Script=Han})(?=已开启|已完成|已暂停|全部|全局任务|组[件建]任务)/gu,
      (all, role, verb) => sameLabel(verb, '选') ? role + '选' : all)
    .replace(/(选|设|设置|改|换|调|调整|切|切换|筛|筛选)乘/gu, '$1成')
    .replace(/塞出来/gu, '筛出来')
    .replace(/组建任务/gu, '组件任务')
  const text = align(a)
  if (text !== align(b) || text.split('').some((c, i) => c !== a[i] && c !== b[i])) return
  const cells = literalTaskAssignments(text)
  if (cells?.length === 2) return { cells, exact: false, report: '' }
}

// A bag of labels can appear to match a valid filter combination even
// when the speaker named the wrong field. Do not let that fall through
// to the looser, implicit "只看…" path.
const namedSelectors = new RegExp(taskSelector.source, 'gu')
const namedTaskValue = new RegExp(taskSelector.source + '(已开启|已暂停|已完成|组[件建]任务|全局任务|全部类型)', 'gu')
const nextTaskRole = /^(?:已开启|已暂停|已完成|组件任务|全局任务|全部(?:类型)?|所有|不限)[，,]?(?:(?:先|然后|再|接着|同时|并且|顺便|给我|帮我|把|将)[，,]?){0,5}(?:任务)?(?:状态|类型)/u
function mismatchedTaskField(text: string) {
  // A location followed by 挑一下/找一下 introduces another verb.
  // If the whole choice failed to parse, a last option name must
  // never leak through the generic single-selector fallback.
  if (/(?:类型|状态)(?:里(?:面)?|中|内|[这那]边)(?:挑|找)一下,?(?:就|直接|帮我|给我)?选/u.test(text)) return true
  // This fallback only sees unresolved forms. Never pick one option from
  // two explicit assignments if the other value was lost or ambiguous.
  if ((text.match(namedSelectors)?.length ?? 0) > 1) return true
  // After a complete first value the second control name is already a
  // constraint, even if the user breaks off before its verb or value.
  const first = taskSelector.exec(text)
  if (first && nextTaskRole.test(text.slice(first.index + first[0].length))) return true
  for (const [, field, , value] of text.matchAll(namedTaskValue)) {
    if ((field === '状态') !== value!.startsWith('已')) return true
  }
  return false
}

// A second “查…” can be another search. Treat it as a readback
// only when it names something we can actually report. Otherwise a
// rejected query could still cause the first selector to change.
function unresolvedLookup(report: string) {
  const check = /^(?:[,，。!?！;；、]*)(?:然后|之后|再|顺[便带]|并且|并|也|帮我|给我|替我|接着|请|最后){0,5}查(.*)$/u.exec(report)
  return !!check && (/^找/u.test(check[1]!) ||
    !/几[个份条项]|多少|数量|总数|状态|类型|分类|筛选条件|名称|名字|有哪|是否|是不是|对不对/u.test(check[1]!))
}

const taskCourtesy=/(行不|行吗|好吗|好不好|可以吗)$/u
function taskRequestText(raw:string){
  if(raw.length>68||/[\r\n]/u.test(raw))return ''
  const body=raw.trim().replace(/[ ，,]/gu,'').replace(/[。！!]$/u,'')
  return /[?？]$/u.test(body)&&taskCourtesy.test(body.slice(0,-1))?body.slice(0,-1):body
}
function addressedFilter(text:string){
  if(!/^(?:[你您]|请你?|劳驾|帮我|替我|给我|麻烦你?){0,3}[把将](?:任务)?(?:状态|类型)/u.test(text))return
  const body=text.replace(/^[你您]/u,'').replace(taskCourtesy,'').replace(/(?:就好|就行)$/u,'')
    .replace(/[这那](?:一?项|个选项)$/u,'')
  const cells=literalTaskAssignments(body)
  if(cells?.length===1)return cells[0]
}
const alignFilter=(s:string)=>s.replace(/组建任务/u,'组件任务')
  .replace(/(状态|类型)(?:拆|塞)(?=成(?:已开启|已完成|已暂停|全部|全局任务|组件任务))/u,'$1筛')

// Route a possible request for review; a single reading confers no
// permission. In particular 已开启 names a filter, not a task switch.
export function taggedTaskCandidate(raw:string) {
  const text=taskRequestText(raw)
  return taskCourtesy.test(text)&&!!addressedFilter(alignFilter(text))
}

// Both readings must keep the same request, including the politeness
// tag. A bare question, a past action or a label alone is insufficient.
function addressedTaskFilter(raw:string,local:string):Reading|undefined {
  const a=taskRequestText(raw),b=taskRequestText(local)
  const canonical=alignFilter(a),peer=alignFilter(b)
  if(a===canonical&&b===peer&&!taskCourtesy.test(a)&&!taskCourtesy.test(b))return
  const item=addressedFilter(canonical)
  if(!item&&!addressedFilter(peer))return
  if(!item||canonical!==peer||(a!==canonical&&b!==canonical))
    throw Error('未同时核实筛选项、选择动作和请求结尾，已保留当前条件')
  return {cells:[item],exact:a===b,report:''}
}

// A task type is a closed set. Both recognizers can hear 组件 as 组建.
// Only use the substitution to check a *complete literal* assignment
// made by the other recognizer. Do not repair a query, verb or second
// field and do not infer the type when neither one heard its spelling.
function singleTypeWitness(raw: string, local: string): Reading | undefined {
  if(!raw.includes('组建任务')&&!local.includes('组建任务'))return
  const compact=(s:string)=>s.replace(/[ ，,]/gu,'').replace(/[。.!！]$/u,'')
  const recognize=(s:string)=>{
    if(!s.includes('组建任务'))return
    const cells=literalTaskAssignments(s.replace('组建任务','组件任务'))
    if(cells?.length===1&&cells[0]!.field==='type'&&cells[0]!.id==='component')return cells
  }
  const first=recognize(raw),second=recognize(local)
  const cells=first??second
  if(!cells)return
  const heard=first?raw:local,peer=first?local:raw
  if(!literalTaskAssignments(peer)||compact(heard.replace('组建任务','组件任务'))!==compact(peer))
    throw Error('没有核实任务类型和完整选择，已保留当前选择')
  return {cells,report:'',exact:false}
}

// In a topic-first request the ASR may end the field name with a
// question mark. Accept it only *between* the explicit field and
// this turn's complete active choice, with a second matching reading.
// No reference to a previous utterance or to a row named like a tab.
function currentSelection(raw:string) {
  if(raw.length>48||!raw.includes('这次'))return
  const hit=/^(?:那个|这个)?(分类|类别|(?:任务)?类型|(?:任务)?状态)(?:啊|呀|呢)?[,。?]?(?:我这次|这次我)(?:就|想要?|要)选[中择]?,?([a-zA-Z\p{Script=Han}]{2,5}?)(?:吧|呗)?[。.!]?$/u.exec(
    raw.normalize('NFKC').replace(/ /gu,''))
  if(!hit)return
  const field=selectorField(hit[1]!)
  const id=Object.entries(interfaceFields[field]).find(([,label])=>label.toLowerCase()===hit[2]!.toLowerCase())?.[0]
  return id?{field,id}:undefined
}

// Both channels have to reach the same explicit selection and ending.
// 选项 is a noun on its own. A terminal 他 cannot identify a person.
// Avoid “应用类别点选它”, which could be “应用类，别点选它”.
function addressedSelection(raw:string) {
  if(raw.length>60||/[\r\n?？]/u.test(raw))return
  const text=raw.normalize('NFKC').replace(/ /gu,'').replace(/[。.!]$/u,'').toLowerCase()
  const match=(role:string,name:string,literal:boolean,filter=false)=>{
    const field=selectorField(role)
    const id=Object.entries(interfaceFields[field]).find(([,label])=>label.toLowerCase()===name)?.[0]
    if(!id)return
    const key=text.replace(/,/gu,'').replace(/他$/u,'它').replace(/这儿(?=选[下项])/u,'这')
      .replace('选项','选下').replace('塞到','筛到').replace('构成','勾成')
    return {field,id,key,literal,filter}
  }
  // 勾成 can only refer to the named status column, never a task
  // switch. A homophone needs an exact verb on the other channel.
  const column=/^(?:你|请你?|帮我|麻烦你?)?(?:把|将)((?:任务)?状态)[这那]一?栏,?(?:给我?|帮我)?(勾成|构成)(已开启|已暂停|已完成|全部)(?:吧|呗|就好|就行)?$/u.exec(text)
  if(column)return match(column[1]!,column[3]!,column[2]==='勾成')
  // In a topic-first request, require a selector location and a
  // directed action. The preference alone does not authorize a tap.
  const pointed=/^((?:任务)?状态|(?:任务)?类型|分类|类别)[这那]一?[排栏],?我(?:想要?|要)选[择中]?([\p{Script=Han}a-z]{2,5}?),?[你您]?(?:帮我|替我|给我)(?:按|点|选)(?:一下|下)(?:吧|呗)?$/u.exec(text)
  if(pointed)return match(pointed[1]!,pointed[2]!,true)
  const request=/^(?:我想要?|我要|让我)看到?([\p{Script=Han}a-z]{2,5})(分类|任务状态|任务类型),?(?:就|现在|直接|马上)?(?:点选|选中|点击)([它他])$/u.exec(text)
  if(request)return match(request[2]!,request[1]!,request[3]==='它')
  const immediate=/^((?:任务)?状态|(?:任务)?类型|分类|类别)(?:这儿?|这里|这边|那边|那里),?(?:就|直接)?(选一下|选下|选项|点一下|选中),?([\p{Script=Han}a-z]{2,5}),?(?:现在|立刻|马上)(?:就?办|就?选|就?切换)$/u.exec(text)
  if(immediate)return match(immediate[1]!,immediate[3]!,immediate[2]!=='选项')
  const filter=/^(?:请你?|帮我|麻烦你?)?(?:把|将)((?:任务)?状态|(?:任务)?类型)(筛到|塞到)(\p{Script=Han}{2,5}?)(?:吧|呗|就好|就行)?$/u.exec(text)
  if(filter)return match(filter[1]!,filter[3]!,filter[2]==='筛到',true)
}

export function leadingCategorySelection(raw:string) {
  return raw.startsWith('类别')&&addressedSelection(raw)?.field==='category'
}

export function viewForm(raw: string, local: string | undefined, surface: string) {
  if(surface==='scheduled'||surface==='integrations'){
    const a=addressedSelection(raw),b=local?addressedSelection(local):undefined
    if((a&&!a.filter)||(b&&!b.filter)||a?.literal===false||b?.literal===false){
      if(!a||!b||a.key!==b.key||a.field!==b.field||a.id!==b.id||!(a.literal||b.literal)||
         !Object.hasOwn(surface==='scheduled'?tasks:integrations,a.field))
        throw Error('没有听清筛选项和选择动作，已保留原有筛选')
      return {cells:[{field:a.field,id:a.id}],exact:true,report:''}
    }
    const target=currentSelection(raw)
    const witness=local&&currentSelection(local)
    if(target||witness){
      if(!target||!witness||witness.field!==target.field||witness.id!==target.id||
         !Object.hasOwn(surface==='scheduled'?tasks:integrations,target.field))
        throw Error('没有确认本次要选择的字段和值，已保留原有筛选')
      return {cells:[target],exact:true,report:''}
    }
  }
  if(surface==='scheduled'&&local){
    const matched=addressedTaskFilter(raw,local)??singleTypeWitness(raw,local)
    if(matched)return matched
  }
  const a = parse(raw, surface)
  const b = local ? parse(local, surface) ?? assignmentEcho(raw,local,surface,a) : a
  if ((a && unresolvedLookup(a.report)) || (b && unresolvedLookup(b.report)))
    throw Error('没有确认完整的查找要求，已保留原来的列表')
  if (surface === 'scheduled' && local && (!a || !b || (!a.exact && !b.exact))) {
    const paired = pairedTaskSelectors(raw, local)
    if (paired) return paired
  }
  if(surface==='scheduled' && local && (!a||!b)) {
    // A short local reading can omit 类型. Keep the dropdown, the
    // demonstrative, the verb and the full value identical. The live
    // form still has to expose that task type as an available option.
    if (raw.includes('下拉') && local.includes('下拉')) {
      const x = typeMenuWords(raw), y = typeMenuWords(local)
      if (x && y && x.named !== y.named && x.value === y.value && x.phrase === y.phrase) {
        const named = x.named ? a : b
        if (named?.exact && named.cells.length === 1 && named.cells[0]!.field === 'type') return named
      }
    }
    const first=spokenTaskAssignment(raw), other=spokenTaskAssignment(local)
    if(first||other) {
      if(!first||!other||!(first.complete||other.complete) || JSON.stringify(first.cells)!==JSON.stringify(other.cells))
        throw Error('没有核实完整的任务筛选条件，已保留当前选择')
      const verified:Reading={cells:first.cells,report:'',exact:true}
      return verified
    }
  }
  if (!a && !b) {
    const unresolved = (s: string) => {
      const head = s
        .normalize('NFKC')
        .replace(/\s+/gu, '')
        .replace(fillers, '')
        .replace(/[。!！]+$/u, '')
      return (
        (surface === 'scheduled' && (!!replacement(head) || mismatchedTaskField(head))) ||
        (surface !== 'integrations' && jointSelection.test(head)) ||
        (surface === 'knowledge' && (formatAndSource.test(head) || s.length <= 125 && directFilter(s,knowledge)==='unbound'))
      )
    }
    if (unresolved(raw) || (local && unresolved(local))) throw Error('没有确认完整的筛选条件，已保留当前选择')
    return
  }
  const backedByOption =
    a?.witness &&
    b?.witness &&
    a.witness.literal === b.witness.literal &&
    a.witness.explicit !== b.witness.explicit &&
    a.report.replace(/[\s,，。?？!！]/gu, '') === b.report.replace(/[\s,，。?？!！]/gu, '')
  const closedLabel=!!local && a?.verifiedOption && a.verifiedOption===b?.verifiedOption
  if (
    !a ||
    !b ||
    !(a.exact || b.exact || backedByOption||closedLabel) ||
    ((a.requiresPeerConnector || b.requiresPeerConnector) &&
      a.requiresPeerConnector !== false &&
      b.requiresPeerConnector !== false) ||
    a.from !== b.from ||
    !!a.report !== !!b.report ||
    JSON.stringify(a.cells) !== JSON.stringify(b.cells)
  )
    throw Error('没有核实完整的界面条件，已保留当前选择')
  return a
}
export function formFilter(base: KnowledgeFilter, cells: Cell[]): KnowledgeFilter {
  const filter = { ...base }
  if (cells.some((c) => c.field === 'formats')) delete filter.formats
  if (cells.some((c) => c.field === 'sources')) delete filter.sources
  for (const { field, id, direction } of cells) {
    if (field === 'formats') {
      if (id === 'all') delete filter.formats
      else if (Object.hasOwn(knowledgeFormats, id)) (filter.formats ??= []).push(id as keyof typeof knowledgeFormats)
      else throw Error('未识别文件格式')
    } else if (field === 'sources') {
      if (id === 'all') delete filter.sources
      else if (Object.hasOwn(knowledgeSources, id)) (filter.sources ??= []).push(id as keyof typeof knowledgeSources)
      else throw Error('未识别文件来源')
    } else if (field === 'sort') {
      if (id === 'all') {
        delete filter.ascending
        delete filter.sort
      } else if (id === 'name' || id === 'size' || id === 'updatedAt') {
        filter.sort = id
        filter.ascending = direction ? /升序|从小到大|从旧到新/u.test(direction) : id === 'name'
      } else throw Error('无法确认文件排序')
    } else throw Error('当前文件列表不支持这个选项')
  }
  return filter
}
