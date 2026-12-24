import { describe, expect, it } from 'bun:test'
import { app } from '../../../../src/adapters/inbound/http/app'

describe('GET /health', () => {
  it('responde 200 com { ok: true }', async () => {
    const response = await app.request('/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
  })
})
