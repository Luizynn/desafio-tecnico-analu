/**
 * Leituras da agenda (I1-T3). API-CA-53 e 54; API-D-12, 14 e 29.
 *
 * CONTRATO para o engenheiro (I1-T4)
 *
 *   - `createApp` registra as duas rotas; os parâmetros não mudam.
 *   - GET /clinics/:clinicId -> 200 com exatamente
 *       { id, name, timeZone, now, minNoticeMinutes, horizonDays,
 *         professionals: [{ id, name, specialty, durationMinutes }],
 *         services: [{ id, name, durationMinutes }] }
 *     `now` é o instante do `clock` com o offset da clínica, sem
 *     milissegundos. Sem `clinicId` nos itens e sem os bloqueios.
 *   - GET /clinics/:clinicId/appointments?from&to -> 200 com
 *       { appointments: [<consulta no formato do POST e do DELETE>] }
 *     Entram as que começam entre a 00:00 de `from` e a 00:00 do dia seguinte
 *     a `to` (exclusive), no fuso da clínica.
 *   - Clínica inexistente ou id mal formado, nas duas rotas: 404
 *     `CLINIC_NOT_FOUND`, "Clínica não encontrada.".
 *   - `from` e `to`: os mesmos erros e campos do GET de disponibilidade
 *     (`validatePeriod`), 400 `VALIDATION_ERROR`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '../../../../src/adapters/inbound/http/app'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import { createMemoryRepositories } from '../../../../src/adapters/outbound/memory'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import { seedDatabase } from '../../../../src/adapters/outbound/postgres/seed'
import type { Repositories } from '../../../../src/application/ports/repositories'
import {
  ANA_ID,
  BRUNO_ID,
  UNKNOWN_ID,
  storeAppointment,
  testRepositories,
} from '../../../support/application'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import {
  CONSULTA,
  MANAUS,
  NOW,
  PROCEDIMENTO,
  RETORNO,
  ana,
  clinicIn,
  testClinic,
} from '../../../support/fixtures'

const CLINIC_ID = testClinic().id

interface ListBody {
  appointments: {
    id: string
    start: string
    status: string
    [field: string]: unknown
  }[]
}

interface ErrorBody {
  error: {
    code: string
    message: string
    details?: { field: string; message: string }[]
  }
}

function appFor(repositories: Repositories, now = NOW) {
  return createApp({ repositories, clock: createFixedClock(new Date(now)) })
}

async function okBody<T>(response: Response): Promise<T> {
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('application/json')
  return (await response.json()) as T
}

async function errorOf(response: Response, status: number) {
  expect(response.status).toBe(status)
  return ((await response.json()) as ErrorBody).error
}

let repositories: Repositories

beforeEach(() => {
  repositories = testRepositories()
})

const get = (path: string, now = NOW) => appFor(repositories, now).request(path)

const getAppointments = (query: string, clinicId = CLINIC_ID) =>
  get(`/clinics/${clinicId}/appointments?${query}`)

const listStarts = async (query: string) =>
  (await okBody<ListBody>(await getAppointments(query))).appointments.map(
    (appointment) => appointment.start,
  )

const WEEK = 'from=2027-03-01&to=2027-03-07'

describe('GET /clinics/:clinicId (API-CA-53)', () => {
  it('devolve a clínica, o relógio, os profissionais e os serviços por nome', async () => {
    const response = await get(`/clinics/${CLINIC_ID}`)

    expect(await okBody<unknown>(response)).toEqual({
      id: CLINIC_ID,
      name: 'Clínica de teste',
      timeZone: 'America/Sao_Paulo',
      now: '2027-03-01T07:00:00-03:00',
      minNoticeMinutes: 120,
      horizonDays: 60,
      professionals: [
        {
          id: ANA_ID,
          name: 'Ana (teste)',
          specialty: 'Clínica geral (teste)',
          durationMinutes: 30,
        },
        {
          id: BRUNO_ID,
          name: 'Bruno (teste)',
          specialty: 'Dermatologia (teste)',
          durationMinutes: 45,
        },
      ],
      services: [CONSULTA, PROCEDIMENTO, RETORNO].map(
        ({ id, name, durationMinutes }) => ({ id, name, durationMinutes }),
      ),
    })
  })

  it('escreve o relógio no offset do fuso da clínica', async () => {
    const clinic = clinicIn(MANAUS)
    repositories = createMemoryRepositories({
      clinics: [clinic],
      professionals: [],
    })

    const response = await get(`/clinics/${clinic.id}`, '2027-03-01T02:30:00Z')

    expect(await okBody<unknown>(response)).toMatchObject({
      timeZone: MANAUS,
      now: '2027-02-28T22:30:00-04:00',
      professionals: [],
      services: [],
    })
  })
})

describe('clínica que não existe (API-CA-53)', () => {
  it.each([
    ['a clínica', 'um UUID que não existe', `/clinics/${UNKNOWN_ID}`],
    ['a clínica', 'o id abc', '/clinics/abc'],
    [
      'as consultas',
      'um UUID que não existe',
      `/clinics/${UNKNOWN_ID}/appointments?${WEEK}`,
    ],
    ['as consultas', 'o id abc', `/clinics/abc/appointments?${WEEK}`],
  ])('ler %s com %s dá 404 CLINIC_NOT_FOUND', async (_what, _case, path) => {
    const error = await errorOf(await get(path), 404)

    expect(error).toEqual({
      code: 'CLINIC_NOT_FOUND',
      message: 'Clínica não encontrada.',
    })
  })
})

describe('GET das consultas de um período (API-CA-54)', () => {
  it('devolve as consultas de todos os profissionais, por início, no formato da consulta', async () => {
    const later = await storeAppointment(repositories, '2027-03-02', '10:00')
    const earlier = await storeAppointment(
      repositories,
      '2027-03-02',
      '09:00',
      {
        professionalId: BRUNO_ID,
        minutes: 45,
        patientName: 'Rui Alves',
      },
    )

    const body = await okBody<unknown>(await getAppointments(WEEK))

    const common = {
      serviceId: null,
      status: 'scheduled',
      cancelledAt: null,
      cancellationReason: null,
      override: null,
    }
    expect(body).toEqual({
      appointments: [
        {
          ...common,
          id: earlier.id,
          professionalId: BRUNO_ID,
          patientName: 'Rui Alves',
          start: '2027-03-02T09:00:00-03:00',
          end: '2027-03-02T09:45:00-03:00',
          durationMinutes: 45,
        },
        {
          ...common,
          id: later.id,
          professionalId: ANA_ID,
          patientName: 'Paula Reis',
          start: '2027-03-02T10:00:00-03:00',
          end: '2027-03-02T10:30:00-03:00',
          durationMinutes: 30,
        },
      ],
    })
  })

  it('inclui o primeiro e o último dia pelo calendário da clínica', async () => {
    for (const [date, time] of [
      ['2027-02-28', '23:30'],
      ['2027-03-01', '00:00'],
      ['2027-03-07', '23:30'],
      ['2027-03-08', '00:00'],
    ] as const)
      await storeAppointment(repositories, date, time)

    expect(await listStarts(WEEK)).toEqual([
      '2027-03-01T00:00:00-03:00',
      '2027-03-07T23:30:00-03:00',
    ])
  })

  it('usa a meia-noite do fuso de cada clínica', async () => {
    const clinic = clinicIn(MANAUS)
    repositories = createMemoryRepositories({
      clinics: [clinic],
      professionals: [{ ...ana(), clinicId: clinic.id }],
    })
    // 23:30 de Manaus é 00:30 do dia 8 em São Paulo e 03:30 do dia 8 em UTC.
    for (const start of [
      '2027-03-07T23:30:00-04:00',
      '2027-03-08T00:00:00-04:00',
    ])
      await repositories.appointments.create({
        professionalId: ANA_ID,
        patientName: 'Paula Reis',
        start: new Date(start),
        end: new Date(new Date(start).getTime() + 30 * 60_000),
        durationMinutes: 30,
        serviceId: null,
        override: null,
      })

    const response = await getAppointments(WEEK, clinic.id)

    const body = await okBody<ListBody>(response)
    expect(body.appointments.map(({ start }) => start)).toEqual([
      '2027-03-07T23:30:00-04:00',
    ])
  })

  it('aceita um período de um dia só', async () => {
    await storeAppointment(repositories, '2027-03-02', '09:00')
    await storeAppointment(repositories, '2027-03-03', '09:00')

    expect(await listStarts('from=2027-03-02&to=2027-03-02')).toEqual([
      '2027-03-02T09:00:00-03:00',
    ])
  })

  it('aceita um período de 31 dias', async () => {
    await storeAppointment(repositories, '2027-03-31', '09:00')

    expect(await listStarts('from=2027-03-01&to=2027-03-31')).toEqual([
      '2027-03-31T09:00:00-03:00',
    ])
  })

  it('devolve lista vazia num período sem consultas', async () => {
    const body = await okBody<unknown>(await getAppointments(WEEK))

    expect(body).toEqual({ appointments: [] })
  })

  it.each([
    ['sem from', 'to=2027-03-07', ['from']],
    ['sem to', 'from=2027-03-01', ['to']],
    ['sem from e sem to', '', ['from', 'to']],
    ['com from que não existe', 'from=2027-02-30&to=2027-03-07', ['from']],
    ['com to que não existe', 'from=2027-02-01&to=2027-02-30', ['to']],
    ['com from em dd/mm/aaaa', 'from=01/03/2027&to=2027-03-07', ['from']],
    ['com from depois de to', 'from=2027-03-07&to=2027-03-01', ['from']],
    ['com 32 dias', 'from=2027-03-01&to=2027-04-01', ['to']],
  ])('%s dá 400 apontando o campo', async (_case, query, fields) => {
    const error = await errorOf(await getAppointments(query), 400)

    expect(error.code).toBe('VALIDATION_ERROR')
    expect(error.message).toBe('Dados inválidos.')
    expect(
      [...new Set(error.details?.map((detail) => detail.field))].sort(),
    ).toEqual(fields)
  })
})

describeWithDatabase('leituras da agenda com o Postgres e o seed', () => {
  // Os ids fixos da API-D-19.
  const SEED_CLINIC = '11111111-1111-4111-8111-111111111111'
  const SEED_ANA = '22222222-2222-4222-8222-222222222222'
  const SEED_BRUNO = '33333333-3333-4333-8333-333333333333'
  const SEED_NOW = '2027-02-26T09:00:00-03:00'

  let testDb: TestDatabase
  let connection: DatabaseConnection

  beforeAll(async () => {
    testDb = await createTestDatabase()
    connection = createDatabase(testDb.url)
  }, 30_000)

  // Volta ao seed: alguns casos gravam consultas a mais.
  beforeEach(async () => {
    await testDb.sql`DELETE FROM appointments`
    await seedDatabase(connection.db)
  })

  afterAll(async () => {
    await connection?.close()
    await testDb?.drop()
  }, 30_000)

  const seedGet = (path: string) =>
    appFor(createPostgresRepositories(connection.db), SEED_NOW).request(path)

  const seedWeek = async (clinicId = SEED_CLINIC) =>
    okBody<ListBody>(await seedGet(`/clinics/${clinicId}/appointments?${WEEK}`))

  const service = (n: number, name: string, durationMinutes: number) => ({
    id: `77777777-7777-4777-8777-00000000000${n}`,
    name,
    durationMinutes,
  })

  it('devolve a Clínica Exemplo como na API-CA-53', async () => {
    const response = await seedGet(`/clinics/${SEED_CLINIC}`)

    expect(await okBody<unknown>(response)).toEqual({
      id: SEED_CLINIC,
      name: 'Clínica Exemplo',
      timeZone: 'America/Sao_Paulo',
      now: SEED_NOW,
      minNoticeMinutes: 120,
      horizonDays: 90,
      professionals: [
        {
          id: SEED_ANA,
          name: 'Dra. Ana Exemplo',
          specialty: 'Clínica geral',
          durationMinutes: 30,
        },
        {
          id: SEED_BRUNO,
          name: 'Dr. Bruno Fictício',
          specialty: 'Dermatologia',
          durationMinutes: 45,
        },
      ],
      services: [
        service(1, 'Consulta', 30),
        service(3, 'Procedimento', 60),
        service(2, 'Retorno', 15),
      ],
    })
  })

  it('devolve a semana do seed com a Paula Reis e o Marcos Exemplo', async () => {
    const appointment = (n: number) => ({
      id: `66666666-6666-4666-8666-00000000000${n}`,
      professionalId: SEED_ANA,
      durationMinutes: 30,
      serviceId: null,
      override: null,
    })

    expect(await seedWeek()).toEqual({
      appointments: [
        {
          ...appointment(1),
          patientName: 'Paula Reis',
          start: '2027-03-01T09:00:00-03:00',
          end: '2027-03-01T09:30:00-03:00',
          status: 'scheduled',
          cancelledAt: null,
          cancellationReason: null,
        },
        {
          ...appointment(2),
          patientName: 'Marcos Exemplo',
          start: '2027-03-01T10:00:00-03:00',
          end: '2027-03-01T10:30:00-03:00',
          status: 'cancelled',
          cancelledAt: '2027-02-25T16:00:00-03:00',
          cancellationReason: 'Paciente pediu para remarcar (exemplo fictício)',
        },
      ],
    })
  })

  async function storeAt(start: string, professionalId = SEED_ANA) {
    const { id } = await createPostgresRepositories(
      connection.db,
    ).appointments.create({
      professionalId,
      patientName: 'Lia Teste',
      start: new Date(start),
      end: new Date(new Date(start).getTime() + 30 * 60_000),
      durationMinutes: 30,
      serviceId: null,
      override: null,
    })
    return id
  }

  it('inclui as 23:30 do último dia e deixa de fora a 00:00 do seguinte', async () => {
    const inside = await storeAt('2027-03-07T23:30:00-03:00')
    const outside = await storeAt('2027-03-08T00:00:00-03:00', SEED_BRUNO)

    const ids = (await seedWeek()).appointments.map(({ id }) => id)

    expect(ids).toContain(inside)
    expect(ids).not.toContain(outside)
  })

  it('não traz consulta de profissional de outra clínica', async () => {
    const otherClinic = '99999999-0000-4000-8000-000000000001'
    const otherProfessional = '99999999-0000-4000-8000-000000000002'
    await testDb.sql`
      INSERT INTO clinics (id, name, time_zone, min_notice_minutes, horizon_days)
      VALUES (${otherClinic}, 'Outra Clínica Teste', 'America/Sao_Paulo', 60, 30)
      ON CONFLICT (id) DO NOTHING`
    await testDb.sql`
      INSERT INTO professionals
        (id, clinic_id, name, specialty, appointment_duration_minutes)
      VALUES
        (${otherProfessional}, ${otherClinic}, 'Caio Teste', 'Teste', 30)
      ON CONFLICT (id) DO NOTHING`
    const theirs = await storeAt('2027-03-02T09:00:00-03:00', otherProfessional)

    const ids = (await seedWeek()).appointments.map(({ id }) => id)

    expect(ids).toHaveLength(2)
    expect(ids).not.toContain(theirs)
  })

  it('não escreve nada no banco ao ler', async () => {
    // `xmin` muda em qualquer UPDATE, mesmo que grave os mesmos valores.
    const snapshot = async () => {
      const tables = [
        'clinics',
        'professionals',
        'services',
        'working_hours',
        'blocks',
        'appointments',
      ]
      const rows: unknown[] = []
      for (const table of tables)
        rows.push([
          ...(await testDb.sql.unsafe(
            `SELECT xmin::text, * FROM ${table} ORDER BY id`,
          )),
        ])
      return rows
    }
    const before = await snapshot()

    await okBody(await seedGet(`/clinics/${SEED_CLINIC}`))
    await seedWeek()

    expect(await snapshot()).toEqual(before)
  })
})
