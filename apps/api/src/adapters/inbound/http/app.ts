/**
 * App HTTP da API do motor de disponibilidade de agenda (API-D-02).
 *
 * Separado do servidor para os testes chamarem as rotas com `app.request()`
 * sem abrir porta. Recebe as portas prontas (repositórios e relógio) e monta
 * os casos de uso; quem escolhe os adaptadores reais é o `main.ts`. Criar o
 * app não lê o banco nem o relógio: isso só acontece a cada pedido.
 */
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createBookAppointment } from '../../../application/book-appointment'
import { createCancelAppointment } from '../../../application/cancel-appointment'
import { createChangeStatus } from '../../../application/change-status'
import { createGetAvailability } from '../../../application/get-availability'
import { createGetClinic } from '../../../application/get-clinic'
import { createListAppointments } from '../../../application/list-appointments'
import type { Clock } from '../../../application/ports/clock'
import type { Repositories } from '../../../application/ports/repositories'
import { createRescheduleAppointment } from '../../../application/reschedule-appointment'
import { createUndoCancellation } from '../../../application/undo-cancellation'
import { routeNotFoundResponse, unexpectedErrorResponse } from './errors'
import { appointmentRoutes } from './routes/appointments'
import { availabilityRoutes } from './routes/availability'
import { clinicRoutes } from './routes/clinics'
import { docsRoutes } from './routes/docs'

/** A porta do `next dev` (API-D-30, item 1). */
export const DEFAULT_CORS_ORIGINS: readonly string[] = ['http://localhost:3000']

export interface AppDependencies {
  repositories: Repositories
  clock: Clock
  /**
   * Origens que o navegador pode usar para chamar a API (API-D-30), como
   * `http://localhost:3000`. Sem o parâmetro, vale `DEFAULT_CORS_ORIGINS`.
   */
  corsOrigins?: readonly string[]
}

export function createApp({
  repositories,
  clock,
  corsOrigins = DEFAULT_CORS_ORIGINS,
}: AppDependencies): Hono {
  const app = new Hono()

  // Antes das rotas, para valer em todas, inclusive nas respostas de erro e no
  // 404: o front precisa do cabeçalho para ler o corpo do erro. Com a lista, o
  // Hono só devolve a origem do pedido se ela estiver nela, com o valor exato,
  // nunca `*`; fora dela ou sem `Origin`, a resposta sai sem o cabeçalho. O
  // `OPTIONS` (preflight) é respondido aqui mesmo, com 204. Sem credenciais:
  // a API não tem login nem cookie.
  app.use(
    cors({
      origin: [...corsOrigins],
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      credentials: false,
    }),
  )

  // Toda resposta JSON declara UTF-8. Sem o charset, o navegador que abre a
  // API direto pode mostrar os acentos errados ("nÃ£o"). Vale também para o
  // 404 e o 500, que passam por aqui depois do `notFound` e do `onError`.
  app.use(async (c, next) => {
    await next()
    if (c.res.headers.get('content-type') === 'application/json') {
      c.res.headers.set('content-type', 'application/json; charset=utf-8')
    }
  })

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
      createChangeStatus({ repositories, clock }),
      createRescheduleAppointment({ repositories, clock }),
      createUndoCancellation({ repositories }),
    ),
  )
  app.route(
    '/',
    clinicRoutes(
      createGetClinic({ repositories, clock }),
      createListAppointments({ repositories }),
    ),
  )

  return app
}
