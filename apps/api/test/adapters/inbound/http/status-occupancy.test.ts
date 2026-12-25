/**
 * Status novos no GET de disponibilidade e no POST (I2-T1). API-CA-52 e
 * API-D-24: só `cancelled` libera o horário.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import {
  SEED_ANA_ID,
  seedDatabase,
} from '../../../../src/adapters/outbound/postgres/seed'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_ID,
  storeAppointment,
  testRepositories,
} from '../../../support/application'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import { NOW } from '../../../support/fixtures'

const OCCUPYING = ['confirmed', 'completed', 'no_show'] as const

async function slotTimes(
  repositories: Repositories,
  now: string,
  professionalId: string,
) {
  const app = createApp({
    repositories,
    clock: createFixedClock(new Date(now)),
  })
  const response = await app.request(
    `/professionals/${professionalId}/availability?from=2027-03-02&to=2027-03-02`,
  )
  expect(response.status).toBe(200)
  const body = (await response.json()) as {
    days: { slots: { time: string }[] }[]
  }
  return body.days[0]!.slots.map((slot) => slot.time)
}

describe('GET de disponibilidade com os status novos (API-CA-52)', () => {
  it.each(OCCUPYING)(
    'não oferece o horário de uma consulta %s',
    async (status) => {
      const repositories = testRepositories()
      await storeAppointment(repositories, '2027-03-02', '09:00')
      // O status é trocado na leitura para este teste não depender da mudança
      // de status, que é de outra tarefa.
      const { listByProfessional } = repositories.appointments
      const times = await slotTimes(
        {
          ...repositories,
          appointments: {
            ...repositories.appointments,
            listByProfessional: async (professionalId, period) =>
              (await listByProfessional(professionalId, period)).map(
                (appointment) => ({ ...appointment, status }),
              ),
          },
        },
        NOW,
        ANA_ID,
      )

      expect(times).not.toContain('09:00')
      expect(times).toContain('09:30')
    },
  )
})

describeWithDatabase('status novos no GET e no POST com Postgres', () => {
  const SEED_NOW = '2027-02-26T09:00:00-03:00'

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

  it.each(OCCUPYING)(
    'consulta %s some do GET e o POST no horário dá 409 SLOT_TAKEN',
    async (status) => {
      await testDb.sql`
        DELETE FROM appointments
        WHERE start_at >= '2027-03-02T00:00:00-03:00'
          AND start_at < '2027-03-03T00:00:00-03:00'`
      await testDb.sql`
        INSERT INTO appointments
          (professional_id, patient_name, start_at, end_at, duration_minutes,
           status)
        VALUES
          (${SEED_ANA_ID}, 'Lia Teste', '2027-03-02T09:00:00-03:00',
           '2027-03-02T09:30:00-03:00', 30, ${status})`
      const repositories = createPostgresRepositories(connection.db)

      expect(
        await slotTimes(repositories, SEED_NOW, SEED_ANA_ID),
      ).not.toContain('09:00')
      const response = await createApp({
        repositories,
        clock: createFixedClock(new Date(SEED_NOW)),
      }).request('/appointments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          professionalId: SEED_ANA_ID,
          start: '2027-03-02T09:00:00-03:00',
          patientName: 'Rui Alves',
        }),
      })
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({
        error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
      })
    },
  )
})
