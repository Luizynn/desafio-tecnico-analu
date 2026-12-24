/**
 * Serviços nas rotas (B5-T3). API-CA-45; API-D-12, 14, 15 e 21.
 *
 * CONTRATO (para a B5-T4)
 *
 * schemas.ts
 *   - `availabilityQuerySchema` e `bookAppointmentBodySchema` ganham
 *     `serviceId` opcional, texto qualquer (id mal formado é 404, não 400).
 *     Valor que não é texto no corpo é 400 `VALIDATION_ERROR` em `serviceId`.
 *     O documento OpenAPI sairá destes schemas.
 * routes
 *   - Repassam `serviceId` ao caso de uso. A consulta devolvida traz o
 *     `serviceId` gravado.
 * errors.ts
 *   - `SERVICE_NOT_FOUND`: 404, "Serviço não encontrado.".
 *
 * Postgres: tabela `services` (ver repository-contract.ts) e, no seed, os ids
 * fixos descritos em seed.test.ts.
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
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_FULL_DAY,
  ANA_ID,
  UNKNOWN_ID,
  storedAppointments,
  testRepositories,
} from '../../../support/application'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import {
  NOW,
  OTHER_CLINIC_SERVICE,
  PROCEDIMENTO,
  RETORNO,
} from '../../../support/fixtures'

interface Availability {
  durationMinutes: number
  days: { slots: { time: string; start: string; end: string }[] }[]
}

const MISSING_SERVICES: [string, string][] = [
  ['não existe', UNKNOWN_ID],
  ['está mal formado', 'abc'],
  ['é de outra clínica', OTHER_CLINIC_SERVICE.id],
]

const NOT_FOUND_BODY = {
  error: { code: 'SERVICE_NOT_FOUND', message: 'Serviço não encontrado.' },
}

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

const app = () =>
  createApp({ repositories, clock: createFixedClock(new Date(NOW)) })

function get(serviceId?: string) {
  const service = serviceId === undefined ? '' : `&serviceId=${serviceId}`
  return app().request(
    `/professionals/${ANA_ID}/availability?from=2027-03-02&to=2027-03-02${service}`,
  )
}

function post(changes: Record<string, unknown> = {}) {
  return app().request('/appointments', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      professionalId: ANA_ID,
      start: '2027-03-02T09:00:00-03:00',
      patientName: 'Paula Reis',
      ...changes,
    }),
  })
}

async function availabilityOf(serviceId?: string) {
  const response = await get(serviceId)
  expect(response.status).toBe(200)
  return (await response.json()) as Availability
}

const times = (body: Availability) => body.days[0]!.slots.map((s) => s.time)

describe('GET de disponibilidade com serviceId', () => {
  it('lista o Procedimento de 30 em 30, com fim uma hora depois', async () => {
    const body = await availabilityOf(PROCEDIMENTO.id)

    expect(times(body)).toEqual(
      ANA_FULL_DAY.filter((time) => time !== '11:30' && time !== '17:30'),
    )
    expect(body.days[0]!.slots[0]).toEqual({
      time: '08:00',
      start: '2027-03-02T08:00:00-03:00',
      end: '2027-03-02T09:00:00-03:00',
    })
    expect(body.durationMinutes).toBe(60)
  })

  it('lista o Retorno nos 16 inícios, com fim 15 minutos depois', async () => {
    const body = await availabilityOf(RETORNO.id)

    expect(times(body)).toEqual(ANA_FULL_DAY)
    expect(body.days[0]!.slots.at(-1)?.end).toBe('2027-03-02T17:45:00-03:00')
    expect(body.durationMinutes).toBe(15)
  })

  it('sem serviceId, responde com a duração padrão do profissional', async () => {
    const body = await availabilityOf()

    expect(times(body)).toEqual(ANA_FULL_DAY)
    expect(body.durationMinutes).toBe(30)
  })

  it.each(MISSING_SERVICES)(
    'responde 404 quando o serviço %s',
    async (_case, serviceId) => {
      const response = await get(serviceId)

      expect(response.status).toBe(404)
      expect(await response.json()).toEqual(NOT_FOUND_BODY)
    },
  )
})

describe('POST /appointments com serviceId', () => {
  it('responde com o serviceId, a duração e o fim do serviço', async () => {
    const response = await post({ serviceId: PROCEDIMENTO.id })

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      serviceId: PROCEDIMENTO.id,
      durationMinutes: 60,
      start: '2027-03-02T09:00:00-03:00',
      end: '2027-03-02T10:00:00-03:00',
    })
    expect(await storedAppointments(repositories)).toEqual([
      expect.objectContaining({
        serviceId: PROCEDIMENTO.id,
        durationMinutes: 60,
      }),
    ])
  })

  it('sem serviceId, cria a consulta de 30 minutos com serviceId nulo', async () => {
    const response = await post()

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      serviceId: null,
      durationMinutes: 30,
      end: '2027-03-02T09:30:00-03:00',
    })
  })

  it('recusa o Procedimento às 11:30 com 422', async () => {
    const response = await post({
      serviceId: PROCEDIMENTO.id,
      start: '2027-03-02T11:30:00-03:00',
    })

    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({
      error: {
        code: 'OUTSIDE_WORKING_HOURS',
        message: 'Fora do horário de atendimento.',
      },
    })
  })

  it.each(MISSING_SERVICES)(
    'responde 404 e não grava quando o serviço %s',
    async (_case, serviceId) => {
      const response = await post({ serviceId })

      expect(response.status).toBe(404)
      expect(await response.json()).toEqual(NOT_FOUND_BODY)
      expect(await storedAppointments(repositories)).toEqual([])
    },
  )

  it('responde 400 apontando serviceId quando ele não é texto', async () => {
    const response = await post({ serviceId: 123 })

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: [{ field: 'serviceId' }],
      },
    })
  })
})

describeWithDatabase('serviços com o Postgres e o seed', () => {
  const SEED_ANA = '22222222-2222-4222-8222-222222222222'
  const SEED_PROCEDURE = '77777777-7777-4777-8777-000000000003'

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

  it('o POST grava o serviço, a duração e o fim no banco', async () => {
    const postgresApp = createApp({
      repositories: createPostgresRepositories(connection.db),
      clock: createFixedClock(new Date('2027-02-26T09:00:00-03:00')),
    })

    const response = await postgresApp.request('/appointments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        professionalId: SEED_ANA,
        start: '2027-03-02T09:00:00-03:00',
        patientName: 'Paciente Teste',
        serviceId: SEED_PROCEDURE,
      }),
    })

    expect(response.status).toBe(201)
    const rows = await testDb.sql`
      SELECT service_id, duration_minutes, end_at FROM appointments
      WHERE patient_name = 'Paciente Teste'`
    expect([...rows]).toEqual([
      {
        service_id: SEED_PROCEDURE,
        duration_minutes: 60,
        end_at: new Date('2027-03-02T10:00:00-03:00'),
      },
    ])
  })
})
