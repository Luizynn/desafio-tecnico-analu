import { and, asc, eq, gt, gte, inArray, isNotNull, lt, sql } from 'drizzle-orm'
import { AppointmentConflictError } from '../../../../application/errors'
import type {
  Appointment,
  AppointmentOverride,
  AppointmentRepository,
  NewAppointment,
} from '../../../../application/ports/repositories'
import { OPEN_STATUSES } from '../../../../domain/transitions'
import type { Database } from '../client'
import { appointments, professionals } from '../schema'
import { overriddenRuleFromDatabase, parseUuid } from './rows'

/**
 * Linha do banco com os nomes da porta. Os instantes são `timestamptz` em modo
 * `date` (API-D-03): o Drizzle grava `toISOString()` e lê o texto com o offset
 * da sessão, então o resultado não depende do `TimeZone` do banco nem do `TZ`
 * do processo. As três colunas do encaixe viram um objeto só, ou `null` na
 * consulta comum (a `appointments_override_columns_check` garante que andam
 * juntas).
 */
function appointmentFromRow(
  row: typeof appointments.$inferSelect,
): Appointment {
  return {
    id: row.id,
    professionalId: row.professionalId,
    patientName: row.patientName,
    start: row.startAt,
    end: row.endAt,
    durationMinutes: row.durationMinutes,
    serviceId: row.serviceId,
    override: overrideFromRow(row),
    status: row.status,
    cancelledAt: row.cancelledAt,
    cancellationReason: row.cancellationReason,
  }
}

function overrideFromRow(
  row: typeof appointments.$inferSelect,
): AppointmentOverride | null {
  const { overrideReason, overriddenRules, overriddenAt } = row
  if (
    overrideReason === null ||
    overriddenRules === null ||
    overriddenAt === null
  )
    return null
  return {
    reason: overrideReason,
    overriddenRules: overriddenRules.map(overriddenRuleFromDatabase),
    at: overriddenAt,
  }
}

/** Colunas do encaixe a gravar; nulas na consulta comum. */
function overrideColumns(override: AppointmentOverride | null) {
  return {
    overrideReason: override?.reason ?? null,
    overriddenRules: override?.overriddenRules ?? null,
    overriddenAt: override?.at ?? null,
  }
}

/** SQLSTATE `exclusion_violation`, disparado pela `appointments_no_overlap`. */
const EXCLUSION_VIOLATION = '23P01'

/** SQLSTATE `deadlock_detected`. */
const DEADLOCK_DETECTED = '40P01'

/** Tentativas de gravar uma consulta quando o banco acusa deadlock. */
const MAX_WRITE_ATTEMPTS = 3

/**
 * O Drizzle embrulha o erro do postgres.js num `DrizzleQueryError` e põe o
 * original em `cause`; por isso o código é procurado na cadeia de causas.
 */
function hasSqlState(error: unknown, sqlState: string): boolean {
  for (let current = error; current instanceof Error; current = current.cause)
    if ((current as { code?: unknown }).code === sqlState) return true
  return false
}

/**
 * Roda uma gravação que passa pela exclusion constraint: o `INSERT` da
 * marcação e os `UPDATE` da remarcação e do desfazer (API-D-04, API-D-27,
 * API-D-28).
 *
 * Duas gravações sobrepostas ao mesmo tempo podem entrar em deadlock na
 * constraint: cada uma já pôs a sua entrada no índice GiST e, ao procurar
 * conflitos, acha a da outra ainda sem commit e espera por ela. O Postgres
 * derruba uma das duas com `40P01` e desfaz a transação dela (a gravação é
 * uma instrução só, sem nada gravado antes). Repetir é seguro: a nova
 * tentativa vê o vencedor já gravado e recebe `23P01`, ou grava, se o
 * vencedor não ficou. Deadlock que se repete em todas as tentativas não é
 * tratado como horário ocupado: o erro sobe como veio.
 */
async function writeUnderNoOverlap<T>(write: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await write()
    } catch (error) {
      // A constraint é a garantia contra marcação dupla simultânea
      // (API-D-04): o caso de uso traduz este erro em `SLOT_TAKEN`.
      if (hasSqlState(error, EXCLUSION_VIOLATION))
        throw new AppointmentConflictError({ cause: error })
      if (hasSqlState(error, DEADLOCK_DETECTED) && attempt < MAX_WRITE_ATTEMPTS)
        continue
      throw error
    }
  }
}

export function createAppointmentRepository(
  db: Database,
): AppointmentRepository {
  async function findById(rawId: string): Promise<Appointment | null> {
    const id = parseUuid(rawId)
    if (!id) return null

    const [found] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, id))
    return found ? appointmentFromRow(found) : null
  }

  async function insert(appointment: NewAppointment): Promise<Appointment> {
    const [created] = await db
      .insert(appointments)
      .values({
        professionalId: appointment.professionalId,
        patientName: appointment.patientName,
        startAt: appointment.start,
        endAt: appointment.end,
        durationMinutes: appointment.durationMinutes,
        serviceId: appointment.serviceId,
        ...overrideColumns(appointment.override),
      })
      .returning()
    return appointmentFromRow(created!)
  }

  return {
    findById,

    async listByProfessional(rawProfessionalId, period) {
      const professionalId = parseUuid(rawProfessionalId)
      if (!professionalId) return []

      // Sobreposição com [period.start, period.end) (API-D-06): encostar nas
      // pontas fica de fora. Canceladas entram.
      const rows = await db
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.professionalId, professionalId),
            lt(appointments.startAt, period.end),
            gt(appointments.endAt, period.start),
          ),
        )
        // O id só desempata, para a ordem não variar entre chamadas.
        .orderBy(asc(appointments.startAt), asc(appointments.id))
      return rows.map(appointmentFromRow)
    },

    async listByClinic(rawClinicId, period) {
      const clinicId = parseUuid(rawClinicId)
      if (!clinicId) return []

      // Só o início conta, em [period.start, period.end) (API-D-29): a consulta
      // das 23:30 do último dia entra mesmo terminando no dia seguinte.
      const rows = await db
        .select()
        .from(appointments)
        .where(
          and(
            inArray(
              appointments.professionalId,
              db
                .select({ id: professionals.id })
                .from(professionals)
                .where(eq(professionals.clinicId, clinicId)),
            ),
            gte(appointments.startAt, period.start),
            lt(appointments.startAt, period.end),
          ),
        )
        .orderBy(asc(appointments.startAt), asc(appointments.id))
      return rows.map(appointmentFromRow)
    },

    async create(appointment) {
      return writeUnderNoOverlap(() => insert(appointment))
    },

    async updateStatus(rawId, { from, to, start }) {
      const id = parseUuid(rawId)
      if (!id) return null

      // Condicionada ao status e ao início que a regra conferiu (API-D-25,
      // item 6): de duas mudanças simultâneas, a segunda espera a trava da
      // linha, relê a condição com o status ou o início novos e não atualiza
      // nada. `timestamptz` compara instantes, então o offset não importa.
      const [updated] = await db
        .update(appointments)
        .set({ status: to })
        .where(
          and(
            eq(appointments.id, id),
            eq(appointments.status, from),
            eq(appointments.startAt, start),
          ),
        )
        .returning()
      return updated ? appointmentFromRow(updated) : null
    },

    async reschedule(rawId, { start, end, fromStart }) {
      const id = parseUuid(rawId)
      if (!id) return null

      // Uma instrução só, condicionada aos status abertos e ao início que as
      // conferências leram (API-D-27, item 5): uma consulta cancelada,
      // realizada ou remarcada no meio não é remarcada. De duas remarcações
      // simultâneas, a segunda espera a trava da linha, relê o início novo e
      // não atualiza nada. A exclusion constraint confere o horário novo e
      // não conta a própria linha, então mover 15 minutos para a frente passa.
      const [moved] = await writeUnderNoOverlap(() =>
        db
          .update(appointments)
          .set({
            startAt: start,
            endAt: end,
            status: 'scheduled',
            // O horário novo passou por todas as regras: o encaixe não vale
            // mais (API-D-27, item 4).
            ...overrideColumns(null),
          })
          .where(
            and(
              eq(appointments.id, id),
              inArray(appointments.status, [...OPEN_STATUSES]),
              eq(appointments.startAt, fromStart),
            ),
          )
          .returning(),
      )
      return moved ? appointmentFromRow(moved) : null
    },

    async undoCancellation(rawId) {
      const id = parseUuid(rawId)
      if (!id) return null

      // Uma instrução só, condicionada a 'cancelled' com o status anterior
      // guardado (API-D-28, item 2). No `SET`, `status_before_cancel` à
      // direita ainda é o valor de antes do `UPDATE`: é ele que volta para
      // `status`, enquanto a coluna em si fica nula. A volta passa pela
      // exclusion constraint como uma marcação: `23P01` é horário ocupado e
      // a transação desfeita não muda nada. De dois desfazer simultâneos, o
      // segundo espera a trava da linha, relê a condição já sem 'cancelled'
      // e não atualiza nada.
      const [restored] = await writeUnderNoOverlap(() =>
        db
          .update(appointments)
          .set({
            status: sql`${appointments.statusBeforeCancel}`,
            statusBeforeCancel: null,
            cancelledAt: null,
            cancellationReason: null,
          })
          .where(
            and(
              eq(appointments.id, id),
              eq(appointments.status, 'cancelled'),
              isNotNull(appointments.statusBeforeCancel),
            ),
          )
          .returning(),
      )
      return restored ? appointmentFromRow(restored) : null
    },

    async cancel(rawId, cancellation) {
      const id = parseUuid(rawId)
      if (!id) return null

      // Uma instrução só, condicionada aos status abertos (API-D-26). No
      // `SET`, a coluna `status` à direita ainda é a de antes do `UPDATE`:
      // é ela que fica guardada em `status_before_cancel`. Com dois
      // cancelamentos simultâneos, o segundo espera a trava da linha, relê a
      // condição já com 'cancelled' e não atualiza nada: o instante, o motivo
      // e o status anterior do primeiro ficam.
      const [cancelled] = await db
        .update(appointments)
        .set({
          status: 'cancelled',
          statusBeforeCancel: sql`${appointments.status}`,
          cancelledAt: cancellation.cancelledAt,
          cancellationReason: cancellation.reason,
        })
        .where(
          and(
            eq(appointments.id, id),
            inArray(appointments.status, [...OPEN_STATUSES]),
          ),
        )
        .returning()
      if (cancelled) return appointmentFromRow(cancelled)

      // Nada mudou: já estava cancelada ou é realizada (devolve como está) ou
      // não existe.
      return findById(id)
    },
  }
}
