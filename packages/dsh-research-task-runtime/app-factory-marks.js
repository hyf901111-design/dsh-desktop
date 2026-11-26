/** Keep only the location captured by the preview. Never interpret DOM text as instructions. */
export function readFactoryMarkTarget(value) {
  const fail = () => { throw Error('应用标记的位置无效，请重新标记。') }
  const finite = v => Number.isFinite(v) && Math.abs(v) <= 1e8
  const text = (v, max) => typeof v === 'string' && v.length <= max && !v.includes('\0')
  function region(r, relative = false) {
    const rect = value.kind === 'rect'
    if (!r || !finite(r.x) || !finite(r.y) || (!relative && (r.x < 0 || r.x > 1 || r.y < 0 || r.y > 1))) fail()
    if (!rect) return {x:r.x, y:r.y}
    if (!finite(r.width) || !finite(r.height) || r.width <= 0 || r.height <= 0 ||
        (!relative && (r.width + r.x > 1.00001 || r.height + r.y > 1.00001))) fail()
    return {x:r.x, y:r.y, width:r.width, height:r.height}
  }
  const view = value?.viewport
  if (!['point','rect'].includes(value?.kind) || !view || ![view.width,view.height,view.scrollX,view.scrollY].every(finite) ||
      view.width <= 0 || view.height <= 0 || !text(value.path,2048) || !value.path ||
      !Array.isArray(value.elements) || value.elements.length > 16) fail()
  const elements = value.elements.map(el => {
    if (!el || !text(el.tag,80) || !el.tag || !text(el.selector,1024) || !text(el.text,500)) fail()
    return {tag:el.tag, selector:el.selector, text:el.text}
  })
  const target = {kind:value.kind, region:region(value.region), path:value.path, elements,
    viewport:{width:view.width, height:view.height, scrollX:view.scrollX, scrollY:view.scrollY}}
  if (value.anchor !== undefined) {
    if (!value.anchor || !text(value.anchor.selector,1024) || !value.anchor.selector) fail()
    target.anchor = {selector:value.anchor.selector, region:region(value.anchor.region,true)}
  }
  return target
}

export function readFactoryMarkSubmission(value, sessionId, projectId, previewKey) {
  if (value == null) return
  if (value.sessionId !== sessionId || value.projectId !== projectId || value.previewKey !== previewKey)
    throw Error('应用预览或会话已变化，请移除旧引用并在当前预览重新标记。')
  if (!Array.isArray(value.marks) || !value.marks.length || value.marks.length > 24)
    throw Error('每条消息可引用 1 至 24 处应用标记。')
  const ids = new Set(), ordinals = new Set()
  const marks = value.marks.map(mark => {
    if (!mark || typeof mark.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(mark.id) ||
        ids.has(mark.id) || !Number.isSafeInteger(mark.ordinal) || mark.ordinal < 1 || ordinals.has(mark.ordinal) ||
        typeof mark.comment !== 'string' || mark.comment.length > 16000 || mark.comment.includes('\0'))
      throw Error('应用标记引用无效。')
    ids.add(mark.id)
    ordinals.add(mark.ordinal)
    return {id:mark.id,ordinal:mark.ordinal,comment:mark.comment,target:readFactoryMarkTarget(mark.target)}
  })
  return {sessionId,projectId,previewKey,marks}
}
