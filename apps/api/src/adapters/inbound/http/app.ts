/**
 * API do motor de disponibilidade de agenda (desafio de backend da Analu).
 *
 * Por enquanto só o esqueleto: o app Hono separado do servidor, para os testes
 * chamarem as rotas com `app.request()` sem abrir porta. As rotas do desafio
 * (`GET /professionals/:id/availability`, `POST /appointments` e
 * `DELETE /appointments/:id`) entram aqui, e as regras ficam em funções puras
 * fora do HTTP.
 */
import { Hono } from 'hono'
import type { Clock } from '../../../application/ports/clock'
import type { Repositories } from '../../../application/ports/repositories'

export interface AppDependencies {
  repositories: Repositories
  clock: Clock
}

/** Assinatura do contrato de test/adapters/inbound/http/availability.test.ts. */
export function createApp(_dependencies: AppDependencies): Hono {
  const app = new Hono()

  app.get('/health', (c) => c.json({ ok: true }))
  app.get('/professionals/:id/availability', () => {
    throw new Error('não implementado')
  })

  return app
}

// Só para o `main.ts` compilar até o B4-T2, que passa a usar `createApp` e
// apaga este `app` fixo.
export const app = new Hono()

app.get('/health', (c) => c.json({ ok: true }))
