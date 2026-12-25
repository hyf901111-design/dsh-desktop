import { expect, it } from 'vitest'
import { officeFixture } from './digital-office-fixture'

it('uses only the current profile, coalesces directory loads and erases task state on account change', async () => {
  const f = officeFixture()
  try {
    expect((await f.service.request('other', { action: 'attach' })).status).toBe(401)
    for (const action of ['login', 'logout', 'fetch', 'contacts', 'messages'])
      expect((await f.request({ action })).status).toBe(400)
    expect(f.routes).toHaveLength(0)
    const [a, b] = await Promise.all([f.request({ action: 'attach' }), f.request({ action: 'attach' })])
    expect(a.status).toBe(200)
    expect(a.body.session).toBe('client')
    expect(a.body.agents).toHaveLength(3)
    expect(b.body.version).toBe(a.body.version)
    expect(JSON.stringify(a)).not.toMatch(/private context|其他助手|authorization|token/i)
    expect(f.routes).toEqual(['/directory', '/assistant-sync/profile/athena%3Apersonal'])
    const question = {
      action: 'plan',
      mode: 'meeting',
      text: '做一个计划',
      target: '*',
      auto: true,
      version: a.body.version,
    }
    const plan = (await f.request(question)).body.plan as { id: string }
    expect(f.delivered).toEqual([])
    expect((await f.request({ action: 'send', id: plan.id })).status).toBe(400)
    expect(f.delivered).toEqual([])
    const pending = f.request({ action: 'send', id: plan.id, approveMeeting: true })
    f.switch()
    expect((await pending).status).toBe(401)
    expect(f.delivered).toEqual([])
    const fresh = await f.request({ action: 'attach' })
    expect(fresh.body.version).not.toBe(a.body.version)
    expect(fresh.body.jobs).toEqual([])
    expect((await f.request({ action: 'send', id: plan.id, approveMeeting: true })).status).toBe(409)
    expect((await f.request(question)).status).toBe(409)
    f.account.authenticated = false
    f.switch()
    expect((await f.request({ action: 'status' })).status).toBe(401)
    expect(f.hosted).toHaveLength(0)
  } finally {
    f.service.dispose()
  }
})
