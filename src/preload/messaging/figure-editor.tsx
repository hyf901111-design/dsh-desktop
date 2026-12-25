import React, { useEffect, useRef, useState } from 'react'
import type { Appearance } from '../../../packages/digital-efund/tools/appearance.mjs'
import { appearanceFor, createPreview, hairColors, jacketColors, skinColors, trouserColors,
  type Figure } from '../../../packages/digital-efund/tools/figure.mjs'
import { Modal } from './components'
import { DigitalAvatar, FigureImage } from './digital-avatar'
import { MessagingIcon } from './icons'
import { StepIcon, GenderIcon, TraitIcon, Proportion } from './figure-glyphs'

const steps = ['外形', '发型', '五官', '穿搭']
const haircuts = [
  '侧分短发', '中分短发', '利落短发', '蓬松卷发', '齐肩短发', '丸子头', '马尾', '披肩长发',
  '圆寸', '背头', '短碎发', '羊毛卷', '齐刘海波波头', '波浪长发', '双丸子头', '双辫', '偏分短发', '半扎发', '侧马尾', '短刺发',
]
const clothes = ['西装', '正装', '针织衫', '休闲装', '连帽衫', '条纹衫']
const faces = [
  ['face', '脸型', ['鹅蛋脸', '圆脸', '方脸', '心形脸', '长脸', '菱形脸']],
  ['eyes', '眼睛', ['自然', '圆眼', '细长', '笑眼', '杏眼', '豆豆眼']],
  ['brows', '眉毛', ['自然眉', '挑眉', '浓眉', '平眉', '弯眉', '剑眉']],
  ['smile', '嘴型', ['微笑', '露齿笑', '平静', '开怀笑', '抿嘴笑', '梨涡笑']],
  ['glasses', '眼镜', ['不戴', '方框', '圆框', '金丝框', '猫眼框', '半框']],
] as const
const details = [['freckles', '雀斑'], ['beard', '胡须'], ['earrings', '耳饰']] as const
const palette = {
  skin: [skinColors, '蜜桃 暖杏 小麦 浅杏 琥珀 杏仁 象牙 栗棕 深棕', [6,3,1,0,5,2,4,7,8]],
  hairColor: [hairColors, '可可黑 深咖 栗棕 摩卡 蓝黑 巧克力 乌黑 赤棕 雾黑 茶棕 紫黑 黑紫 亚麻 深黑 复古棕 蜂蜜 金色 银灰 枫红 烟紫',
    [6,4,8,1,13,3,10,11,0,2,14,5,7,9,12,15,16,17,18,19]],
  jacket: [jacketColors, '藏蓝 松石 赭橙 雾蓝 酒红 燕麦 靛蓝 墨绿 湖蓝 焦糖 石青 暮紫 鼠尾草 棕褐 深蓝 奶白 炭黑 天蓝',
    [15,5,9,2,13,4,11,10,16,12,1,7,8,17,3,0,6,14]],
  trousers: [trouserColors, '藏蓝 石灰 蓝黑 雾蓝 炭黑 卡其 米白', [6,5,3,1,0,2,4]]
} as const

export function FigurePreview({ person, closeUp = false, edit, disabled }: {
  person: Figure; closeUp?: boolean; edit?: () => void; disabled?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const preview = useRef<ReturnType<typeof createPreview>>()
  const angle = useRef(-.14)
  const [zoom, setZoom] = useState(closeUp ? 1 : 0)
  const zoomBy = (amount: number) => setZoom(previous => Math.max(0, Math.min(1, previous + amount)))
  const reset = () => { rotate(0); setZoom(closeUp ? 1 : 0) }
  const drag = useRef<{ id: number; start: number; angle: number }>()
  const [fallback, setFallback] = useState(false)
  const current = useRef(person.appearance)
  useEffect(() => {
    if (!canvas.current) return
    const element = canvas.current
    try { preview.current = createPreview(element, person, closeUp) }
    catch { setFallback(true); return }
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      event.stopPropagation()
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1)
      zoomBy(-Math.sign(delta) * Math.min(.22, Math.abs(delta) * (event.ctrlKey ? .024 : .003)))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => {
      element.removeEventListener('wheel', wheel)
      preview.current?.dispose()
      preview.current = undefined
    }
  }, [])
  useEffect(() => {
    if (current.current !== person.appearance) {
      current.current = person.appearance
      preview.current?.update(person)
    }
  }, [person.appearance])
  useEffect(() => {
    setZoom(closeUp ? 1 : 0)
    rotate(-.14)
  }, [closeUp])
  useEffect(() => { preview.current?.zoom(zoom) }, [zoom])
  function rotate(next: number) {
    angle.current = next
    preview.current?.rotate(next)
  }
  return <div className="im-figure-stage" data-close={zoom > .05} data-zoom={Math.round(zoom * 100)}>
    {edit && <button type="button" className="im-edit-figure" disabled={disabled} aria-haspopup="dialog" onClick={edit}>
      <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
        <path d="m3 17 1-4 9-9a2.12 2.12 0 0 1 3 3L7 16zM11.5 5.5l3 3" />
      </svg>编辑形象
    </button>}
    {fallback ? <div className="im-figure-fallback"><DigitalAvatar person={person} /><span>当前设备仅显示头像预览</span></div> : <>
      <div className="im-figure-sample" title="联系人头像"><DigitalAvatar person={person} /></div>
      <canvas ref={canvas} tabIndex={0} role="img" aria-label="数字形象预览，拖动或用方向键旋转，滚轮或加减键缩放"
        onDoubleClick={reset}
        onPointerDown={event => {
          if (event.button !== 0 || drag.current) return
          drag.current = { id: event.pointerId, start: event.clientX, angle: angle.current }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const active = drag.current
          if (active?.id === event.pointerId) rotate(active.angle + (event.clientX - active.start) * .022)
        }}
        onLostPointerCapture={() => { drag.current = undefined }}
        onKeyDown={event => {
          if (['+', '=', '-', '0', 'Home'].includes(event.key)) {
            event.preventDefault()
            if (event.key === 'Home' || event.key === '0') reset()
            else zoomBy(event.key === '-' ? -.25 : .25)
          }
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            rotate(angle.current + (event.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 6)
          }
        }} />
      <div className="im-figure-rotate">
        <button type="button" aria-label="向左旋转" title="向左旋转" onClick={() => rotate(angle.current - Math.PI / 6)}><MessagingIcon name="right" /></button>
        <button type="button" aria-label="缩小形象" title="缩小" disabled={zoom === 0} onClick={() => zoomBy(-.25)}>−</button>
        <button type="button" aria-label="重置预览" title="拖动旋转，滚轮缩放，双击复位" onClick={reset}>
          <svg viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" aria-hidden="true">
            <path d="M2 6V3h3M11 3h3v3M2 10v3h3m6 0h3v-3" />
          </svg>
        </button>
        <button type="button" aria-label="放大形象" title="放大" disabled={zoom === 1} onClick={() => zoomBy(.25)}>+</button>
        <button type="button" aria-label="向右旋转" title="向右旋转" onClick={() => rotate(angle.current + Math.PI / 6)}><MessagingIcon name="right" /></button>
      </div>
    </>}
  </div>
}

function ChoiceGroup({ type, title, selected, columns, children }: {
  type: string; title: string; selected?: string; columns: number; children: React.ReactNode
}) {
  const [hover, setHover] = useState('')
  const [focus, setFocus] = useState('')
  const caption = hover || focus || selected
  const describe = (target: EventTarget) => (target as Element).closest('button')?.getAttribute('aria-label') || ''
  return <div className="im-figure-group" role="group" aria-label={title} data-field={type}>
    <div className="im-figure-label" aria-hidden="true">
      <span>{title}</span>
      {selected && <small data-preview={caption !== selected}>{caption}</small>}
    </div>
    <div className="im-figure-grid" style={{ gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))' }}
      onPointerOver={event => setHover(describe(event.target))} onPointerLeave={() => setHover('')}
      onFocus={event => setFocus(event.target.matches(':focus-visible') ? describe(event.target) : '')}
      onBlur={() => setFocus('')}
      onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
        const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
        const from = buttons.indexOf(event.target as HTMLButtonElement)
        const by: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: columns, ArrowUp: -columns,
          Home: -from, End: buttons.length - 1 - from }
        const delta = by[event.key]
        if (from < 0 || delta === undefined) return
        event.preventDefault()
        setHover('')
        buttons[from + delta]?.focus()
      }}>{children}</div>
  </div>
}

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')

export function FigureEditor({ initial, dismiss, apply, saving, error, staged }: {
  initial: Figure; dismiss: () => void; apply: (value: Appearance) => void; saving: boolean; error: string; staged: boolean
}) {
  const [first] = useState(() => appearanceFor(initial))
  const [value, set] = useState(first)
  const [step, jump] = useState(0)
  const [undo, remember] = useState<Appearance[]>([])
  const scroll = useRef<HTMLDivElement>(null)
  const person = { ...initial, appearance: value }
  function change(patch: Partial<Appearance>) {
    const next = { ...value, ...patch }
    if (JSON.stringify(next) === JSON.stringify(value)) return
    remember(history => [...history.slice(-39), value])
    set(next)
  }
  function go(index: number) {
    jump(index)
    scroll.current?.scrollTo(0, 0)
  }
  const skin = hex(skinColors[value.skin]!)
  function choices(key: 'gender' | typeof faces[number][0], title: string, labels: readonly string[]) {
    const gender = key === 'gender'
    return <ChoiceGroup key={key} type={key} title={title} selected={gender ? undefined : labels[value[key]]} columns={labels.length}>
      {labels.map((label, index) => <button type="button" key={index} aria-pressed={index === value[key]} aria-label={label}
        onClick={() => change({ [key]: index })}>
        {gender ? <><GenderIcon index={index} />{label}</> : <TraitIcon kind={key} index={index} skin={skin} />}
      </button>)}
    </ChoiceGroup>
  }
  function colors(key: keyof typeof palette, title: string) {
    const [colors, labels, order] = palette[key]
    const names = labels.split(' ')
    return <ChoiceGroup key={key} title={title} type="color" columns={order.length === 20 ? 10 : Math.min(order.length, 9)}
      selected={names[value[key]]}>
      {order.map(i => <button type="button" key={i} aria-pressed={value[key] === i} aria-label={names[i]}
        onClick={() => change({ [key]: i })}>
        <span style={{ backgroundColor: hex(colors[i]!) }} />
      </button>)}
    </ChoiceGroup>
  }
  function proportions(key: 'build' | 'height', title: string, names: string[]) {
    return <ChoiceGroup key={key} type={key} title={title} columns={names.length}>
      {names.map((name, index) => <button key={name} type="button" aria-pressed={value[key] === index}
        aria-label={name} onClick={() => change({ [key]: index })}>
        <Proportion index={index} height={key === 'height'} skin={skin} /><span>{name}</span>
      </button>)}
    </ChoiceGroup>
  }
  function models(key: 'hair' | 'outfit', names: string[]) {
    const hair = key === 'hair'
    return <ChoiceGroup key={key} type={key} title={hair ? '发型' : '服装'} selected={hair ? names[value.hair] : undefined}
      columns={hair ? 5 : 3}>
      {names.map((name, index) => <button key={name} type="button" aria-pressed={value[key] === index}
        aria-label={name} onClick={() => change({ [key]: index })}>
        <FigureImage view={key} person={{ ...person, appearance: { ...value, [key]: index } }} />
        {!hair && <span>{name}</span>}
      </button>)}
    </ChoiceGroup>
  }
  return <Modal name="编辑数字形象" className="im-figure-editor" dismiss={() => { if (!saving) dismiss() }}>
    <div className="im-figure-layout">
      <FigurePreview person={person} closeUp={step === 1 || step === 2} />
      <fieldset disabled={saving}>
        <div className="im-figure-tabs" role="group" aria-label="编辑步骤">
          {steps.map((name, index) => <button type="button" key={name} aria-pressed={index === step} onClick={() => go(index)}>
            <StepIcon index={index} />{name}
          </button>)}
        </div>
        <div className="im-figure-fields" ref={scroll} data-step={step}>
          {step === 0 && <>
            {choices('gender', '性别', ['男', '女', '中性'])}
            {colors('skin', '肤色')}
            {proportions('build', '体型', ['纤细', '偏瘦', '匀称', '健壮', '宽厚'])}
            {proportions('height', '身高', ['小巧', '偏矮', '中等', '偏高', '高挑'])}
          </>}
          {step === 1 && <>{models('hair', haircuts)}{colors('hairColor', '发色')}</>}
          {step === 2 && <>
            {faces.map(([key, title, labels]) => choices(key, title, labels))}
            <ChoiceGroup type="details" title="细节" columns={3}>
              {details.map(([key, title]) => <button type="button" key={key} aria-pressed={value[key]} aria-label={title}
                onClick={() => change({ [key]: !value[key] })}>
                <TraitIcon kind={key} index={0} skin={skin} />{title}
              </button>)}
            </ChoiceGroup>
          </>}
          {step === 3 && <>{models('outfit', clothes)}{colors('jacket', '上装颜色')}{colors('trousers', '下装颜色')}</>}
        </div>
      </fieldset>
    </div>
    {error && <div className="im-contact-error" role="alert">{error}</div>}
    <footer>
      <div className="im-figure-history">
        <button type="button" disabled={saving || !undo.length} onClick={() => {
          set(undo[undo.length - 1]!)
          remember(undo.slice(0, -1))
        }}>撤销</button>
        <button type="button" disabled={saving || JSON.stringify(value) === JSON.stringify(first)} onClick={() => change(first)}>还原</button>
      </div>
      {step > 0 && <button type="button" className="im-secondary" disabled={saving} onClick={() => go(step - 1)}>上一步</button>}
      {step < 3 && <button type="button" className="im-secondary" disabled={saving} onClick={() => go(step + 1)}>下一步</button>}
      <button type="button" className="im-primary" disabled={saving} onClick={() => apply(value)}>
        {saving ? '正在保存…' : staged ? '应用到设置' : '保存形象'}
      </button>
    </footer>
  </Modal>
}
