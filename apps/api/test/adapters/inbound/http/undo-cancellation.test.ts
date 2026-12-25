/**
 * POST /appointments/:id/undo-cancellation (I5-T1). API-CA-58 e 59; API-D-28.
 *
 * CONTRATO para o engenheiro (I5-T2)
 *
 *   - Sem corpo.
 *   - 200 com a consulta no formato do POST e do DELETE.
 *   - 409 { code: 'UNDO_NOT_ALLOWED',
 *           message: 'Este cancelamento não pode mais ser desfeito.' } ou
 *     { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' }.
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
import { NOW } from '../../../support/fixtures'

const REASON = 'Paciente pediu para desmarcar'
const NOT_ALLOWED = {
  code: 'UNDO_NOT_ALLOWED',
  message: 'Este cancelamento não pode mais ser desfeito.',
}

let repositories: Repositories
/** Consulta da Ana em 2027-03-02 às 09:00, aguardando confirmação. */
let stored: Appointment

beforeEach(async () => {
  repositories = testRepositories()
  stored = await storeAppointment(repositories, '2027-03-02', '09:00')
})

const appAt = (now = NOW, using = repositories) =>
  createApp({ repositories: using, clock: createFixedClock(new Date(now)) })

const undo = (id = stored.id, now = NOW) =>
  appAt(now).request(`/appointments/${id}/undo-cancellation`, {
    method: 'POST',
  })

async function cancel(id = stored.id, using = repositories) {
  const response = await appAt(NOW, using).request(`/appointments/${id}`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reason: REASON }),
  })
  expect(response.status).toBe(200)
}

const current = () => repositories.appointments.findById(stored.id)

const moveTo = (status: 'confirmed' | 'completed' | 'no_show') =>
  repositories.appointments.updateStatus(stored.id, {
    from: 'scheduled',
    to: status,
    start: stored.start,
  })

async function errorOf(response: Response, status: number) {
  expect(response.status).toBe(status)
  return ((await response.json()) as { error: unknown }).error
}

async function slotTimes() {
  const response = await appAt().request(
    `/professionals/${ANA_ID}/availability?from=2027-03-02&to=2027-03-02`,
  )
  const body = (await response.json()) as {
    days: { slots: { time: string }[] }[]
  }
  return body.days[0]!.slots.map((slot) => slot.time)
}

describe('desfazer (API-CA-58)', () => {
  it.each(['scheduled', 'confirmed', 'no_show'] as const)(
    'responde 200 com a consulta de volta em %s',
    async (status) => {
      if (status !== 'scheduled') await moveTo(status)
      await cancel()

      const response = await undo()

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
    },
  )

  it('tira o horário da disponibilidade', async () => {
    await cancel()
    expect(await slotTimes()).toContain('09:00')

    expect((await undo()).status).toBe(200)

    expect(await slotTimes()).not.toContain('09:00')
  })

  it('não confere o relógio: horário já passado volta', async () => {
    await cancel()

    expect((await undo(stored.id, '2027-08-01T09:00:00-03:00')).status).toBe(
      200,
    )
  })

  it('a segunda vez dá 409 UNDO_NOT_ALLOWED', async () => {
    await cancel()
    expect((await undo()).status).toBe(200)

    expect(await errorOf(await undo(), 409)).toEqual(NOT_ALLOWED)
    expect(await current()).toEqual(stored)
  })

  it('consulta que não está cancelada dá 409 UNDO_NOT_ALLOWED', async () => {
    expect(await errorOf(await undo(), 409)).toEqual(NOT_ALLOWED)
    expect(await current()).toEqual(stored)
  })

  it.each([
    ['um UUID que não existe', UNKNOWN_ID],
    ['um id mal formado', 'abc'],
  ])('%s dá 404 APPOINTMENT_NOT_FOUND', async (_case, id) => {
    expect(await errorOf(await undo(id), 404)).toEqual({
      code: 'APPOINTMENT_NOT_FOUND',
      message: 'Consulta não encontrada.',
    })
  })
})

describe('horário ocupado por outra (API-CA-59)', () => {
  it('dá 409 SLOT_TAKEN e a consulta continua cancelada', async () => {
    await cancel()
    const cancelled = await current()
    await storeAppointment(repositories, '2027-03-02', '09:00')

    expect(await errorOf(await undo(), 409)).toEqual({
      code: 'SLOT_TAKEN',
      message: 'Horário já ocupado.',
    })
    expect(await current()).toEqual(cancelled)
  })
})

describeWithDatabase('desfazer com o seed no Postgres (API-CA-58 e 59)', () => {
  const PAULA = '66666666-6666-4666-8666-000000000001'
  const MARCOS = '66666666-6666-4666-8666-000000000002'

  let testDb: TestDatabase
  let connection: DatabaseConnection
  let postgres: Repositories

  beforeAll(async () => {
    testDb = await createTestDatabase()
    connection = createDatabase(testDb.url)
  }, 30_000)

  afterAll(async () => {
    await connection?.close()
    await testDb?.drop()
  }, 30_000)

  beforeEach(async () => {
    await seedDatabase(connection.db)
    postgres = createPostgresRepositories(connection.db)
  })

  const post = (id: string) =>
    appAt(NOW, postgres).request(`/appointments/${id}/undo-cancellation`, {
      method: 'POST',
    })

  async function row(id: string) {
    const [found] = await testDb.sql`
      SELECT status, status_before_cancel, cancelled_at, cancellation_reason
      FROM appointments WHERE id = ${id}`
    return { ...found }
  }

  it('o Marcos Exemplo do seed dá 409 e não muda', async () => {
    const before = await row(MARCOS)

    expect(await errorOf(await post(MARCOS), 409)).toEqual(NOT_ALLOWED)
    expect(await row(MARCOS)).toEqual(before)
  })

  it('volta ao status de antes e limpa as três colunas', async () => {
    await testDb.sql`
      UPDATE appointments SET status = 'confirmed' WHERE id = ${PAULA}`
    await cancel(PAULA, postgres)

    const response = await post(PAULA)

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ status: 'confirmed' })
    expect(await row(PAULA)).toEqual({
      status: 'confirmed',
      status_before_cancel: null,
      cancelled_at: null,
      cancellation_reason: null,
    })
  })

  it('com o horário ocupado dá 409 e mantém o motivo e o status guardado', async () => {
    await cancel(PAULA, postgres)
    const cancelled = await row(PAULA)
    await storeAppointment(postgres, '2027-03-01', '09:00', {
      professionalId: '22222222-2222-4222-8222-222222222222',
    })

    expect(await errorOf(await post(PAULA), 409)).toMatchObject({
      code: 'SLOT_TAKEN',
    })
    expect(await row(PAULA)).toEqual(cancelled)
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      status_before_cancel: 'scheduled',
      cancellation_reason: REASON,
    })
  })
})
