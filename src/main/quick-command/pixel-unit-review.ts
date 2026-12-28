import { officeQuantity } from './office-numbers'

// One subject and two explicit, absolute measurements. The two axes,
// address, verbs and every digit are evidence, never repair candidates.
export const nextAxis='(?:然后|接着|并且|顺便|另外|同时|还有|以及|和)?再?(?:把|将)?'
const absoluteSize = '([宽高])度?(?:调整?|改|设置?)(?:到|成|为|至)[1-9]\\d{1,3}(?:像素|px)?'
export const linkedSize = new RegExp('^(?:请你?|帮我|给我|麻烦你?|把|将){0,4}' +
  '(?:当前|[左右][上下]角?)(?:的?[这那]一?张)?(?:卡片|组件)的?' +
  absoluteSize + nextAxis + absoluteSize + '(?:啊|呀|吧|呗|就行)?$', 'iu')

function compact(raw:string) {
  if (raw.length>100 || /[0-9一二两三四五六七八九十百千零][ ,，]+[0-9一二两三四五六七八九十百千零]/u.test(raw)) return ''
  return raw.replace(/[ ，,]/gu,'').replace(/[。！!]$/u,'')
}

function asDigits(raw:string) {
  return compact(raw).replace(/(?<=[到为成至])[一二两三四五六七八九十百千零]+(?=像素|$)/gu,
    s=>String(officeQuantity(s)??s))
}

// The device sometimes renders a final pixel unit as a direction.
// Never do this on free-form movement, a single dimension, an omitted
// unit, a new subject or a mismatch anywhere else in the utterance.
export function pixelCandidate(device:string) {
  if (!device.includes('向左')) return
  const literal=compact(device).replace(/(?<=\d)向左/gu,'像素')
  const m=linkedSize.exec(literal)
  if (m && m[1]!==m[2] && literal.split('像素').length===3) return literal
}

export function samePixels(device:string,hosted:string) {
  const expected=pixelCandidate(device)
  if (expected && expected===compact(hosted)) return expected
}

function fits(expected:string,part:string,local:boolean) {
  if (!part) return false
  if (expected.startsWith(part)) return true
  // A trailing spoken hundred or ten can acquire lower digits. Once
  // its unit or a second clause has arrived, it has to match literally.
  const pending=/\d+0+$/u.exec(part)
  if (pending && expected.startsWith(part.slice(0,pending.index))) {
    const complete=/^\d+(?=像素)/u.exec(expected.slice(pending.index))?.[0]
    if (complete?.length===pending[0].length && complete.startsWith(pending[0].replace(/0+$/u,''))) return true
  }
  if (!local || part.length>expected.search(/[宽高]/u)+1) return false
  // A repeated address syllable in an early local preview is harmless
  // only within this closed vocabulary, before the first field.
  if (part.endsWith('卡的') && expected.startsWith(part.slice(0,-1)+'片的')) return true
  for(let i=1;i<part.length;i++){
    const prefix=part.slice(0,i)
    if ((part[i-1]===part[i] || (part[i-2]===part[i] && i===part.length-1)) && part.length-i<=2 &&
        expected.startsWith(prefix+part.slice(i+1))) return true
  }
  return false
}

export class PixelReview {
  private trace?:{remote:string[];local:string[]}={remote:[],local:[]}
  private verified?:string

  observe(source:'remote'|'local',raw:string) {
    const words=this.trace?.[source]
    if(!words||words.at(-1)===raw)return
    if(!raw||raw.length>100||words.length>=56||/向左|移动|向右|挪|撤销|取消|等一下|暂停|算了|不要|别|[？?]/u.test(raw)){
      this.trace=undefined
      return
    }
    words.push(raw)
  }

  corroborate(device:string,read:string) {
    const candidate=pixelCandidate(device)
    if(candidate && asDigits(read)===candidate)this.verified=device
  }

  matches(device:string,hosted:string){
    if(!this.trace || device!==this.verified)return false
    const expected=samePixels(device,hosted)
    const {remote,local}=this.trace
    return !!expected && !!local.length && compact(remote.at(-1)??'')===expected &&
      local.every(p=>fits(expected,asDigits(p),true)) &&
      remote.every(p=>fits(expected,asDigits(p),false))
  }
}
