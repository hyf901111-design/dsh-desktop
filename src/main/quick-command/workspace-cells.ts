import {translatedInquiry}from './table-language'
import { bindUnit, recordKey } from './matrix-vocabulary'
import type {CellDelta} from './table-receipt'
import { alignTableNames } from './table-agreement'
import { evaluateInquiry, type ReadSet } from './table-inquiry'
import { address, parseRange, type CellFormat } from '../../shared/spreadsheet/workbook'
import type { WorkDocument } from './workspace-document'
import { headerScopes, satisfies, type Limit } from './table-constraints'
import { categories,readMeasure,stripCategory } from './table-question'
import type { TableRequest } from './table-request'
import type { describeTable } from './workspace-tables'
import type { metricContext } from './workspace-metrics'

type Cell = { formula?: string; value?: unknown; format?: { numberFormat?: string } }
type Data = NonNullable<ReturnType<typeof describeTable>>
type Metrics = ReturnType<typeof metricContext>
type Sample = { range: string; cells: unknown[][] }
type Tab = { sheetId: string; truncated: boolean; table?: Data; metrics?: Metrics; samples: Sample[] }
type Field = { name: string; key: string; index: number }
type Format = {op:'format';sheetId:string;range:string;format:CellFormat}
type Write = { op: 'write'; sheetId: string; range: string; cells: [[number | string]] }
export type CellProof = {
  deltas?:CellDelta[]
  sheetId: string
  range: string
  formulas: { r: number; c: number; formula: string }[]
  message: string
}
const key = (v: string) => v.normalize('NFKC').trim().toLowerCase()
const label = (v: unknown) => (typeof v === 'string' ? key(v) : '')
const cell = (v: unknown): Cell => (typeof v === 'object' && v !== null ? v : { value: v })
const nonScalar = /[%年月日时分秒]|yy|dd|hh|mm/iu
const missing = '没能在当前表里唯一定位到行名和表头，请说一下完整名称或选中单元格'
function one<T>(matches: T[]): T {
  if (matches.length !== 1) throw Error(missing)
  return matches[0]!
}

// The same matrix works for labels down a column or across a row. Build
// it for only this revision and the active tab; never store a cell handle.
function resolve(tab: Tab, table: Data, metrics: Metrics, sample: Sample) {
  const rows = metrics.categories.map((name, i) => ({ name: String(name ?? ''), key: label(name), index: i + 1 }))
  const metricsByName: Field[] = table.measures.map((m) => ({ name: m.name, key: key(m.name), index: m.index }))
  const byRow = table.seriesBy === 'rows'
  const origin = parseRange(sample.range)
  const spot = (row: number, column: number) => {
    const r = byRow ? column : row,
      c = byRow ? row : column
    const source = cell(sample.cells[r]?.[c])
    return { source, r, c, ref: address(origin.r0 + r, origin.c0 + c) }
  }
  // Text columns are not measures, but an identically named text
  // header still makes an edit ambiguous.
  const headers = byRow ? sample.cells.map((line) => line[0]) : sample.cells[0]!
  const allHeaders = headers.map((c) => label(cell(c).value))
  const unique = (f: Field) => allHeaders.filter((h) => h === f.key).length === 1
  const fields = (s: string) => metricsByName.filter((x) => unique(x) && x.key === key(s))
  const category = key(table.category.name)
  const unit = /^\p{Script=Han}次$/u.test(category) ? category.slice(0, -1) : undefined
  // Resolve deictic and courtesy words against the complete axes. Do
  // not strip them before checking for a second, literal cell address.
  const refers = (head: string, row: string) => {
    if (!head.startsWith(row)) return false
    const qualifier = head.slice(row.length)
    if (qualifier === '' || qualifier === '的') return true
    if (/^[这那](?:一|1)?(?:项|条记录)(?:里|中)?的$/u.test(qualifier)) return true
    const noun = /^[这那](?:一|1)?(.{1,16})的$/u.exec(qualifier)?.[1]
    return !!noun && (noun === category || noun === unit || noun === (byRow ? '列' : '行'))
  }
  const find = (target: string, prior?: Field, descriptive = false) => {
    const word = key(target)
    // “给北城” may itself be a label. Keep the literal and the address
    // without the spoken prefix as candidates until the entire table
    // resolves exactly one intersection. Never pick the first match.
    const subjects = descriptive ? [word] : [...new Set([
      word, word.replace(/(?:请你?|麻烦你?|帮我|替我|给我)$/u, ''),
      word.replace(/^给(?=[\p{L}\d]{2,30}的[\p{L}\d]{2,30}$)/u, ''),
    ])]
    const choices = subjects.flatMap((word) =>
      metricsByName.flatMap((m) => {
        if (!word.endsWith(m.key)) return []
        const head = word.slice(0, -m.key.length)
        const matches = head
          ? rows.filter((r) => r.key && (refers(head, r.key) || (descriptive && head === r.key + category + '的')))
          : prior
            ? [prior]
            : []
        return matches.map((r) => ({ row: r, field: m, ...spot(r.index, m.index) }))
      }),
    )
    const resolved = one(choices)
    if (subjects.length > 1 && !word.endsWith(resolved.field.key) && allHeaders.some((h) => h && word.endsWith(h)))
      throw Error(missing)
    if (!unique(resolved.field)) throw Error(missing)
    return resolved
  }
  const write = (range: string, value: number | string): Write => ({
    op: 'write',
    sheetId: tab.sheetId,
    range,
    cells: [[value]],
  })
  const calculate = (field: Field) => {
    if (rows.some((r) => nonScalar.test(spot(r.index, field.index).source.format?.numberFormat ?? '')))
      throw Error('该列含特殊显示单位，请指定单元格核对格式')
    return one(metrics.computed.filter((m) => key(m.name) === field.key))
  }
  return { rows, metricsByName, allHeaders, unique, find, spot, fields, write, calculate }
}
export async function resolveTableRequest(
  doc: WorkDocument,
  primary: TableRequest,
  ask:(text:string)=>Promise<string>,
  previous?: ReadSet,
  witness?:TableRequest,
): Promise<{ answer: string; subset?: ReadSet } | { operations: Write[]|Format[]; proof: CellProof }> {
  const tabs = doc.view.sheets as Tab[] | undefined
  let tab = tabs?.[0]
  const sample = tab?.samples[0]
  if (
    !tabs ||
    tabs.length !== 1 ||
    !tab ||
    tab.sheetId !== doc.view.activeSheetId ||
    doc.mode !== 'spreadsheet' ||
    !sample ||
    doc.view.selection ||
    tab.truncated
  )
    throw Error('没有读到完整的当前表格，请指定工作表和单元格范围')
  if (!tab.table && !previous) {
    const reading = await translatedInquiry(sample, primary, witness, ask)
    if (reading) {
      tab = { ...tab, table: reading.table, metrics: reading.metrics }
      primary = reading.inquiry
      witness = reading.inquiry
    }
  }
  if (!tab.table || !tab.metrics) throw Error('没能区分表头和记录，请直接说出当前表的字段名')
  const { rows, metricsByName, allHeaders, unique, find, spot, fields, write, calculate } = resolve(
    tab,
    tab.table,
    tab.metrics,
    sample,
  )
  const aligned = witness
    ? alignTableNames(primary, witness, {
        records: rows.map((r) => r.key),
        measures: allHeaders,
        category: key(tab.table.category.name),
      })
    : primary
  if (!aligned) throw Error(missing)
  const request = bindUnit(aligned, allHeaders)
  const proof: CellProof = { sheetId: tab.sheetId, range: sample.range, formulas: [], message: '' }
  if (request.kind === 'cellStyle') {
    const axis = tab.table.seriesBy === 'rows' ? '列' : '行'
    if (request.axis && request.axis !== axis) throw Error('条件所在方向和表格方向不同，请确认行或列')
    if (!rows.length || rows.some((r) => !r.key) || new Set(rows.map((r) => r.key)).size !== rows.length)
      throw Error(missing)
    const tests = request.conditions.map(({ field, limit }) => {
      const values = calculate(one(fields(field))).values
      if (values.length !== rows.length || rows.some((r) => !Number.isFinite(values[r.index - 1]))) throw Error(missing)
      return { values, limit }
    })
    const filtered = rows.filter((r) => tests.every((test) => satisfies(test.values[r.index - 1]!, test.limit)))
    if (!tests.length || !filtered.length) throw Error('没有匹配的记录，格式未修改')
    const target = request.target
    // Never widen multiple disjoint numeric runs to include text columns.
    // Mixed columns could hide another number: require a named field instead.
    const width = axis === '行' ? sample.cells[0]!.length : sample.cells.length
    if (target.by === 'numeric' && metricsByName.length !== width - 1)
      throw Error('表格含混合类型，请明确要调整格式的列名')
    const indices =
      target.by === 'numeric'
        ? metricsByName.map((f) => f.index)
        : target.by === 'labels'
          ? [0]
          : target.by === 'field'
            ? [one(fields(target.name)).index]
            : Array.from({ length: width }, (_, i) => i)
    if (!indices.length || indices.some((c, i) => c !== indices[0]! + i)) throw Error(missing)
    const operations: Format[] = filtered.map((row) => {
      const first = spot(row.index, indices[0]!).ref,
        last = spot(row.index, indices.at(-1)!).ref
      for (const c of indices) {
        const { source, r, c: column } = spot(row.index, c)
        if (source.formula) proof.formulas.push({ r, c: column, formula: source.formula })
      }
      return {
        op: 'format',
        sheetId: tab.sheetId,
        format: request.format,
        range: first === last ? first : first + ':' + last,
      }
    })
    if (operations.length > 26) throw Error('符合条件的记录较多，请缩小条件范围')
    proof.message = '已调整 ' + filtered.length + ' 项记录的格式，共 ' + filtered.length * indices.length + ' 个单元格'
    return { operations, proof }
  }
  if (request.kind === 'inquiry' || request.kind === 'match' || request.kind === 'countedSum'||request.kind==='lookup'||request.kind==='which'||request.kind==='whichMatch') {
    const category = key(tab.table.category.name)
    if (
      !category ||
      ('category' in request && !categories(category).includes(key(request.category))) ||
      allHeaders.filter((h) => h === category).length !== 1 ||
      !rows.length ||
      rows.some((row) => !row.key) ||
      new Set(rows.map((row) => row.key)).size !== rows.length
    )
      throw Error(missing)
    const seriesBy = tab.table.seriesBy
    if (request.kind === 'inquiry') {
      return evaluateInquiry(
        request,
        {
          rows,
          category,
          seriesBy,
          column(name) {
            const f = one(fields(name))
            return { name: f.name, values: calculate(f).values }
          },
        },
        previous,
      )
    }
    const measure = (s: string) => readMeasure(key(s), metricsByName, allHeaders, ask)
    if (request.kind === 'lookup') {
      if (request.axis !== (tab.table.seriesBy === 'rows' ? '列' : '行')) throw Error(missing)
      const row = one(rows.filter((r) => r.key === key(request.label)))
      const field = await measure(request.question)
      const value = calculate(field).values[row.index - 1]
      if (!Number.isFinite(value)) throw Error(missing)
      const { ref } = spot(row.index, field.index)
      return { answer: row.name + '，' + field.name + ' ' + value + '（' + ref + '）' }
    }
    if (request.kind === 'which') {
      const field = await measure(stripCategory(key(request.subject), category))
      const { values } = calculate(field)
      if (values.length !== rows.length || rows.some((r) => !Number.isFinite(values[r.index - 1]))) throw Error(missing)
      const high = request.extreme === 'max'
      const value = values.reduce((a, b) => (high ? Math.max(a, b) : Math.min(a, b)))
      const winners = rows.filter((r) => values[r.index - 1] === value)
      const summary =
        winners.length > 1 ? '，并列 ' + winners.length + ' 项' + (winners.length > 8 ? '，前 8 项' : '') : ''
      return {
        subset: { seriesBy, indices:winners.map(r=>r.index) },
        answer:
          field.name +
          (high ? '最高 ' : '最低 ') +
          value +
          summary +
          '，' +
          winners
            .slice(0, 8)
            .map((r) => r.name)
            .join('、'),
      }
    }
    if (request.kind === 'countedSum') {
      if (rows.length !== request.size) throw Error('当前表共 ' + rows.length + ' 项，与提到的数量不符，请明确求和范围')
      const field = one(fields(request.target))
      return {
        answer:
          '当前表 ' +
          rows.length +
          ' 个' +
          tab.table.category.name +
          '，' +
          field.name +
          '合计 ' +
          calculate(field).total,
      }
    }
    // Only evaluate predicates on complete, uniquely named series. A
    // missing value is unknown rather than zero or a negative result.
    const tests: {name:string;values:number[];limit:Limit}[] = []
    for(const [i,{ field, limit }] of request.conditions.entries()){
      const metric = request.kind==='match'?one(fields(field)):await measure(i===0?stripCategory(key(field),category):field)
      const { values } = calculate(metric)
      if (values.length !== rows.length || rows.some((r) => !Number.isFinite(values[r.index - 1]))) throw Error(missing)
      tests.push({ name: metric.name, values, limit })
    }
    const hits = rows.filter((row) => tests.every((t) => satisfies(t.values[row.index - 1]!, t.limit)))
    const total = '符合条件的' + tab.table.category.name + '共 ' + hits.length + ' 项'
    if (!hits.length || (request.kind==='match' && request.count)) return { answer: total }
    const names = hits
      .slice(0, 8)
      .map(
        (row) =>
          row.name +
          (hits.length === 1 ? '（' + tests.map((t) => t.name + ' ' + t.values[row.index - 1]).join('，') + '）' : ''),
      )
    const labels=request.kind==='whichMatch'&&hits.length!==1?'按'+tests.map(t=>t.name).join('、')+'，':''
    return { subset: {seriesBy,indices:hits.map(r=>r.index)}, answer: labels+total + (hits.length > 8 ? '，前 8 项' : '') + '，' + names.join('、') }
  }
  // Both recognizers may choose the same spelling for two different
  // live labels. Sound can veto a write, never introduce a target.
  // Share work only within this snapshot, including a multi-cell edit.
  const sounds = new Map<string,string | undefined>()
  const pronunciation = (name:string) => {
    // Use the same tone-independent comparison as the joined-address
    // resolver. A polyphonic heading can have an uncertain final tone.
    if (!sounds.has(name)) sounds.set(name,recordKey(name))
    return sounds.get(name)
  }
  const ambiguous = (name:string, axis:string[]) => {
    const sound = pronunciation(name)
    return sound && axis.some(other => other !== name && other.length === name.length && pronunciation(other) === sound)
  }
  if (request.kind === 'label') {
    const rowsAcross = tab.table.seriesBy === 'rows'
    const names = [
      ...rows.map((r) => ({ axis: rowsAcross ? 'column' : 'row', name: r.key, ...spot(r.index, 0) })),
      ...metricsByName.map((f) => ({ axis: rowsAcross ? 'row' : 'column', name: f.key, ...spot(0, f.index) })),
    ]
    const item = one(names.filter((h) => h.name === key(request.target)))
    if (request.qualifier || request.prefix) {
      if (ambiguous(item.name,[...allHeaders,...rows.map(r=>r.key)])) throw Error(missing)
      // A spoken classifier or a leading role may also be part of
      // another real title. Require one unambiguous boundary.
      const readings=[{target:item.name,prefix:request.prefix??''}]
      if(request.heard){
        const category=key(tab.table.category.name)
        const labels=[category,...allHeaders,...rows.map(r=>r.key)]
        const heard=key(request.heard.target)
        if(labels.includes(heard)||labels.includes(key(request.value))||category===item.name||
           ambiguous(item.name,[category]))throw Error(missing)
        readings.push(request.heard,{target:heard,prefix:request.heard.place})
      }
      const boundaries=readings.flatMap(r=>headerScopes(key(r.prefix)).map(prefix=>({
        prefix,full:prefix+key(r.target)+key(request.qualifier??'')
      })))
      // Both a table phrase and a classifier can border the same name.
      // Check all alternative boundaries that still span that name.
      const competitors = [...allHeaders, ...rows.map(r => r.key)]
      if (boundaries.some(({ prefix, full }) => competitors.some(name => {
        if (name.length <= item.name.length) return false
        // The final role syllable may be part of a longer literal
        // heading, even when the other recognizer spells it as 列名.
        if (prefix.endsWith('列名') && !request.qualifier && name.length<=full.length) {
          const alternative=full.slice(-name.length)
          const sound=pronunciation(name)
          if (alternative===name || (prefix.slice(0,-1)+'明'+item.name).endsWith(name) ||
              sound && sound===pronunciation(alternative)) return true
        }
        const start = Math.max(0, prefix.length + item.name.length - name.length)
        const at = full.indexOf(name, start)
        return at >= 0 && at <= prefix.length
      }))) throw Error(missing)
    }
    if (
      (request.axis && item.axis !== request.axis) ||
      allHeaders.includes(key(request.value)) ||
      allHeaders.filter((h) => h === item.name).length + rows.filter((r) => r.key === item.name).length !== 1
    )
      throw Error(missing)
    if (
      item.source.formula ||
      typeof item.source.value !== 'string' ||
      names.some((h) => h.name === key(request.value)) ||
      !/^[\p{L}]/u.test(request.value)
    )
      throw Error('标签重名或不是普通文本，未修改')
    proof.message = item.ref + ' 已改为「' + request.value + '」'
    return { operations: [write(item.ref, request.value)], proof }
  }
  if (request.kind === 'numbers') {
    let changes = request.changes
    // Short 加/减 needs two readings to distinguish a record prefix
    // or arithmetic expression from an instruction to mutate a cell.
    if ((request.recipient || request.addressedDelta || request.joined) && !witness) throw Error(missing)
    if (request.locator) {
      if (!witness || (!request.groupAxis && request.changes.length !== 1)) throw Error(missing)
      const recordsInColumns = tab.table.seriesBy === 'rows'
      const column = request.groupAxis === 'measure' ? !recordsInColumns : recordsInColumns
      const frame = request.measureFrame
      if (frame?.axis && !frame.axis.endsWith('块') &&
          !(column ? /[列栏]$/u : /行$/u).test(frame.axis)) throw Error(missing)
      const scoped = request.groupAxis === 'measure' && (!!frame || /^(?:里面?|中)$/u.test(request.locator) || /[把将]$/u.test(request.locator))
      const recordCue = !request.groupAxis && request.locationCue && /(?:条(?:记录)?|[项份]|[这那]边)$/u.test(request.locator)
      const fieldColumn = column && request.groupAxis==='measure' && request.locator.endsWith('栏')
      if (!scoped && !recordCue && !fieldColumn && !request.locator.endsWith('个') && !request.locator.endsWith(column ? '列' : '行')) throw Error(missing)
      // The two readings matched before resolving any preposition.
      // Consider all literal splits on the live sheet, including no
      // split. Neither the first row nor a competing header may be lost.
      if (request.groupAxis === 'measure') {
        const head = changes[0]!
        const [name, metric] = head.target.split('的')
        if (scoped || request.measureLead) {
          // The same seam occurs in a fronted measure such as
          // “库存，请把大桥改成…”: 请把大桥 could itself be a full name.
          // “库存里面大桥” can also denote a literal label such as
          // 面大桥 or 库存里. Do not let punctuation choose the split.
          if (!name || !metric || changes.length < 2) throw Error(missing)
          const bridge = frame ? frame.axis + frame.link + frame.connectors[0] : request.locator
          const combined = metric + bridge + name
          // The final syllable of an edit verb may begin a longer field.
          const intro = frame?.intro ?? request.measureLead ?? ''
          const prefix = intro + metric
          const spoken = intro + combined
          if ([...allHeaders,...rows.map(r=>r.key)].some(label =>
            label.length > metric.length && (combined.startsWith(label) || prefix.endsWith(label) || spoken.startsWith(label)) ||
            label.length > name.length && combined.endsWith(label))) throw Error(missing)
        }
        if (!scoped && name && metric && /^(里|中)/u.test(name)) {
          const scopes = ['', '里', '里面', '中'].filter(s => name.startsWith(s))
          const candidates = scopes.map(s => name.slice(s.length)).filter(Boolean)
          if (scopes.some(s => allHeaders.includes(metric + request.locator + s)) ||
              candidates.some(n => allHeaders.includes(n))) throw Error(missing)
          const matches = rows.filter(r => candidates.includes(r.key))
          if (matches.length !== 1 || matches[0]!.key.length < 2) throw Error(missing)
          changes = [{ ...head, target: matches[0]!.key + '的' + metric }, ...changes.slice(1)]
        }
      }
      for (const [i,change] of changes.entries()) {
        const [record,measure] = change.target.split('的')
        if (!record || !measure) throw Error(missing)
        const suffix = frame ? request.references?.[i] :
          i && request.groupAxis === 'record' ? request.references?.[i-1] : undefined
        if (frame) {
          if (suffix && (recordsInColumns ? /行/u : /列/u).test(suffix)) throw Error(missing)
          // “然后把新城” may end in a literal label such as “把新城”.
          // Punctuation alone cannot choose which record was addressed.
          const connector = frame.connectors[i]
          if (connector) {
            const spoken = connector + record
            if ([...allHeaders,...rows.map(r => r.key)].some(label =>
              label.length > record.length && spoken.endsWith(label))) throw Error(missing)
          }
        }
        if (suffix) {
          const longer = record + suffix
          if (rows.some(r => r.key.length > record.length && longer.startsWith(r.key)) ||
              allHeaders.some(h => h === longer || (frame && h.length > record.length && longer.startsWith(h)))) throw Error(missing)
        }
        if (request.locationCue) {
          const {lead,link,ending} = request.locationCue
          const address = record + request.locator + link + measure
          const alternate = request.locationCue.alternate
          if (alternate) {
            // A town, bank or longer literal header can explain the
            // device wording. Check both possible source strings before
            // stripping the marker, including a partial prefix match.
            const original = record + alternate + link + measure
            if (rows.some(r => r.key.length > record.length && (original.startsWith(r.key) ||
                r.key.startsWith(record+alternate[0]) || r.key.startsWith(record+'这'))) ||
                allHeaders.some(h => h.length > measure.length && original.endsWith(h))) throw Error(missing)
          }
          // No part of a spoken introducer, locator or scalar suffix
          // may also complete a different row or a literal heading.
          // A literal name can span BOTH seams, e.g. a prefix plus
          // the record and a row marker. Check the complete utterance.
          const heard = lead + address + ending + request.locationCue.verb
          if (recordCue && /[项份]$/u.test(request.locator)) {
            // A neutral counter gives no physical axis. A matching or
            // longer literal on the other axis cannot be ruled out by it.
            if (allHeaders.includes(record) || rows.some(r => r.key === measure) ||
                ambiguous(record,allHeaders) || ambiguous(measure,rows.map(r=>r.key)) ||
                allHeaders.some(h => h.length > record.length && h.includes(record) && heard.includes(h)) ||
                rows.some(r => r.key.length > measure.length && r.key.includes(measure) && heard.includes(r.key)))
              throw Error(missing)
          }
          if (rows.some(r => r.key.length > record.length && r.key.includes(record) && heard.includes(r.key)) ||
              allHeaders.some(h => h.length > measure.length && h.includes(measure) && heard.includes(h)) ||
              (ending && [ending.slice(1),measure+ending,measure+ending.slice(1)].some(h=>allHeaders.includes(h))))
            throw Error(missing)
        }
        const spoken = record + request.locator + measure
        if (rows.filter(r => r.key === record).length !== 1 || allHeaders.filter(h => h === measure).length !== 1 ||
            rows.some(r => r.key.length > record.length && spoken.startsWith(r.key)) ||
            allHeaders.some(h => h.length > measure.length && spoken.endsWith(h))) throw Error(missing)
        if (!request.groupAxis) continue
        // Without a pause, the end of a number can be the beginning
        // of another record name. Reject both interpretations together.
        const collides = rows.some(({key}) => key === measure || key === record + '的' ||
          (key !== record && key.replace(/^[零一二三四五六七八九十两百千]+/u,'') === record))
        if (collides || allHeaders.includes(measure + request.locator) || allHeaders.includes(record)) throw Error(missing)
      }
    }
    if (request.distribution) {
      // A conjunction may be part of a real name. Do not split a single
      // literal row or header into a broadcast to two different cells.
      const pairs = request.changes.map((c) => c.target.split('的').map(key))
      const labels = [...allHeaders, ...rows.map((r) => r.key)]
      for (const axis of [0, 1]) {
        const joined = pairs.map((pair) => pair[axis]).join('|')
        if (
          labels.some(
            (label) =>
              /、|,|以及|还有|和|跟|与/u.test(label) &&
              joined.includes(label.replace(/、|,|以及|还有|和|跟|与/gu, '|')),
          )
        )
          throw Error('表里的名称含有连接词，请逐个说出要改的单元格')
      }
    }
    let prior: Field | undefined
    const seen = new Set<string>()
    const deltas:CellDelta[]=[]
    const rowNames = rows.map(item => item.key)
    const operations = changes.map((change, i) => {
      const { row, field, source, ref,r,c } = find(change.target, prior)
      if (ambiguous(row.key,rowNames) || ambiguous(field.key,allHeaders)) throw Error(missing)
      if (request.locator && row.key + '的' + field.key !== change.target) throw Error(missing)
      for (const heard of [primary, witness]) {
        const suffix = heard?.kind === 'numbers' && heard.changes[i]?.possibleSuffix
        if (suffix && allHeaders.includes(field.key + suffix)) throw Error(missing)
      }
      prior = row
      if (seen.has(ref)) throw Error('同一单元格出现了两次，请再确认要改的值')
      seen.add(ref)
      if (source.formula) throw Error(ref + ' 是公式格，已保留原公式')
      if (
        typeof source.value !== 'number' ||
        !Number.isFinite(source.value) ||
        nonScalar.test(source.format?.numberFormat ?? '')
      )
        throw Error('无法确认 ' + ref + ' 的数字单位，未修改')
      const result =
        change.op === 'set' ? change.amount : source.value + (change.op === 'add' ? change.amount : -change.amount)
      const value = Number(result.toPrecision(15))
      if (
        !Number.isFinite(result) ||
        Math.abs(result) > Number.MAX_SAFE_INTEGER ||
        (change.op !== 'set' && value === source.value) ||
        Math.abs(result - value) > Number.EPSILON * Math.abs(result)
      )
        throw Error('不能精确表示修改后的数字，未修改')
      if(change.limit&&!satisfies(value,change.limit))throw Error('结果不满足指定的数值限制，整组未修改')
      deltas.push({ref,row:r,column:c,axis:tab.table!.seriesBy,before:source.value,after:value})
      return write(ref, value)
    })
    proof.deltas=deltas
    if (request.protect !== undefined) {
      const column = request.protect ? one(fields(request.protect)) : undefined
      for (const metric of column ? [column] : metricsByName)
        for (const row of rows) {
          const { r, c, source } = spot(row.index, metric.index)
          if (source.formula) proof.formulas.push({ r, c, formula: source.formula })
        }
      if (!proof.formulas.length) throw Error('没有核对到要求保留的公式，未修改')
    }
    proof.message =
      operations.map((x) => x.range + ' 已改为 ' + x.cells[0][0]).join('，') +
      (proof.formulas.length ? '，公式未变' : '')
    return { operations, proof }
  }
  if (request.kind === 'value' || request.kind === 'history') {
    const { row, field, ref } = find(request.target,undefined,true)
    const value = calculate(field).values[row.index - 1]
    if (value === undefined) throw Error('未读到可确认的数值')
    const reply = row.name + '，' + field.name + ' ' + value + '（' + ref + '）'
    return { answer: request.kind === 'history' ? '没有单元格修改历史。当前' + reply : reply }
  }
  // Read a sorted copy, never reorder the actual sheet. A time qualifier
  // must not turn a sheet-wide total into a claim about a specific date.
  const subject = key(request.target)
  const scope = metricsByName.filter((m) => {
    if (!subject.endsWith(m.key)) return false
    const prefix = subject.slice(0, -m.key.length).replace(/的$/u, '')
    const head = request.population ? prefix.replace(/^今天/u, '') : prefix
    if (!head || head === '全表') return true
    const descriptor = /^(?:各个?|每个|全部|所有)([\p{L}]{0,16})$/u.exec(head)?.[1]
    return (
      descriptor !== undefined &&
      (descriptor === key(tab.table!.category.name) ||
        /^(?:项目|记录|地区|场地|站点|门店|地点|条目|行|列|部门|组别|组|类别|分类)?$/u.test(descriptor))
    )
  })
  const field = one(scope)
  if (!unique(field)) throw Error(missing)
  const series = calculate(field)
  const total = '全表 ' + rows.length + ' 项（按' + tab.table.category.name + '）'
  if (request.kind === 'sum')
    return { answer: (request.population ? '无法确认日期。' : '') + total + '，' + field.name + '合计 ' + series.total }
  if (rows.some((r) => !r.key) || new Set(rows.map((r) => r.key)).size !== rows.length)
    throw Error('标签有重名或空值，无法逐项报出排序')
  const order = rows.map((row) => ({ name: row.name, num: series.values[row.index - 1]! }))
  const desc = request.kind === 'descending'
  order.sort((a, b) => (desc ? b.num - a.num : a.num - b.num))
  return {
    answer:
      total +
      '，' +
      field.name +
      (desc ? '降序' : '升序') +
      (order.length > 8 ? '前 8 项' : '') +
      '，' +
      order
        .slice(0, 8)
        .map((r) => r.name + ' ' + r.num)
        .join('、'),
  }
}
