import { isDeepStrictEqual } from 'node:util'
import { pinyin } from 'pinyin-pro'
import { adjacentLabel, sameLabel } from './interface-sounds'
import { contextualRecord, gridSound, numericAddress, numericLabel } from './office-speech'
import {
  dimensions,
  splitProjection,
  sameIndex,
  spokenRecordRead,
  recordKey,
  recordAgreement,
  namedTerm,
  restoreGroup,
  type MatrixVocabulary as Names,
} from './matrix-vocabulary'
import type { TableRequest } from './table-request'

type Axis = 'records' | 'measures'
type Visitor = (axis: Axis, value: string) => string

// This is an allowlist of names already present in the sheet. Do not
// visit any new label, literal, quantity, unit, condition operator or verb.
function transform(input: TableRequest, visit: Visitor): TableRequest {
  const measure = (name: string) => visit('measures', name)
  const record = (name: string) => visit('records', name)
  const cell = (name: string) => {
    const terms = input.kind === 'numbers' ? numericAddress(name) : name.split('的')
    return terms?.length === 2 ? record(terms[0]!) + '的' + measure(terms[1]!) : name
  }
  switch (input.kind) {
    case 'value':
    case 'history':
      return { ...input, target: cell(input.target) }
    case 'numbers':
      // A boundary ambiguity in either reading is checked separately.
      // “加上” and “增加” must still agree on the entire operation.
      return { ...input, changes: input.changes.map(({possibleSuffix: _, ...c}) => ({ ...c, target: cell(c.target) })) }
    case 'lookup':
      return { ...input, label: record(input.label) }
    case 'countedSum':
      return { ...input, target: measure(input.target) }
    case 'cellStyle':
      return {...input,conditions:input.conditions.map(c=>({...c,field:measure(c.field)})),
        target:input.target.by==='field'?{by:'field',name:measure(input.target.name)}:input.target}
    case 'match':
    case 'whichMatch':
      return { ...input, conditions: input.conditions.map((c) => ({ ...c, field: measure(c.field) })) }
    case 'inquiry': {
      const selection = input.selection
      return {
        ...input,
        measures: input.measures.map(measure),
        selection:
          selection.by === 'names'
            ? { ...selection, labels: selection.labels.map(record) }
            : selection.by === 'predicate'
              ? {
                  ...selection,
                  conditions: selection.conditions.map((c) => ({ ...c, field: measure(c.field) })),
                  ...(selection.filter?.by === 'mean' && { filter: { ...selection.filter, field: measure(selection.filter.field) } }),
                }
              : selection,
      }
    }
    default:
      return input
  }
}

// A locative particle belongs to the record, not the field. Preserve the
// axis for find(), which checks both the physical orientation and collisions
// with a longer literal name. A homophone never supplies this qualifier by itself.
function locator(left: string, right: string) {
  const a = /^(.{1,32})([这那纳娜](?:一|1)?)([行列型形航])$/u.exec(left)
  const b = /^(.{1,32})([这那纳娜](?:一|1)?)([行列型形航])$/u.exec(right)
  if (!a || !b || a[2]!.slice(1) !== b[2]!.slice(1)) return
  const particle = [a, b].find(m => /^[那这]/u.test(m[2]!) && /[行列]/u.test(m[3]!))?.[2]
  if (!particle || (a[2] !== b[2] && [a, b].some(m => m[2]!.startsWith('这')))) return
  const word = [a[3], b[3]].find((c) => c === '行' || c === '列')
  if (!word || (word === '列' && a[3] !== b[3]) || (word === '行' && (a[3] === '列' || b[3] === '列'))) return
  return { left: a[1]!, right: b[1]!, suffix: particle + word }
}
// A descriptive cell read has two independent, named coordinates.
// "That row/column" can be conversational shorthand in a rotated
// matrix. Only relax it for a uniquely named pair and report the real
// coordinates. Never reinterpret a physical range or a write this way.
function descriptivePlace(left: string, right: string) {
  const ordinary = locator(left, right)
  if (ordinary) return ordinary.suffix.length === 2 ? { ...ordinary, suffix: '' } : ordinary
  const qualified = /^(.{2,26})[那这][一1]栏$/u.exec(left)
  if (qualified && left === right) return { left: qualified[1]!, right: qualified[1]!, suffix: '' }
  const a = left.slice(-2),
    b = right.slice(-2)
  if (
    Math.min(left.length, right.length) < 4 ||
    !['那栏', '这栏'].some((word) => sameLabel(word, a) && sameLabel(word, b))
  )
    return
  return { left: left.slice(0, -2), right: right.slice(0, -2), suffix: '' }
}
const overlap = (reference: string, heard: string) =>
  Array.from(reference)
    .slice(1)
    .some((_, i) => heard.slice(i, i + 2) === reference.slice(i, i + 2))

// Mandarin sandhi and polyphonic characters can change one tone.
// Accept it only for a long measurement with an exactly identified
// record on both paths and a stable written stem on both paths.
function stableMeasure(name: string, left: string, right: string, anchored: boolean) {
  if (!overlap(name, left) && !overlap(name, right)) return false
  const sound = gridSound(name)
  if (!sound) return false
  if ([left, right].some((s) => gridSound(s) === sound)) return true
  if (!anchored || name.length < 4 || !overlap(name, left) || !overlap(name, right)) return false
  const tones = sound.split(' ')
  return [left, right].every(
    (s) =>
      gridSound(s)
        ?.split(' ')
        .filter((syllable, i) => syllable !== tones[i]).length === 1,
  )
}

// 栏 can qualify either member of a named pair. It supplies no physical
// direction and cannot select a range. Require the entire same assignment
// twice, and retain literal labels (including text headers) as competitors.
const recordMarker = /[这那](?:(?:一|1)?[栏条]|边)$/u
const metricMarker = /(?:[这那](?:一|1)?栏|赶紧|马上|立刻|尽快|赶快)$/u
function markedIntersection(target: string) {
  const [record = '', field] = target.split('的')
  return !!field && (recordMarker.test(record) || metricMarker.test(field))
}
function namedItem(input: Extract<TableRequest, { kind: 'numbers' }>, names: Names) {
  const change = input.changes[0]!
  const [subject, metric, extra] = change.target.split('的')
  if (!subject || !metric || extra !== undefined) return
  // 那边 can qualify a record while 赶紧 modifies the following
  // verb. Two competing address qualifiers still cannot select a cell.
  if (recordMarker.test(subject) && /[这那](?:一|1)?栏$/u.test(metric)) return
  const labels = [...names.records, ...names.measures]
  if (labels.length > 512) return
  const resolve = (name: string, axis: string[], marker: RegExp) => {
    const short = name.replace(marker, '')
    const literal = axis.includes(name) && !labels.includes(short) ? name : short
    if (literal.length < 2 || !axis.includes(literal)) return
    const sound = recordKey(literal)
    if (labels.filter(s => s === literal || (sound && recordKey(s) === sound)).length !== 1) return
    if (labels.some(s =>
      (s.length > literal.length && s.includes(literal) && change.target.includes(s)) ||
      (s !== literal && sameLabel(s, name))
    )) return
    return literal
  }
  const row = resolve(contextualRecord(subject), names.records, recordMarker)
  const field = resolve(metric, names.measures, metric.endsWith('直接') ? /直接$/u : metricMarker)
  if (row && field) return { ...input, changes: [{ ...change, target: row + '的' + field }] }
}

// Resolve a single spoken intersection. The labels are copied literally,
// never selected by sound. Phonetic matches can only disqualify a split.
function joinedCell(input: Extract<TableRequest,{kind:'numbers'}>, names: Names) {
  const change = input.changes[0]
  if (!input.joined || !change || input.changes.length !== 1) return
  if (change.op !== 'set' && (!/(?:[把将]|^帮我)$/u.test(input.joined.intro) ||
      !(change.op === 'add' ? /^(?:增加|加上?)$/u : /^(?:减少|减[去掉]?)$/u).test(input.joined.verb))) return
  const pair=jointLabels(change.target,input.joined.intro,input.joined.verb,names)
  if(pair)return {...input,changes:[{...change,target:pair[0]+'的'+pair[1]}]}
}

function jointLabels(address:string,intro:string,verb:string,names:Names) {
  const rows = names.records.filter(name=>name.length >= 2 && address.startsWith(name))
  const fields = names.measures.filter(name=>name.length >= 2 && address.endsWith(name))
  const join = address.includes('的') ? '的' : ''
  if (rows.length !== 1 || fields.length !== 1 || rows[0]! + join + fields[0]! !== address) return
  const row = rows[0]!, field = fields[0]!
  const labels = [...names.records,...names.measures,names.category ?? ''].filter(Boolean)
  const heard = intro + address + verb
  const rowKey = recordKey(row), fieldKey = recordKey(field)
  if (!rowKey || !fieldKey || labels.length > 512) return
  const sound = join ? recordKey(address) : rowKey + ' ' + fieldKey
  if (!sound) return
  for (const word of labels) {
    if (word === row || word === field || word.length < 2 || word.length > address.length) continue
    const key = recordKey(word)
    if (key && (key === sound || sound.startsWith(key+' ') || sound.endsWith(' '+key))) return
  }
  if (rowKey === fieldKey || labels.filter(w=>w === row || w === field).length !== 2) return
  if (labels.some(w=>w !== row && w !== field && w.length >= 2 &&
      (address.includes(w) || (heard.includes(w) && (w.includes(row) || w.includes(field)))))) return
  return [row,field] as const
}

const repeatedMarker=/(?:[这那](?:一|1)?项的?|的(?:那(?:一|1)?个)?)$/u

export function abbreviatedRecords(request?:TableRequest) {
  return request?.kind==='numbers'&&request.changes.slice(1).some(c=>repeatedMarker.test(c.target))
}

type NumericRequest = Extract<TableRequest,{kind:'numbers'}>

// In “把甲这一列的乙改成…，丙改成…”, the first target alone
// doesn't say which label is the field. The following unqualified
// records must all be on the same axis, and must not be headers.
export function batchFollowers(request?:TableRequest) {
  if(request?.kind!=='numbers'||request.groupAxis!=='record'||request.locationCue||
     request.changes.length<2||request.references?.length!==request.changes.length-1||
     request.references.some(Boolean))return
  return new Set(request.changes.slice(1).map(c=>c.target.split('的')[0]!))
}

function intersectGroup(request:NumericRequest,names:Names):NumericRequest|undefined {
  const followers=batchFollowers(request)
  if(!followers)return request
  const [metric,record]=request.changes[0]!.target.split('的')
  if(!metric||!record||!names.measures.includes(metric))return request
  if(names.records.includes(metric)||names.measures.includes(record)||!names.records.includes(record)||
     followers.has(record)||[...followers].some(s=>names.measures.includes(s)||!names.records.includes(s)))return
  const spoken=metric+request.locator+'的'+record
  if([...names.records,...names.measures].some(s=>
     (s.length>metric.length&&spoken.startsWith(s))||(s.length>record.length&&spoken.endsWith(s))))return
  const {references,...base}=request
  return {...base,groupAxis:'measure',changes:request.changes.map((c,i)=>
    ({...c,target:(i?c.target.split('的')[0]:record)+'的'+metric}))}
}

// “甲站的客流量改成 …，乙站的改成 …” repeats the measure,
// not the record. A trailing 的 must survive for every abbreviation
// in at least one reading. A bare name alone can be a second column.
function sharedMeasure(first:NumericRequest,second:NumericRequest,names?:Names): NumericRequest | undefined {
  if(first.changes.length<2||first.changes.length!==second.changes.length||
     [first,second].some(q=>Object.keys(q).some(k=>k!=='kind'&&k!=='changes')||
       q.changes.some(c=>c.op!=='set'||c.limit||c.possibleSuffix)))return
  const head=first.changes[0]!
  const other=second.changes[0]!
  if(head.amount!==other.amount)return
  const split=/^([^的]{2,30})的([^的]{2,30})$/u
  const target=split.exec(head.target),peer=split.exec(other.target)
  if(!target||!peer||target[1]!==peer[1])return
  const subject=target[1]!,x=target[2]!,y=peer[2]!
  let measure=x
  // Only one shared heading is spoken. A polyphonic suffix need not
  // sound the same in isolation. Match the complete word and the tone
  // of the differing character, then require one literal live heading.
  if(x!==y){
    if(!/[这那](?:一|1)?项$/u.test(subject)||x.length<3||!sameLabel(x,y))return
    const at=Array.from(x).flatMap((s,i)=>s!==y[i]?[i]:[])
    if(at.length!==1)return
    const index=at[0]!
    if(pinyin(x[index]!,{toneType:'num'})!==pinyin(y[index]!,{toneType:'num'}))return
    if(names){
      if(names.records.length+names.measures.length>=512)return
      const hits=[...names.records,...names.measures,names.category??''].filter(n=>sameLabel(n,x))
      if(hits.length!==1||(hits[0]!==x&&hits[0]!==y))return
      measure=hits[0]!
    }
  }
  const row=subject.replace(/(?:[这那](?:一|1)?(?:项|条记录)(?:里|中)?|对应)$/u,'')
  const records=[row]
  for(let i=1;i<first.changes.length;i++){
    const a=first.changes[i]!,b=second.changes[i]!
    const reference=a.target.replace(repeatedMarker,'')
    if(a.amount!==b.amount||reference!==b.target.replace(repeatedMarker,'')||
       !(repeatedMarker.test(a.target)||repeatedMarker.test(b.target)))return
    records.push(reference)
  }
  if(new Set(records).size!==records.length||
     records.some(s=>!/^\p{Script=Han}{2,20}$/u.test(s)||/[的哪这那谁或第]|其他|另外|其余|剩下|全部|所有|合计|总计/u.test(s)))return
  if(!names)return first
  // The sheet, in either orientation, must have a single literal cell
  // per request. Do not erase a possible longer name or turn a different
  // measure (including a text header) into an abbreviated record.
  const labels=[...names.records,...names.measures,names.category??'']
  if(labels.length>512||names.measures.filter(n=>n===measure).length!==1||
     names.records.includes(measure)||(subject!==row&&(labels.includes(subject)||labels.includes(head.target)||labels.includes(other.target))))return
  // “乙的那个” may itself be a record, or refer to a field literally
  // named 那个. Either possibility blocks the entire batch.
  for(const q of [first,second])for(const {target} of q.changes.slice(1)){
    const marker=repeatedMarker.exec(target)?.[0]
    if(marker&&marker!=='的'&&(labels.includes(target)||labels.includes(marker)||labels.includes(marker.slice(1))||
       labels.includes(target.replace(/的$/u,''))))return
  }
  for(const record of records){
    const sound=recordKey(record)
    if(names.records.filter(n=>n===record).length!==1||names.measures.includes(record)||
       names.category===record||labels.includes(record+'的')||labels.includes(record+'的'+measure)||
       (sound&&labels.some(n=>n!==record&&n.length===record.length&&recordKey(n)===sound)))return
  }
  return {kind:'numbers',changes:first.changes.map((c,i)=>({...c,target:records[i]+'的'+measure}))}
}

// Before the lease, parse both readings into matching slots. Only the live
// matrix can settle a name. Keep record evidence literal. For a measurement
// require a unique pronunciation and, for writes, a literal witness or a
// tonal match with a shared stem in addition to a literal record name.
// With the possessive explicitly present there is no boundary to
// reconstruct. A single tone-identical character in an otherwise literal
// measure may be resolved *only* from the complete current sheet. Never
// combine this with an inferred row, qualifier, unit, or second edit.
function measuredCell(a: NumericRequest, b: NumericRequest, names?: Names): NumericRequest | undefined {
  if (a.changes.length !== 1 || b.changes.length !== 1 || a.groupAxis || a.unit || a.distribution ||
      a.changes[0]!.op !== 'set' || a.changes[0]!.limit) return
  const cue = a.locationCue
  if (!a.joined && (!a.locator || !cue || cue.alternate || cue.link !== '的')) return
  const at = (request: NumericRequest, target: string) =>
    ({ ...request, changes: [{ ...request.changes[0]!, target }] })
  if (!isDeepStrictEqual(at(a,''), at(b,''))) return
  const split = (q: NumericRequest) =>
    /^(\p{Script=Han}{2,16})的(\p{Script=Han}{3,16})$/u.exec(q.changes[0]!.target)
  const x = split(a), y = split(b)
  if (!x || !y || x[1] !== y[1]) return
  const row = x[1]!, left = x[2]!, right = y[2]!
  if (left.length !== right.length || /的/u.test(row + left + right)) return
  const chars = [...left], other = [...right]
  const index = chars.findIndex((v,i) => other[i] !== v)
  // Polyphonic characters outside the difference can switch tone with
  // context. Compare the changed syllable with tone and all base sounds.
  const tone = gridSound(left)?.split(' ')
  if (index < 0 || !tone?.[index] || chars.slice(index+1).join('') !== other.slice(index+1).join('') ||
      tone[index] !== gridSound(right)?.split(' ')[index] ||
      gridSound(left,false) !== gridSound(right,false)) return
  if (!names) return a // preflight, both readings are retained for the resolver
  const labels = [...names.records, ...names.measures, names.category ?? ''].filter(Boolean)
  if (labels.length > 512 || names.records.filter(value => value === row).length !== 1) return
  const heard = recordKey(left), anchor = recordKey(row)
  if (!heard || !anchor || labels.filter(label => recordKey(label) === anchor).length !== 1) return
  const choices = labels.filter(label => recordKey(label) === heard)
  const literal = choices[0]
  if (choices.length !== 1 || !literal || !names.measures.includes(literal) ||
      (literal !== left && literal !== right)) return
  // Check both surfaces for a longer literal heading or record.
  const stem = (a.joined?.intro ?? cue!.lead) + row + (a.locator ?? '') + '的'
  const end = a.joined?.verb ?? cue!.ending + cue!.verb
  if (labels.some(name => name.length > 1 && name !== row && name !== literal &&
      [left, right].some(word => (stem + word + end).includes(name)))) return
  return at(a, row + '的' + literal)
}

// Every clause in this form repeats the field and the value verb.
// Accept one tone-identical character in a record only when one reader
// supplied its exact spelling. An ambiguous clause vetoes the whole edit.
const qualifiedRow = /^(\p{Script=Han}{2,16}?)(对应|[这那](?:一|1)?项)的(\p{Script=Han}{2,16})$/u
function qualifiedWrites(a:NumericRequest,b:NumericRequest,names?:Names):NumericRequest|undefined {
  if(a.changes.length!==b.changes.length || !a.changes.length || a.changes.length>6 ||
     [a,b].some(q=>Object.keys(q).some(k=>k!=='kind'&&k!=='changes') ||
       q.changes.some(c=>c.op!=='set'||c.limit||c.possibleSuffix)))return
  const labels=names?[...names.records,...names.measures,names.category??''].filter(Boolean):[]
  if(labels.length>512)return
  let repaired=false
  const changes:NumericRequest['changes']=[]
  for(const [i,edit] of a.changes.entries()){
    const other=b.changes[i]!
    const left=qualifiedRow.exec(edit.target),right=qualifiedRow.exec(other.target)
    if(!left||!right||left[2]!==right[2]||left[3]!==right[3]||edit.amount!==other.amount)return
    const row=left[1]!,peer=right[1]!,measure=left[3]!
    if(/[的哪这那谁或第我你他她看查听说想要不别改设给]|全部|合计|是否|还是|其他|各自|一起|对应/u.test(row+peer+measure))return
    if(row!==peer){
      if(repaired||row.length!==peer.length||Array.from(row).filter((c,k)=>c!==peer[k]).length!==1||
         !gridSound(row)||gridSound(row)!==gridSound(peer)||recordKey(row)!==recordKey(peer))return
      repaired=true
    }
    if(!names)continue
    const unique=(word:string)=>{
      const sound=recordKey(word)
      const options=labels.filter(n=>n===word||sound&&n.length===word.length&&recordKey(n)===sound)
      return options.length===1?options[0]:undefined
    }
    const literal=unique(row)
    if(!literal||(literal!==row&&literal!==peer)||!names.records.includes(literal)||
       unique(measure)!==measure||!names.measures.includes(measure))return
    const heard=[edit.target,other.target,literal+'的'+measure]
    if(labels.some(n=>n!==literal&&n!==measure&&heard.some(line=>
      (n.length>row.length&&line.startsWith(n))||(n.length>measure.length&&line.endsWith(n)))))return
    const target=literal+'的'+measure
    if(changes.some(c=>c.target===target))return
    changes.push({...edit,target})
  }
  return names?{kind:'numbers',changes}:a
}

// A local recognizer can attach a surname to an introducer ending
// in 里. Require one literal preposition, the same rows and amounts, and
// no competing name spanning either reading. The check stays atomic.
function groupPlace(a:NumericRequest,b:NumericRequest,names?:Names):NumericRequest|undefined {
  const lead=a.locationCue?.lead,peer=b.locationCue?.lead
  if(!lead?.endsWith('表格里')||peer!==lead.slice(0,-1)+'李'||
     !isDeepStrictEqual(a,{...b,locationCue:{...b.locationCue,lead}}))return
  const first=a.changes[0]?.target.split('的')[0]
  if(!first||a.changes.length<2)return
  if(names&&[...names.records,...names.measures,names.category??''].some(s=>
    (s.length>first.length&&[lead,peer].some(prefix=>(prefix+first).endsWith(s)))||s.startsWith('李'+first)))return
  return a
}

// In a repeated address, one reader may attach the physical axis
// to the next record (e.g. 乙站行的 versus 乙站那行的). Keep both 行/列
// tokens and every operand. The short form might itself be a name.
function repeatedAxis(full:NumericRequest,short:NumericRequest,names?:Names):NumericRequest|undefined {
  if(full.groupAxis!=='record'||short.groupAxis!=='record'||!full.references||!short.references||
     full.references.length!==full.changes.length-1||full.changes.length<2||full.changes.length>6)return
  const j=full.references.findIndex((v,i)=>v!==short.references![i])
  if(j<0)return
  const suffix=full.references[j]!
  const marker=/^[这那]一?([行列])(的?)$/u.exec(suffix)
  const item=full.changes[j+1]!
  const [row,field]=item.target.split('的')
  if(!marker||!full.locator?.endsWith(marker[1]!)||short.references[j]!==marker[2]||
     !row||!field||row.length<2||field.length<2||/[行列]$/u.test(row))return
  const literal=row+marker[1]
  const changes=full.changes.slice(),references=full.references.slice()
  changes[j+1]={...item,target:literal+'的'+field}
  references[j]=marker[2]!
  if(!isDeepStrictEqual({...full,changes,references},short))return
  if(!names)return full
  const labels=[...names.records,...names.measures,names.category??''].filter(Boolean)
  if(labels.length>512||!names.records.includes(row)||!names.measures.includes(field))return
  const alternatives=[row,literal,row+suffix,literal+marker[2],row+suffix.replace(/的$/u,'')]
  const sounds=new Set(alternatives.map(recordKey))
  if(sounds.has(undefined)||labels.filter(s=>s===row||sounds.has(recordKey(s))).length!==1||
     labels.some(s=>s!==row&&s.length>row.length&&alternatives.some(form=>form.startsWith(s))))return
  return full
}

// A field-first batch may contain one homophone in the first record,
// including 里 heard as the surname 李. Keep the entire competing name
// until the live table can check it. No operand, axis or later row can
// come from a different interpretation.
function measureBatch(first:NumericRequest, second:NumericRequest, names?:Names):NumericRequest|undefined {
  if(first.groupAxis!=='measure' || !first.locator || !/^(?:[这那]一?)?[行列]$/u.test(first.locator) ||
     first.measureFrame || first.changes.length<2 || first.changes.length>6 || !second.changes.length)return
  const a=first.changes[0]!, b=second.changes[0]!
  const record=/^([里李])(\p{Script=Han}{2,16})的(\p{Script=Han}{2,16})$/u
  const x=record.exec(a.target),y=record.exec(b.target)
  if(!x||!y||x[3]!==y[3]||x[1]!=='里'&&y[1]!=='里'||
     !isDeepStrictEqual(first,{...second,changes:[{...b,target:a.target},...second.changes.slice(1)]}))return
  const field=x[3]!, left=x[1]!+x[2]!, right=y[1]!+y[2]!
  if(x[2]!.startsWith('面')||y[2]!.startsWith('面')||
     left.length!==right.length||Array.from(left).filter((c,i)=>c!==right[i]).length!==1||
     !gridSound(left)||gridSound(left)!==gridSound(right)||recordKey(left)!==recordKey(right)||
     first.changes.some(c=>c.op!=='set'||c.limit||c.possibleSuffix||!c.target.endsWith('的'+field)))return
  if(!names)return first
  const labels=[...names.records,...names.measures,names.category??''].filter(Boolean)
  if(labels.length>512)return
  const unique=(word:string,axis:string[])=>{
    const sound=recordKey(word)
    return sound && axis.includes(word) && labels.filter(s=>s===word||s.length===word.length&&recordKey(s)===sound).length===1
  }
  const row=names.records.find(s=>s===x[2]||s===y[2])
  if(!row||!unique(row,names.records)||!unique(field,names.measures)||
     first.changes.slice(1).some(c=>{
       const other=c.target.split('的')[0]!
       return row===other||!unique(other,names.records)
     }))return
  const head=field+first.locator
  const sound=recordKey(left)
  if(labels.some(label=>label===row+'的'+field||recordKey(label)===sound||
     [left,right].some(spoken=>label.startsWith(spoken)||
       label.length>row.length && (head+spoken).endsWith(label)||
       label.length>field.length && (head+spoken).startsWith(label))))return
  // Preserve 里 for the ordinary orientation, header, and name checks.
  return x[1]==='里'&&x[2]===row?first:y[1]==='里'&&y[2]===row?second:undefined
}

// A missing 一 in 我看一下表格 or the spelling of an initial sigh can
// differ between readers. Compare everything else literally, then test
// BOTH unmodified introductions against longer labels on the live grid.
function equivalentLead(first: NumericRequest, second: NumericRequest) {
  if (first.changes.length !== 1) return false
  if (first.joined && second.joined) {
    const short = (s:string) => s.replace(/^我看一下表格(?=[把将]$)/u,'我看下表格')
    return short(first.joined.intro) === short(second.joined.intro) &&
      isDeepStrictEqual(first, {...second,joined:{...second.joined,intro:first.joined.intro}})
  }
  if (first.addressedDelta && second.addressedDelta) {
    const sigh = (s:string) => s.replace(/^唉(?=(?:快点?|赶紧|[帮替给]我)[把将]$)/u,'哎')
    return sigh(first.addressedDelta.intro) === sigh(second.addressedDelta.intro) &&
      isDeepStrictEqual(first, {...second,addressedDelta:{...second.addressedDelta,intro:first.addressedDelta.intro}})
  }
  return false
}

function addressedCell(first: NumericRequest, names: Names) {
  if (!first.addressedDelta) return
  const [row,metric] = first.changes[0]!.target.split('的')
  const {intro,qualifier} = first.addressedDelta
  if (!row || !metric || names.records.filter(n=>n===row).length !== 1 ||
      names.measures.filter(n=>n===metric).length !== 1) return
  const spoken = intro + row + qualifier
  const {ending} = first.addressedDelta
  if (ending !== undefined) {
    const full = spoken+'的'+metric+ending+(first.changes[0]!.op==='add'?'加':'减')
    if ([...names.records,...names.measures,names.category??''].some(n=>n && full.includes(n) && (
        (n!==row && n.includes(row)) || (n!==metric && n.includes(metric)))) ||
        names.records.includes(metric) || names.measures.includes(row)) return
  }
  if (names.records.some(n=>n!==row && n.includes(row) && spoken.includes(n)) ||
      names.measures.some(n=>n!==metric && n.endsWith(metric) && (spoken+'的'+metric).endsWith(n))) return
  return first
}

export function alignTableNames(first: TableRequest, second: TableRequest, names?: Names): TableRequest | undefined {
  if((first.kind==='numbers'&&first.joinedMeasure)||(second.kind==='numbers'&&second.joinedMeasure)){
    if(first.kind!=='numbers'||second.kind!=='numbers')return
    const short=first.joinedMeasure?first:second,full=first.joinedMeasure?second:first
    const {joinedMeasure,...base}=short
    if(!joinedMeasure||!isDeepStrictEqual(full,base)||!full.measureLead||full.groupAxis!=='measure')return
    if(!names)return full
    const labels=jointLabels(joinedMeasure.address,full.measureLead,joinedMeasure.verb,
      {...names,records:names.measures,measures:names.records})
    const [place,field]=full.changes[0]!.target.split('的')
    if(!labels||labels[0]!==field||labels[1]!==place?.replace(/^(?:里面?|中)/u,''))return
    return full
  }
  if(first.kind==='numbers'&&second.kind==='numbers'&&
     [first,second].some(q=>q.groupAxis==='record'&&q.locationCue?.lead.endsWith('李')))
    return groupPlace(first,second,names)??groupPlace(second,first,names)
  if (first.kind === 'numbers' && second.kind === 'numbers' && (first.joined || first.locationCue) &&
      first.changes[0]?.target !== second.changes[0]?.target) {
    const resolved = measuredCell(first,second,names)
    if (resolved) return names && resolved.joined ? joinedCell(resolved,names) : resolved
  }
  if (first.kind==='numbers' && second.kind==='numbers' && [first,second].some(q=>
      q.changes.length>0 && q.changes.every(c=>qualifiedRow.test(c.target)) &&
      (q.changes.length>1 || q.changes[0]!.target.includes('对应的'))))
    return qualifiedWrites(first,second,names)
  if(abbreviatedRecords(first)||abbreviatedRecords(second)){
    if(first.kind!=='numbers'||second.kind!=='numbers')return
    return sharedMeasure(first,second,names)
  }
  if ((first.kind==='numbers' && first.observed) || (second.kind==='numbers' && second.observed)) {
    if (first.kind!=='numbers' || second.kind!=='numbers' || !first.observed || !second.observed ||
        (!first.observed.pause && !second.observed.pause) || !isDeepStrictEqual(first.changes,second.changes) ||
        !isDeepStrictEqual({...first.observed,pause:true},{...second.observed,pause:true})) return
    if (!names) return first
    const {record,measure}=first.observed
    const edit=first.changes[0]!
    const [left,right]=edit.target.split('的')
    if (!left || !right || names.records.filter(n=>n===record).length!==1 ||
        names.measures.filter(n=>n===measure).length!==1 ||
        names.records.some(n=>n.length>record.length && left.endsWith(n)) ||
        names.measures.some(n=>n.length>measure.length && right.startsWith(n))) return
    const labels=[...names.records,...names.measures,names.category??''].filter(Boolean)
    if(labels.length>512||[record,measure].some(word=>{
      const sound=recordKey(word)
      return labels.filter(n=>n===word||sound&&n.length===word.length&&recordKey(n)===sound).length!==1
    })||labels.includes(edit.target)||labels.includes(record+'的'+measure))return
    return {kind:'numbers',changes:[{...edit,target:record+'的'+measure}]}
  }
  if ((first.kind === 'numbers' && (first.joined || first.addressedDelta)) ||
      (second.kind === 'numbers' && (second.joined || second.addressedDelta))) {
    if (first.kind !== 'numbers' || second.kind !== 'numbers') return
    const resolve = first.joined ? joinedCell : addressedCell
    if (!isDeepStrictEqual(first,second)) {
      if (!equivalentLead(first,second) || (names && !resolve(second,names))) return
    }
    return names ? resolve(first,names) : first
  }
  // Both recognizers must keep 给. It may instead be part of a literal
  // record name, so require an unambiguous intersection on the live grid.
  if ((first.kind === 'numbers' && first.recipient) || (second.kind === 'numbers' && second.recipient)) {
    if (first.kind !== 'numbers' || !isDeepStrictEqual(first,second)) return
    const address = numericAddress(first.changes[0]!.target)
    if (address && names && address[1].endsWith('直接')) {
      if (names.records.some(n => n.endsWith('给' + address[0]))) return
      return namedItem(first, names)
    }
    if (!address || (names && (names.records.filter(n => n === address[0]).length !== 1 ||
        names.records.some(n => n.endsWith('给' + address[0])) ||
        names.measures.filter(n => n === address[1]).length !== 1))) return
    return first
  }
  // Never infer a separator and repair a spelling or missing qualifier in
  // the same edit. The sheet resolver checks both axes and longer labels.
  if ((first.kind === 'numbers' && first.locator) || (second.kind === 'numbers' && second.locator)) {
    if (!isDeepStrictEqual(first,second)) return first.kind==='numbers'&&second.kind==='numbers'
      ? repeatedAxis(first,second,names)??repeatedAxis(second,first,names)??measureBatch(first,second,names) : undefined
    return first.kind==='numbers'&&names ? intersectGroup(first,names) : first
  }
  if ([first,second].some(q => q.kind === 'numbers' && q.changes.length === 1 &&
      markedIntersection(q.changes[0]!.target))) {
    if (first.kind !== 'numbers' || !isDeepStrictEqual(first, second)) return
    return names ? namedItem(first, names) : first
  }
  // A longer row plus a short literal heading can address a different
  // cell from a spoken “的数值”. Never discard this interpretation.
  if (names && [first, second].some(q => q.kind === 'numbers' && q.changes.some(({target}) => {
    const address = numericAddress(target)
    if (!address) return false
    const [record,measure] = address
    // Without 的 the preposition can instead start another heading
    // (e.g. 中转量). Check both literal splits against the actual sheet.
    if (/条记录[里中]$/u.test(record) && !target.startsWith(record+'的')) {
      const other = record.slice(-1) + measure
      if (names.measures.includes(other) || names.measures.includes(numericLabel(other))) return true
    }
    const split = /^(.+)的(数值|数字|值)$/u.exec(target)
    if (!measure.includes('的')) return false
    return split && names.records.includes(split[1]!) && names.measures.includes(split[2]!)
  }))) return
  if (first.kind === 'inquiry' && second.kind === 'inquiry') {
    const a = splitProjection(first, second, names),
      b = splitProjection(second, first, names)
    if (!a || !b) return
    first = a
    second = b
  }
  // An unqualified population means the record axis of this table. Keep
  // any explicit category as a constraint, even if only one reading names it.
  if (
    first.kind === 'inquiry' &&
    second.kind === 'inquiry' &&
    first.selection.by === 'predicate' &&
    second.selection.by === 'predicate'
  ) {
    if (names && [first.selection.category, second.selection.category].some(
      word => word && word !== names.category && (names.measures.includes(word) || names.records.includes(word)),
    )) return
    const left = first.selection.category,
      right = second.selection.category
    if (left && right && left !== right && gridSound(left,false) && gridSound(left,false) === gridSound(right,false)) {
      // A population noun is bound to the dimension, not a keyword in
      // a row. Require one verbatim head in the live header before use.
      const candidates = names?.category ? dimensions(names.category).filter(w=>w===left || w===right):[]
      if (names && (candidates.length!==1 || [...names.records,...names.measures].some(w=>w===left||w===right))) return
      const category = candidates[0] ?? left
      first={...first, selection:{...first.selection,category}}
      second={...second, selection:{...second.selection,category}}
    } else if (left && !right) second = { ...second, selection: { ...second.selection, category: left } }
    else if (!left && right) first = { ...first, selection: { ...first.selection, category: right } }
  }
  if (names) {
    first = restoreGroup(first,names)
    second = restoreGroup(second,names)
  }
  const slots: { axis: Axis; name: string }[] = []
  const a = transform(first, (axis, name) => {
    slots.push({ axis, name })
    return '#'
  })
  const chosen: string[] = []
  let literalRow = false
  const editing = first.kind === 'numbers' || first.kind === 'cellStyle'
  let valid = true
  const b = transform(second, (axis, name) => {
    const slot = slots[chosen.length]
    if (!slot || slot.axis !== axis) {
      valid = false
      return '#'
    }
    const addressed = axis === 'records' && first.kind === 'value' && second.kind === 'value'
    const place = addressed ? descriptivePlace(slot.name, name) : axis === 'records' ? locator(slot.name, name) : undefined
    let left = place?.left ?? slot.name,
      right = place?.right ?? name
    if (axis === 'records' && first.kind === 'numbers' && second.kind === 'numbers') {
      let l = contextualRecord(left), r = contextualRecord(right)
      // Keep a real name like 西湖那儿 intact. Only resolve a separate
      // item marker when both readings have it and the short name exists.
      const item = !place && l === r && /^(.{2,28})(?:[这那](?:一|1)?项|[这那]儿)$/u.exec(l)?.[1]
      if (item && names?.records.includes(item)) l = r = item
      if (l !== left || r !== right) {
        const measure = slots[1]?.name
        const direct = measure?.replace(/直接$/u,'')
        // Preserve a literal row/column suffix for the physical axis check.
        // Reject every longer interpretation of the same spoken address.
        const qualified = l + (place?.suffix ?? '')
        const longer = names?.records.some(w => w.length > l.length &&
          [left,right,slot.name,name].some(full => full.endsWith(w) || (item === l && w.includes(l) && full.includes(w))))
        const courtesy = [left,right].some(w => /^麻烦你?以下/u.test(w))
        if ((courtesy && ![left,right].some(w => /^麻烦你?一下/u.test(w))) ||
            (place && (slot.name !== left + place.suffix || name !== right + place.suffix)) ||
            first.changes.length !== 1 || second.changes.length !== 1 || l !== r || l.length < 2 ||
            !measure || measure !== numericAddress(second.changes[0]!.target)?.[1] ||
            longer || (names && (names.records.filter(w => w === l).length !== 1 ||
              names.measures.filter(w => w === measure || w === direct).length !== 1))) valid = false
        chosen.push(qualified)
        return '#'
      }
    }
    if (axis === 'measures' && first.kind === 'numbers') {
      // Remove at most one modifier. In 客流量数值直接 the literal
      // 客流量数值 still has to be checked, not collapsed to 客流量.
      const stem = (word: string) => /^(.{2,32})直接$/u.exec(word)?.[1] ?? numericLabel(word)
      const l = stem(left),
        r = stem(right)
      if (l !== left || r !== right) {
        const full = names?.measures.filter((w) => (l !== left && w === left) || (r !== right && w === right))
        if (full?.length) {
          if (left !== right || full.length !== 1 || names?.measures.some((w) => w === l || w === r)) valid = false
        } else {
          left = l
          right = r
          name = r
        }
      }
    }
    if (axis === 'records') literalRow = left === right && !!names?.records.includes(left)
    const qualified = (s: string) => s + (place?.suffix ?? '')
    if (addressed && !place && (!names || names.records.length <= 256)) {
      const label = spokenRecordRead(left, right, names?.records)
      if (label === null) valid = false
      if (label) {
        chosen.push(label)
        return '#'
      }
    }
    if (names && place && !editing) {
      if (names.records.includes(slot.name) || names.records.includes(name) ||
          (addressed && names.records.some((word) => recordKey(word) && recordKey(word) === recordKey(slot.name)))) valid = false
      const found = recordAgreement(left, right, names.records, false, false)
      if (found === null) valid = false
      if (found) {
        chosen.push(qualified(found))
        return '#'
      }
    }
    if (names && !place && names[axis].length <= 256 && (axis === 'records' || first.kind !== 'cellStyle')) {
      if (axis === 'records') {
        const index = chosen.length + 1
        const field = slots[index]
        const backup = second.kind === 'numbers'
          ? second.changes[chosen.length / 2]?.target.split('的')[1]
          : second.kind === 'value' ? second.target.split('的')[1] : undefined
        const anchor =
          (first.kind === 'value' || (first.kind === 'numbers' && first.changes.length === 1)) &&
          field?.axis === 'measures' &&
          field.name === backup &&
          names.measures.filter((m) => m === field.name).length === 1
        const result = recordAgreement(left, right, names.records, editing, anchor)
        if (result === null) valid = false
        if (result) {
          literalRow = false
          chosen.push(result)
          return '#'
        }
      }
      const resolved = namedTerm(axis, left, right, names, editing, literalRow)
      if (resolved === null) valid = false
      if (resolved) {
        if (axis === 'records') literalRow = left.startsWith(resolved) && right.startsWith(resolved)
        chosen.push(resolved)
        return '#'
      }
    }
    const exact = left === right
    if (!exact || (names && axis === 'measures' && !names.measures.includes(left))) {
      const phrase = gridSound(left, false)
      const agreesOnIndex = !names && axis === 'records' &&
        (sameIndex(left, right) || (addressed && recordKey(left) && recordKey(left) === recordKey(right)))
      if (!agreesOnIndex && (!phrase || phrase !== gridSound(right, false))) {
        // An adjacent vowel can confirm a fully literal header only in
        // a read. Two different existing columns must never coalesce.
        if (!editing && axis === 'measures' && left.length >= 3 && adjacentLabel(left, right)) {
          if (names) {
            const choices = names.measures.filter((s) =>
              [left, right].some((raw) => s === raw || adjacentLabel(s, raw)),
            )
            if (choices.length !== 1 || !choices.some((s) => s === left || s === right)) valid = false
            else name = choices[0]!
          }
        } else valid = exact && valid
      } else if (names) {
        const options = names[axis].filter((s) => gridSound(s, false) === phrase)
        const literal = options[0]
        const anchor = chosen.at(-1)?.replace(/[这那](?:一|1)?[行列]$/u, '')
        if (!literal || options.length !== 1) valid = valid && exact && !options.length
        else if (
          literal !== left &&
          literal !== right &&
          (axis === 'records' ||
            (editing &&
              (!anchor ||
                !names.records.includes(anchor) ||
                literal.length < 3 ||
                !stableMeasure(literal, left, right, literalRow))))
        )
          valid = false
        else name = qualified(literal)
      }
    }
    if (place) {
      if (names && names.records.some((k) => k === slot.name || k === name)) valid = false
      if (exact) name = qualified(left)
    }
    chosen.push(name)
    return '#'
  })
  if (!valid || !isDeepStrictEqual(a, b) || slots.length !== chosen.length) return
  let i = 0
  return transform(first, () => chosen[i++]!)
}
