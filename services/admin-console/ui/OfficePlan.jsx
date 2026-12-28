import React, {useLayoutEffect, useRef} from 'react'
import { desks } from '../../../packages/digital-efund/src/layout'
import { deskLabel, officeRows } from '../../../packages/digital-efund/tools/seating.mjs'

// The plan and 3D scene share the physical row order. The last four desks
// line up with the window bank, leaving room for the copier and orchids.
const columns = [292, 362, 477, 547, 617, 687]
const rowY = [165, 206, 283, 324, 401, 442, 506]
const headings = new Map(desks.map(desk => [desk.id, desk.yaw]))
const offices = officeRows.flatMap((row, r) => row.map((id, col) => {
  const yaw = headings.get(id)
  const x = columns[columns.length - row.length + col]
  // Keep the aisle-end desk against the divider, with its chair to the
  // left. Shift the extra depth away from the opposite row.
  if (yaw === Math.PI / 2) return {id, x:x+6, y:rowY[r]+(r%2 ? 8 : -8), shape:'side'}
  return {id, x, y:rowY[r], reverse:yaw === Math.PI, shape:'desk'}
}))
offices.push({id:'director', x:467, y:72})

export function Plant({ x, y }) {
  return <g transform={`translate(${x} ${y})`}>
    <circle r="11" fill="var(--plan-line)"/>
    {[0, 72, 144, 216, 288].map(angle =>
      <ellipse key={angle} cy="-6" rx="4" ry="8" transform={`rotate(${angle})`}
        fill="var(--plan-leaf)" opacity={angle % 48 ? '.65' : '.95'}/>)}
    <circle r="4" fill="var(--plan-plant)"/>
  </g>
}

function Shell() {
  return <g aria-hidden="true" className="office-shell">
    <path d="M15 15H733V534H239V462H15Z" fill="var(--plan-floor)" stroke="var(--plan-wall)" strokeWidth="3"/>
    <path d="M17 17H206V118H17ZM338 17H640V118H338Z" fill="var(--plan-room)"/>
    <path d="M15 119h150m29 0h12V15m0 104h38m26 0h40V15m28 0v104h302v-18m0-33V15M15 292h70m64 0h90v170M15 378h79m51 0h94m-107 0v84" stroke="var(--plan-wall)" strokeWidth="3" fill="none"/>
    <path d="M165 119v-29a29 29 0 0 1 29 29M640 101h-33a33 33 0 0 1 33-33M94 378v29a29 29 0 0 0 29-29" fill="none" stroke="var(--plan-line)" strokeWidth="1.5"/>
    <path d="M35 15H180M363 15H610M733 42V96M733 137V227M733 256V348M733 373V464" fill="none" stroke="var(--plan-glass)" strokeWidth="4"/>
    <g fill="var(--plan-furniture)" stroke="var(--plan-line)" strokeWidth="1.2">
      {[58, 100, 142].map(x => <g key={x}><rect x={x} y="28" width="21" height="14" rx="6"/><rect x={x} y="88" width="21" height="14" rx="6"/></g>)}
      <rect x="28" y="55" width="15" height="21" rx="6"/><rect x="177" y="55" width="15" height="21" rx="6"/>
      <rect x="46" y="45" width="128" height="40" rx="18"/>
      <rect x="222" y="27" width="72" height="19" rx="5"/>
      <rect x="350" y="27" width="16" height="78" rx="4"/>
      <rect x="565" y="30" width="58" height="20" rx="5"/><rect x="603" y="49" width="20" height="32" rx="5"/>
      <rect x="554" y="62" width="36" height="21" rx="7"/>
      <rect x="26" y="145" width="20" height="126" rx="4"/>
      <rect x="76" y="161" width="38" height="100" rx="9"/>
      <rect x="140" y="192" width="62" height="36" rx="15"/>
      <rect x="141" y="153" width="59" height="23" rx="7"/>
      <rect x="141" y="245" width="59" height="23" rx="7"/>
      <path d="M222 151h16v121h-16Z"/>
      <path d="M99 308h97a8 8 0 0 1 8 8v30h-16v-20H99Z"/>
      <rect x="22" y="304" width="15" height="59" rx="3"/>
      <rect x="150" y="430" width="72" height="21" rx="5"/><rect x="32" y="427" width="52" height="22" rx="5"/>
      <rect x="268" y="485" width="126" height="36" rx="5"/>
    </g>
    <g fill="var(--plan-plant)" opacity=".58">
      <rect x="241" y="306" width="9" height="146" rx="4"/>
      <rect x="403" y="485" width="31" height="36" rx="6"/>
    </g>
    <g textAnchor="middle" fill="var(--plan-ink)" fontSize="13">
      <text x="110" y="70">会议室</text><text x="258" y="77">洽谈间</text>
      <text x="467" y="36">独立办公室</text><text x="171" y="215">休闲区</text>
      <text x="96" y="211" transform="rotate(-90 96 211)">茶水间</text>
      <text x="135" y="352">前台</text><text x="73" y="411">入口</text>
      <text x="188" y="411">等候区</text><text x="331" y="508">打印区</text>
    </g>
    <Plant x={690} y={67}/><Plant x={213} y={360}/><Plant x={419} y={503}/>
    <Plant x={419} y={185}/><Plant x={419} y={303}/><Plant x={419} y={421}/>
    {[185,303,421].map(y => <g key={y} stroke="var(--plan-wall)" strokeWidth="3">
      <path d={`M258 ${y}h138m47 0h278`}/>
    </g>)}
  </g>
}

export function SeatMap({ label, seats, members, selected, onPick, places, children, zoom }) {
  const occupied = new Map(seats.map(s => [s.deskId, s]))
  const drawing = useRef(null)
  useLayoutEffect(() => {
    const container = drawing.current
    if (!container) return
    const current = container.querySelector('[aria-pressed="true"]')
    if (!zoom || !current) { container.scrollLeft = 0; return }
    const rect = current.getBoundingClientRect()
    const box = container.getBoundingClientRect()
    container.scrollLeft += rect.x + rect.width / 2 - box.x - box.width / 2
  },[zoom])
  return <div className="office-drawing" data-zoom={zoom} ref={drawing}>
    <svg viewBox="0 0 748 549" role="group" aria-label={label}>
      {children}
      {places.map(({id,x,y,reverse,shape}) => {
        const seat = occupied.get(id)
        const owner = members.get(seat?.memberId)
        const code = deskLabel(id)
        const cinema = shape === 'cinema'
        const side = shape === 'side'
        const size = side ? 44 : cinema ? 60 : shape === 'desk' ? 64 : 74
        const height = side ? 52 : 36
        const name = owner ? owner.displayName || owner.username : ''
        const limit = side ? 3 : size < 74 ? 4 : 5
        const short = [...name].length > limit ? [...name].slice(0,limit-1).join('') + '…' : name
        const status = seat ? seat.fixed ? '固定' : '自动' : '空位'
        const title = [code, owner?.name, owner?.username, status, side && '朝右侧窗户'].filter(Boolean).join(' · ')
        return <g key={id} transform={'translate(' + x + ' ' + y + ')'} tabIndex="0" role="button"
          className="office-desk" data-kind={seat ? seat.fixed ? 'fixed' : 'auto' : 'empty'}
          aria-label={title} aria-pressed={selected === id} onClick={() => onPick(id)}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(id) }
          }}>
          <title>{title}</title>
          {cinema ? <path className="office-chair" d="M-32-8Q-35-8-33 5L-31 19Q-30 25-19 25H19Q30 25 31 19L33 5Q35-8 32-8Z"/>
            : side || shape === 'rail' ? <rect className="office-chair" x={side ? -size/2-10 : -45} y="-12" width="10" height="24" rx="5"/>
            : <rect className="office-chair" x="-12" y={reverse ? 18 : -28} width="24" height="10" rx="5"/>}
          <rect className="office-top" x={-size/2} y={-height/2} width={size} height={height} rx={cinema ? 9 : 6}/>
          <text x="0" y={name ? -4 : 5} textAnchor="middle" fontSize={name ? 11 : 13}>{code}</text>
          {seat?.fixed && <circle cx={size/2-7} cy={8-height/2} r={cinema ? 2 : 3} fill="currentColor"/>}
          {name && <text x="0" y="11" fontSize="13" fontWeight="500" textAnchor="middle">{short}</text>}
        </g>
      })}
    </svg>
  </div>
}

export function OfficePlan(props) {
  return <SeatMap {...props} label="办公区工位顶视图" places={offices}><Shell/></SeatMap>
}
