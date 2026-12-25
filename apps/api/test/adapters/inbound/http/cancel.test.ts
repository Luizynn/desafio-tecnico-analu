/**
 * DELETE /appointments/:id (B4-T3) e o fluxo marcar, cancelar e marcar de novo.
 * API-CA-34 a 37 e 51; API-D-15 e 17.
 *
 * O contrato para o engenheiro está no topo de appointments.test.ts. Aqui:
 * 200 com a consulta no mesmo formato do POST; `cancelledAt` é o instante do
 * relógio no offset da clínica; repetir o cancelamento devolve o mesmo corpo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import {
  createClockFromEnv,
  createFixedClock,
} from '../../../../src/adapters/outbound/clock'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import { seedDatabase } from '../../../../src/adapters/outbound/postgres/seed'
import type {
  Appointment,
  Repositories,
} from '../../../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  UNKNOWN_ID,
  storeAppointment,
  testRepositories,
} from '../../../support/application'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import { NOW } from '../../../support/fixtures'

interface AppointmentBody {
  id: string
  status: string
  patientName: string
  cancelledAt: string | null
  cancellationReason: string | null
}

interface ErrorBody {
  error: {
    code: string
    message: string
    details?: { field: string; message: string }[]
  }
}

type App = ReturnType<typeof createApp>

const REASON = 'Paciente pediu para desmarcar'

let repositories: Repositories
/** Consulta marcada da Ana em 2027-03-02 às 09:00. */
let stored: Appointment

beforeEach(async () => {
  repositories = testRepositories()
  stored = await storeAppointment(repositories, '2027-03-02', '09:00')
})

function testApp(now = NOW) {
  return createApp({ repositories, clock: createFixedClock(new Date(now)) })
}

/** Sem `body`, o pedido vai sem corpo. */
function deleteText(app: App, id: string, body?: string) {
  return app.request(`/appointments/${id}`, {
    method: 'DELETE',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body }),
  })
}

function cancel({
  id = stored.id,
  reason = REASON,
  app = testApp(),
}: { id?: string; reason?: string; app?: App } = {}) {
  return deleteText(app, id, JSON.stringify({ reason }))
}

/** Corpo de uma resposta que precisa ser 200. */
async function cancelled(
  options?: Parameters<typeof cancel>[0],
): Promise<AppointmentBody> {
  const response = await cancel(options)
  expect(response.status).toBe(200)
  return (await response.json()) as AppointmentBody
}

async function errorOf(response: Response, status: number) {
  expect(response.status).toBe(status)
  expect(response.headers.get('content-type')).toContain('application/json')
  return ((await response.json()) as ErrorBody).error
}

function book(app: App, professionalId: string, patientName: string) {
  return app.request('/appointments', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      professionalId,
      start: '2027-03-02T09:00:00-03:00',
      patientName,
    }),
  })
}

async function slotTimes(app: App, professionalId: string) {
  const response = await app.request(
    `/professionals/${professionalId}/availability?from=2027-03-02&to=2027-03-02`,
  )
  expect(response.status).toBe(200)
  const body = (await response.json()) as {
    days: { slots: { time: string }[] }[]
  }
  return body.days[0]?.slots.map((slot) => slot.time)
}

describe('cancelar com sucesso (API-CA-34)', () => {
  it('responde 200 com o corpo completo da consulta cancelada', async () => {
    const response = await cancel()

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({
      id: stored.id,
      professionalId: ANA_ID,
      patientName: 'Paula Reis',
      start: '2027-03-02T09:00:00-03:00',
      end: '2027-03-02T09:30:00-03:00',
      durationMinutes: 30,
      serviceId: null,
      status: 'cancelled',
      cancelledAt: '2027-03-01T07:00:00-03:00',
      cancellationReason: REASON,
      override: null,
    })
  })

  it('mantém a consulta gravada, agora cancelada', async () => {
    await cancelled()

    expect(await repositories.appointments.findById(stored.id)).toEqual({
      ...stored,
      status: 'cancelled',
      cancelledAt: new Date(NOW),
      cancellationReason: REASON,
    })
  })

  it('devolve o horário para a disponibilidade', async () => {
    await cancelled()

    expect(await slotTimes(testApp(), ANA_ID)).toEqual(ANA_FULL_DAY)
  })

  it('permite marcar outro paciente no mesmo horário', async () => {
    await cancelled()

    const response = await book(testApp(), ANA_ID, 'Rui Alves')

    expect(response.status).toBe(201)
    expect(((await response.json()) as AppointmentBody).id).not.toBe(stored.id)
  })
})

describe('motivo do cancelamento (API-CA-51)', () => {
  async function expectStillScheduled() {
    expect(await repositories.appointments.findById(stored.id)).toEqual(stored)
  }

  async function invalidReason(response: Response) {
    const error = await errorOf(response, 400)
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.message).toBe('Dados inválidos.')
    expect([...new Set(error.details?.map((d) => d.field))]).toEqual(['reason'])
    await expectStillScheduled()
  }

  it('sem corpo responde 400 apontando reason', async () => {
    await invalidReason(await deleteText(testApp(), stored.id))
  })

  it.each<[string, Record<string, unknown>]>([
    ['sem reason', {}],
    ['com reason vazio', { reason: '' }],
    ['com reason só com espaços', { reason: '  ' }],
    ['com reason de 2 caracteres', { reason: 'ab' }],
    ['com 2 caracteres entre espaços', { reason: '   ab   ' }],
    ['com reason de 201 caracteres', { reason: 'a'.repeat(201) }],
    ['com reason numérico', { reason: 123 }],
    ['com reason nulo', { reason: null }],
  ])('corpo %s responde 400 apontando reason', async (_case, body) => {
    await invalidReason(
      await deleteText(testApp(), stored.id, JSON.stringify(body)),
    )
  })

  it('corpo que não é JSON responde 400 e não cancela', async () => {
    const response = await deleteText(testApp(), stored.id, 'desmarcar')

    expect((await errorOf(response, 400)).code).toBe('VALIDATION_ERROR')
    await expectStillScheduled()
  })

  it.each([
    ['3 caracteres', 'abc'],
    ['200 caracteres', 'a'.repeat(200)],
    ['200 caracteres mais espaços nas pontas', `  ${'a'.repeat(200)}  `],
  ])('aceita um motivo de %s e o grava sem as pontas', async (_c, reason) => {
    const body = await cancelled({ reason })

    expect(body.cancellationReason).toBe(reason.trim())
    expect(
      (await repositories.appointments.findById(stored.id))?.cancellationReason,
    ).toBe(reason.trim())
  })
})

describe('cancelar duas vezes (API-CA-35)', () => {
  it('responde 200 com o mesmo corpo, mantendo o primeiro motivo e instante', async () => {
    const first = await cancelled()

    const second = await cancelled({
      reason: 'Outro motivo',
      app: testApp('2027-03-01T12:00:00-03:00'),
    })

    expect(second).toEqual(first)
    expect(second.cancelledAt).toBe('2027-03-01T07:00:00-03:00')
    expect(second.cancellationReason).toBe(REASON)
  })

  it('não afeta quem remarcou o horário', async () => {
    await cancelled()
    const current = await storeAppointment(
      repositories,
      '2027-03-02',
      '09:00',
      { patientName: 'Rui Alves' },
    )

    await cancelled()

    expect(await repositories.appointments.findById(current.id)).toEqual(
      current,
    )
  })
})

describe('consulta não encontrada (API-CA-36)', () => {
  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('%s responde 404 APPOINTMENT_NOT_FOUND', async (_case, id) => {
    const response = await cancel({ id })

    expect(await errorOf(response, 404)).toEqual({
      code: 'APPOINTMENT_NOT_FOUND',
      message: 'Consulta não encontrada.',
    })
    expect(await repositories.appointments.findById(stored.id)).toEqual(stored)
  })
})

describe('consulta que já passou (API-CA-37)', () => {
  it.each([
    ['já terminou', '2027-03-02T10:00:00-03:00'],
    ['está em andamento', '2027-03-02T09:10:00-03:00'],
    ['foi há meses', '2027-08-01T09:00:00-03:00'],
  ])('cancela uma consulta que %s', async (_case, now) => {
    const body = await cancelled({ app: testApp(now) })

    expect(body.status).toBe('cancelled')
    expect(body.cancelledAt).toBe(now)
  })
})

describe('erro inesperado', () => {
  it('repositório que lança ao cancelar responde 500 sem detalhe interno', async () => {
    repositories = {
      ...repositories,
      appointments: {
        ...repositories.appointments,
        cancel: async () => {
          throw new Error('falha-interna-de-teste em tabela_secreta')
        },
      },
    }

    const response = await cancel()

    expect(await errorOf(response, 500)).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Erro inesperado. Tente de novo.',
    })
  })
})

describe('cancelar com os status novos (API-CA-57, API-D-26)', () => {
  const setStatus = (to: 'confirmed' | 'completed' | 'no_show') =>
    repositories.appointments.updateStatus(stored.id, {
      from: 'scheduled',
      to,
      start: stored.start,
    })

  it.each(['confirmed', 'no_show'] as const)(
    'cancela uma consulta %s sem expor o status anterior',
    async (status) => {
      await setStatus(status)

      const body = await cancelled()

      expect(body.status).toBe('cancelled')
      expect(Object.keys(body).sort()).toEqual([
        'cancellationReason',
        'cancelledAt',
        'durationMinutes',
        'end',
        'id',
        'override',
        'patientName',
        'professionalId',
        'serviceId',
        'start',
        'status',
      ])
    },
  )

  it('consulta realizada responde 409 e não muda', async () => {
    await setStatus('completed')
    const before = await repositories.appointments.findById(stored.id)

    const response = await cancel()

    expect(await errorOf(response, 409)).toEqual({
      code: 'TRANSITION_NOT_ALLOWED',
      message: 'Consultas realizadas não podem ser alteradas.',
    })
    expect(await repositories.appointments.findById(stored.id)).toEqual(before)
  })
})

describeWithDatabase('marcar, cancelar e marcar de novo com Postgres', () => {
  // Id fixo da API-D-19.
  const SEED_ANA = '22222222-2222-4222-8222-222222222222'

  let testDb: TestDatabase
  let connection: DatabaseConnection

  beforeAll(async () => {
    testDb = await createTestDatabase()
    connection = createDatabase(testDb.url)
    await seedDatabase(connection.db)
  }, 30_000)

  afterAll(async () => {
    await connection?.close()
    await testDb?.drop()
  }, 30_000)

  it('libera o horário ao cancelar e aceita outro paciente (API-CA-34)', async () => {
    const app = createApp({
      repositories: createPostgresRepositories(connection.db),
      clock: createClockFromEnv({ API_NOW: '2027-02-26T09:00:00-03:00' }),
    })

    const first = await book(app, SEED_ANA, 'Lia Teste')
    expect(first.status).toBe(201)
    const { id } = (await first.json()) as AppointmentBody
    expect(await slotTimes(app, SEED_ANA)).not.toContain('09:00')

    const taken = await book(app, SEED_ANA, 'Rui Alves')
    expect((await errorOf(taken, 409)).code).toBe('SLOT_TAKEN')

    const cancellation = await cancelled({ app, id })
    expect(cancellation).toMatchObject({
      id,
      status: 'cancelled',
      cancelledAt: '2027-02-26T09:00:00-03:00',
      cancellationReason: REASON,
    })
    expect(await slotTimes(app, SEED_ANA)).toContain('09:00')

    const second = await book(app, SEED_ANA, 'Rui Alves')
    expect(second.status).toBe(201)

    // Repetir o cancelamento antigo devolve o mesmo corpo lido do banco.
    expect(await cancelled({ app, id, reason: 'Outro motivo' })).toEqual(
      cancellation,
    )
    expect(await slotTimes(app, SEED_ANA)).not.toContain('09:00')
  })
})
