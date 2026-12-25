/**
 * Migrações e constraint contra marcação dupla (B1-T5).
 * API-CA-38 e API-CA-40; API-D-03, API-D-04, API-D-06 e API-D-10.
 *
 * Os inserts usam SQL cru, para não depender do schema do Drizzle.
 *
 * CONTRATO DE NOMES (o que a B1-T6 precisa criar, no schema `public`)
 *
 * clinics
 *   id uuid PK, name text, time_zone text, min_notice_minutes integer,
 *   horizon_days integer
 * professionals
 *   id uuid PK, clinic_id uuid FK clinics, name text, specialty text,
 *   appointment_duration_minutes integer
 * working_hours (uma linha por intervalo de trabalho)
 *   id uuid PK, professional_id uuid FK professionals,
 *   weekday smallint (0 = domingo ... 6 = sábado), start_time time,
 *   end_time time
 * blocks
 *   id uuid PK, clinic_id uuid FK clinics NOT NULL,
 *   professional_id uuid FK professionals NULL (nulo = vale para a clínica),
 *   from_date date, to_date date, start_time time NULL, end_time time NULL,
 *   reason text NOT NULL
 * appointments
 *   id uuid PK, professional_id uuid FK professionals, patient_name text,
 *   start_at timestamptz, end_at timestamptz, duration_minutes integer,
 *   service_id uuid NULL, status ('scheduled' | 'confirmed' | 'completed' |
 *   'no_show' | 'cancelled') (API-D-24; CHECK appointments_status_check),
 *   cancelled_at timestamptz NULL, cancellation_reason text NULL (API-D-17),
 *   status_before_cancel text NULL (API-D-26),
 *   override_reason text NULL, overridden_rules text[] NULL,
 *   overridden_at timestamptz NULL (API-D-22)
 *
 * Constraints:
 *   appointments_no_overlap  EXCLUDE USING gist (professional_id WITH =,
 *                            tstzrange(start_at, end_at, '[)') WITH &&)
 *                            WHERE (status <> 'cancelled'); usa btree_gist
 *   blocks_date_range_check  CHECK: from_date <= to_date
 *   blocks_time_pair_check   CHECK: start_time e end_time, os dois ou nenhum
 *   blocks_time_order_check  CHECK: start_time < end_time quando os dois existem (API-D-10)
 *   appointments_status_before_cancel_check  CHECK: status_before_cancel nulo,
 *                            ou 'scheduled', 'confirmed' ou 'no_show' e só
 *                            com status 'cancelled' (API-D-26 e API-D-28)
 *   appointments_override_columns_check  CHECK: as três colunas do encaixe,
 *                            nulas juntas ou preenchidas juntas
 *   appointments_overridden_rules_check  CHECK: overridden_rules só tem os
 *                            cinco códigos ignoráveis; lista vazia vale
 *   appointments_override_reason_check  CHECK: override_reason aparado tem de
 *                            3 a 200 caracteres
 *
 * Os inserts daqui informam só as colunas acima (os de `id` inclusive). Coluna
 * a mais precisa aceitar nulo ou ter valor padrão.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  MIGRATIONS_FOLDER,
  applyMigrations,
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'

const CLINIC = '11111111-1111-4111-8111-111111111111'
const ANA = '22222222-2222-4222-8222-222222222222'
const BRUNO = '33333333-3333-4333-8333-333333333333'

describeWithDatabase('migrações do Postgres', () => {
  let db: TestDatabase

  beforeAll(async () => {
    db = await createTestDatabase()
  }, 30_000)

  afterAll(async () => {
    await db?.drop()
  }, 30_000)

  async function insertPeople() {
    await db.sql`
      INSERT INTO clinics (id, name, time_zone, min_notice_minutes, horizon_days)
      VALUES (${CLINIC}, 'Clínica Teste', 'America/Sao_Paulo', 120, 90)
      ON CONFLICT (id) DO NOTHING`
    await db.sql`
      INSERT INTO professionals
        (id, clinic_id, name, specialty, appointment_duration_minutes)
      VALUES
        (${ANA}, ${CLINIC}, 'Ana Teste', 'Clínica geral', 30),
        (${BRUNO}, ${CLINIC}, 'Bruno Teste', 'Dermatologia', 45)
      ON CONFLICT (id) DO NOTHING`
  }

  /** Consulta em 2027-03-02; `from` e `to` são `HH:MM` de São Paulo. */
  async function insertAppointment({
    professionalId = ANA,
    from = '09:00',
    to = '09:30',
    status = 'scheduled',
  } = {}) {
    const id = randomUUID()
    const startAt = `2027-03-02T${from}:00-03:00`
    const endAt = `2027-03-02T${to}:00-03:00`
    const duration = (Date.parse(endAt) - Date.parse(startAt)) / (60 * 1000)
    const cancelledAt = status === 'cancelled' ? '2027-03-01T12:00:00Z' : null

    await db.sql`
      INSERT INTO appointments
        (id, professional_id, patient_name, start_at, end_at,
         duration_minutes, service_id, status, cancelled_at)
      VALUES
        (${id}, ${professionalId}, 'Paciente Teste', ${startAt}, ${endAt},
         ${duration}, NULL, ${status}, ${cancelledAt})`
    return id
  }

  async function insertBlock({
    fromDate = '2027-03-15',
    toDate = '2027-03-19',
    startTime = null as string | null,
    endTime = null as string | null,
    professionalId = null as string | null,
  } = {}) {
    await db.sql`
      INSERT INTO blocks
        (id, clinic_id, professional_id, from_date, to_date, start_time,
         end_time, reason)
      VALUES
        (${randomUUID()}, ${CLINIC}, ${professionalId}, ${fromDate},
         ${toDate}, ${startTime}, ${endTime}, 'Bloqueio de teste')`
  }

  it.each([
    [
      'clinics',
      {
        id: 'uuid',
        name: 'text',
        time_zone: 'text',
        min_notice_minutes: 'integer',
        horizon_days: 'integer',
      },
    ],
    [
      'professionals',
      {
        id: 'uuid',
        clinic_id: 'uuid',
        name: 'text',
        specialty: 'text',
        appointment_duration_minutes: 'integer',
      },
    ],
    [
      'working_hours',
      {
        id: 'uuid',
        professional_id: 'uuid',
        weekday: 'smallint',
        start_time: 'time without time zone',
        end_time: 'time without time zone',
      },
    ],
    [
      'blocks',
      {
        id: 'uuid',
        clinic_id: 'uuid',
        professional_id: 'uuid',
        from_date: 'date',
        to_date: 'date',
        start_time: 'time without time zone',
        end_time: 'time without time zone',
        reason: 'text',
      },
    ],
    [
      'appointments',
      {
        id: 'uuid',
        professional_id: 'uuid',
        patient_name: 'text',
        start_at: 'timestamp with time zone',
        end_at: 'timestamp with time zone',
        duration_minutes: 'integer',
        service_id: 'uuid',
        cancelled_at: 'timestamp with time zone',
        cancellation_reason: 'text',
      },
    ],
  ])('cria a tabela %s com as colunas esperadas', async (table, expected) => {
    const rows = await db.sql<{ column_name: string; data_type: string }[]>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${table}`
    const columns = Object.fromEntries(
      rows.map((row) => [row.column_name, row.data_type]),
    )

    expect(columns).toMatchObject(expected)
  })

  it('cria as colunas do encaixe, que aceitam nulo (API-D-22)', async () => {
    const rows = await db.sql<
      { column_name: string; udt_name: string; is_nullable: string }[]
    >`
      SELECT column_name, udt_name, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'appointments'
        AND column_name IN
          ('override_reason', 'overridden_rules', 'overridden_at')
      ORDER BY column_name`

    expect([...rows]).toEqual([
      {
        column_name: 'overridden_at',
        udt_name: 'timestamptz',
        is_nullable: 'YES',
      },
      {
        column_name: 'overridden_rules',
        udt_name: '_text',
        is_nullable: 'YES',
      },
      { column_name: 'override_reason', udt_name: 'text', is_nullable: 'YES' },
    ])
  })

  it('cria a coluna status_before_cancel, que aceita nulo (API-D-26)', async () => {
    const rows = await db.sql`
      SELECT data_type, is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'appointments'
        AND column_name = 'status_before_cancel'`

    expect([...rows]).toEqual([{ data_type: 'text', is_nullable: 'YES' }])
  })

  it('aceita consulta sem serviço e sem data de cancelamento', async () => {
    const rows = await db.sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'appointments'
        AND is_nullable = 'YES'
        AND column_name IN ('service_id', 'cancelled_at', 'cancellation_reason')
      ORDER BY column_name`

    expect(rows.map((row) => row.column_name)).toEqual([
      'cancellation_reason',
      'cancelled_at',
      'service_id',
    ])
  })

  it('instala a extensão btree_gist', async () => {
    const rows = await db.sql`
      SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'`

    expect(rows).toHaveLength(1)
  })

  it('cria a exclusion constraint parcial sobre o intervalo [início, fim)', async () => {
    const rows = await db.sql<{ type: string; definition: string }[]>`
      SELECT c.contype AS type, pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      WHERE t.relname = 'appointments'
        AND c.conname = 'appointments_no_overlap'`

    expect(rows).toHaveLength(1)
    expect(rows[0]?.type).toBe('x')
    expect(rows[0]?.definition).toContain('USING gist')
    expect(rows[0]?.definition).toContain('professional_id WITH =')
    expect(rows[0]?.definition).toContain(
      "tstzrange(start_at, end_at, '[)'::text) WITH &&",
    )
    expect(rows[0]?.definition).toMatch(/WHERE .*status.*<>.*'cancelled'/)
  })

  async function countAppointments() {
    const [row] = await db.sql<{ total: number }[]>`
      SELECT count(*)::int AS total FROM appointments`
    return row?.total
  }

  async function cleanAppointments() {
    await insertPeople()
    await db.sql`DELETE FROM appointments`
  }

  describe('marcação dupla', () => {
    beforeEach(cleanAppointments)

    it.each([
      ['o mesmo horário', '09:00', '09:30'],
      ['um início antes e fim no meio', '08:45', '09:15'],
      ['um início no meio e fim depois', '09:15', '09:45'],
      ['um intervalo dentro do outro', '09:10', '09:20'],
      ['um intervalo que cobre o outro', '08:30', '10:00'],
    ])(
      'recusa consulta ativa do mesmo profissional com %s',
      async (_case, from, to) => {
        await insertAppointment({ from: '09:00', to: '09:30' })

        await expect(insertAppointment({ from, to })).rejects.toMatchObject({
          code: '23P01',
          constraint_name: 'appointments_no_overlap',
        })
      },
    )

    it.each([
      ['começa quando a outra termina', '09:30', '10:00'],
      ['termina quando a outra começa', '08:30', '09:00'],
    ])('aceita consulta que %s', async (_case, from, to) => {
      await insertAppointment({ from: '09:00', to: '09:30' })

      await insertAppointment({ from, to })

      expect(await countAppointments()).toBe(2)
    })

    it('aceita o mesmo horário para outro profissional', async () => {
      await insertAppointment({ professionalId: ANA })

      await insertAppointment({ professionalId: BRUNO })

      expect(await countAppointments()).toBe(2)
    })

    it('aceita consulta ativa sobre uma cancelada', async () => {
      await insertAppointment({ status: 'cancelled' })

      await insertAppointment({ status: 'scheduled' })

      expect(await countAppointments()).toBe(2)
    })

    it('aceita consulta cancelada sobre uma ativa', async () => {
      await insertAppointment({ status: 'scheduled' })

      await insertAppointment({ status: 'cancelled' })

      expect(await countAppointments()).toBe(2)
    })

    it('libera o horário quando a consulta passa a cancelada', async () => {
      const id = await insertAppointment()
      await db.sql`
          UPDATE appointments
          SET status = 'cancelled', cancelled_at = '2027-03-01T12:00:00Z'
          WHERE id = ${id}`

      await insertAppointment()

      expect(await countAppointments()).toBe(2)
    })
  })

  describe('status e horários da consulta', () => {
    beforeEach(cleanAppointments)

    it('começa como scheduled quando o status não é informado', async () => {
      const id = randomUUID()
      await db.sql`
        INSERT INTO appointments
          (id, professional_id, patient_name, start_at, end_at, duration_minutes)
        VALUES
          (${id}, ${ANA}, 'Paciente Teste', '2027-03-02T09:00:00-03:00',
           '2027-03-02T09:30:00-03:00', 30)`

      const [row] =
        await db.sql`SELECT status FROM appointments WHERE id = ${id}`
      expect(row?.status).toBe('scheduled')
    })

    it.each(['scheduled', 'confirmed', 'completed', 'no_show', 'cancelled'])(
      'aceita o status %s (API-CA-52)',
      async (status) => {
        await insertAppointment({ status })

        expect(await countAppointments()).toBe(1)
      },
    )

    const ACTIVE = ['scheduled', 'confirmed', 'completed', 'no_show']

    it.each(ACTIVE.flatMap((first) => ACTIVE.map((second) => [first, second])))(
      'recusa a sobreposição de %s com %s (API-CA-52)',
      async (first, second) => {
        await insertAppointment({ status: first })

        await expect(
          insertAppointment({ status: second, from: '09:15', to: '09:45' }),
        ).rejects.toMatchObject({
          code: '23P01',
          constraint_name: 'appointments_no_overlap',
        })
      },
    )

    // API-D-24: a lista passou de dois para cinco status.
    it('recusa um status fora dos cinco', async () => {
      await expect(insertAppointment({ status: 'done' })).rejects.toMatchObject(
        {
          code: '23514',
          constraint_name: 'appointments_status_check',
        },
      )
    })

    it.each([
      ['termina antes de começar', { from: '10:00', to: '09:30' }],
      ['tem início igual ao fim', { from: '09:00', to: '09:00' }],
    ])('recusa consulta que %s', async (_case, times) => {
      await expect(insertAppointment(times)).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'appointments_time_order_check',
      })
    })
  })

  describe('status de antes do cancelamento (API-D-26, API-D-28)', () => {
    beforeEach(cleanAppointments)

    const OPEN = ['scheduled', 'confirmed', 'no_show']

    async function insertWithPrevious(status: string, previous: string | null) {
      const cancelledAt = status === 'cancelled' ? '2027-03-01T12:00:00Z' : null
      await db.sql`
        INSERT INTO appointments
          (id, professional_id, patient_name, start_at, end_at,
           duration_minutes, status, cancelled_at, status_before_cancel)
        VALUES
          (${randomUUID()}, ${ANA}, 'Paciente Teste',
           '2027-03-02T09:00:00-03:00', '2027-03-02T09:30:00-03:00', 30,
           ${status}, ${cancelledAt}, ${previous})`
    }

    const refused = {
      code: '23514',
      constraint_name: 'appointments_status_before_cancel_check',
    }

    it.each([null, ...OPEN])(
      'aceita cancelada com status anterior %s',
      async (previous) => {
        await insertWithPrevious('cancelled', previous)

        expect(await countAppointments()).toBe(1)
      },
    )

    it.each(['completed', 'cancelled', 'done', ''])(
      'recusa cancelada com status anterior "%s"',
      async (previous) => {
        await expect(
          insertWithPrevious('cancelled', previous),
        ).rejects.toMatchObject(refused)
      },
    )

    it.each(['scheduled', 'confirmed', 'completed', 'no_show'])(
      'recusa status anterior numa consulta %s, que não está cancelada',
      async (status) => {
        await expect(
          insertWithPrevious(status, 'scheduled'),
        ).rejects.toMatchObject(refused)
      },
    )
  })

  describe('encaixe (API-D-22)', () => {
    beforeEach(cleanAppointments)

    const REASON = 'Retorno urgente'
    const OVERRIDDEN_AT = '2027-03-01T12:00:00Z'

    /** `rules` é o literal do Postgres para `text[]`, como `{TOO_SOON}`. */
    async function insertOverride({
      reason = REASON as string | null,
      rules = '{}' as string | null,
      overriddenAt = OVERRIDDEN_AT as string | null,
    } = {}) {
      await db.sql`
        INSERT INTO appointments
          (id, professional_id, patient_name, start_at, end_at,
           duration_minutes, override_reason, overridden_rules, overridden_at)
        VALUES
          (${randomUUID()}, ${ANA}, 'Paciente Teste',
           '2027-03-02T09:00:00-03:00', '2027-03-02T09:30:00-03:00', 30,
           ${reason}, ${rules}::text[], ${overriddenAt})`
    }

    it.each([
      ['só com o motivo', { rules: null, overriddenAt: null }],
      ['só com as regras', { reason: null, overriddenAt: null }],
      ['só com a data', { reason: null, rules: null }],
      ['sem o motivo', { reason: null }],
      ['sem as regras', { rules: null }],
      ['sem a data', { overriddenAt: null }],
    ])('recusa encaixe %s', async (_case, columns) => {
      await expect(insertOverride(columns)).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'appointments_override_columns_check',
      })
    })

    it.each([
      ['lista de regras vazia', '{}'],
      ['a regra TOO_SOON', '{TOO_SOON}'],
      ['a regra BEYOND_HORIZON', '{BEYOND_HORIZON}'],
      ['a regra CLINIC_BLOCKED', '{CLINIC_BLOCKED}'],
      ['a regra PROFESSIONAL_BLOCKED', '{PROFESSIONAL_BLOCKED}'],
      ['a regra OUTSIDE_WORKING_HOURS', '{OUTSIDE_WORKING_HOURS}'],
      [
        'as cinco regras juntas',
        '{TOO_SOON,BEYOND_HORIZON,CLINIC_BLOCKED,PROFESSIONAL_BLOCKED,OUTSIDE_WORKING_HOURS}',
      ],
    ])('aceita encaixe com %s', async (_case, rules) => {
      await insertOverride({ rules })

      expect(await countAppointments()).toBe(1)
    })

    it.each([
      ['um código desconhecido', '{FOO}'],
      ['IN_THE_PAST', '{IN_THE_PAST}'],
      ['SLOT_TAKEN', '{SLOT_TAKEN}'],
      ['um código inválido junto de um válido', '{TOO_SOON,FOO}'],
      ['um código em minúsculas', '{too_soon}'],
      ['um elemento nulo', '{NULL}'],
    ])('recusa encaixe com %s nas regras', async (_case, rules) => {
      await expect(insertOverride({ rules })).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'appointments_overridden_rules_check',
      })
    })

    it.each([
      ['de 3 caracteres', 'abc'],
      ['de 200 caracteres', 'a'.repeat(200)],
      ['de 200 caracteres acentuados', 'á'.repeat(200)],
      ['de 200 caracteres com espaços em volta', `  ${'a'.repeat(200)}  `],
    ])('aceita encaixe com motivo %s', async (_case, reason) => {
      await insertOverride({ reason })

      expect(await countAppointments()).toBe(1)
    })

    it.each([
      ['vazio', ''],
      ['só de espaços', '     '],
      ['de 2 caracteres', 'ab'],
      ['de 2 caracteres com espaços em volta', '  ab  '],
      ['de 201 caracteres', 'a'.repeat(201)],
    ])('recusa encaixe com motivo %s', async (_case, reason) => {
      await expect(insertOverride({ reason })).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'appointments_override_reason_check',
      })
    })
  })

  describe('migração sobre um banco com consultas (API-CA-52)', () => {
    /** Cópia das migrações até a 0004, a última antes dos status novos. */
    async function migrationsBeforeNewStatuses(): Promise<string> {
      const folder = await mkdtemp(join(tmpdir(), 'agenda-migrations-'))
      await cp(MIGRATIONS_FOLDER, folder, { recursive: true })
      const journalPath = join(folder, 'meta/_journal.json')
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number }[]
      }
      journal.entries = journal.entries.filter(({ idx }) => idx <= 4)
      await writeFile(journalPath, JSON.stringify(journal))
      return folder
    }

    it('mantém o status das consultas que já existiam', async () => {
      const folder = await migrationsBeforeNewStatuses()
      const old = await createTestDatabase(folder)
      try {
        await old.sql`
          INSERT INTO clinics
            (id, name, time_zone, min_notice_minutes, horizon_days)
          VALUES (${CLINIC}, 'Clínica Teste', 'America/Sao_Paulo', 120, 90)`
        await old.sql`
          INSERT INTO professionals
            (id, clinic_id, name, specialty, appointment_duration_minutes)
          VALUES (${ANA}, ${CLINIC}, 'Ana Teste', 'Clínica geral', 30)`
        await old.sql`
          INSERT INTO appointments
            (id, professional_id, patient_name, start_at, end_at,
             duration_minutes, status)
          VALUES
            (${randomUUID()}, ${ANA}, 'Paciente Um',
             '2027-03-02T09:00:00-03:00', '2027-03-02T09:30:00-03:00', 30,
             'scheduled'),
            (${randomUUID()}, ${ANA}, 'Paciente Dois',
             '2027-03-02T10:00:00-03:00', '2027-03-02T10:30:00-03:00', 30,
             'cancelled')`

        await applyMigrations(old.url)

        const rows = await old.sql`
          SELECT patient_name, status FROM appointments ORDER BY start_at`
        expect([...rows]).toEqual([
          { patient_name: 'Paciente Um', status: 'scheduled' },
          { patient_name: 'Paciente Dois', status: 'cancelled' },
        ])
      } finally {
        await old.drop()
        await rm(folder, { recursive: true, force: true })
      }
    }, 30_000)
  })

  describe('instantes em UTC', () => {
    beforeEach(cleanAppointments)

    it.each(['UTC', 'Asia/Tokyo', 'America/New_York'])(
      'lê o mesmo instante com a sessão em %s',
      async (timeZone) => {
        const session = await db.sql.reserve()
        try {
          await session`SET TIME ZONE 'America/Sao_Paulo'`
          const id = randomUUID()
          await session`
              INSERT INTO appointments
                (id, professional_id, patient_name, start_at, end_at,
                 duration_minutes, service_id, status, cancelled_at)
              VALUES
                (${id}, ${ANA}, 'Paciente Teste',
                 '2027-03-02T09:00:00-03:00', '2027-03-02T09:30:00-03:00',
                 30, NULL, 'scheduled', NULL)`

          await session`SELECT set_config('TimeZone', ${timeZone}, false)`
          const [row] = await session<{ start_at: Date; end_at: Date }[]>`
              SELECT start_at, end_at FROM appointments WHERE id = ${id}`

          expect(row?.start_at.toISOString()).toBe('2027-03-02T12:00:00.000Z')
          expect(row?.end_at.toISOString()).toBe('2027-03-02T12:30:00.000Z')
        } finally {
          await session`RESET TIME ZONE`
          session.release()
        }
      },
    )
  })

  describe('bloqueios', () => {
    beforeEach(async () => {
      await insertPeople()
      await db.sql`DELETE FROM blocks`
    })

    it.each([
      ['de dia inteiro em vários dias', {}],
      ['de um dia só', { toDate: '2027-03-15' }],
      ['de um trecho do dia', { startTime: '14:00', endTime: '16:00' }],
      ['só de um profissional', { professionalId: ANA }],
    ])('aceita bloqueio %s', async (_case, block) => {
      await insertBlock(block)

      const rows = await db.sql`SELECT 1 FROM blocks`
      expect(rows).toHaveLength(1)
    })

    it('recusa bloqueio com data inicial depois da final', async () => {
      await expect(
        insertBlock({ fromDate: '2027-03-19', toDate: '2027-03-15' }),
      ).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'blocks_date_range_check',
      })
    })

    it.each([
      ['start_time', { startTime: '14:00' }],
      ['end_time', { endTime: '16:00' }],
    ])('recusa bloqueio só com %s', async (_column, block) => {
      await expect(insertBlock(block)).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'blocks_time_pair_check',
      })
    })

    it.each([
      ['termina antes de começar', { startTime: '16:00', endTime: '14:00' }],
      ['tem início igual ao fim', { startTime: '14:00', endTime: '14:00' }],
    ])('recusa bloqueio de trecho que %s (API-D-10)', async (_case, block) => {
      await expect(insertBlock(block)).rejects.toMatchObject({
        code: '23514',
        constraint_name: 'blocks_time_order_check',
      })
    })
  })
})
