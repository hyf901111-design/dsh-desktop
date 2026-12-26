import { expect, it } from 'vitest'
import { theaterPlan } from '../packages/digital-efund/src/theater-plan'
import { Visit } from '../packages/digital-efund/src/visit'
import { projectConsole, speakerEye, speakerLens } from '../packages/digital-efund/src/presenter-view'

it('keeps the glass and file-drop target aligned and in reach as the client panes resize', () => {
  const visit = new Visit()
  visit.plan = theaterPlan
  visit.atDesk(speakerEye, speakerLens)
  for (const [w,h] of [[970,762], [386,456], [365,800], [1200,560], [1440,900]]) {
    visit.update(1, w/h)
    const pad = projectConsole(visit.camera,w,h)
    expect(pad.drop).toHaveLength(8)
    expect(pad.drop.every(n => n > 0 && n < 1)).toBe(true)
    expect(pad.drop[1]).toBeGreaterThan(0.37)
    expect(pad.drop[5]).toBeGreaterThan(pad.drop[1] + 0.21)
    expect(pad.drop[4]).toBeCloseTo(pad.compact ? 1 - pad.drop[6] : 0.51, 2)
    expect(pad.width).toBeGreaterThan(262)
    expect(pad.height).toBeGreaterThan(135)
    visit.turn(0.3,0.3)
    visit.lens(0.6)
    visit.update(2,w/h)
    expect(projectConsole(visit.camera,w,h)).toEqual(pad)
  }
})
