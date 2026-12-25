import { and, asc, eq, gt, gte, inArray, lt } from 'drizzle-orm'
import { AppointmentConflictError } from '../../../../application/errors'
import type {
  Appointment,
  AppointmentOverride,
  AppointmentRepository,
  NewAppointment,
} from '../../../../application/ports/repositories'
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
const MAX_CREATE_ATTEMPTS = 3

/**
 * O Drizzle embrulha o erro do postgres.js num `DrizzleQueryError` e põe o
 * original em `cause`; por isso o código é procurado na cadeia de causas.
 */
function hasSqlState(error: unknown, sqlState: string): boolean {
  for (let current = error; current instanceof Error; current = current.cause)
    if ((current as { code?: unknown }).code === sqlState) return true
  return false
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
      // Duas inserções sobrepostas ao mesmo tempo podem entrar em deadlock na
      // exclusion constraint: cada uma já pôs a sua entrada no índice GiST e,
      // ao procurar conflitos, acha a da outra ainda sem commit e espera por
      // ela. O Postgres derruba uma das duas com `40P01` e desfaz a transação
      // dela (o INSERT é uma instrução só, sem nada gravado antes). Repetir é
      // seguro: a nova tentativa vê o vencedor já gravado e recebe `23P01`,
      // ou grava, se o vencedor não ficou. Deadlock que se repete em todas as
      // tentativas não é tratado como horário ocupado: o erro sobe como veio.
      for (let attempt = 1; ; attempt++) {
        try {
          return await insert(appointment)
        } catch (error) {
          // A constraint é a garantia contra marcação dupla simultânea
          // (API-D-04): o caso de uso traduz este erro em `SLOT_TAKEN`.
          if (hasSqlState(error, EXCLUSION_VIOLATION))
            throw new AppointmentConflictError({ cause: error })
          if (
            hasSqlState(error, DEADLOCK_DETECTED) &&
            attempt < MAX_CREATE_ATTEMPTS
          )
            continue
          throw error
        }
      }
    },

    async updateStatus() {
      throw new Error('não implementado')
    },

    async reschedule() {
      throw new Error('não implementado')
    },

    async cancel(rawId, cancellation) {
      const id = parseUuid(rawId)
      if (!id) return null

      // Uma instrução só, condicionada a 'scheduled' (API-D-17). Com dois
      // cancelamentos simultâneos, o segundo espera a trava da linha, relê a
      // condição já com 'cancelled' e não atualiza nada: o instante e o motivo
      // do primeiro ficam.
      const [cancelled] = await db
        .update(appointments)
        .set({
          status: 'cancelled',
          cancelledAt: cancellation.cancelledAt,
          cancellationReason: cancellation.reason,
        })
        .where(
          and(eq(appointments.id, id), eq(appointments.status, 'scheduled')),
        )
        .returning()
      if (cancelled) return appointmentFromRow(cancelled)

      // Nada mudou: ou já estava cancelada (devolve como está) ou não existe.
      return findById(id)
    },
  }
}
