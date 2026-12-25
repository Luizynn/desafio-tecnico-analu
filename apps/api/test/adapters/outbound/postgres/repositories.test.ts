/**
 * Contrato dos repositórios no adaptador Postgres (API-CA-43) e instantes em
 * UTC (API-CA-40). O seed vai em SQL cru, no formato do banco (`weekday` 0 a 6,
 * `time`), para a tradução ao formato do domínio ser testada de verdade.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createDatabase,
  type DatabaseConnection,
} from '../../../../src/adapters/outbound/postgres/client'
import { createPostgresRepositories } from '../../../../src/adapters/outbound/postgres/repositories'
import { AppointmentConflictError } from '../../../../src/application/errors'
import type { Block, WorkingHours } from '../../../../src/domain/entities'
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../../../support/database'
import {
  ANA,
  contractSeed,
  repositoryContract,
  type ContractSeed,
} from '../repository-contract'

const WEEKDAY_NUMBERS: Record<keyof WorkingHours, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
}

describeWithDatabase('repositórios Postgres', () => {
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

  async function reset(seed: ContractSeed) {
    const { sql } = testDb
    // CASCADE alcança também `services`, que aponta para a clínica.
    await sql`
      TRUNCATE appointments, blocks, working_hours, professionals, clinics
      CASCADE`

    const insertBlock = (
      block: Block,
      clinicId: string,
      professionalId: string | null,
    ) => sql`
      INSERT INTO blocks
        (clinic_id, professional_id, from_date, to_date, start_time, end_time,
         reason)
      VALUES
        (${clinicId}, ${professionalId}, ${block.from}, ${block.to},
         ${block.start ?? null}, ${block.end ?? null}, ${block.reason})`

    for (const clinic of seed.clinics) {
      await sql`
        INSERT INTO clinics
          (id, name, time_zone, min_notice_minutes, horizon_days)
        VALUES
          (${clinic.id}, ${clinic.name}, ${clinic.timeZone},
           ${clinic.minNoticeMinutes}, ${clinic.horizonDays})`
      for (const block of clinic.blocks)
        await insertBlock(block, clinic.id, null)
    }

    for (const service of seed.services ?? [])
      await sql`
        INSERT INTO services (id, clinic_id, name, duration_minutes)
        VALUES
          (${service.id}, ${service.clinicId}, ${service.name},
           ${service.durationMinutes})`

    for (const professional of seed.professionals) {
      await sql`
        INSERT INTO professionals
          (id, clinic_id, name, specialty, appointment_duration_minutes)
        VALUES
          (${professional.id}, ${professional.clinicId}, ${professional.name},
           ${professional.specialty}, ${professional.durationMinutes})`
      for (const [day, periods] of Object.entries(professional.workingHours)) {
        // De trás para a frente: a ordem certa tem de vir do repositório.
        for (const period of [...periods].reverse())
          await sql`
            INSERT INTO working_hours
              (professional_id, weekday, start_time, end_time)
            VALUES
              (${professional.id},
               ${WEEKDAY_NUMBERS[day as keyof WorkingHours]},
               ${period.start}, ${period.end})`
      }
      for (const block of professional.blocks)
        await insertBlock(block, professional.clinicId, professional.id)
    }
  }

  repositoryContract(async (seed) => {
    await reset(seed)
    return createPostgresRepositories(connection.db)
  })

  describe('status que ocupam o horário (API-CA-52, API-D-24)', () => {
    const data = () => ({
      professionalId: ANA,
      patientName: 'Paciente Teste',
      start: new Date('2027-03-02T09:00:00-03:00'),
      end: new Date('2027-03-02T09:30:00-03:00'),
      durationMinutes: 30,
      serviceId: null,
      override: null,
    })

    it.each(['confirmed', 'completed', 'no_show'] as const)(
      'lê a consulta %s e recusa outra no mesmo horário',
      async (status) => {
        await reset(contractSeed())
        const { appointments } = createPostgresRepositories(connection.db)
        const { id } = await appointments.create(data())
        await testDb.sql`
          UPDATE appointments SET status = ${status} WHERE id = ${id}`

        expect((await appointments.findById(id))?.status).toBe(status)
        await expect(appointments.create(data())).rejects.toBeInstanceOf(
          AppointmentConflictError,
        )
      },
    )
  })

  describe('status anterior ao cancelamento (API-CA-57, API-D-26)', () => {
    it.each(['scheduled', 'confirmed', 'no_show'])(
      'guarda %s e não troca no segundo cancelamento',
      async (status) => {
        await reset(contractSeed())
        const { appointments } = createPostgresRepositories(connection.db)
        const { id } = await appointments.create({
          professionalId: ANA,
          patientName: 'Paciente Teste',
          start: new Date('2027-03-02T09:00:00-03:00'),
          end: new Date('2027-03-02T09:30:00-03:00'),
          durationMinutes: 30,
          serviceId: null,
          override: null,
        })
        await testDb.sql`
          UPDATE appointments SET status = ${status} WHERE id = ${id}`
        const cancellation = {
          cancelledAt: new Date('2027-03-01T12:00:00Z'),
          reason: 'Paciente pediu para desmarcar',
        }
        const previous = async () => {
          const [row] = await testDb.sql`
            SELECT status_before_cancel FROM appointments WHERE id = ${id}`
          return row?.status_before_cancel as string | null
        }

        await appointments.cancel(id, cancellation)
        expect(await previous()).toBe(status)

        await appointments.cancel(id, cancellation)
        expect(await previous()).toBe(status)
      },
    )
  })

  describe('desfazer o cancelamento no banco (API-D-28)', () => {
    const data = () => ({
      professionalId: ANA,
      patientName: 'Paciente Teste',
      start: new Date('2027-03-02T09:00:00-03:00'),
      end: new Date('2027-03-02T09:30:00-03:00'),
      durationMinutes: 30,
      serviceId: null,
      override: null,
    })

    const cancellation = {
      cancelledAt: new Date('2027-03-01T12:00:00Z'),
      reason: 'Paciente pediu para desmarcar',
    }

    async function cancelled() {
      await reset(contractSeed())
      const { appointments } = createPostgresRepositories(connection.db)
      const { id } = await appointments.create(data())
      await appointments.cancel(id, cancellation)
      return { appointments, id }
    }

    it('devolve null para uma cancelada sem status anterior guardado', async () => {
      const { appointments, id } = await cancelled()
      await testDb.sql`
        UPDATE appointments SET status_before_cancel = NULL WHERE id = ${id}`

      expect(await appointments.undoCancellation(id)).toBeNull()
      expect((await appointments.findById(id))?.status).toBe('cancelled')
    })

    it('limpa o status anterior guardado', async () => {
      const { appointments, id } = await cancelled()

      await appointments.undoCancellation(id)

      const [row] = await testDb.sql`
        SELECT status_before_cancel FROM appointments WHERE id = ${id}`
      expect(row?.status_before_cancel).toBeNull()
    })

    /**
     * Faz os `failures` primeiros `UPDATE` falharem com `40P01`. A sequência
     * não volta atrás com o rollback, então conta as tentativas.
     */
    async function withDeadlocks(
      failures: number,
      body: (attempts: () => Promise<number>) => Promise<void>,
    ) {
      await testDb.sql.unsafe(`
        CREATE SEQUENCE deadlock_attempts;
        CREATE FUNCTION fake_deadlock() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF nextval('deadlock_attempts') <= ${failures} THEN
            RAISE EXCEPTION 'deadlock de teste' USING ERRCODE = '40P01';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER fake_deadlock BEFORE UPDATE ON appointments
          FOR EACH ROW EXECUTE FUNCTION fake_deadlock();`)
      try {
        await body(async () => {
          const [row] = await testDb.sql`
            SELECT last_value::int AS total FROM deadlock_attempts`
          return row!.total as number
        })
      } finally {
        await testDb.sql.unsafe(`
          DROP TRIGGER fake_deadlock ON appointments;
          DROP FUNCTION fake_deadlock();
          DROP SEQUENCE deadlock_attempts;`)
      }
    }

    it('repete depois de um deadlock e desfaz na terceira tentativa', async () => {
      const { appointments, id } = await cancelled()

      await withDeadlocks(2, async (attempts) => {
        expect(await appointments.undoCancellation(id)).toMatchObject({
          status: 'scheduled',
        })
        expect(await attempts()).toBe(3)
      })
    })

    it('deixa o erro subir se o deadlock persiste nas três tentativas', async () => {
      const { appointments, id } = await cancelled()

      await withDeadlocks(100, async (attempts) => {
        const error = await appointments.undoCancellation(id).then(
          () => null,
          (thrown: unknown) => thrown,
        )

        expect(error).toBeInstanceOf(Error)
        expect(error).not.toBeInstanceOf(AppointmentConflictError)
        expect(await attempts()).toBe(3)
      })
    })
  })

  describe('colunas do encaixe (API-D-22)', () => {
    const data = () => ({
      professionalId: ANA,
      patientName: 'Paciente Teste',
      start: new Date('2027-03-02T19:00:00-03:00'),
      end: new Date('2027-03-02T19:30:00-03:00'),
      durationMinutes: 30,
      serviceId: null,
    })

    async function columnsOf(id: string) {
      const rows = await testDb.sql`
        SELECT override_reason, overridden_rules,
               to_char(overridden_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS overridden_utc
        FROM appointments WHERE id = ${id}`
      return rows[0]
    }

    it('grava o motivo, as regras e o instante do encaixe', async () => {
      await reset(contractSeed())
      const { id } = await createPostgresRepositories(
        connection.db,
      ).appointments.create({
        ...data(),
        override: {
          reason: 'Paciente com dor',
          overriddenRules: ['OUTSIDE_WORKING_HOURS'],
          at: new Date('2027-03-01T07:00:00-03:00'),
        },
      })

      expect(await columnsOf(id)).toEqual({
        override_reason: 'Paciente com dor',
        overridden_rules: ['OUTSIDE_WORKING_HOURS'],
        overridden_utc: '2027-03-01 10:00',
      })
    })

    it('deixa as três colunas nulas sem encaixe', async () => {
      await reset(contractSeed())
      const { id } = await createPostgresRepositories(
        connection.db,
      ).appointments.create({ ...data(), override: null })

      expect(await columnsOf(id)).toEqual({
        override_reason: null,
        overridden_rules: null,
        overridden_utc: null,
      })
    })
  })

  describe('instantes em UTC', () => {
    const data = () => ({
      professionalId: ANA,
      patientName: 'Paciente Teste',
      start: new Date('2027-03-02T09:00:00-03:00'),
      end: new Date('2027-03-02T09:30:00-03:00'),
      durationMinutes: 30,
      serviceId: null,
      override: null,
    })

    it('grava o início e o fim como o instante em UTC', async () => {
      await reset(contractSeed())
      const repositories = createPostgresRepositories(connection.db)

      const { id } = await repositories.appointments.create(data())

      const rows = await testDb.sql<{ start_utc: string; end_utc: string }[]>`
        SELECT to_char(start_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS start_utc,
               to_char(end_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS end_utc
        FROM appointments WHERE id = ${id}`
      expect([...rows]).toEqual([
        { start_utc: '2027-03-02 12:00', end_utc: '2027-03-02 12:30' },
      ])
    })

    it.each(['Asia/Tokyo', 'America/New_York'])(
      'lê o mesmo instante com o TimeZone da sessão em %s',
      async (timeZone) => {
        await reset(contractSeed())
        const { id } = await createPostgresRepositories(
          connection.db,
        ).appointments.create(data())
        // Vale para as sessões abertas depois: por isso a conexão nova.
        const name = new URL(testDb.url).pathname.slice(1)
        await testDb.sql.unsafe(
          `ALTER DATABASE ${name} SET timezone TO '${timeZone}'`,
        )
        const session = createDatabase(testDb.url)

        try {
          const found = await createPostgresRepositories(
            session.db,
          ).appointments.findById(id)

          expect(found?.start.toISOString()).toBe('2027-03-02T12:00:00.000Z')
          expect(found?.end.toISOString()).toBe('2027-03-02T12:30:00.000Z')
        } finally {
          await session.close()
          await testDb.sql.unsafe(`ALTER DATABASE ${name} RESET timezone`)
        }
      },
    )
  })
})
