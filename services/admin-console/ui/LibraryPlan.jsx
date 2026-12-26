import React from 'react'
import { stacks, studyTables } from '../../../packages/digital-efund/src/library-plan'
import { venuePlans } from '../../../packages/digital-efund/tools/seating.mjs'
import { knowledgeSharedCategories } from '../../../src/shared/knowledge-library'
import { libraryPlaces, libraryX, libraryY } from './library-map'
import { SeatMap, Plant } from './OfficePlan'

export function LibraryPlan(props) {
  return <SeatMap {...props} label={venuePlans.library.name + '阅览席顶视图'} places={libraryPlaces}>
    <g aria-hidden="true" className="office-shell scene-shell">
      <rect x="15" y="15" width="718" height="519" rx="9" className="scene-walls"/>
      <path d="M15 46V511M733 52V504M31 534H302M453 534H710" stroke="var(--plan-glass)" strokeWidth="5"/>
      <rect x="18" y="18" width="200" height="144" rx="7" fill="var(--plan-room)"/>
      <rect x="47" y="71" width="138" height="38" rx="17" className="scene-table"/>
      {[67,100,133,166].map(x=><g key={x}><circle cx={x} cy="58" r="8"/><circle cx={x} cy="122" r="8"/></g>)}
      <text x="116" y="95">共读区</text>
      {stacks.map(({category,z}) => {
        const rear = category >= 4
        const x = rear ? 310+(category-4)*165 : 123
        const y = rear ? 38 : libraryY(z)
        return <g key={category} transform={'translate('+x+' '+y+')'}>
          <rect className="scene-table" x="-79" y="-16" width="158" height="32" rx="5"/>
          {[-63,-57,-51,51,57,63].map(n=><path key={n} d={'M'+n+' -8v16'} stroke="var(--plan-wall)" strokeWidth="2"/>)}
          <text y="5">{knowledgeSharedCategories[category]}</text>
        </g>
      })}
      {studyTables.map(({x,z})=><g key={z} transform={'translate('+libraryX(x)+' '+libraryY(z)+')'}>
        <rect className="scene-table" x="-137" y="-49" width="274" height="98" rx="6"/>
        <rect x="-127" y="-3" width="254" height="6" rx="3" fill="var(--plan-wall)"/>
      </g>)}
      <rect x="702" y="77" width="29" height="331" rx="6" className="scene-table"/>
      <text x="665" y="420">窗边阅览</text>
      <rect x="39" y="479" width="155" height="38" rx="12" className="scene-table"/>
      <text x="116" y="503">阅读角</text>
      <circle cx="291" cy="478" r="30" className="scene-table"/>
      <text x="291" y="483">展台</text>
      <rect x="396" y="453" width="157" height="45" rx="17" className="scene-table"/>
      <text x="475" y="480">检索台</text>
      <circle cx="659" cy="482" r="27" fill="var(--plan-room)"/>
      <text x="659" y="487">休息</text>
      <text x="378" y="530">入口</text>
      <Plant x={226} y={498}/><Plant x={607} y={472}/><Plant x={706} y={456}/>
    </g>
  </SeatMap>
}
