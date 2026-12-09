import React, { type CSSProperties } from 'react'

type Bounds = readonly [left: number, top: number, width: number, height: number]
type Eye = readonly [bounds: Bounds, upperLid: string, lowerLid: string]
type Face = {
  pose: 'glance' | 'ponder' | 'tilt' | 'lift'
  expression: 'smile' | 'wink' | 'grin' | 'curious'
  eyes: readonly Eye[]
  mouth?: readonly [bounds: Bounds, color: string]
}

// Align each feature to the face on the original 64×64 transparent artwork.
const faces: Readonly<Record<string, Face | undefined>> = {
  odysseus: {
    pose: 'glance', expression: 'wink',
    eyes: [[[26, 34, 8, 3], '#fb5f74', '#fd6083'], [[36, 34, 8, 3], '#fb7367', '#fc7272']],
    mouth: [[34, 43.5, 6, 3], '#873e44'],
  },
  penelope: {
    pose: 'tilt', expression: 'smile',
    eyes: [[[25, 33, 7.5, 3], '#f17e9c', '#ed77a1'], [[34, 33, 8, 3], '#f8989c', '#f4839c']],
    mouth: [[30.5, 39, 6, 3.5], '#76375b'],
  },
  telemachus: {
    pose: 'lift', expression: 'grin',
    eyes: [[[25, 33, 6, 3], '#5debd5', '#3ddfdc'], [[32, 33, 6, 2.5], '#2ed7ec', '#1fc6ed']],
    mouth: [[29, 40, 5.5, 3], '#116d7f'],
  },
  polyphemus: {
    pose: 'ponder', expression: 'curious',
    eyes: [[[26, 34, 12, 4.5], '#fc3c92', '#fc307b']],
    mouth: [[29.8, 40, 5.1, 2.8], '#881c4b'],
  },
  circe: {
    pose: 'tilt', expression: 'wink',
    eyes: [[[23, 31, 8, 3.2], '#e497fa', '#d88bfb'], [[33, 31, 8, 3.2], '#fcbbf0', '#fca2f0']],
    mouth: [[29, 37, 5.8, 3.1], '#744487'],
  },
  calypso: {
    pose: 'lift', expression: 'smile',
    eyes: [[[22.5, 32, 9.5, 4], '#7ceccc', '#79ecca'], [[34, 32, 8, 4], '#6de7d6', '#6feacf']],
    mouth: [[29.2, 40, 6.2, 3.3], '#3b7c74'],
  },
  nausicaa: {
    pose: 'ponder', expression: 'smile',
    eyes: [[[25, 32, 8, 3.5], '#73acfb', '#8ab4fc'], [[35, 32, 8, 3.5], '#72bbfb', '#88bbfc']],
    mouth: [[31, 39, 5.5, 3], '#4d5b87'],
  },
  aeolus: {
    pose: 'lift', expression: 'curious',
    eyes: [[[22, 34, 9, 3.5], '#7dd9fb', '#7dd7fc'], [[33, 34, 9, 4], '#8baefb', '#95b0fc']],
    mouth: [[29.5, 41, 5.7, 3.4], '#4e6988'],
  },
  siren: {
    pose: 'tilt', expression: 'grin',
    eyes: [[[25, 29, 6, 2.8], '#f12eb5', '#e02aba'], [[33, 29, 6, 2.8], '#fc4e92', '#fb4e91']],
    mouth: [[29.4, 35, 5.2, 3.2], '#741763'],
  },
  scylla: {
    pose: 'glance', expression: 'curious',
    eyes: [[[23.5, 26.5, 7.5, 3], '#16c0ca', '#05abd5'], [[33, 26.5, 7.5, 3], '#34d0ba', '#1ac6c3']],
    mouth: [[28.8, 33, 6.5, 3.6], '#035b6f'],
  },
  charybdis: {
    pose: 'tilt', expression: 'grin',
    eyes: [[[23, 20, 8, 3.5], '#186ffb', '#2377fc'], [[33, 20, 8, 3.5], '#22a5fc', '#2196fb']],
  },
  hermes: {
    pose: 'lift', expression: 'wink',
    eyes: [[[25.5, 33, 7.5, 2.6], '#fdcf58', '#fdc862'], [[34.5, 33, 7.7, 2.6], '#fdbc5b', '#fcb162']],
    mouth: [[30.8, 40, 6.8, 3.5], '#885438'],
  },
  zeus: {
    pose: 'ponder', expression: 'grin',
    eyes: [[[22, 30, 8, 3.4], '#fcc35f', '#fcd37a'], [[31.5, 30, 9.5, 3.4], '#fdd063', '#fcdd82']],
    mouth: [[27.2, 39.4, 7, 3.2], '#696660'],
  },
  poseidon: {
    pose: 'glance', expression: 'curious',
    eyes: [[[20, 31, 8, 3.4], '#0f75fb', '#2284fc'], [[29, 31, 8, 3.4], '#1b98fc', '#2698fc']],
    mouth: [[25.3, 39.8, 6.4, 3.3], '#1b4d87'],
  },
  hera: {
    pose: 'ponder', expression: 'smile',
    eyes: [[[22.5, 38.5, 8.7, 3.5], '#9f24b5', '#8c1fad'], [[33, 38.5, 8, 3.5], '#d136b7', '#c12db1']],
    mouth: [[28.7, 45, 6, 3], '#5a1560'],
  },
  apollo: {
    pose: 'lift', expression: 'grin',
    eyes: [[[23, 39, 6.5, 2.3], '#fda746', '#fd924e'], [[32, 39, 7, 2.3], '#fc824c', '#fc7a4f']],
    mouth: [[27.8, 43.5, 6, 3], '#883f28'],
  },
  artemis: {
    pose: 'glance', expression: 'wink',
    eyes: [[[23, 32, 7.5, 3.6], '#9c82fb', '#9593fc'], [[33, 32, 7.8, 3.6], '#ac8bfb', '#b2a2fc']],
    mouth: [[29, 39, 6.5, 3.1], '#464c69'],
  },
  aphrodite: {
    pose: 'tilt', expression: 'smile',
    eyes: [[[24.5, 30, 8.5, 3.5], '#fc6484', '#fc6996'], [[34.8, 30, 8.6, 3.5], '#fc8a7d', '#fc868b']],
    mouth: [[29.4, 37, 7.1, 3.6], '#882e51'],
  },
  hades: {
    pose: 'glance', expression: 'curious',
    eyes: [[[23.7, 35, 7.6, 3.5], '#1a13c2', '#3c2cd7'], [[32.7, 35, 7.8, 3.5], '#2627de', '#352fdd']],
    mouth: [[28.6, 39.7, 6.1, 2.8], '#412f85'],
  },
  persephone: {
    pose: 'tilt', expression: 'smile',
    eyes: [[[23, 32, 9, 3.8], '#f83e7a', '#fb5496'], [[33.5, 32, 9, 3.8], '#fa4979', '#fb5a92']],
    mouth: [[28.7, 39, 7.2, 3.6], '#7b1d52'],
  },
  helen: {
    pose: 'ponder', expression: 'smile',
    eyes: [[[25.5, 34, 7.6, 3.6], '#fb7c8b', '#fb6fa6'], [[35, 34, 7.4, 3.6], '#fb9c7a', '#fc8f8d']],
    mouth: [[30.5, 40.8, 6.4, 3.5], '#88365b'],
  },
  paris: {
    pose: 'lift', expression: 'wink',
    eyes: [[[23, 34, 8, 3.6], '#2e8cfc', '#368cfc'], [[32, 34, 8.2, 3.6], '#32abfc', '#31a0fc']],
    mouth: [[29.1, 38.6, 4.9, 2.6], '#1c5188'],
  },
  achilles: {
    pose: 'glance', expression: 'wink',
    eyes: [[[26.7, 39.5, 6.5, 2], '#f62b67', '#fc3e83'], [[35, 39.5, 6, 2.2], '#f72473', '#fc358e']],
    mouth: [[29.5, 44, 6.1, 3.2], '#881e4d'],
  },
  hector: {
    pose: 'ponder', expression: 'smile',
    eyes: [[[22, 34, 7.5, 3.5], '#1cb1c8', '#25c2cd'], [[31, 34, 6.7, 3.5], '#11a3c6', '#2bc9d8']],
    mouth: [[26.8, 40.1, 6.4, 3.2], '#17717a'],
  },
  agamemnon: {
    pose: 'tilt', expression: 'curious',
    eyes: [[[24, 33, 9, 3.6], '#fc735a', '#fc6a52'], [[35, 33, 9, 3.6], '#fd8c53', '#fc7d4f']],
    mouth: [[30.5, 44.2, 6.7, 3.1], '#872f32'],
  },
  menelaus: {
    pose: 'glance', expression: 'grin',
    eyes: [[[28, 34, 8.5, 3.5], '#fd5e6e', '#fc6787'], [[38, 34, 8.5, 3.5], '#fc6f68', '#fc777e']],
    mouth: [[33.5, 41, 7, 3.5], '#882c48'],
  },
  cassandra: {
    pose: 'tilt', expression: 'curious',
    eyes: [[[23.5, 32, 7.8, 3.4], '#52d3bc', '#57d8c3'], [[33, 32, 8.3, 3.4], '#69dac0', '#9bf4ca']],
    mouth: [[29.8, 38, 6, 3.4], '#46806d'],
  },
  patroclus: {
    pose: 'ponder', expression: 'smile',
    eyes: [[[24, 32, 6.7, 3.5], '#3391f7', '#5eabfc'], [[32, 32, 7.4, 3.5], '#3ca4fb', '#6abefc']],
    mouth: [[28.4, 37.9, 5, 2.9], '#445f87'],
  },
  'trojan-horse': {
    pose: 'lift', expression: 'grin',
    eyes: [[[16.7, 20.6, 4.5, 2.6], '#fb7283', '#fc4e90']],
    mouth: [[12, 24.8, 4.9, 2.5], '#872353'],
  },
}

function position([x, y, width, height]: Bounds) {
  const cssPercent = (value: number) => `${100 * value / 64}%`
  return { left: cssPercent(x), top: cssPercent(y), width: cssPercent(width), height: cssPercent(height) }
}

export function AssistantFace({ character, artwork }: { character: string; artwork: string }) {
  const face = faces[character]
  return <span className="im-assistant-face" data-motion={face?.pose} data-expression={face?.expression}>
    <img src={artwork} alt="" draggable={false} />
    {face?.eyes.map(([bounds, upperLid, lowerLid], index) => <span key={index} className="im-assistant-eye"
      data-eye={index === 0 ? 'first' : 'second'}
      style={{ ...position(bounds), '--im-lid-top': upperLid, '--im-lid-bottom': lowerLid } as CSSProperties}>
      <span className="im-assistant-eye-layer im-assistant-feature">
        <span className="im-assistant-eye-opening im-assistant-feature">
          <span className="im-assistant-pupil im-assistant-feature" />
        </span>
        <span className="im-assistant-eyelash im-assistant-feature" />
      </span>
    </span>)}
    {face?.mouth && <span className="im-assistant-mouth im-assistant-feature"
      style={{ ...position(face.mouth[0]), '--im-mouth-ink': face.mouth[1] } as CSSProperties} />}
  </span>
}
