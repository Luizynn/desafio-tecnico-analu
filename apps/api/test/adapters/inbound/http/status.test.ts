/**
 * POST /appointments/:id/status (I2-T5). API-CA-55 e 56; API-D-15 e 25.
 *
 * CONTRATO para o engenheiro (I2-T6)
 *
 *   - Corpo { status: 'confirmed' | 'completed' | 'no_show' }.
 *   - 200 com a consulta no formato do POST e do DELETE.
 *   - 409 { code: 'TRANSITION_NOT_ALLOWED', message } com o texto do domínio.
 *   - Sem corpo, {}, outro valor: 400 VALIDATION_ERROR com field 'status'.
 *   - Id inexistente ou mal formado: 404 APPOINTMENT_NOT_FOUND.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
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

/** Antes e depois das 09:00 de 2027-03-02. */
const BEFORE = '2027-03-02T07:00:00-03:00'
const AFTER = '2027-03-02T10:00:00-03:00'

let repositories: Repositories
/** Consulta da Ana em 2027-03-02 às 09:00, aguardando confirmação. */
let stored: Appointment

beforeEach(async () => {
  repositories = testRepositories()
  stored = await storeAppointment(repositories, '2027-03-02', '09:00')
})

/** Sem `body`, o pedido vai sem corpo. */
function postStatus(
  body: string | undefined,
  { now = BEFORE, id = stored.id, using = repositories } = {},
) {
  const app = createApp({
    repositories: using,
    clock: createFixedClock(new Date(now)),
  })
  return app.request(`/appointments/${id}/status`, {
    method: 'POST',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body }),
  })
}

const change = (status: string, options?: Parameters<typeof postStatus>[1]) =>
  postStatus(JSON.stringify({ status }), options)

const current = () => repositories.appointments.findById(stored.id)

describe('mudança permitida (API-CA-55)', () => {
  it.each([
    ['confirmed', BEFORE],
    ['completed', AFTER],
    ['no_show', AFTER],
  ])('%s responde 200 com a consulta completa', async (status, now) => {
    const response = await change(status, { now })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      id: stored.id,
      professionalId: ANA_ID,
      patientName: 'Paula Reis',
      start: '2027-03-02T09:00:00-03:00',
      end: '2027-03-02T09:30:00-03:00',
      durationMinutes: 30,
      serviceId: null,
      status,
      cancelledAt: null,
      cancellationReason: null,
      override: null,
    })
    expect((await current())?.status).toBe(status as Appointment['status'])
  })
})

describe('mudança recusada (API-CA-55)', () => {
  it.each([
    ['confirmed', AFTER, 'A consulta já começou.'],
    ['completed', BEFORE, 'A consulta ainda não começou.'],
    ['no_show', BEFORE, 'A consulta ainda não começou.'],
  ])(
    '%s fora de hora responde 409 e não muda nada',
    async (status, now, message) => {
      const response = await change(status, { now })

      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({
        error: { code: 'TRANSITION_NOT_ALLOWED', message },
      })
      expect(await current()).toEqual(stored)
    },
  )

  it('confirmar de novo responde 409, não é idempotente', async () => {
    expect((await change('confirmed')).status).toBe(200)

    const response = await change('confirmed')

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({
      error: {
        code: 'TRANSITION_NOT_ALLOWED',
        message: 'A consulta já está confirmada.',
      },
    })
  })
})

describe('corpo inválido (API-CA-56)', () => {
  it.each<[string, string | undefined]>([
    ['sem corpo', undefined],
    ['{}', '{}'],
    ['status scheduled', '{"status":"scheduled"}'],
    ['status cancelled', '{"status":"cancelled"}'],
    ['status desconhecido', '{"status":"done"}'],
    ['status nulo', '{"status":null}'],
  ])('%s responde 400 apontando status', async (_case, body) => {
    const response = await postStatus(body)

    expect(response.status).toBe(400)
    const { error } = (await response.json()) as {
      error: { code: string; details?: { field: string }[] }
    }
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.details?.map(({ field }) => field)).toEqual(['status'])
    expect(await current()).toEqual(stored)
  })

  it.each([
    ['um texto que não é JSON', 'confirmar'],
    ['uma lista', '[]'],
  ])('%s responde 400 e não muda nada', async (_case, body) => {
    const response = await postStatus(body)

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    })
    expect(await current()).toEqual(stored)
  })
})

describe('consulta não encontrada (API-CA-56)', () => {
  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['o id abc', 'abc'],
  ])('%s responde 404', async (_case, id) => {
    const response = await change('confirmed', { id })

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: {
        code: 'APPOINTMENT_NOT_FOUND',
        message: 'Consulta não encontrada.',
      },
    })
  })
})

describeWithDatabase('mudança de status com Postgres', () => {
  const PAULA = '2027-03-01T09:00:00-03:00'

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

  it('grava a mudança e a recusa seguinte não toca no banco (API-CA-55)', async () => {
    const using = createPostgresRepositories(connection.db)
    const [row] = await testDb.sql<{ id: string }[]>`
      SELECT id FROM appointments WHERE start_at = ${PAULA}`
    const options = {
      using,
      id: row!.id,
      now: '2027-02-26T09:00:00-03:00',
    }
    const status = async () =>
      (await using.appointments.findById(row!.id))?.status

    expect((await change('confirmed', options)).status).toBe(200)
    expect(await status()).toBe('confirmed')

    expect((await change('no_show', options)).status).toBe(409)
    expect(await status()).toBe('confirmed')
  })
})
