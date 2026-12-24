/**
 * App HTTP da API do motor de disponibilidade de agenda (API-D-02).
 *
 * Separado do servidor para os testes chamarem as rotas com `app.request()`
 * sem abrir porta. Recebe as portas prontas (repositórios e relógio) e monta
 * os casos de uso; quem escolhe os adaptadores reais é o `main.ts`. Criar o
 * app não lê o banco nem o relógio: isso só acontece a cada pedido.
 */
import { Hono } from 'hono'
import { createGetAvailability } from '../../../application/get-availability'
import type { Clock } from '../../../application/ports/clock'
import type { Repositories } from '../../../application/ports/repositories'
import { unexpectedErrorResponse } from './errors'
import { availabilityRoutes } from './routes/availability'

export interface AppDependencies {
  repositories: Repositories
  clock: Clock
}

export function createApp({ repositories, clock }: AppDependencies): Hono {
  const app = new Hono()

  // Vale também para as rotas montadas com `app.route`, que não têm `onError`
  // próprio.
  app.onError(unexpectedErrorResponse)

  app.get('/health', (c) => c.json({ ok: true }))
  app.route(
    '/',
    availabilityRoutes(createGetAvailability({ repositories, clock })),
  )

  return app
}
