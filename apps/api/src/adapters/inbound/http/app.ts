/**
 * App HTTP da API do motor de disponibilidade de agenda (API-D-02).
 *
 * Separado do servidor para os testes chamarem as rotas com `app.request()`
 * sem abrir porta. Recebe as portas prontas (repositórios e relógio) e monta
 * os casos de uso; quem escolhe os adaptadores reais é o `main.ts`. Criar o
 * app não lê o banco nem o relógio: isso só acontece a cada pedido.
 */
import { Hono } from 'hono'
import { createBookAppointment } from '../../../application/book-appointment'
import { createCancelAppointment } from '../../../application/cancel-appointment'
import { createGetAvailability } from '../../../application/get-availability'
import type { Clock } from '../../../application/ports/clock'
import type { Repositories } from '../../../application/ports/repositories'
import { routeNotFoundResponse, unexpectedErrorResponse } from './errors'
import { appointmentRoutes } from './routes/appointments'
import { availabilityRoutes } from './routes/availability'
import { docsRoutes } from './routes/docs'

export interface AppDependencies {
  repositories: Repositories
  clock: Clock
  /** Origens do CORS (API-D-30). Ainda sem efeito: stub do I1-T5. */
  corsOrigins?: readonly string[]
}

export function createApp({ repositories, clock }: AppDependencies): Hono {
  const app = new Hono()

  // Vale também para as rotas montadas com `app.route`, que não têm `onError`
  // próprio.
  app.onError(unexpectedErrorResponse)
  app.notFound(routeNotFoundResponse)

  app.get('/health', (c) => c.json({ ok: true }))
  app.route('/', docsRoutes())
  app.route(
    '/',
    availabilityRoutes(createGetAvailability({ repositories, clock })),
  )
  app.route(
    '/',
    appointmentRoutes(
      createBookAppointment({ repositories, clock }),
      createCancelAppointment({ repositories, clock }),
    ),
  )

  return app
}
