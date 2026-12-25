/**
 * Seed de demonstração em volta de hoje (I6-T1). API-CA-64; API-D-31.
 *
 * CONTRATO (para a I6-T2)
 *
 *   src/adapters/outbound/postgres/demo-seed.ts
 *     generateDemoAppointments({ now: Date, seed: number }): DemoAppointment[]
 *       Pura: sem banco nem relógio. Mesmos parâmetros dão a mesma lista, com
 *       os mesmos ids (UUID). Só as consultas de demonstração, sem as duas do
 *       seed fixo.
 *     seedDemoDatabase(db: Database, { now: Date }): Promise<void>
 *       Roda o seed fixo e grava a demonstração com uma semente constante. Não
 *       fecha a conexão. Rodar de novo apaga e recria.
 *   scripts/seed-demo.ts
 *       Lê DATABASE_URL (requireDatabaseUrl) e API_NOW (createClockFromEnv),
 *       avisa que apaga as consultas da Ana e do Bruno e sai com 1 se falhar.
 *   package.json: "db:seed:demo" no da API e no da raiz; db:seed não muda.
 *
 * "Hoje" é a data do relógio no fuso da clínica, e a semana vai de segunda a
 * domingo, como no front. Passado é início <= now (D-04 do front).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { join } from 'node:path'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import {
  generateDemoAppointments,
  seedDemoDatabase,
  type DemoAppointment,
} from '../../../../src/adapters/outbound/postgres/demo-seed'
import { seedDatabase } from '../../../../src/adapters/outbound/postgres/seed'
import { toWallClock } from '../../../../src/domain/clinic-time'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import { TIME_ZONE } from '../../../support/fixtures'

const ANA_ID = '22222222-2222-4222-8222-222222222222'
const BRUNO_ID = '33333333-3333-4333-8333-333333333333'
const PAULA_ID = '66666666-6666-4666-8666-000000000001'
const MARCOS_ID = '66666666-6666-4666-8666-000000000002'

/** Relógio de API-CA-64: sexta, 18/12/2026, 14:00 em São Paulo. */
const DEMO_NOW = '2026-12-18T14:00:00-03:00'
const SEED = 7

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Semana anterior, atual e seguinte a 18/12/2026, de segunda a domingo. */
const WEEKS: [string, string][] = [
  ['2026-12-07', '2026-12-13'],
  ['2026-12-14', '2026-12-20'],
  ['2026-12-21', '2026-12-27'],
]

// Expediente, duração e bloqueios do seed fixo (API-D-19).
const PROFESSIONALS: Record<
  string,
  { days: number[]; hours: [string, string][]; minutes: number }
> = {
  [ANA_ID]: {
    days: [1, 2, 3, 4, 5],
    hours: [
      ['08:00', '12:00'],
      ['14:00', '18:00'],
    ],
    minutes: 30,
  },
  [BRUNO_ID]: {
    days: [2, 3, 4, 5, 6],
    hours: [['09:00', '15:00']],
    minutes: 45,
  },
}

/** [profissional ou null (clínica), de, até, início, fim]. */
const BLOCKS: [string | null, string, string, string, string][] = [
  [null, '2027-02-08', '2027-02-10', '00:00', '24:00'],
  [null, '2027-03-10', '2027-03-10', '14:00', '16:00'],
  [null, '2027-03-26', '2027-03-26', '00:00', '24:00'],
  [null, '2027-04-21', '2027-04-21', '00:00', '24:00'],
  [ANA_ID, '2027-03-03', '2027-03-03', '00:00', '24:00'],
  [ANA_ID, '2027-03-04', '2027-03-04', '14:00', '16:00'],
  [BRUNO_ID, '2027-03-15', '2027-03-19', '00:00', '24:00'],
]

const wall = (instant: Date) => toWallClock(instant, TIME_ZONE)

/** O que há de errado com o lugar da consulta na agenda; vazio se nada. */
function placementProblem(appointment: DemoAppointment): string[] {
  const professional = PROFESSIONALS[appointment.professionalId]
  if (!professional) return ['profissional fora do seed']
  const { date, time } = wall(appointment.start)
  const end = wall(appointment.end)
  const problems: string[] = []

  const minutes =
    (appointment.end.getTime() - appointment.start.getTime()) / 60_000
  if (
    appointment.durationMinutes !== professional.minutes ||
    minutes !== professional.minutes
  )
    problems.push('duração diferente da do profissional')
  if (!professional.days.includes(new Date(`${date}T12:00:00Z`).getUTCDay()))
    problems.push('dia sem expediente')
  if (
    end.date !== date ||
    !professional.hours.some(([from, to]) => time >= from && end.time <= to)
  )
    problems.push('fora do expediente')
  if (
    BLOCKS.some(
      ([id, from, to, blockStart, blockEnd]) =>
        (id === null || id === appointment.professionalId) &&
        date >= from &&
        date <= to &&
        time < blockEnd &&
        end.time > blockStart,
    )
  )
    problems.push('dentro de um bloqueio')

  return problems.map((problem) => `${date} ${time}: ${problem}`)
}

function overlaps(appointments: DemoAppointment[]): string[] {
  return appointments.flatMap((a, index) =>
    appointments
      .slice(index + 1)
      .filter(
        (b) =>
          a.professionalId === b.professionalId &&
          a.start < b.end &&
          b.start < a.end,
      )
      .map(() => `${a.professionalId} ${a.start.toISOString()}`),
  )
}

const statuses = (appointments: DemoAppointment[]) =>
  [...new Set(appointments.map((a) => a.status))].sort()

/** Os critérios que valem para qualquer data. */
function expectCoherentAgenda(appointments: DemoAppointment[], now: Date) {
  expect(appointments.flatMap(placementProblem)).toEqual([])
  expect(overlaps(appointments)).toEqual([])

  const past = appointments.filter((a) => a.start <= now)
  const future = appointments.filter((a) => a.start > now)
  expect(statuses(past)).toEqual([
    'cancelled',
    'completed',
    'confirmed',
    'no_show',
    'scheduled',
  ])
  // O que não aconteceu não foi realizado nem teve falta (D-10 do front).
  expect(statuses(future)).toEqual(['cancelled', 'confirmed', 'scheduled'])

  for (const appointment of appointments) {
    const cancelled = appointment.status === 'cancelled'
    expect(appointment.cancelledAt !== null).toBe(cancelled)
    expect(appointment.cancellationReason !== null).toBe(cancelled)
    if (cancelled)
      expect(appointment.cancellationReason!.trim().length).toBeGreaterThan(2)
    expect(appointment.patientName.trim()).not.toBe('')
  }
}

function expectThreeWeeks(appointments: DemoAppointment[]) {
  const dates = appointments.map((a) => wall(a.start).date)
  expect(dates.filter((d) => d < WEEKS[0]![0] || d > WEEKS[2]![1])).toEqual([])
  for (const [from, to] of WEEKS)
    for (const id of [ANA_ID, BRUNO_ID])
      expect(
        appointments.some((a) => {
          const { date } = wall(a.start)
          return a.professionalId === id && date >= from && date <= to
        }),
      ).toBe(true)
}

describe('geração da demonstração (API-CA-64)', () => {
  const generate = (now = DEMO_NOW, seed = SEED) =>
    generateDemoAppointments({ now: new Date(now), seed })

  it('gera consultas da Ana e do Bruno nas três semanas em volta de hoje', () => {
    expectThreeWeeks(generate())
  })

  it('usa a data da clínica, não a do UTC nem a do processo', () => {
    // Domingo 22:00 em São Paulo; já é segunda, 21/12, no UTC e em Tóquio.
    expectThreeWeeks(generate('2026-12-20T22:00:00-03:00'))
  })

  it.each([
    ['na data do critério', DEMO_NOW],
    ['numa segunda antes do expediente', '2026-12-14T06:00:00-03:00'],
    ['numa semana com bloqueios', '2027-03-10T14:00:00-03:00'],
    ['na semana do Carnaval', '2027-02-10T10:00:00-03:00'],
  ])(
    'respeita expediente, bloqueios, sobreposição e status %s',
    (_case, now) => {
      expectCoherentAgenda(generate(now), new Date(now))
    },
  )

  it('não ocupa o horário da consulta marcada do seed fixo', () => {
    const start = new Date('2027-03-01T09:00:00-03:00')
    const end = new Date('2027-03-01T09:30:00-03:00')

    // Várias sementes, para não passar por sorte.
    for (let seed = 0; seed < 20; seed++)
      expect(
        generate('2027-03-01T07:00:00-03:00', seed).filter(
          (a) => a.professionalId === ANA_ID && a.start < end && start < a.end,
        ),
      ).toEqual([])
  })

  it('dá a mesma lista, com os mesmos ids, para os mesmos parâmetros', () => {
    const first = generate()

    expect(generate()).toEqual(first)
    expect(first.every((a) => UUID.test(a.id))).toBe(true)
    expect(new Set(first.map((a) => a.id)).size).toBe(first.length)
  })

  it('outra semente dá outra agenda', () => {
    expect(generate(DEMO_NOW, SEED + 1)).not.toEqual(generate())
  })
})

describeWithDatabase('seed de demonstração no Postgres (API-CA-64)', () => {
  let testDb: TestDatabase
  let connection: DatabaseConnection

  beforeAll(async () => {
    testDb = await createTestDatabase()
    connection = createDatabase(testDb.url)
  }, 30_000)

  afterAll(async () => {
    await connection?.close()
    await testDb?.drop()
  }, 30_000)

  beforeEach(async () => {
    await testDb.sql`
      TRUNCATE appointments, blocks, working_hours, professionals, clinics
      CASCADE`
  })

  const demo = () =>
    seedDemoDatabase(connection.db, { now: new Date(DEMO_NOW) })

  async function table(name: string) {
    return [
      ...(await testDb.sql`SELECT * FROM ${testDb.sql(name)} ORDER BY id`),
    ]
  }

  async function fixedTables() {
    return {
      clinics: await table('clinics'),
      professionals: await table('professionals'),
      services: await table('services'),
      workingHours: await table('working_hours'),
      blocks: await table('blocks'),
    }
  }

  const isFixed = ({ id }: { id?: unknown }) =>
    id === PAULA_ID || id === MARCOS_ID

  async function demoRows() {
    return (await table('appointments')).filter((row) => !isFixed(row))
  }

  const asAppointment = (row: Record<string, unknown>) =>
    ({
      id: row.id,
      professionalId: row.professional_id,
      patientName: row.patient_name,
      start: new Date(row.start_at as string),
      end: new Date(row.end_at as string),
      durationMinutes: row.duration_minutes,
      serviceId: row.service_id,
      status: row.status,
      cancelledAt: row.cancelled_at,
      cancellationReason: row.cancellation_reason,
    }) as DemoAppointment

  it('grava os dados do seed fixo como o db:seed', async () => {
    await seedDatabase(connection.db)
    const tables = await fixedTables()
    const appointments = await table('appointments')

    await demo()

    expect(await fixedTables()).toEqual(tables)
    expect((await table('appointments')).filter(isFixed)).toEqual(appointments)
  })

  it('grava a agenda das três semanas, coerente e sem status anterior', async () => {
    await demo()

    const rows = await demoRows()
    const appointments = rows.map(asAppointment)

    expectThreeWeeks(appointments)
    expectCoherentAgenda(appointments, new Date(DEMO_NOW))
    expect(rows.filter((row) => row.status_before_cancel !== null)).toEqual([])
  })

  it('não grava consulta de demonstração em feriado nacional', async () => {
    await seedDemoDatabase(connection.db, {
      now: new Date('2026-12-21T10:00:00-03:00'),
    })

    const rows = await demoRows()

    expect(rows.length).toBeGreaterThan(0)
    expect(onHolidays(rows.map(asAppointment))).toEqual([])
  })

  it('duas rodadas dão exatamente as mesmas linhas', async () => {
    await demo()
    const first = await table('appointments')

    await demo()

    expect(await table('appointments')).toEqual(first)
  })

  it('rodar de novo apaga a consulta marcada à mão', async () => {
    await demo()
    await testDb.sql`
      INSERT INTO appointments
        (professional_id, patient_name, start_at, end_at, duration_minutes)
      VALUES
        (${ANA_ID}, 'Paciente Teste', '2027-06-01T09:00:00-03:00',
         '2027-06-01T09:30:00-03:00', 30)`

    await demo()

    const manual = (await table('appointments')).filter(
      (row) => row.patient_name === 'Paciente Teste',
    )
    expect(manual).toEqual([])
  })

  it('o db:seed depois apaga as consultas de demonstração', async () => {
    await demo()

    await seedDatabase(connection.db)

    expect((await table('appointments')).map((row) => row.id)).toEqual([
      PAULA_ID,
      MARCOS_ID,
    ])
  })
})

/**
 * Feriados nacionais, como em `apps/web/lib/holidays.ts` (D-59): os de data
 * fixa e a Sexta-feira Santa. Carnaval e Corpus Christi não entram.
 */
const HOLIDAYS = new Set(
  [
    ['2026', '04-03'],
    ['2027', '03-26'],
    ['2028', '04-14'],
  ].flatMap(([year, goodFriday]) =>
    [
      '01-01',
      goodFriday!,
      '04-21',
      '05-01',
      '09-07',
      '10-12',
      '11-02',
      '11-15',
      '11-20',
      '12-25',
    ].map((day) => `${year}-${day}`),
  ),
)

const onHolidays = (appointments: DemoAppointment[]) =>
  appointments
    .map((appointment) => wall(appointment.start).date)
    .filter((date) => HOLIDAYS.has(date))

describe('demonstração sem consulta em feriado nacional (D-59)', () => {
  const generate = (now: string, seed = SEED) =>
    generateDemoAppointments({ now: new Date(now), seed })

  it('em dezembro de 2026, nada no Natal nem em 1º de janeiro', () => {
    // Semanas de 14/12/2026 a 03/01/2027.
    const appointments = generate('2026-12-21T10:00:00-03:00')

    expect(onHolidays(appointments)).toEqual([])
    // As vésperas continuam com consultas.
    const dates = new Set(appointments.map((a) => wall(a.start).date))
    expect(dates.has('2026-12-24')).toBe(true)
    expect(dates.has('2026-12-31')).toBe(true)
  })

  it('nenhum feriado de 2026 a 2028, com a Sexta-feira Santa', () => {
    const found: string[] = []
    // De três em três semanas, as janelas cobrem os três anos sem buraco.
    for (
      let time = Date.parse('2026-01-12T12:00:00-03:00');
      time <= Date.parse('2028-12-18T12:00:00-03:00');
      time += 21 * 24 * 60 * 60 * 1000
    )
      found.push(...onHolidays(generate(new Date(time).toISOString())))

    expect(found).toEqual([])
  })

  it('ponto facultativo (Corpus Christi) continua com consultas', () => {
    const dates = generate('2026-06-01T10:00:00-03:00').map(
      (a) => wall(a.start).date,
    )

    expect(dates).toContain('2026-06-04')
  })

  it('com feriado na semana, os status e o resto da agenda continuam coerentes', () => {
    const now = '2026-12-25T14:00:00-03:00'

    expectCoherentAgenda(generate(now), new Date(now))
    expect(onHolidays(generate(now))).toEqual([])
  })
})

const API_ROOT = join(import.meta.dir, '../../../..')

async function runScript(env: Record<string, string>) {
  const script = Bun.spawn([process.execPath, 'scripts/seed-demo.ts'], {
    cwd: API_ROOT,
    // Variável definida, mesmo vazia, vale mais que a de um `.env` local.
    env: { ...process.env, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, code] = await Promise.all([
    new Response(script.stdout).text(),
    new Response(script.stderr).text(),
    script.exited,
  ])
  return { stdout, stderr, code }
}

describe('npm run db:seed:demo', () => {
  async function scripts(path: string) {
    const file = (await Bun.file(join(API_ROOT, path)).json()) as {
      scripts: Record<string, string>
    }
    return file.scripts
  }

  it('existe na API e na raiz, sem mudar o db:seed', async () => {
    const api = await scripts('package.json')
    const root = await scripts('../../package.json')

    expect(api['db:seed:demo']).toBe('bun scripts/seed-demo.ts')
    expect(root['db:seed:demo']).toBe('npm run db:seed:demo -w @agenda/api')
    expect(api['db:seed']).toBe('bun scripts/seed.ts')
  })

  it('sem DATABASE_URL sai com 1 e diz o que falta', async () => {
    const result = await runScript({ DATABASE_URL: '' })

    expect(result.stderr).toContain('DATABASE_URL')
    expect(result.code).toBe(1)
  })
})

describeWithDatabase('script do seed de demonstração (API-CA-64)', () => {
  let testDb: TestDatabase

  beforeAll(async () => {
    testDb = await createTestDatabase()
  }, 30_000)

  afterAll(async () => {
    await testDb?.drop()
  }, 30_000)

  const run = () => runScript({ DATABASE_URL: testDb.url, API_NOW: DEMO_NOW })

  const rows = async () => [
    ...(await testDb.sql<{ date: string }[]>`
      SELECT *, to_char(start_at AT TIME ZONE 'America/Sao_Paulo',
                        'YYYY-MM-DD') AS date
      FROM appointments ORDER BY id`),
  ]

  it('usa o API_NOW, avisa o que apaga e repete as mesmas linhas', async () => {
    const first = await run()
    expect(first.stderr).toBe('')
    expect(first.code).toBe(0)
    expect(first.stdout).toMatch(/apagad/i)
    expect(first.stdout).toContain('Ana')
    expect(first.stdout).toContain('Bruno')
    const seeded = await rows()
    // Fora as duas do seed fixo, em março de 2027.
    const demo = seeded.filter(({ date }) => !date.startsWith('2027-03'))
    expect(demo.length).toBeGreaterThan(0)
    expect(
      demo.filter(({ date }) => date < WEEKS[0]![0] || date > WEEKS[2]![1]),
    ).toEqual([])

    expect((await run()).code).toBe(0)

    expect(await rows()).toEqual(seeded)
  }, 30_000)
})
