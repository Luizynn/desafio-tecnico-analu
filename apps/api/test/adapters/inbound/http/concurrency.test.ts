/**
 * Dois pedidos simultâneos para o mesmo horário (B5-T1, bônus 1).
 * API-CA-44; API-D-04.
 *
 * São dois apps, cada um com o seu cliente Postgres, para os dois pedidos
 * correrem em sessões diferentes do banco. Nos casos sem barreira, quem recusa
 * o segundo pode ser o domínio ou a constraint, conforme a ordem em que o banco
 * atende. Nos casos com barreira os dois leem a agenda livre antes de qualquer
 * gravação, então só a constraint pode recusar.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createClockFromEnv } from '../../../../src/adapters/outbound/clock'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import {
  SEED_ANA_ID,
  seedDatabase,
} from '../../../../src/adapters/outbound/postgres/seed'
import { AppointmentConflictError } from '../../../../src/application/errors'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'

const REPETITIONS = 20
// Folga para o banco: um deadlock só é detectado depois de `deadlock_timeout`
// (1 s por padrão) em cada repetição.
const TIMEOUT_MS = 90_000

// Terça-feira, sem consulta nem bloqueio da Ana no seed.
const DATE = '2027-03-02'

/** Resposta de cada par: uma consulta criada e uma recusa por horário ocupado. */
const ONE_WINS = {
  responses: [
    { status: 201, error: null },
    {
      status: 409,
      error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
    },
  ],
  activeAppointments: 1,
}

type App = ReturnType<typeof createApp>

const PAIRS: [name: string, first: string, second: string][] = [
  ['no mesmo horário (09:00 e 09:00)', '09:00', '09:00'],
  ['sobrepostos em parte (09:00 e 09:10)', '09:00', '09:10'],
  ['sobrepostos em parte (09:00 e 09:15)', '09:00', '09:15'],
]

describeWithDatabase('dois pedidos simultâneos com Postgres', () => {
  let testDb: TestDatabase
  let connections: DatabaseConnection[] = []

  beforeAll(async () => {
    testDb = await createTestDatabase()
    connections = [createDatabase(testDb.url), createDatabase(testDb.url)]
    await seedDatabase(connections[0]!.db)
    // Abre as duas conexões antes, para o tempo de conectar não pôr um pedido
    // na frente do outro.
    await Promise.all(
      connections.map(({ db }) =>
        createPostgresRepositories(db).professionals.findById(SEED_ANA_ID),
      ),
    )
  }, 30_000)

  afterAll(async () => {
    await Promise.all(connections.map((connection) => connection.close()))
    await testDb?.drop()
  }, 30_000)

  function appFor(repositories: Repositories): App {
    return createApp({
      repositories,
      clock: createClockFromEnv({ API_NOW: '2027-02-26T09:00:00-03:00' }),
    })
  }

  function postgresRepositories(): Repositories[] {
    return connections.map(({ db }) => createPostgresRepositories(db))
  }

  async function book(app: App, time: string, patientName: string) {
    const response = await app.request('/appointments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        professionalId: SEED_ANA_ID,
        start: `${DATE}T${time}:00-03:00`,
        patientName,
      }),
    })
    const body = (await response.json()) as {
      error?: { code: string; message: string }
    }
    return { status: response.status, error: body.error ?? null }
  }

  async function clearDay() {
    await testDb.sql`
      DELETE FROM appointments
      WHERE professional_id = ${SEED_ANA_ID}
        AND start_at >= ${`${DATE}T00:00:00-03:00`}
        AND start_at < ${`${DATE}T23:59:00-03:00`}
    `
  }

  async function activeAppointments(): Promise<number> {
    const [row] = await testDb.sql`
      SELECT count(*)::int AS total FROM appointments
      WHERE professional_id = ${SEED_ANA_ID}
        AND status <> 'cancelled'
        AND start_at >= ${`${DATE}T00:00:00-03:00`}
        AND start_at < ${`${DATE}T23:59:00-03:00`}
    `
    return row!.total as number
  }

  /** Dispara os dois pedidos juntos, um em cada app, com o dia limpo. */
  async function race(apps: App[], first: string, second: string) {
    await clearDay()
    const responses = await Promise.all([
      book(apps[0]!, first, 'Lia Teste'),
      book(apps[1]!, second, 'Rui Alves'),
    ])
    return {
      // Quem ganha não é determinado: a comparação vai em ordem de status.
      responses: responses.sort((a, b) => a.status - b.status),
      activeAppointments: await activeAppointments(),
    }
  }

  describe('disparados juntos (API-CA-44)', () => {
    it.each(PAIRS)(
      `%s: sempre um 201 e um 409, ${REPETITIONS} vezes`,
      async (_name, first, second) => {
        const apps = postgresRepositories().map(appFor)
        const outcomes = []

        for (let repetition = 0; repetition < REPETITIONS; repetition++) {
          // Alterna qual horário sai primeiro.
          const [a, b] =
            repetition % 2 === 0 ? [first, second] : [second, first]
          outcomes.push(await race(apps, a, b))
        }

        expect(outcomes).toEqual(Array(REPETITIONS).fill(ONE_WINS))
      },
      TIMEOUT_MS,
    )
  })

  describe('os dois conferem a agenda antes de qualquer gravação', () => {
    /** Só libera quem chamou quando a segunda chamada também tiver chegado. */
    function barrierForTwo() {
      let arrived = 0
      let release: () => void
      const released = new Promise<void>((resolve) => (release = resolve))
      return () => {
        if (++arrived === 2) release()
        return released
      }
    }

    it.each(PAIRS)(
      `%s: a constraint recusa o segundo com 409, ${REPETITIONS} vezes`,
      async (_name, first, second) => {
        const outcomes = []

        for (let repetition = 0; repetition < REPETITIONS; repetition++) {
          const wait = barrierForTwo()
          // Quantas consultas cada pedido viu e como terminou cada gravação.
          const seen: number[] = []
          const writes: string[] = []

          const apps = postgresRepositories().map((repositories) =>
            appFor({
              ...repositories,
              appointments: {
                ...repositories.appointments,
                async listByProfessional(professionalId, period) {
                  const found =
                    await repositories.appointments.listByProfessional(
                      professionalId,
                      period,
                    )
                  seen.push(found.length)
                  await wait()
                  return found
                },
                async create(appointment) {
                  try {
                    const created =
                      await repositories.appointments.create(appointment)
                    writes.push('gravou')
                    return created
                  } catch (error) {
                    writes.push(
                      error instanceof AppointmentConflictError
                        ? 'conflito'
                        : `outro erro: ${String((error as Error).cause ?? error)}`,
                    )
                    throw error
                  }
                },
              },
            }),
          )

          const [a, b] =
            repetition % 2 === 0 ? [first, second] : [second, first]
          const outcome = await race(apps, a, b)
          outcomes.push({ ...outcome, seen, writes: writes.sort() })
        }

        expect(outcomes).toEqual(
          Array(REPETITIONS).fill({
            ...ONE_WINS,
            seen: [0, 0],
            writes: ['conflito', 'gravou'],
          }),
        )
      },
      TIMEOUT_MS,
    )
  })

  describe('remarcações simultâneas (API-CA-62)', () => {
    const DAY = '2027-03-04'
    const TARGET = `${DAY}T10:00:00-03:00`

    async function clearTargetDay() {
      await testDb.sql`
        DELETE FROM appointments
        WHERE professional_id = ${SEED_ANA_ID}
          AND start_at >= ${`${DAY}T00:00:00-03:00`}
          AND start_at < ${`${DAY}T23:59:00-03:00`}`
    }

    function store(time: string) {
      const start = new Date(`${DAY}T${time}:00-03:00`)
      return postgresRepositories()[0]!.appointments.create({
        professionalId: SEED_ANA_ID,
        patientName: 'Lia Teste',
        start,
        end: new Date(start.getTime() + 30 * 60_000),
        durationMinutes: 30,
        serviceId: null,
        override: null,
      })
    }

    async function send(app: App, path: string, body: object) {
      const response = await app.request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = (await response.json()) as {
        error?: { code: string; message: string }
      }
      return { status: response.status, error: json.error ?? null }
    }

    const move = (app: App, id: string) =>
      send(app, `/appointments/${id}/reschedule`, { start: TARGET })

    const create = (app: App) =>
      send(app, '/appointments', {
        professionalId: SEED_ANA_ID,
        start: TARGET,
        patientName: 'Rui Alves',
      })

    /** Os inícios das consultas ativas do dia, em HH:MM de São Paulo. */
    async function activeTimes(): Promise<string[]> {
      const rows = await testDb.sql<{ time: string }[]>`
        SELECT to_char(start_at AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI') AS time
        FROM appointments
        WHERE professional_id = ${SEED_ANA_ID} AND status <> 'cancelled'
          AND start_at >= ${`${DAY}T00:00:00-03:00`}
          AND start_at < ${`${DAY}T23:59:00-03:00`}
        ORDER BY start_at`
      return rows.map((row) => row.time)
    }

    const TAKEN = {
      status: 409,
      error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
    }

    /** Faz os dois pedidos conferirem a agenda antes de qualquer gravação. */
    function appsWithBarrier(): App[] {
      let arrived = 0
      let release: () => void
      const released = new Promise<void>((resolve) => (release = resolve))
      return postgresRepositories().map((repositories) =>
        appFor({
          ...repositories,
          appointments: {
            ...repositories.appointments,
            async listByProfessional(professionalId, period) {
              const found = await repositories.appointments.listByProfessional(
                professionalId,
                period,
              )
              if (++arrived === 2) release()
              // O prazo evita travar a suíte se um dos pedidos nem chegar aqui.
              await Promise.race([released, Bun.sleep(2_000)])
              return found
            },
          },
        }),
      )
    }

    const MODES: [string, () => App[]][] = [
      ['disparados juntos', () => postgresRepositories().map(appFor)],
      ['os dois conferem antes de gravar', appsWithBarrier],
    ]

    it.each(MODES)(
      `duas remarcações para o mesmo horário, %s: sempre um 200 e um 409, ${REPETITIONS} vezes`,
      async (_mode, appsFor) => {
        for (let repetition = 0; repetition < REPETITIONS; repetition++) {
          await clearTargetDay()
          const first = await store('08:00')
          const second = await store('09:00')
          const [a, b] = appsFor()

          const [one, two] = await Promise.all([
            move(a!, first.id),
            move(b!, second.id),
          ])

          expect([one, two].sort((x, y) => x.status - y.status)).toEqual([
            { status: 200, error: null },
            TAKEN,
          ])
          // A perdedora continua no horário de antes.
          expect(await activeTimes()).toEqual(
            one.status === 200 ? ['09:00', '10:00'] : ['08:00', '10:00'],
          )
        }
      },
      TIMEOUT_MS,
    )

    it.each(MODES)(
      `remarcação contra marcação no mesmo horário, %s: sempre um vencedor, ${REPETITIONS} vezes`,
      async (_mode, appsFor) => {
        for (let repetition = 0; repetition < REPETITIONS; repetition++) {
          await clearTargetDay()
          const existing = await store('08:00')
          const [a, b] = appsFor()

          const [moved, created] = await Promise.all([
            move(a!, existing.id),
            create(b!),
          ])

          if (moved.status === 200) {
            expect(created).toEqual(TAKEN)
            expect(await activeTimes()).toEqual(['10:00'])
          } else {
            expect(moved).toEqual(TAKEN)
            expect(created).toEqual({ status: 201, error: null })
            expect(await activeTimes()).toEqual(['08:00', '10:00'])
          }
        }
      },
      TIMEOUT_MS,
    )
  })

  describe('desfazer ao mesmo tempo que uma marcação (API-CA-59)', () => {
    async function cancelledAt0900(app: App) {
      await clearDay()
      const start = new Date(`${DATE}T09:00:00-03:00`)
      const { appointments } = postgresRepositories()[0]!
      const { id } = await appointments.create({
        professionalId: SEED_ANA_ID,
        patientName: 'Lia Teste',
        start,
        end: new Date(start.getTime() + 30 * 60_000),
        durationMinutes: 30,
        serviceId: null,
        override: null,
      })
      const response = await app.request(`/appointments/${id}`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: 'Paciente pediu para desmarcar' }),
      })
      expect(response.status).toBe(200)
      return id
    }

    async function undo(app: App, id: string) {
      const response = await app.request(
        `/appointments/${id}/undo-cancellation`,
        { method: 'POST' },
      )
      const body = (await response.json()) as {
        error?: { code: string; message: string }
      }
      return { status: response.status, error: body.error ?? null }
    }

    it(
      `sempre um vencedor e um SLOT_TAKEN, ${REPETITIONS} vezes`,
      async () => {
        for (let repetition = 0; repetition < REPETITIONS; repetition++) {
          const [a, b] = postgresRepositories().map(appFor)
          const id = await cancelledAt0900(a!)

          const [undone, booked] = await Promise.all([
            undo(a!, id),
            book(b!, '09:00', 'Rui Alves'),
          ])

          const taken = {
            status: 409,
            error: { code: 'SLOT_TAKEN', message: 'Horário já ocupado.' },
          }
          if (undone.status === 200) expect(booked).toEqual(taken)
          else {
            expect(undone).toEqual(taken)
            expect(booked).toEqual({ status: 201, error: null })
          }
          expect(await activeAppointments()).toBe(1)
        }
      },
      TIMEOUT_MS,
    )
  })
})
