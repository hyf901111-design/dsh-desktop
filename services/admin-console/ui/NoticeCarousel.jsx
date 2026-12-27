import React, {useEffect, useRef, useState} from 'react'
import {Button} from './components'
import {maxNoticeBytes, maxNoticeFiles, noticeTypes, validSeconds} from '../../../packages/digital-efund/tools/notice-media.mjs'

export function draftCarousel(path, item) {
  const slides = item?.media?.types.map((type, keep) => ({
    type, keep, url:path + '&media=' + item.id + '-' + item.revision + '-' + keep,
    label:type.startsWith('video/')?'视频':'图片',
  })) ?? []
  return {slides, seconds:item?.media?.seconds ?? 6, mediaChanged:false}
}

// An upload can have a valid container but a codec the display cannot play.
// Test all new items, even those the editor hasn't manually previewed yet.
export async function checkSlides(slides) {
  for (const {file, url, type, label} of slides) {
    if (!file) continue
    const video = type.startsWith('video/')
    const el = document.createElement(video ? 'video' : 'img')
    try {
      await new Promise((resolve,reject) => {
        const timer = setTimeout(reject, 12000)
        el.onerror = () => {clearTimeout(timer);reject()}
        el[video ? 'onloadeddata' : 'onload'] = () => {clearTimeout(timer);resolve()}
        if (video) {el.preload='auto';el.muted=true}
        el.src = url
      })
      if (video && (!el.videoWidth || !Number.isFinite(el.duration) || el.duration<=0)) throw Error()
    } catch {
      throw Error('无法播放「'+label+'」，请更换文件后重试。')
    } finally {
      el.onerror = el.onload = el.onloadeddata = null
      el.removeAttribute('src')
      if (video) el.load()
    }
  }
}

export function noticePayload(input, draft) {
  if (!draft.mediaChanged) return input
  if (!draft.slides.length) return {...input, media:null}
  const form = new FormData()
  let upload = 0
  const items = draft.slides.map(({file,keep}) => {
    if (!file) return {keep}
    form.append('file', file, 'slide-' + upload)
    return {upload:upload++}
  })
  input.media = {seconds:validSeconds(Number(draft.seconds)) ? Number(draft.seconds) : 6, items}
  if (!upload) return input
  form.set('notice', JSON.stringify(input))
  return form
}

export function NoticeCarousel({draft, onChange, disabled}) {
  const {slides, seconds} = draft
  const picker = useRef(null)
  const temporary = useRef(new Set())
  const [position, select] = useState(0)
  const [playing, setPlaying] = useState(false)
  const slide = slides[position]
  const video = slide?.type.startsWith('video/')
  const next = () => select(n => (n+1)%slides.length)
  useEffect(() => () => {
    for (const url of temporary.current) URL.revokeObjectURL(url)
    temporary.current.clear()
  }, [])
  useEffect(() => {
    if (!playing || video || slides.length < 2 || !validSeconds(Number(seconds))) return
    const timer = setTimeout(() => select(n => (n+1)%slides.length), Number(seconds)*1000)
    return () => clearTimeout(timer)
  }, [playing, video, position, seconds, slides.length])
  function change(items, index) {
    setPlaying(false)
    select(Math.max(0, Math.min(index, items.length-1)))
    onChange({slides:items, mediaChanged:true})
  }
  function add(files) {
    if (disabled || !files.length) return
    if (slides.length+files.length > maxNoticeFiles) return onChange(null,'最多可添加 8 份素材。')
    if (files.some(file => !file.size || !noticeTypes.includes(file.type))) return onChange(null,'请选择 JPG、PNG、WebP、GIF、MP4 或 WebM 文件。')
    const size = slides.reduce((sum, s) => sum+(s.file?.size ?? 0), 0)
    if (size+files.reduce((sum,f)=>sum+f.size,0) > maxNoticeBytes) return onChange(null,'素材总计不能超过 32 MB。')
    const added = files.map(file => {
      const url = URL.createObjectURL(file)
      temporary.current.add(url)
      return {file, url, type:file.type, label:file.name}
    })
    change([...slides, ...added], slides.length)
  }
  function remove(index) {
    const url = slides[index].url
    if (temporary.current.delete(url)) URL.revokeObjectURL(url)
    change(slides.filter((_,i)=>i!==index), index < position ? position-1 : position)
  }
  function move(from,to) {
    const items = slides.slice()
    items.splice(to, 0, ...items.splice(from, 1))
    change(items, to)
  }
  function failed() {
    setPlaying(false)
    onChange(null,'无法预览这份素材，请检查格式或更换文件。')
  }
  const selected = slides.length > 0
  return <div className="town-upload" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add([...e.dataTransfer.files])}}>
    <div className="town-admin-row">
      <strong>电子屏轮播</strong>
      <input ref={picker} hidden type="file" aria-label="选择图片或视频" multiple accept={noticeTypes.join(',')}
        onChange={e=>{add([...e.target.files]);e.target.value=''}}/>
      <Button disabled={disabled || slides.length>=maxNoticeFiles} onClick={()=>picker.current.click()} icon="plus">添加图片或视频</Button>
    </div>
    <p className="secondary">建议 16∶9，最多 8 份，共 32 MB。视频静音播完后切换。</p>
    {selected && <>
      <div className="town-editor">
        <div className="town-preview">
          {video ? <video key={slide.url} aria-label="视频预览" src={slide.url} autoPlay muted playsInline
            onError={failed} loop={!playing || slides.length===1} onEnded={next}/> :
            <img key={slide.url} src={slide.url} alt="图片预览" onError={failed}/>}
        </div>
        <ol aria-label="播放顺序">
          {slides.map((s,i)=><li key={s.url} aria-current={position===i}>
            <button type="button" title={s.label} onClick={()=>{select(i);setPlaying(false)}}>{i+1} · {s.label}</button>
            <button type="button" disabled={disabled || i===0} aria-label={'上移第'+(i+1)+'项'} onClick={()=>move(i,i-1)}>↑</button>
            <button type="button" disabled={disabled || i===slides.length-1} aria-label={'下移第'+(i+1)+'项'} onClick={()=>move(i,i+1)}>↓</button>
            <button type="button" disabled={disabled} aria-label={'移除第'+(i+1)+'项'} onClick={()=>remove(i)}>×</button>
          </li>)}
        </ol>
      </div>
      {slides.length>1 && <div className="town-admin-row">
        {slides.some(s=>!s.type.startsWith('video/')) && <label>图片停留
          <input type="number" min={2} max={60} step={1} required aria-label="图片停留秒数"
            value={seconds} disabled={disabled} onChange={e=>onChange({seconds:e.target.value,mediaChanged:true})}/>秒
        </label>}
        <Button className="text-button" disabled={disabled} onClick={()=>setPlaying(!playing)}>{playing?'停止轮播':'预览轮播'}</Button>
      </div>}
    </>}
  </div>
}
