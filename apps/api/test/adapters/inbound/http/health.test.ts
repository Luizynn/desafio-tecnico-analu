import { describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import { testRepositories } from '../../../support/application'
import { NOW } from '../../../support/fixtures'

describe('GET /health', () => {
  it('responde 200 com { ok: true }', async () => {
    const app = createApp({
      repositories: testRepositories(),
      clock: createFixedClock(new Date(NOW)),
    })

    const response = await app.request('/health')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
  })
})
