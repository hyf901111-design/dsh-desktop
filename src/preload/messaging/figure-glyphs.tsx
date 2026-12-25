import React from 'react'
import { MessagingIcon } from './icons'

// Small native-size illustrations keep fine differences readable below the
// resolution of a rendered head. Hair and garments use the 3D model itself.
export function StepIcon({ index }: { index: number }) {
  const paths = [
    'M8.5 4.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0ZM8 10h8a3 3 0 0 1 3 3v4h-3l-.7 5H8.7L8 17H5v-4a3 3 0 0 1 3-3Z',
    'M2.6 12C1.8 5 6.5 1.5 12 2.3c5.8-.8 10.2 3.3 9.4 10.2l-.6 4a2 2 0 0 1-1.7 1.7C17.9 21 15.3 22 12 22s-5.9-1-7.1-3.8a2 2 0 0 1-1.7-1.7ZM6 12v1.5a6 6 0 0 0 12 0v-1.9q-4.4-.8-6.3-4.1Q10 10.8 6 12Z',
    '',
    'M8.5 3.5 2 7l2.5 5 2-1v9.5h11V11l2 1L22 7l-6.5-3.5a3.5 3.5 0 0 1-7 0Z',
  ]
  if (index === 2) return <MessagingIcon name="smile" />
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
    <path d={paths[index]} fillRule="evenodd" />
  </svg>
}

export function GenderIcon({ index }: { index: number }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <circle cx={index === 0 ? 9 : 12} cy={index === 0 ? 14.5 : 9} r="6" />
    <path d={['M13.5 10 20 3.5m-6 0h6v6', 'M12 15v7m-3-3h6', 'M12 15v7'][index]} />
  </svg>
}

export function Proportion({ height, index, skin }: { height: boolean; index: number; skin: string }) {
  const width = [8, 10, 12, 14.5, 17][index]!
  const y = 14 - index * 2.6
  return <svg aria-hidden="true" viewBox="0 0 54 46" width="54" height="46">
    {height ? <>
      <path d="M9 41V4h5m-5 6h3m-3 6h5m-5 6h3m-3 6h5m-5 6h3M8 41h34" fill="none" stroke="currentColor"
        opacity=".44" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="29" cy={y+4} r="4" fill={skin} />
      <path d={`M25 ${y+9}h8q4 0 4 4v8h-3v${20-y}h-4l-1 -13-1 13h-4V${y+21}h-3v-8q0-4 4-4Z`}
        fill="var(--figure-silhouette)" />
      <path d={`M29 ${y+19}v${22-y}`} stroke="var(--im-popup)" strokeWidth="1.1"/>
    </> : <>
      <circle cx="27" cy="10" r="6.4" fill={skin} />
      <g transform={`translate(27,0) scale(${width/12},1)`}>
        <path d="M-5 17c-2 0-9 1-10 5l-2 10 4 1 2-8 .7 14h20.6l.7-14 2 8 4-1-2-10c-1-4-8-5-10-5"
          fill="var(--figure-silhouette)" />
        <path d="M-5 17q5 7 10 0" stroke="var(--im-popup)" opacity=".64" strokeWidth="1.5" fill="none" />
        <path d="M-10 36h20" stroke="currentColor" opacity=".27"/>
      </g>
    </>}
  </svg>
}

const jaw = [
  'M11 17Q11 4 24 4t13 13c0 9-7 19-13 19S11 26 11 17Z',
  'M8 20a16 16 0 1 0 32 0 16 16 0 1 0-32 0Z',
  'M9 14Q9 5 20 5h8q11 0 11 9v13l-7 8H16l-7-8Z',
  'M8 16Q8 5 18 5q4 0 6 3 2-3 6-3 10 0 10 11 0 9-16 21Q8 25 8 16Z',
  'M12 14Q12 3 24 3t12 11v10q0 14-12 14T12 24Z',
  'M14 7q10-6 20 0l6 13-6 10-10 7-10-7-6-10Z',
]
const eyebrow = [
  'M4 22q6-8 15-3l-1 3Q10 19 4 22Z', 'M3 21l5-6 11 6-1 3-10-6Z',
  'M3 21q3-7 16-4v6Q9 19 3 21Z', 'M3 18h16v4H5Z',
  'M3 23q6-13 16-3l-1 2q-8-7-15 1Z', 'M3 15l16 5-1 5-12-6Z',
]
const mouth = [
  'M10 16q14 11 28 0-14 19-28 0Z', 'M10 15q14-3 28 0c-1 14-26 14-28 0Z',
  'M14 19q10-1 20 0v2q-10 1-20 0Z', 'M11 15q13-4 26 0c-1 17-25 17-26 0Z',
  'M11 20q17 2 25-5-5 11-25 7Z', 'M11 16q12 11 26 0-13 17-26 0Z',
]

export type Trait = 'face' | 'eyes' | 'brows' | 'smile' | 'glasses' | 'beard' | 'freckles' | 'earrings'
function Features({ kind, index, skin }: { kind: Trait; index: number; skin: string }) {
  const both = (node: React.ReactNode) => <>{node}<g transform="translate(48 0) scale(-1 1)">{node}</g></>
  if (kind === 'face') return <>
    <path d={jaw[index]} fill={skin} stroke="#492c272e" strokeWidth="1.2"/>
    <path d="M18 19v2m12-2v2m-8 5q2 2 4 0" fill="none" stroke="#3f2b2b" strokeLinecap="round" strokeWidth="2" />
    {both(<ellipse cx="15.5" cy="24" rx="2.6" ry="1.3" fill="#cb6258" opacity=".56"/>)}
  </>
  if (kind === 'eyes') {
    if (index === 3) return both(<path d="M5 23q7-10 14 0" stroke="var(--figure-ink)" strokeWidth="3" fill="none" strokeLinecap="round" />)
    const [width, height] = ([[5.5,8],[7,8],[7.5,4.6],[0,0],[5,6.3],[3.7,4.3]] as const)[index]!
    return both(<g transform={index===2?'rotate(14 12 20)':undefined}>
      {index === 4 && <path d="M3 15Q14 10 21 20q-9 11-18-5Z" fill="#fff9ee" stroke="var(--figure-ink)" strokeWidth="1.3"/>}
      <ellipse cx="12" cy="20" rx={width} ry={height} fill="var(--figure-ink)" />
      {index !== 5 && <ellipse cx="12" cy={20+height*.45} rx={width*.62} ry={height*.35} fill="#9c6c4d"/>}
      <circle cx={12-width*.27} cy={20-height*.36} fill="var(--figure-glint,white)" r={index===5?1.15:1.8} />
    </g>)
  }
  if (kind === 'brows') return both(<path d={eyebrow[index]} fill="var(--figure-ink)" />)
  if (kind === 'smile') return <>
    <path d={mouth[index]} fill="var(--figure-lips)"/>
    {index===1 && <path d="M13 16q11-1 22 0-1 8-22 0Z" fill="white"/>}
    {index===3 && <path d="M17 24q7-7 14 0-7 6-14 0Z" fill="#ef9384"/>}
    {index===5 && both(<circle cx="8" cy="18" r="1.9" fill="var(--figure-lips)"/>)}
  </>
  if (kind === 'glasses') {
    if (!index) return <path d="M34 20a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM17 27l14-14" stroke="currentColor" strokeWidth="2" fill="none" opacity=".66"/>
    return <g fill="none" stroke={index===3?'#c48a37':index===4?'var(--figure-lips)':'var(--figure-ink)'}
      strokeWidth={index===3?1.6:2.4} strokeLinejoin="round" strokeLinecap="round">
      {both(index===2 || index===3 ? <ellipse cx="13" cy="21" rx="8.5" ry={index===2?8:6.5}/> :
        <path d={index===4?'M3 14l18 3v4q-1 10-13 5Z':index===5?'M5 22v-6h16v6':'M5 16h16v8l-2 2H8l-3-2Z'}/>)}
      <path d="M21 19h6M3 17h2m38 0h2"/>
    </g>
  }
  if (kind === 'freckles') return <>
    <ellipse cx="24" cy="20" rx="20" ry="13.5" fill={skin}/>
    {both(<g fill="#8b4933"><circle cx="10" cy="19" r="1.8"/><circle cx="18" cy="17" r="1.8"/><circle cx="15" cy="24" r="1.8"/></g>)}
  </>
  if (kind === 'beard') return <path d="M7 12q7 5 7 7 9-6 10 1 3-7 10-1 0-2 7-7 0 22-17 22T7 12ZM17 24q7 6 14 0l-7-2Z"
    fill="var(--figure-ink)" fillRule="evenodd"/>
  return both(<g stroke="#c18a3c" strokeWidth="2">
    <circle cx="12" cy="11" r="3" fill="#f8da91"/><path d="M12 16l5 8-5 7-5-7Z" fill="#fac875" />
  </g>)
}

export function TraitIcon(props: {kind: Trait; index: number; skin: string}) {
  return <svg aria-hidden="true" className="im-trait-icon" viewBox="0 0 48 40" width="48" height="40"><Features {...props}/></svg>
}
