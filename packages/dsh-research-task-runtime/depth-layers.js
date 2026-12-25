// Parse only declared, contiguous depth intervals. Keep the numeric
// cut points, never an event count, as the user's viewing preference.
export function depthLayers(text){
 if(typeof text!=='string'||!/(?:地震|震级)/u.test(text)||!/(?:分[层组为成]|组内|[两二三四五六2-6][组档层]|分界|为界)/u.test(text)||
    /(?:不要|不用|取消|不必|无需|去掉|(?<!分)别).{0,12}(?:分[层组为成]|按深度|深度分布)/u.test(text))return
 const pattern=/(?:按|把|将|以)?(?:震源)?深度(?:来|划)?(?:分(?:成|为|层|组|档))?(?:为|成)?(?:[两二三四五六2-6][组层档])?[：:,，\s]*(?:用|以)?/gu
 for(const m of text.matchAll(pattern)){
  const part=text.slice(m.index+m[0].length).split(/[。；;\n！!?？]/u)[0].slice(0,160)
  const plain=part.replace(/\s+/gu,'').replace(/(?:公里|千米|km)/giu,'').replace(/(?:>=|≥|不低于|大于等于)/gu,'≥')
   .replace(/(?:小于|不足|不到|低于)/gu,'<').replace(/(?:到|至|[-~～—–])/gu,'–')
  const by=/^(\d+(?:\.\d+)?(?:[和及、与,，]\d+(?:\.\d+)?){0,3})(?:为|作(?:为)?)分?界/u.exec(plain)
  const cuts=by?by[1].split(/[和及、与,，]/u).map(Number):[]
  if(!by){
   const start=/^<(\d+(?:\.\d+)?)[，,、]/u.exec(plain)
   if(!start)continue
   cuts.push(Number(start[1]))
   let rest=plain.slice(start[0].length)
   for(let n=0;n<3;n++){
    const next=/^≥?(\d+(?:\.\d+)?)(?:–<?|且<)(\d+(?:\.\d+)?)[，,、]/u.exec(rest)
    if(!next||Number(next[1])!==cuts.at(-1))break
    cuts.push(Number(next[2]))
    rest=rest.slice(next[0].length)
   }
   const end=/^(?:≥(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)及以上)(?![\d.米–])/u.exec(rest)
   if(!end||Number(end[1]??end[2])!==cuts.at(-1))continue
  }
  if(!cuts.every((v,i)=>v>=0&&v<=1000&&(!i||v>cuts[i-1])&&/^\d{1,4}(?:\.\d{1,3})?$/u.test(String(v))))continue
  return cuts
 }
}
