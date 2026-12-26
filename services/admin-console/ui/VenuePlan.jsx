import React from 'react'
import {auditorium, centralSeat} from '../../../packages/digital-efund/src/theater-plan'
import {restaurantPlan} from '../../../packages/digital-efund/src/restaurant-plan'
import {venuePlans} from '../../../packages/digital-efund/tools/seating.mjs'
import {SeatMap, Plant} from './OfficePlan'

// Match the 3D table groups, keeping two clear circulation aisles even on
// narrow screens. The counter, discussion table and patio have no home seats.
const tables = [[194,211],[298,211],[194,394],[298,394],[461,211],[461,394],[565,211],[565,394]]
const boothY = [195,321,447]
const dining = venuePlans.mcdonalds.deskIds.map(id => {
  const seat = restaurantPlan.byId.get(id)
  const index = Number(id.match(/\d+/)[0])
  if (id.startsWith('rail')) return {id,x:666,y:165+index*62,shape:'rail'}
  const reverse = seat.yaw !== 0
  const [x,z] = id.startsWith('booth') ? [74,boothY[index]] : tables[index]
  return {id,x,y:z+(reverse ? 1 : -1)*(id.startsWith('booth') ? 33 : 49),reverse}
})

export function DiningPlan(props) {
  return <SeatMap {...props} label="麦当劳餐位顶视图" places={dining}>
    <g aria-hidden="true" className="office-shell scene-shell">
      <rect x="15" y="15" width="718" height="492" rx="7" className="scene-walls"/>
      <rect x="17" y="17" width="167" height="105" fill="var(--plan-room)"/>
      <path d="M184 16V80M16 123H150" className="scene-wall"/>
      <rect x="51" y="54" width="99" height="33" rx="14" className="scene-table"/>
      {[61,87,113,139].map(x=><g key={x}><circle cx={x} cy="42" r="8"/><circle cx={x} cy="99" r="8"/></g>)}
      <text x="101" y="75">长桌讨论区</text>
      <rect x="215" y="17" width="516" height="58" fill="var(--plan-room)"/>
      <path className="scene-wall" d="M215 17V86H722"/>
      <rect x="267" y="32" width="159" height="28" rx="5" className="scene-table"/>
      <path d="M313 32V60M336 32V60M391 32V60M403 32V60" stroke="var(--plan-line)" strokeWidth="3"/>
      <text x="504" y="52">开放厨房</text>
      {[600,629,658].map(x=><rect key={x} x={x} y="32" width="20" height="28" rx="5" className="scene-table"/>)}
      <rect x="202" y="75" width="506" height="38" rx="8" className="scene-table"/>
      {['咖啡','取餐台','点餐台','饮品'].map((label,i)=><g key={label}>
        {i>0 && <path d={'M'+(202+i*126)+' 81v26'} stroke="var(--plan-wall)"/>}
        <text x={265+i*126} y="99">{label}</text>
      </g>)}
      {boothY.map(y=><g key={y}>
        <rect className="scene-table" x="30" y={y-11} width="88" height="22" rx="5"/>
        <path d={'M31 '+(y-57)+'h86M31 '+(y+57)+'h86'} stroke="var(--plan-wall)" strokeWidth="4" strokeLinecap="round"/>
      </g>)}
      {tables.map(([x,y],i)=>i===0 || i===3
        ? <circle key={i} className="scene-table" cx={x} cy={y} r="26"/>
        : <rect key={i} className="scene-table" x={x-31} y={y-22} width="62" height="44" rx="7"/>)}
      <rect x="711" y="135" width="21" height="371" fill="var(--plan-furniture)" stroke="var(--plan-wall)"/>
      <path d="M732 140V499M19 506H318M460 506H711" stroke="var(--plan-glass)" strokeWidth="5"/>
      <path d="M352 525v-19m0 0l-6 6m6-6l6 6M432 525v-19m0 0l-6 6m6-6l6 6" stroke="var(--plan-ink)" fill="none"/>
      <text x="392" y="525">入口</text>
      {[347,380,413].map(x=><g key={x}><rect className="scene-table" x={x-12} y="287" width="24" height="14" rx="4"/>
        <path d={'M'+(x-7)+' 297h14'} stroke="var(--plan-glass)" strokeWidth="3"/></g>)}
      <text x="380" y="325">自助点餐</text>
      <Plant x={158} y={303}/><Plant x={595} y={303}/><Plant x={380} y={142}/>
      <text x="183" y="531">露台</text>
    </g>
  </SeatMap>
}

const cinemaPoint = seat => ({
  id:seat.id, x:[61,131,232,302,372,442,512,613,683][seat.column]+seat.row%2*4,
  y:130+seat.row*67, shape:'cinema'
})
const cinema = auditorium.filter(seat=>seat !== centralSeat).map(cinemaPoint)
const reserved = cinemaPoint(centralSeat)

export function TheaterPlan(props) {
  return <SeatMap {...props} label="方达剧院观众席顶视图" places={cinema}>
    <g aria-hidden="true" className="office-shell scene-shell">
      <rect x="15" y="15" width="718" height="519" rx="10" className="scene-walls"/>
      <path d="M68 81Q374 -11 680 81Q374 25 68 81" fill="var(--plan-room)"/>
      <path d="M68 81Q374 -11 680 81" fill="none" stroke="var(--plan-glass)" strokeWidth="5" strokeLinecap="round"/>
      <text x="374" y="74">银　幕</text>
      {[182,565].map(x=><g key={x}>
        <path d={'M'+x+' 111v385'} fill="none" stroke="var(--plan-line)" strokeDasharray="6 8" strokeWidth="2"/>
        {Array.from({length:6},(_,r)=><text key={r} x={x} y={135+r*67} className="scene-row">{r+1}排</text>)}
      </g>)}
      <rect x={reserved.x-31} y={reserved.y-18} width="62" height="39" rx="9" stroke="var(--plan-wall)" strokeDasharray="4 2" fill="var(--plan-room)"/>
      <text x={reserved.x} y={reserved.y+6}>观影视角</text>
      <rect x="322" y="500" width="102" height="33" rx="4" className="scene-table"/>
      <text x="373" y="521">放映室</text>
      {[182,565].map(x=><g key={x}>
        <path d={'M'+(x-28)+' 534h56'} stroke="var(--plan-floor)" strokeWidth="5"/>
        <text x={x} y="520">入口</text>
      </g>)}
    </g>
  </SeatMap>
}
