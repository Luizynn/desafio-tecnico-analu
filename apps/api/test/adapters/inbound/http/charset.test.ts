/**
 * Toda resposta JSON declara `charset=utf-8`. Sem ele, o navegador que abre a
 * API direto (por exemplo, http://localhost:3001/) pode ler os acentos como
 * Latin-1 e mostrar "Rota nÃ£o encontrada.". O `fetch` do front já lia certo.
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

describe('charset das respostas JSON', () => {
  it.each([
    ['GET', '/', 404],
    ['GET', '/health', 200],
    ['POST', '/appointments', 400],
  ])(
    '%s %s responde application/json; charset=utf-8',
    async (method, path, status) => {
      const response = await app.request(path, { method })

      expect(response.status).toBe(status)
      expect(response.headers.get('content-type')).toBe(
        'application/json; charset=utf-8',
      )
    },
  )
})
