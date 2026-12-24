/**
 * Rota ou método que não existe também responde no envelope de erro da
 * API-D-15 (item 1, "todo erro tem o mesmo formato"): 404 `NOT_FOUND`,
 * "Rota não encontrada.". Ponto em aberto 4 das tarefas, pendente de aval.
 */
import { describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import { testRepositories } from '../../../support/application'
import { NOW } from '../../../support/fixtures'

const app = createApp({
  repositories: testRepositories(),
  clock: createFixedClock(new Date(NOW)),
})

describe('rota que não existe', () => {
  it.each([
    ['GET', '/nada'],
    ['GET', '/appointments'],
    ['PUT', '/appointments/22222222-2222-4222-8222-222222222222'],
    [
      'POST',
      '/professionals/22222222-2222-4222-8222-222222222222/availability',
    ],
  ])(
    '%s %s responde 404 NOT_FOUND no envelope de erro',
    async (method, path) => {
      const response = await app.request(path, { method })

      expect(response.status).toBe(404)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(await response.json()).toEqual({
        error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' },
      })
    },
  )
})
