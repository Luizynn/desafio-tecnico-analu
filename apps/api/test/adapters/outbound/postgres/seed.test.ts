/**
 * Seed fictício (API-D-19, API-CA-39) e semana de demonstração (API-CA-41).
 *
 * Contrato para o engenheiro (B3-T7):
 *
 * - `src/adapters/outbound/postgres/seed.ts` exporta
 *   `seedDatabase(db: Database): Promise<void>`. Recebe o banco já migrado, não
 *   fecha a conexão e não depende do relógio nem do `TZ` do processo. Pode
 *   exportar também as constantes de ids; estes testes não dependem delas.
 * - O script `db:seed` de `apps/api/package.json` passa a rodar o seed no banco
 *   de `DATABASE_URL`, fecha a conexão no fim e sai com erro se falhar.
 * - Ids fixos: os três da API-D-19 (clínica, Ana, Bruno) e também os de
 *   expedientes, bloqueios e consultas, que não mudam ao rodar de novo.
 * - Rodar de novo apaga e recria (ou sobrescreve) só os registros do próprio
 *   seed: o que alguém alterou neles volta ao original, e o resto do banco fica.
 *   A clínica e os profissionais não podem ser apagados enquanto houver linhas
 *   de fora apontando para eles (chaves estrangeiras).
 * - Uma linha por intervalo de trabalho e uma por bloqueio (o Carnaval e as
 *   Férias são um período cada, não um bloqueio por dia).
 * - As duas consultas duram 30 minutos, sem serviço. A cancelada tem
 *   `cancelled_at` e um motivo fictício preenchidos (API-D-17); o instante e o
 *   texto são livres.
 *
 * Serviços (B5-T4, API-D-19 item 5 e API-D-21):
 *
 * - Três serviços da Clínica Exemplo, com ids fixos:
 *     77777777-7777-4777-8777-000000000001  Consulta      30
 *     77777777-7777-4777-8777-000000000002  Retorno       15
 *     77777777-7777-4777-8777-000000000003  Procedimento  60
 * - Sobrescritos (upsert) ao rodar de novo, como a clínica: não são apagados,
 *   porque consultas de fora do seed podem apontar para eles.
 * - As consultas do seed continuam sem serviço.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { createFixedClock } from '../../../../src/adapters/outbound/clock'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import { seedDatabase } from '../../../../src/adapters/outbound/postgres/seed'
import { createGetAvailability } from '../../../../src/application/get-availability'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import { ANA_FULL_DAY, slotTimes } from '../../../support/application'

const CLINIC_ID = '11111111-1111-4111-8111-111111111111'
const ANA_ID = '22222222-2222-4222-8222-222222222222'
const BRUNO_ID = '33333333-3333-4333-8333-333333333333'

const OTHER_CLINIC_ID = 'bbbbbbbb-0000-4000-8000-000000000001'
const OTHER_PROFESSIONAL_ID = 'bbbbbbbb-0000-4000-8000-000000000002'

/** Relógio da demonstração (API-D-20). */
const DEMO_NOW = '2027-02-26T09:00:00-03:00'

const BRUNO_FULL_DAY = [
  '09:00',
  '09:45',
  '10:30',
  '11:15',
  '12:00',
  '12:45',
  '13:30',
  '14:15',
]

describeWithDatabase('seed fictício', () => {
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

  const seed = () => seedDatabase(connection.db)

  async function seedTwice() {
    await seed()
    await seed()
  }

  /** Todas as linhas das cinco tabelas, com os ids, em ordem estável. */
  async function snapshot() {
    const { sql } = testDb
    return {
      clinics: [...(await sql`SELECT * FROM clinics ORDER BY id`)],
      professionals: [...(await sql`SELECT * FROM professionals ORDER BY id`)],
      workingHours: [...(await sql`SELECT * FROM working_hours ORDER BY id`)],
      blocks: [...(await sql`SELECT * FROM blocks ORDER BY id`)],
      // O instante do cancelamento é livre: só importa estar preenchido.
      appointments: [
        ...(await sql`
          SELECT id, professional_id, patient_name, start_at, end_at,
                 duration_minutes, service_id, status,
                 cancelled_at IS NOT NULL AS has_cancelled_at,
                 cancellation_reason
          FROM appointments ORDER BY id`),
      ],
    }
  }

  async function blockRows() {
    const rows = await testDb.sql`
      SELECT clinic_id, professional_id, from_date::text AS from_date,
             to_date::text AS to_date, start_time::text AS start_time,
             end_time::text AS end_time, reason
      FROM blocks ORDER BY professional_id NULLS FIRST, from_date`
    return [...rows]
  }

  async function appointmentRows() {
    const rows = await testDb.sql`
      SELECT professional_id, patient_name, start_at, end_at,
             duration_minutes, service_id, status,
             cancelled_at IS NOT NULL AS has_cancelled_at,
             coalesce(length(trim(cancellation_reason)), 0) > 0 AS has_reason
      FROM appointments ORDER BY start_at`
    return [...rows]
  }

  const block = (
    professionalId: string | null,
    from: string,
    reason: string,
    {
      to = from,
      start = null as string | null,
      end = null as string | null,
    } = {},
  ) => ({
    clinic_id: CLINIC_ID,
    professional_id: professionalId,
    from_date: from,
    to_date: to,
    start_time: start,
    end_time: end,
    reason,
  })

  const PAULA = {
    professional_id: ANA_ID,
    patient_name: 'Paula Reis',
    start_at: new Date('2027-03-01T09:00:00-03:00'),
    end_at: new Date('2027-03-01T09:30:00-03:00'),
    duration_minutes: 30,
    service_id: null,
    status: 'scheduled',
    has_cancelled_at: false,
    has_reason: false,
  }

  const MARCOS = {
    professional_id: ANA_ID,
    patient_name: 'Marcos Exemplo',
    start_at: new Date('2027-03-01T10:00:00-03:00'),
    end_at: new Date('2027-03-01T10:30:00-03:00'),
    duration_minutes: 30,
    service_id: null,
    status: 'cancelled',
    has_cancelled_at: true,
    has_reason: true,
  }

  describe('dados gravados ao rodar duas vezes', () => {
    it('grava só a Clínica Exemplo, com id, fuso, antecedência e horizonte', async () => {
      await seedTwice()

      const rows = await testDb.sql`
        SELECT id, name, time_zone, min_notice_minutes, horizon_days
        FROM clinics`

      expect([...rows]).toEqual([
        {
          id: CLINIC_ID,
          name: 'Clínica Exemplo',
          time_zone: 'America/Sao_Paulo',
          min_notice_minutes: 120,
          horizon_days: 90,
        },
      ])
    })

    it('grava só a Dra. Ana e o Dr. Bruno, com ids e durações', async () => {
      await seedTwice()

      const rows = await testDb.sql`
        SELECT id, clinic_id, name, specialty, appointment_duration_minutes
        FROM professionals ORDER BY id`

      expect([...rows]).toEqual([
        {
          id: ANA_ID,
          clinic_id: CLINIC_ID,
          name: 'Dra. Ana Exemplo',
          specialty: 'Clínica geral',
          appointment_duration_minutes: 30,
        },
        {
          id: BRUNO_ID,
          clinic_id: CLINIC_ID,
          name: 'Dr. Bruno Fictício',
          specialty: 'Dermatologia',
          appointment_duration_minutes: 45,
        },
      ])
    })

    it('grava os expedientes da Ana e do Bruno sem repetir intervalo', async () => {
      await seedTwice()

      const rows = await testDb.sql`
        SELECT professional_id, weekday, start_time::text AS start_time,
               end_time::text AS end_time
        FROM working_hours ORDER BY professional_id, weekday, start_time`

      const hours = (
        professionalId: string,
        weekday: number,
        start: string,
        end: string,
      ) => ({
        professional_id: professionalId,
        weekday,
        start_time: start,
        end_time: end,
      })
      expect([...rows]).toEqual([
        // Segunda (1) a sexta (5), com almoço.
        ...[1, 2, 3, 4, 5].flatMap((day) => [
          hours(ANA_ID, day, '08:00:00', '12:00:00'),
          hours(ANA_ID, day, '14:00:00', '18:00:00'),
        ]),
        // Terça (2) a sábado (6), sem intervalo.
        ...[2, 3, 4, 5, 6].map((day) =>
          hours(BRUNO_ID, day, '09:00:00', '15:00:00'),
        ),
      ])
    })

    it('grava os bloqueios da clínica e dos profissionais sem repetir', async () => {
      await seedTwice()

      expect(await blockRows()).toEqual([
        block(null, '2027-02-08', 'Carnaval', { to: '2027-02-10' }),
        block(null, '2027-03-10', 'Reunião geral', {
          start: '14:00:00',
          end: '16:00:00',
        }),
        block(null, '2027-03-26', 'Sexta-feira Santa'),
        block(null, '2027-04-21', 'Tiradentes'),
        block(ANA_ID, '2027-03-03', 'Congresso'),
        block(ANA_ID, '2027-03-04', 'Reunião de equipe', {
          start: '14:00:00',
          end: '16:00:00',
        }),
        block(BRUNO_ID, '2027-03-15', 'Férias', { to: '2027-03-19' }),
      ])
    })

    it('grava a consulta marcada de Paula Reis e a cancelada de Marcos Exemplo', async () => {
      await seedTwice()

      expect(await appointmentRows()).toEqual([PAULA, MARCOS])
    })

    it('mantém os mesmos ids e linhas na segunda execução', async () => {
      await seed()
      const first = await snapshot()

      await seed()

      expect(await snapshot()).toEqual(first)
    })
  })

  describe('serviços', () => {
    const service = (n: number, name: string, minutes: number) => ({
      id: `77777777-7777-4777-8777-00000000000${n}`,
      clinic_id: CLINIC_ID,
      name,
      duration_minutes: minutes,
    })
    const SERVICES = [
      service(1, 'Consulta', 30),
      service(2, 'Retorno', 15),
      service(3, 'Procedimento', 60),
    ]

    const serviceRows = async () => [
      ...(await testDb.sql`
        SELECT id, clinic_id, name, duration_minutes
        FROM services ORDER BY id`),
    ]

    it('grava Consulta, Retorno e Procedimento com ids fixos, sem repetir', async () => {
      await seedTwice()

      expect(await serviceRows()).toEqual(SERVICES)
    })

    it('devolve ao original um serviço alterado, sem apagar a consulta de outra clínica ou o serviço dela', async () => {
      await seed()
      const { sql } = testDb
      await sql`
        INSERT INTO clinics
          (id, name, time_zone, min_notice_minutes, horizon_days)
        VALUES (${OTHER_CLINIC_ID}, 'Outra Clínica Teste', 'America/Manaus', 0, 30)`
      await sql`
        INSERT INTO services (id, clinic_id, name, duration_minutes)
        VALUES (${OTHER_PROFESSIONAL_ID}, ${OTHER_CLINIC_ID}, 'Serviço Teste', 20)`
      await sql`
        UPDATE services SET duration_minutes = 5 WHERE clinic_id = ${CLINIC_ID}`

      await seed()

      expect(await serviceRows()).toEqual([
        ...SERVICES,
        {
          id: OTHER_PROFESSIONAL_ID,
          clinic_id: OTHER_CLINIC_ID,
          name: 'Serviço Teste',
          duration_minutes: 20,
        },
      ])
    })

    it('oferece 14 horários de Procedimento para a Ana em 02/03', async () => {
      await seed()
      const getAvailability = createGetAvailability({
        repositories: createPostgresRepositories(connection.db),
        clock: createFixedClock(new Date(DEMO_NOW)),
      })

      const result = await getAvailability({
        professionalId: ANA_ID,
        from: '2027-03-02',
        to: '2027-03-02',
        serviceId: SERVICES[2]!.id,
      })

      if (!result.ok) throw new Error(`Falhou: ${result.error.code}`)
      expect(slotTimes(result.days[0]!)).toHaveLength(14)
    })
  })

  describe('registros do próprio seed', () => {
    it('devolve ao original o que foi alterado neles', async () => {
      await seed()
      const original = await snapshot()
      const { sql } = testDb
      await sql`UPDATE clinics SET horizon_days = 1`
      await sql`DELETE FROM blocks WHERE reason = 'Congresso'`
      await sql`
        UPDATE appointments
        SET status = 'cancelled', cancelled_at = now(),
            cancellation_reason = 'Motivo de teste'
        WHERE patient_name = 'Paula Reis'`

      await seed()

      expect(await snapshot()).toEqual(original)
    })
  })

  // Ponto em aberto 1 das tarefas (API-D-19): o seed apaga todas as consultas
  // da Ana e do Bruno antes de recriar as dele, para a semana de demonstração
  // voltar sempre ao mesmo estado e nunca esbarrar na constraint.
  describe('consultas da Ana e do Bruno', () => {
    it('apaga a consulta de outro paciente e volta ao original', async () => {
      await seed()
      const original = await snapshot()
      const repositories = createPostgresRepositories(connection.db)
      await repositories.appointments.create({
        professionalId: ANA_ID,
        patientName: 'Paciente Avulso Teste',
        start: new Date('2027-03-02T09:00:00-03:00'),
        end: new Date('2027-03-02T09:30:00-03:00'),
        durationMinutes: 30,
        serviceId: null,
        override: null,
      })

      await seed()

      expect(await snapshot()).toEqual(original)
    })

    it('recria Paula Reis mesmo com outro paciente no horário dela', async () => {
      await seed()
      const original = await snapshot()
      const { sql } = testDb
      await sql`
        UPDATE appointments
        SET status = 'cancelled', cancelled_at = now(),
            cancellation_reason = 'Motivo de teste'
        WHERE patient_name = 'Paula Reis'`
      const repositories = createPostgresRepositories(connection.db)
      await repositories.appointments.create({
        professionalId: ANA_ID,
        patientName: 'Paciente Avulso Teste',
        start: new Date('2027-03-01T09:00:00-03:00'),
        end: new Date('2027-03-01T09:30:00-03:00'),
        durationMinutes: 30,
        serviceId: null,
        override: null,
      })

      await seed()

      expect(await snapshot()).toEqual(original)
    })
  })

  describe('dados que não são do seed', () => {
    it('não toca em outra clínica, nos profissionais e nas consultas dela', async () => {
      const { sql } = testDb
      await sql`
        INSERT INTO clinics
          (id, name, time_zone, min_notice_minutes, horizon_days)
        VALUES (${OTHER_CLINIC_ID}, 'Outra Clínica Teste', 'America/Manaus', 0, 30)`
      await sql`
        INSERT INTO professionals
          (id, clinic_id, name, specialty, appointment_duration_minutes)
        VALUES (${OTHER_PROFESSIONAL_ID}, ${OTHER_CLINIC_ID},
                'Profissional Teste', 'Especialidade teste', 20)`
      await sql`
        INSERT INTO working_hours
          (professional_id, weekday, start_time, end_time)
        VALUES (${OTHER_PROFESSIONAL_ID}, 1, '10:00', '11:00')`
      await sql`
        INSERT INTO blocks (clinic_id, from_date, to_date, reason)
        VALUES (${OTHER_CLINIC_ID}, '2027-03-01', '2027-03-01', 'Bloqueio teste')`
      await sql`
        INSERT INTO appointments
          (professional_id, patient_name, start_at, end_at, duration_minutes)
        VALUES (${OTHER_PROFESSIONAL_ID}, 'Paciente Teste',
                '2027-03-01T10:00:00-04:00', '2027-03-01T10:20:00-04:00', 20)`
      const before = await snapshot()

      await seedTwice()

      const after = await snapshot()
      for (const table of Object.keys(before) as (keyof typeof before)[])
        expect(after[table]).toEqual(expect.arrayContaining(before[table]))
    })
  })

  describe(`semana de demonstração, de 01/03 a 07/03 de 2027 (agora ${DEMO_NOW})`, () => {
    async function demoWeek(professionalId: string) {
      await seedTwice()
      const getAvailability = createGetAvailability({
        repositories: createPostgresRepositories(connection.db),
        clock: createFixedClock(new Date(DEMO_NOW)),
      })
      const result = await getAvailability({
        professionalId,
        from: '2027-03-01',
        to: '2027-03-07',
      })
      if (!result.ok) throw new Error(`Falhou: ${result.error.code}`)
      return Object.fromEntries(
        result.days.map((day) => [day.date, slotTimes(day)]),
      )
    }

    const without = (...times: string[]) =>
      ANA_FULL_DAY.filter((time) => !times.includes(time))

    it.each([
      // 15 slots: Paula Reis ocupa 09:00; a cancelada das 10:00 está livre.
      ['2027-03-01', 15, without('09:00')],
      ['2027-03-02', 16, ANA_FULL_DAY],
      ['2027-03-03', 0, []],
      ['2027-03-04', 12, without('14:00', '14:30', '15:00', '15:30')],
      ['2027-03-05', 16, ANA_FULL_DAY],
      ['2027-03-06', 0, []],
      ['2027-03-07', 0, []],
    ])('Ana em %s tem %i slots', async (date, count, times) => {
      const week = await demoWeek(ANA_ID)

      expect(week[date]).toHaveLength(count)
      expect(week[date]).toEqual(times)
    })

    it.each([
      ['2027-03-01', 0, []],
      ['2027-03-02', 8, BRUNO_FULL_DAY],
      ['2027-03-03', 8, BRUNO_FULL_DAY],
      ['2027-03-04', 8, BRUNO_FULL_DAY],
      ['2027-03-05', 8, BRUNO_FULL_DAY],
      ['2027-03-06', 8, BRUNO_FULL_DAY],
      ['2027-03-07', 0, []],
    ])('Bruno em %s tem %i slots', async (date, count, times) => {
      const week = await demoWeek(BRUNO_ID)

      expect(week[date]).toHaveLength(count)
      expect(week[date]).toEqual(times)
    })
  })
})
